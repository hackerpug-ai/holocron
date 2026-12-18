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
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { z } from 'zod';
import {
  SEARCH_CORPUS_DOCUMENTS,
  SEARCH_CORPUS_PUBLIC_NS,
} from '../../../src/db/fixtures/search-corpus.ts';
import { CUTOVER_BOUND_SECONDS, describeTotal } from '../../../src/migrate/delta-time.ts';
import { runKnownAnswerSearches } from '../../../src/migrate/known-answers.ts';
import { VECTORIZE_SETTLE_BUDGET_MS } from '../../../src/migrate/load/reembed.ts';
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

/** This candidate checkout's own CLI entry point, pinned against inheritance. */
const HOLO_ENTRY = join(REPO_ROOT, 'packages', 'platform', 'src', 'cli', 'holo.ts');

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
 * Every name Wrangler or the XDG spec reads to decide where tool state lives.
 *
 * A private HOME is not enough on its own: an inherited `XDG_CONFIG_HOME` or
 * `WRANGLER_HOME` can point a child at the operator's stored Wrangler login
 * while `HOME` says otherwise. These are stripped and pinned inside the run's
 * own home, so no hosted child can read a credential outside it.
 */
const TOOL_CONFIG_VARS = [
  'XDG_CONFIG_HOME',
  'XDG_DATA_HOME',
  'XDG_CACHE_HOME',
  'WRANGLER_HOME',
  'WRANGLER_CONFIG',
  'WRANGLER_CONFIG_PATH',
] as const;

/** Pin every Wrangler/XDG location inside `home`, whatever the parent exported. */
function isolateToolConfig(env: NodeJS.ProcessEnv, home: string): void {
  for (const name of TOOL_CONFIG_VARS) delete env[name];
  env.XDG_CONFIG_HOME = join(home, '.config');
  env.XDG_DATA_HOME = join(home, '.local', 'share');
  env.XDG_CACHE_HOME = join(home, '.cache');
  env.WRANGLER_HOME = join(home, '.wrangler');
}

/**
 * The one environment every CLI child gets.
 *
 * `bin/holo:11` reads its entry point from `HOLO_CLI`, and its node_modules
 * fallback reads `HOLO_PRIMARY_ROOT`; a lane that inherited either could serve
 * another checkout. `HOLO_REPO_ROOT` is dropped for the same reason. The entry
 * is pinned to THIS candidate only after those overrides are removed, HOME is
 * always the run's private directory — never the operator's — and Wrangler's
 * config roots are pinned inside it.
 */
function cliEnv(home: string, extra: NodeJS.ProcessEnv = {}): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...process.env };
  delete env.HOLO_CLI;
  delete env.HOLO_PRIMARY_ROOT;
  delete env.HOLO_REPO_ROOT;
  const merged = { ...env, ...extra, HOME: home, HOLO_CLI: HOLO_ENTRY };
  isolateToolConfig(merged, home);
  return merged;
}

/**
 * Run `body` with the same pinned environment in this process, so children the
 * harness spawns indirectly (the old system's own seed) inherit it too.
 *
 * `extra` carries the scoped Cloudflare credential a HOSTED seed needs; the
 * local refusals never pass it, so they stay offline.
 */
async function withCliEnv<T>(
  home: string,
  body: () => Promise<T>,
  extra: NodeJS.ProcessEnv = {}
): Promise<T> {
  const saved: NodeJS.ProcessEnv = { ...process.env };
  process.env.HOME = home;
  process.env.HOLO_CLI = HOLO_ENTRY;
  delete process.env.HOLO_PRIMARY_ROOT;
  delete process.env.HOLO_REPO_ROOT;
  Object.assign(process.env, extra);
  isolateToolConfig(process.env, home);
  try {
    return await body();
  } finally {
    for (const name of Object.keys(process.env)) {
      if (!(name in saved)) delete process.env[name];
    }
    Object.assign(process.env, saved);
  }
}

/**
 * Run `body` with a poisoned parent environment, then restore every name.
 *
 * The positive controls run INSIDE this: an environment builder that forgot to
 * strip an inherited override, a Wrangler/XDG root or a database name is caught
 * by the same values the unpinned negative control proves are hostile.
 */
async function withHostileParent<T>(hostileRoot: string, body: () => Promise<T>): Promise<T> {
  const saved: NodeJS.ProcessEnv = { ...process.env };
  process.env.HOLO_CLI = join(hostileRoot, 'packages', 'platform', 'src', 'cli', 'holo.ts');
  process.env.HOLO_PRIMARY_ROOT = hostileRoot;
  process.env.HOLO_REPO_ROOT = hostileRoot;
  process.env.HOME = join(hostileRoot, 'home');
  process.env.XDG_CONFIG_HOME = join(hostileRoot, 'xdg-config');
  process.env.XDG_DATA_HOME = join(hostileRoot, 'xdg-data');
  process.env.XDG_CACHE_HOME = join(hostileRoot, 'xdg-cache');
  process.env.WRANGLER_HOME = join(hostileRoot, 'wrangler-home');
  process.env.WRANGLER_CONFIG = join(hostileRoot, 'wrangler.toml');
  process.env.WRANGLER_CONFIG_PATH = join(hostileRoot, 'wrangler.toml');
  // Database names are poisoned too: a child that inherited one of these would
  // read a database this run does not own instead of the fixture cluster.
  process.env.DATABASE_URL = 'postgres://operator@127.0.0.1:5432/holocron';
  process.env.DATABASE_URL_OWNER = 'postgres://operator@127.0.0.1:5432/holocron';
  process.env.PGHOST = '127.0.0.1';
  process.env.PGPORT = '5432';
  process.env.PGDATABASE = 'holocron';
  process.env.PGUSER = 'operator';
  process.env.PGOPTIONS = '-c search_path=public';
  try {
    return await body();
  } finally {
    for (const name of Object.keys(process.env)) {
      if (!(name in saved)) delete process.env[name];
    }
    Object.assign(process.env, saved);
  }
}

/** The one value `name` carries in the repo's ignored `.env`, or undefined. */
function dotenvValue(name: string): string | undefined {
  let text: string;
  try {
    text = readFileSync(join(REPO_ROOT, '.env'), 'utf8');
  } catch {
    return undefined;
  }
  for (const line of text.split('\n')) {
    const trimmed = line.trim();
    if (trimmed === '' || trimmed.startsWith('#')) continue;
    const pattern = new RegExp(`^(?:export\\s+)?${name}\\s*=\\s*(.*)$`);
    const match = pattern.exec(trimmed);
    if (match === null) continue;
    const raw = (match[1] ?? '').trim();
    const unquoted =
      (raw.startsWith('"') && raw.endsWith('"')) || (raw.startsWith("'") && raw.endsWith("'"))
        ? raw.slice(1, -1)
        : raw;
    return unquoted === '' ? undefined : unquoted;
  }
  return undefined;
}

/**
 * A value that carries something besides whitespace, trimmed; otherwise absent.
 *
 * An exported `CLOUDFLARE_API_TOKEN=""` (or `"   "`) is not a credential. Read
 * through this, a blank export is absent, so it can neither mask the repo
 * `.env` fallback nor slip past the named preflight refusal below.
 */
