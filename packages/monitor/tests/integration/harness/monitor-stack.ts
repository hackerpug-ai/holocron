/**
 * MON-002 — `openMonitorStack()`: a run-scoped stack of REAL Workers a test can
 * build, drive and tear down.
 *
 * The monitor's whole job is to notice that a page stopped serving or started
 * serving the wrong thing, and to say so. Proving that inside a test needs four
 * things production cannot give:
 *
 * 1. a **target** page whose answer the test flips (`ok`, `wrong`, `down`),
 * 2. a **sink** that records the monitor's alert POSTs — read back from what was
 *    POSTed, never from a canned list,
 * 3. a **door** to break, so a probe that only works from inside the account
 *    cannot pass, and
 * 4. the monitor's own **database**, so a later flow can read what the cron
 *    wrote.
 *
 * Every one of them is deployed to the operator's Cloudflare account with
 * `wrangler` and carries the prefix `hm-e2e-<run>`, so two runs started in the
 * same second never share a Worker, a database or a client. `teardown()` removes
 * all of it — on the normal path, on a failed boot, and on SIGINT/SIGTERM.
 *
 * What this file deliberately does NOT do:
 *
 * - It never fires the monitor's cron by hand. There is no manual-cron route
 *   here and no `--test-scheduled`: the deployed Worker runs on Cloudflare's
 *   real cron, which is the one thing the flows exist to prove.
 * - It never writes a secret to a file or a log. The target's per-run mode
 *   secret and each `wrangler secret put` value travel through a process's
 *   stdin, stay in this module's memory, and are scrubbed from every error this
 *   file throws. The door client's key is read from the CLI's own stdout line
 *   and never interpolated into an error.
 * - It never deploys a name that could collide with production
 *   (`holocron-monitor`, `holocron-archive`, `holocron-web`): every name starts
 *   with `hm-e2e-`.
 *
 * The door copy is deployed from a generated temporary config built from
 * `packages/archive/wrangler.jsonc`'s `env.preview` block at run time — its D1,
 * R2, Vectorize and AI bindings and its vars, with no `triggers` — so the copy
 * reads and writes exactly the preview stack's client table and never runs the
 * archive's every-minute recovery sweep from a second Worker.
 */
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';

/** `packages/monitor/tests/integration/harness` → the package this harness deploys. */
const HERE = import.meta.dirname;
const PACKAGE_DIR = path.resolve(HERE, '..', '..', '..');
const REPO_ROOT = path.resolve(PACKAGE_DIR, '..', '..');
const ARCHIVE_DIR = path.join(REPO_ROOT, 'packages', 'archive');

/** The monitor's own deploy unit (MON-001), read as data — never hand-copied. */
const MONITOR_CONFIG_PATH = path.join(PACKAGE_DIR, 'wrangler.jsonc');
const MONITOR_MIGRATIONS_DIR = path.join(PACKAGE_DIR, 'migrations');

/** The door's deploy unit, read only for its `env.preview` bindings. */
const ARCHIVE_CONFIG_PATH = path.join(ARCHIVE_DIR, 'wrangler.jsonc');

/** The two Worker sources this harness deploys. */
const WORKERS_DIR = path.join(HERE, 'workers');
const TARGET_ENTRY = path.join(WORKERS_DIR, 'target.ts');
const SINK_ENTRY = path.join(WORKERS_DIR, 'sink.ts');

/** The operator CLI that issues and revokes the door client. */
const HOLO_BIN = path.join(REPO_ROOT, 'bin', 'holo');

/**
 * The package's OWN pinned `wrangler` (4.127.1), not whatever sits on PATH:
 * resolving the package's `bin/wrangler.js` and spawning it with this Node
 * process keeps every deploy on the version the lockfile pins.
 */
const WRANGLER_BIN = path.join(
  path.dirname(createRequire(import.meta.url).resolve('wrangler/package.json')),
  'bin',
  'wrangler.js'
);

