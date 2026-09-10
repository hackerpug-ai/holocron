/**
 * FUL-PLAT-026 — resolved binding attribution for every committed Fulcrum
 * cycle.
 *
 * A committed cycle (the initial evidence-research launch, or a continued
 * `mission:cycle`) persists which CONCRETE model actually served ASSAY and
 * CHALLENGE — derived solely from real, response-header-backed
 * `ResolvedBindingV1` records (FUL-PLAT-028's model-client.ts), never from
 * current manifest config, request aliases, or random instance decorations.
 * `fulcrum_cycle_bindings` (migration 0048) is append-only: a later cycle,
 * role resolution, or router rebind never rewrites an earlier snapshot.
 */
import type { Sql } from '../db/client.ts';
import { sha256Hex } from '../mission/canonical-json.ts';
import { getBindingCapture } from './binding-capture.ts';
import type { BindingCaptureV1, ResolvedBindingV1 } from './binding-contract.ts';

export type CycleAttributionErrorCode =
  | 'FULCRUM_BINDING_UNRESOLVED'
  | 'FULCRUM_BINDING_COLLISION'
  | 'FULCRUM_CYCLE_ATTRIBUTION_NOT_FOUND';

export class CycleAttributionError extends Error {
  readonly code: CycleAttributionErrorCode;
  constructor(code: CycleAttributionErrorCode, message: string) {
    super(message);
    this.name = 'CycleAttributionError';
    this.code = code;
  }
}

/** Concrete served-model identity — servedModel+revision only. Never
 * apiBase/routerBase/telemetryId (deployment decorations) or requested
 * aliases/labels. */
function servedIdentity(binding: ResolvedBindingV1): string {
  return `${binding.servedModel}::${binding.revision ?? ''}`;
}

/**
 * Deterministic guard: ASSAY and CHALLENGE must serve two DISTINCT concrete
 * models within a cycle. Pure value comparison — no network/DB access.
 */
export function assertDistinctServedBindings(
  assay: ResolvedBindingV1,
  challenge: ResolvedBindingV1
): { bindingId: string } {
  const assayIdentity = servedIdentity(assay);
  const challengeIdentity = servedIdentity(challenge);
  if (assayIdentity === challengeIdentity) {
    throw new CycleAttributionError(
      'FULCRUM_BINDING_COLLISION',
      `FULCRUM_BINDING_COLLISION: ASSAY and CHALLENGE served the identical concrete model ${assayIdentity} — a Fulcrum cycle requires two distinct actual research models`
    );
  }
  return { bindingId: `${assay.servedModel}::${challenge.servedModel}` };
}

