/**
 * DLV-001 — the host side of the delivery attempt, run under Bun on the hive's host
 * against a private world's own database.
 *
 * This is not a test file: vitest collects only `*.test.ts`, and
 * `delivery-attempt.test.ts` ships this program to the host and runs it there. Its
 * whole point is that every case drives the PRODUCT's own code on the host, as the
 * hive runs it — `createHiveRun` and `commitFinishedRun` for the entry,
 * `runDeliveryTick` for one attempt, `startDeliveryLoop` for the tick, and the
 * `hive.deliver` entry of `hive/jobs.ts` for the loop the hive starts at boot.
 *
 *   bun delivery-driver.ts no-cap                 # 5001 driven ticks on one entry
 *   bun delivery-driver.ts answer-classes         # 302, 401 and an unset address
 *   bun delivery-driver.ts real-clock             # the hive.deliver entry, real clock
 *   bun delivery-driver.ts driven-clock           # the whole schedule on a set clock
 *   bun delivery-driver.ts driven-resume <id>     # a second process, a new connection
 *
 * `DATABASE_URL` and `FULCRUM_ARCHIVE_URL` come from the world's `hive.env`, which
 * the caller exports before starting this program. One JSON line is printed per
 * observed row, plus a summary line per case; the test asserts on those lines.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { createSql, type Sql } from '../../../src/db/client.ts';
import { commitFinishedRun, createHiveRun } from '../../../src/hive/commit-run.ts';
import { runDeliveryTick, startDeliveryLoop } from '../../../src/hive/deliver.ts';
import { HIVE_JOBS, type HiveJobStop } from '../../../src/hive/jobs.ts';
import { hiveQueue } from '../../../src/hive/main.ts';

/** The entry HIVE-006's allowlist gains: the delivery loop the hive starts at boot. */
const DELIVER_JOB = 'hive.deliver';

/** The Access-protected production door: it answers a keyless POST with a 302. */
const ACCESS_ARCHIVE_URL = 'https://mcp.holocrnlib.com/mcp';

/** The shipped Worker config, read from the release this program runs in. */
const WRANGLER_CONFIG = 'packages/archive/wrangler.jsonc';
/** The preview environment whose `vars.DOOR_URL` AC-4 reads as data. */
const PREVIEW_ENV = 'preview';

/** How many attempts AC-3 drives: one past the owner's 5000, so no cap can read as one. */
const NO_CAP_TICKS = 5001;

/** Two ticks of the loop's 5 s interval, plus a margin, with the clock held still. */
const TWO_TICKS_MS = 12_000;
/** How long one attempt is expected to land after its clock is set. */
const ATTEMPT_WITHIN_MS = 60_000;
/** How long the entry run on the real clock is expected to reach two attempts. */
const REAL_CLOCK_WITHIN_MS = 180_000;

/** The topics this program commits; each run's entry is read back by its own id. */
const TOPIC_NO_CAP = 'How far does the FTS5 shadow index reach?';
const TOPIC_ACCESS = 'What does the archive door answer a keyless hive?';
const TOPIC_PREVIEW = 'What does the preview archive door refuse?';
const TOPIC_UNSET = 'What happens when no archive address is named?';
const TOPIC_REAL_CLOCK = 'When does the hive first attempt a waiting delivery?';
const TOPIC_DRIVEN_CLOCK = 'How does the owner retry schedule read from the stored time?';

/** One finding line of the committed report; the report is well past 2,000 characters. */
const FINDING =
  'The delivery outbox keeps one entry per run and never drops it: the archive door is ' +
  'attempted again after 30 seconds, a minute, two minutes, five minutes, fifteen ' +
  'minutes, and then every thirty minutes for as long as the hive runs.';

/** One delivery row as this program reads it. */
interface OutboxRow {
  readonly delivery_id: string;
  readonly local_run_id: string;
  readonly status: string;
  readonly reason: string | null;
  readonly reason_detail: string | null;
  readonly attempts: number;
  readonly created_ms: string;
  readonly last_ms: string | null;
  readonly next_ms: string;
  readonly expression: string | null;
}

/** What one commit made, as the two ids every later read is keyed by. */
interface Committed {
  readonly localRunId: string;
  readonly deliveryId: string;
}

