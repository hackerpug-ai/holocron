import { Spinner } from "@/components/ui/spinner";

/**
 * Navigation feedback for the chats segment. Chats await a live round trip
 * in the server render; without this file the shell sat frozen on the old
 * view for the whole render, and a failed navigation silently kept it there.
 * Next.js shows this boundary the moment a navigation into chats starts and
 * swaps in the real view when the segment's stream resolves; the rail and
 * header above it stay mounted.
 *
 * This file is not on `(app)`. A loading boundary there also wraps
 * `/library/[documentId]`, and vinext commits that shell at HTTP 200 before
 * the page's `notFound()` can set 404.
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
