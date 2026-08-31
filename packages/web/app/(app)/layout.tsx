import { Archivo } from "next/font/google";
import { createConversation, runSlashCommand } from "@/app/(app)/actions";
import { AppShell } from "@/components/organisms/AppShell";
import { Toaster } from "@/components/ui/toast";

// The chrome face loads HERE, not in the root layout — the public reader must
// issue zero webfont requests.
const chrome = Archivo({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  display: "block",
  variable: "--font-chrome-loaded",
});

/**
 * TODO(data-wiring): no tRPC router exists anywhere in this repo yet
 * (packages/platform has no router/procedure files). This placeholder shape
 * is what `AppShell` actually needs — real data replaces this call, the
 * component boundary does not change.
 */
async function getShellData() {
  return {
    conversations: [] as { id: string; title: string; relativeTime: string }[],
    device: { status: "online" as const, name: "holocron-01" },
  };
}

/**
 * Operator shell. Dark-locked by a class, per the PRD: no theme toggle, no
 * next-themes, no localStorage read. The auth boundary is structural — this
 * layout chain is the only one that will perform a session read.
 *
 * Server Component: fetches the shell's own network data (conversation list,
 * device status) and hands it to `AppShell` as props. `AppShell` owns only
 * local UI state (collapsed, palette open, active destination from the URL).
 */
export default async function AppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { conversations, device } = await getShellData();

  return (
    <div
      className={`dark min-h-svh bg-background text-foreground ${chrome.className}`}
    >
      <Toaster>
        <AppShell
          conversations={conversations}
          device={device}
          onNewConversation={createConversation}
          onRunCommand={runSlashCommand}
        >
          {children}
        </AppShell>
      </Toaster>
    </div>
  );
}
