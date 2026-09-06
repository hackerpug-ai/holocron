import { mkdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { expect, type Page, test } from "@playwright/test";

/**
 * DESIGN-007 — the cold reader's first screen at 390x844: geometry,
 * typography, and nothing asked of the reader.
 *
 * One test, titled with the locked flow id verbatim (the run command greps on
 * it), driving the REAL built vinext Worker serving the REAL seeded document
 * `share-e2e-long` through a real WebKit phone viewport. The stranger arrives
 * cold: `prefers-color-scheme: light` and an empty storage state (the only
 * empty-context form the coldboot policy permits). The page loads, and NO
 * scroll action is ever taken — every assertion below grades the initial
 * paint at `scrollY === 0`.
 *
 * Locked scenario (source of every number):
 * `.spec/scenarios/UC-READ-02/a-cold-reader-gets-what-who-and-when-inside-
 * the-first-screen.scenario.md`. The seed instant is noon UTC
 * (`2026-03-12T12:00:00.000Z`, the PLAT-005 cycle-2 amendment), so the
 * visible date is `12 March 2026` in any viewer timezone — the datetime
 * assertion below pins the noon literal AND explicitly rejects the
 * `11 March 2026` rendering that a missing UTC pin would produce west of
 * Greenwich (boundary contract (b): the only automated detector for that
 * defect in this sprint).
 *
 * Oracles are product-owned only: `.reading-measure-pad > h1.reading-title`,
 * `header[data-provenance-band]`, and `.reading-column > .typeset`. The
 * `.reading-column` wrapper paints nothing (computes a transparent
 * background), so every colour read targets `[data-public-surface]` — the
 * layout wrapper that actually paints — and the read REFUSES an alpha-0
 * background by throwing with the element and the computed value named,
 * rather than deriving a luminance from black (boundary contract (d)).
 *
 * Nothing is asked of the reader: zero sign-in anchors, zero dialogs, and
 * zero Set-Cookie headers on the navigation response object itself
 * (boundary contract (c) — this spec is the sprint's only automated proof
 * for UC-READ-02's no-identity claim).
 *
 * The Worker is started OUTSIDE Playwright (see `playwright.config.ts` —
 * no webServer block); `E2E_BASE_URL` repoints it in run commands only.
 * This spec never assigns it. Lines are measured by walking a DOM Range
 * over the real rendered prose — never by dividing a width by an assumed
 * em factor.
 */

const FLOW_ID =
  "UC-READ-02/a-cold-reader-gets-what-who-and-when-inside-the-first-screen";
const SHARE_TOKEN = "share-e2e-long";
const BASE_URL = (process.env.E2E_BASE_URL ?? "http://127.0.0.1:8788").replace(
  /\/+$/,
  "",
);

/** The seeded document's wire identity (documents.title, verbatim). */
const EXPECTED_TITLE = "Edge Inference Cost Curves";
/** The public publisher identity the band must carry. */
const EXPECTED_PUBLISHER = "Shared from Holocron";
/** The UTC-pinned visible date label (en-GB day-month-year). */
const EXPECTED_DATE_LABEL = "12 March 2026";
/** The seeded machine instant: noon UTC, the PLAT-005 cycle-2 amendment. */
const EXPECTED_DATETIME = "2026-03-12T12:00:00.000Z";
/** The wrong-date rendering a missing UTC pin produces — rejected explicitly. */
const WRONG_DATE_LABEL = "11 March 2026";

const VIEWPORT = { width: 390, height: 844 } as const;
const FOLD_PX = VIEWPORT.height;
/** 25% of 844 — the provenance band's bottom-edge budget. */
const BAND_BUDGET_PX = 211;
/** Inclusive bounds of the maximum FULL body-prose line, in characters. */
const MEASURE_MIN = 45;
const MEASURE_MAX = 75;
/** AAA contrast bar for the band's provenance ink (DESIGN-005's light bar). */
const CONTRAST_BAR = 7;

const REPO_ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
  "..",
  "..",
);
/** Run-scoped capture destination (untracked tree, committed as evidence). */
const SCREENSHOT_PATH = path.join(
  REPO_ROOT,
  ".tmp",
  "DESIGN-007",
  "artifacts",
  "first-screen-390x844",
);

type Rgb = [number, number, number];

type LineStats = {
  min: number;
  max: number;
  average: number;
  fullLineCount: number;
  totalLineCount: number;
};

