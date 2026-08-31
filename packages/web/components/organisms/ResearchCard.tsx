import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { cn } from "@/lib/utils";

export type ResearchCardStatus =
  | "dispatched"
  | "stalled"
  | "cancelled"
  | "finished";

export type ResearchCardProps = {
  title: string;
  status: ResearchCardStatus;
  /** 0-100. Frozen at whatever value it held when stalled/cancelled. */
  progress: number;
  findingsCount: number;
  elapsedLabel: string;
  /** No sweep/arc — colour and step count carry the state instead. */
  reducedMotion?: boolean;
  /** Kills the device job. Never shares a label with the composer's Stop. */
  onCancel: () => void;
  onRetry?: () => void;
};

const RIM_BY_STATUS: Record<ResearchCardStatus, string> = {
  dispatched: "border-accent",
  stalled: "border-border opacity-70",
  cancelled: "border-border opacity-70",
  finished: "border-success",
};

const BADGE_LABEL: Record<ResearchCardStatus, string> = {
  dispatched: "Deep research · running",
  stalled: "Deep research · stalled",
  cancelled: "Deep research · cancelled",
  finished: "Deep research · complete",
};

/**
 * The device-job run card. On finish, the record's rendered component swaps
 * to `LibraryRow` at the same list position (a screen-level swap, never
 * organism nesting) — this component never renders LibraryRow's shape
 * itself. `cancelled` has no drawn frame (UC-CHAT-04 AC-4 requires it; no
 * deck draws it) — built here matching Message's grey "stopped" language for
 * visual consistency with the rest of the turn-outcome vocabulary.
 */
export function ResearchCard({
  title,
  status,
  progress,
  findingsCount,
  elapsedLabel,
  reducedMotion = false,
  onCancel,
  onRetry,
}: ResearchCardProps) {
  const isActive = status === "dispatched" || status === "stalled";

  return (
    <div
      className={cn(
        "flex flex-col gap-3 rounded-lg border bg-card p-4",
        RIM_BY_STATUS[status],
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <Badge variant={status === "cancelled" ? "outline" : "default"}>
          {BADGE_LABEL[status]}
        </Badge>
        <span className="text-muted-foreground text-ui-sm tabular-nums">
          {elapsedLabel}
        </span>
      </div>

      <span className="line-clamp-1 text-ui">{title}</span>

      <Progress
        className={cn(
          !reducedMotion && "[&_[data-slot=progress-indicator]]:transition-all",
        )}
        value={progress}
      />

      <div className="flex items-center justify-between gap-2">
        <span className="text-muted-foreground text-ui-sm">
          {findingsCount} finding{findingsCount === 1 ? "" : "s"}
        </span>
        <div className="flex gap-2">
          {isActive && (
            <Button onClick={onCancel} size="sm" variant="destructive">
              Cancel
            </Button>
          )}
          {(status === "stalled" || status === "cancelled") && onRetry && (
            <Button onClick={onRetry} size="sm" variant="outline">
              Retry
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
