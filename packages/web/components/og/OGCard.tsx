import type { ReactElement } from "react";

import { OG_TOKENS } from "@/lib/og-card/tokens";

import {
  OG_BRAND_ROW_STYLE,
  OG_CANVAS_STYLE,
  OG_EDGE_BAR_STYLE,
  OG_FACET_CUT_OVERLAY_STYLE,
  OG_GLYPH_STYLE,
  OG_HERO_BODY_STYLE,
  OG_HERO_FRAME_STYLE,
  OG_HERO_IMAGE_STYLE,
  OG_HERO_TITLE_COLUMN_STYLE,
  OG_HERO_WELL_STYLE,
  OG_NO_HERO_BODY_STYLE,
  OG_TITLE_STYLE,
  OG_WATERMARK_GLYPH_STYLE,
  OG_WITHDRAWN_BODY_STYLE,
  OG_WITHDRAWN_MARK_STYLE,
  OG_WITHDRAWN_MESSAGE,
  OG_WITHDRAWN_MESSAGE_STYLE,
  OG_WORDMARK_STYLE,
  type OGCardVariant,
} from "./og-card-styles";

/**
 * READ03-003 — the pure Satori composition of the 1200x630 dark unfurl card.
 *
 * This is an ELEMENT-TREE FACTORY and nothing else: it returns the
 * Satori-ready root and never renders, fetches, or touches the DOM. The
 * `/d/[token]/opengraph-image` route (READ03-004) pairs this tree with
 * `ImageResponse`. Every colour, spacing and type value is consumed from
 * `lib/og-card/tokens.ts` via `og-card-styles.ts` — the card is dark in BOTH
 * themes by construction, because every colour is OG_TOKENS's resolved dark
 * value.
 *
 * Satori constraint set (it silently drops what it does not understand,
 * which is worse than a crash):
 * - inline style objects only — no Tailwind classes, no CSS custom properties
 * - `display: flex` on every element that carries children
 * - the embedded font arrives as an ArrayBuffer (see `OGCardProps.fontData`)
 * - the hero is object-fit CONTAIN inside the facet frame — never cover
 * - the facet-cut corner is a painted rotated-square step, NOT clip-path
 *   (Satori does not implement clip-path; `lineClamp` it does support)
 * - no description, reading time, or body prose — og:description lives in
 *   the meta tags only
 *
 * Font pairing contract: register `packages/web/assets/og/
 * archivo-latin-650-subset.ttf` under `OG_FONT_FAMILY` at weight
 * `OG_TOKENS.type.titleFontWeight`, style `normal`, and pass THE SAME bytes
 * here as `fontData`.
 */
export type OGCardProps = {
  variant: OGCardVariant;
  /** The document title. Required for the live variants; ignored (never
   * rendered) for `withdrawn`, so a revoked link cannot leak it. */
  title?: string;
  /** The document's first image bytes at CONTAIN inside the facet frame.
   * Required for `hero`; unused by the other variants. */
  heroImageData?: ArrayBuffer;
  /** The committed subset font's bytes (see the pairing contract above). */
  fontData: ArrayBuffer;
};

function requireFontData(fontData: ArrayBuffer | undefined): ArrayBuffer {
  if (!(fontData instanceof ArrayBuffer) || fontData.byteLength === 0) {
    throw new Error(
      "OGCard: fontData must carry the committed subset font bytes as a non-empty ArrayBuffer — Satori silently renders tofu without a font",
    );
  }
  return fontData;
}

function requireHeroImageData(
  heroImageData: ArrayBuffer | undefined,
): ArrayBuffer {
  if (
    !(heroImageData instanceof ArrayBuffer) ||
    heroImageData.byteLength === 0
  ) {
    throw new Error(
      "OGCard: variant 'hero' requires non-empty heroImageData bytes — a broken hero renders worse than no hero; fall back to the 'no-hero' variant instead",
    );
  }
  return heroImageData;
}

function requireTitle(
  title: string | undefined,
  variant: OGCardVariant,
): string {
  if (typeof title !== "string" || title.trim().length === 0) {
    throw new Error(
      `OGCard: variant '${variant}' requires a non-empty title — a titleless live card is a broken card`,
    );
  }
  return title;
}

/** The brand row: facet glyph + tracked uppercase wordmark, mirroring
 * BrandMark's structure at card scale. */
