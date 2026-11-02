/**
 * FLOW-CLIENT01-revoke-one-alone — revoking one named client leaves every other
 * client working, and changes exactly one row.
 *
 * Everything here is real, and the door is booted ONCE for the whole file:
 *
 * - `createLocalArchive()` migrates a run-scoped local D1.
 * - `startDoor({ persistTo })` boots the package's own Worker with the real
 *   `wrangler dev` on that directory and keeps it running through every step, so
 *   the refusal below is the running door reading D1 at the request, not a
 *   freshly booted Worker reading it at boot.
 * - `holo()` runs the same `bin/holo` an operator runs, from the OS temp
 *   directory, for both `clients issue` and `clients revoke`. No test in this
 *   file writes a client row; the columns are read back through
 *   `wrangler d1 execute --local --json`.
 *
 * The three beats the criterion names run in this order, because the second
 * beat needs the start state ("both keys still get 200") that the third beat
 * ends:
 *
 * 1. an unknown name exits non-zero, names the client it could not find, and
 *    changes nothing,
 * 2. revoking `revoke-a` prints its stored UTC date, the door refuses `revoke-a`
 *    and admits `revoke-b` inside the bound, `list` shows the date on that one
 *    row, and exactly one row carries `revoked_at`,
 * 3. a second revoke of `revoke-a` repeats the first date and moves nothing.
 *
 * The artifact (`human-flows.json`'s declared path for this flow) is written
 * from what the run observed. It carries no secret.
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
  'FLOW-CLIENT01-revoke-one-alone.json'
);

/** The bound the criterion states for the second client's answer. */
const BOUND_MS = 60_000;

/** The one request gate step 28 sends, for each key. */
const TOOLS_LIST_BODY = { jsonrpc: '2.0', id: 1, method: 'tools/list' } as const;

const CLIENT_ROWS = 'SELECT name, revoked_at FROM client_keys ORDER BY name';

/** Every raw scope name: none of these may reach the operator's terminal. */
const RAW_SCOPES = ['archive:read', 'archive:write'] as const;

/** Only the non-empty lines: a trailing newline is not a line of output. */
function lines(stdout: string): string[] {
  return stdout.split('\n').filter((line) => line !== '');
}

/** The one `secret:` line, asserted unique before it is read. */
function secretFrom(stdout: string): string {
  const secrets = lines(stdout).filter((line) => line.startsWith('secret: holo_'));
  expect(secrets, `expected exactly one secret line in:\n${stdout}`).toHaveLength(1);
  return (secrets[0] as string).slice('secret: '.length).trim();
}

/** The UTC day the test reads itself, from the clock it has, never from the door. */
function todayUtc(): string {
  return new Date().toISOString().slice(0, 10);
}

/** `revoked <name> <YYYY-MM-DD> UTC`, the line the operator reads. */
function revokedLine(name: string, day: string): string {
  return `revoked ${name} ${day} UTC`;
}

/**
 * One table line cut at every run of two or more spaces. Padding — not a fixed
 * slice — separates the cells, so a cell holding a single space (`LAST USED`,
 * `read, write`) survives the cut intact.
 */
function cells(line: string): string[] {
  const trimmed = line.trimEnd();
  if (trimmed === '') return [];
  return trimmed.split(/ {2,}/);
}

/** The header and the client rows of one `list` run. */
interface Table {
  readonly header: string;
  readonly rows: ReadonlyArray<string[]>;
}

/** Reads the observed table. Nothing is invented: a missing line stays missing. */
function tableOf(stdout: string): Table {
  const all = lines(stdout);
  const headerIndex = all.findIndex((line) => line.startsWith('NAME'));
  expect(headerIndex, `list printed no header in:\n${stdout}`).toBeGreaterThanOrEqual(0);
  const header = all[headerIndex] as string;
  return { header, rows: all.slice(headerIndex + 1).map((line) => cells(line)) };
}

