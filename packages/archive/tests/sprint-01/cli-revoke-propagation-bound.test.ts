/**
 * FLOW-CLIENT01-revoke-propagation-bound — a revoked key's very next request is
 * refused inside the 60-second bound, in words that name the client, the date
 * and the command that gives the client a new key.
 *
 * Everything here is real and nothing is restarted:
 *
 * - `createLocalArchive()` migrates a run-scoped local D1.
 * - `startDoor({ persistTo })` boots the package's own Worker with the real
 *   `wrangler dev` on that directory, ONCE for this file, and the door keeps
 *   running from the first issue to the last assertion. A restart would let a
 *   cached key row pass for a read, which is the failure this flow exists to
 *   catch.
 * - `holo()` runs the same `bin/holo` an operator runs, as a child process from
 *   the OS temp directory, for `clients issue` and `clients revoke` while that
 *   door is running. No test in this file writes a client row.
 * - The two statuses below are read from the answer workerd produced, and the
 *   elapsed milliseconds are measured between the revoke command's exit and the
 *   arrival of the 401 — not between two laptop clocks.
 *
 * The artifact (`human-flows.json`'s declared path for this flow) is written
 * from what the run observed: the revoke stdout, the full 401 response and the
 * measured milliseconds. It carries no secret.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createLocalArchive, rawPost, startDoor } from '../harness/door-harness';
import { holo } from '../harness/holo-cli';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(HERE, '../../../..');
const ARTIFACT_PATH = path.join(
  REPO_ROOT,
  '.tmp',
  'sprint-01-a-named-key-opens-the-cloud-door-and-dies-alone',
  'e2e-evidence',
  'FLOW-CLIENT01-revoke-propagation-bound.json'
);

/** The bound the criterion states: the refusal arrives under a minute. */
const BOUND_MS = 60_000;

/** The one request gate step 28 sends. */
const TOOLS_LIST_BODY = { jsonrpc: '2.0', id: 1, method: 'tools/list' } as const;

const CLIENT_ROWS = 'SELECT name, revoked_at FROM client_keys ORDER BY name';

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

/** What the run really observed. `null` means nothing was captured. */
interface Captured {
  revoke: { exit: number; stdout: string; stderr: string } | null;
  refused: {
    status: number;
    text: string;
    body: unknown;
    headers: Record<string, string>;
  } | null;
  elapsedMs: number | null;
  admitted: { status: number; text: string } | null;
  rowsBefore: readonly Record<string, unknown>[] | null;
  rowsAfter: readonly Record<string, unknown>[] | null;
}

const captured: Captured = {
  revoke: null,
  refused: null,
  elapsedMs: null,
  admitted: null,
  rowsBefore: null,
  rowsAfter: null,
};

afterAll(() => {
  if (captured.revoke === null || captured.refused === null || captured.elapsedMs === null) return;

  const artifact = {
    task: 'DOOR-008',
    flow: 'FLOW-CLIENT01-revoke-propagation-bound',
    uc_ref: 'UC-CLIENT-01',
    captured_at: new Date().toISOString(),
    surface:
      'the real bin/holo (bun) + the real wrangler 4.127.1 + the archive Worker on wrangler dev, one run-scoped local D1, no door restart',
    revoke: {
      command: 'holo clients revoke revoke-a --local',
      exit: captured.revoke.exit,
      stdout: lines(captured.revoke.stdout),
      stderr: captured.revoke.stderr,
    },
    replay: {
      request: 'POST tools/list with revoke-a secret, no door restart',
      status: captured.refused.status,
      body: captured.refused.body,
      text: captured.refused.text,
      www_authenticate: captured.refused.headers['www-authenticate'] ?? null,
      elapsed_ms: captured.elapsedMs,
      bound_ms: BOUND_MS,
    },
    other_client: captured.admitted,
    client_rows: { before: captured.rowsBefore, after: captured.rowsAfter },
    blocks: ['FLOW-CLIENT01-revoke-propagation-bound'],
  };

  const serialized = `${JSON.stringify(artifact, null, 2)}\n`;
  mkdirSync(path.dirname(ARTIFACT_PATH), { recursive: true });
  writeFileSync(ARTIFACT_PATH, serialized);
  console.log(`[DOOR-008] artifact written — ${path.relative(REPO_ROOT, ARTIFACT_PATH)}`);
});

