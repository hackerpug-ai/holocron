/**
 * MOVE-008 — the cutover's catch-up copy, timed stage by stage.
 *
 * What this lane proves, against real services only:
 *
 * - On the rehearsed fixture, `bin/holo migrate delta-time --snapshot <run>/snap
 *   --env rehearsal --days 7` prints the rows the window holds, one timing line
 *   each for `export`, `delta import` (with `applyDelta`'s rows per second),
 *   `files`, `vectors` and `counts`, then one `total` line stating the
 *   measurement beside the 10-minute cutover pause in seconds and in minutes.
 *   It exits 0 whether the total is inside the bound or beyond it: this is a
 *   measurement for Sprint 07, never a verdict.
 * - `<run>/snap/delta-timing.json` holds the same total the `total` line
 *   printed, the window's row counts and `bound_seconds: 600`, in snake_case.
 * - The full bundle under `<run>/snap/bundle/` is byte-identical afterwards,
 *   because the `export` stage's own verify compares it with the snapshot.
 * - The next `bin/holo migrate parity --searches …` ends `move: done`: the rows
 *   removed were copied back through `applyDelta` and the registered `r2-upload`
 *   stage, and the Worker's real re-embedding replaced every deleted vector.
 * - No `--env`, `--env preview` and an environment `packages/archive/wrangler.jsonc`
 *   does not name are each refused with exit 2 before any request is built.
 *
 * Everything the run touches is real: the operator CLI as a subprocess, the
 * fixture snapshot's restored Postgres 18 on this machine, and the rehearsal
 * stack's own D1, R2 bucket, Vectorize index and the Workers AI embedding the
 * deployed Worker's minute cron performs.
 *
 * Nothing here is mocked, stubbed or skipped. Every prerequisite this lane needs
 * (the snapshot runner, the rehearsal environment, its reset, its rehearsal and
 * its vector poll) belongs to another task in this sprint; when one is missing
 * the lane fails with a sentence that names it, so a red run is never mistaken
 * for a green one.
 *
 * Run (worktree root):
 *   PLATFORM_IT=1 pnpm vitest run --project integration \
 *     packages/platform/tests/integration/migrate/delta-time.test.ts \
 *     -t "MOVE-DELTA-TIME"
 */
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { z } from 'zod';
import { DEFAULT_HOLOCRON_NONPROD_DATABASE_URL } from '../../../src/db/connection.ts';
import {
  SEARCH_CORPUS_DOCUMENTS,
  SEARCH_CORPUS_PUBLIC_NS,
} from '../../../src/db/fixtures/search-corpus.ts';
import { MIGRATE_EXIT } from '../../../src/migrate/source.ts';
import { requirePlatformIt } from '../helpers/require-platform-it.ts';
import { buildFixtureWorld, type FixtureWorld } from './harness/fixture-world.ts';

requirePlatformIt('MOVE-008 MOVE-DELTA-TIME');

const execFileAsync = promisify(execFile);

/** This file → migrate → integration → tests → platform → repo. */
const HERE = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(HERE, '../../../../..');

/** The operator CLI, run exactly as the operator runs it. */
const HOLO = join(REPO_ROOT, 'bin/holo');

/** The environment this lane rehearses into, and the only one it may write. */
const ENV = 'rehearsal';

/** The window the contract names: the days before the snapshot's watermark. */
const DAYS = 7;

/** How long one short `bin/holo` call may take. */
const CLI_TIMEOUT_MS = 180_000;

/** How long the real runner may take to copy the fixture onto the archive. */
const REHEARSE_TIMEOUT_MS = 900_000;

/** How long the vectors may take to appear: about 8 minutes for 200 documents. */
const VECTORS_TIMEOUT_MS = 1_500_000;

/** How often the lane asks whether the vectors are complete. */
const VECTORS_POLL_MS = 15_000;

/**
 * How long one `delta-time` run may take.
 *
 * The run re-embeds every replayed document through the deployed Worker's
 * minute cron — 25 documents a pass — so the wait is the measurement, and a
 * generous ceiling here only keeps a wedged run from hanging the lane.
 */
const DELTA_TIMEOUT_MS = 5_400_000;

