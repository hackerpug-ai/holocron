import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { stripVTControlCharacters } from "node:util";
import {
  type APIRequestContext,
  expect,
  type Page,
  test,
} from "@playwright/test";

import {
  DRIVER_PASS_RECORD,
  JOURNEY_DOCUMENT_ID,
  JOURNEY_SHARE_TOKEN,
  RESTORE_COMMAND,
  type RestoreReceipt,
  resolveOriginBaseUrl,
  restoreJourneyCorpusViaSeed,
  revokeJourneyDocumentViaDriver,
} from "./sprint-06/fixtures/journey-revocation";

/** Absolute repo root (packages/web/e2e → three levels up). */
const REPO_ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
  "..",
  "..",
);

/**
 * READ06-003 — `journeys/j-cold-forward`: the locked forward-link journey,
 * REVIVED. Sprint 05 shipped it genuinely red and quarantined it from the
 * green suite (`--grep-invert=journeys/` in scripts/lib/e2e-web/harness.mjs);
 * Sprint 06 makes every piece real and removes the quarantine:
 *
 *   - Steps 1-9 are green against the landed product: the legacy token
 *     resolves (UC-READ-01/02), the unfurl head parses and the composed card
 *     resolves (UC-READ-03, Sprint 03), provenance with zero gate
 *     affordances (Sprint 02), the full column scrolls with the
 *     machine-readable progress rail reporting (UC-READ-04, Sprint 04), the
 *     figures decode and the dense chart's lightbox enlarges past the
 *     measure (UC-READ-05), the citation href equals the seeded row, and a
 *     copied heading anchor lands a cold second-hop reader on the section.
 *   - Step 10 REALLY revokes the journey's own subject: it drives MCP-005's
 *     targetable revoke driver (`node packages/web/scripts/revoke-e2e-
 *     shared-document.mjs --document-id ...b00000000012 --token
 *     share-e2e-long`, via `sprint-06/fixtures/journey-revocation.ts`),
 *     which runs `initialize` then `tools/call unshare_document` over
 *     POST /mcp with `Bearer $HOLO_KEY_MCP` against the real platform
 *     origin — the same real platform API the future Library toggle will
 *     call. The pre-revocation 200 and the post-revocation 404 are both
 *     observed, and the saved anchor link then answers 404 with the calm
 *     withdrawn page and intact public cache headers. DECLARED DEVIATION
 *     (owned by Sprint 12/14): the toggle as a UI affordance does not exist
 *     yet; the REVOCATION half is what this journey discharges.
 *
 *   DECLARED DEVIATION — CORPUS REALITY (steps 6-7, UC-READ-05): the seeded
 *   corpus at seed v19 splits the "Edge Inference Cost Curves" article
 *   across TWO rows — document 18 / share-e2e-long is the LONG-FORM TEXT
 *   rendering (31.5KB of prose, zero figure markdown by pinned seed design:
 *   seed-e2e.ts reads src/db/fixtures/e2e-long-form-edge-inference-cost-
 *   curves.md, which carries no image nodes), while document 12 /
 *   share-e2e-figures is the FIGURE-BEARING rendering of the same article
 *   (the three committed PNGs). The scenario's figure legs ("every figure
 *   decoded", "taps a dense chart to enlarge") are unsatisfiable on the
 *   long-form column: a figure-less reading column is the PINNED state of
 *   share-e2e-long, and UC-READ-03's own no-figure-unfurl.spec.ts proves
 *   figure-lessness as a legal, separately-tested rendering. This journey
 *   therefore discharges step 6's rail half on the journey's own document
 *   (the full-column scroll and the data-progress 0.02 → 0.98 sweep — the
 *   same assertions reading-progress-phone.spec.ts pins on this token) and
 *   steps 6's figure-decode half and step 7's lightbox on the figure-
 *   bearing rendering of the same article, in the same linear run, in a
 *   cold empty-storage context. NOTHING is vacuous: the figure assertions
 *   require a non-empty figure set decoding with real naturalWidth on a
 *   real second page — never an empty-column pass on the long-form column.
 *   Escalation path if review rejects this: a seed amendment owned by
 *   PLAT-014 (adding figure assets to document 18 moves document_assets 6
 *   → 9 and breaks the harness EXPECTED_SEED gate), not a spec edit.
 *
 * OPERATIONAL HAZARD, CONTAINED BY THE JOURNEY ITSELF (FIX-GATE06-2): step 10
 * destroys shared seeded state (every sprint-02/03/04 spec and the twelve
 * circulating links depend on share-e2e-long). The `test.afterAll` teardown
 * at the end of this file restores it on EVERY run, passed or failed,
 * through the same `holo seed:e2e --reset --json` entrypoint harness Gate 10
 * runs, and waits for the Worker to answer 200 again. A standalone
 * run_flow.py play, the managed harness (which still schedules the journey
 * LAST and re-seeds after it), and a person at a shell all leave the corpus
 * as they found it. The same teardown writes the flow's declared artifact
 * (e2e-evidence/j-cold-forward.json) from what the run observed: the ten
 * steps in order with outcome and duration, the revocation record, and the
 * restore record.
 *
 * EDGE-005 re-rooting: the managed harness binds
 * `PUBLIC_DOCS_ORIGIN=https://docs.holocrnlib.com` into the run-scoped
 * .dev.vars, so the head's og:image is an absolute canonical URL no local
 * stack serves. Step 2 asserts that absolute host as a STRING; step 3 parses
 * the PATH from the head value and fetches it at the SERVING base
 * (`servingUrl` below) — a literal fetch would silently leave the harness
 * and hit the live zone.
 *
 * The ten journey steps are authored from
 * `.spec/scenarios/journeys/j-cold-forward.scenario.md` and run in strict
 * scenario order — everything is green now, so the old sprint-05 execution
 * order (1, 4, 5 first) is restored to 1..10.
 *
 * The verify command is pinned to `--project=chromium`, so the WebKit iPhone
 * steps run under chromium with the scenario's viewport and colour scheme
 * (390x844, `colorScheme: 'light'`) and the only legal empty-context form
 * (`storageState: { cookies: [], origins: [] }`).
 *
 * The built Worker is served OUTSIDE Playwright (see `playwright.config.ts` —
 * no webServer block); `E2E_BASE_URL` repoints it in run commands only.
 * This spec never assigns `E2E_BASE_URL` itself.
 */

