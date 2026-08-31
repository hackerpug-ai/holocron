import { DeviceStatusIndicator } from "@/components/DeviceStatusIndicator";
import { Button } from "@/components/ui/button";

export type DeviceUnreachableBannerProps = {
  variant: "chats" | "library";
  /** e.g. "4 min ago" — omitted, the copy drops the "last seen" clause entirely. */
  lastSeen?: string;
  onRetry: () => void;
};

/**
 * UC-SHELL-02: both destinations name the condition instead of showing an
 * empty list or a generic error, and offer retry without navigating away.
 */
export function DeviceUnreachableBanner({
  variant,
  lastSeen,
  onRetry,
}: DeviceUnreachableBannerProps) {
  return (
    <div className="flex items-center justify-between gap-3 border-border border-b bg-muted/50 px-4 py-2.5">
      <DeviceStatusIndicator
        deviceName="your holocron is asleep"
        detail={variant === "chats" && lastSeen ? `last seen ${lastSeen}` : ""}
        status="asleep"
      />
      <Button onClick={onRetry} size="sm" variant="outline">
        Retry
      </Button>
    </div>
  );
}
