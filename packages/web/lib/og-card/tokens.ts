/**
 * READ03-002 — Satori-readable resolved constants for the 1200x630 OG unfurl card.
 *
 * Satori cannot read CSS custom properties or Tailwind classes, so this module
 * resolves the DARK-palette values from tokens.css into plain literals. The
 * token-parity test pins every constant against the committed .dark block so
 * drift is caught the same CI run it happens.
 *
 * ZERO runtime imports: no Satori, no resvg, no DOM, no fonts. Pure constants.
 */

/** The facet-glyph path data — lifted VERBATIM from BrandMark.tsx. */
const FACET_GLYPH_PATH = "M10 1.5 L18 6.5 V13.5 L10 18.5 L2 13.5 V6.5 Z";

export const OG_TOKENS = Object.freeze({
  colours: Object.freeze({
    background: "#0a0e14",
    foreground: "#e8e4de",
    edgeAccent: "#f5a623",
    mutedInk: "#9fadc0",
    facetLineStops: Object.freeze({
      /** Stored in multi-line form matching tokens.css so whitespace-normalised
       *  comparison produces the same canonical string for both sources. */
      gradient: `linear-gradient(
    90deg,
    rgb(245 166 35 / 0.55),
    rgb(245 166 35 / 0) 60%
  )`,
    }),
  }),

  geometry: Object.freeze({
    canvas: Object.freeze({ width: 1200, height: 630 }),
    padding: 64,
    heroSplit: Object.freeze({ titlePercent: 58, imagePercent: 42 }),
    facetCut: "14px",
    edgeAccentBar: 4,
  }),

  type: Object.freeze({
    titleFontSize: 56,
    titleLineHeight: 1.15,
    titleFontWeight: 650,
    titleLineClamp: 3,
    watermarkOpacity: 0.08,
  }),

  glyph: Object.freeze({
    path: FACET_GLYPH_PATH,
    viewBox: "0 0 20 20",
  }),
});
