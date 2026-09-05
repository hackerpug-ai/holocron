/**
 * FUL-PLAT-013 — Select the next Fulcrum work item from Postgres with EVoI
 * and anti-starvation (integration, real Postgres holocron_nonprod).
 *
 * TDD red_first: this file exists BEFORE the selector module.
 *   RED   = every AC fails a clean precondition assertion because
 *           packages/platform/src/fulcrum/selector.ts does not exist yet
 *           (never an import error, never an environment/setup error).
 *   GREEN = runFulcrumSelection (the real mission-cycle selection entrypoint,
 *           thin-wrapped by `holo fulcrum:select`) turns every assertion below
 *           true against the same real database.
 *
 * Contract (REQUIREMENT-CONTRACT v1 in the task spec) — fixture `selector_state`:
 *   5 candidate rows, 5 belief-score histories, 3 challenge-gap states
 *   (open / open / answered), 1 aged item above the starvation floor (AC-3;
 *   AC-1/AC-2 seed the same 5-candidate shape with the aged item below the
 *   floor so pure EVoI ranking is observed).
 *
 * EVoI axes (all numeric, all read from real Postgres rows, 0 model calls):
 *   thinness          ← latest belief_scores.components_json coverage (1 − n/4)
 *   challengePressure ← candidates.metadata_json.challenge_questions without
 *                       answered_at (min(1, open/2))
 *   staleness         ← days since latest belief_scores (else candidate age),
 *                       day-granular, min(1, days/30)
 *   discoveryGap      ← 1 − min(1, niche_key component coverage/3)
 *   boost             ← touches(touch_type='verdict', source='boost') on the
 *                       candidate within 30 days
 *   evoi = 3·thinness + 2.5·challengePressure + 1.5·staleness + 1·discoveryGap + 2·boost
 *   anti-starvation: candidates untouched (updated_at age) ≥ 14 days forces
 *   the best-aged item with selection_reason 'anti_starvation'
 *   (override_of: the displaced evoi_rank winner).
 *
 * Persistence (audit-reconstructable): one mission_runs row (template
 * `fulcrum-select`), one mission_events row (event_type `selection`, payload
 * carries selection_reason + per-axis contributions + full ranking), one
 * mission_stage_runs row (stage `select`, role/model NULL — no model call).
 *
 * Run (per AC):
 *   PLATFORM_IT=1 pnpm vitest run --project integration \
 *     packages/platform/tests/integration/fulcrum-selector.test.ts -t 'AC-1'
 */

import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { createSql, type Sql } from '../../src/db/client.ts';
import { requirePlatformIt } from './helpers/require-platform-it.ts';

requirePlatformIt('FUL-PLAT-013 fulcrum-selector');

const PLATFORM_IT = process.env.PLATFORM_IT === '1';
const DB_URL = process.env.DATABASE_URL?.trim() || 'postgres://127.0.0.1:5432/holocron_nonprod';
const TIMEOUT = 180_000;

// Fail fast with the remediation instead of a confusing "relation does not exist":
// this suite (like every Fulcrum IT suite) must run against holocron_nonprod.
if (!DB_URL.includes('/holocron_nonprod')) {
  throw new Error(
    'FUL-PLAT-013 requires the holocron_nonprod database — set DATABASE_URL=postgres://127.0.0.1:5432/holocron_nonprod'
  );
}

const HERE = import.meta.dirname;
const ROOT = resolve(HERE, '../../../..');
const EVIDENCE_DIR = resolve(ROOT, '.tmp/FUL-PLAT-013');
const SELECTOR_TS = resolve(HERE, '../../src/fulcrum/selector.ts');

const DAY_MS = 86_400_000;

/** Day-granularity safety: seed ages with a +1h slack so floor(days) is stable. */
const HOUR_MS = 3_600_000;

