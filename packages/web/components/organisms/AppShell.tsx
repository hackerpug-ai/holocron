"use client";

import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import { CommandPalette } from "@/components/molecules/CommandPalette";
import { MobileTabBar } from "@/components/molecules/MobileTabBar";
import {
  NavRail,
  type NavRailConversation,
} from "@/components/organisms/NavRail";

export type AppShellProps = {
  conversations: NavRailConversation[];
  activeConversationId?: string;
  device: { status: "online" | "asleep"; name: string; detail?: string };
  onNewConversation: () => void;
  /** `command` is the bare name, e.g. "/research"; `argument` is empty for a no-argument command. */
  onRunCommand: (command: string, argument: string) => void;
  /**
   * Fixed chrome rendered ABOVE the scrolling content area (the identity
   * header): it never scrolls away, and pages below size against the
   * remaining viewport exactly — a chat screen's `h-full` composer chain
   * stays pinned to the bottom edge.
   */
  header?: React.ReactNode;
  children: React.ReactNode;
};

/**
 * The operator app shell — `NavRail` on desktop, `MobileTabBar` at 390px
 * (`NavRail`'s own visual replacement, not a responsive collapse of it).
 * Owns local, UI-only state: which destination the URL says is active
 * (derived from the pathname, not fetched), whether the rail is collapsed,
 * and whether the ⌘K palette is open. `conversations`/`device` are network
 * data, supplied by the caller (`(app)/layout.tsx`) as props — this
 * component never fetches.
 */
export function AppShell({
  conversations,
  activeConversationId,
  device,
  onNewConversation,
  onRunCommand,
  header,
  children,
}: AppShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [collapsed, setCollapsed] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);

  const activeDestination = pathname.startsWith("/library")
    ? "library"
    : "chats";

  const navigate = (destination: "chats" | "library") => {
    router.push(destination === "chats" ? "/chats" : "/library");
  };

  return (
    <div className="flex h-svh">
      <div className="hidden md:block">
        <NavRail
          activeConversationId={activeConversationId}
          activeDestination={activeDestination}
          asleep={device.status === "asleep"}
          collapsed={collapsed}
          conversations={conversations}
          deviceName={device.name}
          onNavigate={navigate}
          onNewConversation={onNewConversation}
          onOpenPalette={() => setPaletteOpen(true)}
          onSelectConversation={(id) => router.push(`/chats/${id}`)}
        />
      </div>
      <button
        aria-label={collapsed ? "Expand navigation" : "Collapse navigation"}
        className="hidden text-muted-foreground text-ui-sm md:block"
        onClick={() => setCollapsed((c) => !c)}
        type="button"
      >
        ⟨⟩
      </button>
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        {header}
        <div className="min-h-0 flex-1 overflow-y-auto">{children}</div>
        <div className="md:hidden">
          <MobileTabBar active={activeDestination} onNavigate={navigate} />
        </div>
      </div>
      <CommandPalette
        onOpenChange={setPaletteOpen}
        onRun={onRunCommand}
        open={paletteOpen}
      />
    </div>
  );
}
