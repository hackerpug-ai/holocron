#!/usr/bin/env node
/**
 * MON-004 — `pnpm -C packages/monitor run status`.
 *
 * The operator's one question about the watch is "is it alive?", and the honest
 * answer needs three facts that live in three places:
 *
 * - the Worker's own secrets, because a monitor deployed without them is not
 *   watching anything and must never read as healthy;
 * - `probe_results`, because a monitor whose cron stopped writing probes is not
 *   watching either;
 * - `heartbeats`, because the sign of life is the one thing only the monitor's own
 *   schedule can produce.
 *
 * Silence is computed from the last `heartbeats` row and its `expected_every_s`.
 * Before the first heartbeat, the watch has two days from its first probe.
 * A monitor that stopped is `monitor SILENT` with the last heartbeat it managed, and
 * a monitor that cannot watch the reader's page is `monitor UNCONFIGURED` naming
 * the secrets it is missing. Both exit 1; only `monitor alive` exits 0.
 *
 * "Cannot watch the reader's page" is the precise test, not "is missing any
 * secret": a deploy that watches only the pages has no `DOOR_PROBE_KEY`, records
 * `door unconfigured` every minute and is still a working watch. The channel and
 * the canary are the two secrets whose absence makes the monitor blind.
 *
 * What this script never prints: a secret value, a webhook address or a key. It
 * reads secret NAMES, probe classes and timestamps, and nothing else.
 *
 * Usage:
 *   node scripts/status.mjs                       # the production monitor
 *   node scripts/status.mjs --since 30m           # plus a window count
 *   node scripts/status.mjs --database <name> --worker <name>   # a run-scoped one
 *   node scripts/status.mjs --local --persist-to <folder> --secret-names <A,B,C>
 *
 * The two rules behind the verdict — `configurationOf` (is the monitor set up at
 * all?) and `verdictOf` (alive, silent, or unconfigured?) — are exported so a test
 * can pin them without spawning wrangler. Importing this module runs nothing: the
 * command only runs when this file is the entry point.
 */

import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PACKAGE_DIR = path.resolve(HERE, '..');

/**
 * The package's OWN pinned `wrangler`, not whatever sits on PATH: the same
 * resolution the integration harness uses, so a status run and a deploy run the
 * version the lockfile pins.
 */
const WRANGLER_BIN = path.join(
  path.dirname(createRequire(import.meta.url).resolve('wrangler/package.json')),
  'bin',
  'wrangler.js'
);

/** The production names. A run-scoped monitor overrides both. */
const DEFAULT_DATABASE = 'holocron-monitor';
const DEFAULT_WORKER = 'holocron-monitor';

/**
 * The three secrets a configured monitor has, in the order the verdict names
 * them. `DOOR_PROBE_KEY` is last because it is the one a deploy can legitimately
 * leave out while the pages are still watched.
 */
export const REQUIRED_SECRETS = ['ALERT_WEBHOOK_URL', 'CANARY_URL', 'DOOR_PROBE_KEY'];

/**
 * The secrets whose absence means the monitor is not watching the reader's page.
 *
 * `DOOR_PROBE_KEY` is deliberately not here. A deploy that watches only the pages
 * is a real, useful monitor — the door probe records `unconfigured` and the
 * `door unconfigured` line says so — and calling that monitor unconfigured would
 * make `monitor alive` unreachable for it. The channel and the canary are the two
 * a monitor cannot do its job without.
 */
const BLOCKING_SECRETS = ['ALERT_WEBHOOK_URL', 'CANARY_URL'];

/** A probe older than this means the watch stopped, whatever the heartbeat says. */
const PROBE_FRESH_MS = 120_000;

/** Two daily intervals until a heartbeat supplies its own expected_every_s. */
const FIRST_HEARTBEAT_GRACE_MS = 2 * 24 * 60 * 60 * 1_000;

