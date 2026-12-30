/**
 * M-431 / M-504 test-only evidence retention & coordinated teardown helper for
 * AC-4 (private fixture PostgreSQL log retention before root deletion + checked
 * shutdown enforcement) and F1 (transcript/door-log retention + preservation on
 * failed teardown).
 */
import { createHash, randomUUID } from 'node:crypto';
import {
  closeSync,
  existsSync,
  fsyncSync,
  lstatSync,
  mkdirSync,
  openSync,
  readdirSync,
  readFileSync,
  realpathSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import {
  type DoorClosureReceipt,
  DoorOwnershipError,
  readDoorBootDiagnostics,
} from '../../../../archive/tests/harness/door-harness.ts';
import {
  ClusterRefusedError,
  ClusterShutdownError,
  type ClusterStopReceipt,
  canonicalizeClusterPath,
  captureOwnedDirIdentity,
  type OwnedPathIdentity,
  type StartupCleanupResult,
  verifyOwnedDirIdentity,
} from '../../../src/migrate/local-cluster.ts';
import type { SourceClusterLifecycleListener } from '../../../src/migrate/source.ts';

export interface RedactionEvidence {
  readonly checked: true;
  readonly redacted: boolean;
  readonly matchCount: number;
  readonly rules: readonly string[];
}

export type TestOutcome = 'passed' | 'failed' | 'unknown';

export interface SuiteOutcomeTracker {
  readonly recordTaskState: (state: string | undefined) => void;
  readonly status: () => TestOutcome;
}

/**
 * Tracks Vitest child test outcomes inside an `aroundAll` suite (where
 * `runSuite()` resolves normally even when a child test fails). Returns
 * `'failed'` if any task failed, `'passed'` only when at least one task was
 * observed and every observed task passed, and `'unknown'` otherwise.
 */
export function createSuiteOutcomeTracker(): SuiteOutcomeTracker {
  let observed = 0;
  let sawFailure = false;
  let sawNonPass = false;
  return {
    recordTaskState: (state) => {
      observed += 1;
      if (state === 'fail') sawFailure = true;
      else if (state !== 'pass') sawNonPass = true;
    },
    status: () => {
      if (sawFailure) return 'failed';
      if (observed > 0 && !sawNonPass) return 'passed';
      return 'unknown';
    },
  };
}

function outcomeToTestFailed(outcome: TestOutcome): boolean | 'unknown' {
  if (outcome === 'failed') return true;
  if (outcome === 'passed') return false;
  return 'unknown';
}

export type LifetimeClosureVerification = 'checked' | 'inferred-unproven' | 'unclosed';

export interface FixtureLifetimeSummary {
  readonly phase: string;
  readonly lifetimeId: string | null;
  readonly closed: boolean;
  readonly closureVerification?: LifetimeClosureVerification;
  readonly pidFileAbsentAfterRun?: boolean;
  readonly stopReceipt: ClusterStopReceipt | null;
  readonly startupCleanup?: StartupCleanupResult | null;
  readonly startupError?: string | null;
}

export interface AbandonDoorHandle {
  readonly stop: () => Promise<void>;
  readonly stopChecked?: () => Promise<DoorClosureReceipt>;
  readonly logs: () => string;
}

export interface AbandonDoorClientHandle {
  readonly close: () => Promise<void>;
}

export interface AbandonDoorState {
  doors: AbandonDoorHandle[];
  clients: AbandonDoorClientHandle[];
  pendingBoots: number;
  finalized: boolean;
  lateArrivals: number;
  lateStopErrors: string[];
  logs?: string;
  closureReceipt: DoorClosureReceipt | null;
  teardownFailed: boolean;
  teardownError: string | null;
  secrets: string[];
}

export function createAbandonDoorState(): AbandonDoorState {
  return {
    doors: [],
    clients: [],
    pendingBoots: 0,
    finalized: false,
    lateArrivals: 0,
    lateStopErrors: [],
    logs: undefined,
    closureReceipt: null,
    teardownFailed: false,
    teardownError: null,
    secrets: [],
  };
}

export interface AbandonProxyHandle {
  readonly dispose: () => Promise<void>;
}

export interface AbandonProxyState {
  proxy?: AbandonProxyHandle;
  pendingCreations: number;
  finalized: boolean;
  lateArrivals: number;
  creationError: string | null;
  lateDisposeErrors: string[];
}

export function createAbandonProxyState(): AbandonProxyState {
  return {
    proxy: undefined,
    pendingCreations: 0,
    finalized: false,
    lateArrivals: 0,
    creationError: null,
    lateDisposeErrors: [],
  };
}

/**
 * Records boot diagnostics (teardown failure state, closure receipt, and door
 * logs) from either `DoorOwnershipError` or a plain boot error whose checked
 * stop succeeded cleanly.
 */
export function recordAbandonDoorBootFailure(error: unknown, state: AbandonDoorState): void {
  const diag = readDoorBootDiagnostics(error);
  if (!diag) return;
  if (diag.teardownFailed) {
    state.teardownFailed = true;
    state.teardownError = error instanceof Error ? error.message : String(error);
  }
  if (diag.receipt !== undefined) {
    state.closureReceipt = diag.receipt;
  }
  if (diag.doorLogs !== undefined) {
    state.logs = state.logs ? `${state.logs}\n${diag.doorLogs}` : diag.doorLogs;
  }
}

/**
 * Tracks an in-flight door boot BEFORE calling `start()`. If finalization runs
 * while the boot is still pending, `pendingBoots > 0` blocks unsafe deletion;
 * if the door resolves late after finalization, it is stopped immediately.
 */
export async function startAbandonDoorTracked<T extends AbandonDoorHandle>(
  start: () => Promise<T>,
  state: AbandonDoorState
): Promise<T> {
  state.pendingBoots += 1;
  let door: T;
  try {
    door = await start();
  } catch (error) {
    recordAbandonDoorBootFailure(error, state);
    const diag = readDoorBootDiagnostics(error);
    const isPreSpawnRefusal =
      error instanceof DoorOwnershipError && error.code === 'UNSUPPORTED_EXCLUSIVE_OWNERSHIP';
    const isProvenCleanStop = diag?.teardownFailed === false && diag.receipt?.closed === true;
    state.pendingBoots = Math.max(0, state.pendingBoots - 1);
    if (!isPreSpawnRefusal && !isProvenCleanStop && !state.teardownFailed) {
      state.teardownFailed = true;
      state.teardownError = `door boot failed without proven teardown: ${error instanceof Error ? error.message : String(error)}`;
    }
    throw error;
  }

  state.pendingBoots = Math.max(0, state.pendingBoots - 1);
  if (state.finalized) {
    state.lateArrivals += 1;
    try {
      if (door.stopChecked) {
        const receipt = await door.stopChecked();
        state.closureReceipt = receipt;
      } else {
        await door.stop();
      }
    } catch (stopError) {
      state.teardownFailed = true;
      const msg = stopError instanceof Error ? stopError.message : String(stopError);
      state.teardownError = msg;
      state.lateStopErrors.push(msg);
      if (stopError instanceof DoorOwnershipError && stopError.receipt !== undefined) {
        state.closureReceipt = stopError.receipt;
      }
    } finally {
      const doorLogs = door.logs();
      state.logs = state.logs ? `${state.logs}\n${doorLogs}` : doorLogs;
    }
    throw new Error(
      'abandon door boot finished after fixture finalization; stopped late-arriving door'
    );
  }

  state.doors.push(door);
  return door;
}

/** Tracks MCP client connection and closes late-arriving clients after finalization. */
export async function connectAbandonClientTracked<T extends AbandonDoorClientHandle>(
  connect: () => Promise<T>,
  state: AbandonDoorState
): Promise<T> {
  const client = await connect();
  if (state.finalized) {
    try {
      await client.close();
    } catch {
      // Best-effort close on late-arriving client after finalization.
    }
    throw new Error('abandon door client connected after fixture finalization; closed late client');
  }
  state.clients.push(client);
  return client;
}

/**
 * Tracks in-flight platform proxy creation BEFORE calling `create()`. If
 * finalization runs while creation is pending, `pendingCreations > 0` blocks
 * unsafe deletion; if the proxy arrives late, it is disposed immediately.
 */
export async function createAbandonProxyTracked<T extends AbandonProxyHandle>(
  create: () => Promise<T>,
  state: AbandonProxyState
): Promise<T> {
  state.pendingCreations += 1;
  let proxy: T;
  try {
    proxy = await create();
  } catch (error) {
    state.pendingCreations = Math.max(0, state.pendingCreations - 1);
    state.creationError = error instanceof Error ? error.message : String(error);
    throw error;
  }

  state.pendingCreations = Math.max(0, state.pendingCreations - 1);
  if (state.finalized) {
    state.lateArrivals += 1;
    try {
      await proxy.dispose();
    } catch (disposeError) {
      state.lateDisposeErrors.push(
        disposeError instanceof Error ? disposeError.message : String(disposeError)
      );
    }
    throw new Error(
      'platform proxy creation finished after fixture finalization; disposed late-arriving proxy'
    );
  }

  state.proxy = proxy;
  return proxy;
}

function compareCanonicalDataDirs(
  actual: string,
  expected: string
): { readonly matches: true } | { readonly matches: false; readonly reason: string } {
  try {
    const canonActual = canonicalizeClusterPath(actual, { rejectLeafSymlink: true });
    const canonExpected = canonicalizeClusterPath(expected, { rejectLeafSymlink: true });
    if (canonActual !== canonExpected) {
      return {
        matches: false,
        reason: `wrong-data-dir: expected ${canonExpected}, got ${canonActual}`,
      };
    }
    return { matches: true };
  } catch (error) {
    return {
      matches: false,
      reason: `invalid-data-dir: ${error instanceof Error ? error.message : String(error)}`,
    };
  }
}

/**
 * Strictly validates that `receipt` is a genuine, successful, checked
 * `ClusterStopReceipt` matching the expected lifetime id and canonical data
 * directory (handling `/tmp` aliases while rejecting leaf symlinks).
 * Fails closed on missing, malformed, wrong-lifetime, wrong-dataDir, or
 * unsuccessful receipts; never infers closure from PID file absence.
 */
export function validateCheckedClusterStopReceipt(
  receipt: unknown,
  expected: { readonly lifetimeId?: string | null; readonly dataDir?: string } = {}
):
  | { readonly valid: true; readonly receipt: ClusterStopReceipt }
  | { readonly valid: false; readonly reason: string } {
  if (typeof receipt !== 'object' || receipt === null || Array.isArray(receipt)) {
    return { valid: false, reason: 'invalid-receipt: not an object' };
  }
  const r = receipt as Record<string, unknown>;
  if (typeof r.lifetimeId !== 'string' || r.lifetimeId.trim() === '') {
    return { valid: false, reason: 'invalid-receipt: missing lifetimeId' };
  }
  if (
    expected.lifetimeId !== undefined &&
    expected.lifetimeId !== null &&
    r.lifetimeId !== expected.lifetimeId
  ) {
    return {
      valid: false,
      reason: `wrong-lifetime-id: expected ${expected.lifetimeId}, got ${r.lifetimeId}`,
    };
  }
  if (typeof r.dataDir !== 'string' || r.dataDir.trim() === '') {
    return { valid: false, reason: 'invalid-receipt: missing dataDir' };
  }
  if (expected.dataDir !== undefined) {
    const dirCheck = compareCanonicalDataDirs(r.dataDir, expected.dataDir);
    if (!dirCheck.matches) {
      return { valid: false, reason: dirCheck.reason };
    }
  }
  if (typeof r.logFile !== 'string' || r.logFile.trim() === '') {
    return { valid: false, reason: 'invalid-receipt: missing logFile' };
  }
  if (typeof r.stopStderr !== 'string') {
    return { valid: false, reason: 'invalid-receipt: missing stopStderr' };
  }
  if (r.closed !== true) {
    return { valid: false, reason: `unsuccessful-stop: closed=${String(r.closed)}` };
  }
  if (r.hooksRemoved !== true) {
    return { valid: false, reason: 'unsuccessful-stop: hooksRemoved is not true' };
  }
  if (r.postmasterPidPresentAfterStop !== false) {
    return {
      valid: false,
      reason: 'unsuccessful-stop: postmasterPidPresentAfterStop is not false',
    };
  }
  if (r.statusExitCode !== 3) {
    return {
      valid: false,
      reason: `unsuccessful-stop: statusExitCode=${String(r.statusExitCode)} (expected 3)`,
    };
  }
  if (r.statusError !== null || r.stopError !== null || r.stopSignal !== null) {
    return {
      valid: false,
      reason: 'unsuccessful-stop: receipt carries stop/status error or signal',
    };
  }
  if (
    typeof r.expectedPid !== 'number' ||
    !Number.isSafeInteger(r.expectedPid) ||
    r.expectedPid <= 1
  ) {
    return { valid: false, reason: `invalid-receipt: unsafe expectedPid ${String(r.expectedPid)}` };
  }
  if (typeof r.checkedAt !== 'string' || Number.isNaN(Date.parse(r.checkedAt))) {
    return { valid: false, reason: 'invalid-receipt: invalid checkedAt timestamp' };
  }
  if (r.reason === 'closed') {
    if (
      r.alreadyStopped !== false ||
      r.stopInvoked !== true ||
      r.stopStatus !== 0 ||
      r.observedPidBeforeStop !== r.expectedPid
    ) {
      return {
        valid: false,
        reason: 'invalid-receipt: inconsistent closed-branch fields (stopInvoked/stopStatus/pid)',
      };
    }
  } else if (r.reason === 'already-stopped') {
    if (r.alreadyStopped !== true || r.stopInvoked !== false) {
      return {
        valid: false,
        reason: 'invalid-receipt: inconsistent already-stopped fields',
      };
    }
  } else {
    return { valid: false, reason: `unsuccessful-stop: reason=${String(r.reason)}` };
  }
  return { valid: true, receipt: receipt as ClusterStopReceipt };
}

/**
 * Tracks snapshot cluster lifetimes emitted through `rehearse -> export -> source`
 * into a fixture's `lifetimes` array. Validates every stop receipt strictly and
 * fails closed on missing, invalid, wrong-lifetime, or unsuccessful receipts.
 */
export function createSourceClusterLifetimeTracker(params: {
  readonly phase: string;
  readonly expectedDataDir: string;
  readonly lifetimes: FixtureLifetimeSummary[];
}): {
  readonly listener: SourceClusterLifecycleListener;
  readonly finalize: (options?: { readonly requireObserved?: boolean }) => void;
} {
  let activeIndex = -1;
  let observedStarts = 0;

  const ensureEntry = (): number => {
    if (activeIndex < 0) {
      observedStarts += 1;
      params.lifetimes.push({
        phase: params.phase,
        lifetimeId: null,
        closed: false,
        closureVerification: 'unclosed',
        stopReceipt: null,
        startupCleanup: null,
        startupError: null,
      });
      activeIndex = params.lifetimes.length - 1;
    }
    return activeIndex;
  };

  const listener: SourceClusterLifecycleListener = (event) => {
    if (event.type === 'start-attempt') {
      observedStarts += 1;
      params.lifetimes.push({
        phase: params.phase,
        lifetimeId: null,
        closed: false,
        closureVerification: 'unclosed',
        stopReceipt: null,
        startupCleanup: null,
        startupError: null,
      });
      activeIndex = params.lifetimes.length - 1;
      return;
    }

    const idx = ensureEntry();
    const current = params.lifetimes[idx];
    if (!current) return;

    if (event.type === 'start-failed') {
      params.lifetimes[idx] = {
        ...current,
        closed: false,
        closureVerification: 'unclosed',
        startupCleanup: event.startupCleanup ?? null,
        startupError: event.error instanceof Error ? event.error.message : String(event.error),
      };
      activeIndex = -1;
      return;
    }

    if (event.type === 'started') {
      const dirCheck = compareCanonicalDataDirs(event.dataDir, params.expectedDataDir);
      params.lifetimes[idx] = {
        ...current,
        lifetimeId: event.lifetimeId,
        ...(!dirCheck.matches
          ? {
              startupError: `start ${dirCheck.reason}`,
            }
          : {}),
      };
      return;
    }

    if (event.type === 'stopped') {
      const expectedLifetime = current.lifetimeId ?? event.lifetimeId;
      const check = validateCheckedClusterStopReceipt(event.receipt, {
        lifetimeId: expectedLifetime,
        dataDir: params.expectedDataDir,
      });
      const startDirError =
        typeof current.startupError === 'string' && current.startupError.startsWith('start ')
          ? current.startupError
          : null;
      if (check.valid && startDirError === null) {
        params.lifetimes[idx] = {
          ...current,
          lifetimeId: expectedLifetime,
          closed: true,
          closureVerification: 'checked',
          stopReceipt: check.receipt,
          startupCleanup: null,
          startupError: null,
        };
      } else {
        params.lifetimes[idx] = {
          ...current,
          lifetimeId: expectedLifetime,
          closed: false,
          closureVerification: 'unclosed',
          stopReceipt:
            typeof event.receipt === 'object' && event.receipt !== null ? event.receipt : null,
          startupError:
            startDirError ??
            `invalid cluster stop receipt (${check.valid ? 'unverified start directory' : check.reason})`,
        };
      }
      activeIndex = -1;
      return;
    }

    if (event.type === 'stop-failed') {
      params.lifetimes[idx] = {
        ...current,
        lifetimeId: current.lifetimeId ?? event.lifetimeId,
        closed: false,
        closureVerification: 'unclosed',
        stopReceipt: event.receipt,
        startupError: event.error instanceof Error ? event.error.message : String(event.error),
      };
      activeIndex = -1;
    }
  };

  const finalize = (options: { readonly requireObserved?: boolean } = {}): void => {
    if (options.requireObserved && observedStarts === 0) {
      params.lifetimes.push({
        phase: params.phase,
        lifetimeId: null,
        closed: false,
        closureVerification: 'unclosed',
        stopReceipt: null,
        startupCleanup: null,
        startupError: 'missing cluster stop receipt: export stage emitted no cluster lifecycle',
      });
    }
    activeIndex = -1;
  };

  return { listener, finalize };
}

/**
 * Runs one private cluster lifetime while recording an unclosed entry BEFORE
 * `startCluster()` runs, copying any `startupCleanup` result on startup refusal,
 * updating with the checked stop receipt afterward, and preserving both work
 * and stop errors via `AggregateError`.
 */
export async function runTrackedClusterLifetime<
  T,
  C extends {
    readonly lifetimeId: string;
    readonly stopChecked: () => Promise<ClusterStopReceipt>;
  },
>(params: {
  readonly phase: string;
  readonly lifetimes?: FixtureLifetimeSummary[];
  readonly startCluster: () => Promise<C>;
  readonly work: (cluster: C) => Promise<T>;
}): Promise<T> {
  const entry: FixtureLifetimeSummary = {
    phase: params.phase,
    lifetimeId: null,
    closed: false,
    stopReceipt: null,
    startupCleanup: null,
    startupError: null,
  };
  params.lifetimes?.push(entry);
  const entryIndex = params.lifetimes ? params.lifetimes.length - 1 : -1;
  const updateEntry = (next: FixtureLifetimeSummary): void => {
    if (params.lifetimes && entryIndex >= 0) params.lifetimes[entryIndex] = next;
  };

  let cluster: C;
  try {
    cluster = await params.startCluster();
  } catch (error) {
    updateEntry({
      ...entry,
      startupCleanup: error instanceof ClusterRefusedError ? (error.startupCleanup ?? null) : null,
      startupError: error instanceof Error ? error.message : String(error),
    });
    throw error;
  }
  updateEntry({ ...entry, lifetimeId: cluster.lifetimeId });

  let workError: unknown;
  let hasWorkError = false;
  let workResult: T | undefined;
  try {
    workResult = await params.work(cluster);
  } catch (error) {
    workError = error;
    hasWorkError = true;
  }

  let stopError: unknown;
  let hasStopError = false;
  let observedStopReceipt: ClusterStopReceipt | null = null;
  try {
    const receipt = await cluster.stopChecked();
    observedStopReceipt = receipt;
    const check = validateCheckedClusterStopReceipt(receipt, {
      lifetimeId: cluster.lifetimeId,
    });
    updateEntry({
      phase: params.phase,
      lifetimeId: cluster.lifetimeId,
      closed: check.valid,
      closureVerification: check.valid ? 'checked' : 'unclosed',
      stopReceipt: receipt,
      startupCleanup: null,
      startupError: check.valid ? null : `invalid cluster stop receipt (${check.reason})`,
    });
    if (!check.valid) {
      throw new Error(`checked cluster stop returned invalid receipt: ${check.reason}`);
    }
  } catch (error) {
    stopError = error;
    hasStopError = true;
    updateEntry({
      phase: params.phase,
      lifetimeId: cluster.lifetimeId,
      closed: false,
      closureVerification: 'unclosed',
      stopReceipt: error instanceof ClusterShutdownError ? error.receipt : observedStopReceipt,
      startupCleanup: null,
      startupError: error instanceof Error ? error.message : String(error),
    });
  }

  if (hasWorkError && hasStopError) {
    throw new AggregateError(
      [workError, stopError],
      `${params.phase} work and checked cluster shutdown both failed`
    );
  }
  if (hasWorkError) throw workError;
  if (hasStopError) throw stopError;
  return workResult as T;
}

const REDACTION_PATTERNS: readonly { readonly name: string; readonly regex: RegExp }[] = [
  {
    name: 'postgres-url-credentials',
    regex: /\b(postgres(?:ql)?:\/\/[^:@/\s]+:)([^@/\s]+)(@)/gi,
  },
  {
    name: 'bearer-token',
    regex: /\b(Bearer\s+)(?!Bearer\b)([A-Za-z0-9._~+/-]+=*)/gi,
  },
  {
    name: 'holo-key-assignment',
    regex: /\b(HOLO_KEY_[A-Z0-9_]+=)(\S+)/g,
  },
  {
    name: 'secret-field',
    regex: /\b(secret:\s*)(\S+)/gi,
  },
];

/** Scrubs credential patterns while proving whether any substitution occurred. */
export function redactEvidenceText(
  text: string,
  extraSecrets: readonly string[] = []
): { readonly text: string; readonly evidence: RedactionEvidence } {
  let out = text;
  let matchCount = 0;
  const rules: string[] = [];

  for (const { name, regex } of REDACTION_PATTERNS) {
    let hits = 0;
    out = out.replace(regex, (...args) => {
      hits += 1;
      const prefix = String(args[1] ?? '');
      const suffix = name === 'postgres-url-credentials' ? String(args[3] ?? '') : '';
      return `${prefix}[REDACTED]${suffix}`;
    });
    if (hits > 0) {
      matchCount += hits;
      rules.push(name);
    }
  }

  let extraHits = 0;
  for (const secret of extraSecrets) {
    if (!secret || secret.length < 4 || !out.includes(secret)) continue;
    const parts = out.split(secret);
    extraHits += parts.length - 1;
    out = parts.join('[REDACTED]');
  }
  if (extraHits > 0) {
    matchCount += extraHits;
    rules.push('explicit-secrets');
  }

  return { text: out, evidence: { checked: true, redacted: matchCount > 0, matchCount, rules } };
}

function redactOptionalText(
  value: string | null | undefined,
  extraSecrets?: readonly string[]
): string | null {
  if (value === undefined || value === null) return null;
  return redactEvidenceText(value, extraSecrets).text;
}

function redactClusterReceipt(
  receipt: ClusterStopReceipt | null | undefined,
  extraSecrets?: readonly string[]
): ClusterStopReceipt | null {
  if (!receipt || typeof receipt !== 'object') return null;
  return {
    ...receipt,
    stopError: redactOptionalText(receipt.stopError, extraSecrets),
    statusError: redactOptionalText(receipt.statusError, extraSecrets),
    stopStderr:
      typeof receipt.stopStderr === 'string'
        ? redactEvidenceText(receipt.stopStderr, extraSecrets).text
        : '',
  };
}

function redactStartupCleanup(
  cleanup: StartupCleanupResult | null | undefined,
  extraSecrets?: readonly string[]
): StartupCleanupResult | null {
  if (!cleanup || typeof cleanup !== 'object') return null;
  return {
    ...cleanup,
    stopError: redactOptionalText(cleanup.stopError, extraSecrets),
    statusError: redactOptionalText(cleanup.statusError, extraSecrets),
    stopStderr:
      typeof cleanup.stopStderr === 'string'
        ? redactEvidenceText(cleanup.stopStderr, extraSecrets).text
        : '',
  };
}

function redactDoorReceipt(
  receipt: DoorClosureReceipt | Record<string, unknown> | null | undefined,
  extraSecrets?: readonly string[]
): DoorClosureReceipt | Record<string, unknown> | null {
  if (!receipt) return null;
  const copy: Record<string, unknown> = { ...receipt };
  if (typeof copy.error === 'string') {
    copy.error = redactEvidenceText(copy.error, extraSecrets).text;
  }
  return copy;
}

const DEFAULT_DISPOSAL_STEP_TIMEOUT_MS = 2_000;

/** Vitest 4.1.0's original default `onTestFinished` hook timeout (never overridden). */
export const DEFAULT_ABANDON_HOOK_BUDGET_MS = 10_000;

async function withStepTimeout<T>(
  label: string,
  fn: () => Promise<T>,
  timeoutMs: number
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      fn(),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          reject(new Error(`${label} timed out after ${timeoutMs}ms`));
        }, timeoutMs);
        if (typeof timer.unref === 'function') timer.unref();
      }),
    ]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