/** One line of this program's output. */
type DriverLine = Record<string, unknown>;

function say(line: DriverLine): void {
  process.stdout.write(`${JSON.stringify(line)}\n`);
}

function message(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

/** The report a committed run carries: a title and findings, past 2,000 characters. */
function reportFor(topic: string): string {
  const lines: string[] = [`# ${topic}`, ''];
  for (let index = 1; index <= 24; index += 1) {
    lines.push(`- finding ${index}: ${FINDING}`, '');
  }
  return lines.join('\n');
}

// ── the outbox, read and never written by this program ───────────────────────

/**
 * One entry, read with gate step 11's own expression and with every timestamp as
 * epoch milliseconds, so a driven clock and a stored time can be compared exactly.
 *
 * `next_ms` is the stored time rounded UP to the millisecond grid: a `Date` cannot
 * hold microseconds, and rounding up is what makes a stored `now()` (committed with
 * microseconds) due at the millisecond a clock reading names.
 */
async function readRow(sql: Sql, deliveryId: string): Promise<OutboxRow> {
  const rows = await sql<OutboxRow[]>`
    SELECT
      delivery_id::text AS delivery_id,
      local_run_id::text AS local_run_id,
      status,
      reason,
      reason_detail,
      attempts,
      (extract(epoch FROM created_at) * 1000)::bigint::text AS created_ms,
      CASE
        WHEN last_attempt_at IS NULL THEN NULL
        ELSE (extract(epoch FROM last_attempt_at) * 1000)::bigint::text
      END AS last_ms,
      ceil(extract(epoch FROM next_attempt_at) * 1000)::bigint::text AS next_ms,
      CASE
        WHEN last_attempt_at IS NULL THEN NULL
        ELSE attempts::text || '|' ||
          (round(extract(epoch FROM (next_attempt_at - last_attempt_at)))::int)::text
      END AS expression
    FROM hive_delivery_outbox
    WHERE delivery_id = ${deliveryId}::uuid
  `;
  const row = rows[0];
  if (row === undefined) {
    throw new Error(`no delivery ${deliveryId} is in this world's outbox`);
  }
  return row;
}

/** The row as one output line: every column the case asserts, and nothing else. */
function rowLine(row: OutboxRow): DriverLine {
  return {
    deliveryId: row.delivery_id,
    localRunId: row.local_run_id,
    status: row.status,
    reason: row.reason,
    reasonDetail: row.reason_detail,
    attempts: row.attempts,
    createdMs: Number(row.created_ms),
    lastMs: row.last_ms === null ? null : Number(row.last_ms),
    nextMs: Number(row.next_ms),
    expression: row.expression,
  };
}

/** How many outbox entries this run has: exactly one, and never a second. */
async function countOutboxForRun(sql: Sql, localRunId: string): Promise<string> {
  const rows = await sql<{ outbox: string }[]>`
    SELECT count(*)::text AS outbox
    FROM hive_delivery_outbox
    WHERE local_run_id = ${localRunId}::uuid
  `;
  return rows[0]?.outbox ?? '';
}

/** How many entries anywhere in this world hold a status other than `waiting`. */
async function countNotWaiting(sql: Sql): Promise<string> {
  const rows = await sql<{ not_waiting: string }[]>`
    SELECT count(*)::text AS not_waiting
    FROM hive_delivery_outbox
    WHERE status <> 'waiting'
  `;
  return rows[0]?.not_waiting ?? '';
}

/** Every entry's `reason_detail`, so a case can show no detail names an address. */
async function allDetails(sql: Sql): Promise<readonly string[]> {
  const rows = await sql<{ detail: string | null }[]>`
    SELECT reason_detail AS detail
    FROM hive_delivery_outbox
    ORDER BY created_at, delivery_id
  `;
  return rows.map((row) => row.detail ?? '');
}

/** Waits until the entry reads `target` attempts, or fails naming what it read. */
async function waitForAttempts(
  sql: Sql,
  deliveryId: string,
  target: number,
  withinMs: number
): Promise<OutboxRow> {
  const deadline = Date.now() + withinMs;
  let row = await readRow(sql, deliveryId);
  while (row.attempts < target) {
    if (Date.now() > deadline) {
      throw new Error(
        `delivery ${deliveryId} still reads ${row.attempts} attempts after ${withinMs} ms; ${target} was expected`
      );
    }
    await sleep(250);
    row = await readRow(sql, deliveryId);
  }
  return row;
}

// ── the fixture: one finished run, committed through the product ─────────────

/** Commits one finished run through `createHiveRun` and `commitFinishedRun`. */
async function commitOne(sql: Sql, topic: string): Promise<Committed> {
  const localRunId = await createHiveRun(sql, { topic });
  const deliveryId = await commitFinishedRun(sql, { localRunId, report: reportFor(topic) });
  return { localRunId, deliveryId };
}

/**
 * `env.preview.vars.DOOR_URL` from the shipped `packages/archive/wrangler.jsonc`.
 *
 * The file is JSONC, so its line comments and trailing commas go before parsing —
 * the same read the archive's own door cases do. No address is hard-coded here.
 */
function previewDoorUrl(): string {
  const raw = readFileSync(join(process.cwd(), WRANGLER_CONFIG), 'utf8');
  const stripped = raw
    .split('\n')
    .filter((line) => !line.trimStart().startsWith('//'))
    .join('\n')
    .replace(/,(\s*[}\]])/g, '$1');
  const config = JSON.parse(stripped) as {
    readonly env?: Record<string, { readonly vars?: Record<string, unknown> }>;
  };
  const url = config.env?.[PREVIEW_ENV]?.vars?.DOOR_URL;
  if (typeof url !== 'string' || url === '') {
    throw new Error(`env.${PREVIEW_ENV}.vars.DOOR_URL is not in the shipped ${WRANGLER_CONFIG}`);
  }
  return url;
}