/** The classes that mean "a probe failed". `unconfigured` is a setup gap. */
const FAILURE_CLASSES = ['down', 'wrong_content', 'door'];

/**
 * The same three classes as SQL literals.
 *
 * `wrangler d1 execute --command` takes ONE SQL string and no bindings, so a
 * `class IN (?, ?, ?)` reaches D1 with nothing bound and is rejected with
 * "Wrong number of parameter bindings for SQL query" — which used to fail the
 * whole status and report a healthy monitor as SILENT. The names are a fixed
 * constant of `[a-z_]+` values, so inlining them carries no injection surface.
 */
const FAILURE_CLASSES_SQL = FAILURE_CLASSES.map((name) => `'${name}'`).join(', ');

/** One CLI invocation's outcome. */
function askWrangler(args, options = {}) {
  const result = spawnSync(process.execPath, [WRANGLER_BIN, ...args], {
    cwd: PACKAGE_DIR,
    encoding: 'utf8',
    timeout: options.timeoutMs ?? 240_000,
    maxBuffer: 64 * 1024 * 1024,
    env: {
      ...process.env,
      CI: '1',
      WRANGLER_SEND_METRICS: 'false',
      // Even local D1 can otherwise fetch Request.cf metadata on a cold cache.
      ...(options.local && {
        CLOUDFLARE_CF_FETCH_ENABLED: 'false',
        WRANGLER_SEND_ERROR_REPORTS: 'false',
      }),
    },
  });
  return {
    exit: result.status ?? -1,
    stdout: result.stdout ?? '',
    stderr: `${result.stderr ?? ''}${result.error === undefined ? '' : `\n${result.error.message}`}`,
  };
}

/** `wrangler … --json` prints one document, sometimes behind a banner line. */
function parseJsonArray(stdout) {
  const start = stdout.indexOf('[');
  if (start < 0) throw new Error('no JSON array in wrangler output');
  return JSON.parse(stdout.slice(start));
}

/** One `d1 execute --json` read, as the rows it returned. */
function readRows({ database, local, persistTo }, command) {
  const target = local ? ['--local', '--persist-to', persistTo] : ['--remote'];
  const read = askWrangler(['d1', 'execute', database, ...target, '--json', '--command', command], {
    local,
  });
  if (read.exit !== 0) {
    throw new Error(`reading ${database} exited ${read.exit}: ${reasonOf(read)}`);
  }
  const payload = parseJsonArray(read.stdout);
  return payload[0]?.results ?? [];
}

/** The Worker's secret NAMES, or null when they cannot be read. */
function readSecretNames(worker) {
  const listed = askWrangler(['secret', 'list', '--name', worker, '--format', 'json']);
  if (listed.exit !== 0) return null;
  try {
    const payload = parseJsonArray(listed.stdout);
    return payload.map((entry) => String(entry.name ?? '')).filter((name) => name !== '');
  } catch {
    return null;
  }
}

/** `30m`, `24h`, `7d`, `90s` as milliseconds, or null when it is not a duration. */
export function parseDuration(text) {
  const found = /^(\d+)(s|m|h|d)$/.exec(String(text ?? '').trim());
  if (found === null) return null;
  const value = Number(found[1]);
  const unit = { s: 1_000, m: 60_000, h: 3_600_000, d: 86_400_000 }[found[2]];
  return value * unit;
}

/**
 * The verdict, from the facts the reads produced.
 *
 * Order matters and is the contract: an unconfigured monitor is never alive, a
 * monitor whose heartbeat is overdue is silent even if a probe just landed, and a
 * monitor whose probes stopped is silent even if a heartbeat is current — the
 * watch is the probes, and the heartbeat only proves the schedule ran.
 */
