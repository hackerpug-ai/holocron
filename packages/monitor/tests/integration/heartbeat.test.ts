/**
 * MON-004 — the monitor's own sign of life, and the status command that reads it.
 *
 * A dead monitor and a healthy one are both quiet, and a monitor deployed without
 * its secrets looks exactly like a working one. These three cases are the answer:
 *
 * - `MON-HEARTBEAT-FROM-MONITOR` — the deployed Worker's OWN cron posts
 *   `holocron-monitor alive` with counts read from `probe_results`, and writes a
 *   `heartbeats` row carrying the interval it is expected to keep.
 * - `MON-SILENCE-VISIBLE` — `node scripts/status.mjs` reads `monitor alive` while
 *   the heartbeat is current, and `monitor SILENT` with exit 1 once the cron
 *   triggers are removed and twice the interval has passed.
 * - `MON-STATUS-UNCONFIGURED` — a monitor with no secrets records `unconfigured`
 *   probe rows, sends nothing, and status names the three missing secrets.
 *
 * Every case drives MON-002's run-scoped stack of REAL Workers: a throwaway
 * target page, a throwaway sink that records what was POSTed, and the monitor's
 * own D1 database. Nothing here fires a scheduled handler, calls a manual cron
 * route or writes a `probe_results`/`heartbeats` row: the rows under assertion are
 * the ones the deployed Worker's own scheduled invocation wrote, and the message
 * under assertion is the one its own cron POSTed.
 *
 * The one thing this file does that the harness does not: it redeploys the
 * run-scoped monitor with a THREE-MINUTE heartbeat cron (every third minute) and
 * `HEARTBEAT_EVERY_MINUTES` 3, so the proofs finish in minutes instead of waiting
 * for 15:00 UTC. Production keeps `0 15 * * *` and 1440 (MON-001's
 * `wrangler.jsonc`); the branch compares `controller.cron` to `env.HEARTBEAT_CRON`
 * rather than to a literal, which is exactly what makes that possible. The
 * redeploy reuses the harness's Worker name, database and secrets, so teardown
 * still removes everything the stack created.
 *
 * Every wait is a wall-clock wait. The first tick of a freshly deployed Cron
 * Trigger is waited for on Cloudflare's own documented propagation window (up to
 * fifteen minutes); waiting less would measure propagation instead of the watch.
 */
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { unstable_readConfig } from 'wrangler';
import {
  askWrangler,
  type MonitorStack,
  openMonitorStack,
  type SinkMessage,
} from './harness/monitor-stack';

/** `packages/monitor/tests/integration` → `packages/monitor`. */
const PACKAGE_DIR = path.resolve(import.meta.dirname, '..', '..');
const MONITOR_CONFIG_PATH = path.join(PACKAGE_DIR, 'wrangler.jsonc');
const STATUS_SCRIPT = path.join(PACKAGE_DIR, 'scripts', 'status.mjs');

/** The title the monitor's own cron posts, and the words the operator reads. */
const HEARTBEAT_TITLE = 'holocron-monitor alive';

/** The run-scoped cadence: a heartbeat every three minutes, not every day. */
const HEARTBEAT_CRON = '*/3 * * * *';
const HEARTBEAT_EVERY_MINUTES = '3';
/** `HEARTBEAT_EVERY_MINUTES` × 60, the value the `heartbeats` row must carry. */
const EXPECTED_EVERY_S = 180;

/** The three secrets a configured monitor has, in the order status names them. */
const REQUIRED_SECRETS = ['ALERT_WEBHOOK_URL', 'CANARY_URL', 'DOOR_PROBE_KEY'] as const;

/**
 * How long the FIRST scheduled invocation may take after a deploy.
 *
 * Cloudflare's own cron documentation is explicit: adding a Cron Trigger "may
 * take several minutes (up to 15 minutes) to propagate to the Cloudflare global
 * network". A case that read the sink before the first tick would be measuring
 * propagation rather than the watch.
 */
const PROPAGATION_BOUND_MS = 15 * 60_000;
/** Propagation, plus two heartbeat intervals, plus a minute of slack. */
const FIRST_HEARTBEAT_TIMEOUT_MS = PROPAGATION_BOUND_MS + 2 * 3 * 60_000 + 60_000;
/** Propagation, plus two probe minutes, plus a minute of slack. */
const FIRST_PROBE_TIMEOUT_MS = PROPAGATION_BOUND_MS + 3 * 60_000;
/** How often a wait re-reads the sink or the database. */
const POLL_MS = 10_000;
/** The silence window AC-2 waits through: twice the interval, plus a minute. */
const SILENCE_WAIT_MS = 7 * 60_000;
/**
 * How long the last heartbeat may take to become twice its interval old after
 * that window: a removed schedule stops on Cloudflare's propagation, and one more
 * tick can land a couple of minutes after the removal deploy.
 */
const SILENCE_SETTLE_MS = 4 * 60_000;
/** Two Workers' clocks differ by milliseconds; a small slack keeps an ordering
 * assertion about real timestamps from flaking on that difference alone. */
const CLOCK_SLACK_MS = 2_000;
/**
 * How long AC-1 watches the `heartbeats` table after the first row. Shorter than
 * one heartbeat period, so a heartbeat on its own cron adds nothing, while a
 * heartbeat dispatched on the per-minute probe cron would add two rows.
 */
