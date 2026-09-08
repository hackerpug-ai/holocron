import { cn } from "@/lib/utils";

export type TocHeading = {
  id: string;
  label: string;
};

export type TableOfContentsProps = {
  headings: TocHeading[];
};

/**
 * The margin table of contents in the ≥1440px gutter track — outside the
 * measure, so chrome is permitted, but it "stays quiet."
 *
 * `COMPONENT-GAPS.md` originally marked this "verified covered" because the
 * `ReadingColumn` mockup carries a `toc` boolean prop — that call was wrong.
 * A prop that toggles a mockup's own internal placeholder is not a built
 * component; nothing in the 10 atoms + 8 molecules rendered an actual
 * heading list until this pass.
 *
 * ZERO CLIENT JAVASCRIPT (READ04-002). The scroll-spy active-highlight is
 * DELETED, not reimplemented: CSS `:target` cannot highlight this LIST
 * (it only matches the element whose id equals the fragment), so the landing
 * cue moves to the heading itself as `.typeset h2:target` (`styles/tokens.css`).
 * Activating an entry is a native fragment navigation — no observer, no
 * state, no effect. `[data-document-outline]` is a bare, CSS-free
 * measurement hook (DESIGN-006's `data-provenance-band` precedent); the
 * actual placement rules key off the `.reading-outline`/`.reading-outline-inner`
 * classes below, never off this attribute.
 */
export function TableOfContents({ headings }: TableOfContentsProps) {
  if (headings.length === 0) return null;

  return (
    <nav
      aria-label="On this page"
      className={cn("reading-outline text-caption text-muted-foreground")}
      data-document-outline="true"
    >
      <div className="reading-outline-inner">
        <ul className="flex flex-col gap-2 border-border border-l">
          {headings.map((heading) => (
            <li key={heading.id}>
              <a
                className="-ml-px block border-l-2 border-transparent py-0.5 pl-3 hover:text-foreground"
                href={`#${heading.id}`}
              >
                {heading.label}
              </a>
            </li>
          ))}
        </ul>
      </div>
    </nav>
  );
}
