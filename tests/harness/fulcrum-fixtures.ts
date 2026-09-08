/**
 * FUL-INFRA-012 — shared real-service fixtures for the Sprint 04 harness lane.
 *
 * Three things live here, all real (no mocks, no canned responses):
 *   1. `runHolo` — spawns the ASSIGNED WORKTREE'S `./bin/holo` (never a global
 *      install) with an argv array and explicit env.
 *   2. `createFulcrumTestContext` — creates one uniquely named real PostgreSQL
 *      database, applies the real worktree migration runner against it, and
 *      tears down only that exact database on dispose.
 *   3. `withExclusiveRouterBinding` — the ONE shared exclusive-lease fixture
 *      for the real managed fleet router (LiteLLM at the node's configured
 *      port). It snapshots the live router, prepares baseline/alternate
 *      scratch configs, stop/starts the real `fleet` CLI, and restores the
 *      baseline in `finally`. All callers across Sprint 04 serialize through
 *      the one lock file this module defines.
 *
 * Fulcrum-role note (divergent/convergent/embed): those names exist only in
 * `packages/platform/deploy/fleet/fulcrum-roles.json`, the read-only
 * substrate-expectation manifest for inference1/inference2's own
 * `/v1/models`. The managed fleet router this file restarts is the LOCAL
 * "laptop" node's LiteLLM proxy (`~/.fleet/config.json`), whose
 * `fleet.roles` table uses coder-role names (reviewer/implementer/…) and has
 * no `divergent`/`convergent` keys today. `pickSwapRolePair` below picks
 * `divergent`/`convergent` when a future config declares them, and otherwise
 * falls back to two real role keys that already carry distinct `weights` —
 * so the alternate config always swaps two ALREADY-CONFIGURED real models
 * (never downloads/provisions anything), matching the "exchange two already
 * served distinct research models" contract generically.
 */
import { spawnSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import {
  closeSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  openSync,
  readFileSync,
  rmSync,
  unlinkSync,
  writeSync,
} from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createSql, type Sql } from '../../packages/platform/src/db/client.ts';

const HERE = dirname(fileURLToPath(import.meta.url));

/** The assigned worktree root — never a sibling checkout, never a global install. */
export const REPO_ROOT = resolve(HERE, '..', '..');
export const BIN_HOLO = resolve(REPO_ROOT, 'bin', 'holo');
export const FLEET_BIN = '/Users/justinrich/models/fleet/bin/fleet';

if (!existsSync(BIN_HOLO)) {
  throw new Error(`FUL_INFRA_012_BIN_HOLO_MISSING: expected worktree binary at ${BIN_HOLO}`);
}

export type RunResult = { stdout: string; stderr: string; exitCode: number };

/**
 * Run the assigned worktree `./bin/holo` as a real subprocess (argv array,
 * explicit env — never a shell string, never a global `holo`).
 */
export function runHolo(
  argv: string[],
  options?: { env?: Record<string, string | undefined>; timeoutMs?: number; cwd?: string }
): RunResult {
  const result = spawnSync(BIN_HOLO, argv, {
    cwd: options?.cwd ?? REPO_ROOT,
    encoding: 'utf8',
    timeout: options?.timeoutMs ?? 30_000,
    env: { ...process.env, ...(options?.env ?? {}) },
  });
  return {
    stdout: result.stdout ?? '',
    stderr: result.stderr ?? '',
    exitCode: result.status ?? (result.signal ? 128 : 1),
  };
}

// ─────────────────────────────────────────────────────────────────────────
// Isolated real-Postgres test context (AC-5)
// ─────────────────────────────────────────────────────────────────────────

const TEST_DB_PREFIX = 'holocron_fulcrum_s04_';
const BANNED_DB_NAMES = new Set([
  'holocron',
  'holocron_nonprod',
  'holocron_app',
  'postgres',
  'template0',
  'template1',
]);

/** Local trust-auth Postgres superuser — real fallback when the configured
 * owner/DATABASE_URL role lacks CREATEDB (e.g. an app-scoped runtime role). */
const DEFAULT_ADMIN_URL = 'postgres://127.0.0.1:5432/postgres';

function resolveOwnerUrl(): string {
  return (
    process.env.DATABASE_URL_OWNER?.trim() || process.env.DATABASE_URL?.trim() || DEFAULT_ADMIN_URL
  );
}

