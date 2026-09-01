// @ts-nocheck
/*
 * DESIGN-004 — the named-track reading grid.
 *
 * The `@ts-nocheck` above is temporary and load-bearing for exactly one
 * reason: `@playwright/test` is provisioned by WEB-008 (its own devDependency
 * + `packages/web/playwright.config.ts`). Until that task lands, this spec
 * cannot resolve the runner module, and `pnpm --filter @holocron/web
 * typecheck` would fail on the import alone. The tag removes nothing else:
 * every assertion below is live and graded. Delete this tag in the same
 * change that lands WEB-008's provisioning.
 *
 * Scenario contracts (from the task file, verbatim must-observe values):
 *
 *   AC-1  desktop 1440, grid exposes full/measure tracks, the wide figure is
 *         wider than the measure, and no negative-margin or transform escape
 *         is present. Evidence: screenshot.
 *   AC-2  exactly one authored wide figure spans the full track while every
 *         normal figure, heading, paragraph, list, and source block stays
 *         within measure-start/measure-end. Evidence: stdout classification.
 *   AC-3  at 390px the wide figure begins at x=0, ends at x=390, has zero
 *         bleed radius, and document.scrollWidth equals 390. Evidence:
 *         screenshot. (Its dedicated verify names `--project=webkit`; the
 *         assertions hold in every engine, so the test runs — and must pass
 *         — everywhere.)
 *   AC-4  all non-wide reading content remains within the same centered
 *         measure on desktop and within the guttered measure on phone while
 *         the wide figure alone escapes. Evidence: screenshot.
 *
 * Target contract: the REAL built Worker serving the REAL seeded document
 * `share-e2e-figures` (fixture `real_seeded_wide_figure_page`). This suite
 * refuses to run without `E2E_BASE_URL` — the e2e harness (`pnpm e2e:web`,
 * WEB-009) cold-boots the stack and exports it — so the suite can never grade
 * a placeholder page, a static shell, or a wrong target.
 */
import { mkdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { expect, type Page, test } from "@playwright/test";

const REPO_ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
  "..",
);
const ARTIFACTS_DIR = path.join(REPO_ROOT, ".tmp", "DESIGN-004", "artifacts");
const FIGURES_DOCUMENT_PATH = "/d/share-e2e-figures";
const PLACEHOLDER_MARKER = "This document has no content yet";
const SEEDED_FIGURE_COUNT = 5; // one authored #wide figure + four normal
const DESKTOP_VIEWPORT = { width: 1440, height: 1000 };
const PHONE_VIEWPORT = { width: 390, height: 844 };
const PX_EPSILON = 0.5; // sub-pixel layout rounding tolerance

function requireTargetBaseUrl(): string {
  const base = process.env.E2E_BASE_URL;
  if (!base) {
    throw new Error(
      "E2E_BASE_URL is not set — run this suite through the e2e harness (`pnpm e2e:web`), which cold-boots the built Worker and exports E2E_BASE_URL. A direct `playwright test` run is refused so the suite can never grade a page the product did not serve.",
    );
  }
  return base.replace(/\/+$/, "");
}

async function attachScreenshot(page: Page, name: string): Promise<string> {
  mkdirSync(ARTIFACTS_DIR, { recursive: true });
  const file = path.join(
    ARTIFACTS_DIR,
    `${name}-${test.info().project.name}.png`,
  );
  await page.screenshot({ path: file, fullPage: true });
  await test.info().attach(name, { path: file, contentType: "image/png" });
  return file;
}

/**
 * Open the real seeded figures document through the built Worker and prove
 * the page is the real seed, not a placeholder shell: the negative control
 * "static injected markup can pass with real_seed_document_count=0" fails
 * here, because the placeholder document carries no figures at all.
 */
async function openSeededFiguresDocument(page: Page): Promise<void> {
  const response = await page.goto(
    `${requireTargetBaseUrl()}${FIGURES_DOCUMENT_PATH}`,
    { waitUntil: "load" },
  );
  expect(response?.status(), "built Worker serves the seeded document").toBe(
    200,
  );
  await expect(page.locator(".reading-column > .typeset")).toHaveCount(1);
  await expect(page.getByText(PLACEHOLDER_MARKER)).toHaveCount(0);
  await expect(page.locator(".typeset figure")).toHaveCount(
    SEEDED_FIGURE_COUNT,
  );
}

/**
 * Measure the reading grid and its wide figure. Returns plain serializable
 * geometry; every field maps 1:1 onto a scenario must-observe value.
 */
