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
 *
 * TWO POINTER WORLDS, ONE CLASS STRING (DESIGN-010). At `(pointer: fine)`
 * nothing here changed: the `#` is a ~12 x 28 CSS px inline glyph at
 * `opacity: 0`, revealed by `group-hover` / `group-focus-within`, so the
 * reading measure at >=1024px is byte-identical to before. At
 * `(pointer: coarse)` the same glyph keeps its 0.6 opacity and gains
 * `min-w`/`min-h` of `--tap-min` with its content centred, so the visible `#`
 * does not move but the tappable box grows from a measured 14.19 x 27.81 to
 * 44 x 44. Growth is min-size on an already-`inline-flex` box, never padding,
 * margin, a block box, or an out-of-flow position. `--tap-min` is consumed
 * from `styles/tokens.css:150`, never redefined and never hardcoded — the
 * media query is the whole mechanism, so the floor also holds with
 * JavaScript disabled.
 *
 * PRD CONTRADICTION — REPORTED, UNRESOLVED (DESIGN-010). The PRD line
 * `.spec/prds/web-client/10-technical-requirements/07-ui-infrastructure.md:383`
 * is truncated mid-word in the source file. Quoted verbatim, its middle cell
 * reads:
 *
 *   "Heading-anchor affordances revealed only at (hover:hover) and (pointer:fine); at coarse pointers no gl"
 *
 * Read to its apparent end ("no glyph"), that sentence forbids the very
 * coarse-pointer `#` this component keeps — while the same cell sets the
 * `>=44x44 CSS px (--tap-min)` floor this component now meets. Both readings
 * cannot hold at once: no product JavaScript writes a clipboard on the public
 * tree, so on a phone this glyph is the ONLY route to a section address, and
 * removing it leaves a phone reader with none. This component therefore keeps
 * the glyph and sizes it, and the contradiction is left UNRESOLVED for the
 * PRD authority to rule on. Nothing under `.spec/prds/` was edited to make it
 * go away.
 */
export function HeadingAnchor({ headingId }: HeadingAnchorProps) {
  return (
    <a
      aria-label="Link to this section"
      className={cn(
        "ml-2 inline-flex align-middle text-paper-ink-muted no-underline opacity-0 transition-opacity",
        "pointer-fine:group-hover:opacity-100 pointer-fine:group-focus-within:opacity-100",
        "pointer-coarse:opacity-60",
        "pointer-coarse:min-h-[var(--tap-min)] pointer-coarse:min-w-[var(--tap-min)] pointer-coarse:items-center pointer-coarse:justify-center",
        "hover:text-paper-link focus-visible:opacity-100",
      )}
      href={`#${headingId}`}
    >
      #
    </a>
  );
}
