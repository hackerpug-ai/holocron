/**
 * DOOR-004 / DOOR-005 — the archive door's MCP endpoint at `/mcp`.
 *
 * Stateless Streamable HTTP, the same per-request shape as the device gateway
 * (`packages/platform/src/mcp/gateway.ts`): one `McpServer` and one
 * `WebStandardStreamableHTTPServerTransport` are built for each request and
 * dropped when it answers. Nothing is held at module level, so the door keeps no
 * session between requests and never issues an `mcp-session-id` header.
 *
 * DOOR-005 puts client identity in front of all of it. The order in
 * `handleDoor` is the rule: extract the bearer, hash it, read the row from D1,
 * decide — and only an admitted request reaches a server or a transport. A
 * refused one is answered as a `401` JSON body `{code, message, action}` with
 * `WWW-Authenticate: Bearer`, readable by curl with no MCP handshake.
 *
 * The door still serves no tool: DOOR-010 registers the first one. Until then
 * `tools/list` would be `Method not found`, because the SDK installs that
 * handler only when a tool is registered, so the door registers one of its own
 * that answers an empty `tools` array. DOOR-010 replaces it — the SDK refuses
 * two handlers for one method.
 *
 * `_env` was unused through DOOR-004; it now carries the `DB` binding the key
 * lookup reads.
 */

import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js';
import { ListToolsRequestSchema } from '@modelcontextprotocol/sdk/types.js';
import type { Env } from '../index';
import { type DoorDatabase, refusalResponse, resolveClient } from './auth';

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
 *
 * The empty `tools/list` handler is registered here because the door serves no
 * tool yet: the SDK's own `tools/list` handler exists only after the first
 * `registerTool`, so an unmodified server answers `Method not found`. DOOR-010
 * removes this registration when it adds the first tool.
 */
export function createDoorServer(): McpServer {
  // The `tools` capability is advertised because the empty `tools/list` answer
  // below is a tool-list surface: the SDK's `setRequestHandler` refuses a
  // `tools/list` handler on a server that does not claim it.
  const server = new McpServer(
    { name: SERVER_NAME, version: SERVER_VERSION },
    { capabilities: { tools: {} } }
  );
  server.server.setRequestHandler(ListToolsRequestSchema, async () => ({ tools: [] }));
  return server;
}

/**
 * The `DB` binding, read through a local structural type so no Workers ambient
 * types are imported here (the same reason `Env` is local).
 *
 * A door with no binding is a misconfiguration, not a caller's fault: it throws,
 * which workerd answers as a `500`, instead of admitting anyone.
 */
function doorDatabase(env: Env): DoorDatabase {
  const bound = (env as Env & { readonly DB?: DoorDatabase }).DB;
  if (bound === undefined) {
    throw new Error('the door needs its DB binding: wrangler.jsonc d1_databases[0] is DB');
  }
  return bound;
}

/**
 * Answers one `/mcp` request over Streamable HTTP.
 *
 * The key check comes first, on every request, before anything else is built: a
 * refused caller never reaches a server, a transport or a tool. `DB` is read
 * here and nowhere cached, so `holo clients revoke` applies on the next call.
 *
 * `sessionIdGenerator: undefined` is the whole stateless rule: the transport
 * keeps no session, so it never sets `mcp-session-id` and the SDK answers a body
 * that is not JSON with HTTP `400` and JSON-RPC `-32700` by itself. The door adds
 * no handling of its own for that case. JSON response mode is chosen from the
 * request's `Accept` header, so a client that accepts only `application/json`
 * gets one JSON body and a client that accepts `text/event-stream` gets the
 * stream it asked for.
 */
export async function handleDoor(request: Request, env: Env): Promise<Response> {
  const decision = await resolveClient(doorDatabase(env), request);
  if (!decision.admitted) return refusalResponse(decision);

  const server = createDoorServer();
  const wantsStream = (request.headers.get('accept') ?? '').includes('text/event-stream');
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: !wantsStream,
  });
  await server.connect(transport);
  return transport.handleRequest(request);
}