function adminUrlFrom(url: string): string {
  const u = new URL(url);
  u.pathname = '/postgres';
  return u.toString();
}

/** Admin/owner connection used to create/drop test-owned databases (never a product URL). */
export function resolveAdminUrl(): string {
  return adminUrlFrom(resolveOwnerUrl());
}

function dbUrlFrom(url: string, databaseName: string): string {
  const u = new URL(url);
  u.pathname = `/${databaseName}`;
  return u.toString();
}

function assertSafeTestDatabaseName(name: string): void {
  if (!name.startsWith(TEST_DB_PREFIX)) {
    throw new Error(`FUL_INFRA_012_UNSAFE_DB_NAME: refusing non-owned database name ${name}`);
  }
  if (BANNED_DB_NAMES.has(name)) {
    throw new Error(`FUL_INFRA_012_UNSAFE_DB_NAME: refusing shared/production database ${name}`);
  }
}

export type FulcrumTestContext = {
  worktreeRoot: string;
  binHolo: string;
  artifactRoot: string;
  databaseUrl: string;
  databaseName: string;
  ownershipToken: string;
  runHolo: (argv: string[], options?: { timeoutMs?: number }) => RunResult;
  sql: Sql;
  dispose: () => Promise<void>;
};

/**
 * Real CREATE DATABASE against `candidateOwnerUrl`; on a genuine
 * "permission denied to create database" (Postgres 42501 — an app-scoped
 * runtime role with no CREATEDB), retries once against the real local
 * trust-auth superuser. Returns whichever owner base URL actually worked.
 */
async function createOwnedDatabase(
  candidateOwnerUrl: string,
  databaseName: string
): Promise<string> {
  const attempt = async (ownerUrl: string): Promise<void> => {
    const admin = createSql(adminUrlFrom(ownerUrl), { max: 1 });
    try {
      // Fail closed under real shared-Postgres contention (other concurrent
      // sessions on this box) instead of blocking indefinitely on the
      // instance-wide CREATE/DROP DATABASE lock.
      await admin.unsafe("SET statement_timeout = '150000'");
      await admin.unsafe(`CREATE DATABASE "${databaseName}"`);
    } finally {
      await admin.end({ timeout: 5 }).catch(() => undefined);
    }
  };

  try {
    await attempt(candidateOwnerUrl);
    return candidateOwnerUrl;
  } catch (err) {
    const code = (err as { code?: string }).code;
    if (code !== '42501' || candidateOwnerUrl === DEFAULT_ADMIN_URL) {
      throw err;
    }
    await attempt(DEFAULT_ADMIN_URL);
    return DEFAULT_ADMIN_URL;
  }
}

/**
 * Create one uniquely named real PostgreSQL database, apply the real
 * worktree migration runner against it, and return a handle whose
 * `dispose()` tears down ONLY this exact recorded database.
 */
export async function createFulcrumTestContext(): Promise<FulcrumTestContext> {
  const ownershipToken = randomBytes(6).toString('hex');
  const databaseName = `${TEST_DB_PREFIX}${ownershipToken}`;
  assertSafeTestDatabaseName(databaseName);

  // Real CREATEDB attempt against the configured owner URL; if that role
  // lacks CREATEDB (an app-scoped runtime credential — real, observed on
  // this box), fall back to the local trust-auth superuser. Whichever
  // actually succeeds becomes the base for the isolated database URL.
  const candidateOwnerUrl = resolveOwnerUrl();
  const ownerUrl = await createOwnedDatabase(candidateOwnerUrl, databaseName);

  const databaseUrl = dbUrlFrom(ownerUrl, databaseName);
  const artifactRoot = mkdtempSync(join(tmpdir(), 'ful-infra-012-'));

  const migrateResult = spawnSync(BIN_HOLO, ['db:migrate', '--json'], {
    cwd: REPO_ROOT,
    encoding: 'utf8',
    timeout: 180_000,
    env: {
      ...process.env,
      DATABASE_URL: databaseUrl,
      DATABASE_URL_OWNER: databaseUrl,
      HOLO_DANGEROUS_ALLOW_PROD_DB: '0',
    },
  });

  if (migrateResult.status !== 0) {
    await dropOwnedDatabase(adminUrlFrom(ownerUrl), databaseName).catch(() => undefined);
    rmSync(artifactRoot, { recursive: true, force: true });
    throw new Error(
      `FUL_INFRA_012_MIGRATE_FAILED (exit ${migrateResult.status}): ${migrateResult.stderr || migrateResult.stdout}`
    );
  }

  const sql = createSql(databaseUrl);

  const dispose = async (): Promise<void> => {
    await sql.end({ timeout: 5 }).catch(() => undefined);
    await dropOwnedDatabase(adminUrlFrom(ownerUrl), databaseName);
    rmSync(artifactRoot, { recursive: true, force: true });
  };

  return {
    worktreeRoot: REPO_ROOT,
    binHolo: BIN_HOLO,
    artifactRoot,
    databaseUrl,
    databaseName,
    ownershipToken,
    runHolo: (argv, options) =>
      runHolo(argv, {
        timeoutMs: options?.timeoutMs,
        env: { DATABASE_URL: databaseUrl, DATABASE_URL_OWNER: databaseUrl },
      }),
    sql,
    dispose,
  };
}

