/**
 * Pins the local fleet's embedding count as part of the vectors verdict, and the
 * window that count is scoped to.
 *
 * Gate step 19 requires `local-fleet embedding calls: 0` and exit 0. Measured on
 * the live rehearsal, the report printed `local-fleet embedding calls: 321` and
 * still exited 0: the count was printed beside the verdict and never reached it,
 * so exactly the condition the gate forbids passed silently. The verdict is now
 * computed from the three numbers that decide it, and this file pins that a
 * nonzero count makes the report not complete and the exit code non-zero, while
 * zero keeps it complete. The line keeps its `local-fleet embedding calls: `
 * prefix whatever the number, because the gate greps that prefix.
 *
 * The second half pins the window. The platform's `inference_telemetry` holds
 * every `embed` row it has ever written — 321 of them on 2026-11-10, for work that
 * had nothing to do with the rehearsal — so the figure is counted from the instant
 * this archive queued its first embedding job, and it refuses rather than
 * widening: no queued job is no window, a stamp that is not ISO 8601 is not a
 * window either, and a start older than the archive's own oldest content is
 * refused because it could only be a corrupt stamp counting the whole ledger.
 *
 * UNIT_TEST_JUSTIFIED: `vectorVerdict` and `embeddingWindowStart` are pure
 * functions — no I/O, no state. What is NOT pinned here: the scoped SQL, and the
 * wiring that makes the report pass the archive's own window into it. Both are
 * integration facts and both are pinned there —
 * `LOAD-005-LOCAL-FLEET-WINDOW` runs the two-step figure against a real Postgres
 * holding 321 pre-window `embed` rows and then against a window placed before
 * them, and `FLOW-MIGR01-vectors-remote-before-switch` runs the report itself with
 * the same pre-window rows in its telemetry world and requires the figure to be 0.
 */
import { describe, expect, it } from 'vitest';
import { embeddingWindowStart, vectorVerdict } from '../../src/migrate/load/reembed.ts';
import { MIGRATE_EXIT } from '../../src/migrate/source.ts';

/** The instant this check is made: after every stamp in these fixtures. */
const NOW = new Date('2026-11-10T12:00:00.000Z');
/** The archive's own oldest content: a corpus imported months earlier. */
const CONTENT_SINCE = '2026-08-02T00:00:00.000Z';

describe('vectorVerdict — the local fleet count decides the verdict', () => {
  it('is complete and exits 0 when both id lists are empty and no call was made', () => {
    const verdict = vectorVerdict({ missing: 0, extra: 0, localFleetEmbeddingCalls: 0 });

    expect(verdict.complete).toBe(true);
    expect(verdict.exitCode).toBe(MIGRATE_EXIT.ok);
    expect(verdict.exitCode).toBe(0);
    expect(verdict.localFleetLine).toBe('local-fleet embedding calls: 0');
  });

  it('is not complete and exits non-zero when the local fleet made 321 calls', () => {
    const verdict = vectorVerdict({ missing: 0, extra: 0, localFleetEmbeddingCalls: 321 });

    expect(verdict.complete).toBe(false);
    expect(verdict.exitCode).toBe(MIGRATE_EXIT.notDone);
    expect(verdict.exitCode).not.toBe(0);
  });

  it('names the reason on the local-fleet line, keeping the prefix the gate greps', () => {
    const verdict = vectorVerdict({ missing: 0, extra: 0, localFleetEmbeddingCalls: 321 });

    expect(verdict.localFleetLine).toBe(
      'local-fleet embedding calls: 321 — the archive must embed through Workers AI, not the local fleet'
    );
    expect(verdict.localFleetLine.startsWith('local-fleet embedding calls: ')).toBe(true);
  });

  it('is not complete when a passage is missing, whatever the local fleet did', () => {
    const verdict = vectorVerdict({ missing: 1, extra: 0, localFleetEmbeddingCalls: 0 });

    expect(verdict.complete).toBe(false);
    expect(verdict.exitCode).toBe(MIGRATE_EXIT.notDone);
  });

  it('is not complete when the index holds a foreign vector, whatever the local fleet did', () => {
    const verdict = vectorVerdict({ missing: 0, extra: 1, localFleetEmbeddingCalls: 0 });

    expect(verdict.complete).toBe(false);
    expect(verdict.exitCode).toBe(MIGRATE_EXIT.notDone);
  });

  it('is not complete when both a gap and a local-fleet call are present', () => {
    const verdict = vectorVerdict({ missing: 1, extra: 1, localFleetEmbeddingCalls: 1 });

    expect(verdict.complete).toBe(false);
    expect(verdict.exitCode).toBe(MIGRATE_EXIT.notDone);
  });
});

