/**
 * FIX-VARY-MASKING — document-response fidelity transforms for the public
 * reader Worker surface (`/d/<token>`).
 *
 * Two vinext 1.0.0-beta.8 defects are corrected here, at the outermost Worker
 * entry (`worker/index.ts`), so the landed proxy.ts boundary keeps its exact
 * semantics (REGATE-WEB-007 regression suite stays the contract):
 *
 *  1. VARY STAMPING. vinext's outer response finalizer
 *     (`finalizeAppRscResponse`) unconditionally stamps its RSC
 *     flight-navigation `Vary` list onto every non-3xx, non-static response —
 *     including the shared public document that must be cache-partition-safe.
 *     The sprint gate demands zero `Vary` on the `/d/<token>` document
 *     response. The strip below removes `Vary` from that surface only, and
 *     deliberately spares `text/x-component` RSC flight payloads, whose Vary
 *     list the client router genuinely needs for flight-cache correctness.
 *
 *  2. OUTAGE MASKING. A thrown page render (origin unreachable / bad answer)
 *     is committed by vinext as an HTTP 200 stream rendering the sibling
 *     `error.tsx` boundary (REGATE-WEB-007 root cause). proxy.ts observes a
 *     200, applies the public cache pair, and `cache.put`s the error shell —
 *     the outage disappears behind a cacheable 200. `assertDocumentRenderFidelity`
 *     buffers the inner document render (bounded), sniffs it for the
 *     render-error marker stamped by `error.tsx`, and downgrades a marked
 *     body to a real 502 + `no-store` BEFORE the boundary classifies it —
 *     so the transient-failure branch (never cached) runs instead.
 *
 * The proxies returned by these helpers preserve the original status, headers
 * and body bytes; a healthy document render flows through byte-identical.
 */

import { PUBLIC_RENDER_ERROR_MARKER } from "../lib/public-render-marker";

/** proxy.ts matcher shape: `/d/:token` — exactly one path segment. */
const DOCUMENT_PATH_PATTERN = /^\/d\/[^/]+$/;

/** RSC flight payloads keep their navigation Vary (client router contract). */
const RSC_FLIGHT_CONTENT_TYPE = "text/x-component";

/**
 * Upper bound for sniffing an inner document render. Real documents here are
 * tens of KB and the error shell ~10 KB; past this cap the body is by
 * definition not an error shell, so the remaining stream is passed through
 * unbuffered instead of being held in memory.
 */
const SNIFF_CAP_BYTES = 8 * 1024 * 1024;

/** proxy.ts matcher semantics: `/d/<token>`, single segment. */
export function isPublicDocumentPath(pathname: string): boolean {
  return DOCUMENT_PATH_PATTERN.test(pathname);
}

/**
 * Statuses the public-cache boundary classifies as cacheable documents;
 * every other status is the transient-failure class (outage, 5xx).
 */
const CACHEABLE_DOCUMENT_STATUSES = new Set([200, 404]);

/**
 * Finalize a client-facing `/d/<token>` response:
 *
 *  - strip the framework's navigation `Vary` (RSC flight payloads spared —
 *    their Vary list is load-bearing for the client router's flight cache);
 *  - strip the next.config `Cloudflare-CDN-Cache-Control` stamp from every
 *    non-cacheable status. vinext applies config headers to ALL final
 *    responses on the path, so a truthful 502 would otherwise advertise the
 *    public CDN policy (`max-age=60`) — inviting shared caches to serve the
 *    outage error. The pair belongs on 200/404 documents only.
 */
export function finalizeDocumentResponse(response: Response): Response {
  const contentType = response.headers.get("content-type") ?? "";
  const isRscFlight = contentType.startsWith(RSC_FLIGHT_CONTENT_TYPE);
  const hasVary = response.headers.has("vary");
  const hasCdnStamp =
    !CACHEABLE_DOCUMENT_STATUSES.has(response.status) &&
    response.headers.has("cloudflare-cdn-cache-control");
  if (isRscFlight || (!hasVary && !hasCdnStamp)) return response;

  const headers = new Headers(response.headers);
  if (hasVary && !isRscFlight) headers.delete("vary");
  if (hasCdnStamp) headers.delete("cloudflare-cdn-cache-control");
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

/**
 * Downgrade a marked error-boundary 200 stream to a real 502 + no-store.
 * Any non-200 response, non-HTML payload, or body past the sniff cap is
 * returned untouched.
 */
export async function assertDocumentRenderFidelity(
  rendered: Response,
): Promise<Response> {
  const contentType = rendered.headers.get("content-type") ?? "";
  if (
    rendered.status !== 200 ||
    !contentType.startsWith("text/html") ||
    !rendered.body
  ) {
    return rendered;
  }

  const reader = rendered.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  let overflowed = false;
  let errorRender = false;
  // Carry-over of the last (marker.length - 1) decoded characters so a marker
  // split across two stream chunks is still detected.
  let carry = "";
  const decoder = new TextDecoder();

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    total += value.byteLength;
    const text = carry + decoder.decode(value, { stream: true });
    if (text.includes(PUBLIC_RENDER_ERROR_MARKER)) {
      errorRender = true;
      break;
    }
    carry = text.slice(
      Math.max(0, text.length - (PUBLIC_RENDER_ERROR_MARKER.length - 1)),
    );
    if (total > SNIFF_CAP_BYTES) {
      // Far larger than any error shell — stop buffering; stream the rest.
      overflowed = true;
      break;
    }
  }

  if (errorRender) {
    // Free the abandoned error stream; nothing downstream needs it — the
    // caller (proxy.ts transient branch) receives this synthetic 502, never
    // caches it, and the client sees a truthful origin-failure status.
    void reader.cancel().catch(() => {});
    return new Response(
      "Public document render failed: the origin is unavailable.",
      {
        status: 502,
        headers: {
          "content-type": "text/plain; charset=utf-8",
          "cache-control": "no-store",
        },
      },
    );
  }

  if (!overflowed) {
    // Sniff completed within the cap: reconstitute the exact bytes.
    const body = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) {
      body.set(chunk, offset);
      offset += chunk.byteLength;
    }
    return new Response(body, {
      status: rendered.status,
      statusText: rendered.statusText,
      headers: rendered.headers,
    });
  }

  // Cap overflow: replay what was buffered, then pump the live remainder.
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(chunk);
    },
    async pull(controller) {
      try {
        const { done, value } = await reader.read();
        if (done) {
          controller.close();
          return;
        }
        controller.enqueue(value);
      } catch (error) {
        controller.error(error);
      }
    },
    cancel() {
      void reader.cancel().catch(() => {});
    },
  });
  return new Response(body, {
    status: rendered.status,
    statusText: rendered.statusText,
    headers: rendered.headers,
  });
}

/**
 * Remove the framework's navigation `Vary` from a public document response.
 * RSC flight payloads (`text/x-component`) are spared — their Vary list is
 * load-bearing for the client router's flight cache.
 *
 * Retained as the Vary-only form for focused tests; the Worker entry uses
 * `finalizeDocumentResponse`.
 */
export function stripNavigationVary(response: Response): Response {
  if (!response.headers.has("vary")) return response;
  const contentType = response.headers.get("content-type") ?? "";
  if (contentType.startsWith(RSC_FLIGHT_CONTENT_TYPE)) return response;
  const headers = new Headers(response.headers);
  headers.delete("vary");
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}
