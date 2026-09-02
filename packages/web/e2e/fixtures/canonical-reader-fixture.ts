import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import type { Page } from "@playwright/test";

/**
 * FIX-SUITE-DB-HYGIENE — the canonical doc-12 fixture contract, shared by
 * every `share-e2e-figures` reading suite.
 *
 * OWNERSHIP: the canonical content of the sprint's seeded public documents is
 * owned by the repository seed entrypoint (`holo seed:e2e --reset --json`,
 * harness gate 3 of `pnpm e2e:web`). Suites are READERS of that content —
 * none of them may rewrite document 12's body or its document_assets rows to
 * a private variant (the pre-hygiene golden/page specs each installed their
 * own five-figure body and never restored it, so the two browser projects
 * raced divergent bodies into each other's assertions).
 *
 * What this module gives the suites instead:
 *
 *   - `artifactDir(suite)` — a run-artifact directory under the repo's
 *     UNTRACKED `.tmp/e2e-web/run-artifacts/<suite>/` tree. Run-scoped
 *     captures never land under tracked evidence directories again (they used
 *     to default into the tracked `.tmp/WEB-005/…` evidence tree), and they
 *     never dirty `git status` (the root `.gitignore` ignores `.tmp/`).
 *
 *   - `requireCanonicalFiguresFixture(options)` — a fail-closed verification
 *     that the seed actually produced the canonical figures document: the row
 *     exists, it owns exactly `expectedAssetCount` document_assets rows, and
 *     its body carries exactly `expectedImageNodes` markdown image nodes and
 *     `expectedWideMarkers` `#wide` markers. Any mismatch names the remedy
 *     (run the harness seed) instead of letting a suite test a private or
 *     drifted body. It snapshots the body's md5 digest so the suite can prove
 *     the shared database stayed canonical for the duration of every test.
 *
 *   - `restoreCanonicalDocumentBody(snapshot)` — the afterEach half of the
 *     contract: re-read the digest and, if anything drifted the shared row
 *     mid-test, restore the snapshotted canonical bytes byte-exact (the body
 *     is round-tripped through base64 so psql cannot mangle whitespace) and
 *     verify the restore by digest. A drift that cannot be restored fails the
 *     hook with a named error — a divergent writer is a real defect, never
 *     something to paper over.
 *
 *   - `withBlobMutex(fn)` — the one cross-project, cross-suite mutex around
 *     every SHORT physical blob mutation window and the assertions that must
 *     observe the mutated state (DESIGN-002 AC-3's rename, WEB-006 AC-4's
 *     move, the fast byte-integrity windows). Chromium and webkit run suites
 *     concurrently; the atomic directory creation serializes fixture access
 *     — it changes no assertion. FIX-E2E-MUTEX: it never wraps a long
 *     page-level section (page open / scroll / image-settle) — those run
 *     outside the mutex and tolerate a concurrent sanctioned window through
 *     `settleReaderImagesLoaded`. The lock lives in the untracked
 *     `.tmp/e2e-web/` tree; the holder records its pid so waiters can steal
 *     a dead holder's stale lock, and the harness sweeps the locks directory
 *     at run start and on every terminal path.
 *   - `settleReaderImagesLoaded` / `probeAndHealReaderImages` — the
 *     window-tolerance half of that policy: page tests poll inline reader
 *     images to decoded and heal transient window-overlap failures by
 *     cache-busted re-request instead of serializing whole pages behind the
 *     mutex.
 *
 * Nothing here mocks Postgres, the origin, or the Worker: every check runs
 * real psql against the real database selected by DATABASE_URL.
 */

/**
 * Absolute repo root (this file sits at packages/web/e2e/fixtures → e2e →
 * web → packages → repo root: FOUR levels up). FIX-E2E-MUTEX: this used to
 * resolve one level short (packages/), which silently landed the blob-mutex
 * lock directory and every default run-artifact tree under
 * `packages/.tmp/e2e-web/` — outside the harness-owned `<repo>/.tmp/e2e-web`
 * cleanup contract, so a hard-killed run's stale lock poisoned subsequent
 * runs (REGATE R2). The harness sweeps `<repo>/.tmp/e2e-web/locks` on every
 * terminal path AND at run start; this constant must keep resolving there.
 */
