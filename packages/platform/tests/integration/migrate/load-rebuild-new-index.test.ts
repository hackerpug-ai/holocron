/**
 * LOAD-006 — when meaning-search parity fails, rebuild the whole corpus into a
 * NEW index with a second provider and leave the first index untouched.
 *
 * Two cases, both against real services:
 *
 * - `LOAD-REBUILD-NEW-INDEX` (gate step 31) builds the 40-document corpus through
 *   LOAD-001's private-stack factory, embeds it with the first provider through
 *   Sprint 02's real `runEmbeddingJobs`, records the first index's
 *   `vectorCount`, `processedUpToMutation` and sorted-id SHA-256, then runs
 *   `bin/holo migrate reembed --env rehearsal --provider openai
 *   --force-primary-failure --into <new index>` as a process. The rebuild creates
 *   the new index at the second provider's own dimension (1536) with the same
 *   three metadata indexes before its first upsert, embeds every D1 passage
 *   through the real OpenAI embeddings API, and verifies the result by exact
 *   passage id with LOAD-005's verifier. The case then reads the new index back
 *   through `wrangler vectorize get` and `list-vectors`, and re-reads the first
 *   index: its three recorded values must not have moved.
 * - `LOAD-REBUILD-DIMENSION-REFUSED` builds the same world, then proves two
 *   dimensions never mix in one index: a real 1024-number vector sent to the
 *   1536-dimension index is refused naming 1536, a real 1536-number vector sent
 *   to the 1024-dimension index is refused naming 1024, and neither index's
 *   `vectorCount` moves. It then proves the command refuses a missing key and a
 *   non-rehearsal environment before any request: the index name it was pointed
 *   at is never created.
 *
 * The D1, Workers AI and Vectorize bindings are the account's own: wrangler's
 * `getPlatformProxy` opens a remote-binding session against a config this case
 * writes into the private stack's own scratch directory. The second index is a
 * real Vectorize index on the same account, named from the same run id, and it is
 * deleted in `afterAll` like every other throwaway resource.
 *
 * Nothing here is mocked, nothing is skipped, and no vector is recorded: the
 * first index's vectors come only from the embedding worker, the second index's
 * only from the OpenAI call this case makes.
 *
 * Run (worktree root):
 *   PLATFORM_IT=1 pnpm vitest run --project integration \
 *     packages/platform/tests/integration/migrate/load-rebuild-new-index.test.ts \
 *     -t "LOAD-REBUILD-NEW-INDEX"
 */
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  appendFileSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import postgres from 'postgres';
import { afterAll, describe, expect, it } from 'vitest';

import {
  EMBEDDING_DIMENSIONS,
  getVectorNamespace,
} from '../../../../archive/src/embedding/space.ts';
import { MAX_JOBS_PER_PASS, runEmbeddingJobs } from '../../../../archive/src/embedding/worker.ts';
import { chunkDocument } from '../../../../archive/src/ingest/chunk.ts';
import { applyMigrations } from '../../../src/db/migrate.ts';
import { writeBundle } from '../../../src/migrate/bundle.ts';
import { type CfApi, createCfApi } from '../../../src/migrate/load/cf-api.ts';
import { importExport } from '../../../src/migrate/load/d1-import.ts';
import {
  MISSING_KEY_SENTENCE,
  NON_REHEARSAL_SENTENCE,
  OPENAI_BASE_URL_NAME,
  OPENAI_EMBEDDING_DIMENSIONS,
  OPENAI_EMBEDDING_SPACE_ID,
  openAiEmbeddingsUrl,
  REBUILD_REPORT,
} from '../../../src/migrate/load/rebuild-index.ts';
import {
  enqueueEmbeddingBackfill,
  readVectorizeState,
  type VectorizeState,
  verifyVectorCompleteness,
} from '../../../src/migrate/load/reembed.ts';
import { startCluster } from '../../../src/migrate/local-cluster.ts';
import { createPrivateStack, type PrivateStack } from './harness/private-stack.ts';

const HERE = dirname(fileURLToPath(import.meta.url));
/** This file → migrate → integration → tests → platform → repo root. */
const REPO_ROOT = resolve(HERE, '../../../../..');
/** The archive package: wrangler runs from here, as every migrate module does. */
const ARCHIVE_DIR = join(REPO_ROOT, 'packages', 'archive');
/** The pinned wrangler the workspace installs. */
const WRANGLER_BIN = join(REPO_ROOT, 'node_modules', '.bin', 'wrangler');
/** The real PRD tree the corpus is cut from. */
const PRD_ROOT = join(REPO_ROOT, '.spec', 'prds', 'archive-fulcrum-split');
/** The operator CLI, run as a process exactly as an operator runs it. */
const HOLO_BIN = resolve(REPO_ROOT, 'bin/holo');
/** Where each case's own log lives. */
const LOG_ROOT = join(REPO_ROOT, '.tmp', 'LOAD-006');

const PLATFORM_IT = process.env.PLATFORM_IT === '1';

/** The two cases this file plays. */
const REBUILD = 'LOAD-REBUILD-NEW-INDEX';
const REFUSED = 'LOAD-REBUILD-DIMENSION-REFUSED';

/** How many real markdown files the corpus is cut from. */
const CORPUS_SIZE = 40;
/** The contract's ceiling on embedding passes for one case. */
const MAX_PASSES = 20;
/** How long one case may take: two real stacks and one live provider each. */
const CASE_TIMEOUT_MS = 900_000;
/** The vector id the foreign-dimension write uses. */
const FOREIGN_VECTOR_ID = 'zz-load006-foreign';
/** One vector, so a refusal names a dimension and nothing else. */
const FOREIGN_PASSAGE_ID = 'zz-load006-passage';

const GATE_REFUSAL =
  'LOAD-006 requires PLATFORM_IT=1: these cases build a real private Cloudflare stack, rebuild through the real OpenAI embeddings API and read a real private Postgres, and must be evidence, never a skip';

// ── the case log ───────────────────────────────────────────────────────────

