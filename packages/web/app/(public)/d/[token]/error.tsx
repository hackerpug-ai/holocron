"use client";

import { TRY_AGAIN_COPY } from "@/lib/public-reader/try-again-page";
import { PUBLIC_RENDER_ERROR_MARKER } from "@/lib/public-render-marker";

/**
 * The unreachable state — origin fetch threw or returned 5xx. The ONE
 * "use client" file permitted anywhere under `app/(public)/**` (`10-routing.md`,
 * `07-ui-infrastructure.md:202`) — Next.js requires error boundaries to be
 * client components regardless.
 *
 * FIX-VARY-MASKING: the root element carries `PUBLIC_RENDER_ERROR_MARKER`.
 * vinext 1.0.0-beta.8 commits this boundary's render as an HTTP 200 stream;
 * `worker/document-response.ts` sniffs the inner cache-fill render for the
 * marker and downgrades it to a truthful 502 + no-store before the public
 * cache boundary classifies it — an error shell must never be cached as a
 * document. Removing the attribute silently re-opens the outage-masking
 * defect (REGATE-WEB-007); keep the attribute and the worker sniff in
 * lockstep.
 */
export default function PublicReaderError() {
  return (
    <div
      className="grid min-h-svh place-items-center bg-paper px-6"
      {...{ [PUBLIC_RENDER_ERROR_MARKER]: "origin-unavailable" }}
    >
      <div className="max-w-[var(--measure)] text-paper-ink">
        <h1 className="text-balance text-h3">{TRY_AGAIN_COPY.heading}</h1>
        <p className="mt-4 text-pretty text-body">{TRY_AGAIN_COPY.text}</p>
        <a
          className="mt-2 inline-block py-3 underline underline-offset-4"
          data-testid="public-retry-link"
          href={TRY_AGAIN_COPY.href}
        >
          {TRY_AGAIN_COPY.action}
        </a>
      </div>
    </div>
  );
}
