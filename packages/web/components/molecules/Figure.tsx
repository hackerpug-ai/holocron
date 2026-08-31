"use client";

import { useId, useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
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
   * `public` — a plain `<button popovertarget>` over a native `popover="auto"`
   * element. Zero client JavaScript, light-dismiss/Esc/backdrop-click come
   * free from the platform. `authed` — the shadcn `Dialog`. Same visual
   * contract, different enlarge mechanism; this is the one place the two
   * readers legitimately differ.
   */
  mode: "public" | "authed";
};

/**
 * A figure inside the reading measure. The frame is a content boundary, not
 * identity: 1px `--paper-rule` is the one border licensed inside `.measure`.
 * No box-shadow, no animation, no identity token — none would resolve here
 * even if written, per the neutraliser in `styles/tokens.css`.
 */
export function Figure({
  src,
  alt,
  caption,
  fullBleed = false,
  first = false,
  figureRatio,
  mode,
}: FigureProps) {
  const [broken, setBroken] = useState(false);
  const popoverId = useId();

  const image = broken ? (
    <div
      className="flex aspect-video items-center justify-center border border-paper-rule text-caption text-paper-ink-muted"
      style={{ borderRadius: "var(--radius-md)" }}
    >
      (image unavailable)
    </div>
  ) : (
    <img
      alt={alt}
      className="w-full border border-paper-rule object-cover"
      decoding={first ? "sync" : "async"}
      fetchPriority={first ? "high" : undefined}
      loading={first ? "eager" : "lazy"}
      onError={() => setBroken(true)}
      src={src}
      style={{
        borderRadius: fullBleed
          ? "var(--radius-bleed-phone)"
          : "var(--radius-md)",
        aspectRatio: figureRatio,
        height: "auto",
      }}
    />
  );

  return (
    <figure
      className="my-[var(--flow-figure)]"
      style={{ gridColumn: fullBleed ? "full" : "measure" }}
    >
      {mode === "public" ? (
        <>
          <button
            className="block w-full cursor-zoom-in border-0 bg-transparent p-0 text-left"
            disabled={broken}
            popoverTarget={popoverId}
            type="button"
          >
            {image}
          </button>
          {!broken && (
            <div
              className="m-auto max-w-[90vw] cursor-zoom-out bg-transparent p-0"
              id={popoverId}
              popover="auto"
            >
              <img alt={alt} className="max-h-[90vh] max-w-full" src={src} />
            </div>
          )}
        </>
      ) : (
        <Dialog>
          <DialogTrigger
            className="block w-full cursor-zoom-in border-0 bg-transparent p-0 text-left disabled:cursor-default"
            disabled={broken}
          >
            {image}
          </DialogTrigger>
          {!broken && (
            <DialogContent className="max-w-[90vw] sm:max-w-[90vw]">
              <DialogTitle className="sr-only">
                {alt || "Enlarged figure"}
              </DialogTitle>
              <img
                alt={alt}
                className="max-h-[85vh] w-full object-contain"
                src={src}
              />
            </DialogContent>
          )}
        </Dialog>
      )}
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
