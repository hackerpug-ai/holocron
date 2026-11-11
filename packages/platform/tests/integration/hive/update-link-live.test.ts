/**
 * HUPD-001 / UC-ARCH-05 AC-1 — a share link keeps opening with the same bytes
 * while Fulcrum is stopped, shipped a new release and started on its own host.
 *
 * One locked flow, `FLOW-ARCH05-fulcrum-update-link-live` (T-ARCH-019, gate steps
 * 15, 28, 29, 30, 31, 32 and 41), played on the REAL production reader and a REAL
 * private hive:
 *
 * - The operator Mac reads `https://docs.holocrnlib.com/d/<token>` over real HTTPS
 *   every 10 seconds: the circulating link
 *   `/d/mcp-fbdeabce-9b1c-4568-ad3a-3c3f1e775328` and the address that was never
 *   minted, `/d/mcp-00000000-0000-4000-8000-000000000000`. A fetch that throws, or
 *   answers nothing within 8 seconds, is recorded as status `000` — a failed open is
 *   an observation, never a skip.
 * - The hive host is `kamino`, reached only through the real operator CLI
 *   `<repo>/bin/holo hive …` (which itself goes over Herdr) and the real
 *   `scripts/hive-release.sh`. The hive lives in Sprint 03's private world
 *   (`openPrivateHive()`, HIVE-004): its own home, its own database in the host's
 *   `fulcrum-hive-pg` container, and its own systemd user unit. The production home,
 *   database and unit on that host are never touched; the only thing this file reads
 *   about the production unit is its `MainPID`, before and after.
 * - The latest deployment of `holocron-archive` and of `holocron-web` is read with
 *   `wrangler deployments list --json` before the stop and after the start, and a
 *   changed id fails the flow. Nothing here deploys, uploads a version, promotes or
 *   rolls back either Worker: the proof is that the hive's own update moves neither.
 *
 * The sequence is the operator's: start the private hive on release `<run>-a`, read
 * the baselines and both deployments, poll, stop the hive, wait for at least two
 * samples on each address while it is stopped, ship `<run>-b` with
 * `scripts/hive-release.sh`, start it again, read the status (which must name
 * `<run>-b`), poll for another 60 seconds, then read both deployments again.
 *
 * No mock, no stub of `fetch`, the CLI or Herdr, no reader served from a local port,
 * no skipped case, and no deleted sample. The suite fails closed when `PLATFORM_IT`
 * is not `1`, and refuses to run against any host but `kamino`. The case also stops
 * itself before its runner would (`CASE_DEADLINE_MS`), so a slow host costs a named
 * failure whose world is removed, not a SIGKILL that leaves one behind.
 *
 * The case writes its flow's declared artifact
 * (`.tmp/sprint-06-ship-updates-without-readers-noticing-and-hear-about-trouble/e2e-evidence/FLOW-ARCH05-fulcrum-update-link-live.json`)
 * — every sample, the stop, release and start output lines and both Workers'
 * deployment ids — on a pass and on a failure, because `run_flow.py` fingerprints
 * exactly that path and a case that only printed would be green and unprovable.
 *
 *   PLATFORM_IT=1 pnpm vitest run --project integration \
 *     packages/platform/tests/integration/hive/update-link-live.test.ts \
 *     -t "FLOW-ARCH05-fulcrum-update-link-live"
 *
 * Every step prints one `FLOW-ARCH05 observation` line through
 * `process.stdout.write`, so the timings, the sample count and both Workers'
 * deployment ids are in the run's own output as well as in the artifact. No key, no
 * token beyond the two public reader addresses and no webhook address is printed or
 * recorded.
 */
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';

import { holoHive } from './harness/holo-hive';
import { openPrivateHive, type PrivateHive } from './harness/private-hive';

const HERE = dirname(fileURLToPath(import.meta.url));
/** tests/integration/hive → the repository root. */
const REPO_ROOT = resolve(HERE, '../../../../..');
const RELEASE_SCRIPT = join(REPO_ROOT, 'scripts', 'hive-release.sh');

/** The one locked flow this file plays, exactly as `human-flows.json` names it. */
const FLOW = 'FLOW-ARCH05-fulcrum-update-link-live';

/** The production public reader every sample comes from. */
const READER = 'https://docs.holocrnlib.com';
/** The pre-split circulating link the operator minted; this file only reads it. */
const LIVE_PATH = '/d/mcp-fbdeabce-9b1c-4568-ad3a-3c3f1e775328';
/** An address that was never a share link: the withdrawn page, not a document. */
const NEVER_PATH = '/d/mcp-00000000-0000-4000-8000-000000000000';
const LIVE_URL = `${READER}${LIVE_PATH}`;
const NEVER_URL = `${READER}${NEVER_PATH}`;

/** The heading the reader renders for that link, in its own `reading-title`. */
const LIVE_TITLE =
  'The Factory as One Harness Runtime — Wrapping the DeepSeek Harness into a Governed Software Factory';
/** The sentence the reader renders for an address that was never minted. */
const WITHDRAWN_TITLE = 'This document is no longer shared';

/** The hive host this flow acts on, and no other. */
const HIVE_HOST = 'kamino';
/** The production hive's own unit on that host; read for its pid, never driven. */
const PRODUCTION_UNIT = 'fulcrum-hive.service';