export const REPO_ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
  "..",
  "..",
  "..",
);

const DEFAULT_DATABASE_URL = "postgres://127.0.0.1:5432/holocron_nonprod";

/**
 * The fixture MUST hit the nonprod namespace the origin serves. An ambient
 * DATABASE_URL pointed anywhere else would silently read the wrong database
 * while the Worker read the right one — so any ambient value that does not
 * name `holocron_nonprod` is ignored (same guard as every sibling spec).
 */
export function readerDatabaseUrl(): string {
  const configured = process.env.DATABASE_URL;
  if (!configured || configured.trim().length === 0) {
    return DEFAULT_DATABASE_URL;
  }
  return configured.includes("/holocron_nonprod")
    ? configured
    : DEFAULT_DATABASE_URL;
}

/**
 * Run-scoped artifact directory for one suite. Default: the UNTRACKED
 * `<repoRoot>/.tmp/e2e-web/run-artifacts/<suite>/` tree (root `.gitignore`
 * ignores `.tmp/`), so run captures never collide with tracked evidence
 * directories and never dirty the worktree. An explicit E2E_ARTIFACT_DIR is
 * still honored, resolved against the repo root.
 */
export function artifactDir(suite: string): string {
  const configured = process.env.E2E_ARTIFACT_DIR;
  const dir = configured
    ? path.resolve(REPO_ROOT, configured)
    : path.join(REPO_ROOT, ".tmp", "e2e-web", "run-artifacts", suite);
  mkdirSync(dir, { recursive: true });
  return dir;
}

function psql(databaseUrl: string, args: string[]): string {
  return execFileSync("psql", [databaseUrl, ...args], { encoding: "utf8" });
}

/** md5(content) computed database-side — the cheapest drift probe there is. */
function documentDigest(token: string): string {
  const digest = psql(readerDatabaseUrl(), [
    "--tuples-only",
    "--no-align",
    "--command",
    `SELECT md5(content) FROM documents WHERE share_token = '${token}'`,
  ]).trim();
  if (!/^[0-9a-f]{32}$/.test(digest)) {
    throw new Error(
      `canonical fixture: no document row for share_token '${token}' in real Postgres — ` +
        "run the repository seed entrypoint first (the e2e-web harness seeds it: `pnpm e2e:web`)",
    );
  }
  return digest;
}

/** The document body, byte-exact, round-tripped through base64 so psql's
 * unaligned output cannot mangle newlines or trailing whitespace. */
function documentBodyBase64(token: string): string {
  const wrapped = psql(readerDatabaseUrl(), [
    "--tuples-only",
    "--no-align",
    "--command",
    `SELECT encode(convert_to(content, 'UTF8'), 'base64') FROM documents WHERE share_token = '${token}'`,
  ]);
  return wrapped.replace(/\s+/g, "");
}

/** Escape a body for one psql --command literal (standard_conforming_strings
 * is on, so only single quotes need doubling). */
function sqlLiteral(text: string): string {
  return `'${text.replace(/'/g, "''")}'`;
}

function countOccurrences(haystack: string, needle: string): number {
  if (needle.length === 0) return 0;
  return haystack.split(needle).length - 1;
}

/** The verified canonical snapshot one suite holds for its run. */
export type CanonicalDocumentSnapshot = {
  token: string;
  /** md5 of the canonical body, computed database-side. */
  digest: string;
  /** The canonical body bytes, base64 (no whitespace). */
  bodyBase64: string;
  /** The decoded body — suites may derive expectations from it, never from a
   * private reconstruction of the seed content. */
  body: string;
};

/**
 * Verify the canonical figures fixture and snapshot it. Fail-closed on every
 * shape violation, each with the seed remedy — a suite must never grade a
 * private, drifted, or half-seeded body.
 */
