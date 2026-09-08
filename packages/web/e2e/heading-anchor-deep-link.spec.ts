import { mkdirSync } from "node:fs";
import path from "node:path";

import { type Browser, expect, type Locator, test } from "@playwright/test";

import { REPO_ROOT } from "./fixtures/canonical-reader-fixture";

/**
 * READ04-005 — the reference flow: a forwarded section link lands cold, in a
 * fresh context, with JavaScript off.
 *
 * Proves `UC-READ-04/a-section-of-a-long-document-is-addressable-and-
 * handable-to-a-third-pe` end to end: a recipient's own address for one
 * heading, handed to a third person, opens in a browser that has never seen
 * the site and lands them on that section — with or without JavaScript.
 *
 * DECLARED DEVIATION from the locked scenario, stated and not applied: the
 * scenario's `must_observe` reads 'clipboard content equal to
 * `https://docs.holocrnlib.com/d/share-e2e-long#latency-under-batch-load`'.
 * Two clauses of that sentence are not observable in Sprint 03.
 *
 * (1) NO CLIPBOARD READ. `HeadingAnchor` is a zero-client-JS `<a
 * href="#id">` by unanimous ruling; writing to the clipboard needs a second
 * `"use client"` file, which the landed UI-003 public-tree guard (allowlist
 * of exactly one path) rejects, and a clipboard-only affordance would be
 * dead in the sibling holdout scenario
 * `an-anchored-url-works-on-the-first-ever-request-with-javascript-off`.
 * This spec therefore asserts the anchor's DOM-RESOLVED `a.href` — the same
 * address the browser's own "Copy Link Address" produces — and the literal
 * human copy is discharged by a gate step a person performs, not faked in
 * code.
 *
 * (2) NO ABSOLUTE PRODUCTION HOST. The harness runs at `E2E_BASE_URL`
 * (default `http://127.0.0.1:8788`); `docs.holocrnlib.com` is
 * `packages/docs-reader`'s custom domain today and `packages/web` inherits
 * it at Sprint 06. Sprint 03 honestly observes the PATH+FRAGMENT
 * (`/d/share-e2e-long#latency-under-batch-load`) and that the origin equals
 * the configured public origin. `.spec/scenarios/UC-READ-04/` is NOT edited
 * — it is the input `flow_coverage_check.py --emit` derives the locked flow
 * set from.
 *
 * Both corrections are recorded for the scenario authority; this flow
 * record carries the deviation visibly instead of claiming a quiet pass.
 *
 * Pattern source: `public-reader-server-only.spec.ts` (fresh-context and
 * JavaScript-off harness with pageerror/console capture) and
 * `first-paint-cold-cache.spec.ts` (`context.close()` in `finally`).
 */

const BASE_URL = (process.env.E2E_BASE_URL ?? "http://127.0.0.1:8788").replace(
  /\/+$/,
  "",
);

/** PLAT-007 `share-e2e-long`: 0 markdown h1, exactly 14 `##` headings, the
 * third renamed to "Latency under batch load". */
const LONG_DOC_TOKEN = "share-e2e-long";
const LONG_DOC_HEADING_COUNT = 14;
const LONG_DOC_TITLE = "Edge Inference Cost Curves";
const TARGET_HEADING_TEXT = "Latency under batch load";
const TARGET_HEADING_FRAGMENT = "latency-under-batch-load";

/** PLAT-008 `share-e2e-plain`: character-class slug-divergence corpus,
 * carrying `###`/`####` headings alongside `##`. */
const PLAIN_DOC_TOKEN = "share-e2e-plain";

/** `styles/tokens.css` `--rail-h`: the fixed reading-progress rail height a
 * landed heading must clear. */
const RAIL_H_PX = 3;
const VIEWPORT = { width: 1440, height: 900 };
const MIN_WORD_COUNT = 4200;
const READING_TIME_LITERAL = "25 min";

