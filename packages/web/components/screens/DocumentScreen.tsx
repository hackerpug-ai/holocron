"use client";

import Link from "next/link";
import { DeviceUnreachableBanner } from "@/components/molecules/DeviceUnreachableBanner";
import { EmptyState } from "@/components/molecules/EmptyState";
import { ProvenanceHeader } from "@/components/molecules/ProvenanceHeader";
import { DocumentBody } from "@/components/organisms/DocumentBody";
import { toast } from "@/components/ui/toast";

export type DocumentScreenProps =
  | {
      state: "document";
      title: string;
      markdown: string;
      assetBase: string;
      /** The machine-readable ISO instant feeding the band's `dateTime`. */
      publishedAt: string;
      /** The pre-formatted UTC-pinned display date, as on the public page. */
      publishedAtLabel: string;
      /** null renders exactly what the public page renders for a missing category. */
      category: string | null;
      readingTime: string;
      wordCount: string;
    }
  | { state: "not-found" }
  | {
      state: "device-unreachable";
      /** `asleep` — any non-401/403 device problem; `unauthorized` — refused. */
      status: "asleep" | "unauthorized";
      /** The asleep state's Retry; unauthorized's own action is the banner's
       * /sign-in link, so it needs none. */
      onRetry?: () => void;
    };

/**
 * `/library/[documentId]` — the operator's reading column, composed exactly
 * like `PublicReaderScreen` around the ONE shared `DocumentBody` (differing
 * only by `assetBase`): a full-width `.reading-column` root (no max-width
 * wrapper — the named-track grid in `styles/tokens.css` owns the measure and
 * the one authored full-bleed breakout), the title and provenance band in
 * `.reading-measure-pad` above the grid, and `DocumentBody` as the DIRECT
 * root child so `.reading-column > .typeset` applies.
 *
 * A discriminated union on `state` (07-ui-infrastructure.md:508-515):
 *
 *   document          the composition above; no TableOfContents and no
 *                     ReadingProgressRail on this mount (both are chrome
 *                     outside UC-LIB-03's ACs, and the rail's scroll()
 *                     timeline tracks the document root, not AppShell's
 *                     overflow pane).
 *   not-found         frame library-dc/09 via `EmptyState`'s not-found
 *                     variant, plus a REAL /library link — never a no-op
 *                     button.
 *   device-unreachable  `DeviceUnreachableBanner` alone, at the top of the
 *                     pane: the device copy reaches this screen only through
 *                     the banner (this file never imports the device-copy
 *                     module), never the not-found copy.
 *
 * Sprint 11 mounts nothing operator-only inside or above the measure:
 * `ShareControl` (bound to the no-op `toggleDocumentShare`) and
 * `AskAboutThis` (its /chats?quote= hand-off is read by no page) are
 * UNMOUNTED, not hidden — a control that does nothing is not shipped.
 *
 * Stays `"use client"` for LIB11-006's wave-B heading-anchor onClick; with
 * AskAboutThis gone it needs no router and no refs.
 *
 * LIB11-006 — ONE delegated click listener on THIS document-state root (no
 * `useCallback`, per REACT-RULES). A click whose target sits inside a
 * `.typeset a[aria-label="Link to this section"]` writes that anchor's
 * absolute href (`new URL(href, location.href)`) to the clipboard and
 * confirms `Link copied` through the shell's toast manager — the confirmation
 * is raised only in `writeText`'s fulfilment handler, so a rejected write
 * raises nothing. It never calls `preventDefault`: the anchor's native hash
 * navigation, `:target` and `scroll-mt` stay the scroll mechanism. The
 * listener lives HERE and nowhere else — `DocumentBody` and `HeadingAnchor`
 * stay unchanged and zero-JS, so the public reader's tree gains no client
 * JavaScript and its anchors keep navigating without copying.
 */
export function DocumentScreen(props: DocumentScreenProps) {
  if (props.state === "not-found") {
    return (
      <div className="grid min-h-full place-items-center px-6 text-center">
        <EmptyState variant="not-found">
          <Link
            className="text-accent underline-offset-4 hover:underline focus-visible:outline-1 focus-visible:outline-ring"
            href="/library"
          >
            Back to the Library
          </Link>
        </EmptyState>
      </div>
    );
  }

  if (props.state === "device-unreachable") {
    return (
      <DeviceUnreachableBanner
        onRetry={props.onRetry}
        status={props.status}
        variant="library"
      />
    );
  }

  const {
    title,
    markdown,
    assetBase,
    publishedAt,
    publishedAtLabel,
    category,
    readingTime,
    wordCount,
  } = props;

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: the column is not an interactive control — one delegated listener catches every heading anchor's click; the anchors stay the real, focusable targets
    // biome-ignore lint/a11y/useKeyWithClickEvents: keyboard Enter on a focused anchor dispatches a real click that bubbles here, so keyboard users get the same copy without a key handler on the column
    <div
      className="reading-column py-8"
      data-testid="document-reading-column"
      onClick={(event) => {
        const anchor = (event.target as Element).closest(
          '.typeset a[aria-label="Link to this section"]',
        );
        if (!anchor) return;
        navigator.clipboard
          .writeText(
            new URL(anchor.getAttribute("href") ?? "", location.href).href,
          )
          .then(
            () => toast.add({ title: "Link copied" }),
            () => {},
          );
      }}
    >
      <div className="reading-measure-pad">
        <h1 className="reading-title">{title}</h1>
        <ProvenanceHeader
          category={category ?? ""}
          publishedAt={publishedAt}
          publishedAtLabel={publishedAtLabel}
          publisher="Holocron"
          readingTime={readingTime}
          wordCount={wordCount}
        />
      </div>
      <DocumentBody assetBase={assetBase} markdown={markdown} />
    </div>
  );
}
