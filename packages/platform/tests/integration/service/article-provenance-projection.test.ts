/**
 * PLAT-006 — Project documents.published_at through the origin ArticleDoc JSON,
 * with articleHtml() byte-frozen.
 *
 * AC-1..AC-3: the row-to-ArticleDoc mapping emits publishedAt as an ISO-8601
 *             string when the column holds a timestamp, omits it (key absent
 *             after JSON serialization) when the column is NULL, and adds
 *             exactly one key while dropping none. UNIT_TEST_JUSTIFIED: the
 *             mapping is a pure literal-in/literal-out function.
 * AC-4:       articleHtml ignores publishedAt — identical docs differing only
 *             in publishedAt render byte-identical strings. UNIT_TEST_JUSTIFIED:
 *             articleHtml is a pure ArticleDoc-to-string template.
 * AC-5:       articleHtml reproduces the committed mk6 cutover pre-freeze
 *             baseline (byteLength 4026, sha256) for the frozen comparator doc.
 *
 * The live-origin claims (TC-1..TC-7 / gates G-1..G-7) run against the real
 * Hono service on 127.0.0.1:4111 + real Postgres via the verify commands in
 * the task contract — not in this file.
 */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  type ArticleDoc,
  articleDocFromRow,
  articleHtml,
  type PublicArticleRow,
} from '../../../src/http/article';

const LONG_FORM_ROW: PublicArticleRow = {
  title: 'Edge Inference Cost Curves',
  content: 'Long-form seeded body for the published-at projection.',
  category: 'research',
  date: '2026-03-12',
  created_at: new Date('2026-03-01T00:00:00Z'),
  research_type: 'experiment',
  published_at: new Date('2026-03-12T00:00:00Z'),
};

/** Frozen comparator doc: document 1's stable seed content as of the mk6
 * cutover capture (formatted date "August 2, 2026"). Reproduces the committed
 * sha256 in article-baseline-pre-freeze.json — asserted below. */
const FROZEN_COMPARATOR_DOC: ArticleDoc = {
  title: 'E2E Document 1 (research)',
  content: 'Seeded e2e document #1 in category research for Maestro Zero reads.',
  category: 'research',
  date: undefined,
  createdAt: Date.UTC(2026, 7, 2),
  researchType: undefined,
};

function sha256(text: string): string {
  return createHash('sha256').update(Buffer.from(text, 'utf8')).digest('hex');
}

function loadPreFreezeBaseline(): { sha256: string; byteLength: number } {
  const fixturePath = resolve(
    import.meta.dirname,
    '../../../tests/fixtures/sprint29/article-baseline-pre-freeze.json'
  );
  return JSON.parse(readFileSync(fixturePath, 'utf8')) as { sha256: string; byteLength: number };
}

describe('PLAT-006 AC-1: row mapping emits publishedAt as ISO-8601 string', () => {
  it('maps a Date published_at to the ISO-8601 string 2026-03-12T00:00:00.000Z', () => {
    const doc = articleDocFromRow(LONG_FORM_ROW);
    expect(doc.publishedAt).toBe('2026-03-12T00:00:00.000Z');
  });
});

describe('PLAT-006 AC-2: row mapping omits publishedAt when the column is null', () => {
  it('serializes without a publishedAt key (never null)', () => {
    const row: PublicArticleRow = { ...LONG_FORM_ROW, published_at: null };
    const doc = articleDocFromRow(row);
    expect(doc.publishedAt).toBeUndefined();
    const serialized = JSON.stringify(doc);
    expect(serialized).not.toContain('publishedAt');
    expect(serialized).not.toContain('"publishedAt":null');
  });
});

describe('PLAT-006 AC-3: row mapping adds exactly one key and drops none', () => {
  it('produces exactly the seven expected keys', () => {
    const doc = articleDocFromRow(LONG_FORM_ROW);
    expect(Object.keys(doc).sort()).toEqual([
      'category',
      'content',
      'createdAt',
      'date',
      'publishedAt',
      'researchType',
      'title',
    ]);
  });
});

describe('PLAT-006 AC-4: articleHtml ignores publishedAt (byte-frozen)', () => {
  it('renders docs differing only in publishedAt byte-identically', () => {
    const withPublishedAt: ArticleDoc = {
      ...FROZEN_COMPARATOR_DOC,
      publishedAt: '2026-03-12T00:00:00.000Z',
    };
    const without: ArticleDoc = { ...FROZEN_COMPARATOR_DOC };
    expect(articleHtml(withPublishedAt)).toBe(articleHtml(without));
  });
});

describe('PLAT-006 AC-5: articleHtml reproduces the committed cutover baseline', () => {
  it('renders the frozen comparator at exactly 4026 bytes and the committed sha256', () => {
    const baseline = loadPreFreezeBaseline();
    expect(baseline.byteLength).toBe(4026);
    const html = articleHtml(FROZEN_COMPARATOR_DOC);
    expect(html.length).toBe(4026);
    expect(sha256(html)).toBe(baseline.sha256);
  });
});