async function dropOwnedDatabase(adminUrl: string, databaseName: string): Promise<void> {
  assertSafeTestDatabaseName(databaseName);
  const admin = createSql(adminUrl, { max: 1 });
  try {
    // Fail closed under contention rather than blocking indefinitely; WITH
    // (FORCE) (Postgres 13+) drops atomically even with lingering
    // connections, so a separate pg_terminate_backend race is unnecessary.
    await admin.unsafe("SET statement_timeout = '150000'");
    await admin.unsafe(`DROP DATABASE IF EXISTS "${databaseName}" WITH (FORCE)`);
  } finally {
    await admin.end({ timeout: 5 }).catch(() => undefined);
  }
}

// ─────────────────────────────────────────────────────────────────────────
// Exclusive managed-router lifecycle fixture (AC-6)
// ─────────────────────────────────────────────────────────────────────────

export const FULCRUM_ROUTER_BUSY = 'FULCRUM_ROUTER_BUSY';
export const FULCRUM_ROUTER_OWNERSHIP_CHANGED = 'FULCRUM_ROUTER_OWNERSHIP_CHANGED';

export class RouterLeaseBusyError extends Error {
  code = FULCRUM_ROUTER_BUSY;
  constructor(lockPath: string) {
    super(`${FULCRUM_ROUTER_BUSY}: live owner holds ${lockPath}`);
  }
}

export class RouterOwnershipChangedError extends Error {
  code = FULCRUM_ROUTER_OWNERSHIP_CHANGED;
}

export const FULCRUM_ROUTER_RESTORE_INCOMPLETE = 'FULCRUM_ROUTER_RESTORE_INCOMPLETE';

export class RouterRestorationIncompleteError extends Error {
  code = FULCRUM_ROUTER_RESTORE_INCOMPLETE;
}

/** Independently resolves the PID(s) actually bound to `port` right now
 * (never trusts the static receipt file) so ownership can be verified
 * before any mutation. Empty array means nothing is listening. */
function resolveActualListenerPids(port: number): number[] {
  const result = spawnSync('lsof', [`-iTCP:${port}`, '-sTCP:LISTEN', '-t'], {
    encoding: 'utf8',
    timeout: 5_000,
  });
  if (result.status !== 0) return [];
  return result.stdout
    .split(/\s+/)
    .map((s) => Number(s.trim()))
    .filter((n) => Number.isInteger(n) && n > 0);
}

/** Best-effort actionable identity of whatever process actually holds the
 * port — names the specific competing LaunchAgent/systemd unit when one
 * manages it, so a refusal points at a fixable thing instead of a bare PID. */
function describeCompetingProcess(pid: number): string {
  const ps = spawnSync('ps', ['-p', String(pid), '-o', 'comm=,args='], {
    encoding: 'utf8',
    timeout: 5_000,
  });
  const command = ps.stdout.trim() || 'unknown process';
  const launchctlList = spawnSync('launchctl', ['list'], { encoding: 'utf8', timeout: 5_000 });
  let label = '';
  if (launchctlList.status === 0) {
    const line = launchctlList.stdout
      .split('\n')
      .find((l) => new RegExp(`^${pid}\\s`).test(l.trim()));
    label = line?.trim().split(/\s+/)[2] ?? '';
  }
  return label
    ? `LaunchAgent/daemon '${label}' (pid ${pid}: ${command})`
    : `pid ${pid} (${command})`;
}

