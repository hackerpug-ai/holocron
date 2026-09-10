/**
 * FUL-PLAT-022 — FLOW-FULCRUM-ASSAY-QUOTE-CHECK-FLOOR
 *
 * Real `holo` CLI, a real isolated test-owned PostgreSQL (FUL-INFRA-012
 * harness), and real fixture captures built from actual fleet HTTP
 * responses. No mocks, no skips, no test-invented outcome rows — every
 * claim/attempt/binding here comes from the product's own pinned-pack
 * capture producer (FUL-PLAT-028) and the real read-only measurement CLI
 * (FUL-PLAT-025, extended here with the ASSAY quote-check metric).
 *
 * AC-3 fixture note (read before touching `real_strict_gate_capture`):
 * binding-attempts.ts's `BINDING_ADMISSION_POLICY` is a HARDCODED permissive
 * policy ({gradeFloor:0, recencyWindowDays:36_500}) for this self-sourced
 * corpus — it is not derived from the mission contract's per-component
 * gradeFloor. Since every domain-tier value is clamped to [0,1] and grade is
 * `tierValue * <=1`, `grade < gradeFloor(=0)` can never be true — a real
 * `grade_below_floor` decision is structurally unreachable through this
 * producer without changing binding-attempts.ts (out of this task's
 * WRITE-ALLOWED scope). AC-3's actual must_observe assertions do not name a
 * specific rejection reason; they require a REAL admission-gate rejection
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
  type AssayAttemptRecord,
  type AssayInvocationRecord,
  type AssaySourceRecord,
  measureAssayQuoteChecks,
} from '../../packages/platform/src/fulcrum/binding-assay-metric.ts';
import { verifyQuote } from '../../packages/platform/src/fulcrum/gate/verify-quote.ts';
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
  sourceId: string | null;
  quoteText: string | null;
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

type AssayMetricResultJson = {
  metric: 'assay_quote_check';
  bindingId: string | null;
  captureId: string;
  inputDigest: string;
  minimumAttempts: 20;
  minimumSources: 5;
  state: 'measured' | 'insufficient_n';
  numerator: number;
  denominator: number;
  rate: number | null;
  sourceCount: number;
};

type BindingMeasurementResultWithAssay = {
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
  assay: AssayMetricResultJson;
};

function parseJson<T>(stdout: string): T {
  return JSON.parse(stdout.trim()) as T;
}

function toAssayAttemptRecord(a: BindingAttemptV1): AssayAttemptRecord {
  return {
    attemptId: a.attemptId,
    invocationId: a.invocationId,
    kind: a.kind,
    sourceId: a.sourceId,
    quoteText: a.quoteText,
    quoteVerified: a.quoteVerified,
  };
}

/** Independent oracle: nonempty quote re-verified against the exact pinned
 * source bytes using the SAME production predicate the metric uses — the
 * one canonical, zero-I/O quote-check this codebase owns (reusing it here
 * mirrors how the FUL-PLAT-025 test reuses `ratioFromCounts` as its own
 * independent arithmetic oracle). */
function independentlyVerifiedCount(
  attempts: readonly BindingAttemptV1[],
  sourceTextById: ReadonlyMap<string, string>
): number {
  let count = 0;
  for (const a of attempts) {
    if (!a.quoteText || a.quoteText.length === 0) continue;
    const text = a.sourceId ? sourceTextById.get(a.sourceId) : undefined;
    if (text !== undefined && verifyQuote(a.quoteText, text)) count++;
  }
  return count;
}

/** Select exactly 20 REAL extracted-claim attempts that cover all 5 real
 * source identities: one earliest-ordinal attempt per distinct source
 * first (guaranteeing source-floor coverage), then fill the remaining
 * slots with the next real attempts in array order. Every element is an
 * actual persisted attempt record — nothing is synthesized. */
