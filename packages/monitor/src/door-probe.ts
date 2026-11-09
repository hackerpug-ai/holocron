/**
 * DPRB-001 — the monitor's door probe.
 *
 * One module, one job: open the archive door the way a real agent does, say
 * whether it is healthy, and name every way it is not. It runs unchanged in Node
 * (the lane's proofs, any caller on the laptop) and inside workerd (the monitor
 * Worker), because it imports only the official MCP SDK and web-standard APIs —
 * never `packages/archive`, never a Node built-in, never a service binding.
 *
 * Three decisions carry the module:
 *
 * 1. `tools/list` goes out as `client.request(..., ListToolsResultSchema)`.
 *    The SDK's `listTools()` helper is the obvious call and it is wrong here:
 *    SDK 1.30.0 compiles an AJV validator for each advertised `outputSchema`, and
 *    workerd refuses `new Function` with `EvalError: Code generation from strings
 *    disallowed for this context`. The door advertises `outputSchema` on most of
 *    its rows, so the helper would make the monitor blind to its own door.
 * 2. The `fetch` wrapper sets `redirect: 'manual'` and combines the SDK's own
 *    signal with a timeout, so a redirect is never followed (an Access login
 *    page cannot read as a healthy door) and `client.close()` still aborts the
 *    background GET stream the SDK opens after `notifications/initialized`.
 * 3. Nothing rejects. Every failure becomes one verdict, classified by the phase
 *    it happened in, and scrubbed of the key before it is returned — a verdict
 *    is quoted in an alert and an incident row, so it may not carry a credential.
 */
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import {
  StreamableHTTPClientTransport,
  StreamableHTTPError,
} from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import type { FetchLike } from '@modelcontextprotocol/sdk/shared/transport.js';
import { ErrorCode, ListToolsResultSchema, McpError } from '@modelcontextprotocol/sdk/types.js';

/** The `serverInfo.name` the archive door answers. Any other name is not this door. */
const DOOR_SERVER_NAME = 'holocron-archive';

/** The probe's own budget when the caller names none: one minute's watch, ten seconds of wait. */
const DEFAULT_TIMEOUT_MS = 10_000;

/** A verdict's `detail` is quoted in an alert and stored in D1, so it is cut here. */
const DETAIL_LIMIT = 200;

/** How much of an HTTP failure's body survives: enough for `error code: 1042`. */
const BODY_LIMIT = 80;

/** The client name the door's D1 row records in `last_used_at` for the probe's minute. */
const MONITOR_CLIENT = { name: 'holocron-monitor', version: '1.0.0' } as const;

/** The five ways the door can fail to be the working door. */
export type DoorFailure =
  | 'DOOR_UNREACHABLE'
  | 'DOOR_KEY_REFUSED'
  | 'DOOR_HTTP'
  | 'DOOR_NOT_MCP'
  | 'DOOR_NO_TOOLS';

/**
 * The one shape MON-003 counts: healthy carries the door's own name and tool
 * count, unhealthy carries the reason and the detail an alert quotes.
 */
export type DoorVerdict =
  | { readonly ok: true; readonly server: string; readonly toolCount: number; readonly ms: number }
  | {
      readonly ok: false;
      readonly reason: DoorFailure;
      readonly detail: string;
      readonly ms: number;
    };

/** DPRB-001's input contract, exactly as MON-003 will call it. */
export type DoorProbeInput = {
  /** The door's `/mcp` address, exactly as the caller was given it. */
  readonly url: string;
  /** The `archive:read` bearer. It is presented once, and never returned. */
  readonly key: string;
  /** How long one request may take. Defaults to 10000 ms. */
  readonly timeoutMs?: number;
};

/** Which request was in flight when a failure happened: it decides the reason. */
type Phase = 'initialize' | 'tools/list';

/**
 * Opens the door and resolves exactly one verdict. Never rejects.
 *
 * A healthy verdict requires both halves of a real handshake: an initialize
 * answered by a server named `holocron-archive`, and a `tools/list` that lists at
 * least one tool. The client is always closed, including on every failure path.
 */
