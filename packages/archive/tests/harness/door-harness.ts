/**
 * DOOR-016 — the door harness.
 *
 * This is the one place in the repository that creates a local archive state
 * directory or boots the archive Worker for a test (fusion ruling F4). Every
 * lane that needs a door — the CLI lane, the door contract files, the deployed
 * door proofs — imports `createLocalArchive()` and `startDoor()` from here
 * instead of writing its own boot code, because a second copy of that logic is
 * how `wrangler dev` port races and orphaned workerd children get invented.
 *
 * The rules this file keeps:
 *
 * - The Worker that answers is the real one: `wrangler dev` over real HTTP, on
 *   a run-scoped `--persist-to` directory, with the package's own
 *   `wrangler.jsonc` deciding the port. Nothing here mocks the Worker, D1, R2
 *   or the MCP client.
 * - The door is spawned from an argv array (never a shell string) with its
 *   working directory at `packages/archive`, detached, so it leads its own
 *   process group.
 * - Its process-group id is written to a pidfile named for the port. A run that
 *   was killed with SIGKILL cannot clean up, so the next `startDoor()` kills the
 *   group that pidfile records before it spawns. This file never kills a process
 *   the pidfile does not record — a port held by something else is an error, not
 *   something to shoot.
 * - `stop()` returns only once the group is gone and the port is free, so an
 *   assertion about "0 listeners" right after `stop()` is a real observation.
 * - When `startDoor()` created the state directory it removes it on `stop()`,
 *   on normal process exit, on SIGINT, on SIGTERM and on a failed boot. A
 *   directory the caller created stays the caller's to dispose.
 * - With `DOOR_TARGET_URL` set, nothing is spawned at all: the same suite runs
 *   against a deployed door.
 * - With `exclusive: true` (or `HOLO_DOOR_EXCLUSIVE=1`), startup fails closed
 *   before any directory, pidfile, port probe, spawn, or HTTP request because
 *   no enforceable exclusive ownership primitive exists for fixed port 8791.
 *
 * This file runs no `holo` command and no D1 query. `holo()` and `d1Rows()`
 * belong to `tests/harness/holo-cli.ts`.
 */
