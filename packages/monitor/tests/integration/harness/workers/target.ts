/**
 * MON-002 — the throwaway canary target.
 *
 * A canary is only worth anything if something can prove it notices a page that
 * stopped serving. The production page cannot be broken from a test, so this
 * file is the page a test CAN break: a Worker whose single content route
 * (`GET /d/canary`) answers one of three ways and whose control route
 * (`PUT /__mode`) is how a test swaps between them.
 *
 * The three answers, and why each exists:
 *
 * - `ok` — HTTP 200 and the marker `holocron-canary-serving`. A canary treats a
 *   200 WITHOUT this marker as a failure, because an error page that happens to
 *   answer 200 is the exact case a status check misses.
 * - `wrong` — HTTP 200 and no marker: the page is up, but it is not the page.
 *   That is the wrong-content alert (FLOW-ARCH05-wrong-content-alert).
 * - `down` — HTTP 503: the page is not serving at all
 *   (FLOW-ARCH05-health-alert-pages).
 *
 * The mode is state, so it cannot live in a module-level variable: a Worker's
 * isolate is reused across requests and spread across the world, so a variable
 * would answer `ok` in one colo and `down` in the next. It lives in a Durable
 * Object with SQLite storage — one instance for the whole run — and that is why
 * `setTargetMode()` on one machine is visible to the very next read anywhere.
 *
 * The control route is guarded by a per-run shared secret (header
 * `x-monitor-mode-secret`, `MODE_SECRET`), so a stranger who finds this
 * short-lived Worker cannot flip it. With no secret installed the route refuses
 * every caller instead of falling open.
 *
 * This file is deployed as its own Worker by
 * `tests/integration/harness/monitor-stack.ts`; it imports nothing, so both the
 * repository's typecheck and wrangler's bundler accept it unchanged.
 */

/** The mode names a test may set. Anything else is refused, not coerced. */
const MODES: readonly string[] = ['ok', 'wrong', 'down'];

/** The marker the page carries when it is the page the canary expects. */
const DEFAULT_MARKER = 'holocron-canary-serving';

/** The header the control route reads its per-run shared secret from. */
const SECRET_HEADER = 'x-monitor-mode-secret';

/** A SQLite cursor: the only method this Worker needs from it. */
type SqlCursor = { toArray(): Record<string, unknown>[] };

/** The SQLite surface a Durable Object with `new_sqlite_classes` provides. */
type SqlStorage = {
  exec(query: string, ...bindings: (string | number | null)[]): SqlCursor;
};

/** The part of `DurableObjectState` this Worker's Durable Object reads. */
type DurableObjectStateLike = { storage: { sql: SqlStorage } };

/** The part of a Durable Object stub this Worker calls. */
type DurableObjectStubLike = { fetch(request: Request): Promise<Response> };

/** The part of `DurableObjectNamespace` this Worker calls. */
type DurableObjectNamespaceLike = {
  idFromName(name: string): unknown;
  get(id: unknown): DurableObjectStubLike;
};

export interface TargetEnv {
  /** The Durable Object holding the current mode. */
  readonly CANARY?: DurableObjectNamespaceLike;
  /** The marker the `ok` page carries; `holocron-canary-serving` by default. */
  readonly CANARY_MARKER?: string;
  /** The per-run shared secret the control route demands; a Worker secret. */
  readonly MODE_SECRET?: string;
}

/**
 * The one Durable Object instance this run has. It holds the mode in SQLite so
 * the answer survives eviction and is the same in every colo.
 */
export class CanaryMode {
  private readonly sql: SqlStorage;

  constructor(ctx: DurableObjectStateLike) {
    this.sql = ctx.storage.sql;
    this.sql.exec(
      'CREATE TABLE IF NOT EXISTS canary_mode (id INTEGER PRIMARY KEY CHECK (id = 1), mode TEXT NOT NULL)'
    );
    // The fixture's start state is `ok`: a freshly built target serves the page.
    this.sql.exec("INSERT OR IGNORE INTO canary_mode (id, mode) VALUES (1, 'ok')");
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === '/mode' && request.method === 'POST') {
      const mode = (await request.text()).trim();
      if (!MODES.includes(mode)) {
        return new Response(`unknown mode: ${mode}`, { status: 400 });
      }
      this.sql.exec('UPDATE canary_mode SET mode = ? WHERE id = 1', mode);
      return new Response(mode, { status: 200 });
    }
    const row = this.sql.exec('SELECT mode FROM canary_mode WHERE id = 1').toArray()[0];
    return Response.json({ mode: typeof row?.mode === 'string' ? row.mode : 'ok' });
  }
}

