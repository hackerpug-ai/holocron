/**
 * Pins the vector wait of `holo migrate reset --env rehearsal`.
 *
 * The defect this file exists for: every poll read `vectorizeInfo` AND
 * `listVectorIds`, and `list-vectors` pages at 1,000 ids per page with one
 * wrangler child process per page. On the gate's ~12,000-vector index a single
 * poll therefore cost twelve spawns, so the wait spent its budget listing
 * instead of waiting — and the deadline was only checked after a listing
 * returned. A reset that was working correctly still exited non-zero.
 *
 * The wait is driven here with an injected clock, an injected sleep and an
 * injected api, so every assertion is about the wait's own decisions and no
 * Cloudflare account is needed. The live path is covered by the migrate
 * integration lanes (`tests/integration/migrate/load-foundation.test.ts`).
 *
 * UNIT_TEST_JUSTIFIED: `waitForEmptyIndex` is a polling loop over injected
 * `now` / `sleep` / `api` — no I/O, no timers, no state outside the call.
 */
import { describe, expect, it } from 'vitest';
import { CfApiError } from '../../src/migrate/load/cf-api.ts';
import {
  DEFAULT_VECTOR_WAIT_MS,
  type VectorWaitApi,
  waitForEmptyIndex,
} from '../../src/migrate/load/reset.ts';

/** A clock the wait reads, and a sleep that moves it forward. */
function clock(start = 1_000_000): { now: () => number; sleep: (ms: number) => Promise<void> } {
  let at = start;
  return {
    now: () => at,
    sleep: async (ms: number) => {
      at += ms;
    },
  };
}

/** How many times the wait asked each of the three calls. */
type Calls = { info: number; list: number; delete: number };

/**
 * An api whose `vectorCount` walks `counts` and then repeats its last value, and
 * whose listing always reports `ids`.
 */
function fakeApi(
  counts: readonly number[],
  ids: readonly string[] = []
): {
  api: VectorWaitApi;
  calls: Calls;
} {
  const calls: Calls = { info: 0, list: 0, delete: 0 };
  let poll = 0;
  const api: VectorWaitApi = {
    vectorizeInfo: async () => {
      const value = counts[Math.min(poll, counts.length - 1)] ?? 0;
      poll += 1;
      calls.info += 1;
      return { dimensions: 1536, vectorCount: value };
    },
    listVectorIds: async () => {
      calls.list += 1;
      return [...ids];
    },
    deleteVectors: async () => {
      calls.delete += 1;
    },
  };
  return { api, calls };
}

describe('waitForEmptyIndex — the listing is read only when its ids are needed', () => {
  it('returns after three empty reads without listing on every poll', async () => {
    // Five polls that still hold vectors, then the metric reads zero.
    const { api, calls } = fakeApi([120, 120, 120, 120, 120, 0]);
    const { now, sleep } = clock();
    const lines: string[] = [];

    const vectors = await waitForEmptyIndex({
      api,
      indexName: 'holocron-archive-passages-rehearsal',
      waitMs: DEFAULT_VECTOR_WAIT_MS,
      log: (line) => lines.push(line),
      now,
      sleep,
      pollMs: 2_000,
    });

    expect(vectors).toBe(0);
    // Five draining polls plus the three confirming reads.
    expect(calls.info).toBe(8);
    // The listing is read for the three confirmations only: never on a poll that
    // still holds vectors, which is where the budget used to go.
    expect(calls.list).toBe(3);
    expect(calls.list).toBeLessThan(calls.info);
    // Two confirming lines: the third read returns instead of printing.
    expect(lines.filter((line) => line.includes('confirming reads'))).toHaveLength(2);
  });

  it('names what is left from the caller’s listing without re-reading it', async () => {
    const { api, calls } = fakeApi([120, 0]);
    const { now, sleep } = clock();
    const lines: string[] = [];

    await waitForEmptyIndex({
      api,
      indexName: 'idx',
      waitMs: DEFAULT_VECTOR_WAIT_MS,
      log: (line) => lines.push(line),
      now,
      sleep,
      pollMs: 2_000,
      listedCount: 220,
    });

    // The waiting line keeps its shape, and its id count is the last listing's —
    // the caller's own — because the wait did not spend a spawn re-reading it.
    expect(lines[0]).toBe('reset: idx reads 120 vector(s), 220 id(s) listed, 1800s left; waiting');
    expect(calls.list).toBe(3);
  });

  it('keeps the confirming line’s shape', async () => {
    const { api } = fakeApi([0]);
    const { now, sleep } = clock();
    const lines: string[] = [];

    await waitForEmptyIndex({
      api,
      indexName: 'idx',
      waitMs: DEFAULT_VECTOR_WAIT_MS,
      log: (line) => lines.push(line),
      now,
      sleep,
      pollMs: 2_000,
    });

    expect(lines).toEqual([
      'reset: idx reads 0 vector(s), 0 id(s) listed (1/3 confirming reads)',
      'reset: idx reads 0 vector(s), 0 id(s) listed (2/3 confirming reads)',
    ]);
  });

  it('re-issues the delete at the two points, and only then reads the listing', async () => {
    const { api, calls } = fakeApi([9], ['a']);
    const { now, sleep } = clock();

    const failure = waitForEmptyIndex({
      api,
      indexName: 'idx',
      waitMs: 20_000,
      log: () => {},
      now,
      sleep,
      pollMs: 2_000,
    });

    await expect(failure).rejects.toBeInstanceOf(CfApiError);
    // Half the budget, then the final stretch: two listings, two deletes.
    expect(calls.list).toBe(2);
    expect(calls.delete).toBe(2);
  });
});

describe('waitForEmptyIndex — the budget', () => {
  it('fails with a named error when the budget is exhausted', async () => {
    const { api } = fakeApi([5], ['a', 'b', 'c', 'd', 'e']);
    const { now, sleep } = clock();

    const failure = waitForEmptyIndex({
      api,
      indexName: 'idx',
      waitMs: 10_000,
      log: () => {},
      now,
      sleep,
      pollMs: 2_000,
    });

    await expect(failure).rejects.toBeInstanceOf(CfApiError);
    await expect(failure).rejects.toMatchObject({ code: 'CF_API_REQUEST' });
    await expect(failure).rejects.toThrow(/still holds 5 vector\(s\) after 10s/);
  });

  it('checks the deadline between polls, before spending a listing', async () => {
    // A budget of one poll: the second poll is already out of time, so it must
    // fail without reading the listing at all.
    const { api, calls } = fakeApi([5], ['a']);
    const { now, sleep } = clock();

    const failure = waitForEmptyIndex({
      api,
      indexName: 'idx',
      waitMs: 2_000,
      log: () => {},
      now,
      sleep,
      pollMs: 2_000,
    });

    await expect(failure).rejects.toBeInstanceOf(CfApiError);
    expect(calls.info).toBe(2);
    expect(calls.list).toBe(0);
  });

  it('defaults to 30 minutes, longer than Vectorize’s measured drain', () => {
    // Vectorize's drain is eventual: 5-10 minutes for a few hundred vectors, and
    // the gate's index holds ~12,000. A 300 s ceiling was shorter than the drain
    // it was waiting for.
    expect(DEFAULT_VECTOR_WAIT_MS).toBe(1_800_000);
  });
});
