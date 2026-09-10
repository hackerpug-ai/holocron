import { ShareIcon } from "lucide-react";
import type { Metadata } from "next";

/**
 * The truthful tab title for the withdrawn state. A 404 renders through the
 * not-found boundary, whose head is assembled from the layouts plus THIS
 * module (the boundary leaf) — the page's `generateMetadata` never runs once
 * the page throws `notFound()`, so its withdrawn-branch title return alone
 * cannot reach the head. A static export is enough: the title is a constant,
 * and the root layout's plain-string title (`app/layout.tsx`) carries no
 * template, so the literal renders verbatim, with no terminal period.
 */
export const metadata: Metadata = {
  title: "This document is no longer shared",
};

/**
 * The withdrawn state — origin returned 404 for the share token. Deliberately
 * NOT `EmptyState`: that molecule imports `@/components/ui/button`, which
 * wraps a Base UI component shipping its own `"use client"` runtime (same
 * class of issue as BLK-08 for `Figure`/`HeadingAnchor`). `withdrawn` has no
 * action anyway (`EmptyState`'s own config carries neither `actionLabel` nor
 * `onAction` for this variant) — plain markup covers it with zero JS.
 *
 * Two-tier design (DESIGN-009): the statement is the page's single <h1> at
 * the GLOBAL text-h3 tier — one calm step under the live reader's --text-title
 * h1 (PublicReaderScreen's reading-title), not a shout — with one muted
 * supporting line attributing the state to the author's deliberate withdrawal.
 * The copy column stays inside var(--measure); every colour is a --paper-*
 * token utility, so the CSS-only prefers-color-scheme block themes this page
 * with zero JavaScript and no flash. Exactly two text tiers, no actions.
 */
export default function PublicReaderNotFound() {
  return (
    <div className="grid min-h-svh place-items-center bg-paper px-6 text-center">
      <div className="flex max-w-[var(--measure)] flex-col items-center gap-4">
        <ShareIcon className="size-8 text-paper-ink-muted" />
        <h1 className="text-balance text-h3 text-paper-ink">
          This document is no longer shared.
        </h1>
        <p className="text-pretty text-body text-paper-ink-muted">
          The author has withdrawn it from public sharing.
        </p>
      </div>
    </div>
  );
}