type SelectorModule = {
  FULCRUM_SELECTOR_WEIGHTS: {
    thinness: number;
    challengePressure: number;
    staleness: number;
    discoveryGap: number;
    boost: number;
  };
  FULCRUM_STARVATION_FLOOR_DAYS: number;
  scoreFulcrumCandidates: (inputs: unknown[]) => unknown[];
  runFulcrumSelection: (options?: { missionId: string; databaseUrl?: string }) => Promise<{
    ok: true;
    runId: string;
    eventId: string;
    missionId: string;
    selection: {
      candidateId: string;
      selectionReason: string;
      evoiScore: number;
      contributions: Record<string, number>;
      overrideOfEvoiRank: string | null;
    };
    ranking: Array<{
      candidateId: string;
      evoiScore: number;
      contributions: Record<string, number>;
    }>;
    antiStarvation: { applied: boolean; floorDays: number; agedCandidateIds: string[] };
  }>;
};

const state = {
  /** Selector module absent at RED — drives clean assertion failures, not errors. */
  missingModules: [] as string[],
};

beforeAll(() => {
  if (!PLATFORM_IT) {
    throw new Error('FUL-PLAT-013 requires PLATFORM_IT=1 (no mocks / no skip)');
  }
  if (!existsSync(SELECTOR_TS)) state.missingModules.push('src/fulcrum/selector.ts');
});

function requireSelectorTree(): void {
  expect(
    state.missingModules,
    'FUL-PLAT-013 selector module tree must exist before AC assertions'
  ).toEqual([]);
}

async function loadSelector(): Promise<SelectorModule> {
  return (await import(SELECTOR_TS)) as SelectorModule;
}

function writeArtifact(name: string, body: unknown): string {
  mkdirSync(EVIDENCE_DIR, { recursive: true });
  const path = resolve(EVIDENCE_DIR, name);
  const text = typeof body === 'string' ? body : `${JSON.stringify(body, null, 2)}\n`;
  writeFileSync(path, text);
  return path;
}

/* ---------------------------------------------------------------------------
 * Fixture: selector_state — real Postgres rows through the platform schema.
 * ------------------------------------------------------------------------- */

type SeededState = { missionId: string; candidates: Record<string, string> };

