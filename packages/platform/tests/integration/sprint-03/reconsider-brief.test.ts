/**
 * FUL-INFRA-010 — FLOW-FULCRUM-RECONSIDER-BRIEF.
 *
 * The leader-comparison reconsider set (FUL-PLAT-019 `rescoreFulcrumMission`)
 * surfaces in the real daily brief's Reconsider section (FUL-PLAT-020,
 * `generateFulcrumBrief`) whenever a retired candidate's rescored score
 * strictly beats its niche leader — real Postgres, real rescore run, real
 * brief render, never a fabricated section.
 *
 * Run:
 *   PLATFORM_IT=1 pnpm vitest run --project integration \
 *     packages/platform/tests/integration/sprint-03/reconsider-brief.test.ts \
 *     -t "FLOW-FULCRUM-RECONSIDER-BRIEF"
 */
import { createHash, randomUUID } from 'node:crypto';
import {
  appendFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Sql } from '../../../src/db/client.ts';
import { evaluateAndRecordAdmission } from '../../../src/fulcrum/admission-writer.ts';
import { generateFulcrumBrief } from '../../../src/fulcrum/brief-renderer.ts';
import { compileFulcrumMissionContract } from '../../../src/fulcrum/contract-compile.ts';
import { rescoreFulcrumMission } from '../../../src/fulcrum/rescore.ts';
import {
  createFulcrumTestMissionId,
  createFulcrumTestSql,
} from '../helpers/fulcrum-test-mission.ts';
import { requirePlatformIt } from '../helpers/require-platform-it.ts';
import { DATABASE_URL, ensureRedTestEnvironment, REPO_ROOT } from '../mission-red.helpers.ts';

requirePlatformIt('FUL-INFRA-010 reconsider-brief');

const EVIDENCE_DIR = resolve(REPO_ROOT, '.tmp/FUL-INFRA-010/reconsider-brief');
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

// FIX-FUL-INFRA-010-1: the flow's own locked human-flows.json artifact — the
// gate-evidence playback checker requires this exact path to be created or
// changed BY this run (artifact_fresh), so every green pass appends a fresh,
// real run summary here.
const FLOW_ARTIFACT = resolve(
  REPO_ROOT,
  '.spec/prds/fulcrum/tasks/sprint-03-change-mission-policy-without-losing-score-history/e2e-evidence/FLOW-FULCRUM-RECONSIDER-BRIEF.log'
);

function appendFlowArtifact(summary: Record<string, unknown>): void {
  appendFileSync(
    FLOW_ARTIFACT,
    `\n@@LANE-RUN flow=FLOW-FULCRUM-RECONSIDER-BRIEF at=${new Date().toISOString()}@@\n${JSON.stringify(summary, null, 2)}\n`
  );
}

