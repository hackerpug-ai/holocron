import { mkdirSync } from "node:fs";
import path from "node:path";

import {
  type Browser,
  devices,
  expect,
  type Page,
  test,
} from "@playwright/test";

import { artifactDir } from "./fixtures/canonical-reader-fixture";

/**
 * READ04-006 — the phone proof for the locked edge flow
 * `UC-READ-04/a-phone-reader-can-tell-how-far-through-a-long-document-they-are`.
 *
 * One test, titled with the flow id character-for-character (the landed
 * sprint-02 pattern in `first-paint-cold-cache.spec.ts`), carrying the whole
 * oracle as four assertion blocks:
 *
 *   AC-1  ten evenly spaced samples from `scrollY 0` to the document end,
 *         read off the PAINTED transform: first <= 0.02, last >= 0.98, fifth
 *         >= 0.40, never decreasing, at least eight distinct values.
 *   AC-2  the identical sweep in a SECOND context created with
 *         `reducedMotion: 'reduce'`, where `tokens.css`'s blanket
 *         `animation-duration: 0.01ms !important` is proven to apply to the
 *         rail and proven not to collapse a progress-based timeline.
 *   AC-3  the rail is chrome, not column: it is outside `.typeset` and
 *         `.measure`, spans the whole 390px viewport, and is wider than and
 *         starts strictly left of the prose MEASURE TRACK (see the amendment
 *         note below).
 *   AC-4  the >=1440px document outline is present in the DOM, computes
 *         `display: none` at 390x844, and contributes zero height.
 *
 * WHY THE PAINTED VALUE. The rail is a pure CSS scroll-driven animation
 * (`animation-timeline: scroll(root block)`, `app/globals.css`) with no
 * JavaScript state to inspect, so `getComputedStyle(el).transform` parsed as
 * the matrix's scaleX IS the number the reader's eye sees. Ten samples give a
 * SHAPE, not a snapshot: a static bar reads the same value ten times, a
 * hardcoded percentage never moves, and a broken timeline pins to 0 or 1 —
 * all three die on the monotonic ramp. `transform: none` is treated as a
 * failure to investigate, never coerced to 1.
 *
 * AC-3's COMPARISON TARGET (task file, `## Amendments` -> Amendment 1, cycle 1
 * 2026-09-08). The original `.typeset <= 360px` literal is stale: `.typeset` is
 * the full-width named-track grid CONTAINER, so its own box is the viewport at
 * every width. The amended criterion — asserted verbatim below — is the
 * rail-vs-prose-measure-track relationship: the measure track parsed from
 * `.typeset`'s own computed `gridTemplateColumns` is strictly narrower than the
 * viewport, strictly right of the rail's left edge, symmetric with the shipped
 * gutter, and equal to `min(var(--measure), 100% - 2 * var(--gutter))`.
 *
 * The built Worker is served OUTSIDE Playwright (the locked `dev:worker`
 * contract); `E2E_BASE_URL` repoints it in run commands only. This spec never
 * assigns it, never intercepts traffic, never plants storage, and never
 * writes a database row: it opens the same URL a stranger opens.
 */

const BASE_URL = (process.env.E2E_BASE_URL ?? "http://127.0.0.1:8788").replace(
  /\/+$/,
  "",
);

const ARTIFACTS_DIR = artifactDir("READ04-006");

/** READ04-003's product-owned measurement hook. Never `.reading-progress-rail-fill`. */
const RAIL_SELECTOR = "[data-reading-progress]";
/** READ04-002's outline nav, CSS-gated to the >=1440px gutter track. */
const OUTLINE_SELECTOR = "[data-document-outline]";

const PHONE_VIEWPORT = { width: 390, height: 844 } as const;
const DOCUMENT_TITLE = "Edge Inference Cost Curves";

