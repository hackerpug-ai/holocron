/**
 * FUL-PLAT-013 — deterministic EVoI next-work selector with anti-starvation.
 *
 * Pure Postgres decision surface (UC-CYC-02): the loop, not the operator,
 * chooses what gets researched next. Zero model calls — every axis is a
 * numeric contribution computed from real ledger rows:
 *
 *   thinness          ← latest belief_scores.components_json coverage (1 − n/4)
 *   challengePressure ← candidates.metadata_json.challenge_questions entries
 *                       without answered_at (min(1, open/2))
 *   staleness         ← day-granular age of the latest belief score
 *                       (falls back to the candidate's own age), min(1, days/30)
 *   discoveryGap      ← 1 − min(1, niche_key component coverage/3)
 *   boost             ← operator verdict/boost touches on the candidate within
 *                       the boost window (min(1, count))
 *
 *   evoi = Σ weightᵢ × axisᵢ  (weights below, all axes clamped to [0, 1])
 *
 * Anti-starvation override: a candidate untouched (no row update) for
 * FULCRUM_STARVATION_FLOOR_DAYS or more is forced into selection ahead of
 * fresher, boosted work; the persisted payload records `selection_reason:
 * 'anti_starvation'` plus the `evoi_rank` winner it displaced, so a later
 * audit can reconstruct the choice. Day-granular inputs keep replays
 * deterministic within a day.
 *
 * Every selection persists (single transaction): one `mission_runs` row
 * (template `fulcrum-select`, status `completed`), one `mission_events` row
 * (event_type `selection`, full ranking + rationale payload) and one
 * `mission_stage_runs` telemetry row with role/model NULL — the NULL role is
 * the durable proof that no model call happened (inference_telemetry stays
 * empty for the run).
 */
import { createHash } from 'node:crypto';
import { createSql, type Sql } from '../db/client.ts';
import { resolveHolocronNonprodDatabaseUrl } from '../db/connection.ts';
import { canonicalJsonString, canonicalJsonValue } from '../mission/canonical-json.ts';

/** EVoI axis weights — the persisted rationale quotes these verbatim. */
export const FULCRUM_SELECTOR_WEIGHTS = {
  thinness: 3,
  challengePressure: 2.5,
  staleness: 1.5,
  discoveryGap: 1,
  boost: 2,
} as const;

/** Bounded-age floor: candidates at/above this age are force-selected. */
export const FULCRUM_STARVATION_FLOOR_DAYS = 14;
/** Staleness saturates once the latest score is this many days old. */
export const FULCRUM_STALENESS_WINDOW_DAYS = 30;
/** A candidate with ≥ this many covered components is no longer thin. */
export const FULCRUM_THINNESS_REF_COMPONENTS = 4;
/** Open challenge questions saturate the pressure axis at this count. */
export const FULCRUM_CHALLENGE_REF_QUESTIONS = 2;
/** Niche coverage at/above this count is no longer a discovery gap. */
export const FULCRUM_NICHE_COVERAGE_REF = 3;
/** Boost touches older than this window stop contributing. */
export const FULCRUM_BOOST_WINDOW_DAYS = 30;

export type FulcrumAxisName =
  | 'thinness'
  | 'challengePressure'
  | 'staleness'
  | 'discoveryGap'
  | 'boost';

export type FulcrumAxisContributions = Record<FulcrumAxisName, number>;

export type FulcrumCandidateSelectorInput = {
  candidateId: string;
  nicheKey: string | null;
  /** Day-granular age of the candidates row (anti-starvation clock). */
  candidateAgeDays: number;
  /** Component coverage of the latest belief score (0 when none exists). */
  latestComponentCount: number;
  /** Day-granular age of the latest belief score (candidate age when none). */
  latestScoreAgeDays: number;
  /** challenge_questions entries still unanswered. */
  openChallengeQuestions: number;
  /** verdict/boost touches within the boost window. */
  boostCount: number;
};

export type FulcrumScoredCandidate = {
  candidateId: string;
  evoiScore: number;
  contributions: FulcrumAxisContributions;
  inputs: FulcrumCandidateSelectorInput;
};

export type FulcrumSelectionResult = {
  ok: true;
  runId: string;
  eventId: string;
  missionId: string;
  selection: {
    candidateId: string;
    selectionReason: 'evoi_rank' | 'anti_starvation';
    evoiScore: number;
    contributions: FulcrumAxisContributions;
    overrideOfEvoiRank: string | null;
  };
  ranking: FulcrumScoredCandidate[];
  antiStarvation: { applied: boolean; floorDays: number; agedCandidateIds: string[] };
};