function BrandRow(): ReactElement {
  return (
    <div style={OG_BRAND_ROW_STYLE}>
      {/* biome-ignore lint/a11y/noSvgWithoutTitle: decorative identity glyph in a Satori-only raster tree, never announced */}
      <svg style={OG_GLYPH_STYLE} viewBox={OG_TOKENS.glyph.viewBox}>
        <path d={OG_TOKENS.glyph.path} fill={OG_TOKENS.colours.foreground} />
      </svg>
      <div style={OG_WORDMARK_STYLE}>Holocron</div>
    </div>
  );
}

/** Hero: 58/42 split — title block left clamped 3 lines, first image right
 * at CONTAIN inside the facet-line frame with one facet-cut corner. */
function HeroTree({
  title,
  heroImageData,
}: {
  title: string;
  heroImageData: ArrayBuffer;
}): ReactElement {
  return (
    <div style={OG_CANVAS_STYLE}>
      <div style={OG_EDGE_BAR_STYLE} />
      <div style={OG_HERO_BODY_STYLE}>
        <div style={OG_HERO_TITLE_COLUMN_STYLE}>
          {BrandRow()}
          <div style={OG_TITLE_STYLE}>{title}</div>
        </div>
        <div style={OG_HERO_FRAME_STYLE}>
          <div style={OG_HERO_WELL_STYLE}>
            {/* Satori accepts ArrayBuffer img sources; React's DOM img
                typing does not, and this tree never renders through
                react-dom. */}
            {/** biome-ignore lint/performance/noImgElement: Satori-only raster tree, never mounted in a DOM; next/image is a client component */}
            <img
              alt=""
              src={heroImageData as unknown as string}
              style={OG_HERO_IMAGE_STYLE}
            />
          </div>
          <div style={OG_FACET_CUT_OVERLAY_STYLE} />
        </div>
      </div>
    </div>
  );
}

/** No-hero: full-width title block + the facet glyph at 8% opacity anchored
 * bottom-right — a card worth clicking, not an error and not a blank. */
function NoHeroTree({ title }: { title: string }): ReactElement {
  return (
    <div style={OG_CANVAS_STYLE}>
      <div style={OG_EDGE_BAR_STYLE} />
      <div style={OG_NO_HERO_BODY_STYLE}>
        {BrandRow()}
        <div style={OG_TITLE_STYLE}>{title}</div>
        {/* biome-ignore lint/a11y/noSvgWithoutTitle: decorative watermark glyph in a Satori-only raster tree, never announced */}
        <svg style={OG_WATERMARK_GLYPH_STYLE} viewBox={OG_TOKENS.glyph.viewBox}>
          <path d={OG_TOKENS.glyph.path} fill={OG_TOKENS.colours.foreground} />
        </svg>
      </div>
    </div>
  );
}

/** Withdrawn-neutral: mark + 'This document is no longer shared' — no title,
 * no hero, no wordmark. A revoked link leaks nothing through its card. */
function WithdrawnTree(): ReactElement {
  return (
    <div style={OG_CANVAS_STYLE}>
      <div style={OG_EDGE_BAR_STYLE} />
      <div style={OG_WITHDRAWN_BODY_STYLE}>
        {/* biome-ignore lint/a11y/noSvgWithoutTitle: decorative mark in a Satori-only raster tree, never announced */}
        <svg style={OG_WITHDRAWN_MARK_STYLE} viewBox={OG_TOKENS.glyph.viewBox}>
          <path d={OG_TOKENS.glyph.path} fill={OG_TOKENS.colours.mutedInk} />
        </svg>
        <div style={OG_WITHDRAWN_MESSAGE_STYLE}>{OG_WITHDRAWN_MESSAGE}</div>
      </div>
    </div>
  );
}

/**
 * Compose the Satori-ready element tree for one card variant. Pure: a
 * function of its props alone, zero I/O, zero hooks, zero DOM.
 */
export function OGCard({
  variant,
  title,
  heroImageData,
  fontData,
}: OGCardProps): ReactElement {
  requireFontData(fontData);

  switch (variant) {
    case "hero":
      // The tree builders are CALLED, never JSX-invoked: OGCard must return
      // the composed HOST-element tree (Satori-ready), not a component
      // element Satori would silently skip.
      return HeroTree({
        heroImageData: requireHeroImageData(heroImageData),
        title: requireTitle(title, variant),
      });
    case "no-hero":
      return NoHeroTree({ title: requireTitle(title, variant) });
    case "withdrawn":
      // `title` is deliberately unreachable here — the withdrawn tree has no
      // title node at all, so a cached unfurl can never leak it.
      return WithdrawnTree();
  }
}
