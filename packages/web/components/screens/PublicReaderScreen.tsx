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
      <div className="mx-auto max-w-[calc(var(--measure)+2*var(--gutter))] px-[var(--gutter)] py-8">
        <ProvenanceHeader
          category={category}
          publishedAt={publishedAt}
          publisher={publisher}
          readingTime={readingTime}
          wordCount={wordCount}
        />
        <DocumentBody assetBase={assetBase} markdown={markdown} />
      </div>
    </>
  );
}
