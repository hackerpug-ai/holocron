/**
 * MON-005 — J-OPERATE: one scripted rehearsal of UC-ARCH-05 on throwaway Workers.
 *
 * The journey's promise (`.spec/scenarios/journeys/J-OPERATE.scenario.md`) is a
 * claim about two things at once: a public page that never fails while the
 * products around it change, and an operator who is told, once, by name, about
 * each thing that broke. Every other Sprint 06 task proves one of those halves.
 * This file is the only place they are held together while a reader polls.
 *
 * What runs, and against what:
 *
 * - a run-scoped monitor stack from MON-002's `openMonitorStack({ door: true })`:
 *   a throwaway canary target (`hm-e2e-<run>-target`, `ok`/`wrong`/`down`), a
 *   throwaway alert sink (`hm-e2e-<run>-sink`, a real ledger read back over HTTP),
 *   the monitor Worker on the package's own every-minute cron
 *   (`hm-e2e-<run>-monitor`), the monitor's own D1, and a run-scoped copy of the
 *   archive door on the preview bindings (`hm-e2e-<run>-door`);
 * - a private hive world from Sprint 03's HIVE-004 harness on `kamino`, reached
 *   through the real Herdr client `hc`, so `holo hive stop|start` acts on a unit
 *   nothing else owns;
 * - the product's own poller, `packages/web/scripts/poll-circulating-token.sh`,
 *   spawned by `bash` exactly as a gate step spawns it, at the T-ARCH-019 cadence
 *   of one sample every ten seconds. It runs with `POLL_EXPECT` set to the page's
 *   own marker, so a sample that answers 200 without it prints
 *   `<utc-iso> 200 content-mismatch` and is counted as a failed open: leg 3's
 *   wrong-content window is the one place that is the drill's own doing, and the
 *   drill bounds it (F-021).
 *
 * The four legs, in the order the criterion states them:
 *
 *   1. `node scripts/promote-archive.mjs --name hm-e2e-<run>-door --env preview
 *      --var 'PUBLIC_DOCS_ORIGIN: '` — SHIP-001's promotion. The candidate's
 *      door answers 500, so the promotion refuses and the previous version keeps
 *      serving. No message: nothing the monitor watches changed.
 *   2. `holo hive stop`, `scripts/hive-release.sh`, `holo hive start` on the
 *      private world — a Fulcrum update. No message, and no page sample fails.
 *   3. the target is set to mode `wrong` (200 without the marker) and then back,
 *      which must raise exactly one `holocron: WRONG CONTENT` and one
 *      `holocron: RECOVERED`.
 *   4. a version of the run-scoped door with a blank public address is deployed
 *      and then rolled back, which must raise exactly one `holocron: DOOR` and
 *      one `holocron: RECOVERED`.
 *
 * The negative control, `OPERATE-POLLER-NEGATIVE-CONTROL`, runs the same poll
 * against the same target with the page switched to `down` for thirty seconds.
 * It exists because a drill whose observer cannot fail proves nothing: if the
 * poll cannot record a 503, a journey that reports zero failures has measured
 * nothing at all.
 *
 * What this file never does: it never reads or breaks production (every address
 * it touches is a `hm-e2e-<run>` Worker), it never writes the monitor's tables
 * (every `probe_results` and `incidents` row is written by the deployed monitor's
 * own cron), and it never fires a scheduled handler by hand. It fails closed when
 * `PLATFORM_IT` is not `1`, when `kamino` does not answer through `hc exec`, when
 * wrangler is not logged in, or when a leg is unavailable — a missing command is
 * a named failure, never a stand-in.
 */
