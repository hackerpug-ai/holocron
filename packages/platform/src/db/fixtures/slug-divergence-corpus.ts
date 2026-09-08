/**
 * PLAT-008 — a character-class-derived corpus proving risk 48 (the origin's
 * `slugifyText` and the web reader's `DocumentBody.tsx` `slugify` disagree)
 * with a real, servable fixture instead of an assertion about the algorithms
 * in the abstract.
 *
 * The corpus is generated from CHARACTER-CLASS RULES, not from a list of
 * divergences someone found by hand: the origin deletes every character
 * outside `[A-Za-z0-9_\s-]`; the web reader replaces every run outside
 * `[a-z0-9]` with a single `-`. For each of `.` `'` `/` `:` `+` `#` `%` `&`,
 * `_`, a non-ASCII letter and an emoji (11 classes), the corpus ships BOTH an
 * inside-a-word heading (the two algorithms disagree) and a
 * whitespace-adjacent heading (both algorithms agree — the negative
 * control proving the corpus discriminates instead of failing wholesale).
 *
 * MEASURED CORRECTION: `_` is the one listed character with no
 * whitespace-adjacent convergent form — it sits inside the origin's keep
 * class (`\w`) and outside the web reader's (`[a-z0-9]`), so ANY placement
 * diverges. Its negative control is instead a markdown-emphasis form
 * (`_batch_`) that both algorithms strip the underscores from *before*
 * slugifying, so they agree on the emphasis-stripped text.
 *
 * Plus one unsluggable heading (`🚀` alone) exercising the `|| 'section'`
 * fallback both algorithms share (PLAT-009 landed the origin's copy of the
 * web reader's incumbent fallback), and one `###`/`####` pair proving the
 * web reader's h2-only `id` override never touches deeper heading levels.
 *
 * 22 (11 classes x 2) + 1 unsluggable + 1 h3 + 1 h4 = 25 headings, in the
 * exact order that determines `E2E_SLUG_DIVERGENCE_EXPECTED_IDS` below.
 */

export type SlugDivergenceHeading = {
  readonly level: 2 | 3 | 4;
  readonly text: string;
};

export const E2E_SLUG_DIVERGENCE_HEADINGS: readonly SlugDivergenceHeading[] = [
  // "." — inside-a-word (diverges) / whitespace-adjacent (converges)
  { level: 2, text: 'Section 1.2 delivers the results' },
  { level: 2, text: 'Measure first. Then tune the queue' },
  // "_" — no convergent whitespace-adjacent form (MEASURED CORRECTION);
  // its negative control is markdown emphasis, stripped by both algorithms.
  { level: 2, text: 'The batch_size ceiling' },
  { level: 2, text: 'The _batch_ window ceiling' },
  // "'" — inside-a-word / whitespace-adjacent
  { level: 2, text: "The node's own ceiling" },
  { level: 2, text: "The fast path ' ceiling" },
  // "/" — inside-a-word / whitespace-adjacent
  { level: 2, text: 'A read/write mix at the edge' },
  { level: 2, text: 'A read / write split at the edge' },
  // ":" — inside-a-word / whitespace-adjacent
  { level: 2, text: 'A ratio:2 fleet split' },
  { level: 2, text: 'A ratio : 3 fleet split' },
  // "+" — inside-a-word / whitespace-adjacent
  { level: 2, text: 'The p50+p95 latency pair' },
  { level: 2, text: 'The p90 + p99 latency pair' },
  // "#" — inside-a-word / whitespace-adjacent
  { level: 2, text: 'Slot#3 scheduling order' },
  { level: 2, text: 'Slot # 7 scheduling order' },
  // "%" — inside-a-word / whitespace-adjacent
  { level: 2, text: 'The 99%tile tail cost' },
  { level: 2, text: 'The 95 % tile tail cost' },
  // "&" — inside-a-word / whitespace-adjacent
  { level: 2, text: 'Cost&energy per token' },
  { level: 2, text: 'Cost & power per token' },
  // non-ASCII letter — inside-a-word / whitespace-adjacent
  { level: 2, text: 'Précision et coût' },
  { level: 2, text: 'Precision é alpha beta' },
  // emoji — inside-a-word / whitespace-adjacent
  { level: 2, text: 'A perf🚀boost per watt' },
  { level: 2, text: 'A speed 🚀 boost per watt' },
  // unsluggable — both algorithms fall back to "section" (PLAT-009)
  { level: 2, text: '🚀' },
  // heading-level coverage — only h2 gets an id on the web reader today
  { level: 3, text: 'Level three fleet notes' },
  { level: 4, text: 'Level four fleet notes' },
] as const;

/**
 * COMMITTED LITERAL array — the ids the running origin mints for the
 * headings above, in document order. Not derived by calling a slugifier at
 * test time: that would make the AC-1 assertion a tautology against the
 * implementation it is supposed to be pinning.
 */
