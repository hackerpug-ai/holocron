/*
 * DESIGN11-002 — the sprint-11 reading-measure ruler.
 *
 * ONE in-page collector that measures the chrome-vs-column rule identically on
 * any reading-column root: the public reader's `.reading-column` and the
 * operator surface's `[data-testid="document-reading-column"]`. Every value is
 * read from live computed geometry and style — no constant stands in for a
 * measurement — and the collector THROWS, never returns zeros, when the root
 * holds no `.typeset` or the ink sits on no opaque background.
 *
 * page.evaluate serializes ONLY the function body: every helper (the
 * FIX-GRID-PARSER track parser from reading-grid.spec.ts, the WCAG luminance
 * maths, the colour parsers) is declared inside `collectReadingMeasure`, so
 * module-scope references cannot leak in and the collector cannot break at the
 * serialization boundary. LIB11-004 and LIB11-005 import this module instead of
 * copying it; theme-token-contract.spec.ts and colour-scheme.spec.ts keep their
 * own flagged private copies untouched.
 */
export interface ReadingMeasureInteractiveCensus {
  headingAnchor: number;
  figureEnlarge: number;
  bodyLink: number;
  other: number;
}

export interface ReadingMeasureEvidence {
  /** Second used track of `.typeset`'s computed grid-template-columns (0 when `none`). */
  measureTrackPx: number;
  /** Width of `.typeset > p`[1]. */
  bodyParagraphWidthPx: number;
  /** Characters per line from Range line boxes of the longest post-lead paragraph. */
  charsPerLine: number;
  /** WCAG ratio of the body paragraph's ink against its first opaque ancestor background. */
  inkContrast: number;
  figures: number;
  loadedFigures: number;
  fullBleed: number;
  fullBleedWidthPx: number[];
  /** Each inline img's resolved src pathname minus its last segment, in document order. */
  assetPaths: string[];
  /** Each inline img's resolved src, in document order. */
  assetSrcs: string[];
  /** Non-vacuity count: `.typeset, .typeset *`. */
  sweptElements: number;
  chromeHits: string[];
  nonRuleBorders: string[];
  tints: string[];
  badTints: string[];
  badges: number;
  interactive: ReadingMeasureInteractiveCensus;
}

/**
 * Measure one reading-column root. Refuses (throws) rather than reporting
 * zeros: a page with no reading column (the withdrawn `/d/share-e2e-missing`)
 * must never yield an empty measurement.
 */
