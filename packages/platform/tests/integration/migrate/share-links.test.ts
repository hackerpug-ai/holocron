/**
 * SHR-001 — the share-link check names every link that did not reach the new
 * archive unchanged, not just an equal count.
 *
 * FIX-RH-04B — a REAL transfer, never two stores seeded by hand:
 *
 *   1. the source is a run-scoped `holocron_test_shr001_<run>` database on a
 *      private loopback Postgres 18 cluster, created and migrated only through
 *      the candidate CLI (`bin/holo db:migrate`), then filled only by
 *      `bin/holo seed:e2e --share-links-fixture` — six documents, exactly five
 *      non-null tokens (four live, one private) and one document with none;
 *   2. the operator snapshot and export run against that source through
 *      `bin/holo migrate snapshot` and `bin/holo migrate export`;
 *   3. that verified bundle goes through the production D1 importer
 *      (`importExport` from `src/migrate/load/d1-import.ts`) over the pinned
 *      `wrangler d1 execute --local` transport, into an empty, migration-only
 *      local D1 (`createLocalArchive()` applies the archive's own migrations).
 *
 * Nothing on the destination is inserted by this test, and no source row is
 * written by SQL: the source rows come from the candidate fixture, the
 * destination rows from the production loader.
 *
 * Then each way a link can go wrong is made on the destination only — a
 * re-minted token, a live link made private, a token moved to another document,
 * a cleared link, and a token no source row holds — and each is named by
 * document id, change code, and the token's first eight characters plus `…`.
 * A full token is never printed, never put in a thrown error, and never written
 * to the artifact: every captured child stream passes through `redact()`.
 *
 * Run (worktree root):
 *   PLATFORM_IT=1 pnpm vitest run --project integration \
 *     packages/platform/tests/integration/migrate/share-links.test.ts \
 *     -t "SHR-001-CARRY"
 */
import { spawnSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createLocalArchive } from '../../../../archive/tests/harness/door-harness.ts';
import { type D1Row, d1Rows } from '../../../../archive/tests/harness/holo-cli.ts';
import { createSql, type Sql } from '../../../src/db/client.ts';
import type { CountSides } from '../../../src/migrate/counts.ts';
import type { CfApi, D1Statement } from '../../../src/migrate/load/cf-api.ts';
import { type ImportTarget, importExport } from '../../../src/migrate/load/d1-import.ts';
import { type LocalCluster, startCluster } from '../../../src/migrate/local-cluster.ts';
import { parityReasons, verdictLine } from '../../../src/migrate/parity.ts';
import {
  compareShareLinks,
  DESTINATION_SHARE_LINKS_SQL,
  type ShareLinkComparison,
  type ShareLinkDifference,
  type ShareLinkRow,
  SOURCE_SHARE_LINKS_SQL,
} from '../../../src/migrate/share-links.ts';
import { requirePlatformIt } from '../helpers/require-platform-it.ts';

requirePlatformIt('SHR-001 share-links');

// ─── the candidate checkout and the flow's registered artifact ───────────────

/** This file → migrate → integration → tests → platform → repo root. */
const HERE = import.meta.dirname;
const REPO_ROOT = resolve(HERE, '../../../../..');

/** The candidate CLI entrypoint; an inherited `HOLO_CLI` must not redirect it. */
const HOLO_TS = join(REPO_ROOT, 'packages/platform/src/cli/holo.ts');

/** The outcome's evidence root — the exact place `human-flows.json` registers. */
const EVIDENCE_ROOT = join(REPO_ROOT, '.tmp', 'oc-move-known-worked', 'e2e-evidence');

const FLOW_ID = 'FLOW-MIGR01-share-links-carried';

/** The operator CLI, run exactly as the operator runs it. */
const HOLO = join(REPO_ROOT, 'bin/holo');

/** The archive package's pinned wrangler and D1 binding. */
const ARCHIVE_DIR = join(REPO_ROOT, 'packages', 'archive');
const D1_BINDING = 'DB';

const CLI_TIMEOUT_MS = 180_000;
const SNAPSHOT_TIMEOUT_MS = 600_000;
const IMPORT_TIMEOUT_MS = 120_000;

/** Run-scoped, so two runs never collide on one cluster or one database. */
const RUN = randomUUID().replace(/-/g, '').slice(0, 10);
const SCRATCH_DB = `holocron_test_shr001_${RUN}`;
const WRONG_DB = `holocron_shr001_${RUN}`;
const DEFAULT_DB = `holocron_test_shr001default_${RUN}`;
const ZERO_DB = `holocron_test_shr001zero_${RUN}`;

/** A target outside loopback, in TEST-NET-1: if a run connected, it could not. */
const NON_LOOPBACK_URL = `postgres://192.0.2.1:55404/holocron_test_shr001_${RUN}`;

// ─── the candidate CLI environment ──────────────────────────────────────────

/** The archive D1 the production importer loads, over the pinned local CLI. */
const IMPORT_TARGET: ImportTarget = {
  label: 'local share-link D1',
  accountId: 'local',
  databaseId: 'local',
  databaseName: 'holocron_archive_local',
};

/**
 * The only environment any `bin/holo` child gets.
 *
 * `HOLO_CLI` is set AFTER the inherited values are spread, so a stale
 * `HOLO_CLI` cannot run another checkout's CLI through this one's wrapper.
 * `HOLO_PRIMARY_ROOT` and `HOLO_REPO_ROOT` are removed so the wrapper cannot be
 * sent looking for a primary checkout, and the libpq target variables are
 * removed so the fixture's URL is the connection Postgres would really open.
 */
function candidateCliEnv(overrides: NodeJS.ProcessEnv = {}): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...process.env, ...overrides };
  delete env.HOLO_PRIMARY_ROOT;
  delete env.HOLO_REPO_ROOT;
  for (const name of Object.keys(env)) {
    if (/^PG[A-Z]/.test(name)) delete env[name];
  }
  env.HOLO_CLI = HOLO_TS;
  return env;
}

/**
 * The environment every fixture command gets: the candidate CLI, no inherited
 * alternate roots, and the run-owned cluster's data directory as the ownership
 * binding the fixture guard requires.
 */
function fixtureTargetEnv(overrides: NodeJS.ProcessEnv = {}): NodeJS.ProcessEnv {
  return candidateCliEnv({
    HOLO_PRIVATE_PG_DATA_DIR: join(runDir, 'pg'),
    ...overrides,
  });
}

