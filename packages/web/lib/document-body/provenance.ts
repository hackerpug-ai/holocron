/**
 * The ONE provenance source for both document mounts (LIB11-003): word
 * count, reading time, and the UTC-pinned date label, computed from ONE
 * published-instant cascade — so `/library/<id>`'s band and `/d/<token>`'s
 * band agree by construction, never by copy.
 *
 * Extracted VERBATIM from `app/(public)/d/[token]/page.tsx` (the module-scope
 * formatter and the band fields of `publicReaderProps`) and from
 * `lib/public-reader/unfurl.ts` (`publishedInstantFromArticle`), the same
 * extraction discipline as `resolve-asset-src.ts`. The public page's rendered
 * output stays byte-identical: every arithmetic and formatting literal below
 * is the public page's own, moved not rewritten. Its regression suites own
 * that guarantee.
 *
 * The cascade widens `createdAt` to accept the operator `DocumentRecord`'s
 * ISO string beside the public `ArticleDoc`'s epoch number — the DATE TRAP
 * the sprint names: reading one wire shape as the other serialises every
 * date as `1 January 1970`. Non-empty strings win in declaration order
 * (`publishedAt`, then `date`, then `createdAt`), exactly the public page's
 * cascade; a runtime clock is never consulted and no default is fabricated.
 */

/** The public publication-date label formatter. Constructed ONCE at module
 * scope (not per request) and pinned to `timeZone: 'UTC'`. `publishedAt` is a
 * timestamptz, so a runtime west of UTC would otherwise render a
 * `2026-03-12` instant as `11 March 2026` — a valid-looking wrong date that a
 * substring match would pass. `en-GB` day-month-year order produces the PRD's
 * `12 March 2026` literal exactly. */
const PUBLISHED_DATE_FORMATTER = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});

/** Prose word count — the public page's exact arithmetic. */
export function countWords(markdown: string): number {
  return markdown.trim() ? markdown.trim().split(/\s+/).length : 0;
}

/** The `2 min` reading-time label at 200 wpm, floored at one minute. */
export function readingTimeLabel(words: number): string {
  return `${Math.max(1, Math.ceil(words / 200))} min`;
}

/** The `4,925 words` count label, `en-US` grouped. */
export function wordCountLabel(words: number): string {
  return `${words.toLocaleString("en-US")} words`;
}

/**
 * The published-instant cascade: the first non-empty string instant wins —
 * `publishedAt`, then `date`, then `createdAt` (an epoch number on the
 * public wire, an ISO string on the device wire) — else the epoch, exactly
 * as the public page's `publishedInstantFromArticle` resolved it.
 */
export function publishedInstantFrom(input: {
  publishedAt?: unknown;
  date?: unknown;
  createdAt?: unknown;
}): Date {
  const nonEmptyString = (value: unknown) =>
    typeof value === "string" && value.trim().length > 0;
  const publishedFrom = nonEmptyString(input.publishedAt)
    ? input.publishedAt
    : nonEmptyString(input.date)
      ? input.date
      : typeof input.createdAt === "number" || nonEmptyString(input.createdAt)
        ? input.createdAt
        : 0;
  return new Date(publishedFrom as string | number);
}

/** The human label paired with the machine-readable instant: `12 March 2026`. */
export function formatPublishedAtLabel(instant: Date): string {
  return PUBLISHED_DATE_FORMATTER.format(instant);
}

/**
 * The full band derivation both mounts share: the machine-readable ISO
 * instant, its UTC-pinned label, and the reading time / word count pair
 * computed from the same markdown the body renders.
 */
export function documentProvenance(input: {
  markdown: string;
  publishedAt?: unknown;
  date?: unknown;
  createdAt?: unknown;
}): {
  publishedAt: string;
  publishedAtLabel: string;
  readingTime: string;
  wordCount: string;
} {
  const words = countWords(input.markdown);
  const instant = publishedInstantFrom(input);
  return {
    publishedAt: instant.toISOString(),
    publishedAtLabel: formatPublishedAtLabel(instant),
    readingTime: readingTimeLabel(words),
    wordCount: wordCountLabel(words),
  };
}
