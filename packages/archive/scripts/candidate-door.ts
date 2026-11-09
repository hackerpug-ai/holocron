/**
 * DPRB-002 — judge one archive candidate's door on its own version URL, before
 * it may take traffic.
 *
 *   DOOR_TARGET_KEY=<a read-only door key> \
 *     pnpm -C packages/archive run check:candidate-door <door url ending /mcp>
 *
 * What it does. Five checks against exactly one address, in this order, one
 * line each, then one verdict line:
 *
 * 1. `default deny` — a keyless `initialize` answers HTTP 401 with JSON code
 *    `KEY_UNKNOWN` and `WWW-Authenticate: Bearer`. A door that answers anything
 *    else first (a missing var, a missing binding) fails here, which is how a
 *    deliberately broken candidate is caught.
 * 2. `handshake` — the official `@modelcontextprotocol/sdk` 1.30.0 `Client`
 *    initializes over `StreamableHTTPClientTransport` and reports serverInfo
 *    name `holocron-archive` with the `tools` capability.
 * 3. `stateless` — a raw `initialize` with the key answers 200 and never sets
 *    `mcp-session-id`. The door builds a transport per request
 *    (`sessionIdGenerator: undefined`), so a session header means the address is
 *    not the door this repo builds.
 * 4. `catalog` — `client.listTools()` returns exactly the tool names THIS
 *    checkout's door advertises: every `catalog.ts` row plus every
 *    `dispositions.ts` row marked `listed`. The expected set is read from those
 *    modules at run time and never written as a literal, so a candidate built
 *    from another checkout is caught by name. `listTools()` also compiles every
 *    advertised outputSchema, so a schema the SDK cannot parse fails here.
 * 5. `admission` — `tools/call` of the reserved `delete_document` with a
 *    read-only key answers `isError: true` naming `KEY_SCOPE_MISSING` and
 *    `archive:write`.
 *
 * What it never does:
 *
 * - It never writes. The only `tools/call` is the reserved `delete_document`,
 *   which is registered with no executable handler (endpoint.ts), so even a
 *   candidate with broken admission cannot change content. The key it needs is
 *   read-only by contract.
 * - It never prints the key, and it never takes a key from argv: `DOOR_TARGET_KEY`
 *   only, so the secret stays out of `ps` and shell history.
 * - It never deploys, promotes or rolls back. Judging a version here is what
 *   keeps that version from taking traffic.
 *
 * Exit codes: 0 = PASS, 1 = FAIL, 2 = usage or missing key (before any request).
 *
 * The reason words `DOOR_HTTP HTTP <status>`, `DOOR_KEY_REFUSED <code>`,
 * `DOOR_UNREACHABLE <message>` and `DOOR_NOT_MCP <what was seen>` are DPRB-001's
 * door verdict words, restated here on purpose: this script is the candidate
 * half of the same contract and must not import `packages/monitor`.
 *
 * Only `node:` and web-standard APIs are used, so the root `tsgo --noEmit`
 * checks it and bun runs it unchanged.
 */
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import {
  StreamableHTTPClientTransport,
  StreamableHTTPError,
} from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { catalog } from '../src/door/catalog';
import { dispositions } from '../src/door/dispositions';

/** The one serverInfo name a candidate door must answer with. */
const SERVER_NAME = 'holocron-archive';

/**
 * The one name the door reserves without implementing (reserved-denials.ts).
 * It is the only tool this check ever calls, because it cannot write.
 */
const RESERVED_TOOL_NAME = 'delete_document';
const RESERVED_TOOL_SCOPE = 'archive:write';
const RESERVED_ARGUMENTS = { documentId: 'candidate-door-check' } as const;

/** The door's own codes for "no such key" and "this key lacks the scope". */
const UNKNOWN_KEY_CODE = 'KEY_UNKNOWN';
const MISSING_SCOPE_CODE = 'KEY_SCOPE_MISSING';

