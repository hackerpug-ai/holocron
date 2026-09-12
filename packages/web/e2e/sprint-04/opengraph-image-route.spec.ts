import { expect, test } from "@playwright/test";

/**
 * READ03-004 — the `/d/[token]/opengraph-image` route handler: composed
 * 1200x630 card, route-owned immutable cache + `x-holocron-cache` stamp,
 * ungated by construction.
 *
 * This lane proves the ROUTE contract on top of READ03-001's head (the
 * versioned `og:image` URL) and READ03-003's composition (the three card
 * variants): the figures document serves the hero card, the figure-less
 * document serves a byte-distinct no-hero card, the never-minted token
 * serves the withdrawn-neutral card (never 500, never a title), the versioned
 * URL is immutable while `/d/[token]` keeps its 60s posture, the cache stamp
 * flips MISS to HIT on a novel key, and a stopped origin collapses to a
 * no-store 502 with no stamp.
 *
 * The built vinext Worker is served OUTSIDE Playwright on E2E_BASE_URL (see
 * `playwright.config.ts` — no webServer block), backed by the real Hono
 * origin on E2E_ORIGIN_URL and real Postgres. Nothing here intercepts or
 * stubs a response; every assertion reads the real bytes the route serves.
 *
 * The origin-outage test below is fail-closed by design: it answers a named
 * remedy (stop the origin) when the origin is HEALTHY, because a 502 can only
 * be observed against a stopped origin. Run it separately with the origin
 * stopped (TC-9/TC-12):
 *   (stop the platform origin) &&
 *   pnpm --filter @holocron/web exec playwright test \
 *     packages/web/e2e/sprint-04/opengraph-image-route.spec.ts \
 *     --project=chromium --grep "origin outage" ; (restart the origin)
 */

const BASE_URL = (process.env.E2E_BASE_URL ?? "http://127.0.0.1:8788").replace(
  /\/+$/,
  "",
);
const ORIGIN_URL = (
  process.env.E2E_ORIGIN_URL ?? "http://127.0.0.1:4111"
).replace(/\/+$/, "");

/**
 * The canonical public origin the head advertises (EDGE-005): the managed
 * harness binds `PUBLIC_DOCS_ORIGIN=https://docs.holocrnlib.com`, so the
 * head's og:image names this absolute literal. The serving Worker is what
 * actually answers it, so every head-derived fetch is re-rooted onto
 * BASE_URL — path and query preserved byte-for-byte, only the origin swaps.
 */
const CANONICAL_ORIGIN = "https://docs.holocrnlib.com";

function servingUrl(absoluteUrl: string): string {
  const parsed = new URL(absoluteUrl);
  return `${BASE_URL}${parsed.pathname}${parsed.search}`;
}

const SLACKBOT_UA =
  "Slackbot-LinkExpanding 1.0 (+https://api.slack.com/robots)";

// REDHAT CHG-002: the advertised immutable TTL is bounded to 24h (F-003 — a
// card cached while a document was live must not serve for a year after
// revocation); the ?v= key itself rotates on every mutation (CHG-001).
const IMMUTABLE_CACHE_CONTROL = "public, max-age=86400, immutable";
const IMMUTABLE_CDN_CACHE_CONTROL = "max-age=86400";
const PUBLIC_CACHE_CONTROL = "public, max-age=60, s-maxage=60";
const PUBLIC_CDN_CACHE_CONTROL = "max-age=60";

/** The 8-byte PNG signature every card body must begin with. */
const PNG_SIGNATURE = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
]);

/** Read the `content` of a `<meta property="…">` element, or null when absent. */
function extractMetaContent(
  html: string,
  key: string,
  attribute: "property" | "name",
): string | null {
  const pattern = new RegExp(
    `<meta[^>]*\\b${attribute}=["']${key}["'][^>]*content=["']([^"']*)["']`,
    "i",
  );
  const match = pattern.exec(html);
  return match ? (match[1] ?? null) : null;
}

/** Read the IHDR width/height from a PNG body (big-endian at offsets 16/20). */
function pngDimensions(body: Buffer): { width: number; height: number } {
  return { width: body.readUInt32BE(16), height: body.readUInt32BE(20) };
}

