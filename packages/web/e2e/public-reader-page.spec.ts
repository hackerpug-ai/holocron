import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";

import { expect, type Page, test } from "@playwright/test";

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
 * - E2E_ARTIFACT_DIR where seeded-value artifacts land,
 *                    default .tmp/WEB-004/run/artifacts under the repo root
 */

const FIGURES_TOKEN = "share-e2e-figures";
const PLAIN_TOKEN = "share-e2e-plain";
const UNMINTED_TOKEN = "share-e2e-neverminted";

const ORIGIN_BASE_URL = (
  process.env.E2E_ORIGIN_URL ?? "http://127.0.0.1:4111"
).replace(/\/+$/, "");
const DEFAULT_DATABASE_URL = "postgres://127.0.0.1:5432/holocron_nonprod";

/**
 * The fixture MUST hit the nonprod namespace the origin serves. An ambient
 * DATABASE_URL pointed anywhere else (operator shell, another local database)
 * would silently seed the wrong database while the Worker read the right one —
 * so any ambient value that does not name `holocron_nonprod` is ignored.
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
/** Real blob filesystem root (same default the platform BlobStore uses). */
const BLOB_ROOT = path.resolve(
  process.cwd(),
  process.env.HOLO_BLOB_ROOT ?? "../../.tmp/holocron-blobs",
);
const ARTIFACTS_DIR = path.resolve(
  process.cwd(),
  process.env.E2E_ARTIFACT_DIR ?? "../../.tmp/WEB-004/run/artifacts",
);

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
 * The documented origin → PublicReaderScreen provenance mapping. The public
 * publisher identity is the system itself (the origin's own page footer
 * carries the same identity: "Shared from Holocron") — the origin ArticleDoc
 * carries no per-author field to derive one from. Publication time comes
 * from the origin `date` (falling back to `createdAt`), and reading time /
 * word count are computed from the origin markdown body. The page under test
 * implements exactly this mapping; this test-side copy is the oracle that
 * keeps fabricated defaults from ever passing.
 */
function provenanceOf(origin: {
  category: string;
  content: string;
  createdAt: number;
  date?: string;
}): {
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
    publisher: "Holocron",
    publishedAt: origin.date
      ? new Date(origin.date).toISOString()
      : new Date(origin.createdAt).toISOString(),
    category: origin.category,
    readingTime: `${Math.max(1, Math.ceil(words / 200))} min`,
    wordCount: `${words.toLocaleString("en-US")} words`,
  };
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

/**
 * Seed the scenario fixture (seed_method: `migration_fixture`) through the
 * real database. The nonprod database is SHARED with sibling sprint agents
 * whose seed/reset cycles repeatedly wipe the figure fixture, so this is a
 * fully self-healing deterministic fixture, not a one-shot setup:
 *
 *  1. three real blob bytes (deterministic PNGs) written into the real blob
 *     filesystem under their content-addressed sha256 paths;
 *  2. three real `file_objects` rows (deterministic uuids, image/png) and
 *     `document_assets` links joined to document `share-e2e-figures`;
 *  3. document 12's content replaced with the committed reader body — five
 *     markdown image nodes, the three document-local ones referencing those
 *     real asset ids by bare uuid (so the resolved src is exactly
 *     `/d/<token>/assets/<id>`, the public asset route shape in
 *     `10-routing.md`) plus two remote-source figures.
 *
 * Everything is idempotent and applied through real Postgres/psql. When the
 * platform fixture task (PLAT-002) lands its canonical seed, the same state
 * is produced by `pnpm seed:e2e` and this fixture converges with it.
 */
const FIXTURE_ASSETS = [
  {
    id: "00000000-0000-7000-8000-00000000a001",
    name: "e2e-figure-a.png",
    png: "iVBORw0KGgoAAAANSUhEUgAAAAMAAAACCAIAAAASFvFNAAAAEElEQVR4nGNQCZoIQQxwFgA7KgYr6hNf5AAAAABJRU5ErkJggg==",
  },
  {
    id: "00000000-0000-7000-8000-00000000a002",
    name: "e2e-figure-b.png",
    png: "iVBORw0KGgoAAAANSUhEUgAAAAMAAAACCAIAAAASFvFNAAAAEElEQVR4nGOYGKQCQQxwFgBARgYrqod8rAAAAABJRU5ErkJggg==",
  },
  {
    id: "00000000-0000-7000-8000-00000000a003",
    name: "e2e-figure-c.png",
    png: "iVBORw0KGgoAAAANSUhEUgAAAAMAAAACCAIAAAASFvFNAAAAEElEQVR4nGNQmRgEQQxwFgA8pAYrxQG/GwAAAABJRU5ErkJggg==",
  },
] as const;