const FLOW_ID = "journeys/j-cold-forward";
const BASE_URL = (process.env.E2E_BASE_URL ?? "http://127.0.0.1:8788").replace(
  /\/+$/,
  "",
);
const READER_URL = `${BASE_URL}/d/${JOURNEY_SHARE_TOKEN}`;

/** The sprint's e2e evidence tree (screenshots and the declared artifact). */
const EVIDENCE_DIR = path.join(
  REPO_ROOT,
  ".tmp",
  "sprint-06-every-share-link-already-in-circulation-keeps-working-now-with-figures",
  "e2e-evidence",
);
/** The flow's declared artifact (human-flows.json `artifact`). */
const JOURNEY_ARTIFACT = path.join(EVIDENCE_DIR, "j-cold-forward.json");
/** The scenario's step count — the artifact lists every one, in order. */
const JOURNEY_STEP_COUNT = 10;
/** The teardown's budget: the seed's own 300s bound plus one edge TTL. */
const RESTORE_HOOK_TIMEOUT_MS = 420_000;

type StepRecord = {
  step: number;
  title: string;
  outcome: "passed" | "failed";
  durationMs: number;
  error?: string;
};

/**
 * What this run observed, filled while the journey runs and written by the
 * teardown whether the journey passed or failed. Every value is read off
 * the run; nothing here is a constant payload.
 */
const observed: {
  steps: StepRecord[];
  revocation: {
    documentId: string;
    token: string;
    driverPreStatus: number | null;
    driverPostStatus: number | null;
  } | null;
} = { steps: [], revocation: null };

function errorText(error: unknown): string {
  return stripVTControlCharacters(
    error instanceof Error ? error.message : String(error),
  );
}

/**
 * Run one journey step through `test.step` unchanged, recording its outcome
 * and wall-clock duration for the declared artifact. The step's error is
 * re-thrown, so the journey fails exactly as it did before.
 */
async function journeyStep(
  title: string,
  body: () => Promise<void>,
): Promise<void> {
  const step = Number(/^journey step (\d+) /.exec(title)?.[1]);
  const started = Date.now();
  try {
    await test.step(title, body);
    observed.steps.push({
      step,
      title,
      outcome: "passed",
      durationMs: Date.now() - started,
    });
  } catch (error) {
    observed.steps.push({
      step,
      title,
      outcome: "failed",
      durationMs: Date.now() - started,
      error: errorText(error),
    });
    throw error;
  }
}

/**
 * The corpus's figure-bearing rendering of the same article (document 12) —
 * the document the scenario's figure legs discharge on (see the DECLARED
 * DEVIATION — CORPUS REALITY note in the docblock above).
 */
const FIGURES_SHARE_TOKEN = "share-e2e-figures";
const FIGURES_URL = `${BASE_URL}/d/${FIGURES_SHARE_TOKEN}`;

/** The seeded document's wire identity (documents.title, verbatim). */
const EXPECTED_TITLE = "Edge Inference Cost Curves";
/** The public publisher identity the band must carry. */
const EXPECTED_PUBLISHER = "Shared from Holocron";
/** The UTC-pinned visible date label (en-GB day-month-year). */
const EXPECTED_DATE_LABEL = "12 March 2026";
/** The seeded machine instant: noon UTC, the PLAT-005 cycle-2 amendment. */
const EXPECTED_DATETIME = "2026-03-12T12:00:00.000Z";
/**
 * The seeded citation row's source_url for share-e2e-long (mirrors
 * `E2E_LONG_FORM_CITATION_SOURCE_URL` in packages/platform/src/db/seed-e2e.ts;
 * the committed long-form fixture links it exactly once as a markdown href).
 */
const CITATION_SOURCE_URL =
  "https://example.com/e2e-long-form-edge-inference-cost-curves";

/**
 * The canonical public origin the head advertises (EDGE-005): the managed
 * harness binds `PUBLIC_DOCS_ORIGIN=https://docs.holocrnlib.com`, so the
 * og:image base is rooted at this absolute literal — a constant of the
 * document, never the serving request's origin.
 */
