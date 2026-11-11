/**
 * TOOL-003's ranking rules, pinned without infrastructure.
 *
 * Everything here is pure: tokenisation, the literal test, the relaxed FTS query,
 * and the arithmetic that lets a title hit dominate two channels. The rules they
 * serve are `src/search/fusion.ts`'s, and the measurements behind them are in this
 * file's sibling `door-search-recall.e2e.test.ts`, which proves the same rules
 * against a real booted door, real D1 and the real Vectorize index.
 *
 * The split is deliberate: the arithmetic is where a silent regression would be
 * invisible (a weight that no longer dominates still answers rows, in the wrong
 * order), so it is stated here as inequalities rather than as numbers that a later
 * edit could quietly match.
 */
import { describe, expect, it } from 'vitest';
import { toFtsQuery, toRelaxedFtsQuery } from '../../src/door/tools/search';
import {
  EXACT_TITLE_WEIGHT,
  FALLBACK_WORD_WEIGHT,
  fusePassages,
  isLiteralToken,
  LITERAL_TITLE_WEIGHT,
  literalTokens,
  queryTerms,
  RRF_K,
  significantTerms,
  titleWeight,
} from '../../src/search/fusion';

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

describe('the title tier’s arithmetic', () => {
  it('scores no title hit at exactly zero, so an unremarkable query is unchanged', () => {
    expect(titleWeight('none')).toBe(0);
  });

  it('scores a literal title hit above both channels at their best', () => {
    expect(LITERAL_TITLE_WEIGHT).toBeGreaterThan(2);
    expect(titleWeight('literal')).toBeGreaterThan(MAX_TWO_CHANNELS);
  });

  it('scores an identity hit above a literal hit that also won both channels', () => {
    expect(EXACT_TITLE_WEIGHT).toBeGreaterThan(LITERAL_TITLE_WEIGHT + 2);
    expect(titleWeight('exact')).toBeGreaterThan(titleWeight('literal') + MAX_TWO_CHANNELS);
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
    expect(FALLBACK_WORD_WEIGHT).toBeGreaterThan(1);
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
