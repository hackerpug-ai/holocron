/**
 * LOAD-002 — the bundle into the rehearsal D1, in resumable chunks.
 *
 * Three cases, each driving real services:
 *
 * - `LOAD-IMPORT-RESUME` loads a 40-document bundle into a private D1 in a real
 *   child process, SIGKILLs it once some passages are committed, starts it again
 *   on the same bundle, and reads the destination back: exact counts, no repeated
 *   id, a `skipped` line with a chunk count above zero, and the stage registered
 *   at order 20 directly after `export`. It then deletes one document row to prove
 *   the stage's `verify` reads the destination, not its own send counter.
 * - `LOAD-IMPORT-ROW-GUARD` puts 8,323,073 bytes of two-byte characters in one
 *   document body: the loader refuses it by id before any chunk is sent and the
 *   destination stays empty. The same bundle at exactly 8,323,072 bytes loads and
 *   reads back byte for byte.
 * - `LOAD-IMPORT-WRITER-NULL-FTS` loads the 40-document bundle, proves no document
 *   names a creation writer, no tombstone appears, that the loader's own load
 *   printed `passages_fts: rebuilt, integrity-check ok`, and that the full-text
 *   index answers `archive`; then loads a bundle whose `documents.jsonl` line 17
 *   carries `writer_client_id`, which is refused by line number. The case issues
 *   no rebuild of its own, so the index it queries is the one the product built.
 *
 * Everything is real: the bundle is written by MOVE-011's `writeBundle`, its
 * passages are cut by the archive's own `chunkDocument`, and the rows land in a
 * throwaway D1 through the LOAD-001 REST client. Nothing is mocked and nothing is
 * skipped: without `PLATFORM_IT=1` each case throws its named refusal, so an unset
 * gate is a failed task rather than a green no-op.
 *
 * The corpus is 40 real markdown files under `.spec/prds/archive-fulcrum-split/`,
 * plus one content-addressed file object built from the first document's bytes and
 * the `document_assets` row that joins them. The file object is added so the two
 * tables the fixture's prose does not name are still exercised: `document_assets`
 * is the one table whose key is composite, and a table left empty would leave that
 * path unproven.
 *
 * Each case writes its own log to `.tmp/LOAD-002/<case>.log` and
 * `.tmp/LOAD-002/<case>.case-log.tsv`, so the read-backs the evidence gate asks for
 * exist on disk as well as in the runner's output. The logs never hold a
 * credential.
 *
 * Run (worktree root):
 *   PLATFORM_IT=1 pnpm vitest run --project integration \
 *     packages/platform/tests/integration/migrate/load-d1-import.test.ts \
 *     -t "LOAD-IMPORT-RESUME"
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
import { type BundleTableRows, openBundle, writeBundle } from '../../../src/migrate/bundle.ts';
import { type CfApi, createCfApi } from '../../../src/migrate/load/cf-api.ts';
import {
  DEFAULT_CHUNK_BYTES,
  d1ImportStage,
  IMPORT_TABLE_ORDER,
  planChunks,
  readMaxRowBytes,
} from '../../../src/migrate/load/d1-import.ts';
import { STAGES } from '../../../src/migrate/stage-list.ts';
import { createPrivateStack, type PrivateStack } from './harness/private-stack.ts';

const HERE = dirname(fileURLToPath(import.meta.url));
/** This file → migrate → integration → tests → platform → repo root. */
const REPO_ROOT = resolve(HERE, '../../../../..');
/** The real PRD tree the corpus is cut from. */
const PRD_ROOT = join(REPO_ROOT, '.spec', 'prds', 'archive-fulcrum-split');
/** The module the child process drives. */
const IMPORT_MODULE = join(
  REPO_ROOT,
  'packages',
  'platform',
  'src',
  'migrate',
  'load',
  'd1-import.ts'
);
/** Where this task's per-case logs live. */
const LOG_ROOT = join(REPO_ROOT, '.tmp', 'LOAD-002');

