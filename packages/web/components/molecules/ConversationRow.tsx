import { cn } from "@/lib/utils";

export type ConversationRowProps = {
  title: string;
  /** Pre-formatted per the deck's confirmed formats: "2h ago", "yesterday", a weekday name, or "21 Aug". */
  relativeTime: string;
  active?: boolean;
  onSelect: () => void;
};

/**
 * NavRail's conversation list item — title + relative timestamp, nothing
 * else. `active` renders as a raised fill, not an outline or underline.
 */
export function ConversationRow({
  title,
  relativeTime,
  active = false,
  onSelect,
}: ConversationRowProps) {
  return (
    <button
      aria-current={active ? "true" : undefined}
      className={cn(
        "flex w-full flex-col gap-0.5 rounded-md px-2.5 py-2 text-left transition-colors",
        active
          ? "bg-sidebar-accent text-sidebar-accent-foreground"
          : "text-muted-foreground hover:bg-sidebar-accent/50 hover:text-sidebar-accent-foreground",
      )}
      onClick={onSelect}
      type="button"
    >
      <span className="line-clamp-1 text-ui">{title}</span>
      <span className="text-ui-sm text-muted-foreground">{relativeTime}</span>
    </button>
  );
}