/** One case's log file, cleared at the start so an old run is never mistaken for this one. */
function openCaseLog(name: string): { line(text: string): void } {
  mkdirSync(LOG_ROOT, { recursive: true });
  const path = join(LOG_ROOT, `${name}.log`);
  writeFileSync(path, `# LOAD-006 ${name} — ${new Date().toISOString()}\n`, 'utf8');
  return { line: (text: string) => appendFileSync(path, `${text}\n`, 'utf8') };
}

/** One observation, printed and logged, so the run's own output carries it. */
function observe(
  log: { line(text: string): void },
  name: string,
  observation: Record<string, unknown>
): void {
  const line = `LOAD-006 observation ${JSON.stringify({ case: name, ...observation })}`;
  process.stdout.write(`${line}\n`);
  log.line(line);
}

// ── the corpus ─────────────────────────────────────────────────────────────

/** A document id that is stable across runs, so a refusal can name it. */
function documentId(index: number): string {
  return `00000000-0000-4000-8000-${String(index).padStart(12, '0')}`;
}

/** The one source row a document's passages hang from. */
function sourceId(index: number): string {
  return `10000000-0000-4000-8000-${String(index).padStart(12, '0')}`;
}

/** A stable timestamp: one second apart, so `created_at, id` gives one order. */
function isoAt(index: number): string {
  return new Date(Date.UTC(2026, 11, 1, 0, 0, 0) + index * 1000).toISOString();
}

interface Corpus {
  readonly dir: string;
  readonly documents: number;
  readonly sources: number;
  readonly passages: number;
}

/**
 * The 40 real markdown files this corpus is cut from: the smallest non-empty
 * files under the PRD. Deterministic — size, then path.
 */
function corpusFiles(): { file: string; text: string }[] {
  const found = readdirSync(PRD_ROOT, { recursive: true, encoding: 'utf8' })
    .filter((entry) => entry.endsWith('.md'))
    .map((entry) => join(PRD_ROOT, entry))
    .sort();
  const readable = found
    .map((file) => ({ file, size: statSync(file).size, text: readFileSync(file, 'utf8') }))
    .filter((entry) => entry.text.trim() !== '')
    .sort((left, right) => left.size - right.size || left.file.localeCompare(right.file))
    .slice(0, CORPUS_SIZE)
    .map(({ file, text }) => ({ file, text }));
  if (readable.length !== CORPUS_SIZE) {
    throw new Error(`the corpus needs ${String(CORPUS_SIZE)} files under ${PRD_ROOT}`);
  }
  return readable.sort((left, right) => left.file.localeCompare(right.file));
}

/**
 * Writes the bundle MOVE-011's real writer produces, from real markdown and the
 * archive's real chunker, exactly as an export of the same content would.
 */
function buildExportCorpus(dir: string): Corpus {
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });

  const documents: Record<string, unknown>[] = [];
  const sources: Record<string, unknown>[] = [];
  const passages: Record<string, unknown>[] = [];
  let passageIndex = 0;

  for (const [index, entry] of corpusFiles().entries()) {
    const heading = /^#\s+(.+)$/m.exec(entry.text);
    const title = heading?.[1]?.trim() ?? `Document ${String(index + 1)}`;
    const created = isoAt(index);
    const filePath = relative(PRD_ROOT, entry.file).split(sep).join('/');

    documents.push({
      id: documentId(index),
      legacy_convex_id: null,
      title,
      content: entry.text,
      category: 'prd',
      file_path: filePath,
      file_type: 'md',
      status: 'ready',
      date: null,
      time: null,
      research_type: null,
      iterations: null,
      is_public: 0,
      share_token: null,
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
      content_hash: `${String(index).padStart(8, '0')}${'0'.repeat(56)}`,
      title,
      url: null,
      metadata_json: null,
      normalized_text: null,
      retrieved_at: null,
      source_domain: null,
      provenance_group: null,
      self_sourced: 1,
      created_at: created,
    });

    for (const chunk of chunkDocument(entry.text, { title })) {
      passageIndex += 1;
      passages.push({
        id: `20000000-0000-4000-8000-${String(passageIndex).padStart(12, '0')}`,
        legacy_convex_id: null,
        source_id: sourceId(index),
        document_id: documentId(index),
        ordinal: chunk.ordinal,
        text: chunk.text,
        token_count: chunk.tokenCount,
        situating_header: chunk.situatingHeader,
        metadata_json: null,
        created_at: created,
      });
    }
  }

  writeBundle(dir, {
    taken_at: '2026-12-01T00:00:00.000Z',
    rows: { documents, document_assets: [], sources, passages, file_objects: [] },
  });

  return {
    dir,
    documents: documents.length,
    sources: sources.length,
    passages: passages.length,
  };
}

// ── the private Postgres the verifier's telemetry read goes to ─────────────

interface TelemetryWorld {
  readonly databaseUrl: string;
  stop(): Promise<void>;
}

/** A private Postgres 18 with the platform's own schema, so `inference_telemetry` is real. */
async function openTelemetryWorld(runId: string): Promise<TelemetryWorld> {
  const root = mkdtempSync(join(tmpdir(), 'load006-pg-'));
  const cluster = await startCluster(join(root, 'pg'));
  const database = `holocron_test_load006_${runId.replace(/[^a-z0-9]+/gi, '_')}`;
  const admin = postgres(cluster.url, { max: 1, prepare: false, onnotice: () => {} });
  try {
    await admin.unsafe(`CREATE DATABASE "${database}"`);
  } finally {
    await admin.end({ timeout: 5 }).catch(() => undefined);
  }
  const databaseUrl = `${cluster.url.slice(0, cluster.url.lastIndexOf('/'))}/${database}`;
  const migrated = await applyMigrations({ databaseUrl });
  if (!migrated.ok) {
    throw new Error(
      `the private Postgres refused the platform's migrations: ${migrated.errors.join('; ')}`
    );
  }
  return { databaseUrl, stop: () => cluster.stop() };
}

// ── the bindings: the account's own D1, Workers AI and Vectorize ───────────

/** One prepared statement, as the archive's `EmbeddingDatabase` declares it. */
type Prepared = {
  bind(...values: readonly unknown[]): Prepared;
  first<T>(): Promise<T | null>;
  all<T>(): Promise<{ readonly results: readonly T[] }>;
  run(): Promise<unknown>;
};