/** One tick per address, and the most a single fetch may take before it is a `000`. */
const TICK_MS = 10_000;
const FETCH_TIMEOUT_MS = 8_000;
/** 30 seconds of samples before the stop, and 60 seconds after the start. */
const TICKS_BEFORE_STOP = 3;
const WAIT_AFTER_START_MS = 60_000;
/** Two samples on each address must land while the hive is stopped. */
const STOPPED_TICKS_MINIMUM = 2;
/** How long the stopped window may take to collect those samples. */
const STOPPED_WINDOW_DEADLINE_MS = 180_000;
/** The success state's floor: at least 12 samples per address. */
const SAMPLES_MINIMUM = 12;

/**
 * The case's own deadline, checked between its steps.
 *
 * `human-flows.json` gives this flow `timeout_min: 45`, so its runner kills the
 * process at 60 × 45 + 300 = 3000 s — and a killed process never runs `close()`.
 * That is how two enabled units and three databases were found still on the host.
 * The case therefore stops itself at 40 minutes: a named failure that says how far
 * it had got, thrown while `finally` still has ten minutes to remove the private
 * world and write the artifact before anything kills it. Ten minutes is ten times
 * the longest measured run of this flow (368–414 s).
 */
const CASE_DEADLINE_MS = 40 * 60_000;
/** Vitest's own ceiling: above the case's deadline, below the runner's 3000 s. */
const CASE_TIMEOUT_MS = 45 * 60_000;
/** Shipping one release over Herdr; the script's own calls stay under 600 s. */
const SHIP_TIMEOUT_MS = 30 * 60_000;
/** A hive verb's own budget, plus room for the host's migration. */
const HIVE_VERB_TIMEOUT_MS = 10 * 60_000;
/** `wrangler deployments list` is a network read, not a deploy. */
const WRANGLER_TIMEOUT_MS = 120_000;
/** Cloudflare's own throttle answers `10429`; wait these out, then fail closed. */
const WRANGLER_RETRY_MS = [15_000, 30_000, 45_000, 60_000, 90_000] as const;
const RATE_LIMIT = /10429|rate limited|\b429\b/i;
/** One Worker's listing, then a breath before the next, so a burst is not the reason. */
const WORKER_CALL_SPACING_MS = 2_000;
/** How long the hive gets to write its boot row after `start`. */
const STATUS_DEADLINE_MS = 120_000;
/** Where the two shipping scripts stage a tree; never a cache-owned directory. */
const SHIP_SCRATCH_DIR = process.env.HIVE_SCRATCH_DIR ?? '/tmp/hive-004-release';

/** Both Workers whose latest deployment this flow compares; nothing here writes them. */
const WORKERS = [
  { name: 'holocron-archive', workspace: 'packages/archive' },
  { name: 'holocron-web', workspace: 'packages/web' },
] as const;

type Worker = (typeof WORKERS)[number];

