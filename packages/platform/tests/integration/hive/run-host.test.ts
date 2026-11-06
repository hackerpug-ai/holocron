/**
 * HIVE-006 — the host side of `holo hive run`, and the hive process itself.
 *
 * Two cases, both against the REAL host named by `HOLO_HIVE_HOST`, reached
 * through the real Herdr client `hc` (or this machine's own shell when the value
 * is `local`), each inside its own private hive world from HIVE-004:
 *
 * - `HIVE006-host-run-commits-once` (AC-3): the host side of the split run verb
 *   (`--enqueue`, `--wait`) and the real `commitFinishedRun`, driven by
 *   `run-driver.ts` under Bun on the host, against the world's own survivor
 *   database on the host's `fulcrum-hive-pg`, read back with `hostPsql`.
 * - `HIVE006-hive-boots-without-listener` (AC-4): `packages/platform/src/hive/main.ts`
 *   started by the test as a transient systemd user unit, its boot row, its
 *   sockets and its SIGTERM exit read for real.
 *
 * No mock, no stub, no skip. The suite fails closed when `PLATFORM_IT` is not
 * `1` or when `HOLO_HIVE_HOST` is unset, naming the setting.
 *
 *   PLATFORM_IT=1 HOLO_HIVE_HOST=<machine> \
 *     pnpm vitest run --project integration \
 *     packages/platform/tests/integration/hive/run-host.test.ts \
 *     -t "HIVE006-host-run-commits-once"
 *
 * Every case prints `HIVE006 observation` lines through `process.stdout.write`
 * (vitest drops a passing case's `console` output), so the counts, the socket
 * readings and the unit's exit status are in the run's own output.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { type HostCall, openPrivateHive, type PrivateHive } from './harness/private-hive';

const PLATFORM_IT = process.env.PLATFORM_IT === '1';
const HOST = (process.env.HOLO_HIVE_HOST ?? '').trim();

/** The topic and the report AC-3 drives; the report is the artifact AC-3 checks. */
const TOPIC = 'What limits does SQLite FTS5 place on bm25 ranking?';
const REPORT = [
  '# What limits does SQLite FTS5 place on bm25 ranking?',
  '',
  'bm25() returns a negative score per row, so the strongest match is the most',
  'negative value and ordering ascending puts it first. A weight of 0.0 removes a',
  'column from the ranking, and the index lives in shadow tables beside the table.',
  '',
].join('\n');

/** A UUID no run has: the unknown-id case answers `run_not_found` for it. */
const UNKNOWN_RUN_ID = '00000000-0000-4000-8000-000000000000';
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** The driver's path inside a release of the candidate tree. */
const DRIVER = 'packages/platform/tests/integration/hive/run-driver.ts';
/** `main.ts`'s path inside a release of the candidate tree. */
const HIVE_MAIN = 'packages/platform/src/hive/main.ts';

const worlds: PrivateHive[] = [];

function observe(name: string, observation: Record<string, unknown>): void {
  process.stdout.write(`HIVE006 observation ${JSON.stringify({ case: name, ...observation })}\n`);
}

/** One shell word from any value: single quotes around it, inner quotes escaped. */
function quote(value: string): string {
  return `'${value.split("'").join(`'\\''`)}'`;
}

/** Blocks this thread without a timer, the way the harness does. */
function sleepSync(ms: number): void {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

/** The world's home and release, spelled absolutely for a host argv. */
function pathsFor(world: PrivateHive): { home: string; current: string; hiveEnv: string } {
  const read = world.hostExec('printf %s "$HOME"');
  expect(read.status, `reading the host account's home: ${read.stderr}`).toBe(0);
  const home = `${read.stdout.trim()}/fulcrum-it/${world.runId}`;
  return { home, current: `${home}/current`, hiveEnv: `${home}/hive.env` };
}

/**
 * Runs one `run-driver.ts` call on the host, from the release, with the world's
 * home and `hive.env` exported — exactly as HIVE-007's transport sets them for a
 * host-side verb. `stdin` is whatever that call reads: the enqueue's topic arrives
 * as JSON (never on a command line), and the commit's report arrives as Markdown.
 */