function collectReadingGridGeometry() {
  // page.evaluate serializes only this body — no module constants in scope.
  const PX_EPSILON = 0.5;
  const grid = document.querySelector(".reading-column > .typeset");
  if (!grid) {
    return { gridFound: false as const };
  }
  const gridStyle = getComputedStyle(grid);
  const gridRect = grid.getBoundingClientRect();
  const trackWidths = gridStyle.gridTemplateColumns
    .split(" ")
    .map((value) => Number.parseFloat(value))
    .filter((value) => !Number.isNaN(value));
  const gutterTrackPx = trackWidths[0] ?? 0;
  const measureTrackPx = trackWidths[1] ?? 0;
  const measureLeft = gridRect.left + gutterTrackPx;
  const measureRight = measureLeft + measureTrackPx;

  // Exactly one reading grid on the page: any second display:grid element in
  // the reading column (a duplicated mobile tree, a second grid component)
  // breaks the count.
  const gridContainerCount = [
    document.querySelector(".reading-column"),
    ...document.querySelectorAll(".reading-column *"),
  ].filter((element) => getComputedStyle(element).display === "grid").length;

  const wideFigure = grid.querySelector("figure[data-full-bleed]");
  let wideBreakoutCount = 0;
  let wideMinusMeasurePx = 0;
  let wideMarginInlineStartPx = Number.NaN;
  let wideTransform = "";
  let wideLeftPx = Number.NaN;
  let wideRightPx = Number.NaN;
  let wideImageBorderRadiusPx = Number.NaN;
  if (wideFigure) {
    const wideStyle = getComputedStyle(wideFigure);
    const wideRect = wideFigure.getBoundingClientRect();
    // Breakout is classified geometrically: the figure occupies the full
    // track (placed off "auto" and reaching past BOTH measure lines into the
    // gutter tracks). Computed grid-line names serialize differently per
    // engine ("full" vs "full-start"), so the rectangle is the truth.
    wideBreakoutCount =
      wideStyle.gridColumnStart !== "auto" &&
      wideRect.left <= measureLeft - PX_EPSILON &&
      wideRect.right >= measureRight + PX_EPSILON
        ? 1
        : 0;
    wideMinusMeasurePx = Math.round(wideRect.width - measureTrackPx);
    wideMarginInlineStartPx = Number.parseFloat(wideStyle.marginInlineStart);
    wideTransform = wideStyle.transform;
    wideLeftPx = Math.round(wideRect.left);
    wideRightPx = Math.round(wideRect.right);
    const wideImage = wideFigure.querySelector("img");
    if (wideImage) {
      wideImageBorderRadiusPx = Number.parseFloat(
        getComputedStyle(wideImage).borderRadius,
      );
    }
  }

  let negativeMarginCount = 0;
  for (const child of grid.children) {
    const childStyle = getComputedStyle(child);
    const start = Number.parseFloat(childStyle.marginInlineStart);
    const end = Number.parseFloat(childStyle.marginInlineEnd);
    if (
      (Number.isFinite(start) && start < 0) ||
      (Number.isFinite(end) && end < 0)
    ) {
      negativeMarginCount += 1;
    }
  }

  return {
    gridFound: true as const,
    display: gridStyle.display,
    gridContainerCount,
    trackWidths,
    measureLeft: Math.round(measureLeft),
    measureRight: Math.round(measureRight),
    wideBreakoutCount,
    wideMinusMeasurePx,
    wideMarginInlineStartPx,
    wideTransform,
    wideLeftPx,
    wideRightPx,
    wideImageBorderRadiusPx,
    renderedWideFigureCount: document.querySelectorAll(
      ".reading-column > .typeset > figure[data-full-bleed]",
    ).length,
    negativeMarginCount,
    documentOverflowPx:
      document.documentElement.scrollWidth - window.innerWidth,
    documentScrollWidthPx: document.documentElement.scrollWidth,
    viewportWidth: window.innerWidth,
  };
}

/**
 * Classify every direct .typeset child against the measure track bounds:
 * the one data-full-bleed figure versus everything ordinary.
 */
function collectChildClassification() {
  const PX_EPSILON = 0.5;
  const grid = document.querySelector(".reading-column > .typeset");
  if (!grid) {
    return { gridFound: false as const };
  }
  const gridStyle = getComputedStyle(grid);
  const gridRect = grid.getBoundingClientRect();
  const trackWidths = gridStyle.gridTemplateColumns
    .split(" ")
    .map((value) => Number.parseFloat(value))
    .filter((value) => !Number.isNaN(value));
  const measureLeft = gridRect.left + (trackWidths[0] ?? 0);
  const measureRight = measureLeft + (trackWidths[1] ?? 0);

  let fullBleedCount = 0;
  let normalFigureCount = 0;
  let normalChildrenOutsideMeasureCount = 0;
  const children = [];
  for (const child of grid.children) {
    const rect = child.getBoundingClientRect();
    if (child.matches("figure[data-full-bleed]")) {
      fullBleedCount += 1;
      children.push({
        tag: child.tagName,
        role: "full-bleed",
        left: Math.round(rect.left),
        right: Math.round(rect.right),
      });
      continue;
    }
    if (child.matches("figure")) {
      normalFigureCount += 1;
    }
    const outside =
      rect.left < measureLeft - PX_EPSILON ||
      rect.right > measureRight + PX_EPSILON;
    if (outside) {
      normalChildrenOutsideMeasureCount += 1;
    }
    children.push({
      tag: child.tagName,
      role: "ordinary",
      left: Math.round(rect.left),
      right: Math.round(rect.right),
      outside,
    });
  }
  return {
    gridFound: true as const,
    measureLeft: Math.round(measureLeft),
    measureRight: Math.round(measureRight),
    fullBleedCount,
    normalFigureCount,
    normalChildrenOutsideMeasureCount,
    children,
  };
}