const CADENCE_WINDOW_MS = 130_000;

/** One `probe_results` row, as the CLI returned it. */
type ProbeRow = Record<string, unknown>;

/** One `heartbeats` row, as the CLI returned it. */
type HeartbeatRow = Record<string, unknown>;

/**
 * The run-scoped monitor this file redeploys, and the config it was deployed from.
 *
 * The config is kept in memory as well as on disk: the temporary directory lives
 * under this machine's `TMPDIR`, which the agent scratch cleaner empties, and a
 * case that waited ten minutes for a heartbeat found its config file gone. Every
 * deploy re-materializes the file from this object first.
 */
interface HeartbeatMonitor {
  readonly name: string;
  readonly configPath: string;
  readonly dir: string;
  readonly config: Record<string, unknown>;
}

/** One `node scripts/status.mjs` run: its exit code and both streams. */
interface StatusRun {
  readonly exit: number;
  readonly stdout: string;
  readonly stderr: string;
}

describe('MON-004 — the monitor’s own sign of life, and a silent or unconfigured monitor says so', () => {
  it('MON-HEARTBEAT-FROM-MONITOR — the monitor’s own cron posts the daily sign of life with real counts', async () => {
    let stack: MonitorStack | undefined;
    let monitor: HeartbeatMonitor | undefined;
    await runCase(
      async () => {
        // The deployed bundle must carry the heartbeat at all: a Worker whose
        // scheduled handler has no heartbeat branch can never post one, and this
        // is the cheapest honest observation of that. It runs before any deploy,
        // so a tree without the branch fails here rather than after a wait.
        const bundle = buildBundle();
        expect(bundle, 'the bundle the monitor deploys carries the heartbeat title').toContain(
          HEARTBEAT_TITLE
        );

        const opened = await openMonitorStack({ heartbeatEveryMinutes: HEARTBEAT_EVERY_MINUTES });
        stack = opened;
        monitor = deployHeartbeatMonitor(opened, { secrets: true });

        // ---- the monitor's own cron posts the sign of life -------------------
        // Nothing in this case POSTs to the sink: the only writer is the deployed
        // Worker's scheduled invocation on its own three-minute trigger.
        const withHeartbeat = await eventually(
          `a ${HEARTBEAT_TITLE} message carrying probes 24h: N with N >= 3`,
          () => opened.messages(),
          (messages) =>
            messages.some(
              (message) => message.title === HEARTBEAT_TITLE && probesOf(message.body) >= 3
            ),
          FIRST_HEARTBEAT_TIMEOUT_MS,
          summarizeMessages,
          POLL_MS
        );
        const heartbeats = withHeartbeat.filter((message) => message.title === HEARTBEAT_TITLE);
        // The NEWEST message, not the first: `probes 24h` only grows, so the
        // newest is the one the wait's `N >= 3` predicate matched, and it is the
        // one whose row is newest too. Taking the first message paired a
        // two-probe heartbeat with a later row and failed on both counts.
        const heartbeat = heartbeats[heartbeats.length - 1] as SinkMessage;
        const probes = probesOf(heartbeat.body);
        const failed = failedOf(heartbeat.body);

        // The row the same invocation wrote, read from the monitor's own database
        // and paired by time: the row closest to the message's arrival is the one
        // that produced it, even if another heartbeat landed between the reads.
        const rows = readHeartbeats(opened.monitor.database);
        const arrival = Date.parse(heartbeat.arrivedAt);
        const row = rows.reduce<HeartbeatRow | undefined>((closest, candidate) => {
          if (closest === undefined) return candidate;
          return Math.abs(Number(candidate.at) - arrival) < Math.abs(Number(closest.at) - arrival)
            ? candidate
            : closest;
        }, undefined);
        const expectedEveryS = Number(row?.expected_every_s);
        const rowAt = Number(row?.at);

        // The counts in the message are the counts in the database, not a
        // constant: the row records what the message said.
        const probeRows = await opened.probeRows();
        const counted = countProbes(probeRows, rowAt);

        report('MON-HEARTBEAT-FROM-MONITOR observations', [
          `run=${opened.runId}`,
          `monitor=${opened.monitor.name}`,
          `sink=${JSON.stringify(withHeartbeat.map((m) => `${m.title}/${m.outcome}`))}`,
          `heartbeat_title=${heartbeat.title}`,
          `heartbeat_probes_24h=${probes} heartbeat_failed=${failed}`,
          `heartbeats_rows=${rows.length}`,
          `heartbeats_expected_every_s=${expectedEveryS}`,
          `heartbeats_probes_24h=${String(row?.probes_24h)} failed_24h=${String(row?.failed_24h)}`,
          `probe_rows_at_heartbeat=${counted.probes} failed_at_heartbeat=${counted.failed}`,
          `heartbeat_arrived_at=${heartbeat.arrivedAt}`,
          `heartbeat_row_at=${iso(rowAt)}`,
        ]);

        // TC-1 — the sink holds at least one message titled `holocron-monitor alive`.
        expect(heartbeats.length, `at least one ${HEARTBEAT_TITLE} message`).toBeGreaterThanOrEqual(
          1
        );
        expect(heartbeat.title, 'the operator reads holocron-monitor alive').toBe(HEARTBEAT_TITLE);
        expect(heartbeat.outcome, 'the sink accepted the monitor’s own POST').toBe('accepted');

        // TC-2 — the body carries `probes 24h: <N>` with N at least 3, and the
        // failure count beside it.
        expect(heartbeat.body, 'the body carries the 24-hour probe count').toMatch(
          /probes 24h: \d+/
        );
        expect(probes, 'the 24-hour probe count is at least 3').toBeGreaterThanOrEqual(3);
        expect(heartbeat.body, 'the body carries the 24-hour failure count').toMatch(/failed: \d+/);
        expect(failed, 'a healthy stack has no failed probe in the window').toBe(0);

        // TC-3 — the `heartbeats` table holds a row whose `expected_every_s` is 180.
        expect(row, 'the heartbeat wrote a row').toBeDefined();
        expect(expectedEveryS, 'the row carries the interval it is expected to keep').toBe(
          EXPECTED_EVERY_S
        );

        // The row and the message are the same invocation: the row's time is the
        // message's arrival, not a value written by this test.
        expect(Math.abs(arrival - rowAt)).toBeLessThanOrEqual(CLOCK_SLACK_MS + 60_000);

        // The counts are real: the row's own numbers match the probe rows the
        // monitor wrote in the same 24-hour window.
        expect(Number(row?.probes_24h), 'the row counts the probes the monitor wrote').toBe(
          counted.probes
        );
        expect(Number(row?.failed_24h), 'the row counts the failures it saw').toBe(counted.failed);

        // The message and the row are one measurement, not two: the body's two
        // numbers are exactly the row's two numbers.
        expect(probes, 'the message counts the probes the row recorded').toBe(
          Number(row?.probes_24h)
        );
        expect(failed, 'the message counts the failures the row recorded').toBe(
          Number(row?.failed_24h)
        );

        // The heartbeat is dispatched on `env.HEARTBEAT_CRON`, not on the probe
        // minute. Two observations say so, and neither depends on how punctually
        // Cloudflare delivers a tick (measured: the first tick of a fresh deploy
        // landed ~45 s into its minute):
        //
        // 1. a window shorter than one heartbeat period adds no row at all, where
        //    a heartbeat on the per-minute probe cron would add two;
        // 2. the monitor has written fewer heartbeats than page probes, where a
        //    per-minute dispatch would write one of each.
        const beforeCadence = rows.length;
        await sleep(CADENCE_WINDOW_MS);
        const afterCadence = readHeartbeats(opened.monitor.database);
        const pagesProbes = (await opened.probeRows()).filter(
          (probe) => targetOf(probe) === 'pages'
        ).length;

        report('MON-HEARTBEAT-FROM-MONITOR cadence observations', [
          `heartbeat_row_at=${iso(rowAt)}`,
          `heartbeats_before_window=${beforeCadence}`,
          `heartbeats_after_window=${afterCadence.length}`,
          `pages_probes=${pagesProbes}`,
          `cadence_window_ms=${CADENCE_WINDOW_MS}`,
        ]);

        expect(
          afterCadence.length - beforeCadence,
          'a window shorter than one heartbeat period adds no heartbeat'
        ).toBe(0);
        expect(
          afterCadence.length,
          'the heartbeat runs less often than the probe minute'
        ).toBeLessThan(pagesProbes);
      },
      async () => {
        await teardownMonitor(monitor);
        await stack?.teardown();
      }
    );
  }, 2_400_000);

  it('MON-SILENCE-VISIBLE — a monitor whose cron stopped reads SILENT in the status command', async () => {
    const stack = await openMonitorStack({ heartbeatEveryMinutes: HEARTBEAT_EVERY_MINUTES });
    let monitor: HeartbeatMonitor | undefined;
    await runCase(
      async () => {
        monitor = deployHeartbeatMonitor(stack, { secrets: true });

        // ---- the monitor is alive -------------------------------------------
        await eventually(
          `a ${HEARTBEAT_TITLE} message in the sink`,
          () => stack.messages(),
          (messages) => messages.some((message) => message.title === HEARTBEAT_TITLE),
          FIRST_HEARTBEAT_TIMEOUT_MS,
          summarizeMessages,
          POLL_MS
        );

        const alive = runStatus(stack.monitor.database, stack.monitor.name);

        // ---- the cron triggers are removed ----------------------------------
        // A real wrangler deploy of the same Worker with no `triggers` block: the
        // schedule is gone, the code and the database are not.
        removeCronTriggers(monitor);

        // Twice the interval, plus a minute: the last heartbeat is now older than
        // `2 × expected_every_s`, which is the only thing that makes silence
        // visible without a second watcher.
        await sleep(SILENCE_WAIT_MS);

        // A removed schedule stops firing on Cloudflare's own propagation, not on
        // this process's clock: measured on this account, one more heartbeat
        // landed ~2.5 minutes after the removal deploy. The AC's THEN is "once
        // the last heartbeat is older than twice its expected interval", so the
        // wait is for that condition — bounded, and read from the monitor's own
        // row, never assumed from the sleep above.
        await waitForHeartbeatAge(stack.monitor.database, SILENCE_SETTLE_MS);

        const silent = runStatus(stack.monitor.database, stack.monitor.name);
        const rows = readHeartbeats(stack.monitor.database);
        const last = rows[0] as HeartbeatRow | undefined;

        report('MON-SILENCE-VISIBLE observations', [
          `run=${stack.runId}`,
          `monitor=${stack.monitor.name}`,
          `alive_exit=${alive.exit}`,
          `alive_verdict=${verdictOf(alive.stdout)}`,
          `silent_exit=${silent.exit}`,
          `silent_verdict=${verdictOf(silent.stdout)}`,
          `heartbeats_rows=${rows.length}`,
          `last_heartbeat_at=${iso(Number(last?.at))}`,
          `expected_every_s=${String(last?.expected_every_s)}`,
          `silence_wait_ms=${SILENCE_WAIT_MS}`,
        ]);

        // TC-4 — the first status prints `monitor alive` and exits 0.
        expect(
          alive.exit,
          `status exited ${String(alive.exit)}:\n${alive.stdout}${alive.stderr}`
        ).toBe(0);
        expect(alive.stdout, 'the first status reads monitor alive').toContain('monitor alive');
        expect(alive.stdout, 'the first status names the pages verdict').toContain('pages ok');
        expect(alive.stdout, 'the first status names the last probe').toMatch(
          /last probe \d+s ago/
        );

        // TC-5 — the second status prints `monitor SILENT` with `last heartbeat`
        // and exits 1.
        expect(
          silent.exit,
          `status exited ${String(silent.exit)}:\n${silent.stdout}${silent.stderr}`
        ).toBe(1);
        expect(silent.stdout, 'the second status reads monitor SILENT').toContain('monitor SILENT');
        expect(silent.stdout, 'the second status names the last heartbeat').toContain(
          'last heartbeat'
        );
        expect(silent.stdout, 'the second status never reads monitor alive').not.toContain(
          'monitor alive'
        );
      },
      async () => {
        await teardownMonitor(monitor);
        await stack.teardown();
      }
    );
  }, 2_400_000);

  it('MON-STATUS-UNCONFIGURED — a monitor with no secrets says which are missing and sends nothing', async () => {
    const stack = await openMonitorStack({ heartbeatEveryMinutes: HEARTBEAT_EVERY_MINUTES });
    let monitor: HeartbeatMonitor | undefined;
    await runCase(
      async () => {
        // The fixture: the run-scoped monitor with its D1 migrated and NO secrets.
        // The instant is captured first, so a probe the harness's own deploy wrote
        // before the secrets were removed cannot be read as this fixture's row.
        const withoutSecretsAt = Date.now();
        monitor = deployHeartbeatMonitor(stack, { secrets: false });

        // ---- two scheduled runs, both recorded as a setup gap ----------------
        const rows = await eventually(
          'the monitor’s own cron to record unconfigured rows for both targets, twice',
          () => stack.probeRows(),
          (seen) =>
            unconfiguredRows(seen).filter(
              (row) => targetOf(row) === 'pages' && atOf(row) >= withoutSecretsAt
            ).length >= 2 &&
            unconfiguredRows(seen).filter(
              (row) => targetOf(row) === 'door' && atOf(row) >= withoutSecretsAt
            ).length >= 2,
          FIRST_PROBE_TIMEOUT_MS,
          summarizeRows,
          POLL_MS
        );
        const afterDeploy = rows.filter((row) => atOf(row) >= withoutSecretsAt);
        const unconfigured = unconfiguredRows(afterDeploy);
        const otherClasses = afterDeploy.filter((row) => classOf(row) !== 'unconfigured');
        const messages = await stack.messages();
        const status = runStatus(stack.monitor.database, stack.monitor.name);

        report('MON-STATUS-UNCONFIGURED observations', [
          `run=${stack.runId}`,
          `monitor=${stack.monitor.name}`,
          `probe_rows_after_deploy=${afterDeploy.length}`,
          `unconfigured_rows=${unconfigured.length}`,
          `unconfigured_targets=${JSON.stringify([...new Set(unconfigured.map(targetOf))])}`,
          `other_class_rows=${otherClasses.length}`,
          `sink_messages=${messages.length}`,
          `status_exit=${status.exit}`,
          `status_verdict=${verdictOf(status.stdout)}`,
        ]);

        // TC-6 — `probe_results` holds unconfigured rows, one per target per run,
        // and no row of any other class: a monitor that cannot reach its channel
        // never records a healthy probe.
        expect(unconfigured.length, 'the monitor recorded its setup gap').toBeGreaterThanOrEqual(2);
        expect(
          [...new Set(unconfigured.map(targetOf))].sort(),
          'both targets recorded the gap'
        ).toEqual(['door', 'pages']);
        // One row per target per run: the two counts are written by the same
        // invocation, so they differ by at most the one run in flight.
        const pagesRows = unconfigured.filter((row) => targetOf(row) === 'pages').length;
        const doorRows = unconfigured.filter((row) => targetOf(row) === 'door').length;
        expect(
          Math.abs(pagesRows - doorRows),
          'the two targets are written by the same run'
        ).toBeLessThanOrEqual(1);
        expect(otherClasses, 'no probe was recorded as ok, down, wrong_content or door').toEqual(
          []
        );

        // Nothing was sent: a half-configured monitor must not page the operator
        // about its own setup.
        expect(messages, 'the unconfigured monitor sent nothing').toHaveLength(0);

        // TC-7 — status names the three missing secrets and exits 1.
        expect(
          status.exit,
          `status exited ${String(status.exit)}:\n${status.stdout}${status.stderr}`
        ).toBe(1);
        expect(status.stdout, 'status names every missing secret').toContain(
          `monitor UNCONFIGURED (missing: ${REQUIRED_SECRETS.join(', ')})`
        );
        expect(status.stdout, 'an unconfigured monitor never reads alive').not.toContain(
          'monitor alive'
        );
      },
      async () => {
        await teardownMonitor(monitor);
        await stack.teardown();
      }
    );
  }, 2_400_000);

  it('MON-STATUS-SINCE — status --since counts the probes in the window and still reads alive', async () => {
    const stack = await openMonitorStack({ heartbeatEveryMinutes: HEARTBEAT_EVERY_MINUTES });
    let monitor: HeartbeatMonitor | undefined;
    await runCase(
      async () => {
        monitor = deployHeartbeatMonitor(stack, { secrets: true });

        // The window needs rows: wait for the monitor's own cron to record its
        // first probe of the pages, which is also what makes the monitor alive.
        const rows = await eventually(
          'the monitor’s own cron to record a probe of the pages',
          () => stack.probeRows(),
          (seen) => seen.some((row) => targetOf(row) === 'pages'),
          FIRST_PROBE_TIMEOUT_MS,
          summarizeRows,
          POLL_MS
        );

        // The instant is captured before the run, so the count this test makes
        // cannot include a row the status could not have seen. The rows are read
        // again afterwards, so the bounds are the rows that existed when the
        // status ran and the rows that exist now — never a stale snapshot.
        const statusAt = Date.now();
        const status = runStatus(stack.monitor.database, stack.monitor.name, ['--since', '30m']);
        const after = await stack.probeRows();
        const window = /probes since 30m: (\d+) \(failed (\d+)\)/.exec(status.stdout);
        const seenByStatus = countProbes(after, statusAt, 30 * 60_000);
        const existing = countProbes(after, Date.now(), 30 * 60_000);

        report('MON-STATUS-SINCE observations', [
          `run=${stack.runId}`,
          `monitor=${stack.monitor.name}`,
          `probe_rows=${rows.length}`,
          `probe_rows_after_status=${after.length}`,
          `probe_rows_in_30m_at_status=${seenByStatus.probes} failed_in_30m=${seenByStatus.failed}`,
          `probe_rows_in_30m_now=${existing.probes}`,
          `status_exit=${status.exit}`,
          `status_verdict=${verdictOf(status.stdout)}`,
          `status_window_line=${window === null ? 'none' : window[0]}`,
        ]);

        // The flag the task's MUST and AGENTS.md document: a readable monitor
        // prints the window line and still reads alive.
        expect(
          status.exit,
          `status exited ${String(status.exit)}:\n${status.stdout}${status.stderr}`
        ).toBe(0);
        expect(status.stdout, 'the monitor still reads alive').toContain('monitor alive');
        expect(status.stdout, 'the pages verdict is printed').toContain('pages ok');
        expect(window, 'the window line is printed').not.toBeNull();

        const probes = Number(window?.[1]);
        const failed = Number(window?.[2]);
        expect(probes, 'the window counts the probes the monitor wrote').toBeGreaterThanOrEqual(1);
        // The status ran after `statusAt`, so it saw at least the rows that
        // existed then, and it cannot have counted more than exist now.
        expect(probes, 'the window counts every row the status could see').toBeGreaterThanOrEqual(
          seenByStatus.probes
        );
        expect(probes, 'the window cannot count more rows than exist').toBeLessThanOrEqual(
          existing.probes
        );
        expect(failed, 'a healthy stack has no failed probe in the window').toBe(0);
      },
      async () => {
        await teardownMonitor(monitor);
        await stack.teardown();
      }
    );
  }, 2_400_000);
});

