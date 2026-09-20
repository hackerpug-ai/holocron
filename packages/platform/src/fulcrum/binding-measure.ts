/**
 * FUL-PLAT-025 — database-only binding measurement (UC-LIS-03).
 *
 * Owns: `loadBindingMeasurementInput` (a read-only Postgres reconstruction of
 * one immutable capture's raw counts/digests), `ratioFromCounts` (pure
 * numerator/denominator arithmetic with floor enforcement) and
 * `assertComparableBindings` (pure pack/settings/binding identity check for
 * an A/B comparison). This module NEVER imports binding-capture.ts,
 * model-client.ts, or anything under packages/platform/src/inference/ — it
 * loads only already-persisted rows and never calls a model or fleet role.
 *
 * Domain metrics (ASSAY quality, CHALLENGE quality, later-disconfirm
 * attribution) are NOT computed here — 022/023/024 own which rows form each
 * metric. This module exposes only raw integer counts and pure ratio
 * arithmetic; there is no placeholder rate field and no prior opinion.
 *
 * FUL-PLAT-022 adds `loadAssayQuoteCheckMeasurement`, a second read-only
 * reconstruction (own transaction) that loads exactly the `extracted_claim`
 * attempt rows plus their referenced pinned `sources.normalized_text`, and
 * hands them to the pure `measureAssayQuoteChecks` selector
 * (binding-assay-metric.ts) — never mutates a row, never calls a model.
 *
 * FUL-PLAT-023 adds `loadChallengeRefutingMeasurement`, a third read-only
 * reconstruction (own transaction) that loads exactly the `refuting_claim`
 * attempt rows plus the gate-written claim rows they link to, and hands
 * them to the pure `measureChallengeRefuters` selector
 * (binding-challenge-metric.ts) — never mutates a row, never calls a model.
 */
import type { Sql } from '../db/client.ts';
import { type AssayMetricResult, measureAssayQuoteChecks } from './binding-assay-metric.ts';
import {
  type ChallengeMetricResult,
  measureChallengeRefuters,
} from './binding-challenge-metric.ts';

const HEX64 = /^[0-9a-f]{64}$/i;

export type BindingMeasureErrorCode =
  | 'FULCRUM_CAPTURE_NOT_FOUND'
  | 'FULCRUM_CAPTURE_INVALID'
  | 'FULCRUM_CAPTURE_INCOMPARABLE'
  | 'FULCRUM_METRIC_COUNTS_INVALID';

export class BindingMeasureError extends Error {
  readonly code: BindingMeasureErrorCode;
  constructor(code: BindingMeasureErrorCode, message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = 'BindingMeasureError';
    this.code = code;
  }
}

// ── loadBindingMeasurementInput ─────────────────────────────────────────────

export type BindingMeasurementCounts = {
  invocations: number;
  assayEmitted: number;
  challengeEmitted: number;
  rejected: number;
  sourceCount: number;
};

export type BindingMeasurementResult = {
  schemaVersion: 1;
  captureId: string;
  packId: string;
  packVersion: number;
  packDigest: string;
  settingsDigest: string;
  bindingId: string | null;
  status: 'complete' | 'incomplete';
  counts: BindingMeasurementCounts;
  inputDigest: string;
};

type CaptureRow = {
  id: string;
  pack_id: string;
  pack_version: number;
  pack_digest: string;
  settings_digest: string;
  binding_id: string | null;
  status: 'complete' | 'incomplete';
  capture_digest: string | null;
};

type PackSourcesRow = { source_refs_json: Array<{ sourceId: string; sha256: string }> };

type InvocationRow = {
  id: string;
  stage: 'ASSAY' | 'CHALLENGE';
  ordinal: number;
  emitted_count: number;
};

type AttemptRow = {
  invocation_id: string;
  ordinal: number;
  kind: 'extracted_claim' | 'refuting_claim';
  admitted: boolean;
};

/**
 * Read-only Postgres reconstruction of one immutable capture's raw counts.
 * Missing capture -> FULCRUM_CAPTURE_NOT_FOUND. Malformed digests, duplicate
 * invocation/attempt ordinals, or an emitted_count/attempt-row mismatch ->
 * FULCRUM_CAPTURE_INVALID. Never mutates a row (`SET TRANSACTION READ ONLY`
 * is the first statement of the transaction), never imports the capture
 * producer, and never calls a model or fleet role.
 */
