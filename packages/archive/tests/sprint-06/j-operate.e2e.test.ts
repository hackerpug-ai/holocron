/**
 * MON-005 — J-OPERATE: one scripted rehearsal of UC-ARCH-05 on throwaway Workers.
 *
 * A reader polls the run-scoped canary every ten seconds while the monitor's
 * own cron probes the page and the archive door. Only the deployed monitor
 * writes probe rows or sends messages to the receiver.
 *
 * 1. Promote a candidate with a blank public address. The old version must
 *    keep serving and the next scheduled probes must leave the receiver quiet.
 * 2. Serve HTTP 200 without the canary marker, then restore it. Expect one
 *    WRONG CONTENT alert followed by one RECOVERED message.
 * 3. Break only the door and roll it back. Expect one DOOR alert followed by
 *    one RECOVERED message.
 *
 * The separate OPERATE-POLLER-NEGATIVE-CONTROL holds the page down for 30
 * seconds to prove the same reader can record 503s.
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
import { fileURLToPath } from 'node:url';
import { stripVTControlCharacters } from 'node:util';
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
const SPRINT_ID = 'sprint-07-ship-updates-without-readers-noticing-and-hear-about-trouble';

/** The flow's declared artifact (`.spec/…/human-flows.json` → `artifact`). */
const ARTIFACT_PATH = path.join(REPO_ROOT, '.tmp', SPRINT_ID, 'e2e-evidence', 'J-OPERATE.json');
/** The poll file: one sample per line, exactly as the poller prints it (`<utc-iso> <status>[ content-mismatch]`). */
const POLL_LOG_PATH = path.join(REPO_ROOT, '.tmp', SPRINT_ID, 'j-operate-poll.log');

/** The product's own poller — spawned, never re-implemented. */
const POLLER = path.join(REPO_ROOT, 'packages', 'web', 'scripts', 'poll-circulating-token.sh');
/** SHIP-001's promotion command. */
const PROMOTE = path.join(ARCHIVE_DIR, 'scripts', 'promote-archive.mjs');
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
 * of watching — and the three legs can finish sooner than that. The poll is
 * therefore held open until the floor is met, so the journey's zero-failure
 * claim covers the window the criterion names and not merely the legs' own
 * duration. The slack is one cron minute plus the poller's own start-up.
 */
const OBSERVATION_FLOOR_MS = MIN_POLL_LINES * POLL_INTERVAL_SECONDS * 1000;
const OBSERVATION_FLOOR_DEADLINE_MS = OBSERVATION_FLOOR_MS + 120_000;
/** The poller's own orphan guard: a killed test still stops sampling. */
const POLLER_ORPHAN_GUARD_SECONDS = 45 * 60;
/** A CLI call that measures in tens of seconds; a hang is a bug, not a slow account. */
const CLI_TIMEOUT_MS = 300_000;
/** The whole drill, as the task file budgets it. */
const DRILL_TIMEOUT_MS = 40 * 60_000;
/** Allow time for provisioning, initial cron activation and teardown. */
const FIXTURE_TIMEOUT_MS = 60 * 60_000;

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
 * when leg 2 puts the page back `ok` can still carry the wrong body and be
 * stamped up to this long after the restore. That is the only slack leg 2's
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
/** Cleanup needs only the name, even if the CLI fails to return the key. */
let drillClient: string | undefined;
/** The generated door config the version legs deploy from; removed in `afterAll`. */
let doorConfigDir: string | undefined;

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
  // `content-mismatch` and counts as a failed open. Leg 2 puts the page into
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

