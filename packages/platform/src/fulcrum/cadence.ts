/**
 * FUL-PLAT-014 — discovery/deepening cadence for the Fulcrum cycle loop.
 *
 * runFulcrumCadenceCycle is the real mission-cycle cadence entrypoint (a future
 * thin CLI wrap is the only missing surface, mirroring the reviewer-verified
 * FUL-PLAT-013 selector precedent). Zero model calls — every decision is read
 * from or written to real Postgres rows:
 *
 *   cadence state   ← the latest mission_events row of event_type 'cadence'
 *                     for the mission (payload.cadence_state_after). The next
 *                     mode is a PURE alternation of that stored state:
 *                     null → discovery → deepening → discovery → …
 *   work item       ← the real EVoI selector (runFulcrumSelection) runs inside
 *                     every cycle, so aged/boosted selection is part of the
 *                     persisted cycle history.
 *   CHALLENGE       ← every cycle records exactly one mission_stage_runs row
 *                     keyed 'stage:CHALLENGE'. The candidate's queued
 *                     kill-questions are replayed through the SAME admission
 *                     gate (evaluateAndRecordAdmission — the pure gate plus the
 *                     Postgres ladder/binding reads) every attempt; the gate
 *                     version travels on the stage output and on the claim.
 *   attribution     ← an admitted refutation stores claims.metadata_json.
 *                     attribution { kill_question_id, originating_candidate_id,
 *                     gate_version } plus a claim_evidence_bindings row with
 *                     provenance_group 'kill:<question id>', and marks the
 *                     queued question answered in the candidate row history.
 *                     resolveFulcrumAttributions is the brief-side query that
 *                     resolves the chain (FUL-PLAT-015 consumes it).
 */
import { randomUUID } from 'node:crypto';
import { createSql, type Sql } from '../db/client.ts';
import { resolveHolocronNonprodDatabaseUrl } from '../db/connection.ts';
import { canonicalJsonValue } from '../mission/canonical-json.ts';
import { evaluateAndRecordAdmission } from './admission-writer.ts';
import { ADMISSION_GATE_VERSION, type AdmissionDecision } from './gate/admission.ts';
import { runFulcrumSelection } from './selector.ts';

export const FULCRUM_CYCLE_MODES = ['discovery', 'deepening'] as const;
export type FulcrumCycleMode = (typeof FULCRUM_CYCLE_MODES)[number];

/** Frozen cadence surface — recorded on every cadence event payload. */
export const FULCRUM_CADENCE_SCHEMA = 'fulcrum.cadence@1';

/** Pure alternation — the only mode decision in the system. */
export function nextCadenceMode(lastMode: string | null): FulcrumCycleMode {
  if (lastMode === null) return 'discovery';
  if (lastMode === 'discovery') return 'deepening';
  if (lastMode === 'deepening') return 'discovery';
  throw new Error(`fulcrum cadence: unknown stored cadence mode ${JSON.stringify(lastMode)}`);
}

export type FulcrumCadenceState = {
  eventId: string | null;
  lastMode: FulcrumCycleMode | null;
  turnCount: number;
};

/** Read the stored cadence state: the newest 'cadence' event for the mission. */
export async function loadCadenceState(sql: Sql, missionId: string): Promise<FulcrumCadenceState> {
  const rows = await sql<{ id: string; payload_json: unknown }[]>`
    SELECT id::text AS id, payload_json
    FROM mission_events
    WHERE event_type = 'cadence' AND payload_json->>'mission_id' = ${missionId}
    ORDER BY created_at DESC, id DESC
    LIMIT 1
  `;
  const row = rows[0];
  if (!row) return { eventId: null, lastMode: null, turnCount: 0 };
  const payload = (row.payload_json ?? {}) as {
    cadence_state_after?: { last_mode?: string; turn_count?: number };
  };
  const stored = payload.cadence_state_after ?? {};
  return {
    eventId: row.id,
    lastMode: (stored.last_mode as FulcrumCycleMode | undefined) ?? null,
    turnCount: Number(stored.turn_count ?? 0),
  };
}

