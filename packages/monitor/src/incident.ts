/**
 * MON-003 — the incident rule.
 *
 * The watch has one job after a probe: decide whether the operator has to be
 * told, and tell them once. That decision is a pure reading of what is already
 * in D1, for one reason: a Worker is rebuilt between cron invocations, so a
 * failure count in a module variable would start at zero every minute and no
 * incident would ever open. The last two `probe_results` rows are the count.
 *
 * The whole rule, one minute at a time and one target at a time:
 *
 * - **Open.** Two consecutive non-ok rows on this target and no open incident →
 *   insert one incident named for the SECOND row's class, opened at the FIRST
 *   failure's time, and post one message.
 * - **Hold.** An open incident and the target still failing → nothing, unless
 *   the opening message was never delivered, in which case it is retried.
 * - **Recover.** An open incident and the target answering `ok` → close the
 *   incident at that probe's time and post one `holocron: RECOVERED`.
 * - **Retry the recovery.** A closed incident with no `notified_at` means the
 *   recovery message was refused; the next minute posts it again.
 *
 * `unconfigured` is not a failure and never opens, extends or closes anything: a
 * deploy that has not installed a secret must not look like an outage.
 *
 * `notified_at` is written only after the receiver answered 2xx. That single
 * ordering is what makes a refused POST survivable: the incident stays pending
 * and the next minute's invocation retries the same message instead of the alert
 * being lost with the channel.
 */
import {
  type AlertClass,
  alertClassFor,
  type DeliveryOutcome,
  failureMessage,
  recoveryMessage,
  sendAlert,
} from './alert';
import type { ProbeClass, ProbeResult, TargetId } from './probe';

/** A row as D1 hands it back. */
export type Row = Record<string, unknown>;

/**
 * The D1 surface this module needs, written structurally.
 *
 * Declared here rather than imported from `@cloudflare/workers-types` so the
 * monitor's own code — and every file the repository's root typecheck reads —
 * stays free of a second, conflicting set of Workers globals.
 */
export interface D1Statement {
  bind(...values: readonly (string | number | null)[]): D1Statement;
  first<T = Row>(): Promise<T | null>;
  all<T = Row>(): Promise<{ readonly results?: readonly T[] }>;
  run(): Promise<{ readonly success?: boolean }>;
}

/** The one binding the rule writes through. */
export interface MonitorDatabase {
  prepare(query: string): D1Statement;
}

/** Everything one target's evaluation needs, decided by the caller. */
export interface IncidentContext {
  readonly db: MonitorDatabase;
  readonly target: TargetId;
  /** The probed host, named in the message body. */
  readonly host: string;
  /** The operator's channel, or null when the deploy installed none. */
  readonly webhookUrl: string | null;
  /** This minute's reading of the clock. */
  readonly now: number;
}

/** What the rule did, so the entry point can say so in one log line. */
export interface IncidentOutcome {
  readonly action: 'none' | 'opened' | 'recovered' | 'retry_open' | 'retry_recovered';
  /** The title that was (or would have been) sent. */
  readonly title?: string;
  /** How the delivery came out, when a delivery was attempted. */
  readonly delivery?: DeliveryOutcome;
}

/** The classes that mean "the target is not doing its job". */
const FAILURE_CLASSES: readonly ProbeClass[] = ['down', 'wrong_content', 'door'];

/** Two consecutive failures, per the receipt bound the sprint sets. */
const FAILURE_THRESHOLD = 2;

/** The last two rows are the whole failure count. */
const RECENT_LIMIT = FAILURE_THRESHOLD;

/** One probe row, as the rule reads it back. */
interface RecentProbe {
  readonly id?: number;
  readonly at?: number;
  readonly class?: string;
  readonly http_status?: number | null;
  readonly detail?: string | null;
}

/** One incident row, as the rule reads it back. */
interface IncidentRecord {
  readonly id?: number;
  readonly class?: string;
  readonly opened_at?: number;
  readonly notified_at?: number | null;
  readonly closed_at?: number | null;
}

