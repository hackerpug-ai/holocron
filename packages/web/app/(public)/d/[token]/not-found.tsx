import { ShareIcon } from "lucide-react";

/**
 * The withdrawn state — origin returned 404 for the share token. Deliberately
 * NOT `EmptyState`: that molecule imports `@/components/ui/button`, which
 * wraps a Base UI component shipping its own `"use client"` runtime (same
 * class of issue as BLK-08 for `Figure`/`HeadingAnchor`). `withdrawn` has no
 * action anyway (`EmptyState`'s own config carries neither `actionLabel` nor
 * `onAction` for this variant) — plain markup covers it with zero JS.
 */
export default function PublicReaderNotFound() {
  return (
    <div className="grid min-h-svh place-items-center bg-paper px-6 text-center">
      <div className="flex flex-col items-center gap-3">
        <ShareIcon className="size-8 text-paper-ink-muted" />
        <p className="text-body text-paper-ink">
          This document is no longer shared.
        </p>
      </div>
    </div>
  );
}
