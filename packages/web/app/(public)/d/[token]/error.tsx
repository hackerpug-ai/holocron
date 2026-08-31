"use client";

import { EmptyState } from "@/components/molecules/EmptyState";

/**
 * The unreachable state — origin fetch threw or returned 5xx. The ONE
 * "use client" file permitted anywhere under `app/(public)/**` (`10-routing.md`,
 * `07-ui-infrastructure.md:202`) — Next.js requires error boundaries to be
 * client components regardless.
 */
export default function PublicReaderError({ reset }: { reset: () => void }) {
  return (
    <div className="grid min-h-svh place-items-center bg-paper px-6">
      <EmptyState onAction={reset} variant="device-asleep" />
    </div>
  );
}
