/**
 * DLV-001 — the hive carries a waiting delivery to the archive door, on its own clock.
 *
 * What this module is: the hive's delivery attempt, and the loop that repeats it.
 * One tick reads every outbox entry whose `next_attempt_at` has passed, dials the
 * archive door at `FULCRUM_ARCHIVE_URL` for each of them in turn, records what the
 * door answered, and stores the time of the next attempt. Nothing else: no key is
 * sent, no research content leaves the host, and no `research_deliver` call is made
 * (the hive holds no `fulcrum` key until Sprint 11, so a live door refuses it by
 * name before any delivery could be handled).
 *
 * The schedule is the owner's (2026-11-04, binding): the 1st attempt comes within
 * one 5-second tick of the commit because an entry is committed with
 * `next_attempt_at` at the commit time; after the n-th failed attempt the next one
 * is 30 s, 60 s, 120 s, 300 s, 900 s later for n = 1..5, and 1800 s later for every
 * n of 6 or more, indefinitely. `last_attempt_at` and `next_attempt_at` are written
 * from ONE reading of the clock, so the wait between them is exactly the owner's
 * number.
 *
 * Two properties are deliberate, and both are load-bearing for the sprint's gate:
 *
 * - A delivery is never capped, dropped, expired or failed. The UPDATE never writes
 *   `status`, `attempts` has no upper bound, the entry keeps the one `delivery_id`
 *   its commit minted, and the schedule lives in the row — so a stopped, released
 *   or replaced hive process resumes it from `next_attempt_at` on its first tick.
 * - Every outcome that is not the archive door's own refusal reads
 *   `ARCHIVE_UNREACHABLE`: a refused connection, a name that does not resolve, a
 *   reset, an unanswered attempt, every 3xx (never followed), any other status, and
 *   a door that admits a session without a key. A door that answers 401 with its own
 *   JSON `{code, message, action}` is recorded under that `code`, verbatim.
 *
 * `reason_detail` names only the class of the answer. It never holds an address, a
 * host, a port, a header, a key, or the door's own `message` or `action` text.
 *
 * The door is met the way the repo already meets an MCP server over Streamable
 * HTTP (`packages/web/server/device/mcp.ts`): the official SDK's `Client` and
 * `StreamableHTTPClientTransport`, with a fetch wrapper that sets
 * `redirect: 'manual'` and a 10-second timeout and keeps the response's status,
 * content type and body. The SDK folds a non-OK response's body into its error
 * message, so the answer is decided inside the wrapper, from those three facts,
 * and never by parsing the SDK's text.
 */
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';

import type { Sql } from '../db/client.ts';

/**
 * The owner's wait after the n-th failed attempt, in seconds (decided 2026-11-04).
 * `WAITS_S[n - 1]` is the wait after attempt n; 1800 s answers every attempt after
 * the 5th, and there is no last attempt.
 */
const WAITS_S = [30, 60, 120, 300, 900] as const;
/** The wait after the 5th failure and every failure after it: 30 minutes, forever. */
const LONG_WAIT_S = 1800;
/** The loop's interval: the planning defaults' 5-second hive active interval. */
const TICK_MS = 5_000;
/** One attempt is over after this long: a door that has not answered is unreachable. */
const ATTEMPT_TIMEOUT_MS = 10_000;
/** The JSON media type a door's own refusal body must carry. */
const JSON_MEDIA_TYPE = 'json';

/** No archive door answered this attempt. */
const ARCHIVE_UNREACHABLE = 'ARCHIVE_UNREACHABLE';
/** The hive names no archive address, so nothing was attempted. */
const ARCHIVE_DOOR_NOT_SET = 'ARCHIVE_DOOR_NOT_SET';

/** The clock a tick reads: the system time in production, whatever a case sets. */
type Clock = () => Date;

/** What one attempt is recorded as: the reason's name, and the class of the answer. */
interface DoorAnswer {
  readonly reason: string;
  readonly detail: string;
}

/** The facts of one HTTP answer, kept as the wrapper sees them. */
interface SeenAnswer {
  status: number | null;
  contentType: string | null;
  body: string | null;
}

/** One outbox entry a tick finds due. */
interface DueEntry {
  readonly delivery_id: string;
  readonly attempts: number;
}

/** The wait after the `attempts`-th failed attempt, in seconds. */
function waitAfterSeconds(attempts: number): number {
  return WAITS_S[attempts - 1] ?? LONG_WAIT_S;
}

/**
 * Attempts every due outbox entry once, one at a time, and says how many it did.
 *
 * An entry is due when it is `waiting` and its stored `next_attempt_at` is at or
 * before the clock reading that opens the tick. The clock is read once for that
 * select and once per entry, so `last_attempt_at` is the reading that made the
 * attempt and `next_attempt_at` is that same reading plus the owner's wait.
 */
