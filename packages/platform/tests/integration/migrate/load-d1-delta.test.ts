/**
 * LOAD-003 — a later change set into the rehearsal archive, timed, and only the
 * changed documents queued for re-embedding.
 *
 * Three cases, each driving real services:
 *
 * - `LOAD-DELTA-APPLY` loads a 40-document export into a private D1 through
 *   LOAD-002's loader, then applies a second export of the same 42 files where 3
 *   documents gained a paragraph, 2 documents are new and 35 are untouched, and
 *   reads the destination back: 42 documents, the 3 edited at revision 2 holding
 *   the new body, their old passage ids in `vector_tombstones`, exactly 5 pending
 *   embedding jobs (3 at revision 2, 2 at revision 1), and every untouched
 *   document's `updated_at` byte-identical to what it held before the run.
 * - `LOAD-DELTA-APPLY-TITLE-ONLY` applies an export whose only difference from the
 *   loaded one is one document's `title` and `updated_at` — the door's
 *   `UPDATE_DOCUMENT_TITLE_SQL` path, which moves no passage and no revision. The
 *   document must reach revision 2 holding every passage its export states, with no
 *   tombstone, because a change that restates the passage ids the destination
 *   already holds must not retire them.
 * - `LOAD-DELTA-TIMING` applies the identical 40-document export to a loaded
 *   archive and asserts the delta prints `delta: 0 documents changed, 0 documents
 *   new` with `statementsSent` 0 — no statement at all — then applies the
 *   42-document export and reads a per-table summary whose `seconds`,
 *   `rowsPerSecond` and `rows` are all above zero for documents, sources and
 *   passages.
 *
 * Everything is real: the exports are written by MOVE-011's `writeBundle` from 40
 * real markdown files under `.spec/prds/archive-fulcrum-split/`, their passages are
 * cut by the archive's own `chunkDocument`, the rows land in a throwaway D1 through
 * the LOAD-001 REST client, and the delta is driven in a real child process on the
 * platform's own runtime so the `delta:` line is real stdout. Nothing is mocked and
 * nothing is skipped: without `PLATFORM_IT=1` each case throws its named refusal, so
 * an unset gate is a failed task rather than a green no-op.
 *
 * Document ids, source ids, passage ids and timestamps are all derived from each
 * file's relative path (and, for a passage, its ordinal and text), so the same file
 * yields the same rows in both exports. That is what makes "35 untouched" a real
 * measurement: an untouched document's rows are byte-identical between the two
 * exports, so any write to them is the delta's own doing.
 *
 * Run (worktree root):
 *   PLATFORM_IT=1 pnpm vitest run --project integration \
 *     packages/platform/tests/integration/migrate/load-d1-delta.test.ts \
 *     -t "LOAD-DELTA-APPLY"
 */
import { type ChildProcess, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  appendFileSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';
import { chunkDocument } from '../../../../archive/src/ingest/chunk.ts';
import { type BundleTableRows, writeBundle } from '../../../src/migrate/bundle.ts';
import { type CfApi, createCfApi } from '../../../src/migrate/load/cf-api.ts';
import {
  DELTA_LINE_PREFIX,
  DELTA_SUMMARY_PREFIX,
  type DeltaReport,
} from '../../../src/migrate/load/d1-delta.ts';
import { importExport } from '../../../src/migrate/load/d1-import.ts';
import { createPrivateStack, type PrivateStack } from './harness/private-stack.ts';

const HERE = dirname(fileURLToPath(import.meta.url));
/** This file → migrate → integration → tests → platform → repo root. */
const REPO_ROOT = resolve(HERE, '../../../../..');
/** The real PRD tree the corpus is cut from. */
const PRD_ROOT = join(REPO_ROOT, '.spec', 'prds', 'archive-fulcrum-split');
/** The module the child process drives. */
const DELTA_MODULE = join(
  REPO_ROOT,
  'packages',
  'platform',
  'src',
  'migrate',
  'load',
  'd1-delta.ts'
);
/** The real D1 client the child wraps, so every statement sent is witnessed. */
const CF_API_MODULE = join(
  REPO_ROOT,
  'packages',
  'platform',
  'src',
  'migrate',
  'load',
  'cf-api.ts'
);
/** Where this task's per-case logs live. */
const LOG_ROOT = join(REPO_ROOT, '.tmp', 'LOAD-003');

const PLATFORM_IT = process.env.PLATFORM_IT === '1';
/** The runtime the platform package's own CLI runs on. */
const BUN = process.env.BUN_BIN ?? 'bun';

/** How many real markdown files the first export is cut from. */
const CORPUS_SIZE = 40;
/** How many of those files the second export edits. */
const EDITED_COUNT = 3;
/** Which positions of the 40-document corpus are edited. */
const EDITED_POSITIONS = [4, 17, 31] as const;
/** How many further files the second export adds. */
const EXTRA_COUNT = 2;
/** The paragraph an edited document gains. It is what the changed body holds. */
const DELTA_PARAGRAPH =
  'Appended after the snapshot by the delta proof: a later change set reached the door.';
/** The three untouched documents whose `updated_at` the case watches by id. */
const WATCHED_UNTOUCHED = 3;
/** The corpus position whose `title` the title-only export moves. */
const RETITLED_POSITION = 11;
/** How far a title edit moves `updated_at`, in seconds past the first save. */
const RETITLE_OFFSET_SECONDS = 7_200;

const GATE_REFUSAL =
  'LOAD-003 requires PLATFORM_IT=1: these cases build a real private Cloudflare stack, load real rows into a real D1 and must be evidence, never a skip';

interface RunResult {
  code: number | null;
  signal: NodeJS.Signals | null;
  stdout: string;
  stderr: string;
}

interface Runner {
  child: ChildProcess;
  done: Promise<RunResult>;
}

// ── the case log ───────────────────────────────────────────────────────────

interface CaseLog {
  line(text: string): void;
  row(key: string, value: string): void;
}

/**
 * Opens one case's two files and clears every earlier run of the same case, so an
 * old read-back can never be mistaken for this run's.
 */
function openCaseLog(name: string): CaseLog {
  mkdirSync(LOG_ROOT, { recursive: true });
  const logPath = join(LOG_ROOT, `${name}.log`);
  const rowsPath = join(LOG_ROOT, `${name}.case-log.tsv`);
  const header = `# LOAD-003 ${name} — ${new Date().toISOString()}\n`;
  writeFileSync(logPath, header, 'utf8');
  writeFileSync(rowsPath, header, 'utf8');
  return {
    line: (text: string) => appendFileSync(logPath, `${text}\n`, 'utf8'),
    row: (key: string, value: string) => appendFileSync(rowsPath, `${key}\t${value}\n`, 'utf8'),
  };
}

// ── ids and timestamps, derived so both exports differ only where they should ─

function sha256(text: string | Buffer): string {
  return createHash('sha256').update(text).digest('hex');
}

/** A stable UUID-shaped id: the same seed always yields the same id. */
function uuidFrom(seed: string): string {
  const hex = sha256(seed);
  const variant = ((Number.parseInt(hex[16] ?? '0', 16) & 0x3) | 0x8).toString(16);
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    `4${hex.slice(13, 16)}`,
    `${variant}${hex.slice(17, 20)}`,
    hex.slice(20, 32),
  ].join('-');
}

/** A stable ISO-8601 instant: the same seed (and offset) always yields the same one. */
function stableIso(seed: string, offsetSeconds = 0): string {
  const hex = sha256(seed).slice(0, 8);
  const seconds = Number(BigInt(`0x${hex}`) % 915_000n) + offsetSeconds;
  return new Date(Date.UTC(2026, 0, 1) + seconds * 1000).toISOString();
}