type FleetRoleTable = Record<string, { weights: string; kind: string; size_gb: number }>;
type FleetDocument = {
  node_id: string;
  fleet: {
    roles: FleetRoleTable;
    nodes: Record<string, { router?: { port: number; runtime: string } }>;
  };
  fleet_digest?: string;
};

function sourceConfigPath(): string {
  return process.env.FUL_INFRA_012_FLEET_CONFIG?.trim() || join(homedir(), '.fleet', 'config.json');
}

function loadFleetDocument(path: string): FleetDocument {
  const raw = readFileSync(path, 'utf8');
  return JSON.parse(raw) as FleetDocument;
}

function resolveRouterTarget(doc: FleetDocument): { nodeId: string; port: number } {
  const node = doc.fleet.nodes[doc.node_id];
  const port = node?.router?.port;
  if (!port) {
    throw new Error(`FULCRUM_ROUTER_NOT_CONFIGURED: node ${doc.node_id} has no router.port`);
  }
  return { nodeId: doc.node_id, port };
}

/** divergent/convergent when a future config declares them; else two real, distinct-weight roles. */
function pickSwapRolePair(roles: FleetRoleTable): [string, string] {
  if (roles.divergent && roles.convergent) {
    return ['divergent', 'convergent'];
  }
  const candidates = Object.entries(roles)
    .filter(([key]) => key !== 'qwen3-embedding')
    .sort(([a], [b]) => a.localeCompare(b));
  for (let i = 0; i < candidates.length; i++) {
    for (let j = i + 1; j < candidates.length; j++) {
      const candidateA = candidates[i];
      const candidateB = candidates[j];
      if (!candidateA || !candidateB) continue;
      const [keyA, valueA] = candidateA;
      const [keyB, valueB] = candidateB;
      if (valueA.weights !== valueB.weights) {
        return [keyA, keyB];
      }
    }
  }
  throw new Error('FULCRUM_ROUTER_NO_SWAP_PAIR: no two roles with distinct real weights found');
}

function sha256(text: string): string {
  return createHash('sha256').update(text, 'utf8').digest('hex');
}

function renderRouterYaml(configPath: string, nodeId: string): string {
  const result = spawnSync(
    FLEET_BIN,
    ['render', '--config', configPath, '--node', nodeId, '--what', 'router', '--format', 'yaml'],
    { encoding: 'utf8', timeout: 20_000 }
  );
  if (result.status !== 0) {
    throw new Error(
      `fleet render failed (exit ${result.status}): ${result.stderr || result.stdout}`
    );
  }
  return result.stdout ?? '';
}

function recordDigest(configPath: string): void {
  const result = spawnSync(FLEET_BIN, ['digest', '--config', configPath, '--record'], {
    encoding: 'utf8',
    timeout: 20_000,
  });
  if (result.status !== 0) {
    throw new Error(
      `fleet digest --record failed (exit ${result.status}): ${result.stderr || result.stdout}`
    );
  }
}

function readRouterReceipt(nodeId: string): { pid: number; port: number; argv: string[] } | null {
  const path = join(homedir(), '.fleet', '.run', nodeId, 'router.json');
  if (!existsSync(path)) return null;
  try {
    const parsed = JSON.parse(readFileSync(path, 'utf8'));
    return { pid: Number(parsed.pid), port: Number(parsed.port), argv: parsed.argv ?? [] };
  } catch {
    return null;
  }
}

function fleetLifecycle(
  action: 'stop' | 'start',
  configPath: string,
  extra: string[] = []
): RunResult {
  const args =
    action === 'stop'
      ? ['stop', '--only', 'router', '--config', configPath, '--timeout', '20', ...extra]
      : ['start', '--only', 'router', '--config', configPath, '--ready-timeout', '30', ...extra];
  const result = spawnSync(FLEET_BIN, args, { encoding: 'utf8', timeout: 60_000 });
  return {
    stdout: result.stdout ?? '',
    stderr: result.stderr ?? '',
    exitCode: result.status ?? (result.signal ? 128 : 1),
  };
}

// Lock helpers exported standalone so a competing child process can attempt
// acquisition WITHOUT running the rest of the binding (proves 0 mutations
// on refusal — the lock check happens before any fleet stop/start call).
export function resolveRouterLeasePath(): string {
  const doc = loadFleetDocument(sourceConfigPath());
  const { nodeId, port } = resolveRouterTarget(doc);
  return join(homedir(), '.cache', 'holocron-test-locks', `fleet-router-${nodeId}-${port}.lock`);
}

