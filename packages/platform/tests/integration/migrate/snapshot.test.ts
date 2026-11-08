/**
 * MOVE-004 — `holo migrate snapshot` takes one consistent copy of the old
 * system's content tables and its file bytes onto this machine, and refuses
 * while the old system is being written.
 *
 * What this lane proves, against real services only:
 *
 * - AC-1 / TC-1: `bin/holo migrate snapshot --source <fixture url> --blobs
 *   <run>/blobs --to <run>/snap` exits 0 on the quiet fixture world, prints
 *   `documents 200`, `file objects 3 — bytes copied, every sha256 matches` and
 *   `snapshot ready: <run>/snap (dataset fixture)`, and the restored cluster
 *   under `<run>/snap/pg` answers every copied table's `count(*)` equal to the
 *   fixture database's.
 * - TC-2: each of the three files under `<run>/snap/blobs` hashes to its own
 *   name, and those names are the fixture's `file_objects.content_hash` values.
 * - TC-5 / TC-6: `manifest.json` `stays` lists `queue_jobs` with its bytes and a
 *   one-line reason, and the restored cluster holds no `queue_jobs` table.
 * - TC-3: with the old system's real scheduler writing the fixture world, the
 *   same command exits 3, names the writer, ends `Nothing was copied.` and
 *   creates no `<run>/snap2`.
 * - TC-4 / TC-7: once the scheduler is stopped, the same `--to <run>/snap`
 *   exits 2 with `already holds a snapshot taken at`, and the first manifest's
 *   sha256 is unchanged.
 *
 * Gating (never a skip): without `PLATFORM_IT=1` the lane throws its named
 * refusal in `beforeAll`; when the fleet's `embed` role is down the old
 * system's own seed refuses before writing a row, and that refusal fails here.
 *
 * The runner writes nothing and stops nothing on the old system: the only
 * process this file stops is the scheduler it started itself.
 *
 * Run (worktree root):
 *   PLATFORM_IT=1 pnpm vitest run --project integration \
 *     packages/platform/tests/integration/migrate/snapshot.test.ts \
 *     -t "MOVE-SNAPSHOT"
 */
import type { ChildProcess } from 'node:child_process';
import { execFile, spawn } from 'node:child_process';
import {
  closeSync,
  existsSync,
  mkdtempSync,
  openSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import postgres from 'postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sha256Hex } from '../../../src/blob/utils.ts';
import {
  readSnapshotManifest,
  type SnapshotManifest,
} from '../../../src/migrate/snapshot-layout.ts';
import { type MigrateSource, openSource } from '../../../src/migrate/source.ts';
import { buildFixtureWorld, type FixtureWorld } from './harness/fixture-world.ts';

const execFileAsync = promisify(execFile);

const PLATFORM_IT = process.env.PLATFORM_IT === '1';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(HERE, '../../../../..');
/** The operator's own CLI, run exactly as the operator runs it: `bin/holo`. */
const HOLO = join(REPO_ROOT, 'bin', 'holo');

/** The old system's scheduler entrypoint, run by its own container in production. */
const SCHEDULER_ENTRYPOINT = 'packages/platform/src/queue/scheduler-worker.ts';

/** The eight content tables the snapshot copies, in the order the copy names them. */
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

/** The five queue bookkeeping tables that stay behind, and are named as such. */
const QUEUE_TABLES = ['job_runs', 'queue_effects', 'queue_inbox', 'queue_jobs', 'queue_outbox'];

/** The fixture world's pinned document count and its three committed PNGs. */
const FIXTURE_DOCUMENT_COUNT = 200;
const FIXTURE_FILE_OBJECTS = 3;

/** A seed child process (200 documents plus their embeddings) may take minutes. */
const FIXTURE_TIMEOUT_MS = 900_000;
/** One snapshot, one writer watch and one refusal are each minutes at most. */
const TEST_TIMEOUT_MS = 900_000;
/** How long the scheduler may take to write its first `job_runs` row. */
const FIRST_FIRE_WAIT_MS = 300_000;
/** How long the fixture world may keep reading as written after the stop. */
const QUIET_WAIT_MS = 300_000;

let runDir = '';
let snapDir = '';
let snap2Dir = '';
let fixture: FixtureWorld | null = null;
let probe: postgres.Sql | null = null;
let scheduler: ChildProcess | null = null;
let schedulerLog = '';
/** The first manifest's digest, read before the refused run and compared after it. */
let manifestSha = '';

/** The fixture world, built once for the lane. */
function world(): FixtureWorld {
  if (fixture === null) throw new Error('MOVE-004: the fixture world was not built');
  return fixture;
}

/** The lane's own read-only probe of the private fixture cluster. */
function sql(): postgres.Sql {
  if (probe === null) throw new Error('MOVE-004: the fixture probe was not opened');
  return probe;
}

/** Sleep without a dependency. */
function sleep(ms: number): Promise<void> {
  return new Promise((done) => setTimeout(done, ms));
}

/**
 * Print one line of evidence straight to the terminal.
 *
 * The reporter swallows `console.log` of a passing test, and this lane's proof
 * IS what the operator read: the runner's own lines.
 */
function witness(line: string): void {
  process.stdout.write(`${line}\n`);
}

/** Run `bin/holo …` exactly as the operator does, capturing both streams. */
async function holo(
  args: readonly string[],
  timeoutMs = 180_000
): Promise<{ code: number; stdout: string; stderr: string }> {
  try {
    const result = await execFileAsync(HOLO, [...args], {
      cwd: REPO_ROOT,
      timeout: timeoutMs,
      maxBuffer: 64 * 1024 * 1024,
    });
    return { code: 0, stdout: result.stdout, stderr: result.stderr };
  } catch (error) {
    const failure = error as { code?: unknown; stdout?: string; stderr?: string };
    return {
      code: typeof failure.code === 'number' ? failure.code : -1,
      stdout: failure.stdout ?? '',
      stderr: failure.stderr ?? '',
    };
  }
}

/** One `count(*)` through the read-only reader. */
async function countRows(source: MigrateSource, table: string): Promise<number> {
  const rows = await source.query<{ n: string }>(`select count(*)::bigint as n from "${table}"`);
  return Number(rows[0]?.n ?? -1);
}

/** Every file under `dir`, at any depth. */
function filesUnder(dir: string): string[] {
  if (!existsSync(dir)) return [];
  const found: string[] = [];
  for (const entry of readdirSync(dir)) {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) found.push(...filesUnder(path));
    else found.push(path);
  }
  return found.sort();
}