// ---------------------------------------------------------------------------
// The run-scoped monitor, redeployed on a three-minute heartbeat
// ---------------------------------------------------------------------------

/**
 * Redeploys the stack's monitor with a three-minute heartbeat cron.
 *
 * The harness deploys the monitor from the package config, whose heartbeat cron
 * is `0 15 * * *` — correct for production and useless for a proof that must
 * finish in minutes. The branch compares `controller.cron` to
 * `env.HEARTBEAT_CRON`, so the run-scoped Worker is deployed with both the
 * trigger and the var set to the same three-minute expression, and
 * `HEARTBEAT_EVERY_MINUTES` 3.
 *
 * The Worker name, the database and the secrets are the harness's own: this
 * writes a temporary config beside the run and deploys the same name, so
 * `stack.teardown()` still removes everything the stack created.
 */
function deployHeartbeatMonitor(
  stack: MonitorStack,
  options: { readonly secrets: boolean }
): HeartbeatMonitor {
  const pkg = unstable_readConfig({ config: MONITOR_CONFIG_PATH }) as {
    readonly main?: string;
    readonly compatibility_date?: string;
    readonly compatibility_flags?: readonly string[];
    readonly account_id?: string;
    readonly vars?: Readonly<Record<string, string>>;
  };
  if (pkg.main === undefined || pkg.main === '') {
    throw new Error(`${MONITOR_CONFIG_PATH} declares no \`main\``);
  }

  const dir = mkdtempSync(path.join(os.tmpdir(), `mon-004-${stack.runId}-`));
  const configPath = path.join(dir, 'monitor.json');
  const databaseId = databaseIdOf(stack.monitor.database);

  const config = monitorConfig({
    name: stack.monitor.name,
    main: path.resolve(PACKAGE_DIR, pkg.main),
    compatibility_date: pkg.compatibility_date ?? '2026-07-22',
    compatibility_flags: pkg.compatibility_flags ?? [],
    account_id: pkg.account_id,
    database: { name: stack.monitor.database, id: databaseId },
    vars: {
      // The GIVEN's fixture: `DOOR_PROBE_URL` unset, so only the pages are probed.
      // The package config carries the production door address, and spreading it
      // would make the run-scoped monitor probe the real door every minute.
      ...withoutDoorProbeUrl(pkg.vars ?? {}),
      HEARTBEAT_CRON,
      HEARTBEAT_EVERY_MINUTES,
    },
    crons: ['* * * * *', HEARTBEAT_CRON],
  });
  writeConfigFile(configPath, config);

  // The fixture's "0 secrets on the Worker": the harness installed the two it
  // needs to deploy, so they are removed before the redeploy that activates the
  // removal. `DOOR_PROBE_KEY` was never installed (this stack has no door).
  if (!options.secrets) {
    for (const name of ['ALERT_WEBHOOK_URL', 'CANARY_URL']) {
      const removed = askWrangler(['secret', 'delete', name, '--name', stack.monitor.name]);
      expect(
        removed.exit,
        `removing ${name} from ${stack.monitor.name} exited ${String(removed.exit)}\n${removed.stderr}`
      ).toBe(0);
    }
  }

  const deployed = askWrangler(['deploy', '--config', configPath, '--name', stack.monitor.name]);
  expect(
    deployed.exit,
    `deploying ${stack.monitor.name} with the heartbeat cron exited ${String(deployed.exit)}\n${deployed.stderr}`
  ).toBe(0);

  return { name: stack.monitor.name, configPath, dir, config };
}