/** The three bindings Sprint 02's worker takes. */
type EmbeddingBindings = {
  readonly DB: {
    prepare(sql: string): Prepared;
    batch(statements: readonly unknown[]): Promise<unknown>;
  };
  readonly AI: { run(model: string, input: { text: string[] }): Promise<{ data?: number[][] }> };
  readonly VECTORIZE: {
    query(
      vector: readonly number[],
      options?: { topK?: number; namespace?: string }
    ): Promise<{ matches: readonly { id: string; score: number }[] }>;
    upsert(vectors: readonly Record<string, unknown>[]): Promise<unknown>;
    deleteByIds(ids: string[], options?: { namespace?: string }): Promise<unknown>;
  };
};

/**
 * Opens a remote-binding session against the private stack.
 *
 * The config is this run's own file inside the stack's scratch directory — the
 * package's `wrangler.jsonc` is never edited — and every binding is marked
 * `remote: true`, so D1 is the private database itself rather than a local
 * sqlite, and AI and Vectorize are the account's live services.
 */
async function openBindings(stack: PrivateStack): Promise<{
  readonly bindings: EmbeddingBindings;
  dispose(): Promise<void>;
}> {
  const { getPlatformProxy } = await import('wrangler');
  const configPath = join(stack.scratchDir, 'load006-bindings.jsonc');
  writeFileSync(
    configPath,
    `${JSON.stringify(
      {
        name: `load006-${stack.run}`,
        compatibility_date: '2026-07-22',
        d1_databases: [
          {
            binding: 'DB',
            database_name: stack.databaseName,
            database_id: stack.databaseId,
            remote: true,
          },
        ],
        vectorize: [{ binding: 'VECTORIZE', index_name: stack.indexName, remote: true }],
        ai: { binding: 'AI', remote: true },
      },
      null,
      2
    )}\n`,
    'utf8'
  );
  const proxy = await getPlatformProxy({
    configPath,
    remoteBindings: true,
    persist: { path: join(stack.scratchDir, 'v3') },
  });
  return {
    bindings: proxy.env as unknown as EmbeddingBindings,
    dispose: async () => proxy.dispose(),
  };
}

// ── wrangler, for the two writes this case makes by hand ───────────────────

interface WranglerResult {
  readonly code: number;
  readonly stdout: string;
  readonly stderr: string;
}

/** Runs the pinned wrangler from `packages/archive`; a 429 is waited out. */
async function wrangler(args: readonly string[], timeoutMs = 240_000): Promise<WranglerResult> {
  let last: WranglerResult = { code: -1, stdout: '', stderr: 'not run' };
  for (let attempt = 1; attempt <= 5; attempt += 1) {
    last = await runWranglerOnce(args, timeoutMs);
    const output = `${last.stdout}\n${last.stderr}`;
    if (last.code === 0 || !/rate limited|10429|\b429\b/i.test(output)) return last;
    await sleep(5_000 * attempt);
  }
  return last;
}

function runWranglerOnce(args: readonly string[], timeoutMs: number): Promise<WranglerResult> {
  return new Promise((finish) => {
    const child = spawn(WRANGLER_BIN, [...args], {
      cwd: ARCHIVE_DIR,
      env: { ...process.env, CI: '1', WRANGLER_SEND_METRICS: 'false' },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    let settled = false;
    const done = (result: WranglerResult): void => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      finish(result);
    };
    const timer = setTimeout(() => {
      stderr += `\n[load006] wrangler ${args.join(' ')} did not finish in ${String(timeoutMs)}ms`;
      try {
        child.kill('SIGKILL');
      } catch {
        // Already gone.
      }
      done({ code: -1, stdout, stderr });
    }, timeoutMs);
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
    child.on('close', (code) => {
      done({ code: code ?? -1, stdout, stderr });
    });
  });
}

/** Wrangler's own words, cleaned of its progress lines. */
function wranglerDetail(result: WranglerResult): string {
  return `${result.stdout}\n${result.stderr}`
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line !== '' && !line.startsWith('🪵'))
    .slice(-8)
    .join(' | ');
}

// ── small reads ────────────────────────────────────────────────────────────

function sleep(ms: number): Promise<void> {
  return new Promise((finish) => setTimeout(finish, ms));
}

/** A run id as a resource-name suffix: a Cloudflare name never holds a dot. */
function stamp(): string {
  return `${String(process.pid).slice(-4)}-${Date.now().toString(36).slice(-4)}`;
}

async function countRows(api: CfApi, databaseId: string, table: string): Promise<number> {
  const rows = await api.rows<{ n: number }>(databaseId, `SELECT count(*) AS n FROM ${table}`);
  return Number(rows[0]?.n ?? -1);
}

async function scalar<T extends Record<string, unknown>>(
  api: CfApi,
  databaseId: string,
  sql: string,
  params: readonly unknown[] = []
): Promise<T | undefined> {
  const rows = await api.rows<T>(databaseId, sql, params);
  return rows[0];
}

/**
 * True when a failure is the Cloudflare control plane having a bad moment: a 5xx,
 * a gateway timeout, a reset socket or a body that never arrived.
 *
 * These are read-backs, and a read that failed is not a verdict about the corpus.
 * Nothing is excused forever: every caller below has a bounded number of attempts
 * and a deadline, and the last real refusal is what surfaces.
 */
function transientFailure(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  return /Gateway Timeout|504|50[023]|timed out|ECONNRESET|socket hang up|fetch failed|internal error|rate limited|10429/i.test(
    message
  );
}

/** A read that must not fail because the control plane blinked. */
async function readWithRetry<T>(label: string, read: () => Promise<T>, attempts = 6): Promise<T> {
  let last: unknown = new Error(`${label}: never attempted`);
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      return await read();
    } catch (error) {
      last = error;
      if (!transientFailure(error) || attempt === attempts) break;
      await sleep(5_000 * attempt);
    }
  }
  throw last;
}

/** One index's `vectorize info`, retried past a control-plane hiccup. */
function readState(indexName: string): Promise<VectorizeState> {
  return readWithRetry(`reading ${indexName}`, () => readVectorizeState(indexName));
}

