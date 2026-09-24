"use server";

import * as nextCache from "next/cache";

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