/**
 * Removes the Worker's cron triggers with a real wrangler deploy of the same
 * config, with an EMPTY `triggers.crons` list. The code, the database and the
 * secrets are untouched: only the schedule stops.
 *
 * An empty list, not a missing `triggers` block: measured on this account with
 * wrangler 4.127.1, a deploy whose config omits `triggers` leaves the existing
 * schedules in place (`GET …/workers/scripts/<name>/schedules` still lists both),
 * while `triggers: { crons: [] }` removes them. A case that removed the block
 * would wait seven minutes and still read `monitor alive`.
 */
function removeCronTriggers(monitor: HeartbeatMonitor): void {
  monitor.config.triggers = { crons: [] };
  writeConfigFile(monitor.configPath, monitor.config);

  const deployed = askWrangler(['deploy', '--config', monitor.configPath, '--name', monitor.name]);
  expect(
    deployed.exit,
    `removing the cron triggers of ${monitor.name} exited ${String(deployed.exit)}\n${deployed.stderr}`
  ).toBe(0);
}

/**
 * The package's non-secret vars, minus `DOOR_PROBE_URL`.
 *
 * The run-scoped monitor watches a throwaway target, not the production door: the
 * fixture's GIVEN is "`DOOR_PROBE_URL` unset so only the pages are probed", and a
 * spread of the package vars would point the door probe at the real archive.
 */
