import { expect, type Locator, test } from "@playwright/test";

/**
 * READ04-003 — the reading-progress rail gets a product-owned measurement
 * hook (`[data-reading-progress]`) so tests and gates bind to product intent
 * instead of to `.reading-progress-rail-fill`, a styling class a restyle
 * could delete out from under them.
 *
 * Pattern source: DESIGN-006's landed `data-provenance-band`
 * (`packages/web/components/molecules/ProvenanceHeader.tsx`) — a data
 * attribute with NO CSS rule bound to it. This spec proves the same shape
 * for the rail:
 *
 *   - the hook exists exactly once and its computed `scaleX` (matrix
 *     component `a`) sweeps from near 0 at the top of the document to near 1
 *     at the bottom, driven entirely by the existing
 *     `animation-timeline: scroll(root block)` binding (untouched by this
 *     task);
 *   - removing the attribute at runtime changes no computed style, proving
 *     no CSS rule targets it;
 *   - the hook carries no role and no accessible name, and sits inside the
 *     rail's `aria-hidden` container;
 *   - the literal `data-reading-progress` occurs exactly once in the
 *     Worker's server-rendered HTML, on the same element as the fill class.
 *
 * This task owns no locked flow's spec (see the task file, "Boundary
 * contracts") — the behavioural phone-progress proof lives in READ04-006.
 * These four cases are the no-CSS-bound / accessibility / wire-bytes
 * guarantees this file exists to hold.
 *
 * Environment: `E2E_BASE_URL` points at the built Worker (default
 * `http://127.0.0.1:8788`, never booted here — see `playwright.config.ts`).
 * The seeded long-form document `share-e2e-long` must already be published
 * in the non-production Postgres the Worker reads.
 */

const BASE_URL = (process.env.E2E_BASE_URL ?? "http://127.0.0.1:8788").replace(
  /\/+$/,
  "",
);
const VIEWPORT = { width: 1440, height: 900 } as const;
const HOOK_SELECTOR = "[data-reading-progress]";
const DOCUMENT_TITLE = "Edge Inference Cost Curves";

// Success-state thresholds (task file "Success state"): the rail's computed
// scaleX must read as visually-zero at the top of the document and
// visually-complete at the bottom. Named per the task's coding standard.
const TOP_SCALE_MAX = 0.02;
const BOTTOM_SCALE_MIN = 0.98;

/** The five computed properties that position or paint the fill (TC-3/TC-7). */
const PAINT_PROPERTIES = [
  "transform",
  "backgroundColor",
  "opacity",
  "position",
  "height",
] as const;

