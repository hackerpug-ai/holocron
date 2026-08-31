/**
 * Public reader shell.
 *
 * Sets no theme class and loads no font: this tree follows prefers-color-scheme
 * in CSS only, and --font-reading is the system stack. Its layout chain performs
 * no session read, so a route added under (public) cannot accidentally acquire
 * auth. Ships no client JavaScript beyond error.tsx.
 */
export default function PublicLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <div className="min-h-svh bg-paper text-paper-ink">{children}</div>;
}