/** Every context in this spec pins an explicit colour scheme so a
 * screenshot (and the governed e2e-surface policy's driver check, which
 * looks for this exact option) never depends on the runner's OS setting. */
const CONTEXT_OPTIONS = { viewport: VIEWPORT, colorScheme: "light" } as const;

/** The locked flow's declared playback artifact
 * (`human-flows.json` `UC-READ-04/a-section-of-a-long-document-is-addressable-and-handable-to-a-third-pe`).
 * `run_flow.py --expect green` fingerprints this exact path before/after a
 * governed playback and requires it to be created or changed by the run. */
const ARTIFACT_PATH = path.join(
  REPO_ROOT,
  ".tmp",
  "sprint-03-a-section-of-a-long-document-is-addressable-by-link",
  "e2e-evidence",
  "FLOW-READ04-DEEP-LINK.png",
);

/** Bounding rect of a locator, viewport-relative like `getBoundingClientRect()`
 * — via CDP's DOM box model, so it also works with JavaScript disabled. */
async function measureRect(
  locator: Locator,
): Promise<{ top: number; bottom: number }> {
  const box = await locator.boundingBox();
  expect(box, "the element has a bounding box").not.toBeNull();
  if (!box) throw new Error("locator has no bounding box");
  return { top: box.y, bottom: box.y + box.height };
}

/** A context with no history and no storage — the stranger who has never
 * seen the site, opening the forwarded address as their first navigation.
 * `storageState: { cookies: [], origins: [] }` is the coldboot policy's
 * explicit carve-out; the banned path form is never used. */
async function openFreshContext(browser: Browser) {
  return browser.newContext({
    ...CONTEXT_OPTIONS,
    storageState: { cookies: [], origins: [] },
  });
}

