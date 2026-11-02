/**
 * DOOR-005 — the door's client identity: one bearer, one named client row.
 *
 * Every request to `/mcp` is resolved here, before the MCP server or transport
 * is built: the bearer is hashed with SHA-256, the digest is looked up in
 * `client_keys` on that request only, and the row decides the answer.
 *
 * The rules this file keeps:
 *
 * - The secret is never stored or compared: `client_keys.key_hash` holds the
 *   SHA-256 hex of the secret, and the Worker only ever hashes what arrived.
 *   No secret and no `Authorization` header is written to a log, a response or
 *   an error.
 * - Nothing is cached. A module-level map or a `caches.default` entry would make
 *   a revocation arrive late; the read happens on every call, so the next
 *   request after `holo clients revoke` already sees `revoked_at`.
 * - The refusal is one JSON body `{code, message, action}` with status `401` and
 *   a `WWW-Authenticate: Bearer` header, so it can be read with curl without an
 *   MCP handshake.
 * - A date is stated in UTC and comes from `revoked_at`, never from a clock: a
 *   Worker has no local time zone, and a revocation instant near midnight must
 *   not read as the previous day.
 * - `decide()` is pure. The handler and the unit proof call the same function,
 *   so the branch DOOR-008's revoke flow exercises is the branch proven here.
 */
/**
 * The admitted client, as every later door tool receives it. `scopes` is the
 * parsed list, so a tool never re-reads the stored JSON text.
 */
export type DoorClient = {
  readonly clientId: string;
  readonly name: string;
  readonly scopes: readonly string[];
};

/**
 * The slice of D1 a key check uses: one prepared statement, bound, and read or
 * run. Declared here rather than imported from `@cloudflare/workers-types` for
 * the same reason `src/index.ts` keeps `Env` local — the repo-root typecheck
 * covers this package without an ambient-types tsconfig edit.
 */
export type DoorPreparedStatement = {
  bind(...values: readonly string[]): {
    first<T>(): Promise<T | null>;
    run(): Promise<unknown>;
  };
};

export type DoorDatabase = {
  prepare(sql: string): DoorPreparedStatement;
};

/** The refusal codes the door answers. Each names one cause, never a generic 401. */
export type AuthRefusalCode = 'KEY_UNKNOWN' | 'KEY_REVOKED';

/** One `client_keys` row as a `SELECT` returns it (`scopes` is JSON text there). */
export type ClientRow = {
  readonly clientId: string;
  readonly name: string;
  readonly scopes: readonly string[] | string;
  readonly revoked_at: string | null;
};

/** An admitted caller: everything a later door tool attributes a write to. */
export type AuthAdmitted = {
  readonly admitted: true;
  readonly client: DoorClient;
};

/** A refused caller: the exact HTTP answer, built from the row that caused it. */
export type AuthRefused = {
  readonly admitted: false;
  readonly status: 401;
  readonly code: AuthRefusalCode;
  readonly message: string;
  readonly action: string;
};

export type Decision = AuthAdmitted | AuthRefused;

/** The status every refusal carries. */
export const REFUSAL_STATUS = 401;

/** What an unmatched bearer is told to run. It cannot name the client it did not find. */
const UNKNOWN_KEY_MESSAGE = 'This key matches no client.';
const UNKNOWN_KEY_ACTION = 'holo clients issue <name> --scopes <list>';

/** The columns a call is resolved by. `key_hash` is the only column compared. */
export const SELECT_CLIENT_BY_HASH_SQL =
  'SELECT clientId, name, scopes, revoked_at FROM client_keys WHERE key_hash = ?';

/**
 * The stamp one admitted call writes. `strftime` is SQLite's UTC clock, so the
 * value is the database's own ISO-8601 UTC instant and never a caller's.
 */
export const STAMP_LAST_USED_SQL =
  "UPDATE client_keys SET last_used_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE clientId = ?";

/** The header a broken bearer is corrected through. */
const WWW_AUTHENTICATE = 'Bearer';

