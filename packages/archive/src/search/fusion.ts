/**
 * TOOL-003's ranking half: how a query's words reach the index, how a query's
 * literal tokens reach the titles, and how those signals become one order.
 *
 * `hybrid.ts` passed the whole question to FTS5, where adjacent terms are ANDed,
 * so a natural-language question answered nothing from the word half unless one
 * passage literally held every word. The meaning half then ranked among 187
 * near-identical digest documents, where a date is not a discriminative
 * embedding signal. Measured on the live rehearsal archive, against the document
 * titled `What's New Analysis — 2026-11-04`:
 *
 * | query                                     | `search_fts` | target rank among the first 100 |
 * |-------------------------------------------|--------------|---------------------------------|
 * | `latest AI tooling digest for 2026-11-04`  | 0            | absent                          |
 * | `2026-11-04`                               | 4 documents  | 8th of 10                       |
 * | `What's New Analysis 2026-11-04`           | 1 document   | 2nd of 10                       |
 *
 * The date was never in the word half's reach — `passages_fts` indexes a
 * passage's text and situating header and no JOINed column — and when the word
 * half answered nothing the meaning half alone decided, which put the right
 * digest behind 100 documents that read almost exactly like it.
 *
 * This module owns the three decisions that measurement asks for, as pure
 * functions, so each is pinned by a test that fails if it is deleted:
 *
 * 1. **Whether the word half asks a second, relaxed question** (`wordPlan`). The
 *    ANDed query stays the first attempt, because a query whose words all appear
 *    in one passage is answered best by exactly that passage. A relaxed ORed
 *    attempt is worth making only when the ANDed query answered nothing AND the
 *    meaning half has no score to offer. The second half of that condition is
 *    measured: `1/(60+rank)` cannot say how good a match was, so at fusion weight
 *    one shared ordinary word carries the same weight as a document the vector
 *    index put first. On `TOOL-003-FILTERED-CORPUS`,
 *    `signalling across long distances with reflected sunlight` shares `across`
 *    with 64 filler passages and the fallback lifted them over the heliograph the
 *    index ranked first. When the fallback does speak, every rank it competes with
 *    is passage-id order (a passage whose vector could not be read still holds a
 *    rank), so it carries `FALLBACK_WORD_WEIGHT`.
 * 2. **How a title match orders the answer** (`compareRank`, `rankCandidates`). A
 *    document whose title carries a literal token of the query — a date, an id —
 *    is promoted to a tier ABOVE every document without one, and a document the
 *    caller NAMED (its whole title) sits above that. The tier is an ORDER rather
 *    than an added bonus, and that is deliberate: an additive weight can always be
 *    outbid by arithmetic it does not know about, and this one was — with the word
 *    fallback active a non-title document reached `3/61 + 1/61`, above a literal
 *    tier's `3/61`. Ordering by tier first cannot be outbid by anything the two
 *    channels score, and a fused `score` stays exactly what the channels measured,
 *    which is what the wire's `score` field has always meant.
 * 3. **When a title match is the `exact` tier** (`titleTier` in `title-leg.ts`). A
 *    query that IS a document's whole title names that document — but only when
 *    the name is specific enough to be a name. `Overview` is one term in eight
 *    characters and must not outrank a document both channels ranked first, so the
 *    top tier needs two terms or a title of at least
 *    `EXACT_TITLE_MIN_LENGTH`; below that the document falls to the literal tier
 *    (if the token is literal-shaped) or to no tier at all, and the two channels
 *    decide.
 *
 * Within one tier the two real channels decide, because a date cannot say which of
 * two digests from that day the reader meant, so an arbitrary intra-tier order
 * (title length, id order) must not overrule what the passage index and the vector
 * index measured.
 *
 * Nothing here reads a database, a provider or the Workers runtime: the fusion is
 * arithmetic over ids this package already has, and the text rules are pure, so
 * `tests/sprint-04/search-recall-fusion.test.ts` pins them without infrastructure —
 * and that lane runs in CI (`.github/workflows/archive-door.yml`, the
 * `search-recall` job), not only on a machine with a Cloudflare account.
 */

/** The device's fusion constant: one channel's contribution is `weight/(K+rank)`. */
export const RRF_K = 60;

/**
 * How a document joined the title channel.
 *
 * `exact` — the query is that document's id, or its whole (specific) title.
 * `literal` — the document's title contains a literal token of the query.
 * `none` — it did not join.
 */
export type TitleTier = 'none' | 'exact' | 'literal';

