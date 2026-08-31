import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export type HelloWorldProps = {
  /** Card title. Chrome — carries identity. */
  title?: string;
  /** Body passage. Calm type — renders inside the measure and may carry no chrome. */
  passage?: string;
  /** Badge label shown beside the title. */
  kind?: string;
  /** `lit` adds the holocron edge glow; `plain` is a resting card. */
  variant?: "lit" | "plain";
  /** Render the calm-type passage inside the chromed frame. */
  showPassage?: boolean;
};

/**
 * Reference component for this package.
 *
 * It exists to make the governing rule visible in code: **identity lives in the
 * chrome, calm lives in the column**. The frame below may glow, carry a facet
 * hairline and cast depth. The passage inside it sits in `.measure`, where the
 * token layer neutralises every identity primitive — so the glow written on the
 * frame cannot leak into the prose even if a later edit tries.
 */
export function HelloWorld({
  title = "Retrieval drift in long-lived embedding stores",
  passage = "Recall at fixed k stayed almost perfectly flat across the nine months, which is the reason nobody noticed. The quantity that actually moved was neighbourhood churn.",
  kind = "research",
  variant = "lit",
  showPassage = true,
}: HelloWorldProps) {
  return (
    <article
      className={cn(
        "relative max-w-xl overflow-hidden rounded-lg border border-border bg-card",
        "before:absolute before:inset-x-0 before:top-0 before:h-px before:content-['']",
      )}
      style={{
        boxShadow:
          variant === "lit"
            ? "var(--glow-edge), var(--depth-2)"
            : "var(--depth-1)",
      }}
    >
      <div
        aria-hidden
        className="absolute inset-x-0 top-0 h-px"
        style={{ background: "var(--facet-line)" }}
      />

      {/* chrome */}
      <header className="flex items-start gap-3 p-4">
        <h3 className="text-ui-lg font-semibold leading-snug text-card-foreground">
          {title}
        </h3>
        <Badge variant="secondary" className="shrink-0">
          {kind}
        </Badge>
      </header>

      {/* calm type — identity primitives do not resolve in here */}
      {showPassage && (
        <div className="measure border-t border-border px-4 py-4">
          <p
            className="text-body text-paper-ink"
            style={{
              fontFamily: "var(--font-reading)",
              maxWidth: "var(--measure)",
            }}
          >
            {passage}
          </p>
        </div>
      )}

      <footer className="flex items-center gap-2 border-t border-border p-4">
        <Button size="sm">Open</Button>
        <Button size="sm" variant="outline">
          Share
        </Button>
      </footer>
    </article>
  );
}
