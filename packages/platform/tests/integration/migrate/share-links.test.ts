/**
 * SHR-001 — the share-link check names every link that did not reach the new
 * archive unchanged, not just an equal count.
 *
 * Two real stores, never a row list written here:
 *
 *   - the source is a run-scoped scratch database on sprint 04's private
 *     Postgres 18 cluster at 127.0.0.1:55404 (`/tmp/holocron-s04-pg`), built by
 *     the platform's own `applyMigrations`, so the comparison reads the device's
 *     real `documents` table (uuid ids, boolean `is_public`);
 *   - the destination is a run-scoped local D1 from the archive harness's
 *     `createLocalArchive()` (the archive's own 0001-0003 migrations), written
 *     and drifted only through the pinned `wrangler d1 execute --local
 *     --persist-to`, so the comparison reads the SQLite dialect the archive
 *     really runs (TEXT ids, INTEGER `is_public`).
 *
 * Each case prints its comparison object as one JSON line, which is the
 * evidence. No seeded token is ever printed in full: every token a difference
 * carries is its first 8 characters and `…`, 9 characters in all.
 *
 * Run (worktree root):
 *   PLATFORM_IT=1 pnpm vitest run --project integration \
 *     packages/platform/tests/integration/migrate/share-links.test.ts
 */
import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, rmSync } from 'node:fs';
import { createConnection } from 'node:net';
import { join, resolve } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createLocalArchive } from '../../../../archive/tests/harness/door-harness.ts';
import { type D1Row, d1Rows } from '../../../../archive/tests/harness/holo-cli.ts';
import { createSql, type Sql } from '../../../src/db/client.ts';
import { applyMigrations } from '../../../src/db/migrate.ts';
import {
  compareShareLinks,
  DESTINATION_SHARE_LINKS_SQL,
  type ShareLinkDifference,
  type ShareLinkRow,
  SOURCE_SHARE_LINKS_SQL,
} from '../../../src/migrate/share-links.ts';

const PLATFORM_IT = process.env.PLATFORM_IT === '1';

// ─── the lane's private universe ─────────────────────────────────────────────

const LANE_HOST = '127.0.0.1';
/** SPRINT.md's private Postgres 18 cluster for sprint 04. */
const PG_PORT = 55404;
const PG_ROOT = '/tmp/holocron-s04-pg';
const PG_DATA = join(PG_ROOT, 'data');
const PG_LOG = join(PG_ROOT, 'pg.log');
const BOOTSTRAP_LOCK = '/tmp/holocron-s04-pg.bootstrap.lock';
const PG18 = process.env.PG18 ?? '/opt/homebrew/opt/postgresql@18/bin';

/** Run-scoped, so two runs of this file never collide on one cluster. */
const RUN = randomUUID().replace(/-/g, '').slice(0, 10);
const SCRATCH_DB = `holocron_shr001_${RUN}`;
const SCRATCH_URL = `postgres://${LANE_HOST}:${PG_PORT}/${SCRATCH_DB}`;

const HERE = import.meta.dirname;
const ARCHIVE_DIR = resolve(HERE, '../../../../archive');
const REPO_ROOT = resolve(HERE, '../../../../..');
const D1_BINDING = 'DB';
const D1_TIMEOUT_MS = 60_000;
const SEEDED_AT = '2026-11-04T00:00:00.000Z';

// ─── the world: 7 documents, 5 of them holding a share link ──────────────────

/**
 * One seeded document, present on both sides with the same id.
 *
 * `token` is NULL for the two documents nothing holds a link to: on the device
 * an unshare sets `share_token` to NULL (`executor.ts:1997`), so a withdrawn
 * link leaves no row to carry.
 */
interface SeedDocument {
  readonly id: string;
  readonly title: string;
  readonly token: string | null;
  readonly live: boolean;
}

/**
 * Three live links whose token is a bare uuid — the form 60 of the device's 72
 * links use. A token is never its document's own id: a difference prints
 * `document_id` in full, so a token equal to its id would leak through the very
 * field that has to stay clear of it.
 */
const FIRST_DOC_ID = randomUUID();
const FIRST_TOKEN = randomUUID();
const SECOND_DOC_ID = randomUUID();
const SECOND_TOKEN = randomUUID();
const THIRD_DOC_ID = randomUUID();
const THIRD_TOKEN = randomUUID();
/** The one live link whose token carries the `mcp-` prefix. */
const MCP_DOC_ID = randomUUID();
/** The one document kept private while still holding a token. */
const PRIVATE_DOC_ID = randomUUID();
const PRIVATE_TOKEN = randomUUID();
/** Two documents nothing holds a link to. */
const NEVER_SHARED_ID = randomUUID();
const PUBLISHED_UNSHARED_ID = randomUUID();

