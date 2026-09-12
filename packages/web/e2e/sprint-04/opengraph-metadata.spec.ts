import { expect, test } from "@playwright/test";

import {
  countMeta,
  decodePngDimensions,
  extractMetaContent,
  extractPageDatetime,
  fetchCardPng,
  PNG_SIGNATURE,
  resolveWorkerBaseUrl,
  SLACKBOT_UA,
  writeDeclaredArtifact,
} from "../fixtures/unfurl-head";

/**
 * READ03-005 AC-1 — the locked core flow:
 * `UC-READ-03/a-shared-document-emits-complete-opengraph-and-twitter-card-metadata`.
 *
 * A crawler (Slackbot user-agent, no cookies) fetching the seeded figures
 * document receives a complete unfurl contract in the raw server response:
 * exactly one og:title reading `Edge Inference Cost Curves` (documents.title
 * verbatim via the PLAT-011 retitle), one og:description of 60-200 characters
 * of the document's real opening prose, og:type article, article:published_time
 * byte-equal to the page's own `<time datetime>`, og:url and rel=canonical the
 * page's own absolute canonical address, and twitter:card=summary_large_image
 * with twitter:title/twitter:description mirroring the og strings. og:image is
 * the COMPOSED card URL — /d/share-e2e-figures/opengraph-image?v=<updatedAt>,
 * never a raw /assets/ address — and fetching it returns 200, image/png, a body
 * over 1000 bytes, and a decoded PNG IHDR of exactly 1200x630.
 *
 * DEVATION DISCHARGED (EDGE-005, Sprint 06): the declared deviation is gone.
 * The managed harness binds `PUBLIC_DOCS_ORIGIN=https://docs.holocrnlib.com`
 * into the run-scoped .dev.vars, so this spec asserts the ABSOLUTE LITERAL
 * (og:url, rel=canonical and the og:image base) the locked scenario always
 * named. The head-derived card URL is re-rooted onto the serving base before
 * it is fetched — the harness origin serves the bytes, the literal names them.
 *
 * The built Worker is served OUTSIDE Playwright on E2E_BASE_URL; nothing here
 * boots, restarts, or purges it, and the head is read from the RAW HTML of
 * request.get with a Slackbot user-agent — never a post-hydration DOM — so
 * every assertion names exactly what a real unfurl crawler receives.
 */

const FLOW_ID =
  "UC-READ-03/a-shared-document-emits-complete-opengraph-and-twitter-card-metadata";

const BASE_URL = resolveWorkerBaseUrl();
/**
 * The absolute canonical page address — the LOCKED literal (EDGE-005). The
 * managed harness binds `PUBLIC_DOCS_ORIGIN=https://docs.holocrnlib.com`, so
 * the head's og:url / rel=canonical / og:image base carry this origin.
 */
const CANONICAL_ORIGIN = "https://docs.holocrnlib.com";
const PAGE_URL = `${CANONICAL_ORIGIN}/d/share-e2e-figures`;
const CARD_ROUTE = "/d/share-e2e-figures/opengraph-image";

/**
 * Re-root an absolute head URL onto the serving base: the head advertises the
 * canonical literal while the harness Worker (BASE_URL) serves the bytes.
 * Path and query are preserved byte-for-byte; only the origin swaps.
 */
function servingUrl(absoluteUrl: string): string {
  const parsed = new URL(absoluteUrl);
  return `${BASE_URL}${parsed.pathname}${parsed.search}`;
}

