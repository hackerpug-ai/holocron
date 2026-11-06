/**
 * HIVE-004 — every hive test gets its own private world on the hive's host.
 *
 * The three cases below exercise `./harness/private-hive.ts` against the REAL
 * host named by `HOLO_HIVE_HOST`, reached through the real Herdr client `hc`
 * (or through this machine's own `bash` when the value is `local`): its
 * `fulcrum-hive-pg` Postgres 18 + pgvector container, its systemd user manager,
 * a tree shipped by the real `scripts/hive-release.sh`, and real embeddings
 * served by the host's keyed router `embed` role.
 *
 * No mock, no stub, no skip. The suite fails closed when `PLATFORM_IT` is not
 * `1` or when `HOLO_HIVE_HOST` is unset.
 *
 *   PLATFORM_IT=1 HOLO_HIVE_HOST=<machine> \
 *     pnpm vitest run --project integration \
 *     packages/platform/tests/integration/hive/harness.test.ts \
 *     -t "HIVE-HARNESS-PRIVATE-WORLD"
 *
 * Every case prints one `HIVE-HARNESS-PRIVATE-WORLD observation` line, so the
 * counts, the `hive.env` and the host listings are in the run's own output: a
 * reader never has to trust this file's code for what happened on the host.
 */
import { type ChildProcess, spawn, spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import {
  hostExec,
  hostFileRead,
  hostFileWrite,
  hostListing,
  openPrivateHive,
  type PrivateHive,
} from './harness/private-hive';

const PLATFORM_IT = process.env.PLATFORM_IT === '1';
const HOST = (process.env.HOLO_HIVE_HOST ?? '').trim();

/** The interpreter the two child cases run under; `bin/holo` honours the same override. */
const BUN = process.env.BUN_BIN ?? 'bun';

/** How long a child that opened a world may take to answer `PRIVATE_HIVE_READY`. */
const CHILD_READY_TIMEOUT_MS = 1_200_000;
/** How long a child gets to finish `close()` after its process group is signalled. */
const CHILD_EXIT_TIMEOUT_MS = 600_000;

const PRIVATE_HIVE_MODULE = pathToFileURL(
  fileURLToPath(new URL('./harness/private-hive.ts', import.meta.url))
).href;

/** The world's own systemd user unit, whose program is a sleeper this test owns. */
const UNIT_SOURCE = [
  '[Unit]',
  'Description=HIVE-004 private hive world occupant',
  '',
  '[Service]',
  'Type=simple',
  'ExecStart=/bin/sleep infinity',
  '',
  '[Install]',
  'WantedBy=default.target',
  '',
].join('\n');

/** A child that opens a world, announces it, and waits to be signalled. */
const OPEN_WORLD_CHILD = [
  `const harness = await import(${JSON.stringify(PRIVATE_HIVE_MODULE)});`,
  'const world = harness.openPrivateHive();',
  "console.log('PRIVATE_HIVE_READY ' + world.runId);",
  'await new Promise((resolve) => setTimeout(resolve, 3_600_000));',
].join('\n');

/** A child whose environment has no `HOLO_HIVE_HOST`: it must refuse by name and exit 1. */
const NO_HOST_CHILD = [
  `const harness = await import(${JSON.stringify(PRIVATE_HIVE_MODULE)});`,
  'try {',
  '  const world = harness.openPrivateHive();',
  "  console.log('UNEXPECTED_WORLD ' + world.runId);",
  '} catch (error) {',
  '  console.error(error instanceof Error ? error.message : String(error));',
  '  process.exitCode = 1;',
  '}',
].join('\n');

interface ChildRun {
  readonly status: number | null;
  readonly stdout: string;
  readonly stderr: string;
}

const openWorlds: PrivateHive[] = [];

function observe(name: string, observation: Record<string, unknown>): void {
  // `process.stdout.write` rather than `console.log`: Vitest captures the console
  // API and prints nothing for a passing case, and these lines are the receipt — the
  // counts, the `hive.env` and the host listings a reader checks the claims against.
  process.stdout.write(
    `HIVE-HARNESS-PRIVATE-WORLD observation ${JSON.stringify({ case: name, ...observation })}\n`
  );
}

/**
 * Closes every world this file opened, whatever happened. `close()` is
 * idempotent, so a case that already closed its own world is a no-op here.
 */
function closeWorld(world: PrivateHive): string | null {
  try {
    world.close();
    return null;
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
}

/** The child's environment: the host and the integration gate, and nothing invented. */
function childEnv(extra: NodeJS.ProcessEnv = {}): NodeJS.ProcessEnv {
  return { ...process.env, PLATFORM_IT: '1', HOLO_HIVE_HOST: HOST, ...extra };
}

/**
 * Starts a detached `bun -e` child (its own process group, so a SIGINT can be
 * sent to exactly it) and collects everything it writes.
 */
function startChild(source: string, env: NodeJS.ProcessEnv): ChildProcess {
  return spawn(BUN, ['-e', source], {
    cwd: tmpdir(),
    detached: true,
    stdio: ['ignore', 'pipe', 'pipe'],
    env,
  });
}

/** Waits for the child to print `PRIVATE_HIVE_READY <run id>` and returns that id. */
function awaitReady(child: ChildProcess): Promise<string> {
  return new Promise((resolve, reject) => {
    let stdout = '';
    let stderr = '';
    const timer = setTimeout(() => {
      finish(
        new Error(`the child printed no PRIVATE_HIVE_READY within ${CHILD_READY_TIMEOUT_MS} ms`)
      );
    }, CHILD_READY_TIMEOUT_MS);

    function finish(error: Error | null, runId?: string): void {
      clearTimeout(timer);
      child.stdout?.off('data', onStdout);
      child.stderr?.off('data', onStderr);
      child.off('exit', onExit);
      if (error !== null) {
        reject(new Error(`${error.message}\nstdout:\n${stdout}\nstderr:\n${stderr}`));
        return;
      }
      resolve(runId ?? '');
    }

    function onStdout(chunk: Buffer | string): void {
      stdout += chunk.toString();
      const match = /PRIVATE_HIVE_READY (r[0-9a-f]{12})/.exec(stdout);
      if (match) finish(null, match[1]);
    }

    function onStderr(chunk: Buffer | string): void {
      stderr += chunk.toString();
    }

    function onExit(code: number | null): void {
      finish(new Error(`the child exited ${String(code)} before printing PRIVATE_HIVE_READY`));
    }

    child.stdout?.on('data', onStdout);
    child.stderr?.on('data', onStderr);
    child.on('exit', onExit);
  });
}

/** Sends SIGINT to the child's whole process group, then waits for it to leave. */
function interruptGroup(child: ChildProcess): Promise<ChildRun> {
  return new Promise((resolve, reject) => {
    let stdout = '';
    let stderr = '';
    child.stdout?.on('data', (chunk: Buffer | string) => {
      stdout += chunk.toString();
    });
    child.stderr?.on('data', (chunk: Buffer | string) => {
      stderr += chunk.toString();
    });

    const timer = setTimeout(() => {
      child.kill('SIGKILL');
      reject(
        new Error(
          `the signalled child did not exit within ${CHILD_EXIT_TIMEOUT_MS} ms\nstdout:\n${stdout}\nstderr:\n${stderr}`
        )
      );
    }, CHILD_EXIT_TIMEOUT_MS);

    child.once('exit', (code) => {
      clearTimeout(timer);
      resolve({ status: code, stdout, stderr });
    });

    const pid = child.pid;
    if (pid === undefined) {
      clearTimeout(timer);
      reject(new Error('the child never started, so it has no process group to signal'));
      return;
    }
    process.kill(-pid, 'SIGINT');
  });
}

/** Runs a child to completion and returns everything it wrote. */
function runChild(source: string, env: NodeJS.ProcessEnv, timeoutMs: number): ChildRun {
  const result = spawnSync(BUN, ['-e', source], {
    cwd: tmpdir(),
    encoding: 'utf8',
    env,
    maxBuffer: 16 * 1024 * 1024,
    timeout: timeoutMs,
  });
  return {
    status: result.status,
    stdout: result.stdout ?? '',
    stderr: `${result.stderr ?? ''}${result.error === undefined ? '' : result.error.message}`,
  };
}

describe('HIVE-004 — a private hive world per test, removed however the test ends', () => {
  beforeAll(() => {
    if (!PLATFORM_IT) {
      throw new Error(
        'PLATFORM_IT=1 is required: these cases build and remove real worlds on the real hive host and never skip.'
      );
    }
    if (HOST === '') {
      throw new Error(
        'HOLO_HIVE_HOST is not set: name the hive host (its Herdr machine name, or `local`) so the cases can reach it.'
      );
    }
  });

  afterAll(() => {
    for (const world of openWorlds) closeWorld(world);
  }, 600_000);

  it('HIVE-HARNESS-PRIVATE-WORLD case one — a seeded world reports its counts and hive.env, and close() stops and removes the unit it left running', () => {
    const world = openPrivateHive();
    openWorlds.push(world);

    expect(world.runId).toMatch(/^r[0-9a-f]{12}$/);
    expect(world.home).toBe(`~/fulcrum-it/${world.runId}`);
    expect(world.databaseName).toBe(`fulcrum_it_${world.runId}`);
    expect(world.unit).toBe(`fulcrum-hive.${world.runId}.service`);
    expect(world.host).toBe(HOST);

    // TC-1 — the seeding went through the real ingestion path on the host.
    const sources = world.hostPsql('select count(*) from sources');
    expect(sources.status, `select count(*) from sources: ${sources.stderr}`).toBe(0);
    expect(sources.stdout.trim()).toBe('3');

    // TC-2 — and the embeddings are real vectors the router's pool produced.
    const embedded = world.hostPsql('select count(*) from passages where embedding is not null');
    expect(embedded.status, `the embedded-passage count: ${embedded.stderr}`).toBe(0);
    const embeddedCount = Number(embedded.stdout.trim());
    expect(embeddedCount).toBeGreaterThanOrEqual(3);

    const passages = world.hostPsql('select count(*) from passages');
    expect(passages.status, `select count(*) from passages: ${passages.stderr}`).toBe(0);

    // TC-3 — hive.env names the private database and the dead archive address.
    const hiveEnv = hostFileRead(`${world.home}/hive.env`);
    expect(hiveEnv.status, `reading ${world.home}/hive.env: ${hiveEnv.stderr}`).toBe(0);
    expect(hiveEnv.stdout.trimEnd().split('\n')).toEqual([
      `DATABASE_URL=postgres://fulcrum@127.0.0.1:5433/${world.databaseName}`,
      'FULCRUM_ARCHIVE_URL=http://127.0.0.1:9/mcp',
    ]);

    // A real unit under the world's own name, so close() meets a live one.
    const unitFile = `~/.config/systemd/user/${world.unit}`;
    const written = hostFileWrite(unitFile, UNIT_SOURCE);
    expect(written.status, `writing ${unitFile}: ${written.stderr}`).toBe(0);
    const started = hostExec(
      `systemctl --user daemon-reload\nsystemctl --user start '${world.unit}'\nsystemctl --user is-active '${world.unit}'`,
      { timeoutS: 120 }
    );
    expect(started.status, `starting ${world.unit}: ${started.stderr}`).toBe(0);
    expect(started.stdout.trim()).toBe('active');

    observe('one', {
      runId: world.runId,
      home: world.home,
      databaseName: world.databaseName,
      unit: world.unit,
      sources: Number(sources.stdout.trim()),
      passages: Number(passages.stdout.trim()),
      embedded: embeddedCount,
      hiveEnv: hiveEnv.stdout.trimEnd().split('\n'),
      unitState: started.stdout.trim(),
    });

    // TC-5 — close() stops and removes the running unit, the database and the home.
    expect(() => world.close()).not.toThrow();
    expect(world.closed).toBe(true);
    // Calling it twice is a no-op.
    expect(() => world.close()).not.toThrow();

    const after = hostListing(world.runId);
    expect(after.leftovers).toEqual([]);
    expect(after.directories.some((name) => name.includes(world.runId))).toBe(false);
    expect(after.databases.some((name) => name.includes(world.runId))).toBe(false);
    expect(after.units.some((line) => line.includes(world.runId))).toBe(false);
    expect(after.unitFiles.some((line) => line.includes(world.runId))).toBe(false);
    expect(after.processes).toEqual([]);

    observe('one closed', {
      runId: world.runId,
      directories: after.directories,
      databases: after.databases,
      units: after.units.filter((line) => line.startsWith('fulcrum-hive')),
      leftovers: after.leftovers,
    });
  }, 1_500_000);

  it('HIVE-HARNESS-PRIVATE-WORLD case two — a SIGINT to the process group that opened a world removes it too', async () => {
    const child = startChild(OPEN_WORLD_CHILD, childEnv());
    const runId = await awaitReady(child);

    expect(runId).toMatch(/^r[0-9a-f]{12}$/);
    expect(child.pid, 'the child has no pid, so it has no process group').toBeDefined();

    // The child really built the world; this is not a printed claim.
    const live = hostListing(runId);
    expect(live.directories).toContain(runId);
    expect(live.databases).toContain(`fulcrum_it_${runId}`);

    observe('two live', {
      runId,
      pid: child.pid,
      directories: live.directories,
      databases: live.databases,
    });

    const exited = await interruptGroup(child);

    // TC-4 — nothing of the interrupted world is left on the host.
    const after = hostListing(runId);
    expect(after.leftovers).toEqual([]);
    expect(after.directories.some((name) => name.includes(runId))).toBe(false);
    expect(after.databases.some((name) => name.includes(runId))).toBe(false);
    expect(after.units.some((line) => line.includes(runId))).toBe(false);
    expect(after.unitFiles.some((line) => line.includes(runId))).toBe(false);

    observe('two closed', {
      runId,
      childStatus: exited.status,
      directories: after.directories,
      databases: after.databases,
      leftovers: after.leftovers,
    });
  }, 1_500_000);

  it('HIVE-HARNESS-PRIVATE-WORLD case three — an unset host refuses by name and creates nothing', () => {
    const before = hostListing();

    // TC-6 — the child's own environment has no host at all.
    const env = childEnv();
    delete env.HOLO_HIVE_HOST;
    const child = runChild(NO_HOST_CHILD, env, 180_000);

    expect(child.status).toBe(1);
    expect(child.stderr).toContain('PRIVATE_HIVE_UNAVAILABLE: HOLO_HIVE_HOST is not set');
    expect(child.stdout).not.toContain('UNEXPECTED_WORLD');
    expect(child.stdout).not.toContain('PRIVATE_HIVE_READY');

    const after = hostListing();
    expect(after.directories).toEqual(before.directories);
    expect(after.databases).toEqual(before.databases);

    observe('three', {
      status: child.status,
      stderr: child.stderr.trim().split('\n').slice(-3),
      directoriesBefore: before.directories,
      directoriesAfter: after.directories,
      databasesBefore: before.databases,
      databasesAfter: after.databases,
    });
  }, 300_000);
});
