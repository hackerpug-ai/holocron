/**
 * MOVE-011 — the copy contract's two proofs.
 *
 * AC-1 (`MOVE-COPY-DESTINATION-READER`) reads the deployed preview archive: its
 * own D1 (`holocron-archive-preview`), its own bucket (`holocron-files-preview`)
 * and its own Vectorize index (`holocron-archive-passages-preview`). It asks
 * `readDestination` and it asks wrangler and Cloudflare's own APIs, then compares
 * the two answers. Read only: every statement this file sends is a SELECT and
 * every other call is a GET. Without `PLATFORM_IT=1` it throws its named refusal
 * rather than skipping, so an unset gate is a failed task, never a green no-op.
 *
 * AC-2 (`MOVE-COPY-STAGE-RESUME`) drives the real stage runner in a real child
 * process, kills it with a real SIGKILL during stage 2, and reruns it. Nothing is
 * stubbed: the runner is `src/migrate/stages.ts`, the checkpoint is a file on
 * disk, stage 1's output is compared by its nanosecond mtime, and the bundle the
 * child opens is written by `src/migrate/bundle.ts`.
 */
import { type ChildProcessByStdio, spawn, spawnSync } from 'node:child_process';
import {
  appendFileSync,
  cpSync,
  existsSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { Readable } from 'node:stream';
import { afterAll, describe, expect, it } from 'vitest';
import {
  LEFT_ON_OLD_SYSTEM,
  LEFT_ON_OLD_SYSTEM_REASON,
  MOVING_TABLES,
  openBundle,
  writeBundle,
} from '../../../src/migrate/bundle.ts';
import {
  cloudflareBearerToken,
  PRODUCTION_REFUSAL,
  readArchiveWranglerConfig,
  readDestination,
} from '../../../src/migrate/destination.ts';
import { STAGES } from '../../../src/migrate/stage-list.ts';
import { checkpointPath, runStages } from '../../../src/migrate/stages.ts';

const SRC_DIR = path.resolve(import.meta.dirname, '../../../src/migrate');
const REPO_ROOT = path.resolve(import.meta.dirname, '../../../../..');
const ARCHIVE_DIR = path.join(REPO_ROOT, 'packages/archive');
const WRANGLER_BIN = path.join(REPO_ROOT, 'node_modules/.bin/wrangler');

const PLATFORM_IT = process.env.PLATFORM_IT === '1';

/**
 * The refusal this lane throws when the live services it reads are not reachable.
 *
 * Never a skip: a skipped case reports green while proving nothing, and this is
 * the only test of `readDestination()`'s production refusal and of its
 * 1,000-per-page vector listing.
 */
const DESTINATION_READER_REFUSAL =
  'MOVE-011 MOVE-COPY-DESTINATION-READER needs the deployed preview archive (its D1, bucket and Vectorize index) and a Cloudflare API token: run it with PLATFORM_IT=1.';

/** A page of `list-vectors` is at most 1,000 ids on wrangler 4.127.1. */
const VECTOR_PAGE_SIZE = 1000;
/** The R2 list API's own maximum page. */
const R2_PAGE_SIZE = 1000;
/** A preview index this large is what makes "page to the end" observable. */
const VECTOR_EDGE_CASE = 1000;

const PREVIEW_DATABASE = 'holocron-archive-preview';
const PREVIEW_BUCKET = 'holocron-files-preview';
const PREVIEW_INDEX = 'holocron-archive-passages-preview';
const PREVIEW_ENV = 'preview';

const scratchDirs: string[] = [];

afterAll(() => {
  while (scratchDirs.length > 0) {
    const dir = scratchDirs.pop();
    if (dir !== undefined && existsSync(dir)) rmSync(dir, { recursive: true, force: true });
  }
});

function scratch(prefix: string): string {
  const dir = mkdtempSync(path.join(tmpdir(), `move-011-${prefix}-`));
  scratchDirs.push(dir);
  return dir;
}

/**
 * Writes one evidence line straight to stdout.
 *
 * A reporter may hide `console` output for a passing test; this run's proof is
 * the observed counts, so the line goes to the process's own stdout and appears
 * in the run's captured output either way.
 */
function witness(line: string): void {
  process.stdout.write(`${line}\n`);
}

/** `bun` runs the stage-runner child; the first install that exists is the one that ran. */
function bunBinary(): string {
  const candidates = [
    process.env.BUN_BINARY,
    path.join(process.env.HOME ?? '', '.bun/bin/bun'),
    '/opt/homebrew/bin/bun',
    '/usr/local/bin/bun',
  ].filter((value): value is string => typeof value === 'string' && value !== '');
  for (const candidate of candidates) {
    if (existsSync(candidate)) return candidate;
  }
  return 'bun';
}

// ── AC-1: wrangler's and Cloudflare's own answers, read independently ───────

function wranglerJson(args: readonly string[], what: string): unknown {
  const result = spawnSync(WRANGLER_BIN, [...args], {
    cwd: ARCHIVE_DIR,
    encoding: 'utf8',
    env: { ...process.env, CI: '1', WRANGLER_SEND_METRICS: 'false' },
    stdio: ['ignore', 'pipe', 'pipe'],
    timeout: 180_000,
  });
  const stdout = result.stdout ?? '';
  const stderr = result.stderr ?? '';
  if (result.error !== undefined) {
    throw new Error(`wrangler did not run for ${what}: ${result.error.message}`);
  }
  if (result.status !== 0) {
    throw new Error(
      `wrangler exited ${String(result.status)} for ${what}: ${`${stdout}\n${stderr}`
        .trim()
        .split('\n')
        .slice(0, 3)
        .join(' | ')}`
    );
  }
  return JSON.parse(stdout) as unknown;
}

/** `wrangler d1 execute holocron-archive-preview --env preview --remote --json`. */
function countPreviewDocumentsWithWrangler(): number {
  const answers = wranglerJson(
    [
      'd1',
      'execute',
      PREVIEW_DATABASE,
      '--env',
      PREVIEW_ENV,
      '--remote',
      '--json',
      '--command',
      'select count(*) as n from documents',
    ],
    'count preview documents'
  ) as Array<{ results?: Array<{ n?: unknown }> }>;
  const n = answers[0]?.results?.[0]?.n;
  if (typeof n !== 'number') {
    throw new Error(`wrangler printed no numeric n for the preview documents count`);
  }
  return n;
}

/**
 * The whole id list from `wrangler vectorize list-vectors`, paged here too, so a
 * reader that stops at its first page disagrees on the count.
 */
function listPreviewVectorIdsWithWrangler(): string[] {
  const ids: string[] = [];
  let cursor: string | undefined;
  for (let page = 0; page < 10_000; page += 1) {
    const args = [
      'vectorize',
      'list-vectors',
      PREVIEW_INDEX,
      '--env',
      PREVIEW_ENV,
      '--json',
      '--count',
      String(VECTOR_PAGE_SIZE),
    ];
    // The `=` form: a Vectorize cursor may begin with `-`, and `--cursor <value>`
    // makes yargs read it as a flag and print its usage banner instead.
    if (cursor !== undefined) args.push(`--cursor=${cursor}`);
    const answer = wranglerJson(args, 'list preview vector ids') as {
      vectors?: Array<{ id?: unknown }>;
      isTruncated?: unknown;
      nextCursor?: unknown;
    };
    for (const vector of answer.vectors ?? []) {
      if (typeof vector.id === 'string') ids.push(vector.id);
    }
    if (
      answer.isTruncated !== true ||
      typeof answer.nextCursor !== 'string' ||
      answer.nextCursor === ''
    ) {
      return ids;
    }
    cursor = answer.nextCursor;
  }
  throw new Error('list-vectors did not reach its last page within 10,000 pages');
}

/** The bucket's objects from Cloudflare's own R2 list API, paged to the end. */
async function listPreviewBucketObjectsWithR2(): Promise<Array<{ key: string; size: number }>> {
  const config = readArchiveWranglerConfig();
  const bucket = config.env?.[PREVIEW_ENV]?.r2_buckets?.[0]?.bucket_name ?? PREVIEW_BUCKET;
  const accountId = config.account_id ?? '';
  const objects: Array<{ key: string; size: number }> = [];
  let cursor: string | undefined;
  for (let page = 0; page < 10_000; page += 1) {
    const url = new URL(
      `https://api.cloudflare.com/client/v4/accounts/${accountId}/r2/buckets/${bucket}/objects`
    );
    url.searchParams.set('per_page', String(R2_PAGE_SIZE));
    if (cursor !== undefined) url.searchParams.set('cursor', cursor);
    const response = await fetch(url, {
      headers: { authorization: `Bearer ${cloudflareBearerToken()}` },
    });
    const body = (await response.json()) as {
      success?: unknown;
      errors?: unknown;
      result?: Array<{ key?: unknown; size?: unknown }>;
      result_info?: { cursor?: unknown };
      cursor?: unknown;
    };
    if (!response.ok || body.success === false) {
      throw new Error(`the R2 list for ${bucket} was refused: HTTP ${response.status}`);
    }
    const pageObjects = body.result ?? [];
    for (const object of pageObjects) {
      if (typeof object.key !== 'string') continue;
      objects.push({ key: object.key, size: typeof object.size === 'number' ? object.size : 0 });
    }
    const next = body.result_info?.cursor ?? body.cursor;
    if (next === undefined || next === '' || pageObjects.length === 0) {
      return objects.sort((left, right) => left.key.localeCompare(right.key));
    }
    cursor = String(next);
  }
  throw new Error('the R2 list did not reach its last page within 10,000 pages');
}

describe('MOVE-COPY-DESTINATION-READER', () => {
  it('answers preview from its own D1, bucket and index, and refuses production by name', async () => {
    // Never a skip: this case reads the deployed preview archive and Cloudflare's
    // own APIs, and says so when they are not reachable.
    if (!PLATFORM_IT) throw new Error(DESTINATION_READER_REFUSAL);

    const wranglerDocuments = countPreviewDocumentsWithWrangler();
    const wranglerVectorIds = listPreviewVectorIdsWithWrangler();
    const bucketObjects = await listPreviewBucketObjectsWithR2();

    const destination = await readDestination(PREVIEW_ENV);

    witness(
      `wrangler d1 execute ${PREVIEW_DATABASE} --env ${PREVIEW_ENV} --remote: documents ${String(wranglerDocuments)}`
    );
    witness(
      `wrangler vectorize list-vectors ${PREVIEW_INDEX}: ${String(wranglerVectorIds.length)} ids`
    );
    witness(`cloudflare r2 list ${PREVIEW_BUCKET}: ${String(bucketObjects.length)} objects`);
    witness(
      `readDestination('${PREVIEW_ENV}'): ${JSON.stringify({
        database: destination.database,
        bucket: destination.bucket,
        index: destination.index,
        documents: destination.tables.documents,
        passages: destination.tables.passages,
        sources: destination.tables.sources,
        document_assets: destination.tables.document_assets,
        file_objects: destination.tables.file_objects,
        vectorIds: destination.vectorIds.length,
        r2Objects: destination.r2Objects.length,
      })}`
    );

    // TC-1 — the D1 count is the archive's own, never a constant.
    expect(destination.tables.documents).toBe(wranglerDocuments);
    // The reader names the environment it read, so a call cannot be mistaken
    // for production's.
    expect(destination.env).toBe(PREVIEW_ENV);
    expect(destination.database).toBe(PREVIEW_DATABASE);
    expect(destination.bucket).toBe(PREVIEW_BUCKET);
    expect(destination.index).toBe(PREVIEW_INDEX);

    // TC-2 — the id count survives the 1,000-per-page boundary.
    expect(wranglerVectorIds.length).toBeGreaterThan(VECTOR_EDGE_CASE);
    expect(destination.vectorIds.length).toBe(wranglerVectorIds.length);
    expect([...destination.vectorIds].sort()).toEqual([...wranglerVectorIds].sort());

    // The bucket listing agrees with Cloudflare's own API, key and size.
    expect(destination.r2Objects).toEqual(bucketObjects);

    // TC-3 — a call that names no environment reads nothing.
    await expect(readDestination()).rejects.toThrow(
      'production is never read or written by a rehearsal command'
    );
    await expect(readDestination()).rejects.toThrow(PRODUCTION_REFUSAL);
    // An environment wrangler.jsonc does not name is refused the same way,
    // before any network call.
    await expect(readDestination('staging')).rejects.toThrow(
      'production is never read or written by a rehearsal command'
    );
  }, 300_000);
});

// ── AC-2: the real runner, a real SIGKILL, a real rerun ────────────────────

const CHILD_ENTRY = `import { existsSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { openBundle } from ${JSON.stringify(path.join(SRC_DIR, 'bundle.ts'))};
import { runStages } from ${JSON.stringify(path.join(SRC_DIR, 'stages.ts'))};

const [snapshotDir, env, bundleDir, holdFile] = process.argv.slice(2);

const outputPath = (name) => path.join(snapshotDir, name + '.out');

/** One stage: it writes exactly one line to its own file and reports it. */
const makeStage = (name, order, hold) => ({
  name,
  order,
  async verify() {
    return existsSync(outputPath(name));
  },
  async run() {
    if (hold !== undefined && hold !== '') {
      writeFileSync(path.join(snapshotDir, name + '.started'), 'waiting\\n');
      while (existsSync(hold)) {
        await new Promise((resolve) => setTimeout(resolve, 20));
      }
    }
    writeFileSync(outputPath(name), name + ' wrote 1 line\\n');
    return { line: 'wrote 1 line' };
  },
});

// stage-2 is registered FIRST on purpose: only \`order\` decides the run order.
const stages = [makeStage('stage-2', 20, holdFile), makeStage('stage-1', 10)];
await runStages({ snapshotDir, env, stages, bundle: openBundle(bundleDir) });
`;

interface ChildRun {
  readonly child: ChildProcessByStdio<null, Readable, Readable>;
  output(): string;
  exited: Promise<{ code: number | null; signal: NodeJS.Signals | null }>;
}

function startChild(entry: string, args: readonly string[], cwd: string): ChildRun {
  const child = spawn(bunBinary(), [entry, ...args], {
    cwd,
    stdio: ['ignore', 'pipe', 'pipe'],
    env: process.env,
  });
  let output = '';
  child.stdout.on('data', (chunk: Buffer) => {
    output += chunk.toString('utf8');
  });
  child.stderr.on('data', (chunk: Buffer) => {
    output += chunk.toString('utf8');
  });
  const exited = new Promise<{ code: number | null; signal: NodeJS.Signals | null }>(
    (resolve, reject) => {
      child.on('error', reject);
      child.on('exit', (code, signal) => resolve({ code, signal }));
    }
  );
  return { child, output: () => output, exited };
}

const delay = (ms: number): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, ms);
  });

