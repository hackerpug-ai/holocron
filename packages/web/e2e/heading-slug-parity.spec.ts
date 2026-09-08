import { expect, type Page, test } from "@playwright/test";

/**
 * READ04-004 — CAP-EDGE-01 / risk 48, pinned across the two live processes
 * that are cut over against each other at Sprint 06: a heading fragment
 * minted by the origin renderer (`packages/platform/src/http/article.ts`,
 * the exact markup `packages/docs-reader` serves on docs.holocrnlib.com
 * today) must resolve to the same heading when the same document is served
 * by the built vinext Worker (`packages/web`).
 *
 * Cross-process contract pin, not a unit test on the ported function —
 * `packages/web` has no vitest project, and a build-time assertion would
 * miss the real risk, which is DEPLOY-TIME SKEW between two separately
 * built, separately deployed processes. Both surfaces are driven over real
 * HTTP navigation in a real browser: the origin at
 * http://127.0.0.1:4111/article/<token> (Chromium's default navigation
 * `Accept` header prefers `text/html`, so `hono-app.ts`'s `prefersJson`
 * takes the `articleHtml()` branch — the same branch every circulating
 * fragment was minted from) and the built Worker at
 * http://127.0.0.1:8788/d/<token>, never `next dev`, never a React test
 * renderer.
 *
 * The scrape is scoped to h2-h6 on both sides (origin `div.content`, Worker
 * `.typeset`) — DECLARED, not silent: the origin renders a body `#` heading
 * as `<h1 id=...>`, while on the web the only `<h1>` is the document TITLE
 * rendered by `PublicReaderScreen` outside `.typeset`. A body-level `h1` is
 * therefore addressable on the origin and not on the web today; that gap is
 * real, out of scope this sprint (the corpus uses `##`/`###`/`####` only),
 * and is recorded here as a stated correction for the roadmap.
 *
 * This task owns no locked flow's spec and carries zero acceptance
 * criteria by ruling (SPRINT.md, "Proof concentration") — every assertion
 * below is a two-process live observation, never a unit test on
 * `packages/web/lib/heading-slugs.ts` in isolation.
 */

const WORKER_BASE_URL = (
  process.env.E2E_BASE_URL ?? "http://127.0.0.1:8788"
).replace(/\/+$/, "");
const ORIGIN_BASE_URL = (
  process.env.E2E_ORIGIN_URL ?? "http://127.0.0.1:4111"
).replace(/\/+$/, "");

/** PLAT-008 (`packages/platform/src/db/fixtures/slug-divergence-corpus.ts`):
 * `share-e2e-plain` (document 11) carries 22 (11 character classes x 2) +
 * 1 unsluggable + 1 h3 + 1 h4 = 25 headings in its h2-h6 scrape scope. The
 * pin only needs the documented floor of 22 to bite. */
const MIN_PLAIN_HEADING_COUNT = 22;

/** PLAT-008 `E2E_SLUG_DIVERGENCE_JUMP_LINKS.length` — the corpus's in-body
 * `Jump to ...` paragraph carries exactly 8 `[label](#Fragment)` links. */
const MIN_JUMP_LINK_COUNT = 8;

/** PLAT-007/PLAT-005 `e2e-long-form-edge-inference-cost-curves.md`: exactly
 * 14 `##` headings, no markdown h1. */
const CONTROL_HEADING_COUNT = 14;

/** PLAT-007 renamed the third heading (0-based index 2) to "Latency under
 * batch load" (`long-form-gate-heading.ts`) — the origin's `slugifyText`
 * and the web reader's `slugifyHeadingText` of that text. */
const CONTROL_THIRD_HEADING_INDEX = 2;
const CONTROL_THIRD_HEADING_ID = "latency-under-batch-load";

const HEADING_TAGS = ["h2", "h3", "h4", "h5", "h6"] as const;

/** Both fetches assert status 200 with a message naming the URL, so a dead
 * process fails loudly instead of comparing two empty lists. Takes an
 * already-navigated response (never the URL itself) so every `page.goto`
 * call site keeps its target literal and directly readable. */
async function assertStatus200(
  response: Awaited<ReturnType<Page["goto"]>>,
  url: string,
): Promise<void> {
  expect(response?.status(), `GET ${url} must return 200`).toBe(200);
}

/**
 * One shared reader for both surfaces, parameterised only by the container
 * selector (the origin's `div.content`, the Worker's `.typeset`) — so the
 * two sides cannot drift in how they are read. Selects every h2-h6
 * unconditionally (never `[id]`-gated): a heading with no `id` attribute
 * still yields `element.id === ""`, so a missing id is CAUGHT by the
 * non-empty assertion below rather than silently excluded from the count.
 */
