import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import {
  type Browser,
  devices,
  expect,
  type Page,
  test,
} from "@playwright/test";

import { artifactDir, REPO_ROOT } from "./fixtures/canonical-reader-fixture";

/**
 * DESIGN-010 — the heading anchor's 44x44 tap floor at coarse pointers.
 *
 * `07-ui-infrastructure.md:383` names a `>=44x44 CSS px (--tap-min)` floor for
 * touch targets AND names this file's method verbatim ("Playwright
 * bounding-box assertion on every interactive element at 390px with a
 * touch-emulating context"). Nothing ever ran it. This spec is that
 * assertion, against the REAL built Worker serving the REAL seeded
 * `share-e2e-long` document — never a Storybook frame, never injected markup.
 *
 * Four graded cases, one per acceptance criterion:
 *
 *   AC-1  coarse pointer, 390x844: all 14 `.typeset h2 a[href^="#"]` boxes
 *         measure >=44 in BOTH axes (17 x 32 at HEAD). Evidence: screenshot.
 *   AC-2  fine pointer, 1440x900: the same anchor keeps its typographic box
 *         (<44 in both axes), computes opacity "0" at rest and "1" on hover,
 *         and the box is identical in both states — the coarse floor must not
 *         leak across the media query into the reading measure.
 *   AC-3  the floor is CSS, not script: with `javaScriptEnabled: false` the
 *         14 anchors still render at >=44x44 with intact `#` fragments, and
 *         `verify:public-tree` still exits 0 with `error.tsx` the only
 *         client-directive file. Evidence: stdout.
 *   AC-4  the coarse glyph is SIZED, never suppressed: in a `(hover: none)`
 *         context all 14 anchors compute opacity "0.6" and a non-`none`
 *         display, the landed diff touches zero `.spec/prds/` paths, and
 *         HeadingAnchor's doc comment quotes the truncated PRD line and marks
 *         it UNRESOLVED rather than resolving it in code.
 *
 * ENGINE-AGNOSTIC BY CONSTRUCTION. Each case builds its own context from an
 * explicit device descriptor rather than riding the project's default, so the
 * pointer world under test is the one the case names in BOTH configured
 * projects. Measured on Playwright 1.62.1: `devices['iPhone 14']` reports
 * `(pointer: coarse)` and `(hover: none)` in chromium AND webkit;
 * `devices['Desktop Chrome']` reports `(pointer: fine)` in both. A pointer
 * world an engine refuses to emulate is therefore a real finding here, and
 * fails loudly — it is never routed around.
 *
 * Environment: the built Worker answers `E2E_BASE_URL` (default
 * `http://127.0.0.1:8788`) and is never booted from here — see
 * `playwright.config.ts`. The seeded long-form document `share-e2e-long`
 * (PLAT-005) must already be published in the non-production Postgres the
 * origin reads; `pnpm e2e:web` cold-boots and seeds that whole stack.
 */

const BASE_URL = (process.env.E2E_BASE_URL ?? "http://127.0.0.1:8788").replace(
  /\/+$/,
  "",
);
const ARTIFACTS_DIR = artifactDir("DESIGN-010");

/** Every heading anchor in the reading column, scoped through `.typeset`. */
const ANCHOR_SELECTOR = '.typeset h2 a[href^="#"]';
/** One anchor per seeded `##` heading in the committed long-form fixture. */
const SEEDED_H2_COUNT = 14;
/** A named seeded heading — proves the page under test is the real seed. */
const GATE_ANCHOR_SELECTOR =
  '.typeset h2 a[href="#memory-bandwidth-the-quiet-ceiling"]';
const GATE_ANCHOR_HREF = "#memory-bandwidth-the-quiet-ceiling";
const DOCUMENT_TITLE = "Edge Inference Cost Curves";

/** `--tap-min` (styles/tokens.css:150). Consumed here, never redefined. */
const TAP_MIN_PX = 44;

/** The PRD cell this task flags. Truncated mid-word in the source file. */
const PRD_LINE_REF =
  ".spec/prds/web-client/10-technical-requirements/07-ui-infrastructure.md:383";
const TRUNCATED_PRD_LINE =
  "Heading-anchor affordances revealed only at (hover:hover) and (pointer:fine); at coarse pointers no gl";