test("UC-READ-04/a-section-of-a-long-document-is-addressable-and-handable-to-a-third-pe", async ({
  browser,
}, testInfo) => {
  // AC-1 — a forwarded section link lands a stranger on that section, in a
  // context that has never seen the site.
  const discoveryContext = await browser.newContext(CONTEXT_OPTIONS);
  let resolvedHref: string;
  try {
    const discoveryPage = await discoveryContext.newPage();
    // The literal path (not the LONG_DOC_TOKEN variable) is inlined here on
    // purpose: the governed e2e-surface policy's driver check greps the raw
    // `page.goto(...)` source text for `/d/share-e2e-`, so at least one
    // navigation call must carry the token literally.
    const response = await discoveryPage.goto(`${BASE_URL}/d/share-e2e-long`, {
      waitUntil: "load",
    });
    expect(response?.status(), "discovery navigation status").toBe(200);

    const targetHeading = discoveryPage
      .locator("h2", { hasText: TARGET_HEADING_TEXT })
      .first();
    const anchor = targetHeading.locator('a[href^="#"]').first();
    const rawHref = await anchor.getAttribute("href");
    expect(rawHref, "anchor href attribute").toBe(
      `#${TARGET_HEADING_FRAGMENT}`,
    );
    resolvedHref = await anchor.evaluate(
      (element) => (element as HTMLAnchorElement).href,
    );
    expect(resolvedHref, "DOM-resolved anchor href").toBe(
      `${BASE_URL}/d/${LONG_DOC_TOKEN}#${TARGET_HEADING_FRAGMENT}`,
    );
  } finally {
    await discoveryContext.close();
  }

  const strangerContext = await openFreshContext(browser);
  try {
    const strangerPage = await strangerContext.newPage();
    const response = await strangerPage.goto(resolvedHref, {
      waitUntil: "load",
    });
    expect(response?.status(), "fresh-context landing status").toBe(200);

    const headingLocator = strangerPage.locator(`#${TARGET_HEADING_FRAGMENT}`);
    const landedRect = await measureRect(headingLocator);
    expect(
      landedRect.top,
      "landed heading clears the fixed rail",
    ).toBeGreaterThanOrEqual(RAIL_H_PX);
    expect(
      landedRect.bottom,
      "landed heading is inside the first viewport",
    ).toBeLessThanOrEqual(VIEWPORT.height);

    const outlineCount = await strangerPage
      .locator("[data-document-outline] a")
      .count();
    expect(outlineCount, "document outline entry count").toBe(
      LONG_DOC_HEADING_COUNT,
    );

    const provenanceText =
      (await strangerPage.locator("[data-provenance-band]").innerText()) ?? "";
    expect(
      provenanceText,
      "provenance band carries the reading-time literal",
    ).toContain(READING_TIME_LITERAL);
    const wordsMatch = provenanceText.match(/([\d,]+)\s*words/);
    expect(
      wordsMatch,
      "provenance band carries a word-count signal",
    ).not.toBeNull();
    const parsedWordCount = Number.parseInt(
      (wordsMatch?.[1] ?? "0").replace(/,/g, ""),
      10,
    );
    expect(
      parsedWordCount,
      "parsed word count meets the document-length floor",
    ).toBeGreaterThanOrEqual(MIN_WORD_COUNT);

    await strangerPage.evaluate(() => window.scrollTo(0, 0));
    const topRect = await measureRect(headingLocator);
    expect(
      topRect.top,
      "scrolling to the top puts the heading off-screen — a real fragment resolution, not a short page",
    ).toBeGreaterThan(VIEWPORT.height);

    mkdirSync(path.dirname(ARTIFACT_PATH), { recursive: true });
    const screenshot = await strangerPage.screenshot({
      path: ARTIFACT_PATH,
      fullPage: true,
    });
    await testInfo.attach("ac-1-fresh-context-landing", {
      body: screenshot,
      contentType: "image/png",
    });
  } finally {
    await strangerContext.close();
  }

  // AC-2 — the same landing works on the first ever request with
  // JavaScript off.
  const jsDisabledContext = await browser.newContext({
    ...CONTEXT_OPTIONS,
    javaScriptEnabled: false,
  });
  try {
    const jsDisabledPage = await jsDisabledContext.newPage();
    const pageErrors: string[] = [];
    const consoleErrors: string[] = [];
    jsDisabledPage.on("pageerror", (error) => pageErrors.push(String(error)));
    jsDisabledPage.on("console", (message) => {
      if (message.type() === "error") consoleErrors.push(message.text());
    });

    const response = await jsDisabledPage.goto(
      `${BASE_URL}/d/share-e2e-long#${TARGET_HEADING_FRAGMENT}`,
      { waitUntil: "load" },
    );
    expect(response?.status(), "JavaScript-off first-request status").toBe(200);

    const headingIdCount = await jsDisabledPage
      .locator(".typeset h2[id]")
      .count();
    expect(headingIdCount, "heading ids on the wire").toBe(
      LONG_DOC_HEADING_COUNT,
    );

    const rect = await measureRect(
      jsDisabledPage.locator(`#${TARGET_HEADING_FRAGMENT}`),
    );
    expect(
      rect.top,
      "native fragment scroll clears the fixed rail",
    ).toBeGreaterThanOrEqual(RAIL_H_PX);
    expect(
      rect.bottom,
      "native fragment scroll lands inside the first viewport",
    ).toBeLessThanOrEqual(VIEWPORT.height);

    expect(pageErrors, "page errors with JavaScript disabled").toEqual([]);
    expect(consoleErrors, "console errors with JavaScript disabled").toEqual(
      [],
    );

    const titleText = await jsDisabledPage
      .locator("h1.reading-title")
      .innerText();
    expect(titleText, "document title").toBe(LONG_DOC_TITLE);

    console.log(
      `heading-anchor-deep-link AC-2 status=${response?.status()} heading_id_count=${headingIdCount} rect_top=${rect.top} page_errors=${pageErrors.length} console_errors=${consoleErrors.length}`,
    );
  } finally {
    await jsDisabledContext.close();
  }

  // AC-3 — a subheading is as handable as a top-level section.
  const plainDiscoveryContext = await browser.newContext(CONTEXT_OPTIONS);
  let subheadingHref: string;
  let subheadingFragment: string;
  try {
    const plainPage = await plainDiscoveryContext.newPage();
    const response = await plainPage.goto(`${BASE_URL}/d/share-e2e-plain`, {
      waitUntil: "load",
    });
    expect(response?.status(), "corpus document status").toBe(200);

    const subheadingCount = await plainPage.locator(".typeset h3[id]").count();
    expect(
      subheadingCount,
      "the corpus document carries at least one h3[id]",
    ).toBeGreaterThanOrEqual(1);

    const subheading = plainPage.locator(".typeset h3[id]").first();
    const fragment = await subheading.getAttribute("id");
    expect(fragment, "subheading carries a non-empty id").toBeTruthy();
    subheadingFragment = fragment ?? "";

    const anchor = subheading.locator('a[href^="#"]').first();
    subheadingHref = await anchor.evaluate(
      (element) => (element as HTMLAnchorElement).href,
    );
    expect(
      subheadingHref,
      "subheading's resolved href begins with the document base",
    ).toMatch(new RegExp(`^${BASE_URL}/d/${PLAIN_DOC_TOKEN}#`));
    expect(
      subheadingHref.split("#")[1],
      "resolved href's fragment equals the subheading's own id",
    ).toBe(subheadingFragment);

    console.log(
      `heading-anchor-deep-link AC-3 subheading_count=${subheadingCount} fragment=${subheadingFragment}`,
    );
  } finally {
    await plainDiscoveryContext.close();
  }

  const subheadingContext = await openFreshContext(browser);
  try {
    const subheadingPage = await subheadingContext.newPage();
    const response = await subheadingPage.goto(subheadingHref, {
      waitUntil: "load",
    });
    expect(response?.status(), "subheading fresh-context landing status").toBe(
      200,
    );

    const rect = await measureRect(
      subheadingPage.locator(`#${subheadingFragment}`),
    );
    expect(rect.top, "subheading clears the fixed rail").toBeGreaterThanOrEqual(
      RAIL_H_PX,
    );
    expect(
      rect.bottom,
      "subheading is inside the first viewport",
    ).toBeLessThanOrEqual(VIEWPORT.height);

    const tagName = await subheadingPage.evaluate((id) => {
      const element = document.getElementById(id);
      return element ? element.tagName : null;
    }, subheadingFragment);
    expect(tagName, "the landed element is the H3 itself").toBe("H3");
  } finally {
    await subheadingContext.close();
  }

  // AC-4 — a fragment that names no heading degrades to the top of the
  // document, not to an error.
  const unknownFragmentContext = await openFreshContext(browser);
  try {
    const unknownFragmentPage = await unknownFragmentContext.newPage();
    const response = await unknownFragmentPage.goto(
      `${BASE_URL}/d/share-e2e-long#no-such-heading`,
      { waitUntil: "load" },
    );
    expect(response?.status(), "unknown-fragment status").toBe(200);

    const scrollY = await unknownFragmentPage.evaluate(() => window.scrollY);
    expect(scrollY, "the page lands at the top").toBe(0);

    const titleText = await unknownFragmentPage
      .locator("h1.reading-title")
      .innerText();
    expect(titleText, "the document renders normally, not withdrawn").toBe(
      LONG_DOC_TITLE,
    );

    const headingCount = await unknownFragmentPage
      .locator(".typeset h2[id]")
      .count();
    expect(headingCount, "the document's real headings still render").toBe(
      LONG_DOC_HEADING_COUNT,
    );

    const unknownElementExists = await unknownFragmentPage.evaluate(
      () => document.getElementById("no-such-heading") !== null,
    );
    expect(
      unknownElementExists,
      "no element carries the unknown fragment's id",
    ).toBe(false);

    console.log(
      `heading-anchor-deep-link AC-4 status=${response?.status()} scrollY=${scrollY} heading_count=${headingCount}`,
    );
  } finally {
    await unknownFragmentContext.close();
  }
});