/** The reader's own heading element, with whatever else the class list carries. */
const READER_TITLE = /<h1[^>]*class="[^"]*reading-title[^"]*"[^>]*>([\s\S]*?)<\/h1>/;

/**
 * The artifact `run_flow.py` fingerprints for this flow.
 *
 * The play writes its own evidence record to this very path when it finishes
 * (`<root>/.tmp/<sprint>/e2e-evidence/<flow>.json`), so the sample-by-sample record
 * this case writes is kept beside it as `<flow>.samples.json`: the declared artifact
 * is the play's, and the samples are still on disk for a reviewer.
 */
const ARTIFACT = resolve(
  REPO_ROOT,
  '.tmp/sprint-06-ship-updates-without-readers-noticing-and-hear-about-trouble/e2e-evidence',
  `${FLOW}.json`
);
/** The same record beside the play's own evidence file; see `writeArtifact()`. */
const SAMPLES_ARTIFACT = ARTIFACT.replace(/\.json$/, '.samples.json');

/** One read of one address: when, what status, how many bytes, and which bytes. */
interface Sample {
  readonly t: string;
  readonly atMs: number;
  readonly url: string;
  /** The HTTP status as text, or `000` for a fetch that threw or took over 8 s. */
  readonly status: string;
  readonly sha256: string;
  readonly bytes: number;
  readonly ms: number;
  readonly hasReadingTitle: boolean;
  readonly readingTitle: string | null;
  readonly withdrawnTitle: boolean;
}

/** One Worker's latest deployment, as Cloudflare reports it. */
interface Deployment {
  readonly worker: string;
  readonly workspace: string;
  readonly deploymentId: string;
  readonly versionIds: string[];
  readonly createdAt: string;
}

/** What one subprocess answered, with the shape every receipt in this file uses. */
interface Receipt {
  readonly status: number;
  readonly stdout: string;
  readonly stderr: string;
  readonly ms: number;
}

/** The facts `holo hive status --json` prints for one private home. */
interface HiveStatusFacts {
  readonly host?: unknown;
  readonly state?: unknown;
  readonly pid?: unknown;
  readonly version?: unknown;
  readonly router?: unknown;
  readonly activeRuns?: unknown;
  readonly waiting?: unknown;
}

interface WranglerDeployment {
  readonly id?: unknown;
  readonly created_on?: unknown;
  readonly versions?: readonly { readonly version_id?: unknown }[];
}

/** Everything the artifact carries, written on a pass and on a failure alike. */
interface FlowRecord {
  flow: string;
  verdict: 'pass' | 'fail';
  startedAt: string;
  endedAt: string | null;
  host: string;
  reader: string;
  addresses: { live: string; never: string };
  runId: string | null;
  home: string | null;
  unit: string | null;
  productionUnit: { name: string; mainPidBefore: string | null; mainPidAfter: string | null };
  baseline: { live: Sample | null; never: Sample | null };
  stoppedWindow: {
    fromMs: number | null;
    toMs: number | null;
    liveSamples: number;
    neverSamples: number;
  };
  lifecycle: {
    startOnA: Receipt | null;
    stop: (Receipt & { atMs: number; exitedAtMs: number }) | null;
    releaseB: (Receipt & { id: string }) | null;
    startOnB: (Receipt & { exitedAtMs: number }) | null;
  };
  deployments: { before: Deployment[] | null; after: Deployment[] | null };
  hiveStatus: {
    before: { facts: HiveStatusFacts | null; reads: Record<string, unknown>[] };
    after: { facts: HiveStatusFacts | null; reads: Record<string, unknown>[] };
  };
  samples: Sample[];
  counts: { live: number; never: number };
  failures: string[];
}

const worlds: PrivateHive[] = [];
let activePoll: ReaderPoll | null = null;

function sleep(ms: number): Promise<void> {
  return new Promise((resolvePromise) => setTimeout(resolvePromise, ms));
}

function sha256(bytes: Buffer): string {
  return createHash('sha256').update(bytes).digest('hex');
}

function message(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** The last words of a failed call, for a named failure the reader can act on. */
function tail(receipt: Receipt): string {
  const spoken = (receipt.stderr.trim() === '' ? receipt.stdout : receipt.stderr)
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line !== '')
    .slice(-4)
    .join(' | ');
  const status = receipt.status === -1 ? 'the process never started' : `exit ${receipt.status}`;
  return spoken === '' ? status : `${status}: ${spoken}`;
}

/** A CLI subprocess's answer as a receipt. */
function callReceipt(
  call: { readonly status: number; readonly stdout: string; readonly stderr: string },
  atMs: number
): Receipt {
  return { status: call.status, stdout: call.stdout, stderr: call.stderr, ms: Date.now() - atMs };
}

function observe(step: string, observation: Record<string, unknown>): void {
  process.stdout.write(`FLOW-ARCH05 observation ${JSON.stringify({ step, ...observation })}\n`);
}

/** The heading the reader rendered inside its own `reading-title`, or none. */
function readingTitleOf(source: string): string | null {
  const matched = READER_TITLE.exec(source);
  return matched === null ? null : (matched[1] ?? '').trim();
}

/**
 * One real GET of one address.
 *
 * The fetch is `fetch`, against the public hostname, with an 8-second abort: a
 * throw, a timeout or a socket that never answers is the `000` sample the flow
 * needs to see, so it is recorded rather than raised.
 */
async function sampleOnce(url: string): Promise<Sample> {
  const t = new Date().toISOString();
  const atMs = Date.now();
  try {
    const response = await fetch(url, {
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      redirect: 'follow',
    });
    const bytes = Buffer.from(await response.arrayBuffer());
    const text = bytes.toString('utf8');
    return {
      t,
      atMs,
      url,
      status: String(response.status),
      sha256: sha256(bytes),
      bytes: bytes.byteLength,
      ms: Date.now() - atMs,
      hasReadingTitle: READER_TITLE.test(text),
      readingTitle: readingTitleOf(text),
      withdrawnTitle: text.includes(WITHDRAWN_TITLE),
    };
  } catch (error) {
    return {
      t,
      atMs,
      url,
      status: '000',
      sha256: `unfetched:${message(error).slice(0, 120)}`,
      bytes: 0,
      ms: Date.now() - atMs,
      hasReadingTitle: false,
      readingTitle: null,
      withdrawnTitle: false,
    };
  }
}

/**
 * The two addresses, read once per tick, for as long as the flow needs them.
 *
 * A tick samples both addresses together and then waits out the rest of the ten
 * seconds, so "every 10 seconds" is a real cadence and not a loop that only looks
 * like one when the network is slow. Nothing is cached: every sample is a fresh GET
 * of the public hostname.
 */
class ReaderPoll {
  readonly samples: Sample[] = [];
  private stopped = false;
  private loop: Promise<void> | null = null;

  start(): void {
    this.loop = this.run();
  }

  /** How many times both addresses have been read. */
  ticks(): number {
    return Math.min(this.countOf(LIVE_URL), this.countOf(NEVER_URL));
  }

  countOf(url: string): number {
    let total = 0;
    for (const sample of this.samples) if (sample.url === url) total += 1;
    return total;
  }

  firstOf(url: string): Sample {
    const found = this.samples.find((sample) => sample.url === url);
    if (found === undefined) {
      throw new Error(`the poll has no sample of ${url} yet, so there is no baseline`);
    }
    return found;
  }

  /** The samples of one address whose read landed inside `[fromMs, toMs)`. */
  between(url: string, fromMs: number, toMs: number): Sample[] {
    return this.samples.filter(
      (sample) => sample.url === url && sample.atMs >= fromMs && sample.atMs < toMs
    );
  }

  /** Waits until both addresses have been read `total` times, or fails by name. */
  async waitForTicks(total: number, deadlineMs: number): Promise<void> {
    const deadline = Date.now() + deadlineMs;
    while (this.ticks() < total) {
      if (Date.now() > deadline) {
        throw new Error(
          `the poll reached ${String(this.ticks())} of ${String(total)} ticks before its ${String(deadlineMs)} ms deadline`
        );
      }
      await sleep(250);
    }
  }

  /** Stops after the tick in flight, so no sample is lost or cut in half. */
  async stop(): Promise<readonly Sample[]> {
    this.stopped = true;
    await this.loop;
    return this.samples;
  }

  private async run(): Promise<void> {
    while (!this.stopped) {
      const tickAt = Date.now();
      const pair = await Promise.all([sampleOnce(LIVE_URL), sampleOnce(NEVER_URL)]);
      for (const sample of pair) this.samples.push(sample);
      const remaining = TICK_MS - (Date.now() - tickAt);
      if (remaining > 0) await sleep(remaining);
    }
  }
}

/**
 * The latest deployment of one Worker, read (never written) with the operator's own
 * logged-in `wrangler`.
 *
 * The listing is oldest-first in Cloudflare's answer, so "latest" is the greatest
 * `created_on`, and the version ids are sorted: a reordered list is not a change.
 *
 * The read is retried while Cloudflare answers its own rate limit: the endpoint is
 * shared with every other caller on the account, the listing is a read with no side
 * effect, and a throttled second is not a fact about either Worker. Anything else —
 * a credential the CLI no longer has, a Worker that is not there — fails at once,
 * because retrying it would only delay the same answer.
 */
async function latestDeployment(worker: Worker): Promise<Deployment> {
  for (let attempt = 0; ; attempt += 1) {
    const receipt = await runAsync(
      'pnpm',
      ['-C', worker.workspace, 'exec', 'wrangler', 'deployments', 'list', '--json'],
      { env: process.env, timeoutMs: WRANGLER_TIMEOUT_MS, cwd: REPO_ROOT }
    );
    if (receipt.status !== 0) {
      const throttled = RATE_LIMIT.test(`${receipt.stderr}\n${receipt.stdout}`);
      const wait = WRANGLER_RETRY_MS[attempt];
      if (!throttled || wait === undefined) {
        throw new Error(`listing ${worker.name}'s deployments did not run: ${tail(receipt)}`);
      }
      process.stdout.write(
        `FLOW-ARCH05 observation ${JSON.stringify({
          step: 'deployments-retry',
          worker: worker.name,
          attempt: attempt + 1,
          waitMs: wait,
        })}\n`
      );
      await sleep(wait);
      continue;
    }
    return parseDeployment(worker, receipt);
  }
}

/** The latest deployment in one `wrangler deployments list --json` answer. */
function parseDeployment(worker: Worker, receipt: Receipt): Deployment {
  const opened = receipt.stdout.indexOf('[');
  const closed = receipt.stdout.lastIndexOf(']');
  if (opened === -1 || closed <= opened) {
    throw new Error(
      `listing ${worker.name}'s deployments answered no JSON array: ${tail(receipt)}`
    );
  }

  let parsed: WranglerDeployment[];
  try {
    parsed = JSON.parse(receipt.stdout.slice(opened, closed + 1)) as WranglerDeployment[];
  } catch (error) {
    throw new Error(
      `listing ${worker.name}'s deployments answered unreadable JSON: ${message(error)}`
    );
  }
  if (parsed.length === 0) {
    throw new Error(`${worker.name} has no deployment at all, so there is nothing to compare`);
  }

  const createdAtOf = (entry: WranglerDeployment): string =>
    typeof entry.created_on === 'string' ? entry.created_on : '';
  let newest = parsed[0] as WranglerDeployment;
  for (const candidate of parsed) {
    if (createdAtOf(candidate) >= createdAtOf(newest)) newest = candidate;
  }

  const deploymentId = typeof newest.id === 'string' ? newest.id : '';
  if (deploymentId === '') {
    throw new Error(`the latest deployment of ${worker.name} carries no id`);
  }
  const versionIds = (newest.versions ?? [])
    .map((version) => (typeof version.version_id === 'string' ? version.version_id : ''))
    .filter((version) => version !== '')
    .sort();

  return {
    worker: worker.name,
    workspace: worker.workspace,
    deploymentId,
    versionIds,
    createdAt: createdAtOf(newest),
  };
}

/** Both Workers, in the order the flow names them, one call at a time. */
async function latestDeployments(): Promise<Deployment[]> {
  const deployments: Deployment[] = [];
  for (const worker of WORKERS) {
    if (deployments.length > 0) await sleep(WORKER_CALL_SPACING_MS);
    deployments.push(await latestDeployment(worker));
  }
  return deployments;
}

/**
 * The two shipping scripts' environment: the host, the home, and a safe staging area.
 */
function shippingEnv(home: string): NodeJS.ProcessEnv {
  mkdirSync(SHIP_SCRATCH_DIR, { recursive: true });
  return {
    ...process.env,
    HOLO_HIVE_HOST: HIVE_HOST,
    HOLO_HIVE_HOME: home,
    COPYFILE_DISABLE: '1',
    TMPDIR: SHIP_SCRATCH_DIR,
  };
}

/**
 * Runs one subprocess without blocking this thread.
 *
 * `spawnSync` would hold the event loop for as long as the child runs, and the
 * release takes minutes: the poll below could not read either address for one
 * second of that time, so the flow's own ten-second cadence would be a claim about
 * a timeline the poller was not on. Every long step in this case is spawned
 * asynchronously for exactly that reason.
 */
function runAsync(
  command: string,
  argv: readonly string[],
  options: { readonly env: NodeJS.ProcessEnv; readonly timeoutMs: number; readonly cwd?: string }
): Promise<Receipt> {
  return new Promise<Receipt>((resolvePromise) => {
    const startedAt = Date.now();
    const child = spawn(command, [...argv], { cwd: options.cwd, env: options.env });
    let stdout = '';
    let stderr = '';
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      child.kill('SIGKILL');
    }, options.timeoutMs);

    child.stdout?.setEncoding('utf8');
    child.stdout?.on('data', (chunk: string) => {
      stdout += chunk;
    });
    child.stderr?.setEncoding('utf8');
    child.stderr?.on('data', (chunk: string) => {
      stderr += chunk;
    });
    child.on('error', (error: Error) => {
      clearTimeout(timer);
      resolvePromise({
        status: -1,
        stdout,
        stderr: `${stderr}${stderr === '' ? '' : '\n'}${error.message}`,
        ms: Date.now() - startedAt,
      });
    });
    child.on('close', (code: number | null) => {
      clearTimeout(timer);
      resolvePromise({
        status: timedOut ? -1 : (code ?? -1),
        stdout,
        stderr: timedOut
          ? `${stderr}${stderr === '' ? '' : '\n'}[killed after ${String(options.timeoutMs)} ms]`
          : stderr,
        ms: Date.now() - startedAt,
      });
    });
  });
}