// ── AC-3: no cap, no drop, no failure ────────────────────────────────────────

/**
 * One entry, 5001 ticks, each with the clock at the time the entry itself stores.
 *
 * Every tick is a real attempt at the world's dead archive address, and every tick
 * must find exactly one entry due — which it does because this case runs first, so
 * its entry is the only one in the world.
 */
async function noCap(sql: Sql): Promise<number> {
  const committed = await commitOne(sql, TOPIC_NO_CAP);
  let attempted = 0;

  for (let tick = 1; tick <= NO_CAP_TICKS; tick += 1) {
    const row = await readRow(sql, committed.deliveryId);
    const at = new Date(Number(row.next_ms));
    const due = await runDeliveryTick(sql, () => at);
    if (due !== 1) {
      say({
        case: 'no-cap',
        kind: 'error',
        error: `tick ${tick} attempted ${due} entries; 1 was expected`,
        ...rowLine(row),
      });
      return 1;
    }
    attempted += 1;
    if (tick % 1000 === 0) {
      const progress = await readRow(sql, committed.deliveryId);
      say({
        case: 'no-cap',
        kind: 'progress',
        ticks: tick,
        attempts: progress.attempts,
        expression: progress.expression,
      });
    }
  }

  const final = await readRow(sql, committed.deliveryId);
  say({
    case: 'no-cap',
    kind: 'summary',
    attempted,
    outbox: await countOutboxForRun(sql, committed.localRunId),
    notWaiting: await countNotWaiting(sql),
    reportChars: reportFor(TOPIC_NO_CAP).length,
    ...rowLine(final),
  });
  return final.attempts === NO_CAP_TICKS ? 0 : 1;
}

// ── AC-4: what the door answers, and what a missing address reads as ─────────

/**
 * Three fresh entries, one tick each: the Access-protected production address, the
 * preview door read from the shipped config, and no address at all.
 *
 * Each commit is attempted and read back before the next commit is made, so no
 * earlier entry is due again (its next attempt is 30 s away) and each line is about
 * its own entry only.
 */
