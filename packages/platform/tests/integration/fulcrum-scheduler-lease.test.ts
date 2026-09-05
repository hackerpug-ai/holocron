/**
 * FUL-INFRA-005 AC-1 — the scheduler claims a real lease for `fulcrum:cycle`
 * from Postgres and writes lease_owner, lease_token, and lease_expires_at
 * before dispatch (integration, real Postgres holocron_nonprod + real
 * scheduler-worker process).
 *
 * TDD red_first: this file exists BEFORE the scheduler surface.
 *   RED   = every AC fails a clean precondition assertion because
 *           packages/platform/src/queue/scheduler-worker.ts does not yet
 *           export `tickFulcrumCycle` (guarded by an `import.meta.main` guard)
 *           and migration 0044 has not installed `mission_scheduler_limits`.
 *           Never an import error, never an environment/setup error, and no
 *           side effects on the shared database (nothing is seeded until the
 *           surface exists).
 *   GREEN = the real scheduler-worker process (spawned `bun scheduler-worker.ts`
 *           in its single-tick mode) claims exactly one mission_runs lease row
 *           for the due `fulcrum:cycle` registration, THEN dispatches the real
 *           fulcrum cadence cycle, and every assertion below holds against the
 *           same real database.
 *
 * Contract (REQUIREMENT-CONTRACT v1 in the task spec) — fixture
 * `due_cycle_with_limits`: 1 due cycle row (the mission_scheduler_limits
 * registration that makes the loop due), 1 daily budget ceiling, 1 persisted
 * breaker state, 1 thermal duty-cycle window — one row per resource, four
 * facets. Launch/stop history is mission_runs, goal-keyed
 * `fulcrum:cycle:<mission-id>`.
 *
 * must_observe (AC-1):
 *   1. exactly 1 `fulcrum:cycle` lease row exists (goal-scoped mission_runs row
 *      with a non-null lease_token),
 *   2. `lease_owner`, `lease_token`, and `lease_expires_at` are non-empty,
 *   3. dispatch starts after the lease timestamp (the cadence cycle row is
 *      created at/after the lease row's started_at; the lease window is live).
 * Negative control: run the same worker tick with no due row — no new lease
 *   must appear.
 * Evidence: the live mission_runs row and the scheduler log for the same run id.
 *
 * Run:
 *   PLATFORM_IT=1 pnpm vitest run --project integration \
 *     packages/platform/tests/integration/fulcrum-scheduler-lease.test.ts -t 'AC-1'
 */

import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { createSql, type Sql } from '../../src/db/client.ts';
import type { FulcrumCycleTickOutcome } from '../../src/queue/scheduler-worker.ts';
import { requirePlatformIt } from './helpers/require-platform-it.ts';

