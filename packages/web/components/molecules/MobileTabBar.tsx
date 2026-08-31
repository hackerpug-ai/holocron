import { MessageSquareIcon, SearchIcon } from "lucide-react";
import { cn } from "@/lib/utils";

export type MobileTabBarProps = {
  active: "chats" | "library";
  onNavigate: (destination: "chats" | "library") => void;
};

const TABS = [
  { key: "chats", label: "Chats", icon: MessageSquareIcon },
  { key: "library", label: "Library", icon: SearchIcon },
] as const;

/**
 * Mobile navigation at 390px, confirmed by directly rendering the deck: the
 * desktop `NavRail` sidebar is gone entirely, replaced by this bottom pair —
 * "the rail becomes a header, the two destinations become a bottom pair."
 * Not a responsive collapse of `NavRail`; a structurally different pattern
 * with no coverage anywhere before this pass, because the PRD prose never
 * named it and a reuse-table-only read can't see what's only visible in the
 * mobile screens.
 */
export function MobileTabBar({ active, onNavigate }: MobileTabBarProps) {
  return (
    <nav
      aria-label="Primary"
      className="flex border-border border-t bg-card"
      style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
    >
      {TABS.map(({ key, label, icon: Icon }) => {
        const isActive = active === key;
        return (
          <button
            aria-current={isActive ? "page" : undefined}
            className={cn(
              "flex flex-1 flex-col items-center gap-1 py-2 text-ui-sm",
              isActive ? "text-primary" : "text-muted-foreground",
            )}
            key={key}
            onClick={() => onNavigate(key)}
            style={{ minHeight: "var(--tap-min, 44px)" }}
            type="button"
          >
            <Icon className="size-5" />
            {label}
          </button>
        );
      })}
    </nav>
  );
}