/** Ships this worktree to `<home>/releases/<id>` with the real release script. */
function releaseTo(home: string, id: string, timeoutMs: number): Promise<Receipt> {
  return runAsync('bash', [RELEASE_SCRIPT, '--id', id, '--worktree', REPO_ROOT], {
    env: shippingEnv(home),
    timeoutMs,
  });
}

/** `systemctl --user is-active` for one unit on the hive's host. */
function unitState(world: PrivateHive, unit: string): string {
  const read = world.hostExec(`systemctl --user is-active '${unit}'`, { timeoutS: 60 });
  return read.stdout.trim();
}

/** One unit's `MainPID` on the hive's host, as the user manager reports it. */
function unitMainPid(world: PrivateHive, unit: string): string {
  const read = world.hostExec(`systemctl --user show -p MainPID --value '${unit}'`, {
    timeoutS: 60,
  });
  if (read.status !== 0) {
    throw new Error(`reading ${unit}'s MainPID on ${HIVE_HOST} did not run: ${read.stderr.trim()}`);
  }
  return read.stdout.trim();
}

/**
 * `holo hive status --json` for the private home, until it names `version`, or a
 * named failure once the boot row has had its 120 seconds.
 *
 * The status reads the version from the latest `hive_boots` row, which the hive
 * writes as it boots; so the version is a fact about a booted hive, not about the
 * instant `start` returns.
 */
