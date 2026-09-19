"use server";

import { revalidatePath } from "next/cache";

/**
 * The asleep banner's Retry for one document (LIB11-003): invalidates exactly
 * this route and nothing else — the re-render re-runs the probe and
 * `documents.byId` server-side, so recovery happens in place (no navigation,
 * no re-auth). The action never opens a device round trip of its own
 * (SHELL08-002): it must never stack a second request on the one that
 * already timed out.
 */
export async function retryDocument(documentId: string) {
  revalidatePath(`/library/${documentId}`);
}