export const E2E_SLUG_DIVERGENCE_EXPECTED_IDS: readonly string[] = [
  'section-12-delivers-the-results',
  'measure-first-then-tune-the-queue',
  'the-batch_size-ceiling',
  'the-batch-window-ceiling',
  'the-nodes-own-ceiling',
  'the-fast-path-ceiling',
  'a-readwrite-mix-at-the-edge',
  'a-read-write-split-at-the-edge',
  'a-ratio2-fleet-split',
  'a-ratio-3-fleet-split',
  'the-p50p95-latency-pair',
  'the-p90-p99-latency-pair',
  'slot3-scheduling-order',
  'slot-7-scheduling-order',
  'the-99tile-tail-cost',
  'the-95-tile-tail-cost',
  'costenergy-per-token',
  'cost-power-per-token',
  'prcision-et-cot',
  'precision-alpha-beta',
  'a-perfboost-per-watt',
  'a-speed-boost-per-watt',
  'section',
  'level-three-fleet-notes',
  'level-four-fleet-notes',
] as const;

/**
 * The 12 expected ids already present on today's un-ported web reader: the
 * 11 whitespace-adjacent negative controls plus the unsluggable fallback
 * `section` (AC-2). The remaining 13 (the 11 inside-a-word divergences plus
 * the h3/h4 pair, which the web reader never assigns an id to at all) are
 * absent.
 */
export const E2E_SLUG_DIVERGENCE_PRESENT_ON_WEB_READER_TODAY: readonly string[] = [
  'measure-first-then-tune-the-queue',
  'the-batch-window-ceiling',
  'the-fast-path-ceiling',
  'a-read-write-split-at-the-edge',
  'a-ratio-3-fleet-split',
  'the-p90-p99-latency-pair',
  'slot-7-scheduling-order',
  'the-95-tile-tail-cost',
  'cost-power-per-token',
  'precision-alpha-beta',
  'a-speed-boost-per-watt',
  'section',
] as const;

export type SlugDivergenceJumpLink = {
  readonly label: string;
  /** Written verbatim after `#` in the markdown source — may be a slug the
   * origin already mints, or human mixed case that only resolves because
   * the origin slugifies fragment hrefs (`inlineMarkdown`'s `#` branch). */
  readonly fragment: string;
};

/**
 * The `Jump to` paragraph's 8 in-body links — the human-visible form of risk
 * 48. Both shapes required by the corpus contract: fragments that are
 * ALREADY the origin's minted slug, and fragments written in human mixed
 * case that only resolve because the origin slugifies fragment hrefs. Every
 * fragment here resolves against `E2E_SLUG_DIVERGENCE_EXPECTED_IDS` once run
 * through the origin's `slugifyText` — and every one dead-ends on the web
 * reader today, which passes `href` through verbatim.
 */
export const E2E_SLUG_DIVERGENCE_JUMP_LINKS: readonly SlugDivergenceJumpLink[] = [
  // already-minted-slug shape, targeting inside-a-word (diverging) headings
  { label: 'section 1.2', fragment: 'section-12-delivers-the-results' },
  // label avoids a bare underscore: inlineMarkdown strips `_..._` emphasis
  // across the WHOLE paragraph before it parses links, so a second
  // underscore anywhere later in this same paragraph (e.g. in another
  // link's href) would pair with one in the label and corrupt the markup.
  { label: 'the batch-size ceiling', fragment: 'the-batch_size-ceiling' },
  { label: 'the read/write mix', fragment: 'a-readwrite-mix-at-the-edge' },
  // already-minted-slug shape, targeting the h3/h4 pair (no web-reader id at any case)
  { label: 'level three fleet notes', fragment: 'level-three-fleet-notes' },
  { label: 'level four fleet notes', fragment: 'level-four-fleet-notes' },
  // mixed-case shape — only resolves because the origin slugifies fragment hrefs
  { label: 'précision', fragment: 'Précision-et-coût' },
  { label: 'scheduling order', fragment: 'Slot-7-Scheduling-Order' },
  // the unsluggable section, addressed by its own source character
  { label: 'the unsluggable section', fragment: '🚀' },
] as const;

function headingsMarkdown(): string {
  return E2E_SLUG_DIVERGENCE_HEADINGS.map((h) => `${'#'.repeat(h.level)} ${h.text}`).join('\n\n');
}

function jumpLinksParagraph(): string {
  const links = E2E_SLUG_DIVERGENCE_JUMP_LINKS.map((l) => `[${l.label}](#${l.fragment})`).join(
    ', '
  );
  return `Jump to ${links}.`;
}

/**
 * The corpus body — a template literal built from the exported heading list
 * (and jump-link list) so the headings and `E2E_SLUG_DIVERGENCE_EXPECTED_IDS`
 * cannot drift apart in source order.
 */
export const E2E_SLUG_DIVERGENCE_CORPUS = `${jumpLinksParagraph()}

${headingsMarkdown()}
`;