/** `select count(*) from job_runs` on the fixture world. */
async function jobRunCount(): Promise<number> {
  const rows = await sql()`select count(*)::bigint as n from job_runs`;
  return Number(rows[0]?.n ?? 0);
}

/** The tail of the scheduler's own output, so the evidence shows what it logged. */
function schedulerTail(lines = 25): string {
  if (schedulerLog.length === 0) return '(no scheduler log)';
  try {
    return readFileSync(schedulerLog, 'utf8').trimEnd().split('\n').slice(-lines).join('\n');
  } catch {
    return '(scheduler log unreadable)';
  }
}

/**
 * Start the old system's real scheduler against the fixture world in its own
 * process group, exactly as MOVE-003's lane does: cadence 1 s, poll 200 ms.
 */
function startScheduler(): ChildProcess {
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    DATABASE_URL: world().databaseUrl,
    HOLO_SCHEDULER_CADENCE_MS: '1000',
    HOLO_SCHEDULER_POLL_MS: '200',
  };
  delete env.HOLO_SCHEDULER_FULCRUM;
  delete env.HOLO_SCHEDULER_FULCRUM_TICK;
  delete env.HOLO_SCHEDULER_EVAL_AT;
  delete env.HOLO_SCHEDULER_ONCE;

  const fd = openSync(schedulerLog, 'a');
  try {
    const child = spawn(process.env.BUN_BIN ?? 'bun', [join(REPO_ROOT, SCHEDULER_ENTRYPOINT)], {
      cwd: REPO_ROOT,
      env,
      detached: true,
      stdio: ['ignore', fd, fd],
    });
    child.unref();
    if (child.pid === undefined) throw new Error('MOVE-004: the scheduler did not start');
    return child;
  } finally {
    closeSync(fd);
  }
}

/** Stop the scheduler's whole process group — the only process this lane stops. */
function stopScheduler(): void {
  if (scheduler?.pid === undefined) return;
  try {
    process.kill(-scheduler.pid, 'SIGKILL');
  } catch {
    // Already gone: the quiet watch below is the confirmation, not this call.
  }
  scheduler = null;
}

/**
 * Wait until the runner itself says the fixture world is quiet.
 *
 * The verdict is changed rows over a window, so this polls the runner's own
 * `writers` answer rather than assuming a fixed sleep is long enough.
 */
async function waitForQuiet(): Promise<{ code: number; output: string }> {
  const deadline = Date.now() + QUIET_WAIT_MS;
  let last = { code: -1, output: '(the writers check never ran)' };
  while (Date.now() < deadline) {
    const answer = await holo([
      'migrate',
      'writers',
      '--source',
      world().databaseUrl,
      '--watch',
      '5',
    ]);
    last = { code: answer.code, output: `${answer.stdout}${answer.stderr}` };
    if (answer.code === 0) return last;
    await sleep(2_000);
  }
  return last;
}