function withoutDoorProbeUrl(
  vars: Readonly<Record<string, string>>
): Readonly<Record<string, string>> {
  const copy: Record<string, string> = { ...vars };
  delete copy.DOOR_PROBE_URL;
  return copy;
}

/** The deploy config for the run-scoped monitor, as data. */
function monitorConfig(config: {
  readonly name: string;
  readonly main: string;
  readonly compatibility_date: string;
  readonly compatibility_flags: readonly string[];
  readonly account_id?: string;
  readonly database: { readonly name: string; readonly id: string };
  readonly vars: Readonly<Record<string, string>>;
  readonly crons: readonly string[];
}): Record<string, unknown> {
  return {
    name: config.name,
    main: config.main,
    compatibility_date: config.compatibility_date,
    ...(config.compatibility_flags.length === 0
      ? {}
      : { compatibility_flags: [...config.compatibility_flags] }),
    ...(config.account_id === undefined ? {} : { account_id: config.account_id }),
    // The monitor is reached by its cron triggers, not by a reader.
    workers_dev: false,
    triggers: { crons: [...config.crons] },
    d1_databases: [
      {
        binding: 'DB',
        database_name: config.database.name,
        database_id: config.database.id,
        migrations_dir: path.join(PACKAGE_DIR, 'migrations'),
      },
    ],
    vars: { ...config.vars },
  };
}

