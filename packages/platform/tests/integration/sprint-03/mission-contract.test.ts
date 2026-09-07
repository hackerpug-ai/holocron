/**
 * FUL-INFRA-010 — FLOW-FULCRUM-MISSION-CONTRACT-APPLY (AC-1, PRIMARY).
 *
 * Real `./bin/holo fulcrum:mission-apply <folder>` subprocess against real
 * holocron_nonprod Postgres. The committed sleep-discipline v1 fixture
 * (`fixtures/sleep-discipline/v1/contract.json`, two-domain ladder omitting
 * plos.org) is copied to a per-run temp folder with its `missionId` field
 * overridden to a fresh, isolated id (FUL-FIX-003 reset model: unique
 * mission_id per run, never TRUNCATE the append-only ladder tables) — the
 * on-disk fixture content (ladder, weights, cadence) is never mutated.
 *
 * AC-1: the v1 apply appends exactly the version-1 rows and a same-hash
 * re-apply is a no-op.
 *
 * Run:
 *   PLATFORM_IT=1 pnpm vitest run --project integration \
 *     packages/platform/tests/integration/sprint-03/mission-contract.test.ts \
 *     -t "FLOW-FULCRUM-MISSION-CONTRACT-APPLY"
 */
import { execFile } from 'node:child_process';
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
import {
  createFulcrumTestMissionId,
  createFulcrumTestSql,
} from '../helpers/fulcrum-test-mission.ts';
import { requirePlatformIt } from '../helpers/require-platform-it.ts';
import { DATABASE_URL, ensureRedTestEnvironment, REPO_ROOT } from '../mission-red.helpers.ts';

requirePlatformIt('FUL-INFRA-010 mission-contract-apply');

const HOLO_TS = resolve(REPO_ROOT, 'packages/platform/src/cli/holo.ts');
const FIXTURE_V1 = resolve(
  REPO_ROOT,
  'packages/platform/tests/integration/sprint-03/fixtures/sleep-discipline/v1/contract.json'
);
const EVIDENCE_DIR = resolve(REPO_ROOT, '.tmp/FUL-INFRA-010/mission-contract-apply');
// FIX-FUL-INFRA-010-1: the flow's own locked human-flows.json artifact — the
// gate-evidence playback checker requires this exact path to be created or
// changed BY this run (artifact_fresh), so every green pass appends a fresh,
// real run summary here.
const FLOW_ARTIFACT = resolve(
  REPO_ROOT,
  '.spec/prds/fulcrum/tasks/sprint-03-change-mission-policy-without-losing-score-history/e2e-evidence/FLOW-FULCRUM-MISSION-CONTRACT-APPLY.log'
);

function writeArtifact(name: string, body: unknown): string {
  mkdirSync(EVIDENCE_DIR, { recursive: true });
  const path = resolve(EVIDENCE_DIR, name);
  const text = typeof body === 'string' ? body : `${JSON.stringify(body, null, 2)}\n`;
  writeFileSync(path, text);
  return path;
}