const DAY_MS = 86_400_000;
const SELECTOR_SURFACE = {
  weights: FULCRUM_SELECTOR_WEIGHTS,
  starvationFloorDays: FULCRUM_STARVATION_FLOOR_DAYS,
  stalenessWindowDays: FULCRUM_STALENESS_WINDOW_DAYS,
  thinnessRefComponents: FULCRUM_THINNESS_REF_COMPONENTS,
  challengeRefQuestions: FULCRUM_CHALLENGE_REF_QUESTIONS,
  nicheCoverageRef: FULCRUM_NICHE_COVERAGE_REF,
  boostWindowDays: FULCRUM_BOOST_WINDOW_DAYS,
} as const;

/** Hash of the frozen scoring surface — recorded on the mission_runs row. */
const SELECTOR_SURFACE_HASH = createHash('sha256')
  .update(canonicalJsonString(SELECTOR_SURFACE))
  .digest('hex');

function round4(value: number): number {
  return Math.round(value * 10_000) / 10_000;
}

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value));
}

function daysSince(timestamp: Date, nowMs: number): number {
  return Math.max(0, Math.floor((nowMs - timestamp.getTime()) / DAY_MS));
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

/** challenge_questions entries without an answered_at are open pressure. */
export function openChallengeQuestionCount(metadataJson: unknown): number {
  const questions = asRecord(metadataJson).challenge_questions;
  if (!Array.isArray(questions)) return 0;
  return questions.filter((entry) => {
    const answered = asRecord(entry).answered_at;
    return answered === undefined || answered === null || answered === '';
  }).length;
}

/** components_json is an object keyed by covered component. */
export function componentCount(componentsJson: unknown): number {
  return Object.keys(asRecord(componentsJson)).length;
}

/**
 * Pure, deterministic EVoI scoring (no SQL, no model calls, no clock).
 * niche coverage is computed across the supplied candidate set so discovery
 * gaps reflect the whole mission's ledger slice.
 */
export function scoreFulcrumCandidates(
  inputs: readonly FulcrumCandidateSelectorInput[]
): FulcrumScoredCandidate[] {
  const nicheCoverage = new Map<string, number>();
  for (const input of inputs) {
    if (input.nicheKey === null) continue;
    nicheCoverage.set(
      input.nicheKey,
      (nicheCoverage.get(input.nicheKey) ?? 0) + input.latestComponentCount
    );
  }

  const scored = inputs.map((input) => {
    const coverage =
      input.nicheKey === null
        ? input.latestComponentCount
        : (nicheCoverage.get(input.nicheKey) ?? input.latestComponentCount);
    const contributions: FulcrumAxisContributions = {
      thinness: round4(
        clamp01(1 - input.latestComponentCount / FULCRUM_THINNESS_REF_COMPONENTS) *
          FULCRUM_SELECTOR_WEIGHTS.thinness
      ),
      challengePressure: round4(
        clamp01(input.openChallengeQuestions / FULCRUM_CHALLENGE_REF_QUESTIONS) *
          FULCRUM_SELECTOR_WEIGHTS.challengePressure
      ),
      staleness: round4(
        clamp01(input.latestScoreAgeDays / FULCRUM_STALENESS_WINDOW_DAYS) *
          FULCRUM_SELECTOR_WEIGHTS.staleness
      ),
      discoveryGap: round4(
        clamp01(1 - coverage / FULCRUM_NICHE_COVERAGE_REF) * FULCRUM_SELECTOR_WEIGHTS.discoveryGap
      ),
      boost: round4(clamp01(input.boostCount) * FULCRUM_SELECTOR_WEIGHTS.boost),
    };
    const evoiScore = round4(
      contributions.thinness +
        contributions.challengePressure +
        contributions.staleness +
        contributions.discoveryGap +
        contributions.boost
    );
    return { candidateId: input.candidateId, evoiScore, contributions, inputs: input };
  });

  // Deterministic total order: EVoI descending, candidate id ascending.
  return scored.sort(
    (a, b) => b.evoiScore - a.evoiScore || (a.candidateId < b.candidateId ? -1 : 1)
  );
}

type CandidateRow = {
  id: string;
  niche_key: string | null;
  created_at: Date;
  updated_at: Date;
  metadata_json: unknown;
};

type ScoreRow = {
  candidate_id: string;
  components_json: unknown;
  created_at: Date;
};

type BoostRow = { ref_id: string; n: number };

async function loadCandidateRows(sql: Sql, missionId: string): Promise<CandidateRow[]> {
  return sql<CandidateRow[]>`
    SELECT id::text AS id, niche_key, created_at, updated_at, metadata_json
    FROM candidates
    WHERE mission_id = ${missionId}
      AND stage IN ('raw', 'developing', 'contender')
    ORDER BY id ASC
  `;
}

async function loadLatestScores(sql: Sql, missionId: string): Promise<Map<string, ScoreRow>> {
  const rows = await sql<ScoreRow[]>`
    SELECT DISTINCT ON (b.candidate_id)
      b.candidate_id::text AS candidate_id,
      b.components_json,
      b.created_at
    FROM belief_scores b
    INNER JOIN candidates c ON c.id::text = b.candidate_id
    WHERE c.mission_id = ${missionId}
    ORDER BY b.candidate_id, b.created_at DESC, b.id DESC
  `;
  return new Map(rows.map((row) => [row.candidate_id, row]));
}

async function loadBoostCounts(sql: Sql, missionId: string): Promise<Map<string, number>> {
  const rows = await sql<BoostRow[]>`
    SELECT ref_id, count(*)::int AS n
    FROM touches
    WHERE mission_id = ${missionId}
      AND touch_type = 'verdict'
      AND source = 'boost'
      AND ref_id IS NOT NULL
      AND created_at >= now() - ${`${FULCRUM_BOOST_WINDOW_DAYS} days`}::interval
    GROUP BY ref_id
  `;
  return new Map(rows.map((row) => [row.ref_id, Number(row.n)]));
}

/**
 * Select the next Fulcrum work item for a mission straight from Postgres —
 * the real mission-cycle selection entrypoint (thin-wrapped by
 * `holo fulcrum:select`). No operator input, no model calls.
 */
export async function runFulcrumSelection(options?: {
  missionId?: string;
  databaseUrl?: string;
}): Promise<FulcrumSelectionResult> {
  const missionId = options?.missionId?.trim();
  if (!missionId) {
    throw new Error('fulcrum selection requires missionId (holo fulcrum-select <mission-id>)');
  }

  const databaseUrl = resolveHolocronNonprodDatabaseUrl({
    databaseUrl: options?.databaseUrl,
    context: 'fulcrum selection',
  });
  const sql = createSql(databaseUrl);

  try {
    const nowMs = Date.now();
    const candidateRows = await loadCandidateRows(sql, missionId);
    if (candidateRows.length === 0) {
      throw new Error(`fulcrum selection found no active candidates for mission ${missionId}`);
    }

    const [latestScores, boostCounts] = await Promise.all([
      loadLatestScores(sql, missionId),
      loadBoostCounts(sql, missionId),
    ]);

    const inputs: FulcrumCandidateSelectorInput[] = candidateRows.map((row) => {
      const score = latestScores.get(row.id);
      // Anti-starvation clock: untouched age of the work item.
      const candidateAgeDays = daysSince(row.updated_at, nowMs);
      return {
        candidateId: row.id,
        nicheKey: row.niche_key,
        candidateAgeDays,
        latestComponentCount: componentCount(score?.components_json),
        latestScoreAgeDays: score ? daysSince(score.created_at, nowMs) : candidateAgeDays,
        openChallengeQuestions: openChallengeQuestionCount(row.metadata_json),
        boostCount: boostCounts.get(row.id) ?? 0,
      };
    });

    const ranking = scoreFulcrumCandidates(inputs);
    const evoiWinner = ranking.at(0);
    if (!evoiWinner) {
      // candidateRows.length was checked > 0 above — this is fail-closed only.
      throw new Error(`fulcrum selection produced no scored candidates for mission ${missionId}`);
    }

    // Anti-starvation override: the best-scoring candidate at/above the age
    // floor is forced ahead of fresher boosted work. Day-granular inputs keep
    // replays deterministic within a day.
    const floorDays = FULCRUM_STARVATION_FLOOR_DAYS;
    const agedWinner = ranking.find((row) => row.inputs.candidateAgeDays >= floorDays) ?? undefined;
    const antiStarvationApplied = agedWinner !== undefined;
    const winner = agedWinner ?? evoiWinner;

    const selection = {
      candidate_id: winner.candidateId,
      selection_reason: antiStarvationApplied
        ? ('anti_starvation' as const)
        : ('evoi_rank' as const),
      evoi_score: winner.evoiScore,
      contributions: winner.contributions,
      override_of: antiStarvationApplied
        ? { rule: 'evoi_rank', candidate_id: evoiWinner.candidateId }
        : null,
    };

    const payload = canonicalJsonValue({
      schema: 'fulcrum.selection@1',
      mission_id: missionId,
      selection,
      anti_starvation: {
        applied: antiStarvationApplied,
        floor_days: floorDays,
        aged_candidate_ids: ranking
          .filter((row) => row.inputs.candidateAgeDays >= floorDays)
          .map((row) => row.candidateId),
      },
      weights: FULCRUM_SELECTOR_WEIGHTS,
      ranking: ranking.map((row) => ({
        candidate_id: row.candidateId,
        evoi_score: row.evoiScore,
        contributions: row.contributions,
      })),
      inputs,
    });

    const persisted = await sql.begin(async (tx) => {
      const traceId = `fulcrum-select:${crypto.randomUUID()}`;
      const insertedRuns = await tx<{ id: string }[]>`
        INSERT INTO mission_runs (
          template_key,
          template_version,
          idempotency_key,
          owner_scope,
          goal,
          args_json,
          status,
          attempt_count,
          trace_id,
          definition_hash,
          compiler_version,
          registry_snapshot_hash,
          output_schema_ref,
          output_schema_version,
          executor_ref,
          schema_ref,
          schema_version,
          compiled_plan_json,
          budget_policy_json,
          no_cloud_fallback,
          fleet_manifest_version,
          fleet_manifest_path,
          fleet_manifest_hash,
          fleet_manifest_json,
          role_resolution_json,
          model_revisions_json,
          started_at,
          completed_at
        )
        VALUES (
          ${'fulcrum-select'},
          ${'1'},
          ${crypto.randomUUID()},
          ${'runtime'},
          ${`fulcrum-select:${missionId}`},
          ${tx.json(canonicalJsonValue({ mission_id: missionId, trigger: 'fulcrum:select' }) as never)},
          ${'completed'},
          ${0},
          ${traceId},
          ${SELECTOR_SURFACE_HASH},
          ${'fulcrum-selector@1'},
          ${SELECTOR_SURFACE_HASH},
          ${'fulcrum.selection@1'},
          ${1},
          ${'builtin.fulcrum-select@1'},
          ${'fulcrum.selection@1'},
          ${1},
          ${tx.json({} as never)},
          ${tx.json({} as never)},
          ${true},
          ${'none'},
          ${''},
          ${SELECTOR_SURFACE_HASH},
          ${tx.json({} as never)},
          ${tx.json(canonicalJsonValue({ roles: [], reason: 'selection makes zero model calls' }) as never)},
          ${tx.json({} as never)},
          now(),
          now()
        )
        RETURNING id::text AS id
      `;
      const runId = insertedRuns[0]?.id;
      if (!runId) throw new Error('fulcrum selection: mission_runs insert returned no id');

      const insertedEvents = await tx<{ id: string }[]>`
        INSERT INTO mission_events (run_id, event_index, event_type, stage_index, checkpoint_key, payload_json)
        VALUES (
          ${runId}::uuid,
          ${0},
          ${'selection'},
          ${0},
          ${'fulcrum-select'},
          ${tx.json(payload as never)}
        )
        RETURNING id::text AS id
      `;
      const eventId = insertedEvents[0]?.id;
      if (!eventId) throw new Error('fulcrum selection: mission_events insert returned no id');

      // Telemetry row with role/model NULL — durable zero-model-call proof.
      await tx`
        INSERT INTO mission_stage_runs (
          run_id, stage_index, stage_key, stage_kind, executor_ref,
          input_schema_ref, input_schema_version, output_schema_ref, output_schema_version,
          status, attempt, checkpoint_key, fence_token, input_json, output_json,
          role, model_revision, endpoint, trace_id, error_code, error_message, committed_at
        )
        VALUES (
          ${runId}::uuid, ${0}, ${'select'}, ${'fulcrum.select@1'}, ${'builtin.fulcrum-select@1'},
          ${'fulcrum.selector-input@1'}, ${1}, ${'fulcrum.selection@1'}, ${1},
          ${'committed'}, ${0}, ${'after-select'}, ${'fulcrum-select'},
          ${tx.json(canonicalJsonValue({ mission_id: missionId, inputs }) as never)},
          ${tx.json(payload as never)},
          NULL, NULL, NULL, ${traceId}, NULL, NULL, now()
        )
      `;

      return { runId, eventId };
    });

    return {
      ok: true,
      runId: persisted.runId,
      eventId: persisted.eventId,
      missionId,
      selection: {
        candidateId: selection.candidate_id,
        selectionReason: selection.selection_reason,
        evoiScore: selection.evoi_score,
        contributions: winner.contributions,
        overrideOfEvoiRank: antiStarvationApplied ? evoiWinner.candidateId : null,
      },
      ranking,
      antiStarvation: {
        applied: antiStarvationApplied,
        floorDays,
        agedCandidateIds: ranking
          .filter((row) => row.inputs.candidateAgeDays >= floorDays)
          .map((row) => row.candidateId),
      },
    };
  } finally {
    await sql.end({ timeout: 5 });
  }
}
