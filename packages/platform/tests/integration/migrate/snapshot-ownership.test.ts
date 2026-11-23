/**
 * FIX-RH-01 AC-2 — a snapshot takes an unused destination, or it takes nothing.
 *
 * `takeSnapshot` used to `mkdir -p` the directory it was given and remove it on
 * every failure path. Pointed at a directory the operator already used — a
 * `note.txt` and some unrelated `pg/` bytes are enough — it refused, then deleted
 * the directory it had refused to write into. The guard this file pins is the
 * other way round: the copy is built in a private staging directory that is
 * proven before its first byte lands in it and published with a kernel no-replace
 * rename, so an occupied destination of any kind survives untouched. NO failure
 * path removes anything at all — a directory this run created can still gain
 * entries it does not own, so holding the inode never licenses deleting what is
 * inside it — and every failure after acquisition says where the copy is, or
 * says that its current location is unknown.
 *
 * Everything here is real: a private loopback PostgreSQL 18 cluster is migrated by
 * `bin/holo db:migrate` and seeded with content rows, `takeSnapshot` runs its own
 * `pg_dump | pg_restore` passes against it, the fresh copy is opened through the
 * product's own restore path (`openSource(snapshotDir)` starts the cluster under
 * `<snapshot>/pg`), and the counts a person reads are the restored cluster's.
 * Nothing here touches the old system, a hosted resource, or the operator's files:
 * the only cluster stopped is the one this file started.
 */
import { execFile, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  closeSync,
  constants,
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  openSync,
  readdirSync,
  readFileSync,
  realpathSync,
  renameSync,
  rmSync,
  symlinkSync,
  writeFileSync,
  writeSync,
} from 'node:fs';
import { createConnection } from 'node:net';
import { homedir, tmpdir } from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import postgres from 'postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sha256Hex } from '../../../src/blob/utils.ts';
import { type BundleTableRows, openBundle, writeBundle } from '../../../src/migrate/bundle.ts';
import {
  type D1Row,
  type D1Statement,
  storedWranglerToken,
} from '../../../src/migrate/load/cf-api.ts';
import {
  d1ImportStage,
  type ImportApi,
  type ImportTarget,
  importBundle,
  verifyImported,
} from '../../../src/migrate/load/d1-import.ts';
import { type LocalCluster, pgTool, startCluster } from '../../../src/migrate/local-cluster.ts';
import { SNAPSHOT_STAGING_OWNER_FILE, takeSnapshot } from '../../../src/migrate/snapshot.ts';
import {
  readSnapshotManifest,
  type SnapshotManifest,
} from '../../../src/migrate/snapshot-layout.ts';
import { openSource } from '../../../src/migrate/source.ts';
import { ALREADY_COMPLETE_LINE, runStages } from '../../../src/migrate/stages.ts';
import { requirePlatformIt } from '../helpers/require-platform-it.ts';

requirePlatformIt('FIX-RH-01 MOVE-SNAPSHOT-OWNERSHIP');

/**
 * The lane's own boundary: no hosted Cloudflare credential and no outbound HTTP.
 *
 * Both the local D1 and the snapshot cluster are loopback-only, so this lane has
 * no reason to reach the network. The credential names are removed from this
 * process (and therefore from every wrangler child it starts) and `fetch` refuses
 * every non-loopback host — independently of whatever the product code under test
 * does. A candidate that falls back to the hosted D1 client during a mutation run
 * therefore fails HERE, on this machine, with no request leaving it.
 */
const HOSTED_ENV = /^(?:CLOUDFLARE_|CF_|WRANGLER_)/;
const strippedEnv: Record<string, string | undefined> = {};
const realFetch = globalThis.fetch;
let isolatedHome = '';
const loginRoots = ['HOME', 'XDG_CONFIG_HOME', 'WRANGLER_HOME', 'WRANGLER_CONFIG'] as const;

function guardHostedCloudflare(): void {
  for (const name of Object.keys(process.env)) {
    if (!HOSTED_ENV.test(name)) continue;
    strippedEnv[name] = process.env[name];
    delete process.env[name];
  }
  isolatedHome = mkdtempSync(join(tmpdir(), 'frh-home-'));
  for (const name of loginRoots) {
    if (!(name in strippedEnv)) strippedEnv[name] = process.env[name];
    process.env[name] = isolatedHome;
  }
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    const host = new URL(url).hostname;
    if (host === '127.0.0.1' || host === 'localhost' || host === '[::1]') {
      return realFetch(input, { ...init, redirect: 'error' });
    }
    throw new Error(`local-only lane: outbound HTTP to ${host} is refused`);
  }) as typeof fetch;
}

function restoreHostedCloudflare(): void {
  globalThis.fetch = realFetch;
  for (const [name, value] of Object.entries(strippedEnv)) {
    if (value === undefined) delete process.env[name];
    else process.env[name] = value;
  }
}

beforeAll(() => {
  guardHostedCloudflare();
});

/** Wait, bounded, for a process this lane started to exit. */
async function waitForPidGone(pid: number, timeoutMs = 30_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      process.kill(pid, 0);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ESRCH') return;
      throw error;
    }
    await new Promise((finish) => setTimeout(finish, 100));
  }
  throw new Error('the snapshot postmaster did not exit');
}

/** A refused loopback connection is the only proof a port stopped listening. */
function portRefuses(port: number): Promise<boolean> {
  return new Promise((finish) => {
    const socket = createConnection({ host: '127.0.0.1', port });
    const done = (refused: boolean) => {
      socket.destroy();
      finish(refused);
    };
    socket.once('error', (error: NodeJS.ErrnoException) => done(error.code === 'ECONNREFUSED'));
    socket.once('connect', () => done(false));
    socket.setTimeout(2000, () => done(false));
  });
}

const execFileAsync = promisify(execFile);
const HERE = dirname(fileURLToPath(import.meta.url));
/** migrate → integration → tests → platform → repository root. */
const REPO_ROOT = resolve(HERE, '../../../../..');
/** The operator's own CLI, run exactly as the operator runs it. */
const HOLO = join(REPO_ROOT, 'bin', 'holo');

/** The eight content tables a snapshot copies. */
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

/** The seeded, positive document count the restored copy must return. */
const DOCUMENTS = 4;
const PASSAGES_PER_DOCUMENT = 2;
const BLOB = Buffer.from('private snapshot file\n');
const BLOB_HASH = sha256Of(BLOB);
const blobPath = join(BLOB_HASH.slice(0, 2), BLOB_HASH.slice(2, 4), BLOB_HASH);

/** One schema migration and two snapshot passes are each minutes at most. */
const SETUP_TIMEOUT_MS = 900_000;
const TEST_TIMEOUT_MS = 900_000;
/** The writer watch every case here runs with: one second is a real window. */
const WATCH_SECONDS = 1;

/** The pinned wrangler, and the package whose config and migrations it reads. */
const WRANGLER_BIN = join(REPO_ROOT, 'node_modules', '.bin', 'wrangler');
const ARCHIVE_DIR = join(REPO_ROOT, 'packages', 'archive');
const D1_BINDING = 'DB';
const WRANGLER_TIMEOUT_MS = 300_000;

/** The local-D1 fixture: four documents, one source and one passage each. */
const LOCAL_DOCUMENTS = 4;
const LOCAL_FILE_OBJECT = '30000000-0000-4000-8000-000000000001';
const LOCAL_CHANGED_BODY = 'A different body under the same id, on the local D1 lane.';

function documentId(index: number): string {
  return `00000000-0000-4000-8000-${String(index).padStart(12, '0')}`;
}

function sourceId(index: number): string {
  return `10000000-0000-4000-8000-${String(index).padStart(12, '0')}`;
}

function passageId(index: number): string {
  return `20000000-0000-4000-8000-${String(index).padStart(12, '0')}`;
}

/** One second apart, so a read order is total. */
function isoAt(index: number): string {
  return new Date(Date.UTC(2026, 10, 2, 0, 0, 0) + index * 1000).toISOString();
}

function sha256Of(bytes: Buffer): string {
  return createHash('sha256').update(bytes).digest('hex');
}

/** One line of the transcript, captured so an assertion can read it. */
function recorder(): { lines: string[]; print: (line: string) => void } {
  const lines: string[] = [];
  return { lines, print: (line: string) => lines.push(line) };
}

/** Every file under `dir`, at any depth, relative to it and sorted. */
function filesUnder(dir: string): string[] {
  if (!existsSync(dir)) return [];
  const found: string[] = [];
  const walk = (current: string): void => {
    for (const entry of readdirSync(current)) {
      const path = join(current, entry);
      if (lstatSync(path).isDirectory()) walk(path);
      else found.push(relative(dir, path));
    }
  };
  walk(dir);
  return found.sort();
}

/** `relative path → sha256` for every file under `dir`: a whole-tree fingerprint. */
function treeDigest(dir: string): Record<string, string> {
  const digest: Record<string, string> = {};
  for (const file of filesUnder(dir)) {
    digest[file] = sha256Hex(readFileSync(join(dir, file)));
  }
  return digest;
}

/** Every `postmaster.pid` under `dir`: proof that no cluster outlived its owner. */
function postmasterPids(dir: string): string[] {
  return filesUnder(dir).filter((file) => file.endsWith('postmaster.pid'));
}

/**
 * Every `postmaster.pid` in the run directory EXCEPT the source cluster's own.
 *
 * The source cluster is the one this file started and keeps alive for every case;
 * a copy's cluster is the one that must never outlive the copy.
 */
function strayPostmasters(): string[] {
  const source = join(runDir, 'pg');
  return postmasterPids(runDir).filter((file) => !join(runDir, file).startsWith(`${source}/`));
}

/** The write refusal `takeSnapshot` answers with, or null when it did not refuse. */
async function refusalOf(
  run: () => Promise<unknown>
): Promise<{ message: string; exitCode?: number } | null> {
  try {
    await run();
  } catch (error) {
    const failure = error as Error & { exitCode?: unknown };
    return {
      message: failure.message,
      ...(typeof failure.exitCode === 'number' ? { exitCode: failure.exitCode } : {}),
    };
  }
  return null;
}

/**
 * Same, for a promise started before the caller is ready to await it.
 *
 * The handlers are attached immediately, so a run that refuses while the test is
 * still setting up is collected rather than reported as an unhandled rejection.
 */
