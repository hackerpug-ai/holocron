import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
} from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { type APIRequestContext, expect, test } from "@playwright/test";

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

/** Absolute path of the repo root (packages/web/e2e → repo root). */
const REPO_ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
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
 * read from live Postgres, never hardcoded. */
function databaseUrl(): string {
  const url = process.env.DATABASE_URL;
  if (!url) {
    throw new Error(
      "DATABASE_URL is required: WEB-006 resolves the seeded assets through real Postgres",
    );
  }
  return url;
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
  const blobRoot =
    process.env.E2E_BLOB_ROOT ??
    process.env.HOLO_BLOB_HOST_PATH ??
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
 * Cross-project mutex for the one physical fixture mutation (AC-4 moves a
 * real blob file). Chromium and webkit run concurrently; two projects moving
 * the same blob would race, so the mutation window is serialized with an
 * atomic directory lock. This serializes fixture access only — it changes
 * no assertion.
 */
async function withBlobMutex<T>(fn: () => Promise<T>): Promise<T> {
  const lockDir = path.join(REPO_ROOT, ".tmp", "WEB-006-blob-mutex.lock");
  const deadline = Date.now() + 120_000;
  for (;;) {
    try {
      mkdirSync(lockDir);
      break;
    } catch {
      if (Date.now() > deadline) {
        throw new Error("timed out waiting for the WEB-006 blob mutex");
      }
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
  }
  try {
    return await fn();
  } finally {
    rmSync(lockDir, { recursive: true, force: true });
  }
}

test.describe("WEB-006 public asset route", () => {
  test("WEB-006 AC-1: streams seeded asset bytes with the recorded image MIME type and matching content length", async ({
    request,
  }) => {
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
  });

  test("WEB-006 AC-2: replaces origin no-store with public cache headers and no session-bearing headers", async ({
    request,
  }) => {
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
  });

  test("WEB-006 AC-3: denies cross-token asset read with no image bytes", async ({
    request,
  }) => {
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
  });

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

    const blobPath = resolveBlobPath(victim);
    const originalBytes = readFileSync(blobPath);
    const originalSha = sha256(originalBytes);
    const hiddenPath = `${blobPath}.unavailable-for-web-006`;

    // Real blob-store absence: the owned blob is moved on the real
    // filesystem, exactly as the scenario prescribes. No fetch is mocked.
    // The mutation window is mutex-guarded so the two projects cannot move
    // the same physical blob concurrently.
    await withBlobMutex(async () => {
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
      }
    });

    // Restored blob is byte-identical to the original.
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
