/**
 * HIVE-006 / UC-HIVE-01 — a research run finishes on the hive's host with the
 * archive unreachable and waits there, committed, for delivery; and the hive
 * accepts no connection while it does.
 *
 * Two locked flows, both against the REAL hive on the host named by
 * `HOLO_HIVE_HOST`, inside its own private world from HIVE-004, driven through the
 * real operator CLI `bin/holo` as a subprocess and read back through the real
 * `psql`, `systemctl`, `lsof` and `ss` on that host:
 *
 * - `FLOW-HIVE01-offline-run` (AC-1, gate steps 7, 8, 9, 18, 20, 21): one topic
 *   runs with the dead archive address, the started line comes first, the report
 *   and its outbox entry commit locally, and the same waiting `deliveryId` survives
 *   a `kill -9` and the unit's own restart.
 * - `FLOW-HIVE01-outbound-only` (AC-2, gate steps 7, 10, 12, 19): `--enqueue`
 *   answers before the run finishes, `--wait` follows it to the end, and the hive
 *   process owns no listening socket at every sample while every socket it does
 *   own is one it opened.
 *
 * These two need HIVE-005 (role routing), HIVE-007 (`holo hive` and its
 * transport), HIVE-008 (`holo hive start` and the unit) and DLV-001 (the first
 * delivery attempt) at run time. Until those have landed this file is the
 * executable proof they join; the task that wrote it reported both flows DEFERRED
 * to IO-FLOW-HIVE01-offline-run and IO-FLOW-HIVE01-outbound-only rather than stand
 * in for a verb.
 *
 * No mock, no stub, no skip. The suite fails closed when `PLATFORM_IT` is not `1`
 * or when `HOLO_HIVE_HOST` is unset, naming the setting.
 *
 * Each case also writes its flow's declared artifact
 * (`.tmp/sprint-03-fulcrum-runs-on-its-own/e2e-evidence/<flow>.json`), because
 * `run_flow.py` reports `artifact_fresh` from a before/after fingerprint of exactly
 * that path: a case that only printed would be green and still unprovable.
 *
 *   PLATFORM_IT=1 HOLO_HIVE_HOST=<machine> \
 *     pnpm vitest run --project integration \
 *     packages/platform/tests/integration/hive/offline-run.test.ts \
 *     -t "FLOW-HIVE01-offline-run"
 *
 * Every case prints `FLOW-HIVE01 observation` lines through `process.stdout.write`,
 * so the timing, the counts and the socket samples are in the run's own output.
 */
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { holoHive } from './harness/holo-hive';
import { hostFileRead, openPrivateHive, type PrivateHive } from './harness/private-hive';

const HERE = dirname(fileURLToPath(import.meta.url));
/** tests/integration/hive → the repository root. */
const REPO_ROOT = resolve(HERE, '../../../../..');
/** The operator CLI an operator runs, as a process. */
const HOLO_BIN = join(REPO_ROOT, 'bin/holo');

const PLATFORM_IT = process.env.PLATFORM_IT === '1';
const HOST = (process.env.HOLO_HIVE_HOST ?? '').trim();

/** The two topics the locked flows name. */
const OFFLINE_TOPIC = 'What limits does SQLite FTS5 place on bm25 ranking?';
const OUTBOUND_TOPIC = 'How does pgvector HNSW trade recall for speed?';

/** The two locked flows this file plays back, as `human-flows.json` names them. */
const FLOW_OFFLINE = 'FLOW-HIVE01-offline-run';
const FLOW_OUTBOUND = 'FLOW-HIVE01-outbound-only';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** Gate step 8's reason: no archive answered the delivery. */
const UNREACHABLE = 'ARCHIVE_UNREACHABLE';

