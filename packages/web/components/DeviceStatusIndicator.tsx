import { cn } from "@/lib/utils";

export type DeviceStatusIndicatorProps = React.ComponentProps<"div"> & {
  status: "online" | "asleep" | "unauthorized";
  /** The device's own name, e.g. "holocron-01". */
  deviceName: string;
  /**
   * Overrides the trailing "· {status}" clause with custom text, e.g.
   * "last seen 4 min ago" — the dot color still derives from `status`.
   * Pass `""` to omit the trailing clause entirely. Lets a longer-copy
   * consumer (`DeviceUnreachableBanner`) compose this atom rather than
   * reimplementing its dot.
   */
  detail?: string;
};

/**
 * The composer-footer status line — appears on every Chats screen. A
 * coloured dot plus a label; no chrome beyond that, no menu, no action.
 * `--success` when online, `--muted-foreground` dot when asleep (asleep is
 * an honest, quiet state, not an alarm — the retry affordance lives on
 * `EmptyState`/`ShareControl`, not here), `--destructive` when the device
 * refused this browser's credentials (the one chromatic signal separating
 * refused-auth from a sleeping device).
 */
export function DeviceStatusIndicator({
  status,
  deviceName,
  detail,
  className,
  ...props
}: DeviceStatusIndicatorProps) {
  return (
    <div
      className={cn(
        "flex items-center gap-1.5 text-muted-foreground text-ui-sm",
        className,
      )}
      {...props}
    >
      <span
        aria-hidden
        className={cn(
          "size-1.5 shrink-0 rounded-full",
          status === "online"
            ? "bg-success"
            : status === "unauthorized"
              ? "bg-destructive"
              : "bg-muted-foreground",
        )}
      />
      <span>
        {deviceName}
        {detail !== "" && <> · {detail ?? status}</>}
      </span>
    </div>
  );
}
