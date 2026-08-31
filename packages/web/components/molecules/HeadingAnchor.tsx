import { cn } from "@/lib/utils";

export type HeadingAnchorProps = {
  /** Already slugified at build time by the heading renderer — this component does not slugify. */
  headingId: string;
};

/**
 * The `#` affordance beside an `h2` in the reading column, carrying
 * `UC-LIB-03` AC-4 and `UC-READ-04` AC-1 ("copy a link to a specific heading
 * and paste it so that a third person lands on that section").
 *
 * UNDRAWN (`design/inventory.json`) — no captured frame renders this; built
 * against the reading-column rules in `07-ui-infrastructure.md`.
 *
 * ZERO CLIENT JAVASCRIPT. An earlier revision was a `"use client"` component
 * that wrote `window.location` into `navigator.clipboard` and raised a toast.
 * That cannot mount on `app/(public)/d/[token]`, where `"use client"` is
 * permitted in exactly one path (`:202`) — and the clipboard was never needed
 * for the acceptance criterion. A plain `<a href="#id">` puts the section's
 * own address in the URL bar when clicked, which is the copyable link; it is
 * how every JS-free documentation site has always done this. `:target` then
 * scrolls to the heading with no listener.
 *
 * The heading this sits beside must carry `scroll-margin-top` to clear the
 * fixed `ReadingProgressRail`, and a `group` class for the hover reveal —
 * that is the heading renderer's responsibility (`DocumentBody`), not this
 * one's. Hover-reveal is `pointer:fine`-only; touch devices get it always
 * dim rather than hidden, since hover cannot reveal it there.
 */
export function HeadingAnchor({ headingId }: HeadingAnchorProps) {
  return (
    <a
      aria-label="Link to this section"
      className={cn(
        "ml-2 inline-flex align-middle text-paper-ink-muted no-underline opacity-0 transition-opacity",
        "pointer-fine:group-hover:opacity-100 pointer-fine:group-focus-within:opacity-100",
        "pointer-coarse:opacity-60",
        "hover:text-paper-link focus-visible:opacity-100",
      )}
      href={`#${headingId}`}
    >
      #
    </a>
  );
}