/** A deploy uploads a bundle and waits for the edge: give it room, then fail. */
const DEPLOY_TIMEOUT_MS = 300_000;
/** One D1 statement or migration on the real database. */
const D1_TIMEOUT_MS = 240_000;
/** Any other wrangler or `holo` call. */
const CLI_TIMEOUT_MS = 240_000;
/** A delete is one API call; a hang is a bug, not a slow account. */
const DELETE_TIMEOUT_MS = 180_000;

/** The preview environment whose bindings and client table the door copy uses. */
const PREVIEW_ENV = 'preview';

/** The marker the canary page carries when it is the page the canary expects. */
const CANARY_MARKER = 'holocron-canary-serving';

/** The header and the secret name the target's control route demands. */
const MODE_SECRET_HEADER = 'x-monitor-mode-secret';
const MODE_SECRET_NAME = 'MODE_SECRET';

/** The daily heartbeat, restated as data; a flow may shorten it through options. */
const DEFAULT_HEARTBEAT_EVERY_MINUTES = '1440';

/** The three answers the target page can be made to give. */
export type TargetMode = 'ok' | 'wrong' | 'down';

/** One alert POST, as the sink recorded it. */
export interface SinkMessage {
  readonly id: number;
  readonly title: string;
  readonly body: string;
  readonly arrivedAt: string;
  readonly outcome: 'accepted' | 'refused';
}

/** A deployed Worker and the real address it answers on. */
export interface StackWorker {
  readonly name: string;
  readonly url: string;
}

/** The run-scoped door copy and the read-only client issued for it. */
export interface StackDoor {
  readonly name: string;
  readonly url: string;
  readonly client: { readonly name: string; readonly scopes: string };
}

/** The three secrets the monitor reads at run time. */
export interface MonitorSecrets {
  readonly ALERT_WEBHOOK_URL: string;
  readonly CANARY_URL: string;
  readonly DOOR_PROBE_KEY?: string;
}

/**
 * Everything `deployMonitor()` needs, decided once when the stack opens. It is
 * a real type rather than a closure so the deploy can be named and reasoned
 * about on its own.
 */
export interface MonitorDeployment {
  /** `hm-e2e-<run>-monitor`. */
  readonly name: string;
  /** The run-scoped database the deployed Worker binds as `DB`. */
  readonly database: { readonly name: string; readonly id: string };
  /** The generated temporary config this deploy reads. */
  readonly configPath: string;
  /** The Worker entry point, resolved from `packages/monitor/wrangler.jsonc`. */
  readonly main: string;
  readonly accountId?: string;
  readonly compatibilityDate: string;
  readonly compatibilityFlags: readonly string[];
  readonly crons: readonly string[];
  /** Non-secret vars from the package config, plus this run's overrides. */
  readonly vars: Readonly<Record<string, string>>;
  /** `HEARTBEAT_EVERY_MINUTES`, from the stack options. */
  readonly heartbeatEveryMinutes: string;
  /** Registers the Worker the moment it is live, and flips `monitor.deployed`. */
  readonly onDeployed: (name: string) => void;
}

/** The monitor this stack can deploy: its name, its database and the deploy. */
export interface StackMonitor {
  readonly name: string;
  readonly database: string;
  readonly deployed: boolean;
  /** The task file's `deployMonitor(secrets)`, bound to this run. */
  deploy(secrets: MonitorSecrets): void;
}

/** What `openMonitorStack()` hands a test. */
export interface MonitorStack {
  readonly runId: string;
  readonly target: StackWorker;
  readonly sink: StackWorker;
  readonly monitor: StackMonitor;
  /** Present only with `door: true`. */
  readonly door?: StackDoor;
  /** Switches the target's page through its guarded control route. */
  setTargetMode(mode: TargetMode): Promise<void>;
  /** Reads the sink's ledger over HTTP. */
  messages(): Promise<readonly SinkMessage[]>;
  /** Reads `probe_results` from the run-scoped database with the real CLI. */
  probeRows(): Promise<readonly Record<string, unknown>[]>;
  /** Removes every Worker, the database and the door client. Idempotent. */
  teardown(): Promise<void>;
}

