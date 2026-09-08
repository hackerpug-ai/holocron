import { ProvenanceHeader } from "@/components/molecules/ProvenanceHeader";
import { TableOfContents } from "@/components/molecules/TableOfContents";
import { DocumentBody } from "@/components/organisms/DocumentBody";
import { ReadingProgressRail } from "@/components/ReadingProgressRail";
import { documentHeadings } from "@/lib/heading-slugs";

export type PublicReaderScreenProps = {
  title: string;
  markdown: string;
  assetBase: string;
  publisher: string;
  publishedAt: string;
  publishedAtLabel: string;
  category: string;
  readingTime: string;
  wordCount: string;
};

/**
 * `/d/[token]` — the "document" state. `withdrawn` and `unreachable` are
 * separate Next.js files (`not-found.tsx`, `error.tsx`) per `10-routing.md`,
 * not sub-states of this component. `figure-enlarged` needs no state here
 * either — it's a native `popover`, not app state.
 *
 * ZERO CLIENT JAVASCRIPT — no `"use client"`, no hooks, matching
 * `DocumentBody`'s own constraint. All content arrives via props; this
 * component never fetches.
 *
 * Layout: the page wrapper is a full-width `.reading-column` — NO max-width
 * and no inline padding here. `DocumentBody`'s `.typeset` is the PRD's
 * named-track reading grid (see `styles/tokens.css`), so its authored wide
 * figure can reach `full-start`/`full-end` at the viewport edges while every
 * ordinary child stays on the measure track. The provenance band sits above
 * the grid on `.reading-measure-pad`, whose padding reproduces the measure
 * track's start line exactly. A max-width wrapper here was the defect this
 * replaces: it capped the grid, so a full-bleed figure could never leave the
 * measure.
 *
 * The title renders as the page's single `<h1 class="reading-title">` inside
 * `.reading-measure-pad`, ABOVE the provenance band — `ProvenanceHeader` is
 * capped at `max-h-16` at phone width, so a title placed inside it would be
 * clipped. `publishedAtLabel` is the UTC-pinned human date formatted upstream
 * (`page.tsx`); `publishedAt` stays the machine-readable ISO instant.
 *
 * READ04-002: `documentHeadings(markdown)` runs exactly once here and its
 * result feeds `TableOfContents` — the same derivation `DocumentBody` uses
 * for its own heading ids, never re-slugified. `TableOfContents` is a direct
 * `.reading-column` child (never nested inside `.typeset`), so it can never
 * become a grid item on the measure track; it renders `null` below 1440px
 * via `styles/tokens.css`, and `null` outright when the document carries no
 * headings.
 */
export function PublicReaderScreen({
  title,
  markdown,
  assetBase,
  publisher,
  publishedAt,
  publishedAtLabel,
  category,
  readingTime,
  wordCount,
}: PublicReaderScreenProps) {
  // DESIGN-006 (parallel sibling) adds `publishedAtLabel` to
  // `ProvenanceHeaderProps` and renders it as the `<time>` text; this task
  // owns the wire and passes the pre-formatted UTC-pinned label through.
  const provenanceProps = {
    category,
    publishedAt,
    publishedAtLabel,
    publisher,
    readingTime,
    wordCount,
  };
  const headings = documentHeadings(markdown).map((heading) => ({
    id: heading.id,
    label: heading.text,
  }));

  return (
    <>
      <ReadingProgressRail />
      <div className="reading-column py-8">
        <TableOfContents headings={headings} />
        <div className="reading-measure-pad">
          <h1 className="reading-title">{title}</h1>
          <ProvenanceHeader {...provenanceProps} />
        </div>
        <DocumentBody assetBase={assetBase} markdown={markdown} />
      </div>
    </>
  );
}