/**
 * Applies the rule for one target after its probe row has been written.
 *
 * Idempotent in the way that matters: a minute that finds nothing new writes
 * nothing, and the `notified_at IS NULL` guard on every mark means a message that
 * was already delivered cannot be re-sent by a second reading.
 */
export async function applyIncidentRule(
  context: IncidentContext,
  probe: ProbeResult
): Promise<IncidentOutcome> {
  const recent = await recentProbes(context.db, context.target);
  const latest = recent[0];
  if (latest === undefined) return { action: 'none' };

  const open = await openIncident(context.db, context.target);

  if (open !== null) {
    const openedAt = epoch(open.opened_at, context.now);

    if (probe.class === 'ok') {
      // The first ok probe after an incident closes it and says so, once: the
      // close is written before the message, and the message is marked only
      // after a 2xx, so a refused recovery retries on the next minute.
      await closeIncident(context.db, open, context.now);
      return deliver(context, {
        action: 'recovered',
        message: recoveryMessage({
          target: context.target,
          host: context.host,
          firstFailureAt: openedAt,
          recoveredAt: context.now,
        }),
        incidentId: open.id,
      });
    }

    if (!isFailure(probe.class)) {
      // `unconfigured`: the target cannot be judged this minute. Leave the
      // incident exactly as it is — never closed on absent evidence.
      return { action: 'none' };
    }

    if (open.notified_at === null || open.notified_at === undefined) {
      // The opening message was refused last minute (or the deploy could not
      // reach the channel). The same message goes out again, not a new one.
      return deliver(context, {
        action: 'retry_open',
        message: failureMessage({
          target: context.target,
          host: context.host,
          alertClass: alertClassOf(latest, probe),
          status: statusOf(latest, probe),
          firstFailureAt: openedAt,
          detail: detailOf(latest, probe),
        }),
        incidentId: open.id,
      });
    }

    // An incident that was already announced and is still failing: one message
    // per incident transition, so this minute says nothing.
    return { action: 'none' };
  }

  // No open incident. A closed one with no notify time is a recovery message the
  // channel refused; it is owed before any new incident can open.
  const pendingRecovery = await unnotifiedClosedIncident(context.db, context.target);
  if (pendingRecovery !== null) {
    return deliver(context, {
      action: 'retry_recovered',
      message: recoveryMessage({
        target: context.target,
        host: context.host,
        firstFailureAt: epoch(pendingRecovery.opened_at, context.now),
        recoveredAt: epoch(pendingRecovery.closed_at, context.now),
      }),
      incidentId: pendingRecovery.id,
    });
  }

  if (recent.length < FAILURE_THRESHOLD) return { action: 'none' };
  const [latestRow, previous] = recent;
  if (latestRow === undefined || previous === undefined) return { action: 'none' };
  if (!isFailure(rowClass(latestRow)) || !isFailure(rowClass(previous))) {
    return { action: 'none' };
  }

  const openedAt = epoch(previous.at, context.now);
  const alertClass = alertClassFor(rowClass(latestRow) as ProbeClass) ?? 'down';
  const incidentId = await openIncidentRow(context, alertClass, openedAt);

  return deliver(context, {
    action: 'opened',
    message: failureMessage({
      target: context.target,
      host: context.host,
      alertClass,
      status: statusOf(latestRow, probe),
      firstFailureAt: openedAt,
      detail: detailOf(latestRow, probe),
    }),
    incidentId,
  });
}

/**
 * Posts one message and marks the incident notified only when the receiver
 * answered 2xx. Every other outcome leaves `notified_at` alone, which is what
 * makes the next minute retry rather than drop.
 */