async function seedAdmittedCandidate(
  sql: Sql,
  missionId: string,
  input: { title: string; stage: string; domain: string }
): Promise<string> {
  const quote = `FUL-INFRA-010 reconsider-brief quote ${randomUUID()}`;
  const normalizedText = `Evidence: ${quote} — end of excerpt.`;
  const contentHash = createHash('sha256').update(normalizedText).digest('hex');

  const [source] = await sql<{ id: string }[]>`
    INSERT INTO sources (source_kind, normalized_text, retrieved_at, source_domain, content_hash)
    VALUES ('other', ${normalizedText}, now(), ${input.domain}, ${contentHash})
    RETURNING id::text AS id
  `;
  const sourceId = source?.id as string;

  const [candidate] = await sql<{ id: string }[]>`
    INSERT INTO candidates (mission_id, stage, title, question)
    VALUES (${missionId}, ${input.stage}, ${input.title}, 'Does this candidate beat the niche leader?')
    RETURNING id::text AS id
  `;
  const candidateId = candidate?.id as string;

  const [claim] = await sql<{ id: string }[]>`
    INSERT INTO claims (claim_text, candidate_id, source_id, component, polarity, quote_text, status)
    VALUES (
      ${`FUL-INFRA-010 reconsider-brief claim ${randomUUID()}`},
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

describe.sequential('FUL-INFRA-010 — FLOW-FULCRUM-RECONSIDER-BRIEF (real holocron_nonprod)', () => {
  let sql: Sql | undefined;
  const tempDirs: string[] = [];

  beforeAll(async () => {
    await ensureRedTestEnvironment();
    expect(DATABASE_URL).toContain('/holocron_nonprod');
    sql = createFulcrumTestSql(DATABASE_URL);
  }, 120_000);

  afterAll(async () => {
    if (sql) await sql.end({ timeout: 5 });
    for (const dir of tempDirs) {
      try {
        rmSync(dir, { recursive: true, force: true });
      } catch {
        // best effort cleanup
      }
    }
  });

  it('FLOW-FULCRUM-RECONSIDER-BRIEF: a retired candidate that now beats its leader surfaces in the real brief', async () => {
    if (!sql) throw new Error('integration sql handle missing');
    const missionId = createFulcrumTestMissionId('reconsider-brief');
    const raw = JSON.parse(readFileSync(FIXTURE_V1, 'utf8'));
    await compileFulcrumMissionContract({
      contract: { ...raw, missionId },
      databaseUrl: DATABASE_URL,
    });

    // GIVEN: an active leader bound to the lower-tier domain (sleepfoundation.org,
    // tierValue 0.6) and a RETIRED candidate — literally titled
    // sleep-window-cortisol-01 — bound to the higher-tier domain (ncbi.nlm.nih.gov,
    // tierValue 0.9), both admitted through the real gate.
    const leaderId = await seedAdmittedCandidate(sql, missionId, {
      title: 'FUL-INFRA-010 reconsider-brief leader',
      stage: 'contender',
      domain: 'sleepfoundation.org',
    });
    const retiredId = await seedAdmittedCandidate(sql, missionId, {
      title: 'sleep-window-cortisol-01',
      stage: 'retired',
      domain: 'ncbi.nlm.nih.gov',
    });

    // WHEN: the operator zero-inference rescores the mission — one run scores
    // BOTH candidates and compares leaders using the rows this run just wrote.
    const cycle = await rescoreFulcrumMission(missionId, { databaseUrl: DATABASE_URL });
    writeArtifact('rescore-cycle.json', cycle);
    expect(cycle.rescored).toBe(2);
    expect(cycle.reconsiderSet).toContain(retiredId);
    expect(cycle.reconsiderSet).not.toContain(leaderId);

    // THEN: the real daily brief renders a Reconsider section naming it.
    const briefsDir = mkdtempSync(resolve(tmpdir(), 'ful-infra-010-reconsider-brief-'));
    tempDirs.push(briefsDir);
    const brief = await generateFulcrumBrief({
      missionId,
      databaseUrl: DATABASE_URL,
      briefsDir,
      dossierRoot: REPO_ROOT,
    });
    writeArtifact('brief-markdown.md', brief.markdown);
    expect(brief.markdown).toContain('## Reconsider');
    expect(brief.markdown).toContain(`sleep-window-cortisol-01 (${retiredId})`);

    // NEGATIVE CONTROL: swap the tiers so the retired candidate stays BELOW its
    // leader — the reconsider set (and section) must not appear.
    const controlMissionId = createFulcrumTestMissionId('reconsider-brief-control');
    await compileFulcrumMissionContract({
      contract: { ...raw, missionId: controlMissionId },
      databaseUrl: DATABASE_URL,
    });
    const controlLeaderId = await seedAdmittedCandidate(sql, controlMissionId, {
      title: 'FUL-INFRA-010 reconsider-brief control leader',
      stage: 'contender',
      domain: 'ncbi.nlm.nih.gov',
    });
    const controlRetiredId = await seedAdmittedCandidate(sql, controlMissionId, {
      title: 'FUL-INFRA-010 reconsider-brief control retired',
      stage: 'retired',
      domain: 'sleepfoundation.org',
    });
    const controlCycle = await rescoreFulcrumMission(controlMissionId, {
      databaseUrl: DATABASE_URL,
    });
    writeArtifact('negative-control-rescore-cycle.json', controlCycle);
    expect(controlCycle.reconsiderSet).not.toContain(controlRetiredId);
    expect(controlCycle.reconsiderSet).not.toContain(controlLeaderId);

    const controlBriefsDir = mkdtempSync(
      resolve(tmpdir(), 'ful-infra-010-reconsider-brief-control-')
    );
    tempDirs.push(controlBriefsDir);
    const controlBrief = await generateFulcrumBrief({
      missionId: controlMissionId,
      databaseUrl: DATABASE_URL,
      briefsDir: controlBriefsDir,
      dossierRoot: REPO_ROOT,
    });
    writeArtifact('negative-control-brief-markdown.md', controlBrief.markdown);
    expect(controlBrief.markdown).not.toContain('## Reconsider');

    const mustObserve = {
      missionId,
      reconsiderSet: cycle.reconsiderSet,
      briefContainsReconsiderHeading: brief.markdown.includes('## Reconsider'),
      negativeControlReconsiderSet: controlCycle.reconsiderSet,
      negativeControlBriefContainsReconsiderHeading:
        controlBrief.markdown.includes('## Reconsider'),
    };
    writeArtifact('mustObserve.json', mustObserve);
    appendFlowArtifact(mustObserve);
  }, 120_000);
});
