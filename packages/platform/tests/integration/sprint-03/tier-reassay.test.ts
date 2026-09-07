/**
 * FUL-INFRA-010 — FLOW-FULCRUM-TIER-ADD-REASSAY (AC-3).
 *
 * Drives the single-domain `fulcrum:tier-add` operator path (FUL-PLAT-018)
 * against a claim genuinely stuck `provisional`/`domain_unclassified` (real
 * admission gate, real Postgres), then `fulcrum:reassay` to flip it —
 * proving the six-lane red-first substrate with bound `-t` selectors and
 * lock-format evidence (AC-3).
 *
 * Run:
 *   PLATFORM_IT=1 pnpm vitest run --project integration \
 *     packages/platform/tests/integration/sprint-03/tier-reassay.test.ts \
 *     -t "FLOW-FULCRUM-TIER-ADD-REASSAY"
 */
import { execFile } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { appendFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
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

requirePlatformIt('FUL-INFRA-010 tier-add-reassay');

const HOLO_TS = resolve(REPO_ROOT, 'packages/platform/src/cli/holo.ts');
const EVIDENCE_DIR = resolve(REPO_ROOT, '.tmp/FUL-INFRA-010/tier-add-reassay');
const MISSION_APPLY_TEST = resolve(
  REPO_ROOT,
  'packages/platform/tests/integration/sprint-03/mission-contract.test.ts'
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
  '.spec/prds/fulcrum/tasks/sprint-03-change-mission-policy-without-losing-score-history/e2e-evidence/FLOW-FULCRUM-TIER-ADD-REASSAY.log'
);

function appendFlowArtifact(summary: Record<string, unknown>): void {
  appendFileSync(
    FLOW_ARTIFACT,
    `\n@@LANE-RUN flow=FLOW-FULCRUM-TIER-ADD-REASSAY at=${new Date().toISOString()}@@\n${JSON.stringify(summary, null, 2)}\n`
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

async function runVitest(
  args: string[]
): Promise<{ code: number; stdout: string; stderr: string }> {
  try {
    const r = await promisify(execFile)(
      'pnpm',
      ['vitest', 'run', '--project', 'integration', ...args],
      {
        env: { ...process.env },
        cwd: REPO_ROOT,
        maxBuffer: 64 * 1024 * 1024,
      }
    );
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

async function seedUnclassifiedProvisionalClaim(
  sql: Sql,
  missionId: string
): Promise<{ candidateId: string; claimId: string }> {
  const quote = `FUL-INFRA-010 tier-reassay quote ${randomUUID()}`;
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
    VALUES (${missionId}, 'raw', 'FUL-INFRA-010 tier-reassay candidate', 'Does plos.org evidence reassay after tier-add?')
    RETURNING id::text AS id
  `;
  const candidateId = candidate?.id;
  if (!candidateId) throw new Error('candidates insert returned no id');

  const [claim] = await sql<{ id: string }[]>`
    INSERT INTO claims (claim_text, candidate_id, source_id, component, polarity, quote_text, status)
    VALUES (
      ${`FUL-INFRA-010 tier-reassay claim ${randomUUID()}`},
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

  // Real admission-gate run against the v1 ladder (plos.org NOT yet classified) —
  // deterministically lands the claim on provisional/domain_unclassified.
  const outcome = await evaluateAndRecordAdmission(sql, {
    claimId,
    policy: { gradeFloor: 0.3, recencyWindowDays: 365 },
    now: Date.now(),
  });
  if (
    outcome.decision.status !== 'provisional' ||
    !outcome.decision.reasons.includes('domain_unclassified')
  ) {
    throw new Error(
      `seed precondition failed: expected provisional/domain_unclassified, got ${JSON.stringify(outcome.decision)}`
    );
  }
  return { candidateId, claimId };
}

describe.sequential('FUL-INFRA-010 — FLOW-FULCRUM-TIER-ADD-REASSAY (real holocron_nonprod)', () => {
  let sql: Sql | undefined;

  beforeAll(async () => {
    await ensureRedTestEnvironment();
    expect(DATABASE_URL).toContain('/holocron_nonprod');
    sql = createFulcrumTestSql(DATABASE_URL);
  }, 120_000);

  afterAll(async () => {
    if (sql) await sql.end({ timeout: 5 });
  });

  it('FLOW-FULCRUM-TIER-ADD-REASSAY: tier-add classifies plos.org, reassay admits the stuck claim', async () => {
    if (!sql) throw new Error('integration sql handle missing');
    const missionId = createFulcrumTestMissionId('tier-add-reassay');

    // GIVEN: v1 mission ladder (two domains, plos.org omitted) applied under this
    // run's isolated missionId — the committed fixture content, scoped by
    // overriding missionId (FUL-FIX-003 isolation: never the shared literal id).
    const { compileFulcrumMissionContract } = await import(
      '../../../src/fulcrum/contract-compile.ts'
    );
    const { readFileSync: readFile } = await import('node:fs');
    const raw = JSON.parse(
      readFile(
        resolve(
          REPO_ROOT,
          'packages/platform/tests/integration/sprint-03/fixtures/sleep-discipline/v1/contract.json'
        ),
        'utf8'
      )
    );
    const v1 = await compileFulcrumMissionContract({
      contract: { ...raw, missionId },
      databaseUrl: DATABASE_URL,
    });
    expect(v1.contractVersion).toBe(1);
    expect(v1.domainTierVersion).toBe(1);

    // GIVEN: a claim bound to a plos.org source, already run through the real
    // admission gate — genuinely stuck provisional/domain_unclassified.
    const { candidateId } = await seedUnclassifiedProvisionalClaim(sql, missionId);

    // WHEN: the operator drives the single-domain tier-add operator path.
    const tierAdd = await runHolo(['fulcrum:tier-add', missionId, 'plos.org', 'academic', '0.8']);
    writeArtifact('tier-add.json', tierAdd);
    expect(tierAdd.code, tierAdd.stderr).toBe(0);
    expect(tierAdd.stdout.trim()).toBe('domain_tier_version=2 domain=plos.org tier=academic');

    // THEN: a new domain_tier_versions row is appended.
    const [tierVersionRow] = await sql<{ count: string }[]>`
        SELECT count(*)::text AS count FROM domain_tier_versions WHERE mission_id = ${missionId}
      `;
    expect(Number(tierVersionRow?.count)).toBe(2);

    // WHEN: the operator re-runs the real admission gate via fulcrum:reassay.
    const reassay = await runHolo(['fulcrum:reassay', missionId]);
    writeArtifact('reassay.json', reassay);
    expect(reassay.code, reassay.stderr).toBe(0);
    expect(reassay.stdout.trim()).toBe('reassayed=1 admitted=1');

    // THEN: exactly one belief_scores row appended, stamped with the CURRENT ladder.
    const scoreRows = await sql<
      { weight_version: number; domain_tier_version: number; contract_version: number }[]
    >`
        SELECT weight_version, domain_tier_version, contract_version
        FROM belief_scores WHERE candidate_id = ${candidateId}
      `;
    expect(scoreRows).toHaveLength(1);
    expect(Number(scoreRows[0]?.weight_version)).toBe(1);
    expect(Number(scoreRows[0]?.domain_tier_version)).toBe(2);
    expect(Number(scoreRows[0]?.contract_version)).toBe(2);

    const [claimRow] = await sql<{ status: string }[]>`
        SELECT status FROM claims WHERE candidate_id = ${candidateId}
      `;
    expect(claimRow?.status).toBe('admitted');

    const mustObserve = {
      missionId,
      tierAddStdout: tierAdd.stdout.trim(),
      reassayStdout: reassay.stdout.trim(),
      beliefScoreRow: scoreRows[0],
      claimStatusAfterReassay: claimRow?.status,
    };
    writeArtifact('mustObserve.json', mustObserve);
    appendFlowArtifact(mustObserve);
  }, 120_000);

  it('NEGATIVE CONTROL (AC-3): a mistyped -t selector on the mission-contract lane collects 0 tests', async () => {
    const wrong = await runVitest([
      MISSION_APPLY_TEST,
      '-t',
      'FLOW-FULCRUM-MISSION-CONTRACT-APPLY-TYPO',
    ]);
    writeArtifact('negative-control-mistyped-selector.json', wrong);
    // vitest reports the whole file "skipped" — 0 tests actually executed —
    // rather than fabricating a pass for the mistyped flow id.
    const skippedCount = (wrong.stdout.match(/1 skipped/g) ?? []).length;
    expect(skippedCount).toBeGreaterThanOrEqual(2);
    expect(wrong.stdout).not.toMatch(/1 passed/);
  }, 60_000);

  it('NEGATIVE CONTROL (AC-3): running this lane with PLATFORM_IT unset refuses skip-to-green', async () => {
    const withoutFlag = await promisify(execFile)(
      'pnpm',
      [
        'vitest',
        'run',
        '--project',
        'integration',
        'packages/platform/tests/integration/sprint-03/tier-reassay.test.ts',
        '-t',
        'FLOW-FULCRUM-TIER-ADD-REASSAY',
      ],
      {
        cwd: REPO_ROOT,
        env: { ...process.env, PLATFORM_IT: '' },
        maxBuffer: 64 * 1024 * 1024,
      }
    ).catch((e) => e as { code: number; stdout: string; stderr: string });
    const combined = `${withoutFlag.stdout ?? ''}${withoutFlag.stderr ?? ''}`;
    writeArtifact('negative-control-platform-it-unset.json', {
      code: (withoutFlag as { code?: number }).code,
      combined,
    });
    expect(combined).toMatch(/PLATFORM_IT=1 required|refusing skip-to-green/);
  }, 60_000);
});