export interface OpenMonitorStackOptions {
  /**
   * Deploy the monitor Worker too. Defaults to `true`: this is the monitor's
   * stack, and a caller that wants only the fixtures says so. The deploy fails
   * closed while `packages/monitor/src/index.ts` does not exist (MON-003).
   */
  readonly monitor?: boolean;
  /** Deploy a run-scoped copy of the archive door. Defaults to `false`. */
  readonly door?: boolean;
  /** `HEARTBEAT_EVERY_MINUTES` for the deployed monitor. */
  readonly heartbeatEveryMinutes?: string;
  /** Reuse a run id instead of minting one (a retry, a re-entrant gate). */
  readonly runId?: string;
}

/** One CLI invocation's outcome; never a canned value. */
export interface CliResult {
  readonly exit: number;
  readonly stdout: string;
  readonly stderr: string;
}

/** The subset of a wrangler config this harness reads; wrangler does the parsing. */
interface ResolvedConfig {
  readonly name?: string;
  readonly main?: string;
  readonly compatibility_date?: string;
  readonly compatibility_flags?: readonly string[];
  readonly account_id?: string;
  readonly workers_dev?: boolean;
  readonly triggers?: { readonly crons?: readonly string[] };
  readonly vars?: Readonly<Record<string, string>>;
  readonly d1_databases?: readonly {
    readonly binding: string;
    readonly database_name?: string;
    readonly database_id?: string;
    readonly migrations_dir?: string;
  }[];
  readonly r2_buckets?: readonly Record<string, unknown>[];
  readonly vectorize?: readonly Record<string, unknown>[];
  readonly ai?: Record<string, unknown>;
}

/** Everything a stack created, so teardown can undo exactly that and no more. */
interface StackResources {
  readonly runId: string;
  readonly prefix: string;
  readonly tmpDir: string;
  readonly workers: string[];
  readonly databases: string[];
  readonly heartbeatEveryMinutes: string;
  readonly signals: { readonly onSignal: (signal: NodeJS.Signals) => void };
  accountId?: string;
  compatibilityDate?: string;
  clientName?: string;
  /** The door client's key; memory only, and installed as a Worker secret. */
  doorKey?: string;
  /** The target's per-run control secret; memory only, never serialized. */
  modeSecret?: string;
  monitorDeployed: boolean;
  disposed: boolean;
}

/**
 * Builds the run-scoped stack. Every resource is recorded the moment it exists,
 * and a failure tears down everything created so far and rethrows — so a
 * half-built stack never survives its own error.
 */