/**
 * Writes the config to disk, recreating its directory if the scratch cleaner took
 * it. Every deploy calls this first, so a long wait cannot leave the next deploy
 * without a config.
 */
function writeConfigFile(configPath: string, config: Record<string, unknown>): void {
  mkdirSync(path.dirname(configPath), { recursive: true });
  writeFileSync(configPath, `${JSON.stringify(config, null, 2)}\n`, 'utf8');
}

/** The run-scoped database's id, read from the real D1 list. */
function databaseIdOf(name: string): string {
  const listed = askWrangler(['d1', 'list', '--json']);
  expect(listed.exit, `listing D1 databases exited ${String(listed.exit)}\n${listed.stderr}`).toBe(
    0
  );
  const row = parseJsonArray<{ name: string; uuid: string }>(listed.stdout).find(
    (candidate) => candidate.name === name
  );
  if (row === undefined) throw new Error(`the D1 list does not name ${name}`);
  return row.uuid;
}

/** Removes the temporary config directory a case created. */
async function teardownMonitor(monitor: HeartbeatMonitor | undefined): Promise<void> {
  if (monitor === undefined) return;
  rmSync(monitor.dir, { recursive: true, force: true });
}

/**
 * The bundle the monitor deploys, built by the package's own pinned wrangler.
 *
 * `--dry-run` uploads nothing: it is the same bundling step a deploy runs, so a
 * heartbeat branch that is not in the source is not in the bundle either.
 */
