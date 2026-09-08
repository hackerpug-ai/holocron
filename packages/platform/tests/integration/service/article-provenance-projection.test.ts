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
  it('produces exactly the eight expected keys', () => {
    const doc = articleDocFromRow(LONG_FORM_ROW);
    expect(Object.keys(doc).sort()).toEqual([
      'category',
      'content',
      'createdAt',
      'date',
      'publishedAt',
      'researchType',
      'title',
      'updatedAt',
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

/**
 * PLAT-009 — origin `slugifyText` gains a total-function `|| 'section'`
 * fallback (round-1 gate_ruling, reaffirmed by the operator round 3):
 * PLAT-006's constraint line `articleHtml() AND notFoundHtml() MUST NOT BE
 * EDITED AT ALL` is SHORTHAND for the invariant it protects — PLAT-006's own
 * AC-5 (output length exactly 4026, sha256 equal to the committed baseline).
 * The discipline is "edit only if AC-5 still passes," not "never open the
 * file." This task discharges that reading: it opens article.ts to append
 * one fallback expression to `slugifyText`'s return, and closes only because
 * the PLAT-006 AC-4 and AC-5 assertions above are left completely unedited
 * and still pass, above — proving the byte-freeze survives the edit.
 * `slugifyText`'s markdown-strip prefix and its lowercase / `[^\w\s-]` /
 * `\s+` / collapse / trim pipeline are unchanged; only the previously-empty
 * result now falls back to `section`, matching the web reader's incumbent
 * `|| "section"` tail (packages/web/components/organisms/DocumentBody.tsx:35).
 */
describe('PLAT-009: origin slugifyText gains a total-function fallback', () => {
  it('PLAT-009 AC-1: an unsluggable heading renders id=section and its jump link renders href=#section', () => {
    const doc: ArticleDoc = {
      title: 'Unsluggable heading fixture',
      content: '## 🚀\n\nA paragraph with a [go there](#🚀) jump link.',
      category: 'research',
      createdAt: Date.UTC(2026, 7, 2),
    };
    const html = articleHtml(doc);
    expect((html.match(/<h2 id="section">/g) ?? []).length).toBe(1);
    expect((html.match(/href="#section"/g) ?? []).length).toBe(1);
    expect((html.match(/id=""/g) ?? []).length).toBe(0);
    expect((html.match(/href="#"/g) ?? []).length).toBe(0);
  });

  it('does not swallow a real slug beside an unsluggable heading', () => {
    const doc: ArticleDoc = {
      title: 'Mixed heading fixture',
      content: '## Real Heading\n\n## 🚀',
      category: 'research',
      createdAt: Date.UTC(2026, 7, 2),
    };
    const html = articleHtml(doc);
    expect((html.match(/<h2 id="real-heading">/g) ?? []).length).toBe(1);
    expect((html.match(/<h2 id="section">/g) ?? []).length).toBe(1);
  });

  // PLAT-009 AC-3 literal slug list: updated to reflect PLAT-007's heading
  // rename ("Batch Size and the Knee of the Curve" → "Latency under batch load").
  it('PLAT-009 AC-3: the empty-slug fallback changes none of the 14 committed long-form heading ids', () => {
    const fixturePath = resolve(
      import.meta.dirname,
      '../../../src/db/fixtures/e2e-long-form-edge-inference-cost-curves.md'
    );
    const fixtureText = readFileSync(fixturePath, 'utf8');
    const headings = [...fixtureText.matchAll(/^##\s+(.+)$/gm)].map((m) => m[1] ?? '');
    expect(headings).toHaveLength(14);

    const doc: ArticleDoc = {
      title: 'Long-form heading id pin (not a document title collision)',
      content: headings.map((h) => `## ${h}`).join('\n\n'),
      category: 'research',
      createdAt: Date.UTC(2026, 7, 2),
    };
    const html = articleHtml(doc);
    const ids = [...html.matchAll(/<h[2-6] id="([^"]*)"/g)].map((m) => m[1] ?? '');

    expect(ids).toHaveLength(14);
    expect(new Set(ids).size).toBe(14);
    expect(ids.filter((id) => id === '')).toHaveLength(0);
    expect(ids.filter((id) => id === 'section')).toHaveLength(0);
    // Committed literal, read from the fixture text above and pinned here —
    // NOT recomputed via slugifyText — so a grammar regression in slugifyText
    // or a silent fixture edit is detected instead of tautologically matched.
    expect(ids).toEqual([
      'why-inference-cost-curves-decide-where-models-run',
      'the-anatomy-of-a-throughput-curve',
      'latency-under-batch-load', // PLAT-007 renamed "Batch Size and the Knee of the Curve" to "Latency under batch load"
      'memory-bandwidth-the-quiet-ceiling',
      'quantization-trading-precision-for-cost',
      'energy-per-token-watts-as-the-honest-currency',
      'the-break-even-point-between-edge-and-cloud',
      'cold-starts-caches-and-the-long-tail',
      'fleet-heterogeneity-and-the-median-device',
      'where-the-software-stack-bends-the-curve',
      'the-transport-tax-network-economics-of-remote-inference',
      'degraded-modes-and-the-cost-of-failure',
      'capital-versus-operating-spend-how-procurement-reads-the-curve',
      'a-practical-method-for-drawing-your-own-curve',
    ]);
  });
});

/**
 * PLAT-010 — Project documents.updated_at through the origin ArticleDoc JSON,
 * articleHtml() byte-frozen.
 *
 * AC-1: articleDocFromRow emits updatedAt as an ISO-8601 string when updated_at is set.
 * AC-2: articleDocFromRow omits updatedAt (key absent in JSON) when updated_at is null.
 * AC-3: articleHtml ignores updatedAt — the frozen comparator stays byte-identical.
 *
 * The live-origin AC-1 claim (curl gate step 3) runs against the real Hono service
 * on 127.0.0.1:4111 + real Postgres — see the verify commands in the task contract.
 */
describe('PLAT-010 AC-1: row mapping emits updatedAt as an ISO-8601 string', () => {
  it('maps a Date updated_at to the ISO-8601 string 2026-09-08T12:00:00.000Z', () => {
    const row: PublicArticleRow = {
      ...LONG_FORM_ROW,
      updated_at: new Date('2026-09-08T12:00:00Z'),
    };
    const doc = articleDocFromRow(row);
    expect(doc.updatedAt).toBe('2026-09-08T12:00:00.000Z');
  });
});

describe('PLAT-010 AC-2: row mapping omits updatedAt when null (never null)', () => {
  it('serializes without an updatedAt key when updated_at is null (never emitted as null)', () => {
    const row: PublicArticleRow = { ...LONG_FORM_ROW, updated_at: null };
    const doc = articleDocFromRow(row);
    // The key exists on the object (explicit undefined) so Object.keys sees it
    expect(Object.keys(doc)).toContain('updatedAt');
    expect(Object.keys(doc)).toHaveLength(8);
    // But JSON serialization omits undefined — the anti-shape is "updatedAt":null
    const serialized = JSON.stringify(doc);
    expect(serialized).not.toContain('updatedAt');
    expect(serialized).not.toContain('"updatedAt":null');
  });
});

describe('PLAT-010 AC-3: articleHtml ignores updatedAt — the frozen comparator stays byte-identical', () => {
  it('renders docs differing only in updatedAt byte-identically at exactly 4026 bytes with the committed sha256', () => {
    const baseline = loadPreFreezeBaseline();
    expect(baseline.byteLength).toBe(4026);
    const withUpdatedAt: ArticleDoc = {
      ...FROZEN_COMPARATOR_DOC,
      updatedAt: '2026-09-08T00:00:00.000Z',
    };
    const without: ArticleDoc = { ...FROZEN_COMPARATOR_DOC };
    const htmlWith = articleHtml(withUpdatedAt);
    const htmlWithout = articleHtml(without);
    // Byte-identical with each other
    expect(htmlWith).toBe(htmlWithout);
    // Both exactly 4026 bytes
    expect(htmlWith.length).toBe(4026);
    // Both match the committed sha256
    expect(sha256(htmlWith)).toBe(baseline.sha256);
    // updatedAt must not appear in the rendered HTML
    expect(htmlWith).not.toContain('updatedAt');
  });
});
