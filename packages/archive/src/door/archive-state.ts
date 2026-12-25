/**
 * AWJ-002 — whether the archive is paused, and what a stopped write is told.
 *
 * The pause is the `archive_control` row of migration 0004, set and cleared by
 * `holo archive pause` and `resume`. The code and sentences repeat
 * `archiveRefusal` in `packages/platform/src/way-back/old-system-pause.ts` word
 * for word, because this package may not import another one.
 */
import { type DoorToolFailure, refusal, toolFailure } from './errors';
import type { DoorDocumentDatabase } from './tools/documents';

/**
 * CFW-007 — the refusal code the production write pause answers with. CAP-CUT-01
 * reuses the same code for its write-block and its rollback pause, so one name
 * covers "the archive is not taking writes right now" wherever it is asked.
 */
export const ARCHIVE_READ_ONLY = 'ARCHIVE_READ_ONLY';

export type ArchiveState = 'live' | 'paused' | 'unknown';

const ACTION = 'Keep reading as usual, and retry this change later.';

/** What a write is told in each state that is not live. */
export const STATE_REFUSALS = {
  paused: refusal(
    ARCHIVE_READ_ONLY,
    'The archive is moving. Writes are paused and this change was not saved; reading still works. Try again later.',
    ACTION
  ),
  unknown: refusal(
    ARCHIVE_READ_ONLY,
    'The archive could not tell whether writes are paused, so this change was not saved; reading still works. Try again later.',
    ACTION
  ),
};

/** No row and a null `paused_at` are live. A read that fails is unknown, never live. */
export async function readArchiveState(db: DoorDocumentDatabase): Promise<ArchiveState> {
  try {
    const row = await db
      .prepare('SELECT paused_at FROM archive_control WHERE id = 1')
      .first<{ paused_at: unknown }>();
    return (row?.paused_at ?? null) === null ? 'live' : 'paused';
  } catch {
    return 'unknown';
  }
}

/**
 * The moving refusal when `error` is migration 0004's fence stopping a write
 * that was admitted before the pause, or null for any other failure. D1 wraps
 * the trigger's text in its own message.
 */
export function fencedFailure(error: unknown): DoorToolFailure | null {
  return String(error).includes('ARCHIVE_PAUSED') ? toolFailure(STATE_REFUSALS.paused) : null;
}