/** The row named `name`, asserted unique. */
function rowFor(table: Table, name: string): string[] {
  const matches = table.rows.filter((row) => row[0] === name);
  expect(
    matches,
    `expected exactly one ${name} row in:\n${table.rows.map(String).join('\n')}`
  ).toHaveLength(1);
  return matches[0] as string[];
}

/** A row cell, padded with `''` so a missing trailing column reads as empty. */
function cellAt(row: readonly string[], index: number): string {
  return row[index] ?? '';
}

/** What the run really observed. `null` means nothing was captured. */
interface Captured {
  unknown: { exit: number; stdout: string; stderr: string; statuses: number[] } | null;
  revoke: { exit: number; stdout: string; stderr: string } | null;
  statuses: { revoked: number; other: number } | null;
  elapsedMs: number | null;
  list: { exit: number; stdout: string } | null;
  rowsBefore: readonly Record<string, unknown>[] | null;
  rowsAfterFirst: readonly Record<string, unknown>[] | null;
  rowsAfterSecond: readonly Record<string, unknown>[] | null;
  second: { exit: number; stdout: string } | null;
}

const captured: Captured = {
  unknown: null,
  revoke: null,
  statuses: null,
  elapsedMs: null,
  list: null,
  rowsBefore: null,
  rowsAfterFirst: null,
  rowsAfterSecond: null,
  second: null,
};

afterAll(() => {
  if (captured.revoke === null || captured.list === null) return;

  const artifact = {
    task: 'DOOR-008',
    flow: 'FLOW-CLIENT01-revoke-one-alone',
    uc_ref: 'UC-CLIENT-01',
    captured_at: new Date().toISOString(),
    surface:
      'the real bin/holo (bun) + the real wrangler 4.127.1 + the archive Worker on wrangler dev, one run-scoped local D1, no door restart',
    unknown_name: captured.unknown,
    revoke: {
      command: 'holo clients revoke revoke-a --local',
      exit: captured.revoke.exit,
      stdout: lines(captured.revoke.stdout),
      stderr: captured.revoke.stderr,
    },
    door: { statuses: captured.statuses, elapsed_ms: captured.elapsedMs, bound_ms: BOUND_MS },
    list: {
      command: 'holo clients list --local',
      exit: captured.list.exit,
      stdout: lines(captured.list.stdout),
    },
    second_revoke: captured.second,
    client_rows: {
      before: captured.rowsBefore,
      after_first_revoke: captured.rowsAfterFirst,
      after_second_revoke: captured.rowsAfterSecond,
    },
    blocks: ['FLOW-CLIENT01-revoke-one-alone'],
  };

  const serialized = `${JSON.stringify(artifact, null, 2)}\n`;
  mkdirSync(path.dirname(ARTIFACT_PATH), { recursive: true });
  writeFileSync(ARTIFACT_PATH, serialized);
  console.log(`[DOOR-008] artifact written — ${path.relative(REPO_ROOT, ARTIFACT_PATH)}`);
});