export async function probeDoor(input: DoorProbeInput): Promise<DoorVerdict> {
  const startedAt = Date.now();
  const timeoutMs = input.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const client = new Client(MONITOR_CLIENT);
  let phase: Phase = 'initialize';

  try {
    const transport = new StreamableHTTPClientTransport(new URL(input.url), {
      // The door's Sprint 01 named bearer, presented exactly as an agent does.
      requestInit: { headers: { authorization: `Bearer ${input.key}` } },
      fetch: timedFetch(timeoutMs),
    });

    await client.connect(transport, { timeout: timeoutMs });

    const server = client.getServerVersion()?.name;
    if (server !== DOOR_SERVER_NAME) {
      // A 2xx that answers MCP is still not this door: DeepWiki is healthy and
      // irrelevant, and letting it pass would hide the archive door being down.
      return failed(startedAt, input.key, 'DOOR_NOT_MCP', `server ${server ?? 'unnamed'}`);
    }

    phase = 'tools/list';
    const answer = await client.request(
      { method: 'tools/list', params: {} },
      ListToolsResultSchema,
      {
        timeout: timeoutMs,
      }
    );
    if (answer.tools.length === 0) {
      return failed(startedAt, input.key, 'DOOR_NO_TOOLS', 'tools/list: 0 tools');
    }

    return { ok: true, server, toolCount: answer.tools.length, ms: Date.now() - startedAt };
  } catch (error) {
    const verdict = classify(error, phase, timeoutMs);
    return failed(startedAt, input.key, verdict.reason, verdict.detail);
  } finally {
    // The SDK's background GET stream is aborted here, so a probe leaves no
    // socket behind. Only this close's own error is swallowed: a close that
    // fails cannot change a verdict that has already been decided.
    try {
      await client.close();
    } catch {
      // Already closed, or never opened.
    }
  }
}

/** One failing verdict, with the key scrubbed out and the detail cut. */
function failed(startedAt: number, key: string, reason: DoorFailure, detail: string): DoorVerdict {
  return { ok: false, reason, detail: seal(detail, key), ms: Date.now() - startedAt };
}

/**
 * The SDK's `fetch`, wrapped so the probe sees what an outside observer sees.
 *
 * `redirect: 'manual'` is load-bearing: the SDK's default fetch follows a
 * redirect, which would land on Cloudflare's Access login page and read as
 * `DOOR_NOT_MCP` instead of an HTTP failure. The signal is an `any` of the SDK's
 * own controller and a per-request timeout, never a replacement — dropping the
 * SDK's signal would make `client.close()` unable to abort the background stream.
 */
function timedFetch(timeoutMs: number): FetchLike {
  return (url, init) => {
    const sdkSignal = init?.signal;
    const signals: AbortSignal[] =
      sdkSignal === null || sdkSignal === undefined
        ? [AbortSignal.timeout(timeoutMs)]
        : [sdkSignal, AbortSignal.timeout(timeoutMs)];
    return fetch(url, { ...init, redirect: 'manual', signal: AbortSignal.any(signals) });
  };
}

/** What the transport produced, read off the error chain rather than its text. */
type TransportFacts =
  | {
      readonly kind: 'http';
      readonly status: number;
      readonly body: string;
      readonly message: string;
    }
  | { readonly kind: 'timeout' }
  | { readonly kind: 'connect'; readonly message: string }
  | { readonly kind: 'other'; readonly message: string };

/**
 * The SDK types `StreamableHTTPError.code` as `number | undefined`. An undefined
 * code is the same "no HTTP status was produced" case as the SDK's own `-1`
 * sentinel, so both read as one non-status here.
 */
const NO_HTTP_STATUS = -1;

/**
 * Reads the facts off the caught error chain.
 *
 * `instanceof StreamableHTTPError` is tested BEFORE `code` is read as an HTTP
 * status, because that class carries the status in `code` while `McpError`
 * carries a JSON-RPC code there (`-32001` is a timeout, not an HTTP status).
 * Node's abort rejects with a `TimeoutError` DOMException; workerd does the same.
 */
function transportFacts(error: unknown): TransportFacts {
  let current: unknown = error;
  const seen = new Set<unknown>();
  let headline: string | null = null;

  while (current !== null && typeof current === 'object' && !seen.has(current)) {
    seen.add(current);
    if (current instanceof StreamableHTTPError) {
      return {
        kind: 'http',
        status: current.code ?? NO_HTTP_STATUS,
        body: httpBody(current),
        message: oneLine(current.message),
      };
    }
    const { name, code, message, cause } = current as {
      readonly name?: unknown;
      readonly code?: unknown;
      readonly message?: unknown;
      readonly cause?: unknown;
    };
    if (typeof message === 'string' && message !== '' && headline === null) headline = message;
    if (name === 'TimeoutError' || name === 'AbortError') return { kind: 'timeout' };
    if (current instanceof McpError && code === ErrorCode.RequestTimeout)
      return { kind: 'timeout' };
    if (current instanceof TypeError) return { kind: 'connect', message: textOf(current) };
    current = cause;
  }

  return { kind: 'other', message: headline ?? 'no answer' };
}