export function verdictOf(state) {
  const { unconfigured, missing, firstProbeAt, lastProbeAt, lastHeartbeat, now } = state;

  if (unconfigured) {
    return { verdict: 'UNCONFIGURED', missing, exit: 1 };
  }

  const expectedEveryS = Number(lastHeartbeat?.expected_every_s ?? 0);
  const heartbeatAt = Number(lastHeartbeat?.at ?? Number.NaN);
  const heartbeatOverdue =
    Number.isFinite(heartbeatAt) &&
    expectedEveryS > 0 &&
    now - heartbeatAt > 2 * expectedEveryS * 1_000;

  if (heartbeatOverdue) {
    return { verdict: 'SILENT', reason: 'heartbeat', lastHeartbeatAt: heartbeatAt, exit: 1 };
  }

  const probeStale = !Number.isFinite(lastProbeAt) || now - lastProbeAt > PROBE_FRESH_MS;
  if (probeStale) {
    return { verdict: 'SILENT', reason: 'probe', lastProbeAt, exit: 1 };
  }

  // Only a known start can establish that a new watch is still in its grace period.
  if (
    !lastHeartbeat &&
    (!Number.isFinite(firstProbeAt) || now - firstProbeAt >= FIRST_HEARTBEAT_GRACE_MS)
  ) {
    return { verdict: 'SILENT', reason: 'no-heartbeat', exit: 1 };
  }

  return { verdict: 'ALIVE', exit: 0 };
}

/** Epoch milliseconds as the UTC timestamp an operator can read. */
function iso(ms) {
  return Number.isFinite(ms) ? new Date(ms).toISOString() : 'never';
}

/** Whole hours between a timestamp and now, floored, for the `(<H> h ago)` line. */
function hoursAgo(ms, now) {
  if (!Number.isFinite(ms)) return 'unknown';
  return String(Math.max(0, Math.floor((now - ms) / 3_600_000)));
}

/** Whole seconds between a timestamp and now, floored. */
function secondsAgo(ms, now) {
  if (!Number.isFinite(ms)) return 'unknown';
  return String(Math.max(0, Math.floor((now - ms) / 1_000)));
}

/**
 * One line saying why a wrangler call failed.
 *
 * wrangler prints its API errors as JSON on stdout, with the useful sentence in a
 * `"text"` field, and its CLI errors on stderr. The last `"text"` value is the
 * most specific note (`no such table: probe_results: SQLITE_ERROR [code: 7500]`),
 * so it wins; otherwise the last non-empty line of either stream is used. Never
 * undefined, and never a secret: a wrangler failure names a database or a table.
 */
function reasonOf(result) {
  const output = `${result.stdout ?? ''}\n${result.stderr ?? ''}`;
  const texts = [...output.matchAll(/"text"\s*:\s*"((?:[^"\\]|\\.)*)"/g)].map((found) =>
    found[1].replace(/\\"/g, '"')
  );
  if (texts.length > 0) return texts[texts.length - 1];
  const lines = output
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line !== '');
  return lines.length === 0 ? 'no output' : lines[lines.length - 1];
}

/** The secret names a set of `unconfigured` probe details names. */
function missingFromDetails(rows) {
  const named = new Set();
  for (const row of rows) {
    const found = /([A-Z][A-Z0-9_]+) is not installed/.exec(String(row.detail ?? ''));
    if (found !== null) named.add(found[1]);
  }
  return REQUIRED_SECRETS.filter((name) => named.has(name));
}

/**
 * The setup question, from the Worker's secret names and the newest probe row per
 * target: is the monitor unconfigured, and which required names are absent?
 *
 * A monitor is unconfigured when it cannot watch the reader's page: a blocking
 * secret is absent, the pages probe recorded `unconfigured`, or every target did.
 * A door-only gap is not that — the pages are still watched, and the
 * `door unconfigured` line says so.
 *
 * `secretNames` is `null` when the Worker's own secret list could not be read; the
 * names then come from the probe rows' own `… is not installed` details instead,
 * so an unreadable secret list costs a name, never the verdict.
 */