function drive(
  world: PrivateHive,
  argv: readonly string[],
  stdin?: string,
  timeoutS = 180
): HostCall {
  const { home, current, hiveEnv } = pathsFor(world);
  const command = `bun ${quote(`${current}/${DRIVER}`)} ${argv.join(' ')}`;
  const script = [
    'set -a',
    `. ${quote(hiveEnv)}`,
    'set +a',
    `export HOLO_HIVE_HOME=${quote(home)}`,
    `cd ${quote(current)} || exit 1`,
    stdin === undefined ? command : `printf '%s' ${quote(stdin)} | ${command}`,
  ].join('\n');
  return world.hostExec(script, { timeoutS });
}

/** One `hive_boots` column of the world's own database, or `''` while it is empty. */
function bootColumn(world: PrivateHive, column: string): string {
  const read = world.hostPsql(`select ${column}::text from hive_boots`);
  expect(read.status, `reading hive_boots.${column}: ${read.stderr}`).toBe(0);
  return read.stdout.trim();
}

/** The host's listening TCP sockets as `ss` prints them, `-ltnH` (no header). */
function listeners(world: PrivateHive): { ports: string[]; raw: string[] } {
  const read = world.hostExec('ss -ltnH', { timeoutS: 60 });
  expect(read.status, `reading the host's listeners: ${read.stderr}`).toBe(0);
  const raw = read.stdout
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line !== '');
  // The local address column, not the whole line: `ss` prints each listening
  // socket's backlog in Recv-Q/Send-Q, which moves whenever anything on the host
  // is being connected to. The flow's claim is port for port.
  const ports = raw
    .map((line) => line.split(/\s+/)[3] ?? '')
    .filter((port) => port !== '')
    .sort();
  return { ports, raw };
}

/** The unit's `MainPID`, or `0` when it owns no process. */
function mainPid(world: PrivateHive): string {
  const read = world.hostExec(`systemctl --user show -p MainPID --value ${quote(world.unit)}`, {
    timeoutS: 60,
  });
  expect(read.status, `reading ${world.unit}'s MainPID: ${read.stderr}`).toBe(0);
  return read.stdout.trim();
}

/** How many TCP sockets the pid holds, listening or otherwise. */
function listeningSocketCount(world: PrivateHive, pid: string): number {
  const read = world.hostExec(
    `lsof -nP -a -p ${quote(pid)} -iTCP -sTCP:LISTEN 2>/dev/null | wc -l | tr -d ' '`,
    { timeoutS: 60 }
  );
  expect(read.status, `reading lsof for pid ${pid}: ${read.stderr}`).toBe(0);
  return Number(read.stdout.trim());
}

