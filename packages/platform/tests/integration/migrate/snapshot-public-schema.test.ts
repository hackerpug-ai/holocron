/**
 * MOVE-004 — the snapshot's schema pass SELECTS `public`, so the objects that
 * belong to no schema at all leave with the source's other schemas.
 *
 * The old system's Postgres holds five non-system schemas — `public`, `zero`,
 * `zero_0`, `zero_0/cdc` and `zero_0/cvr` — and its sync engine also installs a
 * DDL **event trigger**. An event trigger belongs to no schema, so a dump that
 * excluded the other schemas by name (`-N zero_0`) still carried
 * `CREATE EVENT TRIGGER … EXECUTE FUNCTION zero_0.ddl_capture()`, and the
 * restore aborted with `schema "zero_0" does not exist`. Gate step 6 of sprint
 * 04 failed on exactly that, twice, byte-identically.
 *
 * This lane pins the fix against a real Postgres 18 cluster. A source built with
 * those five schemas, a table in each, the event trigger, a publication and the
 * `vector` extension produces a snapshot whose restore succeeds, whose restored
 * cluster holds the eight content tables and the `vector` extension, and whose
 * restored cluster holds none of the `zero` schemas and no event trigger.
 *
 * Gating (never a skip): without `PLATFORM_IT=1` the file throws its named
 * refusal at module load.
 *
 * Run (worktree root):
 *   PLATFORM_IT=1 pnpm vitest run --project integration \
 *     packages/platform/tests/integration/migrate/snapshot-public-schema.test.ts
 */
import { execFile } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import postgres from 'postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type LocalCluster, startCluster } from '../../../src/migrate/local-cluster.ts';
import {
  readSnapshotManifest,
  type SnapshotManifest,
} from '../../../src/migrate/snapshot-layout.ts';
import { openSource } from '../../../src/migrate/source.ts';
import { requirePlatformIt } from '../helpers/require-platform-it.ts';

requirePlatformIt('MOVE-004 MOVE-SNAPSHOT-PUBLIC-SCHEMA');

const execFileAsync = promisify(execFile);

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(HERE, '../../../../..');
/** The operator's own CLI, run exactly as the operator runs it: `bin/holo`. */
const HOLO = join(REPO_ROOT, 'bin', 'holo');

/** The eight content tables the snapshot copies. */
const CONTENT_TABLES = [
  'documents',
  'document_assets',
  'sources',
  'passages',
  'citations',
  'file_objects',
  'conversations',
  'chat_messages',
] as const;

/** The four schemas the old system's queue backend and sync engine own. */
const FOREIGN_SCHEMAS = ['zero', 'zero_0', 'zero_0/cdc', 'zero_0/cvr'] as const;

/** The two documents the source holds, so a copied row is a copied row. */
const SOURCE_DOCUMENTS = 2;

/** How long the private cluster may take to initdb and start. */
const CLUSTER_TIMEOUT_MS = 300_000;
/** One snapshot, including the runner's own 30-second writer watch. */
const TEST_TIMEOUT_MS = 900_000;

/**
 * The source, statement by statement.
 *
 * The eight content tables carry the columns the runner counts on the restored
 * cluster (`documents.content`, `documents.share_token`, `documents.is_public`,
 * `passages.text`, `file_objects.byte_size`), and `documents.embedding` is a
 * `vector(3)` column so the `vector` extension has to survive the copy for the
 * schema to restore at all. `queue_jobs` is the one table that stays behind, and
 * the four foreign schemas hold a table each so a leaked schema is visible.
 */