/** The one place a flow's evidence path is computed. */
function evidenceArtifact(flow: string): string {
  return join(EVIDENCE_ROOT, `${flow}.json`);
}

// ─── the lane's private universe ────────────────────────────────────────────

const LANE_HOST = '127.0.0.1';
/** A short token preview is the first eight characters and U+2026. */
const ELLIPSIS = '\u2026';
const TOKEN_PREVIEW = 8;

/**
 * Every seeded token, so no captured stream can leak one in full.
 *
 * The six deterministic fixture tokens are known before the seed runs, so even
 * an early seed diagnostic is scrubbed. Minted drift tokens are added as they
 * are created.
 */
const knownTokens: string[] = [
  'shr001-fixture-link-1',
  'shr001-fixture-link-2',
  'shr001-fixture-link-3',
  'shr001-fixture-link-4',
  'shr001-fixture-link-private',
];

/**
 * Any token-shaped string a scrubbed stream may still carry, and any
 * credentialed PostgreSQL URL. Both are replaced before text is printed or
 * thrown, including inside child-process diagnostics.
 */
const TOKEN_SHAPE = /shr001-[A-Za-z0-9][A-Za-z0-9-]{6,}/g;
const CREDENTIALED_URL = /postgres(?:ql)?:\/\/[^\s/@]+(?::[^\s/@]*)?@/gi;

/** Replaces every known token, token-shaped string and credentialed URL. */
function redact(text: string): string {
  let out = text;
  for (const token of knownTokens) {
    if (token.length > 0) out = out.split(token).join('<share token>');
  }
  out = out.replace(TOKEN_SHAPE, '<share token>');
  return out.replace(CREDENTIALED_URL, 'postgres://<credentials>@');
}

let runDir = '';
let cluster: LocalCluster | null = null;
let scratchUrl = '';
let blobDir = '';
let sql: Sql | undefined;
let disposeArchive: (() => void) | undefined;
let persistTo = '';
let snapshotDir = '';
let bundleDir = '';

/** `sha256(token)` — a comparison that fails without printing the token. */
function digest(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

function preview(token: string): string {
  return `${token.slice(0, TOKEN_PREVIEW)}${ELLIPSIS}`;
}

/** One `bin/holo` call: argv, pinned env, exit code, both sanitized streams. */
type HoloRun = { readonly status: number; readonly stdout: string; readonly stderr: string };

function runHolo(
  args: readonly string[],
  env: NodeJS.ProcessEnv = candidateCliEnv(),
  timeoutMs: number = CLI_TIMEOUT_MS
): HoloRun {
  const result = spawnSync(HOLO, [...args], {
    cwd: REPO_ROOT,
    env,
    encoding: 'utf8',
    timeout: timeoutMs,
    maxBuffer: 64 * 1024 * 1024,
  });
  return {
    status: result.status ?? -1,
    stdout: redact(result.stdout ?? ''),
    stderr: redact(`${result.stderr ?? ''}${result.error?.message ?? ''}`),
  };
}

/** Read a child's refusal without ever echoing a token. */
function assertHoloAnswered(run: HoloRun, what: string): void {
  if (run.status === 0) return;
  throw new Error(
    `${what} exited ${String(run.status)}\nstdout:\n${run.stdout}\nstderr:\n${run.stderr}`
  );
}

// ─── the private cluster and its databases ──────────────────────────────────

function adminUrl(): string {
  const parsed = new URL(scratchUrl);
  parsed.pathname = '/postgres';
  return parsed.toString();
}

async function createDatabase(name: string): Promise<string> {
  if (!/^[a-z0-9_]+$/.test(name) || !/^holocron_test/.test(name)) {
    throw new Error(`refusing to create database ${name}`);
  }
  const admin = createSql(adminUrl(), { max: 1 });
  try {
    await admin.unsafe(`CREATE DATABASE ${name}`);
  } finally {
    await admin.end({ timeout: 5 }).catch(() => undefined);
  }
  const target = new URL(scratchUrl);
  target.pathname = `/${name}`;
  return target.toString();
}

async function dropDatabase(name: string): Promise<void> {
  if (!/^holocron_test[a-z0-9_]*$/.test(name)) return;
  const admin = createSql(adminUrl(), { max: 1 });
  try {
    await admin.unsafe(
      `SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = '${name}' AND pid <> pg_backend_pid()`
    );
    await admin.unsafe(`DROP DATABASE IF EXISTS ${name}`);
  } finally {
    await admin.end({ timeout: 5 }).catch(() => undefined);
  }
}

/**
 * Create the disposable NON-test control database.
 *
 * The fixture must refuse this name. The database is real, migrated and seeded
 * through the candidate default seed, so the refusal can be judged by the rows
 * and blob files that must still be exactly as they were.
 */
async function createRawControlDatabase(name: string): Promise<string> {
  if (!/^holocron_shr001[a-z0-9_]*$/.test(name)) {
    throw new Error(`refusing to create control database ${name}`);
  }
  const admin = createSql(adminUrl(), { max: 1 });
  try {
    await admin.unsafe(`CREATE DATABASE ${name}`);
  } finally {
    await admin.end({ timeout: 5 }).catch(() => undefined);
  }
  const target = new URL(scratchUrl);
  target.pathname = `/${name}`;
  return target.toString();
}

async function dropRawControlDatabase(name: string): Promise<void> {
  if (!/^holocron_shr001[a-z0-9_]*$/.test(name)) return;
  const admin = createSql(adminUrl(), { max: 1 });
  try {
    await admin.unsafe(
      `SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = '${name}' AND pid <> pg_backend_pid()`
    );
    await admin.unsafe(`DROP DATABASE IF EXISTS ${name}`);
  } finally {
    await admin.end({ timeout: 5 }).catch(() => undefined);
  }
}

/** One control store's rows, so a refusal can be judged by what did not move. */
type ControlSnapshot = {
  readonly documents: number;
  readonly tokens: number;
  readonly live: number;
  readonly checksum: string;
};

async function controlSnapshot(databaseUrl: string): Promise<ControlSnapshot> {
  const reader = createSql(databaseUrl, { max: 1 });
  try {
    const rows = await reader<
      { documents: number; tokens: number; live: number; checksum: string | null }[]
    >`
      SELECT (SELECT count(*)::int FROM documents) AS documents,
             (SELECT count(*)::int FROM documents WHERE share_token IS NOT NULL) AS tokens,
             (SELECT count(*)::int FROM documents WHERE share_token IS NOT NULL AND is_public) AS live,
             (SELECT md5(string_agg(id::text || share_token, ',' ORDER BY id))
                FROM documents WHERE share_token IS NOT NULL) AS checksum
    `;
    const row = rows[0];
    if (row === undefined) throw new Error('the control database answered no row');
    return {
      documents: row.documents,
      tokens: row.tokens,
      live: row.live,
      checksum: String(row.checksum ?? ''),
    };
  } finally {
    await reader.end({ timeout: 5 }).catch(() => undefined);
  }
}

/** The bytes under one blob root, keyed by relative path — a refusal must not touch them. */
function blobTreeDigest(root: string): string {
  if (!existsSync(root)) return 'missing';
  const entries = readdirSync(root, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => relative(root, join(entry.parentPath, entry.name)))
    .sort();
  const hash = createHash('sha256');
  for (const path of entries) {
    hash.update(path);
    hash.update('\0');
    hash.update(readFileSync(join(root, path)));
    hash.update('\0');
  }
  return hash.digest('hex');
}

/** The source's five tuples as one digest, without ever holding a token in a message. */
async function sourceTupleDigest(): Promise<string> {
  const reader = createSql(scratchUrl, { max: 1 });
  try {
    const rows = (await reader.unsafe(SOURCE_SHARE_LINKS_SQL)) as unknown as ShareLinkRow[];
    const lines = rows
      .map(
        (row) =>
          `${row.id}:${digest(row.share_token)}:${row.is_public === true || row.is_public === 1 ? '1' : '0'}`
      )
      .sort();
    return createHash('sha256').update(lines.join('\n')).digest('hex');
  } finally {
    await reader.end({ timeout: 5 }).catch(() => undefined);
  }
}

// ─── the destination D1, written only through the pinned wrangler ───────────

function wranglerBin(): string {
  const local = join(ARCHIVE_DIR, 'node_modules', '.bin', 'wrangler');
  return existsSync(local) ? local : join(REPO_ROOT, 'node_modules', '.bin', 'wrangler');
}

function sqlText(value: string): string {
  return `'${value.replace(/'/g, "''")}'`;
}

/**
 * Runs one write against the case's local D1 through the pinned CLI.
 *
 * The statement itself is never part of an error: a drift statement carries a
 * full minted token, so only the label and the sanitized CLI output may print.
 */
function d1Write(persist: string, statement: string, label: string): void {
  const answer = spawnSync(
    wranglerBin(),
    [
      'd1',
      'execute',
      D1_BINDING,
      '--local',
      '--persist-to',
      persist,
      '--json',
      '--command',
      statement,
    ],
    {
      cwd: ARCHIVE_DIR,
      encoding: 'utf8',
      env: { ...process.env, CI: '1', WRANGLER_SEND_METRICS: 'false' },
      timeout: IMPORT_TIMEOUT_MS,
    }
  );
  const output = redact(
    `${answer.stdout ?? ''}${answer.stderr ?? ''}${answer.error?.message ?? ''}`
  );
  if (answer.status !== 0) {
    throw new Error(`wrangler d1 execute exited ${String(answer.status)} for ${label}\n${output}`);
  }
  if (/"success"\s*:\s*false/.test(output)) {
    throw new Error(`wrangler d1 execute reported a failure for ${label}\n${output}`);
  }
}

/** One bound value as a SQLite literal. Never used for a value in evidence. */
function sqlLiteral(value: unknown): string {
  if (value === null || value === undefined) return 'NULL';
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new Error('a non-finite number cannot reach local D1');
    return String(value);
  }
  if (typeof value === 'boolean') return value ? '1' : '0';
  const text = typeof value === 'string' ? value : JSON.stringify(value);
  if (typeof text !== 'string') {
    throw new Error('a value local D1 cannot hold reached the transport');
  }
  return sqlText(text);
}