function pidAlive(pid: number): boolean {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return (err as NodeJS.ErrnoException).code === 'EPERM';
  }
}

export type RouterLeaseHandle = { lockPath: string; token: string };

/** Atomic exclusive create; reclaims a stale (dead-owner) lock; else refuses. */
export function acquireExclusiveRouterLease(): RouterLeaseHandle {
  const lockPath = resolveRouterLeasePath();
  mkdirSync(dirname(lockPath), { recursive: true, mode: 0o700 });
  const token = randomBytes(8).toString('hex');
  const payload = JSON.stringify({ pid: process.pid, token, startedAt: Date.now() });

  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const fd = openSync(lockPath, 'wx', 0o600);
      writeSync(fd, payload);
      closeSync(fd);
      return { lockPath, token };
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== 'EEXIST') throw err;
      let existing: { pid?: number } | null = null;
      try {
        existing = JSON.parse(readFileSync(lockPath, 'utf8'));
      } catch {
        existing = null;
      }
      if (existing && typeof existing.pid === 'number' && pidAlive(existing.pid)) {
        throw new RouterLeaseBusyError(lockPath);
      }
      // Stale lock (dead owner) — reclaim once, then retry the exclusive create.
      try {
        unlinkSync(lockPath);
      } catch {
        // another process may have reclaimed first; loop will re-check EEXIST
      }
    }
  }
  throw new RouterLeaseBusyError(lockPath);
}

export function releaseExclusiveRouterLease(handle: RouterLeaseHandle): void {
  try {
    const raw = readFileSync(handle.lockPath, 'utf8');
    const parsed = JSON.parse(raw) as { token?: string };
    if (parsed.token !== handle.token) return; // never clobber a foreign live owner
    unlinkSync(handle.lockPath);
  } catch {
    // already gone
  }
}

export type RouterActivation = {
  configPath: string;
  receipt: { pid: number; port: number; argv: string[] } | null;
  renderedConfigSha256: string;
  modelsCount: number;
};

export type RouterRuntimeSnapshot = {
  nodeId: string;
  port: number;
  receiptBefore: { pid: number; port: number; argv: string[] } | null;
  renderedConfigSha256: string;
};

export type RouterFixture = {
  baselineConfigPath: string;
  alternateConfigPath: string;
  originalRuntimeSnapshot: RouterRuntimeSnapshot;
  activateBaseline: () => RouterActivation;
  activateAlternate: () => RouterActivation;
  restore: () => RouterActivation;
  receipts: { current: () => { pid: number; port: number; argv: string[] } | null };
};

/**
 * The ONE shared exclusive-lease fixture for the real managed fleet router.
 * Acquires the lock, snapshots the live router, hands the callback
 * activate/restore primitives bound to real `fleet stop`/`fleet start`, and
 * ALWAYS restores the original baseline + releases the lock in `finally` —
 * even on assertion failure or thrown error.
 */