import { type ChildProcess, spawn, spawnSync } from 'node:child_process';
import {
  appendFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { type DoorVerdict, probeDoor } from '../../../monitor/src/door-probe';
import {
  askWrangler,
  type MonitorStack,
  openMonitorStack,
  type SinkMessage,
} from '../../../monitor/tests/integration/harness/monitor-stack';

// ── where everything lives ──────────────────────────────────────────────────

/** `packages/archive/tests/sprint-06` → the package, and the checkout above it. */
const HERE = path.dirname(fileURLToPath(import.meta.url));
const ARCHIVE_DIR = path.resolve(HERE, '../..');
const REPO_ROOT = path.resolve(ARCHIVE_DIR, '../..');

/** The sprint this flow belongs to: names the run's own output directory. */
const SPRINT_ID = 'sprint-06-ship-updates-without-readers-noticing-and-hear-about-trouble';

/** The flow's declared artifact (`.spec/…/human-flows.json` → `artifact`). */
const ARTIFACT_PATH = path.join(REPO_ROOT, '.tmp', SPRINT_ID, 'e2e-evidence', 'J-OPERATE.json');
/** The poll file: one sample per line, exactly as the poller prints it (`<utc-iso> <status>[ content-mismatch]`). */
const POLL_LOG_PATH = path.join(REPO_ROOT, '.tmp', SPRINT_ID, 'j-operate-poll.log');

/** The product's own poller — spawned, never re-implemented. */
const POLLER = path.join(REPO_ROOT, 'packages', 'web', 'scripts', 'poll-circulating-token.sh');
/** SHIP-001's promotion command. */
const PROMOTE = path.join(ARCHIVE_DIR, 'scripts', 'promote-archive.mjs');
/** The release the hive's host installs from. */
const HIVE_RELEASE = path.join(REPO_ROOT, 'scripts', 'hive-release.sh');
/** The archive's deploy unit: the door copy's bindings are read from its `env.preview`. */
const ARCHIVE_CONFIG = path.join(ARCHIVE_DIR, 'wrangler.jsonc');
/** The operator CLI: the drill mints and revokes its own read key with it. */
const HOLO_BIN = path.join(REPO_ROOT, 'bin', 'holo');

// ── the drill's numbers ────────────────────────────────────────────────────

/** T-ARCH-019's cadence: one page sample every ten seconds. */
const POLL_INTERVAL_SECONDS = 10;
/** The tolerance the criterion allows between two consecutive samples. */
const POLL_INTERVAL_TOLERANCE_MS = 2_000;
/** The sample count a drill of this length must reach, at that cadence. */
const MIN_POLL_LINES = 60;
/** The receipt bound: a break must reach the operator inside five minutes. */
const RECEIPT_BOUND_MS = 300_000;
/** How long the control holds the page down. */
const DOWN_WINDOW_MS = 30_000;
/** One cron minute plus the slack a first probe needs. */
const CRON_WAIT_MS = 300_000;
/**
 * How long a freshly deployed Worker's first cron invocation may take.
 *
 * Cloudflare schedules a new Worker's cron trigger asynchronously, and the
 * delay is not bounded by the cron's own minute: a Worker deployed with
 * `* * * * *` has been observed to take ten minutes to receive its first
 * invocation while older Workers in the same account fired every minute. The
 * fixture waits for the monitor's own first probe, so it waits on that
 * activation and not on the cadence.
 */
const FIRST_PROBE_WAIT_MS = 15 * 60_000;
/** How often a wait re-reads the thing it is waiting for. */
const POLL_READ_EVERY_MS = 5_000;
/**
 * How long the poll may take to reach the contract's sample floor.
 *
 * The floor is `MIN_POLL_LINES` samples at the 10-second cadence — ten minutes
 * of watching — and the four legs can finish sooner than that. The poll is
 * therefore held open until the floor is met, so the journey's zero-failure
 * claim covers the window the criterion names and not merely the legs' own
 * duration. The slack is one cron minute plus the poller's own start-up.
 */
const OBSERVATION_FLOOR_DEADLINE_MS = MIN_POLL_LINES * POLL_INTERVAL_SECONDS * 1000 + 120_000;
/** The poller's own orphan guard: a killed test still stops sampling. */
const POLLER_ORPHAN_GUARD_SECONDS = 45 * 60;
/** A CLI call that measures in tens of seconds; a hang is a bug, not a slow account. */
const CLI_TIMEOUT_MS = 300_000;
/** Leg 3's release ships a tree to the host, then starts it again. */
const HIVE_CALL_TIMEOUT_MS = 30 * 60_000;
/** The whole drill, as the task file budgets it. */
const DRILL_TIMEOUT_MS = 40 * 60_000;
/** The fixture: a world's first release fills the host's offline store. */
const FIXTURE_TIMEOUT_MS = 60 * 60_000;

/** The one machine this drill's private hive lives on. */
const HIVE_HOST = 'kamino';

/** The account the deployed Workers are looked up in (the same one every wrangler config names). */
const ACCOUNT_ID = 'd5110b1895ee190e145c0c8756f49879';

/**
 * `<utc-iso> <status>` and, when the page answered 200 without the text the poll
 * expected, the poller's own ` content-mismatch` suffix — its documented grammar
 * with `POLL_EXPECT` set: "a 200 with the wrong content is a failed open, not a
 * good one".
 */
const SAMPLE_GRAMMAR = /^(\S+) (\d{3})( content-mismatch)?$/;

/**
 * The text the drill's page carries while it is the page.
 *
 * MON-002's target Worker answers mode `ok` with this marker and mode `wrong`
 * without it, and MON-003's probe (`packages/monitor/src/probe.ts`) defaults to
 * the same string. The poll is only sighted if this is the text the page really
 * carries, which the journey checks against the live page before it polls.
 */
const CANARY_MARKER = 'holocron-canary-serving';

/**
 * The poller's own request ceiling (`curl --max-time 5`).
 *
 * The poller stamps a sample AFTER its request returns, so a request in flight
 * when leg 3 puts the page back `ok` can still carry the wrong body and be
 * stamped up to this long after the restore. That is the only slack leg 3's
 * window needs, and it is measured from the poller rather than guessed.
 */
const POLL_REQUEST_CEILING_MS = 5_000;

/** What the monitor's title table (MON-003, `src/alert.ts`) names each message. */
const WRONG_CONTENT = 'holocron: WRONG CONTENT';
const DOOR = 'holocron: DOOR';
const RECOVERED = 'holocron: RECOVERED';
const PAGES = 'holocron: PAGES';

/** The door's MCP endpoint, appended to a Worker's own address. */
const MCP_PATH = '/mcp';

// ── the run ────────────────────────────────────────────────────────────────

/** The run-scoped stack, alive from `beforeAll` to `afterAll`. */
let stack: MonitorStack | undefined;
/** The private hive world on `kamino`, alive from `beforeAll` to `afterAll`. */
let world: HiveWorld | undefined;
/** The drill's own read-only door key: minted here, revoked here, never written down. */
let doorKey: string | undefined;
/** The generated door config the version legs deploy from; removed in `afterAll`. */
let doorConfigDir: string | undefined;

// ── the hive harness (Sprint 03, HIVE-004) ─────────────────────────────────

/**
 * The private hive world HIVE-004 hands a test, as this drill uses it.
 *
 * The harness is loaded by path at run time rather than imported at the top of
 * this file. `packages/platform` is outside the root tsconfig's program, and
 * pulling one of its files in through an import makes the repository's own
 * typecheck compile platform sources under the Expo base — a real failure this
 * drill would otherwise hand the next reader (MON-005's first typecheck run
 * stopped on `private-hive.ts`'s `randomBytes`). The implementation that runs is
 * HIVE-004's own, unchanged; only the shape is restated here, for the five
 * members the drill touches.
 */
interface HiveWorld {
  /** `r` plus twelve lowercase hex characters. */
  readonly runId: string;
  /** The machine this world lives on, as `HOLO_HIVE_HOST` named it. */
  readonly host: string;
  /** `~/fulcrum-it/<run>` on the host. */
  readonly home: string;
  /** `fulcrum-hive.<run>.service`. */
  readonly unit: string;
  /** Stops and removes the unit, the database and the home; a no-op after the first call. */
  close(): void;
}

/** One `bin/holo hive …` invocation's outcome. */
interface HiveResult {
  readonly status: number;
  readonly stdout: string;
  readonly stderr: string;
}

/** The two harness functions this drill calls, both HIVE-004's. */
interface HiveHarness {
  /** Builds this run's private world and registers its removal for every terminal path. */
  openPrivateHive(options?: { readonly seed?: boolean }): HiveWorld;
  /** Runs `bin/holo hive …args` for one world's home. */
  holoHive(
    args: readonly string[],
    options: {
      readonly home: string;
      readonly env?: Record<string, string | undefined>;
      readonly timeoutMs?: number;
    }
  ): HiveResult;
}

/** HIVE-004's harness directory, resolved from this checkout — never from cwd. */
const HIVE_HARNESS_DIR = path.join(
  REPO_ROOT,
  'packages',
  'platform',
  'tests',
  'integration',
  'hive',
  'harness'
);

/**
 * Loads one harness module by its own path.
 *
 * The specifier is computed, so nothing here enters this file's static import
 * graph and the repository's typecheck never compiles platform sources. Two
 * spellings are tried because a runner may accept only one of them: the plain
 * absolute path first (what Vite's module runner resolves natively), then the
 * `file:` URL (what Node's own ESM loader wants). Whichever answers is the real
 * module; the error names the file when neither does.
 */
async function importHarnessModule(file: string): Promise<Record<string, unknown>> {
  try {
    return (await import(/* @vite-ignore */ file)) as Record<string, unknown>;
  } catch (pathError) {
    try {
      return (await import(/* @vite-ignore */ pathToFileURL(file).href)) as Record<string, unknown>;
    } catch {
      throw pathError;
    }
  }
}

/** Loads HIVE-004's two harness modules from disk. */
async function loadHiveHarness(): Promise<HiveHarness> {
  const [worldModule, hiveModule] = await Promise.all([
    importHarnessModule(path.join(HIVE_HARNESS_DIR, 'private-hive.ts')),
    importHarnessModule(path.join(HIVE_HARNESS_DIR, 'holo-hive.ts')),
  ]);
  const opened = worldModule['openPrivateHive'];
  const holo = hiveModule['holoHive'];
  if (typeof opened !== 'function' || typeof holo !== 'function') {
    throw new Error(
      `Sprint 03's hive harness is not loadable from ${HIVE_HARNESS_DIR}: openPrivateHive=${typeof opened}, holoHive=${typeof holo}`
    );
  }
  return {
    openPrivateHive: opened as HiveHarness['openPrivateHive'],
    holoHive: holo as HiveHarness['holoHive'],
  };
}

/** The harness, once `beforeAll` has loaded it. */
let harness: HiveHarness | undefined;

/** One poll sample, parsed from one line of the poll file. */
interface Sample {
  /** Epoch milliseconds of the sample's own UTC timestamp. */
  readonly at: number;
  readonly status: number;
  /**
   * Whether the page answered 200 without the text the poll expected.
   *
   * The poller prints ` content-mismatch` for exactly that case, and its own
   * reading of the suffix is that such a sample is a failed open: the page is
   * up, but it is not the page.
   */
  readonly mismatch: boolean;
  /** The line exactly as the poller printed it. */
  readonly raw: string;
}

/** One `<utc-iso> <status>[ content-mismatch]` line, or the failure that says why it is not one. */
function parseSample(line: string): Sample {
  const match = SAMPLE_GRAMMAR.exec(line);
  if (match === null) {
    throw new Error(
      `malformed poll line ${JSON.stringify(line)} (expected <utc-iso> <status>[ content-mismatch])`
    );
  }
  const rawAt = match[1];
  const rawStatus = match[2];
  if (rawAt === undefined || rawStatus === undefined) {
    throw new Error(
      `malformed poll line ${JSON.stringify(line)} (expected <utc-iso> <status>[ content-mismatch])`
    );
  }
  const at = Date.parse(rawAt);
  if (Number.isNaN(at)) {
    throw new Error(`poll line ${JSON.stringify(line)} carries an unparseable UTC time`);
  }
  return { at, status: Number(rawStatus), mismatch: match[3] !== undefined, raw: line };
}

/** The poll reading the file the operator reads, not a copy held in this process. */
function pollFileLines(): readonly string[] {
  return readFileSync(POLL_LOG_PATH, 'utf8')
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line !== '');
}