/** Renders one importer statement's `?` placeholders as local SQLite literals. */
function renderStatement(statement: D1Statement): string {
  const params = statement.params ?? [];
  let index = 0;
  let out = '';
  let inString = false;
  for (let position = 0; position < statement.sql.length; position += 1) {
    const character = statement.sql[position] as string;
    if (inString) {
      out += character;
      if (character === "'") {
        if (statement.sql[position + 1] === "'") {
          out += "'";
          position += 1;
        } else {
          inString = false;
        }
      }
      continue;
    }
    if (character === "'") {
      inString = true;
      out += character;
      continue;
    }
    if (character === '?') {
      if (index >= params.length) {
        throw new Error('the importer sent a statement with more placeholders than values');
      }
      out += sqlLiteral(params[index]);
      index += 1;
      continue;
    }
    out += character;
  }
  if (index !== params.length) {
    throw new Error('the importer sent a statement with more values than placeholders');
  }
  return out;
}

let batchCounter = 0;

/**
 * The production importer's D1 half, over the pinned `wrangler d1 execute
 * --local` transport. Only the two methods an import uses are implemented;
 * anything else refuses by name rather than pretending to work.
 */
function localWranglerApi(persist: string): CfApi {
  const refuse = (name: string) => (): never => {
    throw new Error(`the local share-link transport does not implement ${name}`);
  };
  return {
    accountId: 'local',
    async batch(_databaseId: string, statements: readonly D1Statement[]): Promise<void> {
      if (statements.length === 0) return;
      batchCounter += 1;
      const file = join(runDir, `import-batch-${String(batchCounter)}.sql`);
      writeFileSync(file, `${statements.map(renderStatement).join(';\n')};\n`, 'utf8');
      const answer = spawnSync(
        wranglerBin(),
        ['d1', 'execute', D1_BINDING, '--local', '--persist-to', persist, '--file', file],
        {
          cwd: ARCHIVE_DIR,
          encoding: 'utf8',
          env: { ...process.env, CI: '1', WRANGLER_SEND_METRICS: 'false' },
          timeout: IMPORT_TIMEOUT_MS,
        }
      );
      const output = redact(
        `${answer.stdout ?? ''}${answer.stderr ?? ''}${answer.error?.message ?? ''}`
      );
      if (answer.status !== 0) {
        throw new Error(
          `wrangler d1 execute --file exited ${String(answer.status)} for import batch ${String(
            batchCounter
          )}\n${output}`
        );
      }
      if (/"success"\s*:\s*false/.test(output)) {
        throw new Error(
          `wrangler d1 execute reported a failure for import batch ${String(batchCounter)}\n${output}`
        );
      }
    },
    async rows<T extends D1Row = D1Row>(_databaseId: string, statement: string): Promise<T[]> {
      return d1Rows(persist, statement) as T[];
    },
    vectorizeInfo: refuse('vectorizeInfo'),
    listVectorIds: refuse('listVectorIds'),
    deleteVectors: refuse('deleteVectors'),
    r2Put: refuse('r2Put'),
    r2Get: refuse('r2Get'),
    r2Delete: refuse('r2Delete'),
  };
}

