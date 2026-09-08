/**
 * PLAT-008 — the character-class slug-divergence corpus seeded into document
 * 11 (`share-e2e-plain`, AFTER `E2E_HOSTILE_SECTION`) proves risk 48 (the
 * origin's `slugifyText` and the web reader's `DocumentBody.tsx` `slugify`
 * disagree) against a real, servable fixture instead of an assertion about
 * the two algorithms in the abstract.
 *
 * Preconditions (established by the task's verification harness, not by this
 * file): `pnpm seed:e2e --json` has run against the corpus-carrying fixture,
 * the real Hono origin is serving on :4111, and the built vinext Worker
 * (workerd, `pnpm --filter @holocron/web build:worker && dev:worker`) is
 * serving on :8788. This file performs real TCP fetches only — no server is
 * spawned or mocked here, and `E2E_SLUG_DIVERGENCE_EXPECTED_IDS` is a
 * committed literal array, never derived by calling a slugifier at test time.
 *
 * NEGATIVE CONTROL (would fail if):
 * - the corpus constant is declared but never wired into document 11's body
 * - the expected id list is derived at runtime from the slugifier under test
 * - the corpus is assembled only from characters that diverge (or only from
 *   characters that agree), so it cannot tell a working port from a static
 *   shell, or is green before the port and proves nothing
 * - the seed is not re-run and Postgres keeps stale content
 */
import { describe, expect, it } from 'vitest';
import {
  E2E_SLUG_DIVERGENCE_EXPECTED_IDS,
  E2E_SLUG_DIVERGENCE_JUMP_LINKS,
  E2E_SLUG_DIVERGENCE_PRESENT_ON_WEB_READER_TODAY,
} from '../../../src/db/fixtures/slug-divergence-corpus';
import { PLATFORM_IT } from './harness';

const itLive = PLATFORM_IT ? it : it.skip;

const ORIGIN_BASE_URL = process.env.PLAT008_ORIGIN_URL ?? 'http://127.0.0.1:4111';
const WORKER_BASE_URL = process.env.PLAT008_WORKER_URL ?? 'http://127.0.0.1:8788';
const SHARE_TOKEN = 'share-e2e-plain';

async function fetchText(url: string, headers?: Record<string, string>): Promise<string> {
  const res = await fetch(url, {
    headers,
    signal: AbortSignal.timeout(15_000),
  });
  expect(
    res.status,
    `${url} returned ${res.status} — start the service and re-run pnpm seed:e2e first`
  ).toBe(200);
  return res.text();
}

/** Every `<hN id="...">` value, in document order — the whole page, hostile
 * heading included; callers slice off what they don't want. */
function extractHeadingIds(html: string): string[] {
  return [...html.matchAll(/<h[1-6][^>]*\sid="([^"]*)"/g)].map((m) => m[1] ?? '');
}

/** The corpus's own `Jump to ...` paragraph, isolated from the pre-existing
 * hostile section's sanitised-to-`href="#"` links and (on the Worker) each
 * heading's own `HeadingAnchor` self-link icon — both of which also start
 * with `href="#"` but are not part of this corpus. */
function extractJumpToParagraph(html: string): string {
  const match = html.match(/<p>Jump to[\s\S]*?<\/p>/);
  expect(match, "the corpus' `Jump to` paragraph must be present in the response").not.toBeNull();
  return match?.[0] ?? '';
}

/** Fragment hrefs (decoded) inside a single paragraph's markup, in order. */
function extractFragmentHrefs(paragraphHtml: string): string[] {
  return [...paragraphHtml.matchAll(/href="(#[^"]*)"/g)].map((m) => decodeURIComponent(m[1] ?? ''));
}

/** The server-rendered `<article>` fragment of the Worker's wire HTML,
 * mirroring `articleFragmentFromWire` in document-body-golden.spec.ts —
 * excludes the trailing RSC hydration payload, which re-embeds the whole
 * markdown body as a serialized script and would double-count any literal
 * text search run against the raw response. */
function articleFragmentFromWire(wireHtml: string): string {
  const start = wireHtml.indexOf('<article');
  const end = wireHtml.indexOf('</article>', start);
  if (start < 0 || end < 0) {
    throw new Error('worker wire HTML carries no server-rendered <article> fragment');
  }
  return wireHtml.slice(start, end + '</article>'.length);
}

describe('PLAT-008 AC-1: the origin mints the 25 expected corpus heading ids in document order', () => {
  itLive(
    'the origin mints the 25 expected corpus heading ids in document order',
    async () => {
      const body = await fetchText(`${ORIGIN_BASE_URL}/article/${SHARE_TOKEN}`, {
        Accept: 'text/html',
      });

      // Document order: the pre-existing hostile h1 comes first, then the
      // corpus. Drop it rather than fold it into the committed 25-entry pin.
      const allIds = extractHeadingIds(body);
      expect(allIds[0]).toBe('e2e-hostile-markdown-fixture');
      const corpusIds = allIds.slice(1);

      expect(corpusIds).toEqual(E2E_SLUG_DIVERGENCE_EXPECTED_IDS);
      expect(corpusIds).toHaveLength(25);
      expect(new Set(corpusIds).size).toBe(25);
      expect(corpusIds.filter((id) => id === '')).toHaveLength(0);
      expect(corpusIds.filter((id) => encodeURIComponent(id) !== id)).toHaveLength(0);

      expect(corpusIds[23]).toBe('level-three-fleet-notes');
      expect(corpusIds[24]).toBe('level-four-fleet-notes');
    },
    30_000
  );
});

