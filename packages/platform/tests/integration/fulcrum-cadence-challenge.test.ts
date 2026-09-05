/**
 * FUL-PLAT-014 — discovery/deepening cadence + repeated CHALLENGE gate +
 * kill-question attribution (integration, real Postgres holocron_nonprod).
 *
 * TDD red_first: this file exists BEFORE the cadence module.
 *   RED   = every AC fails a clean precondition assertion because
 *           packages/platform/src/fulcrum/cadence.ts does not exist yet (and
 *           gate/admission.ts carries no ADMISSION_GATE_VERSION) — never an
 *           import error, never an environment/setup error.
 *   GREEN = runFulcrumCadenceCycle (the real mission-cycle cadence entrypoint)
 *           turns every assertion below true against the same real database.
 *
 * Contract (REQUIREMENT-CONTRACT v1 in the task spec) — fixture `cadence_history`:
 *   2 completed cadence turns (discovery, deepening → stored last_mode
 *   'deepening', turn_count 2), 1 queued kill-question on the candidate
 *   (candidates.metadata_json.challenge_questions, wave-A shape + stable id),
 *   1 later refuting source artifact (sources row bound to the kill-question
 *   via metadata_json.fulcrum_kill_question_id + refuting_quote).
 *
 * Design (zero model calls — every axis is a real Postgres decision, mirroring
 * the reviewer-verified FUL-PLAT-013 selector precedent):
 *   cadence state   ← latest mission_events row of event_type 'cadence' for the
 *                     mission (payload.cadence_state_after); alternation is a
 *                     pure function of that stored state (null→discovery,
 *                     discovery→deepening, deepening→discovery).
 *   work item       ← the real EVoI selector (runFulcrumSelection, FUL-PLAT-013)
 *                     runs inside every cycle — aged/boosted selection is part
 *                     of the persisted cycle history.
 *   CHALLENGE       ← every cycle records exactly one mission_stage_runs row
 *                     keyed 'stage:CHALLENGE' whose output carries the SAME
 *                     admission gate version; the refutation claim is admitted
 *                     through evaluateAndRecordAdmission (the REAL gate —
 *                     quote substring, ladder tier, recency window, floor).
 *   attribution     ← an admitted refutation stores claims.metadata_json.
 *                     attribution { kill_question_id, originating_candidate_id }
 *                     plus a claim_evidence_bindings row (provenance_group
 *                     'kill:<question id>'); resolveFulcrumAttributions is the
 *                     brief-side query that resolves the chain.
 *
 * Run (per AC):
 *   PLATFORM_IT=1 pnpm vitest run --project integration \
 *     packages/platform/tests/integration/fulcrum-cadence-challenge.test.ts -t 'AC-1'
 */

import { execFile } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { promisify } from 'node:util';
import { beforeAll, describe, expect, it } from 'vitest';
import { createSql, type Sql } from '../../src/db/client.ts';
import { requirePlatformIt } from './helpers/require-platform-it.ts';

requirePlatformIt('FUL-PLAT-014 fulcrum-cadence-challenge');

const PLATFORM_IT = process.env.PLATFORM_IT === '1';
const DB_URL = process.env.DATABASE_URL?.trim() || 'postgres://127.0.0.1:5432/holocron_nonprod';
const TIMEOUT = 180_000;

// Fail fast with the remediation instead of a confusing "relation does not exist":
// this suite (like every Fulcrum IT suite) must run against holocron_nonprod.
if (!DB_URL.includes('/holocron_nonprod')) {
  throw new Error(
    'FUL-PLAT-014 requires the holocron_nonprod database — set DATABASE_URL=postgres://127.0.0.1:5432/holocron_nonprod'
  );
}

const HERE = import.meta.dirname;
const ROOT = resolve(HERE, '../../../..');
const EVIDENCE_DIR = resolve(ROOT, '.tmp/FUL-PLAT-014');
const CADENCE_TS = resolve(HERE, '../../src/fulcrum/cadence.ts');
const GATE_ADMISSION_TS = resolve(HERE, '../../src/fulcrum/gate/admission.ts');
const HOLO_TS = resolve(HERE, '../../src/cli/holo.ts');
/** The locked flow's declared artifact (run_flow fingerprints this exact path). */
const FLOW_ARTIFACT_LOG = resolve(
  ROOT,
  '.spec/prds/fulcrum/tasks/sprint-02-wake-to-a-resilient-evidence-brief/e2e-evidence/FLOW-FULCRUM-SELECTION-CYCLE.log'
);

