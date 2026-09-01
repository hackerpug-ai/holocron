import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  type APIRequestContext,
  expect,
  type Page,
  test,
} from "@playwright/test";

/**
 * WEB-005 — the golden-file corpus that pins DocumentBody's sanitised markdown
 * shape, asset rewriting, and figure metadata.
 *
 * These specs exercise the REAL reading pipeline end to end: the built vinext
 * Worker serving `/d/<token>`, which fetches the real Hono origin
 * (`/article/:shareToken`), which reads real non-production Postgres. The
 * corpus documents are applied as a self-healing deterministic migration
 * fixture through real psql (same pattern as the sibling specs), and the
 * approved goldens under `e2e/golden/document-body/` are compared against the
 * Worker's actual server-rendered figure markup — never a component-only
 * snapshot, never a mocked fetch, never a fabricated attribute.
 *
 * What the corpus pins:
 *  - AC-1  safe image `src`/`alt`/`title` survive the defaultSchema sanitiser
 *          and the renderer, and the images served for local assets decode to
 *          the corpus' intrinsic width/height (`width:match`/`height:match`
 *          is reported per applicable — i.e. locally loadable — image);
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
 * - E2E_BLOB_ROOT    real blob filesystem root (fallback: HOLO_BLOB_HOST_PATH,
 *                    then <repo root>/.tmp/holocron-blobs — the platform
 *                    origin's defaultBlobRoot when booted from the repo root)
 * - DATABASE_URL     real non-production Postgres, for the migration fixture
 * - E2E_ARTIFACT_DIR where seeded-value artifacts land,
 *                    default .tmp/WEB-005/run/artifacts under the repo root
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
const REPO_ROOT = path.resolve(SPEC_DIR, "..", "..", "..");
/** The committed corpus bytes live in the platform package's fixture store. */
const PLATFORM_FIXTURES_DIR = path.join(
  REPO_ROOT,
  "packages",
  "platform",
  "src",
  "db",
  "fixtures",
);
const GOLDEN_DIR = path.join(SPEC_DIR, "golden", "document-body");
const ARTIFACTS_DIR = path.resolve(
  process.cwd(),
  process.env.E2E_ARTIFACT_DIR ?? "../../.tmp/WEB-005/run/artifacts",
);

const DEFAULT_DATABASE_URL = "postgres://127.0.0.1:5432/holocron_nonprod";

/**
 * The fixture MUST hit the nonprod namespace the origin serves. An ambient
 * DATABASE_URL pointed anywhere else would silently seed the wrong database
 * while the Worker read the right one — so any ambient value that does not
 * name `holocron_nonprod` is ignored (same guard as the sibling specs).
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
  process.env.E2E_BLOB_ROOT ??
    process.env.HOLO_BLOB_HOST_PATH ??
    "../../.tmp/holocron-blobs",
);

/** The one advisory lock shared by every sprint fixture applier: fixture
 * applications serialize across sibling specs instead of racing. */
const FIXTURE_LOCK = 918273645;

// ── The golden corpus ───────────────────────────────────────────────────────

/**
 * The three committed PLAT-002 PNGs: one 2400x1600 chart and two 1200x800
 * figures. Bytes are read from the platform fixture store at run time and
 * written content-addressed into the real blob filesystem — never synthesized.
 */
const CORPUS_ASSETS = [
  { file: "e2e-chart-2400x1600.png", intrinsic: "2400x1600" },
  { file: "e2e-figure-a-1200x800.png", intrinsic: "1200x800" },
  { file: "e2e-figure-b-1200x800.png", intrinsic: "1200x800" },
] as const;

/**
 * Remote absolute-URL figures — the same URLs the committed platform seed
 * (packages/platform/src/db/seed-e2e.ts at this task's base) writes into the
 * figures document. example.com answers 404 for these paths, which is what
 * makes them the "not applicable" side of the intrinsic-size comparison.
 */
const CORPUS_REMOTE_IMAGES = [
  {
    url: "https://example.com/e2e-figures/remote-timeline.png",
    title: "Publication timeline of the underlying research corpus",
  },
  {
    url: "https://example.com/e2e-figures/remote-architecture.png",
    title: "Deployment topology referenced by the long-form evidence section",
  },
] as const;

/**
 * The golden figures document: five titled images (three document-local asset
 * references, two absolute remote URLs), the first title carrying the
 * committed `#wide` full-bleed marker. Every image carries a title, so every
 * rendered `<img>` keeps a non-empty `alt` — the renderer moves alt to the
 * caption only for title-less images.
 *
 * `{{asset0}}`..`{{asset2}}` are substituted with the real content-addressed
 * file-object ids resolved from live Postgres at fixture time, so the golden
 * pins the token-scoped route shape without pinning one environment's uuid.
 *
 * Document-local references are the bare file-object id — a document-relative
 * source that `DocumentBody`'s `resolveAssetSrc` joins onto the token-scoped
 * `assetBase`, resolving to exactly `/d/<token>/assets/<id>` (the landed
 * WEB-004 fixture shape; an `assets/<id>` markdown path would double with the
 * asset base).
 */
