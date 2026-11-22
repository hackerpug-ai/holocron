/**
 * Pins the identity half of the `search vectors` row on the pure comparison.
 *
 * `same` is `countsEqual && missing.length === 0 && extra.length === 0`
 * (`vectorRow` in `counts.ts`), and `parityReasons` names the identity clause
 * from the same two id lists. A row reduced to `same: countsEqual` would let a
 * rehearsal holding the right NUMBER of vectors for the wrong passages read
 * `move: done` — the failure OBL-MIGR01-6 forbids.
 *
 * The flow lane cannot pin this. A vector put by hand is a forbidden seed under
 * `.spec/e2e-policy/migration-runner-coldboot.json`: a flow may fill the archive
 * only through `holo migrate rehearse`, so a test that upserts one vector to
 * isolate the identity branch is not run from cold-boot state. The comparison is
 * pure, so it is pinned here with synthetic `CountSides`-shaped literals — no
 * index, no D1, no service.
 *
 * UNIT_TEST_JUSTIFIED: `vectorRow`, `parityReasons` and `verdictLine` are pure
 * functions over their arguments, with no I/O and no state. The live end-to-end
 * path is covered by the migrate integration lanes
 * (`tests/integration/migrate/counts.test.ts`).
 */
import { describe, expect, it } from 'vitest';
import {
  type CountRow,
  type CountSides,
  type VectorIdentity,
  vectorRow,
} from '../../src/migrate/counts.ts';
import type { KnownAnswerRun } from '../../src/migrate/known-answers.ts';
import { countTableLines, parityReasons, verdictLine } from '../../src/migrate/parity.ts';

/** A known-answer run that passed, so it contributes no clause of its own. */
const PASSED_SEARCHES: KnownAnswerRun = {
  door: 'https://rehearsal.example/mcp',
  oldSystem: 'postgres://127.0.0.1:5432/holocron_test_migrate_unit',
  searches: [],
  found: 0,
  sameTop: 0,
  distinctQuestions: 0,
  sameTopDistinct: 0,
  sameTopBar: 0,
  meaningAlone: 0,
  passed: true,
  reasons: [],
};

/**
 * A `CountSides` holding one row and the identity behind it, with every other
 * check already agreeing — so the only clause a reason list can carry is the one
 * this row earns.
 */
function sides(row: CountRow, vectors: VectorIdentity): CountSides {
  return {
    rows: [row],
    leftOnOldSystem: [],
    creationWriter: { documents: 200, withWriter: 0 },
    shareLinks: {
      source: 0,
      destination: 0,
      identical: 0,
      live: { source: 0, destination: 0 },
      differences: [],
      matches: true,
    },
    shareTitles: {},
    vectors,
    source: { snapshot: '/tmp/snap', takenAt: '2026-11-05T00:00:00.000Z' },
    destination: {
      env: 'rehearsal',
      d1: 'holocron-archive-rehearsal',
      door: 'https://rehearsal.example/mcp',
      bucket: 'holocron-rehearsal',
      index: 'holocron-rehearsal-vectors',
    },
  };
}

describe('search vectors — equal counts are not the same ids', () => {
  it('a passage with no vector holds the move even when both counts are equal', () => {
    const identity: VectorIdentity = {
      passages: 200,
      vectors: 200,
      missing: ['passage-017'],
      extra: [],
    };
    const row = vectorRow(200, identity);

    expect(row.source).toBe(200);
    expect(row.destination).toBe(200);
    expect(row.same).toBe(false);
    expect(row.detail).toBe('1 passages have no vector, 0 vectors have no passage');
    expect(countTableLines([row]).at(-1)).toContain(
      'differs — 1 passages have no vector, 0 vectors have no passage'
    );

    const reasons = parityReasons(sides(row, identity), PASSED_SEARCHES);
    expect(reasons).toEqual([
      'search vectors differ: 1 passages have no vector, 0 vectors have no passage',
    ]);
    expect(reasons[0]).toContain('1 passages have no vector');
    expect(verdictLine(reasons)).toBe(
      'move: not done — search vectors differ: 1 passages have no vector, 0 vectors have no passage'
    );
  });

  it('a vector no passage claims holds the move even when both counts are equal', () => {
    const identity: VectorIdentity = {
      passages: 200,
      vectors: 200,
      missing: [],
      extra: ['vector-orphan-1'],
    };
    const row = vectorRow(200, identity);

    expect(row.source).toBe(200);
    expect(row.destination).toBe(200);
    expect(row.same).toBe(false);
    expect(row.detail).toBe('0 passages have no vector, 1 vectors have no passage');

    const reasons = parityReasons(sides(row, identity), PASSED_SEARCHES);
    expect(reasons).toEqual([
      'search vectors differ: 0 passages have no vector, 1 vectors have no passage',
    ]);
    expect(reasons[0]).toContain('1 vectors have no passage');
    expect(verdictLine(reasons)).toBe(
      'move: not done — search vectors differ: 0 passages have no vector, 1 vectors have no passage'
    );
  });

  it('the same ids on both sides are the same row', () => {
    const identity: VectorIdentity = { passages: 200, vectors: 200, missing: [], extra: [] };
    const row = vectorRow(200, identity);

    expect(row.source).toBe(200);
    expect(row.destination).toBe(200);
    expect(row.same).toBe(true);
    expect(row.detail).toBe('every id matches a passage');
    expect(countTableLines([row]).at(-1)).toContain('same — every id matches a passage');

    const reasons = parityReasons(sides(row, identity), PASSED_SEARCHES);
    expect(reasons).toEqual([]);
    expect(verdictLine(reasons)).toBe('move: done');
  });

  it('a count that differs is still a difference, named by both numbers', () => {
    const identity: VectorIdentity = { passages: 200, vectors: 199, missing: [], extra: [] };
    const row = vectorRow(200, identity);

    expect(row.source).toBe(200);
    expect(row.destination).toBe(199);
    expect(row.same).toBe(false);
    // The count clause owns the sentence; the identity sentence would be noise.
    expect(row.detail).toBe('');

    const reasons = parityReasons(sides(row, identity), PASSED_SEARCHES);
    expect(reasons).toEqual(['search vectors differ: source 200, destination 199']);
    expect(verdictLine(reasons)).toBe(
      'move: not done — search vectors differ: source 200, destination 199'
    );
  });

  it('a count that differs is named by the count, not by the ids', () => {
    const identity: VectorIdentity = {
      passages: 200,
      vectors: 199,
      missing: ['passage-017'],
      extra: [],
    };
    const row = vectorRow(200, identity);

    expect(row.same).toBe(false);
    expect(row.detail).toBe('');

    const reasons = parityReasons(sides(row, identity), PASSED_SEARCHES);
    expect(reasons).toEqual(['search vectors differ: source 200, destination 199']);
  });
});
