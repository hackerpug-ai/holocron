/**
 * FIX-GATE06-5 — `holo seed:e2e --reset` truncates only what the e2e seed owns.
 *
 * The web-client e2e seed shares holocron_nonprod with Fulcrum's mission
 * runtime. The old reset truncated every public table, so each web-client run
 * erased another PRD's mission_* rows (real incident, 2026-09-12 21:16:47Z).
 *
 * Hermetic by construction: the test initdb's its OWN Postgres cluster on a
 * free loopback port and points every child process at it. Neither the test
 * nor an orphaned child can reach the database DATABASE_URL names.
 *
 * Real entrypoints only — no hand-written Fulcrum or mission SQL:
 *   - bun packages/platform/src/cli/holo.ts db:migrate --json
 *   - bun packages/platform/src/cli/holo.ts fulcrum '<question>' --json
 *     (empty corpus → a failed mission_runs row + MISSION_RETRIEVE_EMPTY)
 *   - bun packages/platform/src/cli/holo.ts seed:e2e --reset --json
 *
 * Run (PG_BIN defaults to Homebrew postgresql@18, then PATH):
 *   PLATFORM_IT=1 pnpm vitest run --project integration \
 *     packages/platform/tests/integration/seed-e2e-reset-scope.test.ts
 */

import { execFile, spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createSql, type Sql } from '../../src/db/client.ts';

const execFileAsync = promisify(execFile);

const TIMEOUT = 300_000;
const HERE = import.meta.dirname;
const REPO_ROOT = resolve(HERE, '../../../..');
const HOLO_TS = resolve(HERE, '../../src/cli/holo.ts');
const FULCRUM_QUESTION =
  'Assess whether usage-based AI support automation can sustain 70% gross margin';

/**
 * The tables seedE2eDatabase writes, listed independently of the implementation
 * so a table quietly added to the seed's owned list cannot make this test pass.
 */
const SEED_WRITTEN_TABLES = [
  'assimilation_sessions',
  'chat_messages',
  'citations',
  'conversations',
  'creator_profiles',
  'document_assets',
  'documents',
  'feed_items',
  'file_objects',
  'improvement_requests',
  'research_iterations',
  'research_sessions',
  'subscription_content',
  'subscription_sources',
  'whats_new_reports',
];

const HOMEBREW_PG18_BIN = '/opt/homebrew/opt/postgresql@18/bin';
const PG_BIN = process.env.PG_BIN ?? (existsSync(HOMEBREW_PG18_BIN) ? HOMEBREW_PG18_BIN : '');
const pgTool = (name: string) => (PG_BIN ? join(PG_BIN, name) : name);

let clusterRoot = '';
let pgdata = '';
let databaseUrl = '';
let sql: Sql;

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

function runPg(tool: string, args: string[]): void {
  const r = spawnSync(pgTool(tool), args, { encoding: 'utf8' });
  if (r.status !== 0) {
    throw new Error(`${tool} ${args.join(' ')} failed (${r.status}): ${r.stderr || r.error}`);
  }
}