import { type ChildProcess, spawn } from 'node:child_process';
import {
  existsSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ARCHIVE_DIR = path.resolve(HERE, '../..');
const REPO_ROOT = path.resolve(ARCHIVE_DIR, '../..');
const WRANGLER_CONFIG = path.join(ARCHIVE_DIR, 'wrangler.jsonc');
const MIGRATIONS_DIR = path.join(ARCHIVE_DIR, 'migrations');

/** How long a boot may take before it is a failure, not a slow machine. */
const READY_TIMEOUT_MS = 60_000;
/** How long `wrangler dev` gets to honour SIGTERM before the group is killed. */
const TERM_GRACE_MS = 10_000;
/** How long a just-signalled process group may take to disappear from the table. */
const VANISH_GRACE_MS = 5_000;

interface DoorConfig {
  readonly port: number;
  readonly d1Binding: string | undefined;
  readonly r2Bucket: string | undefined;
}

interface RawWranglerConfig {
  dev?: { port?: number };
  d1_databases?: Array<{ binding?: string }>;
  r2_buckets?: Array<{ bucket_name?: string }>;
}

interface LocalArchive {
  /** The directory `wrangler dev --persist-to` writes local D1 and R2 into. */
  readonly persistTo: string;
  /** Removes the directory. Idempotent. */
  readonly dispose: () => void;
}

export type DoorOwnershipErrorCode = 'UNSUPPORTED_EXCLUSIVE_OWNERSHIP' | 'CHECKED_TEARDOWN_FAILED';

export interface StartDoorOptions {
  readonly persistTo?: string;
  /**
   * When `true` (or when `HOLO_DOOR_EXCLUSIVE=1` is set), fails closed before
   * any directory, pidfile, port probe, spawn, or HTTP request because this
   * repository has no enforceable exclusive ownership primitive for fixed port
   * `8791`.
   */
  readonly exclusive?: boolean;
}

export interface DoorClosureReceipt {
  readonly pgid: number;
  readonly closed: boolean;
  readonly groupGone: boolean;
  readonly pidfileRemoved: boolean;
  readonly persistDirDisposed: boolean;
  readonly error?: string;
}

export class DoorOwnershipError extends Error {
  readonly code: DoorOwnershipErrorCode;
  readonly missingGuarantees: readonly string[];
  readonly receipt?: DoorClosureReceipt;
  readonly doorLogs?: string;
  readonly teardownFailed: boolean;

  constructor(
    code: DoorOwnershipErrorCode,
    message: string,
    missingGuarantees: readonly string[] = [],
    options: {
      readonly receipt?: DoorClosureReceipt;
      readonly doorLogs?: string;
      readonly teardownFailed?: boolean;
      readonly cause?: unknown;
    } = {}
  ) {
    super(message, options.cause !== undefined ? { cause: options.cause } : undefined);
    this.name = 'DoorOwnershipError';
    this.code = code;
    this.missingGuarantees = missingGuarantees;
    this.receipt = options.receipt;
    this.doorLogs = options.doorLogs;
    this.teardownFailed = options.teardownFailed ?? false;
  }
}

interface Door {
  /** The MCP endpoint of the door that answered, always ending in `/mcp`. */
  readonly url: string;
  /**
   * The state directory the door runs on. Empty when `DOOR_TARGET_URL` pointed
   * the harness at a deployed door, which owns no local state.
   */
  readonly persistTo: string;
  /** The Worker output captured so far. */
  readonly logs: () => string;
  /** Kills the process group and, when this door created its directory, removes it. */
  readonly stop: () => Promise<void>;
  /** Checked stop returning the closure receipt for local doors. */
  readonly stopChecked?: () => Promise<DoorClosureReceipt>;
}

interface CommandResult {
  readonly code: number;
  readonly stdout: string;
  readonly stderr: string;
}

interface RawAnswer {
  readonly status: number;
  readonly headers: Record<string, string>;
  readonly body: unknown;
  readonly text: string;
}

interface R2ObjectRead {
  readonly key: string;
  readonly found: boolean;
  readonly bytes: Uint8Array;
  readonly output: string;
}

/**
 * `wrangler.jsonc` is JSONC. The package keeps its comments on their own lines
 * and never uses block comments, so dropping `//`-prefixed lines and trailing
 * commas is enough to parse it — the `https://` inside a var value survives.
 */
function readDoorConfig(): DoorConfig {
  const raw = readFileSync(WRANGLER_CONFIG, 'utf8');
  const stripped = raw
    .split('\n')
    .filter((line) => !line.trimStart().startsWith('//'))
    .join('\n')
    .replace(/,(\s*[}\]])/g, '$1');
  const config = JSON.parse(stripped) as RawWranglerConfig;
  const port = config.dev?.port;
  if (typeof port !== 'number') {
    throw new Error(`${WRANGLER_CONFIG} must name dev.port`);
  }
  return {
    port,
    d1Binding: config.d1_databases?.[0]?.binding,
    r2Bucket: config.r2_buckets?.[0]?.bucket_name,
  };
}

/**
 * The pinned wrangler: the package's own install when it has one, the
 * workspace-hoisted binary otherwise. Either way it is the version that ran.
 */
function wranglerBin(): string {
  const local = path.join(ARCHIVE_DIR, 'node_modules', '.bin', 'wrangler');
  return existsSync(local) ? local : path.join(REPO_ROOT, 'node_modules', '.bin', 'wrangler');
}

