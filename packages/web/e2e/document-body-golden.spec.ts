import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  type APIRequestContext,
  expect,
  type Page,
  test,
} from "@playwright/test";

import {
  artifactDir,
  type CanonicalDocumentSnapshot,
  readerDatabaseUrl,
  requireCanonicalFiguresFixture,
  restoreCanonicalDocumentBody,
  settleReaderImagesLoaded,
  sha256File,
} from "./fixtures/canonical-reader-fixture";

/**
 * WEB-005 — the golden-file corpus that pins DocumentBody's sanitised markdown
 * shape, asset rewriting, and figure metadata.
 *
 * These specs exercise the REAL reading pipeline end to end: the built vinext
 * Worker serving `/d/<token>`, which fetches the real Hono origin
 * (`/article/:shareToken`), which reads real non-production Postgres. The
 * approved goldens under `e2e/golden/document-body/` are compared against the
 * Worker's actual server-rendered figure markup — never a component-only
 * snapshot, never a mocked fetch, never a fabricated attribute.
 *
 * FIX-SUITE-DB-HYGIENE — fixture ownership: the canonical content of the
 * figures document is owned by the repository seed (`holo seed:e2e --reset`,
 * harness gate 3), and this suite is a READER of it. The previous fixture
 * rewrote the shared document's body per browser project to a private
 * five-figure corpus (and never restored it), racing the sibling reader
 * suites into divergent-body failures. Now the suite verifies the canonical
 * fixture fail-closed (five image nodes, one `#wide` marker, exactly three
 * owned assets — `requireCanonicalFiguresFixture`), derives every expectation
 * from that canonical content, and holds a byte-exact integrity contract in
 * `afterEach`: if anything drifts the shared row mid-test, the canonical
 * bytes are restored and the restore is verified by digest.
 *
 * What the corpus pins:
 *  - AC-1  safe image `src`/`alt`/`title` survive the defaultSchema sanitiser
 *          and the renderer, and the images decode to their intrinsic
 *          width/height (`width:match`/`height:match` is reported per
 *          applicable image — every canonical figure is locally loadable:
 *          three through the token-scoped asset route, two through the
 *          origin's own absolute asset route);
 *  - AC-2  script, event-handler, and `javascript:` URL payloads from the
 *          real origin-served hostile corpus never reach the rendered public
 *          HTML while the safe paragraph survives — the corpus rides the
 *          PLAIN document (see the FIX-HOSTILE-FIXTURE-RESCOPE re-scope
 *          below), so the wire must also render zero `<img>` elements,
 *          matching sprint-gate step 19's pinned invariant;
 *  - AC-3  absolute remote image URLs are requested unchanged, document-local
 *          sources are requested through the token-scoped
 *          `/d/<token>/assets/<id>` route, and no `/blobs/` request escapes;
 *  - AC-4  only the explicit `#wide` marker produces `data-full-bleed`, the
 *          marker never leaks into visible caption text, and the plain
 *          document renders zero figures and stays fully inside the normal
 *          measure (its one raw `![` marker is the hostile `javascript:`
 *          payload the sanitiser strips).
 *
 * FIX-HOSTILE-FIXTURE-RESCOPE: the supervisor-granted hostile-markdown
 * addendum originally seeded an 18th document (`share-e2e-hostile`) + a third
 * `share-e2e%` token, which the sprint gate rejects (step 2 pins 17
 * documents, step 3 pins exactly two share-e2e% rows). The approved corpus
 * payloads are unchanged; they now ride document 11's body
 * (`share-e2e-plain`), seeded by seed-e2e.ts's E2E_HOSTILE_SECTION. The safe
 * titled local-asset figure from the original addendum is deliberately not
 * carried: a safe figure would render a real `<img>` on the worker-served
 * plain page and break gate step 19 (`<img` count 0); safe-figure + metadata
 * preservation stays pinned here by the figures corpus (AC-1/AC-3/AC-4).
 * The hostile golden file (share-e2e-hostile.html) is therefore gone: with
 * zero renderable figures there is no figure markup left to golden.
 *
 * Scenario contracts: SC-WEB-005-1 .. SC-WEB-005-4 in the task file
 * `.spec/prds/web-client/tasks/sprint-01-a-shared-document-renders-every-
 * figure-it-carries/WEB-005-pin-the-sanitiser-schema-with-a-golden-file-
 * corpus.md`.
 *
 * Environment (defaults match the sprint's cold-boot harness):
 * - E2E_BASE_URL     built Worker base, default http://127.0.0.1:8788
 * - E2E_ORIGIN_URL   real Hono origin base, default http://127.0.0.1:4111
 * - DATABASE_URL     real non-production Postgres, for the fixture reads (an
 *                    ambient value that does not name holocron_nonprod is
 *                    ignored — same guard as every sibling suite)
 * - E2E_ARTIFACT_DIR where seeded-value artifacts land, default
 *                    .tmp/e2e-web/run-artifacts/WEB-005 under the repo root
 *                    (UNTRACKED — run captures never land in tracked
 *                    evidence trees; FIX-SUITE-DB-HYGIENE)
 * - WEB_005_UPDATE_GOLDENS=1
 *                    regenerate the checked-in goldens from the live Worker
 *                    render (generator mode; the default compare mode always
 *                    fails closed when a golden file is absent).
 */

