/**
 * J-CLIENT-ACCESS — one operator, one terminal, one running door: issue a
 * Fulcrum-scoped key that is shown once, use it, read its real last-used time
 * and plain-word scopes in the list, revoke that one client, watch its very next
 * call refused by name while the other client still gets in, and read the
 * revoked date in the list.
 *
 * This is reference flow 4 of `11-e2e-testing.md` and CAP-KEY-01's proof, so the
 * whole arc runs in ONE test, on ONE door, with no restart between the beats:
 *
 * - `createLocalArchive()` migrates a run-scoped local D1 with the package's own
 *   `0001_door_v1.sql`.
 * - `startDoor({ persistTo })` boots the package's own Worker with the real
 *   `wrangler dev` on exactly that directory and keeps it running from the first
 *   issue to the last assertion. A restart between beats would let a boot-time
 *   read pass for a per-request read, which is the failure this journey exists
 *   to catch.
 * - `holo()` runs the same `bin/holo` an operator runs, as a child process from
 *   the OS temp directory, for both issues, both lists and the revoke. No row is
 *   ever written, changed or deleted by SQL here: every client row this test
 *   reads was created by `holo clients issue` and ended by `holo clients revoke`.
 * - The door's three answers are read from the response workerd produced, and
 *   the elapsed milliseconds are measured between the revoke command's exit and
 *   the arrival of the 401 — not between two laptop clocks.
 * - LAST USED and both dates are compared against the UTC clock this test reads
 *   itself, so a static table or a canned date cannot pass.
 *
 * The artifact (`human-flows.json`'s declared path for this journey) is written
 * from what the run observed, and only when the whole arc was observed. It
 * carries no secret: only counts, statuses, the printed table and the stored
 * columns.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createLocalArchive, rawPost, startDoor } from '../harness/door-harness';
import { d1Rows, holo } from '../harness/holo-cli';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(HERE, '../../../..');
const ARTIFACT_PATH = path.join(
  REPO_ROOT,
  '.tmp',
  'sprint-01-a-named-key-opens-the-cloud-door-and-dies-alone',
  'e2e-evidence',
  'J-CLIENT-ACCESS.json'
);

/** The two clients the journey issues, named as the scenario names them. */
const FULCRUM = 'journey-fulcrum';
const READER = 'journey-reader';

/** The bound the criterion states: the replay is refused inside a minute. */
const BOUND_MS = 60_000;

/** The window the criterion states for LAST USED against the call's own clock. */
const LAST_USED_WINDOW_MS = 120_000;

/** The one request gate step 28 sends: an MCP `tools/list` over the door. */
const TOOLS_LIST_BODY = { jsonrpc: '2.0', id: 1, method: 'tools/list' } as const;

/** The start state's own record: the archive holds no client at all. */
const CLIENT_COUNT = 'SELECT name FROM client_keys';

/** The columns the journey reads back, to prove what the door and CLI really wrote. */
const CLIENT_ROWS = 'SELECT name, last_used_at, revoked_at FROM client_keys ORDER BY name';

/** Every raw scope name: none of these may reach the operator's terminal. */
const RAW_SCOPES = ['archive:read', 'research:operate'] as const;

/** Only the non-empty lines: a trailing newline is not a line of output. */
function lines(stdout: string): string[] {
  return stdout.split('\n').filter((line) => line !== '');
}

/** Every `secret:` line the issue printed: the criterion counts them. */
function secretLines(stdout: string): string[] {
  return lines(stdout).filter((line) => line.startsWith('secret: holo_'));
}

/** The one `secret:` line, asserted unique before it is read. */
function secretFrom(stdout: string): string {
  const secrets = secretLines(stdout);
  expect(secrets, `expected exactly one secret line in:\n${stdout}`).toHaveLength(1);
  return (secrets[0] as string).slice('secret: '.length).trim();
}

/** The UTC day of one instant, read from this test's own clock. */
function utcDayOf(instant: number): string {
  return new Date(instant).toISOString().slice(0, 10);
}

/**
 * The instant a stored timestamp names.
 *
 * The value D1 holds is already UTC (`strftime('%Y-%m-%dT%H:%M:%fZ', 'now')`),
 * so it is read as UTC. `null` means the value names no date at all — a failure
 * for a used key, and the expected answer for one no caller has used.
 */