export async function openMonitorStack(
  options: OpenMonitorStackOptions = {}
): Promise<MonitorStack> {
  const runId = options.runId ?? freshRunId();
  const prefix = `hm-e2e-${runId}`;
  const resources: StackResources = {
    runId,
    prefix,
    tmpDir: mkdtempSync(path.join(os.tmpdir(), `${prefix}-`)),
    workers: [],
    databases: [],
    heartbeatEveryMinutes: options.heartbeatEveryMinutes ?? DEFAULT_HEARTBEAT_EVERY_MINUTES,
    monitorDeployed: false,
    disposed: false,
    signals: {
      onSignal: (signal) => {
        // A run killed from a terminal still leaves nothing billable behind.
        try {
          teardownResources(resources);
        } catch (error) {
          console.error(`[MON-002] teardown after ${signal} failed: ${describe(error)}`);
        }
        process.exit(signal === 'SIGINT' ? 130 : 143);
      },
    },
  };
  process.once('SIGINT', resources.signals.onSignal);
  process.once('SIGTERM', resources.signals.onSignal);

  try {
    const monitorPackage = await readWranglerConfig(MONITOR_CONFIG_PATH);
    resources.accountId = monitorPackage.account_id;
    resources.compatibilityDate = monitorPackage.compatibility_date ?? '2026-07-22';

    const target = deployTarget(resources);
    const sink = deploySink(resources);
    const door = options.door === true ? await deployDoor(resources) : undefined;

    // The monitor's own database exists from the start: `probeRows()` reads it
    // whether or not the cron Worker is deployed, and teardown removing it is
    // what proves the stack left no database behind.
    const database = createDatabase(resources, 'monitor');
    const monitorName = `${prefix}-monitor`;
    const deployment: MonitorDeployment = {
      name: monitorName,
      database,
      configPath: path.join(resources.tmpDir, `${monitorName}.json`),
      main: resolveMain(monitorPackage),
      accountId: resources.accountId,
      compatibilityDate: resources.compatibilityDate,
      compatibilityFlags: monitorPackage.compatibility_flags ?? [],
      crons: monitorPackage.triggers?.crons ?? [],
      vars: {
        ...(monitorPackage.vars ?? {}),
        HEARTBEAT_EVERY_MINUTES: resources.heartbeatEveryMinutes,
        ...(door === undefined ? {} : { DOOR_PROBE_URL: `${door.url}/mcp` }),
      },
      heartbeatEveryMinutes: resources.heartbeatEveryMinutes,
      onDeployed: (name) => {
        resources.workers.push(name);
        resources.monitorDeployed = true;
      },
    };

    if (options.monitor !== false) {
      deployMonitor(deployment, {
        ALERT_WEBHOOK_URL: sink.url,
        CANARY_URL: `${target.url}/d/canary`,
        ...(resources.doorKey === undefined ? {} : { DOOR_PROBE_KEY: resources.doorKey }),
      });
    }

    const stack: MonitorStack = {
      runId,
      target,
      sink,
      monitor: {
        name: monitorName,
        database: database.name,
        get deployed() {
          return resources.monitorDeployed;
        },
        deploy: (secrets) => {
          deployMonitor(deployment, secrets);
        },
      },
      ...(door === undefined ? {} : { door }),
      setTargetMode: async (mode) => {
        const response = await fetch(new URL('/__mode', target.url), {
          method: 'PUT',
          headers: {
            'content-type': 'application/json',
            [MODE_SECRET_HEADER]: modeSecretOf(resources),
          },
          body: JSON.stringify({ mode }),
        });
        if (response.status !== 200) {
          throw new Error(
            `the target refused mode ${mode} (HTTP ${response.status}): ${await response.text()}`
          );
        }
      },
      messages: async () => {
        const response = await fetch(new URL('/messages', sink.url));
        if (!response.ok) {
          throw new Error(`the sink refused a read of its ledger (HTTP ${response.status})`);
        }
        const payload = (await response.json()) as { messages?: SinkMessage[] };
        return payload.messages ?? [];
      },
      probeRows: async () => probeRows(resources),
      teardown: async () => {
        teardownResources(resources);
      },
    };
    return stack;
  } catch (error) {
    try {
      teardownResources(resources);
    } catch (teardownError) {
      throw new Error(
        `${describe(error)}\nand teardown after the failed boot also failed: ${describe(teardownError)}`
      );
    }
    throw error;
  }
}

/**
 * The task file's `deployMonitor(secrets)`: applies the monitor's migration to
 * the run-scoped database, deploys `packages/monitor` as `hm-e2e-<run>-monitor`
 * with a generated temporary config pointing at that database, and installs the
 * three secrets through stdin.
 *
 * The Worker keeps its package config's crons, so it runs on Cloudflare's real
 * schedule — the reason every flow waits minutes instead of firing a handler.
 */
