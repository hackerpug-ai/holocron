import {
  type APIRequestContext,
  expect,
  type Page,
  test,
} from "@playwright/test";

/**
 * READ02-010 — `journeys/j-cold-forward`: the locked forward-link journey,
 * owned now as a GENUINELY RED post-integration proof and quarantined from the
 * green suite by one harness flag (`--grep-invert=^journeys/` in
 * scripts/lib/e2e-web/harness.mjs). This file is the `red` side of the task's
 * red_first contract; the harness edit is the `green` side.
 *
 * The ten journey steps below are authored VERBATIM from
 * `.spec/scenarios/journeys/j-cold-forward.scenario.md`. The ONE divergence
 * from the scenario is execution ORDER: steps 1, 4 and 5 run first because
 * they are the three steps THIS sprint delivers and proves green — the legacy
 * token resolving to the Postgres title in raw HTML (step 1), the light-mode
 * surface with no horizontal scroll and no Set-Cookie (step 4), and provenance
 * present with zero gate affordances (step 5). Only then does step 2 (unfurl)
 * run, and it is the FIRST genuinely-red assertion: the public page carries no
 * `og:title` meta because UC-READ-03 (unfurl metadata) has not landed. That
 * ordering is what makes AC-5's "steps 1, 4 and 5 have passed before the
 * first failure" observable in a single linear run — Playwright aborts at the
 * first failed step, so a strictly sequential 1..10 ordering could never show
 * steps 4 and 5 passing.
 *
 * The verify command is pinned to `--project=chromium` (TC-4), so the WebKit
 * iPhone steps run under chromium with the scenario's viewport and colour
 * scheme (390x844, `colorScheme: 'light'`) and the only legal empty-context
 * form (`storageState: { cookies: [], origins: [] }`).
 *
 * Why it is SUPPOSED to fail: steps 2 and 3 need UC-READ-03 (Sprint 03);
 * step 6 needs UC-READ-04's machine-readable progress signal (Sprint 04);
 * step 9 needs UC-READ-04 (heading anchors); and step 10 needs the SHARE
 * sprint's real Library unshare toggle. A green run before those three
 * sprints land means an assertion was softened — that is a regression, not
 * progress. No `test.skip`, `test.fixme`, `test.fail`, and no inverted
 * assertion (all banned by `.spec/e2e-policy/surface.json`).
 *
 * The built Worker is served OUTSIDE Playwright (see `playwright.config.ts` —
 * no webServer block); `E2E_BASE_URL` repoints it in run commands only.
 * This spec never assigns `E2E_BASE_URL` itself.
 */

const FLOW_ID = "journeys/j-cold-forward";
const SHARE_TOKEN = "share-e2e-long";
const BASE_URL = (process.env.E2E_BASE_URL ?? "http://127.0.0.1:8788").replace(
  /\/+$/,
  "",
);
const READER_URL = `${BASE_URL}/d/${SHARE_TOKEN}`;

/** The seeded document's wire identity (documents.title, verbatim). */
const EXPECTED_TITLE = "Edge Inference Cost Curves";
/** The public publisher identity the band must carry. */
const EXPECTED_PUBLISHER = "Shared from Holocron";
/** The UTC-pinned visible date label (en-GB day-month-year). */
const EXPECTED_DATE_LABEL = "12 March 2026";
/** The seeded machine instant: noon UTC, the PLAT-005 cycle-2 amendment. */
const EXPECTED_DATETIME = "2026-03-12T12:00:00.000Z";
/**
 * The seeded citation row's source_url for share-e2e-long (mirrors
 * `E2E_LONG_FORM_CITATION_SOURCE_URL` in packages/platform/src/db/seed-e2e.ts;
 * the committed long-form fixture links it exactly once as a markdown href).
 */
const CITATION_SOURCE_URL =
  "https://example.com/e2e-long-form-edge-inference-cost-curves";

/** The phone viewport the scenario names (WebKit iPhone 14 descriptor). */
const VIEWPORT = { width: 390, height: 844 } as const;
const FOLD_PX = VIEWPORT.height;

/**
 * Cold-reader context: phone viewport, light scheme, empty storage state —
 * the only empty-context form the coldboot policy permits.
 */
test.use({
  viewport: { width: 390, height: 844 },
  colorScheme: "light",
  storageState: { cookies: [], origins: [] },
});

