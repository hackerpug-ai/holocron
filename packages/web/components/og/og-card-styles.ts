import type { CSSProperties } from "react";

import { OG_TOKENS } from "@/lib/og-card/tokens";

/**
 * The one composition truth for the 1200x630 OG unfurl card (READ03-003).
 *
 * Every constant below is either an `OG_TOKENS` literal or an arithmetic
 * composition of them — no colour and no spacing value of the card lives
 * anywhere else, so the Satori raster (OGCard) and the DOM pixel-review
 * mirror (UnfurlCard) cannot drift from each other or from tokens.css. The
 * multipliers that do appear are named steps of the card scale (a bar-width,
 * a half-padding, a quarter of the title ramp), not free-standing values.
 *
 * The style objects are Satori-subset compatible AND valid DOM inline
 * styles: plain camelCase properties, no CSS custom properties, no Tailwind
 * classes, `display: flex` on every element that carries children.
 */

/** The variant union both renderers speak. */
export type OGCardVariant = "hero" | "no-hero" | "withdrawn";

/** Satori's `lineClamp` has no DOM-typed counterpart in CSSProperties. */
export type OGCardStyle = CSSProperties & { lineClamp?: number };

/**
 * The withdrawn card's only sentence. A revoked link's card never carries
 * the document title — not in the tree, not anywhere.
 */
export const OG_WITHDRAWN_MESSAGE = "This document is no longer shared.";

/**
 * The font-family name the OG tree references. The route (READ03-004) must
 * register the committed subset font
 * (`packages/web/assets/og/archivo-latin-650-subset.ttf` — Archivo, the
 * chrome identity face, instantiated at the token weight and subset to
 * Latin; SIL OFL) under THIS name, passing its bytes as an ArrayBuffer at
 * `OG_TOKENS.type.titleFontWeight`.
 */
export const OG_FONT_FAMILY = "Archivo";

/** BrandMark's wordmark tracking, lifted verbatim like the glyph path —
 * typography, outside the colour/spacing token bridge's domain. */
const WORDMARK_TRACKING = "0.08em";

// ── card scale: named compositions of OG_TOKENS ────────────────────────────
const CANVAS = OG_TOKENS.geometry.canvas;
const PADDING = OG_TOKENS.geometry.padding;
const BAR = OG_TOKENS.geometry.edgeAccentBar;
/** The facet cut as a number — parsed from the token's "14px" form. */
const CUT = Number.parseFloat(OG_TOKENS.geometry.facetCut);
/** The brand glyph is half a padding step (32px). */
const GLYPH = PADDING / 2;
/** The withdrawn mark steps up one full padding (64px) — a lone quiet mark. */
const WITHDRAWN_MARK = PADDING;
/** The wordmark is a quarter-step of the title ramp (14px). */
const WORDMARK = OG_TOKENS.type.titleFontSize / 4;
/** The stack rhythm is a quarter-step of the card padding (16px). */
const STACK_GAP = PADDING / 4;
/** The brand-row gap is two bar-widths (8px, BrandMark's gap-2). */
const BRAND_GAP = BAR * 2;
/** The no-hero watermark is half the canvas height (315px). */
const WATERMARK = CANVAS.height / 2;
/** A 45°-rotated square of this side, centred on the frame corner, cuts
 * exactly CUT along each edge: half its diagonal spans one cut length. */
const CUT_OVERLAY_SIDE = CUT * Math.SQRT2;
/**
 * The facet-line gradient, rendered-form normalised. The token stores the
 * multi-line `rgb(r g b / a)` form so the parity test compares it to
 * tokens.css verbatim; two pure syntax transforms make it renderable —
 * whitespace collapsed to one line (Satori's gradient parser reads a single
 * line only) and each `rgb(r g b / a)` stop rewritten as the classic
 * `rgba(r, g, b, a)` (Satori 0.16.0 mis-parses the space-alpha form and
 * paints its transparent stop as opaque black). Same values, same stops,
 * same geometry — only the spelling changes.
 */
const FACET_GRADIENT = OG_TOKENS.colours.facetLineStops.gradient
  .replace(/\s+/g, " ")
  .trim()
  .replace(
    /rgb\(\s*(\d+)\s+(\d+)\s+(\d+)\s+\/\s*([\d.]+)\s*\)/g,
    (_match, r, g, b, a) => `rgba(${r}, ${g}, ${b}, ${a})`,
  );

// ── shared styles ───────────────────────────────────────────────────────────

/** The dark card canvas — dark in BOTH themes by construction. */
export const OG_CANVAS_STYLE: OGCardStyle = Object.freeze({
  backgroundColor: OG_TOKENS.colours.background,
  display: "flex",
  flexDirection: "column",
  fontFamily: OG_FONT_FAMILY,
  height: CANVAS.height,
  overflow: "hidden",
  position: "relative",
  width: CANVAS.width,
});

/** The 4px --edge-accent bar across the top — the card's only loud accent. */
export const OG_EDGE_BAR_STYLE: OGCardStyle = Object.freeze({
  backgroundColor: OG_TOKENS.colours.edgeAccent,
  flexShrink: 0,
  height: BAR,
  width: "100%",
});

/** The brand row: facet glyph + tracked uppercase wordmark. */
export const OG_BRAND_ROW_STYLE: OGCardStyle = Object.freeze({
  alignItems: "center",
  display: "flex",
  flexDirection: "row",
  gap: BRAND_GAP,
});

/** The facet glyph at brand-row scale. */
export const OG_GLYPH_STYLE: OGCardStyle = Object.freeze({
  display: "flex",
  height: GLYPH,
  width: GLYPH,
});

