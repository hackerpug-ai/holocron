import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

import {
  expect,
  type Page,
  type Response as PlaywrightResponse,
  type TestInfo,
  test,
} from "@playwright/test";

/**
 * UI-003 — the public reader stays server-rendered (`public-reader-server-only`).
 *
 * These specs make the zero-client-JavaScript public-reader boundary
 * executable against the REAL stack cold-booted by `pnpm e2e`: the built
 * vinext Worker on E2E_BASE_URL, the real Hono origin on E2E_ORIGIN_URL, and
 * the seeded non-production Postgres behind it. Nothing here mocks a page,
 * response, fetch, image, or Worker.
 *
 *   AC-1  A Chromium/WebKit context with JavaScript DISABLED opens
 *         `/d/share-e2e-figures`: five document figures render, all five
 *         figure images really load (200 image responses over the wire), and
 *         the page reports zero errors. A client-hydrated figure tree cannot
 *         pass this.
 *   AC-4  An anonymous NON-BROWSER client fetches the same Worker response:
 *         the server HTML already carries the five reading-column `<img>`
 *         elements (counted by parsing the response DOM with scripts inert),
 *         proving figures are not injected after hydration.
 *
 * The deterministic source-level half of the boundary (only `error.tsx` may
 * declare `use client`; no loading/Suspense boundary exists) is
 * `pnpm --filter @holocron/web verify:public-tree`. `pnpm e2e:web` runs that
 * guard (and the sibling origin-boundary / public-cache / hostile-boundary /
 * worker-runtime cases) before Playwright, so both halves of the chain
 * actually execute.
 *
 * Scenario contracts: SC-UI-003-1 and SC-UI-003-4 in the task file
 * `.spec/prds/web-client/tasks/sprint-01-a-shared-document-renders-every-
 * figure-it-carries/UI-003-guard-the-public-tree-against-client-javascript-
 * regression.md`.
 *
 * Fixture (seed_method: cli, self-healing like the WEB-004 fixture): the
 * shared nonprod database is reseeded by sibling sprint agents while this
 * suite runs, so `applyFiguresFixture()` re-materializes the committed
 * PLAT-002 / FIX-FIXTURE-REMOTE blob bytes and upserts the three
 * file_objects + document_assets links immediately before the assertions
 * (both idempotent no-ops against the harness-seeded database). The DOCUMENT
 * BODY is owned by the repository seed (FIX-SUITE-DB-HYGIENE): this suite
 * READS the seed-canonical five-figure body — three document-local relative
 * srcs (bare asset ids, joined to the reader's `/d/<token>/assets` base)
 * plus two origin-absolute srcs — and never rewrites it with a private
 * reconstruction (which raced the sibling suites' canonical-shape
 * assertions). One authored `#wide` figure — the same invariants the
 * DESIGN-002 / DESIGN-004 suites read. All writes are idempotent upserts
 * under the shared advisory lock, pointed at `holocron_nonprod` only.
 *
 * Counting convention (matches DESIGN-002): "figure count" and "image count"
 * are the reading-column figures (`article figure > button > img`); each
 * Figure's enlarge-popover clone repeats its `src` outside that selector and
 * is excluded.
 *
 * Environment (defaults match the e2e cold-boot harness; the origin URL is
 * the Worker's own env concern, never a browser-facing one):
 * - E2E_BASE_URL     built Worker base, default http://127.0.0.1:8788
 * - DATABASE_URL     real non-production Postgres, credential-free default
 *                    `postgres://127.0.0.1:5432/holocron_nonprod`; ambient
 *                    values that do not name holocron_nonprod are ignored
 * - HOLO_BLOB_ROOT   real blob filesystem root of the running origin
 * - E2E_ARTIFACT_DIR where artifacts land, default ../../.tmp/UI-003
 */

const SHARE_TOKEN = "share-e2e-figures";
const PUBLIC_BASE_URL = (
  process.env.E2E_BASE_URL ?? "http://127.0.0.1:8788"
).replace(/\/+$/, "");
const DEFAULT_DATABASE_URL = "postgres://127.0.0.1:5432/holocron_nonprod";

const ARTIFACTS_DIR = path.resolve(
  process.cwd(),
  process.env.E2E_ARTIFACT_DIR ?? "../../.tmp/UI-003",
);
const PLATFORM_FIXTURES_DIR = path.resolve(
  process.cwd(),
  "../platform/src/db/fixtures",
);