const HEADING_ANCHOR_PATH = path.join(
  REPO_ROOT,
  "packages/web/components/molecules/HeadingAnchor.tsx",
);
const PUBLIC_TREE_GUARD_PATH = path.join(
  REPO_ROOT,
  "packages/web/scripts/verify-public-tree.mjs",
);
const ONLY_CLIENT_FILE = "packages/web/app/(public)/d/[token]/error.tsx";

/**
 * The phone world. `devices['iPhone 14']` carries `isMobile` + `hasTouch`,
 * which is what makes `(pointer: coarse)` match; its own descriptor viewport
 * is 390x664 and 844 is its SCREEN height, so the task's pinned 390x844
 * reading context is spelled out explicitly here.
 */
const COARSE_CONTEXT = {
  ...devices["iPhone 14"],
  viewport: { width: 390, height: 844 },
  colorScheme: "light",
} as const;

/** The desktop world at the width `07-ui-infrastructure.md:116` names. */
const FINE_CONTEXT = {
  ...devices["Desktop Chrome"],
  viewport: { width: 1440, height: 900 },
  colorScheme: "light",
} as const;

type Box = { width: number; height: number };
type AnchorSample = {
  href: string;
  width: number;
  height: number;
  opacity: string;
  display: string;
  minWidth: string;
  minHeight: string;
};

/**
 * Collect every heading anchor's used geometry and the computed properties
 * the four criteria grade. `page.evaluate` ships only this body, so the
 * selector is passed in rather than closed over.
 */
function collectAnchorSamples(selector: string): AnchorSample[] {
  return Array.from(document.querySelectorAll(selector)).map((element) => {
    const rect = element.getBoundingClientRect();
    const computed = getComputedStyle(element);
    return {
      href: element.getAttribute("href") ?? "",
      width: rect.width,
      height: rect.height,
      opacity: computed.opacity,
      display: computed.display,
      minWidth: computed.minWidth,
      minHeight: computed.minHeight,
    };
  });
}

/**
 * The heading line boxes the anchors sit in. Recorded (not asserted) at both
 * pointer worlds so the RED and GREEN evidence carry the reading column's
 * vertical rhythm side by side — the anti-pattern this task must not commit
 * is growing the h2's line box, and a number is the only honest way to say
 * whether it moved.
 */
function collectHeadingBoxes() {
  return Array.from(document.querySelectorAll(".typeset h2")).map((element) => {
    const rect = element.getBoundingClientRect();
    return { width: rect.width, height: rect.height };
  });
}

/** The pointer world the browser actually reports for the open context. */
function readPointerWorld() {
  return {
    coarse: matchMedia("(pointer: coarse)").matches,
    fine: matchMedia("(pointer: fine)").matches,
    hoverNone: matchMedia("(hover: none)").matches,
  };
}

/**
 * Open the real seeded long-form document through the built Worker and prove
 * it is the real seed rather than a placeholder shell.
 */
async function openSeededLongDocument(page: Page): Promise<void> {
  const response = await page.goto(`${BASE_URL}/d/share-e2e-long`, {
    waitUntil: "load",
  });
  expect(
    response?.status(),
    "the built Worker serves the seeded document",
  ).toBe(200);
  await expect(
    page.locator(".reading-title"),
    "the seeded long-form document title renders",
  ).toContainText(DOCUMENT_TITLE);
}

async function attachScreenshot(page: Page, name: string): Promise<void> {
  const file = path.join(
    ARTIFACTS_DIR,
    `${name}-${test.info().project.name}.png`,
  );
  await page.screenshot({ path: file, fullPage: false });
  await test.info().attach(name, { path: file, contentType: "image/png" });
}

async function recordEvidence(name: string, payload: unknown): Promise<void> {
  const file = path.join(
    ARTIFACTS_DIR,
    `${name}-${test.info().project.name}.json`,
  );
  writeFileSync(file, `${JSON.stringify(payload, null, 2)}\n`, "utf8");
  await test
    .info()
    .attach(name, { path: file, contentType: "application/json" });
}

