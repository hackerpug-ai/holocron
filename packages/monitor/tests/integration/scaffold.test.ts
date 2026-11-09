/**
 * MON-001 — `holocron-monitor` is its own deploy unit.
 *
 * One case, `MON-SCAFFOLD-INDEPENDENT`, and it reads the REAL files this task
 * leaves in `packages/monitor`: the `wrangler.jsonc` wrangler itself parses, the
 * `package.json` npm reads, and the migration wrangler applies. Nothing here is
 * hand-built — the schema under assertion is the one the CLI produced from
 * `migrations/0001_probe_state.sql`, so an empty migration, a removed cron, a
 * database shared with the archive, or a `deploy` script that reaches into
 * `packages/archive` each fail this case on its own line.
 *
 * Run-scoped database: `--persist-to` points at a fresh `mkdtemp` directory that
 * `afterAll` deletes. Two runs never share a database and the repo never grows a
 * `packages/monitor/.wrangler` directory.
 *
 * Fail closed, never skip: this task's claim is that the monitor is a real,
 * deployable Worker on the operator's account, and OBL-ARCH-05-5 (no archive
 * deploy can kill the watch) rests on it. A green case from a machine that could
 * not deploy it would be a lie, so an unauthenticated `wrangler` fails the case
 * outright rather than skipping it. The local D1 lanes need no account; the
 * identity check is here for the claim, not for the migration.
 */
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { unstable_readConfig } from 'wrangler';

/** `packages/monitor` — every wrangler command runs from here. */
const PACKAGE_DIR = path.resolve(import.meta.dirname, '..', '..');

/**
 * The package's own pinned `wrangler` (4.127.1), not whatever `wrangler` sits on
 * PATH. Resolving the package's `bin/wrangler.js` and spawning it with this Node
 * process keeps the case on the version the lockfile pins.
 */
const WRANGLER_BIN = path.join(
  path.dirname(createRequire(import.meta.url).resolve('wrangler/package.json')),
  'bin',
  'wrangler.js'
);

/** This run's local D1. Deleted by `afterAll`. */
const PERSIST_TO = mkdtempSync(path.join(os.tmpdir(), 'holocron-monitor-d1-'));

/** Tables wrangler's local D1 creates for its own bookkeeping, not the monitor's schema. */
const WRANGLER_BOOKKEEPING = /^(?:d1_migrations|sqlite_.*|_cf_.*)$/;

/** Table → the time column its index must cover. */
const TIME_COLUMN: Readonly<Record<string, string>> = {
  heartbeats: 'at',
  incidents: 'opened_at',
  probe_results: 'at',
};

/** The subset of a `d1_databases` entry this case reads. */
type D1Binding = {
  binding: string;
  database_name?: string;
  database_id?: string;
  migrations_dir?: string;
};

afterAll(() => {
  rmSync(PERSIST_TO, { recursive: true, force: true });
});

type RunResult = {
  readonly status: number | null;
  readonly stdout: string;
  readonly stderr: string;
};

function spawnWrangler(args: readonly string[]): RunResult {
  const result = spawnSync(process.execPath, [WRANGLER_BIN, ...args], {
    cwd: PACKAGE_DIR,
    encoding: 'utf8',
    // No TTY on stdin, so wrangler's confirmation prompts take their documented
    // non-interactive fallback instead of hanging the case.
    stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, CI: '1', WRANGLER_SEND_METRICS: 'false' },
  });
  if (result.error) throw result.error;
  return { status: result.status, stdout: result.stdout, stderr: result.stderr };
}

function runWrangler(args: readonly string[]): string {
  const result = spawnWrangler(args);
  if (result.status !== 0) {
    throw new Error(
      `wrangler ${args.join(' ')} exited ${result.status}\n--- stdout ---\n${result.stdout}\n--- stderr ---\n${result.stderr}`
    );
  }
  return result.stdout;
}

/**
 * `wrangler d1 execute --json` prints one JSON array, one entry per statement.
 * Read from the first `[` so a banner line printed ahead of the payload does not
 * break the parse.
 */