/** The sweep's shape (task "Success state" / locked scenario must_observe). */
const SAMPLE_COUNT = 10;
const FIRST_SAMPLE_MAX = 0.02;
const LAST_SAMPLE_MIN = 0.98;
const MID_SAMPLE_MIN = 0.4;
const MIN_DISTINCT_VALUES = 8;
/** `tokens.css`'s blanket reduced-motion override: `animation-duration: 0.01ms`. */
const REDUCED_MOTION_DURATION_S = 0.00001;
/** The scenario's own start_state record: more than 20 viewports of 844px. */
const MIN_SCROLLABLE_PX = 16_880;
/** Sub-pixel layout rounding tolerance for the geometry comparisons. */
const PX_EPSILON = 0.5;

test.use({ viewport: { width: 390, height: 844 }, colorScheme: "light" });

/** Open the seeded long document on the built Worker and prove it is the real page. */
async function openReader(page: Page): Promise<void> {
  const response = await page.goto(`${BASE_URL}/d/share-e2e-long`, {
    waitUntil: "load",
  });
  expect(response?.status(), "the built Worker serves the long document").toBe(
    200,
  );
  await expect(
    page.locator(".reading-title"),
    "the seeded long document renders its own title",
  ).toContainText(DOCUMENT_TITLE);
}

/**
 * Parse a computed CSS duration to seconds. The two engines serialize the
 * blanket reduced-motion `0.01ms` differently — WebKit prints `0.00001s`,
 * Chromium prints `1e-05s` — for the identical value, so AC-2 grades the
 * VALUE and pins the exact WebKit literal in the lane it was measured in.
 */
function parseCssDurationSeconds(value: string): number {
  const match = /^(-?[\d.]+(?:e[+-]?\d+)?)(ms|s)$/i.exec(value.trim());
  if (!match) {
    throw new Error(`unparseable computed animation-duration: ${value}`);
  }
  const magnitude = Number.parseFloat(match[1]);
  if (!Number.isFinite(magnitude)) {
    throw new Error(`non-finite computed animation-duration: ${value}`);
  }
  return match[2].toLowerCase() === "ms" ? magnitude / 1000 : magnitude;
}

/** Parse the scaleX component out of a computed `matrix(...)` transform. */
function parseScaleX(transform: string): number {
  if (transform === "none") {
    throw new Error(
      "the rail's computed transform is `none` — the scroll-driven animation did not apply, so there is no painted progress to grade (investigate; never coerce to 1)",
    );
  }
  const match = /^matrix(?:3d)?\(\s*([^,]+),/.exec(transform);
  if (!match) {
    throw new Error(`unparseable computed transform: ${transform}`);
  }
  const value = Number.parseFloat(match[1]);
  if (!Number.isFinite(value)) {
    throw new Error(`non-finite scaleX in computed transform: ${transform}`);
  }
  return value;
}

/** Read the PAINTED scaleX through a fresh getComputedStyle, never a cached handle. */
async function readRailScaleX(page: Page): Promise<number> {
  const transform = await page.evaluate((selector) => {
    const element = document.querySelector(selector);
    return element ? getComputedStyle(element).transform : null;
  }, RAIL_SELECTOR);
  if (transform === null) {
    throw new Error(
      `no element matches ${RAIL_SELECTOR}: the reading-progress hook is absent, so the sweep has nothing to read`,
    );
  }
  return parseScaleX(transform);
}

/** Scroll to an absolute offset and settle before the value is read. */
async function scrollAndSettle(page: Page, target: number): Promise<void> {
  await page.evaluate((y) => {
    window.scrollTo(0, y);
  }, target);
  await page.waitForFunction(
    (y) => {
      const limit = document.documentElement.scrollHeight - window.innerHeight;
      return Math.abs(window.scrollY - Math.min(y, limit)) <= 1;
    },
    target,
    { timeout: 15_000 },
  );
  // Two animation frames: a scroll-driven timeline commits its new progress
  // on the frame AFTER the scroll offset changes, so a single frame can still
  // read the previous sample's value.
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        requestAnimationFrame(() => {
          requestAnimationFrame(() => {
            resolve();
          });
        });
      }),
  );
}

type Sweep = { positions: number[]; scaleX: number[]; scrollable: number };

/**
 * Ten evenly spaced positions from `scrollY 0` to
 * `scrollHeight - innerHeight`, inclusive of both ends — the scenario's own
 * top-to-bottom sweep, not ten arbitrary offsets.
 */