/** The inline reading-column images (popover clones excluded — see header). */
const INLINE_IMG = "article figure > button > img";
const FIGURES = "article figure";
const UNAVAILABLE_TEXT = "(image unavailable)";
const FIGURE_COUNT = 5;

/**
 * The exact committed PLAT-002 asset fixtures (FIX-FIXTURE-REMOTE): bytes are
 * read from the platform package at run time — never synthesized. `fallbackId`
 * is the seeder's deterministic id, used only to insert the row when no seed
 * has created it yet.
 */
const FIGURE_ASSETS = [
  {
    file: "e2e-chart-2400x1600.png",
    caption: "Research pipeline throughput across the seeded evaluation window",
    title: "Seeded evaluation chart #wide",
    fallbackId: "00000000-0000-77cf-a990-297acca9f8ce",
  },
  {
    file: "e2e-figure-a-1200x800.png",
    caption: "Recovery sequence for interrupted synchronization requests",
    title: "Recovery sequence",
    fallbackId: "00000000-0000-78ef-ac20-a38380222349",
  },
  {
    file: "e2e-figure-b-1200x800.png",
    caption: "Storage fan-out across durable command replicas",
    title: "Replica fan-out",
    fallbackId: "00000000-0000-737e-9d49-1dffb4c2ef28",
  },
] as const;

/**
 * The fixture MUST hit the nonprod namespace the origin serves. An ambient
 * DATABASE_URL pointed anywhere else would silently rewrite the wrong
 * database while the Worker read the right one (WEB-004's guard, mirrored).
 */
function resolveDatabaseUrl(): string {
  const configured = process.env.DATABASE_URL;
  if (!configured || configured.trim().length === 0) {
    return DEFAULT_DATABASE_URL;
  }
  return configured.includes("/holocron_nonprod")
    ? configured
    : DEFAULT_DATABASE_URL;
}
const DATABASE_URL = resolveDatabaseUrl();

function psql(sqlText: string): string {
  return execFileSync(
    "psql",
    [DATABASE_URL, "--set", "ON_ERROR_STOP=1", "--command", sqlText],
    { encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] },
  );
}

function psqlScalar(sqlText: string): string {
  return execFileSync(
    "psql",
    [DATABASE_URL, "--tuples-only", "--no-align", "--command", sqlText],
    { encoding: "utf8" },
  ).trim();
}

/**
 * Compute one committed fixture's content-addressed identity (sha256 + the
 * seed's storage path) WITHOUT writing the blob. FIX-SUITE-DB-HYGIENE: the
 * blob filesystem is owned by the repository seed — this suite is a READER
 * and must never re-materialize a blob, which would race the sibling suites'
 * rename windows (a re-materialized victim made DESIGN-002 AC-3 observe
 * `broken=0, loaded=5` instead of the expected one-unavailable state).
 */
function computeBlobIdentity(file: string): {
  sha: string;
  storagePath: string;
} {
  const bytes = readFileSync(path.join(PLATFORM_FIXTURES_DIR, file));
  const sha = createHash("sha256").update(bytes).digest("hex");
  const storagePath = `${sha.slice(0, 2)}/${sha.slice(2, 4)}/${sha}`;
  return { sha, storagePath };
}

/**
 * Re-apply the canonical five-figure fixture: compute the three committed
 * asset identities and upsert the three file_objects + document_assets links
 * (idempotent no-ops against the harness-seeded database), under one
 * advisory-locked transaction so sibling suites' applications never
 * interleave. FIX-SUITE-DB-HYGIENE: the DOCUMENT BODY and the blob filesystem
 * are owned by the repository seed — this suite no longer rewrites the body
 * (a private worker-absolute reconstruction raced the sibling suites'
 * canonical-shape assertions) and no longer re-materializes blob bytes (which
 * raced the sibling suites' rename windows); it reads the seed-canonical
 * body like every other reading suite.
 */