/** Runs one real command from an argv array and returns its streams, never throwing. */
function run(file: string, args: readonly string[], cwd: string): Promise<CommandResult> {
  return new Promise((resolve) => {
    const child = spawn(file, [...args], {
      cwd,
      env: { ...process.env, CI: '1', WRANGLER_SEND_METRICS: 'false' },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    child.stdout?.setEncoding('utf8');
    child.stderr?.setEncoding('utf8');
    child.stdout?.on('data', (chunk: string) => {
      stdout += chunk;
    });
    child.stderr?.on('data', (chunk: string) => {
      stderr += chunk;
    });
    child.on('error', (error) => {
      resolve({ code: -1, stdout, stderr: `${stderr}${error.message}` });
    });
    child.on('close', (code) => {
      resolve({ code: code ?? -1, stdout, stderr });
    });
  });
}

const delay = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

/** Polls `predicate` until it holds or the budget runs out; returns its last value. */
async function until(predicate: () => boolean, timeoutMs: number): Promise<boolean> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (predicate()) return true;
    await delay(100);
  }
  return predicate();
}

/**
 * Parses a positive safe-integer process-group id strictly greater than 1.
 * Rejects `0` (current process group), `1` (init / all processes), negative
 * numbers, overflow values and malformed strings.
 */
export function parseProcessGroupId(raw: string): number | null {
  const value = raw.trim();
  if (!/^\d+$/.test(value)) return null;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed > 1 ? parsed : null;
}

/**
 * Resolves opt-in exclusive door ownership mode from explicit options or
 * `HOLO_DOOR_EXCLUSIVE`. Default callers keep existing behavior; any
 * unrecognized non-empty `HOLO_DOOR_EXCLUSIVE` value fails closed.
 */
export function resolveExclusiveDoorOption(
  explicit?: boolean,
  envValue: string | undefined = process.env.HOLO_DOOR_EXCLUSIVE
): boolean {
  if (explicit === false) return false;
  if (explicit === true) return true;
  if (envValue === undefined) return false;
  const normalized = envValue.trim().toLowerCase();
  if (normalized === '' || normalized === '0' || normalized === 'false') return false;
  if (normalized === '1' || normalized === 'true' || normalized === 'exclusive') return true;
  throw new DoorOwnershipError(
    'UNSUPPORTED_EXCLUSIVE_OWNERSHIP',
    `refusing archive door startup: unsupported HOLO_DOOR_EXCLUSIVE value '${envValue}'`,
    [`unsupported HOLO_DOOR_EXCLUSIVE value '${envValue}'`]
  );
}

/**
 * Always fails closed when exclusive local ownership is requested: no
 * enforceable exclusive ownership primitive exists for fixed host port `8791`.
 */
export function refuseUnsupportedExclusiveOwnership(
  configuredPort: number,
  targetUrl?: string
): never {
  const missing: string[] = [];
  if (targetUrl !== undefined && targetUrl !== '') {
    missing.push('local-only exclusive fixture target (DOOR_TARGET_URL must be unset)');
  }
  missing.push(
    `enforceable exclusive endpoint isolation for fixed loopback port 127.0.0.1:${configuredPort} (packages/archive/wrangler.jsonc and packages/platform/src/cli/commands/clients.ts:doorUrl hard-wire port ${configuredPort}; no isolated network namespace, kernel port reservation, or inherited-socket FD handoff to wrangler dev)`,
    'owner-bound isolated Wrangler inspector port containment',
    'kernel-verified generation-bound process-group identity preventing cleanup on reused PID/PGID',
    'child-bound endpoint ownership verification beyond a stdout ready line or generic HTTP status'
  );
  throw new DoorOwnershipError(
    'UNSUPPORTED_EXCLUSIVE_OWNERSHIP',
    `refusing exclusive archive door startup on 127.0.0.1:${configuredPort}; missing required ownership guarantees: ${missing.join('; ')}`,
    missing
  );
}

export type DoorStartupPlan =
  | { readonly mode: 'remote'; readonly url: string }
  | { readonly mode: 'legacy'; readonly port: number };

/**
 * Pure pre-startup admission planner for `startDoor()`.
 * Refuses exclusive ownership fail-closed BEFORE any directory creation,
 * pidfile read, stale-group kill, port availability probe, spawn, or HTTP call.
 */