function instantOf(raw: unknown): number | null {
  if (raw === null || raw === undefined || raw === '') return null;
  const text = String(raw);
  const match = /^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2})/.exec(text);
  if (match === null) {
    throw new Error(`D1 holds a time that is not an ISO-8601 UTC stamp: ${text}`);
  }
  return Date.parse(`${match[1]}T${match[2]}:00.000Z`);
}

/** The instant a `YYYY-MM-DD HH:MM UTC` LAST USED cell names; `null` for `never`. */
function lastUsedInstant(cell: string): number | null {
  const match = /^(\d{4}-\d{2}-\d{2}) (\d{2}:\d{2}) UTC$/.exec(cell);
  if (match === null) return null;
  return Date.parse(`${match[1]}T${match[2]}:00.000Z`);
}

/**
 * One table line cut at every run of two or more spaces. Padding — not a fixed
 * slice — separates the cells, so a cell holding a single space (`LAST USED`,
 * `read, deliver research`) survives the cut intact.
 */
function cells(line: string): string[] {
  const trimmed = line.trimEnd();
  if (trimmed === '') return [];
  return trimmed.split(/ {2,}/);
}

/** The header and the client rows of one `list` run. */
interface Table {
  readonly door: string;
  readonly header: string;
  readonly rows: ReadonlyArray<{ readonly cells: string[]; readonly line: string }>;
}

/** Reads the observed table. Nothing is invented: a missing line stays missing. */
function tableOf(stdout: string): Table {
  const all = lines(stdout);
  const headerIndex = all.findIndex((line) => line.startsWith('NAME'));
  expect(headerIndex, `list printed no header in:\n${stdout}`).toBeGreaterThanOrEqual(0);
  const header = all[headerIndex] as string;
  const rows = all.slice(headerIndex + 1).map((line) => ({ cells: cells(line), line }));
  return { door: all[0] ?? '', header, rows };
}

/** The row named `name`, asserted unique. */
function rowFor(table: Table, name: string): string[] {
  const matches = table.rows.filter((row) => row.cells[0] === name);
  expect(
    matches,
    `expected exactly one ${name} row in:\n${table.rows.map((row) => row.line).join('\n')}`
  ).toHaveLength(1);
  return (matches[0] as { cells: string[] }).cells;
}

/** A row cell, padded with `''` so a missing trailing column reads as empty. */
function cellAt(row: readonly string[], index: number): string {
  return row[index] ?? '';
}

/** The JSON-RPC answer to the one `tools/list` request, whichever framing carried it. */
interface JsonRpcAnswer {
  readonly result?: { readonly tools?: unknown };
}

/**
 * Reads the answer the door produced. An admitted `tools/list` may arrive as one
 * JSON body or as a `data:` line of a stream, so both are read and neither is
 * invented: a body that carries no `tools` array fails the caller's assertion.
 */
function jsonRpcOf(text: string): JsonRpcAnswer | undefined {
  const trimmed = text.trim();
  if (trimmed.startsWith('{')) return JSON.parse(trimmed) as JsonRpcAnswer;
  for (const line of trimmed.split('\n')) {
    if (!line.startsWith('data:')) continue;
    const parsed = JSON.parse(line.slice('data:'.length).trim()) as {
      id?: unknown;
      result?: { tools?: unknown };
    };
    if (parsed.id === 1) return parsed;
  }
  return undefined;
}

/** What the run really observed. `null` means nothing was captured. */
interface Captured {
  start: {
    clientRows: number;
    anonymousStatus: number;
    anonymousBody: unknown;
  } | null;
  issues: {
    fulcrum: { exit: number; secretLines: number };
    reader: { exit: number; secretLines: number };
  } | null;
  firstCall: { status: number; tools: number } | null;
  firstList: { exit: number; door: string; header: string; rows: readonly string[][] } | null;
  revoke: { exit: number; stdout: string; stderr: string; day: string } | null;
  replay: { status: number; elapsedMs: number; body: unknown } | null;
  readerCall: { status: number; elapsedMs: number } | null;
  secondList: { exit: number; header: string; rows: readonly string[][] } | null;
  storedRows: readonly Record<string, unknown>[] | null;
  finished: boolean;
}

const captured: Captured = {
  start: null,
  issues: null,
  firstCall: null,
  firstList: null,
  revoke: null,
  replay: null,
  readerCall: null,
  secondList: null,
  storedRows: null,
  finished: false,
};