const MCP_TOKEN = `mcp-${randomUUID()}`;
const REMINTED_MCP_TOKEN = `mcp-${randomUUID()}`;
/** An 8th destination document holding a live token no source row holds. */
const EXTRA_DESTINATION_ID = randomUUID();

const SEED: readonly SeedDocument[] = [
  { id: FIRST_DOC_ID, title: 'Glacier survey', token: FIRST_TOKEN, live: true },
  { id: SECOND_DOC_ID, title: 'Fjord depth', token: SECOND_TOKEN, live: true },
  { id: THIRD_DOC_ID, title: 'Meltwater', token: THIRD_TOKEN, live: true },
  { id: MCP_DOC_ID, title: 'Door draft', token: MCP_TOKEN, live: true },
  { id: PRIVATE_DOC_ID, title: 'Unlisted notes', token: PRIVATE_TOKEN, live: false },
  { id: NEVER_SHARED_ID, title: 'Never shared', token: null, live: false },
  { id: PUBLISHED_UNSHARED_ID, title: 'Published, unshared', token: null, live: true },
];

/** The 5 tokens in circulation. None of them may be printed in full. */
const SEEDED_TOKENS: readonly string[] = SEED.flatMap((doc) =>
  doc.token === null ? [] : [doc.token]
);

/**
 * Differences in document-id order.
 *
 * The comparison walks the rows in the order a store returned them, and both
 * statements order by id, so a case must not depend on the order its own seed
 * happened to list documents in.
 */
function sortedByDocument(rows: readonly ShareLinkDifference[]): ShareLinkDifference[] {
  return [...rows].sort((a, b) => a.document_id.localeCompare(b.document_id));
}

// ─── observation ─────────────────────────────────────────────────────────────

/**
 * Prints one case as a single JSON line and returns the line, so a case can
 * also prove that no seeded token appears in what it printed. Callers pass the
 * comparison object only; nothing here ever receives a full token.
 *
 * Written to stdout rather than through `console.log`: the default reporter
 * drops console output from a test that passed, and this line IS the case's
 * evidence, so it has to be in the log the gate's own command produces.
 */
function observe(label: string, payload: unknown): string {
  const line = JSON.stringify(payload);
  process.stdout.write(`[SHR-001] ${label} ${line}\n`);
  return line;
}

// ─── the private cluster ─────────────────────────────────────────────────────

function portOpen(port: number, host = LANE_HOST, timeoutMs = 750): Promise<boolean> {
  return new Promise((resolveOpen) => {
    const socket = createConnection({ host, port });
    const done = (open: boolean) => {
      socket.destroy();
      resolveOpen(open);
    };
    socket.setTimeout(timeoutMs, () => done(false));
    socket.once('connect', () => done(true));
    socket.once('error', () => done(false));
  });
}

function runPg(tool: string, args: string[]): void {
  const result = spawnSync(join(PG18, tool), args, { encoding: 'utf8' });
  if (result.status !== 0) {
    throw new Error(
      `${tool} ${args.join(' ')} failed (${String(result.status)}): ${result.stderr ?? result.error?.message ?? ''}`
    );
  }
}

/**
 * Brings up sprint 04's private Postgres 18 cluster if it is not already
 * listening (`initdb -A trust` at `/tmp/holocron-s04-pg`, then `pg_ctl start
 * -p 55404`). Idempotent; a mkdir lock keeps two runs from racing the bootstrap.
 */
