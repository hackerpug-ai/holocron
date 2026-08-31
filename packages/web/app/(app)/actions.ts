"use server";

/**
 * TODO(data-wiring): no tRPC router or mutation backend exists anywhere in
 * this repo yet. These are real Server Actions (required — a Server
 * Component cannot pass a plain function to a Client Component), wired to
 * real UI callers now so the boundary is correct; their bodies land once
 * packages/platform has something to call.
 */

export async function createConversation() {
  // Real backend call lands here.
}

export async function runSlashCommand(_command: string, _argument: string) {
  // Real backend call lands here.
}