afterAll(() => {
  if (!captured.finished) return;

  const artifact = {
    task: 'DOOR-017',
    flow: 'J-CLIENT-ACCESS',
    phase: 'post-integration',
    uc_refs: ['UC-CLIENT-01'],
    captured_at: new Date().toISOString(),
    surface:
      'the real bin/holo (bun) + the real wrangler + the archive Worker on wrangler dev, one run-scoped local D1, no door restart between calls',
    route: `http://127.0.0.1:<dev.port>/mcp (wrangler.jsonc dev.port)`,
    start_state: captured.start,
    issues: captured.issues,
    first_call: captured.firstCall,
    list_before_revoke: captured.firstList,
    revoke: captured.revoke,
    replay: captured.replay,
    reader_call: captured.readerCall,
    list_after_revoke: captured.secondList,
    stored_rows: captured.storedRows,
    bound_ms: BOUND_MS,
    blocks: ['J-CLIENT-ACCESS'],
  };

  const serialized = `${JSON.stringify(artifact, null, 2)}\n`;
  mkdirSync(path.dirname(ARTIFACT_PATH), { recursive: true });
  writeFileSync(ARTIFACT_PATH, serialized);
  console.log(`[DOOR-017] artifact written — ${path.relative(REPO_ROOT, ARTIFACT_PATH)}`);
});

