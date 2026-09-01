import { getOriginAccessHeaders, getOriginBaseUrl } from "@/lib/env.server";
import { isOriginShareToken } from "@/lib/share-token";

/**
 * `/d/[token]/assets/[id]` — the public asset hop of UC-READ-01 (CAP-EDGE-01).
 *
 * Streams one shared document's asset bytes from the origin route
 * `/article/:shareToken/assets/:fileObjectId` through the same CF Access
 * boundary the document page uses: the share-token grammar gates whether the
 * hop may be constructed at all, the asset-id shape gate below admits only
 * the canonical-UUID ids the origin's own ownership join could ever match,
 * `env.server.ts` attaches the service-token
 * headers, and token-and-asset ownership stays enforced on the origin
 * (`selectPublicArticleAsset`'s `share_token` + `is_public` join), so this
 * proxy never widens what the origin serves.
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
const ORIGIN_TIMEOUT_MS = 10_000;

/**
 * The origin's own asset-id grammar, read from its asset lookup
 * (`selectPublicArticleAsset`): the id joins `file_objects f ON f.id::text =
 * a.file_object_id`, and `file_objects.id` is a Postgres uuid (uuidv7), whose
 * text form is the canonical lowercase 8-4-4-4-12 hex. Nothing outside that
 * shape can ever match the ownership join, so a non-conforming id is answered
 * locally — the same cacheable empty 404 an unshared asset gets — and the
 * origin is never asked to look it up (SEC-001 MEDIUM-2: hostile ids must not
 * become origin DB lookups). The sha256-hex `content_hash` is the blob key
 * the origin checks AFTER that join; it is not the id this route receives.
 */
const ORIGIN_ASSET_ID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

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
  // A valid token is NOT authorization — this only decides whether the
  // origin client may attempt the fetch. Hostile path text never forms an
  // origin URL.
  if (!isOriginShareToken(token)) {
    return notSharedResponse();
  }
  // Same discipline for the asset id: only the shape the origin's own
  // ownership join could ever match is forwarded; everything else gets the
  // local cacheable 404 with zero origin requests.
  if (!ORIGIN_ASSET_ID_RE.test(id)) {
    return notSharedResponse();
  }

  const baseUrl = getOriginBaseUrl();
  const accessHeaders = getOriginAccessHeaders();
  if (!baseUrl || !accessHeaders) {
    return unavailableResponse();
  }

  const requestHeaders = new Headers(accessHeaders);

  let originResponse: Response;
  try {
    originResponse = await fetch(
      `${baseUrl}/article/${encodeURIComponent(token)}/assets/${encodeURIComponent(id)}`,
      {
        method: "GET",
        headers: requestHeaders,
        redirect: "manual",
        signal: AbortSignal.timeout(ORIGIN_TIMEOUT_MS),
      },
    );
  } catch {
    // Connection refused, timeout, abort — never surface the cause.
    return unavailableResponse();
  }

  if (originResponse.status === 404) {
    await originResponse.body?.cancel();
    return notSharedResponse();
  }
  if (originResponse.status !== 200) {
    await originResponse.body?.cancel();
    return unavailableResponse();
  }

  // Route-owned headers only: content metadata passes through, the origin's
  // no-store does not.
  const responseHeaders = cacheableHeaders();
  responseHeaders.set(
    "Content-Type",
    originResponse.headers.get("Content-Type") ?? "application/octet-stream",
  );

  // Stream the real origin body — never buffered into a placeholder. The
  // response may be chunked-framed (workerd cannot know a stream's length
  // without buffering it, and buffering is prohibited here); the byte-exact
  // body is the content-length contract.
  return new Response(originResponse.body, {
    status: 200,
    headers: responseHeaders,
  });
}
