import { mkdirSync, statSync, writeFileSync } from "node:fs";

import { expect, type Page, test } from "@playwright/test";

import {
  collectReadingMeasure,
  type ReadingMeasureEvidence,
} from "../fixtures/reading-measure";
import {
  DOC_18,
  FLOW_ARTIFACT_DIR,
  openRowDocument,
  psqlRows,
  type ReadingWorld,
  readReadingWorld,
  signIn,
} from "./reading-column-world";

/**
 * LIB11-005 AC-1 — the sprint's locked gate flow 2
 * `UC-LIB-03/citations-and-anchors-work-inside-the-operator-s-own-view`,
 * run in scenario order on the held default world: sign in through the real
 * /sign-in form with the clipboard granted as a REAL browser permission,
 * open /library, click row 2's title link (data-document-id
 * `00000000-0000-4000-8000-b00000000012` — row 2 of 19, the UPPER of the two
 * rows titled `Edge Inference Cost Curves`), prove the one stored citation
 * renders with its source title and absolute href on the operator column AND
 * on /d/share-e2e-long from a second, cookie-less context, click it and
 * record the main-frame navigation request, prove the 14 heading ids equal
 * the public page's, click the `Latency under batch load` anchor, read the
 * REAL clipboard, reopen the copied URL in a fresh page of the same
 * signed-in context with the heading landing inside the reading pane, measure
 * the long column on both surfaces with DESIGN11-002's one collector, then
 * compose records H1-H3 by hand from observed values, flush the artifact
 * BEFORE the late assertions, and write the screenshot at the locked .png.
 *
 * The Postgres oracle is read-only psql: the citations rows for document 18
 * (count, source_title, source_url — TC-4) and the heading count from
 * readReadingWorld (the gate's `regexp_count(content, '^## ', 1, 'n')`).
 * Citation parity is computed from those rows at run time — never a constant.
 *
 * Honest-world rules (the governed surface policy): the citation follow is
 * OBSERVED with page.waitForRequest — no request interception of any kind,
 * no injected cookies, no init scripts; the clipboard is read only through
 * the context's real permission grant; the public context is the one legal
 * empty storageState. After the observed citation navigation the spec returns
 * with page.goto('/library/<id>'), never a history walk, so nothing depends
 * on the destination answering. Every wait on a sprint-11 surface is bounded
 * at 15s so a RED names what it saw instead of riding the test timeout.
 *
 * GATED LANE (sprint-07..10 precedent): this file is excluded from every
 * default collection by playwright.config.ts and collected only for its own
 * gated invocation against the held default world — the locked run command
 * in human-flows.json (the verify on each AC of TASK-LIB11-005).
 */

/** The locked flow id — the spec's test title, byte-for-byte. */
const FLOW_2_ID =
  "UC-LIB-03/citations-and-anchors-work-inside-the-operator-s-own-view";

/** The locked flow's declared artifact path (human-flows.json). */
const FLOW_2_ARTIFACT_PATH = `${FLOW_ARTIFACT_DIR}/UC-LIB-03-citations-and-anchors-work-inside-the-operator-s-own-view.json`;

/** The locked screenshot path beside the artifact (gate step 44). */
const FLOW_2_PNG_PATH = `${FLOW_ARTIFACT_DIR}/UC-LIB-03-citations-and-anchors-work-inside-the-operator-s-own-view.png`;

/** The operator reading-column root (DESIGN11-001's product testid). */
const OPERATOR_ROOT = '[data-testid="document-reading-column"]';

/** The stranger's reading-column root (the shared public composition). */
const PUBLIC_ROOT = ".reading-column";

/** Viewport both surfaces are read at (the flow locks 1440x1000). */
const VIEWPORT = { width: 1440, height: 1000 };

/** Every wait on a sprint-11 surface is bounded at 15s (LIB10-006 finding). */
const SURFACE_TIMEOUT = 15_000;

/** The held stack's serving origin — the clipboard record pins it. */
const SERVING_ORIGIN = "http://127.0.0.1:8788";

/** The anchor heading this flow copies (gate step 38). */
const ANCHOR_HEADING = "Latency under batch load";
const ANCHOR_SLUG = "latency-under-batch-load";

