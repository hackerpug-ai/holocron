"use client";

import { LinkIcon } from "lucide-react";
import { toast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";

export type HeadingAnchorProps = {
  /** Already slugified at build time by the heading renderer — this component does not slugify. */
  headingId: string;
};

/**
 * UNDRAWN (`design/inventory.json`) — no captured frame renders this; built
 * against UC-READ-04 AC-1 and `07-ui-infrastructure.md`'s reading-column
 * rules. Hover-reveal is `pointer:fine`-only; touch devices get it always
 * dim rather than hidden, since hover can't reveal it there. The heading
 * this sits beside must carry `scroll-margin-top` to clear the fixed
 * `ReadingProgressRail` and a `group` class for the hover reveal — that's
 * the heading renderer's responsibility (`DocumentBody`), not this one's.
 */
export function HeadingAnchor({ headingId }: HeadingAnchorProps) {
  const handleCopy = async () => {
    const url = `${window.location.origin}${window.location.pathname}#${headingId}`;
    await navigator.clipboard.writeText(url);
    toast.add({ title: "Link copied" });
  };

  return (
    <button
      aria-label="Copy link to this heading"
      className={cn(
        "ml-2 inline-flex align-middle text-muted-foreground opacity-0 transition-opacity",
        "pointer-fine:group-hover:opacity-100 pointer-fine:group-focus-within:opacity-100",
        "pointer-coarse:opacity-60",
      )}
      onClick={handleCopy}
      type="button"
    >
      <LinkIcon className="size-4" />
    </button>
  );
}
