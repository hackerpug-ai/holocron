/**
 * Pins the local fleet's embedding count as part of the vectors verdict.
 *
 * Gate step 19 requires `local-fleet embedding calls: 0` and exit 0. Measured on
 * the live rehearsal, the report printed `local-fleet embedding calls: 321` and
 * still exited 0: the count was printed beside the verdict and never reached it,
 * so exactly the condition the gate forbids passed silently.
 *
 * The verdict is now computed from the three numbers that decide it, and this
 * file pins that a nonzero count makes the report not complete and the exit code
 * non-zero, while zero keeps it complete. The line keeps its
 * `local-fleet embedding calls: ` prefix whatever the number, because the gate
 * greps that prefix.
 *
 * UNIT_TEST_JUSTIFIED: `vectorVerdict` is a pure function of three numbers — no
 * I/O, no state. The live telemetry read and the printed report are covered by
 * the migrate integration lanes.
 */
import { describe, expect, it } from 'vitest';
import { vectorVerdict } from '../../src/migrate/load/reembed.ts';
import { MIGRATE_EXIT } from '../../src/migrate/source.ts';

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
