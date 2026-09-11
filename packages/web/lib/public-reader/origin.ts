import { headers } from "next/headers";

import { getOriginAccessHeaders, getOriginBaseUrl } from "../env.server";
import { isOriginShareToken } from "../share-token";

/**
 * The single origin client for the public reader. Every privileged hop to the
 * platform origin crosses this module: the share-token grammar (and, for
 * assets, the origin UUID id grammar) gates whether a fetch may be constructed
 * at all, `env.server.ts` attaches the CF Access service-token headers, and
 * every failure below the boundary collapses into one controlled,
 * uncacheable, diagnostics-free outage.
 *
 * Production hops:
 *   - `fetchPublicDocument` — JSON `ArticleDoc` for `/d/[token]` (PLAT-003)
 *   - `fetchPublicAsset`    — streamed bytes for `/d/[token]/assets/[id]`
 *
 * A valid token is NOT authorization and a missing credential tuple is NOT a
 * fallback condition: without both headers the fetch is never constructed, so
 * no unauthenticated origin request can exist (SEC-001 posture, carried over
 * from the incumbent `packages/docs-reader` reader).
 */

const ORIGIN_TIMEOUT_MS = 10_000;

/**
 * The origin's own asset-id grammar (`selectPublicArticleAsset` joins
 * `file_objects.id::text`). Nothing outside the canonical lowercase UUID can
 * ever match, so a non-conforming id is answered locally — the origin is
 * never asked to look it up.
 */
export const ORIGIN_ASSET_ID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export type PublicDocumentFetch =
  | { ok: true; body: string; contentType: string }
  | { ok: false; reason: "invalid-token" | "not-found" | "unavailable" };

export type PublicAssetFetch =
  | { ok: true; body: ReadableStream<Uint8Array> | null; contentType: string }
  | {
      ok: false;
      reason: "invalid-token" | "invalid-id" | "not-found" | "unavailable";
    };

/**
 * The one outage response for every boundary failure (misconfiguration,
 * unreachable origin, non-200 origin answer). Fail closed: 502, no-store, a
 * calm message, and nothing about which variable was missing or why the hop
 * failed — a stranger must learn nothing from an outage.
 */
export function originUnavailableResponse(): Response {
  return new Response("<p>temporarily unavailable</p>", {
    status: 502,
    headers: {
      "content-type": "text/html; charset=utf-8",
      "cache-control": "no-store",
    },
  });
}

function originAccess(): { baseUrl: string; headers: Headers } | null {
  const baseUrl = getOriginBaseUrl();
  const accessHeaders = getOriginAccessHeaders();
  if (!baseUrl || !accessHeaders) return null;
  return { baseUrl, headers: new Headers(accessHeaders) };
}

/**
 * Request-scoped single-flight for the document hop (FIX-EDGE-004-1).
 *
 * WHY NOT REACT `cache()` ALONE: the page wraps its head/body reads in React
 * `cache()` for the sequential case, but under the vinext worker runtime the
 * metadata render and the body render hold separate `cache()` scopes — two
 * CONCURRENT first callers each miss and each open a privileged hop (one cold
 * MISS produced two `/article/<token>` origin lines 1-2 ms apart, live and
 * withdrawn alike; captured under `.tmp/FIX-EDGE-004-1/cycle-1/red/`). Here
 * the IN-FLIGHT PROMISE itself is what is shared: a second caller in the same
 * request awaits the same promise — never a second GET, never a re-parse.
 *
 * REQUEST SCOPING: the WeakMap is keyed on the request-scoped ReadonlyHeaders
 * identity from `next/headers` (the runtime memoizes exactly one sealed
 * instance per HTTP request), so the head and the body of one request share
 * a key while two concurrent requests — even for the same token — get
 * different keys and can never share an in-flight promise (no cross-request
 * body bleed). The key dies with the request, so no state outlives it: this
 * is single-flight, never a cache. The inner map is keyed by token only
 * WITHIN that one request's scope.
 */
const inFlightDocumentHops = new WeakMap<
  object,
  Map<string, Promise<PublicDocumentFetch>>
>();