export async function loadBindingMeasurementInput(
  sql: Sql,
  input: { captureId: string }
): Promise<BindingMeasurementResult> {
  return sql.begin(async (transaction) => {
    // TransactionSql structurally supports the same tagged-template surface
    // as Sql; the postgres.js generic type parameters just don't unify
    // nominally (mirrors binding-capture.ts's own cast).
    const tx = transaction as unknown as Sql;
    await tx`SET TRANSACTION READ ONLY`;

    const captureRows = await tx<CaptureRow[]>`
      SELECT id::text AS id, pack_id, pack_version, pack_digest, settings_digest,
        binding_id, status, capture_digest
      FROM fulcrum_binding_captures
      WHERE id::text = ${input.captureId}
    `;
    const capture = captureRows[0];
    if (!capture) {
      throw new BindingMeasureError(
        'FULCRUM_CAPTURE_NOT_FOUND',
        `binding capture not found: ${input.captureId}`
      );
    }
    if (
      !capture.capture_digest ||
      !HEX64.test(capture.capture_digest) ||
      !HEX64.test(capture.pack_digest) ||
      !HEX64.test(capture.settings_digest)
    ) {
      throw new BindingMeasureError(
        'FULCRUM_CAPTURE_INVALID',
        `capture ${input.captureId} has malformed digest(s)`
      );
    }

    const packRows = await tx<PackSourcesRow[]>`
      SELECT source_refs_json FROM fulcrum_binding_packs WHERE id::text = ${capture.pack_id}
    `;
    const pack = packRows[0];
    if (!pack) {
      throw new BindingMeasureError(
        'FULCRUM_CAPTURE_INVALID',
        `capture ${input.captureId} references missing pack ${capture.pack_id}`
      );
    }
    const sourceCount = pack.source_refs_json.length;

    const invocationRows = await tx<InvocationRow[]>`
      SELECT id::text AS id, stage, ordinal, emitted_count
      FROM fulcrum_binding_invocations
      WHERE capture_id = ${input.captureId}
    `;
    const seenInvocationOrdinal = new Set<string>();
    for (const row of invocationRows) {
      const key = `${row.stage}:${row.ordinal}`;
      if (seenInvocationOrdinal.has(key)) {
        throw new BindingMeasureError(
          'FULCRUM_CAPTURE_INVALID',
          `capture ${input.captureId} has duplicate invocation ordinal ${key}`
        );
      }
      seenInvocationOrdinal.add(key);
    }

    const invocationIds = invocationRows.map((row) => row.id);
    const attemptRows =
      invocationIds.length === 0
        ? []
        : await tx<AttemptRow[]>`
            SELECT invocation_id::text AS invocation_id, ordinal, kind, admitted
            FROM fulcrum_binding_attempts
            WHERE invocation_id = ANY(${invocationIds})
          `;

    const seenAttemptOrdinal = new Set<string>();
    const attemptCountByInvocation = new Map<string, number>();
    let assayEmitted = 0;
    let challengeEmitted = 0;
    let rejected = 0;
    for (const row of attemptRows) {
      const key = `${row.invocation_id}:${row.ordinal}`;
      if (seenAttemptOrdinal.has(key)) {
        throw new BindingMeasureError(
          'FULCRUM_CAPTURE_INVALID',
          `capture ${input.captureId} has duplicate attempt ordinal ${key}`
        );
      }
      seenAttemptOrdinal.add(key);
      attemptCountByInvocation.set(
        row.invocation_id,
        (attemptCountByInvocation.get(row.invocation_id) ?? 0) + 1
      );
      if (row.kind === 'extracted_claim') assayEmitted++;
      else if (row.kind === 'refuting_claim') challengeEmitted++;
      if (!row.admitted) rejected++;
    }

    for (const inv of invocationRows) {
      const actual = attemptCountByInvocation.get(inv.id) ?? 0;
      if (actual !== inv.emitted_count) {
        throw new BindingMeasureError(
          'FULCRUM_CAPTURE_INVALID',
          `capture ${input.captureId} invocation ${inv.id} declares emitted_count=${inv.emitted_count} ` +
            `but has ${actual} persisted attempt row(s)`
        );
      }
    }

    return {
      schemaVersion: 1,
      captureId: capture.id,
      packId: capture.pack_id,
      packVersion: capture.pack_version,
      packDigest: capture.pack_digest,
      settingsDigest: capture.settings_digest,
      bindingId: capture.binding_id,
      status: capture.status,
      counts: {
        invocations: invocationRows.length,
        assayEmitted,
        challengeEmitted,
        rejected,
        sourceCount,
      },
      inputDigest: capture.capture_digest,
    } satisfies BindingMeasurementResult;
  });
}