/** Pure read: what mode would the next cycle run? */
export async function previewNextCadenceMode(
  sql: Sql,
  missionId: string
): Promise<FulcrumCycleMode> {
  return nextCadenceMode((await loadCadenceState(sql, missionId)).lastMode);
}

/* ---------------------------------------------------------------------------
 * Attribution resolution — the brief-side query (UC-CYC-05 second signal).
 * ------------------------------------------------------------------------- */

export type FulcrumAttributionChain = {
  claimId: string;
  killQuestionId: string;
  originatingCandidateId: string;
  admittedAt: string | null;
};

/** Resolve every admitted-refutation attribution chain for a mission. */
export async function resolveFulcrumAttributions(
  sql: Sql,
  missionId: string
): Promise<FulcrumAttributionChain[]> {
  const rows = await sql<
    {
      claim_id: string;
      kill_question_id: string;
      originating_candidate_id: string;
      admitted_at: string | null;
    }[]
  >`
    SELECT
      c.id::text AS claim_id,
      c.metadata_json->'attribution'->>'kill_question_id' AS kill_question_id,
      c.metadata_json->'attribution'->>'originating_candidate_id' AS originating_candidate_id,
      c.metadata_json->'attribution'->>'admitted_at' AS admitted_at
    FROM claims c
    JOIN candidates cand ON cand.id::text = c.candidate_id
    WHERE cand.mission_id = ${missionId}
      AND c.status = 'admitted'
      AND c.metadata_json->'attribution'->>'kill_question_id' IS NOT NULL
    ORDER BY c.id ASC
  `;
  return rows.map((row) => ({
    claimId: row.claim_id,
    killQuestionId: row.kill_question_id,
    originatingCandidateId: row.originating_candidate_id,
    admittedAt: row.admitted_at,
  }));
}

/* ---------------------------------------------------------------------------
 * The cycle.
 * ------------------------------------------------------------------------- */

export type ChallengeAttempt = {
  killQuestionId: string;
  outcome: 'admitted' | 'rejected' | 'no_artifact';
  claimId: string | null;
  sourceId: string | null;
  decision: AdmissionDecision | null;
};

export type FulcrumCadenceCycleResult = {
  ok: true;
  runId: string;
  mode: FulcrumCycleMode;
  turn: number;
  storedStateBefore: { lastMode: FulcrumCycleMode | null; turnCount: number };
  selection: {
    runId: string;
    candidateId: string;
    selectionReason: string;
  };
  challenge: {
    gateVersion: string;
    attempts: ChallengeAttempt[];
    admittedCount: number;
    rejectedCount: number;
  };
};

type KillQuestion = {
  id: string;
  question: string;
  queued_at: string;
  answered_at?: string | null;
};

type CandidateRow = { id: string; metadata_json: unknown };

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function killQuestionsOf(candidate: CandidateRow): KillQuestion[] {
  const questions = asRecord(candidate.metadata_json).challenge_questions;
  if (!Array.isArray(questions)) return [];
  return questions
    .map(asRecord)
    .filter((q) => typeof q.id === 'string' && q.id.length > 0)
    .map((q) => ({
      id: q.id as string,
      question: typeof q.question === 'string' ? q.question : '',
      queued_at: typeof q.queued_at === 'string' ? q.queued_at : '',
      answered_at: typeof q.answered_at === 'string' ? q.answered_at : null,
    }));
}

