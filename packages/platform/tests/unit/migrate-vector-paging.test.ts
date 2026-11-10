/**
 * Pins the argv and the page bound of `list-vectors`, the client the migrate
 * gate actually runs.
 *
 * Two defects were measured on wrangler 4.127.1 and are fixed here:
 *
 * 1. The cursor was passed as a separate argv token (`--cursor`, `<value>`). A
 *    Vectorize cursor can begin with `-`, and yargs then reads it as a flag and
 *    prints its usage banner instead of listing. `destination.ts` already
 *    documents the same measurement and passes `--cursor=<value>`; this file
 *    pins that the load client does too.
 * 2. The paging loop had no page cap. A cursor that is not honoured re-lists the
 *    same page forever, appending 1,000 ids per iteration. `destination.ts`
 *    bounds both of its loops with `MAX_PAGES` and throws
 *    `did not reach its last page`; this file pins the same bound here.
 *
 * The argv is asserted through the exported builder the client itself calls, and
 * the loop through the exported collector with an injected page fetcher, so no
 * live Cloudflare account is needed and no production caller changes.
 *
 * UNIT_TEST_JUSTIFIED: `listVectorsArgs` is a pure argv builder and
 * `collectVectorIds` is a pure paging loop over an injected fetcher — no I/O, no
 * state. The live `wrangler` call is covered by the migrate integration lanes.
 */
import { describe, expect, it } from 'vitest';
import {
  CfApiError,
  collectVectorIds,
  listVectorsArgs,
  VECTOR_LIST_MAX_PAGES,
} from '../../src/migrate/load/cf-api.ts';

/** One page as wrangler prints it, with the ids the test wants back. */
function page(ids: readonly string[], nextCursor?: string): string {
  return JSON.stringify({
    vectors: ids.map((id) => ({ id })),
    isTruncated: nextCursor !== undefined,
    ...(nextCursor === undefined ? {} : { nextCursor }),
  });
}

describe('listVectorsArgs — the argv one list-vectors page is read with', () => {
  it('asks for the index, the page size and JSON, and no cursor on the first page', () => {
    const args = listVectorsArgs('holocron-vectors');

    expect(args).toEqual([
      'vectorize',
      'list-vectors',
      'holocron-vectors',
      '--count',
      '1000',
      '--json',
    ]);
    expect(args).not.toContain('--cursor');
    expect(args.some((arg) => arg.startsWith('--cursor'))).toBe(false);
  });

  it('passes a cursor that begins with "-" as one --cursor=<value> token', () => {
    const args = listVectorsArgs('holocron-vectors', '-abc123');

    // Exactly one token, and it is the `=` form: yargs never sees a bare `-abc123`.
    expect(args.filter((arg) => arg.startsWith('--cursor'))).toEqual(['--cursor=-abc123']);
    expect(args).not.toContain('--cursor');
    expect(args).not.toContain('-abc123');
  });

  it('passes an ordinary cursor in the same --cursor=<value> form', () => {
    const args = listVectorsArgs('holocron-vectors', 'abc123');

    expect(args.filter((arg) => arg.startsWith('--cursor'))).toEqual(['--cursor=abc123']);
    expect(args).not.toContain('--cursor');
    expect(args).not.toContain('abc123');
  });
});

describe('collectVectorIds — paging to the last page, bounded', () => {
  it('collects every id and stops on the page that is not truncated', async () => {
    const pages = [page(['a', 'b'], 'cursor-2'), page(['c'], 'cursor-3'), page(['d'])];
    const seen: string[][] = [];

    const ids = await collectVectorIds('holocron-vectors', async (args) => {
      seen.push([...args]);
      return pages[seen.length - 1] ?? page([]);
    });

    expect(ids).toEqual(['a', 'b', 'c', 'd']);
    expect(seen).toHaveLength(3);
    // The first page carries no cursor; each later page carries the previous
    // page's cursor in the `=` form.
    expect(seen[0]).not.toContain('--cursor=cursor-2');
    expect(seen[1]).toContain('--cursor=cursor-2');
    expect(seen[2]).toContain('--cursor=cursor-3');
  });

  it('stops when a truncated page carries no next cursor', async () => {
    const ids = await collectVectorIds('holocron-vectors', async () =>
      JSON.stringify({ vectors: [{ id: 'only' }], isTruncated: true })
    );

    expect(ids).toEqual(['only']);
  });

  it('exports a finite page cap', () => {
    expect(typeof VECTOR_LIST_MAX_PAGES).toBe('number');
    expect(Number.isFinite(VECTOR_LIST_MAX_PAGES)).toBe(true);
    expect(VECTOR_LIST_MAX_PAGES).toBeGreaterThan(0);
  });

  it('refuses a listing that never reaches its last page instead of looping', async () => {
    let calls = 0;

    const failure = collectVectorIds('holocron-vectors', async () => {
      calls += 1;
      // A cursor that is never honoured: the same page, truncated, forever.
      return page(['same'], 'cursor-forever');
    });

    await expect(failure).rejects.toBeInstanceOf(CfApiError);
    await expect(failure).rejects.toMatchObject({
      code: 'CF_API_REQUEST',
      message: 'CF_API_REQUEST: list-vectors holocron-vectors did not reach its last page',
    });
    // Bounded: the loop stopped at the cap, it did not run away.
    expect(calls).toBe(VECTOR_LIST_MAX_PAGES);
  });
});
