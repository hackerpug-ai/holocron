import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, renameSync } from "node:fs";
import path from "node:path";

import { type ConsoleMessage, expect, type Page, test } from "@playwright/test";

import {
  artifactDir,
  readerDatabaseUrl,
  rewarmAssetRouteCache,
  settleReaderImagesLoaded,
  withBlobMutex,
} from "./fixtures/canonical-reader-fixture";

/**
 * DESIGN-002 — Figure treatment: contain never cover, three-tier captions,
 * unavailable fallback, native popover.
 *
 * These specs exercise the REAL public-reader surface: the built vinext
 * Worker serving `/d/share-e2e-figures`, backed by the real Hono origin,
 * real non-production Postgres, and the real blob filesystem — cold-booted
 * by `pnpm e2e:web` (WEB-009). Every assertion reads the live DOM of the
 * seeded five-figure document; nothing here fabricates a response.
 *
 * Scenario contracts: SC-DESIGN-002-1 .. SC-DESIGN-002-4 in the task file
 * `.spec/prds/web-client/tasks/sprint-01-a-shared-document-renders-every-
 * figure-it-carries/DESIGN-002-figure-treatment-contain-never-cover-three-
 * tier-captions-unavailable-fallback.md`.
 *
 * Environment (all optional; defaults match the sprint's cold-boot harness):
 * - E2E_BASE_URL     built Worker base, default http://127.0.0.1:8788
 * - E2E_ORIGIN_URL   real Hono origin base, default http://127.0.0.1:4111
 * - E2E_BLOB_ROOT    real blob filesystem root (fallback: HOLO_BLOB_HOST_PATH,
 *                    then ./.data/holocron-blobs under the repo root)
 * - DATABASE_URL     real non-production Postgres, for AC-3's asset lookup
 * - E2E_ARTIFACT_DIR where screenshots land, default
 *                    .tmp/e2e-web/run-artifacts/DESIGN-002 under the repo
 *                    root (UNTRACKED — FIX-SUITE-DB-HYGIENE)
 *
 * FIX-SUITE-DB-HYGIENE: this suite only READS the canonical seed body of
 * share-e2e-figures (five figures, one authored #wide marker); the fixture
 * rows are owned by the repository seed, never rewritten here. FIX-E2E-MUTEX
 * (REGATE R1): ONLY AC-3's physical blob-rename window takes the shared
 * cross-project blob mutex — it is the one section whose assertions must
 * observe the mutated state. The page-level tests (AC-1/2/4) run OUTSIDE the
 * mutex — holding it across page open + scroll + image-settle measured 20-31s
 * per section under parallel load and convoyed every queued test past the
 * 30s per-test budget — and tolerate a concurrent sanctioned window through
 * `settleReaderImagesLoaded` (heal + cache-busted re-request) instead.
 */

const SHARE_TOKEN = "share-e2e-figures";
const PUBLIC_BASE_URL = process.env.E2E_BASE_URL ?? "http://127.0.0.1:8788";
const ORIGIN_BASE_URL = process.env.E2E_ORIGIN_URL ?? "http://127.0.0.1:4111";
const ARTIFACTS_DIR = artifactDir("DESIGN-002");

/** Inline reading-column images only — the popover enlargement clones are
 * outside `figure > button`, so they never pollute these counts. */
const INLINE_IMG = "figure > button > img.doc-figure-img";
const FULL_BLEED_MARKER = 'figure[data-full-bleed="true"]';
const UNAVAILABLE_TEXT = "(image unavailable)";
const MAX_RATIO_DELTA = 0.02;

/** Scroll through the whole document so `loading="lazy"` figures request
 * their bytes, then let in-flight requests settle. The canonical seed body
 * is a long-form document: its figures sit many viewports down, so lazy
 * images never fire without scrolling.
 *
 * FIX-DESIGN002-TIMEOUT-ENVELOPE (REGATE-WEB-009-R4): `skipTrailingSettle`
 * drops only the FIXED 250 ms sleep after the scroll pass. Callers whose
 * next step is an active `expect.poll` on the real image state do not need
 * a fixed wait in front of it — the poll itself waits for the real
 * condition. Default behaviour (sleep included) is unchanged for every
 * existing caller. */