function applyFiguresFixture(): void {
  const rows = FIGURE_ASSETS.map((asset) => {
    const { sha, storagePath } = computeBlobIdentity(asset.file);
    return { ...asset, sha, storagePath };
  });

  const statements: string[] = ["SELECT pg_advisory_xact_lock(918273645)"];
  for (const row of rows) {
    const existing = psqlScalar(
      `SELECT id::text FROM file_objects WHERE content_hash = '${row.sha}' LIMIT 1`,
    );
    const id = existing || row.fallbackId;
    if (!existing) {
      const bytes = readFileSync(path.join(PLATFORM_FIXTURES_DIR, row.file));
      statements.push(
        `INSERT INTO file_objects (id, content_hash, mime_type, byte_size, storage_path, original_name, created_at)
         VALUES ('${id}', '${row.sha}', 'image/png', ${bytes.length}, '${row.storagePath}', '${row.file}', now())`,
      );
    }
    statements.push(
      `INSERT INTO document_assets (document_id, file_object_id, created_at)
       SELECT d.id::text, '${id}', now() FROM documents d WHERE d.share_token = '${SHARE_TOKEN}'
       ON CONFLICT (document_id, file_object_id) DO NOTHING`,
    );
  }
  psql(`BEGIN;\n${statements.join(";\n")};\nCOMMIT;`);

  // Fail fast when the fixture document itself is missing (a seed reset that
  // dropped the row would otherwise surface as a confusing 404 later).
  const present = psqlScalar(
    `SELECT count(*) FROM documents WHERE share_token = '${SHARE_TOKEN}'`,
  );
  if (present !== "1") {
    throw new Error(
      `fixture missing: expected exactly one documents row for ${SHARE_TOKEN} in real Postgres, found ${present || "0"} — run the repository seed entrypoint first`,
    );
  }
}

/** Observed network fate of a fetched URL. */
interface ImageFate {
  status: number;
  contentType: string;
}

/** Record every response so figure images can be proven really fetched. */
function recordResponses(page: Page): Map<string, ImageFate> {
  const fates = new Map<string, ImageFate>();
  page.on("response", (response: PlaywrightResponse) => {
    fates.set(response.url(), {
      status: response.status(),
      contentType: response.headers()["content-type"] ?? "",
    });
  });
  return fates;
}

function isLoadedImage(fate: ImageFate | undefined): boolean {
  return (
    fate !== undefined &&
    fate.status === 200 &&
    fate.contentType.startsWith("image/")
  );
}

/**
 * Scroll the document so every lazy figure image really fetches, without page
 * JavaScript and without mouse-wheel input. Two native paths, both identical
 * in desktop Chromium and mobile WebKit (where `mouse.wheel` is unsupported):
 *
 *   1. `scrollIntoViewIfNeeded()` walks Playwright's isolated world — the
 *      page's own scripts stay disabled — so each figure image's box visits
 *      the viewport and its native lazy-load fetch fires.
 *   2. Keyboard PageDown walks the document to its true ending as a real
 *      native input event; no script, no wheel.
 */
async function scrollThroughDocument(page: Page): Promise<void> {
  const images = page.locator(INLINE_IMG);
  const total = await images.count();
  for (let index = 0; index < total; index += 1) {
    await images.nth(index).scrollIntoViewIfNeeded();
    await page.waitForTimeout(60);
  }
  for (let step = 0; step < 40; step += 1) {
    await page.keyboard.press("PageDown");
    await page.waitForTimeout(40);
  }
}

/**
 * Wait until every inline figure image has really fetched over the wire,
 * tolerating a sanctioned blob-mutation window: a sibling suite's rename
 * window can transiently 404 one image (the single-reference #wide chart),
 * and the window's own rewarm-fixes the Worker's public 60s cache inside the
 * mutex. Because this page runs with JavaScript DISABLED the browser never
 * re-requests a broken image on its own, so a stalled count is healed by a
 * fresh navigation + scroll (a native lazy-load re-request — still no page
 * script). The count is judged on the real network-fates map, never on the
 * DOM, so an image that never recovers still fails on real evidence.
 */
async function waitForAllFiguresLoaded(
  page: Page,
  fates: Map<string, ImageFate>,
  srcs: string[],
): Promise<number> {
  // FIX-READ06-003-6: 100s heal deadline — strictly inside AC-1's 120s
  // per-test budget, and wide enough to ride out one full sanctioned
  // blob-rename window (measured 20-31s under the cross-project mutex) plus
  // its in-mutex asset-cache rewarm and one stall-reload cycle. The old 30s
  // deadline EQUALLED the default per-test budget, so any window overlap was
  // killed at the Playwright cliff before the heal could ever complete.
  const deadline = Date.now() + 100_000;
  let lastLoaded = -1;
  await scrollThroughDocument(page);
  for (;;) {
    const loaded = srcs.filter((src) => isLoadedImage(fates.get(src))).length;
    if (loaded === FIGURE_COUNT) return loaded;
    if (Date.now() > deadline) return loaded;
    if (loaded === lastLoaded) {
      // Stalled: a transient window 404'd an image and the window's own
      // rewarm has (or soon will) fixed the cache — re-navigate + re-scroll
      // to re-request it natively, then keep polling.
      await page.reload({ waitUntil: "load" });
      await scrollThroughDocument(page);
    }
    lastLoaded = loaded;
    await page.waitForTimeout(500);
  }
}