/**
 * The weight the RELAXED word channel earns when it is the only evidence left.
 *
 * The relaxed channel is reachable only when the ANDed query answered nothing AND
 * the meaning half scored nothing (`wordPlan`), and in that state the meaning
 * channel's own ranks are not evidence: `readMeaningCandidates` appends a passage
 * whose vector it could not read at score 0, and that passage still takes a rank in
 * the channel, in passage-id order. A word channel at weight one would tie with
 * that noise instead of ordering it — measured on the `TOOL-003-RELAXED-FLOOR`
 * fixture, where two documents holding different words of one question scored
 * identically because each collected one word rank and one id-order rank. Above
 * one, the words decide, and there is nothing scored to displace because the gate
 * already established that nothing was.
 */
export const FALLBACK_WORD_WEIGHT = 3;

/** The words an ORed fallback drops, because they summon every document. */
export const STOPWORDS: ReadonlySet<string> = new Set([
  'a',
  'about',
  'an',
  'and',
  'any',
  'are',
  'as',
  'at',
  'be',
  'been',
  'but',
  'by',
  'can',
  'did',
  'do',
  'does',
  'for',
  'from',
  'had',
  'has',
  'have',
  'how',
  'i',
  'if',
  'in',
  'into',
  'is',
  'it',
  'its',
  'me',
  'my',
  'no',
  'not',
  'of',
  'on',
  'or',
  'our',
  'over',
  'so',
  'than',
  'that',
  'the',
  'their',
  'them',
  'then',
  'there',
  'these',
  'they',
  'this',
  'to',
  'under',
  'up',
  'us',
  'was',
  'we',
  'were',
  'what',
  'when',
  'where',
  'which',
  'who',
  'why',
  'will',
  'with',
  'you',
  'your',
]);

/**
 * Date-shaped tokens, as a reader types them. The pattern is anchored, so a date
 * inside a longer word is not mistaken for one.
 */
const DATE_SHAPED = [/^\d{4}-\d{2}-\d{2}$/, /^\d{4}\/\d{1,2}\/\d{1,2}$/, /^\d{2}\/\d{2}\/\d{4}$/];

/** A 36-character UUID: the identity form every document id in the archive takes. */
const UUID_SHAPED = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** A commit-ish token: seven or more hex characters, at least one of them a digit. */
const HEX_ID_SHAPED = /^[0-9a-f]{7,40}$/i;

/**
 * The query's tokens, lowercased and stripped of the punctuation a sentence
 * leaves at their edges, with inner punctuation kept.
 *
 * Inner punctuation is kept on purpose: `2026-11-04` and `bradheitmann/reveng`
 * are one token each as a reader types them, and both survive quoting into FTS5
 * (which tokenizes the inner separators itself) and into a title substring test
 * (which compares the typed spelling).
 */
export function queryTerms(text: string): string[] {
  return text
    .split(/\s+/)
    .map((token) => token.replace(/^[^\p{L}\p{N}]+/u, '').replace(/[^\p{L}\p{N}]+$/u, ''))
    .map((token) => token.toLowerCase().replaceAll('"', ''))
    .filter((token) => token.length > 0);
}

/**
 * The tokens a relaxed word query ORs: the query's words without the function
 * words, and without one-character tokens, which match too much to add anything.
 *
 * When every token is a stopword or one character, the whole token list is kept:
 * a query of nothing but function words still has the words the caller typed, and
 * dropping them all would answer nothing at all.
 */
export function significantTerms(text: string): string[] {
  const terms = queryTerms(text);
  const kept = terms.filter((term) => term.length > 1 && !STOPWORDS.has(term));
  return kept.length > 0 ? kept : terms;
}

/**
 * True when `token` is a literal a reader types to name ONE thing: a calendar
 * date, a document id, or a commit-ish hex id.
 *
 * These are the tokens worth promoting a title for, and the test is about the
 * token's SHAPE rather than about a word list, because a token's shape is what
 * makes it discriminative: `2026-11-04` names one day, `d40f6342` names one
 * commit, while `analysis` names a genre. A capitalised word is deliberately NOT
 * in this set — `AI`, `New` and `Analysis` are capitalised in the very titles this
 * fix has to rank, and promoting on those would hand the tier to a genre instead
 * of to the day the reader asked for.
 */
export function isLiteralToken(token: string): boolean {
  if (UUID_SHAPED.test(token)) return true;
  if (DATE_SHAPED.some((pattern) => pattern.test(token))) return true;
  return HEX_ID_SHAPED.test(token) && /\d/.test(token);
}

