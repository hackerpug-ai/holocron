/**
 * S31-01 AC-3 — platform operates with CREATE revoked from holocron_app.
 *
 * CLIs run as holocron_app (not owner). Heartbeat is written via backup:healthy.
 *
 * AWM-001 — migration 0054 lets the sixteen scheduled jobs finish as holocron_app,
 * over due rows as well as an empty database, and grants nothing beyond that.
 *
 * Run:
 *   PLATFORM_IT=1 pnpm vitest run packages/platform/tests/integration/sprint31-no-runtime-ddl.test.ts
 */
import { spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createSql, type Sql } from '../../src/db/client.ts';
import { HOLOCRON_APP_ROLE, toAppRoleDatabaseUrl } from '../../src/db/evidence/roles.ts';
import { applyMigrations, MIGRATIONS_DIR, parseMigrationOrdinal } from '../../src/db/migrate.ts';
import { PLATFORM_IT } from './service/harness';

const itLive = PLATFORM_IT ? it : it.skip;

const REPO_ROOT = resolve(import.meta.dirname, '../../../..');
const HOLO = resolve(REPO_ROOT, 'packages/platform/src/cli/holo.ts');
const EVIDENCE_DIR = resolve(REPO_ROOT, '.tmp/S31-01');

const OWNER_URL =
  process.env.DATABASE_URL_OWNER ??
  process.env.DATABASE_URL ??
  'postgres://inference1@127.0.0.1:5432/holocron';

const DB_NAME = 'holocron_s31_01_ddl';
const SIX_FILES = [
  'packages/platform/src/queue/schema.ts',
  'packages/platform/src/queue/durable-effect.ts',
  'packages/platform/src/queue/jobs-runner.ts',
  'packages/platform/src/backup/heartbeat.ts',
  'packages/platform/src/backup/wal-archive.ts',
  'packages/platform/src/inference/degraded-mode-controller.ts',
] as const;

const RESEARCH_TABLES = [
  'research_findings',
  'research_iterations',
  'research_sessions',
  'research_web_calls',
];

const GRANTS_FILE = '0054_job_table_grants.sql';
const STAGED_DIR = resolve(EVIDENCE_DIR, 'migrations-staged');

/** Everything 0054 may add, as `privileges()` prints it. */
const JOB_GRANTS = (
  [
    [
      ['SELECT', 'UPDATE'],
      [
        'tasks',
        'conversations',
        'audio_segments',
        'audio_jobs',
        'tool_calls',
        'assimilation_sessions',
        'agent_plans',
        'agent_plan_steps',
        'voice_sessions',
        'subscription_sources',
        'subscription_content',
        'audio_transcript_jobs',
      ],
    ],
    [
      ['SELECT', 'INSERT'],
      ['feed_items', 'notifications', 'audio_transcripts'],
    ],
    [['SELECT', 'DELETE'], ['agent_telemetry']],
    [['INSERT'], ['chat_messages']],
  ] as const
)
  .flatMap(([privs, tables]) =>
    tables.flatMap((t) => privs.map((p) => `relation ${t}: ${p} to holocron_app`))
  )
  .sort();

const CHAT_CONVERSATION = '00000000-0000-4000-8000-000000000001';
const TOOL_CONVERSATION = '00000000-0000-4000-8000-000000000002';
const PLAN_CONVERSATION = '00000000-0000-4000-8000-000000000003';

function adminUrlFrom(url: string): string {
  const u = new URL(url);
  u.pathname = '/postgres';
  return u.toString();
}

function dbUrl(name: string): string {
  const u = new URL(OWNER_URL);
  u.pathname = `/${name}`;
  return u.toString();
}

function writeEvidence(name: string, body: unknown): void {
  mkdirSync(EVIDENCE_DIR, { recursive: true });
  writeFileSync(
    join(EVIDENCE_DIR, name),
    typeof body === 'string' ? body : JSON.stringify(body, null, 2),
    'utf8'
  );
}