// ── the export corpus ──────────────────────────────────────────────────────

interface CorpusFile {
  readonly file: string;
  readonly text: string;
}

/** Every non-empty real markdown file under the PRD tree, in one stable order. */
function markdownFiles(): CorpusFile[] {
  const found = readdirSync(PRD_ROOT, { recursive: true, encoding: 'utf8' })
    .filter((entry) => entry.endsWith('.md'))
    .map((entry) => join(PRD_ROOT, entry))
    .sort();
  const files: CorpusFile[] = [];
  for (const file of found) {
    const text = readFileSync(file, 'utf8');
    if (text.trim() === '') continue;
    files.push({ file, text });
  }
  return files;
}

interface ExportOptions {
  /** Positions of the 40-document corpus whose body gains a paragraph. */
  readonly edits?: readonly number[];
  /** How many further files the export adds as new documents. */
  readonly extra?: number;
  /**
   * Positions of the 40-document corpus whose document `title` moves while the
   * body and every passage row stay as the store already holds them: the shape the
   * door leaves behind `UPDATE_DOCUMENT_TITLE_SQL`
   * (`packages/archive/src/door/tools/documents.ts:200`), which writes `title` and
   * `updated_at` and touches no passage and no revision.
   */
  readonly retitles?: readonly number[];
}

/** One row as the bundle holds it. */
type ExportRow = Readonly<Record<string, unknown>>;

interface Export {
  readonly dir: string;
  /** Every document id in this export, in corpus order. */
  readonly documentIds: readonly string[];
  readonly editedIds: readonly string[];
  readonly retitledIds: readonly string[];
  readonly newIds: readonly string[];
  readonly untouchedIds: readonly string[];
  /** Each document's row as the export states it. */
  readonly documentRows: ReadonlyMap<string, ExportRow>;
  /** Each document's passage rows as the export states them, in ordinal order. */
  readonly passageRows: ReadonlyMap<string, readonly ExportRow[]>;
  readonly passages: number;
  readonly rows: Readonly<Record<string, number>>;
}

/**
 * Writes one export in `dir` through MOVE-011's writer, from real markdown and the
 * archive's real chunker, in the D1 column shapes of migration 0001.
 *
 * Ids and timestamps come from each file's relative path, the passage id also from
 * its ordinal and text, so two exports of the same files differ only in the rows the
 * case says they should: an edited document's body, `updated_at` and passages, or a
 * retitled document's `title` and `updated_at` alone.
 */
function buildExport(dir: string, options: ExportOptions = {}): Export {
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });

  const available = markdownFiles();
  const wanted = CORPUS_SIZE + (options.extra ?? 0);
  if (available.length < wanted) {
    throw new Error(
      `the export needs ${String(wanted)} non-empty markdown files under ${PRD_ROOT}, found ${String(available.length)}`
    );
  }

  const documents: Record<string, unknown>[] = [];
  const sources: Record<string, unknown>[] = [];
  const passages: Record<string, unknown>[] = [];
  const documentIds: string[] = [];
  const editedIds: string[] = [];
  const retitledIds: string[] = [];
  const newIds: string[] = [];
  const untouchedIds: string[] = [];
  const documentRows = new Map<string, ExportRow>();
  const passageRows = new Map<string, ExportRow[]>();

  available.slice(0, wanted).forEach((entry, position) => {
    const path = relative(PRD_ROOT, entry.file).split(sep).join('/');
    const edited = position < CORPUS_SIZE && (options.edits ?? []).includes(position);
    const retitled = position < CORPUS_SIZE && (options.retitles ?? []).includes(position);
    const isNew = position >= CORPUS_SIZE;
    const heading = /^#\s+(.+)$/m.exec(entry.text);
    const title = heading?.[1]?.trim() ?? `Document ${String(position + 1)}`;
    // A title edit names the document and nothing else, so the export's passages are
    // the rows the store already holds: cut from the same text, under the title they
    // were cut with, with the ids they already carry. `sources` is held as the store
    // has it for the same reason a source row is outside this function's identity:
    // it carries no `updated_at`, so its id alone decides whether it is written.
    const documentTitle = retitled ? `${title} (retitled)` : title;
    const content = edited
      ? `${entry.text}\n\n## Delta revision\n\n${DELTA_PARAGRAPH}\n`
      : entry.text;
    const documentId = uuidFrom(`doc:${path}`);
    const sourceId = uuidFrom(`source:${path}`);
    const createdAt = stableIso(`doc:${path}`);
    // Only an edit or a title edit moves `updated_at`; a new document's first save
    // sets both it and `created_at`.
    const updatedAt = edited
      ? stableIso(`doc:${path}`, 3_600)
      : retitled
        ? stableIso(`doc:${path}`, RETITLE_OFFSET_SECONDS)
        : createdAt;

    const documentRow: Record<string, unknown> = {
      id: documentId,
      legacy_convex_id: null,
      title: documentTitle,
      content,
      category: 'prd',
      file_path: path,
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
      updated_at: updatedAt,
      created_at: createdAt,
      writer_client_id: null,
      last_editor_client_id: null,
    };
    documents.push(documentRow);
    documentRows.set(documentId, documentRow);

    sources.push({
      id: sourceId,
      legacy_convex_id: null,
      source_kind: 'document',
      document_id: documentId,
      content_hash: sha256(`source:${path}`),
      title,
      url: null,
      metadata_json: null,
      normalized_text: null,
      retrieved_at: null,
      source_domain: null,
      provenance_group: null,
      self_sourced: 1,
      created_at: createdAt,
    });

    const owned: Record<string, unknown>[] = [];
    for (const chunk of chunkDocument(content, { title })) {
      const passageRow: Record<string, unknown> = {
        // The old system mints a fresh id per inserted chunk, so an edit that
        // replaced a document's passages replaced their ids too: the `edit`
        // generation is what makes the second export's passages for an edited
        // document a disjoint set from the first export's. A title edit inserts no
        // chunk, so a retitled document keeps its `original` generation.
        id: uuidFrom(
          `passage:${path}:${edited ? 'edit' : 'original'}:${String(chunk.ordinal)}:${sha256(chunk.text)}`
        ),
        legacy_convex_id: null,
        source_id: sourceId,
        document_id: documentId,
        ordinal: chunk.ordinal,
        text: chunk.text,
        token_count: chunk.tokenCount,
        situating_header: chunk.situatingHeader,
        metadata_json: null,
        created_at: createdAt,
      };
      passages.push(passageRow);
      owned.push(passageRow);
    }
    passageRows.set(documentId, owned);

    documentIds.push(documentId);
    if (edited) editedIds.push(documentId);
    else if (retitled) retitledIds.push(documentId);
    else if (isNew) newIds.push(documentId);
    else untouchedIds.push(documentId);
  });

  const rows: BundleTableRows = {
    documents,
    sources,
    passages,
    file_objects: [],
    document_assets: [],
  };
  writeBundle(dir, { taken_at: '2026-11-02T00:00:00.000Z', rows });

  return {
    dir,
    documentIds,
    editedIds,
    retitledIds,
    newIds,
    untouchedIds,
    documentRows,
    passageRows,
    passages: passages.length,
    rows: {
      documents: documents.length,
      sources: sources.length,
      passages: passages.length,
      file_objects: 0,
      document_assets: 0,
    },
  };
}

// ── the child process that runs the delta ──────────────────────────────────

