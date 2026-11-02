/**
 * DOOR-004 / DOOR-005 / DOOR-010 — the archive door's MCP endpoint at `/mcp`.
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
 * DOOR-010 replaces the empty `tools/list` answer with registration from
 * `catalog.ts`, the one table of served tools. The admitted client — the only
 * source of a save's writer identity — is handed to each handler as its context,
 * so a tool never re-resolves the bearer and never trusts the caller's input for
 * identity. The SDK refuses two handlers for one method, so the fallback empty
 * handler is registered only when the catalog is empty.
 *
 * `_env` carried the `DB` binding the key lookup reads; it now also carries the
 * `PUBLIC_DOCS_ORIGIN` a public row's `shareUrl` is built from.
 */

import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js';
import { ListToolsRequestSchema } from '@modelcontextprotocol/sdk/types.js';
import type { Env } from '../index';
import { type DoorDatabase, refusalResponse, resolveClient } from './auth';
import { catalog } from './catalog';
import type { DoorDocumentDatabase, DoorToolContext } from './tools/documents';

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
  readonly isError?: boolean;
};

/** The `DB` binding as the door uses it: auth's slice plus the document slice. */
type DoorBinding = DoorDatabase & DoorDocumentDatabase;

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * True when a handler already answered with a named failure envelope
 * (`errors.ts`'s `toolFailure`), which is passed through untouched rather than
 * re-wrapped as a value. A refusal must reach the caller as `isError: true`.
 */
function isDoorToolFailure(
  value: unknown
): value is { readonly isError: true; readonly content: DoorTextContent[] } {
  if (!isPlainObject(value)) return false;
  const { isError, content } = value;
  if (isError !== true || !Array.isArray(content) || content.length === 0) return false;
  return content.every(
    (item) => isPlainObject(item) && item.type === 'text' && typeof item.text === 'string'
  );
}

/**
 * The door's one result placement rule.
 *
 * A named failure (`toolFailure`) passes through as `isError: true` with its one
 * text item. An object result goes in `structuredContent` and is mirrored as
 * canonical JSON text in `content`; any other result — including the bare `null`
 * of a `get_document` miss — is text only, because MCP's `structuredContent` is
 * an object by protocol and an array or a `null` there would be rejected by
 * `CallToolResultSchema`. Callers must not branch on the output shape anywhere
 * else.
 */
export function placeToolResult(result: unknown): DoorToolResult {
  if (isDoorToolFailure(result)) return { content: result.content, isError: true };
  const content: DoorTextContent[] = [{ type: 'text', text: JSON.stringify(result) }];
  return isPlainObject(result) ? { content, structuredContent: result } : { content };
}

/**
 * Builds one door server. A fresh instance per request is what keeps the door
 * stateless; a module-level server would carry a session between callers.
 *
 * Tools are registered by walking `catalog` and nothing else. With an empty
 * catalog the SDK installs no `tools/list` handler, so the door keeps DOOR-004's
 * explicit empty answer; the SDK refuses a second handler for one method, so the
 * two paths are mutually exclusive.
 */
export function createDoorServer(ctx: DoorToolContext): McpServer {
  // The `tools` capability is advertised because `tools/list` is a tool-list
  // surface: the SDK's `setRequestHandler` refuses a `tools/list` handler on a
  // server that does not claim it.
  const server = new McpServer(
    { name: SERVER_NAME, version: SERVER_VERSION },
    { capabilities: { tools: {} } }
  );

  if (catalog.length === 0) {
    server.server.setRequestHandler(ListToolsRequestSchema, async () => ({ tools: [] }));
    return server;
  }

  for (const row of catalog) {
    server.registerTool(
      row.name,
      {
        description: row.description,
        inputSchema: row.inputSchema,
        annotations: row.annotations,
      },
      async (input) => placeToolResult(await row.handler(input, ctx))
    );
  }
  return server;
}

/**
 * The `DB` binding, read through local structural types so no Workers ambient
 * types are imported here (the same reason `Env` is local).
 *
 * The binding must offer both what auth needs (`prepare`) and what a document
 * save needs (`batch`, D1's transactional all-or-nothing write). A door with no
 * binding — or one missing either half — is a misconfiguration, not a caller's
 * fault: it throws, which workerd answers as a `500`, instead of admitting
 * anyone.
 */
function doorDatabase(env: Env): DoorBinding {
  const bound = (env as Env & { readonly DB?: unknown }).DB;
  if (!isPlainObject(bound) || typeof bound.prepare !== 'function') {
    throw new Error('the door needs its DB binding: wrangler.jsonc d1_databases[0] is DB');
  }
  if (typeof bound.batch !== 'function') {
    throw new Error('the door needs a transactional D1 binding: DB.batch must exist');
  }
  return bound as unknown as DoorBinding;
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
  const db = doorDatabase(env);
  const decision = await resolveClient(db, request);
  if (!decision.admitted) return refusalResponse(decision);

  const ctx: DoorToolContext = {
    db,
    client: decision.client,
    publicDocsOrigin: env.PUBLIC_DOCS_ORIGIN,
  };

  const server = createDoorServer(ctx);
  const wantsStream = (request.headers.get('accept') ?? '').includes('text/event-stream');
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: !wantsStream,
  });
  await server.connect(transport);
  return transport.handleRequest(request);
}