/** Cluster-level app role must exist BEFORE migrate so migration GRANT blocks fire. */
async function ensureHolocronAppRole(): Promise<void> {
  const admin = createSql(adminUrlFrom(OWNER_URL));
  try {
    await admin.unsafe(`
      DO $role$
      BEGIN
        IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'holocron_app') THEN
          CREATE ROLE holocron_app LOGIN;
        END IF;
      END
      $role$;
    `);
  } finally {
    await admin.end({ timeout: 5 });
  }
}

async function dropAndCreateDb(name: string): Promise<void> {
  const admin = createSql(adminUrlFrom(OWNER_URL));
  try {
    await admin.unsafe(
      `SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = '${name}' AND pid <> pg_backend_pid()`
    );
    await admin.unsafe(`DROP DATABASE IF EXISTS ${name}`);
    await admin.unsafe(`CREATE DATABASE ${name}`);
    // CONNECT so app-role product paths can open a session after migrate.
    await admin.unsafe(`GRANT CONNECT ON DATABASE ${name} TO holocron_app`);
  } finally {
    await admin.end({ timeout: 5 });
  }
}

/** Fresh database migrated as owner, with CREATE revoked from the app role and PUBLIC. */
async function prepareDb(migrationsDir = MIGRATIONS_DIR): Promise<string> {
  await ensureHolocronAppRole();
  await dropAndCreateDb(DB_NAME);
  const ownerUrl = dbUrl(DB_NAME);
  // Migrate as owner so schema + migration GRANT blocks install for holocron_app.
  const mig = await applyMigrations({ databaseUrl: ownerUrl, migrationsDir });
  expect(mig.ok, mig.errors.join('; ')).toBe(true);
  const owner = createSql(ownerUrl);
  try {
    await owner.unsafe(`GRANT USAGE ON SCHEMA public TO holocron_app`);
    // Fail-closed app-role fixture: CREATE revoked for the product session.
    await owner.unsafe(`REVOKE CREATE ON SCHEMA public FROM holocron_app`);
    await owner.unsafe(`REVOKE CREATE ON SCHEMA public FROM PUBLIC`);
    const [role] = await owner`
      SELECT has_schema_privilege('holocron_app', 'public', 'CREATE') AS can_create
    `;
    expect(role?.can_create).toBe(false);
  } finally {
    await owner.end({ timeout: 5 });
  }
  return ownerUrl;
}

/** Copy of the real migrations up to and including `last`. */
function stageMigrationsThrough(last: number): string {
  rmSync(STAGED_DIR, { recursive: true, force: true });
  cpSync(MIGRATIONS_DIR, STAGED_DIR, {
    recursive: true,
    filter: (path) => (parseMigrationOrdinal(basename(path)) ?? -1) <= last,
  });
  return STAGED_DIR;
}

/** One overdue row for every job that sweeps, plus content that is not in the feed yet. */
async function insertDueRows(owner: Sql): Promise<void> {
  await owner.unsafe(`
    INSERT INTO conversations (id, title, agent_busy, agent_busy_since) VALUES
      ('${CHAT_CONVERSATION}', 'chat', true, now() - interval '2 hours'),
      ('${TOOL_CONVERSATION}', 'tool', true, now() - interval '2 hours'),
      ('${PLAN_CONVERSATION}', 'plan', true, now() - interval '2 hours');
    INSERT INTO tasks (task_type, status, started_at)
      VALUES ('due', 'running', now() - interval '2 hours');
    INSERT INTO chat_runs (owner_scope, request_id, conversation_id, role, status, message, updated_at)
      VALUES ('due', 'due', '${CHAT_CONVERSATION}', 'user', 'running', 'due', now() - interval '2 hours');
    INSERT INTO tool_calls (conversation_id, tool_name, status, created_at)
      VALUES ('${TOOL_CONVERSATION}', 'due', 'approved', now() - interval '2 hours');
    WITH plan AS (
      INSERT INTO agent_plans (conversation_id, title, status, updated_at)
        VALUES ('${PLAN_CONVERSATION}', 'due', 'running', now() - interval '2 hours') RETURNING id
    ) INSERT INTO agent_plan_steps (plan_id, status) SELECT id, 'running' FROM plan;
    WITH job AS (
      INSERT INTO audio_jobs (status, updated_at)
        VALUES ('running', now() - interval '2 hours') RETURNING id
    ) INSERT INTO audio_segments (job_id, status, updated_at)
        SELECT id, 'running', now() - interval '2 hours' FROM job;
    INSERT INTO assimilation_sessions (status, updated_at)
      VALUES ('running', now() - interval '2 hours');
    INSERT INTO voice_sessions (created_at) VALUES (now() - interval '2 hours');
    INSERT INTO agent_telemetry (created_at) VALUES (now() - interval '91 days');
    WITH source AS (INSERT INTO subscription_sources DEFAULT VALUES RETURNING id)
      INSERT INTO subscription_content (source_id, title, discovered_at)
        SELECT id, 'due', now() FROM source;
  `);
}

