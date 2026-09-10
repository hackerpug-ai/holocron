/**
 * Cheap diagnostic probe (cycle-6, post-fix confirmation only — NOT part of
 * the product test suite): confirm `mission:cycle` now resolves a real
 * FUL-PLAT-028 capture-derived run id DIRECTLY, without any prior
 * `fulcrum:binding-attribution` call (the exact gap the cycle-6 diagnosis
 * found). Synthetic completed ASSAY/CHALLENGE invocation rows are inserted
 * directly into an isolated throwaway database that is dropped at the end
 * of this script.
 */
import { randomUUID } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { createSql } from '../../../packages/platform/src/db/client.ts';

const ROOT = new URL('../../../', import.meta.url).pathname;
const BIN_HOLO = `${ROOT}bin/holo`;
const dbName = `holocron_fulcrum_s04_diag6b_${randomUUID().replace(/-/g, '').slice(0, 12)}`;
const adminUrl = 'postgres://127.0.0.1:5432/postgres';
const databaseUrl = `postgres://127.0.0.1:5432/${dbName}`;

function holo(argv: string[], timeoutMs = 30_000) {
  return spawnSync(BIN_HOLO, argv, {
    cwd: ROOT,
    encoding: 'utf8',
    timeout: timeoutMs,
    env: {
      ...process.env,
      DATABASE_URL: databaseUrl,
      DATABASE_URL_OWNER: databaseUrl,
      HOLO_DANGEROUS_ALLOW_PROD_DB: '1',
    },
  });
}

async function main() {
  const admin = createSql(adminUrl, { max: 1 });
  await admin.unsafe(`CREATE DATABASE "${dbName}"`);
  await admin.end({ timeout: 5 });

  const migrate = holo(['db:migrate', '--json'], 180_000);
  if (migrate.status !== 0) {
    console.error('MIGRATE_FAILED', migrate.stdout, migrate.stderr);
    process.exit(1);
  }

  const missionId = `s04-diag6b-${randomUUID().slice(0, 8)}`;
  const contract = {
    missionId,
    templateKey: 'evidence-research',
    instantiation: 'fulcrum',
    rootQuestion: 'diag',
    disconfirmationMultiplier: 2,
    components: [
      {
        component: 'demand',
        kind: 'evidence',
        weight: 0.6,
        gradeFloor: 0,
        recencyWindowDays: 3650,
        halfLifeDays: 3650,
      },
      { component: 'operator_judgment', kind: 'judgment', weight: 0.4 },
    ],
    domainTiers: [{ registrableDomain: 'local.repo', tier: 'primary', tierValue: 1.0 }],
    sourceRules: { banList: [], courtesyDelayMs: 0 },
    cadence: { intervalMinutes: 15 },
    toolGrants: ['hybrid_search'],
  };
  const fs = await import('node:fs');
  const os = await import('node:os');
  const path = await import('node:path');
  const workDir = fs.mkdtempSync(path.join(os.tmpdir(), 's04-diag6b-'));
  fs.writeFileSync(path.join(workDir, 'contract.json'), JSON.stringify(contract, null, 2));

  const applyResult = holo(['fulcrum:mission-apply', workDir, '--json'], 60_000);
  if (applyResult.status !== 0) {
    console.error('MISSION_APPLY_FAILED', applyResult.stdout, applyResult.stderr);
    process.exit(1);
  }

  const sql = createSql(databaseUrl);
  const captureId = randomUUID();
  const runId = randomUUID();
  const assayInvocationId = randomUUID();
  const challengeInvocationId = randomUUID();

  const assayBinding = {
    role: 'divergent',
    provider: 'fleet',
    routerBase: 'http://127.0.0.1:4545',
    apiBase: 'http://127.0.0.1:4545/v1',
    responseModelId: 'diag-assay',
    servedModel: 'diag-assay-model',
    revision: null,
    modelInfoDigest: 'c'.repeat(64),
    modelInfoEntry: { litellm_params: { model: 'diag-assay-model' } },
    telemetryId: 'telem-assay-1',
  };
  const challengeBinding = {
    ...assayBinding,
    role: 'convergent',
    responseModelId: 'diag-challenge',
    servedModel: 'diag-challenge-model',
    telemetryId: 'telem-challenge-1',
    modelInfoEntry: { litellm_params: { model: 'diag-challenge-model' } },
  };

  await sql`
    INSERT INTO fulcrum_binding_captures (id, mission_id, pack_id, pack_version, pack_digest, settings_digest, idempotency_key, binding_id, status, run_ids_json, capture_digest)
    VALUES (${captureId}, ${missionId}, ${randomUUID()}, 1, ${'a'.repeat(64)}, ${'b'.repeat(64)}, ${'diag-key-b'}, ${'diag-assay-model::diag-challenge-model'}, 'complete', ${sql.json([runId] as never)}, ${'d'.repeat(64)})
  `;
  await sql`
    INSERT INTO fulcrum_binding_invocations (id, capture_id, run_id, stage_run_id, stage, ordinal, status, response_digest, raw_output, emitted_count, binding_json, telemetry_id, error_code)
    VALUES
      (${assayInvocationId}, ${captureId}, ${runId}, ${'diag-key-b-assay-0'}, 'ASSAY', 0, 'completed', ${'e'.repeat(64)}, '[]', 0, ${sql.json(assayBinding as never)}, 'telem-assay-1', NULL),
      (${challengeInvocationId}, ${captureId}, ${runId}, ${'diag-key-b-challenge-0'}, 'CHALLENGE', 0, 'completed', ${'f'.repeat(64)}, '[]', 0, ${sql.json(challengeBinding as never)}, 'telem-challenge-1', NULL)
  `;
  await sql.end({ timeout: 5 });

  console.log('SYNTHETIC_RUN_ID', runId);

  // THE KEY DIFFERENCE from the driver's cycle-6 diagnosis: call
  // `mission:cycle` DIRECTLY on the raw capture run id — NO prior
  // `fulcrum:binding-attribution` call at all.
  const cycle = holo(['mission:cycle', runId, '--json'], 8_000);
  console.log('CYCLE_EXIT', cycle.status, cycle.signal);
  console.log('CYCLE_STDOUT', cycle.stdout);
  console.log('CYCLE_STDERR', cycle.stderr);
  const missionNotFound = (cycle.stdout + cycle.stderr).includes('MISSION_NOT_FOUND');
  console.log('CONTAINS_MISSION_NOT_FOUND', missionNotFound);

  const dropAdmin = createSql(adminUrl, { max: 1 });
  await dropAdmin.unsafe(`DROP DATABASE IF EXISTS "${dbName}" WITH (FORCE)`);
  await dropAdmin.end({ timeout: 5 });
  fs.rmSync(workDir, { recursive: true, force: true });
}

main().catch((err) => {
  console.error('PROBE_FAILED', err);
  process.exit(1);
});