async function ensurePrivateCluster(): Promise<void> {
  if (await portOpen(PG_PORT)) return;

  let holdLock = false;
  try {
    mkdirSync(BOOTSTRAP_LOCK);
    holdLock = true;
  } catch {
    holdLock = false;
  }
  if (holdLock) {
    try {
      mkdirSync(PG_ROOT, { recursive: true });
      if (!existsSync(PG_DATA)) {
        runPg('initdb', ['-D', PG_DATA, '-U', process.env.USER ?? 'postgres', '-A', 'trust']);
      }
      const status = spawnSync(join(PG18, 'pg_ctl'), ['-D', PG_DATA, 'status'], {
        encoding: 'utf8',
      });
      if (status.status !== 0) {
        runPg('pg_ctl', [
          '-D',
          PG_DATA,
          '-o',
          `-p ${PG_PORT} -k ${PG_ROOT}`,
          '-l',
          PG_LOG,
          '-w',
          'start',
        ]);
      }
    } finally {
      rmSync(BOOTSTRAP_LOCK, { recursive: true, force: true });
    }
  }

  const deadline = Date.now() + 60_000;
  while (Date.now() < deadline) {
    if (await portOpen(PG_PORT)) return;
    await new Promise((resolveWait) => setTimeout(resolveWait, 250));
  }
  throw new Error(
    `SHR-001: the private Postgres 18 cluster at ${LANE_HOST}:${PG_PORT} did not come up (SPRINT.md gate step 2)`
  );
}

function assertScratchDatabaseName(): void {
  if (
    !/^[a-z0-9_]+$/.test(SCRATCH_DB) ||
    SCRATCH_DB === 'holocron_nonprod' ||
    SCRATCH_DB === 'holocron' ||
    SCRATCH_DB === 'postgres'
  ) {
    throw new Error(`refusing scratch database name ${SCRATCH_DB}`);
  }
}

function adminUrl(url: string): string {
  const parsed = new URL(url);
  parsed.pathname = '/postgres';
  return parsed.toString();
}

async function createScratchDatabase(): Promise<void> {
  assertScratchDatabaseName();
  const admin = createSql(adminUrl(SCRATCH_URL), { max: 1 });
  try {
    await admin.unsafe(`CREATE DATABASE ${SCRATCH_DB}`);
  } finally {
    await admin.end({ timeout: 5 }).catch(() => undefined);
  }
}

async function dropScratchDatabase(): Promise<void> {
  assertScratchDatabaseName();
  const admin = createSql(adminUrl(SCRATCH_URL), { max: 1 });
  try {
    await admin.unsafe(
      `SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = '${SCRATCH_DB}' AND pid <> pg_backend_pid()`
    );
    await admin.unsafe(`DROP DATABASE IF EXISTS ${SCRATCH_DB}`);
  } finally {
    await admin.end({ timeout: 5 }).catch(() => undefined);
  }
}

// ─── the destination D1, written only through the pinned wrangler ────────────

/** The pinned wrangler: the package's own install, or the workspace-hoisted one. */
function wranglerBin(): string {
  const local = join(ARCHIVE_DIR, 'node_modules', '.bin', 'wrangler');
  return existsSync(local) ? local : join(REPO_ROOT, 'node_modules', '.bin', 'wrangler');
}

/** A SQL string literal with single quotes doubled, so a seed cannot be injected. */
function sqlText(value: string): string {
  return `'${value.replace(/'/g, "''")}'`;
}

/**
 * Runs one write against the case's local D1 through the pinned CLI.
 *
 * `--local --persist-to` is not optional: the top-level D1 binding names the
 * production database `holocron-archive`, so a statement without them would
 * leave this machine. It throws with the CLI's own words on a non-zero exit or
 * `"success": false`, so a seed that did not land can never look like a pass.
 */
function d1Write(persistTo: string, sql: string): void {
  const answer = spawnSync(
    wranglerBin(),
    ['d1', 'execute', D1_BINDING, '--local', '--persist-to', persistTo, '--json', '--command', sql],
    {
      cwd: ARCHIVE_DIR,
      encoding: 'utf8',
      env: { ...process.env, CI: '1', WRANGLER_SEND_METRICS: 'false' },
      timeout: D1_TIMEOUT_MS,
    }
  );
  const output = `${answer.stdout ?? ''}${answer.stderr ?? ''}${answer.error?.message ?? ''}`;
  if (answer.status !== 0) {
    throw new Error(`wrangler d1 execute exited ${String(answer.status)} for ${sql}\n${output}`);
  }
  if (/"success"\s*:\s*false/.test(output)) {
    throw new Error(`wrangler d1 execute reported a failure for ${sql}\n${output}`);
  }
}

/** One `CASE id WHEN … THEN … END` per column, so a whole restore is one statement. */
function restoreCases(): { token: string; live: string } {
  const token = SEED.map(
    (doc) => `WHEN ${sqlText(doc.id)} THEN ${doc.token === null ? 'NULL' : sqlText(doc.token)}`
  ).join(' ');
  const live = SEED.map((doc) => `WHEN ${sqlText(doc.id)} THEN ${doc.live ? 1 : 0}`).join(' ');
  return {
    token: `CASE id ${token} END`,
    live: `CASE id ${live} END`,
  };
}

