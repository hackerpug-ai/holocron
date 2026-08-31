import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "holocron",
  description: "Chat-first web client for the holocron archive.",
};

/**
 * Root layout — deliberately minimal.
 *
 * It loads NO webfont and sets NO theme class. Both are delegated downward:
 *
 *  · The chrome face is loaded in (app) and (auth) only, because the public
 *    reader must issue zero webfont requests — first paint there is text with
 *    no swap and no reflow.
 *  · The `dark` class is set by (app)/layout.tsx only. The public tree follows
 *    prefers-color-scheme in CSS, with no theming JavaScript and no flash.
 */
export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className="bg-background text-foreground antialiased">
        {children}
      </body>
    </html>
  );
}
