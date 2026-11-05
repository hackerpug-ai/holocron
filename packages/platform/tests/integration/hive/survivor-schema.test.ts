/**
 * HIVE-001 — the hive's survivor-only database, built by its own migration set.
 *
 * The hive runs Fulcrum on a private Postgres that holds the survivor graph and
 * the hive's own run, artifact and delivery tables, and nothing else. Its set is
 * `packages/platform/src/hive/migrations` (two ordinal files), applied by the same
 * runner the device uses (`bin/holo db:migrate`, honouring `HOLO_MIGRATIONS_DIR`).
 *
 * Hermetic by construction: the test initdb's its OWN Postgres 18 cluster on a free
 * loopback port, creates its own database there, and removes both afterwards. It
 * reaches no other database and no machine: not the device's databases, not a
 * container, not Herdr.
 *
 * Real entrypoints only — the real `bin/holo` runner and the real `psql` client:
 *   - `bin/holo db:migrate --json` twice against the hive set
 *   - `psql` for the table list, the outbox columns and defaults, the one-entry rule
 *     and the refused `failed` status
 *
 * Run (PG_BIN defaults to Homebrew postgresql@18; a lane elsewhere sets PG_BIN):
 *   PLATFORM_IT=1 pnpm vitest run --project integration \
 *     packages/platform/tests/integration/hive/survivor-schema.test.ts -t "HIVE-SURVIVOR-SCHEMA"
 */

import { execFile, spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const execFileAsync = promisify(execFile);

const TIMEOUT = 300_000;
const HERE = import.meta.dirname;
const REPO_ROOT = resolve(HERE, '../../../../..');
const HOLO = resolve(REPO_ROOT, 'bin/holo');
const HIVE_MIGRATIONS_DIR = resolve(REPO_ROOT, 'packages/platform/src/hive/migrations');

const HOMEBREW_PG18_BIN = '/opt/homebrew/opt/postgresql@18/bin';

/**
 * Every table a hive database holds, listed independently of the runner and of the
 * migration files so a table quietly dropped from either cannot make this pass.
 * The 42 survivor tables match the device's final shape; the last 5 are the hive's.
 */
const SURVIVOR_TABLES = [
  'sources',
  'passages',
  'claims',
  'entities',
  'relations',
  'beliefs',
  'citations',
  'candidates',
  'belief_scores',
  'weight_versions',
  'weight_components',
  'domain_tier_versions',
  'domain_tiers',
  'touches',
  'probes',
  'claim_evidence_bindings',
  'mission_contract_generations',
  'mission_reconsider_sets',
  'fulcrum_binding_packs',
  'fulcrum_binding_captures',
  'fulcrum_binding_invocations',
  'fulcrum_binding_attempts',
  'fulcrum_kill_questions',
  'fulcrum_cycle_bindings',
  'mission_templates',
  'mission_template_versions',
  'mission_runs',
  'mission_scheduler_limits',
  'mission_run_tags',
  'mission_stage_runs',
  'mission_checkpoints',
  'mission_commits',
  'mission_events',
  'mission_steering',
  'mission_verdicts',
  'mission_verdict_rejections',
  'budget_ledger',
  'inference_telemetry',
  'research_sessions',
  'research_iterations',
  'research_findings',
  'research_web_calls',
] as const;

const HIVE_TABLES = [
  'hive_runs',
  'hive_artifacts',
  'hive_delivery_outbox',
  'hive_survivor_copy',
  'hive_boots',
] as const;

/** Device tables the hive refuses to hold. */
const RETIRED_TABLES = [
  'documents',
  'document_assets',
  'etl_stage',
  'etl_runs',
  'convex_id_map',
  'subscription_sources',
  'feed_items',
  'whats_new_reports',
  'shop_sessions',
  'toolbelt_tools',
  'audio_jobs',
  'queue_outbox',
] as const;

const RUN = randomUUID().replace(/-/g, '').slice(0, 10);
const DATABASE_NAME = `fulcrum_schema_${RUN}`;

let pgBin = '';
let clusterRoot = '';
let pgdata = '';
let databaseUrl = '';

function freePort(): Promise<number> {
  return new Promise((resolvePort, reject) => {
    const server = createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      const port = typeof address === 'object' && address ? address.port : 0;
      server.close((err) => (err ? reject(err) : resolvePort(port)));
    });
  });
}