async function scrollThroughDocument(
  page: Page,
  opts: { skipTrailingSettle?: boolean } = {},
): Promise<void> {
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
        setTimeout(step, 40);
      };
      step();
    });
  });
  await page.waitForLoadState("load");
  if (opts.skipTrailingSettle !== true) {
    await page.waitForTimeout(250);
  }
}

function saveScreenshot(page: Page, name: string): Promise<string> {
  mkdirSync(ARTIFACTS_DIR, { recursive: true });
  const file = path.join(ARTIFACTS_DIR, name);
  return page.screenshot({ path: file }).then(() => file);
}

/** Records client-side runtime failures (uncaught page errors and console
 * errors) so a test can assert the page stayed silent.
 *
 * FIX-E2E-MUTEX: browser-GENERATED resource-load messages ("Failed to load
 * resource: …") are excluded — page tests deliberately run OUTSIDE the blob
 * mutex, so a page that overlaps a sanctioned blob-rename window logs one
 * transient asset 404/500 even though the window-tolerant settle then heals
 * the image and the load-count assertions still pin real delivery. Those
 * lines are browser network-log noise from sanctioned concurrency, not app
 * failures. Everything else — uncaught page errors and every app-originated
 * console.error — is still collected and asserted. */
function collectClientErrors(page: Page): () => string[] {
  const errors: string[] = [];
  const onConsole = (message: ConsoleMessage): void => {
    if (message.type() !== "error") return;
    const text = message.text();
    if (text.startsWith("Failed to load resource")) return;
    errors.push(text);
  };
  const onPageError = (error: Error): void => {
    errors.push(String(error));
  };
  page.on("console", onConsole);
  page.on("pageerror", onPageError);
  return () => {
    page.off("console", onConsole);
    page.off("pageerror", onPageError);
    return errors;
  };
}

/** Resolve one seeded blob's real filesystem path AND its file-object id
 * through real Postgres: document_assets -> file_objects.storage_path, joined
 * against the real blob root when the stored path is relative. Uses the shared
 * nonprod-guarded database resolution (FIX-SUITE-DB-HYGIENE) and the same
 * blob-root default the harness boots the origin with (HOLO_BLOB_ROOT → repo
 * .tmp/holocron-blobs). The file-object id is what the Worker's asset route
 * is rewarmed with after the rename window. */
function resolveSeededBlob(): { blobPath: string; fileObjectId: string } {
  const databaseUrl = readerDatabaseUrl();
  const row = execFileSync(
    "psql",
    [
      databaseUrl,
      "--tuples-only",
      "--no-align",
      "--field-separator",
      "\t",
      "--command",
      `SELECT coalesce(f.storage_path, ''), f.id::text FROM document_assets a
       JOIN documents d ON d.id::text = a.document_id
       JOIN file_objects f ON f.id::text = a.file_object_id
       WHERE d.share_token = '${SHARE_TOKEN}'
       ORDER BY a.created_at, f.id LIMIT 1`,
    ],
    { encoding: "utf8" },
  ).trim();
  const [storagePath, fileObjectId] = row.split("\t");
  if (!storagePath || !fileObjectId) {
    throw new Error(
      `No document_assets row for ${SHARE_TOKEN}: the seed fixture is missing`,
    );
  }
  const blobRoot =
    process.env.E2E_BLOB_ROOT ??
    process.env.HOLO_BLOB_HOST_PATH ??
    process.env.HOLO_BLOB_ROOT ??
    path.resolve(process.cwd(), "../../.tmp/holocron-blobs");
  const blobPath = path.isAbsolute(storagePath)
    ? storagePath
    : path.resolve(blobRoot, storagePath);
  if (!existsSync(blobPath)) {
    throw new Error(
      `Resolved seeded blob does not exist on the real filesystem: ${blobPath}`,
    );
  }
  return { blobPath, fileObjectId };
}