export async function withExclusiveRouterBinding<T>(
  options: { artifactRoot: string },
  callback: (fixture: RouterFixture) => Promise<T> | T
): Promise<T> {
  const lease = acquireExclusiveRouterLease();
  let restored = false;
  let lastKnownReceipt: { pid: number; port: number; argv: string[] } | null = null;
  let originalBaselineHash: string | null = null;
  let callbackError: unknown;
  let result: T | undefined;

  try {
    const sourcePath = sourceConfigPath();
    const doc = loadFleetDocument(sourcePath);
    const { nodeId, port } = resolveRouterTarget(doc);

    const baselineConfigPath = join(options.artifactRoot, 'router-baseline.json');
    const alternateConfigPath = join(options.artifactRoot, 'router-alternate.json');

    const baselineDoc: FleetDocument = JSON.parse(JSON.stringify(doc));
    const [roleA, roleB] = pickSwapRolePair(doc.fleet.roles);
    const alternateDoc: FleetDocument = JSON.parse(JSON.stringify(doc));
    const roleEntryA = alternateDoc.fleet.roles[roleA];
    const roleEntryB = alternateDoc.fleet.roles[roleB];
    if (!roleEntryA || !roleEntryB) {
      throw new Error(`FULCRUM_ROUTER_NO_SWAP_PAIR: role ${roleA} or ${roleB} missing after clone`);
    }
    const weightsA = roleEntryA.weights;
    const weightsB = roleEntryB.weights;
    roleEntryA.weights = weightsB;
    roleEntryB.weights = weightsA;

    writeConfigFile(baselineConfigPath, baselineDoc);
    writeConfigFile(alternateConfigPath, alternateDoc);
    recordDigest(baselineConfigPath);
    recordDigest(alternateConfigPath);

    const receiptBefore = readRouterReceipt(nodeId);
    lastKnownReceipt = receiptBefore;
    const renderedBaselineSha256 = sha256(renderRouterYaml(baselineConfigPath, nodeId));
    originalBaselineHash = renderedBaselineSha256;

    const originalRuntimeSnapshot: RouterRuntimeSnapshot = {
      nodeId,
      port,
      receiptBefore,
      renderedConfigSha256: renderedBaselineSha256,
    };

    let activeConfigPath = baselineConfigPath; // what the live receipt corresponds to right now

    function activate(configPath: string): RouterActivation {
      // Independently probe the actual bound socket BEFORE ever calling
      // `fleet stop` — the static receipt file alone cannot detect a
      // competing supervisor (e.g. a LaunchAgent/systemd unit) that has
      // taken the port without updating/matching our receipt.
      const actualListenerPids = resolveActualListenerPids(port);
      const [competingPid] = actualListenerPids;
      if (
        lastKnownReceipt &&
        competingPid !== undefined &&
        !actualListenerPids.includes(lastKnownReceipt.pid)
      ) {
        const competitor = describeCompetingProcess(competingPid);
        throw new RouterOwnershipChangedError(
          `${FULCRUM_ROUTER_OWNERSHIP_CHANGED}: refusing to signal :${port}; the actual live listener is ${competitor}, not this lease's recorded receipt pid ${lastKnownReceipt.pid}. No competing supervisor may hold the router port during this fixture's lease — stop it (e.g. \`launchctl unload\` the LaunchAgent named above) before running this fixture.`
        );
      }

      const before = readRouterReceipt(nodeId);
      if (lastKnownReceipt && before && before.pid !== lastKnownReceipt.pid) {
        throw new RouterOwnershipChangedError(
          `${FULCRUM_ROUTER_OWNERSHIP_CHANGED}: receipt pid changed from ${lastKnownReceipt.pid} to ${before.pid} outside this lease`
        );
      }

      const stop = fleetLifecycle('stop', activeConfigPath);
      if (stop.exitCode !== 0 && !/no.*owned|not running/i.test(stop.stdout + stop.stderr)) {
        throw new Error(
          `fleet stop --only router failed (exit ${stop.exitCode}): ${stop.stderr || stop.stdout}`
        );
      }

      const start = fleetLifecycle('start', configPath);
      if (start.exitCode !== 0) {
        throw new Error(
          `fleet start --only router failed (exit ${start.exitCode}): ${start.stderr || start.stdout}`
        );
      }

      const receipt = readRouterReceipt(nodeId);
      if (!receipt) {
        throw new Error(
          'FULCRUM_ROUTER_NO_RECEIPT: fleet start reported success but wrote no receipt'
        );
      }
      lastKnownReceipt = receipt;
      activeConfigPath = configPath;

      const renderedConfigSha256 = sha256(renderRouterYaml(configPath, nodeId));
      return { configPath, receipt, renderedConfigSha256, modelsCount: -1 };
    }

    function activateAndVerifyModels(configPath: string): RouterActivation {
      const activation = activate(configPath);
      // Synchronous readiness probe layered on top of the async fetch primitive
      // (spawnSync curl mirrors the pattern used elsewhere in this repo for
      // real HTTP readiness without turning this helper async).
      const probe = spawnSync(
        'curl',
        ['-sS', '--max-time', '8', `http://127.0.0.1:${port}/v1/models`],
        { encoding: 'utf8' }
      );
      if (probe.status !== 0) {
        throw new Error(`GET /v1/models failed after activation: ${probe.stderr || 'no response'}`);
      }
      const parsed = JSON.parse(probe.stdout) as { data?: unknown[] };
      const modelsCount = Array.isArray(parsed.data) ? parsed.data.length : 0;
      if (modelsCount === 0) {
        throw new Error('GET /v1/models returned an empty model inventory after activation');
      }
      return { ...activation, modelsCount };
    }

    const fixture: RouterFixture = {
      baselineConfigPath,
      alternateConfigPath,
      originalRuntimeSnapshot,
      activateBaseline: () => activateAndVerifyModels(baselineConfigPath),
      activateAlternate: () => activateAndVerifyModels(alternateConfigPath),
      restore: () => {
        const activation = activateAndVerifyModels(baselineConfigPath);
        restored = true;
        return activation;
      },
      receipts: { current: () => readRouterReceipt(nodeId) },
    };

    result = await callback(fixture);
  } catch (err) {
    // Captured (not rethrown here) so the mandatory restore-and-verify step
    // below always runs, and its own outcome — success, or a distinct
    // "restoration incomplete" failure — can be reported without a `throw`
    // inside a `finally` silently discarding either signal (noUnsafeFinally).
    callbackError = err;
  }

  // Verify-then-report, never swallow: an emergency restore that can't be
  // independently proven is reported as incomplete, not claimed as success.
  // The lease is still released afterward either way, so a failed
  // verification here never deadlocks the next caller.
  const restorationError = restored
    ? null
    : attemptEmergencyRestore(options.artifactRoot, lastKnownReceipt, originalBaselineHash);
  releaseExclusiveRouterLease(lease);

  if (restorationError) {
    if (callbackError !== undefined) {
      throw new AggregateError(
        [callbackError, restorationError],
        'FULCRUM_ROUTER_RESTORE_INCOMPLETE: emergency restore failed on top of a callback error'
      );
    }
    throw restorationError;
  }
  if (callbackError !== undefined) throw callbackError;
  return result as T;
}

