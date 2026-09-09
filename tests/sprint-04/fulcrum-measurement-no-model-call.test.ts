/**
 * FUL-PLAT-025 — FLOW-FULCRUM-MEASUREMENT-NO-MODEL-CALL
 *
 * Real `holo` CLI, a real isolated test-owned PostgreSQL (FUL-INFRA-012
 * harness), and real fixture captures built from actual fleet HTTP
 * responses. The command UNDER TEST (`fulcrum:binding-measure`) itself makes
 * ZERO model/provider calls — proved three independent ways: (1) a static
 * transitive import-graph scan of the command's real source files rejects
 * any reachable path into binding-capture.ts / model-client.ts /
 * packages/platform/src/inference/; (2) the command runs with FLEET_URL
 * poisoned to an unroutable loopback port, so any accidental call attempt
 * would fail loudly/slowly instead of silently reaching the real fleet; (3)
 * passive `lsof -p <pid>` polling of the real observed child process, which
 * must never show a destination other than the isolated test Postgres.
 */
import { execFileSync, spawn } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve as resolvePath } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ratioFromCounts } from '../../packages/platform/src/fulcrum/binding-measure.ts';
import { devRevenueMissionContract } from '../../packages/platform/src/fulcrum/missions/dev-revenue.ts';
import {
  createFulcrumTestContext,
  type FulcrumTestContext,
  type RunResult,
  runHolo as rawRunHolo,
} from '../harness/fulcrum-fixtures.ts';

const REPO_FILES = [
  '.spec/prds/fulcrum/02-roles.md',
  '.spec/prds/fulcrum/04-uc-lis.md',
  '.spec/prds/fulcrum/05-uc-cyc.md',
  '.spec/prds/fulcrum/07-uc-gate.md',
  '.spec/prds/fulcrum/10-e2e-testing-criteria.md',
];

// A loopback port nothing binds to — poisons any fleet/router call the
// measurement path might (incorrectly) attempt so it fails fast instead of
// silently reaching the real fleet at :4545.
const POISONED_FLEET_URL = 'http://127.0.0.1:59999';

type BindingSourceRef = {
  sourceId: string;
  sha256: string;
  normalizedText: string;
  sourceDomain: string | null;
  retrievedAt: string;
};

type BindingPackV1 = {
  packId: string;
  missionId: string;
  label: string;
  version: number;
  packDigest: string;
  sources: BindingSourceRef[];
  settings: {
    promptVersion: string;
    gateVersion: string;
    contractVersion: number;
    maxOutputTokens: number;
  };
};

type BindingInvocationV1 = {
  invocationId: string;
  stage: 'ASSAY' | 'CHALLENGE';
  ordinal: number;
  status: 'completed' | 'empty' | 'parse_error' | 'provider_error';
  emittedCount: number;
};

type BindingAttemptV1 = {
  attemptId: string;
  invocationId: string;
  ordinal: number;
  kind: 'extracted_claim' | 'refuting_claim';
  admitted: boolean;
};

type BindingCaptureV1 = {
  captureId: string;
  missionId: string;
  packId: string;
  packVersion: number;
  packDigest: string;
  settingsDigest: string;
  bindingId: string | null;
  status: 'complete' | 'incomplete';
  sourceDigests: Array<{ sourceId: string; sha256: string }>;
  invocations: BindingInvocationV1[];
  attempts: BindingAttemptV1[];
  captureDigest: string;
};

type BindingMeasurementResult = {
  schemaVersion: 1;
  captureId: string;
  packId: string;
  packVersion: number;
  packDigest: string;
  settingsDigest: string;
  bindingId: string | null;
  status: 'complete' | 'incomplete';
  counts: {
    invocations: number;
    assayEmitted: number;
    challengeEmitted: number;
    rejected: number;
    sourceCount: number;
  };
  inputDigest: string;
};

function parseJson<T>(stdout: string): T {
  return JSON.parse(stdout.trim()) as T;
}

// ─────────────────────────────────────────────────────────────────────────
// Static transitive import-graph scan — real source files, real regex-based
// edge extraction. Type-only imports (`import type ... from`) are erased at
// runtime and are never followed; only value/side-effect edges (import,
// export-from, dynamic import()) count, and only for RELATIVE specifiers
// (the executable graph WE own — bare/npm specifiers are out of scope).
// ─────────────────────────────────────────────────────────────────────────

