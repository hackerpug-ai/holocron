/**
 * FUL-PLAT-028 — pinned-pack binding capture ledger.
 *
 * fulcrum_binding_packs (immutable pin) → fulcrum_binding_captures (one
 * producer run under an idempotency key) → fulcrum_binding_invocations (one
 * row per real ASSAY/CHALLENGE model call, including failures/empties) →
 * fulcrum_binding_attempts (one row per emitted response member, including
 * rejected members) + fulcrum_kill_questions (durable refuter-origin
 * questions). All five tables are append-only (INSERT-only); the barrier is
 * Postgres-enforced in migration 0047_fulcrum_binding_capture.sql — never in
 * application code.
 */
import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  index,
  integer,
  pgTable,
  text,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { createdAtColumn, idColumn, timestamptz, typedJsonb } from '../columns';
import { sqlInList } from '../enums';
import { missionRuns } from './mission';

export const bindingCaptureStatusValues = ['complete', 'incomplete'] as const;
export const bindingInvocationStageValues = ['ASSAY', 'CHALLENGE'] as const;
export const bindingInvocationStatusValues = [
  'completed',
  'empty',
  'parse_error',
  'provider_error',
] as const;
export const bindingAttemptKindValues = ['extracted_claim', 'refuting_claim'] as const;

/** fulcrum_binding_packs — immutable pinned source+settings snapshot. */
export const fulcrumBindingPacks = pgTable(
  'fulcrum_binding_packs',
  {
    id: idColumn(),
    missionId: text('mission_id').notNull(),
    label: text('label').notNull(),
    version: integer('version').notNull(),
    packDigest: text('pack_digest').notNull(),
    sourceRefsJson:
      typedJsonb<Array<{ sourceId: string; sha256: string }>>('source_refs_json').notNull(),
    promptVersion: text('prompt_version').notNull(),
    gateVersion: text('gate_version').notNull(),
    contractVersion: integer('contract_version').notNull(),
    maxOutputTokens: integer('max_output_tokens').notNull(),
    createdAt: createdAtColumn(),
  },
  (t) => [
    uniqueIndex('fulcrum_binding_packs_mission_label_version_uidx').on(
      t.missionId,
      t.label,
      t.version
    ),
    index('fulcrum_binding_packs_digest_idx').on(t.packDigest),
    check(
      'fulcrum_binding_packs_max_tokens_check',
      sql`max_output_tokens >= 1 AND max_output_tokens <= 4096`
    ),
  ]
);

/** fulcrum_binding_captures — one producer run under an idempotency key. */
export const fulcrumBindingCaptures = pgTable(
  'fulcrum_binding_captures',
  {
    id: idColumn(),
    missionId: text('mission_id').notNull(),
    packId: text('pack_id').notNull(),
    packVersion: integer('pack_version').notNull(),
    packDigest: text('pack_digest').notNull(),
    settingsDigest: text('settings_digest').notNull(),
    idempotencyKey: text('idempotency_key').notNull(),
    bindingId: text('binding_id'),
    status: text('status').notNull(),
    runIdsJson: typedJsonb<string[]>('run_ids_json').notNull(),
    captureDigest: text('capture_digest'),
    createdAt: createdAtColumn(),
  },
  (t) => [
    uniqueIndex('fulcrum_binding_captures_idempotency_uidx').on(t.idempotencyKey),
    index('fulcrum_binding_captures_pack_idx').on(t.packId),
    check(
      'fulcrum_binding_captures_status_check',
      sql`status IN (${sql.raw(sqlInList(bindingCaptureStatusValues))})`
    ),
  ]
);

/** fulcrum_binding_invocations — one row per real model call (incl. failures/empties). */
export const fulcrumBindingInvocations = pgTable(
  'fulcrum_binding_invocations',
  {
    id: idColumn(),
    captureId: text('capture_id').notNull(),
    runId: text('run_id').notNull(),
    stageRunId: text('stage_run_id').notNull(),
    stage: text('stage').notNull(),
    ordinal: integer('ordinal').notNull(),
    status: text('status').notNull(),
    responseDigest: text('response_digest'),
    rawOutput: text('raw_output'),
    emittedCount: integer('emitted_count').notNull().default(0),
    bindingJson: typedJsonb('binding_json'),
    telemetryId: text('telemetry_id'),
    errorCode: text('error_code'),
    createdAt: createdAtColumn(),
  },
  (t) => [
    uniqueIndex('fulcrum_binding_invocations_capture_stage_ordinal_uidx').on(
      t.captureId,
      t.stage,
      t.ordinal
    ),
    index('fulcrum_binding_invocations_capture_idx').on(t.captureId),
    index('fulcrum_binding_invocations_run_idx').on(t.runId),
    check(
      'fulcrum_binding_invocations_stage_check',
      sql`stage IN (${sql.raw(sqlInList(bindingInvocationStageValues))})`
    ),
    check(
      'fulcrum_binding_invocations_status_check',
      sql`status IN (${sql.raw(sqlInList(bindingInvocationStatusValues))})`
    ),
    check('fulcrum_binding_invocations_ordinal_check', sql`ordinal >= 0`),
    check('fulcrum_binding_invocations_emitted_count_check', sql`emitted_count >= 0`),
  ]
);

