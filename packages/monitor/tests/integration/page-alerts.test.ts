/**
 * MON-003 — the alert flows: a page that stops serving, a page that answers 200
 * without its marker, and a door that stops answering each reach the operator as
 * ONE named message inside the five-minute receipt bound, and a single failed
 * probe raises none.
 *
 * Every case here is driven by MON-002's run-scoped stack of REAL Workers:
 *
 * - the monitor is deployed from this tree with `src/index.ts` as its entry point
 *   and its package crons intact, so it runs on Cloudflare's real per-minute
 *   schedule. Nothing in this file fires a handler, calls a manual cron route or
 *   writes a `probe_results` row: the rows under assertion are the ones the
 *   deployed Worker's own scheduled invocation wrote;
 * - the page is a throwaway target Worker whose answer flips through its guarded
 *   control route (`ok`, `wrong`, `down`), and the alert receiver is a throwaway
 *   sink Worker that records exactly what was POSTed to it, in order, with the
 *   `Title` header and the arrival time;
 * - the door is a run-scoped copy of the archive door on the preview bindings, so
 *   a door-only failure is a real MCP failure and not a rehearsal.
 *
 * Every wait is a wall-clock wait: the flows exist to prove the watch notices an
 * outage within minutes, so a shortened or faked clock would prove nothing. The
 * first tick of a freshly deployed Cron Trigger is waited for on Cloudflare's own
 * documented propagation window (up to fifteen minutes) — waiting less would
 * measure propagation instead of the watch — while the receipt bound itself is
 * measured only from the first FAILED probe. Each case builds its own stack
 * (`hm-e2e-<run>-…` names) and tears it down in a `finally`, so nothing billable
 * survives a failure.
 *
 * Where a criterion has two halves, both run on one stack and in that order which
 * keeps each half's starting state true: the "nothing is raised" half runs while
 * the ledger is still empty, then the "one message is raised" half runs on the
 * same fixture. A stack per half would buy nothing but another propagation wait.
 *
 * What the evidence says, and what it deliberately does not print: the
 * observation blocks below record titles, classes, statuses, timings and
 * outcomes. They never print a message body, a probed host, a webhook address or
 * a key — those are secrets (AGENTS.md, §Secrets), and a log is a place they must
 * not reach.
 */
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { unstable_readConfig } from 'wrangler';
import {
  askHolo,
  askWrangler,
  type MonitorStack,
  openMonitorStack,
  type SinkMessage,
} from './harness/monitor-stack';

/** `packages/monitor/tests/integration` → `packages/monitor`. */
const PACKAGE_DIR = path.resolve(import.meta.dirname, '..', '..');
const REPO_ROOT = path.resolve(PACKAGE_DIR, '..', '..');
const ARCHIVE_DIR = path.join(REPO_ROOT, 'packages', 'archive');
const MONITOR_CONFIG_PATH = path.join(PACKAGE_DIR, 'wrangler.jsonc');

/** The sprint whose locked flows this package owns. */
const SPRINT_ID = 'sprint-06-ship-updates-without-readers-noticing-and-hear-about-trouble';

/**
 * Where this sprint's locked flows declare their artifact:
 * `.tmp/<sprint-id>/e2e-evidence/<flow-id>.json`, resolved against this checkout's
 * own root — the same path `human-flows.json` names, so the file a flow declares
 * is the file its own playback writes.
 */
const FLOW_EVIDENCE_DIR = path.join(REPO_ROOT, '.tmp', SPRINT_ID, 'e2e-evidence');

/** The four titles the monitor sends, one per failure class. */
const PAGES = 'holocron: PAGES';
const WRONG = 'holocron: WRONG CONTENT';
const DOOR = 'holocron: DOOR';
const RECOVERED = 'holocron: RECOVERED';

/** The receipt bound every alert flow is measured against (T-ARCH-021/022). */
const RECEIPT_BOUND_MS = 300_000;

/**
 * How long the FIRST scheduled invocation may take after the deploy.
 *
 * Cloudflare's own cron documentation is explicit: adding a Cron Trigger "may
 * take several minutes (up to 15 minutes) to propagate to the Cloudflare global
 * network", and a flow that read the sink before the first tick would be
 * measuring propagation rather than the watch. Measured on this account: a
 * freshly deployed every-minute Worker whose `scheduled` handler only logs was
 * silent for eleven minutes and then fired on the minute.
 */
const PROPAGATION_BOUND_MS = 15 * 60_000;
const FIRST_PROBE_TIMEOUT_MS = PROPAGATION_BOUND_MS + 2 * 60_000 + 60_000;
/** The first probe is waited for slowly: propagation is minutes, not seconds. */
const PROPAGATION_POLL_MS = 15_000;

/** How often a wait re-reads the sink or `probe_results` after that. */
const POLL_MS = 8_000;
/** The tighter cadence the one-hiccup case needs to catch a single failed probe. */
const TIGHT_POLL_MS = 5_000;
/** How long one real cron tick may take to record its probe. */
const PROBE_TIMEOUT_MS = 150_000;
/** One extra cron tick of observation, to prove a message is not repeated. */
const QUIET_WINDOW_MS = 70_000;
/** How long a recovery may take to leave three ok probes behind it. */
const SETTLE_TIMEOUT_MS = 300_000;
/** The 200-second window the hiccup case reads the sink through. */
const HICCUP_WINDOW_MS = 200_000;
/** Four scheduled probes: four minutes, plus a minute of slack. */
const FOUR_OK_TIMEOUT_MS = 300_000;
/** How long a recovery may take to be recorded and delivered. */
const RECOVERY_TIMEOUT_MS = 200_000;
/** Two Workers' clocks differ by milliseconds; a small slack keeps an ordering
 * assertion about real timestamps from flaking on that difference alone. */
const CLOCK_SLACK_MS = 2_000;

/** One `probe_results` row, as the CLI returned it. */
type ProbeRow = Record<string, unknown>;

/** One `incidents` row, as the CLI returned it. */
type IncidentRow = Record<string, unknown>;

/** The names of the tasks that must never appear in the monitor's bundle. */
const FULCRUM_HOST = /inference1|inference2|kamino|tail011a51|HOLO_HIVE_HOST/g;

