/**
 * FUL-INFRA-006 — resume a partially completed `fulcrum:cycle` after a real
 * Mastra + scheduler-worker restart (integration, real Postgres
 * holocron_nonprod + real scheduler-worker processes).
 *
 * TDD red_first: this file is written BEFORE the recovery surface exists.
 *   RED   = every AC fails a clean precondition assertion because
 *           packages/platform/src/queue/scheduler-worker.ts does not yet have
 *           (a) the HOLO_SCHEDULER_FULCRUM_CRASH_AFTER_LEASE restart-crash
 *           seam, (b) the recovery outcome surface (`recoveredRunId`), or
 *           (c) the expiry-based reclaim (`lease_expires_at <= now()`).
 *           Never an import error, never an environment/setup error, and no
 *           side effects on the shared database (nothing is seeded until the
 *           surface exists).
 *   GREEN = the real boundary: a spawned `bun scheduler-worker.ts` single-tick
 *           process claims the lease then DIES mid-cycle (SIGKILL — the exact
 *           committed-lease state a restart leaves behind); a fresh worker
 *           process resumes from Postgres alone.
 *
 * Restart model (process-level real): the lease is committed to Postgres, the
 * holding process is killed, and a NEW worker process must reload lease state
 * from Postgres — the DB row is the only oracle, exactly as across a real
 * launchd kickstart. Lease liveness is decided by Postgres (`lease_expires_at`
 * vs Postgres `now()`), never by process existence or in-process state.
 *
 * must_observe (AC-1):
 *   1. the restarted worker reloads the same 1 run id (no duplicate claim),
 *   2. exactly 1 final commit exists (the same row completes; exactly one
 *      cadence cycle commit),
 *   3. the recovery event contains `source:postgres`.
 * Negative control (AC-1): a LIVE (unexpired) lease is never stolen by a
 *   restart tick — owner/token/expiry unchanged until expiry.
 *
 * must_observe (AC-2):
 *   1. an expired lease gets exactly 1 replacement token (CAS reclaim),
 *   2. a live lease keeps its original `lease_owner`,
 *   3. 0 live leases are stolen before expiry.
 * Negative control (AC-2): shorten the lease TTL only in the process (env)
 *   while the Postgres row says live — the recovery path must still respect
 *   the database row and must not reclaim.
 *
 * Reviewer-fix regression scope (FUL-INFRA-005 wave C): persistently failing
 * dispatches must count toward the thermal window (completed OR failed
 * attempts) so the limiter cannot be bypassed on the failure path.
 *
 * Run:
 *   PLATFORM_IT=1 pnpm vitest run --project integration \
 *     packages/platform/tests/integration/fulcrum-restart-recovery.test.ts -t 'AC-1'
 *   PLATFORM_IT=1 pnpm vitest run --project integration \
 *     packages/platform/tests/integration/fulcrum-restart-recovery.test.ts -t 'AC-2'
 *   PLATFORM_IT=1 pnpm vitest run --project integration \
 *     packages/platform/tests/integration/fulcrum-restart-recovery.test.ts \
 *     -t 'FLOW-FULCRUM-RESTART-RESUME'   (locked gate step 6 journey)
 */

import { execFile, spawn } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { promisify } from 'node:util';
import { beforeAll, describe, expect, it } from 'vitest';
import { createSql, type Sql } from '../../src/db/client.ts';
import type { FulcrumCycleTickOutcome } from '../../src/queue/scheduler-worker.ts';
import { requirePlatformIt } from './helpers/require-platform-it.ts';

requirePlatformIt('FUL-INFRA-006 fulcrum-restart-recovery');

const PLATFORM_IT = process.env.PLATFORM_IT === '1';
const DB_URL = process.env.DATABASE_URL?.trim() || 'postgres://127.0.0.1:5432/holocron_nonprod';
const TIMEOUT = 300_000;

if (!DB_URL.includes('/holocron_nonprod')) {
  throw new Error(
    'FUL-INFRA-006 requires the holocron_nonprod database — set DATABASE_URL=postgres://127.0.0.1:5432/holocron_nonprod'
  );
}

const HERE = import.meta.dirname;
const ROOT = resolve(HERE, '../../../..');
const EVIDENCE_DIR = resolve(ROOT, '.tmp/FUL-INFRA-006');
const WORKER_TS = resolve(HERE, '../../src/queue/scheduler-worker.ts');
const HOLO_TS = resolve(HERE, '../../src/cli/holo.ts');

function writeArtifact(name: string, body: unknown): string {
  mkdirSync(EVIDENCE_DIR, { recursive: true });
  const path = resolve(EVIDENCE_DIR, name);
  const text = typeof body === 'string' ? body : `${JSON.stringify(body, null, 2)}\n`;
  writeFileSync(path, text);
  return path;
}

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

/* ---------------------------------------------------------------------------
 * Surface preconditions (RED): the restart-recovery seam + reclaim surface
 * must exist before any AC assertion — and before the suite touches the
 * database beyond read-only existence checks.
 * ------------------------------------------------------------------------- */

const state = { missing: [] as string[] };