/** Parse the `a` (scaleX) component out of a computed `matrix(...)` transform. */
function matrixA(transform: string): number {
  if (transform === "none") {
    // Defensive fallback only: the scroll-driven animation is expected to
    // report a real matrix from first paint, so "none" should never occur.
    return 1;
  }
  const match = /matrix\(([^,]+),/.exec(transform);
  if (!match) {
    throw new Error(`unparseable computed transform: ${transform}`);
  }
  return Number.parseFloat(match[1]);
}

async function readMatrixA(locator: Locator): Promise<number> {
  const transform = await locator.evaluate(
    (el) => getComputedStyle(el).transform,
  );
  return matrixA(transform);
}

test.describe("reading-progress-hook", () => {
  test("READ04-003 the hook exists once and sweeps 0 to 1", async ({
    browser,
  }) => {
    const context = await browser.newContext({ viewport: VIEWPORT });
    const page = await context.newPage();
    try {
      const response = await page.goto(`/d/share-e2e-long`, {
        waitUntil: "load",
      });
      expect(response?.status(), "status: 200").toBe(200);
      await expect(
        page.locator(".reading-title"),
        "the seeded long document title renders",
      ).toContainText(DOCUMENT_TITLE);

      const hook = page.locator(HOOK_SELECTOR);
      await expect(
        hook,
        "[data-reading-progress] resolves to exactly one element",
      ).toHaveCount(1);

      const topA = await readMatrixA(hook);
      expect(
        topA,
        `top scaleX must be <= ${TOP_SCALE_MAX} (measured ${topA})`,
      ).toBeLessThanOrEqual(TOP_SCALE_MAX);

      await page.evaluate(() => {
        window.scrollTo(0, document.documentElement.scrollHeight);
      });
      await page.waitForFunction(
        ({ selector, threshold }) => {
          const el = document.querySelector(selector);
          if (!el) return false;
          const match = /matrix\(([^,]+),/.exec(getComputedStyle(el).transform);
          return match ? Number.parseFloat(match[1]) >= threshold : false;
        },
        { selector: HOOK_SELECTOR, threshold: BOTTOM_SCALE_MIN },
      );
      const bottomA = await readMatrixA(hook);
      expect(
        bottomA,
        `bottom scaleX must be >= ${BOTTOM_SCALE_MIN} (measured ${bottomA})`,
      ).toBeGreaterThanOrEqual(BOTTOM_SCALE_MIN);

      console.log(
        `reading-progress-hook sweep top_a=${topA.toFixed(4)} bottom_a=${bottomA.toFixed(4)}`,
      );
    } finally {
      await context.close();
    }
  });

  test("READ04-003 no CSS rule targets the measurement attribute", async ({
    browser,
  }) => {
    const context = await browser.newContext({ viewport: VIEWPORT });
    const page = await context.newPage();
    try {
      const response = await page.goto(`/d/share-e2e-long`, {
        waitUntil: "load",
      });
      expect(response?.status(), "status: 200").toBe(200);

      const hook = page.locator(HOOK_SELECTOR);
      await expect(hook).toHaveCount(1);

      // Pin to this exact DOM node via an ElementHandle before mutating it —
      // `hook` re-resolves `[data-reading-progress]` on every interaction,
      // and removing that very attribute below would leave the locator with
      // no match to wait on, hanging the second read indefinitely.
      const element = await hook.elementHandle();
      if (!element) {
        throw new Error(
          "the hook element vanished before its computed style could be captured",
        );
      }

      const readPaintProperties = (el: Element, props: string[]) => {
        const computed = getComputedStyle(el) as unknown as Record<
          string,
          string
        >;
        const result: Record<string, string> = {};
        for (const prop of props) result[prop] = computed[prop];
        return result;
      };

      const before = await element.evaluate(
        readPaintProperties,
        PAINT_PROPERTIES as unknown as string[],
      );

      await element.evaluate((el) => {
        el.removeAttribute("data-reading-progress");
      });

      const after = await element.evaluate(
        readPaintProperties,
        PAINT_PROPERTIES as unknown as string[],
      );

      expect(
        after,
        "removing data-reading-progress must not change any of the five captured computed properties",
      ).toEqual(before);

      console.log(
        `reading-progress-hook no-css-bound before=${JSON.stringify(before)} after=${JSON.stringify(after)}`,
      );
    } finally {
      await context.close();
    }
  });

  test("READ04-003 the hook adds no role and no accessible name", async ({
    browser,
  }) => {
    const context = await browser.newContext({ viewport: VIEWPORT });
    const page = await context.newPage();
    try {
      const response = await page.goto(`/d/share-e2e-long`, {
        waitUntil: "load",
      });
      expect(response?.status(), "status: 200").toBe(200);

      const hook = page.locator(HOOK_SELECTOR);
      await expect(hook).toHaveCount(1);

      const role = await hook.evaluate((el) => el.getAttribute("role"));
      expect(role, "the hook must carry no role").toBeNull();

      const ariaLabel = await hook.evaluate((el) =>
        el.getAttribute("aria-label"),
      );
      const ariaLabelledBy = await hook.evaluate((el) =>
        el.getAttribute("aria-labelledby"),
      );
      expect(ariaLabel, "the hook must carry no aria-label").toBeNull();
      expect(
        ariaLabelledBy,
        "the hook must carry no aria-labelledby",
      ).toBeNull();

      const hasAriaHiddenAncestor = await hook.evaluate(
        (el) => el.closest("[aria-hidden]") !== null,
      );
      expect(
        hasAriaHiddenAncestor,
        "the hook must sit inside an aria-hidden ancestor",
      ).toBe(true);

      const snapshot = await page
        .locator("[data-public-surface]")
        .ariaSnapshot();
      expect(
        /progress/i.test(snapshot),
        `the accessibility tree must name nothing 'progress' (snapshot: ${snapshot})`,
      ).toBe(false);

      console.log(
        `reading-progress-hook a11y role=${role} aria_label=${ariaLabel} aria_hidden_ancestor=${hasAriaHiddenAncestor}`,
      );
    } finally {
      await context.close();
    }
  });

  test("READ04-003 the hook ships in the server response", async ({
    request,
    browser,
  }) => {
    // Anonymous, non-browser: no cookies, no storage, no script engine.
    const response = await request.get(`${BASE_URL}/d/share-e2e-long`);
    expect(response.status(), "status: 200").toBe(200);
    const body = await response.text();
    expect(body.length, "non-empty server response").toBeGreaterThan(0);

    // House pattern (public-reader-server-only.spec.ts AC-4): parse the REAL
    // response bytes with a JS-disabled context and query the DOM, rather
    // than string-matching the raw body — the wire bytes also carry the RSC
    // hydration payload, which re-serializes every prop as JSON text and
    // would double-count a literal string match on the attribute name.
    const context = await browser.newContext({ javaScriptEnabled: false });
    const page = await context.newPage();
    try {
      await page.setContent(body, { waitUntil: "load", timeout: 15_000 });

      const hook = page.locator(HOOK_SELECTOR);
      await expect(
        hook,
        "[data-reading-progress] resolves to exactly one element in the server response",
      ).toHaveCount(1);

      const hasFillClass = await hook.evaluate((el) =>
        el.classList.contains("reading-progress-rail-fill"),
      );
      expect(
        hasFillClass,
        "data-reading-progress must be on the same element as the fill class",
      ).toBe(true);

      console.log("reading-progress-hook wire-bytes hook_count=1");
    } finally {
      await context.close();
    }
  });
});