/**
 * Writes the runner the child executes: it imports the real modules by relative
 * path (this scratch directory has no `node_modules` of its own, so a bare
 * specifier would not resolve) and lets the delta print its own lines to stdout.
 *
 * The runner also **witnesses** the statements the delta sends. It wraps the real
 * D1 client in a proxy that records every `batch()` — the only path a statement
 * has to Cloudflare — and prints the record after the delta's own lines. That is
 * what makes "the no-change run sends nothing" and "the rows reported are the rows
 * sent" observations of the client, not the delta's word about itself: a delta
 * that reports `statementsSent` `0` while writing, or that counts rows it planned
 * instead of rows it sent, prints a trace that contradicts its own summary and the
 * case fails. Long parameter values are clipped in the trace — every id is short,
 * so the clipped trace still names every row the run wrote.
 */
function writeRunner(caseDir: string): string {
  mkdirSync(caseDir, { recursive: true });
  const file = join(caseDir, 'delta-runner.ts');
  const specifier = (absolute: string): string => {
    const relativeModule = relative(caseDir, absolute).split(sep).join('/');
    return relativeModule.startsWith('.') ? relativeModule : `./${relativeModule}`;
  };
  const source = [
    `import { createCfApi } from ${JSON.stringify(specifier(CF_API_MODULE))};`,
    `import { applyDelta } from ${JSON.stringify(specifier(DELTA_MODULE))};`,
    '',
    'const TRACE_VALUE_CHARS = 120;',
    'const clip = (value) =>',
    "  typeof value === 'string' && value.length > TRACE_VALUE_CHARS",
    '    ? `${value.slice(0, TRACE_VALUE_CHARS)}…`',
    '    : value;',
    '',
    'const args = process.argv.slice(2);',
    'const bundleDir = args[0];',
    'const accountId = args[1];',
    'const databaseId = args[2];',
    'const databaseName = args[3];',
    'const ready =',
    '  bundleDir !== undefined &&',
    '  accountId !== undefined &&',
    '  databaseId !== undefined &&',
    '  databaseName !== undefined;',
    'if (!ready) {',
    "  process.stdout.write('runner: expected <bundle> <account> <database-id> <database-name>\\n');",
    '  process.exitCode = 2;',
    '} else {',
    '  const inner = createCfApi({ accountId });',
    '  const sent = [];',
    '  let batches = 0;',
    '  const api = {',
    '    ...inner,',
    '    async batch(targetDatabase, statements) {',
    '      await inner.batch(targetDatabase, statements);',
    '      batches += 1;',
    '      for (const statement of statements) {',
    '        sent.push({ sql: statement.sql, params: [...(statement.params ?? [])].map(clip) });',
    '      }',
    '    },',
    '  };',
    '  try {',
    '    await applyDelta(',
    '      bundleDir,',
    '      { label: databaseName, accountId, databaseId, databaseName },',
    '      { api }',
    '    );',
    '    process.stdout.write(`sent: ${batches} batches, ${sent.length} statements\\n`);',
    '    process.stdout.write(`trace: ${JSON.stringify(sent)}\\n`);',
    '    process.exitCode = 0;',
    '  } catch (error) {',
    '    const message = error instanceof Error ? error.message : String(error);',
    '    process.stdout.write(`${message}\\n`);',
    '    const requested = error instanceof Error ? (error as { exitCode?: unknown }).exitCode : undefined;',
    '    process.exitCode = typeof requested === "number" ? requested : 1;',
    '  }',
    '}',
    '',
  ].join('\n');
  writeFileSync(file, source, 'utf8');
  return file;
}

