/**
 * The private Postgres 18 cluster every snapshot and lane starts.
 *
 * `startCluster(dir)` owns ONE throwaway cluster under `dir`:
 *
 * - `initdb` runs only when `dir` is empty, so a second call on a cluster this
 *   module already built is a restart, not a second initdb.
 * - The cluster listens on `127.0.0.1` only, on a port the kernel hands out, and
 *   keeps its Unix socket inside `dir` — a socket a directory deep inside the
 *   run directory can never collide with the laptop's own cluster on `/tmp`.
 * - `PG_VERSION` is read before anything starts. A directory created by another
 *   major version is refused (exit code 2), never silently upgraded: the
 *   fixture world's schema uses Postgres 18's `uuidv7()`.
 * - `stop()` runs on every terminal path — success, throw, SIGINT and SIGTERM —
 *   and is idempotent. The process-signal hooks are removed as soon as the
 *   cluster is stopped, so a run that stops its cluster keeps its shell.
 *
 * Postgres comes from Homebrew's `postgresql@18` (`/opt/homebrew/opt/postgresql@18/bin`)
 * with the pgvector extension in the same prefix, or from `PG_BIN`, or from PATH.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { join, resolve } from 'node:path';

/** The only major version this module will start. */
export const REQUIRED_PG_MAJOR = '18';

/** Homebrew's Postgres 18 prefix — the fleet host's own install. */
export const HOMEBREW_PG18_BIN = '/opt/homebrew/opt/postgresql@18/bin';

/** How long one `pg_ctl` / `initdb` call may take. */
const PG_TOOL_TIMEOUT_MS = 120_000;

/** How long the server may take to answer on its port. */
const READY_TIMEOUT_MS = 60_000;

/** A request the migration group refuses, with the exit code the group maps. */
export class ClusterRefusedError extends Error {
  /** The group's exit code for this refusal: 2 = refused or malformed request. */
  readonly exitCode = 2;

  constructor(message: string) {
    super(message);
    this.name = 'ClusterRefusedError';
  }
}

/** The cluster one run starts, and the one call that stops it. */
export type LocalCluster = {
  /** `postgres://postgres@127.0.0.1:<port>/postgres` — this cluster's default database. */
  url: string;
  /** The loopback port the postmaster listens on. */
  port: number;
  /** The data directory this cluster owns. */
  dataDir: string;
  /** The directory the Unix socket lives in, inside the run directory. */
  socketDir: string;
  /** Stop the cluster. Idempotent; safe on the success, throw and signal paths. */
  stop(): Promise<void>;
};

/** Resolve one Postgres tool: `PG_BIN`, then Homebrew's 18 prefix, then PATH. */
export function pgTool(name: string): string {
  const fromEnv = process.env.PG_BIN;
  if (fromEnv !== undefined && fromEnv.length > 0) return join(fromEnv, name);
  if (existsSync(join(HOMEBREW_PG18_BIN, name))) return join(HOMEBREW_PG18_BIN, name);
  return name;
}

/** True when the directory holds no entries at all. */
function isEmptyDir(dir: string): boolean {
  return existsSync(dir) && readdirSync(dir).length === 0;
}

/** One Postgres tool invocation; a non-zero status is the caller's error. */
function runPgTool(name: string, args: readonly string[]): { status: number; stderr: string } {
  const result = spawnSync(pgTool(name), args, {
    encoding: 'utf8',
    timeout: PG_TOOL_TIMEOUT_MS,
  });
  if (result.error) {
    throw new ClusterRefusedError(
      `local cluster: ${name} could not run (${result.error.message}); install Homebrew postgresql@18 with pgvector or set PG_BIN`
    );
  }
  return { status: result.status ?? 1, stderr: result.stderr ?? '' };
}

/** A port the kernel hands out on loopback, released before Postgres binds it. */
function freeLoopbackPort(): Promise<number> {
  return new Promise((resolvePort, rejectPort) => {
    const server = createServer();
    server.once('error', rejectPort);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      const port = typeof address === 'object' && address !== null ? address.port : 0;
      server.close((err) => (err ? rejectPort(err) : resolvePort(port)));
    });
  });
}

/** Read `PG_VERSION` and refuse any major version that is not 18. */
function readClusterVersion(dataDir: string): string {
  const versionFile = join(dataDir, 'PG_VERSION');
  if (!existsSync(versionFile)) {
    throw new ClusterRefusedError(
      `local cluster: ${dataDir} holds files but no PG_VERSION — refusing to initdb into a directory this run does not own`
    );
  }
  const version = readFileSync(versionFile, 'utf8').trim();
  if (version !== REQUIRED_PG_MAJOR) {
    throw new ClusterRefusedError(
      `local cluster: ${dataDir} is a Postgres ${version || '(empty)'} cluster; this run needs Postgres ${REQUIRED_PG_MAJOR} (uuidv7() and the fixture world's schema)`
    );
  }
  return version;
}