function nonBlank(value: string | undefined): string | undefined {
  if (value === undefined) return undefined;
  const trimmed = value.trim();
  return trimmed === '' ? undefined : trimmed;
}

/**
 * The scoped Cloudflare credential from one explicit environment and reader.
 *
 * Split out from the cached wrapper so a local control can prove the blank and
 * unset cases — and the `.env` fallback — without a real credential and without
 * spawning anything.
 */
function cloudflareCredentialFrom(
  env: NodeJS.ProcessEnv,
  readDotenv: (name: string) => string | undefined,
  lane: string
): NodeJS.ProcessEnv {
  const token = nonBlank(env.CLOUDFLARE_API_TOKEN) ?? nonBlank(readDotenv('CLOUDFLARE_API_TOKEN'));
  if (token === undefined) {
    const state = env.CLOUDFLARE_API_TOKEN === undefined ? 'is unset' : 'is blank';
    throw new Error(
      `${lane} cannot run: the private HOME hides wrangler’s stored login and CLOUDFLARE_API_TOKEN ${state} in this process and in the repo .env. Export a nonblank scoped Cloudflare credential for the hosted children; no remote command was spawned.`
    );
  }
  const account =
    nonBlank(env.CLOUDFLARE_ACCOUNT_ID) ?? nonBlank(readDotenv('CLOUDFLARE_ACCOUNT_ID'));
  return {
    CLOUDFLARE_API_TOKEN: token,
    ...(account === undefined ? {} : { CLOUDFLARE_ACCOUNT_ID: account }),
  };
}

/**
 * The scoped Cloudflare credential every HOSTED child is given.
 *
 * A private HOME is what keeps the operator's files out of this lane, and the
 * same isolation hides wrangler's stored OAuth login from the child. The
 * credential therefore travels in the child's environment, read from this
 * process or the repo's ignored `.env`, for the whole command budget: reset, key
 * management, the rehearsal and the timed catch-up copy all keep working.
 * Nothing here copies, refreshes or writes anything in the operator's HOME.
 *
 * A token that is exported but blank counts as absent, exactly like an unset
 * one. A missing or blank credential fails by name BEFORE any remote command is
 * spawned, so a hosted run never half-works on a login it cannot see.
 */
let hostedCredential: NodeJS.ProcessEnv | null = null;

function cloudflareCredential(): NodeJS.ProcessEnv {
  if (hostedCredential !== null) return hostedCredential;
  hostedCredential = cloudflareCredentialFrom(process.env, dotenvValue, 'MOVE-DELTA-TIME');
  return hostedCredential;
}

/**
 * The one environment a HOSTED child gets: this checkout's pinned CLI, the run's
 * private HOME, and the scoped Cloudflare credential. `extra` wins last, so a
 * caller's own `HOLO_ARCHIVE_KEY` or `DATABASE_URL` still applies.
 */
function hostedEnv(home: string, extra: NodeJS.ProcessEnv = {}): NodeJS.ProcessEnv {
  return cliEnv(home, { ...cloudflareCredential(), ...extra });
}

/** One controllable clock, so a bounded poll can reach its deadline at once. */
function fakeClock(start = 0): { now: () => number; sleep: (ms: number) => Promise<void> } {
  let time = start;
  return {
    now: () => time,
    sleep: async (ms: number) => {
      time += ms;
    },
  };
}

/**
 * The exact structured line a clean vectors answer carries.
 *
 * `reembed.ts` prints `vectors: P of P passages, missing 0, extra 0` on a line of
 * its own, unformatted. The WHOLE line is matched and anchored: prose that merely
 * mentions `missing 0, extra 0` is not a verdict, and neither is a mismatched
 * passage count printed beside the right words.
 */
const VECTORS_CLEAN = /^vectors: (\d+) of \1 passages, missing 0, extra 0$/m;
/** The destination-only provenance line a clean answer must also carry (`<D> >= 1`, matching counts). */
const VECTORS_MADE_BY_CLEAN =
  /^made by: cf-bge-large-en-v1\.5 \(Workers AI\) — ([1-9]\d{0,2}(?:,\d{3})*) of \1 documents embedded in that space, none in any other$/m;
/** Legacy local-fleet output must never appear in a clean destination-only vectors report. */
const VECTORS_LOCAL_FLEET = /local-fleet/i;

/** The summary line one complete successful answer carries. */
const VECTORS_SUCCESS_SUMMARY = 'vectors: 13 of 13 passages, missing 0, extra 0';
/** The destination provenance line a complete successful answer must also carry. */
const VECTORS_SUCCESS_MADE_BY =
  'made by: cf-bge-large-en-v1.5 (Workers AI) — 4 of 4 documents embedded in that space, none in any other';

/**
 * The ONE complete successful response every vector-poll control starts from.
 *
 * It carries the whole summary line and the destination `made by:` line, so a
 * control can change exactly one thing: the process status for the nonzero-exit
 * case, or the vector summary line for the mismatch and misleading-prose cases.
 */
const VECTORS_SUCCESS: HoloRun = {
  status: MIGRATE_EXIT.ok,
  stdout: `${VECTORS_SUCCESS_SUMMARY}\n${VECTORS_SUCCESS_MADE_BY}`,
  stderr: '',
};

/** A copy of the complete success with only its vector summary line replaced. */
function vectorsWithSummary(summary: string): HoloRun {
  return {
    ...VECTORS_SUCCESS,
    stdout: `${summary}\n${VECTORS_SUCCESS_MADE_BY}`,
  };
}

/**
 * How long one `holo migrate vectors` call may take.
 *
 * The command's own settle wait is `VECTORIZE_SETTLE_BUDGET_MS` (300 s): an index
 * written moments ago answers a stale listing for minutes, and the CLI keeps
 * reading until its counters and its listing agree. A per-call ceiling shorter
 * than that budget kills a healthy settle and reads as a terminal failure, so
 * every call gets the settle budget plus room for its own wrangler calls.
 */
const VECTORS_CALL_TIMEOUT_MS = VECTORIZE_SETTLE_BUDGET_MS + 120_000;

/** True only for a clean destination-only vectors report at exit 0. */
function isCleanVectors(run: HoloRun): boolean {
  return (
    run.status === MIGRATE_EXIT.ok &&
    VECTORS_CLEAN.test(run.stdout) &&
    VECTORS_MADE_BY_CLEAN.test(run.stdout) &&
    !VECTORS_LOCAL_FLEET.test(run.stdout)
  );
}

/**
 * Poll the vectors check until one poll both exits 0 and carries the whole clean
 * summary line.
 *
 * Matching text from a nonzero exit never advances: only a clean process can say
 * the index is complete. Exit 0 with a different count is still settling, so the
 * poll asks again; a refusal or an unreadable index (2 or 4) is terminal because
 * asking again would repeat it. Each call gets the remaining budget, never less
 * than the CLI's own settle window while the budget can afford one, and an answer
 * that arrives after the deadline is refused however clean it reads. A spent
 * deadline throws with the last poll's scrubbed exit and streams — a green lane
 * can never stand on a line a failed, or late, run printed.
 */
