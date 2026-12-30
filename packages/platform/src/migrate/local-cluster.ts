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
import { randomUUID } from 'node:crypto';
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

/** Bounded cleanup outcome when startup readiness or postmaster identity capture fails. */
export interface StartupCleanupResult {
  readonly stopAttempted: boolean;
  readonly stopStatus: number | null;
  readonly stopSignal: string | null;
  readonly stopError: string | null;
  readonly stopStderr: string;
  readonly statusExitCode: number | null;
  readonly statusError: string | null;
  readonly postmasterPidPresentAfterStop: boolean;
  readonly stoppedCleanly: boolean;
}

/** A request the migration group refuses, with the exit code the group maps. */
export class ClusterRefusedError extends Error {
  /** The group's exit code for this refusal: 2 = refused or malformed request. */
  readonly exitCode = 2;
  readonly startupCleanup?: StartupCleanupResult;

  constructor(
    message: string,
    options: { readonly cause?: unknown; readonly startupCleanup?: StartupCleanupResult } = {}
  ) {
    super(message, options.cause !== undefined ? { cause: options.cause } : undefined);
    this.name = 'ClusterRefusedError';
    this.startupCleanup = options.startupCleanup;
  }
}

/** Parsed fields of a PostgreSQL `postmaster.pid` owned by one cluster lifetime. */
export interface PostmasterIdentity {
  readonly pid: number;
  readonly dataDir: string;
  readonly startEpoch: number;
  readonly port: number;
  readonly socketDir: string;
}

export type ClusterStopReason =
  | 'closed'
  | 'already-stopped'
  | 'identity-mismatch'
  | 'missing-identity'
  | 'missing-pidfile-process-not-gone'
  | 'postmaster-process-not-gone'
  | 'pg-ctl-stop-failed'
  | 'postmaster-pid-remained'
  | 'pg-ctl-status-not-stopped';

/**
 * Probes single-process PID liveness via signal 0. Only `ESRCH` proves the PID
 * is gone; `EPERM` means the PID exists (permission denied), and any other
 * error returns `'unknown'` rather than `'gone'`.
 */
export function probeProcessPidLiveness(
  pid: number,
  killFn: (targetPid: number, signal: 0) => void = (targetPid, sig) => process.kill(targetPid, sig)
): 'alive' | 'gone' | 'unknown' {
  if (!Number.isSafeInteger(pid) || pid <= 1) return 'unknown';
  try {
    killFn(pid, 0);
    return 'alive';
  } catch (error) {
    const code = (error as NodeJS.ErrnoException | undefined)?.code;
    if (code === 'ESRCH') return 'gone';
    if (code === 'EPERM') return 'alive';
    return 'unknown';
  }
}

/** Checked shutdown evidence produced by `LocalCluster.stopChecked()` / `stop()`. */
export interface ClusterStopReceipt {
  readonly lifetimeId: string;
  readonly dataDir: string;
  readonly logFile: string;
  readonly closed: boolean;
  readonly alreadyStopped: boolean;
  readonly hooksRemoved: boolean;
  readonly reason: ClusterStopReason;
  readonly expectedPid: number | null;
  readonly observedPidBeforeStop: number | null;
  readonly stopInvoked: boolean;
  readonly stopStatus: number | null;
  readonly stopSignal: string | null;
  readonly stopError: string | null;
  readonly stopStderr: string;
  readonly postmasterPidPresentAfterStop: boolean;
  readonly statusExitCode: number | null;
  readonly statusError: string | null;
  readonly checkedAt: string;
}

/** Raised when a private cluster cannot prove clean shutdown; carries the closure receipt. */
export class ClusterShutdownError extends Error {
  readonly exitCode = 4;
  readonly receipt: ClusterStopReceipt;