function refusalFrom(
  promise: Promise<unknown>
): Promise<{ message: string; exitCode?: number } | null> {
  return refusalOf(() => promise);
}

/**
 * Every retained-location sentence in a refusal, read by its own prefix.
 *
 * Counting the prefix — not occurrences of a path — is what makes "one note"
 * mean one note: the canonical path can also appear as the acquisition name, and
 * a temporary directory may already be canonical.
 */
function retainedLocations(message: string): string[] {
  return [...message.matchAll(/Copy retained at (.*?) \(acquired as /gu)].map((match) =>
    String(match[1])
  );
}

const nestedNote = Buffer.from('a file this run never wrote\n', 'utf8');

/** Check the file before resolving the directory: even loss of the whole
 * partial copy must fail on missing bytes, not on a later path lookup. */
function verifyNestedNote(staging: string): string {
  const path = join(staging, 'pg', 'operator-notes.txt');
  expect(existsSync(path), 'the unrelated nested file survives after launch').toBe(true);
  const bytes = readFileSync(path);
  expect(bytes, 'the retained file keeps its exact bytes').toEqual(nestedNote);
  return sha256Of(bytes);
}

// ── the run-owned local D1 ────────────────────────────────────────────────
//
// Finding 4's lane: the D1 the real migration runner writes to here is the one
// `wrangler d1 … --local` creates on a `--persist-to` directory this file owns,
// with `packages/archive/migrations/` applied by wrangler itself. No hosted D1,
// no account, nothing outside the run's directory. Reads and writes go through
// `wrangler d1 execute --local`. A batch is one atomic `--file` invocation;
// a real rollback probe below checks that contract.

type D1Answer = { readonly results?: unknown; readonly success?: boolean; readonly error?: string };

type CommandResult = { readonly code: number; readonly stdout: string; readonly stderr: string };

/** Runs one real command from an argv array and returns its streams, never throwing. */
function runCommand(file: string, args: readonly string[], cwd: string): Promise<CommandResult> {
  return new Promise((finish) => {
    const child = spawn(file, [...args], {
      cwd,
      env: { ...process.env, CI: '1', WRANGLER_SEND_METRICS: 'false' },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    let settled = false;
    const done = (result: CommandResult): void => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      finish(result);
    };
    const timer = setTimeout(() => {
      stderr += `\n[local-d1] wrangler ${args.slice(0, 2).join(' ')} did not finish in ${WRANGLER_TIMEOUT_MS}ms`;
      try {
        child.kill('SIGKILL');
      } catch {
        // Already gone.
      }
      done({ code: -1, stdout, stderr });
    }, WRANGLER_TIMEOUT_MS);
    child.stdout?.setEncoding('utf8');
    child.stderr?.setEncoding('utf8');
    child.stdout?.on('data', (chunk: string) => {
      stdout += chunk;
    });
    child.stderr?.on('data', (chunk: string) => {
      stderr += chunk;
    });
    child.on('error', (error) => {
      done({ code: -1, stdout, stderr: `${stderr}${error.message}` });
    });
    child.on('close', (code) => done({ code: code ?? -1, stdout, stderr }));
  });
}

/** Report the operation and exit code, never SQL bindings or CLI output. */
async function wranglerStep(args: readonly string[], what: string): Promise<string> {
  const result = await runCommand(WRANGLER_BIN, args, ARCHIVE_DIR);
  if (result.code !== 0) {
    throw new Error(`local D1: ${what} failed (wrangler exit ${result.code})`);
  }
  return result.stdout;
}

/** The `[{ results, success, meta }]` array `--json` prints. */
function parseD1Answers(stdout: string, what: string): D1Answer[] {
  try {
    const parsed = JSON.parse(stdout) as unknown;
    if (Array.isArray(parsed)) return parsed as D1Answer[];
  } catch {
    // Fall through to the bracketed slice below.
  }
  const start = stdout.indexOf('[');
  const end = stdout.lastIndexOf(']');
  if (start !== -1 && end > start) {
    try {
      const parsed = JSON.parse(stdout.slice(start, end + 1)) as unknown;
      if (Array.isArray(parsed)) return parsed as D1Answer[];
    } catch {
      // Fall through to the thrown error.
    }
  }
  throw new Error(`local D1: wrangler printed no JSON answer for ${what}`);
}

/** One bound value as a SQLite literal — the transport's own rendering, never SQL text. */
function sqlLiteral(value: unknown): string {
  if (value === null || value === undefined) return 'NULL';
  if (typeof value === 'boolean') return value ? '1' : '0';
  if (typeof value === 'bigint') return value.toString();
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) {
      throw new Error(`local D1: ${String(value)} is not a value SQLite can bind`);
    }
    return String(value);
  }
  if (typeof value === 'string') return `'${value.replaceAll("'", "''")}'`;
  throw new Error(`local D1: cannot bind a ${typeof value} as one SQL value`);
}

/**
 * The loader's own statement with its `?` placeholders rendered as literals.
 *
 * The loader only ever uses `?` as a placeholder (no `?` appears inside its SQL
 * text), so the render is a transport detail here: the statement text and every
 * value are still the loader's own.
 */
function renderSql(sql: string, params: readonly unknown[] = []): string {
  let index = 0;
  const rendered = sql.replace(/\?/g, () => {
    if (index >= params.length) {
      throw new Error('local D1: a statement has more placeholders than bound values');
    }
    const value = sqlLiteral(params[index]);
    index += 1;
    return value;
  });
  if (index !== params.length) {
    throw new Error('local D1: a statement has more bound values than placeholders');
  }
  return rendered;
}

/** The five moving tables, and each one's key columns, for a total read order. */
const D1_TABLES = ['documents', 'sources', 'passages', 'file_objects', 'document_assets'] as const;

const D1_KEY_COLUMNS: Readonly<Record<(typeof D1_TABLES)[number], readonly string[]>> = {
  documents: ['id'],
  sources: ['id'],
  passages: ['id'],
  file_objects: ['id'],
  document_assets: ['document_id', 'file_object_id'],
};

/**
 * The archive's own columns for each moving table — `0001_door_v1.sql`'s list,
 * without the bundle-only `blob_path` / `sha256` fields. A direct seed writes
 * exactly these, one bound value at a time, so the archive starts from rows the
 * importer did not produce.
 */
const D1_COLUMNS: Readonly<Record<(typeof D1_TABLES)[number], readonly string[]>> = {
  documents: [
    'id',
    'legacy_convex_id',
    'title',
    'content',
    'category',
    'file_path',
    'file_type',
    'status',
    'date',
    'time',
    'research_type',
    'iterations',
    'is_public',
    'share_token',
    'source_run_id',
    'published_at',
    'publish_idempotency_key',
    'updated_at',
    'created_at',
    'writer_client_id',
    'last_editor_client_id',
  ],
  sources: [
    'id',
    'legacy_convex_id',
    'source_kind',
    'document_id',
    'content_hash',
    'title',
    'url',
    'metadata_json',
    'normalized_text',
    'retrieved_at',
    'source_domain',
    'provenance_group',
    'self_sourced',
    'created_at',
  ],
  passages: [
    'id',
    'legacy_convex_id',
    'source_id',
    'document_id',
    'ordinal',
    'text',
    'token_count',
    'situating_header',
    'metadata_json',
    'created_at',
  ],
  file_objects: [
    'id',
    'legacy_convex_id',
    'content_hash',
    'mime_type',
    'byte_size',
    'storage_path',
    'r2_key',
    'original_name',
    'metadata_json',
    'created_at',
  ],
  document_assets: ['document_id', 'file_object_id', 'created_at'],
};

interface LocalD1 {
  readonly persistTo: string;
  readonly target: ImportTarget;
  readonly api: ImportApi;
  query(sql: string, params?: readonly unknown[]): Promise<D1Row[]>;
  execute(sql: string, params?: readonly unknown[]): Promise<void>;
  count(table: string): Promise<number>;
  /** sha256 over every row of every moving table, so a write cannot hide in a count. */
  digest(): Promise<string>;
  dispose(): void;
}

/** Creates one run-owned local D1 with the archive's own migrations applied. */
async function openLocalD1(): Promise<LocalD1> {
  const root = mkdtempSync(join(tmpdir(), 'frh-d1-'));
  const persistTo = join(root, 'state');
  const batchDir = join(root, 'batches');
  mkdirSync(batchDir, { recursive: true });
  try {
    await wranglerStep(
      ['d1', 'migrations', 'apply', D1_BINDING, '--local', '--persist-to', persistTo],
      'applying the archive migrations to a local D1'
    );
  } catch (error) {
    rmSync(root, { recursive: true, force: true });
    throw error;
  }

  let sequence = 0;

  const ask = async (sql: string, what: string): Promise<D1Answer[]> => {
    const stdout = await wranglerStep(
      [
        'd1',
        'execute',
        D1_BINDING,
        '--local',
        '--persist-to',
        persistTo,
        '--json',
        '--command',
        sql,
      ],
      what
    );
    const answers = parseD1Answers(stdout, what);
    const first = answers[0];
    if (first === undefined) {
      throw new Error(`local D1: wrangler printed no answer for ${what}`);
    }
    if (first.success === false) {
      throw new Error(`local D1: ${what} was refused`);
    }
    return answers;
  };

  const query = async (sql: string, params: readonly unknown[] = []): Promise<D1Row[]> => {
    const answers = await ask(renderSql(sql, params), 'a read');
    const first = answers[0];
    return Array.isArray(first?.results) ? (first.results as D1Row[]) : [];
  };

  const execute = async (sql: string, params: readonly unknown[] = []): Promise<void> => {
    await ask(renderSql(sql, params), 'a write');
  };

  // One `--file` is one `exec` on the local D1, and miniflare applies a whole
  // file as one batch — the same whole-or-nothing rule D1's REST `batch` has.
  // (`BEGIN`/`COMMIT` are refused by the local runtime itself: it reserves
  // transactions for its own `storage.transaction()` API.) The lane pins this
  // with a real rollback probe before it relies on it.
  const batch: ImportApi['batch'] = async (_databaseId, statements: readonly D1Statement[]) => {
    if (statements.length === 0) return;
    sequence += 1;
    const file = join(batchDir, `batch-${String(sequence).padStart(6, '0')}.sql`);
    const lines: string[] = [];
    for (const statement of statements) {
      lines.push(`${renderSql(statement.sql, statement.params)};`);
    }
    lines.push('');
    writeFileSync(file, lines.join('\n'), 'utf8');
    await wranglerStep(
      ['d1', 'execute', D1_BINDING, '--local', '--persist-to', persistTo, '--file', file],
      'a batch'
    );
  };

  const rows: ImportApi['rows'] = async <T extends D1Row>(
    _databaseId: string,
    sql: string,
    params: readonly unknown[] = []
  ): Promise<T[]> => (await query(sql, params)) as T[];

  const count = async (table: string): Promise<number> => {
    const found = await query(`SELECT count(*) AS n FROM ${table}`);
    return Number(found[0]?.n ?? -1);
  };

  const digest = async (): Promise<string> => {
    const hash = createHash('sha256');
    for (const table of D1_TABLES) {
      const found = await query(
        `SELECT * FROM ${table} ORDER BY ${D1_KEY_COLUMNS[table].join(', ')}`
      );
      hash.update(`${table}\n`);
      for (const row of found) hash.update(`${JSON.stringify(row)}\n`);
    }
    return hash.digest('hex');
  };

  return {
    persistTo,
    target: {
      label: 'fix-rh-01-local',
      accountId: 'local-account',
      databaseId: 'local-database',
      databaseName: 'fix-rh-01-local',
    },
    api: { batch, rows },
    query,
    execute,
    count,
    digest,
    dispose: () => rmSync(root, { recursive: true, force: true }),
  };
}

