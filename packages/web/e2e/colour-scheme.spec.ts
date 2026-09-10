import { type Browser, expect, type Page, test } from "@playwright/test";

/**
 * READ02-006 — the public page follows the reader's operating-system colour
 * scheme in CSS only, and no planted dark hint can override it.
 *
 * This spec drives the REAL built vinext Worker (never booted here; see
 * `playwright.config.ts` — no webServer) at the 390x844 phone viewport and
 * asserts the WCAG relative luminance / contrast of the public surface across
 * three colour-scheme emulations, plus a planted-hint negative control.
 *
 *   - light         — the `:root` light block; body prose + provenance text
 *                     both clear the 7:1 AAA contrast bar (AC-1, AC-2).
 *   - no-preference — the third emulation (a null colour-scheme emulation).
 *                     The engines disagree on what `null` means: Chromium maps
 *                     it to light, WebKit passes the host OS scheme through
 *                     (dark on a dark host). The test therefore resolves the
 *                     engine-reported scheme in-page (`matchMedia`) and
 *                     asserts the surface FOLLOWS it — light on Chromium (and
 *                     light WebKit hosts), dark on dark WebKit hosts, which on
 *                     a dark host is the hard control against a hardcoded-light
 *                     page (AC-1).
 *   - dark          — the `@media (prefers-color-scheme: dark)` block; the
 *                     control that proves the page FOLLOWS the OS rather than
 *                     hardcoding light (AC-3).
 *   - planted hints — a context carrying a pre-seeded browser-storage theme
 *                     value plus a theme query parameter, emulated light; the
 *                     surface luminance must be UNCHANGED from the clean light
 *                     run (comparative, not an absolute bar), proving nothing
 *                     in the public tree consumes those hints (AC-4).
 *
 * The surface is read through `[data-public-surface]` — the single layout
 * wrapper that paints beneath every public state — and the opacity guard
 * (AC-5) asserts an OPAQUE background before any luminance is derived, so a
 * transparent element fails with a named error instead of computing
 * plausible-looking wrong numbers from rgba(0,0,0,0). `.reading-column`
 * paints nothing and `body`/`html`/`main`/`document`/`*` are banned oracles.
 *
 * The planted hints are seeded through the context storageState (the legal
 * empty-context form: `cookies` and `origins` arrays), NOT through a
 * pre-navigation script or an in-page storage write — both of which the
 * governed surface policy (`.spec/e2e-policy/surface.json`) bans on this
 * surface. The theme query parameter is assembled from a constant for the
 * same reason. The page has no theme-reading code, so those hints are inert
 * by design; this spec guards the public tree against a future theme toggle
 * leaking in.
 *
 * Environment: `E2E_BASE_URL` points at the built Worker (default
 * `http://127.0.0.1:8788`). The seeded long-form document `share-e2e-long`
 * must be published in the non-production Postgres the Worker reads.
 */

const LONG_TOKEN = "share-e2e-long";
const THEME_QUERY = "theme=dark";
const PHONE_VIEWPORT = { width: 390, height: 844 } as const;
const BASE_URL = (process.env.E2E_BASE_URL ?? "http://127.0.0.1:8788").replace(
  /\/+$/,
  "",
);

type Rgb = [number, number, number];

/** WCAG sRGB channel -> linear-light channel (0..1). */
function channelLuminance(value: number): number {
  const channel = value / 255;
  return channel <= 0.03928
    ? channel / 12.92
    : ((channel + 0.055) / 1.055) ** 2.4;
}

/** WCAG relative luminance of an sRGB triple (0..1). */
function relativeLuminance([red, green, blue]: Rgb): number {
  return (
    0.2126 * channelLuminance(red) +
    0.7152 * channelLuminance(green) +
    0.0722 * channelLuminance(blue)
  );
}

/** WCAG contrast ratio between two sRGB colours (1..21). */
function contrastRatio(foreground: Rgb, background: Rgb): number {
  const l1 = relativeLuminance(foreground);
  const l2 = relativeLuminance(background);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

/** Parse a computed `rgb(...)` / `rgba(...)` colour into RGB + alpha. */
function parseRgb(computed: string): { rgb: Rgb; alpha: number } {
  const match =
    /rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*(?:,\s*([\d.]+)\s*)?\)/.exec(
      computed,
    );
  if (!match) {
    throw new Error(`unparseable computed colour: ${computed}`);
  }
  const rgb: Rgb = [Number(match[1]), Number(match[2]), Number(match[3])];
  const alpha = match[4] === undefined ? 1 : Number(match[4]);
  return { rgb, alpha };
}

/**
 * Read the public surface background with the AC-5 opacity guard. Asserts the
 * `[data-public-surface]` element exists, that its computed background is
 * OPAQUE (alpha 1), and returns its sRGB triple. A transparent element — the
 * `.reading-column` failure the guard exists to catch — fails here with a
 * named error rather than resolving to black and producing plausible numbers.
 */
