/**
 * RMED-A1 — FLOW-FULCRUM-GOVERNANCE-DELTA (CHG-003, first half).
 *
 * A contract edit that changes ONLY the governance fields (sourceRules ban-list
 * / courtesy delay, cadence) must advance weight_version and persist
 * source_rules_json / cadence_json — not silently no-op. contract_version is
 * the real monotonic generation (mission_contract_generations), not the
 * derived weight+tier-1 sum.
 *
 * Run:
 *   PLATFORM_IT=1 pnpm vitest run --project integration \
 *     packages/platform/tests/integration/sprint-03/governance-delta.test.ts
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

requirePlatformIt('RMED-A1 governance-delta');

const HOLO_TS = resolve(REPO_ROOT, 'packages/platform/src/cli/holo.ts');
const FIXTURE_V1 = resolve(
  REPO_ROOT,
  'packages/platform/tests/integration/sprint-03/fixtures/sleep-discipline/v1/contract.json'
);
const EVIDENCE_DIR = resolve(REPO_ROOT, '.tmp/RMED-A1/governance-delta');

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

function materializeScopedFixture(
  missionId: string,
  mutate?: (raw: Record<string, unknown>) => void
): string {
  const dir = mkdtempSync(join(tmpdir(), 'rmed-a1-governance-'));
  const raw = JSON.parse(readFileSync(FIXTURE_V1, 'utf8')) as Record<string, unknown>;
  raw.missionId = missionId;
  mutate?.(raw);
  writeFileSync(join(dir, 'contract.json'), JSON.stringify(raw, null, 2));
  return dir;
}

describe.sequential('RMED-A1 — FLOW-FULCRUM-GOVERNANCE-DELTA (real holocron_nonprod)', () => {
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

  it('a governance-only edit advances weight_version and persists source_rules_json/cadence_json', async () => {
    if (!sql) throw new Error('integration sql handle missing');
    const missionId = createFulcrumTestMissionId('governance-delta');

    const dir = materializeScopedFixture(missionId);
    tempDirs.push(dir);

    const first = await runHolo(['fulcrum:mission-apply', dir]);
    expect(first.code, first.stderr).toBe(0);
    expect(first.stdout.trim()).toBe(
      `mission=${missionId} contract_version=1 weight_version=1 domain_tier_version=1`
    );

    // GIVEN: a copy whose ONLY differences are sourceRules + cadence (components/tiers identical).
    const govDir = materializeScopedFixture(missionId, (raw) => {
      raw.sourceRules = { banList: ['example.com'], courtesyDelayMs: 2000 };
      raw.cadence = { intervalMinutes: 30 };
    });
    tempDirs.push(govDir);

    const second = await runHolo(['fulcrum:mission-apply', govDir]);
    writeArtifact('governance-apply.json', second);
    expect(second.code, second.stderr).toBe(0);
    // Weight dimension advanced (governance delta); tier dimension did not.
    expect(second.stdout.trim()).toBe(
      `mission=${missionId} contract_version=2 weight_version=2 domain_tier_version=1`
    );

    // AND the governance values were persisted to the new weight_versions row.
    const [row] = await sql<{ source_rules_json: unknown; cadence_json: unknown }[]>`
      SELECT source_rules_json, cadence_json
      FROM weight_versions
      WHERE mission_id = ${missionId} AND version = 2
    `;
    expect(row).toBeTruthy();
    expect(row!.source_rules_json).toEqual({ banList: ['example.com'], courtesyDelayMs: 2000 });
    expect(row!.cadence_json).toEqual({ intervalMinutes: 30 });

    // AND the monotonic generation advanced exactly once (not weight+tier-1 == 2, but 2 here
    // because only weight changed; the generation is stored, not derived).
    const [gen] = await sql<{ generation: number }[]>`
      SELECT generation FROM mission_contract_generations WHERE mission_id = ${missionId}
    `;
    expect(Number(gen?.generation)).toBe(2);

    // Idempotency holds: re-applying the SAME governance copy is a no-op.
    const third = await runHolo(['fulcrum:mission-apply', govDir]);
    expect(third.code, third.stderr).toBe(0);
    expect(third.stdout.trim()).toBe(
      `mission=${missionId} contract_version=2 weight_version=2 domain_tier_version=1`
    );
    const [wvCount] = await sql<{ count: string }[]>`
      SELECT count(*)::text AS count FROM weight_versions WHERE mission_id = ${missionId}
    `;
    expect(Number(wvCount?.count)).toBe(2);
  }, 120_000);
});
