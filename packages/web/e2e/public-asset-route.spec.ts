import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readFileSync, renameSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { type APIRequestContext, expect, test } from "@playwright/test";

import {
  readerDatabaseUrl,
  rewarmAssetRouteCache,
  withBlobMutex,
} from "./fixtures/canonical-reader-fixture";

/**
 * WEB-006 — Public asset Route Handler at `/d/[token]/assets/[id]`.
 *
 * These specs exercise the REAL edge surface: the built vinext Worker
 * answering `/d/<token>/assets/<id>`, which proxies the real Hono origin
 * route (`/article/:shareToken/assets/:fileObjectId`) over the CF Access
 * boundary (`lib/env.server.ts`), backed by real non-production Postgres and
 * the real blob filesystem. Nothing here mocks a response, stubs the origin,
 * or fabricates bytes: every hash comparison runs the actual streamed body
 * against the actual blob file the database row points at.
 *
 * Scenario contracts: SC-WEB-006-1 .. SC-WEB-006-4 in the task file
 * `.spec/prds/web-client/tasks/sprint-01-a-shared-document-renders-every-
 * figure-it-carries/WEB-006-public-asset-route-handler-at-d-token-assets-id.md`.
 *
 * Environment (defaults match the sprint's cold-boot harness):
 * - E2E_BASE_URL     built Worker base, default http://127.0.0.1:8788
 * - E2E_ORIGIN_URL   real Hono origin base, default http://127.0.0.1:4111
 * - E2E_BLOB_ROOT    real blob filesystem root (fallback: HOLO_BLOB_HOST_PATH,
 *                    then <repo root>/.tmp/holocron-blobs — the platform
 *                    origin's defaultBlobRoot when booted from the repo root)
 * - DATABASE_URL     real non-production Postgres, for the seeded asset rows
 *
 * FIX-ASSET-ID-GUARD harness additions (only the hostile-id test below needs
 * them; the test fails closed with a named remedy when they are absent —
 * a zero-origin-request claim is never fabricated):
 * - E2E_ORIGIN_WIRE_URL   base of the Worker→origin wire capture
 *                         (e2e/fixtures/origin-wire-capture.mjs) the Worker's
 *                         ORIGIN_BASE_URL points at
 * - E2E_ORIGIN_WIRE_LOG   the capture's run-scoped JSONL (request lines)
 * - E2E_ORIGIN_REQUEST_LOG the origin's HOLO_ORIGIN_REQUEST_LOG JSONL
 *                         (packages/platform/src/http/origin-request-log.ts);
 *                         records the /article/:shareToken route only, so it
 *                         corroborates the article-route window while the
 *                         wire capture is the asset-request authority
 */

const SHARE_TOKEN = "share-e2e-figures";
const OTHER_TOKEN = "share-e2e-plain";
const WORKER_BASE = (
  process.env.E2E_BASE_URL ?? "http://127.0.0.1:8788"
).replace(/\/+$/, "");
const ORIGIN_BASE = (
  process.env.E2E_ORIGIN_URL ?? "http://127.0.0.1:4111"
).replace(/\/+$/, "");

const CACHE_CONTROL = "public, max-age=60, s-maxage=60";
const CDN_CACHE_CONTROL = "max-age=60";
const SHA256_RE = /^[a-f0-9]{64}$/;

/** Absolute path of the repo root (packages/web/e2e → web → packages → repo
 * root: FIX-E2E-MUTEX aligns this with the fixture's four-level resolution —
 * the old three-level form resolved to packages/ and pointed the blob-root
 * fallback outside the repo). */
const REPO_ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
  "..",
  "..",
  "..",
);

type SeededAsset = {
  id: string;
  contentHash: string;
  mimeType: string;
  storagePath: string;
};

function sha256(bytes: Buffer): string {
  return createHash("sha256").update(bytes).digest("hex");
}