/** One flow case waits for a real research run on the pool; give it the same room. */
const CASE_TIMEOUT_MS = 2_400_000;
/** A plain `holo hive run` gives itself 25 minutes; the process gets a little more. */
const RUN_TIMEOUT_MS = 28 * 60_000;
/** Sampling continues until the first delivery attempt, and never forever. */
const SAMPLE_DEADLINE_MS = 20 * 60_000;
const MINIMUM_SAMPLES = 30;
const PID_DEADLINE_MS = 60_000;
/**
 * How long the hive gets to make a delivery attempt.
 *
 * The first attempt is the hive's own 5-second tick, and the wait after a failed one
 * is the hive's own schedule — 30 s after the first (`deliver.ts`). So gate step 8's
 * `reason` and gate step 18's `attempts` are bounded facts about that clock, not
 * things that are true the instant a run commits or a new pid appears.
 */
const ATTEMPT_DEADLINE_MS = 120_000;

const worlds: PrivateHive[] = [];

function observe(name: string, observation: Record<string, unknown>): void {
  process.stdout.write(
    `FLOW-HIVE01 observation ${JSON.stringify({ case: name, ...observation })}\n`
  );
}

/**
 * A flow's declared artifact, exactly as `human-flows.json` names it.
 *
 * `run_flow.py` fingerprints this path before and after a playback and reports
 * `artifact_fresh` from the difference, so a playback that only prints to stdout
 * leaves the flow unprovable however green the case is. Each case writes its own
 * observation receipt here and reads it back.
 */
function flowArtifact(flow: string): string {
  return resolve(REPO_ROOT, '.tmp/sprint-03-fulcrum-runs-on-its-own/e2e-evidence', `${flow}.json`);
}

/**
 * Writes a flow's observation receipt to the path `run_flow.py` fingerprints.
 *
 * The bytes are the object the case proved, stamped with the flow's id and the
 * write's own time, so the artifact cannot exist without carrying this run and a
 * replay changes its fingerprint (`run_flow`'s `artifact_fresh`).
 */
function writeFlowArtifact(flow: string, observation: Record<string, unknown>): void {
  const path = flowArtifact(flow);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(
    path,
    `${JSON.stringify({ flow, at: new Date().toISOString(), ...observation }, null, 2)}\n`,
    'utf8'
  );
}

/** The artifact as it is on disk, or a named failure when the case never wrote it. */
function readFlowArtifact(flow: string): Record<string, unknown> {
  const path = flowArtifact(flow);
  expect(existsSync(path), `the flow's declared artifact was not written: ${path}`).toBe(true);
  return JSON.parse(readFileSync(path, 'utf8')) as Record<string, unknown>;
}

/** Blocks this thread without a timer, the way the harness does. */
function sleepSync(ms: number): void {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

/** One `@@name` section of a host script's output. */
function section(raw: string, name: string): string[] {
  const lines = raw.split('\n');
  const start = lines.findIndex((line) => line.trim() === `@@${name}`);
  if (start === -1) return [];
  const collected: string[] = [];
  for (const line of lines.slice(start + 1)) {
    if (line.startsWith('@@')) break;
    const trimmed = line.trim();
    if (trimmed !== '') collected.push(trimmed);
  }
  return collected;
}

/** The world's `hive.env`, as the product wrote it. */
function hiveEnv(world: PrivateHive): Map<string, string> {
  const read = hostFileRead(`${world.home}/hive.env`);
  expect(read.status, `reading ${world.home}/hive.env: ${read.stderr}`).toBe(0);
  const entries = new Map<string, string>();
  for (const line of read.stdout.split('\n')) {
    const at = line.indexOf('=');
    if (at > 0) entries.set(line.slice(0, at).trim(), line.slice(at + 1).trim());
  }
  return entries;
}

/** `host:port` of a URL, for the socket ends the hive is allowed to hold. */
function hostPort(url: string): string {
  const parsed = new URL(url);
  const port = parsed.port === '' ? (parsed.protocol === 'https:' ? '443' : '80') : parsed.port;
  return `${parsed.hostname}:${port}`;
}

/**
 * The host's own router, read from the host's fleet document: the hive dials the
 * loopback port that document names, and nothing here knows the number.
 */
function routerEnd(): string {
  const read = hostFileRead('~/.fleet/config.json');
  expect(read.status, `reading the host's fleet document: ${read.stderr}`).toBe(0);
  const document = JSON.parse(read.stdout) as {
    node_id?: string;
    fleet?: { nodes?: Record<string, { router?: { port?: number } }> };
  };
  const nodeId = document.node_id ?? '';
  const port = document.fleet?.nodes?.[nodeId]?.router?.port;
  expect(typeof port, 'the host fleet document names no router port for its own node').toBe(
    'number'
  );
  return `127.0.0.1:${String(port)}`;
}

/** The unit's `MainPID`, or `0` when it owns no process. */
function hivePid(world: PrivateHive): string {
  const read = world.hostExec(`systemctl --user show -p MainPID --value '${world.unit}'`, {
    timeoutS: 60,
  });
  expect(read.status, `reading ${world.unit}'s MainPID: ${read.stderr}`).toBe(0);
  return read.stdout.trim();
}

/** The host's listening TCP ports, port for port. */
function listenerPorts(world: PrivateHive): string[] {
  const read = world.hostExec('ss -ltnH', { timeoutS: 60 });
  expect(read.status, `reading the host's listeners: ${read.stderr}`).toBe(0);
  return read.stdout
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line !== '')
    .map((line) => line.split(/\s+/)[3] ?? '')
    .filter((port) => port !== '')
    .sort();
}