requirePlatformIt('FUL-INFRA-005 fulcrum-scheduler-lease');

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
 * Surface preconditions (RED): the scheduler export + the limits table must
 * exist before any AC assertion — and before the suite touches the database.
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
  if (!workerSrc.includes('HOLO_SCHEDULER_FULCRUM_TICK')) {
    state.missing.push(
      'src/queue/scheduler-worker.ts must support HOLO_SCHEDULER_FULCRUM_TICK single-tick mode'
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

/* ---------------------------------------------------------------------------
 * Fixture: due_cycle_with_limits — real Postgres rows through the real schema.
 * The limits row IS the due-cycle registration (no row = nothing due = the
 * fail-closed tick does not even consider launching).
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

  // The real ledger slice the dispatched cycle runs against: one work item
  // plus the active fitness contract the admission policy fails closed on.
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
 * Real scheduler-worker process — single-tick mode (spawn, observe, exit).
 * ------------------------------------------------------------------------- */

async function runWorkerTick(
  resource: string
): Promise<{ code: number | null; stdout: string; stderr: string }> {
  return new Promise((resolvePromise, rejectPromise) => {
    const proc = spawn('bun', [WORKER_TS], {
      cwd: ROOT,
      env: {
        ...process.env,
        DATABASE_URL: DB_URL,
        HOLO_SCHEDULER_FULCRUM_TICK: '1',
        HOLO_SCHEDULER_FULCRUM_RESOURCE: resource,
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    const timer = setTimeout(() => {
      proc.kill('SIGKILL');
      rejectPromise(new Error(`scheduler-worker tick timed out after 120s\nstderr: ${stderr}`));
    }, 120_000);
    proc.stdout?.on('data', (chunk) => {
      stdout += String(chunk);
    });
    proc.stderr?.on('data', (chunk) => {
      stderr += String(chunk);
    });
    proc.on('error', (err) => {
      clearTimeout(timer);
      rejectPromise(err);
    });
    proc.on('close', (code) => {
      clearTimeout(timer);
      resolvePromise({ code, stdout, stderr });
    });
  });
}

function parseTickOutcome(stdout: string): FulcrumCycleTickOutcome {
  const lines = stdout.split('\n').filter((line) => line.includes('[fulcrum-cycle] tick '));
  const line = lines.at(-1);
  expect(line, 'scheduler log must contain the fulcrum-cycle tick outcome line').toBeTruthy();
  const brace = line!.indexOf('{');
  return JSON.parse(line!.slice(brace)) as FulcrumCycleTickOutcome;
}

async function countLeaseRows(db: Sql, goal: string): Promise<number> {
  const rows = await db<{ n: number }[]>`
    SELECT count(*)::int AS n
    FROM mission_runs
    WHERE template_key = 'fulcrum-cycle'
      AND goal = ${goal}
      AND lease_token IS NOT NULL
  `;
  return Number(rows[0]?.n ?? 0);
}

/* ---------------------------------------------------------------------------
 * AC-1
 * ------------------------------------------------------------------------- */

describe('FUL-INFRA-005: fulcrum:cycle lease ownership (real Postgres + real worker)', () => {
  it('AC-1: the real scheduler-worker claims exactly 1 fulcrum:cycle lease row (owner, token, expiry non-empty) before dispatch', {
    timeout: TIMEOUT,
  }, async () => {
    requireSurface();
    const db = createSql(DB_URL);
    let stdoutAll = '';
    let stderrAll = '';

    try {
      const seeded = await seedDueCycle(db, 'ac1', {
        dailyLaunchCeiling: 5,
        thermalWindowMs: 60_000,
        thermalMaxPerWindow: 10,
      });
      const beforeLeaseRows = await countLeaseRows(db, seeded.goal);
      expect(beforeLeaseRows).toBe(0);

      // WHEN: start the real scheduler-worker against Postgres, tick the due cycle.
      const run = await runWorkerTick(seeded.resource);
      stdoutAll = run.stdout;
      stderrAll = run.stderr;
      expect(
        run.code,
        `scheduler-worker single tick must exit 0\nstdout:\n${run.stdout}\nstderr:\n${run.stderr}`
      ).toBe(0);
      const outcome = parseTickOutcome(run.stdout);
      expect(outcome.launched).toBe(true);
      expect(outcome.leaseRunId).toBeTruthy();

      // must_observe 1: exactly 1 `fulcrum:cycle` lease row exists.
      const leaseRows = await db<
        {
          id: string;
          lease_owner: string | null;
          lease_token: string | null;
          lease_expires_at: Date | string | null;
          status: string;
          started_at: Date | string | null;
          goal: string;
          template_key: string;
        }[]
      >`
        SELECT id::text AS id, lease_owner, lease_token, lease_expires_at, status,
               started_at, goal, template_key
        FROM mission_runs
        WHERE template_key = 'fulcrum-cycle'
          AND goal = ${seeded.goal}
          AND lease_token IS NOT NULL
      `;
      expect(leaseRows).toHaveLength(1);
      const lease = leaseRows[0]!;
      expect(lease.id).toBe(outcome.leaseRunId);

      // must_observe 2: lease_owner, lease_token, and lease_expires_at are non-empty.
      expect(lease.lease_owner, 'lease_owner must be non-empty').toBeTruthy();
      expect(lease.lease_token, 'lease_token must be non-empty').toBeTruthy();
      expect(String(lease.lease_token!.length)).toMatch(/^\d+$/);
      expect(lease.lease_token!.length).toBeGreaterThan(0);
      expect(lease.lease_expires_at, 'lease_expires_at must be non-empty').toBeTruthy();

      // The lease window must be live at claim time (expires strictly after start).
      const startedAt = new Date(lease.started_at!).getTime();
      const expiresAt = new Date(lease.lease_expires_at!).getTime();
      expect(expiresAt).toBeGreaterThan(startedAt);

      // must_observe 3: dispatch starts after the lease timestamp — the real
      // fulcrum cadence cycle ran (its own persisted run row) at/after the
      // lease row's started_at, i.e. AFTER the lease was committed.
      const cycleRows = await db<{ id: string; created_at: Date | string }[]>`
        SELECT id::text AS id, created_at
        FROM mission_runs
        WHERE id = ${outcome.cycleRunId!}::uuid
      `;
      expect(cycleRows, 'dispatched cycle run row must exist').toHaveLength(1);
      const cycleCreatedAt = new Date(cycleRows[0]!.created_at).getTime();
      expect(cycleCreatedAt).toBeGreaterThanOrEqual(startedAt);
      // And the dispatch target is the real cadence module's template.
      const cycleRow = await db<{ template_key: string; event_type: string }[]>`
        SELECT r.template_key, e.event_type
        FROM mission_runs r
        JOIN mission_events e ON e.run_id = r.id
        WHERE r.id = ${outcome.cycleRunId!}::uuid
      `;
      expect(cycleRow[0]?.template_key).toBe('fulcrum-cycle');
      expect(cycleRow[0]?.event_type).toBe('cadence');

      // Evidence: the scheduler log names the SAME run id as the live row.
      expect(stdoutAll).toContain(lease.id);

      // NEGATIVE CONTROL: the same worker tick with no due row — no new lease.
      await db`DELETE FROM mission_scheduler_limits WHERE resource = ${seeded.resource}`;
      const negative = await runWorkerTick(seeded.resource);
      expect(
        negative.code,
        `negative-control tick must still exit 0\nstdout:\n${negative.stdout}`
      ).toBe(0);
      const negativeOutcome = parseTickOutcome(negative.stdout);
      expect(negativeOutcome.launched).toBe(false);
      expect(negativeOutcome.due).toBe(false);
      expect(await countLeaseRows(db, seeded.goal)).toBe(1);

      writeArtifact('AC-1-seeded-artifact.json', {
        resource: seeded.resource,
        missionId: seeded.missionId,
        goal: seeded.goal,
        tickOutcome: outcome,
        leaseRow: lease,
        cycleRunId: outcome.cycleRunId,
        cycleCreatedAt: cycleRows[0]!.created_at,
        negativeControl: {
          dueRowDeleted: true,
          outcome: negativeOutcome,
          leaseRowCountAfter: await countLeaseRows(db, seeded.goal),
        },
      });
      writeArtifact('AC-1-scheduler-log.txt', `STDOUT:\n${stdoutAll}\n\nSTDERR:\n${stderrAll}\n`);
    } finally {
      await db.end({ timeout: 5 });
    }
  });
});