function goldenFiguresMarkdown(assetIds: string[]): string {
  const [asset0, asset1, asset2] = assetIds;
  if (!asset0 || !asset1 || !asset2) {
    throw new Error("golden figures corpus requires three resolved asset ids");
  }
  return `# E2E Markdown Reading Fixture

## Figure evidence

![Research pipeline throughput across the seeded evaluation window](${asset0} "Seeded evaluation chart #wide")

![Recovery sequence for interrupted synchronization requests](${asset1} "Recovery sequence")

![Storage fan-out across durable command replicas](${asset2} "Replica fan-out")

![${CORPUS_REMOTE_IMAGES[0].title}](${CORPUS_REMOTE_IMAGES[0].url} "${CORPUS_REMOTE_IMAGES[0].title}")

![${CORPUS_REMOTE_IMAGES[1].title}](${CORPUS_REMOTE_IMAGES[1].url} "${CORPUS_REMOTE_IMAGES[1].title}")

The closing paragraph gives the reader a true ending: five titled image nodes, three served from document-local assets and two from absolute remote sources, exactly as the origin body describes.
`;
}

/** The safe literal that must survive sanitisation exactly once (AC-2). */
const HOSTILE_SAFE_PARAGRAPH =
  "A safe hostile-corpus paragraph survives sanitisation exactly once in the public reader.";

/**
 * The golden hostile corpus, re-scoped (FIX-HOSTILE-FIXTURE-RESCOPE) to ride
 * document 11's body (`share-e2e-plain`) instead of an 18th document with a
 * third `share-e2e%` token. Carries a raw `<script>`, a raw `onerror=`
 * handler image, and a `javascript:`-URL markdown link and markdown image
 * (the sanitiser-discriminating vectors — they are ordinary hast nodes, not
 * raw HTML), plus the safe paragraph literal.
 *
 * MUST stay byte-identical to `E2E_HOSTILE_SECTION` in
 * packages/platform/src/db/seed-e2e.ts (the seed owns the composed body;
 * this mirror exists for the EMPTY-START revert only). The original
 * addendum's SAFE titled local-asset figure is deliberately dropped — a safe
 * figure would render a real `<img>` on the worker-served plain page and
 * break sprint-gate step 19's pinned `<img` count 0; safe-figure + metadata
 * preservation stays pinned by the figures corpus.
 */
const HOSTILE_SECTION = `# E2E Hostile Markdown Fixture

<script>alert("hostile-script")</script>

${HOSTILE_SAFE_PARAGRAPH}

<img src="https://example.com/e2e-hostile-handler.png" onerror="window.__hostileBreach = 1" alt="hostile handler image">

[hostile link](javascript:alert("hostile-link"))

![hostile url image](javascript:alert("hostile-img") "hostile url title")
`;

/** Document 11's canonical pre-corpus body — the seed's
 * `seededDocumentContent(11, …)` output before the hostile section is
 * appended. MUST stay in sync with seed-e2e.ts. The EMPTY-START revert
 * restores exactly this body so the negative control is deterministic. */
const PLAIN_CANONICAL_BODY =
  "Seeded e2e document #11 in category competitive-analysis for Maestro Zero reads.";

// ── Fixture application (seed_method: migration_fixture) ────────────────────

type ResolvedAsset = { file: string; sha256: string; fileObjectId: string };

function psql(databaseUrl: string, args: string[]): string {
  return execFileSync("psql", [databaseUrl, ...args], { encoding: "utf8" });
}

/**
 * Apply the corpus as one advisory-locked transaction through real Postgres:
 * content-addressed blob bytes in the real blob filesystem, file_objects rows
 * (converging with the platform seed's content-hash-unique rows),
 * document_assets joins, the golden figures body, and the hostile corpus
 * document. Idempotent; safe against sibling-suite races.
 */