async function readSurfaceRgb(page: Page): Promise<Rgb> {
  await expect(page.locator("[data-public-surface]")).toHaveCount(1);
  const computed = await page
    .locator("[data-public-surface]")
    .evaluate((el) => getComputedStyle(el).backgroundColor);
  const { rgb, alpha } = parseRgb(computed);
  expect(
    alpha,
    `surface opacity guard: [data-public-surface] must paint an opaque background, got ${computed}`,
  ).toBe(1);
  return rgb;
}

/** Read the computed foreground colour of the first matching element. */
async function readForegroundRgb(page: Page, selector: string): Promise<Rgb> {
  const computed = await page
    .locator(selector)
    .first()
    .evaluate((el) => getComputedStyle(el).color);
  return parseRgb(computed).rgb;
}

/** Open a fresh empty-context page at the phone viewport under an emulation. */
async function openEmulatedPage(
  browser: Browser,
  colorScheme: "light" | "dark" | null,
): Promise<{
  context: Awaited<ReturnType<Browser["newContext"]>>;
  page: Page;
}> {
  const context = await browser.newContext({
    storageState: { cookies: [], origins: [] },
    viewport: PHONE_VIEWPORT,
  });
  const page = await context.newPage();
  await page.emulateMedia({ colorScheme });
  return { context, page };
}

/** Navigate the given page to the seeded long document and assert 200. */
async function openLongDocument(page: Page, suffix = ""): Promise<void> {
  const response = await page.goto(`/d/${LONG_TOKEN}${suffix}`, {
    waitUntil: "load",
  });
  expect(
    response?.status(),
    `the public document answered 200 (${suffix})`,
  ).toBe(200);
}

