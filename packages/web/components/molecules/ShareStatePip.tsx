"use client";

import { useEffect, useRef, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

export type ShareStatePipProps = {
  shared: boolean;
  /**
   * `badge` — the labelled pip (`ShareControl`'s own surface). `dot` — a bare
   * colour dot with no text, for Library row density: the deck's actual rows
   * show a dot, not a badge. Default `badge` so existing call sites are
   * unaffected.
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
        className={cn(
          "inline-block size-2 shrink-0 rounded-full transition-colors duration-150 motion-safe:data-[pulsing=true]:animate-[pip-pulse_300ms_ease-in-out_1]",
          shared ? "bg-success" : "border border-border-strong bg-transparent",
        )}
        data-pulsing={pulsing}
        data-share-affordance="pip"
        role="img"
      />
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