/** The journey needs both a minimum count and a sample through the end of the drill. */
async function waitForSamples(
  poll: Poll,
  count: number,
  deadlineMs: number,
  lastSampleAtLeast = 0
): Promise<readonly string[]> {
  return until(
    `the poll to record ${count} sample(s)` +
      (lastSampleAtLeast ? ` through ${utc(lastSampleAtLeast)}` : ''),
    () => {
      const lines = poll.lines();
      const last = lines.at(-1);
      if (lines.length < count || !last || parseSample(last).at < lastSampleAtLeast) {
        return undefined;
      }
      return lines;
    },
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

// ── the promote command, and the door it promotes ──────────────────────────

/** Promote only the run-scoped preview door, using this run's read key. */
function promote(name: string, key: string) {
  const result = spawnSync(
    process.execPath,
    [PROMOTE, '--name', name, '--env', 'preview', '--var', 'PUBLIC_DOCS_ORIGIN: '],
    {
      cwd: ARCHIVE_DIR,
      encoding: 'utf8',
      env: { ...process.env, PROMOTE_KEY: key },
      maxBuffer: 32 * 1024 * 1024,
      timeout: CLI_TIMEOUT_MS,
    }
  );
  // Assertion diffs and the gate log must never carry a key, even on failure.
  return {
    status: result.status,
    stdout: (result.stdout ?? '').replaceAll(key, '[redacted]'),
    stderr: (result.error?.message ?? result.stderr ?? '').replaceAll(key, '[redacted]'),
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

/** A split deployment cannot prove that only the old door is serving. */
function servingVersion(name: string, configPath: string): string {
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
  const { versions }: { versions?: { version_id?: string; percentage?: number }[] } = JSON.parse(
    read.stdout
  );
  const version = versions?.[0];
  if (
    !Array.isArray(versions) ||
    versions.length !== 1 ||
    version?.percentage !== 100 ||
    typeof version.version_id !== 'string' ||
    !version.version_id.trim()
  ) {
    throw new Error(`${name}: expected exactly one deployed version at 100%`);
  }
  return version.version_id;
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

/** Check the login before creating any Worker, database or client. */
function requireWranglerLogin(): void {
  const whoami = askWrangler(['whoami', '--json'], { cwd: ARCHIVE_DIR, timeoutMs: CLI_TIMEOUT_MS });
  // Plain-text whoami exits zero even when there is no login.
  let identity: { loggedIn?: boolean; accounts?: { id: string }[] };
  try {
    identity = JSON.parse(whoami.stdout);
  } catch {
    throw new Error(`Could not verify Cloudflare login (wrangler whoami exited ${whoami.exit})`);
  }
  if (identity.loggedIn === false) {
    throw new Error(
      'Wrangler is not logged in to Cloudflare. Run wrangler login or supply CLOUDFLARE_API_TOKEN.'
    );
  }
  if (whoami.exit !== 0 || identity.loggedIn !== true || !Array.isArray(identity.accounts)) {
    throw new Error(`Could not verify Cloudflare login (wrangler whoami exited ${whoami.exit})`);
  }
  if (!identity.accounts.some((account) => account.id === ACCOUNT_ID)) {
    throw new Error(`Wrangler is logged in, but not to Cloudflare account ${ACCOUNT_ID}`);
  }
}

/** Issues the drill's own read-only door key and returns the secret the CLI printed once. */
function issueDoorKey(runId: string): string {
  const name = `j-operate-${runId}`;
  drillClient = name;
  const issued = spawnSync(
    HOLO_BIN,
    ['clients', 'issue', name, '--scopes', 'archive:read', '--env', 'preview'],
    { cwd: REPO_ROOT, encoding: 'utf8', timeout: CLI_TIMEOUT_MS }
  );
  if (issued.status !== 0) {
    // Either stream could carry a key if issuance failed partway through.
    throw new Error(`holo clients issue ${name} exited ${String(issued.status)}`);
  }
  const found = /^secret:\s*(\S+)\s*$/m.exec(issued.stdout);
  if (found === null || found[1] === undefined) {
    throw new Error(`holo clients issue ${name} printed no secret line`);
  }
  return found[1];
}

/** Revokes the drill's key; a revoke that fails is reported, never swallowed. */
function revokeDoorKey(): void {
  if (drillClient === undefined) return;
  const revoke = spawnSync(HOLO_BIN, ['clients', 'revoke', drillClient, '--env', 'preview'], {
    cwd: REPO_ROOT,
    encoding: 'utf8',
    timeout: CLI_TIMEOUT_MS,
  });
  if (revoke.status !== 0) {
    throw new Error(`holo clients revoke ${drillClient} exited ${String(revoke.status)}`);
  }
  drillClient = undefined;
}

/** Release both resources that the monitor stack does not own. */
function cleanUpDoor(): void {
  try {
    revokeDoorKey();
  } finally {
    if (doorConfigDir !== undefined) rmSync(doorConfigDir, { recursive: true, force: true });
  }
}

/** The stack's signal handler exits after removing the resources it owns. */
function cleanUpBeforeStackExit(): void {
  try {
    cleanUpDoor();
  } catch (error) {
    console.error('[MON-005] interrupted drill cleanup failed', error);
  }
}

/**
 * The stack reads the cron's rows in time order. During setup the monitor can
 * run before its secrets are installed. After a refusal the first probe of
 * each target must succeed, even if a later probe would have recovered.
 */
async function waitForOkProbes(
  live: MonitorStack,
  sinceMs: number,
  what: string,
  { deadlineMs = CRON_WAIT_MS, requireNext = false } = {}
): Promise<{ pages: string; door: string }> {
  const seen: string[] = [];
  try {
    return await until(
      `${what}: one ok probe of the page and one of the door`,
      async () => {
        const rows = await live.probeRows();
        const fresh = rows.filter((row) => Number(row['at']) > sinceMs);
        const firstProbe = (target: 'pages' | 'door') =>
          fresh.find((row) => row['target'] === target && (requireNext || row['class'] === 'ok'));
        const pages = firstProbe('pages');
        const door = firstProbe('door');
        if (pages && door) {
          expect(pages['class'], `${what}: first page probe`).toBe('ok');
          expect(door['class'], `${what}: first door probe`).toBe('ok');
          return { pages: utc(Number(pages['at'])), door: utc(Number(door['at'])) };
        }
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
      'Set PLATFORM_IT=1 to authorize the J-OPERATE drill to create temporary Cloudflare Workers and a D1 database.'
    );
  }
  requireWranglerLogin();

  // The stack deploys four real Workers, the monitor's own database and a
  // read-only client; MON-002 tears all of it down again on every path,
  // including a failed boot.
  const opened = await openMonitorStack({ door: true });
  stack = opened;
  if (opened.door === undefined) {
    throw new Error('openMonitorStack({ door: true }) returned no door');
  }
  process.prependOnceListener('SIGINT', cleanUpBeforeStackExit);
  process.prependOnceListener('SIGTERM', cleanUpBeforeStackExit);

  observe(
    `[MON-005] fixture — run ${opened.runId}; target ${opened.target.name}; sink ${opened.sink.name}; ` +
      `door ${opened.door.name}`
  );

  // The fixture's own record: one `ok` probe per target, written by the
  // monitor's cron, before either case acts.
  await waitForOkProbes(opened, Date.now() - FIRST_PROBE_WAIT_MS, 'the fixture', {
    deadlineMs: FIRST_PROBE_WAIT_MS,
  });
  observe('[MON-005] fixture — both targets probed ok by the monitor’s own cron');
}, FIXTURE_TIMEOUT_MS);

/**
 * Wrangler 4.127.1 deletes the Worker, then lists legacy Workers Sites KV
 * namespaces. None of these Workers uses Sites. If that lookup alone was
 * denied, require Cloudflare to confirm every Worker is gone. A failed
 * revoke, database deletion or ambiguous lookup still fails the suite.
 */
async function tearDownStack(live: MonitorStack): Promise<void> {
  const workers = [live.monitor.name, live.target.name, live.sink.name];
  if (live.door) workers.push(live.door.name);
  try {
    await live.teardown();
  } catch (error) {
    if (!(error instanceof Error)) throw error;
    const [heading, ...failures] = stripVTControlCharacters(error.message)
      .trim()
      .split(/\n(?=wrangler |holo )/);
    const onlySitesLookups = failures.every((failure) => {
      const match = /^wrangler delete --name (\S+) exited 1: /.exec(failure);
      return (
        match?.[1] !== undefined &&
        workers.includes(match[1]) &&
        failure.includes(`(/accounts/${ACCOUNT_ID}/storage/kv/namespaces) failed.`) &&
        failure.includes('Authentication error [code: 10000]')
      );
    });
    if (heading !== 'teardown left resources behind:' || !failures.length || !onlySitesLookups) {
      throw error;
    }
    observe('[MON-005] Wrangler could not list legacy Sites KV namespaces after deletion.');
  }

  for (const name of workers) {
    const result = askWrangler(['deployments', 'list', '--name', name]);
    if (result.exit !== 1 || !stripVTControlCharacters(result.stderr).includes('[code: 10007]')) {
      throw new Error(
        `Could not confirm deletion of ${name} (deployments list exit ${result.exit})`
      );
    }
  }
  observe(`[MON-005] Cloudflare confirmed all ${workers.length} temporary Workers are gone.`);
}

afterAll(async () => {
  const failures: string[] = [];
  process.removeListener('SIGINT', cleanUpBeforeStackExit);
  process.removeListener('SIGTERM', cleanUpBeforeStackExit);
  try {
    cleanUpDoor();
  } catch (error) {
    failures.push(error instanceof Error ? error.message : String(error));
  }
  if (stack !== undefined) {
    try {
      await tearDownStack(stack);
    } catch (error) {
      failures.push(error instanceof Error ? error.message : String(error));
    }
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
    'J-OPERATE — a refused promotion, a wrong-content page and a door-only break hold the poll at zero failures and raise one correctly named message per break',
    async () => {
      const live = stack;
      if (live === undefined) throw new Error('the drill stack was never opened');
      const door = live.door;
      if (door === undefined) throw new Error('openMonitorStack({ door: true }) returned no door');
      const key = issueDoorKey(live.runId);

      const drillStartMs = Date.now();
      const legs: LegObservation[] = [];
      const pageUrl = `${live.target.url}/d/canary`;
      const doorUrl = `${door.url}${MCP_PATH}`;
      // The two receipt bounds the criterion states, kept where the assertions
      // read them: how long each break took to reach the operator.
      let wrongContentReceiptMs = -1;
      let doorReceiptMs = -1;
      // Leg 2's own window, where a sample that answers 200 with the wrong body
      // is the drill's doing and nowhere else: when the page was put into mode
      // `wrong` (leg2At, taken before the flip so no sample can precede it) and
      // when it was put back `ok`.
      let wrongWindowStartAt = -1;
      let wrongWindowEndAt = -1;
      // The refusal the operator reads in gate step 14.
      let refusalLine = '';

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
        const firstSample = parseSample(opening[0] ?? '');
        expect(firstSample.status, 'the first sample before leg 1').toBe(200);
        await waitForOkProbes(live, drillStartMs - CRON_WAIT_MS, 'the drill’s start');

        // ── leg 1: a refused promotion ──────────────────────────────────────
        const leg1At = Date.now();
        doorConfigDir = mkdtempSync(path.join(os.tmpdir(), 'mon005-door-'));
        const configPath = await writeDoorVersionConfig(door.name, doorConfigDir);
        const previousVersion = servingVersion(door.name, configPath);
        const refused = promote(door.name, key);
        const refusedAt = Date.now();
        expect(refused.status, `${refused.stdout}${refused.stderr}`).toBe(1);
        expect(refused.stdout).toContain('handshake: FAIL DOOR_HTTP HTTP 500');
        expect(refused.stdout).toContain('candidate door: FAIL');
        refusalLine =
          refused.stdout.match(/^PROMOTION REFUSED: [\da-f-]+ was not deployed$/im)?.[0] ?? '';
        expect(refusalLine, 'the promotion names the refused version').toContain(
          'PROMOTION REFUSED'
        );

        const versionAfterRefusal = servingVersion(door.name, configPath);
        expect(versionAfterRefusal, 'the refusal left the original door at 100%').toBe(
          previousVersion
        );
        const stillServing = await probeDoor({ url: doorUrl, key });
        expect(
          stillServing.ok,
          `the door after a refused promotion: ${JSON.stringify(stillServing)}`
        ).toBe(true);
        // A ledger read before the cron has observed both targets proves nothing.
        const okProbesAt = await waitForOkProbes(live, refusedAt, 'after the refused promotion', {
          requireNext: true,
        });
        expect(await live.messages(), 'a refused promotion raises no message').toEqual([]);
        legs.push({
          leg: '1 refused promotion',
          startedAt: utc(leg1At),
          endedAt: utc(Date.now()),
          observation: {
            exit: refused.status,
            refused: 'PROMOTION REFUSED',
            refusedAt: utc(refusedAt),
            previousVersion,
            versionAfterRefusal,
            okProbesAt,
            doorStillServing: stillServing.ok,
            messagesRaised: 0,
          },
        });
        observe(
          `[MON-005] leg 1 — ${refusalLine}. Version ${previousVersion} still serves 100%. ` +
            `Next probes ok for pages at ${okProbesAt.pages} and door at ${okProbesAt.door}.`
        );

        // ── leg 2: a page that serves the wrong thing ───────────────────────
        const leg2At = Date.now();
        wrongWindowStartAt = leg2At;
        const beforeLeg2 = lastMessageId(await live.messages());
        await live.setTargetMode('wrong');
        const wrongContent = await waitForTitle(live, WRONG_CONTENT, {
          afterId: beforeLeg2,
          deadlineMs: RECEIPT_BOUND_MS,
        });
        wrongContentReceiptMs = Date.parse(wrongContent.arrivedAt) - leg2At;
        await live.setTargetMode('ok');
        wrongWindowEndAt = Date.now();
        const wrongRecovered = await waitForTitle(live, RECOVERED, {
          afterId: wrongContent.id,
          deadlineMs: RECEIPT_BOUND_MS,
        });
        legs.push({
          leg: '2 wrong content',
          startedAt: utc(leg2At),
          endedAt: utc(Date.now()),
          observation: {
            title: wrongContent.title,
            arrivedAt: wrongContent.arrivedAt,
            receiptMs: wrongContentReceiptMs,
            recoveredAt: wrongRecovered.arrivedAt,
          },
        });
        observe(
          `[MON-005] leg 2 — ${wrongContent.title} arrived ${wrongContentReceiptMs} ms after the break; ` +
            `${wrongRecovered.title} at ${wrongRecovered.arrivedAt}`
        );

        // ── leg 3: a door-only break, deployed and rolled back ──────────────
        const leg3At = Date.now();
        const beforeLeg3 = lastMessageId(await live.messages());
        const before = servingVersion(door.name, configPath);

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
          afterId: beforeLeg3,
          deadlineMs: RECEIPT_BOUND_MS,
        });
        doorReceiptMs = Date.parse(doorMessage.arrivedAt) - leg3At;

        const rolledBack = askWrangler(
          ['rollback', before, '--name', door.name, '--config', configPath, '-y'],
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
        const after = servingVersion(door.name, configPath);
        expect(
          after,
          `the rollback must restore the version that was serving before the break (${before})`
        ).toBe(before);
        const doorRecovered = await waitForTitle(live, RECOVERED, {
          afterId: doorMessage.id,
          deadlineMs: RECEIPT_BOUND_MS,
        });
        legs.push({
          leg: '3 door-only break',
          startedAt: utc(leg3At),
          endedAt: utc(Date.now()),
          observation: {
            previousVersion: before,
            candidateVersion,
            broke: broken.ok ? 'answered' : broken.reason,
            title: doorMessage.title,
            arrivedAt: doorMessage.arrivedAt,
            receiptMs: doorReceiptMs,
            restoredVersion: after,
            restoredOk: restored.ok,
            recoveredAt: doorRecovered.arrivedAt,
          },
        });
        observe(
          `[MON-005] leg 3 — ${doorMessage.title} arrived ${doorReceiptMs} ms after the break ` +
            `(${broken.ok ? 'answered' : broken.reason}); rolled back to ${after} — ` +
            `${doorRecovered.title} at ${doorRecovered.arrivedAt}`
        );

        // ── the poll: not one failure through every leg ──────────────────────
        // Sixty samples span only 59 intervals. Require ten full minutes and
        // a sample after recovery, even if the legs took longer than that.
        const legsEndedAt = Date.now();
        const held = await waitForSamples(
          poll,
          MIN_POLL_LINES,
          OBSERVATION_FLOOR_DEADLINE_MS,
          Math.max(legsEndedAt, firstSample.at + OBSERVATION_FLOOR_MS)
        );
        observe(
          `[MON-005] poll — the legs finished at ${Math.round((legsEndedAt - drillStartMs) / 1000)} s; ` +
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
      // page is a failed open the drill can see. Leg 2 is the one window where
      // that state is the drill's own doing: every mismatch must sit inside it,
      // and at least one must be there — otherwise the expectation never fired
      // and the poll is blind again, which is the defect this fix removes.
      expect(
        wrongWindowStartAt,
        'leg 2 recorded when it switched the page to `wrong`'
      ).toBeGreaterThan(0);
      expect(wrongWindowEndAt, 'leg 2 recorded when it put the page back `ok`').toBeGreaterThan(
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
        `a sample that answers 200 with the wrong body is a failed open, and outside leg 2's own ` +
          `wrong-content window ${wrongWindow} it is the drill failing, not the drill working: ${outsideWindow
            .map((sample) => sample.raw)
            .join(' | ')}`
      ).toEqual([]);
      expect(
        mismatches.length,
        `the poll carries \`${CANARY_MARKER}\`, so leg 2's wrong-content window ${wrongWindow} must ` +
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
      expect(titles, 'the exact alerts and recoveries in arrival order').toEqual([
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
      // Print the gate summary only after every assertion has passed.
      observe(`promotion: refused — ${refusalLine}`);
      observe(`poll: ${failures.length} failed of ${samples.length}`);
      observe(
        `poll content: ${mismatches.length} content-mismatch of ${samples.length} — ` +
          `all inside leg 2's window ${wrongWindow}`
      );
    },
    DRILL_TIMEOUT_MS
  );
});