/**
 * Compare the provenance header band and every ordinary reading child with
 * the measure bounds, and locate the wide figure — at either viewport.
 */
function collectAlignmentGeometry() {
  const PX_EPSILON = 0.5;
  const grid = document.querySelector(".reading-column > .typeset");
  if (!grid) {
    return { gridFound: false as const };
  }
  const gridStyle = getComputedStyle(grid);
  const gridRect = grid.getBoundingClientRect();
  const trackWidths = gridStyle.gridTemplateColumns
    .split(" ")
    .map((value) => Number.parseFloat(value))
    .filter((value) => !Number.isNaN(value));
  const measureLeft = gridRect.left + (trackWidths[0] ?? 0);
  const measureRight = measureLeft + (trackWidths[1] ?? 0);

  const header = document.querySelector(".reading-measure-pad > header");
  let headerLeftPx = Number.NaN;
  if (header) {
    headerLeftPx = Math.round(header.getBoundingClientRect().left);
  }

  let ordinaryContentCount = 0;
  let ordinaryContentOutsideMeasureCount = 0;
  let wideFigureOutsideMeasureCount = 0;
  let normalFigureFullTrackCount = 0;
  let ordinaryContentLeftInsetPx = Number.NaN;
  for (const child of grid.children) {
    const rect = child.getBoundingClientRect();
    if (child.matches("figure[data-full-bleed]")) {
      if (
        rect.left < measureLeft - PX_EPSILON ||
        rect.right > measureRight + PX_EPSILON
      ) {
        wideFigureOutsideMeasureCount += 1;
      }
      continue;
    }
    ordinaryContentCount += 1;
    if (Number.isNaN(ordinaryContentLeftInsetPx)) {
      ordinaryContentLeftInsetPx = Math.round(rect.left);
    }
    if (
      rect.left < measureLeft - PX_EPSILON ||
      rect.right > measureRight + PX_EPSILON
    ) {
      ordinaryContentOutsideMeasureCount += 1;
    }
    if (child.matches("figure")) {
      const style = getComputedStyle(child);
      if (style.gridColumnStart === "full-start") {
        normalFigureFullTrackCount += 1;
      }
    }
  }

  return {
    gridFound: true as const,
    measureLeftPx: Math.round(measureLeft),
    measureRightPx: Math.round(measureRight),
    headerCount: document.querySelectorAll(".reading-measure-pad > header")
      .length,
    headerLeftPx,
    typesetCount: document.querySelectorAll(".reading-column > .typeset")
      .length,
    ordinaryContentCount,
    ordinaryContentOutsideMeasureCount,
    ordinaryContentLeftInsetPx,
    wideFigureOutsideMeasureCount,
    normalFigureFullTrackCount,
    wideFigureLeftPx: Math.round(
      (
        document
          .querySelector(".reading-column > .typeset > figure[data-full-bleed]")
          ?.getBoundingClientRect() ?? { left: Number.NaN }
      ).left,
    ),
    viewportWidth: window.innerWidth,
  };
}

test.describe("DESIGN-004 AC-1: named full/measure grid tracks", () => {
  test.use({ viewport: DESKTOP_VIEWPORT });

  test("the wide figure breaks out on grid lines, wider than the measure, with no escape hack", async ({
    page,
  }) => {
    await openSeededFiguresDocument(page);
    const geo = await page.evaluate(collectReadingGridGeometry);
    expect(geo.gridFound).toBe(true);

    // must_observe
    expect(geo.display).toBe("grid");
    expect(geo.gridContainerCount).toBe(1);
    expect(geo.wideBreakoutCount).toBe(1);
    expect(geo.wideMinusMeasurePx).toBeGreaterThanOrEqual(1);
    expect(geo.wideMarginInlineStartPx).toBe(0);
    expect(geo.wideTransform).toBe("none");

    // must_not_observe
    expect(geo.negativeMarginCount).toBe(0);
    expect(geo.documentOverflowPx).toBeLessThanOrEqual(0);

    const artifact = await attachScreenshot(page, "ac-1-desktop");
    console.log(`DESIGN-004 AC-1 screenshot: ${artifact}`);
    console.log(`DESIGN-004 AC-1 geometry: ${JSON.stringify(geo)}`);
  });
});