/** The two stderr lines, one per usage mistake, and the exit code they leave with. */
const USAGE_LINE =
  'usage: check:candidate-door <door url ending /mcp> (key in env DOOR_TARGET_KEY)';
const MISSING_KEY_LINE = 'DOOR_TARGET_KEY is not set';
const USAGE_EXIT_CODE = 2;

/** The protocol version the check's raw `initialize` asks for. */
const PROTOCOL_VERSION = '2025-06-18';

/** How long one HTTP answer gets. A door that stalls is not a slow door. */
const REQUEST_TIMEOUT_MS = 20_000;

/** How many names a `catalog: FAIL` line shows per side. */
const NAMES_SHOWN = 5;

/** How much of a detail one line carries. */
const DETAIL_LIMIT = 200;

/** The raw body one check POSTs to learn how the door answers before the SDK. */
const INITIALIZE_REQUEST = {
  jsonrpc: '2.0',
  id: 1,
  method: 'initialize',
  params: {
    protocolVersion: PROTOCOL_VERSION,
    capabilities: {},
    clientInfo: { name: 'holocron-archive-candidate-door-check', version: '1.0.0' },
  },
} as const;

/** One raw HTTP answer: the status, the two headers this check reads, the body. */
type RawAnswer = {
  readonly status: number;
  readonly sessionId: string | null;
  readonly wwwAuthenticate: string | null;
  readonly text: string;
};

/** What `handshake` leaves behind: a line for the report, and a client to reuse. */
type Opened = {
  readonly line: string;
  readonly client?: Client;
};

/**
 * A `tools/call` answer as this check reads it. The SDK's declared return is a
 * union that also carries the pre-2024 compatibility shape, so the two fields
 * this check needs are narrowed out of `unknown` instead of assumed.
 */
type ToolAnswer = {
  readonly isError: boolean;
  readonly content: readonly unknown[];
};

/** The text parts of a `tools/call` answer's content, joined into one line. */
function textOfContent(content: readonly unknown[]): string {
  const parts: string[] = [];
  for (const item of content) {
    if (typeof item !== 'object' || item === null) continue;
    const entry = item as { type?: unknown; text?: unknown };
    if (entry.type === 'text' && typeof entry.text === 'string') parts.push(entry.text);
  }
  return parts.join(' ').trim();
}

/** Narrows a `tools/call` return to the two fields this check judges. */
function toolAnswerOf(result: unknown): ToolAnswer | undefined {
  if (typeof result !== 'object' || result === null) return undefined;
  const content = (result as { content?: unknown }).content;
  if (!Array.isArray(content)) return undefined;
  const isError = (result as { isError?: unknown }).isError;
  return { isError: isError === true, content: content as readonly unknown[] };
}

/** The sentinel a timed-out `await` resolves to, instead of a throw. */
const TIMED_OUT = Symbol('timed out');

/** One stderr line, then exit 2 — before any request is sent. */
function refuse(message: string): never {
  process.stderr.write(`${message}\n`);
  process.exit(USAGE_EXIT_CODE);
}

/** Collapses any text to one bounded line, so a check line stays a line. */
function oneLine(text: string): string {
  const collapsed = text.replace(/\s+/gu, ' ').trim();
  return collapsed.length <= DETAIL_LIMIT ? collapsed : `${collapsed.slice(0, DETAIL_LIMIT)}…`;
}

/** A thrown value as one bounded line. The key is never part of a message. */
function detail(error: unknown): string {
  return oneLine(error instanceof Error ? error.message : String(error));
}

/**
 * The `code` a door's refusal body carries, or null when the body is not JSON.
 * The body is `{code, message, action}` (auth.ts), and the SDK's error message
 * wraps it after the endpoint text, so the first JSON object in the message wins.
 */