export function deployMonitor(deployment: MonitorDeployment, secrets: MonitorSecrets): void {
  if (secrets.ALERT_WEBHOOK_URL === '' || secrets.CANARY_URL === '') {
    throw new Error('deployMonitor needs ALERT_WEBHOOK_URL and CANARY_URL');
  }

  writeJson(deployment.configPath, {
    name: deployment.name,
    main: deployment.main,
    compatibility_date: deployment.compatibilityDate,
    ...(deployment.compatibilityFlags.length === 0
      ? {}
      : { compatibility_flags: [...deployment.compatibilityFlags] }),
    ...(deployment.accountId === undefined ? {} : { account_id: deployment.accountId }),
    // The monitor is reached by its cron triggers, not by a reader, so it
    // publishes no hostname — exactly like production.
    workers_dev: false,
    ...(deployment.crons.length === 0 ? {} : { triggers: { crons: [...deployment.crons] } }),
    d1_databases: [
      {
        binding: 'DB',
        database_name: deployment.database.name,
        database_id: deployment.database.id,
        migrations_dir: MONITOR_MIGRATIONS_DIR,
      },
    ],
    vars: { ...deployment.vars },
  });

  // The schema first: the cron fires within a minute of the deploy and would
  // fail against an empty database.
  mustWrangler(
    ['d1', 'migrations', 'apply', 'DB', '--remote', '--config', deployment.configPath],
    `applying the monitor migration to ${deployment.database.name}`,
    { timeoutMs: D1_TIMEOUT_MS }
  );
  mustWrangler(
    ['deploy', '--config', deployment.configPath, '--name', deployment.name],
    `deploying ${deployment.name}`,
    { timeoutMs: DEPLOY_TIMEOUT_MS }
  );
  deployment.onDeployed(deployment.name);

  for (const [name, value] of Object.entries(secrets)) {
    if (value === undefined) continue;
    // `--secrets-file` would put the value on disk; `secret put` reads stdin.
    mustWrangler(
      ['secret', 'put', name, '--config', deployment.configPath, '--name', deployment.name],
      `installing ${name} on ${deployment.name}`,
      { stdin: `${value}\n` }
    );
    rememberSecret(value);
  }
}

/**
 * Runs the package's pinned wrangler and returns its outcome. Never throws and
 * never interprets: the caller decides what a status means.
 */
export function askWrangler(
  args: readonly string[],
  options: { readonly cwd?: string; readonly stdin?: string; readonly timeoutMs?: number } = {}
): CliResult {
  return spawnThenCollect(process.execPath, [WRANGLER_BIN, ...args], {
    cwd: options.cwd ?? PACKAGE_DIR,
    stdin: options.stdin,
    timeoutMs: options.timeoutMs ?? CLI_TIMEOUT_MS,
  });
}

/** Runs the real operator CLI (`bin/holo`): how a door client key comes to exist. */
export function askHolo(
  args: readonly string[],
  options: { readonly cwd?: string; readonly timeoutMs?: number } = {}
): CliResult {
  return spawnThenCollect(HOLO_BIN, args, {
    cwd: options.cwd ?? REPO_ROOT,
    timeoutMs: options.timeoutMs ?? CLI_TIMEOUT_MS,
  });
}

// ---------------------------------------------------------------------------
// The three deploy steps
// ---------------------------------------------------------------------------

/** The throwaway canary page: mode `ok` until a test flips it. */
function deployTarget(resources: StackResources): StackWorker {
  const name = `${resources.prefix}-target`;
  const configPath = path.join(resources.tmpDir, `${name}.json`);
  writeJson(configPath, {
    name,
    main: TARGET_ENTRY,
    compatibility_date: resources.compatibilityDate,
    ...(resources.accountId === undefined ? {} : { account_id: resources.accountId }),
    // The fixture needs an address: the test reads this page over real HTTP.
    workers_dev: true,
    durable_objects: { bindings: [{ name: 'CANARY', class_name: 'CanaryMode' }] },
    migrations: [{ tag: 'v1', new_sqlite_classes: ['CanaryMode'] }],
    vars: { CANARY_MARKER },
  });

  const deployed = mustWrangler(
    ['deploy', '--config', configPath, '--name', name],
    `deploying ${name}`,
    {
      timeoutMs: DEPLOY_TIMEOUT_MS,
    }
  );
  resources.workers.push(name);
  const url = deployUrl(deployed.stdout, name);

  // The per-run shared secret is minted here, sent to the Worker as a secret
  // over stdin, and kept only in this run's memory — never in a file, a config
  // or a log.
  const secret = randomHex(24);
  mustWrangler(
    ['secret', 'put', MODE_SECRET_NAME, '--config', configPath, '--name', name],
    `installing ${MODE_SECRET_NAME} on ${name}`,
    { stdin: `${secret}\n` }
  );
  resources.modeSecret = secret;
  rememberSecret(secret);
  return { name, url };
}

