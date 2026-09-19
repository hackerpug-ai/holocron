/**
 * RMED-A3 — FLOW-FULCRUM-ATOMIC-APPLY (CHG-012).
 *
 * The template registration, the monotonic generation increment, and the
 * ladder writes all run in ONE transaction. Forcing a ladder INSERT failure
 * (duplicate registrable_domain trips the 0051 unique index) must roll back
 * EVERYTHING — no partial template version, no partial generation row, zero
 * ladder rows.
 *
 * Run:
 *   PLATFORM_IT=1 pnpm vitest run --project integration \
 *     packages/platform/tests/integration/sprint-03/atomic-apply.test.ts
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

requirePlatformIt('RMED-A3 atomic-apply');

const HOLO_TS = resolve(REPO_ROOT, 'packages/platform/src/cli/holo.ts');
const FIXTURE_V1 = resolve(
  REPO_ROOT,
  'packages/platform/tests/integration/sprint-03/fixtures/sleep-discipline/v1/contract.json'
);
const EVIDENCE_DIR = resolve(REPO_ROOT, '.tmp/RMED-A3/atomic-apply');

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
  const dir = mkdtempSync(join(tmpdir(), 'rmed-a3-atomic-'));
  const raw = JSON.parse(readFileSync(FIXTURE_V1, 'utf8')) as Record<string, unknown>;
  raw.missionId = missionId;
  mutate?.(raw);
  writeFileSync(join(dir, 'contract.json'), JSON.stringify(raw, null, 2));
  return dir;
}

describe.sequential('RMED-A3 — FLOW-FULCRUM-ATOMIC-APPLY (real holocron_nonprod)', () => {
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

  it('a ladder INSERT failure rolls back the generation increment and template registration', async () => {
    if (!sql) throw new Error('integration sql handle missing');
    const missionId = createFulcrumTestMissionId('atomic-apply');

    const templateVersionsBefore = await sql<{ latest_version: string }[]>`
      SELECT latest_version FROM mission_templates WHERE template_key = 'evidence-research'
    `;

    // GIVEN: a contract with a DUPLICATE registrable_domain — passes Zod but
    // trips the 0051 unique index on domain_tiers(domain_tier_version_id, registrable_domain).
    const dir = materializeScopedFixture(missionId, (raw) => {
      const tiers = raw.domainTiers as Array<Record<string, unknown>>;
      tiers.push({ ...tiers[0] }); // duplicate ncbi.nlm.nih.gov
    });
    tempDirs.push(dir);

    const result = await runHolo(['fulcrum:mission-apply', dir, '--json']);
    writeArtifact('duplicate-domain-apply.json', result);
    expect(result.code).toBe(1);

    // THEN: no partial writes of ANY kind.
    const [genCount] = await sql<{ count: string }[]>`
      SELECT count(*)::text AS count FROM mission_contract_generations WHERE mission_id = ${missionId}
    `;
    expect(Number(genCount?.count)).toBe(0);

    const [wvCount] = await sql<{ count: string }[]>`
      SELECT count(*)::text AS count FROM weight_versions WHERE mission_id = ${missionId}
    `;
    expect(Number(wvCount?.count)).toBe(0);

    const [dtvCount] = await sql<{ count: string }[]>`
      SELECT count(*)::text AS count FROM domain_tier_versions WHERE mission_id = ${missionId}
    `;
    expect(Number(dtvCount?.count)).toBe(0);

    // AND the template registration (inside the same tx) was rolled back too.
    const templateVersionsAfter = await sql<{ latest_version: string }[]>`
      SELECT latest_version FROM mission_templates WHERE template_key = 'evidence-research'
    `;
    expect(templateVersionsAfter[0]?.latest_version).toBe(
      templateVersionsBefore[0]?.latest_version
    );
  }, 120_000);
});