const FIGURES_TOKEN = "share-e2e-figures";
const PLAIN_TOKEN = "share-e2e-plain";
// FIX-HOSTILE-FIXTURE-RESCOPE: no third token — the hostile corpus rides
// PLAIN_TOKEN (document 11), so the sprint gate's `share-e2e%` pin stays at
// exactly two rows.

const WORKER_BASE_URL = (
  process.env.E2E_BASE_URL ?? "http://127.0.0.1:8788"
).replace(/\/+$/, "");
const ORIGIN_BASE_URL = (
  process.env.E2E_ORIGIN_URL ?? "http://127.0.0.1:4111"
).replace(/\/+$/, "");

const SPEC_DIR = path.dirname(fileURLToPath(import.meta.url));
/** The committed corpus bytes live in the platform package's fixture store. */
const PLATFORM_FIXTURES_DIR = path.join(
  SPEC_DIR,
  "..",
  "..",
  "..",
  "packages",
  "platform",
  "src",
  "db",
  "fixtures",
);
const GOLDEN_DIR = path.join(SPEC_DIR, "golden", "document-body");
const ARTIFACTS_DIR = artifactDir("WEB-005");

// ── The canonical figures corpus (read from the seed, never rewritten) ──────

/**
 * The three committed PLAT-002 PNGs: one 2400x1600 chart and two 1200x800
 * figures. Bytes live in the platform fixture store; the seed attaches them
 * to the figures document as content-hash-keyed file_objects rows. The suite
 * reads each file's sha256 to resolve the live file-object ids from real
 * Postgres — it never inserts or rewrites those rows (the seed owns them).
 */
const CORPUS_ASSETS = [
  { file: "e2e-chart-2400x1600.png", intrinsic: "2400x1600" },
  { file: "e2e-figure-a-1200x800.png", intrinsic: "1200x800" },
  { file: "e2e-figure-b-1200x800.png", intrinsic: "1200x800" },
] as const;

/**
 * The two untitled figures whose markdown sources are ABSOLUTE URLs into the
 * real origin's own asset route — the canonical seed body's shape (seed-e2e.ts
 * E2E_DOCUMENT12_REMOTE_IMAGES, which retired the dead example.com host).
 * Absolute sources stay on the off-Worker origin for every request, which is
 * exactly what AC-3 pins; the ids are resolved from live Postgres at run time
 * and substituted out of the golden files.
 */
const REMOTE_FIGURE_SOURCES = [
  {
    assetIndex: 1,
    caption: "Publication timeline of the underlying research corpus",
  },
  {
    assetIndex: 2,
    caption: "Deployment topology referenced by the long-form evidence section",
  },
] as const;

/** The canonical body is the seed's: three titled local figures (the first
 * carrying the committed `#wide` marker) followed by the two untitled
 * origin-route figures. */
const EXPECTED_IMAGE_NODES = 5;
const EXPECTED_WIDE_MARKERS = 1;
const EXPECTED_ASSET_COUNT = 3;
/** Titled figures keep their alt on the img; untitled figures move alt to
 * the caption (DocumentBody's caption tiers). */
const TITLED_FIGURE_COUNT = CORPUS_ASSETS.length;

/** The safe literal that must survive sanitisation exactly once (AC-2). */
const HOSTILE_SAFE_PARAGRAPH =
  "A safe hostile-corpus paragraph survives sanitisation exactly once in the public reader.";

/** Document 11's canonical pre-corpus body — the seed's
 * `seededDocumentContent(11, …)` output before the hostile section is
 * appended. MUST stay in sync with seed-e2e.ts. The EMPTY-START revert
 * restores exactly this body so the negative control is deterministic. */
const PLAIN_CANONICAL_BODY =
  "Seeded e2e document #11 in category competitive-analysis for Maestro Zero reads.";

// ── Fixture reads (seed_method: the harness seed owns every row) ────────────

type ResolvedAsset = { file: string; sha256: string; fileObjectId: string };

function psql(databaseUrl: string, args: string[]): string {
  return execFileSync("psql", [databaseUrl, ...args], { encoding: "utf8" });
}

/**
 * Resolve the corpus' file-object ids from live Postgres — READ-ONLY. The
 * rows must already be owned by the figures document via document_assets
 * (the seed's join); a missing mapping fails closed with the seed remedy
 * instead of writing one.
 */
function resolveCorpusAssets(): ResolvedAsset[] {
  const resolved: ResolvedAsset[] = CORPUS_ASSETS.map((asset) => ({
    file: asset.file,
    sha256: sha256File(path.join(PLATFORM_FIXTURES_DIR, asset.file)),
    fileObjectId: "",
  }));

  const idRows = psql(readerDatabaseUrl(), [
    "--tuples-only",
    "--no-align",
    "--field-separator",
    "\t",
    "--command",
    `SELECT f.original_name, f.id::text FROM document_assets a
     JOIN documents d ON d.id::text = a.document_id
     JOIN file_objects f ON f.id::text = a.file_object_id
     WHERE d.share_token = '${FIGURES_TOKEN}'`,
  ])
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.length > 0)
    .map((line) => line.split("\t"));
  for (const row of idRows) {
    const target = resolved.find((r) => r.file === row[0]);
    if (target && row[1]) {
      target.fileObjectId = row[1];
    }
  }
  if (resolved.some((r) => !r.fileObjectId)) {
    throw new Error(
      "canonical fixture: the figures document does not own every committed corpus asset — " +
        "run the repository seed entrypoint first (the e2e-web harness seeds it: `pnpm e2e:web`)",
    );
  }
  return resolved;
}

