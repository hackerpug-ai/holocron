import { BrandMark } from "@/components/BrandMark";

export type UnfurlCardVariant = "hero" | "no-figure" | "withdrawn";

export type UnfurlCardProps = {
  variant: UnfurlCardVariant;
  title?: string;
  description?: string;
  imageUrl?: string;
};

/**
 * The 1200×630 OG card, server-rendered by `ImageResponse` at
 * `/d/[token]/opengraph-image` — dark in both themes, since it is a flat
 * raster image with no ambient CSS theming, and the one surface with no
 * reading measure, so the identity treatment (facet line, facet cut) is
 * unrestricted here.
 *
 * IMPORTANT: this is the Tailwind/DOM preview for pixel review in this
 * sandbox, not the production artifact. Satori (what `ImageResponse` renders
 * through) only understands a constrained inline-style flexbox subset — no
 * Tailwind classes, no CSS custom properties, `display: flex` required on
 * every element with children. The actual `opengraph-image.tsx` route needs
 * a second, inline-style-only version of this composition built against
 * that constraint; it does not exist yet and is tracked separately.
 */
export function UnfurlCard({
  variant,
  title,
  description,
  imageUrl,
}: UnfurlCardProps) {
  if (variant === "withdrawn") {
    return (
      <div className="dark relative flex aspect-[1200/630] w-full items-center justify-center overflow-hidden bg-background">
        <BrandMark className="opacity-30" variant="outline" />
      </div>
    );
  }

  if (variant === "hero" && imageUrl) {
    return (
      <div className="dark relative flex aspect-[1200/630] w-full overflow-hidden bg-background">
        <div className="flex w-[58%] flex-col justify-center gap-3 p-10">
          <BrandMark variant="glyph+wordmark" />
          <span className="line-clamp-3 font-semibold text-foreground text-title">
            {title}
          </span>
          {description && (
            <span className="line-clamp-2 text-muted-foreground text-lead">
              {description}
            </span>
          )}
        </div>
        <div
          className="relative w-[42%] shrink-0 bg-cover bg-center"
          style={{
            backgroundImage: `linear-gradient(90deg, rgb(20 23 28 / 0.4), rgb(20 23 28 / 0) 60%), url(${imageUrl})`,
          }}
        />
      </div>
    );
  }

  return (
    <div className="dark relative flex aspect-[1200/630] w-full flex-col justify-center gap-3 overflow-hidden bg-background p-10">
      <BrandMark variant="glyph+wordmark" />
      <span className="line-clamp-3 font-semibold text-foreground text-title">
        {title}
      </span>
      {description && (
        <span className="line-clamp-2 text-muted-foreground text-lead">
          {description}
        </span>
      )}
      <BrandMark className="absolute right-8 bottom-8" variant="watermark" />
    </div>
  );
}
