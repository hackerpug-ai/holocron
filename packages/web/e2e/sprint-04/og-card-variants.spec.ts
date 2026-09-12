import { mkdirSync, readdirSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";

import { type APIResponse, expect, test } from "@playwright/test";
import { OG_TOKENS } from "../../lib/og-card/tokens";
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

const FIGURES_CARD = "/d/share-e2e-figures/opengraph-image";
const PLAIN_CARD = "/d/share-e2e-plain/opengraph-image";
const UNMINTED_CARD = "/d/share-e2e-neverminted/opengraph-image";

/**
 * FIX-READ06-003-4 — the hero-stamp settle envelope. The route caches the
 * unversioned card in its route-owned `caches.default` for 60s (public
 * max-age pair), keyed on the pathname alone, so no query parameter can bust
 * it. A sanctioned blob-mutation window elsewhere in the suite (the
 * DESIGN-002 AC-3 / WEB-006 AC-4 / WEB-010 rename+restore sections on this
 * same first-figure blob) makes any render that lands INSIDE such a window
 * compose the no-hero variant — the origin's asset hop answers 404 for the
 * renamed blob — and stamp `X-Holocron-Hero: none` into the cached entry.
 * Observed live against the real stack
 * (.tmp/FIX-READ06-003-4/probe/probe-evidence.json): the in-window fill
 * stamps none, the windows' finally-block rewarm repairs the ASSET route
 * cache only — never this card entry — and a later reader inherits the
 * poisoned HIT until the 60s TTL expires. One poisoned TTL (60s) plus a
 * fresh healthy render fits in 100s, inside this test's 120s budget.
 */
const HERO_STAMP_SETTLE_MS = 100_000;
const HERO_STAMP_POLL_MS = 2_000;

const BASE_URL = (process.env.E2E_BASE_URL ?? "http://127.0.0.1:8788").replace(
  /\/+$/,
  "",
);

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

/** Decode an #rrggbb token literal into the triple the pixel probe compares. */
function hexToRgb(hex: string): [number, number, number] {
  return [
    Number.parseInt(hex.slice(1, 3), 16),
    Number.parseInt(hex.slice(3, 5), 16),
    Number.parseInt(hex.slice(5, 7), 16),
  ];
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
    // EDGE-005: the head's og:image is rooted at the absolute canonical
    // origin literal — asserted as a STRING here; the card bytes are fetched
    // at the serving base (below), which is what actually serves them.
    const pageResponse = await request.get(`${BASE_URL}/d/share-e2e-figures`);
    const html = await pageResponse.text();
    expect(
      pageResponse.status(),
      "the figures page answers 200 to a plain fetch",
    ).toBe(200);
    expect(extractOgTitle(html), "figures og:title is the locked literal").toBe(
      "Edge Inference Cost Curves",
    );
    const ogImage =
      /<meta[^>]*\bproperty=["']og:image["'][^>]*content=["']([^"']*)["']/i.exec(
        html,
      )?.[1] ?? null;
    expect(
      ogImage,
      "the asserted og:image string begins with the absolute canonical origin literal",
    ).toMatch(/^https:\/\/docs\.holocrnlib\.com\/d\//);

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
      "Usage-based billing rollout",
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

  // REDHAT CHG-004 (F-008, F-009): the hero-identity and composition oracles.
  // Before this test, nominateHeroAsset had ZERO test references and
  // resolveHero degraded silently — deleting the hero entirely kept every
  // other assertion green. The route now stamps WHICH asset it rendered
  // (x-holocron-hero) and this test pins it to the page's first body figure,
  // asserts "none" on the hero-less variants, and pixel-samples the real PNG
  // so the field is proven DARK (never white, never cover-cropped to a light
  // hero edge) at the machine level gate steps 13/16 previously judged only
  // by eye.
  test("READ03-003/hero-stamp-names-the-page-first-figure-and-the-field-renders-dark", async ({
    page,
    request,
  }) => {
    test.setTimeout(120_000);

    // The page's first body figure: the same markdown rewrite pass that emits
    // the body's img src nominates the card's hero (READ03-003/004 contract).
    const pageResponse = await request.get(`${BASE_URL}/d/share-e2e-figures`);
    const html = await pageResponse.text();
    const firstFigure =
      /src="(\/d\/share-e2e-figures\/assets\/[0-9a-f-]{36})"/.exec(html)?.[1];
    expect(
      firstFigure,
      "the figures page renders at least one body figure to nominate",
    ).toBeTruthy();

    // FIX-READ06-003-4: the stamp oracle settles over the sanctioned-window
    // transient (see HERO_STAMP_SETTLE_MS) exactly the way the canonical
    // fixture's reader-image settle tolerates in-window 404s: poll until the
    // served stamp reflects the LIVE document's first figure, re-checking the
    // full PNG contract on every attempt, and fail at the deadline naming the
    // route and the last observed stamp. A route that lost the hero
    // permanently (the REDHAT F-008 deletion scenario this oracle exists for)
    // never matches and still fails here — only a sanctioned in-window
    // poisoned fill, which bounds at the entry TTL, is absorbed.
    const expectedHeroId = firstFigure!.slice(
      "/d/share-e2e-figures/assets/".length,
    );
    const settleDeadline = Date.now() + HERO_STAMP_SETTLE_MS;
    let observedStamp: string | undefined;
    for (;;) {
      const heroResponse = await request.get(`${BASE_URL}${FIGURES_CARD}`);
      await expectCardPngContract(FIGURES_CARD, heroResponse);
      observedStamp = heroResponse.headers()["x-holocron-hero"];
      if (observedStamp === expectedHeroId) break;
      if (Date.now() > settleDeadline) {
        expect(
          observedStamp,
          `the hero card stamps the page's FIRST figure as its hero — deleting the hero from the route must fail here ` +
            `(the stamp never matched within the ${HERO_STAMP_SETTLE_MS / 1000}s settle; last observed "${observedStamp}")`,
        ).toBe(expectedHeroId);
      }
      await new Promise((resolve) => setTimeout(resolve, HERO_STAMP_POLL_MS));
    }

    // The hero-less variants stamp "none": the plain card composes without a
    // right panel, the withdrawn card without any live content at all.
    const plainResponse = await request.get(`${BASE_URL}${PLAIN_CARD}`);
    await expectCardPngContract(PLAIN_CARD, plainResponse);
    expect(
      plainResponse.headers()["x-holocron-hero"],
      "the no-hero card stamps hero=none",
    ).toBe("none");
    const withdrawnResponse = await request.get(`${BASE_URL}${UNMINTED_CARD}`);
    await expectCardPngContract(UNMINTED_CARD, withdrawnResponse);
    expect(
      withdrawnResponse.headers()["x-holocron-hero"],
      "the withdrawn card stamps hero=none",
    ).toBe("none");

    // Composition pixel probe (F-009): decode the REAL hero card PNG in the
    // browser and sample the field — every sampled pixel must be the OG
    // background (#0a0e14, dark), never white. Samples sit inside the left
    // margin and bottom corners, clear of the 4px accent bar, the title
    // block, and the hero panel. The page.goto pins a same-origin context —
    // the image path serves no CORS headers, so about:blank cannot fetch it.
    const background = hexToRgb(OG_TOKENS.colours.background);
    await page.goto("/d/share-e2e-figures");
    const sampled = await page.evaluate(async (cardUrl) => {
      const res = await fetch(cardUrl);
      const bitmap = await createImageBitmap(await res.blob());
      const canvas = document.createElement("canvas");
      canvas.width = bitmap.width;
      canvas.height = bitmap.height;
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("no 2d context");
      ctx.drawImage(bitmap, 0, 0);
      const points: Array<[number, number]> = [
        [8, 20],
        [8, Math.round(bitmap.height / 2)],
        [8, bitmap.height - 8],
        [Math.round(bitmap.width / 2), bitmap.height - 8],
        [bitmap.width - 8, bitmap.height - 8],
      ];
      return points.map(([x, y]) => [
        ...ctx.getImageData(x, y, 1, 1).data.slice(0, 3),
      ]);
    }, `${BASE_URL}${FIGURES_CARD}`);
    for (const [sample, rgb] of sampled.entries()) {
      for (const channel of [0, 1, 2]) {
        expect(
          Math.abs((rgb as number[])[channel]! - background[channel]!),
          `card pixel sample ${sample} channel ${channel} must be the dark OG background — a white/light field means the composition regressed to a light theme or a cover-crop`,
        ).toBeLessThanOrEqual(3);
      }
    }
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
      countOccurrences(html, "Edge Inference Cost Curves"),
      "the figures title leaks nowhere into the withdrawn head",
    ).toBe(0);
    expect(
      countOccurrences(html, "Usage-based billing rollout"),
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