/** The real non-production database URL is mandatory: the fixture rows are
 * read from live Postgres, never hardcoded. Uses the shared nonprod-guarded
 * resolution (FIX-SUITE-DB-HYGIENE: an ambient DATABASE_URL that does not
 * name holocron_nonprod is ignored, so a suite can never read the wrong
 * database while the Worker reads the right one). */
function databaseUrl(): string {
  return readerDatabaseUrl();
}

/** Read the seeded document_assets rows (token + is_public join) from real
 * Postgres — the same ownership join the origin route enforces. */
function seededAssets(token: string): SeededAsset[] {
  const rows = execFileSync(
    "psql",
    [
      databaseUrl(),
      "--tuples-only",
      "--no-align",
      "--field-separator",
      "\t",
      "--command",
      `SELECT a.file_object_id, f.content_hash, coalesce(f.mime_type, ''), coalesce(f.storage_path, '')
       FROM document_assets a
       JOIN documents d ON d.id::text = a.document_id
       JOIN file_objects f ON f.id::text = a.file_object_id
       WHERE d.share_token = '${token}'
         AND d.is_public = true
       ORDER BY a.created_at, f.id`,
    ],
    { encoding: "utf8" },
  )
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.length > 0)
    .map((line) => {
      const [id, contentHash, mimeType, storagePath] = line.split("\t");
      if (!id || !contentHash || !SHA256_RE.test(contentHash)) {
        throw new Error(`Malformed seeded asset row: ${line}`);
      }
      return {
        id,
        contentHash,
        mimeType: mimeType ?? "",
        storagePath: storagePath ?? "",
      };
    });
  if (rows.length === 0) {
    throw new Error(
      `No document_assets rows for ${token}: the seed fixture is missing`,
    );
  }
  return rows;
}

/** Resolve a seeded asset's real filesystem path through real Postgres'
 * file_objects.storage_path joined against the real blob root. */
function resolveBlobPath(asset: SeededAsset): string {
  // FIX-WEB-E2E-GREEN-SUITE (cycle 2): the blob root must be the ORIGIN's own
  // — the harness sets HOLO_BLOB_ROOT to `<repoRoot>/.tmp/holocron-blobs` on
  // every owned process (origin + seed + Playwright). The old fallback chain
  // stopped at a REPO_ROOT-joined default that resolves one level above the
  // repo root when this spec runs inside a `.kb-run-sprint/worktrees/<task>`
  // checkout (four `..` from e2e/ overshoots into the parent worktrees dir),
  // so AC-4 renamed a STALE sibling blob while the origin read its own — and
  // the origin served 200 (the observed missing_status=200). Honor the
  // harness's HOLO_BLOB_ROOT first (same chain as figure-treatment.spec.ts),
  // then fall back to the REPO_ROOT default for a primary-checkout boot.
  const blobRoot =
    process.env.E2E_BLOB_ROOT ??
    process.env.HOLO_BLOB_HOST_PATH ??
    process.env.HOLO_BLOB_ROOT ??
    path.join(REPO_ROOT, ".tmp", "holocron-blobs");
  const blobPath = path.isAbsolute(asset.storagePath)
    ? asset.storagePath
    : path.resolve(blobRoot, asset.storagePath);
  if (!existsSync(blobPath)) {
    throw new Error(
      `Resolved seeded blob does not exist on the real filesystem: ${blobPath} — ` +
        "provision the fixture blob root before running WEB-006",
    );
  }
  return blobPath;
}

/** Fetch the asset directly from the real Hono origin (the hop the Worker
 * itself performs behind CF Access). */
async function fetchOriginAsset(assetId: string): Promise<Response> {
  return fetch(`${ORIGIN_BASE}/article/${SHARE_TOKEN}/assets/${assetId}`, {
    redirect: "manual",
    signal: AbortSignal.timeout(10_000),
  });
}