function queryRows<T>(sql: string): readonly T[] {
  const stdout = runWrangler([
    'd1',
    'execute',
    'DB',
    '--local',
    '--persist-to',
    PERSIST_TO,
    '--json',
    '--command',
    sql,
  ]);
  const start = stdout.indexOf('[');
  if (start < 0) throw new Error(`wrangler d1 execute printed no JSON payload:\n${stdout}`);
  const payload = JSON.parse(stdout.slice(start)) as Array<{ results?: T[] }>;
  return payload[0]?.results ?? [];
}

describe('MON-001 - the monitor is its own deploy unit', () => {
  it('MON-SCAFFOLD-INDEPENDENT - own config, own database, two crons, a migration that builds three tables', () => {
    // Fail closed. Every local command below works without credentials, so a
    // silent pass here would not mean the project is deployable.
    const whoami = spawnWrangler(['whoami']);
    expect(
      whoami.status,
      `wrangler is not logged in, so the deploy unit cannot be verified: ${whoami.stderr}`
    ).toBe(0);

    const config = unstable_readConfig({
      config: path.join(PACKAGE_DIR, 'wrangler.jsonc'),
    });
    const manifest = JSON.parse(readFileSync(path.join(PACKAGE_DIR, 'package.json'), 'utf8')) as {
      name?: string;
      scripts?: Record<string, string>;
      dependencies?: Record<string, string>;
      devDependencies?: Record<string, string>;
    };

    // --- the Worker identity and its two schedules (TC-1) -------------------
    expect(config.name).toBe('holocron-monitor');
    expect(config.compatibility_date).toBe('2026-07-22');
    // Error 1042: `docs.holocrnlib.com` is a custom domain in this account's
    // zone, so a probe must leave by the public path rather than loop back.
    expect(config.compatibility_flags).toContain('global_fetch_strictly_public');
    expect(config.triggers?.crons).toEqual(['* * * * *', '0 15 * * *']);

    // Deploy independence: the monitor runs in the same account as the archive
    // (the account id is copied verbatim) but is a separate script.
    const archive = unstable_readConfig({
      config: path.resolve(PACKAGE_DIR, '..', 'archive', 'wrangler.jsonc'),
    });
    expect(config.account_id).toBe(archive.account_id);

    // --- no path into the archive or the hive (must_not_observe) ------------
    expect(config.services ?? []).toEqual([]);
    expect(config.routes ?? []).toEqual([]);
    expect(config.kv_namespaces ?? []).toEqual([]);
    expect(config.workers_dev).toBe(false);

    // --- the routing and heartbeat vars, none of them secret (TC-3) ---------
    expect(config.vars?.DOOR_PROBE_URL).toBe('https://holocron-archive.justin-d51.workers.dev/mcp');
    expect(config.vars?.CANARY_MARKER).toBe('holocron-canary-serving');
    expect(config.vars?.HEARTBEAT_CRON).toBe('0 15 * * *');
    expect(config.vars?.HEARTBEAT_EVERY_MINUTES).toBe('1440');

    // --- its own database, never the archive's (TC-2) -----------------------
    const database = ((config.d1_databases ?? []) as readonly D1Binding[]).find(
      (entry) => entry.binding === 'DB'
    );
    expect(database, 'wrangler.jsonc must bind a D1 database as DB').toBeDefined();
    expect(database?.database_name).toBe('holocron-monitor');
    expect(database?.database_name).not.toBe('holocron-archive');
    expect(database?.migrations_dir).toBe('migrations');

    // --- the deploy command touches nothing of the archive -----------------
    expect(manifest.name).toBe('@holocron/monitor');
    expect(manifest.scripts?.deploy).toBe(
      'wrangler d1 migrations apply DB --remote && wrangler deploy'
    );
    expect(manifest.scripts?.deploy ?? '').not.toMatch(/archive/i);
    for (const script of ['deploy', 'status', 'test:e2e', 'test:workerd']) {
      expect(
        manifest.scripts?.[script],
        `package.json must declare the ${script} script`
      ).toBeTruthy();
    }
    // The archive's exact pins, so both Workers resolve one MCP SDK.
    expect(manifest.dependencies?.['@modelcontextprotocol/sdk']).toBe('1.30.0');
    expect(manifest.dependencies?.zod).toBe('4.4.3');
    expect(manifest.devDependencies?.wrangler).toBe('4.127.1');
    expect(manifest.devDependencies?.vitest).toBe('^4.1.0');
    expect(manifest.devDependencies?.['@cloudflare/vitest-pool-workers']).toBe('0.23.0');
    expect(manifest.devDependencies?.typescript).toBeTruthy();

    // --- the real local migration builds the three tables (TC-4) ------------
    const applied = runWrangler([
      'd1',
      'migrations',
      'apply',
      'DB',
      '--local',
      '--persist-to',
      PERSIST_TO,
    ]);
    expect(applied).toContain('0001_probe_state.sql');

    const tables = queryRows<{ name: string }>(
      "select name from sqlite_master where type = 'table'"
    ).map((row) => row.name);
    const monitorTables = tables.filter((name) => !WRANGLER_BOOKKEEPING.test(name)).sort();
    expect(monitorTables).toEqual(['heartbeats', 'incidents', 'probe_results']);

    // Each table carries an index on its time column. `pragma_index_list` filtered
    // to `origin = 'c'` keeps only the indexes the migration created, so the
    // primary-key autoindexes cannot satisfy this.
    const indexedColumns = queryRows<{ table_name: string; column_name: string }>(
      `select m.name as table_name, ii.name as column_name
         from sqlite_master m
         join pragma_index_list(m.name) il
         join pragma_index_info(il.name) ii
        where m.type = 'table'
          and m.name in ('heartbeats', 'incidents', 'probe_results')
          and il.origin = 'c'`
    );
    for (const [table, column] of Object.entries(TIME_COLUMN)) {
      expect(
        indexedColumns.some((row) => row.table_name === table && row.column_name === column),
        `${table} needs an index on its time column ${column}`
      ).toBe(true);
    }

    // Record what the case actually observed, so this run's stdout is the
    // evidence rather than a bare "passed". Every value below was read back from
    // the config wrangler parsed or from the local D1 the CLI just built. None of
    // them is a secret: the three secrets (`ALERT_WEBHOOK_URL`, `CANARY_URL`,
    // `DOOR_PROBE_KEY`) are `wrangler secret put` values and never reach a var.
    console.info(
      [
        'MON-SCAFFOLD-INDEPENDENT observations:',
        `  name=${String(config.name)}`,
        `  crons=${JSON.stringify(config.triggers?.crons)}`,
        `  workers_dev=${String(config.workers_dev)}`,
        `  compatibility_flags=${JSON.stringify(config.compatibility_flags)}`,
        `  vars.CANARY_MARKER=${String(config.vars?.CANARY_MARKER)}`,
        `  vars.DOOR_PROBE_URL=${String(config.vars?.DOOR_PROBE_URL)}`,
        `  vars.HEARTBEAT_CRON=${String(config.vars?.HEARTBEAT_CRON)}`,
        `  vars.HEARTBEAT_EVERY_MINUTES=${String(config.vars?.HEARTBEAT_EVERY_MINUTES)}`,
        `  d1.binding=${String(database?.binding)} d1.database_name=${String(database?.database_name)}`,
        `  d1.migrations_dir=${String(database?.migrations_dir)}`,
        `  services=${JSON.stringify(config.services ?? [])} routes=${JSON.stringify(config.routes ?? [])}`,
        `  deploy=${String(manifest.scripts?.deploy)}`,
        `  local_d1_tables=${JSON.stringify(tables)}`,
        `  monitor_tables=${JSON.stringify(monitorTables)}`,
        `  indexed_time_columns=${JSON.stringify(
          indexedColumns.map((row) => `${row.table_name}.${row.column_name}`).sort()
        )}`,
      ].join('\n')
    );
  });
});