/** The mission's ACTIVE fitness-contract policy (never hardcoded thresholds). */
async function loadAdmissionPolicy(
  sql: Sql,
  missionId: string
): Promise<{ gradeFloor: number; recencyWindowDays: number }> {
  const rows = await sql<{ grade_floor: number | null; recency_window_days: number | null }[]>`
    SELECT wc.grade_floor, wc.recency_window_days
    FROM weight_components wc
    JOIN weight_versions wv ON wv.id::text = wc.weight_version_id
    WHERE wv.mission_id = ${missionId}
    ORDER BY wv.version DESC, wv.created_at DESC
    LIMIT 1
  `;
  const row = rows[0];
  if (!row) {
    throw new Error(`fulcrum cadence: mission ${missionId} has no weight contract (fail closed)`);
  }
  if (row.grade_floor === null || row.recency_window_days === null) {
    throw new Error(`fulcrum cadence: mission ${missionId} weight contract has no gate policy`);
  }
  return { gradeFloor: row.grade_floor, recencyWindowDays: row.recency_window_days };
}

async function loadCandidate(sql: Sql, candidateId: string): Promise<CandidateRow> {
  const rows = await sql<{ id: string; metadata_json: unknown }[]>`
    SELECT id::text AS id, metadata_json FROM candidates WHERE id = ${candidateId}::uuid
  `;
  const row = rows[0];
  if (!row) throw new Error(`fulcrum cadence: candidate ${candidateId} not found`);
  return row;
}

/**
 * The latest refuting fetch artifact for a kill-question (the later cycle's
 * retrieval against the queued question). The quote travels on the artifact.
 */
async function loadRefutingArtifact(
  sql: Sql,
  killQuestionId: string
): Promise<{ sourceId: string; quote: string } | null> {
  const rows = await sql<{ id: string; refuting_quote: unknown }[]>`
    SELECT id::text AS id, metadata_json->>'refuting_quote' AS refuting_quote
    FROM sources
    WHERE metadata_json->>'fulcrum_kill_question_id' = ${killQuestionId}
    ORDER BY created_at DESC, id DESC
    LIMIT 1
  `;
  const row = rows[0];
  if (!row || typeof row.refuting_quote !== 'string' || row.refuting_quote.length === 0)
    return null;
  return { sourceId: row.id, quote: row.refuting_quote };
}

async function findClaimForQuestion(sql: Sql, killQuestionId: string): Promise<string | null> {
  const rows = await sql<{ id: string }[]>`
    SELECT id::text AS id FROM claims
    WHERE metadata_json->>'kill_question_id' = ${killQuestionId}
    ORDER BY id ASC
    LIMIT 1
  `;
  return rows[0]?.id ?? null;
}

/**
 * Run one Fulcrum cycle for a mission: resolve the next mode from stored
 * cadence state, select the work item with the real EVoI selector, replay the
 * candidate's queued kill-questions through the admission gate, and persist
 * the cycle (1 mission_runs row, exactly 1 'cadence' mission_events row, one
 * 'stage:CHALLENGE' mission_stage_runs row).
 */
