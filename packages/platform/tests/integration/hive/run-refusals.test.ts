/**
 * FIX-HIVE-005-1 — a second run of a topic an earlier active run holds is refused by
 * name, before anything is recorded, and the run that holds it is left untouched.
 *
 * `mission_runs_active_subject_wip_one_uidx` already admits one active row per
 * `(template_key, goal)`: `pending`, `running` and `suspended`. `holo hive run` used
 * to find that out from the database, which answered a raw `23505` after it had
 * already written a `hive_runs` row and queued a job — so a person read a SQL error
 * and the topic stayed un-runnable behind the row that caused it. These cases prove
 * the verb now decides the collision itself and says what happened.
 *
 * Three cases, all against the real thing, each in its own private world on the host
 * named by `HOLO_HIVE_HOST`:
 *
 *   FIX-HIVE-005-1-refuses-a-second-run-of-a-suspended-topic
 *       A run whose corpus cannot be attested ends `failed | MISSION_NOT_COMPLETED`
 *       and leaves its mission run `suspended`. The same topic again is refused with
 *       `run_already_active`, the object names that run and its status, one sentence
 *       goes to stderr, exit 1 — and the four counts and the row itself are the same
 *       bytes they were.
 *
 *   FIX-HIVE-005-1-refuses-while-the-earlier-run-is-still-going
 *       The other side of the boundary: a live run is named as the holder with its
 *       own status, and a first enqueue on a free subject answers exactly as before.
 *
 *   FIX-HIVE-005-1-frees-the-topic-when-the-earlier-run-is-closed
 *       The fixture's retry, proven on its own: `abandonMissionRun()` closes the
 *       suspended run with the runtime's own terminal status, in the world's own
 *       database, and the topic then enqueues a genuine fresh run.
 *
 * No mock, no stub, no skip, and no hand-written `hive_runs`, `hive_artifacts` or
 * `hive_delivery_outbox` row. The suite fails closed when `PLATFORM_IT` is not `1` or
 * when `HOLO_HIVE_HOST` is unset, naming the setting.
 *
 *   PLATFORM_IT=1 HOLO_HIVE_HOST=kamino pnpm vitest run --project integration \
 *     packages/platform/tests/integration/hive/run-refusals.test.ts \
 *     -t 'FIX-HIVE-005-1-refuses-a-second-run-of-a-suspended-topic'
 */
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { type HoloHiveResult, holoHive } from './harness/holo-hive';
import { abandonMissionRun, openPrivateHive, type PrivateHive } from './harness/private-hive';

const HERE = dirname(fileURLToPath(import.meta.url));
/** tests/integration/hive → the repository root. */
const REPO_ROOT = resolve(HERE, '../../../../..');

const PLATFORM_IT = process.env.PLATFORM_IT === '1';
const HOST = (process.env.HOLO_HIVE_HOST ?? '').trim();

/** The fixture's question: one of the three sources a private world is seeded with. */
const TOPIC = 'What limits does SQLite FTS5 place on bm25 ranking?';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** A plain `holo hive run` gives itself 25 minutes; the process gets a little more. */
const RUN_TIMEOUT_MS = 28 * 60_000;
/** `start` polls the unit's `MainPID` for 15 s and boots a hive behind it. */
const START_TIMEOUT_MS = 300_000;
/** An enqueue is one 60 s host call; the CLI's own relay allows a little more. */
const ENQUEUE_TIMEOUT_MS = 90_000;
/** How long the second case waits for the hive to open its mission run. */
const MISSION_ROW_DEADLINE_MS = 240_000;

const worlds: PrivateHive[] = [];

/** Observations go to stdout: Vitest prints nothing for a passing case. */
function observe(caseName: string, observation: Record<string, unknown>): void {
  process.stdout.write(
    `FIX-HIVE-005-1 observation ${JSON.stringify({ case: caseName, ...observation })}\n`
  );
}

