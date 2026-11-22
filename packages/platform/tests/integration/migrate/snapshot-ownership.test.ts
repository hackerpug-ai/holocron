/**
 * FIX-RH-01 AC-2 — a snapshot takes an unused destination, or it takes nothing.
 *
 * `takeSnapshot` used to `mkdir -p` the directory it was given and remove it on
 * every failure path. Pointed at a directory the operator already used — a
 * `note.txt` and some unrelated `pg/` bytes are enough — it refused, then deleted
 * the directory it had refused to write into. The guard this file pins is the
 * other way round: the destination is taken EXCLUSIVELY (one non-recursive
 * `mkdir`, so `EEXIST` means occupied), and only the directory this invocation
 * created is ever removed.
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
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import postgres from 'postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sha256Hex } from '../../../src/blob/utils.ts';
import { type BundleTableRows, openBundle, writeBundle } from '../../../src/migrate/bundle.ts';
import type { D1Row, D1Statement } from '../../../src/migrate/load/cf-api.ts';
import {
  d1ImportStage,
  type ImportApi,
  type ImportTarget,
  importBundle,
  verifyImported,
} from '../../../src/migrate/load/d1-import.ts';
import { type LocalCluster, startCluster } from '../../../src/migrate/local-cluster.ts';
import { SNAPSHOT_STAGING_MARKER, takeSnapshot } from '../../../src/migrate/snapshot.ts';
import {
  readSnapshotManifest,
  type SnapshotManifest,
} from '../../../src/migrate/snapshot-layout.ts';
import { openSource } from '../../../src/migrate/source.ts';
import { ALREADY_COMPLETE_LINE, runStages } from '../../../src/migrate/stages.ts';
import { requirePlatformIt } from '../helpers/require-platform-it.ts';

requirePlatformIt('FIX-RH-01 MOVE-SNAPSHOT-OWNERSHIP');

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

/**
 * Waits until the copy has created its uniquely-named staging sibling.
 *
 * The destination path is deliberately never created before the copy finishes,
 * so this is the moment the run holds something it owns — and the moment a test
 * can take the destination path the way a competing process would.
 */