const SOURCE_STATEMENTS: readonly string[] = [
  'create extension if not exists vector',
  'create schema zero',
  'create schema zero_0',
  'create schema "zero_0/cdc"',
  'create schema "zero_0/cvr"',
  `create table public.documents (
     id uuid primary key default uuidv7(),
     content text,
     share_token text,
     is_public boolean,
     embedding vector(3)
   )`,
  'create table public.document_assets (id uuid primary key default uuidv7())',
  'create table public.sources (id uuid primary key default uuidv7())',
  'create table public.passages (id uuid primary key default uuidv7(), text text)',
  'create table public.citations (id uuid primary key default uuidv7())',
  `create table public.file_objects (
     id uuid primary key default uuidv7(),
     content_hash text,
     byte_size bigint,
     original_name text
   )`,
  'create table public.conversations (id uuid primary key default uuidv7())',
  'create table public.chat_messages (id uuid primary key default uuidv7())',
  'create table public.queue_jobs (id int primary key)',
  'create table zero.thing (id int)',
  'create table zero_0.thing (id int)',
  'create table "zero_0/cdc".thing (id int)',
  'create table "zero_0/cvr".thing (id int)',
  `create function zero_0.ddl_capture() returns event_trigger language plpgsql as $$
   begin
     raise notice 'Emitted zero_0 ddlStart for %', tg_tag;
   end;
   $$`,
  'create event trigger zero_0_ddl on ddl_command_end execute function zero_0.ddl_capture()',
  'create publication zero_pub for all tables',
  `insert into public.documents (content, share_token, is_public, embedding)
     values ('the first document', 'tok-live', true, '[1,2,3]'),
            ('the second document', 'tok-withdrawn', false, '[4,5,6]')`,
  `insert into public.passages (text) values ('a passage'), ('another passage')`,
];

let runDir = '';
let snapDir = '';
let sourceUrl = '';
let cluster: LocalCluster | null = null;

/** Print one line of evidence straight to the terminal. */
function witness(line: string): void {
  process.stdout.write(`${line}\n`);
}

/** Run `bin/holo …` exactly as the operator does, capturing both streams. */
async function holo(
  args: readonly string[],
  timeoutMs = 180_000
): Promise<{ code: number; stdout: string; stderr: string }> {
  try {
    const result = await execFileAsync(HOLO, [...args], {
      cwd: REPO_ROOT,
      timeout: timeoutMs,
      maxBuffer: 64 * 1024 * 1024,
    });
    return { code: 0, stdout: result.stdout, stderr: result.stderr };
  } catch (error) {
    const failure = error as { code?: unknown; stdout?: string; stderr?: string };
    return {
      code: typeof failure.code === 'number' ? failure.code : -1,
      stdout: failure.stdout ?? '',
      stderr: failure.stderr ?? '',
    };
  }
}

beforeAll(async () => {
  runDir = mkdtempSync(join(tmpdir(), 'move-004-public-schema-'));
  snapDir = join(runDir, 'snap');
  mkdirSync(join(runDir, 'blobs'), { recursive: true });

  cluster = await startCluster(join(runDir, 'source-pg'));
  const database = `holocron_test_public_schema_${process.pid.toString(36)}`;
  const admin = postgres(cluster.url, { max: 1, prepare: false, onnotice: () => {} });
  try {
    await admin.unsafe(`CREATE DATABASE "${database}"`);
  } finally {
    await admin.end({ timeout: 5 }).catch(() => undefined);
  }
  sourceUrl = `${cluster.url.slice(0, cluster.url.lastIndexOf('/'))}/${database}`;

  const sql = postgres(sourceUrl, { max: 1, prepare: false, onnotice: () => {} });
  try {
    for (const statement of SOURCE_STATEMENTS) await sql.unsafe(statement);
  } finally {
    await sql.end({ timeout: 5 }).catch(() => undefined);
  }
}, CLUSTER_TIMEOUT_MS);

afterAll(async () => {
  await cluster?.stop();
  if (runDir.length > 0) rmSync(runDir, { recursive: true, force: true });
}, TEST_TIMEOUT_MS);