beforeAll(async () => {
  if (!PLATFORM_IT) {
    throw new Error('FUL-INFRA-006 requires PLATFORM_IT=1 (no mocks / no skip)');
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
  // FUL-INFRA-006 restart-recovery surface (RED until implemented):
  if (!workerSrc.includes('HOLO_SCHEDULER_FULCRUM_CRASH_AFTER_LEASE')) {
    state.missing.push(
      'src/queue/scheduler-worker.ts must support HOLO_SCHEDULER_FULCRUM_CRASH_AFTER_LEASE (real restart-crash seam: committed lease, dead process)'
    );
  }
  if (!workerSrc.includes('recoveredRunId')) {
    state.missing.push(
      'src/queue/scheduler-worker.ts must expose a recovery outcome that names the reloaded run id (recoveredRunId)'
    );
  }
  if (!workerSrc.includes('lease_expires_at <= now()')) {
    state.missing.push(
      'src/queue/scheduler-worker.ts must reclaim ONLY expired leases (Postgres-side lease_expires_at <= now() compare)'
    );
  }
  if (!workerSrc.includes("'recovery'")) {
    state.missing.push(
      'src/queue/scheduler-worker.ts must persist an auditable recovery event (mission_events event_type recovery, source:postgres)'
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
  expect(
    state.missing,
    'FUL-INFRA-006 restart-recovery surface must exist before AC assertions'
  ).toEqual([]);
}

/* ---------------------------------------------------------------------------
 * Fixture: due_cycle_with_limits (same shape as FUL-INFRA-005 suites).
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
  const missionId = `ful-restart-${label}-${randomUUID()}`;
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
      ${`restart-recovery fixture candidate (${label})`},
      'Does the restarted worker resume the in-flight cycle honestly?',
      NULL
    )
  `;
  return { resource, missionId, goal };
}

/* ---------------------------------------------------------------------------
 * Real scheduler-worker process — single-tick mode (spawn, observe, exit).
 * ------------------------------------------------------------------------- */

type WorkerRun = { code: number | null; signal: string | null; stdout: string; stderr: string };

async function runWorkerTick(
  resource: string,
  extraEnv: Record<string, string> = {}
): Promise<WorkerRun> {
  return new Promise((resolvePromise, rejectPromise) => {
    const proc = spawn('bun', [WORKER_TS], {
      cwd: ROOT,
      env: {
        ...process.env,
        DATABASE_URL: DB_URL,
        HOLO_SCHEDULER_FULCRUM_TICK: '1',
        HOLO_SCHEDULER_FULCRUM_RESOURCE: resource,
        ...extraEnv,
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
    proc.on('close', (code, signal) => {
      clearTimeout(timer);
      resolvePromise({ code, signal, stdout, stderr });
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

/**
 * Seed the in-flight restart state through the REAL worker: spawn a single-tick
 * worker with the crash seam — it claims the lease (committed), then dies by
 * SIGKILL before dispatch, exactly like a restart mid-cycle. The caller reads
 * the committed lease row back from Postgres (the only restart-surviving state).
 */
async function crashSeedInflight(
  resource: string,
  extraEnv: Record<string, string> = {}
): Promise<{ runId: string; owner: string; token: string }> {
  const run = await runWorkerTick(resource, {
    HOLO_SCHEDULER_FULCRUM_CRASH_AFTER_LEASE: '1',
    ...extraEnv,
  });
  expect(
    run.signal,
    `crash-seed worker must die by SIGKILL mid-cycle (stdout: ${run.stdout} stderr: ${run.stderr})`
  ).toBe('SIGKILL');
  return run;
}

/* ---------------------------------------------------------------------------
 * Oracles — straight against Postgres (the only restart-surviving state).
 * ------------------------------------------------------------------------- */

type LaunchRow = {
  id: string;
  status: string;
  lease_owner: string | null;
  lease_token: string | null;
  lease_expires_at: Date | string | null;
  expired: boolean;
};

async function launchRows(db: Sql, goal: string): Promise<LaunchRow[]> {
  return db<LaunchRow[]>`
    SELECT id::text AS id, status, lease_owner, lease_token, lease_expires_at,
           (lease_expires_at <= now()) AS expired
    FROM mission_runs
    WHERE template_key = 'fulcrum-cycle'
      AND goal = ${goal}
      AND lease_token IS NOT NULL
    ORDER BY created_at ASC, id ASC
  `;
}

async function recoveryEvents(db: Sql, runId: string): Promise<Array<Record<string, unknown>>> {
  const rows = await db<{ event_type: string; payload_json: unknown }[]>`
    SELECT event_type, payload_json
    FROM mission_events
    WHERE run_id = ${runId}::uuid AND event_type = 'recovery'
  `;
  return rows.map((r) => ({
    event_type: r.event_type,
    ...(typeof r.payload_json === 'object' && r.payload_json !== null
      ? (r.payload_json as Record<string, unknown>)
      : {}),
  }));
}

async function countCadenceCycles(db: Sql, missionId: string): Promise<number> {
  const rows = await db<{ n: number }[]>`
    SELECT count(*)::int AS n
    FROM mission_events
    WHERE event_type = 'cadence' AND payload_json->>'mission_id' = ${missionId}
  `;
  return Number(rows[0]?.n ?? 0);
}

async function newestCadenceTurn(db: Sql, missionId: string): Promise<number | null> {
  const rows = await db<{ turn: number | null }[]>`
    SELECT (payload_json->>'turn')::int AS turn
    FROM mission_events
    WHERE event_type = 'cadence' AND payload_json->>'mission_id' = ${missionId}
    ORDER BY created_at DESC, id DESC
    LIMIT 1
  `;
  return rows[0]?.turn ?? null;
}

/** Direct in-process tick surface (same import pattern as the 005 suites). */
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
 * AC-1 (PRIMARY)
 * ------------------------------------------------------------------------- */

describe('FUL-INFRA-006: fulcrum:cycle restart recovery (real Postgres + real worker processes)', () => {
  it('AC-1: the restarted worker reloads the same 1 run id, leaves exactly 1 final commit, and records a recovery event with source:postgres', {
    timeout: TIMEOUT,
  }, async () => {
    requireSurface();
    const db = createSql(DB_URL);
    let log = '';

    try {
      // ── Phase 1: the in-flight cycle — real worker claims the lease, then
      // the process dies mid-cycle (SIGKILL after the committed lease). The
      // dispatch never completed: 0 cadence commits exist.
      const seeded = await seedDueCycle(db, 'ac1', {
        dailyLaunchCeiling: 5,
        thermalWindowMs: 60_000,
        thermalMaxPerWindow: 10,
      });
      // Short in-process TTL so the potentially-lost in-flight lease expires
      // quickly AFTER the crash (the DB row written at claim time is the oracle).
      const crashRun = await crashSeedInflight(seeded.resource, {
        HOLO_SCHEDULER_FULCRUM_LEASE_TTL_S: '1',
      });
      const inflight = await launchRows(db, seeded.goal);
      expect(inflight, 'exactly 1 in-flight lease row must exist after the crash').toHaveLength(1);
      expect(inflight[0]!.status).toBe('running');
      expect(inflight[0]!.lease_token).toBeTruthy();
      const crash = {
        runId: inflight[0]!.id,
        owner: inflight[0]!.lease_owner!,
        token: inflight[0]!.lease_token!,
      };
      expect(await countCadenceCycles(db, seeded.missionId)).toBe(0);
      log += `PHASE-1 crash runId=${crash.runId} signal=${crashRun.signal}\n`;

      // ── Phase 2: the restart — a fresh worker process resumes from Postgres
      // alone. Wait past expiry: the in-flight lease is the only potentially
      // lost thing; the work item itself must resume.
      await sleep(2_000);
      const restart = await runWorkerTick(seeded.resource);
      log += `PHASE-2 restart stdout:\n${restart.stdout}\nstderr:\n${restart.stderr}\n`;
      expect(
        restart.code,
        `restarted worker tick must exit 0\nstdout:\n${restart.stdout}\nstderr:\n${restart.stderr}`
      ).toBe(0);
      const outcome = parseTickOutcome(restart.stdout);

      // must_observe 1: the restarted worker reloads the SAME 1 run id.
      expect(outcome.recovered, 'restarted worker must report recovery').toBe(true);
      expect(outcome.recoveredRunId).toBe(crash.runId);
      expect(outcome.liveLease).toBe(false);

      // Exactly 1 final commit: the same run row — no duplicate claim row.
      const rows = await launchRows(db, seeded.goal);
      expect(rows, 'exactly 1 launch row must exist (resumed in place)').toHaveLength(1);
      expect(rows[0]!.id).toBe(crash.runId);
      expect(rows[0]!.status, 'the reloaded run id must reach its final commit').toBe('completed');

      // must_observe 2: exactly 1 final commit — exactly one cadence cycle
      // commit exists (the resumed dispatch, not a duplicate).
      expect(await countCadenceCycles(db, seeded.missionId)).toBe(1);
      expect(await newestCadenceTurn(db, seeded.missionId)).toBe(1);

      // must_observe 3: the recovery event contains `source:postgres`.
      const events = await recoveryEvents(db, crash.runId);
      expect(events, 'exactly 1 recovery event must be recorded on the mission run').toHaveLength(
        1
      );
      expect(events[0]!.source, 'recovery event must record source:postgres').toBe('postgres');

      // ── NEGATIVE CONTROL: restart the worker WITHOUT killing the live lease
      // holder — the active (unexpired) lease must remain owned by the original
      // process until expiry. Seeded live lease (default 300s TTL) + a restart
      // tick: the tick must yield, and the DB row must be untouched.
      const seededLive = await seedDueCycle(db, 'ac1-live', {
        dailyLaunchCeiling: 5,
        thermalWindowMs: 60_000,
        thermalMaxPerWindow: 10,
      });
      const liveRun = await crashSeedInflight(seededLive.resource);
      const before = await launchRows(db, seededLive.goal);
      expect(before, 'live fixture: exactly 1 lease row').toHaveLength(1);
      expect(before[0]!.expired, 'live fixture lease must be unexpired').toBe(false);
      const liveTick = await runWorkerTick(seededLive.resource);
      log += `NEGATIVE-CONTROL live tick stdout:\n${liveTick.stdout}\nstderr:\n${liveTick.stderr}\n`;
      expect(
        liveTick.code,
        `live-lease restart tick must exit 0\nstdout:\n${liveTick.stdout}`
      ).toBe(0);
      const liveOutcome = parseTickOutcome(liveTick.stdout);
      expect(liveOutcome.launched, 'a live lease must not be relaunched').toBe(false);
      expect(liveOutcome.recovered, 'a live lease must not be reclaimed').toBe(false);
      expect(liveOutcome.liveLease, 'the tick must report the live lease it yielded to').toBe(true);
      const after = await launchRows(db, seededLive.goal);
      expect(after, '0 new lease rows may appear while the live lease holds').toHaveLength(1);
      expect(after[0]!.id).toBe(before[0]!.id);
      expect(after[0]!.lease_owner, 'live lease keeps its original lease_owner').toBe(
        before[0]!.lease_owner
      );
      expect(after[0]!.lease_token, 'live lease keeps its original token').toBe(
        before[0]!.lease_token
      );
      expect(String(after[0]!.lease_expires_at), 'live lease expiry must be untouched').toBe(
        String(before[0]!.lease_expires_at)
      );
      expect(await recoveryEvents(db, before[0]!.id)).toHaveLength(0);
      log += `NEGATIVE-CONTROL live runId=${before[0]!.id} signal=${liveRun.signal}\n`;

      writeArtifact('AC-1-seeded-artifact.json', {
        resource: seeded.resource,
        missionId: seeded.missionId,
        goal: seeded.goal,
        crashSeeded: crash,
        restartOutcome: outcome,
        launchRowAfterRestart: rows[0],
        cadenceCycleCount: await countCadenceCycles(db, seeded.missionId),
        cadenceTurn: await newestCadenceTurn(db, seeded.missionId),
        recoveryEvent: events[0],
        negativeControl: {
          resource: seededLive.resource,
          goal: seededLive.goal,
          liveLeaseBefore: before[0],
          liveLeaseAfter: after[0],
          outcome: liveOutcome,
          leaseUntouched:
            after[0]!.lease_owner === before[0]!.lease_owner &&
            after[0]!.lease_token === before[0]!.lease_token,
        },
      });
      writeArtifact('AC-1-worker-log.txt', log);
    } finally {
      await db.end({ timeout: 5 });
    }
  });
});

/* ---------------------------------------------------------------------------
 * AC-2
 * ------------------------------------------------------------------------- */

describe('FUL-INFRA-006: expired lease reclaim vs live lease safety (real Postgres + real worker processes)', () => {
  it('AC-2: an expired lease gets exactly 1 replacement token after restart, and a live lease is never stolen (even with a shortened in-process TTL)', {
    timeout: TIMEOUT,
  }, async () => {
    requireSurface();
    const db = createSql(DB_URL);
    let log = '';

    try {
      // ── Expired branch: crash-seeded lease expires; the restarted worker
      // reclaims it with exactly 1 replacement token.
      const seeded = await seedDueCycle(db, 'ac2', {
        dailyLaunchCeiling: 5,
        thermalWindowMs: 60_000,
        thermalMaxPerWindow: 10,
      });
      await crashSeedInflight(seeded.resource, {
        HOLO_SCHEDULER_FULCRUM_LEASE_TTL_S: '1',
      });
      const inflight = await launchRows(db, seeded.goal);
      expect(inflight).toHaveLength(1);
      const crash = {
        runId: inflight[0]!.id,
        owner: inflight[0]!.lease_owner!,
        token: inflight[0]!.lease_token!,
      };
      await sleep(2_000);
      const expiredBefore = await launchRows(db, seeded.goal);
      expect(expiredBefore[0]!.expired, 'fixture: the lease row must be expired in Postgres').toBe(
        true
      );

      const restart = await runWorkerTick(seeded.resource);
      log += `EXPIRED restart stdout:\n${restart.stdout}\nstderr:\n${restart.stderr}\n`;
      expect(
        restart.code,
        `restarted worker tick must exit 0\nstdout:\n${restart.stdout}\nstderr:\n${restart.stderr}`
      ).toBe(0);
      const outcome = parseTickOutcome(restart.stdout);
      expect(outcome.recovered, 'expired lease must be reclaimable after restart').toBe(true);
      expect(outcome.recoveredRunId).toBe(crash.runId);

      // must_observe 1: exactly 1 replacement token — the SAME row re-leased
      // in place: new token, new owner, exactly 1 recovery event that records
      // the replaced (previous) token.
      const rows = await launchRows(db, seeded.goal);
      expect(rows, 'the expired lease is reclaimed in place (no new row)').toHaveLength(1);
      expect(rows[0]!.id).toBe(crash.runId);
      expect(rows[0]!.lease_token, 'the lease token must be replaced exactly once').toBeTruthy();
      expect(rows[0]!.lease_token).not.toBe(crash.token);
      expect(rows[0]!.lease_owner, 'the replacement lease names the restarted worker').toBeTruthy();
      expect(rows[0]!.lease_owner).not.toBe(crash.owner);
      const events = await recoveryEvents(db, crash.runId);
      expect(events, 'exactly 1 replacement (recovery event) may be issued').toHaveLength(1);
      expect(events[0]!.source).toBe('postgres');
      expect(events[0]!.previous_token, 'the recovery event records the replaced token').toBe(
        crash.token
      );

      // ── NEGATIVE CONTROL (must_not_observe: stolen live leases): shorten the
      // live lease TTL only in the process (env) while the Postgres row says
      // live — the recovery path must still respect the database row.
      const seededLive = await seedDueCycle(db, 'ac2-live', {
        dailyLaunchCeiling: 5,
        thermalWindowMs: 60_000,
        thermalMaxPerWindow: 10,
      });
      const liveRun = await crashSeedInflight(seededLive.resource); // DB row: 300s TTL (live)
      const liveBefore = await launchRows(db, seededLive.goal);
      expect(liveBefore[0]!.expired, 'live fixture lease must be unexpired in Postgres').toBe(
        false
      );
      const liveTick = await runWorkerTick(seededLive.resource, {
        HOLO_SCHEDULER_FULCRUM_LEASE_TTL_S: '1',
      });
      log += `LIVE negative-control stdout:\n${liveTick.stdout}\nstderr:\n${liveTick.stderr}\n`;
      expect(liveTick.code, `live-lease tick must exit 0\nstdout:\n${liveTick.stdout}`).toBe(0);
      const liveOutcome = parseTickOutcome(liveTick.stdout);
      expect(
        liveOutcome.recovered,
        'the DB row is live — no reclaim despite short process TTL'
      ).toBe(false);
      expect(liveOutcome.liveLease).toBe(true);
      const liveAfter = await launchRows(db, seededLive.goal);

      // must_observe 2: a live lease keeps its original lease_owner.
      expect(liveAfter[0]!.lease_owner).toBe(liveBefore[0]!.lease_owner);
      expect(liveAfter[0]!.lease_token).toBe(liveBefore[0]!.lease_token);
      expect(String(liveAfter[0]!.lease_expires_at)).toBe(String(liveBefore[0]!.lease_expires_at));
      // must_observe 3: 0 live leases are stolen before expiry.
      expect(liveAfter, '0 new lease rows while the live lease holds').toHaveLength(1);
      expect(await recoveryEvents(db, liveBefore[0]!.id)).toHaveLength(0);
      log += `LIVE negative-control runId=${liveBefore[0]!.id} signal=${liveRun.signal}\n`;

      writeArtifact('AC-2-seeded-artifact.json', {
        expired: {
          resource: seeded.resource,
          missionId: seeded.missionId,
          goal: seeded.goal,
          crashSeeded: crash,
          expiredBeforeRestart: expiredBefore[0],
          restartOutcome: outcome,
          reclaimedRow: rows[0],
          recoveryEvent: events[0],
        },
        live: {
          resource: seededLive.resource,
          goal: seededLive.goal,
          processTtlShortened: true,
          dbRow: 'live (300s)',
          leaseBefore: liveBefore[0],
          leaseAfter: liveAfter[0],
          outcome: liveOutcome,
          stolen: false,
        },
      });
      writeArtifact('AC-2-worker-log.txt', log);
    } finally {
      await db.end({ timeout: 5 });
    }
  });

  it('REVIEWER-FIX (005 wave C): persistently failing dispatches count toward the thermal window (the failure path cannot bypass the limiter)', {
    timeout: TIMEOUT,
  }, async () => {
    requireSurface();
    const { tickFulcrumCycle } = await loadScheduler();
    const db = createSql(DB_URL);

    try {
      const seeded = await seedDueCycle(db, 'thermal-failed', {
        dailyLaunchCeiling: 5,
        thermalWindowMs: 60_000,
        thermalMaxPerWindow: 2,
      });
      // Break the dispatch target: no active candidates → the real selector
      // fail-closes and every dispatch throws AFTER the lease claim; the
      // launch row settles to 'failed' through the real failure path.
      await db`DELETE FROM candidates WHERE mission_id = ${seeded.missionId}`;

      // WHEN: fire 4 ticks against a thermal ceiling of 2.
      const outcomes: FulcrumCycleTickOutcome[] = [];
      let dispatchFailures = 0;
      for (let i = 0; i < 4; i++) {
        try {
          outcomes.push(await tickFulcrumCycle({ databaseUrl: DB_URL, resource: seeded.resource }));
        } catch {
          dispatchFailures += 1; // dispatch failed → its launch row is 'failed'
        }
      }

      // THEN: exactly 2 attempts get through before the thermal limiter trips
      // on ATTEMPTED launches (completed OR failed) — the failure path cannot
      // retry without bound. (Without the fix, ticks 3+ would dispatch too.)
      expect(dispatchFailures).toBe(2);
      const stopped = outcomes.filter((o) => o.stopReason === 'thermal_limit');
      expect(stopped).toHaveLength(2);
      const failedRows = await db<{ n: number }[]>`
        SELECT count(*)::int AS n
        FROM mission_runs
        WHERE template_key = 'fulcrum-cycle'
          AND goal = ${seeded.goal}
          AND status = 'failed'
          AND lease_token IS NOT NULL
      `;
      expect(Number(failedRows[0]?.n ?? 0)).toBe(2);
      const stopRow = await db<{ error_code: string | null }[]>`
        SELECT error_code FROM mission_runs
        WHERE template_key = 'fulcrum-cycle' AND goal = ${seeded.goal}
          AND error_code = 'stop_reason:thermal_limit'
        LIMIT 1
      `;
      expect(stopRow[0]?.error_code).toBe('stop_reason:thermal_limit');

      writeArtifact('REVIEWER-FIX-thermal-failed-attempts.json', {
        resource: seeded.resource,
        goal: seeded.goal,
        thermalMaxPerWindow: 2,
        ticksFired: 4,
        dispatchFailures,
        stoppedByThermal: stopped.length,
        failedAttemptRows: Number(failedRows[0]?.n ?? 0),
      });
    } finally {
      await db.end({ timeout: 5 });
    }
  });
});

/* ---------------------------------------------------------------------------
 * FLOW fixture — a brief-capable ledger attached to the journey's due-cycle
 * mission (same shapes as the FUL-PLAT-015 brief fixtures): a mover with two
 * belief scores + the admitted claim responsible, a steady scored candidate,
 * an unscored discovery wildcard, and a retired candidate with a cited reason.
 * ------------------------------------------------------------------------- */

async function insertJourneyCandidate(
  db: Sql,
  missionId: string,
  stage: string,
  title: string,
  metadata: Record<string, unknown> = {}
): Promise<string> {
  const rows = await db<{ id: string }[]>`
    INSERT INTO candidates (mission_id, stage, title, question, metadata_json)
    VALUES (
      ${missionId}, ${stage}, ${title},
      'Does the restart journey hold together end to end?',
      ${db.json(metadata)}
    )
    RETURNING id::text AS id
  `;
  const id = rows[0]?.id;
  if (!id) throw new Error('flow fixture: candidates insert returned no id');
  return id;
}

async function insertJourneyBeliefScore(
  db: Sql,
  candidateId: string,
  score: number,
  components: Record<string, unknown>,
  daysAgo: number
): Promise<void> {
  await db`
    INSERT INTO belief_scores (candidate_id, weight_version, domain_tier_version, score, components_json, created_at)
    VALUES (
      ${candidateId}::uuid, 1, 1, ${score}, ${db.json(components)},
      now() - ${`${daysAgo * 86_400} seconds`}::interval
    )
  `;
}

async function seedBriefCapableLedger(
  db: Sql,
  missionId: string,
  moverCandidateId: string,
  label: string
): Promise<void> {
  // Mover movement 0.42 → 0.71 + the admitted claim responsible for the move.
  await insertJourneyBeliefScore(db, moverCandidateId, 0.42, { demand: { weight: 0.6 } }, 3);
  await insertJourneyBeliefScore(
    db,
    moverCandidateId,
    0.71,
    { demand: {}, reach: {}, moat: {} },
    0
  );
  const normalizedText = `FULCRUM-IT restart-resume journey source ${missionId} — demand signal extract.`;
  const contentHash = createHash('sha256').update(normalizedText).digest('hex');
  const src = await db<{ id: string }[]>`
    INSERT INTO sources (source_kind, title, url, normalized_text, retrieved_at, source_domain, provenance_group, self_sourced, content_hash, metadata_json)
    VALUES (
      'web', ${`journey mover source (${label})`}, ${`https://sec.gov/example/${randomUUID().slice(0, 8)}`},
      ${normalizedText}, now(), 'sec.gov', 'web', false, ${contentHash}, ${db.json({ fulcrum_it: 'true' })}
    )
    RETURNING id::text AS id
  `;
  const sourceId = src[0]?.id;
  if (!sourceId) throw new Error('flow fixture: sources insert returned no id');
  await db`
    INSERT INTO claims (source_id, claim_text, claim_category, candidate_id, component, polarity, status, quote_text, metadata_json)
    VALUES (
      ${sourceId}::uuid, 'Demand signals moved the score upward (journey fixture).', 'support',
      ${moverCandidateId}::uuid, 'demand', 'support', 'admitted', ${normalizedText},
      ${db.json({ fulcrum_it: 'true' })}
    )
  `;

  // Steady developing candidate with exactly one score (no movement).
  const steady = await insertJourneyCandidate(
    db,
    missionId,
    'developing',
    `steady candidate (${label})`
  );
  await insertJourneyBeliefScore(db, steady, 0.5, { demand: {}, reach: {} }, 2);
  // The discovery wildcard stays unscored — that is what makes it one.
  await insertJourneyCandidate(db, missionId, 'raw', `discovery wildcard (${label})`);
  // A retired candidate with its cited closeout reason.
  await insertJourneyCandidate(db, missionId, 'retired', `retired candidate (${label})`, {
    retired_reason: 'killed by operator verdict — closeout claim cites the disconfirming artifact',
  });
}

/** Run a real holo CLI subprocess — the operator command surface. */
async function runHolo(args: string[]): Promise<{ code: number; stdout: string; stderr: string }> {
  try {
    const r = await promisify(execFile)('bun', [HOLO_TS, ...args], {
      env: { ...process.env, DATABASE_URL: DB_URL },
      cwd: ROOT,
      maxBuffer: 64 * 1024 * 1024,
    });
    return { code: 0, stdout: r.stdout, stderr: r.stderr };
  } catch (e) {
    const err = e as { code?: unknown; stdout?: string; stderr?: string };
    return {
      code: typeof err.code === 'number' ? err.code : 1,
      stdout: err.stdout ?? '',
      stderr: err.stderr ?? '',
    };
  }
}

/* ---------------------------------------------------------------------------
 * FLOW-FULCRUM-RESTART-RESUME — the locked gate step 6 journey
 * (.spec/prds/fulcrum/tasks/sprint-02-wake-to-a-resilient-evidence-brief/
 * human-flows.json): the full human restart journey played at the real
 * seams — cycle in flight → crash seam → restart → resume from Postgres →
 * EXACTLY ONE final cycle commit, then the operator brief leg so the locked
 * artifact .holocron/fulcrum/briefs/latest.md is freshly regenerated BY THIS
 * PLAYBACK and links EXACTLY ONE readable dossier.
 * ------------------------------------------------------------------------- */

describe('FLOW-FULCRUM-RESTART-RESUME: cycle in flight → crash seam → restart → resume from Postgres → exactly one final commit, brief, and linked dossier', () => {
  it('journey: the restarted worker resumes the SAME run from Postgres alone, leaves exactly 1 final cycle commit, and the playback freshly rewrites .holocron/fulcrum/briefs/latest.md with exactly 1 readable linked dossier', {
    timeout: TIMEOUT,
  }, async () => {
    requireSurface();
    const db = createSql(DB_URL);
    const latestPath = resolve(ROOT, '.holocron/fulcrum/briefs/latest.md');
    const latestBefore = statSync(latestPath, { throwIfNoEntry: false, bigint: true });
    let log = '';
    let journeyResource: string | null = null;
    let liveGoal: string | null = null;
    let liveResource: string | null = null;

    try {
      // ── Phase 1: the cycle in flight — a REAL scheduler-worker process
      // claims the lease (committed to Postgres), then dies mid-cycle by
      // SIGKILL through the crash seam, BEFORE any dispatch. The mission is
      // brief-capable: the journey ends at the real brief surface.
      const seeded = await seedDueCycle(db, 'flow6', {
        dailyLaunchCeiling: 5,
        thermalWindowMs: 60_000,
        thermalMaxPerWindow: 10,
      });
      journeyResource = seeded.resource;
      const mover = await db<{ id: string }[]>`
        SELECT id::text AS id FROM candidates
        WHERE mission_id = ${seeded.missionId} AND stage = 'contender'
        LIMIT 1
      `;
      const moverId = mover[0]?.id;
      if (!moverId)
        throw new Error('flow fixture: the due-cycle mission has no contender candidate');
      await seedBriefCapableLedger(db, seeded.missionId, moverId, 'flow6');

      const crashRun = await crashSeedInflight(seeded.resource, {
        HOLO_SCHEDULER_FULCRUM_LEASE_TTL_S: '1',
      });
      const inflight = await launchRows(db, seeded.goal);
      expect(inflight, 'exactly 1 in-flight lease row must exist after the crash').toHaveLength(1);
      expect(inflight[0]!.status).toBe('running');
      expect(inflight[0]!.lease_token).toBeTruthy();
      const crash = {
        runId: inflight[0]!.id,
        owner: inflight[0]!.lease_owner!,
        token: inflight[0]!.lease_token!,
      };
      expect(
        await countCadenceCycles(db, seeded.missionId),
        'the crash leaves 0 cycle commits'
      ).toBe(0);
      log += `PHASE-1 crash runId=${crash.runId} signal=${crashRun.signal}\n`;

      // ── Phase 2: live-lease control (AC-2 reclaim semantics inside the
      // journey) — a second real cycle seeded LIVE (default 300s TTL).
      const seededLive = await seedDueCycle(db, 'flow6-live', {
        dailyLaunchCeiling: 5,
        thermalWindowMs: 60_000,
        thermalMaxPerWindow: 10,
      });
      liveGoal = seededLive.goal;
      liveResource = seededLive.resource;
      await crashSeedInflight(seededLive.resource);
      const liveBefore = await launchRows(db, seededLive.goal);
      expect(liveBefore, 'live control: exactly 1 lease row').toHaveLength(1);
      expect(liveBefore[0]!.expired, 'the live control lease must be unexpired').toBe(false);

      // ── Phase 3: the restart — a fresh real worker process resumes the
      // expired in-flight lease from Postgres alone and carries the SAME run
      // to its single final commit.
      await sleep(2_000);
      const restart = await runWorkerTick(seeded.resource);
      log += `PHASE-3 restart stdout:\n${restart.stdout}\nstderr:\n${restart.stderr}\n`;
      expect(
        restart.code,
        `restarted worker tick must exit 0\nstdout:\n${restart.stdout}\nstderr:\n${restart.stderr}`
      ).toBe(0);
      const outcome = parseTickOutcome(restart.stdout);

      // The SAME run resumes: no duplicate claim, run identity survives.
      expect(outcome.recovered, 'the restarted worker must resume the in-flight run').toBe(true);
      expect(outcome.recoveredRunId).toBe(crash.runId);
      expect(outcome.liveLease).toBe(false);

      const rows = await launchRows(db, seeded.goal);
      expect(rows, 'exactly 1 launch row must exist (resumed in place)').toHaveLength(1);
      expect(rows[0]!.id).toBe(crash.runId);
      expect(rows[0]!.status, 'the resumed run must reach its final commit').toBe('completed');

      // EXACTLY ONE final cycle commit — the resumed dispatch, not a duplicate.
      expect(
        await countCadenceCycles(db, seeded.missionId),
        'exactly 1 cycle commit after resume'
      ).toBe(1);
      expect(await newestCadenceTurn(db, seeded.missionId)).toBe(1);
      const cadencePayload = await db<{ payload_json: Record<string, unknown> }[]>`
        SELECT payload_json FROM mission_events
        WHERE event_type = 'cadence' AND payload_json->>'mission_id' = ${seeded.missionId}
        LIMIT 1
      `;
      expect(
        (cadencePayload[0]?.payload_json as { schema?: string } | undefined)?.schema,
        'the cycle commit must carry the fulcrum.cadence@1 schema'
      ).toBe('fulcrum.cadence@1');
      expect(outcome.cycleRunId, 'the resume tick names its cycle run').toBeTruthy();
      const stageRows = await db<{ n: number }[]>`
        SELECT count(*)::int AS n FROM mission_stage_runs
        WHERE run_id = ${outcome.cycleRunId!}::uuid
          AND stage_key = 'stage:CHALLENGE' AND status = 'committed'
      `;
      expect(Number(stageRows[0]?.n ?? 0), 'the resumed cycle commits its challenge stage').toBe(1);

      // The recovery event: auditable, sourced from Postgres.
      const events = await recoveryEvents(db, crash.runId);
      expect(events, 'exactly 1 recovery event on the resumed run').toHaveLength(1);
      expect(events[0]!.source).toBe('postgres');

      // ── Phase 4: no live lease is stolen — the restart tick yields to the
      // live control lease (owner/token/expiry untouched until expiry).
      const liveTick = await runWorkerTick(seededLive.resource);
      log += `PHASE-4 live-control tick stdout:\n${liveTick.stdout}\nstderr:\n${liveTick.stderr}\n`;
      expect(
        liveTick.code,
        `live-lease tick must exit 0\nstdout:\n${liveTick.stdout}\nstderr:\n${liveTick.stderr}`
      ).toBe(0);
      const liveOutcome = parseTickOutcome(liveTick.stdout);
      expect(liveOutcome.liveLease, 'the tick must report the live lease it yielded to').toBe(true);
      expect(liveOutcome.launched, 'a live lease must not be relaunched').toBe(false);
      expect(liveOutcome.recovered, 'a live lease must not be reclaimed').toBe(false);
      const liveAfter = await launchRows(db, seededLive.goal);
      expect(liveAfter, '0 new lease rows while the live lease holds').toHaveLength(1);
      expect(liveAfter[0]!.id).toBe(liveBefore[0]!.id);
      expect(liveAfter[0]!.lease_owner, 'live lease keeps its original lease_owner').toBe(
        liveBefore[0]!.lease_owner
      );
      expect(liveAfter[0]!.lease_token, 'live lease keeps its original token').toBe(
        liveBefore[0]!.lease_token
      );
      expect(String(liveAfter[0]!.lease_expires_at), 'live lease expiry untouched').toBe(
        String(liveBefore[0]!.lease_expires_at)
      );
      expect(await recoveryEvents(db, liveBefore[0]!.id)).toHaveLength(0);

      // ── Brief + dossier leg — the REAL product surfaces: the dossier
      // publishes through the real document-publish surface bound to the run
      // that SURVIVED THE RESTART, and the operator regenerates the brief
      // through the real `holo fulcrum:brief` CLI subprocess — the same
      // command a human runs — which rewrites the locked artifact.
      const dossierRel = `.holocron/fulcrum/dossiers/${moverId}.md`;
      const dossierAbsolute = resolve(ROOT, dossierRel);
      mkdirSync(resolve(dossierAbsolute, '..'), { recursive: true });
      writeFileSync(
        dossierAbsolute,
        `# Dossier ${moverId}\n\nRestart-resume journey dossier for ${seeded.missionId} — bound to the run that survived the restart (${crash.runId}).\n`
      );
      const { publishDocumentForRun } = await import('../../src/mission/document-publish.ts');
      await publishDocumentForRun(db, {
        sourceRunId: crash.runId,
        title: `Fulcrum dossier ${moverId}`,
        content: `# Dossier ${moverId}\n`,
        category: 'fulcrum-dossier',
        filePath: dossierRel,
        fileType: 'text/markdown',
        idempotencyKey: `journey-dossier:${crash.runId}`,
      });

      const briefRun = await runHolo(['fulcrum:brief', seeded.missionId, '--json']);
      log += `BRIEF LEG holo fulcrum:brief stdout:\n${briefRun.stdout}\nstderr:\n${briefRun.stderr}\n`;
      expect(briefRun.code, `holo fulcrum:brief failed: ${briefRun.stderr}`).toBe(0);
      const briefPayload = JSON.parse(briefRun.stdout) as {
        ok: boolean;
        briefId: string;
        latestPath: string;
        dossierLink: string | null;
      };
      expect(briefPayload.ok).toBe(true);

      // Artifact freshness: the locked flow's artifact
      // .holocron/fulcrum/briefs/latest.md must be FRESHLY REWRITTEN BY THIS
      // PLAYBACK, must name THIS journey's mission, and must link EXACTLY ONE
      // readable dossier.
      const latestAfter = statSync(latestPath, { throwIfNoEntry: false, bigint: true });
      expect(
        latestAfter,
        'the locked artifact .holocron/fulcrum/briefs/latest.md must exist'
      ).toBeTruthy();
      expect(
        latestAfter!.mtimeNs > (latestBefore?.mtimeNs ?? 0n),
        `.holocron/fulcrum/briefs/latest.md was not rewritten by this playback (mtime ${latestAfter!.mtimeNs} <= ${latestBefore?.mtimeNs ?? 0n})`
      ).toBe(true);
      const markdown = readFileSync(latestPath, 'utf8');
      expect(markdown, 'the regenerated brief must name THIS journey mission').toContain(
        `Mission: ${seeded.missionId}`
      );
      const linkLines = markdown
        .split('\n')
        .filter(
          (line) => line.includes('Dossier:') && line.includes('.holocron/fulcrum/dossiers/')
        );
      expect(linkLines, 'the brief must link EXACTLY ONE dossier').toHaveLength(1);
      const linked = (linkLines[0]!.match(/(\.holocron\/fulcrum\/dossiers\/[A-Za-z0-9-]+\.md)/) ??
        [])[1] as string;
      expect(linked).toBeTruthy();
      expect(briefPayload.dossierLink, 'the CLI payload names the SAME linked dossier').toBe(
        linked
      );
      const linkedAbsolute = resolve(ROOT, linked);
      expect(existsSync(linkedAbsolute), 'the linked dossier must resolve to a readable file').toBe(
        true
      );
      readFileSync(linkedAbsolute, 'utf8'); // readable proof — throws if unreadable
      const dossierRows = await db<{ n: number }[]>`
        SELECT count(*)::int AS n
        FROM documents d
        INNER JOIN mission_runs r ON r.id::text = d.source_run_id::text
        WHERE r.args_json->>'mission_id' = ${seeded.missionId}
          AND d.category = 'fulcrum-dossier'
          AND d.status = 'published'
      `;
      expect(
        Number(dossierRows[0]?.n ?? 0),
        'exactly ONE published dossier may exist for the journey mission'
      ).toBe(1);

      writeArtifact('FLOW-FULCRUM-RESTART-RESUME.json', {
        missionId: seeded.missionId,
        resource: seeded.resource,
        goal: seeded.goal,
        crashSeeded: crash,
        restartOutcome: outcome,
        launchRowAfterRestart: rows[0],
        cadenceCycleCount: await countCadenceCycles(db, seeded.missionId),
        liveControl: {
          resource: liveResource,
          goal: liveGoal,
          leaseBefore: liveBefore[0],
          leaseAfter: liveAfter[0],
          outcome: liveOutcome,
          stolen: false,
        },
        briefArtifact: {
          latestPath,
          cli: {
            briefId: briefPayload.briefId,
            latestPath: briefPayload.latestPath,
            dossierLink: briefPayload.dossierLink,
          },
          rewrittenByPlayback: latestAfter!.mtimeNs > (latestBefore?.mtimeNs ?? 0n),
          dossierLink: linked,
        },
      });
      writeArtifact('FLOW-FULCRUM-RESTART-RESUME-log.txt', log);
    } finally {
      for (const resource of [journeyResource, liveResource]) {
        if (resource) {
          await db`DELETE FROM mission_scheduler_limits WHERE resource = ${resource}`;
        }
      }
      await db.end({ timeout: 5 });
    }
  });
});
