import { fetchPublicAsset } from "@/lib/public-reader/origin";

/**
 * `/d/[token]/assets/[id]` — the public asset hop of UC-READ-01 (CAP-EDGE-01).
 *
 * Streams one shared document's asset bytes from the origin route
 * `/article/:shareToken/assets/:fileObjectId` through the same origin client
 * the document page uses (`lib/public-reader/origin.ts`): the share-token
 * grammar and asset-id UUID gate whether the hop may be constructed at all,
 * `env.server.ts` attaches the service-token headers, and token-and-asset
 * ownership stays enforced on the origin (`selectPublicArticleAsset`'s
 * `share_token` + `is_public` join), so this proxy never widens what the
 * origin serves.
 *
 * The origin answers this endpoint with `Cache-Control: no-store` (its
 * private-side posture). This route owns the public response headers: the
 * origin's cache header is discarded — never forwarded — and the route-owned
 * 60-second public pair is emitted instead, which is the revocation SLA the
 * whole public surface is built around (10-routing.md route contract). The
 * body is streamed through untouched: no buffering, no placeholder, no
 * synthesized bytes. A failure below the boundary collapses into one
 * controlled response — cacheable empty 404 for a not-shared asset, no-store
 * empty 502 for an unreachable origin — a stranger learns nothing from either.
 */

const CACHE_CONTROL = "public, max-age=60, s-maxage=60";
const CDN_CACHE_CONTROL = "max-age=60";

/**
 * The route-owned cache header pair for cacheable responses (200 and 404
 * alike — negative caching keeps revocation cheap).
 */
function cacheableHeaders(): Headers {
  const headers = new Headers();
  headers.set("Cache-Control", CACHE_CONTROL);
  headers.set("Cloudflare-CDN-Cache-Control", CDN_CACHE_CONTROL);
  return headers;
}

/** Unshared token or asset: cacheable, bodyless 404. */
function notSharedResponse(): Response {
  return new Response(null, { status: 404, headers: cacheableHeaders() });
}

/** Unreachable origin / misconfiguration: no-store, bodyless 502, so clients
 * retry instead of pinning a transient failure. */
function unavailableResponse(): Response {
  const headers = new Headers();
  headers.set("Cache-Control", "no-store");
  return new Response(null, { status: 502, headers });
}

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ token: string; id: string }> },
): Promise<Response> {
  const { token, id } = await params;
  // Grammar gates live in the origin client: a valid token is NOT
  // authorization, and a non-conforming id never forms an origin URL.
  const result = await fetchPublicAsset(token, id);
  if (!result.ok) {
    if (
      result.reason === "invalid-token" ||
      result.reason === "invalid-id" ||
      result.reason === "not-found"
    ) {
      return notSharedResponse();
    }
    return unavailableResponse();
  }

  // Route-owned headers only: content metadata passes through, the origin's
  // no-store does not.
  const responseHeaders = cacheableHeaders();
  responseHeaders.set("Content-Type", result.contentType);

  // Stream the real origin body — never buffered into a placeholder. The
  // response may be chunked-framed (workerd cannot know a stream's length
  // without buffering it, and buffering is prohibited here); the byte-exact
  // body is the content-length contract.
  return new Response(result.body, {
    status: 200,
    headers: responseHeaders,
  });
}