/**
 * One index's state once two consecutive reads agree, and — when the caller knows
 * the count D1 holds — once the reported count is that count.
 *
 * Vectorize's reported `vectorCount` lags a write and can even go backwards for
 * some seconds afterwards — LOAD-005 measured the same flapping on a private index
 * — so a single read is not a settled observation of what the index holds. Two
 * agreed reads are, and when `expected` is given the value must also be the corpus
 * D1 holds. The budget still bounds the wait: a value that never settles is
 * returned as read, and the assertions below decide on it.
 */
async function settledState(indexName: string, expected?: number): Promise<VectorizeState> {
  const deadline = Date.now() + 120_000;
  let previous = await readState(indexName);
  for (;;) {
    await sleep(3_000);
    const next = await readState(indexName);
    const agreed =
      next.vectorCount === previous.vectorCount &&
      next.processedUpToMutation === previous.processedUpToMutation &&
      (expected === undefined || next.vectorCount === expected);
    if (agreed) return next;
    if (Date.now() >= deadline) return next;
    previous = next;
  }
}

/** Polls `read` until it reports `wanted`, or the deadline passes. */
async function waitFor<T>(
  read: () => Promise<T>,
  wanted: (value: T) => boolean,
  budgetMs: number,
  label: string
): Promise<T> {
  const deadline = Date.now() + budgetMs;
  let last = 'no attempt finished';
  for (;;) {
    try {
      const value = await read();
      if (wanted(value)) return value;
      last = JSON.stringify(value);
    } catch (error) {
      // A transient read-back failure leaves the question open, so the poll
      // continues; anything else is a real refusal and ends the wait now.
      if (!transientFailure(error)) throw error;
      last = error instanceof Error ? error.message.slice(0, 400) : String(error);
    }
    if (Date.now() >= deadline) {
      throw new Error(`${label} did not reach the wanted state in ${String(budgetMs)}ms: ${last}`);
    }
    await sleep(2_000);
  }
}

/** The sorted-id SHA-256 of one listing. */
function idsHashOf(ids: readonly string[]): string {
  return createHash('sha256')
    .update([...ids].sort().join('\n'))
    .digest('hex');
}

/**
 * One index's listing, once two consecutive reads agree AND the count is the one
 * D1 holds.
 *
 * The listing is paginated, and a page fetched while the index was still taking
 * writes can repeat one id and drop another — two reads of the same 144 ids then
 * hash differently with nothing about the corpus changed. Two agreed reads whose
 * length is the expected count are a settled observation; the budget still bounds
 * the wait, and a listing that never settles is returned as read so the caller's
 * comparison decides.
 */
async function settledIds(api: CfApi, indexName: string, expected: number): Promise<string[]> {
  const deadline = Date.now() + 240_000;
  let previousHash = '';
  let current: string[] = [];
  for (;;) {
    current = await readWithRetry(`listing ${indexName}`, () => api.listVectorIds(indexName));
    const hash = idsHashOf(current);
    if (current.length === expected && hash === previousHash) return current;
    if (Date.now() >= deadline) return current;
    previousHash = hash;
    await sleep(3_000);
  }
}

// ── the operator CLI, as a process ─────────────────────────────────────────

interface CliResult {
  readonly code: number | null;
  readonly stdout: string;
  readonly stderr: string;
}

/**
 * The child's environment with a variable REMOVED, not blanked.
 *
 * A key set to an empty string is not the same thing as a key nobody set: the
 * command must refuse a shell that has no key at all, and that is the state this
 * builds. The value itself is never read here.
 */
function withoutKey(): readonly string[] {
  return ['OPENAI_API_KEY'];
}