/** The throwaway alert sink: an empty ledger until something POSTs. */
function deploySink(resources: StackResources): StackWorker {
  const name = `${resources.prefix}-sink`;
  const configPath = path.join(resources.tmpDir, `${name}.json`);
  writeJson(configPath, {
    name,
    main: SINK_ENTRY,
    compatibility_date: resources.compatibilityDate,
    ...(resources.accountId === undefined ? {} : { account_id: resources.accountId }),
    workers_dev: true,
    durable_objects: { bindings: [{ name: 'SINK', class_name: 'SinkRecords' }] },
    migrations: [{ tag: 'v1', new_sqlite_classes: ['SinkRecords'] }],
  });

  const deployed = mustWrangler(
    ['deploy', '--config', configPath, '--name', name],
    `deploying ${name}`,
    {
      timeoutMs: DEPLOY_TIMEOUT_MS,
    }
  );
  resources.workers.push(name);
  return { name, url: deployUrl(deployed.stdout, name) };
}

/**
 * A run-scoped copy of the archive door on the preview stack's bindings.
 *
 * Deployed from a generated config carrying `env.preview` verbatim — the D1 the
 * preview client rows live in, the same R2, Vectorize and AI — with no
 * `triggers`, so the copy does not run the archive's every-minute recovery
 * sweep. The task file spells this as `wrangler deploy --env preview --name
 * … --triggers false`; on the pinned wrangler 4.127.1 `--triggers false` is
 * sent to the API as the cron string `false`, which the API refuses with
 * "invalid cron string: false [code: 10100]" and the command exits 1 — so the
 * config is generated instead. Bindings, name and outcome are the same.
 */
async function deployDoor(resources: StackResources): Promise<StackDoor> {
  const preview = await readWranglerConfig(ARCHIVE_CONFIG_PATH, PREVIEW_ENV);
  const name = `${resources.prefix}-door`;
  const configPath = path.join(resources.tmpDir, `${name}.json`);
  const accountId = preview.account_id ?? resources.accountId;
  writeJson(configPath, {
    name,
    main: resolveMain(preview),
    compatibility_date: preview.compatibility_date ?? resources.compatibilityDate,
    ...(preview.compatibility_flags === undefined || preview.compatibility_flags.length === 0
      ? {}
      : { compatibility_flags: [...preview.compatibility_flags] }),
    ...(accountId === undefined ? {} : { account_id: accountId }),
    workers_dev: true,
    ...(preview.d1_databases === undefined ? {} : { d1_databases: preview.d1_databases }),
    ...(preview.r2_buckets === undefined ? {} : { r2_buckets: preview.r2_buckets }),
    ...(preview.vectorize === undefined || preview.vectorize.length === 0
      ? {}
      : { vectorize: preview.vectorize }),
    ...(preview.ai === undefined ? {} : { ai: preview.ai }),
    ...(preview.vars === undefined ? {} : { vars: preview.vars }),
  });

  const deployed = mustWrangler(
    ['deploy', '--config', configPath, '--name', name],
    `deploying ${name}`,
    {
      cwd: ARCHIVE_DIR,
      timeoutMs: DEPLOY_TIMEOUT_MS,
    }
  );
  resources.workers.push(name);
  const url = deployUrl(deployed.stdout, name);

  // A read-only client on the PREVIEW stack: the copy reads that database, so
  // the key is real without any write ever reaching production.
  const clientName = `monitor-e2e-${resources.runId}`;
  const issued = askHolo([
    'clients',
    'issue',
    clientName,
    '--scopes',
    'archive:read',
    '--env',
    PREVIEW_ENV,
  ]);
  if (issued.exit !== 0) {
    // `stdout` is deliberately not interpolated: on the success path it holds
    // the secret, and an error that echoed it would leak the key.
    throw new Error(
      `holo clients issue ${clientName} exited ${issued.exit}: ${redact(issued.stderr)}`
    );
  }
  resources.clientName = clientName;
  resources.doorKey = issuedSecret(issued.stdout);
  rememberSecret(resources.doorKey);
  return { name, url, client: { name: clientName, scopes: 'archive:read' } };
}

// ---------------------------------------------------------------------------
// Databases
// ---------------------------------------------------------------------------

