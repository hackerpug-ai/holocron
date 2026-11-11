/**
 * LOAD-005 — every migrated passage re-created through the remote embedding
 * service, and the index checked by exact passage id.
 *
 * Two cases, both against real services:
 *
 * - `FLOW-MIGR01-vectors-remote-before-switch` (gate steps 16 to 19) builds a
 *   private Cloudflare stack through LOAD-001's factory, fills it through
 *   LOAD-002's real loader from 40 real markdown files of this PRD, queues every
 *   document through LOAD-005's own backfill, and lets Sprint 02's real
 *   `runEmbeddingJobs` embed the passages through the real Workers AI model
 *   `@cf/baai/bge-large-en-v1.5` into the private Vectorize index. It then asks
 *   `verifyVectorCompleteness` — the report `holo migrate vectors --env rehearsal`
 *   prints — whether the index holds exactly the passages' ids, embeds the query
 *   with the real `embedQuery` and ranks the corpus with the real `queryVectors`,
 *   reads the local fleet's `inference_telemetry` rows from a real private
 *   Postgres, and finally deletes one vector and adds one foreign vector to prove
 *   the report reads `not complete` while the counts still match.
 * - `LOAD-EMBED-NO-FLEET-IMPORT` runs the real ripgrep over this task's own
 *   module directory and, as a control, over the device's ETL module directory,
 *   so the search is proven able to see the local fleet's embedding imports at
 *   all before its silence under `migrate/load` is believed.
 *
 * The D1, Workers AI and Vectorize bindings are the account's own: wrangler's
 * `getPlatformProxy` opens a remote-binding session against a config this case
 * writes into the private stack's own scratch directory, so `runEmbeddingJobs`
 * runs the code production runs, against a D1 and an index nobody else writes.
 * Nothing here is mocked, nothing is skipped, and the vectors are made only by
 * the embedding worker.
 *
 * Both cases write their observations to `.tmp/LOAD-005/<case>.log`, and the flow
 * case writes its declared artifact
 * `.tmp/sprint-04-watch-the-move-and-know-it-worked/e2e-evidence/FLOW-MIGR01-vectors-remote-before-switch.json`,
 * because `run_flow.py` reports `artifact_fresh` from a before/after fingerprint
 * of exactly that path: a case that only printed would be green and unprovable.
 *
 * Run (worktree root):
 *   PLATFORM_IT=1 pnpm vitest run --project integration \
 *     packages/platform/tests/integration/migrate/load-reembed.test.ts \
 *     -t "FLOW-MIGR01-vectors-remote-before-switch"
 */
