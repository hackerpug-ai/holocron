import { getSessionCookie } from "better-auth/cookies";
import { Archivo } from "next/font/google";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { createConversation, runSlashCommand } from "@/app/(app)/actions";
import { Providers } from "@/app/(app)/providers";
import { AppShell } from "@/components/organisms/AppShell";
import { Toaster } from "@/components/ui/toast";
import { getAuth } from "@/lib/auth";
import { OperatorSurface } from "@/lib/auth-client";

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
 *
 * The session belt (SHELL07-007, CAP-AUTH-03 behind the proxy gate):
 *
 *   - `headers()` is awaited OUTSIDE any try — it is this render's dynamic
 *     opt-in, and swallowing its error would let the build bake the whole
 *     (app) subtree as output (observed live: a 307 to /sign-in answered
 *     every path resolving through this layout, missing static assets
 *     included).
 *   - A PRESENTED-but-invalid session cookie (the gate is presence-only, so
 *     a stale or tampered token still reaches this render) resolves no
 *     operator identity and the belt redirects to /sign-in — never a
 *     truthy swallowed-error session, never operator data without a real
 *     D1 session row.
 *   - A request carrying NO session cookie never gets here on an operator
 *     route (the proxy gate 302s it first); what does arrive cookie-less is
 *     the unmatched-path fallthrough, which must keep answering its own 404
 *     (the worker-runtime contract probes exactly that). It renders with
 *     zero operator chrome and no session read at all.
 */
export default async function AppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const requestHeaders = await headers();
  const sessionCookiePresent = getSessionCookie(requestHeaders) !== null;

  let operatorEmail: string | null = null;
  if (sessionCookiePresent) {
    try {
      const session = await getAuth().api.getSession({
        headers: requestHeaders,
      });
      operatorEmail = session?.user.email ?? null;
    } catch {
      operatorEmail = null;
    }
  }
  if (sessionCookiePresent && !operatorEmail) redirect("/sign-in");

  // No session cookie at all: no operator chrome, no session read — the
  // fallthrough render (an unmatched path's own 404) answers as itself.
  if (!operatorEmail) {
    return <div className="dark min-h-svh bg-background">{children}</div>;
  }

  const { conversations, device } = await getShellData();

  return (
    // The authenticated shell is a fixed-viewport app frame: h-svh +
    // overflow-hidden so the DOCUMENT never scrolls — the identity header is
    // fixed chrome, each page owns its internal scroll (chat transcript,
    // library document), and a chat screen's composer stays pinned to the
    // bottom edge instead of sinking below the fold.
    <div
      className={`dark h-svh overflow-hidden bg-background text-foreground ${chrome.className}`}
    >
      {/* SHELL07-010: the client cache island mounts ONLY here — the
          authenticated (app) branch. The (public) reader group and the
          signed-out fallthrough never mount it. */}
      <Providers>
        <Toaster>
          <AppShell
            conversations={conversations}
            device={device}
            header={<OperatorSurface email={operatorEmail} />}
            onNewConversation={createConversation}
            onRunCommand={runSlashCommand}
          >
            {children}
          </AppShell>
        </Toaster>
      </Providers>
    </div>
  );
}
