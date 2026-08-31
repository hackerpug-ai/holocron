import { cn } from "@/lib/utils";

export type BrandMarkProps = React.ComponentProps<"span"> & {
  variant?: "glyph" | "glyph+wordmark" | "outline" | "watermark";
};

/**
 * The facet glyph identity mark — appears on every surface family (sign-in,
 * rail, phone headers, provenance band, empty family, unfurl) with no PRD
 * prose ever naming it as a component. Monochrome by design: never a link,
 * never amber, so it reads as chrome rather than a branded or interactive
 * accent.
 */
export function BrandMark({
  variant = "glyph",
  className,
  ...props
}: BrandMarkProps) {
  const isOutline = variant === "outline";
  const isWatermark = variant === "watermark";

  const glyph = (
    // biome-ignore lint/a11y/noSvgWithoutTitle: aria-hidden decorative glyph, never announced
    <svg
      aria-hidden
      className={cn("size-5 shrink-0", isWatermark && "opacity-[0.08]")}
      fill={isOutline ? "none" : "currentColor"}
      height="20"
      stroke={isOutline ? "currentColor" : undefined}
      strokeWidth={isOutline ? 1.5 : undefined}
      viewBox="0 0 20 20"
      width="20"
    >
      <path d="M10 1.5 L18 6.5 V13.5 L10 18.5 L2 13.5 V6.5 Z" />
    </svg>
  );

  if (variant === "glyph+wordmark") {
    return (
      <span
        className={cn(
          "inline-flex items-center gap-2 text-foreground",
          className,
        )}
        {...props}
      >
        {glyph}
        <span className="font-semibold text-ui uppercase tracking-[0.08em]">
          Holocron
        </span>
      </span>
    );
  }

  return (
    <span className={cn("inline-flex text-foreground", className)} {...props}>
      {glyph}
    </span>
  );
}