// ── Origin truth ────────────────────────────────────────────────────────────

async function fetchOriginJson(
  request: APIRequestContext,
  token: string,
): Promise<{ title: string; content: string }> {
  const response = await request.get(`${ORIGIN_BASE_URL}/article/${token}`, {
    headers: { Accept: "application/json" },
    timeout: 15_000,
  });
  if (response.status() !== 200) {
    throw new Error(
      `origin ${ORIGIN_BASE_URL} returned ${response.status()} for /article/${token}`,
    );
  }
  return (await response.json()) as { title: string; content: string };
}

function countOccurrences(haystack: string, needle: string): number {
  if (needle.length === 0) return 0;
  return haystack.split(needle).length - 1;
}

/** The server-rendered article fragment of the Worker's raw wire HTML — the
 * framework shell and its flight-payload script tags are excluded, so unsafe
 * payload scans measure the rendered document, not the transport. */
function articleFragmentFromWire(wireHtml: string): string {
  const start = wireHtml.indexOf("<article");
  const end = wireHtml.indexOf("</article>", start);
  if (start < 0 || end < 0) {
    throw new Error(
      "worker wire HTML carries no server-rendered <article> fragment",
    );
  }
  return wireHtml.slice(start, end + "</article>".length);
}

/** Scroll through the whole document so `loading="lazy"` figures request
 * their bytes, then let in-flight requests settle. */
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

// ── Golden comparison ───────────────────────────────────────────────────────

/** Collapse inter-tag whitespace and strip comments so SSR output from either
 * browser project compares byte-stable against the checked-in golden.
 * FIX-E2E-MUTEX: also strips the window-tolerance heal's OWN harness-injected
 * artifacts (the `?blob-window-retry=` cache-bust query and the data-blob-*
 * bookkeeping attributes set by probeAndHealReaderImages) — a sanctioned
 * window overlap may heal a transiently broken image before the comparison
 * runs, and those repair markers are harness state, not product markup; the
 * golden pin must keep grading exactly the product's rendered shape. */
function normalizeFigureHtml(html: string): string {
  return html
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/ data-blob-(?:original-src|retry-attempt|retry-at)="[^"]*"/g, "")
    .replace(/[?&]blob-window-retry=\d+/g, "")
    .replace(/>\s+</g, "><")
    .replace(/\s+/g, " ")
    .trim();
}

type GoldenEntry = {
  /** `2400x1600` for locally applicable figures, null for remote-unloadable. */
  intrinsic: string | null;
  html: string;
};

/** Parse a checked-in golden file into per-figure expectations. Fails closed
 * when the approved corpus has not been checked in. */
function parseGoldenFile(token: string): GoldenEntry[] {
  const file = path.join(GOLDEN_DIR, `${token}.html`);
  if (!existsSync(file)) {
    throw new Error(
      `golden corpus file missing: ${file} — the approved corpus must be checked in before this suite can pass`,
    );
  }
  const raw = readFileSync(file, "utf8");
  const entries: GoldenEntry[] = [];
  let pendingIntrinsic: string | null = null;
  for (const line of raw.split("\n")) {
    const trimmed = line.trim();
    const intrinsic = /^<!--\s*golden-intrinsic:\s*(.+?)\s*-->$/.exec(trimmed);
    if (intrinsic?.[1]) {
      pendingIntrinsic =
        intrinsic[1] === "remote-unloadable" ? null : intrinsic[1];
      continue;
    }
    if (trimmed.startsWith("<figure")) {
      entries.push({
        intrinsic: pendingIntrinsic,
        html: normalizeFigureHtml(trimmed),
      });
      pendingIntrinsic = null;
    }
  }
  if (entries.length === 0) {
    throw new Error(`golden corpus file carries no figures: ${file}`);
  }
  return entries;
}

type LiveFigure = {
  html: string;
  src: string;
  alt: string;
  caption: string;
  naturalWidth: number;
  naturalHeight: number;
};

/** Read the Worker-rendered article's figures exactly as the browser parsed
 * the server HTML. */
async function extractLiveFigures(page: Page): Promise<LiveFigure[]> {
  return page.evaluate(() =>
    [...document.querySelectorAll("article figure")].map((figure) => {
      const img = figure.querySelector("button > img");
      return {
        html: figure.outerHTML,
        src: img?.getAttribute("src") ?? "",
        alt: img?.getAttribute("alt") ?? "",
        caption: figure.querySelector("figcaption")?.textContent?.trim() ?? "",
        naturalWidth: (img as HTMLImageElement | null)?.naturalWidth ?? 0,
        naturalHeight: (img as HTMLImageElement | null)?.naturalHeight ?? 0,
      };
    }),
  );
}

/** Wait until every image whose src points at the document's token-scoped
 * asset route has really decoded (naturalWidth > 0) — the intrinsic-size
 * comparison needs the actual bytes, not a loading placeholder. Returns the
 * number of token-scoped images the document rendered. Window-tolerant
 * (FIX-E2E-MUTEX): a sanctioned blob-mutation window overlapping this page
 * heals via cache-busted re-request instead of serializing the page behind
 * the blob mutex. */