// ─── narrowing what a store returned ────────────────────────────────────────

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

/**
 * Prints one comparison as a single JSON line and returns it.
 *
 * The object carries only shortened tokens, so the line is evidence a reviewer
 * can read without a link ever appearing in full.
 */
function observe(label: string, payload: unknown): string {
  const line = JSON.stringify(payload);
  process.stdout.write(`[SHR-001] ${label} ${line}\n`);
  return line;
}

// ─── the lane ───────────────────────────────────────────────────────────────

describe('SHR-001', () => {
  /** The baseline destination rows, captured after the real import. */
  type BaselineRow = {
    readonly id: string;
    readonly title: string | null;
    readonly share_token: string | null;
    readonly is_public: number;
    readonly created_at: string;
  };
  let baseline: BaselineRow[] = [];

  function db(): Sql {
    if (!sql) throw new Error('the scratch Postgres connection was not opened');
    return sql;
  }

  async function readSource(): Promise<ShareLinkRow[]> {
    try {
      return (await db().unsafe(SOURCE_SHARE_LINKS_SQL)) as unknown as ShareLinkRow[];
    } catch (error) {
      throw new Error(
        `reading the source share links failed: ${redact(
          error instanceof Error ? error.message : String(error)
        )}`
      );
    }
  }

  async function readDestination(): Promise<ShareLinkRow[]> {
    try {
      return linksFromD1(d1Rows(persistTo, DESTINATION_SHARE_LINKS_SQL));
    } catch (error) {
      throw new Error(
        `reading the destination share links failed: ${redact(
          error instanceof Error ? error.message : String(error)
        )}`
      );
    }
  }

  async function compareNow(label: string): Promise<ShareLinkComparison> {
    const source = await readSource();
    const destination = await readDestination();
    const comparison = compareShareLinks(source, destination);
    const printed = JSON.stringify(comparison);
    // The leak check runs FIRST: nothing is printed before it passes, and it
    // throws without echoing the value it found.
    for (const token of knownTokens) {
      if (token.length > 0 && printed.includes(token)) {
        throw new Error(`${label} carried a full share token`);
      }
    }
    if (/postgres(?:ql)?:\/\/[^\s/@]+(?::[^\s/@]*)?@/i.test(printed)) {
      throw new Error(`${label} carried a credentialed PostgreSQL URL`);
    }
    for (const difference of comparison.differences) {
      expect(difference.token).toHaveLength(TOKEN_PREVIEW + 1);
      expect(difference.token.endsWith(ELLIPSIS)).toBe(true);
    }
    observe(label, comparison);
    return comparison;
  }

  /** Asserts the same five tuples without putting a token in a failure message. */
  function expectSameLinks(
    source: readonly ShareLinkRow[],
    destination: readonly ShareLinkRow[]
  ): void {
    expect(source).toHaveLength(5);
    expect(destination).toHaveLength(5);
    const byId = new Map(destination.map((row) => [row.id, row]));
    for (const row of source) {
      const match = byId.get(row.id);
      expect(match, `the destination holds no row for ${row.id}`).toBeDefined();
      expect(digest(String(match?.share_token))).toBe(digest(row.share_token));
      expect(Boolean(match?.is_public)).toBe(Boolean(row.is_public));
    }
  }

  function baselineRow(id: string): BaselineRow {
    const row = baseline.find((candidate) => candidate.id === id);
    if (row === undefined) throw new Error(`the baseline holds no document ${id}`);
    return row;
  }

  /**
   * The affected baseline row(s) only, back to their captured token and live
   * state. Nothing is deleted and the importer is never rerun: a restoration
   * that replaced the whole destination could hide a lost row.
   */
  async function restoreDestination(affectedIds: readonly string[]): Promise<void> {
    const rows = baseline.filter((row) => affectedIds.includes(row.id));
    if (rows.length !== affectedIds.length) {
      throw new Error('a drift named a row that is not in the observed baseline');
    }
    // A swapped pair cannot be written back directly: row A would hold row B's
    // token while row B still does. Clear only these token cells first (a NULL
    // intermediate), then restore each row from its captured value.
    const ids = rows.map((row) => sqlText(row.id)).join(', ');
    d1Write(
      persistTo,
      `UPDATE documents SET share_token = NULL WHERE id IN (${ids})`,
      'clear the affected token cells before restoring a swap'
    );
    for (const row of rows) {
      d1Write(
        persistTo,
        `UPDATE documents SET share_token = ${
          row.share_token === null ? 'NULL' : sqlText(row.share_token)
        }, is_public = ${String(row.is_public)} WHERE id = ${sqlText(row.id)}`,
        `restore ${row.id}`
      );
    }
  }

  /** The two live tokens this run may mint; both are redacted if printed. */
  function mintToken(label: string): string {
    const token = `shr001-${label}-${randomUUID()}`;
    knownTokens.push(token);
    return token;
  }

  /**
   * The real parity reason for a share comparison.
   *
   * The search file is deliberately absent: this proves the share-link
   * contribution to the verdict, not a full move. A passing search run is not
   * fabricated, and the verdict therefore still says the searches were not run.
   */
  function shareVerdict(comparison: ShareLinkComparison): {
    reasons: string[];
    verdict: string;
  } {
    const counts = {
      rows: [
        {
          type: 'share tokens',
          source: comparison.source,
          destination: comparison.destination,
          same: comparison.matches,
          detail: '',
        },
      ],
      leftOnOldSystem: [],
      creationWriter: { documents: 0, withWriter: 0 },
      shareLinks: comparison,
      shareTitles: {},
      vectors: { passages: 0, vectors: 0, missing: [], extra: [] },
      source: { snapshot: 'local', takenAt: new Date(0).toISOString() },
      destination: {
        env: 'local',
        d1: 'local',
        door: 'local',
        bucket: 'local',
        index: 'local',
      },
    } as unknown as CountSides;
    const reasons = parityReasons(counts, null);
    return { reasons, verdict: verdictLine(reasons) };
  }

  beforeAll(async () => {
    if (!existsSync(join(REPO_ROOT, 'node_modules', '.bin', 'wrangler'))) {
      throw new Error(`SHR-001 needs the pinned wrangler under ${REPO_ROOT}; it never skips`);
    }
    if (!existsSync(HOLO_TS)) throw new Error(`SHR-001 needs the candidate CLI at ${HOLO_TS}`);

    runDir = mkdtempSync(join(tmpdir(), 'shr001-'));
    blobDir = join(runDir, 'blobs');
    snapshotDir = join(runDir, 'snap');
    mkdirSync(blobDir, { recursive: true });

    cluster = await startCluster(join(runDir, 'pg'));
    const admin = new URL(cluster.url);
    scratchUrl = `${admin.protocol}//${admin.username === '' ? '' : `${admin.username}@`}${
      admin.host
    }/${SCRATCH_DB}`;
    await createDatabase(SCRATCH_DB);

    const ownerEnv = candidateCliEnv({
      DATABASE_URL: scratchUrl,
      DATABASE_URL_OWNER: scratchUrl,
    });
    const migrated = runHolo(['db:migrate', '--json'], ownerEnv);
    assertHoloAnswered(migrated, 'bin/holo db:migrate');

    const seeded = runHolo(
      ['seed:e2e', '--share-links-fixture', '--json'],
      fixtureTargetEnv({
        DATABASE_URL: scratchUrl,
        DATABASE_URL_OWNER: scratchUrl,
        HOLO_BLOB_ROOT: blobDir,
      })
    );
    assertHoloAnswered(seeded, 'bin/holo seed:e2e --share-links-fixture');

    sql = createSql(scratchUrl, { max: 4 });
    const source = await readSource();
    for (const row of source) knownTokens.push(row.share_token);

    const archive = await createLocalArchive();
    persistTo = archive.persistTo;
    disposeArchive = archive.dispose;

    const snapshot = runHolo(
      [
        'migrate',
        'snapshot',
        '--source',
        scratchUrl,
        '--blobs',
        blobDir,
        '--to',
        snapshotDir,
        '--json',
      ],
      candidateCliEnv(),
      SNAPSHOT_TIMEOUT_MS
    );
    assertHoloAnswered(snapshot, 'bin/holo migrate snapshot');

    const exported = runHolo(
      ['migrate', 'export', '--snapshot', snapshotDir, '--json'],
      candidateCliEnv()
    );
    assertHoloAnswered(exported, 'bin/holo migrate export');
    bundleDir = join(snapshotDir, 'bundle');

    const snapshotReport = JSON.parse(
      redact(snapshot.stdout.slice(snapshot.stdout.indexOf('{')))
    ) as {
      tables?: Record<string, number>;
      share_tokens?: { live?: number; withdrawn?: number };
    };
    if (
      snapshotReport.tables?.documents !== 6 ||
      snapshotReport.share_tokens?.live !== 4 ||
      snapshotReport.share_tokens?.withdrawn !== 1
    ) {
      throw new Error(
        `the snapshot did not carry the fixture (documents ${String(
          snapshotReport.tables?.documents
        )}, live ${String(snapshotReport.share_tokens?.live)}, private ${String(
          snapshotReport.share_tokens?.withdrawn
        )})`
      );
    }
    const exportReport = JSON.parse(redact(exported.stdout)) as {
      tables?: Record<string, number>;
    };
    if (exportReport.tables?.documents !== 6) {
      throw new Error(
        `the export bundle did not carry all six documents (${String(
          exportReport.tables?.documents
        )})`
      );
    }

    const imported = await (async () => {
      try {
        return await importExport(bundleDir, IMPORT_TARGET, {
          api: localWranglerApi(persistTo),
          print: (line) => process.stdout.write(`[SHR-001] import ${redact(line)}\n`),
        });
      } catch (error) {
        throw new Error(
          `the real D1 import failed: ${redact(
            error instanceof Error ? error.message : String(error)
          )}`
        );
      }
    })();
    if (
      imported.rows.documents !== 6 ||
      imported.inserted.documents !== 6 ||
      !imported.fullTextRebuilt
    ) {
      throw new Error(
        `the import did not load six documents into local D1 (bundle ${String(
          imported.rows.documents
        )}, inserted ${String(imported.inserted.documents)}, fts ${String(
          imported.fullTextRebuilt
        )})`
      );
    }

    baseline = d1Rows(
      persistTo,
      'SELECT id, title, share_token, is_public, created_at FROM documents ORDER BY id'
    ) as unknown as BaselineRow[];
    observe('stores', {
      postgres: `${SCRATCH_DB}@${LANE_HOST}:${new URL(cluster.url).port}`,
      d1_local: persistTo,
      snapshot: snapshotDir,
      bundle: bundleDir,
    });
  }, 1_200_000);

  afterAll(async () => {
    await sql?.end({ timeout: 5 }).catch(() => undefined);
    sql = undefined;
    disposeArchive?.();
    disposeArchive = undefined;
    if (cluster !== null) {
      await dropRawControlDatabase(WRONG_DB).catch(() => undefined);
      for (const name of [SCRATCH_DB, DEFAULT_DB, ZERO_DB]) {
        await dropDatabase(name).catch(() => undefined);
      }
      await cluster.stop();
      cluster = null;
    }
    if (runDir !== '') rmSync(runDir, { recursive: true, force: true });
  }, 300_000);

  it('SHR-001-CARRY — five fixture links travel through the real snapshot, export and D1 import, and every drift is named', async () => {
    // ── the candidate fixture is the source, and it is exactly five links ──
    const source = await readSource();
    expect(source).toHaveLength(5);
    expect(source.filter((row) => row.is_public === true)).toHaveLength(4);
    expect(source.filter((row) => row.is_public === false)).toHaveLength(1);
    const tokenRows = d1Rows(
      persistTo,
      'SELECT id, share_token FROM documents WHERE share_token IS NOT NULL ORDER BY id'
    );
    expect(tokenRows).toHaveLength(5);

    // ── baseline: the imported bundle reads identical, live 4/4 ───────────
    const destination = await readDestination();
    expectSameLinks(source, destination);
    const baselineComparison = await compareNow('baseline');
    expect(baselineComparison).toEqual({
      source: 5,
      destination: 5,
      identical: 5,
      live: { source: 4, destination: 4 },
      differences: [],
      matches: true,
    });

    const baselineVerdict = shareVerdict(baselineComparison);
    expect(baselineVerdict.reasons.some((reason) => /share link|share token/.test(reason))).toBe(
      false
    );
    // The full verdict is still not done because no known-answer search ran;
    // that is the distinction between this flow's contribution and the move.
    expect(baselineVerdict.verdict).toBe(
      'move: not done — known-answer searches not run — pass --searches <file>'
    );

    // The source is read-only for this whole test.
    const sourceBefore = await readSource();

    const cases: Array<Record<string, unknown>> = [];

    /** Runs one drift case on named rows, asserts it, restores them, and records the evidence. */
    async function drift(
      change: string,
      affectedIds: readonly string[],
      mutate: () => void,
      expectDifference: (comparison: ShareLinkComparison) => void
    ): Promise<void> {
      try {
        mutate();
        const comparison = await compareNow(change);
        expect(comparison.matches).toBe(false);
        expectDifference(comparison);
        const parity = shareVerdict(comparison);
        expect(parity.reasons.some((reason) => /share link|share tokens/.test(reason))).toBe(true);
        expect(parity.verdict.startsWith('move: not done — ')).toBe(true);
        expect(parity.verdict).toMatch(/share link|share tokens/);
        process.stdout.write(`[SHR-001] ${change} parity ${parity.verdict}\n`);

        const restored = await (async () => {
          await restoreDestination(affectedIds);
          return compareNow(`${change} restored`);
        })();
        expect(restored).toEqual(baselineComparison);
        const restoredParity = shareVerdict(restored);
        expect(
          restoredParity.reasons.some((reason) => /share link|share token/.test(reason)),
          `${change}: the share reason clears after restoration`
        ).toBe(false);
        expect(restoredParity.verdict).toBe(
          'move: not done — known-answer searches not run — pass --searches <file>'
        );
        const restoredDestination = await readDestination();
        expectSameLinks(sourceBefore, restoredDestination);
        const sourceAfter = await readSource();
        expect(
          sourceAfter.map((row) => ({
            document_id: row.id,
            live: row.is_public === true,
            token_sha256: digest(row.share_token),
          }))
        ).toEqual(
          sourceBefore.map((row) => ({
            document_id: row.id,
            live: row.is_public === true,
            token_sha256: digest(row.share_token),
          }))
        );

        cases.push({
          change,
          differences: comparison.differences,
          comparison: {
            source: comparison.source,
            destination: comparison.destination,
            identical: comparison.identical,
            live: comparison.live,
            matches: comparison.matches,
          },
          parity_reasons: parity.reasons,
          verdict: parity.verdict,
          restored: {
            identical: restored.identical,
            live: restored.live,
            differences: restored.differences,
            matches: restored.matches,
            parity_reasons: restoredParity.reasons,
            verdict: restoredParity.verdict,
          },
        });
      } catch (error) {
        await restoreDestination(affectedIds);
        throw error;
      }
    }

    const liveRows = source.filter((row) => row.is_public === true);
    const liveRowAt = (index: number): ShareLinkRow => {
      const row = liveRows[index];
      if (row === undefined) throw new Error(`the fixture seeded no live link ${String(index)}`);
      return row;
    };
    const privateRow = source.find((row) => row.is_public === false);
    if (privateRow === undefined) throw new Error('the fixture seeded no private link');
    const tokenless = d1Rows(
      persistTo,
      'SELECT id FROM documents WHERE share_token IS NULL ORDER BY id'
    )[0]?.id;
    if (typeof tokenless !== 'string') {
      throw new Error('the fixture seeded no destination document without a token');
    }

    // ① token_changed — one live link is re-minted on the destination only.
    const changedRow = baselineRow(liveRowAt(0).id);
    const changedToken = mintToken('changed');
    await drift(
      'token_changed',
      [changedRow.id],
      () => {
        d1Write(
          persistTo,
          `UPDATE documents SET share_token = ${sqlText(changedToken)} WHERE id = ${sqlText(
            changedRow.id
          )}`,
          're-mint one live token'
        );
      },
      (comparison) => {
        expect(comparison.identical).toBe(4);
        expect(comparison.live).toEqual({ source: 4, destination: 4 });
        expect(sortedByDocument(comparison.differences)).toEqual(
          sortedByDocument([
            {
              document_id: changedRow.id,
              token: preview(changedToken),
              change: 'token_changed',
            },
          ])
        );
      }
    );

    // ② live_state_changed — one live link is made private: live 4/3.
    const privatized = baselineRow(liveRowAt(1).id);
    await drift(
      'live_state_changed',
      [privatized.id],
      () => {
        d1Write(
          persistTo,
          `UPDATE documents SET is_public = 0 WHERE id = ${sqlText(privatized.id)}`,
          'make one live link private'
        );
      },
      (comparison) => {
        expect(comparison.identical).toBe(4);
        expect(comparison.live).toEqual({ source: 4, destination: 3 });
        expect(sortedByDocument(comparison.differences)).toEqual(
          sortedByDocument([
            {
              document_id: privatized.id,
              token: preview(String(privatized.share_token)),
              change: 'live_state_changed',
            },
          ])
        );
      }
    );

    // ── negative control: without the live-state check this drift passes ────
    // The same token on the same document with only is_public flipped: the
    // naive row pair (live on both sides) compares identical, the real pair
    // does not.
    const liveRow = {
      id: privatized.id,
      share_token: String(privatized.share_token),
      is_public: true,
    };
    const privateRowCopy = { ...liveRow, is_public: false };
    const naive = compareShareLinks([liveRow], [liveRow]);
    expect(
      naive.matches,
      'a comparison that ignores is_public would call the changed link identical'
    ).toBe(true);
    const real = compareShareLinks([liveRow], [privateRowCopy]);
    expect(real.matches).toBe(false);
    expect(real.differences.map((difference) => difference.change)).toEqual(['live_state_changed']);

    // ③ other_document — two live links swap tokens on the destination only.
    const swappedA = baselineRow(liveRowAt(2).id);
    const swappedB = baselineRow(liveRowAt(3).id);
    await drift(
      'other_document',
      [swappedA.id, swappedB.id],
      () => {
        d1Write(
          persistTo,
          `UPDATE documents SET share_token = NULL WHERE id IN (${sqlText(
            swappedA.id
          )}, ${sqlText(swappedB.id)})`,
          'clear the two swapped tokens'
        );
        d1Write(
          persistTo,
          `UPDATE documents SET share_token = ${sqlText(
            String(swappedB.share_token)
          )} WHERE id = ${sqlText(swappedA.id)}`,
          'swap the first token'
        );
        d1Write(
          persistTo,
          `UPDATE documents SET share_token = ${sqlText(
            String(swappedA.share_token)
          )} WHERE id = ${sqlText(swappedB.id)}`,
          'swap the second token'
        );
      },
      (comparison) => {
        expect(comparison.identical).toBe(3);
        expect(comparison.live).toEqual({ source: 4, destination: 4 });
        expect(sortedByDocument(comparison.differences)).toEqual(
          sortedByDocument([
            {
              document_id: swappedA.id,
              token: preview(String(swappedA.share_token)),
              change: 'other_document',
            },
            {
              document_id: swappedB.id,
              token: preview(String(swappedB.share_token)),
              change: 'other_document',
            },
          ])
        );
      }
    );

    // ④ missing — one destination link's token is cleared; the row stays.
    const dropped = baselineRow(liveRowAt(0).id);
    await drift(
      'missing',
      [dropped.id],
      () => {
        d1Write(
          persistTo,
          `UPDATE documents SET share_token = NULL, is_public = 0 WHERE id = ${sqlText(dropped.id)}`,
          'clear one destination link'
        );
      },
      (comparison) => {
        expect(comparison.identical).toBe(4);
        expect(comparison.destination).toBe(4);
        expect(comparison.live).toEqual({ source: 4, destination: 3 });
        expect(
          d1Rows(persistTo, `SELECT id FROM documents WHERE id = ${sqlText(dropped.id)}`),
          'the imported document row itself still exists; only its token was cleared'
        ).toHaveLength(1);
        expect(sortedByDocument(comparison.differences)).toEqual(
          sortedByDocument([
            {
              document_id: dropped.id,
              token: preview(String(dropped.share_token)),
              change: 'missing',
            },
          ])
        );
      }
    );

    // ⑤ not_on_source — a formerly tokenless document gains a token.
    const extraToken = mintToken('extra');
    await drift(
      'not_on_source',
      [tokenless],
      () => {
        d1Write(
          persistTo,
          `UPDATE documents SET share_token = ${sqlText(extraToken)} WHERE id = ${sqlText(
            tokenless
          )}`,
          'give a tokenless document a token'
        );
      },
      (comparison) => {
        expect(comparison.identical).toBe(5);
        expect(comparison.source).toBe(5);
        expect(comparison.destination).toBe(6);
        expect(comparison.live).toEqual({ source: 4, destination: 5 });
        expect(sortedByDocument(comparison.differences)).toEqual(
          sortedByDocument([
            {
              document_id: tokenless,
              token: preview(extraToken),
              change: 'not_on_source',
            },
          ])
        );
      }
    );

    // ── the private link is never turned live by any of the above ─────────
    expect((await readDestination()).filter((row) => row.is_public === 1)).toHaveLength(4);

    // ── refusals happen before any write, even with the general override ──
    const sourceBeforeRefusals = await sourceTupleDigest();
    const sourceBlobsBeforeRefusals = blobTreeDigest(blobDir);

    /** Every refusal: non-zero, the target sentence, and no connection attempt. */
    function expectRefused(label: string, run: HoloRun, phrase: string): void {
      const text = `${run.stdout}${run.stderr}`;
      expect(run.status, `${label}: ${redact(text)}`).not.toBe(0);
      expect(text, label).toContain(phrase);
      expect(text, `${label}: refused before any network I/O`).not.toMatch(
        /ECONNREFUSED|ETIMEDOUT|ENOTFOUND|platform CLI not found/
      );
    }

    // A real, seeded, NON-test database and its own blob root: the control the
    // fixture must refuse without touching. The general override is set, so the
    // refusal cannot come from the shared allowlist.
    const controlBlobDir = join(runDir, 'control-blobs');
    mkdirSync(controlBlobDir, { recursive: true });
    writeFileSync(join(controlBlobDir, 'sentinel.txt'), 'the control blob root is untouched\n');
    const controlUrl = await createRawControlDatabase(WRONG_DB);
    const controlEnv = candidateCliEnv({
      DATABASE_URL: controlUrl,
      DATABASE_URL_OWNER: controlUrl,
      HOLO_BLOB_ROOT: controlBlobDir,
      HOLO_ALLOW_PROD_SEED: '1',
      HOLO_DANGEROUS_ALLOW_PROD_DB: '1',
    });
    assertHoloAnswered(runHolo(['db:migrate', '--json'], controlEnv), 'control db:migrate');
    assertHoloAnswered(
      runHolo(['seed:e2e', '--reset', '--json'], controlEnv, 600_000),
      'control default seed'
    );
    const controlRowsBefore = await controlSnapshot(controlUrl);
    const controlBlobsBefore = blobTreeDigest(controlBlobDir);
    expect(controlRowsBefore.documents, 'the control world really holds rows').toBe(19);

    expectRefused(
      'non-test database',
      runHolo(
        ['seed:e2e', '--share-links-fixture', '--json'],
        fixtureTargetEnv({
          DATABASE_URL: controlUrl,
          DATABASE_URL_OWNER: controlUrl,
          HOLO_BLOB_ROOT: controlBlobDir,
          HOLO_ALLOW_PROD_SEED: '1',
          HOLO_DANGEROUS_ALLOW_PROD_DB: '1',
        }),
        60_000
      ),
      'holocron_test* database on localhost or 127.0.0.1'
    );
    expect(await controlSnapshot(controlUrl), 'the control rows are untouched').toEqual(
      controlRowsBefore
    );
    expect(blobTreeDigest(controlBlobDir), 'the control blob root is untouched').toBe(
      controlBlobsBefore
    );

    expectRefused(
      'non-loopback URL',
      runHolo(
        ['seed:e2e', '--share-links-fixture', '--json'],
        fixtureTargetEnv({
          DATABASE_URL: NON_LOOPBACK_URL,
          DATABASE_URL_OWNER: NON_LOOPBACK_URL,
          HOLO_ALLOW_PROD_SEED: '1',
        }),
        30_000
      ),
      'holocron_test* database on localhost or 127.0.0.1'
    );

    expectRefused(
      'loopback database with no private-cluster binding',
      runHolo(
        ['seed:e2e', '--share-links-fixture', '--json'],
        fixtureTargetEnv({
          DATABASE_URL: scratchUrl,
          DATABASE_URL_OWNER: scratchUrl,
          HOLO_PRIVATE_PG_DATA_DIR: '',
        }),
        30_000
      ),
      'HOLO_PRIVATE_PG_DATA_DIR must name the run-owned private cluster'
    );

    expectRefused(
      'a data directory that owns no live postmaster',
      runHolo(
        ['seed:e2e', '--share-links-fixture', '--json'],
        fixtureTargetEnv({
          DATABASE_URL: scratchUrl,
          DATABASE_URL_OWNER: scratchUrl,
          HOLO_PRIVATE_PG_DATA_DIR: join(runDir, 'blobs'),
        }),
        30_000
      ),
      'is not running (no postmaster.pid)'
    );

    const ownerMismatch = new URL(scratchUrl);
    ownerMismatch.port = String(Number(ownerMismatch.port) + 1);
    expectRefused(
      'an owner URL on another endpoint',
      runHolo(
        ['seed:e2e', '--share-links-fixture', '--json'],
        fixtureTargetEnv({
          DATABASE_URL: scratchUrl,
          DATABASE_URL_OWNER: ownerMismatch.toString(),
        }),
        30_000
      ),
      'DATABASE_URL_OWNER names'
    );

    expectRefused(
      'a URL that redirects through a query setting',
      runHolo(
        ['seed:e2e', '--share-links-fixture', '--json'],
        fixtureTargetEnv({
          DATABASE_URL: `${scratchUrl}?host=192.0.2.1`,
          DATABASE_URL_OWNER: `${scratchUrl}?host=192.0.2.1`,
        }),
        30_000
      ),
      'the URL query'
    );

    const pgEnv = fixtureTargetEnv({
      DATABASE_URL: scratchUrl,
      DATABASE_URL_OWNER: scratchUrl,
    });
    pgEnv.PGHOST = '192.0.2.1';
    expectRefused(
      'an inherited libpq target',
      runHolo(['seed:e2e', '--share-links-fixture', '--json'], pgEnv, 30_000),
      'PGHOST is also set'
    );

    // The source itself never moved through any of the refusals.
    expect(await sourceTupleDigest(), 'the source rows are untouched by every refusal').toBe(
      sourceBeforeRefusals
    );
    expect(blobTreeDigest(blobDir), 'the source blob root is untouched by every refusal').toBe(
      sourceBlobsBeforeRefusals
    );

    // ── the default seed is unchanged: 19 live links, no private token ────
    const defaultUrl = await createDatabase(DEFAULT_DB);
    const defaultEnv = candidateCliEnv({
      DATABASE_URL: defaultUrl,
      DATABASE_URL_OWNER: defaultUrl,
      HOLO_BLOB_ROOT: join(runDir, 'default-blobs'),
    });
    assertHoloAnswered(runHolo(['db:migrate', '--json'], defaultEnv), 'default db:migrate');
    const defaultSeed = runHolo(['seed:e2e', '--reset', '--json'], defaultEnv, 600_000);
    assertHoloAnswered(defaultSeed, 'default seed:e2e');
    const defaultReader = createSql(defaultUrl, { max: 1 });
    try {
      const counts = await defaultReader<{ tokens: number; live: number }[]>`
        SELECT count(*)::int AS tokens,
               count(*) FILTER (WHERE is_public)::int AS live
          FROM documents
         WHERE share_token IS NOT NULL
      `;
      expect(counts[0]?.tokens).toBe(19);
      expect(counts[0]?.live).toBe(19);
      const docs = await defaultReader<{ n: number }[]>`
        SELECT count(*)::int AS n FROM documents
      `;
      expect(docs[0]?.n).toBe(19);
    } finally {
      await defaultReader.end({ timeout: 5 }).catch(() => undefined);
    }

    // ── fresh evidence at the registered path, written last ───────────────
    const evidence = {
      flow: FLOW_ID,
      task: 'FIX-RH-04B',
      evidence_scope: 'local-transfer',
      written_at: new Date().toISOString(),
      status: 'passed',
      stores: {
        source: `${SCRATCH_DB}@${LANE_HOST}:${new URL(cluster?.url ?? scratchUrl).port}`,
        snapshot: snapshotDir,
        bundle: bundleDir,
        d1_local: persistTo,
      },
      candidate_fixture: {
        documents: 6,
        share_tokens: 5,
        live_share_tokens: 4,
        private_share_tokens: 1,
        documents_without_a_token: 1,
      },
      baseline: {
        source: sourceBefore.map((row) => ({
          document_id: row.id,
          live: row.is_public === true,
          token_preview: preview(row.share_token),
        })),
        comparison: baselineComparison,
      },
      cases,
      restored: {
        comparison: baselineComparison,
        live: { source: 4, destination: 4 },
        matches: true,
      },
      controls: {
        non_test_database: 'existing seeded control database and blob root untouched',
        non_loopback_target: 'refused before writes',
        no_private_cluster_binding: 'refused before writes',
        wrong_private_cluster: 'refused before writes',
        owner_endpoint_mismatch: 'refused before writes',
        query_redirect: 'refused before writes',
        libpq_target: 'refused before writes',
        live_state_comparison:
          'a comparison that ignores is_public reports the same-token flipped-state pair identical; compareShareLinks reports live_state_changed',
        default_seed: '19 documents, 19 live share tokens, 0 private',
      },
      governed_policy_receipts:
        'runtime_commands.build and runtime_commands.test run e2e_surface_check.py and coldboot_check.py with --governed on this file',
    };
    mkdirSync(dirname(evidenceArtifact(FLOW_ID)), { recursive: true });
    writeFileSync(evidenceArtifact(FLOW_ID), `${JSON.stringify(evidence, null, 2)}\n`, 'utf8');
    process.stdout.write(`[SHR-001] evidence → ${evidenceArtifact(FLOW_ID)}\n`);
    expect(
      JSON.parse(readFileSync(evidenceArtifact(FLOW_ID), 'utf8')) as { flow: string }
    ).toMatchObject({ flow: FLOW_ID, status: 'passed' });
  }, 1_800_000);
});

/** Differences in document-id order; the stores return rows ordered by id. */
function sortedByDocument(rows: readonly ShareLinkDifference[]): ShareLinkDifference[] {
  return [...rows].sort((left, right) => left.document_id.localeCompare(right.document_id));
}
