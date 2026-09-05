/**
 * FUL-INFRA-005 AC-3 — the thermal duty-cycle limit prevents sustained pegging
 * while the loop still reports the limiter state (integration, real Postgres
 * holocron_nonprod, real scheduler tick surface).
 *
 * TDD red_first: this file exists BEFORE the scheduler surface.
 *   RED   = every AC fails a clean precondition assertion because
 *           packages/platform/src/queue/scheduler-worker.ts does not yet
 *           export `tickFulcrumCycle` and migration 0044 has not installed
 *           `mission_scheduler_limits`. Never an import error, never an
 *           environment/setup error, no side effects on the shared database.
 *   GREEN = rapid consecutive ticks against the persisted thermal window are
 *           capped at the configured numeric ceiling, the limiter state is
 *           reported (`stop_reason:thermal_limit` persisted on mission_runs),
 *           and every tick performs exactly one bounded decision — 0 unbounded
 *           retries.
 *
 * must_observe (AC-3):
 *   1. the run records `stop_reason:thermal_limit`,
 *   2. launch cadence drops below the configured numeric ceiling
 *      (launches === thermal_max_per_window while far more ticks fire),
 *   3. the scheduler performs 0 unbounded retries (each tick is exactly one
 *      decision: either a launch or a recorded stop; the batch terminates).
 * Negative control: disable the thermal limiter in the fixture (delete the
 *   limiter record) and confirm the test fails because the host pegs or the
 *   limiter record disappears — here, the persisted limiter record IS the
 *   launch authority: with it deleted every tick refuses to launch (fail
 *   closed), so the same launch assertions can no longer hold.
 *
 * Run:
 *   PLATFORM_IT=1 pnpm vitest run --project integration \
 *     packages/platform/tests/integration/fulcrum-thermal-limit.test.ts -t 'AC-3'
 */

import { randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { createSql, type Sql } from '../../src/db/client.ts';
import type { FulcrumCycleTickOutcome } from '../../src/queue/scheduler-worker.ts';
import { requirePlatformIt } from './helpers/require-platform-it.ts';

requirePlatformIt('FUL-INFRA-005 fulcrum-thermal-limit');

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
      ${opts.thermalMaxPerWindow}, false, NULL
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

async function countThermalStopRows(db: Sql, goal: string): Promise<number> {
  const rows = await db<{ n: number }[]>`
    SELECT count(*)::int AS n
    FROM mission_runs
    WHERE template_key = 'fulcrum-cycle'
      AND goal = ${goal}
      AND error_code = 'stop_reason:thermal_limit'
  `;
  return Number(rows[0]?.n ?? 0);
}

/* ---------------------------------------------------------------------------
 * AC-3
 * ------------------------------------------------------------------------- */

describe('FUL-INFRA-005: thermal duty-cycle limiter (real Postgres)', () => {
  it('AC-3: rapid ticks are capped at the thermal ceiling, the limiter state is reported, and 0 unbounded retries occur', {
    timeout: TIMEOUT,
  }, async () => {
    requireSurface();
    const { tickFulcrumCycle } = await loadScheduler();
    const db = createSql(DB_URL);

    try {
      // Thermal window: at most 2 launches per 60s — far below the tick burst.
      const THERMAL_MAX = 2;
      const TICKS = 6;
      const seeded = await seedDueCycle(db, 'ac3', {
        dailyLaunchCeiling: 10,
        thermalWindowMs: 60_000,
        thermalMaxPerWindow: THERMAL_MAX,
      });

      // WHEN: fire a rapid burst of consecutive ticks (each tick is ONE decision).
      const outcomes: FulcrumCycleTickOutcome[] = [];
      for (let i = 0; i < TICKS; i++) {
        outcomes.push(await tickFulcrumCycle({ databaseUrl: DB_URL, resource: seeded.resource }));
      }

      // must_observe 2: launch cadence drops below the configured numeric
      // ceiling — exactly thermal_max_per_window launches survive the burst.
      const launches = await countLaunches(db, seeded.goal);
      expect(launches).toBe(THERMAL_MAX);
      const launchedTicks = outcomes.filter((o) => o.launched).length;
      expect(launchedTicks).toBe(THERMAL_MAX);

      // must_observe 1: the loop still reports the limiter state — the run
      // records `stop_reason:thermal_limit` (returned AND persisted).
      const stoppedTicks = outcomes.filter((o) => o.stopReason === 'thermal_limit');
      expect(stoppedTicks.length).toBe(TICKS - THERMAL_MAX);
      expect(stoppedTicks[0]?.stopRunId).toBeTruthy();
      const thermalStopRows = await countThermalStopRows(db, seeded.goal);
      expect(thermalStopRows).toBeGreaterThanOrEqual(1);
      const stopRow = await db<{ status: string; error_code: string | null }[]>`
        SELECT status, error_code
        FROM mission_runs
        WHERE template_key = 'fulcrum-cycle'
          AND goal = ${seeded.goal}
          AND error_code = 'stop_reason:thermal_limit'
        ORDER BY created_at DESC, id DESC
        LIMIT 1
      `;
      expect(stopRow[0]?.error_code).toBe('stop_reason:thermal_limit');
      expect(stopRow[0]?.status).toBe('blocked');

      // must_observe 3: 0 unbounded retries — every tick resolved to exactly
      // one bounded decision (launch or stop), and the burst terminated.
      const decided = outcomes.filter((o) => o.launched || o.stopReason !== null).length;
      expect(decided).toBe(TICKS);

      // NEGATIVE CONTROL: disable the thermal limiter in the fixture (the
      // limiter record disappears). The persisted record is the launch
      // authority — with it gone every tick fail-closes to no launch, so the
      // launch assertions above can no longer hold: the enforcement is real.
      await db`DELETE FROM mission_scheduler_limits WHERE resource = ${seeded.resource}`;
      const afterRemoval: FulcrumCycleTickOutcome[] = [];
      for (let i = 0; i < 2; i++) {
        afterRemoval.push(
          await tickFulcrumCycle({ databaseUrl: DB_URL, resource: seeded.resource })
        );
      }
      expect(afterRemoval[0]?.due).toBe(false);
      expect(afterRemoval[0]?.launched).toBe(false);
      expect(afterRemoval[1]?.due).toBe(false);
      expect(afterRemoval[1]?.launched).toBe(false);
      expect(await countLaunches(db, seeded.goal)).toBe(THERMAL_MAX);

      writeArtifact('AC-3-seeded-artifact.json', {
        resource: seeded.resource,
        missionId: seeded.missionId,
        goal: seeded.goal,
        thermal: { windowMs: 60_000, maxPerWindow: THERMAL_MAX, ticksFired: TICKS },
        outcomes,
        launches,
        thermalStopRows,
        persistedStopRow: stopRow[0],
        negativeControl: {
          limiterRecordDeleted: true,
          outcomesAfter: afterRemoval,
          launchesAfter: THERMAL_MAX,
        },
      });
      writeArtifact('AC-3-last-mission-id.txt', seeded.missionId);
    } finally {
      await db.end({ timeout: 5 });
    }
  });
});