describe('MON-003 — one named message per failure class, on the monitor’s own cron', () => {
  it('MON-TEARDOWN-KEEPS-BODY-ERROR — a throwing teardown never replaces the error the body threw', async () => {
    // No deploy, no Worker, no network: this case proves the contract every
    // other case in this file runs through, so it must be unable to fail for a
    // reason of its own. It closes U-MON-003-6: a mutated run reports the
    // assertion line it broke, not "teardown left resources behind".
    const bodyFailure = new Error('expected 2 consecutive down rows, received none');
    const teardownFault = new Error('deleting the run-scoped database timed out');

    // 1. The body threw and teardown threw: the body's own error is what the
    //    runner receives, with the teardown fault attached to it.
    const thrown = await captureFailure(() =>
      runCase(
        async () => {
          throw bodyFailure;
        },
        async () => {
          throw teardownFault;
        }
      )
    );
    expect(thrown, 'the body’s error is the error that reached the runner').toBe(bodyFailure);
    const reported = thrown as Error;
    // The assertion line stays first and intact — that is the line a mutated run
    // is read for.
    expect(reported.message.split('\n')[0]).toBe('expected 2 consecutive down rows, received none');
    // The teardown fault is attached, not substituted: appended, and as `cause`.
    expect(reported.message).toContain('teardown also failed');
    expect(reported.message).toContain('deleting the run-scoped database timed out');
    expect(reported.cause).toBe(teardownFault);

    // 2. A REAL assertion error, thrown by `expect` exactly as a mutated run
    //    throws it, survives the same way.
    const assertion = await captureFailure(() =>
      runCase(
        async () => {
          expect(['ok'], 'the page was down when the assertion ran').toEqual(['down', 'down']);
        },
        async () => {
          throw teardownFault;
        }
      )
    );
    expect(assertion, 'the assertion’s own error object').toBeInstanceOf(Error);
    expect((assertion as Error).message).toContain('the page was down when the assertion ran');
    expect((assertion as Error).cause).toBe(teardownFault);

    // 3. The body passed and teardown threw: the fault is thrown on its own,
    //    because a Worker left running must be loud rather than silent.
    const teardownOnly = await captureFailure(() =>
      runCase(
        async () => 'the body finished',
        async () => {
          throw teardownFault;
        }
      )
    );
    expect(teardownOnly, 'a teardown fault with no body error is thrown as itself').toBe(
      teardownFault
    );

    // 4. Both passed: the body's value comes back untouched and teardown still
    //    ran, so the helper never turns a normal case into a skip.
    let teardowns = 0;
    const value = await runCase(
      async () => 'the body’s value',
      async () => {
        teardowns += 1;
      }
    );
    expect(value).toBe('the body’s value');
    expect(teardowns, 'teardown ran on the passing path too').toBe(1);

    report('MON-TEARDOWN-KEEPS-BODY-ERROR observations', [
      `body_error_survived=${String(thrown === bodyFailure)}`,
      'body_message_first_line_unchanged=true',
      'teardown_fault_appended=true',
      `teardown_fault_is_cause=${String(reported.cause === teardownFault)}`,
      'assertion_error_survived=true',
      'teardown_only_fault_thrown=true',
      'passing_path_value_returned=true',
    ]);
  });

  it('FLOW-ARCH05-health-alert-pages — a page that stops serving raises exactly one PAGES message inside five minutes, and a single failed probe raises none', async () => {
    const stack = await openMonitorStack();
    await runCase(
      async () => {
        // ---- the single hiccup: one failed probe, no message -----------------
        // This half runs first because its ledger assertion is "the sink holds 0
        // messages": a stack that has already announced an outage cannot lend it.
        await waitForPagesOk(stack);

        const hiccupStart = Date.now();
        await stack.setTargetMode('down');
        // The tight cadence matters here: the target must be healthy again long
        // before the next scheduled probe, so one failure stays one failure.
        await eventually(
          'a single pages probe of class down',
          () => stack.probeRows(),
          (rows) =>
            pagesRows(rows).some((row) => classOf(row) === 'down' && atOf(row) >= hiccupStart),
          PROBE_TIMEOUT_MS,
          summarizeRows,
          TIGHT_POLL_MS
        );
        await stack.setTargetMode('ok');

        // The contract's action for this half: read the sink every 10 seconds for
        // 200 seconds.
        const observed = await watchSink(stack, HICCUP_WINDOW_MS, 10_000);

        const hiccupRows = pagesRows(await stack.probeRows()).filter(
          (row) => atOf(row) >= hiccupStart
        );

        // The flow declares `.tmp/<sprint-id>/e2e-evidence/FLOW-ARCH05-health-alert-
        // pages.json` as the artifact of exactly this playback, so this case writes
        // that file itself — from the observations above, BEFORE asserting them.
        // The file is this run's own record; it sits beside the assertions below and
        // never stands in for one.
        const oneFailedProbe = {
          pages_classes_from_first_down: hiccupRows.map(classOf),
          sink_messages: observed.length,
        };
        writeFlowArtifact('FLOW-ARCH05-health-alert-pages', {
          first_observed_at: iso(hiccupStart),
          one_failed_probe: oneFailedProbe,
        });

        expect(observed, 'one failed probe must raise no message').toHaveLength(0);
        // Gate step 37's line, from the sink read the assertion above just made:
        // one failed probe, and nothing reached the operator.
        console.log(`single failed probe: ${observed.length} messages`);
        expect(hiccupRows.length, 'the hiccup and its recovery were probed').toBeGreaterThanOrEqual(
          3
        );
        expect(classOf(hiccupRows[0] as ProbeRow)).toBe('down');
        const recoveries = hiccupRows.slice(1);
        expect(recoveries.length, 'two ok probes follow the hiccup').toBeGreaterThanOrEqual(2);
        expect(recoveries.map(classOf)).toEqual(recoveries.map(() => 'ok'));

        report('FLOW-ARCH05-health-alert-pages (one failed probe) observations', [
          `run=${stack.runId}`,
          `pages_classes_from_first_down=${JSON.stringify(hiccupRows.map(classOf))}`,
          `sink_messages=${observed.length}`,
        ]);

        // ---- the stopped page: two consecutive failed probes, one message ----
        const outageStart = Date.now();
        await stack.setTargetMode('down');
        const failing = await eventually(
          'a pages probe of class down',
          () => stack.probeRows(),
          (rows) =>
            pagesRows(rows).some((row) => classOf(row) === 'down' && atOf(row) >= outageStart),
          PROBE_TIMEOUT_MS,
          summarizeRows
        );
        const firstDownRow = pagesRows(failing).find(
          (row) => classOf(row) === 'down' && atOf(row) >= outageStart
        );
        const firstDownAt = atOf(firstDownRow);
        // Gate step 37's line, from the status the monitor's own probe recorded
        // in the row it wrote for this target — never a literal typed here.
        console.log(`target page stopped (${String(Number(firstDownRow?.http_status))})`);

        // The sink is read every few seconds until the message lands, and the
        // bound is measured from the FIRST failed probe — not from this read.
        const withMessage = await eventually(
          `a ${PAGES} message in the sink`,
          () => stack.messages(),
          (messages) => messages.some((message) => message.title === PAGES),
          RECEIPT_BOUND_MS,
          summarizeMessages
        );
        const pagesMessages = withMessage.filter((message) => message.title === PAGES);
        const alert = pagesMessages[0];
        const arrival = alert === undefined ? Number.NaN : Date.parse(alert.arrivedAt);
        const host = new URL(stack.target.url).host;

        // TC-4's rows, read now and judged below.
        const afterAlert = await stack.probeRows();
        const beforeAlert = pagesRows(afterAlert).filter(
          (row) => atOf(row) >= outageStart && atOf(row) <= arrival
        );
        const lastTwoBeforeAlert = beforeAlert.slice(-2);

        // One cron tick more: a page that stays down must not be re-announced.
        const settled = await watchSink(stack, QUIET_WINDOW_MS);

        // The same declared artifact again, now that every observation of this half
        // exists: the message's title and arrival time, the probe rows behind it and
        // the timing of the receipt bound — all written before they are asserted.
        writeFlowArtifact('FLOW-ARCH05-health-alert-pages', {
          first_observed_at: iso(hiccupStart),
          one_failed_probe: oneFailedProbe,
          stopped_page: {
            started_at: iso(outageStart),
            first_down_probe_at: iso(firstDownAt),
            probe_rows_before_alert: lastTwoBeforeAlert.map(probeRowEvidence),
            alert: {
              title: alert?.title ?? null,
              outcome: alert?.outcome ?? null,
              arrived_at: alert?.arrivedAt ?? null,
              received_within_ms: arrival - firstDownAt,
              body_names_host: alert?.body.includes(host) ?? false,
              body_names_503: alert?.body.includes('503') ?? false,
            },
            wrong_content_messages: withMessage.filter((message) => message.title === WRONG).length,
            after_quiet_window: settled.map((message) => `${message.title}/${message.outcome}`),
          },
        });

        expect(pagesMessages, `exactly one ${PAGES} message`).toHaveLength(1);
        expect(alert?.title, 'the operator reads holocron: PAGES').toBe('holocron: PAGES');

        // TC-2 — the five-minute receipt bound, measured from the first failure.
        expect(arrival - firstDownAt).toBeGreaterThanOrEqual(-CLOCK_SLACK_MS);
        expect(arrival - firstDownAt).toBeLessThanOrEqual(RECEIPT_BOUND_MS);

        // TC-3 — the body says which host broke and what it answered.
        expect(alert?.body, 'the body names the probed host').toContain(host);
        expect(alert?.body, 'the body names the status it saw').toContain('503');

        // TC-4 — two consecutive `down` rows precede the message, and the second
        // one is the probe that opened the incident.
        expect(lastTwoBeforeAlert.map(classOf)).toEqual(['down', 'down']);
        expect(arrival).toBeGreaterThanOrEqual(atOf(lastTwoBeforeAlert[1]));

        // A wrong-content message must never arrive for a stopped page.
        expect(withMessage.filter((message) => message.title === WRONG)).toHaveLength(0);

        expect(
          settled.filter((message) => message.title === PAGES),
          'no second message while the target stays down'
        ).toHaveLength(1);

        report('FLOW-ARCH05-health-alert-pages (stopped page) observations', [
          `run=${stack.runId}`,
          `first_down_probe_at=${iso(firstDownAt)}`,
          `alert_title=${alert?.title} alert_outcome=${alert?.outcome}`,
          `alert_received_within_ms=${arrival - firstDownAt}`,
          `alert_body_names_host=true alert_body_names_503=${String(
            alert?.body.includes('503') ?? false
          )}`,
          `pages_classes_before_alert=${JSON.stringify(lastTwoBeforeAlert.map(classOf))}`,
          `wrong_content_messages=${withMessage.filter((m) => m.title === WRONG).length}`,
          `after_quiet_window=${JSON.stringify(settled.map((m) => `${m.title}/${m.outcome}`))}`,
        ]);
      },
      () => stack.teardown()
    );
  }, 2_400_000);

  it('FLOW-ARCH05-wrong-content-alert — a 200 without the marker raises exactly one WRONG CONTENT message inside five minutes and never the pages message', async () => {
    const stack = await openMonitorStack();
    await runCase(
      async () => {
        // ---- the page that keeps serving: four probes, no message ------------
        // First, because this half asserts an empty ledger.
        const served = await eventually(
          'four consecutive ok probes of the pages',
          () => stack.probeRows(),
          (rows) => pagesRows(rows).filter((row) => classOf(row) === 'ok').length >= 4,
          FIRST_PROBE_TIMEOUT_MS + FOUR_OK_TIMEOUT_MS,
          summarizeRows,
          PROPAGATION_POLL_MS
        );
        const servedPages = pagesRows(served);
        const lastFour = servedPages.slice(-4);
        const servingLedger = await stack.messages();

        // This flow declares `.tmp/<sprint-id>/e2e-evidence/FLOW-ARCH05-wrong-
        // content-alert.json`; the case writes it itself, from the observations it
        // made, before asserting them.
        const servingPage = {
          pages_classes: servedPages.map(classOf),
          sink_messages: servingLedger.length,
        };
        writeFlowArtifact('FLOW-ARCH05-wrong-content-alert', { serving_page: servingPage });

        expect(lastFour.map(classOf)).toEqual(['ok', 'ok', 'ok', 'ok']);
        expect(
          servedPages.filter((row) => classOf(row) === 'wrong_content'),
          'a serving page is never classed wrong_content'
        ).toHaveLength(0);
        expect(servingLedger, 'a serving page raises no message').toHaveLength(0);

        report('FLOW-ARCH05-wrong-content-alert (serving page) observations', [
          `run=${stack.runId}`,
          `pages_classes=${JSON.stringify(servedPages.map(classOf))}`,
          'sink_messages=0',
        ]);

        // ---- a page that is up but is not the page ---------------------------
        const wrongStart = Date.now();
        await stack.setTargetMode('wrong');
        const failing = await eventually(
          'a pages probe of class wrong_content',
          () => stack.probeRows(),
          (rows) =>
            pagesRows(rows).some(
              (row) => classOf(row) === 'wrong_content' && atOf(row) >= wrongStart
            ),
          PROBE_TIMEOUT_MS,
          summarizeRows
        );
        const firstWrongAt = atOf(
          pagesRows(failing).find(
            (row) => classOf(row) === 'wrong_content' && atOf(row) >= wrongStart
          )
        );

        const withMessage = await eventually(
          `a ${WRONG} message in the sink`,
          () => stack.messages(),
          (messages) => messages.some((message) => message.title === WRONG),
          RECEIPT_BOUND_MS,
          summarizeMessages
        );
        const wrongMessages = withMessage.filter((message) => message.title === WRONG);
        const alert = wrongMessages[0];
        const arrival = alert === undefined ? Number.NaN : Date.parse(alert.arrivedAt);

        // TC-7's rows, read now and judged below.
        const rows = await stack.probeRows();
        const beforeAlert = pagesRows(rows).filter(
          (row) => atOf(row) >= wrongStart && atOf(row) <= arrival
        );
        const lastTwoBeforeAlert = beforeAlert.slice(-2);

        // The same declared artifact again, complete: the message's title and
        // arrival time and the two rows that preceded it, written before asserted.
        writeFlowArtifact('FLOW-ARCH05-wrong-content-alert', {
          serving_page: servingPage,
          wrong_content_page: {
            started_at: iso(wrongStart),
            first_wrong_content_probe_at: iso(firstWrongAt),
            probe_rows_before_alert: lastTwoBeforeAlert.map(probeRowEvidence),
            alert: {
              title: alert?.title ?? null,
              outcome: alert?.outcome ?? null,
              arrived_at: alert?.arrivedAt ?? null,
              received_within_ms: arrival - firstWrongAt,
            },
            pages_messages: withMessage.filter((message) => message.title === PAGES).length,
          },
        });

        expect(wrongMessages, `exactly one ${WRONG} message`).toHaveLength(1);
        expect(alert?.title, 'the operator reads holocron: WRONG CONTENT').toBe(
          'holocron: WRONG CONTENT'
        );

        // TC-6 — the five-minute receipt bound, measured from the first failure.
        expect(arrival - firstWrongAt).toBeGreaterThanOrEqual(-CLOCK_SLACK_MS);
        expect(arrival - firstWrongAt).toBeLessThanOrEqual(RECEIPT_BOUND_MS);

        // TC-7 — two consecutive `wrong_content` rows, each with HTTP 200: the
        // status alone was healthy, and the class says it was not the page.
        expect(lastTwoBeforeAlert.map(classOf)).toEqual(['wrong_content', 'wrong_content']);
        expect(lastTwoBeforeAlert.map((row) => Number(row.http_status))).toEqual([200, 200]);

        // TC-8 — a wrong-content page must never be announced as a dead page.
        expect(
          withMessage.filter((message) => message.title === PAGES),
          `no ${PAGES} message for a page that answers 200`
        ).toHaveLength(0);

        report('FLOW-ARCH05-wrong-content-alert observations', [
          `run=${stack.runId}`,
          `first_wrong_content_probe_at=${iso(firstWrongAt)}`,
          `alert_title=${alert?.title} alert_outcome=${alert?.outcome}`,
          `alert_received_within_ms=${arrival - firstWrongAt}`,
          `pages_classes_before_alert=${JSON.stringify(lastTwoBeforeAlert.map(classOf))}`,
          `pages_statuses_before_alert=${JSON.stringify(
            lastTwoBeforeAlert.map((row) => Number(row.http_status))
          )}`,
          `pages_messages=${withMessage.filter((m) => m.title === PAGES).length}`,
        ]);
      },
      () => stack.teardown()
    );
  }, 2_400_000);

  it('MON-RECOVERED-ONCE — the first ok probe after an incident sends exactly one RECOVERED message and closes the incident', async () => {
    const stack = await openMonitorStack();
    await runCase(
      async () => {
        await waitForPagesOk(stack);

        await stack.setTargetMode('down');
        const announced = await eventually(
          `a ${PAGES} message in the sink`,
          () => stack.messages(),
          (messages) => messages.some((message) => message.title === PAGES),
          RECEIPT_BOUND_MS,
          summarizeMessages
        );
        const pagesAlert = announced.find((message) => message.title === PAGES);
        expect(pagesAlert, 'the incident was announced before recovery').toBeDefined();

        // The page serves again; the FIRST ok probe must close the incident and
        // say so, and only that one.
        await stack.setTargetMode('ok');
        const recovered = await eventually(
          `a ${RECOVERED} message in the sink`,
          () => stack.messages(),
          (messages) => messages.some((message) => message.title === RECOVERED),
          RECOVERY_TIMEOUT_MS,
          summarizeMessages
        );
        const recoveredMessages = recovered.filter((message) => message.title === RECOVERED);
        expect(recoveredMessages, `exactly one ${RECOVERED} message`).toHaveLength(1);
        expect(recoveredMessages[0]?.title, 'the operator reads holocron: RECOVERED').toBe(
          'holocron: RECOVERED'
        );

        // The incident row exists from the announcement; its `opened_at` is the
        // first failure the three-probe observation below is measured against.
        const announcedIncidents = await readIncidents(stack.monitor.database);
        const pageIncidents = announcedIncidents.filter((row) => String(row.target) === 'pages');
        expect(pageIncidents, 'one incident for the pages').toHaveLength(1);
        const incident = pageIncidents[0] as IncidentRow;
        const openedAt = Number(incident.opened_at);

        // The contract's action for this half is "read the sink for 200 seconds".
        // That window is made observable rather than merely elapsed: observe until
        // three ok probes follow the incident while the ledger still holds exactly
        // one RECOVERED message, which is both halves of the THEN at once.
        const settled = await eventually(
          'three ok probes after the incident, with the ledger still holding one RECOVERED',
          async () => ({ rows: await stack.probeRows(), messages: await stack.messages() }),
          (seen) =>
            pagesRows(seen.rows).filter((row) => classOf(row) === 'ok' && atOf(row) > openedAt)
              .length >= 3 &&
            seen.messages.filter((message) => message.title === RECOVERED).length === 1,
          SETTLE_TIMEOUT_MS,
          (seen) => `${summarizeRows(seen.rows)} | ${summarizeMessages(seen.messages)}`
        );

        // TC-9 — one recovery message, and a second one never follows it.
        expect(
          settled.messages.filter((message) => message.title === RECOVERED),
          'the recovery is announced once, not on every ok probe'
        ).toHaveLength(1);

        // TC-10 — the incident row is closed.
        const closedIncidents = await readIncidents(stack.monitor.database);
        const closedIncident = closedIncidents.filter((row) => String(row.target) === 'pages')[0] as
          | IncidentRow
          | undefined;
        expect(closedIncident, 'the pages incident is still on the record').toBeDefined();
        expect(closedIncident?.closed_at, 'the incident carries a close time').not.toBeNull();
        expect(Number.isFinite(Number(closedIncident?.closed_at))).toBe(true);

        // TC-11 — three or more ok probes follow the incident.
        const okAfterIncident = pagesRows(settled.rows).filter(
          (row) => classOf(row) === 'ok' && atOf(row) > openedAt
        );
        expect(
          okAfterIncident.length,
          'the page kept being probed after it recovered'
        ).toBeGreaterThanOrEqual(3);

        report('MON-RECOVERED-ONCE observations', [
          `run=${stack.runId}`,
          `sink=${JSON.stringify(settled.messages.map((m) => `${m.title}/${m.outcome}`))}`,
          `recovered_messages=${settled.messages.filter((m) => m.title === RECOVERED).length}`,
          `incident_target=${String(closedIncident?.target)} class=${String(closedIncident?.class)}`,
          `incident_opened_at=${iso(openedAt)}`,
          `incident_notified_at=${iso(Number(closedIncident?.notified_at))}`,
          `incident_closed_at=${iso(Number(closedIncident?.closed_at))}`,
          `ok_probes_after_incident=${okAfterIncident.length}`,
        ]);
      },
      () => stack.teardown()
    );
  }, 2_400_000);

  it('MON-WEBHOOK-RETRY — a refused alert POST is retried on the next minute and delivered exactly once', async () => {
    const stack = await openMonitorStack();
    await runCase(
      async () => {
        await waitForPagesOk(stack);

        // The channel is briefly down: the very next alert POST is refused with
        // HTTP 500 and still recorded by the sink, exactly as a real receiver
        // would answer and log.
        const armed = await fetch(new URL('/__refuse-next', stack.sink.url), { method: 'POST' });
        expect(armed.status, 'the sink armed its refusal').toBe(200);

        await stack.setTargetMode('down');
        await eventually(
          'two consecutive pages probes of class down',
          () => stack.probeRows(),
          (rows) => pagesRows(rows).filter((row) => classOf(row) === 'down').length >= 2,
          PROBE_TIMEOUT_MS * 2,
          summarizeRows
        );

        // The retry happens on the NEXT minute's invocation, so this waits for the
        // accepted POST rather than for a same-run second attempt.
        const ledger = await eventually(
          `an accepted ${PAGES} message after the refused POST`,
          () => stack.messages(),
          (messages) =>
            messages.some((message) => message.title === PAGES && message.outcome === 'accepted'),
          RECEIPT_BOUND_MS + 60_000,
          summarizeMessages
        );

        // TC-12 — one refused POST, then one accepted POST, both this incident's.
        expect(ledger).toHaveLength(2);
        expect(ledger[0]?.outcome).toBe('refused');
        expect(ledger[0]?.title).toBe(PAGES);
        expect(ledger[1]?.outcome).toBe('accepted');
        expect(ledger[1]?.title).toBe(PAGES);
        expect(
          ledger.map((message) => message.title),
          'both POSTs carry holocron: PAGES'
        ).toEqual(['holocron: PAGES', 'holocron: PAGES']);

        // TC-13 — exactly one message was delivered, so the retry neither lost nor
        // duplicated the alert.
        expect(ledger.filter((message) => message.outcome === 'accepted')).toHaveLength(1);

        // TC-14 — the incident is marked notified only after the accepted POST.
        const incidents = await readIncidents(stack.monitor.database);
        const pageIncidents = incidents.filter((row) => String(row.target) === 'pages');
        expect(pageIncidents, 'one incident for the pages').toHaveLength(1);
        const incident = pageIncidents[0] as IncidentRow;
        const notifiedAt = Number(incident.notified_at);
        expect(Number.isFinite(notifiedAt), 'the incident carries a notify time').toBe(true);
        expect(notifiedAt).toBeGreaterThan(Date.parse(String(ledger[0]?.arrivedAt)));
        expect(notifiedAt).toBeGreaterThanOrEqual(
          Date.parse(String(ledger[1]?.arrivedAt)) - CLOCK_SLACK_MS
        );

        report('MON-WEBHOOK-RETRY observations', [
          `run=${stack.runId}`,
          `ledger=${JSON.stringify(ledger.map((m) => `${m.title}/${m.outcome}`))}`,
          `refused=${ledger.filter((m) => m.outcome === 'refused').length}`,
          `accepted=${ledger.filter((m) => m.outcome === 'accepted').length}`,
          `incident_notified_at=${iso(notifiedAt)}`,
          'notified_after_accepted=true',
        ]);
      },
      () => stack.teardown()
    );
  }, 2_400_000);

  it('MON-NO-FULCRUM-HOST — the real bundle and the real config name the canary and the door, and no Fulcrum host', async () => {
    const outdir = mkdtempSync(path.join(os.tmpdir(), 'holocron-monitor-bundle-'));
    await runCase(
      async () => {
        const built = askWrangler(['deploy', '--dry-run', '--outdir', outdir]);
        expect(
          built.exit,
          `wrangler deploy --dry-run exited ${String(built.exit)}\n${built.stderr}`
        ).toBe(0);

        const emitted = readdirSync(outdir);
        expect(emitted.length, 'wrangler emitted a bundle').toBeGreaterThan(0);
        const bundle = emitted
          .map((file) => readFileSync(path.join(outdir, file), 'utf8'))
          .join('\n');

        // TC-15 — the probe addresses the monitor reads are in the shipped bundle.
        expect(bundle).toContain('CANARY_URL');
        expect(bundle).toContain('DOOR_PROBE_URL');

        // TC-16 — neither the bundle nor the config names the research product.
        const configText = readFileSync(MONITOR_CONFIG_PATH, 'utf8');
        expect(bundle.match(FULCRUM_HOST) ?? [], 'the bundle names no Fulcrum host').toEqual([]);
        expect(configText.match(FULCRUM_HOST) ?? [], 'the config names no Fulcrum host').toEqual(
          []
        );

        // TC-17 — no service binding: the monitor probes from outside, so a
        // binding would make the probe come from inside and prove nothing.
        const config = unstable_readConfig({ config: MONITOR_CONFIG_PATH }) as {
          readonly services?: readonly unknown[];
        };
        expect(config.services ?? [], 'the monitor binds no service').toEqual([]);

        report('MON-NO-FULCRUM-HOST observations', [
          `emitted=${JSON.stringify(emitted)}`,
          `bundle.bytes=${bundle.length}`,
          `bundle.has_CANARY_URL=${String(bundle.includes('CANARY_URL'))}`,
          `bundle.has_DOOR_PROBE_URL=${String(bundle.includes('DOOR_PROBE_URL'))}`,
          `bundle.fulcrum_matches=${(bundle.match(FULCRUM_HOST) ?? []).length}`,
          `config.fulcrum_matches=${(configText.match(FULCRUM_HOST) ?? []).length}`,
          `config.services=${JSON.stringify(config.services ?? [])}`,
        ]);
      },
      async () => {
        // The bundle is a temporary directory, not a deployed resource: the same
        // contract still applies, because a failed removal must not replace the
        // assertion that says which host name the bundle carried.
        rmSync(outdir, { recursive: true, force: true });
      }
    );
  });

  it('MON-TITLES-NAMED-PER-CLASS — each failure class has its own title', async () => {
    // No stack and no cleanup: this case reads an exported table out of the
    // source tree and allocates nothing, so there is no teardown that could run
    // over its assertion. Every case that does own a resource runs through
    // `runCase` below.
    const alert = (await import('../../src/alert')) as {
      readonly TITLES: Readonly<Record<string, string>>;
      readonly titleFor: (alertClass: string) => string;
    };

    // TC-18 — the four classes map to the four messages the operator reads.
    expect(alert.titleFor('down')).toBe(PAGES);
    expect(alert.titleFor('wrong_content')).toBe(WRONG);
    expect(alert.titleFor('door')).toBe(DOOR);
    expect(alert.titleFor('recovered')).toBe(RECOVERED);

    // TC-19 — pairwise different: one class can never read as another.
    const titles = ['down', 'wrong_content', 'door', 'recovered'].map((alertClass) =>
      alert.titleFor(alertClass)
    );
    expect(new Set(titles).size).toBe(4);
    expect(titles.every((title) => title !== '')).toBe(true);
    expect(alert.TITLES.down).toBe(PAGES);
    expect(alert.TITLES.wrong_content).toBe(WRONG);
    expect(alert.TITLES.door).toBe(DOOR);
    expect(alert.TITLES.recovered).toBe(RECOVERED);

    // The four titles the operator actually reads, named literally here: the
    // alert surface is only proved by the words that reach the operator.
    expect(titles, 'the four titles the operator reads').toEqual([
      'holocron: PAGES',
      'holocron: WRONG CONTENT',
      'holocron: DOOR',
      'holocron: RECOVERED',
    ]);

    report('MON-TITLES-NAMED-PER-CLASS observations', [
      `titles=${JSON.stringify(titles)}`,
      `distinct=${new Set(titles).size}`,
    ]);
  });

  it('MON-DOOR-ONLY-ALERT — a door that stops answering raises exactly one DOOR message and no page message', async () => {
    // ---- the door answers 500 while the page keeps serving ----------------
    const broken = await openMonitorStack({ door: true });
    await runCase(
      async () => {
        const door = broken.door;
        expect(door, 'door: true builds the run-scoped door').toBeDefined();
        if (door === undefined) throw new Error('door: true builds the run-scoped door');

        await waitForBothOk(broken);
        const beforeBreak = await broken.probeRows();
        expect(
          pagesRows(beforeBreak).filter((row) => classOf(row) === 'ok').length,
          'the page was serving before the door broke'
        ).toBeGreaterThanOrEqual(1);

        // Break the deployed door the way a misconfiguration breaks it: a new
        // version whose public reader origin is blank, so every request is
        // answered by workerd's own HTTP 500. Uploaded and activated on the
        // run-scoped copy only; the preview and production doors are untouched.
        const doorBreakStart = Date.now();
        breakDoor(door.name);

        const failing = await eventually(
          'a door probe of class door',
          () => broken.probeRows(),
          (rows) =>
            doorRows(rows).some((row) => classOf(row) === 'door' && atOf(row) >= doorBreakStart),
          PROBE_TIMEOUT_MS * 3,
          summarizeRows
        );
        const firstDoorFailAt = atOf(
          doorRows(failing).find((row) => classOf(row) === 'door' && atOf(row) >= doorBreakStart)
        );

        const withMessage = await eventually(
          `a ${DOOR} message in the sink`,
          () => broken.messages(),
          (messages) => messages.some((message) => message.title === DOOR),
          RECEIPT_BOUND_MS,
          summarizeMessages
        );
        const doorMessages = withMessage.filter((message) => message.title === DOOR);
        // TC-20 — exactly one DOOR message.
        expect(doorMessages, `exactly one ${DOOR} message`).toHaveLength(1);
        expect(doorMessages[0]?.title, 'the operator reads holocron: DOOR').toBe('holocron: DOOR');
        const alert = doorMessages[0] as SinkMessage;
        const arrival = Date.parse(alert.arrivedAt);

        // TC-21 — inside the bound, and the body names the door's failure.
        expect(arrival - firstDoorFailAt).toBeGreaterThanOrEqual(-CLOCK_SLACK_MS);
        expect(arrival - firstDoorFailAt).toBeLessThanOrEqual(RECEIPT_BOUND_MS);
        expect(alert.body, 'the body names the door failure').toContain('DOOR_HTTP');
        expect(alert.body, 'the body names the status the door answered').toContain('500');
        expect(alert.body, 'the body names the probed host').toContain(new URL(door.url).host);

        // TC-22 — two consecutive `door` rows, and the pages never followed the
        // door down: a page verdict and a door verdict are counted apart.
        const rows = await broken.probeRows();
        const doorBeforeAlert = doorRows(rows).filter(
          (row) => atOf(row) >= doorBreakStart && atOf(row) <= arrival
        );
        expect(doorBeforeAlert.slice(-2).map(classOf)).toEqual(['door', 'door']);
        const pageClasses = pagesRows(rows).map(classOf);
        expect(
          pageClasses.filter((pageClass) => ['down', 'wrong_content', 'door'].includes(pageClass)),
          'a healthy page never inherits the door’s failure'
        ).toEqual([]);
        const firstPageOk = pagesRows(rows).findIndex((row) => classOf(row) === 'ok');
        expect(firstPageOk).toBeGreaterThanOrEqual(0);
        expect(
          pagesRows(rows)
            .slice(firstPageOk)
            .filter((row) => classOf(row) !== 'ok'),
          'the pages stay ok once the probe is configured'
        ).toEqual([]);

        // TC-23 — no page message was raised by a door-only failure.
        expect(withMessage.filter((message) => message.title === PAGES)).toHaveLength(0);
        expect(withMessage.filter((message) => message.title === WRONG)).toHaveLength(0);
        expect(
          withMessage.filter(
            (message) =>
              message.title === 'holocron: PAGES' || message.title === 'holocron: WRONG CONTENT'
          ),
          'a door-only failure raises no page message'
        ).toHaveLength(0);

        report('MON-DOOR-ONLY-ALERT (broken door) observations', [
          `run=${broken.runId}`,
          `door=${door.name}`,
          `first_door_failure_probe_at=${iso(firstDoorFailAt)}`,
          `alert_title=${alert.title} alert_outcome=${alert.outcome}`,
          `alert_received_within_ms=${arrival - firstDoorFailAt}`,
          `alert_body_names_DOOR_HTTP=${String(alert.body.includes('DOOR_HTTP'))}`,
          `alert_body_names_500=${String(alert.body.includes('500'))}`,
          `door_classes_before_alert=${JSON.stringify(doorBeforeAlert.slice(-2).map(classOf))}`,
          `pages_classes=${JSON.stringify(pageClasses)}`,
          `page_messages=${withMessage.filter((m) => m.title === PAGES || m.title === WRONG).length}`,
        ]);
      },
      () => broken.teardown()
    );

    // ---- the door refuses the monitor's key -------------------------------
    const revoked = await openMonitorStack({ door: true });
    await runCase(
      async () => {
        const door = revoked.door;
        if (door === undefined) throw new Error('door: true builds the run-scoped door');

        await waitForBothOk(revoked);

        // The real operator CLI revokes the run-scoped read-only client: the door
        // answers 401 KEY_UNKNOWN on the next call, and that is a door alert.
        const revocation = askHolo(['clients', 'revoke', door.client.name, '--env', 'preview']);
        expect(
          revocation.exit,
          `holo clients revoke exited ${String(revocation.exit)}\n${revocation.stderr}`
        ).toBe(0);

        const withMessage = await eventually(
          `a ${DOOR} message in the sink`,
          () => revoked.messages(),
          (messages) => messages.some((message) => message.title === DOOR),
          RECEIPT_BOUND_MS,
          summarizeMessages
        );
        const doorMessages = withMessage.filter((message) => message.title === DOOR);
        expect(doorMessages, `exactly one ${DOOR} message`).toHaveLength(1);
        expect(doorMessages[0]?.title, 'the operator reads holocron: DOOR').toBe('holocron: DOOR');
        const alert = doorMessages[0] as SinkMessage;
        expect(alert.body, 'the body names the refused key').toContain('DOOR_KEY_REFUSED');
        expect(withMessage.filter((message) => message.title === PAGES)).toHaveLength(0);

        const rows = await revoked.probeRows();
        expect(rows.filter((row) => classOf(row) === 'ok').length).toBeGreaterThan(0);
        expect(
          pagesRows(rows).filter((row) => ['down', 'wrong_content', 'door'].includes(classOf(row))),
          'the pages stay ok while the door refuses the key'
        ).toEqual([]);

        report('MON-DOOR-ONLY-ALERT (refused key) observations', [
          `run=${revoked.runId}`,
          `door=${door.name}`,
          `client=${door.client.name} revoked=true`,
          `alert_title=${alert.title} alert_outcome=${alert.outcome}`,
          `alert_body_names_DOOR_KEY_REFUSED=${String(alert.body.includes('DOOR_KEY_REFUSED'))}`,
          `pages_classes=${JSON.stringify(pagesRows(rows).map(classOf))}`,
          `page_messages=${withMessage.filter((m) => m.title === PAGES || m.title === WRONG).length}`,
        ]);
      },
      () => revoked.teardown()
    );
  }, 3_600_000);
});