export function planDoorStartup(
  options: StartDoorOptions,
  configuredPort: number,
  env: { readonly targetUrl?: string; readonly exclusive?: string } = {
    targetUrl: process.env.DOOR_TARGET_URL,
    exclusive: process.env.HOLO_DOOR_EXCLUSIVE,
  }
): DoorStartupPlan {
  const exclusiveRequested = resolveExclusiveDoorOption(options.exclusive, env.exclusive);
  if (exclusiveRequested) {
    refuseUnsupportedExclusiveOwnership(configuredPort, env.targetUrl);
  }
  if (env.targetUrl !== undefined && env.targetUrl !== '') {
    return { mode: 'remote', url: env.targetUrl };
  }
  return { mode: 'legacy', port: configuredPort };
}

/**
 * Fail-closed exclusive door gate against the configured dev port.
 * Refuses before any database, archive, pidfile, port probe, or spawn work.
 */
export function assertExclusiveDoorSupport(
  env: { readonly targetUrl?: string } = { targetUrl: process.env.DOOR_TARGET_URL }
): never {
  const { port } = readDoorConfig();
  refuseUnsupportedExclusiveOwnership(port, env.targetUrl);
}

export interface DoorBootDiagnostics {
  readonly receipt?: DoorClosureReceipt;
  readonly doorLogs?: string;
  readonly teardownFailed: boolean;
}

const bootDiagnosticsByError = new WeakMap<object, DoorBootDiagnostics>();

/**
 * Reads teardown diagnostics attached to a boot failure error — covering BOTH
 * `DoorOwnershipError` (failed teardown) and plain boot errors whose checked
 * teardown succeeded cleanly (stored out-of-band without mutating the error).
 */
export function readDoorBootDiagnostics(error: unknown): DoorBootDiagnostics | undefined {
  if (error instanceof DoorOwnershipError) {
    return {
      receipt: error.receipt,
      doorLogs: error.doorLogs,
      teardownFailed: error.teardownFailed,
    };
  }
  if (typeof error === 'object' && error !== null) {
    return bootDiagnosticsByError.get(error);
  }
  return undefined;
}

/**
 * Runs checked teardown after a failed door boot without losing either the
 * original boot error or boot/teardown diagnostics (receipt, logs, teardownFailed).
 */
export async function handleDoorBootFailure(
  bootError: unknown,
  stopChecked: () => Promise<DoorClosureReceipt>,
  getLogs: () => string
): Promise<never> {
  try {
    const receipt = await stopChecked();
    if (typeof bootError === 'object' && bootError !== null) {
      bootDiagnosticsByError.set(bootError, {
        receipt,
        doorLogs: getLogs(),
        teardownFailed: false,
      });
    }
  } catch (teardownError) {
    const receipt = teardownError instanceof DoorOwnershipError ? teardownError.receipt : undefined;
    const bootMsg = bootError instanceof Error ? bootError.message : String(bootError);
    const stopMsg = teardownError instanceof Error ? teardownError.message : String(teardownError);
    throw new DoorOwnershipError(
      'CHECKED_TEARDOWN_FAILED',
      `door boot failed (${bootMsg}); teardown also failed (${stopMsg})`,
      teardownError instanceof DoorOwnershipError ? teardownError.missingGuarantees : [],
      {
        receipt,
        doorLogs: getLogs(),
        teardownFailed: true,
        cause: new AggregateError(
          [bootError, teardownError],
          `door boot and teardown both failed: ${bootMsg}; ${stopMsg}`
        ),
      }
    );
  }
  throw bootError;
}

/** The pidfile that records the process group of the door on `port`. */
function pidfileFor(port: number): string {
  return path.join(tmpdir(), `holocron-archive-door-${port}.pid`);
}

function readPidfile(pidfile: string): number | null {
  if (!existsSync(pidfile)) return null;
  return parseProcessGroupId(readFileSync(pidfile, 'utf8'));
}

/**
 * Removes `pidfile` only when it still records `group`, and returns whether the
 * pidfile is actually observed absent afterward (or `false` if another group
 * owns it or unlink fails leaving the file in place).
 */
