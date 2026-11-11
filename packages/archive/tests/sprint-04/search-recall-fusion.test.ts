/**
 * TOOL-003's ranking rules, pinned without infrastructure.
 *
 * Everything here is pure: tokenisation, the literal test, the relaxed FTS query,
 * the word plan that decides whether the relaxed question is asked at all, the
 * title tier's precedence, and the fusion arithmetic. The rules they serve are
 * `src/search/fusion.ts` and `src/search/title-leg.ts`; the measurements behind
 * them are in this file's sibling `door-search-recall.e2e.test.ts`, which proves the
 * same rules against a real booted door, real D1 and the real Vectorize index.
 *
 * The split is deliberate, and this file is the half that runs in CI (the
 * `search-recall` job in `.github/workflows/archive-door.yml`). Each rule is stated
 * as an inequality or an ordering rather than as a number a later edit could
 * quietly match, so deleting a rule fails here instead of only in the cloud-bound
 * lane.
 */
import { describe, expect, it } from 'vitest';
import { toFtsQuery, toRelaxedFtsQuery } from '../../src/door/tools/search';
import {
  compareCandidates,
  FALLBACK_WORD_WEIGHT,
  fusePassages,
  isLiteralToken,
  literalTokens,
  queryTerms,
  RRF_K,
  rankCandidates,
  significantTerms,
  type TitleTier,
  tierRank,
  wordPlan,
} from '../../src/search/fusion';
import {
  EXACT_TITLE_MIN_LENGTH,
  EXACT_TITLE_MIN_TERMS,
  titleTier,
} from '../../src/search/title-leg';

/** The most two channels can contribute for one passage: rank 0 on each. */
const MAX_TWO_CHANNELS = 2 / (RRF_K + 1);

describe('the query text rules', () => {
  it('keeps a typed date as one token and lowercases the rest', () => {
    expect(queryTerms("latest AI tooling digest for 2026-11-04's release")).toEqual([
      'latest',
      'ai',
      'tooling',
      'digest',
      'for',
      "2026-11-04's",
      'release',
    ]);
    expect(queryTerms('What’s New Analysis — 2026-11-04')).toEqual([
      'what’s',
      'new',
      'analysis',
      '2026-11-04',
    ]);
  });

  it('strips the punctuation a sentence leaves at a token’s edges, and no more', () => {
    expect(queryTerms('(bradheitmann/reveng @ d40f6342)')).toEqual([
      'bradheitmann/reveng',
      'd40f6342',
    ]);
    expect(queryTerms('"quoted" term')).toEqual(['quoted', 'term']);
  });

  it('drops function words and one-letter tokens from the relaxed terms', () => {
    expect(significantTerms('latest AI tooling digest for 2026-11-04')).toEqual([
      'latest',
      'ai',
      'tooling',
      'digest',
      '2026-11-04',
    ]);
  });

  it('keeps a query that is nothing but function words, rather than answering nothing', () => {
    expect(significantTerms('what is it for')).toEqual(['what', 'is', 'it', 'for']);
  });
});

describe('the literal test', () => {
  it('accepts the shapes that name one thing', () => {
    for (const literal of ['2026-11-04', 'd40f6342', '1bc41ccb', 'a1b2c3d']) {
      expect(isLiteralToken(literal), literal).toBe(true);
    }
    expect(isLiteralToken('123e4567-e89b-12d3-a456-426614174000')).toBe(true);
  });

  it('refuses the shapes that name a genre, however they are capitalised', () => {
    for (const word of ['ai', 'analysis', 'new', 'digest', 'github', 'actions', 'tooling']) {
      expect(isLiteralToken(word), word).toBe(false);
    }
    // A hex-looking word with no digit is a word, not an id.
    expect(isLiteralToken('deadbeef')).toBe(false);
    // A date inside a longer token is not the date.
    expect(isLiteralToken('2026-11-04-release')).toBe(false);
  });

  it('lists only the literals the caller typed', () => {
    expect(literalTokens('latest AI tooling digest for 2026-11-04')).toEqual(['2026-11-04']);
    expect(literalTokens('deep dive of reveng @ d40f6342')).toEqual(['d40f6342']);
    expect(literalTokens('cheaper alternatives to GitHub Actions')).toEqual([]);
  });
});

