import { execFileSync } from "node:child_process";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import type { APIRequestContext, Page } from "@playwright/test";

/**
 * WEB-010 fixture module for the sprint reference document — the seeded
 * `share-e2e-figures` corpus (document 12) and the real state around it.
 *
 * Everything here reads or derives REAL state: the origin's live JSON body,
 * real Postgres rows (document_assets / file_objects), and the real blob
 * filesystem. Nothing fabricates bytes, intercepts traffic, or substitutes
 * imitation blobs — the negative controls in the task contract are met by
 * real absence (a renamed file) and real disconnection (an outage), never by
 * an interception.
 *
 * The reference document's shape, and why the body-sensitive helpers below
 * re-apply it (the WEB-004 milliseconds-window precedent):
 *
 *   - The committed platform seed (packages/platform/src/db/seed-e2e.ts,
 *     v12 FIX-FIXTURE-REMOTE / v14 FIX-SEED-ASSET-PATHS) gives document 12
 *     five captioned figures: three document-local assets (bare file-object
 *     ids served through /d/<token>/assets/<id>) and two origin-absolute
 *     figures served by the origin's own asset route. All five resolve on a
 *     healthy stack — the retired "deliberately missing" dead-host figure no
 *     longer exists. The reference flow's exactly-one-unavailable state is
 *     therefore produced by REAL absence: one seeded blob renamed on the real
 *     filesystem (fixture missing_blob_state), restored in teardown. This is
 *     the landed DESIGN-002 AC-3 pattern.
 *   - Sibling suites (document-body-golden, public-reader-page) rewrite
 *     document 12's body with their own corpora, whose remote figures point
 *     at a dead host. FIX-SUITE-DB-HYGIENE (tt-038, sibling) owns that race;
 *     until it lands, the body-sensitive scenarios re-apply the seed-canonical
 *     reference body immediately before reading origin truth so their window
 *     stays at milliseconds, and the healthy-shape probe below fails with a
 *     named remedy when a foreign corpus body is encountered anyway.
 *
 * Environment (defaults match the sprint cold-boot harness):
 * - E2E_ORIGIN_URL   real Hono origin base, default http://127.0.0.1:4111
 * - DATABASE_URL     real non-production Postgres, credential-free default
 *                    `postgres://127.0.0.1:5432/holocron_nonprod`
 * - E2E_BLOB_ROOT    real blob filesystem root (fallback: HOLO_BLOB_HOST_PATH,
 *                    then <repo root>/.tmp/holocron-blobs)
 * - E2E_ARTIFACT_DIR where seeded-value artifacts land,
 *                    default .tmp/WEB-010/artifacts under the repo root
 */

/** The seeded reference document's share token (document 12). */
export const SHARE_TOKEN = "share-e2e-figures";
/** The other valid seeded public token (document 11, zero figures). */
export const OTHER_TOKEN = "share-e2e-plain";
/** A well-formed token that was never issued for any document. */
export const NEVER_ISSUED_TOKEN = "share-e2e-never-issued";

/** The styled CSS fallback the reader paints on a broken figure image. */
export const UNAVAILABLE_TEXT = "(image unavailable)";
/** Maximum |natural ratio - displayed ratio| the reference flow tolerates. */
export const MAX_RATIO_DELTA = 0.02;

/** Inline reading-column images only — each Figure's popover enlargement
 * clones its own img outside `figure > button`, per the established
 * DESIGN-002/WEB-004 count of five. */
export const INLINE_IMG_SELECTOR = "figure > button > img.doc-figure-img";

/** Absolute path of the repo root (packages/web/e2e/fixtures → repo root:
 * fixtures → e2e → web → packages → root — four levels up). The root MUST be
 * the worktree root: the blob filesystem, the cross-suite mutex locks, and
 * the seeded-value artifact directory all hang off it. */
const REPO_ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
  "..",
  "..",
  "..",
);

/**
 * The fixture MUST hit the nonprod namespace the origin serves. An ambient
 * DATABASE_URL pointed anywhere else would silently read the wrong database
 * while the Worker read the right one — so any ambient value that does not
 * name `holocron_nonprod` is ignored (sibling-spec guard).
 */