test(FLOW_ID, async ({ request }) => {
  test.setTimeout(120_000);
  test.info().annotations.push({
    type: "scenario",
    description: "UC-READ-03",
  });

  // ── Gate step 5: the derived og:title, exactly once ──────────────────────
  let html = "";
  await test.step("gate step 5 — og:title is the document title verbatim, exactly once", async () => {
    const response = await request.get(`${BASE_URL}/d/share-e2e-figures`, {
      headers: { "user-agent": SLACKBOT_UA },
      maxRedirects: 0,
    });
    expect(
      response.status(),
      "the figures document answers 200 to a crawler fetch",
    ).toBe(200);
    html = await response.text();

    expect(
      countMeta(html, "og:title", "property"),
      "og:title occurs exactly once",
    ).toBe(1);
    expect(
      extractMetaContent(html, "og:title", "property"),
      "og:title equals documents.title verbatim (Edge Inference Cost Curves)",
    ).toBe("Edge Inference Cost Curves");
  });

  // ── Gate step 6: the description and the twitter set ─────────────────────
  let ogTitle = "";
  let ogDescription = "";
  await test.step("gate step 6 — og:description is real prose and the twitter set mirrors it", async () => {
    ogTitle = extractMetaContent(html, "og:title", "property") ?? "";
    ogDescription =
      extractMetaContent(html, "og:description", "property") ?? "";

    expect(
      countMeta(html, "og:description", "property"),
      "og:description occurs exactly once",
    ).toBe(1);
    expect(
      ogDescription.length,
      "og:description length is within 60-200",
    ).toBeGreaterThanOrEqual(60);
    expect(
      ogDescription.length,
      "og:description length is within 60-200",
    ).toBeLessThanOrEqual(200);
    expect(
      ogDescription,
      "og:description is the document's real opening prose",
    ).toContain("This seeded article verifies");
    expect(
      ogDescription,
      "og:description is never the title string or a placeholder",
    ).not.toBe(ogTitle);

    expect(
      extractMetaContent(html, "og:type", "property"),
      "og:type is article",
    ).toBe("article");
    expect(
      extractMetaContent(html, "twitter:card", "name"),
      "twitter:card is summary_large_image",
    ).toBe("summary_large_image");
    expect(
      extractMetaContent(html, "twitter:title", "name"),
      "twitter:title mirrors the og:title",
    ).toBe(ogTitle);
    expect(
      extractMetaContent(html, "twitter:description", "name"),
      "twitter:description mirrors the og:description",
    ).toBe(ogDescription);
  });

  // ── Gate steps 7 + 13: the composed card is a real 1200x630 PNG ──────────
  let ogImageUrl = "";
  await test.step("gate step 7 — og:image is the composed card URL, never a raw /assets/ address", async () => {
    const ogImage = extractMetaContent(html, "og:image", "property");
    expect(ogImage, "og:image is present").toBeTruthy();
    ogImageUrl = ogImage as string;

    const parsed = new URL(ogImageUrl);
    expect(
      parsed.protocol,
      "og:image is an absolute URL at the serving origin",
    ).toMatch(/^https?:/);
    expect(
      parsed.origin,
      "og:image is rooted at the absolute canonical origin literal",
    ).toBe(CANONICAL_ORIGIN);
    expect(
      parsed.pathname,
      "og:image is the composed card route, never a raw /assets/ address",
    ).toBe(CARD_ROUTE);
    expect(
      parsed.searchParams.has("v"),
      "og:image is versioned with the ?v= key",
    ).toBe(true);
    expect(
      parsed.searchParams.get("v"),
      "og:image carries a non-empty version key",
    ).toBeTruthy();
    expect(
      ogImageUrl,
      "og:image never names a raw /assets/ address",
    ).not.toContain("/assets/");
  });

  let cardBody: Buffer = Buffer.alloc(0);
  // REDHAT CHG-015: this PNG-decode step is gate step 7's contract (13 is the
  // human-Preview visual), and the content-type oracle is the gate's exact
  // `image/png` — a bare `image/` prefix let an image/jpeg regression pass.
  await test.step("gate step 7 — the advertised card decodes to a real 1200x630 PNG", async () => {
    // The head names the canonical literal; the SERVING Worker answers it.
    const card = await fetchCardPng(request, servingUrl(ogImageUrl));
    expect(card.status, "the composed card answers 200").toBe(200);
    expect(card.contentType, "the composed card serves image/png").toMatch(
      /^image\/png/,
    );
    expect(
      card.body.length,
      "the composed card body exceeds 1000 bytes",
    ).toBeGreaterThan(1000);
    expect(
      card.body.subarray(0, 8).equals(PNG_SIGNATURE),
      "the composed card body begins with the 8-byte PNG signature",
    ).toBe(true);
    const { width, height } = decodePngDimensions(card.body);
    expect(width, "the composed card IHDR width is exactly 1200").toBe(1200);
    expect(height, "the composed card IHDR height is exactly 630").toBe(630);
    cardBody = card.body;
  });

  // ── Gate step 8: absolute canonical address and one shared clock ─────────
  await test.step("gate step 8 — og:url and rel=canonical are the page URL and published time shares the page clock", async () => {
    expect(
      extractMetaContent(html, "og:url", "property"),
      "og:url is the absolute page URL",
    ).toBe(PAGE_URL);
    const canonical =
      /<link[^>]*rel=["']canonical["'][^>]*href=["']([^"']*)["']/i.exec(html);
    expect(
      canonical?.[1] ?? null,
      "rel=canonical is the same absolute page URL",
    ).toBe(PAGE_URL);

    const publishedTime = extractMetaContent(
      html,
      "article:published_time",
      "property",
    );
    const pageDatetime = extractPageDatetime(html);
    expect(
      pageDatetime,
      "the page renders its own <time datetime>",
    ).toBeTruthy();
    expect(
      publishedTime,
      "article:published_time shares the page's clock (one source)",
    ).toBe(pageDatetime);
  });

  // ── The declared artifact: the captured card bytes on green playback ─────
  await test.step("captured card bytes land at the declared evidence path", async () => {
    const artifact = writeDeclaredArtifact(
      "FLOW-READ03-OG-METADATA.png",
      cardBody,
    );
    test.info().annotations.push({
      type: "artifact",
      description: artifact,
    });
  });
});