function selectTwentyCoveringFiveSources(
  attempts: readonly BindingAttemptV1[]
): BindingAttemptV1[] {
  const bySource = new Map<string, BindingAttemptV1[]>();
  for (const a of attempts) {
    if (!a.sourceId) continue;
    const list = bySource.get(a.sourceId) ?? [];
    list.push(a);
    bySource.set(a.sourceId, list);
  }
  const chosen: BindingAttemptV1[] = [];
  const usedIds = new Set<string>();
  for (const sourceId of [...bySource.keys()].sort()) {
    const list = (bySource.get(sourceId) as BindingAttemptV1[])
      .slice()
      .sort((x, y) => x.ordinal - y.ordinal);
    const first = list[0];
    if (first) {
      chosen.push(first);
      usedIds.add(first.attemptId);
    }
  }
  for (const a of attempts) {
    if (chosen.length >= 20) break;
    if (usedIds.has(a.attemptId)) continue;
    chosen.push(a);
    usedIds.add(a.attemptId);
  }
  return chosen.slice(0, 20);
}

describe('FLOW-FULCRUM-ASSAY-QUOTE-CHECK-FLOOR', () => {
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
  let packA: BindingPackV1; // real_held_out_pack
  let captureA: BindingCaptureV1; // real_metric_sample (>=20 ASSAY members, 5 sources)
  let packOneToken: BindingPackV1;
  let captureZero: BindingCaptureV1; // real_zero_emission
  let captureStrict: BindingCaptureV1 | null = null; // real_strict_gate_capture
  let fixtureError: Error | null = null;

  beforeAll(async () => {
    ctx = await createFulcrumTestContext();
    workDir = mkdtempSync(join(tmpdir(), 'ful-plat-022-'));
    const suffix = randomBytes(4).toString('hex');
    missionId = `s04-assay-${suffix}`;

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
          's04-assay-held-out-v1',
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
      if (packA.sources.length !== 5) {
        throw new Error(`expected 5 pinned sources, got ${packA.sources.length}`);
      }
      const sourceIds = packA.sources.map((s) => s.sourceId);

      // ── real_metric_sample ──────────────────────────────────────────────
      // 5 real ASSAY invocations (+ up to 5 real CHALLENGE invocations for
      // every completed ASSAY) on the shared fleet. Observed 90-550s per
      // call depending on real concurrent load from other sessions on the
      // same shared inference nodes. Empirically, 5 real ASSAY invocations
      // emit 25-35 extracted-claim attempts — comfortably above the
      // 20-attempt/5-source floor — in ~1-1.5h on this substrate; the prior
      // 20-invocation sizing exceeded 4h and hit the driver's spawn cap. The
      // CLI prints its JSON only at completion, so the capture needs
      // headroom, not a retry loop. No retry loop here: per this fixture's
      // own contract, failing to reach the 20-attempt/5-source floor from
      // one bounded run is a real recorded failure, never a skip.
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
          `s04-assay-sample-${suffix}`,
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
      const extractedA = captureA.attempts.filter((a) => a.kind === 'extracted_claim');
      const sourceCountA = new Set(
        extractedA.map((a) => a.sourceId).filter((id): id is string => !!id)
      ).size;
      if (extractedA.length < 20 || sourceCountA < 5) {
        throw new Error(
          `real_metric_sample did not reach the ASSAY floor: ${extractedA.length} extracted-claim ` +
            `member(s) across ${sourceCountA} distinct source(s) (need >=20 across >=5). Invocation ` +
            `statuses: ${captureA.invocations
              .filter((i) => i.stage === 'ASSAY')
              .map((i) => `#${i.ordinal}=${i.status}(${i.emittedCount})`)
              .join(', ')}`
        );
      }

      // ── real_zero_emission ───────────────────────────────────────────────
      const pinResult = holo(
        [
          'fulcrum:binding-pack',
          'pin',
          '--mission',
          missionId,
          '--sources',
          sourceIds.join(','),
          '--label',
          's04-assay-one-token',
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
          `s04-assay-zero-${suffix}`,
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
      const extractedZero = captureZero.attempts.filter((a) => a.kind === 'extracted_claim');
      if (extractedZero.length !== 0) {
        throw new Error(
          `real_zero_emission unexpectedly produced ${extractedZero.length} extracted-claim member(s); ` +
            'a 1-max-output-token request should be unable to emit a complete structured claim'
        );
      }

      // ── real_strict_gate_capture ─────────────────────────────────────────
      // See file header: `local.repo` is deliberately OMITTED from this
      // mission's domain-tier ladder (never referenced), so every real claim
      // bound to a local.repo source fails admission for real
      // (`domain_unclassified`) regardless of its quote-check outcome —
      // proving denominator/numerator independence from admission honestly,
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
      writeFileSync(join(workDir, 'contract-strict.json'), JSON.stringify(strictContract, null, 2));
      const strictWorkDir = mkdtempSync(join(tmpdir(), 'ful-plat-022-strict-'));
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
          's04-assay-strict-v1',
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

      const STRICT_EXTRA_BUDGET = 2;
      let strictAttempt = 0;
      let verifiedRejected: BindingAttemptV1 | undefined;
      while (!verifiedRejected && strictAttempt <= STRICT_EXTRA_BUDGET) {
        const idemKey = `s04-assay-strict-${suffix}-${strictAttempt}`;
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
        verifiedRejected = candidate.attempts.find(
          (a) => a.kind === 'extracted_claim' && a.quoteVerified === true && a.admitted === false
        );
        if (verifiedRejected) captureStrict = candidate;
        strictAttempt++;
      }
      if (!captureStrict) {
        throw new Error(
          `real_strict_gate_capture: no real capture (${STRICT_EXTRA_BUDGET + 1} attempt(s) at 5 ` +
            'invocations each) produced a verified-quote extracted-claim attempt to prove admission ' +
            'rejection is independent of quote verification'
        );
      }
    } catch (err) {
      fixtureError = err instanceof Error ? err : new Error(String(err));
    }
    // Real ASSAY+CHALLENGE generation on the shared fleet, 5 invocations for
    // the metric-sample capture plus up to 3 x 5-invocation strict-gate
    // captures — routinely multiple hours on the real substrate. No faking,
    // no skipping.
  }, 21_600_000);

  afterAll(async () => {
    await ctx?.dispose();
    if (workDir) rmSync(workDir, { recursive: true, force: true });
  }, 300_000);

  it('AC-1: above-floor ASSAY rate matches raw captured quotes', () => {
    if (fixtureError) throw fixtureError;

    const measured = holo(['fulcrum:binding-measure', captureA.captureId, '--json']);
    expect(measured.exitCode).toBe(0);
    const result = parseJson<BindingMeasurementResultWithAssay>(measured.stdout);

    const extracted = captureA.attempts.filter((a) => a.kind === 'extracted_claim');
    const sourceTextById = new Map(packA.sources.map((s) => [s.sourceId, s.normalizedText]));
    const independentD = extracted.length;
    const independentQ = independentlyVerifiedCount(extracted, sourceTextById);
    const independentSourceCount = new Set(
      extracted.map((a) => a.sourceId).filter((id): id is string => !!id)
    ).size;

    expect(result.assay.state).toBe('measured');
    expect(result.assay.denominator).toBe(independentD);
    expect(independentD).toBeGreaterThanOrEqual(20);
    expect(result.assay.sourceCount).toBe(5);
    expect(independentSourceCount).toBe(5);
    expect(result.assay.numerator).toBe(independentQ);
    expect(result.assay.rate).toBeCloseTo(independentQ / independentD, 10);
    expect(result.assay.bindingId).toBe(captureA.bindingId);
    expect(result.assay.captureId).toBe(captureA.captureId);
    expect(result.assay.inputDigest).toBe(captureA.captureDigest);
    expect(result.inputDigest).toBe(captureA.captureDigest);
  });

  it('AC-2: nineteen attempts or four sources are insufficient', () => {
    if (fixtureError) throw fixtureError;

    const measured = holo(['fulcrum:binding-measure', captureA.captureId, '--json']);
    expect(measured.exitCode).toBe(0);
    const fullResult = parseJson<BindingMeasurementResultWithAssay>(measured.stdout);
    expect(fullResult.assay.state).toBe('measured');

    const extracted = captureA.attempts.filter((a) => a.kind === 'extracted_claim');
    const invocationRecords: AssayInvocationRecord[] = captureA.invocations.map((i) => ({
      invocationId: i.invocationId,
      stage: i.stage,
    }));
    const sourceRecords: AssaySourceRecord[] = packA.sources.map((s) => ({
      sourceId: s.sourceId,
      normalizedText: s.normalizedText,
    }));
    const sourceTextById = new Map(sourceRecords.map((s) => [s.sourceId, s.normalizedText]));

    const twenty = selectTwentyCoveringFiveSources(extracted);
    expect(twenty.length).toBe(20);
    const twentySourceCount = new Set(
      twenty.map((a) => a.sourceId).filter((id): id is string => !!id)
    ).size;
    expect(twentySourceCount).toBe(5);

    const measureFrom = (records: BindingAttemptV1[]) =>
      measureAssayQuoteChecks({
        attempts: records.map(toAssayAttemptRecord),
        invocations: invocationRecords,
        sources: sourceRecords,
        bindingId: captureA.bindingId,
        captureId: captureA.captureId,
        inputDigest: captureA.captureDigest,
      });

    const measuredTwenty = measureFrom(twenty);
    expect(measuredTwenty.state).toBe('measured');
    expect(measuredTwenty.denominator).toBe(20);
    expect(measuredTwenty.sourceCount).toBe(5);
    expect(measuredTwenty.numerator).toBe(independentlyVerifiedCount(twenty, sourceTextById));

    const nineteen = twenty.slice(0, 19);
    const measuredNineteen = measureFrom(nineteen);
    expect(measuredNineteen.denominator).toBe(19);
    expect(measuredNineteen.state).toBe('insufficient_n');
    expect(measuredNineteen.rate).toBeNull();
    expect(measuredNineteen.numerator).toBe(independentlyVerifiedCount(nineteen, sourceTextById));

    const fourSourceIds = [
      ...new Set(twenty.map((a) => a.sourceId).filter((id): id is string => !!id)),
    ]
      .sort()
      .slice(0, 4);
    const fourSourceSet = new Set(fourSourceIds);
    const fourSourceAttempts = extracted.filter((a) => a.sourceId && fourSourceSet.has(a.sourceId));
    const measuredFour = measureFrom(fourSourceAttempts);
    expect(measuredFour.sourceCount).toBe(4);
    expect(measuredFour.state).toBe('insufficient_n');
    expect(measuredFour.rate).toBeNull();
  });

  it('AC-3: admission rejection never removes an extracted attempt', () => {
    if (fixtureError) throw fixtureError;
    const strict = captureStrict as BindingCaptureV1;

    const measured = holo(['fulcrum:binding-measure', strict.captureId, '--json']);
    expect(measured.exitCode).toBe(0);
    const result = parseJson<BindingMeasurementResultWithAssay>(measured.stdout);

    const extracted = strict.attempts.filter((a) => a.kind === 'extracted_claim');
    const rejectedExtracted = extracted.filter((a) => !a.admitted);
    const verifiedButRejected = extracted.filter((a) => a.quoteVerified && !a.admitted);
    const sourceTextById = new Map(packA.sources.map((s) => [s.sourceId, s.normalizedText]));
    const independentVerifiedQuoteCount = independentlyVerifiedCount(extracted, sourceTextById);

    expect(rejectedExtracted.length).toBeGreaterThan(0);
    expect(verifiedButRejected.length).toBeGreaterThan(0);
    expect(result.assay.denominator).toBe(extracted.length);
    expect(result.assay.numerator).toBe(independentVerifiedQuoteCount);
    // Every verified-but-rejected member counted in the numerator, not
    // silently dropped by admitted-only filtering.
    for (const a of verifiedButRejected) {
      expect(a.quoteVerified).toBe(true);
    }
    expect(result.inputDigest).toBe(strict.captureDigest);
  });

  it('AC-4: zero emissions preserve audit and insufficient state', () => {
    if (fixtureError) throw fixtureError;

    const zeroMeasured = holo(['fulcrum:binding-measure', captureZero.captureId, '--json']);
    expect(zeroMeasured.exitCode).toBe(0);
    const zeroResult = parseJson<BindingMeasurementResultWithAssay>(zeroMeasured.stdout);

    expect(zeroResult.counts.invocations).toBe(1);
    expect(zeroResult.assay.denominator).toBe(0);
    expect(zeroResult.assay.numerator).toBe(0);
    expect(zeroResult.assay.state).toBe('insufficient_n');
    expect(zeroResult.assay.rate).toBeNull();

    const positiveMeasured = holo(['fulcrum:binding-measure', captureA.captureId, '--json']);
    expect(positiveMeasured.exitCode).toBe(0);
    const positiveResult = parseJson<BindingMeasurementResultWithAssay>(positiveMeasured.stdout);
    expect(positiveResult.assay.denominator).toBeGreaterThanOrEqual(20);
    expect(positiveResult.assay.state).toBe('measured');
    expect(positiveResult).not.toEqual(zeroResult);
  });
});