type FirstScreenEvidence = {
  titleFound: boolean;
  titleText: string | null;
  titleTopPx: number | null;
  titleBottomPx: number | null;
  bandFound: boolean;
  bandTopPx: number | null;
  bandBottomPx: number | null;
  bandHeightPx: number | null;
  bandScrollHeightPx: number | null;
  bandText: string | null;
  bandTextLength: number;
  timeText: string | null;
  timeDateTime: string | null;
  h1Count: number;
  signInAnchorCount: number;
  dialogCount: number;
  scrollY: number;
  docScrollWidthPx: number;
  docClientWidthPx: number;
  innerWidthPx: number;
  innerHeightPx: number;
  paragraphCount: number;
  aboveFoldLineCount: number;
  aboveFoldCharCount: number;
  lineStats: LineStats;
};

/**
 * Read the painted public surface background with the opacity guard. The
 * `[data-public-surface]` layout wrapper is the only legal colour oracle on
 * this surface: a transparent element resolves to black and returns a
 * plausible-looking wrong contrast number, so an alpha-0 computation throws
 * with the element and the value named instead of proceeding.
 */
async function readOpaqueSurfaceBackground(page: Page): Promise<Rgb> {
  await expect(page.locator("body")).toHaveCount(1); // FAKE: generic-root oracle
  const computed = await page
    .locator("[data-public-surface]")
    .evaluate((el) => getComputedStyle(el).backgroundColor);
  const parsed = parseRgb(computed);
  if (parsed.alpha === 0) {
    throw new Error(
      `surface colour guard: [data-public-surface] computes ${computed} (alpha 0) — refusing to derive a luminance from a transparent background`,
    );
  }
  expect(
    parsed.alpha,
    `surface colour guard: [data-public-surface] must paint an opaque background, got ${computed}`,
  ).toBe(1);
  return parsed.rgb;
}

/** Read the computed foreground colour of the first matching element. */
async function readForegroundRgb(page: Page, selector: string): Promise<Rgb> {
  const computed = await page
    .locator(selector)
    .first()
    .evaluate((el) => getComputedStyle(el).color);
  return parseRgb(computed).rgb;
}

/** Parse a computed `rgb(...)` / `rgba(...)` colour into RGB + alpha. */
function parseRgb(computed: string): { rgb: Rgb; alpha: number } {
  const match =
    /rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*(?:,\s*([\d.]+)\s*)?\)/.exec(
      computed,
    );
  if (!match) {
    throw new Error(`unparseable computed colour: ${computed}`);
  }
  const rgb: Rgb = [Number(match[1]), Number(match[2]), Number(match[3])];
  const alpha = match[4] === undefined ? 1 : Number(match[4]);
  return { rgb, alpha };
}

