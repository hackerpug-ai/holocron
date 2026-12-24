/**
 * DOOR-002 / DOOR-004 — the archive door's runtime entry: default deny.
 *
 * Only `/mcp` is routed. Every other path answers 404, because the workers.dev
 * address is public and the archive exposes exactly one surface on purpose
 * (architecture stance 4: one client door, named clients). There is no route and
 * no custom domain in `wrangler.jsonc`; `mcp.holocrnlib.com` stays on the device
 * tunnel until the door's own cutover.
 *
 * DOOR-004 replaces DOOR-002's `501` seam: `/mcp` now answers the MCP handshake
 * over stateless Streamable HTTP with the official SDK, built fresh per request
 * in `door/endpoint.ts`. No session is kept and no `mcp-session-id` is issued.
 *
 * `Env` is deliberately local and minimal — no Workers ambient types are
 * imported here, so the repo-root `tsgo` gate covers this package without a
 * tsconfig edit. The local `Env` holds `DB` and `FILES` as the structural types
 * their bindings need.
 */
import { handleDoor } from './door/endpoint';
import {
  type CleanupDatabase,
  type CleanupFiles,
  runDeliveryCleanupSweep,
} from './door/tools/delivery-cleanup';
import type { AiBinding, EmbeddingDatabase, VectorizeBinding } from './embedding/space';
import { runEmbeddingJobs } from './embedding/worker';

export { PublicReader } from './door/public-reader';

export interface Env {
  readonly DOOR_URL: string;
  readonly PUBLIC_DOCS_ORIGIN: string;
  readonly DB: CleanupDatabase & EmbeddingDatabase;
  readonly FILES: CleanupFiles;
  /**
   * EMB-002 — the embedding stack's provider bindings. `env.preview` binds both;
   * the production block binds neither during this sprint, so both are optional
   * and the embedding worker leaves every job pending with a named reason instead
   * of throwing when they are absent.
   */
  readonly AI?: AiBinding;
  readonly VECTORIZE?: VectorizeBinding;
}

/** The one path this Worker serves. */
const MCP_PATH = '/mcp';

/** The request context: the one async primitive the runtime offers. */
type FetchContext = { readonly waitUntil: (promise: Promise<unknown>) => void };

/** The scheduled event's controller, as the runtime hands it over (local type). */
type ScheduledController = { readonly cron?: string };

/** The scheduled event's context: the one async primitive the runtime offers. */
type ScheduledContext = { readonly waitUntil: (promise: Promise<unknown>) => void };

export default {
  /**
   * `ctx` is optional in the signature so a contract test can call the handler
   * with `(request, env)` — the workerd lane's proofs do — while the runtime,
   * which always supplies it, gets the embedding start.
   */
  async fetch(request: Request, env: Env, ctx?: FetchContext): Promise<Response> {
    const { pathname } = new URL(request.url);

    if (pathname !== MCP_PATH) {
      return new Response('not_found', {
        status: 404,
        headers: { 'content-type': 'text/plain; charset=utf-8' },
      });
    }

    const response = await handleDoor(request, env);
    // EMB-002 — the save-time acceleration. A save answers in milliseconds and the
    // embedding takes seconds, so the run starts after the door has answered and
    // is not awaited: `waitUntil` keeps it alive past the response, and D1-owned
    // completion means an interrupted run costs a delay rather than a document.
    ctx?.waitUntil(runEmbeddingJobs(env));
    return response;
  },

  /**
   * DOOR-014 — the autonomous staging-recovery sweep on the every-minute cron,
   * with EMB-002's embedding pass beside it.
   *
   * This is the only execution owner of failed/interrupted staging collection
   * besides the delivery handler's eager sweep: no HTTP route, no model-callable
   * tool, no in-memory queue, no reliance on `waitUntil` or catch/finally — a
   * Worker can die between any two awaits, and the durable attempt registry in
   * D1 is what survives. Overlapping invocations are safe: claims are native-D1
   * fenced and the exact-key deletes are idempotent. The run is bounded to one
   * indexed page per pass and resumes on the next invocation.
   *
   * EMB-002's pass follows it, unchanged in place and order: the same minute is
   * the durability net under the request-time start, and it is the only thing that
   * finishes a job whose saving request died before `waitUntil` could.
   */
  async scheduled(
    _controller: ScheduledController,
    env: Env,
    _ctx: ScheduledContext
  ): Promise<void> {
    await runDeliveryCleanupSweep(env.DB, env.FILES, new Date().toISOString());
    await runEmbeddingJobs(env);
  },
};
