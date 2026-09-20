/**
 * FUL-PLAT-023 — FLOW-FULCRUM-CHALLENGE-REFUTING-GATE-FLOOR
 *
 * Real `holo` CLI, a real isolated test-owned PostgreSQL (FUL-INFRA-012
 * harness), and real fixture captures built from actual fleet HTTP
 * responses. No mocks, no skips, no test-invented outcome rows — every
 * refuter/claim/binding here comes from the product's own pinned-pack
 * capture producer (FUL-PLAT-028), the real deterministic admission gate
 * (gate/admission.ts via admission-writer.ts), and the real read-only
 * measurement CLI (FUL-PLAT-025, extended here with the CHALLENGE
 * refuting-gate-pass metric).
 *
 * AC-3 fixture note (read before touching `real_strict_gate_capture`):
 * binding-attempts.ts's `BINDING_ADMISSION_POLICY` is a HARDCODED permissive
 * policy ({gradeFloor:0, recencyWindowDays:36_500}) for this self-sourced
 * corpus — it is not derived from the mission contract's per-component
 * gradeFloor. Since every domain-tier value is clamped to [0,1] and grade is
 * `tierValue * <=1`, `grade < gradeFloor(=0)` can never be true — a real
 * `grade_below_floor` decision is structurally unreachable through this
 * producer without changing binding-attempts.ts (out of this task's
 * WRITE-ALLOWED scope; same constraint FUL-PLAT-022 documented for its own
 * strict fixture). AC-3's observable contract is a REAL admission-gate
 * rejection of every refuter (numerator 0 over a real D>=10 denominator)
 * that coexists with a REAL verified quote. This fixture achieves that
 * honestly via `domain_unclassified`: the strict-gate mission's ladder omits
 * `local.repo` entirely, so every real claim bound to a `local.repo` source
 * fails admission for real, regardless of its (real, independently
 * verified) quote.
 */
import { createHash, randomBytes } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  type ChallengeAttemptRecord,
  type ChallengeClaimRecord,
  type ChallengeInvocationRecord,
  measureChallengeRefuters,
} from '../../packages/platform/src/fulcrum/binding-challenge-metric.ts';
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

type BindingPackV1 = {
  packId: string;
  missionId: string;
  label: string;
  version: number;
  packDigest: string;
  sources: Array<{ sourceId: string; sha256: string }>;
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
  claimId: string | null;
  quoteVerified: boolean;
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
  invocations: BindingInvocationV1[];
  attempts: BindingAttemptV1[];
  captureDigest: string;
};

type ChallengeMetricResultJson = {
  metric: 'challenge_refuting_gate_pass';
  bindingId: string | null;
  captureId: string;
  inputDigest: string;
  minimumAttempts: 10;
  state: 'measured' | 'insufficient_n';
  numerator: number;
  denominator: number;
  rate: number | null;
};

type BindingMeasurementResultWithChallenge = {
  captureId: string;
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
  challenge: ChallengeMetricResultJson;
};

function parseJson<T>(stdout: string): T {
  return JSON.parse(stdout.trim()) as T;
}

function refutersOf(capture: BindingCaptureV1): BindingAttemptV1[] {
  return capture.attempts.filter((a) => a.kind === 'refuting_claim');
}

function toChallengeAttemptRecord(a: BindingAttemptV1): ChallengeAttemptRecord {
  return {
    attemptId: a.attemptId,
    invocationId: a.invocationId,
    kind: a.kind,
    claimId: a.claimId,
    admitted: a.admitted,
  };
}

/**
 * Independent oracle: join each emitted refuter's FROZEN capture-time gate
 * outcome (`admitted`, persisted by the producer on the append-only attempt
 * row — never re-derived here) to the claim row the gate actually wrote
 * (polarity=refute + status=admitted + passesGate=true). A refuter counts
 * as gate-admitted only when both independent records agree. Rejected
 * refuters contribute zero, exactly as at capture time.
 */
function independentlyAdmittedCount(
  refuters: readonly BindingAttemptV1[],
  claimById: ReadonlyMap<string, ChallengeClaimRecord>
): number {
  let count = 0;
  for (const a of refuters) {
    if (!a.admitted) continue;
    if (!a.claimId) continue;
    const claim = claimById.get(a.claimId);
    if (
      claim &&
      claim.polarity === 'refute' &&
      claim.status === 'admitted' &&
      claim.passesGate === true
    ) {
      count++;
    }
  }
  return count;
}