async function answerClasses(sql: Sql): Promise<number> {
  const cases: readonly {
    readonly which: string;
    readonly topic: string;
    readonly url: string | null;
  }[] = [
    { which: 'access', topic: TOPIC_ACCESS, url: ACCESS_ARCHIVE_URL },
    { which: 'preview', topic: TOPIC_PREVIEW, url: previewDoorUrl() },
    { which: 'unset', topic: TOPIC_UNSET, url: null },
  ];

  for (const one of cases) {
    const committed = await commitOne(sql, one.topic);
    if (one.url === null) {
      delete process.env.FULCRUM_ARCHIVE_URL;
    } else {
      process.env.FULCRUM_ARCHIVE_URL = one.url;
    }
    const startedMs = Date.now();
    const attempted = await runDeliveryTick(sql);
    const row = await readRow(sql, committed.deliveryId);
    say({
      case: 'answer-classes',
      kind: 'row',
      which: one.which,
      attempted,
      ms: Date.now() - startedMs,
      outbox: await countOutboxForRun(sql, committed.localRunId),
      ...rowLine(row),
    });
  }

  say({
    case: 'answer-classes',
    kind: 'summary',
    notWaiting: await countNotWaiting(sql),
    details: await allDetails(sql),
  });
  return 0;
}

// ── AC-1: the hive's own entry, on the host's real clock ─────────────────────

/**
 * The `hive.deliver` entry of the hive's allowlist, started exactly as `main.ts`
 * starts every entry: with the hive's connection and a real, started queue.
 *
 * The real clock is the default one — this case passes no clock at all — so the
 * first attempt is the 5-second tick's, and the second is the owner's 30 s wait.
 */
async function realClock(sql: Sql, databaseUrl: string): Promise<number> {
  const committed = await commitOne(sql, TOPIC_REAL_CLOCK);
  const job = HIVE_JOBS.find((entry) => entry.name === DELIVER_JOB);
  if (job === undefined) {
    say({
      case: 'real-clock',
      kind: 'error',
      error: `${DELIVER_JOB} is not in the hive's allowlist`,
      names: HIVE_JOBS.map((entry) => entry.name),
    });
    return 1;
  }

  const { default: PgBossClient } = await import('pg-boss');
  const boss = hiveQueue(
    new PgBossClient({
      connectionString: databaseUrl,
      application_name: 'fulcrum-hive-delivery-it',
    })
  );
  await boss.start();

  let first: OutboxRow | null = null;
  let second: OutboxRow | null = null;
  let stop: HiveJobStop | null = null;
  const startedMs = Date.now();
  try {
    stop = await job.start({ sql, boss });
    const deadline = Date.now() + REAL_CLOCK_WITHIN_MS;
    while (second === null && Date.now() <= deadline) {
      const row = await readRow(sql, committed.deliveryId);
      if (first === null && row.attempts >= 1) {
        first = row;
        say({
          case: 'real-clock',
          kind: 'first',
          observedAfterMs: Date.now() - startedMs,
          ...rowLine(row),
        });
      }
      if (row.attempts >= 2) {
        second = row;
        say({ case: 'real-clock', kind: 'second', ...rowLine(row) });
        break;
      }
      await sleep(500);
    }
  } finally {
    if (stop !== null) await stop.stop();
    await boss.stop({ graceful: false, timeout: 5_000 });
  }

  if (first === null || second === null) {
    say({
      case: 'real-clock',
      kind: 'error',
      error: `the ${DELIVER_JOB} entry did not reach two attempts within ${REAL_CLOCK_WITHIN_MS} ms`,
      first: first === null ? null : rowLine(first),
      second: second === null ? null : rowLine(second),
    });
    return 1;
  }

  say({
    case: 'real-clock',
    kind: 'summary',
    outbox: await countOutboxForRun(sql, committed.localRunId),
    notWaiting: await countNotWaiting(sql),
    firstGapMs: first.last_ms === null ? null : Number(first.last_ms) - Number(first.created_ms),
    secondGapMs: second.last_ms === null ? null : Number(second.last_ms) - Number(first.next_ms),
  });
  return second.attempts === 2 ? 0 : 1;
}

// ── AC-2: the whole schedule on a clock the driver sets ──────────────────────

/**
 * The loop, on its real 5 s tick, with a clock this program moves.
 *
 * The first attempt runs at the current time. For each attempt after it, the clock
 * stands one second before the stored `next_attempt_at` across two ticks (nothing
 * may be attempted), then at the stored time itself (the attempt lands). Every row
 * is printed with the clock reading that made it, so the test can hold the two equal.
 */
