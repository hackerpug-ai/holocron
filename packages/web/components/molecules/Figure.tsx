import { cn } from "@/lib/utils";

export type FigureProps = {
  src: string;
  alt: string;
  caption?: string;
  /** The one licensed break of the column — authored via a `#wide` marker
   * upstream, never inferred from image dimensions. Collapses to true
   * edge-to-edge below 640px regardless. */
  fullBleed?: boolean;
  /** The document's first figure is also the OG hero: eager + high priority. */
  first?: boolean;
  figureRatio?: string;
  /**
   * Stable, document-unique id for the enlarge popover, e.g. `fig-3`.
   * Required rather than derived: a server component has no `useId`, and
   * this one must not become a client component (see below).
   */
  id: string;
};

/**
 * A figure inside the reading measure. The frame is a content boundary, not
 * identity: 1px `--paper-rule` is the one border licensed inside `.measure`.
 * No box-shadow, no animation, no identity token — none would resolve here
 * even if written, per the neutraliser in `styles/tokens.css`.
 *
 * ZERO CLIENT JAVASCRIPT, and that is the whole design of this file. It
 * mounts inside `DocumentBody`, which renders on `app/(public)/d/[token]`,
 * where `"use client"` is permitted in exactly one path (`error.tsx`) and a
 * Playwright check asserts no JS chunks beyond the framework baseline
 * (`07-ui-infrastructure.md:202`, `:434`). Three consequences:
 *
 *   1. **Enlarge is the platform's.** A plain `<button popovertarget>` over a
 *      `popover="auto"` element. Light-dismiss, Esc and backdrop click all
 *      come free — this is what `:140` specifies. The trigger is NOT
 *      `@/components/ui/button`: that wraps `@base-ui/react/button`, whose
 *      dist carries `'use client'`, so composing it would ship a runtime to
 *      the highest-traffic surface in the product. Recorded as a component-
 *      contract override in the manifest, not taken silently.
 *   2. **No `mode` prop.** An earlier revision branched `public` (popover) vs
 *      `authed` (shadcn Dialog). `DocumentBody`'s props are exactly
 *      `{ markdown, assetBase }` with no variant to thread, and the popover
 *      treatment is not a degradation — it is better on both mounts. One
 *      implementation, both readers.
 *   3. **Broken figures are CSS, not state.** An error handler needs a client
 *      component, so the fallback lives in `globals.css`: a broken `<img>`
 *      stops being replaced content and its `::after` renders, painting the
 *      `--paper-rule` box with "(image unavailable)". The caption is retained
 *      either way — never a silent absence.
 *      Ceiling: this is browser-dependent (Chrome/Firefox/Safari 16+ render
 *      pseudo-elements on failed images; older Safari does not). The failure
 *      mode is a bare alt-text line rather than the designed box, which is
 *      still not a dead `!` character.
 *
 * Containment is computed `object-contain`, never crop-to-fill: a figure
 * frame is a window onto the whole image, and a silently sliced axis or
 * truncated data series is the exact defect this sprint exists to close.
 * The authored wide figure is exposed as `data-full-bleed="true"` so tests
 * and the reading grid get a stable production selector over the existing
 * `fullBleed` state — the marker adds no second state of its own.
 */
export function Figure({
  src,
  alt,
  caption,
  fullBleed = false,
  first = false,
  figureRatio,
  id,
}: FigureProps) {
  return (
    <figure
      className={cn(
        "my-[var(--flow-figure)]",
        fullBleed ? "[grid-column:full]" : "[grid-column:measure]",
      )}
      data-full-bleed={fullBleed ? "true" : undefined}
    >
      <button
        className="block w-full cursor-zoom-in border-0 bg-transparent p-0 text-left"
        popoverTarget={id}
        type="button"
      >
        {/** biome-ignore lint/performance/noImgElement: the public tree ships no client JS; next/image is a client component */}
        <img
          alt={alt}
          className={cn(
            "doc-figure-img w-full border border-paper-rule object-contain",
            fullBleed ? "rounded-[var(--radius-bleed-phone)]" : "rounded-md",
          )}
          decoding={first ? "sync" : "async"}
          fetchPriority={first ? "high" : undefined}
          loading={first ? "eager" : "lazy"}
          src={src}
          style={figureRatio ? { aspectRatio: figureRatio } : undefined}
        />
      </button>
      <div
        className="m-auto max-w-[90vw] cursor-zoom-out bg-transparent p-0"
        id={id}
        popover="auto"
      >
        {/** biome-ignore lint/performance/noImgElement: as above */}
        <img alt={alt} className="max-h-[90vh] max-w-full" src={src} />
      </div>
      {caption && (
        <figcaption
          className={cn(
            "mt-2 text-caption text-paper-ink-muted",
            fullBleed && "px-[var(--gutter)]",
          )}
        >
          {caption}
        </figcaption>
      )}
    </figure>
  );
}