describe('MOVE-SNAPSHOT-PUBLIC-SCHEMA', () => {
  it(
    'AC-1: a source with the sync engine’s five schemas snapshots and restores, and the copy holds only public',
    async () => {
      const result = await holo(
        [
          'migrate',
          'snapshot',
          '--source',
          sourceUrl,
          '--blobs',
          join(runDir, 'blobs'),
          '--to',
          snapDir,
        ],
        TEST_TIMEOUT_MS
      );
      witness(`[snapshot] exit ${String(result.code)}\n${result.stdout}${result.stderr}`);

      // The defect this lane pins: the restore aborted with
      // `schema "zero_0" does not exist` and the runner removed the directory.
      expect(result.stderr, 'the restore does not abort on a missing schema').not.toContain(
        'does not exist'
      );
      expect(result.code, 'the snapshot exits 0').toBe(0);
      expect(result.stdout, 'the ready line names the absolute directory').toContain(
        `snapshot ready: ${snapDir} (dataset fixture)`
      );
      expect(result.stdout, 'the copied document count is printed').toContain(
        `documents ${String(SOURCE_DOCUMENTS)}`
      );

      const restored = await openSource(snapDir);
      try {
        // ── The eight content tables are there, with the source's rows.
        const tables = await restored.query<{ relname: string }>(
          `select c.relname::text as relname
             from pg_class c
             join pg_namespace n on n.oid = c.relnamespace
            where n.nspname = 'public' and c.relkind = 'r'
            order by c.relname`
        );
        const present = tables.map((row) => String(row.relname));
        witness(`[restored] public tables: ${present.join(', ')}`);
        expect(present, 'the restored cluster holds exactly the eight content tables').toEqual(
          [...CONTENT_TABLES].sort()
        );

        const documents = await restored.query<{ n: string }>(
          'select count(*)::bigint as n from public.documents'
        );
        expect(Number(documents[0]?.n ?? -1), 'the copied rows are the source’s rows').toBe(
          SOURCE_DOCUMENTS
        );

        // ── None of the sync engine's schemas came with it.
        const schemas = await restored.query<{ nspname: string }>(
          `select nspname::text as nspname
             from pg_namespace
            where nspname not like 'pg\\_%' and nspname <> 'information_schema'
            order by nspname`
        );
        const names = schemas.map((row) => String(row.nspname));
        witness(`[restored] schemas: ${names.join(', ')}`);
        expect(names, 'the restored cluster holds only public').toEqual(['public']);
        for (const schema of FOREIGN_SCHEMAS) {
          expect(names, `the restored cluster holds no ${schema} schema`).not.toContain(schema);
        }

        // ── The event trigger that carried the reference is gone with them.
        const triggers = await restored.query<{ evtname: string }>(
          'select evtname::text as evtname from pg_event_trigger order by evtname'
        );
        witness(
          `[restored] event triggers: ${triggers.map((r) => r.evtname).join(', ') || '(none)'}`
        );
        expect(triggers, 'the restored cluster holds no event trigger').toHaveLength(0);

        // ── The extension the copied tables are declared with survived.
        const extensions = await restored.query<{ extname: string }>(
          'select extname::text as extname from pg_extension order by extname'
        );
        const installed = extensions.map((row) => String(row.extname));
        witness(`[restored] extensions: ${installed.join(', ')}`);
        expect(installed, 'the restored cluster holds the vector extension').toContain('vector');
      } finally {
        await restored.close();
      }

      // ── The manifest still names the table it left behind.
      const manifest: SnapshotManifest = readSnapshotManifest(snapDir);
      witness(`[manifest] stays=${JSON.stringify(manifest.stays.map((stay) => stay.name))}`);
      const stay = manifest.stays.find((entry) => entry.name === 'queue_jobs');
      expect(stay, 'the manifest lists queue_jobs as staying behind').toBeDefined();
      expect(stay?.reason, 'queue_jobs carries a one-line reason').toContain('queue bookkeeping');
      expect(
        manifest.tables.map((table) => table.name).sort(),
        'the manifest records the eight copied tables'
      ).toEqual([...CONTENT_TABLES].sort());
    },
    TEST_TIMEOUT_MS
  );
});
