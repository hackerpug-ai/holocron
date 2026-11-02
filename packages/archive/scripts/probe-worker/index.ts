/**
 * DOOR-013 — the throwaway limits probe. Deployed by `scripts/probe-limits.ts`
 * beside the product, bound ONLY to the preview database, and deleted before
 * the run ends. It is never part of the archive Worker and adds no route to it.
 *
 * Why a Worker and not `wrangler d1 execute`: a D1 statement is capped at
 * 100 KB, so a literal INSERT cannot carry a large row. A bound parameter is
 * sent outside the statement text and is the only honest way to look for the
 * deployed row ceiling. `/row` therefore inserts a fixed statement with one `?`
 * placeholder and binds the request body to it.
 *
 * Routes (all POST, all behind the run-scoped token):
 *   /scratch  drop + create the scratch table and clear it
 *   /row      insert the request body through a bound parameter, then clear
 *   /body     read the request body and report its byte length (no D1 write)
 *   /drop     drop the scratch table
 *
 * A D1 refusal is answered as `{ ok: false }` with status 200 so the caller can
 * tell a platform refusal (which is the measurement) from a transport failure.
 * A request body over the platform limit never reaches this code at all; the
 * caller sees a non-2xx answer or a failed fetch.
 */
interface ProbeEnv {
  readonly DB: D1Database;
  readonly PROBE_TOKEN: string;
}

interface D1RunResult {
  meta?: { changes?: number; last_row_id?: number };
}

/** The subset of the D1 binding this probe uses. */
interface D1Database {
  prepare(sql: string): D1PreparedStatement;
  batch(statements: D1PreparedStatement[]): Promise<D1RunResult[]>;
}

interface D1PreparedStatement {
  bind(...values: unknown[]): D1PreparedStatement;
  first<T = Record<string, unknown>>(): Promise<T | null>;
  run(): Promise<D1RunResult>;
}

const CREATE_SQL =
  'CREATE TABLE IF NOT EXISTS probe_scratch (id INTEGER PRIMARY KEY AUTOINCREMENT, payload TEXT NOT NULL)';
const DROP_SQL = 'DROP TABLE IF EXISTS probe_scratch';
const CLEAR_SQL = 'DELETE FROM probe_scratch';
/** One fixed statement; the body travels only as the bound parameter. */
const INSERT_SQL = 'INSERT INTO probe_scratch (payload) VALUES (?)';
/** Read the row back, in bytes, so a short store cannot pass as an acceptance. */
const READ_BACK_SQL = 'SELECT length(CAST(payload AS BLOB)) AS bytes FROM probe_scratch LIMIT 1';

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8' },
  });
}

function messageOf(error: unknown): string {
  if (error instanceof Error) return error.message;
  return String(error);
}

export default {
  async fetch(request: Request, env: ProbeEnv): Promise<Response> {
    if (request.method !== 'POST') {
      return json({ ok: false, message: 'method_not_allowed' }, 405);
    }
    if (request.headers.get('x-probe-token') !== env.PROBE_TOKEN) {
      return json({ ok: false, message: 'forbidden' }, 403);
    }

    const { pathname } = new URL(request.url);

    try {
      if (pathname === '/scratch') {
        await env.DB.prepare(DROP_SQL).run();
        await env.DB.prepare(CREATE_SQL).run();
        await env.DB.prepare(CLEAR_SQL).run();
        return json({ ok: true, created: true, cleared: true });
      }

      if (pathname === '/drop') {
        await env.DB.prepare(DROP_SQL).run();
        return json({ ok: true, dropped: true });
      }

      if (pathname === '/row') {
        // Read the body as text in one copy: this is the shape of
        // `documents.content`, and a 64 MiB body must not be tripled in memory.
        const text = await request.text();
        const body = new TextEncoder().encode(text);
        try {
          const result = await env.DB.prepare(INSERT_SQL).bind(text).run();
          const inserted = result.meta?.changes ?? 0;
          // Read the row back: a short or unfaithful store is not an acceptance.
          const row = await env.DB.prepare(READ_BACK_SQL).first<{ bytes?: number }>();
          const storedBytes = row?.bytes ?? -1;
          // Keep the database small: one row in flight at a time.
          await env.DB.prepare(CLEAR_SQL).run();
          return json({
            ok: inserted === 1 && storedBytes === body.byteLength,
            acceptedBytes: body.byteLength,
            storedBytes,
            inserted,
            message: inserted === 1 && storedBytes === body.byteLength ? undefined : 'short_store',
          });
        } catch (error) {
          return json({
            ok: false,
            refusedBytes: body.byteLength,
            message: messageOf(error),
          });
        }
      }

      if (pathname === '/body') {
        const body = await request.arrayBuffer();
        return json({ ok: true, receivedBytes: body.byteLength });
      }

      return json({ ok: false, message: 'not_found' }, 404);
    } catch (error) {
      return json({ ok: false, message: messageOf(error) }, 500);
    }
  },
};
