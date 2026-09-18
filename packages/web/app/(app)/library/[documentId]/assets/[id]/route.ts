import { fetchDocumentAsset } from "@/server/device/assets";
import { createContext } from "@/server/trpc/context";

/**
 * `/library/[documentId]/assets/[id]` — the operator reading column's asset
 * route (LIB11-002, CAP-AUTH-03). This handler IS the session boundary.
 *
 * Nothing upstream authenticates this request: proxy.ts's operator gate is
 * presence-only and `x-holocron-inner-render: 1` skips it entirely
 * (proxy.ts:218, :240), and route handlers never pass the (app) layout's
 * session belt. So the FIRST act is `createContext(request)` — the one
 * fail-closed resolver (getSession inside try/catch → null). A null session
 * is a bodyless 401 before params are read and before any device request:
 * an absent, forged, proxy-bypassed or revoked session learns nothing, and
 * the route never redirects — an `<img>` fetches this URL, and a 302 would
 * hand the image decoder the sign-in page.
 *
 * After the session, both ids are grammar-gated by the device hop
 * (`fetchDocumentAsset` reuses ORIGIN_ASSET_ID_RE — a malformed,
 * traversal-shaped or upper-case id is a bodyless 404 with zero device
 * requests) and the origin's document_assets join decides membership (device
 * 404 → 404). A device refusal, a missing binding or an outage is a bodyless
 * 502 — NEVER the operator's 401. Nothing is cached, ever: no memo, no
 * caches.default, no CDN header — a revoked session is refused on the next
 * request that carries no valid snapshot (CAP-AUTH-04).
 *
 * Every response is `Cache-Control: private, no-store`; a 200 streams the
 * device body untouched with the device Content-Type plus
 * `X-Content-Type-Options: nosniff` and `Content-Security-Policy: sandbox`,
 * and no response ever sets a cookie.
 */

const NO_STORE = "private, no-store";

/** Bodyless failure responses: no Location, no body, no device diagnostics. */
function failureResponse(status: 401 | 404 | 502): Response {
  return new Response(null, {
    status,
    headers: { "Cache-Control": NO_STORE },
  });
}

export async function GET(
  request: Request,
  { params }: { params: Promise<{ documentId: string; id: string }> },
): Promise<Response> {
  // 1. SESSION FIRST — the route is the boundary. No params read, no device
  // request, before the session resolves.
  const { session } = await createContext(request);
  if (!session) {
    return failureResponse(401);
  }

  // 2. Params after the boundary.
  const { documentId, id } = await params;

  // 3. The grammar-gated device hop (invalid-id → 404 with zero device
  // requests; device 404 → 404; any device failure → 502).
  const result = await fetchDocumentAsset(documentId, id);
  if (!result.ok) {
    return result.reason === "unavailable"
      ? failureResponse(502)
      : failureResponse(404);
  }

  // 4. Route-owned headers only: the device's Cache-Control is discarded,
  // the byte-exact body streams through.
  const headers = new Headers();
  headers.set("Cache-Control", NO_STORE);
  headers.set("Content-Type", result.contentType);
  headers.set("X-Content-Type-Options", "nosniff");
  headers.set("Content-Security-Policy", "sandbox");
  return new Response(result.body, { status: 200, headers });
}