export async function runFulcrumCadenceCycle(options?: {
  missionId?: string;
  databaseUrl?: string;
}): Promise<FulcrumCadenceCycleResult> {
  const missionId = options?.missionId?.trim();
  if (!missionId) {
    throw new Error('fulcrum cadence cycle requires missionId');
  }

  const databaseUrl = resolveHolocronNonprodDatabaseUrl({
    databaseUrl: options?.databaseUrl,
    context: 'fulcrum cadence cycle',
  });
  const sql = createSql(databaseUrl);

  try {
    const stored = await loadCadenceState(sql, missionId);
    const mode = nextCadenceMode(stored.lastMode);
    const turn = stored.turnCount + 1;

    // The real selector chooses the work item (persisted selection history).
    const selection = await runFulcrumSelection({ missionId, databaseUrl });
    const candidateId = selection.selection.candidateId;
    const candidate = await loadCandidate(sql, candidateId);
    const policy = await loadAdmissionPolicy(sql, missionId);

    // CHALLENGE: replay every open kill-question through the SAME gate.
    const attempts: ChallengeAttempt[] = [];
    const openQuestions = killQuestionsOf(candidate).filter((q) => !q.answered_at);
    for (const question of openQuestions) {
      const artifact = await loadRefutingArtifact(sql, question.id);
      if (!artifact) {
        attempts.push({
          killQuestionId: question.id,
          outcome: 'no_artifact',
          claimId: null,
          sourceId: null,
          decision: null,
        });
        continue;
      }

      // One claim per kill-question — a replay re-runs the gate, it does not
      // mint a duplicate row.
      let claimId = await findClaimForQuestion(sql, question.id);
      if (!claimId) {
        const inserted = await sql<{ id: string }[]>`
          INSERT INTO claims (
            source_id, claim_text, claim_category, candidate_id, component,
            polarity, status, quote_text, metadata_json
          )
          VALUES (
            ${artifact.sourceId}, ${artifact.quote}, 'refutation', ${candidateId}, 'demand',
            'refute', 'provisional', ${artifact.quote},
            ${sql.json({ kill_question_id: question.id })}
          )
          RETURNING id::text AS id
        `;
        claimId = inserted[0]?.id ?? null;
        if (!claimId) throw new Error('fulcrum cadence: refutation claim insert returned no id');
        await sql`
          INSERT INTO claim_evidence_bindings (claim_id, source_id, provenance_group, self_sourced)
          VALUES (${claimId}, ${artifact.sourceId}, ${`kill:${question.id}`}, 0)
        `;
      }

      // The REAL admission gate — same gate as supporting claims, every time.
      // Attribution + answered-at land in the persistence transaction below.
      const outcome = await evaluateAndRecordAdmission(sql, {
        claimId,
        policy,
        now: Date.now(),
      });
      const admitted = outcome.decision.passesGate;
      attempts.push({
        killQuestionId: question.id,
        outcome: admitted ? 'admitted' : 'rejected',
        claimId,
        sourceId: artifact.sourceId,
        decision: outcome.decision,
      });
    }

    const admittedCount = attempts.filter((a) => a.outcome === 'admitted').length;
    const rejectedCount = attempts.filter((a) => a.outcome === 'rejected').length;

    // Persist the cycle atomically: run row + exactly one cadence event + the
    // challenge stage + the attribution chain for admitted refutations.
    const traceId = `fulcrum-cycle:${crypto.randomUUID()}`;
    const runId = crypto.randomUUID();
    await sql.begin(async (tx) => {
      const insertedRuns = await tx<{ id: string }[]>`
        INSERT INTO mission_runs (
          id,
          template_key, template_version, idempotency_key, owner_scope, goal, args_json,
          status, attempt_count, trace_id, definition_hash, compiler_version,
          registry_snapshot_hash, output_schema_ref, output_schema_version, executor_ref,
          schema_ref, schema_version, compiled_plan_json, budget_policy_json,
          no_cloud_fallback, fleet_manifest_version, fleet_manifest_path, fleet_manifest_hash,
          fleet_manifest_json, role_resolution_json, model_revisions_json, started_at, completed_at
        )
        VALUES (
          ${runId}::uuid,
          'fulcrum-cycle', '1', ${crypto.randomUUID()}, 'runtime', ${`fulcrum-cycle:${missionId}`},
          ${tx.json(canonicalJsonValue({ mission_id: missionId, trigger: 'fulcrum:cadence' }) as never)},
          'completed', 0, ${traceId}, ${FULCRUM_CADENCE_SCHEMA}, 'fulcrum-cadence@1',
          ${FULCRUM_CADENCE_SCHEMA}, 'fulcrum.cadence@1', 1, 'builtin.fulcrum-cadence@1',
          'fulcrum.cadence@1', 1, ${tx.json({} as never)}, ${tx.json({} as never)}, true,
          'none', '', ${FULCRUM_CADENCE_SCHEMA}, ${tx.json({} as never)},
          ${tx.json(canonicalJsonValue({ roles: [], reason: 'cadence cycle makes zero model calls' }) as never)},
          ${tx.json({} as never)}, now(), now()
        )
        RETURNING id::text AS id
      `;
      const newRunId = insertedRuns[0]?.id;
      if (!newRunId) throw new Error('fulcrum cadence: mission_runs insert returned no id');

      // Attribution chain: claim ← kill-question ← originating candidate.
      for (const attempt of attempts) {
        if (attempt.outcome !== 'admitted' || !attempt.claimId) continue;
        await tx`
          UPDATE claims SET
            metadata_json = coalesce(metadata_json, '{}'::jsonb) || ${tx.json({
              attribution: {
                kill_question_id: attempt.killQuestionId,
                originating_candidate_id: candidateId,
                cycle_run_id: newRunId,
                gate_version: ADMISSION_GATE_VERSION,
                admitted_at: new Date().toISOString(),
              },
            })}::jsonb
          WHERE id = ${attempt.claimId}::uuid
        `;
        // Candidate row history: the question is answered.
        const questions = killQuestionsOf(candidate).map((q) =>
          q.id === attempt.killQuestionId
            ? {
                ...q,
                answered_at: new Date().toISOString(),
                answered_by_claim_id: attempt.claimId,
              }
            : q
        );
        await tx`
          UPDATE candidates
          SET metadata_json = jsonb_set(
                coalesce(metadata_json, '{}'::jsonb),
                '{challenge_questions}',
                ${tx.json(questions as never)},
                true
              ),
              updated_at = now()
          WHERE id = ${candidateId}::uuid
        `;
      }

      await tx`
        INSERT INTO mission_events (run_id, event_index, event_type, stage_index, checkpoint_key, payload_json)
        VALUES (
          ${newRunId}::uuid, 0, 'cadence', 0, 'fulcrum-cycle',
          ${tx.json(
            canonicalJsonValue({
              schema: FULCRUM_CADENCE_SCHEMA,
              mission_id: missionId,
              turn,
              mode,
              stored_state_before: { last_mode: stored.lastMode, turn_count: stored.turnCount },
              cadence_state_after: { last_mode: mode, turn_count: turn },
              selection: {
                run_id: selection.runId,
                candidate_id: candidateId,
                selection_reason: selection.selection.selectionReason,
              },
              challenge: {
                gate_version: ADMISSION_GATE_VERSION,
                attempts,
                admitted_count: admittedCount,
                rejected_count: rejectedCount,
              },
            }) as never
          )}
        )
      `;

      // role/model NULL — the durable proof that no model call happened.
      await tx`
        INSERT INTO mission_stage_runs (
          run_id, stage_index, stage_key, stage_kind, executor_ref,
          input_schema_ref, input_schema_version, output_schema_ref, output_schema_version,
          status, attempt, checkpoint_key, fence_token, input_json, output_json,
          role, model_revision, endpoint, trace_id, error_code, error_message, committed_at
        )
        VALUES (
          ${newRunId}::uuid, 200, 'stage:CHALLENGE', 'fulcrum.challenge@1', 'builtin.fulcrum-cadence@1',
          'fulcrum.challenge-input@1', 1, 'fulcrum.challenge-output@1', 1,
          'committed', 0, 'after-challenge', 'cadence-challenge',
          ${tx.json(canonicalJsonValue({ mission_id: missionId, candidate_id: candidateId, open_question_ids: openQuestions.map((q) => q.id) }) as never)},
          ${tx.json(canonicalJsonValue({ gate_version: ADMISSION_GATE_VERSION, candidate_id: candidateId, attempts, admitted_count: admittedCount, rejected_count: rejectedCount }) as never)},
          NULL, NULL, NULL, ${traceId}, NULL, NULL, now()
        )
      `;

      return newRunId;
    });

    return {
      ok: true,
      runId,
      mode,
      turn,
      storedStateBefore: { lastMode: stored.lastMode, turnCount: stored.turnCount },
      selection: {
        runId: selection.runId,
        candidateId,
        selectionReason: selection.selection.selectionReason,
      },
      challenge: {
        gateVersion: ADMISSION_GATE_VERSION,
        attempts,
        admittedCount,
        rejectedCount,
      },
    };
  } finally {
    await sql.end({ timeout: 5 });
  }
}