async function drivenClock(sql: Sql): Promise<number> {
  const committed = await commitOne(sql, TOPIC_DRIVEN_CLOCK);
  let driven = new Date();
  const loop = startDeliveryLoop({ sql, clock: () => driven });

  try {
    const first = await waitForAttempts(sql, committed.deliveryId, 1, ATTEMPT_WITHIN_MS);
    say({
      case: 'driven-clock',
      kind: 'row',
      attempt: 1,
      clockMs: driven.getTime(),
      ...rowLine(first),
    });

    for (let target = 2; target <= 7; target += 1) {
      const before = await readRow(sql, committed.deliveryId);
      const storedMs = Number(before.next_ms);

      driven = new Date(storedMs - 1_000);
      await sleep(TWO_TICKS_MS);
      const held = await readRow(sql, committed.deliveryId);
      say({
        case: 'driven-clock',
        kind: 'hold',
        attempt: before.attempts,
        storedMs,
        clockMs: driven.getTime(),
        attemptsBefore: before.attempts,
        attemptsAfter: held.attempts,
        expression: held.expression,
      });
      if (held.attempts !== before.attempts) {
        say({
          case: 'driven-clock',
          kind: 'error',
          error: `attempted while the clock stood 1000 ms before the stored next attempt time`,
        });
        return 1;
      }

      driven = new Date(storedMs);
      const after = await waitForAttempts(sql, committed.deliveryId, target, ATTEMPT_WITHIN_MS);
      say({
        case: 'driven-clock',
        kind: 'row',
        attempt: target,
        clockMs: driven.getTime(),
        ...rowLine(after),
      });
    }
  } finally {
    await loop.stop();
  }

  const final = await readRow(sql, committed.deliveryId);
  say({
    case: 'driven-clock',
    kind: 'summary',
    outbox: await countOutboxForRun(sql, committed.localRunId),
    notWaiting: await countNotWaiting(sql),
    ...rowLine(final),
  });
  return final.attempts === 7 ? 0 : 1;
}

/**
 * The second process of AC-2: a new connection, a new loop, and a clock that reads
 * the stored `next_attempt_at` — so the schedule the first process stored is the
 * schedule this one continues, with nothing of it kept in memory.
 */
async function resume(sql: Sql, deliveryId: string): Promise<number> {
  if (deliveryId === '') {
    say({ case: 'driven-resume', kind: 'error', error: 'driven-resume needs a delivery id' });
    return 2;
  }
  const before = await readRow(sql, deliveryId);
  const at = new Date(Number(before.next_ms));
  const loop = startDeliveryLoop({ sql, clock: () => at });

  try {
    const after = await waitForAttempts(sql, deliveryId, before.attempts + 1, ATTEMPT_WITHIN_MS);
    say({
      case: 'driven-resume',
      kind: 'row',
      fromAttempts: before.attempts,
      clockMs: at.getTime(),
      ...rowLine(after),
    });
    return 0;
  } finally {
    await loop.stop();
  }
}

async function main(): Promise<number> {
  const command = process.argv[2] ?? '';
  const databaseUrl = (process.env.DATABASE_URL ?? '').trim();
  if (databaseUrl === '') {
    say({ case: command, kind: 'error', error: 'DATABASE_URL is not set for the driver' });
    return 1;
  }

  const sql = createSql(databaseUrl);
  try {
    if (command === 'no-cap') return await noCap(sql);
    if (command === 'answer-classes') return await answerClasses(sql);
    if (command === 'real-clock') return await realClock(sql, databaseUrl);
    if (command === 'driven-clock') return await drivenClock(sql);
    if (command === 'driven-resume') return await resume(sql, process.argv[3] ?? '');
    say({
      case: command,
      kind: 'error',
      error: 'usage: no-cap | answer-classes | real-clock | driven-clock | driven-resume <id>',
    });
    return 2;
  } catch (error) {
    say({ case: command, kind: 'error', error: message(error) });
    return 1;
  } finally {
    await sql.end({ timeout: 5 });
  }
}

process.exitCode = await main();