function buildBundle(): string {
  const outdir = mkdtempSync(path.join(os.tmpdir(), 'mon-004-bundle-'));
  try {
    const built = askWrangler(['deploy', '--dry-run', '--outdir', outdir]);
    expect(
      built.exit,
      `wrangler deploy --dry-run exited ${String(built.exit)}\n${built.stderr}`
    ).toBe(0);
    // `--outdir` writes the bundle beside a README; only the JavaScript is the
    // bundle, and only the bundle is what a deploy uploads.
    const emitted = readdirSync(outdir).filter((file) => file.endsWith('.js'));
    expect(emitted.length, 'wrangler emitted a bundle').toBeGreaterThan(0);
    return emitted.map((file) => readText(path.join(outdir, file))).join('\n');
  } finally {
    rmSync(outdir, { recursive: true, force: true });
  }
}

// ---------------------------------------------------------------------------
// The status command, and the monitor's own database
// ---------------------------------------------------------------------------

/**
 * Runs `node scripts/status.mjs` against the run-scoped monitor.
 *
 * The script is spawned by path, exactly as the operator runs it, with the
 * run-scoped database and Worker named on the command line: the production
 * defaults (`holocron-monitor`) are what the gate steps use.
 */
function runStatus(database: string, worker: string, extra: readonly string[] = []): StatusRun {
  return spawnStatus(['--database', database, '--worker', worker, ...extra]);
}

/** One `node scripts/status.mjs` invocation with the given arguments. */
function spawnStatus(args: readonly string[]): StatusRun {
  const result = spawnSync(process.execPath, [STATUS_SCRIPT, ...args], {
    cwd: PACKAGE_DIR,
    encoding: 'utf8',
    timeout: 240_000,
    env: { ...process.env, CI: '1', WRANGLER_SEND_METRICS: 'false' },
  });
  return {
    exit: result.status ?? -1,
    stdout: result.stdout ?? '',
    stderr: `${result.stderr ?? ''}${result.error === undefined ? '' : `\n${result.error.message}`}`,
  };
}

/** Reads `heartbeats` from the run-scoped database with the pinned CLI. */
function readHeartbeats(database: string): HeartbeatRow[] {
  const read = askWrangler([
    'd1',
    'execute',
    database,
    '--remote',
    '--json',
    '--command',
    'SELECT id, at, expected_every_s, probes_24h, failed_24h FROM heartbeats ORDER BY id DESC',
  ]);
  expect(
    read.exit,
    `reading heartbeats from ${database} exited ${String(read.exit)}: ${reasonOf(read)}`
  ).toBe(0);
  const payload = parseJsonArray<{ results?: HeartbeatRow[] }>(read.stdout);
  return payload[0]?.results ?? [];
}

/**
 * Waits until the newest `heartbeats` row is older than twice its own
 * `expected_every_s`, or fails with the last read it managed.
 *
 * A read that fails is retried rather than thrown: this is a WAIT, not an
 * assertion, and the account's API answers a burst with a rate-limit error that
 * says nothing about the monitor. The condition itself is never assumed — it is
 * read from the monitor's own row — and the final `status` run is the assertion.
 */
async function waitForHeartbeatAge(database: string, timeoutMs: number): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  let last = 'no read yet';
  for (;;) {
    try {
      const rows = readHeartbeats(database);
      const row = rows[0] as HeartbeatRow | undefined;
      const at = Number(row?.at);
      const everyS = Number(row?.expected_every_s);
      last = `heartbeats=${rows.length} last=${iso(at)} expected_every_s=${String(everyS)}`;
      if (Number.isFinite(at) && everyS > 0 && Date.now() - at > 2 * everyS * 1_000) return;
    } catch (error) {
      last = `read failed: ${error instanceof Error ? error.message : String(error)}`;
    }
    const left = deadline - Date.now();
    if (left <= 0) {
      throw new Error(
        `the last heartbeat did not become older than twice its interval within ${timeoutMs} ms (last read: ${last})`
      );
    }
    await sleep(Math.min(POLL_MS, left));
  }
}

// ---------------------------------------------------------------------------
// Reading what the monitor wrote
// ---------------------------------------------------------------------------

function targetOf(row: ProbeRow): string {
  return String(row.target ?? '');
}

function classOf(row: ProbeRow): string {
  return String(row.class ?? '');
}

function atOf(row: ProbeRow | undefined): number {
  return Number(row?.at ?? 0);
}

function unconfiguredRows(rows: readonly ProbeRow[]): ProbeRow[] {
  return rows.filter((row) => classOf(row) === 'unconfigured');
}

/** The failure classes, restated from the monitor's own contract. */
const FAILURE_CLASSES = ['down', 'wrong_content', 'door'];

