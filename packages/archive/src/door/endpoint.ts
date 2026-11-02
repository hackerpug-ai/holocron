/**
 * DOOR-004 — the archive door's MCP endpoint at `/mcp`.
 *
 * Stateless Streamable HTTP, the same per-request shape as the device gateway
 * (`packages/platform/src/mcp/gateway.ts`): one `McpServer` and one
 * `WebStandardStreamableHTTPServerTransport` are built for each request and
 * dropped when it answers. Nothing is held at module level, so the door keeps no
 * session between requests and never issues an `mcp-session-id` header.
 *
 * The door serves no tool yet: DOOR-010 registers the first one, and DOOR-005
 * makes the door refuse a request that carries no issued key. Until then
 * `initialize` and `ping` are the whole surface, which is exactly what
 * `tests/sprint-01/door-endpoint.test.ts` proves on real workerd.
 *
 * `_env` is unused today and stays in the signature because every later door
 * task reads a binding (`DB`, `FILES`) here instead of rebuilding the entry.
 */

import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js';
import type { Env } from '../index';

/** The name the cloud door announces in `initialize`. */
export const SERVER_NAME = 'holocron-archive';

/** A MAJOR step from the device gateway's `holocron-postgres` 1.0.0. */
export const SERVER_VERSION = '2.0.0';

/** One text item of an MCP tool result. */
export type DoorTextContent = {
  readonly type: 'text';
  readonly text: string;
};

/** What a door tool handler returns: always text, plus structure when it is an object. */
export type DoorToolResult = {
  readonly content: DoorTextContent[];
  readonly structuredContent?: Record<string, unknown>;
};

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * The door's one result placement rule.
 *
 * An object result goes in `structuredContent` and is mirrored as canonical JSON
 * text in `content`; any other result — including the bare `null` of a
 * `get_document` miss — is text only, because MCP's `structuredContent` is an
 * object by protocol and an array or a `null` there would be rejected by
 * `CallToolResultSchema`. Callers must not branch on the output shape anywhere
 * else.
 */
export function placeToolResult(result: unknown): DoorToolResult {
  const content: DoorTextContent[] = [{ type: 'text', text: JSON.stringify(result) }];
  return isPlainObject(result) ? { content, structuredContent: result } : { content };
}

/**
 * Builds one door server. A fresh instance per request is what keeps the door
 * stateless; a module-level server would carry a session between callers.
 */
export function createDoorServer(): McpServer {
  return new McpServer({ name: SERVER_NAME, version: SERVER_VERSION });
}

/**
 * Answers one `/mcp` request over Streamable HTTP.
 *
 * `sessionIdGenerator: undefined` is the whole stateless rule: the transport
 * keeps no session, so it never sets `mcp-session-id` and the SDK answers a body
 * that is not JSON with HTTP `400` and JSON-RPC `-32700` by itself. The door adds
 * no handling of its own for that case. JSON response mode is chosen from the
 * request's `Accept` header, so a client that accepts only `application/json`
 * gets one JSON body and a client that accepts `text/event-stream` gets the
 * stream it asked for.
 */
export async function handleDoor(request: Request, _env: Env): Promise<Response> {
  const server = createDoorServer();
  const wantsStream = (request.headers.get('accept') ?? '').includes('text/event-stream');
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: !wantsStream,
  });
  await server.connect(transport);
  return transport.handleRequest(request);
}