/** Reads the run-owned evidence retention directory from explicit option or env. */
export function resolveEvidenceDir(
  explicit?: string,
  envValue: string | undefined = process.env.HOLO_WAY_BACK_EVIDENCE_DIR
): string | undefined {
  const raw = explicit !== undefined ? explicit : envValue;
  const trimmed = raw?.trim();
  return trimmed ? resolve(trimmed) : undefined;
}

function safeRealPath(target: string): string {
  return existsSync(target)
    ? realpathSync(target)
    : join(safeRealPath(dirname(target)), basename(target));
}

function isInsideDir(parent: string, candidate: string): boolean {
  const rel = relative(safeRealPath(parent), safeRealPath(candidate));
  return rel === '' || (rel !== '..' && !rel.startsWith(`..${sep}`) && !isAbsolute(rel));
}

export function assertSafeRetentionDir(evidenceDir: string, sourceRoot: string): string {
  const resolved = resolve(evidenceDir);
  const stat = lstatSync(resolved, { throwIfNoEntry: false });
  if (stat?.isSymbolicLink()) {
    throw new Error(`refusing retention into symlink directory: ${resolved}`);
  }
  if (stat && !stat.isDirectory()) {
    throw new Error(`refusing retention into non-directory path: ${resolved}`);
  }
  if (!stat) mkdirSync(resolved, { recursive: true, mode: 0o700 });
  if (isInsideDir(sourceRoot, resolved)) {
    throw new Error(
      `refusing retention directory ${resolved} inside ephemeral sourceRoot ${sourceRoot}`
    );
  }
  return resolved;
}