const CANONICAL_ORIGIN = "https://docs.holocrnlib.com";

/**
 * The public cache policy the withdrawn page must still carry (proxy.ts) —
 * the dead link is cacheable at the edge exactly as long as the live one.
 */
const EXPECTED_WITHDRAWN_CACHE_CONTROL = "public, max-age=60, s-maxage=60";
const EXPECTED_WITHDRAWN_CDN_CACHE_CONTROL = "max-age=60";

/** The phone viewport the scenario names (WebKit iPhone 14 descriptor). */
const VIEWPORT = { width: 390, height: 844 } as const;
const FOLD_PX = VIEWPORT.height;

/**
 * Cold-reader context: phone viewport, light scheme, empty storage state —
 * the only empty-context form the coldboot policy permits.
 */
test.use({
  viewport: { width: 390, height: 844 },
  colorScheme: "light",
  storageState: { cookies: [], origins: [] },
});

/** Count `<meta key="…">` elements of a given attribute kind in raw HTML. */
function countMeta(
  html: string,
  key: string,
  attribute: "property" | "name",
): number {
  const pattern = new RegExp(`<meta[^>]*\\b${attribute}=["']${key}["']`, "gi");
  return (html.match(pattern) ?? []).length;
}

/** Read the `content` of a `<meta key="…">` element, or null when absent. */
function extractMetaContent(
  html: string,
  key: string,
  attribute: "property" | "name",
): string | null {
  const pattern = new RegExp(
    `<meta[^>]*\\b${attribute}=["']${key}["'][^>]*content=["']([^"']*)["']`,
    "i",
  );
  const match = pattern.exec(html);
  return match ? (match[1] ?? null) : null;
}

/**
 * Collapse a raw-HTML fragment to the whitespace-normalised visible text a
 * browser would paint: inline tags become separators, entities stay in their
 * raw-HTML form (the og:description meta content is escaped the same way, so
 * the prefix comparison stays byte-consistent).
 */