/** How long the verdict after the run may take: counts plus five searches. */
const PARITY_TIMEOUT_MS = 1_500_000;

/**
 * How long one `holo migrate reset` may take.
 *
 * The reset waits for the rehearsal index to drain, and that drain is the
 * product's own budget (`DEFAULT_VECTOR_WAIT_MS`, 1,800 s). A CLI ceiling shorter
 * than the budget it is waiting on kills a reset that is working correctly, so
 * this must exceed the reset's own 1,800 s drain budget.
 */
const RESET_TIMEOUT_MS = 1_900_000;

/**
 * How long the lane's own case may take.
 *
 * The case makes one snapshot, up to two resets, one rehearsal, one vector wait,
 * the timed catch-up copy, one parity verdict and three short refusals. A case
 * ceiling shorter than the sum of the calls it makes kills a working lane before
 * the product can answer, so this is that sum rather than a guess.
 */
const CASE_TIMEOUT_MS =
  REHEARSE_TIMEOUT_MS * 2 +
  RESET_TIMEOUT_MS * 2 +
  VECTORS_TIMEOUT_MS +
  DELTA_TIMEOUT_MS +
  PARITY_TIMEOUT_MS +
  CLI_TIMEOUT_MS * 4;

/** `e2eUuid('b', n)` — the fixture corpus's own document id for document n. */
function fixtureDocumentId(n: number): string {
  return `00000000-0000-4000-8000-${`b${n.toString(16).padStart(11, '0')}`}`;
}

/** Document 20 — the neighbor whose title and text hold none of q01's words. */
const NEIGHBOR_ID = fixtureDocumentId(20);
/** Document 18 — the document the batch-size sentence appears in. */
const BATCHING_ID = fixtureDocumentId(18);

/**
 * The five searches, spelled out exactly as this task's FIXTURES block names
 * them, including the amendment that moved q01 to the measured query. The file
 * is handed to `bin/holo migrate parity`, so a wrong line here would fail the
 * verdict for a reason that has nothing to do with the catch-up copy.
 */
const FIXTURE_SEARCHES: readonly { readonly query: string; readonly document: string }[] = [
  { query: 'frugal tariff math', document: NEIGHBOR_ID },
  {
    query: 'Batch size above 32 stops improving throughput on the smaller node',
    document: BATCHING_ID,
  },
  {
    query: 'Diminishing returns of deep batching',
    document: 'Diminishing returns of deep batching',
  },
  { query: 'Vendor price ladders for model APIs', document: 'Vendor price ladders for model APIs' },
  {
    query: 'Last-writer-wins registers are a trap for structured data',
    document: 'Last-writer-wins registers are a trap for structured data',
  },
];

/** The three lines that name their document by exact title, paired with its number. */
const TITLE_NAMED_LINES: readonly (readonly [number, number])[] = [
  [2, 22],
  [3, 28],
  [4, 40],
];

/**
 * The two lines that name their document by id, paired with the corpus document
 * that id belongs to. Checked at run time, so a corpus change fails loudly
 * instead of quietly resolving to another document.
 */
const ID_NAMED_LINES: readonly (readonly [number, number, string])[] = [
  [0, 20, NEIGHBOR_ID],
  [1, 18, BATCHING_ID],
];

/** The corpus's own title for document n. */
function corpusTitle(n: number): string {
  const entry = SEARCH_CORPUS_DOCUMENTS.find((candidate) => candidate.n === n);
  if (entry === undefined) throw new Error(`the corpus holds no document ${String(n)}`);
  return entry.title;
}

/** One `bin/holo` call as the operator makes it: exit code and both streams. */
type HoloRun = {
  readonly status: number;
  readonly stdout: string;
  readonly stderr: string;
};

async function runHolo(
  args: readonly string[],
  env: NodeJS.ProcessEnv,
  timeoutMs: number = CLI_TIMEOUT_MS
): Promise<HoloRun> {
  try {
    const result = await execFileAsync(HOLO, [...args], {
      cwd: REPO_ROOT,
      env,
      timeout: timeoutMs,
      maxBuffer: 64 * 1024 * 1024,
    });
    return { status: 0, stdout: result.stdout, stderr: result.stderr };
  } catch (error) {
    const failure = error as {
      code?: unknown;
      stdout?: string;
      stderr?: string;
      signal?: string;
    };
    const status = typeof failure.code === 'number' ? failure.code : 70;
    return { status, stdout: failure.stdout ?? '', stderr: failure.stderr ?? '' };
  }
}

