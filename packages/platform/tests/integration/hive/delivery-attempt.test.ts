/**
 * DLV-001 — a waiting delivery is retried at the archive door on the hive's own
 * clock, and every attempt no archive answers is recorded as ARCHIVE_UNREACHABLE.
 *
 * Four cases, all in ONE private hive world from HIVE-004 on the host named by
 * `HOLO_HIVE_HOST`, all driven by `delivery-driver.ts` under Bun on that host
 * against the world's own survivor database on the host's `fulcrum-hive-pg`:
 *
 * - `DLV001-no-cap-never-failed` (AC-3, first so its entry is the only one due):
 *   5001 real attempts, one entry, still `waiting`, `5001|1800`.
 * - `DLV001-answer-classes` (AC-4): the Access-protected production address (302,
 *   never followed), the preview door read from the shipped `wrangler.jsonc`
 *   (`KEY_UNKNOWN`), and an unset address (`ARCHIVE_DOOR_NOT_SET`).
 * - `DLV001-first-attempts-real-clock` (AC-1): the `hive.deliver` entry of
 *   `hive/jobs.ts` on the host's real clock, `1|30` then `2|60`.
 * - `DLV001-schedule-driven-clock` (AC-2): the whole owner's schedule on a clock
 *   the driver moves, no attempt early, and a second process resuming at `8|1800`.
 *
 * Entries are created only through `createHiveRun` and `commitFinishedRun`; no test
 * writes an outbox row, a reason, a count or a time by SQL. There is no mock fetch
 * and no local stand-in server: every attempt dials the real address.
 *
 * No skip: the suite fails closed, naming the setting, when `PLATFORM_IT` is not
 * `1` or `HOLO_HIVE_HOST` is unset.
 *
 *   PLATFORM_IT=1 HOLO_HIVE_HOST=<machine> \
 *     pnpm vitest run --project integration \
 *     packages/platform/tests/integration/hive/delivery-attempt.test.ts
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { type HostCall, openPrivateHive, type PrivateHive } from './harness/private-hive';

const PLATFORM_IT = process.env.PLATFORM_IT === '1';
const HOST = (process.env.HOLO_HIVE_HOST ?? '').trim();

/** The driver's path inside a release of the candidate tree. */
const DRIVER = 'packages/platform/tests/integration/hive/delivery-driver.ts';
/** One case's vitest timeout, and the ceiling the harness clamps a host call to. */
const CASE_TIMEOUT_MS = 600_000;
const HOST_TIMEOUT_S = 560;

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** Anything a `reason_detail` must never carry: an address, a host, a port, door text. */
const ADDRESS_LIKE =
  /holocrnlib|workers\.dev|cloudflareaccess|127\.0\.0\.1|localhost|https?:\/\/|:\d{2,}|matches no client|holo clients issue/i;

let world: PrivateHive | null = null;
let paths: { readonly home: string; readonly current: string; readonly hiveEnv: string } | null =
  null;

/** The world every case shares; a case that runs before it was opened fails by name. */
function hive(): PrivateHive {
  if (world === null) throw new Error('the private hive world was never opened');
  return world;
}

/** The world's home and release, spelled absolutely for a host argv. */
function release(): { readonly home: string; readonly current: string; readonly hiveEnv: string } {
  if (paths !== null) return paths;
  const read = hive().hostExec('printf %s "$HOME"');
  expect(read.status, `reading the host account's home: ${read.stderr}`).toBe(0);
  const home = `${read.stdout.trim()}/fulcrum-it/${hive().runId}`;
  paths = { home, current: `${home}/current`, hiveEnv: `${home}/hive.env` };
  return paths;
}

