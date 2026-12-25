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
 * identity. The SDK refuses two handlers for one method, so the public
 * `tools/list` handler is installed once, after every registration.
 *
 * TOOL-001 adds the other half of the surface: `dispositions.ts` names every
 * pre-split tool the split moved or retired, and each row is registered here
 * through the same public `registerTool`. A dead name's handler answers the
 * row's own refusal and reads no input, no scope and no row, so a call to a name
 * the archive no longer runs costs nothing and stores nothing. The 36 listed
 * dead names stay in `tools/list` — a client that checks the list before calling
 * never reaches the door — while the 6 retired aliases answer and stay unlisted,
 * as they were on the device.
 *
 * `env` carried the `DB` binding the key lookup reads; it now also carries the
 * `PUBLIC_DOCS_ORIGIN` a public row's `shareUrl` is built from.
 *
 * TOOL-003 adds the meaning search's two provider bindings to the tool context
 * (`AI` and `VECTORIZE`, both optional) and passes each catalog row's
 * `outputSchema` through the registration, so a row that declares an answer
 * schema is both validated by the SDK and advertised by `tools/list`. A row's
 * `aliases` are registered from that same row and left unlisted.
 */

import { McpServer, type RegisteredTool } from '@modelcontextprotocol/sdk/server/mcp.js';
import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js';
import { normalizeObjectSchema } from '@modelcontextprotocol/sdk/server/zod-compat.js';
import { toJsonSchemaCompat } from '@modelcontextprotocol/sdk/server/zod-json-schema-compat.js';
import { ListToolsRequestSchema } from '@modelcontextprotocol/sdk/types.js';
import type { Env } from '../index';
import { admit } from './admission';
import { readArchiveState } from './archive-state';
import { type DoorDatabase, refusalResponse, resolveClient } from './auth';
import { type CatalogRow, catalog } from './catalog';
import { DEAD_NAME_INPUT_SCHEMA, type Disposition, dispositions } from './dispositions';
import { type DoorTextContent, toolFailure } from './errors';
import { RESERVED_DENIAL } from './reserved-denials';
import type { DoorDocumentDatabase, DoorToolContext } from './tools/documents';
import type { DoorEmbeddingBindings } from './tools/hybrid';

/** The name the cloud door announces in `initialize`. */
export const SERVER_NAME = 'holocron-archive';

/** A MAJOR step from the device gateway's `holocron-postgres` 1.0.0. */
export const SERVER_VERSION = '2.0.0';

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

/** The empty JSON Schema the SDK's default list handler uses when a tool declares no input. */
const EMPTY_OBJECT_JSON_SCHEMA = { type: 'object', properties: {} } as const;

/**
 * One executable catalog row's `tools/list` definition, built from the public
 * `RegisteredTool` metadata the SDK returned.
 *
 * The SDK's own schema conversion is used, so the listed definition matches what
 * normal registration produces; a row that declares no input is listed with the
 * empty object schema the SDK uses.
 *
 * TOOL-007 — the input schema is the ROW's listing rather than the registration's
 * when the row states one. `registerTool` validated with the registered schema
 * and keeps doing so; a row that advertises more than it validates with is why
 * `CatalogRow.listedInputSchema` exists. Only this function reads it, so the
 * split reaches `tools/list` and nothing else.
 */
function executableDefinition(row: CatalogRow, tool: RegisteredTool): Record<string, unknown> {
  const listedInputSchema = row.listedInputSchema ?? tool.inputSchema;
  const definition: Record<string, unknown> = {
    name: row.name,
    title: tool.title,
    description: tool.description,
    inputSchema: (() => {
      const obj = normalizeObjectSchema(listedInputSchema);
      return obj
        ? toJsonSchemaCompat(obj, { strictUnions: true, pipeStrategy: 'input' })
        : EMPTY_OBJECT_JSON_SCHEMA;
    })(),
    annotations: tool.annotations,
    execution: tool.execution,
    _meta: tool._meta,
  };
  if (tool.outputSchema) {
    const obj = normalizeObjectSchema(tool.outputSchema);
    if (obj) {
      definition.outputSchema = toJsonSchemaCompat(obj, {
        strictUnions: true,
        pipeStrategy: 'output',
      });
    }
  }
  return definition;
}