// ── ratioFromCounts ──────────────────────────────────────────────────────

export type RatioFromCountsInput = {
  numerator: number;
  denominator: number;
  minimumAttempts: number;
  sourceCount?: number;
  minimumSources?: number;
};

export type RatioFromCountsResult =
  | {
      state: 'measured';
      numerator: number;
      denominator: number;
      rate: number;
      sourceCount?: number;
    }
  | {
      state: 'insufficient_n';
      numerator: number;
      denominator: number;
      rate: null;
      sourceCount?: number;
    };

function assertNonnegativeInteger(name: string, value: number): void {
  if (!Number.isInteger(value) || value < 0) {
    throw new BindingMeasureError(
      'FULCRUM_METRIC_COUNTS_INVALID',
      `FULCRUM_METRIC_COUNTS_INVALID: ${name} must be a nonnegative integer (got ${value})`
    );
  }
}

/**
 * Pure domain-independent ratio arithmetic — never database, never model,
 * never a prior opinion. Preserves numerator/denominator when the
 * denominator floor (`minimumAttempts`) or, when supplied, the source floor
 * (`sourceCount` vs `minimumSources`) is not met, returning `rate:null`
 * instead of inventing a measured rate. Rejects impossible counts (negative,
 * fractional, numerator > denominator) instead of clamping them.
 */
export function ratioFromCounts(input: RatioFromCountsInput): RatioFromCountsResult {
  assertNonnegativeInteger('numerator', input.numerator);
  assertNonnegativeInteger('denominator', input.denominator);
  assertNonnegativeInteger('minimumAttempts', input.minimumAttempts);
  if (input.sourceCount !== undefined) {
    assertNonnegativeInteger('sourceCount', input.sourceCount);
  }
  if (input.minimumSources !== undefined) {
    assertNonnegativeInteger('minimumSources', input.minimumSources);
  }
  if (input.numerator > input.denominator) {
    throw new BindingMeasureError(
      'FULCRUM_METRIC_COUNTS_INVALID',
      `FULCRUM_METRIC_COUNTS_INVALID: numerator (${input.numerator}) cannot exceed denominator (${input.denominator})`
    );
  }

  const attemptFloorMet = input.denominator > 0 && input.denominator >= input.minimumAttempts;
  const sourceFloorMet =
    input.minimumSources === undefined ||
    (input.sourceCount !== undefined && input.sourceCount >= input.minimumSources);

  const sourceCountField =
    input.sourceCount !== undefined ? { sourceCount: input.sourceCount } : {};

  if (!attemptFloorMet || !sourceFloorMet) {
    return {
      state: 'insufficient_n',
      numerator: input.numerator,
      denominator: input.denominator,
      rate: null,
      ...sourceCountField,
    };
  }
  return {
    state: 'measured',
    numerator: input.numerator,
    denominator: input.denominator,
    rate: input.numerator / input.denominator,
    ...sourceCountField,
  };
}

// ── assertComparableBindings ────────────────────────────────────────────

export type BindingComparisonResult = {
  packId: string;
  packVersion: number;
  packDigest: string;
  settingsDigest: string;
  bindingIds: [string, string];
};

/**
 * Pure pack/settings/binding identity check for an A/B comparison. Rejects
 * an incomplete capture, a mismatched pack/settings identity, or a missing
 * (unresolved) or identical binding between the two sides — never averages
 * or pools unequal pinned evidence.
 */