/** One shell word from any value: single quotes around it, inner quotes escaped. */
function quote(value: string): string {
  return `'${value.split("'").join(`'\\''`)}'`;
}

/**
 * Runs one `delivery-driver.ts` case on the host, from the release, with the
 * world's home and `hive.env` exported — exactly as a host-side hive verb runs.
 */
function drive(argv: readonly string[], timeoutS = HOST_TIMEOUT_S): HostCall {
  const { home, current, hiveEnv } = release();
  const script = [
    'set -a',
    `. ${quote(hiveEnv)}`,
    'set +a',
    `export HOLO_HIVE_HOME=${quote(home)}`,
    `cd ${quote(current)} || exit 1`,
    `bun ${quote(`${current}/${DRIVER}`)} ${argv.join(' ')}`,
  ].join('\n');
  return hive().hostExec(script, { timeoutS });
}

// ── the driver's lines, read as data ────────────────────────────────────────

/** Every JSON object the driver printed, in order. */
function lines(call: HostCall): readonly Record<string, unknown>[] {
  const parsed: Record<string, unknown>[] = [];
  for (const raw of call.stdout.split('\n')) {
    const trimmed = raw.trim();
    if (!trimmed.startsWith('{')) continue;
    parsed.push(JSON.parse(trimmed) as Record<string, unknown>);
  }
  return parsed;
}

/** The one line of `kind`; fails, printing every line, when there is not exactly one. */
function oneOf(parsed: readonly Record<string, unknown>[], kind: string): Record<string, unknown> {
  const matching = parsed.filter((line) => line.kind === kind);
  expect(
    matching.length,
    `the driver printed ${matching.length} lines of kind "${kind}": ${JSON.stringify(parsed)}`
  ).toBe(1);
  return matching[0] ?? {};
}

/** Every line of `kind`, in order. */
function allOf(
  parsed: readonly Record<string, unknown>[],
  kind: string
): readonly Record<string, unknown>[] {
  return parsed.filter((line) => line.kind === kind);
}

function asText(line: Record<string, unknown>, field: string): string {
  const value = line[field];
  expect(typeof value, `"${field}" on ${JSON.stringify(line)} is text`).toBe('string');
  return typeof value === 'string' ? value : '';
}

function asNumber(line: Record<string, unknown>, field: string): number {
  const value = line[field];
  expect(typeof value, `"${field}" on ${JSON.stringify(line)} is a number`).toBe('number');
  return typeof value === 'number' ? value : Number.NaN;
}

/** Gate step 11's expression for one delivery, read the way the gate reads it. */
function gate11(deliveryId: string): string {
  const read = hive().hostPsql(
    [
      "select attempts || '|' ||",
      '(round(extract(epoch from (next_attempt_at - last_attempt_at)))::int)::text',
      'from hive_delivery_outbox',
      `where delivery_id = '${deliveryId}'::uuid`,
    ].join(' ')
  );
  expect(read.status, `reading gate step 11's expression: ${read.stderr}`).toBe(0);
  return read.stdout.trim();
}

/** One entry's status, reason, detail and attempt count, read back through psql. */
function entry(deliveryId: string): string {
  const read = hive().hostPsql(
    [
      "select status || '|' || coalesce(reason, '') || '|' ||",
      "coalesce(reason_detail, '') || '|' || attempts::text",
      'from hive_delivery_outbox',
      `where delivery_id = '${deliveryId}'::uuid`,
    ].join(' ')
  );
  expect(read.status, `reading the entry: ${read.stderr}`).toBe(0);
  return read.stdout.trim();
}

/** How many outbox entries the run that minted `localRunId` has. */
function outboxForRun(localRunId: string): string {
  const read = hive().hostPsql(
    [
      'select count(*)::text from hive_delivery_outbox',
      `where local_run_id = '${localRunId}'::uuid`,
    ].join(' ')
  );
  expect(read.status, `counting the run's outbox entries: ${read.stderr}`).toBe(0);
  return read.stdout.trim();
}