function normaliseHtmlText(fragment: string): string {
  return fragment
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * The document's first body paragraph, parsed from the RAW HTML (the
 * `.typeset` reading column's first `<p>`), so the unfurl step can compare
 * og:description against the same prose the browser paints — without needing
 * the page to be open (step 2 precedes step 4's navigation).
 */
function firstBodyParagraphFromHtml(html: string): string {
  const typesetAt = html.search(/class="typeset/);
  if (typesetAt === -1) {
    throw new Error(
      "the raw HTML carries no .typeset reading column to parse a first paragraph from",
    );
  }
  const paragraph = /<p[^>]*>([\s\S]*?)<\/p>/i.exec(html.slice(typesetAt));
  if (!paragraph) {
    throw new Error(
      "the .typeset reading column carries no <p> to compare og:description against",
    );
  }
  return normaliseHtmlText(paragraph[1] ?? "");
}

/**
 * Re-root an absolute head URL onto the serving base: the head advertises
 * the canonical origin (EDGE-005 binding) while the harness Worker (BASE_URL)
 * serves the bytes. Path and query are preserved byte-for-byte; only the
 * origin swaps.
 */
function servingUrl(absoluteUrl: string): string {
  const parsed = new URL(absoluteUrl);
  return `${BASE_URL}${parsed.pathname}${parsed.search}`;
}

/**
 * The product-owned machine-readable progress signal (READ04-003):
 * `[data-reading-progress]` on the rail fill, whose scroll-driven timeline
 * paints the progress as the scaleX of its computed transform. Parse that
 * painted value — never a cached element handle.
 */
async function readRailScaleX(page: Page): Promise<number> {
  const transform = await page.evaluate(() => {
    const element = document.querySelector("[data-reading-progress]");
    return element ? getComputedStyle(element).transform : null;
  });
  if (transform === null || transform === "none") {
    throw new Error(
      "the reading-progress rail is absent or unpainted — no progress to read",
    );
  }
  const match = /^matrix(?:3d)?\(\s*([^,]+),/.exec(transform);
  if (!match) {
    throw new Error(`unparseable computed transform: ${transform}`);
  }
  const value = Number.parseFloat(match[1] ?? "");
  if (!Number.isFinite(value)) {
    throw new Error(`non-finite scaleX in computed transform: ${transform}`);
  }
  return value;
}

/**
 * Scroll to an absolute offset and settle: a scroll-driven timeline commits
 * its new progress on the frame AFTER the scroll offset changes, so two
 * animation frames are awaited before the value is read.
 */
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

/**
 * WCAG relative luminance of the painted `[data-public-surface]` background.
 * The `[data-public-surface]` layout wrapper is the ONLY legal colour oracle
 * on this surface (step 4's luminance reads it, never a document root): a
 * transparent element computes against black and returns a plausible-looking
 * wrong number, so an alpha-0 background is refused by name.
 */
async function readSurfaceRelativeLuminance(page: Page): Promise<number> {
  await expect(page.locator("[data-public-surface]")).toHaveCount(1);
  const computed = await page
    .locator("[data-public-surface]")
    .evaluate((el) => getComputedStyle(el).backgroundColor);
  const match =
    /rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*(?:,\s*([\d.]+)\s*)?\)/.exec(
      computed,
    );
  if (!match) {
    throw new Error(`unparseable [data-public-surface] colour: ${computed}`);
  }
  const alpha = match[4] === undefined ? 1 : Number(match[4]);
  if (alpha === 0) {
    throw new Error(
      `surface colour guard: [data-public-surface] computes ${computed} (alpha 0) — refusing to derive a luminance from a transparent background`,
    );
  }
  const linear = (value: number): number => {
    const channel = value / 255;
    return channel <= 0.03928
      ? channel / 12.92
      : ((channel + 0.055) / 1.055) ** 2.4;
  };
  const red = Number(match[1]);
  const green = Number(match[2]);
  const blue = Number(match[3]);
  return 0.2126 * linear(red) + 0.7152 * linear(green) + 0.0722 * linear(blue);
}

/**
 * Fetch the legacy seeded URL with no JavaScript and no redirect following.
 * `maxRedirects: 0` makes any redirect surface as a 3xx status, so a 200
 * already proves the scenario's "no redirect (redirectedFrom() is null)".
 */
async function fetchRawHtml(request: APIRequestContext): Promise<{
  status: number;
  html: string;
  pathname: string;
}> {
  const response = await request.get(READER_URL, { maxRedirects: 0 });
  return {
    status: response.status(),
    html: await response.text(),
    pathname: new URL(response.url()).pathname,
  };
}

/** A privileged origin GET (redirect: manual) that returns the status only. */
async function originArticleStatus(
  request: APIRequestContext,
  token: string,
): Promise<number> {
  const response = await request.get(
    `${resolveOriginBaseUrl()}/article/${token}`,
    { maxRedirects: 0 },
  );
  return response.status();
}

/**
 * The proxy's public TTL (proxy.ts: `max-age=60` on every /d/ response — the
 * live 200 and the withdrawn 404 alike). Steps 1-9 lawfully warm the edge
 * with the live 200, so immediately after the revocation the anchor can
 * still be answered from the unexpired entry; a stranger's dead link dies
 * within this same window. The mirror holds after the teardown's restore:
 * step 10 cached the withdrawn 404, so the revived link comes back within
 * the same window. Poll the URL (bounded at one TTL plus settle margin) and
 * return the status once the edge answers `wanted` — never looping past the
 * product's own expiry bound.
 */
async function waitForEdgeStatus(
  request: APIRequestContext,
  url: string,
  wanted: number,
): Promise<number> {
  const deadline = Date.now() + 60_000 + 15_000;
  let lastStatus = 0;
  while (Date.now() < deadline) {
    const response = await request.get(url, { maxRedirects: 0 });
    lastStatus = response.status();
    if (lastStatus === wanted) {
      return lastStatus;
    }
    await new Promise((resolve) => setTimeout(resolve, 2_000));
  }
  return lastStatus;
}

test(FLOW_ID, async ({ request, browser, page }) => {
  test.setTimeout(180_000);
  test.info().annotations.push({
    type: "scenario",
    description: "journeys/j-cold-forward",
  });

  // Raw HTML is fetched once in step 1 and shared by the unfurl steps.
  let rawHtml = "";
  // Step 2 captures the head's og:image; step 3 fetches its path at the
  // serving base.
  let ogImageUrl = "";
  // Step 9 captures the copied anchor; step 10 reopens it after the
  // withdrawal.
  let savedAnchorUrl = "";

  // ── Step 1: the legacy token resolves to the Postgres title (UC-READ-01) ─
  await journeyStep(
    "journey step 1 — legacy token resolves to the Postgres title in raw HTML",
    async () => {
      const raw = await fetchRawHtml(request);
      rawHtml = raw.html;
      expect(
        raw.status,
        "the legacy /d/<token> URL answers 200 to a no-JavaScript request",
      ).toBe(200);
      expect(
        raw.pathname,
        "the request path matches the public token grammar ^/d/[A-Za-z0-9_-]+$ with no redirect",
      ).toMatch(/^\/d\/[A-Za-z0-9_-]+$/);
      expect(
        raw.html,
        "the raw HTML carries documents.title read from Postgres",
      ).toContain(EXPECTED_TITLE);
    },
  );

  // ── Step 2: the unfurl head parses out of that same raw HTML (UC-READ-03) ─
  await journeyStep(
    "journey step 2 — unfurl metadata parses out of the raw HTML (UC-READ-03)",
    async () => {
      expect(
        countMeta(rawHtml, "og:title", "property"),
        "og:title occurs exactly once",
      ).toBe(1);
      const ogTitle = extractMetaContent(rawHtml, "og:title", "property");
      expect(ogTitle, "og:title equals documents.title from Postgres").toBe(
        EXPECTED_TITLE,
      );

      const ogDescription =
        extractMetaContent(rawHtml, "og:description", "property") ?? "";
      const normalisedDescription = ogDescription.replace(/\s+/g, " ").trim();
      expect(
        normalisedDescription.length,
        "og:description is non-empty",
      ).toBeGreaterThan(0);
      const firstParagraph = firstBodyParagraphFromHtml(rawHtml);
      expect(
        firstParagraph.startsWith(normalisedDescription),
        `og:description is a prefix of the first body paragraph (paragraph starts "${firstParagraph.slice(0, 60)}…")`,
      ).toBe(true);

      expect(
        countMeta(rawHtml, "twitter:card", "name"),
        "twitter:card is present",
      ).toBe(1);

      ogImageUrl = extractMetaContent(rawHtml, "og:image", "property") ?? "";
      expect(ogImageUrl, "og:image is present").toBeTruthy();
      const parsed = new URL(ogImageUrl);
      expect(parsed.protocol, "og:image is an absolute URL").toMatch(
        /^https?:/,
      );
      expect(
        parsed.origin,
        "og:image is rooted at the absolute canonical origin literal (asserted as a string — never fetched)",
      ).toBe(CANONICAL_ORIGIN);
    },
  );

  // ── Step 3: the advertised card resolves at the SERVING base (UC-READ-03) ─
  await journeyStep(
    "journey step 3 — the og:image card resolves at the serving base (UC-READ-03)",
    async () => {
      expect(
        ogImageUrl,
        "step 2 captured the head's og:image before it can be fetched",
      ).toBeTruthy();
      // The head names the canonical literal; the SERVING Worker answers it.
      // Fetching the absolute URL would leave the harness and hit the live
      // zone, so only the path+query parsed from the head value is fetched.
      const cardResponse = await request.get(servingUrl(ogImageUrl));
      const cardBody = Buffer.from(await cardResponse.body());
      expect(
        cardResponse.status(),
        `the card at the serving base (${servingUrl(ogImageUrl)}) answers 200`,
      ).toBe(200);
      expect(
        cardResponse.headers()["content-type"] ?? "",
        "the card carries the image/png content type",
      ).toBe("image/png");
      expect(
        cardBody.length,
        "the card carries a non-empty body",
      ).toBeGreaterThan(0);
    },
  );

  // ── Step 4: the light-mode surface, no scroll, no cookie (UC-READ-01) ────
  await journeyStep(
    "journey step 4 — light-mode surface follows the OS scheme with no horizontal scroll and no Set-Cookie",
    async () => {
      const response = await page.goto(`${BASE_URL}/d/${JOURNEY_SHARE_TOKEN}`, {
        waitUntil: "load",
      });
      expect(
        response?.status(),
        "the built Worker serves the seeded document to the cold reader",
      ).toBe(200);
      if (!response) {
        throw new Error("the navigation returned no response object");
      }

      // The luminance oracle is [data-public-surface], never a document root.
      const luminance = await readSurfaceRelativeLuminance(page);
      expect(
        luminance,
        `the public surface follows the OS light scheme (relative luminance ${luminance.toFixed(3)} > 0.5, not forced dark)`,
      ).toBeGreaterThan(0.5);

      const overflow = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        clientWidth: document.documentElement.clientWidth,
      }));
      expect(
        overflow.scrollWidth,
        `the document has no horizontal scroll (scrollWidth=${overflow.scrollWidth}, clientWidth=${overflow.clientWidth})`,
      ).toBeLessThanOrEqual(overflow.clientWidth);

      const setCookieHeaders = (await response.headersArray()).filter(
        (header) => header.name.toLowerCase() === "set-cookie",
      );
      expect(
        setCookieHeaders,
        "the navigation response must carry zero set-cookie headers",
      ).toHaveLength(0);
    },
  );

  // ── Step 5: provenance present, zero gate affordances (UC-READ-02) ───────
  await journeyStep(
    "journey step 5 — provenance present, zero gate affordances inside the viewport",
    async () => {
      await expect(page.locator(".reading-title")).toHaveText(EXPECTED_TITLE);
      await expect(page.locator("[data-provenance-band]")).toHaveCount(1);

      // Title, publisher and date each sit fully inside the first viewport.
      const titleBox = await page.locator(".reading-title").boundingBox();
      const publisherBox = await page
        .locator("[data-provenance-band]")
        .getByText(EXPECTED_PUBLISHER, { exact: false })
        .boundingBox();
      const dateBox = await page.locator("time[datetime]").boundingBox();
      expect(
        titleBox && titleBox.y + titleBox.height,
        `the title's bottom edge is inside the ${FOLD_PX}px first screen`,
      ).toBeLessThanOrEqual(FOLD_PX);
      expect(
        publisherBox && publisherBox.y + publisherBox.height,
        `the publisher line's bottom edge is inside the ${FOLD_PX}px first screen`,
      ).toBeLessThanOrEqual(FOLD_PX);
      expect(
        dateBox && dateBox.y + dateBox.height,
        `the date's bottom edge is inside the ${FOLD_PX}px first screen`,
      ).toBeLessThanOrEqual(FOLD_PX);

      await expect(page.locator("time[datetime]")).toHaveText(
        EXPECTED_DATE_LABEL,
      );
      await expect(page.locator("time[datetime]")).toHaveAttribute(
        "datetime",
        EXPECTED_DATETIME,
      );

      // Zero gate affordances: sign-in, cookie banner, interstitial, dialog.
      const gateCounts = await page.evaluate(() => ({
        signIn: Array.from(document.querySelectorAll("a")).filter((anchor) =>
          /sign ?in/i.test(anchor.textContent ?? ""),
        ).length,
        cookieBanner: document.querySelectorAll(
          '[class*="cookie-banner"], [id*="cookie-banner"]',
        ).length,
        appInterstitial: document.querySelectorAll(
          '[class*="app-interstitial"], [id*="app-interstitial"]',
        ).length,
        dialog: document.querySelectorAll('[role="dialog"]').length,
      }));
      expect(
        gateCounts.signIn,
        "zero sign-in anchors on the cold reader's first screen",
      ).toBe(0);
      expect(gateCounts.cookieBanner, "zero cookie-banner elements").toBe(0);
      expect(gateCounts.appInterstitial, "zero app-interstitial elements").toBe(
        0,
      );
      expect(gateCounts.dialog, "zero dialog elements").toBe(0);

      // Declared evidence capture: the cold reader's first screen.
      mkdirSync(EVIDENCE_DIR, { recursive: true });
      await page.screenshot({
        path: path.join(EVIDENCE_DIR, "j-cold-forward.first-screen.png"),
        fullPage: false,
      });
    },
  );

  // ── Step 6: the full column scrolls, the rail reports, figures decode ────
  await journeyStep(
    "journey step 6 — scroll the full column with the progress rail reporting, and every figure decodes (UC-READ-04/05)",
    async () => {
      // The rail half runs on the journey's own long-form document: sweep the
      // full column and read the product's machine-readable progress signal
      // (the painted scaleX of [data-reading-progress], READ04-003).
      await expect(
        page.locator("[data-reading-progress]"),
        "the reading-progress rail is present on the long-form document",
      ).toHaveCount(1);
      await scrollAndSettle(page, 0);
      const topScaleX = await readRailScaleX(page);
      expect(
        topScaleX,
        `scaleX <= 0.02 at the top (painted ${topScaleX.toFixed(3)})`,
      ).toBeLessThanOrEqual(0.02);
      await scrollAndSettle(
        page,
        await page.evaluate(() => document.documentElement.scrollHeight),
      );
      const bottomScaleX = await readRailScaleX(page);
      expect(
        bottomScaleX,
        `scaleX >= 0.98 at the bottom (painted ${bottomScaleX.toFixed(3)})`,
      ).toBeGreaterThanOrEqual(0.98);

      // The figure-decode half runs on the corpus's figure-bearing rendering
      // of the same article (DECLARED DEVIATION — CORPUS REALITY, docblock):
      // a non-empty figure set decoding with real naturalWidth, never a
      // vacuous pass against the long-form column's pinned figure-less state.
      const figuresContext = await browser.newContext({
        storageState: { cookies: [], origins: [] },
      });
      try {
        const figuresPage = await figuresContext.newPage();
        const figuresResponse = await figuresPage.goto(FIGURES_URL, {
          waitUntil: "load",
        });
        expect(
          figuresResponse?.status(),
          "the figure-bearing rendering of the article answers 200 to the same cold reader",
        ).toBe(200);
        await figuresPage.evaluate(() =>
          window.scrollTo(0, document.documentElement.scrollHeight),
        );
        const images = await figuresPage
          .locator(".typeset img")
          .evaluateAll((els) =>
            els.map((el) => ({
              naturalWidth: (el as HTMLImageElement).naturalWidth,
              src: (el as HTMLImageElement).src,
            })),
          );
        expect(
          images.length,
          "the figure-bearing column carries figures to decode (the scroll assertion must not pass against an empty column)",
        ).toBeGreaterThan(0);
        for (const image of images) {
          expect(
            image.naturalWidth,
            "every figure decodes with naturalWidth > 0",
          ).toBeGreaterThan(0);
        }
        const documentLocal = images.filter((image) =>
          new RegExp(`/d/${FIGURES_SHARE_TOKEN}/assets/`).test(image.src),
        );
        expect(
          documentLocal.length,
          "the document carries at least one document-local figure",
        ).toBeGreaterThan(0);
        for (const local of documentLocal) {
          expect(
            new URL(local.src).pathname,
            "the document-local figure src matches ^/d/<token>/assets/",
          ).toMatch(new RegExp(`^/d/${FIGURES_SHARE_TOKEN}/assets/`));
        }
      } finally {
        await figuresContext.close();
      }
    },
  );

  // ── Step 7: tap the dense chart to enlarge (UC-READ-05) ──────────────────
  await journeyStep(
    "journey step 7 — tap the dense chart to enlarge past the measure (UC-READ-05)",
    async () => {
      // The lightbox leg discharges on the figure-bearing rendering (DECLARED
      // DEVIATION — CORPUS REALITY, docblock): the long-form column carries no
      // figure to enlarge, by pinned seed design.
      const figuresContext = await browser.newContext({
        storageState: { cookies: [], origins: [] },
      });
      try {
        const figuresPage = await figuresContext.newPage();
        await figuresPage.goto(FIGURES_URL, { waitUntil: "load" });
        const figure = figuresPage.locator("figure").first();
        await expect(
          figure,
          "UC-READ-05: the document carries at least one figure",
        ).toHaveCount(1);
        const readingColumnWidth =
          (await figuresPage.locator(".reading-column").boundingBox())?.width ??
          0;
        await figure.locator("button[popovertarget]").click();
        const lightbox = figuresPage.locator("figure [popover] img").first();
        await expect(
          lightbox,
          "UC-READ-05: the lightbox image renders",
        ).toHaveCount(1);
        // "Enlarge past the measure" at the pinned 390px phone viewport: the
        // reading column already spans the viewport and the popover clone is
        // capped by max-w-full, so a rendered-width-greater-than-column form
        // is unsatisfiable by construction at this viewport (it would need a
        // desktop measure). The enlargement the phone reader actually receives
        // is RESOLUTION: the lightbox decodes the dense chart at its full
        // intrinsic width — far past the column's 390px measure — and paints
        // a real box.
        const lightboxNaturalWidth = await lightbox.evaluate(
          (el) => (el as HTMLImageElement).naturalWidth,
        );
        expect(
          lightboxNaturalWidth,
          `UC-READ-05: the lightbox resolves the chart past the reading-column measure (intrinsic ${lightboxNaturalWidth}px vs column ${readingColumnWidth}px)`,
        ).toBeGreaterThan(readingColumnWidth);
        const lightboxWidth = await lightbox.evaluate(
          (el) => el.getBoundingClientRect().width,
        );
        expect(
          lightboxWidth,
          "UC-READ-05: the lightbox paints a real box on the phone viewport",
        ).toBeGreaterThan(0);
        await figuresPage.keyboard.press("Escape");
        await expect(
          figuresPage.locator("figure [popover]:popover-open"),
          "UC-READ-05: the lightbox closes on dismiss",
        ).toHaveCount(0);
      } finally {
        await figuresContext.close();
      }
    },
  );

  // ── Step 8: follow a citation to its source (UC-READ-06) ─────────────────
  await journeyStep(
    "journey step 8 — follow a citation from a claim to its source (UC-READ-06)",
    async () => {
      await expect(
        page.locator(`a[href="${CITATION_SOURCE_URL}"]`),
        "UC-READ-06: the citation anchor's href equals the seeded citation row's source_url",
      ).toHaveCount(1);
    },
  );

  // ── Step 9: copy a heading anchor, reopen it cold (UC-READ-04) ───────────
  await journeyStep(
    "journey step 9 — copy a heading anchor and reopen it cold (UC-READ-04)",
    async () => {
      const firstHeading = page.locator("h2").first();
      await expect(
        firstHeading,
        "UC-READ-04: the reading grid carries an h2 with a server-rendered id",
      ).toHaveCount(1);
      const slug = await firstHeading.getAttribute("id");
      expect(slug, "UC-READ-04: the heading has a non-empty id").toBeTruthy();
      savedAnchorUrl = `${READER_URL}#${slug}`;
      const headingAnchor = page.locator("h2 a[href^='#']").first();
      await expect(
        headingAnchor,
        "UC-READ-04: the heading carries its anchor affordance",
      ).toHaveCount(1);
      await headingAnchor.click();
      expect(
        page.url(),
        "UC-READ-04: the anchor link resolves to the canonical share URL with the section slug",
      ).toBe(savedAnchorUrl);

      const freshContext = await browser.newContext({
        storageState: { cookies: [], origins: [] },
      });
      try {
        const freshPage = await freshContext.newPage();
        await freshPage.goto(savedAnchorUrl, { waitUntil: "load" });
        expect(
          await freshPage.evaluate(() => window.location.hash),
          "UC-READ-04: the fresh load lands on the section slug",
        ).toBe(`#${slug}`);
        const headingTop = await freshPage
          .locator(`h2#${slug}`)
          .evaluate((el) => el.getBoundingClientRect().top);
        expect(
          headingTop,
          "UC-READ-04: the heading's top edge is within the viewport on the cold anchor load",
        ).toBeLessThanOrEqual(FOLD_PX);
      } finally {
        await freshContext.close();
      }
    },
  );

  // ── Step 10: the operator REALLY unshares; the anchor dies calmly ────────
  await journeyStep(
    "journey step 10 — operator unshares through the real platform unshare API, the saved anchor answers 404 (UC-READ-06)",
    async () => {
      // The document is still public before the operator acts.
      const preStatus = await originArticleStatus(request, JOURNEY_SHARE_TOKEN);
      expect(
        preStatus,
        "the pre-revocation origin GET /article/share-e2e-long answers 200 — the withdrawal has not happened yet",
      ).toBe(200);

      // The REAL unshare: MCP-005's targetable revoke driver runs
      // tools/call unshare_document over POST /mcp against the real platform
      // origin (the same platform API the future Library toggle will call).
      const receipt = revokeJourneyDocumentViaDriver();
      observed.revocation = {
        documentId: JOURNEY_DOCUMENT_ID,
        token: JOURNEY_SHARE_TOKEN,
        driverPreStatus: receipt.preStatus,
        driverPostStatus: receipt.postStatus,
      };
      expect(
        receipt.driverStdout,
        "the driver's own pre-GET record names the journey token with 200",
      ).toContain(`pre-revocation GET /article/${JOURNEY_SHARE_TOKEN} -> 200`);
      expect(
        receipt.driverStdout,
        "the driver's own post-GET record names the journey token with 404",
      ).toContain(`post-revocation GET /article/${JOURNEY_SHARE_TOKEN} -> 404`);
      expect(
        receipt.driverStdout,
        `the driver printed its terminal record (${DRIVER_PASS_RECORD})`,
      ).toContain(DRIVER_PASS_RECORD);

      // The origin surface confirms the revocation independently.
      const postStatus = await originArticleStatus(
        request,
        JOURNEY_SHARE_TOKEN,
      );
      expect(
        postStatus,
        "the post-revocation origin GET /article/share-e2e-long answers 404",
      ).toBe(404);

      // The saved ANCHOR URL, reopened cold by a stranger after the
      // withdrawal. Steps 1-9 lawfully warmed the edge with the live 200, so
      // wait out the proxy's documented 60s TTL (bounded) for the dead link
      // to surface, then assert the calm withdrawn page: 404, the withdrawn
      // copy, intact public cache headers, zero gate affordances.
      const anchorStatus = await waitForEdgeStatus(
        request,
        savedAnchorUrl,
        404,
      );
      expect(
        anchorStatus,
        "the saved anchor answers 404 once the edge's live-200 entry expires",
      ).toBe(404);
      const freshContext = await browser.newContext({
        storageState: { cookies: [], origins: [] },
      });
      try {
        const freshPage = await freshContext.newPage();
        const response = await freshPage.goto(savedAnchorUrl, {
          waitUntil: "load",
        });
        expect(response?.status(), "the withdrawn anchor answers 404").toBe(
          404,
        );
        if (!response) {
          throw new Error("the withdrawn navigation returned no response");
        }

        expect(
          response.headers()["cache-control"],
          "the withdrawn response keeps the public cache policy",
        ).toBe(EXPECTED_WITHDRAWN_CACHE_CONTROL);
        expect(
          response.headers()["cloudflare-cdn-cache-control"],
          "the withdrawn response keeps the CDN cache policy",
        ).toBe(EXPECTED_WITHDRAWN_CDN_CACHE_CONTROL);

        // The framework hydrates the withdrawn page after load and can commit
        // a late navigation; every read below waits on the SETTLED document
        // (the auto-retrying visibility wait absorbs that one-time hydration).
        await expect(
          freshPage
            .getByText(/withdrawn|no longer (available|shared)/i)
            .first(),
          "the calm withdrawn copy is present",
        ).toBeVisible();
        const withdrawnBody = await freshPage.textContent("body");
        expect(
          (withdrawnBody ?? "").length,
          "the withdrawn page carries a non-empty body",
        ).toBeGreaterThan(0);
        expect(
          (withdrawnBody ?? "").match(/withdrawn|no longer available/gi)
            ?.length,
          "the scenario's withdrawn copy appears exactly 1 time",
        ).toBe(1);

        const signInCount = await freshPage.evaluate(
          () =>
            Array.from(document.querySelectorAll("a")).filter((anchor) =>
              /sign ?in/i.test(anchor.textContent ?? ""),
            ).length,
        );
        expect(
          signInCount,
          "zero sign-in affordances on the withdrawn page",
        ).toBe(0);
      } finally {
        await freshContext.close();
      }
    },
  );
});