describe('embeddingWindowStart — the window the fleet figure is counted from', () => {
  /** The facts of a normal rehearsal: content imported in August, jobs queued today. */
  function facts(overrides: Partial<Parameters<typeof embeddingWindowStart>[0]> = {}) {
    return {
      jobs: 200,
      firstJobAt: '2026-11-10T10:31:45.123Z',
      contentSince: CONTENT_SINCE,
      now: NOW,
      ...overrides,
    };
  }

  it('is the first job this archive queued, normalized to one UTC instant', () => {
    expect(embeddingWindowStart(facts())).toBe('2026-11-10T10:31:45.123Z');
    expect(embeddingWindowStart(facts({ firstJobAt: '2026-11-10T10:31:45+02:00' }))).toBe(
      '2026-11-10T08:31:45.000Z'
    );
  });

  it('takes a count D1 answered as a string, because D1 answers counts either way', () => {
    expect(embeddingWindowStart(facts({ jobs: '200' }))).toBe('2026-11-10T10:31:45.123Z');
  });

  it('accepts a start at exactly the archive\u2019s oldest content', () => {
    expect(embeddingWindowStart(facts({ firstJobAt: CONTENT_SINCE }))).toBe(CONTENT_SINCE);
  });

  it('refuses an archive that has queued no job — no window is not the figure zero', () => {
    expect(() => embeddingWindowStart(facts({ jobs: 0, firstJobAt: null }))).toThrowError(
      /has queued no embedding job, so there is no window/
    );
    try {
      embeddingWindowStart(facts({ jobs: 0, firstJobAt: null }));
    } catch (error) {
      expect((error as { exitCode?: unknown }).exitCode).toBe(MIGRATE_EXIT.couldNotCheck);
    }
  });

  it('refuses a job count it could not read', () => {
    for (const jobs of [null, undefined, '', 'many', '-1']) {
      expect(() => embeddingWindowStart(facts({ jobs }))).toThrowError(
        /could not say how many embedding jobs/
      );
    }
  });

  it('refuses a queued-at instant it cannot place in time, rather than widening the window', () => {
    for (const firstJobAt of [null, '', '   ', 1699612305123, '2026', 'yesterday']) {
      expect(() => embeddingWindowStart(facts({ firstJobAt }))).toThrowError(
        /carries no usable instant/
      );
    }
  });

  it('refuses a start older than the archive\u2019s own oldest content', () => {
    // 1970 parses as ISO 8601, so it would pass a shape check alone and open the
    // window over the platform's entire ledger — the false failure this commit
    // exists to end, reachable from the record side.
    expect(() =>
      embeddingWindowStart(facts({ firstJobAt: '1970-01-01T00:00:00.000Z' }))
    ).toThrowError(/before its own oldest content \(2026-08-02T00:00:00.000Z\)/);
    try {
      embeddingWindowStart(facts({ firstJobAt: '1970-01-01T00:00:00.000Z' }));
    } catch (error) {
      expect((error as { exitCode?: unknown }).exitCode).toBe(MIGRATE_EXIT.couldNotCheck);
    }
  });

  it('refuses an archive whose oldest content stamp cannot be read', () => {
    for (const contentSince of [null, undefined, '', 'the beginning']) {
      expect(() => embeddingWindowStart(facts({ contentSince }))).toThrowError(
        /oldest content carries no usable instant/
      );
    }
  });

  it('cannot apply the floor when the content clock runs ahead of the check', () => {
    // A synthetic corpus (or a host clock that is ahead) stamps content in the
    // future; that is not evidence about wall time, so the floor stands down and
    // the ISO check is what remains. Stated in the module, pinned here.
    expect(
      embeddingWindowStart(
        facts({ contentSince: '2026-12-01T00:00:00.000Z', firstJobAt: '2026-11-10T10:31:45.000Z' })
      )
    ).toBe('2026-11-10T10:31:45.000Z');
  });

  it('names the unreadable stamp in its refusal, so an operator can see what broke', () => {
    expect(() => embeddingWindowStart(facts({ firstJobAt: '2026-11-10 10:31:45' }))).toThrowError(
      /\(2026-11-10 10:31:45\)/
    );
  });
});
