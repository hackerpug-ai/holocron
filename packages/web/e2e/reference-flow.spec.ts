import { createHash } from "node:crypto";
import { existsSync, readFileSync, renameSync } from "node:fs";

import { type APIRequestContext, expect, test } from "@playwright/test";

import {
  settleReaderImagesLoaded,
  withBlobMutex,
} from "./fixtures/canonical-reader-fixture";
import { publicReaderPath, workerBaseUrl } from "./fixtures/reference-flow";
import {
  artifactPath,
  blobPathFor,
  collectInlineImageStates,
  HEALTHY_SHAPE_REMEDY,
  INLINE_IMG_SELECTOR,
  MAX_RATIO_DELTA,
  NEVER_ISSUED_TOKEN,
  OTHER_TOKEN,
  type ReferenceManifest,
  readReferenceManifest,
  referenceAssetRows,
  restoreReferenceBody,
  SHARE_TOKEN,
  saveArtifact,
  scrollThroughDocument,
  UNAVAILABLE_TEXT,
  waitForInlineImagesSettled,
} from "./fixtures/share-e2e-figures";

/**
 * WEB-010 — the sprint reference flow: figures survive a cold boot.
 *
 * These specs exercise the REAL public-reader surface end to end: the built
 * vinext Worker serving `/d/share-e2e-figures`, backed by the real Hono
 * origin, real non-production Postgres, and the real blob filesystem —
 * cold-booted by `pnpm e2e:web` (WEB-009). Every navigation is a real network
 * request; no test intercepts document or asset traffic, fabricates image
 * dimensions, replays a HAR, or substitutes imitation blobs. The one
 * unavailable-figure state is produced by REAL absence: one seeded blob
 * renamed on the real filesystem (fixture `missing_blob_state`), restored in
 * teardown — the landed DESIGN-002 AC-3 pattern.
 *
 * Scenario contracts: SC-WEB-010-1 .. SC-WEB-010-5 in the task file
 * `.spec/prds/web-client/tasks/sprint-01-a-shared-document-renders-every-
 * figure-it-carries/WEB-010-the-reference-flow-spec-figures-survive-a-cold-
 * boot.md`.
 *
 * Counting contract (the established DESIGN-002/WEB-004 precedent): each
 * rendered Figure carries one inline reading-column image
 * (`figure > button > img.doc-figure-img`) plus its popover enlargement
 * clone, so "exactly 5 figure image elements" is pinned on the inline count —
 * the popover clones are logged next to it in every artifact.
 *
 * The reference document shape, and the two fixture facts every scenario
 * builds on (see fixtures/share-e2e-figures.ts for the full story):
 *  - the committed seed gives document 12 five resolvable figures (three
 *    document-local assets + two origin-absolute figures), so the reference
 *    flow's "exactly 4 decoded + 1 unavailable" state comes from renaming one
 *    real seeded blob, never from a fabricated broken source;
 *  - every scenario reads the canonical seed body through the shared
 *    FIX-SUITE-DB-HYGIENE contract: restoreReferenceBody() verifies the
 *    canonical fixture and restores it BYTE-EXACT from a shared snapshot on
 *    drift (a verified no-op while the digest matches — the suite never
 *    rewrites document 12 with a private body, which is what tripped the
 *    canonical suites' byte-exact restore contracts in REGATE-R3 W1), and
 *    the healthy-shape assertion below fails with a named remedy when the
 *    row does not carry the seed-canonical shape.
 *
 * Environment (defaults match the sprint's cold-boot harness):
 * - E2E_BASE_URL     built Worker base, default http://127.0.0.1:8788
 * - E2E_ORIGIN_URL   real Hono origin base, default http://127.0.0.1:4111
 * - DATABASE_URL     real non-production Postgres (must name holocron_nonprod)
 * - E2E_BLOB_ROOT    real blob filesystem root
 * - E2E_ARTIFACT_DIR where seeded-value artifacts land,
 *                    default .tmp/WEB-010/artifacts under the repo root
 */

const WORKER_BASE = workerBaseUrl().replace(/\/+$/, "");
const READER_PATH = publicReaderPath();
const EPSILON = 0.5; // sub-pixel layout rounding tolerance

/** The browser × viewport matrix of SC-WEB-010-2 (runs under both Playwright
 * projects — chromium and webkit — for four cases total). */