/** Count `<meta key="…">` elements of a given attribute kind in raw HTML. */
function countMeta(
  html: string,
  key: string,
  attribute: "property" | "name",
): number {
  const pattern = new RegExp(`<meta[^>]*\\b${attribute}=["']${key}["']`, "gi");
  return (html.match(pattern) ?? []).length;
}

/** Read the `content` of a `<meta key="…">` element, or null when absent. */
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

/**
 * WCAG relative luminance of the painted `[data-public-surface]` background.
 * The `[data-public-surface]` layout wrapper is the ONLY legal colour oracle
 * on this surface (step 4's luminance reads it, never a document root): a
 * transparent element computes against black and returns a plausible-looking
 * wrong number, so an alpha-0 background is refused by name.
 */
async function readSurfaceRelativeLuminance(page: Page): Promise<number> {
  await expect(page.locator("[data-public-surface]")).toHaveCount(1);
  const computed = await page
    .locator("[data-public-surface]")
    .evaluate((el) => getComputedStyle(el).backgroundColor);
  const match =
    /rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*(?:,\s*([\d.]+)\s*)?\)/.exec(
      computed,
    );
  if (!match) {
    throw new Error(`unparseable [data-public-surface] colour: ${computed}`);
  }
  const alpha = match[4] === undefined ? 1 : Number(match[4]);
  if (alpha === 0) {
    throw new Error(
      `surface colour guard: [data-public-surface] computes ${computed} (alpha 0) — refusing to derive a luminance from a transparent background`,
    );
  }
  const linear = (value: number): number => {
    const channel = value / 255;
    return channel <= 0.03928
      ? channel / 12.92
      : ((channel + 0.055) / 1.055) ** 2.4;
  };
  const red = Number(match[1]);
  const green = Number(match[2]);
  const blue = Number(match[3]);
  return 0.2126 * linear(red) + 0.7152 * linear(green) + 0.0722 * linear(blue);
}

/**
 * Fetch the legacy seeded URL with no JavaScript and no redirect following.
 * `maxRedirects: 0` makes any redirect surface as a 3xx status, so a 200
 * already proves the scenario's "no redirect (redirectedFrom() is null)".
 */
async function fetchRawHtml(request: APIRequestContext): Promise<{
  status: number;
  html: string;
  pathname: string;
}> {
  const response = await request.get(READER_URL, { maxRedirects: 0 });
  return {
    status: response.status(),
    html: await response.text(),
    pathname: new URL(response.url()).pathname,
  };
}