const FORBIDDEN_IMPORT_SUBSTRINGS = [
  '/src/inference/',
  '/fulcrum/binding-capture.ts',
  '/fulcrum/model-client.ts',
];

type ImportEdge = { specifier: string; typeOnly: boolean };

function extractImportEdges(source: string): ImportEdge[] {
  const edges: ImportEdge[] = [];
  const fromRe = /\b(?:import|export)\s+(type\s+)?[^;'"]*?\bfrom\s+['"]([^'"]+)['"]/g;
  for (const m of source.matchAll(fromRe)) {
    edges.push({ specifier: m[2] as string, typeOnly: Boolean(m[1]) });
  }
  const dynamicRe = /\bimport\(\s*['"]([^'"]+)['"]\s*\)/g;
  for (const m of source.matchAll(dynamicRe)) {
    edges.push({ specifier: m[1] as string, typeOnly: false });
  }
  return edges;
}

function resolveRelativeImport(fromFile: string, specifier: string): string {
  const raw = resolvePath(dirname(fromFile), specifier);
  if (raw.endsWith('.ts') || raw.endsWith('.tsx')) return raw;
  try {
    readFileSync(`${raw}.ts`, 'utf8');
    return `${raw}.ts`;
  } catch {
    return join(raw, 'index.ts');
  }
}

function scanExecutableImportGraph(entryFile: string): {
  visited: string[];
  forbiddenHits: string[];
} {
  const visited = new Set<string>();
  const forbiddenHits: string[] = [];
  const stack = [entryFile];
  while (stack.length > 0) {
    const file = stack.pop() as string;
    if (visited.has(file)) continue;
    visited.add(file);
    const source = readFileSync(file, 'utf8');
    if (FORBIDDEN_IMPORT_SUBSTRINGS.some((needle) => file.includes(needle))) {
      forbiddenHits.push(file);
    }
    for (const edge of extractImportEdges(source)) {
      if (edge.typeOnly) continue; // erased at runtime — constructs nothing
      if (!edge.specifier.startsWith('.')) continue; // bare/external — not our graph
      const resolved = resolveRelativeImport(file, edge.specifier);
      if (!visited.has(resolved)) stack.push(resolved);
    }
  }
  return { visited: [...visited], forbiddenHits };
}

// ─────────────────────────────────────────────────────────────────────────
// Passive process-scoped network observation — polls `lsof -p <pid>` for the
// real spawned child while it runs, extracting real `local->remote` TCP
// destinations. Best-effort by nature (a fast child can outrun the poll
// loop), so callers combine it with the static scan + FLEET_URL poisoning
// above rather than relying on it alone.
// ─────────────────────────────────────────────────────────────────────────

type ObservedRun = {
  stdout: string;
  stderr: string;
  exitCode: number;
  destinations: Set<string>;
  durationMs: number;
};