describe('HIVE-006 — a hive run starts, commits and boots on the host', () => {
  beforeAll(() => {
    if (!PLATFORM_IT) {
      throw new Error(
        'PLATFORM_IT=1 is required: these cases run the real run verb, the real commit and the real hive process against a private world on the real hive host, and never skip.'
      );
    }
    if (HOST === '') {
      throw new Error(
        'HOLO_HIVE_HOST is not set: name the hive host (its Herdr machine name, or `local`) so the cases can reach it.'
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

  it('HIVE006-host-run-commits-once — the host side enqueues at once, waits only as long as it is asked, and commits a finished run in one transaction', () => {
    const world = openPrivateHive({ seed: false });
    worlds.push(world);

    // ── TC: --enqueue answers at once, and one hive_runs row reads `queued` ──
    const enqueueStartedAt = Date.now();
    const enqueued = drive(world, ['enqueue'], JSON.stringify({ topic: TOPIC }));
    const enqueueMs = Date.now() - enqueueStartedAt;
    expect(enqueued.status, `the driver's enqueue said: ${enqueued.stdout}${enqueued.stderr}`).toBe(
      0
    );

    const queued = JSON.parse(enqueued.stdout) as {
      host?: string;
      localRunId?: string;
      status?: string;
    };
    expect(queued.host).toBe('local');
    expect(queued.status).toBe('queued');
    expect(queued.localRunId ?? '').toMatch(UUID_PATTERN);
    expect(enqueueMs, `--enqueue answered in ${enqueueMs} ms`).toBeLessThan(30_000);
    const localRunId = queued.localRunId ?? '';

    const afterEnqueue = world.hostPsql(
      "select count(*)::text || '|' || min(status) from hive_runs"
    );
    expect(afterEnqueue.status, afterEnqueue.stderr).toBe(0);
    expect(afterEnqueue.stdout.trim()).toBe('1|queued');

    // ── TC-8: --within 5 answers inside 20 s while the run is still queued ──
    const waitStartedAt = Date.now();
    const bounded = drive(world, ['wait', localRunId, '5']);
    const waitMs = Date.now() - waitStartedAt;
    expect(bounded.status, `the driver's wait said: ${bounded.stdout}${bounded.stderr}`).toBe(0);
    expect(JSON.parse(bounded.stdout)).toEqual({
      host: 'local',
      localRunId,
      status: 'queued',
      deliveryId: null,
    });
    expect(waitMs, `--within 5 answered in ${waitMs} ms`).toBeLessThan(20_000);

    // ── TC-10: an id no run has answers run_not_found, exit 1 ──
    const unknown = drive(world, ['wait', UNKNOWN_RUN_ID, '5']);
    expect(unknown.status).toBe(1);
    expect(JSON.parse(unknown.stdout)).toEqual({
      error: 'run_not_found',
      host: 'local',
      localRunId: UNKNOWN_RUN_ID,
    });

    // ── the commit: one transaction writes the report, the run and the outbox ──
    const committed = drive(world, ['commit', localRunId], REPORT);
    expect(committed.status, `the driver's commit said: ${committed.stdout}`).toBe(0);
    const { deliveryId } = JSON.parse(committed.stdout) as { deliveryId?: string };
    expect(deliveryId ?? '').toMatch(UUID_PATTERN);
    const committedDeliveryId = deliveryId ?? '';

    const artifact = world.hostPsql(
      [
        "select count(*)::text from hive_artifacts where kind = 'report'",
        "and content_type = 'text/markdown; charset=utf-8'",
        'and octet_length(bytes) > 0',
        "and sha256 = encode(sha256(bytes), 'hex')",
      ].join(' ')
    );
    expect(artifact.status, artifact.stderr).toBe(0);
    expect(artifact.stdout.trim()).toBe('1');

    const runStatus = world.hostPsql(
      `select status from hive_runs where local_run_id = '${localRunId}'::uuid`
    );
    expect(runStatus.status, runStatus.stderr).toBe(0);
    expect(runStatus.stdout.trim()).toBe('finished');

    const outbox = world.hostPsql(
      [
        "select count(*)::text || '|' || min(status) || '|' || min(attempts)::text",
        "|| '|' || count(archive_document_id)::text",
        'from hive_delivery_outbox',
      ].join(' ')
    );
    expect(outbox.status, outbox.stderr).toBe(0);
    expect(outbox.stdout.trim()).toBe('1|waiting|0|0');

    const matching = world.hostPsql(
      `select count(*)::text from hive_delivery_outbox where delivery_id = '${committedDeliveryId}'::uuid`
    );
    expect(matching.status, matching.stderr).toBe(0);
    expect(matching.stdout.trim()).toBe('1');

    // ── TC-9: a second commit for the same run fails and changes nothing ──
    const again = drive(world, ['commit', localRunId], REPORT);
    expect(again.status, `the second commit exited ${again.status}: ${again.stdout}`).not.toBe(0);
    expect(again.stdout).toContain('error');

    const artifactsAfter = world.hostPsql('select count(*)::text from hive_artifacts');
    const outboxAfter = world.hostPsql('select count(*)::text from hive_delivery_outbox');
    expect(artifactsAfter.stdout.trim()).toBe('1');
    expect(outboxAfter.stdout.trim()).toBe('1');

    observe('HIVE006-host-run-commits-once', {
      localRunId,
      deliveryId: committedDeliveryId,
      enqueueMs,
      waitMs,
      secondCommitExit: again.status,
      secondCommitSaid: again.stdout.trim(),
      artifacts: artifactsAfter.stdout.trim(),
      outbox: outboxAfter.stdout.trim(),
      outboxRead: outbox.stdout.trim(),
      artifactSha256Verified: artifact.stdout.trim(),
      runStatus: runStatus.stdout.trim(),
    });
  }, 1_800_000);

  it('HIVE006-hive-boots-without-listener — the hive boots on its own allowlist, records the boot, opens no listener and stops cleanly on SIGTERM', () => {
    const world = openPrivateHive({ seed: false });
    worlds.push(world);

    const before = listeners(world);
    const { home, current } = pathsFor(world);

    const bun = world.hostExec('command -v bun', { timeoutS: 60 });
    expect(bun.status, `finding bun on the host: ${bun.stderr}`).toBe(0);
    const bunPath = bun.stdout.trim();
    expect(bunPath).not.toBe('');

    const started = world.hostExec(
      [
        'systemd-run --user --collect',
        `--unit ${quote(world.unit)}`,
        '--property=Type=simple',
        `--property=WorkingDirectory=${quote(current)}`,
        `--setenv=HOLO_HIVE_HOME=${quote(home)}`,
        quote(bunPath),
        quote(`${current}/${HIVE_MAIN}`),
      ].join(' '),
      { timeoutS: 120 }
    );
    expect(started.status, `starting ${world.unit}: ${started.stdout}${started.stderr}`).toBe(0);

    // ── TC-11: one hive_boots row, naming the hive's own job and mission template ──
    const deadline = Date.now() + 30_000;
    let version = '';
    while (Date.now() < deadline) {
      version = bootColumn(world, 'version');
      if (version !== '') break;
      sleepSync(1_000);
    }
    expect(version, 'no hive_boots row appeared within 30 s of the unit starting').not.toBe('');

    const jobs = JSON.parse(bootColumn(world, 'registered_jobs')) as string[];
    const templates = JSON.parse(bootColumn(world, 'mission_templates')) as string[];

    const releaseTarget = world.hostExec(`basename "$(readlink ${quote(current)})"`, {
      timeoutS: 60,
    });
    expect(releaseTarget.status, releaseTarget.stderr).toBe(0);
    expect(version).toBe(releaseTarget.stdout.trim());

    expect(jobs).toContain('hive.research-run');
    // `jobs-registry.ts` names are dot-free kebab-case (`task-timeout-worker`,
    // `morning-digest`, …); every name the hive registers is namespaced, so a
    // registered device job would fail this.
    expect(jobs.filter((name) => !name.startsWith('hive.'))).toEqual([]);
    expect(templates).toContain('evidence-research');

    // ── TC-12: 0 listening sockets, an unchanged host listener list, exit 0 ──
    const pid = mainPid(world);
    expect(pid).toMatch(/^[1-9][0-9]*$/);
    const listenCount = listeningSocketCount(world, pid);
    expect(listenCount, `pid ${pid} owns ${listenCount} LISTEN sockets`).toBe(0);

    const after = listeners(world);
    expect(after.ports).toEqual(before.ports);

    const stopped = world.hostExec(`systemctl --user stop ${quote(world.unit)}`, {
      timeoutS: 60,
    });
    expect(stopped.status, `stopping ${world.unit}: ${stopped.stderr}`).toBe(0);

    const stopDeadline = Date.now() + 15_000;
    let state = '';
    while (Date.now() < stopDeadline) {
      const read = world.hostExec(`systemctl --user is-active ${quote(world.unit)}`, {
        timeoutS: 60,
      });
      state = read.stdout.trim();
      if (state !== 'active') break;
      sleepSync(1_000);
    }
    expect(state).not.toBe('active');

    const status = world.hostExec(
      `systemctl --user show -p ExecMainStatus --value ${quote(world.unit)}`,
      { timeoutS: 60 }
    );
    expect(status.status, status.stderr).toBe(0);
    const execMainStatus = status.stdout.trim();
    expect(execMainStatus, `${world.unit} exited ${execMainStatus}`).toBe('0');

    observe('HIVE006-hive-boots-without-listener', {
      unit: world.unit,
      pid,
      version,
      jobs,
      templates,
      listenCount,
      listenerPortsBefore: before.ports,
      listenerPortsAfter: after.ports,
      stateAfterStop: state,
      execMainStatus,
    });
  }, 1_800_000);
});