/**
 * The environment `holo migrate vectors` needs to read the local fleet's ledger.
 *
 * That command reports how many embedding calls the fleet served, counted from
 * `inference_telemetry` in the operator's nonprod database. Its resolver falls
 * back to the legacy `holocron` database name when `DATABASE_URL` is unset, and
 * that database carries no `inference_telemetry` relation, so the prerequisite
 * refuses with exit 4 on a shell that never exported the variable and the poll
 * below would never see its line. Naming the platform's own nonprod database is
 * the same connection the platform provisions; it is a read of one count, and no
 * other command this lane runs looks at `DATABASE_URL` at all.
 */
function vectorsEnv(): NodeJS.ProcessEnv {
  return {
    ...process.env,
    DATABASE_URL: process.env.DATABASE_URL ?? DEFAULT_HOLOCRON_NONPROD_DATABASE_URL,
  };
}

/** The secret `holo clients issue` prints, and nothing else. */
function secretOf(stdout: string): string {
  const match = /^secret: (.+)$/m.exec(stdout);
  const secret = match?.[1]?.trim() ?? '';
  if (secret === '') throw new Error(`holo clients issue printed no secret:\n${stdout}`);
  return secret;
}

/** A captured stream with every live key removed: no key reaches a log. */
function redact(text: string, secrets: readonly string[]): string {
  let out = text;
  for (const secret of secrets) {
    if (secret !== '') out = out.split(secret).join('<the archive key>');
  }
  return out;
}

/** The snapshot directory the real runner made for this run. */
function snapshotPath(runDir: string): string {
  return join(runDir, 'snap');
}

/** The known-answer file this run writes. */
function knownAnswersPath(runDir: string): string {
  return join(runDir, 'known-answers.json');
}

/** The timing record this task writes beside the snapshot. */
function timingPath(runDir: string): string {
  return join(snapshotPath(runDir), 'delta-timing.json');
}

/**
 * The five searches the fixture file holds, checked against the corpus before
 * the file is written, so a corpus change fails loudly instead of quietly
 * resolving to another document.
 */
function fixtureSearches(): Array<{ query: string; document: string }> {
  for (const [index, n, id] of ID_NAMED_LINES) {
    const line = FIXTURE_SEARCHES[index];
    if (line === undefined) {
      throw new Error(`MOVE-DELTA-TIME's fixture file has no q0${String(index + 1)}`);
    }
    if (line.document !== id) {
      throw new Error(
        `MOVE-DELTA-TIME's q0${String(index + 1)} names "${line.document}", not the corpus's document ${String(n)} (${id})`
      );
    }
    if (id !== fixtureDocumentId(n)) {
      throw new Error(
        `MOVE-DELTA-TIME's q0${String(index + 1)} expects document ${String(n)} to be '${fixtureDocumentId(n)}', and the corpus says '${id}'`
      );
    }
  }
  for (const [index, n] of TITLE_NAMED_LINES) {
    const line = FIXTURE_SEARCHES[index];
    if (line === undefined) {
      throw new Error(`MOVE-DELTA-TIME's fixture file has no q0${String(index + 1)}`);
    }
    const title = corpusTitle(n);
    if (line.document !== title) {
      throw new Error(
        `MOVE-DELTA-TIME's q0${String(index + 1)} names "${line.document}", but the corpus's document ${String(n)} is titled "${title}"`
      );
    }
    if (!(SEARCH_CORPUS_PUBLIC_NS as readonly number[]).includes(n)) {
      throw new Error(
        `MOVE-DELTA-TIME's q0${String(index + 1)} expects document ${String(n)} to be public, and it is not`
      );
    }
  }
  return FIXTURE_SEARCHES.map((line) => ({ query: line.query, document: line.document }));
}