export function assertComparableBindings(
  a: BindingMeasurementResult,
  b: BindingMeasurementResult
): BindingComparisonResult {
  if (a.status !== 'complete' || b.status !== 'complete') {
    throw new BindingMeasureError(
      'FULCRUM_CAPTURE_INCOMPARABLE',
      `FULCRUM_CAPTURE_INCOMPARABLE: capture ${a.status !== 'complete' ? a.captureId : b.captureId} is incomplete`
    );
  }
  if (
    a.packId !== b.packId ||
    a.packVersion !== b.packVersion ||
    a.packDigest !== b.packDigest ||
    a.settingsDigest !== b.settingsDigest
  ) {
    throw new BindingMeasureError(
      'FULCRUM_CAPTURE_INCOMPARABLE',
      `FULCRUM_CAPTURE_INCOMPARABLE: captures ${a.captureId} and ${b.captureId} do not share pack/settings identity ` +
        `(packId ${a.packId} vs ${b.packId}, packVersion ${a.packVersion} vs ${b.packVersion}, ` +
        `packDigest ${a.packDigest} vs ${b.packDigest}, settingsDigest ${a.settingsDigest} vs ${b.settingsDigest})`
    );
  }
  if (a.bindingId === null || b.bindingId === null || a.bindingId === b.bindingId) {
    throw new BindingMeasureError(
      'FULCRUM_CAPTURE_INCOMPARABLE',
      `FULCRUM_CAPTURE_INCOMPARABLE: captures ${a.captureId} and ${b.captureId} do not have two distinct resolved bindings ` +
        `(bindingId ${String(a.bindingId)} vs ${String(b.bindingId)})`
    );
  }
  return {
    packId: a.packId,
    packVersion: a.packVersion,
    packDigest: a.packDigest,
    settingsDigest: a.settingsDigest,
    bindingIds: [a.bindingId, b.bindingId],
  };
}

// ── loadAssayQuoteCheckMeasurement (FUL-PLAT-022) ───────────────────────────

type AssayCaptureRow = {
  id: string;
  binding_id: string | null;
  capture_digest: string | null;
};

type AssayInvocationRow = { id: string; stage: 'ASSAY' | 'CHALLENGE' };

type AssayAttemptRow = {
  id: string;
  invocation_id: string;
  kind: 'extracted_claim' | 'refuting_claim';
  source_id: string | null;
  quote_text: string | null;
  quote_verified: boolean;
};

type AssaySourceRow = { id: string; normalized_text: string | null };

/**
 * Read-only Postgres reconstruction of one immutable capture's real
 * `extracted_claim` attempts plus their referenced pinned source bytes, fed
 * to the pure `measureAssayQuoteChecks` selector. Missing capture ->
 * FULCRUM_CAPTURE_NOT_FOUND. Malformed capture digest -> FULCRUM_CAPTURE_INVALID.
 * A persisted quote-check decision that disagrees with the independent
 * recomputation also surfaces as FULCRUM_CAPTURE_INVALID (raised by
 * measureAssayQuoteChecks itself). Never mutates a row (`SET TRANSACTION READ
 * ONLY` is the first statement), never imports the capture producer, and
 * never calls a model or fleet role.
 */
export async function loadAssayQuoteCheckMeasurement(
  sql: Sql,
  input: { captureId: string }
): Promise<AssayMetricResult> {
  return sql.begin(async (transaction) => {
    const tx = transaction as unknown as Sql;
    await tx`SET TRANSACTION READ ONLY`;

    const captureRows = await tx<AssayCaptureRow[]>`
      SELECT id::text AS id, binding_id, capture_digest
      FROM fulcrum_binding_captures
      WHERE id::text = ${input.captureId}
    `;
    const capture = captureRows[0];
    if (!capture) {
      throw new BindingMeasureError(
        'FULCRUM_CAPTURE_NOT_FOUND',
        `binding capture not found: ${input.captureId}`
      );
    }
    if (!capture.capture_digest || !HEX64.test(capture.capture_digest)) {
      throw new BindingMeasureError(
        'FULCRUM_CAPTURE_INVALID',
        `capture ${input.captureId} has malformed capture_digest`
      );
    }

    const invocationRows = await tx<AssayInvocationRow[]>`
      SELECT id::text AS id, stage
      FROM fulcrum_binding_invocations
      WHERE capture_id = ${input.captureId}
    `;
    const invocationIds = invocationRows.map((row) => row.id);

    const attemptRows =
      invocationIds.length === 0
        ? []
        : await tx<AssayAttemptRow[]>`
            SELECT id::text AS id, invocation_id::text AS invocation_id, kind,
              source_id, quote_text, quote_verified
            FROM fulcrum_binding_attempts
            WHERE invocation_id = ANY(${invocationIds}) AND kind = 'extracted_claim'
          `;

    const sourceIds = [
      ...new Set(attemptRows.map((row) => row.source_id).filter((id): id is string => id !== null)),
    ];
    const sourceRows =
      sourceIds.length === 0
        ? []
        : await tx<AssaySourceRow[]>`
            SELECT id::text AS id, normalized_text
            FROM sources
            WHERE id::text = ANY(${sourceIds})
          `;

    return measureAssayQuoteChecks({
      attempts: attemptRows.map((row) => ({
        attemptId: row.id,
        invocationId: row.invocation_id,
        kind: row.kind,
        sourceId: row.source_id,
        quoteText: row.quote_text,
        quoteVerified: row.quote_verified,
      })),
      invocations: invocationRows.map((row) => ({ invocationId: row.id, stage: row.stage })),
      sources: sourceRows.map((row) => ({
        sourceId: row.id,
        normalizedText: row.normalized_text ?? '',
      })),
      bindingId: capture.binding_id,
      captureId: capture.id,
      inputDigest: capture.capture_digest,
    });
  });
}