function appendFlowArtifact(summary: Record<string, unknown>): void {
  appendFileSync(
    FLOW_ARTIFACT,
    `\n@@LANE-RUN flow=FLOW-FULCRUM-MISSION-CONTRACT-APPLY at=${new Date().toISOString()}@@\n${JSON.stringify(summary, null, 2)}\n`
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

/** Copy the committed fixture to a per-run temp folder with an isolated missionId. */
function materializeScopedFixture(
  missionId: string,
  mutate?: (raw: Record<string, unknown>) => void
): string {
  const dir = mkdtempSync(join(tmpdir(), 'ful-infra-010-mission-apply-'));
  const raw = JSON.parse(readFileSync(FIXTURE_V1, 'utf8')) as Record<string, unknown>;
  raw.missionId = missionId;
  mutate?.(raw);
  writeFileSync(join(dir, 'contract.json'), JSON.stringify(raw, null, 2));
  return dir;
}

async function ladderCounts(
  sql: Sql,
  missionId: string
): Promise<{ weightVersions: number; domainTierVersions: number }> {
  const [wv] = await sql<{ count: string }[]>`
    SELECT count(*)::text AS count FROM weight_versions WHERE mission_id = ${missionId}
  `;
  const [dtv] = await sql<{ count: string }[]>`
    SELECT count(*)::text AS count FROM domain_tier_versions WHERE mission_id = ${missionId}
  `;
  return { weightVersions: Number(wv?.count ?? -1), domainTierVersions: Number(dtv?.count ?? -1) };
}

async function templateLatest(
  sql: Sql
): Promise<{ latestVersion: string | null; latestDefinitionHash: string | null }> {
  const rows = await sql<{ latest_version: string; latest_definition_hash: string }[]>`
    SELECT latest_version, latest_definition_hash FROM mission_templates WHERE template_key = 'evidence-research'
  `;
  return {
    latestVersion: rows[0]?.latest_version ?? null,
    latestDefinitionHash: rows[0]?.latest_definition_hash ?? null,
  };
}

describe.sequential('FUL-INFRA-010 — FLOW-FULCRUM-MISSION-CONTRACT-APPLY (real holocron_nonprod)', () => {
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

  it('FLOW-FULCRUM-MISSION-CONTRACT-APPLY: v1 apply appends exactly the version-1 rows; identical re-apply is a no-op', async () => {
    if (!sql) throw new Error('integration sql handle missing');
    const missionId = createFulcrumTestMissionId('mission-apply-ac1');

    // GIVEN: this fresh mission_id holds 0 ladder rows.
    const before = await ladderCounts(sql, missionId);
    expect(before.weightVersions).toBe(0);
    expect(before.domainTierVersions).toBe(0);

    const dir = materializeScopedFixture(missionId);
    tempDirs.push(dir);

    // WHEN: the operator runs the real CLI apply for the first time.
    const first = await runHolo(['fulcrum:mission-apply', dir]);
    writeArtifact('first-apply.json', first);
    expect(first.code, first.stderr).toBe(0);
    expect(first.stdout.trim()).toBe(
      `mission=${missionId} contract_version=1 weight_version=1 domain_tier_version=1`
    );

    const afterFirst = await ladderCounts(sql, missionId);
    expect(afterFirst.weightVersions).toBe(1);
    expect(afterFirst.domainTierVersions).toBe(1);

    const templateBeforeReapply = await templateLatest(sql);

    // WHEN: the operator re-runs the IDENTICAL apply (same file, same hash).
    const second = await runHolo(['fulcrum:mission-apply', dir]);
    writeArtifact('second-apply.json', second);
    expect(second.code, second.stderr).toBe(0);
    expect(second.stdout.trim()).toBe(
      `mission=${missionId} contract_version=1 weight_version=1 domain_tier_version=1`
    );

    // THEN: the re-apply is a pure no-op — 0 new version rows.
    const afterSecond = await ladderCounts(sql, missionId);
    expect(afterSecond.weightVersions).toBe(1);
    expect(afterSecond.domainTierVersions).toBe(1);

    // AND latestVersion/latestDefinitionHash on the shared template stay unchanged.
    const templateAfterReapply = await templateLatest(sql);
    expect(templateAfterReapply).toEqual(templateBeforeReapply);

    // NEGATIVE CONTROL 1: a one-byte-modified copy (different hash) appends a NEW version.
    const modifiedDir = materializeScopedFixture(missionId, (raw) => {
      const components = raw.components as Array<Record<string, unknown>>;
      const demand = components.find((c) => c.component === 'demand');
      if (demand) demand.weight = 0.61;
    });
    tempDirs.push(modifiedDir);
    const modified = await runHolo(['fulcrum:mission-apply', modifiedDir]);
    writeArtifact('negative-control-1-modified-apply.json', modified);
    expect(modified.code, modified.stderr).toBe(0);
    expect(modified.stdout.trim()).toBe(
      `mission=${missionId} contract_version=2 weight_version=2 domain_tier_version=1`
    );
    const afterModified = await ladderCounts(sql, missionId);
    expect(afterModified.weightVersions).toBe(2);
    expect(afterModified.domainTierVersions).toBe(1);

    // NEGATIVE CONTROL 2: a corrupted ladder exits non-zero and appends 0 rows.
    const corruptMissionId = createFulcrumTestMissionId('mission-apply-ac1-corrupt');
    const corruptDir = materializeScopedFixture(corruptMissionId, (raw) => {
      raw.domainTiers = [{ registrableDomain: '', tier: 'primary', tierValue: 2 }];
    });
    tempDirs.push(corruptDir);
    const beforeCorrupt = await ladderCounts(sql, corruptMissionId);
    expect(beforeCorrupt.weightVersions).toBe(0);
    const corrupt = await runHolo(['fulcrum:mission-apply', corruptDir]);
    writeArtifact('negative-control-2-corrupt-apply.json', corrupt);
    expect(corrupt.code).not.toBe(0);
    const afterCorrupt = await ladderCounts(sql, corruptMissionId);
    expect(afterCorrupt.weightVersions).toBe(0);
    expect(afterCorrupt.domainTierVersions).toBe(0);

    const mustObserve = {
      missionId,
      firstApplyStdout: first.stdout.trim(),
      reapplyAppendedRows: 0,
      templateLatestUnchanged: true,
      negativeControl1AppendsNewVersion: modified.stdout.trim(),
      negativeControl2ExitsNonZero: corrupt.code,
    };
    writeArtifact('mustObserve.json', mustObserve);
    appendFlowArtifact(mustObserve);
  }, 120_000);
});