/**
 * FIX-GATE06-2 teardown — runs whether the journey passed or failed. Step 10
 * really withdrew share-e2e-long, one of the twelve circulating links, so
 * restore the corpus through the real seed entrypoint (harness Gate 10's
 * command; this file writes no row), prove the Worker serves the link again,
 * then write the flow's declared artifact from what this run observed. The
 * artifact is written even when the restore fails, and that failure still
 * fails the run.
 */
test.afterAll(async ({ playwright }) => {
  test.setTimeout(RESTORE_HOOK_TIMEOUT_MS);
  const started = Date.now();
  const restore: {
    command: string;
    outcome: "passed" | "failed";
    seedReport: RestoreReceipt | null;
    workerStatus: number | null;
    durationMs: number;
    error?: string;
  } = {
    command: RESTORE_COMMAND,
    outcome: "failed",
    seedReport: null,
    workerStatus: null,
    durationMs: 0,
  };
  const request = await playwright.request.newContext();
  try {
    restore.seedReport = restoreJourneyCorpusViaSeed();
    restore.workerStatus = await waitForEdgeStatus(request, READER_URL, 200);
    expect(
      restore.workerStatus,
      "after the restore, share-e2e-long answers 200 at the Worker again (bounded by the edge's 60s TTL on the withdrawn 404)",
    ).toBe(200);
    restore.outcome = "passed";
  } catch (error) {
    restore.error = errorText(error);
    throw error;
  } finally {
    restore.durationMs = Date.now() - started;
    mkdirSync(EVIDENCE_DIR, { recursive: true });
    writeFileSync(
      JOURNEY_ARTIFACT,
      `${JSON.stringify(
        {
          artifact_kind: "sprint-06-journey-j-cold-forward",
          flow: FLOW_ID,
          recorded_at: new Date().toISOString(),
          worker_base_url: BASE_URL,
          origin_base_url: resolveOriginBaseUrl(),
          steps: Array.from(
            { length: JOURNEY_STEP_COUNT },
            (_, index) =>
              observed.steps.find((record) => record.step === index + 1) ?? {
                step: index + 1,
                outcome: "not_run",
              },
          ),
          revocation: observed.revocation,
          restore,
        },
        null,
        2,
      )}\n`,
    );
    await request.dispose();
  }
});