export function collectReadingMeasure(
  rootSelector: string,
): ReadingMeasureEvidence {
  /** FIX-GRID-PARSER (reading-grid.spec.ts): strip bracketed line-name tokens before parseFloat. */
  function parseTrackWidths(computedGridTemplateColumns: string): number[] {
    return computedGridTemplateColumns
      .split(" ")
      .filter((token) => token !== "" && !token.startsWith("["))
      .map((token) => Number.parseFloat(token))
      .filter((value) => Number.isFinite(value));
  }

  function parseColor(
    value: string,
  ): { rgb: [number, number, number]; alpha: number } | null {
    const rgbMatch =
      /rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*(?:,\s*([\d.]+)\s*)?\)/.exec(
        value,
      );
    if (rgbMatch) {
      return {
        rgb: [Number(rgbMatch[1]), Number(rgbMatch[2]), Number(rgbMatch[3])],
        alpha: rgbMatch[4] === undefined ? 1 : Number(rgbMatch[4]),
      };
    }
    const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(value.trim());
    if (hex) {
      const digits = hex[1];
      const full =
        digits.length === 3
          ? digits
              .split("")
              .map((c) => c + c)
              .join("")
          : digits;
      return {
        rgb: [
          Number.parseInt(full.slice(0, 2), 16),
          Number.parseInt(full.slice(2, 4), 16),
          Number.parseInt(full.slice(4, 6), 16),
        ],
        alpha: 1,
      };
    }
    return null;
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

  function contrastRatio(a: readonly number[], b: readonly number[]): number {
    const lighter = Math.max(relativeLuminance(a), relativeLuminance(b));
    const darker = Math.min(relativeLuminance(a), relativeLuminance(b));
    return (lighter + 0.05) / (darker + 0.05);
  }

  function sameRgb(
    a: readonly number[] | null,
    b: readonly number[] | null,
  ): boolean {
    return (
      a !== null &&
      b !== null &&
      a[0] === b[0] &&
      a[1] === b[1] &&
      a[2] === b[2]
    );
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

  const root = document.querySelector(rootSelector);
  if (!root) {
    throw new Error(
      `reading-measure: no .typeset to measure — root "${rootSelector}" not found on this page`,
    );
  }
  const typeset = root.querySelector(".typeset");
  if (!typeset) {
    throw new Error(
      `reading-measure: no .typeset to measure — root "${rootSelector}" holds no .typeset descendant`,
    );
  }

  // ── geometry ────────────────────────────────────────────────────────────
  const typesetStyle = getComputedStyle(typeset);
  const trackWidths = parseTrackWidths(typesetStyle.gridTemplateColumns);
  const measureTrackPx = trackWidths[1] ?? 0;

  const paragraphs = Array.from(typeset.children).filter(
    (child) => child.tagName === "P",
  );
  const bodyParagraph = paragraphs[1] ?? paragraphs[0] ?? null;
  const bodyParagraphWidthPx = bodyParagraph
    ? Math.round(bodyParagraph.getBoundingClientRect().width)
    : 0;

  // Characters per line from Range line boxes: the longest post-lead
  // paragraph's text length over its distinct rounded line-box tops.
  let charsPerLine = 0;
  const candidates = paragraphs.length > 1 ? paragraphs.slice(1) : paragraphs;
  if (candidates.length > 0) {
    const longest = candidates.reduce((a, b) =>
      (b.textContent ?? "").length > (a.textContent ?? "").length ? b : a,
    );
    const text = longest.textContent ?? "";
    const range = document.createRange();
    range.selectNodeContents(longest);
    const lineTops = new Set<number>();
    for (const rect of Array.from(range.getClientRects())) {
      lineTops.add(Math.round(rect.top));
    }
    if (lineTops.size > 0) {
      charsPerLine = Math.round(text.length / lineTops.size);
    }
  }

  // Ink contrast: the body paragraph's colour against its first OPAQUE
  // ancestor background. Translucent or absent → throw, never guess black.
  let inkContrast = 0;
  if (bodyParagraph) {
    const ink = parseColor(getComputedStyle(bodyParagraph).color);
    if (!ink) {
      throw new Error(
        `reading-measure: unparseable ink colour on ${describe(bodyParagraph)}`,
      );
    }
    let background: { rgb: [number, number, number] } | null = null;
    let node: Element | null = bodyParagraph;
    while (node) {
      const computed = getComputedStyle(node).backgroundColor;
      const parsed = parseColor(computed);
      if (parsed && parsed.alpha === 1) {
        background = { rgb: parsed.rgb };
        break;
      }
      if (parsed && parsed.alpha > 0 && parsed.alpha < 1) {
        throw new Error(
          `reading-measure: ${describe(node)} paints a translucent background (${computed}); the effective luminance cannot be derived from the computed value alone`,
        );
      }
      node = node.parentElement;
    }
    if (!background) {
      throw new Error(
        `reading-measure: no opaque background under ${describe(bodyParagraph)}; refusing to derive luminance from black`,
      );
    }
    inkContrast =
      Math.round(contrastRatio(ink.rgb, background.rgb) * 100) / 100;
  }

  // ── figures ─────────────────────────────────────────────────────────────
  const figures = typeset.querySelectorAll("figure").length;
  let loadedFigures = 0;
  for (const img of typeset.querySelectorAll<HTMLImageElement>(
    "figure > button > img",
  )) {
    if (img.complete && img.naturalWidth > 0) {
      loadedFigures += 1;
    }
  }
  const fullBleedFigures = Array.from(
    typeset.querySelectorAll("figure[data-full-bleed]"),
  );
  const fullBleedWidthPx = fullBleedFigures.map((figure) =>
    Math.round(figure.getBoundingClientRect().width),
  );

  // Inline figure images only (`figure > button > img`): each figure also
  // carries a second copy inside its enlarge popover, which is not the
  // inline figure asset this census counts.
  const inlineImages = Array.from(
    typeset.querySelectorAll<HTMLImageElement>("figure > button > img"),
  );
  const assetSrcs = inlineImages.map((img) => img.src);
  const assetPaths = assetSrcs.map((src) => {
    const pathname = new URL(src).pathname;
    return pathname.slice(0, pathname.lastIndexOf("/"));
  });

  // ── chrome census over `.typeset, .typeset *` ───────────────────────────
  const swept = [typeset, ...Array.from(typeset.querySelectorAll("*"))];
  const chromeHits: string[] = [];
  const nonRuleBorders: string[] = [];
  const tints: string[] = [];
  const badTints: string[] = [];
  const borderSides = ["Top", "Right", "Bottom", "Left"] as const;

  for (const element of swept) {
    const style = getComputedStyle(element);

    if (
      style.boxShadow !== "none" ||
      style.textShadow !== "none" ||
      style.filter !== "none" ||
      style.backdropFilter !== "none" ||
      style.backgroundImage !== "none" ||
      style.animationName !== "none"
    ) {
      const painted = [
        ["box-shadow", style.boxShadow],
        ["text-shadow", style.textShadow],
        ["filter", style.filter],
        ["backdrop-filter", style.backdropFilter],
        ["background-image", style.backgroundImage],
        ["animation-name", style.animationName],
      ].filter(([, value]) => value !== "none");
      for (const [property, value] of painted) {
        chromeHits.push(`${describe(element)} ${property}=${value}`);
      }
    }

    // Painted borders must be the element's own resolved --paper-rule; the
    // token is converted to rgb inside the collector, never compared as a
    // hardcoded hex string.
    const rule = parseColor(style.getPropertyValue("--paper-rule"));
    for (const side of borderSides) {
      const width = Number.parseFloat(
        style[`border${side}Width` as "borderTopWidth"],
      );
      const sideStyle = style[`border${side}Style` as "borderTopStyle"];
      if (sideStyle === "none" || !Number.isFinite(width) || width <= 0) {
        continue;
      }
      const color = parseColor(style[`border${side}Color` as "borderTopColor"]);
      if (color && rule && !sameRgb(color.rgb, rule.rgb)) {
        nonRuleBorders.push(
          `${describe(element)} border-${side.toLowerCase()}: ${style[`border${side}Color` as "borderTopColor"]} vs --paper-rule ${style.getPropertyValue("--paper-rule").trim()}`,
        );
      }
    }

    const background = parseColor(style.backgroundColor);
    if (background && background.alpha === 1) {
      if (!tints.includes(element.tagName)) {
        tints.push(element.tagName);
      }
      const codeBg = parseColor(style.getPropertyValue("--paper-code-bg"));
      const mark = parseColor(style.getPropertyValue("--paper-mark"));
      if (
        !sameRgb(background.rgb, codeBg?.rgb ?? null) &&
        !sameRgb(background.rgb, mark?.rgb ?? null)
      ) {
        badTints.push(
          `${describe(element)} background ${style.backgroundColor} vs --paper-code-bg/--paper-mark`,
        );
      }
    }
  }

  const badges = typeset.querySelectorAll("[data-slot=badge]").length;

  const interactive = {
    headingAnchor: 0,
    figureEnlarge: 0,
    bodyLink: 0,
    other: 0,
  };
  for (const element of typeset.querySelectorAll(
    'a, button, input, select, textarea, [role="switch"], [tabindex]',
  )) {
    if (element.matches('a[aria-label="Link to this section"]')) {
      interactive.headingAnchor += 1;
    } else if (element.matches("button[popovertarget]")) {
      interactive.figureEnlarge += 1;
    } else if (element.matches("a[href]")) {
      interactive.bodyLink += 1;
    } else {
      interactive.other += 1;
    }
  }

  return {
    measureTrackPx,
    bodyParagraphWidthPx,
    charsPerLine,
    inkContrast,
    figures,
    loadedFigures,
    fullBleed: fullBleedFigures.length,
    fullBleedWidthPx,
    assetPaths,
    assetSrcs,
    sweptElements: swept.length,
    chromeHits,
    nonRuleBorders,
    tints,
    badTints,
    badges,
    interactive,
  };
}

/**
 * Percent divergence between two widths, two decimals: 672 vs 700 → 4.
 * Pure maths — safe to call on either side of the page boundary.
 */
export function widthDivergencePct(a: number, b: number): number {
  return Math.round((Math.abs(a - b) / Math.max(a, b)) * 10000) / 100;
}