export function removeOwnedPidfile(
  pidfile: string,
  group: number,
  ops: {
    readonly exists?: (p: string) => boolean;
    readonly read?: (p: string) => string;
    readonly unlink?: (p: string) => void;
  } = {}
): boolean {
  const exists = ops.exists ?? existsSync;
  const read = ops.read ?? ((p: string) => readFileSync(p, 'utf8'));
  const unlink = ops.unlink ?? unlinkSync;
  if (!exists(pidfile)) return true;
  let recorded: number | null = null;
  try {
    recorded = parseProcessGroupId(read(pidfile));
  } catch {
    return false;
  }
  if (recorded !== group) return false;
  try {
    unlink(pidfile);
  } catch {
    // Check actual filesystem state below rather than assuming removal.
  }
  return !exists(pidfile);
}

/** Removes the pidfile only when it still records `group`, returning observed absence. */
function forgetPidfile(pidfile: string, group: number): boolean {
  return removeOwnedPidfile(pidfile, group);
}

/**
 * Probes process-group liveness via signal 0. Only `ESRCH` proves the process
 * group is gone; `EPERM` means a process group still exists (permission denied),
 * and any other unexpected error returns `'unknown'` rather than `'gone'`.
 */
export function probeGroupLiveness(
  group: number,
  killFn: (pid: number, signal: 0) => void = (pid, sig) => process.kill(pid, sig)
): 'alive' | 'gone' | 'unknown' {
  if (!Number.isSafeInteger(group) || group <= 1) return 'unknown';
  try {
    killFn(-group, 0);
    return 'alive';
  } catch (error) {
    const code = (error as NodeJS.ErrnoException | undefined)?.code;
    if (code === 'ESRCH') return 'gone';
    if (code === 'EPERM') return 'alive';
    return 'unknown';
  }
}

/** True unless signal-0 probing proves the process group is gone (`ESRCH`). */
function groupIsAlive(group: number): boolean {
  if (!Number.isSafeInteger(group) || group <= 1) return false;
  return probeGroupLiveness(group) !== 'gone';
}

/**
 * Builds the process-exit cleanup handler for a local door. After a failed
 * checked stop (`markTeardownFailed()`), exit cleanup still attempts SIGKILL
 * against the group but preserves the pidfile and any harness-owned state dir.
 */
export function createDoorExitCleanup(params: {
  readonly group: number;
  readonly isAlive: (group: number) => boolean;
  readonly killGroupSigkill: (group: number) => void;
  readonly removePidfile: () => boolean;
  readonly disposeOwned?: () => void;
}): { readonly cleanup: () => void; readonly markTeardownFailed: () => void } {
  let preserveStateOnExit = false;
  return {
    markTeardownFailed: () => {
      preserveStateOnExit = true;
    },
    cleanup: () => {
      if (params.group > 1 && params.isAlive(params.group)) {
        try {
          params.killGroupSigkill(params.group);
        } catch {
          // Already gone or unable to signal.
        }
      }
      if (!preserveStateOnExit) {
        params.removePidfile();
        params.disposeOwned?.();
      }
    },
  };
}

/** SIGTERMs the group, then SIGKILLs it, and returns true only once it is gone. */
async function killGroup(group: number, graceMs = TERM_GRACE_MS): Promise<boolean> {
  if (!Number.isSafeInteger(group) || group <= 1) return false;
  if (!groupIsAlive(group)) return true;
  try {
    process.kill(-group, 'SIGTERM');
  } catch {
    // Exited between the probe and the signal.
  }
  if (await until(() => !groupIsAlive(group), graceMs)) return true;
  try {
    process.kill(-group, 'SIGKILL');
  } catch {
    // Exited between the probe and the signal.
  }
  return await until(() => !groupIsAlive(group), VANISH_GRACE_MS);
}

/**
 * True when something is listening on `port`. The probe binds the port itself
 * with SO_REUSEADDR (Node's default for a server), so a just-closed listener
 * does not read as taken.
 */
function portIsTaken(port: number): Promise<boolean> {
  return new Promise((resolve, reject) => {
    const probe = createServer();
    probe.unref();
    probe.once('error', (error: NodeJS.ErrnoException) => {
      if (error.code === 'EADDRINUSE') resolve(true);
      else reject(error);
    });
    probe.listen({ port }, () => {
      probe.close(() => resolve(false));
    });
  });
}

