/**
 * RMED-A2 — FLOW-FULCRUM-LADDER-GUARD (CHG-003, second half).
 *
 * A re-apply whose incoming ladder omits a domain still present in the active
 * ladder (e.g. after a `fulcrum:tier-add`) must fail closed with
 * `FULCRUM_LADDER_DOMAIN_DROPPED` unless `--replace-ladder` is passed.
 *
 * Run:
 *   PLATFORM_IT=1 pnpm vitest run --project integration \
 *     packages/platform/tests/integration/sprint-03/ladder-guard.test.ts
 */
import { execFile } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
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

requirePlatformIt('RMED-A2 ladder-guard');

const HOLO_TS = resolve(REPO_ROOT, 'packages/platform/src/cli/holo.ts');
const FIXTURE_V1 = resolve(
  REPO_ROOT,
  'packages/platform/tests/integration/sprint-03/fixtures/sleep-discipline/v1/contract.json'
);
const EVIDENCE_DIR = resolve(REPO_ROOT, '.tmp/RMED-A2/ladder-guard');

function writeArtifact(name: string, body: unknown): string {
  mkdirSync(EVIDENCE_DIR, { recursive: true });
  const path = resolve(EVIDENCE_DIR, name);
  writeFileSync(path, typeof body === 'string' ? body : `${JSON.stringify(body, null, 2)}\n`);
  return path;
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

function materializeScopedFixture(missionId: string): string {
  const dir = mkdtempSync(join(tmpdir(), 'rmed-a2-ladder-'));
  const raw = JSON.parse(readFileSync(FIXTURE_V1, 'utf8')) as Record<string, unknown>;
  raw.missionId = missionId;
  writeFileSync(join(dir, 'contract.json'), JSON.stringify(raw, null, 2));
  return dir;
}

describe.sequential('RMED-A2 — FLOW-FULCRUM-LADDER-GUARD (real holocron_nonprod)', () => {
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

  it('a re-apply after tier-add is refused with FULCRUM_LADDER_DOMAIN_DROPPED unless --replace-ladder', async () => {
    if (!sql) throw new Error('integration sql handle missing');
    const missionId = createFulcrumTestMissionId('ladder-guard');

    const dir = materializeScopedFixture(missionId);
    tempDirs.push(dir);

    const first = await runHolo(['fulcrum:mission-apply', dir]);
    expect(first.code, first.stderr).toBe(0);
    expect(first.stdout.trim()).toBe(
      `mission=${missionId} contract_version=1 weight_version=1 domain_tier_version=1`
    );

    // GIVEN: operator adds plos.org to the ladder (absent from v1's ladder).
    const tierAdd = await runHolo(['fulcrum:tier-add', missionId, 'plos.org', 'academic', '0.8']);
    expect(tierAdd.code, tierAdd.stderr).toBe(0);
    expect(tierAdd.stdout.trim()).toBe(`domain_tier_version=2 domain=plos.org tier=academic`);

    // WHEN: re-applying the unchanged v1 contract (which omits plos.org).
    const reapply = await runHolo(['fulcrum:mission-apply', dir, '--json']);
    writeArtifact('reapply-refused.json', reapply);
    expect(reapply.code).toBe(1);
    expect(reapply.stdout).toContain('FULCRUM_LADDER_DOMAIN_DROPPED');
    expect(reapply.stdout).toContain('plos.org');

    // AND the ladder was not silently reverted (plos.org still present).
    const [domainRow] = await sql<{ count: string }[]>`
      SELECT count(*)::text AS count
      FROM domain_tiers dt
      JOIN domain_tier_versions dtv ON dtv.id::text = dt.domain_tier_version_id
      WHERE dtv.mission_id = ${missionId}
        AND dtv.version = 2
        AND dt.registrable_domain = 'plos.org'
    `;
    expect(Number(domainRow?.count)).toBe(1);

    // WHEN: the operator explicitly replaces the ladder.
    const replace = await runHolo(['fulcrum:mission-apply', dir, '--replace-ladder']);
    writeArtifact('replace-ladder.json', replace);
    expect(replace.code, replace.stderr).toBe(0);
    expect(replace.stdout).toContain(`mission=${missionId}`);
    expect(replace.stdout).toContain('domain_tier_version=3');

    // AND plos.org is now absent from the active ladder (explicit replacement).
    const [activeDomains] = await sql<{ count: string }[]>`
      SELECT count(*)::text AS count
      FROM domain_tiers dt
      JOIN domain_tier_versions dtv ON dtv.id::text = dt.domain_tier_version_id
      WHERE dtv.mission_id = ${missionId}
        AND dtv.version = 3
        AND dt.registrable_domain = 'plos.org'
    `;
    expect(Number(activeDomains?.count)).toBe(0);
  }, 120_000);
});
