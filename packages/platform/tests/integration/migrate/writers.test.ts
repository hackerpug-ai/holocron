/**
 * MOVE-003 — the runner names the process writing the old system's database and
 * refuses to take a snapshot while it writes.
 *
 * What this lane proves, against real services only:
 *
 * - AC-1: the old system's own scheduler
 *   (`bun packages/platform/src/queue/scheduler-worker.ts`, in its own process
 *   group, `DATABASE_URL=<fixture url>`, `HOLO_SCHEDULER_CADENCE_MS=1000`,
 *   `HOLO_SCHEDULER_POLL_MS=200`) writes the fixture world, and
 *   `bin/holo migrate writers --source <fixture url> --watch 10` answers with
 *   the runner's own writing line and, inside it, the `job_runs` rows the
 *   scheduler wrote. Then the test stops that process group, waits for
 *   `pg_stat_activity` to hold no session of it, and — while its own probe
 *   connection keeps a live client backend beating `select 1` inside the
 *   window, so a verdict that counted sessions would answer "being written" —
 *   the same command answers
 *   `no one is writing the old system's database (watched 10 seconds)` with
 *   exit 0.
 * - AC-2: `bin/holo migrate writers` against the real old system on the
 *   holocron host names the container whose client address wrote during the
 *   window (`docker inspect`), its command, and the janitor jobs it wrote.
 * - AC-2 mechanism, live: the host's container map resolves the addresses
 *   `pg_stat_activity` really reports, holds exactly the containers Docker
 *   reports running, gives each of them an address, and holds no container
 *   Docker reports as exited/created/dead — the negative control for a
 *   hard-coded name. It reads the host's own state and never assumes that a
 *   particular container is up or down, so the sprint's operator gate (which
 *   stops and starts the scheduler) cannot turn this into a false red.
 *
 * Gating (never a skip): without `PLATFORM_IT=1` the lane throws its named
 * refusal in `beforeAll`; when the fleet's `embed` role is down the old
 * system's own seed refuses before writing a row, and that refusal fails here.
 *
 * The runner writes nothing and stops nothing: the only process this file stops
 * is the scheduler it started itself, and the only SQL it sends the old system
 * is a read inside a read-only transaction.
 *
 * Run (worktree root):
 *   PLATFORM_IT=1 pnpm vitest run --project integration \
 *     packages/platform/tests/integration/migrate/writers.test.ts \
 *     -t "MOVE-WRITERS-GUARD"
 */