export default {
  async fetch(request: Request, env: TargetEnv): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname === '/d/canary' && request.method === 'GET') {
      return await canaryPage(env, env.CANARY_MARKER ?? DEFAULT_MARKER);
    }
    if (url.pathname === '/__mode' && request.method === 'PUT') {
      return await control(request, env);
    }
    return new Response('not found', { status: 404 });
  },
};

/** Reads the current mode and answers the page that mode promises. */
async function canaryPage(env: TargetEnv, marker: string): Promise<Response> {
  const mode = await currentMode(env);
  if (mode === 'down') {
    return new Response('<h1>The page is not serving</h1>', {
      status: 503,
      headers: { 'content-type': 'text/html; charset=utf-8' },
    });
  }
  if (mode === 'wrong') {
    // Up, 200, and deliberately NOT the page the canary expects.
    return new Response(
      '<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Holocron</title></head>' +
        '<body><main><h1>Holocron</h1><p>This page is being edited and will be back shortly.</p></main></body></html>',
      { status: 200, headers: { 'content-type': 'text/html; charset=utf-8' } }
    );
  }
  return new Response(
    '<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Holocron</title></head>' +
      `<body><main><h1>Holocron</h1><p>${marker}</p></main></body></html>`,
    { status: 200, headers: { 'content-type': 'text/html; charset=utf-8' } }
  );
}

/** The mode the Durable Object holds, read through the real stub. */
async function currentMode(env: TargetEnv): Promise<string> {
  const stub = canaryStub(env);
  const response = await stub.fetch(new Request('https://canary.internal/mode'));
  const payload = (await response.json()) as { mode?: unknown };
  return typeof payload.mode === 'string' ? payload.mode : 'ok';
}

/** `PUT /__mode` — the guarded control route. */
async function control(request: Request, env: TargetEnv): Promise<Response> {
  const secret = env.MODE_SECRET;
  if (secret === undefined || secret === '') {
    // Fail closed: no secret installed means no caller is authorised.
    return new Response('the control route has no secret installed', { status: 403 });
  }
  if (!sameSecret(request.headers.get(SECRET_HEADER), secret)) {
    return new Response('forbidden', { status: 401 });
  }

  let mode: unknown;
  try {
    mode = ((await request.json()) as { mode?: unknown }).mode;
  } catch {
    return new Response('the control route wants {"mode":"ok|wrong|down"}', { status: 400 });
  }
  if (typeof mode !== 'string' || !MODES.includes(mode)) {
    return new Response(`${String(mode)} is not one of ${MODES.join(', ')}`, { status: 400 });
  }

  const stub = canaryStub(env);
  const written = await stub.fetch(
    new Request('https://canary.internal/mode', { method: 'POST', body: mode })
  );
  return new Response(await written.text(), { status: written.status });
}

function canaryStub(env: TargetEnv): DurableObjectStubLike {
  const namespace = env.CANARY;
  if (namespace === undefined) {
    throw new Error('the target Worker is deployed without its CANARY binding');
  }
  return namespace.get(namespace.idFromName('canary'));
}

/**
 * Compares the presented secret with the installed one without returning early
 * on the first differing byte. Length is compared first because the loop needs
 * equal lengths; that is the only thing the timing reveals.
 */
function sameSecret(presented: string | null, installed: string): boolean {
  if (presented === null) return false;
  const left = new TextEncoder().encode(presented);
  const right = new TextEncoder().encode(installed);
  if (left.length !== right.length) return false;
  let difference = 0;
  for (let index = 0; index < left.length; index += 1) {
    difference |= (left[index] ?? 0) ^ (right[index] ?? 0);
  }
  return difference === 0;
}