async function sweepTenSamples(
  page: Page,
  atSample?: (index: number) => Promise<void>,
): Promise<Sweep> {
  const scrollable = await page.evaluate(
    () => document.documentElement.scrollHeight - window.innerHeight,
  );
  expect(
    scrollable,
    `the long document must scroll more than ${MIN_SCROLLABLE_PX}px at this viewport (measured ${scrollable})`,
  ).toBeGreaterThan(MIN_SCROLLABLE_PX);

  const positions = Array.from({ length: SAMPLE_COUNT }, (_, index) =>
    Math.round((scrollable * index) / (SAMPLE_COUNT - 1)),
  );
  const scaleX: number[] = [];
  for (const [index, target] of positions.entries()) {
    await scrollAndSettle(page, target);
    scaleX.push(await readRailScaleX(page));
    if (atSample) {
      await atSample(index);
    }
  }
  return { positions, scaleX, scrollable };
}

/** Grade one ten-sample series against the locked shape. */
function assertSweepShape(sweep: Sweep, label: string): void {
  const series = sweep.scaleX;
  expect(series, `${label}: exactly ${SAMPLE_COUNT} samples`).toHaveLength(
    SAMPLE_COUNT,
  );
  expect(
    series[0],
    `${label}: sample 1 reads near zero at the top (measured ${series[0]})`,
  ).toBeLessThanOrEqual(FIRST_SAMPLE_MAX);
  expect(
    series[SAMPLE_COUNT - 1],
    `${label}: sample 10 reads near complete at the end (measured ${series[SAMPLE_COUNT - 1]})`,
  ).toBeGreaterThanOrEqual(LAST_SAMPLE_MIN);
  expect(
    series[4],
    `${label}: sample 5 is a real mid-ramp value, not a degenerate constant (measured ${series[4]})`,
  ).toBeGreaterThanOrEqual(MID_SAMPLE_MIN);
  for (let index = 1; index < series.length; index += 1) {
    expect(
      series[index],
      `${label}: the series never decreases — sample ${index + 1} (${series[index]}) after sample ${index} (${series[index - 1]})`,
    ).toBeGreaterThanOrEqual(series[index - 1]);
  }
  expect(
    new Set(series).size,
    `${label}: the series carries at least ${MIN_DISTINCT_VALUES} distinct values (series ${JSON.stringify(series)})`,
  ).toBeGreaterThanOrEqual(MIN_DISTINCT_VALUES);
}

/** Capture a viewport screenshot into the untracked run-artifact tree. */
async function attachScreenshot(page: Page, name: string): Promise<string> {
  mkdirSync(ARTIFACTS_DIR, { recursive: true });
  const file = path.join(
    ARTIFACTS_DIR,
    `${name}-${test.info().project.name}.png`,
  );
  await page.screenshot({ path: file });
  await test.info().attach(name, { path: file, contentType: "image/png" });
  return file;
}