async function waitForLocalImagesLoaded(
  page: Page,
  token: string,
): Promise<number> {
  const probe = await settleReaderImagesLoaded(page, {
    selector: "article figure > button > img",
    scope: "local",
    token,
  });
  expect(probe.loaded, "decoded token-scoped images").toBe(probe.total);
  return probe.total;
}

/** Wait until every image whose src is an absolute http(s) URL (the two
 * origin-route figures) has decoded, so intrinsic-size comparisons measure
 * real bytes on every canonical figure. Window-tolerant (FIX-E2E-MUTEX): the
 * origin serves asset bytes from the same physical blob store, so a rename
 * window can transiently break these too — heal + re-request instead of
 * holding the blob mutex across the page lifecycle. */
async function waitForAbsoluteImagesLoaded(page: Page): Promise<void> {
  const probe = await settleReaderImagesLoaded(page, {
    selector: "article figure > button > img",
    scope: "absolute",
  });
  if (probe.total > 0) {
    expect(probe.loaded, "decoded absolute-source images").toBe(probe.total);
  }
}

/**
 * Open one corpus document through the built Worker. FIX-SUITE-DB-HYGIENE:
 * the shared nonprod database has NO in-run writers anymore (every suite
 * reads the canonical seed body), so navigation simply re-verifies the
 * canonical fixture and re-fetches when the rendered figure count disagrees.
 * FIX-E2E-MUTEX (REGATE R1): this long page-level section (navigation +
 * scroll + image settle) must NOT hold the blob mutex — holding it measured
 * 20-31s per section under parallel load and convoyed every queued mutex
 * waiter past the 30s per-test budget. The image-settle waits tolerate a
 * concurrent sanctioned blob-mutation window through the shared
 * window-tolerant settle helpers instead.
 */
async function openCorpusDocument(
  page: Page,
  token: string,
  expectedFigures: number,
): Promise<void> {
  let status = 0;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const response = await page.goto(`/d/${token}`, { waitUntil: "load" });
    status = response?.status() ?? 0;
    if (status !== 200) break;
    const figureCount = await page.locator("article figure").count();
    if (figureCount === expectedFigures) break;
    if (EMPTY_START) revertCorpusFixture();
    else
      requireCanonicalFiguresFixture({
        token: FIGURES_TOKEN,
        expectedImageNodes: EXPECTED_IMAGE_NODES,
        expectedWideMarkers: EXPECTED_WIDE_MARKERS,
        expectedAssetCount: EXPECTED_ASSET_COUNT,
      });
  }
  expect(status, `worker response status for /d/${token}`).toBe(200);
  await expect(page.locator("article")).toHaveCount(1, { timeout: 5_000 });
  await scrollThroughDocument(page);
  await waitForLocalImagesLoaded(page, token);
  await waitForAbsoluteImagesLoaded(page);
}

function saveArtifact(name: string, payload: unknown): string {
  const file = path.join(ARTIFACTS_DIR, name);
  writeFileSync(
    file,
    typeof payload === "string"
      ? payload
      : `${JSON.stringify(payload, null, 2)}\n`,
  );
  return file;
}

/** Update-mode generator: rewrite the checked-in golden from the live render. */
function writeGoldenFile(
  token: string,
  live: LiveFigure[],
  subs: Array<[string, string]>,
): void {
  const lines: string[] = [
    `<!-- golden:document-body token=${token} figures=${live.length} -->`,
  ];
  for (const figure of live) {
    const loadable = figure.naturalWidth > 0 && figure.naturalHeight > 0;
    lines.push(
      loadable
        ? `<!-- golden-intrinsic: ${figure.naturalWidth}x${figure.naturalHeight} -->`
        : "<!-- golden-intrinsic: remote-unloadable -->",
    );
    lines.push(applySubstitutions(normalizeFigureHtml(figure.html), subs));
    lines.push("");
  }
  mkdirSync(GOLDEN_DIR, { recursive: true });
  writeFileSync(
    path.join(GOLDEN_DIR, `${token}.html`),
    `${lines.join("\n")}\n`,
  );
}

let corpusAssets: ResolvedAsset[] = [];
let canonicalSnapshot: CanonicalDocumentSnapshot | null = null;

/**
 * Generator mode: rewrite the checked-in goldens from the live Worker render
 * instead of comparing against them. The default compare mode always fails
 * closed when a golden file is absent.
 */
const UPDATE_GOLDENS = process.env.WEB_005_UPDATE_GOLDENS === "1";

/**
 * Negative-control hook (RED evidence only): run the suite against the
 * EMPTY start by deterministically reverting the corpus (figures document
 * back to a no-figure body; the plain document back to its canonical body
 * without the hostile section) and skipping the canonical verification.
 * Default off; the seeded suite must never set it.
 */
const EMPTY_START = process.env.WEB_005_EMPTY_START === "1";