describe('J-CLIENT-ACCESS', () => {
  let archive: Awaited<ReturnType<typeof createLocalArchive>> | undefined;
  let door: Awaited<ReturnType<typeof startDoor>> | undefined;

  beforeAll(async () => {
    archive = await createLocalArchive();
    door = await startDoor({ persistTo: archive.persistTo });
  });

  afterAll(async () => {
    await door?.stop();
    archive?.dispose();
  });

  it('J-CLIENT-ACCESS issues, uses, lists, revokes and refuses one client on one running door', {
    timeout: 240_000,
  }, async () => {
    expect(door, 'the door booted').toBeDefined();
    const running = door as NonNullable<typeof door>;
    const state = archive as NonNullable<typeof archive>;

    // ── the start state the fixture records: no client, and no key admitted ──
    const startRows = d1Rows(state.persistTo, CLIENT_COUNT);
    expect(startRows, 'client_keys holds 0 rows before the journey').toHaveLength(0);

    const anonymous = await rawPost(running.url, null, TOOLS_LIST_BODY);
    captured.start = {
      clientRows: startRows.length,
      anonymousStatus: anonymous.status,
      anonymousBody: anonymous.body,
    };
    console.log(`[DOOR-017] start -> 0 clients, keyless tools/list ${anonymous.status}`);
    expect(anonymous.status, 'a tools/list with no key is refused').toBe(401);

    // ── beat 1: the operator issues both clients, each secret shown once ──
    const fulcrumIssue = holo(
      ['clients', 'issue', FULCRUM, '--scopes', 'archive:read,research:operate', '--local'],
      { persistTo: state.persistTo }
    );
    const readerIssue = holo(['clients', 'issue', READER, '--scopes', 'archive:read', '--local'], {
      persistTo: state.persistTo,
    });
    captured.issues = {
      fulcrum: { exit: fulcrumIssue.status, secretLines: secretLines(fulcrumIssue.stdout).length },
      reader: { exit: readerIssue.status, secretLines: secretLines(readerIssue.stdout).length },
    };
    console.log(
      `[DOOR-017] issue -> ${FULCRUM} exit ${fulcrumIssue.status}, ` +
        `${READER} exit ${readerIssue.status}`
    );

    expect(fulcrumIssue.stderr, `holo clients issue ${FULCRUM} wrote to stderr`).toBe('');
    expect(fulcrumIssue.status, `holo clients issue ${FULCRUM} failed`).toBe(0);
    expect(
      secretLines(fulcrumIssue.stdout),
      `the ${FULCRUM} issue prints exactly 1 secret line`
    ).toHaveLength(1);
    expect(readerIssue.stderr, `holo clients issue ${READER} wrote to stderr`).toBe('');
    expect(readerIssue.status, `holo clients issue ${READER} failed`).toBe(0);
    expect(
      secretLines(readerIssue.stdout),
      `the ${READER} issue prints exactly 1 secret line`
    ).toHaveLength(1);

    const fulcrumSecret = secretFrom(fulcrumIssue.stdout);
    const readerSecret = secretFrom(readerIssue.stdout);

    // ── beat 2: one admitted door call with the Fulcrum key ──
    // The clock is read just before the call, so LAST USED is compared against
    // the moment the door really stamped it — never against a value the door
    // printed back.
    const callAt = Date.now();
    const admitted = await rawPost(running.url, fulcrumSecret, TOOLS_LIST_BODY);
    const answer = jsonRpcOf(admitted.text);
    captured.firstCall = {
      status: admitted.status,
      tools: Array.isArray(answer?.result?.tools)
        ? (answer?.result?.tools as unknown[]).length
        : -1,
    };
    console.log(`[DOOR-017] first call -> ${admitted.status}`);

    expect(admitted.status, `the first ${FULCRUM} call gets HTTP 200`).toBe(200);
    expect(
      Array.isArray(answer?.result?.tools),
      'the admitted answer carries a tools array, not a length'
    ).toBe(true);

    // ── beat 3: the first list shows the real last-used time ──
    const firstList = holo(['clients', 'list', '--local'], { persistTo: state.persistTo });
    expect(firstList.stderr, 'list writes nothing to stderr').toBe('');
    expect(firstList.status, 'list exits 0').toBe(0);
    console.log(`[DOOR-017] list (before revoke) ->\n${firstList.stdout}`);

    const before = tableOf(firstList.stdout);
    captured.firstList = {
      exit: firstList.status,
      door: before.door,
      header: before.header,
      rows: before.rows.map((row) => row.cells),
    };
    expect(before.header).toMatch(/^NAME {2,}MAY {2,}LAST USED {2,}KEY {2,}REVOKED$/);
    expect(before.door, 'the list names the door it read').toMatch(/^door: \S+/);
    expect(before.rows, 'the table is not empty: both clients are rows').toHaveLength(2);

    const fulcrumRow = rowFor(before, FULCRUM);
    const readerRow = rowFor(before, READER);
    expect(cellAt(fulcrumRow, 1), 'the Fulcrum row words its scopes in plain words').toBe(
      'read, deliver research'
    );

    const usedCell = cellAt(fulcrumRow, 2);
    const usedAt = lastUsedInstant(usedCell);
    expect(usedCell, `LAST USED on ${FULCRUM} is never after a real call`).not.toBe('never');
    expect(usedAt, `LAST USED on ${FULCRUM} is a UTC minute: ${usedCell}`).not.toBeNull();
    expect(
      Math.abs((usedAt as number) - callAt),
      `LAST USED on ${FULCRUM} (${usedCell}) is within 2 minutes of its call`
    ).toBeLessThan(LAST_USED_WINDOW_MS);
    expect(cellAt(readerRow, 2), `LAST USED on ${READER} is never before it is used`).toBe('never');
    expect(cellAt(fulcrumRow, 4), `${FULCRUM} shows no revoked date yet`).toBe('');

    // ── beat 4: the operator ends that one client's access ──
    const revoke = holo(['clients', 'revoke', FULCRUM, '--local'], {
      persistTo: state.persistTo,
    });
    const revokeExitedAt = Date.now();
    const revokeDay = utcDayOf(revokeExitedAt);
    captured.revoke = {
      exit: revoke.status,
      stdout: revoke.stdout,
      stderr: revoke.stderr,
      day: revokeDay,
    };
    console.log(`[DOOR-017] revoke -> exit ${revoke.status} ${revoke.stdout.trim()}`);

    expect(revoke.stderr, 'revoke writes nothing to stderr for a known client').toBe('');
    expect(revoke.status, 'revoke exits 0 for a known client').toBe(0);
    expect(lines(revoke.stdout), 'revoke prints the stored current UTC date').toEqual([
      `revoked ${FULCRUM} ${revokeDay} UTC`,
    ]);

    // ── beat 5: at once, with no door restart, replay then admit the other ──
    const replay = await rawPost(running.url, fulcrumSecret, TOOLS_LIST_BODY);
    const replayAt = Date.now();
    const refusal = replay.body as { code?: unknown; message?: unknown } | null;
    captured.replay = {
      status: replay.status,
      elapsedMs: replayAt - revokeExitedAt,
      body: replay.body,
    };
    console.log(
      `[DOOR-017] replay -> ${replay.status} in ${replayAt - revokeExitedAt}ms ` +
        `${JSON.stringify(replay.body)}`
    );

    expect(replay.status, `the replay of the revoked key gets HTTP 401`).toBe(401);
    expect(
      replayAt - revokeExitedAt,
      'the refusal arrives inside the 60-second bound'
    ).toBeLessThan(BOUND_MS);
    expect(refusal?.code, 'the refusal names its cause').toBe('KEY_REVOKED');
    expect(String(refusal?.message), 'the refusal names the client').toContain(FULCRUM);
    expect(String(refusal?.message), 'the refusal names the revoked date').toContain(revokeDay);

    const readerCall = await rawPost(running.url, readerSecret, TOOLS_LIST_BODY);
    const readerCallAt = Date.now();
    captured.readerCall = { status: readerCall.status, elapsedMs: readerCallAt - revokeExitedAt };
    console.log(`[DOOR-017] reader call -> ${readerCall.status}`);

    expect(readerCall.status, `the ${READER} key still gets HTTP 200`).toBe(200);
    expect(
      readerCallAt - revokeExitedAt,
      'the other client is admitted in the same minute as the revoke'
    ).toBeLessThan(BOUND_MS);
    expect(
      Array.isArray(jsonRpcOf(readerCall.text)?.result?.tools),
      `the ${READER} answer carries a tools array`
    ).toBe(true);

    // ── beat 6: the second list shows that date on that row only ──
    const secondList = holo(['clients', 'list', '--local'], { persistTo: state.persistTo });
    expect(secondList.stderr, 'list writes nothing to stderr').toBe('');
    expect(secondList.status, 'list exits 0').toBe(0);
    console.log(`[DOOR-017] list (after revoke) ->\n${secondList.stdout}`);

    const after = tableOf(secondList.stdout);
    captured.secondList = {
      exit: secondList.status,
      header: after.header,
      rows: after.rows.map((row) => row.cells),
    };
    expect(after.rows, 'the table is not empty: both clients are still rows').toHaveLength(2);
    expect(cellAt(rowFor(after, FULCRUM), 4), `${FULCRUM} shows the revoked date`).toBe(revokeDay);
    expect(cellAt(rowFor(after, READER), 4), `${READER} shows no revoked date`).toBe('');
    expect(cellAt(rowFor(after, FULCRUM), 2), `LAST USED on ${FULCRUM} is unchanged`).toBe(
      usedCell
    );

    const readerUsedAt = lastUsedInstant(cellAt(rowFor(after, READER), 2));
    expect(
      readerUsedAt,
      `LAST USED on ${READER} is a UTC minute after its own call`
    ).not.toBeNull();
    expect(
      Math.abs((readerUsedAt as number) - readerCallAt),
      `LAST USED on ${READER} is within 2 minutes of its call`
    ).toBeLessThan(LAST_USED_WINDOW_MS);

    // No secret, no hash and no raw scope name ever reaches the terminal.
    for (const list of [firstList, secondList]) {
      for (const secret of [fulcrumSecret, readerSecret]) {
        expect(list.stdout, 'no issued secret reaches the terminal').not.toContain(secret);
      }
      for (const scope of RAW_SCOPES) {
        expect(list.stdout, 'no raw scope name reaches the terminal').not.toContain(scope);
      }
    }

    // What the door and the CLI really stored, read back directly: the used
    // key carries a UTC instant, the revoked key carries both stamps.
    const stored = d1Rows(state.persistTo, CLIENT_ROWS);
    captured.storedRows = stored;
    console.log(`[DOOR-017] stored rows -> ${JSON.stringify(stored)}`);
    expect(stored, 'both client rows are stored').toHaveLength(2);

    const storedFulcrum = stored.find((row) => row.name === FULCRUM);
    const storedReader = stored.find((row) => row.name === READER);
    expect(instantOf(storedFulcrum?.last_used_at), 'the door stamped last_used_at').not.toBeNull();
    expect(
      Math.abs((instantOf(storedFulcrum?.last_used_at) as number) - callAt),
      'the stored last_used_at is within 2 minutes of the call'
    ).toBeLessThan(LAST_USED_WINDOW_MS);
    expect(String(storedFulcrum?.revoked_at).slice(0, 10), 'the stored revoked day').toBe(
      revokeDay
    );
    expect(storedReader?.revoked_at, 'the other client row is untouched').toBeNull();

    captured.finished = true;
  });
});