async function deliver(
  context: IncidentContext,
  attempt: {
    readonly action: IncidentOutcome['action'];
    readonly message: { readonly title: string; readonly body: string };
    readonly incidentId: number | undefined;
  }
): Promise<IncidentOutcome> {
  const delivery = await sendAlert(context.webhookUrl, attempt.message);

  if (delivery === 'sent' && attempt.incidentId !== undefined) {
    await context.db
      .prepare('UPDATE incidents SET notified_at = ? WHERE id = ? AND notified_at IS NULL')
      .bind(context.now, attempt.incidentId)
      .run();
  }

  return { action: attempt.action, title: attempt.message.title, delivery };
}

// ---------------------------------------------------------------------------
// D1 reads and writes
// ---------------------------------------------------------------------------

/** The newest probe rows for this target, newest first. */
async function recentProbes(
  db: MonitorDatabase,
  target: TargetId
): Promise<readonly RecentProbe[]> {
  const read = await db
    .prepare(
      'SELECT id, at, class, http_status, detail FROM probe_results WHERE target = ? ORDER BY id DESC LIMIT ?'
    )
    .bind(target, RECENT_LIMIT)
    .all<RecentProbe>();
  return read.results ?? [];
}

/** The incident this target is inside, if any. */
async function openIncident(db: MonitorDatabase, target: TargetId): Promise<IncidentRecord | null> {
  return db
    .prepare(
      'SELECT id, class, opened_at, notified_at, closed_at FROM incidents WHERE target = ? AND closed_at IS NULL ORDER BY id DESC LIMIT 1'
    )
    .bind(target)
    .first<IncidentRecord>();
}

/** A closed incident whose message the channel never accepted. */
async function unnotifiedClosedIncident(
  db: MonitorDatabase,
  target: TargetId
): Promise<IncidentRecord | null> {
  return db
    .prepare(
      'SELECT id, class, opened_at, notified_at, closed_at FROM incidents WHERE target = ? AND closed_at IS NOT NULL AND notified_at IS NULL ORDER BY id DESC LIMIT 1'
    )
    .bind(target)
    .first<IncidentRecord>();
}

/** Inserts the incident and returns its id. */
async function openIncidentRow(
  context: IncidentContext,
  alertClass: AlertClass,
  openedAt: number
): Promise<number | undefined> {
  const inserted = await context.db
    .prepare('INSERT INTO incidents (target, class, opened_at) VALUES (?, ?, ?) RETURNING id')
    .bind(context.target, alertClass, openedAt)
    .first<{ readonly id?: number }>();
  return typeof inserted?.id === 'number' ? inserted.id : undefined;
}

/** Closes the incident at this minute, guarding against a double close. */
async function closeIncident(
  db: MonitorDatabase,
  incident: IncidentRecord,
  now: number
): Promise<void> {
  if (incident.id === undefined) return;
  await db
    .prepare('UPDATE incidents SET closed_at = ? WHERE id = ? AND closed_at IS NULL')
    .bind(now, incident.id)
    .run();
}

// ---------------------------------------------------------------------------
// Reading one probe row
// ---------------------------------------------------------------------------

function rowClass(row: RecentProbe): ProbeClass {
  const value = typeof row.class === 'string' ? row.class : '';
  return (['ok', 'down', 'wrong_content', 'door', 'unconfigured'] as const).includes(
    value as ProbeClass
  )
    ? (value as ProbeClass)
    : 'down';
}

function isFailure(probeClass: ProbeClass): boolean {
  return FAILURE_CLASSES.includes(probeClass);
}

/** The class the message is titled for: the probe's own, never a shared one. */
function alertClassOf(row: RecentProbe, probe: ProbeResult): AlertClass {
  return alertClassFor(probe.class) ?? alertClassFor(rowClass(row)) ?? 'down';
}

function statusOf(row: RecentProbe, probe: ProbeResult): number | null {
  const status = row.http_status ?? probe.httpStatus;
  return typeof status === 'number' ? status : null;
}

function detailOf(row: RecentProbe, probe: ProbeResult): string | null {
  const detail = row.detail ?? probe.detail;
  return typeof detail === 'string' && detail !== '' ? detail : null;
}

function epoch(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}