// ---------------------------------------------------------------------------
// The stack's own readbacks, typed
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

function pagesRows(rows: readonly ProbeRow[]): ProbeRow[] {
  return rows.filter((row) => targetOf(row) === 'pages');
}

function doorRows(rows: readonly ProbeRow[]): ProbeRow[] {
  return rows.filter((row) => targetOf(row) === 'door');
}

function iso(ms: number): string {
  return Number.isFinite(ms) ? new Date(ms).toISOString() : 'never';
}

/** A row set as one safe line: target, class and time — never a detail or a host. */
function summarizeRows(rows: readonly ProbeRow[]): string {
  return rows.map((row) => `${targetOf(row)}:${classOf(row)}@${atOf(row)}`).join(' ');
}

/**
 * One probe row as an artifact records it: the target, the class the monitor
 * assigned, when it happened and the status the target answered. Never the row's
 * `detail`, which is where a probe keeps what it saw.
 */
function probeRowEvidence(row: ProbeRow): Record<string, unknown> {
  return {
    target: targetOf(row),
    class: classOf(row),
    at: iso(atOf(row)),
    http_status: Number(row.http_status),
  };
}

/** A ledger as one safe line: title and outcome — never a body. */
function summarizeMessages(messages: readonly SinkMessage[]): string {
  if (messages.length === 0) return 'no messages';
  return messages.map((message) => `${message.title}/${message.outcome}`).join(' ');
}