/** The tracked uppercase wordmark. */
export const OG_WORDMARK_STYLE: OGCardStyle = Object.freeze({
  color: OG_TOKENS.colours.foreground,
  fontSize: WORDMARK,
  fontWeight: OG_TOKENS.type.titleFontWeight,
  letterSpacing: WORDMARK_TRACKING,
  textTransform: "uppercase",
});

/** The title ramp: 56/1.15/650, clamped to 3 lines — never shrunk to fit. */
export const OG_TITLE_STYLE: OGCardStyle = Object.freeze({
  color: OG_TOKENS.colours.foreground,
  fontSize: OG_TOKENS.type.titleFontSize,
  fontWeight: OG_TOKENS.type.titleFontWeight,
  lineClamp: OG_TOKENS.type.titleLineClamp,
  lineHeight: OG_TOKENS.type.titleLineHeight,
});

/** The withdrawn sentence rides the title ramp in muted ink — a statement,
 * never a title. */
export const OG_WITHDRAWN_MESSAGE_STYLE: OGCardStyle = Object.freeze({
  color: OG_TOKENS.colours.mutedInk,
  fontSize: OG_TOKENS.type.titleFontSize,
  fontWeight: OG_TOKENS.type.titleFontWeight,
  lineHeight: OG_TOKENS.type.titleLineHeight,
  textAlign: "center",
});

/** Hero body: the 58/42 split row. */
export const OG_HERO_BODY_STYLE: OGCardStyle = Object.freeze({
  alignItems: "stretch",
  display: "flex",
  flex: 1,
  flexDirection: "row",
  overflow: "hidden",
  padding: PADDING,
  position: "relative",
});

/** The hero title column — 58%, title block vertically centred. */
export const OG_HERO_TITLE_COLUMN_STYLE: OGCardStyle = Object.freeze({
  display: "flex",
  flexDirection: "column",
  gap: STACK_GAP,
  justifyContent: "center",
  paddingRight: STACK_GAP,
  width: `${OG_TOKENS.geometry.heroSplit.titlePercent}%`,
});

/**
 * The hero frame: a thin rim (one bar-width) around the image well, carrying
 * the facet-line gradient over an edge-accent base — the gradient burns
 * brightest at its 90deg origin and dissolves rightward (the token's own
 * stops), and the base keeps the rim — and therefore the facet-cut corner —
 * visible where the gradient has faded out. The cut itself is the rotated
 * background-coloured overlay below; Satori silently drops clip-path, so the
 * chamfer is realized as a real painted step.
 */
export const OG_HERO_FRAME_STYLE: OGCardStyle = Object.freeze({
  backgroundColor: OG_TOKENS.colours.edgeAccent,
  backgroundImage: FACET_GRADIENT,
  display: "flex",
  flexShrink: 0,
  padding: BAR,
  position: "relative",
  width: `${OG_TOKENS.geometry.heroSplit.imagePercent}%`,
});

/** The image well inside the rim — card-field coloured, so CONTAIN's
 * letterbox is indistinguishable from the card. */
export const OG_HERO_WELL_STYLE: OGCardStyle = Object.freeze({
  backgroundColor: OG_TOKENS.colours.background,
  display: "flex",
  flex: 1,
  overflow: "hidden",
});

/**
 * The hero image at CONTAIN — never cover. A centre-cropped chart is the
 * exact silent degradation this sprint exists to end.
 */
export const OG_HERO_IMAGE_STYLE: OGCardStyle = Object.freeze({
  height: "100%",
  objectFit: "contain",
  width: "100%",
});

/**
 * The facet-cut overlay: a background-coloured square rotated 45° centred on
 * the frame's top-right corner. Its half-diagonal spans one --facet-cut
 * along each edge, slicing rim and well diagonally — the chamfer, within
 * Satori's supported properties.
 */
export const OG_FACET_CUT_OVERLAY_STYLE: OGCardStyle = Object.freeze({
  backgroundColor: OG_TOKENS.colours.background,
  height: CUT_OVERLAY_SIDE,
  position: "absolute",
  right: -(CUT_OVERLAY_SIDE / 2),
  top: -(CUT_OVERLAY_SIDE / 2),
  transform: "rotate(45deg)",
  width: CUT_OVERLAY_SIDE,
});

/** No-hero body: the title block spans the full width. */
export const OG_NO_HERO_BODY_STYLE: OGCardStyle = Object.freeze({
  display: "flex",
  flex: 1,
  flexDirection: "column",
  gap: STACK_GAP,
  justifyContent: "center",
  overflow: "hidden",
  padding: PADDING,
  position: "relative",
});

/** Withdrawn body: mark + sentence, centred, no title, no hero. */
export const OG_WITHDRAWN_BODY_STYLE: OGCardStyle = Object.freeze({
  alignItems: "center",
  display: "flex",
  flex: 1,
  flexDirection: "column",
  gap: STACK_GAP,
  justifyContent: "center",
  overflow: "hidden",
  padding: PADDING,
  position: "relative",
});

/** The withdrawn mark: one padding-step glyph in muted ink. */
export const OG_WITHDRAWN_MARK_STYLE: OGCardStyle = Object.freeze({
  display: "flex",
  height: WITHDRAWN_MARK,
  width: WITHDRAWN_MARK,
});

/** The no-hero watermark: the facet glyph at 8% opacity, anchored at the
 * padding inset in the bottom-right corner. */
export const OG_WATERMARK_GLYPH_STYLE: OGCardStyle = Object.freeze({
  bottom: PADDING,
  height: WATERMARK,
  opacity: OG_TOKENS.type.watermarkOpacity,
  position: "absolute",
  right: PADDING,
  width: WATERMARK,
});