describe('the two word queries', () => {
  it('keeps the ANDed query exactly as the index always answered it', () => {
    expect(toFtsQuery('latest AI tooling digest for 2026-11-04')).toBe(
      '"latest" "AI" "tooling" "digest" "for" "2026-11-04"'
    );
  });

  it('ORs the significant terms for the relaxed retry', () => {
    expect(toRelaxedFtsQuery('latest AI tooling digest for 2026-11-04')).toBe(
      '"latest" OR "ai" OR "tooling" OR "digest" OR "2026-11-04"'
    );
  });

  it('never emits a quote into the expression, so FTS5 cannot see a syntax error', () => {
    const relaxed = toRelaxedFtsQuery('Cape "Sorrel"');
    expect(relaxed).toBe('"cape" OR "sorrel"');
    expect(toRelaxedFtsQuery('"')).toBe('');
  });
});

describe('the word plan', () => {
  it('never relaxes while the meaning half has a score to offer', () => {
    // The measured gate. `TOOL-003-FILTERED-CORPUS`: the question
    // `signalling across long distances with reflected sunlight` shares the ordinary
    // word `across` with 64 filler passages, and a relaxed word channel at fusion
    // weight lifted them over the heliograph the vector index ranked first. The
    // question is not unanswered in this state — the meaning half answered it.
    expect(wordPlan({ andedAnswered: false, meaningScored: true })).toEqual({
      relaxed: false,
      weight: 1,
    });
  });

  it('relaxes, at the fallback weight, only when nothing was scored', () => {
    expect(wordPlan({ andedAnswered: false, meaningScored: false })).toEqual({
      relaxed: true,
      weight: FALLBACK_WORD_WEIGHT,
    });
    expect(FALLBACK_WORD_WEIGHT).toBeGreaterThan(1);
  });

  it('keeps an ANDed answer at fusion weight whether or not anything was scored', () => {
    expect(wordPlan({ andedAnswered: true, meaningScored: true })).toEqual({
      relaxed: false,
      weight: 1,
    });
    expect(wordPlan({ andedAnswered: true, meaningScored: false })).toEqual({
      relaxed: false,
      weight: 1,
    });
  });

  it('shows why that gate exists: at weight one a relaxed hit ties a vector rank-0 hit', () => {
    const fused = fusePassages({
      vectorIds: ['meaning-first'],
      lexicalIds: ['word-only'],
      lexicalWeight: 1,
    });
    expect(fused.get('word-only')).toBe(fused.get('meaning-first') as number);
    // So the relaxed list is not admitted at all in that state, and the document
    // the vector index read keeps its place.
    expect(wordPlan({ andedAnswered: false, meaningScored: true }).relaxed).toBe(false);
  });
});

describe('the title tier’s precedence', () => {
  it('ranks a named document above one whose title only carries a literal', () => {
    expect(tierRank('exact')).toBeGreaterThan(tierRank('literal'));
    expect(tierRank('literal')).toBeGreaterThan(tierRank('none'));
    expect(tierRank('none')).toBe(0);
  });

  it('orders by tier before any score, so no arithmetic can outbid it', () => {
    const ranked = rankCandidates([
      // A document both channels put first, with no title match.
      { key: 'both-channels', tier: 'none' as TitleTier, score: MAX_TWO_CHANNELS },
      // A document whose title carries the date and that neither channel scored.
      { key: 'title-literal', tier: 'literal' as TitleTier, score: 0 },
      { key: 'named', tier: 'exact' as TitleTier, score: 0 },
    ]);
    expect(ranked.map((candidate) => candidate.key)).toEqual([
      'named',
      'title-literal',
      'both-channels',
    ]);
  });

  it('leaves the fused score untouched: a tier `none` candidate carries what the channels measured', () => {
    const [only] = rankCandidates([
      { key: 'plain', tier: 'none' as TitleTier, score: 1 / (RRF_K + 1) },
    ]);
    expect(only?.score).toBe(1 / (RRF_K + 1));
  });

  it('keeps the fused score as the tie-break inside a tier, then the id', () => {
    const ranked = rankCandidates([
      { key: 'b', tier: 'literal' as TitleTier, score: 1 / (RRF_K + 2) },
      { key: 'a', tier: 'literal' as TitleTier, score: 1 / (RRF_K + 2) },
      { key: 'c', tier: 'literal' as TitleTier, score: 1 / (RRF_K + 1) },
    ]);
    expect(ranked.map((candidate) => candidate.key)).toEqual(['c', 'a', 'b']);
  });

  it('is a total order, so two identical calls cannot answer differently', () => {
    const left = { key: 'x', tier: 'none' as TitleTier, score: 0.01 };
    const right = { key: 'x', tier: 'none' as TitleTier, score: 0.01 };
    expect(compareCandidates(left, right)).toBe(0);
  });
});