/** Save the required capture plus the must_observe artifact for one AC. */
async function saveArtifacts(
  page: Page,
  testInfo: TestInfo,
  name: string,
  payload: Record<string, unknown>,
): Promise<void> {
  mkdirSync(ARTIFACTS_DIR, { recursive: true });
  const screenshot = path.join(
    ARTIFACTS_DIR,
    `${name}-${testInfo.project.name}.png`,
  );
  await page.screenshot({ fullPage: true, path: screenshot });
  await testInfo.attach(name, { path: screenshot, contentType: "image/png" });
  const file = path.join(
    ARTIFACTS_DIR,
    `${name}-${testInfo.project.name}.json`,
  );
  writeFileSync(
    file,
    `${JSON.stringify({ ...payload, screenshot }, null, 2)}\n`,
  );
  await testInfo.attach(`${name}-artifact`, {
    path: file,
    contentType: "application/json",
  });
}

test.describe("public-reader-server-only boundary", () => {
  test("public-reader-server-only AC-1: a JavaScript-disabled browser renders five loaded figures with zero page errors", async ({
    browser,
  }, testInfo) => {
    test.info().annotations.push({
      type: "scenario",
      description: "SC-UI-003-1",
    });
    // FIX-READ06-003-6: this test schedules EARLY in the chromium worker's
    // queue, concurrently with the sanctioned blob-mutation windows
    // (DESIGN-002 AC-3 renames this document's shared first figure — the
    // hero image AC-1 must load — for 20-31s under the cross-project mutex,
    // rewarming the asset cache only in its in-mutex finally). During a
    // window the origin 404s that image and the only recovery is this
    // test's own stall-reload AFTER the window closes, which the default
    // 30s per-test budget killed at exactly 30.0s in two independent
    // full-harness runs (the webkit copy, scheduled much later, passed at
    // ~7s both times). Declares 120s of per-test headroom — the suite's
    // blessed envelope for this transient class (FIX-READ06-003-4's
    // hero-stamp settle uses the same budget) — instead of weakening
    // anything: every assertion below is unchanged, and
    // waitForAllFiguresLoaded keeps its heal deadline strictly inside this
    // budget so a permanent image loss still fails fast on the real count.
    test.setTimeout(120_000);
    applyFiguresFixture();

    const context = await browser.newContext({ javaScriptEnabled: false });
    const page = await context.newPage();
    const pageErrors: string[] = [];
    const consoleErrors: string[] = [];
    page.on("pageerror", (error) => pageErrors.push(String(error)));
    page.on("console", (message) => {
      if (message.type() !== "error") return;
      // Browser network-log noise (the DESIGN-002 `collectClientErrors`
      // precedent): a sanctioned sibling blob-mutation window can 404 a
      // figure transiently, and the browser logs "Failed to load resource"
      // for it. The load-count poll heals that image, so the line is
      // concurrency noise, not an app failure — everything else is still
      // collected and asserted as a real console error.
      if (message.text().startsWith("Failed to load resource")) return;
      consoleErrors.push(message.text());
    });
    const fates = recordResponses(page);

    const response = await page.goto(`${PUBLIC_BASE_URL}/d/${SHARE_TOKEN}`, {
      waitUntil: "load",
    });
    expect(response?.status(), "status: 200").toBe(200);

    // Structure — the server-rendered figures exist with no script running.
    const figureCount = await page.locator(FIGURES).count();
    const inlineCount = await page.locator(INLINE_IMG).count();
    expect(figureCount, "figure_count").toBe(FIGURE_COUNT);
    expect(inlineCount, "figure image anchors").toBe(FIGURE_COUNT);

    // Load proof without page JavaScript: every figure image's real response.
    const srcs: string[] = [];
    for (let index = 0; index < inlineCount; index += 1) {
      const src = await page.locator(INLINE_IMG).nth(index).getAttribute("src");
      expect(src, `figure ${index} carries a src`).not.toBeNull();
      srcs.push(new URL(src ?? "", page.url()).href);
    }
    const loadedImageCount = await waitForAllFiguresLoaded(page, fates, srcs);
    expect(loadedImageCount, "loaded_image_count over the wire").toBe(
      FIGURE_COUNT,
    );

    // No client runtime ever executed: zero errors in a JS-disabled page.
    expect(pageErrors, "page_errors").toEqual([]);
    expect(consoleErrors, "console_errors").toEqual([]);

    // The CSS unavailable fallback and an auth gate are both absent.
    const bodyText = (await page.locator("body").innerText()) ?? "";
    expect(bodyText).not.toContain(UNAVAILABLE_TEXT);
    expect(bodyText.toLowerCase()).not.toContain("sign in");

    const observed = {
      scenario: "SC-UI-003-1",
      url: `${PUBLIC_BASE_URL}/d/${SHARE_TOKEN}`,
      javascriptEnabled: false,
      status: response?.status() ?? null,
      figure_count: figureCount,
      loaded_image_count: loadedImageCount,
      page_errors: pageErrors.length,
      console_errors: consoleErrors.length,
      figureSrcs: srcs,
      figureImageFates: Object.fromEntries(
        srcs.map((src) => [src, fates.get(src) ?? null]),
      ),
    };
    console.log(
      `public-reader-server-only AC-1 figure_count=${figureCount} loaded_image_count=${loadedImageCount} page_errors=${pageErrors.length}`,
    );
    await saveArtifacts(page, testInfo, "ac-1-js-disabled-artifact", observed);
    await context.close();
  });

  test("public-reader-server-only AC-4: the Worker HTML already carries five figure images before any browser script runs", async ({
    browser,
    request,
  }, testInfo) => {
    test.info().annotations.push({
      type: "scenario",
      description: "SC-UI-003-4",
    });
    applyFiguresFixture();

    // Anonymous, non-browser: no cookies, no storage, no script engine.
    const response = await request.get(`${PUBLIC_BASE_URL}/d/${SHARE_TOKEN}`);
    expect(response.status(), "status: 200").toBe(200);
    const contentType = response.headers()["content-type"] ?? "";
    expect(contentType).toContain("text/html");
    const body = await response.text();
    expect(body.length, "non-empty server response").toBeGreaterThan(0);
    expect(body).not.toContain(UNAVAILABLE_TEXT);

    // Parse the REAL response HTML with scripts inert and count the figures
    // the server sent — hydration is not part of this pipeline.
    const context = await browser.newContext({ javaScriptEnabled: false });
    const page = await context.newPage();
    await page.setContent(body, { waitUntil: "load", timeout: 15_000 });
    const responseFigureCount = await page.locator(FIGURES).count();
    const responseImgCount = await page.locator(INLINE_IMG).count();
    const responseImgTagsTotal = await page.locator("img").count();
    expect(responseFigureCount, "response_figure_count").toBe(FIGURE_COUNT);
    expect(responseImgCount, "response_img_count").toBe(FIGURE_COUNT);

    // The same five figures must be the ones a JS-disabled browser renders.
    const browserFigureCount = await (async () => {
      const nav = await page.goto(`${PUBLIC_BASE_URL}/d/${SHARE_TOKEN}`, {
        waitUntil: "load",
      });
      expect(nav?.status(), "status: 200").toBe(200);
      return page.locator(FIGURES).count();
    })();
    expect(browserFigureCount, "browser_figure_count").toBe(FIGURE_COUNT);

    const observed = {
      scenario: "SC-UI-003-4",
      url: `${PUBLIC_BASE_URL}/d/${SHARE_TOKEN}`,
      requestKind: "anonymous APIRequestContext (no cookies, no script engine)",
      status: response.status(),
      contentType,
      bodyLength: body.length,
      response_figure_count: responseFigureCount,
      response_img_count: responseImgCount,
      response_img_tags_total: responseImgTagsTotal,
      response_img_count_note:
        "response_img_count is the reading-column figure images (the sprint's DESIGN-002 counting convention); response_img_tags_total additionally includes each Figure's popover-enlargement clone, which repeats its src.",
      browser_figure_count: browserFigureCount,
    };
    console.log(
      `public-reader-server-only: passed (response_img_count=${responseImgCount} browser_figure_count=${browserFigureCount} status=${response.status()})`,
    );
    await saveArtifacts(page, testInfo, "ac-4-server-html-artifact", observed);
    await context.close();
  });
});
