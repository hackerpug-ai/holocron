import { cn } from "@/lib/utils";

export type StreamingCursorProps = React.ComponentProps<"span"> & {
  /**
   * Must be `false` the instant the stream closes, is cancelled, or is
   * interrupted — a blinking cursor on a dead stream is the exact "still
   * animating a dead run" defect the product's motion rules ban. There is no
   * internal fallback: the caller owns the stream-open boolean.
   */
  streaming: boolean;
};

/**
 * The streaming-answer cursor: a 2px block glyph that blinks only while a
 * token stream is genuinely open.
 *
 * Per the PRD motion table: trigger is a genuinely open token stream; it must
 * not render when the stream is closed, cancelled or interrupted (`streaming:
 * false` unmounts it here); reduced motion keeps it visible but static — the
 * `motion-safe:` variant only ever suppresses the blink, never the render.
 */
export function StreamingCursor({
  streaming,
  className,
  ...props
}: StreamingCursorProps) {
  if (!streaming) return null;

  return (
    <span
      aria-hidden
      className={cn(
        "inline-block h-[1em] w-0.5 translate-y-[0.1em] bg-primary align-text-bottom motion-safe:animate-[blink_1.06s_steps(2,start)_infinite]",
        className,
      )}
      {...props}
    />
  );
}