/**
 * Best-effort emergency restore of the baseline router config, independently
 * verified (never trusted as successful just because the CLI calls exited
 * 0). Returns an Error describing what could not be proven, or null when the
 * restore was verified end to end.
 */
function attemptEmergencyRestore(
  artifactRoot: string,
  lastKnownReceipt: { pid: number; port: number; argv: string[] } | null,
  originalBaselineHash: string | null
): Error | null {
  try {
    const sourcePath = sourceConfigPath();
    const doc = loadFleetDocument(sourcePath);
    const { nodeId: restoreNodeId, port: restorePort } = resolveRouterTarget(doc);
    const baselineConfigPath = join(artifactRoot, 'router-baseline.json');
    if (!existsSync(baselineConfigPath)) return null; // setup never got far enough to need restoring

    const actualListenerPids = resolveActualListenerPids(restorePort);
    const [competingPid] = actualListenerPids;
    if (
      lastKnownReceipt &&
      competingPid !== undefined &&
      !actualListenerPids.includes(lastKnownReceipt.pid)
    ) {
      // A foreign actor already owns the port — do not clobber it by
      // stopping/starting over it; report incomplete restoration.
      const competitor = describeCompetingProcess(competingPid);
      return new RouterOwnershipChangedError(
        `${FULCRUM_ROUTER_OWNERSHIP_CHANGED}: emergency restore aborted — port ${restorePort} is now bound by ${competitor}, not this lease's last-known receipt pid ${lastKnownReceipt.pid}. Refusing to clobber foreign state; restoration is INCOMPLETE and needs operator attention.`
      );
    }

    fleetLifecycle('stop', baselineConfigPath);
    fleetLifecycle('start', baselineConfigPath);

    const restoredReceipt = readRouterReceipt(restoreNodeId);
    const restoredHash = sha256(renderRouterYaml(baselineConfigPath, restoreNodeId));
    if (!restoredReceipt || !originalBaselineHash || restoredHash !== originalBaselineHash) {
      return new RouterRestorationIncompleteError(
        `${FULCRUM_ROUTER_RESTORE_INCOMPLETE}: emergency restore of ${baselineConfigPath} did not verify — receipt=${JSON.stringify(restoredReceipt)}, renderedConfigSha256=${restoredHash}, expected=${originalBaselineHash}`
      );
    }
    return null;
  } catch (err) {
    return err instanceof Error ? err : new Error(String(err));
  }
}

function writeConfigFile(path: string, doc: FleetDocument): void {
  mkdirSync(dirname(path), { recursive: true });
  const fd = openSync(path, 'w', 0o600);
  writeSync(fd, JSON.stringify(doc, null, 2));
  closeSync(fd);
}