/** Every row of the five moving tables for the local-D1 lane. */
function localCorpus(options: { readonly changedBody?: string } = {}): BundleTableRows {
  const documents: Record<string, unknown>[] = [];
  const sources: Record<string, unknown>[] = [];
  const passages: Record<string, unknown>[] = [];

  for (let index = 0; index < LOCAL_DOCUMENTS; index += 1) {
    const created = isoAt(index);
    documents.push({
      id: documentId(index),
      legacy_convex_id: null,
      title: `Document ${String(index)}`,
      content:
        options.changedBody !== undefined && index === 1
          ? options.changedBody
          : `The body of local document ${String(index)}.`,
      category: 'prd',
      file_path: `docs/${String(index)}.md`,
      file_type: 'md',
      status: 'ready',
      date: null,
      time: null,
      research_type: null,
      iterations: null,
      is_public: index === 0 ? 1 : 0,
      share_token: index === 0 ? 'local-share-token-0000000000' : null,
      source_run_id: null,
      published_at: null,
      publish_idempotency_key: null,
      updated_at: created,
      created_at: created,
      writer_client_id: null,
      last_editor_client_id: null,
    });
    sources.push({
      id: sourceId(index),
      legacy_convex_id: null,
      source_kind: 'document',
      document_id: documentId(index),
      content_hash: sha256Of(Buffer.from(documentId(index), 'utf8')),
      title: `Source of local document ${String(index)}`,
      url: null,
      metadata_json: null,
      normalized_text: null,
      retrieved_at: null,
      source_domain: null,
      provenance_group: null,
      self_sourced: 1,
      created_at: created,
    });
    passages.push({
      id: passageId(index + 1),
      legacy_convex_id: null,
      source_id: sourceId(index),
      document_id: documentId(index),
      ordinal: 0,
      text: `Passage of local document ${String(index)} holds the archive's words.`,
      token_count: 9,
      situating_header: `Document ${String(index)}`,
      metadata_json: null,
      created_at: created,
    });
  }

  const bytes = Buffer.from('fix-rh-01 local D1 file object\n', 'utf8');
  const hash = sha256Of(bytes);
  const fileObjects: Record<string, unknown>[] = [
    {
      id: LOCAL_FILE_OBJECT,
      legacy_convex_id: null,
      content_hash: hash,
      mime_type: 'text/plain',
      byte_size: bytes.byteLength,
      storage_path: 'docs/0.txt',
      r2_key: null,
      original_name: '0.txt',
      metadata_json: null,
      created_at: isoAt(LOCAL_DOCUMENTS),
      blob_path: `blobs/${hash.slice(0, 2)}/${hash.slice(2, 4)}/${hash}`,
      sha256: hash,
    },
  ];
  const documentAssets: Record<string, unknown>[] = [
    {
      document_id: documentId(0),
      file_object_id: LOCAL_FILE_OBJECT,
      created_at: isoAt(LOCAL_DOCUMENTS),
    },
  ];

  return {
    documents,
    sources,
    passages,
    file_objects: fileObjects,
    document_assets: documentAssets,
  };
}

/** Writes one bundle through MOVE-011's writer and opens it through its reader. */
function localBundle(dir: string, rows: BundleTableRows): ReturnType<typeof openBundle> {
  writeBundle(dir, { taken_at: '2026-11-02T00:00:00.000Z', rows });
  return openBundle(dir);
}

/** One row this lane writes itself, with bound values, not the importer's SQL. */
async function seedLocalRow(
  d1: LocalD1,
  table: (typeof D1_TABLES)[number],
  row: Record<string, unknown>
): Promise<void> {
  const columns = D1_COLUMNS[table];
  await d1.execute(
    `INSERT INTO ${table} (${columns.join(', ')}) VALUES (${columns.map(() => '?').join(', ')})`,
    columns.map((column) => row[column] ?? null)
  );
}

/** Every row of `rows`, written by this lane, bound value by value. */
async function seedLocalRows(
  d1: LocalD1,
  table: (typeof D1_TABLES)[number],
  rows: readonly Record<string, unknown>[]
): Promise<void> {
  for (const row of rows) await seedLocalRow(d1, table, row);
}

let runDir = '';
let cluster: LocalCluster | null = null;
let databaseUrl = '';
/** The source's own counts, read before the first copy and after the last. */
let sourceCounts: Readonly<Record<string, number>> = {};

beforeAll(async () => {
  runDir = mkdtempSync(join(tmpdir(), 'frh-'));
  cluster = await startCluster(join(runDir, 'pg'));
  const database = `holocron_test_fix_rh_01_${String(process.pid).replace(/\D/g, '')}`;

  const admin = postgres(cluster.url, { max: 1, prepare: false, onnotice: () => {} });
  try {
    await admin.unsafe(`CREATE DATABASE "${database}"`);
  } finally {
    await admin.end({ timeout: 5 }).catch(() => undefined);
  }
  databaseUrl = `${cluster.url.slice(0, cluster.url.lastIndexOf('/'))}/${database}`;
  mkdirSync(join(runDir, 'source-blobs'), { recursive: true });

  // The old system's own migrations, run by the old system's own CLI.
  await execFileAsync(HOLO, ['db:migrate', '--json'], {
    cwd: REPO_ROOT,
    env: {
      ...process.env,
      HOLO_DANGEROUS_ALLOW_PROD_DB: '1',
      DATABASE_URL: databaseUrl,
      DATABASE_URL_OWNER: databaseUrl,
      HOLO_BLOB_ROOT: join(runDir, 'source-blobs'),
    },
    timeout: SETUP_TIMEOUT_MS,
    maxBuffer: 64 * 1024 * 1024,
  });

  const sql = postgres(databaseUrl, { max: 1, prepare: false, onnotice: () => {} });
  try {
    const blob = join(runDir, 'source-blobs', blobPath);
    mkdirSync(dirname(blob), { recursive: true });
    writeFileSync(blob, BLOB);
    await sql`insert into file_objects (id, content_hash, byte_size)
        values (${LOCAL_FILE_OBJECT}, ${BLOB_HASH}, ${BLOB.length})`;
    for (let index = 0; index < DOCUMENTS; index += 1) {
      await sql`
        insert into documents (id, title, content, status, is_public, share_token)
        values (${documentId(index)}::uuid, ${`Document ${String(index)}`},
                ${`The body of document ${String(index)}.`}, 'ready',
                ${index === 0}, ${index === 0 ? `share-${String(index)}` : null})`;
      await sql`
        insert into sources (id, source_kind, document_id, title, self_sourced)
        values (${sourceId(index)}::uuid, 'document', ${documentId(index)},
                ${`Source of document ${String(index)}`}, true)`;
      for (let ordinal = 0; ordinal < PASSAGES_PER_DOCUMENT; ordinal += 1) {
        await sql`
          insert into passages (id, source_id, document_id, ordinal, text)
          values (gen_random_uuid(), ${sourceId(index)}, ${documentId(index)}, ${ordinal},
                  ${`Passage ${String(ordinal)} of document ${String(index)}.`})`;
      }
    }
  } finally {
    await sql.end({ timeout: 5 }).catch(() => undefined);
  }

  const reader = await openSource(databaseUrl);
  try {
    const counts: Record<string, number> = {};
    for (const table of CONTENT_TABLES) {
      const rows = await reader.query<{ n: string }>(
        `select count(*)::bigint as n from "${table}"`
      );
      counts[table] = Number(rows[0]?.n ?? -1);
    }
    sourceCounts = counts;
  } finally {
    await reader.close();
  }
}, SETUP_TIMEOUT_MS);

afterAll(async () => {
  if (cluster !== null) await cluster.stop();
  if (runDir.length > 0) rmSync(runDir, { recursive: true, force: true });
  restoreHostedCloudflare();
  if (isolatedHome) rmSync(isolatedHome, { recursive: true, force: true });
}, TEST_TIMEOUT_MS);