// ---------------------------------------------------------------------------
// Running a case and its teardown
// ---------------------------------------------------------------------------

/**
 * Runs a case's body and its stack's `teardown()` so that a teardown fault can
 * never REPLACE the error the body threw.
 *
 * Why this exists. The shape it replaces — `try { … } finally { await
 * stack.teardown() }` — has a hole that only opens when something is already
 * wrong: teardown talks to wrangler and the Cloudflare API, so it is precisely
 * when a Worker will not delete, a D1 delete is refused or a CLI times out that
 * the body's assertion error is discarded and the runner reports the teardown
 * failure instead. A mutated run then reads "teardown left resources behind"
 * where it should read the assertion line the mutation broke — U-MON-003-6.
 *
 * The contract this keeps:
 * - the body runs first, and its error is kept as the SAME error object, so the
 *   assertion line and stack a run reports are the body's own;
 * - teardown runs in a `finally`, so it still runs on every path;
 * - when both fail, the teardown fault's message is appended to the body's error
 *   and the fault itself is set as that error's `cause`;
 * - when the body passed, a teardown fault is thrown on its own: there is no
 *   body error to attach it to, and a leaked Worker must not be silent.
 */
async function runCase<T>(body: () => Promise<T>, teardown: () => Promise<void>): Promise<T> {
  // Assigned before the single `return` below: reaching that return means the
  // body returned, because the body's failure is rethrown on the other path.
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
    // Teardown runs on EVERY path, and its own failure is CAPTURED here rather
    // than thrown: a throw inside `finally` would overwrite the body's error,
    // which is the defect this helper removes.
    try {
      await teardown();
    } catch (fault) {
      teardownThrew = true;
      teardownFailure = fault;
    }
  }

  if (!bodyThrew) {
    // The body passed, so a teardown fault is the only failure and is thrown as
    // itself rather than swallowed: a leaked Worker must be loud.
    if (teardownThrew) throw teardownFailure;
    return value;
  }
  // The body threw, so its error is what the run reports — the teardown fault is
  // attached to it instead of replacing it.
  if (teardownThrew) attachTeardownFault(bodyFailure, teardownFailure);
  throw bodyFailure;
}