/** Worker-side GET of one asset URL. */
function workerGet(
  request: APIRequestContext,
  token: string,
  assetId: string,
): Promise<import("@playwright/test").APIResponse> {
  return request.get(`${WORKER_BASE}/d/${token}/assets/${assetId}`, {
    maxRedirects: 0,
  });
}

/**
 * FIX-E2E-MUTEX: the duplicate local `withBlobMutex` wrapper that used to be
 * defined here (delegating to the shared fixture mutex) is consolidated into
 * the canonical `withBlobMutex` import above — one definition, one policy.
 * Its holds stay SHORT: the byte-integrity windows (AC-1/2/3) and the
 * zero-origin-request window (FIX-ASSET-ID-GUARD, whose wire-log counts are
 * only meaningful when the other project's origin traffic is excluded) are
 * fast network/file operations; AC-4 is the sanctioned rename/restore
 * mutation window whose assertions must observe the mutated state.
 */

// --- FIX-ASSET-ID-GUARD channel plumbing -----------------------------------

/**
 * The two REAL origin-request observation channels for the hostile-id test.
 *
 * Channel W (wire): e2e/fixtures/origin-wire-capture.mjs between the built
 * Worker and the real origin — records every forwarded request line, asset
 * routes included. THE authority for "zero origin asset requests".
 * Channel R (origin request log): the platform's own
 * HOLO_ORIGIN_REQUEST_LOG JSONL — article-route records only; it cannot see
 * asset requests (which is exactly why channel W exists) but proves the
 * article route stayed untouched too.
 *
 * Both are CALIBRATED in the test with known requests before any window is
 * trusted; absent env fails the test with a named remedy instead of
 * asserting a fabricated zero (verify-share-token-boundary.mjs discipline).
 */
const WIRE_LOG = process.env.E2E_ORIGIN_WIRE_LOG ?? "";
const WIRE_URL = (process.env.E2E_ORIGIN_WIRE_URL ?? "").replace(/\/+$/, "");
const ORIGIN_REQUEST_LOG = process.env.E2E_ORIGIN_REQUEST_LOG ?? "";

function requireObservationChannels(): void {
  const missing = [
    ["E2E_ORIGIN_WIRE_URL", WIRE_URL],
    ["E2E_ORIGIN_WIRE_LOG", WIRE_LOG],
    ["E2E_ORIGIN_REQUEST_LOG", ORIGIN_REQUEST_LOG],
  ]
    .filter(([, value]) => value.length === 0)
    .map(([name]) => name);
  if (missing.length > 0) {
    throw new Error(
      `origin-request channels unavailable (${missing.join(", ")}) — boot the ` +
        `wire capture (e2e/fixtures/origin-wire-capture.mjs) between the ` +
        "Worker and the origin and enable the origin request log per the " +
        "harness header; this test will not fabricate a zero",
    );
  }
}

function logFileLength(logPath: string): number {
  try {
    return readFileSync(logPath, "utf8").length;
  } catch {
    return 0;
  }
}

function countLinesSince(
  logPath: string,
  mark: number,
  needle: string,
): number {
  return readFileSync(logPath, "utf8")
    .slice(mark)
    .split("\n")
    .filter((line) => line.includes(needle)).length;
}