describe('PLAT-008 AC-2: the corpus discriminates: exactly 12 of the 25 expected ids are already present on the web reader and 13 are not', () => {
  itLive(
    'the corpus discriminates: exactly 12 of the 25 expected ids are already present on the web reader and 13 are not',
    async () => {
      const workerBody = await fetchText(`${WORKER_BASE_URL}/d/${SHARE_TOKEN}`);

      const present = E2E_SLUG_DIVERGENCE_EXPECTED_IDS.filter((id) =>
        workerBody.includes(`id="${id}"`)
      );
      const absent = E2E_SLUG_DIVERGENCE_EXPECTED_IDS.filter(
        (id) => !workerBody.includes(`id="${id}"`)
      );

      expect(present).toHaveLength(12);
      expect(absent).toHaveLength(13);
      expect(present).toEqual(E2E_SLUG_DIVERGENCE_PRESENT_ON_WEB_READER_TODAY);

      expect(absent).toContain('the-batch_size-ceiling');
      expect(absent).toContain('prcision-et-cot');
      expect(absent).toContain('a-perfboost-per-watt');
      expect(absent).toContain('level-three-fleet-notes');
      expect(absent).toContain('level-four-fleet-notes');

      // Every one of the 11 character classes contributes at least one
      // absent id — no class is silently unexercised. (The unsluggable
      // fallback and the h3/h4 heading-level pair aren't "classes" with an
      // inside-a-word/whitespace-adjacent pair of their own in this count;
      // the 11 classes are the paired ones: . ' / : + # % & _ non-ASCII emoji.)
      const absentSet = new Set(absent);
      const oneAbsentPerClass = [
        'section-12-delivers-the-results', // .
        'the-nodes-own-ceiling', // '
        'a-readwrite-mix-at-the-edge', // /
        'a-ratio2-fleet-split', // :
        'the-p50p95-latency-pair', // +
        'slot3-scheduling-order', // #
        'the-99tile-tail-cost', // %
        'costenergy-per-token', // &
        'the-batch_size-ceiling', // _
        'prcision-et-cot', // non-ASCII letter
        'a-perfboost-per-watt', // emoji
      ];
      expect(oneAbsentPerClass.every((id) => absentSet.has(id))).toBe(true);
    },
    30_000
  );
});

describe('PLAT-008 AC-3: every in-body jump-link fragment is a member of the origin heading-id set and none of them lands on the web reader today', () => {
  itLive(
    'every in-body jump-link fragment is a member of the origin heading-id set and none of them lands on the web reader today',
    async () => {
      const originBody = await fetchText(`${ORIGIN_BASE_URL}/article/${SHARE_TOKEN}`, {
        Accept: 'text/html',
      });
      const workerBody = await fetchText(`${WORKER_BASE_URL}/d/${SHARE_TOKEN}`);

      expect(E2E_SLUG_DIVERGENCE_JUMP_LINKS).toHaveLength(8);

      // Origin: every fragment is already slugified server-side and resolves.
      const originIds = new Set(extractHeadingIds(originBody));
      const originFragments = extractFragmentHrefs(extractJumpToParagraph(originBody)).map((f) =>
        f.slice(1)
      );
      expect(originFragments).toHaveLength(8);
      const originDead = originFragments.filter((f) => !originIds.has(f));
      expect(originDead).toHaveLength(0);
      expect(originBody).toContain('href="#prcision-et-cot"');
      expect(originBody).toContain('href="#section"');

      // Worker: the `a` override passes href through verbatim (DocumentBody.tsx),
      // so none of these fragments — already-minted origin slugs, human mixed
      // case, or the unsluggable source char — resolve against the ids the
      // Worker actually renders (only h2 gets an id; case is never normalized).
      const workerIds = new Set(extractHeadingIds(workerBody));
      const workerFragments = extractFragmentHrefs(extractJumpToParagraph(workerBody)).map((f) =>
        f.slice(1)
      );
      expect(workerFragments).toHaveLength(8);
      const workerDead = workerFragments.filter((f) => !workerIds.has(f));
      expect(workerDead).toHaveLength(8);
      expect(workerBody).toMatch(/href="#(Pr%C3%A9cision-et-co%C3%BBt|Précision-et-coût)"/);
    },
    30_000
  );
});

describe('PLAT-008 AC-4: the corpus preserves every pinned plain-page invariant and the 18-document seed surface', () => {
  itLive(
    'the corpus preserves every pinned plain-page invariant and the 18-document seed surface',
    async () => {
      const workerBody = await fetchText(`${WORKER_BASE_URL}/d/${SHARE_TOKEN}`);
      // Scoped to the server-rendered <article> fragment, matching
      // articleFragmentFromWire in document-body-golden.spec.ts: the raw
      // wire response also embeds an RSC hydration payload that
      // re-serializes the whole markdown body as script data, which would
      // double-count any literal text search run against the full response.
      const articleFragment = articleFragmentFromWire(workerBody);
      expect(articleFragment.match(/<img/g) ?? []).toHaveLength(0);
      expect(
        (
          articleFragment.match(
            /A safe hostile-corpus paragraph survives sanitisation exactly once in the public reader\./g
          ) ?? []
        ).length
      ).toBe(1);

      const originRes = await fetch(`${ORIGIN_BASE_URL}/article/${SHARE_TOKEN}`, {
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(15_000),
      });
      expect(originRes.status).toBe(200);
      const originDoc = (await originRes.json()) as { content: string };
      const originBody = originDoc.content;

      expect((originBody.match(/Seeded e2e document/g) ?? []).length).toBe(1);
      expect((originBody.match(/<script/g) ?? []).length).toBe(1);
      expect((originBody.match(/onerror=/g) ?? []).length).toBe(1);
      expect((originBody.match(/javascript:/g) ?? []).length).toBe(2);
      expect((originBody.match(/!\[/g) ?? []).length).toBe(1);
    },
    30_000
  );
});