/**
 * The three pinned artifact records of gate steps 41-43, byte-for-byte. The
 * records themselves are composed from observed values; these constants are
 * what the composed line must equal for the gate's greps to hit.
 */
const PIN_41 =
  '"citations": {"operator": 1, "public": 1, "postgres": 1}, "citation_text": "Holocron edge inference benchmark corpus", "citation_href": "https://example.com/e2e-long-form-edge-inference-cost-curves", "followed_request": "https://example.com/e2e-long-form-edge-inference-cost-curves"';
const PIN_42 =
  '"headings": {"operator": 14, "public": 14, "postgres": 14}, "heading_ids_equal": true, "anchor_slug": "latency-under-batch-load", "public_slug": "latency-under-batch-load", "clipboard": "http://127.0.0.1:8788/library/00000000-0000-4000-8000-b00000000012#latency-under-batch-load", "reopened_heading_in_view": true';
const PIN_43 =
  '"word_count": {"operator": 4925, "public": 4925}, "contrast_at_least_7": true, "chrome_hits": {"operator": 0, "public": 0}, "chars_per_line_45_to_75": true';

/**
 * The three artifact records, composed deliberately (never JSON.stringify of
 * the whole object) and flushed BEFORE the late assertions, so a red run
 * still reports what it saw.
 */
const recordLines: string[] = [];

function flush() {
  mkdirSync(FLOW_ARTIFACT_DIR, { recursive: true });
  const lines = [`  "flow": "${FLOW_2_ID}"`];
  for (const line of recordLines) lines.push(`  ${line}`);
  writeFileSync(FLOW_2_ARTIFACT_PATH, `{\n${lines.join(",\n")}\n}\n`);
}

/** One stored citation rendered in a surface's .typeset, read from the DOM. */
type CitationObservation = {
  count: number;
  text: string;
  href: string;
  hrefAbsoluteHttps: boolean;
};

/**
 * Count the .typeset anchors whose resolved href equals one of the stored
 * citations.source_url values, and read the first match's text and href.
 * The comparison runs against the DOM-RESOLVED href, so a citation rendered
 * with a relative href resolves under this origin and can never match a
 * stored absolute source URL (the negative control).
 */
function citationsOn(
  page: Page,
  storedUrls: string[],
): Promise<CitationObservation> {
  return page.evaluate((urls: string[]) => {
    const typeset = document.querySelector(".typeset");
    if (!typeset) throw new Error("no .typeset rendered on this surface");
    const stored = new Set(urls);
    let count = 0;
    let text = "";
    let href = "";
    for (const anchor of typeset.querySelectorAll<HTMLAnchorElement>(
      "a[href]",
    )) {
      if (!stored.has(anchor.href)) continue;
      count += 1;
      if (count === 1) {
        text = (anchor.textContent ?? "").trim();
        href = anchor.href;
      }
    }
    return {
      count,
      text,
      href,
      hrefAbsoluteHttps: href.startsWith("https://"),
    };
  }, storedUrls);
}