/** One running poll: the poller's own process, its file, and its samples. */
interface Poll {
  /** The lines recorded so far, in the order they were printed. */
  lines(): readonly string[];
  /** Stops the poller and returns every line it printed. */
  stop(): Promise<readonly string[]>;
}

/**
 * Starts the real poller against one `/d/<token>` page.
 *
 * The poller fixes `https://` and builds `/d/<token>` from its two arguments, so
 * the page's own address is split here rather than the script being edited: a
 * test that re-implemented the loop could report a cadence it never polled at.
 */
function startPoll(pageUrl: string): Poll {
  const parsed = new URL(pageUrl);
  if (parsed.protocol !== 'https:') {
    throw new Error(`the poller only samples https addresses; ${pageUrl} is not one`);
  }
  const pathMatch = /^\/d\/([^/]+)$/.exec(parsed.pathname);
  if (pathMatch === null) {
    throw new Error(`${pageUrl} is not a /d/<token> page`);
  }
  const token = pathMatch[1];
  if (token === undefined) {
    throw new Error(`${pageUrl} names no token`);
  }

  mkdirSync(path.dirname(POLL_LOG_PATH), { recursive: true });
  writeFileSync(POLL_LOG_PATH, '');

  const env: NodeJS.ProcessEnv = { ...process.env };
  // The expectation is the page's own text, and setting it is what makes the
  // poll sighted: a sample that answers 200 without it prints
  // `content-mismatch` and counts as a failed open. Leg 3 puts the page into
  // exactly that state on purpose, so the drill bounds the window it may appear
  // in rather than deleting the expectation (`delete env.POLL_EXPECT` was the
  // blind poll F-021 records).
  env.POLL_EXPECT = CANARY_MARKER;
  env.POLL_INTERVAL_SECONDS = String(POLL_INTERVAL_SECONDS);
  env.POLL_MAX_SECONDS = String(POLLER_ORPHAN_GUARD_SECONDS);

  const child: ChildProcess = spawn('bash', [POLLER, token, parsed.host], {
    cwd: REPO_ROOT,
    env,
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  const collected: string[] = [];
  let buffer = '';
  let stderr = '';
  let exited = false;

  child.stdout?.setEncoding('utf8');
  child.stdout?.on('data', (chunk: string) => {
    buffer += chunk;
    const parts = buffer.split('\n');
    buffer = parts.pop() ?? '';
    for (const part of parts) {
      const line = part.trim();
      if (line === '') continue;
      collected.push(line);
      appendFileSync(POLL_LOG_PATH, `${line}\n`);
    }
  });
  child.stderr?.setEncoding('utf8');
  child.stderr?.on('data', (chunk: string) => {
    stderr += chunk;
  });
  const exit = new Promise<void>((resolve) => {
    child.once('exit', () => {
      exited = true;
      resolve();
    });
  });

  return {
    lines: () => [...collected],
    stop: async () => {
      if (!exited) {
        child.kill('SIGTERM');
        const stopped = await within(exit, 15_000);
        if (!stopped) {
          child.kill('SIGKILL');
          await within(exit, 15_000);
        }
      }
      const tail = buffer.trim();
      if (tail !== '') {
        collected.push(tail);
        appendFileSync(POLL_LOG_PATH, `${tail}\n`);
        buffer = '';
      }
      if (collected.length === 0) {
        throw new Error(
          `the poller printed no sample at all (stderr: ${stderr.trim() || 'empty'}); ` +
            'a poll that records nothing cannot clear a page'
        );
      }
      return [...collected];
    },
  };
}

// ── waiting, without pretending ────────────────────────────────────────────

/** `ms` milliseconds. */
function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

/** Resolves `true` when `work` finished inside `ms`, `false` when it did not. */
async function within(work: Promise<unknown>, ms: number): Promise<boolean> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const expired = new Promise<false>((resolve) => {
    timer = setTimeout(() => {
      resolve(false);
    }, ms);
  });
  const finished = work.then(() => true as const);
  const outcome = await Promise.race([finished, expired]);
  if (timer !== undefined) clearTimeout(timer);
  return outcome;
}

/**
 * Re-reads `probe` until it answers something, then returns that answer.
 *
 * The failure carries every value the probe produced, because "the message never
 * arrived" is not an observation an operator can act on.
 */
async function until<T>(
  what: string,
  probe: () => Promise<T | undefined> | T | undefined,
  deadlineMs: number
): Promise<T> {
  const startedAt = Date.now();
  const seen: string[] = [];
  for (;;) {
    const value = await probe();
    if (value !== undefined) return value;
    if (Date.now() - startedAt >= deadlineMs) {
      throw new Error(
        `${what} did not happen within ${deadlineMs} ms; what was seen: ${
          seen.length === 0 ? 'nothing' : seen.join(' | ')
        }`
      );
    }
    seen.push(`waited ${Date.now() - startedAt} ms`);
    await sleep(POLL_READ_EVERY_MS);
  }
}

/** Waits until the poll has recorded at least `count` samples. */
async function waitForSamples(
  poll: Poll,
  count: number,
  deadlineMs: number
): Promise<readonly string[]> {
  return until(
    `the poll to record ${count} sample(s)`,
    () => (poll.lines().length >= count ? poll.lines() : undefined),
    deadlineMs
  );
}

// ── the sink, as it recorded ───────────────────────────────────────────────

/** Every title in the ledger, trimmed, in arrival order. */
function titlesOf(messages: readonly SinkMessage[]): readonly string[] {
  return messages.map((message) => message.title.trim());
}

/** How many messages carry one title. */
function countTitle(messages: readonly SinkMessage[], title: string): number {
  return titlesOf(messages).filter((candidate) => candidate === title).length;
}

/** The highest message id in the ledger, or 0 when nothing has arrived yet. */
function lastMessageId(messages: readonly SinkMessage[]): number {
  return messages.reduce((highest, message) => Math.max(highest, message.id), 0);
}

/**
 * Waits for one message carrying `title` that arrived after `afterId`.
 *
 * The floor is a message id, never a timestamp. Two legs of this drill each
 * raise a `holocron: RECOVERED`, and a timestamp comparison with any tolerance
 * lets the second leg's wait be satisfied by the first leg's recovery — which
 * would report a recovery the drill never observed. The sink's own monotonic id
 * is the only ordering that cannot be read that way.
 */
async function waitForTitle(
  live: MonitorStack,
  title: string,
  options: { readonly afterId: number; readonly deadlineMs: number }
): Promise<SinkMessage> {
  return until(
    `the sink to hold ${title} after message ${options.afterId}`,
    async () => {
      const messages = await live.messages();
      return messages.find(
        (message) => message.id > options.afterId && message.title.trim() === title
      );
    },
    options.deadlineMs
  );
}

// ── the private hive, driven as the operator drives it ─────────────────────

/** Runs one `holo hive` verb for this run's world. */
function hive(args: readonly string[], timeoutMs = HIVE_CALL_TIMEOUT_MS): HiveResult {
  const live = world;
  const loaded = harness;
  if (live === undefined || loaded === undefined) {
    throw new Error('the private hive world was never opened');
  }
  return loaded.holoHive(args, {
    home: live.home,
    env: { HOLO_HIVE_HOST: HIVE_HOST },
    timeoutMs,
  });
}

/** Reads `holo hive status --json` and returns the facts it printed, or `undefined` while it cannot. */
function hiveFacts(): Record<string, unknown> | undefined {
  const read = hive(['status', '--json'], CLI_TIMEOUT_MS);
  if (read.status !== 0) return undefined;
  try {
    const parsed = JSON.parse(read.stdout) as unknown;
    return parsed !== null && typeof parsed === 'object'
      ? (parsed as Record<string, unknown>)
      : undefined;
  } catch {
    return undefined;
  }
}

/** Ships one release to the hive's host, exactly as `scripts/hive-release.sh` is run. */
function hiveRelease(releaseId: string): {
  readonly status: number;
  readonly stdout: string;
  readonly stderr: string;
} {
  const live = world;
  if (live === undefined) throw new Error('the private hive world was never opened');
  // The script stages a tree; a directory no disk sweep owns keeps it intact.
  const scratch = path.join(os.tmpdir(), 'mon005-hive-release');
  mkdirSync(scratch, { recursive: true });
  const result = spawnSync('bash', [HIVE_RELEASE, '--id', releaseId, '--worktree', REPO_ROOT], {
    cwd: REPO_ROOT,
    encoding: 'utf8',
    env: {
      ...process.env,
      HOLO_HIVE_HOST: HIVE_HOST,
      HOLO_HIVE_HOME: live.home,
      COPYFILE_DISABLE: '1',
      TMPDIR: scratch,
    },
    maxBuffer: 32 * 1024 * 1024,
    timeout: HIVE_CALL_TIMEOUT_MS,
  });
  const stderr = result.stderr ?? '';
  const error = result.error === undefined ? '' : result.error.message;
  return {
    status: result.status ?? -1,
    stdout: result.stdout ?? '',
    stderr: error === '' ? stderr : `${stderr}${stderr === '' ? '' : '\n'}${error}`,
  };
}

// ── the promote command, and the door it promotes ──────────────────────────

/** Runs SHIP-001's promotion against one Worker name, with one var override. */
function promote(
  name: string,
  varArgs: readonly string[]
): {
  readonly status: number;
  readonly stdout: string;
  readonly stderr: string;
} {
  const env: NodeJS.ProcessEnv = { ...process.env };
  if (doorKey !== undefined) {
    // The promotion's pre-check reads the candidate with a real archive:read key.
    // Handing it this run's own key keeps the drill independent of the operator's
    // `.env` while still presenting a key the preview stack issued.
    env.PROMOTE_KEY = doorKey;
  }
  const result = spawnSync(
    process.execPath,
    [PROMOTE, '--name', name, '--env', 'preview', ...varArgs],
    {
      cwd: ARCHIVE_DIR,
      encoding: 'utf8',
      env,
      maxBuffer: 32 * 1024 * 1024,
      timeout: CLI_TIMEOUT_MS,
    }
  );
  const stderr = result.stderr ?? '';
  const error = result.error === undefined ? '' : result.error.message;
  return {
    status: result.status ?? -1,
    stdout: result.stdout ?? '',
    stderr: error === '' ? stderr : `${stderr}${stderr === '' ? '' : '\n'}${error}`,
  };
}

/** The subset of a wrangler config this drill reads; wrangler does the parsing. */
interface PreviewConfig {
  readonly name?: string;
  readonly main?: string;
  readonly compatibility_date?: string;
  readonly compatibility_flags?: readonly string[];
  readonly account_id?: string;
  readonly d1_databases?: readonly Record<string, unknown>[];
  readonly r2_buckets?: readonly Record<string, unknown>[];
  readonly vectorize?: readonly Record<string, unknown>[];
  readonly ai?: Record<string, unknown>;
  readonly vars?: Readonly<Record<string, string>>;
}

/**
 * Writes a config for one version of the run-scoped door.
 *
 * A version upload needs the whole deploy unit, and the archive's own config
 * cannot supply it: `env.preview` carries the every-minute recovery sweep, and a
 * second Worker running that sweep is exactly what MON-002's generated door copy
 * avoids. The gate this drill keeps is the same one MON-002 wrote: preview
 * bindings verbatim, no `triggers`, and the run-scoped name.
 */
async function writeDoorVersionConfig(name: string, workDir: string): Promise<string> {
  const loaded = (await import('wrangler')) as {
    unstable_readConfig: (options: { config?: string; env?: string }) => unknown;
  };
  const preview = loaded.unstable_readConfig({
    config: ARCHIVE_CONFIG,
    env: 'preview',
  }) as PreviewConfig;
  const main = preview.main;
  if (main === undefined || main === '') {
    throw new Error('packages/archive/wrangler.jsonc env.preview declares no `main`');
  }
  const configPath = path.join(workDir, `${name}.json`);
  const config = {
    name,
    main: path.isAbsolute(main) ? main : path.resolve(ARCHIVE_DIR, main),
    compatibility_date: preview.compatibility_date,
    ...(preview.compatibility_flags === undefined || preview.compatibility_flags.length === 0
      ? {}
      : { compatibility_flags: [...preview.compatibility_flags] }),
    ...(preview.account_id === undefined ? {} : { account_id: preview.account_id }),
    workers_dev: true,
    ...(preview.d1_databases === undefined ? {} : { d1_databases: preview.d1_databases }),
    ...(preview.r2_buckets === undefined ? {} : { r2_buckets: preview.r2_buckets }),
    ...(preview.vectorize === undefined || preview.vectorize.length === 0
      ? {}
      : { vectorize: preview.vectorize }),
    ...(preview.ai === undefined ? {} : { ai: preview.ai }),
    ...(preview.vars === undefined ? {} : { vars: preview.vars }),
  };
  writeFileSync(configPath, `${JSON.stringify(config, null, 2)}\n`, 'utf8');
  return configPath;
}

/** The version id the door's deployment is serving at 100%, read from wrangler's own status. */
function deployedVersionId(raw: string, name: string): string {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw.slice(Math.max(0, raw.indexOf('{'))));
  } catch {
    throw new Error(
      `${name}: wrangler deployments status --json printed no JSON document:\n${raw}`
    );
  }
  const atOneHundred: string[] = [];
  const unqualified: string[] = [];
  const walk = (value: unknown): void => {
    if (Array.isArray(value)) {
      for (const child of value) walk(child);
      return;
    }
    if (value === null || typeof value !== 'object') return;
    const record = value as Record<string, unknown>;
    const id = record['version_id'];
    const percentage = record['percentage'];
    if (typeof id === 'string') {
      if (percentage === 100) atOneHundred.push(id);
      else if (percentage === undefined) unqualified.push(id);
    }
    for (const child of Object.values(record)) walk(child);
  };
  walk(parsed);
  // The deployment document also carries a deployment id; only a version id can
  // be rolled back to, so only `version_id` is ever collected.
  const served = atOneHundred.at(-1) ?? unqualified.at(-1);
  if (served === undefined) {
    throw new Error(`${name}: no version id at 100% in wrangler deployments status:\n${raw}`);
  }
  return served;
}