test("UC-READ-04/a-phone-reader-can-tell-how-far-through-a-long-document-they-are", async ({
  browser,
  page,
}) => {
  test.setTimeout(240_000);
  test.info().annotations.push({
    type: "scenario",
    description: "SC-READ04-006-1, -2, -3, -4",
  });

  await openReader(page);

  // ── AC-1: ten samples, monotonic, near-zero to near-complete ───────────
  await expect(
    page.locator(RAIL_SELECTOR),
    "exactly one reading-progress hook exists on the phone page",
  ).toHaveCount(1);

  let midSweepShot = "";
  const sweep = await sweepTenSamples(page, async (index) => {
    if (index === 4) {
      midSweepShot = await attachScreenshot(
        page,
        "uc-read-04-phone-progress-390x844",
      );
    }
  });
  console.log(
    `READ04-006 AC-1 scrollable=${sweep.scrollable} positions=${JSON.stringify(sweep.positions)} scaleX=${JSON.stringify(sweep.scaleX)}`,
  );
  assertSweepShape(sweep, "AC-1 default context");
  expect(
    midSweepShot,
    "the mid-document screenshot named in the flow artifact was captured",
  ).toContain("uc-read-04-phone-progress-390x844");

  // ── AC-3: the rail is chrome, not column ───────────────────────────────
  await scrollAndSettle(page, 0);
  const geometry = await page.evaluate(
    ({ railSelector, viewportWidth }) => {
      const rail = document.querySelector(railSelector);
      if (!rail) return null;
      const typeset = document.querySelector(".typeset");
      if (!typeset) return null;
      const column = typeset.parentElement;
      if (!column) return null;

      const contentWidth = (element: Element): number => {
        const style = getComputedStyle(element);
        return (
          element.clientWidth -
          Number.parseFloat(style.paddingLeft) -
          Number.parseFloat(style.paddingRight)
        );
      };

      const railBox = rail.getBoundingClientRect();
      const typesetBox = typeset.getBoundingClientRect();
      // The hook carries `transform: scaleX(<progress>)` with a left origin,
      // so its CLIENT RECT is the PAINTED fill and collapses to 0 wide at the
      // top of the document. The chrome-vs-column claim is about the strip the
      // rail occupies, which is its untransformed LAYOUT box — `offsetWidth`,
      // which no transform touches. Both are reported.
      const railLayoutWidth = (rail as HTMLElement).offsetWidth;

      // Amendment 1's comparison target: the PROSE MEASURE TRACK, read off
      // `.typeset`'s own computed grid. `.typeset` is the named-track grid
      // container (`display: grid; max-width: none`), so its border box is the
      // viewport and the measure is track 2. Strip the bracketed line-name
      // tokens before parseFloat.
      const typesetStyle = getComputedStyle(typeset);
      const tracks = typesetStyle.gridTemplateColumns
        .split(" ")
        .filter((token) => !token.startsWith("["))
        .map((token) => Number.parseFloat(token))
        .filter((value) => Number.isFinite(value));
      const leadingGutter = tracks[0] ?? Number.NaN;
      const measureWidth = tracks[1] ?? Number.NaN;
      const trailingGutter = tracks[2] ?? Number.NaN;
      const measureStart = typesetBox.left + leadingGutter;

      // Amendment 1's equality, evaluated by the ENGINE rather than restated in
      // JS: a transient hidden zero-height probe carrying the literal
      // declaration `width: min(var(--measure), 100% - 2 * var(--gutter))`,
      // mounted as a sibling of `.typeset` so its `100%` shares the grid
      // track's basis (asserted below), and given `.typeset`'s font so
      // `--measure`'s `68ch` resolves against the same face. Removed
      // immediately; the restored `.typeset` box is reported so the probe is
      // provably non-destructive.
      const probe = document.createElement("div");
      probe.style.fontFamily = typesetStyle.fontFamily;
      probe.style.fontSize = typesetStyle.fontSize;
      probe.style.fontWeight = typesetStyle.fontWeight;
      probe.style.fontStyle = typesetStyle.fontStyle;
      probe.style.width = "min(var(--measure), 100% - 2 * var(--gutter))";
      probe.style.height = "0";
      probe.style.visibility = "hidden";
      column.append(probe);
      const formulaDeclaration = probe.style.width;
      const formulaWidth = probe.getBoundingClientRect().width;
      const columnContentWidth = contentWidth(column);
      probe.remove();
      const typesetWidthAfterProbe = typeset.getBoundingClientRect().width;

      return {
        railInsideTypeset: rail.closest(".typeset") !== null,
        railInsideMeasure: rail.closest(".measure") !== null,
        railLeft: railBox.left,
        railLayoutWidth,
        railPaintedWidth: railBox.width,
        typesetLeft: typesetBox.left,
        typesetWidth: typesetBox.width,
        typesetContentWidth: contentWidth(typeset),
        typesetWidthAfterProbe,
        leadingGutter,
        trailingGutter,
        measureStart,
        measureWidth,
        measureEnd: measureStart + measureWidth,
        columnContentWidth,
        formulaDeclaration,
        formulaWidth,
        typesetCount: document.querySelectorAll(".typeset").length,
        viewportWidth,
      };
    },
    { railSelector: RAIL_SELECTOR, viewportWidth: PHONE_VIEWPORT.width },
  );
  expect(
    geometry,
    "both the rail and the reading grid resolved for the geometry comparison",
  ).not.toBeNull();
  if (!geometry) {
    throw new Error("the geometry probe found no rail or no reading grid");
  }
  console.log(`READ04-006 AC-3 geometry=${JSON.stringify(geometry)}`);

  expect(
    geometry.typesetCount,
    "the reading grid `.typeset` resolves to exactly one element",
  ).toBe(1);
  expect(
    geometry.railInsideTypeset,
    "the rail has no `.typeset` ancestor — it is page chrome, never a grid item",
  ).toBe(false);
  expect(
    geometry.railInsideMeasure,
    "the rail has no `.measure` ancestor — it is never inside the reading measure",
  ).toBe(false);

  // The rail box spans the viewport: left 0, width 390.
  expect(
    geometry.railLeft,
    "the rail starts at the left viewport edge",
  ).toBeCloseTo(0, 0);
  expect(
    geometry.railLayoutWidth,
    "the rail spans the full 390px viewport",
  ).toBeCloseTo(PHONE_VIEWPORT.width, 0);

  // The prose measure track is strictly narrower than the viewport …
  expect(
    geometry.measureWidth,
    `the prose measure track is strictly narrower than the ${PHONE_VIEWPORT.width}px viewport (measure ${geometry.measureWidth})`,
  ).toBeLessThan(PHONE_VIEWPORT.width - PX_EPSILON);
  // … and strictly right of the rail's left edge.
  expect(
    geometry.measureStart,
    `the prose measure track starts strictly right of the rail's left edge (measure ${geometry.measureStart}, rail ${geometry.railLeft})`,
  ).toBeGreaterThan(geometry.railLeft + PX_EPSILON);

  // Symmetric with the shipped gutter (DESIGN-006: 4px each side at 390px, so
  // a 382px measure) — asserted as the relationship, with the measured numbers
  // printed above.
  expect(
    geometry.trailingGutter,
    `the measure track is centred: equal gutters each side (leading ${geometry.leadingGutter}, trailing ${geometry.trailingGutter})`,
  ).toBeCloseTo(geometry.leadingGutter, 0);
  expect(
    geometry.measureWidth,
    `the measure track is the content box minus one gutter each side (content ${geometry.typesetContentWidth}, gutter ${geometry.leadingGutter}, measure ${geometry.measureWidth})`,
  ).toBeCloseTo(geometry.typesetContentWidth - 2 * geometry.leadingGutter, 0);

  // Amendment 1's equality: the measure track IS
  // `min(var(--measure), 100% - 2 * var(--gutter))`, evaluated by the engine.
  expect(
    geometry.formulaDeclaration,
    "the probe really carries the amended formula (a dropped declaration would silently measure `auto`)",
  ).toBe("min(var(--measure), 100% - 2 * var(--gutter))");
  expect(
    geometry.columnContentWidth,
    `the probe's \`100%\` shares the grid track's basis (column ${geometry.columnContentWidth}, typeset ${geometry.typesetContentWidth})`,
  ).toBeCloseTo(geometry.typesetContentWidth, 0);
  expect(
    geometry.measureWidth,
    `the measure track equals min(var(--measure), 100% - 2 * var(--gutter)) (track ${geometry.measureWidth}, formula ${geometry.formulaWidth})`,
  ).toBeCloseTo(geometry.formulaWidth, 0);
  expect(
    geometry.typesetWidthAfterProbe,
    "the transient formula probe left the reading grid unchanged",
  ).toBeCloseTo(geometry.typesetWidth, 0);

  // ── AC-4: no desktop furniture on the phone ────────────────────────────
  await expect(
    page.locator(OUTLINE_SELECTOR),
    "the >=1440px outline is present in the phone DOM (CSS-gated, not viewport-branched)",
  ).toHaveCount(1);
  const outline = await page.evaluate((selector) => {
    const element = document.querySelector(selector);
    if (!element) return null;
    const firstParagraph = document.querySelector(".typeset p");
    return {
      display: getComputedStyle(element).display,
      height: element.getBoundingClientRect().height,
      firstParagraphTop: firstParagraph
        ? firstParagraph.getBoundingClientRect().top
        : Number.NaN,
    };
  }, OUTLINE_SELECTOR);
  expect(outline, "the outline probe resolved").not.toBeNull();
  if (!outline) {
    throw new Error("the outline probe found no [data-document-outline]");
  }
  console.log(`READ04-006 AC-4 outline=${JSON.stringify(outline)}`);
  expect(outline.display, "the outline computes display:none at 390x844").toBe(
    "none",
  );
  expect(
    outline.height,
    "the outline contributes zero height to the phone layout",
  ).toBe(0);
  expect(
    outline.firstParagraphTop,
    `the first line of prose stays within the first screen (top ${outline.firstParagraphTop})`,
  ).toBeLessThan(PHONE_VIEWPORT.height);
  await attachScreenshot(page, "uc-read-04-phone-first-screen-390x844");

  // ── AC-2: the identical sweep under prefers-reduced-motion: reduce ─────
  const reduceEvidence = await sweepUnderReducedMotion(browser);
  console.log(
    `READ04-006 AC-2 reduce matches=${reduceEvidence.reduceMatches} animationDuration=${reduceEvidence.animationDuration} scaleX=${JSON.stringify(reduceEvidence.sweep.scaleX)}`,
  );
  expect(
    reduceEvidence.reduceMatches,
    "the second context genuinely matches (prefers-reduced-motion: reduce)",
  ).toBe(true);
  expect(
    parseCssDurationSeconds(reduceEvidence.animationDuration),
    `the blanket reduced-motion animation-duration override IS applied to the rail (computed ${reduceEvidence.animationDuration})`,
  ).toBeCloseTo(REDUCED_MOTION_DURATION_S, 9);
  if (test.info().project.name === "webkit") {
    // The locked verify command runs this lane, and `0.00001s` is the exact
    // literal the scenario recorded here. Chromium serializes the SAME value
    // as `1e-05s`, which the parsed assertion above already grades — this is
    // an ADDITIONAL pin on the measured engine, never a fallback away from it.
    expect(
      reduceEvidence.animationDuration,
      "WebKit serializes the applied override as the scenario's recorded literal",
    ).toBe("0.00001s");
  }
  assertSweepShape(reduceEvidence.sweep, "AC-2 reduced-motion context");
  expect(
    reduceEvidence.sweep.scaleX.every((value) => value === 1),
    "the reduced-motion series is not the duration-collapse signature (all ones)",
  ).toBe(false);
  expect(
    reduceEvidence.sweep.scaleX.every((value) => value === 0),
    "the reduced-motion series is not the animation-removed signature (all zeroes)",
  ).toBe(false);
});

