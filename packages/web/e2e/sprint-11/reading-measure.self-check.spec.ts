/*
 * DESIGN11-002 — the reading-measure ruler's self-check on the PUBLIC pages.
 *
 * Proves collectReadingMeasure (packages/web/e2e/fixtures/reading-measure.ts)
 * on the held default world's public reader BEFORE any operator surface is
 * measured with it: the figures page's live geometry, figure decode state and
 * chrome census (AC-1, AC-2), the long page's heading/link/character census
 * (AC-3), and the collector's refusal on the withdrawn page (AC-1 case 2).
 *
 * Target contract: the held public-pages world (`E2E_SEED_MODE=full pnpm
 * e2e:web --no-playwright --hold`), read cookie-less exactly as a stranger
 * reads it. The colour scheme comes ONLY from the context's colorScheme option.
 * The suite is collected solely by its gated chromium invocation
 * (E2E_READING_GATED=1, playwright.config.ts).
 */
import { expect, test } from "@playwright/test";

import {
  collectReadingMeasure,
  widthDivergencePct,
} from "../fixtures/reading-measure";

const DESKTOP_VIEWPORT = { width: 1440, height: 1000 };
const FIGURES_PATH = "/d/share-e2e-figures";
const LONG_PATH = "/d/share-e2e-long";
const MISSING_PATH = "/d/share-e2e-missing";
const SEEDED_FIGURE_COUNT = 5;

function requireTargetBaseUrl(): string {
  const base = process.env.E2E_BASE_URL;
  if (!base) {
    throw new Error(
      "E2E_BASE_URL is not set — this self-check measures the held public-pages world (E2E_SEED_MODE=full E2E_ORIGIN_URL=http://127.0.0.1:14112 pnpm e2e:web --no-playwright --hold), whose Worker listens on http://127.0.0.1:8788. A direct run without the held Worker is refused so the ruler can never grade a page the product did not serve.",
    );
  }
  return base.replace(/\/+$/, "");
}

test.describe("reading-measure self-check", () => {
  // Cookie-less default context; dark comes from the context option only.
  test.use({ viewport: DESKTOP_VIEWPORT, colorScheme: "dark" });

  test("reading-measure self-check share-e2e-figures", async ({ page }) => {
    const response = await page.goto(
      `${requireTargetBaseUrl()}${FIGURES_PATH}`,
      { waitUntil: "load" },
    );
    expect(
      response?.status(),
      "held Worker serves the seeded figures page",
    ).toBe(200);
    await expect(page.locator(".reading-column > .typeset")).toHaveCount(1);

    // Load every figure: scroll each one into view, then poll until all five
    // are decoded (complete with naturalWidth > 0).
    expect(await page.locator(".typeset figure").count()).toBe(
      SEEDED_FIGURE_COUNT,
    );
    for (let index = 0; index < SEEDED_FIGURE_COUNT; index += 1) {
      await page.locator(".typeset figure").nth(index).scrollIntoViewIfNeeded();
    }
    await expect
      .poll(
        async () =>
          page.evaluate(() => {
            let loaded = 0;
            for (const img of document.querySelectorAll<HTMLImageElement>(
              ".typeset figure > button > img",
            )) {
              if (img.complete && img.naturalWidth > 0) {
                loaded += 1;
              }
            }
            return loaded;
          }),
        { timeout: 30_000 },
      )
      .toBe(SEEDED_FIGURE_COUNT);

    const measure = await page.evaluate(
      collectReadingMeasure,
      ".reading-column",
    );
    console.log(
      `DESIGN11-002 reading-measure share-e2e-figures: ${JSON.stringify(measure)}`,
    );

    // AC-1 — live geometry, never constants.
    expect(measure.measureTrackPx).toBe(672);
    expect(measure.bodyParagraphWidthPx).toBe(672);
    expect(measure.figures).toBe(5);
    expect(measure.loadedFigures).toBe(5);
    expect(measure.fullBleed).toBe(1);
    expect(measure.fullBleedWidthPx[0]).toBeGreaterThan(672);
    expect(measure.assetPaths).toEqual([
      "/d/share-e2e-figures/assets",
      "/d/share-e2e-figures/assets",
      "/d/share-e2e-figures/assets",
      "/article/share-e2e-figures/assets",
      "/article/share-e2e-figures/assets",
    ]);
    expect(widthDivergencePct(672, 672)).toBe(0);
    expect(widthDivergencePct(672, 700)).toBe(4);

    // AC-2 — the chrome census is non-vacuous and exact.
    expect(measure.sweptElements).toBeGreaterThanOrEqual(50);
    expect(measure.chromeHits).toEqual([]);
    expect(measure.nonRuleBorders).toEqual([]);
    expect(measure.tints).toEqual(["PRE"]);
    expect(measure.badTints).toEqual([]);
    expect(measure.interactive).toEqual({
      headingAnchor: 5,
      figureEnlarge: 5,
      bodyLink: 1,
      other: 0,
    });
    expect(measure.badges).toBe(0);
    expect(measure.inkContrast).toBeGreaterThanOrEqual(7);

    // AC-1 case 2 — the withdrawn page refuses measurement instead of
    // reporting zeros.
    const missing = await page.goto(
      `${requireTargetBaseUrl()}${MISSING_PATH}`,
      { waitUntil: "load" },
    );
    expect(missing?.status()).toBe(404);
    await expect(page.locator("[data-public-surface]")).toContainText(
      "This document is no longer shared.",
    );
    let rejectionMessage = "";
    try {
      await page.evaluate(collectReadingMeasure, ".reading-column");
    } catch (error) {
      rejectionMessage = error instanceof Error ? error.message : String(error);
    }
    expect(rejectionMessage).toContain("no .typeset");
    console.log(
      `DESIGN11-002 reading-measure share-e2e-missing rejection: ${rejectionMessage}`,
    );
  });

  test("reading-measure self-check share-e2e-long", async ({ page }) => {
    const response = await page.goto(`${requireTargetBaseUrl()}${LONG_PATH}`, {
      waitUntil: "load",
    });
    expect(response?.status(), "held Worker serves the seeded long page").toBe(
      200,
    );
    await expect(page.locator(".reading-column > .typeset")).toHaveCount(1);

    const measure = await page.evaluate(
      collectReadingMeasure,
      ".reading-column",
    );
    console.log(
      `DESIGN11-002 reading-measure share-e2e-long: ${JSON.stringify(measure)}`,
    );

    expect(measure.interactive.headingAnchor).toBe(14);
    expect(measure.interactive.bodyLink).toBe(1);
    expect(measure.figures).toBe(0);
    expect(measure.measureTrackPx).toBe(672);
    expect(measure.charsPerLine).toBeGreaterThanOrEqual(45);
    expect(measure.charsPerLine).toBeLessThanOrEqual(75);
    expect(measure.sweptElements).toBeGreaterThanOrEqual(50);
    expect(measure.chromeHits).toEqual([]);
  });
});
