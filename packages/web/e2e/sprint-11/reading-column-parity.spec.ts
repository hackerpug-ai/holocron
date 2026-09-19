import { createHash } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";

import { expect, type Page, test } from "@playwright/test";

import {
  collectReadingMeasure,
  type ReadingMeasureEvidence,
  widthDivergencePct,
} from "../fixtures/reading-measure";
import {
  CHART_FILE_OBJECT_ID,
  DOC_12,
  FLOW_ARTIFACT_DIR,
  FLOW_ARTIFACT_PATH,
  FLOW_ID,
  FLOW_PNG_PATH,
  openRowDocument,
  PUBLIC_PATH,
  psqlRows,
  type ReadingWorld,
  readReadingWorld,
  signIn,
} from "./reading-column-world";

/**
 * LIB11-004 AC-1 — the sprint's locked gate flow
 * `UC-LIB-03/the-operator-reads-at-the-same-measure-and-figure-treatment-as-the-str`,
 * run in scenario order on the held default world: sign in through the real
 * /sign-in form, open /library, click row 8's title link (data-document-id
 * `00000000-0000-4000-8000-b0000000000c` — row 8 of 19, the LOWER of the two
 * rows titled `Edge Inference Cost Curves`), scroll and measure the operator
 * column with DESIGN11-002's one in-page collector, measure
 * `/d/share-e2e-figures` from a second, cookie-less context with the same
 * ruler, GET the 3 document-relative operator asset srcs with the context's
 * own cookies and sha256 them against file_objects.content_hash, then compose
 * records R1-R5 by hand from observed values, flush the artifact BEFORE the
 * late assertions, and write the side-by-side screenshot at the locked .png.
 *
 * The 5 loaded figures are 3 document_assets rows (the operator serves them
 * from /library/<id>/assets, the stranger from /d/<token>/assets) plus 2
 * figures whose absolute src is the origin's own /article/<token>/assets/...
 * route — the bytes are the same on both surfaces. The full-bleed chart spans
 * the operator's content pane (about 1,160px), so the treatment is asserted
 * as `wider than the measure`, never 1440.
 *
 * Honest-world rules: real-form sign-in only (the session cookie is minted
 * by BetterAuth into real D1 — never injected); the public context is the
 * one legal empty storageState; no request interception, no injected
 * cookies, no seeded rows; the Postgres oracle is read-only psql (SELECT
 * only). Every wait on a sprint-11 surface is bounded at 15s so a RED names
 * what it saw instead of riding the test timeout.
 *
 * GATED LANE (sprint-07..10 precedent): this file is excluded from every
 * default collection by playwright.config.ts and collected only for its own
 * gated invocation against the held default world — the locked run command
 * in human-flows.json (the verify on each AC of TASK-LIB11-004).
 */

/** The operator reading-column root (DESIGN11-001's product testid). */
const OPERATOR_ROOT = '[data-testid="document-reading-column"]';

/** The stranger's reading-column root (the shared public composition). */
const PUBLIC_ROOT = ".reading-column";

/** Viewport both surfaces are read at (the flow locks 1440x1000). */
const VIEWPORT = { width: 1440, height: 1000 };

/** Every wait on a sprint-11 surface is bounded at 15s (LIB10-006 finding). */
const SURFACE_TIMEOUT = 15_000;

/**
 * The five pinned artifact records of gate steps 30-34, byte-for-byte. The
 * records themselves are composed from observed values; these constants are
 * what the composed line must equal for the gate's greps to hit.
 */
const PIN_30 =
  '"figures": {"operator": 5, "public": 5}, "decoded": {"operator": 5, "public": 5}, "postgres_image_nodes": 5, "postgres_asset_rows": 3';
const PIN_31 =
  '"measure_px": {"operator": 672, "public": 672}, "within_5_percent": true, "wide_breaks_out": {"operator": true, "public": true}';
const PIN_32 =
  '"relative_base": {"operator": "/library/00000000-0000-4000-8000-b0000000000c/assets", "public": "/d/share-e2e-figures/assets"}, "absolute_srcs_identical": 2, "operator_asset_sha256_matches": 3, "operator_asset_cache_control": "private, no-store"';
const PIN_33 =
  '"word_count": {"operator": 328, "public": 328}, "contrast_at_least_7": true, "operator_only_controls_in_measure": 0, "element_kinds_equal": true';
const PIN_34 =
  '"chrome_hits": {"operator": 0, "public": 0}, "non_rule_borders": {"operator": 0, "public": 0}, "badges": {"operator": 0, "public": 0}, "interactive": {"operator": [5, 5, 1, 0], "public": [5, 5, 1, 0]}';

