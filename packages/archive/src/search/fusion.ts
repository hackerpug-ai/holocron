/**
 * TOOL-003's ranking half: how a query's words reach the index, how a query's
 * literal tokens reach the titles, and how those ranks become one order.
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
 * | `2026-11-04`                               | 4            | 8th of 10                       |
 * | `What's New Analysis 2026-11-04`           | 1            | 2nd of 10                       |
 *
 * The date was never in the word half's reach — `passages_fts` indexes a
 * passage's text and situating header, never its document's title, and the title
 * is where a digest carries the date a reader types — and when the word half
 * answered nothing the meaning half alone decided, which put the right digest
 * behind 100 documents that read almost exactly like it.
 *
 * This module adds the three rules that measurement asks for, and nothing else:
 *
 * 1. **A relaxed word query.** The ANDed query stays the first attempt, because
 *    a query whose words all appear in one passage is answered best by exactly
 *    that passage. When it answers NOTHING **and the meaning half has no score to
 *    offer either**, the word half asks again with the significant terms ORed
 *    (`toRelaxedFtsQuery` in `search.ts`), so a natural-language question is
 *    answered by the passages that hold the most of it instead of by none. FTS5's
 *    own `rank` is bm25, whose inverse document frequency is what makes the RARE
 *    terms decide that order — the "drop to the rarest terms" reading of the same
 *    rule, computed by the index rather than guessed here.
 *
 *    The gate on the meaning half is measured, not cautious. `1/(60+rank)` cannot
 *    say how good a match was, so one shared ordinary word carries the same weight
 *    as a document the vector index put first: on `TOOL-003-FILTERED-CORPUS`,
 *    `signalling across long distances with reflected sunlight` shares `across`
 *    with 64 filler passages, and an ORed fallback at fusion weight lifted them
 *    over the heliograph the index ranked first. Words are therefore the recall
 *    floor for an archive the meaning half cannot see (no vector read, a fresh
 *    archive, a read that came back empty), and never a second ranker over
 *    documents it did read — and when they ARE that floor they carry
 *    `FALLBACK_WORD_WEIGHT`, because the ranks they compete with there are
 *    passage-id order.
 * 2. **A title channel.** A document whose TITLE carries a literal token of the
 *    query — a calendar date, an id — is read from `documents.title` and joins
 *    the fusion with a weight that dominates both other channels. Document titles
 *    are not in any FTS5 index and a migration is not needed to search them: the
 *    archive holds one row per document, and the literal is matched as a
 *    substring of the lowercased title, which is exactly how a typed date
 *    (`2026-11-04`, hyphens included) differs from the tokenized `2026 11 04`
 *    that FTS5 would compare.
 * 3. **Identity first.** A query that IS a document id, or IS a document title,
 *    names one document; that document is read by identity and carries a weight
 *    above every title-literal hit, so it still answers first.
 *
 * The arithmetic that makes the title channel dominate, and worth stating
 * because it is the whole fix for the measured ranking defect:
 *
 * - both existing channels together score at most `2/(RRF_K+1)` (rank 0 on each)
 *   whenever the word channel runs at fusion weight — which is every state but the
 *   fallback's, and the fallback is reachable only when the meaning channel scored
 *   nothing at all;
 * - a literal title hit scores `LITERAL_TITLE_WEIGHT/(RRF_K+1)`, above that sum;
 * - an identity hit scores `EXACT_TITLE_WEIGHT/(RRF_K+1)`, above a literal hit
 *   that also took rank 0 on both other channels.
 *
 * So no document without the typed date in its title can outrank one that has it,
 * however close the meaning half thinks the other documents are — and among the
 * documents that do carry it, the two real channels still decide, because the
 * title tier is FLAT: a date cannot say which of two digests from that date the
 * reader meant, so an arbitrary intra-tier order (title length, id order) must not
 * be allowed to overrule what the passage and the vector index measured.
 *
 * Nothing here reads a database, a provider or the Workers runtime: the fusion is
 * arithmetic over ids this package already has, and the text rules are pure, so
 * `tests/sprint-04/search-recall-fusion.test.ts` pins them without infrastructure.
 */
import type { TitleTier } from './title-leg';

/** The device's fusion constant: one channel's contribution is `1/(K+rank)`. */
export const RRF_K = 60;

/**
 * The weight a document whose title carries a literal token of the query earns.
 *
 * It is a WEIGHT on a channel, not a new scheme: `1/(K+rank)` is still the only
 * shape a rank takes, and this is what that channel's rank-0 hit is worth. Three
 * is the smallest integer that dominates both other channels at once
 * (`3/(K+1) > 2/(K+1)`), with a whole unit of headroom so a later change to the
 * two channels' own weights cannot silently demote a title hit.
 */
export const LITERAL_TITLE_WEIGHT = 3;

/**
 * The weight a document the caller named by identity (its id, or its whole
 * title) earns. Above a literal hit that also took rank 0 on both other
 * channels: `6/(K+1) > (3+1+1)/(K+1)`.
 */
export const EXACT_TITLE_WEIGHT = 6;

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
 * These are the tokens worth dominating the fusion for, and the test is about the
 * token's SHAPE rather than about a word list, because a token's shape is what
 * makes it discriminative: `2026-11-04` names one day, `d40f6342` names one
 * commit, while `analysis` names a genre. A capitalised word is deliberately NOT
 * in this set — `AI`, `New` and `Analysis` are capitalised in the very titles this
 * fix has to rank, and dominating on those would hand the tier to a genre instead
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

/**
 * The score one title tier adds to a passage's fused score.
 *
 * `none` is exactly zero, so a query whose titles match nothing is scored by the
 * two channels alone — the arithmetic this module replaced is unchanged for it.
 */
export function titleWeight(tier: TitleTier): number {
  if (tier === 'exact') return EXACT_TITLE_WEIGHT / (RRF_K + 1);
  if (tier === 'literal') return LITERAL_TITLE_WEIGHT / (RRF_K + 1);
  return 0;
}

/**
 * The weight the RELAXED word channel earns when it is the only evidence left.
 *
 * The relaxed channel is reachable only when the ANDed query answered nothing AND
 * the meaning half scored nothing (`hybrid.ts` decides that gate), and in that
 * state the meaning channel's own ranks are not evidence: `readMeaningCandidates`
 * appends a passage whose vector it could not read at score 0, and that passage
 * still takes a rank in the channel, in passage-id order. A word channel at weight
 * one would tie with that noise instead of ordering it — measured on the
 * `TOOL-003-RELAXED-FLOOR` fixture, where two documents holding different words of
 * one question scored identically because each collected one word rank and one
 * id-order rank. Above one, the words decide, and there is nothing scored to
 * displace because the gate already established that nothing was.
 */
export const FALLBACK_WORD_WEIGHT = 3;

/** One candidate's fused score: `weight/(K+rank)` per channel, a missing channel scoring 0. */
export function fusePassages(channels: {
  readonly vectorIds: readonly string[];
  readonly lexicalIds: readonly string[];
  /** The word channel's weight. 1 for the ANDed query, `FALLBACK_WORD_WEIGHT` for the relaxed one. */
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
