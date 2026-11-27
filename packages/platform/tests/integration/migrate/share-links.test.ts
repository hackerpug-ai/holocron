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
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { ModuleKind, ScriptTarget, transpileModule } from 'typescript';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createLocalArchive } from '../../../../archive/tests/harness/door-harness.ts';
import { type D1Row, d1Rows } from '../../../../archive/tests/harness/holo-cli.ts';
import { createSql, type Sql } from '../../../src/db/client.ts';
import type { CountSides } from '../../../src/migrate/counts.ts';
import { PRODUCTION_REFUSAL } from '../../../src/migrate/destination.ts';
import type { CfApi, D1Statement } from '../../../src/migrate/load/cf-api.ts';
import { type ImportTarget, importExport } from '../../../src/migrate/load/d1-import.ts';
import { type LocalCluster, pgTool, startCluster } from '../../../src/migrate/local-cluster.ts';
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
const fixtureNonce = randomUUID();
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
  // Candidate-only replay: an inherited migration directory would run another
  // tree's schema under this checkout's CLI.
  delete env.HOLO_MIGRATIONS_DIR;
  // `bin/holo` runs `"${BUN_BIN:-bun}"`. An inherited interpreter override would
  // run a different launcher, so drop it and let the wrapper use this machine's Bun.
  delete env.BUN_BIN;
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
    HOLO_SHARE_FIXTURE_NONCE: fixtureNonce,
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

/** Tokens observed in this run, including reminted destination values, never enter evidence. */
const knownTokens = new Set<string>();

/**
 * Any token-shaped string a scrubbed stream may still carry, and any
 * credentialed URL. Both are replaced before text is printed or
 * thrown, including inside child-process diagnostics.
 */
const TOKEN_SHAPE = /shr001-[A-Za-z0-9][A-Za-z0-9-]{6,}/g;
const CREDENTIALED_URL = /[a-z][a-z\d+.-]*:\/\/[^\s/"'<>@]+@[^\s"'<>]*/gi;

/** Replaces every known token, token-shaped string and credentialed URL. */
function redact(text: string): string {
  let out = text.replace(CREDENTIALED_URL, '<credentialed URL removed>');
  for (const token of knownTokens) {
    if (token.length > 0) out = out.split(token).join('<share token>');
  }
  out = out.replace(TOKEN_SHAPE, '<share token>');
  requireSafeCapture(out);
  return out;
}

function requireSafeCapture(serialized: string): void {
  if (
    [...knownTokens].some((token) => token.length > 0 && serialized.includes(token)) ||
    serialized.search(CREDENTIALED_URL) !== -1
  ) {
    throw new Error('share-link capture contains a protected value');
  }
}

/**
 * One failure message that can be thrown or printed: the label plus the
 * fixed category. Do not forward driver errors, even before the source tokens are known.
 */
function sanitizedFailure(label: string, _error: unknown): Error {
  return new Error(label);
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
    stderr: redact(result.stderr ?? ''),
  };
}

/** Read a child's refusal without ever echoing a token. */
function assertHoloAnswered(run: HoloRun, what: string): void {
  if (run.status === 0) return;
  throw new Error(`${what} exited ${run.status}`);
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
  } catch (error) {
    throw sanitizedFailure('reading the control database failed', error);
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

/**
 * A plausible-but-wrong data directory for the fixture guard's refusal controls.
 *
 * `PG_VERSION` says 18, and `postmaster.pid` has the shape the guard reads:
 * `pid`, `data_directory`, `start_time`, `port`, socket dir, listen address,
 * shmem key. What the control makes wrong is the process behind the PID or the
 * listener that owns the port.
 */
function writeFakePostmasterPid(dir: string, pid: number, port: number): void {
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'PG_VERSION'), '18\n', 'utf8');
  writeFileSync(
    join(dir, 'postmaster.pid'),
    `${[
      String(pid),
      dir,
      String(Date.now()),
      String(port),
      join(dir, 'sockets'),
      '127.0.0.1',
      '0',
    ].join('\n')}\n`,
    'utf8'
  );
}

