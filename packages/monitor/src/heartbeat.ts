/**
 * MON-004 — the monitor's own sign of life.
 *
 * A dead monitor and a healthy one are both quiet, so the watch has to say
 * something on a schedule of its own. This module is that sentence: one message
 * titled `holocron-monitor alive`, carrying the counts the watch actually
 * recorded, and one `heartbeats` row that records the interval the message is
 * expected to keep.
 *
 * Three decisions carry the module:
 *
 * 1. **The counts are read, never remembered.** `probes 24h` and `failed` are two
 *    aggregates over `probe_results` in the 24 hours before this run. A Worker is
 *    rebuilt between invocations, so a counter in a module variable would start
 *    at zero every time and the message would be a constant dressed as a
 *    measurement.
 * 2. **The row is the record that the heartbeat ran, and it is written before the
 *    message is sent.** A refused POST is a channel problem, not a dead watch: the
 *    row still says the cron fired, and the operator's own missing message is the
 *    alert. `expected_every_s` is stored beside it so `status` can compare the last
 *    row with the interval it was supposed to keep instead of guessing from a
 *    clock.
 * 3. **The table is pruned by the run that writes it.** Fourteen days of rows is
 *    more than any silence check needs, and a table that grows forever is a
 *    database that eventually stops the watch it is recording.
 *
 * The transport is MON-003's `sendAlert`, unchanged: one POST with a `Title`
 * header and a text body. Nothing here knows the receiver's address, and nothing
 * here logs it.
 */
import { type AlertMessage, type DeliveryOutcome, sendAlert } from './alert';
import type { MonitorDatabase } from './incident';

/** The title the operator reads, and the one the sprint's gates grep for. */
export const HEARTBEAT_TITLE = 'holocron-monitor alive';

/** The production interval, when the deploy names none. MON-001's `vars` says 1440. */
export const DEFAULT_HEARTBEAT_EVERY_MINUTES = 1440;

/** How long a heartbeat row is kept. Fourteen days, in milliseconds. */
export const HEARTBEAT_RETENTION_MS = 14 * 24 * 60 * 60 * 1000;

/** The window the counts are taken over: the last day. */
const COUNT_WINDOW_MS = 24 * 60 * 60 * 1000;

/** The classes that mean "a probe failed". `unconfigured` is a setup gap, not a failure. */
const FAILURE_CLASSES = ['down', 'wrong_content', 'door'] as const;

/** Everything one heartbeat run needs, decided by the entry point. */
export interface HeartbeatContext {
  /** The monitor's own database. */
  readonly db: MonitorDatabase;
  /** The operator's channel, or null when the deploy installed none. */
  readonly webhookUrl: string | null;
  /** `HEARTBEAT_EVERY_MINUTES`, already parsed. */
  readonly everyMinutes: number;
  /** This run's reading of the clock, in epoch milliseconds. */
  readonly now: number;
}

/** What the run did, so the entry point can say so in one log line. */
export interface HeartbeatOutcome {
  /** Probes recorded in the 24 hours before this run. */
  readonly probes24h: number;
  /** How many of those were failures. */
  readonly failed24h: number;
  /** `everyMinutes` × 60, the value the row carries. */
  readonly expectedEveryS: number;
  /** How the message's delivery came out. */
  readonly delivery: DeliveryOutcome;
  /** How many old rows the prune removed, when the database reports it. */
  readonly pruned: number | null;
}

/** One aggregate row, as D1 hands it back. */
interface CountRow {
  readonly probes?: number | null;
  readonly failed?: number | null;
}

/**
 * The body of the sign of life: the two counts the operator can act on, and the
 * interval the message is expected to keep.
 *
 * `probes 24h: <N>` and `failed: <N>` are the contract's two lines; the third
 * explains the sentence the message is standing in for, so a message that arrives
 * at 3am does not need the source to be read.
 */
export function heartbeatMessage(facts: {
  readonly probes24h: number;
  readonly failed24h: number;
  readonly expectedEveryS: number;
}): AlertMessage {
  return {
    title: HEARTBEAT_TITLE,
    body: [
      `probes 24h: ${facts.probes24h}`,
      `failed: ${facts.failed24h}`,
      `expected every: ${facts.expectedEveryS} s`,
      '',
      'The monitor probes from outside on its own schedule and sends this sign of life on its own schedule. Silence here is the alert.',
    ].join('\n'),
  };
}

/**
 * One heartbeat run: count, record, prune, send.
 *
 * The order is the contract: the row is written before the message, so a refused
 * POST cannot erase the evidence that the cron fired, and the prune runs after the
 * insert so the row this run just wrote is never the one it deletes.
 */
export async function runHeartbeat(context: HeartbeatContext): Promise<HeartbeatOutcome> {
  const expectedEveryS = expectedEverySeconds(context.everyMinutes);
  const counts = await countProbes(context.db, context.now);

  await context.db
    .prepare(
      'INSERT INTO heartbeats (at, expected_every_s, probes_24h, failed_24h) VALUES (?, ?, ?, ?)'
    )
    .bind(context.now, expectedEveryS, counts.probes, counts.failed)
    .run();

  const pruned = await pruneHeartbeats(context.db, context.now);

  const delivery = await sendAlert(
    context.webhookUrl,
    heartbeatMessage({
      probes24h: counts.probes,
      failed24h: counts.failed,
      expectedEveryS,
    })
  );

  return {
    probes24h: counts.probes,
    failed24h: counts.failed,
    expectedEveryS,
    delivery,
    pruned,
  };
}

/**
 * `HEARTBEAT_EVERY_MINUTES` as seconds, with the production default when the
 * deploy names nothing usable. A zero or negative interval would make every
 * heartbeat instantly overdue, so it is refused rather than stored.
 */
export function expectedEverySeconds(everyMinutes: number): number {
  const minutes =
    Number.isFinite(everyMinutes) && everyMinutes > 0
      ? everyMinutes
      : DEFAULT_HEARTBEAT_EVERY_MINUTES;
  return Math.round(minutes * 60);
}

/** The two counts, over the 24 hours before `now`. */
async function countProbes(
  db: MonitorDatabase,
  now: number
): Promise<{ readonly probes: number; readonly failed: number }> {
  const since = now - COUNT_WINDOW_MS;
  const placeholders = FAILURE_CLASSES.map(() => '?').join(', ');
  const row = await db
    .prepare(
      `SELECT COUNT(*) AS probes, SUM(CASE WHEN class IN (${placeholders}) THEN 1 ELSE 0 END) AS failed FROM probe_results WHERE at >= ?`
    )
    .bind(...FAILURE_CLASSES, since)
    .first<CountRow>();

  return {
    probes: countOf(row?.probes),
    // `SUM` over an empty window is NULL, which is zero failures, not unknown.
    failed: countOf(row?.failed),
  };
}

/** Deletes heartbeat rows older than the retention window. */
async function pruneHeartbeats(db: MonitorDatabase, now: number): Promise<number | null> {
  const result = await db
    .prepare('DELETE FROM heartbeats WHERE at < ?')
    .bind(now - HEARTBEAT_RETENTION_MS)
    .run();
  // D1 reports the affected row count in `meta.changes`; the structural type this
  // package declares for `run()` carries only `success`, so it is read narrowly.
  const meta = (result as { readonly meta?: { readonly changes?: number } }).meta;
  return typeof meta?.changes === 'number' ? meta.changes : null;
}

/** A D1 aggregate as a count: NULL and anything unreadable are zero. */
function countOf(value: number | null | undefined): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : 0;
}