/** Open a context, run the body, and always close the context. */
async function withContext(
  browser: Browser,
  options: Parameters<Browser["newContext"]>[0],
  body: (page: Page) => Promise<void>,
): Promise<void> {
  const context = await browser.newContext(options);
  const page = await context.newPage();
  try {
    await body(page);
  } finally {
    await context.close();
  }
}

/**
 * Every path this change touches, committed on the branch OR still in the
 * working tree: `git diff <merge-base> --` compares the trunk fork point to
 * the working tree, so a `.spec/prds/` edit cannot hide in either place.
 */
function changedPathsSinceTrunk(): string[] {
  const git = (args: string[]) =>
    execFileSync("git", ["-C", REPO_ROOT, ...args], {
      encoding: "utf8",
    }).trim();
  let base: string;
  try {
    base = git(["merge-base", "HEAD", "main"]);
  } catch {
    base = "HEAD";
  }
  const output = git(["diff", "--name-only", base, "--"]);
  return output ? output.split("\n").filter(Boolean) : [];
}

type PublicTreeGuardResult = {
  exitCode: number;
  clientFiles: string[];
  output: string;
};

/** Run the landed UI-003 source-level guard and parse its report. */
function runPublicTreeGuard(): PublicTreeGuardResult {
  let output = "";
  let exitCode = 0;
  try {
    output = execFileSync("node", [PUBLIC_TREE_GUARD_PATH], {
      encoding: "utf8",
    });
  } catch (error) {
    const failure = error as {
      status?: number;
      stdout?: string;
      stderr?: string;
    };
    exitCode = failure.status ?? 1;
    output = `${failure.stdout ?? ""}${failure.stderr ?? ""}`;
  }
  const lines = output.split("\n");
  const clientFiles: string[] = [];
  const start = lines.findIndex((line) =>
    line.startsWith("allowed_client_files:"),
  );
  if (start >= 0) {
    for (const line of lines.slice(start + 1)) {
      if (!line.startsWith("  ")) break;
      clientFiles.push(line.trim());
    }
  }
  return { exitCode, clientFiles, output };
}

test("DESIGN-010/every-heading-anchor-clears-the-44px-tap-floor-at-coarse-pointers", async ({
  browser,
}) => {
  await withContext(browser, { ...COARSE_CONTEXT }, async (page) => {
    await openSeededLongDocument(page);

    const world = await page.evaluate(readPointerWorld);
    expect(world.coarse, "the phone context matches (pointer: coarse)").toBe(
      true,
    );

    await expect(
      page.locator('.typeset h2 a[href^="#"]'),
      "one heading anchor per seeded ## heading in the .typeset column",
    ).toHaveCount(SEEDED_H2_COUNT);
    await expect(
      page.locator(GATE_ANCHOR_SELECTOR),
      "the named seeded heading resolves to exactly one .typeset anchor",
    ).toHaveCount(1);

    const samples = await page.evaluate(collectAnchorSamples, ANCHOR_SELECTOR);
    const headingBoxes = await page.evaluate(collectHeadingBoxes);
    const minWidth = Math.min(...samples.map((sample) => sample.width));
    const minHeight = Math.min(...samples.map((sample) => sample.height));
    const smallest = samples.reduce((worst, sample) =>
      Math.min(sample.width, sample.height) <
      Math.min(worst.width, worst.height)
        ? sample
        : worst,
    );

    await recordEvidence("ac1-coarse-anchor-boxes", {
      world,
      minWidth,
      minHeight,
      samples,
      headingBoxes,
    });
    await attachScreenshot(page, "ac1-coarse-first-screen");
    console.log(
      `DESIGN-010 coarse anchors=${samples.length} min_w=${minWidth} min_h=${minHeight} smallest_href=${smallest.href} h2_heights=${[...new Set(headingBoxes.map((box) => box.height))].join("|")}`,
    );

    expect(
      minWidth,
      `the narrowest of ${samples.length} coarse-pointer anchors is ${minWidth}px wide (href ${smallest.href}); --tap-min is ${TAP_MIN_PX}`,
    ).toBeGreaterThanOrEqual(TAP_MIN_PX);
    expect(
      minHeight,
      `the shortest of ${samples.length} coarse-pointer anchors is ${minHeight}px tall (href ${smallest.href}); --tap-min is ${TAP_MIN_PX}`,
    ).toBeGreaterThanOrEqual(TAP_MIN_PX);
    expect(
      samples.filter((sample) => sample.minWidth === "auto"),
      "no anchor may compute min-width: auto while (pointer: coarse) matches",
    ).toEqual([]);
    expect(
      samples.map((sample) => sample.href),
      "the named seeded heading is one of the measured anchors",
    ).toContain(GATE_ANCHOR_HREF);
  });
});

