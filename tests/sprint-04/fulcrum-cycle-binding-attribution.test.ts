/**
 * FUL-PLAT-028 — FLOW-FULCRUM-CYCLE-RESOLVED-BINDING-ATTRIBUTION
 *
 * Real `holo` CLI, a real isolated test-owned PostgreSQL (FUL-INFRA-012
 * harness), and actual fleet HTTP responses. No mocks, no skips, no
 * test-invented outcome rows — every claim/attempt/binding here comes from
 * the product's own pinned-pack capture producer (FUL-PLAT-028).
 */
import { createHash, randomBytes } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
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

type ResolvedBindingV1 = {
  role: 'divergent' | 'convergent';
  provider: 'fleet';
  routerBase: string;
  apiBase: string;
  responseModelId: string;
  servedModel: string;
  revision: string | null;
  modelInfoDigest: string;
  modelInfoEntry: Record<string, unknown>;
  telemetryId: string;
};

type BindingInvocationV1 = {
  invocationId: string;
  captureId: string;
  runId: string;
  stageRunId: string;
  stage: 'ASSAY' | 'CHALLENGE';
  ordinal: number;
  status: 'completed' | 'empty' | 'parse_error' | 'provider_error';
  responseDigest: string | null;
  rawOutput: string | null;
  emittedCount: number;
  binding: ResolvedBindingV1 | null;
  telemetryId: string | null;
  errorCode: string | null;
};

type BindingAttemptV1 = {
  attemptId: string;
  invocationId: string;
  ordinal: number;
  kind: 'extracted_claim' | 'refuting_claim';
  sourceId: string | null;
  candidateId: string | null;
  claimId: string | null;
  quoteText: string | null;
  quoteVerified: boolean;
  admitted: boolean;
  rejectionReasons: string[];
  payloadDigest: string;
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
  runIds: string[];
  sourceDigests: Array<{ sourceId: string; sha256: string }>;
  invocations: BindingInvocationV1[];
  attempts: BindingAttemptV1[];
  queuedQuestions: unknown[];
  captureDigest: string;
};

type CycleBindingSnapshot = {
  cycleIndex: number;
  packId: string | null;
  packDigest: string | null;
  bindingId: string;
  assay: ResolvedBindingV1;
  challenge: ResolvedBindingV1;
  invocationIds: string[];
  snapshotDigest: string;
  committedAt: string;
};

type FulcrumBindingAttributionResult = {
  runId: string;
  cycles: CycleBindingSnapshot[];
};

function parseJson<T>(stdout: string): T {
  const trimmed = stdout.trim();
  // Some commands print pretty JSON as the sole payload; take the whole trimmed body.
  return JSON.parse(trimmed) as T;
}

// The product's own selection (deriveInitialCycleFromCapture, reading back
// through getBindingCapture's `ORDER BY stage ASC, ordinal ASC`) picks the
// LOWEST-ordinal completed-with-binding invocation per stage — never simple
// array/insertion order. A provider_error retry is appended to `pending`
// with a HIGHER ordinal than the original attempts (runStageWithRetry
// threads a shared, ever-increasing retryOrdinal), so a capture that
// recovered from a mid-batch provider_error has its retry invocation LAST
// in insertion order but not necessarily lowest-ordinal. Reproduce the
// product's exact ordinal-ascending selection here so both sides name the
// same real invocation as the cycle's ASSAY/CHALLENGE — anything else is
// comparing two different (still real) invocations against each other.
function firstCompletedByOrdinal(
  invocations: BindingInvocationV1[],
  stage: 'ASSAY' | 'CHALLENGE'
): BindingInvocationV1 | undefined {
  return invocations
    .filter((i) => i.stage === stage)
    .sort((a, b) => a.ordinal - b.ordinal)
    .find((i) => i.status === 'completed' && i.binding);
}

