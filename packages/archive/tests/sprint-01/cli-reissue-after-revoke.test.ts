/**
 * DOOR-008-reissue-after-revoke — the action a `KEY_REVOKED` refusal names is
 * true: running it gives the same client a new working key and leaves the old
 * one dead.
 *
 * Everything here is real, and the door is booted ONCE for the whole file:
 *
 * - `createLocalArchive()` migrates a run-scoped local D1.
 * - `startDoor({ persistTo })` boots the package's own Worker with the real
 *   `wrangler dev` on that directory and keeps it running from the first issue
 *   to the last assertion, so the new key is admitted by a door that never
 *   restarted and the old key is refused by the same one.
 * - `holo()` runs the same `bin/holo` an operator runs, from the OS temp
 *   directory, for `clients issue`, `clients revoke` and `clients list`. No test
 *   in this file writes a client row.
 *
 * The `KEY_UNKNOWN` oracle is deliberate and must not be dropped: it is the only
 * proof that re-issuing replaces the secret rather than adding a second one, so
 * the old bearer is unknown, not merely unauthorised. It is not a
 * `KEY_REVOKED` and not a 200.
 *
 * The artifact (`human-flows.json` declares none for this proof; the path is the
 * task's own) is written from what the run observed. It carries no secret.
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
  'DOOR-008-reissue-after-revoke.json'
);

/** The one request every key sends in this proof. */
const TOOLS_LIST_BODY = { jsonrpc: '2.0', id: 1, method: 'tools/list' } as const;

const CLIENT_ROWS = 'SELECT clientId, name, revoked_at FROM client_keys ORDER BY name';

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

/**
 * One table line cut at every run of two or more spaces. Padding — not a fixed
 * slice — separates the cells, so a cell holding a single space survives the cut.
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

/** Every row named `name`. The count itself is an assertion elsewhere. */
function rowsFor(table: Table, name: string): string[][] {
  return table.rows.filter((row) => row[0] === name);
}

/** A row cell, padded with `''` so a missing trailing column reads as empty. */
function cellAt(row: readonly string[], index: number): string {
  return row[index] ?? '';
}

/** What the run really observed. `null` means nothing was captured. */
interface Captured {
  rowsBefore: readonly Record<string, unknown>[] | null;
  revoke: { exit: number; stdout: string } | null;
  reissue: { exit: number; stdout: string; stderr: string } | null;
  newKey: { status: number; text: string } | null;
  oldKey: { status: number; text: string; body: unknown } | null;
  list: { exit: number; stdout: string } | null;
  rowsAfter: readonly Record<string, unknown>[] | null;
}

const captured: Captured = {
  rowsBefore: null,
  revoke: null,
  reissue: null,
  newKey: null,
  oldKey: null,
  list: null,
  rowsAfter: null,
};

/**
 * The re-issue's stdout with the secret line reduced to its masked hint. The
 * count of `secret:` lines is still visible, and the value is not written to any
 * file — the same rule `holo clients issue` keeps on its own terminal output.
 */
function redactedStdout(stdout: string): string[] {
  return lines(stdout).map((line) =>
    line.startsWith('secret: holo_') ? `secret: holo_…${line.slice(-4)}` : line
  );
}

afterAll(() => {
  if (captured.reissue === null || captured.oldKey === null) return;

  const artifact = {
    task: 'DOOR-008',
    flow: 'DOOR-008-reissue-after-revoke',
    uc_ref: 'UC-CLIENT-01',
    captured_at: new Date().toISOString(),
    surface:
      'the real bin/holo (bun) + the real wrangler 4.127.1 + the archive Worker on wrangler dev, one run-scoped local D1, no door restart',
    revoke: captured.revoke,
    reissue: {
      command: 'holo clients issue revoke-a --scopes archive:read,archive:write --local',
      exit: captured.reissue.exit,
      stdout: redactedStdout(captured.reissue.stdout),
      stderr: captured.reissue.stderr,
    },
    door: { new_secret: captured.newKey, old_secret: captured.oldKey },
    list: captured.list,
    client_rows: { before: captured.rowsBefore, after: captured.rowsAfter },
    blocks: ['DOOR-008-reissue-after-revoke'],
  };

  const serialized = `${JSON.stringify(artifact, null, 2)}\n`;
  mkdirSync(path.dirname(ARTIFACT_PATH), { recursive: true });
  writeFileSync(ARTIFACT_PATH, serialized);
  console.log(`[DOOR-008] artifact written — ${path.relative(REPO_ROOT, ARTIFACT_PATH)}`);
});

