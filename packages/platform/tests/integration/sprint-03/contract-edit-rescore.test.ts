/**
 * FUL-INFRA-010 — FLOW-FULCRUM-CONTRACT-EDIT-RESCORE (AC-4).
 *
 * Drives the committed sleep-discipline v1 → v2 → v3 fixture triple through
 * the real `fulcrum:mission-apply` CLI (real Postgres), re-assays after v2
 * (plos.org newly classified) and zero-inference rescores after v3 (weight
 * edit), proving the count and version-advance literals arise from real
 * re-assay/rescore runs — never fabricated.
 *
 * Run:
 *   PLATFORM_IT=1 pnpm vitest run --project integration \
 *     packages/platform/tests/integration/sprint-03/contract-edit-rescore.test.ts \
 *     -t "FLOW-FULCRUM-CONTRACT-EDIT-RESCORE"
 */
import { execFile } from 'node:child_process';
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
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Sql } from '../../../src/db/client.ts';
import { evaluateAndRecordAdmission } from '../../../src/fulcrum/admission-writer.ts';
import {
  createFulcrumTestMissionId,
  createFulcrumTestSql,
} from '../helpers/fulcrum-test-mission.ts';
import { requirePlatformIt } from '../helpers/require-platform-it.ts';
import { DATABASE_URL, ensureRedTestEnvironment, REPO_ROOT } from '../mission-red.helpers.ts';

requirePlatformIt('FUL-INFRA-010 contract-edit-rescore');

const HOLO_TS = resolve(REPO_ROOT, 'packages/platform/src/cli/holo.ts');
const FIXTURES_ROOT = resolve(
  REPO_ROOT,
  'packages/platform/tests/integration/sprint-03/fixtures/sleep-discipline'
);
const EVIDENCE_DIR = resolve(REPO_ROOT, '.tmp/FUL-INFRA-010/contract-edit-rescore');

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
  '.spec/prds/fulcrum/tasks/sprint-03-change-mission-policy-without-losing-score-history/e2e-evidence/FLOW-FULCRUM-CONTRACT-EDIT-RESCORE.log'
);

function appendFlowArtifact(summary: Record<string, unknown>): void {
  appendFileSync(
    FLOW_ARTIFACT,
    `\n@@LANE-RUN flow=FLOW-FULCRUM-CONTRACT-EDIT-RESCORE at=${new Date().toISOString()}@@\n${JSON.stringify(summary, null, 2)}\n`
  );
}

