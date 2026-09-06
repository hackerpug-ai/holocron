import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  type Browser,
  expect,
  type Response as PlaywrightResponse,
  test,
} from "@playwright/test";

import {
  applyFast3G,
  COLDBOOT_DEADLINE_MS,
  installPaintCensus,
  PUBLIC_CACHE_TTL_MS,
  readPaintCensus,
  TTL_SETTLE_MARGIN_MS,
  TTL_WAIT_FLOOR_MS,
  WARM_CACHE_REMEDY,
  waitForCensusFinalized,
} from "./fixtures/paint-trace";

/**
 * EDGE-003 — first paint on a cold edge cache is server-rendered text with
 * nothing asked of the reader.
 *
 * One Playwright test, titled with the locked flow id, that reads `MISS` off
 * the navigation response, records a per-frame census with a maximum
 * skeleton/dialog count of 0, identifies the first-contentful-paint element as
 * a `<p>` carrying seeded prose, confirms the JavaScript-disabled raw body
 * already contains `Batch size above 32`, confirms zero Set-Cookie and zero
 * redirect on the navigation, and writes paint-trace.json as the captured
 * artifact.
 *
 * Coldness is OBSERVED, never arranged: the spec reads `x-holocron-cache` off
 * the `page.goto` Response and branches on it. It never boots/restarts the
 * Worker, never intercepts traffic, never sets the cache-fill loop-guard
 * header, and never deletes the persisted worker cache state. The one
 * wait-out on a warm start is bound to EDGE-001's pinned 60-second
 * `PUBLIC_CACHE_CONTROL`.
 *
 * The built Worker is served OUTSIDE Playwright (the locked `dev:worker`
 * contract); `E2E_BASE_URL` repoints it in run commands only. This spec never
 * assigns `E2E_BASE_URL` itself.
 */

const REPO_ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
  "..",
  "..",
);

const SHARE_TOKEN = "share-e2e-long";
const BASE_URL = (process.env.E2E_BASE_URL ?? "http://127.0.0.1:8788").replace(
  /\/+$/,
  "",
);
const READER_URL = `${BASE_URL}/d/${SHARE_TOKEN}`;

/** The seeded prose sentence the AC-1 raw-body check and reading-grid check target. */
const PROSE_NEEDLE = "Batch size above 32";

/** The captured artifact path (TC-4: .tmp/e2e-web/run-artifacts/first-paint-cold-cache/paint-trace.json). */
const PAINT_TRACE_PATH = path.join(
  REPO_ROOT,
  ".tmp",
  "e2e-web",
  "run-artifacts",
  "first-paint-cold-cache",
  "paint-trace.json",
);

/** Phone viewport + light scheme, set through test.use (never a new project). */
test.use({ viewport: { width: 390, height: 844 }, colorScheme: "light" });