describe('DLV-001 — a waiting delivery is retried at the archive door on the hive clock', () => {
  beforeAll(() => {
    if (!PLATFORM_IT) {
      throw new Error(
        'PLATFORM_IT is not 1: these cases commit real runs, drive the real delivery tick and dial real archive addresses in a private hive world, and never skip.'
      );
    }
    if (HOST === '') {
      throw new Error(
        'HOLO_HIVE_HOST is not set: name the hive host (its Herdr machine name, or `local`) so the cases can reach it.'
      );
    }
    world = openPrivateHive({ seed: false });
  }, 1_800_000);

  afterAll(() => {
    if (world === null) return;
    try {
      world.close();
    } catch (error) {
      expect.fail(
        `the private hive world was left behind: ${error instanceof Error ? error.message : String(error)}`
      );
    }
  }, 900_000);

  it(
    'DLV001-no-cap-never-failed — 5001 real attempts leave one entry waiting under its own id, reading 5001|1800',
    () => {
      const run = drive(['no-cap']);
      expect(run.status, `the driver said (stdout): ${run.stdout}${run.stderr}`).toBe(0);

      const parsed = lines(run);
      const summary = oneOf(parsed, 'summary');

      const deliveryId = asText(summary, 'deliveryId');
      const localRunId = asText(summary, 'localRunId');
      expect(deliveryId).toMatch(UUID_PATTERN);
      expect(localRunId).toMatch(UUID_PATTERN);

      // ── TC-8: still `waiting` after 5001 attempts at a dead address ──
      expect(asText(summary, 'status')).toBe('waiting');
      expect(asText(summary, 'reason')).toBe('ARCHIVE_UNREACHABLE');
      expect(asText(summary, 'reasonDetail')).toBe('connection refused');
      expect(asNumber(summary, 'attempts')).toBe(5001);

      // ── TC-9: gate step 11's expression is 5001|1800 ──
      expect(asText(summary, 'expression')).toBe('5001|1800');
      expect(entry(deliveryId)).toBe('waiting|ARCHIVE_UNREACHABLE|connection refused|5001');
      expect(gate11(deliveryId)).toBe('5001|1800');

      // ── no cap, no drop, no failure anywhere ──
      expect(asNumber(summary, 'attempted')).toBe(5001);
      expect(asText(summary, 'notWaiting')).toBe('0');
      expect(asText(summary, 'outbox')).toBe('1');
      expect(outboxForRun(localRunId)).toBe('1');
      expect(asNumber(summary, 'reportChars')).toBeGreaterThan(2_000);

      // The progress lines show the count climbing, attempt by attempt.
      const progress = allOf(parsed, 'progress');
      expect(progress.length).toBe(5);
      expect(progress.map((line) => asNumber(line, 'attempts'))).toEqual([
        1000, 2000, 3000, 4000, 5000,
      ]);

      process.stdout.write(
        `DLV001 observation ${JSON.stringify({ case: 'no-cap', ...summary })}\n`
      );
    },
    CASE_TIMEOUT_MS
  );

  it(
    'DLV001-answer-classes — a redirect is never followed, the door’s own refusal keeps its code, and a missing address is named',
    () => {
      const run = drive(['answer-classes']);
      expect(run.status, `the driver said (stdout): ${run.stdout}${run.stderr}`).toBe(0);

      const parsed = lines(run);
      const rows = allOf(parsed, 'row');
      expect(rows.length, `the driver printed: ${JSON.stringify(parsed)}`).toBe(3);

      const byWhich = (which: string): Record<string, unknown> => {
        const matching = rows.filter((line) => line.which === which);
        expect(matching.length, `the "${which}" case printed ${matching.length} rows`).toBe(1);
        return matching[0] ?? {};
      };

      // ── TC-10: the Access login's 302 is ARCHIVE_UNREACHABLE, never followed ──
      const access = byWhich('access');
      expect(asNumber(access, 'attempted')).toBe(1);
      expect(asText(access, 'status')).toBe('waiting');
      expect(asText(access, 'reason')).toBe('ARCHIVE_UNREACHABLE');
      expect(asText(access, 'reasonDetail')).toBe('HTTP 302 redirect, not followed');
      expect(asNumber(access, 'attempts')).toBe(1);
      expect(asText(access, 'expression')).toBe('1|30');
      expect(asText(access, 'outbox')).toBe('1');

      // ── TC-11: the preview door's own refusal keeps its code ──
      const preview = byWhich('preview');
      expect(asNumber(preview, 'attempted')).toBe(1);
      expect(asText(preview, 'status')).toBe('waiting');
      expect(asText(preview, 'reason')).toBe('KEY_UNKNOWN');
      expect(asText(preview, 'reasonDetail')).toBe('HTTP 401 from the archive door');
      expect(asNumber(preview, 'attempts')).toBe(1);
      expect(asText(preview, 'expression')).toBe('1|30');
      expect(asText(preview, 'outbox')).toBe('1');

      // ── TC-12: no address at all is named, never attempted ──
      const unset = byWhich('unset');
      expect(asNumber(unset, 'attempted')).toBe(1);
      expect(asText(unset, 'status')).toBe('waiting');
      expect(asText(unset, 'reason')).toBe('ARCHIVE_DOOR_NOT_SET');
      expect(asText(unset, 'reasonDetail')).toBe('FULCRUM_ARCHIVE_URL is not set');
      expect(asNumber(unset, 'attempts')).toBe(1);
      expect(asText(unset, 'expression')).toBe('1|30');
      expect(asText(unset, 'outbox')).toBe('1');
      expect(asText(unset, 'reasonDetail')).not.toBe(asText(access, 'reasonDetail'));

      for (const row of rows) {
        const deliveryId = asText(row, 'deliveryId');
        const localRunId = asText(row, 'localRunId');
        expect(deliveryId).toMatch(UUID_PATTERN);
        expect(entry(deliveryId)).toBe(
          `waiting|${asText(row, 'reason')}|${asText(row, 'reasonDetail')}|1`
        );
        expect(gate11(deliveryId)).toBe('1|30');
        expect(outboxForRun(localRunId)).toBe('1');
      }

      // ── TC-13: no reason_detail carries an address, a host, a port or door text ──
      const summary = oneOf(parsed, 'summary');
      const details = summary.details;
      expect(Array.isArray(details), `the driver's details: ${JSON.stringify(details)}`).toBe(true);
      const readable = Array.isArray(details) ? (details as unknown[]) : [];
      expect(readable.length).toBeGreaterThanOrEqual(3);
      for (const detail of readable) {
        expect(typeof detail, `a detail is text: ${JSON.stringify(detail)}`).toBe('string');
        expect(String(detail)).not.toMatch(ADDRESS_LIKE);
      }
      for (const row of rows) {
        expect(asText(row, 'reasonDetail')).not.toMatch(ADDRESS_LIKE);
      }
      expect(asText(summary, 'notWaiting')).toBe('0');

      process.stdout.write(
        `DLV001 observation ${JSON.stringify({ case: 'answer-classes', rows: rows.map((row) => ({ which: row.which, reason: row.reason, reasonDetail: row.reasonDetail, expression: row.expression, deliveryId: row.deliveryId })) })}\n`
      );
    },
    CASE_TIMEOUT_MS
  );

  it(
    'DLV001-first-attempts-real-clock — the hive.deliver entry attempts within 30 s on the real clock, reads 1|30 and then 2|60 under the same id',
    () => {
      const run = drive(['real-clock'], 400);
      expect(run.status, `the driver said (stdout): ${run.stdout}${run.stderr}`).toBe(0);

      const parsed = lines(run);
      const first = oneOf(parsed, 'first');
      const second = oneOf(parsed, 'second');
      const summary = oneOf(parsed, 'summary');

      const deliveryId = asText(first, 'deliveryId');
      const localRunId = asText(first, 'localRunId');
      expect(deliveryId).toMatch(UUID_PATTERN);

      // ── TC-1: the 1st attempt is no more than 30 s after the commit ──
      const firstGapMs = asNumber(first, 'lastMs') - asNumber(first, 'createdMs');
      expect(firstGapMs).toBeGreaterThanOrEqual(0);
      expect(
        firstGapMs,
        `the 1st attempt came ${firstGapMs} ms after the entry's created_at`
      ).toBeLessThanOrEqual(30_000);

      // ── TC-2 and TC-3: ARCHIVE_UNREACHABLE, and gate step 11 reads 1|30 ──
      expect(asNumber(first, 'attempts')).toBe(1);
      expect(asText(first, 'status')).toBe('waiting');
      expect(asText(first, 'reason')).toBe('ARCHIVE_UNREACHABLE');
      expect(asText(first, 'reasonDetail')).toBe('connection refused');
      expect(asText(first, 'expression')).toBe('1|30');
      expect(gate11(deliveryId)).toBe('2|60');

      // ── TC-4: the 2nd attempt lands no earlier than the stored time, then 2|60 ──
      expect(asNumber(second, 'attempts')).toBe(2);
      expect(asText(second, 'deliveryId')).toBe(deliveryId);
      expect(asText(second, 'localRunId')).toBe(localRunId);
      expect(asText(second, 'status')).toBe('waiting');
      expect(asText(second, 'reason')).toBe('ARCHIVE_UNREACHABLE');
      expect(asText(second, 'reasonDetail')).toBe('connection refused');
      expect(asText(second, 'expression')).toBe('2|60');
      expect(asNumber(second, 'lastMs')).toBeGreaterThanOrEqual(asNumber(first, 'nextMs'));
      expect(entry(deliveryId)).toBe('waiting|ARCHIVE_UNREACHABLE|connection refused|2');

      // ── one unchanged delivery id, one outbox entry for the run ──
      expect(asText(summary, 'outbox')).toBe('1');
      expect(asText(summary, 'notWaiting')).toBe('0');
      expect(outboxForRun(localRunId)).toBe('1');
      expect(asNumber(summary, 'firstGapMs')).toBe(firstGapMs);
      expect(asNumber(summary, 'secondGapMs')).toBeGreaterThanOrEqual(0);

      process.stdout.write(
        `DLV001 observation ${JSON.stringify({ case: 'real-clock', deliveryId, firstGapMs, first, second })}\n`
      );
    },
    CASE_TIMEOUT_MS
  );

  it(
    'DLV001-schedule-driven-clock — the whole owner schedule reads 1|30 to 7|1800 on a driven clock, never early, and a new process resumes at 8|1800',
    () => {
      const run = drive(['driven-clock']);
      expect(run.status, `the driver said (stdout): ${run.stdout}${run.stderr}`).toBe(0);

      const parsed = lines(run);
      const rows = allOf(parsed, 'row');
      expect(rows.length, `the driver printed: ${JSON.stringify(parsed)}`).toBe(7);

      const deliveryId = asText(rows[0] ?? {}, 'deliveryId');
      const localRunId = asText(rows[0] ?? {}, 'localRunId');
      expect(deliveryId).toMatch(UUID_PATTERN);

      // ── the reads, attempt by attempt: 1|30, 2|60, 3|120, 4|300, 5|900, 6|1800, 7|1800 ──
      expect(rows.map((row) => asText(row, 'expression'))).toEqual([
        '1|30',
        '2|60',
        '3|120',
        '4|300',
        '5|900',
        '6|1800',
        '7|1800',
      ]);

      rows.forEach((row, index) => {
        const attempt = index + 1;
        expect(asNumber(row, 'attempts')).toBe(attempt);
        expect(asText(row, 'deliveryId')).toBe(deliveryId);
        expect(asText(row, 'localRunId')).toBe(localRunId);
        expect(asText(row, 'status')).toBe('waiting');
        expect(asText(row, 'reason')).toBe('ARCHIVE_UNREACHABLE');
        expect(asText(row, 'reasonDetail')).toBe('connection refused');
        // `last_attempt_at` is the clock reading that made the attempt, exactly.
        expect(asNumber(row, 'lastMs')).toBe(asNumber(row, 'clockMs'));
      });

      // ── TC-5: the 6th attempt reads 6|1800 — the schedule stopped growing ──
      expect(asText(rows[5] ?? {}, 'expression')).toBe('6|1800');

      // ── TC-6: no attempt while the clock stands 1 s before the stored time ──
      const holds = allOf(parsed, 'hold');
      expect(holds.length, `the driver printed: ${JSON.stringify(parsed)}`).toBe(6);
      for (const hold of holds) {
        expect(asNumber(hold, 'attemptsAfter'), `hold: ${JSON.stringify(hold)}`).toBe(
          asNumber(hold, 'attemptsBefore')
        );
        expect(asNumber(hold, 'clockMs')).toBe(asNumber(hold, 'storedMs') - 1_000);
      }

      // ── the entry on the host, before the second process ──
      expect(gate11(deliveryId)).toBe('7|1800');
      expect(asText(oneOf(parsed, 'summary'), 'outbox')).toBe('1');

      // ── TC-7: a new Bun process on a new connection resumes at 8|1800 ──
      const resumed = drive(['driven-resume', deliveryId]);
      expect(resumed.status, `the resume said: ${resumed.stdout}${resumed.stderr}`).toBe(0);
      const resumeRow = oneOf(lines(resumed), 'row');
      expect(asNumber(resumeRow, 'fromAttempts')).toBe(7);
      expect(asNumber(resumeRow, 'attempts')).toBe(8);
      expect(asText(resumeRow, 'expression')).toBe('8|1800');
      expect(asText(resumeRow, 'deliveryId')).toBe(deliveryId);
      expect(asText(resumeRow, 'status')).toBe('waiting');
      expect(asText(resumeRow, 'reason')).toBe('ARCHIVE_UNREACHABLE');
      expect(asText(resumeRow, 'reasonDetail')).toBe('connection refused');
      expect(asNumber(resumeRow, 'lastMs')).toBe(asNumber(resumeRow, 'clockMs'));

      expect(gate11(deliveryId)).toBe('8|1800');
      expect(entry(deliveryId)).toBe('waiting|ARCHIVE_UNREACHABLE|connection refused|8');
      expect(outboxForRun(localRunId)).toBe('1');

      process.stdout.write(
        `DLV001 observation ${JSON.stringify({
          case: 'driven-clock',
          deliveryId,
          reads: rows.map((row) => asText(row, 'expression')),
          holds: holds.map((hold) => ({
            storedMs: hold.storedMs,
            clockMs: hold.clockMs,
            attempts: hold.attemptsAfter,
          })),
          resumed: asText(resumeRow, 'expression'),
        })}\n`
      );
    },
    CASE_TIMEOUT_MS
  );
});
