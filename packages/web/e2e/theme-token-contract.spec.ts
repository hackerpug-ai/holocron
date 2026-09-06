import { expect, type Page, test } from "@playwright/test";

/**
 * DESIGN-008 — the measurable light contract and the token-drift contract,
 * both proved against the SHIPPED stylesheet in a real browser.
 *
 * Two tests, zero interaction. Both read computed styles from the REAL built
 * vinext Worker's rendered public reader page (never booted here; see
 * `playwright.config.ts` — no webServer), on the seeded long-form document
 * `share-e2e-long` served out of Postgres. Nothing is stubbed: the stylesheet
 * under test is whatever bytes the Worker actually shipped, parsed by the
 * browser's own CSS engine.
 *
 *   Light contract — a context emulating `prefers-color-scheme: light` at the
 *   390x844 phone viewport reads `[data-public-surface]` and every descendant
 *   and asserts the measured floors: surface paints rgb(255, 255, 255), the
 *   minimum painted-background relative luminance is >= 0.850 (measured
 *   0.8643 on the muted badge), `.typeset p` ink is >= 7.0:1 (measured
 *   17.96), `[data-provenance-band] time` ink is >= 7.0:1 (measured 7.47),
 *   `.typeset p a` computes rgb(11, 95, 90) (never the UA default
 *   rgb(0, 0, 238)), `color-scheme` reads `light` (never `normal`), and the
 *   17-value forbidden dark palette scores zero hits across 8 colour
 *   properties. The forbidden sweep then proves its own teeth in-page: one
 *   element deliberately painted rgb(30, 42, 59) is named exactly, and
 *   reverting the paint returns the sweep to empty.
 *
 *   Drift contract — a second context emulating `prefers-color-scheme: dark`
 *   enumerates EVERY custom property declared in the served stylesheets
 *   (recursing through media/supports/layer group rules — a superset of the
 *   SPRINT gate-21 top-level probe, which measured 102 names after the
 *   sibling merges; the invariant is "every declared property, zero drift",
 *   not any literal count), reads each from `:root` under the emulation and
 *   from a live `.dark` probe element on the same page, and asserts a
 *   whitespace-normalised drift count of 0. `--paper` reads
 *   rgb(10, 14, 20) from both sources and `color-scheme` reads `dark` from
 *   both.
 *
 * Oracle rules this file obeys (enforced by .spec/e2e-policy/surface.json):
 *   - `[data-public-surface]` is the ONLY luminance/contrast/forbidden-sweep
 *     root; `body`, `html`, `main` and `document` are never an assertion
 *     subject. The alpha-0 oracle control below deliberately points the SAME
 *     collector at `.reading-column` — the element the surface policy
 *     documents as painting rgba(0, 0, 0, 0) — and requires a named throw,
 *     never a luminance derived from black.
 *   - No planted theme state of any kind: the dark half changes the BROWSER
 *     CONTEXT's colour-scheme emulation and appends a token PROBE element
 *     (`className = "dark"`), exactly the measurement instrument SPRINT gate
 *     step 21 prescribes; the page's own theme state is never touched.
 *   - The comparison lives in the browser over the parsed stylesheet, never
 *     in a source-text parse of tokens.css: a source parse fails on
 *     whitespace and misses build-time (Lightning CSS) drift entirely.
 *
 * Measured anchors recorded at implementation time (WebKit, built Worker):
 *   surface rgb(255, 255, 255) · surface luminance 1.0000 · min painted
 *   0.8643 · prose 17.96:1 · band 7.47:1 · link rgb(11, 95, 90) · forbidden
 *   hits 0 · drift 0 · enumerated custom properties 268 (gate-21 top-level
 *   shape: 102)
 *
 * Environment: `E2E_BASE_URL` points at the built Worker (default
 * `http://127.0.0.1:8788`). The seeded document `share-e2e-long` must be
 * published in the non-production Postgres the Worker reads.
 */

const LONG_TOKEN = "share-e2e-long";
const PHONE_VIEWPORT = { width: 390, height: 844 } as const;
const SURFACE_SELECTOR = "[data-public-surface]";