async function waitForOutput(run: ChildRun, needle: string, timeoutMs = 90_000): Promise<void> {
  const startedAt = Date.now();
  while (Date.now() - startedAt < timeoutMs) {
    if (run.output().includes(needle)) return;
    await delay(20);
  }
  throw new Error(
    `the child never printed ${JSON.stringify(needle)} within ${String(timeoutMs)}ms. Output:\n${run.output()}`
  );
}

/** Waits for a file the child writes, so a kill lands where the test means it to. */
async function waitForFile(file: string, timeoutMs = 90_000): Promise<void> {
  const startedAt = Date.now();
  while (Date.now() - startedAt < timeoutMs) {
    if (existsSync(file)) return;
    await delay(20);
  }
  throw new Error(`the child never wrote ${file} within ${String(timeoutMs)}ms`);
}

function mtimeNs(file: string): bigint {
  return statSync(file, { bigint: true }).mtimeNs;
}

function lineCount(file: string): number {
  return readFileSync(file, 'utf8')
    .split('\n')
    .filter((line) => line !== '').length;
}

function indexOfOrFail(text: string, needle: string): number {
  const index = text.indexOf(needle);
  expect(index, `${needle} is absent from:\n${text}`).toBeGreaterThanOrEqual(0);
  return index;
}

