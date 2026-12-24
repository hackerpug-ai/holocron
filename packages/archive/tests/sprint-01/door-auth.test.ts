/**
 * DOOR-005 — every request to `/mcp` is resolved to a named client.
 *
 * Everything here is real: `createLocalArchive()` migrates a run-scoped local
 * D1, `holo()` runs the operator CLI that issues the client row and prints its
 * secret once, `startDoor()` boots the package's Worker with the real
 * `wrangler dev` on that same state directory, and every status code below is
 * read from the answer workerd produced. No stub, no canned body and no SQL
 * write of a client row: the only writer is `holo clients issue --local`.
 *
 * The two proofs, in the order the acceptance criteria name them:
 *
 * 1. A bearer that matches no row is refused `401 KEY_UNKNOWN` before any MCP
 *    handling, the request with no `Authorization` header is refused too, and a
 *    key the CLI issued receives the full tool list. No key text reaches the
 *    Worker log.
 * 2. Only an admitted call stamps `last_used_at`: the caller's row moves, the
 *    other client's row stays `null`, and a refused call adds no row.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { createLocalArchive, rawPost, startDoor } from '../harness/door-harness';
import { d1Rows, holo } from '../harness/holo-cli';

/** A real `wrangler dev` boot, a CLI issue and a handful of HTTP posts. */
const READ_TIMEOUT_MS = 240_000;

const TOOLS_LIST_BODY = { jsonrpc: '2.0', id: 2, method: 'tools/list' } as const;

const HERE = path.dirname(fileURLToPath(import.meta.url));

const PRE_SPLIT_TOOLS = JSON.parse(
  readFileSync(path.join(HERE, '..', 'harness', 'pre-split', 'tools.json'), 'utf8')
) as readonly { readonly name: string }[];

/** The made-up bearer the scenarios refuse. It matches no client row. */
const MADE_UP_KEY = 'holo_not-a-real-key';

/** The columns the door resolves a caller by, plus the stamp it writes. */
const CLIENT_ROWS = 'SELECT name, last_used_at FROM client_keys ORDER BY name';

type JsonRpcAnswer = {
  readonly id?: unknown;
  readonly result?: { readonly tools?: unknown };
  readonly error?: { readonly code?: number; readonly message?: string };
};

/**
 * Reads the JSON-RPC answers out of one door response. The transport answers
 * plain JSON when the request accepts only `application/json` and an SSE stream
 * when it also accepts `text/event-stream`, so both shapes are read here.
 */
function readJsonRpc(text: string): JsonRpcAnswer[] {
  const trimmed = text.trim();
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    const parsed: unknown = JSON.parse(trimmed);
    return Array.isArray(parsed) ? (parsed as JsonRpcAnswer[]) : [parsed as JsonRpcAnswer];
  }
  return trimmed
    .split('\n')
    .filter((line) => line.startsWith('data:'))
    .map((line) => JSON.parse(line.slice('data:'.length).trim()) as JsonRpcAnswer);
}

/** Reads the one `secret:` line `holo clients issue` printed after D1 confirmed the write. */
function issuedSecret(stdout: string): string {
  const secrets = stdout.split('\n').filter((line) => line.startsWith('secret: holo_'));
  expect(secrets, `expected exactly one secret line in:\n${stdout}`).toHaveLength(1);
  return (secrets[0] as string).slice('secret: '.length).trim();
}

/** Issues one client on the run-scoped archive through the real CLI. */
function issueClient(persistTo: string, name: string): string {
  const issued = holo(['clients', 'issue', name, '--scopes', 'archive:read', '--local'], {
    persistTo,
  });
  expect(issued.status, `holo clients issue ${name} failed: ${issued.stderr}`).toBe(0);
  return issuedSecret(issued.stdout);
}

