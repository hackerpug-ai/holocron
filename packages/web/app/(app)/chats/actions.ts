"use server";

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

export async function retryDevice() {
  // Real backend call lands here.
}