/**
 * One listed dead name's definition.
 *
 * It states no input at all rather than echoing an empty object schema: the
 * handler reads no argument, so there is nothing for a client to fill in. The
 * `[MOVED`/`[RETIRED` description prefix is how a reader of `tools/list` tells a
 * dead name from a served one, and `readOnlyHint` marks it as the read it is.
 */
function deadDefinition(name: string, tool: RegisteredTool): Record<string, unknown> {
  return {
    name,
    title: tool.title,
    description: tool.description,
    inputSchema: DEAD_NAME_INPUT_SCHEMA,
    annotations: tool.annotations,
    execution: tool.execution,
    _meta: tool._meta,
  };
}

/**
 * Builds one door server. A fresh instance per request is what keeps the door
 * stateless; a module-level server would carry a session between callers.
 *
 * Executable tools are registered by walking `catalog` and nothing else. Every
 * executable handler is wrapped by the one admission decision: a refused call
 * returns the named envelope before the handler runs. The one reserved name is
 * registered as a denial-only SDK callback so the SDK's own tools/call dispatcher
 * reaches it, and it is excluded from the advertised list.
 *
 * The dead pre-split names are registered the same way, from `dispositions.ts`
 * and through the public `registerTool`. Each registers with no `inputSchema`,
 * because the SDK validates a caller's arguments before the handler runs and a
 * dead name owes its stated answer whether or not the caller passed any: a loose
 * object schema would turn a call with no arguments into `Input validation
 * error`. The handler answers the row's refusal and touches nothing else — no
 * admission decision, because a dead name reads no row and needs no scope.
 *
 * The public `tools/list` handler is installed after all registrations and
 * before connect: the catalog's definitions, then the listed dead names. The 6
 * retired aliases are registered and deliberately not listed, as on the device.
 *
 * CFW-007 hands the decision the Worker's `DOOR_MODE` var, so the production
 * write lock is one branch of the same decision rather than a second gate.
 * AWJ-002 hands it the archive's pause the same way, read from D1 on every write
 * call so `holo archive pause` and `resume` need no deploy. A read call never
 * asks, so it costs nothing and cannot fail on the pause.
 */