/** Revert the corpus deterministically for the EMPTY-START negative control. */
function revertCorpusFixture(): void {
  psql(readerDatabaseUrl(), [
    "--set",
    "ON_ERROR_STOP=1",
    "--command",
    `BEGIN;
     UPDATE documents SET content = 'Seeded e2e document placeholder without the golden corpus: no figures, no wide marker.'
       WHERE share_token = '${FIGURES_TOKEN}';
     UPDATE documents SET content = '${PLAIN_CANONICAL_BODY.replace(/'/g, "''")}'
       WHERE share_token = '${PLAIN_TOKEN}';
     COMMIT;`,
  ]);
}

/** Render one token's substitution map: real asset ids and the runtime origin
 * base → stable placeholders (FIX-SUITE-DB-HYGIENE: the canonical body's two
 * untitled figures carry absolute origin-route URLs, so the golden templates
 * substitute the origin base as well as the file-object ids). */
function substitutionMap(resolved: ResolvedAsset[]): Array<[string, string]> {
  return [
    [ORIGIN_BASE_URL, "{{originBase}}"],
    ...resolved.map(
      (asset, index) =>
        [asset.fileObjectId, `{{asset${index}}}`] as [string, string],
    ),
  ];
}

function applySubstitutions(
  html: string,
  subs: Array<[string, string]>,
): string {
  let out = html;
  for (const [value, placeholder] of subs) {
    out = out.split(value).join(placeholder);
  }
  return out;
}

/**
 * Compare the live Worker render against the checked-in golden and emit the
 * per-image match report (src/alt/title/width/height — width and height are
 * reported for applicable images, i.e. those with intrinsic expectations).
 */
function compareWithGolden(options: {
  token: string;
  live: LiveFigure[];
  golden: GoldenEntry[];
  subs: Array<[string, string]>;
}): Array<Record<string, string | number | boolean>> {
  const { token, live, golden, subs } = options;
  expect(live.length, `${token}: rendered figure count`).toBe(golden.length);
  const report: Array<Record<string, string | number | boolean>> = [];
  live.forEach((figure, index) => {
    const entry = golden[index];
    if (!entry) {
      throw new Error(`${token}: no golden entry for figure ${index}`);
    }
    const normalized = applySubstitutions(
      normalizeFigureHtml(figure.html),
      subs,
    );
    const htmlMatch = normalized === entry.html;
    const intrinsicApplicable = entry.intrinsic !== null;
    const [expectedWidth, expectedHeight] = (entry.intrinsic ?? "0x0")
      .split("x")
      .map((n) => Number(n));
    const widthMatch =
      !intrinsicApplicable || figure.naturalWidth === expectedWidth;
    const heightMatch =
      !intrinsicApplicable || figure.naturalHeight === expectedHeight;
    // The live figure's caption must equal the golden's figcaption (the
    // resolved title) — pins `title` end to end.
    const goldenCaption =
      /<figcaption[^>]*>([\s\S]*?)<\/figcaption>/.exec(entry.html)?.[1] ?? "";
    const titleMatch = figure.caption === goldenCaption;
    const srcMatch =
      figure.src.includes("/assets/") || /^https?:\/\//.test(figure.src);
    const altMatch = figure.alt.length > 0;
    if (!htmlMatch || !widthMatch || !heightMatch || !titleMatch) {
      expect(
        normalized,
        `${token} figure ${index}: golden mismatch (html=${htmlMatch} width=${widthMatch} height=${heightMatch} title=${titleMatch})`,
      ).toBe(entry.html);
    }
    report.push({
      index,
      applicable: intrinsicApplicable,
      src: figure.src,
      srcNonEmpty: figure.src.length > 0,
      srcMatch,
      alt: figure.alt,
      altMatch,
      caption: figure.caption,
      titleMatch,
      intrinsic: entry.intrinsic ?? "not-applicable",
      naturalWidth: figure.naturalWidth,
      naturalHeight: figure.naturalHeight,
      widthMatch,
      heightMatch,
      goldenHtmlMatch: htmlMatch,
    });
  });
  return report;
}

