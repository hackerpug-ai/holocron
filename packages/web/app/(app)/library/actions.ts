"use server";

/**
 * TODO(data-wiring): no library/share backend exists anywhere in this repo
 * yet. Real Server Actions (required — a Server Component cannot pass a
 * plain function to a Client Component) wired to the real UI callers now.
 */

export async function toggleShare(_documentId: string) {
  // Real backend call lands here.
}

export async function retryLibrary() {
  // Real backend call lands here.
}
