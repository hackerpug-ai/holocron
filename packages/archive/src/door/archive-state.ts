import { type DoorRefusal, type DoorToolFailure, refusal, toolFailure } from './errors';
import type { DoorDocumentDatabase } from './tools/documents';

export const ARCHIVE_READ_ONLY = 'ARCHIVE_READ_ONLY';
export type ArchiveState = 'live' | 'paused' | 'unknown';

/** One primary-key lookup per write. Never cache a pause or a resume. */
export async function readArchiveState(db: DoorDocumentDatabase): Promise<ArchiveState> {
  try {
    const row = await db
      .prepare('SELECT paused_at FROM archive_control WHERE id = ?')
      .bind(1)
      .first<{ paused_at: string | null }>();
    return row === null || row.paused_at === null ? 'live' : 'paused';
  } catch {
    // A missing table (migration 0004) also means we cannot establish liveness.
    return 'unknown';
  }
}

/** Keep the wire contract in sync with the platform's archiveRefusal. */
export function archiveRefusal(state: 'paused' | 'unknown'): DoorRefusal {
  return refusal(
    ARCHIVE_READ_ONLY,
    state === 'paused'
      ? 'The archive is moving. Writes are paused and this change was not saved; reading still works. Try again later.'
      : 'The archive could not tell whether writes are paused, so this change was not saved; reading still works. Try again later.',
    'Keep reading as usual, and retry this change later.'
  );
}

/** D1 wraps the journal trigger's abort in a database error, including for batches. */
export function archiveFenceFailure(error: unknown): DoorToolFailure | undefined {
  if (error instanceof Error && /\bARCHIVE_PAUSED\b/.test(error.message)) {
    return toolFailure(archiveRefusal('paused'));
  }
}