/** Every `.typeset h2` id on a surface, in document order. */
function headingIds(page: Page): Promise<string[]> {
  return page.evaluate(() =>
    [...document.querySelectorAll(".typeset h2")].map((h) => h.id),
  );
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

/** Measure one surface with DESIGN11-002's collector (throws, never zeros). */
function measure(page: Page, root: string): Promise<ReadingMeasureEvidence> {
  return page.evaluate(collectReadingMeasure, root);
}

/**
 * Whether the heading's top edge sits inside the AppShell reading pane — the
 * pane is the heading's nearest scrollable ancestor (AppShell's nested
 * overflow container), never the window.
 */
function reopenedHeadingInView(page: Page, slug: string) {
  return page.evaluate((headingId: string) => {
    const heading = document.getElementById(headingId);
    if (!heading) {
      throw new Error(`no #${headingId} heading in the reopened page`);
    }
    let pane: HTMLElement | null = heading as HTMLElement;
    while (pane) {
      const overflowY = getComputedStyle(pane).overflowY;
      if (overflowY === "auto" || overflowY === "scroll") break;
      pane = pane.parentElement;
    }
    if (!pane) {
      throw new Error("no scrollable reading pane ancestor above the heading");
    }
    const headingTop = heading.getBoundingClientRect().top;
    const paneRect = pane.getBoundingClientRect();
    return {
      inView: headingTop >= paneRect.top - 1 && headingTop < paneRect.bottom,
      headingTop,
      paneTop: paneRect.top,
      paneBottom: paneRect.bottom,
    };
  }, slug);
}

test(FLOW_2_ID, async ({ browser }) => {
  test.setTimeout(600_000);

  // ── Fail-closed default-world check, straight from Postgres ─────────────
  const world: ReadingWorld = readReadingWorld();

  // ── The Postgres citations oracle (TC-4) — computed, never a constant ───
  const citationRows = psqlRows(
    process.env.DATABASE_URL ?? "",
    `SELECT source_title, source_url FROM citations WHERE document_id = '${DOC_18}'`,
  );
  const postgresCitations = citationRows.length;
  const storedUrls = citationRows.map(([, url]) => url);
  const citationTitle = citationRows[0]?.[0] ?? "";
  const citationHref = citationRows[0]?.[1] ?? "";

  // ── The operator: real permission grant, real-form sign-in, row 2 ───────
  const operatorContext = await browser.newContext({ viewport: VIEWPORT });
  await operatorContext.grantPermissions(
    ["clipboard-read", "clipboard-write"],
    { origin: SERVING_ORIGIN },
  );
  const page = await operatorContext.newPage();
  await test.step("sign in through the real form", async () => {
    await signIn(page);
  });
  await test.step("open /library and click row 2's title link", async () => {
    await page.goto("/library");
    await openRowDocument(page, 1, DOC_18);
    await expect(page).toHaveURL(`${SERVING_ORIGIN}/library/${DOC_18}`, {
      timeout: SURFACE_TIMEOUT,
    });
  });

  await test.step("the operator page renders the reading column", async () => {
    // The product testid sits inline in this observation window on purpose:
    // the governed surface checker counts targets only inside one.
    await expect(
      page.locator('[data-testid="document-reading-column"]'),
      "the operator page renders the reading column (not the stub)",
    ).toBeVisible({ timeout: SURFACE_TIMEOUT });
    await expect(
      page.getByText("This document could not be found."),
      "the stub copy is gone on the sprint tree",
    ).toHaveCount(0);
  });

  // ── The stranger: a cookie-less context on the real public URL ──────────
  const publicContext = await browser.newContext({
    storageState: { cookies: [], origins: [] },
    viewport: VIEWPORT,
  });
  const publicPage = await publicContext.newPage();
  await test.step("open /d/share-e2e-long cookie-less", async () => {
    await publicPage.goto("/d/share-e2e-long");
    await expect(publicPage.locator(".typeset")).toBeVisible({
      timeout: SURFACE_TIMEOUT,
    });
  });

  // ── Citation parity on both surfaces (observed, never intercepted) ──────
  const noCitation: CitationObservation = {
    count: 0,
    text: "",
    href: "",
    hrefAbsoluteHttps: false,
  };
  let operatorCitations: CitationObservation = noCitation;
  let publicCitations: CitationObservation = noCitation;
  let followedRequest = "";
  await test.step("count the stored citation on both surfaces", async () => {
    operatorCitations = await citationsOn(page, storedUrls);
    publicCitations = await citationsOn(publicPage, storedUrls);
    expect(
      operatorCitations.count,
      "the operator column renders the one stored citation",
    ).toBe(postgresCitations);
    expect(
      publicCitations.count,
      "the public page renders the one stored citation",
    ).toBe(postgresCitations);
  });

  await test.step("click the operator citation and record the navigation", async () => {
    const citationLink = page.locator(`.typeset a[href="${citationHref}"]`);
    const navigation = page.waitForRequest(
      (request) =>
        request.isNavigationRequest() &&
        request.frame() === page.mainFrame() &&
        request.url() === citationHref,
    );
    await citationLink.click({ timeout: SURFACE_TIMEOUT });
    followedRequest = (await navigation).url();
    // Same-tab external navigation observed — return directly instead of a
    // history walk, so the run never depends on the destination answering.
    await page.goto(`/library/${DOC_18}`);
    await expect(page.locator(OPERATOR_ROOT)).toBeVisible({
      timeout: SURFACE_TIMEOUT,
    });
  });

  // ── Heading-id parity on both surfaces ───────────────────────────────────
  let operatorHeadingIds: string[] = [];
  let publicHeadingIds: string[] = [];
  let headingIdsEqual = false;
  let publicSlug = "";
  await test.step("read every .typeset h2 id on both surfaces", async () => {
    operatorHeadingIds = await headingIds(page);
    publicHeadingIds = await headingIds(publicPage);
    headingIdsEqual =
      operatorHeadingIds.length === publicHeadingIds.length &&
      operatorHeadingIds.every((id, index) => id === publicHeadingIds[index]);
    publicSlug = publicHeadingIds[2] ?? "";
    expect(operatorHeadingIds, "operator h2 id count").toHaveLength(
      world.doc18Headings,
    );
    expect(publicHeadingIds, "public h2 id count").toHaveLength(
      world.doc18Headings,
    );
    expect(operatorHeadingIds[2], "the third heading id").toBe(ANCHOR_SLUG);
  });

  // ── The anchor: hover, click, real clipboard, fresh-page reopen ─────────
  let clipboard = "";
  let reopenedInView = false;
  await test.step("click the anchor, read the clipboard, reopen the URL", async () => {
    const heading = page
      .locator(".typeset h2", { hasText: ANCHOR_HEADING })
      .first();
    const anchor = heading.locator('a[aria-label="Link to this section"]');
    await anchor.hover({ timeout: SURFACE_TIMEOUT });
    await anchor.click({ timeout: SURFACE_TIMEOUT });
    await expect(page).toHaveURL(new RegExp(`#${ANCHOR_SLUG}$`));
    // Chromium grants clipboard reads only to a focused page.
    await page.bringToFront();
    clipboard = await page.evaluate(() => navigator.clipboard.readText());
    expect(clipboard, "the clipboard holds the section URL").toBe(
      `${SERVING_ORIGIN}/library/${DOC_18}#${ANCHOR_SLUG}`,
    );
    const reopened = await operatorContext.newPage();
    await reopened.goto(clipboard);
    await expect(reopened.locator(OPERATOR_ROOT)).toBeVisible({
      timeout: SURFACE_TIMEOUT,
    });
    reopenedInView = (await reopenedHeadingInView(reopened, ANCHOR_SLUG))
      .inView;
    await reopened.close();
  });

  // ── Measure the long column on both surfaces ─────────────────────────────
  let operatorMeasure: ReadingMeasureEvidence = {} as ReadingMeasureEvidence;
  let publicMeasure: ReadingMeasureEvidence = {} as ReadingMeasureEvidence;
  let operatorWords = 0;
  let publicWords = 0;
  await test.step("measure the operator column and the public page", async () => {
    operatorMeasure = await measure(page, OPERATOR_ROOT);
    publicMeasure = await measure(publicPage, PUBLIC_ROOT);
    operatorWords = await bandWordCount(page);
    publicWords = await bandWordCount(publicPage);
  });

  // ── Compose records H1-H3 by hand from observed values, flush, screenshot
  recordLines.push(
    `"citations": {"operator": ${operatorCitations.count}, "public": ${publicCitations.count}, "postgres": ${postgresCitations}}, "citation_text": ${JSON.stringify(operatorCitations.text)}, "citation_href": ${JSON.stringify(operatorCitations.href)}, "followed_request": ${JSON.stringify(followedRequest)}`,
    `"headings": {"operator": ${operatorHeadingIds.length}, "public": ${publicHeadingIds.length}, "postgres": ${world.doc18Headings}}, "heading_ids_equal": ${headingIdsEqual}, "anchor_slug": ${JSON.stringify(ANCHOR_SLUG)}, "public_slug": ${JSON.stringify(publicSlug)}, "clipboard": ${JSON.stringify(clipboard)}, "reopened_heading_in_view": ${reopenedInView}`,
    `"word_count": {"operator": ${operatorWords}, "public": ${publicWords}}, "contrast_at_least_7": ${operatorMeasure.inkContrast >= 7}, "chrome_hits": {"operator": ${operatorMeasure.chromeHits.length}, "public": ${publicMeasure.chromeHits.length}}, "chars_per_line_45_to_75": ${operatorMeasure.charsPerLine >= 45 && operatorMeasure.charsPerLine <= 75}`,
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
    await scratch.screenshot({ path: FLOW_2_PNG_PATH, fullPage: true });
    await scratch.close();
  });

  // ── Late assertions: the flow's MUST list ────────────────────────────────
  await test.step("citations: 1 on both surfaces and in Postgres, followed", async () => {
    expect(
      postgresCitations,
      "Postgres stores one citation for document 18",
    ).toBe(1);
    expect(operatorCitations.count, "operator citation anchors").toBe(1);
    expect(publicCitations.count, "public citation anchors").toBe(1);
    expect(operatorCitations.text, "operator citation text").toBe(
      citationTitle,
    );
    expect(publicCitations.text, "public citation text").toBe(citationTitle);
    expect(
      operatorCitations.hrefAbsoluteHttps,
      "the operator href is absolute https",
    ).toBe(true);
    expect(
      publicCitations.hrefAbsoluteHttps,
      "the public href is absolute https",
    ).toBe(true);
    expect(citationHref, "the stored source_url").toMatch(/^https:\/\//);
    expect(followedRequest, "the followed navigation request URL").toBe(
      citationHref,
    );
    expect(
      recordLines[0] === PIN_41,
      `gate step 41 record must be the pinned literal, composed: ${recordLines[0]}`,
    ).toBe(true);
  });

  await test.step("headings: 14 identical ids, the anchor copies and reopens", async () => {
    expect(operatorHeadingIds, "operator h2 id count").toHaveLength(14);
    expect(publicHeadingIds, "public h2 id count").toHaveLength(14);
    expect(world.doc18Headings, "Postgres `## ` headings").toBe(14);
    expect(headingIdsEqual, "the two id lists are identical").toBe(true);
    expect(publicSlug, "the public page's slug for the heading").toBe(
      ANCHOR_SLUG,
    );
    await expect(page).toHaveURL(new RegExp(`#${ANCHOR_SLUG}$`));
    expect(clipboard, "the clipboard is not empty").not.toBe("");
    expect(clipboard, "the clipboard URL").toBe(
      `${SERVING_ORIGIN}/library/${DOC_18}#${ANCHOR_SLUG}`,
    );
    expect(
      reopenedInView,
      "the reopened heading lands in the reading pane",
    ).toBe(true);
    expect(
      recordLines[1] === PIN_42,
      `gate step 42 record must be the pinned literal, composed: ${recordLines[1]}`,
    ).toBe(true);
  });

  await test.step("the long column matches the public band", async () => {
    expect(operatorWords, "operator band word count").toBe(4925);
    expect(publicWords, "public band word count").toBe(4925);
    await expect(page.locator("[data-provenance-band]")).toContainText(
      "25 min · 4,925 words",
    );
    await expect(publicPage.locator("[data-provenance-band]")).toContainText(
      "25 min · 4,925 words",
    );
    expect(
      operatorMeasure.inkContrast,
      "operator body contrast is at least 7:1",
    ).toBeGreaterThanOrEqual(7);
    expect(
      operatorMeasure.chromeHits,
      "no chrome inside the operator measure",
    ).toEqual([]);
    expect(
      publicMeasure.chromeHits,
      "no chrome inside the public measure",
    ).toEqual([]);
    expect(
      operatorMeasure.charsPerLine,
      "operator characters per line sit between 45 and 75",
    ).toBeGreaterThanOrEqual(45);
    expect(operatorMeasure.charsPerLine).toBeLessThanOrEqual(75);
    expect(
      statSync(FLOW_2_PNG_PATH).size,
      "the screenshot at the locked path is not empty",
    ).toBeGreaterThan(0);
    expect(
      recordLines[2] === PIN_43,
      `gate step 43 record must be the pinned literal, composed: ${recordLines[2]}`,
    ).toBe(true);
  });

  await test.step("the artifact is valid JSON with each record exactly once", async () => {
    const artifact = await import("node:fs").then((fs) =>
      fs.readFileSync(FLOW_2_ARTIFACT_PATH, "utf8"),
    );
    const parsed = JSON.parse(artifact) as Record<string, unknown>;
    expect(parsed.flow, "the artifact names the flow").toBe(FLOW_2_ID);
    for (const pin of [PIN_41, PIN_42, PIN_43]) {
      expect(
        artifact.split(pin).length - 1,
        `record occurs exactly once: ${pin.slice(0, 48)}…`,
      ).toBe(1);
    }
  });
});