export function requireCanonicalFiguresFixture(options: {
  token: string;
  expectedImageNodes: number;
  expectedWideMarkers: number;
  expectedAssetCount: number;
}): CanonicalDocumentSnapshot {
  const { token, expectedImageNodes, expectedWideMarkers, expectedAssetCount } =
    options;
  const databaseUrl = readerDatabaseUrl();

  const assetCount = Number(
    psql(databaseUrl, [
      "--tuples-only",
      "--no-align",
      "--command",
      `SELECT count(*) FROM document_assets a
       JOIN documents d ON d.id::text = a.document_id
       WHERE d.share_token = '${token}'`,
    ]).trim(),
  );
  if (assetCount !== expectedAssetCount) {
    throw new Error(
      `canonical fixture: share_token '${token}' owns ${assetCount} document_assets rows, expected ${expectedAssetCount} — ` +
        "run the repository seed entrypoint first (the e2e-web harness seeds it: `pnpm e2e:web`)",
    );
  }

  const bodyBase64 = documentBodyBase64(token);
  const body = Buffer.from(bodyBase64, "base64").toString("utf8");
  const imageNodes = countOccurrences(body, "![");
  const wideMarkers = countOccurrences(body, "#wide");
  if (
    imageNodes !== expectedImageNodes ||
    wideMarkers !== expectedWideMarkers
  ) {
    throw new Error(
      `canonical fixture: share_token '${token}' body carries ${imageNodes} image nodes / ${wideMarkers} #wide markers, ` +
        `expected ${expectedImageNodes} / ${expectedWideMarkers} — the canonical figures body is the seed's own ` +
        "(holo seed:e2e --reset); rerun the e2e-web harness instead of rewriting the shared document",
    );
  }

  return { token, digest: documentDigest(token), bodyBase64, body };
}

/**
 * afterEach contract: the shared document must still carry the canonical
 * bytes. On drift (an out-of-repo writer), restore the snapshotted body
 * byte-exact and verify the restore by digest; a drift that cannot be
 * restored throws — never silently absorbed.
 */
export function restoreCanonicalDocumentBody(
  snapshot: CanonicalDocumentSnapshot,
): { drifted: boolean; restored: boolean } {
  const current = documentDigest(snapshot.token);
  if (current === snapshot.digest) {
    return { drifted: false, restored: false };
  }
  psql(readerDatabaseUrl(), [
    "--set",
    "ON_ERROR_STOP=1",
    "--command",
    `UPDATE documents SET content = (convert_from(decode(${sqlLiteral(
      snapshot.bodyBase64,
    )}, 'base64'), 'UTF8')) WHERE share_token = '${snapshot.token}'`,
  ]);
  const after = documentDigest(snapshot.token);
  if (after !== snapshot.digest) {
    throw new Error(
      `canonical fixture: share_token '${snapshot.token}' drifted mid-test and the byte-exact restore failed ` +
        `(expected md5 ${snapshot.digest}, observed ${after}) — another writer is mutating the shared document`,
    );
  }
  return { drifted: true, restored: true };
}

const BLOB_MUTEX_DIR = path.join(
  REPO_ROOT,
  ".tmp",
  "e2e-web",
  "locks",
  "blob-mutex",
);
const BLOB_MUTEX_OWNER_FILE = path.join(BLOB_MUTEX_DIR, "owner.json");

/** Process-liveness probe for the mutex owner record (same host, loopback
 * run): true when the recorded holder pid is still alive. A dead holder's
 * lock is stale and may be stolen — a hard-SIGKILLed Playwright worker can
 * never run its own `finally` cleanup, so waiters must be able to recover
 * without waiting out the full timeout (REGATE R2). */