// ── loadChallengeRefutingMeasurement (FUL-PLAT-023) ─────────────────────────

type ChallengeCaptureRow = {
  id: string;
  binding_id: string | null;
  capture_digest: string | null;
};

type ChallengeInvocationRow = { id: string; stage: 'ASSAY' | 'CHALLENGE' };

type ChallengeAttemptRow = {
  id: string;
  invocation_id: string;
  kind: 'extracted_claim' | 'refuting_claim';
  claim_id: string | null;
  admitted: boolean;
};

type ChallengeClaimRow = {
  id: string;
  polarity: 'support' | 'refute' | null;
  status: string;
  passes_gate: boolean | null;
};

/**
 * Read-only Postgres reconstruction of one immutable capture's real
 * `refuting_claim` attempts plus the claim rows the admission gate wrote
 * for them, fed to the pure `measureChallengeRefuters` selector. Missing
 * capture -> FULCRUM_CAPTURE_NOT_FOUND. Malformed capture digest ->
 * FULCRUM_CAPTURE_INVALID. A frozen capture-time admission that disagrees
 * with the gate's own claim-row evidence also surfaces as
 * FULCRUM_CAPTURE_INVALID (raised by measureChallengeRefuters itself).
 * Never mutates a row (`SET TRANSACTION READ ONLY` is the first
 * statement), never imports the capture producer, and never calls a model
 * or fleet role.
 */
export async function loadChallengeRefutingMeasurement(
  sql: Sql,
  input: { captureId: string }
): Promise<ChallengeMetricResult> {
  return sql.begin(async (transaction) => {
    const tx = transaction as unknown as Sql;
    await tx`SET TRANSACTION READ ONLY`;

    const captureRows = await tx<ChallengeCaptureRow[]>`
      SELECT id::text AS id, binding_id, capture_digest
      FROM fulcrum_binding_captures
      WHERE id::text = ${input.captureId}
    `;
    const capture = captureRows[0];
    if (!capture) {
      throw new BindingMeasureError(
        'FULCRUM_CAPTURE_NOT_FOUND',
        `binding capture not found: ${input.captureId}`
      );
    }
    if (!capture.capture_digest || !HEX64.test(capture.capture_digest)) {
      throw new BindingMeasureError(
        'FULCRUM_CAPTURE_INVALID',
        `capture ${input.captureId} has malformed capture_digest`
      );
    }

    const invocationRows = await tx<ChallengeInvocationRow[]>`
      SELECT id::text AS id, stage
      FROM fulcrum_binding_invocations
      WHERE capture_id = ${input.captureId}
    `;
    const invocationIds = invocationRows.map((row) => row.id);

    const attemptRows =
      invocationIds.length === 0
        ? []
        : await tx<ChallengeAttemptRow[]>`
            SELECT id::text AS id, invocation_id::text AS invocation_id, kind,
              claim_id, admitted
            FROM fulcrum_binding_attempts
            WHERE invocation_id = ANY(${invocationIds}) AND kind = 'refuting_claim'
          `;

    const claimIds = [
      ...new Set(attemptRows.map((row) => row.claim_id).filter((id): id is string => id !== null)),
    ];
    const claimRows =
      claimIds.length === 0
        ? []
        : await tx<ChallengeClaimRow[]>`
            SELECT id::text AS id, polarity, status, passes_gate
            FROM claims
            WHERE id::text = ANY(${claimIds})
          `;

    return measureChallengeRefuters({
      attempts: attemptRows.map((row) => ({
        attemptId: row.id,
        invocationId: row.invocation_id,
        kind: row.kind,
        claimId: row.claim_id,
        admitted: row.admitted,
      })),
      invocations: invocationRows.map((row) => ({ invocationId: row.id, stage: row.stage })),
      claims: claimRows.map((row) => ({
        claimId: row.id,
        polarity: row.polarity,
        status: row.status,
        passesGate: row.passes_gate,
      })),
      bindingId: capture.binding_id,
      captureId: capture.id,
      inputDigest: capture.capture_digest,
    });
  });
}
