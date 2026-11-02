/**
 * DOOR-004 — the archive door answers MCP at `/mcp` on real workerd.
 *
 * The door is stateless Streamable HTTP: one `McpServer` and one
 * `WebStandardStreamableHTTPServerTransport` per request, no session id, no
 * session state between requests. This file proves that against the real
 * Worker — the same `wrangler dev` boot DOOR-016's harness owns — and never
 * against a stub: every assertion below reads an answer workerd produced.
 *
 * The three proofs, in the order the acceptance criterion names them:
 *
 * 1. Two independent official SDK clients initialize and read the same server
 *    identity. Two clients on two transports prove no session is required.
 * 2. A raw `initialize` over plain HTTP answers `200`, carries `serverInfo`,
 *    and issues no `mcp-session-id` header.
 * 3. A body that is not JSON answers `400` with JSON-RPC `-32700` instead of a
 *    bare `500`, so a malformed request is a protocol answer, not a crash.
 *
 * DOOR-005 edits this file to send an issued key once the door requires one:
 * the archive is created here, `holo clients issue --local` writes the client
 * row the door will resolve, and the door runs on that same state directory.
 * Every DOOR-004 assertion below is unchanged — only the bearer is added.
 * The harness is imported lazily so a missing module fails this case by name
 * instead of failing the whole file at collection time.
 */
import { describe, expect, it } from 'vitest';
import type * as DoorHarness from '../harness/door-harness';

/** A real `wrangler dev` boot, two SDK handshakes and two HTTP posts. */
const READ_TIMEOUT_MS = 180_000;

async function harness(): Promise<typeof DoorHarness> {
  return await import('../harness/door-harness');
}

/** The client DOOR-004's handshake presents: one CLI-issued key on this archive. */
const CLIENT_NAME = 'door-004-contract';

/** Issues the handshake's client row through the real CLI and returns its secret. */
async function issueContractClient(persistTo: string): Promise<string> {
  const { holo } = await import('../harness/holo-cli');
  const issued = holo(['clients', 'issue', CLIENT_NAME, '--scopes', 'archive:read', '--local'], {
    persistTo,
  });
  expect(issued.status, `holo clients issue ${CLIENT_NAME} failed: ${issued.stderr}`).toBe(0);
  const secrets = issued.stdout.split('\n').filter((line) => line.startsWith('secret: holo_'));
  expect(secrets, `expected exactly one secret line in:\n${issued.stdout}`).toHaveLength(1);
  return (secrets[0] as string).slice('secret: '.length).trim();
}

const INITIALIZE_BODY = {
  jsonrpc: '2.0',
  id: 1,
  method: 'initialize',
  params: {
    protocolVersion: '2025-06-18',
    capabilities: {},
    clientInfo: { name: 'holocron-archive-door-contract', version: '0.0.0' },
  },
} as const;

type JsonRpcAnswer = {
  readonly id?: unknown;
  readonly result?: {
    readonly serverInfo?: { readonly name?: string; readonly version?: string };
  };
  readonly error?: { readonly code?: number; readonly message?: string };
};

/**
 * Reads the JSON-RPC answers out of one door response. The transport answers
 * plain JSON when the request accepts only `application/json` and an SSE stream
 * when it also accepts `text/event-stream`, so both shapes are read here and the
 * proof does not depend on which mode the door chose.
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

describe('DOOR-004 — the door serves MCP at /mcp', () => {
  it('DOOR-004-HANDSHAKE two SDK clients initialize, no mcp-session-id is issued and a malformed body is a -32700', {
    timeout: READ_TIMEOUT_MS,
  }, async () => {
    const { connectClient, createLocalArchive, startDoor } = await harness();
    const archive = await createLocalArchive();
    let door: Awaited<ReturnType<typeof startDoor>> | undefined;

    try {
      // The door resolves a named client on every call, so this file needs one:
      // the real CLI writes the row into the archive the door will run on.
      const secret = await issueContractClient(archive.persistTo);
      const authorization = { authorization: `Bearer ${secret}` };
      door = await startDoor({ persistTo: archive.persistTo });
      const origin = door.url.replace(/\/mcp$/, '');

      // Only `/mcp` reaches the door: DOOR-002's default deny still holds.
      const elsewhere = await fetch(`${origin}/nope`);
      const elsewhereBody = await elsewhere.text();
      console.log(`[DOOR-004] GET /nope -> ${elsewhere.status} ${elsewhereBody}`);
      expect(elsewhere.status, 'every other path keeps the 404').toBe(404);
      expect(elsewhereBody).toBe('not_found');

      // 1. The official SDK client completes the handshake and reads the
      //    door's identity, presenting the issued key.
      const first = await connectClient(door.url, secret);
      try {
        const version = first.getServerVersion();
        console.log(`[DOOR-004] client 1 serverVersion -> ${JSON.stringify(version)}`);
        expect(version?.name, 'the door names itself holocron-archive').toBe('holocron-archive');
        expect(version?.version, 'the cloud door is a MAJOR step').toBe('2.0.0');
        await first.ping();
        console.log('[DOOR-004] client 1 ping -> resolved');
      } finally {
        await first.close();
      }

      // 2. A second client on its own transport: the door kept no session.
      const second = await connectClient(door.url, secret);
      try {
        await second.ping();
        console.log('[DOOR-004] client 2 ping -> resolved');
      } finally {
        await second.close();
      }

      // 3. The same initialize over plain HTTP: 200, serverInfo, no session
      //    header. A raw read keeps the SDK from hiding the status code.
      const raw = await fetch(door.url, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          accept: 'application/json, text/event-stream',
          ...authorization,
        },
        body: JSON.stringify(INITIALIZE_BODY),
      });
      const rawText = await raw.text();
      console.log(
        `[DOOR-004] raw initialize -> ${raw.status} mcp-session-id=${String(
          raw.headers.get('mcp-session-id')
        )}`
      );
      console.log(`[DOOR-004] raw initialize body -> ${rawText}`);
      expect(raw.status, 'the raw initialize is answered, not denied').toBe(200);
      expect(raw.headers.get('mcp-session-id'), 'the door issues no session id').toBeNull();
      expect(rawText.length, 'the raw initialize body is not empty').toBeGreaterThan(0);

      const initialized = readJsonRpc(rawText).find((answer) => answer.id === 1);
      expect(initialized?.result?.serverInfo?.name).toBe('holocron-archive');
      expect(initialized?.result?.serverInfo?.version).toBe('2.0.0');

      // 4. A body that is not JSON is a JSON-RPC parse error with a status
      //    code, never a 500 and never a Cloudflare error page.
      const malformed = await fetch(door.url, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          accept: 'application/json, text/event-stream',
          ...authorization,
        },
        body: '{not json',
      });
      const malformedText = await malformed.text();
      console.log(`[DOOR-004] malformed body -> ${malformed.status} ${malformedText}`);
      expect(malformed.status, 'a malformed body is a protocol error').toBe(400);
      expect(malformedText, 'the answer is JSON-RPC, not an HTML error page').not.toContain(
        '<html'
      );
      expect(malformedText.length, 'the malformed-body answer is not empty').toBeGreaterThan(0);

      const parseError = readJsonRpc(malformedText)[0];
      expect(parseError?.error?.code, 'a parse error is -32700').toBe(-32700);
    } finally {
      await door?.stop();
      archive.dispose();
    }
  });
});
