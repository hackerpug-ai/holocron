import { ProvenanceHeader } from "@/components/molecules/ProvenanceHeader";
import { DocumentBody } from "@/components/organisms/DocumentBody";
import { ReadingProgressRail } from "@/components/ReadingProgressRail";

export type PublicReaderScreenProps = {
  markdown: string;
  assetBase: string;
  publisher: string;
  publishedAt: string;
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
 */
export function PublicReaderScreen({
  markdown,
  assetBase,
  publisher,
  publishedAt,
  category,
  readingTime,
  wordCount,
}: PublicReaderScreenProps) {
  return (
    <>
      <ReadingProgressRail />
      <div className="reading-column py-8">
        <div className="reading-measure-pad">
          <ProvenanceHeader
            category={category}
            publishedAt={publishedAt}
            publisher={publisher}
            readingTime={readingTime}
            wordCount={wordCount}
          />
        </div>
        <DocumentBody assetBase={assetBase} markdown={markdown} />
      </div>
    </>
  );
}
