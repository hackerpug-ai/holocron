/**
 * MON-004 — the status script's decisions. MVF-001 exercises the CLI below.
 *
 * `scripts/status.mjs` exists to answer one question — "is the watch alive?" — and
 * it answers it in two pure steps: `configurationOf` decides whether the monitor
 * is configured at all, and `verdictOf` turns those facts into ALIVE, SILENT or
 * UNCONFIGURED. Every other function in the file only reads wrangler and prints.
 *
 * Until this file existed, both rules were exercised only through a live D1, so a
 * change to the precedence between a stale probe and an overdue heartbeat (or to
 * the blocking-secret list) could ship with nothing failing. The first three groups
 * call the exported functions directly. The CLI group runs Wrangler against local D1.
 *
 * The expectations are the script's current behavior, not an aspiration: the
 * precedence pinned here — UNCONFIGURED beats both silences, an overdue heartbeat
 * is silent even when a probe just landed, a stale probe is silent even when the
 * heartbeat is current — is the contract its header comment states.
 */
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { getPlatformProxy } from 'wrangler';
import type { MonitorDatabase } from '../../src/db';
import monitor from '../../src/index';

// Import and spawn the same JS entry point. Importing it must run no commands.
const packageDir = path.resolve(import.meta.dirname, '../..');
const statusScript = path.join(packageDir, 'scripts/status.mjs');
const { configurationOf, parseDuration, verdictOf } = await import(statusScript);

/** Fixed clock for the verdict cases. */
const NOW = Date.UTC(2026, 10, 10, 15, 0, 0);
const TWO_DAYS_MS = 48 * 60 * 60 * 1_000;

/** A heartbeat row as `readRows` returns it. */
const heartbeat = (overrides: Record<string, unknown> = {}) => ({
  at: NOW - 60_000,
  expected_every_s: 60,
  ...overrides,
});

