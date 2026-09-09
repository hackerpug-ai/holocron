import type { CSSProperties } from "react";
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
} from "@/components/og/og-card-styles";
import { OG_TOKENS } from "@/lib/og-card/tokens";

export type UnfurlCardProps = {
  variant: OGCardVariant;
  title?: string;
  /** The hero image source for the DOM preview (the Satori renderer embeds
   * the same image's bytes instead). */
  heroImageUrl?: string;
};

/**
 * The DOM mirror of the 1200x630 OG unfurl card — the Storybook pixel-review
 * surface for READ03-003's Satori composition (OGCard). This is the PREVIEW,
 * never the production artifact and never imported by `app/**`.
 *
 * One composition truth, two renderers: every style constant here is
 * imported from `components/og/og-card-styles.ts` — the exact objects the
 * Satori tree consumes — so this mirror can no longer drift from the shipped
 * raster. The corrections this task made against the old preview: the hero
 * renders at CONTAIN inside the facet frame (the old `bg-cover` was the
 * cover-crop defect class this sprint repairs), the description is gone
 * (the spec forbids body prose on the card; og:description lives in the meta
 * tags), and the variant union is OGCard's (`no-hero`, not `no-figure`).
 *
 * DOM-only additions that carry no design values of their own: the img
 * `alt`, and the `-webkit-line-clamp` pair that realises the same clamp the
 * Satori `lineClamp` property performs natively, using the token's own
 * clamp count.
 */

/** The DOM-side realisation of OG_TITLE_STYLE's clamp (Satori supports
 * `lineClamp` natively; browsers want the -webkit-box pair). */
const DOM_TITLE_CLAMP: CSSProperties = {
  WebkitBoxOrient: "vertical",
  WebkitLineClamp: OG_TOKENS.type.titleLineClamp,
  display: "-webkit-box",
  overflow: "hidden",
};

function BrandRow() {
  return (
    <div style={OG_BRAND_ROW_STYLE}>
      {/* biome-ignore lint/a11y/noSvgWithoutTitle: aria-hidden decorative glyph, never announced */}
      <svg aria-hidden style={OG_GLYPH_STYLE} viewBox={OG_TOKENS.glyph.viewBox}>
        <path d={OG_TOKENS.glyph.path} fill={OG_TOKENS.colours.foreground} />
      </svg>
      <div style={OG_WORDMARK_STYLE}>Holocron</div>
    </div>
  );
}

export function UnfurlCard({ variant, title, heroImageUrl }: UnfurlCardProps) {
  if (variant === "withdrawn") {
    // `title` is deliberately unreachable here — the withdrawn mirror has no
    // title node, mirroring the raster's leak-freedom.
    return (
      <div style={OG_CANVAS_STYLE}>
        <div style={OG_EDGE_BAR_STYLE} />
        <div style={OG_WITHDRAWN_BODY_STYLE}>
          {/* biome-ignore lint/a11y/noSvgWithoutTitle: aria-hidden decorative mark, never announced */}
          <svg
            aria-hidden
            style={OG_WITHDRAWN_MARK_STYLE}
            viewBox={OG_TOKENS.glyph.viewBox}
          >
            <path d={OG_TOKENS.glyph.path} fill={OG_TOKENS.colours.mutedInk} />
          </svg>
          <div style={OG_WITHDRAWN_MESSAGE_STYLE}>{OG_WITHDRAWN_MESSAGE}</div>
        </div>
      </div>
    );
  }

  if (variant === "hero" && heroImageUrl) {
    return (
      <div style={OG_CANVAS_STYLE}>
        <div style={OG_EDGE_BAR_STYLE} />
        <div style={OG_HERO_BODY_STYLE}>
          <div style={OG_HERO_TITLE_COLUMN_STYLE}>
            <BrandRow />
            <div style={{ ...OG_TITLE_STYLE, ...DOM_TITLE_CLAMP }}>{title}</div>
          </div>
          <div style={OG_HERO_FRAME_STYLE}>
            <div style={OG_HERO_WELL_STYLE}>
              {/* biome-ignore lint/performance/noImgElement: the mirror is a Storybook preview; next/image is a client component the sandbox preview must not carry */}
              <img
                alt={title ?? ""}
                src={heroImageUrl}
                style={OG_HERO_IMAGE_STYLE}
              />
            </div>
            <div style={OG_FACET_CUT_OVERLAY_STYLE} />
          </div>
        </div>
      </div>
    );
  }

  return (
    <div style={OG_CANVAS_STYLE}>
      <div style={OG_EDGE_BAR_STYLE} />
      <div style={OG_NO_HERO_BODY_STYLE}>
        <BrandRow />
        <div style={{ ...OG_TITLE_STYLE, ...DOM_TITLE_CLAMP }}>{title}</div>
        {/* biome-ignore lint/a11y/noSvgWithoutTitle: aria-hidden decorative watermark, never announced */}
        <svg
          aria-hidden
          style={OG_WATERMARK_GLYPH_STYLE}
          viewBox={OG_TOKENS.glyph.viewBox}
        >
          <path d={OG_TOKENS.glyph.path} fill={OG_TOKENS.colours.foreground} />
        </svg>
      </div>
    </div>
  );
}