export async function runDeliveryTick(sql: Sql, clock: Clock = () => new Date()): Promise<number> {
  const dueAt = clock();
  const due = await sql<DueEntry[]>`
    SELECT delivery_id::text AS delivery_id, attempts
    FROM hive_delivery_outbox
    WHERE status = 'waiting' AND next_attempt_at <= ${dueAt}
    ORDER BY next_attempt_at, delivery_id
  `;

  for (const entry of due) {
    const attemptedAt = clock();
    const answer = await attemptAdmission(process.env.FULCRUM_ARCHIVE_URL);
    const attempts = entry.attempts + 1;
    // `status` is deliberately absent: a delivery is never dropped, expired or
    // failed, and `attempts` has no upper bound. The guard keeps a row that another
    // process already moved off `waiting` exactly as that process left it.
    await sql`
      UPDATE hive_delivery_outbox
      SET reason = ${answer.reason},
          reason_detail = ${answer.detail},
          attempts = ${attempts},
          last_attempt_at = ${attemptedAt},
          next_attempt_at = ${new Date(attemptedAt.getTime() + waitAfterSeconds(attempts) * 1000)}
      WHERE delivery_id = ${entry.delivery_id}::uuid AND status = 'waiting'
    `;
  }

  return due.length;
}

/**
 * Runs one tick every 5 seconds until `stop()`, and never re-enters a running tick.
 *
 * `stop()` clears the interval and waits for a tick that is already in flight, so a
 * hive that is shutting down writes no half-finished attempt.
 */
export function startDeliveryLoop(options: { readonly sql: Sql; readonly clock?: Clock }): {
  stop(): Promise<void>;
} {
  const clock = options.clock ?? (() => new Date());
  const { sql } = options;
  let running: Promise<void> | null = null;
  let stopped = false;

  const tick = (): void => {
    if (stopped || running !== null) return;
    running = runDeliveryTick(sql, clock)
      .then(
        () => undefined,
        (error: unknown) => {
          // A tick that could not read or write is the hive's to report: the next
          // tick retries the same entries, because the row still holds its schedule.
          process.stderr.write(`hive: delivery tick failed: ${message(error)}\n`);
        }
      )
      .finally(() => {
        running = null;
      });
  };

  // The first tick runs at once: a commit's `next_attempt_at` is its own commit
  // time, so an entry that is already waiting is attempted without a 5-second wait.
  tick();
  const timer = setInterval(tick, TICK_MS);

  return {
    async stop(): Promise<void> {
      stopped = true;
      clearInterval(timer);
      while (running !== null) {
        await running;
      }
    },
  };
}

/**
 * One attempt at the archive door, classified from the answer alone.
 *
 * No address means no attempt: `ARCHIVE_DOOR_NOT_SET`. Anything else is dialled
 * with the official SDK's client over Streamable HTTP; the wrapper below keeps the
 * status, content type and body of every response, and the answer is decided from
 * those facts and from the transport failure's structured code — never from a
 * message string, and never by following a redirect.
 */
async function attemptAdmission(configured: string | undefined): Promise<DoorAnswer> {
  const archiveUrl = (configured ?? '').trim();
  if (archiveUrl === '') {
    return { reason: ARCHIVE_DOOR_NOT_SET, detail: 'FULCRUM_ARCHIVE_URL is not set' };
  }

  let door: URL;
  try {
    door = new URL(archiveUrl);
  } catch {
    // The class, never the value: what was set is not an address this can dial.
    return { reason: ARCHIVE_UNREACHABLE, detail: 'FULCRUM_ARCHIVE_URL is not a URL' };
  }

  const seen: SeenAnswer = { status: null, contentType: null, body: null };
  const transport = new StreamableHTTPClientTransport(door, {
    fetch: (input, init) => observeDoorAnswer(input, init, seen),
  });
  const client = new Client({ name: 'fulcrum-hive', version: '0.1.0' });

  try {
    // An admitted session means the door let a keyless caller in, which is not an
    // answer any configured archive gives: it is a door that did not refuse, so the
    // attempt is unreachable rather than delivered.
    await client.connect(transport);
    return { reason: ARCHIVE_UNREACHABLE, detail: 'session admitted without a key' };
  } catch (error) {
    return classifyFailure(error, seen);
  } finally {
    try {
      await client.close();
    } catch {
      // A session that never opened has nothing to close.
    }
  }
}

/**
 * The one fetch the attempt makes: no redirect is followed, an unanswered door is
 * abandoned after 10 seconds, and the answer's three deciding facts are kept.
 *
 * The body is read from a clone, and only for a response that is not the door's
 * admission, so a streaming session's body is never consumed here.
 */
async function observeDoorAnswer(
  input: string | URL,
  init: RequestInit | undefined,
  seen: SeenAnswer
): Promise<Response> {
  const response = await fetch(input, {
    ...init,
    redirect: 'manual',
    signal: AbortSignal.timeout(ATTEMPT_TIMEOUT_MS),
  });
  seen.status = response.status;
  seen.contentType = response.headers.get('content-type');
  if (response.status >= 300) {
    seen.body = await response
      .clone()
      .text()
      .catch(() => null);
  }
  return response;
}