test("DESIGN-010/the-fine-pointer-glyph-keeps-its-typographic-box-and-hover-reveal", async ({
  browser,
}) => {
  await withContext(browser, { ...FINE_CONTEXT }, async (page) => {
    await openSeededLongDocument(page);

    const world = await page.evaluate(readPointerWorld);
    expect(world.fine, "the desktop context matches (pointer: fine)").toBe(
      true,
    );
    expect(
      world.coarse,
      "the desktop context must NOT match (pointer: coarse)",
    ).toBe(false);

    await expect(
      page.locator('.typeset h2 a[href^="#"]'),
      "the .typeset heading anchors render at fine pointers too",
    ).toHaveCount(SEEDED_H2_COUNT);

    const heading = page.locator(".typeset h2").first();
    const anchor = page.locator(ANCHOR_SELECTOR).first();
    const readAnchor = () =>
      anchor.evaluate((element) => {
        const rect = element.getBoundingClientRect();
        return {
          width: rect.width,
          height: rect.height,
          opacity: getComputedStyle(element).opacity,
        };
      });
    const readHeadingBox = (): Promise<Box> =>
      heading.evaluate((element) => {
        const rect = element.getBoundingClientRect();
        return { width: rect.width, height: rect.height };
      });

    const rest = await readAnchor();
    const headingAtRest = await readHeadingBox();

    await heading.hover();
    await expect
      .poll(async () => (await readAnchor()).opacity, {
        message: "the fine-pointer glyph reveals on heading hover",
      })
      .toBe("1");
    const hovered = await readAnchor();
    const headingHovered = await readHeadingBox();

    await recordEvidence("ac2-fine-anchor-box", {
      world,
      rest,
      hovered,
      headingAtRest,
      headingHovered,
    });
    await attachScreenshot(page, "ac2-fine-hovered-heading");
    console.log(
      `DESIGN-010 fine rest=${rest.width}x${rest.height}@${rest.opacity} hover=${hovered.width}x${hovered.height}@${hovered.opacity} h2=${headingAtRest.width}x${headingAtRest.height}`,
    );

    expect(
      rest.width,
      `at fine pointers the glyph keeps its typographic width (measured ${rest.width}px)`,
    ).toBeLessThan(TAP_MIN_PX);
    expect(
      rest.height,
      `at fine pointers the glyph keeps its typographic height (measured ${rest.height}px)`,
    ).toBeLessThan(TAP_MIN_PX);
    expect(rest.opacity, "the glyph is hidden at rest at fine pointers").toBe(
      "0",
    );
    expect(
      rest.opacity,
      "the coarse 0.6 value must not leak across the media query",
    ).not.toBe("0.6");
    expect(
      { width: hovered.width, height: hovered.height },
      "revealing the glyph changes opacity only — never its box",
    ).toEqual({ width: rest.width, height: rest.height });
    expect(
      headingHovered,
      "the heading's own box is unchanged by the reveal",
    ).toEqual(headingAtRest);
  });
});

