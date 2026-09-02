import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import type { APIRequestContext, Page } from "@playwright/test";

import {
  type CanonicalDocumentSnapshot,
  requireCanonicalFiguresFixture,
  restoreCanonicalDocumentBody,
} from "./canonical-reader-fixture";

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
 * The reference document's shape, and the body contract every scenario
 * builds on (FIX-WEB010-SUITE-HYGIENE, REGATE-R3 W1):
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
 *   - This module is a READER of the canonical seed body, never a writer:
 *     FIX-SUITE-DB-HYGIENE (tt-038) landed the canonical doc-12 fixture
 *     contract (canonical-reader-fixture.ts), and golden/public-reader
 *     snapshot the seed body and restore it byte-exact on drift. Rewriting
 *     the shared row with a private reconstruction of the reference body
 *     tripped those byte-exact snapshot/restore contracts (the REGATE-R3
 *     W1 "another writer is mutating the shared document" war), so the
 *     body-sensitive helpers below now hold the SAME canonical snapshot and
 *     heal through the SAME byte-exact restore: restoreReferenceBody()
 *     restores the snapshotted seed bytes and is a verified no-op while the
 *     digest matches. The healthy-shape probe below still fails with a
 *     named remedy when the row does not carry the seed-canonical shape.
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

// ── The canonical reference body (read + byte-exact restore, never written) ─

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

/**
 * The verified canonical snapshot of the reference document, taken once per
 * Playwright worker on first use (fail-closed on every shape violation, with
 * the seed remedy): the row exists, it owns exactly 3 document_assets rows,
 * and its body carries exactly 5 markdown image nodes and 1 `#wide` marker —
 * the same verification every canonical reading suite runs.
 */
let canonicalReferenceSnapshot: CanonicalDocumentSnapshot | null = null;

function referenceSnapshot(): CanonicalDocumentSnapshot {
  if (!canonicalReferenceSnapshot) {
    canonicalReferenceSnapshot = requireCanonicalFiguresFixture({
      token: SHARE_TOKEN,
      expectedImageNodes: 5,
      expectedWideMarkers: 1,
      expectedAssetCount: 3,
    });
  }
  return canonicalReferenceSnapshot;
}

/**
 * Byte-exact integrity contract for the shared reference row (the canonical
 * fixture's own drift/restore protocol, REGATE-R3 W1): while the row still
 * carries the snapshotted seed bytes this is a verified no-op — it never
 * rewrites the shared document with a private reconstruction, so the
 * canonical suites' byte-exact snapshot/restore contracts observe byte-
 * identical row content across this suite's whole run. When a drift IS
 * detected, the snapshotted seed bytes are restored byte-exact (round-tripped
 * through base64 so psql cannot mangle whitespace) and the restore is
 * verified by digest; a restore that cannot converge throws a named error —
 * a divergent writer is a real defect, never absorbed.
 */
export function restoreReferenceBody(): void {
  const verdict = restoreCanonicalDocumentBody(referenceSnapshot());
  if (verdict.drifted) {
    console.log(
      `WEB-010 fixture integrity: canonical body of ${SHARE_TOKEN} drifted mid-run and was restored byte-exact from the canonical snapshot`,
    );
  }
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

/** The named remedy a healthy-shape violation carries (FIX-SUITE-DB-HYGIENE
 * contract: suites read the seed body and never rewrite it). */
export const HEALTHY_SHAPE_REMEDY =
  "document 12 does not carry the seed-canonical reference body (five figures, three local assets, absolute figures on the live origin host only) — the shared row is owned by the repository seed (FIX-SUITE-DB-HYGIENE); re-run the real seed (pnpm e2e:web, which seeds via `holo seed:e2e --reset --json` with HOLO_E2E_ORIGIN_BASE_URL=E2E_ORIGIN_URL) instead of rewriting the shared document";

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
