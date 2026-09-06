import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";

import { expect, type Page, test } from "@playwright/test";

import {
  artifactDir,
  type CanonicalDocumentSnapshot,
  requireCanonicalFiguresFixture,
  restoreCanonicalDocumentBody,
} from "./fixtures/canonical-reader-fixture";

/**
 * WEB-004 — `/d/[token]` is wired to the real origin document and its
 * not-found branch.
 *
 * These specs exercise the REAL public-reader route through the built vinext
 * Worker (`pnpm --filter @holocron/web run build:worker`, served OUTSIDE
 * Playwright by `wrangler dev` on E2E_BASE_URL) backed by the real Hono
 * origin (E2E_ORIGIN_URL), real non-production Postgres, and the real
 * document_assets rows. Nothing here mocks fetch, Hono, Postgres, or the
 * Worker: every assertion compares the rendered page against the origin JSON
 * captured live from the same database the Worker reads.
 *
 * FIX-SUITE-DB-HYGIENE — fixture ownership (consolidates tt-032): this suite
 * used to REWRITE document 12's body with its own private five-figure reader
 * body in `beforeAll` (and re-apply it per test) and never restored it,
 * racing the golden-corpus suite's divergent body into both suites'
 * assertions. The canonical body is now owned by the repository seed (the
 * e2e-web harness's `holo seed:e2e --reset` gate), which already produces the
 * five-figure reader surface this suite grades. The suite therefore VERIFIES
 * the canonical fixture fail-closed (five image nodes, one `#wide` marker,
 * exactly three owned assets), derives every expectation live from the real
 * origin, and holds a byte-exact integrity contract in `afterEach`: any
 * mid-test drift of the shared row is restored from the canonical snapshot
 * and the restore is verified by digest.
 *
 * Scenario contracts: SC-WEB-004-1 .. SC-WEB-004-4 in the task file
 * `.spec/prds/web-client/tasks/sprint-01-a-shared-document-renders-every-
 * figure-it-carries/WEB-004-wire-d-token-to-the-real-origin-document-and-
 * its-not-found-branch.md`.
 *
 * Environment (all optional; defaults match the local cold-boot recipe):
 * - E2E_BASE_URL     built Worker base, default http://127.0.0.1:8788
 * - E2E_ORIGIN_URL   real Hono origin base, default http://127.0.0.1:4111
 * - DATABASE_URL     real non-production Postgres, credential-free default
 *                    `postgres://127.0.0.1:5432/holocron_nonprod` (the same
 *                    default `scripts/verify-origin-boundary.mjs` boots the
 *                    origin with)
 * - E2E_ARTIFACT_DIR where seeded-value artifacts land, default
 *                    .tmp/e2e-web/run-artifacts/WEB-004 under the repo root
 *                    (UNTRACKED — run captures never land in tracked
 *                    evidence trees; FIX-SUITE-DB-HYGIENE)
 */

const FIGURES_TOKEN = "share-e2e-figures";
const PLAIN_TOKEN = "share-e2e-plain";
const UNMINTED_TOKEN = "share-e2e-neverminted";

const ORIGIN_BASE_URL = (
  process.env.E2E_ORIGIN_URL ?? "http://127.0.0.1:4111"
).replace(/\/+$/, "");
const ARTIFACTS_DIR = artifactDir("WEB-004");

/**
 * The withdrawn-state literal rendered by the sibling `not-found.tsx`. The
 * route itself must call `notFound()`; the page never hand-renders this.
 */
const WITHDRAWN_LITERAL = "This document is no longer shared.";
/** The stub literals the old hardcoded `getPublicDocument` used to render. */
const STUB_UNTITLED = "Untitled";
const STUB_EMPTY_BODY = "This document has no content yet.";

function countOccurrences(haystack: string, needle: string): number {
  if (needle.length === 0) return 0;
  return haystack.split(needle).length - 1;
}

/**
 * Save a seeded-value artifact showing the `must_observe` values actually
 * appeared (the evidence gates require a capture, not just an exit code).
 */
function saveArtifact(name: string, payload: unknown): string {
  mkdirSync(ARTIFACTS_DIR, { recursive: true });
  const file = path.join(ARTIFACTS_DIR, name);
  writeFileSync(file, `${JSON.stringify(payload, null, 2)}\n`);
  return file;
}

/**
 * Fetch the real origin JSON representation for a token (PLAT-003's
 * content-negotiated branch of `GET /article/:shareToken`). This is the same
 * origin the Worker's Server Component fetches; the tests read it live so
 * every comparison is against real origin data, never a fixture copy.
 */