test("DESIGN-010/the-tap-floor-holds-with-javascript-disabled", async ({
  browser,
}) => {
  await withContext(
    browser,
    { ...COARSE_CONTEXT, javaScriptEnabled: false },
    async (page) => {
      await openSeededLongDocument(page);

      await expect(
        page.locator('.typeset h2 a[href^="#"]'),
        "the .typeset heading anchors are server-rendered, not mounted by script",
      ).toHaveCount(SEEDED_H2_COUNT);

      // With no script engine the measurement has to come from the runner
      // side: `page.evaluate` cannot run in this context by construction.
      const anchors = page.locator(ANCHOR_SELECTOR);
      const samples: { href: string; width: number; height: number }[] = [];
      for (let index = 0; index < SEEDED_H2_COUNT; index += 1) {
        const element = anchors.nth(index);
        const box = await element.boundingBox();
        if (!box) {
          throw new Error(
            `heading anchor ${index} has no layout box with JavaScript disabled`,
          );
        }
        samples.push({
          href: (await element.getAttribute("href")) ?? "",
          width: box.width,
          height: box.height,
        });
      }
      const minWidth = Math.min(...samples.map((sample) => sample.width));
      const minHeight = Math.min(...samples.map((sample) => sample.height));
      const guard = runPublicTreeGuard();

      await recordEvidence("ac3-js-disabled", {
        minWidth,
        minHeight,
        samples,
        guard,
      });
      console.log(
        `DESIGN-010 js-disabled anchors=${samples.length} min_w=${minWidth} min_h=${minHeight} public_tree_exit=${guard.exitCode} client_files=${guard.clientFiles.join(",")}`,
      );

      expect(
        minWidth,
        `the narrowest anchor with JavaScript disabled is ${minWidth}px wide`,
      ).toBeGreaterThanOrEqual(TAP_MIN_PX);
      expect(
        minHeight,
        `the shortest anchor with JavaScript disabled is ${minHeight}px tall`,
      ).toBeGreaterThanOrEqual(TAP_MIN_PX);
      expect(
        samples.filter((sample) => !/^#.+/.test(sample.href)),
        "every anchor keeps a non-empty # fragment with JavaScript disabled",
      ).toEqual([]);
      expect(guard.exitCode, "verify:public-tree exits 0").toBe(0);
      expect(
        guard.clientFiles,
        "error.tsx is still the only client-directive file under app/(public)",
      ).toEqual([ONLY_CLIENT_FILE]);
    },
  );
});

test("DESIGN-010/the-coarse-pointer-glyph-is-visible-not-suppressed", async ({
  browser,
}) => {
  await withContext(browser, { ...COARSE_CONTEXT }, async (page) => {
    await openSeededLongDocument(page);

    const world = await page.evaluate(readPointerWorld);
    expect(
      world.hoverNone,
      "the phone context matches (hover: none) — nothing there can reveal a hover-hidden affordance",
    ).toBe(true);

    await expect(
      page.locator('.typeset h2 a[href^="#"]'),
      "the .typeset heading anchors are present on the phone render",
    ).toHaveCount(SEEDED_H2_COUNT);
    await expect(
      page.locator(ANCHOR_SELECTOR).first(),
      "the first heading anchor is reported visible by the runner",
    ).toBeVisible();

    const samples = await page.evaluate(collectAnchorSamples, ANCHOR_SELECTOR);
    const changedPaths = changedPathsSinceTrunk();
    const componentSource = readFileSync(HEADING_ANCHOR_PATH, "utf8");

    await recordEvidence("ac4-coarse-visibility", {
      world,
      samples,
      changedPaths,
    });
    await attachScreenshot(page, "ac4-coarse-glyph-visible");
    console.log(
      `DESIGN-010 coarse-visible opacities=${[...new Set(samples.map((sample) => sample.opacity))].join("|")} prd_paths_touched=${changedPaths.filter((file) => file.startsWith(".spec/prds/")).length}`,
    );

    expect(
      samples.filter((sample) => sample.opacity !== "0.6"),
      "every coarse-pointer anchor stays dim-but-present at opacity 0.6",
    ).toEqual([]);
    expect(
      samples.filter((sample) => sample.display === "none"),
      "no coarse-pointer anchor may be display: none",
    ).toEqual([]);
    expect(
      changedPaths.filter((file) => file.startsWith(".spec/prds/")),
      "the PRD contradiction is reported, never edited away",
    ).toEqual([]);
    expect(
      componentSource.includes(TRUNCATED_PRD_LINE),
      `HeadingAnchor's doc comment must quote ${PRD_LINE_REF} verbatim`,
    ).toBe(true);
    expect(
      componentSource.includes("07-ui-infrastructure.md:383") &&
        componentSource.includes("UNRESOLVED"),
      `HeadingAnchor's doc comment must name ${PRD_LINE_REF} and mark it UNRESOLVED`,
    ).toBe(true);
  });
});
