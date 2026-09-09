// packages/web/lib/og-card/tokens.ts
var FACET_GLYPH_PATH = "M10 1.5 L18 6.5 V13.5 L10 18.5 L2 13.5 V6.5 Z";
var OG_TOKENS = Object.freeze({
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
  )`
    })
  }),
  geometry: Object.freeze({
    canvas: Object.freeze({ width: 1200, height: 630 }),
    padding: 64,
    heroSplit: Object.freeze({ titlePercent: 58, imagePercent: 42 }),
    facetCut: "14px",
    edgeAccentBar: 4
  }),
  type: Object.freeze({
    titleFontSize: 56,
    titleLineHeight: 1.15,
    titleFontWeight: 650,
    titleLineClamp: 3,
    watermarkOpacity: 0.08
  }),
  glyph: Object.freeze({
    path: FACET_GLYPH_PATH,
    viewBox: "0 0 20 20"
  })
});

// packages/web/components/og/og-card-styles.ts
var OG_WITHDRAWN_MESSAGE = "This document is no longer shared.";
var OG_FONT_FAMILY = "Archivo";
var WORDMARK_TRACKING = "0.08em";
var CANVAS = OG_TOKENS.geometry.canvas;
var PADDING = OG_TOKENS.geometry.padding;
var BAR = OG_TOKENS.geometry.edgeAccentBar;
var CUT = Number.parseFloat(OG_TOKENS.geometry.facetCut);
var GLYPH = PADDING / 2;
var WITHDRAWN_MARK = PADDING;
var WORDMARK = OG_TOKENS.type.titleFontSize / 4;
var STACK_GAP = PADDING / 4;
var BRAND_GAP = BAR * 2;
var WATERMARK = CANVAS.height / 2;
var CUT_OVERLAY_SIDE = CUT * Math.SQRT2;
var FACET_GRADIENT = OG_TOKENS.colours.facetLineStops.gradient.replace(/\s+/g, " ").trim().replace(
  /rgb\(\s*(\d+)\s+(\d+)\s+(\d+)\s+\/\s*([\d.]+)\s*\)/g,
  (_match, r, g, b, a) => `rgba(${r}, ${g}, ${b}, ${a})`
);
var OG_CANVAS_STYLE = Object.freeze({
  backgroundColor: OG_TOKENS.colours.background,
  display: "flex",
  flexDirection: "column",
  fontFamily: OG_FONT_FAMILY,
  height: CANVAS.height,
  overflow: "hidden",
  position: "relative",
  width: CANVAS.width
});
var OG_EDGE_BAR_STYLE = Object.freeze({
  backgroundColor: OG_TOKENS.colours.edgeAccent,
  flexShrink: 0,
  height: BAR,
  width: "100%"
});
var OG_BRAND_ROW_STYLE = Object.freeze({
  alignItems: "center",
  display: "flex",
  flexDirection: "row",
  gap: BRAND_GAP
});
var OG_GLYPH_STYLE = Object.freeze({
  display: "flex",
  height: GLYPH,
  width: GLYPH
});
var OG_WORDMARK_STYLE = Object.freeze({
  color: OG_TOKENS.colours.foreground,
  fontSize: WORDMARK,
  fontWeight: OG_TOKENS.type.titleFontWeight,
  letterSpacing: WORDMARK_TRACKING,
  textTransform: "uppercase"
});
var OG_TITLE_STYLE = Object.freeze({
  color: OG_TOKENS.colours.foreground,
  fontSize: OG_TOKENS.type.titleFontSize,
  fontWeight: OG_TOKENS.type.titleFontWeight,
  lineClamp: OG_TOKENS.type.titleLineClamp,
  lineHeight: OG_TOKENS.type.titleLineHeight
});
var OG_WITHDRAWN_MESSAGE_STYLE = Object.freeze({
  color: OG_TOKENS.colours.mutedInk,
  fontSize: OG_TOKENS.type.titleFontSize,
  fontWeight: OG_TOKENS.type.titleFontWeight,
  lineHeight: OG_TOKENS.type.titleLineHeight,
  textAlign: "center"
});
var OG_HERO_BODY_STYLE = Object.freeze({
  alignItems: "stretch",
  display: "flex",
  flex: 1,
  flexDirection: "row",
  overflow: "hidden",
  padding: PADDING,
  position: "relative"
});
var OG_HERO_TITLE_COLUMN_STYLE = Object.freeze({
  display: "flex",
  flexDirection: "column",
  gap: STACK_GAP,
  justifyContent: "center",
  paddingRight: STACK_GAP,
  width: `${OG_TOKENS.geometry.heroSplit.titlePercent}%`
});
var OG_HERO_FRAME_STYLE = Object.freeze({
  backgroundColor: OG_TOKENS.colours.edgeAccent,
  backgroundImage: FACET_GRADIENT,
  display: "flex",
  flexShrink: 0,
  padding: BAR,
  position: "relative",
  width: `${OG_TOKENS.geometry.heroSplit.imagePercent}%`
});
var OG_HERO_WELL_STYLE = Object.freeze({
  backgroundColor: OG_TOKENS.colours.background,
  display: "flex",
  flex: 1,
  overflow: "hidden"
});
var OG_HERO_IMAGE_STYLE = Object.freeze({
  height: "100%",
  objectFit: "contain",
  width: "100%"
});
var OG_FACET_CUT_OVERLAY_STYLE = Object.freeze({
  backgroundColor: OG_TOKENS.colours.background,
  height: CUT_OVERLAY_SIDE,
  position: "absolute",
  right: -(CUT_OVERLAY_SIDE / 2),
  top: -(CUT_OVERLAY_SIDE / 2),
  transform: "rotate(45deg)",
  width: CUT_OVERLAY_SIDE
});
var OG_NO_HERO_BODY_STYLE = Object.freeze({
  display: "flex",
  flex: 1,
  flexDirection: "column",
  gap: STACK_GAP,
  justifyContent: "center",
  overflow: "hidden",
  padding: PADDING,
  position: "relative"
});
var OG_WITHDRAWN_BODY_STYLE = Object.freeze({
  alignItems: "center",
  display: "flex",
  flex: 1,
  flexDirection: "column",
  gap: STACK_GAP,
  justifyContent: "center",
  overflow: "hidden",
  padding: PADDING,
  position: "relative"
});
var OG_WITHDRAWN_MARK_STYLE = Object.freeze({
  display: "flex",
  height: WITHDRAWN_MARK,
  width: WITHDRAWN_MARK
});
var OG_WATERMARK_GLYPH_STYLE = Object.freeze({
  bottom: PADDING,
  height: WATERMARK,
  opacity: OG_TOKENS.type.watermarkOpacity,
  position: "absolute",
  right: PADDING,
  width: WATERMARK
});

// packages/web/components/og/OGCard.tsx
import { jsx, jsxs } from "react/jsx-runtime";
function requireFontData(fontData) {
  if (!(fontData instanceof ArrayBuffer) || fontData.byteLength === 0) {
    throw new Error(
      "OGCard: fontData must carry the committed subset font bytes as a non-empty ArrayBuffer \u2014 Satori silently renders tofu without a font"
    );
  }
  return fontData;
}
function requireHeroImageData(heroImageData) {
  if (!(heroImageData instanceof ArrayBuffer) || heroImageData.byteLength === 0) {
    throw new Error(
      "OGCard: variant 'hero' requires non-empty heroImageData bytes \u2014 a broken hero renders worse than no hero; fall back to the 'no-hero' variant instead"
    );
  }
  return heroImageData;
}
function requireTitle(title, variant) {
  if (typeof title !== "string" || title.trim().length === 0) {
    throw new Error(
      `OGCard: variant '${variant}' requires a non-empty title \u2014 a titleless live card is a broken card`
    );
  }
  return title;
}
function BrandRow() {
  return /* @__PURE__ */ jsxs("div", { style: OG_BRAND_ROW_STYLE, children: [
    /* @__PURE__ */ jsx("svg", { style: OG_GLYPH_STYLE, viewBox: OG_TOKENS.glyph.viewBox, children: /* @__PURE__ */ jsx("path", { d: OG_TOKENS.glyph.path, fill: OG_TOKENS.colours.foreground }) }),
    /* @__PURE__ */ jsx("div", { style: OG_WORDMARK_STYLE, children: "Holocron" })
  ] });
}
function HeroTree({
  title,
  heroImageData
}) {
  return /* @__PURE__ */ jsxs("div", { style: OG_CANVAS_STYLE, children: [
    /* @__PURE__ */ jsx("div", { style: OG_EDGE_BAR_STYLE }),
    /* @__PURE__ */ jsxs("div", { style: OG_HERO_BODY_STYLE, children: [
      /* @__PURE__ */ jsxs("div", { style: OG_HERO_TITLE_COLUMN_STYLE, children: [
        BrandRow(),
        /* @__PURE__ */ jsx("div", { style: OG_TITLE_STYLE, children: title })
      ] }),
      /* @__PURE__ */ jsxs("div", { style: OG_HERO_FRAME_STYLE, children: [
        /* @__PURE__ */ jsx("div", { style: OG_HERO_WELL_STYLE, children: /* @__PURE__ */ jsx(
          "img",
          {
            alt: "",
            src: heroImageData,
            style: OG_HERO_IMAGE_STYLE
          }
        ) }),
        /* @__PURE__ */ jsx("div", { style: OG_FACET_CUT_OVERLAY_STYLE })
      ] })
    ] })
  ] });
}
function NoHeroTree({ title }) {
  return /* @__PURE__ */ jsxs("div", { style: OG_CANVAS_STYLE, children: [
    /* @__PURE__ */ jsx("div", { style: OG_EDGE_BAR_STYLE }),
    /* @__PURE__ */ jsxs("div", { style: OG_NO_HERO_BODY_STYLE, children: [
      BrandRow(),
      /* @__PURE__ */ jsx("div", { style: OG_TITLE_STYLE, children: title }),
      /* @__PURE__ */ jsx("svg", { style: OG_WATERMARK_GLYPH_STYLE, viewBox: OG_TOKENS.glyph.viewBox, children: /* @__PURE__ */ jsx("path", { d: OG_TOKENS.glyph.path, fill: OG_TOKENS.colours.foreground }) })
    ] })
  ] });
}
function WithdrawnTree() {
  return /* @__PURE__ */ jsxs("div", { style: OG_CANVAS_STYLE, children: [
    /* @__PURE__ */ jsx("div", { style: OG_EDGE_BAR_STYLE }),
    /* @__PURE__ */ jsxs("div", { style: OG_WITHDRAWN_BODY_STYLE, children: [
      /* @__PURE__ */ jsx("svg", { style: OG_WITHDRAWN_MARK_STYLE, viewBox: OG_TOKENS.glyph.viewBox, children: /* @__PURE__ */ jsx("path", { d: OG_TOKENS.glyph.path, fill: OG_TOKENS.colours.mutedInk }) }),
      /* @__PURE__ */ jsx("div", { style: OG_WITHDRAWN_MESSAGE_STYLE, children: OG_WITHDRAWN_MESSAGE })
    ] })
  ] });
}
function OGCard({
  variant,
  title,
  heroImageData,
  fontData
}) {
  requireFontData(fontData);
  switch (variant) {
    case "hero":
      return HeroTree({
        heroImageData: requireHeroImageData(heroImageData),
        title: requireTitle(title, variant)
      });
    case "no-hero":
      return NoHeroTree({ title: requireTitle(title, variant) });
    case "withdrawn":
      return WithdrawnTree();
  }
}
export {
  OGCard
};