async function untilPortIsFree(port: number, timeoutMs: number): Promise<boolean> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (!(await portIsTaken(port))) return true;
    await delay(100);
  }
  return !(await portIsTaken(port));
}

// ── cleanup registry ──────────────────────────────────────────────────────
// A door must not outlive the process that booted it. `stop()` is the normal
// path; these are the paths a test cannot reach: a normal exit, a signal, and a
// boot that never became ready.
type Cleanup = () => void;
const liveCleanups = new Set<Cleanup>();
let lifecycleHooked = false;

function hookLifecycle(): void {
  if (lifecycleHooked) return;
  lifecycleHooked = true;
  const cleanAll = (): void => {
    for (const cleanup of liveCleanups) cleanup();
    liveCleanups.clear();
  };
  process.on('exit', cleanAll);
  for (const signal of ['SIGINT', 'SIGTERM'] as const) {
    const onSignal = (): void => {
      cleanAll();
      // Re-raise so the default handler still terminates the run; the cleanup
      // above already did its work.
      process.removeListener(signal, onSignal);
      process.kill(process.pid, signal);
    };
    process.on(signal, onSignal);
  }
}

/**
 * Creates a run-scoped local archive: a fresh directory under the OS temp
 * directory, with the package's D1 migrations applied to it when it has any.
 *
 * The result is the directory plus the one function that removes it. Callers
 * that hand the directory to `startDoor({ persistTo })` keep ownership of it:
 * `stop()` will not remove a directory it did not create.
 */
export async function createLocalArchive(): Promise<LocalArchive> {
  const persistTo = mkdtempSync(path.join(tmpdir(), 'holocron-archive-'));
  const dispose = (): void => {
    rmSync(persistTo, { recursive: true, force: true });
  };

  const migrations = existsSync(MIGRATIONS_DIR)
    ? readdirSync(MIGRATIONS_DIR).filter((name) => name.endsWith('.sql'))
    : [];
  if (migrations.length === 0) return { persistTo, dispose };

  const { d1Binding } = readDoorConfig();
  if (d1Binding === undefined) {
    dispose();
    throw new Error(
      `${WRANGLER_CONFIG} must name a D1 binding before ${migrations.length} migration(s) can be applied`
    );
  }
  const applied = await run(
    wranglerBin(),
    ['d1', 'migrations', 'apply', d1Binding, '--local', '--persist-to', persistTo],
    ARCHIVE_DIR
  );
  if (applied.code !== 0) {
    dispose();
    throw new Error(
      `wrangler d1 migrations apply ${d1Binding} --local --persist-to ${persistTo} exited ${applied.code}\n${applied.stdout}${applied.stderr}`
    );
  }
  return { persistTo, dispose };
}

/**
 * Polls one real HTTP request until the Worker answers. Any HTTP status counts
 * as ready — the scaffold answers 404 on every path it does not route — while a
 * connection error does not.
 */
async function untilHttpAnswer(
  origin: string,
  child: ChildProcess,
  logs: () => string,
  timeoutMs = READY_TIMEOUT_MS
): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (child.exitCode !== null || child.signalCode !== null) {
      const how =
        child.exitCode !== null ? `exit ${child.exitCode}` : `signal ${String(child.signalCode)}`;
      throw new Error(`wrangler dev ended (${how}) before it answered\n${logs()}`);
    }
    try {
      await fetch(origin, { signal: AbortSignal.timeout(2_000) });
      return;
    } catch {
      // Not listening yet.
    }
    await delay(250);
  }
  throw new Error(`wrangler dev did not answer on ${origin} within ${timeoutMs}ms\n${logs()}`);
}

/**
 * Boots the archive Worker with the real `wrangler dev` and returns the door
 * once it answers.
 *
 * With no `persistTo` it creates its own local archive and removes it on
 * `stop()`. With `persistTo` it runs on exactly that directory and leaves it in
 * place. With `DOOR_TARGET_URL` set it spawns nothing and returns that address,
 * so the same suite runs against a deployed door.
 *
 * With `exclusive: true` (or `HOLO_DOOR_EXCLUSIVE=1`), refuses fail-closed
 * before any directory, pidfile, port probe, spawn, or HTTP call.
 */