/** The migrate subcommand names this tree registers, read from the group's own usage. */
async function registeredSubcommands(): Promise<readonly string[]> {
  const group = await runHolo(['migrate'], { ...process.env });
  const names: string[] = [];
  for (const line of group.stderr.split('\n')) {
    const match = /^ {2}([a-z][a-z-]*) — /.exec(line);
    if (match?.[1] !== undefined) names.push(match[1]);
  }
  return names;
}

/**
 * Fail closed when the subcommand this task adds is not in the tree yet.
 *
 * This is what a RED run reads: `holo migrate delta-time` cannot answer because
 * the group does not register it, so nothing about the catch-up copy can be
 * measured. It is a statement about this tree, never a skip.
 */
async function requireDeltaTime(): Promise<void> {
  const names = await registeredSubcommands();
  if (names.includes('delta-time')) return;
  throw new Error(
    `MOVE-DELTA-TIME cannot run: the migrate group registers no 'delta-time' subcommand (it has: ${
      names.join(', ') || '(none)'
    }). MOVE-008's 'holo migrate delta-time --snapshot <dir> --env rehearsal --days 7' is what times the cutover's catch-up copy, so nothing was measured.`
  );
}

/** `sha256` of one file's bytes, so a bundle can be proven unchanged. */
function digestOf(file: string): string {
  return createHash('sha256').update(readFileSync(file)).digest('hex');
}

/** Every file under `dir`, relative, with its digest — the bundle's whole state. */
function treeDigest(dir: string): Record<string, string> {
  const digests: Record<string, string> = {};
  const walk = (relative: string): void => {
    const absolute = join(dir, relative);
    for (const entry of readdirSync(absolute, { withFileTypes: true })) {
      const child = relative === '' ? entry.name : `${relative}/${entry.name}`;
      if (entry.isDirectory()) walk(child);
      else digests[child] = digestOf(join(dir, child));
    }
  };
  walk('');
  return digests;
}

/** The one timing line a leg prints: `export 1.2 s`, `vectors 412.0 s`. */
function legSeconds(stdout: string, leg: string): number {
  const pattern = new RegExp(`^${leg} (\\d+\\.\\d) s`, 'm');
  const match = pattern.exec(stdout);
  if (match?.[1] === undefined) {
    throw new Error(`delta-time printed no '${leg}' timing line:\n${stdout}`);
  }
  return Number(match[1]);
}

/** The `delta import` line's own text, so its rows-per-second can be read. */
function deltaImportLine(stdout: string): string {
  const line = stdout.split('\n').find((entry) => entry.startsWith('delta import '));
  if (line === undefined) throw new Error(`delta-time printed no 'delta import' line:\n${stdout}`);
  return line;
}

/** The `total` line, split into the numbers it states beside the bound. */
function totalLine(stdout: string): {
  readonly line: string;
  readonly seconds: number;
  readonly minutes: number;
  readonly remainder: number;
  readonly inside: boolean;
  readonly overMinutes: number;
  readonly overSeconds: number;
} {
  const line = stdout.split('\n').find((entry) => entry.startsWith('total '));
  if (line === undefined) throw new Error(`delta-time printed no 'total' line:\n${stdout}`);
  const inside = /^total (\d+) s \((\d+) min (\d+) s\) — inside the 10-minute cutover pause$/.exec(
    line
  );
  if (inside !== null) {
    return {
      line,
      seconds: Number(inside[1]),
      minutes: Number(inside[2]),
      remainder: Number(inside[3]),
      inside: true,
      overMinutes: 0,
      overSeconds: 0,
    };
  }
  const over =
    /^total (\d+) s \((\d+) min (\d+) s\) — longer than the 10-minute cutover pause by (\d+) min (\d+) s$/.exec(
      line
    );
  if (over !== null) {
    return {
      line,
      seconds: Number(over[1]),
      minutes: Number(over[2]),
      remainder: Number(over[3]),
      inside: false,
      overMinutes: Number(over[4]),
      overSeconds: Number(over[5]),
    };
  }
  throw new Error(`delta-time's total line states no bound in the contract's words: '${line}'`);
}