describe('FIX-RH-01 AC-2 — a snapshot never writes into, or removes, a path it did not take', () => {
  it(
    'refuses occupied destinations without erasing their contents',
    async () => {
      // The operator's directory: a note and unrelated bytes under `pg/`, which is
      // exactly what the old `mkdir -p` + `rm -rf` destroyed.
      const occupied = join(runDir, 'occupied');
      mkdirSync(join(occupied, 'pg', 'base'), { recursive: true });
      writeFileSync(join(occupied, 'note.txt'), 'mine — do not delete\n', 'utf8');
      writeFileSync(join(occupied, 'pg', 'README'), 'unrelated cluster notes\n', 'utf8');
      writeFileSync(join(occupied, 'pg', 'base', '16384'), Buffer.from([1, 2, 3, 4, 5]));
      const before = treeDigest(occupied);
      expect(Object.keys(before).sort()).toEqual(['note.txt', 'pg/README', 'pg/base/16384']);

      const printed = recorder();
      const refusal = await refusalOf(() =>
        takeSnapshot({
          to: occupied,
          source: databaseUrl,
          blobs: join(runDir, 'source-blobs'),
          watchSeconds: WATCH_SECONDS,
          print: printed.print,
        })
      );

      expect(refusal, 'an occupied directory is refused').not.toBeNull();
      expect(refusal?.exitCode, 'a refusal is the group’s exit code 2').toBe(2);
      expect(refusal?.message, 'the refusal names the directory').toContain(occupied);
      expect(refusal?.message, 'the refusal ends with the boundary sentence').toContain(
        'Nothing was copied'
      );

      const after = treeDigest(occupied);
      expect(after, 'every byte the operator had is still there, unchanged').toEqual(before);
      expect(existsSync(join(occupied, 'manifest.json')), 'no manifest was written').toBe(false);
      expect(
        printed.lines.some((line) => line.includes('snapshot ready')),
        'a refusal never prints the ready line'
      ).toBe(false);
      expect(
        postmasterPids(join(runDir, 'pg')),
        'the source cluster is still the one running'
      ).toEqual(['postmaster.pid']);
      expect(strayPostmasters(), 'a refusal never leaves a copy’s cluster behind').toEqual([]);
    },
    TEST_TIMEOUT_MS
  );

  it(
    'refuses a symlink to an occupied directory without following it',
    async () => {
      const occupied = join(runDir, 'symlinked-owner');
      mkdirSync(join(occupied, 'pg'), { recursive: true });
      writeFileSync(join(occupied, 'note.txt'), 'still mine\n', 'utf8');
      writeFileSync(join(occupied, 'pg', 'data.bin'), Buffer.from([9, 8, 7]));
      const link = join(runDir, 'symlink-target');
      symlinkSync(occupied, link);

      const before = treeDigest(occupied);
      const refusal = await refusalOf(() =>
        takeSnapshot({
          to: link,
          source: databaseUrl,
          blobs: join(runDir, 'source-blobs'),
          watchSeconds: WATCH_SECONDS,
          print: recorder().print,
        })
      );

      expect(refusal, 'a symlink destination is refused').not.toBeNull();
      expect(refusal?.exitCode).toBe(2);
      expect(lstatSync(link).isSymbolicLink(), 'the symlink itself is untouched').toBe(true);
      expect(treeDigest(occupied), 'the target keeps every byte').toEqual(before);
      expect(existsSync(join(occupied, 'manifest.json')), 'no manifest reached the target').toBe(
        false
      );
    },
    TEST_TIMEOUT_MS
  );

  it(
    'refuses links and special files without reading them as manifests',
    async () => {
      const target = join(runDir, 'manifest-safety');
      mkdirSync(target);
      const regular = join(target, 'regular');
      writeFileSync(regular, JSON.stringify({ taken_at: '2026-11-01T00:00:00Z' }));
      const manifest = join(target, 'manifest.json');
      symlinkSync(regular, manifest);
      const inspect = async (to: string) => {
        // A stuck synchronous open in the CLI must not block the test runner.
        const { stdout } = await execFileAsync(
          'bun',
          [
            '--eval',
            `
          import { takeSnapshot } from './packages/platform/src/migrate/snapshot.ts';
          try {
            await takeSnapshot({to: process.env.DEST, source: process.env.SOURCE, watchSeconds: 1,
              print: () => {}});
          } catch (error) { console.log(JSON.stringify({ code: error.exitCode, message: error.message })); }
        `,
          ],
          {
            cwd: REPO_ROOT,
            env: { ...process.env, DEST: to, SOURCE: databaseUrl },
            timeout: 15_000,
          }
        );
        const refusal = JSON.parse(stdout);
        expect(refusal.code).toBe(2);
        expect(refusal.message).not.toContain('snapshot taken at');
      };
      await inspect(target);
      rmSync(manifest);
      await execFileAsync('mkfifo', [manifest]);
      await inspect(target);
      expect(lstatSync(manifest).isFIFO()).toBe(true);
      await inspect(manifest);
      expect(lstatSync(manifest).isFIFO()).toBe(true);
    },
    TEST_TIMEOUT_MS
  );

  it(
    'leaves a competing directory exactly as it found it',
    async () => {
      // An exclusive create that loses the race: the path exists and this run did
      // not create it, so it is not this run's to empty or remove.
      const winner = join(runDir, 'racing-winner');
      mkdirSync(winner);
      writeFileSync(join(winner, 'IN_PROGRESS'), 'another run is here\n', 'utf8');
      const before = treeDigest(winner);

      const refusal = await refusalOf(() =>
        takeSnapshot({
          to: winner,
          source: databaseUrl,
          blobs: join(runDir, 'source-blobs'),
          watchSeconds: WATCH_SECONDS,
          print: recorder().print,
        })
      );

      expect(refusal, 'the loser of an exclusive create is refused').not.toBeNull();
      expect(refusal?.exitCode).toBe(2);
      expect(existsSync(winner), 'the competing directory still exists').toBe(true);
      expect(treeDigest(winner), 'and holds exactly what it held').toEqual(before);
    },
    TEST_TIMEOUT_MS
  );

  it(
    'never writes into a destination replaced while the copy runs',
    async () => {
      // The copy writes into a uniquely-named staging sibling, never through the
      // destination path. This test takes the destination path mid-copy, exactly
      // as a competing process or the operator could, and proves the replacement
      // receives no Postgres write, no manifest, and no deletion.
      const raced = join(runDir, 'raced');
      let staging = '';
      const printed = recorder();
      const settled = refusalFrom(
        takeSnapshot({
          to: raced,
          source: databaseUrl,
          blobs: join(runDir, 'source-blobs'),
          watchSeconds: WATCH_SECONDS,
          print: printed.print,
          observe: (phase, path) => {
            if (phase !== 'acquired') return;
            staging = path;
            mkdirSync(join(raced, 'pg', 'base'), { recursive: true });
            writeFileSync(join(raced, 'note.txt'), 'mine — do not delete\n', 'utf8');
            writeFileSync(join(raced, 'pg', 'base', '16384'), Buffer.from([7, 7, 7, 7]));
          },
        })
      );
      const replacement = {
        'note.txt': sha256Of(Buffer.from('mine — do not delete\n')),
        'pg/base/16384': sha256Of(Buffer.from([7, 7, 7, 7])),
      };

      const refusal = await settled;
      expect(refusal, 'the taken destination refuses the publication').not.toBeNull();
      expect(refusal?.exitCode, 'a refusal is the group’s exit code 2').toBe(2);
      expect(refusal?.message, 'the refusal names the destination it did not take').toContain(
        raced
      );
      expect(refusal?.message, 'the refusal names where the copy is').toContain(staging);

      expect(treeDigest(raced), 'the replacement keeps every byte').toEqual(replacement);
      expect(existsSync(join(raced, 'manifest.json')), 'no manifest reached the replacement').toBe(
        false
      );
      expect(
        filesUnder(join(raced, 'pg')),
        'no Postgres file was written into the replacement'
      ).toEqual(['base/16384']);

      // The copy this run made is a finished snapshot, left where the refusal
      // said, and no cluster outlived the rename that never happened.
      expect(
        existsSync(join(staging, 'manifest.json')),
        'the finished copy stays in its staging directory'
      ).toBe(true);
      expect(strayPostmasters(), 'no cluster outlived the run').toEqual([]);
    },
    TEST_TIMEOUT_MS
  );

  it(
    'leaves a replacement of its own staging directory untouched and names it',
    async () => {
      // The ownership anchor, raced directly: the copy has taken its staging
      // directory (marked, mode 0700) and is in its first awaited source read
      // when another process moves that directory away and puts its own in the
      // same name. This run must stop before writing again, leave the replacement
      // byte for byte as it is, keep the directory it did acquire, and name it.
      const destination = join(runDir, 'staging-swapped');
      const printed = recorder();
      let acquired = '';
      let movedAside = '';

      const settled = refusalFrom(
        takeSnapshot({
          to: destination,
          source: databaseUrl,
          blobs: join(runDir, 'source-blobs'),
          watchSeconds: WATCH_SECONDS,
          print: printed.print,
          observe: async (milestone, staging) => {
            if (milestone !== 'acquired') return;
            acquired = staging;
            movedAside = `${staging}-moved-aside`;
            renameSync(staging, movedAside);
            mkdirSync(staging, { mode: 0o700 });
            writeFileSync(join(staging, 'note.txt'), 'mine — do not delete\n', 'utf8');
          },
        })
      );

      const refusal = await settled;
      expect(acquired, 'the run reported the staging directory it acquired').not.toBe('');
      expect(refusal, 'a lost staging directory refuses the copy').not.toBeNull();
      expect(refusal?.exitCode, 'a refusal is the group’s exit code 2').toBe(2);
      expect(refusal?.message, 'the refusal names the staging path').toContain(acquired);

      expect(treeDigest(acquired), 'the replacement keeps exactly its own bytes').toEqual({
        'note.txt': sha256Of(Buffer.from('mine — do not delete\n', 'utf8')),
      });
      expect(existsSync(join(acquired, 'manifest.json')), 'no manifest was written').toBe(false);
      expect(existsSync(join(acquired, 'pg')), 'no Postgres file was started').toBe(false);

      expect(existsSync(movedAside), 'the directory this run acquired was not deleted').toBe(true);
      expect(
        existsSync(join(movedAside, SNAPSHOT_STAGING_OWNER_FILE)),
        'it still carries the run’s ownership mark'
      ).toBe(true);
      expect(existsSync(destination), 'the destination was never created').toBe(false);
      expect(strayPostmasters(), 'no cluster was started').toEqual([]);
    },
    TEST_TIMEOUT_MS
  );

  it(
    'reports the retained inode after its working directory moves',
    async () => {
      const to = join(runDir, 'relocated');
      // Exercise a symlinked parent even when the runner's TMPDIR is not a link.
      mkdirSync(join(runDir, 'retained-copies'));
      const alias = join(runDir, 'copies-link');
      symlinkSync('retained-copies', alias, 'dir');
      const retained = join(alias, 'retained-work');
      let replaced = '';
      let acquiredId: { dev: bigint; ino: bigint } | undefined;
      const refusal = await refusalOf(() =>
        takeSnapshot({
          to,
          source: databaseUrl,
          blobs: join(runDir, 'source-blobs'),
          watchSeconds: 1,
          print: () => {},
          observe: (phase, staging) => {
            if (phase !== 'writing-manifest') return;
            const { dev, ino } = lstatSync(staging, { bigint: true });
            acquiredId = { dev, ino };
            renameSync(staging, retained);
            writeFileSync(staging, 'reserved', { flag: 'wx' });
            replaced = staging;
          },
        })
      );
      const canonical = realpathSync(retained);
      const note = `Copy retained at ${canonical} (acquired as ${replaced}).`;
      expect(refusal?.message).toContain(note);
      const locations = retainedLocations(refusal?.message ?? '');
      expect(locations, 'exactly one retained-location note').toHaveLength(1);
      expect(locations[0], 'the note names the canonical filesystem path').toBe(canonical);
      const { dev, ino } = lstatSync(canonical, { bigint: true });
      expect({ dev, ino }).toEqual(acquiredId);
      expect(readFileSync(replaced, 'utf8')).toBe('reserved');
      expect(existsSync(to)).toBe(false);
      expect(readSnapshotManifest(retained).tables.find((t) => t.name === 'documents')?.rows).toBe(
        DOCUMENTS
      );
      expect(strayPostmasters()).toEqual([]);
    },
    TEST_TIMEOUT_MS
  );

  it(
    'says the current location is unknown when the working directory is gone',
    async () => {
      // The kernel's answer is only used while it still names the held
      // directory. Here the staging directory is removed and a same-name
      // replacement is put in its place before the first ownership check: the
      // refusal must say the location is unknown and must never present the
      // stale name, or the replacement, as where the copy was retained.
      const destination = join(runDir, 'vanished-work');
      const printed = recorder();
      let acquired = '';
      const refusal = await refusalOf(() =>
        takeSnapshot({
          to: destination,
          source: databaseUrl,
          blobs: join(runDir, 'source-blobs'),
          watchSeconds: WATCH_SECONDS,
          print: printed.print,
          observe: (milestone, staging) => {
            if (milestone !== 'acquired') return;
            acquired = staging;
            rmSync(staging, { recursive: true, force: true });
            mkdirSync(staging, { mode: 0o700 });
            writeFileSync(join(staging, 'note.txt'), 'not this run’s\n', 'utf8');
          },
        })
      );

      expect(acquired, 'the run reported the staging directory it acquired').not.toBe('');
      expect(refusal, 'a lost staging directory refuses the copy').not.toBeNull();
      expect(refusal?.exitCode, 'a refusal is the group’s exit code 2').toBe(2);
      expect(refusal?.message, 'the refusal says the current location is unknown').toContain(
        'current location unknown'
      );
      expect(
        refusal?.message,
        'a stale or replacement path is never presented as the retained copy'
      ).not.toContain('Copy retained at');
      expect(
        refusal?.message.match(/current location unknown/gu) ?? [],
        'exactly one unknown-location note'
      ).toHaveLength(1);
      expect(refusal?.message, 'the acquisition name is still recorded').toContain(
        `(acquired as ${acquired})`
      );

      expect(treeDigest(acquired), 'the replacement keeps exactly its own bytes').toEqual({
        'note.txt': sha256Of(Buffer.from('not this run’s\n', 'utf8')),
      });
      expect(existsSync(destination), 'the destination was never created').toBe(false);
      expect(strayPostmasters(), 'no cluster was started').toEqual([]);
    },
    TEST_TIMEOUT_MS
  );

  it(
    'refuses an empty directory inserted at the destination at publication',
    async () => {
      // The publication race plain `rename(2)` loses: an EMPTY directory placed at
      // the destination after the copy began. `rename` would silently replace it,
      // destroying a path this run did not create; the kernel's no-replace rename
      // answers EEXIST and both directories survive.
      const destination = join(runDir, 'empty-winner');
      const printed = recorder();
      let staging = '';

      const refusal = await refusalOf(() =>
        takeSnapshot({
          to: destination,
          source: databaseUrl,
          blobs: join(runDir, 'source-blobs'),
          watchSeconds: WATCH_SECONDS,
          print: printed.print,
          observe: async (milestone, path) => {
            if (milestone !== 'about-to-publish') return;
            staging = path;
            mkdirSync(destination);
          },
        })
      );

      expect(staging, 'the run reached publication with its staging copy').not.toBe('');
      expect(refusal, 'an empty winner refuses the publication').not.toBeNull();
      expect(refusal?.exitCode, 'a refusal is the group’s exit code 2').toBe(2);
      expect(refusal?.message, 'the refusal names the destination').toContain(destination);
      expect(refusal?.message, 'the refusal names the copy it kept').toContain(staging);

      expect(lstatSync(destination).isDirectory(), 'the empty winner is still a directory').toBe(
        true
      );
      expect(readdirSync(destination), 'the empty winner received nothing').toEqual([]);
      expect(
        existsSync(join(staging, 'manifest.json')),
        'the finished copy stays in its staging directory'
      ).toBe(true);
      expect(strayPostmasters(), 'no cluster outlived the run').toEqual([]);
    },
    TEST_TIMEOUT_MS
  );

  it(
    'retains the copy and names it when the private postmaster cannot be confirmed stopped',
    async () => {
      // A vanished pidfile makes the data directory inconsistent. The builder
      // must still stop its captured child and leave the directory for inspection.
      const destination = join(runDir, 'stop-unconfirmed');
      const printed = recorder();
      let staging = '';
      let orphanPid: number | null = null;

      const settled = refusalFrom(
        takeSnapshot({
          to: destination,
          source: databaseUrl,
          blobs: join(runDir, 'source-blobs'),
          watchSeconds: WATCH_SECONDS,
          print: printed.print,
          observe: async (milestone, path) => {
            if (milestone !== 'copy-complete') return;
            staging = path;
            const pidFile = join(path, 'pg', 'postmaster.pid');
            orphanPid = Number(readFileSync(pidFile, 'utf8').split('\n')[0]);
            rmSync(pidFile);
          },
        })
      );

      try {
        const refusal = await settled;
        expect(staging, 'the run reached the stop boundary with its staging copy').not.toBe('');
        expect(refusal, 'an unconfirmed stop refuses the copy').not.toBeNull();
        expect(refusal?.exitCode, 'checked and not done is exit 1').toBe(1);
        expect(refusal?.message, 'the refusal says what could not be confirmed').toContain(
          'could not be confirmed stopped'
        );
        expect(refusal?.message, 'the refusal names the retained copy').toContain(staging);

        expect(existsSync(destination), 'nothing was published').toBe(false);
        expect(
          existsSync(join(staging, 'manifest.json')),
          'the finished copy is retained where the refusal says'
        ).toBe(true);
        expect(
          existsSync(join(staging, 'pg', 'PG_VERSION')),
          'its data directory was not deleted'
        ).toBe(true);
      } finally {
        // The builder must stop its own child, without using the missing pidfile.
        if (orphanPid !== null && Number.isSafeInteger(orphanPid)) {
          await waitForPidGone(orphanPid);
        }
      }
      expect(strayPostmasters(), 'the snapshot builder left no postmaster').toEqual([]);
    },
    TEST_TIMEOUT_MS
  );

  it.each(['postmaster-launched', 'copy-complete'])(
    'keeps staging if pg_isready cannot run at %s',
    async (when) => {
      const to = join(runDir, `unknown-${when}`);
      const bin = join(runDir, `pg-tools-${when}`);
      mkdirSync(bin);
      // pg_ctl can still stop a real server. Only the readiness executable is absent.
      symlinkSync(pgTool('pg_ctl'), join(bin, 'pg_ctl'));
      const before = process.env.PG_BIN;
      let kept = '';
      let launchedPid = 0;
      try {
        const refused = await refusalOf(() =>
          takeSnapshot({
            to,
            source: databaseUrl,
            blobs: join(runDir, 'source-blobs'),
            watchSeconds: 1,
            print: () => {},
            observe: async (phase, staging) => {
              if (phase !== when) return;
              kept = staging;
              const pidFile = join(staging, 'pg', 'postmaster.pid');
              const deadline = Date.now() + 10_000;
              while (!existsSync(pidFile) && Date.now() < deadline) {
                await new Promise((resolve) => setTimeout(resolve, 25));
              }
              launchedPid = Number(readFileSync(pidFile, 'utf8').split('\n')[0]);
              if (!Number.isSafeInteger(launchedPid) || launchedPid <= 0) {
                throw new Error('missing the real postmaster launch identity');
              }
              process.env.PG_BIN = bin;
            },
          })
        );
        expect(kept).not.toBe('');
        expect(launchedPid).toBeGreaterThan(0);
        await waitForPidGone(launchedPid);
        expect(refused?.exitCode, 'checked and not done is exit 1').toBe(1);
        const canonical = realpathSync(kept);
        const locations = retainedLocations(refused?.message ?? '');
        expect(locations, 'exactly one retained-location note').toHaveLength(1);
        expect(locations[0], 'the note names the retained inode’s canonical path').toBe(canonical);
        expect(existsSync(join(kept, 'pg', 'PG_VERSION'))).toBe(true);
        expect(existsSync(to)).toBe(false);
        expect(strayPostmasters()).toEqual([]);
        if (when === 'postmaster-launched') {
          // A readiness failure followed by an unconfirmable stop: both reasons
          // survive, and the startup failure keeps its own exit classification.
          expect(refused?.message, 'the original readiness reason survives').toContain(
            'Private postmaster readiness is unknown'
          );
          expect(refused?.message, 'the failed stop is reported as well').toContain(
            'private postmaster stop could not be confirmed'
          );
        } else {
          // The copy completed; the stop itself is the failure.
          expect(refused?.message, 'the refusal says what could not be confirmed').toContain(
            'could not be confirmed stopped'
          );
        }
      } finally {
        if (before === undefined) delete process.env.PG_BIN;
        else process.env.PG_BIN = before;
      }
    },
    TEST_TIMEOUT_MS
  );

  it(
    'labels a refused staging mkdir as an unverified attempt and leaves the entry untouched',
    async () => {
      const to = join(runDir, 'stage-collision');
      let attempted = '';
      const refusal = await refusalOf(() =>
        takeSnapshot({
          to,
          source: databaseUrl,
          blobs: join(runDir, 'source-blobs'),
          watchSeconds: WATCH_SECONDS,
          print: recorder().print,
          observe: (phase, path) => {
            if (phase !== 'before-stage-mkdir') return;
            attempted = path;
            mkdirSync(path, { mode: 0o700 });
            writeFileSync(join(path, 'note'), 'already here', { flag: 'wx' });
          },
        })
      );
      expect(attempted).not.toBe('');
      expect(refusal?.exitCode).toBe(2);
      expect(refusal?.message).toContain('EEXIST');
      expect(refusal?.message).toContain(`Attempted path ${attempted} is unverified;`);
      expect(refusal?.message).not.toContain('Copy retained');
      expect(treeDigest(attempted)).toEqual({ note: sha256Of(Buffer.from('already here')) });
      expect(existsSync(to)).toBe(false);
    },
    TEST_TIMEOUT_MS
  );

  it.each(['dump', 'catalog', 'blob'])(
    'interrupts a blocked %s read, confirms shutdown and reports the retained copy',
    async (phase) => {
      const parent = mkdtempSync(join(runDir, 'interrupt-'));
      const to = join(parent, 'destination');
      const blobs = phase === 'blob' ? join(parent, 'blobs') : join(runDir, 'source-blobs');
      const fifo = join(blobs, blobPath);
      if (phase === 'blob') {
        mkdirSync(dirname(fifo), { recursive: true });
        await execFileAsync('mkfifo', [fifo]);
      }
      // A separate process receives the real signal, never Vitest or the source
      // cluster. Wait for a genuine lock wait or a reader of the fixture FIFO.
      const driver = `
        import postgres from 'postgres';
        import { takeSnapshot } from './packages/platform/src/migrate/snapshot.ts';
        const source = process.env.FIXTURE_SOURCE;
        const locker = postgres(source, { max: 1 });
        let connection;
        try {
          await takeSnapshot({
            source, to: process.env.FIXTURE_DEST, blobs: process.env.FIXTURE_BLOBS, watchSeconds: 1,
            observe: async phase => {
              if (phase !== 'postmaster-launched' || process.env.FIXTURE_PHASE === 'blob') return;
              connection = await locker.reserve();
              await connection.unsafe('BEGIN');
              await connection.unsafe("SET LOCAL idle_in_transaction_session_timeout = '45s'");
              await connection.unsafe(process.env.FIXTURE_PHASE === 'dump'
                ? 'LOCK TABLE documents IN ACCESS EXCLUSIVE MODE'
                : 'LOCK TABLE pg_catalog.pg_extension IN ACCESS EXCLUSIVE MODE');
            }
          });
        } catch (error) {
          process.stderr.write(error.message + '\\n');
          process.exitCode = error.exitCode ?? 1;
        } finally {
          if (connection) {
            await connection.unsafe('ROLLBACK').catch(() => {});
            connection.release();
          }
          await locker.end({ timeout: 0 });
        }`;
      const running = execFileAsync(
        phase === 'blob' ? 'bun' : process.execPath,
        phase === 'blob'
          ? ['--eval', driver]
          : ['--experimental-transform-types', '--input-type=module', '-e', driver],
        {
          cwd: REPO_ROOT,
          env: {
            ...process.env,
            FIXTURE_SOURCE: databaseUrl,
            FIXTURE_DEST: to,
            FIXTURE_PHASE: phase,
            FIXTURE_BLOBS: blobs,
          },
          timeout: 90_000,
        }
      );
      const settled = running.then(
        (result) => ({ ...result, code: 0, signal: null }),
        (error: { stdout: string; stderr: string; code: number; signal: string | null }) => error
      );
      const monitor = postgres(databaseUrl, { max: 1 });
      let writer: number | undefined;
      try {
        const deadline = Date.now() + 30_000;
        let waiting = false;
        while (Date.now() < deadline && running.child.exitCode === null) {
          if (phase === 'blob') {
            try {
              // A nonblocking writer opens only after the real reader opens.
              // Keep the writer open and supply no bytes until the run exits.
              writer = openSync(fifo, constants.O_WRONLY | constants.O_NONBLOCK);
              waiting = true;
            } catch (error) {
              if ((error as NodeJS.ErrnoException).code !== 'ENXIO') throw error;
            }
          } else {
            const [row] = await monitor`select exists(select 1 from pg_stat_activity
            where datname = current_database() and wait_event_type = 'Lock'
              and pid <> pg_backend_pid() and case when ${phase} = 'dump'
                then application_name = 'pg_dump'
                else query ilike '%from pg_extension%' end) as waiting`;
            waiting = row?.waiting === true;
          }
          if (waiting) break;
          await new Promise((resolve) => setTimeout(resolve, 50));
        }
        expect(waiting, `the ${phase} reader is blocked in the private fixture`).toBe(true);
        const space = join(parent, '.holocron-snapshot-work');
        const leaves = readdirSync(space).filter((name) => name.startsWith('.snap-'));
        expect(leaves).toHaveLength(1);
        const stage = realpathSync(join(space, String(leaves[0])));
        const pg = join(stage, 'pg');
        const pidfile = readFileSync(join(pg, 'postmaster.pid'), 'utf8').split('\n');
        const pid = Number(pidfile[0]);
        const port = Number(pidfile[3]);
        expect(pid).toBeGreaterThan(0);
        expect(port).toBeGreaterThan(0);
        const sentinel = join(pg, 'operator-note');
        writeFileSync(sentinel, 'keep this', { flag: 'wx' });
        const sent = Date.now();
        expect(running.child.kill('SIGTERM')).toBe(true);
        // Release the FIFO for teardown even if an implementation regresses to
        // a synchronous read that cannot receive SIGTERM.
        const release = setTimeout(() => {
          if (writer !== undefined) closeSync(writer);
          writer = undefined;
        }, 18_000);
        const result = await settled.finally(() => clearTimeout(release));
        expect(Date.now() - sent, 'interrupted without waiting for lock expiry').toBeLessThan(
          15_000
        );
        expect(result.stderr).toContain('SIGTERM');
        expect(result.stderr).toMatch(/private postmaster stopped/i);
        expect(result.signal).toBeNull();
        expect(result.code).toBe(143);
        expect(retainedLocations(result.stdout + result.stderr)).toEqual([stage]);
        expect(result.stdout).not.toContain('snapshot ready');
        expect(readFileSync(sentinel, 'utf8')).toBe('keep this');
        expect(existsSync(join(stage, 'manifest.json'))).toBe(false);
        expect(existsSync(to)).toBe(false);
        await waitForPidGone(pid);
        expect(await portRefuses(port)).toBe(true);
        const control = await execFileAsync(pgTool('pg_controldata'), [pg], {
          env: { ...process.env, LC_ALL: 'C' },
        });
        expect(control.stdout).toMatch(/^Database cluster state:\s+shut down$/m);
        const [count] = await monitor`select count(*)::int as n from documents`;
        expect(count?.n).toBe(DOCUMENTS);
      } finally {
        if (writer !== undefined) closeSync(writer);
        if (running.child.exitCode === null && running.child.signalCode === null) {
          running.child.kill('SIGTERM');
        }
        await settled;
        await monitor.end();
      }
    },
    TEST_TIMEOUT_MS
  );

  it(
    'keeps a missing-blob refusal and an unconfirmed-stop warning across a later SIGTERM',
    async () => {
      const parent = mkdtempSync(join(runDir, 'late-interrupt-'));
      const to = join(parent, 'destination');
      const driver = `
        import { once } from 'node:events';
        import { takeSnapshot } from './packages/platform/src/migrate/snapshot.ts';
        try {
          await takeSnapshot({
            source: process.env.FIXTURE_SOURCE, to: process.env.FIXTURE_DEST,
            blobs: process.env.FIXTURE_MISSING, watchSeconds: 1,
            observe: async phase => {
              if (phase !== 'stopping-after-failure') return;
              // Only this process loses its readiness executable. The real
              // postmaster still has to exit, but its stop cannot be certified.
              process.env.PG_BIN = process.env.FIXTURE_EMPTY_BIN;
              const delivered = once(process, 'SIGTERM');
              process.kill(process.pid, 'SIGTERM');
              await delivered;
            }
          });
        } catch (error) {
          process.stderr.write(error.message + '\\n');
          process.exitCode = error.exitCode ?? 1;
        }`;
      const emptyBin = join(parent, 'empty-bin');
      mkdirSync(emptyBin);
      const missing = join(parent, 'no-such-blobs');
      const result = await execFileAsync(
        process.execPath,
        ['--experimental-transform-types', '--input-type=module', '-e', driver],
        {
          cwd: REPO_ROOT,
          env: {
            ...process.env,
            FIXTURE_SOURCE: databaseUrl,
            FIXTURE_DEST: to,
            FIXTURE_MISSING: missing,
            FIXTURE_EMPTY_BIN: emptyBin,
          },
          timeout: 60_000,
        }
      ).then(
        (ok) => ({ ...ok, code: 0 }),
        (err: { code: number; stdout: string; stderr: string }) => err
      );
      expect(result.code).toBe(2);
      expect(result.stderr).toContain(`--blobs ${missing} does not exist`);
      expect(result.stderr).toMatch(/also arrived during shutdown/i);
      expect(result.stderr).toContain('SIGTERM');
      expect(result.stderr).toContain(
        'additionally, private postmaster stop could not be confirmed'
      );
      const workspace = join(parent, '.holocron-snapshot-work');
      const [leaf] = readdirSync(workspace).filter((name) => name.startsWith('.snap-'));
      const stage = realpathSync(join(workspace, String(leaf)));
      expect(retainedLocations(result.stdout + result.stderr)).toEqual([stage]);
      expect(existsSync(to)).toBe(false);
      expect(strayPostmasters()).toEqual([]);
    },
    TEST_TIMEOUT_MS
  );

  it(
    'copies into a fresh directory, restores it, and reports the previous snapshot date',
    async () => {
      const fresh = join(runDir, 'fresh');
      const competing = join(runDir, 'second-writer');
      const printed = recorder();
      let checkedLock = false;
      const report = await takeSnapshot({
        to: fresh,
        source: databaseUrl,
        blobs: join(runDir, 'source-blobs'),
        watchSeconds: WATCH_SECONDS,
        print: printed.print,
        observe: async (phase) => {
          if (phase !== 'acquired') return;
          const refusal = await refusalOf(() =>
            takeSnapshot({
              to: competing,
              source: databaseUrl,
              blobs: join(runDir, 'source-blobs'),
              watchSeconds: 1,
              print: () => {},
            })
          );
          expect(refusal?.exitCode).toBe(2);
          expect(refusal?.message).toContain('could not lock');
          expect(existsSync(competing)).toBe(false);
          checkedLock = true;
        },
      });

      expect(checkedLock).toBe(true);
      expect(printed.lines, 'the copied document count is printed').toContain(
        `documents ${String(DOCUMENTS)}`
      );
      expect(printed.lines, 'the ready line names the directory and the dataset').toContain(
        `snapshot ready: ${fresh} (dataset fixture)`
      );
      expect(report.dataset).toBe('fixture');

      // ── the manifest is a valid one, and records the source counts.
      const manifest: SnapshotManifest = readSnapshotManifest(fresh);
      expect(manifest.dataset).toBe('fixture');
      expect(readFileSync(join(fresh, 'blobs', blobPath))).toEqual(BLOB);
      expect(report.fileObjects.hashed).toBe(1);
      const declared = manifest.tables.find((table) => table.name === 'documents');
      expect(declared?.rows, 'the manifest records the copied document count').toBe(DOCUMENTS);
      expect(manifest.watermark.length).toBeGreaterThan(0);

      // ── the restore path: open the copy itself and count what it holds.
      const restored = await openSource(fresh);
      try {
        for (const table of CONTENT_TABLES) {
          const rows = await restored.query<{ n: string }>(
            `select count(*)::bigint as n from "${table}"`
          );
          const counted = Number(rows[0]?.n ?? -1);
          expect(counted, `the restored ${table} count equals the source's`).toBe(
            sourceCounts[table]
          );
        }
        const documents = await restored.query<{ n: string }>(
          'select count(*)::bigint as n from documents'
        );
        expect(Number(documents[0]?.n), 'the restored world is the seeded positive count').toBe(
          DOCUMENTS
        );
        expect(
          sourceCounts.documents,
          'the source count is positive, not a zero-shaped proof'
        ).toBe(DOCUMENTS);
        const manifestSha = sha256Hex(readFileSync(join(fresh, 'manifest.json')));

        // ── a repeat names the snapshot already there and changes nothing.
        const again = await refusalOf(() =>
          takeSnapshot({
            to: fresh,
            source: databaseUrl,
            blobs: join(runDir, 'source-blobs'),
            watchSeconds: WATCH_SECONDS,
            print: recorder().print,
          })
        );
        expect(again, 'a used directory is refused').not.toBeNull();
        expect(again?.exitCode).toBe(2);
        expect(again?.message, 'the refusal names the previous snapshot date').toMatch(
          /already holds a snapshot taken at \d{4}-\d{2}-\d{2}T/
        );
        expect(
          sha256Hex(readFileSync(join(fresh, 'manifest.json'))),
          'the first manifest is unchanged'
        ).toBe(manifestSha);
      } finally {
        await restored.close();
      }
    },
    TEST_TIMEOUT_MS
  );

  it(
    'keeps a partial copy, and an unrelated nested file, when a real failure lands after acquisition',
    async () => {
      // The blob root is named but absent: `checkBlobs` refuses inside the copy,
      // after this run acquired its staging directory and started the private
      // cluster there. While that cluster runs, an unrelated file lands inside
      // its data directory with an exclusive create — exactly the entry a
      // recursive cleanup would delete as if this run had put it there. The run
      // must keep everything and say where it is.
      const partial = join(runDir, 'partial');
      // This case owns its occupied control, so it never borrows another case's.
      const control = join(runDir, 'partial-control');
      mkdirSync(join(control, 'pg', 'base'), { recursive: true });
      writeFileSync(join(control, 'note.txt'), 'mine — do not delete\n', 'utf8');
      writeFileSync(join(control, 'pg', 'base', '16384'), Buffer.from([5, 4, 3]));
      const controlBefore = treeDigest(control);

      let acquired = '';
      let acquiredId: { dev: bigint; ino: bigint } | undefined;
      let childPid = 0;
      let childPort = 0;

      const printed = recorder();
      const refusal = await refusalOf(() =>
        takeSnapshot({
          to: partial,
          source: databaseUrl,
          blobs: join(runDir, 'no-such-blobs'),
          watchSeconds: WATCH_SECONDS,
          print: printed.print,
          observe: async (milestone, staging) => {
            if (milestone !== 'postmaster-launched') return;
            acquired = staging;
            const { dev, ino } = lstatSync(staging, { bigint: true });
            acquiredId = { dev, ino };
            // The child this run launched: the pidfile is only how this observer
            // finds its PID and port, never how the run finds its own child.
            const pidFile = join(staging, 'pg', 'postmaster.pid');
            const deadline = Date.now() + 10_000;
            while (!existsSync(pidFile) && Date.now() < deadline) {
              await new Promise((resolve) => setTimeout(resolve, 25));
            }
            const lines = readFileSync(pidFile, 'utf8').split('\n');
            childPid = Number(lines[0]);
            childPort = Number(lines[3]);
            writeFileSync(join(staging, 'pg', 'operator-notes.txt'), nestedNote, { flag: 'wx' });
          },
        })
      );

      expect(acquired, 'the run reported the staging directory it acquired').not.toBe('');
      expect(childPid, 'the observer recorded the real private child').toBeGreaterThan(0);
      expect(childPort, 'the observer recorded the real loopback port').toBeGreaterThan(0);

      // ── the real missing blob root is the failure, and it keeps its exit code.
      expect(existsSync(partial), 'the destination was never created').toBe(false);
      expect(refusal, 'the missing blob root refuses the copy').not.toBeNull();
      expect(refusal?.exitCode, 'the refusal keeps its own exit code').toBe(2);
      expect(refusal?.message, 'the refusal keeps the missing-root cause').toContain(
        join(runDir, 'no-such-blobs')
      );

      // ── the copy is still there, and so is the unrelated file inside it. The
      // sentinel is asserted FIRST: a cleanup that emptied the staging tree after
      // launch loses it even if some directory were left behind.
      const sentinelDigest = verifyNestedNote(acquired);
      expect(existsSync(acquired), 'the acquired staging directory is still there').toBe(true);
      expect(
        filesUnder(join(acquired, 'pg')),
        'nothing under the copy was traversed or removed'
      ).toContain('operator-notes.txt');

      // ── named by its own current path, in the same inode. The note is
      // counted by its own prefix, and its location is compared separately, so a
      // canonical TMPDIR (where the acquisition name equals the path) still
      // proves exactly one note.
      const canonical = realpathSync(acquired);
      const locations = retainedLocations(refusal?.message ?? '');
      expect(locations, 'exactly one retained-location note').toHaveLength(1);
      expect(locations[0], 'the note names the retained inode’s canonical path').toBe(canonical);
      expect(refusal?.message, 'the acquisition name is recorded beside it').toContain(
        `(acquired as ${acquired})`
      );
      const retainedId = lstatSync(canonical, { bigint: true });
      expect(
        { dev: retainedId.dev, ino: retainedId.ino },
        'the same staging inode is still there'
      ).toEqual(acquiredId);

      // ── a partial copy, not a snapshot: no manifest, no ready line.
      expect(existsSync(join(acquired, 'manifest.json')), 'no completed manifest').toBe(false);
      expect(
        printed.lines.some((line) => line.includes('snapshot ready')),
        'a refusal never prints the ready line'
      ).toBe(false);

      // ── the child this run launched is gone, and its port refuses connections.
      await waitForPidGone(childPid);
      const refusedConnection = await portRefuses(childPort);
      expect(refusedConnection, 'the private port refuses connections').toBe(true);

      // ── nothing else moved: not the control, not the source.
      expect(treeDigest(control), 'the occupied control is byte-identical').toEqual(controlBefore);
      const source = await openSource(databaseUrl);
      let sourceDocuments = -1;
      try {
        const rows = await source.query<{ n: string }>(
          'select count(*)::bigint as n from documents'
        );
        sourceDocuments = Number(rows[0]?.n ?? -1);
        expect(sourceDocuments, 'the source cluster this run did not start still answers').toBe(
          DOCUMENTS
        );
      } finally {
        await source.close();
      }
      expect(strayPostmasters(), 'no cluster outlived the run that started it').toEqual([]);

      // The scoped retention observations, in one line for the reviewer's packet:
      // paths and digests only, never a credential, token or document body.
      const observation = {
        canonical_path: canonical,
        sentinel_sha256: sentinelDigest,
        child_pid: childPid,
        child_exited: true,
        port_refused: refusedConnection,
        source_documents: sourceDocuments,
      };
      writeSync(1, `FIX_RH_01_RETENTION_OBSERVATION ${JSON.stringify(observation)}\n`);
    },
    TEST_TIMEOUT_MS
  );
});