const DAY_MS = 86_400_000;
const GRADE_FLOOR = 0.5;
const RECENCY_WINDOW_DAYS = 365;

/** Fixed refuting quote — the gate must verify it verbatim inside the artifact. */
const REFUTING_QUOTE = 'Follow-up filings show the projected margin expansion did not materialize.';

const state = {
  /** Cadence module absent at RED — drives clean assertion failures, not errors. */
  missingModules: [] as string[],
};

beforeAll(() => {
  if (!PLATFORM_IT) {
    throw new Error('FUL-PLAT-014 requires PLATFORM_IT=1 (no mocks / no skip)');
  }
  if (!existsSync(CADENCE_TS)) state.missingModules.push('src/fulcrum/cadence.ts');
});

function requireCadenceTree(): void {
  expect(
    state.missingModules,
    'FUL-PLAT-014 cadence module tree must exist before AC assertions'
  ).toEqual([]);
}

async function loadCadence() {
  requireCadenceTree();
  return import(CADENCE_TS);
}

/** The admission gate version constant must exist on the REAL gate module. */
async function loadGateAdmission(): Promise<{ ADMISSION_GATE_VERSION: string }> {
  const gate = (await import(GATE_ADMISSION_TS)) as { ADMISSION_GATE_VERSION?: string };
  expect(
    gate.ADMISSION_GATE_VERSION,
    'gate/admission.ts must export ADMISSION_GATE_VERSION (the version recorded on every challenge attempt)'
  ).toBeTruthy();
  return gate as { ADMISSION_GATE_VERSION: string };
}

function writeArtifact(name: string, body: unknown): string {
  mkdirSync(EVIDENCE_DIR, { recursive: true });
  const path = resolve(EVIDENCE_DIR, name);
  const text = typeof body === 'string' ? body : `${JSON.stringify(body, null, 2)}\n`;
  writeFileSync(path, text);
  return path;
}

/** Run a real holo CLI subprocess (the operator command surface). */
async function runHolo(args: string[]): Promise<{ code: number; stdout: string; stderr: string }> {
  try {
    const r = await promisify(execFile)('bun', [HOLO_TS, ...args], {
      env: { ...process.env, DATABASE_URL: DB_URL },
      cwd: ROOT,
      maxBuffer: 64 * 1024 * 1024,
    });
    return { code: 0, stdout: r.stdout, stderr: r.stderr };
  } catch (e) {
    const err = e as { code?: unknown; stdout?: string; stderr?: string };
    return {
      code: typeof err.code === 'number' ? err.code : 1,
      stdout: err.stdout ?? '',
      stderr: err.stderr ?? '',
    };
  }
}

/* ---------------------------------------------------------------------------
 * Fixture: cadence_history — real Postgres rows through the platform schema.
 * ------------------------------------------------------------------------- */

type SeededCadenceHistory = {
  missionId: string;
  candidateId: string;
  killQuestionId: string;
  sourceId: string;
};