test("UC-READ-02/first-paint-on-a-cold-cache-is-text-with-nothing-asked-of-the-reader", async ({
  browser,
  context,
  page,
}) => {
  test.setTimeout(120_000);
  test.info().annotations.push({ type: "scenario", description: "SC-AC-1" });

  // Chromium only: Fast 3G emulation needs a CDP session, which WebKit does
  // not provide (locked constraint). The locked verify command runs
  // --project=chromium; the suite gate runs both projects, so this spec
  // no-ops on non-chromium rather than fabricating an unthrottled measure.
  if (test.info().project.name !== "chromium") {
    return;
  }

  await applyFast3G(context, page);
  await installPaintCensus(page);

  // ── Coldness is observed, not arranged ─────────────────────────────────
  const navStart = Date.now();
  const cacheStates: Array<{
    attempt: number;
    cacheState: string | null;
    atMs: number;
  }> = [];
  let response: PlaywrightResponse | null = null;
  let cacheState: string | null = null;
  let attempts = 0;

  response = await page.goto(READER_URL, { waitUntil: "load" });
  attempts += 1;
  cacheState = response?.headers()["x-holocron-cache"] ?? null;
  cacheStates.push({
    attempt: attempts,
    cacheState,
    atMs: Date.now() - navStart,
  });

  if (cacheState === "HIT") {
    // Warm start: wait out the remaining TTL (60s minus elapsed, plus a 2s
    // settle margin) and re-navigate exactly once. A second HIT, or blowing
    // the 65s deadline, is a REAL failure — never retried.
    const elapsed = Date.now() - navStart;
    const waitMs = Math.max(
      0,
      PUBLIC_CACHE_TTL_MS - elapsed + TTL_SETTLE_MARGIN_MS,
    );
    await page.waitForTimeout(waitMs);
    response = await page.goto(READER_URL, { waitUntil: "load" });
    attempts += 1;
    const totalMs = Date.now() - navStart;
    cacheState = response?.headers()["x-holocron-cache"] ?? null;
    cacheStates.push({ attempt: attempts, cacheState, atMs: totalMs });
    if (cacheState === "HIT") {
      throw new Error(WARM_CACHE_REMEDY);
    }
    if (totalMs >= COLDBOOT_DEADLINE_MS) {
      throw new Error(WARM_CACHE_REMEDY);
    }
    expect(
      totalMs,
      "the warm-start wait must actually elapse the pinned 60s TTL",
    ).toBeGreaterThan(TTL_WAIT_FLOOR_MS);
  }

  // The measurement proceeds only against a cold (MISS) navigation.
  expect(cacheState, "the measured navigation must be a cold cache MISS").toBe(
    "MISS",
  );
  expect(attempts, "at most two navigation attempts").toBeLessThanOrEqual(2);

  // ── Nothing asked of the reader ────────────────────────────────────────
  const setCookie = response?.headers()["set-cookie"];
  expect(
    setCookie ?? null,
    "the navigation response carries no Set-Cookie",
  ).toBeNull();
  expect(
    response?.request().redirectedFrom(),
    "the navigation was not a redirect",
  ).toBeNull();
  expect(
    new URL(page.url()).pathname,
    "the final pathname is the public document",
  ).toBe(`/d/${SHARE_TOKEN}`);
  expect(
    await context.cookies(),
    "the context holds zero cookies after load",
  ).toHaveLength(0);

  // The reading grid (the product-owned surface) carries the seeded prose.
  const typesetText = await page.locator(".typeset").innerText();
  expect(typesetText, "the reading grid carries the seeded prose").toContain(
    PROSE_NEEDLE,
  );

  // Raw body: the prose is server-rendered, present with JavaScript disabled.
  const rawHtml = await fetchRawHtmlWithoutJavaScript(browser);
  expect(rawHtml, "the raw body carries the seeded prose").toContain(
    PROSE_NEEDLE,
  );

  // ── Per-frame census: no placeholder at ANY recorded frame ─────────────
  await waitForCensusFinalized(page);
  const census = await readPaintCensus(page);
  expect(census, "the paint census was recorded").not.toBeNull();
  const frames = census?.frames ?? [];
  const maxPlaceholders = frames.reduce(
    (max, frame) => Math.max(max, frame.placeholders),
    0,
  );
  expect(
    maxPlaceholders,
    "the maximum per-frame placeholder/dialog/spinner count is zero",
  ).toBe(0);

  // ── First contentful paint element is a <p> of body prose ─────────────
  const fcp = census?.paints.find(
    (entry) => entry.name === "first-contentful-paint",
  );
  expect(fcp, "a first-contentful-paint mark was recorded").toBeTruthy();
  const contentful = census?.lcp.find((entry) => entry.tagName !== null);
  expect(contentful, "a contentful-paint element was reported").toBeTruthy();
  expect(
    contentful?.tagName?.toUpperCase(),
    "the first contentful paint element is a <p>",
  ).toBe("P");
  const firstPaintText = contentful?.text ?? "";
  expect(
    firstPaintText,
    "the first contentful paint element carries prose",
  ).not.toHaveLength(0);
  expect(
    rawHtml,
    "the painted text is server-rendered prose, not a shell",
  ).toContain(firstPaintText);

  // ── Write the trace LAST so it exists only for a run that asserted ────
  const trace = {
    scenario: "SC-AC-1",
    flow: "UC-READ-02/first-paint-on-a-cold-cache-is-text-with-nothing-asked-of-the-reader",
    url: READER_URL,
    attempts,
    cacheStates,
    firstContentfulPaintStartTime: fcp?.startTime ?? null,
    firstPaintElement: {
      tagName: contentful?.tagName ?? null,
      text: contentful?.text ?? null,
    },
    perFramePlaceholderCounts: frames.map((frame) => frame.placeholders),
    maxPlaceholders,
    frameCount: frames.length,
    proseNeedle: PROSE_NEEDLE,
    rawHtmlHasProse: rawHtml.includes(PROSE_NEEDLE),
    setCookieAbsent: (setCookie ?? null) === null,
    redirected: response?.request().redirectedFrom() !== null,
    cookiesAfterLoad: (await context.cookies()).length,
  };
  mkdirSync(path.dirname(PAINT_TRACE_PATH), { recursive: true });
  writeFileSync(PAINT_TRACE_PATH, `${JSON.stringify(trace, null, 2)}\n`);
});

/** Fetch the raw HTML with JavaScript disabled, capturing the server response. */
async function fetchRawHtmlWithoutJavaScript(
  browser: Browser,
): Promise<string> {
  const context = await browser.newContext({ javaScriptEnabled: false });
  try {
    const page = await context.newPage();
    const response = await page.goto(READER_URL, { waitUntil: "load" });
    expect(
      response,
      "the JavaScript-disabled fetch returned a response",
    ).not.toBeNull();
    if (!response) {
      throw new Error("the JavaScript-disabled fetch returned no response");
    }
    expect(
      response.status(),
      "the JavaScript-disabled fetch answered 200",
    ).toBe(200);
    return await response.text();
  } finally {
    await context.close();
  }
}