/** The `catch-up copy of …` line, split into its three counts and its window. */
function catchUpLine(stdout: string): {
  readonly line: string;
  readonly documents: number;
  readonly passages: number;
  readonly fileObjects: number;
} {
  const line = stdout.split('\n').find((entry) => entry.startsWith('catch-up copy of '));
  if (line === undefined)
    throw new Error(`delta-time printed no 'catch-up copy of' line:\n${stdout}`);
  const match =
    /^catch-up copy of ([\d,]+) documents, ([\d,]+) passages, ([\d,]+) file objects \(the (\d+) days before the snapshot\)$/.exec(
      line
    );
  if (match === null) {
    throw new Error(`delta-time's catch-up line is not the contract's shape: '${line}'`);
  }
  const count = (text: string | undefined): number => Number((text ?? '').replaceAll(',', ''));
  return {
    line,
    documents: count(match[1]),
    passages: count(match[2]),
    fileObjects: count(match[3]),
  };
}

/** The shape `delta-timing.json` must hold: snake_case, with the bound stated. */
const timingSchema = z.object({
  window: z.object({
    days: z.number().int().positive(),
    since: z.string().min(1),
    until: z.string().min(1),
    watermark: z.string().min(1),
  }),
  rows: z.object({
    documents: z.number().int().nonnegative(),
    sources: z.number().int().nonnegative(),
    passages: z.number().int().nonnegative(),
    attachments: z.number().int().nonnegative(),
    file_objects: z.number().int().nonnegative(),
  }),
  seconds: z.object({
    export: z.number().nonnegative(),
    delta_import: z.number().nonnegative(),
    files: z.number().nonnegative(),
    vectors: z.number().nonnegative(),
    counts: z.number().nonnegative(),
  }),
  total_seconds: z.number().int().nonnegative(),
  bound_seconds: z.number().int().positive(),
  inside_bound: z.boolean(),
});

/** The sentence a call with no `--env` must print, before any request is built. */
const PRODUCTION_SENTENCE =
  'production is never read or written by a rehearsal command; pass --env <rehearsal stack>';