/**
 * The five artifact records, composed deliberately (never JSON.stringify)
 * and flushed BEFORE the late assertions, so a red run still reports what
 * it saw.
 */
const recordLines: string[] = [];

function flush() {
  mkdirSync(FLOW_ARTIFACT_DIR, { recursive: true });
  const lines = [`  "flow": "${FLOW_ID}"`];
  for (const line of recordLines) lines.push(`  ${line}`);
  writeFileSync(FLOW_ARTIFACT_PATH, `{\n${lines.join(",\n")}\n}\n`);
}

/**
 * Load every figure of one surface: scroll each one into view (the operator
 * column scrolls inside the shell's own pane and the non-first figures are
 * loading=lazy), then poll until every `figure > button > img` is decoded.
 * Bounded at the 15s surface timeout.
 */
async function loadEveryFigure(page: Page, root: string): Promise<number> {
  const figures = page.locator(`${root} .typeset figure`);
  const count = await figures.count();
  for (let index = 0; index < count; index += 1) {
    await figures
      .nth(index)
      .scrollIntoViewIfNeeded({ timeout: SURFACE_TIMEOUT });
  }
  await expect
    .poll(
      async () =>
        page.evaluate((rootSelector) => {
          let loaded = 0;
          const typeset = document
            .querySelector(rootSelector)
            ?.querySelector(".typeset");
          if (!typeset) return -1;
          for (const img of typeset.querySelectorAll<HTMLImageElement>(
            "figure > button > img",
          )) {
            if (img.complete && img.naturalWidth > 0) loaded += 1;
          }
          return loaded;
        }, root),
      { timeout: SURFACE_TIMEOUT },
    )
    .toBe(count);
  return count;
}

/** Measure one surface with DESIGN11-002's collector (throws, never zeros). */
function measure(page: Page, root: string): Promise<ReadingMeasureEvidence> {
  return page.evaluate(collectReadingMeasure, root);
}

/**
 * The provenance band's word count, parsed from the rendered text — never
 * from a constant. A band without `<n> words` fails the spec.
 */
async function bandWordCount(page: Page): Promise<number> {
  const text = (
    (await page.locator("[data-provenance-band]").textContent()) ?? ""
  )
    .replace(/\s+/g, " ")
    .trim();
  const match = /([\d,]+) words/.exec(text);
  if (!match) {
    throw new Error(
      `the provenance band ${JSON.stringify(text)} carries no word count ` +
        "(expected `<n> words`) — the provenance surface is broken " +
        "(fail-closed)",
    );
  }
  return Number(match[1].replace(/,/g, ""));
}

/**
 * Operator-only controls inside the measure: any share switch, any
 * `Share publicly` / `Ask about this` control inside the reading column.
 * The shared DocumentBody's own heading anchors, figure-enlarge buttons and
 * body link exist on BOTH surfaces by PRD design, so they are never
 * operator-only.
 */
function operatorOnlyControls(page: Page, root: string): Promise<number> {
  return page.evaluate((rootSelector) => {
    const column = document.querySelector(rootSelector);
    if (!column) return -1;
    let extras = 0;
    extras += column.querySelectorAll('[role="switch"]').length;
    const text = column.textContent ?? "";
    if (text.includes("Share publicly")) extras += 1;
    if (text.includes("Ask about this")) extras += 1;
    return extras;
  }, root);
}

/** Sorted `.typeset *` tagName inventory — the two mounts' element kinds. */
function elementKinds(page: Page, root: string): Promise<string> {
  return page.evaluate((rootSelector) => {
    const kinds: string[] = [];
    for (const element of document
      .querySelector(rootSelector)
      ?.querySelectorAll(".typeset *") ?? []) {
      kinds.push(element.tagName);
    }
    return kinds.sort().join(",");
  }, root);
}