test.describe("WEB-006 public asset route", () => {
  test("WEB-006 AC-1: streams seeded asset bytes with the recorded image MIME type and matching content length", async ({
    request,
  }) => {
    // FIX-SUITE-DB-HYGIENE: byte-exactness against the real blob file must
    // never overlap another project's blob-rename/move window.
    await withBlobMutex(async () => {
      await assertSeededAssetStreamsExactBytes(request);
    });
  });

  async function assertSeededAssetStreamsExactBytes(
    request: APIRequestContext,
  ): Promise<void> {
    const asset = seededAssets(SHARE_TOKEN)[0];
    const blobBytes = readFileSync(resolveBlobPath(asset));
    const blobSha = sha256(blobBytes);

    const response = await workerGet(request, SHARE_TOKEN, asset.id);
    expect(
      response.status(),
      "the built Worker answered the seeded asset with 200",
    ).toBe(200);

    const contentType = response.headers()["content-type"] ?? "";
    const headerContentLength = response.headers()["content-length"];
    const body = await response.body();
    const responseSha = sha256(body);

    console.log(
      `WEB-006 AC-1 asset_id=${asset.id} status=${response.status()} content_type="${contentType}" header_content_length=${headerContentLength ?? "absent(chunked)"} body_length=${body.length} response_sha256=${responseSha} blob_sha256=${blobSha}`,
    );

    expect(contentType, "header matches Content-Type:image/*").toMatch(
      /^image\//,
    );
    expect(contentType.split(";")[0]?.trim()).toBe(asset.mimeType);
    // The streamed content length: actual bytes on the wire must be
    // non-empty and byte-exact against the real blob. A stream may be
    // chunked-framed (no header); when the header is emitted it must match.
    expect(body.length, "content_length > 0").toBeGreaterThan(0);
    expect(body.length, "content length matches the real blob").toBe(
      blobBytes.length,
    );
    if (headerContentLength !== undefined) {
      expect(
        Number(headerContentLength),
        "declared Content-Length matches the real blob",
      ).toBe(blobBytes.length);
    }
    expect(responseSha, "response digest is sha256 hex").toMatch(SHA256_RE);
    expect(blobSha, "blob digest is sha256 hex").toMatch(SHA256_RE);
    expect(responseSha, "response.sha256 === blob.sha256").toBe(blobSha);
    // No HTML error page and no placeholder masquerading as the image: the
    // PNG magic bytes must survive the proxy untouched.
    expect(
      body.subarray(0, 4).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47])),
    ).toBe(true);
  }

  test("WEB-006 AC-2: replaces origin no-store with public cache headers and no session-bearing headers", async ({
    request,
  }) => {
    await withBlobMutex(async () => {
      await assertCacheHeaderReplacement(request);
    });
  });

  async function assertCacheHeaderReplacement(
    request: APIRequestContext,
  ): Promise<void> {
    const asset = seededAssets(SHARE_TOKEN)[0];

    // Premise check: the origin really emits no-store for this asset, so the
    // Worker response below proves active replacement, not coincidence.
    const originRes = await fetchOriginAsset(asset.id);
    expect(originRes.status, "origin served the asset").toBe(200);
    const originCacheControl = originRes.headers.get("cache-control") ?? "";
    const originSetCookie = originRes.headers.get("set-cookie");
    await originRes.body?.cancel();
    console.log(
      `WEB-006 AC-2 origin cache-control="${originCacheControl}" origin set-cookie=${originSetCookie === null ? "absent" : "present"}`,
    );
    expect(originCacheControl, "origin emits Cache-Control: no-store").toBe(
      "no-store",
    );

    const response = await workerGet(request, SHARE_TOKEN, asset.id);
    expect(response.status(), "Worker served the asset").toBe(200);
    const headers = response.headers();
    // Consume the streamed body fully — headers are judged on a completed
    // response, and mid-stream disposal is never used against the Worker.
    const warmBody = await response.body();
    expect(warmBody.length, "asset bytes are non-empty").toBeGreaterThan(0);

    const headerNames = Object.keys(headers);
    const sessionBearingCount = headerNames.filter((name) => {
      const lower = name.toLowerCase();
      if (lower === "set-cookie") return true;
      if (
        lower === "vary" &&
        (headers[name] ?? "").toLowerCase().includes("cookie")
      ) {
        return true;
      }
      return false;
    }).length;

    console.log(
      `WEB-006 AC-2 worker cache-control="${headers["cache-control"]}" cdn-cache-control="${headers["cloudflare-cdn-cache-control"]}" header_count=${headerNames.length} session_bearing_count=${sessionBearingCount}`,
    );

    expect(
      headers["cache-control"],
      "route-owned public 60s Cache-Control",
    ).toBe(CACHE_CONTROL);
    expect(
      headers["cloudflare-cdn-cache-control"],
      "route-owned Cloudflare-CDN-Cache-Control",
    ).toBe(CDN_CACHE_CONTROL);
    expect(headerNames.length, "header capture is non-empty").toBeGreaterThan(
      0,
    );
    expect(sessionBearingCount, "session-bearing header count equals 0").toBe(
      0,
    );
  }

  test("WEB-006 AC-3: denies cross-token asset read with no image bytes", async ({
    request,
  }) => {
    // FIX-SUITE-DB-HYGIENE: the byte-exact owning-token companion must never
    // overlap another project's blob-rename/move window.
    await withBlobMutex(async () => {
      await assertCrossTokenDenied(request);
    });
  });

  async function assertCrossTokenDenied(
    request: APIRequestContext,
  ): Promise<void> {
    // The asset belongs to share-e2e-figures; share-e2e-plain is a different
    // valid public token. Ownership must be enforced token-and-asset.
    const asset = seededAssets(SHARE_TOKEN)[0];

    const crossResponse = await workerGet(request, OTHER_TOKEN, asset.id);
    const crossBody = await crossResponse.body();
    const crossSha = sha256(crossBody);
    const crossContentType = crossResponse.headers()["content-type"] ?? "";

    console.log(
      `WEB-006 AC-3 cross_token_status=${crossResponse.status()} cross_token_byte_count=${crossBody.length} cross_token_content_type="${crossContentType}" cross_token_sha256=${crossSha} source_asset_sha256=${asset.contentHash}`,
    );

    expect(crossResponse.status(), "cross-token status equals 404").toBe(404);
    expect(crossBody.length, "cross-token image byte count equals 0").toBe(0);
    expect(
      crossSha,
      "cross-token digest differs from the source asset",
    ).not.toBe(asset.contentHash);
    expect(
      crossContentType.startsWith("image/"),
      "no image content type is returned",
    ).toBe(false);

    // Non-degenerate companion: the same asset under its OWNING token still
    // streams the real bytes — proving the 404 is ownership-driven, not a
    // missing route or absent fixture.
    const ownResponse = await workerGet(request, SHARE_TOKEN, asset.id);
    expect(ownResponse.status(), "owning token still serves the asset").toBe(
      200,
    );
    const ownBody = await ownResponse.body();
    expect(
      ownBody.length,
      "owning token serves non-empty bytes",
    ).toBeGreaterThan(0);
    expect(sha256(ownBody), "owning token bytes match the source asset").toBe(
      asset.contentHash,
    );
  }

  test("WEB-006 AC-4: fails closed for missing blob and preserves other figures", async ({
    request,
  }) => {
    const assets = seededAssets(SHARE_TOKEN);
    const victim = assets[0];
    const survivors = assets.slice(1);
    expect(
      survivors.length,
      "the seeded fixture carries more than one owned asset",
    ).toBeGreaterThan(0);

    const hiddenFor = (blobPath: string) =>
      `${blobPath}.unavailable-for-web-006`;

    // Real blob-store absence: the owned blob is moved on the real
    // filesystem, exactly as the scenario prescribes. No fetch is mocked.
    // FIX-E2E-MUTEX (REGATE R3): the canonical blob is resolved and its
    // original bytes read INSIDE the mutex — a pre-check that runs outside
    // can race the other project's rename window and fail closed on a blob
    // that is only transiently absent (the observed 295ms webkit failure).
    // The whole window — resolve, read, rename, mutated-state assertions,
    // restore, cache rewarm, restored-state assertions — holds the mutex so
    // no other project's window can interleave; every step is fast network/
    // filesystem work with no page lifecycle inside.
    await withBlobMutex(async () => {
      const blobPath = resolveBlobPath(victim);
      const originalBytes = readFileSync(blobPath);
      const originalSha = sha256(originalBytes);
      const hiddenPath = hiddenFor(blobPath);

      renameSync(blobPath, hiddenPath);
      try {
        const missingResponse = await workerGet(
          request,
          SHARE_TOKEN,
          victim.id,
        );
        const missingBody = await missingResponse.body();
        const missingSha = sha256(missingBody);
        const missingContentType =
          missingResponse.headers()["content-type"] ?? "";

        console.log(
          `WEB-006 AC-4 missing_status=${missingResponse.status()} missing_byte_count=${missingBody.length} missing_content_type="${missingContentType}" missing_sha256=${missingSha}`,
        );

        expect(
          missingResponse.status(),
          "missing asset status !== 200",
        ).not.toBe(200);
        expect(
          missingBody.length,
          "no substituted bytes are returned for the missing blob",
        ).toBe(0);
        expect(
          missingContentType.startsWith("image/"),
          "no image content type substitutes for the missing blob",
        ).toBe(false);
        expect(missingSha).not.toBe(originalSha);

        // The remaining figures still load: every other owned asset streams its
        // exact bytes while the victim blob is absent from the real filesystem.
        for (const survivor of survivors) {
          const survivorResponse = await workerGet(
            request,
            SHARE_TOKEN,
            survivor.id,
          );
          const survivorBody = await survivorResponse.body();
          console.log(
            `WEB-006 AC-4 survivor asset_id=${survivor.id} status=${survivorResponse.status()} byte_count=${survivorBody.length} sha_matches=${sha256(survivorBody) === survivor.contentHash}`,
          );
          expect(
            survivorResponse.status(),
            `survivor asset ${survivor.id} still loads`,
          ).toBe(200);
          expect(
            survivorBody.length,
            "survivor bytes are non-empty",
          ).toBeGreaterThan(0);
          expect(
            sha256(survivorBody),
            "survivor bytes are hash-exact — other figure delivery is uncorrupted",
          ).toBe(survivor.contentHash);
        }
      } finally {
        // Deterministic restore no matter how the assertions end.
        if (existsSync(hiddenPath)) {
          renameSync(hiddenPath, blobPath);
        }
        // FIX-SUITE-DB-HYGIENE: overwrite any missing-blob 404 the Worker's
        // public 60s cache captured during the window, so no later reader is
        // poisoned by the transient.
        await rewarmAssetRouteCache({
          workerBaseUrl: WORKER_BASE,
          token: SHARE_TOKEN,
          fileObjectId: victim.id,
        });
      }

      // Restored blob is byte-identical to the original — still INSIDE the
      // mutex: a post-window read/fetch outside could race the other
      // project's rename window (ENOENT on the read, or a Worker-cached 404
      // on the fetch).
      const restoredSha = sha256(readFileSync(blobPath));
      console.log(
        `WEB-006 AC-4 restored_sha256=${restoredSha} original_sha256=${originalSha} restored=${restoredSha === originalSha}`,
      );
      expect(restoredSha, "restored checksum equals original.sha256").toBe(
        originalSha,
      );

      // And the route serves the restored asset again.
      const restoredResponse = await workerGet(request, SHARE_TOKEN, victim.id);
      expect(restoredResponse.status(), "restored asset serves 200 again").toBe(
        200,
      );
      const restoredBody = await restoredResponse.body();
      expect(
        restoredBody.length,
        "restored asset streams bytes again",
      ).toBeGreaterThan(0);
    });
  });

  test("FIX-ASSET-ID-GUARD SEC-001 MEDIUM-2: hostile asset ids get the cacheable local 404 with zero origin requests", async ({
    request,
  }) => {
    // SEC-001 MEDIUM-2: the route used to forward ANY asset id (only
    // encodeURIComponent) to the origin, so hostile ids became real origin
    // DB lookups. The origin's own asset lookup
    // (platform `selectPublicArticleAsset`) joins `file_objects.id::text =
    // document_assets.file_object_id`, and `file_objects.id` is a Postgres
    // uuid — so ONLY a canonical lowercase UUID (8-4-4-4-12 hex) can ever
    // match; the sha256-hex content_hash is the blob key checked after that
    // join, not the id this route receives. The route must shape-gate the id
    // and answer non-conforming ids locally with the same cacheable empty
    // 404 as the owned-404 path — before ANY origin request.
    //
    // FIX-SUITE-DB-HYGIENE: the WHOLE calibration + zero-request window runs
    // under the shared blob mutex — the calibration fetches real asset bytes,
    // which a concurrent blob-rename window would transiently 404.
    await withBlobMutex(async () => {
      requireObservationChannels();
      const asset = seededAssets(SHARE_TOKEN)[0];

      // Calibration — both channels must reproduce a known request before any
      // window is trusted (anti-fabrication discipline).
      const wireCalibrationMark = logFileLength(WIRE_LOG);
      const wireCalibration = await fetch(
        `${WIRE_URL}/article/${SHARE_TOKEN}/assets/${asset.id}`,
        { redirect: "manual", signal: AbortSignal.timeout(10_000) },
      );
      await wireCalibration.body?.cancel();
      expect(
        wireCalibration.status,
        "wire capture forwarded the calibration request",
      ).toBe(200);
      expect(
        countLinesSince(WIRE_LOG, wireCalibrationMark, "/article/"),
        "wire channel calibrated: the known asset request registered",
      ).toBeGreaterThanOrEqual(1);

      const requestLogCalibrationMark = logFileLength(ORIGIN_REQUEST_LOG);
      const requestLogCalibration = await fetch(
        `${ORIGIN_BASE}/article/${SHARE_TOKEN}`,
        {
          headers: { Accept: "application/json" },
          redirect: "manual",
          signal: AbortSignal.timeout(10_000),
        },
      );
      await requestLogCalibration.body?.cancel();
      expect(
        requestLogCalibration.status,
        "origin served the calibration article",
      ).toBe(200);
      expect(
        countLinesSince(
          ORIGIN_REQUEST_LOG,
          requestLogCalibrationMark,
          "/article/",
        ),
        "origin request-log channel calibrated: the known article request registered",
      ).toBeGreaterThanOrEqual(1);

      // Hostile ids, percent-encoded so each arrives at the route as ONE
      // decoded [id] segment (a lone `%2e%2e` cannot form the route at all:
      // WHATWG URL normalization collapses it as a dot segment before the app
      // sees it, so the traversal shapes below carry the hostile text the
      // route can actually be reached with).
      const hostileIds = [
        { url: "..%2F..%2Fetc%2Fpasswd", decoded: "../../etc/passwd" },
        {
          url: "%3Cscript%3Ealert(%22x%22)%3C%2Fscript%3E",
          decoded: '<script>alert("x")</script>',
        },
        {
          url: "%2E%2E%2F%2E%2E%2F%2E%2E%2Fetc%2Fshadow",
          decoded: "../../../etc/shadow",
        },
      ];

      // The zero-request window shares the mutex opened above: the other
      // Playwright project may run this same file concurrently, and its origin
      // traffic would otherwise interleave into this run's window.
      {
        const wireMark = logFileLength(WIRE_LOG);
        const requestLogMark = logFileLength(ORIGIN_REQUEST_LOG);

        for (const hostile of hostileIds) {
          const response = await workerGet(request, SHARE_TOKEN, hostile.url);
          const body = await response.body();
          const headers = response.headers();
          console.log(
            `FIX-ASSET-ID-GUARD hostile_id="${hostile.decoded}" status=${response.status()} byte_count=${body.length} cache_control="${headers["cache-control"] ?? ""}" cdn_cache_control="${headers["cloudflare-cdn-cache-control"] ?? ""}"`,
          );
          expect(
            response.status(),
            `hostile id "${hostile.decoded}" answered 404`,
          ).toBe(404);
          expect(
            body.length,
            `hostile id "${hostile.decoded}" carries zero bytes`,
          ).toBe(0);
          expect(
            headers["cache-control"],
            "same cacheable 404 semantics as the owned-404 path",
          ).toBe(CACHE_CONTROL);
          expect(
            headers["cloudflare-cdn-cache-control"],
            "same CDN cache pair as the owned-404 path",
          ).toBe(CDN_CACHE_CONTROL);
        }

        const wireWindowLines = readFileSync(WIRE_LOG, "utf8")
          .slice(wireMark)
          .split("\n")
          .filter((line) => line.trim().length > 0);
        // FIX-E2E-MUTEX: page tests deliberately run OUTSIDE the blob mutex,
        // so their legitimate /article/... document fetches can now interleave
        // with this window — the old "zero lines of any kind" claim was only
        // valid when the convoy serialized every page behind the mutex. The
        // property under test is scoped to the hostile ids themselves: the
        // origin must never observe ANY request (wire or article-route log)
        // carrying a hostile-id marker, in encoded or decoded form.
        const hostileMarkers = ["passwd", "shadow", "script", "%3C", "..%2F"];
        const wireHostileLines = wireWindowLines.filter((line) =>
          hostileMarkers.some((marker) => line.includes(marker)),
        );
        const originHostileCount = hostileMarkers.reduce(
          (total, marker) =>
            total + countLinesSince(ORIGIN_REQUEST_LOG, requestLogMark, marker),
          0,
        );
        console.log(
          `FIX-ASSET-ID-GUARD wire_window_lines=${wireWindowLines.length} wire_hostile_lines=${wireHostileLines.length} origin_hostile_count=${originHostileCount} origin_request_log_article_lines=${countLinesSince(ORIGIN_REQUEST_LOG, requestLogMark, "/article/")}`,
        );
        expect(
          wireHostileLines,
          "zero origin requests carrying a hostile id (wire capture window)",
        ).toEqual([]);
        expect(
          originHostileCount,
          "zero article-route records carrying a hostile id during the window",
        ).toBe(0);

        // Non-degenerate companions (RED/GREEN invariant — they prove the
        // fixture is alive and that the gate is SHAPE-based, not a blanket
        // origin block):
        // 1. A conforming-but-unowned asset id still reaches the origin (the
        //    ownership join 404s it) — the wire channel must see it.
        const unownedId = "f0000000-0000-4000-8000-0000000000f0";
        const companionMark = logFileLength(WIRE_LOG);
        const companion = await workerGet(request, SHARE_TOKEN, unownedId);
        const companionBody = await companion.body();
        console.log(
          `FIX-ASSET-ID-GUARD companion_conforming_unowned status=${companion.status()} byte_count=${companionBody.length} wire_lines=${countLinesSince(WIRE_LOG, companionMark, "/assets/")}`,
        );
        expect(companion.status(), "conforming unowned id answered 404").toBe(
          404,
        );
        expect(
          companionBody.length,
          "conforming unowned id carries zero bytes",
        ).toBe(0);
        expect(
          countLinesSince(WIRE_LOG, companionMark, "/assets/"),
          "conforming id still forwarded to the origin (gate is shape-based)",
        ).toBeGreaterThanOrEqual(1);

        // 2. The owned asset under its owning token still streams its real
        //    bytes — the hostile-id hardening did not touch real delivery.
        const owned = await workerGet(request, SHARE_TOKEN, asset.id);
        expect(owned.status(), "owned asset still served").toBe(200);
        const ownedBody = await owned.body();
        expect(ownedBody.length, "owned asset bytes non-empty").toBeGreaterThan(
          0,
        );
        expect(sha256(ownedBody), "owned asset bytes still hash-exact").toBe(
          asset.contentHash,
        );
      }
    });
  });
});