export function resolveDatabaseUrl(): string {
  const configured = process.env.DATABASE_URL;
  if (!configured || configured.trim().length === 0) {
    return "postgres://127.0.0.1:5432/holocron_nonprod";
  }
  return configured.includes("/holocron_nonprod")
    ? configured
    : "postgres://127.0.0.1:5432/holocron_nonprod";
}

/** Real blob filesystem root (the platform BlobStore's default when booted
 * from the repo root, overridable for external boots). */
export function resolveBlobRoot(): string {
  return path.resolve(
    process.env.E2E_BLOB_ROOT ??
      process.env.HOLO_BLOB_HOST_PATH ??
      path.join(REPO_ROOT, ".tmp", "holocron-blobs"),
  );
}

/** The real Hono origin base (the seed writes document 12's absolute figure
 * URLs against this base; E2E_ORIGIN_URL repoints it for private ports). */
export function resolveOriginBaseUrl(): string {
  return (process.env.E2E_ORIGIN_URL ?? "http://127.0.0.1:4111").replace(
    /\/+$/,
    "",
  );
}

/** Where seeded-value artifacts land (default .tmp/WEB-010/artifacts). */
export function artifactDir(): string {
  const dir = path.resolve(
    process.env.E2E_ARTIFACT_DIR ??
      path.join(REPO_ROOT, ".tmp", "WEB-010", "artifacts"),
  );
  mkdirSync(dir, { recursive: true });
  return dir;
}

/** Save a seeded-value artifact and return its path. */
export function saveArtifact(name: string, payload: unknown): string {
  const file = path.join(artifactDir(), name);
  writeFileSync(file, `${JSON.stringify(payload, null, 2)}\n`);
  return file;
}

/** Reserve an artifact path (screenshots pass this straight to Playwright). */
export function artifactPath(name: string): string {
  return path.join(artifactDir(), name);
}

// ── The reference body (seed-canonical, re-applied by body-sensitive tests) ─

/**
 * The three committed PLAT-002 fixture assets, byte-identical to
 * `E2E_DOCUMENT_ASSET_FIXTURES` in packages/platform/src/db/seed-e2e.ts.
 * MUST stay in sync with that seed: the rows are resolved by original_name
 * from live Postgres, the captions/titles only rebuild the reference body.
 */
const REFERENCE_ASSETS = [
  {
    file: "e2e-chart-2400x1600.png",
    caption: "Research pipeline throughput across the seeded evaluation window",
    title: "Seeded evaluation chart #wide",
  },
  {
    file: "e2e-figure-a-1200x800.png",
    caption: "Recovery sequence for interrupted synchronization requests",
    title: "Recovery sequence",
  },
  {
    file: "e2e-figure-b-1200x800.png",
    caption: "Storage fan-out across durable command replicas",
    title: "Replica fan-out",
  },
] as const;

/**
 * The two origin-absolute figures, byte-identical to
 * `E2E_DOCUMENT12_REMOTE_IMAGES` in the seed: they reuse asset indexes 1 and
 * 2 through the origin's own asset route, so every remote figure resolves on
 * a healthy stack and the reader's /d/<token>/assets/ Network panel carries
 * exactly the three local assets.
 */