export function createDoorServer(ctx: DoorToolContext, doorMode?: string): McpServer {
  // The `tools` capability is advertised because `tools/list` is a tool-list
  // surface: the SDK's `setRequestHandler` refuses a `tools/list` handler on a
  // server that does not claim it.
  const server = new McpServer(
    { name: SERVER_NAME, version: SERVER_VERSION },
    { capabilities: { tools: {} } }
  );

  // The ordinary registration loop. `admit` is called inside it, so a tool
  // added to the catalog later is covered with no new code. A refused call
  // returns before the handler is invoked, so a refused save stores nothing.
  //
  // TOOL-003 adds two things to this loop and nothing else: the row's
  // `outputSchema` is passed through so the SDK validates the answer and
  // `tools/list` advertises it, and each row's `aliases` are registered from the
  // same row — same scope, same schemas, same handler — while staying out of
  // `executableTools`, which is what keeps them unlisted.
  //
  // TOOL-007 keeps the ROW beside its registration instead of only the name, so
  // the list handler can read what the row lists (`listedInputSchema`) without
  // this loop registering anything differently: `inputSchema` here is still the
  // one the SDK validates with.
  const executableTools: { readonly row: CatalogRow; readonly tool: RegisteredTool }[] = [];
  for (const row of catalog) {
    const registration = {
      description: row.description,
      inputSchema: row.inputSchema,
      annotations: row.annotations,
      ...(row.outputSchema === undefined ? {} : { outputSchema: row.outputSchema }),
    };
    const handler = async (input: unknown) => {
      const archiveState = row.annotations.readOnlyHint ? 'live' : await readArchiveState(ctx.db);
      const decision = admit(ctx.client, row, doorMode, archiveState);
      if (!decision.admitted) return toolFailure(decision.refusal);
      return placeToolResult(await row.handler(input, ctx));
    };
    const tool = server.registerTool(row.name, registration, handler);
    executableTools.push({ row, tool });
    for (const alias of row.aliases ?? []) {
      server.registerTool(alias, registration, handler);
    }
  }

  // The dead pre-split names (TOOL-001). Registered before the list handler so
  // the SDK's tools/call dispatcher reaches each one's own answer by name, and
  // kept beside the row so the list can state which names are advertised.
  const deadTools: { readonly row: Disposition; readonly tool: RegisteredTool }[] = [];
  for (const dead of dispositions) {
    const tool = server.registerTool(
      dead.name,
      { description: dead.description, annotations: { readOnlyHint: true } },
      async () => toolFailure(dead.answer)
    );
    deadTools.push({ row: dead, tool });
  }

  // The sole denial-only SDK callback. The reserved name is callable through
  // tools/call so the SDK's own dispatcher reaches this branch, but it is never
  // advertised as an available tool. Missing-scope refusal comes first; a
  // reserved policy always ends in a truthful refusal. The endpoint fails
  // closed if the policy ever produces admitted:true.
  server.registerTool(
    RESERVED_DENIAL.name,
    {
      description: 'Reserved: document deletion is not available at this door.',
    },
    async () => {
      // Refused whatever the archive's state is, so the pause is not read.
      const decision = admit(ctx.client, RESERVED_DENIAL, doorMode, 'live');
      const refused = decision.admitted ? RESERVED_DENIAL.unavailable : decision.refusal;
      return toolFailure(refused);
    }
  );

  // Install the public tools/list handler AFTER all registrations and BEFORE
  // connect. The replacement derives the executable definitions solely from the
  // unchanged catalog and the public RegisteredTool metadata the SDK returned,
  // excluding the one unavailable reservation for every role, then appends the
  // dead names the table marks as listed.
  server.server.setRequestHandler(ListToolsRequestSchema, async () => ({
    tools: [
      ...executableTools.map(({ row, tool }) => executableDefinition(row, tool)),
      ...deadTools
        .filter(({ row }) => row.listed)
        .map(({ row, tool }) => deadDefinition(row.name, tool)),
    ],
  }));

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
 * The public reader origin `shareUrl` is built from.
 *
 * Read structurally, like `DB` and `DOOR_MODE`, because a deployed Worker can
 * omit a var the local `Env` type declares. Without it, `shareUrl` used to read
 * `undefined/d/<token>` — a link that looks valid and is not. It throws instead,
 * which workerd answers as a `500` on the first request rather than serving a
 * broken URL, so a misconfigured deploy cannot look healthy.
 */
function doorPublicDocsOrigin(env: Env): string {
  const bound = (env as Env & { readonly PUBLIC_DOCS_ORIGIN?: unknown }).PUBLIC_DOCS_ORIGIN;
  if (typeof bound !== 'string' || bound.trim() === '') {
    throw new Error(
      'the door needs its reader origin: wrangler.jsonc vars.PUBLIC_DOCS_ORIGIN must be a non-empty URL'
    );
  }
  return bound.trim();
}

/**
 * CFW-007 — the door's write mode, read from the Worker's own `DOOR_MODE` var.
 *
 * Read structurally rather than through `Env`: `src/index.ts` declares `Env`
 * locally and this module imports no Workers ambient types, exactly as
 * `doorDatabase` reads `DB`. Absent means the door is live; `read-only` pauses
 * every catalog row whose `readOnlyHint` is false.
 */
function doorModeOf(env: Env): string | undefined {
  const bound = (env as Env & { readonly DOOR_MODE?: unknown }).DOOR_MODE;
  return typeof bound === 'string' ? bound : undefined;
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
  // Both required vars are read before the key check: a misconfigured deploy
  // fails closed for every caller instead of serving a broken shareUrl.
  const publicDocsOrigin = doorPublicDocsOrigin(env);
  const decision = await resolveClient(db, request);
  if (!decision.admitted) return refusalResponse(decision);

  const ctx: DoorToolContext & DoorEmbeddingBindings = {
    db,
    client: decision.client,
    publicDocsOrigin,
    // TOOL-003 — the meaning leg's provider bindings. Both are optional: the
    // production block of `wrangler.jsonc` binds neither during this sprint, and
    // a door with no provider must refuse a meaning search by name rather than
    // fail to boot.
    ai: env.AI,
    vectorize: env.VECTORIZE,
  };

  const server = createDoorServer(ctx, doorModeOf(env));
  const wantsStream = (request.headers.get('accept') ?? '').includes('text/event-stream');
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: !wantsStream,
  });
  await server.connect(transport);
  return transport.handleRequest(request);
}