test(FLOW_ID, async ({ browser }) => {
  test.setTimeout(600_000);

  // ── Fail-closed default-world check, straight from Postgres ─────────────
  const world: ReadingWorld = readReadingWorld();

  // ── The operator: real-form sign-in, row 8's title link ─────────────────
  const operatorContext = await browser.newContext({ viewport: VIEWPORT });
  const page = await operatorContext.newPage();
  await test.step("sign in through the real form", async () => {
    await signIn(page);
  });
  await test.step("open /library and click row 8's title link", async () => {
    await page.goto("/library");
    await openRowDocument(page, 7, DOC_12);
    await expect(page).toHaveURL(`http://127.0.0.1:8788/library/${DOC_12}`, {
      timeout: SURFACE_TIMEOUT,
    });
  });

  // ── Measure the operator's reading column ────────────────────────────────
  let operator: ReadingMeasureEvidence = {} as ReadingMeasureEvidence;
  let operatorWords = 0;
  await test.step("scroll and measure the operator column", async () => {
    await expect(
      page.locator('[data-testid="document-reading-column"]'),
      "the operator page renders the reading column (not the stub)",
    ).toBeVisible({ timeout: SURFACE_TIMEOUT });
    await expect(
      page.getByText("This document could not be found."),
      "the stub copy is gone on the sprint tree",
    ).toHaveCount(0);
    await loadEveryFigure(page, OPERATOR_ROOT);
    operator = await measure(page, OPERATOR_ROOT);
    operatorWords = await bandWordCount(page);
  });

  // ── The stranger: a cookie-less context on the real public URL ──────────
  const publicContext = await browser.newContext({
    storageState: { cookies: [], origins: [] },
    viewport: VIEWPORT,
  });
  const publicPage = await publicContext.newPage();
  let publicMeasure: ReadingMeasureEvidence = {} as ReadingMeasureEvidence;
  let publicWords = 0;
  await test.step("open /d/share-e2e-figures cookie-less and measure it", async () => {
    await publicPage.goto(PUBLIC_PATH);
    await loadEveryFigure(publicPage, PUBLIC_ROOT);
    publicMeasure = await measure(publicPage, PUBLIC_ROOT);
    publicWords = await bandWordCount(publicPage);
  });

  // ── Hash the 3 operator asset responses against Postgres ────────────────
  let shaMatches = 0;
  let cacheControlsAgree = 0;
  let chartBytesProven = false;
  await test.step("GET the document-relative operator srcs with the context's cookies", async () => {
    const relativeSrcs = operator.assetSrcs.filter((src) =>
      new URL(src).pathname.startsWith(`/library/${DOC_12}/assets/`),
    );
    const hashes = new Map(
      psqlRows(
        process.env.DATABASE_URL ?? "",
        `SELECT fo.id::text, fo.content_hash FROM document_assets da JOIN file_objects fo ON fo.id::text = da.file_object_id::text WHERE da.document_id = '${DOC_12}'`,
      ).map(([id, hash]) => [id, hash]),
    );
    for (const src of relativeSrcs) {
      const response = await page.request.get(src);
      const pathname = new URL(src).pathname;
      const fileObjectId = pathname.slice(pathname.lastIndexOf("/") + 1);
      const expectedHash = hashes.get(fileObjectId);
      const actualHash = createHash("sha256")
        .update(await response.body())
        .digest("hex");
      const cacheControl = (
        response.headers()["cache-control"] ?? ""
      ).toLowerCase();
      const contentType = (
        response.headers()["content-type"] ?? ""
      ).toLowerCase();
      if (
        response.status() === 200 &&
        contentType.startsWith("image/png") &&
        cacheControl === "private, no-store" &&
        expectedHash !== undefined &&
        actualHash === expectedHash
      ) {
        shaMatches += 1;
        if (fileObjectId === CHART_FILE_OBJECT_ID) chartBytesProven = true;
      }
      if (cacheControl === "private, no-store") cacheControlsAgree += 1;
    }
  });

  // ── Compose records R1-R5 by hand from observed values, flush, screenshot
  const relativeBase = (evidence: ReadingMeasureEvidence, prefix: string) => {
    const bases = evidence.assetPaths.filter((base) => base.startsWith(prefix));
    return bases.length > 0 && bases.every((base) => base === bases[0])
      ? bases[0]
      : bases.join("|");
  };
  const operatorBase = relativeBase(operator, "/library/");
  const publicBase = relativeBase(publicMeasure, "/d/");
  const absoluteSrcs = (evidence: ReadingMeasureEvidence) =>
    evidence.assetSrcs
      .filter((src) => new URL(src).pathname.startsWith("/article/"))
      .sort();
  const absoluteSrcsIdentical =
    absoluteSrcs(operator).length > 0 &&
    absoluteSrcs(operator).join("\n") === absoluteSrcs(publicMeasure).join("\n")
      ? absoluteSrcs(operator).length
      : 0;
  const widthDivergence =
    Math.round(
      (Math.abs(operator.measureTrackPx - publicMeasure.measureTrackPx) /
        Math.max(operator.measureTrackPx, publicMeasure.measureTrackPx)) *
        10000,
    ) / 100;
  const interactiveLine = (evidence: ReadingMeasureEvidence) =>
    [
      evidence.interactive.headingAnchor,
      evidence.interactive.figureEnlarge,
      evidence.interactive.bodyLink,
      evidence.interactive.other,
    ].join(", ");
  const operatorOnlyControlsInMeasure =
    (await operatorOnlyControls(page, OPERATOR_ROOT)) +
    operator.interactive.other;
  const elementKindsEqual =
    (await elementKinds(page, OPERATOR_ROOT)) ===
    (await elementKinds(publicPage, PUBLIC_ROOT));

  recordLines.push(
    `"figures": {"operator": ${operator.figures}, "public": ${publicMeasure.figures}}, "decoded": {"operator": ${operator.loadedFigures}, "public": ${publicMeasure.loadedFigures}}, "postgres_image_nodes": ${world.doc12ImageNodes}, "postgres_asset_rows": ${world.doc12AssetRows}`,
    `"measure_px": {"operator": ${operator.measureTrackPx}, "public": ${publicMeasure.measureTrackPx}}, "within_5_percent": ${widthDivergence <= 5}, "wide_breaks_out": {"operator": ${operator.fullBleedWidthPx[0] > 672}, "public": ${publicMeasure.fullBleedWidthPx[0] > 672}}`,
    `"relative_base": {"operator": ${JSON.stringify(operatorBase)}, "public": ${JSON.stringify(publicBase)}}, "absolute_srcs_identical": ${absoluteSrcsIdentical}, "operator_asset_sha256_matches": ${shaMatches}, "operator_asset_cache_control": ${cacheControlsAgree === operator.assetSrcs.filter((src) => new URL(src).pathname.startsWith(`/library/${DOC_12}/assets/`)).length && cacheControlsAgree > 0 ? JSON.stringify("private, no-store") : JSON.stringify("mixed")}`,
    `"word_count": {"operator": ${operatorWords}, "public": ${publicWords}}, "contrast_at_least_7": ${operator.inkContrast >= 7}, "operator_only_controls_in_measure": ${operatorOnlyControlsInMeasure}, "element_kinds_equal": ${elementKindsEqual}`,
    `"chrome_hits": {"operator": ${operator.chromeHits.length}, "public": ${publicMeasure.chromeHits.length}}, "non_rule_borders": {"operator": ${operator.nonRuleBorders.length}, "public": ${publicMeasure.nonRuleBorders.length}}, "badges": {"operator": ${operator.badges}, "public": ${publicMeasure.badges}}, "interactive": {"operator": [${interactiveLine(operator)}], "public": [${interactiveLine(publicMeasure)}]}`,
  );
  flush();

  // The locked .png: both surfaces side by side (operator left, public
  // right), composed in a scratch page from the two full-page buffers.
  await test.step("write the side-by-side screenshot", async () => {
    const operatorPng = await page.screenshot({ fullPage: true });
    const publicPng = await publicPage.screenshot({ fullPage: true });
    mkdirSync(FLOW_ARTIFACT_DIR, { recursive: true });
    const scratch = await publicContext.newPage();
    await scratch.setViewportSize({ width: 2880, height: 1000 });
    await scratch.setContent(
      `<body style="margin:0;display:flex;align-items:flex-start">` +
        `<img style="width:50%" src="data:image/png;base64,${operatorPng.toString("base64")}" alt="operator reading column">` +
        `<img style="width:50%" src="data:image/png;base64,${publicPng.toString("base64")}" alt="public page">` +
        `</body>`,
    );
    await scratch.screenshot({ path: FLOW_PNG_PATH, fullPage: true });
    await scratch.close();
  });

  // ── Late assertions: the flow's MUST list ────────────────────────────────
  await test.step("figures: 5 on both, 5 decoded on both, equal to Postgres", async () => {
    expect(operator.figures, "5 figures in the operator .typeset").toBe(5);
    expect(publicMeasure.figures, "5 figures in the public .typeset").toBe(5);
    expect(operator.loadedFigures, "all 5 operator figures decoded").toBe(5);
    expect(publicMeasure.loadedFigures, "all 5 public figures decoded").toBe(5);
    expect(world.doc12ImageNodes, "Postgres holds 5 image nodes").toBe(5);
    expect(world.doc12AssetRows, "Postgres holds 3 asset rows").toBe(3);
    expect(
      recordLines[0] === PIN_30,
      `gate step 30 record must be the pinned literal, composed: ${recordLines[0]}`,
    ).toBe(true);
  });

  await test.step("measure: the same 672px track, the chart breaks out on both", async () => {
    expect(operator.measureTrackPx, "operator measure track").toBe(672);
    expect(publicMeasure.measureTrackPx, "public measure track").toBe(672);
    expect(
      widthDivergencePct(operator.measureTrackPx, publicMeasure.measureTrackPx),
      "the two surfaces read within 5% of each other",
    ).toBeLessThanOrEqual(5);
    expect(
      operator.fullBleed,
      "exactly one authored wide figure (operator)",
    ).toBe(1);
    expect(
      publicMeasure.fullBleed,
      "exactly one authored wide figure (public)",
    ).toBe(1);
    expect(
      operator.fullBleedWidthPx[0],
      "the chart is wider than the measure in the operator pane",
    ).toBeGreaterThan(672);
    expect(
      publicMeasure.fullBleedWidthPx[0],
      "the chart is wider than the measure on the public page",
    ).toBeGreaterThan(672);
    expect(
      operator.assetSrcs.some((src) =>
        src.endsWith(`/${CHART_FILE_OBJECT_ID}`),
      ),
      "the wide figure is the pinned chart file object",
    ).toBe(true);
    expect(
      recordLines[1] === PIN_31,
      `gate step 31 record must be the pinned literal, composed: ${recordLines[1]}`,
    ).toBe(true);
  });

  await test.step("assets: authed route serves Postgres bytes, private no-store", async () => {
    expect(operatorBase, "operator document-relative base").toBe(
      `/library/${DOC_12}/assets`,
    );
    expect(publicBase, "public document-relative base").toBe(
      "/d/share-e2e-figures/assets",
    );
    expect(
      absoluteSrcsIdentical,
      "the 2 absolute origin srcs are identical on both surfaces",
    ).toBe(2);
    expect(shaMatches, "all 3 operator asset sha256s equal Postgres").toBe(3);
    expect(chartBytesProven, "the chart's own bytes match Postgres").toBe(true);
    expect(
      recordLines[2] === PIN_32,
      `gate step 32 record must be the pinned literal, composed: ${recordLines[2]}`,
    ).toBe(true);
  });

  await test.step("words, contrast and nothing operator-only inside the measure", async () => {
    expect(operatorWords, "operator band word count").toBe(328);
    expect(publicWords, "public band word count").toBe(328);
    await expect(page.locator("[data-provenance-band]")).toContainText(
      "2 min · 328 words",
    );
    await expect(publicPage.locator("[data-provenance-band]")).toContainText(
      "2 min · 328 words",
    );
    expect(
      operator.inkContrast,
      "operator body contrast is at least 7:1",
    ).toBeGreaterThanOrEqual(7);
    expect(
      operatorOnlyControlsInMeasure,
      "no operator-only control sits inside the measure",
    ).toBe(0);
    expect(elementKindsEqual, "both mounts render the same element kinds").toBe(
      true,
    );
    expect(
      recordLines[3] === PIN_33,
      `gate step 33 record must be the pinned literal, composed: ${recordLines[3]}`,
    ).toBe(true);
  });

  await test.step("chrome, borders, badges and the shared interactive census", async () => {
    expect(
      operator.chromeHits,
      "no chrome inside the operator measure",
    ).toEqual([]);
    expect(
      publicMeasure.chromeHits,
      "no chrome inside the public measure",
    ).toEqual([]);
    expect(
      operator.nonRuleBorders,
      "operator borders are --paper-rule only",
    ).toEqual([]);
    expect(
      publicMeasure.nonRuleBorders,
      "public borders are --paper-rule only",
    ).toEqual([]);
    expect(operator.badges, "no badges in the operator measure").toBe(0);
    expect(publicMeasure.badges, "no badges in the public measure").toBe(0);
    expect(operator.interactive, "operator interactive census").toEqual({
      headingAnchor: 5,
      figureEnlarge: 5,
      bodyLink: 1,
      other: 0,
    });
    expect(publicMeasure.interactive, "public interactive census").toEqual({
      headingAnchor: 5,
      figureEnlarge: 5,
      bodyLink: 1,
      other: 0,
    });
    expect(
      recordLines[4] === PIN_34,
      `gate step 34 record must be the pinned literal, composed: ${recordLines[4]}`,
    ).toBe(true);
  });

  await test.step("the artifact is valid JSON with each record exactly once", async () => {
    const artifact = await import("node:fs").then((fs) =>
      fs.readFileSync(FLOW_ARTIFACT_PATH, "utf8"),
    );
    const parsed = JSON.parse(artifact) as Record<string, unknown>;
    expect(parsed.flow, "the artifact names the flow").toBe(FLOW_ID);
    for (const pin of [PIN_30, PIN_31, PIN_32, PIN_33, PIN_34]) {
      expect(
        artifact.split(pin).length - 1,
        `record occurs exactly once: ${pin.slice(0, 48)}…`,
      ).toBe(1);
    }
  });
});