/** Sleep synchronously; a cluster check runs on the same stack it must not block. */
function sleepSync(ms: number): void {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

/** Wait until the postmaster answers `pg_isready` on loopback. */
function waitUntilReady(port: number): void {
  const deadline = Date.now() + READY_TIMEOUT_MS;
  let last = '';
  while (Date.now() < deadline) {
    const ready = spawnSync(pgTool('pg_isready'), ['-h', '127.0.0.1', '-p', String(port)], {
      encoding: 'utf8',
      timeout: 10_000,
    });
    if (ready.status === 0) return;
    last = `${ready.stdout ?? ''}${ready.stderr ?? ''}`.trim();
    sleepSync(200);
  }
  throw new ClusterRefusedError(
    `local cluster: postmaster on 127.0.0.1:${port} did not answer within ${READY_TIMEOUT_MS}ms (${last || 'no pg_isready output'})`
  );
}

/**
 * Start (or restart) a private Postgres 18 cluster in `dir`.
 *
 * The first call initdb's an empty `dir`; a call on a cluster this module built
 * earlier starts the same data directory again. `stop()` is attached to the
 * process's exit and signal paths, so a thrown test or a Ctrl-C leaves no
 * postmaster behind.
 */
export async function startCluster(dir: string): Promise<LocalCluster> {
  const dataDir = resolve(dir);
  mkdirSync(dataDir, { recursive: true });

  if (existsSync(join(dataDir, 'PG_VERSION'))) {
    readClusterVersion(dataDir);
  } else if (isEmptyDir(dataDir)) {
    const init = runPgTool('initdb', [
      '-D',
      dataDir,
      '-U',
      'postgres',
      '--auth=trust',
      '-E',
      'UTF8',
      '--locale=C',
    ]);
    if (init.status !== 0) {
      throw new ClusterRefusedError(
        `local cluster: initdb into ${dataDir} failed (${init.stderr.trim().split('\n')[0] ?? 'no output'})`
      );
    }
  } else {
    throw new ClusterRefusedError(
      `local cluster: ${dataDir} is not empty and holds no PG_VERSION — refusing to initdb into a directory this run does not own`
    );
  }

  const socketDir = join(dataDir, 'sockets');
  mkdirSync(socketDir, { recursive: true });
  const port = await freeLoopbackPort();
  const logFile = join(dataDir, 'postgres.log');

  const started = runPgTool('pg_ctl', [
    '-D',
    dataDir,
    '-w',
    '-t',
    '60',
    '-l',
    logFile,
    '-o',
    `-p ${port} -c listen_addresses=127.0.0.1 -k ${socketDir}`,
    'start',
  ]);
  if (started.status !== 0) {
    throw new ClusterRefusedError(
      `local cluster: pg_ctl start failed in ${dataDir} (${started.stderr.trim().split('\n')[0] ?? 'no output'}); see ${logFile}`
    );
  }
  waitUntilReady(port);

  let stopped = false;

  /** The synchronous half of stop(): every terminal path can call it. */
  const stopNow = (): void => {
    if (stopped) return;
    stopped = true;
    removeHooks();
    if (existsSync(join(dataDir, 'postmaster.pid'))) {
      spawnSync(pgTool('pg_ctl'), ['-D', dataDir, '-m', 'fast', '-w', '-t', '60', 'stop'], {
        encoding: 'utf8',
        timeout: PG_TOOL_TIMEOUT_MS,
      });
    }
  };

  /** A signal keeps its default meaning once this cluster is stopped. */
  const onSignal = (signal: 'SIGINT' | 'SIGTERM'): void => {
    stopNow();
    process.kill(process.pid, signal);
  };
  const onSigint = (): void => onSignal('SIGINT');
  const onSigterm = (): void => onSignal('SIGTERM');
  const onExit = (): void => stopNow();

  /** Detach every hook stop() installed. */
  function removeHooks(): void {
    process.removeListener('SIGINT', onSigint);
    process.removeListener('SIGTERM', onSigterm);
    process.removeListener('exit', onExit);
  }

  process.once('SIGINT', onSigint);
  process.once('SIGTERM', onSigterm);
  process.once('exit', onExit);

  return {
    url: `postgres://postgres@127.0.0.1:${port}/postgres`,
    port,
    dataDir,
    socketDir,
    stop: async () => {
      stopNow();
    },
  };
}
