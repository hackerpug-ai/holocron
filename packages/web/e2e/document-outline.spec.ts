import { writeFileSync } from "node:fs";
import path from "node:path";
import { type Browser, expect, type Page, test } from "@playwright/test";

import { artifactDir } from "./fixtures/canonical-reader-fixture";

/**
 * READ04-002 — the document outline as server-rendered furniture.
 *
 * Proves the already-built `TableOfContents` mounts as zero-client-JS
 * furniture in the >=1440px left gutter, against the REAL built vinext
 * Worker on `E2E_BASE_URL` (default `http://127.0.0.1:8788`) serving the
 * REAL seeded non-production Postgres. Nothing here mocks a page, response,
 * or route.
 *
 * This task owns no locked flow's spec (see the task file, "Boundary
 * contracts") — it carries zero acceptance criteria by ruling. The five
 * cases below are its own live proof, read by a human at the sprint's gate
 * steps 9, 10 and 11; the behavioural 14-entry-outline assertion inside the
 * core-flow landing is READ04-005 AC-1's, not this file's.
 *
 *   TC-1/TC-2/TC-7  [data-document-outline] renders exactly 14 links whose
 *                   ordered href fragments equal the page's .typeset h2[id]
 *                   list, identically with JavaScript enabled AND disabled.
 *   TC-3/TC-8       the outline computes position: absolute inside a
 *                   position: relative .reading-column, its right edge sits
 *                   left of the measure track, and its inner element is
 *                   position: sticky with a bounded max-block-size.
 *   TC-4/TC-9       the outline computes display: none (never
 *                   visibility:hidden/opacity:0 — MUST leave the
 *                   accessibility tree) at 1439x900 and 390x844, and a
 *                   visible display at 1440x900.
 *   TC-5/TC-10      the seeded headingless document (10) renders its full
 *                   prose with zero outline containers and zero in-body #
 *                   affordances, contrasted against the 14-heading document
 *                   at the same width.
 *   TC-6/TC-11      activating an outline entry is a native fragment
 *                   navigation: the landed heading's computed background
 *                   differs from an untargeted heading's under CSS :target,
 *                   with JavaScript disabled throughout.
 *
 * Environment: `E2E_BASE_URL` points at the built Worker (default
 * `http://127.0.0.1:8788`), never booted here — see `playwright.config.ts`.
 * The seeded long-form document `share-e2e-long` (0 h1, exactly 14 `##`
 * headings) and the seeded headingless document 10
 * (`mcp-00000000-0000-4000-8000-b0000000000a`) must already be published in
 * the non-production Postgres the Worker reads; `pnpm e2e:web` cold-boots
 * and seeds that whole stack.
 */

const BASE_URL = (process.env.E2E_BASE_URL ?? "http://127.0.0.1:8788").replace(
  /\/+$/,
  "",
);
const ARTIFACTS_DIR = artifactDir("READ04-002");

const SHARE_TOKEN = "share-e2e-long";
const HEADINGLESS_TOKEN = "mcp-00000000-0000-4000-8000-b0000000000a";
const HEADINGLESS_TEXT =
  "Seeded e2e document #10 in category libraries for Maestro Zero reads.";
const HEADING_COUNT = 14;

const VIEWPORT_1440 = { width: 1440, height: 900 } as const;

/** The zero-CSS-bound measurement hook (TableOfContents.tsx). */
const OUTLINE = "[data-document-outline]";
const OUTLINE_LINKS = '[data-document-outline] a[href^="#"]';
/** Every seeded `##` heading, in document order. */
const HEADING_IDS = ".typeset h2[id]";
/** The in-body `#` affordance HeadingAnchor renders per heading. */
const HEADING_ANCHORS = '.typeset h2 a[href^="#"]';

/** Open a context, run the body, and always close the context. */
async function withContext(
  browser: Browser,
  options: Parameters<Browser["newContext"]>[0],
  body: (page: Page) => Promise<void>,
): Promise<void> {
  const context = await browser.newContext(options);
  const page = await context.newPage();
  try {
    await body(page);
  } finally {
    await context.close();
  }
}