const VIEWPORT_MATRIX = [
  { width: 1280, height: 800 },
  { width: 390, height: 844 },
] as const;

/**
 * Fetch and assert the live origin manifest. Returns null-shaped failures as
 * assertion failures so the disconnected-start negative control fails RIGHT
 * here with a named cause instead of a thrown setup error.
 */
async function expectReferenceManifest(
  request: APIRequestContext,
): Promise<ReferenceManifest> {
  const manifest = await readReferenceManifest(request);
  expect(
    manifest,
    "the real origin served the reference document JSON — an outage, a disconnected origin, or a missing fixture fails here",
  ).not.toBeNull();
  if (!manifest) {
    throw new Error("unreachable: the manifest was asserted non-null above");
  }
  return manifest;
}

/**
 * Assert the seed-canonical healthy shape: five figures, three document-local
 * assets, and zero absolute figures pointing at a foreign host (a foreign
 * host means a sibling corpus body is in place — the doc-12 fixture race).
 */
function expectHealthyShape(manifest: ReferenceManifest): void {
  expect(
    manifest.figures.length,
    "the reference document carries exactly five figures",
  ).toBe(5);
  expect(
    new Set(manifest.localAssetIds).size,
    "the reference document carries exactly three document-local asset sources",
  ).toBe(3);
  expect(
    manifest.foreignAbsoluteCount,
    `healthy reference shape violated: ${HEALTHY_SHAPE_REMEDY}`,
  ).toBe(0);
}

function sha256(bytes: Buffer): string {
  return createHash("sha256").update(bytes).digest("hex");
}