async function runHolo(args: string[]): Promise<{ code: number; stdout: string; stderr: string }> {
  try {
    const r = await execFileAsync('bun', [HOLO_TS, ...args], {
      cwd: REPO_ROOT,
      env: {
        ...process.env,
        DATABASE_URL: databaseUrl,
        DATABASE_URL_OWNER: databaseUrl,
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

async function seedReset(): Promise<{
  ok: boolean;
  documents: number;
  document_assets: number;
  errors: string[];
}> {
  const run = await runHolo(['seed:e2e', '--reset', '--json']);
  expect(run.code, `seed:e2e exit\n${run.stderr}`).toBe(0);
  return JSON.parse(run.stdout);
}

async function countAll(): Promise<Record<string, number>> {
  const tables = await sql<{ relname: string }[]>`
    SELECT c.relname
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND c.relkind = 'r'
    ORDER BY c.relname
  `;
  const out: Record<string, number> = {};
  for (const { relname } of tables) {
    const rows = await sql.unsafe<{ n: number }[]>(
      `SELECT count(*)::int AS n FROM public."${relname}"`
    );
    out[relname] = rows[0]?.n ?? -1;
  }
  return out;
}

/** Seed-written tables plus every table that references one, transitively. */
async function ownedSet(): Promise<Set<string>> {
  const rows = await sql<{ relname: string }[]>`
    WITH RECURSIVE owned(oid) AS (
      SELECT c.oid
      FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public' AND c.relname IN ${sql(SEED_WRITTEN_TABLES)}
      UNION
      SELECT con.conrelid
      FROM pg_constraint con
      JOIN owned o ON con.confrelid = o.oid
      WHERE con.contype = 'f'
    )
    SELECT c.relname FROM owned o JOIN pg_class c ON c.oid = o.oid
  `;
  return new Set(rows.map((r) => r.relname));
}

beforeAll(async () => {
  if (process.env.PLATFORM_IT !== '1') {
    throw new Error('seed-e2e-reset-scope requires PLATFORM_IT=1 (no mocks / no skip)');
  }
  clusterRoot = mkdtempSync(join(tmpdir(), 'seed-reset-scope-'));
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

  const admin = createSql(`postgres://postgres@127.0.0.1:${port}/postgres`, { max: 1 });
  try {
    await admin.unsafe('CREATE DATABASE holocron_nonprod');
  } finally {
    await admin.end({ timeout: 5 }).catch(() => undefined);
  }
  databaseUrl = `postgres://postgres@127.0.0.1:${port}/holocron_nonprod`;
  sql = createSql(databaseUrl, { max: 2 });

  const migrate = await runHolo(['db:migrate', '--json']);
  expect(migrate.code, `db:migrate exit\n${migrate.stderr}`).toBe(0);
  expect(JSON.parse(migrate.stdout).ok, 'db:migrate ok').toBe(true);
}, TIMEOUT);

afterAll(async () => {
  await sql?.end({ timeout: 5 }).catch(() => undefined);
  if (pgdata && existsSync(pgdata)) {
    spawnSync(pgTool('pg_ctl'), ['-D', pgdata, '-m', 'fast', '-w', 'stop']);
  }
  if (clusterRoot) rmSync(clusterRoot, { recursive: true, force: true });
});

describe('FIX-GATE06-5 seed:e2e --reset leaves tables it does not own untouched', () => {
  it(
    'AC-4: Fulcrum mission rows survive the reset; only seed-owned tables lose rows',
    async () => {
      const first = await seedReset();
      expect(first.ok, first.errors.join('\n')).toBe(true);

      const fulcrum = await runHolo(['fulcrum', FULCRUM_QUESTION, '--json']);
      expect(fulcrum.code, `fulcrum exit\n${fulcrum.stderr}`).toBe(1);
      expect(JSON.parse(fulcrum.stdout).code).toBe('MISSION_RETRIEVE_EMPTY');

      // A web-client document created between runs belongs to the owned set.
      const strayDocumentId = randomUUID();
      await sql`
        INSERT INTO documents (id, title, content, status)
        VALUES (${strayDocumentId}, 'FIX-GATE06-5 stray document', 'created between seeds', 'published')
      `;

      const before = await countAll();
      expect(before.mission_runs, 'fulcrum CLI recorded a mission run').toBeGreaterThanOrEqual(1);
      expect(before.mission_events, 'fulcrum CLI recorded mission events').toBeGreaterThanOrEqual(
        1
      );

      const second = await seedReset();
      expect(second.ok, second.errors.join('\n')).toBe(true);
      expect(second.documents).toBe(19);
      expect(second.document_assets).toBe(6);

      const after = await countAll();
      const owned = await ownedSet();
      expect(owned.has('documents')).toBe(true);
      expect(owned.has('mission_runs')).toBe(false);

      const lostOutsideOwned = Object.fromEntries(
        Object.keys(before)
          .filter((t) => !owned.has(t) && (after[t] ?? 0) < (before[t] ?? 0))
          .map((t) => [t, { before: before[t], after: after[t] }])
      );
      console.log(
        `AC-4 evidence: ${JSON.stringify({ lostOutsideOwned, owned: [...owned].sort(), before, after })}`
      );

      expect(lostOutsideOwned, 'tables outside the owned set that lost rows').toEqual({});
      expect(after.mission_runs).toBe(before.mission_runs);
      expect(after.mission_events).toBe(before.mission_events);
      const stray = await sql<{ n: number }[]>`
        SELECT count(*)::int AS n FROM documents WHERE id = ${strayDocumentId}
      `;
      expect(stray[0]?.n, 'stray web-client document is gone after --reset').toBe(0);
    },
    TIMEOUT
  );
});