/** Runs `fn` while a real TCP listener owned by this test process holds a loopback port. */
async function withLoopbackListener<T>(fn: (port: number) => Promise<T>): Promise<T> {
  const server = createServer();
  await new Promise<void>((ready, fail) => {
    server.once('error', fail);
    server.listen(0, '127.0.0.1', () => ready());
  });
  try {
    const address = server.address();
    if (typeof address !== 'object' || address === null) {
      throw new Error('the control listener did not report a port');
    }
    return await fn(address.port);
  } finally {
    await new Promise<void>((closed) => server.close(() => closed()));
  }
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
  } catch (error) {
    throw sanitizedFailure('reading the source tuple digest failed', error);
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
  const output = `${answer.stdout ?? ''}${answer.stderr ?? ''}`;
  if (answer.status !== 0) {
    throw new Error(`wrangler d1 execute exited ${String(answer.status)} for ${label}`);
  }
  if (/"success"\s*:\s*false/.test(output)) {
    throw new Error(`wrangler d1 execute reported a failure for ${label}`);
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
      const output = `${answer.stdout ?? ''}${answer.stderr ?? ''}`;
      if (answer.status !== 0) {
        throw new Error(
          `wrangler d1 execute --file exited ${String(answer.status)} for import batch ${String(
            batchCounter
          )}`
        );
      }
      if (/"success"\s*:\s*false/.test(output)) {
        throw new Error(
          `wrangler d1 execute reported a failure for import batch ${String(batchCounter)}`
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
  requireSafeCapture(line);
  process.stdout.write(`[SHR-001] ${label} ${line}\n`);
  return line;
}

/**
 * Reads local D1 rows through the pinned CLI and wraps any failure before it
 * can be thrown: a rejected statement's own text can echo a bound token.
 */
function destinationRows<T extends D1Row = D1Row>(statement: string, label: string): T[] {
  try {
    return d1Rows(persistTo, statement) as T[];
  } catch (error) {
    throw sanitizedFailure(`reading the destination (${label}) failed`, error);
  }
}

/**
 * The shared live-state drift assertion: both SHR-001-CARRY's
 * `live_state_changed` case and the comparator-only negative control call this
 * exact function, so the control proves the registered assertion itself fails
 * when the product stops comparing live state.
 */
function assertLiveStateDriftDetected(
  comparison: ShareLinkComparison,
  documentId: string,
  tokenPreview: string
): void {
  expect(comparison.identical).toBe(4);
  expect(comparison.live).toEqual({ source: 4, destination: 3 });
  expect(sortedByDocument(comparison.differences)).toEqual(
    sortedByDocument([
      {
        document_id: documentId,
        token: tokenPreview,
        change: 'live_state_changed',
      },
    ])
  );
}

/**
 * Builds a scratch comparator from the REAL `share-links.ts` source with only
 * the live-state mismatch branch disabled. Token and document-id checks stay
 * untouched. The copy is transpiled and imported from the run's temp scratch
 * directory, and the caller removes that directory in `finally`.
 */
async function liveStateBlindComparator(): Promise<{
  compare: (
    source: readonly ShareLinkRow[],
    destination: readonly ShareLinkRow[]
  ) => ShareLinkComparison;
  cleanup: () => void;
}> {
  const realFile = join(REPO_ROOT, 'packages', 'platform', 'src', 'migrate', 'share-links.ts');
  const original = readFileSync(realFile, 'utf8');
  const liveBranch = '} else if (sameToken !== undefined && isLive(sameToken) !== isLive(from)) {';
  if (!original.includes(liveBranch)) {
    throw new Error('share-links.ts no longer holds the live-state branch this control disables');
  }
  const mutated = original.replace(
    liveBranch,
    '} else if (false && sameToken !== undefined && isLive(sameToken) !== isLive(from)) {'
  );
  const scratchDir = mkdtempSync(join(runDir, 'mutated-comparator-'));
  const compiled = join(scratchDir, 'share-links-mutated.mjs');
  try {
    const js = transpileModule(mutated, {
      compilerOptions: { module: ModuleKind.ESNext, target: ScriptTarget.ES2022 },
      fileName: 'share-links-mutated.ts',
    }).outputText;
    writeFileSync(compiled, js, 'utf8');
    const loaded = (await import(pathToFileURL(compiled).href)) as {
      compareShareLinks?: (
        source: readonly ShareLinkRow[],
        destination: readonly ShareLinkRow[]
      ) => ShareLinkComparison;
    };
    if (loaded.compareShareLinks === undefined) {
      throw new Error('the scratch comparator module exported no compareShareLinks');
    }
    return {
      compare: loaded.compareShareLinks,
      cleanup: () => rmSync(scratchDir, { recursive: true, force: true }),
    };
  } catch (error) {
    rmSync(scratchDir, { recursive: true, force: true });
    throw sanitizedFailure('building the live-state-blind comparator failed', error);
  }
}

// ─── the lane ───────────────────────────────────────────────────────────────

it('SHR-001-CARRY reports a failed ordinary seed without its output', () => {
  // A disposable token in the default seed's format, unknown to the share fixture.
  const token = `e2e-share-token-00000000-0000-4000-8000-${String(process.pid).padStart(12, '0')}`;
  const child = spawnSync(
    process.execPath,
    ['-e', 'process.stdin.pipe(process.stderr); process.exitCode = 7'],
    {
      input: token,
      encoding: 'utf8',
    }
  );
  expect(child.status).toBe(7);
  expect(child.stderr.includes(token), 'child emitted the ordinary-seed token').toBe(true);
  let message = '';
  try {
    assertHoloAnswered(
      { status: child.status ?? -1, stdout: child.stdout, stderr: child.stderr },
      'default seed:e2e'
    );
  } catch (error) {
    if (error instanceof Error) message = error.message;
  }
  expect(message === 'default seed:e2e exited 7', 'only the stage and exit may escape').toBe(true);
});

it('SHR-001-CARRY never runs an inherited BUN_BIN interpreter', () => {
  const root = mkdtempSync(join(tmpdir(), 'shr001-bun-bin-'));
  try {
    const marker = join(root, 'invoked');
    const poison = join(root, 'bun');
    // If the wrapper picked this up, it would "succeed" without running the CLI.
    writeFileSync(poison, `#!/bin/sh\n: > "${marker}"\nexit 0\n`);
    chmodSync(poison, 0o755);
    const env = candidateCliEnv({ BUN_BIN: poison });
    expect(
      env.BUN_BIN,
      'the candidate environment scrubs the interpreter override'
    ).toBeUndefined();
    const refusal = runHolo(['migrate', 'parity'], env);
    expect(refusal.status, 'the candidate CLI refused before the network').toBe(2);
    expect(`${refusal.stdout}${refusal.stderr}`.includes(PRODUCTION_REFUSAL)).toBe(true);
    expect(existsSync(marker), 'the alternate launcher was never invoked').toBe(false);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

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
    } catch {
      throw new Error('reading the source share links failed');
    }
  }

  async function readDestination(): Promise<ShareLinkRow[]> {
    try {
      return linksFromD1(d1Rows(persistTo, DESTINATION_SHARE_LINKS_SQL));
    } catch {
      throw new Error('reading the destination share links failed');
    }
  }

  async function compareNow(label: string): Promise<ShareLinkComparison> {
    const source = await readSource();
    const destination = await readDestination();
    for (const row of [...source, ...destination]) knownTokens.add(row.share_token);
    const comparison = compareShareLinks(source, destination);
    const printed = JSON.stringify(comparison);
    // The leak check runs FIRST: nothing is printed before it passes, and it
    // throws without echoing the value it found.
    requireSafeCapture(printed);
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
    expect(source.length).toBe(5);
    expect(destination.length).toBe(5);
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
    knownTokens.add(token);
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
    const lock = readFileSync(join(cluster.dataDir, 'postmaster.pid'), 'utf8').split('\n');
    writeFileSync(
      join(cluster.dataDir, 'share-fixture-owner.json'),
      JSON.stringify({
        nonce: fixtureNonce,
        parent: process.pid,
        database: SCRATCH_DB,
        postmaster: lock[0],
        started: lock[2],
      }),
      { flag: 'wx', mode: 0o600 }
    );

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
    for (const row of source) knownTokens.add(row.share_token);

    const archive = await createLocalArchive().catch(() => {
      throw new Error('local D1 migration failed');
    });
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
      } catch {
        throw new Error('the real D1 import failed');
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

    baseline = destinationRows(
      'SELECT id, title, share_token, is_public, created_at FROM documents ORDER BY id',
      'baseline rows'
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
    expect(source.length).toBe(5);
    const previews = new Set(source.map((row) => preview(row.share_token)));
    expect(previews.size, 'each observed source link has a distinct preview').toBe(5);
    expect(source.filter((row) => row.is_public === true).length).toBe(4);
    expect(source.filter((row) => row.is_public === false).length).toBe(1);
    const tokenRows = destinationRows(
      'SELECT id, share_token FROM documents WHERE share_token IS NOT NULL ORDER BY id',
      'token rows'
    );
    expect(tokenRows.length).toBe(5);

    // Inspect the actual streams before the test's diagnostic redactor.
    function assertPublicRefusal(url: string, json: boolean, reason: string, canaries: string[]) {
      const args = ['seed:e2e', '--share-links-fixture', ...(json ? ['--json'] : [])];
      const result = spawnSync(HOLO, args, {
        cwd: REPO_ROOT,
        env: fixtureTargetEnv({ DATABASE_URL: url, DATABASE_URL_OWNER: url }),
        encoding: 'utf8',
        timeout: CLI_TIMEOUT_MS,
      });
      const output = `${result.stdout ?? ''}${result.stderr ?? ''}`;
      requireSafeCapture(output);
      expect(result.status, 'the fixture CLI refused').toBe(1);
      expect(
        canaries.some((value) => output.includes(value)),
        'public refusal leaked input'
      ).toBe(false);
      expect(output.includes(reason), 'the CLI reported the expected refusal').toBe(true);
      if (json) expect(JSON.parse(result.stdout).ok).toBe(false);
    }

    const rejected = new URL(scratchUrl);
    rejected.pathname = '/db-canary';
    rejected.username = 'user-canary';
    rejected.password = 'password-canary';
    rejected.search = 'query-canary';
    rejected.hash = 'fragment-canary';
    // This URL passes the ownership gate, then PostgreSQL rejects its missing
    // role. Neither output mode may forward the driver's role/database detail.
    const missingRole = new URL(scratchUrl);
    missingRole.username = 'role_canary_nonexistent';
    const beforeRepeat = await controlSnapshot(scratchUrl);
    for (const json of [true, false]) {
      assertPublicRefusal(rejected.href, json, 'must not carry a query setting', ['canary']);
      assertPublicRefusal('canary-protocol://localhost', json, 'a PostgreSQL URL is required', [
        'canary',
      ]);
      assertPublicRefusal(missingRole.href, json, 'database operation unavailable', [
        'role_canary',
        SCRATCH_DB,
      ]);
      assertPublicRefusal(scratchUrl, json, 'target already contains application rows', [
        SCRATCH_DB,
      ]);
    }
    expect(await controlSnapshot(scratchUrl)).toEqual(beforeRepeat);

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
      expectDifference: (comparison: ShareLinkComparison) => void,
      beforeRestore?: (comparison: ShareLinkComparison) => Promise<void> | void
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
        // A comparator-only control runs while the real drift still exists, then
        // restoration below puts the destination back to the observed baseline.
        if (beforeRestore !== undefined) await beforeRestore(comparison);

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
    const tokenless = destinationRows<{ id: string }>(
      'SELECT id FROM documents WHERE share_token IS NULL ORDER BY id',
      'tokenless documents'
    )[0]?.id;
    if (typeof tokenless !== 'string') {
      throw new Error('the fixture seeded no destination document without a token');
    }

    // ① token_changed — one live link is re-minted on the destination only.
    const changedRow = baselineRow(liveRowAt(0).id);
    const changedToken = mintToken('changed');
    expect(previews.has(preview(changedToken))).toBe(false);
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
    let liveStateControl: Record<string, unknown> | undefined;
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
        assertLiveStateDriftDetected(
          comparison,
          privatized.id,
          preview(String(privatized.share_token))
        );
      },
      async (comparison) => {
        // The comparator-only negative control: the REAL drifted PG18 + D1 rows,
        // compared by a scratch copy of the REAL comparator with ONLY the
        // live-state mismatch disabled. The registered assertion helper must
        // reject that comparison, proving this drift case dies with the product
        // comparison rather than with equal-visibility test inputs.
        const realSource = await readSource();
        const realDestination = await readDestination();
        const blindComparator = await liveStateBlindComparator();
        try {
          const blind = blindComparator.compare(realSource, realDestination);
          expect(
            blind.matches,
            'a comparator without the live-state check would call the drifted stores identical'
          ).toBe(true);
          let rejected = false;
          try {
            assertLiveStateDriftDetected(
              blind,
              privatized.id,
              preview(String(privatized.share_token))
            );
          } catch {
            rejected = true;
          }
          expect(
            rejected,
            'the registered live-state drift assertion rejects the blind comparison'
          ).toBe(true);
          liveStateControl = {
            comparator:
              'scratch copy of packages/platform/src/migrate/share-links.ts with the is_public mismatch branch disabled',
            real: {
              identical: comparison.identical,
              live: comparison.live,
              differences: comparison.differences,
            },
            blind: {
              identical: blind.identical,
              live: blind.live,
              differences: blind.differences,
            },
            assertion:
              'assertLiveStateDriftDetected passes the real comparison and throws for the blind one',
          };
        } finally {
          blindComparator.cleanup();
        }
      }
    );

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

    // ④ missing — one destination link's token is cleared; the row and its
    // live state stay exactly as imported.
    const dropped = baselineRow(liveRowAt(0).id);
    await drift(
      'missing',
      [dropped.id],
      () => {
        d1Write(
          persistTo,
          `UPDATE documents SET share_token = NULL WHERE id = ${sqlText(dropped.id)}`,
          'clear one destination link token only'
        );
      },
      (comparison) => {
        expect(comparison.identical).toBe(4);
        expect(comparison.destination).toBe(4);
        expect(comparison.live).toEqual({ source: 4, destination: 3 });
        const kept = destinationRows<{ id: string; is_public: number }>(
          `SELECT id, is_public FROM documents WHERE id = ${sqlText(dropped.id)}`,
          'the missing-link row'
        );
        expect(kept.length, 'the imported document row itself still exists').toBe(1);
        expect(
          Number(kept[0]?.is_public),
          'the missing-link row keeps its imported live state'
        ).toBe(1);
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
    expect(previews.has(preview(extraToken)) || preview(extraToken) === preview(changedToken)).toBe(
      false
    );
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
    expect((await readDestination()).filter((row) => row.is_public === 1).length).toBe(4);

    // ── refusals happen before any write, even with the general override ──
    const sourceBeforeRefusals = await sourceTupleDigest();
    const sourceBlobsBeforeRefusals = blobTreeDigest(blobDir);

    /** Every refusal: non-zero, the target sentence, and no connection attempt. */
    function expectRefused(label: string, run: HoloRun, phrase: string): void {
      const text = `${run.stdout}${run.stderr}`;
      expect(run.status, label).not.toBe(0);
      expect(text.includes(phrase), label).toBe(true);
      expect(
        /ECONNREFUSED|ETIMEDOUT|ENOTFOUND|platform CLI not found/.test(text),
        `${label}: refused before any network I/O`
      ).toBe(false);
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

    const noPidDir = join(runDir, 'no-pid-pg');
    mkdirSync(noPidDir, { recursive: true });
    writeFileSync(join(noPidDir, 'PG_VERSION'), '18\n', 'utf8');
    expectRefused(
      'a data directory that owns no live postmaster',
      runHolo(
        ['seed:e2e', '--share-links-fixture', '--json'],
        fixtureTargetEnv({
          DATABASE_URL: scratchUrl,
          DATABASE_URL_OWNER: scratchUrl,
          HOLO_PRIVATE_PG_DATA_DIR: noPidDir,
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
      'must not carry a query setting'
    );

    const pgEnv = fixtureTargetEnv({
      DATABASE_URL: scratchUrl,
      DATABASE_URL_OWNER: scratchUrl,
    });
    pgEnv.PGHOST = '192.0.2.1';
    expectRefused(
      'an inherited libpq target',
      runHolo(['seed:e2e', '--share-links-fixture', '--json'], pgEnv, 30_000),
      'a libpq variable is also set'
    );

    // A lockfile whose PID is dead: two lines of text are not a live cluster.
    const staleDir = join(runDir, 'stale-pg');
    writeFakePostmasterPid(staleDir, 2_147_483_646, Number(new URL(scratchUrl).port));
    expectRefused(
      'a stale postmaster.pid',
      runHolo(
        ['seed:e2e', '--share-links-fixture', '--json'],
        fixtureTargetEnv({
          DATABASE_URL: scratchUrl,
          DATABASE_URL_OWNER: scratchUrl,
          HOLO_PRIVATE_PG_DATA_DIR: staleDir,
        }),
        30_000
      ),
      'stale postmaster.pid'
    );
    expect(await sourceTupleDigest(), 'the stale-lockfile refusal wrote no database row').toBe(
      sourceBeforeRefusals
    );
    expect(blobTreeDigest(blobDir), 'the stale-lockfile refusal wrote no blob').toBe(
      sourceBlobsBeforeRefusals
    );

    // The URL's port is owned by a real listener, but by this test process — not
    // by a PostgreSQL postmaster bound to the named data directory.
    await withLoopbackListener(async (port) => {
      const wrongDir = join(runDir, 'wrong-listener-pg');
      writeFakePostmasterPid(wrongDir, process.pid, port);
      const wrongUrl = new URL(scratchUrl);
      wrongUrl.port = String(port);
      expectRefused(
        'a port owned by another listener',
        runHolo(
          ['seed:e2e', '--share-links-fixture', '--json'],
          fixtureTargetEnv({
            DATABASE_URL: wrongUrl.toString(),
            DATABASE_URL_OWNER: wrongUrl.toString(),
            HOLO_PRIVATE_PG_DATA_DIR: wrongDir,
          }),
          30_000
        ),
        'not a PostgreSQL 18 postmaster'
      );
      expect(await sourceTupleDigest(), 'the wrong-listener refusal wrote no database row').toBe(
        sourceBeforeRefusals
      );
      expect(blobTreeDigest(blobDir), 'the wrong-listener refusal wrote no blob').toBe(
        sourceBlobsBeforeRefusals
      );
    });

    const other = await startCluster(join(runDir, 'second-pg'));
    try {
      const address = new URL(scratchUrl);
      address.port = String(other.port);
      expectRefused(
        'real postmaster bound to another endpoint',
        runHolo(
          ['seed:e2e', '--share-links-fixture'],
          fixtureTargetEnv({ DATABASE_URL: address.href, DATABASE_URL_OWNER: address.href })
        ),
        'does not own the requested IPv4 listener'
      );
    } finally {
      await other.stop();
    }
    expectRefused(
      'another run’s nonce',
      runHolo(
        ['seed:e2e', '--share-links-fixture'],
        fixtureTargetEnv({
          DATABASE_URL: scratchUrl,
          DATABASE_URL_OWNER: scratchUrl,
          HOLO_SHARE_FIXTURE_NONCE: randomUUID(),
        })
      ),
      'cluster is not bound to this fixture run and database'
    );

    // The source itself never moved through any of the refusals.
    expect(await sourceTupleDigest(), 'the source rows are untouched by every refusal').toBe(
      sourceBeforeRefusals
    );
    expect(blobTreeDigest(blobDir), 'the source blob root is untouched by every refusal').toBe(
      sourceBlobsBeforeRefusals
    );

    // ── deliberate diagnostic failures disclose no token and no credential ──
    // A rejected `::uuid` statement echoes its input in Postgres's own error;
    // sanitizing that error must remove the token before anyone sees it.
    const diagnosticToken = sourceBefore[0]?.share_token;
    if (!diagnosticToken) throw new Error('the source has no token for the diagnostic control');
    let rawQueryFailure = '';
    try {
      await db().unsafe(`SELECT '${diagnosticToken}'::uuid`);
    } catch (error) {
      rawQueryFailure = error instanceof Error ? error.message : String(error);
    }
    const rawQueryWouldLeak = rawQueryFailure.includes(diagnosticToken);
    expect(
      rawQueryWouldLeak,
      'the deliberate query failure really carries the value before sanitizing'
    ).toBe(true);
    const sanitizedQuery = sanitizedFailure('deliberate query failure', new Error(rawQueryFailure));
    expect(
      sanitizedQuery.message.includes(diagnosticToken),
      'the query diagnostic carries no full share token'
    ).toBe(false);
    expect(
      /postgres(?:ql)?:\/\/[^\s/@]+(?::[^\s/@]*)?@/i.test(sanitizedQuery.message),
      'the query diagnostic carries no credentialed URL'
    ).toBe(false);

    // PostgreSQL includes its rejected input in this real diagnostic. Pass the
    // disposable URL on stdin, never in an argument or an assertion diff.
    const credentialUrl = `postgres://${diagnosticToken}:canary@127.0.0.1:1/example`;
    const child = spawnSync(pgTool('psql'), ['-X', '-v', 'ON_ERROR_STOP=1', scratchUrl], {
      input: `SELECT '${credentialUrl}'::uuid;\n`,
      encoding: 'utf8',
      timeout: 30_000,
    });
    expect(child.status).toBe(3);
    const raw = `${child.stdout ?? ''}${child.stderr ?? ''}`;
    expect(raw.includes(credentialUrl), 'raw diagnostic contained the credentialed URL').toBe(true);
    const childDiagnostic = redact(raw);
    expect(
      childDiagnostic.includes(diagnosticToken),
      'the child diagnostic carries no full share token'
    ).toBe(false);
    expect(
      /postgres(?:ql)?:\/\/[^\s/@]+(?::[^\s/@]*)?@/i.test(childDiagnostic),
      'the child diagnostic carries no credentialed URL'
    ).toBe(false);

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
        wrong_private_cluster:
          'different live PostgreSQL listener and mismatched run nonce refused',
        existing_rows: 'both CLI modes refused a repeat seed without changing the target',
        public_errors:
          'both modes withheld input and database details on rejected and admitted targets',
        stale_lockfile:
          'dead postmaster.pid refused before writes; source rows and blobs unchanged',
        wrong_listener:
          'a loopback port owned by a non-postmaster process refused before writes; source rows and blobs unchanged',
        owner_endpoint_mismatch: 'refused before writes',
        query_redirect: 'refused before writes',
        libpq_target: 'refused before writes',
        live_state_comparator: liveStateControl ?? null,
        diagnostics:
          'a deliberate rejected query and a deliberate failing child disclosed neither a full token nor a credentialed URL',
        default_seed: '19 documents, 19 live share tokens, 0 private',
      },
      governed_policy_receipts:
        'runtime_commands.build and runtime_commands.test run e2e_surface_check.py and coldboot_check.py with --governed on this file',
    };
    const serialized = `${JSON.stringify(evidence, null, 2)}\n`;
    requireSafeCapture(serialized);
    mkdirSync(dirname(evidenceArtifact(FLOW_ID)), { recursive: true });
    writeFileSync(evidenceArtifact(FLOW_ID), serialized, 'utf8');
    process.stdout.write(`[SHR-001] evidence → ${evidenceArtifact(FLOW_ID)}\n`);
    const artifactText = readFileSync(evidenceArtifact(FLOW_ID), 'utf8');
    requireSafeCapture(artifactText);
    expect(artifactText === serialized).toBe(true);
    expect(JSON.parse(artifactText) as { flow: string }).toMatchObject({
      flow: FLOW_ID,
      status: 'passed',
    });
  }, 1_800_000);
});

/** Differences in document-id order; the stores return rows ordered by id. */
function sortedByDocument(rows: readonly ShareLinkDifference[]): ShareLinkDifference[] {
  return [...rows].sort((left, right) => left.document_id.localeCompare(right.document_id));
}