describe('MOVE-DELTA-TIME', () => {
  let runDir = '';
  let key = '';
  let world: FixtureWorld | null = null;

  beforeAll(async () => {
    // The RED this task starts from: the subcommand does not exist yet.
    await requireDeltaTime();
    runDir = mkdtempSync(join(tmpdir(), 'move-008-'));
    // The old system's own data model, filled by the old system's own tools: the
    // source the real snapshot runner copies, so the fixture is the commit corpus
    // as the old product writes it — never a hand-built one.
    world = await buildFixtureWorld(runDir, { runId: `move008_flow_${String(process.pid)}` });
  }, 1_500_000);

  afterAll(async () => {
    if (key !== '') {
      await runHolo(['clients', 'revoke', `migrate-${String(process.pid)}`, '--env', ENV], {
        ...process.env,
      });
    }
    if (world !== null) await world.stop();
    if (runDir !== '') rmSync(runDir, { recursive: true, force: true });
  }, 300_000);

  it('MOVE-DELTA-TIME', { timeout: CASE_TIMEOUT_MS }, async () => {
    if (world === null) throw new Error('the fixture world did not build');
    const searches = fixtureSearches();
    writeFileSync(knownAnswersPath(runDir), `${JSON.stringify(searches, null, 2)}\n`, 'utf8');

    // ── the fixture snapshot, made by the real runner ──────────────────────
    const made = await runHolo(
      [
        'migrate',
        'snapshot',
        '--source',
        world.databaseUrl,
        '--blobs',
        world.blobDir,
        '--to',
        snapshotPath(runDir),
        '--json',
      ],
      { ...process.env },
      REHEARSE_TIMEOUT_MS
    );
    if (made.status !== 0) {
      throw new Error(
        `MOVE-DELTA-TIME cannot run: the fixture snapshot runner (holo migrate snapshot) did not answer (exit ${String(made.status)}): ${made.stderr.trim()} Nothing was measured.`
      );
    }
    expect(existsSync(join(snapshotPath(runDir), 'manifest.json'))).toBe(true);

    // ── an empty rehearsal archive, a read key, and the real rehearsal ──────
    // LOAD-001's reset drains Vectorize asynchronously; a first attempt that
    // reports the drain (not a product result) is answered by a second call.
    const resetFirst = await runHolo(
      ['migrate', 'reset', '--env', ENV],
      { ...process.env },
      RESET_TIMEOUT_MS
    );
    const reset =
      resetFirst.status === 0
        ? resetFirst
        : await runHolo(['migrate', 'reset', '--env', ENV], { ...process.env }, RESET_TIMEOUT_MS);
    expect(
      reset.status,
      `holo migrate reset --env ${ENV} exited ${String(resetFirst.status)} then ${String(reset.status)}: ${reset.stderr.trim()}`
    ).toBe(0);

    const issued = await runHolo(
      [
        'clients',
        'issue',
        `migrate-${String(process.pid)}`,
        '--scopes',
        'archive:read',
        '--env',
        ENV,
      ],
      { ...process.env }
    );
    if (issued.status !== 0) {
      throw new Error(`holo clients issue did not answer: ${issued.stderr.trim()}`);
    }
    key = secretOf(issued.stdout);

    const rehearsed = await runHolo(
      [
        'migrate',
        'rehearse',
        '--dataset',
        'fixture',
        '--snapshot',
        snapshotPath(runDir),
        '--env',
        ENV,
      ],
      { ...process.env },
      REHEARSE_TIMEOUT_MS
    );
    expect(rehearsed.status, `holo migrate rehearse: ${rehearsed.stderr.trim()}`).toBe(0);
    expect(rehearsed.stdout).toContain('rehearsal copied');

    const vectorsDeadline = Date.now() + VECTORS_TIMEOUT_MS;
    let vectors = '';
    while (Date.now() < vectorsDeadline) {
      const poll = await runHolo(
        ['migrate', 'vectors', '--env', ENV],
        vectorsEnv(),
        CLI_TIMEOUT_MS
      );
      vectors = `${poll.stdout}\n${poll.stderr}`;
      if (poll.status === 0 && vectors.includes('missing 0, extra 0')) break;
      await new Promise((wake) => setTimeout(wake, VECTORS_POLL_MS));
    }
    expect(vectors).toContain('missing 0, extra 0');

    // ── the full bundle, before the catch-up copy touches anything ──────────
    const bundleDir = join(snapshotPath(runDir), 'bundle');
    const bundleBefore = treeDigest(bundleDir);
    expect(Object.keys(bundleBefore).length).toBeGreaterThan(0);

    // ── the catch-up copy, timed ───────────────────────────────────────────
    const delta = await runHolo(
      [
        'migrate',
        'delta-time',
        '--snapshot',
        snapshotPath(runDir),
        '--env',
        ENV,
        '--days',
        String(DAYS),
      ],
      { ...process.env },
      DELTA_TIMEOUT_MS
    );
    const deltaWords = redact(
      `holo migrate delta-time exited ${String(delta.status)}; stdout:\n${delta.stdout}\nstderr:\n${delta.stderr}`,
      [key]
    );
    expect(delta.status, deltaWords).toBe(0);

    // The lane's transcript for the evidence gate: a passing run would otherwise
    // print none of the five timing lines, the total, or `delta-timing.json`, and
    // the gate reads exactly those lines to see the measurement that was taken.
    process.stdout.write(`\n--- holo migrate delta-time ---\n${delta.stdout}`);

    // TC-4: the window holds every fixture document.
    const catchUp = catchUpLine(delta.stdout);
    expect(catchUp.documents, deltaWords).toBe(200);
    expect(catchUp.fileObjects, deltaWords).toBe(3);
    expect(catchUp.line, deltaWords).toContain(`(the ${String(DAYS)} days before the snapshot)`);

    // TC-1: one timing line per leg, the delta import naming its rows per second.
    for (const leg of ['export', 'delta import', 'files', 'vectors', 'counts']) {
      if (leg === 'delta import') continue;
      expect(legSeconds(delta.stdout, leg), deltaWords).toBeGreaterThanOrEqual(0);
    }
    expect(deltaImportLine(delta.stdout), deltaWords).toMatch(
      /^delta import \d+\.\d s \(.+ a second.*\)$/
    );

    // The measurement, stated beside the bound in seconds and in minutes, and
    // never claimed as a pass for Sprint 07.
    const total = totalLine(delta.stdout);
    expect(total.minutes, deltaWords).toBe(Math.floor(total.seconds / 60));
    expect(total.remainder, deltaWords).toBe(total.seconds % 60);
    expect(delta.stdout, deltaWords).not.toMatch(/\bpass(ed)?\b/i);

    // TC-5: the record holds the same total, the window's rows and the bound.
    expect(existsSync(timingPath(runDir)), deltaWords).toBe(true);
    expect(delta.stdout, deltaWords).toContain(`recorded in ${timingPath(runDir)}`);
    const timing = timingSchema.parse(JSON.parse(readFileSync(timingPath(runDir), 'utf8')));
    // The record itself, so the gate reads the file the run wrote rather than
    // only the numbers it printed about it.
    process.stdout.write(
      `\n--- ${timingPath(runDir)} ---\n${readFileSync(timingPath(runDir), 'utf8')}`
    );
    expect(timing.total_seconds, deltaWords).toBe(total.seconds);
    expect(timing.rows.documents, deltaWords).toBe(catchUp.documents);
    expect(timing.rows.passages, deltaWords).toBe(catchUp.passages);
    expect(timing.rows.file_objects, deltaWords).toBe(catchUp.fileObjects);
    expect(timing.window.days, deltaWords).toBe(DAYS);
    expect(timing.bound_seconds, deltaWords).toBe(600);
    expect(timing.inside_bound, deltaWords).toBe(total.seconds <= 600);
    for (const leg of Object.values(timing.seconds))
      expect(leg, deltaWords).toBeGreaterThanOrEqual(0);

    // The export stage's own verify must still pass: the full bundle is untouched.
    expect(treeDigest(bundleDir), deltaWords).toEqual(bundleBefore);

    // ── TC-2: the move is done again after the catch-up copy ───────────────
    const parity = await runHolo(
      [
        'migrate',
        'parity',
        '--snapshot',
        snapshotPath(runDir),
        '--env',
        ENV,
        '--searches',
        knownAnswersPath(runDir),
      ],
      { ...process.env, HOLO_ARCHIVE_KEY: key },
      PARITY_TIMEOUT_MS
    );
    const parityWords = redact(
      `holo migrate parity exited ${String(parity.status)}; stdout:\n${parity.stdout}\nstderr:\n${parity.stderr}`,
      [key]
    );
    expect(parity.status, parityWords).toBe(MIGRATE_EXIT.ok);
    const parityLinesOut = parity.stdout.trimEnd().split('\n');
    expect(parityLinesOut.at(-1), parityWords).toBe('move: done');
    process.stdout.write(`\n--- holo migrate parity ---\n${parity.stdout}`);

    // ── TC-3: no `--env` is refused before any request is built ────────────
    const noEnv = await runHolo(
      ['migrate', 'delta-time', '--snapshot', snapshotPath(runDir), '--days', String(DAYS)],
      { ...process.env }
    );
    expect(noEnv.status).toBe(MIGRATE_EXIT.refused);
    expect(noEnv.stderr).toContain(PRODUCTION_SENTENCE);
    expect(noEnv.stdout).not.toContain('catch-up copy of');

    // ── the other two refusals the contract names ──────────────────────────
    const preview = await runHolo(
      [
        'migrate',
        'delta-time',
        '--snapshot',
        snapshotPath(runDir),
        '--env',
        'preview',
        '--days',
        String(DAYS),
      ],
      { ...process.env }
    );
    expect(preview.status).toBe(MIGRATE_EXIT.refused);
    expect(preview.stdout).not.toContain('catch-up copy of');
    expect(preview.stderr).toContain('preview');

    const unnamed = await runHolo(
      [
        'migrate',
        'delta-time',
        '--snapshot',
        snapshotPath(runDir),
        '--env',
        'not-an-archive',
        '--days',
        String(DAYS),
      ],
      { ...process.env }
    );
    expect(unnamed.status).toBe(MIGRATE_EXIT.refused);
    expect(unnamed.stdout).not.toContain('catch-up copy of');
    expect(unnamed.stderr).toContain('not-an-archive');
  });
});