describe('DOOR-005 — the door resolves a named client from its bearer key', () => {
  it('DOOR-005-UNKNOWN-KEY refuses an unmatched bearer by code and admits a key the CLI issued', {
    timeout: READ_TIMEOUT_MS,
  }, async () => {
    const archive = await createLocalArchive();
    let door: Awaited<ReturnType<typeof startDoor>> | undefined;
    try {
      const secret = issueClient(archive.persistTo, 'auth-a');
      door = await startDoor({ persistTo: archive.persistTo });

      // 1. A bearer that matches no row: refused by code, with the header a
      //    bearer client is told to look at, before any MCP handling runs.
      const unknown = await rawPost(door.url, MADE_UP_KEY, TOOLS_LIST_BODY);
      console.log(
        `[DOOR-005] made-up key -> ${unknown.status} www-authenticate=${String(
          unknown.headers['www-authenticate']
        )} body=${unknown.text}`
      );
      expect(unknown.status, 'an unmatched bearer is refused').toBe(401);
      const unknownBody = unknown.body as { code?: unknown; message?: unknown; action?: unknown };
      expect(unknownBody.code, 'the refusal names its code').toBe('KEY_UNKNOWN');
      expect(typeof unknownBody.message, 'the refusal carries a message').toBe('string');
      expect(typeof unknownBody.action, 'the refusal carries a re-issue action').toBe('string');
      expect(unknown.text.length, 'the 401 body is not empty').toBeGreaterThan(0);
      expect(
        unknown.headers['www-authenticate']?.startsWith('Bearer'),
        'the 401 asks for a bearer'
      ).toBe(true);

      // 2. No Authorization header at all: still refused, never admitted.
      const absent = await rawPost(door.url, null, TOOLS_LIST_BODY);
      console.log(`[DOOR-005] no header -> ${absent.status} body=${absent.text}`);
      expect(absent.status, 'a request with no bearer is refused').toBe(401);

      // 3. The key the CLI issued: admitted, and `tools/list` really answers a
      //    JSON-RPC result carrying the tools the door's catalog serves.
      const admitted = await rawPost(door.url, secret, TOOLS_LIST_BODY);
      console.log(`[DOOR-005] admitted tools/list -> ${admitted.status} body=${admitted.text}`);
      expect(admitted.status, 'an issued key is admitted').toBe(200);

      const answer = readJsonRpc(admitted.text).find((entry) => entry.id === 2);
      expect(answer?.error, 'the admitted tools/list is not a protocol error').toBeUndefined();
      const tools = answer?.result?.tools;
      console.log(`[DOOR-005] tools -> ${JSON.stringify(tools)}`);
      expect(Array.isArray(tools), 'the admitted tools/list answers a tools array').toBe(true);
      const names = (tools as { name?: string }[]).map((tool) => tool.name);
      // The archive introduced research_deliver after the pre-split capture.
      const expectedNames = [...PRE_SPLIT_TOOLS.map((tool) => tool.name), 'research_deliver'];
      expect(names.sort(), 'tools/list includes every expected name exactly once').toEqual(
        expectedNames.sort()
      );

      // 4. Neither the made-up key nor the issued secret ever reaches the log.
      const workerLog = door.logs();
      const secretOccurrences =
        workerLog.split(secret).length - 1 + (workerLog.split(MADE_UP_KEY).length - 1);
      console.log(`[DOOR-005] key occurrences in the Worker log -> ${secretOccurrences}`);
      expect(workerLog).not.toContain(MADE_UP_KEY);
      expect(workerLog).not.toContain(secret);
    } finally {
      await door?.stop();
      archive.dispose();
    }
  });

  it('DOOR-005-LAST-USED stamps only the caller of an admitted call', {
    timeout: READ_TIMEOUT_MS,
  }, async () => {
    const archive = await createLocalArchive();
    let door: Awaited<ReturnType<typeof startDoor>> | undefined;
    try {
      const usedSecret = issueClient(archive.persistTo, 'used-a');
      issueClient(archive.persistTo, 'idle-b');

      // The fixture's own record: two rows, neither used yet.
      const before = d1Rows(archive.persistTo, CLIENT_ROWS);
      console.log(`[DOOR-005] before -> ${JSON.stringify(before)}`);
      expect(before, 'the two issued clients are stored').toHaveLength(2);
      expect(before.map((row) => row.name)).toEqual(['idle-b', 'used-a']);
      for (const row of before) {
        expect(row.last_used_at, `${String(row.name)} starts unused`).toBeNull();
      }

      door = await startDoor({ persistTo: archive.persistTo });

      // One admitted handshake by the official SDK client: `connect()` is the
      // `initialize` the criterion names.
      const { connectClient } = await import('../harness/door-harness');
      const clock = Date.now();
      const client = await connectClient(door.url, usedSecret);
      try {
        await client.ping();
      } finally {
        await client.close();
      }

      // One refused call, which must stamp nothing and add no row.
      const refused = await rawPost(door.url, MADE_UP_KEY, TOOLS_LIST_BODY);
      console.log(`[DOOR-005] refused during the stamp proof -> ${refused.status}`);
      expect(refused.status).toBe(401);

      const after = d1Rows(archive.persistTo, CLIENT_ROWS);
      console.log(`[DOOR-005] after -> ${JSON.stringify(after)}`);
      expect(after, 'a refused call creates no client row').toHaveLength(2);

      const used = after.find((row) => row.name === 'used-a');
      const idle = after.find((row) => row.name === 'idle-b');
      expect(used, 'the admitted caller still has its row').toBeDefined();
      expect(idle, 'the idle client still has its row').toBeDefined();

      const stamp = used?.last_used_at;
      expect(typeof stamp, 'the admitted caller is stamped').toBe('string');
      expect(stamp as unknown as string, 'the stamp is ISO-8601 UTC').toMatch(
        /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/
      );
      const stampedAt = Date.parse(stamp as string);
      expect(Number.isNaN(stampedAt), 'the stamp parses as a time').toBe(false);
      expect(
        Math.abs(stampedAt - clock),
        'the stamp is the admitted call, not a canned value'
      ).toBeLessThan(120_000);

      expect(idle?.last_used_at, 'the other client is untouched').toBeNull();
    } finally {
      await door?.stop();
      archive.dispose();
    }
  });
});