async function pollCleanVectors(options: {
  readonly run: (timeoutMs: number) => Promise<HoloRun>;
  readonly deadlineMs: number;
  readonly pollMs: number;
  readonly scrub?: (text: string) => string;
  readonly now?: () => number;
  readonly sleep?: (ms: number) => Promise<void>;
}): Promise<string> {
  const now = options.now ?? (() => Date.now());
  const sleep =
    options.sleep ?? ((ms: number) => new Promise<void>((wake) => setTimeout(wake, ms)));
  const scrub = options.scrub ?? ((text: string) => text);
  const deadline = now() + options.deadlineMs;
  const describe = (run: HoloRun): string =>
    `exit ${String(run.status)}; stdout:\n${scrub(run.stdout)}\nstderr:\n${scrub(run.stderr)}`;

  let last: HoloRun | null = null;
  let polls = 0;
  while (now() < deadline) {
    const remaining = deadline - now();
    // The child's own ceiling: never more than the budget has left, and never a
    // slice smaller than its settle window while the budget could afford one.
    const callTimeout = Math.min(remaining, VECTORS_CALL_TIMEOUT_MS);
    last = await options.run(callTimeout);
    polls += 1;
    const finishedAt = now();
    if (finishedAt > deadline) {
      throw new Error(
        `the vectors check answered ${String(finishedAt - deadline)} ms after its ${String(
          options.deadlineMs
        )} ms deadline — a late answer is not evidence about this run (poll ${String(polls)}) ${describe(last)}`
      );
    }
    if (isCleanVectors(last)) {
      return `${last.stdout}\n${last.stderr}`;
    }
    if (last.status !== MIGRATE_EXIT.ok && last.status !== MIGRATE_EXIT.notDone) {
      throw new Error(
        `the vectors check stopped at a terminal failure (poll ${String(polls)}): ${describe(last)}`
      );
    }
    await sleep(options.pollMs);
  }

  if (last === null) {
    throw new Error(
      `the vectors check was never polled: its ${String(options.deadlineMs)} ms deadline had already passed`
    );
  }
  throw new Error(
    `the vectors check never answered \`vectors: P of Q passages, missing 0, extra 0\` at exit 0 before its deadline; the last poll (of ${String(
      polls
    )}) ${describe(last)}`
  );
}

/**
 * Remove every Postgres/database variable before running `holo migrate vectors`.
 *
 * `holo migrate vectors` reads ONLY destination Cloudflare D1 and Vectorize.
 * Scrubbing `DATABASE_URL`, `DATABASE_URL_OWNER`, and every `PG*` variable
 * proves the rehearsal poll never inherits or depends on any local Postgres.
 */
function scrubDatabaseEnv(base: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...base };
  delete env.DATABASE_URL;
  delete env.DATABASE_URL_OWNER;
  for (const name of Object.keys(env)) {
    if (name.startsWith('PG')) delete env[name];
  }
  return env;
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
 * The owner's approval this run writes for itself.
 *
 * q01 `frugal tariff math` → document 20 is this fixture's one meaning-alone
 * row (`sharedWordsIn` finds none of its words in that document), so it is the
 * only row the record must name. The witness line is the operator's own syntax,
 * and the approval line is the shape gate step 21 reads — a fixture, never the
 * operator's `~/known-answers-approval.txt`.
 */
