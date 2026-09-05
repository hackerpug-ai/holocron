/**
 * FUL-INFRA-005 AC-2 — a daily budget cap or breaker trip stops new launches
 * and records the explicit reason on mission_runs (integration, real Postgres
 * holocron_nonprod, real scheduler tick surface).
 *
 * TDD red_first: this file exists BEFORE the scheduler surface.
 *   RED   = every AC fails a clean precondition assertion because
 *           packages/platform/src/queue/scheduler-worker.ts does not yet
 *           export `tickFulcrumCycle` and migration 0044 has not installed
 *           `mission_scheduler_limits`. Never an import error, never an
 *           environment/setup error, no side effects on the shared database.
 *   GREEN = the real scheduler tick (`tickFulcrumCycle` — the same function the
 *           worker loop and a future CLI verb call) refuses to launch, records
 *           `stop_reason:budget_exceeded` / `stop_reason:breaker_open` on a
 *           mission_runs row, and launches exactly the permitted next cycle
 *           once the limit is raised / the breaker is closed.
 *
 * Contract (REQUIREMENT-CONTRACT v1) — fixture `due_cycle_with_limits`:
 *   1 due cycle row (mission_scheduler_limits registration), 1 daily budget
 *   ceiling, 1 persisted breaker state, 1 thermal duty-cycle window.
 *
 * must_observe (AC-2):
 *   1. the run records `stop_reason:budget_exceeded` or `stop_reason:breaker_open`
 *      (mission_runs.error_code, machine-readable),
 *   2. 0 new cycles launch after the stop,
 *   3. raising the limit permits exactly 1 next launch.
 * Negative control: raise the budget cap again and verify the scheduler
 *   launches the next due cycle (budget case, step 3 below).
 *
 * Run:
 *   PLATFORM_IT=1 pnpm vitest run --project integration \
 *     packages/platform/tests/integration/fulcrum-budget-breaker.test.ts -t 'AC-2'
 */

import { randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { createSql, type Sql } from '../../src/db/client.ts';
import type { FulcrumCycleTickOutcome } from '../../src/queue/scheduler-worker.ts';
import { requirePlatformIt } from './helpers/require-platform-it.ts';

requirePlatformIt('FUL-INFRA-005 fulcrum-budget-breaker');

const PLATFORM_IT = process.env.PLATFORM_IT === '1';
const DB_URL = process.env.DATABASE_URL?.trim() || 'postgres://127.0.0.1:5432/holocron_nonprod';
const TIMEOUT = 240_000;

if (!DB_URL.includes('/holocron_nonprod')) {
  throw new Error(
    'FUL-INFRA-005 requires the holocron_nonprod database — set DATABASE_URL=postgres://127.0.0.1:5432/holocron_nonprod'
  );
}

const HERE = import.meta.dirname;
const ROOT = resolve(HERE, '../../../..');
const EVIDENCE_DIR = resolve(ROOT, '.tmp/FUL-INFRA-005');
const WORKER_TS = resolve(HERE, '../../src/queue/scheduler-worker.ts');

function writeArtifact(name: string, body: unknown): string {
  mkdirSync(EVIDENCE_DIR, { recursive: true });
  const path = resolve(EVIDENCE_DIR, name);
  const text = typeof body === 'string' ? body : `${JSON.stringify(body, null, 2)}\n`;
  writeFileSync(path, text);
  return path;
}

/* ---------------------------------------------------------------------------
 * Surface preconditions (RED) — identical gate to the AC-1 suite.
 * ------------------------------------------------------------------------- */

const state = { missing: [] as string[] };

beforeAll(async () => {
  if (!PLATFORM_IT) {
    throw new Error('FUL-INFRA-005 requires PLATFORM_IT=1 (no mocks / no skip)');
  }
  const workerSrc = readFileSync(WORKER_TS, 'utf8');
  if (!workerSrc.includes('export async function tickFulcrumCycle')) {
    state.missing.push('src/queue/scheduler-worker.ts must export tickFulcrumCycle');
  }
  if (!workerSrc.includes('import.meta.main')) {
    state.missing.push(
      'src/queue/scheduler-worker.ts must guard its entrypoint with import.meta.main (import-safe module)'
    );
  }
  const db = createSql(DB_URL);
  try {
    const rows = await db<{ ok: boolean }[]>`
      SELECT to_regclass('public.mission_scheduler_limits') IS NOT NULL AS ok
    `;
    if (!rows[0]?.ok) {
      state.missing.push('migration 0044 must create the mission_scheduler_limits table');
    }
  } finally {
    await db.end({ timeout: 5 });
  }
});

function requireSurface(): void {
  expect(state.missing, 'FUL-INFRA-005 scheduler surface must exist before AC assertions').toEqual(
    []
  );
}

async function loadScheduler(): Promise<{
  tickFulcrumCycle: (options?: {
    databaseUrl?: string;
    resource?: string;
  }) => Promise<FulcrumCycleTickOutcome>;
}> {
  return (await import(WORKER_TS)) as unknown as {
    tickFulcrumCycle: (options?: {
      databaseUrl?: string;
      resource?: string;
    }) => Promise<FulcrumCycleTickOutcome>;
  };
}

/* ---------------------------------------------------------------------------
 * Fixture: due_cycle_with_limits (same shape as the AC-1 suite).
 * ------------------------------------------------------------------------- */

type SeededCycle = { resource: string; missionId: string; goal: string };

async function seedDueCycle(
  db: Sql,
  label: string,
  opts: {
    dailyLaunchCeiling: number;
    thermalWindowMs: number;
    thermalMaxPerWindow: number;
    breakerOpen?: boolean;
    breakerReason?: string | null;
  }
): Promise<SeededCycle> {
  const resource = `fulcrum:cycle:it-${label}-${randomUUID().slice(0, 8)}`;
  const missionId = `ful-sched-${label}-${randomUUID()}`;
  const goal = `fulcrum:cycle:${missionId}`;
  await db`DELETE FROM mission_scheduler_limits WHERE resource = ${resource}`;
  await db`
    INSERT INTO mission_scheduler_limits (
      resource, mission_id, daily_launch_ceiling, thermal_window_ms,
      thermal_max_per_window, breaker_open, breaker_reason
    )
    VALUES (
      ${resource}, ${missionId}, ${opts.dailyLaunchCeiling}, ${opts.thermalWindowMs},
      ${opts.thermalMaxPerWindow}, ${opts.breakerOpen ?? false}, ${opts.breakerReason ?? null}
    )
  `;
  const wv = await db<{ id: string }[]>`
    INSERT INTO weight_versions (mission_id, version, disconfirmation_multiplier)
    VALUES (${missionId}, 1, 2)
    RETURNING id::text AS id
  `;
  const weightVersionId = wv[0]?.id;
  if (!weightVersionId) throw new Error('fixture: weight_versions insert returned no id');
  await db`
    INSERT INTO weight_components (
      weight_version_id, component, kind, weight, grade_floor,
      recency_window_days, half_life_days
    )
    VALUES (${weightVersionId}, 'demand', 'evidence', 0.6, 0.6, 30, 180)
  `;
  await db`
    INSERT INTO candidates (mission_id, stage, title, question, metadata_json)
    VALUES (
      ${missionId},
      'contender',
      ${`scheduler fixture candidate (${label})`},
      'Does the perpetual loop pick this work honestly?',
      NULL
    )
  `;
  return { resource, missionId, goal };
}

/* ---------------------------------------------------------------------------
 * Oracles
 * ------------------------------------------------------------------------- */

async function countLaunches(db: Sql, goal: string): Promise<number> {
  const rows = await db<{ n: number }[]>`
    SELECT count(*)::int AS n
    FROM mission_runs
    WHERE template_key = 'fulcrum-cycle'
      AND goal = ${goal}
      AND status = 'completed'
      AND lease_token IS NOT NULL
  `;
  return Number(rows[0]?.n ?? 0);
}

type StopRow = {
  id: string;
  status: string;
  error_code: string | null;
  error_message: string | null;
};

async function newestStopRow(db: Sql, goal: string, reason: string): Promise<StopRow | null> {
  const rows = await db<StopRow[]>`
    SELECT id::text AS id, status, error_code, error_message
    FROM mission_runs
    WHERE template_key = 'fulcrum-cycle'
      AND goal = ${goal}
      AND error_code = ${`stop_reason:${reason}`}
    ORDER BY created_at DESC, id DESC
    LIMIT 1
  `;
  return rows[0] ?? null;
}

/* ---------------------------------------------------------------------------
 * AC-2
 * ------------------------------------------------------------------------- */

describe('FUL-INFRA-005: budget + breaker stop new launches (real Postgres)', () => {
  it('AC-2: daily budget cap stops new launches, records stop_reason:budget_exceeded, and raising the cap permits exactly 1 next launch', {
    timeout: TIMEOUT,
  }, async () => {
    requireSurface();
    const { tickFulcrumCycle } = await loadScheduler();
    const db = createSql(DB_URL);

    try {
      const seeded = await seedDueCycle(db, 'ac2-budget', {
        dailyLaunchCeiling: 1,
        thermalWindowMs: 60_000,
        thermalMaxPerWindow: 50,
      });

      // Launch 1: inside the budget (ceiling 1).
      const tick1 = await tickFulcrumCycle({ databaseUrl: DB_URL, resource: seeded.resource });
      expect(tick1.launched).toBe(true);
      expect(await countLaunches(db, seeded.goal)).toBe(1);

      // must_observe 1: the stop records `stop_reason:budget_exceeded` on mission_runs.
      const tick2 = await tickFulcrumCycle({ databaseUrl: DB_URL, resource: seeded.resource });
      expect(tick2.launched).toBe(false);
      expect(tick2.stopReason).toBe('budget_exceeded');
      expect(tick2.stopRunId).toBeTruthy();
      const stopRow = await newestStopRow(db, seeded.goal, 'budget_exceeded');
      expect(stopRow, 'budget stop row must be persisted').toBeTruthy();
      expect(stopRow!.error_code).toBe('stop_reason:budget_exceeded');
      expect(stopRow!.status).toBe('budget_exceeded');

      // must_observe 2: 0 new cycles launch after the stop.
      expect(await countLaunches(db, seeded.goal)).toBe(1);
      // A repeated tick stays stopped (no unbounded retries): still exactly 1 launch.
      const tick3 = await tickFulcrumCycle({ databaseUrl: DB_URL, resource: seeded.resource });
      expect(tick3.launched).toBe(false);
      expect(tick3.stopReason).toBe('budget_exceeded');
      expect(await countLaunches(db, seeded.goal)).toBe(1);

      // NEGATIVE CONTROL + must_observe 3: raise the budget cap again → the
      // scheduler launches the next due cycle — exactly 1.
      await db`
        UPDATE mission_scheduler_limits
        SET daily_launch_ceiling = 5, updated_at = now()
        WHERE resource = ${seeded.resource}
      `;
      const raisedAt = new Date();
      const tick4 = await tickFulcrumCycle({ databaseUrl: DB_URL, resource: seeded.resource });
      expect(tick4.launched).toBe(true);
      expect(tick4.stopReason).toBeNull();
      const afterRaise = await db<{ n: number }[]>`
        SELECT count(*)::int AS n
        FROM mission_runs
        WHERE template_key = 'fulcrum-cycle'
          AND goal = ${seeded.goal}
          AND status = 'completed'
          AND lease_token IS NOT NULL
          AND started_at >= ${raisedAt.toISOString()}::timestamptz
      `;
      expect(Number(afterRaise[0]?.n ?? 0)).toBe(1);

      writeArtifact('AC-2-seeded-artifact.budget.json', {
        resource: seeded.resource,
        missionId: seeded.missionId,
        goal: seeded.goal,
        ticks: [tick1, tick2, tick3, tick4],
        budgetStopRow: stopRow,
        launchesBeforeStop: 1,
        launchesAfterStop: 1,
        launchesAfterRaise: 2,
      });
      writeArtifact('AC-2-last-budget-mission-id.txt', seeded.missionId);
    } finally {
      await db.end({ timeout: 5 });
    }
  });

  it('AC-2: breaker trip stops new launches, records stop_reason:breaker_open, and closing the breaker permits the next launch', {
    timeout: TIMEOUT,
  }, async () => {
    requireSurface();
    const { tickFulcrumCycle } = await loadScheduler();
    const db = createSql(DB_URL);

    try {
      const seeded = await seedDueCycle(db, 'ac2-breaker', {
        dailyLaunchCeiling: 10,
        thermalWindowMs: 60_000,
        thermalMaxPerWindow: 50,
        breakerOpen: true,
        breakerReason: 'operator trip (fixture)',
      });

      // must_observe 1: the stop records `stop_reason:breaker_open` on mission_runs.
      const tick1 = await tickFulcrumCycle({ databaseUrl: DB_URL, resource: seeded.resource });
      expect(tick1.launched).toBe(false);
      expect(tick1.stopReason).toBe('breaker_open');
      expect(tick1.stopRunId).toBeTruthy();
      const stopRow = await newestStopRow(db, seeded.goal, 'breaker_open');
      expect(stopRow, 'breaker stop row must be persisted').toBeTruthy();
      expect(stopRow!.error_code).toBe('stop_reason:breaker_open');
      expect(stopRow!.status).toBe('blocked');
      expect(stopRow!.error_message ?? '').toContain('operator trip');

      // must_observe 2: 0 new cycles launch while the breaker is open.
      expect(await countLaunches(db, seeded.goal)).toBe(0);
      const tick2 = await tickFulcrumCycle({ databaseUrl: DB_URL, resource: seeded.resource });
      expect(tick2.launched).toBe(false);
      expect(await countLaunches(db, seeded.goal)).toBe(0);

      // must_observe 3: closing the breaker permits the next launch — exactly 1.
      await db`
        UPDATE mission_scheduler_limits
        SET breaker_open = false, breaker_reason = NULL, updated_at = now()
        WHERE resource = ${seeded.resource}
      `;
      const tick3 = await tickFulcrumCycle({ databaseUrl: DB_URL, resource: seeded.resource });
      expect(tick3.launched).toBe(true);
      expect(tick3.stopReason).toBeNull();
      expect(await countLaunches(db, seeded.goal)).toBe(1);

      writeArtifact('AC-2-seeded-artifact.breaker.json', {
        resource: seeded.resource,
        missionId: seeded.missionId,
        goal: seeded.goal,
        ticks: [tick1, tick2, tick3],
        breakerStopRow: stopRow,
        launchesWhileOpen: 0,
        launchesAfterClose: 1,
      });
      writeArtifact('AC-2-last-breaker-mission-id.txt', seeded.missionId);
    } finally {
      await db.end({ timeout: 5 });
    }
  });
});