/** Compare the database and public objects for all grantees, including PUBLIC. */
async function privileges(owner: Sql): Promise<string[]> {
  const rows = await owner<{ line: string }[]>`
    WITH acl AS (
      SELECT 'relation ' || relname AS object,
             coalesce(relacl, acldefault((CASE relkind WHEN 'S' THEN 's' ELSE 'r' END)::"char", relowner)) AS items
      FROM pg_class
      WHERE relnamespace = 'public'::regnamespace AND relkind IN ('r', 'p', 'v', 'm', 'f', 'S')
      UNION ALL
      SELECT 'column ' || attrelid::regclass::text || '.' || attname, attacl
      FROM pg_attribute WHERE attacl IS NOT NULL
      UNION ALL
      SELECT 'function ' || oid::regprocedure::text, coalesce(proacl, acldefault('f', proowner))
      FROM pg_proc WHERE pronamespace = 'public'::regnamespace
      UNION ALL
      SELECT 'schema ' || nspname, coalesce(nspacl, acldefault('n', nspowner))
      FROM pg_namespace WHERE nspname = 'public'
      UNION ALL
      SELECT 'database ' || datname, coalesce(datacl, acldefault('d', datdba))
      FROM pg_database WHERE datname = current_database()
      UNION ALL
      SELECT 'default ' || defaclobjtype::text || ' of ' || defaclrole::regrole::text, defaclacl
      FROM pg_default_acl
    )
    SELECT object || ': ' || a.privilege_type || ' to '
           || CASE a.grantee WHEN 0 THEN 'PUBLIC' ELSE a.grantee::regrole::text END
           || CASE WHEN a.is_grantable THEN ' with grant option' ELSE '' END AS line
    FROM acl, aclexplode(acl.items) a
    UNION ALL
    SELECT 'role ' || roleid::regrole::text || ': MEMBER to ' || member::regrole::text FROM pg_auth_members
  `;
  return rows.map((r) => r.line).sort();
}

/** Exclude only the new ledger entry. Earlier entries and the ledger schema must survive. */
async function contents(owner: Sql): Promise<Record<string, unknown>> {
  const tables = await owner<{ name: string; columns: string[] }[]>`
    SELECT t.table_name AS name, array_agg(c::text ORDER BY c.ordinal_position) AS columns
    FROM information_schema.tables t
    LEFT JOIN information_schema.columns c USING (table_schema, table_name)
    WHERE t.table_schema = 'public'
    GROUP BY t.table_name ORDER BY t.table_name
  `;
  const out: Record<string, unknown> = {};
  for (const { name, columns } of tables) {
    const filter = name === 'drizzle_migrations' ? owner`WHERE hash <> ${GRANTS_FILE}` : owner``;
    const rows = await owner`SELECT t::text AS value FROM ${owner(name)} t ${filter} ORDER BY 1`;
    out[name] = { columns, rows: rows.map((row) => row.value) };
  }
  return out;
}

/** A job writes its durable row only after the handler succeeds. Check both runs. */
async function expectAllJobs(sql: Sql, stdout: string) {
  const result = JSON.parse(stdout) as { jobs_fired: number; jobs_total: number; run_id: string };
  expect(result.jobs_total).toBe(16);
  expect(result.jobs_fired).toBe(16);
  expect(result.run_id).toBeTruthy();
  const [jobs] = await sql`
    SELECT count(*)::int AS total, count(DISTINCT job_name)::int AS distinct_jobs
    FROM job_runs WHERE run_key = 'job:' || job_name || ':' || ${result.run_id}
  `;
  expect(jobs).toEqual({ total: 16, distinct_jobs: 16 });
  return result;
}