describe('when a whole-title match is a name', () => {
  it('grants the top tier to a specific name', () => {
    expect(titleTier({ match: 'title', query: 'Field Notes — 2026-11-04', titleLength: 24 })).toBe(
      'exact'
    );
    // Two terms are enough however short the title is.
    expect(titleTier({ match: 'title', query: 'Ship notes', titleLength: 10 })).toBe('exact');
  });

  it('refuses the top tier to a one-word generic title, so the two channels decide', () => {
    // `Overview`, `Notes`, `Draft` are whole titles too. A one-word query must not be
    // handed `exact` above a document both channels ranked first.
    expect('Overview'.length).toBeLessThan(EXACT_TITLE_MIN_LENGTH);
    expect(titleTier({ match: 'title', query: 'Overview', titleLength: 'Overview'.length })).toBe(
      'none'
    );
    expect(titleTier({ match: 'title', query: 'Draft', titleLength: 'Draft'.length })).toBe('none');
    expect(EXACT_TITLE_MIN_TERMS).toBe(2);
  });

  it('falls back to the literal tier when the one-word title is itself a literal', () => {
    expect(titleTier({ match: 'title', query: 'd40f6342', titleLength: 8 })).toBe('literal');
    expect(titleTier({ match: 'title', query: '2026-11-04', titleLength: 10 })).toBe('literal');
  });

  it('keeps an id an identity however short it is, and a literal match literal', () => {
    expect(titleTier({ match: 'id', query: 'ab', titleLength: 4 })).toBe('exact');
    expect(titleTier({ match: 'literal', query: 'digest for 2026-11-04', titleLength: 40 })).toBe(
      'literal'
    );
  });
});

describe('the fusion', () => {
  it('sums a passage that answers both channels and ranks the single-channel ones below', () => {
    const fused = fusePassages({
      vectorIds: ['both', 'vectorOnly'],
      lexicalIds: ['both', 'lexicalOnly'],
    });
    expect(fused.get('both')).toBeCloseTo(1 / (RRF_K + 1) + 1 / (RRF_K + 1), 12);
    expect(fused.get('vectorOnly')).toBeCloseTo(1 / (RRF_K + 2), 12);
    expect(fused.get('lexicalOnly')).toBeCloseTo(1 / (RRF_K + 2), 12);
    expect(fused.has('absent')).toBe(false);
  });

  it('scores one channel alone exactly as the device did', () => {
    const fused = fusePassages({ vectorIds: [], lexicalIds: ['only'] });
    expect(fused.get('only')).toBe(1 / (RRF_K + 1));
  });

  it('scores an empty pair of channels as no candidates at all', () => {
    expect(fusePassages({ vectorIds: [], lexicalIds: [] }).size).toBe(0);
  });

  it('lets the relaxed words outrank the id-order ranks they compete with', () => {
    // The state the fallback is reachable in: a passage the meaning leg could not
    // score still holds a vector-channel rank, in passage-id order. The word order
    // must survive that, so the fallback weight is above one.
    const fused = fusePassages({
      // The first id is the one passage-id order prefers; the second holds more of
      // the question, so the word channel ranks it first.
      vectorIds: ['id-order-first', 'word-rank-first'],
      lexicalIds: ['word-rank-first', 'id-order-first'],
      lexicalWeight: FALLBACK_WORD_WEIGHT,
    });
    expect(fused.get('word-rank-first')).toBeGreaterThan(fused.get('id-order-first') as number);
  });
});