const SEEDED_ID_LIST = SEED.map((doc) => sqlText(doc.id)).join(', ');

/** Seeds the same 7 ids, the same 5 tokens byte for byte, live on the same 4. */
function seedDestination(persistTo: string): void {
  const values = SEED.map(
    (doc) =>
      `(${sqlText(doc.id)}, ${sqlText(doc.title)}, ${
        doc.token === null ? 'NULL' : sqlText(doc.token)
      }, ${doc.live ? 1 : 0}, ${sqlText(SEEDED_AT)})`
  ).join(', ');
  d1Write(
    persistTo,
    `INSERT INTO documents (id, title, share_token, is_public, created_at) VALUES ${values}`
  );
}

/**
 * Every seeded row back to its start value, and the 8th document gone.
 *
 * Tokens are cleared first: the archive keeps a unique index on every non-null
 * token, so re-assigning two swapped tokens row by row would collide midway.
 */
function writeBackDestination(persistTo: string): void {
  d1Write(persistTo, `UPDATE documents SET share_token = NULL WHERE id IN (${SEEDED_ID_LIST})`);
  const cases = restoreCases();
  d1Write(
    persistTo,
    `UPDATE documents SET share_token = ${cases.token}, is_public = ${cases.live} WHERE id IN (${SEEDED_ID_LIST})`
  );
  d1Write(persistTo, `DELETE FROM documents WHERE id = ${sqlText(EXTRA_DESTINATION_ID)}`);
}

/** Puts one seeded row back after a case deleted it. */
function restoreDeletedDestination(persistTo: string, id: string): void {
  const doc = SEED.find((candidate) => candidate.id === id);
  if (doc === undefined) throw new Error(`no seeded document ${id}`);
  d1Write(
    persistTo,
    `INSERT INTO documents (id, title, share_token, is_public, created_at) VALUES (${sqlText(
      doc.id
    )}, ${sqlText(doc.title)}, ${
      doc.token === null ? 'NULL' : sqlText(doc.token)
    }, ${doc.live ? 1 : 0}, ${sqlText(SEEDED_AT)})`
  );
}

// ─── narrowing what a store returned ────────────────────────────────────────

/**
 * Narrows the rows D1 returned into the comparison's row shape.
 *
 * This asserts what the store really handed back — D1 stores `is_public` as
 * INTEGER 0/1 and returns it that way — instead of casting, so a schema change
 * cannot slip through as a silent `live_state_changed` on every link.
 */
function linksFromD1(rows: readonly D1Row[]): ShareLinkRow[] {
  return rows.map((row) => {
    const { id, share_token, is_public } = row;
    if (typeof id !== 'string' || typeof share_token !== 'string') {
      throw new Error(
        `D1 returned a share-link row without string id/share_token; columns ${JSON.stringify(Object.keys(row))}`
      );
    }
    if (is_public !== 0 && is_public !== 1) {
      throw new Error(
        `D1 returned is_public ${String(is_public)} for ${id.slice(0, 8)}…; expected INTEGER 0 or 1`
      );
    }
    return { id, share_token, is_public };
  });
}

// ─── the lane ───────────────────────────────────────────────────────────────