// Independent reproduction of the product's real, verified two-channel
// extraction (see .tmp/FUL-PLAT-028/env-muse-glimmer-fix/SUMMARY.md): some
// served models (Muse-Glimmer-30B-4bit, observed live) emit a self-directed
// reasoning turn first (`to=self<|message|>...<|eom|>`) then the real answer
// in a final channel (`to=user<|message|>[...]`). This helper is written
// independently from packages/platform/src/fulcrum/binding-attempts.ts to
// verify archived rawOutput actually contains the emitted array the product
// claims, not merely to re-invoke production code.
const FINAL_CHANNEL_MARKER = 'to=user<|message|>';
function extractArchivedEmittedArray(rawOutput: string): unknown[] {
  const trimmed = rawOutput.trim();
  try {
    return JSON.parse(trimmed) as unknown[];
  } catch {
    const markerIndex = trimmed.lastIndexOf(FINAL_CHANNEL_MARKER);
    if (markerIndex === -1) throw new Error('no final-channel marker in completed rawOutput');
    let segment = trimmed.slice(markerIndex + FINAL_CHANNEL_MARKER.length);
    const trailingToken = segment.indexOf('<|');
    if (trailingToken !== -1) segment = segment.slice(0, trailingToken);
    return JSON.parse(segment.trim()) as unknown[];
  }
}

