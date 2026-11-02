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
 * The door serves no tool yet (DOOR-010 registers the first one), and refusing a
 * caller that carries no issued key is DOOR-005's job.
 *
 * `Env` is deliberately local and minimal — no Workers ambient types are
 * imported here, so the repo-root `tsgo` gate covers this package without a
 * tsconfig edit. Later tasks add the D1 (`DB`) and R2 (`FILES`) types they
 * actually bind.
 */
import { handleDoor } from './door/endpoint';

export interface Env {
  readonly DOOR_URL: string;
  readonly PUBLIC_DOCS_ORIGIN: string;
}

/** The one path this Worker serves. */
const MCP_PATH = '/mcp';

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const { pathname } = new URL(request.url);

    if (pathname !== MCP_PATH) {
      return new Response('not_found', {
        status: 404,
        headers: { 'content-type': 'text/plain; charset=utf-8' },
      });
    }

    return handleDoor(request, env);
  },
};