test(FLOW_ID, async ({ request, browser, page }) => {
  test.setTimeout(120_000);
  test.info().annotations.push({
    type: "scenario",
    description: "journeys/j-cold-forward",
  });

  // Raw HTML is fetched once here and shared by the unfurl steps below.
  let rawHtml = "";

  // ── Step 1 (delivered now): legacy token resolves to the Postgres title ──
  await test.step("journey step 1 — legacy token resolves to the Postgres title in raw HTML", async () => {
    const raw = await fetchRawHtml(request);
    rawHtml = raw.html;
    expect(
      raw.status,
      "the legacy /d/<token> URL answers 200 to a no-JavaScript request",
    ).toBe(200);
    expect(
      raw.pathname,
      "the request path matches the public token grammar ^/d/[A-Za-z0-9_-]+$ with no redirect",
    ).toMatch(/^\/d\/[A-Za-z0-9_-]+$/);
    expect(
      raw.html,
      "the raw HTML carries documents.title read from Postgres",
    ).toContain(EXPECTED_TITLE);
  });

  // ── Step 4 (delivered now): the light-mode surface, no scroll, no cookie ──
  await test.step("journey step 4 — light-mode surface follows the OS scheme with no horizontal scroll and no Set-Cookie", async () => {
    const response = await page.goto(`${BASE_URL}/d/share-e2e-long`, {
      waitUntil: "load",
    });
    expect(
      response?.status(),
      "the built Worker serves the seeded document to the cold reader",
    ).toBe(200);
    if (!response) {
      throw new Error("the navigation returned no response object");
    }

    // The luminance oracle is [data-public-surface], never a document root.
    const luminance = await readSurfaceRelativeLuminance(page);
    expect(
      luminance,
      `the public surface follows the OS light scheme (relative luminance ${luminance.toFixed(3)} > 0.5, not forced dark)`,
    ).toBeGreaterThan(0.5);

    const overflow = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth: document.documentElement.clientWidth,
    }));
    expect(
      overflow.scrollWidth,
      `the document has no horizontal scroll (scrollWidth=${overflow.scrollWidth}, clientWidth=${overflow.clientWidth})`,
    ).toBeLessThanOrEqual(overflow.clientWidth);

    const setCookieHeaders = (await response.headersArray()).filter(
      (header) => header.name.toLowerCase() === "set-cookie",
    );
    expect(
      setCookieHeaders,
      "the navigation response must carry zero set-cookie headers",
    ).toHaveLength(0);
  });

  // ── Step 5 (delivered now): provenance present, zero gate affordances ────
  await test.step("journey step 5 — provenance present, zero gate affordances inside the viewport", async () => {
    await expect(page.locator(".reading-title")).toHaveText(EXPECTED_TITLE);
    await expect(page.locator("[data-provenance-band]")).toHaveCount(1);

    // Title, publisher and date each sit fully inside the first viewport.
    const titleBox = await page.locator(".reading-title").boundingBox();
    const publisherBox = await page
      .locator("[data-provenance-band]")
      .getByText(EXPECTED_PUBLISHER, { exact: false })
      .boundingBox();
    const dateBox = await page.locator("time[datetime]").boundingBox();
    expect(
      titleBox && titleBox.y + titleBox.height,
      `the title's bottom edge is inside the ${FOLD_PX}px first screen`,
    ).toBeLessThanOrEqual(FOLD_PX);
    expect(
      publisherBox && publisherBox.y + publisherBox.height,
      `the publisher line's bottom edge is inside the ${FOLD_PX}px first screen`,
    ).toBeLessThanOrEqual(FOLD_PX);
    expect(
      dateBox && dateBox.y + dateBox.height,
      `the date's bottom edge is inside the ${FOLD_PX}px first screen`,
    ).toBeLessThanOrEqual(FOLD_PX);

    await expect(page.locator("time[datetime]")).toHaveText(
      EXPECTED_DATE_LABEL,
    );
    await expect(page.locator("time[datetime]")).toHaveAttribute(
      "datetime",
      EXPECTED_DATETIME,
    );

    // Zero gate affordances: sign-in, cookie banner, interstitial, dialog.
    const gateCounts = await page.evaluate(() => ({
      signIn: Array.from(document.querySelectorAll("a")).filter((anchor) =>
        /sign ?in/i.test(anchor.textContent ?? ""),
      ).length,
      cookieBanner: document.querySelectorAll(
        '[class*="cookie-banner"], [id*="cookie-banner"]',
      ).length,
      appInterstitial: document.querySelectorAll(
        '[class*="app-interstitial"], [id*="app-interstitial"]',
      ).length,
      dialog: document.querySelectorAll('[role="dialog"]').length,
    }));
    expect(
      gateCounts.signIn,
      "zero sign-in anchors on the cold reader's first screen",
    ).toBe(0);
    expect(gateCounts.cookieBanner, "zero cookie-banner elements").toBe(0);
    expect(gateCounts.appInterstitial, "zero app-interstitial elements").toBe(
      0,
    );
    expect(gateCounts.dialog, "zero dialog elements").toBe(0);
  });

  // ── Step 2 (the first genuinely-red assertion): unfurl metadata ─────────
  await test.step("journey step 2 — unfurl metadata (UC-READ-03, unbuilt)", async () => {
    // The public page renders no og:* meta today. This is the proof: the
    // first failure names UC-READ-03 rather than a fixture or config error.
    const ogTitleCount = countMeta(rawHtml, "og:title", "property");
    expect(
      ogTitleCount,
      "UC-READ-03 (Sprint 03 unfurl metadata) is unbuilt: the raw HTML carries zero og:title meta elements",
    ).toBe(1);

    const ogTitle = extractMetaContent(rawHtml, "og:title", "property");
    expect(
      ogTitle,
      "UC-READ-03 (Sprint 03): og:title equals documents.title from Postgres",
    ).toBe(EXPECTED_TITLE);

    const ogDescription =
      extractMetaContent(rawHtml, "og:description", "property") ?? "";
    expect(
      ogDescription.length,
      "UC-READ-03 (Sprint 03): og:description is non-empty",
    ).toBeGreaterThan(0);
    const firstParagraph = (
      await page.locator(".typeset p").first().innerText()
    )
      .replace(/\s+/g, " ")
      .trim();
    expect(
      firstParagraph.startsWith(ogDescription),
      "UC-READ-03 (Sprint 03): og:description is a prefix of the first paragraph",
    ).toBe(true);

    expect(
      countMeta(rawHtml, "twitter:card", "name"),
      "UC-READ-03 (Sprint 03): twitter:card is present",
    ).toBe(1);

    const ogImage = extractMetaContent(rawHtml, "og:image", "property");
    expect(ogImage, "UC-READ-03 (Sprint 03): og:image is present").toBeTruthy();
    expect(
      new URL(ogImage ?? "about:blank").protocol,
      "UC-READ-03 (Sprint 03): og:image is an absolute URL",
    ).toMatch(/^https?:/);
  });

  // ── Step 3 (unreached until UC-READ-03): the og:image resolves ──────────
  await test.step("journey step 3 — the og:image URL resolves (UC-READ-03, unbuilt)", async () => {
    const ogImage = extractMetaContent(rawHtml, "og:image", "property");
    expect(
      ogImage,
      "UC-READ-03 (Sprint 03): og:image is present before it can be fetched",
    ).toBeTruthy();
    const imageResponse = await request.get(ogImage ?? "about:blank");
    expect(imageResponse.status(), "the og:image URL answers 200").toBe(200);
    expect(
      imageResponse.headers()["content-type"] ?? "",
      "the og:image response carries an image/* content type",
    ).toMatch(/^image\//);
    expect(
      Number(imageResponse.headers()["content-length"] ?? 0),
      "the og:image response carries a non-zero content-length",
    ).toBeGreaterThan(0);
  });

  // ── Step 6 (unreached until UC-READ-04's progress signal): figures + rail ─
  await test.step("journey step 6 — figures decode and the progress rail reports (UC-READ-04 progress signal, unbuilt)", async () => {
    await page.evaluate(() =>
      window.scrollTo(0, document.documentElement.scrollHeight),
    );
    const images = await page.locator(".typeset img").evaluateAll((els) =>
      els.map((el) => ({
        naturalWidth: (el as HTMLImageElement).naturalWidth,
        src: (el as HTMLImageElement).src,
      })),
    );
    for (const image of images) {
      expect(
        image.naturalWidth,
        "every figure decodes with naturalWidth > 0",
      ).toBeGreaterThan(0);
    }
    const documentLocal = images.filter((image) =>
      /\/d\/share-e2e-long\/assets\//.test(image.src),
    );
    expect(
      documentLocal.length,
      "the document carries at least one document-local figure",
    ).toBeGreaterThan(0);
    for (const local of documentLocal) {
      expect(
        new URL(local.src).pathname,
        "the document-local figure src matches ^/d/<token>/assets/",
      ).toMatch(/^\/d\/share-e2e-long\/assets\//);
    }

    // The progress rail's data-progress is a machine-readable signal that
    // UC-READ-04 has not yet produced (ReadingProgressRail is a pure CSS
    // scroll-timeline fill with no data attribute).
    const railTop = await page.locator("[data-progress]").count();
    expect(
      railTop,
      "UC-READ-04 (Sprint 04): the progress rail exposes a data-progress attribute",
    ).toBeGreaterThan(0);
    const progress = await page
      .locator("[data-progress]")
      .evaluateAll((els) =>
        els.map((el) => Number(el.getAttribute("data-progress"))),
      );
    expect(
      Math.min(...progress),
      "UC-READ-04 (Sprint 04): data-progress <= 0.02 at the top",
    ).toBeLessThanOrEqual(0.02);
    expect(
      Math.max(...progress),
      "UC-READ-04 (Sprint 04): data-progress >= 0.98 at the bottom",
    ).toBeGreaterThanOrEqual(0.98);
  });

  // ── Step 7 (unreached): tap the dense chart to enlarge ──────────────────
  await test.step("journey step 7 — tap the dense chart to enlarge past the measure (UC-READ-05)", async () => {
    const figure = page.locator("figure").first();
    await expect(
      figure,
      "UC-READ-05: the document carries at least one figure",
    ).toHaveCount(1);
    const readingColumnWidth =
      (await page.locator(".reading-column").boundingBox())?.width ?? 0;
    await figure.locator("button[popovertarget]").click();
    const lightbox = page.locator("figure [popover] img").first();
    await expect(
      lightbox,
      "UC-READ-05: the lightbox image renders",
    ).toHaveCount(1);
    const lightboxWidth = await lightbox.evaluate(
      (el) => el.getBoundingClientRect().width,
    );
    expect(
      lightboxWidth,
      "UC-READ-05: the enlarged image is strictly wider than the reading column",
    ).toBeGreaterThan(readingColumnWidth);
    await page.keyboard.press("Escape");
    await expect(
      page.locator("figure [popover]:popover-open"),
      "UC-READ-05: the lightbox closes on dismiss",
    ).toHaveCount(0);
  });

  // ── Step 8 (unreached): follow a citation to its source ─────────────────
  await test.step("journey step 8 — follow a citation from a claim to its source (UC-READ-06)", async () => {
    await expect(
      page.locator(`a[href="${CITATION_SOURCE_URL}"]`),
      "UC-READ-06: the citation anchor's href equals the seeded citation row's source_url",
    ).toHaveCount(1);
  });

  // ── Step 9 (unreached until UC-READ-04): copy a heading anchor ───────────
  await test.step("journey step 9 — copy a heading anchor and reopen it cold (UC-READ-04)", async () => {
    const firstHeading = page.locator("h2").first();
    await expect(
      firstHeading,
      "UC-READ-04 (Sprint 04): the reading grid carries an h2 with a server-rendered id",
    ).toHaveCount(1);
    const slug = await firstHeading.getAttribute("id");
    expect(
      slug,
      "UC-READ-04 (Sprint 04): the heading has a non-empty id",
    ).toBeTruthy();
    const anchorUrl = `${READER_URL}#${slug}`;
    const headingAnchor = page.locator("h2 a[href^='#']").first();
    await expect(
      headingAnchor,
      "UC-READ-04 (Sprint 04): the heading carries its anchor affordance",
    ).toHaveCount(1);
    await headingAnchor.click();
    expect(
      page.url(),
      "UC-READ-04 (Sprint 04): the anchor link resolves to the canonical share URL with the section slug",
    ).toBe(anchorUrl);

    const freshContext = await browser.newContext({
      storageState: { cookies: [], origins: [] },
    });
    try {
      const freshPage = await freshContext.newPage();
      await freshPage.goto(anchorUrl, { waitUntil: "load" });
      expect(
        await freshPage.evaluate(() => window.location.hash),
        "UC-READ-04 (Sprint 04): the fresh load lands on the section slug",
      ).toBe(`#${slug}`);
      const headingTop = await freshPage
        .locator(`h2#${slug}`)
        .evaluate((el) => el.getBoundingClientRect().top);
      expect(
        headingTop,
        "UC-READ-04 (Sprint 04): the heading's top edge is within the viewport on the cold anchor load",
      ).toBeLessThanOrEqual(FOLD_PX);
    } finally {
      await freshContext.close();
    }
  });

  // ── Step 10 (unreached until the SHARE sprint): operator unshares ───────
  await test.step("journey step 10 — operator unshares via the Library toggle, the saved anchor answers 404 (SHARE sprint)", async () => {
    // The Library toggle's shell data is a documented TODO (getShellData has
    // no tRPC router yet), so the real unshare cannot be driven today. The
    // withdrawal half is asserted against the saved anchor URL.
    const freshContext = await browser.newContext({
      storageState: { cookies: [], origins: [] },
    });
    try {
      const freshPage = await freshContext.newPage();
      const response = await freshPage.goto(READER_URL, {
        waitUntil: "load",
      });
      expect(
        response?.status(),
        "SHARE sprint: the withdrawn anchor answers 404",
      ).toBe(404);
      await expect(
        freshPage.getByText(/withdrawn|no longer available/i),
        "SHARE sprint: the withdrawn element is present",
      ).toHaveCount(1);
      const signInCount = await freshPage.evaluate(
        () =>
          Array.from(document.querySelectorAll("a")).filter((anchor) =>
            /sign ?in/i.test(anchor.textContent ?? ""),
          ).length,
      );
      expect(
        signInCount,
        "SHARE sprint: zero sign-in affordances on the withdrawn page",
      ).toBe(0);
    } finally {
      await freshContext.close();
    }
  });
});