/** One bundle row shaped exactly as `0001_door_v1.sql` declares `documents`. */
const BUNDLE_DOCUMENT_ROW = {
  id: 'document-1',
  legacy_convex_id: null,
  title: 'a rehearsal document',
  content: 'the body',
  category: null,
  file_path: null,
  file_type: null,
  status: 'ready',
  date: null,
  time: null,
  research_type: null,
  iterations: null,
  is_public: 1,
  share_token: null,
  source_run_id: null,
  published_at: null,
  publish_idempotency_key: null,
  updated_at: null,
  created_at: '2026-11-04T00:00:00.000Z',
  writer_client_id: 'client-1',
  last_editor_client_id: null,
} as const;

function writeScratchBundle(dir: string): void {
  writeBundle(dir, {
    taken_at: '2026-11-04T00:00:00.000Z',
    rows: {
      documents: [BUNDLE_DOCUMENT_ROW],
      document_assets: [],
      sources: [],
      passages: [],
      file_objects: [],
    },
  });
}

describe('MOVE-COPY-STAGE-RESUME', () => {
  it('runs stage-1 first, resumes past it after a SIGKILL, and rebuilds it when its output is gone', async () => {
    const runDir = scratch('stages');
    const entry = path.join(runDir, 'run-stages.ts');
    writeFileSync(entry, CHILD_ENTRY, 'utf8');
    const bundleDir = path.join(runDir, 'bundle');
    writeScratchBundle(bundleDir);
    const env = PREVIEW_ENV;

    // ── TC-4: `order` decides, never the order the records were registered.
    const orderedDir = scratch('stages-ordered');
    const orderedRun = startChild(entry, [orderedDir, env, bundleDir, ''], runDir);
    const orderedExit = await orderedRun.exited;
    const orderedTranscript = orderedRun.output();
    witness(`[ordering run] exit ${String(orderedExit.code)}\n${orderedTranscript}`);
    expect(orderedExit.code).toBe(0);
    const stageOneAt = indexOfOrFail(orderedTranscript, 'stage-1: wrote 1 line');
    const stageTwoAt = indexOfOrFail(orderedTranscript, 'stage-2: wrote 1 line');
    expect(stageOneAt).toBeLessThan(stageTwoAt);
    expect(lineCount(path.join(orderedDir, 'stage-1.out'))).toBe(1);
    expect(lineCount(path.join(orderedDir, 'stage-2.out'))).toBe(1);

    // ── The killed run: stage 2 waits for a file this test never creates.
    const holdFile = path.join(runDir, 'hold-stage-2');
    writeFileSync(holdFile, 'held\n', 'utf8');
    const firstRun = startChild(entry, [runDir, env, bundleDir, holdFile], runDir);
    // stage-1's line comes first, and stage-2's own marker is what proves the
    // SIGKILL lands inside stage 2 — after stage-1 finished and was checkpointed.
    await waitForOutput(firstRun, 'stage-1:');
    await waitForFile(path.join(runDir, 'stage-2.started'));
    const firstExit = await (async () => {
      firstRun.child.kill('SIGKILL');
      return firstRun.exited;
    })();
    const firstTranscript = firstRun.output();
    witness(
      `[killed run] exit ${String(firstExit.code)} signal ${String(firstExit.signal)}\n${firstTranscript}`
    );
    expect(firstExit.signal).toBe('SIGKILL');
    expect(firstTranscript).not.toContain('stage-2: wrote 1 line');
    expect(existsSync(path.join(runDir, 'stage-2.out'))).toBe(false);
    const stageOneFile = path.join(runDir, 'stage-1.out');
    const stageOneMtimeBeforeRerun = mtimeNs(stageOneFile);
    expect(lineCount(stageOneFile)).toBe(1);

    // The checkpoint the kill left behind is whole and names the finished stage.
    const checkpointFile = checkpointPath(runDir, env);
    expect(existsSync(checkpointFile)).toBe(true);
    const checkpointAfterKill = JSON.parse(readFileSync(checkpointFile, 'utf8')) as {
      env?: unknown;
      stages?: Array<{ name?: unknown; already_complete?: unknown }>;
    };
    witness(`[checkpoint after kill] ${JSON.stringify(checkpointAfterKill)}`);
    expect(checkpointAfterKill.env).toBe(env);
    expect(checkpointAfterKill.stages?.map((stage) => stage.name)).toContain('stage-1');
    // The rename never leaves a temporary behind.
    const rehearsalDir = path.dirname(checkpointFile);
    expect(readdirSync(rehearsalDir).filter((name) => name.includes('.tmp'))).toEqual([]);

    // ── TC-5 and TC-6: the rerun verifies rather than trusting the checkpoint.
    rmSync(holdFile, { force: true });
    const rerun = startChild(entry, [runDir, env, bundleDir, holdFile], runDir);
    const rerunExit = await rerun.exited;
    const rerunTranscript = rerun.output();
    witness(`[rerun after kill] exit ${String(rerunExit.code)}\n${rerunTranscript}`);
    expect(rerunExit.code).toBe(0);
    expect(rerunTranscript).toContain('stage-1: already complete — nothing changed');
    expect(rerunTranscript).toContain('stage-2: wrote 1 line');
    expect(indexOfOrFail(rerunTranscript, 'stage-1: already complete')).toBeLessThan(
      indexOfOrFail(rerunTranscript, 'stage-2:')
    );
    expect(mtimeNs(stageOneFile)).toBe(stageOneMtimeBeforeRerun);
    expect(lineCount(stageOneFile)).toBe(1);
    expect(lineCount(path.join(runDir, 'stage-2.out'))).toBe(1);
    // TC-4 again, across the whole transcript: stage-1's line precedes stage-2's.
    const joinedTranscript = `${firstTranscript}\n${rerunTranscript}`;
    expect(indexOfOrFail(joinedTranscript, 'stage-1:')).toBeLessThan(
      indexOfOrFail(joinedTranscript, 'stage-2:')
    );

    // ── TC-7: a deleted output is a gap the rerun fills, in `order`.
    rmSync(stageOneFile, { force: true });
    const rebuilt = startChild(entry, [runDir, env, bundleDir, holdFile], runDir);
    const rebuiltExit = await rebuilt.exited;
    const rebuiltTranscript = rebuilt.output();
    witness(
      `[rerun after deleting stage-1.out] exit ${String(rebuiltExit.code)}\n${rebuiltTranscript}`
    );
    expect(rebuiltExit.code).toBe(0);
    expect(rebuiltTranscript).toContain('stage-1: wrote 1 line');
    expect(rebuiltTranscript).not.toContain('stage-1: already complete');
    expect(rebuiltTranscript).toContain('stage-2: already complete — nothing changed');
    expect(lineCount(stageOneFile)).toBe(1);

    // ── TC-8: one byte of a part makes the bundle refuse it, by name.
    const intact = openBundle(bundleDir);
    expect(intact.manifest.taken_at).toBe('2026-11-04T00:00:00.000Z');
    expect(intact.count('documents')).toBe(1);
    expect(intact.rows('documents')[0]?.id).toBe('document-1');

    const tamperedDir = path.join(runDir, 'bundle-tampered');
    cpSync(bundleDir, tamperedDir, { recursive: true });
    appendFileSync(path.join(tamperedDir, 'documents.jsonl'), ' ', 'utf8');
    expect(() => openBundle(tamperedDir)).toThrow(/documents/);
    expect(() => openBundle(tamperedDir)).toThrow(/sha256/);

    // ── The bundle module is the only statement of what moves.
    witness(`[moving tables] ${MOVING_TABLES.join(', ')}`);
    witness(
      `[left on the old system] ${LEFT_ON_OLD_SYSTEM.map((entry) => `${entry.label}: ${entry.tables.join(', ')}`).join(' | ')}`
    );
    expect([...MOVING_TABLES]).toEqual([
      'documents',
      'document_assets',
      'sources',
      'passages',
      'file_objects',
    ]);
    const leftTables = LEFT_ON_OLD_SYSTEM.flatMap((entry) => [...entry.tables]);
    expect(leftTables).toEqual(['conversations', 'chat_messages', 'citations']);
    for (const entry of LEFT_ON_OLD_SYSTEM) {
      expect(entry.reason).toBe(LEFT_ON_OLD_SYSTEM_REASON);
      for (const table of entry.tables) {
        expect(MOVING_TABLES).not.toContain(table);
      }
    }
    expect(LEFT_ON_OLD_SYSTEM.map((entry) => entry.label)).toEqual(['chat history', 'citations']);

    // ── The registration array exists and is the runner's default list.
    expect(Array.isArray(STAGES)).toBe(true);
    for (const stage of STAGES) {
      expect(typeof stage.order).toBe('number');
      expect(typeof stage.name).toBe('string');
    }

    // ── An empty registry runs no stage and writes no checkpoint.
    const emptyDir = scratch('stages-empty');
    const emptyReport = await runStages({
      snapshotDir: emptyDir,
      env,
      stages: [],
      bundle: openBundle(bundleDir),
    });
    expect(emptyReport.ran).toEqual([]);
    expect(existsSync(checkpointPath(emptyDir, env))).toBe(false);
  }, 240_000);
});