import type { ChildProcess } from 'node:child_process';
import { execFile, spawn } from 'node:child_process';
import { closeSync, mkdtempSync, openSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import postgres from 'postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildFixtureWorld, type FixtureWorld } from './harness/fixture-world.ts';

const execFileAsync = promisify(execFile);

const PLATFORM_IT = process.env.PLATFORM_IT === '1';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(HERE, '../../../../..');
/** The operator's own CLI, run exactly as the operator runs it: `bin/holo`. */
const HOLO = join(REPO_ROOT, 'bin', 'holo');

/** The old system's scheduler entrypoint, run by its own container in production. */
const SCHEDULER_ENTRYPOINT = 'packages/platform/src/queue/scheduler-worker.ts';

/** The old system's host alias, the source `holo migrate writers` defaults to. */
const OLD_SYSTEM_ALIAS = 'holocron';

/** The container the sprint's record names as the writer (never written into the runner). */
const SCHEDULER_CONTAINER = 'holocron-production-scheduler-1';

/** The janitor jobs that fire every two minutes (jobs-registry.ts). */
const JANITOR_JOB_NAMES = [
  'voice-session-timeout',
  'toolcall-timeout',
  'audio-transcript-job-processor',
];

/** A seed child process (200 documents plus their embeddings) may take minutes. */
const FIXTURE_TIMEOUT_MS = 900_000;
/** The guard's two runs, the wait for the first fire and the stop: generous, not idle. */
const GUARD_TIMEOUT_MS = 900_000;
/** One 30-second watch on the old system plus the `docker inspect` beside it. */
const OLD_SYSTEM_TIMEOUT_MS = 300_000;
/** How long the scheduler may take to write its first `job_runs` row. */
const FIRST_FIRE_WAIT_MS = 300_000;
/** How long the stopped process group's sessions may linger in `pg_stat_activity`. */
const SESSION_DRAIN_WAIT_MS = 120_000;
/** The window both guard runs watch. */
const WATCH_SECONDS = 10;
/**
 * How often the quiet watch is kept company by this lane's own probe session.
 *
 * The contract's control is that a session connected to the database is not a
 * writer. `pg_stat_activity` only reports a backend whose `state_change` is
 * inside the window, so one beat every two seconds keeps the probe's own
 * backend inside a ten-second window for its whole length.
 */
const QUIET_BEAT_MS = 2_000;
/** Beats that must land inside the window for the control to have been in place. */
const MIN_QUIET_BEATS = 3;

let runDir = '';
let fixture: FixtureWorld | null = null;
let probe: postgres.Sql | null = null;
let scheduler: ChildProcess | null = null;
let schedulerLog = '';

/** Run `bin/holo …` exactly as the operator does, capturing both streams. */
async function holo(
  args: readonly string[],
  timeoutMs = 180_000
): Promise<{ code: number; stdout: string; stderr: string }> {
  try {
    const result = await execFileAsync(HOLO, [...args], {
      cwd: REPO_ROOT,
      timeout: timeoutMs,
      maxBuffer: 16 * 1024 * 1024,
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

/** The fixture world, built once for the lane. */
function world(): FixtureWorld {
  if (fixture === null) throw new Error('MOVE-003: the fixture world was not built');
  return fixture;
}

/** The lane's own read-only probe of the private fixture cluster. */
function sql(): postgres.Sql {
  if (probe === null) throw new Error('MOVE-003: the fixture probe was not opened');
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
 * IS what the operator read: the runner's own lines, the scheduler's own lines.
 * Writing to the stream keeps them in the captured log either way.
 */
function say(line: string): void {
  process.stdout.write(`${line}\n`);
}

/** `select count(*) from job_runs` on the fixture world. */
async function jobRunCount(): Promise<number> {
  const rows = await sql()`select count(*)::bigint as n from job_runs`;
  return Number(rows[0]?.n ?? 0);
}

/**
 * Sessions other than this probe's own on the fixture database.
 *
 * The scheduler keeps a pool open, so a stopped process group is confirmed here
 * before the quiet run — an idle session is not a writer, which is why the
 * verdict itself is changed rows, never this number.
 */
async function otherSessions(): Promise<number> {
  const rows = await sql()`
    select count(*)::int as n
      from pg_stat_activity
     where datname = current_database()
       and backend_type = 'client backend'
       and pid <> pg_backend_pid()
  `;
  return Number(rows[0]?.n ?? 0);
}

/**
 * Keep one live, non-writing client session inside the quiet window.
 *
 * The verdict AC-1 defends is changed rows, never sessions. A lane that drains
 * `pg_stat_activity` to zero before the quiet run cannot make that distinction
 * fail: a verdict that counted sessions answers "quiet" for exactly the same
 * reason the honest one does, and the contract's control — a session connected
 * to the database must not read as a writer — never occurs.
 *
 * So this loop keeps the lane's own probe connection beating `select 1` across
 * the quiet watch. The read touches no user table, so `pg_stat_user_tables`
 * stands still while `pg_stat_activity` holds a real client backend for the
 * whole window: a verdict that counted sessions says "being written" instead,
 * and the lane goes red.
 *
 * It returns how many beats landed, so the lane asserts the control was really
 * in place instead of assuming a timer fired.
 */
async function quietBeats(): Promise<{ stop: () => Promise<number> }> {
  let beats = 0;
  let stopped = false;
  let failure: unknown = null;
  const loop = (async () => {
    try {
      while (!stopped) {
        await sql()`select 1 as beat`;
        beats += 1;
        await sleep(QUIET_BEAT_MS);
      }
    } catch (error) {
      failure = error;
    }
  })();
  return {
    stop: async () => {
      stopped = true;
      await loop;
      if (failure !== null) throw failure;
      return beats;
    },
  };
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
 * process group, exactly as the task names it: cadence 1 s, poll 200 ms, and no
 * `HOLO_SCHEDULER_FULCRUM` (that tick resolves its own nonprod database).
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
    if (child.pid === undefined) throw new Error('MOVE-003: the scheduler did not start');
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
    // Already gone: the assertion below is the confirmation, not this call.
  }
  scheduler = null;
}

beforeAll(async () => {
  if (!PLATFORM_IT) {
    throw new Error(
      'MOVE-003 MOVE-WRITERS-GUARD refuses to run without PLATFORM_IT=1 (never in CI, never skipped)'
    );
  }
  runDir = mkdtempSync(join(tmpdir(), 'move-003-'));
  schedulerLog = join(runDir, 'scheduler.log');
  fixture = await buildFixtureWorld(runDir, { runId: `m003_${process.pid.toString(36)}` });
  probe = postgres(fixture.databaseUrl, { max: 1, prepare: false, onnotice: () => {} });
}, FIXTURE_TIMEOUT_MS);

afterAll(async () => {
  stopScheduler();
  await probe?.end({ timeout: 5 }).catch(() => undefined);
  await fixture?.stop();
  if (runDir.length > 0) rmSync(runDir, { recursive: true, force: true });
}, FIXTURE_TIMEOUT_MS);

describe('MOVE-WRITERS-GUARD', () => {
  it(
    'AC-1 TC-1 TC-2 TC-4: the old system’s real scheduler writes, the check says so and names what it wrote; it says quiet only once that process group is stopped',
    async () => {
      expect(await jobRunCount(), 'the fixture world starts with empty queue bookkeeping').toBe(0);

      scheduler = startScheduler();

      // Wait for the real first fire: interval jobs seed their clock on first
      // observation, so the earliest 2-minute janitor fires after ~2 minutes.
      const deadline = Date.now() + FIRST_FIRE_WAIT_MS;
      let count = 0;
      while (Date.now() < deadline) {
        count = await jobRunCount();
        if (count > 0) break;
        await sleep(2_000);
      }
      say(`scheduler wrote job_runs=${count}\n${schedulerTail()}`);
      expect(count, 'the real scheduler wrote a job_runs row').toBeGreaterThan(0);

      const writing = await holo(
        ['migrate', 'writers', '--source', world().databaseUrl, '--watch', String(WATCH_SECONDS)],
        GUARD_TIMEOUT_MS
      );
      say(
        `holo migrate writers (scheduler running) → exit=${writing.code}\nstdout:\n${writing.stdout}\nstderr:\n${writing.stderr}`
      );
      expect(writing.code, 'a writer is the group exit code 3').toBe(3);
      expect(writing.stdout, 'the first line names the verdict').toContain(
        "the old system's database is being written"
      );
      expect(writing.stdout, 'a writer never reads as quiet').not.toContain('no one is writing');
      expect(writing.stdout, 'the rows changed include the queue ledger').toContain('job_runs');
      expect(
        writing.stdout,
        'TC-4: at least one job_runs.job_name the scheduler wrote is named'
      ).toMatch(/jobs seen: \S[\w-]* \d+ rows/);
      expect(writing.stdout, 'the window it watched is named').toContain(
        `(in ${WATCH_SECONDS} seconds)`
      );

      // Stop the writer this lane started, then wait for its sessions to drain.
      stopScheduler();
      const drainDeadline = Date.now() + SESSION_DRAIN_WAIT_MS;
      let sessions = await otherSessions();
      while (sessions !== 0 && Date.now() < drainDeadline) {
        await sleep(1_000);
        sessions = await otherSessions();
      }
      say(`pg_stat_activity sessions from the stopped scheduler=${sessions}`);
      expect(sessions, 'pg_stat_activity holds no session of the stopped process group').toBe(0);

      // Keep one non-writing session connected across the quiet watch. The
      // contract's control is that a session being present is not a writer, and
      // a window with no session at all cannot exercise it.
      const beat = await quietBeats();
      const quiet = await holo(
        ['migrate', 'writers', '--source', world().databaseUrl, '--watch', String(WATCH_SECONDS)],
        GUARD_TIMEOUT_MS
      );
      const beats = await beat.stop();
      say(
        `non-writing client session kept inside the quiet window: ${beats} × \`select 1\` from the probe connection`
      );
      expect(
        beats,
        'a live, non-writing client session was inside the quiet window (the control the verdict must survive)'
      ).toBeGreaterThanOrEqual(MIN_QUIET_BEATS);
      say(
        `holo migrate writers (scheduler stopped) → exit=${quiet.code}\nstdout:\n${quiet.stdout}\nstderr:\n${quiet.stderr}`
      );
      expect(quiet.code, 'no writer is the group exit code 0').toBe(0);
      expect(quiet.stdout, 'the quiet line names the window it watched').toContain(
        `no one is writing the old system's database (watched ${WATCH_SECONDS} seconds)`
      );
      expect(quiet.stdout, 'a quiet database never reads as written').not.toContain(
        'is being written'
      );
    },
    GUARD_TIMEOUT_MS
  );
});

describe('MOVE-WRITERS-OLD-SYSTEM', () => {
  it(
    'AC-2 TC-3 TC-5: against the old system the check names the scheduler container, its command and the jobs it wrote',
    async () => {
      const result = await holo(['migrate', 'writers'], OLD_SYSTEM_TIMEOUT_MS);
      say(
        `holo migrate writers → exit=${result.code}\nstdout:\n${result.stdout}\nstderr:\n${result.stderr}`
      );
      expect(result.stdout).not.toContain('unknown command: migrate');
      expect(result.code, 'the old system is being written: the group exit code 3').toBe(3);
      expect(result.stdout, 'TC-3: the writing container is named').toContain(SCHEDULER_CONTAINER);
      expect(result.stdout, 'TC-5: its command is named').toContain('scheduler-worker.ts');
      expect(result.stdout, 'at least one janitor job it wrote in the window is named').toMatch(
        new RegExp(JANITOR_JOB_NAMES.join('|'))
      );
      expect(result.stdout, 'the old system never reads as quiet').not.toContain(
        'no one is writing'
      );
      expect(result.stdout, 'the first line names the verdict').toContain(
        "the old system's database is being written"
      );
    },
    OLD_SYSTEM_TIMEOUT_MS
  );

  it(
    'AC-2: the host’s container map is built from the containers Docker reports running and holds no address for one that is not',
    async () => {
      const { containersOnHost } = await import('../../../src/migrate/writers.ts');
      const containers = await containersOnHost(OLD_SYSTEM_ALIAS);
      const addresses = containers.flatMap((container) =>
        container.addresses.map((address) => ({ name: container.name, address }))
      );
      say(`containers on ${OLD_SYSTEM_ALIAS}: ${JSON.stringify(addresses)}`);

      // Docker's own verdict on the same host, read beside the map so neither
      // side is assumed: this test must hold whether the operator has the
      // scheduler running (gate steps 3 and 4) or stopped (gate step 5).
      const host = await hostContainerStates();
      say(`docker ps -a on ${OLD_SYSTEM_ALIAS}: ${JSON.stringify(host)}`);

      const names = containers.map((container) => container.name);
      expect(
        addresses.length,
        'the running containers answer with their addresses'
      ).toBeGreaterThan(0);
      expect(names, 'the database container is one of them').toContain(
        'holocron-production-postgres-1'
      );

      // The map answers from `docker ps`, never from a name written in the code:
      // it holds every container Docker reports up, and nothing else.
      expect(
        [...names].sort(),
        'the map holds exactly the containers Docker reports running'
      ).toEqual([...host.visible].sort());

      // Every container in the map holds an address, which is the only key a
      // writer can be named by.
      for (const container of containers) {
        expect(
          container.addresses.length,
          `${container.name} holds an address the map can key a writer on`
        ).toBeGreaterThan(0);
      }

      // A container Docker reports exited, created or dead holds no address, so
      // it can never be named as a writer — whatever the operator's gate has it do.
      for (const name of host.addressless) {
        expect(names, `${name} is not running, so it can never be named as a writer`).not.toContain(
          name
        );
      }

      // Every client address the old system really reports maps to a container:
      // this is the exact step AC-2's naming depends on.
      const sessions = await oldSystemAddresses();
      say(`old system client addresses: ${JSON.stringify(sessions)}`);
      for (const address of sessions) {
        expect(
          addresses.some((entry) => entry.address === address),
          `${address} maps to a container on the host`
        ).toBe(true);
      }
    },
    OLD_SYSTEM_TIMEOUT_MS
  );
});

/**
 * Docker's own view of the old system's host: which containers are up, and which
 * hold no address at all.
 *
 * Read-only (`docker ps -a`) on the same SSH alias the runner uses. The states
 * are Docker's, so this test never encodes today's container lineup.
 */
async function hostContainerStates(): Promise<{ visible: string[]; addressless: string[] }> {
  const remote =
    'export PATH=/usr/local/bin:$PATH; ' + "docker ps -a --format '{{.Names}}|{{.State}}'";
  const result = await execFileAsync(
    'ssh',
    ['-o', 'BatchMode=yes', '-o', 'ConnectTimeout=15', OLD_SYSTEM_ALIAS, remote],
    { timeout: OLD_SYSTEM_TIMEOUT_MS }
  );
  const visible: string[] = [];
  const addressless: string[] = [];
  for (const line of result.stdout.split('\n')) {
    const [rawName, rawState] = line.trim().split('|');
    const name = (rawName ?? '').trim();
    const state = (rawState ?? '').trim();
    if (name.length === 0) continue;
    // `docker ps` lists running and paused containers; only these three states
    // start a container with no network address at all.
    if (state === 'running' || state === 'paused') visible.push(name);
    else if (state === 'exited' || state === 'created' || state === 'dead') addressless.push(name);
  }
  return { visible, addressless };
}

/** The distinct client addresses the old system reports, for the map above. */
async function oldSystemAddresses(): Promise<string[]> {
  // The container map is read from the old system's host; the addresses it is
  // compared with come from the same host's own `pg_stat_activity`, read through
  // the reader under test's ssh form.
  const { openSource } = await import('../../../src/migrate/source.ts');
  const source = await openSource(`ssh://${OLD_SYSTEM_ALIAS}`);
  try {
    const rows = await source.query<{ client_addr: string | null }>(
      `select distinct host(client_addr) as client_addr
         from pg_stat_activity
        where client_addr is not null
          and backend_type = 'client backend'
          and datname = current_database()`
    );
    return rows.map((row) => String(row.client_addr)).filter((value) => value.length > 0);
  } finally {
    await source.close();
  }
}
