import Link from "next/link";
import { DeviceStatusIndicator } from "@/components/DeviceStatusIndicator";
import { Button } from "@/components/ui/button";
import {
  DEVICE_STATE_COPY,
  type DeviceFailureState,
} from "@/lib/device-status-copy";

export type DeviceUnreachableBannerProps = {
  variant: "chats" | "library";
  /** `asleep` — any non-401/403 device problem; `unauthorized` — 401/403 refused. */
  status: DeviceFailureState;
  /** e.g. "4 min ago" — omitted, the copy drops the "last seen" clause entirely. */
  lastSeen?: string;
  /** The asleep state's action; the unauthorized state's action is the /sign-in link. */
  onRetry?: () => void;
};

/**
 * UC-SHELL-02: both destinations name the condition instead of showing an
 * empty list or a generic error. Two-state matrix (asleep / unauthorized),
 * two-tier copy from `lib/device-status-copy.ts`: the state named plainly
 * on top, one muted reassurance tier below, closing "Nothing has been
 * lost." Retry is asleep-only — a browser whose credentials were refused
 * has exactly one action: sign in again.
 */
export function DeviceUnreachableBanner({
  variant,
  status,
  lastSeen,
  onRetry,
}: DeviceUnreachableBannerProps) {
  const copy = DEVICE_STATE_COPY[status];

  return (
    <div
      className="flex items-center justify-between gap-3 border-border border-b bg-muted/50 px-4 py-2.5"
      data-state={status}
      data-testid="device-unreachable-banner"
      data-variant={variant}
    >
      <div className="flex flex-col gap-0.5">
        <DeviceStatusIndicator
          className="text-foreground text-ui"
          deviceName={copy.primary}
          detail={
            variant === "chats" && status === "asleep" && lastSeen
              ? `last seen ${lastSeen}`
              : ""
          }
          status={status}
        />
        <p className="text-muted-foreground text-ui-sm">{copy.muted}</p>
      </div>
      {status === "asleep" ? (
        <Button
          data-testid="device-retry"
          onClick={onRetry}
          size="sm"
          variant="outline"
        >
          {copy.actionLabel}
        </Button>
      ) : (
        <Button
          data-testid="device-sign-in"
          render={<Link href="/sign-in" />}
          size="sm"
          variant="outline"
        >
          {copy.actionLabel}
        </Button>
      )}
    </div>
  );
}