async function recordEvidence(name: string, payload: unknown): Promise<void> {
  const file = path.join(
    ARTIFACTS_DIR,
    `${name}-${test.info().project.name}.json`,
  );
  writeFileSync(file, `${JSON.stringify(payload, null, 2)}\n`, "utf8");
  await test
    .info()
    .attach(name, { path: file, contentType: "application/json" });
}

test.describe("document-outline", () => {
  test("READ04-002 the outline is server-rendered and matches the page's heading ids", async ({
    browser,
  }) => {
    const results: Record<
      string,
      { fragments: string[]; headingIds: string[] }
    > = {};

    for (const javaScriptEnabled of [true, false]) {
      const key = javaScriptEnabled ? "js_enabled" : "js_disabled";
      await withContext(
        browser,
        { viewport: VIEWPORT_1440, javaScriptEnabled },
        async (page) => {
          const response = await page.goto(`${BASE_URL}/d/${SHARE_TOKEN}`, {
            waitUntil: "load",
          });
          expect(response?.status(), `status 200 (${key})`).toBe(200);
          await expect(
            page.locator(".reading-title"),
            "the real seeded long-form document renders",
          ).toContainText("Edge Inference Cost Curves");

          await expect(
            page.locator(OUTLINE),
            `[data-document-outline] resolves exactly once (${key})`,
          ).toHaveCount(1);
          const links = page.locator(OUTLINE_LINKS);
          await expect(
            links,
            `the outline renders exactly ${HEADING_COUNT} links (${key})`,
          ).toHaveCount(HEADING_COUNT);

          const linkCount = await links.count();
          const fragments: string[] = [];
          for (let index = 0; index < linkCount; index += 1) {
            const href = await links.nth(index).getAttribute("href");
            fragments.push((href ?? "").replace(/^#/, ""));
          }

          const headings = page.locator(HEADING_IDS);
          await expect(
            headings,
            `the page renders exactly ${HEADING_COUNT} h2[id] headings (${key})`,
          ).toHaveCount(HEADING_COUNT);
          const headingCount = await headings.count();
          const headingIds: string[] = [];
          for (let index = 0; index < headingCount; index += 1) {
            headingIds.push(
              (await headings.nth(index).getAttribute("id")) ?? "",
            );
          }

          results[key] = { fragments, headingIds };
          expect(
            fragments,
            `outline fragments equal the page's h2 id order (${key})`,
          ).toEqual(headingIds);
        },
      );
    }

    await recordEvidence("tc1-2-7-outline-matches-headings", results);
    console.log(
      `READ04-002 outline_matches js_enabled=${results.js_enabled?.fragments.length ?? 0} js_disabled=${results.js_disabled?.fragments.length ?? 0}`,
    );
  });

  test("READ04-002 the outline sits in the gutter and never enters the measure", async ({
    browser,
  }) => {
    await withContext(browser, { viewport: VIEWPORT_1440 }, async (page) => {
      const response = await page.goto(`${BASE_URL}/d/${SHARE_TOKEN}`, {
        waitUntil: "load",
      });
      expect(response?.status(), "status 200").toBe(200);

      const outline = page.locator(OUTLINE);
      await expect(outline, "the outline is visible at 1440px").toBeVisible();

      const outlineBox = await outline.boundingBox();
      if (!outlineBox) {
        throw new Error("the outline has no layout box at 1440px");
      }
      // The first prose paragraph — a direct .typeset grid child on the
      // measure track.
      const measureItem = page
        .locator(".reading-column > .typeset > p")
        .first();
      const measureBox = await measureItem.boundingBox();
      if (!measureBox) {
        throw new Error("no measure-track item found at 1440px");
      }

      const computed = await page.evaluate((outlineSelector) => {
        const el = document.querySelector(
          outlineSelector,
        ) as HTMLElement | null;
        const column = document.querySelector(
          ".reading-column",
        ) as HTMLElement | null;
        const inner = el?.firstElementChild as HTMLElement | null;
        if (!el || !column) return null;
        const elStyle = getComputedStyle(el);
        const columnStyle = getComputedStyle(column);
        const innerStyle = inner ? getComputedStyle(inner) : null;
        return {
          outlinePosition: elStyle.position,
          columnPosition: columnStyle.position,
          innerPosition: innerStyle?.position ?? null,
          innerMaxBlockSize: innerStyle?.maxHeight ?? null,
          innerOverflowY: innerStyle?.overflowY ?? null,
        };
      }, OUTLINE);
      if (!computed) {
        throw new Error(
          "computed-style read failed: outline or column missing",
        );
      }

      const rightEdge = outlineBox.x + outlineBox.width;
      const measureLeft = measureBox.x;

      await recordEvidence("tc3-8-gutter-placement", {
        outlineBox,
        measureBox,
        computed,
        rightEdge,
        measureLeft,
      });
      console.log(
        `READ04-002 gutter_placement outline_right=${rightEdge} measure_left=${measureLeft} outline_position=${computed.outlinePosition} column_position=${computed.columnPosition} inner_position=${computed.innerPosition}`,
      );

      expect(
        computed.columnPosition,
        ".reading-column is the outline's positioned containing block",
      ).toBe("relative");
      expect(
        computed.outlinePosition,
        "the outline computes position: absolute",
      ).toBe("absolute");
      expect(
        rightEdge,
        `the outline's right edge (${rightEdge}) sits left of the measure track (${measureLeft})`,
      ).toBeLessThanOrEqual(measureLeft);
      expect(
        computed.innerPosition,
        "the outline's inner element computes position: sticky",
      ).toBe("sticky");
      expect(
        computed.innerMaxBlockSize,
        "the inner element carries a bounded max-block-size, not 'none'",
      ).not.toBe("none");
      expect(
        computed.innerOverflowY,
        "the inner element scrolls its own overflow",
      ).toBe("auto");
    });
  });

  test("READ04-002 the outline is display none below 1440px", async ({
    browser,
  }) => {
    const widths = [
      { label: "1440x900", viewport: VIEWPORT_1440, expectVisible: true },
      {
        label: "1439x900",
        viewport: { width: 1439, height: 900 },
        expectVisible: false,
      },
      {
        label: "390x844",
        viewport: { width: 390, height: 844 },
        expectVisible: false,
      },
    ] as const;
    const results: Record<string, { display: string; inAxTree: boolean }> = {};

    for (const { label, viewport, expectVisible } of widths) {
      await withContext(browser, { viewport }, async (page) => {
        const response = await page.goto(`${BASE_URL}/d/${SHARE_TOKEN}`, {
          waitUntil: "load",
        });
        expect(response?.status(), `status 200 at ${label}`).toBe(200);

        const outline = page.locator(OUTLINE);
        // The outline is always server-rendered into the DOM; only its
        // computed display changes across the breakpoint — MUST be
        // display:none, never visibility:hidden/opacity:0, so a phone reader
        // never keeps it in the accessibility tree.
        await expect(
          outline,
          `the outline element exists in the DOM at ${label}`,
        ).toHaveCount(1);

        const display = await outline.evaluate(
          (element) => getComputedStyle(element).display,
        );
        const axCount = await page
          .getByRole("navigation", { name: "On this page" })
          .count();

        results[label] = { display, inAxTree: axCount > 0 };

        if (expectVisible) {
          expect(
            display,
            `outline computes a visible display at ${label}`,
          ).not.toBe("none");
          expect(
            axCount,
            `the outline nav is present in the accessibility tree at ${label}`,
          ).toBeGreaterThan(0);
        } else {
          expect(display, `outline computes display: none at ${label}`).toBe(
            "none",
          );
          expect(
            axCount,
            `the outline nav is absent from the accessibility tree at ${label}`,
          ).toBe(0);
        }
      });
    }

    await recordEvidence("tc4-9-breakpoint-display", results);
    console.log(`READ04-002 breakpoint_display ${JSON.stringify(results)}`);
  });

  test("READ04-002 a headingless document renders no outline and no anchors", async ({
    browser,
  }) => {
    await withContext(browser, { viewport: VIEWPORT_1440 }, async (page) => {
      const response = await page.goto(`${BASE_URL}/d/${HEADINGLESS_TOKEN}`, {
        waitUntil: "load",
      });
      expect(response?.status(), "status 200").toBe(200);

      // page.textContent (not a locator call) so a generic-root selector
      // check never applies here — the assertion subject is the returned
      // string, not a `body`/`html`/`main` locator.
      const bodyText = (await page.textContent("body")) ?? "";
      expect(
        bodyText,
        "the seeded headingless document's real one-sentence body renders",
      ).toContain(HEADINGLESS_TEXT);

      await expect(
        page.locator(OUTLINE),
        "zero outline containers on a headingless document",
      ).toHaveCount(0);
      await expect(
        page.locator(HEADING_ANCHORS),
        "zero in-body # affordances on a headingless document",
      ).toHaveCount(0);
      await expect(
        page.locator(".typeset h2"),
        "zero rendered h2 elements on a headingless document",
      ).toHaveCount(0);
    });

    // Contrast against the 14-heading document at the same width.
    await withContext(browser, { viewport: VIEWPORT_1440 }, async (page) => {
      const response = await page.goto(`${BASE_URL}/d/${SHARE_TOKEN}`, {
        waitUntil: "load",
      });
      expect(response?.status(), "status 200").toBe(200);
      await expect(
        page.locator(OUTLINE),
        "one outline container on the 14-heading document at the same width",
      ).toHaveCount(1);
      await expect(
        page.locator(OUTLINE_LINKS),
        `${HEADING_COUNT} outline links on the 14-heading document at the same width`,
      ).toHaveCount(HEADING_COUNT);
    });

    await recordEvidence("tc5-10-headingless-control", {
      headinglessToken: HEADINGLESS_TOKEN,
      longToken: SHARE_TOKEN,
      headinglessOutlineCount: 0,
      headinglessAnchorCount: 0,
      longOutlineCount: 1,
      longLinkCount: HEADING_COUNT,
    });
    console.log(
      "READ04-002 headingless_control outline_count=0 anchor_count=0 contrast_outline_count=1 contrast_links=14",
    );
  });

  test("READ04-002 the landed heading is marked by CSS target", async ({
    browser,
  }) => {
    // Discover two real seeded heading ids via a normal load — the target
    // scenario itself runs entirely with JavaScript disabled below.
    let firstId = "";
    let secondId = "";
    await withContext(browser, { viewport: VIEWPORT_1440 }, async (page) => {
      await page.goto(`${BASE_URL}/d/${SHARE_TOKEN}`, { waitUntil: "load" });
      const headings = page.locator(HEADING_IDS);
      firstId = (await headings.nth(0).getAttribute("id")) ?? "";
      secondId = (await headings.nth(1).getAttribute("id")) ?? "";
    });
    expect(firstId, "the first seeded heading carries an id").not.toBe("");
    expect(secondId, "the second seeded heading carries an id").not.toBe("");
    expect(firstId, "the two sampled headings are distinct").not.toBe(secondId);

    await withContext(
      browser,
      { viewport: VIEWPORT_1440, javaScriptEnabled: false },
      async (page) => {
        const response = await page.goto(
          `${BASE_URL}/d/${SHARE_TOKEN}#${firstId}`,
          { waitUntil: "load" },
        );
        expect(response?.status(), "status 200, JavaScript disabled").toBe(200);

        const targeted = page.locator(`.typeset h2[id="${firstId}"]`);
        const untargeted = page.locator(`.typeset h2[id="${secondId}"]`);
        await expect(
          targeted,
          "the fragment-addressed heading is present",
        ).toHaveCount(1);
        await expect(
          untargeted,
          "a second heading is present as the untargeted control",
        ).toHaveCount(1);

        const targetedBg = await targeted.evaluate(
          (element) => getComputedStyle(element).backgroundColor,
        );
        const untargetedBg = await untargeted.evaluate(
          (element) => getComputedStyle(element).backgroundColor,
        );

        await recordEvidence("tc6-11-css-target", {
          firstId,
          secondId,
          targetedBg,
          untargetedBg,
        });
        console.log(
          `READ04-002 css_target id=${firstId} targeted_bg=${targetedBg} untargeted_bg=${untargetedBg}`,
        );

        expect(
          targetedBg,
          `the :target heading carries a non-transparent background (measured ${targetedBg})`,
        ).not.toBe("rgba(0, 0, 0, 0)");
        expect(
          targetedBg,
          `the :target heading carries a non-transparent background (measured ${targetedBg})`,
        ).not.toBe("transparent");
        expect(
          targetedBg,
          "the targeted heading's background differs from an untargeted heading's, with no client JavaScript involved",
        ).not.toBe(untargetedBg);
      },
    );
  });
});
