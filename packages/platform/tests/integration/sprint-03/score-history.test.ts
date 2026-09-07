/**
 * FUL-INFRA-010 — FLOW-FULCRUM-SCORE-HISTORY-PRESERVED (AC-2, PRIMARY).
 *
 * Migration 0045 (`belief_scores.contract_version integer NOT NULL DEFAULT 1`,
 * FUL-PLAT-017) already landed on real holocron_nonprod Postgres. This lane
 * re-runs the canonical migration runner (the same code `./bin/holo db:migrate`
 * invokes), proves every belief_scores row — pre-existing and freshly
 * inserted — carries non-null version stamps with the DEFAULT backfilling
 * unstamped inserts to contract_version=1, and proves one full mission cycle
 * (apply → admit → rescore) still executes with 0 dropped candidates.
 *
 * Run:
 *   PLATFORM_IT=1 pnpm vitest run --project integration \
 *     packages/platform/tests/integration/sprint-03/score-history.test.ts \
 *     -t "FLOW-FULCRUM-SCORE-HISTORY-PRESERVED"
 */
import { createHash, randomUUID } from 'node:crypto';
import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Sql } from '../../../src/db/client.ts';
import { applyMigrations } from '../../../src/db/migrate.ts';
import { evaluateAndRecordAdmission } from '../../../src/fulcrum/admission-writer.ts';
import { compileFulcrumMissionContract } from '../../../src/fulcrum/contract-compile.ts';
import { rescoreFulcrumMission } from '../../../src/fulcrum/rescore.ts';
import {
  createFulcrumTestMissionId,
  createFulcrumTestSql,
} from '../helpers/fulcrum-test-mission.ts';
import { requirePlatformIt } from '../helpers/require-platform-it.ts';
import { DATABASE_URL, ensureRedTestEnvironment, REPO_ROOT } from '../mission-red.helpers.ts';

requirePlatformIt('FUL-INFRA-010 score-history-preserved');

const EVIDENCE_DIR = resolve(REPO_ROOT, '.tmp/FUL-INFRA-010/score-history');
const FIXTURE_V1 = resolve(
  REPO_ROOT,
  'packages/platform/tests/integration/sprint-03/fixtures/sleep-discipline/v1/contract.json'
);

function writeArtifact(name: string, body: unknown): string {
  mkdirSync(EVIDENCE_DIR, { recursive: true });
  const path = resolve(EVIDENCE_DIR, name);
  const text = typeof body === 'string' ? body : `${JSON.stringify(body, null, 2)}\n`;
  writeFileSync(path, text);
  return path;
}

// FIX-FUL-INFRA-010-1: this flow's declared human-flows.json artifact is
// MIGRATION-0045-SAFETY.log (the migration-safety evidence home) — the
// gate-evidence playback checker requires this exact path to be created or
// changed BY this run (artifact_fresh), so every green pass appends a fresh,
// real run summary here.
const FLOW_ARTIFACT = resolve(
  REPO_ROOT,
  '.spec/prds/fulcrum/tasks/sprint-03-change-mission-policy-without-losing-score-history/e2e-evidence/MIGRATION-0045-SAFETY.log'
);

function appendFlowArtifact(summary: Record<string, unknown>): void {
  appendFileSync(
    FLOW_ARTIFACT,
    `\n@@LANE-RUN flow=FLOW-FULCRUM-SCORE-HISTORY-PRESERVED at=${new Date().toISOString()}@@\n${JSON.stringify(summary, null, 2)}\n`
  );
}

async function seedAdmittedClaim(
  sql: Sql,
  missionId: string,
  label: string,
  domain: string
): Promise<string> {
  const quote = `FUL-INFRA-010 score-history quote ${label} ${randomUUID()}`;
  const normalizedText = `Evidence: ${quote} — end of excerpt.`;
  const contentHash = createHash('sha256').update(normalizedText).digest('hex');

  const [source] = await sql<{ id: string }[]>`
    INSERT INTO sources (source_kind, normalized_text, retrieved_at, source_domain, content_hash)
    VALUES ('other', ${normalizedText}, now(), ${domain}, ${contentHash})
    RETURNING id::text AS id
  `;
  const sourceId = source?.id as string;

  const [candidate] = await sql<{ id: string }[]>`
    INSERT INTO candidates (mission_id, stage, title, question)
    VALUES (${missionId}, 'raw', ${`FUL-INFRA-010 score-history candidate ${label}`}, 'Does the mission cycle still execute after migration 0045?')
    RETURNING id::text AS id
  `;
  const candidateId = candidate?.id as string;

  const [claim] = await sql<{ id: string }[]>`
    INSERT INTO claims (claim_text, candidate_id, source_id, component, polarity, quote_text, status)
    VALUES (
      ${`FUL-INFRA-010 score-history claim ${label} ${randomUUID()}`},
      ${candidateId}, ${sourceId}, 'demand', 'support', ${quote}, 'provisional'
    )
    RETURNING id::text AS id
  `;
  const claimId = claim?.id as string;

  const outcome = await evaluateAndRecordAdmission(sql, {
    claimId,
    policy: { gradeFloor: 0.3, recencyWindowDays: 365 },
    now: Date.now(),
  });
  if (outcome.decision.status !== 'admitted') {
    throw new Error(
      `seed precondition failed: expected admitted, got ${JSON.stringify(outcome.decision)}`
    );
  }
  return candidateId;
}