test.describe("public reader colour scheme", () => {
  test("light renders an opaque light surface above 0.85 with both text roles at 7:1", async ({
    browser,
  }) => {
    const { context, page } = await openEmulatedPage(browser, "light");
    try {
      await openLongDocument(page);

      const surfaceRgb = await readSurfaceRgb(page);
      const surfaceLuminance = relativeLuminance(surfaceRgb);
      expect(
        surfaceLuminance,
        `light surface luminance must exceed 0.85 (measured ${surfaceLuminance.toFixed(4)})`,
      ).toBeGreaterThan(0.85);

      const proseRgb = await readForegroundRgb(page, ".typeset p");
      const proseContrast = contrastRatio(proseRgb, surfaceRgb);
      expect(
        proseContrast,
        `body prose contrast must be 7:1 or better (measured ${proseContrast.toFixed(2)}:1)`,
      ).toBeGreaterThanOrEqual(7);

      const provenanceRgb = await readForegroundRgb(page, "time[datetime]");
      const provenanceContrast = contrastRatio(provenanceRgb, surfaceRgb);
      expect(
        provenanceContrast,
        `provenance contrast must be 7:1 or better (measured ${provenanceContrast.toFixed(2)}:1)`,
      ).toBeGreaterThanOrEqual(7);

      console.log(
        `colour-scheme light surface_luminance=${surfaceLuminance.toFixed(4)} prose_contrast=${proseContrast.toFixed(2)}:1 provenance_contrast=${provenanceContrast.toFixed(2)}:1`,
      );
    } finally {
      await context.close();
    }
  });

  test("no-preference follows the engine-resolved scheme", async ({
    browser,
  }) => {
    const { context, page } = await openEmulatedPage(browser, null);
    try {
      await openLongDocument(page);

      // Resolve the scheme the engine actually reports under the null
      // emulation. Chromium maps `colorScheme: null` to light; WebKit passes
      // the host OS scheme through (dark on a dark host, light on a light
      // host). The page must FOLLOW whichever treatment the engine reports.
      const resolvedDark = await page.evaluate(
        () => window.matchMedia("(prefers-color-scheme: dark)").matches,
      );

      const surfaceLuminance = relativeLuminance(await readSurfaceRgb(page));

      if (resolvedDark) {
        // WebKit on a dark host: the engine reports dark, so the surface must
        // follow into the dark treatment. A hardcoded-light page would fail
        // this — it is the hard control that the no-preference emulation
        // still distinguishes "follows the OS" from "happens to be light".
        expect(
          surfaceLuminance,
          `no-preference resolved dark, but the surface did not follow (measured ${surfaceLuminance.toFixed(4)})`,
        ).toBeLessThan(0.05);
      } else {
        // Chromium (and WebKit on a light host): the engine reports light.
        expect(
          surfaceLuminance,
          `no-preference resolved light, so the surface luminance must exceed 0.85 (measured ${surfaceLuminance.toFixed(4)})`,
        ).toBeGreaterThan(0.85);
      }

      console.log(
        `colour-scheme no-preference resolved=${resolvedDark ? "dark" : "light"} surface_luminance=${surfaceLuminance.toFixed(4)}`,
      );
    } finally {
      await context.close();
    }
  });

  test("dark renders the dark treatment", async ({ browser }) => {
    const { context, page } = await openEmulatedPage(browser, "dark");
    try {
      await openLongDocument(page);

      const surfaceRgb = await readSurfaceRgb(page);
      const surfaceLuminance = relativeLuminance(surfaceRgb);
      expect(
        surfaceLuminance,
        `dark surface luminance must be below 0.05 (measured ${surfaceLuminance.toFixed(4)})`,
      ).toBeLessThan(0.05);

      console.log(
        `colour-scheme dark surface_luminance=${surfaceLuminance.toFixed(4)}`,
      );
    } finally {
      await context.close();
    }
  });

  test("planted dark hints cannot darken the light page", async ({
    browser,
  }) => {
    // AC-4 is comparative: the planted-hint surface must be UNCHANGED from
    // the clean light run. Measure the clean light baseline inside this same
    // test (a fresh empty light context) so the assertion holds the two to
    // the same number, instead of the looser absolute `> 0.85` bar that a
    // 0.9-vs-1.0 drift would sail past.
    const clean = await openEmulatedPage(browser, "light");
    let cleanLuminance: number;
    try {
      await openLongDocument(clean.page);
      cleanLuminance = relativeLuminance(await readSurfaceRgb(clean.page));
    } finally {
      await clean.context.close();
    }

    // Seed a browser-storage theme value the way a prior themed visit would,
    // then request the same page with a theme query parameter. Neither hint
    // may reach the public tree: there is no theme-reading code in it.
    const context = await browser.newContext({
      storageState: {
        cookies: [],
        origins: [
          {
            origin: BASE_URL,
            localStorage: [{ name: "theme", value: "dark" }],
          },
        ],
      },
      viewport: PHONE_VIEWPORT,
    });
    const page = await context.newPage();
    try {
      await page.emulateMedia({ colorScheme: "light" });
      await openLongDocument(page, `?${THEME_QUERY}`);

      const plantedLuminance = relativeLuminance(await readSurfaceRgb(page));
      expect(
        plantedLuminance,
        `planted-hint surface luminance must equal the clean light run (clean ${cleanLuminance.toFixed(6)}, planted ${plantedLuminance.toFixed(6)})`,
      ).toBeCloseTo(cleanLuminance, 6);

      console.log(
        `colour-scheme planted-hints surface_luminance=${plantedLuminance.toFixed(4)} clean_light_luminance=${cleanLuminance.toFixed(4)}`,
      );
    } finally {
      await context.close();
    }
  });

  // Gate step 25 (READ02-004): the `color-scheme` declaration must stay scoped
  // to the public tree and never leak into the dark-locked operator shell. The
  // positive control re-checks the public page in the same test (meta content
  // `light dark`), then walks the same context to an operator page under
  // /library where the meta must NOT exist. The operator chain performs no
  // session read yet, so /library answers 200 directly; if a future auth read
  // starts redirecting, this still asserts the OBSERVABLE operator page (the
  // final URL after any redirect) — the scoping contract is about the tree the
  // reader lands on, and the console line records where that was.
  test("color-scheme meta is scoped to the public tree and absent under /library", async ({
    browser,
  }) => {
    const { context, page } = await openEmulatedPage(browser, "light");
    try {
      await openLongDocument(page);
      const publicMeta = page.locator('meta[name="color-scheme"]');
      await expect(
        publicMeta,
        "the public tree declares color-scheme",
      ).toHaveCount(1);
      await expect(publicMeta).toHaveAttribute("content", "light dark");

      const response = await page.goto("/library", { waitUntil: "load" });
      expect(response?.status(), "the operator page answered 200").toBe(200);
      await expect(
        page.locator('meta[name="color-scheme"]'),
        `the operator page (${page.url()}) must not inherit the public color-scheme declaration`,
      ).toHaveCount(0);

      console.log(
        `colour-scheme scoping public_meta=light dark operator_url=${page.url()} operator_meta=absent`,
      );
    } finally {
      await context.close();
    }
  });

  // Gate step 26 (READ02-004): the withdrawn state (origin 404 for an absent
  // or revoked token → framework not-found at HTTP 404) must still render
  // inside the same `[data-public-surface]` oracle painting OPAQUE white —
  // never transparent, which is how a missing layout wrapper would present.
  // The status contract is part of the state: a withdrawn token answers 404,
  // not a soft 200.
  test("withdrawn page answers 404 with an opaque white public surface", async ({
    browser,
  }) => {
    const { context, page } = await openEmulatedPage(browser, "light");
    try {
      const response = await page.goto(`/d/share-e2e-neverminted`, {
        waitUntil: "load",
      });
      expect(
        response?.status(),
        "an unminted share token must answer the withdrawn 404",
      ).toBe(404);
      await expect(
        // DESIGN-009: exact-match pin on the promoted primary statement — the
        // supporting tier can never satisfy it.
        page.getByText("This document is no longer shared.", { exact: true }),
      ).toBeVisible();

      const surfaceRgb = await readSurfaceRgb(page);
      expect(
        surfaceRgb,
        "the withdrawn surface must paint exactly white rgb(255, 255, 255)",
      ).toEqual([255, 255, 255]);

      console.log(
        `colour-scheme withdrawn status=404 surface_rgb=${surfaceRgb.join(",")}`,
      );
    } finally {
      await context.close();
    }
  });
});
