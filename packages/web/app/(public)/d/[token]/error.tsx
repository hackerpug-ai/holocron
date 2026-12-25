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
 * marker and replaces it with the 502 + no-store page from
 * `lib/public-reader/try-again-page.ts` before the public cache boundary
 * classifies it — an error shell must never be cached as a document. Removing
 * the attribute silently re-opens the outage-masking defect (REGATE-WEB-007);
 * keep the attribute and the worker sniff in lockstep.
 *
 * A visitor therefore normally gets that page, not this one. This says the same
 * if the boundary ever shows in a browser, and its link reloads the address.
 */
export default function PublicReaderError() {
  return (
    <div
      className="grid min-h-svh place-items-center bg-paper px-6 text-center"
      {...{ [PUBLIC_RENDER_ERROR_MARKER]: "origin-unavailable" }}
    >
      <div className="flex max-w-[var(--measure)] flex-col items-center gap-4">
        <h1 className="text-balance text-h3 text-paper-ink">
          {TRY_AGAIN_COPY.heading}
        </h1>
        <p className="text-pretty text-body text-paper-ink-muted">
          {TRY_AGAIN_COPY.text}
        </p>
        <a
          className="text-body text-paper-ink underline"
          data-testid="public-reader-error-try-again-link"
          // biome-ignore lint/a11y/useValidAnchor: an empty href reopens this address, with or without scripts
          href=""
        >
          {TRY_AGAIN_COPY.action}
        </a>
      </div>
    </div>
  );
}
