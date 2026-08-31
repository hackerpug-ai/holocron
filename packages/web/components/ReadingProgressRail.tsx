import { cn } from "@/lib/utils";

export type ReadingProgressRailProps = React.ComponentProps<"div">;

/**
 * The only fixed element on the public reading page — a 3px fill (`--rail-h`)
 * over a 2px `--edge-accent` track, driven by a CSS scroll-driven animation
 * (`animation-timeline: scroll(root block)`, defined in globals.css). No JS
 * scroll listener and no easing — the fill tracks scroll position exactly.
 * Deliberately NOT gated behind `prefers-reduced-motion`: this is a position
 * indicator, not decoration, so reduced motion doesn't hide it.
 */
export function ReadingProgressRail({
  className,
  ...props
}: ReadingProgressRailProps) {
  return (
    <div
      aria-hidden
      className={cn(
        "fixed inset-x-0 top-0 z-50 h-[2px] bg-[var(--edge-accent)]/20",
        className,
      )}
      {...props}
    >
      <div className="reading-progress-rail-fill absolute inset-x-0 top-0 h-[var(--rail-h)] origin-left bg-[var(--edge-accent)]" />
    </div>
  );
}