describe('verdictOf', () => {
  it('ALIVE just before two days of probing with no heartbeat row', () => {
    const verdict = verdictOf({
      unconfigured: false,
      missing: [],
      firstProbeAt: NOW - TWO_DAYS_MS + 1,
      lastProbeAt: NOW - 30_000,
      lastHeartbeat: undefined,
      now: NOW,
    });

    expect(verdict).toEqual({ verdict: 'ALIVE', exit: 0 });
  });

  it.each([
    NOW - TWO_DAYS_MS,
    NOW - TWO_DAYS_MS - 1,
    undefined,
    null,
    Number.NaN,
  ])('SILENT without a heartbeat when the first probe is at least two days old or unknown (%s)', (firstProbeAt) => {
    const verdict = verdictOf({
      unconfigured: false,
      missing: [],
      firstProbeAt,
      lastProbeAt: NOW - 30_000,
      lastHeartbeat: undefined,
      now: NOW,
    });

    expect(verdict).toEqual({ verdict: 'SILENT', reason: 'no-heartbeat', exit: 1 });
  });

  it('keeps the stale probe and setup verdicts when no heartbeat has ever come', () => {
    const state = {
      unconfigured: false,
      missing: [],
      firstProbeAt: NOW - TWO_DAYS_MS,
      lastProbeAt: NOW - 130_000,
      lastHeartbeat: undefined,
      now: NOW,
    };
    expect(verdictOf(state)).toEqual({
      verdict: 'SILENT',
      reason: 'probe',
      lastProbeAt: state.lastProbeAt,
      exit: 1,
    });
    expect(verdictOf({ ...state, unconfigured: true, lastProbeAt: NOW })).toEqual({
      verdict: 'UNCONFIGURED',
      missing: [],
      exit: 1,
    });
  });

  it('SILENT with reason probe for a heartbeat 1 minute old beside a probe 130 s old', () => {
    const verdict = verdictOf({
      unconfigured: false,
      missing: [],
      lastProbeAt: NOW - 130_000,
      lastHeartbeat: heartbeat(),
      now: NOW,
    });

    expect(verdict).toEqual({
      verdict: 'SILENT',
      reason: 'probe',
      lastProbeAt: NOW - 130_000,
      exit: 1,
    });
  });

  it('SILENT with reason heartbeat for an overdue heartbeat beside a fresh probe', () => {
    const overdue = heartbeat({ at: NOW - 300_000, expected_every_s: 60 });

    const verdict = verdictOf({
      unconfigured: false,
      missing: [],
      lastProbeAt: NOW - 10_000,
      lastHeartbeat: overdue,
      now: NOW,
    });

    expect(verdict).toEqual({
      verdict: 'SILENT',
      reason: 'heartbeat',
      lastHeartbeatAt: NOW - 300_000,
      exit: 1,
    });
  });

  it('UNCONFIGURED beats both a stale probe and an overdue heartbeat', () => {
    const verdict = verdictOf({
      unconfigured: true,
      missing: ['ALERT_WEBHOOK_URL', 'CANARY_URL'],
      lastProbeAt: NOW - 600_000,
      lastHeartbeat: heartbeat({ at: NOW - 600_000 }),
      now: NOW,
    });

    expect(verdict).toEqual({
      verdict: 'UNCONFIGURED',
      missing: ['ALERT_WEBHOOK_URL', 'CANARY_URL'],
      exit: 1,
    });
  });

  it('never calls a heartbeat overdue when expected_every_s is 0', () => {
    const verdict = verdictOf({
      unconfigured: false,
      missing: [],
      lastProbeAt: NOW - 10_000,
      lastHeartbeat: heartbeat({ at: NOW - 3_600_000, expected_every_s: 0 }),
      now: NOW,
    });

    expect(verdict).toEqual({ verdict: 'ALIVE', exit: 0 });
  });

  it('never calls a heartbeat overdue when expected_every_s is absent', () => {
    const verdict = verdictOf({
      unconfigured: false,
      missing: [],
      lastProbeAt: NOW - 10_000,
      lastHeartbeat: { at: NOW - 3_600_000 },
      now: NOW,
    });

    expect(verdict).toEqual({ verdict: 'ALIVE', exit: 0 });
  });
});

describe('configurationOf', () => {
  it('is unconfigured when both blocking secrets are gone', () => {
    const configuration = configurationOf({
      secretNames: ['DOOR_PROBE_KEY'],
      rows: [
        { target: 'pages', class: 'ok' },
        { target: 'door', class: 'ok' },
      ],
    });

    expect(configuration).toEqual({
      unconfigured: true,
      missing: ['ALERT_WEBHOOK_URL', 'CANARY_URL'],
    });
  });

  it('is configured on a door-only gap, naming the door key as the missing one', () => {
    const configuration = configurationOf({
      secretNames: ['ALERT_WEBHOOK_URL', 'CANARY_URL'],
      rows: [
        { target: 'pages', class: 'ok' },
        { target: 'door', class: 'unconfigured' },
      ],
    });

    expect(configuration).toEqual({ unconfigured: false, missing: ['DOOR_PROBE_KEY'] });
  });

  it('is unconfigured when the pages probe recorded unconfigured and the door is ok', () => {
    const configuration = configurationOf({
      secretNames: ['ALERT_WEBHOOK_URL', 'CANARY_URL', 'DOOR_PROBE_KEY'],
      rows: [
        { target: 'pages', class: 'unconfigured' },
        { target: 'door', class: 'ok' },
      ],
    });

    expect(configuration).toEqual({ unconfigured: true, missing: [] });
  });

  it('is unconfigured when every target recorded unconfigured', () => {
    const configuration = configurationOf({
      secretNames: ['ALERT_WEBHOOK_URL', 'CANARY_URL', 'DOOR_PROBE_KEY'],
      rows: [
        { target: 'pages', class: 'unconfigured' },
        { target: 'door', class: 'unconfigured' },
      ],
    });

    expect(configuration).toEqual({ unconfigured: true, missing: [] });
  });

  it('is configured when every secret is installed and every probe is ok', () => {
    const configuration = configurationOf({
      secretNames: ['ALERT_WEBHOOK_URL', 'CANARY_URL', 'DOOR_PROBE_KEY'],
      rows: [
        { target: 'pages', class: 'ok' },
        { target: 'door', class: 'ok' },
      ],
    });

    expect(configuration).toEqual({ unconfigured: false, missing: [] });
  });

  it('names the missing secrets from the probe details when the secret list cannot be read', () => {
    const configuration = configurationOf({
      secretNames: null,
      rows: [
        { target: 'pages', class: 'unconfigured', detail: 'CANARY_URL is not installed' },
        { target: 'door', class: 'ok' },
      ],
    });

    expect(configuration).toEqual({ unconfigured: true, missing: ['CANARY_URL'] });
  });
});

