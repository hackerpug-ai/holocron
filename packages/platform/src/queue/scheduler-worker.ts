/**
 * holocron-scheduler entrypoint — real leased-queue consumer (S31-02).
 *
 * Cadence (WHEN): schedule-parser over MIGRATED_JOBS; due jobs fire via runJob.
 * Durability (ONCE): dequeue() / completeLeasedJob over queue_jobs leases.
 *
 * Usage:
 *   bun packages/platform/src/queue/scheduler-worker.ts
 *   DATABASE_URL=postgres://127.0.0.1:5432/holocron bun ...
 *
 * Test hooks:
 *   HOLO_SCHEDULER_EVAL_AT=ISO-8601  — single-step evaluation instant then exit
 *   HOLO_SCHEDULER_ONCE=1            — one consume+cadence pass then exit
 *   HOLO_SCHEDULER_PARSE_ONLY=1      — parse all schedules and exit (0/1)
 *   HOLO_SCHEDULER_FULCRUM_TICK=1    — one `fulcrum:cycle` tick (lease claim →
 *                                      dispatch → outcome JSON line) then exit
 *
 * FUL-INFRA-005 — `fulcrum:cycle` perpetual-loop tick (tickFulcrumCycle below):
 * the scheduler claims a real mission_runs lease for the due cycle registration
 * (mission_scheduler_limits row) BEFORE dispatch, gates launches on the daily
 * budget cap, the persisted breaker state, and the thermal duty-cycle window,
 * and records a machine-readable `stop_reason:*` on mission_runs whenever a new
 * cycle is not launched. The module is import-safe (entrypoint runs only under
 * `import.meta.main`), so the tick is callable from the loop below and from a
 * future CLI verb.
 */
import '../config/bootstrap-secrets.ts';

import { createSql } from '../db/client.ts';
import { resolveHolocronNonprodDatabaseUrl } from '../db/connection.ts';
import { runFulcrumCadenceCycle } from '../fulcrum/cadence.ts';
import { startQueueBackend, stopQueueBackend } from './backend.ts';
import { getJob, MIGRATED_JOBS, resolveJobsForRun } from './jobs-registry.ts';
import { runJob } from './jobs-runner.ts';
import { completeLeasedJob, dequeue, failLeasedJob } from './priority.ts';
import {
  isDueAt,
  nextFireAt,
  type ParsedSchedule,
  parseSchedule,
  ScheduleParseError,
} from './schedule-parser.ts';

const databaseUrl = process.env.DATABASE_URL ?? 'postgres://127.0.0.1:5432/holocron';