const pgTool = (name: string) => join(pgBin, name);

function runPg(tool: string, args: string[]): string {
  const r = spawnSync(pgTool(tool), args, { encoding: 'utf8' });
  if (r.status !== 0) {
    throw new Error(`${tool} ${args.join(' ')} failed (${r.status}): ${r.stderr || r.error}`);
  }
  return r.stdout;
}

/** One psql call. SQL arrives on stdin so multi-statement scripts and `\set` work. */
function psql(sql: string): { code: number; stdout: string; stderr: string } {
  const r = spawnSync(
    pgTool('psql'),
    ['-X', '-q', '-A', '-t', '-v', 'ON_ERROR_STOP=1', databaseUrl],
    { encoding: 'utf8', input: sql }
  );
  return {
    code: typeof r.status === 'number' ? r.status : 1,
    stdout: r.stdout ?? '',
    stderr: r.stderr ?? '',
  };
}

/** psql with verbose errors, so a refused statement prints its SQLSTATE. */
function psqlVerbose(sql: string): { code: number; stdout: string; stderr: string } {
  return psql(`\\set VERBOSITY verbose\n${sql}\n`);
}

async function runHolo(args: string[]): Promise<{ code: number; stdout: string; stderr: string }> {
  try {
    const r = await execFileAsync('bash', [HOLO, ...args], {
      cwd: REPO_ROOT,
      env: {
        ...process.env,
        DATABASE_URL: databaseUrl,
        DATABASE_URL_OWNER: databaseUrl,
        HOLO_MIGRATIONS_DIR: HIVE_MIGRATIONS_DIR,
        HOLO_BLOB_ROOT: join(clusterRoot, 'blobs'),
      },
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

async function migrateJson(): Promise<{
  code: number;
  parsed: {
    ok: boolean;
    exitCode: number;
    migrationsApplied: string[];
    alreadyApplied: string[];
    tableCount: number;
    errors: string[];
  };
}> {
  const run = await runHolo(['db:migrate', '--json']);
  expect(run.code, `db:migrate exit\n${run.stderr}\n${run.stdout}`).toBe(0);
  return { code: run.code, parsed: JSON.parse(run.stdout) };
}

/** Teardown is idempotent: it runs from `afterAll` and from the thrown-assertion path. */
function teardownCluster(): void {
  if (pgdata && existsSync(pgdata)) {
    spawnSync(pgTool('pg_ctl'), ['-D', pgdata, '-m', 'immediate', '-w', 'stop']);
  }
  if (clusterRoot) {
    rmSync(clusterRoot, { recursive: true, force: true });
  }
}

beforeAll(async () => {
  if (process.env.PLATFORM_IT !== '1') {
    throw new Error(
      'HIVE-SURVIVOR-SCHEMA requires PLATFORM_IT=1 (fail closed — this case never skips)'
    );
  }
  const candidate = process.env.PG_BIN?.trim() || HOMEBREW_PG18_BIN;
  if (!existsSync(join(candidate, 'initdb'))) {
    throw new Error(
      `HIVE-SURVIVOR-SCHEMA needs a Postgres 18 initdb: set PG_BIN to its bin directory (tried ${candidate})`
    );
  }
  pgBin = candidate;
  const version = runPg('initdb', ['--version']);
  if (!/\b18\./.test(version)) {
    throw new Error(
      `HIVE-SURVIVOR-SCHEMA needs a Postgres 18 initdb: PG_BIN ${pgBin} reports ${version.trim()}`
    );
  }

  clusterRoot = mkdtempSync(join(tmpdir(), 'hive-schema-'));
  pgdata = join(clusterRoot, 'data');
  const port = await freePort();
  runPg('initdb', ['-D', pgdata, '-U', 'postgres', '--auth=trust', '-E', 'UTF8']);
  runPg('pg_ctl', [
    '-D',
    pgdata,
    '-w',
    '-l',
    join(clusterRoot, 'postgres.log'),
    '-o',
    `-p ${port} -c listen_addresses=127.0.0.1 -k ${clusterRoot}`,
    'start',
  ]);

  const adminUrl = `postgres://postgres@127.0.0.1:${port}/postgres`;
  const created = spawnSync(
    pgTool('psql'),
    ['-X', '-q', '-v', 'ON_ERROR_STOP=1', adminUrl, '-c', `CREATE DATABASE ${DATABASE_NAME}`],
    { encoding: 'utf8' }
  );
  if (created.status !== 0) {
    throw new Error(`CREATE DATABASE ${DATABASE_NAME} failed: ${created.stderr}`);
  }
  databaseUrl = `postgres://postgres@127.0.0.1:${port}/${DATABASE_NAME}`;

  const empty = psql(
    "SELECT count(*) FROM pg_tables WHERE schemaname = 'public' AND tablename <> 'drizzle_migrations'"
  );
  expect(Number(empty.stdout.trim()), 'fresh database holds no tables').toBe(0);
}, TIMEOUT);

afterAll(() => {
  teardownCluster();
});

describe('HIVE-001 the hive builds its own survivor-only database', () => {
  it(
    'HIVE-SURVIVOR-SCHEMA: an empty Postgres becomes exactly the survivor schema plus the hive tables through the real runner',
    async () => {
      try {
        // ── AC-1 / TC-1: the hive set applies through the real runner ──────────
        const first = await migrateJson();
        expect(first.parsed.ok, `first run ok\n${first.parsed.errors.join('\n')}`).toBe(true);
        expect(first.parsed.migrationsApplied).toEqual([
          '0000_survivor.sql',
          '0001_hive_runs_outbox.sql',
        ]);
        expect(first.parsed.alreadyApplied).toEqual([]);

        // ── TC-3: a rerun applies nothing ─────────────────────────────────────
        const second = await migrateJson();
        expect(second.parsed.ok, `second run ok\n${second.parsed.errors.join('\n')}`).toBe(true);
        expect(second.parsed.migrationsApplied).toEqual([]);
        expect(second.parsed.alreadyApplied).toEqual([
          '0000_survivor.sql',
          '0001_hive_runs_outbox.sql',
        ]);

        // ── AC-1 / TC-2: the table list is the survivor set and nothing retired ─
        const listed = psql(
          "SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> 'drizzle_migrations' ORDER BY tablename"
        );
        expect(listed.code, listed.stderr).toBe(0);
        const tables = new Set(
          listed.stdout
            .split('\n')
            .map((line) => line.trim())
            .filter(Boolean)
        );
        const missing = [...SURVIVOR_TABLES, ...HIVE_TABLES].filter((t) => !tables.has(t));
        expect(missing, 'survivor or hive tables missing from the database').toEqual([]);
        const present = RETIRED_TABLES.filter((t) => tables.has(t));
        expect(present, 'retired device tables present in the hive database').toEqual([]);

        const regclass = psql("SELECT coalesce(to_regclass('public.documents')::text, '')");
        expect(regclass.stdout.trim(), 'to_regclass(public.documents)').toBe('');
        for (const retired of ['etl_stage', 'convex_id_map'] as const) {
          const probe = psql(`SELECT coalesce(to_regclass('public.${retired}')::text, '')`);
          expect(probe.stdout.trim(), `to_regclass(public.${retired})`).toBe('');
        }

        // ── AC-1: the copied shapes the hive runs on ──────────────────────────
        const embedding = psql(
          "SELECT format_type(a.atttypid, a.atttypmod) FROM pg_attribute a WHERE a.attrelid = 'public.passages'::regclass AND a.attname = 'embedding'"
        );
        expect(embedding.stdout.trim(), 'passages.embedding type').toBe('vector(1024)');
        const servedBy = psql(
          "SELECT data_type FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'inference_telemetry' AND column_name = 'served_by'"
        );
        expect(servedBy.stdout.trim(), 'inference_telemetry.served_by type').toBe('text');

        // ── AC-1: the outbox carries every column and default the client uses ──
        const columns = psql(
          [
            "SELECT column_name || '|' || is_nullable || '|' || coalesce(column_default, '') || '|' || data_type",
            'FROM information_schema.columns',
            "WHERE table_schema = 'public' AND table_name = 'hive_delivery_outbox'",
            'ORDER BY ordinal_position',
          ].join(' ')
        );
        expect(columns.code, columns.stderr).toBe(0);
        const outbox = columns.stdout
          .split('\n')
          .map((line) => line.trim())
          .filter(Boolean);
        expect(outbox).toEqual([
          'delivery_id|NO||uuid',
          'local_run_id|NO||uuid',
          'payload_digest|YES||text',
          "status|NO|'waiting'::text|text",
          'reason|YES||text',
          'reason_detail|YES||text',
          'attempts|NO|0|integer',
          'last_attempt_at|YES||timestamp with time zone',
          'next_attempt_at|NO|now()|timestamp with time zone',
          'archive_document_id|YES||text',
          'created_at|NO|now()|timestamp with time zone',
        ]);

        // ── AC-1: an identity-only outbox row takes the defaults ───────────────
        const localRunId = randomUUID();
        const deliveryId = randomUUID();
        const inserted = psql(
          [
            `INSERT INTO hive_runs (local_run_id, topic) VALUES ('${localRunId}', 'hive survivor schema');`,
            `INSERT INTO hive_delivery_outbox (delivery_id, local_run_id) VALUES ('${deliveryId}', '${localRunId}');`,
          ].join('\n')
        );
        expect(inserted.code, inserted.stderr).toBe(0);
        const defaults = psql(
          [
            "SELECT status || '|' || attempts || '|' || coalesce(reason, '<null>') || '|' || coalesce(last_attempt_at::text, '<null>') || '|' || (next_attempt_at IS NOT NULL)::text",
            'FROM hive_delivery_outbox',
            `WHERE delivery_id = '${deliveryId}'`,
          ].join(' ')
        );
        expect(defaults.stdout.trim(), 'outbox defaults').toBe('waiting|0|<null>|<null>|true');

        // ── TC-4: one entry per local run ─────────────────────────────────────
        const duplicate = psqlVerbose(
          `INSERT INTO hive_delivery_outbox (delivery_id, local_run_id) VALUES ('${randomUUID()}', '${localRunId}');`
        );
        expect(duplicate.code, 'a second entry for one run must be refused').not.toBe(0);
        expect(duplicate.stderr, 'duplicate entry SQLSTATE').toContain('23505');
        expect(duplicate.stderr, 'duplicate entry message').toContain(
          'duplicate key value violates unique constraint'
        );

        // ── TC-5: a delivery is never marked failed ───────────────────────────
        const failed = psqlVerbose(
          `UPDATE hive_delivery_outbox SET status = 'failed' WHERE delivery_id = '${deliveryId}';`
        );
        expect(failed.code, "status 'failed' must be refused").not.toBe(0);
        expect(failed.stderr, 'status check SQLSTATE').toContain('23514');
        expect(failed.stderr, 'status check message').toContain('violates check constraint');
        const afterRefusal = psql(
          `SELECT status FROM hive_delivery_outbox WHERE delivery_id = '${deliveryId}'`
        );
        expect(afterRefusal.stdout.trim(), 'the refused row still reads waiting').toBe('waiting');

        const tableCount = psql(
          "SELECT count(*) FROM pg_tables WHERE schemaname = 'public' AND tablename <> 'drizzle_migrations'"
        );
        console.log(
          `HIVE-SURVIVOR-SCHEMA evidence: ${JSON.stringify({
            database: DATABASE_NAME,
            firstApplied: first.parsed.migrationsApplied,
            rerunApplied: second.parsed.migrationsApplied,
            rerunAlreadyApplied: second.parsed.alreadyApplied,
            tableCount: Number(tableCount.stdout.trim()),
            survivorTables: SURVIVOR_TABLES.length,
            hiveTables: HIVE_TABLES.length,
            retiredPresent: present,
            documentsRegclass: regclass.stdout.trim() === '' ? null : regclass.stdout.trim(),
            passagesEmbedding: embedding.stdout.trim(),
            servedBy: servedBy.stdout.trim(),
            outboxDefaults: defaults.stdout.trim(),
            duplicateSqlState: '23505',
            failedStatusSqlState: '23514',
            statusAfterRefusal: afterRefusal.stdout.trim(),
          })}`
        );
      } catch (err) {
        teardownCluster();
        throw err;
      }
    },
    TIMEOUT
  );
});