it(
  'detects loss of the nested sentinel if a failed copy is deleted after launch',
  async () => {
    const parent = mkdtempSync(join(runDir, 'deletion-control-'));
    let stage = '';
    const refusal = await refusalOf(() =>
      takeSnapshot({
        source: databaseUrl,
        to: join(parent, 'destination'),
        blobs: join(parent, 'absent'),
        watchSeconds: WATCH_SECONDS,
        print: recorder().print,
        observe: (phase, path) => {
          if (phase !== 'postmaster-launched') return;
          stage = path;
          writeFileSync(join(stage, 'pg', 'operator-notes.txt'), nestedNote, { flag: 'wx' });
        },
      })
    );
    expect(refusal?.exitCode).toBe(2);
    expect(refusal?.message).toContain(join(parent, 'absent'));
    expect(dirname(dirname(stage))).toBe(parent);
    // Reproduce only the old deletion, on this control's stopped, private fixture.
    // The positive oracle first sees the sentinel, then rejects its actual loss.
    expect(verifyNestedNote(stage)).toBe(sha256Of(nestedNote));
    expect(existsSync(join(stage, 'pg', 'postmaster.pid'))).toBe(false);
    rmSync(stage, { recursive: true });
    expect(() => verifyNestedNote(stage)).toThrow(
      /the unrelated nested file survives after launch/
    );
  },
  TEST_TIMEOUT_MS
);