describe('SHR-001', () => {
  let sql: Sql | undefined;
  let persistTo: string | undefined;
  let disposeArchive: (() => void) | undefined;
  let seeded = false;

  function db(): Sql {
    if (!sql) throw new Error('the scratch Postgres connection was not opened');
    return sql;
  }

  function runArchiveDir(): string {
    if (!persistTo) throw new Error('the run-scoped local archive was not created');
    return persistTo;
  }

  /** Reads both real stores: the source through postgres.js, the destination through wrangler. */
  async function readPair(): Promise<{ source: ShareLinkRow[]; destination: ShareLinkRow[] }> {
    const source = (await db().unsafe(SOURCE_SHARE_LINKS_SQL)) as unknown as ShareLinkRow[];
    const destination = linksFromD1(d1Rows(runArchiveDir(), DESTINATION_SHARE_LINKS_SQL));
    return { source, destination };
  }

  /** Reads both stores, compares, prints the object as one JSON line, asserts no full token. */
  async function compareNow(label: string) {
    const { source, destination } = await readPair();
    const comparison = compareShareLinks(source, destination);
    const printed = observe(label, comparison);
    for (const token of SEEDED_TOKENS) {
      expect(printed).not.toContain(token);
    }
    for (const difference of comparison.differences) {
      expect(difference.token).toHaveLength(9);
      expect(difference.token.endsWith('\u2026')).toBe(true);
    }
    return { comparison, printed, source, destination };
  }

  beforeAll(async () => {
    if (!PLATFORM_IT) {
      throw new Error(
        'PLATFORM_IT=1 required for this fail-closed integration lane — refusing skip-to-green'
      );
    }
    if (!existsSync(join(PG18, 'pg_ctl'))) {
      throw new Error(`SHR-001 needs Homebrew Postgres 18 at ${PG18}; it never skips`);
    }
    if (!existsSync(wranglerBin())) {
      throw new Error(`SHR-001 needs the pinned wrangler at ${wranglerBin()}; it never skips`);
    }

    await ensurePrivateCluster();
    await createScratchDatabase();

    try {
      const migrated = await applyMigrations({ databaseUrl: SCRATCH_URL });
      if (!migrated.ok) {
        throw new Error(
          `applyMigrations failed on ${SCRATCH_DB}: ${JSON.stringify(migrated.errors)}`
        );
      }

      sql = createSql(SCRATCH_URL, { max: 4 });
      for (const doc of SEED) {
        await db()`INSERT INTO documents (id, title, share_token, is_public)
          VALUES (${doc.id}::uuid, ${doc.title}, ${doc.token}, ${doc.live})`;
      }

      const archive = await createLocalArchive();
      persistTo = archive.persistTo;
      disposeArchive = archive.dispose;
      seedDestination(archive.persistTo);
      seeded = true;
      // Names the two stores this run actually read, so the log says which
      // services answered instead of leaving a reader to trust it.
      observe('stores', {
        postgres: `${SCRATCH_DB}@${LANE_HOST}:${PG_PORT}`,
        d1_local: archive.persistTo,
      });
    } catch (error) {
      await sql?.end({ timeout: 5 }).catch(() => undefined);
      sql = undefined;
      disposeArchive?.();
      disposeArchive = undefined;
      await dropScratchDatabase().catch(() => undefined);
      throw error;
    }
  });

  afterAll(async () => {
    await sql?.end({ timeout: 5 }).catch(() => undefined);
    sql = undefined;
    disposeArchive?.();
    disposeArchive = undefined;
    if (!seeded || !(await portOpen(PG_PORT))) return;
    await dropScratchDatabase();
  });

  it('SHR-001-CARRY — a link carried unchanged reads identical on both real stores', async () => {
    expect(SOURCE_SHARE_LINKS_SQL).toMatch(/^\s*SELECT\b/i);
    expect(SOURCE_SHARE_LINKS_SQL).toContain('id::text');
    expect(DESTINATION_SHARE_LINKS_SQL).toMatch(/^\s*SELECT\b/i);
    for (const statement of [SOURCE_SHARE_LINKS_SQL, DESTINATION_SHARE_LINKS_SQL]) {
      expect(statement).not.toMatch(/\b(INSERT|UPDATE|DELETE|DROP|ALTER|CREATE|REPLACE)\b/i);
    }

    const { comparison, source, destination } = await compareNow('carry');

    // The two dialects really differ: Postgres hands back a boolean, D1 an
    // integer. Normalizing them is what lets the 4 live links read identical
    // instead of `live_state_changed` with `identical` 1.
    expect(source).toHaveLength(5);
    expect(source.every((row) => typeof row.is_public === 'boolean')).toBe(true);
    expect(destination).toHaveLength(5);
    expect(destination.every((row) => row.is_public === 0 || row.is_public === 1)).toBe(true);

    expect(comparison).toEqual({
      source: 5,
      destination: 5,
      identical: 5,
      live: { source: 4, destination: 4 },
      differences: [],
      matches: true,
    });
  });

  it('SHR-001-DRIFT — a changed link is named by document and kind of change', async () => {
    const persist = runArchiveDir();

    // ① the `mcp-` link's token is re-minted on the destination only.
    d1Write(
      persist,
      `UPDATE documents SET share_token = ${sqlText(REMINTED_MCP_TOKEN)} WHERE id = ${sqlText(MCP_DOC_ID)}`
    );
    const reminted = await compareNow('token_changed');
    expect(reminted.comparison.source).toBe(5);
    expect(reminted.comparison.destination).toBe(5);
    expect(reminted.comparison.identical).toBe(4);
    expect(reminted.comparison.matches).toBe(false);
    expect(sortedByDocument(reminted.comparison.differences)).toEqual(
      sortedByDocument([
        {
          document_id: MCP_DOC_ID,
          token: `${REMINTED_MCP_TOKEN.slice(0, 8)}\u2026`,
          change: 'token_changed',
        },
      ])
    );
    writeBackDestination(persist);

    // ② one live link is made private on the destination only.
    const privatized = SECOND_DOC_ID;
    d1Write(persist, `UPDATE documents SET is_public = 0 WHERE id = ${sqlText(privatized)}`);
    const privated = await compareNow('live_state_changed');
    expect(privated.comparison.identical).toBe(4);
    expect(privated.comparison.live).toEqual({ source: 4, destination: 3 });
    expect(privated.comparison.matches).toBe(false);
    expect(sortedByDocument(privated.comparison.differences)).toEqual(
      sortedByDocument([
        {
          document_id: privatized,
          token: `${SECOND_TOKEN.slice(0, 8)}\u2026`,
          change: 'live_state_changed',
        },
      ])
    );
    writeBackDestination(persist);

    // ③ an 8th document holding a live token no source row holds.
    const extraToken = randomUUID();
    d1Write(
      persist,
      `INSERT INTO documents (id, title, share_token, is_public, created_at) VALUES (${sqlText(
        EXTRA_DESTINATION_ID
      )}, 'Carried by mistake', ${sqlText(extraToken)}, 1, ${sqlText(SEEDED_AT)})`
    );
    const extra = await compareNow('not_on_source');
    expect(extra.comparison.source).toBe(5);
    expect(extra.comparison.destination).toBe(6);
    expect(extra.comparison.matches).toBe(false);
    expect(sortedByDocument(extra.comparison.differences)).toEqual(
      sortedByDocument([
        {
          document_id: EXTRA_DESTINATION_ID,
          token: `${extraToken.slice(0, 8)}\u2026`,
          change: 'not_on_source',
        },
      ])
    );
    writeBackDestination(persist);

    // ④ two live links swap tokens on the destination only.
    const first = FIRST_DOC_ID;
    const third = THIRD_DOC_ID;
    d1Write(
      persist,
      `UPDATE documents SET share_token = ${sqlText(`shr001-swap-${RUN}`)} WHERE id = ${sqlText(first)}`
    );
    d1Write(
      persist,
      `UPDATE documents SET share_token = ${sqlText(FIRST_TOKEN)} WHERE id = ${sqlText(third)}`
    );
    d1Write(
      persist,
      `UPDATE documents SET share_token = ${sqlText(THIRD_TOKEN)} WHERE id = ${sqlText(first)}`
    );
    const swapped = await compareNow('other_document');
    expect(swapped.comparison.identical).toBe(3);
    expect(swapped.comparison.matches).toBe(false);
    expect(sortedByDocument(swapped.comparison.differences)).toEqual(
      sortedByDocument([
        {
          document_id: first,
          token: `${FIRST_TOKEN.slice(0, 8)}\u2026`,
          change: 'other_document',
        },
        {
          document_id: third,
          token: `${THIRD_TOKEN.slice(0, 8)}\u2026`,
          change: 'other_document',
        },
      ])
    );
    writeBackDestination(persist);

    // ⑤ a destination link is gone: the source holds it, the archive does not.
    d1Write(persist, `DELETE FROM documents WHERE id = ${sqlText(third)}`);
    const dropped = await compareNow('missing');
    expect(dropped.comparison.identical).toBe(4);
    expect(dropped.comparison.matches).toBe(false);
    expect(sortedByDocument(dropped.comparison.differences)).toEqual(
      sortedByDocument([
        {
          document_id: third,
          token: `${THIRD_TOKEN.slice(0, 8)}\u2026`,
          change: 'missing',
        },
      ])
    );

    // ⑥ every change written back: the original tokens and live states, the
    // deleted link restored, and the 8th document gone.
    writeBackDestination(persist);
    restoreDeletedDestination(persist, third);
    const writtenBack = await compareNow('written back');
    expect(writtenBack.comparison).toEqual({
      source: 5,
      destination: 5,
      identical: 5,
      live: { source: 4, destination: 4 },
      differences: [],
      matches: true,
    });
  });
});
