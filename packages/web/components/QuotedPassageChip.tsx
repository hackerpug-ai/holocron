import { FileTextIcon, XIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export type QuotedPassageChipProps = React.ComponentProps<"div"> & {
  /** The document this passage was quoted from. */
  documentTitle: string;
  /** The quoted text itself, clamped to keep the chip compact. */
  passage: string;
  /**
   * `draft` — sitting above the composer before send; dismissible, clamped to
   * 2 lines. `sent` — persisted in the transcript on the sent message; no
   * dismiss, clamped to 3 lines. See `UC-LIB-04` AC-2 and `COMPONENT-GAPS.md`
   * G2 — this is the surface "Ask about this" lands on.
   */
  variant?: "draft" | "sent";
  /** Only meaningful for `variant="draft"`. */
  onDismiss?: () => void;
};

/**
 * The chip carrying a passage quoted from the Library into Chats.
 *
 * Chrome — this renders in the composer and the transcript, not inside the
 * reading measure, so identity tokens are unrestricted. No shadcn/AI-Elements
 * primitive covers a compound quote-chip; built from `Button` for the dismiss
 * control rather than a bare `<button>`, per the component contract.
 */
export function QuotedPassageChip({
  documentTitle,
  passage,
  variant = "draft",
  onDismiss,
  className,
  ...props
}: QuotedPassageChipProps) {
  return (
    <div
      className={cn(
        "grid grid-cols-[3px_1fr_auto] items-start gap-3 rounded-md",
        variant === "draft" ? "bg-muted px-3 py-2.5" : "pb-2",
        className,
      )}
      {...props}
    >
      <span
        aria-hidden
        className="self-stretch rounded-full bg-border-strong"
      />
      <div className="min-w-0">
        <div className="flex items-center gap-1.5 font-semibold text-foreground text-ui-sm">
          <FileTextIcon className="size-3 shrink-0 text-muted-foreground" />
          <span className="truncate">{documentTitle}</span>
        </div>
        <p
          className={cn(
            "mt-0.5 text-muted-foreground text-ui",
            variant === "draft" ? "line-clamp-2" : "line-clamp-3",
          )}
        >
          {passage}
        </p>
      </div>
      {variant === "draft" && onDismiss && (
        <Button
          aria-label="Remove quoted passage"
          className="-m-2 text-muted-foreground"
          onClick={onDismiss}
          size="icon-xs"
          variant="ghost"
        >
          <XIcon />
        </Button>
      )}
    </div>
  );
}