const REFERENCE_REMOTE_FIGURES = [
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
 * Build the seed-canonical reference body from REAL asset ids resolved out of
 * live Postgres (never hardcoded uuids): five captioned figures, three
 * document-local bare-id sources and two origin-absolute sources, the first
 * title carrying the committed `#wide` marker.
 */
function referenceFiguresBody(assetIds: string[]): string {
  const [asset0, asset1, asset2] = assetIds;
  if (!asset0 || !asset1 || !asset2) {
    throw new Error(
      "reference body requires the three committed fixture assets resolved from live Postgres",
    );
  }
  const originBase = resolveOriginBaseUrl();
  const localLines = REFERENCE_ASSETS.map(
    (asset, index) =>
      `![${asset.caption}](${assetIds[index]} "${asset.title}")`,
  ).join("\n\n");
  const remoteLines = REFERENCE_REMOTE_FIGURES.map(
    ({ assetIndex, caption }) => {
      const id = assetIds[assetIndex];
      if (!id) {
        throw new Error(
          `reference remote figure ${assetIndex} has no resolved committed asset`,
        );
      }
      return `![${caption}](${originBase}/article/${SHARE_TOKEN}/assets/${id})`;
    },
  ).join("\n\n");
  return `# E2E Markdown Reading Fixture

## Figure evidence

${localLines}

${remoteLines}

The closing paragraph gives the reader a true ending: five figures, three stored local assets and two origin-served sources, exactly the sprint reference flow.
`;
}

/** The committed fixture assets' rows, resolved from live Postgres by the
 * seed's own original_name values — the selector cannot collide with the
 * sibling corpora's rows and converges with the seed's content-hash-unique
 * file_objects. */
export type ReferenceAssetRow = {
  id: string;
  contentHash: string;
  mimeType: string;
  storagePath: string;
  originalName: string;
};

function psql(databaseUrl: string, args: string[]): string {
  return execFileSync("psql", [databaseUrl, ...args], { encoding: "utf8" });
}

/** Read the reference document's three committed asset rows from real
 * Postgres (the token + is_public join the origin route enforces). */
export function referenceAssetRows(): ReferenceAssetRow[] {
  const names = REFERENCE_ASSETS.map((asset) => `'${asset.file}'`).join(", ");
  const rows = psql(resolveDatabaseUrl(), [
    "--tuples-only",
    "--no-align",
    "--field-separator",
    "\t",
    "--command",
    `SELECT f.id::text, f.content_hash, coalesce(f.mime_type, ''), coalesce(f.storage_path, ''), f.original_name
     FROM document_assets a
     JOIN documents d ON d.id::text = a.document_id
     JOIN file_objects f ON f.id::text = a.file_object_id
     WHERE d.share_token = '${SHARE_TOKEN}'
       AND d.is_public = true
       AND f.original_name IN (${names})
     ORDER BY f.original_name`,
  ])
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.length > 0)
    .map((line) => {
      const [id, contentHash, mimeType, storagePath, originalName] =
        line.split("\t");
      if (!id || !contentHash || !storagePath || !originalName) {
        throw new Error(`Malformed reference asset row: ${line}`);
      }
      return {
        id,
        contentHash,
        mimeType: mimeType ?? "",
        storagePath,
        originalName,
      };
    });
  if (rows.length !== REFERENCE_ASSETS.length) {
    throw new Error(
      `Expected ${REFERENCE_ASSETS.length} committed reference assets for ${SHARE_TOKEN}, found ${rows.length} — run the real seed (holo seed:e2e --reset --json) first`,
    );
  }
  return rows;
}

/** Resolve an asset row's real filesystem path against the real blob root. */
export function blobPathFor(row: ReferenceAssetRow): string {
  return path.isAbsolute(row.storagePath)
    ? row.storagePath
    : path.resolve(resolveBlobRoot(), row.storagePath);
}

/** Advisory lock shared by every sprint fixture applier. */
const FIXTURE_LOCK = 918273645;

/**
 * Re-apply the seed-canonical reference body to the reference document as one
 * advisory-locked transaction through real Postgres. The WEB-004
 * milliseconds-window precedent: the nonprod database is shared with sibling
 * suites that rewrite document 12's content, so body-sensitive scenarios
 * re-apply immediately before reading origin truth. Idempotent.
 */
export function restoreReferenceBody(): void {
  const rows = referenceAssetRows();
  const body = referenceFiguresBody(rows.map((row) => row.id));
  const statement = `UPDATE documents SET content = '${body.replace(/'/g, "''")}'
     WHERE share_token = '${SHARE_TOKEN}'`;
  psql(resolveDatabaseUrl(), [
    "--set",
    "ON_ERROR_STOP=1",
    "--command",
    `BEGIN;\nSELECT pg_advisory_xact_lock(${FIXTURE_LOCK});\n${statement};\nCOMMIT;`,
  ]);
}