/** What a failed attempt is recorded as, from the answer and the failure's code. */
function classifyFailure(error: unknown, seen: SeenAnswer): DoorAnswer {
  const status = seen.status ?? httpStatusOf(error);

  if (status !== null) {
    if (status === 401) {
      const code = doorCode(seen.contentType, seen.body);
      // The door's own refusal, under its own code; a 401 that is not the door's
      // JSON is an answer no archive door gives.
      return { reason: code ?? ARCHIVE_UNREACHABLE, detail: 'HTTP 401 from the archive door' };
    }
    if (status === 0) {
      // A response the runtime refused to expose (an opaque redirect): not followed.
      return { reason: ARCHIVE_UNREACHABLE, detail: 'HTTP redirect, not followed' };
    }
    if (status >= 300 && status <= 399) {
      return { reason: ARCHIVE_UNREACHABLE, detail: `HTTP ${status} redirect, not followed` };
    }
    if (status >= 400) {
      return { reason: ARCHIVE_UNREACHABLE, detail: `HTTP ${status} from the archive door` };
    }
    if (status >= 200) {
      // A 2xx that did not become a session: an answer without the door's consent.
      return { reason: ARCHIVE_UNREACHABLE, detail: 'no session was admitted' };
    }
  }

  return { reason: ARCHIVE_UNREACHABLE, detail: networkClassOf(error) };
}

/**
 * The door's own refusal code: a JSON body carrying a string `code`.
 *
 * The body is read only when the response says it is JSON, and the value is
 * returned verbatim; the `message` and `action` beside it are never read at all.
 */
function doorCode(contentType: string | null, body: string | null): string | null {
  if (body === null) return null;
  if (!(contentType ?? '').toLowerCase().includes(JSON_MEDIA_TYPE)) return null;
  try {
    const parsed: unknown = JSON.parse(body);
    if (typeof parsed !== 'object' || parsed === null || !('code' in parsed)) return null;
    const code = (parsed as { code: unknown }).code;
    if (typeof code !== 'string') return null;
    const trimmed = code.trim();
    return trimmed === '' ? null : trimmed;
  } catch {
    return null;
  }
}

/** The HTTP status an SDK transport error carries, when it carries one. */
function httpStatusOf(error: unknown): number | null {
  if (typeof error !== 'object' || error === null || !('code' in error)) return null;
  const code = (error as { code: unknown }).code;
  return typeof code === 'number' && code >= 100 && code <= 599 ? code : null;
}

/**
 * The class of a transport failure, from the structured codes on the error and its
 * causes — never from a message, which can carry the address it failed to reach.
 */
function networkClassOf(error: unknown): string {
  const codes = errorCodes(error).join(' ');
  if (codes.includes('CONNREFUSED') || codes.includes('CONNECTIONREFUSED')) {
    return 'connection refused';
  }
  if (codes.includes('TIMEOUT') || codes.includes('ABORTERROR')) {
    return `no answer within ${ATTEMPT_TIMEOUT_MS / 1000} s`;
  }
  if (
    codes.includes('ECONNRESET') ||
    codes.includes('CONNECTIONRESET') ||
    codes.includes('ECONNABORTED') ||
    codes.includes('EPIPE')
  ) {
    return 'connection reset';
  }
  if (codes.includes('ENOTFOUND') || codes.includes('EAI_AGAIN') || codes.includes('DNS')) {
    return 'name resolution failed';
  }
  if (
    codes.includes('CERT') ||
    codes.includes('TLS') ||
    codes.includes('SSL') ||
    codes.includes('EPROTO')
  ) {
    return 'TLS handshake failed';
  }
  return 'transport failure';
}

/**
 * The `code` and `name` of an error and of everything it wraps, uppercased.
 *
 * A refused connection arrives as a `TypeError` with `code: 'ConnectionRefused'`
 * under Bun, a name resolution failure as one with `code: 'ENOTFOUND'`, and an
 * abandoned attempt as a `TimeoutError` — sometimes with its real cause one or two
 * links down (`cause`, and an `AggregateError`'s `errors`).
 */
function errorCodes(error: unknown): readonly string[] {
  const codes: string[] = [];
  let current: unknown = error;
  for (let depth = 0; depth < 6; depth += 1) {
    if (typeof current !== 'object' || current === null) break;
    const record = current as { code?: unknown; name?: unknown; cause?: unknown; errors?: unknown };
    if (typeof record.code === 'string') codes.push(record.code);
    if (typeof record.name === 'string') codes.push(record.name);
    if (Array.isArray(record.errors)) {
      for (const inner of record.errors) {
        if (typeof inner === 'object' && inner !== null && 'code' in inner) {
          const code = (inner as { code: unknown }).code;
          if (typeof code === 'string') codes.push(code);
        }
      }
    }
    current = record.cause;
  }
  return codes.map((code) => code.toUpperCase());
}

function message(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