async function scrapeHeadingIds(
  page: Page,
  containerSelector: string,
): Promise<string[]> {
  const selector = HEADING_TAGS.map(
    (tag) => `${containerSelector} ${tag}`,
  ).join(", ");
  return page
    .locator(selector)
    .evaluateAll((elements) => elements.map((element) => element.id));
}

/**
 * PLAT-008's in-body `[label](#Fragment)` jump links all live in ONE
 * markdown paragraph — `jumpLinksParagraph()` in
 * `slug-divergence-corpus.ts`, rendered verbatim as `Jump to ...` — so the
 * scrape is scoped to that paragraph rather than the whole container. This
 * is a correctness requirement, not a convenience: `E2E_HOSTILE_SECTION`
 * (appended earlier in document 11's same body) carries a sanitised
 * `javascript:` link whose STRIPPED href the origin renders as the empty
 * `href="#"` but `DocumentBody.tsx`'s `a` override renders as `href="#"` ->
 * `slugifyHeadingText("")` -> `href="#section"` (a real fallback-chain
 * asymmetry between the two renderers, unrelated to risk 48 — the origin's
 * own hostile-link fragment is EMPTY, so it can never collide with a real
 * heading id, while the Worker's happens to collide with the corpus's
 * legitimate unsluggable-heading id). A container-wide `a[href^='#']` scan
 * would count that artifact as a ninth "jump link" on the Worker only and
 * break the ordered-list comparison on a security-fixture side effect this
 * task does not own. Paragraph-scoping also excludes `HeadingAnchor`'s `#`
 * self-affordance (a CHILD of the h2-h6 element itself, never of this
 * paragraph) without an extra filter.
 */
async function scrapeFragmentIds(
  page: Page,
  containerSelector: string,
): Promise<string[]> {
  const hrefs = await page
    .locator(`${containerSelector} p:has-text("Jump to") a[href^='#']`)
    .evaluateAll((elements) =>
      elements
        .filter(
          (element) =>
            // Defensive, matches nothing in this paragraph today: GFM
            // footnote refs and rendered citations, whose targets are
            // minted by remark/`SourceList`, not by the slug algorithm.
            !element.hasAttribute("data-footnote-ref") &&
            !element.id.startsWith("cite-"),
        )
        .map((element) => element.getAttribute("href") ?? ""),
    );
  return hrefs
    .map((href) => href.slice(1))
    .filter((fragment) => fragment.length > 0);
}

