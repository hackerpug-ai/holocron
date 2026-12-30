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

export type DoorOwnershipErrorCode =
  | 'UNSUPPORTED_EXCLUSIVE_OWNERSHIP'
  | 'INVALID_READY_RECEIPT'
  | 'UNPROVEN_ENDPOINT'
  | 'REUSED_OR_UNKNOWN_IDENTITY'
  | 'CHECKED_TEARDOWN_FAILED';

export type EnforceableIsolationKind =
  | 'isolated-network-namespace'
  | 'kernel-port-reservation'
  | 'inherited-socket-fd';

export interface ProcessIdentityHandle {
  readonly pid: number;
  readonly pgid: number;
  readonly birthId: string;
}

export type ProcessIdentityState = 'owned-alive' | 'exited' | 'reused' | 'unknown';

export interface EndpointOwnershipProof {
  readonly verified: boolean;
  readonly origin: string;
  readonly inspectorPort: number;
  readonly ownerPid: number;
  readonly ownerPgid: number;
  readonly birthId: string;
  readonly detail?: string;
}

export interface ExclusiveDoorMechanism {
  readonly isolation: EnforceableIsolationKind | string;
  readonly isolationId: string;
  readonly host: string;
  readonly port: number;
  readonly inspectorPort: number;
  readonly captureProcessIdentity: (pid: number) => ProcessIdentityHandle;
  readonly verifyProcessIdentity: (identity: ProcessIdentityHandle) => ProcessIdentityState;
  readonly verifyBoundEndpoint: (params: {
    readonly expectedOrigin: string;
    readonly inspectorPort: number;
    readonly identity: ProcessIdentityHandle;
    readonly readyLine: string;
  }) => Promise<EndpointOwnershipProof> | EndpointOwnershipProof;
  readonly releaseContainment: (
    identity: ProcessIdentityHandle
  ) => Promise<{ readonly released: boolean; readonly detail?: string }>;
}

export interface ExclusiveDoorConfig {
  readonly mechanism?: Partial<ExclusiveDoorMechanism>;
  readonly readyTimeoutMs?: number;
  readonly termGraceMs?: number;
  readonly vanishGraceMs?: number;
}

export interface StartDoorOptions {
  readonly persistTo?: string;
  /**
   * Opt-in fail-closed exclusive ownership mode (M-431 / F1).
   * Omits stale-pidfile recovery, bind-and-close port availability probes, and
   * unowned HTTP readiness fetches; refuses before startup unless a complete
   * enforceable exclusive mechanism is provided.
   */
  readonly exclusive?: ExclusiveDoorConfig | boolean;
}

export interface DoorOwnershipReceipt {
  readonly isolation: EnforceableIsolationKind;
  readonly isolationId: string;
  readonly host: '127.0.0.1';
  readonly port: number;
  readonly inspectorPort: number;
  readonly identity: ProcessIdentityHandle;
  readonly readyLine: string;
  readonly endpointProof: EndpointOwnershipProof;
}

export interface DoorClosureReceipt {
  readonly pid: number;
  readonly pgid: number;
  readonly birthId: string;
  readonly closed: boolean;
  readonly childExited: boolean;
  readonly exitCode: number | null;
  readonly signalCode: NodeJS.Signals | null;
  readonly groupGone: boolean;
  readonly logsDrained: boolean;
  readonly containmentReleased: boolean;
  readonly persistDirDisposed: boolean;
  readonly identityStateAtStop: ProcessIdentityState;
  readonly refusedSignalReason?: string;
  readonly error?: string;
}

export class DoorOwnershipError extends Error {
  readonly code: DoorOwnershipErrorCode;
  readonly missingGuarantees: readonly string[];
  readonly receipt?: DoorClosureReceipt;