/**
 * The counts a heartbeat at `at` would read: every probe row in the 24 hours
 * before it, and how many of those were failures. Read from the same table the
 * Worker reads, so the message's numbers can be checked against it.
 */
function countProbes(
  rows: readonly ProbeRow[],
  at: number,
  windowMs: number = 24 * 60 * 60 * 1000
): { readonly probes: number; readonly failed: number } {
  const since = at - windowMs;
  const window = rows.filter((row) => atOf(row) >= since && atOf(row) <= at);
  return {
    probes: window.length,
    failed: window.filter((row) => FAILURE_CLASSES.includes(classOf(row))).length,
  };
}

/** The `probes 24h: <N>` number in a heartbeat body, or -1 when it is absent. */
function probesOf(body: string): number {
  const found = /probes 24h: (\d+)/.exec(body);
  return found === null ? -1 : Number(found[1]);
}

/** The `failed: <N>` number in a heartbeat body, or -1 when it is absent. */
function failedOf(body: string): number {
  const found = /failed: (\d+)/.exec(body);
  return found === null ? -1 : Number(found[1]);
}

/** The verdict line a status run printed, or `none`. */
function verdictOf(stdout: string): string {
  const found = /^monitor .*$/m.exec(stdout);
  return found === null ? 'none' : found[0];
}

function iso(ms: number): string {
  return Number.isFinite(ms) && ms > 0 ? new Date(ms).toISOString() : 'never';
}

/** A row set as one safe line: target, class and time — never a detail or a host. */
function summarizeRows(rows: readonly ProbeRow[]): string {
  return rows.map((row) => `${targetOf(row)}:${classOf(row)}@${atOf(row)}`).join(' ');
}

/** A ledger as one safe line: title and outcome — never a body. */
function summarizeMessages(messages: readonly SinkMessage[]): string {
  if (messages.length === 0) return 'no messages';
  return messages.map((message) => `${message.title}/${message.outcome}`).join(' ');
}

/** One case's observations, as the run's evidence. */
function report(title: string, lines: readonly string[]): void {
  console.info([`\n${title}:`, ...lines.map((line) => `  ${line}`)].join('\n'));
}

// ---------------------------------------------------------------------------
// Running a case and its teardown
// ---------------------------------------------------------------------------

/**
 * Runs a case's body and its teardown so that a teardown fault can never REPLACE
 * the error the body threw (U-MON-003-6): the body's error is rethrown as the
 * same object with the teardown fault appended and set as its `cause`, and a
 * teardown fault with no body error is thrown on its own.
 */
async function runCase<T>(body: () => Promise<T>, teardown: () => Promise<void>): Promise<T> {
  let value!: T;
  let bodyFailure: unknown;
  let bodyThrew = false;
  let teardownFailure: unknown;
  let teardownThrew = false;

  try {
    value = await body();
  } catch (error) {
    bodyThrew = true;
    bodyFailure = error;
  } finally {
    try {
      await teardown();
    } catch (fault) {
      teardownThrew = true;
      teardownFailure = fault;
    }
  }

  if (!bodyThrew) {
    if (teardownThrew) throw teardownFailure;
    return value;
  }
  if (teardownThrew) {
    const appended = `teardown also failed: ${
      teardownFailure instanceof Error ? teardownFailure.message : String(teardownFailure)
    }`;
    if (bodyFailure instanceof Error) {
      bodyFailure.message = `${bodyFailure.message}\n${appended}`;
      bodyFailure.cause = teardownFailure;
    }
  }
  throw bodyFailure;
}

// ---------------------------------------------------------------------------
// Waiting
// ---------------------------------------------------------------------------

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

/**
 * Re-reads a real dependency until it shows what the step waits for, or fails
 * with the safe summary of the last read. Never returns a canned value: the
 * `read` callback is the only source.
 */
async function eventually<T>(
  what: string,
  read: () => Promise<T>,
  reached: (value: T) => boolean,
  timeoutMs: number,
  summarize: (value: T) => string = () => '',
  intervalMs: number = POLL_MS
): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const value = await read();
    if (reached(value)) return value;
    const left = deadline - Date.now();
    if (left <= 0) {
      const last = summarize(value);
      throw new Error(
        `${what} did not happen within ${timeoutMs} ms${last === '' ? '' : ` (last read: ${last})`}`
      );
    }
    await sleep(Math.min(intervalMs, left));
  }
}

// ---------------------------------------------------------------------------
// Plumbing
// ---------------------------------------------------------------------------

/**
 * One line saying why a wrangler call failed.
 *
 * wrangler prints its API errors as JSON on stdout, with the useful sentence in a
 * `"text"` field, and its CLI errors on stderr. The last `"text"` value is the
 * most specific note, so it wins; otherwise the last non-empty line of either
 * stream is used. Never undefined, and never a secret.
 */
function reasonOf(result: { readonly stdout: string; readonly stderr: string }): string {
  const output = `${result.stdout}\n${result.stderr}`;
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

/** `wrangler … --json` prints one document, sometimes behind a banner line. */
function parseJsonArray<T>(stdout: string): T[] {
  const start = stdout.indexOf('[');
  if (start < 0) throw new Error(`no JSON array in wrangler output:\n${stdout}`);
  return JSON.parse(stdout.slice(start)) as T[];
}

function readText(file: string): string {
  return readFileSync(file, 'utf8');
}