/** Parse ms env values; strip underscores so '120_000' works (Number('120_000') is NaN). */
function envMs(name: string, fallback: number): number {
  const raw = process.env[name];
  if (raw == null || raw.trim() === '') return fallback;
  const n = Number(raw.replace(/_/g, ''));
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

const POLL_MS = envMs('HOLO_SCHEDULER_POLL_MS', 1_000);
const CADENCE_MS = envMs('HOLO_SCHEDULER_CADENCE_MS', 15_000);
const FULCRUM_TICK_MS = envMs('HOLO_SCHEDULER_FULCRUM_MS', CADENCE_MS);

type BoundSchedule = {
  name: string;
  parsed: ParsedSchedule;
  /** Last time we fired this job (ms). Interval jobs use this for due checks. */
  lastFiredAt: number | null;
};

function parseAllSchedules(
  jobs = MIGRATED_JOBS
): { ok: true; bound: BoundSchedule[] } | { ok: false; error: ScheduleParseError } {
  const bound: BoundSchedule[] = [];
  for (const job of jobs) {
    try {
      const parsed = parseSchedule(job.schedule, job.name);
      bound.push({ name: job.name, parsed, lastFiredAt: null });
    } catch (err) {
      if (err instanceof ScheduleParseError) {
        return { ok: false, error: err };
      }
      throw err;
    }
  }
  return { ok: true, bound };
}

async function consumeOne(): Promise<boolean> {
  const leased = await dequeue(databaseUrl);
  if (!leased) return false;

  const registryJob = getJob(leased.name);
  // Mission / ad-hoc queue work: complete under lease after optional handler.
  try {
    if (registryJob?.handler) {
      const result = await runJob(registryJob, { databaseUrl });
      if (!result.ok) {
        await failLeasedJob(leased, result.error ?? 'handler failed', { databaseUrl });
        console.error(
          `[holocron-scheduler] leased job ${leased.name} failed: ${result.error ?? 'unknown'}`
        );
        return true;
      }
    } else if (leased.name === 'mission:execute' || leased.name.startsWith('mission:')) {
      // AC-4: background mission execution leaves the HTTP thread.
      const { createSql } = await import('../db/client.ts');
      const { executeQueuedMissionRun } = await import('../http/missions.ts');
      const sql = createSql(databaseUrl);
      try {
        const rows = await sql<{ payload: { runId?: string } }[]>`
          SELECT payload FROM queue_jobs WHERE id = ${leased.id}::uuid LIMIT 1
        `;
        const runId = rows[0]?.payload?.runId;
        if (runId) {
          await executeQueuedMissionRun(runId, { databaseUrl });
        }
      } finally {
        await sql.end({ timeout: 5 });
      }
    }
    await completeLeasedJob(leased, { databaseUrl });
    // Yield so completed_at is strictly ordered under AC-3
    // (interactive-before-background) even at JS Date millisecond resolution.
    await new Promise((r) => setTimeout(r, 25));
    console.log(
      `[holocron-scheduler] completed ${leased.lane}/${leased.name} id=${leased.id} owner-prefix=worker-`
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    await failLeasedJob(leased, msg, { databaseUrl }).catch(() => {});
    console.error(`[holocron-scheduler] error on ${leased.name}: ${msg}`);
  }
  return true;
}

async function fireDueCadence(bound: BoundSchedule[], at: Date): Promise<string[]> {
  const fired: string[] = [];
  const jobs = resolveJobsForRun();
  for (const entry of bound) {
    const job = jobs.find((j) => j.name === entry.name);
    if (!job) continue;

    let due = false;
    if (entry.parsed.kind === 'daily') {
      due = isDueAt(entry.parsed, at);
      // Fire at most once per UTC day.
      if (due && entry.lastFiredAt != null) {
        const last = new Date(entry.lastFiredAt);
        if (
          last.getUTCFullYear() === at.getUTCFullYear() &&
          last.getUTCMonth() === at.getUTCMonth() &&
          last.getUTCDate() === at.getUTCDate()
        ) {
          due = false;
        }
      }
    } else {
      // Interval cadence is wall-clock relative to lastFiredAt.
      // Explicit EVAL_AT steps are for daily windows (AC-2); do not mass-fire
      // every interval job at an artificial instant.
      if (process.env.HOLO_SCHEDULER_EVAL_AT) {
        due = false;
      } else if (entry.lastFiredAt == null) {
        // Seed on first continuous observation — do not fire immediately.
        entry.lastFiredAt = at.getTime();
        due = false;
      } else {
        due = at.getTime() - entry.lastFiredAt >= entry.parsed.ms;
      }
    }

    if (!due) continue;

    const result = await runJob(job, { databaseUrl });
    entry.lastFiredAt = at.getTime();
    if (result.ok) {
      fired.push(job.name);
      console.log(`[holocron-scheduler] cadence fire ${job.name} at ${at.toISOString()}`);
    } else {
      console.error(
        `[holocron-scheduler] cadence fire ${job.name} failed: ${result.error ?? 'unknown'}`
      );
    }
  }
  return fired;
}

/* ---------------------------------------------------------------------------
 * FUL-INFRA-005 — the `fulcrum:cycle` perpetual-scheduler tick.
 *
 * One tick = exactly one bounded decision (0 unbounded retries):
 *   no due-cycle registration  → fail-closed no-op (no rows written)
 *   breaker_open               → stop, record `stop_reason:breaker_open`
 *   daily budget cap reached   → stop, record `stop_reason:budget_exceeded`
 *   thermal window saturated   → stop, record `stop_reason:thermal_limit`
 *   otherwise                  → claim the mission_runs lease (owner, token,
 *                                expiry — committed BEFORE dispatch), dispatch
 *                                the real fulcrum cadence cycle, complete the
 *                                launch row (lease fields retained as the
 *                                ownership history on the terminal row).
 *
 * Launch history is mission_runs (goal `fulcrum:cycle:<mission-id>`, template
 * `fulcrum-cycle`, lease_token NOT NULL) — the only ownership oracle. Stop rows
 * never hold a lease and are terminal, so they neither launch nor occupy the
 * active-WIP slot; a stopped episode records one row (a repeat tick with the
 * newest row already carrying the same stop reason is a no-op write).
 * ------------------------------------------------------------------------ */

export type FulcrumCycleStopReason = 'budget_exceeded' | 'breaker_open' | 'thermal_limit';

export type FulcrumCycleTickOutcome = {
  event: 'fulcrum_cycle_tick';
  resource: string;
  /** False when no due-cycle registration exists (fail-closed no-op). */
  due: boolean;
  launched: boolean;
  stopReason: FulcrumCycleStopReason | null;
  /** mission_runs row carrying `stop_reason:*` (null when deduped/launched). */
  stopRunId: string | null;
  /** mission_runs lease row claimed for this launch (written BEFORE dispatch). */
  leaseRunId: string | null;
  /** mission_runs row of the dispatched fulcrum cadence cycle. */
  cycleRunId: string | null;
};

const FULCRUM_CYCLE_RESOURCE = 'fulcrum:cycle';
const FULCRUM_CYCLE_LAUNCH_TEMPLATE = 'fulcrum-cycle';
const FULCRUM_SCHEDULER_SCHEMA = 'fulcrum.scheduler@1';
const FULCRUM_LEASE_TTL_SECONDS = 300;

type SchedulerLimitsRow = {
  resource: string;
  mission_id: string;
  daily_launch_ceiling: number;
  thermal_window_ms: number;
  thermal_max_per_window: number;
  breaker_open: boolean;
  breaker_reason: string | null;
};

function emptyTickOutcome(resource: string): FulcrumCycleTickOutcome {
  return {
    event: 'fulcrum_cycle_tick',
    resource,
    due: false,
    launched: false,
    stopReason: null,
    stopRunId: null,
    leaseRunId: null,
    cycleRunId: null,
  };
}

async function loadSchedulerLimits(
  sql: ReturnType<typeof createSql>,
  resource: string
): Promise<SchedulerLimitsRow | null> {
  const rows = await sql<SchedulerLimitsRow[]>`
    SELECT resource, mission_id, daily_launch_ceiling, thermal_window_ms,
           thermal_max_per_window, breaker_open, breaker_reason
    FROM mission_scheduler_limits
    WHERE resource = ${resource}
    LIMIT 1
  `;
  return rows[0] ?? null;
}

/** Completed scheduler launches (real dispatched cycles only) since a bound. */
async function countLaunchesSince(
  sql: ReturnType<typeof createSql>,
  goal: string,
  since: { kind: 'day' } | { kind: 'window'; ms: number }
): Promise<number> {
  if (since.kind === 'day') {
    const rows = await sql<{ n: number }[]>`
      SELECT count(*)::int AS n
      FROM mission_runs
      WHERE template_key = ${FULCRUM_CYCLE_LAUNCH_TEMPLATE}
        AND goal = ${goal}
        AND status = 'completed'
        AND lease_token IS NOT NULL
        AND started_at >= date_trunc('day', now())
    `;
    return Number(rows[0]?.n ?? 0);
  }
  const rows = await sql<{ n: number }[]>`
    SELECT count(*)::int AS n
    FROM mission_runs
    WHERE template_key = ${FULCRUM_CYCLE_LAUNCH_TEMPLATE}
      AND goal = ${goal}
      AND status = 'completed'
      AND lease_token IS NOT NULL
      AND started_at >= now() - (${since.ms}::double precision * interval '1 millisecond')
  `;
  return Number(rows[0]?.n ?? 0);
}

/**
 * Record the explicit machine-readable stop reason on mission_runs. The row is
 * terminal, never leased, and deduped per stop episode (the newest goal row
 * already carrying the same reason suppresses the write — 0 unbounded retries).
 */
async function recordStopLaunch(
  sql: ReturnType<typeof createSql>,
  goal: string,
  resource: string,
  missionId: string,
  reason: FulcrumCycleStopReason,
  detail: string
): Promise<string | null> {
  const recent = await sql<{ error_code: string | null }[]>`
    SELECT error_code
    FROM mission_runs
    WHERE template_key = ${FULCRUM_CYCLE_LAUNCH_TEMPLATE} AND goal = ${goal}
    ORDER BY created_at DESC, id DESC
    LIMIT 1
  `;
  if (recent[0]?.error_code === `stop_reason:${reason}`) return null;

  const status = reason === 'budget_exceeded' ? 'budget_exceeded' : 'blocked';
  const traceId = `fulcrum-cycle-stop:${crypto.randomUUID()}`;
  const rows = await sql<{ id: string }[]>`
    INSERT INTO mission_runs (
      template_key, template_version, idempotency_key, owner_scope, goal, args_json,
      status, attempt_count, trace_id, definition_hash, compiler_version,
      registry_snapshot_hash, output_schema_ref, output_schema_version, executor_ref,
      schema_ref, schema_version, compiled_plan_json, budget_policy_json,
      no_cloud_fallback, fleet_manifest_version, fleet_manifest_path, fleet_manifest_hash,
      fleet_manifest_json, role_resolution_json, model_revisions_json,
      error_code, error_message, started_at, completed_at
    )
    VALUES (
      ${FULCRUM_CYCLE_LAUNCH_TEMPLATE}, '1', ${crypto.randomUUID()}, 'runtime', ${goal},
      ${sql.json({ resource, mission_id: missionId, stop_reason: reason, trigger: 'fulcrum:cycle' })},
      ${status}, 0, ${traceId}, ${FULCRUM_SCHEDULER_SCHEMA}, 'fulcrum-scheduler@1',
      ${FULCRUM_SCHEDULER_SCHEMA}, 'fulcrum.scheduler.launch@1', 1, 'builtin.fulcrum-scheduler@1',
      ${FULCRUM_SCHEDULER_SCHEMA}, 1, ${sql.json({})}, ${sql.json({})},
      true, 'none', '', ${FULCRUM_SCHEDULER_SCHEMA}, ${sql.json({})},
      ${sql.json({ roles: [], reason: 'scheduler tick launch gating' })}, ${sql.json({})},
      ${`stop_reason:${reason}`}, ${detail}, now(), now()
    )
    RETURNING id::text AS id
  `;
  return rows[0]?.id ?? null;
}

/**
 * Claim the launch lease: one mission_runs row with owner, token, and expiry
 * written in the same committed statement (the WIP index also fail-closes a
 * second concurrent claim — a stuck running row blocks, never double-launches).
 */
async function claimCycleLease(
  sql: ReturnType<typeof createSql>,
  goal: string,
  resource: string,
  missionId: string
): Promise<string> {
  const traceId = `fulcrum-cycle:${crypto.randomUUID()}`;
  const rows = await sql<{ id: string }[]>`
    INSERT INTO mission_runs (
      template_key, template_version, idempotency_key, owner_scope, goal, args_json,
      status, attempt_count, trace_id, definition_hash, compiler_version,
      registry_snapshot_hash, output_schema_ref, output_schema_version, executor_ref,
      schema_ref, schema_version, compiled_plan_json, budget_policy_json,
      no_cloud_fallback, fleet_manifest_version, fleet_manifest_path, fleet_manifest_hash,
      fleet_manifest_json, role_resolution_json, model_revisions_json,
      lease_owner, lease_token, lease_expires_at, started_at
    )
    VALUES (
      ${FULCRUM_CYCLE_LAUNCH_TEMPLATE}, '1', ${crypto.randomUUID()}, 'runtime', ${goal},
      ${sql.json({ resource, mission_id: missionId, trigger: 'fulcrum:cycle' })},
      'running', 1, ${traceId}, ${FULCRUM_SCHEDULER_SCHEMA}, 'fulcrum-scheduler@1',
      ${FULCRUM_SCHEDULER_SCHEMA}, 'fulcrum.scheduler.launch@1', 1, 'builtin.fulcrum-scheduler@1',
      ${FULCRUM_SCHEDULER_SCHEMA}, 1, ${sql.json({})}, ${sql.json({})},
      true, 'none', '', ${FULCRUM_SCHEDULER_SCHEMA}, ${sql.json({})},
      ${sql.json({ roles: [], reason: 'scheduler tick claims the cycle lease' })}, ${sql.json({})},
      ${`fulcrum-scheduler-${process.pid}`}, ${`lease-${crypto.randomUUID()}`},
      now() + make_interval(secs => ${FULCRUM_LEASE_TTL_SECONDS}::int), now()
    )
    RETURNING id::text AS id
  `;
  const id = rows[0]?.id;
  if (!id) throw new Error('fulcrum:cycle lease claim persisted no row (fail closed)');
  return id;
}

/** The real `fulcrum:cycle` scheduler tick — loop-callable and CLI-wireable. */
export async function tickFulcrumCycle(options?: {
  databaseUrl?: string;
  resource?: string;
}): Promise<FulcrumCycleTickOutcome> {
  const resource =
    options?.resource?.trim() ||
    process.env.HOLO_SCHEDULER_FULCRUM_RESOURCE?.trim() ||
    FULCRUM_CYCLE_RESOURCE;
  const databaseUrl = resolveHolocronNonprodDatabaseUrl({
    databaseUrl: options?.databaseUrl,
    context: 'fulcrum:cycle scheduler tick',
  });
  const sql = createSql(databaseUrl);

  try {
    const limits = await loadSchedulerLimits(sql, resource);
    // No due row → nothing is due: fail closed, write nothing, lease nothing.
    if (!limits) return emptyTickOutcome(resource);
    const missionId = limits.mission_id.trim();
    if (!missionId) {
      throw new Error(`fulcrum:cycle registration ${resource} has no mission_id (fail closed)`);
    }
    const goal = `fulcrum:cycle:${missionId}`;

    // Stop conditions, in order: explicit operator trip, daily budget cap
    // BEFORE dispatch, thermal duty-cycle limit BEFORE repeated launches.
    if (limits.breaker_open) {
      const stopRunId = await recordStopLaunch(
        sql,
        goal,
        resource,
        missionId,
        'breaker_open',
        `breaker open${limits.breaker_reason ? `: ${limits.breaker_reason}` : ''}`
      );
      return {
        ...emptyTickOutcome(resource),
        due: true,
        stopReason: 'breaker_open',
        stopRunId,
      };
    }
    const dailyUsed = await countLaunchesSince(sql, goal, { kind: 'day' });
    if (dailyUsed >= limits.daily_launch_ceiling) {
      const stopRunId = await recordStopLaunch(
        sql,
        goal,
        resource,
        missionId,
        'budget_exceeded',
        `daily budget cap reached (${dailyUsed}/${limits.daily_launch_ceiling} launches today)`
      );
      return {
        ...emptyTickOutcome(resource),
        due: true,
        stopReason: 'budget_exceeded',
        stopRunId,
      };
    }
    const windowUsed = await countLaunchesSince(sql, goal, {
      kind: 'window',
      ms: limits.thermal_window_ms,
    });
    if (windowUsed >= limits.thermal_max_per_window) {
      const stopRunId = await recordStopLaunch(
        sql,
        goal,
        resource,
        missionId,
        'thermal_limit',
        `thermal duty-cycle window saturated (${windowUsed}/${limits.thermal_max_per_window} launches in ${limits.thermal_window_ms}ms)`
      );
      return {
        ...emptyTickOutcome(resource),
        due: true,
        stopReason: 'thermal_limit',
        stopRunId,
      };
    }

    // Lease FIRST — committed before any dispatch starts.
    const leaseRunId = await claimCycleLease(sql, goal, resource, missionId);

    // Dispatch the real fulcrum cadence cycle (selector + admission + ledger).
    let cycle: Awaited<ReturnType<typeof runFulcrumCadenceCycle>>;
    try {
      cycle = await runFulcrumCadenceCycle({ missionId, databaseUrl });
    } catch (err) {
      // Fail closed: never leave a live lease row behind a failed dispatch.
      const message = err instanceof Error ? err.message : String(err);
      await sql`
        UPDATE mission_runs
        SET status = 'failed', error_code = 'dispatch_failed', error_message = ${message},
            completed_at = now(), updated_at = now()
        WHERE id = ${leaseRunId}::uuid
      `.catch(() => {});
      throw err;
    }

    // Complete the launch row. Lease fields are intentionally retained on the
    // terminal row — they are the persisted ownership record for this cycle.
    await sql`
      UPDATE mission_runs
      SET status = 'completed', completed_at = now(), updated_at = now(),
          typed_output_json = ${sql.json({
            schema: 'fulcrum.scheduler.launch@1',
            cycle_run_id: cycle.runId,
            mode: cycle.mode,
            turn: cycle.turn,
          })}
      WHERE id = ${leaseRunId}::uuid
    `;

    return {
      ...emptyTickOutcome(resource),
      due: true,
      launched: true,
      leaseRunId,
      cycleRunId: cycle.runId,
    };
  } finally {
    await sql.end({ timeout: 5 });
  }
}

async function main(): Promise<void> {
  // Fail closed on unparseable schedules before entering the consume loop.
  const parsed = parseAllSchedules(MIGRATED_JOBS);
  if (!parsed.ok) {
    console.error(parsed.error.message);
    process.exit(1);
  }
  const bound = parsed.bound;

  if (process.env.HOLO_SCHEDULER_PARSE_ONLY === '1') {
    for (const entry of bound) {
      const next = nextFireAt(entry.parsed, new Date());
      console.log(
        JSON.stringify({
          name: entry.name,
          schedule: entry.parsed,
          next_fire_at: next.toISOString(),
        })
      );
    }
    process.exit(0);
  }

  // Single-step `fulcrum:cycle` tick (FUL-INFRA-005): claim lease → dispatch
  // the real cadence cycle → print one JSON outcome line → exit. Runs BEFORE
  // the queue backend starts — the tick is pure Postgres through the cadence
  // module, and a fulcrum tick must never require the queue backend.
  if (process.env.HOLO_SCHEDULER_FULCRUM_TICK === '1') {
    try {
      const outcome = await tickFulcrumCycle({ databaseUrl });
      console.log(`[fulcrum-cycle] tick ${JSON.stringify(outcome)}`);
      process.exit(0);
    } catch (err) {
      console.error(
        `[fulcrum-cycle] tick failed: ${err instanceof Error ? err.message : String(err)}`
      );
      process.exit(1);
    }
  }

  console.log('[holocron-scheduler] starting queue backend…');
  const status = await startQueueBackend(databaseUrl);
  console.log(
    `[holocron-scheduler] backend=${status.backend} ready=${status.ready} detail=${status.detail}`
  );
  if (!status.ready) {
    console.error('[holocron-scheduler] backend not ready:', status.error ?? status.detail);
    process.exit(1);
  }

  // Single-step evaluation (AC-2 schedule tests).
  const evalAtRaw = process.env.HOLO_SCHEDULER_EVAL_AT;
  if (evalAtRaw) {
    const at = new Date(evalAtRaw);
    if (Number.isNaN(at.getTime())) {
      console.error(`SCHEDULE_PARSE_ERROR: invalid HOLO_SCHEDULER_EVAL_AT=${evalAtRaw}`);
      process.exit(1);
    }
    // Cadence-only evaluation: do not drain queue_jobs (that would re-run
    // leased handlers and pollute daily-window oracles like morning-digest).
    const fired = await fireDueCadence(bound, at);
    console.log(
      JSON.stringify({
        eval_at: at.toISOString(),
        fired,
        fired_count: fired.length,
      })
    );
    await stopQueueBackend();
    process.exit(0);
  }

  const shutdown = async (signal: string) => {
    console.log(`[holocron-scheduler] ${signal} — stopping`);
    await stopQueueBackend();
    process.exit(0);
  };
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
  process.on('SIGINT', () => void shutdown('SIGINT'));

  console.log(
    `[holocron-scheduler] running (consume loop active; poll=${POLL_MS}ms cadence=${CADENCE_MS}ms)`
  );

  let lastCadence = 0;
  let lastFulcrumTick = 0;
  const tick = async () => {
    try {
      // Drain up to a small batch of leases per tick (interactive-before-background
      // is enforced inside dequeue ORDER BY priority DESC).
      for (let i = 0; i < 8; i++) {
        const did = await consumeOne();
        if (!did) break;
      }
      const now = Date.now();
      if (now - lastCadence >= CADENCE_MS) {
        lastCadence = now;
        await fireDueCadence(bound, new Date(now));
      }
      // FUL-INFRA-005: opt-in perpetual `fulcrum:cycle` loop. The tick itself
      // is the honest gate — no registration row, no launch.
      if (process.env.HOLO_SCHEDULER_FULCRUM === '1' && now - lastFulcrumTick >= FULCRUM_TICK_MS) {
        lastFulcrumTick = now;
        try {
          const outcome = await tickFulcrumCycle({ databaseUrl });
          if (outcome.launched || outcome.stopReason) {
            console.log(`[fulcrum-cycle] tick ${JSON.stringify(outcome)}`);
          }
        } catch (err) {
          console.error(
            '[fulcrum-cycle] tick error:',
            err instanceof Error ? err.message : String(err)
          );
        }
      }
    } catch (err) {
      console.error(
        '[holocron-scheduler] tick error:',
        err instanceof Error ? err.message : String(err)
      );
    }
  };

  if (process.env.HOLO_SCHEDULER_ONCE === '1') {
    await tick();
    await stopQueueBackend();
    process.exit(0);
  }

  // Heartbeat backend readiness + consume loop.
  setInterval(() => {
    void startQueueBackend(databaseUrl).then((s) => {
      if (!s.ready) {
        console.error('[holocron-scheduler] heartbeat: backend not ready', s.error ?? s.detail);
      }
    });
  }, 30_000);

  setInterval(() => {
    void tick();
  }, POLL_MS);

  // Immediate first tick so stack:up consumers drain promptly.
  await tick();
}

// Import-safe module: the entrypoint only runs when this file IS the entry
// (bun scheduler-worker.ts) — tests and future CLI verbs import tickFulcrumCycle.
if (import.meta.main) {
  main().catch((err) => {
    console.error(err instanceof Error ? err.message : String(err));
    process.exit(1);
  });
}