/** Reads the door's deployment status for one Worker. */
function doorDeployment(
  name: string,
  configPath: string
): {
  readonly id: string;
  readonly raw: string;
} {
  const read = askWrangler(
    ['deployments', 'status', '--name', name, '--config', configPath, '--json'],
    {
      cwd: ARCHIVE_DIR,
      timeoutMs: CLI_TIMEOUT_MS,
    }
  );
  if (read.exit !== 0) {
    throw new Error(`${name}: wrangler deployments status exited ${read.exit}: ${read.stderr}`);
  }
  return { id: deployedVersionId(read.stdout, name), raw: read.stdout };
}

/** Waits for the door to answer with one verdict shape, without hiding what it said. */
async function waitForDoorVerdict(
  url: string,
  key: string,
  wanted: (verdict: DoorVerdict) => boolean,
  what: string,
  deadlineMs: number
): Promise<DoorVerdict> {
  return until(
    what,
    async () => {
      const verdict = await probeDoor({ url, key });
      return wanted(verdict) ? verdict : undefined;
    },
    deadlineMs
  );
}

// ── the artifact ───────────────────────────────────────────────────────────

/** One leg as the artifact records it: what ran, and what it printed. */
interface LegObservation {
  readonly leg: string;
  readonly startedAt: string;
  readonly endedAt: string;
  readonly observation: Readonly<Record<string, unknown>>;
}