const PLATFORM_IT = process.env.PLATFORM_IT === '1';
/** The runtime the platform package's own CLI runs on. */
const BUN = process.env.BUN_BIN ?? 'bun';

/** How many real markdown files the corpus is built from. */
const CORPUS_SIZE = 40;
/** The chunk count the passages table is aimed at in the resume case. */
const RESUME_CHUNK_TARGET = 20;
/** The smallest passages chunk count the resume case can prove a resume with. */
const RESUME_CHUNK_FLOOR = 6;
/** The line in `documents.jsonl` the writer case edits (1-based). */
const WRITER_LINE = 17;
/** The document whose body the row-guard case grows past the limit. */
const OVERSIZE_DOCUMENT = 7;

const GATE_REFUSAL =
  'LOAD-002 requires PLATFORM_IT=1: these cases build a real private Cloudflare stack, load real rows into a real D1 and must be evidence, never a skip';

/**
 * The one line the loader prints after it rebuilds the full-text index and
 * integrity-checks it. The writer case asserts this line rather than issuing its
 * own rebuild, so the index state it reads is the product's.
 */
const FTS_REBUILT_LINE = 'passages_fts: rebuilt, integrity-check ok';

interface RunResult {
  code: number | null;
  signal: NodeJS.Signals | null;
  stdout: string;
  stderr: string;
}

interface Loader {
  child: ChildProcess;
  done: Promise<RunResult>;
}

/** A named pause between two observations of the destination. */
function sleep(ms: number): Promise<void> {
  return new Promise((finish) => setTimeout(finish, ms));
}

/** A run id as a resource-name suffix: a Cloudflare name never holds a dot. */
function stamp(): string {
  return `${String(process.pid).slice(-4)}-${Date.now().toString(36).slice(-4)}`;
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
  const header = `# LOAD-002 ${name} — ${new Date().toISOString()}\n`;
  writeFileSync(logPath, header, 'utf8');
  writeFileSync(rowsPath, header, 'utf8');
  return {
    line: (text: string) => appendFileSync(logPath, `${text}\n`, 'utf8'),
    row: (key: string, value: string) => appendFileSync(rowsPath, `${key}\t${value}\n`, 'utf8'),
  };
}

// ── the export corpus ──────────────────────────────────────────────────────

/** A document id that is stable across runs, so a refusal can name it. */
function documentId(index: number): string {
  return `00000000-0000-4000-8000-${String(index).padStart(12, '0')}`;
}

/** The one source row a document's passages hang from. */
function sourceId(index: number): string {
  return `10000000-0000-4000-8000-${String(index).padStart(12, '0')}`;
}

/** The one file object the corpus carries. */
const FILE_OBJECT_ID = '30000000-0000-4000-8000-000000000001';

/** A stable timestamp: one second apart, so `created_at, id` gives one order. */
function isoAt(index: number): string {
  return new Date(Date.UTC(2026, 10, 2, 0, 0, 0) + index * 1000).toISOString();
}

function sha256(bytes: Buffer): string {
  return createHash('sha256').update(bytes).digest('hex');
}

/**
 * 40 real markdown files under `.spec/prds/archive-fulcrum-split/`, sorted, so two
 * runs of one case cut the same corpus.
 */
function markdownCorpus(): { file: string; text: string }[] {
  const found = readdirSync(PRD_ROOT, { recursive: true, encoding: 'utf8' })
    .filter((entry) => entry.endsWith('.md'))
    .map((entry) => join(PRD_ROOT, entry))
    .sort();
  const chosen: { file: string; text: string }[] = [];
  for (const file of found) {
    const text = readFileSync(file, 'utf8');
    if (text.trim() === '') continue;
    chosen.push({ file, text });
    if (chosen.length === CORPUS_SIZE) break;
  }
  if (chosen.length !== CORPUS_SIZE) {
    throw new Error(
      `the corpus needs ${String(CORPUS_SIZE)} non-empty markdown files under ${PRD_ROOT}, found ${String(chosen.length)}`
    );
  }
  return chosen;
}