async function fetchOriginJson(token: string): Promise<{
  title: string;
  content: string;
  category: string;
  date?: string;
  createdAt: number;
}> {
  const response = await fetch(`${ORIGIN_BASE_URL}/article/${token}`, {
    headers: { Accept: "application/json" },
    signal: AbortSignal.timeout(15_000),
  });
  if (response.status !== 200) {
    throw new Error(
      `origin ${ORIGIN_BASE_URL} returned ${response.status} for /article/${token} — start it with DATABASE_URL pointed at holocron_nonprod`,
    );
  }
  return (await response.json()) as {
    title: string;
    content: string;
    category: string;
    date?: string;
    createdAt: number;
  };
}

/**
 * Fetch the origin HTML footer identity. The origin ArticleDoc has no
 * publisher field; the incumbent HTML (`articleHtml`) emits
 * `<footer>Shared from Holocron</footer>`. The public page must display
 * that origin-emitted identity — not a test-only constant.
 */
async function fetchOriginPublisherIdentity(): Promise<string> {
  const response = await fetch(`${ORIGIN_BASE_URL}/article/${FIGURES_TOKEN}`, {
    signal: AbortSignal.timeout(15_000),
  });
  if (response.status !== 200) {
    throw new Error(
      `origin HTML ${ORIGIN_BASE_URL}/article/${FIGURES_TOKEN} returned ${response.status}`,
    );
  }
  const html = await response.text();
  const match = /<footer>([^<]+)<\/footer>/i.exec(html);
  const identity = match?.[1]?.trim() ?? "";
  if (!identity) {
    throw new Error("origin HTML has no <footer> publisher identity");
  }
  return identity;
}

/**
 * The documented origin → PublicReaderScreen provenance mapping. Publisher
 * is the origin HTML footer identity (fetched live). Publication time comes
 * from the origin `date` (falling back to `createdAt`), and reading time /
 * word count are computed from the origin markdown body.
 */
function provenanceOf(
  origin: {
    category: string;
    content: string;
    createdAt: number;
    date?: string;
  },
  publisher: string,
): {
  publisher: string;
  publishedAt: string;
  category: string;
  readingTime: string;
  wordCount: string;
} {
  const words = origin.content.trim()
    ? origin.content.trim().split(/\s+/).length
    : 0;
  return {
    publisher,
    publishedAt: origin.date
      ? new Date(origin.date).toISOString()
      : new Date(origin.createdAt).toISOString(),
    category: origin.category,
    readingTime: `${Math.max(1, Math.ceil(words / 200))} min`,
    wordCount: `${words.toLocaleString("en-US")} words`,
  };
}

/**
 * The public publication-date label formatter, mirroring
 * `PUBLIC_READER_DATE_FORMATTER` in `app/(public)/d/[token]/page.tsx` (READ02-002):
 * `en-GB` day-month-year order pinned to UTC so a runtime west of UTC cannot
 * render a valid-looking wrong day. The page renders the machine-readable ISO
 * instant as the `<time dateTime>` attribute and this human label as its
 * text content — the provenance assertion below pins BOTH.
 */
const PUBLIC_READER_DATE_FORMATTER = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});

function formatPublishedAtLabel(isoInstant: string): string {
  return PUBLIC_READER_DATE_FORMATTER.format(new Date(isoInstant));
}

/**
 * The longest prose line of the origin markdown that carries no markdown
 * syntax, so it must appear verbatim in the rendered article text. Rendered
 * textContent cannot contain raw markdown markers (`**`, `![…]`), so the
 * "article contains the origin body" assertions are made on a plain-prose
 * line of the REAL origin content rather than re-implementing a renderer.
 */