// ── Origin truth: the live figure manifest ──────────────────────────────────

export type ReferenceFigure = {
  alt: string;
  src: string;
  /** Absolute http(s) source (the origin's own asset route on a healthy seed). */
  absolute: boolean;
  /** Host of an absolute source (empty for document-local sources). */
  host: string;
};

export type ReferenceManifest = {
  figures: ReferenceFigure[];
  /** Document-local sources whose text is a canonical-uuid file-object id —
   * exactly the ids the token-scoped asset route can serve. */
  localAssetIds: string[];
  /** Absolute sources pointing at a host other than the live origin — zero on
   * the seed-canonical body; non-zero means a sibling corpus body (the known
   * doc-12 fixture race) is in place. */
  foreignAbsoluteCount: number;
};

const MARKDOWN_IMAGE_RE = /!\[([^\]]*)\]\(([^)\s]+)(?:\s+"([^"]*)")?\)/g;
const UUID_ID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/**
 * Read the reference document's live figure manifest from the REAL origin's
 * content-negotiated JSON branch. Returns null when the origin is
 * unreachable or not a 200 — callers assert on that (the disconnected-start
 * negative control fails right here), rather than this helper throwing.
 */
export async function readReferenceManifest(
  request: APIRequestContext,
): Promise<ReferenceManifest | null> {
  let payload: { content?: unknown };
  try {
    const response = await request.get(
      `${resolveOriginBaseUrl()}/article/${SHARE_TOKEN}`,
      { headers: { Accept: "application/json" }, timeout: 15_000 },
    );
    if (response.status() !== 200) return null;
    payload = (await response.json()) as { content?: unknown };
  } catch {
    return null;
  }
  if (typeof payload.content !== "string") return null;

  const originHost = new URL(resolveOriginBaseUrl()).host;
  const figures: ReferenceFigure[] = [
    ...payload.content.matchAll(MARKDOWN_IMAGE_RE),
  ].map((match) => {
    const src = match[2] ?? "";
    const absolute = /^https?:\/\//.test(src);
    return {
      alt: match[1] ?? "",
      src,
      absolute,
      host: absolute
        ? (() => {
            try {
              return new URL(src).host;
            } catch {
              return "";
            }
          })()
        : "",
    };
  });
  return {
    figures,
    localAssetIds: figures
      .filter((figure) => !figure.absolute && UUID_ID_RE.test(figure.src))
      .map((figure) => figure.src),
    foreignAbsoluteCount: figures.filter(
      (figure) => figure.absolute && figure.host !== originHost,
    ).length,
  };
}

/** The named remedy a healthy-shape violation carries (doc-12 fixture race). */
export const HEALTHY_SHAPE_REMEDY =
  "document 12 does not carry the seed-canonical reference body (five figures, three local assets, origin-hosted absolute figures only) — the doc-12 fixture race from the sibling golden/public-reader corpora; re-run the real seed (holo seed:e2e --reset --json) or wait for FIX-SUITE-DB-HYGIENE (tt-038)";

// ── Real blob mutation window (fixture missing_blob_state) ──────────────────

/**
 * Cross-project + cross-spec mutex for the one physical fixture mutation.
 * Chromium and webkit run concurrently, and sibling suites (WEB-006 AC-4,
 * DESIGN-002 AC-3) rename real blobs too, so the mutation window is
 * serialized: the WEB-006 shared lock first (the one sibling mutex that
 * exists), then this suite's own lock — a fixed global order with no cycle.
 * This serializes fixture access only; it changes no assertion.
 */