describe('DOOR-008-reissue-after-revoke', () => {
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

  it('DOOR-008-reissue-after-revoke gives the revoked client a new working key and leaves the old one unknown', {
    timeout: 240_000,
  }, async () => {
    expect(door, 'the door booted').toBeDefined();
    const running = door as NonNullable<typeof door>;
    const state = archive as NonNullable<typeof archive>;
    const firstSecret = secrets.get('revoke-a') as string;

    // Step 1 — the client's own id, read before the revoke, and the revoke.
    captured.rowsBefore = d1Rows(state.persistTo, CLIENT_ROWS);
    const before = captured.rowsBefore.find((row) => row.name === 'revoke-a');
    expect(before, 'revoke-a has a row before the revoke').toBeDefined();
    const clientIdBefore = String(before?.clientId);
    expect(clientIdBefore.length, 'revoke-a carries a clientId').toBeGreaterThan(0);

    const startA = await rawPost(running.url, firstSecret, TOOLS_LIST_BODY);
    expect(startA.status, 'the first key works before the revoke').toBe(200);

    const revoke = holo(['clients', 'revoke', 'revoke-a', '--local'], {
      persistTo: state.persistTo,
    });
    captured.revoke = { exit: revoke.status, stdout: revoke.stdout };
    console.log(`[DOOR-008] revoke -> exit ${revoke.status} ${revoke.stdout.trim()}`);
    expect(revoke.status, 'the revoke exits 0').toBe(0);

    const refusedOld = await rawPost(running.url, firstSecret, TOOLS_LIST_BODY);
    expect(refusedOld.status, 'the revoked key is refused before the re-issue').toBe(401);

    // Step 2 — the action the refusal names.
    const reissue = holo(
      ['clients', 'issue', 'revoke-a', '--scopes', 'archive:read,archive:write', '--local'],
      { persistTo: state.persistTo }
    );
    captured.reissue = {
      exit: reissue.status,
      stdout: reissue.stdout,
      stderr: reissue.stderr,
    };
    console.log(`[DOOR-008] re-issue -> exit ${reissue.status}\n${reissue.stdout}`);

    expect(reissue.stderr, 'the re-issue writes nothing to stderr').toBe('');
    expect(reissue.status, 'the re-issue exits 0').toBe(0);
    const secondSecret = secretFrom(reissue.stdout);
    expect(secondSecret, 'the new secret differs from the first').not.toBe(firstSecret);

    // Step 3 — the new key is admitted, the old one is unknown. Same door.
    const admitted = await rawPost(running.url, secondSecret, TOOLS_LIST_BODY);
    const unknown = await rawPost(running.url, firstSecret, TOOLS_LIST_BODY);
    captured.newKey = { status: admitted.status, text: admitted.text };
    captured.oldKey = { status: unknown.status, text: unknown.text, body: unknown.body };
    console.log(
      `[DOOR-008] door -> new ${admitted.status} old ${unknown.status} body=${unknown.text}`
    );

    expect(admitted.status, 'the new secret is admitted').toBe(200);
    expect(admitted.text, 'the admitted answer carries a JSON-RPC result').toContain('"result"');
    expect(unknown.status, 'the old secret is refused').toBe(401);
    const unknownBody = unknown.body as { code?: unknown };
    expect(unknownBody.code, 'the old secret is KEY_UNKNOWN, never KEY_REVOKED').toBe(
      'KEY_UNKNOWN'
    );

    // Step 4 — one row, in place, active again.
    const listed = holo(['clients', 'list', '--local'], { persistTo: state.persistTo });
    captured.list = { exit: listed.status, stdout: listed.stdout };
    console.log(`[DOOR-008] list ->\n${listed.stdout}`);
    expect(listed.status, 'list exits 0').toBe(0);

    const table = tableOf(listed.stdout);
    expect(table.header).toMatch(/^NAME {2,}MAY {2,}LAST USED {2,}KEY {2,}REVOKED$/);
    const rows = rowsFor(table, 'revoke-a');
    expect(rows, 'exactly one revoke-a row').toHaveLength(1);
    const row = rows[0] as string[];
    expect(cellAt(row, 1), 'the re-issue applied the new scopes').toBe('read, write');
    expect(cellAt(row, 4), 'the re-issued client shows no revoked date').toBe('');
    for (const secret of [firstSecret, secondSecret]) {
      expect(listed.stdout, 'no secret reaches the terminal').not.toContain(secret);
    }

    captured.rowsAfter = d1Rows(state.persistTo, CLIENT_ROWS);
    console.log(`[DOOR-008] rows after -> ${JSON.stringify(captured.rowsAfter)}`);
    const after = captured.rowsAfter.find((entry) => entry.name === 'revoke-a');
    expect(after, 'exactly one revoke-a row is stored').toBeDefined();
    expect(
      captured.rowsAfter.filter((entry) => entry.name === 'revoke-a'),
      'no second row was inserted for revoke-a'
    ).toHaveLength(1);
    expect(String(after?.clientId), 'the clientId survives the revoke and the re-issue').toBe(
      clientIdBefore
    );
    expect(after?.revoked_at, 'the re-issue cleared the revoked date').toBeNull();
  });
});