function longestPlainProseLine(content: string): string {
  const proseLines = content
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.length > 40 && !/[[\]()>|`*!#]/.test(line));
  const longest = proseLines.reduce(
    (best, line) => (line.length > best.length ? line : best),
    "",
  );
  if (longest.length === 0) {
    throw new Error(
      "fixture content carries no plain-prose line to assert against",
    );
  }
  return longest;
}

/**
 * Scroll through the whole document so `loading="lazy"` figures request
 * their bytes, then let in-flight requests settle.
 */
async function scrollThroughDocument(page: Page): Promise<void> {
  await page.evaluate(async () => {
    await new Promise<void>((resolve) => {
      let lastY = -1;
      let steps = 0;
      const step = () => {
        window.scrollBy(0, 500);
        if (window.scrollY === lastY || steps > 200) {
          resolve();
          return;
        }
        lastY = window.scrollY;
        steps += 1;
        setTimeout(step, 60);
      };
      step();
    });
  });
  await page.waitForLoadState("load");
  await page.waitForTimeout(250);
}

let canonicalSnapshot: CanonicalDocumentSnapshot | null = null;

/**
 * Open a public document through the built Worker. FIX-E2E-MUTEX (REGATE R1):
 * this is a long page-level section (navigation + full scroll), so it must
 * NOT hold the blob mutex — holding it across page open + scroll measured
 * 20-31s per section under parallel load and convoyed every queued mutex
 * waiter past the 30s per-test budget. No assertion in this suite grades
 * image BYTES (DOM structure, request paths, and metadata only), so a
 * sanctioned blob-mutation window overlapping this navigation cannot flip a
 * result here — and any transient Worker-cache 404 the window's in-mutex
 * rewarm has not yet repaired is bounded to the window itself.
 */
async function openThroughWorker(page: Page, token: string): Promise<void> {
  const response = await page.goto(`/d/${token}`);
  expect(response?.status()).toBe(200);
  await scrollThroughDocument(page);
}

test.describe("public reader /d/[token] origin wiring", () => {
  test.beforeAll(() => {
    // FIX-SUITE-DB-HYGIENE: verify the canonical seed fixture (fail-closed,
    // named remedy) and snapshot it — the suite never rewrites document 12.
    canonicalSnapshot = requireCanonicalFiguresFixture({
      token: FIGURES_TOKEN,
      expectedImageNodes: 5,
      expectedWideMarkers: 1,
      expectedAssetCount: 3,
    });
  });

  test.afterEach(() => {
    if (!canonicalSnapshot) return;
    // Byte-exact integrity contract: restore the canonical body if anything
    // drifted it mid-test, and verify the restore by digest.
    const verdict = restoreCanonicalDocumentBody(canonicalSnapshot);
    if (verdict.drifted) {
      console.log(
        `WEB-004 fixture integrity: canonical body of ${FIGURES_TOKEN} drifted mid-test and was restored byte-exact`,
      );
    }
  });

  test("renders seeded origin document: real body, five figures, no stub copy", async ({
    page,
  }, testInfo) => {
    test.info().annotations.push({
      type: "scenario",
      description: "SC-WEB-004-1",
    });
    // The origin truth, captured live from the real Hono + real Postgres.
    const origin = await fetchOriginJson(FIGURES_TOKEN);
    const proseLine = longestPlainProseLine(origin.content);

    await openThroughWorker(page, FIGURES_TOKEN);
    // Fail fast (short timeout) when the route renders no document at all —
    // e.g. the hardcoded stub, which renders neither article nor heading.
    await expect(page.locator("article")).toHaveCount(1, { timeout: 5_000 });

    // The server-rendered article heading equals the origin body's own first
    // markdown heading — never the stub fallback and never empty. The public
    // reader renders the origin's markdown through DocumentBody, so the h1
    // is the content's own `# …` line (the canonical seed body's heading is
    // "E2E Markdown Reading Fixture", not the document's library title).
    const expectedH1 = origin.content
      .split("\n")
      .map((line) => line.trim())
      .find((line) => line.startsWith("# "))
      ?.slice(2)
      ?.trim();
    expect(
      expectedH1?.length ?? 0,
      "origin body carries an h1 heading",
    ).toBeGreaterThan(0);
    // READ02-002 renders `documents.title` as the page's own
    // `<h1 class="reading-title">` chrome (inside `.reading-measure-pad`),
    // ABOVE the document body. The origin body's own `# …` heading is a
    // separate CONTENT h1 rendered by DocumentBody inside `.typeset`. Scope
    // the content-heading assertion to the body grid so the page title (a
    // second h1) never collides with it — the title h1 is PAGE chrome, the
    // markdown h1 is CONTENT.
    const h1Text =
      (await page.locator("article .typeset h1").textContent()) ?? "";
    expect(h1Text).not.toBe("");
    expect(h1Text).not.toBe(STUB_UNTITLED);
    expect(h1Text).toBe(expectedH1);

    // The article carries the real origin body: the plain-prose sentence
    // from origin.content renders exactly once, and no stub copy remains.
    const articleText = (await page.locator("article").textContent()) ?? "";
    expect(articleText.length).toBeGreaterThan(0);
    expect(countOccurrences(articleText, proseLine)).toBe(1);
    expect(countOccurrences(articleText, STUB_UNTITLED)).toBe(0);
    expect(countOccurrences(articleText, STUB_EMPTY_BODY)).toBe(0);

    // Five origin image nodes → five rendered reading-column figures. The
    // measurement counts the inline reading-column images
    // (`figure > button > img`) — each Figure's enlarge popover clones its
    // own img outside that selector, per the established DESIGN-002 count.
    expect(await page.locator("article figure").count()).toBe(5);
    expect(await page.locator("article figure > button > img").count()).toBe(5);

    // Required capture: the seeded figures document as served.
    const screenshot = path.join(
      ARTIFACTS_DIR,
      `${testInfo.project.name}-ac-1-seeded-artifact.png`,
    );
    mkdirSync(ARTIFACTS_DIR, { recursive: true });
    await page.screenshot({ fullPage: true, path: screenshot });
    saveArtifact("ac-1-seeded-artifact.json", {
      project: testInfo.project.name,
      originUrl: `${ORIGIN_BASE_URL}/article/${FIGURES_TOKEN}`,
      originTitle: origin.title,
      assertedH1: expectedH1,
      originContentLength: origin.content.length,
      assertedProseLine: proseLine,
      h1Text,
      figureCount: 5,
      inlineImageCount: 5,
      screenshot,
    });
  });

  test("maps origin metadata and asset base from origin data", async ({
    page,
  }) => {
    test.info().annotations.push({
      type: "scenario",
      description: "SC-WEB-004-2",
    });
    const origin = await fetchOriginJson(FIGURES_TOKEN);
    const originPublisher = await fetchOriginPublisherIdentity();
    const expected = provenanceOf(origin, originPublisher);

    // Observe every request the page issues; document-local asset requests
    // must use the token-scoped `/d/<token>/assets/` base, and no request
    // may fall back to a raw `/blobs/` path.
    const assetRequestPaths: string[] = [];
    const blobRequestPaths: string[] = [];
    page.on("request", (request) => {
      const requestPath = new URL(request.url()).pathname;
      if (requestPath.startsWith(`/d/${FIGURES_TOKEN}/assets/`)) {
        assetRequestPaths.push(requestPath);
      }
      if (requestPath.startsWith("/blobs/")) {
        blobRequestPaths.push(requestPath);
      }
    });

    await openThroughWorker(page, FIGURES_TOKEN);
    await expect
      .poll(() => new Set(assetRequestPaths).size, { timeout: 10_000 })
      .toBe(3);

    // Provenance band — every value equals the origin-derived mapping.
    const header = page.locator("article header");
    const publisher =
      (await header.locator("> span").first().textContent()) ?? "";
    expect(publisher).not.toBe("");
    expect(publisher).toBe(expected.publisher);
    const publishedAt =
      (await header.locator("time").first().textContent()) ?? "";
    const publishedAtInstant =
      (await header.locator("time").first().getAttribute("dateTime")) ?? "";
    // READ02-002 pairs the machine-readable ISO instant (the `<time dateTime>`
    // attribute) with the human label (`publishedAtLabel`) as its text content.
    // Pin BOTH: the instant equals the origin-derived ISO, and the label is
    // that same instant rendered through the product's own UTC-pinned formatter.
    expect(publishedAtInstant).toBe(expected.publishedAt);
    expect(publishedAt).toBe(formatPublishedAtLabel(expected.publishedAt));
    const readingWord = (
      (await header.locator("> span").nth(3).textContent()) ?? ""
    ).split(" · ");
    expect(readingWord).toHaveLength(2);
    expect(readingWord[0]).toBe(expected.readingTime);
    expect(readingWord[1]).toBe(expected.wordCount);
    const category =
      (await header.locator("> span").last().textContent()) ?? "";
    expect(category).toBe(expected.category);

    // Asset requests: exactly three document-local figures, token-scoped.
    expect(new Set(assetRequestPaths).size).toBe(3);
    for (const requestPath of assetRequestPaths) {
      expect(requestPath.startsWith(`/d/${FIGURES_TOKEN}/assets/`)).toBe(true);
    }
    expect(blobRequestPaths).toHaveLength(0);

    saveArtifact("ac-2-seeded-artifact.json", {
      originUrl: `${ORIGIN_BASE_URL}/article/${FIGURES_TOKEN}`,
      origin: {
        title: origin.title,
        category: origin.category,
        date: origin.date ?? null,
        createdAt: origin.createdAt,
        contentLength: origin.content.length,
      },
      rendered: {
        publisher,
        publishedAt,
        category,
        readingTime: readingWord[0],
        wordCount: readingWord[1],
      },
      expected,
      assetRequestPaths: [...new Set(assetRequestPaths)],
      blobRequestPaths,
    });
  });

  test("renders plain origin document without invented figures", async ({
    page,
  }) => {
    test.info().annotations.push({
      type: "scenario",
      description: "SC-WEB-004-3",
    });
    const origin = await fetchOriginJson(PLAIN_TOKEN);
    // FIX-HOSTILE-FIXTURE-RESCOPE awareness: the plain document's canonical
    // body is the seed's own one-sentence body plus the hostile-markdown
    // section, whose script/img/javascript payloads are DESIGNED to be
    // stripped before render — so the raw origin body can never appear
    // verbatim in rendered text. The honest origin-body pin is the canonical
    // sentence itself (the body's first line), asserted exactly once.
    const canonicalPlainLine = origin.content.split("\n")[0]?.trim() ?? "";
    expect(
      canonicalPlainLine.length,
      "canonical plain body first line",
    ).toBeGreaterThan(0);

    await openThroughWorker(page, PLAIN_TOKEN);
    await expect(page.locator("article")).toHaveCount(1, { timeout: 5_000 });

    const articleText = (await page.locator("article").textContent()) ?? "";
    expect(articleText.length).toBeGreaterThan(0);
    // The real origin body renders exactly once — not the figures fixture
    // copy, no placeholder, no stub empty-state.
    expect(
      countOccurrences(articleText, canonicalPlainLine),
      "canonical plain body sentence renders exactly once",
    ).toBe(1);
    expect(countOccurrences(articleText, "E2E Markdown Reading Fixture")).toBe(
      0,
    );
    expect(countOccurrences(articleText, STUB_EMPTY_BODY)).toBe(0);
    // The hostile section's renderable heading text survives sanitisation
    // (headings are safe nodes); its hostile vectors do not. Prove both:
    // the section marker heading renders exactly once, and no unsafe
    // payload text leaks into the rendered article.
    expect(
      countOccurrences(articleText, "E2E Hostile Markdown Fixture"),
      "hostile section heading renders exactly once",
    ).toBe(1);
    expect(
      countOccurrences(articleText, "<script"),
      "no script payload text in rendered article",
    ).toBe(0);
    expect(
      countOccurrences(articleText, "onerror="),
      "no onerror payload text in rendered article",
    ).toBe(0);
    expect(await page.locator("article img").count()).toBe(0);
    expect(await page.locator("article figure").count()).toBe(0);

    saveArtifact("ac-3-seeded-artifact.json", {
      originUrl: `${ORIGIN_BASE_URL}/article/${PLAIN_TOKEN}`,
      originContent: origin.content,
      canonicalPlainLine,
      canonicalLineOccurrenceCount: countOccurrences(
        articleText,
        canonicalPlainLine,
      ),
      hostileHeadingOccurrenceCount: countOccurrences(
        articleText,
        "E2E Hostile Markdown Fixture",
      ),
      articleImageCount: 0,
      workerStatus: 200,
      articleExcerpt: articleText.slice(0, 240),
    });
  });

  test("maps absent origin document to withdrawn 404", async ({
    page,
    request,
  }) => {
    test.info().annotations.push({
      type: "scenario",
      description: "SC-WEB-004-4",
    });
    // Raw response through the built Worker: the never-minted (but
    // grammatically valid) token must map the origin 404 to HTTP 404 with
    // the calm withdrawn state — not a stub, blank body, or 200.
    const response = await request.get(`/d/${UNMINTED_TOKEN}`);
    expect(response.status()).toBe(404);
    const body = await response.text();
    expect(body.length).toBeGreaterThan(0);
    expect(body).toContain(WITHDRAWN_LITERAL);
    expect(body).not.toContain(STUB_UNTITLED);
    expect(body.toLowerCase()).not.toContain("sign in");
    expect(body).not.toMatch(/\bat .+:\d+:\d+/); // no stack trace frames

    // The same route in a real browser renders the withdrawn page — and the
    // rendered body carries the withdrawn literal exactly once. (The raw
    // HTML additionally embeds framework flight-data copies of the string;
    // only the rendered text is what a reader observes.)
    const pageResponse = await page.goto(`/d/${UNMINTED_TOKEN}`);
    expect(pageResponse?.status()).toBe(404);
    await expect(page.getByText(WITHDRAWN_LITERAL)).toBeVisible();
    const renderedBody = (await page.locator("body").innerText()) ?? "";
    expect(countOccurrences(renderedBody, WITHDRAWN_LITERAL)).toBe(1);

    saveArtifact("ac-4-seeded-artifact.json", {
      requestUrl: `/d/${UNMINTED_TOKEN}`,
      status: response.status(),
      bodyLength: body.length,
      renderedWithdrawnLiteralCount: countOccurrences(
        renderedBody,
        WITHDRAWN_LITERAL,
      ),
      bodyExcerpt: body.slice(0, 400),
    });
  });
});