function fsyncDirBestEffort(dirPath: string): void {
  let fd: number | undefined;
  try {
    fd = openSync(dirPath, 'r');
    fsyncSync(fd);
  } catch {
    // Some filesystems do not allow fsync on a read-only directory descriptor.
  } finally {
    if (fd !== undefined) {
      try {
        closeSync(fd);
      } catch {
        // Ignore close error on read-only directory descriptor.
      }
    }
  }
}

/**
 * Writes to a temp file, calls `fsyncSync(fd)` on the file descriptor before
 * closing and atomically renaming, attempts best-effort `fsyncSync` on the
 * immediate parent directory (newly created ancestor directories are not
 * synced), and reads back from the renamed path to verify byte equality
 * (verifying written-path integrity; read-back normally hits OS page cache).
 */
function writeAtomicDurable(filePath: string, bytes: Buffer | string): Buffer {
  const dir = dirname(filePath);
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const expected = typeof bytes === 'string' ? Buffer.from(bytes, 'utf8') : bytes;
  const tmp = `${filePath}.${randomUUID()}.tmp`;
  const fd = openSync(tmp, 'wx', 0o600);
  try {
    writeFileSync(fd, expected);
    fsyncSync(fd);
  } finally {
    closeSync(fd);
  }
  renameSync(tmp, filePath);
  fsyncDirBestEffort(dir);
  const persisted = readFileSync(filePath);
  if (!persisted.equals(expected)) {
    throw new Error(`read-back verification failed for retained file ${filePath}`);
  }
  return persisted;
}