function refusalCode(text: string): string | null {
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start === -1 || end <= start) return null;
  try {
    const parsed = JSON.parse(text.slice(start, end + 1)) as unknown;
    if (typeof parsed !== 'object' || parsed === null) return null;
    const code = (parsed as { code?: unknown }).code;
    return typeof code === 'string' ? code : null;
  } catch {
    return null;
  }
}

/** True when the 401 carried the header a bearer client reads. */
function hasBearerChallenge(value: string | null): boolean {
  return value !== null && /^bearer\b/iu.test(value.trim());
}

/**
 * The one JSON-RPC message in a raw answer.
 *
 * The door answers JSON when the caller accepts only `application/json`, and an
 * SSE body (`event: message` / `data: {…}`) when it accepts `text/event-stream`,
 * which this check does. Both shapes are read here; nothing is invented when
 * neither parses.
 */
function jsonRpcMessage(text: string): unknown {
  const trimmed = text.trim();
  if (trimmed.startsWith('{')) {
    try {
      return JSON.parse(trimmed) as unknown;
    } catch {
      return undefined;
    }
  }
  for (const line of text.split('\n')) {
    const data = line.trim();
    if (!data.startsWith('data:')) continue;
    try {
      return JSON.parse(data.slice('data:'.length).trim()) as unknown;
    } catch {}
  }
  return undefined;
}

/** `serverInfo.name` of an initialize answer, when the answer has one. */
function serverInfoName(message: unknown): string | undefined {
  if (typeof message !== 'object' || message === null) return undefined;
  const result = (message as { result?: unknown }).result;
  if (typeof result !== 'object' || result === null) return undefined;
  const serverInfo = (result as { serverInfo?: unknown }).serverInfo;
  if (typeof serverInfo !== 'object' || serverInfo === null) return undefined;
  const name = (serverInfo as { name?: unknown }).name;
  return typeof name === 'string' ? name : undefined;
}

/**
 * POSTs the check's one `initialize` and returns what the door answered.
 *
 * `key` is null for the `default deny` case, which is the only request that must
 * carry no Authorization header at all.
 */