async function seedCadenceHistory(
  db: Sql,
  label: string,
  opts: { artifactAgeDays: number }
): Promise<SeededCadenceHistory> {
  const missionId = `ful-cadence-${label}-${process.pid}-${randomUUID()}`;
  const killQuestionId = `kq-${randomUUID().slice(0, 12)}`;

  // Fitness contract: the cycle resolves its admission policy from the ACTIVE
  // weight version (real contract, never hardcoded thresholds).
  const wv = await db<{ id: string }[]>`
    INSERT INTO weight_versions (mission_id, version, disconfirmation_multiplier)
    VALUES (${missionId}, 1, 2)
    RETURNING id::text AS id
  `;
  const weightVersionId = wv[0]?.id;
  if (!weightVersionId) throw new Error('cadence fixture: weight_versions insert returned no id');
  await db`
    INSERT INTO weight_components (weight_version_id, component, kind, weight, grade_floor, recency_window_days, half_life_days)
    VALUES (${weightVersionId}, 'demand', 'evidence', 0.6, ${GRADE_FLOOR}, ${RECENCY_WINDOW_DAYS}, 180)
  `;

  // Grading ladder: sec.gov is classified primary (tier_value 1.0).
  const dtv = await db<{ id: string }[]>`
    INSERT INTO domain_tier_versions (mission_id, version)
    VALUES (${missionId}, 1)
    RETURNING id::text AS id
  `;
  const ladderVersionId = dtv[0]?.id;
  if (!ladderVersionId)
    throw new Error('cadence fixture: domain_tier_versions insert returned no id');
  await db`
    INSERT INTO domain_tiers (domain_tier_version_id, registrable_domain, tier, tier_value)
    VALUES (${ladderVersionId}, 'sec.gov', 'primary', 1.0)
  `;

  // The work item, carrying the queued kill-question (no answered_at yet).
  const cand = await db<{ id: string }[]>`
    INSERT INTO candidates (mission_id, stage, title, question, metadata_json)
    VALUES (
      ${missionId},
      'contender',
      ${`cadence fixture candidate (${label})`},
      'Does the evidence base survive a refutation attempt?',
      ${db.json({
        challenge_questions: [
          {
            id: killQuestionId,
            question: 'What documented outcome would disconfirm the margin-expansion claim?',
            queued_at: new Date(Date.now() - DAY_MS).toISOString(),
          },
        ],
      })}
    )
    RETURNING id::text AS id
  `;
  const candidateId = cand[0]?.id;
  if (!candidateId) throw new Error('cadence fixture: candidates insert returned no id');

  // Later corpus evidence: the refuting fetch artifact for the kill-question.
  const normalizedText =
    `FULCRUM-IT cadence fetch artifact ${missionId} — follow-up filing extract. ` +
    `Prior coverage projected margin expansion. ${REFUTING_QUOTE} The filing closes the question.`;
  const contentHash = createHash('sha256').update(normalizedText).digest('hex');
  const src = await db<{ id: string }[]>`
    INSERT INTO sources (source_kind, title, url, normalized_text, retrieved_at, source_domain, provenance_group, self_sourced, content_hash, metadata_json)
    VALUES (
      'web',
      ${`refutation artifact (${label})`},
      ${`https://sec.gov/example/${randomUUID().slice(0, 8)}`},
      ${normalizedText},
      now() - ${`${opts.artifactAgeDays * 86_400} seconds`}::interval,
      'sec.gov',
      'web',
      false,
      ${contentHash},
      ${db.json({ fulcrum_kill_question_id: killQuestionId, refuting_quote: REFUTING_QUOTE })}
    )
    RETURNING id::text AS id
  `;
  const sourceId = src[0]?.id;
  if (!sourceId) throw new Error('cadence fixture: sources insert returned no id');

  // Stored cadence state: 2 completed cadence turns (discovery, deepening),
  // persisted as real mission_events rows on a real mission_runs row.
  const runRows = await db<{ id: string }[]>`
    INSERT INTO mission_runs (
      template_key, template_version, idempotency_key, owner_scope, goal, args_json,
      status, attempt_count, trace_id, definition_hash, compiler_version,
      registry_snapshot_hash, output_schema_ref, output_schema_version, executor_ref,
      schema_ref, schema_version, compiled_plan_json, budget_policy_json,
      no_cloud_fallback, fleet_manifest_version, fleet_manifest_path, fleet_manifest_hash,
      fleet_manifest_json, role_resolution_json, model_revisions_json, started_at, completed_at
    )
    VALUES (
      'fulcrum-cycle', '1', ${randomUUID()}, 'runtime', ${`fulcrum-cycle:${missionId}`},
      ${db.json({ mission_id: missionId, trigger: 'fixture:cadence-history' })},
      'completed', 0, ${`fixture:${randomUUID()}`}, 'fixture', 'fixture', 'fixture',
      'fulcrum.cadence@1', 1, 'builtin.fulcrum-cadence@1', 'fulcrum.cadence@1', 1,
      ${db.json({})}, ${db.json({})}, true, 'none', '', 'fixture', ${db.json({})},
      ${db.json({})}, ${db.json({})}, now(), now()
    )
    RETURNING id::text AS id
  `;
  const historyRunId = runRows[0]?.id;
  if (!historyRunId) throw new Error('cadence fixture: mission_runs insert returned no id');

  const turns: Array<{ turn: number; mode: string; lastMode: string | null }> = [
    { turn: 1, mode: 'discovery', lastMode: null },
    { turn: 2, mode: 'deepening', lastMode: 'discovery' },
  ];
  for (const [index, turn] of turns.entries()) {
    await db`
      INSERT INTO mission_events (run_id, event_index, event_type, stage_index, checkpoint_key, payload_json)
      VALUES (
        ${historyRunId}::uuid,
        ${index},
        'cadence',
        0,
        'fulcrum-cycle',
        ${db.json({
          schema: 'fulcrum.cadence@1',
          mission_id: missionId,
          turn: turn.turn,
          mode: turn.mode,
          stored_state_before: { last_mode: turn.lastMode, turn_count: turn.turn - 1 },
          cadence_state_after: { last_mode: turn.mode, turn_count: turn.turn },
        })}
      )
    `;
  }

  return { missionId, candidateId, killQuestionId, sourceId };
}

/** Latest stored cadence state (mission_events event_type 'cadence', newest first). */
async function fetchStoredCadenceEvents(
  db: Sql,
  missionId: string
): Promise<Array<{ id: string; payload: Record<string, unknown> }>> {
  const rows = await db<{ id: string; payload_json: unknown }[]>`
    SELECT id::text AS id, payload_json
    FROM mission_events
    WHERE event_type = 'cadence' AND payload_json->>'mission_id' = ${missionId}
    ORDER BY created_at DESC, id DESC
  `;
  return rows.map((row) => ({ id: row.id, payload: row.payload_json as Record<string, unknown> }));
}

async function fetchChallengeStageRows(
  db: Sql,
  runIds: string[]
): Promise<Array<{ run_id: string; stage_key: string; output: Record<string, unknown> }>> {
  if (runIds.length === 0) return [];
  const rows = await db<{ run_id: string; stage_key: string; output_json: unknown }[]>`
    SELECT run_id::text AS run_id, stage_key, output_json
    FROM mission_stage_runs
    WHERE run_id::text IN ${db(runIds)}
    ORDER BY committed_at ASC, stage_index ASC
  `;
  return rows.map((row) => ({
    run_id: row.run_id,
    stage_key: row.stage_key,
    output: (row.output_json ?? {}) as Record<string, unknown>,
  }));
}

async function countAdmittedClaimsForCandidate(db: Sql, candidateId: string): Promise<number> {
  const rows = await db<{ n: number }[]>`
    SELECT count(*)::int AS n FROM claims
    WHERE candidate_id = ${candidateId} AND status = 'admitted'
  `;
  return Number(rows[0]?.n ?? -1);
}

type CadenceCycleResult = {
  ok: true;
  runId: string;
  mode: string;
  turn: number;
  selection: { candidateId: string; selectionReason: string; runId: string };
  challenge: {
    gateVersion: string;
    attempts: unknown[];
    admittedCount: number;
    rejectedCount: number;
  };
};

async function runCycle(
  cadence: {
    runFulcrumCadenceCycle: (o?: {
      missionId: string;
      databaseUrl?: string;
    }) => Promise<CadenceCycleResult>;
  },
  missionId: string
): Promise<CadenceCycleResult> {
  return cadence.runFulcrumCadenceCycle({ missionId, databaseUrl: DB_URL });
}

/* ---------------------------------------------------------------------------
 * ACs
 * ------------------------------------------------------------------------- */

describe('FUL-PLAT-014: discovery/deepening cadence + repeated CHALLENGE + attribution (real Postgres)', () => {
  it('AC-1: the next cycle mode alternates from stored cadence state, appends exactly 1 cadence event, and replay preserves the mode', {
    timeout: TIMEOUT,
  }, async () => {
    requireCadenceTree();
    const cadence = await loadCadence();
    const db = createSql(DB_URL);

    try {
      const seeded = await seedCadenceHistory(db, 'ac1', { artifactAgeDays: 30 });

      // must_observe 1: the next mode is derived from the STORED cadence
      // (2 completed turns ending deepening → next is discovery).
      const preview = await cadence.previewNextCadenceMode(db, seeded.missionId);
      expect(preview).toBe('discovery');

      const result = await runCycle(cadence, seeded.missionId);
      expect(result.ok).toBe(true);
      expect(result.mode).toBe('discovery');
      expect(result.turn).toBe(3);
      expect(result.selection.candidateId).toBe(seeded.candidateId);

      // must_observe 2: exactly 1 cadence event is appended per cycle run.
      const eventsAfterRun1 = await fetchStoredCadenceEvents(db, seeded.missionId);
      expect(eventsAfterRun1).toHaveLength(3);
      const newest = eventsAfterRun1[0];
      expect(newest?.payload.mode).toBe('discovery');
      expect((newest?.payload.cadence_state_after as Record<string, unknown>)?.last_mode).toBe(
        'discovery'
      );
      const runEventRows = await db<{ n: number }[]>`
        SELECT count(*)::int AS n FROM mission_events
        WHERE run_id = ${result.runId}::uuid AND event_type = 'cadence'
      `;
      expect(Number(runEventRows[0]?.n)).toBe(1);

      // must_observe 3: replay preserves the same mode — recomputing the
      // decision from the persisted stored_state_before yields the appended mode.
      const storedBefore = newest?.payload.stored_state_before as {
        last_mode: string | null;
        turn_count: number;
      };
      expect(storedBefore?.last_mode).toBe('deepening');
      expect(cadence.nextCadenceMode(storedBefore?.last_mode ?? null)).toBe(result.mode);

      // Replay: the second cycle alternates deterministically (deepening).
      const preview2 = await cadence.previewNextCadenceMode(db, seeded.missionId);
      expect(preview2).toBe('deepening');
      const result2 = await runCycle(cadence, seeded.missionId);
      expect(result2.mode).toBe('deepening');
      expect(result2.turn).toBe(4);
      const eventsAfterRun2 = await fetchStoredCadenceEvents(db, seeded.missionId);
      expect(eventsAfterRun2).toHaveLength(4);
      expect(eventsAfterRun2[0]?.payload.mode).toBe('deepening');

      // Negative control: flip the stored cadence state → the next mode flips
      // deterministically, and NO candidate data changes.
      const candidatesBefore = await db<Record<string, unknown>[]>`
        SELECT id::text AS id, stage, niche_key, title, question, metadata_json, created_at, updated_at
        FROM candidates WHERE mission_id = ${seeded.missionId}
        ORDER BY id
      `;
      const latestEvent = eventsAfterRun2[0];
      await db`
        UPDATE mission_events
        SET payload_json = jsonb_set(payload_json, '{cadence_state_after,last_mode}', '"discovery"'::jsonb)
        WHERE id = ${latestEvent?.id}::uuid
      `;
      const flippedPreview = await cadence.previewNextCadenceMode(db, seeded.missionId);
      expect(flippedPreview).toBe('deepening');
      const candidatesAfter = await db<Record<string, unknown>[]>`
        SELECT id::text AS id, stage, niche_key, title, question, metadata_json, created_at, updated_at
        FROM candidates WHERE mission_id = ${seeded.missionId}
        ORDER BY id
      `;
      expect(candidatesAfter).toEqual(candidatesBefore);

      writeArtifact('AC-1-seeded-artifact.json', {
        missionId: seeded.missionId,
        previewBeforeRun: preview,
        run1: { runId: result.runId, mode: result.mode, turn: result.turn },
        persistedEventAfterRun1: newest?.payload,
        run2: { runId: result2.runId, mode: result2.mode, turn: result2.turn },
        replayCheck: {
          stored_before: storedBefore,
          recomputed: cadence.nextCadenceMode(storedBefore?.last_mode ?? null),
        },
        negativeControl: {
          flippedEventId: latestEvent?.id,
          flippedPreview,
          candidatesUnchanged: JSON.stringify(candidatesAfter) === JSON.stringify(candidatesBefore),
        },
      });
      writeArtifact('AC-1-last-mission-id.txt', seeded.missionId);
    } finally {
      await db.end({ timeout: 5 });
    }
  });

  it('AC-2: every repeated stage records stage:CHALLENGE with the same admission gate version, and a gate-failing refutation stays rejected (0 admitted) on replay', {
    timeout: TIMEOUT,
  }, async () => {
    requireCadenceTree();
    const cadence = await loadCadence();
    const gate = await loadGateAdmission();
    const db = createSql(DB_URL);

    try {
      // 900-day-old refuting artifact → outside the 365-day recency window →
      // the refutation must FAIL the gate and stay rejected on replay.
      const seeded = await seedCadenceHistory(db, 'ac2', { artifactAgeDays: 900 });

      const result1 = await runCycle(cadence, seeded.missionId);
      expect(result1.ok).toBe(true);
      const result2 = await runCycle(cadence, seeded.missionId);

      // must_observe 1: every repeated stage records `stage:CHALLENGE`.
      const stageRows = await fetchChallengeStageRows(db, [result1.runId, result2.runId]);
      expect(stageRows).toHaveLength(2);
      for (const row of stageRows) {
        expect(row.stage_key).toBe('stage:CHALLENGE');
      }

      // must_observe 2: the SAME admission gate version is recorded on both
      // challenge attempts (stage output + persisted claim metadata).
      const gateVersions = stageRows.map((row) => row.output.gate_version);
      expect(gateVersions).toEqual([gate.ADMISSION_GATE_VERSION, gate.ADMISSION_GATE_VERSION]);
      const claimRows = await db<{ metadata_json: unknown }[]>`
        SELECT metadata_json FROM claims WHERE candidate_id = ${seeded.candidateId}
      `;
      expect(claimRows).toHaveLength(1);
      const claimMeta = (claimRows[0]?.metadata_json ?? {}) as {
        kill_question_id?: string;
        admission?: { gateVersion?: string; reasons?: string[] };
      };
      expect(claimMeta.kill_question_id).toBe(seeded.killQuestionId);
      expect(claimMeta.admission?.gateVersion).toBe(gate.ADMISSION_GATE_VERSION);

      // must_observe 3: the rejected refutation creates 0 admitted claims —
      // on the first attempt AND on replay (negative control: it remains
      // rejected through the same gate).
      expect(await countAdmittedClaimsForCandidate(db, seeded.candidateId)).toBe(0);
      const stored = await db<{ status: string; passes_gate: boolean | null }[]>`
        SELECT status, passes_gate FROM claims WHERE candidate_id = ${seeded.candidateId}
      `;
      expect(stored[0]?.status).toBe('provisional');
      expect(stored[0]?.passes_gate).toBe(false);
      expect(claimMeta.admission?.reasons).toEqual(['evidence_out_of_window']);
      expect(result1.challenge.admittedCount).toBe(0);
      expect(result2.challenge.admittedCount).toBe(0);
      // The replay re-ran the SAME gate on the SAME claim (no duplicate rows).
      expect(claimRows).toHaveLength(1);

      writeArtifact('AC-2-seeded-artifact.json', {
        missionId: seeded.missionId,
        gateVersion: gate.ADMISSION_GATE_VERSION,
        runs: [
          {
            runId: result1.runId,
            mode: result1.mode,
            admittedCount: result1.challenge.admittedCount,
          },
          {
            runId: result2.runId,
            mode: result2.mode,
            admittedCount: result2.challenge.admittedCount,
          },
        ],
        stageRows,
        claim: {
          id: seeded.candidateId,
          kill_question_id: claimMeta.kill_question_id,
          status: stored[0]?.status,
          passes_gate: stored[0]?.passes_gate,
          admission: claimMeta.admission,
        },
        admittedClaimsForCandidate: 0,
      });
      writeArtifact('AC-2-last-mission-id.txt', seeded.missionId);
    } finally {
      await db.end({ timeout: 5 });
    }
  });

  it('AC-3: a later admitted refutation is attributed back to the queued kill-question and the originating candidate, and the brief query resolves the chain', {
    timeout: TIMEOUT,
  }, async () => {
    requireCadenceTree();
    const cadence = await loadCadence();
    const db = createSql(DB_URL);

    try {
      const seeded = await seedCadenceHistory(db, 'ac3', { artifactAgeDays: 30 });

      const result = await runCycle(cadence, seeded.missionId);
      expect(result.ok).toBe(true);
      expect(result.challenge.admittedCount).toBe(1);

      // The claim was admitted through the real gate.
      expect(await countAdmittedClaimsForCandidate(db, seeded.candidateId)).toBe(1);

      // must_observe 1: the admitted refutation stores exactly 1 originating
      // candidate id.
      const claimRows = await db<{ id: string; metadata_json: unknown }[]>`
        SELECT id::text AS id, metadata_json FROM claims
        WHERE candidate_id = ${seeded.candidateId} AND status = 'admitted'
      `;
      expect(claimRows).toHaveLength(1);
      const attribution = (claimRows[0]?.metadata_json as Record<string, unknown>)?.attribution as
        | { kill_question_id?: string; originating_candidate_id?: string }
        | undefined;
      expect(attribution?.originating_candidate_id).toBe(seeded.candidateId);

      // must_observe 2: the attribution stores the ORIGINAL kill_question_id.
      expect(attribution?.kill_question_id).toBe(seeded.killQuestionId);

      // The binding record carries the kill-question provenance too.
      const bindings = await db<{ provenance_group: string | null }[]>`
        SELECT provenance_group FROM claim_evidence_bindings
        WHERE claim_id = ${claimRows[0]?.id}
      `;
      expect(bindings.some((b) => b.provenance_group === `kill:${seeded.killQuestionId}`)).toBe(
        true
      );

      // The queued question is marked answered in the candidate row history.
      const cand = await db<{ metadata_json: unknown }[]>`
        SELECT metadata_json FROM candidates WHERE id = ${seeded.candidateId}::uuid
      `;
      const questions = ((cand[0]?.metadata_json as Record<string, unknown>)?.challenge_questions ??
        []) as Array<Record<string, unknown>>;
      const answered = questions.find((q) => q.id === seeded.killQuestionId);
      expect(answered?.answered_at).toBeTruthy();

      // must_observe 3: the brief query resolves the same 1 attribution chain.
      const chains = await cadence.resolveFulcrumAttributions(db, seeded.missionId);
      expect(chains).toHaveLength(1);
      expect(chains[0]?.claimId).toBe(claimRows[0]?.id);
      expect(chains[0]?.killQuestionId).toBe(seeded.killQuestionId);
      expect(chains[0]?.originatingCandidateId).toBe(seeded.candidateId);

      // Negative control: remove the queued question from the candidate
      // history → the later admission has NO valid attribution chain.
      const seeded2 = await seedCadenceHistory(db, 'ac3-neg', { artifactAgeDays: 30 });
      await db`
        UPDATE candidates
        SET metadata_json = jsonb_set(metadata_json, '{challenge_questions}', '[]'::jsonb)
        WHERE id = ${seeded2.candidateId}::uuid
      `;
      const result2 = await runCycle(cadence, seeded2.missionId);
      expect(result2.ok).toBe(true);
      expect(await countAdmittedClaimsForCandidate(db, seeded2.candidateId)).toBe(0);
      const chains2 = await cadence.resolveFulcrumAttributions(db, seeded2.missionId);
      expect(chains2).toHaveLength(0);

      writeArtifact('AC-3-seeded-artifact.json', {
        missionId: seeded.missionId,
        runId: result.runId,
        admittedClaim: {
          id: claimRows[0]?.id,
          attribution,
          bindings: bindings.map((b) => b.provenance_group),
        },
        answeredQuestion: answered,
        resolvedChains: chains,
        negativeControl: {
          missionId: seeded2.missionId,
          questionRemoved: true,
          admittedClaims: 0,
          resolvedChains: chains2,
        },
      });
      writeArtifact('AC-3-last-mission-id.txt', seeded.missionId);
    } finally {
      await db.end({ timeout: 5 });
    }
  });

  it('FLOW-FULCRUM-SELECTION-CYCLE: aged/boosted selection feeds both cadence modes and the kill-question attribution lands in persisted history', {
    timeout: TIMEOUT,
  }, async () => {
    requireCadenceTree();
    const cadence = await loadCadence();
    await loadGateAdmission();
    const db = createSql(DB_URL);

    try {
      const seeded = await seedCadenceHistory(db, 'flow', { artifactAgeDays: 30 });
      // Age the work item past the starvation floor and add a boosted rival:
      // the cycle's internal selection must pick the aged candidate.
      await db`
        UPDATE candidates
        SET created_at = now() - interval '20 days', updated_at = now() - interval '20 days'
        WHERE id = ${seeded.candidateId}::uuid
      `;
      await db`
        INSERT INTO candidates (mission_id, stage, title, question, metadata_json, created_at, updated_at)
        VALUES (${seeded.missionId}, 'contender', 'boosted fresh rival', 'irrelevant', NULL,
                now() - interval '1 hour', now() - interval '1 hour')
      `;
      await db`
        INSERT INTO touches (mission_id, touch_type, source, ref_id, created_at)
        VALUES (${seeded.missionId}, 'verdict', 'boost', ${seeded.candidateId}, now())
      `;

      // Due cycle 1 — aged/boosted selection + discovery mode + admission.
      // The selection leg runs through the real operator CLI surface first:
      // `holo fulcrum:select <mission-id> --json` (the same command a human
      // types), then the cadence cycle embeds the persisted selection history.
      const cli = await runHolo(['fulcrum:select', seeded.missionId, '--json']);
      expect(cli.code, `holo fulcrum:select exit\n${cli.stderr}`).toBe(0);
      const cliSelection = JSON.parse(cli.stdout) as {
        ok: boolean;
        selection?: { candidateId?: string; selectionReason?: string };
      };
      expect(cliSelection.ok).toBe(true);
      expect(cliSelection.selection?.candidateId).toBe(seeded.candidateId);
      expect(cliSelection.selection?.selectionReason).toBe('anti_starvation');

      const cycle1 = await runCycle(cadence, seeded.missionId);
      expect(cycle1.selection.candidateId).toBe(seeded.candidateId);
      expect(cycle1.selection.selectionReason).toBe('anti_starvation');
      expect(cycle1.mode).toBe('discovery');

      // Due cycle 2 — the second cadence mode.
      const cycle2 = await runCycle(cadence, seeded.missionId);
      expect(cycle2.mode).toBe('deepening');

      // Persisted history: both cadence modes + challenge stages + attribution.
      // (fetchStoredCadenceEvents returns newest-first.)
      const events = await fetchStoredCadenceEvents(db, seeded.missionId);
      expect(events.map((e) => e.payload.mode)).toEqual([
        'deepening',
        'discovery',
        'deepening',
        'discovery',
      ]);
      const stageRows = await fetchChallengeStageRows(db, [cycle1.runId, cycle2.runId]);
      expect(stageRows.map((r) => r.stage_key)).toEqual(['stage:CHALLENGE', 'stage:CHALLENGE']);
      const chains = await cadence.resolveFulcrumAttributions(db, seeded.missionId);
      expect(chains).toHaveLength(1);
      expect(chains[0]?.killQuestionId).toBe(seeded.killQuestionId);
      expect(chains[0]?.originatingCandidateId).toBe(seeded.candidateId);

      const flowEvidence = {
        missionId: seeded.missionId,
        cliSelection: {
          command: `holo fulcrum:select ${seeded.missionId} --json`,
          candidateId: cliSelection.selection?.candidateId,
          selectionReason: cliSelection.selection?.selectionReason,
        },
        cycle1: { runId: cycle1.runId, mode: cycle1.mode, selection: cycle1.selection },
        cycle2: { runId: cycle2.runId, mode: cycle2.mode },
        cadenceEventModes: events.map((e) => e.payload.mode),
        challengeStageKeys: stageRows.map((r) => r.stage_key),
        attributionChains: chains,
      };
      writeArtifact('FLOW-FULCRUM-SELECTION-CYCLE-artifact.json', flowEvidence);

      // The locked flow's declared artifact: a durable journey log on disk.
      mkdirSync(resolve(FLOW_ARTIFACT_LOG, '..'), { recursive: true });
      writeFileSync(
        FLOW_ARTIFACT_LOG,
        `FLOW-FULCRUM-SELECTION-CYCLE ${new Date().toISOString()}\n${JSON.stringify(flowEvidence, null, 2)}\n`
      );
    } finally {
      await db.end({ timeout: 5 });
    }
  });
});
