import "server-only";

// The document-asset REST hop (LIB11-002) — the operator reading column's
// twin of the public reader's `fetchPublicAsset` (lib/public-reader/origin.ts).
// It is deliberately OUTSIDE server/device/mcp.ts: MCP is a tools/call round
// trip, this is a plain REST GET against the origin's
// `/api/documents/:documentId/assets/:fileObjectId` route (PLAT11-002), so it
// shares only the env boundary (`getOriginBaseUrl` + `getDeviceMcpHeaders`)
// and the origin's id grammar (`ORIGIN_ASSET_ID_RE` — reused, never
// re-declared).
//
// Contract (mirrors fetchPublicAsset): both ids are grammar-gated BEFORE any
// URL is constructed, so a malformed or traversal-shaped id can never carry
// the Worker's web key onto a hand-built path; a missing URL or key binding
// fails closed with no fetch; every hop is `redirect: "manual"` (a 3xx from
// the origin or its Access front is a failure, never followed) under an
// AbortSignal budget; device 404 is the asset's not-found; ANY other failure
// (device 401/403 for a refused key, a 3xx, a timeout, a refused connection)
// collapses into one `unavailable` — never distinguished for the caller, so
// an outage can never be reported as the operator's session problem. The body
// is streamed through untouched — never buffered into a placeholder.

import { getDeviceMcpHeaders, getOriginBaseUrl } from "../../lib/env.server";
import { ORIGIN_ASSET_ID_RE } from "../../lib/public-reader/origin";

const ORIGIN_TIMEOUT_MS = 10_000;

export type DocumentAssetFetch =
  | { ok: true; body: ReadableStream<Uint8Array> | null; contentType: string }
  | { ok: false; reason: "invalid-id" | "not-found" | "unavailable" };

/**
 * Streams one archive document's attached asset bytes from the origin by
 * document id — for shared and unshared documents alike. Authorization is the
 * caller's problem BEFORE this call (the route's session boundary) and the
 * origin's (the document_assets join); this hop only carries the Worker's
 * own credentials.
 */
export async function fetchDocumentAsset(
  documentId: string,
  id: string,
): Promise<DocumentAssetFetch> {
  // The origin's canonical lowercase UUID grammar (ORIGIN_ASSET_ID_RE),
  // applied to BOTH ids: a non-conforming id never forms an origin URL.
  if (!ORIGIN_ASSET_ID_RE.test(documentId) || !ORIGIN_ASSET_ID_RE.test(id)) {
    return { ok: false, reason: "invalid-id" };
  }

  const baseUrl = getOriginBaseUrl();
  const deviceHeaders = getDeviceMcpHeaders();
  // Without the URL or the credential the hop is never constructed — a
  // missing key is NOT a fallback condition (env.server.ts discipline).
  if (!baseUrl || !deviceHeaders) {
    return { ok: false, reason: "unavailable" };
  }

  try {
    const originResponse = await fetch(
      `${baseUrl}/api/documents/${encodeURIComponent(documentId)}/assets/${encodeURIComponent(id)}`,
      {
        method: "GET",
        headers: deviceHeaders,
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
    // Connection refused, timeout, abort — the caller gets one outage shape.
    return { ok: false, reason: "unavailable" };
  }
}