/** Blocks this thread without a timer, the way the harness does. */
function sleepSync(ms: number): void {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

/** One `holo hive run`'s stdout as an object; a refusal and a queued run both parse. */
function parseObject(result: HoloHiveResult): Record<string, unknown> {
  const parsed = JSON.parse(result.stdout.trim()) as unknown;
  expect(
    typeof parsed === 'object' && parsed !== null,
    `stdout was not an object: ${result.stdout}`
  ).toBe(true);
  return parsed as Record<string, unknown>;
}

/** The four tables a refused call must leave exactly as it found them. */
function counts(world: PrivateHive): string {
  const read = world.hostPsql(
    [
      'select (select count(*) from hive_runs)::text',
      "|| '|' || (select count(*) from mission_runs)::text",
      "|| '|' || (select count(*) from hive_artifacts)::text",
      "|| '|' || (select count(*) from hive_delivery_outbox)::text",
    ].join(' ')
  );
  expect(read.status, `reading the four counts: ${read.stderr}`).toBe(0);
  return read.stdout.trim();
}

/** Every `hive_runs` row, as the operator's own record of what was started. */
function hiveRuns(world: PrivateHive): Array<Record<string, unknown>> {
  const read = world.hostPsql(
    "select coalesce(json_agg(row_to_json(t)), '[]'::json)::text from (select local_run_id::text as local_run_id, topic, status from hive_runs order by created_at) t"
  );
  expect(read.status, `reading hive_runs: ${read.stderr}`).toBe(0);
  return JSON.parse(read.stdout.trim() || '[]') as Array<Record<string, unknown>>;
}

/** Every mission run the world holds, oldest first. */
function missionRuns(world: PrivateHive): Array<{ id: string; status: string }> {
  const read = world.hostPsql(
    "select coalesce(json_agg(row_to_json(t)), '[]'::json)::text from (select id::text as id, status from mission_runs order by created_at) t"
  );
  expect(read.status, `reading mission_runs: ${read.stderr}`).toBe(0);
  return JSON.parse(read.stdout.trim() || '[]') as Array<{ id: string; status: string }>;
}

/** One mission run's whole row, as one string: the bytes a refusal may not touch. */
function missionRowBytes(world: PrivateHive, missionRunId: string): string {
  const read = world.hostPsql(
    `select row_to_json(t)::text from (select * from mission_runs where id = '${missionRunId}'::uuid) t`
  );
  expect(read.status, `reading the mission row ${missionRunId}: ${read.stderr}`).toBe(0);
  return read.stdout.trim();
}

/** The terminal columns `abandonMissionRun()` writes, read back as the row holds them. */
function closedColumns(world: PrivateHive, missionRunId: string): Record<string, unknown> {
  const read = world.hostPsql(
    [
      'select row_to_json(t)::text from (select status, error_code,',
      'lease_owner is null as lease_owner_null, lease_token is null as lease_token_null,',
      'lease_expires_at is null as lease_expires_at_null, completed_at is not null as completed',
      `from mission_runs where id = '${missionRunId}'::uuid) t`,
    ].join(' ')
  );
  expect(read.status, `reading the closed row ${missionRunId}: ${read.stderr}`).toBe(0);
  return JSON.parse(read.stdout.trim()) as Record<string, unknown>;
}

/** The columns a close must not touch, as one string, so before and after compare. */
function untouchedColumns(world: PrivateHive, missionRunId: string): string {
  const read = world.hostPsql(
    [
      'select row_to_json(t)::text from (select id::text as id, template_key,',
      'template_version, idempotency_key, goal, args_json::text as args_json,',
      'created_at, started_at, attempt_count, trace_id',
      `from mission_runs where id = '${missionRunId}'::uuid) t`,
    ].join(' ')
  );
  expect(read.status, `reading the untouched columns of ${missionRunId}: ${read.stderr}`).toBe(0);
  return read.stdout.trim();
}

/**
 * The value a shipped file declares for one constant, read as text.
 *
 * The CLI must not import `hive/jobs.ts` for its template key — that import loads the
 * mission runtime and pg-boss into the process — so the literal is declared twice.
 * Reading both files is how this suite proves the two declarations still agree.
 */
function declaredLiteral(path: string, pattern: RegExp): string {
  const source = readFileSync(path, 'utf8');
  const found = source.match(pattern);
  expect(found, `${path} no longer declares the literal this suite reads`).not.toBeNull();
  return found?.[1] ?? '';
}

/**
 * Starts one world's hive and asserts the line the product prints for it.
 *
 * `openPrivateHive()` never starts a unit: HIVE-008's verbs do, and a run against a
 * stopped hive is refused `hive_not_running`. Every case here needs its own hive
 * running, and the printed line is the only proof it is.
 */
function startWorld(world: PrivateHive): string {
  const started = holoHive(['start'], { home: world.home, timeoutMs: START_TIMEOUT_MS });
  expect(started.status, `holo hive start said: ${started.stdout}${started.stderr}`).toBe(0);
  expect(started.stdout.trimEnd()).toMatch(
    new RegExp(`^started hive on ${HOST} \\(pid [1-9][0-9]*, version ${world.runId}-a\\)$`)
  );
  return started.stdout.trimEnd();
}

/**
 * A seeded world whose three documents cannot be attested, with its hive running.
 *
 * `writeDocumentCorpus()` is the only writer of `sources.content_hash`, and the
 * mission's ground stage attests an archive row only when that digest re-computes
 * from the row's own passages. Clearing it leaves a corpus that retrieves normally
 * and grounds nothing, so the gate refuses the run at a floor of 3 — the refusal
 * whose `suspended` mission run holds the topic for the rest of the case.
 */
function unattestableWorld(): PrivateHive {
  const world = openPrivateHive();
  worlds.push(world);
  const cleared = world.hostPsql(
    "update sources set content_hash = null where url like 'holocron://document/%'"
  );
  expect(cleared.status, `clearing the seed's digests: ${cleared.stderr}`).toBe(0);
  const unbound = world.hostPsql('select count(*) from sources where content_hash is null');
  expect(unbound.status, unbound.stderr).toBe(0);
  expect(unbound.stdout.trim(), 'the seed no longer holds three unattestable documents').toBe('3');
  startWorld(world);
  return world;
}

/**
 * Polls the world until the hive has opened its mission run and that run is going.
 *
 * `pending` is the row's first state and lasts only until the runtime picks its own
 * work up; `running` is the state it holds for the minutes a research run takes, so
 * waiting for it is what makes the refusal below meet the row with a status that
 * cannot change under the read. A run that ends before it is ever seen running is a
 * failure of this case's premise, not a pass.
 */
function waitForLiveMissionRun(
  world: PrivateHive,
  deadlineMs: number
): { id: string; status: string } {
  const until = Date.now() + deadlineMs;
  let last = 'no mission run yet';
  while (Date.now() < until) {
    const runs = missionRuns(world);
    const run = runs[0];
    if (run !== undefined) {
      if (run.status === 'running') return run;
      last = `mission run ${run.id} is ${run.status}`;
      if (run.status !== 'pending') break;
    }
    sleepSync(2_000);
  }
  throw new Error(`the hive opened no running mission run within ${deadlineMs} ms: ${last}`);
}

describe('FIX-HIVE-005-1 — a second run of a held topic is refused by name, and nothing is recorded', () => {
  beforeAll(() => {
    if (!PLATFORM_IT) {
      throw new Error(
        'PLATFORM_IT=1 is required: these cases run the real hive on its real host against a private survivor database, and never skip.'
      );
    }
    if (HOST === '') {
      throw new Error(
        'HOLO_HIVE_HOST is not set: name the hive host (its Herdr machine name, or `local`) so the cases can reach it.'
      );
    }
  });

  afterAll(() => {
    for (const world of worlds) {
      try {
        world.close();
      } catch (error) {
        process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
      }
    }
  }, 900_000);

  it('FIX-HIVE-005-1-refuses-a-second-run-of-a-suspended-topic — the same topic again answers run_already_active, names the run that holds it, and moves nothing', () => {
    const world = unattestableWorld();

    const countsBefore = counts(world);
    expect(countsBefore, 'the world was not empty before its first run').toBe('0|0|0|0');

    // ── TC-5: the first run is not refused. It ends, refused by the gate. ──
    const first = holoHive(['run', TOPIC], { home: world.home, timeoutMs: RUN_TIMEOUT_MS });
    const firstTold = parseObject(first);
    expect(first.status, `holo hive run '${TOPIC}': ${first.stdout}${first.stderr}`).toBe(1);
    expect(firstTold.status).toBe('failed');
    expect(firstTold.error).toBe('MISSION_NOT_COMPLETED');
    expect(firstTold.error, 'the first run was refused before it started').not.toBe(
      'run_already_active'
    );

    const afterFirst = missionRuns(world);
    expect(afterFirst.length, 'the first run left no mission run behind').toBe(1);
    const holder = afterFirst[0] as { id: string; status: string };
    expect(holder.id).toMatch(UUID_PATTERN);
    expect(holder.status, 'the refused gate did not leave the run suspended').toBe('suspended');
    expect(counts(world), 'the first run did not leave one row each and nothing else').toBe(
      '1|1|0|0'
    );

    const countsHeld = counts(world);
    const rowHeld = missionRowBytes(world, holder.id);
    const runsHeld = JSON.stringify(hiveRuns(world));

    // ── TC-1: the second call is refused, in the group's own bytes. ──
    const second = holoHive(['run', TOPIC], { home: world.home, timeoutMs: ENQUEUE_TIMEOUT_MS });
    expect(second.status, `the second run was not refused: ${second.stdout}${second.stderr}`).toBe(
      1
    );
    const stdout = second.stdout.trimEnd();
    const told = JSON.parse(stdout) as Record<string, unknown>;
    expect(
      told.error,
      `the second call answered something other than the verb's refusal: ${second.stdout}${second.stderr}`
    ).toBe('run_already_active');
    expect(Object.keys(told), 'the refusal object is not the five keys in order').toEqual([
      'error',
      'rule',
      'host',
      'runId',
      'status',
    ]);
    expect(told).toEqual({
      error: 'run_already_active',
      rule: 'WIP_ONE_EXCEEDED',
      host: HOST,
      runId: holder.id,
      status: 'suspended',
    });
    expect(
      Object.values(told).every((value) => typeof value === 'string'),
      'the refusal object carries a count'
    ).toBe(true);
    expect(stdout.split('\n').length, `stdout was not one line: ${stdout}`).toBe(1);

    // ── TC-2: one sentence, naming the topic, the host, the status and the id. ──
    const stderr = second.stderr.trimEnd();
    const lines = stderr.split('\n');
    expect(lines.length, `stderr was not one line: ${stderr}`).toBe(1);
    expect(lines[0]).toMatch(/^holo hive: run_already_active: /);
    expect(lines[0]).toContain(TOPIC);
    expect(lines[0]).toContain(HOST);
    expect(lines[0]).toContain('suspended');
    expect(lines[0]).toContain(holder.id);
    expect(lines[0], 'the sentence does not say this run was not started').toMatch(
      /not started and nothing was recorded/
    );
    expect(lines[0], 'the sentence does not say what a suspended run needs').toMatch(
      /never finishes by itself/
    );
    for (const stream of [second.stdout, second.stderr]) {
      expect(stream, 'a refusal leaked the constraint name').not.toContain('23505');
      expect(stream, 'a refusal leaked a database address').not.toMatch(
        /127\.0\.0\.1|localhost|postgres:\/\/|:5433/
      );
      expect(stream, 'a refusal carried a failed key').not.toMatch(/\bfailed\b/);
    }

    // ── TC-3, TC-4: nothing was created, and the holding row is untouched. ──
    expect(counts(world), 'the refusal recorded something').toBe(countsHeld);
    expect(JSON.stringify(hiveRuns(world)), 'the refusal left a hive_runs row').toBe(runsHeld);
    expect(missionRowBytes(world, holder.id), 'the refusal wrote the holding row').toBe(rowHeld);
    expect(missionRuns(world).map((run) => run.status)).toEqual(['suspended']);

    // The two shipped declarations of the template this refusal reads must agree:
    // the CLI spells the literal rather than importing the mission runtime.
    const declared = declaredLiteral(
      join(REPO_ROOT, 'packages/platform/src/cli/commands/hive-run.ts'),
      /export const HIVE_RUN_TEMPLATE_KEY = '([^']+)'/
    );
    const shipped = declaredLiteral(
      join(REPO_ROOT, 'packages/platform/src/hive/jobs.ts'),
      /export const HIVE_MISSION_TEMPLATE = '([^']+)' as const/
    );
    expect(declared, 'the hive runs a different template than the refusal reads').toBe(shipped);
    expect(declared).toBe('evidence-research');

    observe('refuses-a-second-run-of-a-suspended-topic', {
      world: world.runId,
      host: HOST,
      firstRun: { status: firstTold.status, error: firstTold.error },
      holder: { id: holder.id, status: holder.status },
      refusal: told,
      refusalLine: lines[0],
      counts: countsHeld,
      countsAfter: counts(world),
      // The row as it stood before the refusal and as it stood after it: one image
      // each, so a reader compares the two strings rather than trusting a claim.
      missionRowBefore: rowHeld,
      missionRowAfter: missionRowBytes(world, holder.id),
      hiveRunsBefore: runsHeld,
      hiveRunsAfter: JSON.stringify(hiveRuns(world)),
    });
  }, 2_400_000);

  it('FIX-HIVE-005-1-refuses-while-the-earlier-run-is-still-going — a live predecessor is named with its own status, and a first enqueue is unchanged', () => {
    const world = openPrivateHive();
    worlds.push(world);
    startWorld(world);

    // ── TC-7: a first enqueue on a free subject answers as before. ──
    const first = holoHive(['run', '--enqueue', TOPIC], {
      home: world.home,
      timeoutMs: ENQUEUE_TIMEOUT_MS,
    });
    expect(first.status, `holo hive run --enqueue said: ${first.stdout}${first.stderr}`).toBe(0);
    const queued = parseObject(first);
    expect(Object.keys(queued)).toEqual(['host', 'localRunId', 'status']);
    expect(queued.host).toBe(HOST);
    expect(queued.status).toBe('queued');
    const localRunId = String(queued.localRunId ?? '');
    expect(localRunId).toMatch(UUID_PATTERN);
    expect(first.stdout).not.toContain('run_already_active');
    expect(first.stderr).not.toContain('run_already_active');

    // The hive opens its mission run when a worker picks the job up; the refusal
    // below is meant to meet that row while it is still active.
    const live = waitForLiveMissionRun(world, MISSION_ROW_DEADLINE_MS);
    expect(live.id).toMatch(UUID_PATTERN);

    // ── TC-6: the second enqueue names that row and its own status. ──
    const second = holoHive(['run', '--enqueue', TOPIC], {
      home: world.home,
      timeoutMs: ENQUEUE_TIMEOUT_MS,
    });
    expect(second.status, `the second enqueue was not refused: ${second.stdout}`).toBe(1);
    const told = JSON.parse(second.stdout.trim()) as Record<string, unknown>;
    expect(told).toEqual({
      error: 'run_already_active',
      rule: 'WIP_ONE_EXCEEDED',
      host: HOST,
      runId: live.id,
      status: live.status,
    });
    const stderr = second.stderr.trimEnd();
    expect(stderr.split('\n').length, `stderr was not one line: ${stderr}`).toBe(1);
    expect(stderr).toMatch(/^holo hive: run_already_active: /);
    expect(stderr).toContain(live.status);
    expect(stderr).toContain(live.id);
    expect(stderr, 'the sentence offers no way to wait for a live run').toContain(
      `holo hive run --wait ${live.id}`
    );
    expect(second.stdout).not.toContain('23505');
    expect(second.stderr).not.toContain('23505');

    // ── one row each, and the first local run id is still the one that runs ──
    const runs = hiveRuns(world);
    expect(runs.length, `the refusal left a hive_runs row: ${JSON.stringify(runs)}`).toBe(1);
    expect(String(runs[0]?.local_run_id)).toBe(localRunId);
    const missions = missionRuns(world);
    expect(
      missions.length,
      `the refusal left a mission run behind: ${JSON.stringify(missions)}`
    ).toBe(1);
    expect(missions[0]?.id).toBe(live.id);

    observe('refuses-while-the-earlier-run-is-still-going', {
      world: world.runId,
      host: HOST,
      localRunId,
      live,
      refusal: told,
      refusalLine: stderr,
      hiveRuns: runs.length,
      missionRuns: missions.length,
    });
  }, 1_800_000);

  it('FIX-HIVE-005-1-frees-the-topic-when-the-earlier-run-is-closed — the runtime’s own terminal status frees the subject, and the closed row keeps its identity', () => {
    const world = unattestableWorld();

    const first = holoHive(['run', TOPIC], { home: world.home, timeoutMs: RUN_TIMEOUT_MS });
    expect(first.status, `holo hive run '${TOPIC}': ${first.stdout}${first.stderr}`).toBe(1);
    const suspended = missionRuns(world);
    expect(suspended.length).toBe(1);
    const holder = suspended[0] as { id: string; status: string };
    expect(holder.status).toBe('suspended');

    // The refused second call, which is what leaves the fixture stuck today.
    const second = holoHive(['run', TOPIC], { home: world.home, timeoutMs: ENQUEUE_TIMEOUT_MS });
    expect(second.status, `the second call was not refused: ${second.stdout}`).toBe(1);
    expect(JSON.parse(second.stdout.trim())).toMatchObject({
      error: 'run_already_active',
      runId: holder.id,
      status: 'suspended',
    });

    // The columns the close must not touch, read before it.
    const untouchedBefore = untouchedColumns(world, holder.id);

    // ── TC-8's first half: the close answers the row it moved. ──
    const closed = abandonMissionRun(world, holder.id);
    expect(closed).toEqual({ id: holder.id, status: 'failed' });
    expect(closedColumns(world, holder.id)).toEqual({
      status: 'failed',
      error_code: 'HIVE_FIXTURE_ABANDONED',
      lease_owner_null: true,
      lease_token_null: true,
      lease_expires_at_null: true,
      completed: true,
    });
    expect(missionRowBytes(world, holder.id), 'the close deleted the row it closed').not.toBe('');
    expect(untouchedColumns(world, holder.id), 'the close rewrote columns it does not own').toBe(
      untouchedBefore
    );

    // ── TC-9: a second close of the same id moves nothing and names it. ──
    expect(() => abandonMissionRun(world, holder.id)).toThrow(/PRIVATE_HIVE_FIXTURE:/);
    expect(() => abandonMissionRun(world, holder.id)).toThrow(holder.id);
    expect(() => abandonMissionRun(world, 'not-a-uuid')).toThrow(/PRIVATE_HIVE_FIXTURE:/);
    expect(missionRuns(world).map((run) => run.status)).toEqual(['failed']);

    // ── TC-8's second half: the freed subject takes a genuine fresh run. ──
    const third = holoHive(['run', '--enqueue', TOPIC], {
      home: world.home,
      timeoutMs: ENQUEUE_TIMEOUT_MS,
    });
    expect(third.status, `the freed topic was refused: ${third.stdout}${third.stderr}`).toBe(0);
    expect(third.stdout, 'the freed topic was answered with a refusal').not.toContain(
      'run_already_active'
    );
    const queued = JSON.parse(third.stdout.trim()) as Record<string, unknown>;
    expect(Object.keys(queued), 'the freed topic was not answered as a queued run').toEqual([
      'host',
      'localRunId',
      'status',
    ]);
    expect(queued.status).toBe('queued');
    const freshId = String(queued.localRunId ?? '');
    expect(freshId).toMatch(UUID_PATTERN);
    expect(freshId).not.toBe(holder.id);
    const runs = hiveRuns(world);
    expect(runs.length, `the freed topic left ${String(runs.length)} rows`).toBe(2);
    expect(runs.map((row) => String(row.local_run_id))).toContain(freshId);
    // The row the fixture closed keeps its identity and its terminal status. Whether
    // the fresh job has already opened its own mission run by the time this is read is
    // the hive's own schedule, so only the closed row is asserted here.
    const closedAgain = missionRuns(world).filter((run) => run.id === holder.id);
    expect(
      closedAgain.map((run) => run.status),
      'the close was undone'
    ).toEqual(['failed']);

    observe('frees-the-topic-when-the-earlier-run-is-closed', {
      world: world.runId,
      host: HOST,
      closed,
      closedColumns: closedColumns(world, holder.id),
      freshLocalRunId: freshId,
      hiveRuns: runs.length,
      closedRow: closedAgain.map((run) => `${run.id}:${run.status}`),
    });
  }, 2_400_000);
});