async function waitForStaging(directory: string): Promise<string> {
  const deadline = Date.now() + 120_000;
  while (Date.now() < deadline) {
    const found = readdirSync(directory).find((entry) => entry.startsWith(SNAPSHOT_STAGING_MARKER));
    if (found !== undefined) return join(directory, found);
    await new Promise((finish) => setTimeout(finish, 10));
  }
  throw new Error(
    `the copy did not create its staging sibling ${join(directory, SNAPSHOT_STAGING_MARKER)}*`
  );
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

// ── the run-owned local D1 ────────────────────────────────────────────────
//
// Finding 4's lane: the D1 the real migration runner writes to here is the one
// `wrangler d1 … --local` creates on a `--persist-to` directory this file owns,
// with `packages/archive/migrations/` applied by wrangler itself. No hosted D1,
// no account, nothing outside the run's directory. Reads and writes go through
// `wrangler d1 execute --local`, and a `batch` is one `--file` script wrapped in
// `BEGIN`/`COMMIT`, so a chunk commits whole or not at all exactly as D1's
// `batch` does.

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

/** One wrangler step that must succeed; its own words are the failure. */
async function wranglerStep(args: readonly string[], what: string): Promise<string> {
  const result = await runCommand(WRANGLER_BIN, args, ARCHIVE_DIR);
  if (result.code !== 0) {
    const detail = `${result.stdout}\n${result.stderr}`
      .split('\n')
      .map((line) => line.trim())
      .filter((line) => line !== '' && !line.startsWith('🪵'))
      .slice(-8)
      .join(' | ');
    throw new Error(`local D1: ${what} failed (wrangler ${args.join(' ')}): ${detail}`);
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
  throw new Error(`local D1: wrangler printed no JSON answer for ${what}\n${stdout}`);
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
      throw new Error(`local D1: ${what} was refused: ${String(first.error ?? 'no reason')}`);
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
      const printed = recorder();
      const settled = refusalFrom(
        takeSnapshot({
          to: raced,
          source: databaseUrl,
          blobs: join(runDir, 'source-blobs'),
          watchSeconds: WATCH_SECONDS,
          print: printed.print,
        })
      );

      const staging = await waitForStaging(runDir);
      mkdirSync(join(raced, 'pg', 'base'), { recursive: true });
      writeFileSync(join(raced, 'note.txt'), 'mine — do not delete\n', 'utf8');
      writeFileSync(join(raced, 'pg', 'base', '16384'), Buffer.from([7, 7, 7, 7]));
      const replacement = treeDigest(raced);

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
    'copies into a fresh directory, restores it, and reports the previous snapshot date',
    async () => {
      const fresh = join(runDir, 'fresh');
      const printed = recorder();
      const report = await takeSnapshot({
        to: fresh,
        source: databaseUrl,
        blobs: join(runDir, 'source-blobs'),
        watchSeconds: WATCH_SECONDS,
        print: printed.print,
      });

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
    'removes only its own partial copy when a real failure lands after acquisition',
    async () => {
      // The blob root is named but absent: `checkBlobs` refuses inside the copy,
      // after this run acquired its staging directory and started the private
      // cluster there.
      const partial = join(runDir, 'partial');
      const occupied = join(runDir, 'occupied');
      const occupiedBefore = treeDigest(occupied);

      const printed = recorder();
      const refusal = await refusalOf(() =>
        takeSnapshot({
          to: partial,
          source: databaseUrl,
          blobs: join(runDir, 'no-such-blobs'),
          watchSeconds: WATCH_SECONDS,
          print: printed.print,
        })
      );

      expect(refusal, 'the missing blob root refuses the copy').not.toBeNull();
      expect(refusal?.exitCode).toBe(2);
      expect(refusal?.message, 'the refusal names the directory it could not read').toContain(
        join(runDir, 'no-such-blobs')
      );
      expect(existsSync(partial), 'the copy this run acquired is gone').toBe(false);
      expect(filesUnder(join(partial, 'pg')), 'its cluster directory went with it').toEqual([]);
      expect(strayPostmasters(), 'no cluster outlived the run that started it').toEqual([]);

      // Nothing else was touched: not the operator's directory, not the source.
      expect(treeDigest(occupied), 'the occupied directory is untouched').toEqual(occupiedBefore);
      const source = await openSource(databaseUrl);
      try {
        const rows = await source.query<{ n: string }>(
          'select count(*)::bigint as n from documents'
        );
        expect(Number(rows[0]?.n), 'the source cluster this run did not start still answers').toBe(
          DOCUMENTS
        );
      } finally {
        await source.close();
      }
    },
    TEST_TIMEOUT_MS
  );
});

describe('FIX-RH-01 AC-1 — a real local D1 accepts only the selected bundle', () => {
  it(
    'refuses a conflicting bundle before its first write and reports an identical replay complete',
    async () => {
      const d1 = await openLocalD1();
      const caseDir = join(runDir, 'local-d1');
      try {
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

        // 4. A mixed archive — a committed chunk with two rows missing — resumes
        //    only the gap, and then reports already complete.
        await d1.execute('DELETE FROM documents WHERE id = ?', [documentId(2)]);
        await d1.execute('DELETE FROM document_assets');
        const partial = await verifyImported(bundleA, d1.target, { api: d1.api });
        expect(partial.ok, 'the partial archive is not complete').toBe(false);
        expect(partial.tables.find((entry) => entry.table === 'documents')?.missing).toBe(1);
        expect(partial.tables.find((entry) => entry.table === 'document_assets')?.missing).toBe(1);

        const resumedPrint = recorder();
        const resumed = await runStages({
          snapshotDir,
          env: 'local',
          bundle: bundleA,
          stages: [stage],
          print: resumedPrint.print,
        });
        expect(resumed.ran, 'the runner fills the gap').toEqual(['d1-import']);
        expect(await d1.count('documents')).toBe(LOCAL_DOCUMENTS);
        expect(await d1.count('document_assets')).toBe(1);
        const complete = await verifyImported(bundleA, d1.target, { api: d1.api });
        expect(complete.ok, 'the resumed archive verifies').toBe(true);

        const afterPrint = recorder();
        const after = await runStages({
          snapshotDir,
          env: 'local',
          bundle: bundleA,
          stages: [stage],
          print: afterPrint.print,
        });
        expect(after.ran, 'a complete archive runs nothing').toEqual([]);
        expect(after.alreadyComplete).toEqual(['d1-import']);
        expect(afterPrint.lines).toContain(`d1-import: ${ALREADY_COMPLETE_LINE}`);
      } finally {
        d1.dispose();
      }
    },
    TEST_TIMEOUT_MS
  );
});