function writeDeltaApproval(home: string): void {
  mkdirSync(home, { recursive: true });
  const row = fixtureSearches()[0];
  if (row === undefined) throw new Error('the delta fixture has no q01');
  writeFileSync(
    join(home, 'known-answers-approval.txt'),
    [`q01: ${row.query} -> ${row.document}`, 'approved by owner 2026-11-12', ''].join('\n')
  );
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
async function registeredSubcommands(home: string): Promise<readonly string[]> {
  const group = await runHolo(['migrate'], cliEnv(home));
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
async function requireDeltaTime(home: string): Promise<void> {
  const names = await registeredSubcommands(home);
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

/**
 * The one timing line a leg prints: `export 1.2 s`, `vectors 412.0 s`.
 *
 * Exactly one. The line is found by the leg's PREFIX first and only then
 * validated against the measurement's whole-line shape: a valid line followed by
 * a malformed contradictory line with the same prefix is a broken transcript, not
 * a measurement to take the first of. Counting only well-shaped lines would let
 * such a duplicate pass, and so would tolerating a single line that states no
 * number or carries words after the measurement — the record and the human output
 * must agree on one measured line, or the run cannot be reconciled.
 */
function legSeconds(stdout: string, leg: string): number {
  const lines = stdout.split('\n').filter((entry) => entry.startsWith(`${leg} `));
  if (lines.length !== 1) {
    throw new Error(
      `delta-time printed ${String(lines.length)} '${leg}' timing lines; exactly one is required:\n${stdout}`
    );
  }
  const line = lines[0] ?? '';
  const pattern =
    leg === 'delta import'
      ? /^delta import (\d+\.\d) s \([^()]*\)$/
      : new RegExp(`^${leg} (\\d+\\.\\d) s$`);
  const measured = pattern.exec(line);
  if (measured?.[1] === undefined) {
    throw new Error(`delta-time's '${leg}' line is not the contract's shape: '${line}'`);
  }
  return Number(measured[1]);
}

/** The `delta import` line's own text, so its rows-per-second can be read. */
function deltaImportLine(stdout: string): string {
  const lines = stdout.split('\n').filter((entry) => entry.startsWith('delta import '));
  if (lines.length !== 1) {
    throw new Error(
      `delta-time printed ${String(lines.length)} 'delta import' lines; exactly one is required:\n${stdout}`
    );
  }
  const line = lines[0];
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
  const lines = stdout.split('\n').filter((entry) => entry.startsWith('total '));
  if (lines.length !== 1) {
    throw new Error(
      `delta-time printed ${String(lines.length)} 'total' lines; exactly one is required:\n${stdout}`
    );
  }
  const line = lines[0];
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
  over_by_seconds: z.number().int().nonnegative(),
  removal_seconds: z.number().nonnegative(),
});

/** The sentence a call with no `--env` must print, before any request is built. */
const PRODUCTION_SENTENCE =
  'production is never read or written by a rehearsal command; pass --env <rehearsal stack>';

/** The parts of `delta-timing.json` the reconciliation reads. */
type TimingRecord = {
  readonly seconds: {
    readonly export: number;
    readonly delta_import: number;
    readonly files: number;
    readonly vectors: number;
    readonly counts: number;
  };
  readonly total_seconds: number;
  readonly bound_seconds: number;
  readonly inside_bound: boolean;
  readonly over_by_seconds: number;
  readonly removal_seconds: number;
};

/**
 * Reconcile one `delta-time` transcript with the record that same run wrote.
 *
 * The record's five raw legs are summed once — `removal_seconds` is a separate
 * measurement and is never added back — and the one rounded total, the 600 s
 * bound, `inside_bound` and `over_by_seconds` must all follow from it. Every
 * human leg line states the record's leg at the single decimal it prints, and
 * the total line reads inside or longer by exactly the record's overage.
 *
 * The hosted run is the source of measured duration; the `FIX-RH-03-LOCAL`
 * cases drive this same function with 599/600/601 records and with contradictory
 * ones, so a saved total or overage that disagrees with the transcript fails by
 * name instead of being read as a passing measurement.
 *
 * Throws a sentence naming the disagreement; returns the parsed total line when
 * the transcript and the record agree.
 */
function reconcileTimingRecord(stdout: string, timing: TimingRecord): ReturnType<typeof totalLine> {
  const total = totalLine(stdout);
  const legs = [
    ['export', timing.seconds.export],
    ['delta import', timing.seconds.delta_import],
    ['files', timing.seconds.files],
    ['vectors', timing.seconds.vectors],
    ['counts', timing.seconds.counts],
  ] as const;

  const rawLegSum = legs.reduce((sum, [, raw]) => sum + raw, 0);
  const roundedTotal = Math.max(0, Math.round(rawLegSum));
  if (timing.total_seconds !== roundedTotal) {
    throw new Error(
      `the record's total ${String(timing.total_seconds)} s is not the five legs' one rounded sum ${String(roundedTotal)} s (raw ${String(rawLegSum)} s); the removal is not part of the copy`
    );
  }
  if (timing.bound_seconds !== CUTOVER_BOUND_SECONDS) {
    throw new Error(
      `the record states a bound of ${String(timing.bound_seconds)} s, not the contract's ${String(CUTOVER_BOUND_SECONDS)} s`
    );
  }
  const expectedInside = timing.total_seconds <= timing.bound_seconds;
  if (timing.inside_bound !== expectedInside) {
    throw new Error(
      `the record's inside_bound ${String(timing.inside_bound)} contradicts its own ${String(timing.total_seconds)} s total against a ${String(timing.bound_seconds)} s bound`
    );
  }
  const expectedOver = Math.max(0, timing.total_seconds - timing.bound_seconds);
  if (timing.over_by_seconds !== expectedOver) {
    throw new Error(
      `the record's over_by_seconds ${String(timing.over_by_seconds)} is not the ${String(expectedOver)} s its own total sits past a ${String(timing.bound_seconds)} s bound`
    );
  }
  if (timing.removal_seconds < 0) {
    throw new Error(`the record's removal_seconds ${String(timing.removal_seconds)} is negative`);
  }

  for (const [leg, raw] of legs) {
    const printed = legSeconds(stdout, leg);
    const expected = Number(raw.toFixed(1));
    if (printed !== expected) {
      throw new Error(
        `the transcript prints ${leg} ${String(printed)} s and the record holds ${String(raw)} s (${String(expected)} s at one decimal)`
      );
    }
  }

  if (total.seconds !== timing.total_seconds) {
    throw new Error(
      `the transcript's total ${String(total.seconds)} s is not the record's ${String(timing.total_seconds)} s`
    );
  }
  if (total.inside !== timing.inside_bound) {
    throw new Error(
      `the transcript judges the total ${total.inside ? 'inside' : 'longer than'} the pause and the record says ${timing.inside_bound ? 'inside' : 'longer'}`
    );
  }
  if (timing.inside_bound) {
    if (!total.line.includes('inside the 10-minute cutover pause')) {
      throw new Error(
        `the transcript's total line does not read inside the pause: '${total.line}'`
      );
    }
  } else {
    if (!total.line.includes('longer than the 10-minute cutover pause')) {
      throw new Error(
        `the transcript's total line does not read longer than the pause: '${total.line}'`
      );
    }
    if (total.overMinutes * 60 + total.overSeconds !== timing.over_by_seconds) {
      throw new Error(
        `the transcript states ${String(total.overMinutes)} min ${String(total.overSeconds)} s of overage and the record says ${String(timing.over_by_seconds)} s`
      );
    }
  }
  return total;
}

describe('MOVE-DELTA-TIME', () => {
  let runDir = '';
  /** The run's private HOME: every child gets this, never the operator's. */
  let runHome = '';
  let key = '';
  let world: FixtureWorld | null = null;

  beforeAll(async () => {
    runDir = mkdtempSync(join(tmpdir(), 'move-008-'));
    runHome = join(runDir, 'home');
    // The catch-up copy's parity step runs the known-answer searches, so this
    // run's approval record is the fixture's own — never the operator's home.
    writeDeltaApproval(runHome);
    // The RED this task starts from: the subcommand does not exist yet.
    await requireDeltaTime(runHome);
    // The old system's own data model, filled by the old system's own tools: the
    // source the real snapshot runner copies, so the fixture is the commit corpus
    // as the old product writes it — never a hand-built one. The seed's children
    // inherit the pinned CLI, this run's HOME and the same scoped credential every
    // hosted child gets.
    world = await withCliEnv(
      runHome,
      () => buildFixtureWorld(runDir, { runId: `move008_flow_${String(process.pid)}` }),
      cloudflareCredential()
    );
  }, 1_500_000);

  afterAll(async () => {
    if (key !== '') {
      await runHolo(
        ['clients', 'revoke', `migrate-${String(process.pid)}`, '--env', ENV],
        hostedEnv(runHome)
      );
    }
    const fixture = world;
    if (fixture !== null) {
      await withCliEnv(runHome, () => fixture.stop(), cloudflareCredential());
    }
    if (runDir !== '') rmSync(runDir, { recursive: true, force: true });
  }, 300_000);

  it('MOVE-DELTA-TIME', { timeout: CASE_TIMEOUT_MS }, async () => {
    if (world === null) throw new Error('the fixture world did not build');
    const fixture = world;
    const searches = fixtureSearches();
    writeFileSync(knownAnswersPath(runDir), `${JSON.stringify(searches, null, 2)}\n`, 'utf8');

    // ── the fixture snapshot, made by the real runner ──────────────────────
    const made = await runHolo(
      [
        'migrate',
        'snapshot',
        '--source',
        fixture.databaseUrl,
        '--blobs',
        world.blobDir,
        '--to',
        snapshotPath(runDir),
        '--json',
      ],
      hostedEnv(runHome),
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
      hostedEnv(runHome),
      RESET_TIMEOUT_MS
    );
    const reset =
      resetFirst.status === 0
        ? resetFirst
        : await runHolo(['migrate', 'reset', '--env', ENV], hostedEnv(runHome), RESET_TIMEOUT_MS);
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
      hostedEnv(runHome)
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
      hostedEnv(runHome),
      REHEARSE_TIMEOUT_MS
    );
    expect(rehearsed.status, `holo migrate rehearse: ${rehearsed.stderr.trim()}`).toBe(0);
    expect(rehearsed.stdout).toContain('rehearsal copied');

    const vectors = await pollCleanVectors({
      deadlineMs: VECTORS_TIMEOUT_MS,
      pollMs: VECTORS_POLL_MS,
      scrub: (text) => redact(text, [key, process.env.HOLO_ARCHIVE_KEY ?? '']),
      // Destination-only: scrub DATABASE_URL, DATABASE_URL_OWNER, and PG* so
      // `holo migrate vectors` reads only Cloudflare D1 and Vectorize.
      run: (timeoutMs) =>
        runHolo(
          ['migrate', 'vectors', '--env', ENV],
          scrubDatabaseEnv(hostedEnv(runHome)),
          timeoutMs
        ),
    });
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
      hostedEnv(runHome),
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

    // FIX-RH-03: the record's five raw legs produce the one rounded total, and
    // the printed human lines state the same legs, bound and overage. The
    // removal is a separate measurement and is never added a second time. This
    // is the same reconciliation the FIX-RH-03-LOCAL boundary cases drive.
    reconcileTimingRecord(delta.stdout, timing);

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
      hostedEnv(runHome, { HOLO_ARCHIVE_KEY: key }),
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
      cliEnv(runHome)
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
      cliEnv(runHome)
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
      cliEnv(runHome)
    );
    expect(unnamed.status).toBe(MIGRATE_EXIT.refused);
    expect(unnamed.stdout).not.toContain('catch-up copy of');
    expect(unnamed.stderr).toContain('not-an-archive');
  });
});

