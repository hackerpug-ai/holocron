/**
 * Custom Worker entry for @holocron/web — FIX-VARY-MASKING.
 *
 * vinext's own Cloudflare init documents this file as the first-class custom
 * entry (`worker/index.ts` wins over `vinext/server/fetch-handler`; see
 * vinext init-cloudflare `resolveWorkerEntry`), and the fetch-handler
 * docblock blesses the delegation pattern used below:
 *
 *     import handler from "vinext/server/fetch-handler";
 *     return handler.fetch(request, env, ctx);
 *
 * Why a custom entry exists (REGATE-WEB-007 evidence):
 *
 *  1. Vary masking — vinext 1.0.0-beta.8's outer response finalizer stamps
 *     its RSC flight-navigation `Vary` list on every `/d/<token>` document
 *     response. The sprint gate demands zero `Vary` there. Stripped here,
 *     outermost, so proxy.ts's landed boundary semantics are untouched.
 *  2. Outage masking — vinext commits a thrown page render (origin down /
 *     bad answer) as a 200 error-boundary stream; the boundary would cache
 *     that shell as a public document. Inner cache-fill renders are sniffed
 *     for the render-error marker and downgraded to a real 502 + no-store
 *     before proxy.ts classifies them, so only genuine 200/404 documents are
 *     ever cached and outages surface truthfully after the sanctioned 60 s
 *     TTL window of a previously cached real document.
 *
 * Non-`/d/<token>` traffic is a single delegated call with zero post-processing.
 */

import handler from "vinext/server/fetch-handler";
import { INNER_RENDER_HEADER } from "../proxy";
import {
  assertDocumentRenderFidelity,
  finalizeDocumentResponse,
  isPublicDocumentPath,
} from "./document-response";

interface Env {
  /** Static client assets binding (wrangler.jsonc `assets.binding`). */
  ASSETS?: { fetch: (request: Request) => Promise<Response> };
}

type WorkerContext = { waitUntil: (promise: Promise<unknown>) => void };

export default {
  async fetch(
    request: Request,
    env: Env,
    ctx: WorkerContext,
  ): Promise<Response> {
    const url = new URL(request.url);
    if (!isPublicDocumentPath(url.pathname)) {
      return handler.fetch(request, env, ctx);
    }

    const isInnerRender = request.headers.get(INNER_RENDER_HEADER) === "1";
    const response = await handler.fetch(request, env, ctx);

    if (isInnerRender) {
      // proxy.ts's cache-fill render: enforce status fidelity before the
      // boundary classifies it (502 + no-store instead of a cacheable
      // error-boundary 200), and normalize the withdrawn 404 to a
      // token-free body (FIX-READ05-001-1) so the boundary caches bytes
      // that carry no per-request token. Only the GET document fill flows
      // through here.
      if (request.method !== "GET") return response;
      return assertDocumentRenderFidelity(response);
    }

    // Client-facing document response: the gate requires zero Vary, and no
    // public CDN policy on non-cacheable statuses. HEAD mirrors GET
    // semantics (no body); other methods pass through untouched.
    if (request.method !== "GET" && request.method !== "HEAD") {
      return response;
    }
    return finalizeDocumentResponse(response);
  },
};