const sha256Hex = (bytes: Buffer): string => createHash('sha256').update(bytes).digest('hex');

export interface RetainedPostgresLogReceipt {
  readonly format: 'holocron-fixture-pg-log/v1';
  readonly fixtureId: string;
  readonly label: string;
  readonly sourceRoot: string;
  readonly sourceLogPath: string;
  readonly retainedLogPath: string | null;
  readonly sourceSha256: string | null;
  readonly sourceByteLength: number | null;
  readonly retainedSha256: string | null;
  readonly retainedByteLength: number | null;
  readonly retainedReadBackVerified: boolean;
  readonly pgLogError: string | null;
  readonly redaction: RedactionEvidence | null;
  readonly lifetimes: readonly FixtureLifetimeSummary[];
  readonly allLifetimesClosed: boolean;
  readonly postmasterPidPresent: boolean;
  readonly doorTeardownFailed: boolean;
  readonly doorTeardownError: string | null;
  readonly doorClosureReceipt: DoorClosureReceipt | Record<string, unknown> | null;
  readonly doorPendingBoots: number;
  readonly proxyPendingCreations: number;
  readonly doorLogSha256: string | null;
  readonly doorLogRedaction: RedactionEvidence | null;
  readonly testOutcome: TestOutcome;
  readonly testFailed: boolean | 'unknown';
  readonly provisional: boolean;
  readonly closureStatus: 'provisional-unproven' | 'proven' | 'unproven';
  readonly rootDeleted: boolean;
  readonly rootDeletionStatus: 'preserved' | 'deleted' | 'delete-failed';
  readonly preservedReason: string | null;
  readonly retainedAt: string;
}

export interface RetainPostgresLogParams {
  readonly fixtureId: string;
  readonly label: string;
  readonly sourceRoot: string;
  readonly pgDir: string;
  readonly evidenceDir: string;
  readonly lifetimes: readonly FixtureLifetimeSummary[];
  readonly allLifetimesClosed: boolean;
  readonly postmasterPidPresent: boolean;
  readonly doorLogs?: string;
  readonly doorTeardownFailed?: boolean;
  readonly doorTeardownError?: string | null;
  readonly doorClosureReceipt?: DoorClosureReceipt | null;
  readonly doorPendingBoots?: number;
  readonly proxyPendingCreations?: number;
  readonly testOutcome?: TestOutcome;
  readonly testFailed?: boolean;
  readonly provisional?: boolean;
  readonly closureStatus?: 'provisional-unproven' | 'proven' | 'unproven';
  readonly rootDeleted: boolean;
  readonly rootDeletionStatus?: 'preserved' | 'deleted' | 'delete-failed';
  readonly preservedReason: string | null;
  readonly extraSecrets?: readonly string[];
}

/**
 * Safely retains `<pgDir>/postgres.log` (plus redacted `door.log` when
 * present) and ALWAYS writes `postgres-log-receipt.json` even when
 * `postgres.log` is missing or a symlink (throwing afterward so callers still
 * fail closed and preserve sourceRoot + archive).
 */
export function retainPrivatePostgresLog(
  params: RetainPostgresLogParams
): RetainedPostgresLogReceipt {
  const safeBase = assertSafeRetentionDir(params.evidenceDir, params.sourceRoot);
  const destDir = join(safeBase, params.fixtureId);
  if (lstatSync(destDir, { throwIfNoEntry: false })?.isSymbolicLink()) {
    throw new Error(`refusing retention into symlink destination: ${destDir}`);
  }
  mkdirSync(destDir, { recursive: true, mode: 0o700 });

  let doorLogSha256: string | null = null;
  let doorLogRedaction: RedactionEvidence | null = null;
  let doorLogError: string | null = null;
  if (params.doorLogs !== undefined) {
    try {
      const { text: redactedDoor, evidence } = redactEvidenceText(
        params.doorLogs,
        params.extraSecrets
      );
      const persistedDoor = writeAtomicDurable(
        join(destDir, 'door.log'),
        Buffer.from(redactedDoor, 'utf8')
      );
      doorLogSha256 = sha256Hex(persistedDoor);
      doorLogRedaction = evidence;
    } catch (error) {
      doorLogError = `door.log retention failed: ${error instanceof Error ? error.message : String(error)}`;
    }
  }

  const sourceLogPath = join(params.pgDir, 'postgres.log');
  const logStat = lstatSync(sourceLogPath, { throwIfNoEntry: false });
  let pgLogError: string | null = null;
  let retainedLogPath: string | null = null;
  let sourceSha256: string | null = null;
  let sourceByteLength: number | null = null;
  let retainedSha256: string | null = null;
  let retainedByteLength: number | null = null;
  let retainedReadBackVerified = false;
  let redaction: RedactionEvidence | null = null;

  if (!logStat) {
    pgLogError = `missing private fixture PostgreSQL log at ${sourceLogPath}`;
  } else if (logStat.isSymbolicLink() || !logStat.isFile()) {
    pgLogError = `refusing to retain non-regular or symlink PostgreSQL log at ${sourceLogPath}`;
  } else {
    try {
      const rawBytes = readFileSync(sourceLogPath);
      const redacted = redactEvidenceText(rawBytes.toString('utf8'), params.extraSecrets);
      const targetBytes = redacted.evidence.redacted
        ? Buffer.from(redacted.text, 'utf8')
        : rawBytes;
      const targetPath = join(destDir, 'postgres.log');
      const persistedBytes = writeAtomicDurable(targetPath, targetBytes);
      retainedLogPath = targetPath;
      sourceSha256 = sha256Hex(rawBytes);
      sourceByteLength = rawBytes.byteLength;
      retainedSha256 = sha256Hex(persistedBytes);
      retainedByteLength = persistedBytes.byteLength;
      retainedReadBackVerified = true;
      redaction = redacted.evidence;
    } catch (error) {
      pgLogError = `failed to retain private fixture PostgreSQL log at ${sourceLogPath}: ${error instanceof Error ? error.message : String(error)}`;
    }
  }

  const sanitizedLifetimes = params.lifetimes.map((item) => ({
    ...item,
    stopReceipt: redactClusterReceipt(item.stopReceipt, params.extraSecrets),
    ...(item.startupCleanup !== undefined
      ? { startupCleanup: redactStartupCleanup(item.startupCleanup, params.extraSecrets) }
      : {}),
    ...(item.startupError !== undefined
      ? { startupError: redactOptionalText(item.startupError, params.extraSecrets) }
      : {}),
  }));

  const resolvedOutcome: TestOutcome =
    params.testOutcome ??
    (params.testFailed === true ? 'failed' : params.testFailed === false ? 'passed' : 'unknown');

  const ioErrors = [pgLogError, doorLogError].filter((msg): msg is string => msg !== null);
  const combinedReason = [params.preservedReason, ...ioErrors].filter(Boolean).join('; ') || null;
  const receipt: RetainedPostgresLogReceipt = {
    format: 'holocron-fixture-pg-log/v1',
    fixtureId: params.fixtureId,
    label: params.label,
    sourceRoot: params.sourceRoot,
    sourceLogPath,
    retainedLogPath,
    sourceSha256,
    sourceByteLength,
    retainedSha256,
    retainedByteLength,
    retainedReadBackVerified,
    pgLogError: redactOptionalText(pgLogError, params.extraSecrets),
    redaction,
    lifetimes: sanitizedLifetimes,
    allLifetimesClosed: params.allLifetimesClosed,
    postmasterPidPresent: params.postmasterPidPresent,
    doorTeardownFailed: params.doorTeardownFailed ?? false,
    doorTeardownError: redactOptionalText(params.doorTeardownError, params.extraSecrets),
    doorClosureReceipt: redactDoorReceipt(params.doorClosureReceipt, params.extraSecrets),
    doorPendingBoots: params.doorPendingBoots ?? 0,
    proxyPendingCreations: params.proxyPendingCreations ?? 0,
    doorLogSha256,
    doorLogRedaction,
    testOutcome: resolvedOutcome,
    testFailed: outcomeToTestFailed(resolvedOutcome),
    provisional: params.provisional ?? false,
    closureStatus:
      params.closureStatus ??
      (params.provisional
        ? 'provisional-unproven'
        : combinedReason === null &&
            params.allLifetimesClosed &&
            !params.postmasterPidPresent &&
            !(params.doorTeardownFailed ?? false)
          ? 'proven'
          : 'unproven'),
    rootDeleted: params.rootDeleted,
    rootDeletionStatus: params.rootDeletionStatus ?? (params.rootDeleted ? 'deleted' : 'preserved'),
    preservedReason: redactOptionalText(combinedReason, params.extraSecrets),
    retainedAt: new Date().toISOString(),
  };

  writeAtomicDurable(
    join(destDir, 'postgres-log-receipt.json'),
    `${JSON.stringify(receipt, null, 2)}\n`
  );
  if (ioErrors.length > 0) {
    throw new Error(ioErrors.join('; '));
  }
  return receipt;
}