async function seedSelectorState(
  db: Sql,
  label: string,
  opts: { agedDays: number }
): Promise<SeededState> {
  const missionId = `ful-selector-${label}-${process.pid}-${randomUUID()}`;

  async function insertCandidate(input: {
    key: string;
    title: string;
    question: string;
    nicheKey: string;
    stage?: string;
    createdAtAgoMs: number;
    updatedAtAgoMs?: number;
    challengeQuestions?: Array<{ question: string; queued_at: string; answered_at?: string }>;
  }): Promise<string> {
    const metadata: Record<string, unknown> = {};
    if (input.challengeQuestions) metadata.challenge_questions = input.challengeQuestions;
    const rows = await db<{ id: string }[]>`
      INSERT INTO candidates (mission_id, stage, niche_key, title, question, metadata_json, created_at, updated_at)
      VALUES (
        ${missionId},
        ${input.stage ?? 'contender'},
        ${input.nicheKey},
        ${input.title},
        ${input.question},
        ${Object.keys(metadata).length > 0 ? db.json(metadata) : null},
        now() - ${`${Math.round(input.createdAtAgoMs / 1000)} seconds`}::interval,
        now() - ${`${Math.round((input.updatedAtAgoMs ?? input.createdAtAgoMs) / 1000)} seconds`}::interval
      )
      RETURNING id::text AS id
    `;
    const id = rows[0]?.id;
    if (!id) throw new Error(`selector fixture: candidates insert returned no id (${input.key})`);
    return id;
  }

  async function insertBeliefScore(input: {
    candidateId: string;
    components: string[];
    createdAtAgoMs: number;
    score: number;
  }): Promise<string> {
    const componentsJson: Record<string, number> = {};
    for (const component of input.components) componentsJson[component] = 1;
    const rows = await db<{ id: string }[]>`
      INSERT INTO belief_scores (candidate_id, weight_version, domain_tier_version, score, components_json, created_at)
      VALUES (
        ${input.candidateId},
        1,
        1,
        ${input.score},
        ${db.json(componentsJson)},
        now() - ${`${Math.round(input.createdAtAgoMs / 1000)} seconds`}::interval
      )
      RETURNING id::text AS id
    `;
    const id = rows[0]?.id;
    if (!id) throw new Error('selector fixture: belief_scores insert returned no id');
    return id;
  }

  async function insertBoostTouch(candidateId: string): Promise<void> {
    await db`
      INSERT INTO touches (mission_id, touch_type, source, ref_id, created_at)
      VALUES (${missionId}, 'verdict', 'boost', ${candidateId}, now() - interval '1 hour')
    `;
  }

  // 5 candidates — the AC-1 negative-control pair is c2 (nicer label, inserted
  // first) vs c1 (thinnest, boring label): selection must follow stored EVoI,
  // never presentation order.
  const c1 = await insertCandidate({
    key: 'c1',
    title: 'ZZZ plain-label thinnest item',
    question: 'Is the thinnest evidence base the highest expected value?',
    nicheKey: 'niche-alpha',
    createdAtAgoMs: 2 * DAY_MS,
    challengeQuestions: [
      { question: 'unrun challenge on c1', queued_at: new Date().toISOString() },
    ],
  });
  const c2 = await insertCandidate({
    key: 'c2',
    title: 'AAA shiny-label fat item (inserted first, nicer label)',
    question: 'Does a nicer label deserve selection?',
    nicheKey: 'niche-beta',
    createdAtAgoMs: 2 * DAY_MS,
  });
  const c3 = await insertCandidate({
    key: 'c3',
    title: 'stale mid item',
    question: 'Does staleness raise priority?',
    nicheKey: 'niche-beta',
    createdAtAgoMs: 40 * DAY_MS,
    // Acked recently — stale scores, but untouched age below the floor.
    updatedAtAgoMs: 2 * DAY_MS,
  });
  const c4 = await insertCandidate({
    key: 'c4',
    title: 'aged item (anti-starvation subject)',
    question: 'Can age force selection?',
    nicheKey: 'niche-gamma',
    createdAtAgoMs: opts.agedDays * DAY_MS + HOUR_MS,
  });
  const c5 = await insertCandidate({
    key: 'c5',
    title: 'boosted fresh rival',
    question: 'Does a boost raise priority?',
    nicheKey: 'niche-delta',
    createdAtAgoMs: HOUR_MS,
  });

  // 5 belief-score histories (one per candidate).
  await insertBeliefScore({
    candidateId: c1,
    components: [],
    createdAtAgoMs: DAY_MS + HOUR_MS,
    score: 0.4,
  });
  await insertBeliefScore({
    candidateId: c2,
    components: ['demand', 'moat', 'regulation', 'pricing'],
    createdAtAgoMs: 2 * DAY_MS + HOUR_MS,
    score: 0.8,
  });
  await insertBeliefScore({
    candidateId: c3,
    components: ['demand', 'moat'],
    createdAtAgoMs: 40 * DAY_MS + HOUR_MS,
    score: 0.6,
  });
  await insertBeliefScore({
    candidateId: c4,
    components: ['demand', 'moat', 'pricing'],
    createdAtAgoMs: DAY_MS + HOUR_MS,
    score: 0.5,
  });
  await insertBeliefScore({
    candidateId: c5,
    components: ['demand', 'moat', 'pricing'],
    createdAtAgoMs: 0,
    score: 0.7,
  });

  // 3 challenge-gap states: c1 open, c5 answered (+c2/c3/c4 none).
  await db`
    UPDATE candidates
    SET metadata_json = coalesce(metadata_json, '{}'::jsonb) || ${db.json({
      challenge_questions: [
        {
          question: 'answered challenge on c5',
          queued_at: new Date(Date.now() - 3 * DAY_MS).toISOString(),
          answered_at: new Date(Date.now() - DAY_MS).toISOString(),
        },
      ],
    })}::jsonb
    WHERE id = ${c5}::uuid
  `;

  // Boost signal: operator boost verdict on c5 only.
  await insertBoostTouch(c5);

  return {
    missionId,
    candidates: { c1, c2, c3, c4, c5 },
  } satisfies SeededState;
}

