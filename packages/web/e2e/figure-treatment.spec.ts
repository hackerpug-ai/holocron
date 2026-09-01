import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, renameSync } from "node:fs";
import path from "node:path";

import { type ConsoleMessage, expect, type Page, test } from "@playwright/test";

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
 * - E2E_ARTIFACT_DIR where screenshots land, default .tmp/DESIGN-002
 */

const SHARE_TOKEN = "share-e2e-figures";
const PUBLIC_BASE_URL = process.env.E2E_BASE_URL ?? "http://127.0.0.1:8788";
const ORIGIN_BASE_URL = process.env.E2E_ORIGIN_URL ?? "http://127.0.0.1:4111";
const ARTIFACTS_DIR = path.resolve(
  process.cwd(),
  process.env.E2E_ARTIFACT_DIR ?? ".tmp/DESIGN-002",
);

/** Inline reading-column images only — the popover enlargement clones are
 * outside `figure > button`, so they never pollute these counts. */
const INLINE_IMG = "figure > button > img.doc-figure-img";
const FULL_BLEED_MARKER = 'figure[data-full-bleed="true"]';
const UNAVAILABLE_TEXT = "(image unavailable)";
const MAX_RATIO_DELTA = 0.02;

function saveScreenshot(page: Page, name: string): Promise<string> {
  mkdirSync(ARTIFACTS_DIR, { recursive: true });
  const file = path.join(ARTIFACTS_DIR, name);
  return page.screenshot({ path: file }).then(() => file);
}

/** Records client-side runtime failures (uncaught page errors and console
 * errors) so a test can assert the page stayed silent. */
function collectClientErrors(page: Page): () => string[] {
  const errors: string[] = [];
  const onConsole = (message: ConsoleMessage): void => {
    if (message.type() === "error") errors.push(message.text());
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

/** Resolve one seeded blob's real filesystem path through real Postgres:
 * document_assets -> file_objects.storage_path, joined against the real
 * blob root when the stored path is relative. */
function resolveSeededBlobPath(): string {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    throw new Error(
      "DATABASE_URL is required: AC-3 resolves the seeded blob through real Postgres",
    );
  }
  const row = execFileSync(
    "psql",
    [
      databaseUrl,
      "--tuples-only",
      "--no-align",
      "--command",
      `SELECT coalesce(f.storage_path, '') FROM document_assets a
       JOIN documents d ON d.id::text = a.document_id
       JOIN file_objects f ON f.id::text = a.file_object_id
       WHERE d.share_token = '${SHARE_TOKEN}'
       ORDER BY a.created_at, f.id LIMIT 1`,
    ],
    { encoding: "utf8" },
  ).trim();
  if (!row) {
    throw new Error(
      `No document_assets row for ${SHARE_TOKEN}: the seed fixture is missing`,
    );
  }
  const blobRoot =
    process.env.E2E_BLOB_ROOT ??
    process.env.HOLO_BLOB_HOST_PATH ??
    path.resolve(process.cwd(), ".data/holocron-blobs");
  const blobPath = path.isAbsolute(row) ? row : path.resolve(blobRoot, row);
  if (!existsSync(blobPath)) {
    throw new Error(
      `Resolved seeded blob does not exist on the real filesystem: ${blobPath}`,
    );
  }
  return blobPath;
}

test.describe("DESIGN-002 figure treatment on the public reader", () => {
  test("DESIGN-002 AC-1: five figures load with computed contain, true intrinsic ratios, and exactly one authored full-bleed marker", async ({
    page,
  }) => {
    const clientErrors = collectClientErrors(page);
    await page.goto(`${PUBLIC_BASE_URL}/d/${SHARE_TOKEN}`, {
      waitUntil: "load",
    });

    const inlineImages = page.locator(INLINE_IMG);
    await expect(inlineImages).toHaveCount(5);

    // All five real image responses must have landed: no zero-natural-width
    // placeholder may survive the wait.
    await expect
      .poll(
        async () =>
          inlineImages.evaluateAll(
            (elements) =>
              elements
                .map((element) => element as HTMLImageElement)
                .filter((img) => img.complete && img.naturalWidth > 0).length,
          ),
        { timeout: 20_000 },
      )
      .toBe(5);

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
  });

  test("DESIGN-002 AC-2: rendered captions and alt attributes match the origin's authored three-tier contract", async ({
    page,
  }) => {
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
  });

  test("DESIGN-002 AC-3: one renamed real blob leaves one caption-preserving unavailable frame while four figures stay loaded", async ({
    page,
  }) => {
    const blobPath = resolveSeededBlobPath();
    const hiddenBlobPath = `${blobPath}.unavailable-for-design-002`;
    renameSync(blobPath, hiddenBlobPath);
    try {
      await page.goto(`${PUBLIC_BASE_URL}/d/${SHARE_TOKEN}`, {
        waitUntil: "load",
      });
      // Hard reload so every inline image re-requests against the real
      // asset route with the blob gone from the real filesystem.
      await page.reload({ waitUntil: "load" });

      const inlineImages = page.locator(INLINE_IMG);
      await expect(inlineImages).toHaveCount(5);
      await expect
        .poll(
          async () =>
            inlineImages.evaluateAll(
              (elements) =>
                elements.filter(
                  (element) => (element as HTMLImageElement).complete,
                ).length,
            ),
          { timeout: 20_000 },
        )
        .toBe(5);

      const states = await inlineImages.evaluateAll((elements) =>
        elements.map((element) => {
          const img = element as HTMLImageElement;
          return {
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

      const unavailableTextCount = states.filter(
        (s) => s.unavailableContent === `"${UNAVAILABLE_TEXT}"`,
      ).length;
      const loadedImageCount = states.filter((s) => s.loaded).length;
      const retainedCaptionCount = states.filter(
        (s) => s.unavailableContent === `"${UNAVAILABLE_TEXT}"` && s.caption,
      ).length;

      console.log(
        `DESIGN-002 AC-3 unavailable_text="${UNAVAILABLE_TEXT}" unavailable_text_count=${unavailableTextCount} loaded_image_count=${loadedImageCount} retained_caption_count=${retainedCaptionCount}`,
      );

      const unavailableIndex = states.findIndex(
        (s) => s.unavailableContent === `"${UNAVAILABLE_TEXT}"`,
      );
      expect(unavailableIndex).toBeGreaterThanOrEqual(0);
      expect(unavailableTextCount).toBe(1); // unavailable_text_count=1
      expect(loadedImageCount).toBe(4); // loaded_image_count=4
      expect(retainedCaptionCount).toBe(1); // retained_caption_count=1
      expect(states[unavailableIndex]?.caption).not.toBeNull();

      await saveScreenshot(page, "ac-3-unavailable-slot.png");
    } finally {
      // The real blob is restored no matter how the assertions end.
      if (existsSync(hiddenBlobPath)) {
        renameSync(hiddenBlobPath, blobPath);
      }
    }
  });

  test("DESIGN-002 AC-4: the native popover opens and closes through the platform with zero client state", async ({
    page,
  }) => {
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
  });
});