interface SocketSample {
  readonly atMs: number;
  readonly listenCount: number;
  /** Every remote end the pid holds, as `host:port`. */
  readonly established: string[];
}

/** One reading of the hive process's own TCP sockets. */
function sampleSockets(world: PrivateHive, pid: string, startedAt: number): SocketSample {
  const read = world.hostExec(
    [
      "echo '@@listen'",
      `lsof -nP -a -p '${pid}' -iTCP -sTCP:LISTEN 2>/dev/null | wc -l | tr -d ' '`,
      "echo '@@tcp'",
      `lsof -nP -a -p '${pid}' -iTCP 2>/dev/null`,
    ].join('\n'),
    { timeoutS: 60 }
  );
  expect(read.status, `reading pid ${pid}'s sockets: ${read.stderr}`).toBe(0);

  const listenCount = Number(section(read.stdout, 'listen')[0] ?? '0');
  const established: string[] = [];
  for (const line of section(read.stdout, 'tcp')) {
    for (const field of line.split(/\s+/)) {
      const arrow = field.indexOf('->');
      if (arrow === -1) continue;
      const remote = field.slice(arrow + 2);
      if (remote !== '') established.push(remote);
    }
  }
  return { atMs: Date.now() - startedAt, listenCount, established };
}

interface HiveOutcome {
  readonly status: number;
  readonly stdout: string;
  readonly stderr: string;
  /** When the started line first appeared on stderr, in ms since the spawn. */
  readonly startedLineAtMs: number | null;
  readonly startedLine: string | null;
  readonly exitAtMs: number;
}

/** Runs `bin/holo hive …args` as a process, timing the started line as it arrives. */
function spawnHive(
  world: PrivateHive,
  args: readonly string[],
  timeoutMs: number
): Promise<HiveOutcome> {
  const startedAt = Date.now();
  const child = spawn(HOLO_BIN, ['hive', ...args], {
    cwd: tmpdir(),
    env: { ...process.env, HOLO_HIVE_HOST: HOST, HOLO_HIVE_HOME: world.home },
  });

  let stdout = '';
  let stderr = '';
  let startedLineAtMs: number | null = null;
  let startedLine: string | null = null;

  child.stdout?.on('data', (chunk: Buffer | string) => {
    stdout += chunk.toString();
  });
  child.stderr?.on('data', (chunk: Buffer | string) => {
    stderr += chunk.toString();
    if (startedLine !== null) return;
    const match = /holo hive: run ([0-9a-fA-F-]{36}) started on \S+;/.exec(stderr);
    if (match !== null) {
      startedLineAtMs = Date.now() - startedAt;
      startedLine = match[0];
    }
  });

  const outcome = new Promise<HiveOutcome>((resolveOutcome, rejectOutcome) => {
    const timer = setTimeout(() => {
      child.kill('SIGKILL');
      rejectOutcome(
        new Error(
          `holo hive ${args.join(' ')} did not finish within ${timeoutMs} ms\nstdout:\n${stdout}\nstderr:\n${stderr}`
        )
      );
    }, timeoutMs);
    child.once('error', (error) => {
      clearTimeout(timer);
      rejectOutcome(error);
    });
    child.once('close', (code) => {
      clearTimeout(timer);
      resolveOutcome({
        status: code ?? -1,
        stdout,
        stderr,
        startedLineAtMs,
        startedLine,
        exitAtMs: Date.now() - startedAt,
      });
    });
  });

  return outcome;
}