test.describe("READ04-004 origin-to-web fragment parity", () => {
  test("READ04-004 origin and worker heading ids are identical in document order", async ({
    page,
  }) => {
    const originResponse = await page.goto(
      `${ORIGIN_BASE_URL}/article/share-e2e-plain`,
    );
    await assertStatus200(
      originResponse,
      `${ORIGIN_BASE_URL}/article/share-e2e-plain`,
    );
    const originIds = await scrapeHeadingIds(page, "div.content");

    const workerResponse = await page.goto(
      `${WORKER_BASE_URL}/d/share-e2e-plain`,
    );
    await assertStatus200(
      workerResponse,
      `${WORKER_BASE_URL}/d/share-e2e-plain`,
    );
    await expect(page.locator(".typeset")).toHaveCount(1);
    const workerIds = await scrapeHeadingIds(page, ".typeset");

    expect(originIds.length).toBeGreaterThanOrEqual(MIN_PLAIN_HEADING_COUNT);
    expect(workerIds.length).toBeGreaterThanOrEqual(MIN_PLAIN_HEADING_COUNT);

    // Set equality IN DOCUMENT ORDER — not "both non-empty", not a sampled
    // diff. A JSON diff between the two arrays is exactly the failure
    // evidence the pre-port RED run must capture.
    expect(JSON.stringify(workerIds)).toBe(JSON.stringify(originIds));
  });

  test("READ04-004 every id is non-empty and url-safe on both surfaces", async ({
    page,
  }) => {
    const originResponse = await page.goto(
      `${ORIGIN_BASE_URL}/article/share-e2e-plain`,
    );
    await assertStatus200(
      originResponse,
      `${ORIGIN_BASE_URL}/article/share-e2e-plain`,
    );
    const originIds = await scrapeHeadingIds(page, "div.content");

    const workerResponse = await page.goto(
      `${WORKER_BASE_URL}/d/share-e2e-plain`,
    );
    await assertStatus200(
      workerResponse,
      `${WORKER_BASE_URL}/d/share-e2e-plain`,
    );
    await expect(page.locator(".typeset")).toHaveCount(1);
    const workerIds = await scrapeHeadingIds(page, ".typeset");

    for (const ids of [originIds, workerIds]) {
      expect(ids.length).toBeGreaterThan(0);
      for (const id of ids) {
        expect(
          id.length,
          `id ${JSON.stringify(id)} must be non-empty`,
        ).toBeGreaterThan(0);
        expect(
          encodeURIComponent(id),
          `id ${JSON.stringify(id)} must survive encodeURIComponent unchanged`,
        ).toBe(id);
      }
    }
  });

  test("READ04-004 in-body fragments are heading-set members on both surfaces", async ({
    page,
  }) => {
    const originResponse = await page.goto(
      `${ORIGIN_BASE_URL}/article/share-e2e-plain`,
    );
    await assertStatus200(
      originResponse,
      `${ORIGIN_BASE_URL}/article/share-e2e-plain`,
    );
    const originHeadingIds = await scrapeHeadingIds(page, "div.content");
    const originFragments = await scrapeFragmentIds(page, "div.content");

    const workerResponse = await page.goto(
      `${WORKER_BASE_URL}/d/share-e2e-plain`,
    );
    await assertStatus200(
      workerResponse,
      `${WORKER_BASE_URL}/d/share-e2e-plain`,
    );
    await expect(page.locator(".typeset")).toHaveCount(1);
    const workerHeadingIds = await scrapeHeadingIds(page, ".typeset");
    const workerFragments = await scrapeFragmentIds(page, ".typeset");

    // A non-empty collected set on both surfaces, so the footnote/citation
    // exclusion above cannot be over-broad enough to produce a vacuous
    // pass by filtering every fragment away.
    expect(originFragments.length).toBeGreaterThanOrEqual(MIN_JUMP_LINK_COUNT);
    expect(workerFragments.length).toBeGreaterThanOrEqual(MIN_JUMP_LINK_COUNT);

    const originHeadingSet = new Set(originHeadingIds);
    for (const fragment of originFragments) {
      expect(
        originHeadingSet.has(fragment),
        `origin fragment #${fragment} must resolve to a heading id on the origin`,
      ).toBe(true);
    }

    const workerHeadingSet = new Set(workerHeadingIds);
    for (const fragment of workerFragments) {
      expect(
        workerHeadingSet.has(fragment),
        `worker fragment #${fragment} must resolve to a heading id on the worker`,
      ).toBe(true);
    }

    // The two ordered fragment lists must also match each other — zero
    // fragments dead-end on either surface AND the two renderers slugify
    // the same jump-link text the same way.
    expect(JSON.stringify(workerFragments)).toBe(
      JSON.stringify(originFragments),
    );
  });

  /**
   * The passing control (AC-4) — `share-e2e-long`'s 14 headings slugify
   * identically under BOTH the origin's and the web reader's algorithm
   * TODAY, so this test PASSES BOTH BEFORE AND AFTER READ04-001 lands. It
   * is not the proof that closes risk 48 (the two tests above are); it
   * only shows the pin is not vacuously green — a reader must not mistake
   * this passing control for the proof.
   */
  test("READ04-004 the gate document is the passing control", async ({
    page,
  }) => {
    const originResponse = await page.goto(
      `${ORIGIN_BASE_URL}/article/share-e2e-long`,
    );
    await assertStatus200(
      originResponse,
      `${ORIGIN_BASE_URL}/article/share-e2e-long`,
    );
    const originIds = await scrapeHeadingIds(page, "div.content");

    const workerResponse = await page.goto(
      `${WORKER_BASE_URL}/d/share-e2e-long`,
    );
    await assertStatus200(
      workerResponse,
      `${WORKER_BASE_URL}/d/share-e2e-long`,
    );
    await expect(page.locator(".typeset")).toHaveCount(1);
    const workerIds = await scrapeHeadingIds(page, ".typeset");

    expect(originIds).toHaveLength(CONTROL_HEADING_COUNT);
    expect(workerIds).toHaveLength(CONTROL_HEADING_COUNT);
    expect(JSON.stringify(workerIds)).toBe(JSON.stringify(originIds));
    expect(originIds[CONTROL_THIRD_HEADING_INDEX]).toBe(
      CONTROL_THIRD_HEADING_ID,
    );
    expect(workerIds[CONTROL_THIRD_HEADING_INDEX]).toBe(
      CONTROL_THIRD_HEADING_ID,
    );
  });
});