/** fulcrum_binding_attempts — one row per emitted response member (incl. rejected). */
export const fulcrumBindingAttempts = pgTable(
  'fulcrum_binding_attempts',
  {
    id: idColumn(),
    invocationId: text('invocation_id').notNull(),
    ordinal: integer('ordinal').notNull(),
    kind: text('kind').notNull(),
    sourceId: text('source_id'),
    candidateId: text('candidate_id'),
    claimId: text('claim_id'),
    quoteText: text('quote_text'),
    quoteVerified: boolean('quote_verified').notNull().default(false),
    admitted: boolean('admitted').notNull().default(false),
    rejectionReasonsJson: typedJsonb<string[]>('rejection_reasons_json').notNull(),
    payloadDigest: text('payload_digest').notNull(),
    createdAt: createdAtColumn(),
  },
  (t) => [
    uniqueIndex('fulcrum_binding_attempts_invocation_ordinal_uidx').on(t.invocationId, t.ordinal),
    index('fulcrum_binding_attempts_invocation_idx').on(t.invocationId),
    index('fulcrum_binding_attempts_source_idx').on(t.sourceId),
    check(
      'fulcrum_binding_attempts_kind_check',
      sql`kind IN (${sql.raw(sqlInList(bindingAttemptKindValues))})`
    ),
    check('fulcrum_binding_attempts_ordinal_check', sql`ordinal >= 0`),
  ]
);

/** fulcrum_kill_questions — durable refuter-origin questions (candidate-scoped). */
export const fulcrumKillQuestions = pgTable(
  'fulcrum_kill_questions',
  {
    id: idColumn(),
    candidateId: text('candidate_id').notNull(),
    originRunId: text('origin_run_id').notNull(),
    originInvocationId: text('origin_invocation_id').notNull(),
    originCaptureId: text('origin_capture_id').notNull(),
    originBindingId: text('origin_binding_id'),
    text: text('text').notNull(),
    queuedAt: createdAtColumn(),
  },
  (t) => [
    index('fulcrum_kill_questions_candidate_idx').on(t.candidateId),
    index('fulcrum_kill_questions_origin_capture_idx').on(t.originCaptureId),
  ]
);

/**
 * FUL-PLAT-026 — fulcrum_cycle_bindings: one row per (run_id, cycle_index),
 * the exact ASSAY/CHALLENGE ResolvedBindingV1 pair, their persisted
 * invocation ids, and an immutable snapshot digest. Append-only (INSERT-only);
 * the barrier is Postgres-enforced in migration
 * 0048_fulcrum_cycle_binding_attribution.sql — never in application code.
 */
export const fulcrumCycleBindings = pgTable(
  'fulcrum_cycle_bindings',
  {
    id: idColumn(),
    runId: uuid('run_id')
      .notNull()
      .references(() => missionRuns.id, { onDelete: 'cascade' }),
    cycleIndex: integer('cycle_index').notNull(),
    packId: text('pack_id'),
    packDigest: text('pack_digest'),
    bindingId: text('binding_id').notNull(),
    assayJson: typedJsonb('assay_json').notNull(),
    challengeJson: typedJsonb('challenge_json').notNull(),
    invocationIdsJson: typedJsonb<string[]>('invocation_ids_json').notNull(),
    snapshotDigest: text('snapshot_digest').notNull(),
    committedAt: timestamptz('committed_at').notNull().default(sql`now()`),
    createdAt: createdAtColumn(),
  },
  (t) => [
    uniqueIndex('fulcrum_cycle_bindings_run_cycle_uidx').on(t.runId, t.cycleIndex),
    index('fulcrum_cycle_bindings_run_idx').on(t.runId),
    check('fulcrum_cycle_bindings_cycle_index_check', sql`cycle_index >= 0`),
  ]
);