describe('FLOW-FULCRUM-CHALLENGE-REFUTING-GATE-FLOOR', () => {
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

  let missionId: string;
  let workDir: string;
  let sourceIdsCSV: string;
  let captureA: BindingCaptureV1; // real_metric_sample (>=10 CHALLENGE refuters)
  let captureZero: BindingCaptureV1; // real_zero_emission
  let captureStrict: BindingCaptureV1 | null = null; // real_strict_gate_capture
  let claimRecordsA: ChallengeClaimRecord[] = [];
  let fixtureError: Error | null = null;

  /** Read-only independent join: the actual claim rows the gate wrote for
   * this capture's emitted refuting members (never via metric code). */
  async function loadClaimRecords(capture: BindingCaptureV1): Promise<ChallengeClaimRecord[]> {
    const claimIds = [
      ...new Set(
        refutersOf(capture)
          .map((a) => a.claimId)
          .filter((id): id is string => id !== null)
      ),
    ];
    if (claimIds.length === 0) return [];
    const rows = await ctx.sql<
      { id: string; polarity: string | null; status: string; passes_gate: boolean | null }[]
    >`
      SELECT id::text AS id, polarity, status, passes_gate
      FROM claims
      WHERE id::text = ANY(${claimIds})
    `;
    return rows.map((r) => ({
      claimId: r.id,
      polarity: r.polarity === 'refute' || r.polarity === 'support' ? r.polarity : null,
      status: r.status,
      passesGate: r.passes_gate,
    }));
  }

  beforeAll(async () => {
    ctx = await createFulcrumTestContext();
    workDir = mkdtempSync(join(tmpdir(), 'ful-plat-023-'));
    const suffix = randomBytes(4).toString('hex');
    missionId = `s04-challenge-${suffix}`;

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
          's04-challenge-held-out-v1',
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
      const packA = parseJson<BindingPackV1>(importResult.stdout);
      if (packA.sources.length !== 5) {
        throw new Error(`expected 5 pinned sources, got ${packA.sources.length}`);
      }
      sourceIdsCSV = packA.sources.map((s) => s.sourceId).join(',');

      // ── real_metric_sample ──────────────────────────────────────────────
      // 5 real ASSAY/CHALLENGE pairs on the shared fleet (observed 90-550s
      // per call depending on real concurrent load from other sessions on
      // the same shared inference nodes). Empirically each completed
      // CHALLENGE invocation emits ~5 refuting members, so 5 invocations
      // land comfortably above the 10-refuter floor. The CLI prints its
      // JSON only at completion, so the capture needs headroom, not a
      // retry loop. No retry loop here: per this fixture's own contract,
      // failing to reach the 10-refuter floor from one bounded run is a
      // real recorded failure, never a skip.
      const captureResult = holo(
        [
          'fulcrum:binding-capture',
          'run',
          '--mission',
          missionId,
          '--pack',
          packA.packId,
          '--invocations',
          '5',
          '--idempotency-key',
          `s04-challenge-sample-${suffix}`,
          '--json',
        ],
        { timeoutMs: 14_400_000 }
      );
      if (!captureResult.stdout.trim()) {
        throw new Error(
          `fulcrum:binding-capture run (real_metric_sample) produced no stdout (exit ${captureResult.exitCode}): ` +
            `${captureResult.stderr || '<empty — likely killed by spawnSync timeout>'}`
        );
      }
      captureA = parseJson<BindingCaptureV1>(captureResult.stdout);
      const refuterCountA = refutersOf(captureA).length;
      if (refuterCountA < 10) {
        throw new Error(
          `real_metric_sample did not reach the CHALLENGE floor: ${refuterCountA} refuting-claim ` +
            `member(s) (need >=10). Invocation statuses: ${captureA.invocations
              .map((i) => `${i.stage}#${i.ordinal}=${i.status}(${i.emittedCount})`)
              .join(', ')}`
        );
      }
      claimRecordsA = await loadClaimRecords(captureA);

      // ── real_zero_emission ───────────────────────────────────────────────
      const pinResult = holo(
        [
          'fulcrum:binding-pack',
          'pin',
          '--mission',
          missionId,
          '--sources',
          sourceIdsCSV,
          '--label',
          's04-challenge-one-token',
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
      const packOneToken = parseJson<BindingPackV1>(pinResult.stdout);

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
          `s04-challenge-zero-${suffix}`,
          '--json',
        ],
        { timeoutMs: 600_000 }
      );
      if (!zeroResult.stdout.trim()) {
        throw new Error(
          `fulcrum:binding-capture run (real_zero_emission) produced no stdout (exit ${zeroResult.exitCode}): ` +
            `${zeroResult.stderr || '<empty — likely killed by spawnSync timeout>'}`
        );
      }
      captureZero = parseJson<BindingCaptureV1>(zeroResult.stdout);
      const refuterCountZero = refutersOf(captureZero).length;
      if (refuterCountZero !== 0) {
        throw new Error(
          `real_zero_emission unexpectedly produced ${refuterCountZero} refuting-claim member(s); ` +
            'a 1-max-output-token ASSAY request cannot complete, so no CHALLENGE may run'
        );
      }

      // ── real_strict_gate_capture ─────────────────────────────────────────
      // See file header: `local.repo` is deliberately OMITTED from this
      // mission's domain-tier ladder (never referenced), so every real claim
      // bound to a local.repo source fails admission for real
      // (`domain_unclassified`) regardless of its quote-check outcome —
      // proving numerator/denominator independence from admission honestly,
      // without any code change to the hardcoded binding-capture policy.
      const missionIdStrict = `${missionId}-strict`;
      const strictContract = {
        ...devRevenueMissionContract,
        missionId: missionIdStrict,
        rootQuestion: contract.rootQuestion,
        domainTiers: [
          { registrableDomain: 'strict-gate.invalid', tier: 'primary', tierValue: 1.0 },
        ],
      };
      const strictWorkDir = mkdtempSync(join(tmpdir(), 'ful-plat-023-strict-'));
      writeFileSync(join(strictWorkDir, 'contract.json'), JSON.stringify(strictContract, null, 2));
      const strictApplyResult = holo(['fulcrum:mission-apply', strictWorkDir, '--json'], {
        timeoutMs: 60_000,
      });
      if (strictApplyResult.exitCode !== 0) {
        throw new Error(
          `fulcrum:mission-apply (strict) failed (exit ${strictApplyResult.exitCode}): ` +
            `${strictApplyResult.stderr || strictApplyResult.stdout}`
        );
      }
      const strictManifestPath = join(strictWorkDir, 'import-manifest.json');
      writeFileSync(strictManifestPath, JSON.stringify({ schemaVersion: 1, artifacts }, null, 2));
      const strictImportResult = holo(
        [
          'fulcrum:binding-pack',
          'import',
          '--mission',
          missionIdStrict,
          '--manifest',
          strictManifestPath,
          '--label',
          's04-challenge-strict-v1',
          '--max-output-tokens',
          '4096',
          '--json',
        ],
        { timeoutMs: 60_000 }
      );
      if (strictImportResult.exitCode !== 0) {
        throw new Error(
          `fulcrum:binding-pack import (strict) failed (exit ${strictImportResult.exitCode}): ` +
            `${strictImportResult.stderr || strictImportResult.stdout}`
        );
      }
      const packStrict = parseJson<BindingPackV1>(strictImportResult.stdout);

      // Bounded retry (mirrors FUL-PLAT-022's strict fixture): each attempt
      // is one complete real bounded run; stop early once a run clears the
      // 10-refuter floor AND contains a verified-quote rejected refuter.
      const STRICT_EXTRA_BUDGET = 2;
      let strictAttempt = 0;
      while (!captureStrict && strictAttempt <= STRICT_EXTRA_BUDGET) {
        const idemKey = `s04-challenge-strict-${suffix}-${strictAttempt}`;
        const strictCaptureResult = holo(
          [
            'fulcrum:binding-capture',
            'run',
            '--mission',
            missionIdStrict,
            '--pack',
            packStrict.packId,
            '--invocations',
            '5',
            '--idempotency-key',
            idemKey,
            '--json',
          ],
          { timeoutMs: 14_400_000 }
        );
        if (!strictCaptureResult.stdout.trim()) {
          throw new Error(
            `fulcrum:binding-capture run (real_strict_gate_capture, attempt ${strictAttempt}) produced no ` +
              `stdout (exit ${strictCaptureResult.exitCode}): ` +
              `${strictCaptureResult.stderr || '<empty — likely killed by spawnSync timeout>'}`
          );
        }
        const candidate = parseJson<BindingCaptureV1>(strictCaptureResult.stdout);
        const candidateRefuters = refutersOf(candidate);
        const hasVerifiedRejected = candidateRefuters.some(
          (a) => a.quoteVerified === true && a.admitted === false
        );
        if (candidateRefuters.length >= 10 && hasVerifiedRejected) captureStrict = candidate;
        strictAttempt++;
      }
      if (!captureStrict) {
        throw new Error(
          `real_strict_gate_capture: no real capture (${STRICT_EXTRA_BUDGET + 1} attempt(s) at 5 ` +
            'invocations each) reached the 10-refuter floor with a verified-quote rejected refuter ' +
            'to prove admission rejection is independent of quote verification'
        );
      }
    } catch (err) {
      fixtureError = err instanceof Error ? err : new Error(String(err));
    }
    // Real ASSAY+CHALLENGE generation on the shared fleet, 5 invocations for
    // the metric-sample capture, 1 one-token invocation, plus up to 3 x
    // 5-invocation strict-gate captures — routinely multiple hours on the
    // real substrate. No faking, no skipping.
  }, 21_600_000);

  afterAll(async () => {
    await ctx?.dispose();
    if (workDir) rmSync(workDir, { recursive: true, force: true });
  }, 300_000);

  it('AC-1: above-floor CHALLENGE rate matches actual admission', async () => {
    if (fixtureError) throw fixtureError;

    const measured = holo(['fulcrum:binding-measure', captureA.captureId, '--json'], {
      timeoutMs: 120_000,
    });
    expect(measured.exitCode).toBe(0);
    const result = parseJson<BindingMeasurementResultWithChallenge>(measured.stdout);

    const refuters = refutersOf(captureA);
    const claimById = new Map(claimRecordsA.map((c) => [c.claimId, c]));
    const independentD = refuters.length;

    // Fully independent SQL count of gate-admitted refuters: emitted refuting
    // attempts joined to the gate's own claim-row outcome — no metric code.
    const sqlG = await ctx.sql<{ n: number }[]>`
      SELECT COUNT(*)::int AS n
      FROM fulcrum_binding_attempts a
      JOIN fulcrum_binding_invocations i ON i.id::text = a.invocation_id
      JOIN claims c ON c.id::text = a.claim_id
      WHERE i.capture_id = ${captureA.captureId}
        AND a.kind = 'refuting_claim'
        AND a.admitted = true
        AND c.polarity = 'refute'
        AND c.status = 'admitted'
        AND c.passes_gate = true
    `;
    const independentG = sqlG[0]?.n ?? 0;
    expect(independentlyAdmittedCount(refuters, claimById)).toBe(independentG);

    expect(result.challenge.metric).toBe('challenge_refuting_gate_pass');
    expect(result.challenge.state).toBe('measured');
    expect(result.challenge.denominator).toBe(independentD);
    expect(independentD).toBeGreaterThanOrEqual(10);
    expect(result.challenge.numerator).toBe(independentG);
    expect(result.challenge.rate).toBeCloseTo(independentG / independentD, 10);
    expect(result.challenge.bindingId).toBe(captureA.bindingId);
    expect(result.challenge.captureId).toBe(captureA.captureId);
    expect(result.challenge.inputDigest).toBe(captureA.captureDigest);
    expect(result.challenge.minimumAttempts).toBe(10);
    expect(result.bindingId).toBe(captureA.bindingId);
    expect(result.inputDigest).toBe(captureA.captureDigest);
  });

  it('AC-2: nine refuters cannot produce a measured rate', () => {
    if (fixtureError) throw fixtureError;

    const measured = holo(['fulcrum:binding-measure', captureA.captureId, '--json'], {
      timeoutMs: 120_000,
    });
    expect(measured.exitCode).toBe(0);
    const fullResult = parseJson<BindingMeasurementResultWithChallenge>(measured.stdout);
    expect(fullResult.challenge.state).toBe('measured');

    const refuters = refutersOf(captureA);
    const invocationRecords: ChallengeInvocationRecord[] = captureA.invocations.map((i) => ({
      invocationId: i.invocationId,
      stage: i.stage,
    }));
    const claimById = new Map(claimRecordsA.map((c) => [c.claimId, c]));

    const measureFrom = (records: BindingAttemptV1[]) =>
      measureChallengeRefuters({
        attempts: records.map(toChallengeAttemptRecord),
        invocations: invocationRecords,
        claims: claimRecordsA,
        bindingId: captureA.bindingId,
        captureId: captureA.captureId,
        inputDigest: captureA.captureDigest,
      });

    // First ten actual refuter members, unchanged real records.
    const ten = refuters.slice(0, 10);
    expect(ten.length).toBe(10);
    const measuredTen = measureFrom(ten);
    const g10 = independentlyAdmittedCount(ten, claimById);
    expect(measuredTen.state).toBe('measured');
    expect(measuredTen.denominator).toBe(10);
    expect(measuredTen.numerator).toBe(g10);
    expect(measuredTen.rate).toBeCloseTo(g10 / 10, 10);

    // First nine of the SAME unchanged members: floor not met.
    const nine = ten.slice(0, 9);
    const measuredNine = measureFrom(nine);
    const g9 = independentlyAdmittedCount(nine, claimById);
    expect(measuredNine.denominator).toBe(9);
    expect(measuredNine.state).toBe('insufficient_n');
    expect(measuredNine.rate).toBeNull();
    expect(measuredNine.numerator).toBe(g9);
  });

  it('AC-3: rejected refuters remain in the denominator', async () => {
    if (fixtureError) throw fixtureError;
    const strict = captureStrict as BindingCaptureV1;

    const measured = holo(['fulcrum:binding-measure', strict.captureId, '--json'], {
      timeoutMs: 120_000,
    });
    expect(measured.exitCode).toBe(0);
    const result = parseJson<BindingMeasurementResultWithChallenge>(measured.stdout);

    const refuters = refutersOf(strict);
    const independentD = refuters.length;
    const rejectedRefuters = refuters.filter((a) => !a.admitted);
    const verifiedButRejected = refuters.filter((a) => a.quoteVerified && !a.admitted);

    // Independent read-only SQL count: every emitted refuter row is still
    // persisted for this capture (rejected members were not deleted).
    const sqlD = await ctx.sql<{ n: number }[]>`
      SELECT COUNT(*)::int AS n
      FROM fulcrum_binding_attempts a
      JOIN fulcrum_binding_invocations i ON i.id::text = a.invocation_id
      WHERE i.capture_id = ${strict.captureId} AND a.kind = 'refuting_claim'
    `;
    expect(sqlD[0]?.n).toBe(independentD);

    expect(independentD).toBeGreaterThanOrEqual(10);
    expect(rejectedRefuters.length).toBe(independentD); // every real refuter rejected
    expect(verifiedButRejected.length).toBeGreaterThan(0); // quote verify != admission
    expect(result.challenge.denominator).toBe(independentD);
    expect(result.challenge.state).toBe('measured');
    expect(result.challenge.numerator).toBe(0);
    expect(result.challenge.rate).toBe(0);
    expect(result.inputDigest).toBe(strict.captureDigest);
  });

  it('AC-4: no emitted refuters remain insufficient', () => {
    if (fixtureError) throw fixtureError;

    const zeroMeasured = holo(['fulcrum:binding-measure', captureZero.captureId, '--json'], {
      timeoutMs: 120_000,
    });
    expect(zeroMeasured.exitCode).toBe(0);
    const zeroResult = parseJson<BindingMeasurementResultWithChallenge>(zeroMeasured.stdout);

    expect(zeroResult.counts.invocations).toBeGreaterThanOrEqual(1); // invocation audit intact
    expect(zeroResult.challenge.denominator).toBe(0);
    expect(zeroResult.challenge.numerator).toBe(0);
    expect(zeroResult.challenge.rate).toBeNull();
    expect(zeroResult.challenge.state).toBe('insufficient_n');

    const positiveMeasured = holo(['fulcrum:binding-measure', captureA.captureId, '--json'], {
      timeoutMs: 120_000,
    });
    expect(positiveMeasured.exitCode).toBe(0);
    const positiveResult = parseJson<BindingMeasurementResultWithChallenge>(
      positiveMeasured.stdout
    );
    expect(positiveResult.challenge.denominator).toBeGreaterThanOrEqual(10);
    expect(positiveResult.challenge.state).toBe('measured');
    expect(positiveResult).not.toEqual(zeroResult);
  });
});