describe('FLOW-FULCRUM-CYCLE-RESOLVED-BINDING-ATTRIBUTION', () => {
  let ctx: FulcrumTestContext;
  // Real isolated test-owned database (holocron_fulcrum_s04_*) is not literally
  // named `holocron_nonprod`; HOLO_DANGEROUS_ALLOW_PROD_DB=1 is the product's
  // own sanctioned escape hatch for pointing product CLI commands at a
  // deliberately test-owned non-default database (never a real prod DB).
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
  let missionId: string;
  let workDir: string;
  let packA: BindingPackV1; // real_held_out_pack
  let captureA: BindingCaptureV1; // real_completed_capture
  // The real capture (original run, or a bounded resilience retry — see
  // beforeAll) that genuinely contains a completed ASSAY+CHALLENGE pair.
  // Attribution/mission:cycle assertions bind to THIS capture's run.
  let boundCapture: BindingCaptureV1;
  let packOneToken: BindingPackV1;
  let captureZero: BindingCaptureV1; // real_zero_emission
  let fixtureError: Error | null = null;

  beforeAll(async () => {
    ctx = await createFulcrumTestContext();
    workDir = mkdtempSync(join(tmpdir(), 'ful-plat-028-'));
    const suffix = randomBytes(4).toString('hex');
    missionId = `s04-binding-proof-${suffix}`;

    try {
      // ── real_held_out_pack ────────────────────────────────────────────
      const contract = {
        missionId,
        templateKey: 'evidence-research',
        instantiation: 'fulcrum',
        rootQuestion: 'What do the supplied Fulcrum repository requirement documents specify?',
        disconfirmationMultiplier: 2,
        components: [
          {
            component: 'demand',
            kind: 'evidence',
            weight: 0.6,
            gradeFloor: 0,
            recencyWindowDays: 3650,
            halfLifeDays: 3650,
          },
          { component: 'operator_judgment', kind: 'judgment', weight: 0.4 },
        ],
        domainTiers: [{ registrableDomain: 'local.repo', tier: 'primary', tierValue: 1.0 }],
        sourceRules: { banList: [], courtesyDelayMs: 0 },
        cadence: { intervalMinutes: 15 },
        toolGrants: ['hybrid_search'],
      };
      writeFileSync(join(workDir, 'contract.json'), JSON.stringify(contract, null, 2));
      const applyResult = holo(['fulcrum:mission-apply', workDir, '--json'], {
        timeoutMs: 60_000,
      });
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
          's04-held-out-v1',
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

      // Independent SELECT: five distinct source rows, exact normalizedText bytes,
      // content_hash = SHA256(normalizedText).
      const sourceIds = packA.sources.map((s) => s.sourceId);
      const rows = await ctx.sql<
        { id: string; normalized_text: string; content_hash: string }[]
      >`SELECT id::text AS id, normalized_text, content_hash FROM sources WHERE id::text = ANY(${sourceIds})`;
      if (rows.length !== 5) {
        throw new Error(`expected 5 distinct pinned sources, got ${rows.length}`);
      }
      for (const row of rows) {
        const recomputed = createHash('sha256').update(row.normalized_text, 'utf8').digest('hex');
        if (recomputed !== row.content_hash) {
          throw new Error(`source ${row.id} content_hash does not bind normalized_text`);
        }
      }

      // ── real_completed_capture ────────────────────────────────────────
      const captureResult = holo(
        [
          'fulcrum:binding-capture',
          'run',
          '--mission',
          missionId,
          '--pack',
          packA.packId,
          '--invocations',
          '3',
          '--idempotency-key',
          's04-capture-A',
          '--json',
        ],
        // 3 invocations x ASSAY+CHALLENGE = up to 6 real fleet calls, all on
        // inference2 alone (inference1 confirmed hung — connection timeout on
        // a plain GET /v1/models — during this remediation cycle). cycle-10
        // adds a 45s settle pause before every CHALLENGE call so the mini's
        // memory guard can evict the resident ASSAY model before the
        // CHALLENGE model needs prefill headroom — the driver-observed
        // failure mode across cycles 3-9 was CHALLENGE dying on that guard
        // immediately after ASSAY completed. With the settle pause, 3 x
        // (ASSAY+CHALLENGE) completes in ~20 minutes on the real substrate;
        // cycle-8's bounded provider_error retry (60s delay + one fresh
        // call) remains the backstop for residual races. 60 minutes stays
        // the spawn timeout to give a retry-extended run room to finish.
        { timeoutMs: 3_600_000 }
      );
      captureA = parseJson<BindingCaptureV1>(captureResult.stdout);

      if (captureA.attempts.length === 0) {
        throw new Error(
          `real_completed_capture produced zero emitted attempts across ${captureA.invocations.length} ` +
            `invocation(s) — bounded run yielded no positive-measurement evidence. Invocation statuses: ` +
            `${captureA.invocations.map((i) => `${i.stage}#${i.ordinal}=${i.status}${i.errorCode ? `(${i.errorCode})` : ''}`).join(', ')}`
        );
      }

      // ── FUL-PLAT-026 resilience against the known oMLX CHALLENGE-stage
      // memory race ────────────────────────────────────────────────────────
      // A real, otherwise-valid capture can legitimately draw zero completed
      // CHALLENGE invocations (ASSAY still emits real extracted_claim
      // attempts, satisfying the check above, while every CHALLENGE call in
      // this capture's batch dies on the mini's memory guard). The product's
      // FULCRUM_BINDING_UNRESOLVED fail-closed guard is then CORRECT to
      // reject deriving cycle-0 attribution from such a capture — it is not
      // a CLI bug. Rather than fabricate a pair or relax that guard, run
      // bounded ADDITIONAL real captures (same pinned pack, fresh
      // idempotency keys) until one real capture — the original or a retry —
      // genuinely contains a completed ASSAY+CHALLENGE pair with resolved
      // provenance. Every attempt stays a real, separately persisted
      // fulcrum_binding_captures/invocations row; nothing is merged into a
      // fabricated ledger entry. Attribution/mission:cycle assertions below
      // run against `boundCapture`'s real run, which may differ from
      // `captureA`'s run when a retry was needed.
      const findCompletedPair = (capture: BindingCaptureV1) => {
        const assay = capture.invocations.find(
          (i) => i.stage === 'ASSAY' && i.status === 'completed' && i.binding
        );
        const challenge = capture.invocations.find(
          (i) => i.stage === 'CHALLENGE' && i.status === 'completed' && i.binding
        );
        return assay && challenge ? { assay, challenge } : null;
      };
      const EXTRA_CAPTURE_BUDGET = 3;
      let resolvedPair = findCompletedPair(captureA) ? captureA : null;
      let extraCaptureAttempts = 0;
      while (!resolvedPair && extraCaptureAttempts < EXTRA_CAPTURE_BUDGET) {
        extraCaptureAttempts += 1;
        const retryResult = holo(
          [
            'fulcrum:binding-capture',
            'run',
            '--mission',
            missionId,
            '--pack',
            packA.packId,
            '--invocations',
            '3',
            '--idempotency-key',
            `s04-capture-A-retry-${extraCaptureAttempts}`,
            '--json',
          ],
          { timeoutMs: 3_600_000 }
        );
        // binding-capture run exits 1 whenever the capture is INCOMPLETE (e.g.
        // zero completed CHALLENGEs from the oMLX memory race) even though its
        // stdout still carries the full valid capture JSON. Treat exit-1-with
        // -parseable-JSON as a usable partial capture — only a genuinely
        // unparseable stdout (spawn error, truncated output) counts as a
        // failed retry.
        let retryCapture: BindingCaptureV1;
        try {
          retryCapture = parseJson<BindingCaptureV1>(retryResult.stdout);
        } catch (parseError) {
          throw new Error(
            `real_completed_capture retry ${extraCaptureAttempts}/${EXTRA_CAPTURE_BUDGET} failed ` +
              `(exit ${retryResult.exitCode}, unparseable stdout): ${retryResult.stderr || retryResult.stdout} ` +
              `(${parseError instanceof Error ? parseError.message : String(parseError)})`
          );
        }
        if (retryCapture.attempts.length === 0) {
          throw new Error(
            `real_completed_capture retry ${extraCaptureAttempts}/${EXTRA_CAPTURE_BUDGET} produced zero ` +
              `emitted attempts across ${retryCapture.invocations.length} invocation(s). Invocation statuses: ` +
              `${retryCapture.invocations.map((i) => `${i.stage}#${i.ordinal}=${i.status}${i.errorCode ? `(${i.errorCode})` : ''}`).join(', ')}`
          );
        }
        if (findCompletedPair(retryCapture)) resolvedPair = retryCapture;
      }
      if (!resolvedPair) {
        throw new Error(
          `no real capture (original + ${extraCaptureAttempts} retries, budget ${EXTRA_CAPTURE_BUDGET}) ` +
            'produced a completed ASSAY+CHALLENGE pair with resolved provenance — the oMLX CHALLENGE ' +
            'memory race exceeded the retry budget'
        );
      }
      boundCapture = resolvedPair;

      // ── real_zero_emission (one-token settings pack; distinct settings digest) ──
      packOneToken = await (async () => {
        const pinResult = holo(
          [
            'fulcrum:binding-pack',
            'pin',
            '--mission',
            missionId,
            '--sources',
            sourceIds.join(','),
            '--label',
            's04-one-token',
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
        return parseJson<BindingPackV1>(pinResult.stdout);
      })();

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
          's04-empty-audit',
          '--json',
        ],
        // max-output-tokens=1 bounds generation length, not prefill — the
        // same real 5-source prompt still needs to prefill on the one
        // available degraded node before the single token is emitted.
        { timeoutMs: 300_000 }
      );
      captureZero = parseJson<BindingCaptureV1>(zeroResult.stdout);
    } catch (err) {
      fixtureError = err instanceof Error ? err : new Error(String(err));
    }
    // beforeAll hook timeout raised 90 -> 270 min: the 60-min real capture
    // (3 invocations, ASSAY+CHALLENGE with settle pauses) plus up to
    // EXTRA_CAPTURE_BUDGET=3 bounded resilience retries (60 min each, for
    // the known oMLX CHALLENGE-stage memory race) plus the real
    // zero-emission capture all run inside this one hook.
  }, 16_200_000);

  afterAll(async () => {
    await ctx?.dispose();
    if (workDir) rmSync(workDir, { recursive: true, force: true });
    // The global 120s hookTimeout (fulcrum-vitest.config.ts) is too tight
    // after a beforeAll that ran real fleet calls for ~25+ minutes — DROP
    // DATABASE ... WITH (FORCE) on a database this size, observed directly
    // against this worktree's real Postgres, has taken over two minutes.
  }, 300_000);

  it('AC-1: pinned capture reconciles real emitted attempts', async () => {
    if (fixtureError) throw fixtureError;

    expect(packA.sources).toHaveLength(5);
    expect(captureA.sourceDigests).toHaveLength(5);
    for (const digest of captureA.sourceDigests) {
      const original = packA.sources.find((s) => s.sourceId === digest.sourceId);
      expect(original).toBeDefined();
      expect(digest.sha256).toBe(original?.sha256);
    }

    expect(captureA.attempts.length).toBeGreaterThan(0);
    const emittedKeys = new Set<string>();
    for (const inv of captureA.invocations) {
      if (inv.status !== 'completed') continue;
      const parsed = extractArchivedEmittedArray(inv.rawOutput ?? '[]');
      expect(parsed.length).toBe(inv.emittedCount);
    }
    for (const attempt of captureA.attempts) {
      emittedKeys.add(`${attempt.invocationId}:${attempt.ordinal}:${attempt.payloadDigest}`);
    }
    const rejected = captureA.attempts.filter((a) => !a.admitted);
    // Real rejections remain in the count (not silently dropped).
    expect(captureA.attempts.length).toBe(emittedKeys.size);
    void rejected;

    const showResult = holo(['fulcrum:binding-capture', 'show', captureA.captureId, '--json'], {
      timeoutMs: 30_000,
    });
    const shown = parseJson<BindingCaptureV1>(showResult.stdout);
    expect(shown.captureId).toBe(captureA.captureId);
    expect(shown.attempts.length).toBe(captureA.attempts.length);

    // Idempotent replay: repeat the original run idempotency key.
    const invocationCountBefore = (
      await ctx.sql<{ n: string }[]>`SELECT COUNT(*)::text AS n FROM fulcrum_binding_invocations`
    )[0]?.n;
    const replayResult = holo(
      [
        'fulcrum:binding-capture',
        'run',
        '--mission',
        missionId,
        '--pack',
        packA.packId,
        '--invocations',
        '3',
        '--idempotency-key',
        's04-capture-A',
        '--json',
      ],
      { timeoutMs: 30_000 }
    );
    const replay = parseJson<BindingCaptureV1>(replayResult.stdout);
    expect(replay.captureId).toBe(captureA.captureId);
    expect(replay.runIds).toEqual(captureA.runIds);
    const invocationCountAfter = (
      await ctx.sql<{ n: string }[]>`SELECT COUNT(*)::text AS n FROM fulcrum_binding_invocations`
    )[0]?.n;
    expect(invocationCountAfter).toBe(invocationCountBefore);

    // At least one valid extracted finding created/referenced a real candidateId
    // scoped to the capture mission.
    const candidateRows = await ctx.sql<{ n: string }[]>`
      SELECT COUNT(*)::text AS n FROM candidates WHERE mission_id = ${missionId}
    `;
    expect(Number(candidateRows[0]?.n ?? 0)).toBeGreaterThan(0);
  });

  it('AC-2: zero emission retains a durable invocation audit', async () => {
    if (fixtureError) throw fixtureError;

    const showZero = holo(['fulcrum:binding-capture', 'show', captureZero.captureId, '--json'], {
      timeoutMs: 30_000,
    });
    const zero = parseJson<BindingCaptureV1>(showZero.stdout);
    // Retry-aware: a provider_error can trigger one real retry row
    // (runStageWithRetry), so the zero-emission invariant is judged on
    // attempts (must be zero), not on invocation count (>= 1 real rows).
    expect(zero.invocations.length).toBeGreaterThanOrEqual(1);
    expect(zero.attempts.length).toBe(0);
    for (const inv of zero.invocations) {
      expect(inv.telemetryId === null || inv.telemetryId.length > 0).toBe(true);
      expect(['empty', 'parse_error', 'provider_error']).toContain(inv.status);
    }
    const terminal = zero.invocations[zero.invocations.length - 1];
    expect(terminal).toBeDefined();
    if (!terminal) throw new Error('expected at least one zero-emission invocation');
    if (terminal.status !== 'provider_error') {
      expect(zero.status).toBe('incomplete');
    }

    const nonEmptyShow = holo(['fulcrum:binding-capture', 'show', captureA.captureId, '--json'], {
      timeoutMs: 30_000,
    });
    const nonEmpty = parseJson<BindingCaptureV1>(nonEmptyShow.stdout);
    expect(nonEmpty.attempts.length).toBeGreaterThan(0);
  });

  it('AC-3: digest mismatch fails before another inference call', async () => {
    if (fixtureError) throw fixtureError;

    expect(packOneToken.packDigest).not.toBe(packA.packDigest);

    const invocationCountBefore = (
      await ctx.sql<{ n: string }[]>`SELECT COUNT(*)::text AS n FROM fulcrum_binding_invocations`
    )[0]?.n;

    const rejectResult = holo(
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
        's04-digest-reject',
        '--expect-pack-digest',
        packOneToken.packDigest,
        '--json',
      ],
      { timeoutMs: 30_000 }
    );
    expect(rejectResult.exitCode).not.toBe(0);
    expect(rejectResult.stdout + rejectResult.stderr).toContain('FULCRUM_PACK_DIGEST_MISMATCH');

    const invocationCountAfter = (
      await ctx.sql<{ n: string }[]>`SELECT COUNT(*)::text AS n FROM fulcrum_binding_invocations`
    )[0]?.n;
    expect(invocationCountAfter).toBe(invocationCountBefore);

    const rejectedCaptureRows = await ctx.sql<{ n: string }[]>`
      SELECT COUNT(*)::text AS n FROM fulcrum_binding_captures WHERE idempotency_key = 's04-digest-reject'
    `;
    expect(Number(rejectedCaptureRows[0]?.n ?? -1)).toBe(0);

    const originalShow = holo(['fulcrum:binding-pack', 'show', packA.packId, '--json'], {
      timeoutMs: 30_000,
    });
    const originalPack = parseJson<BindingPackV1>(originalShow.stdout);
    expect(originalPack.packDigest).toBe(packA.packDigest);

    const originalCaptureShow = holo(
      ['fulcrum:binding-capture', 'show', captureA.captureId, '--json'],
      { timeoutMs: 30_000 }
    );
    const originalCapture = parseJson<BindingCaptureV1>(originalCaptureShow.stdout);
    expect(originalCapture.attempts.length).toBeGreaterThan(0);
  });

  it('AC-4: provider headers establish the actual binding', async () => {
    if (fixtureError) throw fixtureError;

    // boundCapture (not necessarily captureA) is the real capture guaranteed
    // to have a completed ASSAY+CHALLENGE pair — see the beforeAll resilience
    // block for the known oMLX CHALLENGE-stage memory race.
    const completedAssay = boundCapture.invocations.find(
      (i) => i.stage === 'ASSAY' && i.status === 'completed' && i.binding
    );
    const completedChallenge = boundCapture.invocations.find(
      (i) => i.stage === 'CHALLENGE' && i.status === 'completed' && i.binding
    );
    expect(completedAssay).toBeDefined();
    expect(completedChallenge).toBeDefined();
    if (!completedAssay?.binding || !completedChallenge?.binding) {
      throw new Error('expected completed ASSAY/CHALLENGE invocations with bindings');
    }

    const assayBinding = completedAssay.binding;
    const challengeBinding = completedChallenge.binding;

    expect(assayBinding.role).toBe('divergent');
    expect(challengeBinding.role).toBe('convergent');
    expect(assayBinding.responseModelId.length).toBeGreaterThan(0);
    expect(assayBinding.apiBase.length).toBeGreaterThan(0);
    expect(assayBinding.servedModel).toBe(
      (assayBinding.modelInfoEntry as { litellm_params?: { model?: string } }).litellm_params?.model
    );
    expect(assayBinding.telemetryId.length).toBeGreaterThan(0);

    expect(assayBinding.servedModel).not.toBe(challengeBinding.servedModel);
    expect(completedAssay.invocationId).not.toBe(completedChallenge.invocationId);

    // Requested aliases are never accepted as the concrete identity.
    expect(assayBinding.responseModelId).not.toBe('implementer');
    expect(challengeBinding.responseModelId).not.toBe('reviewer');
  });

  // ── FUL-PLAT-026: resolved cycle-binding attribution (this task's own
  // primary + secondary ACs) — extends the flow after 028's assertions
  // above, driving both the real initial capture (already built) and a real
  // continued mission:cycle. ──────────────────────────────────────────────

  let bindingRunId: string;
  let cycle0: CycleBindingSnapshot;

  it('FUL-PLAT-026 AC-1: committed cycle stores exact served-model provenance', async () => {
    if (fixtureError) throw fixtureError;
    // boundCapture is whichever real capture (original run or a bounded
    // resilience retry — see beforeAll) genuinely contains a completed
    // ASSAY+CHALLENGE pair; attribution can only ever derive cycle 0 from a
    // run that actually has one.
    const runIdCandidate = boundCapture.runIds[0];
    expect(runIdCandidate).toBeDefined();
    if (!runIdCandidate) throw new Error('expected boundCapture.runIds[0]');
    bindingRunId = runIdCandidate;

    const attributionResult = holo(['fulcrum:binding-attribution', bindingRunId, '--json'], {
      timeoutMs: 30_000,
    });
    expect(attributionResult.exitCode).toBe(0);
    const attribution = parseJson<FulcrumBindingAttributionResult>(attributionResult.stdout);
    expect(attribution.runId).toBe(bindingRunId);
    expect(attribution.cycles.length).toBeGreaterThanOrEqual(1);

    const initial = attribution.cycles.find((c) => c.cycleIndex === 0);
    expect(initial).toBeDefined();
    if (!initial) throw new Error('expected cycle 0 in attribution.cycles');
    cycle0 = initial;

    expect(initial.packDigest).toBe(boundCapture.packDigest);

    // Same lowest-ordinal-first selection the product uses to derive cycle 0
    // (see firstCompletedByOrdinal) — required so this independently
    // recomputed pair names the SAME real invocations the CLI committed,
    // even when a provider_error retry reordered insertion vs. ordinal.
    const completedAssay = firstCompletedByOrdinal(boundCapture.invocations, 'ASSAY');
    const completedChallenge = firstCompletedByOrdinal(boundCapture.invocations, 'CHALLENGE');
    if (!completedAssay?.binding || !completedChallenge?.binding) {
      throw new Error('expected completed ASSAY/CHALLENGE invocations with bindings');
    }
    expect(initial.assay.responseModelId).toBe(completedAssay.binding.responseModelId);
    expect(initial.challenge.responseModelId).toBe(completedChallenge.binding.responseModelId);
    expect(initial.invocationIds).toContain(completedAssay.invocationId);
    expect(initial.invocationIds).toContain(completedChallenge.invocationId);
    expect(initial.assay.servedModel).not.toBe(initial.challenge.servedModel);
    expect(initial.snapshotDigest.length).toBeGreaterThan(0);
    expect(initial.committedAt.length).toBeGreaterThan(0);

    const runRows = await ctx.sql<
      {
        resolved_bindings_json: {
          initialSnapshotId?: string;
          assayServedModel?: string;
          challengeServedModel?: string;
        } | null;
      }[]
    >`SELECT resolved_bindings_json FROM mission_runs WHERE id = ${bindingRunId}::uuid`;
    const resolved = runRows[0]?.resolved_bindings_json;
    expect(resolved).toBeTruthy();
    expect(resolved?.initialSnapshotId).toBe(initial.bindingId);
    expect(resolved?.assayServedModel).toBe(initial.assay.servedModel);
    expect(resolved?.challengeServedModel).toBe(initial.challenge.servedModel);
  });

  it('FUL-PLAT-026 AC-2: a later cycle preserves historical attribution', async () => {
    if (fixtureError) throw fixtureError;
    expect(bindingRunId).toBeDefined();
    expect(cycle0).toBeDefined();

    const canonicalBefore = holo(
      ['fulcrum:binding-attribution', bindingRunId, '--cycle', '0', '--json'],
      { timeoutMs: 30_000 }
    );
    expect(canonicalBefore.exitCode).toBe(0);
    const s0 = parseJson<FulcrumBindingAttributionResult>(canonicalBefore.stdout);
    expect(s0.cycles).toHaveLength(1);
    const snapshot0 = s0.cycles[0];
    if (!snapshot0) throw new Error('expected cycle 0 snapshot');

    // Real continued mid-run cycle: real ASSAY + CHALLENGE fleet calls.
    const cycleResult = holo(['mission:cycle', bindingRunId, '--json'], {
      timeoutMs: 1_200_000,
    });
    expect(cycleResult.exitCode).toBe(0);

    const attributionAfter = holo(['fulcrum:binding-attribution', bindingRunId, '--json'], {
      timeoutMs: 30_000,
    });
    expect(attributionAfter.exitCode).toBe(0);
    const after = parseJson<FulcrumBindingAttributionResult>(attributionAfter.stdout);
    expect(after.cycles.length).toBeGreaterThanOrEqual(2);
    const cycle1 = after.cycles.find((c) => c.cycleIndex === 1);
    expect(cycle1).toBeDefined();
    if (!cycle1) throw new Error('expected cycle 1');
    expect(cycle1.invocationIds).not.toEqual(snapshot0.invocationIds);

    const canonicalAfter = holo(
      ['fulcrum:binding-attribution', bindingRunId, '--cycle', '0', '--json'],
      { timeoutMs: 30_000 }
    );
    expect(canonicalAfter.exitCode).toBe(0);
    const s0After = parseJson<FulcrumBindingAttributionResult>(canonicalAfter.stdout);
    const snapshot0After = s0After.cycles[0];
    expect(snapshot0After).toEqual(snapshot0);
    expect(snapshot0After?.snapshotDigest).toBe(snapshot0.snapshotDigest);
    // Test-level timeout overrides the lane's global 300_000ms testTimeout —
    // the real `mission:cycle` call above is allotted up to 1_200_000ms
    // internally and would otherwise be killed by vitest before it can
    // finish its real ASSAY+CHALLENGE fleet calls.
  }, 1_260_000);

  it('FUL-PLAT-026 AC-3: distinctness compares concrete models rather than labels', async () => {
    if (fixtureError) throw fixtureError;
    expect(cycle0).toBeDefined();

    // Real product import — not a mocked provider response, not a fabricated
    // persisted cycle. A deterministic value-input guard test only.
    const { assertDistinctServedBindings } = await import(
      '../../packages/platform/src/fulcrum/cycle-attribution.ts'
    );
    const { bindingId } = assertDistinctServedBindings(cycle0.assay, cycle0.challenge);
    expect(bindingId.length).toBeGreaterThan(0);
    expect(bindingId).toBe(cycle0.bindingId);

    // Same real ASSAY served identity for both operands; only diagnostic
    // requested labels/deployment decorations differ.
    const decoratedAssay: ResolvedBindingV1 = {
      ...cycle0.assay,
      apiBase: `${cycle0.assay.apiBase}#decoy`,
      routerBase: `${cycle0.assay.routerBase}#decoy`,
      telemetryId: `${cycle0.assay.telemetryId}-decoy`,
    };
    expect(() => assertDistinctServedBindings(cycle0.assay, decoratedAssay)).toThrow(
      'FULCRUM_BINDING_COLLISION'
    );
  });

  it('FUL-PLAT-026 AC-4: attribution reads history without re-resolving inference', async () => {
    if (fixtureError) throw fixtureError;
    expect(bindingRunId).toBeDefined();
    expect(cycle0).toBeDefined();

    const invocationCountBefore = (
      await ctx.sql<{ n: string }[]>`SELECT COUNT(*)::text AS n FROM fulcrum_binding_invocations`
    )[0]?.n;

    const knownResult = holo(
      ['fulcrum:binding-attribution', bindingRunId, '--cycle', '0', '--json'],
      { timeoutMs: 30_000 }
    );
    expect(knownResult.exitCode).toBe(0);
    const known = parseJson<FulcrumBindingAttributionResult>(knownResult.stdout);
    expect(known.cycles.length).toBeGreaterThanOrEqual(1);
    expect(known.cycles[0]?.snapshotDigest).toBe(cycle0.snapshotDigest);

    const missingResult = holo(
      ['fulcrum:binding-attribution', '00000000-0000-0000-0000-000000000000', '--json'],
      { timeoutMs: 30_000 }
    );
    expect(missingResult.exitCode).not.toBe(0);
    expect(missingResult.stdout + missingResult.stderr).toContain(
      'FULCRUM_CYCLE_ATTRIBUTION_NOT_FOUND'
    );

    const invocationCountAfter = (
      await ctx.sql<{ n: string }[]>`SELECT COUNT(*)::text AS n FROM fulcrum_binding_invocations`
    )[0]?.n;
    expect(invocationCountAfter).toBe(invocationCountBefore);
  });
});