test.describe("WEB-010 reference flow", () => {
  test("WEB-010 AC-1: raw HTML carries five figures before browser hydration", async ({
    request,
  }) => {
    test.info().annotations.push({
      type: "scenario",
      description: "SC-WEB-010-1",
    });

    // Anonymous, pre-hydration fetch: a plain HTTP GET of the document — no
    // browser, no JavaScript, nothing but the Worker's raw wire response.
    const response = await request.get(`${WORKER_BASE}${READER_PATH}`, {
      maxRedirects: 0,
    });
    expect(
      response.status(),
      "the anonymous Worker response status is 200",
    ).toBe(200);

    const wireHtml = await response.text();
    expect(
      wireHtml.length,
      "the Worker returned a non-empty raw HTML body (no empty shell accepted)",
    ).toBeGreaterThan(0);

    // Count inside the server-rendered article fragment only, so framework
    // shell and flight-payload bytes cannot inflate the counts (the
    // document-body-golden fragment-extraction precedent).
    const start = wireHtml.indexOf("<article");
    const end = wireHtml.indexOf("</article>", start);
    expect(
      start,
      "the raw HTML carries a server-rendered <article> fragment",
    ).toBeGreaterThanOrEqual(0);
    expect(
      end,
      "the <article> fragment is closed in the raw HTML",
    ).toBeGreaterThan(start);
    const fragment = wireHtml.slice(start, end + "</article>".length);

    const figureCount = (fragment.match(/<figure[\s>]/g) ?? []).length;
    const inlineFigureImgCount = (fragment.match(/doc-figure-img/g) ?? [])
      .length;
    const figcaptionCount = (fragment.match(/<figcaption[\s>]/g) ?? []).length;
    const totalImgCount = (fragment.match(/<img\b/g) ?? []).length;
    const tokenLiteralCount = (
      fragment.match(new RegExp(SHARE_TOKEN, "g")) ?? []
    ).length;

    console.log(
      `WEB-010 AC-1 status=${response.status()} body_bytes=${wireHtml.length} figure_count=${figureCount} inline_figure_img_count=${inlineFigureImgCount} figcaption_count=${figcaptionCount} total_img_count=${totalImgCount} popover_clone_img_count=${totalImgCount - inlineFigureImgCount} token_literal_count=${tokenLiteralCount}`,
    );

    expect(figureCount, "raw HTML contains exactly 5 figure elements").toBe(5);
    expect(
      inlineFigureImgCount,
      "raw HTML contains exactly 5 figure image elements (the established inline reading-column count)",
    ).toBe(5);
    expect(
      figcaptionCount,
      "raw HTML contains exactly 5 accessible captions",
    ).toBe(5);
    expect(
      totalImgCount,
      "raw HTML contains exactly 10 <img elements (5 inline + 5 popover clones)",
    ).toBe(10);
    expect(
      tokenLiteralCount,
      "raw HTML contains the document token literal share-e2e-figures",
    ).toBeGreaterThan(0);
    expect(
      fragment,
      "the server-rendered figures reference the token-scoped asset route",
    ).toContain(`/d/${SHARE_TOKEN}/assets/`);

    saveArtifact("AC-1-seeded-artifact.json", {
      scenario: "SC-WEB-010-1",
      url: `${WORKER_BASE}${READER_PATH}`,
      status: response.status(),
      bodyBytes: wireHtml.length,
      figureCount,
      inlineFigureImgCount,
      figcaptionCount,
      totalImgCount,
      popoverCloneImgCount: totalImgCount - inlineFigureImgCount,
      tokenLiteralCount,
    });
  });

  for (const viewport of VIEWPORT_MATRIX) {
    test.describe(`figures decode and stay in column at ${viewport.width}x${viewport.height}`, () => {
      test.use({ viewport });

      test(`WEB-010 AC-2: figures decode and stay in column at ${viewport.width}x${viewport.height} with the unavailable fallback`, async ({
        page,
        request,
      }) => {
        test.setTimeout(120_000);
        test.info().annotations.push({
          type: "scenario",
          description: "SC-WEB-010-2",
        });

        // Milliseconds-window body hygiene, then the live origin truth.
        restoreReferenceBody();
        const manifest = await expectReferenceManifest(request);
        expectHealthyShape(manifest);

        // The unavailable state is REAL absence: rename one seeded blob on
        // the real filesystem, observe the whole viewport case inside the
        // mutation window, and restore in teardown. The victim MUST be the
        // chart (asset index 0): it is the only committed asset referenced
        // by exactly ONE figure. Assets 1 and 2 are each referenced twice
        // (their local figure plus an origin-absolute remote figure reusing
        // the same id through the origin's asset route), so renaming either
        // breaks two slots and cannot produce the contract's exactly-1
        // unavailable state.
        const rows = referenceAssetRows();
        const victim = rows[0];
        const victimPath = blobPathFor(victim);
        const hiddenPath = `${victimPath}.unavailable-for-web-010-ac2`;

        await withBlobMutex(async () => {
          // The integrity read happens inside the window: the sibling
          // project's serialized case may legitimately hold the blob
          // renamed at any moment outside it.
          const originalSha = sha256(readFileSync(victimPath));
          renameSync(victimPath, hiddenPath);
          try {
            const response = await page.goto(`${WORKER_BASE}${READER_PATH}`, {
              waitUntil: "load",
            });
            expect(
              response?.status(),
              "the public document answered 200 with one blob absent",
            ).toBe(200);

            await scrollThroughDocument(page);
            await expect(page.locator(INLINE_IMG_SELECTOR)).toHaveCount(5);
            await waitForInlineImagesSettled(page, 5);

            const states = await collectInlineImageStates(page);
            const loaded = states.filter((state) => state.loaded);
            const broken = states.filter((state) => !state.loaded);
            const containCount = loaded.filter(
              (state) => state.objectFit === "contain",
            ).length;
            const ratioPassCount = loaded.filter(
              (state) => state.ratioDelta < MAX_RATIO_DELTA,
            ).length;
            // The ::after readout is taken on the broken frame only — the
            // landed DESIGN-002 AC-3 precedent: a broken image renders its
            // ::after in every engine, while a loaded image is replaced
            // content whose ::after does not paint.
            const fallbackCount = broken.filter(
              (state) => state.unavailableContent === `"${UNAVAILABLE_TEXT}"`,
            ).length;
            const containedInArticle = states.filter(
              (state) =>
                state.figureX >= state.articleX - EPSILON &&
                state.figureRight <= state.articleRight + EPSILON,
            ).length;
            const containedInViewport = states.filter(
              (state) =>
                state.figureX >= -EPSILON &&
                state.figureRight <= viewport.width + EPSILON,
            ).length;
            const maxRatioDelta = Math.max(
              ...states.map((state) => state.ratioDelta),
            );
            const overflow = await page.evaluate(() => ({
              scrollWidth: document.documentElement.scrollWidth,
              clientWidth: document.documentElement.clientWidth,
            }));

            console.log(
              `WEB-010 AC-2 ${viewport.width}x${viewport.height} images=${states.length} decoded=${loaded.length} broken=${broken.length} fallback_text_count=${fallbackCount} contain_count=${containCount} ratio_pass_count=${ratioPassCount} max_ratio_delta=${maxRatioDelta.toFixed(4)} contained_in_article=${containedInArticle} contained_in_viewport=${containedInViewport} scroll_width=${overflow.scrollWidth}`,
            );

            expect(
              loaded.length,
              "exactly 4 images decode with naturalWidth > 0 while one real blob is absent",
            ).toBe(4);
            expect(
              broken.length,
              "exactly 1 figure slot is in the unavailable state",
            ).toBe(1);
            expect(
              fallbackCount,
              `the missing figure shows the ${UNAVAILABLE_TEXT} fallback`,
            ).toBe(1);
            expect(
              containCount,
              "every loaded image computes object-fit: contain (no cropped cover box)",
            ).toBe(4);
            expect(
              ratioPassCount,
              `every loaded image keeps its aspect ratio (delta < ${MAX_RATIO_DELTA})`,
            ).toBe(4);
            expect(
              containedInArticle,
              "all 5 figure boxes stay inside the reader's article bounds",
            ).toBe(5);
            expect(
              containedInViewport,
              "all 5 figure boxes stay inside the viewport bounds without crop",
            ).toBe(5);
            expect(
              overflow.scrollWidth,
              "the document has no horizontal overflow at this viewport",
            ).toBeLessThanOrEqual(viewport.width + EPSILON);

            const screenshot = artifactPath(
              `AC-2-seeded-artifact-${test.info().project.name}-${viewport.width}x${viewport.height}.png`,
            );
            await page.screenshot({ fullPage: true, path: screenshot });
            saveArtifact(
              `AC-2-seeded-artifact-${viewport.width}x${viewport.height}.json`,
              {
                scenario: "SC-WEB-010-2",
                viewport,
                project: test.info().project.name,
                images: states.length,
                decoded: loaded.length,
                broken: broken.length,
                fallbackText: UNAVAILABLE_TEXT,
                fallbackCount,
                containCount,
                ratioPassCount,
                maxRatioDelta,
                containedInArticle,
                containedInViewport,
                scrollWidth: overflow.scrollWidth,
                screenshot,
              },
            );
          } finally {
            // Deterministic restore no matter how the assertions end.
            if (existsSync(hiddenPath)) {
              renameSync(hiddenPath, victimPath);
            }
          }
          // Restore verification stays INSIDE the window: outside it, the
          // sibling project's serialized case may already hold the blob
          // renamed again.
          expect(
            existsSync(victimPath),
            "the renamed blob was restored to the real filesystem in teardown",
          ).toBe(true);
          expect(
            sha256(readFileSync(victimPath)),
            "the restored blob is byte-identical to the original",
          ).toBe(originalSha);
        });
      });
    });
  }

  test("WEB-010 AC-3: three authorized local assets traverse the real asset route", async ({
    page,
    request,
  }) => {
    test.setTimeout(120_000);
    test.info().annotations.push({
      type: "scenario",
      description: "SC-WEB-010-3",
    });

    restoreReferenceBody();
    const manifest = await expectReferenceManifest(request);
    expectHealthyShape(manifest);
    const assetIds = [...new Set(manifest.localAssetIds)].sort();

    // Real network observation of everything the page requests under the
    // token-scoped asset route. No route interception — a passive observer.
    const observed = new Map<string, { status: number; contentType: string }>();
    page.on("response", (response) => {
      try {
        const url = new URL(response.url());
        if (url.pathname.startsWith(`/d/${SHARE_TOKEN}/assets/`)) {
          observed.set(url.pathname, {
            status: response.status(),
            contentType: response.headers()["content-type"] ?? "",
          });
        }
      } catch {
        // Non-URL response (data: and friends) — irrelevant to this surface.
      }
    });

    const response = await page.goto(`${WORKER_BASE}${READER_PATH}`, {
      waitUntil: "load",
    });
    expect(response?.status(), "the public document answered 200").toBe(200);
    await scrollThroughDocument(page);
    await expect(page.locator(INLINE_IMG_SELECTOR)).toHaveCount(5);
    // Canonical page-test policy (FIX-E2E-MUTEX): this page-level section runs
    // OUTSIDE the blob mutex and tolerates a concurrent sanctioned rename
    // window through the canonical settle+heal probe — a transient missing-
    // blob response is re-requested cache-busted after the window restores
    // the blob and rewarm-fixes the Worker cache, so the network observation
    // below converges on real delivered bytes instead of racing a foreign
    // window. On deadline the probe returns the observed state and the
    // assertions below fail on it — never absorbed.
    await settleReaderImagesLoaded(page, {
      selector: INLINE_IMG_SELECTOR,
      scope: "local",
      token: SHARE_TOKEN,
    });

    // The authoritative matrix: exactly three real Worker asset responses,
    // each judged on status, content type, and actual byte length. The
    // fetches run INSIDE a fast byte-integrity window (the WEB-006 AC-1/3
    // precedent): a sibling suite's rename window can never overlap them.
    const direct: Array<{
      id: string;
      status: number;
      contentType: string;
      bytes: number;
    }> = [];
    await withBlobMutex(async () => {
      for (const id of assetIds) {
        const assetResponse = await request.get(
          `${WORKER_BASE}/d/${SHARE_TOKEN}/assets/${id}`,
          { maxRedirects: 0 },
        );
        const body = await assetResponse.body();
        const record = {
          id,
          status: assetResponse.status(),
          contentType: assetResponse.headers()["content-type"] ?? "",
          bytes: body.length,
        };
        direct.push(record);
        console.log(
          `WEB-010 AC-3 asset_id=${id} status=${record.status} content_type="${record.contentType}" body_length=${record.bytes}`,
        );
      }
    });

    const okCount = direct.filter(
      (record) =>
        record.status === 200 &&
        record.contentType.startsWith("image/") &&
        record.bytes > 0,
    ).length;
    const observedPaths = [...observed.keys()];
    const observedOkCount = observedPaths.filter(
      (pathname) => observed.get(pathname)?.status === 200,
    ).length;
    console.log(
      `WEB-010 AC-3 direct_responses=${direct.length} direct_ok=${okCount} network_observed=${observedPaths.length} network_observed_ok=${observedOkCount} observed_paths=${JSON.stringify(observedPaths)}`,
    );

    expect(
      direct.length,
      "exactly 3 local asset Route Handler responses were requested and judged",
    ).toBe(3);
    expect(
      okCount,
      "each of the 3 asset responses is 200 with an image/* content type and a non-empty body",
    ).toBe(3);
    expect(
      observedPaths.length,
      "the real page emitted exactly 3 distinct local asset requests on the network",
    ).toBe(3);
    expect(
      observedOkCount,
      "every network-observed asset request succeeded",
    ).toBe(3);
    for (const record of direct) {
      expect(
        observedPaths.some((pathname) => pathname.endsWith(`/${record.id}`)),
        `network observation covers the referenced asset ${record.id}`,
      ).toBe(true);
    }

    saveArtifact("AC-3-seeded-artifact.json", {
      scenario: "SC-WEB-010-3",
      directResponses: direct,
      networkObserved: Object.fromEntries(observed),
      networkObservedOk: observedOkCount,
    });
  });

  test("WEB-010 AC-4: missing blob preserves the document", async ({
    page,
    request,
  }) => {
    test.setTimeout(120_000);
    test.info().annotations.push({
      type: "scenario",
      description: "SC-WEB-010-4",
    });

    restoreReferenceBody();
    const manifest = await expectReferenceManifest(request);
    expectHealthyShape(manifest);

    // Same single-reference victim rule as AC-2: the chart (asset index 0)
    // is the only committed asset exactly one figure references — renaming
    // asset 1 or 2 would break two slots (local + origin-absolute remote).
    const rows = referenceAssetRows();
    const victim = rows[0];
    const victimPath = blobPathFor(victim);
    const hiddenPath = `${victimPath}.unavailable-for-web-010-ac4`;

    await withBlobMutex(async () => {
      // Integrity read inside the window (the AC-2 note applies verbatim).
      const originalSha = sha256(readFileSync(victimPath));
      renameSync(victimPath, hiddenPath);
      try {
        // Hard reload: a fresh navigation against the real Worker while the
        // blob is truly absent from the real filesystem.
        const response = await page.goto(`${WORKER_BASE}${READER_PATH}`, {
          waitUntil: "load",
        });
        const navigationStatus = response?.status() ?? 0;
        expect(
          navigationStatus,
          "the public document response remains status 200 with one real blob absent",
        ).toBe(200);

        await scrollThroughDocument(page);
        await expect(page.locator(INLINE_IMG_SELECTOR)).toHaveCount(5);
        await waitForInlineImagesSettled(page, 5);

        const states = await collectInlineImageStates(page);
        const loaded = states.filter((state) => state.loaded);
        const broken = states.filter((state) => !state.loaded);
        // Same broken-frame-only ::after readout as AC-2 (DESIGN-002 AC-3
        // precedent: loaded images are replaced content — their ::after
        // does not paint, so the fallback observation belongs to the one
        // broken slot).
        const fallbackCount = broken.filter(
          (state) => state.unavailableContent === `"${UNAVAILABLE_TEXT}"`,
        ).length;
        const affectedWithCaption = broken.filter(
          (state) => state.caption !== null && state.caption.length > 0,
        ).length;

        console.log(
          `WEB-010 AC-4 status=${navigationStatus} figures=${states.length} intact=${loaded.length} affected=${broken.length} fallback_text_count=${fallbackCount} affected_with_caption=${affectedWithCaption}`,
        );

        expect(
          loaded.length,
          "exactly 4 other figure slots remain present and intact",
        ).toBe(4);
        expect(
          broken.length,
          "exactly 1 affected slot is in the unavailable state",
        ).toBe(1);
        expect(
          fallbackCount,
          `the affected slot renders the ${UNAVAILABLE_TEXT} styled fallback`,
        ).toBe(1);
        expect(
          affectedWithCaption,
          "the affected figure retains its accessible caption (never a silent absence)",
        ).toBe(1);

        const screenshot = artifactPath(
          `AC-4-seeded-artifact-${test.info().project.name}.png`,
        );
        await page.screenshot({ fullPage: true, path: screenshot });
        saveArtifact(`AC-4-seeded-artifact-${test.info().project.name}.json`, {
          scenario: "SC-WEB-010-4",
          project: test.info().project.name,
          status: navigationStatus,
          figures: states.length,
          intact: loaded.length,
          affected: broken.length,
          fallbackText: UNAVAILABLE_TEXT,
          fallbackCount,
          affectedWithCaption,
          screenshot,
        });
      } finally {
        if (existsSync(hiddenPath)) {
          renameSync(hiddenPath, victimPath);
        }
      }
      // Restore verification and the re-serve probe stay INSIDE the window:
      // outside it, the sibling project's serialized case may already hold
      // the blob renamed again — the missing state must be observed as real
      // and temporary against an unmutated filesystem.
      expect(
        existsSync(victimPath),
        "the renamed blob was restored to the real filesystem in teardown",
      ).toBe(true);
      expect(
        sha256(readFileSync(victimPath)),
        "the restored blob is byte-identical to the original",
      ).toBe(originalSha);
      const restored = await request.get(
        `${WORKER_BASE}/d/${SHARE_TOKEN}/assets/${victim.id}`,
        { maxRedirects: 0 },
      );
      const restoredBody = await restored.body();
      console.log(
        `WEB-010 AC-4 restored asset status=${restored.status()} bytes=${restoredBody.length} sha_matches=${sha256(restoredBody) === originalSha}`,
      );
      expect(restored.status(), "the restored asset serves 200 again").toBe(
        200,
      );
      expect(
        restoredBody.length,
        "the restored asset streams bytes again",
      ).toBeGreaterThan(0);
    });
  });

  test("WEB-010 AC-5: asset token isolation — only the owning pair serves the image", async ({
    request,
  }) => {
    test.info().annotations.push({
      type: "scenario",
      description: "SC-WEB-010-5",
    });

    restoreReferenceBody();
    const manifest = await expectReferenceManifest(request);
    expectHealthyShape(manifest);
    // One REAL asset id the document actually references (observed, never
    // fabricated).
    const assetId = [...new Set(manifest.localAssetIds)].sort()[0];
    expect(assetId, "a real referenced asset id was observed").toBeTruthy();

    // The three token fetches run INSIDE a fast byte-integrity window (the
    // WEB-006 AC-3 precedent): a sibling suite's rename window can never
    // overlap the owning-token fetch, so the isolation verdict below is
    // judged against a stable blob filesystem.
    const {
      ownResponse,
      ownBody,
      crossResponse,
      crossBody,
      neverResponse,
      neverBody,
    } = await withBlobMutex(async () => {
      const own = await request.get(
        `${WORKER_BASE}/d/${SHARE_TOKEN}/assets/${assetId}`,
        { maxRedirects: 0 },
      );
      const ownBytes = await own.body();
      const cross = await request.get(
        `${WORKER_BASE}/d/${OTHER_TOKEN}/assets/${assetId}`,
        { maxRedirects: 0 },
      );
      const crossBytes = await cross.body();
      const never = await request.get(
        `${WORKER_BASE}/d/${NEVER_ISSUED_TOKEN}/assets/${assetId}`,
        { maxRedirects: 0 },
      );
      const neverBytes = await never.body();
      return {
        ownResponse: own,
        ownBody: ownBytes,
        crossResponse: cross,
        crossBody: crossBytes,
        neverResponse: never,
        neverBody: neverBytes,
      };
    });

    const crossText = crossBody.toString("utf8");
    const neverText = neverBody.toString("utf8");
    const leakNeedles = [
      assetId,
      SHARE_TOKEN,
      OTHER_TOKEN,
      NEVER_ISSUED_TOKEN,
      "storage",
      ".png",
    ];
    const crossLeaks = leakNeedles.filter((needle) =>
      crossText.includes(needle),
    );
    const neverLeaks = leakNeedles.filter((needle) =>
      neverText.includes(needle),
    );

    console.log(
      `WEB-010 AC-5 asset_id=${assetId} own=${ownResponse.status()} own_bytes=${ownBody.length} own_content_type="${ownResponse.headers()["content-type"] ?? ""}" cross=${crossResponse.status()} cross_bytes=${crossBody.length} never=${neverResponse.status()} never_bytes=${neverBody.length} bodies_byte_equal=${crossBody.equals(neverBody)} cross_leaks=${JSON.stringify(crossLeaks)} never_leaks=${JSON.stringify(neverLeaks)}`,
    );

    expect(ownResponse.status(), "the owning token response is 200").toBe(200);
    expect(
      (ownResponse.headers()["content-type"] ?? "").startsWith("image/"),
      "the owning token response carries an image/* content type",
    ).toBe(true);
    expect(
      ownBody.length,
      "the owning token response streams a non-empty image body",
    ).toBeGreaterThan(0);

    expect(
      crossResponse.status(),
      "the cross-document token response is 404",
    ).toBe(404);
    expect(
      neverResponse.status(),
      "the never-issued token response is 404",
    ).toBe(404);

    // The generic not-found body is the route's literal bodyless 404
    // (`new Response(null, …)` in app/(public)/d/[token]/assets/[id]/route.ts):
    // both failure bodies must equal it — byte-equal to each other and
    // zero-length — with no asset id, document id, storage path, or
    // token-validity detail in either.
    expect(
      crossBody.equals(neverBody),
      "both non-owning 404 bodies are byte-identical",
    ).toBe(true);
    expect(
      crossBody.length,
      "both non-owning 404 bodies equal the literal generic (bodyless) not-found body",
    ).toBe(0);
    expect(
      crossLeaks,
      "the cross-document 404 body leaks no asset id, document id, storage path, or token detail",
    ).toEqual([]);
    expect(
      neverLeaks,
      "the never-issued 404 body leaks no asset id, document id, storage path, or token detail",
    ).toEqual([]);

    saveArtifact("AC-5-seeded-artifact.json", {
      scenario: "SC-WEB-010-5",
      assetId,
      owning: {
        token: SHARE_TOKEN,
        status: ownResponse.status(),
        contentType: ownResponse.headers()["content-type"] ?? "",
        bytes: ownBody.length,
      },
      crossDocument: {
        token: OTHER_TOKEN,
        status: crossResponse.status(),
        bytes: crossBody.length,
      },
      neverIssued: {
        token: NEVER_ISSUED_TOKEN,
        status: neverResponse.status(),
        bytes: neverBody.length,
      },
      bodiesByteEqual: crossBody.equals(neverBody),
    });
  });
});