/** Creates the run-scoped database and reads its id from the real D1 list. */
function createDatabase(resources: StackResources, suffix: string): { name: string; id: string } {
  const name = `${resources.prefix}-${suffix}`;
  mustWrangler(['d1', 'create', name], `creating the database ${name}`, {
    timeoutMs: D1_TIMEOUT_MS,
  });
  resources.databases.push(name);

  const listed = mustWrangler(['d1', 'list', '--json'], 'listing D1 databases', {
    timeoutMs: D1_TIMEOUT_MS,
  });
  const row = parseJsonArray<{ name: string; uuid: string }>(listed.stdout).find(
    (candidate) => candidate.name === name
  );
  if (row === undefined) {
    throw new Error(`wrangler created ${name} but its D1 list does not name it`);
  }
  return { name, id: row.uuid };
}

/** Reads `probe_results` from the run-scoped database with the pinned CLI. */
function probeRows(resources: StackResources): readonly Record<string, unknown>[] {
  const database = `${resources.prefix}-monitor`;
  const read = mustWrangler(
    [
      'd1',
      'execute',
      database,
      '--remote',
      '--json',
      '--command',
      'SELECT * FROM probe_results ORDER BY at ASC',
    ],
    `reading probe_results from ${database}`,
    { timeoutMs: D1_TIMEOUT_MS }
  );
  const payload = parseJsonArray<{ results?: Record<string, unknown>[] }>(read.stdout);
  return payload[0]?.results ?? [];
}

// ---------------------------------------------------------------------------
// Teardown
// ---------------------------------------------------------------------------

/**
 * Removes everything this stack created, in the one order that cannot leave a
 * Worker bound to a database that is already gone. Safe to call twice: the
 * second call is a no-op, which is what lets `afterAll` and the failed-boot
 * path call it after the test already did.
 */
function teardownResources(resources: StackResources): void {
  if (resources.disposed) return;
  resources.disposed = true;
  removeSignalHandlers(resources);

  const failures: string[] = [];
  if (resources.clientName !== undefined) {
    const revoked = askHolo(['clients', 'revoke', resources.clientName, '--env', PREVIEW_ENV]);
    if (revoked.exit !== 0) {
      failures.push(
        `holo clients revoke ${resources.clientName} exited ${revoked.exit}: ${redact(revoked.stderr)}`
      );
    }
  }

  for (const name of [...resources.workers].reverse()) {
    const deleted = askWrangler(['delete', '--name', name], { timeoutMs: DELETE_TIMEOUT_MS });
    if (deleted.exit !== 0) {
      failures.push(
        `wrangler delete --name ${name} exited ${deleted.exit}: ${redact(deleted.stderr)}`
      );
    }
  }

  for (const database of resources.databases) {
    const dropped = askWrangler(['d1', 'delete', database, '-y'], { timeoutMs: D1_TIMEOUT_MS });
    if (dropped.exit !== 0) {
      failures.push(
        `wrangler d1 delete ${database} exited ${dropped.exit}: ${redact(dropped.stderr)}`
      );
    }
  }

  rmSync(resources.tmpDir, { recursive: true, force: true });

  if (failures.length > 0) {
    throw new Error(`teardown left resources behind:\n${failures.join('\n')}`);
  }
}

// ---------------------------------------------------------------------------
// Plumbing
// ---------------------------------------------------------------------------

function modeSecretOf(resources: StackResources): string {
  if (resources.modeSecret === undefined) {
    throw new Error('the target was deployed without a mode secret');
  }
  return resources.modeSecret;
}

function freshRunId(): string {
  // `2026-11-08T21:59:59.123Z` → `20261108t215959z`, plus 4 hex characters, so
  // two runs in the same second still never share a resource name.
  const stamp = new Date()
    .toISOString()
    .replace(/\.\d+Z$/, 'z')
    .replace(/[-:]/g, '')
    .toLowerCase();
  return `${stamp}-${randomHex(2)}`;
}

/**
 * `size` random bytes as lower-case hex, from the Web Crypto the runtime
 * provides. Used for the run id's suffix and the target's per-run secret; the
 * secret never leaves this process except as a Worker secret on stdin.
 */