/** Product CLIs as holocron_app — DATABASE_URL is app; owner left for admin only. */
function runHoloAsApp(args: string[], ownerUrl: string) {
  const appUrl = toAppRoleDatabaseUrl(ownerUrl);
  return spawnSync('bun', [HOLO, ...args], {
    cwd: REPO_ROOT,
    encoding: 'utf8',
    env: {
      ...process.env,
      DATABASE_URL: appUrl,
      // Keep owner separate so migrate/admin rewrites stay owner-scoped if invoked.
      DATABASE_URL_OWNER: ownerUrl,
    },
    timeout: 180_000,
  });
}

function scanDdl(): { total: number; hits: Array<{ file: string; match: string }> } {
  const hits: Array<{ file: string; match: string }> = [];
  for (const rel of SIX_FILES) {
    const body = readFileSync(resolve(REPO_ROOT, rel), 'utf8');
    for (const pat of ['CREATE TABLE', 'CREATE INDEX', 'GRANT ']) {
      if (body.includes(pat)) {
        hits.push({ file: rel, match: pat });
      }
    }
  }
  return { total: hits.length, hits };
}

describe('S31-01 no runtime DDL (real Postgres)', () => {
  beforeAll(async () => {
    mkdirSync(EVIDENCE_DIR, { recursive: true });
  });

  afterAll(async () => {
    if (!PLATFORM_IT) return;
    rmSync(STAGED_DIR, { recursive: true, force: true });
    const admin = createSql(adminUrlFrom(OWNER_URL));
    try {
      await admin.unsafe(
        `SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = '${DB_NAME}' AND pid <> pg_backend_pid()`
      );
      await admin.unsafe(`DROP DATABASE IF EXISTS ${DB_NAME}`);
    } finally {
      await admin.end({ timeout: 5 }).catch(() => undefined);
    }
  });

  itLive(
    'platformOperatesWithoutCreatePrivilege (AC-3)',
    async () => {
      const ownerUrl = await prepareDb();
      const appUrl = toAppRoleDatabaseUrl(ownerUrl);

      const owner = createSql(ownerUrl);
      let caseWindowStart = '';
      try {
        const whoApp = await owner<{ current_user: string; session: string }[]>`
          SELECT current_user::text, current_setting('role', true) AS session
        `;
        writeEvidence('ac3-owner-session.json', {
          owner_current_user: whoApp[0]?.current_user,
          app_url: appUrl.replace(/:[^:@/]+@/, ':***@'),
          app_role: HOLOCRON_APP_ROLE,
        });

        const startRows = await owner<{ ts: string }[]>`SELECT now()::text AS ts`;
        caseWindowStart = startRows[0]?.ts ?? new Date(0).toISOString();
      } finally {
        await owner.end({ timeout: 5 });
      }

      // Prove product connection is holocron_app before CLI fan-out.
      const appProbe = createSql(appUrl);
      try {
        const who = await appProbe<{ u: string }[]>`SELECT current_user::text AS u`;
        expect(who[0]?.u).toBe(HOLOCRON_APP_ROLE);
        writeEvidence('ac3-app-session.json', { current_user: who[0]?.u });
      } finally {
        await appProbe.end({ timeout: 5 });
      }

      const cliResults: Array<{
        cmd: string;
        status: number | null;
        stderr: string;
        stdout: string;
        as_role: string;
      }> = [];

      const effect = runHoloAsApp(['queue:effect', 'ddl-probe-1', '--json'], ownerUrl);
      cliResults.push({
        cmd: 'queue:effect',
        status: effect.status,
        stderr: effect.stderr,
        stdout: effect.stdout,
        as_role: HOLOCRON_APP_ROLE,
      });

      const jobs = runHoloAsApp(['jobs:run-all', '--json'], ownerUrl);
      cliResults.push({
        cmd: 'jobs:run-all',
        status: jobs.status,
        stderr: jobs.stderr,
        stdout: jobs.stdout,
        as_role: HOLOCRON_APP_ROLE,
      });

      // backup:healthy upserts backup_heartbeat (status path is read-only).
      const healthy = runHoloAsApp(['backup:healthy', '--all', '--json'], ownerUrl);
      cliResults.push({
        cmd: 'backup:healthy --all',
        status: healthy.status,
        stderr: healthy.stderr,
        stdout: healthy.stdout,
        as_role: HOLOCRON_APP_ROLE,
      });

      const backup = runHoloAsApp(['backup:status', '--json'], ownerUrl);
      cliResults.push({
        cmd: 'backup:status',
        status: backup.status,
        stderr: backup.stderr,
        stdout: backup.stdout,
        as_role: HOLOCRON_APP_ROLE,
      });

      const degraded = runHoloAsApp(['infer:degraded', '--json'], ownerUrl);
      cliResults.push({
        cmd: 'infer:degraded',
        status: degraded.status,
        stderr: degraded.stderr,
        stdout: degraded.stdout,
        as_role: HOLOCRON_APP_ROLE,
      });

      writeEvidence('ac3-cli-results.json', cliResults);

      for (const r of cliResults) {
        const blob = `${r.stderr}\n${r.stdout}`;
        expect(blob, `${r.cmd} raised 42501`).not.toMatch(/42501|permission denied/i);
      }

      expect(effect.status, effect.stderr || effect.stdout).toBe(0);
      expect(jobs.status, jobs.stderr || jobs.stdout).toBe(0);
      expect(healthy.status, healthy.stderr || healthy.stdout).toBe(0);
      expect(degraded.status, degraded.stderr || degraded.stdout).toBe(0);

      // Observe as owner (read-only inventory) after app-role writes.
      const sql = createSql(ownerUrl);
      try {
        const effects = await sql<{ n: string }[]>`
          SELECT count(*)::text AS n FROM queue_effects WHERE key = 'ddl-probe-1'
        `;
        expect(Number(effects[0]?.n ?? 0)).toBe(1);

        writeEvidence('ac3-jobs-run-all.json', await expectAllJobs(sql, jobs.stdout));

        const heartbeat = await sql<{ n: string; max_updated: string | null }[]>`
          SELECT count(*)::text AS n, max(updated_at)::text AS max_updated
          FROM backup_heartbeat
          WHERE updated_at >= ${caseWindowStart}::timestamptz
        `;
        writeEvidence('ac3-backup-heartbeat.json', {
          caseWindowStart,
          ...heartbeat[0],
        });
        expect(Number(heartbeat[0]?.n ?? 0)).toBeGreaterThanOrEqual(1);

        const degradedCount = await sql<{ n: string; updated: string }[]>`
          SELECT count(*)::text AS n, max(updated_at)::text AS updated FROM degraded_mode
        `;
        expect(Number(degradedCount[0]?.n ?? 0)).toBe(1);

        const research = await sql<{ table_name: string }[]>`
          SELECT table_name
          FROM information_schema.tables
          WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
            AND table_name LIKE 'research\\_%' ESCAPE '\\'
          ORDER BY table_name
        `;
        expect(research.map((r) => r.table_name)).toEqual(RESEARCH_TABLES);

        const mission = await sql<{ reg: string | null }[]>`
          SELECT to_regclass('public.research_mission')::text AS reg
        `;
        expect(mission[0]?.reg).toBeNull();
      } finally {
        await sql.end({ timeout: 5 });
      }

      const ddl = scanDdl();
      writeEvidence('ac3-ddl-scan.json', ddl);
      expect(ddl.total).toBe(0);
    },
    300_000
  );

  itLive(
    'jobsFinishDueRowsAsAppRole (AWM-001 AC-2)',
    async () => {
      const ownerUrl = await prepareDb();
      const owner = createSql(ownerUrl);
      try {
        await insertDueRows(owner);

        const jobs = runHoloAsApp(['jobs:run-all', '--json'], ownerUrl);
        writeEvidence('awm001-due-rows-run-all.json', { status: jobs.status, stdout: jobs.stdout });
        expect(`${jobs.stderr}\n${jobs.stdout}`).not.toMatch(/42501|permission denied/i);
        expect(jobs.status, jobs.stderr || jobs.stdout).toBe(0);
        await expectAllJobs(owner, jobs.stdout);

        // Read the rows, not the jobs' report: two jobs swallow a refused follow-up write.
        const state = await owner`
          SELECT
            (SELECT status FROM tasks) AS task,
            (SELECT status FROM chat_runs) AS chat_run,
            (SELECT status FROM tool_calls) AS tool_call,
            (SELECT status FROM agent_plans) AS plan,
            (SELECT status FROM agent_plan_steps) AS plan_step,
            (SELECT status FROM audio_segments) AS audio_segment,
            (SELECT status FROM audio_jobs) AS audio_job,
            (SELECT status FROM assimilation_sessions) AS assimilation,
            (SELECT completed_at IS NOT NULL FROM voice_sessions) AS voice_closed,
            (SELECT last_checked IS NOT NULL FROM subscription_sources) AS source_checked,
            (SELECT count(*)::int FROM agent_telemetry) AS old_telemetry,
            (SELECT count(*)::int FROM conversations
              WHERE agent_busy OR agent_busy_since IS NOT NULL) AS busy_conversations,
            (SELECT in_feed AND feed_item_id = (SELECT id FROM feed_items)
              FROM subscription_content) AS content_in_feed,
            (SELECT feed_item_ids = jsonb_build_array((SELECT id FROM feed_items))
              FROM notifications WHERE type = 'morning_digest') AS digest_lists_feed_item
        `;
        expect(state[0]).toEqual({
          task: 'failed',
          chat_run: 'failed',
          tool_call: 'failed',
          plan: 'failed',
          plan_step: 'failed',
          audio_segment: 'failed',
          audio_job: 'failed',
          assimilation: 'failed',
          voice_closed: true,
          source_checked: true,
          old_telemetry: 0,
          busy_conversations: 0,
          content_in_feed: true,
          digest_lists_feed_item: true,
        });
        const messages = await owner<{ conversation_id: string }[]>`
          SELECT conversation_id::text FROM chat_messages ORDER BY conversation_id
        `;
        expect(messages.map((m) => m.conversation_id)).toEqual([
          TOOL_CONVERSATION,
          PLAN_CONVERSATION,
        ]);
      } finally {
        await owner.end({ timeout: 5 });
      }
    },
    300_000
  );

  itLive(
    'jobGrantsAreExactlyTheListedOnes (AWM-001 AC-3)',
    async () => {
      const ownerUrl = await prepareDb(stageMigrationsThrough(53));
      const owner = createSql(ownerUrl);
      const app = createSql(toAppRoleDatabaseUrl(ownerUrl));
      try {
        await insertDueRows(owner);
        const privilegesBefore = await privileges(owner);
        const contentsBefore = await contents(owner);

        const mig = await applyMigrations({
          databaseUrl: ownerUrl,
          migrationsDir: stageMigrationsThrough(54),
        });
        expect(mig.ok, mig.errors.join('; ')).toBe(true);
        expect(mig.migrationsApplied).toEqual([GRANTS_FILE]);
        const grantEntry = () =>
          owner`SELECT * FROM drizzle_migrations WHERE hash = ${GRANTS_FILE}`;
        const entry = await grantEntry();
        expect(entry).toHaveLength(1);

        const privilegesAfter = await privileges(owner);
        const added = privilegesAfter.filter((p) => !privilegesBefore.includes(p));
        writeEvidence('awm001-added-grants.json', added);
        expect(added).toEqual(JOB_GRANTS);
        expect(privilegesBefore.filter((p) => !privilegesAfter.includes(p))).toEqual([]);
        expect(await contents(owner)).toEqual(contentsBefore);

        await owner.unsafe(readFileSync(join(MIGRATIONS_DIR, GRANTS_FILE), 'utf8'));
        expect(await grantEntry()).toEqual(entry);
        expect(await privileges(owner)).toEqual(privilegesAfter);
        expect(await contents(owner)).toEqual(contentsBefore);

        await expect(app`CREATE TABLE awm001_probe (id int)`).rejects.toMatchObject({
          code: '42501',
        });
      } finally {
        await app.end({ timeout: 5 });
        await owner.end({ timeout: 5 });
      }
    },
    300_000
  );
});