export interface AbandonFixtureOwnedDirs {
  readonly sourceRootPath: string;
  readonly sourceRoot: OwnedPathIdentity | null;
  readonly sourceRootCaptureError: string | null;
  readonly pgDirPath: string;
  readonly pgDir: OwnedPathIdentity | null;
  readonly pgDirCaptureError: string | null;
  readonly archiveDirPath?: string;
  readonly archiveDir?: OwnedPathIdentity | null;
  readonly archiveDirCaptureError?: string | null;
}

function tryCaptureOwnedDir(
  dirPath: string
):
  | { readonly identity: OwnedPathIdentity; readonly error: null }
  | { readonly identity: null; readonly error: string } {
  try {
    return { identity: captureOwnedDirIdentity(dirPath), error: null };
  } catch (error) {
    return {
      identity: null,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}

/**
 * Captures canonical path + `(dev, ino)` for an abandon fixture's owned
 * directories (`sourceRoot`, `pgDir`, and optional `archiveDir`) ONCE early so
 * finalization detects same-path directory replacements and symlink
 * substitutions before each destructive boundary.
 */
export function captureAbandonFixtureOwnedDirs(params: {
  readonly sourceRoot: string;
  readonly pgDir: string;
  readonly archiveDir?: string;
}): AbandonFixtureOwnedDirs {
  const rootCap = tryCaptureOwnedDir(params.sourceRoot);
  const pgCap = tryCaptureOwnedDir(params.pgDir);
  const archCap =
    params.archiveDir !== undefined ? tryCaptureOwnedDir(params.archiveDir) : undefined;
  return {
    sourceRootPath: params.sourceRoot,
    sourceRoot: rootCap.identity,
    sourceRootCaptureError: rootCap.error,
    pgDirPath: params.pgDir,
    pgDir: pgCap.identity,
    pgDirCaptureError: pgCap.error,
    ...(params.archiveDir !== undefined
      ? {
          archiveDirPath: params.archiveDir,
          archiveDir: archCap?.identity ?? null,
          archiveDirCaptureError: archCap?.error ?? null,
        }
      : {}),
  };
}

function verifyOwnedDirSlot(
  label: 'sourceRoot' | 'pgDir' | 'archiveDir',
  currentPath: string,
  captured: OwnedPathIdentity | null | undefined,
  captureError: string | null | undefined
): { readonly ok: true } | { readonly ok: false; readonly reason: string } {
  if (captureError) {
    return { ok: false, reason: `owned ${label} capture failed (${captureError})` };
  }
  if (!captured) {
    return { ok: false, reason: `owned ${label} identity was never captured for ${currentPath}` };
  }
  return verifyOwnedDirIdentity(captured, currentPath, label);
}

export interface FinalizeAbandonFixtureParams {
  readonly fixtureId: string;
  readonly label: string;
  readonly sourceRoot: string;
  readonly pgDir: string;
  readonly archiveDir?: string;
  readonly ownedDirs?: AbandonFixtureOwnedDirs;
  readonly evidenceDir?: string;
  readonly requireRetention?: boolean;
  readonly testOutcome?: TestOutcome;
  readonly getTestOutcome?: () => TestOutcome;
  readonly isAborted?: () => boolean;
  readonly hookBudgetMs?: number;
  readonly now?: () => number;
  readonly testFailed?: boolean;
  readonly lifetimes: readonly FixtureLifetimeSummary[];
  readonly door?: AbandonDoorState;
  readonly proxyState?: AbandonProxyState;
  readonly stepTimeoutMs?: number;
  readonly disposeProxy: () => Promise<void>;
  readonly disposeArchive: () => void;
  readonly removeRoot?: (root: string) => void;
  readonly extraSecrets?: readonly string[];
}

export interface AbandonFixtureTeardownResult {
  readonly rootDeleted: boolean;
  readonly preservedReason: string | null;
  readonly receipt: RetainedPostgresLogReceipt | null;
}

function isLifetimeUnprovenOrOpen(item: FixtureLifetimeSummary, expectedDataDir: string): boolean {
  if (
    !item.closed ||
    item.closureVerification === 'inferred-unproven' ||
    item.closureVerification === 'unclosed'
  ) {
    return true;
  }
  const check = validateCheckedClusterStopReceipt(item.stopReceipt, {
    lifetimeId: item.lifetimeId,
    dataDir: expectedDataDir,
  });
  return !check.valid;
}

function describeUnclosedLifetime(item: FixtureLifetimeSummary, expectedDataDir: string): string {
  if (item.closureVerification === 'inferred-unproven') {
    return `${item.phase}:${item.lifetimeId ?? 'unknown'}(inferred-unproven: no ClusterStopReceipt)`;
  }
  if (item.stopReceipt === null) {
    const reason = item.startupError
      ? item.startupError
      : item.closed
        ? 'unproven: missing stopReceipt'
        : 'unclosed';
    return `${item.phase}:${item.lifetimeId ?? 'unknown'}(${reason})`;
  }
  const check = validateCheckedClusterStopReceipt(item.stopReceipt, {
    lifetimeId: item.lifetimeId,
    dataDir: expectedDataDir,
  });
  const reason = check.valid ? item.stopReceipt.reason : check.reason;
  return `${item.phase}:${item.lifetimeId ?? 'unknown'}(${reason})`;
}

/**
 * Coordinates AC-4 / abandon teardown in strict order inside ONE finalizer:
 * 1. Mark door & proxy states finalized so late-arriving boots/proxies stop immediately
 * 2. BEFORE any potentially slow stop, save provisional logs (`postgres.log`, `door.log`)
 *    and a provisional receipt honestly marked `provisional: true` / `closureStatus: 'provisional-unproven'`
 *    while preserving `sourceRoot` and `archive`
 * 3. Close open MCP clients (bounded), stop doors with all original deadlines intact,
 *    and dispose proxy (bounded)
 * 4. Check hook abort/timeout state and re-check tracked PostgreSQL lifetimes (requiring
 *    checked `ClusterStopReceipt`s — inferred lifetimes are never counted closed) + `postmaster.pid`
 * 5. Update `postgres.log` + `door.log` + `postgres-log-receipt.json` with final state
 * 6. Delete `sourceRoot` and dispose `archive` ONLY when zero errors occurred and outcome
 *    is proven `'passed'` (or `evidenceDir` retained final logs with zero errors)
 */
export async function finalizeAbandonFixture(
  params: FinalizeAbandonFixtureParams
): Promise<AbandonFixtureTeardownResult> {
  const now = params.now ?? (() => Date.now());
  const hookBudgetMs = params.hookBudgetMs ?? DEFAULT_ABANDON_HOOK_BUDGET_MS;
  const startedAtMs = now();
  const abortedAtStart = Boolean(params.isAborted?.());
  const errors: string[] = [];
  const allSecrets = [...(params.extraSecrets ?? []), ...(params.door?.secrets ?? [])];
  const stepTimeoutMs = params.stepTimeoutMs ?? DEFAULT_DISPOSAL_STEP_TIMEOUT_MS;
  let doorErrorRecorded = false;

  const baseOwnedDirs: AbandonFixtureOwnedDirs =
    params.ownedDirs ??
    captureAbandonFixtureOwnedDirs({
      sourceRoot: params.sourceRoot,
      pgDir: params.pgDir,
      ...(params.archiveDir !== undefined ? { archiveDir: params.archiveDir } : {}),
    });
  const effectiveArchiveDir = params.archiveDir ?? baseOwnedDirs.archiveDirPath;
  const ownedDirs: AbandonFixtureOwnedDirs =
    effectiveArchiveDir !== undefined && baseOwnedDirs.archiveDirPath === undefined
      ? (() => {
          const archCap = tryCaptureOwnedDir(effectiveArchiveDir);
          return {
            ...baseOwnedDirs,
            archiveDirPath: effectiveArchiveDir,
            archiveDir: archCap.identity,
            archiveDirCaptureError: archCap.error,
          };
        })()
      : baseOwnedDirs;

  const collectOwnedDirErrors = (scope: 'all' | 'archive-only'): string[] => {
    const found: string[] = [];
    if (scope === 'all') {
      const rootCheck = verifyOwnedDirSlot(
        'sourceRoot',
        params.sourceRoot,
        ownedDirs.sourceRoot,
        ownedDirs.sourceRootCaptureError
      );
      if (!rootCheck.ok) found.push(rootCheck.reason);
      const pgCheck = verifyOwnedDirSlot(
        'pgDir',
        params.pgDir,
        ownedDirs.pgDir,
        ownedDirs.pgDirCaptureError
      );
      if (!pgCheck.ok) found.push(pgCheck.reason);
    }
    if (effectiveArchiveDir !== undefined) {
      const archCheck = verifyOwnedDirSlot(
        'archiveDir',
        effectiveArchiveDir,
        ownedDirs.archiveDir,
        ownedDirs.archiveDirCaptureError
      );
      if (!archCheck.ok) found.push(archCheck.reason);
    }
    return found;
  };

  const writeRootDoorLog = (logsText: string): void => {
    const rootCheck = verifyOwnedDirSlot(
      'sourceRoot',
      params.sourceRoot,
      ownedDirs.sourceRoot,
      ownedDirs.sourceRootCaptureError
    );
    if (!rootCheck.ok) return;
    try {
      const redacted = redactEvidenceText(logsText, allSecrets).text;
      writeAtomicDurable(join(params.sourceRoot, 'door.log'), Buffer.from(redacted, 'utf8'));
    } catch (error) {
      errors.push(
        `sourceRoot door.log write failed: ${error instanceof Error ? error.message : String(error)}`
      );
    }
  };

  if (params.door) {
    params.door.finalized = true;
    if (params.door.pendingBoots > 0) {
      doorErrorRecorded = true;
      params.door.teardownFailed = true;
      const msg = `door boot still pending at finalization (${params.door.pendingBoots} pending); closure unproven`;
      params.door.teardownError = msg;
      errors.push(msg);
    }
  }

  if (params.proxyState) {
    params.proxyState.finalized = true;
    if (params.proxyState.pendingCreations > 0) {
      errors.push(
        `pending platform proxy creation at finalization (${params.proxyState.pendingCreations} pending); closure unproven`
      );
    }
  }

  const readCurrentOutcome = (): TestOutcome =>
    params.getTestOutcome?.() ??
    params.testOutcome ??
    (params.testFailed === true ? 'failed' : 'passed');

  // Step 2 (t97 M1 + D684): Write provisional logs and an honest unproven closure receipt
  // BEFORE running potentially slow client/door/proxy stop steps, so even a stop
  // that outlasts Vitest's default hook timeout or never settles leaves evidence on disk.
  const provisionalDoorParts: string[] = [];
  if (params.door?.logs) provisionalDoorParts.push(params.door.logs);
  for (const door of params.door?.doors ?? []) {
    try {
      const snapshot = door.logs();
      if (snapshot) provisionalDoorParts.push(snapshot);
    } catch {
      // Best-effort pre-stop door log snapshot.
    }
  }
  const provisionalDoorLogs =
    provisionalDoorParts.length > 0 ? provisionalDoorParts.join('\n') : undefined;

  if (params.evidenceDir !== undefined) {
    const hasPendingOrOpenDoor =
      (params.door?.doors.length ?? 0) > 0 ||
      (params.door?.pendingBoots ?? 0) > 0 ||
      (params.door?.teardownFailed ?? false);
    const provisionalUnclosed = params.lifetimes.filter((item) =>
      isLifetimeUnprovenOrOpen(item, params.pgDir)
    );
    const provisionalPidPresent = existsSync(join(params.pgDir, 'postmaster.pid'));
    const provisionalReasons = [
      'provisional: closure unproven pending stop completion',
      ...errors,
      ...(provisionalUnclosed.length > 0
        ? [
            `unclosed private PostgreSQL lifetime(s): ${provisionalUnclosed.map((item) => describeUnclosedLifetime(item, params.pgDir)).join(', ')}`,
          ]
        : []),
      ...(provisionalPidPresent ? [`postmaster.pid still present in ${params.pgDir}`] : []),
    ];
    try {
      retainPrivatePostgresLog({
        fixtureId: params.fixtureId,
        label: params.label,
        sourceRoot: params.sourceRoot,
        pgDir: params.pgDir,
        evidenceDir: params.evidenceDir,
        lifetimes: params.lifetimes,
        allLifetimesClosed: provisionalUnclosed.length === 0,
        postmasterPidPresent: provisionalPidPresent,
        doorLogs: provisionalDoorLogs,
        doorTeardownFailed: hasPendingOrOpenDoor,
        doorTeardownError:
          params.door?.teardownError ??
          (hasPendingOrOpenDoor
            ? 'provisional receipt written before door stop completed; closure unproven'
            : null),
        doorClosureReceipt: params.door?.closureReceipt ?? null,
        doorPendingBoots: params.door?.pendingBoots ?? 0,
        proxyPendingCreations: params.proxyState?.pendingCreations ?? 0,
        testOutcome: readCurrentOutcome(),
        provisional: true,
        closureStatus: 'provisional-unproven',
        rootDeleted: false,
        rootDeletionStatus: 'preserved',
        preservedReason: provisionalReasons.join('; '),
        extraSecrets: allSecrets,
      });
    } catch (error) {
      // Keep provisional error in `errors` (never silently dropped) while still
      // proceeding to stop active doors/clients/proxy below.
      errors.push(
        `provisional evidence retention failed: ${error instanceof Error ? error.message : String(error)}`
      );
    }
  } else if (provisionalDoorLogs !== undefined) {
    writeRootDoorLog(provisionalDoorLogs);
  }

  if (params.door) {
    for (const client of [...params.door.clients].reverse()) {
      try {
        await withStepTimeout('door client.close', () => client.close(), stepTimeoutMs);
      } catch (error) {
        errors.push(
          `door client.close failed: ${error instanceof Error ? error.message : String(error)}`
        );
      }
    }

    for (const door of [...params.door.doors].reverse()) {
      try {
        if (door.stopChecked) {
          const receipt = await door.stopChecked();
          params.door.closureReceipt = receipt;
        } else {
          await door.stop();
        }
      } catch (error) {
        doorErrorRecorded = true;
        params.door.teardownFailed = true;
        const msg = error instanceof Error ? error.message : String(error);
        params.door.teardownError = msg;
        if (error instanceof DoorOwnershipError && error.receipt !== undefined) {
          params.door.closureReceipt = error.receipt;
        }
        errors.push(`door stop failed: ${msg}`);
      } finally {
        const doorLogs = door.logs();
        params.door.logs = params.door.logs ? `${params.door.logs}\n${doorLogs}` : doorLogs;
      }
    }

    if (params.door.teardownFailed && !doorErrorRecorded) {
      errors.push(`door teardown failed: ${params.door.teardownError ?? 'unproven door closure'}`);
    } else if (params.door.closureReceipt !== null && !params.door.closureReceipt.closed) {
      if (!doorErrorRecorded) {
        errors.push(`door closure unproven: ${params.door.closureReceipt.error ?? 'closed=false'}`);
      }
    }
  }

  try {
    const proxyToDispose = params.proxyState?.proxy;
    await withStepTimeout(
      'proxy.dispose',
      () => (proxyToDispose ? proxyToDispose.dispose() : params.disposeProxy()),
      stepTimeoutMs
    );
  } catch (error) {
    errors.push(`proxy.dispose failed: ${error instanceof Error ? error.message : String(error)}`);
  }

  const elapsedAfterStopMs = Math.max(0, now() - startedAtMs);
  let hookBudgetExhausted = elapsedAfterStopMs >= hookBudgetMs;
  if (hookBudgetExhausted) {
    errors.push(
      `teardown exceeded original hook budget (${elapsedAfterStopMs}ms >= ${hookBudgetMs}ms); preserving evidence, root, and archive`
    );
  }

  const abortedAfterStop = Boolean(params.isAborted?.());
  if (abortedAfterStop) {
    errors.push(
      abortedAtStart
        ? 'test or hook signal was already aborted before teardown finished; preserving root and archive'
        : 'teardown hook aborted or timed out during stop; preserving root and archive'
    );
  }

  const unclosed = params.lifetimes.filter((item) => isLifetimeUnprovenOrOpen(item, params.pgDir));
  const allLifetimesClosed = unclosed.length === 0;
  if (!allLifetimesClosed) {
    errors.push(
      `unclosed private PostgreSQL lifetime(s): ${unclosed.map((item) => describeUnclosedLifetime(item, params.pgDir)).join(', ')}`
    );
  }

  const postmasterPidPresent = existsSync(join(params.pgDir, 'postmaster.pid'));
  if (postmasterPidPresent) {
    errors.push(`postmaster.pid still present in ${params.pgDir}`);
  }

  for (const dirErr of collectOwnedDirErrors('all')) {
    errors.push(dirErr);
  }

  if (params.requireRetention && params.evidenceDir === undefined) {
    errors.push(
      'mandatory AC-4 private PostgreSQL log retention requires HOLO_WAY_BACK_EVIDENCE_DIR'
    );
  }

  const resolvedOutcome: TestOutcome = readCurrentOutcome();

  let receipt: RetainedPostgresLogReceipt | null = null;
  if (params.evidenceDir !== undefined) {
    try {
      receipt = retainPrivatePostgresLog({
        fixtureId: params.fixtureId,
        label: params.label,
        sourceRoot: params.sourceRoot,
        pgDir: params.pgDir,
        evidenceDir: params.evidenceDir,
        lifetimes: params.lifetimes,
        allLifetimesClosed,
        postmasterPidPresent,
        doorLogs: params.door?.logs,
        doorTeardownFailed: params.door?.teardownFailed ?? false,
        doorTeardownError: params.door?.teardownError ?? null,
        doorClosureReceipt: params.door?.closureReceipt ?? null,
        doorPendingBoots: params.door?.pendingBoots ?? 0,
        proxyPendingCreations: params.proxyState?.pendingCreations ?? 0,
        testOutcome: resolvedOutcome,
        provisional: false,
        closureStatus: errors.length === 0 ? 'proven' : 'unproven',
        rootDeleted: false,
        rootDeletionStatus: 'preserved',
        preservedReason: errors.length > 0 ? errors.join('; ') : null,
        extraSecrets: allSecrets,
      });
    } catch (error) {
      errors.push(
        `private PostgreSQL log retention failed: ${error instanceof Error ? error.message : String(error)}`
      );
    }
  }

  // If the test failed or outcome is unknown and no separate evidenceDir retained
  // postgres.log, preserve sourceRoot on disk without throwing a spurious error.
  const preserveForOutcomeWithoutDir =
    errors.length === 0 &&
    (resolvedOutcome === 'failed' || resolvedOutcome === 'unknown') &&
    params.evidenceDir === undefined;

  if (
    params.evidenceDir === undefined &&
    (errors.length > 0 || preserveForOutcomeWithoutDir) &&
    params.door?.logs
  ) {
    writeRootDoorLog(params.door.logs);
  }

  const rewriteReceipt = (
    next: Pick<
      RetainedPostgresLogReceipt,
      'closureStatus' | 'rootDeleted' | 'rootDeletionStatus' | 'preservedReason'
    >,
    contextLabel: string
  ): void => {
    if (receipt === null || params.evidenceDir === undefined) return;
    try {
      const updated: RetainedPostgresLogReceipt = {
        ...receipt,
        ...next,
        preservedReason: redactOptionalText(next.preservedReason, allSecrets),
      };
      writeAtomicDurable(
        join(resolve(params.evidenceDir), params.fixtureId, 'postgres-log-receipt.json'),
        `${JSON.stringify(updated, null, 2)}\n`
      );
      receipt = updated;
    } catch (rewriteError) {
      errors.push(
        `receipt rewrite ${contextLabel} failed: ${rewriteError instanceof Error ? rewriteError.message : String(rewriteError)}`
      );
    }
  };

  // Re-check original hook budget, abort signal, and owned directory identities
  // immediately before destructive boundary #1 (sourceRoot removal).
  if (errors.length === 0 && !preserveForOutcomeWithoutDir) {
    const elapsedBeforeDeleteMs = Math.max(0, now() - startedAtMs);
    if (!hookBudgetExhausted && elapsedBeforeDeleteMs >= hookBudgetMs) {
      hookBudgetExhausted = true;
      errors.push(
        `teardown exceeded original hook budget before deletion (${elapsedBeforeDeleteMs}ms >= ${hookBudgetMs}ms); preserving evidence, root, and archive`
      );
    }
    if (!abortedAfterStop && Boolean(params.isAborted?.())) {
      errors.push(
        'teardown hook aborted or timed out before deletion; preserving root and archive'
      );
    }
    for (const dirErr of collectOwnedDirErrors('all')) {
      errors.push(`before root removal: ${dirErr}`);
    }
    if (errors.length > 0) {
      rewriteReceipt(
        {
          closureStatus: 'unproven',
          rootDeleted: false,
          rootDeletionStatus: 'preserved',
          preservedReason: errors.join('; '),
        },
        'after pre-deletion refusal'
      );
    }
  }

  let rootDeleted = false;
  if (errors.length === 0 && !preserveForOutcomeWithoutDir) {
    const remove =
      params.removeRoot ?? ((dir: string) => rmSync(dir, { recursive: true, force: true }));
    try {
      remove(params.sourceRoot);
      rootDeleted = true;
    } catch (error) {
      const rmMsg = `sourceRoot removal failed: ${error instanceof Error ? error.message : String(error)}`;
      errors.push(rmMsg);
      rewriteReceipt(
        {
          closureStatus: 'unproven',
          rootDeleted: false,
          rootDeletionStatus: 'delete-failed',
          preservedReason: rmMsg,
        },
        'after removal failure'
      );
    }

    if (rootDeleted) {
      // Immediately re-check original hook budget, abort signal, and owned archive
      // identity after root removal and BEFORE rewriting receipt as proven or
      // entering destructive boundary #2 (archive disposal).
      const elapsedAfterRootRemovalMs = Math.max(0, now() - startedAtMs);
      if (!hookBudgetExhausted && elapsedAfterRootRemovalMs >= hookBudgetMs) {
        hookBudgetExhausted = true;
        errors.push(
          `teardown exceeded original hook budget before archive disposal (${elapsedAfterRootRemovalMs}ms >= ${hookBudgetMs}ms); preserving evidence and archive`
        );
      }
      if (!abortedAfterStop && Boolean(params.isAborted?.())) {
        errors.push(
          'teardown hook aborted or timed out before archive disposal; preserving evidence and archive'
        );
      }
      for (const dirErr of collectOwnedDirErrors('archive-only')) {
        errors.push(`before archive disposal: ${dirErr}`);
      }

      if (errors.length > 0) {
        rewriteReceipt(
          {
            closureStatus: 'unproven',
            rootDeleted: true,
            rootDeletionStatus: 'deleted',
            preservedReason: errors.join('; '),
          },
          'after post-root-removal refusal'
        );
      } else {
        rewriteReceipt(
          {
            closureStatus: 'proven',
            rootDeleted: true,
            rootDeletionStatus: 'deleted',
            preservedReason: null,
          },
          'after root deletion'
        );
      }
    }
  }

  // Final re-check immediately before destructive boundary #2 (archive disposal),
  // covering both the preserveForOutcomeWithoutDir path and any overrun/change
  // during the post-root receipt rewrite.
  if (errors.length === 0) {
    const elapsedBeforeArchiveMs = Math.max(0, now() - startedAtMs);
    if (!hookBudgetExhausted && elapsedBeforeArchiveMs >= hookBudgetMs) {
      hookBudgetExhausted = true;
      errors.push(
        `teardown exceeded original hook budget before archive disposal (${elapsedBeforeArchiveMs}ms >= ${hookBudgetMs}ms); preserving evidence and archive`
      );
    }
    if (!abortedAfterStop && Boolean(params.isAborted?.())) {
      errors.push(
        'teardown hook aborted or timed out before archive disposal; preserving evidence and archive'
      );
    }
    for (const dirErr of collectOwnedDirErrors('archive-only')) {
      errors.push(`before archive disposal: ${dirErr}`);
    }
    if (errors.length > 0) {
      rewriteReceipt(
        {
          closureStatus: 'unproven',
          rootDeleted,
          rootDeletionStatus: rootDeleted ? 'deleted' : 'preserved',
          preservedReason: errors.join('; '),
        },
        'after pre-archive refusal'
      );
    }
  }

  if (errors.length === 0) {
    try {
      params.disposeArchive();
    } catch (error) {
      errors.push(
        `archive.dispose failed: ${error instanceof Error ? error.message : String(error)}`
      );
      rewriteReceipt(
        {
          closureStatus: 'unproven',
          rootDeleted,
          rootDeletionStatus: rootDeleted ? 'deleted' : 'preserved',
          preservedReason: errors.join('; '),
        },
        'after archive disposal failure'
      );
    }
  }

  if (errors.length > 0) {
    const redactedErrors = redactEvidenceText(errors.join('; '), allSecrets).text;
    const rootStatus = rootDeleted
      ? `sourceRoot already deleted at ${params.sourceRoot}`
      : `sourceRoot preserved at ${params.sourceRoot}`;
    throw new Error(`AC-4 fixture teardown failed (${rootStatus}): ${redactedErrors}`);
  }

  return {
    rootDeleted,
    preservedReason: preserveForOutcomeWithoutDir
      ? `test outcome '${resolvedOutcome}' without HOLO_WAY_BACK_EVIDENCE_DIR; preserved private fixture root and postgres.log`
      : null,
    receipt,
  };
}

export interface FinalizeWayBackRootParams {
  readonly fixtureId: string;
  readonly sourceRoot: string;
  readonly evidenceDir?: string;
  readonly requireRetention?: boolean;
  readonly testOutcome?: TestOutcome;
  readonly testFailed?: boolean;
  readonly doorLogs?: string;
  readonly doorClosureReceipt?: DoorClosureReceipt | Record<string, unknown> | null;
  readonly teardownFailed: boolean;
  readonly teardownError?: string | null;
  readonly extraSecrets?: readonly string[];
  readonly removeRoot?: (root: string) => void;
}

export interface WayBackRootTeardownResult {
  readonly rootDeleted: boolean;
  readonly preservedReason: string | null;
  readonly retentionError: string | null;
  readonly preservedForOutcome: boolean;
  readonly preservedForFailedTest: boolean;
  readonly retainedReceiptPath: string | null;
}

function findTranscriptFiles(root: string): string[] {
  const found: string[] = [];
  if (!existsSync(root)) return found;
  const walk = (dir: string): void => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (entry.isSymbolicLink()) continue;
      const full = join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.isFile() && entry.name === 'transcript.json') found.push(full);
    }
  };
  walk(root);
  return found;
}