/**
 * The current request's scoping object, or null when no request scope exists
 * (outside a render/handler). `null` degrades to the un-flighted hop — the
 * contract below is unchanged, only the dedupe is absent.
 */
async function documentHopScope(): Promise<object | null> {
  try {
    return await headers();
  } catch {
    return null;
  }
}

/**
 * Privileged document hop. Requests the content-negotiated JSON branch of
 * `GET /article/:shareToken` — the same representation the public page
 * renders. HTML Accept is the incumbent cutover reader, not this Worker.
 *
 * Contract: `null`-equivalent `{ ok: false }` for invalid-token/not-found,
 * throw for outage, same request headers, same response parsing — and
 * concurrent callers within one request share ONE fetch through the
 * single-flight above.
 */
export async function fetchPublicDocument(
  token: string,
): Promise<PublicDocumentFetch> {
  if (!isOriginShareToken(token)) {
    return { ok: false, reason: "invalid-token" };
  }

  const scope = await documentHopScope();
  if (!scope) {
    return performDocumentHop(token);
  }

  let hops = inFlightDocumentHops.get(scope);
  if (!hops) {
    hops = new Map();
    inFlightDocumentHops.set(scope, hops);
  }
  const existing = hops.get(token);
  if (existing) {
    return existing;
  }
  // Stored BEFORE the first await inside, so every concurrent caller after
  // this point joins this exact promise.
  const flight = performDocumentHop(token);
  hops.set(token, flight);
  return flight;
}

async function performDocumentHop(token: string): Promise<PublicDocumentFetch> {
  const access = originAccess();
  if (!access) {
    return { ok: false, reason: "unavailable" };
  }

  const requestHeaders = access.headers;
  requestHeaders.set("Accept", "application/json");

  try {
    const originRes = await fetch(
      `${access.baseUrl}/article/${encodeURIComponent(token)}`,
      {
        method: "GET",
        headers: requestHeaders,
        redirect: "manual",
        signal: AbortSignal.timeout(ORIGIN_TIMEOUT_MS),
      },
    );

    if (originRes.status === 404) {
      return { ok: false, reason: "not-found" };
    }
    if (originRes.status !== 200) {
      return { ok: false, reason: "unavailable" };
    }

    const body = await originRes.text();
    if (body.trim().length === 0) {
      return { ok: false, reason: "unavailable" };
    }
    const contentType =
      originRes.headers.get("content-type") ??
      "application/json; charset=utf-8";
    if (!contentType.toLowerCase().includes("json")) {
      return { ok: false, reason: "unavailable" };
    }
    return { ok: true, body, contentType };
  } catch {
    // Connection refused, timeout, abort — never surface the cause.
    return { ok: false, reason: "unavailable" };
  }
}

/**
 * Privileged asset hop. Streams origin bytes; never buffers the body. Hostile
 * ids fail locally with `invalid-id` and construct no origin URL.
 */
export async function fetchPublicAsset(
  token: string,
  id: string,
): Promise<PublicAssetFetch> {
  if (!isOriginShareToken(token)) {
    return { ok: false, reason: "invalid-token" };
  }
  if (!ORIGIN_ASSET_ID_RE.test(id)) {
    return { ok: false, reason: "invalid-id" };
  }

  const access = originAccess();
  if (!access) {
    return { ok: false, reason: "unavailable" };
  }

  try {
    const originResponse = await fetch(
      `${access.baseUrl}/article/${encodeURIComponent(token)}/assets/${encodeURIComponent(id)}`,
      {
        method: "GET",
        headers: access.headers,
        redirect: "manual",
        signal: AbortSignal.timeout(ORIGIN_TIMEOUT_MS),
      },
    );

    if (originResponse.status === 404) {
      await originResponse.body?.cancel();
      return { ok: false, reason: "not-found" };
    }
    if (originResponse.status !== 200) {
      await originResponse.body?.cancel();
      return { ok: false, reason: "unavailable" };
    }

    return {
      ok: true,
      body: originResponse.body,
      contentType:
        originResponse.headers.get("Content-Type") ??
        "application/octet-stream",
    };
  } catch {
    return { ok: false, reason: "unavailable" };
  }
}