/** The response body the transport folded into its own message, if any. */
function httpBody(error: StreamableHTTPError): string {
  const marker = 'Error POSTing to endpoint: ';
  const at = error.message.lastIndexOf(marker);
  return at < 0 ? '' : error.message.slice(at + marker.length);
}

/**
 * One caught failure as a reason and a detail.
 *
 * A failure after a good initialize is always `DOOR_NO_TOOLS`: the handshake was
 * admitted (D1 was read and stamped), so the door exists and only its tool list
 * failed. A 401 is the door refusing this key, and the door's own `code` and
 * `message` are what the operator needs to read.
 */
function classify(
  error: unknown,
  phase: Phase,
  timeoutMs: number
): { readonly reason: DoorFailure; readonly detail: string } {
  if (phase === 'tools/list') {
    return { reason: 'DOOR_NO_TOOLS', detail: `tools/list: ${causeOf(error)}` };
  }

  const facts = transportFacts(error);
  switch (facts.kind) {
    case 'http': {
      if (facts.status === 401) {
        const refusal = namedRefusal(facts.body);
        return {
          reason: 'DOOR_KEY_REFUSED',
          detail: refusal ?? `HTTP 401${bodyTail(facts.body)}`,
        };
      }
      if (facts.status < 100) {
        // No HTTP status at all: the SDK's `-1` sentinel (or a missing code),
        // which it raises for a 2xx whose content type was neither JSON nor SSE.
        // That is a 2xx that is not a valid initialize result, so it reads as
        // "not this door" rather than as an HTTP status that does not exist.
        return { reason: 'DOOR_NOT_MCP', detail: `initialize: ${facts.message}` };
      }
      return { reason: 'DOOR_HTTP', detail: `HTTP ${facts.status}${bodyTail(facts.body)}` };
    }
    case 'timeout':
      return { reason: 'DOOR_UNREACHABLE', detail: `timeout after ${timeoutMs} ms` };
    case 'connect':
      return { reason: 'DOOR_UNREACHABLE', detail: `connect: ${facts.message}` };
    default:
      // An unsupported protocol version, an initialize result that fails
      // `InitializeResultSchema`, a serverInfo this door does not answer to.
      return { reason: 'DOOR_NOT_MCP', detail: `initialize: ${facts.message}` };
  }
}

/** The door's `{code, message}` refusal body as one line, or null when absent. */
function namedRefusal(body: string): string | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(body) as unknown;
  } catch {
    return null;
  }
  if (parsed === null || typeof parsed !== 'object') return null;
  const { code, message } = parsed as { readonly code?: unknown; readonly message?: unknown };
  if (typeof code !== 'string' || code === '') return null;
  const words = typeof message === 'string' ? oneLine(message) : '';
  return words === '' ? oneLine(code) : `${oneLine(code)} ${words}`;
}

/** `HTTP <status>`'s tail: one flattened line, at most `BODY_LIMIT` characters. */
function bodyTail(body: string): string {
  const flattened = oneLine(body);
  return flattened === '' ? '' : ` ${flattened.slice(0, BODY_LIMIT)}`;
}

/** What to call one failure inside a `tools/list` detail. */
function causeOf(error: unknown): string {
  if (error instanceof StreamableHTTPError) {
    const tail = bodyTail(httpBody(error));
    return tail === '' ? oneLine(error.message) : `HTTP ${error.code}${tail}`;
  }
  return textOf(error);
}

/** A thrown value's message, or its string form when it is not an `Error`. */
function textOf(error: unknown): string {
  if (error instanceof Error) return oneLine(error.message);
  return oneLine(String(error));
}

/** Collapses every whitespace run to one space: a detail is one line in an alert. */
function oneLine(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

/**
 * Scrubs and cuts a detail before it leaves the probe.
 *
 * The order is the contract's: first every occurrence of the key becomes
 * `[key]`, then the text is cut to `DETAIL_LIMIT` characters. An empty key is
 * left alone — replacing `''` would insert the marker between every character.
 */
function seal(detail: string, key: string): string {
  const flattened = oneLine(detail);
  const scrubbed = key === '' ? flattened : flattened.split(key).join('[key]');
  return scrubbed.length > DETAIL_LIMIT ? scrubbed.slice(0, DETAIL_LIMIT) : scrubbed;
}