interface Delivery {
  readonly deliveryId?: string;
  readonly status?: string;
  readonly reason?: string | null;
  readonly attempts?: number;
}

interface Deliveries {
  readonly host?: string;
  readonly waiting?: number;
  readonly deliveries?: readonly Delivery[];
}

/** Gate step 8's reader: `holo hive deliveries --json`, parsed. */
function readDeliveries(world: PrivateHive): Deliveries {
  const call = holoHive(['deliveries', '--json'], { home: world.home, timeoutMs: 120_000 });
  expect(call.status, `holo hive deliveries --json said: ${call.stdout}${call.stderr}`).toBe(0);
  return JSON.parse(call.stdout) as Deliveries;
}

/** The one waiting delivery, as the operator's reader reports it. */
function waitingDelivery(world: PrivateHive): Delivery {
  const read = readDeliveries(world);
  const mine = (read.deliveries ?? []).find((delivery) => delivery.status === 'waiting');
  expect(mine, `no waiting delivery in ${JSON.stringify(read)}`).toBeDefined();
  expect(read.host).toBe(HOST);
  expect(read.waiting).toBe(1);
  return mine ?? {};
}

describe('HIVE-006 / UC-HIVE-01 — one hive, one offline research run, no listener', () => {
  beforeAll(() => {
    if (!PLATFORM_IT) {
      throw new Error(
        'PLATFORM_IT=1 is required: these flows run a real research run on the real hive host against a private survivor database with the archive dead, and never skip.'
      );
    }
    if (HOST === '') {
      throw new Error(
        'HOLO_HIVE_HOST is not set: name the hive host (its Herdr machine name, or `local`) so the flows can reach it.'
      );
    }
  });

  afterAll(() => {
    for (const world of worlds) {
      try {
        world.close();
      } catch (error) {
        process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
      }
    }
  }, 900_000);

  it(
    'FLOW-HIVE01-offline-run — one research run finishes with the archive dead, commits locally, and its delivery waits across a crash',
    async () => {
      const world = openPrivateHive();
      worlds.push(world);

      // The world is the fixture: three ingested sources, the dead archive, no runs.
      const sources = world.hostPsql('select count(*) from sources');
      expect(sources.status, sources.stderr).toBe(0);
      expect(sources.stdout.trim()).toBe('3');
      const runsBefore = world.hostPsql('select count(*) from hive_runs');
      expect(runsBefore.stdout.trim()).toBe('0');

      const started = holoHive(['start'], { home: world.home, timeoutMs: 300_000 });
      expect(started.status, `holo hive start said: ${started.stdout}${started.stderr}`).toBe(0);
      // The started line this world's own release prints, asserted where the gate
      // reads it: a hive that answered 0 without saying it had started is not a hive
      // this case may run anything against.
      expect(started.stdout.trimEnd()).toMatch(
        new RegExp(`^started hive on ${HOST} \\(pid [1-9][0-9]*, version ${world.runId}-a\\)$`)
      );
      const pidBefore = hivePid(world);
      expect(pidBefore).toMatch(/^[1-9][0-9]*$/);

      // ── gate step 7: the started line first, then the finished run ──
      const run = await spawnHive(world, ['run', OFFLINE_TOPIC], RUN_TIMEOUT_MS);

      expect(run.startedLine, `no started line on stderr: ${run.stderr}`).not.toBeNull();
      expect(
        run.startedLineAtMs,
        `the started line arrived at ${String(run.startedLineAtMs)} ms`
      ).not.toBeNull();
      expect(run.startedLineAtMs ?? -1).toBeLessThan(60_000);
      expect(run.startedLineAtMs ?? Number.MAX_SAFE_INTEGER).toBeLessThan(run.exitAtMs);
      expect(run.status, `holo hive run said: ${run.stdout}${run.stderr}`).toBe(0);

      const finished = JSON.parse(run.stdout) as {
        host?: string;
        localRunId?: string;
        status?: string;
        deliveryId?: string;
      };
      expect(finished.host).toBe(HOST);
      expect(finished.status).toBe('finished');
      expect(finished.localRunId ?? '').toMatch(UUID_PATTERN);
      expect(finished.deliveryId ?? '').toMatch(UUID_PATTERN);
      const localRunId = finished.localRunId ?? '';
      const deliveryId = finished.deliveryId ?? '';

      // ── gate step 8: deliveries reads one waiting delivery, and why ──
      // The reason is written by the hive's first delivery attempt, which its own
      // 5-second tick makes after the commit, so it is polled for here.
      const reasonDeadline = Date.now() + ATTEMPT_DEADLINE_MS;
      let first = waitingDelivery(world);
      while (first.reason !== UNREACHABLE && Date.now() < reasonDeadline) {
        sleepSync(2_000);
        first = waitingDelivery(world);
      }
      expect(first.reason).toBe(UNREACHABLE);
      expect(first.deliveryId ?? '').toMatch(UUID_PATTERN);
      expect(first.deliveryId).toBe(deliveryId);

      // ── gate step 9: the outbox, exactly as it stands ──
      // The gate's own four columns: how many entries the outbox holds, the one
      // status, the one reason, and how many of them name an archive document. That
      // last number is 0 because no door has answered — it is not `attempts`, which
      // the hive's own 5-second tick increments on its own schedule and which gate
      // step 18 reads as growth after the restart.
      const outbox = world.hostPsql(
        "select count(*)::text || '|' || min(status) || '|' || min(reason) || '|' || count(archive_document_id)::text from hive_delivery_outbox"
      );
      expect(outbox.status, outbox.stderr).toBe(0);
      expect(outbox.stdout.trim()).toBe(`1|waiting|${UNREACHABLE}|0`);

      // The report's bytes are the bytes its own digest names.
      const artifact = world.hostPsql(
        [
          "select count(*)::text from hive_artifacts where kind = 'report'",
          'and octet_length(bytes) > 0',
          "and sha256 = encode(sha256(bytes), 'hex')",
        ].join(' ')
      );
      expect(artifact.status, artifact.stderr).toBe(0);
      expect(artifact.stdout.trim()).toBe('1');

      // ── gate steps 20 and 21: kill -9, then the unit brings a new pid back ──
      const killed = world.hostExec(`kill -9 '${pidBefore}' && echo killed`, { timeoutS: 60 });
      expect(killed.status, `kill -9 ${pidBefore}: ${killed.stderr}`).toBe(0);

      const pidDeadline = Date.now() + PID_DEADLINE_MS;
      let pidAfter = '';
      while (Date.now() < pidDeadline) {
        const pid = hivePid(world);
        if (pid !== '' && pid !== '0' && pid !== pidBefore) {
          pidAfter = pid;
          break;
        }
        sleepSync(2_000);
      }
      expect(pidAfter, `no new pid within ${PID_DEADLINE_MS} ms of killing ${pidBefore}`).not.toBe(
        ''
      );
      expect(pidAfter).not.toBe(pidBefore);

      // ── gate step 18: the same delivery waits, with its attempts behind it ──
      // The restarted hive re-attempts on its own schedule: the wait after the first
      // failed attempt is 30 s, so the second attempt is polled for, not assumed.
      const attemptsDeadline = Date.now() + ATTEMPT_DEADLINE_MS;
      let after = waitingDelivery(world);
      while ((after.attempts ?? 0) < 2 && Date.now() < attemptsDeadline) {
        sleepSync(2_000);
        after = waitingDelivery(world);
      }
      expect(after.deliveryId).toBe(deliveryId);
      expect(after.attempts ?? 0).toBeGreaterThanOrEqual(2);
      const outboxAfter = world.hostPsql('select count(*)::text from hive_delivery_outbox');
      expect(outboxAfter.stdout.trim()).toBe('1');

      const flowObservation = {
        host: HOST,
        world: world.runId,
        localRunId,
        deliveryId,
        startedLine: run.startedLine,
        startedLineAtMs: run.startedLineAtMs,
        runExitAtMs: run.exitAtMs,
        runExit: run.status,
        deliveryReason: first.reason,
        outbox: outbox.stdout.trim(),
        artifactDigestMatches: artifact.stdout.trim(),
        pidBefore,
        pidAfter,
        attemptsAfterRestart: after.attempts ?? 0,
        outboxRowsAfterRestart: outboxAfter.stdout.trim(),
      };
      observe(FLOW_OFFLINE, flowObservation);

      // ── the flow's declared artifact: what run_flow.py fingerprints ──
      //
      // Written from the same facts the case proved, then read back and checked, so
      // the artifact cannot be a file that exists without carrying this run.
      writeFlowArtifact(FLOW_OFFLINE, flowObservation);

      const written = readFlowArtifact(FLOW_OFFLINE);
      expect(written['flow'], `the declared artifact at ${flowArtifact(FLOW_OFFLINE)}`).toBe(
        FLOW_OFFLINE
      );
      expect(written['world'], 'the artifact names another world').toBe(world.runId);
      expect(written['deliveryId'], 'the artifact carries another delivery').toBe(deliveryId);
      expect(written['startedLine'], 'the artifact carries another start').toBe(run.startedLine);
      expect(written['outbox'], 'the artifact carries another outbox').toBe(
        `1|waiting|${UNREACHABLE}|0`
      );
      expect(written['pidAfter'], 'the artifact carries no new pid').not.toBe(pidBefore);
      expect(
        written['attemptsAfterRestart'],
        'the artifact carries fewer attempts than the gate reads'
      ).toBeGreaterThanOrEqual(2);
    },
    CASE_TIMEOUT_MS
  );

  it(
    'FLOW-HIVE01-outbound-only — the hive accepts no connection while it runs, and only dials out',
    async () => {
      const world = openPrivateHive();
      worlds.push(world);

      const env = hiveEnv(world);
      const databaseUrl = env.get('DATABASE_URL') ?? '';
      const archiveUrl = env.get('FULCRUM_ARCHIVE_URL') ?? '';
      expect(databaseUrl, `${world.home}/hive.env names no DATABASE_URL`).not.toBe('');
      expect(archiveUrl, `${world.home}/hive.env names no FULCRUM_ARCHIVE_URL`).not.toBe('');
      const allowedEnds = new Set([routerEnd(), hostPort(databaseUrl), hostPort(archiveUrl)]);
      const router = routerEnd();

      const started = holoHive(['start'], { home: world.home, timeoutMs: 300_000 });
      expect(started.status, `holo hive start said: ${started.stdout}${started.stderr}`).toBe(0);
      // The same started line as the offline case: this world's own release, asserted
      // before a socket is sampled, so the samples belong to a hive that is running.
      expect(started.stdout.trimEnd()).toMatch(
        new RegExp(`^started hive on ${HOST} \\(pid [1-9][0-9]*, version ${world.runId}-a\\)$`)
      );

      const listenersBefore = listenerPorts(world);
      const pid = hivePid(world);
      expect(pid).toMatch(/^[1-9][0-9]*$/);

      // ── the enqueue answers at once, while the run has not finished ──
      const enqueuedAt = Date.now();
      const enqueued = holoHive(['run', '--enqueue', OUTBOUND_TOPIC], {
        home: world.home,
        timeoutMs: 90_000,
      });
      const enqueueMs = Date.now() - enqueuedAt;
      expect(enqueued.status, `--enqueue said: ${enqueued.stdout}${enqueued.stderr}`).toBe(0);
      const queued = JSON.parse(enqueued.stdout) as { localRunId?: string; status?: string };
      expect(queued.status).toBe('queued');
      expect(queued.localRunId ?? '').toMatch(UUID_PATTERN);
      expect(enqueueMs).toBeLessThan(60_000);
      const localRunId = queued.localRunId ?? '';

      const atEnqueue = world.hostPsql(
        `select status from hive_runs where local_run_id = '${localRunId}'::uuid`
      );
      expect(atEnqueue.status, atEnqueue.stderr).toBe(0);
      expect(atEnqueue.stdout.trim()).not.toBe('finished');

      // ── --wait follows it to the end while the sockets are sampled ──
      const sampledFrom = Date.now();
      const waiter = spawnHive(world, ['run', '--wait', localRunId], 25 * 60_000);
      let waiterSettled = false;
      const markSettled = (): void => {
        waiterSettled = true;
      };
      void waiter.then(markSettled, markSettled);

      const samples: SocketSample[] = [];
      const deadline = Date.now() + SAMPLE_DEADLINE_MS;
      while (Date.now() < deadline) {
        samples.push(sampleSockets(world, pid, sampledFrom));
        const attempts = world.hostPsql(
          `select coalesce(min(attempts), 0)::text from hive_delivery_outbox where local_run_id = '${localRunId}'::uuid`
        );
        const reached = Number(attempts.stdout.trim() === '' ? '0' : attempts.stdout.trim());
        if (waiterSettled && reached >= 1 && samples.length >= MINIMUM_SAMPLES) break;
        sleepSync(1_000);
      }

      const waited = await waiter;
      expect(waited.status, `--wait said: ${waited.stdout}${waited.stderr}`).toBe(0);
      const ended = JSON.parse(waited.stdout) as { status?: string; deliveryId?: string };
      expect(ended.status).toBe('finished');

      // ── the record of what the hive process did with its sockets ──
      expect(samples.length).toBeGreaterThanOrEqual(MINIMUM_SAMPLES);
      const listening = samples.filter((sample) => sample.listenCount !== 0);
      expect(listening).toEqual([]);
      const toRouter = samples.filter((sample) => sample.established.some((end) => end === router));
      expect(toRouter.length, `no sample showed a socket to the router ${router}`).toBeGreaterThan(
        0
      );
      const unexpected: string[] = [];
      for (const sample of samples) {
        for (const end of sample.established) {
          if (!allowedEnds.has(end)) unexpected.push(`${end} at ${sample.atMs} ms`);
        }
      }
      expect(unexpected).toEqual([]);

      const listenersAfter = listenerPorts(world);
      expect(listenersAfter).toEqual(listenersBefore);

      const flowObservation = {
        host: HOST,
        world: world.runId,
        localRunId,
        deliveryId: ended.deliveryId ?? null,
        enqueueMs,
        samples: samples.length,
        samplesWithListenSockets: listening.length,
        samplesWithRouterSocket: toRouter.length,
        allowedEnds: [...allowedEnds],
        unexpectedRemoteEnds: unexpected,
        listenerPortsBefore: listenersBefore,
        listenerPortsAfter: listenersAfter,
      };
      observe(FLOW_OUTBOUND, flowObservation);

      // ── the flow's declared artifact: what run_flow.py fingerprints ──
      //
      // Written from the same facts the case proved, then read back and checked, so
      // the artifact cannot be a file that exists without carrying this run.
      writeFlowArtifact(FLOW_OUTBOUND, flowObservation);

      const written = readFlowArtifact(FLOW_OUTBOUND);
      expect(written['flow'], `the declared artifact at ${flowArtifact(FLOW_OUTBOUND)}`).toBe(
        FLOW_OUTBOUND
      );
      expect(written['world'], 'the artifact names another world').toBe(world.runId);
      expect(written['localRunId'], 'the artifact carries another run').toBe(localRunId);
      expect(written['samples'], 'the artifact carries fewer samples than the gate reads').toBe(
        samples.length
      );
      expect(
        written['samplesWithListenSockets'],
        'the artifact carries a sample with a listening socket'
      ).toBe(0);
      expect(
        written['unexpectedRemoteEnds'],
        'the artifact carries a remote end the case never failed on'
      ).toEqual([]);
    },
    CASE_TIMEOUT_MS
  );
});