/**
 * The forbidden set: the literal values declared inside tokens.css's two dark
 * blocks (.dark and the prefers-color-scheme media block), which are one
 * matched set, deduplicated — MINUS #f5a623.
 *
 * #f5a623 is EXCLUDED because it is legitimately `--primary-surface` in the
 * LIGHT `:root` palette too (tokens.css :root), so it can appear on a
 * compliant light page and must not be flagged. The forbidden set is a value
 * set, not a luminance floor: --edge-accent #8a4b00 (relative luminance
 * 0.1044) correctly paints light-page chrome (the reading rail) and is
 * deliberately NOT a member, while a single stray rgb(30, 42, 59) chip must
 * be named — a page-average luminance would drown that chip and flag the
 * correct rail instead.
 */
const FORBIDDEN_DARK_PALETTE = [
  "#0a0e14", // --background / --paper (dark)
  "#e8e4de", // --foreground (dark)
  "#111820", // --card / --sidebar (dark)
  "#151c26", // --popover (dark)
  "#1e2a3b", // --muted / --border / --secondary / sidebar accents (dark)
  "#9fadc0", // --muted-foreground (dark)
  "#556b85", // --border-strong / --input (dark)
  "#4fd1c5", // --accent (dark)
  "#f87171", // --destructive (dark)
  "#34d399", // --success (dark)
  "#fbbf24", // --warning (dark)
  "#edeae4", // --paper-ink / --paper-code-ink (dark)
  "#a6aebc", // --paper-ink-muted (dark)
  "#212c3c", // --paper-rule (dark)
  "#7fdcd3", // --paper-link (dark)
  "#141c26", // --paper-code-bg (dark)
  "#3a3213", // --paper-mark (dark)
  // #f5a623 deliberately absent — see the comment above.
] as const;

/** WCAG 2.x relative luminance floor for any painted background. */
const MIN_BACKGROUND_LUMINANCE = 0.85;
/** WCAG AAA ink floor, both text roles. */
const MIN_INK_CONTRAST = 7.0;
/** AC-2 floor: below this the enumeration is not the token surface. */
const MIN_ENUMERATED_TOKENS = 90;

/**
 * AC-4 (enumeration half), Node side: the pure-function mirror of the guard
 * the drift collector runs in-page, so the vacuous-enumeration refusal is
 * itself asserted. A drift count of 0 over zero properties proves nothing;
 * the contract demands a named throw instead.
 */
function requireEnumeratedTokens(count: number): void {
  if (count === 0) {
    throw new Error(
      "the served stylesheet enumerated 0 custom properties — the stylesheet was never parsed and the drift check would be vacuous; refusing to report a drift count over an empty set",
    );
  }
}

