/**
 * DOOR-002 — the archive door's runtime entry: default deny.
 *
 * Only `/mcp` is routed. Every other path answers 404, because the workers.dev
 * address is public and the archive exposes exactly one surface on purpose
 * (architecture stance 4: one client door, named clients). There is no route and
 * no custom domain in `wrangler.jsonc`; `mcp.holocrnlib.com` stays on the device
 * tunnel until the door's own cutover.
 *
 * `/mcp` answers 501 `{"error":"door_not_built"}` until DOOR-004 replaces this
 * branch with the stateless Streamable HTTP door. This task claims no door
 * behaviour and admits no request, so the seam is honest rather than absent.
 *
 * `Env` is deliberately local and minimal — no Workers ambient types are
 * imported here, so the repo-root `tsgo` gate covers this package without a
 * tsconfig edit. DOOR-004 and later tasks add the D1 (`DB`) and R2 (`FILES`)
 * types they actually bind.
 */
export interface Env {
  readonly DOOR_URL: string;
  readonly PUBLIC_DOCS_ORIGIN: string;
}

/** The one path this Worker serves. */
const MCP_PATH = '/mcp';

/** The seam body DOOR-004 replaces. */
const DOOR_NOT_BUILT = JSON.stringify({ error: 'door_not_built' });

export default {
  async fetch(request: Request, _env: Env): Promise<Response> {
    const { pathname } = new URL(request.url);

    if (pathname !== MCP_PATH) {
      return new Response('not_found', {
        status: 404,
        headers: { 'content-type': 'text/plain; charset=utf-8' },
      });
    }

    return new Response(DOOR_NOT_BUILT, {
      status: 501,
      headers: { 'content-type': 'application/json' },
    });
  },
};
