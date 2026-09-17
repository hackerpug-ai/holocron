/**
 * FUL-PLAT-022 — ASSAY quote-check metric (UC-LIS-03).
 *
 * Pure domain row selection over an already-validated immutable capture:
 * denominator-counts every actual emitted `extracted_claim` attempt exactly
 * once by attemptId (including schema-invalid and admission-rejected
 * members), and numerator-counts only those whose nonempty emitted quote
 * independently re-verifies against the exact pinned source bytes using the
 * production pure quote predicate (gate/verify-quote.ts). Quote verification
 * and admission are separate facts — this module never reads `admitted`.
 *
 * Zero I/O: the caller (binding-measure.ts) is the only place that reads
 * Postgres. This module never imports the database client, model-client.ts,
 * or binding-capture.ts, and never predicts/discards outcomes.
 */
import { ratioFromCounts } from './binding-measure.ts';
import { verifyQuote } from './gate/verify-quote.ts';

export const ASSAY_MINIMUM_ATTEMPTS = 20;
export const ASSAY_MINIMUM_SOURCES = 5;

export type AssayMetricErrorCode = 'FULCRUM_CAPTURE_INVALID';

export class AssayMetricError extends Error {
  readonly code: AssayMetricErrorCode;
  constructor(code: AssayMetricErrorCode, message: string) {
    super(message);
    this.name = 'AssayMetricError';
    this.code = code;
  }
}

export type AssayInvocationRecord = {
  invocationId: string;
  stage: 'ASSAY' | 'CHALLENGE';
};

export type AssayAttemptRecord = {
  attemptId: string;
  invocationId: string;
  kind: 'extracted_claim' | 'refuting_claim';
  sourceId: string | null;
  quoteText: string | null;
  /** The already-persisted quote-check decision, cross-checked below. */
  quoteVerified: boolean;
};

export type AssaySourceRecord = {
  sourceId: string;
  normalizedText: string;
};

export type MeasureAssayQuoteChecksInput = {
  attempts: readonly AssayAttemptRecord[];
  invocations: readonly AssayInvocationRecord[];
  sources: readonly AssaySourceRecord[];
  bindingId: string | null;
  captureId: string;
  inputDigest: string;
};

export type AssayMetricResult = {
  metric: 'assay_quote_check';
  bindingId: string | null;
  captureId: string;
  inputDigest: string;
  minimumAttempts: 20;
  minimumSources: 5;
} & (
  | { state: 'measured'; numerator: number; denominator: number; rate: number; sourceCount: number }
  | {
      state: 'insufficient_n';
      numerator: number;
      denominator: number;
      rate: null;
      sourceCount: number;
    }
);

/**
 * Compute the ASSAY quote-check metric from already-loaded, already-validated
 * capture rows. `attempts` may include both kinds — only `extracted_claim`
 * members are selected; `refuting_claim` (CHALLENGE) members never enter this
 * metric. A zero-emission invocation contributes zero attempts, so it never
 * appears as a member here.
 */
export function measureAssayQuoteChecks(input: MeasureAssayQuoteChecksInput): AssayMetricResult {
  const stageByInvocation = new Map<string, 'ASSAY' | 'CHALLENGE'>();
  for (const invocation of input.invocations) {
    if (stageByInvocation.has(invocation.invocationId)) {
      throw new AssayMetricError(
        'FULCRUM_CAPTURE_INVALID',
        `FULCRUM_CAPTURE_INVALID: duplicate invocationId ${invocation.invocationId}`
      );
    }
    stageByInvocation.set(invocation.invocationId, invocation.stage);
  }

  const sourceTextById = new Map(input.sources.map((s) => [s.sourceId, s.normalizedText]));

  const extracted = input.attempts.filter((a) => a.kind === 'extracted_claim');
  const seenAttemptIds = new Set<string>();
  const sourceIdSet = new Set<string>();
  let numerator = 0;

  for (const attempt of extracted) {
    if (seenAttemptIds.has(attempt.attemptId)) {
      throw new AssayMetricError(
        'FULCRUM_CAPTURE_INVALID',
        `FULCRUM_CAPTURE_INVALID: duplicate extracted-claim attemptId ${attempt.attemptId}`
      );
    }
    seenAttemptIds.add(attempt.attemptId);

    const stage = stageByInvocation.get(attempt.invocationId);
    if (stage === undefined) {
      throw new AssayMetricError(
        'FULCRUM_CAPTURE_INVALID',
        `FULCRUM_CAPTURE_INVALID: attempt ${attempt.attemptId} references unknown invocation ${attempt.invocationId}`
      );
    }
    if (stage !== 'ASSAY') {
      throw new AssayMetricError(
        'FULCRUM_CAPTURE_INVALID',
        `FULCRUM_CAPTURE_INVALID: extracted-claim attempt ${attempt.attemptId} belongs to a ${stage} ` +
          'invocation, not ASSAY'
      );
    }

    if (attempt.sourceId) sourceIdSet.add(attempt.sourceId);

    const normalizedText = attempt.sourceId ? sourceTextById.get(attempt.sourceId) : undefined;
    const hasNonemptyQuote = Boolean(attempt.quoteText && attempt.quoteText.length > 0);
    const recomputed =
      hasNonemptyQuote && normalizedText !== undefined
        ? verifyQuote(attempt.quoteText as string, normalizedText)
        : false;

    if (recomputed !== attempt.quoteVerified) {
      throw new AssayMetricError(
        'FULCRUM_CAPTURE_INVALID',
        `FULCRUM_CAPTURE_INVALID: attempt ${attempt.attemptId} persisted quoteVerified=${attempt.quoteVerified} ` +
          `but independent recomputation against the pinned source bytes yields ${recomputed}`
      );
    }
    if (recomputed) numerator++;
  }

  const denominator = extracted.length;
  const sourceCount = sourceIdSet.size;
  const ratio = ratioFromCounts({
    numerator,
    denominator,
    minimumAttempts: ASSAY_MINIMUM_ATTEMPTS,
    sourceCount,
    minimumSources: ASSAY_MINIMUM_SOURCES,
  });

  return {
    metric: 'assay_quote_check',
    bindingId: input.bindingId,
    captureId: input.captureId,
    inputDigest: input.inputDigest,
    minimumAttempts: ASSAY_MINIMUM_ATTEMPTS,
    minimumSources: ASSAY_MINIMUM_SOURCES,
    ...ratio,
  } as AssayMetricResult;
}
