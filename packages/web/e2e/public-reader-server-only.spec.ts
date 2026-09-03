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
 * suite runs, so `applyFiguresFixture()` re-applies the canonical PLAT-002 /
 * FIX-FIXTURE-REMOTE document-12 shape immediately before the assertions:
 * five figures over the same two committed asset bytes, three as
 * document-local relative srcs (bare asset ids, joined to the reader's
 * `/d/<token>/assets` base) and two as absolute-URL srcs — and
 * EVERY one of them resolves against the Worker's public asset route
 * `/d/<token>/assets/<id>`, never against the CF-Access-gated Hono origin:
 * a browser-native `<img>` carries no service-token credentials, so only the
 * Worker route (which attaches those headers server-side) can serve the
 * bytes to a page whose JavaScript is disabled. One authored `#wide` figure
 * — the same invariants the DESIGN-002 / DESIGN-004 suites read. All writes
 * are idempotent upserts under the shared advisory lock, pointed at
 * `holocron_nonprod` only.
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
const BLOB_ROOT = path.resolve(
  process.cwd(),
  process.env.HOLO_BLOB_ROOT ?? "../../.tmp/holocron-blobs",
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
 * The two absolute-URL figures reuse ONLY the two in-measure assets — never
 * the #wide chart — and target the Worker's public asset route by absolute
 * URL (the reader's fully-qualified-src path). The CF-Access-gated origin is
 * deliberately NOT a browser-facing image host: only the Worker route can
 * serve its bytes to a JavaScript-disabled page.
 */
const ABSOLUTE_URL_IMAGES = [
  {
    assetIndex: 1,
    caption: "Publication timeline of the underlying research corpus",
  },
  {
    assetIndex: 2,
    caption: "Deployment topology referenced by the long-form evidence section",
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
 * Materialize one committed fixture's bytes into the real content-addressed
 * blob filesystem the running origin reads (idempotent: identical sha256
 * bytes at the identical path).
 */
function materializeBlobBytes(file: string): {
  sha: string;
  storagePath: string;
} {
  const bytes = readFileSync(path.join(PLATFORM_FIXTURES_DIR, file));
  const sha = createHash("sha256").update(bytes).digest("hex");
  const storagePath = `${sha.slice(0, 2)}/${sha.slice(2, 4)}/${sha}`;
  const blobDir = path.join(BLOB_ROOT, sha.slice(0, 2), sha.slice(2, 4));
  mkdirSync(blobDir, { recursive: true });
  writeFileSync(path.join(blobDir, sha), bytes);
  return { sha, storagePath };
}

/**
 * The canonical document-12 body (PLAT-002 + FIX-FIXTURE-REMOTE v13):
 * three document-local blob figures (one authored #wide) plus two
 * absolute-URL figures, ALL FIVE resolving to the Worker's public asset
 * route `/d/<token>/assets/<id>` so every image loads from real committed
 * bytes WITHOUT client JavaScript and WITHOUT origin credentials. The
 * document-local links are bare asset ids: the reader joins them to its
 * `/d/<token>/assets` base, which is the Worker hop (a literal `assets/<id>`
 * markdown src would double the segment and 404). The CF-Access-gated origin
 * is deliberately NOT a browser-facing image host: a browser-native `<img>`
 * carries no service-token credentials, so only the Worker route (which
 * attaches those headers server-side) can serve the bytes.
 */
function figuresDocumentContent(assetIds: readonly string[]): string {
  const localLines = FIGURE_ASSETS.map(
    (asset, index) =>
      `![${asset.caption}](${assetIds[index]} "${asset.title}")`,
  ).join("\n\n");
  const absoluteUrlLines = ABSOLUTE_URL_IMAGES.map(
    ({ assetIndex, caption }) => {
      return `![${caption}](${PUBLIC_BASE_URL}/d/${SHARE_TOKEN}/assets/${assetIds[assetIndex]})`;
    },
  ).join("\n\n");
  return `# E2E Markdown Reading Fixture

## Native document fidelity

This seeded article verifies **bold emphasis**, *italic emphasis*, and a [secure source](https://example.com/e2e-markdown-source) inside the same real document reader used by saved knowledge.

> A quoted callout must remain visually distinct and constrained to the reader width.

### Recovery checklist

- Preserve the originating list position when returning.
- Keep long paragraphs readable without horizontal clipping.
- Retain document actions after scrolling to the end.

1. Synchronize durable data.
2. Render its structured content.
3. Recover navigation context.

| Surface | Expected behavior |
| --- | --- |
| Reader | Structured text remains legible |
| Back | Returns to the same article list |

\`\`\`ts
const result = await recoverDocument();
assert(result.isDurable);
\`\`\`

## Long-form evidence

Native readers must keep a coherent line length when a report contains detailed operational context. This paragraph intentionally describes the same deterministic fixture in enough prose to cross the initial viewport while remaining ordinary product content: a durable command produces a server-side record, Zero synchronizes that record to the device, and the article screen preserves both the content hierarchy and the operator's path back to the library.

The second long paragraph ensures that scrolling reaches a true ending rather than only a short body. It records that recovery should be observable, source links should be reachable, and document-level actions should remain available after the user has read the complete evidence. The fixture is deterministic so a manual run can distinguish rendering regressions from changing upstream content.

## Completion

The end of this fixture is intentional: reaching it proves that the real scroll container handles headings, lists, a quote, a table, code, links, and long prose together.

## Figure evidence

${localLines}

${absoluteUrlLines}`;
}

/**
 * Re-apply the canonical five-figure fixture: materialize committed blob
 * bytes, upsert the three file_objects + document_assets links, and set the
 * document body to the canonical v12 shape with the LIVE origin base. One
 * advisory-locked transaction — sibling suites apply their own variants under
 * the same lock, so applications never interleave.
 */
function applyFiguresFixture(): void {
  const rows = FIGURE_ASSETS.map((asset) => {
    const { sha, storagePath } = materializeBlobBytes(asset.file);
    return { ...asset, sha, storagePath };
  });

  const statements: string[] = ["SELECT pg_advisory_xact_lock(918273645)"];
  const assetIds: string[] = [];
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
    assetIds.push(id);
  }
  statements.push(
    `UPDATE documents SET content = '${figuresDocumentContent(assetIds).replace(/'/g, "''")}' WHERE share_token = '${SHARE_TOKEN}'`,
  );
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
    applyFiguresFixture();

    const context = await browser.newContext({ javaScriptEnabled: false });
    const page = await context.newPage();
    const pageErrors: string[] = [];
    const consoleErrors: string[] = [];
    page.on("pageerror", (error) => pageErrors.push(String(error)));
    page.on("console", (message) => {
      if (message.type() === "error") consoleErrors.push(message.text());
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
    await scrollThroughDocument(page);
    await expect
      .poll(() => srcs.filter((src) => isLoadedImage(fates.get(src))).length, {
        timeout: 30_000,
        message: "loaded_image_count over the wire",
      })
      .toBe(FIGURE_COUNT);
    const loadedImageCount = srcs.filter((src) =>
      isLoadedImage(fates.get(src)),
    ).length;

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