/**
 * FIX-RH-03-LOCAL — the delta lane's own pre-network controls.
 *
 * These cases need no snapshot cluster, no archive and no network: the private
 * HOME and its fixture approval are checked against the real CLI and the real
 * checker, and the vectors poll is driven by a controlled clock. A missing
 * approval must refuse without reading the operator's home, and matching output
 * from a nonzero vectors exit must never advance.
 */
describe('FIX-RH-03-LOCAL delta fixture isolation', () => {
  let runDir = '';
  let approvedHome = '';
  let emptyHome = '';

  beforeAll(() => {
    runDir = mkdtempSync(join(tmpdir(), 'fix-rh-03-delta-'));
    approvedHome = join(runDir, 'approved-home');
    emptyHome = join(runDir, 'empty-home');
    mkdirSync(emptyHome, { recursive: true });
    writeFileSync(knownAnswersPath(runDir), JSON.stringify(fixtureSearches()), 'utf8');
    writeDeltaApproval(approvedHome);
  });

  afterAll(() => {
    if (runDir !== '') rmSync(runDir, { recursive: true, force: true });
  });

  it('FIX-RH-03-LOCAL binds candidate HOME and rejects failed vector checks', async () => {
    // The record this run writes is the fixture's own, with q01 in exactly the
    // owner's witness syntax.
    const record = readFileSync(join(approvedHome, 'known-answers-approval.txt'), 'utf8');
    expect(record).toContain(`q01: frugal tariff math -> ${NEIGHBOR_ID}`);
    expect(record).toContain('approved by owner 2026-11-12');
    expect(record.trimEnd().split('\n')).toHaveLength(2);

    // A hostile inherited CLI entry point is real: inherited, `bin/holo` exits
    // 127 before the product runs. The final environment — built from the SAME
    // poisoned parent — drops the override and serves THIS checkout's own
    // pre-network refusal instead.
    const hostileRoot = join(runDir, 'other-checkout');
    mkdirSync(join(hostileRoot, 'home'), { recursive: true });
    await withHostileParent(hostileRoot, async () => {
      const unpinned = await runHolo(['migrate', 'delta-time', '--env', 'production'], process.env);
      expect(unpinned.status).toBe(127);
      expect(unpinned.stderr).toContain('platform CLI not found');

      const pinned = await runHolo(
        ['migrate', 'delta-time', '--env', 'production'],
        cliEnv(approvedHome)
      );
      expect(pinned.status).toBe(MIGRATE_EXIT.refused);
      expect(pinned.stderr).toContain(PRODUCTION_SENTENCE);
      expect(pinned.stderr).not.toContain('platform CLI not found');
      expect(existsSync(HOLO_ENTRY)).toBe(true);
    });

    // The fixture approval passes the real checker: the run reaches the door
    // configuration, so it is refused there — never for a missing approval.
    await expect(
      runKnownAnswerSearches({
        snapshot: join(runDir, 'absent-snapshot'),
        env: 'not-a-configured-archive',
        searches: fixtureSearches(),
        approvalPath: join(approvedHome, 'known-answers-approval.txt'),
        key: 'not-a-real-key',
      })
    ).rejects.toMatchObject({
      exitCode: MIGRATE_EXIT.refused,
      message: expect.stringContaining('names no archive door'),
    });

    // The same two owned homes through the real CLI. The approved one clears the
    // approval gate and stops at the next gate it meets — the missing key — so
    // the record was genuinely read. A second temp HOME has no approval and must
    // refuse there; a fallback to the operator's home would let it past.
    const args = [
      'migrate',
      'searches',
      '--snapshot',
      join(runDir, 'absent-snapshot'),
      '--env',
      ENV,
      '--searches',
      knownAnswersPath(runDir),
    ];
    const approved = await runHolo(args, cliEnv(approvedHome, { HOLO_ARCHIVE_KEY: '' }));
    expect(approved.status).toBe(MIGRATE_EXIT.refused);
    expect(approved.stderr).toContain('HOLO_ARCHIVE_KEY is not set');
    expect(approved.stderr).not.toContain('approval record missing');

    const refused = await runHolo(args, cliEnv(emptyHome, { HOLO_ARCHIVE_KEY: '' }));
    expect(refused.status).toBe(MIGRATE_EXIT.refused);
    expect(refused.stderr).toContain('approval record missing: ~/known-answers-approval.txt');
    expect(refused.stderr).toContain(
      "the owner's approval of the meaning-alone rows is not on record"
    );
    expect(refused.stderr).toContain('no search was run');
    expect(refused.stdout).toBe('');
    expect(existsSync(join(emptyHome, 'known-answers-approval.txt'))).toBe(false);

    // The SAME complete successful answer, with ONLY the process status changed.
    // Removing the exit-status guard would make this control advance, so the
    // rejection is the exit guard's and not a missing line's.
    const onlyStatusDiffers: HoloRun = { ...VECTORS_SUCCESS, status: MIGRATE_EXIT.notDone };
    expect(isCleanVectors(VECTORS_SUCCESS)).toBe(true);
    expect(isCleanVectors(onlyStatusDiffers)).toBe(false);
    const clock = fakeClock();
    let polls = 0;
    await expect(
      pollCleanVectors({
        ...clock,
        deadlineMs: 30_000,
        pollMs: 10_000,
        run: async () => {
          polls += 1;
          return onlyStatusDiffers;
        },
      })
    ).rejects.toThrow(/never answered[\s\S]*exit 1/);
    expect(polls).toBe(3);
  });

  it('FIX-RH-03-LOCAL treats a blank Cloudflare token as absent and never spawns', () => {
    const readNothing = () => undefined;
    // An exported empty or whitespace-only token is not a credential. Each case
    // refuses by name before any remote child exists.
    for (const exported of [undefined, '', '   ', '\t\n']) {
      const env: NodeJS.ProcessEnv =
        exported === undefined ? {} : { CLOUDFLARE_API_TOKEN: exported };
      expect(
        () => cloudflareCredentialFrom(env, readNothing, 'MOVE-DELTA-TIME'),
        `exported ${JSON.stringify(exported)}`
      ).toThrow(
        /MOVE-DELTA-TIME cannot run[\s\S]*CLOUDFLARE_API_TOKEN is (unset|blank)[\s\S]*no remote command was spawned/
      );
    }

    // A blank export never masks the configured fallback: `.env` supplies the
    // nonblank token and account, both trimmed. A blank account with no fallback
    // is absent rather than "".
    expect(
      cloudflareCredentialFrom(
        { CLOUDFLARE_API_TOKEN: '   ', CLOUDFLARE_ACCOUNT_ID: '  ' },
        (name) => (name === 'CLOUDFLARE_API_TOKEN' ? '  scoped-from-dotenv  ' : undefined),
        'MOVE-DELTA-TIME'
      )
    ).toEqual({ CLOUDFLARE_API_TOKEN: 'scoped-from-dotenv' });
    expect(
      cloudflareCredentialFrom(
        { CLOUDFLARE_API_TOKEN: '   ', CLOUDFLARE_ACCOUNT_ID: '  ' },
        (name) =>
          name === 'CLOUDFLARE_API_TOKEN'
            ? '  scoped-from-dotenv  '
            : name === 'CLOUDFLARE_ACCOUNT_ID'
              ? '  account-from-dotenv  '
              : undefined,
        'MOVE-DELTA-TIME'
      )
    ).toEqual({
      CLOUDFLARE_API_TOKEN: 'scoped-from-dotenv',
      CLOUDFLARE_ACCOUNT_ID: 'account-from-dotenv',
    });

    // A nonblank exported token wins over the fallback, trimmed.
    expect(
      cloudflareCredentialFrom(
        { CLOUDFLARE_API_TOKEN: '  exported-token  ', CLOUDFLARE_ACCOUNT_ID: ' account-1 ' },
        () => 'ignored-fallback',
        'MOVE-DELTA-TIME'
      )
    ).toEqual({ CLOUDFLARE_API_TOKEN: 'exported-token', CLOUDFLARE_ACCOUNT_ID: 'account-1' });
  });

  it('FIX-RH-03-LOCAL pins Wrangler and XDG state inside the private HOME', async () => {
    const hostileRoot = join(runDir, 'hostile-config');
    mkdirSync(join(hostileRoot, 'home'), { recursive: true });

    await withHostileParent(hostileRoot, async () => {
      const env = cliEnv(approvedHome);
      expect(env.XDG_CONFIG_HOME).toBe(join(approvedHome, '.config'));
      expect(env.XDG_DATA_HOME).toBe(join(approvedHome, '.local', 'share'));
      expect(env.XDG_CACHE_HOME).toBe(join(approvedHome, '.cache'));
      expect(env.WRANGLER_HOME).toBe(join(approvedHome, '.wrangler'));
      expect(env.WRANGLER_CONFIG).toBeUndefined();
      expect(env.WRANGLER_CONFIG_PATH).toBeUndefined();

      // The in-process form used by the indirect seed follows the same rule.
      await withCliEnv(approvedHome, async () => {
        expect(process.env.XDG_CONFIG_HOME).toBe(join(approvedHome, '.config'));
        expect(process.env.WRANGLER_HOME).toBe(join(approvedHome, '.wrangler'));
        expect(process.env.WRANGLER_CONFIG).toBeUndefined();
        expect(process.env.WRANGLER_CONFIG_PATH).toBeUndefined();
      });
    });
  });

  it('FIX-RH-03-LOCAL scrubs DATABASE_URL, DATABASE_URL_OWNER, and PG* from the vectors poll environment', async () => {
    const hostileRoot = join(runDir, 'hostile-database');
    mkdirSync(join(hostileRoot, 'home'), { recursive: true });

    // Even under a hostile parent exporting DATABASE_URL, DATABASE_URL_OWNER,
    // and PG*, the vectors poll environment must leave all of them undefined.
    await withHostileParent(hostileRoot, async () => {
      const env = scrubDatabaseEnv(cliEnv(approvedHome));
      expect(env.DATABASE_URL).toBeUndefined();
      expect(env.DATABASE_URL_OWNER).toBeUndefined();
      expect(Object.keys(env).filter((name) => name.startsWith('PG'))).toEqual([]);
    });

    const inheritedCases: NodeJS.ProcessEnv[] = [
      {},
      { DATABASE_URL: 'postgres://operator@127.0.0.1:5432/holocron' },
      { DATABASE_URL: '', DATABASE_URL_OWNER: '' },
      {
        DATABASE_URL: 'postgres://operator@127.0.0.1:5432/holocron',
        DATABASE_URL_OWNER: 'postgres://operator@127.0.0.1:5432/holocron_nonprod',
        PGHOST: '127.0.0.1',
        PGPORT: '5432',
        PGDATABASE: 'holocron',
        PGUSER: 'operator',
        PGOPTIONS: '-c search_path=public',
      },
    ];
    for (const inherited of inheritedCases) {
      const scrubbed = scrubDatabaseEnv(inherited);
      expect(scrubbed.DATABASE_URL, JSON.stringify(inherited)).toBeUndefined();
      expect(scrubbed.DATABASE_URL_OWNER, JSON.stringify(inherited)).toBeUndefined();
      expect(
        Object.keys(scrubbed).filter((name) => name.startsWith('PG')),
        JSON.stringify(inherited)
      ).toEqual([]);
    }
  });

  it('FIX-RH-03-LOCAL rejects a second contradictory leg or total line', () => {
    const clean = [
      'export 1.2 s',
      'delta import 2.3 s (100 a second)',
      'files 3.4 s',
      'vectors 4.5 s',
      'counts 5.6 s',
      'total 17 s (0 min 17 s) — inside the 10-minute cutover pause',
    ].join('\n');
    expect(legSeconds(clean, 'export')).toBe(1.2);
    expect(deltaImportLine(clean)).toContain('2.3 s');
    expect(totalLine(clean)).toMatchObject({
      seconds: 17,
      minutes: 0,
      remainder: 17,
      inside: true,
    });

    // A later leg line that contradicts the first is refused, whatever it says.
    expect(() => legSeconds(`${clean}\nexport 9.9 s`, 'export')).toThrow(
      /2 'export' timing lines; exactly one is required/
    );
    expect(() => deltaImportLine(`${clean}\ndelta import 9.9 s (1 a second)`)).toThrow(
      /2 'delta import' lines; exactly one is required/
    );
    // A duplicate that does not even look like a measurement still carries the
    // leg's prefix. Counting only well-shaped lines would let the clean line win;
    // the line is matched by prefix first, so this is two lines for one leg.
    expect(() => legSeconds(`${clean}\nexport nine s`, 'export')).toThrow(
      /2 'export' timing lines; exactly one is required/
    );
    expect(() => legSeconds(`${clean}\ncounts about six`, 'counts')).toThrow(
      /2 'counts' timing lines; exactly one is required/
    );
    // A single leg line that states no measurement is refused by name, never read
    // as a zero or skipped.
    const malformedLeg = [
      'export 1.2 s',
      'delta import 2.3 s (100 a second)',
      'files 3.4 s',
      'vectors 4.5 s',
      'counts six s',
      'total 17 s (0 min 17 s) — inside the 10-minute cutover pause',
    ].join('\n');
    expect(() => legSeconds(malformedLeg, 'counts')).toThrow(
      /'counts' line is not the contract's shape: 'counts six s'/
    );
    // Words after a plausible measurement are not the contract's line either: the
    // whole line is validated, so a stray tail cannot ride on a clean prefix.
    const trailingJunk = [
      'export 1.2 s',
      'delta import 2.3 s (100 a second)',
      'files 3.4 s',
      'vectors 4.5 s',
      'counts 5.6 s and rising',
      'total 17 s (0 min 17 s) — inside the 10-minute cutover pause',
    ].join('\n');
    expect(() => legSeconds(trailingJunk, 'counts')).toThrow(
      /'counts' line is not the contract's shape: 'counts 5.6 s and rising'/
    );
    // Two totals — even two that agree — cannot be reconciled with one record.
    expect(() =>
      totalLine(`${clean}\ntotal 18 s (0 min 18 s) — inside the 10-minute cutover pause`)
    ).toThrow(/2 'total' lines; exactly one is required/);
    expect(() =>
      totalLine(
        `${clean}\ntotal 18 s (0 min 18 s) — longer than the 10-minute cutover pause by 0 min 1 s`
      )
    ).toThrow(/2 'total' lines; exactly one is required/);
  });

  it('FIX-RH-03-LOCAL reconciles the hosted timing assertion on both sides of the bound', () => {
    /** The transcript's leg and total lines, in the production contract words. */
    const transcript = (legs: TimingRecord['seconds'], total: number): string =>
      [
        'catch-up copy of 200 documents, 412 passages, 3 file objects (the 7 days before the snapshot)',
        `export ${legs.export.toFixed(1)} s`,
        `delta import ${legs.delta_import.toFixed(1)} s (documents 1,200 a second)`,
        `files ${legs.files.toFixed(1)} s`,
        `vectors ${legs.vectors.toFixed(1)} s`,
        `counts ${legs.counts.toFixed(1)} s`,
        describeTotal(total),
      ].join('\n');

    // The same three boundary records the unit lane names, driven through the
    // hosted lane's own reconciliation: 599 and 600 read inside, 601 reads
    // longer by exactly 0 min 1 s.
    const boundaries: readonly {
      readonly name: string;
      readonly legs: TimingRecord['seconds'];
      readonly total: number;
      readonly inside: boolean;
      readonly over: number;
    }[] = [
      {
        name: '599',
        legs: { export: 12.34, delta_import: 200.2, files: 100.1, vectors: 250.3, counts: 36.06 },
        total: 599,
        inside: true,
        over: 0,
      },
      {
        name: '600',
        legs: { export: 12.35, delta_import: 200.2, files: 100.1, vectors: 250.3, counts: 37.05 },
        total: 600,
        inside: true,
        over: 0,
      },
      {
        name: '601',
        legs: { export: 12.35, delta_import: 200.2, files: 100.1, vectors: 250.3, counts: 38.05 },
        total: 601,
        inside: false,
        over: 1,
      },
    ];

    for (const boundary of boundaries) {
      const output = transcript(boundary.legs, boundary.total);
      const record: TimingRecord = {
        seconds: boundary.legs,
        total_seconds: boundary.total,
        bound_seconds: CUTOVER_BOUND_SECONDS,
        inside_bound: boundary.inside,
        over_by_seconds: boundary.over,
        removal_seconds: 900,
      };
      const parsed = reconcileTimingRecord(output, record);
      expect(parsed.seconds, boundary.name).toBe(boundary.total);
      expect(parsed.inside, boundary.name).toBe(boundary.inside);
      if (boundary.inside) {
        expect(parsed.line, boundary.name).toContain('inside the 10-minute cutover pause');
      } else {
        expect(parsed.line, boundary.name).toContain(
          'longer than the 10-minute cutover pause by 0 min 1 s'
        );
      }
    }

    const insideLegs: TimingRecord['seconds'] = {
      export: 12.34,
      delta_import: 200.2,
      files: 100.1,
      vectors: 250.3,
      counts: 36.06,
    };
    const overLegs: TimingRecord['seconds'] = {
      export: 12.35,
      delta_import: 200.2,
      files: 100.1,
      vectors: 250.3,
      counts: 38.05,
    };

    // A saved total that disagrees with the five raw legs is refused.
    expect(() =>
      reconcileTimingRecord(transcript(insideLegs, 599), {
        seconds: insideLegs,
        total_seconds: 600,
        bound_seconds: CUTOVER_BOUND_SECONDS,
        inside_bound: true,
        over_by_seconds: 0,
        removal_seconds: 900,
      })
    ).toThrow(/one rounded sum 599 s/);

    // A saved total that disagrees with the transcript's own total is refused.
    expect(() =>
      reconcileTimingRecord(transcript(insideLegs, 600), {
        seconds: insideLegs,
        total_seconds: 599,
        bound_seconds: CUTOVER_BOUND_SECONDS,
        inside_bound: true,
        over_by_seconds: 0,
        removal_seconds: 900,
      })
    ).toThrow(/transcript's total 600 s is not the record's 599 s/);

    // A saved overage that disagrees with the raw legs and the printed overage is
    // refused, so an over-bound run cannot be recorded as though it were inside.
    expect(() =>
      reconcileTimingRecord(transcript(overLegs, 601), {
        seconds: overLegs,
        total_seconds: 601,
        bound_seconds: CUTOVER_BOUND_SECONDS,
        inside_bound: false,
        over_by_seconds: 0,
        removal_seconds: 900,
      })
    ).toThrow(/over_by_seconds 0 is not the 1 s/);

    // Removal seconds are a separate measurement: adding them back would move
    // the total and must fail the same reconciliation.
    expect(() =>
      reconcileTimingRecord(transcript(insideLegs, 599), {
        seconds: insideLegs,
        total_seconds: 1_499,
        bound_seconds: CUTOVER_BOUND_SECONDS,
        inside_bound: false,
        over_by_seconds: 899,
        removal_seconds: 900,
      })
    ).toThrow(/one rounded sum 599 s/);
  });

  it('FIX-RH-03-LOCAL advances only on exit 0 with exactly missing 0 and extra 0', async () => {
    const unequal = fakeClock();
    let unequalPolls = 0;
    const mismatched = vectorsWithSummary('vectors: 13 of 14 passages, missing 1, extra 0');
    // Exit 0 and the made-by line are both intact: only the summary differs.
    expect(mismatched.status).toBe(MIGRATE_EXIT.ok);
    expect(mismatched.stdout).toContain(VECTORS_SUCCESS_MADE_BY);
    expect(isCleanVectors(mismatched)).toBe(false);
    await expect(
      pollCleanVectors({
        ...unequal,
        deadlineMs: 30_000,
        pollMs: 10_000,
        run: async () => {
          unequalPolls += 1;
          return mismatched;
        },
      })
    ).rejects.toThrow(/missing 1, extra 0/);
    expect(unequalPolls).toBe(3);

    const clean = fakeClock();
    let cleanPolls = 0;
    const output = await pollCleanVectors({
      ...clean,
      deadlineMs: 30_000,
      pollMs: 10_000,
      run: async () => {
        cleanPolls += 1;
        return cleanPolls === 1 ? mismatched : VECTORS_SUCCESS;
      },
    });
    expect(output).toContain('missing 0, extra 0');
    expect(cleanPolls).toBe(2);

    // A terminal refusal stops at once, and its last result is scrubbed.
    const terminal = fakeClock();
    let terminalPolls = 0;
    const failure = await pollCleanVectors({
      ...terminal,
      deadlineMs: 30_000,
      pollMs: 10_000,
      scrub: (text) => text.split('super-secret').join('<the archive key>'),
      run: async () => {
        terminalPolls += 1;
        return {
          status: MIGRATE_EXIT.couldNotCheck,
          stdout: '',
          stderr: 'the index could not be read with super-secret',
        };
      },
    }).catch((error: unknown) => error);
    expect(failure).toBeInstanceOf(Error);
    const message = failure instanceof Error ? failure.message : String(failure);
    expect(message).toContain('terminal failure');
    expect(message).toContain('exit 4');
    expect(message).not.toContain('super-secret');
    expect(message).toContain('<the archive key>');
    expect(terminalPolls).toBe(1);
  });

  it('FIX-RH-03-LOCAL gives a healthy settle the CLI window, then refuses a late answer', async () => {
    // A poll is allowed the CLI's own settle window. A ceiling shorter than that
    // budget would abort a healthy settle and report it as a terminal failure.
    const timeouts: number[] = [];
    let time = 0;
    const accepted = await pollCleanVectors({
      now: () => time,
      sleep: async (ms) => {
        time += ms;
      },
      deadlineMs: VECTORS_TIMEOUT_MS,
      pollMs: VECTORS_POLL_MS,
      run: async (timeoutMs) => {
        timeouts.push(timeoutMs);
        return VECTORS_SUCCESS;
      },
    });
    expect(accepted).toContain('missing 0, extra 0');
    expect(timeouts).toHaveLength(1);
    expect(timeouts[0]).toBeGreaterThanOrEqual(VECTORIZE_SETTLE_BUDGET_MS);

    // A clean answer that arrives after the deadline is not evidence.
    let late = 0;
    const lateFailure = await pollCleanVectors({
      now: () => late,
      sleep: async (ms) => {
        late += ms;
      },
      deadlineMs: 30_000,
      pollMs: 10_000,
      run: async () => {
        late += 40_000;
        return VECTORS_SUCCESS;
      },
    }).catch((error: unknown) => error);
    expect(lateFailure).toBeInstanceOf(Error);
    const lateMessage = lateFailure instanceof Error ? lateFailure.message : String(lateFailure);
    expect(lateMessage).toContain('after its 30000 ms deadline');
    expect(lateMessage).toContain('a late answer is not evidence');
    expect(lateMessage).not.toContain('never answered');
  });

  it('FIX-RH-03-LOCAL matches the whole summary and made-by lines, rejecting prose, partial, foreign-space, or local-fleet answers', async () => {
    const cleanMadeBy: HoloRun = {
      status: MIGRATE_EXIT.ok,
      stdout:
        'vectors: 13 of 13 passages, missing 0, extra 0\nmade by: cf-bge-large-en-v1.5 (Workers AI) — 4 of 4 documents embedded in that space, none in any other',
      stderr: '',
    };
    expect(isCleanVectors(cleanMadeBy)).toBe(true);

    const commaMadeBy: HoloRun = {
      status: MIGRATE_EXIT.ok,
      stdout:
        'vectors: 11895 of 11895 passages, missing 0, extra 0\nmade by: cf-bge-large-en-v1.5 (Workers AI) — 1,886 of 1,886 documents embedded in that space, none in any other',
      stderr: '',
    };
    expect(isCleanVectors(commaMadeBy)).toBe(true);

    // Exit 0 and the made-by line are intact; ONLY the vector summary line
    // changed to prose that names the right counts.
    const prose: HoloRun = {
      status: MIGRATE_EXIT.ok,
      stdout:
        'note: a complete index prints missing 0, extra 0\nmade by: cf-bge-large-en-v1.5 (Workers AI) — 4 of 4 documents embedded in that space, none in any other',
      stderr: '',
    };
    expect(isCleanVectors(prose)).toBe(false);

    const clock = fakeClock();
    let polls = 0;
    await expect(
      pollCleanVectors({
        ...clock,
        deadlineMs: 30_000,
        pollMs: 10_000,
        run: async () => {
          polls += 1;
          return prose;
        },
      })
    ).rejects.toThrow(/never answered[\s\S]*note: a complete index prints missing 0, extra 0/);
    expect(polls).toBe(3);

    // Incomplete document count (3 of 4), 0 of 0, foreign space, and legacy local-fleet lines are all rejected.
    const rejectedAnswers: readonly HoloRun[] = [
      {
        status: MIGRATE_EXIT.ok,
        stdout:
          'vectors: 13 of 13 passages, missing 0, extra 0\nmade by: cf-bge-large-en-v1.5 (Workers AI) — 3 of 4 documents embedded in that space, none in any other',
        stderr: '',
      },
      {
        status: MIGRATE_EXIT.ok,
        stdout:
          'vectors: 0 of 0 passages, missing 0, extra 0\nmade by: cf-bge-large-en-v1.5 (Workers AI) — 0 of 0 documents embedded in that space, none in any other',
        stderr: '',
      },
      {
        status: MIGRATE_EXIT.ok,
        stdout:
          'vectors: 13 of 13 passages, missing 0, extra 0\nmade by: openai-text-embedding-3-small (Workers AI) — 4 of 4 documents embedded in that space, none in any other',
        stderr: '',
      },
      {
        status: MIGRATE_EXIT.ok,
        stdout:
          'vectors: 13 of 13 passages, missing 0, extra 0\nmade by: cf-bge-large-en-v1.5 (Workers AI) — 4 of 4 documents embedded in that space; 1 job(s) in other space(s): openai-text-embedding-3-small',
        stderr: '',
      },
      {
        status: MIGRATE_EXIT.ok,
        stdout: 'vectors: 13 of 13 passages, missing 0, extra 0\nlocal-fleet embedding calls: 0',
        stderr: '',
      },
      {
        status: MIGRATE_EXIT.ok,
        stdout:
          'vectors: 13 of 13 passages, missing 0, extra 0\nmade by: cf-bge-large-en-v1.5 (Workers AI) — 4 of 4 documents embedded in that space, none in any other\nlocal-fleet embedding calls: 0',
        stderr: '',
      },
    ];
    for (const answer of rejectedAnswers) {
      expect(isCleanVectors(answer), answer.stdout).toBe(false);
    }

    const fleetClock = fakeClock();
    await expect(
      pollCleanVectors({
        ...fleetClock,
        deadlineMs: 30_000,
        pollMs: 10_000,
        run: async () => rejectedAnswers[5] as HoloRun,
      })
    ).rejects.toThrow(/never answered/);
  });
});
