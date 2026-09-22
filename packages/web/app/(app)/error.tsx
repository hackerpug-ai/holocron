"use client";

import { useEffect } from "react";
import { Button } from "@/components/ui/button";

/**
 * Client error boundary for the authenticated views. Loading boundaries live
 * on the chats segment and the library list segment, not in this directory:
 * a `loading.tsx` here also wraps `/library/[documentId]`, and vinext commits
 * that shell at HTTP 200 before the page's `notFound()` can set 404. A
 * server-render failure during a navigation (device probe budget overrun,
 * BFF procedure rejection outside the in-band asleep/unauthorized
 * classifications) previously left the old view stuck with no signal; this
 * boundary names the failure and offers the reset. Client component because
 * Next.js requires error boundaries to be — the public reader carries the
 * same pattern in `app/(public)`.
 */
export default function AppViewError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <div className="grid h-full place-items-center px-6">
      <div className="flex flex-col items-center gap-3 text-center">
        <p className="text-muted-foreground text-ui-sm">
          This view failed to load.
        </p>
        <Button
          data-testid="app-view-retry"
          onClick={reset}
          size="sm"
          variant="outline"
        >
          Try again
        </Button>
      </div>
    </div>
  );
}