test.describe("WEB-005 golden corpus — DocumentBody sanitisation, rewriting, and metadata", () => {
  test.beforeAll(() => {
    if (EMPTY_START) {
      revertCorpusFixture();
      return;
    }
    // FIX-SUITE-DB-HYGIENE: verify the canonical seed fixture (fail-closed,
    // named remedy) and snapshot it — no shared row is ever rewritten here.
    canonicalSnapshot = requireCanonicalFiguresFixture({
      token: FIGURES_TOKEN,
      expectedImageNodes: EXPECTED_IMAGE_NODES,
      expectedWideMarkers: EXPECTED_WIDE_MARKERS,
      expectedAssetCount: EXPECTED_ASSET_COUNT,
    });
    corpusAssets = resolveCorpusAssets();
  });

  test.afterEach(() => {
    if (EMPTY_START || !canonicalSnapshot) return;
    // Byte-exact integrity contract: restore the canonical body if anything
    // drifted it mid-test, and verify the restore by digest.
    const verdict = restoreCanonicalDocumentBody(canonicalSnapshot);
    if (verdict.drifted) {
      console.log(
        `WEB-005 fixture integrity: canonical body of ${FIGURES_TOKEN} drifted mid-test and was restored byte-exact`,
      );
    }
  });

  test("preserves safe image metadata for every figure the golden corpus carries", async ({
    page,
  }, testInfo) => {
    test
      .info()
      .annotations.push({ type: "scenario", description: "SC-WEB-005-1" });
    // The real origin must still carry the canonical five-image corpus for
    // this token — a disconnected or stubbed origin fails here before any
    // rendering runs.
    const origin = await fetchOriginJson(page.request, FIGURES_TOKEN);
    expect(
      countOccurrences(origin.content, "!["),
      "origin markdown image nodes",
    ).toBe(5);

    await openCorpusDocument(page, FIGURES_TOKEN, 5);
    const subs = substitutionMap(corpusAssets);
    const live = await extractLiveFigures(page);
    expect(live.length, "rendered figure count").toBe(5);
    expect(
      live.filter((figure) => figure.src.length > 0).length,
      "images with non-empty src",
    ).toBe(5);
    // Canonical corpus tiers: the three titled local figures keep their alt
    // on the img; the two untitled origin-route figures move alt to the
    // caption (img alt = "").
    expect(
      live.filter((figure) => figure.alt.length > 0).length,
      "images with non-empty alt (the titled local figures)",
    ).toBe(TITLED_FIGURE_COUNT);
    expect(
      countOccurrences(
        (await page.locator("article").textContent()) ?? "",
        "![",
      ),
      "literal markdown token in rendered text",
    ).toBe(0);

    if (UPDATE_GOLDENS) {
      writeGoldenFile(FIGURES_TOKEN, live, subs);
      console.log(
        `WEB-005 AC-1 update-goldens: regenerated e2e/golden/document-body/${FIGURES_TOKEN}.html from the live Worker render`,
      );
      saveArtifact(`${testInfo.project.name}-AC-1-update-goldens.json`, {
        scenario: "SC-WEB-005-1",
        mode: "update-goldens",
        figureCount: live.length,
      });
      return;
    }
    const golden = parseGoldenFile(FIGURES_TOKEN);
    const report = compareWithGolden({
      token: FIGURES_TOKEN,
      live,
      golden,
      subs,
    });
    // The comparison itself must report width:match / height:match /
    // title:match for every applicable image. Every canonical figure is
    // locally loadable (three token-route, two origin-route), so all five
    // carry intrinsic expectations.
    const applicable = report.filter((entry) => entry.applicable === true);
    expect(applicable.length, "applicable images").toBe(5);
    expect(applicable.filter((entry) => entry.widthMatch === true).length).toBe(
      5,
    );
    expect(
      applicable.filter((entry) => entry.heightMatch === true).length,
    ).toBe(5);
    expect(report.filter((entry) => entry.titleMatch === true).length).toBe(5);
    expect(report.filter((entry) => entry.altMatch === true).length).toBe(
      TITLED_FIGURE_COUNT,
    );
    expect(
      report.filter((entry) => entry.goldenHtmlMatch === true).length,
    ).toBe(5);

    const artifact = saveArtifact(
      `${testInfo.project.name}-AC-1-seeded-artifact.json`,
      {
        scenario: "SC-WEB-005-1",
        originUrl: `${ORIGIN_BASE_URL}/article/${FIGURES_TOKEN}`,
        originImageNodes: 5,
        figureCount: live.length,
        report,
      },
    );
    console.log(
      `WEB-005 AC-1 figure_count=${live.length} applicable=${applicable.length} width_match=${applicable.filter((e) => e.widthMatch === true).length} height_match=${applicable.filter((e) => e.heightMatch === true).length} title_match=${report.filter((e) => e.titleMatch === true).length} artifact=${artifact}`,
    );
  });

  test("removes unsafe origin markdown while safe content stays visible", async ({
    page,
    request,
  }, testInfo) => {
    test
      .info()
      .annotations.push({ type: "scenario", description: "SC-WEB-005-2" });

    // The hostile corpus must be served by the real origin (a mock origin or
    // in-memory fixture fails this fetch-shaped precondition). After the
    // FIX-HOSTILE-FIXTURE-RESCOPE re-scope the corpus rides the PLAIN
    // document's seeded body (document 11, share-e2e-plain).
    const origin = await fetchOriginJson(request, PLAIN_TOKEN);
    expect(
      countOccurrences(origin.content, "<script"),
      "origin carries the script payload",
    ).toBe(1);
    expect(
      countOccurrences(origin.content, "onerror="),
      "origin carries the onerror handler payload",
    ).toBe(1);
    expect(
      countOccurrences(origin.content, "javascript:"),
      "origin carries javascript URLs",
    ).toBe(2);
    // Step 19's second invariant: the plain body keeps exactly one
    // `Seeded e2e document` literal and renders exactly one hostile `![`
    // marker (the payload the sanitiser must strip — AC-4 pins the shape).
    expect(
      countOccurrences(origin.content, "Seeded e2e document"),
      "canonical plain body survives alongside the hostile section",
    ).toBe(1);
    expect(
      countOccurrences(origin.content, "!["),
      "origin carries the hostile markdown image payload",
    ).toBe(1);

    // Required capture: the Worker's raw HTML api_response for the corpus
    // carrier. The canonical plain body is the seed's own (no in-run
    // writers), so a non-200 here is a real serving failure, not a peer
    // writer.
    const workerResponse = await request.get(
      `${WORKER_BASE_URL}/d/${PLAIN_TOKEN}`,
    );
    const wireHtml = await workerResponse.text();
    const wireFragment = articleFragmentFromWire(wireHtml);
    const artifactHtml = saveArtifact(
      `${testInfo.project.name}-AC-2-seeded-artifact.html`,
      wireHtml,
    );

    expect(workerResponse.status(), "worker response status").toBe(200);
    // Raw server-rendered article markup: unsafe payloads occur zero times.
    expect(
      countOccurrences(wireFragment, "<script"),
      "`<script` occurrences in wire article markup",
    ).toBe(0);
    expect(
      countOccurrences(wireFragment, "onerror="),
      "`onerror=` occurrences in wire article markup",
    ).toBe(0);
    expect(
      countOccurrences(wireFragment.toLowerCase(), "javascript:"),
      "`javascript:` occurrences in wire article markup",
    ).toBe(0);
    // Sprint-gate step 19's pinned invariant on the carrier document: the
    // sanitiser must strip the hostile images, so the wire renders zero
    // `<img>` elements for the plain (hostile-corpus-carrying) document.
    expect(
      countOccurrences(wireFragment, "<img"),
      "`<img` occurrences in wire article markup (gate step 19)",
    ).toBe(0);

    await openCorpusDocument(page, PLAIN_TOKEN, 0);
    const articleHtml = await page.locator("article").innerHTML();
    const articleText = (await page.locator("article").textContent()) ?? "";
    expect(articleText.length, "article is not empty").toBeGreaterThan(0);
    // The parsed DOM agrees with the wire: no payload survived sanitisation.
    expect(countOccurrences(articleHtml, "<script")).toBe(0);
    expect(countOccurrences(articleHtml, "onerror=")).toBe(0);
    expect(countOccurrences(articleHtml.toLowerCase(), "javascript:")).toBe(0);
    expect(
      countOccurrences(articleText, HOSTILE_SAFE_PARAGRAPH),
      "safe paragraph literal occurrences",
    ).toBe(1);
    // Zero renderable figures: the re-scoped corpus carries no safe figure
    // (it would break gate step 19), and every hostile image strips.
    expect(
      await page.locator("article figure").count(),
      "rendered figure count on the hostile-corpus carrier",
    ).toBe(0);

    const artifact = saveArtifact(
      `${testInfo.project.name}-AC-2-seeded-artifact.json`,
      {
        scenario: "SC-WEB-005-2",
        token: PLAIN_TOKEN,
        workerStatus: workerResponse.status(),
        safeParagraphOccurrences: 1,
        figureCount: 0,
        wireImgCount: 0,
        unsafeCounts: { script: 0, onerror: 0, javascript: 0 },
        wireHtmlArtifact: artifactHtml,
      },
    );
    console.log(
      `WEB-005 AC-2 status=200 safe_paragraph=1 figure_count=0 wire_img_count=0 unsafe_counts=0/0/0 artifact=${artifact}`,
    );
  });

  test("preserves remote and rewrites local image URLs through the token route", async ({
    page,
  }, testInfo) => {
    test
      .info()
      .annotations.push({ type: "scenario", description: "SC-WEB-005-3" });

    const imageRequests: string[] = [];
    page.on("request", (request) => {
      if (request.resourceType() === "image") {
        imageRequests.push(request.url());
      }
    });

    await openCorpusDocument(page, FIGURES_TOKEN, 5);

    const localPrefix = `/d/${FIGURES_TOKEN}/assets/`;
    // Distinct image sources requested (each Figure also mounts an eager
    // popover clone of the same src, so raw per-element request counts are
    // engine-dependent; the corpus speaks in distinct sources). FIX-E2E-MUTEX:
    // counts compare QUERY-STRIPPED base URLs — the window-tolerant settle
    // helpers re-request a transiently broken image through a cache-busted
    // `?blob-window-retry=` variant of the SAME url, and that harness-injected
    // retry must not change the pinned product behavior: exactly three local
    // token-scoped asset ids and exactly two unchanged absolute origin-route
    // sources. Any OTHER query or path change would still fail the assertions
    // below (unknown local ids, non-canonical remote bases).
    const distinctSources = [
      ...new Set(imageRequests.map((url) => url.split(/[?#]/)[0])),
    ];
    const localRequests = distinctSources.filter((url) =>
      url.includes(localPrefix),
    );
    // External absolute-URL image requests: everything the page's image set
    // issued outside the Worker's own origin (favicon and asset hops are
    // same-origin and must not pollute the count). The canonical corpus'
    // absolute sources are the origin's own asset route for the two untitled
    // figures.
    const remoteRequests = distinctSources.filter(
      (url) => !url.startsWith(WORKER_BASE_URL) && /^https?:\/\//.test(url),
    );
    const blobRequests = distinctSources.filter((url) =>
      url.includes("/blobs/"),
    );

    const live = await extractLiveFigures(page);
    expect(
      live.filter((figure) => figure.src.length === 0).length,
      "images rendered with empty src",
    ).toBe(0);
    expect(localRequests.length, "token-scoped local image requests").toBe(3);
    expect(
      remoteRequests.length,
      "unchanged absolute http(s) image requests",
    ).toBe(2);
    const expectedRemoteUrls = REMOTE_FIGURE_SOURCES.map(
      ({ assetIndex }) =>
        `${ORIGIN_BASE_URL}/article/${FIGURES_TOKEN}/assets/${corpusAssets[assetIndex]?.fileObjectId}`,
    );
    for (const url of remoteRequests) {
      expect(
        expectedRemoteUrls.includes(url),
        `absolute URL is the canonical origin-route source: ${url}`,
      ).toBe(true);
    }
    expect(blobRequests.length, "public /blobs/ requests").toBe(0);
    // Every local request targets exactly the file-object id the DB owns.
    const ownedIds = new Set(corpusAssets.map((asset) => asset.fileObjectId));
    for (const url of localRequests) {
      const id = url.split(localPrefix)[1]?.split(/[?#]/)[0] ?? "";
      expect(
        ownedIds.has(id),
        `local request id is a seeded asset: ${url}`,
      ).toBe(true);
    }

    const artifact = saveArtifact(
      `${testInfo.project.name}-AC-3-seeded-artifact.json`,
      {
        scenario: "SC-WEB-005-3",
        rawRequestCount: imageRequests.length,
        distinctSourceCount: distinctSources.length,
        localRequestCount: localRequests.length,
        remoteRequestCount: remoteRequests.length,
        blobRequestCount: blobRequests.length,
        localRequests,
        remoteRequests,
        renderedSrcs: live.map((figure) => figure.src),
      },
    );
    console.log(
      `WEB-005 AC-3 local_requests=${localRequests.length} remote_requests=${remoteRequests.length} blob_requests=${blobRequests.length} artifact=${artifact}`,
    );
  });

  test("honors only explicit wide marker across marked and plain documents", async ({
    page,
  }, testInfo) => {
    test
      .info()
      .annotations.push({ type: "scenario", description: "SC-WEB-005-4" });

    await openCorpusDocument(page, FIGURES_TOKEN, 5);
    const markedFigureCount = await page.locator("article figure").count();
    const markedBleedCount = await page
      .locator("article figure[data-full-bleed]")
      .count();
    const markedWideLeaks = countOccurrences(
      (await page.locator("article").textContent()) ?? "",
      "#wide",
    );
    const markedScreenshot = path.join(
      ARTIFACTS_DIR,
      `${testInfo.project.name}-AC-4-marked.png`,
    );
    await page.screenshot({ fullPage: true, path: markedScreenshot });

    // The marked figure is the corpus' first image and no unmarked figure
    // carries the attribute.
    const bleedFigures = await page
      .locator("article figure[data-full-bleed]")
      .all();
    expect(bleedFigures.length, "marked-document full-bleed figures").toBe(1);
    const bleedCaption =
      (await bleedFigures[0]?.locator("figcaption").textContent()) ?? "";
    expect(bleedCaption, "marked figure caption").toBe(
      "Seeded evaluation chart",
    );

    // Plain document: origin body carries no images and no marker at all.
    const plainOrigin = await fetchOriginJson(page.request, PLAIN_TOKEN);
    // Plain document: the origin body carries no figure corpus and no wide
    // marker. Its one raw `![` marker is the embedded hostile `javascript:`
    // image payload (FIX-HOSTILE-FIXTURE-RESCOPE) — AC-2 proves the sanitiser
    // strips it, so the rendered page stays figure-free.
    expect(
      countOccurrences(plainOrigin.content, "!["),
      "plain origin body image nodes (the hostile payload marker)",
    ).toBe(1);
    expect(
      countOccurrences(plainOrigin.content, "#wide"),
      "plain origin body wide markers",
    ).toBe(0);
    await openCorpusDocument(page, PLAIN_TOKEN, 0);
    const plainFigureCount = await page.locator("article figure").count();
    const plainBleedCount = await page
      .locator("article figure[data-full-bleed]")
      .count();
    const plainWideLeaks = countOccurrences(
      (await page.locator("article").textContent()) ?? "",
      "#wide",
    );
    const plainScreenshot = path.join(
      ARTIFACTS_DIR,
      `${testInfo.project.name}-AC-4-plain.png`,
    );
    await page.screenshot({ fullPage: true, path: plainScreenshot });

    expect(markedFigureCount, "marked document figure count").toBe(5);
    expect(markedBleedCount, "marked document [data-full-bleed] count").toBe(1);
    expect(plainBleedCount, "plain document [data-full-bleed] count").toBe(0);
    expect(
      markedWideLeaks,
      "visible #wide occurrences in marked document",
    ).toBe(0);
    expect(plainWideLeaks, "visible #wide occurrences in plain document").toBe(
      0,
    );

    const artifact = saveArtifact(
      `${testInfo.project.name}-AC-4-seeded-artifact.json`,
      {
        scenario: "SC-WEB-005-4",
        marked: {
          token: FIGURES_TOKEN,
          figureCount: markedFigureCount,
          fullBleedCount: markedBleedCount,
          wideLeaks: markedWideLeaks,
          screenshot: markedScreenshot,
        },
        plain: {
          token: PLAIN_TOKEN,
          figureCount: plainFigureCount,
          fullBleedCount: plainBleedCount,
          wideLeaks: plainWideLeaks,
          screenshot: plainScreenshot,
        },
      },
    );
    console.log(
      `WEB-005 AC-4 marked_full_bleed=${markedBleedCount} plain_full_bleed=${plainBleedCount} wide_leaks=${markedWideLeaks + plainWideLeaks} artifact=${artifact}`,
    );
  });
});
