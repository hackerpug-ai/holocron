import { cn } from "@/lib/utils";

export type SearchMatchProps = React.ComponentProps<"mark">;

/**
 * The search-snippet match highlight — "the one place a highlight is
 * legitimate inside calm type" (`--paper-mark`). Ink stays `--paper-ink`; the
 * fill against `--paper` is deliberately whisper-quiet, not a loud yellow
 * highlighter. No shadcn/AI-Elements primitive covers this.
 */
export function SearchMatch({ className, ...props }: SearchMatchProps) {
  return (
    <mark
      className={cn("rounded-[1px] bg-paper-mark text-paper-ink", className)}
      {...props}
    />
  );
}