  constructor(receipt: ClusterStopReceipt) {
    const detail = receipt.stopError ?? receipt.statusError ?? receipt.stopStderr.trim();
    super(
      `local cluster: checked stop failed in ${receipt.dataDir} (${receipt.reason}${detail ? `: ${detail}` : ''}); preserve ${receipt.logFile}`
    );
    this.name = 'ClusterShutdownError';
    this.receipt = receipt;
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
  /** The PostgreSQL server log file inside `dataDir`. */
  logFile: string;
  /** Unique identifier for this cluster lifetime. */
  lifetimeId: string;
  /** Stop the cluster, throwing `ClusterShutdownError` if clean closure cannot be verified. */
  stop(): Promise<void>;
  /** Stop the cluster and return the verified closure receipt. */
  stopChecked(): Promise<ClusterStopReceipt>;
};

/** Parse PostgreSQL's 5-line `postmaster.pid` identity header; rejects unsafe PIDs (<= 1). */
export function parsePostmasterPid(content: string): PostmasterIdentity | null {
  const [rawPid, rawDataDir, rawStartEpoch, rawPort, rawSocketDir] = content
    .split(/\r?\n/)
    .map((line) => line.trim());
  if (
    !rawPid ||
    !rawDataDir ||
    !rawStartEpoch ||
    !rawPort ||
    !rawSocketDir ||
    !/^\d+$/.test(rawPid) ||
    !/^\d+$/.test(rawStartEpoch) ||
    !/^\d+$/.test(rawPort)
  ) {
    return null;
  }
  const pid = Number(rawPid);
  const startEpoch = Number(rawStartEpoch);
  const port = Number(rawPort);
  if (
    !Number.isSafeInteger(pid) ||
    pid <= 1 ||
    !Number.isSafeInteger(startEpoch) ||
    startEpoch <= 0 ||
    !Number.isInteger(port) ||
    port < 1 ||
    port > 65535
  ) {
    return null;
  }
  return { pid, dataDir: rawDataDir, startEpoch, port, socketDir: rawSocketDir };
}

/** Fail closed if `postmaster.pid` could not be read/parsed or does not match this cluster. */
export function assertCapturedPostmasterIdentity(
  dataDir: string,
  logFile: string,
  content: string | null,
  expected: { readonly port?: number; readonly socketDir?: string } = {}
): PostmasterIdentity {
  const parsed = content !== null ? parsePostmasterPid(content) : null;
  if (parsed === null) {
    throw new ClusterRefusedError(
      `local cluster: could not capture valid postmaster.pid identity in ${dataDir} after startup; see ${logFile}`
    );
  }
  if (
    resolve(parsed.dataDir) !== resolve(dataDir) ||
    (expected.port !== undefined && parsed.port !== expected.port) ||
    (expected.socketDir !== undefined && resolve(parsed.socketDir) !== resolve(expected.socketDir))
  ) {
    throw new ClusterRefusedError(
      `local cluster: postmaster.pid in ${dataDir} does not match started cluster parameters; see ${logFile}`
    );
  }
  return parsed;
}

/** Diagnostic emitted to stderr when checked stop fails on a signal or process exit hook. */
export function formatFailedStopDiagnostic(
  receipt: Pick<
    ClusterStopReceipt,
    'lifetimeId' | 'dataDir' | 'logFile' | 'reason' | 'stopError' | 'statusError' | 'stopStderr'
  >
): string {
  const detail = receipt.stopError ?? receipt.statusError ?? receipt.stopStderr.trim();
  return `local cluster: checked stop failed on exit/signal for ${receipt.lifetimeId} in ${receipt.dataDir} (${receipt.reason}${detail ? `: ${detail}` : ''}); preserve ${receipt.logFile}\n`;
}

export interface VerifyStartedClusterParams {
  readonly dataDir: string;
  readonly logFile: string;
  readonly expectedPort?: number;
  readonly expectedSocketDir?: string;
  readonly waitUntilReady: () => void;
  readonly pidFileExists: () => boolean;
  readonly readPidFile: () => string;
  readonly runPgCtl: (args: readonly string[]) => PgCtlRunResult;
  readonly probePid?: (pid: number) => 'alive' | 'gone' | 'unknown';
}

/**
 * Verifies readiness and captures postmaster identity after `pg_ctl start`
 * succeeds for this call's own `dataDir`.
 * - If `postmaster.pid` is missing, unreadable, invalid, or does not match
 *   this cluster's `dataDir`/port/socketDir, ownership is uncertain: sends NO
 *   stop signal and reports `stopAttempted=false, stoppedCleanly=false`.
 * - If `postmaster.pid` IS verified for this cluster (e.g. `waitUntilReady`
 *   failed), runs a bounded `pg_ctl stop` on `dataDir`, checks `pg_ctl status`,
 *   pidfile absence, and independent PID `ESRCH`. A failed `pg_ctl stop`
 *   (`stopStatus !== 0`) or unproven PID exit NEVER certifies `stoppedCleanly`.
 */
export function verifyStartedClusterOrCleanup(
  params: VerifyStartedClusterParams
): PostmasterIdentity {
  const expected = { port: params.expectedPort, socketDir: params.expectedSocketDir };
  const probePid = params.probePid ?? probeProcessPidLiveness;

  try {
    params.waitUntilReady();
    const raw = params.pidFileExists() ? params.readPidFile() : null;
    return assertCapturedPostmasterIdentity(params.dataDir, params.logFile, raw, expected);
  } catch (startupError) {
    const reasonMsg = startupError instanceof Error ? startupError.message : String(startupError);

    let verifiedIdentity: PostmasterIdentity | null = null;
    if (params.pidFileExists()) {
      try {
        verifiedIdentity = assertCapturedPostmasterIdentity(
          params.dataDir,
          params.logFile,
          params.readPidFile(),
          expected
        );
      } catch {
        verifiedIdentity = null;
      }
    }

    if (verifiedIdentity === null) {
      const cleanup: StartupCleanupResult = {
        stopAttempted: false,
        stopStatus: null,
        stopSignal: null,
        stopError: null,
        stopStderr: '',
        statusExitCode: null,
        statusError: null,
        postmasterPidPresentAfterStop: params.pidFileExists(),
        stoppedCleanly: false,
      };
      throw new ClusterRefusedError(
        `${reasonMsg}; no stop signal sent against uncertain ownership (postmaster.pid missing or unverified, stopAttempted=false, stopStatus=null); WARNING: PostgreSQL server may still be running in ${params.dataDir}; preserve ${params.logFile}`,
        { cause: startupError, startupCleanup: cleanup }
      );
    }

    const stopRes = params.runPgCtl(['-D', params.dataDir, '-m', 'fast', '-w', '-t', '60', 'stop']);
    const statusRes = params.runPgCtl(['-D', params.dataDir, 'status']);
    const pidPresent = params.pidFileExists();
    const pidLiveness = probePid(verifiedIdentity.pid);
    const stopOk = stopRes.error === undefined && stopRes.signal === null && stopRes.status === 0;
    const statusIs3 =
      statusRes.error === undefined && statusRes.signal === null && statusRes.status === 3;
    const stoppedCleanly = stopOk && statusIs3 && !pidPresent && pidLiveness === 'gone';

    const cleanup: StartupCleanupResult = {
      stopAttempted: true,
      stopStatus: stopRes.status,
      stopSignal: stopRes.signal,
      stopError: stopRes.error ?? (stopOk ? null : `pg_ctl stop exited ${String(stopRes.status)}`),
      stopStderr: stopRes.stderr,
      statusExitCode: statusRes.status,
      statusError: statusIs3 ? null : statusErrorText(statusRes),
      postmasterPidPresentAfterStop: pidPresent,
      stoppedCleanly,
    };

    const cleanupMsg = stoppedCleanly
      ? 'bounded cleanup pg_ctl stop succeeded (stopStatus=0, pg_ctl status=3, postmaster.pid absent, pid ESRCH)'
      : `WARNING: PostgreSQL server may still be running in ${params.dataDir} — bounded cleanup stop unproven (stopStatus=${String(stopRes.status)}, statusExitCode=${String(statusRes.status)}, postmasterPidPresent=${String(pidPresent)}, pidLiveness=${pidLiveness}); preserve ${params.logFile}`;

    throw new ClusterRefusedError(`${reasonMsg}; ${cleanupMsg}`, {
      cause: startupError,
      startupCleanup: cleanup,
    });
  }
}

/** True only when two `postmaster.pid` records describe the exact same postmaster generation. */
export function matchesPostmasterIdentity(
  expected: PostmasterIdentity,
  actual: PostmasterIdentity
): boolean {
  return (
    expected.pid === actual.pid &&
    expected.startEpoch === actual.startEpoch &&
    expected.port === actual.port &&
    resolve(expected.dataDir) === resolve(actual.dataDir) &&
    resolve(expected.socketDir) === resolve(actual.socketDir)
  );
}

export interface PgCtlRunResult {
  readonly status: number | null;
  readonly signal: string | null;
  readonly stderr: string;
  readonly error?: string;
}

export interface CheckedClusterStopParams {
  readonly lifetimeId: string;
  readonly dataDir: string;
  readonly logFile: string;
  readonly expectedIdentity: PostmasterIdentity | null;
  readonly pidFileExists: () => boolean;
  readonly readPidFile: () => string;
  readonly runPgCtl: (args: readonly string[]) => PgCtlRunResult;
  readonly probePid?: (pid: number) => 'alive' | 'gone' | 'unknown';
  readonly removeHooks: () => void;
}

function makeStopReceipt(
  params: CheckedClusterStopParams,
  fields: Omit<
    ClusterStopReceipt,
    'lifetimeId' | 'dataDir' | 'logFile' | 'expectedPid' | 'checkedAt'
  >
): ClusterStopReceipt {
  return {
    lifetimeId: params.lifetimeId,
    dataDir: params.dataDir,
    logFile: params.logFile,
    expectedPid: params.expectedIdentity?.pid ?? null,
    checkedAt: new Date().toISOString(),
    ...fields,
  };
}

function statusErrorText(res: PgCtlRunResult): string {
  return (
    res.error ??
    (res.signal !== null
      ? `pg_ctl status killed by ${res.signal}`
      : `pg_ctl status returned ${String(res.status)} (expected 3)`)
  );
}

/**
 * Pure/injectable checked shutdown protocol for a private PostgreSQL cluster.
 * Verifies postmaster generation identity before invoking `pg_ctl stop`,
 * checks stop status/error/signal, confirms `postmaster.pid` removal and
 * `pg_ctl status` exit 3 (no server running), and removes process hooks only
 * after clean closure is proven.
 */
export function executeCheckedClusterStop(params: CheckedClusterStopParams): ClusterStopReceipt {
  const probePid = params.probePid ?? probeProcessPidLiveness;

  if (!params.pidFileExists()) {
    if (params.expectedIdentity === null) {
      return makeStopReceipt(params, {
        closed: false,
        alreadyStopped: false,
        hooksRemoved: false,
        reason: 'missing-identity',
        observedPidBeforeStop: null,
        stopInvoked: false,
        stopStatus: null,
        stopSignal: null,
        stopError: 'postmaster.pid absent and no captured postmaster identity to verify ESRCH',
        stopStderr: '',
        postmasterPidPresentAfterStop: false,
        statusExitCode: null,
        statusError: null,
      });
    }
    const statusRes = params.runPgCtl(['-D', params.dataDir, 'status']);
    const statusIs3 =
      statusRes.error === undefined && statusRes.signal === null && statusRes.status === 3;
    const pidLiveness = probePid(params.expectedIdentity.pid);
    const confirmed = statusIs3 && pidLiveness === 'gone';
    if (confirmed) params.removeHooks();
    return makeStopReceipt(params, {
      closed: confirmed,
      alreadyStopped: confirmed,
      hooksRemoved: confirmed,
      reason: confirmed
        ? 'already-stopped'
        : statusIs3
          ? 'missing-pidfile-process-not-gone'
          : 'pg-ctl-status-not-stopped',
      observedPidBeforeStop: null,
      stopInvoked: false,
      stopStatus: null,
      stopSignal: null,
      stopError: null,
      stopStderr: confirmed ? '' : statusRes.stderr,
      postmasterPidPresentAfterStop: confirmed ? false : params.pidFileExists(),
      statusExitCode: statusRes.status,
      statusError: confirmed
        ? null
        : statusIs3
          ? `postmaster.pid absent and pg_ctl status=3, but expected pid ${params.expectedIdentity.pid} liveness is ${pidLiveness} (not ESRCH)`
          : statusErrorText(statusRes),
    });
  }

  let observed: PostmasterIdentity | null = null;
  try {
    observed = parsePostmasterPid(params.readPidFile());
  } catch {
    observed = null;
  }

  if (
    params.expectedIdentity === null ||
    observed === null ||
    !matchesPostmasterIdentity(params.expectedIdentity, observed)
  ) {
    const missing = params.expectedIdentity === null;
    return makeStopReceipt(params, {
      closed: false,
      alreadyStopped: false,
      hooksRemoved: false,
      reason: missing ? 'missing-identity' : 'identity-mismatch',
      observedPidBeforeStop: observed?.pid ?? null,
      stopInvoked: false,
      stopStatus: null,
      stopSignal: null,
      stopError: missing
        ? 'refusing pg_ctl stop without captured postmaster identity'
        : 'refusing pg_ctl stop: postmaster.pid no longer matches this cluster generation',
      stopStderr: '',
      postmasterPidPresentAfterStop: true,
      statusExitCode: null,
      statusError: null,
    });
  }

  const stopRes = params.runPgCtl(['-D', params.dataDir, '-m', 'fast', '-w', '-t', '60', 'stop']);
  const stopOk = stopRes.error === undefined && stopRes.signal === null && stopRes.status === 0;
  const pidPresentAfter = params.pidFileExists();

  if (!stopOk || pidPresentAfter) {
    return makeStopReceipt(params, {
      closed: false,
      alreadyStopped: false,
      hooksRemoved: false,
      reason: !stopOk ? 'pg-ctl-stop-failed' : 'postmaster-pid-remained',
      observedPidBeforeStop: observed.pid,
      stopInvoked: true,
      stopStatus: stopRes.status,
      stopSignal: stopRes.signal,
      stopError: !stopOk
        ? (stopRes.error ??
          (stopRes.signal !== null
            ? `pg_ctl stop killed by ${stopRes.signal}`
            : `pg_ctl stop exited ${String(stopRes.status)}`))
        : 'postmaster.pid remained after pg_ctl stop exited 0',
      stopStderr: stopRes.stderr,
      postmasterPidPresentAfterStop: pidPresentAfter,
      statusExitCode: null,
      statusError: null,
    });
  }

  const statusRes = params.runPgCtl(['-D', params.dataDir, 'status']);
  const statusIs3 =
    statusRes.error === undefined && statusRes.signal === null && statusRes.status === 3;
  const pidLiveness = probePid(observed.pid);
  const confirmed = statusIs3 && pidLiveness === 'gone';
  if (confirmed) params.removeHooks();
  return makeStopReceipt(params, {
    closed: confirmed,
    alreadyStopped: false,
    hooksRemoved: confirmed,
    reason: confirmed
      ? 'closed'
      : statusIs3
        ? 'postmaster-process-not-gone'
        : 'pg-ctl-status-not-stopped',
    observedPidBeforeStop: observed.pid,
    stopInvoked: true,
    stopStatus: stopRes.status,
    stopSignal: stopRes.signal,
    stopError: null,
    stopStderr: stopRes.stderr,
    postmasterPidPresentAfterStop: confirmed ? false : params.pidFileExists(),
    statusExitCode: statusRes.status,
    statusError: confirmed
      ? null
      : statusIs3
        ? `pg_ctl stop exited 0 and status=3, but postmaster pid ${observed.pid} liveness is ${pidLiveness} (not ESRCH)`
        : statusErrorText(statusRes),
  });
}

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
  const runPgCtlRaw = (args: readonly string[]): PgCtlRunResult => {
    const result = spawnSync(pgTool('pg_ctl'), args, {
      encoding: 'utf8',
      timeout: PG_TOOL_TIMEOUT_MS,
    });
    return {
      status: result.status,
      signal: result.signal,
      stderr: result.stderr ?? '',
      ...(result.error ? { error: result.error.message } : {}),
    };
  };

