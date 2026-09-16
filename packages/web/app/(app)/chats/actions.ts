"use server";

import * as nextCache from "next/cache";

/**
 * TODO(data-wiring): no chat/research backend exists anywhere in this repo
 * yet. Real Server Actions wired to the real UI callers now.
 */

export async function sendMessage(
  _conversationId: string | undefined,
  _text: string,
) {
  // Real backend call lands here.
}

export async function stopStream(_conversationId: string | undefined) {
  // Real backend call lands here.
}

export async function runSlashCommand(_command: string, _argument: string) {
  // Real backend call lands here.
}

export async function cancelResearchRun(_runId: string) {
  // Real backend call lands here.
}

export async function retryResearchRun(_runId: string) {
  // Real backend call lands here.
}

/**
 * The asleep banner's Retry on /chats (SHELL08-002): invalidates the /chats
 * layout subtree and nothing else — the page's re-render re-runs the probe
 * server-side, so recovery happens in place at any conversation depth (no
 * navigation, no re-auth). The action never opens a device round trip of
 * its own; it must never stack a second request on the one that already
 * timed out.
 */
export async function retryDevice() {
  nextCache.revalidatePath("/chats", "layout");
}