test.describe("DESIGN-002 figure treatment on the public reader", () => {
  test("DESIGN-002 AC-1: five figures load with computed contain, true intrinsic ratios, and exactly one authored full-bleed marker", async ({
    page,
  }) => {
    const clientErrors = collectClientErrors(page);
    // FIX-E2E-MUTEX: no mutex here (REGATE R1 — page-level sections must not
    // hold the blob mutex). A sanctioned blob-mutation window that overlaps
    // this page shows up as a transient broken image, which the settle poll
    // heals by cache-busted re-request after the window restores the blob and
    // rewarm-fixes the Worker cache; an image that never recovers still fails
    // the same full-strength assertion below.
    await measureFiveLoadedFigures(page, clientErrors);
  });

  async function measureFiveLoadedFigures(
    page: Page,
    clientErrors: () => string[],
  ): Promise<void> {
    await page.goto(`${PUBLIC_BASE_URL}/d/${SHARE_TOKEN}`, {
      waitUntil: "load",
    });
    // The canonical figures sit below the long-form prose; scroll so every
    // lazy figure requests its bytes before the load count is measured.
    await scrollThroughDocument(page);

    const inlineImages = page.locator(INLINE_IMG);
    await expect(inlineImages).toHaveCount(5);

    // All five real image responses must have landed: no zero-natural-width
    // placeholder may survive the wait. Window-tolerant settle (see above).
    const settled = await settleReaderImagesLoaded(page, {
      selector: INLINE_IMG,
    });
    console.log(
      `DESIGN-002 AC-1 settle total=${settled.total} loaded=${settled.loaded} broken=${settled.broken} healed=${settled.healed}`,
    );
    expect(settled.loaded, "five decoded inline figures").toBe(5);
    expect(settled.broken, "no image left broken").toBe(0);

    const probe = await inlineImages.evaluateAll((elements) =>
      elements.map((element) => {
        const img = element as HTMLImageElement;
        const natural = img.naturalWidth / img.naturalHeight;
        const box = img.getBoundingClientRect();
        const displayed = box.width / box.height;
        return {
          objectFit: getComputedStyle(img).objectFit,
          naturalWidth: img.naturalWidth,
          naturalWidthZero: img.naturalWidth === 0,
          ratioDelta: Math.abs(natural - displayed),
        };
      }),
    );

    const computedContainCount = probe.filter(
      (p) => p.objectFit === "contain",
    ).length;
    const naturalWidthZeroCount = probe.filter(
      (p) => p.naturalWidthZero,
    ).length;
    const ratioPassCount = probe.filter(
      (p) => p.ratioDelta < MAX_RATIO_DELTA,
    ).length;
    const maxRatioDelta = Math.max(...probe.map((p) => p.ratioDelta));
    const fullBleedMarkerCount = await page.locator(FULL_BLEED_MARKER).count();

    console.log(
      `DESIGN-002 AC-1 image_count=${probe.length} computed_contain_count=${computedContainCount} ratio_pass_count=${ratioPassCount} max_ratio_delta=${maxRatioDelta.toFixed(4)} full_bleed_marker_count=${fullBleedMarkerCount} natural_width_zero_count=${naturalWidthZeroCount}`,
    );

    expect(probe).toHaveLength(5); // image_count=5
    expect(naturalWidthZeroCount).toBe(0);
    expect(computedContainCount).toBe(5); // computed_contain_count=5
    expect(ratioPassCount).toBe(5); // ratio_pass_count=5
    expect(maxRatioDelta).toBeLessThan(MAX_RATIO_DELTA);
    expect(fullBleedMarkerCount).toBe(1); // full_bleed_marker_count=1

    await saveScreenshot(page, "ac-1-figures-contained.png");
    expect(clientErrors()).toEqual([]);
  }

  test("DESIGN-002 AC-2: rendered captions and alt attributes match the origin's authored three-tier contract", async ({
    page,
  }) => {
    // FIX-E2E-MUTEX: no mutex (REGATE R1). Caption/alt assertions grade
    // server-rendered DOM, not image bytes; an incidental asset request that
    // lands inside a sanctioned blob-mutation window is cache-repaired by the
    // window's own in-mutex rewarm, so nothing here can capture a poisoned
    // state.
    await assertCaptionTiers(page);
  });

  async function assertCaptionTiers(page: Page): Promise<void> {
    // Derive expectations from the REAL origin JSON, never from a canned
    // literal: a duplicated or hand-rolled caption list cannot pass this.
    const originResponse = await fetch(
      `${ORIGIN_BASE_URL}/article/${SHARE_TOKEN}`,
      { headers: { Accept: "application/json" } },
    );
    expect(originResponse.ok).toBe(true);
    const payload = (await originResponse.json()) as { content?: string };
    const markdown = payload.content ?? "";
    const authoredFigures = [
      ...markdown.matchAll(/!\[([^\]]*)\]\(([^)\s]+)(?:\s+"([^"]*)")?\)/g),
    ].map((match) => {
      // Tier rules (07-ui-infrastructure.md:140):
      // (1) ![alt](src "title") -> caption = title (with #wide stripped),
      //     img alt = alt
      // (2) ![alt](src)          -> caption = alt, img alt = ""
      // (3) ![](src)             -> no caption, img alt = ""
      let caption: string | undefined = match[3];
      if (caption?.includes("#wide")) {
        caption = caption.replace(/#wide/g, "").trim() || undefined;
      }
      const alt = match[1] ?? "";
      let expectedCaption: string | undefined;
      let expectedAlt = alt;
      if (caption) {
        expectedCaption = caption;
      } else if (alt) {
        expectedCaption = alt;
        expectedAlt = "";
      }
      return { expectedCaption, expectedAlt };
    });

    await page.goto(`${PUBLIC_BASE_URL}/d/${SHARE_TOKEN}`, {
      waitUntil: "load",
    });

    const rendered = await page.evaluate(() =>
      [...document.querySelectorAll("figure")].map((figure) => ({
        caption:
          figure
            .querySelector("figcaption")
            ?.textContent?.trim()
            .replace(/\s+/g, " ") ?? null,
        alt: figure.querySelector("button > img")?.getAttribute("alt") ?? null,
      })),
    );

    const figuresWithCaptions = rendered.filter((r) => r.caption !== null);
    const captionMatchCount = rendered.filter(
      (r, index) =>
        r.caption !== null &&
        r.caption === authoredFigures[index]?.expectedCaption,
    ).length;
    const altMatchCount = rendered.filter(
      (r, index) => r.alt === authoredFigures[index]?.expectedAlt,
    ).length;
    const accessibleNames = rendered.map((r) => r.caption ?? r.alt ?? "");
    const duplicateAccessibleNameCount =
      accessibleNames.length - new Set(accessibleNames).size;
    const wideLeakCount = rendered.filter((r) =>
      r.caption?.includes("#wide"),
    ).length;

    console.log(
      `DESIGN-002 AC-2 figure_count=${rendered.length} figcaption_count=${figuresWithCaptions.length} caption_match_count=${captionMatchCount} alt_match_count=${altMatchCount} duplicate_accessible_name_count=${duplicateAccessibleNameCount} wide_leak_count=${wideLeakCount}`,
    );

    expect(rendered).toHaveLength(5); // figure_count=5
    expect(figuresWithCaptions).toHaveLength(5); // figcaption_count=5
    expect(captionMatchCount).toBe(5); // caption_match_count=5
    expect(altMatchCount).toBe(5);
    expect(duplicateAccessibleNameCount).toBe(0); // alt never announced twice
    expect(wideLeakCount).toBe(0); // caption_text_contains="#wide" never
  }

  test("DESIGN-002 AC-3: one renamed real blob leaves one caption-preserving unavailable frame while four figures stay loaded", async ({
    page,
  }) => {
    // FIX-DESIGN002-TIMEOUT-ENVELOPE (REGATE-WEB-009-R4): under the default
    // parallel-decode envelope this — the suite's longest chromium section
    // (two page loads + two scroll passes + a live blob-rename window + a
    // final asset-cache rewarm) — was killed at the shared 30s per-test
    // budget AFTER it had already printed its fully expected end state
    // (broken_frame_count=1, loaded_image_count=4; REGATE-R4 run-1, 30.1s
    // timeout with every remaining assertion about to pass). Normal runtime
    // is ~8-11s, so this declares 45s (~1.5x the observed 30.1s outlier,
    // ~4-5x the median) of per-test headroom instead of weakening anything:
    // the unavailable-state poll keeps its full 20s budget, every assertion
    // below is unchanged, and the suite-wide defaults (per-test timeout,
    // worker count) are untouched.
    test.setTimeout(45_000);
    // FIX-SUITE-DB-HYGIENE / FIX-E2E-MUTEX: the physical rename window is
    // serialized with every other blob mutation window (shared mutex) — this
    // is the sanctioned long-held section, because its assertions must
    // observe the MUTATED state (blob absent on the real filesystem). The
    // window always ends inside the mutex with the blob restored and the
    // Worker's asset-route cache rewarmed, so no other test can observe it.
    await withBlobMutex(async () => {
      await renameOneBlobAndAssertUnavailableFrame(page);
    });
  });

  async function renameOneBlobAndAssertUnavailableFrame(
    page: Page,
  ): Promise<void> {
    const blob = resolveSeededBlob();
    const blobPath = blob.blobPath;
    const hiddenBlobPath = `${blobPath}.unavailable-for-design-002`;
    renameSync(blobPath, hiddenBlobPath);
    try {
      await page.goto(`${PUBLIC_BASE_URL}/d/${SHARE_TOKEN}`, {
        waitUntil: "load",
      });
      // FIX-DESIGN002-TIMEOUT-ENVELOPE: both scroll passes skip the fixed
      // trailing settle sleep — the reload below re-requests every image
      // anyway, and the unavailable-state poll after the second pass
      // actively waits for the real condition, so a fixed wait in between
      // adds latency without strengthening any observation.
      await scrollThroughDocument(page, { skipTrailingSettle: true });
      // Hard reload so every inline image re-requests against the real
      // asset route with the blob gone from the real filesystem, then scroll
      // again — lazy figures below the fold never re-request otherwise.
      await page.reload({ waitUntil: "load" });
      await scrollThroughDocument(page, { skipTrailingSettle: true });

      const inlineImages = page.locator(INLINE_IMG);
      await expect(inlineImages).toHaveCount(5);
      // FIX-SUITE-DB-HYGIENE engine-proof predicate: settle until exactly one
      // inline image has FAILED (complete but never decoded — the renamed
      // blob) and the other four have really decoded. The "(image unavailable)"
      // ::after readout below is then taken on the one broken frame only
      // (a broken image renders its ::after in every engine; a loaded image
      // is replaced content, whose pseudo computed value is engine-specific).
      // No healing here on purpose: inside this mutation window the broken
      // victim is the state under test, so the settle must observe it raw.
      await expect
        .poll(
          async () =>
            inlineImages.evaluateAll((elements) => {
              const imgs = elements.map(
                (element) => element as HTMLImageElement,
              );
              return {
                broken: imgs.filter(
                  (img) => img.complete && img.naturalWidth === 0,
                ).length,
                loaded: imgs.filter(
                  (img) => img.complete && img.naturalWidth > 0,
                ).length,
              };
            }),
          { timeout: 20_000 },
        )
        .toEqual({ broken: 1, loaded: 4 });

      const states = await inlineImages.evaluateAll((elements) =>
        elements.map((element) => {
          const img = element as HTMLImageElement;
          return {
            broken: img.complete && img.naturalWidth === 0,
            loaded: img.complete && img.naturalWidth > 0,
            unavailableContent: getComputedStyle(img, "::after").content,
            caption:
              img
                .closest("figure")
                ?.querySelector("figcaption")
                ?.textContent?.trim() ?? null,
          };
        }),
      );

      const brokenFrames = states.filter((s) => s.broken);
      const loadedImageCount = states.filter((s) => s.loaded).length;
      const brokenFrameUnavailableTextCount = brokenFrames.filter(
        (s) => s.unavailableContent === `"${UNAVAILABLE_TEXT}"`,
      ).length;

      console.log(
        `DESIGN-002 AC-3 unavailable_text="${UNAVAILABLE_TEXT}" broken_frame_count=${brokenFrames.length} broken_frame_unavailable_text_count=${brokenFrameUnavailableTextCount} loaded_image_count=${loadedImageCount}`,
      );

      // Exactly one broken frame; it renders the unavailable line in place;
      // its caption is retained; the other four figures stay loaded.
      expect(brokenFrames.length, "broken frame count").toBe(1);
      expect(
        brokenFrameUnavailableTextCount,
        "the broken frame renders the unavailable text",
      ).toBe(1); // unavailable_text_count=1
      expect(loadedImageCount).toBe(4); // loaded_image_count=4
      expect(
        brokenFrames[0]?.caption,
        "caption retained on the broken frame",
      ).not.toBeNull();

      await saveScreenshot(page, "ac-3-unavailable-slot.png");
    } finally {
      // The real blob is restored no matter how the assertions end.
      if (existsSync(hiddenBlobPath)) {
        renameSync(hiddenBlobPath, blobPath);
      }
      // Overwrite any missing-blob 404 the Worker's public 60s cache captured
      // during the window, so no later reader is poisoned by the transient.
      await rewarmAssetRouteCache({
        workerBaseUrl: PUBLIC_BASE_URL,
        token: SHARE_TOKEN,
        fileObjectId: blob.fileObjectId,
      });
    }
  }

  test("DESIGN-002 AC-4: the native popover opens and closes through the platform with zero client state", async ({
    page,
  }) => {
    // FIX-E2E-MUTEX: no mutex (REGATE R1). Popover lifecycle assertions grade
    // DOM interaction, not image bytes; incidental in-window asset requests
    // are cache-repaired by the window's own in-mutex rewarm.
    await assertNativePopoverLifecycle(page);
  });

  async function assertNativePopoverLifecycle(page: Page): Promise<void> {
    const clientErrors = collectClientErrors(page);
    await page.goto(`${PUBLIC_BASE_URL}/d/${SHARE_TOKEN}`, {
      waitUntil: "load",
    });

    const triggers = page.locator("figure > button[popovertarget]");
    await expect(triggers).toHaveCount(5); // trigger_count=5

    const triggerTargetMatchCount = await triggers.evaluateAll(
      (buttons) =>
        buttons.filter((button) => {
          const target = document.getElementById(
            button.getAttribute("popovertarget") ?? "",
          );
          return target?.matches("[popover]") ?? false;
        }).length,
    );
    expect(triggerTargetMatchCount).toBe(5);

    await triggers.first().click();

    // Native :popover-open matched by the browser's own selector engine.
    const openAfterActivation = await page.evaluate(
      () =>
        [...document.querySelectorAll("[popover]")].filter((el) =>
          el.matches(":popover-open"),
        ).length,
    );
    expect(openAfterActivation).toBe(1); // open_popover_count_after_activation=1

    const firstTargetId = await triggers.first().getAttribute("popovertarget");
    const openedId = await page.evaluate(() =>
      [...document.querySelectorAll("[popover]")]
        .filter((el) => el.matches(":popover-open"))
        .map((el) => el.id)
        .at(0),
    );
    expect(openedId).toBe(firstTargetId);

    await saveScreenshot(page, "ac-4-popover-open.png");

    await page.keyboard.press("Escape");
    const openAfterEscape = await page.evaluate(
      () =>
        [...document.querySelectorAll("[popover]")].filter((el) =>
          el.matches(":popover-open"),
        ).length,
    );
    expect(openAfterEscape).toBe(0); // open_popover_count_after_escape=0

    expect(clientErrors()).toEqual([]); // client_error_count=0
  }
});