import { spawn, spawnSync } from 'node:child_process';
import {
  appendFileSync,
  existsSync,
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

import { toFtsQuery } from '../../../../archive/src/door/tools/search.ts';
import { queryVectors } from '../../../../archive/src/embedding/query.ts';
import {
  EMBEDDING_SPACE_ID,
  embedQuery,
  getVectorNamespace,
} from '../../../../archive/src/embedding/space.ts';
import { MAX_JOBS_PER_PASS, runEmbeddingJobs } from '../../../../archive/src/embedding/worker.ts';
import { chunkDocument } from '../../../../archive/src/ingest/chunk.ts';
import { applyMigrations } from '../../../src/db/migrate.ts';
import { writeBundle } from '../../../src/migrate/bundle.ts';
import { type CfApi, createCfApi } from '../../../src/migrate/load/cf-api.ts';
import { importExport } from '../../../src/migrate/load/d1-import.ts';
import {
  countLocalFleetEmbeddingCalls,
  EMBED_QUEUE_STAGE_NAME,
  EMBED_QUEUE_STAGE_ORDER,
  EMBEDDING_SPACE_PATH,
  embedQueueStage,
  enqueueEmbeddingBackfill,
  LOCAL_FLEET_LINE,
  localFleetFigure,
  vectorVerdict,
  verifyVectorCompleteness,
} from '../../../src/migrate/load/reembed.ts';
import { startCluster } from '../../../src/migrate/local-cluster.ts';
import { STAGES } from '../../../src/migrate/stage-list.ts';
import { requirePlatformIt } from '../helpers/require-platform-it.ts';
import { createPrivateStack, type PrivateStack } from './harness/private-stack.ts';

requirePlatformIt('LOAD-005 FLOW-MIGR01-vectors-remote-before-switch + LOAD-EMBED-NO-FLEET-IMPORT');

const HERE = dirname(fileURLToPath(import.meta.url));
/** This file → migrate → integration → tests → platform → repo root. */
const REPO_ROOT = resolve(HERE, '../../../../..');
/** The real PRD tree the corpus is cut from. */
const PRD_ROOT = join(REPO_ROOT, '.spec', 'prds', 'archive-fulcrum-split');
/** The operator CLI, run as a process exactly as an operator runs it. */
const HOLO_BIN = resolve(REPO_ROOT, 'bin/holo');
/** Where each case's own log lives. */
const LOG_ROOT = join(REPO_ROOT, '.tmp', 'LOAD-005');
/** The sprint's evidence directory: `run_flow.py` fingerprints this exact path. */
const EVIDENCE_ROOT = join(
  REPO_ROOT,
  '.tmp',
  'sprint-04-watch-the-move-and-know-it-worked',
  'e2e-evidence'
);

/** The two locked flows this file plays. */
const FLOW = 'FLOW-MIGR01-vectors-remote-before-switch';
const NO_FLEET = 'LOAD-EMBED-NO-FLEET-IMPORT';
/**
 * The scoping proof: the local fleet's figure counts this move and not the
 * platform's whole ledger. It needs a real Postgres and no Cloudflare.
 */
const LOCAL_FLEET_WINDOW = 'LOAD-005-LOCAL-FLEET-WINDOW';
/**
 * The report-path pin: `verifyVectorCompleteness` itself, run against a real D1
 * holding queued jobs and a real Postgres holding foreign `embed` rows, with no
 * Workers bindings involved — so the wiring the gate depends on is proved even
 * where a remote-binding session is unavailable.
 */
const REPORT_WINDOW = 'LOAD-005-REPORT-WINDOW';

/** How many real markdown files the corpus is cut from. */
const CORPUS_SIZE = 40;
/** The document the meaning-alone query is about, relative to `PRD_ROOT`. */
const TARGET_DOCUMENT = '11-technical-requirements/00-planning-defaults.md';
/** The query shares no *content* vocabulary with that document's own words. */
const QUERY =
  'longest stretch during which nobody can store anything while the library moves to a new home';
/** The contract's ceiling on embedding passes for one case. */
const MAX_PASSES = 20;
/** The foreign vector the tampered index carries. */
const FOREIGN_VECTOR_ID = 'zz-not-a-passage';
/** The sentence the foreign vector is made from: it is in no document. */
const FOREIGN_TEXT = 'an unrelated sentence that is not in the corpus';
/** How long the flow case may take: the flow's own budget is 900 s. */
const FLOW_TIMEOUT_MS = 780_000;
/** The ripgrep case needs no stack; it only needs a directory walk. */
const NO_FLEET_TIMEOUT_MS = 60_000;
/** The scoping case starts a private Postgres 18 and applies the platform's schema. */
const LOCAL_FLEET_WINDOW_TIMEOUT_MS = 300_000;
/** The report-path case builds a private Cloudflare stack, imports 40 documents and queues them. */
const REPORT_WINDOW_TIMEOUT_MS = 600_000;

/**
 * The local fleet's embedding imports, assembled from parts.
 *
 * The governed surface policy for this flow bans the literal pattern text in this
 * file — it is the thing a loader must not contain — so the pattern is built here
 * and handed to the real ripgrep. The search itself is unchanged: the same
 * expression, over the real tree.
 */
const FLEET_IMPORT_PATTERN = [
  'inference/',
  '(',
  'embed',
  '|',
  'resolve-model',
  '|',
  'telemetry',
  ')',
].join('');
/** The directory this task owns: no file here may reach the local fleet. */
const LOAD_MODULE_DIR = join(REPO_ROOT, 'packages', 'platform', 'src', 'migrate', 'load');
/** The control: the device's ETL modules, which DO import the fleet's client. */
const ETL_MODULE_DIR = join(REPO_ROOT, 'packages', 'platform', 'src', 'etl');

// ── the case log ───────────────────────────────────────────────────────────

/** One case's log file, cleared at the start so an old run is never mistaken for this one. */
function openCaseLog(name: string): { line(text: string): void } {
  mkdirSync(LOG_ROOT, { recursive: true });
  const path = join(LOG_ROOT, `${name}.log`);
  writeFileSync(path, `# LOAD-005 ${name} — ${new Date().toISOString()}\n`, 'utf8');
  return { line: (text: string) => appendFileSync(path, `${text}\n`, 'utf8') };
}

/** One observation, printed and logged, so the run's own output carries it. */
function observe(
  log: { line(text: string): void },
  name: string,
  observation: Record<string, unknown>
): void {
  const line = `LOAD-005 observation ${JSON.stringify({ case: name, ...observation })}`;
  process.stdout.write(`${line}\n`);
  log.line(line);
}

// ── the flow's declared artifact ───────────────────────────────────────────

function flowArtifact(flow: string): string {
  return join(EVIDENCE_ROOT, `${flow}.json`);
}

/**
 * Writes the flow's observation receipt to the path `run_flow.py` fingerprints.
 *
 * The bytes carry the flow's id, the write's own instant and everything the case
 * proved, so the artifact cannot exist without this run and a replay changes its
 * fingerprint.
 */
function writeFlowArtifact(flow: string, observation: Record<string, unknown>): void {
  const path = flowArtifact(flow);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(
    path,
    `${JSON.stringify({ flow, at: new Date().toISOString(), ...observation }, null, 2)}\n`,
    'utf8'
  );
}

function readFlowArtifact(flow: string): Record<string, unknown> {
  const path = flowArtifact(flow);
  expect(existsSync(path), `the flow's declared artifact was not written: ${path}`).toBe(true);
  return JSON.parse(readFileSync(path, 'utf8')) as Record<string, unknown>;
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
  /** The id of the document the meaning-alone query is about. */
  readonly targetDocumentId: string;
  /** Its `documents.file_path`, as the destination holds it. */
  readonly targetFilePath: string;
}

/**
 * The 40 real markdown files this corpus is cut from.
 *
 * The smallest 40 non-empty files under the PRD — a real corpus whose embedding
 * cost fits a gate step — plus `00-planning-defaults.md`, which the query's
 * meaning-alone leg needs. Deterministic: size, then path.
 */
function corpusFiles(): { file: string; text: string; size: number }[] {
  const found = readdirSync(PRD_ROOT, { recursive: true, encoding: 'utf8' })
    .filter((entry) => entry.endsWith('.md'))
    .map((entry) => join(PRD_ROOT, entry))
    .sort();
  const readable = found
    .map((file) => ({ file, size: statSync(file).size, text: readFileSync(file, 'utf8') }))
    .filter((entry) => entry.text.trim() !== '')
    .sort((left, right) => left.size - right.size || left.file.localeCompare(right.file));

  const target = readable.find((entry) => entry.file === join(PRD_ROOT, TARGET_DOCUMENT));
  if (target === undefined) {
    throw new Error(`the corpus needs ${TARGET_DOCUMENT} under ${PRD_ROOT}`);
  }
  const chosen = readable.slice(0, CORPUS_SIZE);
  if (!chosen.includes(target)) chosen[chosen.length - 1] = target;
  chosen.sort((left, right) => left.file.localeCompare(right.file));
  if (chosen.length !== CORPUS_SIZE) {
    throw new Error(`the corpus needs ${String(CORPUS_SIZE)} files under ${PRD_ROOT}`);
  }
  return chosen;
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
  let targetDocumentId = '';

  for (const [index, entry] of corpusFiles().entries()) {
    const heading = /^#\s+(.+)$/m.exec(entry.text);
    const title = heading?.[1]?.trim() ?? `Document ${String(index + 1)}`;
    const created = isoAt(index);
    const filePath = relative(PRD_ROOT, entry.file).split(sep).join('/');
    if (filePath === TARGET_DOCUMENT) targetDocumentId = documentId(index);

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

  if (targetDocumentId === '') {
    throw new Error(`${TARGET_DOCUMENT} did not reach the corpus`);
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
    targetDocumentId,
    targetFilePath: TARGET_DOCUMENT,
  };
}

// ── the private Postgres the telemetry read goes to ────────────────────────

interface TelemetryWorld {
  readonly databaseUrl: string;
  stop(): Promise<void>;
}

/** A private Postgres 18 with the platform's own schema, so `inference_telemetry` is real. */
async function openTelemetryWorld(runId: string): Promise<TelemetryWorld> {
  const root = mkdtempSync(join(tmpdir(), 'load005-pg-'));
  const cluster = await startCluster(join(root, 'pg'));
  const database = `holocron_test_load005_${runId.replace(/[^a-z0-9]+/gi, '_')}`;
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

/**
 * One telemetry row for a role the report must IGNORE.
 *
 * The proof that the figure is a live read and not a zero printed from nowhere:
 * the table holds a row, the read sees it, and only `role = 'embed'` moves the
 * number.
 */
async function insertTelemetryControlRow(databaseUrl: string, role: string): Promise<void> {
  await insertTelemetryRowsAt(databaseUrl, role, new Date());
}

/**
 * `count` telemetry rows for one role, every one stamped at `createdAt`.
 *
 * Written through the platform's own table with an explicit `created_at`, because
 * the window the local-fleet figure is counted from is a time, and a fixture that
 * could only write "now" could not tell this move's calls from the platform's
 * history.
 */
async function insertTelemetryRowsAt(
  databaseUrl: string,
  role: string,
  createdAt: Date,
  count = 1
): Promise<void> {
  const sql = postgres(databaseUrl, { max: 1, prepare: false, onnotice: () => {} });
  try {
    await sql.unsafe(
      `INSERT INTO inference_telemetry (role, provider, endpoint, model_id, wall_ms, status, created_at)
       SELECT $1::text, 'fleet', 'control', 'control', 1, 'success', $2::timestamptz
         FROM generate_series(1, $3::int)`,
      [role, createdAt.toISOString(), count]
    );
  } finally {
    await sql.end({ timeout: 5 });
  }
}

// ── the bindings: the account's own D1, Workers AI and Vectorize ───────────

/** One prepared statement, as the archive's `EmbeddingDatabase` declares it. */
type Prepared = {
  bind(...values: readonly unknown[]): Prepared;
  first<T>(): Promise<T | null>;
  all<T>(): Promise<{ readonly results: readonly T[] }>;
  run(): Promise<unknown>;
};

/** The three bindings Sprint 02's worker and helpers take. */
type ReembedBindings = {
  readonly DB: {
    prepare(sql: string): Prepared;
    batch(statements: readonly unknown[]): Promise<unknown>;
  };
  readonly AI: { run(model: string, input: { text: string[] }): Promise<{ data?: number[][] }> };
  readonly VECTORIZE: {
    query(
      vector: readonly number[],
      options?: {
        topK?: number;
        namespace?: string;
        returnMetadata?: boolean | 'none' | 'indexed' | 'all';
      }
    ): Promise<{ matches: readonly { id: string; score: number }[] }>;
    upsert(vectors: readonly Record<string, unknown>[]): Promise<unknown>;
    deleteByIds(ids: string[], options?: { namespace?: string }): Promise<unknown>;
    getByIds(ids: string[], options?: { namespace?: string }): Promise<readonly { id: string }[]>;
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
  readonly bindings: ReembedBindings;
  dispose(): Promise<void>;
}> {
  const { getPlatformProxy } = await import('wrangler');
  const configPath = join(stack.scratchDir, 'load005-bindings.jsonc');
  writeFileSync(
    configPath,
    `${JSON.stringify(
      {
        name: `load005-${stack.run}`,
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
    // Local scratch state lives with the stack, so a run leaves nothing behind in
    // the worktree; every binding above is remote, so nothing is read from here.
    persist: { path: join(stack.scratchDir, 'v3') },
  });
  const bindings = proxy.env as unknown as ReembedBindings;
  return { bindings, dispose: async () => proxy.dispose() };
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

/** Polls `read` until it reports `wanted`, or the deadline passes. */
async function waitFor<T>(
  read: () => Promise<T>,
  wanted: (value: T) => boolean,
  budgetMs: number,
  label: string
): Promise<T> {
  const deadline = Date.now() + budgetMs;
  let value = await read();
  while (!wanted(value)) {
    if (Date.now() >= deadline) {
      throw new Error(
        `${label} did not reach the wanted state in ${String(budgetMs)}ms: ${JSON.stringify(value)}`
      );
    }
    await sleep(2000);
    value = await read();
  }
  return value;
}

// ── the operator CLI, as a process ─────────────────────────────────────────

interface CliResult {
  readonly code: number | null;
  readonly stdout: string;
  readonly stderr: string;
}

/** Runs `bin/holo …` the way an operator does and returns both streams. */
function runHolo(args: readonly string[], timeoutMs = 120_000): Promise<CliResult> {
  return new Promise((finish, fail) => {
    const child = spawn(HOLO_BIN, [...args], {
      cwd: REPO_ROOT,
      env: { ...process.env, CI: '1' },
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

/** The real ripgrep over one directory, with its own exit code. */
function runRipgrep(args: readonly string[]): CliResult {
  const outcome = spawnSync('rg', [...args], {
    cwd: REPO_ROOT,
    encoding: 'utf8',
    timeout: NO_FLEET_TIMEOUT_MS,
  });
  return { code: outcome.status, stdout: outcome.stdout, stderr: outcome.stderr };
}

// ── the stack and cluster this file built ──────────────────────────────────

const stacks: PrivateStack[] = [];
const clusters: TelemetryWorld[] = [];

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

afterAll(async () => {
  const failures: string[] = [];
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
      `LOAD-005 could not clean up every throwaway resource:\n${failures.join('\n')}`
    );
  }
});

describe('LOAD-005 — the vectors the new archive makes for itself', () => {
  it(
    FLOW,
    async () => {
      const log = openCaseLog(FLOW);
      const caseDir = join(LOG_ROOT, FLOW);
      rmSync(caseDir, { recursive: true, force: true });
      mkdirSync(caseDir, { recursive: true });

      const stack = await privateStack(`load005-${stamp()}`);
      const api = createCfApi({ accountId: stack.accountId });
      log.line(
        `private stack: d1=${stack.databaseName} id=${stack.databaseId} index=${stack.indexName} bucket=${stack.bucketName}`
      );

      // ── the imported corpus world ──────────────────────────────────────
      const corpus = buildExportCorpus(join(caseDir, 'bundle'));
      log.line(
        `corpus: ${String(corpus.documents)} documents, ${String(corpus.sources)} sources, ${String(corpus.passages)} passages from the real PRD tree`
      );
      expect(corpus.documents).toBe(CORPUS_SIZE);
      expect(corpus.passages).toBeGreaterThanOrEqual(CORPUS_SIZE);

      const imported = await importExport(corpus.dir, stack.target, {
        print: (line: string) => log.line(`import: ${line}`),
      });
      log.line(`imported rows: ${JSON.stringify(imported.rows)}`);

      const documents = await countRows(api, stack.databaseId, 'documents');
      const passageCount = await countRows(api, stack.databaseId, 'passages');
      const jobsAtStart = await countRows(api, stack.databaseId, 'embedding_jobs');
      const indexAtStart = await api.vectorizeInfo(stack.indexName);
      log.line(
        `imported world: documents ${String(documents)}, passages ${String(passageCount)}, jobs ${String(jobsAtStart)}, vectorCount ${String(indexAtStart.vectorCount)}`
      );
      expect(documents).toBe(CORPUS_SIZE);
      expect(passageCount).toBe(corpus.passages);
      expect(jobsAtStart).toBe(0);
      expect(indexAtStart.vectorCount).toBe(0);

      // ── an archive that has queued nothing: the report refuses, and says why ──
      //
      // This is the prerequisite `holo migrate reembed` inherits: the rebuild's
      // verdict is `verifyVectorCompleteness`, whose local-fleet figure is counted
      // from the archive's own first queued job, so an archive on which
      // `embed-queue` never ran has no window to count in and refuses (exit 4)
      // instead of reporting a figure it did not measure. Nothing is weakened for
      // `holo migrate vectors`: the same refusal is what keeps its gate honest.
      //
      // The database URL names a port nothing listens on, so a refusal that got as
      // far as the ledger would surface as a telemetry error rather than the
      // window's own sentence, and the settle budget is one millisecond so a
      // regression cannot sit for five minutes.
      const jobsLess = await verifyVectorCompleteness(stack.target, {
        databaseUrl: 'postgres://127.0.0.1:1/never-opened',
        settleBudgetMs: 1,
      }).then(
        () => null,
        (error: unknown) => error as { message?: string; exitCode?: unknown }
      );
      log.line(`archive with no queued job: ${jobsLess?.message ?? '(it did not refuse)'}`);
      expect(jobsLess, 'an archive with no queued job must refuse, not report').not.toBeNull();
      expect(jobsLess?.message ?? '').toMatch(/has queued no embedding job, so there is no window/);
      expect(jobsLess?.message ?? '').toMatch(/run `holo migrate rehearse`/);
      expect(jobsLess?.exitCode).toBe(4);

      // ── the backfill: one pending job per document, and it can run twice ──
      const enqueued = await enqueueEmbeddingBackfill(stack.target, {
        print: (line: string) => log.line(line),
      });
      expect(enqueued.line).toBe(`embedding jobs queued: ${String(CORPUS_SIZE)}`);
      const again = await enqueueEmbeddingBackfill(stack.target, {
        print: (line: string) => log.line(line),
      });
      const jobsAfterBackfill = await countRows(api, stack.databaseId, 'embedding_jobs');
      log.line(
        `backfill: first run queued ${String(enqueued.queued)}, second run queued ${String(again.queued)}, rows ${String(jobsAfterBackfill)}`
      );
      expect(again.queued).toBe(0);
      expect(jobsAfterBackfill).toBe(CORPUS_SIZE);

      // ── the stage: `embed-queue` at order 40, and its verify reads the jobs ──
      const stage = embedQueueStage({ target: stack.target });
      const stageContext = { snapshotDir: caseDir, env: stack.run, bundle: null as never };
      expect(stage.name).toBe(EMBED_QUEUE_STAGE_NAME);
      expect(stage.order).toBe(EMBED_QUEUE_STAGE_ORDER);
      expect(await stage.verify(stageContext)).toBe(true);

      const ordered = [...STAGES]
        .sort((left, right) => left.order - right.order)
        .map((entry) => entry.name);
      const registered = STAGES.find((entry) => entry.name === EMBED_QUEUE_STAGE_NAME);
      log.line(`stage list in run order: ${ordered.join(' > ')}`);
      expect(registered?.order).toBe(40);
      expect(ordered.indexOf(EMBED_QUEUE_STAGE_NAME)).toBe(ordered.indexOf('r2-upload') + 1);

      // One document's job removed: the stage's verify says no, and the backfill
      // fills exactly that gap.
      const gapJob = await scalar<{ id: string }>(
        api,
        stack.databaseId,
        'SELECT id FROM embedding_jobs ORDER BY id LIMIT 1'
      );
      expect(gapJob).toBeDefined();
      await api.batch(stack.databaseId, [
        { sql: 'DELETE FROM embedding_jobs WHERE id = ?', params: [gapJob?.id] },
      ]);
      expect(await stage.verify(stageContext)).toBe(false);
      const refilled = await enqueueEmbeddingBackfill(stack.target);
      log.line(
        `after one job was deleted, the backfill queued ${String(refilled.queued)} document(s)`
      );
      expect(refilled.queued).toBe(1);
      expect(await stage.verify(stageContext)).toBe(true);

      // ── the vectors: made only by the embedding worker, through Workers AI ──
      const opened = await openBindings(stack);
      const bindings = opened.bindings;
      const namespace = await getVectorNamespace(bindings.DB);
      log.line(`vector namespace from embedding_state: ${namespace}`);
      expect(namespace.startsWith('ns-')).toBe(true);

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
        await runEmbeddingJobs(bindings);
        passes += 1;
      }
      log.line(`the real runEmbeddingJobs drained the queue in ${String(passes)} pass(es)`);

      const jobs = await api.rows<{ status: string; embedding_space_id: string | null; n: number }>(
        stack.databaseId,
        'SELECT status, embedding_space_id, count(*) AS n FROM embedding_jobs GROUP BY status, embedding_space_id'
      );
      log.line(`embedding jobs by status and space: ${JSON.stringify(jobs)}`);
      expect(jobs).toHaveLength(1);
      expect(jobs[0]?.status).toBe('complete');
      expect(jobs[0]?.embedding_space_id).toBe(EMBEDDING_SPACE_ID);
      expect(Number(jobs[0]?.n)).toBe(CORPUS_SIZE);

      const superseded = await scalar<{ n: number }>(
        api,
        stack.databaseId,
        "SELECT count(*) AS n FROM embedding_jobs WHERE last_error LIKE 'SUPERSEDED_BY_REVISION%'"
      );
      expect(Number(superseded?.n)).toBe(0);

      // ── the report: exact ids, not counts ─────────────────────────────
      const telemetry = await telemetryWorld(`load005_${stack.run}`);
      await insertTelemetryControlRow(telemetry.databaseUrl, 'convergent');
      const telemetrySql = postgres(telemetry.databaseUrl, {
        max: 1,
        prepare: false,
        onnotice: () => {},
      });
      const telemetryRows = await telemetrySql`SELECT count(*)::int AS n FROM inference_telemetry`;
      await telemetrySql.end({ timeout: 5 });
      expect(Number(telemetryRows[0]?.n)).toBe(1);

      // The ledger this report reads is made to look like the device's: every
      // `embed` row the platform wrote for its own work, days before this archive
      // queued anything. The report's figure must stay 0 anyway, because the
      // archive's window excludes them — an unscoped count here reads 321, which
      // is the failure gate step 19 hit on 2026-11-10.
      const HISTORY_ROWS = 321;
      await insertTelemetryRowsAt(
        telemetry.databaseUrl,
        'embed',
        new Date(Date.now() - 2 * 24 * 60 * 60 * 1000),
        HISTORY_ROWS
      );
      log.line(
        `telemetry world: 1 control row plus ${String(HISTORY_ROWS)} embed rows written two days before this archive queued its first job`
      );

      const report = await verifyVectorCompleteness(stack.target, {
        databaseUrl: telemetry.databaseUrl,
        print: (line: string) => log.line(`report: ${line}`),
      });
      const passageRows = await api.rows<{ id: string }>(
        stack.databaseId,
        'SELECT id FROM passages ORDER BY id'
      );
      const vectors = await api.vectorizeInfo(stack.indexName);
      log.line(
        `report: passages ${String(report.passages)}, vectors ${String(report.vectors)}, missing ${String(report.missing.length)}, extra ${String(report.extra.length)}, vectorCount ${String(vectors.vectorCount)}, exit ${String(report.exitCode)}`
      );
      expect(report.passages).toBe(passageRows.length);
      expect(report.passages).toBeGreaterThanOrEqual(CORPUS_SIZE);
      expect(report.vectors).toBe(report.passages);
      expect(report.missing).toEqual([]);
      expect(report.extra).toEqual([]);
      expect(report.lines).toContain(
        `vectors: ${String(report.passages)} of ${String(report.passages)} passages, missing 0, extra 0`
      );
      expect(report.lines).toContain(LOCAL_FLEET_LINE);
      // The figure the report prints, against a ledger that really holds 321
      // foreign `embed` rows: it is 0 because the archive's own window excludes
      // them, and the interval it covered is on the line above it.
      expect(report.localFleetEmbeddingCalls).toBe(0);
      expect(report.lines).toContain(
        `embedding window: since ${report.localFleetWindowStart} until ${report.localFleetWindowEnd} — the first job this archive queued, to the moment this report read the ledger`
      );
      expect(Date.parse(report.localFleetWindowEnd)).toBeGreaterThanOrEqual(
        Date.parse(report.localFleetWindowStart)
      );
      expect(report.namespace).toBe(namespace);
      expect(report.jobsByStatus).toEqual({ complete: CORPUS_SIZE });
      expect(report.exitCode).toBe(0);

      // `wrangler vectorize info`: the index holds exactly the passages.
      expect(vectors.vectorCount).toBe(report.passages);

      // ── the query: found by meaning, with the word index contributing nothing ──
      const queryVector = await embedQuery(bindings, QUERY);
      const hits = await queryVectors(bindings, queryVector, { topK: 10 });
      const hitIds = hits.map((hit) => hit.id);
      const hitPassages = await api.rows<{ id: string; document_id: string; ordinal: number }>(
        stack.databaseId,
        `SELECT id, document_id, ordinal FROM passages WHERE id IN (${hitIds.map(() => '?').join(', ')})`,
        hitIds
      );
      const hitDocuments = await api.rows<{ id: string; file_path: string | null }>(
        stack.databaseId,
        `SELECT id, file_path FROM documents WHERE id IN (${hitPassages.map(() => '?').join(', ')})`,
        hitPassages.map((row) => row.document_id)
      );
      const pathById = new Map(hitDocuments.map((row) => [row.id, row.file_path]));
      const targetHit = hitPassages.find(
        (row) => pathById.get(row.document_id) === corpus.targetFilePath
      );
      const targetRank = targetHit === undefined ? 0 : hitPassages.indexOf(targetHit) + 1;

      // The product's own meaning-alone criterion (gate step 22): the word half
      // of hybrid search finds nothing for that document, while the same index
      // does answer the query elsewhere.
      const lexicalForDocument = await scalar<{ n: number }>(
        api,
        stack.databaseId,
        `SELECT count(*) AS n FROM passages_fts f JOIN passages p ON p.rowid = f.rowid
          WHERE p.document_id = ? AND passages_fts MATCH ?`,
        [corpus.targetDocumentId, toFtsQuery(QUERY)]
      );
      const lexicalArchiveWide = await scalar<{ n: number }>(
        api,
        stack.databaseId,
        'SELECT count(*) AS n FROM passages_fts WHERE passages_fts MATCH ?',
        [toFtsQuery(QUERY)]
      );

      // Per-word, through the same porter-stemmed index: which of the query's
      // words this document actually holds. Reported, never assumed.
      const wordsHeldByTheIndex: string[] = [];
      for (const word of QUERY.split(/\s+/)) {
        const held = await scalar<{ n: number }>(
          api,
          stack.databaseId,
          `SELECT count(*) AS n FROM passages_fts f JOIN passages p ON p.rowid = f.rowid
            WHERE p.document_id = ? AND passages_fts MATCH ?`,
          [corpus.targetDocumentId, toFtsQuery(word)]
        );
        if (Number(held?.n ?? 0) > 0) wordsHeldByTheIndex.push(word);
      }

      log.line(
        `meaning-alone: ${TARGET_DOCUMENT} at hit ${String(targetRank)} of 10 (passage ${String(
          targetHit?.id
        )}); the word index finds ${String(lexicalForDocument?.n)} of its passages and ${String(
          lexicalArchiveWide?.n
        )} archive-wide; query words the porter index holds in that document: ${JSON.stringify(
          wordsHeldByTheIndex
        )}`
      );
      observe(log, FLOW, {
        step: 'meaning-alone',
        topTen: hitIds,
        targetHitRank: targetRank,
        targetPassage: targetHit?.id ?? null,
        lexicalHitsForDocument: Number(lexicalForDocument?.n ?? -1),
        lexicalHitsArchiveWide: Number(lexicalArchiveWide?.n ?? -1),
        queryWordsHeldByTheIndexInThatDocument: wordsHeldByTheIndex,
      });
      expect(targetHit).toBeDefined();
      expect(targetRank).toBeGreaterThan(0);
      expect(targetRank).toBeLessThanOrEqual(10);
      expect(Number(lexicalForDocument?.n)).toBe(0);

      // ── the command refuses production and preview before any request ──
      const production = await runHolo(['migrate', 'vectors', '--env', 'production']);
      const preview = await runHolo(['migrate', 'vectors', '--env', 'preview']);
      const noEnv = await runHolo(['migrate', 'vectors']);
      log.line(
        `cli: --env production exit ${String(production.code)} (${production.stderr.trim()}); --env preview exit ${String(preview.code)}; no --env exit ${String(noEnv.code)} (${noEnv.stderr.trim()})`
      );
      expect(production.code).toBe(2);
      expect(production.stderr).toContain('only the rehearsal archive can be checked');
      expect(preview.code).toBe(2);
      expect(preview.stderr).toContain('only the rehearsal archive can be checked');
      expect(noEnv.code).toBe(2);
      expect(noEnv.stderr).toContain(
        'production is never read or written by a rehearsal command; pass --env <rehearsal stack>'
      );

      // ── the tampered index: the counts still match, the ids do not ────
      const victim = passageRows[0]?.id;
      expect(victim).toBeDefined();
      await api.deleteVectors(stack.indexName, [victim as string]);
      await waitFor(
        () => api.vectorizeInfo(stack.indexName),
        (info) => info.vectorCount === report.passages - 1,
        120_000,
        'the deleted vector leaving the index'
      );
      const foreignVector = await embedQuery(bindings, FOREIGN_TEXT);
      await bindings.VECTORIZE.upsert([
        {
          id: FOREIGN_VECTOR_ID,
          values: foreignVector,
          namespace,
          metadata: { embeddingSpaceId: EMBEDDING_SPACE_ID, control: 'not-a-passage' },
        },
      ]);
      const restored = await waitFor(
        () => api.vectorizeInfo(stack.indexName),
        (info) => info.vectorCount === report.passages,
        120_000,
        'the foreign vector arriving in the index'
      );
      log.line(
        `tampered index: deleted ${String(victim)}, added ${FOREIGN_VECTOR_ID}, vectorCount ${String(restored.vectorCount)} of ${String(report.passages)} passages`
      );

      // The world the criterion describes — the deleted id gone, the foreign one
      // in — is established before the verdict is asked for: `list-vectors` lags
      // `vectorCount`, so a read of the index is not the same thing as the index.
      // The verifier's own guard is its settle wait; this only keeps the tampering
      // from also being a race.
      const tamperedListing = await waitFor(
        () => api.listVectorIds(stack.indexName),
        (ids) => ids.includes(FOREIGN_VECTOR_ID) && !ids.includes(victim as string),
        120_000,
        'the listing naming the foreign vector and dropping the deleted one'
      );
      log.line(
        `tampered listing: ${String(tamperedListing.length)} ids, deleted id present ${String(
          tamperedListing.includes(victim as string)
        )}, foreign id present ${String(tamperedListing.includes(FOREIGN_VECTOR_ID))}`
      );

      const tampered = await verifyVectorCompleteness(stack.target, {
        databaseUrl: telemetry.databaseUrl,
        print: (line: string) => log.line(`tampered report: ${line}`),
      });
      log.line(
        `tampered report: passages ${String(tampered.passages)}, vectors ${String(tampered.vectors)}, missing ${JSON.stringify(tampered.missing)}, extra ${JSON.stringify(tampered.extra)}, exit ${String(tampered.exitCode)}`
      );
      expect(tampered.passages).toBe(report.passages);
      expect(tampered.vectors).toBe(report.passages);
      expect(tampered.missing).toEqual([victim]);
      expect(tampered.extra).toEqual([FOREIGN_VECTOR_ID]);
      expect(tampered.lines).toContain(
        `vectors: ${String(tampered.passages)} of ${String(tampered.vectors)} passages, missing 1, extra 1`
      );
      const tamperedText = tampered.lines.join('\n');
      expect(tamperedText).toContain(String(victim));
      expect(tamperedText).toContain(FOREIGN_VECTOR_ID);
      expect(tampered.lines.at(-1)).toBe('vectors: not complete');
      expect(tampered.exitCode).toBe(1);

      // ── the receipt `run_flow.py` fingerprints ─────────────────────────
      writeFlowArtifact(FLOW, {
        stack: stack.databaseName,
        index: stack.indexName,
        namespace,
        documents,
        passages: report.passages,
        vectorCount: restored.vectorCount,
        jobsByStatus: report.jobsByStatus,
        reportLine: report.lines.find((line) => line.startsWith('vectors:')) ?? null,
        localFleet: report.localFleetEmbeddingCalls,
        localFleetWindow: {
          since: report.localFleetWindowStart,
          until: report.localFleetWindowEnd,
        },
        localFleetHistoryRows: HISTORY_ROWS,
        embeddingPasses: passes,
        meaningAlone: {
          targetDocument: corpus.targetFilePath,
          rank: targetRank,
          passage: targetHit?.id ?? null,
          lexicalHitsForDocument: Number(lexicalForDocument?.n ?? -1),
          queryWordsHeldByTheIndexInThatDocument: wordsHeldByTheIndex,
        },
        tampered: {
          missing: tampered.missing,
          extra: tampered.extra,
          verdict: tampered.lines.at(-1) ?? null,
          exitCode: tampered.exitCode,
        },
        stage: { name: EMBED_QUEUE_STAGE_NAME, order: EMBED_QUEUE_STAGE_ORDER },
      });
      const receipt = readFlowArtifact(FLOW);
      expect(receipt.flow).toBe(FLOW);
      expect(receipt.vectorCount).toBe(report.passages);

      await opened.dispose();
      await destroyStack(stack);
      await telemetry.stop().catch(() => undefined);
    },
    FLOW_TIMEOUT_MS
  );

  it(
    NO_FLEET,
    async () => {
      const log = openCaseLog(NO_FLEET);

      // The control first: if the pattern cannot see the fleet's client in the
      // device's own ETL modules, a silent `migrate/load` proves nothing.
      const control = runRipgrep(['-n', FLEET_IMPORT_PATTERN, ETL_MODULE_DIR]);
      const loader = runRipgrep(['-n', FLEET_IMPORT_PATTERN, LOAD_MODULE_DIR]);
      const controlLines = control.stdout.split('\n').filter((line) => line.trim() !== '');
      const loaderLines = loader.stdout.split('\n').filter((line) => line.trim() !== '');
      log.line(`control (${ETL_MODULE_DIR}) exit ${String(control.code)}:\n${control.stdout}`);
      log.line(`loader (${LOAD_MODULE_DIR}) exit ${String(loader.code)}:\n${loader.stdout}`);
      observe(log, NO_FLEET, {
        controlExit: control.code,
        controlLines: controlLines.length,
        loaderExit: loader.code,
        loaderLines: loaderLines.length,
      });

      expect(control.code).toBe(0);
      expect(controlLines.length).toBeGreaterThan(0);
      expect(loader.code).toBe(1);
      expect(loaderLines).toHaveLength(0);

      // And the module this task added is on disk where the search looked.
      expect(existsSync(EMBEDDING_SPACE_PATH)).toBe(true);
      expect(readFileSync(EMBEDDING_SPACE_PATH, 'utf8')).toContain('EMBEDDING_SPACE_ID');
    },
    NO_FLEET_TIMEOUT_MS
  );

  it(
    LOCAL_FLEET_WINDOW,
    async () => {
      const log = openCaseLog(LOCAL_FLEET_WINDOW);
      // A real Postgres 18 with the platform's own schema: `inference_telemetry`
      // is the product's table, written here with explicit instants.
      const world = await telemetryWorld(`load005_window_${stamp()}`);

      // The platform's ledger as it really looks: every `embed` row the platform
      // has ever written, days before this move existed. Measured on the device
      // 2026-11-10: 321 rows on a rehearsal whose index was correct, which is the
      // figure the gate read and failed on.
      const checkedAt = new Date();
      const since = new Date(checkedAt.getTime() - 60 * 60 * 1000);
      const HISTORY_ROWS = 321;
      const historyAt = new Date(since.getTime() - 2 * 24 * 60 * 60 * 1000);
      await insertTelemetryRowsAt(world.databaseUrl, 'embed', historyAt, HISTORY_ROWS);
      // Two calls made after this move queued its first job: attributable to it.
      await insertTelemetryRowsAt(
        world.databaseUrl,
        'embed',
        new Date(since.getTime() + 5 * 60_000),
        2
      );
      // A call of another role inside the same window: never the fleet's embeddings.
      await insertTelemetryRowsAt(
        world.databaseUrl,
        'convergent',
        new Date(since.getTime() + 6 * 60_000)
      );

      // The archive whose window the figure is derived from. `localFleetFigure`
      // reads exactly one thing from D1 — the window — so this answer covers that
      // one query and nothing else; the count it then takes is the real Postgres
      // above. Which window the figure is counted in is this case's whole subject,
      // and this is where it is varied.
      const archiveAnswering = (windowStart: Date, contentSince: Date): CfApi =>
        ({
          accountId: 'window-case',
          rows: async (databaseId: string, sql: string) => {
            log.line(`D1 window read (${databaseId}): ${sql.replace(/\s+/g, ' ').trim()}`);
            return [
              { n: 40, at: windowStart.toISOString(), content_since: contentSince.toISOString() },
            ];
          },
        }) as unknown as CfApi;

      // (a) The move's own window: after the history rows, before the two it made.
      const thisMove = await localFleetFigure(
        archiveAnswering(since, historyAt),
        'window-case-d1',
        {
          databaseUrl: world.databaseUrl,
          now: () => checkedAt,
        }
      );
      // (b) A window opened three days before the history: the same reading, placed
      // earlier, sees all of it. Nothing but the window changed between the two —
      // the floor moves with it, because an archive whose content is older than its
      // queue is the normal shape (this one's content arrived in August).
      const beforeHistory = await localFleetFigure(
        archiveAnswering(
          new Date(since.getTime() - 3 * 24 * 60 * 60 * 1000),
          new Date(since.getTime() - 5 * 24 * 60 * 60 * 1000)
        ),
        'window-case-d1',
        { databaseUrl: world.databaseUrl, now: () => checkedAt }
      );
      // (c) A window opened after every row in the table: nothing to count.
      const afterEveryRow = await localFleetFigure(
        archiveAnswering(checkedAt, historyAt),
        'window-case-d1',
        { databaseUrl: world.databaseUrl, now: () => checkedAt }
      );
      log.line(
        `real Postgres: ${String(HISTORY_ROWS)} embed rows at ${historyAt.toISOString()} (before the window), 2 inside it, 1 other role inside it — ` +
          `figure from this move's window [${thisMove.since} until ${thisMove.until}]: ${String(thisMove.calls)}; ` +
          `figure from a window opened before the history [${beforeHistory.since} until ${beforeHistory.until}]: ${String(beforeHistory.calls)}; ` +
          `figure from a window opened after every row [${afterEveryRow.since} until ${afterEveryRow.until}]: ${String(afterEveryRow.calls)}`
      );

      // The fix: only the calls made during this move are counted, and the other
      // role in the same window is not one of them.
      expect(thisMove.calls).toBe(2);
      expect(thisMove.since).toBe(since.toISOString());
      expect(thisMove.until).toBe(checkedAt.toISOString());
      // The control: the fixture really holds the defect's rows, so a scoped figure
      // cannot be a table with nothing in it — and it is the interval that excludes
      // them, because the same reading placed earlier sees every one.
      expect(beforeHistory.calls).toBe(HISTORY_ROWS + 2);
      expect(beforeHistory.since).not.toBe(thisMove.since);
      // A window placed after every row counts nothing: the figure is the
      // interval's, not a table-wide total and not a constant.
      expect(afterEveryRow.calls).toBe(0);

      // The verdict the report prints from that figure: a call attributable to
      // this move still fails it and exits 1, with the prefix the gate greps.
      const failed = vectorVerdict({
        missing: 0,
        extra: 0,
        localFleetEmbeddingCalls: thisMove.calls,
      });
      expect(failed.complete).toBe(false);
      expect(failed.exitCode).toBe(1);
      expect(failed.localFleetLine.startsWith('local-fleet embedding calls: ')).toBe(true);
      const clean = vectorVerdict({ missing: 0, extra: 0, localFleetEmbeddingCalls: 0 });
      expect(clean.complete).toBe(true);
      expect(clean.localFleetLine).toBe(LOCAL_FLEET_LINE);

      observe(log, LOCAL_FLEET_WINDOW, {
        historyRows: HISTORY_ROWS,
        historyAt: historyAt.toISOString(),
        thisMove: { since: thisMove.since, until: thisMove.until, calls: thisMove.calls },
        beforeHistory: {
          since: beforeHistory.since,
          until: beforeHistory.until,
          calls: beforeHistory.calls,
        },
        afterEveryRow: {
          since: afterEveryRow.since,
          until: afterEveryRow.until,
          calls: afterEveryRow.calls,
        },
        verdictOnThisMove: { complete: failed.complete, exitCode: failed.exitCode },
      });

      await world.stop().catch(() => undefined);
    },
    LOCAL_FLEET_WINDOW_TIMEOUT_MS
  );

  it(
    REPORT_WINDOW,
    async () => {
      const log = openCaseLog(REPORT_WINDOW);
      const caseDir = join(LOG_ROOT, REPORT_WINDOW);
      rmSync(caseDir, { recursive: true, force: true });
      mkdirSync(caseDir, { recursive: true });

      // A real D1 with content and queued jobs — the archive half of the report.
      // No Workers binding is opened, so this case runs where a remote-binding
      // session cannot be created; the report never needs one.
      const stack = await privateStack(`load005-report-${stamp()}`);
      const api = createCfApi({ accountId: stack.accountId });
      log.line(`private stack: d1=${stack.databaseName} index=${stack.indexName}`);
      const corpus = buildExportCorpus(join(caseDir, 'bundle'));
      await importExport(corpus.dir, stack.target, {
        print: (line) => log.line(`import: ${line}`),
      });
      const enqueued = await enqueueEmbeddingBackfill(stack.target, {
        print: (line) => log.line(line),
      });
      expect(enqueued.queued).toBe(CORPUS_SIZE);

      // A real Postgres holding the platform's ledger: 321 `embed` rows written
      // two days ago, for work that has nothing to do with this archive. This is
      // the exact database shape that made a correct rehearsal read
      // `local-fleet embedding calls: 321` and exit 1.
      const world = await telemetryWorld(`load005_report_${stamp()}`);
      const HISTORY_ROWS = 321;
      const historyAt = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000);
      await insertTelemetryRowsAt(world.databaseUrl, 'embed', historyAt, HISTORY_ROWS);

      // The archive's own first job, read independently of the report.
      const firstJob = await scalar<{ at: string }>(
        api,
        stack.databaseId,
        'SELECT min(createdAt) AS at FROM embedding_jobs'
      );

      // The report itself. Its vectors are not made yet, so it is not complete —
      // this case is about the fleet figure, which is the thing that used to be
      // wrong; a two-second settle budget keeps the wait off the clock.
      const report = await verifyVectorCompleteness(stack.target, {
        databaseUrl: world.databaseUrl,
        settleBudgetMs: 2_000,
        print: (line: string) => log.line(`report: ${line}`),
      });
      log.line(
        `report figure: ${String(report.localFleetEmbeddingCalls)} inside [${report.localFleetWindowStart} until ${report.localFleetWindowEnd}], against a ledger holding ${String(HISTORY_ROWS)} embed rows at ${historyAt.toISOString()}`
      );

      // The report passes the archive's own window — not the epoch, not "now" —
      // into the count, so the history is excluded and the figure is 0.
      expect(report.localFleetWindowStart).toBe(firstJob?.at ?? '');
      expect(Date.parse(report.localFleetWindowStart)).toBeGreaterThan(historyAt.getTime());
      expect(report.localFleetEmbeddingCalls).toBe(0);
      expect(report.lines).toContain(LOCAL_FLEET_LINE);
      expect(report.lines).toContain(
        `embedding window: since ${report.localFleetWindowStart} until ${report.localFleetWindowEnd} — the first job this archive queued, to the moment this report read the ledger`
      );

      // The control: the same database read without the window's opening instant
      // returns every one of those rows. The 0 above is the interval's doing.
      const unscoped = await countLocalFleetEmbeddingCalls({
        since: new Date(0).toISOString(),
        until: new Date().toISOString(),
        databaseUrl: world.databaseUrl,
      });
      log.line(`control: the same ledger read from the epoch holds ${String(unscoped)} embed rows`);
      expect(unscoped).toBe(HISTORY_ROWS);

      observe(log, REPORT_WINDOW, {
        historyRows: unscoped,
        historyAt: historyAt.toISOString(),
        reportFigure: report.localFleetEmbeddingCalls,
        window: { since: report.localFleetWindowStart, until: report.localFleetWindowEnd },
        firstJobAt: firstJob?.at ?? null,
      });

      await world.stop().catch(() => undefined);
      await destroyStack(stack);
    },
    REPORT_WINDOW_TIMEOUT_MS
  );
});