describe('FLOW-CLIENT01-revoke-propagation-bound', () => {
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

  it('FLOW-CLIENT01-revoke-propagation-bound refuses the revoked key at its next request, inside a minute, naming the client', {
    timeout: 240_000,
  }, async () => {
    expect(door, 'the door booted').toBeDefined();
    const running = door as NonNullable<typeof door>;
    const state = archive as NonNullable<typeof archive>;
    const revokedSecret = secrets.get('revoke-a') as string;
    const otherSecret = secrets.get('revoke-b') as string;

    // The fixture's own record: both keys open the door before any revoke.
    const before = await rawPost(running.url, revokedSecret, TOOLS_LIST_BODY);
    const beforeOther = await rawPost(running.url, otherSecret, TOOLS_LIST_BODY);
    console.log(`[DOOR-008] before -> revoke-a ${before.status} / revoke-b ${beforeOther.status}`);
    expect(before.status, 'revoke-a works before the revoke').toBe(200);
    expect(beforeOther.status, 'revoke-b works before the revoke').toBe(200);

    const { d1Rows } = await import('../harness/holo-cli');
    captured.rowsBefore = d1Rows(state.persistTo, CLIENT_ROWS);

    // Step 1 — the operator revokes one client, and the moment the command
    // exits is the clock the bound is measured from.
    const revoke = holo(['clients', 'revoke', 'revoke-a', '--local'], {
      persistTo: state.persistTo,
    });
    const exitedAt = Date.now();
    captured.revoke = { exit: revoke.status, stdout: revoke.stdout, stderr: revoke.stderr };
    console.log(`[DOOR-008] revoke -> exit ${revoke.status} stdout=${revoke.stdout.trim()}`);
    expect(revoke.stderr, 'revoke writes nothing to stderr for a known client').toBe('');
    expect(revoke.status, 'revoke exits 0 for a known client').toBe(0);
    expect(lines(revoke.stdout), 'revoke prints exactly one line').toEqual([
      revokedLine('revoke-a', todayUtc()),
    ]);

    // Step 2 — at once, with no door restart, replay the revoked key.
    const refused = await rawPost(running.url, revokedSecret, TOOLS_LIST_BODY);
    const elapsedMs = Date.now() - exitedAt;
    captured.elapsedMs = elapsedMs;
    captured.refused = {
      status: refused.status,
      text: refused.text,
      body: refused.body,
      headers: refused.headers,
    };
    console.log(`[DOOR-008] replay -> ${refused.status} in ${elapsedMs}ms body=${refused.text}`);

    expect(refused.status, 'the revoked key is refused').toBe(401);
    expect(elapsedMs, 'the refusal arrives inside the 60-second bound').toBeLessThan(BOUND_MS);

    const body = refused.body as { code?: unknown; message?: unknown; action?: unknown };
    expect(refused.text.length, 'the 401 body is not empty').toBeGreaterThan(0);
    expect(body.code, 'the refusal names the revocation, not an unknown key').toBe('KEY_REVOKED');
    expect(typeof body.message, 'the refusal carries a message').toBe('string');
    expect(String(body.message), 'the message names the client').toContain('revoke-a');
    expect(String(body.message), 'the message states the revoked date in UTC').toContain(
      `${todayUtc()} UTC`
    );
    expect(typeof body.action, 'the refusal carries an action').toBe('string');
    expect(String(body.action), 'the action is the re-issue command').toContain(
      'holo clients issue revoke-a'
    );
    expect(String(body.message), 'no Cloudflare error page reached the caller').not.toContain(
      'cloudflare'
    );

    // The other client is untouched by the same running door.
    const other = await rawPost(running.url, otherSecret, TOOLS_LIST_BODY);
    captured.admitted = { status: other.status, text: other.text };
    console.log(`[DOOR-008] other client after revoke -> ${other.status}`);
    expect(other.status, 'the other client is still admitted').toBe(200);
    expect(other.text, 'the admitted answer carries a JSON-RPC result').toContain('"result"');

    captured.rowsAfter = d1Rows(state.persistTo, CLIENT_ROWS);
    console.log(`[DOOR-008] rows after -> ${JSON.stringify(captured.rowsAfter)}`);
    const revokedRows = (captured.rowsAfter ?? []).filter(
      (row) => row.revoked_at !== null && row.revoked_at !== ''
    );
    expect(revokedRows, 'exactly one row carries a revoked date').toHaveLength(1);
    expect(revokedRows[0]?.name, 'the revoked row is the named client').toBe('revoke-a');
  });
});