function randomHex(size: number): string {
  const buffer = new Uint8Array(size);
  crypto.getRandomValues(buffer);
  return [...buffer].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

function writeJson(target: string, value: unknown): void {
  writeFileSync(target, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
}

/** Resolves the entry point wrangler will bundle. */
function resolveMain(config: ResolvedConfig): string {
  if (config.main === undefined || config.main === '') {
    throw new Error(`${String(config.name)} declares no \`main\``);
  }
  return path.isAbsolute(config.main) ? config.main : path.resolve(PACKAGE_DIR, config.main);
}

/** Wrangler's own parser, so a JSONC config needs no hand-written stripping. */
async function readWranglerConfig(configPath: string, env?: string): Promise<ResolvedConfig> {
  const loaded = (await import('wrangler')) as {
    unstable_readConfig: (options: { config?: string; env?: string }) => unknown;
  };
  const options = env === undefined ? { config: configPath } : { config: configPath, env };
  return loaded.unstable_readConfig(options) as ResolvedConfig;
}

/**
 * The `workers.dev` address wrangler printed for exactly this Worker. Read from
 * the deploy's own output rather than derived from a subdomain constant, so a
 * renamed account cannot silently point the test at somebody else's Worker.
 */
function deployUrl(stdout: string, name: string): string {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const found = new RegExp(`^\\s*(https://${escaped}\\.[a-z0-9-]+\\.workers\\.dev)\\s*$`, 'm').exec(
    stdout
  );
  if (found === null) {
    throw new Error(`wrangler printed no workers.dev address for ${name}:\n${stdout}`);
  }
  return found[1];
}

/** The one line `holo clients issue` prints and never prints again. */
function issuedSecret(stdout: string): string {
  const found = /^secret:\s*(\S+)\s*$/m.exec(stdout);
  if (found === null) {
    throw new Error('holo clients issue printed no secret line');
  }
  return found[1];
}

function mustWrangler(
  args: readonly string[],
  what: string,
  options: { readonly cwd?: string; readonly stdin?: string; readonly timeoutMs?: number } = {}
): CliResult {
  const result = askWrangler(args, options);
  if (result.exit !== 0) {
    throw new Error(
      `${what} failed: wrangler ${args.join(' ')} exited ${result.exit}\n${redact(result.stdout)}${redact(result.stderr)}`
    );
  }
  return result;
}

function spawnThenCollect(
  command: string,
  args: readonly string[],
  options: { readonly cwd: string; readonly stdin?: string; readonly timeoutMs: number }
): CliResult {
  const result = spawnSync(command, args, {
    cwd: options.cwd,
    encoding: 'utf8',
    // Piped stdin is what makes a `secret put` take its value from this process
    // instead of opening a prompt, and what keeps wrangler's confirmations on
    // their documented non-interactive fallback.
    stdio: ['pipe', 'pipe', 'pipe'],
    input: options.stdin,
    timeout: options.timeoutMs,
    maxBuffer: 64 * 1024 * 1024,
    env: { ...process.env, CI: '1', WRANGLER_SEND_METRICS: 'false' },
  });
  return {
    exit: result.status ?? -1,
    stdout: result.stdout ?? '',
    stderr: `${result.stderr ?? ''}${result.error === undefined ? '' : `\n${result.error.message}`}`,
  };
}

/** `wrangler … --json` prints one document, sometimes behind a banner line. */
function parseJsonArray<T>(stdout: string): T[] {
  const start = stdout.indexOf('[');
  if (start < 0) throw new Error(`no JSON array in wrangler output:\n${stdout}`);
  return JSON.parse(stdout.slice(start)) as T[];
}

/** The values `redact()` scrubs from anything this file is about to throw. */
const knownSecrets: string[] = [];

function rememberSecret(value: string): void {
  if (value !== '') knownSecrets.push(value);
}

/** Any secret that reached an error message is replaced before it is thrown. */
function redact(text: string): string {
  let redacted = text;
  for (const secret of knownSecrets) {
    redacted = redacted.split(secret).join('[redacted]');
  }
  return redacted;
}

function describe(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function removeSignalHandlers(resources: StackResources): void {
  process.removeListener('SIGINT', resources.signals.onSignal);
  process.removeListener('SIGTERM', resources.signals.onSignal);
}