/** The query's literal tokens, in the order typed, without repeats. */
export function literalTokens(text: string): string[] {
  const seen = new Set<string>();
  const literals: string[] = [];
  for (const term of queryTerms(text)) {
    if (!isLiteralToken(term)) continue;
    if (seen.has(term)) continue;
    seen.add(term);
    literals.push(term);
  }
  return literals;
}

/** What the word half should do for one query. */
export type WordPlan = {
  /** True when the relaxed ORed question should be asked. */
  readonly relaxed: boolean;
  /**
   * The word channel's weight. 1 when the plan keeps the ANDed query (whether or
   * not it answered), `FALLBACK_WORD_WEIGHT` when the relaxed question is asked.
   */
  readonly weight: number;
};

/**
 * The word half's decision, in one place, so deleting any part of it fails a test.
 *
 * - The ANDed query answered and the meaning half scored: keep the ANDed answer at
 *   fusion weight. This is the shape every existing answer has, and it must not
 *   move.
 * - The ANDed query answered and the meaning half scored NOTHING: keep it at fusion
 *   weight too. The words are the only evidence there, and they always were.
 * - The ANDed query answered nothing and the meaning half scored: do NOT relax.
 *   Measured, twice: a word channel at fusion weight lets one shared ordinary word
 *   tie or beat a document the vector index read (`across` in 64 filler passages
 *   against the heliograph on `TOOL-003-FILTERED-CORPUS`), and a natural-language
 *   question is then answered by a mundane word rather than by its meaning. The
 *   question is not unanswered in this state — the meaning half answered it.
 * - The ANDed query answered nothing and nothing was scored: relax, and let the
 *   words carry `FALLBACK_WORD_WEIGHT`, because the ranks they are up against are
 *   passage-id order rather than evidence.
 */
export function wordPlan(input: {
  readonly andedAnswered: boolean;
  readonly meaningScored: boolean;
}): WordPlan {
  if (input.meaningScored) return { relaxed: false, weight: 1 };
  return input.andedAnswered
    ? { relaxed: false, weight: 1 }
    : { relaxed: true, weight: FALLBACK_WORD_WEIGHT };
}

/** A candidate's place in the answer: the title tier first, then the fused score. */
export function tierRank(tier: TitleTier): number {
  if (tier === 'exact') return 2;
  if (tier === 'literal') return 1;
  return 0;
}

/** One candidate as the ranking reads it. */
export type RankableCandidate = {
  /** The document (or source) id, and the last tie-break. */
  readonly key: string;
  readonly tier: TitleTier;
  /** The fused score, exactly what the two channels measured. */
  readonly score: number;
};

/**
 * Which candidate ranks first, without the key tie-break.
 *
 * Negative when `left` ranks before `right`. The title tier decides before any
 * score does — that is the whole promotion rule, and ordering is what makes it
 * un-outbiddable: a candidate with `tier: 'literal'` and a fused score of 0 ranks
 * above one with `tier: 'none'` that took rank 0 on both channels (`2/(K+1)`),
 * however large the latter's number is.
 */
export function compareRank(
  left: { readonly tier: TitleTier; readonly score: number },
  right: { readonly tier: TitleTier; readonly score: number }
): number {
  const byTier = tierRank(right.tier) - tierRank(left.tier);
  if (byTier !== 0) return byTier;
  if (right.score !== left.score) return right.score - left.score;
  return 0;
}

/**
 * The answer's order: tier, then fused score, then the id — a total order, so two
 * identical calls never answer differently.
 */
export function compareCandidates(left: RankableCandidate, right: RankableCandidate): number {
  const rank = compareRank(left, right);
  if (rank !== 0) return rank;
  return left.key < right.key ? -1 : left.key > right.key ? 1 : 0;
}

/** Sorts candidates into the answer's order, without mutating the input. */
export function rankCandidates<T extends RankableCandidate>(candidates: readonly T[]): T[] {
  return [...candidates].sort(compareCandidates);
}

/** One candidate's fused score: `weight/(K+rank)` per channel, a missing channel scoring 0. */
export function fusePassages(channels: {
  readonly vectorIds: readonly string[];
  readonly lexicalIds: readonly string[];
  /** The word channel's weight, from `wordPlan`. */
  readonly lexicalWeight?: number;
}): Map<string, number> {
  const fused = new Map<string, number>();
  const add = (id: string, rank: number, weight: number): void => {
    fused.set(id, (fused.get(id) ?? 0) + weight / (RRF_K + rank + 1));
  };
  const wordWeight = channels.lexicalWeight ?? 1;
  channels.vectorIds.forEach((id, rank) => add(id, rank, 1));
  channels.lexicalIds.forEach((id, rank) => add(id, rank, wordWeight));
  return fused;
}
