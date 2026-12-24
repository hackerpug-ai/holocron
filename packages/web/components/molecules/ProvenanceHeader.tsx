import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

export type ProvenanceHeaderProps = {
  publisher: string;
  writer?: string;
  /**
   * The pre-formatted display date ("12 March 2026"), formatted upstream with
   * the UTC pin (READ02-002 owns `Intl.DateTimeFormat('en-GB', …,
   * timeZone: 'UTC')`). This band formats nothing: it displays what it is
   * given. The public wire always passes it; the fallback to the raw
   * `publishedAt` instant keeps the machine value visible only for callers
   * not yet migrated, and never invents a date of its own.
   */
  publishedAtLabel?: string;
  /** The machine-readable ISO instant feeding the `dateTime` attribute. */
  publishedAt: string;
  category: string;
  readingTime: string;
  wordCount: string;
};

/**
 * The what/who/when band. On the public page this slim band is the entire
 * identity budget — the one surface a stranger's provenance triage happens
 * on, since there is no second screen and no about page.
 *
 * `data-provenance-band` is the product-owned measurement hook: a data
 * attribute with NO CSS bound to it, so nothing can style it and no one can
 * remove it as an unused class. The public band's height ceiling comes from the
 * layout tokens `--band-block-phone` / `--band-block-desktop` (DESIGN-005),
 * consumed as an arbitrary property — never a numeric Tailwind literal — so
 * the 25%-of-viewport budget is token-owned and measurable.
 *
 * Pure display composition: every value arrives as a prop, nothing here
 * manages state. Renders inside chrome, not the measure, so this is one of
 * the few surfaces where a `--border` hairline closes the band deliberately.
 */
export function ProvenanceHeader({
  publisher,
  writer,
  publishedAt,
  publishedAtLabel,
  category,
  readingTime,
  wordCount,
}: ProvenanceHeaderProps) {
  return (
    <header
      data-provenance-band="true"
      className={cn(
        "flex flex-wrap items-center gap-x-3 gap-y-1 border-border border-b pb-4 text-caption text-paper-ink-muted",
        !writer &&
          "[max-block-size:var(--band-block-phone)] sm:[max-block-size:var(--band-block-desktop)]",
      )}
    >
      <span className="font-medium text-paper-ink">{publisher}</span>
      {writer && (
        <>
          <span aria-hidden>·</span>
          <span className="wrap-anywhere">{writer}</span>
        </>
      )}
      <span aria-hidden>·</span>
      <time dateTime={publishedAt}>{publishedAtLabel ?? publishedAt}</time>
      <span aria-hidden>·</span>
      <span>
        {readingTime} · {wordCount}
      </span>
      <Badge className="ml-auto" variant="secondary">
        {category}
      </Badge>
    </header>
  );
}
