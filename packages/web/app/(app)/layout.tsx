import { Archivo } from "next/font/google";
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
 * Operator shell. Dark-locked by a class, per the PRD: no theme toggle, no
 * next-themes, no localStorage read. The auth boundary is structural — this
 * layout chain is the only one that will perform a session read.
 */
export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <div
      className={`dark min-h-svh bg-background text-foreground ${chrome.className}`}
    >
      <Toaster>{children}</Toaster>
    </div>
  );
}