function ownerPidAlive(pid: number): boolean {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

function readStaleOwner(): { pid: number } | null {
  try {
    const parsed = JSON.parse(readFileSync(BLOB_MUTEX_OWNER_FILE, "utf8")) as {
      pid?: number;
    };
    return typeof parsed.pid === "number" ? { pid: parsed.pid } : null;
  } catch {
    // No owner record yet (the holder writes it immediately after acquiring,
    // but a waiter can observe the bare directory for one poll tick) — treat
    // as alive and keep waiting.
    return null;
  }
}

/**
 * Cross-project mutex — the FIX-E2E-MUTEX policy narrows its scope to SHORT
 * blob rename/restore mutation windows and the assertions that must observe
 * the mutated state (DESIGN-002 AC-3, WEB-006 AC-4) plus the fast byte-
 * integrity windows (WEB-006 AC-1/2/3, FIX-ASSET-ID-GUARD). It must NEVER
 * wrap a long page-level section (page open, scroll, image-settle waits):
 * REGATE R1 measured 20-31s per held section under parallel load, so mutex
 * wait alone exceeded the 30s per-test budget for every queued test. Page
 * tests stay OUTSIDE the mutex and tolerate a concurrent sanctioned window
 * through `settleReaderImagesLoaded` (heal + re-request) instead.
 *
 * Self-healing (REGATE R2): the holder records its pid in owner.json; a
 * waiter that finds the lock held by a DEAD pid removes the stale directory
 * and acquires it — a hard-killed holder can no longer wedge the suite for
 * the rest of the run. The harness additionally sweeps the whole locks
 * directory at run start (while it holds the exclusive nonprod DB lock, so
 * no sanctioned concurrent holder exists) and on every terminal path.
 */
export async function withBlobMutex<T>(fn: () => Promise<T>): Promise<T> {
  const deadline = Date.now() + 120_000;
  const waitStartedAt = Date.now();
  mkdirSync(path.dirname(BLOB_MUTEX_DIR), { recursive: true });
  for (;;) {
    try {
      mkdirSync(BLOB_MUTEX_DIR);
      break;
    } catch {
      // Stale-holder recovery: when the recorded owner pid is dead, the lock
      // cannot be released by its holder anymore — remove and re-acquire.
      const owner = readStaleOwner();
      if (owner && !ownerPidAlive(owner.pid)) {
        console.warn(
          `[blob-mutex] stealing stale lock held by dead pid ${owner.pid}`,
        );
        rmSync(BLOB_MUTEX_DIR, { recursive: true, force: true });
        continue;
      }
      if (Date.now() > deadline) {
        throw new Error("timed out waiting for the shared e2e blob mutex");
      }
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
  }
  const waitedMs = Date.now() - waitStartedAt;
  if (waitedMs >= 250) {
    console.warn(
      `[blob-mutex] waited ${waitedMs}ms for the shared e2e blob mutex (budget: well under the 30s per-test timeout)`,
    );
  }
  try {
    writeFileSync(
      BLOB_MUTEX_OWNER_FILE,
      `${JSON.stringify({ pid: process.pid, born: waitStartedAt })}\n`,
    );
    return await fn();
  } finally {
    rmSync(BLOB_MUTEX_DIR, { recursive: true, force: true });
  }
}

export type ReaderImageProbe = {
  /** Selected inline reader images. */
  total: number;
  /** Decoded images (complete with real intrinsic bytes). */
  loaded: number;
  /** Complete-but-undecodable images (failed request, e.g. mid-window). */
  broken: number;
  /** Broken images this probe re-requested through a cache-busted URL. */
  healed: number;
};

/**
 * In-page probe+heal body — pass DIRECTLY to page.evaluate (Playwright
 * serializes only the function body, so it must stay closure-free).
 *
 * Counts the selected reader images and heals the broken ones: a page test
 * that overlaps a sanctioned blob-mutation window sees that window's
 * transient missing-blob response. The window itself restores the blob and
 * rewarm-fixes the Worker's public 60s cache INSIDE the mutex, so a
 * cache-busted re-request after the window serves real bytes again. The
 * retry URL is query-busted (bounded, throttled to 1/s per image) so neither
 * the browser's HTTP cache nor a per-URL Worker cache entry for the transient
 * 404 can serve the retry. Images that never recover stay broken — the
 * caller's assertion then fails on real evidence, never absorbed.
 */
export function probeAndHealReaderImages(spec: {
  selector: string;
  /** Optional subset: "local" = document-token asset route, "absolute" =
   * absolute http(s) src (the origin-route figures). Default: all matches. */
  scope?: "local" | "absolute";
  /** Share token for scope "local". */
  token?: string;
}): ReaderImageProbe {
  const images = [
    ...document.querySelectorAll(spec.selector),
  ] as HTMLImageElement[];
  const selected = images.filter((img) => {
    const src = img.getAttribute("src") ?? "";
    if (spec.scope === "local") {
      return src.includes(`/d/${spec.token}/assets/`);
    }
    if (spec.scope === "absolute") return /^https?:\/\//.test(src);
    return true;
  });
  const now = Date.now();
  let healed = 0;
  for (const img of selected) {
    if (!(img.complete && img.naturalWidth === 0)) continue;
    if (now - Number(img.dataset.blobRetryAt ?? "0") < 1000) continue;
    const original =
      img.dataset.blobOriginalSrc ?? img.getAttribute("src") ?? "";
    if (!original || original.startsWith("data:")) continue;
    img.dataset.blobOriginalSrc = original;
    const attempt = Number(img.dataset.blobRetryAttempt ?? "0") + 1;
    img.dataset.blobRetryAttempt = String(attempt);
    img.dataset.blobRetryAt = String(now);
    img.src = `${original}${original.includes("?") ? "&" : "?"}blob-window-retry=${attempt}`;
    healed += 1;
  }
  return {
    total: selected.length,
    loaded: selected.filter((img) => img.complete && img.naturalWidth > 0)
      .length,
    broken: selected.filter((img) => img.complete && img.naturalWidth === 0)
      .length,
    healed,
  };
}

/**
 * Settle every selected reader image to decoded, tolerating sanctioned
 * blob-mutation windows via probeAndHealReaderImages. Polls until all
 * selected images decoded; on deadline returns the final probe so the
 * caller's assertion fails on the observed state. Replaces the old pattern
 * of holding the blob mutex across the whole page lifecycle (REGATE R1).
 */
export async function settleReaderImagesLoaded(
  page: Page,
  spec: {
    selector: string;
    scope?: "local" | "absolute";
    token?: string;
  },
  timeoutMs = 20_000,
): Promise<ReaderImageProbe> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const probe = await page.evaluate(probeAndHealReaderImages, spec);
    // Nothing selected → nothing to settle (e.g. the plain document carries
    // zero figures). Matches the previous expect(...).toPass semantics, which
    // passed immediately on an empty selection; spinning to the deadline here
    // would burn the per-test budget for tests that have no images at all.
    if (probe.total === 0) return probe;
    if (probe.loaded === probe.total) return probe;
    if (Date.now() > deadline) return probe;
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
}

/**
 * Overwrite any missing-blob 404 the Worker's public 60s cache may have
 * captured during a rename/move window: GET the asset through the Worker
 * route until it serves 200 again (a fresh 200 is what cache.put stores), so
 * the window cannot poison byte-sensitive readers after the blob is restored.
 * Throws when the asset does not recover — a real serving failure.
 */
export async function rewarmAssetRouteCache(options: {
  workerBaseUrl: string;
  token: string;
  fileObjectId: string;
  timeoutMs?: number;
}): Promise<number> {
  const { workerBaseUrl, token, fileObjectId, timeoutMs = 20_000 } = options;
  const url = `${workerBaseUrl.replace(/\/+$/, "")}/d/${token}/assets/${fileObjectId}`;
  const deadline = Date.now() + timeoutMs;
  let lastStatus = 0;
  for (;;) {
    try {
      const response = await fetch(url, {
        signal: AbortSignal.timeout(10_000),
      });
      await response.body?.cancel();
      lastStatus = response.status;
      if (response.status === 200) return 200;
    } catch {
      // Network hiccup — keep polling until the deadline.
    }
    if (Date.now() > deadline) {
      throw new Error(
        `asset route did not recover after the blob was restored (last status ${lastStatus} for ${url})`,
      );
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
}

/** sha256 hex of a file's bytes (used to map committed fixture PNGs to the
 * seed's content-hash-keyed file_objects rows). */
export function sha256File(file: string): string {
  return createHash("sha256").update(readFileSync(file)).digest("hex");
}