describe('parseDuration', () => {
  it('reads each unit as its milliseconds', () => {
    expect(parseDuration('30s')).toBe(30_000);
    expect(parseDuration('30m')).toBe(1_800_000);
    expect(parseDuration('24h')).toBe(86_400_000);
    expect(parseDuration('7d')).toBe(604_800_000);
  });

  it('is null for anything that is not <number><s|m|h|d>', () => {
    expect(parseDuration('30x')).toBeNull();
    expect(parseDuration('')).toBeNull();
    expect(parseDuration('m30')).toBeNull();
  });
});

describe('MVF-001 status CLI', () => {
  const wrangler = path.join(
    path.dirname(createRequire(import.meta.url).resolve('wrangler/package.json')),
    'bin/wrangler.js'
  );
  const names = 'ALERT_WEBHOOK_URL,CANARY_URL';
  const env: NodeJS.ProcessEnv = {
    PATH: process.env.PATH,
    NODE_ENV: 'test',
    CI: '1',
    WRANGLER_SEND_METRICS: 'false',
  };
  let folder: string;

  beforeAll(() => {
    folder = mkdtempSync(path.join(tmpdir(), 'monitor-status-'));
    // Observe each Wrangler process before its entry point runs. Deny secret
    // listing and route even the legacy argv checks to this private local D1.
    writeFileSync(
      path.join(folder, 'observe.cjs'),
      `
      if (process.argv[1] !== process.env.STATUS_SCRIPT) {
        delete process.env.NODE_OPTIONS;
        const args = process.argv.slice(2);
        const { appendFileSync, realpathSync } = require('node:fs');
        appendFileSync(process.env.TRACE, JSON.stringify(args) + '\\n');
        if (args[0] !== 'd1' || args[1] !== 'execute') process.exit(1);
        if (args[3] === '--remote') {
          args.splice(2, 2, 'DB', '--local', '--persist-to', process.env.HOME);
          process.env.CLOUDFLARE_CF_FETCH_ENABLED = 'false';
          process.env.WRANGLER_SEND_ERROR_REPORTS = 'false';
        }
        if (args[3] !== '--local' || args[4] !== '--persist-to' ||
            realpathSync(args[5]) !== realpathSync(process.env.HOME) ||
            args.length !== 9 || args[6] !== '--json' || args[7] !== '--command' ||
            args.includes('--remote') || process.env.CLOUDFLARE_CF_FETCH_ENABLED !== 'false' ||
            process.env.WRANGLER_SEND_ERROR_REPORTS !== 'false') process.exit(1);
        process.argv = [...process.argv.slice(0, 2), ...args];
      }
    `
    );
    const migration = spawnSync(
      process.execPath,
      [wrangler, 'd1', 'migrations', 'apply', 'DB', '--local', '--persist-to', folder],
      {
        cwd: packageDir,
        encoding: 'utf8',
        env: {
          ...env,
          HOME: folder,
          WRANGLER_HIDE_BANNER: 'true',
          CLOUDFLARE_CF_FETCH_ENABLED: 'false',
        },
      }
    );
    expect(migration.status, migration.stderr).toBe(0);
    expect(migration.stdout).toContain('0001_probe_state.sql');
  });

  afterAll(() => rmSync(folder, { recursive: true, force: true }));

  function status(...args: string[]) {
    const trace = path.join(folder, 'calls.jsonl');
    writeFileSync(trace, '');
    const result = spawnSync(process.execPath, [statusScript, ...args], {
      cwd: path.dirname(folder),
      encoding: 'utf8',
      env: {
        ...env,
        HOME: folder,
        NODE_OPTIONS: `--require="${path.join(folder, 'observe.cjs')}"`,
        WRANGLER_SEND_ERROR_REPORTS: 'true',
        TRACE: trace,
        STATUS_SCRIPT: statusScript,
      },
    });
    if (result.error) throw result.error;
    const calls = readFileSync(trace, 'utf8')
      .split('\n')
      .filter(Boolean)
      .map((line) => JSON.parse(line));
    return { ...result, calls };
  }

  const latest =
    'SELECT target, class, at, detail, (SELECT MIN(at) FROM probe_results) AS first_probe_at FROM probe_results WHERE id IN (SELECT MAX(id) FROM probe_results GROUP BY target)';
  const lastHeartbeat = 'SELECT at, expected_every_s FROM heartbeats ORDER BY id DESC LIMIT 1';
  const windowQuery = expect.stringMatching(
    /^SELECT COUNT\(\*\) AS probes, SUM\(CASE WHEN class IN \('down', 'wrong_content', 'door'\) THEN 1 ELSE 0 END\) AS failed FROM probe_results WHERE at >= \d+$/
  );

  it('reads silent, alive and unconfigured from local D1 without listing secrets', async ({
    onTestFinished,
  }) => {
    const local = ['--local', '--persist-to', folder];
    const read = ['d1', 'execute', 'holocron-monitor', ...local, '--json', '--command'];
    const silent = status(...local, '--secret-names', names);
    expect(silent.stderr).toBe('');
    expect(silent.status).toBe(1);
    expect(silent.stdout).toContain(
      'monitor SILENT (last probe unknowns ago, no probe inside 120s)'
    );
    expect(silent.calls).toEqual([
      [...read, latest],
      [...read, lastHeartbeat],
    ]);

    // Fire the real scheduled handler against the same D1. Give it only an
    // inline page and the DB, never the configured door URL or a webhook.
    onTestFinished(() => {
      vi.unstubAllEnvs();
    });
    for (const key of Object.keys(process.env)) {
      if (/^(CLOUDFLARE_|CF_)/.test(key)) vi.stubEnv(key, undefined);
    }
    vi.stubEnv('CLOUDFLARE_CF_FETCH_ENABLED', 'false');
    const proxy = await getPlatformProxy<{ DB: MonitorDatabase }>({
      configPath: path.join(packageDir, 'wrangler.jsonc'),
      persist: { path: path.join(folder, 'v3') },
      remoteBindings: false,
      envFiles: [],
    });
    try {
      const bindings = {
        DB: proxy.env.DB,
        CANARY_URL: 'data:text/plain,holocron-canary-serving',
        HEARTBEAT_CRON: '0 15 * * *',
      };
      async function fire(cron: string) {
        const pending: Promise<unknown>[] = [];
        await monitor.scheduled({ cron }, bindings, { waitUntil: (task) => pending.push(task) });
        await Promise.all(pending);
      }

      await fire('* * * * *');
      const starting = status(...local, '--secret-names', names);
      expect(starting.stderr).toBe('');
      expect(starting.status).toBe(0);
      expect(starting.stdout).toMatch(
        /^pages ok\ndoor unconfigured\nlast probe \d+s ago\nheartbeat none yet \(first at 15:00 UTC\)\nmonitor alive\n$/
      );
      expect(starting.calls).toEqual(silent.calls);

      // Move the first minute outside the window, then let fresh probes replace
      // both latest rows. Only the full history can reveal the missing heartbeat.
      await bindings.DB.prepare('UPDATE probe_results SET at = at - ?')
        .bind(TWO_DAYS_MS + 60_000)
        .run();
      await fire('* * * * *');
      const overdue = status(...local, '--secret-names', names, '--since', '30m');
      expect(overdue.stderr).toBe('');
      expect(overdue.status).toBe(1);
      expect(overdue.stdout).toMatch(
        /^pages ok\ndoor unconfigured\nlast probe \d+s ago\nheartbeat none yet \(first at 15:00 UTC\)\nprobes since 30m: 2 \(failed 0\)\nmonitor SILENT \(no heartbeat has ever been recorded\)\n$/
      );
      expect(overdue.calls).toEqual([...silent.calls, [...read, windowQuery]]);

      await fire(bindings.HEARTBEAT_CRON);
    } finally {
      await proxy.dispose();
    }

    const alive = status('--secret-names', names, ...local, '--since', '30m');
    expect(alive.stderr).toBe('');
    expect(alive.status).toBe(0);
    expect(alive.stdout).toMatch(
      /^pages ok\ndoor unconfigured\nlast probe \d+s ago\nheartbeat \S+ \(0 h ago\)\nprobes since 30m: 2 \(failed 0\)\nmonitor alive\n$/
    );
    expect(alive.calls).toEqual([...silent.calls, [...read, windowQuery]]);

    const missing = status(...local, '--secret-names', 'ALERT_WEBHOOK_URL,DOOR_PROBE_KEY');
    expect(missing.stderr).toBe('');
    expect(missing.status).toBe(1);
    expect(missing.stdout).toContain('monitor UNCONFIGURED (missing: CANARY_URL)');
    expect(missing.calls).toEqual(silent.calls);
    for (const run of [silent, alive, missing]) console.info(run.stdout, 'exit', run.status);
  });

  it("resolves relative state from the caller's working folder", () => {
    const run = status('--local', '--persist-to', path.basename(folder), '--secret-names', names);
    const expected = realpathSync(folder);
    expect(run.calls.map((args: string[]) => realpathSync(args[5]))).toEqual([expected, expected]);
    expect(run.stderr).toBe('');
    expect(run.stdout).toContain('last probe');
  });

  it.each([
    ['--local', '--secret-names', names],
    ['--local', '--persist-to', 'state'],
    ['--persist-to', 'state'],
    ['--secret-names', names],
    ['--local', '--secret-names', names, '--persist-to'],
    ['--local', '--persist-to', 'state', '--secret-names'],
    ['--local', '--persist-to', '--secret-names', names],
    ['--secret-names', '--local', '--persist-to', 'state'],
    ['--local', '--persist-to', 'state', '--secret-names', ''],
    ['--database'],
    ['--worker', '--local'],
    ['--since'],
  ])('refuses invalid arguments starting with %s before Wrangler runs (%#)', (...args) => {
    const run = status(...args);
    expect(run.calls).toEqual([]);
    expect(run.status).toBe(1);
    expect(run.stdout).toBe('');
    expect(run.stderr).toMatch(/^status: [ -~]+\n$/);
  });

  it.each([
    { database: 'holocron-monitor', worker: 'holocron-monitor', args: [] },
    {
      database: 'test-db',
      worker: 'test-worker',
      args: ['--database', 'test-db', '--worker', 'test-worker', '--since', '30m'],
    },
  ])('preserves the intercepted remote arguments for $database', ({ database, worker, args }) => {
    const read = ['d1', 'execute', database, '--remote', '--json', '--command'];
    const run = status(...args);
    expect(run.calls).toEqual([
      ['secret', 'list', '--name', worker, '--format', 'json'],
      [...read, latest],
      [...read, lastHeartbeat],
      ...(args.includes('--since') ? [[...read, windowQuery]] : []),
    ]);
  });
});