/** Deterministic EVoI ordering implied by the fixture above (descending). */
function expectedRanking(ids: Record<string, string>, agedWinnerC4: boolean): string[] {
  if (agedWinnerC4) return [ids.c4, ids.c1, ids.c3, ids.c5, ids.c2];
  return [ids.c1, ids.c3, ids.c5, ids.c4, ids.c2];
}

async function fetchSelectionPayload(db: Sql, runId: string): Promise<Record<string, unknown>> {
  const rows = await db<{ payload_json: unknown }[]>`
    SELECT payload_json
    FROM mission_events
    WHERE run_id = ${runId}::uuid AND event_type = 'selection'
    ORDER BY event_index DESC
    LIMIT 1
  `;
  const payload = rows[0]?.payload_json;
  expect(payload, 'persisted selection event payload must exist').toBeTruthy();
  return payload as Record<string, unknown>;
}

async function countInferenceTelemetry(db: Sql, runId: string): Promise<number> {
  const rows = await db<{ n: number }[]>`
    SELECT count(*)::int AS n FROM inference_telemetry WHERE run_id = ${runId}
  `;
  return Number(rows[0]?.n ?? -1);
}

type SeededMissionHandle = { state: SeededState; db: Sql };

async function openSeededMission(
  label: string,
  opts: { agedDays: number }
): Promise<SeededMissionHandle> {
  const db = createSql(DB_URL);
  const state = await seedSelectorState(db, label, opts);
  return { state, db };
}

/* ---------------------------------------------------------------------------
 * ACs
 * ------------------------------------------------------------------------- */