/** `#0a0e14` -> `rgb(10, 14, 20)`: the forbidden set as computed-value keys. */
function hexToRgbKey(hex: string): string {
  const digits = hex.replace(/^#/, "");
  if (digits.length !== 6) {
    throw new Error(`unsupported forbidden-palette literal: ${hex}`);
  }
  const channels = [0, 2, 4].map((start) =>
    Number.parseInt(digits.slice(start, start + 2), 16),
  );
  return `rgb(${channels[0]}, ${channels[1]}, ${channels[2]})`;
}

/**
 * Shared in-page collector. page.evaluate serialises ONLY the function body:
 * every helper it needs is declared inside, everything it needs from the
 * module travels through the single `args` object, and it returns plain
 * serialisable data.
 *
 * Reads the painted surface named by `surfaceSelector` and every descendant:
 * surface background + luminance, minimum painted-background luminance
 * (opaque rgb backgrounds on elements with a rendered box larger than 2px —
 * the same painted-background definition as the SPRINT gate-18 human probe),
 * ink contrast for both text roles, the prose link colour, the document
 * element's resolved colour-scheme, and the forbidden-palette sweep across
 * the 8 colour properties. Computed colours in non-sRGB function forms
 * (oklab etc.) cannot be members of a hex-literal forbidden set; they are
 * recorded as `unparsedColourValues` (distinct values + occurrence counts)
 * rather than silently skipped. Throws — naming the element — when the named
 * surface paints a transparent background, rather than deriving luminance
 * from black.
 */
function collectSurfaceColourEvidence(args: {
  surfaceSelector: string;
  forbiddenRgb: string[];
}) {
  const { surfaceSelector, forbiddenRgb } = args;
  const SWEPT_COLOUR_PROPERTIES = [
    "color",
    "backgroundColor",
    "borderTopColor",
    "borderRightColor",
    "borderBottomColor",
    "borderLeftColor",
    "outlineColor",
    "fill",
  ] as const;
  const TRANSPARENT =
    /rgba\(\s*[\d.]+\s*,\s*[\d.]+\s*,\s*[\d.]+\s*,\s*0\s*\)|^transparent$/;
  const RGB_FORM = /^rgba?\(/;

  function parseRgb(computed: string) {
    const match =
      /rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*(?:,\s*([\d.]+)\s*)?\)/.exec(
        computed,
      );
    if (!match) {
      throw new Error(`unparseable computed colour: ${computed}`);
    }
    return {
      rgb: [Number(match[1]), Number(match[2]), Number(match[3])] as const,
      alpha: match[4] === undefined ? 1 : Number(match[4]),
    };
  }

  function channelLuminance(value: number): number {
    const channel = value / 255;
    return channel <= 0.03928
      ? channel / 12.92
      : ((channel + 0.055) / 1.055) ** 2.4;
  }

  function relativeLuminance(rgb: readonly number[]): number {
    return (
      0.2126 * channelLuminance(rgb[0]) +
      0.7152 * channelLuminance(rgb[1]) +
      0.0722 * channelLuminance(rgb[2])
    );
  }

  function contrastRatio(foreground: readonly number[]): number {
    const lighter = Math.max(
      relativeLuminance(foreground),
      relativeLuminance(surfaceRgb),
    );
    const darker = Math.min(
      relativeLuminance(foreground),
      relativeLuminance(surfaceRgb),
    );
    return (lighter + 0.05) / (darker + 0.05);
  }

  function describe(element: Element): string {
    let label = element.tagName.toLowerCase();
    if (element.id) {
      label += `#${element.id}`;
    }
    if (typeof element.className === "string" && element.className.trim()) {
      label += `.${element.className.trim().split(/\s+/).slice(0, 2).join(".")}`;
    }
    return label;
  }

  const surface = document.querySelector(surfaceSelector);
  if (!surface) {
    throw new Error(
      `oracle element ${surfaceSelector} not found on the served page`,
    );
  }
  const surfaceBackground = getComputedStyle(surface).backgroundColor;
  if (TRANSPARENT.test(surfaceBackground)) {
    throw new Error(
      `oracle element ${surfaceSelector} paints a transparent background (${surfaceBackground}); refusing to derive luminance from black`,
    );
  }
  const surfaceRgb = parseRgb(surfaceBackground).rgb;

  const elements: Element[] = [surface, ...surface.getElementsByTagName("*")];
  let minimumLuminance = Number.POSITIVE_INFINITY;
  let minimumLuminanceElement = "";
  let paintedBackgroundCount = 0;
  const forbiddenHits: {
    element: string;
    property: string;
    value: string;
  }[] = [];
  const unparsedValues = new Map<string, number>();

  for (const element of elements) {
    const box = element.getBoundingClientRect();
    const style = getComputedStyle(element);
    const background = style.backgroundColor;
    if (!TRANSPARENT.test(background) && box.width > 2 && box.height > 2) {
      const { rgb, alpha } = parseRgb(background);
      if (alpha < 1) {
        throw new Error(
          `${describe(element)} paints a translucent background (${background}); its effective luminance cannot be derived from the computed value alone`,
        );
      }
      paintedBackgroundCount += 1;
      const luminance = relativeLuminance(rgb);
      if (luminance < minimumLuminance) {
        minimumLuminance = luminance;
        minimumLuminanceElement = describe(element);
      }
    }
    for (const property of SWEPT_COLOUR_PROPERTIES) {
      const value = style[property];
      if (!RGB_FORM.test(value)) {
        if (!TRANSPARENT.test(value)) {
          unparsedValues.set(value, (unparsedValues.get(value) ?? 0) + 1);
        }
        continue;
      }
      const { rgb, alpha } = parseRgb(value);
      if (alpha === 0) {
        continue;
      }
      const key = `rgb(${rgb[0]}, ${rgb[1]}, ${rgb[2]})`;
      if (forbiddenRgb.includes(key)) {
        forbiddenHits.push({
          element: describe(element),
          property,
          value: key,
        });
      }
    }
  }

  function inkContrasts(selector: string) {
    const results: { element: string; ratio: number }[] = [];
    for (const element of document.querySelectorAll(selector)) {
      results.push({
        element: describe(element),
        ratio: contrastRatio(parseRgb(getComputedStyle(element).color).rgb),
      });
    }
    return results;
  }

  const link = document.querySelector(".typeset p a");
  if (!link) {
    throw new Error(".typeset p a not found on the served page");
  }

  return {
    surfaceSelector,
    surfaceBackground,
    surfaceLuminance: relativeLuminance(surfaceRgb),
    paintedBackgroundCount,
    minimumPaintedLuminance: minimumLuminance,
    minimumPaintedLuminanceElement: minimumLuminanceElement,
    proseInkContrasts: inkContrasts(".typeset p"),
    bandInkContrasts: inkContrasts("[data-provenance-band] time"),
    linkColour: getComputedStyle(link).color,
    colourScheme: getComputedStyle(document.documentElement).colorScheme,
    forbiddenHits,
    unparsedColourValues: Object.fromEntries(unparsedValues),
    sweptElementCount: elements.length,
  };
}

/**
 * In-page drift collector for the dark half. Enumerates every custom property
 * declared in the served stylesheets — recursing through media/supports/layer
 * group rules so a token declared only inside a nested block cannot escape
 * the enumeration — then reads each property from `:root` (under this
 * context's dark emulation, so the media block is the active source) and from
 * a live `.dark` probe element (so the class-locked block is the active
 * source). Values are compared with whitespace runs collapsed. Also reads
 * `--paper` and `color-scheme` from both sources for the named must-observe
 * anchors. Throws naming the empty enumeration when no custom property is
 * declared at all.
 */
function collectTokenDriftEvidence() {
  const probe = document.createElement("div");
  probe.className = "dark";
  document.body.appendChild(probe);

  const rootStyle = getComputedStyle(document.documentElement);
  const probeStyle = getComputedStyle(probe);

  const declared = new Set<string>();
  let sheetsScanned = 0;
  let sheetsSkipped = 0;
  const walkRules = (rules: CSSRuleList) => {
    for (const rule of rules) {
      const declarations = (rule as CSSStyleRule).style;
      if (declarations) {
        for (const name of declarations) {
          if (name.startsWith("--")) {
            declared.add(name);
          }
        }
      }
      const nested = (rule as CSSGroupingRule).cssRules;
      if (nested) {
        walkRules(nested);
      }
    }
  };
  for (const sheet of document.styleSheets) {
    try {
      walkRules(sheet.cssRules);
      sheetsScanned += 1;
    } catch {
      sheetsSkipped += 1;
    }
  }

  if (declared.size === 0) {
    throw new Error(
      "the served stylesheet enumerated 0 custom properties — the stylesheet was never parsed and the drift check would be vacuous; refusing to report a drift count over an empty set",
    );
  }

  function normaliseWhitespace(value: string): string {
    return value.replace(/\s+/g, " ").trim();
  }

  /** `#fff` / `#0a0e14` / `rgb(10, 14, 20)` -> canonical `rgb(r, g, b)`. */
  function canonicalColour(value: string): string {
    const trimmed = normaliseWhitespace(value);
    const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(trimmed);
    if (hex) {
      const digits = hex[1];
      const channel = (pair: string) =>
        Number.parseInt(pair.length === 1 ? pair.repeat(2) : pair, 16);
      const [red, green, blue] =
        digits.length === 3
          ? [
              channel(digits.slice(0, 1)),
              channel(digits.slice(1, 2)),
              channel(digits.slice(2, 3)),
            ]
          : [
              channel(digits.slice(0, 2)),
              channel(digits.slice(2, 4)),
              channel(digits.slice(4, 6)),
            ];
      return `rgb(${red}, ${green}, ${blue})`;
    }
    const rgb = /^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*/.exec(
      trimmed,
    );
    if (rgb) {
      return `rgb(${Number(rgb[1])}, ${Number(rgb[2])}, ${Number(rgb[3])})`;
    }
    return trimmed;
  }

  const drifts: { name: string; rootValue: string; probeValue: string }[] = [];
  for (const name of declared) {
    const rootValue = normaliseWhitespace(rootStyle.getPropertyValue(name));
    const probeValue = normaliseWhitespace(probeStyle.getPropertyValue(name));
    if (rootValue !== probeValue) {
      drifts.push({ name, rootValue, probeValue });
    }
  }

  return {
    enumeratedCount: declared.size,
    sheetsScanned,
    sheetsSkipped,
    driftCount: drifts.length,
    drifts,
    paper: {
      root: canonicalColour(rootStyle.getPropertyValue("--paper")),
      probe: canonicalColour(probeStyle.getPropertyValue("--paper")),
    },
    colourScheme: {
      root: normaliseWhitespace(rootStyle.getPropertyValue("color-scheme")),
      probe: normaliseWhitespace(probeStyle.getPropertyValue("color-scheme")),
    },
  };
}

/**
 * Navigate a fresh empty-context page to the seeded long document through the
 * built Worker, proving the target before anything is measured.
 */
async function openSeededLongDocument(
  page: Page,
  colorScheme: "light" | "dark",
): Promise<void> {
  const response = await page.goto(`/d/${LONG_TOKEN}`, { waitUntil: "load" });
  expect(
    response?.status(),
    `the built Worker served /d/${LONG_TOKEN} (context colour scheme: ${colorScheme})`,
  ).toBe(200);
  await expect(
    page.locator(SURFACE_SELECTOR),
    "the public surface oracle painted before anything was measured",
  ).toHaveCount(1);
}

test.describe("DESIGN-008: the measurable light and token-drift contracts", () => {
  // The AC fixture is the 390x844 WebKit viewport; pinning it here (instead of
  // relying on the project descriptor) keeps the fixture in-spec.
  test.use({ viewport: PHONE_VIEWPORT });

  test("light contract: every painted surface and ink meets its measured floor, and the forbidden sweep names a sabotaged chip", async ({
    browser,
  }, testInfo) => {
    // Explicit context (colour-scheme.spec.ts house style): the colour-scheme
    // emulation is a property of the BROWSER CONTEXT, never of the page's own
    // state, so no theme hint is ever planted in the page itself.
    const context = await browser.newContext({
      storageState: { cookies: [], origins: [] },
      viewport: PHONE_VIEWPORT,
      colorScheme: "light",
    });
    const page = await context.newPage();
    try {
      await openSeededLongDocument(page, "light");

      const collectorArgs = {
        surfaceSelector: SURFACE_SELECTOR,
        forbiddenRgb: FORBIDDEN_DARK_PALETTE.map(hexToRgbKey),
      };
      const evidence = await page.evaluate(
        collectSurfaceColourEvidence,
        collectorArgs,
      );

      // AC-1 must_observe — every message names the element, property, value.
      expect(
        evidence.surfaceBackground,
        "[data-public-surface] backgroundColor must be rgb(255, 255, 255)",
      ).toBe("rgb(255, 255, 255)");
      expect(
        evidence.surfaceLuminance,
        `[data-public-surface] background luminance must be >= ${MIN_BACKGROUND_LUMINANCE} (measured ${evidence.surfaceLuminance.toFixed(4)})`,
      ).toBeGreaterThanOrEqual(MIN_BACKGROUND_LUMINANCE);
      expect(
        evidence.minimumPaintedLuminance,
        `minimum painted-background luminance across [data-public-surface] and all ${evidence.sweptElementCount - 1} descendants must be >= ${MIN_BACKGROUND_LUMINANCE} (measured ${evidence.minimumPaintedLuminance.toFixed(4)} on ${evidence.minimumPaintedLuminanceElement}, over ${evidence.paintedBackgroundCount} painted backgrounds)`,
      ).toBeGreaterThanOrEqual(MIN_BACKGROUND_LUMINANCE);
      const proseRatio = Math.min(
        ...evidence.proseInkContrasts.map((entry) => entry.ratio),
      );
      expect(
        proseRatio,
        `.typeset p ink contrast against the surface must be >= ${MIN_INK_CONTRAST}:1 (measured ${proseRatio.toFixed(2)}:1, expected 17.96)`,
      ).toBeGreaterThanOrEqual(MIN_INK_CONTRAST);
      const bandRatio = Math.min(
        ...evidence.bandInkContrasts.map((entry) => entry.ratio),
      );
      expect(
        bandRatio,
        `[data-provenance-band] time ink contrast against the surface must be >= ${MIN_INK_CONTRAST}:1 (measured ${bandRatio.toFixed(2)}:1, expected 7.47)`,
      ).toBeGreaterThanOrEqual(MIN_INK_CONTRAST);
      expect(
        evidence.linkColour,
        ".typeset p a color must compute rgb(11, 95, 90) (--paper-link), never the UA default rgb(0, 0, 238)",
      ).toBe("rgb(11, 95, 90)");
      expect(
        evidence.colourScheme,
        "getComputedStyle(documentElement).colorScheme must resolve to light under light emulation, never normal",
      ).toBe("light");

      // AC-3 (compliant half): zero members of the 17-value forbidden set.
      expect(
        evidence.forbiddenHits,
        "the 17-value forbidden dark palette must score zero hits across 8 colour properties on every element under [data-public-surface] (the --edge-accent #8a4b00 rail is a light token and correctly absent)",
      ).toEqual([]);

      // AC-3 (sabotage half, recorded on every run): paint one element the
      // dark chip colour, require the sweep to name exactly that element and
      // property, then revert and require the sweep to be empty again. A
      // sweep that has never failed has never been shown to work.
      const sabotaged = await page.evaluate(() => {
        const element = document.querySelector(".typeset p");
        if (!element) {
          throw new Error(".typeset p not found for the sabotage control");
        }
        (element as HTMLElement).style.setProperty(
          "background-color",
          "#1e2a3b",
        );
        return element.tagName.toLowerCase();
      });
      const sabotagedEvidence = await page.evaluate(
        collectSurfaceColourEvidence,
        collectorArgs,
      );
      expect(
        sabotagedEvidence.forbiddenHits,
        `after deliberately painting <${sabotaged}> rgb(30, 42, 59), the forbidden sweep must name exactly that element and property`,
      ).toEqual([
        {
          element: sabotaged,
          property: "backgroundColor",
          value: "rgb(30, 42, 59)",
        },
      ]);
      await page.evaluate(() => {
        const element = document.querySelector(".typeset p");
        (element as HTMLElement | null)?.style.removeProperty(
          "background-color",
        );
      });
      const revertedEvidence = await page.evaluate(
        collectSurfaceColourEvidence,
        collectorArgs,
      );
      expect(
        revertedEvidence.forbiddenHits,
        "after reverting the sabotage paint the forbidden sweep must be empty again",
      ).toEqual([]);

      // AC-4 (alpha-zero half): the SAME collector pointed at the element the
      // surface policy documents as transparent (.reading-column) must throw
      // naming it — never report a luminance derived from black.
      await expect(
        page.evaluate(collectSurfaceColourEvidence, {
          surfaceSelector: ".reading-column",
          forbiddenRgb: collectorArgs.forbiddenRgb,
        }),
        "the oracle must refuse to guess: a transparent surface must throw naming the element instead of deriving luminance from black",
      ).rejects.toThrow(
        /\.reading-column paints a transparent background \(rgba\(0, 0, 0, 0\)\)/,
      );

      const screenshotPath = testInfo.outputPath("light-contract.png");
      await page.screenshot({ path: screenshotPath, fullPage: true });
      await testInfo.attach("light-contract-screenshot", {
        path: screenshotPath,
        contentType: "image/png",
      });
      await testInfo.attach("light-contract-evidence", {
        body: JSON.stringify(evidence, null, 2),
        contentType: "application/json",
      });
      console.log(
        `DESIGN-008 light contract: surface=${evidence.surfaceBackground} min_luminance=${evidence.minimumPaintedLuminance.toFixed(4)} (${evidence.minimumPaintedLuminanceElement}) prose=${proseRatio.toFixed(2)}:1 band=${bandRatio.toFixed(2)}:1 link=${evidence.linkColour} colourScheme=${evidence.colourScheme} forbidden_hits=${evidence.forbiddenHits.length} swept_elements=${evidence.sweptElementCount}`,
      );
    } finally {
      await context.close();
    }
  });

  test("drift contract: every declared custom property reads identically from :root under dark emulation and from a live .dark probe", async ({
    browser,
  }, testInfo) => {
    // AC-2 fixture: a SECOND browser context created with colour-scheme dark,
    // so the prefers-color-scheme media block is the active token source for
    // :root while a live .dark probe element reads the class-locked block.
    const context = await browser.newContext({
      storageState: { cookies: [], origins: [] },
      viewport: PHONE_VIEWPORT,
      colorScheme: "dark",
    });
    const page = await context.newPage();
    try {
      await openSeededLongDocument(page, "dark");

      const evidence = await page.evaluate(collectTokenDriftEvidence);
      // AC-4 (empty-enumeration half): the guard ran in-page above; also
      // assert its pure Node-side mirror so the refusal is tested at both
      // layers.
      requireEnumeratedTokens(evidence.enumeratedCount);
      expect(() => requireEnumeratedTokens(0)).toThrow(
        /enumerated 0 custom properties/,
      );

      // AC-2 must_observe.
      expect(
        evidence.sheetsSkipped,
        "every served stylesheet must have been enumerable (a skipped sheet would make the enumeration silently partial and the drift check blind)",
      ).toBe(0);
      expect(
        evidence.enumeratedCount,
        `the served stylesheet must declare >= ${MIN_ENUMERATED_TOKENS} custom properties (measured ${evidence.enumeratedCount}; the SPRINT gate-21 top-level shape measured 102 after the sibling merges — the invariant is the drift count over every declared property, not a literal count)`,
      ).toBeGreaterThanOrEqual(MIN_ENUMERATED_TOKENS);
      expect(
        evidence.drifts,
        `the .dark block and the prefers-color-scheme media block must read identically for every declared custom property after collapsing whitespace runs (measured drift count ${evidence.driftCount})`,
      ).toEqual([]);
      expect(
        evidence.paper,
        "--paper must read rgb(10, 14, 20) from both dark sources",
      ).toEqual({ root: "rgb(10, 14, 20)", probe: "rgb(10, 14, 20)" });
      expect(
        evidence.colourScheme,
        "color-scheme must read dark from both dark sources",
      ).toEqual({ root: "dark", probe: "dark" });

      // must_not_observe: the historical drift must never come back.
      expect(
        evidence.drifts.some((entry) => entry.name === "--facet-line"),
        "the historical --facet-line drift must never return (the media block carries the byte-identical declaration)",
      ).toBe(false);

      await testInfo.attach("drift-contract-evidence", {
        body: JSON.stringify(evidence, null, 2),
        contentType: "application/json",
      });
      console.log(
        `DESIGN-008 drift contract: enumerated=${evidence.enumeratedCount} drift=${evidence.driftCount} paper=${evidence.paper.root}/${evidence.paper.probe} colourScheme=${evidence.colourScheme.root}/${evidence.colourScheme.probe} sheets=${evidence.sheetsScanned}`,
      );
    } finally {
      await context.close();
    }
  });
});
