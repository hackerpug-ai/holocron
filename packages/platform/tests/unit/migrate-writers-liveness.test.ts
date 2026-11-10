/**
 * Pins the two tables `holo migrate writers` must never count, and that nothing
 * else is excluded.
 *
 * Gate step 5 stops the scheduler and requires `no one is writing the old
 * system's database (watched 30 seconds)` with exit 0. Measured on the live
 * platform, the serving container kept writing two of its own bookkeeping tables
 * — `version` and `queue_backend_meta` — so the check reported
 * `2 rows changed in 2 tables` and exited 3 forever, and no snapshot could be
 * taken while the platform served. Neither table is content the snapshot copies,
 * so neither can make a snapshot inconsistent.
 *
 * The exclusion is by name and it is exactly those two. Everything else still
 * counts, `job_runs` and the queue tables included, because gate step 3 depends
 * on a running scheduler still being detected and named.
 *
 * UNIT_TEST_JUSTIFIED: `PLATFORM_LIVENESS_TABLES` is a constant and
 * `changedSince` is a pure function over two maps — no I/O, no state. The live
 * `pg_stat_user_tables` read is covered by the migrate integration lanes.
 */
import { describe, expect, it } from 'vitest';
import { changedSince, PLATFORM_LIVENESS_TABLES } from '../../src/migrate/writers.ts';

/** One read of `pg_stat_user_tables`, as the module builds it. */
function counters(rows: Readonly<Record<string, number>>): Map<string, number> {
  return new Map(Object.entries(rows));
}

describe('PLATFORM_LIVENESS_TABLES — the only tables the writer check ignores', () => {
  it('names exactly version and queue_backend_meta', () => {
    expect([...PLATFORM_LIVENESS_TABLES]).toEqual(['version', 'queue_backend_meta']);
  });

  it('names no other table', () => {
    expect(PLATFORM_LIVENESS_TABLES).toHaveLength(2);
  });
});

describe('changedSince — a liveness table never counts, every other table does', () => {
  it('reports nothing when only the two liveness tables moved', () => {
    const before = counters({ version: 10, queue_backend_meta: 4, documents: 900 });
    const after = counters({ version: 11, queue_backend_meta: 5, documents: 900 });

    expect(changedSince(before, after)).toEqual({ tables: [], total: 0 });
  });

  it('still counts a change to job_runs, so a running scheduler is caught', () => {
    const before = counters({ version: 10, queue_backend_meta: 4, job_runs: 100 });
    const after = counters({ version: 11, queue_backend_meta: 5, job_runs: 137 });

    const { tables, total } = changedSince(before, after);

    expect(tables).toEqual([{ name: 'job_runs', changedRows: 37 }]);
    expect(total).toBe(37);
  });

  it('still counts a change to a queue table', () => {
    const before = counters({ version: 1, queue_backend_meta: 1, queue_jobs: 0 });
    const after = counters({ version: 2, queue_backend_meta: 2, queue_jobs: 3 });

    expect(changedSince(before, after)).toEqual({
      tables: [{ name: 'queue_jobs', changedRows: 3 }],
      total: 3,
    });
  });

  it('counts every other table alongside a liveness change, largest first', () => {
    const before = counters({ version: 0, queue_backend_meta: 0, documents: 10, passages: 10 });
    const after = counters({ version: 9, queue_backend_meta: 9, documents: 12, passages: 40 });

    const { tables, total } = changedSince(before, after);

    expect(tables).toEqual([
      { name: 'passages', changedRows: 30 },
      { name: 'documents', changedRows: 2 },
    ]);
    expect(total).toBe(32);
  });

  it('counts a table the first read did not see at all', () => {
    const before = counters({ version: 0 });
    const after = counters({ version: 1, documents: 5 });

    expect(changedSince(before, after)).toEqual({
      tables: [{ name: 'documents', changedRows: 5 }],
      total: 5,
    });
  });
});
