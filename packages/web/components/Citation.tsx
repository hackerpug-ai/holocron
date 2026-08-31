import { cn } from "@/lib/utils";

export type CitationProps = React.ComponentProps<"a"> & {
  /** The citation number, e.g. 1, 2, 3 — rendered as a superscript numeral. */
  index: number;
};

/**
 * An inline citation marker, for use inside the reading measure.
 *
 * Renders as `<a href="#{id}"><sup>{index}</sup></a>` — a plain link, so it
 * works with zero client JavaScript on the public reader. Colour comes from
 * `--paper-link`, one of the two accent-derived tokens allowlisted inside
 * `.measure` (the other is `--focus-ring`); every other identity token is
 * neutralised there by `styles/tokens.css`.
 *
 * The 44px tap-target floor the PRD sets for public-page controls cannot be
 * met by a bare superscript glyph without breaking the line box. The padding
 * below (`-my-[.45em] -mx-[.3em] py-[.45em] px-[.3em]`) expands the hit area
 * without moving the glyph — narrower than 44px, the closest a superscript
 * gets. See `.spec/prds/web-client/designs/gap-designs.html` G1 for the
 * documented trade-off and the alternative treatments considered.
 */
export function Citation({ index, className, ...props }: CitationProps) {
  return (
    <a
      className={cn(
        "-mx-[0.3em] -my-[0.45em] rounded-sm px-[0.3em] py-[0.45em] text-paper-link no-underline tabular-nums hover:underline hover:underline-offset-2",
        className,
      )}
      {...props}
    >
      <sup className="font-semibold text-[0.72em] leading-none">{index}</sup>
    </a>
  );
}
