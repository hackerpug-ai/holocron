/**
 * MON-003 — the watch, one scheduled minute at a time.
 *
 * The Worker has no HTTP surface on purpose (`workers_dev: false`, no routes):
 * the monitor is reached by its own cron triggers only, so nothing a reader does
 * — and nothing an attacker finds — can make it probe early, probe twice or stay
 * silent. `controller.cron` is the dispatch: `* * * * *` is the probe minute and
 * runs the watch; MON-004 adds the daily heartbeat branch beside it.
 *
 * One minute is: for each target, probe once, write exactly one `probe_results`
 * row, and apply the incident rule. Nothing else. That shape is what makes the
 * two hard requirements hold:
 *
 * - the failure count is read from D1, never from a module variable, because a
 *   Worker is rebuilt between invocations (the reason an in-memory count would
 *   reset every minute and no incident would ever open);
 * - a target that fails to probe still has a row, so the "the monitor itself
 *   stopped writing" case is visible afterwards (MON-004 reads those rows).
 *
 * A probe minute never rejects: one target's failure is logged and the other
 * target is still probed, because a broken door must not stop the page watch.
 * Nothing logged names a probed address, a webhook or a key.
 */
import { DEFAULT_HEARTBEAT_EVERY_MINUTES, runHeartbeat } from './heartbeat';
import { applyIncidentRule, type IncidentOutcome, type MonitorDatabase } from './incident';
import { type ProbeResult, reasonOf, speakable } from './probe';
import { TARGETS, type TargetEnv } from './targets';

/** The cron expression that means "the probe minute". MON-004 owns the other. */
const PROBE_CRON = '* * * * *';

/** The bindings and settings the watch reads. */
export interface Env extends TargetEnv {
  /** The monitor's own D1 database, bound as `DB`. */
  readonly DB?: unknown;
  /** The operator's alert channel. A Worker secret. */
  readonly ALERT_WEBHOOK_URL?: string;
  /** The heartbeat's schedule, restated as data: `0 15 * * *` in production. */
  readonly HEARTBEAT_CRON?: string;
  /** The heartbeat's interval in minutes: `1440` in production. */
  readonly HEARTBEAT_EVERY_MINUTES?: string;
}

/** The part of `ScheduledController` this handler reads. */
export interface ScheduledControllerLike {
  readonly cron?: string;
}

/** The part of `ExecutionContext` this handler reads. */
export interface ExecutionContextLike {
  waitUntil(promise: Promise<unknown>): void;
}

export default {
  /**
   * The scheduled entry: one branch per schedule this Worker owns.
   *
   * `* * * * *` is the probe minute; `env.HEARTBEAT_CRON` is the sign of life.
   * Both use `waitUntil` rather than a bare await, so the invocation's lifetime
   * covers the whole run (probes, D1 writes and at most one POST) even after this
   * function returns — the archive's scheduled handler keeps the same shape. Each
   * rejection is caught here rather than surfacing as an unhandled one: a run that
   * could not happen is a line in `wrangler tail`, and the next scheduled run
   * tries again.
   */
  async scheduled(
    controller: ScheduledControllerLike,
    env: Env,
    ctx: ExecutionContextLike
  ): Promise<void> {
    // One line per invocation, before any work: `wrangler tail` is how the
    // operator (and gate step 11) observes that the schedule is live at all, and
    // a silent return is indistinguishable from a Worker that never ran.
    console.info(`monitor: scheduled cron=${String(controller.cron)}`);

    // The heartbeat is dispatched by comparing the trigger to the schedule the
    // deploy declared, never to a literal: production runs `0 15 * * *` and a
    // run-scoped proof runs the same branch every three minutes.
    const heartbeatCron = speakable(env.HEARTBEAT_CRON);
    if (heartbeatCron !== null && controller.cron === heartbeatCron) {
      ctx.waitUntil(
        runHeartbeatMinute(env).catch((error: unknown) => {
          console.error(`monitor: the heartbeat failed: ${reasonOf(error)}`);
        })
      );
      return;
    }

    if (controller.cron !== PROBE_CRON) {
      // A schedule this Worker does not own: nothing to do, and nothing to say
      // beyond the line above.
      return;
    }
    ctx.waitUntil(
      runMinute(env).catch((error: unknown) => {
        console.error(`monitor: the probe minute failed: ${reasonOf(error)}`);
      })
    );
  },
};

