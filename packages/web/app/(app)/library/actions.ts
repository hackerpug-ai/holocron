"use server";

import * as nextCache from "next/cache";

/**
 * TODO(data-wiring): no library/share backend exists anywhere in this repo
 * yet. Real Server Actions (required — a Server Component cannot pass a
 * plain function to a Client Component) wired to the real UI callers now.
 */

export async function toggleShare(_documentId: string) {
  // Real backend call lands here.
}

/**
 * The asleep banner's Retry (SHELL08-002): invalidates the route and
 * nothing else — the page's re-render re-runs the probe server-side, so
 * recovery happens in place (no navigation, no re-auth). The action never
 * opens a device round trip of its own; it must never stack a second
 * request on the one that already timed out.
 */
export async function retryLibrary() {
  nextCache.revalidatePath("/library");
}