/**
 * Appends a teardown fault to the error the body threw, in place.
 *
 * In place, not wrapped: the object a failing assertion threw is the one the
 * runner formats, and replacing it would lose the body's own stack — the thing
 * the evidence is read from.
 */
function attachTeardownFault(bodyFailure: unknown, teardownFault: unknown): void {
  const appended = `teardown also failed: ${describeFailure(teardownFault)}`;
  if (bodyFailure instanceof Error) {
    bodyFailure.message = `${bodyFailure.message}\n${appended}`;
    bodyFailure.cause = teardownFault;
    return;
  }
  // A body that threw a non-Error carries no message and no fields to extend, so
  // the only way to keep BOTH values is a wrapper: the thrown value is kept on
  // `thrown` and the teardown fault on `cause`.
  const combined = new Error(`${describeFailure(bodyFailure)}\n${appended}`);
  combined.cause = teardownFault;
  Object.defineProperty(combined, 'thrown', { value: bodyFailure });
  throw combined;
}

/** One failure as one line: an Error's own message, or the thrown value. */
function describeFailure(failure: unknown): string {
  return failure instanceof Error ? failure.message : String(failure);
}

/** Runs a thunk and returns what it threw; fails loudly if it threw nothing. */
async function captureFailure(run: () => Promise<unknown>): Promise<unknown> {
  try {
    await run();
  } catch (error) {
    return error;
  }
  throw new Error('a failure was expected here and nothing was thrown');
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

/** Reads the sink through a fixed window, at a fixed cadence, and returns the
 * last read — the shape both "no message while serving" steps need. */
async function watchSink(
  stack: MonitorStack,
  durationMs: number,
  intervalMs: number = POLL_MS
): Promise<readonly SinkMessage[]> {
  const deadline = Date.now() + durationMs;
  let seen: readonly SinkMessage[] = await stack.messages();
  while (Date.now() < deadline) {
    await sleep(Math.min(intervalMs, Math.max(0, deadline - Date.now())));
    seen = await stack.messages();
  }
  return seen;
}

/**
 * Waits for the deployed monitor's OWN cron to record a serving page.
 *
 * The wait is the documented Cron Trigger propagation window: nothing in this
 * file may shorten it, because a Worker deployed a minute ago has not started
 * firing yet and a shorter wait would report the platform's propagation as a
 * monitor failure.
 */
async function waitForPagesOk(stack: MonitorStack): Promise<readonly ProbeRow[]> {
  return eventually(
    'the monitor’s own cron to record an ok probe of the pages',
    () => stack.probeRows(),
    (rows) => pagesRows(rows).some((row) => classOf(row) === 'ok'),
    FIRST_PROBE_TIMEOUT_MS,
    summarizeRows,
    PROPAGATION_POLL_MS
  );
}

/** The same wait for the door, which only a `door: true` stack has. */
async function waitForBothOk(stack: MonitorStack): Promise<readonly ProbeRow[]> {
  return eventually(
    'the monitor’s own cron to record an ok probe of both targets',
    () => stack.probeRows(),
    (rows) =>
      pagesRows(rows).some((row) => classOf(row) === 'ok') &&
      doorRows(rows).some((row) => classOf(row) === 'ok'),
    FIRST_PROBE_TIMEOUT_MS,
    summarizeRows,
    PROPAGATION_POLL_MS
  );
}

// ---------------------------------------------------------------------------
// The monitor's own database, and the door it probes
// ---------------------------------------------------------------------------

/**
 * Reads `incidents` from the run-scoped database with the pinned CLI — the same
 * pinned `wrangler` the harness deploys with, and no test-owned write path: this
 * is a SELECT and nothing else.
 */
async function readIncidents(database: string): Promise<IncidentRow[]> {
  const read = askWrangler([
    'd1',
    'execute',
    database,
    '--remote',
    '--json',
    '--command',
    'SELECT id, target, class, opened_at, notified_at, closed_at FROM incidents ORDER BY id ASC',
  ]);
  expect(
    read.exit,
    `reading incidents from ${database} exited ${String(read.exit)}\n${read.stderr}`
  ).toBe(0);
  const payload = parseJsonArray<{ results?: IncidentRow[] }>(read.stdout);
  return payload[0]?.results ?? [];
}

/**
 * Uploads and activates a version of the run-scoped door whose public reader
 * origin is blank. The archive door reads both required vars before its key check
 * and throws when the origin is empty, which workerd answers as HTTP 500 — the
 * exact shape a misconfigured door deploy has, and the status the DOOR message
 * must carry.
 */
function breakDoor(doorName: string): void {
  const uploaded = askWrangler(
    [
      'versions',
      'upload',
      '--env',
      'preview',
      '--name',
      doorName,
      '--var',
      'PUBLIC_DOCS_ORIGIN: ',
      '--tag',
      'mon-003-broken-door',
    ],
    { cwd: ARCHIVE_DIR }
  );
  expect(
    uploaded.exit,
    `uploading a broken door version exited ${String(uploaded.exit)}\n${uploaded.stderr}`
  ).toBe(0);

  const versionId = /Worker Version ID:\s*([0-9a-fA-F-]{36})/.exec(uploaded.stdout)?.[1];
  expect(versionId, `wrangler printed a Worker Version ID:\n${uploaded.stdout}`).toBeDefined();
  if (versionId === undefined) throw new Error('wrangler printed no Worker Version ID');

  const activated = askWrangler(
    ['versions', 'deploy', `${versionId}@100`, '--name', doorName, '--yes'],
    {
      cwd: ARCHIVE_DIR,
    }
  );
  expect(
    activated.exit,
    `activating door version ${versionId} exited ${String(activated.exit)}\n${activated.stderr}`
  ).toBe(0);
}

/** `wrangler … --json` prints one document, sometimes behind a banner line. */
function parseJsonArray<T>(stdout: string): T[] {
  const start = stdout.indexOf('[');
  if (start < 0) throw new Error(`no JSON array in wrangler output:\n${stdout}`);
  return JSON.parse(stdout.slice(start)) as T[];
}

/** One case's observations, as the run's evidence. */
function report(title: string, lines: readonly string[]): void {
  console.info([`\n${title}:`, ...lines.map((line) => `  ${line}`)].join('\n'));
}

/**
 * Writes a locked flow's DECLARED artifact: `.tmp/<sprint-id>/e2e-evidence/
 * <flow-id>.json`, the exact path `human-flows.json` names for that flow, resolved
 * against this checkout's root.
 *
 * The file is created by the flow's own playback, from the observations that
 * playback just made, and it is written BEFORE those observations are asserted —
 * so the artifact is a record of what happened, never a fixture that makes the
 * assertions true. It carries titles, classes, statuses and timings only: no
 * message body, no probed host, no webhook address and no key (AGENTS.md,
 * §Secrets).
 */
function writeFlowArtifact(flowId: string, observations: Record<string, unknown>): string {
  mkdirSync(FLOW_EVIDENCE_DIR, { recursive: true });
  const artifact = path.join(FLOW_EVIDENCE_DIR, `${flowId}.json`);
  writeFileSync(
    artifact,
    `${JSON.stringify(
      {
        flow: flowId,
        sprint: SPRINT_ID,
        recorded_at: iso(Date.now()),
        ...observations,
      },
      null,
      2
    )}\n`,
    'utf8'
  );
  return artifact;
}