/**
 * One heartbeat: the counts, the row, the prune and the message.
 *
 * `waitUntil` for the same reason the probe minute uses it: the invocation's
 * lifetime has to cover the D1 writes and the POST after this function returns.
 * The rejection is caught here, so a heartbeat that could not run is a line in
 * `wrangler tail` and the next scheduled run tries again.
 */
async function runHeartbeatMinute(env: Env, clock: () => number = Date.now): Promise<void> {
  const outcome = await runHeartbeat({
    db: databaseOf(env),
    webhookUrl: speakable(env.ALERT_WEBHOOK_URL),
    everyMinutes: everyMinutesOf(env),
    now: clock(),
  });

  // Counts, the interval and the delivery outcome only: a heartbeat body is the
  // operator's, and a log is not a place it is copied to.
  console.info(
    `monitor: heartbeat probes_24h=${outcome.probes24h} failed_24h=${outcome.failed24h} expected_every_s=${outcome.expectedEveryS} delivery=${outcome.delivery} pruned=${outcome.pruned ?? 'unknown'}`
  );
}

/** `HEARTBEAT_EVERY_MINUTES` as a number, with the production default. */
function everyMinutesOf(env: Env): number {
  const raw = speakable(env.HEARTBEAT_EVERY_MINUTES);
  const parsed = raw === null ? Number.NaN : Number(raw);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : DEFAULT_HEARTBEAT_EVERY_MINUTES;
}

/**
 * One probe minute: probe every target, record it, evaluate its incident.
 *
 * `clock` is injectable so the whole minute can be reasoned about against one
 * reading, and so a test inside workerd could pin it if one ever needs to; the
 * deployed Worker always uses the wall clock.
 */
async function runMinute(env: Env, clock: () => number = Date.now): Promise<void> {
  const db = databaseOf(env);
  const webhookUrl = speakable(env.ALERT_WEBHOOK_URL);

  for (const target of TARGETS) {
    try {
      const probe = await target.probe(env, clock);
      // Exactly one row per probe — written before anything is decided about it,
      // so a probe that itself failed is still on the record.
      await recordProbe(db, probe);

      const outcome = await applyIncidentRule(
        {
          db,
          target: target.id,
          host: target.host(env),
          webhookUrl,
          now: clock(),
        },
        probe
      );

      logMinute(target.id, probe, outcome);
    } catch (error) {
      // One target's bad minute does not cost the other its probe.
      console.error(`monitor: the ${target.id} target failed this minute: ${reasonOf(error)}`);
    }
  }
}

/** Writes the one `probe_results` row this probe owns. */
async function recordProbe(db: MonitorDatabase, probe: ProbeResult): Promise<void> {
  await db
    .prepare(
      'INSERT INTO probe_results (at, target, class, http_status, detail) VALUES (?, ?, ?, ?, ?)'
    )
    .bind(probe.at, probe.target, probe.class, probe.httpStatus, probe.detail)
    .run();
}

/**
 * The monitor's own database.
 *
 * Read structurally rather than through `@cloudflare/workers-types`, like every
 * other binding in this package: one deploy unit, one set of globals, and no
 * second definition of `D1Database` for the repository's typecheck to trip over.
 */
function databaseOf(env: Env): MonitorDatabase {
  const bound = env.DB;
  if (
    bound === null ||
    typeof bound !== 'object' ||
    typeof (bound as { readonly prepare?: unknown }).prepare !== 'function'
  ) {
    throw new Error('the monitor needs its DB binding: wrangler.jsonc d1_databases[0] is DB');
  }
  return bound as MonitorDatabase;
}

/**
 * One line per target per minute, in `wrangler tail`: what the probe saw and what
 * the rule did about it. The class and the title only — a detail can name a
 * page's content, and a log is not a place an operator's channel content lives.
 */
function logMinute(target: string, probe: ProbeResult, outcome: IncidentOutcome): void {
  const sent =
    outcome.delivery === undefined ? 'no-alert' : `${String(outcome.title)} ${outcome.delivery}`;
  console.info(
    `monitor: ${target} class=${probe.class} status=${probe.httpStatus ?? 'none'} incident=${outcome.action} alert=${sent}`
  );
}
