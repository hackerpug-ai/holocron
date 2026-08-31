"use client";

import { MessageSquareIcon, PlusIcon, SearchIcon } from "lucide-react";
import { BrandMark } from "@/components/BrandMark";
import { DeviceStatusIndicator } from "@/components/DeviceStatusIndicator";
import { ConversationRow } from "@/components/molecules/ConversationRow";
import { Kbd } from "@/components/ui/kbd";
import { cn } from "@/lib/utils";

export type NavRailConversation = {
  id: string;
  title: string;
  relativeTime: string;
};

export type NavRailProps = {
  activeDestination: "chats" | "library";
  /**
   * Icon-only rail — a prop on this component (confirmed 2026-08-30), not a
   * separate (app)-shell layout swap, even though the deck itself draws it
   * as separate sibling markup (`id="rail-collapsed"`).
   */
  collapsed?: boolean;
  asleep?: boolean;
  deviceName?: string;
  conversations: NavRailConversation[];
  activeConversationId?: string;
  onNavigate: (destination: "chats" | "library") => void;
  onSelectConversation: (id: string) => void;
  onNewConversation: () => void;
  onOpenPalette?: () => void;
};

const DESTINATIONS = [
  { key: "chats", label: "Chats", shortcut: "C", icon: MessageSquareIcon },
  { key: "library", label: "Library", shortcut: "L", icon: SearchIcon },
] as const;

/**
 * The desktop shell's left rail — confirmed by direct render across
 * `navrail-dc/01` (expanded), `cockpit-dc/06` (icon-collapsed, amber left
 * edge accent retained), `cockpit-dc/08`/`library-dc/01` (active
 * destinations), and the device-asleep frames. At 390px this is replaced
 * entirely by `MobileHeader` + `MobileTabBar`, not collapsed further.
 */
export function NavRail({
  activeDestination,
  collapsed = false,
  asleep = false,
  deviceName = "holocron-01",
  conversations,
  activeConversationId,
  onNavigate,
  onSelectConversation,
  onNewConversation,
  onOpenPalette,
}: NavRailProps) {
  return (
    <nav
      aria-label="Primary"
      className={cn(
        "flex h-full flex-col gap-4 border-border border-r bg-sidebar py-4",
        collapsed ? "w-[52px] items-center px-2" : "w-64 px-3",
      )}
      data-collapsed={collapsed}
    >
      <div
        className={cn(
          "flex items-center",
          collapsed ? "justify-center" : "justify-between px-1",
        )}
      >
        <BrandMark variant={collapsed ? "glyph" : "glyph+wordmark"} />
        {!collapsed && onOpenPalette && (
          <button
            aria-label="Open command palette"
            onClick={onOpenPalette}
            type="button"
          >
            <Kbd>⌘K</Kbd>
          </button>
        )}
      </div>

      <div className="flex flex-col gap-0.5">
        {DESTINATIONS.map(({ key, label, shortcut, icon: Icon }) => {
          const isActive = activeDestination === key;
          return (
            <button
              aria-current={isActive ? "page" : undefined}
              className={cn(
                "flex items-center gap-2.5 rounded-md px-2.5 py-2 text-ui transition-colors",
                collapsed && "justify-center px-0",
                isActive
                  ? "bg-sidebar-accent text-sidebar-accent-foreground"
                  : "text-sidebar-foreground/80 hover:bg-sidebar-accent/50 hover:text-sidebar-accent-foreground",
              )}
              key={key}
              onClick={() => onNavigate(key)}
              type="button"
            >
              <Icon className="size-4 shrink-0" />
              {!collapsed && (
                <>
                  <span className="flex-1 text-left">{label}</span>
                  <Kbd>{shortcut}</Kbd>
                </>
              )}
            </button>
          );
        })}
      </div>

      {!collapsed && activeDestination === "chats" && (
        <div className="flex min-h-0 flex-1 flex-col gap-1">
          <div className="flex items-center justify-between px-1">
            <span className="font-medium text-muted-foreground text-ui-sm uppercase tracking-wide">
              Conversations
            </span>
            <button
              aria-label="New conversation"
              onClick={onNewConversation}
              type="button"
            >
              <PlusIcon className="size-4 text-muted-foreground" />
            </button>
          </div>
          <div className="flex-1 overflow-y-auto">
            {conversations.map((conversation) => (
              <ConversationRow
                active={conversation.id === activeConversationId}
                key={conversation.id}
                onSelect={() => onSelectConversation(conversation.id)}
                relativeTime={conversation.relativeTime}
                title={conversation.title}
              />
            ))}
          </div>
        </div>
      )}

      {collapsed ? (
        <div
          aria-hidden
          className={cn(
            "mt-auto size-1.5 rounded-full",
            asleep ? "bg-muted-foreground" : "bg-success",
          )}
        />
      ) : (
        <DeviceStatusIndicator
          className="mt-auto px-1"
          deviceName={deviceName}
          status={asleep ? "asleep" : "online"}
        />
      )}
    </nav>
  );
}