/**
 * Reads `scopes` as the scope list, whichever shape it arrived in: the JSON text
 * `client_keys` stores (`'["archive:read"]'`) or an already-parsed array. A
 * malformed value is an empty list, never a throw — a row with unreadable scopes
 * still decides its revocation.
 */
export function scopeList(scopes: readonly string[] | string): readonly string[] {
  if (typeof scopes !== 'string') return scopes;
  try {
    const parsed: unknown = JSON.parse(scopes);
    return Array.isArray(parsed) ? parsed.map((value) => String(value)) : [];
  } catch {
    return [];
  }
}

/**
 * The door's one decision rule: one row, or `null`, in; the answer out.
 *
 * Pure by design — no clock, no I/O, no logging — so the revoked branch can be
 * proven without a Worker and DOOR-008 can rely on it as it stands.
 */
export function decide(row: ClientRow | null): Decision {
  if (row === null) {
    return {
      admitted: false,
      status: REFUSAL_STATUS,
      code: 'KEY_UNKNOWN',
      message: UNKNOWN_KEY_MESSAGE,
      action: UNKNOWN_KEY_ACTION,
    };
  }

  const revokedAt = row.revoked_at;
  if (revokedAt !== null && revokedAt !== '') {
    // The day is the UTC day of the stored instant: `revoked_at` is an ISO-8601
    // UTC string, so its first ten characters are that day and no time zone is
    // consulted.
    const day = revokedAt.slice(0, 10);
    const scopes = scopeList(row.scopes);
    return {
      admitted: false,
      status: REFUSAL_STATUS,
      code: 'KEY_REVOKED',
      message: `Client ${row.name} was revoked on ${day} UTC.`,
      action: `holo clients issue ${row.name} --scopes ${scopes.join(',')}`,
    };
  }

  return {
    admitted: true,
    client: {
      clientId: row.clientId,
      name: row.name,
      scopes: scopeList(row.scopes),
    },
  };
}

/** SHA-256 hex of the bearer. The stored `key_hash` is the same digest. */
export async function hashBearer(secret: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(secret));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

/**
 * The bearer of one request, or `null`.
 *
 * A missing header, a header that is not a bearer, and an empty token are all
 * `null`, which `decide()` answers as `KEY_UNKNOWN`. The value is never logged.
 */
export function bearerFrom(request: Request): string | null {
  const header = request.headers.get('authorization');
  if (header === null) return null;
  const value = header.trim();
  const prefix = 'bearer ';
  if (value.toLowerCase().slice(0, prefix.length) !== prefix) return null;
  const token = value.slice(prefix.length).trim();
  return token === '' ? null : token;
}

/** The JSON refusal the door answers, with the header a bearer client reads. */
export function refusalResponse(decision: AuthRefused): Response {
  return new Response(
    JSON.stringify({
      code: decision.code,
      message: decision.message,
      action: decision.action,
    }),
    {
      status: decision.status,
      headers: {
        'content-type': 'application/json; charset=utf-8',
        'www-authenticate': WWW_AUTHENTICATE,
        'cache-control': 'no-store',
      },
    }
  );
}

/**
 * Resolves one request to its client, reading D1 on every call.
 *
 * An admitted caller's `last_used_at` is stamped before the caller's answer is
 * built, so a refusal never writes and the admitted row is already current when
 * the request returns. The stamp names the resolved `clientId`, so only that row
 * moves.
 */
export async function resolveClient(db: DoorDatabase, request: Request): Promise<Decision> {
  const bearer = bearerFrom(request);
  if (bearer === null) return decide(null);

  const digest = await hashBearer(bearer);
  const row = await db.prepare(SELECT_CLIENT_BY_HASH_SQL).bind(digest).first<ClientRow>();
  const decision = decide(row);
  if (!decision.admitted) return decision;

  await db.prepare(STAMP_LAST_USED_SQL).bind(decision.client.clientId).run();
  return decision;
}