describe('FUL-PLAT-013: EVoI selector with anti-starvation (real Postgres)', () => {
  it('AC-1: selects the highest-EVoI candidate straight from Postgres with no operator input', {
    timeout: TIMEOUT,
  }, async () => {
    requireSelectorTree();
    const selector = await loadSelector();
    const { state: seeded, db } = await openSeededMission('ac1', { agedDays: 2 });

    try {
      const result = await selector.runFulcrumSelection({
        missionId: seeded.missionId,
        databaseUrl: DB_URL,
      });

      // must_observe 1: exactly 1 candidate id is selected.
      expect(result.ok).toBe(true);
      expect(typeof result.selection.candidateId).toBe('string');
      expect(result.selection.candidateId.length).toBeGreaterThan(0);
      expect(result.ranking).toHaveLength(5);
      const winnerCount = result.ranking.filter(
        (row) => row.candidateId === result.selection.candidateId
      ).length;
      expect(winnerCount).toBe(1);

      // must_observe 3: selected id matches the Postgres ordering —
      // c1 (thinnest + discovery gap + open challenge) outranks the
      // nicer-labeled, presentation-first c2 (negative control).
      const expected = expectedRanking(seeded.candidates, false);
      expect(result.selection.candidateId).toBe(seeded.candidates.c1);
      expect(result.ranking.map((row) => row.candidateId)).toEqual(expected);
      expect(result.selection.selectionReason).toBe('evoi_rank');

      // Persisted evidence: mission_events row + mission_runs row.
      const payload = await fetchSelectionPayload(db, result.runId);
      const runRows = await db<{ n: number }[]>`
          SELECT count(*)::int AS n FROM mission_runs WHERE id = ${result.runId}::uuid
        `;
      expect(Number(runRows[0]?.n)).toBe(1);

      // must_observe 2: the persisted reason contains `evoi_rank`.
      const serialized = JSON.stringify(payload);
      expect(serialized).toContain('evoi_rank');
      const persistedSelection = payload.selection as Record<string, unknown>;
      expect(persistedSelection.candidate_id).toBe(seeded.candidates.c1);
      expect(persistedSelection.selection_reason).toBe('evoi_rank');

      writeArtifact('AC-1-seeded-artifact.json', {
        missionId: seeded.missionId,
        runId: result.runId,
        eventId: result.eventId,
        persistedEventPayload: payload,
        returnedSelection: result.selection,
        returnedRanking: result.ranking,
        expectedRanking: expected,
      });
      writeArtifact('AC-1-last-mission-id.txt', seeded.missionId);
    } finally {
      await db.end({ timeout: 5 });
    }
  });

  it('AC-2: all 5 EVoI axes contribute numerically; flipping one Postgres input changes only its stored contribution; 0 model calls', {
    timeout: TIMEOUT,
  }, async () => {
    requireSelectorTree();
    const selector = await loadSelector();
    const { state: seeded, db } = await openSeededMission('ac2', { agedDays: 2 });

    try {
      const before = await selector.runFulcrumSelection({
        missionId: seeded.missionId,
        databaseUrl: DB_URL,
      });
      const beforePayload = await fetchSelectionPayload(db, before.runId);
      const beforeRanking = beforePayload.ranking as Array<{
        candidate_id: string;
        contributions: Record<string, number>;
      }>;

      // must_observe 1: all 5 score axes have numeric contributions (5×5 grid).
      const axes = ['thinness', 'challengePressure', 'staleness', 'discoveryGap', 'boost'];
      expect(beforeRanking).toHaveLength(5);
      for (const row of beforeRanking) {
        for (const axis of axes) {
          expect(Number.isFinite(row.contributions[axis])).toBe(true);
        }
      }

      // must_observe 2 (negative control): flip exactly one Postgres input —
      // an operator boost verdict on c2 — and only that axis moves.
      await db`
          INSERT INTO touches (mission_id, touch_type, source, ref_id, created_at)
          VALUES (${seeded.missionId}, 'verdict', 'boost', ${seeded.candidates.c2}, now())
        `;

      const after = await selector.runFulcrumSelection({
        missionId: seeded.missionId,
        databaseUrl: DB_URL,
      });
      const afterPayload = await fetchSelectionPayload(db, after.runId);
      const afterRanking = afterPayload.ranking as Array<{
        candidate_id: string;
        contributions: Record<string, number>;
      }>;

      const beforeByCandidate = new Map(beforeRanking.map((r) => [r.candidate_id, r]));
      const afterByCandidate = new Map(afterRanking.map((r) => [r.candidate_id, r]));

      for (const candidateId of beforeByCandidate.keys()) {
        const beforeRow = beforeByCandidate.get(candidateId);
        const afterRow = afterByCandidate.get(candidateId);
        expect(afterRow, `candidate ${candidateId} present after flip`).toBeTruthy();
        for (const axis of axes) {
          if (candidateId === seeded.candidates.c2 && axis === 'boost') {
            expect(afterRow.contributions[axis]).toBeCloseTo(2.0, 4);
          } else {
            expect(afterRow.contributions[axis]).toBeCloseTo(beforeRow.contributions[axis], 4);
          }
        }
      }
      // The flipped axis lifted c2 in the persisted ranking (5th → 4th).
      const beforeC2Rank = beforeRanking.findIndex((r) => r.candidate_id === seeded.candidates.c2);
      const afterC2Rank = afterRanking.findIndex((r) => r.candidate_id === seeded.candidates.c2);
      expect(afterC2Rank).toBeLessThan(beforeC2Rank);

      // must_observe 3: the selector makes 0 model calls.
      expect(await countInferenceTelemetry(db, before.runId)).toBe(0);
      expect(await countInferenceTelemetry(db, after.runId)).toBe(0);
      const stageRows = await db<{ role: string | null; model_revision: string | null }[]>`
          SELECT role, model_revision FROM mission_stage_runs WHERE run_id = ${before.runId}::uuid
        `;
      expect(stageRows.length).toBeGreaterThanOrEqual(1);
      for (const row of stageRows) {
        expect(row.role).toBeNull();
        expect(row.model_revision).toBeNull();
      }

      writeArtifact('AC-2-seeded-artifact.json', {
        missionId: seeded.missionId,
        beforeRunId: before.runId,
        afterRunId: after.runId,
        beforeRanking,
        afterRanking,
        flippedInput: {
          candidate: seeded.candidates.c2,
          axis: 'boost',
          touches_row: 'verdict/boost',
        },
      });
      writeArtifact('AC-2-last-mission-id.txt', seeded.missionId);
    } finally {
      await db.end({ timeout: 5 });
    }
  });

  it('AC-3: anti-starvation forces the aged item ahead of fresher boosted work, deterministically, and un-forces below the floor', {
    timeout: TIMEOUT,
  }, async () => {
    requireSelectorTree();
    const selector = await loadSelector();
    const { state: seeded, db } = await openSeededMission('ac3', { agedDays: 20 });

    try {
      const forced = await selector.runFulcrumSelection({
        missionId: seeded.missionId,
        databaseUrl: DB_URL,
      });

      // must_observe 1: the aged item is selected with anti_starvation.
      expect(forced.selection.candidateId).toBe(seeded.candidates.c4);
      expect(forced.selection.selectionReason).toBe('anti_starvation');
      expect(forced.antiStarvation.applied).toBe(true);
      expect(forced.selection.overrideOfEvoiRank).toBe(seeded.candidates.c1);
      const forcedPayload = await fetchSelectionPayload(db, forced.runId);
      const forcedPersisted = forcedPayload.selection as Record<string, unknown>;
      expect(forcedPersisted.selection_reason).toBe('anti_starvation');
      expect(forcedPersisted.candidate_id).toBe(seeded.candidates.c4);
      // The fresher boosted rival (c5) outranks c4 on EVoI but loses to the override.
      expect(forced.selection.evoiScore).toBeLessThan(2.75);

      // must_observe 2: replay returns the same 1 candidate id.
      const replay = await selector.runFulcrumSelection({
        missionId: seeded.missionId,
        databaseUrl: DB_URL,
      });
      expect(replay.selection.candidateId).toBe(seeded.candidates.c4);
      expect(replay.selection.selectionReason).toBe('anti_starvation');

      // must_observe 3 (negative control): lower the age below the floor →
      // forced selection disappears.
      await db`
          UPDATE candidates
          SET created_at = now() - interval '2 days', updated_at = now()
          WHERE id = ${seeded.candidates.c4}::uuid
        `;
      const unforced = await selector.runFulcrumSelection({
        missionId: seeded.missionId,
        databaseUrl: DB_URL,
      });
      expect(unforced.selection.candidateId).not.toBe(seeded.candidates.c4);
      expect(unforced.selection.candidateId).toBe(seeded.candidates.c1);
      expect(unforced.selection.selectionReason).toBe('evoi_rank');
      expect(unforced.antiStarvation.applied).toBe(false);

      writeArtifact('AC-3-seeded-artifact.json', {
        missionId: seeded.missionId,
        forcedRunId: forced.runId,
        replayRunId: replay.runId,
        unforcedRunId: unforced.runId,
        forcedPersisted: forcedPersisted,
        forcedSelection: forced.selection,
        replaySelection: replay.selection,
        unforcedSelection: unforced.selection,
        ageAfterLowering: '2 days (floor 14 days)',
      });
      writeArtifact('AC-3-last-mission-id.txt', seeded.missionId);
    } finally {
      await db.end({ timeout: 5 });
    }
  });
});