/**
 * Retains way-back transcripts and door logs before deletion; preserves root
 * on teardown failure, mandatory-retention refusal, or failed/unknown test
 * outcome without an evidence directory.
 */
export function finalizeWayBackRoot(params: FinalizeWayBackRootParams): WayBackRootTeardownResult {
  const errors: string[] = [];
  let retentionError: string | null = null;
  const appendRetentionError = (msg: string): void => {
    retentionError = retentionError ? `${retentionError}; ${msg}` : msg;
    errors.push(msg);
  };

  if (params.teardownFailed) {
    errors.push(params.teardownError ?? 'way-back fixture teardown failed');
  }

  if (params.requireRetention && params.evidenceDir === undefined) {
    appendRetentionError(
      'mandatory way-back fixture evidence retention requires HOLO_WAY_BACK_EVIDENCE_DIR'
    );
  }

  const resolvedOutcome: TestOutcome =
    params.testOutcome ??
    (params.testFailed === true ? 'failed' : params.testFailed === false ? 'passed' : 'unknown');

  let retainedReceiptPath: string | null = null;
  if (params.evidenceDir !== undefined) {
    try {
      const safeBase = assertSafeRetentionDir(params.evidenceDir, params.sourceRoot);
      const destDir = join(safeBase, params.fixtureId);
      mkdirSync(destDir, { recursive: true, mode: 0o700 });

      const transcripts = findTranscriptFiles(params.sourceRoot).map((file) => {
        const rel = relative(params.sourceRoot, file);
        const raw = readFileSync(file);
        const { text, evidence } = redactEvidenceText(raw.toString('utf8'), params.extraSecrets);
        const targetBytes = evidence.redacted ? Buffer.from(text, 'utf8') : raw;
        const persisted = writeAtomicDurable(join(destDir, 'transcripts', rel), targetBytes);
        return {
          relativePath: rel,
          sourceSha256: sha256Hex(raw),
          retainedSha256: sha256Hex(persisted),
          retainedReadBackVerified: true,
          redaction: evidence,
        };
      });

      let doorLogRedaction: RedactionEvidence | null = null;
      let doorLogSha256: string | null = null;
      if (params.doorLogs !== undefined) {
        const { text, evidence } = redactEvidenceText(params.doorLogs, params.extraSecrets);
        const persisted = writeAtomicDurable(join(destDir, 'door.log'), Buffer.from(text, 'utf8'));
        doorLogRedaction = evidence;
        doorLogSha256 = sha256Hex(persisted);
      }

      retainedReceiptPath = join(destDir, 'way-back-receipt.json');
      writeAtomicDurable(
        retainedReceiptPath,
        `${JSON.stringify(
          {
            format: 'holocron-way-back-fixture-evidence/v1',
            fixtureId: params.fixtureId,
            sourceRoot: params.sourceRoot,
            teardownFailed: params.teardownFailed,
            teardownError: redactOptionalText(params.teardownError, params.extraSecrets),
            doorClosureReceipt: redactDoorReceipt(params.doorClosureReceipt, params.extraSecrets),
            doorLogSha256,
            doorLogRedaction,
            transcripts,
            testOutcome: resolvedOutcome,
            testFailed: outcomeToTestFailed(resolvedOutcome),
            rootDeleted: false,
            rootDeletionStatus: 'preserved',
            preservedReason: redactOptionalText(
              errors.length > 0 ? errors.join('; ') : null,
              params.extraSecrets
            ),
            retainedAt: new Date().toISOString(),
          },
          null,
          2
        )}\n`
      );
    } catch (error) {
      appendRetentionError(
        `way-back evidence retention failed: ${error instanceof Error ? error.message : String(error)}`
      );
    }
  }

  const preserveForOutcomeWithoutDir =
    errors.length === 0 &&
    (resolvedOutcome === 'failed' || resolvedOutcome === 'unknown') &&
    params.evidenceDir === undefined;

  if (
    preserveForOutcomeWithoutDir &&
    params.doorLogs !== undefined &&
    existsSync(params.sourceRoot)
  ) {
    try {
      const { text } = redactEvidenceText(params.doorLogs, params.extraSecrets);
      writeAtomicDurable(join(params.sourceRoot, 'door.log'), Buffer.from(text, 'utf8'));
    } catch (error) {
      appendRetentionError(
        `way-back outcome door.log preservation failed: ${error instanceof Error ? error.message : String(error)}`
      );
    }
  }

  let rootDeleted = false;
  if (errors.length === 0 && !preserveForOutcomeWithoutDir) {
    const remove =
      params.removeRoot ?? ((dir: string) => rmSync(dir, { recursive: true, force: true }));
    try {
      remove(params.sourceRoot);
      rootDeleted = true;
    } catch (error) {
      const rmMsg = `way-back sourceRoot removal failed: ${error instanceof Error ? error.message : String(error)}`;
      appendRetentionError(rmMsg);
      if (retainedReceiptPath !== null) {
        try {
          const current = JSON.parse(readFileSync(retainedReceiptPath, 'utf8')) as Record<
            string,
            unknown
          >;
          writeAtomicDurable(
            retainedReceiptPath,
            `${JSON.stringify(
              {
                ...current,
                rootDeleted: false,
                rootDeletionStatus: 'delete-failed',
                preservedReason: redactOptionalText(rmMsg, params.extraSecrets),
              },
              null,
              2
            )}\n`
          );
        } catch (rewriteError) {
          appendRetentionError(
            `way-back receipt rewrite after removal failure failed: ${rewriteError instanceof Error ? rewriteError.message : String(rewriteError)}`
          );
        }
      }
    }

    if (rootDeleted && retainedReceiptPath !== null) {
      try {
        const current = JSON.parse(readFileSync(retainedReceiptPath, 'utf8')) as Record<
          string,
          unknown
        >;
        writeAtomicDurable(
          retainedReceiptPath,
          `${JSON.stringify(
            {
              ...current,
              rootDeleted: true,
              rootDeletionStatus: 'deleted',
              preservedReason: null,
            },
            null,
            2
          )}\n`
        );
      } catch (rewriteError) {
        appendRetentionError(
          `way-back receipt rewrite after root deletion failed: ${rewriteError instanceof Error ? rewriteError.message : String(rewriteError)}`
        );
      }
    }
  }

  return {
    rootDeleted,
    preservedReason: redactOptionalText(
      errors.length > 0
        ? errors.join('; ')
        : preserveForOutcomeWithoutDir
          ? `way-back test outcome '${resolvedOutcome}' without HOLO_WAY_BACK_EVIDENCE_DIR; preserved root, transcripts, and door.log`
          : null,
      params.extraSecrets
    ),
    retentionError: redactOptionalText(retentionError, params.extraSecrets),
    preservedForOutcome: preserveForOutcomeWithoutDir && retentionError === null,
    preservedForFailedTest:
      preserveForOutcomeWithoutDir && resolvedOutcome === 'failed' && retentionError === null,
    retainedReceiptPath,
  };
}