/** Runs `bin/holo …` the way an operator does and returns both streams. */
function runHolo(
  args: readonly string[],
  options: {
    readonly env?: Record<string, string>;
    readonly omit?: readonly string[];
    readonly timeoutMs?: number;
  } = {}
): Promise<CliResult> {
  const timeoutMs = options.timeoutMs ?? 120_000;
  const env: Record<string, string | undefined> = {
    ...process.env,
    CI: '1',
    ...(options.env ?? {}),
  };
  for (const name of options.omit ?? []) delete env[name];
  return new Promise((finish, fail) => {
    const child = spawn(HOLO_BIN, [...args], {
      cwd: REPO_ROOT,
      env: env as NodeJS.ProcessEnv,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    child.stdout?.setEncoding('utf8');
    child.stderr?.setEncoding('utf8');
    child.stdout?.on('data', (chunk: string) => {
      stdout += chunk;
    });
    child.stderr?.on('data', (chunk: string) => {
      stderr += chunk;
    });
    const timer = setTimeout(() => {
      child.kill('SIGKILL');
      fail(new Error(`bin/holo ${args.join(' ')} did not finish in ${String(timeoutMs)}ms`));
    }, timeoutMs);
    child.on('error', (error) => {
      clearTimeout(timer);
      fail(new Error(`bin/holo could not be started: ${error.message}`));
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      finish({ code, stdout, stderr });
    });
  });
}

// ── the stack and cluster this file built ──────────────────────────────────

const stacks: PrivateStack[] = [];
const clusters: TelemetryWorld[] = [];
/** The second index each case built, so `afterAll` can delete it. */
const secondIndexes: string[] = [];

async function privateStack(runId: string): Promise<PrivateStack> {
  const stack = await createPrivateStack(runId);
  stacks.push(stack);
  return stack;
}

async function destroyStack(stack: PrivateStack): Promise<void> {
  const index = stacks.indexOf(stack);
  if (index >= 0) stacks.splice(index, 1);
  await stack.destroy();
}

async function telemetryWorld(runId: string): Promise<TelemetryWorld> {
  const world = await openTelemetryWorld(runId);
  clusters.push(world);
  return world;
}

/** Deletes the second index, and refuses to leave it behind silently. */
async function destroySecondIndex(indexName: string): Promise<void> {
  const at = secondIndexes.indexOf(indexName);
  if (at >= 0) secondIndexes.splice(at, 1);
  const result = await wrangler(['vectorize', 'delete', indexName, '-y']);
  if (
    result.code !== 0 &&
    // `vectorize.index.not_found` is an index that was never created — the
    // rebuild refused before it got that far — so there is nothing to leave behind.
    !/not found|does not exist|No such|not_found/i.test(`${result.stdout}${result.stderr}`)
  ) {
    throw new Error(
      `LOAD-006 could not delete the second index ${indexName}: ${wranglerDetail(result)}`
    );
  }
}

afterAll(async () => {
  const failures: string[] = [];
  for (const indexName of secondIndexes.splice(0)) {
    try {
      await destroySecondIndex(indexName);
    } catch (error) {
      failures.push(error instanceof Error ? error.message : String(error));
    }
  }
  for (const stack of stacks.splice(0)) {
    try {
      await stack.destroy();
    } catch (error) {
      failures.push(error instanceof Error ? error.message : String(error));
    }
  }
  for (const world of clusters.splice(0)) {
    try {
      await world.stop();
    } catch (error) {
      failures.push(error instanceof Error ? error.message : String(error));
    }
  }
  if (failures.length > 0) {
    throw new Error(
      `LOAD-006 could not clean up every throwaway resource:\n${failures.join('\n')}`
    );
  }
});

// ── the world both cases start from ────────────────────────────────────────

interface EmbeddedWorld {
  readonly stack: PrivateStack;
  readonly api: CfApi;
  readonly bindings: EmbeddingBindings;
  readonly namespace: string;
  readonly passages: number;
  readonly secondIndex: string;
  readonly telemetry: TelemetryWorld;
  /** The archive config this case points the CLI at: its own private stack, named `rehearsal`. */
  readonly configPath: string;
  dispose(): Promise<void>;
}

/**
 * `embedded_corpus_world`: the 40-document corpus imported and fully embedded
 * into the private stack's first index by Sprint 02's real embedding worker.
 *
 * A second index is named for the case but NOT created here: creating it is the
 * rebuild's own job, and the case observes that it did.
 */
async function buildEmbeddedWorld(
  log: { line(text: string): void },
  runId: string,
  caseDir: string
): Promise<EmbeddedWorld> {
  const stack = await privateStack(runId);
  const api = createCfApi({ accountId: stack.accountId });
  const secondIndex = `${stack.indexName}-oai`;
  log.line(
    `private stack: d1=${stack.databaseName} id=${stack.databaseId} index=${stack.indexName} bucket=${stack.bucketName}; second index ${secondIndex} not yet created`
  );

  const corpus = buildExportCorpus(join(caseDir, 'bundle'));
  log.line(
    `corpus: ${String(corpus.documents)} documents, ${String(corpus.sources)} sources, ${String(corpus.passages)} passages from the real PRD tree`
  );
  expect(corpus.documents).toBe(CORPUS_SIZE);

  const imported = await importExport(corpus.dir, stack.target, {
    print: (line: string) => log.line(`import: ${line}`),
  });
  log.line(`imported rows: ${JSON.stringify(imported.rows)}`);

  const documents = await countRows(api, stack.databaseId, 'documents');
  const passageCount = await countRows(api, stack.databaseId, 'passages');
  const indexAtStart = await api.vectorizeInfo(stack.indexName);
  log.line(
    `imported world: documents ${String(documents)}, passages ${String(passageCount)}, vectorCount ${String(indexAtStart.vectorCount)}`
  );
  expect(documents).toBe(CORPUS_SIZE);
  expect(passageCount).toBe(corpus.passages);
  expect(indexAtStart.vectorCount).toBe(0);
  expect(indexAtStart.dimensions).toBe(EMBEDDING_DIMENSIONS);

  // The CLI's own target: a config this case writes, whose `rehearsal`
  // environment is this private stack. `packages/archive/wrangler.jsonc` is
  // never edited, so no case can reach the real rehearsal archive.
  const configPath = join(stack.scratchDir, 'load006-target.jsonc');
  writeFileSync(
    configPath,
    `${JSON.stringify(
      {
        account_id: stack.accountId,
        name: 'load006-target',
        env: {
          rehearsal: {
            d1_databases: [
              {
                binding: 'DB',
                database_name: stack.databaseName,
                database_id: stack.databaseId,
              },
            ],
            r2_buckets: [{ binding: 'FILES', bucket_name: stack.bucketName }],
            vectorize: [{ binding: 'VECTORIZE', index_name: stack.indexName }],
          },
        },
      },
      null,
      2
    )}\n`,
    'utf8'
  );

  const opened = await openBindings(stack);
  const namespace = await getVectorNamespace(opened.bindings.DB);
  log.line(`vector namespace from embedding_state: ${namespace}`);
  expect(namespace.startsWith('ns-')).toBe(true);

  await enqueueEmbeddingBackfill(stack.target, { print: (line: string) => log.line(line) });
  const openJobs = async (): Promise<number> =>
    Number(
      (
        await scalar<{ n: number }>(
          api,
          stack.databaseId,
          "SELECT count(*) AS n FROM embedding_jobs WHERE status != 'complete'"
        )
      )?.n ?? -1
    );

  let passes = 0;
  while ((await openJobs()) !== 0) {
    if (passes >= MAX_PASSES) {
      throw new Error(
        `the embedding queue was still not drained after ${String(MAX_PASSES)} passes of ${String(MAX_JOBS_PER_PASS)} jobs`
      );
    }
    await runEmbeddingJobs(opened.bindings);
    passes += 1;
  }
  log.line(`the real runEmbeddingJobs drained the queue in ${String(passes)} pass(es)`);

  const embedded = await waitFor(
    () => api.vectorizeInfo(stack.indexName),
    (info) => info.vectorCount === corpus.passages,
    240_000,
    'the first index holding every passage'
  );
  log.line(
    `embedded world: first index vectorCount ${String(embedded.vectorCount)} of ${String(corpus.passages)} passages, ${EMBEDDING_DIMENSIONS} dimensions`
  );

  const telemetry = await telemetryWorld(`load006_${stack.run}`);

  return {
    stack,
    api,
    bindings: opened.bindings,
    namespace,
    passages: corpus.passages,
    secondIndex,
    telemetry,
    configPath,
    dispose: async () => {
      await opened.dispose();
    },
  };
}

/**
 * Refuses to start unless the live OpenAI key is in this runner's environment.
 *
 * The key is read here only to decide whether the case can run at all; it is
 * never printed and never written anywhere.
 */
function requireOpenAiKey(): string {
  const key = process.env.OPENAI_API_KEY;
  if (key === undefined || key === '') {
    throw new Error(
      'LOAD-006 needs OPENAI_API_KEY in the runner’s environment: the rebuild is proven against the real OpenAI embeddings API, never a recorded vector'
    );
  }
  return key;
}

describe('LOAD-006 — a parity failure rebuilds into a new index and the first index does not move', () => {
  it(
    REBUILD,
    async () => {
      if (!PLATFORM_IT) throw new Error(GATE_REFUSAL);
      const log = openCaseLog(REBUILD);
      const caseDir = join(LOG_ROOT, REBUILD);
      rmSync(caseDir, { recursive: true, force: true });
      mkdirSync(caseDir, { recursive: true });
      requireOpenAiKey();

      const world = await buildEmbeddedWorld(log, `load006-${stamp()}`, caseDir);
      const { stack, api, passages, secondIndex } = world;
      secondIndexes.push(secondIndex);

      // ── the first index as it stands, recorded before anything runs ────
      const beforeInfo = await settledState(stack.indexName, passages);
      // Recorded only once the listing has settled on D1's own passage count.
      const beforeIds = await settledIds(api, stack.indexName, passages);
      const beforeHash = idsHashOf(beforeIds);
      log.line(
        `first index before: vectorCount ${String(beforeInfo.vectorCount)}, processedUpToMutation ${String(beforeInfo.processedUpToMutation)}, ${String(beforeIds.length)} ids, sha256 ${beforeHash}`
      );
      observe(log, REBUILD, {
        step: 'first-index-before',
        index: stack.indexName,
        vectorCount: beforeInfo.vectorCount,
        processedUpToMutation: beforeInfo.processedUpToMutation,
        ids: beforeIds.length,
        idHash: beforeHash,
      });
      expect(beforeInfo.vectorCount).toBe(passages);
      expect(beforeInfo.processedUpToMutation).not.toBeNull();

      // ── the rebuild, as the operator runs it ───────────────────────────
      const rebuild = await runHolo(
        [
          'migrate',
          'reembed',
          '--env',
          'rehearsal',
          '--provider',
          'openai',
          '--force-primary-failure',
          '--into',
          secondIndex,
          '--config',
          world.configPath,
        ],
        {
          env: { DATABASE_URL: world.telemetry.databaseUrl, OPENAI_API_KEY: requireOpenAiKey() },
          timeoutMs: 780_000,
        }
      );
      const report = `${rebuild.stdout}\n${rebuild.stderr}`;
      log.line(`reembed exit ${String(rebuild.code)}:\n${report}`);
      expect(rebuild.code, `bin/holo migrate reembed\n${report}`).toBe(0);

      // TC-1, TC-2: the report the operator reads.
      const rebuiltLine = rebuild.stdout
        .split('\n')
        .map((line) => line.trim())
        .find((line) => line.startsWith(REBUILD_REPORT.linePrefix));
      expect(rebuiltLine).toBeDefined();
      expect(rebuiltLine).toBe(
        REBUILD_REPORT.line(passages, passages, secondIndex, OPENAI_EMBEDDING_DIMENSIONS)
      );
      expect(report).toContain(
        `rebuilt ${String(passages)} of ${String(passages)} passages into ${secondIndex} (${String(
          OPENAI_EMBEDDING_DIMENSIONS
        )} dimensions)`
      );
      expect(report).toContain(`(${String(OPENAI_EMBEDDING_DIMENSIONS)} dimensions)`);

      // TC-4: the new index lists exactly the D1 passage ids.
      expect(report).toContain(REBUILD_REPORT.verdict(0, 0));
      const passageRows = await api.rows<{ id: string }>(
        stack.databaseId,
        'SELECT id FROM passages ORDER BY id'
      );
      const passageIds = passageRows.map((row) => String(row.id));
      const newIds = await settledIds(api, secondIndex, passageIds.length);
      const newSet = new Set(newIds);
      const missing = passageIds.filter((id) => !newSet.has(id));
      const extra = newIds.filter((id) => !newSet.has(id));
      log.line(
        `new index listing: ${String(newIds.length)} ids, missing ${String(missing.length)}, extra ${String(extra.length)}`
      );
      expect(missing).toEqual([]);
      expect(extra).toEqual([]);
      expect([...newIds].sort()).toEqual([...passageIds].sort());

      // TC-3: the account reports the second index at the second provider's dimension.
      const created = await wrangler(['vectorize', 'get', secondIndex, '--json']);
      expect(
        created.code,
        `wrangler vectorize get ${secondIndex} --json\n${wranglerDetail(created)}`
      ).toBe(0);
      const shape = JSON.parse(created.stdout) as {
        name?: string;
        config?: { dimensions?: number; metric?: string };
      };
      log.line(
        `wrangler vectorize get ${secondIndex} --json: name ${String(shape.name)}, dimensions ${String(shape.config?.dimensions)}, metric ${String(shape.config?.metric)}`
      );
      expect(shape.name).toBe(secondIndex);
      expect(shape.config?.dimensions).toBe(OPENAI_EMBEDDING_DIMENSIONS);
      expect(shape.config?.dimensions).toBe(1536);
      expect(shape.config?.metric).toBe('cosine');

      // The three metadata indexes existed before the first upsert, so the
      // second space filters exactly like the first one does.
      const metadata = await wrangler(['vectorize', 'list-metadata-index', secondIndex, '--json']);
      expect(metadata.code, wranglerDetail(metadata)).toBe(0);
      const properties = (JSON.parse(metadata.stdout) as { propertyName?: string }[])
        .map((entry) => String(entry.propertyName ?? ''))
        .sort();
      log.line(`new index metadata indexes: ${JSON.stringify(properties)}`);
      expect(properties).toEqual(['category', 'research_type', 'status']);

      // The vectors themselves are the second provider's: the same passage, the
      // other dimension, read straight off the index.
      const sampled = await wrangler([
        'vectorize',
        'get-vectors',
        secondIndex,
        '--ids',
        passageIds[0] as string,
      ]);
      expect(sampled.code, wranglerDetail(sampled)).toBe(0);
      // `get-vectors` has no `--json`: it prints its array after wrangler's own
      // banner, so the array is the answer and the banner is not.
      const sample = JSON.parse(sampled.stdout.slice(sampled.stdout.indexOf('['))) as {
        id?: string;
        namespace?: string;
        metadata?: { embeddingSpaceId?: string };
        values?: number[];
      }[];
      const vector = sample[0];
      log.line(
        `new index sample vector ${String(passageIds[0])}: ${String(vector?.values?.length)} numbers, namespace ${String(vector?.namespace)}, space ${String(vector?.metadata?.embeddingSpaceId)}`
      );
      expect(vector?.id).toBe(passageIds[0]);
      expect(vector?.values?.length).toBe(OPENAI_EMBEDDING_DIMENSIONS);
      // Written under this D1's own namespace, and stamped with the second
      // space, so a rebuild can never answer another archive's search and a
      // mixed index would be visible in the metadata.
      expect(vector?.namespace).toBe(world.namespace);
      expect(vector?.metadata?.embeddingSpaceId).toBe(OPENAI_EMBEDDING_SPACE_ID);

      // ── the first index again: nothing moved ──────────────────────────
      const afterInfo = await settledState(stack.indexName);
      const afterIds = await settledIds(api, stack.indexName, beforeIds.length);
      const afterHash = idsHashOf(afterIds);
      log.line(
        `first index after: vectorCount ${String(afterInfo.vectorCount)}, processedUpToMutation ${String(afterInfo.processedUpToMutation)}, ${String(afterIds.length)} ids, sha256 ${afterHash}`
      );
      observe(log, REBUILD, {
        step: 'first-index-after',
        index: stack.indexName,
        vectorCount: afterInfo.vectorCount,
        processedUpToMutation: afterInfo.processedUpToMutation,
        ids: afterIds.length,
        idHash: afterHash,
        unchanged: {
          vectorCount: afterInfo.vectorCount === beforeInfo.vectorCount,
          processedUpToMutation:
            afterInfo.processedUpToMutation === beforeInfo.processedUpToMutation,
          idHash: afterHash === beforeHash,
        },
        rebuilt: {
          index: secondIndex,
          dimensions: shape.config?.dimensions,
          ids: newIds.length,
          missing: missing.length,
          extra: extra.length,
          line: rebuiltLine,
        },
      });
      // TC-5, TC-6, TC-7.
      expect(afterInfo.vectorCount).toBe(beforeInfo.vectorCount);
      expect(afterInfo.processedUpToMutation).toBe(beforeInfo.processedUpToMutation);
      expect(afterHash).toBe(beforeHash);

      // The verifier's own report, asked a second time by this case, agrees.
      const verdict = await verifyVectorCompleteness(
        { ...stack.target, indexName: secondIndex },
        { databaseUrl: world.telemetry.databaseUrl }
      );
      log.line(
        `independent verdict on ${secondIndex}: missing ${String(verdict.missing.length)}, extra ${String(verdict.extra.length)}, exit ${String(verdict.exitCode)}`
      );
      expect(verdict.missing).toEqual([]);
      expect(verdict.extra).toEqual([]);
      expect(verdict.exitCode).toBe(0);

      await world.dispose();
      await destroySecondIndex(secondIndex);
      await destroyStack(stack);
      await world.telemetry.stop().catch(() => undefined);
    },
    CASE_TIMEOUT_MS
  );

  it(
    REFUSED,
    async () => {
      if (!PLATFORM_IT) throw new Error(GATE_REFUSAL);
      const log = openCaseLog(REFUSED);
      const caseDir = join(LOG_ROOT, REFUSED);
      rmSync(caseDir, { recursive: true, force: true });
      mkdirSync(caseDir, { recursive: true });
      const key = requireOpenAiKey();

      const world = await buildEmbeddedWorld(log, `load006r-${stamp()}`, caseDir);
      const { stack, secondIndex } = world;
      secondIndexes.push(secondIndex);
      /**
       * The index the two refused runs are pointed at.
       *
       * Run-scoped on purpose: the claim under test is "refused before any
       * request, so this index was never created", and a name reused across runs
       * could answer `not_found` for the wrong reason (an earlier run's leftover,
       * or one already deleted).
       */
      const unreachable = `holocron-archive-unreachable-load006-${stamp()}`;

      // The rebuilt world this case starts from: the real command, once.
      const rebuild = await runHolo(
        [
          'migrate',
          'reembed',
          '--env',
          'rehearsal',
          '--provider',
          'openai',
          '--force-primary-failure',
          '--into',
          secondIndex,
          '--config',
          world.configPath,
        ],
        {
          env: { DATABASE_URL: world.telemetry.databaseUrl, OPENAI_API_KEY: key },
          timeoutMs: 780_000,
        }
      );
      log.line(`reembed (rebuilt_world) exit ${String(rebuild.code)}:\n${rebuild.stdout}`);
      expect(rebuild.code, `bin/holo migrate reembed\n${rebuild.stderr}`).toBe(0);

      const firstBefore = await settledState(stack.indexName, world.passages);
      const secondBefore = await settledState(secondIndex, world.passages);
      expect(secondBefore.vectorCount).toBe(firstBefore.vectorCount);

      // ── a real 1024-number vector into the 1536-dimension index ────────
      const workersAiVector = await world.bindings.AI.run('@cf/baai/bge-large-en-v1.5', {
        text: ['a vector from the first provider, offered to the second provider’s index'],
      });
      const firstProviderVector = workersAiVector.data?.[0];
      expect(firstProviderVector).toHaveLength(EMBEDDING_DIMENSIONS);

      const foreignFile = join(caseDir, 'foreign-1024.ndjson');
      writeFileSync(
        foreignFile,
        `${JSON.stringify({
          id: FOREIGN_PASSAGE_ID,
          values: firstProviderVector,
          namespace: world.namespace,
          metadata: { embeddingSpaceId: 'cf-bge-large-en-v1.5' },
        })}\n`,
        'utf8'
      );
      const intoSecond = await wrangler([
        'vectorize',
        'upsert',
        secondIndex,
        '--file',
        foreignFile,
        '--json',
      ]);
      const intoSecondWords = `${intoSecond.stdout}\n${intoSecond.stderr}`;
      log.line(
        `upsert 1024 numbers into ${secondIndex} (1536): exit ${String(intoSecond.code)}: ${wranglerDetail(intoSecond)}`
      );
      observe(log, REFUSED, {
        step: 'foreign-dimension-into-second-index',
        index: secondIndex,
        dimensions: OPENAI_EMBEDDING_DIMENSIONS,
        offered: firstProviderVector?.length ?? null,
        exit: intoSecond.code,
        words: wranglerDetail(intoSecond),
      });
      // TC-8.
      expect(intoSecond.code).not.toBe(0);
      expect(intoSecondWords).toContain('1536');

      // ── a real 1536-number vector into the 1024-dimension index ────────
      // The same endpoint the rebuild posts to, so this case and the command
      // cannot disagree about where a vector comes from.
      const openAi = await fetch(openAiEmbeddingsUrl(process.env[OPENAI_BASE_URL_NAME]), {
        method: 'POST',
        headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
        body: JSON.stringify({
          model: 'text-embedding-3-small',
          input: ['a vector from the second provider, offered to the first provider’s index'],
          encoding_format: 'float',
        }),
        signal: AbortSignal.timeout(120_000),
      });
      expect(openAi.ok, `the OpenAI embeddings API answered ${String(openAi.status)}`).toBe(true);
      const openAiBody = (await openAi.json()) as { data?: { embedding?: number[] }[] };
      const secondProviderVector = openAiBody.data?.[0]?.embedding;
      expect(secondProviderVector).toHaveLength(OPENAI_EMBEDDING_DIMENSIONS);

      const backFile = join(caseDir, 'foreign-1536.ndjson');
      writeFileSync(
        backFile,
        `${JSON.stringify({
          id: FOREIGN_VECTOR_ID,
          values: secondProviderVector,
          namespace: world.namespace,
          metadata: { embeddingSpaceId: 'openai-text-embedding-3-small' },
        })}\n`,
        'utf8'
      );
      const intoFirst = await wrangler([
        'vectorize',
        'upsert',
        stack.indexName,
        '--file',
        backFile,
        '--json',
      ]);
      const intoFirstWords = `${intoFirst.stdout}\n${intoFirst.stderr}`;
      log.line(
        `upsert 1536 numbers into ${stack.indexName} (${String(EMBEDDING_DIMENSIONS)}): exit ${String(intoFirst.code)}: ${wranglerDetail(intoFirst)}`
      );
      observe(log, REFUSED, {
        step: 'foreign-dimension-into-first-index',
        index: stack.indexName,
        dimensions: EMBEDDING_DIMENSIONS,
        offered: secondProviderVector?.length ?? null,
        exit: intoFirst.code,
        words: wranglerDetail(intoFirst),
      });
      // TC-9.
      expect(intoFirst.code).not.toBe(0);
      expect(intoFirstWords).toContain(String(EMBEDDING_DIMENSIONS));

      // Neither refused write changed anything.
      const firstAfter = await settledState(stack.indexName);
      const secondAfter = await settledState(secondIndex);
      log.line(
        `counts after both refusals: first ${String(firstBefore.vectorCount)} -> ${String(firstAfter.vectorCount)}, second ${String(secondBefore.vectorCount)} -> ${String(secondAfter.vectorCount)}`
      );
      expect(firstAfter.vectorCount).toBe(firstBefore.vectorCount);
      expect(secondAfter.vectorCount).toBe(secondBefore.vectorCount);

      // ── the command refuses before any request ────────────────────────
      // The key is REMOVED from the child's environment, exactly as an operator's
      // shell without it would be — never a fake or empty value.
      const noKey = await runHolo(
        ['migrate', 'reembed', '--env', 'rehearsal', '--provider', 'openai', '--into', unreachable],
        {
          env: { DATABASE_URL: world.telemetry.databaseUrl },
          omit: withoutKey(),
          timeoutMs: 60_000,
        }
      );
      log.line(
        `no key: exit ${String(noKey.code)} stdout ${JSON.stringify(noKey.stdout)} stderr ${JSON.stringify(noKey.stderr)}`
      );
      // TC-10.
      expect(noKey.code).toBe(2);
      expect(`${noKey.stdout}${noKey.stderr}`).toContain(MISSING_KEY_SENTENCE);

      const production = await runHolo(
        [
          'migrate',
          'reembed',
          '--env',
          'production',
          '--provider',
          'openai',
          '--into',
          unreachable,
        ],
        {
          env: { DATABASE_URL: world.telemetry.databaseUrl, OPENAI_API_KEY: key },
          timeoutMs: 60_000,
        }
      );
      log.line(
        `production: exit ${String(production.code)} stderr ${JSON.stringify(production.stderr)}`
      );
      // TC-11.
      expect(production.code).toBe(2);
      expect(`${production.stdout}${production.stderr}`).toContain(NON_REHEARSAL_SENTENCE);

      const preview = await runHolo(
        ['migrate', 'reembed', '--env', 'preview', '--provider', 'openai', '--into', unreachable],
        {
          env: { DATABASE_URL: world.telemetry.databaseUrl, OPENAI_API_KEY: key },
          timeoutMs: 60_000,
        }
      );
      expect(preview.code).toBe(2);
      expect(`${preview.stdout}${preview.stderr}`).toContain(NON_REHEARSAL_SENTENCE);

      // "Before any request": the index the refusal named was never created.
      const attempted = await wrangler(['vectorize', 'get', unreachable, '--json']);
      log.line(
        `the refused runs' index: wrangler vectorize get exit ${String(attempted.code)}: ${wranglerDetail(attempted)}`
      );
      expect(attempted.code).not.toBe(0);
      // Wrangler names an absent index `vectorize.index.not_found`.
      expect(`${attempted.stdout}${attempted.stderr}`).toMatch(
        /not found|not_found|does not exist|No such/i
      );

      await world.dispose();
      await destroySecondIndex(secondIndex);
      await destroyStack(stack);
      await world.telemetry.stop().catch(() => undefined);
    },
    CASE_TIMEOUT_MS
  );
});