describe('FLOW-CLIENT01-revoke-one-alone', () => {
  let archive: Awaited<ReturnType<typeof createLocalArchive>> | undefined;
  let door: Awaited<ReturnType<typeof startDoor>> | undefined;
  const secrets = new Map<string, string>();

  beforeAll(async () => {
    archive = await createLocalArchive();
    door = await startDoor({ persistTo: archive.persistTo });

    // Both clients are issued while the door is running, through the real CLI.
    for (const name of ['revoke-a', 'revoke-b']) {
      const issued = holo(['clients', 'issue', name, '--scopes', 'archive:read', '--local'], {
        persistTo: archive.persistTo,
      });
      expect(issued.stderr, `holo clients issue ${name} wrote to stderr`).toBe('');
      expect(issued.status, `holo clients issue ${name} failed: ${issued.stderr}`).toBe(0);
      secrets.set(name, secretFrom(issued.stdout));
    }
  });

  afterAll(async () => {
    await door?.stop();
    archive?.dispose();
  });

  it('FLOW-CLIENT01-revoke-one-alone revokes one client and leaves the other working, changing exactly one row', {
    timeout: 240_000,
  }, async () => {
    expect(door, 'the door booted').toBeDefined();
    const running = door as NonNullable<typeof door>;
    const state = archive as NonNullable<typeof archive>;
    const aSecret = secrets.get('revoke-a') as string;
    const bSecret = secrets.get('revoke-b') as string;

    // The fixture's own record: two clients, both admitted, neither revoked.
    captured.rowsBefore = d1Rows(state.persistTo, CLIENT_ROWS);
    const startA = await rawPost(running.url, aSecret, TOOLS_LIST_BODY);
    const startB = await rawPost(running.url, bSecret, TOOLS_LIST_BODY);
    console.log(`[DOOR-008] start -> revoke-a ${startA.status} / revoke-b ${startB.status}`);
    expect(startA.status, 'revoke-a works before any revoke').toBe(200);
    expect(startB.status, 'revoke-b works before any revoke').toBe(200);
    expect(captured.rowsBefore.map((row) => row.name)).toEqual(['revoke-a', 'revoke-b']);
    for (const row of captured.rowsBefore) {
      expect(row.revoked_at, `${String(row.name)} starts active`).toBeNull();
    }

    // Beat 1 — an unknown name is refused and changes nothing.
    const unknown = holo(['clients', 'revoke', 'nobody', '--local'], {
      persistTo: state.persistTo,
    });
    const unknownA = await rawPost(running.url, aSecret, TOOLS_LIST_BODY);
    const unknownB = await rawPost(running.url, bSecret, TOOLS_LIST_BODY);
    captured.unknown = {
      exit: unknown.status,
      stdout: unknown.stdout,
      stderr: unknown.stderr,
      statuses: [unknownA.status, unknownB.status],
    };
    console.log(
      `[DOOR-008] unknown name -> exit ${unknown.status} stderr=${unknown.stderr.trim()} ` +
        `keys ${unknownA.status}/${unknownB.status}`
    );

    expect(unknown.status, 'an unknown name exits non-zero').toBeGreaterThanOrEqual(1);
    expect(unknown.stderr, 'the refusal names the client it could not find').toContain('nobody');
    for (const line of lines(unknown.stdout)) {
      expect(line, 'nothing is printed as revoked for an unknown name').not.toMatch(
        /^revoked nobody/
      );
    }
    expect(unknownA.status, 'no working key was ended by an unknown name').toBe(200);
    expect(unknownB.status, 'no working key was ended by an unknown name').toBe(200);
    expect(d1Rows(state.persistTo, CLIENT_ROWS), 'an unknown name writes no row').toEqual(
      captured.rowsBefore
    );

    // Beat 2 — revoke one named client.
    const revoke = holo(['clients', 'revoke', 'revoke-a', '--local'], {
      persistTo: state.persistTo,
    });
    const exitedAt = Date.now();
    captured.revoke = { exit: revoke.status, stdout: revoke.stdout, stderr: revoke.stderr };
    console.log(`[DOOR-008] revoke -> exit ${revoke.status} stdout=${revoke.stdout.trim()}`);

    expect(revoke.stderr, 'revoke writes nothing to stderr for a known client').toBe('');
    expect(revoke.status, 'revoke exits 0 for a known client').toBe(0);
    expect(
      lines(revoke.stdout),
      'revoke prints exactly one line, with the stored UTC date'
    ).toEqual([revokedLine('revoke-a', todayUtc())]);

    // The same running door, no restart: one key refused, the other admitted.
    const refused = await rawPost(running.url, aSecret, TOOLS_LIST_BODY);
    const admitted = await rawPost(running.url, bSecret, TOOLS_LIST_BODY);
    const elapsedMs = Date.now() - exitedAt;
    captured.statuses = { revoked: refused.status, other: admitted.status };
    captured.elapsedMs = elapsedMs;
    console.log(
      `[DOOR-008] after revoke -> revoke-a ${refused.status} / revoke-b ${admitted.status} ` +
        `in ${elapsedMs}ms body=${refused.text}`
    );

    expect(refused.status, 'the revoked key is refused').toBe(401);
    expect(admitted.status, 'the other client is still admitted').toBe(200);
    expect(elapsedMs, 'the other client is admitted inside the 60-second bound').toBeLessThan(
      BOUND_MS
    );

    const answer = admitted.text;
    const parsed = answer.trim().startsWith('{')
      ? JSON.parse(answer)
      : (answer
          .split('\n')
          .filter((line) => line.startsWith('data:'))
          .map((line) => JSON.parse(line.slice('data:'.length).trim()))
          .find((entry: { id?: unknown }) => entry.id === 1) as {
          result?: { tools?: unknown };
        });
    console.log(`[DOOR-008] admitted result -> ${JSON.stringify(parsed?.result)}`);
    expect(parsed?.result, 'the admitted answer carries a JSON-RPC result').toBeDefined();
    expect(
      Array.isArray((parsed?.result as { tools?: unknown }).tools),
      'the admitted result carries a tools array (never a length)'
    ).toBe(true);

    // `list` shows the date on that row only.
    const listed = holo(['clients', 'list', '--local'], { persistTo: state.persistTo });
    captured.list = { exit: listed.status, stdout: listed.stdout };
    console.log(`[DOOR-008] list ->\n${listed.stdout}`);
    expect(listed.status, 'list exits 0').toBe(0);

    const table = tableOf(listed.stdout);
    expect(table.header).toMatch(/^NAME {2,}MAY {2,}LAST USED {2,}KEY {2,}REVOKED$/);
    expect(cellAt(rowFor(table, 'revoke-a'), 4), 'revoke-a shows the revoked date').toBe(
      todayUtc()
    );
    expect(cellAt(rowFor(table, 'revoke-b'), 4), 'revoke-b shows no revoked date').toBe('');
    for (const secret of secrets.values()) {
      expect(listed.stdout, 'no secret reaches the terminal').not.toContain(secret);
    }
    for (const scope of RAW_SCOPES) {
      expect(listed.stdout, 'no raw scope name reaches the terminal').not.toContain(scope);
    }

    // Exactly one row changed, and it is the named one.
    captured.rowsAfterFirst = d1Rows(state.persistTo, CLIENT_ROWS);
    console.log(`[DOOR-008] rows after -> ${JSON.stringify(captured.rowsAfterFirst)}`);
    const revokedRows = captured.rowsAfterFirst.filter(
      (row) => row.revoked_at !== null && row.revoked_at !== ''
    );
    expect(revokedRows, 'revoked_at is set on exactly 1 row').toHaveLength(1);
    expect(revokedRows[0]?.name, 'the revoked row is the named client').toBe('revoke-a');
    expect(
      captured.rowsAfterFirst.find((row) => row.name === 'revoke-b')?.revoked_at,
      'the other client row is untouched'
    ).toBeNull();

    const storedFirst = String(revokedRows[0]?.revoked_at);

    // Beat 3 — a second revoke repeats the stored date and moves nothing.
    const second = holo(['clients', 'revoke', 'revoke-a', '--local'], {
      persistTo: state.persistTo,
    });
    captured.second = { exit: second.status, stdout: second.stdout };
    console.log(`[DOOR-008] second revoke -> exit ${second.status} ${second.stdout.trim()}`);

    expect(second.stderr, 'a second revoke writes nothing to stderr').toBe('');
    expect(second.status, 'a second revoke exits 0').toBe(0);
    expect(lines(second.stdout), 'a second revoke prints the date the first one stored').toEqual([
      revokedLine('revoke-a', storedFirst.slice(0, 10)),
    ]);
    expect(storedFirst.slice(0, 10), 'the stored date is the current UTC date').toBe(todayUtc());

    captured.rowsAfterSecond = d1Rows(state.persistTo, CLIENT_ROWS);
    expect(captured.rowsAfterSecond, 'the second revoke changes no row').toEqual(
      captured.rowsAfterFirst
    );
  });
});