type ReduceEvidence = {
  animationDuration: string;
  reduceMatches: boolean;
  sweep: Sweep;
};

/**
 * Repeat the identical sweep in a SECOND iPhone-14 context created with
 * `reducedMotion: 'reduce'`. The context is brand new and carries no storage,
 * so the reduce result can never be the first context's reused state — which
 * the media-query assertion pins directly.
 */
async function sweepUnderReducedMotion(
  browser: Browser,
): Promise<ReduceEvidence> {
  const context = await browser.newContext({
    ...devices["iPhone 14"],
    colorScheme: "light",
    reducedMotion: "reduce",
    viewport: { width: 390, height: 844 },
  });
  try {
    const page = await context.newPage();
    await openReader(page);
    await expect(
      page.locator(RAIL_SELECTOR),
      "the rail still exists under reduced motion — it is a position indicator, not decoration",
    ).toHaveCount(1);
    const probe = await page.evaluate((selector) => {
      const element = document.querySelector(selector);
      return {
        animationDuration: element
          ? getComputedStyle(element).animationDuration
          : null,
        reduceMatches: window.matchMedia("(prefers-reduced-motion: reduce)")
          .matches,
      };
    }, RAIL_SELECTOR);
    const sweep = await sweepTenSamples(page);
    return {
      animationDuration: probe.animationDuration ?? "",
      reduceMatches: probe.reduceMatches,
      sweep,
    };
  } finally {
    await context.close();
  }
}