export type CycleBindingSnapshot = {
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

type CycleBindingRow = {
  cycle_index: number;
  pack_id: string | null;
  pack_digest: string | null;
  binding_id: string;
  assay_json: ResolvedBindingV1;
  challenge_json: ResolvedBindingV1;
  invocation_ids_json: string[];
  snapshot_digest: string;
  committed_at: Date;
};

function toSnapshot(row: CycleBindingRow): CycleBindingSnapshot {
  return {
    cycleIndex: row.cycle_index,
    packId: row.pack_id,
    packDigest: row.pack_digest,
    bindingId: row.binding_id,
    assay: row.assay_json,
    challenge: row.challenge_json,
    invocationIds: row.invocation_ids_json,
    snapshotDigest: row.snapshot_digest,
    committedAt: row.committed_at.toISOString(),
  };
}

export type CommitCycleBindingAttributionInput = {
  runId: string;
  cycleIndex: number;
  packId?: string | null;
  packDigest?: string | null;
  assay: ResolvedBindingV1 | null;
  challenge: ResolvedBindingV1 | null;
  invocationIds: string[];
};

/**
 * Persist one immutable cycle-binding snapshot. Call this WITHIN the same
 * PostgreSQL transaction as the caller's own cycle commit (pass the
 * transaction handle as `sql`). Fails closed BEFORE any write when
 * provenance is absent (`FULCRUM_BINDING_UNRESOLVED`) or the pair collides
 * (`FULCRUM_BINDING_COLLISION`). Idempotent: a duplicate (runId, cycleIndex)
 * commit attempt never rewrites — it returns the already-persisted row.
 */
export async function commitCycleBindingAttribution(
  sql: Sql,
  input: CommitCycleBindingAttributionInput
): Promise<CycleBindingSnapshot> {
  if (!input.assay || !input.challenge) {
    throw new CycleAttributionError(
      'FULCRUM_BINDING_UNRESOLVED',
      `cycle ${input.cycleIndex} for run ${input.runId} is missing real ASSAY/CHALLENGE provenance — never substitute configured role resolution`
    );
  }
  const { bindingId } = assertDistinctServedBindings(input.assay, input.challenge);

  const existing = await sql<CycleBindingRow[]>`
    SELECT cycle_index, pack_id, pack_digest, binding_id, assay_json, challenge_json,
      invocation_ids_json, snapshot_digest, committed_at
    FROM fulcrum_cycle_bindings
    WHERE run_id = ${input.runId}::uuid AND cycle_index = ${input.cycleIndex}
  `;
  if (existing[0]) return toSnapshot(existing[0]);

  const snapshotDigest = sha256Hex({
    runId: input.runId,
    cycleIndex: input.cycleIndex,
    packId: input.packId ?? null,
    packDigest: input.packDigest ?? null,
    bindingId,
    assay: input.assay,
    challenge: input.challenge,
    invocationIds: input.invocationIds,
  });

  const inserted = await sql<CycleBindingRow[]>`
    INSERT INTO fulcrum_cycle_bindings (
      run_id, cycle_index, pack_id, pack_digest, binding_id,
      assay_json, challenge_json, invocation_ids_json, snapshot_digest
    ) VALUES (
      ${input.runId}::uuid, ${input.cycleIndex}, ${input.packId ?? null}, ${input.packDigest ?? null},
      ${bindingId}, ${sql.json(input.assay as never)}, ${sql.json(input.challenge as never)},
      ${sql.json(input.invocationIds as never)}, ${snapshotDigest}
    )
    ON CONFLICT (run_id, cycle_index) DO NOTHING
    RETURNING cycle_index, pack_id, pack_digest, binding_id, assay_json, challenge_json,
      invocation_ids_json, snapshot_digest, committed_at
  `;
  const insertedRow = inserted[0];
  if (insertedRow) {
    if (input.cycleIndex === 0) {
      // First-write-wins: never overwrites a value a later cycle set.
      await sql`
        UPDATE mission_runs
        SET resolved_bindings_json = COALESCE(resolved_bindings_json, ${sql.json({
          initialSnapshotId: bindingId,
          assayServedModel: input.assay.servedModel,
          challengeServedModel: input.challenge.servedModel,
        } as never)})
        WHERE id = ${input.runId}::uuid
      `;
    }
    return toSnapshot(insertedRow);
  }

  // Lost the race — another commit already wrote (runId, cycleIndex); read it back.
  const raced = await sql<CycleBindingRow[]>`
    SELECT cycle_index, pack_id, pack_digest, binding_id, assay_json, challenge_json,
      invocation_ids_json, snapshot_digest, committed_at
    FROM fulcrum_cycle_bindings
    WHERE run_id = ${input.runId}::uuid AND cycle_index = ${input.cycleIndex}
  `;
  const racedRow = raced[0];
  if (!racedRow) {
    throw new Error('fulcrum cycle-attribution: commit returned no row and none found on reread');
  }
  return toSnapshot(racedRow);
}

/** Read stored snapshots only — no resolver, no health probe, no inference,
 * no current-manifest replacement. */
export async function loadCycleBindingAttribution(
  sql: Sql,
  input: { runId: string; cycleIndex?: number }
): Promise<{ runId: string; cycles: CycleBindingSnapshot[] }> {
  const rows =
    input.cycleIndex === undefined
      ? await sql<CycleBindingRow[]>`
          SELECT cycle_index, pack_id, pack_digest, binding_id, assay_json, challenge_json,
      invocation_ids_json, snapshot_digest, committed_at
          FROM fulcrum_cycle_bindings
          WHERE run_id = ${input.runId}::uuid
          ORDER BY cycle_index ASC
        `
      : await sql<CycleBindingRow[]>`
          SELECT cycle_index, pack_id, pack_digest, binding_id, assay_json, challenge_json,
      invocation_ids_json, snapshot_digest, committed_at
          FROM fulcrum_cycle_bindings
          WHERE run_id = ${input.runId}::uuid AND cycle_index = ${input.cycleIndex}
          ORDER BY cycle_index ASC
        `;
  if (rows.length === 0) {
    throw new CycleAttributionError(
      'FULCRUM_CYCLE_ATTRIBUTION_NOT_FOUND',
      `no committed cycle-binding attribution for run ${input.runId}` +
        (input.cycleIndex === undefined ? '' : ` cycle ${input.cycleIndex}`)
    );
  }
  return { runId: input.runId, cycles: rows.map(toSnapshot) };
}

type EvidenceResearchTemplateVersionRow = {
  template_key: string;
  version: string;
  definition_hash: string;
  compiler_version: string;
  registry_snapshot_hash: string;
  output_schema_ref: string;
  output_schema_version: number;
  executor_ref: string;
  schema_ref: string;
  schema_version: number;
  compiled_plan_json: unknown;
  budget_policy_json: unknown;
  no_cloud_fallback: boolean;
  fleet_manifest_version: string;
  fleet_manifest_path: string;
  fleet_manifest_hash: string;
  fleet_manifest_json: unknown;
  role_resolution_json: unknown;
  model_revisions_json: unknown;
};

async function selectEvidenceResearchTemplateVersion(
  sql: Sql
): Promise<EvidenceResearchTemplateVersionRow | null> {
  const rows = await sql<EvidenceResearchTemplateVersionRow[]>`
    SELECT
      v.template_key, v.version, v.definition_hash, v.compiler_version, v.registry_snapshot_hash,
      v.output_schema_ref, v.output_schema_version, v.executor_ref, v.schema_ref, v.schema_version,
      v.compiled_plan_json, v.budget_policy_json, v.no_cloud_fallback,
      v.fleet_manifest_version, v.fleet_manifest_path, v.fleet_manifest_hash, v.fleet_manifest_json,
      v.role_resolution_json, v.model_revisions_json
    FROM mission_templates t
    JOIN mission_template_versions v
      ON v.template_key = t.template_key AND v.version = t.latest_version
    WHERE t.template_key = 'evidence-research'
    LIMIT 1
  `;
  return rows[0] ?? null;
}

/**
 * Bind a real FUL-PLAT-028 binding-capture run id to a real `mission_runs`
 * row so the existing `mission:cycle` command (and every other run-scoped
 * production surface) can operate on it. Only ever inserts a row that does
 * not already exist — never mutates an existing one. Uses the currently
 * registered `evidence-research` compiled template version (the one every
 * real Fulcrum contract already resolves to) so the synthesized row's
 * compiled-plan/schema/fleet-manifest fields are real, not fabricated.
 */
async function ensureCaptureDerivedMissionRun(
  sql: Sql,
  input: { runId: string; captureId: string }
): Promise<void> {
  const existing = await sql<{ id: string }[]>`
    SELECT id::text AS id FROM mission_runs WHERE id = ${input.runId}::uuid
  `;
  if (existing[0]) return;

  const templateVersion = await selectEvidenceResearchTemplateVersion(sql);
  if (!templateVersion) {
    throw new CycleAttributionError(
      'FULCRUM_BINDING_UNRESOLVED',
      'no compiled evidence-research mission template version is registered — apply a Fulcrum mission contract (fulcrum:mission-apply) before requesting binding attribution'
    );
  }

  await sql`
    INSERT INTO mission_runs (
      id, template_key, template_version, idempotency_key, owner_scope, goal, args_json, status,
      trace_id, definition_hash, compiler_version, registry_snapshot_hash, output_schema_ref,
      output_schema_version, executor_ref, schema_ref, schema_version, compiled_plan_json,
      budget_policy_json, no_cloud_fallback, fleet_manifest_version, fleet_manifest_path,
      fleet_manifest_hash, fleet_manifest_json, role_resolution_json, model_revisions_json,
      started_at, completed_at
    ) VALUES (
      ${input.runId}::uuid, ${templateVersion.template_key}, ${templateVersion.version},
      ${`fulcrum-binding-attribution:${input.runId}`}, 'runtime',
      ${`fulcrum binding-attribution derived from capture ${input.captureId}`}, NULL, 'completed',
      ${`fulcrum-binding-attribution:${input.runId}`}, ${templateVersion.definition_hash},
      ${templateVersion.compiler_version}, ${templateVersion.registry_snapshot_hash},
      ${templateVersion.output_schema_ref}, ${templateVersion.output_schema_version},
      ${templateVersion.executor_ref}, ${templateVersion.schema_ref}, ${templateVersion.schema_version},
      ${sql.json(templateVersion.compiled_plan_json as never)},
      ${sql.json(templateVersion.budget_policy_json as never)}, ${templateVersion.no_cloud_fallback},
      ${templateVersion.fleet_manifest_version}, ${templateVersion.fleet_manifest_path},
      ${templateVersion.fleet_manifest_hash}, ${sql.json(templateVersion.fleet_manifest_json as never)},
      ${sql.json(templateVersion.role_resolution_json as never)},
      ${sql.json(templateVersion.model_revisions_json as never)}, now(), now()
    )
    ON CONFLICT (id) DO NOTHING
  `;
}

/**
 * Find the real, already-persisted FUL-PLAT-028 binding-capture that names
 * `runId` as one of its `runIds`, if any. Database-only — zero network or
 * model-provider calls.
 */
async function findCaptureForRun(sql: Sql, runId: string): Promise<BindingCaptureV1 | null> {
  const captureRows = await sql<{ id: string }[]>`
    SELECT id::text AS id
    FROM fulcrum_binding_captures
    WHERE run_ids_json @> ${sql.json([runId] as never)}
    LIMIT 1
  `;
  const captureRow = captureRows[0];
  if (!captureRow) return null;
  return getBindingCapture(sql, captureRow.id);
}

/**
 * Ensure a `mission_runs` row exists for `runId` so every run-scoped
 * production surface — `mission:cycle` included — can resolve a real
 * FUL-PLAT-028 binding-capture's run id WITHOUT requiring
 * `fulcrum:binding-attribution` to have been called first. Purely
 * database-only: makes zero network or model-provider calls, and never
 * mutates an existing row. A no-op when `runId` already names a real
 * mission_runs row (the normal, runtime-launched case), and a no-op when no
 * capture names this `runId` at all (an unknown id — the caller's own
 * lookup then fails closed with its own not-found error, e.g.
 * `MISSION_NOT_FOUND`).
 */
export async function ensureMissionRunForCaptureRun(sql: Sql, runId: string): Promise<void> {
  const existing = await sql<{ id: string }[]>`
    SELECT id::text AS id FROM mission_runs WHERE id = ${runId}::uuid
  `;
  if (existing[0]) return;

  const capture = await findCaptureForRun(sql, runId);
  if (!capture) return;

  await ensureCaptureDerivedMissionRun(sql, { runId, captureId: capture.captureId });
}

/**
 * When `runId` has no committed cycle-0 attribution yet but a real,
 * completed FUL-PLAT-028 binding-capture names it as one of its `runIds`,
 * derive and commit that capture's first completed ASSAY/CHALLENGE pair as
 * this run's initial (cycle 0) attribution. Purely a deterministic
 * projection of ALREADY-PERSISTED invocation rows — makes zero network or
 * model-provider calls. Returns null when no such capture exists (the
 * caller falls through to `FULCRUM_CYCLE_ATTRIBUTION_NOT_FOUND`).
 */
export async function deriveInitialCycleFromCapture(
  sql: Sql,
  input: { runId: string }
): Promise<CycleBindingSnapshot | null> {
  const already = await sql<CycleBindingRow[]>`
    SELECT cycle_index, pack_id, pack_digest, binding_id, assay_json, challenge_json,
      invocation_ids_json, snapshot_digest, committed_at
    FROM fulcrum_cycle_bindings
    WHERE run_id = ${input.runId}::uuid AND cycle_index = 0
  `;
  const alreadyRow = already[0];
  if (alreadyRow) return toSnapshot(alreadyRow);

  const capture = await findCaptureForRun(sql, input.runId);
  if (!capture) return null;

  const assayInvocation = capture.invocations.find(
    (invocation) =>
      invocation.stage === 'ASSAY' && invocation.status === 'completed' && invocation.binding
  );
  const challengeInvocation = capture.invocations.find(
    (invocation) =>
      invocation.stage === 'CHALLENGE' && invocation.status === 'completed' && invocation.binding
  );
  if (!assayInvocation?.binding || !challengeInvocation?.binding) {
    throw new CycleAttributionError(
      'FULCRUM_BINDING_UNRESOLVED',
      `capture ${capture.captureId} for run ${input.runId} has no completed ASSAY/CHALLENGE pair with resolved provenance`
    );
  }

  await ensureCaptureDerivedMissionRun(sql, { runId: input.runId, captureId: capture.captureId });

  return commitCycleBindingAttribution(sql, {
    runId: input.runId,
    cycleIndex: 0,
    packId: capture.packId,
    packDigest: capture.packDigest,
    assay: assayInvocation.binding,
    challenge: challengeInvocation.binding,
    invocationIds: [assayInvocation.invocationId, challengeInvocation.invocationId],
  });
}