describe.sequential('FUL-INFRA-010 — FLOW-FULCRUM-SCORE-HISTORY-PRESERVED (real holocron_nonprod)', () => {
  let sql: Sql | undefined;

  beforeAll(async () => {
    await ensureRedTestEnvironment();
    expect(DATABASE_URL).toContain('/holocron_nonprod');
    sql = createFulcrumTestSql(DATABASE_URL);
  }, 120_000);

  afterAll(async () => {
    if (sql) await sql.end({ timeout: 5 });
  });

  it('FLOW-FULCRUM-SCORE-HISTORY-PRESERVED: migration 0045 stamps every row, backfills to 1, cycle still executes', async () => {
    if (!sql) throw new Error('integration sql handle missing');

    // GIVEN/WHEN: re-run the canonical migration runner (`./bin/holo db:migrate`'s
    // own code path) against the real database — must report 0 errors idempotently.
    const migration = await applyMigrations({ databaseUrl: DATABASE_URL });
    writeArtifact('migration-rerun.json', migration);
    expect(migration.errors).toEqual([]);
    expect(migration.ok).toBe(true);

    // THEN: the column exists, NOT NULL, DEFAULT 1 (the exact mechanism 0045 used
    // to backfill every pre-existing row at migration time).
    const [columnInfo] = await sql<
      { column_name: string; is_nullable: string; column_default: string | null }[]
    >`
        SELECT column_name, is_nullable, column_default
        FROM information_schema.columns
        WHERE table_name = 'belief_scores' AND column_name = 'contract_version'
      `;
    writeArtifact('column-info.json', columnInfo);
    expect(columnInfo?.is_nullable).toBe('NO');
    expect(columnInfo?.column_default).toContain('1');

    // THEN: every existing belief_scores row (pre-existing and historical) is
    // stamped non-null on all three version axes — a real full-table scan.
    const [nullStamps] = await sql<{ count: string }[]>`
        SELECT count(*)::text AS count FROM belief_scores
        WHERE weight_version IS NULL OR domain_tier_version IS NULL OR contract_version IS NULL
      `;
    expect(Number(nullStamps?.count)).toBe(0);

    // THEN: pre-migration semantics — an INSERT that never mentions
    // contract_version still lands as 1 (the exact backfill mechanism; migration
    // 0045 is a single `ADD COLUMN ... DEFAULT 1 NOT NULL`, so a historical row
    // and this fresh unstamped insert are stamped by the identical DB default).
    const backfillMissionId = createFulcrumTestMissionId('score-history-backfill');
    const [backfillCandidate] = await sql<{ id: string }[]>`
        INSERT INTO candidates (mission_id, stage, title)
        VALUES (${backfillMissionId}, 'raw', 'FUL-INFRA-010 score-history backfill candidate')
        RETURNING id::text AS id
      `;
    const backfillCandidateId = backfillCandidate?.id as string;
    const [unstamped] = await sql<{ contract_version: number }[]>`
        INSERT INTO belief_scores (candidate_id, weight_version, domain_tier_version, score)
        VALUES (${backfillCandidateId}, 1, 1, 0.5)
        RETURNING contract_version
      `;
    expect(Number(unstamped?.contract_version)).toBe(1);

    // NEGATIVE CONTROL: the identical stamp-query SHAPE against a table that
    // genuinely lacks contract_version fails with the real Postgres error —
    // proving the query mechanics have teeth (never a fabricated pass) without
    // touching the SHARED belief_scores schema.
    const probeTable = `ful_infra_010_score_history_probe_${randomUUID().replace(/-/g, '')}`;
    await sql.unsafe(
      `CREATE TEMP TABLE ${probeTable} (candidate_id text, weight_version integer, domain_tier_version integer)`
    );
    let negativeControlError = '';
    try {
      await sql.unsafe(`SELECT contract_version FROM ${probeTable}`);
    } catch (error) {
      negativeControlError = error instanceof Error ? error.message : String(error);
    }
    writeArtifact('negative-control-missing-column.json', { negativeControlError });
    expect(negativeControlError).toMatch(/column "?contract_version"? does not exist/i);

    // GIVEN/WHEN: apply a fresh mission, admit 2 claims for 2 candidates, rescore.
    const missionId = createFulcrumTestMissionId('score-history-cycle');
    const raw = JSON.parse(readFileSync(FIXTURE_V1, 'utf8'));
    const applyResult = await compileFulcrumMissionContract({
      contract: { ...raw, missionId },
      databaseUrl: DATABASE_URL,
    });
    expect(applyResult.contractVersion).toBe(1);

    const candidateA = await seedAdmittedClaim(sql, missionId, 'a', 'ncbi.nlm.nih.gov');
    const candidateB = await seedAdmittedClaim(sql, missionId, 'b', 'sleepfoundation.org');

    const cycle = await rescoreFulcrumMission(missionId, { databaseUrl: DATABASE_URL });
    writeArtifact('mission-cycle-after-migration.json', cycle);

    // THEN: the cycle executes with 0 dropped rows — both admitted candidates scored.
    expect(cycle.rescored).toBe(2);
    const scoredIds = cycle.candidates.map((c) => c.candidateId).sort();
    expect(scoredIds).toEqual([candidateA, candidateB].sort());

    const [postCycleStamps] = await sql<{ count: string }[]>`
        SELECT count(*)::text AS count FROM belief_scores
        WHERE candidate_id IN (${candidateA}, ${candidateB})
          AND weight_version IS NOT NULL AND domain_tier_version IS NOT NULL AND contract_version IS NOT NULL
      `;
    expect(Number(postCycleStamps?.count)).toBe(2);

    const mustObserve = {
      migrationErrors: migration.errors,
      columnInfo,
      preExistingNullStamps: Number(nullStamps?.count),
      backfilledDefaultContractVersion: Number(unstamped?.contract_version),
      negativeControlError,
      cycleRescored: cycle.rescored,
    };
    writeArtifact('mustObserve.json', mustObserve);
    appendFlowArtifact(mustObserve);
  }, 120_000);
});