/** The full PNG contract for a card response body, decoded from the real bytes. */
function expectCardPngContract(route: string, body: Buffer): void {
  expect(body.length, `${route} body must exceed 1000 bytes`).toBeGreaterThan(
    1000,
  );
  expect(
    body.subarray(0, 8).equals(PNG_SIGNATURE),
    `${route} body must begin with the 8-byte PNG signature`,
  ).toBe(true);
  const { width, height } = pngDimensions(body);
  expect(width, `${route} IHDR width must be exactly 1200`).toBe(1200);
  expect(height, `${route} IHDR height must be exactly 630`).toBe(630);
}

test.describe("READ03-004 opengraph-image route", () => {
  test("READ03-004 share-e2e-figures versioned opengraph-image serves the composed 1200x630 hero card", async ({
    page,
    request,
  }) => {
    test.setTimeout(120_000);

    // The page advertises the versioned composed card URL and the derived
    // title (the same source the card renders).
    const pageResponse = await request.get(`${BASE_URL}/d/share-e2e-figures`, {
      headers: { "user-agent": SLACKBOT_UA },
      maxRedirects: 0,
    });
    expect(pageResponse.status(), "the figures page answers 200").toBe(200);
    const html = await pageResponse.text();
    const ogImage = extractMetaContent(html, "og:image", "property");
    const ogTitle = extractMetaContent(html, "og:title", "property");
    expect(
      ogTitle,
      "og:title is the locked literal (Edge Inference Cost Curves)",
    ).toBe("Edge Inference Cost Curves");
    expect(ogImage, "og:image is present").toBeTruthy();
    const ogImageUrl = new URL(ogImage as string);
    expect(
      ogImageUrl.origin,
      "og:image is rooted at the absolute canonical origin literal",
    ).toBe(CANONICAL_ORIGIN);
    expect(
      ogImageUrl.pathname,
      "og:image names the composed card route, never a raw /assets/ address",
    ).toBe("/d/share-e2e-figures/opengraph-image");
    expect(
      ogImageUrl.searchParams.has("v"),
      "og:image is versioned with the ?v= key",
    ).toBe(true);

    // Fetch the real card bytes and decode the PNG geometry from them — at
    // the serving base (EDGE-005: the head names the canonical literal).
    const cardResponse = await request.get(servingUrl(ogImage as string));
    expect(cardResponse.status(), "the versioned card answers 200").toBe(200);
    expect(
      cardResponse.headers()["content-type"] ?? "",
      "the versioned card serves image/png",
    ).toMatch(/^image\/png/);
    const cardBody = Buffer.from(await cardResponse.body());
    expectCardPngContract("/d/share-e2e-figures/opengraph-image", cardBody);

    // Cross-check the SAME bytes in Chromium: the browser decodes them at
    // naturalWidth 1200 / naturalHeight 630.
    await page.goto(servingUrl(ogImage as string));
    const natural = await page.evaluate(() => {
      const img = document.querySelector("img");
      return img
        ? { width: img.naturalWidth, height: img.naturalHeight }
        : null;
    });
    expect(
      natural,
      "Chromium decodes the card bytes at naturalWidth 1200 / naturalHeight 630",
    ).toEqual({ width: 1200, height: 630 });
  });

  test("READ03-004 share-e2e-plain no-figure card is distinct and never the figures card", async ({
    request,
  }) => {
    test.setTimeout(120_000);

    const plainResponse = await request.get(
      `${BASE_URL}/d/share-e2e-plain/opengraph-image`,
    );
    expect(plainResponse.status(), "the plain card answers 200").toBe(200);
    const plainCard = Buffer.from(await plainResponse.body());
    expectCardPngContract("/d/share-e2e-plain/opengraph-image", plainCard);

    const heroResponse = await request.get(
      `${BASE_URL}/d/share-e2e-figures/opengraph-image`,
    );
    expect(heroResponse.status(), "the figures card answers 200").toBe(200);
    const heroCard = Buffer.from(await heroResponse.body());

    // CARDS-DIFFER: variant selection is document-derived — one static
    // site-wide image would compare byte-equal here.
    expect(
      Buffer.compare(plainCard, heroCard),
      "the no-hero card differs byte-for-byte from the hero card (CARDS-DIFFER)",
    ).not.toBe(0);
  });

  test("READ03-004 cache posture is route-owned and identity-free", async ({
    request,
  }) => {
    test.setTimeout(120_000);

    // The versioned URL advertised by the head.
    const pageResponse = await request.get(`${BASE_URL}/d/share-e2e-figures`, {
      headers: { "user-agent": SLACKBOT_UA },
      maxRedirects: 0,
    });
    const html = await pageResponse.text();
    const versionedUrl = extractMetaContent(
      html,
      "og:image",
      "property",
    ) as string;

    // Versioned → immutable pair, zero set-cookie, zero vary, a cache stamp
    // (fetched at the serving base — EDGE-005 re-rooting).
    const versioned = await request.get(servingUrl(versionedUrl));
    const vHeaders = versioned.headers();
    expect(
      vHeaders["cache-control"],
      "versioned card carries the exact immutable cache-control",
    ).toBe(IMMUTABLE_CACHE_CONTROL);
    expect(
      vHeaders["cloudflare-cdn-cache-control"],
      "versioned card carries the exact immutable CDN cache-control",
    ).toBe(IMMUTABLE_CDN_CACHE_CONTROL);
    expect(
      vHeaders["set-cookie"],
      "versioned card is identity-free (zero set-cookie)",
    ).toBeUndefined();
    expect(
      vHeaders.vary,
      "versioned card is identity-free (zero vary)",
    ).toBeUndefined();
    expect(
      vHeaders["x-holocron-cache"],
      "versioned card stamps x-holocron-cache MISS or HIT",
    ).toMatch(/^(MISS|HIT)$/);

    // Unversioned → the 60s pair, same identity-free posture.
    const unversioned = await request.get(
      `${BASE_URL}/d/share-e2e-figures/opengraph-image`,
    );
    const uHeaders = unversioned.headers();
    expect(
      uHeaders["cache-control"],
      "unversioned card carries the exact 60s cache-control",
    ).toBe(PUBLIC_CACHE_CONTROL);
    expect(
      uHeaders["cloudflare-cdn-cache-control"],
      "unversioned card carries the exact 60s CDN cache-control",
    ).toBe(PUBLIC_CDN_CACHE_CONTROL);
    expect(
      uHeaders["set-cookie"],
      "unversioned card is identity-free (zero set-cookie)",
    ).toBeUndefined();
    expect(
      uHeaders.vary,
      "unversioned card is identity-free (zero vary)",
    ).toBeUndefined();

    // REDHAT CHG-010: a client-supplied ?v can no longer mint a cache key —
    // the version component is derived SERVER-side, so two fetches carrying
    // DIFFERENT ?v values resolve to ONE entry. The discriminator: the repeat
    // (different ?v!) stamps HIT — under the old client-keyed design it would
    // have been a guaranteed MISS on a fresh key. The first fetch may be MISS
    // or HIT (parallel spec files may have filled the one true key already);
    // the cold-MISS negative control itself is gate step 12's documented
    // purge-cycle observation, not this warm-world assertion.
    const nonce = `${Date.now()}-${Math.random().toString(16).slice(2)}`;
    const first = await request.get(
      `${BASE_URL}/d/share-e2e-plain/opengraph-image?v=novel-a-${nonce}`,
    );
    expect(
      first.headers()["x-holocron-cache"],
      "the plain card stamps a cache state (MISS|HIT)",
    ).toMatch(/^(MISS|HIT)$/);
    const second = await request.get(
      `${BASE_URL}/d/share-e2e-plain/opengraph-image?v=novel-b-${nonce}`,
    );
    expect(
      second.headers()["x-holocron-cache"],
      "a DIFFERENT client ?v stamps HIT on the same entry — the client cannot mint cache keys (CHG-010)",
    ).toBe("HIT");

    // The purge-cycle cold MISS — a person stops the Worker, purges the local
    // wrangler cache state, restarts, and the first card fetch stamps MISS — is
    // human gate step 12's observation, deliberately not performed here: the
    // governed coldboot policy forbids a cache purge inside test sources.

    // Withdrawn/never-minted forces the 60s pair even with ?v= present — an
    // immutable withdrawn response could pin a stale title card for a year.
    const withdrawnVersioned = await request.get(
      `${BASE_URL}/d/share-e2e-neverminted/opengraph-image?v=whatever`,
    );
    expect(
      withdrawnVersioned.headers()["cache-control"],
      "withdrawn card keeps the 60s pair even with ?v= present",
    ).toBe(PUBLIC_CACHE_CONTROL);
  });

  test("READ03-004 the image route is ungated by construction", async ({
    request,
  }) => {
    test.setTimeout(120_000);

    const pageResponse = await request.get(`${BASE_URL}/d/share-e2e-figures`, {
      headers: { "user-agent": SLACKBOT_UA },
      maxRedirects: 0,
    });
    const html = await pageResponse.text();
    const versionedUrl = extractMetaContent(
      html,
      "og:image",
      "property",
    ) as string;

    // The page still carries its untouched 60s posture.
    const pageHeaders = pageResponse.headers();
    expect(
      pageHeaders["cache-control"],
      "the page keeps its 60s cache-control",
    ).toBe(PUBLIC_CACHE_CONTROL);

    // The versioned image never carries the 60s pair (fetched at the serving
    // base — EDGE-005 re-rooting).
    const imageResponse = await request.get(servingUrl(versionedUrl));
    const imageHeaders = imageResponse.headers();
    expect(
      imageHeaders["cache-control"],
      "the versioned image never carries max-age=60",
    ).not.toContain("max-age=60");
    expect(
      imageHeaders["cache-control"],
      "the versioned image carries the immutable pair",
    ).toBe(IMMUTABLE_CACHE_CONTROL);
    expect(
      imageHeaders["cloudflare-cdn-cache-control"],
      "the versioned image CDN control is immutable, not 60s",
    ).toBe(IMMUTABLE_CDN_CACHE_CONTROL);
  });

  test("READ03-004 never-minted and hostile tokens answer calm never 500 never leaking a title", async ({
    request,
  }) => {
    test.setTimeout(120_000);

    // Never-minted token: a grammar-valid token with no document row answers
    // 200 (withdrawn-neutral card) or 404 — never 500, never a title.
    const unminted = await request.get(
      `${BASE_URL}/d/share-e2e-neverminted/opengraph-image`,
    );
    const unmintedStatus = unminted.status();
    expect(
      unmintedStatus === 200 || unmintedStatus === 404,
      "never-minted card answers 200-neutral or 404, never 500",
    ).toBe(true);
    expect(unmintedStatus, "never-minted card never 500").not.toBe(500);
    const unmintedBody = Buffer.from(await unminted.body());
    const unmintedText = unmintedBody.toString("utf8");
    expect(
      unmintedText.includes("Edge Inference Cost Curves") ||
        unmintedText.includes("Usage-based billing rollout"),
      "the never-minted card leaks neither seeded title",
    ).toBe(false);

    // Grammar-invalid token: cacheable empty 404 under the 60s pair (the
    // sibling asset route's notShared branch).
    const hostile = await request.get(
      `${BASE_URL}/d/not%20a%20token/opengraph-image`,
    );
    expect(hostile.status(), "grammar-invalid token answers 404").toBe(404);
    expect(
      hostile.headers()["cache-control"],
      "grammar-invalid token carries the 60s pair",
    ).toBe(PUBLIC_CACHE_CONTROL);
  });

  test("READ03-004 origin outage answers no-store 502 with no cache stamp", async ({
    request,
  }) => {
    test.setTimeout(120_000);

    // Fail-closed: a 502 can only be observed against a stopped origin. When
    // the origin is healthy this test refuses to fabricate an outage and
    // instead names the exact remedy.
    let originHealthy = true;
    try {
      const probe = await fetch(`${ORIGIN_URL}/article/share-e2e-figures`, {
        headers: { accept: "application/json" },
        signal: AbortSignal.timeout(3_000),
      });
      originHealthy = probe.status === 200;
    } catch {
      originHealthy = false;
    }

    if (originHealthy) {
      throw new Error(
        "the platform origin is healthy on " +
          `${ORIGIN_URL} — stop it (bun packages/platform/src/index.ts) ` +
          "before running the origin-outage grep; a 502 no-store can only be " +
          "observed against a stopped origin (fail-closed, no fabricated outage)",
      );
    }

    const response = await request.get(
      `${BASE_URL}/d/share-e2e-figures/opengraph-image?v=outage`,
    );
    expect(response.status(), "stopped origin answers 502").toBe(502);
    const headers = response.headers();
    expect(
      headers["cache-control"],
      "stopped origin answers cache-control exactly no-store",
    ).toBe("no-store");
    expect(
      headers["x-holocron-cache"],
      "stopped origin stamps no x-holocron-cache (never participated)",
    ).toBeUndefined();
    const body = Buffer.from(await response.body());
    expect(
      body.toString("utf8").includes("Edge Inference Cost Curves"),
      "stopped origin leaks no title",
    ).toBe(false);
  });
});