  constructor(
    code: DoorOwnershipErrorCode,
    message: string,
    missingGuarantees: readonly string[] = [],
    receipt?: DoorClosureReceipt
  ) {
    super(message);
    this.name = 'DoorOwnershipError';
    this.code = code;
    this.missingGuarantees = missingGuarantees;
    this.receipt = receipt;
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
  /** Checked stop returning the closure receipt (present in exclusive mode). */
  readonly stopChecked?: () => Promise<DoorClosureReceipt>;
  /** Verified ownership receipt (present when booted in exclusive mode). */
  readonly ownership?: DoorOwnershipReceipt;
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

const ENFORCEABLE_ISOLATION_KINDS = new Set<string>([
  'isolated-network-namespace',
  'kernel-port-reservation',
  'inherited-socket-fd',
]);

function isValidPort(port: unknown): port is number {
  return typeof port === 'number' && Number.isInteger(port) && port >= 1 && port <= 65535;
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
 * `HOLO_DOOR_EXCLUSIVE`. Default callers without opt-in keep existing behavior.
 * Any unrecognized non-empty `HOLO_DOOR_EXCLUSIVE` value fails closed.
 */
export function resolveExclusiveDoorOption(
  explicit?: ExclusiveDoorConfig | boolean,
  envValue: string | undefined = process.env.HOLO_DOOR_EXCLUSIVE
): ExclusiveDoorConfig | undefined {
  if (explicit === false) return undefined;
  if (explicit === true) return {};
  if (explicit !== undefined) return explicit;
  if (envValue === undefined) return undefined;
  const normalized = envValue.trim().toLowerCase();
  if (normalized === '' || normalized === '0' || normalized === 'false') return undefined;
  if (normalized === '1' || normalized === 'true' || normalized === 'exclusive') return {};
  throw new DoorOwnershipError(
    'UNSUPPORTED_EXCLUSIVE_OWNERSHIP',
    `refusing archive door startup: unsupported HOLO_DOOR_EXCLUSIVE value '${envValue}'`,
    [`unsupported HOLO_DOOR_EXCLUSIVE value '${envValue}'`]
  );
}

/**
 * Fail-closed admission check for exclusive archive door ownership.
 * Refuses before spawn unless an enforceable isolation mechanism, explicit
 * loopback host/port, distinct owner-bound inspector port, generation-bound
 * process identity verifier, bound-endpoint proof verifier, and containment
 * release hook are all provided. Weak claims (stdout ready line, private
 * TMPDIR, PID group, quiet window, scheduler promise, port probe, pidfile)
 * are always rejected.
 */
export function validateExclusiveDoorOwnership(
  config: ExclusiveDoorConfig,
  configuredPort: number
): ExclusiveDoorMechanism {
  const missing: string[] = [];
  const mechanism = config.mechanism;

  if (!mechanism) {
    missing.push(
      `enforceable exclusive endpoint isolation for fixed loopback port 127.0.0.1:${configuredPort} (packages/archive/wrangler.jsonc and packages/platform/src/cli/commands/clients.ts:doorUrl hard-wire port ${configuredPort}; no isolated network namespace, kernel port reservation, or inherited-socket FD handoff to wrangler dev)`,
      'owner-bound isolated Wrangler inspector port containment',
      'generation-bound process identity verification (preventing reused PID/PGID cleanup)',
      'child-bound bound-endpoint ownership verification beyond a stdout ready line',
      'endpoint containment release verification through final close'
    );
  } else {
    if (
      typeof mechanism.isolation !== 'string' ||
      !ENFORCEABLE_ISOLATION_KINDS.has(mechanism.isolation)
    ) {
      missing.push(
        `enforceable exclusive endpoint isolation (rejected non-enforceable claim '${String(mechanism.isolation ?? 'none')}'; a stdout ready line, private TMPDIR, PID group, quiet window, scheduler promise, pidfile, or port probe does not prove exclusive ownership of 127.0.0.1:${configuredPort})`
      );
    }
    if (typeof mechanism.isolationId !== 'string' || mechanism.isolationId.trim() === '') {
      missing.push('non-empty isolationId identifying the owned endpoint isolation boundary');
    }
    if (mechanism.host !== '127.0.0.1') {
      missing.push(
        `explicit IPv4 loopback host '127.0.0.1' (received '${String(mechanism.host ?? '')}')`
      );
    }
    if (!isValidPort(mechanism.port)) {
      missing.push(`valid explicit owned HTTP port (received '${String(mechanism.port)}')`);
    }
    if (!isValidPort(mechanism.inspectorPort) || mechanism.inspectorPort === mechanism.port) {
      missing.push(
        `distinct owner-bound Wrangler inspector port (received '${String(mechanism.inspectorPort)}')`
      );
    }
    if (typeof mechanism.captureProcessIdentity !== 'function') {
      missing.push('generation-bound process identity capture (captureProcessIdentity)');
    }
    if (typeof mechanism.verifyProcessIdentity !== 'function') {
      missing.push(
        'generation-bound process identity verification (verifyProcessIdentity) to prevent cleanup on reused PID/PGID'
      );
    }
    if (typeof mechanism.verifyBoundEndpoint !== 'function') {
      missing.push(
        'child-bound bound-endpoint ownership verification (verifyBoundEndpoint) beyond a stdout ready line'
      );
    }
    if (typeof mechanism.releaseContainment !== 'function') {
      missing.push('endpoint containment release hook (releaseContainment) enforced through close');
    }
  }

  if (missing.length > 0) {
    throw new DoorOwnershipError(
      'UNSUPPORTED_EXCLUSIVE_OWNERSHIP',
      `refusing exclusive archive door startup on 127.0.0.1:${configuredPort}; missing required ownership guarantees: ${missing.join('; ')}`,
      missing
    );
  }

  return mechanism as ExclusiveDoorMechanism;
}

export type DoorStartupPlan =
  | { readonly mode: 'remote'; readonly url: string }
  | {
      readonly mode: 'exclusive';
      readonly config: ExclusiveDoorConfig;
      readonly mechanism: ExclusiveDoorMechanism;
    }
  | { readonly mode: 'legacy'; readonly port: number };

/**
 * Pure pre-startup admission planner for `startDoor()`.
 * Evaluates exclusive ownership fail-closed BEFORE any directory creation,
 * pidfile read, stale-group kill, port probe, spawn, or HTTP request.
 */
export function planDoorStartup(
  options: StartDoorOptions,
  configuredPort: number,
  env: { readonly targetUrl?: string; readonly exclusive?: string } = {
    targetUrl: process.env.DOOR_TARGET_URL,
    exclusive: process.env.HOLO_DOOR_EXCLUSIVE,
  }
): DoorStartupPlan {
  const exclusiveConfig = resolveExclusiveDoorOption(options.exclusive, env.exclusive);
  if (env.targetUrl !== undefined && env.targetUrl !== '') {
    if (exclusiveConfig !== undefined) {
      throw new DoorOwnershipError(
        'UNSUPPORTED_EXCLUSIVE_OWNERSHIP',
        'refusing exclusive local archive door startup while DOOR_TARGET_URL is set',
        ['local-only exclusive fixture target (DOOR_TARGET_URL must be unset)']
      );
    }
    return { mode: 'remote', url: env.targetUrl };
  }
  if (exclusiveConfig !== undefined) {
    return {
      mode: 'exclusive',
      config: exclusiveConfig,
      mechanism: validateExclusiveDoorOwnership(exclusiveConfig, configuredPort),
    };
  }
  return { mode: 'legacy', port: configuredPort };
}

/**
 * Validates exclusive archive door ownership against the configured dev port
 * without starting any process, probing any port, or touching any pidfile.
 */
export function assertExclusiveDoorSupport(
  config: ExclusiveDoorConfig = {},
  env: { readonly targetUrl?: string } = { targetUrl: process.env.DOOR_TARGET_URL }
): ExclusiveDoorMechanism {
  const { port } = readDoorConfig();
  const plan = planDoorStartup({ exclusive: config }, port, {
    targetUrl: env.targetUrl,
    exclusive: undefined,
  });
  if (plan.mode !== 'exclusive') {
    throw new DoorOwnershipError(
      'UNSUPPORTED_EXCLUSIVE_OWNERSHIP',
      'exclusive door mode unexpectedly resolved to non-exclusive startup',
      ['exclusive door startup plan']
    );
  }
  return plan.mechanism;
}
/** Explicit loopback + owner-bound inspector argv for exclusive wrangler dev boot. */
export function buildExclusiveWranglerArgs(
  persistTo: string,
  mechanism: Pick<ExclusiveDoorMechanism, 'host' | 'port' | 'inspectorPort'>
): readonly string[] {
  return [
    'dev',
    '--ip',
    mechanism.host,
    '--port',
    String(mechanism.port),
    '--inspector-port',
    String(mechanism.inspectorPort),
    '--persist-to',
    persistTo,
    '--var',
    'DOOR_MODE:live',
  ];
}

export interface ParsedReadyOrigin {
  readonly line: string;
  readonly origin: string;
  readonly host: string;
  readonly port: number;
}

function stripAnsi(text: string): string {
  const esc = String.fromCharCode(27);
  if (!text.includes(esc)) return text;
  let result = '';
  let i = 0;
  while (i < text.length) {
    if (text[i] === esc && text[i + 1] === '[') {
      i += 2;
      while (i < text.length && text[i] !== 'm') i += 1;
      i += 1;
      continue;
    }
    result += text[i] ?? '';
    i += 1;
  }
  return result;
}

/**
 * Extracts a `Ready on <url>` bind receipt line from wrangler output without
 * making any network request.
 */
export function parseWranglerReadyOrigin(output: string): ParsedReadyOrigin | null {
  for (const rawLine of stripAnsi(output).split(/\r?\n/)) {
    const match = /\bReady on\s+(https?:\/\/[^\s]+)/.exec(rawLine);
    if (!match?.[1]) continue;
    let parsed: URL;
    try {
      parsed = new URL(match[1]);
    } catch {
      continue;
    }
    if (
      parsed.protocol !== 'http:' ||
      parsed.username !== '' ||
      parsed.password !== '' ||
      (parsed.pathname !== '' && parsed.pathname !== '/') ||
      parsed.search !== '' ||
      parsed.hash !== ''
    ) {
      continue;
    }
    const port = Number(parsed.port);
    if (!isValidPort(port)) continue;
    return {
      line: rawLine.trim(),
      origin: `http://${parsed.hostname}:${port}`,
      host: parsed.hostname,
      port,
    };
  }
  return null;
}

export interface ChildOutputStreamSource {
  readonly getOutput: () => string;
  readonly subscribeOutput: (listener: () => void) => () => void;
  readonly getExitState: () => {
    readonly exitCode: number | null;
    readonly signalCode: NodeJS.Signals | null;
  };
  readonly subscribeExit: (listener: () => void) => () => void;
}

export interface AwaitOwnedDoorReadyParams {
  readonly stream: ChildOutputStreamSource;
  readonly expectedPort: number;
  readonly inspectorPort: number;
  readonly identity: ProcessIdentityHandle;
  readonly verifyProcessIdentity: ExclusiveDoorMechanism['verifyProcessIdentity'];
  readonly verifyBoundEndpoint: ExclusiveDoorMechanism['verifyBoundEndpoint'];
  readonly timeoutMs?: number;
}

/**
 * Owned readiness: waits for the spawned child's own exact loopback bind
 * receipt with zero HTTP traffic, then verifies bound-endpoint ownership via
 * `verifyBoundEndpoint`. Never claims exclusivity or readiness from a ready
 * line alone, and never sends traffic to an unproven server.
 */
export async function awaitOwnedDoorReady(params: AwaitOwnedDoorReadyParams): Promise<{
  readonly readyLine: string;
  readonly origin: string;
  readonly endpointProof: EndpointOwnershipProof;
}> {
  const expectedOrigin = `http://127.0.0.1:${params.expectedPort}`;
  const timeoutMs = params.timeoutMs ?? READY_TIMEOUT_MS;

  const ready = await new Promise<ParsedReadyOrigin>((resolveReady, rejectReady) => {
    let settled = false;
    let unsubOut: (() => void) | undefined;
    let unsubExit: (() => void) | undefined;
    const timer = setTimeout(() => {
      finishError(
        new DoorOwnershipError(
          'INVALID_READY_RECEIPT',
          `wrangler dev did not emit an owned ready receipt for ${expectedOrigin} within ${timeoutMs}ms`,
          [`missing child-bound ready receipt for ${expectedOrigin}`]
        )
      );
    }, timeoutMs);

    const cleanup = (): void => {
      clearTimeout(timer);
      unsubOut?.();
      unsubExit?.();
    };

    const finishOk = (parsed: ParsedReadyOrigin): void => {
      if (settled) return;
      settled = true;
      cleanup();
      resolveReady(parsed);
    };

    const finishError = (error: DoorOwnershipError): void => {
      if (settled) return;
      settled = true;
      cleanup();
      rejectReady(error);
    };

    const inspect = (): void => {
      const exitState = params.stream.getExitState();
      if (exitState.exitCode !== null || exitState.signalCode !== null) {
        const how =
          exitState.exitCode !== null
            ? `exit ${exitState.exitCode}`
            : `signal ${String(exitState.signalCode)}`;
        finishError(
          new DoorOwnershipError(
            'INVALID_READY_RECEIPT',
            `wrangler dev ended (${how}) before emitting an owned ready receipt for ${expectedOrigin}`,
            [`child terminated (${how}) before binding ${expectedOrigin}`]
          )
        );
        return;
      }
      const parsed = parseWranglerReadyOrigin(params.stream.getOutput());
      if (parsed === null) return;
      if (parsed.host !== '127.0.0.1' || parsed.port !== params.expectedPort) {
        finishError(
          new DoorOwnershipError(
            'INVALID_READY_RECEIPT',
            `wrangler dev emitted ready receipt '${parsed.origin}', refusing mismatch with expected ${expectedOrigin}`,
            [`expected exact loopback origin ${expectedOrigin}, observed '${parsed.origin}'`]
          )
        );
        return;
      }
      finishOk(parsed);
    };

    unsubOut = params.stream.subscribeOutput(inspect);
    unsubExit = params.stream.subscribeExit(inspect);
    inspect();
  });

  const postReadyExit = params.stream.getExitState();
  if (postReadyExit.exitCode !== null || postReadyExit.signalCode !== null) {
    throw new DoorOwnershipError(
      'UNPROVEN_ENDPOINT',
      `wrangler dev exited before bound-endpoint ownership for ${expectedOrigin} was verified`,
      ['child exited before bound-endpoint ownership verification completed']
    );
  }

  const identityState = params.verifyProcessIdentity(params.identity);
  if (identityState !== 'owned-alive') {
    throw new DoorOwnershipError(
      'REUSED_OR_UNKNOWN_IDENTITY',
      `refusing readiness for ${expectedOrigin}: process identity state is '${identityState}'`,
      [`expected owned-alive process identity, observed '${identityState}'`]
    );
  }

  let proof: EndpointOwnershipProof;
  try {
    proof = await params.verifyBoundEndpoint({
      expectedOrigin,
      inspectorPort: params.inspectorPort,
      identity: params.identity,
      readyLine: ready.line,
    });
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new DoorOwnershipError(
      'UNPROVEN_ENDPOINT',
      `bound-endpoint ownership verification failed for ${expectedOrigin}: ${detail}`,
      [`verifyBoundEndpoint failed: ${detail}`]
    );
  }

  const mismatches: string[] = [];
  if (!proof || proof.verified !== true) {
    mismatches.push(
      `endpoint ownership proof returned verified=${String(proof?.verified)}${proof?.detail ? ` (${proof.detail})` : ''}`
    );
  }
  if (proof?.origin !== expectedOrigin) {
    mismatches.push(`proof origin '${String(proof?.origin)}' !== '${expectedOrigin}'`);
  }
  if (proof?.inspectorPort !== params.inspectorPort) {
    mismatches.push(
      `proof inspectorPort '${String(proof?.inspectorPort)}' !== '${params.inspectorPort}'`
    );
  }
  if (proof?.ownerPid !== params.identity.pid || proof?.ownerPgid !== params.identity.pgid) {
    mismatches.push(
      `proof owner (${String(proof?.ownerPid)}/${String(proof?.ownerPgid)}) !== child (${params.identity.pid}/${params.identity.pgid})`
    );
  }
  if (proof?.birthId !== params.identity.birthId) {
    mismatches.push('proof birthId does not match spawned child generation');
  }
  if (mismatches.length > 0) {
    throw new DoorOwnershipError(
      'UNPROVEN_ENDPOINT',
      `refusing readiness from ready line alone for ${expectedOrigin}: ${mismatches.join('; ')}`,
      mismatches
    );
  }

  return { readyLine: ready.line, origin: expectedOrigin, endpointProof: proof };
}

export interface StopExclusiveDoorParams {
  readonly identity: ProcessIdentityHandle;
  readonly verifyProcessIdentity: ExclusiveDoorMechanism['verifyProcessIdentity'];
  readonly sendSignal: (pgid: number, signal: NodeJS.Signals) => void;
  readonly waitChildClosed: () => Promise<{
    readonly exited: boolean;
    readonly exitCode: number | null;
    readonly signalCode: NodeJS.Signals | null;
  }>;
  readonly waitLogsDrained: () => Promise<boolean>;
  readonly releaseContainment: ExclusiveDoorMechanism['releaseContainment'];
  readonly removeLifecycleCleanup: () => void;
  readonly disposeOwnedPersistDir?: () => void;
  readonly ownsPersistTo: boolean;
  readonly termGraceMs?: number;
  readonly vanishGraceMs?: number;
  readonly pollIntervalMs?: number;
}

async function waitUntilNotOwnedAlive(
  verify: () => ProcessIdentityState,
  timeoutMs: number,
  pollIntervalMs: number
): Promise<ProcessIdentityState> {
  const deadline = Date.now() + timeoutMs;
  let state = verify();
  while (state === 'owned-alive' && Date.now() < deadline) {
    await delay(pollIntervalMs);
    state = verify();
  }
  return state;
}

/**
 * Identity-checked teardown for exclusive archive doors.
 * Never signals or deletes based on a reused or unknown identity, checks the
 * final vanish wait result, confirms child exit + log drain + containment
 * release before removing lifecycle hooks or disposing harness-owned state,
 * and preserves evidence on failure.
 */
export async function stopExclusiveDoor(
  params: StopExclusiveDoorParams
): Promise<DoorClosureReceipt> {
  const { identity } = params;
  const termGraceMs = params.termGraceMs ?? TERM_GRACE_MS;
  const vanishGraceMs = params.vanishGraceMs ?? VANISH_GRACE_MS;
  const pollIntervalMs = params.pollIntervalMs ?? 50;

  if (
    !Number.isSafeInteger(identity.pgid) ||
    identity.pgid <= 1 ||
    !Number.isSafeInteger(identity.pid) ||
    identity.pid <= 1 ||
    identity.birthId.trim() === ''
  ) {
    const receipt: DoorClosureReceipt = {
      pid: identity.pid,
      pgid: identity.pgid,
      birthId: identity.birthId,
      closed: false,
      childExited: false,
      exitCode: null,
      signalCode: null,
      groupGone: false,
      logsDrained: false,
      containmentReleased: false,
      persistDirDisposed: false,
      identityStateAtStop: 'unknown',
      refusedSignalReason: 'invalid process identity handle',
      error: 'invalid process identity handle',
    };
    throw new DoorOwnershipError(
      'REUSED_OR_UNKNOWN_IDENTITY',
      'refusing door teardown: invalid process identity handle',
      ['valid positive process identity handle (pid > 1, pgid > 1, birthId)'],
      receipt
    );
  }

  const initialState = params.verifyProcessIdentity(identity);
  if (initialState === 'reused' || initialState === 'unknown') {
    const receipt: DoorClosureReceipt = {
      pid: identity.pid,
      pgid: identity.pgid,
      birthId: identity.birthId,
      closed: false,
      childExited: false,
      exitCode: null,
      signalCode: null,
      groupGone: false,
      logsDrained: false,
      containmentReleased: false,
      persistDirDisposed: false,
      identityStateAtStop: initialState,
      refusedSignalReason: `identity state '${initialState}' before SIGTERM`,
      error: `refused to signal pgid ${identity.pgid}: identity state is '${initialState}'`,
    };
    throw new DoorOwnershipError(
      'REUSED_OR_UNKNOWN_IDENTITY',
      receipt.error ?? 'refused to signal reused or unknown identity',
      ['verified owned-alive process identity before signaling'],
      receipt
    );
  }

  let currentState: ProcessIdentityState = initialState;
  if (currentState === 'owned-alive') {
    try {
      params.sendSignal(identity.pgid, 'SIGTERM');
    } catch {
      // Process may have exited between identity check and signal.
    }
    currentState = await waitUntilNotOwnedAlive(
      () => params.verifyProcessIdentity(identity),
      termGraceMs,
      pollIntervalMs
    );
    if (currentState === 'reused' || currentState === 'unknown') {
      const receipt: DoorClosureReceipt = {
        pid: identity.pid,
        pgid: identity.pgid,
        birthId: identity.birthId,
        closed: false,
        childExited: false,
        exitCode: null,
        signalCode: null,
        groupGone: false,
        logsDrained: false,
        containmentReleased: false,
        persistDirDisposed: false,
        identityStateAtStop: currentState,
        refusedSignalReason: `identity state '${currentState}' before SIGKILL`,
        error: `refused to SIGKILL pgid ${identity.pgid}: identity became '${currentState}' after SIGTERM`,
      };
      throw new DoorOwnershipError(
        'REUSED_OR_UNKNOWN_IDENTITY',
        receipt.error ?? 'refused SIGKILL on reused or unknown identity',
        ['verified owned-alive process identity before SIGKILL'],
        receipt
      );
    }
    if (currentState === 'owned-alive') {
      try {
        params.sendSignal(identity.pgid, 'SIGKILL');
      } catch {
        // Process may have exited between identity check and SIGKILL.
      }
      currentState = await waitUntilNotOwnedAlive(
        () => params.verifyProcessIdentity(identity),
        vanishGraceMs,
        pollIntervalMs
      );
      if (currentState === 'reused' || currentState === 'unknown') {
        const receipt: DoorClosureReceipt = {
          pid: identity.pid,
          pgid: identity.pgid,
          birthId: identity.birthId,
          closed: false,
          childExited: false,
          exitCode: null,
          signalCode: null,
          groupGone: false,
          logsDrained: false,
          containmentReleased: false,
          persistDirDisposed: false,
          identityStateAtStop: currentState,
          refusedSignalReason: `identity state '${currentState}' after SIGKILL`,
          error: `process identity became '${currentState}' after SIGKILL`,
        };
        throw new DoorOwnershipError(
          'REUSED_OR_UNKNOWN_IDENTITY',
          receipt.error ?? 'identity became reused or unknown after SIGKILL',
          ['verified exited process identity after SIGKILL'],
          receipt
        );
      }
    }
  }

  const groupGone = currentState === 'exited';
  const childExit = groupGone
    ? await params.waitChildClosed()
    : { exited: false, exitCode: null, signalCode: null };
  const logsDrained = groupGone ? await params.waitLogsDrained() : false;

  let containmentReleased = false;
  let containmentDetail: string | undefined;
  try {
    const release = await params.releaseContainment(identity);
    containmentReleased = release.released === true;
    containmentDetail = release.detail;
  } catch (error) {
    containmentReleased = false;
    containmentDetail = error instanceof Error ? error.message : String(error);
  }

  const closed = groupGone && childExit.exited && logsDrained && containmentReleased;
  let persistDirDisposed = false;
  let disposeError: string | undefined;
  if (closed) {
    params.removeLifecycleCleanup();
    if (params.ownsPersistTo && params.disposeOwnedPersistDir) {
      try {
        params.disposeOwnedPersistDir();
        persistDirDisposed = true;
      } catch (error) {
        disposeError = error instanceof Error ? error.message : String(error);
      }
    }
  }

  const failures: string[] = [];
  if (!groupGone) failures.push(`process group ${identity.pgid} still alive (${currentState})`);
  if (!childExit.exited) failures.push('child close event not observed');
  if (!logsDrained) failures.push('child stdout/stderr logs did not drain');
  if (!containmentReleased) {
    failures.push(`endpoint containment release failed (${containmentDetail ?? 'released=false'})`);
  }
  if (disposeError !== undefined) {
    failures.push(`owned persistTo disposal failed (${disposeError})`);
  }

  const fullyClosed = closed && disposeError === undefined;
  const receipt: DoorClosureReceipt = {
    pid: identity.pid,
    pgid: identity.pgid,
    birthId: identity.birthId,
    closed: fullyClosed,
    childExited: childExit.exited,
    exitCode: childExit.exitCode,
    signalCode: childExit.signalCode,
    groupGone,
    logsDrained,
    containmentReleased,
    persistDirDisposed,
    identityStateAtStop: initialState,
    ...(failures.length > 0 ? { error: failures.join('; ') } : {}),
  };

  if (!fullyClosed) {
    throw new DoorOwnershipError(
      'CHECKED_TEARDOWN_FAILED',
      `exclusive archive door teardown failed: ${failures.join('; ')}`,
      failures,
      receipt
    );
  }

  return receipt;
}

/** The pidfile that records the process group of the door on `port`. */
function pidfileFor(port: number): string {
  return path.join(tmpdir(), `holocron-archive-door-${port}.pid`);
}

function readPidfile(pidfile: string): number | null {
  if (!existsSync(pidfile)) return null;
  return parseProcessGroupId(readFileSync(pidfile, 'utf8'));
}

/** Removes the pidfile only when it still records `group`, so a newer door keeps its own. */
function forgetPidfile(pidfile: string, group: number): void {
  if (readPidfile(pidfile) !== group) return;
  try {
    unlinkSync(pidfile);
  } catch {
    // Already removed by a concurrent stop.
  }
}

/** True while any process of the group `group` is still alive. */
function groupIsAlive(group: number): boolean {
  if (!Number.isSafeInteger(group) || group <= 1) return false;
  try {
    // Signal 0 probes the group without delivering anything.
    process.kill(-group, 0);
    return true;
  } catch {
    return false;
  }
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

async function startExclusiveDoor(
  options: StartDoorOptions,
  exclusiveConfig: ExclusiveDoorConfig,
  mechanism: ExclusiveDoorMechanism
): Promise<Door> {
  let owned: LocalArchive | undefined;
  let persistTo = options.persistTo;
  if (persistTo === undefined) {
    owned = await createLocalArchive();
    persistTo = owned.persistTo;
  }

  const child = spawn(wranglerBin(), [...buildExclusiveWranglerArgs(persistTo, mechanism)], {
    cwd: ARCHIVE_DIR,
    detached: true,
    env: { ...process.env, CI: '1', WRANGLER_SEND_METRICS: 'false' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  const group = child.pid;
  if (group === undefined || !Number.isSafeInteger(group) || group <= 1) {
    if (owned !== undefined) owned.dispose();
    throw new DoorOwnershipError(
      'REUSED_OR_UNKNOWN_IDENTITY',
      'wrangler dev did not report a valid positive pid > 1',
      ['valid spawned process id > 1']
    );
  }

  const identity = mechanism.captureProcessIdentity(group);
  if (
    identity.pid !== group ||
    !Number.isSafeInteger(identity.pgid) ||
    identity.pgid <= 1 ||
    identity.birthId.trim() === ''
  ) {
    try {
      process.kill(-group, 'SIGKILL');
    } catch {
      // Child already exited.
    }
    if (owned !== undefined) owned.dispose();
    throw new DoorOwnershipError(
      'REUSED_OR_UNKNOWN_IDENTITY',
      'captureProcessIdentity returned an invalid or mismatched identity handle',
      ['matching generation-bound process identity for spawned child']
    );
  }

  let output = '';
  const outListeners = new Set<() => void>();
  const exitListeners = new Set<() => void>();
  let exitState: { exitCode: number | null; signalCode: NodeJS.Signals | null } = {
    exitCode: child.exitCode,
    signalCode: child.signalCode,
  };
  let stdoutEnded = child.stdout === null;
  let stderrEnded = child.stderr === null;

  const notifyOut = (): void => {
    for (const listener of outListeners) listener();
  };
  const notifyExit = (): void => {
    for (const listener of exitListeners) listener();
  };

  const capture = (chunk: string): void => {
    output += chunk;
    notifyOut();
  };
  child.stdout?.setEncoding('utf8');
  child.stderr?.setEncoding('utf8');
  child.stdout?.on('data', capture);
  child.stderr?.on('data', capture);

  const logsDrainedPromise = new Promise<boolean>((resolveDrained) => {
    const check = (): void => {
      if (stdoutEnded && stderrEnded) resolveDrained(true);
    };
    child.stdout?.once('close', () => {
      stdoutEnded = true;
      check();
    });
    child.stderr?.once('close', () => {
      stderrEnded = true;
      check();
    });
    check();
  });

  const childClosedPromise = new Promise<{
    readonly exited: boolean;
    readonly exitCode: number | null;
    readonly signalCode: NodeJS.Signals | null;
  }>((resolveClosed) => {
    const onClose = (code: number | null, signal: NodeJS.Signals | null): void => {
      exitState = { exitCode: code, signalCode: signal };
      notifyExit();
      resolveClosed({ exited: true, exitCode: code, signalCode: signal });
    };
    child.once('close', onClose);
    child.once('exit', (code, signal) => {
      exitState = { exitCode: code, signalCode: signal };
      notifyExit();
    });
  });

  const cleanup: Cleanup = () => {
    // Emergency exit hook: verify generation identity before signaling, and
    // never delete owned state without verified closure.
    if (mechanism.verifyProcessIdentity(identity) === 'owned-alive' && identity.pgid > 1) {
      try {
        process.kill(-identity.pgid, 'SIGKILL');
      } catch {
        // Already gone.
      }
    }
  };
  hookLifecycle();
  liveCleanups.add(cleanup);

  let closedReceipt: DoorClosureReceipt | null = null;
  const stopChecked = async (): Promise<DoorClosureReceipt> => {
    if (closedReceipt !== null) return closedReceipt;
    const receipt = await stopExclusiveDoor({
      identity,
      verifyProcessIdentity: mechanism.verifyProcessIdentity,
      sendSignal: (pgid, signal) => {
        process.kill(-pgid, signal);
      },
      waitChildClosed: async () =>
        await Promise.race([
          childClosedPromise,
          delay(exclusiveConfig.vanishGraceMs ?? VANISH_GRACE_MS).then(() => ({
            exited: exitState.exitCode !== null || exitState.signalCode !== null,
            exitCode: exitState.exitCode,
            signalCode: exitState.signalCode,
          })),
        ]),
      waitLogsDrained: async () =>
        await Promise.race([
          logsDrainedPromise,
          delay(exclusiveConfig.vanishGraceMs ?? VANISH_GRACE_MS).then(
            () => stdoutEnded && stderrEnded
          ),
        ]),
      releaseContainment: mechanism.releaseContainment,
      removeLifecycleCleanup: () => {
        liveCleanups.delete(cleanup);
      },
      disposeOwnedPersistDir: owned !== undefined ? owned.dispose : undefined,
      ownsPersistTo: owned !== undefined,
      termGraceMs: exclusiveConfig.termGraceMs,
      vanishGraceMs: exclusiveConfig.vanishGraceMs,
    });
    closedReceipt = receipt;
    return receipt;
  };

  const stop = async (): Promise<void> => {
    await stopChecked();
  };

  const logs = (): string => output;
  const streamSource: ChildOutputStreamSource = {
    getOutput: logs,
    subscribeOutput: (listener) => {
      outListeners.add(listener);
      return () => outListeners.delete(listener);
    },
    getExitState: () => exitState,
    subscribeExit: (listener) => {
      exitListeners.add(listener);
      return () => exitListeners.delete(listener);
    },
  };

  let ready: Awaited<ReturnType<typeof awaitOwnedDoorReady>>;
  try {
    ready = await awaitOwnedDoorReady({
      stream: streamSource,
      expectedPort: mechanism.port,
      inspectorPort: mechanism.inspectorPort,
      identity,
      verifyProcessIdentity: mechanism.verifyProcessIdentity,
      verifyBoundEndpoint: mechanism.verifyBoundEndpoint,
      timeoutMs: exclusiveConfig.readyTimeoutMs,
    });
  } catch (error) {
    try {
      await stopChecked();
    } catch {
      // Preserve the original readiness/ownership failure while leaving any
      // failed-teardown state intact on disk.
    }
    throw error;
  }

  return {
    url: `${ready.origin}/mcp`,
    persistTo,
    logs,
    stop,
    stopChecked,
    ownership: {
      isolation: mechanism.isolation as EnforceableIsolationKind,
      isolationId: mechanism.isolationId,
      host: '127.0.0.1',
      port: mechanism.port,
      inspectorPort: mechanism.inspectorPort,
      identity,
      readyLine: ready.readyLine,
      endpointProof: ready.endpointProof,
    },
  };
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
 * With `exclusive` (or `HOLO_DOOR_EXCLUSIVE=1`), boots only under verified
 * fail-closed exclusive ownership with zero stale-group kills, zero port
 * availability probes, and zero unowned HTTP readiness fetches.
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
  if (plan.mode === 'exclusive') {
    return await startExclusiveDoor(options, plan.config, plan.mechanism);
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

  const cleanup: Cleanup = () => {
    if (group > 1 && groupIsAlive(group)) {
      try {
        process.kill(-group, 'SIGKILL');
      } catch {
        // Already gone.
      }
    }
    forgetPidfile(pidfile, group);
    if (owned !== undefined) owned.dispose();
  };
  hookLifecycle();
  liveCleanups.add(cleanup);

  let stopped = false;
  const stop = async (): Promise<void> => {
    if (stopped) return;
    const gone = await killGroup(group);
    if (!gone) {
      throw new DoorOwnershipError(
        'CHECKED_TEARDOWN_FAILED',
        `wrangler dev process group ${group} survived SIGKILL grace; preserving state and cleanup hook`,
        [`process group ${group} still alive after SIGKILL`]
      );
    }
    stopped = true;
    liveCleanups.delete(cleanup);
    forgetPidfile(pidfile, group);
    if (owned !== undefined) owned.dispose();
  };

  const logs = (): string => output;
  try {
    await untilHttpAnswer(`http://127.0.0.1:${port}/`, child, logs);
  } catch (error) {
    // A failed boot leaves nothing behind: no process, no directory.
    await stop();
    throw error;
  }

  return { url: `http://127.0.0.1:${port}/mcp`, persistTo, logs, stop };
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