export function configurationOf({ secretNames, rows }) {
  const latest = rows ?? [];
  const missing =
    secretNames === null ? null : REQUIRED_SECRETS.filter((name) => !secretNames.includes(name));
  const blocking =
    missing === null ? [] : missing.filter((name) => BLOCKING_SECRETS.includes(name));
  // The last row for the target wins, exactly as the `byTarget` map the printed
  // `pages` line reads does. The query returns one row per target, so this only
  // decides what happens if that ever stops being true.
  const pages = latest.filter((row) => String(row.target ?? '') === 'pages').at(-1);
  const pagesUnconfigured = String(pages?.class ?? '') === 'unconfigured';
  const allUnconfigured =
    latest.length > 0 && latest.every((row) => String(row.class ?? '') === 'unconfigured');

  return {
    unconfigured: blocking.length > 0 || pagesUnconfigured || allUnconfigured,
    missing:
      missing !== null
        ? missing
        : missingFromDetails(latest.filter((row) => String(row.class ?? '') === 'unconfigured')),
  };
}

function main() {
  const argv = process.argv.slice(2);
  const options = {
    database: DEFAULT_DATABASE,
    worker: DEFAULT_WORKER,
    since: null,
    local: false,
    persistTo: null,
    secretNames: null,
  };

  for (let index = 0; index < argv.length; index += 1) {
    const flag = argv[index];
    if (flag === '--help' || flag === '-h') {
      console.log(
        'usage: node scripts/status.mjs [--database <name>] [--worker <name>] [--since <duration>]\n' +
          '       node scripts/status.mjs --local --persist-to <folder> --secret-names <A,B,C> [--database <name>] [--since <duration>]'
      );
      return 0;
    }
    if (flag === '--local') {
      options.local = true;
      continue;
    }
    const value = argv[index + 1];
    if (flag === '--since') {
      const duration = parseDuration(value);
      if (duration === null) {
        console.error(`status: --since needs a duration like 30m, 24h or 7d`);
        return 1;
      }
      options.since = { text: value, ms: duration };
    } else if (!['--database', '--worker', '--persist-to', '--secret-names'].includes(flag)) {
      console.error(`status: unknown argument ${flag}`);
      return 1;
    } else if (!value?.trim() || value.startsWith('-')) {
      console.error(`status: ${flag} needs a value`);
      return 1;
    } else if (flag === '--database') {
      options.database = value;
    } else if (flag === '--worker') {
      options.worker = value;
    } else if (flag === '--persist-to') {
      options.persistTo = path.resolve(value);
    } else {
      options.secretNames = value.split(',').map((name) => name.trim());
    }
    index += 1;
  }

  if (options.local && (!options.persistTo || !options.secretNames)) {
    console.error('status: --local requires --persist-to and --secret-names');
    return 1;
  }
  if (!options.local && (options.persistTo || options.secretNames)) {
    console.error('status: --persist-to and --secret-names require --local');
    return 1;
  }

  const now = Date.now();
  const secretNames = options.local ? options.secretNames : readSecretNames(options.worker);

  let latest;
  let lastHeartbeat;
  let window = null;
  try {
    // The scalar MIN uses idx_probe_results_at once, outside the per-target grouping.
    latest = readRows(
      options,
      'SELECT target, class, at, detail, (SELECT MIN(at) FROM probe_results) AS first_probe_at FROM probe_results WHERE id IN (SELECT MAX(id) FROM probe_results GROUP BY target)'
    );
    lastHeartbeat = readRows(
      options,
      'SELECT at, expected_every_s FROM heartbeats ORDER BY id DESC LIMIT 1'
    )[0];
  } catch (error) {
    // Nothing could be read, so nothing can be called alive. The reason is one
    // line and carries no address: a wrangler failure names the database, not a
    // secret.
    console.error(`status: ${error instanceof Error ? error.message : String(error)}`);
    console.log(
      'monitor SILENT (last heartbeat unknown: the monitor’s database could not be read)'
    );
    return 1;
  }

  // The window is an EXTRA line, not part of the verdict: a monitor whose probes
  // and heartbeat are readable is alive whether or not this one aggregate can be
  // computed. A failure here is a diagnostic on stderr and a missing line, never
  // a false SILENT.
  if (options.since !== null) {
    try {
      window = readRows(
        options,
        `SELECT COUNT(*) AS probes, SUM(CASE WHEN class IN (${FAILURE_CLASSES_SQL}) THEN 1 ELSE 0 END) AS failed FROM probe_results WHERE at >= ${now - options.since.ms}`
      )[0];
    } catch (error) {
      console.error(
        `status: the --since window could not be read: ${error instanceof Error ? error.message : String(error)}`
      );
    }
  }

  const byTarget = new Map(latest.map((row) => [String(row.target ?? ''), row]));
  const pages = byTarget.get('pages');
  const door = byTarget.get('door');
  // The newest probe of either target. The seed is -Infinity, not NaN: `Math.max`
  // propagates NaN, so a NaN seed would make every run read "no probe yet".
  const lastProbeAt = latest.reduce((newest, row) => {
    const at = Number(row.at);
    return Number.isFinite(at) ? Math.max(newest, at) : newest;
  }, Number.NEGATIVE_INFINITY);

  console.log(`pages ${pages === undefined ? 'none yet' : String(pages.class ?? 'unknown')}`);
  console.log(`door ${door === undefined ? 'none yet' : String(door.class ?? 'unknown')}`);
  console.log(
    Number.isFinite(lastProbeAt)
      ? `last probe ${secondsAgo(lastProbeAt, now)}s ago`
      : 'last probe none yet'
  );
  console.log(
    lastHeartbeat === undefined
      ? 'heartbeat none yet (first at 15:00 UTC)'
      : `heartbeat ${iso(Number(lastHeartbeat.at))} (${hoursAgo(Number(lastHeartbeat.at), now)} h ago)`
  );
  if (window !== null) {
    const probes = Number(window.probes ?? 0);
    const failed = Number(window.failed ?? 0);
    console.log(`probes since ${options.since.text}: ${probes} (failed ${failed})`);
  }

  // A monitor is unconfigured when it cannot watch the reader's page: a blocking
  // secret is absent, the pages probe recorded `unconfigured`, or every target
  // did. A door-only gap is not that — the pages are still watched, and the
  // `door unconfigured` line above says so.
  const { unconfigured, missing } = configurationOf({ secretNames, rows: latest });

  const verdict = verdictOf({
    unconfigured,
    missing,
    firstProbeAt: latest[0]?.first_probe_at,
    lastProbeAt,
    lastHeartbeat,
    now,
  });

  if (verdict.verdict === 'ALIVE') {
    console.log('monitor alive');
    return 0;
  }
  if (verdict.verdict === 'UNCONFIGURED') {
    console.log(`monitor UNCONFIGURED (missing: ${verdict.missing.join(', ')})`);
    return 1;
  }
  if (verdict.reason === 'heartbeat') {
    console.log(
      `monitor SILENT (last heartbeat ${iso(verdict.lastHeartbeatAt)}, ${hoursAgo(verdict.lastHeartbeatAt, now)} h ago)`
    );
    return 1;
  }
  if (verdict.reason === 'no-heartbeat') {
    console.log('monitor SILENT (no heartbeat has ever been recorded)');
    return 1;
  }
  console.log(
    `monitor SILENT (last probe ${secondsAgo(verdict.lastProbeAt, now)}s ago, no probe inside ${PROBE_FRESH_MS / 1_000}s)`
  );
  return 1;
}

/**
 * Only run the command when this file is the entry point: a test imports
 * `configurationOf` and `verdictOf`, and importing them must not spawn wrangler,
 * print or exit.
 */
const invokedAsEntryPoint =
  process.argv[1] !== undefined && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (invokedAsEntryPoint) {
  process.exitCode = main();
}
