import { mkdirSync, readdirSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";

import { type APIResponse, expect, test } from "@playwright/test";

import { artifactDir } from "../fixtures/canonical-reader-fixture";

/**
 * READ03-003 — the three 1200x630 OG card variants, served by
 * `/d/<token>/opengraph-image`.
 *
 * The lane pins the ROUTE contract (READ03-004's wave-C deliverable) backed by
 * this task's OGCard composition: the figures document renders the hero card,
 * the figure-less document renders the no-hero card, and the never-minted
 * token renders the withdrawn-neutral card — three pairwise byte-distinct,
 * non-empty 1200x630 PNGs — while the withdrawn page's head leaks neither
 * live document's title.
 *
 * COMMITTED RED: at wave B the image route does not exist, so every card
 * fetch answers 404 and the assertions below fail naming the absent route.
 * The lane turns green when READ03-004 mounts
 * `app/(public)/d/[token]/opengraph-image`. The spec never boots, restarts,
 * or purges the Worker: the built vinext Worker is served OUTSIDE Playwright
 * on E2E_BASE_URL (see `playwright.config.ts` — no webServer block), backed
 * by the real origin on E2E_ORIGIN_URL and real Postgres. Nothing here
 * intercepts or stubs a response.
 *
 * Environment (all optional; defaults match the local cold-boot recipe):
 * - E2E_BASE_URL     built Worker base, default http://127.0.0.1:8788
 * - E2E_ORIGIN_URL   real Hono origin base, default http://127.0.0.1:4111
 * - E2E_ARTIFACT_DIR overrides the artifact tree, default
 *                    .tmp/e2e-web/run-artifacts/READ03-003 (UNTRACKED)
 */

const FIGURES_TOKEN = "share-e2e-figures";
const PLAIN_TOKEN = "share-e2e-plain";
const UNMINTED_TOKEN = "share-e2e-neverminted";

const FIGURES_CARD = "/d/share-e2e-figures/opengraph-image";
const PLAIN_CARD = "/d/share-e2e-plain/opengraph-image";
const UNMINTED_CARD = "/d/share-e2e-neverminted/opengraph-image";

const BASE_URL = (process.env.E2E_BASE_URL ?? "http://127.0.0.1:8788").replace(
  /\/+$/,
  "",
);

/** The locked PLAT-011 titles the two live documents were retitled to. */
const FIGURES_TITLE = "Edge Inference Cost Curves";
const PLAIN_TITLE = "Usage-based billing rollout";

/**
 * The withdrawn-state literal rendered by the sibling `not-found.tsx`. The
 * withdrawn card variant carries this sentence instead of a title.
 */
const WITHDRAWN_LITERAL = "This document is no longer shared.";

const ARTIFACTS_DIR = artifactDir("READ03-003");

/** The 8-byte PNG signature every card body must begin with. */
const PNG_SIGNATURE = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
]);

function countOccurrences(haystack: string, needle: string): number {
  if (needle.length === 0) return 0;
  return haystack.split(needle).length - 1;
}