/** A body of exactly `bytes` UTF-8 bytes made of two-byte characters plus one byte. */
function twoByteBody(bytes: number): string {
  const pairs = Math.floor(bytes / 2);
  const rest = bytes - pairs * 2;
  return `${'é'.repeat(pairs)}${'a'.repeat(rest)}`;
}

interface CorpusOptions {
  /** Replace this document's body, keeping the passages its real text produced. */
  readonly body?: { readonly index: number; readonly content: string };
  /** Carry `writer_client_id` on this document, as a bundle that must be refused. */
  readonly writerAt?: number;
}

interface Corpus {
  readonly dir: string;
  readonly passages: number;
  readonly rows: Readonly<Record<string, number>>;
}

/**
 * Builds the bundle in `dir` through MOVE-011's writer, from real markdown and the
 * archive's real chunker. A file object's bytes are copied into the bundle beside
 * their row, the way MOVE-005's export places them.
 */
function buildCorpus(dir: string, options: CorpusOptions = {}): Corpus {
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  const corpus = markdownCorpus();

  const documents: Record<string, unknown>[] = [];
  const sources: Record<string, unknown>[] = [];
  const passages: Record<string, unknown>[] = [];
  let passageIndex = 0;

  corpus.forEach((entry, index) => {
    const heading = /^#\s+(.+)$/m.exec(entry.text);
    const title = heading?.[1]?.trim() ?? `Document ${String(index + 1)}`;
    const isOversize = options.body?.index === index;
    const content = isOversize ? (options.body?.content ?? entry.text) : entry.text;
    const created = isoAt(index);

    documents.push({
      id: documentId(index),
      legacy_convex_id: null,
      title,
      content,
      category: 'prd',
      file_path: relative(PRD_ROOT, entry.file).split(sep).join('/'),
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
      writer_client_id: options.writerAt === index ? 'c-importer' : null,
      last_editor_client_id: null,
    });

    sources.push({
      id: sourceId(index),
      legacy_convex_id: null,
      source_kind: 'document',
      document_id: documentId(index),
      content_hash: sha256(Buffer.from(documentId(index), 'utf8')),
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

    // The oversize case keeps the passages its real text produced: the case measures
    // the row guard, and an 8 MB body would otherwise cut 4,000 chunk inserts.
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
  });

  // One content-addressed file object, with its bytes written where its row says.
  const blobBytes = Buffer.from(corpus[0]?.text ?? '', 'utf8');
  const blobDigest = sha256(blobBytes);
  const blobPath = `blobs/${blobDigest.slice(0, 2)}/${blobDigest.slice(2, 4)}/${blobDigest}`;
  mkdirSync(join(dir, dirname(blobPath)), { recursive: true });
  writeFileSync(join(dir, blobPath), blobBytes);

  const fileObjects: Record<string, unknown>[] = [
    {
      id: FILE_OBJECT_ID,
      legacy_convex_id: null,
      content_hash: blobDigest,
      mime_type: 'text/markdown',
      byte_size: blobBytes.byteLength,
      storage_path: relative(PRD_ROOT, corpus[0]?.file ?? PRD_ROOT)
        .split(sep)
        .join('/'),
      r2_key: null,
      original_name: (corpus[0]?.file ?? 'README.md').split(sep).at(-1) ?? 'README.md',
      metadata_json: null,
      created_at: isoAt(CORPUS_SIZE),
      blob_path: blobPath,
      sha256: blobDigest,
    },
  ];
  const documentAssets: Record<string, unknown>[] = [
    { document_id: documentId(0), file_object_id: FILE_OBJECT_ID, created_at: isoAt(CORPUS_SIZE) },
  ];

  const rows: BundleTableRows = {
    documents,
    document_assets: documentAssets,
    sources,
    passages,
    file_objects: fileObjects,
  };
  writeBundle(dir, { taken_at: '2026-11-02T00:00:00.000Z', rows });

  return {
    dir,
    passages: passages.length,
    rows: {
      documents: documents.length,
      sources: sources.length,
      passages: passages.length,
      file_objects: fileObjects.length,
      document_assets: documentAssets.length,
    },
  };
}

/**
 * The smallest chunk budget that still gives at most `wanted` chunks.
 *
 * The chunk plan is the loader's own (`planChunks`), so the case picks a budget
 * that really produces the chunk count it asserts, rather than guessing at bytes.
 */
function budgetForChunks(
  table: (typeof IMPORT_TABLE_ORDER)[number],
  rows: readonly unknown[],
  wanted: number
): number {
  let low = 1;
  let high = 1 << 30;
  while (low < high) {
    const middle = Math.floor((low + high) / 2);
    if (planChunks(table, rows, middle).length > wanted) low = middle + 1;
    else high = middle;
  }
  return low;
}

// ── the child process that runs the loader ─────────────────────────────────

/**
 * Writes the runner the child executes: it imports the real module by relative
 * path (this scratch directory has no `node_modules` of its own, so a bare
 * specifier would not resolve) and reports the loader's exit code.
 */
function writeRunner(caseDir: string): string {
  mkdirSync(caseDir, { recursive: true });
  const file = join(caseDir, 'runner.ts');
  const relativeModule = relative(caseDir, IMPORT_MODULE).split(sep).join('/');
  const specifier = relativeModule.startsWith('.') ? relativeModule : `./${relativeModule}`;
  const source = [
    `import { importExport } from ${JSON.stringify(specifier)};`,
    '',
    'const args = process.argv.slice(2);',
    'const bundleDir = args[0];',
    'const accountId = args[1];',
    'const databaseId = args[2];',
    'const databaseName = args[3];',
    'const chunkBytes = Number(args[4]);',
    'const ready =',
    '  bundleDir !== undefined &&',
    '  accountId !== undefined &&',
    '  databaseId !== undefined &&',
    '  databaseName !== undefined &&',
    '  Number.isFinite(chunkBytes);',
    'if (!ready) {',
    "  process.stdout.write('runner: expected <bundle> <account> <database-id> <database-name> <chunk-bytes>\\n');",
    '  process.exitCode = 2;',
    '} else {',
    '  try {',
    '    await importExport(',
    '      bundleDir,',
    '      { label: databaseName, accountId, databaseId, databaseName },',
    '      { chunkBytes, print: (line) => process.stdout.write(`${line}\\n`) }',
    '    );',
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

/** Starts the loader and gives back the child as well as its completion. */
function startLoader(runner: string, cwd: string, args: readonly string[]): Loader {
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
          `the loader could not be started with ${BUN}: ${error.message}. ` +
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

async function runLoader(runner: string, cwd: string, args: readonly string[]): Promise<RunResult> {
  return startLoader(runner, cwd, args).done;
}

/** Both streams of a finished run, as one text. */
function outputOf(result: RunResult): string {
  return `${result.stdout}${result.stderr}`;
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
    throw new Error(`LOAD-002 could not delete every throwaway stack:\n${failures.join('\n')}`);
  }
});

describe('LOAD-002 — the bundle into the rehearsal D1', () => {
  it('LOAD-IMPORT-RESUME', async () => {
    if (!PLATFORM_IT) throw new Error(GATE_REFUSAL);
    const log = openCaseLog('LOAD-002-RESUME');
    const caseDir = join(LOG_ROOT, 'LOAD-002-RESUME');
    rmSync(caseDir, { recursive: true, force: true });
    mkdirSync(caseDir, { recursive: true });

    const stack = await privateStack(`load002-resume-${stamp()}`);
    log.line(
      `private stack: d1=${stack.databaseName} id=${stack.databaseId} index=${stack.indexName} bucket=${stack.bucketName}`
    );
    log.row('stack.databaseName', stack.databaseName);
    const api = createCfApi({ accountId: stack.accountId });

    // The bundle, written through MOVE-011's writer.
    const corpus = buildCorpus(join(caseDir, 'bundle'));
    const bundle = openBundle(corpus.dir);
    for (const table of IMPORT_TABLE_ORDER) {
      log.line(`bundle ${table}: ${String(bundle.count(table))} line(s)`);
      log.row(`bundle.${table}`, String(bundle.count(table)));
    }
    const passages = bundle.rows('passages');
    const budget = budgetForChunks('passages', passages, RESUME_CHUNK_TARGET);
    const chunkCount = planChunks('passages', passages, budget).length;
    log.line(`chunk budget ${String(budget)} bytes → ${String(chunkCount)} passages chunk(s)`);
    expect(chunkCount).toBeGreaterThanOrEqual(RESUME_CHUNK_FLOOR);

    const runner = writeRunner(caseDir);
    const args = [
      corpus.dir,
      stack.accountId,
      stack.databaseId,
      stack.databaseName,
      String(budget),
    ];

    // 1. Start the loader, watch the destination, and kill it half way.
    const first = startLoader(runner, caseDir, args);
    let committed = 0;
    for (let attempt = 0; attempt < 500; attempt += 1) {
      if (first.child.exitCode !== null || first.child.signalCode !== null) break;
      const seen = await countRows(api, stack.databaseId, 'passages');
      if (seen > 0 && seen < passages.length) {
        committed = seen;
        first.child.kill('SIGKILL');
        break;
      }
      await sleep(200);
    }
    const firstRun = await first.done;
    log.line(
      `run 1 killed with ${String(committed)} of ${String(passages.length)} passages committed`
    );
    log.line(`run 1 signal ${String(firstRun.signal)} exit ${String(firstRun.code)}`);
    log.line(`run 1 stdout:\n${firstRun.stdout}`);
    log.row('run1.committedPassages', String(committed));
    expect(committed).toBeGreaterThan(0);
    expect(firstRun.signal).toBe('SIGKILL');

    // 2. Start it again on the same bundle.
    const secondRun = await runLoader(runner, caseDir, args);
    log.line(`run 2 exit ${String(secondRun.code)}`);
    log.line(`run 2 stdout:\n${secondRun.stdout}`);
    log.row('run2.exit', String(secondRun.code));
    expect(secondRun.code).toBe(0);
    expect(secondRun.stdout).not.toContain('UNIQUE constraint failed');

    const skippedLine = secondRun.stdout.split('\n').find((line) => line.startsWith('skipped '));
    log.line(`run 2 skipped line: ${String(skippedLine)}`);
    log.row('run2.skippedLine', String(skippedLine));
    expect(skippedLine).toBeDefined();
    const skippedCount = Number(/^skipped (\d+)/.exec(skippedLine ?? '')?.[1]);
    expect(skippedCount).toBeGreaterThan(0);

    // 3. Read the destination back.
    const documents = await countRows(api, stack.databaseId, 'documents');
    const sources = await countRows(api, stack.databaseId, 'sources');
    const passageRows = await countRows(api, stack.databaseId, 'passages');
    const repeated = await scalar(
      api,
      stack.databaseId,
      'SELECT count(*) AS n FROM (SELECT id FROM passages GROUP BY id HAVING count(*) > 1)'
    );
    log.line(`documents ${String(documents)}`);
    log.line(`sources ${String(sources)}`);
    log.line(`passages ${String(passageRows)} (bundle ${String(passages.length)})`);
    log.line(`repeated passage ids ${String(repeated?.n)}`);
    log.row('destination.documents', String(documents));
    log.row('destination.sources', String(sources));
    log.row('destination.passages', String(passageRows));
    log.row('destination.repeatedPassageIds', String(repeated?.n));
    expect(documents).toBe(CORPUS_SIZE);
    expect(sources).toBe(CORPUS_SIZE);
    expect(passageRows).toBe(passages.length);
    expect(Number(repeated?.n)).toBe(0);

    // 4. The stage sits at order 20, directly after `export`.
    const ordered = [...STAGES].sort((left, right) => left.order - right.order).map((s) => s.name);
    const registered = STAGES.find((stage) => stage.name === 'd1-import');
    log.line(`stage list in run order: ${ordered.join(', ')}`);
    log.row('stageList.order', ordered.join(' > '));
    expect(registered).toBeDefined();
    expect(registered?.order).toBe(20);
    expect(ordered.indexOf('d1-import')).toBe(ordered.indexOf('export') + 1);

    // 5. The stage's verify reads the destination, not its own send counter.
    const stage = d1ImportStage({ target: stack.target });
    const context = { snapshotDir: caseDir, env: stack.run, bundle };
    expect(await stage.verify(context)).toBe(true);
    const victim = bundle.rows('documents')[0];
    expect(victim).toBeDefined();
    await api.batch(stack.databaseId, [
      { sql: 'DELETE FROM documents WHERE id = ?', params: [victim?.id] },
    ]);
    const afterDelete = await countRows(api, stack.databaseId, 'documents');
    const verifyAfterDelete = await stage.verify(context);
    log.line(`deleted documents row ${String(victim?.id)} → documents ${String(afterDelete)}`);
    log.line(`verify after the delete: ${String(verifyAfterDelete)}`);
    log.row('verify.afterDelete', String(verifyAfterDelete));
    expect(afterDelete).toBe(CORPUS_SIZE - 1);
    expect(verifyAfterDelete).toBe(false);

    const rerun = await stage.run(context);
    const restored = await countRows(api, stack.databaseId, 'documents');
    const verifyAfterRerun = await stage.verify(context);
    log.line(`stage run again: ${rerun.line}`);
    log.line(`documents ${String(restored)}; verify ${String(verifyAfterRerun)}`);
    log.row('stage.rerunLine', rerun.line);
    log.row('verify.afterRerun', String(verifyAfterRerun));
    expect(restored).toBe(CORPUS_SIZE);
    expect(verifyAfterRerun).toBe(true);

    await destroyStack(stack);
  }, 600_000);

  it('LOAD-IMPORT-ROW-GUARD', async () => {
    if (!PLATFORM_IT) throw new Error(GATE_REFUSAL);
    const log = openCaseLog('LOAD-IMPORT-ROW-GUARD');
    const caseDir = join(LOG_ROOT, 'LOAD-IMPORT-ROW-GUARD');
    rmSync(caseDir, { recursive: true, force: true });
    mkdirSync(caseDir, { recursive: true });

    const limit = readMaxRowBytes();
    log.line(`MAX_ROW_BYTES read from packages/archive/src/door/limits.ts: ${String(limit)}`);
    log.row('limit.bytes', String(limit));
    expect(limit).toBe(8_323_072);

    const runner = writeRunner(caseDir);

    // 1. One byte over the limit: refused by id before anything is sent.
    const over = buildCorpus(join(caseDir, 'bundle-over'), {
      body: { index: OVERSIZE_DOCUMENT, content: twoByteBody(limit + 1) },
    });
    const overBody = over.rows.documents;
    const overStack = await privateStack(`load002-over-${stamp()}`);
    log.line(`over-limit stack: d1=${overStack.databaseName} id=${overStack.databaseId}`);
    const overApi = createCfApi({ accountId: overStack.accountId });
    const refused = await runLoader(runner, caseDir, [
      over.dir,
      overStack.accountId,
      overStack.databaseId,
      overStack.databaseName,
      String(DEFAULT_CHUNK_BYTES),
    ]);
    log.line(`over-limit run exit ${String(refused.code)}`);
    log.line(`over-limit run output:\n${outputOf(refused)}`);
    log.row('over.exit', String(refused.code));
    log.row('over.output', outputOf(refused).trim().replace(/\s+/g, ' '));
    expect(refused.code).toBe(1);
    expect(outputOf(refused)).toContain(documentId(OVERSIZE_DOCUMENT));
    expect(outputOf(refused)).toContain(String(limit + 1));
    expect(outputOf(refused)).toContain(String(limit));
    expect(outputOf(refused)).not.toContain('SQLITE_TOOBIG');
    expect(overBody).toBe(CORPUS_SIZE);

    const leftEmpty = await countRows(overApi, overStack.databaseId, 'documents');
    log.line(`documents after the refusal: ${String(leftEmpty)}`);
    log.row('over.documents', String(leftEmpty));
    expect(leftEmpty).toBe(0);
    await destroyStack(overStack);

    // 2. Exactly at the limit: loads, and reads back byte for byte.
    const at = buildCorpus(join(caseDir, 'bundle-at'), {
      body: { index: OVERSIZE_DOCUMENT, content: twoByteBody(limit) },
    });
    const atStack = await privateStack(`load002-at-${stamp()}`);
    log.line(`at-limit stack: d1=${atStack.databaseName} id=${atStack.databaseId}`);
    const atApi = createCfApi({ accountId: atStack.accountId });
    const accepted = await runLoader(runner, caseDir, [
      at.dir,
      atStack.accountId,
      atStack.databaseId,
      atStack.databaseName,
      String(DEFAULT_CHUNK_BYTES),
    ]);
    log.line(`at-limit run exit ${String(accepted.code)}`);
    log.line(`at-limit run output:\n${outputOf(accepted)}`);
    log.row('at.exit', String(accepted.code));
    expect(accepted.code).toBe(0);

    const readBack = await scalar(
      atApi,
      atStack.databaseId,
      'SELECT length(CAST(content AS BLOB)) AS bytes FROM documents WHERE id = ?',
      [documentId(OVERSIZE_DOCUMENT)]
    );
    const characters = await scalar(
      atApi,
      atStack.databaseId,
      'SELECT length(content) AS characters FROM documents WHERE id = ?',
      [documentId(OVERSIZE_DOCUMENT)]
    );
    log.line(
      `read back bytes ${String(readBack?.bytes)} (characters ${String(characters?.characters)})`
    );
    log.row('at.contentBytes', String(readBack?.bytes));
    log.row('at.contentCharacters', String(characters?.characters));
    expect(Number(readBack?.bytes)).toBe(limit);
    // The body is under the limit in characters and over it in bytes, which is why
    // the guard must measure bytes.
    expect(Number(characters?.characters)).toBeLessThan(limit);

    const atDocuments = await countRows(atApi, atStack.databaseId, 'documents');
    log.line(`documents loaded at the limit: ${String(atDocuments)}`);
    log.row('at.documents', String(atDocuments));
    expect(atDocuments).toBe(CORPUS_SIZE);

    await destroyStack(atStack);
  }, 900_000);

  it('LOAD-IMPORT-WRITER-NULL-FTS', async () => {
    if (!PLATFORM_IT) throw new Error(GATE_REFUSAL);
    const log = openCaseLog('LOAD-IMPORT-WRITER-NULL-FTS');
    const caseDir = join(LOG_ROOT, 'LOAD-IMPORT-WRITER-NULL-FTS');
    rmSync(caseDir, { recursive: true, force: true });
    mkdirSync(caseDir, { recursive: true });

    const runner = writeRunner(caseDir);

    // 1. The 40-document bundle, loaded.
    const corpus = buildCorpus(join(caseDir, 'bundle'));
    const stack = await privateStack(`load002-writer-${stamp()}`);
    log.line(`stack: d1=${stack.databaseName} id=${stack.databaseId}`);
    const api = createCfApi({ accountId: stack.accountId });
    const loaded = await runLoader(runner, caseDir, [
      corpus.dir,
      stack.accountId,
      stack.databaseId,
      stack.databaseName,
      String(DEFAULT_CHUNK_BYTES),
    ]);
    log.line(`load exit ${String(loaded.code)}`);
    log.line(`load output:\n${outputOf(loaded)}`);
    log.row('load.exit', String(loaded.code));
    expect(loaded.code).toBe(0);

    // 2. No imported document names a creation writer, and nothing was deleted.
    const writers = await scalar(
      api,
      stack.databaseId,
      'SELECT count(*) AS n FROM documents WHERE writer_client_id IS NOT NULL OR last_editor_client_id IS NOT NULL'
    );
    const tombstones = await scalar(
      api,
      stack.databaseId,
      'SELECT count(*) AS n FROM vector_tombstones'
    );
    log.line(`documents with a writer: ${String(writers?.n)}`);
    log.line(`vector_tombstones: ${String(tombstones?.n)}`);
    log.row('writer.documents', String(writers?.n));
    log.row('tombstones.rows', String(tombstones?.n));
    expect(Number(writers?.n)).toBe(0);
    expect(Number(tombstones?.n)).toBe(0);

    // 3. The loader's own load rebuilt the full-text index and integrity-checked
    //    it. This case issues no rebuild of its own, so the index state the MATCH
    //    below reads is the product's: a load that stopped before its rebuild
    //    would leave the index empty and this line absent.
    const loadOutput = outputOf(loaded);
    const rebuilt = loadOutput.includes(FTS_REBUILT_LINE);
    log.line(`passages_fts: the loader's own line is ${rebuilt ? 'present' : 'ABSENT'}`);
    log.row('fts.rebuild', rebuilt ? 'ok' : 'absent');
    log.row('fts.integrityCheck', rebuilt ? 'ok' : 'absent');
    expect(loadOutput).toContain(FTS_REBUILT_LINE);

    const hits = await scalar(
      api,
      stack.databaseId,
      "SELECT count(*) AS n FROM passages_fts WHERE passages_fts MATCH 'archive'"
    );
    log.line(`passages_fts MATCH 'archive': ${String(hits?.n)} hit(s)`);
    log.row('fts.hits', String(hits?.n));
    expect(Number(hits?.n)).toBeGreaterThan(0);
    await destroyStack(stack);

    // 4. A bundle that carries a writer on one line is refused, by line.
    const carrying = buildCorpus(join(caseDir, 'bundle-writer'), {
      writerAt: WRITER_LINE - 1,
    });
    const editedLine = readFileSync(join(carrying.dir, 'documents.jsonl'), 'utf8')
      .split('\n')
      .filter((line) => line.trim() !== '')[WRITER_LINE - 1];
    log.line(`documents.jsonl line ${String(WRITER_LINE)} carries: ${String(editedLine)}`);
    expect(editedLine).toContain('"c-importer"');

    const writerStack = await privateStack(`load002-carrying-${stamp()}`);
    log.line(`writer stack: d1=${writerStack.databaseName} id=${writerStack.databaseId}`);
    const writerApi = createCfApi({ accountId: writerStack.accountId });
    const refused = await runLoader(runner, caseDir, [
      carrying.dir,
      writerStack.accountId,
      writerStack.databaseId,
      writerStack.databaseName,
      String(DEFAULT_CHUNK_BYTES),
    ]);
    log.line(`writer run exit ${String(refused.code)}`);
    log.line(`writer run output:\n${outputOf(refused)}`);
    log.row('writer.exit', String(refused.code));
    log.row('writer.output', outputOf(refused).trim().replace(/\s+/g, ' '));
    expect(refused.code).toBe(1);
    expect(outputOf(refused)).toContain('writer_client_id');
    expect(outputOf(refused)).toMatch(new RegExp(`line ${String(WRITER_LINE)}\\b`));

    const carried = await scalar(
      writerApi,
      writerStack.databaseId,
      "SELECT count(*) AS n FROM documents WHERE writer_client_id = 'c-importer'"
    );
    const empty = await countRows(writerApi, writerStack.databaseId, 'documents');
    log.line(
      `documents carrying c-importer: ${String(carried?.n)}; documents loaded: ${String(empty)}`
    );
    log.row('writer.carried', String(carried?.n));
    log.row('writer.documents', String(empty));
    expect(Number(carried?.n)).toBe(0);
    expect(empty).toBe(0);

    await destroyStack(writerStack);
  }, 900_000);
});