beforeAll(async () => {
  if (!PLATFORM_IT) {
    throw new Error(
      'MOVE-004 MOVE-SNAPSHOT refuses to run without PLATFORM_IT=1 (never in CI, never skipped)'
    );
  }
  runDir = mkdtempSync(join(tmpdir(), 'move-004-'));
  snapDir = join(runDir, 'snap');
  snap2Dir = join(runDir, 'snap2');
  schedulerLog = join(runDir, 'scheduler.log');
  fixture = await buildFixtureWorld(runDir, { runId: `m004_${process.pid.toString(36)}` });
  probe = postgres(fixture.databaseUrl, { max: 1, prepare: false, onnotice: () => {} });
}, FIXTURE_TIMEOUT_MS);

afterAll(async () => {
  stopScheduler();
  await probe?.end({ timeout: 5 }).catch(() => undefined);
  await fixture?.stop();
  if (runDir.length > 0) rmSync(runDir, { recursive: true, force: true });
}, TEST_TIMEOUT_MS);

describe('MOVE-SNAPSHOT', () => {
  it(
    'AC-1 TC-1 TC-2 TC-5 TC-6: the quiet snapshot restores every content table, re-hashes every blob and records what stayed behind',
    async () => {
      const first = await holo(
        [
          'migrate',
          'snapshot',
          '--source',
          world().databaseUrl,
          '--blobs',
          world().blobDir,
          '--to',
          snapDir,
        ],
        TEST_TIMEOUT_MS
      );
      witness(`[snapshot] exit ${String(first.code)}\n${first.stdout}${first.stderr}`);

      expect(first.code, 'the quiet snapshot exits 0').toBe(0);
      expect(first.stdout, 'the copied document count is printed').toContain(
        `documents ${FIXTURE_DOCUMENT_COUNT}`
      );
      expect(first.stdout, 'every copied blob was hashed again').toContain(
        `file objects ${FIXTURE_FILE_OBJECTS} — bytes copied, every sha256 matches`
      );
      expect(first.stdout, 'the ready line names the absolute directory and the dataset').toContain(
        `snapshot ready: ${snapDir} (dataset fixture)`
      );
      expect(first.stdout, 'a landed subcommand never reports itself missing').not.toContain(
        'unknown subcommand'
      );

      // ── TC-1: the restored cluster answers every copied table's count.
      const restored = await openSource(snapDir);
      const origin = await openSource(world().databaseUrl);
      try {
        for (const table of CONTENT_TABLES) {
          const copied = await countRows(restored, table);
          const sourceCount = await countRows(origin, table);
          witness(`[counted] ${table} snapshot=${String(copied)} fixture=${String(sourceCount)}`);
          expect(copied, `the restored ${table} count equals the fixture's`).toBe(sourceCount);
        }
        expect(
          await countRows(restored, 'documents'),
          'the restored world is the 200-document world'
        ).toBe(FIXTURE_DOCUMENT_COUNT);

        // ── TC-6: queue bookkeeping was never copied.
        const queue = await restored.query<{ present: string | null }>(
          `select to_regclass('public.queue_jobs')::text as present`
        );
        witness(`[restored] queue_jobs table: ${String(queue[0]?.present)}`);
        expect(queue[0]?.present, 'the restored cluster holds no queue_jobs table').toBeNull();
      } finally {
        await origin.close();
        await restored.close();
      }

      // ── TC-2: every copied file hashes to its own name, and those names are
      // the fixture's own `content_hash` values.
      const blobs = filesUnder(join(snapDir, 'blobs'));
      witness(`[blobs] ${String(blobs.length)} files under ${join(snapDir, 'blobs')}`);
      expect(blobs, 'the snapshot holds exactly the fixture world’s file objects').toHaveLength(
        FIXTURE_FILE_OBJECTS
      );
      const rows = await sql()`select content_hash from file_objects order by content_hash`;
      const expected = rows.map((row) => String(row.content_hash)).sort();
      const copied = blobs.map((file) => {
        const digest = sha256Hex(readFileSync(file));
        const name = basename(file);
        witness(`[blob] ${name} sha256=${digest} match=${String(digest === name)}`);
        expect(digest, `${file} hashes to its own name`).toBe(name);
        return name;
      });
      expect([...copied].sort(), 'the copied bytes are the fixture’s own file objects').toEqual(
        expected
      );

      // ── TC-5: the manifest records what stayed behind, with its bytes.
      const manifest: SnapshotManifest = readSnapshotManifest(snapDir);
      witness(
        `[manifest] dataset=${manifest.dataset} tables=${JSON.stringify(manifest.tables.map((t) => `${t.name}:${String(t.rows)}`))}`
      );
      witness(
        `[manifest] stays=${JSON.stringify(manifest.stays.filter((s) => QUEUE_TABLES.includes(s.name)))}`
      );
      expect(manifest.dataset, 'a postgres source is the fixture dataset').toBe('fixture');
      expect(manifest.file_objects.count, 'the manifest counts the file objects').toBe(
        FIXTURE_FILE_OBJECTS
      );
      for (const name of QUEUE_TABLES) {
        const stay = manifest.stays.find((entry) => entry.name === name);
        expect(stay, `the manifest lists ${name} as staying behind`).toBeDefined();
        expect(stay?.bytes, `${name} carries its byte count`).toBeGreaterThanOrEqual(0);
        expect(stay?.reason, `${name} carries a one-line reason`).toContain('queue bookkeeping');
      }
      const documents = manifest.tables.find((entry) => entry.name === 'documents');
      expect(documents?.rows, 'the manifest records the copied document count').toBe(
        FIXTURE_DOCUMENT_COUNT
      );
      expect(manifest.watermark.length, 'the manifest records a watermark').toBeGreaterThan(0);

      manifestSha = sha256Hex(readFileSync(join(snapDir, 'manifest.json')));
      witness(`[manifest] sha256=${manifestSha}`);
    },
    TEST_TIMEOUT_MS
  );

  it(
    'AC-1 TC-3: while the old system’s scheduler writes, the snapshot exits 3 and creates nothing',
    async () => {
      expect(await jobRunCount(), 'the fixture world starts with empty queue bookkeeping').toBe(0);

      scheduler = startScheduler();
      const deadline = Date.now() + FIRST_FIRE_WAIT_MS;
      let written = 0;
      while (Date.now() < deadline) {
        written = await jobRunCount();
        if (written > 0) break;
        await sleep(2_000);
      }
      witness(`[scheduler] job_runs=${String(written)}\n${schedulerTail()}`);
      expect(written, 'the real scheduler wrote a job_runs row').toBeGreaterThan(0);

      const refused = await holo(
        [
          'migrate',
          'snapshot',
          '--source',
          world().databaseUrl,
          '--blobs',
          world().blobDir,
          '--to',
          snap2Dir,
        ],
        TEST_TIMEOUT_MS
      );
      witness(`[refused] exit ${String(refused.code)}\n${refused.stdout}${refused.stderr}`);

      expect(refused.code, 'a writer is the group exit code 3').toBe(3);
      expect(refused.stderr, 'the refusal says what the old system is doing').toContain(
        "the old system's database is being written"
      );
      expect(refused.stderr, 'the refusal names the writer it found').toMatch(/writer: /);
      expect(refused.stderr, 'the refusal names the jobs the writer wrote').toMatch(/jobs seen: /);
      expect(
        refused.stderr.trimEnd().endsWith('Nothing was copied.'),
        'the refusal ends with the boundary contract’s one sentence'
      ).toBe(true);
      expect(refused.stdout, 'a refusal never prints the ready line').not.toContain(
        'snapshot ready'
      );
      expect(
        existsSync(snap2Dir),
        'a refusal creates nothing at the directory the operator named'
      ).toBe(false);
    },
    TEST_TIMEOUT_MS
  );

  it(
    'AC-1 TC-4 TC-7: a directory that already holds a snapshot is refused, and its manifest is untouched',
    async () => {
      stopScheduler();
      const quiet = await waitForQuiet();
      witness(`[quiet] exit ${String(quiet.code)}\n${quiet.output}`);
      expect(quiet.code, 'the runner says the fixture world is quiet again').toBe(0);

      const again = await holo(
        [
          'migrate',
          'snapshot',
          '--source',
          world().databaseUrl,
          '--blobs',
          world().blobDir,
          '--to',
          snapDir,
        ],
        TEST_TIMEOUT_MS
      );
      witness(`[already] exit ${String(again.code)}\n${again.stdout}${again.stderr}`);

      expect(again.code, 'a used directory is the group exit code 2').toBe(2);
      expect(again.stderr, 'the refusal names the snapshot it found').toContain(
        'already holds a snapshot taken at'
      );
      expect(again.stdout, 'a refusal never prints the ready line').not.toContain('snapshot ready');
      expect(
        sha256Hex(readFileSync(join(snapDir, 'manifest.json'))),
        'the first manifest’s sha256 is unchanged'
      ).toBe(manifestSha);
      expect(
        filesUnder(join(snapDir, 'blobs')).length,
        'the refused run left the snapshot’s bytes alone'
      ).toBe(FIXTURE_FILE_OBJECTS);
    },
    TEST_TIMEOUT_MS
  );
});
