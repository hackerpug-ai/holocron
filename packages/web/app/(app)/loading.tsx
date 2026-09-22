import { Spinner } from "@/components/ui/spinner";

/**
 * Navigation feedback boundary for every authenticated view. The chats and
 * library pages await live round trips in their server renders (the device
 * status probe under its own 3s budget, then the documents prefetch) —
 * without this file the shell sat frozen on the old view for the whole
 * render, and a failed navigation silently kept it there. Next.js shows this
 * boundary the moment a navigation starts and swaps in the real view when
 * the segment's stream resolves; the rail and header above it stay mounted
 * (layouts are preserved across soft navigations).
 */
export default function Loading() {
  return (
    <div
      className="grid h-full place-items-center"
      data-testid="app-view-loading"
    >
      <Spinner className="size-6 text-muted-foreground" />
    </div>
  );
}