test.describe("DESIGN-004 AC-2: only the authored wide figure breaks measure", () => {
  test.use({ viewport: DESKTOP_VIEWPORT });

  test("one data-full-bleed figure spans the full track and every ordinary child stays measured", async ({
    page,
  }) => {
    await openSeededFiguresDocument(page);
    const classification = await page.evaluate(collectChildClassification);
    expect(classification.gridFound).toBe(true);

    // must_observe
    expect(classification.fullBleedCount).toBe(1);
    expect(classification.normalFigureCount).toBe(4);
    expect(classification.normalChildrenOutsideMeasureCount).toBe(0);

    // must_not_observe
    expect(classification.fullBleedCount).toBeGreaterThan(0);
    const ordinaryParagraph = classification.children.find(
      (child) => child.tag === "P",
    );
    expect(ordinaryParagraph).toBeDefined();
    expect(ordinaryParagraph.outside).toBe(false);

    const report = JSON.stringify(classification, null, 2);
    console.log(`DESIGN-004 AC-2 classification: ${report}`);
    await test.info().attach("ac-2-classification", {
      body: report,
      contentType: "application/json",
    });
  });
});

test.describe("DESIGN-004 AC-3: phone full bleed reaches both edges", () => {
  // The dedicated verify command names --project=webkit; the assertions hold
  // in every engine, so this test runs (and must pass) everywhere.
  test.use({ viewport: PHONE_VIEWPORT });

  test("at 390px the wide figure spans x=0..390 with zero radius and no overflow", async ({
    page,
  }) => {
    await openSeededFiguresDocument(page);
    const geo = await page.evaluate(collectReadingGridGeometry);
    expect(geo.gridFound).toBe(true);

    // must_observe
    expect(geo.renderedWideFigureCount).toBe(1);
    expect(geo.wideLeftPx).toBe(0);
    expect(geo.wideRightPx).toBe(390);
    expect(geo.wideImageBorderRadiusPx).toBe(0);
    expect(geo.documentScrollWidthPx).toBe(390);
    expect(geo.viewportWidth).toBe(390);

    // must_not_observe
    expect(geo.documentOverflowPx).toBeLessThanOrEqual(0);

    const artifact = await attachScreenshot(page, "ac-3-phone");
    console.log(`DESIGN-004 AC-3 screenshot: ${artifact}`);
    console.log(`DESIGN-004 AC-3 geometry: ${JSON.stringify(geo)}`);
  });
});

test.describe("DESIGN-004 AC-4: measured header and prose across breakpoints", () => {
  test("ordinary content holds the centered measure at 1440 and the guttered measure at 390 while only the wide figure escapes", async ({
    page,
  }) => {
    await page.setViewportSize(DESKTOP_VIEWPORT);
    await openSeededFiguresDocument(page);
    const desktop = await page.evaluate(collectAlignmentGeometry);
    expect(desktop.gridFound).toBe(true);

    // must_observe (desktop case)
    expect(desktop.ordinaryContentCount).toBeGreaterThan(0);
    expect(desktop.ordinaryContentOutsideMeasureCount).toBe(0);
    expect(desktop.wideFigureOutsideMeasureCount).toBe(1);
    // the provenance band sits on the SAME measure as the prose
    expect(
      Math.abs(desktop.headerLeftPx - desktop.measureLeftPx),
    ).toBeLessThanOrEqual(PX_EPSILON);

    // must_not_observe (desktop case)
    expect(desktop.normalFigureFullTrackCount).toBe(0);

    await attachScreenshot(page, "ac-4-desktop");

    // Phone case: the SAME real page, re-flowed — no second mobile tree.
    await page.setViewportSize(PHONE_VIEWPORT);
    const phone = await page.evaluate(collectAlignmentGeometry);
    expect(phone.gridFound).toBe(true);

    // must_observe (phone case)
    expect(phone.ordinaryContentLeftInsetPx).toBe(20);
    expect(phone.wideFigureLeftPx).toBe(0);

    // must_not_observe (phone case): one typeset tree, one header — the page
    // reflows through CSS, it does not duplicate markup per breakpoint.
    expect(phone.typesetCount).toBe(1);
    expect(phone.headerCount).toBe(1);
    expect(phone.ordinaryContentOutsideMeasureCount).toBe(0);

    const artifact = await attachScreenshot(page, "ac-4-phone");
    console.log(`DESIGN-004 AC-4 screenshots: desktop + ${artifact}`);
    console.log(
      `DESIGN-004 AC-4 geometry: ${JSON.stringify({ desktop, phone })}`,
    );
  });
});