/** Read the `content` of a `<meta property="…">` element, or null when absent. */
function extractOgTitle(html: string): string | null {
  const match =
    /<meta[^>]*\bproperty=["']og:title["'][^>]*content=["']([^"']*)["']/i.exec(
      html,
    );
  return match ? (match[1] ?? null) : null;
}

/** Read the IHDR width/height from a PNG body (big-endian at offsets 16/20). */
function pngDimensions(body: Buffer): { width: number; height: number } {
  return { width: body.readUInt32BE(16), height: body.readUInt32BE(20) };
}

/**
 * The full PNG contract for one card response: 200, image/png, a body over
 * 1000 bytes, the 8-byte PNG signature, and IHDR exactly 1200x630. Every
 * failure names the route — at wave B the 404 here IS the committed RED
 * state (READ03-004's route is absent).
 */
async function expectCardPngContract(
  route: string,
  response: APIResponse,
): Promise<Buffer> {
  const status = response.status();
  const contentType = response.headers()["content-type"] ?? "";
  const body = Buffer.from(await response.body());
  expect(
    status,
    `GET ${route} must answer 200 — at wave B this is the lane's committed RED state: READ03-004's image route is absent`,
  ).toBe(200);
  expect(contentType, `${route} must serve a PNG, never the page HTML`).toMatch(
    /^image\/png/,
  );
  expect(
    body.length,
    `${route} body must exceed 1000 bytes — an empty or stub body means the composition rendered nothing`,
  ).toBeGreaterThan(1000);
  expect(
    body.subarray(0, 8).equals(PNG_SIGNATURE),
    `${route} body must begin with the 8-byte PNG signature`,
  ).toBe(true);
  const { width, height } = pngDimensions(body);
  expect(width, `${route} IHDR width must be exactly 1200`).toBe(1200);
  expect(height, `${route} IHDR height must be exactly 630`).toBe(630);
  return body;
}

/** Save one card PNG as a run artifact and return its absolute path. */
function saveCard(name: string, body: Buffer): string {
  mkdirSync(ARTIFACTS_DIR, { recursive: true });
  const file = path.join(ARTIFACTS_DIR, name);
  writeFileSync(file, body);
  return file;
}

/** Save a JSON run-artifact summary of what the lane actually observed. */
function saveSummary(name: string, payload: unknown): void {
  mkdirSync(ARTIFACTS_DIR, { recursive: true });
  writeFileSync(
    path.join(ARTIFACTS_DIR, name),
    `${JSON.stringify(payload, null, 2)}\n`,
  );
}

test.describe("READ03-003 OG card variants", () => {
  test("READ03-003/hero-card-is-a-real-1200x630-png-for-the-figures-document", async ({
    page,
    request,
  }) => {
    test.setTimeout(120_000);

    const heroResponse = await request.get(`${BASE_URL}${FIGURES_CARD}`);
    const heroCard = await expectCardPngContract(FIGURES_CARD, heroResponse);
    const heroPath = saveCard("hero-card.png", heroCard);

    // The live variant carries its title: the page's og:title is the locked
    // literal, so the card composed for this token is titled, not neutral.
    const pageResponse = await request.get(`${BASE_URL}/d/share-e2e-figures`);
    const html = await pageResponse.text();
    expect(
      pageResponse.status(),
      "the figures page answers 200 to a plain fetch",
    ).toBe(200);
    expect(extractOgTitle(html), "figures og:title is the locked literal").toBe(
      FIGURES_TITLE,
    );

    saveSummary("hero-card-summary.json", {
      route: FIGURES_CARD,
      status: heroResponse.status(),
      contentType: heroResponse.headers()["content-type"],
      bodyLength: heroCard.length,
      ihdr: pngDimensions(heroCard),
      ogTitle: extractOgTitle(html),
      artifact: heroPath,
    });

    // The seeded figures document still renders its figures — the card lane
    // must not perturb the page contract it derives from.
    await page.goto("/d/share-e2e-figures");
    await expect(page.locator("article figure").first()).toBeVisible({
      timeout: 10_000,
    });
  });

  test("READ03-003/no-hero-card-differs-byte-for-byte-from-the-hero-card", async ({
    page,
    request,
  }) => {
    test.setTimeout(120_000);

    const plainResponse = await request.get(`${BASE_URL}${PLAIN_CARD}`);
    const plainCard = await expectCardPngContract(PLAIN_CARD, plainResponse);
    const heroResponse = await request.get(`${BASE_URL}${FIGURES_CARD}`);
    const heroCard = await expectCardPngContract(FIGURES_CARD, heroResponse);

    // CARDS-DIFFER: the variant is chosen per document — one static
    // site-wide image would compare byte-equal here.
    expect(
      Buffer.compare(plainCard, heroCard),
      "the no-hero card must differ byte-for-byte from the hero card (CARDS-DIFFER)",
    ).not.toBe(0);

    saveCard("plain-card.png", plainCard);
    saveCard("hero-card.png", heroCard);

    // The live variant carries its title, and the figure-less page contract
    // is unchanged: zero <img> elements on the rendered article.
    const pageResponse = await request.get(`${BASE_URL}/d/share-e2e-plain`);
    expect(pageResponse.status(), "the plain page answers 200").toBe(200);
    const html = await pageResponse.text();
    expect(extractOgTitle(html), "plain og:title is the locked literal").toBe(
      PLAIN_TITLE,
    );
    await page.goto("/d/share-e2e-plain");
    await expect(page.locator("article")).toHaveCount(1, { timeout: 10_000 });
    expect(await page.locator("article img").count()).toBe(0);

    saveSummary("plain-card-summary.json", {
      route: PLAIN_CARD,
      status: plainResponse.status(),
      contentType: plainResponse.headers()["content-type"],
      bodyLength: plainCard.length,
      ihdr: pngDimensions(plainCard),
      bytesDifferFromHero: Buffer.compare(plainCard, heroCard) !== 0,
      ogTitle: extractOgTitle(html),
      articleImageCount: 0,
    });
  });

  test("READ03-003/withdrawn-neutral-card-ships-distinct-from-both-live-cards", async ({
    request,
  }) => {
    test.setTimeout(120_000);

    const withdrawnResponse = await request.get(`${BASE_URL}${UNMINTED_CARD}`);
    const withdrawnCard = await expectCardPngContract(
      UNMINTED_CARD,
      withdrawnResponse,
    );
    const heroResponse = await request.get(`${BASE_URL}${FIGURES_CARD}`);
    const heroCard = await expectCardPngContract(FIGURES_CARD, heroResponse);
    const plainResponse = await request.get(`${BASE_URL}${PLAIN_CARD}`);
    const plainCard = await expectCardPngContract(PLAIN_CARD, plainResponse);

    // Three-way pairwise distinct: the neutral branch is its own composition,
    // never a 404, never a byte-collision with a live card.
    expect(
      Buffer.compare(withdrawnCard, heroCard),
      "the withdrawn card must differ byte-for-byte from the hero card",
    ).not.toBe(0);
    expect(
      Buffer.compare(withdrawnCard, plainCard),
      "the withdrawn card must differ byte-for-byte from the no-hero card",
    ).not.toBe(0);

    const withdrawnPath = saveCard("withdrawn-card.png", withdrawnCard);
    saveCard("hero-card.png", heroCard);
    saveCard("plain-card.png", plainCard);

    // Exactly three saved PNG artifacts in the run-artifacts tree, each over
    // 1000 bytes.
    const pngArtifacts = readdirSync(ARTIFACTS_DIR)
      .filter((name) => name.endsWith(".png"))
      .map((name) => path.join(ARTIFACTS_DIR, name));
    expect(
      pngArtifacts,
      "the lane saves exactly three card PNG artifacts",
    ).toHaveLength(3);
    for (const png of pngArtifacts) {
      expect(
        statSync(png).size,
        `${path.basename(png)} must exceed 1000 bytes`,
      ).toBeGreaterThan(1000);
    }

    saveSummary("withdrawn-card-summary.json", {
      route: UNMINTED_CARD,
      status: withdrawnResponse.status(),
      contentType: withdrawnResponse.headers()["content-type"],
      bodyLength: withdrawnCard.length,
      ihdr: pngDimensions(withdrawnCard),
      distinctFromHero: Buffer.compare(withdrawnCard, heroCard) !== 0,
      distinctFromPlain: Buffer.compare(withdrawnCard, plainCard) !== 0,
      artifact: withdrawnPath,
      pngArtifacts: pngArtifacts.map((png) => path.basename(png)),
    });
  });

  test("READ03-003/the-withdrawn-variant-leaks-no-title-through-either-surface", async ({
    request,
  }) => {
    test.setTimeout(120_000);

    // Crawler-style raw fetch of the withdrawn page's HTML.
    const pageResponse = await request.get(
      `${BASE_URL}/d/share-e2e-neverminted`,
    );
    expect(
      pageResponse.status(),
      "the withdrawn page answers the crawler fetch",
    ).toBe(404);
    const html = await pageResponse.text();

    expect(
      countOccurrences(html, 'property="og:title"'),
      "the withdrawn page emits zero og:title meta elements",
    ).toBe(0);
    expect(
      countOccurrences(html, FIGURES_TITLE),
      "the figures title leaks nowhere into the withdrawn head",
    ).toBe(0);
    expect(
      countOccurrences(html, PLAIN_TITLE),
      "the plain title leaks nowhere into the withdrawn head",
    ).toBe(0);
    expect(
      countOccurrences(html, WITHDRAWN_LITERAL),
      "the withdrawn page renders the calm withdrawn literal",
    ).toBeGreaterThan(0);

    // Confidentiality is graceful, not breakage: the card still renders a
    // real, non-empty 1200x630 PNG.
    const cardResponse = await request.get(`${BASE_URL}${UNMINTED_CARD}`);
    await expectCardPngContract(UNMINTED_CARD, cardResponse);
  });
});