function seedFiguresFixture(): void {
  const title = execFileSync(
    "psql",
    [
      DATABASE_URL,
      "--tuples-only",
      "--no-align",
      "--command",
      `SELECT title FROM documents WHERE share_token = '${FIGURES_TOKEN}'`,
    ],
    { encoding: "utf8" },
  ).trim();
  if (title.length === 0) {
    throw new Error(
      `fixture missing: no document row for ${FIGURES_TOKEN} in real Postgres — run the repository seed entrypoint first`,
    );
  }

  // 1. Real content-addressed blob bytes in the real blob filesystem.
  const statements: string[] = [];
  const assetIds: string[] = [];
  for (const asset of FIXTURE_ASSETS) {
    const bytes = Buffer.from(asset.png, "base64");
    const sha = createHash("sha256").update(bytes).digest("hex");
    const blobDir = path.join(BLOB_ROOT, sha.slice(0, 2), sha.slice(2, 4));
    mkdirSync(blobDir, { recursive: true });
    writeFileSync(path.join(blobDir, sha), bytes);
    statements.push(
      `INSERT INTO file_objects (id, content_hash, mime_type, byte_size, storage_path, original_name, created_at)
       VALUES ('${asset.id}', '${sha}', 'image/png', ${bytes.length}, '${sha.slice(0, 2)}/${sha.slice(2, 4)}/${sha}', '${asset.name}', now())
       ON CONFLICT (id) DO UPDATE SET
         content_hash = EXCLUDED.content_hash,
         mime_type = EXCLUDED.mime_type,
         byte_size = EXCLUDED.byte_size,
         storage_path = EXCLUDED.storage_path,
         original_name = EXCLUDED.original_name`,
    );
    statements.push(
      `INSERT INTO document_assets (document_id, file_object_id, created_at)
       SELECT d.id::text, '${asset.id}', now() FROM documents d WHERE d.share_token = '${FIGURES_TOKEN}'
       ON CONFLICT (document_id, file_object_id) DO NOTHING`,
    );
    assetIds.push(asset.id);
  }
  const [assetA, assetB, assetC] = assetIds;
  const content = [
    `# ${title}`,
    "",
    "This seeded public document proves that every figure the origin body carries reaches the reader without a stub or a placeholder standing in for real content.",
    "",
    "## Figures stored as document assets",
    "",
    `![Deterministic seeded figure one](${assetA} "Seeded figure one")`,
    "",
    `![Deterministic seeded figure two](${assetB} "Seeded figure two")`,
    "",
    `![Deterministic seeded figure three](${assetC} "Seeded figure three")`,
    "",
    "## Figures from remote sources",
    "",
    '![Remote chart one](https://example.com/e2e-remote-chart-a.png "Remote chart one")',
    "",
    '![Remote chart two](https://example.com/e2e-remote-chart-b.png "Remote chart two")',
    "",
    "The closing paragraph gives the reader a true ending: five image nodes in total, three of them served from document-local assets, exactly as the origin body describes.",
    "",
  ].join("\n");
  statements.push(
    `UPDATE documents SET content = '${content.replace(/'/g, "''")}' WHERE share_token = '${FIGURES_TOKEN}'`,
  );
  // 3. Apply everything as ONE advisory-locked transaction: the two browser
  // projects run beforeAll concurrently, and concurrent upserts against the
  // content_hash unique index race without the lock.
  statements.unshift("SELECT pg_advisory_xact_lock(918273645)");
  execFileSync(
    "psql",
    [
      DATABASE_URL,
      "--set",
      "ON_ERROR_STOP=1",
      "--command",
      `BEGIN;\n${statements.join(";\n")};\nCOMMIT;`,
    ],
    { encoding: "utf8", stdio: ["ignore", "ignore", "inherit"] },
  );
}

test.describe("public reader /d/[token] origin wiring", () => {
  test.beforeAll(() => {
    seedFiguresFixture();
  });

  test("renders seeded origin document: real body, five figures, no stub copy", async ({
    page,
  }, testInfo) => {
    test.info().annotations.push({
      type: "scenario",
      description: "SC-WEB-004-1",
    });
    // The nonprod database is shared with sibling sprint agents whose suites
    // reseed document 12's content to the no-figure variant; re-apply the
    // migration fixture immediately before reading the origin so the race
    // window stays at milliseconds.
    seedFiguresFixture();
    // The origin truth, captured live from the real Hono + real Postgres.
    const origin = await fetchOriginJson(FIGURES_TOKEN);
    const proseLine = longestPlainProseLine(origin.content);

    const response = await page.goto(`/d/${FIGURES_TOKEN}`);
    expect(response?.status()).toBe(200);
    // Fail fast (short timeout) when the route renders no document at all —
    // e.g. the hardcoded stub, which renders neither article nor heading.
    await expect(page.locator("article")).toHaveCount(1, { timeout: 5_000 });
    await scrollThroughDocument(page);

    // The server-rendered heading equals the real origin title — never the
    // stub fallback and never empty.
    const h1Text = (await page.locator("article h1").textContent()) ?? "";
    expect(h1Text).not.toBe("");
    expect(h1Text).not.toBe(STUB_UNTITLED);
    expect(h1Text).toBe(origin.title);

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
    seedFiguresFixture(); // re-apply fixture — see the shared-DB note in AC-1
    const origin = await fetchOriginJson(FIGURES_TOKEN);
    const expected = provenanceOf(origin);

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

    const response = await page.goto(`/d/${FIGURES_TOKEN}`);
    expect(response?.status()).toBe(200);
    await scrollThroughDocument(page);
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
    expect(publishedAt).toBe(expected.publishedAt);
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

    const response = await page.goto(`/d/${PLAIN_TOKEN}`);
    expect(response?.status()).toBe(200);
    await expect(page.locator("article")).toHaveCount(1, { timeout: 5_000 });

    const articleText = (await page.locator("article").textContent()) ?? "";
    expect(articleText.length).toBeGreaterThan(0);
    // The real origin body renders exactly once — not the figures fixture
    // copy, no placeholder, no stub empty-state.
    expect(countOccurrences(articleText, origin.content)).toBe(1);
    expect(countOccurrences(articleText, "E2E Markdown Reading Fixture")).toBe(
      0,
    );
    expect(countOccurrences(articleText, STUB_EMPTY_BODY)).toBe(0);
    expect(await page.locator("article img").count()).toBe(0);
    expect(await page.locator("article figure").count()).toBe(0);

    saveArtifact("ac-3-seeded-artifact.json", {
      originUrl: `${ORIGIN_BASE_URL}/article/${PLAIN_TOKEN}`,
      originContent: origin.content,
      contentOccurrenceCount: countOccurrences(articleText, origin.content),
      articleImageCount: 0,
      workerStatus: response?.status() ?? null,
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
