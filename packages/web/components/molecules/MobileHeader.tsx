import { BrandMark } from "@/components/BrandMark";
import { DeviceStatusIndicator } from "@/components/DeviceStatusIndicator";

export type MobileHeaderProps =
  | {
      variant: "chats";
      conversationTitle: string;
      deviceStatus: "online" | "asleep";
    }
  | {
      variant: "library";
      documentCount: number;
      deviceStatus: "online" | "asleep";
    };

/**
 * The 390px replacement for NavRail's top half — no prose names it, it
 * exists only in the phone frames. `MobileTabBar` is the bottom half; "the
 * rail becomes a header, the two destinations become a bottom pair."
 */
export function MobileHeader(props: MobileHeaderProps) {
  return (
    <header className="flex items-center gap-3 border-border border-b px-4 py-2.5">
      <BrandMark variant="glyph" />
      <span className="flex-1 truncate text-ui font-medium">
        {props.variant === "chats" ? props.conversationTitle : "Library"}
        {props.variant === "library" && (
          <span className="ml-1.5 font-normal text-muted-foreground">
            {props.documentCount} documents
          </span>
        )}
      </span>
      <DeviceStatusIndicator
        deviceName={props.deviceStatus === "online" ? "online" : "asleep"}
        detail=""
        status={props.deviceStatus}
      />
    </header>
  );
}