export async function startDoor(options: StartDoorOptions = {}): Promise<Door> {
  const configuredPort =
    process.env.DOOR_TARGET_URL &&
    options.exclusive === undefined &&
    !process.env.HOLO_DOOR_EXCLUSIVE
      ? 0
      : readDoorConfig().port;
  const plan = planDoorStartup(options, configuredPort);
  if (plan.mode === 'remote') {
    return { url: plan.url, persistTo: '', logs: () => '', stop: async () => {} };
  }

  const { port } = plan;
  let owned: LocalArchive | undefined;
  let persistTo = options.persistTo;
  if (persistTo === undefined) {
    owned = await createLocalArchive();
    persistTo = owned.persistTo;
  }

  // A harness killed with SIGKILL ran no cleanup: its group still holds the
  // port. Kill the group THIS pidfile records, and nothing else.
  const pidfile = pidfileFor(port);
  const recorded = readPidfile(pidfile);
  if (recorded !== null) {
    await killGroup(recorded);
  }
  if (!(await untilPortIsFree(port, VANISH_GRACE_MS))) {
    if (owned !== undefined) owned.dispose();
    throw new Error(
      `port ${port} is held by a process this harness did not start (its pidfile records ${String(recorded)}); refusing to kill it`
    );
  }

  // `wrangler.jsonc` sets `vars.DOOR_MODE` to `read-only` at the top level,
  // because the documented production deploy (`npx wrangler deploy`) reads
  // that block and production must answer ARCHIVE_READ_ONLY until the cutover.
  // This boot inherits those same vars, so without an override every node-pool
  // write here would be refused. `--var` merges: it replaces `DOOR_MODE` and
  // leaves `DOOR_URL` and `PUBLIC_DOCS_ORIGIN` as the config states them.
  // `live` is not a mode the code tests for — matching `READ_ONLY_MODE` in
  // `src/door/admission.ts`, any value other than `read-only` (and an absent
  // var) leaves the door live; naming it `live` states the intent instead of
  // resting that result on a typo. The lock itself is proven where it is
  // enforced: the workerd lane's CFW-007 proof passes `DOOR_MODE: 'read-only'`
  // through the real handler.
  const child = spawn(
    wranglerBin(),
    ['dev', '--port', String(port), '--persist-to', persistTo, '--var', 'DOOR_MODE:live'],
    {
      cwd: ARCHIVE_DIR,
      detached: true,
      env: { ...process.env, CI: '1', WRANGLER_SEND_METRICS: 'false' },
      stdio: ['ignore', 'pipe', 'pipe'],
    }
  );

  const group = child.pid;
  if (group === undefined) {
    if (owned !== undefined) owned.dispose();
    throw new Error('wrangler dev did not report a pid');
  }

  let output = '';
  const capture = (chunk: string): void => {
    output += chunk;
  };
  child.stdout?.setEncoding('utf8');
  child.stderr?.setEncoding('utf8');
  child.stdout?.on('data', capture);
  child.stderr?.on('data', capture);

  // Written before readiness, so a SIGKILL at any point after this line is
  // recoverable by the next startDoor().
  writeFileSync(pidfile, String(group), 'utf8');

  const exitCleanup = createDoorExitCleanup({
    group,
    isAlive: groupIsAlive,
    killGroupSigkill: (targetGroup) => {
      process.kill(-targetGroup, 'SIGKILL');
    },
    removePidfile: () => forgetPidfile(pidfile, group),
    disposeOwned: owned !== undefined ? () => owned.dispose() : undefined,
  });
  hookLifecycle();
  liveCleanups.add(exitCleanup.cleanup);

  let closedReceipt: DoorClosureReceipt | null = null;
  const stopChecked = async (): Promise<DoorClosureReceipt> => {
    if (closedReceipt !== null) return closedReceipt;
    const gone = await killGroup(group);
    if (!gone) {
      exitCleanup.markTeardownFailed();
      const receipt: DoorClosureReceipt = {
        pgid: group,
        closed: false,
        groupGone: false,
        pidfileRemoved: false,
        persistDirDisposed: false,
        error: `wrangler dev process group ${group} survived SIGKILL grace`,
      };
      throw new DoorOwnershipError(
        'CHECKED_TEARDOWN_FAILED',
        `wrangler dev process group ${group} survived SIGKILL grace; preserving state and cleanup hook`,
        [`process group ${group} still alive after SIGKILL`],
        { receipt, doorLogs: output, teardownFailed: true }
      );
    }
    liveCleanups.delete(exitCleanup.cleanup);
    const pidfileRemoved = forgetPidfile(pidfile, group);
    let persistDirDisposed = false;
    if (owned !== undefined) {
      owned.dispose();
      persistDirDisposed = true;
    }
    closedReceipt = {
      pgid: group,
      closed: true,
      groupGone: true,
      pidfileRemoved,
      persistDirDisposed,
    };
    return closedReceipt;
  };

  const stop = async (): Promise<void> => {
    await stopChecked();
  };

  const logs = (): string => output;
  try {
    await untilHttpAnswer(`http://127.0.0.1:${port}/`, child, logs);
  } catch (error) {
    await handleDoorBootFailure(error, stopChecked, logs);
  }

  return { url: `http://127.0.0.1:${port}/mcp`, persistTo, logs, stop, stopChecked };
}