function applyGoldenCorpusFixture(): ResolvedAsset[] {
  const resolved: ResolvedAsset[] = CORPUS_ASSETS.map((asset) => {
    const bytes = readFileSync(path.join(PLATFORM_FIXTURES_DIR, asset.file));
    if (bytes.length === 0) {
      throw new Error(`corpus fixture ${asset.file} is empty`);
    }
    return {
      file: asset.file,
      sha256: createHash("sha256").update(bytes).digest("hex"),
      fileObjectId: "",
    };
  });

  // Blob bytes: real content-addressed files in the real blob filesystem.
  for (const asset of resolved) {
    const blobDir = path.join(
      BLOB_ROOT,
      asset.sha256.slice(0, 2),
      asset.sha256.slice(2, 4),
    );
    mkdirSync(blobDir, { recursive: true });
    const blobPath = path.join(blobDir, asset.sha256);
    if (!existsSync(blobPath)) {
      writeFileSync(
        blobPath,
        readFileSync(path.join(PLATFORM_FIXTURES_DIR, asset.file)),
      );
    }
  }

  const statements: string[] = [
    `SELECT pg_advisory_xact_lock(${FIXTURE_LOCK})`,
  ];
  resolved.forEach((asset, index) => {
    const bytes = readFileSync(path.join(PLATFORM_FIXTURES_DIR, asset.file));
    const storagePath = `${asset.sha256.slice(0, 2)}/${asset.sha256.slice(2, 4)}/${asset.sha256}`;
    const fallbackId = `00000000-0000-7000-8000-00000000c00${index + 1}`;
    statements.push(`INSERT INTO file_objects
       (id, content_hash, mime_type, byte_size, storage_path, original_name, created_at)
       VALUES ('${fallbackId}', '${asset.sha256}', 'image/png', ${bytes.length}, '${storagePath}', '${asset.file}', now())
       ON CONFLICT (content_hash) DO UPDATE SET
         mime_type = EXCLUDED.mime_type,
         byte_size = EXCLUDED.byte_size,
         storage_path = EXCLUDED.storage_path,
         original_name = EXCLUDED.original_name`);
    // Own the asset on the figures document (the origin's public-asset join).
    statements.push(`INSERT INTO document_assets (document_id, file_object_id, created_at)
       SELECT d.id::text, f.id, now() FROM documents d, file_objects f
       WHERE d.share_token = '${FIGURES_TOKEN}' AND f.content_hash = '${asset.sha256}'
       ON CONFLICT (document_id, file_object_id) DO NOTHING`);
  });
  statements.push(`UPDATE documents SET content = '${goldenFiguresMarkdown(
    resolved.map((_, index) => `{{resolve:${index}}}`),
  ).replace(/'/g, "''")}'
       WHERE share_token = '${FIGURES_TOKEN}'`);
  // FIX-HOSTILE-FIXTURE-RESCOPE: no hostile INSERT here. The hostile corpus
  // rides document 11's seeded body (E2E_HOSTILE_SECTION in seed-e2e.ts), so
  // the corpus stays inside the pinned 17-document / two-token shape and adds
  // no document_assets row.
  psql(DATABASE_URL, [
    "--set",
    "ON_ERROR_STOP=1",
    "--command",
    `BEGIN;\n${statements.join(";\n")};\nCOMMIT;`,
  ]);

  // Resolve every content-addressed id from live Postgres.
  const idRows = psql(DATABASE_URL, [
    "--tuples-only",
    "--no-align",
    "--field-separator",
    "\t",
    "--command",
    `SELECT f.original_name, f.id::text FROM file_objects f
     WHERE f.content_hash IN (${resolved.map((r) => `'${r.sha256}'`).join(",")})`,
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
    throw new Error("corpus fixture could not resolve every file-object id");
  }
  const assetIds = resolved.map((r) => r.fileObjectId);

  // Second pass: write the figures corpus body with the real ids. The plain
  // document's hostile section comes from the seed itself (every sibling
  // seed run rewrites the same composed body), so no plain statement is
  // needed here and no asset ownership is granted beyond the figures
  // document's three pinned document_assets rows.
  const finalStatements: string[] = [
    `SELECT pg_advisory_xact_lock(${FIXTURE_LOCK})`,
    `UPDATE documents SET content = '${goldenFiguresMarkdown(assetIds).replace(/'/g, "''")}'
       WHERE share_token = '${FIGURES_TOKEN}'`,
  ];
  psql(DATABASE_URL, [
    "--set",
    "ON_ERROR_STOP=1",
    "--command",
    `BEGIN;\n${finalStatements.join(";\n")};\nCOMMIT;`,
  ]);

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
 * browser project compares byte-stable against the checked-in golden. */
function normalizeFigureHtml(html: string): string {
  return html
    .replace(/<!--[\s\S]*?-->/g, "")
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
 * number of token-scoped images the document rendered. */
async function waitForLocalImagesLoaded(
  page: Page,
  token: string,
): Promise<number> {
  let localCount = 0;
  await expect(async () => {
    const state = await page.evaluate((scope) => {
      const images = [
        ...document.querySelectorAll("article figure > button > img"),
      ] as HTMLImageElement[];
      const local = images.filter((img) =>
        (img.getAttribute("src") ?? "").includes(`/d/${scope}/assets/`),
      );
      return {
        local: local.length,
        loaded: local.filter((img) => img.complete && img.naturalWidth > 0)
          .length,
      };
    }, token);
    localCount = state.local;
    expect(state.loaded, "decoded token-scoped images").toBe(state.local);
  }).toPass({ timeout: 20_000 });
  return localCount;
}

/**
 * Open one corpus document through the built Worker. The shared nonprod
 * database has peer writers (sibling suites re-running the platform seed wipe
 * the corpus mid-test), so navigation retries: if the rendered figure count
 * does not match the corpus expectation, the migration fixture is re-applied
 * and the page re-fetched (skipped in EMPTY-START negative-control mode).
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
    else applyGoldenCorpusFixture();
  }
  expect(status, `worker response status for /d/${token}`).toBe(200);
  await expect(page.locator("article")).toHaveCount(1, { timeout: 5_000 });
  await scrollThroughDocument(page);
  await waitForLocalImagesLoaded(page, token);
}

/** Render one token's substitution map: real asset ids → stable placeholders. */
function substitutionMap(resolved: ResolvedAsset[]): Array<[string, string]> {
  return resolved.map((asset, index) => [
    asset.fileObjectId,
    `{{asset${index}}}`,
  ]);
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

function saveArtifact(name: string, payload: unknown): string {
  mkdirSync(ARTIFACTS_DIR, { recursive: true });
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
 * without the hostile section) and skipping the self-healing fixture.
 * Default off; the seeded suite must never set it.
 */
const EMPTY_START = process.env.WEB_005_EMPTY_START === "1";

/** Revert the corpus deterministically for the EMPTY-START negative control. */
function revertCorpusFixture(): void {
  psql(DATABASE_URL, [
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

test.describe("WEB-005 golden corpus — DocumentBody sanitisation, rewriting, and metadata", () => {
  test.beforeAll(() => {
    if (EMPTY_START) {
      revertCorpusFixture();
      return;
    }
    corpusAssets = applyGoldenCorpusFixture();
  });

  test("preserves safe image metadata for every figure the golden corpus carries", async ({
    page,
  }, testInfo) => {
    test
      .info()
      .annotations.push({ type: "scenario", description: "SC-WEB-005-1" });
    if (EMPTY_START) revertCorpusFixture();
    else applyGoldenCorpusFixture();
    const subs = substitutionMap(corpusAssets);

    // The real origin must still carry the five-image corpus for this token —
    // a disconnected or stubbed origin fails here before any rendering runs.
    const origin = await fetchOriginJson(page.request, FIGURES_TOKEN);
    expect(
      countOccurrences(origin.content, "!["),
      "origin markdown image nodes",
    ).toBe(5);

    await openCorpusDocument(page, FIGURES_TOKEN, 5);
    const live = await extractLiveFigures(page);
    expect(live.length, "rendered figure count").toBe(5);
    expect(
      live.filter((figure) => figure.src.length > 0 && figure.alt.length > 0)
        .length,
      "images with non-empty src and alt",
    ).toBe(5);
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
    // title:match for every applicable image.
    const applicable = report.filter((entry) => entry.applicable === true);
    expect(applicable.length, "applicable images").toBe(3);
    expect(applicable.filter((entry) => entry.widthMatch === true).length).toBe(
      3,
    );
    expect(
      applicable.filter((entry) => entry.heightMatch === true).length,
    ).toBe(3);
    expect(report.filter((entry) => entry.titleMatch === true).length).toBe(5);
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
    if (EMPTY_START) revertCorpusFixture();
    else applyGoldenCorpusFixture();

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
    // carrier. The peer-writer race applies here too: a sibling seed wipe
    // between the fixture apply and this fetch makes the origin 404; re-apply
    // and retry (every sibling seed re-writes the same composed plain body).
    let workerResponse = await request.get(
      `${WORKER_BASE_URL}/d/${PLAIN_TOKEN}`,
    );
    if (workerResponse.status() !== 200 && !EMPTY_START) {
      applyGoldenCorpusFixture();
      workerResponse = await request.get(`${WORKER_BASE_URL}/d/${PLAIN_TOKEN}`);
    }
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
    if (EMPTY_START) revertCorpusFixture();
    else applyGoldenCorpusFixture();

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
    // engine-dependent; the corpus speaks in distinct sources).
    const distinctSources = [...new Set(imageRequests)];
    const localRequests = distinctSources.filter((url) =>
      url.includes(localPrefix),
    );
    // External absolute-URL image requests: everything the page's image set
    // issued outside the Worker's own origin (favicon and asset hops are
    // same-origin and must not pollute the count).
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
    for (const url of remoteRequests) {
      expect(
        CORPUS_REMOTE_IMAGES.some((image) => url === image.url),
        `absolute URL is the origin's unchanged remote source: ${url}`,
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
        distinctSourceCount: distinctSources.length,
        rawRequestCount: imageRequests.length,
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
    if (EMPTY_START) revertCorpusFixture();
    else applyGoldenCorpusFixture();
    mkdirSync(ARTIFACTS_DIR, { recursive: true });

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