function runDelta(runner: string, cwd: string, args: readonly string[]): Runner {
  const child = spawn(BUN, [runner, ...args], {
    cwd,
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
  const done = new Promise<RunResult>((finish, fail) => {
    child.on('error', (error) => {
      fail(
        new Error(
          `the delta could not be started with ${BUN}: ${error.message}. ` +
            'The platform package is run by bun (see bin/holo); set BUN_BIN to its path.'
        )
      );
    });
    child.on('close', (code, signal) => {
      finish({ code, signal, stdout, stderr });
    });
  });
  return { child, done };
}

/** Both streams of a finished run, as one text. */
function outputOf(result: RunResult): string {
  return `${result.stdout}${result.stderr}`;
}

/** The one `delta:` line the run printed. */
function deltaLineOf(result: RunResult): string {
  const line = result.stdout.split('\n').find((entry) => entry.startsWith(DELTA_LINE_PREFIX));
  if (line === undefined) {
    throw new Error(`the run printed no '${DELTA_LINE_PREFIX}' line:\n${outputOf(result)}`);
  }
  return line.trimEnd();
}

/** The summary the run printed, parsed. */
function summaryOf(result: RunResult): DeltaReport {
  const line = result.stdout.split('\n').find((entry) => entry.startsWith(DELTA_SUMMARY_PREFIX));
  if (line === undefined) {
    throw new Error(`the run printed no '${DELTA_SUMMARY_PREFIX}' line:\n${outputOf(result)}`);
  }
  return JSON.parse(line.slice(DELTA_SUMMARY_PREFIX.length)) as DeltaReport;
}

// ── the statements the client witnessed ────────────────────────────────────

/** One statement the delta sent, as the proxy recorded it. */
interface SentStatement {
  readonly sql: string;
  readonly params: readonly unknown[];
}

const SENT_PREFIX = 'sent: ';
const TRACE_PREFIX = 'trace: ';

function lineStartingWith(result: RunResult, prefix: string): string {
  const line = result.stdout.split('\n').find((entry) => entry.startsWith(prefix));
  if (line === undefined) {
    throw new Error(`the run printed no '${prefix}' line:\n${outputOf(result)}`);
  }
  return line.slice(prefix.length).trim();
}

/** Every statement the run sent through the client, in send order. */
function statementsOf(result: RunResult): SentStatement[] {
  return JSON.parse(lineStartingWith(result, TRACE_PREFIX)) as SentStatement[];
}

/** The `sent:` line, as the proxy counted it: batches and statements. */
function sentCountsOf(result: RunResult): { batches: number; statements: number } {
  const match = /^(\d+) batches, (\d+) statements$/.exec(lineStartingWith(result, SENT_PREFIX));
  if (match === null) {
    throw new Error(
      `the run's '${SENT_PREFIX}' line is not '<n> batches, <n> statements': ${outputOf(result)}`
    );
  }
  return { batches: Number(match[1]), statements: Number(match[2]) };
}

/** The table one statement writes to, read out of its own SQL. */
const STATEMENT_TARGET = /(?:INSERT\s+INTO|DELETE\s+FROM|UPDATE)\s+([A-Za-z_][A-Za-z0-9_]*)/i;

function tableOf(statement: SentStatement): string | undefined {
  return STATEMENT_TARGET.exec(statement.sql)?.[1]?.toLowerCase();
}

/** Every statement that writes to one table. */
function statementsFor(statements: readonly SentStatement[], table: string): SentStatement[] {
  return statements.filter((statement) => tableOf(statement) === table);
}

/** Every statement that inserts one row into one table. */
function insertsFor(statements: readonly SentStatement[], table: string): SentStatement[] {
  return statements.filter(
    (statement) => tableOf(statement) === table && /^INSERT\b/i.test(statement.sql.trim())
  );
}

// ── the destination reads ──────────────────────────────────────────────────

async function countRows(api: CfApi, databaseId: string, table: string): Promise<number> {
  const rows = await api.rows<{ n: number }>(databaseId, `SELECT count(*) AS n FROM ${table}`);
  return Number(rows[0]?.n ?? -1);
}

async function scalar(api: CfApi, databaseId: string, sql: string, params: unknown[] = []) {
  const rows = await api.rows<Record<string, unknown>>(databaseId, sql, params);
  return rows[0];
}

interface DocumentState {
  readonly id: string;
  readonly revision: number;
  readonly title: string | null;
  readonly updatedAt: string | null;
  readonly content: string | null;
  readonly writer: string | null;
}

async function documentsById(api: CfApi, databaseId: string): Promise<Map<string, DocumentState>> {
  const rows = await api.rows<Record<string, unknown>>(
    databaseId,
    'SELECT id, revision, title, updated_at, content, writer_client_id FROM documents'
  );
  const map = new Map<string, DocumentState>();
  for (const row of rows) {
    map.set(String(row.id), {
      id: String(row.id),
      revision: Number(row.revision),
      title: row.title === null ? null : String(row.title),
      updatedAt: row.updated_at === null ? null : String(row.updated_at),
      content: row.content === null ? null : String(row.content),
      writer: row.writer_client_id === null ? null : String(row.writer_client_id),
    });
  }
  return map;
}

/** Every passage id the destination holds, grouped by document. */
async function passagesByDocument(
  api: CfApi,
  databaseId: string
): Promise<Map<string, Set<string>>> {
  const rows = await api.rows<Record<string, unknown>>(
    databaseId,
    'SELECT id, document_id FROM passages'
  );
  const map = new Map<string, Set<string>>();
  for (const row of rows) {
    const documentId = String(row.document_id);
    const ids = map.get(documentId) ?? new Set<string>();
    ids.add(String(row.id));
    map.set(documentId, ids);
  }
  return map;
}

interface JobRow {
  readonly documentId: string;
  readonly documentRevision: number;
  readonly status: string;
  readonly spaceId: string | null;
  readonly spaceRevision: string | null;
}

async function jobs(api: CfApi, databaseId: string): Promise<JobRow[]> {
  const rows = await api.rows<Record<string, unknown>>(
    databaseId,
    'SELECT documentId, documentRevision, status, embeddingSpaceId, embeddingSpaceRevision FROM embedding_jobs ORDER BY documentId'
  );
  return rows.map((row) => ({
    documentId: String(row.documentId),
    documentRevision: Number(row.documentRevision),
    status: String(row.status),
    spaceId: row.embeddingSpaceId === null ? null : String(row.embeddingSpaceId),
    spaceRevision: row.embeddingSpaceRevision === null ? null : String(row.embeddingSpaceRevision),
  }));
}

// ── the stacks this file built ─────────────────────────────────────────────

const stacks: PrivateStack[] = [];

async function privateStack(runId: string): Promise<PrivateStack> {
  const stack = await createPrivateStack(runId);
  stacks.push(stack);
  return stack;
}

/** Destroys one stack now, and forgets it so `afterAll` does not repeat the work. */
async function destroyStack(stack: PrivateStack): Promise<void> {
  const index = stacks.indexOf(stack);
  if (index >= 0) stacks.splice(index, 1);
  await stack.destroy();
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
  if (failures.length > 0) {
    throw new Error(`LOAD-003 could not delete every throwaway stack:\n${failures.join('\n')}`);
  }
});

/** A run id as a resource-name suffix: a Cloudflare name never holds a dot. */
function stamp(): string {
  return `${String(process.pid).slice(-4)}-${Date.now().toString(36).slice(-4)}`;
}

/**
 * Builds `imported_corpus_world`: a private stack with the 40-document export
 * loaded through LOAD-002's own entry function, and no embedding job queued.
 */
async function importedCorpusWorld(
  log: CaseLog,
  caseDir: string
): Promise<{ stack: PrivateStack; api: CfApi; first: Export }> {
  const stack = await privateStack(`load003-${stamp()}`);
  log.line(
    `private stack: d1=${stack.databaseName} id=${stack.databaseId} index=${stack.indexName} bucket=${stack.bucketName}`
  );
  log.row('stack.databaseName', stack.databaseName);

  const api = createCfApi({ accountId: stack.accountId });
  const first = buildExport(join(caseDir, 'export-40'));
  log.line(
    `export 40: ${String(first.rows.documents)} documents, ${String(first.rows.sources)} sources, ${String(first.passages)} passages`
  );
  log.row('export40.documents', String(first.rows.documents));
  log.row('export40.sources', String(first.rows.sources));
  log.row('export40.passages', String(first.passages));
  expect(first.documentIds).toHaveLength(CORPUS_SIZE);

  await importExport(first.dir, stack.target);

  // The fixture, read back: 40 documents, every passage indexed, no job, no vector.
  const documents = await countRows(api, stack.databaseId, 'documents');
  const sources = await countRows(api, stack.databaseId, 'sources');
  const passageRows = await countRows(api, stack.databaseId, 'passages');
  const jobRows = await countRows(api, stack.databaseId, 'embedding_jobs');
  const vectors = await api.vectorizeInfo(stack.indexName);
  log.line(
    `imported: ${String(documents)} documents, ${String(sources)} sources, ${String(passageRows)} passages, ` +
      `${String(jobRows)} jobs, ${String(vectors.vectorCount)} vectors`
  );
  log.row('imported.documents', String(documents));
  log.row('imported.sources', String(sources));
  log.row('imported.passages', String(passageRows));
  log.row('imported.jobs', String(jobRows));
  log.row('imported.vectorCount', String(vectors.vectorCount));
  expect(documents).toBe(CORPUS_SIZE);
  expect(sources).toBe(CORPUS_SIZE);
  expect(passageRows).toBe(first.passages);
  expect(jobRows).toBe(0);
  expect(vectors.vectorCount).toBe(0);

  const indexed = await scalar(
    api,
    stack.databaseId,
    "SELECT count(*) AS n FROM passages_fts WHERE passages_fts MATCH 'archive'"
  );
  log.line(`passages_fts MATCH 'archive': ${String(indexed?.n)} hit(s)`);
  log.row('imported.ftsHits', String(indexed?.n));
  expect(Number(indexed?.n)).toBeGreaterThan(0);

  return { stack, api, first };
}

describe('LOAD-003 — a later change set into the rehearsal D1', () => {
  it('LOAD-DELTA-APPLY', async () => {
    if (!PLATFORM_IT) throw new Error(GATE_REFUSAL);
    const log = openCaseLog('LOAD-DELTA-APPLY');
    const caseDir = join(LOG_ROOT, 'LOAD-DELTA-APPLY');
    rmSync(caseDir, { recursive: true, force: true });
    mkdirSync(caseDir, { recursive: true });

    const { stack, api } = await importedCorpusWorld(log, caseDir);

    // The second export: 3 edited, 2 new, 35 untouched. It is written from the same
    // files as the first, so the 35 untouched documents' rows are byte-identical.
    const second = buildExport(join(caseDir, 'export-42'), {
      edits: EDITED_POSITIONS,
      extra: EXTRA_COUNT,
    });
    log.line(
      `export 42: ${String(second.rows.documents)} documents, ${String(second.rows.sources)} sources, ` +
        `${String(second.passages)} passages (edited ${String(second.editedIds.length)}, new ${String(second.newIds.length)}, ` +
        `untouched ${String(second.untouchedIds.length)})`
    );
    log.row('export42.documents', String(second.rows.documents));
    log.row('export42.passages', String(second.passages));
    log.row('export42.edited', String(second.editedIds.length));
    log.row('export42.new', String(second.newIds.length));
    log.row('export42.untouched', String(second.untouchedIds.length));
    expect(second.rows.documents).toBe(CORPUS_SIZE + EXTRA_COUNT);
    expect(second.editedIds).toHaveLength(EDITED_COUNT);
    expect(second.newIds).toHaveLength(EXTRA_COUNT);
    expect(second.untouchedIds).toHaveLength(CORPUS_SIZE - EDITED_COUNT);

    // Before the delta: the untouched documents' `updated_at`, and the passage ids
    // the 3 to-be-edited documents hold (they are what the tombstone trigger must
    // record).
    const before = await documentsById(api, stack.databaseId);
    const passagesBefore = await passagesByDocument(api, stack.databaseId);
    const watched = second.untouchedIds.slice(0, WATCHED_UNTOUCHED);
    const watchedBefore = new Map<string, string | null>();
    for (const id of watched) watchedBefore.set(id, before.get(id)?.updatedAt ?? null);
    const untouchedBefore = new Map<string, string | null>();
    for (const id of second.untouchedIds)
      untouchedBefore.set(id, before.get(id)?.updatedAt ?? null);

    // The old passage ids of the 3 edited documents: the exact set the edit retires.
    const editedOldPassages = new Map<string, Set<string>>();
    for (const id of second.editedIds) {
      editedOldPassages.set(id, new Set(passagesBefore.get(id) ?? []));
    }
    const editedOldPassageCount = [...editedOldPassages.values()].reduce(
      (total, ids) => total + ids.size,
      0
    );
    log.line(
      `edited documents ${second.editedIds.join(', ')} hold ${String(editedOldPassageCount)} passage(s) before the edit`
    );
    log.row(
      'before.watched',
      watched.map((id) => `${id}=${String(watchedBefore.get(id))}`).join(' ')
    );
    log.row('before.editedPassages', String(editedOldPassageCount));
    for (const id of watched) {
      log.line(`untouched ${id} updated_at before: ${String(watchedBefore.get(id))}`);
    }
    expect(editedOldPassageCount).toBeGreaterThan(0);

    // The delta itself, in a real child process on the platform's runtime.
    const runner = writeRunner(caseDir);
    const run = runDelta(runner, caseDir, [
      second.dir,
      stack.accountId,
      stack.databaseId,
      stack.databaseName,
    ]);
    const result = await run.done;
    log.line(`delta stdout:\n${result.stdout}`);
    log.line(`delta stderr:\n${result.stderr}`);
    log.line(`delta exit ${String(result.code)}`);
    log.row('delta.exit', String(result.code));
    expect(result.code).toBe(0);

    const deltaLine = deltaLineOf(result);
    log.line(`delta line: ${deltaLine}`);
    log.row('delta.line', deltaLine);

    // TC-1 — 42 documents.
    const documentsAfter = await countRows(api, stack.databaseId, 'documents');
    log.line(`documents after the delta: ${String(documentsAfter)}`);
    log.row('after.documents', String(documentsAfter));
    expect(documentsAfter).toBe(CORPUS_SIZE + EXTRA_COUNT);

    // TC-2 — the 3 edited documents at revision 2, holding the new body.
    const after = await documentsById(api, stack.databaseId);
    const revised = await api.rows<Record<string, unknown>>(
      stack.databaseId,
      'SELECT id, revision FROM documents WHERE revision > 1 ORDER BY id'
    );
    log.line(
      `documents above revision 1: ${revised.map((row) => `${String(row.id)}=${String(row.revision)}`).join(', ')}`
    );
    log.row(
      'after.revised',
      revised.map((row) => `${String(row.id)}=${String(row.revision)}`).join(' ')
    );
    expect(revised).toHaveLength(EDITED_COUNT);
    for (const id of second.editedIds) {
      const row = after.get(id);
      log.line(`edited ${id}: revision ${String(row?.revision)} writer ${String(row?.writer)}`);
      log.row(`edited.${id}`, `revision=${String(row?.revision)} writer=${String(row?.writer)}`);
      expect(row?.revision).toBe(2);
      expect(row?.content).toContain(DELTA_PARAGRAPH);
      // The boundary contract: a changed document names no writer.
      expect(row?.writer).toBeNull();
    }

    // TC-3 — the old passage ids are tombstoned, none of the new ones is.
    const tombstoned = await api.rows<Record<string, unknown>>(
      stack.databaseId,
      'SELECT passage_id FROM vector_tombstones ORDER BY passage_id'
    );
    const tombstoneIds = new Set(tombstoned.map((row) => String(row.passage_id)));
    log.line(`vector_tombstones: ${String(tombstoneIds.size)} rows`);
    log.row('after.tombstones', String(tombstoneIds.size));
    expect(tombstoneIds.size).toBe(editedOldPassageCount);
    const expectedTombstones = new Set<string>();
    for (const ids of editedOldPassages.values()) for (const id of ids) expectedTombstones.add(id);
    expect([...tombstoneIds].sort()).toEqual([...expectedTombstones].sort());

    // The new passages are in place and none of them was tombstoned.
    const passagesAfter = await passagesByDocument(api, stack.databaseId);
    const editedNow = second.editedIds.reduce(
      (total, id) => total + new Set(passagesAfter.get(id) ?? []).size,
      0
    );
    log.line(
      `passages after the delta: ${String(passagesAfter.size)} documents carry one; the 3 edited documents hold ${String(editedNow)}`
    );
    log.row(
      'after.passages',
      String([...passagesAfter.values()].reduce((n, ids) => n + ids.size, 0))
    );
    log.row('after.editedPassages', String(editedNow));
    for (const id of second.editedIds) {
      const now = passagesAfter.get(id) ?? new Set<string>();
      const old = editedOldPassages.get(id) ?? new Set<string>();
      expect(now.size).toBeGreaterThan(0);
      for (const passageId of now) expect(expectedTombstones.has(passageId)).toBe(false);
      // A retired id no longer holds a row.
      for (const passageId of old) expect(now.has(passageId)).toBe(false);
    }

    // TC-4, TC-5 — exactly 5 pending jobs, 3 at revision 2 and 2 at revision 1.
    const jobRows = await jobs(api, stack.databaseId);
    log.line(
      `embedding_jobs: ${jobRows.map((job) => `${job.documentId}@${String(job.documentRevision)}:${job.status}`).join(', ')}`
    );
    log.row('after.jobs', String(jobRows.length));
    log.row(
      'after.jobDetail',
      jobRows
        .map((job) => `${job.documentId}@${String(job.documentRevision)}/${job.status}`)
        .join(' ')
    );
    expect(jobRows).toHaveLength(EDITED_COUNT + EXTRA_COUNT);
    for (const job of jobRows) {
      expect(job.status).toBe('pending');
      // The door's job shape: no space id, revision `unassigned`.
      expect(job.spaceId).toBeNull();
      expect(job.spaceRevision).toBe('unassigned');
    }
    const editedJobs = jobRows.filter((job) => second.editedIds.includes(job.documentId));
    const newJobs = jobRows.filter((job) => second.newIds.includes(job.documentId));
    expect(editedJobs).toHaveLength(EDITED_COUNT);
    expect(newJobs).toHaveLength(EXTRA_COUNT);
    for (const job of editedJobs) expect(job.documentRevision).toBe(2);
    for (const job of newJobs) expect(job.documentRevision).toBe(1);
    // No job names an untouched document.
    for (const id of second.untouchedIds) {
      expect(jobRows.some((job) => job.documentId === id)).toBe(false);
    }

    // TC-6 — the untouched rows keep `updated_at` byte for byte.
    const watchedAfter = new Map<string, string | null>();
    for (const id of watched) watchedAfter.set(id, after.get(id)?.updatedAt ?? null);
    log.line(
      `watched updated_at: ${watched.map((id) => `${id} ${String(watchedBefore.get(id))} → ${String(watchedAfter.get(id))}`).join(' | ')}`
    );
    log.row(
      'after.watched',
      watched.map((id) => `${id}=${String(watchedAfter.get(id))}`).join(' ')
    );
    for (const id of watched) expect(watchedAfter.get(id)).toBe(watchedBefore.get(id));
    // And every one of the 35, not just the three watched above.
    for (const id of second.untouchedIds) {
      expect(after.get(id)?.updatedAt).toBe(untouchedBefore.get(id));
      expect(after.get(id)?.revision).toBe(1);
    }

    // The delta removes no vector: the worker drains the tombstones, not this task.
    const vectorsAfter = await api.vectorizeInfo(stack.indexName);
    log.line(`vectorize after the delta: ${String(vectorsAfter.vectorCount)} vector(s)`);
    log.row('after.vectorCount', String(vectorsAfter.vectorCount));
    expect(vectorsAfter.vectorCount).toBe(0);

    // The line the run printed is the change set the destination shows.
    expect(deltaLine).toBe(
      `${DELTA_LINE_PREFIX}${String(EDITED_COUNT)} documents changed, ${String(EXTRA_COUNT)} documents new`
    );

    // ── what the client witnessed, not what the summary claims ──────────────
    //
    // A read-back can only say the destination looks right; it cannot say the run
    // avoided touching a row that already matched. The proxy watched every
    // statement, so the run's own work is visible: it wrote through the injected
    // client, every document statement names one of the 5 rows the change set
    // owns, no statement names any of the 35 untouched documents, and exactly one
    // job is sent per changed or new document at that document's new revision.
    const sent = statementsOf(result);
    const sentCounts = sentCountsOf(result);
    log.line(
      `observed: ${String(sentCounts.batches)} batch(es), ${String(sent.length)} statement(s) — summary says ${String(summaryOf(result).statementsSent)}`
    );
    log.row('observed.statements', String(sent.length));
    log.row('observed.batches', String(sentCounts.batches));
    expect(sent.length).toBeGreaterThan(0);
    expect(sentCounts.statements).toBe(sent.length);
    expect(summaryOf(result).statementsSent).toBe(sent.length);

    const owned = new Set<string>([...second.editedIds, ...second.newIds]);
    const documentStatements = statementsFor(sent, 'documents');
    const named = new Set<string>();
    for (const statement of documentStatements) {
      const ids = [...owned, ...second.untouchedIds].filter((id) => statement.params.includes(id));
      // One row per statement, and never an untouched one.
      expect(ids).toHaveLength(1);
      named.add(ids[0] as string);
      log.line(`documents statement: ${statement.sql.slice(0, 96)} → ${String(ids[0])}`);
    }
    log.row('observed.documentIds', [...named].join(' '));
    expect([...named].sort()).toEqual([...owned].sort());

    // No statement of any kind names an untouched document.
    for (const statement of sent) {
      for (const id of second.untouchedIds) {
        expect(statement.params.includes(id)).toBe(false);
      }
    }

    // Exactly one job statement per changed or new document, at its new revision.
    const jobStatements = statementsFor(sent, 'embedding_jobs');
    log.line(
      `job statements: ${jobStatements.map((statement) => `${String(statement.params[1])}@${String(statement.params[2])}`).join(', ')}`
    );
    expect(jobStatements).toHaveLength(EDITED_COUNT + EXTRA_COUNT);
    for (const statement of jobStatements) {
      const documentId = String(statement.params[1]);
      const revision = Number(statement.params[2]);
      const expectedRevision = second.editedIds.includes(documentId) ? 2 : 1;
      log.line(
        `job ${documentId}: revision ${String(revision)} (expected ${String(expectedRevision)}), space ${String(statement.params[3])}, space revision ${String(statement.params[4])}`
      );
      expect(revision).toBe(expectedRevision);
      expect(statement.params[3]).toBeNull();
      expect(statement.params[4]).toBe('unassigned');
    }

    // The delta rebuilds no index: the passage triggers maintain `passages_fts`.
    expect(statementsFor(sent, 'passages_fts')).toHaveLength(0);

    await destroyStack(stack);
  }, 900_000);

  /**
   * A change that moves a document's `title` and `updated_at` and no passage: the
   * shape the door leaves behind `UPDATE_DOCUMENT_TITLE_SQL`, which the catch-up
   * copy sees as `changed` while every passage id the export carries is one the
   * destination already holds.
   *
   * The document must reach its new revision holding every passage its export
   * states, and no row may be retired. That is exactly what a delta that deletes
   * every passage a changed document owns and re-inserts only the ids the
   * destination lacked gets wrong: it removes the whole passage set and puts
   * nothing back, so the document sits at revision 2 with no body to search.
   */
  it('LOAD-DELTA-APPLY-TITLE-ONLY', async () => {
    if (!PLATFORM_IT) throw new Error(GATE_REFUSAL);
    const log = openCaseLog('LOAD-DELTA-APPLY-TITLE-ONLY');
    const caseDir = join(LOG_ROOT, 'LOAD-DELTA-APPLY-TITLE-ONLY');
    rmSync(caseDir, { recursive: true, force: true });
    mkdirSync(caseDir, { recursive: true });

    const { stack, api } = await importedCorpusWorld(log, caseDir);
    const passagesLoaded = await countRows(api, stack.databaseId, 'passages');
    log.row('before.passagesTotal', String(passagesLoaded));

    // The later export: the same 40 documents, one of them retitled. Its body and
    // every passage row are what the store already holds.
    const second = buildExport(join(caseDir, 'export-40-retitled'), {
      retitles: [RETITLED_POSITION],
    });
    const retitledId = second.retitledIds[0];
    if (retitledId === undefined) throw new Error('the title-only export retitled no document');
    const exportedDocument = second.documentRows.get(retitledId) ?? {};
    const exportedPassages = second.passageRows.get(retitledId) ?? [];
    log.line(
      `export retitled: ${String(second.rows.documents)} documents, ${String(second.retitledIds.length)} retitled ` +
        `(${retitledId}), carrying ${String(exportedPassages.length)} passage(s)`
    );
    log.row('retitle.documents', String(second.rows.documents));
    log.row('retitle.id', String(retitledId));
    log.row('retitle.exportPassages', String(exportedPassages.length));
    expect(second.rows.documents).toBe(CORPUS_SIZE);
    expect(second.editedIds).toHaveLength(0);
    expect(second.newIds).toHaveLength(0);
    expect(second.retitledIds).toHaveLength(1);
    expect(exportedPassages.length).toBeGreaterThan(0);

    // The trigger, measured: the export asks for no insertion at all, because the
    // destination already holds every passage id it states.
    const before = await documentsById(api, stack.databaseId);
    const passagesBefore = await passagesByDocument(api, stack.databaseId);
    const held = new Set(passagesBefore.get(retitledId) ?? []);
    log.line(`destination holds ${String(held.size)} passage(s) for the retitled document`);
    log.row('before.held', String(held.size));
    expect([...held].sort()).toEqual(exportedPassages.map((row) => String(row.id)).sort());

    const retitledBefore = before.get(retitledId);
    expect(retitledBefore?.revision).toBe(1);
    // The title really moved: this export is not the identical first export.
    expect(retitledBefore?.title).not.toBe(String(exportedDocument.title));
    const othersBefore = new Map<string, DocumentState>();
    for (const [id, state] of before) if (id !== retitledId) othersBefore.set(id, state);
    log.row('before.others', String(othersBefore.size));
    expect(othersBefore.size).toBe(CORPUS_SIZE - 1);

    // The delta itself, in a real child process on the platform's runtime.
    const runner = writeRunner(caseDir);
    const result = await runDelta(runner, caseDir, [
      second.dir,
      stack.accountId,
      stack.databaseId,
      stack.databaseName,
    ]).done;
    log.line(`delta stdout:\n${result.stdout}`);
    log.line(`delta stderr:\n${result.stderr}`);
    log.line(`delta exit ${String(result.code)}`);
    log.row('delta.exit', String(result.code));
    expect(result.code).toBe(0);

    const deltaLine = deltaLineOf(result);
    log.line(`delta line: ${deltaLine}`);
    log.row('delta.line', deltaLine);
    expect(deltaLine).toBe(`${DELTA_LINE_PREFIX}1 documents changed, 0 documents new`);

    // The document reaches revision 2 with the export's title, its body untouched,
    // and no writer named.
    const after = await documentsById(api, stack.databaseId);
    const retitledAfter = after.get(retitledId);
    log.line(
      `retitled document: revision ${String(retitledAfter?.revision)}, title '${String(retitledAfter?.title)}', ` +
        `updated_at ${String(retitledBefore?.updatedAt)} → ${String(retitledAfter?.updatedAt)}`
    );
    log.row('after.revision', String(retitledAfter?.revision));
    log.row('after.title', String(retitledAfter?.title));
    log.row('after.updatedAt', String(retitledAfter?.updatedAt));
    expect(retitledAfter?.revision).toBe(2);
    expect(retitledAfter?.title).toBe(String(exportedDocument.title));
    expect(retitledAfter?.updatedAt).toBe(String(exportedDocument.updated_at));
    expect(retitledAfter?.content).toBe(String(exportedDocument.content));
    expect(retitledAfter?.content).toBe(retitledBefore?.content);
    expect(retitledAfter?.writer).toBeNull();

    // The finding this case exists for: every passage the export states is still
    // there, row for row, and no id was lost.
    const passageRecords = await api.rows<Record<string, unknown>>(
      stack.databaseId,
      'SELECT id, ordinal, text, token_count, situating_header FROM passages WHERE document_id = ? ORDER BY ordinal',
      [retitledId]
    );
    log.line(
      `passages the retitled document holds after the delta: ${String(passageRecords.length)}`
    );
    log.row('after.passages', String(passageRecords.length));
    log.row(
      'after.passageIds',
      passageRecords
        .map((row) => String(row.id))
        .sort()
        .join(' ')
    );
    expect(passageRecords.map((row) => String(row.id)).sort()).toEqual(
      exportedPassages.map((row) => String(row.id)).sort()
    );
    for (const row of passageRecords) {
      const exported = exportedPassages.find((entry) => String(entry.id) === String(row.id));
      expect(exported?.text).toBe(row.text);
      expect(exported?.token_count).toBe(row.token_count);
      expect(exported?.situating_header).toBe(row.situating_header);
      expect(exported?.ordinal).toBe(row.ordinal);
    }

    // Nothing anywhere was retired, so no passage left the table and no tombstone
    // exists for the vector sweep to act on.
    const passagesAfter = await countRows(api, stack.databaseId, 'passages');
    const tombstones = await countRows(api, stack.databaseId, 'vector_tombstones');
    log.line(
      `passages ${String(passagesLoaded)} → ${String(passagesAfter)}; vector_tombstones ${String(tombstones)}`
    );
    log.row('after.passagesTotal', String(passagesAfter));
    log.row('after.tombstones', String(tombstones));
    expect(passagesAfter).toBe(passagesLoaded);
    expect(tombstones).toBe(0);

    // Search still returns the document's body, through the FTS5 index the passage
    // triggers maintain: one real word of the document, matched on the wire.
    const term = /[A-Za-z]{8,}/.exec(String(exportedDocument.content ?? ''))?.[0]?.toLowerCase();
    if (term === undefined) {
      throw new Error('the retitled document holds no 8-letter word to search for');
    }
    const found = await scalar(
      api,
      stack.databaseId,
      'SELECT count(*) AS n FROM passages_fts JOIN passages ON passages.rowid = passages_fts.rowid WHERE passages_fts MATCH ? AND passages.document_id = ?',
      [term, retitledId]
    );
    log.line(`passages_fts MATCH '${term}' for the retitled document: ${String(found?.n)} hit(s)`);
    log.row('after.ftsHits', String(found?.n));
    expect(Number(found?.n)).toBeGreaterThan(0);

    // Every other document is exactly as it was, and the count never moved.
    for (const [id, state] of othersBefore) {
      expect(after.get(id)?.updatedAt).toBe(state.updatedAt);
      expect(after.get(id)?.revision).toBe(state.revision);
    }
    expect(after.size).toBe(CORPUS_SIZE);

    // One pending job, at the document's new revision, in the door's shape.
    const jobRows = await jobs(api, stack.databaseId);
    log.line(
      `embedding_jobs: ${jobRows.map((job) => `${job.documentId}@${String(job.documentRevision)}:${job.status}`).join(', ')}`
    );
    log.row('after.jobs', String(jobRows.length));
    expect(jobRows).toHaveLength(1);
    expect(jobRows[0]?.documentId).toBe(retitledId);
    expect(jobRows[0]?.documentRevision).toBe(2);
    expect(jobRows[0]?.status).toBe('pending');
    expect(jobRows[0]?.spaceId).toBeNull();
    expect(jobRows[0]?.spaceRevision).toBe('unassigned');

    // ── what the client witnessed ───────────────────────────────────────────
    //
    // The read-back cannot say the run avoided a needless delete; the proxy watched
    // every statement, so it can: no DELETE of any kind, no passage or source
    // insert, one document UPDATE naming the retitled row, and no statement naming
    // any of the other 39 documents.
    const sent = statementsOf(result);
    const sentCounts = sentCountsOf(result);
    log.line(
      `observed: ${String(sentCounts.batches)} batch(es), ${String(sent.length)} statement(s) — summary says ${String(summaryOf(result).statementsSent)}`
    );
    log.row('observed.statements', String(sent.length));
    log.row('observed.batches', String(sentCounts.batches));
    expect(sent.length).toBeGreaterThan(0);
    expect(sentCounts.statements).toBe(sent.length);
    expect(summaryOf(result).statementsSent).toBe(sent.length);

    const deletes = sent.filter((statement) => /^DELETE\b/i.test(statement.sql.trim()));
    log.line(`DELETE statements: ${String(deletes.length)}`);
    log.row('observed.deletes', String(deletes.length));
    expect(deletes).toHaveLength(0);
    expect(insertsFor(sent, 'passages')).toHaveLength(0);
    expect(insertsFor(sent, 'sources')).toHaveLength(0);

    const documentStatements = statementsFor(sent, 'documents');
    expect(documentStatements).toHaveLength(1);
    expect(documentStatements[0]?.sql.trim().startsWith('UPDATE')).toBe(true);
    expect(documentStatements[0]?.params).toContain(retitledId);
    for (const [id] of othersBefore) {
      for (const statement of sent) expect(statement.params.includes(id)).toBe(false);
    }

    // The summary describes that same run: one document row written, nothing
    // retired, and a measured window.
    const report = summaryOf(result);
    log.line(`summary: ${JSON.stringify(report)}`);
    log.row('observed.summary', JSON.stringify(report));
    const reported = (table: string): number =>
      report.tables.find((row) => row.table === table)?.rows ?? -1;
    expect(reported('documents')).toBe(1);
    expect(reported('sources')).toBe(0);
    expect(reported('passages')).toBe(0);
    expect(report.seconds).toBeGreaterThan(0);

    await destroyStack(stack);
  }, 900_000);

  it('LOAD-DELTA-TIMING', async () => {
    if (!PLATFORM_IT) throw new Error(GATE_REFUSAL);
    const log = openCaseLog('LOAD-DELTA-TIMING');
    const caseDir = join(LOG_ROOT, 'LOAD-DELTA-TIMING');
    rmSync(caseDir, { recursive: true, force: true });
    mkdirSync(caseDir, { recursive: true });

    const { stack, api, first } = await importedCorpusWorld(log, caseDir);
    const runner = writeRunner(caseDir);
    const args = [first.dir, stack.accountId, stack.databaseId, stack.databaseName];

    // 1. The identical export: nothing changed, and nothing is sent.
    const unchanged = await runDelta(runner, caseDir, args).done;
    log.line(`unchanged stdout:\n${unchanged.stdout}`);
    log.line(`unchanged stderr:\n${unchanged.stderr}`);
    log.line(`unchanged exit ${String(unchanged.code)}`);
    log.row('unchanged.exit', String(unchanged.code));
    expect(unchanged.code).toBe(0);

    // TC-7 — the line itself.
    const unchangedLine = deltaLineOf(unchanged);
    log.line(`unchanged delta line: ${unchangedLine}`);
    log.row('unchanged.line', unchangedLine);
    expect(unchangedLine).toBe(`${DELTA_LINE_PREFIX}0 documents changed, 0 documents new`);

    // TC-8 — no statement is sent at all. The summary says so, and the watched
    // client agrees: zero batches, zero statements.
    const unchangedSummary = summaryOf(unchanged);
    log.line(`unchanged summary: ${JSON.stringify(unchangedSummary)}`);
    log.row('unchanged.summary', JSON.stringify(unchangedSummary));
    expect(unchangedSummary.statementsSent).toBe(0);
    expect(unchangedSummary.documentsChanged).toBe(0);
    expect(unchangedSummary.documentsNew).toBe(0);
    expect(unchangedSummary.seconds).toBe(0);
    for (const table of unchangedSummary.tables) {
      expect(table.rows).toBe(0);
      expect(table.rowsPerSecond).toBe(0);
    }
    const unchangedSent = statementsOf(unchanged);
    const unchangedCounts = sentCountsOf(unchanged);
    log.line(
      `unchanged observed: ${String(unchangedCounts.batches)} batch(es), ${String(unchangedSent.length)} statement(s)`
    );
    log.row('unchanged.statements', String(unchangedSent.length));
    log.row('unchanged.batches', String(unchangedCounts.batches));
    expect(unchangedSent).toHaveLength(0);
    expect(unchangedCounts.batches).toBe(0);
    const stillLoaded = await countRows(api, stack.databaseId, 'documents');
    log.line(`documents after the unchanged run: ${String(stillLoaded)}`);
    log.row('unchanged.documents', String(stillLoaded));
    expect(stillLoaded).toBe(CORPUS_SIZE);

    // The passages the 3 edited documents hold now: the delta retires these, and
    // the summary's passage rows must count them as written.
    const second = buildExport(join(caseDir, 'export-42'), {
      edits: EDITED_POSITIONS,
      extra: EXTRA_COUNT,
    });
    const retired = await scalar(
      api,
      stack.databaseId,
      `SELECT count(*) AS n FROM passages WHERE document_id IN (${second.editedIds.map(() => '?').join(', ')})`,
      [...second.editedIds]
    );
    log.line(`passages the 3 edited documents hold before the delta: ${String(retired?.n)}`);
    log.row('changed.retired', String(retired?.n));
    expect(Number(retired?.n)).toBeGreaterThan(0);

    // 2. The 42-document export: real work, timed per table.
    const changed = await runDelta(runner, caseDir, [
      second.dir,
      stack.accountId,
      stack.databaseId,
      stack.databaseName,
    ]).done;
    log.line(`changed stdout:\n${changed.stdout}`);
    log.line(`changed stderr:\n${changed.stderr}`);
    log.line(`changed exit ${String(changed.code)}`);
    log.row('changed.exit', String(changed.code));
    expect(changed.code).toBe(0);

    const changedSummary = summaryOf(changed);
    log.line(`changed summary: ${JSON.stringify(changedSummary)}`);
    log.row('changed.summary', JSON.stringify(changedSummary));

    // TC-10 — the run took measurable time.
    expect(changedSummary.seconds).toBeGreaterThan(0);
    // TC-9 — each of the three tables reports more than zero rows and a rate.
    for (const table of ['documents', 'sources', 'passages'] as const) {
      const entry = changedSummary.tables.find((row) => row.table === table);
      log.line(
        `${table}: ${String(entry?.rows)} rows in ${String(changedSummary.seconds)}s — ${String(entry?.rowsPerSecond)} rows/s`
      );
      log.row(`changed.${table}.rows`, String(entry?.rows));
      log.row(`changed.${table}.rowsPerSecond`, String(entry?.rowsPerSecond));
      expect(entry).toBeDefined();
      expect(entry?.rows).toBeGreaterThan(0);
      expect(entry?.rowsPerSecond).toBeGreaterThan(0);
    }

    // ── the rates describe statements the client actually sent ──────────────
    //
    // The summary could invent a row count. The proxy saw every statement, so the
    // numbers are checked against the wire: the run wrote through the injected
    // client, `statementsSent` is the number sent, each table's `rows` is the rows
    // those statements write (a `DELETE FROM passages WHERE document_id = ?`
    // retires the count read above), and every rate is that table's rows over the
    // one measured window.
    const changedSent = statementsOf(changed);
    const changedCounts = sentCountsOf(changed);
    log.line(
      `changed observed: ${String(changedCounts.batches)} batch(es), ${String(changedSent.length)} statement(s)`
    );
    log.row('changed.statements', String(changedSent.length));
    log.row('changed.batches', String(changedCounts.batches));
    expect(changedSent.length).toBeGreaterThan(0);
    expect(changedCounts.statements).toBe(changedSent.length);
    expect(changedSummary.statementsSent).toBe(changedSent.length);

    // A document statement is one row whether it inserts or updates; a passage
    // statement is one row only when it inserts (the retire's rows are counted by
    // the read above, not by the statement).
    const documentsSent = statementsFor(changedSent, 'documents').length;
    const sourcesSent = insertsFor(changedSent, 'sources').length;
    const passagesSent = insertsFor(changedSent, 'passages').length;
    const passagesRetired = Number(retired?.n);
    log.line(
      `observed rows: documents ${String(documentsSent)}, sources ${String(sourcesSent)}, passages ${String(passagesSent)} sent + ${String(passagesRetired)} retired`
    );
    const reported = (table: string): number =>
      changedSummary.tables.find((row) => row.table === table)?.rows ?? -1;
    expect(reported('documents')).toBe(documentsSent);
    expect(reported('sources')).toBe(sourcesSent);
    expect(reported('passages')).toBe(passagesSent + passagesRetired);
    // Each rate is that table's rows over the same measured window.
    for (const table of ['documents', 'sources', 'passages'] as const) {
      const entry = changedSummary.tables.find((row) => row.table === table);
      expect(entry?.rowsPerSecond).toBeCloseTo((entry?.rows ?? 0) / changedSummary.seconds, 2);
    }

    // The measured run really wrote: the summary is not a success report over an
    // untouched store.
    const documentsAfter = await countRows(api, stack.databaseId, 'documents');
    const revised = await scalar(
      api,
      stack.databaseId,
      'SELECT count(*) AS n FROM documents WHERE revision > 1'
    );
    log.line(
      `documents after the timed run: ${String(documentsAfter)}; above revision 1: ${String(revised?.n)}`
    );
    log.row('changed.documents', String(documentsAfter));
    log.row('changed.revised', String(revised?.n));
    expect(documentsAfter).toBe(CORPUS_SIZE + EXTRA_COUNT);
    expect(Number(revised?.n)).toBe(EDITED_COUNT);

    await destroyStack(stack);
  }, 900_000);
});