function runHoloObserved(
  binHolo: string,
  argv: string[],
  env: Record<string, string | undefined>,
  cwd: string
): Promise<ObservedRun> {
  return new Promise((resolveRun, reject) => {
    const start = Date.now();
    const child = spawn(binHolo, argv, { cwd, env: { ...process.env, ...env } });
    let stdout = '';
    let stderr = '';
    const destinations = new Set<string>();
    let polling = true;

    const poll = (): void => {
      if (!polling || !child.pid) return;
      try {
        const out = execFileSync('lsof', ['-p', String(child.pid), '-a', '-i', '-n', '-P'], {
          encoding: 'utf8',
          timeout: 2_000,
        });
        for (const line of out.split('\n')) {
          const match = line.match(/->([^\s(]+)/);
          if (match?.[1]) destinations.add(match[1]);
        }
      } catch {
        // pid already exited between iterations, or lsof found nothing — expected.
      }
      setImmediate(poll);
    };
    poll();

    child.stdout.on('data', (chunk: Buffer) => {
      stdout += chunk.toString('utf8');
    });
    child.stderr.on('data', (chunk: Buffer) => {
      stderr += chunk.toString('utf8');
    });
    child.on('error', (err) => {
      polling = false;
      reject(err);
    });
    child.on('close', (code) => {
      polling = false;
      resolveRun({
        stdout,
        stderr,
        exitCode: code ?? 1,
        destinations,
        durationMs: Date.now() - start,
      });
    });
  });
}

describe('FLOW-FULCRUM-MEASUREMENT-NO-MODEL-CALL', () => {
  let ctx: FulcrumTestContext;
  function holo(argv: string[], options?: { timeoutMs?: number }): RunResult {
    return rawRunHolo(argv, {
      timeoutMs: options?.timeoutMs,
      env: {
        DATABASE_URL: ctx.databaseUrl,
        DATABASE_URL_OWNER: ctx.databaseUrl,
        HOLO_DANGEROUS_ALLOW_PROD_DB: '1',
      },
    });
  }
  function measure(argv: string[]): Promise<ObservedRun> {
    return runHoloObserved(
      ctx.binHolo,
      argv,
      {
        DATABASE_URL: ctx.databaseUrl,
        DATABASE_URL_OWNER: ctx.databaseUrl,
        HOLO_DANGEROUS_ALLOW_PROD_DB: '1',
        FLEET_URL: POISONED_FLEET_URL,
      },
      ctx.worktreeRoot
    );
  }

  let missionId: string;
  let workDir: string;
  let packA: BindingPackV1;
  let captureA: BindingCaptureV1;
  let packOneToken: BindingPackV1;
  let captureZero: BindingCaptureV1;
  let fixtureError: Error | null = null;

  beforeAll(async () => {
    ctx = await createFulcrumTestContext();
    workDir = mkdtempSync(join(tmpdir(), 'ful-plat-025-'));
    const suffix = randomBytes(4).toString('hex');
    missionId = `s04-measure-${suffix}`;

    try {
      // ── real_held_out_pack ────────────────────────────────────────────
      const contract = {
        ...devRevenueMissionContract,
        missionId,
        rootQuestion: 'What do the supplied Fulcrum repository requirement documents specify?',
        domainTiers: [{ registrableDomain: 'local.repo', tier: 'primary', tierValue: 1.0 }],
      };
      writeFileSync(join(workDir, 'contract.json'), JSON.stringify(contract, null, 2));
      const applyResult = holo(['fulcrum:mission-apply', workDir, '--json'], { timeoutMs: 60_000 });
      if (applyResult.exitCode !== 0) {
        throw new Error(
          `fulcrum:mission-apply failed (exit ${applyResult.exitCode}): ${applyResult.stderr || applyResult.stdout}`
        );
      }

      const artifacts = REPO_FILES.map((relPath) => {
        const bytes = readFileSync(join(ctx.worktreeRoot, relPath));
        return {
          path: relPath,
          title: relPath,
          sourceUrl: `file://${join(ctx.worktreeRoot, relPath)}`,
          sourceDomain: 'local.repo',
          retrievedAt: new Date().toISOString(),
          sha256: createHash('sha256').update(bytes).digest('hex'),
        };
      });
      const manifestPath = join(workDir, 'import-manifest.json');
      writeFileSync(manifestPath, JSON.stringify({ schemaVersion: 1, artifacts }, null, 2));

      const importResult = holo(
        [
          'fulcrum:binding-pack',
          'import',
          '--mission',
          missionId,
          '--manifest',
          manifestPath,
          '--label',
          's04-measure-held-out-v1',
          '--max-output-tokens',
          '4096',
          '--json',
        ],
        { timeoutMs: 60_000 }
      );
      if (importResult.exitCode !== 0) {
        throw new Error(
          `fulcrum:binding-pack import failed (exit ${importResult.exitCode}): ${importResult.stderr || importResult.stdout}`
        );
      }
      packA = parseJson<BindingPackV1>(importResult.stdout);
      const sourceIds = packA.sources.map((s) => s.sourceId);

      // ── real_completed_capture ────────────────────────────────────────
      // Real ASSAY (27B) + CHALLENGE (30B) MLX generation on the shared
      // fleet — observed 90-550s per call depending on real concurrent load
      // from other sessions on the same shared inference nodes. 1_800_000
      // (30min) gives that real headroom without faking/skipping the call.
      const captureResult = holo(
        [
          'fulcrum:binding-capture',
          'run',
          '--mission',
          missionId,
          '--pack',
          packA.packId,
          '--invocations',
          '1',
          '--idempotency-key',
          `s04-measure-A-${suffix}`,
          '--json',
        ],
        { timeoutMs: 1_800_000 }
      );
      // A nonzero exit alone is NOT a hard failure here — `binding-capture
      // run` exits 1 for a real *incomplete* capture (e.g. one stage failed)
      // while still emitting full JSON with real attempts from the OTHER
      // stage; the `attempts.length === 0` check below is what decides
      // whether this fixture has positive-measurement evidence. Only a
      // genuinely empty stdout (spawnSync timeout kill before the CLI could
      // print) is unparseable and a hard fixture failure.
      if (!captureResult.stdout.trim()) {
        throw new Error(
          `fulcrum:binding-capture run (A) produced no stdout (exit ${captureResult.exitCode}): ` +
            `${captureResult.stderr || '<empty — likely killed by spawnSync timeout>'}`
        );
      }
      captureA = parseJson<BindingCaptureV1>(captureResult.stdout);
      if (captureA.attempts.length === 0) {
        throw new Error(
          `real_completed_capture produced zero emitted attempts across ${captureA.invocations.length} ` +
            `invocation(s) — bounded run yielded no positive-measurement evidence. Invocation statuses: ` +
            `${captureA.invocations.map((i) => `${i.stage}#${i.ordinal}=${i.status}`).join(', ')}`
        );
      }

      // ── real_zero_emission (one-token settings pack; distinct settings digest) ──
      const pinResult = holo(
        [
          'fulcrum:binding-pack',
          'pin',
          '--mission',
          missionId,
          '--sources',
          sourceIds.join(','),
          '--label',
          's04-measure-one-token',
          '--max-output-tokens',
          '1',
          '--json',
        ],
        { timeoutMs: 60_000 }
      );
      if (pinResult.exitCode !== 0) {
        throw new Error(
          `fulcrum:binding-pack pin (one-token) failed (exit ${pinResult.exitCode}): ${pinResult.stderr || pinResult.stdout}`
        );
      }
      packOneToken = parseJson<BindingPackV1>(pinResult.stdout);

      const zeroResult = holo(
        [
          'fulcrum:binding-capture',
          'run',
          '--mission',
          missionId,
          '--pack',
          packOneToken.packId,
          '--invocations',
          '1',
          '--idempotency-key',
          `s04-measure-zero-${suffix}`,
          '--json',
        ],
        { timeoutMs: 1_800_000 }
      );
      // Same reasoning as captureA above: this fixture is EXPECTED to often
      // exit 1 (a token-limited request that can't emit a complete claim is
      // exactly the "incomplete audit history" this fixture models) while
      // still printing full JSON. Only empty stdout is a hard failure.
      if (!zeroResult.stdout.trim()) {
        throw new Error(
          `fulcrum:binding-capture run (zero-emission) produced no stdout (exit ${zeroResult.exitCode}): ` +
            `${zeroResult.stderr || '<empty — likely killed by spawnSync timeout>'}`
        );
      }
      captureZero = parseJson<BindingCaptureV1>(zeroResult.stdout);
    } catch (err) {
      fixtureError = err instanceof Error ? err : new Error(String(err));
    }
    // Real ASSAY+CHALLENGE generation on the shared fleet (two full 27B/30B
    // MLX invocations per capture, each observed to take 90-550s depending
    // on real concurrent load from other sessions on the same shared
    // inference nodes) routinely exceeds a 900s combined budget across BOTH
    // captures. 3_600_000 (60min) gives real headroom for two 30min-budgeted
    // captures without faking/skipping either call.
  }, 3_600_000);

  afterAll(async () => {
    await ctx?.dispose();
    if (workDir) rmSync(workDir, { recursive: true, force: true });
  }, 300_000);

  it('AC-1: measurement performs no model request', async () => {
    if (fixtureError) throw fixtureError;

    // ── static transitive import-graph scan ───────────────────────────
    const entry = join(
      ctx.worktreeRoot,
      'packages/platform/src/cli/commands/fulcrum-binding-measure.ts'
    );
    const scan = scanExecutableImportGraph(entry);
    expect(scan.forbiddenHits).toEqual([]);
    expect(scan.visited.length).toBeGreaterThan(3); // not a vacuous scan
    expect(scan.visited.some((f) => f.endsWith('/fulcrum/binding-measure.ts'))).toBe(true);
    expect(scan.visited.some((f) => f.endsWith('/db/client.ts'))).toBe(true);

    // ── DB row-count snapshot before ──────────────────────────────────
    const before = await ctx.sql<{ t: string; n: string }[]>`
      SELECT 'captures' AS t, COUNT(*)::text AS n FROM fulcrum_binding_captures
      UNION ALL SELECT 'invocations', COUNT(*)::text FROM fulcrum_binding_invocations
      UNION ALL SELECT 'attempts', COUNT(*)::text FROM fulcrum_binding_attempts
    `;
    const invocationIdsBefore = (
      await ctx.sql<{ id: string }[]>`
        SELECT id::text AS id FROM fulcrum_binding_invocations WHERE capture_id = ${captureA.captureId}
      `
    ).map((r) => r.id);

    // ── real observed run, twice, each with a poisoned FLEET_URL ──────
    const first = await measure(['fulcrum:binding-measure', captureA.captureId, '--json']);
    const second = await measure(['fulcrum:binding-measure', captureA.captureId, '--json']);

    expect(first.exitCode).toBe(0);
    expect(second.exitCode).toBe(0);
    expect(first.durationMs).toBeLessThan(30_000);
    expect(second.durationMs).toBeLessThan(30_000);

    const firstResult = parseJson<BindingMeasurementResult>(first.stdout);
    const secondResult = parseJson<BindingMeasurementResult>(second.stdout);

    expect(firstResult.counts.assayEmitted + firstResult.counts.challengeEmitted).toBeGreaterThan(
      0
    );
    expect(firstResult.counts.assayEmitted + firstResult.counts.challengeEmitted).toBe(
      captureA.attempts.length
    );
    expect(firstResult.inputDigest).toBe(captureA.captureDigest);
    expect(secondResult.inputDigest).toBe(captureA.captureDigest);
    expect(firstResult.inputDigest).toBe(secondResult.inputDigest);
    expect(firstResult.counts).toEqual(secondResult.counts);

    // ── passive network observation: only the isolated test Postgres ──
    const allDestinations = new Set([...first.destinations, ...second.destinations]);
    const dbUrl = new URL(ctx.databaseUrl);
    const dbPort = dbUrl.port || '5432';
    for (const destination of allDestinations) {
      expect(destination.endsWith(`:${dbPort}`)).toBe(true);
    }
    expect(allDestinations.size).toBeGreaterThan(0);
    // The poisoned FLEET_URL port must never appear as an observed destination.
    for (const destination of allDestinations) {
      expect(destination).not.toContain(':59999');
    }

    // ── zero mutation ──────────────────────────────────────────────────
    const after = await ctx.sql<{ t: string; n: string }[]>`
      SELECT 'captures' AS t, COUNT(*)::text AS n FROM fulcrum_binding_captures
      UNION ALL SELECT 'invocations', COUNT(*)::text FROM fulcrum_binding_invocations
      UNION ALL SELECT 'attempts', COUNT(*)::text FROM fulcrum_binding_attempts
    `;
    expect(after).toEqual(before);
    const invocationIdsAfter = (
      await ctx.sql<{ id: string }[]>`
        SELECT id::text AS id FROM fulcrum_binding_invocations WHERE capture_id = ${captureA.captureId}
      `
    ).map((r) => r.id);
    expect(new Set(invocationIdsAfter)).toEqual(new Set(invocationIdsBefore));
  });

  it('AC-2: ratios enforce floors without inventing a rate', async () => {
    if (fixtureError) throw fixtureError;

    // Prove the real measurement command's persisted-input connection first.
    const connected = await measure(['fulcrum:binding-measure', captureA.captureId, '--json']);
    expect(connected.exitCode).toBe(0);
    const connectedResult = parseJson<BindingMeasurementResult>(connected.stdout);
    expect(connectedResult.captureId).toBe(captureA.captureId);

    const measured = ratioFromCounts({
      numerator: 17,
      denominator: 20,
      minimumAttempts: 20,
      sourceCount: 5,
      minimumSources: 5,
    });
    expect(measured).toEqual({
      state: 'measured',
      numerator: 17,
      denominator: 20,
      rate: 0.85,
      sourceCount: 5,
    });

    const belowAttemptFloor = ratioFromCounts({
      numerator: 16,
      denominator: 19,
      minimumAttempts: 20,
      sourceCount: 5,
      minimumSources: 5,
    });
    expect(belowAttemptFloor.state).toBe('insufficient_n');
    expect(belowAttemptFloor.rate).toBeNull();
    expect(belowAttemptFloor.numerator).toBe(16);
    expect(belowAttemptFloor.denominator).toBe(19);

    const zeroDenominator = ratioFromCounts({
      numerator: 0,
      denominator: 0,
      minimumAttempts: 20,
      sourceCount: 5,
      minimumSources: 5,
    });
    expect(zeroDenominator.state).toBe('insufficient_n');
    expect(zeroDenominator.rate).toBeNull();

    const belowSourceFloor = ratioFromCounts({
      numerator: 17,
      denominator: 20,
      minimumAttempts: 20,
      sourceCount: 4,
      minimumSources: 5,
    });
    expect(belowSourceFloor.state).toBe('insufficient_n');
    expect(belowSourceFloor.rate).toBeNull();
    expect(belowSourceFloor.numerator).toBe(17);
    expect(belowSourceFloor.denominator).toBe(20);

    expect(() =>
      ratioFromCounts({ numerator: 21, denominator: 20, minimumAttempts: 20 })
    ).toThrowError(/FULCRUM_METRIC_COUNTS_INVALID/);
    expect(() =>
      ratioFromCounts({ numerator: 1.5, denominator: 2, minimumAttempts: 1 })
    ).toThrowError(/FULCRUM_METRIC_COUNTS_INVALID/);
    expect(() =>
      ratioFromCounts({ numerator: -1, denominator: 2, minimumAttempts: 1 })
    ).toThrowError(/FULCRUM_METRIC_COUNTS_INVALID/);
  });

  it('AC-3: comparison refuses a different pinned input', async () => {
    if (fixtureError) throw fixtureError;

    expect(packOneToken.packDigest).not.toBe(packA.packDigest);

    const compared = await measure([
      'fulcrum:binding-measure',
      captureA.captureId,
      '--compare',
      captureZero.captureId,
      '--json',
    ]);
    expect(compared.exitCode).not.toBe(0);
    expect(compared.stdout + compared.stderr).toContain('FULCRUM_CAPTURE_INCOMPARABLE');

    const soloAgain = await measure(['fulcrum:binding-measure', captureA.captureId, '--json']);
    expect(soloAgain.exitCode).toBe(0);
    const soloResult = parseJson<BindingMeasurementResult>(soloAgain.stdout);
    expect(soloResult.inputDigest).toBe(captureA.captureDigest);
    expect(soloResult.counts.assayEmitted + soloResult.counts.challengeEmitted).toBeGreaterThan(0);
  });

  it('AC-4: missing capture fails without automatic collection', async () => {
    if (fixtureError) throw fixtureError;

    const before = await ctx.sql<{ t: string; n: string }[]>`
      SELECT 'captures' AS t, COUNT(*)::text AS n FROM fulcrum_binding_captures
      UNION ALL SELECT 'invocations', COUNT(*)::text FROM fulcrum_binding_invocations
    `;

    const okRun = await measure(['fulcrum:binding-measure', captureA.captureId, '--json']);
    expect(okRun.exitCode).toBe(0);
    const okResult = parseJson<BindingMeasurementResult>(okRun.stdout);
    expect(okResult.captureId).toBe(captureA.captureId);
    expect(okResult.counts.assayEmitted + okResult.counts.challengeEmitted).toBeGreaterThan(0);

    const missingRun = await measure([
      'fulcrum:binding-measure',
      '00000000-0000-0000-0000-000000000000',
      '--json',
    ]);
    expect(missingRun.exitCode).not.toBe(0);
    expect(missingRun.stdout + missingRun.stderr).toContain('FULCRUM_CAPTURE_NOT_FOUND');

    const after = await ctx.sql<{ t: string; n: string }[]>`
      SELECT 'captures' AS t, COUNT(*)::text AS n FROM fulcrum_binding_captures
      UNION ALL SELECT 'invocations', COUNT(*)::text FROM fulcrum_binding_invocations
    `;
    expect(after).toEqual(before);
  });
});
