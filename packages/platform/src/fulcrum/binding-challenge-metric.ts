/**
 * FUL-PLAT-023 — CHALLENGE refuting-gate-pass metric (UC-LIS-03).
 *
 * Pure domain row selection over an already-validated immutable capture:
 * denominator-counts every actual emitted `refuting_claim` attempt exactly
 * once by attemptId (including schema-invalid and admission-rejected
 * members — a rejected refuter is a real failed attempt, never a row to
 * drop), and numerator-counts only those whose deterministic persisted gate
 * outcome is admitted. Admission is reconciled against BOTH independent
 * records the product already wrote: the frozen capture-time `admitted`
 * flag on the append-only attempt row, and the gate's own claim-row outcome
 * (polarity=refute + status=admitted + passesGate=true). The attempt row is
 * the time-of-capture oracle — a later re-assay of a mutable claim never
 * relabels historic quality here — so contradictory admission evidence
 * (admitted attempt with no agreeing claim row) is a typed capture error,
 * never silently counted. Quote verification is a separate fact from
 * admission — this module never reads `quoteVerified`.
 *
 * Zero I/O: the caller (binding-measure.ts) is the only place that reads
 * Postgres. This module never imports the database client, model-client.ts,
 * or binding-capture.ts, and never predicts/discards outcomes.
 */
import { ratioFromCounts } from './binding-measure.ts';

export const CHALLENGE_MINIMUM_ATTEMPTS = 10;

export type ChallengeMetricErrorCode = 'FULCRUM_CAPTURE_INVALID';

export class ChallengeMetricError extends Error {
  readonly code: ChallengeMetricErrorCode;
  constructor(code: ChallengeMetricErrorCode, message: string) {
    super(message);
    this.name = 'ChallengeMetricError';
    this.code = code;
  }
}

export type ChallengeInvocationRecord = {
  invocationId: string;
  stage: 'ASSAY' | 'CHALLENGE';
};

export type ChallengeAttemptRecord = {
  attemptId: string;
  invocationId: string;
  kind: 'extracted_claim' | 'refuting_claim';
  claimId: string | null;
  /** Frozen capture-time gate outcome persisted on the attempt row. */
  admitted: boolean;
};

export type ChallengeClaimRecord = {
  claimId: string;
  polarity: 'support' | 'refute' | null;
  status: string;
  passesGate: boolean | null;
};

export type MeasureChallengeRefutersInput = {
  attempts: readonly ChallengeAttemptRecord[];
  invocations: readonly ChallengeInvocationRecord[];
  claims: readonly ChallengeClaimRecord[];
  bindingId: string | null;
  captureId: string;
  inputDigest: string;
};

export type ChallengeMetricResult = {
  metric: 'challenge_refuting_gate_pass';
  bindingId: string | null;
  captureId: string;
  inputDigest: string;
  minimumAttempts: 10;
} & (
  | { state: 'measured'; numerator: number; denominator: number; rate: number }
  | { state: 'insufficient_n'; numerator: number; denominator: number; rate: null }
);

/**
 * Compute the CHALLENGE refuting-gate-pass metric from already-loaded,
 * already-validated capture rows. `attempts` may include both kinds — only
 * `refuting_claim` members are selected; `extracted_claim` (ASSAY) members,
 * invocations, and queued kill questions never enter this metric. An
 * invalid member with no claim row contributes one failed denominator
 * attempt; a rejected refuter contributes zero to the numerator even when
 * its quote verified.
 */
export function measureChallengeRefuters(
  input: MeasureChallengeRefutersInput
): ChallengeMetricResult {
  const stageByInvocation = new Map<string, 'ASSAY' | 'CHALLENGE'>();
  for (const invocation of input.invocations) {
    if (stageByInvocation.has(invocation.invocationId)) {
      throw new ChallengeMetricError(
        'FULCRUM_CAPTURE_INVALID',
        `FULCRUM_CAPTURE_INVALID: duplicate invocationId ${invocation.invocationId}`
      );
    }
    stageByInvocation.set(invocation.invocationId, invocation.stage);
  }

  const claimById = new Map<string, ChallengeClaimRecord>();
  for (const claim of input.claims) {
    if (claimById.has(claim.claimId)) {
      throw new ChallengeMetricError(
        'FULCRUM_CAPTURE_INVALID',
        `FULCRUM_CAPTURE_INVALID: duplicate claimId ${claim.claimId}`
      );
    }
    claimById.set(claim.claimId, claim);
  }

  const refuters = input.attempts.filter((a) => a.kind === 'refuting_claim');
  const seenAttemptIds = new Set<string>();
  let numerator = 0;

  for (const attempt of refuters) {
    if (seenAttemptIds.has(attempt.attemptId)) {
      throw new ChallengeMetricError(
        'FULCRUM_CAPTURE_INVALID',
        `FULCRUM_CAPTURE_INVALID: duplicate refuting-claim attemptId ${attempt.attemptId}`
      );
    }
    seenAttemptIds.add(attempt.attemptId);

    const stage = stageByInvocation.get(attempt.invocationId);
    if (stage === undefined) {
      throw new ChallengeMetricError(
        'FULCRUM_CAPTURE_INVALID',
        `FULCRUM_CAPTURE_INVALID: attempt ${attempt.attemptId} references unknown invocation ${attempt.invocationId}`
      );
    }
    if (stage !== 'CHALLENGE') {
      throw new ChallengeMetricError(
        'FULCRUM_CAPTURE_INVALID',
        `FULCRUM_CAPTURE_INVALID: refuting-claim attempt ${attempt.attemptId} belongs to a ${stage} ` +
          'invocation, not CHALLENGE'
      );
    }

    if (!attempt.admitted) {
      // Rejected/malformed refuter: one real failed denominator attempt.
      // The frozen capture-time outcome wins — the current (possibly later
      // re-evaluated) claim state is deliberately not consulted.
      continue;
    }

    if (!attempt.claimId) {
      throw new ChallengeMetricError(
        'FULCRUM_CAPTURE_INVALID',
        `FULCRUM_CAPTURE_INVALID: attempt ${attempt.attemptId} is admitted but has no linked claim row`
      );
    }
    const claim = claimById.get(attempt.claimId);
    if (!claim) {
      throw new ChallengeMetricError(
        'FULCRUM_CAPTURE_INVALID',
        `FULCRUM_CAPTURE_INVALID: admitted attempt ${attempt.attemptId} references missing claim ` +
          `${attempt.claimId}`
      );
    }
    if (claim.polarity !== 'refute' || claim.status !== 'admitted' || claim.passesGate !== true) {
      throw new ChallengeMetricError(
        'FULCRUM_CAPTURE_INVALID',
        `FULCRUM_CAPTURE_INVALID: attempt ${attempt.attemptId} is admitted but its claim ` +
          `${claim.claimId} records contradictory gate evidence ` +
          `(polarity=${String(claim.polarity)}, status=${claim.status}, passesGate=${String(claim.passesGate)})`
      );
    }
    numerator++;
  }

  const denominator = refuters.length;
  const ratio = ratioFromCounts({
    numerator,
    denominator,
    minimumAttempts: CHALLENGE_MINIMUM_ATTEMPTS,
  });

  return {
    metric: 'challenge_refuting_gate_pass',
    bindingId: input.bindingId,
    captureId: input.captureId,
    inputDigest: input.inputDigest,
    minimumAttempts: CHALLENGE_MINIMUM_ATTEMPTS,
    ...ratio,
  } as ChallengeMetricResult;
}