/** Writes the flow's declared artifact. Fresh on every run: the gate reads its fingerprint. */
function writeArtifact(value: unknown): void {
  mkdirSync(path.dirname(ARTIFACT_PATH), { recursive: true });
  writeFileSync(ARTIFACT_PATH, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
  observe(`[MON-005] artifact written — ${path.relative(REPO_ROOT, ARTIFACT_PATH)}`);
}

/** `new Date(ms).toISOString()`, so every observation is comparable to a poll line. */
function utc(ms: number): string {
  return new Date(ms).toISOString();
}

/**
 * One observation, written straight to the process's stdout so it lands in the
 * run's log.
 *
 * Not `console.log`: this lane runs Vitest's default reporter, which prints a
 * passing test's console output only under a verbose reporter, so a green run
 * would carry no observation at all — the reason SHIP-001's drill writes its own
 * observations this way too. `process.stdout.write` is not intercepted, which is
 * what lets gate step 14 read this drill's log: today every `[MON-005]` line
 * above is invisible in a captured run, and the step quotes three of them.
 */
function observe(line: string): void {
  process.stdout.write(`${line}\n`);
}

// ── the fixture ────────────────────────────────────────────────────────────

/** The account id wrangler is logged in as, or the failure that says it is not logged in. */
function requireWranglerLogin(): void {
  const whoami = askWrangler(['whoami'], { cwd: ARCHIVE_DIR, timeoutMs: CLI_TIMEOUT_MS });
  if (whoami.exit !== 0) {
    throw new Error(
      `wrangler is not logged in (whoami exited ${whoami.exit}): ${whoami.stderr.trim()}`
    );
  }
  if (!whoami.stdout.includes(ACCOUNT_ID)) {
    throw new Error(
      `wrangler is logged in, but not to account ${ACCOUNT_ID} — the drill deploys there`
    );
  }
}

/** Requires `kamino` to answer through the real Herdr client before anything is built. */
function requireHiveHost(): void {
  const named = (process.env.HOLO_HIVE_HOST ?? '').trim();
  if (named !== '' && named !== HIVE_HOST) {
    throw new Error(
      `HOLO_HIVE_HOST names ${named}; this drill builds its private hive on ${HIVE_HOST} only`
    );
  }
  const probe = spawnSync(
    'hc',
    ['exec', '--on', HIVE_HOST, '--timeout', '60', '--', 'bash', '-c', 'hostname'],
    { encoding: 'utf8', timeout: 120_000 }
  );
  const answered = probe.status === 0;
  if (!answered) {
    throw new Error(
      `${HIVE_HOST} did not answer hc exec (exit ${String(probe.status)}): ${
        probe.stderr.trim() || probe.error?.message || 'no output'
      }`
    );
  }
}

/** Issues the drill's own read-only door key and returns the secret the CLI printed once. */
function issueDoorKey(runId: string): string {
  const name = `j-operate-${runId}`;
  const issued = spawnSync(
    HOLO_BIN,
    ['clients', 'issue', name, '--scopes', 'archive:read', '--env', 'preview'],
    { cwd: REPO_ROOT, encoding: 'utf8', timeout: CLI_TIMEOUT_MS }
  );
  if (issued.status !== 0) {
    // `stdout` is deliberately not quoted: on the success path it is the secret.
    throw new Error(
      `holo clients issue ${name} exited ${String(issued.status)}: ${issued.stderr.trim()}`
    );
  }
  const found = /^secret:\s*(\S+)\s*$/m.exec(issued.stdout);
  if (found === null || found[1] === undefined) {
    throw new Error(`holo clients issue ${name} printed no secret line`);
  }
  return found[1];
}

/** Revokes the drill's key; a revoke that fails is reported, never swallowed. */
function revokeDoorKey(runId: string): void {
  const revoke = spawnSync(
    HOLO_BIN,
    ['clients', 'revoke', `j-operate-${runId}`, '--env', 'preview'],
    {
      cwd: REPO_ROOT,
      encoding: 'utf8',
      timeout: CLI_TIMEOUT_MS,
    }
  );
  if (revoke.status !== 0) {
    throw new Error(
      `holo clients revoke j-operate-${runId} exited ${String(revoke.status)}: ${revoke.stderr.trim()}`
    );
  }
}

/**
 * Waits until the deployed monitor's own cron has written one `ok` result for
 * each target, no earlier than `sinceMs`.
 *
 * Nothing in this file writes a `probe_results` row: the only writer is the
 * monitor's scheduled handler on Cloudflare's real schedule.
 */
async function waitForOkProbes(
  live: MonitorStack,
  sinceMs: number,
  what: string,
  deadlineMs = CRON_WAIT_MS
): Promise<void> {
  const seen: string[] = [];
  try {
    await until(
      `${what}: one ok probe of the page and one of the door`,
      async () => {
        const rows = await live.probeRows();
        const fresh = rows.filter((row) => Number(row['at']) >= sinceMs);
        const pageOk = fresh.some((row) => row['target'] === 'pages' && row['class'] === 'ok');
        const doorOk = fresh.some((row) => row['target'] === 'door' && row['class'] === 'ok');
        if (pageOk && doorOk) return true;
        // The rows the monitor's own cron wrote, so a failure says whether the
        // cron never ran or ran and judged a target not-ok.
        seen.push(
          fresh.length === 0
            ? 'no probe row'
            : fresh.map((row) => `${String(row['target'])}:${String(row['class'])}`).join(',')
        );
        return undefined;
      },
      deadlineMs
    );
  } catch (error) {
    throw new Error(
      `${error instanceof Error ? error.message : String(error)}; probe rows seen: ${
        seen.length === 0 ? 'none' : seen.join(' | ')
      }`
    );
  }
}

beforeAll(async () => {
  if (process.env.PLATFORM_IT !== '1') {
    throw new Error(
      'the J-OPERATE drill needs PLATFORM_IT=1: its private hive is PROVISIONED on kamino, not simulated'
    );
  }
  requireWranglerLogin();
  requireHiveHost();

  const loaded = await loadHiveHarness();
  harness = loaded;

  // The stack deploys four real Workers, the monitor's own database and a
  // read-only client; MON-002 tears all of it down again on every path,
  // including a failed boot.
  const opened = await openMonitorStack({ door: true });
  stack = opened;
  if (opened.door === undefined) {
    throw new Error('openMonitorStack({ door: true }) returned no door');
  }
  doorKey = issueDoorKey(opened.runId);

  // The private world is HIVE-004's: its own home, database and unit on kamino.
  // `HOLO_HIVE_HOST` is what the harness reads, so the drill names kamino once.
  process.env.HOLO_HIVE_HOST = HIVE_HOST;
  world = loaded.openPrivateHive();

  const started = hive(['start']);
  if (started.status !== 0) {
    throw new Error(
      `holo hive start exited ${started.status}: ${started.stdout.trim()} ${started.stderr.trim()}`
    );
  }
  await until(
    'the private hive to report state idle',
    () => {
      const facts = hiveFacts();
      return facts !== undefined && facts['state'] === 'idle' ? facts : undefined;
    },
    CRON_WAIT_MS
  );

  observe(
    `[MON-005] fixture — run ${opened.runId}; target ${opened.target.name}; sink ${opened.sink.name}; ` +
      `door ${opened.door.name}; hive ${world.runId} on ${HIVE_HOST}`
  );

  // The fixture's own record: one `ok` probe per target, written by the
  // monitor's cron, before either case acts.
  await waitForOkProbes(
    opened,
    Date.now() - FIRST_PROBE_WAIT_MS,
    'the fixture',
    FIRST_PROBE_WAIT_MS
  );
  observe('[MON-005] fixture — both targets probed ok by the monitor’s own cron');
}, FIXTURE_TIMEOUT_MS);

afterAll(async () => {
  const failures: string[] = [];
  if (stack !== undefined && doorKey !== undefined) {
    try {
      revokeDoorKey(stack.runId);
    } catch (error) {
      failures.push(error instanceof Error ? error.message : String(error));
    }
  }
  if (world !== undefined) {
    try {
      world.close();
    } catch (error) {
      failures.push(error instanceof Error ? error.message : String(error));
    }
  }
  if (stack !== undefined) {
    try {
      await stack.teardown();
    } catch (error) {
      failures.push(error instanceof Error ? error.message : String(error));
    }
  }
  if (doorConfigDir !== undefined) {
    rmSync(doorConfigDir, { recursive: true, force: true });
  }
  if (failures.length > 0) {
    throw new Error(`the drill left something behind:\n${failures.join('\n')}`);
  }
}, FIXTURE_TIMEOUT_MS);

// ── the two cases ──────────────────────────────────────────────────────────

describe('MON-005 — the operate drill', () => {
  it(
    'OPERATE-POLLER-NEGATIVE-CONTROL — the drill’s 10-second poll records a 503 while the page is down, so a zero-failure journey can only mean the page answered',
    async () => {
      const live = stack;
      if (live === undefined) throw new Error('the drill stack was never opened');

      const pageUrl = `${live.target.url}/d/canary`;
      const poll = startPoll(pageUrl);
      let lines: readonly string[] = [];
      try {
        const opening = await waitForSamples(poll, 2, 60_000);
        expect(
          opening.map((line) => parseSample(line).status),
          `the page answered before the break: ${opening.join(' | ')}`
        ).toEqual([200, 200]);

        await live.setTargetMode('down');
        const downAt = Date.now();
        try {
          await sleep(DOWN_WINDOW_MS);
        } finally {
          await live.setTargetMode('ok');
        }

        // One more sample after the restore, so "the line after the break" exists.
        await until(
          'the poll to record a 200 after the break',
          () => {
            const samples = poll.lines().map((line) => parseSample(line));
            const lastFailure = samples.findLastIndex((sample) => sample.status !== 200);
            return lastFailure >= 0 && samples.length > lastFailure + 1 ? samples : undefined;
          },
          60_000
        );
        lines = await poll.stop();
        observe(
          `[MON-005] control — page down ${utc(downAt)} for ${DOWN_WINDOW_MS} ms; ` +
            `${lines.length} samples recorded`
        );
      } finally {
        if (lines.length === 0) {
          lines = await poll.stop();
        }
      }

      const samples = lines.map((line) => parseSample(line));
      for (const sample of samples) observe(`[MON-005] control poll ${sample.raw}`);

      // The expectation the poll now carries must not fire on a page that keeps
      // serving: the control's page answers with its marker whenever it answers
      // 200, so not one sample is a content mismatch. A poll that printed the
      // suffix unconditionally would record 503s below and still fail here.
      const mismatches = samples.filter((sample) => sample.mismatch);
      expect(
        mismatches,
        `the control's page carried the text the poll expects whenever it answered 200: ${mismatches
          .map((sample) => sample.raw)
          .join(' | ')}`
      ).toEqual([]);

      const failures = samples.filter((sample) => sample.status === 503);
      expect(
        failures.length,
        `the page was down and the poll recorded ${failures.length} × 503; ` +
          `a poll that cannot fail cannot clear a page: ${lines.join(' | ')}`
      ).toBeGreaterThanOrEqual(2);

      const firstFailure = samples.findIndex((sample) => sample.status === 503);
      const lastFailure = samples.findLastIndex((sample) => sample.status === 503);
      expect(samples[firstFailure - 1]?.status, 'the sample before the break').toBe(200);
      expect(samples[lastFailure + 1]?.status, 'the sample after the break').toBe(200);

      const gaps = samples.slice(1).map((sample, index) => {
        const previous = samples[index];
        return previous === undefined ? 0 : sample.at - previous.at;
      });
      for (const gap of gaps) {
        expect(
          Math.abs(gap - POLL_INTERVAL_SECONDS * 1000),
          `consecutive samples are ${gap} ms apart; T-ARCH-019's cadence is 10 s ± 2 s: ${lines.join(' | ')}`
        ).toBeLessThanOrEqual(POLL_INTERVAL_TOLERANCE_MS);
      }

      // The file the operator reads carries the same lines this process saw.
      expect(pollFileLines(), 'the poll file').toEqual([...lines]);
      observe(
        `[MON-005] control — ${failures.length} × 503 between two 200s, ` +
          `${gaps.length + 1} samples at ${POLL_INTERVAL_SECONDS} s: OPERATE-POLLER-NEGATIVE-CONTROL passed`
      );
    },
    DRILL_TIMEOUT_MS
  );

  it(
    'J-OPERATE — a refused promotion, a hive stop/release/start, a wrong-content page and a door-only break hold the poll at zero failures and raise one correctly named message per break',
    async () => {
      const live = stack;
      const hiveWorld = world;
      const key = doorKey;
      if (live === undefined || hiveWorld === undefined || key === undefined) {
        throw new Error('the drill stack, hive world or read key was never built');
      }
      const door = live.door;
      if (door === undefined) throw new Error('openMonitorStack({ door: true }) returned no door');

      const drillStartMs = Date.now();
      const legs: LegObservation[] = [];
      const pageUrl = `${live.target.url}/d/canary`;
      const doorUrl = `${door.url}${MCP_PATH}`;
      // The two receipt bounds the criterion states, kept where the assertions
      // read them: how long each break took to reach the operator.
      let wrongContentReceiptMs = -1;
      let doorReceiptMs = -1;
      // Leg 3's own window, where a sample that answers 200 with the wrong body
      // is the drill's doing and nowhere else: when the page was put into mode
      // `wrong` (leg3At, taken before the flip so no sample can precede it) and
      // when it was put back `ok`.
      let wrongWindowStartAt = -1;
      let wrongWindowEndAt = -1;
      // What legs 1 and 2 observed, kept for the summary gate step 14 reads.
      let refusalLine = '';
      let hiveCycleLine = '';

      // The drill starts from a quiet channel: if a message is already waiting,
      // its count can no longer answer "one message per break".
      expect(await live.messages(), 'the sink before the drill').toEqual([]);

      // The poll's expectation is only sighted if the page the poll reads carries
      // it: read the same address once, before any leg, so a marker that drifted
      // from MON-002's target fails here instead of turning the poll blind.
      const pageBefore = await fetch(pageUrl);
      const bodyBefore = await pageBefore.text();
      expect(pageBefore.status, `the target page before the drill: ${pageUrl}`).toBe(200);
      expect(
        bodyBefore,
        `the page before the drill carries the text the poll expects (${CANARY_MARKER}), so a mismatch can only mean the page changed`
      ).toContain(CANARY_MARKER);

      const poll = startPoll(pageUrl);
      let lines: readonly string[] = [];
      try {
        const opening = await waitForSamples(poll, 1, 60_000);
        expect(parseSample(opening[0] ?? '').status, 'the first sample before leg 1').toBe(200);
        await waitForOkProbes(live, drillStartMs - CRON_WAIT_MS, 'the drill’s start');

        // ── leg 1: a refused promotion ──────────────────────────────────────
        const leg1At = Date.now();
        const ledgerBeforeLeg1 = await live.messages();
        const refused = promote(door.name, ['--var', 'PUBLIC_DOCS_ORIGIN: ']);
        expect(
          refused.status,
          `the promotion of a door with a blank public address must refuse; it exited ${refused.status}: ` +
            `${refused.stdout}${refused.stderr}`
        ).toBe(1);
        expect(
          refused.stdout,
          `a refused promotion prints where it stopped: ${refused.stdout}${refused.stderr}`
        ).toContain('PROMOTION REFUSED');
        // The old version is still the one serving: a refused upload changed nothing.
        const stillServing = await probeDoor({ url: doorUrl, key });
        expect(
          stillServing.ok,
          `the door after a refused promotion: ${JSON.stringify(stillServing)}`
        ).toBe(true);
        expect(
          await live.messages(),
          'a refused promotion raises no message: nothing the monitor watches changed'
        ).toEqual(ledgerBeforeLeg1);
        legs.push({
          leg: '1 refused promotion',
          startedAt: utc(leg1At),
          endedAt: utc(Date.now()),
          observation: {
            exit: refused.status,
            refused: 'PROMOTION REFUSED',
            doorStillServing: stillServing.ok,
            messagesRaised: 0,
          },
        });
        observe(
          `[MON-005] leg 1 — the promotion refused: ${
            refused.stdout.split('\n').find((line) => line.includes('PROMOTION REFUSED')) ?? ''
          }`
        );
        refusalLine =
          refused.stdout
            .split('\n')
            .find((line) => line.includes('PROMOTION REFUSED'))
            ?.trim() ?? '';

        // ── leg 2: a Fulcrum update on the private hive ─────────────────────
        const leg2At = Date.now();
        const nextRelease = `${hiveWorld.runId}-op`;
        const stopped = hive(['stop']);
        expect(
          stopped.status,
          `holo hive stop exited ${stopped.status}: ${stopped.stdout}${stopped.stderr}`
        ).toBe(0);
        expect(stopped.stdout, 'stop names the hive it stopped').toContain('stopped hive on');
        expect(stopped.stdout, `stop named ${HIVE_HOST}`).toContain(HIVE_HOST);

        const released = hiveRelease(nextRelease);
        expect(
          released.status,
          `scripts/hive-release.sh --id ${nextRelease} exited ${released.status}: ${released.stdout}${released.stderr}`
        ).toBe(0);
        expect(released.stdout, 'the release names what it shipped').toContain(
          `released ${nextRelease} to ${HIVE_HOST}`
        );

        const restarted = hive(['start']);
        expect(
          restarted.status,
          `holo hive start exited ${restarted.status}: ${restarted.stdout}${restarted.stderr}`
        ).toBe(0);
        expect(restarted.stdout, 'start names the hive it started').toContain('started hive on');
        expect(
          restarted.stdout,
          `the started hive runs the release just shipped: ${restarted.stdout.trim()}`
        ).toContain(`version ${nextRelease}`);

        const hiveAfter = await until(
          'the restarted hive to read idle at its new release',
          () => {
            const facts = hiveFacts();
            return facts !== undefined &&
              facts['state'] === 'idle' &&
              facts['version'] === nextRelease
              ? facts
              : undefined;
          },
          CRON_WAIT_MS
        );
        // A Fulcrum update touches no public page: the monitor's own probes say so.
        await waitForOkProbes(live, leg2At, 'leg 2');
        const ledgerAfterLeg2 = await live.messages();
        expect(
          ledgerAfterLeg2,
          'a hive stop/release/start raises no message: neither target the monitor watches moved'
        ).toEqual([]);
        legs.push({
          leg: '2 hive stop/release/start',
          startedAt: utc(leg2At),
          endedAt: utc(Date.now()),
          observation: {
            stopped: 'stopped hive on',
            release: nextRelease,
            started: 'started hive on',
            state: hiveAfter['state'],
            version: hiveAfter['version'],
            messagesRaised: 0,
          },
        });
        hiveCycleLine = `${stopped.stdout.trim()}; released ${nextRelease}; ${restarted.stdout.trim()}`;
        observe(`[MON-005] leg 2 — ${hiveCycleLine}`);

        // ── leg 3: a page that serves the wrong thing ───────────────────────
        const leg3At = Date.now();
        wrongWindowStartAt = leg3At;
        const beforeLeg3 = lastMessageId(await live.messages());
        await live.setTargetMode('wrong');
        const wrongContent = await waitForTitle(live, WRONG_CONTENT, {
          afterId: beforeLeg3,
          deadlineMs: RECEIPT_BOUND_MS,
        });
        wrongContentReceiptMs = Date.parse(wrongContent.arrivedAt) - leg3At;
        await live.setTargetMode('ok');
        wrongWindowEndAt = Date.now();
        const wrongRecovered = await waitForTitle(live, RECOVERED, {
          afterId: wrongContent.id,
          deadlineMs: RECEIPT_BOUND_MS,
        });
        legs.push({
          leg: '3 wrong content',
          startedAt: utc(leg3At),
          endedAt: utc(Date.now()),
          observation: {
            title: wrongContent.title,
            arrivedAt: wrongContent.arrivedAt,
            receiptMs: wrongContentReceiptMs,
            recoveredAt: wrongRecovered.arrivedAt,
          },
        });
        observe(
          `[MON-005] leg 3 — ${wrongContent.title} arrived ${wrongContentReceiptMs} ms after the break; ` +
            `${wrongRecovered.title} at ${wrongRecovered.arrivedAt}`
        );

        // ── leg 4: a door-only break, deployed and rolled back ──────────────
        const leg4At = Date.now();
        const beforeLeg4 = lastMessageId(await live.messages());
        if (doorConfigDir === undefined) {
          doorConfigDir = mkdtempSync(path.join(os.tmpdir(), 'mon005-door-'));
        }
        const configPath = await writeDoorVersionConfig(door.name, doorConfigDir);
        const before = doorDeployment(door.name, configPath);

        const uploaded = askWrangler(
          [
            'versions',
            'upload',
            '--config',
            configPath,
            '--name',
            door.name,
            '--var',
            'PUBLIC_DOCS_ORIGIN: ',
            '--tag',
            `mon005-${live.runId}`,
          ],
          { cwd: ARCHIVE_DIR, timeoutMs: CLI_TIMEOUT_MS }
        );
        expect(
          uploaded.exit,
          `uploading a door version with a blank public address exited ${uploaded.exit}: ${uploaded.stderr}`
        ).toBe(0);
        const versionMatch = /Worker Version ID:\s*([0-9a-fA-F-]{8,})/.exec(uploaded.stdout);
        const candidateVersion = versionMatch?.[1];
        if (candidateVersion === undefined) {
          throw new Error(`wrangler versions upload printed no version id:\n${uploaded.stdout}`);
        }
        const promoted = askWrangler(
          [
            'versions',
            'deploy',
            `${candidateVersion}@100%`,
            '--name',
            door.name,
            '--config',
            configPath,
            '-y',
          ],
          { cwd: ARCHIVE_DIR, timeoutMs: CLI_TIMEOUT_MS }
        );
        expect(
          promoted.exit,
          `deploying ${candidateVersion} at 100% exited ${promoted.exit}: ${promoted.stderr}`
        ).toBe(0);

        const broken = await waitForDoorVerdict(
          doorUrl,
          key,
          (verdict) =>
            !verdict.ok && verdict.reason === 'DOOR_HTTP' && verdict.detail.includes('500'),
          'the deployed door version to answer 500',
          RECEIPT_BOUND_MS
        );
        const doorMessage = await waitForTitle(live, DOOR, {
          afterId: beforeLeg4,
          deadlineMs: RECEIPT_BOUND_MS,
        });
        doorReceiptMs = Date.parse(doorMessage.arrivedAt) - leg4At;

        const rolledBack = askWrangler(
          ['rollback', '--name', door.name, '--config', configPath, '-y'],
          {
            cwd: ARCHIVE_DIR,
            timeoutMs: CLI_TIMEOUT_MS,
          }
        );
        expect(
          rolledBack.exit,
          `rolling the door back exited ${rolledBack.exit}: ${rolledBack.stderr}`
        ).toBe(0);
        const restored = await waitForDoorVerdict(
          doorUrl,
          key,
          (verdict) => verdict.ok,
          'the rolled-back door to answer again',
          RECEIPT_BOUND_MS
        );
        const after = doorDeployment(door.name, configPath);
        expect(
          after.id,
          `the rollback must restore the version that was serving before the break (${before.id})`
        ).toBe(before.id);
        const doorRecovered = await waitForTitle(live, RECOVERED, {
          afterId: doorMessage.id,
          deadlineMs: RECEIPT_BOUND_MS,
        });
        legs.push({
          leg: '4 door-only break',
          startedAt: utc(leg4At),
          endedAt: utc(Date.now()),
          observation: {
            previousVersion: before.id,
            candidateVersion,
            broke: broken.ok ? 'answered' : broken.reason,
            title: doorMessage.title,
            arrivedAt: doorMessage.arrivedAt,
            receiptMs: doorReceiptMs,
            restoredVersion: after.id,
            restoredOk: restored.ok,
            recoveredAt: doorRecovered.arrivedAt,
          },
        });
        observe(
          `[MON-005] leg 4 — ${doorMessage.title} arrived ${doorReceiptMs} ms after the break ` +
            `(${broken.ok ? 'answered' : broken.reason}); rolled back to ${after.id} — ` +
            `${doorRecovered.title} at ${doorRecovered.arrivedAt}`
        );

        // ── the poll: not one failure through every leg ──────────────────────
        // The criterion's floor is 60 samples at the 10-second cadence, so the
        // page is watched for ten minutes. The four legs can finish sooner than
        // that; the poll is held open until the floor is met rather than the
        // floor being lowered to the legs' duration.
        const held = await waitForSamples(poll, MIN_POLL_LINES, OBSERVATION_FLOOR_DEADLINE_MS);
        observe(
          `[MON-005] poll — the legs finished at ${Math.round((Date.now() - drillStartMs) / 1000)} s; ` +
            `held to the contract's ${MIN_POLL_LINES}-sample floor (${held.length} samples)`
        );
        lines = await poll.stop();
        observe(
          `[MON-005] poll — ${lines.length} samples over ${Math.round((Date.now() - drillStartMs) / 1000)} s`
        );
        for (const line of lines) observe(`[MON-005] poll ${line}`);
      } finally {
        if (lines.length === 0) {
          lines = await poll.stop();
        }
      }

      const samples = lines.map((line) => parseSample(line));
      const statuses = samples.reduce<Record<string, number>>((counts, sample) => {
        const named = String(sample.status);
        counts[named] = (counts[named] ?? 0) + 1;
        return counts;
      }, {});
      const failures = samples.filter((sample) => sample.status !== 200);

      expect(
        lines.length,
        `the poll ran through every leg and recorded ${lines.length} samples; the drill's length is ` +
          `${Math.round((Date.now() - drillStartMs) / 1000)} s at one sample every ${POLL_INTERVAL_SECONDS} s`
      ).toBeGreaterThanOrEqual(MIN_POLL_LINES);
      expect(
        failures,
        `not one public page sample may fail while the products around it change: ${failures
          .map((failure) => failure.raw)
          .join(' | ')}`
      ).toEqual([]);
      expect(pollFileLines(), 'the poll file the operator reads').toEqual([...lines]);

      // ── F-021: the poll saw the bytes, not only the status ───────────────
      // The poll now carries the page's own text, so a 200 whose body is not the
      // page is a failed open the drill can see. Leg 3 is the one window where
      // that state is the drill's own doing: every mismatch must sit inside it,
      // and at least one must be there — otherwise the expectation never fired
      // and the poll is blind again, which is the defect this fix removes.
      expect(
        wrongWindowStartAt,
        'leg 3 recorded when it switched the page to `wrong`'
      ).toBeGreaterThan(0);
      expect(wrongWindowEndAt, 'leg 3 recorded when it put the page back `ok`').toBeGreaterThan(
        wrongWindowStartAt
      );
      const mismatches = samples.filter((sample) => sample.mismatch);
      const wrongWindow = `[${utc(wrongWindowStartAt)}, ${utc(
        wrongWindowEndAt + POLL_REQUEST_CEILING_MS
      )}]`;
      const outsideWindow = mismatches.filter(
        (sample) =>
          sample.at < wrongWindowStartAt || sample.at > wrongWindowEndAt + POLL_REQUEST_CEILING_MS
      );
      expect(
        outsideWindow,
        `a sample that answers 200 with the wrong body is a failed open, and outside leg 3's own ` +
          `wrong-content window ${wrongWindow} it is the drill failing, not the drill working: ${outsideWindow
            .map((sample) => sample.raw)
            .join(' | ')}`
      ).toEqual([]);
      expect(
        mismatches.length,
        `the poll carries \`${CANARY_MARKER}\`, so leg 3's wrong-content window ${wrongWindow} must ` +
          `hold at least one \`content-mismatch\` sample: ${lines.join(' | ')}`
      ).toBeGreaterThanOrEqual(1);

      const messages = await live.messages();
      const titles = titlesOf(messages);
      for (const message of messages) {
        observe(`[MON-005] sink ${message.arrivedAt} ${message.title} (${message.outcome})`);
      }

      // Named in the product's own words, then counted: a message that says the
      // right thing once and a message that says it four times are different
      // failures, and the criterion forbids both.
      expect(titles, 'the wrong-content break is named as the monitor names it').toContain(
        'holocron: WRONG CONTENT'
      );
      expect(titles, 'the door-only break is named as the monitor names it').toContain(
        'holocron: DOOR'
      );
      expect(titles, 'each break is marked recovered as the monitor marks it').toContain(
        'holocron: RECOVERED'
      );
      expect(titles, 'the page never stopped serving, so it is never named down').not.toContain(
        'holocron: PAGES'
      );
      expect(countTitle(messages, WRONG_CONTENT), 'one wrong-content message per break').toBe(1);
      expect(countTitle(messages, DOOR), 'one door message per break').toBe(1);
      expect(countTitle(messages, RECOVERED), 'one recovery message per break').toBe(2);
      expect(countTitle(messages, PAGES), 'the page never went down, so no PAGES message').toBe(0);
      expect(titles, 'the drill’s four messages, in the order its four legs raised them').toEqual([
        WRONG_CONTENT,
        RECOVERED,
        DOOR,
        RECOVERED,
      ]);
      expect(
        messages.every((message) => message.outcome === 'accepted'),
        'every accepted alert was accepted by the sink on its first POST'
      ).toBe(true);

      // Each break reached the operator inside the five-minute receipt bound.
      expect(
        wrongContentReceiptMs,
        `a wrong-content break reaches the operator inside ${RECEIPT_BOUND_MS / 1000} s (it took ${wrongContentReceiptMs} ms)`
      ).toBeLessThanOrEqual(RECEIPT_BOUND_MS);
      expect(wrongContentReceiptMs, 'a receipt is never negative').toBeGreaterThanOrEqual(0);
      expect(
        doorReceiptMs,
        `a door-only break reaches the operator inside ${RECEIPT_BOUND_MS / 1000} s (it took ${doorReceiptMs} ms)`
      ).toBeLessThanOrEqual(RECEIPT_BOUND_MS);
      expect(doorReceiptMs, 'a receipt is never negative').toBeGreaterThanOrEqual(0);

      writeArtifact({
        task: 'MON-005',
        flow: 'J-OPERATE',
        uc: 'UC-ARCH-05',
        ran_at: utc(drillStartMs),
        duration_ms: Date.now() - drillStartMs,
        stack: {
          run: live.runId,
          target: live.target.url,
          sink: live.sink.url,
          monitor: live.monitor.name,
          door: door.url,
          door_client: door.client.name,
          hive: { host: world?.host, world: world?.runId },
        },
        poll: {
          file: path.relative(REPO_ROOT, POLL_LOG_PATH),
          interval_seconds: POLL_INTERVAL_SECONDS,
          samples: samples.length,
          by_status: statuses,
          failures: failures.length,
          content_mismatches: mismatches.length,
          wrong_content_window: {
            starts_at: utc(wrongWindowStartAt),
            ends_at: utc(wrongWindowEndAt + POLL_REQUEST_CEILING_MS),
          },
          lines: [...lines],
        },
        legs,
        sink: {
          messages: messages.map((message) => ({
            title: message.title,
            arrivedAt: message.arrivedAt,
            outcome: message.outcome,
          })),
          wrong_content: countTitle(messages, WRONG_CONTENT),
          door: countTitle(messages, DOOR),
          recovered: countTitle(messages, RECOVERED),
          pages: countTitle(messages, PAGES),
        },
      });

      observe(
        `[MON-005] J-OPERATE — ${samples.length} samples, ${failures.length} non-200; ` +
          `one WRONG CONTENT, one DOOR, two RECOVERED, no PAGES`
      );

      // ── the lines gate step 14 reads ─────────────────────────────────────
      // Printed once, after the journey and behind every assertion above, each
      // from what this run observed: the refusal leg 1 waited for, the hive
      // cycle leg 2 drove, and the samples the poll itself counted. Reaching
      // this block at all means the four legs held; the numbers are the run's.
      observe(`promotion: refused — ${refusalLine}`);
      observe(`hive: stopped then started — ${hiveCycleLine}`);
      observe(`poll: ${failures.length} failed of ${samples.length}`);
      observe(
        `poll content: ${mismatches.length} content-mismatch of ${samples.length} — ` +
          `all inside leg 3's window ${wrongWindow}`
      );
    },
    DRILL_TIMEOUT_MS
  );
});
