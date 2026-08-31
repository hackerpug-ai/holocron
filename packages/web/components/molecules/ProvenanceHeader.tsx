import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

export type ProvenanceHeaderProps = {
  publisher: string;
  publishedAt: string;
  category: string;
  readingTime: string;
  wordCount: string;
  /** Slot filled by `ShareControl` in the authed reader only. */
  action?: React.ReactNode;
};

/**
 * The what/who/when band. On the public page this slim band is the entire
 * identity budget — the one surface a stranger's provenance triage happens
 * on, since there is no second screen and no about page.
 *
 * Pure display composition: every value arrives as a prop, nothing here
 * manages state. Renders inside chrome, not the measure, so this is one of
 * the few surfaces where a `--border` hairline closes the band deliberately.
 */
export function ProvenanceHeader({
  publisher,
  publishedAt,
  category,
  readingTime,
  wordCount,
  action,
}: ProvenanceHeaderProps) {
  return (
    <header
      className={cn(
        "flex max-h-16 flex-wrap items-center gap-x-3 gap-y-1 border-border border-b pb-4 text-caption text-paper-ink-muted sm:max-h-[88px]",
      )}
    >
      <span className="font-medium text-paper-ink">{publisher}</span>
      <span aria-hidden>·</span>
      <time dateTime={publishedAt}>{publishedAt}</time>
      <span aria-hidden>·</span>
      <span>
        {readingTime} · {wordCount}
      </span>
      <Badge className="ml-auto" variant="secondary">
        {category}
      </Badge>
      {action}
    </header>
  );
}