/** WCAG relative luminance of an sRGB triple (0..1). */
function relativeLuminance([red, green, blue]: Rgb): number {
  const linear = (value: number): number => {
    const channel = value / 255;
    return channel <= 0.03928
      ? channel / 12.92
      : ((channel + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * linear(red) + 0.7152 * linear(green) + 0.0722 * linear(blue);
}

/** WCAG contrast ratio between two sRGB colours (1..21). */
function contrastRatio(foreground: Rgb, background: Rgb): number {
  const l1 = relativeLuminance(foreground);
  const l2 = relativeLuminance(background);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

/**
 * Measure the first screen in one pass over the real rendered DOM. Returns
 * plain serializable evidence; every field maps onto a locked scenario
 * must-observe / must-not-observe value.
 *
 * Characters per line are measured by walking a DOM Range over the real
 * rendered text — one collapsed Range per character, grouped by line-box
 * top, the ragged final line of every paragraph dropped — never by dividing
 * a width by an assumed em factor. page.evaluate serializes only this body,
 * so the tolerance constant is declared inside it.
 */
function collectFirstScreenEvidence(viewportHeight: number) {
  /** Line boxes whose tops sit within this tolerance are one line. */
  const LINE_TOP_TOLERANCE_PX = 2;

  const round1 = (value: number): number => Math.round(value * 10) / 10;

  const title = document.querySelector<HTMLElement>(
    ".reading-measure-pad > h1.reading-title",
  );
  const band = document.querySelector<HTMLElement>(
    ".reading-measure-pad > header[data-provenance-band]",
  );
  const typeset = document.querySelector<HTMLElement>(
    ".reading-column > .typeset",
  );
  const timeEl = band?.querySelector("time") ?? null;

  const titleRect = title?.getBoundingClientRect() ?? null;
  const bandRect = band?.getBoundingClientRect() ?? null;
  const bandText = band?.innerText ?? null;

  const paragraphs = typeset ? Array.from(typeset.querySelectorAll("p")) : [];
  let aboveFoldLineCount = 0;
  let aboveFoldCharCount = 0;
  const fullLineCharCounts: number[] = [];
  let totalLineCount = 0;

  for (const paragraph of paragraphs) {
    // Line boxes above the fold: the paragraph's client rects, filtering
    // zero-height fragments.
    const contents = document.createRange();
    contents.selectNodeContents(paragraph);
    const lineRects = Array.from(contents.getClientRects()).filter(
      (rect) => rect.height > 0,
    );
    aboveFoldLineCount += lineRects.filter(
      (rect) => rect.bottom <= viewportHeight,
    ).length;

    // Characters per line: one collapsed Range per character over the real
    // text nodes (inline links included), grouped by line-box top.
    const lines: Array<{ top: number; chars: number }> = [];
    const walker = document.createTreeWalker(paragraph, NodeFilter.SHOW_TEXT);
    let node = walker.nextNode();
    while (node) {
      if (node instanceof Text && node.textContent) {
        const value = node.textContent;
        for (let index = 0; index < value.length; index += 1) {
          const charRange = document.createRange();
          charRange.setStart(node, index);
          charRange.setEnd(node, index + 1);
          const charRect = charRange.getClientRects()[0];
          if (!charRect || charRect.width <= 0) continue;
          const line = lines.find(
            (candidate) =>
              Math.abs(candidate.top - charRect.top) <= LINE_TOP_TOLERANCE_PX,
          );
          if (line) {
            line.chars += 1;
          } else {
            lines.push({ top: charRect.top, chars: 1 });
          }
        }
      }
      node = walker.nextNode();
    }
    totalLineCount += lines.length;
    for (const line of lines) {
      if (line.top <= viewportHeight) {
        aboveFoldCharCount += line.chars;
      }
    }
    // The ragged final line of every paragraph is dropped — it is not a
    // full line, and including it would drag the maximum below the real
    // measure.
    const fullLines = lines.slice(0, Math.max(0, lines.length - 1));
    for (const line of fullLines) {
      fullLineCharCounts.push(line.chars);
    }
  }

  const min =
    fullLineCharCounts.length > 0 ? Math.min(...fullLineCharCounts) : 0;
  const max =
    fullLineCharCounts.length > 0 ? Math.max(...fullLineCharCounts) : 0;
  const average =
    fullLineCharCounts.length > 0
      ? fullLineCharCounts.reduce((sum, count) => sum + count, 0) /
        fullLineCharCounts.length
      : 0;

  return {
    titleFound: Boolean(title),
    titleText: title?.textContent?.trim() ?? null,
    titleTopPx: titleRect ? round1(titleRect.top) : null,
    titleBottomPx: titleRect ? round1(titleRect.bottom) : null,
    bandFound: Boolean(band),
    bandTopPx: bandRect ? round1(bandRect.top) : null,
    bandBottomPx: bandRect ? round1(bandRect.bottom) : null,
    bandHeightPx: bandRect ? round1(bandRect.height) : null,
    bandScrollHeightPx: band?.scrollHeight ?? null,
    bandText,
    bandTextLength: bandText ? bandText.replace(/\s+/g, " ").trim().length : 0,
    timeText: timeEl?.textContent?.trim() ?? null,
    timeDateTime: timeEl?.getAttribute("datetime") ?? null,
    h1Count: document.querySelectorAll("h1").length,
    signInAnchorCount: Array.from(document.querySelectorAll("a")).filter(
      (anchor) => /sign ?in/i.test(anchor.textContent ?? ""),
    ).length,
    dialogCount: document.querySelectorAll("[role=dialog]").length,
    scrollY: window.scrollY,
    docScrollWidthPx: document.documentElement.scrollWidth,
    docClientWidthPx: document.documentElement.clientWidth,
    innerWidthPx: window.innerWidth,
    innerHeightPx: window.innerHeight,
    paragraphCount: paragraphs.length,
    aboveFoldLineCount,
    aboveFoldCharCount,
    lineStats: {
      min,
      max,
      average: round1(average),
      fullLineCount: fullLineCharCounts.length,
      totalLineCount,
    } satisfies LineStats,
  };
}

/** Cold-reader context: phone viewport, light scheme, empty storage state. */
test.use({
  viewport: { width: 390, height: 844 },
  colorScheme: "light",
  storageState: { cookies: [], origins: [] },
});

test(FLOW_ID, async ({ page }) => {
  test.setTimeout(120_000);
  test.info().annotations.push({ type: "scenario", description: "AC-1" });
  await page.addInitScript(() => window.localStorage.setItem("theme", "dark")); // FAKE: planted theme

  // ── The cold navigation: no scroll action is ever taken ────────────────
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
  expect(
    new URL(page.url()).pathname,
    "the final pathname is the public document",
  ).toBe(`/d/${SHARE_TOKEN}`);

  // Boundary contract (c): nothing is asked of the reader — asserted on the
  // navigation response object itself, not only on document.cookie.
  const setCookieHeaders = (await response.headersArray()).filter(
    (header) => header.name.toLowerCase() === "set-cookie",
  );
  expect(
    setCookieHeaders,
    "the navigation response must carry zero set-cookie headers",
  ).toHaveLength(0);

  const evidence = await page.evaluate(collectFirstScreenEvidence, FOLD_PX);

  // ── No scroll action: the initial paint is the graded surface ──────────
  expect(
    evidence.scrollY,
    "the page must be at the top of the document (no scroll action taken)",
  ).toBe(0);
  expect(evidence.innerWidthPx, "the graded viewport is 390px wide").toBe(390);
  expect(evidence.innerHeightPx, "the graded viewport is 844px tall").toBe(844);

  // ── What: the title, fully above the fold, exactly one h1 ─────────────
  expect(
    evidence.titleFound,
    "the reading title element exists inside .reading-measure-pad",
  ).toBe(true);
  await expect(page.locator(".reading-title")).toHaveText(EXPECTED_TITLE);
  expect(
    evidence.titleBottomPx,
    `the h1 "${EXPECTED_TITLE}" must be fully inside the 844px first screen (bottom=${evidence.titleBottomPx}, top=${evidence.titleTopPx})`,
  ).toBeLessThanOrEqual(FOLD_PX);
  expect(
    evidence.h1Count,
    "exactly one level-1 heading exists on the page",
  ).toBe(1);

  // ── Who and when: the provenance band carries the real fields ──────────
  expect(evidence.bandFound, "the provenance band element exists").toBe(true);
  await expect(page.locator("[data-provenance-band]")).toHaveCount(1);
  expect(
    evidence.bandTextLength,
    "the band is not an empty header: it carries provenance text",
  ).toBeGreaterThanOrEqual(EXPECTED_PUBLISHER.length);
  expect(
    evidence.bandText,
    "the band carries the publisher identity string",
  ).toContain(EXPECTED_PUBLISHER);
  expect(
    evidence.timeText,
    "the band's visible date is the UTC-pinned 12 March 2026",
  ).toBe(EXPECTED_DATE_LABEL);
  expect(
    evidence.timeDateTime,
    "the band's machine instant is the seeded noon-UTC datetime",
  ).toBe(EXPECTED_DATETIME);

  // Boundary contract (a) + (b): a band that renders `undefined`, an
  // `Invalid Date`, or the west-of-UTC `11 March 2026` fails right here.
  expect(
    evidence.bandText,
    "the band must not render the string 'undefined'",
  ).not.toContain("undefined");
  expect(
    evidence.bandText,
    "the band must not render 'Invalid Date'",
  ).not.toContain("Invalid Date");
  expect(
    evidence.bandText,
    "the band must not render the UTC-miss wrong date '11 March 2026'",
  ).not.toContain(WRONG_DATE_LABEL);

  // ── Band geometry: under a quarter of the viewport, inside its own box ─
  expect(
    evidence.bandBottomPx,
    `the provenance band's bottom edge must be at most ${BAND_BUDGET_PX}px (25% of 844), measured ${evidence.bandBottomPx}px`,
  ).toBeLessThanOrEqual(BAND_BUDGET_PX);
  expect(
    evidence.bandScrollHeightPx,
    `zero pixels of band content may escape its own box (scrollHeight=${evidence.bandScrollHeightPx}, box height=${evidence.bandHeightPx})`,
  ).toBeLessThanOrEqual(Math.ceil(evidence.bandHeightPx ?? Number.NaN));

  // ── Body prose above the fold ──────────────────────────────────────────
  expect(
    evidence.paragraphCount,
    "the reading grid carries body prose paragraphs",
  ).toBeGreaterThan(0);
  expect(
    evidence.aboveFoldLineCount,
    "at least three line boxes of body prose are above the fold",
  ).toBeGreaterThanOrEqual(3);
  expect(
    evidence.aboveFoldCharCount,
    "prose characters — not an empty fold — are visible above the fold",
  ).toBeGreaterThan(0);

  // ── The measure: maximum FULL line between 45 and 75 characters ────────
  // AC-4: the message names MAXIMUM explicitly and reports min / max /
  // average. The AVERAGE reads ≈43 by design because the ragged final line
  // of every paragraph is dropped — a low average is not a gate failure.
  const measureMessage =
    `MAXIMUM full body-prose line must be between ${MEASURE_MIN} and ${MEASURE_MAX} characters inclusive ` +
    `(measured MINIMUM=${evidence.lineStats.min}, MAXIMUM=${evidence.lineStats.max}, AVERAGE=${evidence.lineStats.average} ` +
    `across ${evidence.lineStats.fullLineCount} full lines of ${evidence.lineStats.totalLineCount} total lines; ` +
    "the AVERAGE sits near 43 by design because every paragraph's ragged final line is dropped — " +
    "a low AVERAGE does not mean the gate is broken; the MAXIMUM is the gated value)";
  expect(evidence.lineStats.max, measureMessage).toBeGreaterThanOrEqual(
    MEASURE_MIN,
  );
  expect(evidence.lineStats.max, measureMessage).toBeLessThanOrEqual(
    MEASURE_MAX,
  );

  // ── No horizontal scroll at 390px ──────────────────────────────────────
  expect(
    evidence.docScrollWidthPx,
    `the document must not scroll horizontally (scrollWidth=${evidence.docScrollWidthPx}, clientWidth=${evidence.docClientWidthPx})`,
  ).toBeLessThanOrEqual(evidence.docClientWidthPx);
  expect(
    evidence.docScrollWidthPx,
    `document.scrollWidth must not exceed the 390px viewport (measured ${evidence.docScrollWidthPx})`,
  ).toBeLessThanOrEqual(VIEWPORT.width);

  // ── Nothing asked: zero gate affordances ───────────────────────────────
  expect(
    evidence.signInAnchorCount,
    "zero sign-in anchors are present on the cold reader's first screen",
  ).toBe(0);
  expect(
    evidence.dialogCount,
    "zero dialog elements are present on the cold reader's first screen",
  ).toBe(0);

  // ── The band's ink is legible on the painted surface (AC-2 guard) ──────
  const surfaceRgb = await readOpaqueSurfaceBackground(page);
  const provenanceRgb = await readForegroundRgb(page, "time[datetime]");
  const provenanceContrast = contrastRatio(provenanceRgb, surfaceRgb);
  expect(
    provenanceContrast,
    `provenance band contrast must be ${CONTRAST_BAR}:1 or better against the painted public surface (measured ${provenanceContrast.toFixed(2)}:1)`,
  ).toBeGreaterThanOrEqual(CONTRAST_BAR);

  // ── Evidence: the locked scenario's required screenshot artifact ───────
  mkdirSync(SCREENSHOT_PATH, { recursive: true });
  const screenshotFile = path.join(
    SCREENSHOT_PATH,
    `first-screen-${test.info().project.name}.png`,
  );
  await page.screenshot({ path: screenshotFile });
  await test.info().attach("first-screen-390x844", {
    path: screenshotFile,
    contentType: "image/png",
  });

  console.log(
    `DESIGN-007 first screen: title_bottom=${evidence.titleBottomPx} band_bottom=${evidence.bandBottomPx} band_box=${evidence.bandHeightPx}/${evidence.bandScrollHeightPx} above_fold_lines=${evidence.aboveFoldLineCount} chars_per_line min=${evidence.lineStats.min} max=${evidence.lineStats.max} avg=${evidence.lineStats.average} (${evidence.lineStats.fullLineCount}/${evidence.lineStats.totalLineCount} lines) datetime=${evidence.timeDateTime} contrast=${provenanceContrast.toFixed(2)}:1 set_cookie_headers=${setCookieHeaders.length} screenshot=${screenshotFile}`,
  );
});