async function statusUntil(
  world: PrivateHive,
  version: string
): Promise<{ facts: HiveStatusFacts; reads: Record<string, unknown>[] }> {
  const reads: Record<string, unknown>[] = [];
  const deadline = Date.now() + STATUS_DEADLINE_MS;
  for (;;) {
    const atMs = Date.now();
    const call = holoHive(['status', '--json'], { home: world.home, timeoutMs: 120_000 });
    const receipt = callReceipt(call, atMs);
    const text = receipt.stdout.trim();
    const opened = text.indexOf('{');
    const closed = text.lastIndexOf('}');
    const parsed =
      opened === -1 || closed <= opened
        ? null
        : (JSON.parse(text.slice(opened, closed + 1)) as HiveStatusFacts);
    reads.push({
      t: new Date().toISOString(),
      status: receipt.status,
      state: parsed?.state ?? null,
      version: parsed?.version ?? null,
    });
    if (receipt.status === 0 && parsed !== null && parsed.version === version) {
      return { facts: parsed, reads };
    }
    if (Date.now() > deadline) {
      throw new Error(
        `the private hive on ${HIVE_HOST} never read version ${version} in ${String(STATUS_DEADLINE_MS)} ms; last answer: ${text}`
      );
    }
    await sleep(3_000);
  }
}

/**
 * Writes the flow's artifact: every sample, the lifecycle lines and both Workers.
 *
 * `run_flow.py` fingerprints this path before and after the playback, so the case
 * must write it; and the same run overwrites it with its own evidence record when it
 * finishes. The sample record is therefore written twice — here, and as
 * `<flow>.samples.json` beside it — and every sample also goes to the run's own
 * output, which the play keeps as its log.
 */
function writeArtifact(record: FlowRecord): void {
  const body = `${JSON.stringify(record, null, 2)}\n`;
  mkdirSync(dirname(ARTIFACT), { recursive: true });
  writeFileSync(ARTIFACT, body, 'utf8');
  writeFileSync(SAMPLES_ARTIFACT, body, 'utf8');
}

afterAll(() => {
  for (const world of worlds) {
    try {
      world.close();
    } catch (error) {
      process.stderr.write(`FLOW-ARCH05 cleanup: ${message(error)}\n`);
    }
  }
});