async function runHolo(args: string[]): Promise<{ code: number; stdout: string; stderr: string }> {
  try {
    const r = await promisify(execFile)('bun', [HOLO_TS, ...args], {
      env: { ...process.env, DATABASE_URL },
      cwd: REPO_ROOT,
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

/** Copy a committed fixture version to a per-run temp folder scoped to `missionId`. */
function materializeScopedFixture(version: 'v1' | 'v2' | 'v3', missionId: string): string {
  const dir = mkdtempSync(join(tmpdir(), `ful-infra-010-contract-edit-${version}-`));
  const raw = JSON.parse(
    readFileSync(join(FIXTURES_ROOT, version, 'contract.json'), 'utf8')
  ) as Record<string, unknown>;
  raw.missionId = missionId;
  writeFileSync(join(dir, 'contract.json'), JSON.stringify(raw, null, 2));
  return dir;
}

async function seedUnclassifiedPlosOrgClaim(
  sql: Sql,
  missionId: string
): Promise<{ candidateId: string; claimId: string }> {
  const quote = `FUL-INFRA-010 contract-edit-rescore quote ${randomUUID()}`;
  const normalizedText = `Evidence for sleep discipline: ${quote} — end of excerpt.`;
  const contentHash = createHash('sha256').update(normalizedText).digest('hex');

  const [source] = await sql<{ id: string }[]>`
    INSERT INTO sources (source_kind, normalized_text, retrieved_at, source_domain, content_hash)
    VALUES ('other', ${normalizedText}, now(), 'plos.org', ${contentHash})
    RETURNING id::text AS id
  `;
  const sourceId = source?.id;
  if (!sourceId) throw new Error('sources insert returned no id');

  const [candidate] = await sql<{ id: string }[]>`
    INSERT INTO candidates (mission_id, stage, title, question)
    VALUES (${missionId}, 'raw', 'FUL-INFRA-010 contract-edit-rescore candidate', 'Does the v2 plos.org tier reassay this claim?')
    RETURNING id::text AS id
  `;
  const candidateId = candidate?.id;
  if (!candidateId) throw new Error('candidates insert returned no id');

  const [claim] = await sql<{ id: string }[]>`
    INSERT INTO claims (claim_text, candidate_id, source_id, component, polarity, quote_text, status)
    VALUES (
      ${`FUL-INFRA-010 contract-edit-rescore claim ${randomUUID()}`},
      ${candidateId},
      ${sourceId},
      'demand',
      'support',
      ${quote},
      'provisional'
    )
    RETURNING id::text AS id
  `;
  const claimId = claim?.id;
  if (!claimId) throw new Error('claims insert returned no id');

  return { candidateId, claimId };
}

async function inferenceTelemetryCountSince(sql: Sql, since: Date): Promise<number> {
  const [row] = await sql<{ count: string }[]>`
    SELECT count(*)::text AS count FROM inference_telemetry WHERE created_at >= ${since}
  `;
  return Number(row?.count ?? -1);
}

describe.sequential('FUL-INFRA-010 — FLOW-FULCRUM-CONTRACT-EDIT-RESCORE (real holocron_nonprod)', () => {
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

  it('FLOW-FULCRUM-CONTRACT-EDIT-RESCORE: v1→v2→v3 apply, reassay after v2, zero-inference rescore after v3', async () => {
    if (!sql) throw new Error('integration sql handle missing');
    const missionId = createFulcrumTestMissionId('contract-edit-rescore');

    // WHEN: apply v1 (two domains, plos.org omitted).
    const v1Dir = materializeScopedFixture('v1', missionId);
    tempDirs.push(v1Dir);
    const v1 = await runHolo(['fulcrum:mission-apply', v1Dir]);
    writeArtifact('apply-v1.json', v1);
    expect(v1.code, v1.stderr).toBe(0);
    expect(v1.stdout.trim()).toBe(
      `mission=${missionId} contract_version=1 weight_version=1 domain_tier_version=1`
    );

    // NEGATIVE CONTROL: re-assay against the v1 ladder (nothing seeded yet,
    // plos.org still unclassified) examines 0 claims — never a fabricated count.
    const reassayAtV1 = await runHolo(['fulcrum:reassay', missionId]);
    writeArtifact('reassay-at-v1-negative-control.json', reassayAtV1);
    expect(reassayAtV1.code, reassayAtV1.stderr).toBe(0);
    expect(reassayAtV1.stdout.trim()).toBe('reassayed=0 admitted=0');

    // GIVEN: a claim bound to a plos.org source, run through the real admission
    // gate against the v1 ladder — genuinely stuck provisional/domain_unclassified.
    const { candidateId } = await seedUnclassifiedPlosOrgClaim(sql, missionId);
    const preV1Decision = await evaluateAndRecordAdmission(sql, {
      claimId: (
        await sql<
          { id: string }[]
        >`SELECT id::text AS id FROM claims WHERE candidate_id = ${candidateId}`
      )[0]?.id as string,
      policy: { gradeFloor: 0.3, recencyWindowDays: 365 },
      now: Date.now(),
    });
    expect(preV1Decision.decision.status).toBe('provisional');
    expect(preV1Decision.decision.reasons).toContain('domain_unclassified');

    // WHEN: apply v2 (v1 + exactly one plos.org tier row) — weight unchanged.
    const v2Dir = materializeScopedFixture('v2', missionId);
    tempDirs.push(v2Dir);
    const v2 = await runHolo(['fulcrum:mission-apply', v2Dir]);
    writeArtifact('apply-v2.json', v2);
    expect(v2.code, v2.stderr).toBe(0);
    expect(v2.stdout.trim()).toBe(
      `mission=${missionId} contract_version=2 weight_version=1 domain_tier_version=2`
    );

    // NEGATIVE CONTROL: re-applying v2 identically must not advance domain_tier_version past 2.
    const v2Again = await runHolo(['fulcrum:mission-apply', v2Dir]);
    writeArtifact('apply-v2-reapply-negative-control.json', v2Again);
    expect(v2Again.code, v2Again.stderr).toBe(0);
    expect(v2Again.stdout.trim()).toBe(
      `mission=${missionId} contract_version=2 weight_version=1 domain_tier_version=2`
    );

    // WHEN: the operator re-assays now that plos.org is classified.
    const reassay = await runHolo(['fulcrum:reassay', missionId]);
    writeArtifact('reassay-after-v2.json', reassay);
    expect(reassay.code, reassay.stderr).toBe(0);
    expect(reassay.stdout.trim()).toBe('reassayed=1 admitted=1');

    const [claimAfterReassay] = await sql<{ status: string }[]>`
        SELECT status FROM claims WHERE candidate_id = ${candidateId}
      `;
    expect(claimAfterReassay?.status).toBe('admitted');

    // WHEN: apply v3 (v2 + exactly one evidence-component weight change).
    const v3Dir = materializeScopedFixture('v3', missionId);
    tempDirs.push(v3Dir);
    const v3 = await runHolo(['fulcrum:mission-apply', v3Dir]);
    writeArtifact('apply-v3.json', v3);
    expect(v3.code, v3.stderr).toBe(0);
    expect(v3.stdout.trim()).toBe(
      `mission=${missionId} contract_version=3 weight_version=2 domain_tier_version=2`
    );

    // WHEN: the operator zero-inference rescores under the new weight.
    const beforeRescore = new Date();
    const telemetryBefore = await inferenceTelemetryCountSince(sql, beforeRescore);
    const rescore = await runHolo(['fulcrum:rescore', missionId]);
    writeArtifact('rescore-after-v3.json', rescore);
    expect(rescore.code, rescore.stderr).toBe(0);
    expect(rescore.stdout.trim()).toBe('rescored=1 inference_calls=0');

    // THEN: the real fleet-call counter seam proves 0 model calls during rescore.
    const telemetryAfter = await inferenceTelemetryCountSince(sql, beforeRescore);
    expect(telemetryAfter - telemetryBefore).toBe(0);
    expect(telemetryBefore).toBe(0);

    // THEN: belief_scores is stamped with the CURRENT (v3) ladder.
    const [latestScore] = await sql<
      { weight_version: number; domain_tier_version: number; contract_version: number }[]
    >`
        SELECT weight_version, domain_tier_version, contract_version
        FROM belief_scores WHERE candidate_id = ${candidateId}
        ORDER BY created_at DESC LIMIT 1
      `;
    expect(Number(latestScore?.weight_version)).toBe(2);
    expect(Number(latestScore?.domain_tier_version)).toBe(2);
    expect(Number(latestScore?.contract_version)).toBe(3);

    const mustObserve = {
      missionId,
      applies: [v1.stdout.trim(), v2.stdout.trim(), v3.stdout.trim()],
      reassayNegativeControl: reassayAtV1.stdout.trim(),
      reassayAfterV2: reassay.stdout.trim(),
      rescoreAfterV3: rescore.stdout.trim(),
      fleetCallDeltaDuringRescore: telemetryAfter - telemetryBefore,
      latestBeliefScore: latestScore,
    };
    writeArtifact('mustObserve.json', mustObserve);
    appendFlowArtifact(mustObserve);
  }, 180_000);
});