export async function withBlobMutationMutex<T>(
  fn: () => Promise<T>,
): Promise<T> {
  const locks = [
    path.join(REPO_ROOT, ".tmp", "WEB-006-blob-mutex.lock"),
    path.join(REPO_ROOT, ".tmp", "reference-flow-blob-mutex.lock"),
  ];
  const deadline = Date.now() + 120_000;
  for (;;) {
    const acquired: string[] = [];
    let busy = false;
    for (const lock of locks) {
      try {
        mkdirSync(lock);
        acquired.push(lock);
      } catch {
        busy = true;
        break;
      }
    }
    if (!busy) break;
    for (const lock of acquired) rmSync(lock, { recursive: true, force: true });
    if (Date.now() > deadline) {
      throw new Error("timed out waiting for the reference-flow blob mutex");
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  try {
    return await fn();
  } finally {
    for (const lock of locks) rmSync(lock, { recursive: true, force: true });
  }
}

// ── In-page observation helpers ─────────────────────────────────────────────

/**
 * Scroll through the whole document so `loading="lazy"` figures request their
 * bytes, then let in-flight requests settle (sibling-spec helper shape).
 */
export async function scrollThroughDocument(page: Page): Promise<void> {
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

/** Wait until every inline figure image has settled (loaded or errored). */
export async function waitForInlineImagesSettled(
  page: Page,
  expectedCount: number,
): Promise<void> {
  const deadline = Date.now() + 30_000;
  for (;;) {
    const settled = await page.locator(INLINE_IMG_SELECTOR).evaluateAll(
      // Playwright serializes only the function body: the expected count
      // must cross as an explicit arg, never as an outer-scope closure
      // variable (a closure reference throws ReferenceError in-page).
      (elements, count) =>
        elements.length === count &&
        elements.every((element) => (element as HTMLImageElement).complete),
      expectedCount,
    );
    if (settled) return;
    if (Date.now() > deadline) {
      throw new Error(
        `inline figure images did not settle to ${expectedCount} complete elements in time`,
      );
    }
    await page.waitForTimeout(250);
  }
}

export type InlineImageState = {
  index: number;
  loaded: boolean;
  naturalWidth: number;
  naturalHeight: number;
  ratioDelta: number;
  objectFit: string;
  unavailableContent: string;
  figureX: number;
  figureRight: number;
  figureWidth: number;
  figureTop: number;
  figureBottom: number;
  articleX: number;
  articleRight: number;
  articleTop: number;
  articleBottom: number;
  caption: string | null;
};

/**
 * Measure every inline figure image and its figure box against the reader's
 * article bounds in one page pass (page.evaluate serializes only the function
 * body, so this is one self-contained collector).
 */
export async function collectInlineImageStates(
  page: Page,
): Promise<InlineImageState[]> {
  return page.locator(INLINE_IMG_SELECTOR).evaluateAll((elements) => {
    const article = document.querySelector("article");
    const articleBox = article?.getBoundingClientRect();
    return elements.map((element, index) => {
      const img = element as HTMLImageElement;
      const natural = img.naturalWidth / Math.max(img.naturalHeight, 1);
      const box = img.getBoundingClientRect();
      const displayed = box.width / Math.max(box.height, 1);
      const figureBox = img.closest("figure")?.getBoundingClientRect();
      return {
        index,
        loaded: img.complete && img.naturalWidth > 0,
        naturalWidth: img.naturalWidth,
        naturalHeight: img.naturalHeight,
        ratioDelta: Math.abs(natural - displayed),
        objectFit: getComputedStyle(img).objectFit,
        unavailableContent: getComputedStyle(img, "::after").content,
        figureX: figureBox?.x ?? Number.NaN,
        figureRight: figureBox ? figureBox.x + figureBox.width : Number.NaN,
        figureWidth: figureBox?.width ?? Number.NaN,
        figureTop: figureBox?.y ?? Number.NaN,
        figureBottom: figureBox ? figureBox.y + figureBox.height : Number.NaN,
        articleX: articleBox?.x ?? Number.NaN,
        articleRight: articleBox ? articleBox.x + articleBox.width : Number.NaN,
        articleTop: articleBox?.y ?? Number.NaN,
        articleBottom: articleBox
          ? articleBox.y + articleBox.height
          : Number.NaN,
        caption:
          img
            .closest("figure")
            ?.querySelector("figcaption")
            ?.textContent?.trim() ?? null,
      };
    });
  });
}