describe('FLOW-ARCH05 — a share link keeps opening while Fulcrum updates', () => {
  it(
    `${FLOW}: the circulating link keeps opening with the same bytes while the private hive on ${HIVE_HOST} is stopped, shipped a new release and started`,
    async () => {
      if (process.env.PLATFORM_IT !== '1') {
        throw new Error(
          'PLATFORM_IT is not 1: this flow needs a real private hive on kamino, so it fails closed instead of skipping'
        );
      }
      const named = (process.env.HOLO_HIVE_HOST ?? '').trim();
      if (named !== '' && named !== HIVE_HOST) {
        throw new Error(
          `HOLO_HIVE_HOST names ${named}; FLOW-ARCH05 acts only on ${HIVE_HOST}, so no host was contacted`
        );
      }
      process.env.HOLO_HIVE_HOST = HIVE_HOST;

      const record: FlowRecord = {
        flow: FLOW,
        verdict: 'fail',
        startedAt: new Date().toISOString(),
        endedAt: null,
        host: HIVE_HOST,
        reader: READER,
        addresses: { live: LIVE_URL, never: NEVER_URL },
        runId: null,
        home: null,
        unit: null,
        productionUnit: { name: PRODUCTION_UNIT, mainPidBefore: null, mainPidAfter: null },
        baseline: { live: null, never: null },
        stoppedWindow: { fromMs: null, toMs: null, liveSamples: 0, neverSamples: 0 },
        lifecycle: { startOnA: null, stop: null, releaseB: null, startOnB: null },
        deployments: { before: null, after: null },
        hiveStatus: { before: { facts: null, reads: [] }, after: { facts: null, reads: [] } },
        samples: [],
        counts: { live: 0, never: 0 },
        failures: [],
      };
      const failures = record.failures;

      /**
       * The case's own deadline, as a claim between steps: `CASE_DEADLINE_MS` after
       * the case starts, every long step below asks first and throws `FLOW-ARCH05
       * DEADLINE` rather than letting the runner kill the process with the world
       * still on the host.
       */
      const startedAtMs = Date.now();
      const deadlineAtMs = startedAtMs + CASE_DEADLINE_MS;
      const claim = (step: string): void => {
        if (Date.now() < deadlineAtMs) return;
        throw new Error(
          `FLOW-ARCH05 DEADLINE: the case spent its ${String(
            Math.round((Date.now() - startedAtMs) / 1000)
          )} s before '${step}', so it stops here and removes the private world instead of being killed with it`
        );
      };
      /** Sleeps `ms`, ending at the deadline rather than past it. */
      const wait = async (ms: number, step: string): Promise<void> => {
        const capped = Math.min(ms, Math.max(0, deadlineAtMs - Date.now()));
        if (capped > 0) await sleep(capped);
        claim(step);
      };
      /**
       * One subprocess's budget: never longer than the case has left, so a release
       * or a hive verb cannot outlive the case's own deadline.
       */
      const budget = (ms: number): number =>
        Math.max(30_000, Math.min(ms, deadlineAtMs - Date.now()));

      let world: PrivateHive | null = null;
      let deploymentsBefore: Deployment[] | null = null;
      let deploymentsAfter: Deployment[] | null = null;

      try {
        world = openPrivateHive({ seed: false });
        worlds.push(world);
        record.runId = world.runId;
        record.home = world.home;
        record.unit = world.unit;
        observe('world', {
          host: world.host,
          runId: world.runId,
          home: world.home,
          unit: world.unit,
        });

        // The fixture's own record: the production hive keeps the state it had.
        record.productionUnit.mainPidBefore = unitMainPid(world, PRODUCTION_UNIT);

        // Release `<run>-a` is already installed by the world; `start` is what an
        // operator runs, and it is what makes the hive idle on that release.
        claim('starting the hive on the first release');
        const startOnA = holoHive(['start'], {
          home: world.home,
          timeoutMs: budget(HIVE_VERB_TIMEOUT_MS),
        });
        record.lifecycle.startOnA = callReceipt(startOnA, Date.now());
        observe('start-a', { status: startOnA.status, line: startOnA.stdout.trim() });
        expect(
          startOnA.status,
          `starting the private hive on release ${world.runId}-a did not run: ${startOnA.stderr.trim()}`
        ).toBe(0);
        expect(startOnA.stdout, 'the start names the host it started on').toContain(
          `started hive on ${HIVE_HOST}`
        );
        expect(startOnA.stdout, 'the start names release `<run>-a`').toContain(`${world.runId}-a`);

        claim('reading the first release from the hive status');
        const idleOnA = await statusUntil(world, `${world.runId}-a`);
        record.hiveStatus.before = { facts: idleOnA.facts, reads: idleOnA.reads };
        expect(
          [idleOnA.facts.host, idleOnA.facts.state, idleOnA.facts.version],
          'the private hive is idle on release `<run>-a` before the stop'
        ).toEqual([HIVE_HOST, 'idle', `${world.runId}-a`]);
        expect(
          unitState(world, world.unit),
          'the private hive runs under its own unit on the host before the stop'
        ).toBe('active');
        expect(world.unit, 'the private hive never runs under the production unit').not.toBe(
          PRODUCTION_UNIT
        );

        // Both Workers' latest deployment, before the stop.
        claim('reading both Worker deployments before the stop');
        deploymentsBefore = await latestDeployments();
        record.deployments = { before: deploymentsBefore, after: null };
        observe('deployments-before', {
          deployments: deploymentsBefore.map((deployment) => ({
            worker: deployment.worker,
            deploymentId: deployment.deploymentId,
            versionIds: deployment.versionIds,
          })),
        });

        // 30 seconds of samples before the stop, so the baseline is a live reading.
        const poll = new ReaderPoll();
        activePoll = poll;
        poll.start();
        claim('collecting the samples before the stop');
        await poll.waitForTicks(TICKS_BEFORE_STOP, TICKS_BEFORE_STOP * TICK_MS * 3);

        const liveBaseline = poll.firstOf(LIVE_URL);
        const neverBaseline = poll.firstOf(NEVER_URL);
        record.baseline = { live: liveBaseline, never: neverBaseline };
        observe('baseline', {
          live: {
            status: liveBaseline.status,
            sha256: liveBaseline.sha256,
            bytes: liveBaseline.bytes,
          },
          never: {
            status: neverBaseline.status,
            sha256: neverBaseline.sha256,
            bytes: neverBaseline.bytes,
          },
        });
        expect(
          [liveBaseline.status, liveBaseline.hasReadingTitle, liveBaseline.readingTitle],
          "the circulating link opens as 200 with the reader's own `reading-title` heading before the stop"
        ).toEqual(['200', true, LIVE_TITLE]);
        expect(
          [neverBaseline.status, neverBaseline.withdrawnTitle, neverBaseline.hasReadingTitle],
          'the never-minted address answers 404 with the withdrawn page `This document is no longer shared.` before the stop'
        ).toEqual(['404', true, false]);

        // The stop: the operator's own verb, for this private home only.
        claim('stopping the hive');
        const stopAt = Date.now();
        const stopCall = holoHive(['stop'], {
          home: world.home,
          timeoutMs: budget(HIVE_VERB_TIMEOUT_MS),
        });
        const stopExitedAt = Date.now();
        record.lifecycle.stop = {
          ...callReceipt(stopCall, stopAt),
          atMs: stopAt,
          exitedAtMs: stopExitedAt,
        };
        observe('stop', {
          status: stopCall.status,
          line: stopCall.stdout.trim(),
          ms: stopExitedAt - stopAt,
        });
        expect(
          stopCall.status,
          `stopping the private hive did not run: ${stopCall.stderr.trim()}`
        ).toBe(0);
        expect(stopCall.stdout, 'the stop announces the unit it disarmed').toContain(
          `stopped hive on ${HIVE_HOST}; the unit is disabled until holo hive start`
        );
        expect(
          unitState(world, world.unit),
          "the private hive's own unit is inactive after the stop, so the samples below are taken while it is stopped"
        ).toBe('inactive');

        // Keep it stopped until two samples on each address have landed.
        const stoppedDeadline = Date.now() + STOPPED_WINDOW_DEADLINE_MS;
        for (;;) {
          const liveStopped = poll.between(LIVE_URL, stopExitedAt, Date.now()).length;
          const neverStopped = poll.between(NEVER_URL, stopExitedAt, Date.now()).length;
          if (liveStopped >= STOPPED_TICKS_MINIMUM && neverStopped >= STOPPED_TICKS_MINIMUM) break;
          if (Date.now() > stoppedDeadline) {
            throw new Error(
              `only ${String(liveStopped)} live and ${String(neverStopped)} never-minted samples landed while the hive was stopped, before the ${String(STOPPED_WINDOW_DEADLINE_MS)} ms deadline`
            );
          }
          await sleep(500);
        }

        // The release: the real script, shipping `<run>-b` to this private home.
        const releaseId = `${world.runId}-b`;
        claim(`shipping ${releaseId}`);
        const releaseB = await releaseTo(world.home, releaseId, budget(SHIP_TIMEOUT_MS));
        record.lifecycle.releaseB = { id: releaseId, ...releaseB };
        observe('release-b', {
          id: releaseId,
          status: releaseB.status,
          line: releaseB.stdout.trim(),
          ms: releaseB.ms,
        });
        expect(releaseB.status, `shipping ${releaseId} did not run: ${tail(releaseB)}`).toBe(0);
        expect(
          releaseB.stdout,
          'the release names the id it shipped and the host it landed on'
        ).toContain(`released ${releaseId} to ${HIVE_HOST}`);

        // The start: the same verb, now on `<run>-b`.
        claim(`starting the hive on ${releaseId}`);
        const startOnB = holoHive(['start'], {
          home: world.home,
          timeoutMs: budget(HIVE_VERB_TIMEOUT_MS),
        });
        const startExitedAt = Date.now();
        record.lifecycle.startOnB = {
          ...callReceipt(startOnB, startExitedAt),
          exitedAtMs: startExitedAt,
        };
        observe('start-b', { status: startOnB.status, line: startOnB.stdout.trim() });
        expect(
          startOnB.status,
          `starting ${releaseId} did not run: ${startOnB.stderr.trim()}`
        ).toBe(0);
        expect(startOnB.stdout, 'the start names the host it started on').toContain(
          `started hive on ${HIVE_HOST}`
        );
        expect(startOnB.stdout, 'the hive comes back on release `<run>-b`').toContain(releaseId);

        claim('reading the new release from the hive status');
        const idleOnB = await statusUntil(world, releaseId);
        record.hiveStatus.after = { facts: idleOnB.facts, reads: idleOnB.reads };
        observe('status', {
          host: idleOnB.facts.host,
          state: idleOnB.facts.state,
          version: idleOnB.facts.version,
          reads: idleOnB.reads.length,
        });
        expect(
          [idleOnB.facts.host, idleOnB.facts.state, idleOnB.facts.version],
          'after the update the private hive is idle on the new release'
        ).toEqual([HIVE_HOST, 'idle', releaseId]);

        // 60 seconds after the start, then the poll ends.
        await wait(WAIT_AFTER_START_MS, 'the samples after the start');
        const samples = await poll.stop();
        activePoll = null;

        const liveStopped = samples.filter(
          (sample) =>
            sample.url === LIVE_URL && sample.atMs >= stopExitedAt && sample.atMs < startExitedAt
        ).length;
        const neverStopped = samples.filter(
          (sample) =>
            sample.url === NEVER_URL && sample.atMs >= stopExitedAt && sample.atMs < startExitedAt
        ).length;
        record.stoppedWindow = {
          fromMs: stopExitedAt,
          toMs: startExitedAt,
          liveSamples: liveStopped,
          neverSamples: neverStopped,
        };
        const liveSamples = samples.filter((sample) => sample.url === LIVE_URL);
        const neverSamples = samples.filter((sample) => sample.url === NEVER_URL);
        record.samples = [...samples];
        record.counts = { live: liveSamples.length, never: neverSamples.length };
        observe('poll', {
          ticks: poll.ticks(),
          live: liveSamples.length,
          never: neverSamples.length,
          stoppedLive: liveStopped,
          stoppedNever: neverStopped,
        });
        // Every sample, in the run's own output: the play replaces the declared
        // artifact with its evidence record, and its log is what survives that.
        for (const sample of samples) {
          observe('sample', {
            t: sample.t,
            address: sample.url === LIVE_URL ? 'live' : 'never',
            status: sample.status,
            bytes: sample.bytes,
            sha256: sample.sha256.slice(0, 16),
            ms: sample.ms,
          });
        }

        // Both Workers' latest deployment, after the start.
        claim('reading both Worker deployments after the start');
        deploymentsAfter = await latestDeployments();
        record.deployments = { before: deploymentsBefore, after: deploymentsAfter };
        observe('deployments-after', {
          deployments: deploymentsAfter.map((deployment) => ({
            worker: deployment.worker,
            deploymentId: deployment.deploymentId,
            versionIds: deployment.versionIds,
          })),
        });

        // ── the oracle ──────────────────────────────────────────────────────
        expect(
          liveSamples.length,
          'the circulating link was read at least 12 times'
        ).toBeGreaterThanOrEqual(SAMPLES_MINIMUM);
        expect(
          neverSamples.length,
          'the never-minted address was read at least 12 times'
        ).toBeGreaterThanOrEqual(SAMPLES_MINIMUM);

        const liveFailures = liveSamples.filter(
          (sample) =>
            sample.status !== '200' ||
            sample.sha256 !== liveBaseline.sha256 ||
            !sample.hasReadingTitle ||
            sample.readingTitle !== LIVE_TITLE
        );
        expect(
          liveFailures,
          "every sample of the circulating link answers 200 with the bytes read before the stop and the reader's own `reading-title` heading"
        ).toEqual([]);

        const neverFailures = neverSamples.filter(
          (sample) =>
            sample.status !== '404' ||
            sample.sha256 !== neverBaseline.sha256 ||
            !sample.withdrawnTitle ||
            sample.hasReadingTitle
        );
        expect(
          neverFailures,
          'every sample of the never-minted address answers 404 with the withdrawn page `This document is no longer shared.` and no `reading-title`'
        ).toEqual([]);

        expect(
          new Set(liveSamples.map((sample) => sample.sha256)).size,
          'exactly one SHA-256 across every sample of the circulating link, equal to the baseline read before the stop'
        ).toBe(1);
        expect(
          new Set(neverSamples.map((sample) => sample.sha256)).size,
          'exactly one SHA-256 across every sample of the never-minted address'
        ).toBe(1);

        expect(
          liveStopped,
          'at least two samples of the circulating link were taken between the exit of `holo hive stop` and the exit of `holo hive start`'
        ).toBeGreaterThanOrEqual(STOPPED_TICKS_MINIMUM);
        expect(
          neverStopped,
          'at least two samples of the never-minted address were taken while the hive was stopped'
        ).toBeGreaterThanOrEqual(STOPPED_TICKS_MINIMUM);

        record.productionUnit.mainPidAfter = unitMainPid(world, PRODUCTION_UNIT);
        expect(
          record.productionUnit.mainPidAfter,
          "the production hive's unit on the same host keeps the MainPID it had before the run"
        ).toBe(record.productionUnit.mainPidBefore);

        const settled = new Map(
          deploymentsAfter.map((deployment) => [deployment.worker, deployment] as const)
        );
        const beforeList = deploymentsBefore ?? [];
        for (const before of beforeList) {
          const after = settled.get(before.worker);
          expect(
            after,
            `${before.worker} still answers its deployment listing after the start`
          ).toBeDefined();
          expect(
            { id: after?.deploymentId, versions: after?.versionIds },
            `${before.worker}'s latest deployment is the one read before the stop: the hive's update deployed nothing`
          ).toEqual({ id: before.deploymentId, versions: before.versionIds });
        }

        record.verdict = 'pass';
        observe('verdict', {
          verdict: 'pass',
          liveSamples: liveSamples.length,
          neverSamples: neverSamples.length,
          sha256: liveBaseline.sha256.slice(0, 16),
          stoppedLive: liveStopped,
          version: releaseId,
          deployments: deploymentsAfter.map((deployment) => deployment.deploymentId),
        });
      } catch (error) {
        failures.push(message(error));
        record.verdict = 'fail';
        throw error;
      } finally {
        if (activePoll !== null) {
          try {
            record.samples = [...(await activePoll.stop())];
            activePoll = null;
          } catch (error) {
            failures.push(`ending the poll: ${message(error)}`);
          }
        }
        if (deploymentsAfter === null) {
          try {
            deploymentsAfter = await latestDeployments();
            record.deployments = { before: deploymentsBefore, after: deploymentsAfter };
          } catch (error) {
            failures.push(`reading the deployments afterwards: ${message(error)}`);
          }
        }
        if (world !== null && record.productionUnit.mainPidAfter === null) {
          try {
            record.productionUnit.mainPidAfter = unitMainPid(world, PRODUCTION_UNIT);
          } catch (error) {
            failures.push(`reading the production unit afterwards: ${message(error)}`);
          }
        }
        record.endedAt = new Date().toISOString();
        try {
          writeArtifact(record);
        } catch (error) {
          process.stderr.write(`FLOW-ARCH05 artifact: ${message(error)}\n`);
        }
        if (world !== null) {
          try {
            world.close();
          } catch (error) {
            process.stderr.write(`FLOW-ARCH05 cleanup: ${message(error)}\n`);
          }
        }
      }
    },
    CASE_TIMEOUT_MS
  );
});
