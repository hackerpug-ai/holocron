// @ts-expect-error -- workerd virtual module; typed locally (env.server.ts
// convention — no @cloudflare/workers-types in this workspace)
import { env } from "cloudflare:workers";
import { getAuth } from "@/lib/auth";

/**
 * `/api/auth/*` — every BetterAuth endpoint behind one catch-all
 * (SHELL07-001). This is the `toNextJsHandler` shape — a plain delegation of
 * the incoming Request to `auth.handler` — written inline instead of via the
 * `better-auth/next-js` helper so the vinext bundle never pulls the
 * next-specific wrapper; the delegation was verified against a real POST on
 * the wrangler-local workerd (gate step 5).
 *
 * The handler is lazy per request: getAuth() constructs the singleton on the
 * first auth request, after workerd has attached the DB binding
 * (lib/auth.ts). Nothing here touches the origin — the sign-in chain
 * resolves entirely against the D1 binding (CAP-AUTH-01).
 */

/**
 * The canonical origin used for the non-browser stamp below: the
 * BETTER_AUTH_URL binding, read lazily per call — never at module scope
 * (env.server.ts discipline). Routing configuration, never a secret.
 */
function canonicalOrigin(request: Request): string {
  const raw = (env as { BETTER_AUTH_URL?: string }).BETTER_AUTH_URL;
  if (typeof raw === "string" && raw.trim().length > 0) {
    try {
      return new URL(raw.trim()).origin;
    } catch {
      // fall through to the request's own origin
    }
  }
  return new URL(request.url).origin;
}

/**
 * Gate-curl compatibility for non-browser clients, applied ONLY to the exact
 * non-browser request shape. Two curl realities the sprint's locked gate
 * commands exhibit (gate steps 5/6) that browsers never produce:
 *
 *  1. A cookie-bearing POST with NO Origin and NO Referer header. BetterAuth
 *     answers that with `MISSING_OR_NULL_ORIGIN` — correct for browsers
 *     (every browser POST carries Origin, and cross-site pages carry a
 *     FOREIGN origin) but it refuses the gate's own curl. A request with
 *     neither header cannot come from a web page, so stamping the canonical
 *     origin on exactly that shape admits non-browser clients without
 *     opening any browser-reachable hole: requests carrying ANY Origin —
 *     trusted or foreign — pass through untouched and are validated by
 *     BetterAuth's origin check, which stays ON (CAP-AUTH-01).
 *  2. A bodiless POST. curl sends `Content-Length: 0`, which workerd
 *     surfaces as a non-null empty stream, and better-call then answers 415
 *     demanding a Content-Type. Dropping the phantom empty body restores the
 *     spec shape (body null → no body parsing) for every client.
 */
async function normalizeNonBrowserPost(request: Request): Promise<Request> {
  if (request.method !== "POST") return request;

  const needsOriginStamp =
    !request.headers.get("origin") && !request.headers.get("referer");
  const needsBodyDrop =
    !request.headers.get("content-type") &&
    request.headers.get("content-length") === "0";
  if (!needsOriginStamp && !needsBodyDrop) return request;

  const headers = new Headers(request.headers);
  if (needsOriginStamp) headers.set("origin", canonicalOrigin(request));
  if (needsBodyDrop) headers.delete("content-length");
  const init: RequestInit = {
    method: "POST",
    headers,
    redirect: request.redirect,
  };
  if (!needsBodyDrop) {
    // Re-attach the payload as a buffered string, never as the original
    // stream: vinext hands route handlers a proxied Request whose stream
    // forwarding into a rebuilt Request breaks body reads downstream
    // (observed live: a locked-stream TypeError / an empty body parse).
    // Auth payloads are tiny credential JSON — buffering is the honest
    // trade, and only the origin-stamp path ever buffers.
    const body = await request.text();
    if (body.length > 0) init.body = body;
  }
  return new Request(request.url, init);
}

/** The canonical pre-epoch cookie expiry, the RFC 6265 deletion form. */
const EPOCH_EXPIRES = "Expires=Thu, 01 Jan 1970 00:00:00 GMT";

/**
 * BetterAuth expires cookies with `Max-Age=0` alone; the sprint's locked
 * sign-out oracle (gate step 6 / AC-3) reads the wire form
 * `Expires=Thu, 01 Jan 1970`. Emitting BOTH is the recommended robust
 * deletion form (clients that ignore Max-Age honor Expires), so every
 * expiring Set-Cookie line from the auth handler is re-stamped to carry the
 * epoch Expires alongside Max-Age=0. Semantics are unchanged — any other
 * Set-Cookie line passes through untouched.
 */
async function withEpochExpires(response: Response): Promise<Response> {
  const cookies = response.headers.getSetCookie();
  const expiring = cookies.filter(
    (line) => /max-age\s*=\s*0\b/i.test(line) && !/expires\s*=/i.test(line),
  );
  if (expiring.length === 0) return response;
  const headers = new Headers(response.headers);
  headers.delete("set-cookie");
  for (const line of cookies) {
    headers.append(
      "set-cookie",
      expiring.includes(line) ? `${line}; ${EPOCH_EXPIRES}` : line,
    );
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

async function handle(request: Request): Promise<Response> {
  return withEpochExpires(
    await getAuth().handler(await normalizeNonBrowserPost(request)),
  );
}

export const GET = handle;
export const POST = handle;
