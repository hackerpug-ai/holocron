/**
 * Public reader shell.
 *
 * Sets no theme class and loads no font: this tree follows prefers-color-scheme
 * in CSS only, and --font-reading is the system stack. Its layout chain performs
 * no session read, so a route added under (public) cannot accidentally acquire
 * auth. Ships no client JavaScript beyond error.tsx.
 *
 * The wrapper below carries `data-public-surface` and is the colour oracle for
 * the entire public tree: it is the single ancestor common to the document,
 * withdrawn and error states, and it is the element that paints.
 */
import type { Viewport } from "next";

export const viewport: Viewport = { colorScheme: "light dark" };

export default function PublicLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div data-public-surface className="min-h-svh bg-paper text-paper-ink">
      {children}
    </div>
  );
}