  const lifetimeId = randomUUID();
  const pidFile = join(dataDir, 'postmaster.pid');
  const expectedIdentity = verifyStartedClusterOrCleanup({
    dataDir,
    logFile,
    expectedPort: port,
    expectedSocketDir: socketDir,
    waitUntilReady: () => waitUntilReady(port),
    pidFileExists: () => existsSync(pidFile),
    readPidFile: () => readFileSync(pidFile, 'utf8'),
    runPgCtl: runPgCtlRaw,
  });

  let closedReceipt: ClusterStopReceipt | null = null;

  /** The synchronous half of checked stop(): verifies identity and closure before dropping hooks. */
  const stopNow = (throwOnFailure: boolean): ClusterStopReceipt => {
    if (closedReceipt !== null) return closedReceipt;
    const receipt = executeCheckedClusterStop({
      lifetimeId,
      dataDir,
      logFile,
      expectedIdentity,
      pidFileExists: () => existsSync(pidFile),
      readPidFile: () => readFileSync(pidFile, 'utf8'),
      runPgCtl: runPgCtlRaw,
      removeHooks,
    });
    if (receipt.closed) {
      closedReceipt = receipt;
      return receipt;
    }
    if (throwOnFailure) {
      throw new ClusterShutdownError(receipt);
    }
    return receipt;
  };

  /** A signal keeps its default meaning once checked stop has run. */
  const onSignal = (signal: 'SIGINT' | 'SIGTERM'): void => {
    const receipt = stopNow(false);
    if (!receipt.closed) {
      process.stderr.write(formatFailedStopDiagnostic(receipt));
    }
    removeHooks();
    process.kill(process.pid, signal);
  };
  const onSigint = (): void => onSignal('SIGINT');
  const onSigterm = (): void => onSignal('SIGTERM');
  const onExit = (): void => {
    const receipt = stopNow(false);
    if (!receipt.closed) {
      process.stderr.write(formatFailedStopDiagnostic(receipt));
      if (process.exitCode === undefined || process.exitCode === 0) {
        process.exitCode = 1;
      }
    }
  };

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
    logFile,
    lifetimeId,
    stop: async () => {
      stopNow(true);
    },
    stopChecked: async () => stopNow(true),
  };
}