async function rawInitialize(url: URL, key: string | null): Promise<RawAnswer> {
  const headers: Record<string, string> = {
    'content-type': 'application/json',
    accept: 'application/json, text/event-stream',
  };
  if (key !== null) headers.authorization = `Bearer ${key}`;

  const response = await fetch(url, {
    method: 'POST',
    headers,
    body: JSON.stringify(INITIALIZE_REQUEST),
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  const text = await response.text();
  return {
    status: response.status,
    sessionId: response.headers.get('mcp-session-id'),
    wwwAuthenticate: response.headers.get('www-authenticate'),
    text,
  };
}

/** Check 1 — the door refuses a keyless caller before it reads anything else. */
async function defaultDeny(url: URL): Promise<string> {
  const expected = 'expected HTTP 401 KEY_UNKNOWN, got';
  let answer: RawAnswer;
  try {
    answer = await rawInitialize(url, null);
  } catch (error) {
    return `default deny: FAIL ${expected} unreachable ${detail(error)}`;
  }
  if (answer.status !== 401) {
    return `default deny: FAIL ${expected} HTTP ${answer.status}`;
  }
  const code = refusalCode(answer.text);
  if (code === null) {
    return `default deny: FAIL ${expected} 401 without a JSON code`;
  }
  if (code !== UNKNOWN_KEY_CODE) {
    return `default deny: FAIL ${expected} ${code}`;
  }
  if (!hasBearerChallenge(answer.wwwAuthenticate)) {
    return `default deny: FAIL ${expected} 401 ${code} without www-authenticate Bearer`;
  }
  return 'default deny: ok 401 KEY_UNKNOWN';
}

/** Resolves `work`, or `TIMED_OUT` after `REQUEST_TIMEOUT_MS`. Never throws for the clock. */
async function withinTimeout<T>(work: Promise<T>): Promise<T | typeof TIMED_OUT> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<typeof TIMED_OUT>((resolve) => {
    timer = setTimeout(() => resolve(TIMED_OUT), REQUEST_TIMEOUT_MS);
  });
  try {
    return await Promise.race([work, timeout]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

/**
 * A failed handshake as `handshake: FAIL <reason> <detail>`, in DPRB-001's
 * words: `DOOR_HTTP HTTP <status>`, `DOOR_KEY_REFUSED <code>`,
 * `DOOR_UNREACHABLE <message>` or `DOOR_NOT_MCP <what was seen>`.
 */
function reasonOf(error: unknown): string {
  if (error instanceof StreamableHTTPError) {
    if (error.code === 401) {
      return `DOOR_KEY_REFUSED ${refusalCode(error.message) ?? 'HTTP 401'}`;
    }
    if (error.code !== undefined && error.code > 0) {
      return `DOOR_HTTP HTTP ${String(error.code)}`;
    }
  }
  if (error instanceof TypeError || (error instanceof Error && error.name === 'AbortError')) {
    return `DOOR_UNREACHABLE ${detail(error)}`;
  }
  return `DOOR_NOT_MCP ${detail(error)}`;
}

/** Check 2 — a real SDK client opens the door and finds the archive behind it. */
async function handshake(url: URL, key: string): Promise<Opened> {
  const transport = new StreamableHTTPClientTransport(url, {
    requestInit: { headers: { authorization: `Bearer ${key}` } },
  });
  const client = new Client({ name: 'holocron-archive-candidate-door-check', version: '1.0.0' });
  const failed = async (line: string): Promise<Opened> => {
    await client.close().catch(() => undefined);
    return { line };
  };

  let connected: Awaited<ReturnType<Client['connect']>> | typeof TIMED_OUT;
  try {
    connected = await withinTimeout(client.connect(transport));
  } catch (error) {
    return failed(`handshake: FAIL ${reasonOf(error)}`);
  }
  if (connected === TIMED_OUT) {
    return failed(`handshake: FAIL DOOR_UNREACHABLE no answer within ${REQUEST_TIMEOUT_MS}ms`);
  }

  const server = client.getServerVersion();
  if (server?.name !== SERVER_NAME) {
    return failed(`handshake: FAIL DOOR_NOT_MCP serverInfo ${server?.name ?? 'is missing'}`);
  }
  const capabilities = client.getServerCapabilities();
  if (capabilities?.tools === undefined) {
    const seen = Object.keys(capabilities ?? {}).join(',');
    return failed(
      `handshake: FAIL DOOR_NOT_MCP no tools capability in ${seen === '' ? 'no capabilities' : seen}`
    );
  }
  return { line: `handshake: ok ${SERVER_NAME}`, client };
}

/** Check 3 — the door answers with the key and keeps no session. */
async function stateless(url: URL, key: string): Promise<string> {
  let answer: RawAnswer;
  try {
    answer = await rawInitialize(url, key);
  } catch (error) {
    return `stateless: FAIL ${detail(error)}`;
  }
  if (answer.status !== 200) {
    return `stateless: FAIL expected HTTP 200, got HTTP ${answer.status}`;
  }
  if (answer.sessionId !== null) {
    return `stateless: FAIL a session header was set (${answer.sessionId})`;
  }
  const message = jsonRpcMessage(answer.text);
  if (message === undefined) {
    return `stateless: FAIL no JSON-RPC answer in ${oneLine(answer.text)}`;
  }
  const server = serverInfoName(message);
  if (server !== SERVER_NAME) {
    return `stateless: FAIL serverInfo ${server ?? 'is missing'} in ${oneLine(answer.text)}`;
  }
  return 'stateless: ok no mcp-session-id';
}

/** The first `NAMES_SHOWN` names of a difference, in the catalog's own order. */
function firstNames(names: readonly string[]): string {
  return names.slice(0, NAMES_SHOWN).join(', ');
}

/** Check 4 — the door advertises exactly the tool set this checkout declares. */
async function catalogLine(client: Client, expected: ReadonlySet<string>): Promise<string> {
  let advertised: string[];
  try {
    const answer = await client.listTools();
    advertised = answer.tools.map((tool) => tool.name);
  } catch (error) {
    return `catalog: FAIL ${detail(error)}`;
  }
  const seen = new Set(advertised);
  const missing = [...expected].filter((name) => !seen.has(name));
  const extra = [...seen].filter((name) => !expected.has(name));
  if (missing.length === 0 && extra.length === 0) {
    return `catalog: ok ${advertised.length} tools`;
  }
  return `catalog: FAIL missing ${missing.length}: ${firstNames(missing)}; extra ${extra.length}: ${firstNames(extra)}`;
}

/** Check 5 — the reserved name refuses a read-only key by naming the scope. */
async function admission(client: Client): Promise<string> {
  let returned: unknown;
  try {
    returned = await client.callTool({
      name: RESERVED_TOOL_NAME,
      arguments: { ...RESERVED_ARGUMENTS },
    });
  } catch (error) {
    return `admission: FAIL ${detail(error)}`;
  }
  const answer = toolAnswerOf(returned);
  if (answer === undefined) {
    return `admission: FAIL the reserved call answered no content: ${oneLine(JSON.stringify(returned))}`;
  }
  const text = textOfContent(answer.content);
  if (!answer.isError) {
    return `admission: FAIL the reserved call answered no isError: ${oneLine(text)}`;
  }
  if (!text.includes(MISSING_SCOPE_CODE) || !text.includes(RESERVED_TOOL_SCOPE)) {
    return `admission: FAIL ${oneLine(text)}`;
  }
  return `admission: ok ${MISSING_SCOPE_CODE} ${RESERVED_TOOL_SCOPE}`;
}

/** True for a line that passed: `<check>: ok`, then a detail or the line's end. */
function isOk(line: string): boolean {
  return /^[a-z][a-z ]*: ok(?: |$)/u.test(line);
}

/** The whole run: parse usage, judge the address, print, exit. */
async function main(): Promise<void> {
  // pnpm strips a leading `--` from a script's arguments, but SHIP-001's
  // promotion command may forward one, so a literal `--` is never the URL.
  const url = process.argv.slice(2).find((argument) => argument !== '--');
  if (url === undefined) refuse(USAGE_LINE);

  let target: URL;
  try {
    target = new URL(url);
  } catch {
    refuse(USAGE_LINE);
  }
  if (target.protocol !== 'http:' && target.protocol !== 'https:') refuse(USAGE_LINE);

  // The key comes from the environment only: argv is world-readable through `ps`.
  const key = process.env.DOOR_TARGET_KEY;
  if (key === undefined || key.trim() === '') refuse(MISSING_KEY_LINE);

  const expected = new Set<string>([
    ...catalog.map((row) => row.name),
    ...dispositions.filter((dead) => dead.listed).map((dead) => dead.name),
  ]);

  const lines: string[] = [];
  lines.push(await defaultDeny(target));

  const opened = await handshake(target, key.trim());
  lines.push(opened.line);
  if (opened.client === undefined) {
    lines.push('stateless: FAIL not reached');
    lines.push('catalog: FAIL not reached');
    lines.push('admission: FAIL not reached');
  } else {
    try {
      lines.push(await stateless(target, key.trim()));
      lines.push(await catalogLine(opened.client, expected));
      lines.push(await admission(opened.client));
    } finally {
      await opened.client.close().catch(() => undefined);
    }
  }

  const passing = lines.every(isOk);
  lines.push(`candidate door: ${passing ? 'PASS' : 'FAIL'}`);
  process.stdout.write(`${lines.join('\n')}\n`);
  process.exitCode = passing ? 0 : 1;
}

await main();
