"use client";

import { useEffect, useRef, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

export type ShareStatePipProps = {
  shared: boolean;
  /**
   * `badge` — the labelled pip (`ShareControl`'s own surface). `dot` — a
   * colour dot in a fixed-width gutter that states the word `Public` on
   * shared rows only (UC-SHARE-02: the public set is readable by scanning;
   * an unshared row prints no word). Default `badge` so existing call sites
   * are unaffected.
   */
  variant?: "badge" | "dot";
};

const PULSE_MS = 300;

/**
 * The persistent share-state indicator — "share state is scannable, never
 * behind a menu."
 *
 * Per the PRD motion table: a 160ms colour cross-fade plus a single
 * 1.0→1.15→1.0 scale pulse, triggered when the mutation **settles**, not on
 * the optimistic write. This is a licensed, bounded, one-shot animation for
 * this exact surface — unlike the reasoning-trigger timer removed from
 * `ai-elements/reasoning.tsx`, a short `setTimeout` clearing a transient
 * class here is exactly what the PRD's own motion table specifies, not a
 * decorative loop.
 */
export function ShareStatePip({
  shared,
  variant = "badge",
}: ShareStatePipProps) {
  const [pulsing, setPulsing] = useState(false);
  const previous = useRef<boolean | null>(null);

  useEffect(() => {
    if (previous.current === null) {
      previous.current = shared;
      return;
    }
    if (previous.current === shared) return;
    previous.current = shared;

    setPulsing(true);
    const timer = setTimeout(() => setPulsing(false), PULSE_MS);
    return () => clearTimeout(timer);
  }, [shared]);

  if (variant === "dot") {
    return (
      <span
        aria-label={shared ? "Shared" : "Unshared"}
        className="group inline-flex w-16 shrink-0 items-center gap-1.5"
        data-pulsing={pulsing}
        data-share-affordance="pip"
        role="img"
      >
        <span
          className={cn(
            "size-2 shrink-0 rounded-full transition-colors duration-150 motion-safe:group-data-[pulsing=true]:animate-[pip-pulse_300ms_ease-in-out_1]",
            shared
              ? "bg-success"
              : "border border-border-strong bg-transparent",
          )}
        />
        {shared ? (
          <span
            aria-hidden="true"
            className="whitespace-nowrap text-success text-ui-sm transition-opacity duration-150 starting:opacity-0"
          >
            Public
          </span>
        ) : null}
      </span>
    );
  }

  return (
    <Badge
      className={cn(
        "transition-colors duration-150 motion-safe:data-[pulsing=true]:animate-[pip-pulse_300ms_ease-in-out_1]",
        shared
          ? "bg-success/15 text-success"
          : "bg-muted text-muted-foreground",
      )}
      data-pulsing={pulsing}
      data-share-affordance="pip"
      variant="ghost"
    >
      {shared ? "Shared" : "Unshared"}
    </Badge>
  );
}