/**
 * Connects the official MCP client to `url` over Streamable HTTP, presenting
 * `key` as a bearer token. The caller closes it with `client.close()`.
 */
export async function connectClient(url: string, key: string): Promise<Client> {
  const transport = new StreamableHTTPClientTransport(new URL(url), {
    requestInit: { headers: { authorization: `Bearer ${key}` } },
  });
  const client = new Client({ name: 'holocron-archive-door-contract', version: '0.0.0' });
  await client.connect(transport);
  return client;
}

/**
 * POSTs one JSON body to `url` and returns the raw status, headers and parsed
 * body, so a proof can assert what the door actually answered instead of what a
 * client library chose to surface.
 */
export async function rawPost(url: string, key: string | null, body: unknown): Promise<RawAnswer> {
  const headers: Record<string, string> = {
    'content-type': 'application/json',
    accept: 'application/json, text/event-stream',
  };
  if (key !== null && key !== '') headers.authorization = `Bearer ${key}`;

  const answer = await fetch(url, { method: 'POST', headers, body: JSON.stringify(body) });
  const text = await answer.text();
  let parsed: unknown = text;
  try {
    parsed = JSON.parse(text) as unknown;
  } catch {
    // Not JSON: keep the text, which is what the door actually sent.
  }
  return { status: answer.status, headers: Object.fromEntries(answer.headers), body: parsed, text };
}

/**
 * Reads one object from the local R2 of `persistTo` with the real
 * `wrangler r2 object get --local`. `found` is false when the object is absent;
 * `output` carries the CLI's own words either way.
 */
export async function r2Object(persistTo: string, key: string): Promise<R2ObjectRead> {
  const { r2Bucket } = readDoorConfig();
  if (r2Bucket === undefined) {
    throw new Error(`${WRANGLER_CONFIG} must name an R2 bucket`);
  }
  const workDir = mkdtempSync(path.join(tmpdir(), 'holocron-archive-r2-'));
  const file = path.join(workDir, 'object');
  try {
    const read = await run(
      wranglerBin(),
      [
        'r2',
        'object',
        'get',
        `${r2Bucket}/${key}`,
        '--local',
        '--persist-to',
        persistTo,
        '--file',
        file,
      ],
      ARCHIVE_DIR
    );
    const found = read.code === 0 && existsSync(file);
    return {
      key,
      found,
      bytes: found ? new Uint8Array(readFileSync(file)) : new Uint8Array(),
      output: `${read.stdout}${read.stderr}`,
    };
  } finally {
    rmSync(workDir, { recursive: true, force: true });
  }
}