describe('FIX-RH-01 AC-1 — a real local D1 accepts only the selected bundle', () => {
  it(
    'refuses a conflicting bundle before its first write and reports an identical replay complete',
    async () => {
      expect(homedir()).toBe(isolatedHome);
      for (const name of loginRoots) expect(process.env[name]).toBe(isolatedHome);
      expect(storedWranglerToken() === null).toBe(true);
      const d1 = await openLocalD1();
      const caseDir = join(runDir, 'local-d1');
      try {
        // The lane's boundary, proven before anything relies on it: even a
        // reverted stage that ignores the injected local client cannot send a
        // hosted request from here.
        await expect(fetch('https://api.cloudflare.com/client/v4/')).rejects.toThrow(
          /outbound HTTP to api\.cloudflare\.com is refused/u
        );

        // The transport's own premise, checked before anything relies on it: one
        // batch is one transaction, so a failing second statement leaves the
        // first one's row unwritten.
        let failedBatch: unknown;
        try {
          await d1.api.batch('local-database', [
            {
              sql: "INSERT INTO documents (id, status, created_at) VALUES (?, 'ready', ?)",
              params: ['probe-atomic-batch', '2026-11-02T00:00:00.000Z'],
            },
            { sql: "INSERT INTO no_such_table (id) VALUES ('boom')" },
          ]);
        } catch (error) {
          failedBatch = error;
        }
        expect(failedBatch, 'a failing statement fails its batch').toBeInstanceOf(Error);
        expect(await d1.count('documents'), 'the batch rolled back as one transaction').toBe(0);

        const bundleA = localBundle(join(caseDir, 'a', 'bundle'), localCorpus());
        const bundleB = localBundle(
          join(caseDir, 'b', 'bundle'),
          localCorpus({ changedBody: LOCAL_CHANGED_BODY })
        );
        // The two bundles are indistinguishable by key and by count.
        for (const table of D1_TABLES) {
          expect(bundleB.count(table), `${table}: same row count`).toBe(bundleA.count(table));
        }
        expect(bundleB.rows('documents').map((row) => row.id)).toEqual(
          bundleA.rows('documents').map((row) => row.id)
        );

        const snapshotDir = join(caseDir, 'snapshot');
        mkdirSync(snapshotDir, { recursive: true });
        // Exercise the real default-client path used by older stages that did
        // not accept an adapter. It must stop at credential lookup, not HTTP.
        await expect(
          d1ImportStage({ target: d1.target }).verify({
            snapshotDir,
            env: 'local',
            bundle: bundleA,
          })
        ).rejects.toMatchObject({ code: 'CF_API_AUTH' });
        const stage = d1ImportStage({ target: d1.target, api: d1.api });

        // 1. The bundle loads through the migration runner, into the local D1.
        const firstPrint = recorder();
        const first = await runStages({
          snapshotDir,
          env: 'local',
          bundle: bundleA,
          stages: [stage],
          print: firstPrint.print,
        });
        expect(first.ran, 'the runner ran the import').toEqual(['d1-import']);
        expect(
          firstPrint.lines.some(
            (line) =>
              line.startsWith('d1-import: ') && line.includes(`${LOCAL_DOCUMENTS} documents`)
          ),
          'the import line reports the loaded documents'
        ).toBe(true);
        expect(await d1.count('documents')).toBe(LOCAL_DOCUMENTS);
        expect(await d1.count('sources')).toBe(LOCAL_DOCUMENTS);
        expect(await d1.count('passages')).toBe(LOCAL_DOCUMENTS);
        expect(await d1.count('file_objects')).toBe(1);
        expect(await d1.count('document_assets')).toBe(1);

        // 2. The identical replay is already complete, as the runner reports it.
        const replayPrint = recorder();
        const replay = await runStages({
          snapshotDir,
          env: 'local',
          bundle: bundleA,
          stages: [stage],
          print: replayPrint.print,
        });
        expect(replay.ran, 'a complete archive runs nothing').toEqual([]);
        expect(replay.alreadyComplete, 'the runner reports the load complete').toEqual([
          'd1-import',
        ]);
        expect(replayPrint.lines, 'the exact skip line is printed').toContain(
          `d1-import: ${ALREADY_COMPLETE_LINE}`
        );

        // 3. The other bundle has the same keys and counts and a changed body: it
        //    is refused before its first write.
        const verified = await verifyImported(bundleB, d1.target, { api: d1.api });
        expect(verified.ok, 'the changed bundle is not verified').toBe(false);
        const documents = verified.tables.find((entry) => entry.table === 'documents');
        expect(documents?.diverged, 'exactly one document row diverges').toBe(1);
        expect(documents?.example, 'the divergence is named by its id').toContain(documentId(1));

        const before = await d1.digest();
        let refusal: unknown;
        try {
          await importBundle(bundleB, d1.target, { api: d1.api });
        } catch (error) {
          refusal = error;
        }
        expect(refusal, 'the conflicting bundle is refused').toMatchObject({
          code: 'IMPORT_DESTINATION_DIVERGED',
        });
        const failure = refusal as Error;
        expect(failure.message, 'the refusal names the table').toContain('documents');
        expect(failure.message, 'the refusal names the row').toContain(documentId(1));
        expect(failure.message, 'the refusal names a repair').toContain('holo migrate reset --env');
        expect(failure.message, 'the refusal never repeats a body').not.toContain(
          LOCAL_CHANGED_BODY
        );
        expect(await d1.digest(), 'the refusal wrote nothing').toBe(before);

        // 4. A mixed archive this lane seeded itself — two documents and their
        //    evidence, no file object, no attachment — rather than the
        //    importer's own rows with some deleted afterwards. It resumes only
        //    the gap, then reports already complete.
        const mixed = await openLocalD1();
        try {
          const rows = localCorpus();
          const seededIds = new Set([documentId(0), documentId(2)]);
          await seedLocalRows(
            mixed,
            'documents',
            (rows.documents as Record<string, unknown>[]).filter((row) =>
              seededIds.has(String(row.id))
            )
          );
          await seedLocalRows(
            mixed,
            'sources',
            (rows.sources as Record<string, unknown>[]).filter((row) =>
              seededIds.has(String(row.document_id))
            )
          );
          await seedLocalRows(
            mixed,
            'passages',
            (rows.passages as Record<string, unknown>[]).filter((row) =>
              seededIds.has(String(row.document_id))
            )
          );
          expect(await mixed.count('documents'), 'two documents were seeded').toBe(2);
          expect(await mixed.count('file_objects'), 'no file object was seeded').toBe(0);
          expect(await mixed.count('document_assets'), 'no attachment was seeded').toBe(0);

          const partial = await verifyImported(bundleA, mixed.target, { api: mixed.api });
          expect(partial.ok, 'the partial archive is not complete').toBe(false);
          expect(partial.tables.find((entry) => entry.table === 'documents')?.missing).toBe(2);
          expect(partial.tables.find((entry) => entry.table === 'sources')?.missing).toBe(2);
          expect(partial.tables.find((entry) => entry.table === 'passages')?.missing).toBe(2);
          expect(partial.tables.find((entry) => entry.table === 'file_objects')?.missing).toBe(1);
          expect(partial.tables.find((entry) => entry.table === 'document_assets')?.missing).toBe(
            1
          );

          const mixedStage = d1ImportStage({ target: mixed.target, api: mixed.api });
          const mixedSnapshot = join(caseDir, 'seeded-snapshot');
          const resumedPrint = recorder();
          const resumed = await runStages({
            snapshotDir: mixedSnapshot,
            env: 'local',
            bundle: bundleA,
            stages: [mixedStage],
            print: resumedPrint.print,
          });
          expect(resumed.ran, 'the runner fills the seeded gap').toEqual(['d1-import']);
          expect(await mixed.count('documents')).toBe(LOCAL_DOCUMENTS);
          expect(await mixed.count('sources')).toBe(LOCAL_DOCUMENTS);
          expect(await mixed.count('passages')).toBe(LOCAL_DOCUMENTS);
          expect(await mixed.count('file_objects')).toBe(1);
          expect(await mixed.count('document_assets')).toBe(1);
          expect((await verifyImported(bundleA, mixed.target, { api: mixed.api })).ok).toBe(true);

          const seededCompletePrint = recorder();
          const seededComplete = await runStages({
            snapshotDir: mixedSnapshot,
            env: 'local',
            bundle: bundleA,
            stages: [mixedStage],
            print: seededCompletePrint.print,
          });
          expect(seededComplete.ran, 'the seeded archive is now complete').toEqual([]);
          expect(seededCompletePrint.lines).toContain(`d1-import: ${ALREADY_COMPLETE_LINE}`);

          // 5. A conflict this lane writes directly, in a later table, is
          //    refused with no database change at all.
          await mixed.execute('UPDATE passages SET text = ? WHERE id = ?', [
            'a different passage body under the same key',
            passageId(1),
          ]);
          const beforeConflict = await mixed.digest();
          let conflict: unknown;
          try {
            await importBundle(bundleA, mixed.target, { api: mixed.api });
          } catch (error) {
            conflict = error;
          }
          expect(conflict, 'the changed passage is refused').toMatchObject({
            code: 'IMPORT_DESTINATION_DIVERGED',
          });
          const conflictFailure = conflict as Error;
          expect(conflictFailure.message, 'the refusal names the later table').toContain(
            'passages'
          );
          expect(conflictFailure.message, 'the refusal names the row').toContain(passageId(1));
          expect(await mixed.digest(), 'the refusal wrote nothing').toBe(beforeConflict);
        } finally {
          mixed.dispose();
        }
      } finally {
        d1.dispose();
      }
    },
    TEST_TIMEOUT_MS
  );
});
