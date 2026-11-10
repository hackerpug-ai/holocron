/**
 * Pins the retry policy of the wrangler CLI transport in `cf-api.ts`.
 *
 * The defect: the module has two transports to Cloudflare. The REST path
 * (`request`) retried 429/5xx with a doubling backoff; the CLI path
 * (`runWrangler`, used by `listVectorIds`, `vectorizeInfo`, `deleteVectors`,
 * `r2Put`, `r2Delete`, `d1Rows`) had no retry at all. Cloudflare's Vectorize
 * list endpoint answers `504 Gateway Timeout` intermittently — observed three
 * times in one day, each with a different Ray ID — so on the CLI path that 504
 * became `CF_API_REQUEST: wrangler vectorize list-vectors … exited 1: … 504
 * Gateway Timeout` and the whole flow failed, while the REST path would have
 * retried it.
 *
 * Two things are pinned here:
 *
 * 1. `isTransientWranglerFailure` — the retry decision, as a pure function over
 *    the call's own words, with the exact strings the policy names.
 * 2. `runWranglerWithRetry` — the loop, driven by an injected runner and an
 *    injected wait, so a 504-then-success, a first-attempt 400 and an exhausted
 *    budget are all proven without spawning wrangler or sleeping.
 *
 * The live `wrangler` call is covered by the migrate integration lanes.
 *
 * UNIT_TEST_JUSTIFIED: `isTransientWranglerFailure` is a pure predicate over a
 * string and `runWranglerWithRetry` is a pure loop over an injected runner — no
 * I/O, no state, no clock.
 */
import { describe, expect, it } from 'vitest';
import {
  CF_API_MAX_ATTEMPTS,
  CfApiError,
  isTransientWranglerFailure,
  retryDelayMs,
  runWranglerWithRetry,
  type WranglerResult,
} from '../../src/migrate/load/cf-api.ts';

/** The words wrangler printed for the measured 504, trimmed to its last lines. */
const GATEWAY_TIMEOUT = [
  '✘ [ERROR] A request to the Cloudflare API',
  '  (/accounts/abc/vectorize/v2/indexes/holocron-vectors/list) failed.',
  '',
  '  GET "https://api.cloudflare.com/client/v4/accounts/abc/vectorize/v2/indexes/holocron-vectors/list":',
  '  504 Gateway Timeout [code: 10000]',
].join('\n');

/** A refusal no later attempt can fix. */
const BAD_REQUEST = '✘ [ERROR] 400 Bad Request: count must be between 1 and 1000';

/** One finished call. */
function result(code: number, stdout: string, stderr: string): WranglerResult {
  return { code, stdout, stderr };
}

/** A runner that answers with each result in turn, and counts its calls. */
function scripted(results: readonly WranglerResult[]): {
  run: () => Promise<WranglerResult>;
  calls: () => number;
} {
  let calls = 0;
  return {
    run: async () => {
      const next = results[calls] ?? results[results.length - 1];
      calls += 1;
      if (next === undefined) throw new Error('the scripted runner was called with no result');
      return next;
    },
    calls: () => calls,
  };
}

/** The wait a test uses: it records the delay instead of sleeping it. */
function recorder(): { wait: (ms: number) => Promise<void>; delays: number[] } {
  const delays: number[] = [];
  return {
    wait: async (ms: number) => {
      delays.push(ms);
    },
    delays,
  };
}

describe('isTransientWranglerFailure — the retry decision', () => {
  it('retries a 504 Gateway Timeout, the measured failure', () => {
    expect(isTransientWranglerFailure(GATEWAY_TIMEOUT)).toBe(true);
    expect(isTransientWranglerFailure('504 Gateway Timeout')).toBe(true);
  });

  it('retries every 5xx a gateway answers with', () => {
    expect(isTransientWranglerFailure('500 Internal Server Error')).toBe(true);
    expect(isTransientWranglerFailure('502 Bad Gateway')).toBe(true);
    expect(isTransientWranglerFailure('503 Service Unavailable')).toBe(true);
    expect(isTransientWranglerFailure('504 Gateway Timeout')).toBe(true);
  });

  it('retries a 429', () => {
    expect(isTransientWranglerFailure('429 Too Many Requests')).toBe(true);
  });

  it('retries a dropped connection by its own words', () => {
    expect(isTransientWranglerFailure('Error: read ECONNRESET')).toBe(true);
    expect(isTransientWranglerFailure('Error: connect ETIMEDOUT 104.16.0.1:443')).toBe(true);
    expect(isTransientWranglerFailure('TypeError: fetch failed')).toBe(true);
    expect(isTransientWranglerFailure('Error: socket hang up')).toBe(true);
  });

  it('does not retry a 4xx other than 429', () => {
    expect(isTransientWranglerFailure(BAD_REQUEST)).toBe(false);
    expect(isTransientWranglerFailure('404 Not Found')).toBe(false);
    expect(isTransientWranglerFailure('422 Unprocessable Entity')).toBe(false);
  });

  it('does not retry a bad argument or a refusal', () => {
    expect(isTransientWranglerFailure('✘ [ERROR] Unknown argument: --curser')).toBe(false);
    expect(isTransientWranglerFailure('✘ [ERROR] Invalid value for --count')).toBe(false);
    expect(isTransientWranglerFailure('authentication error [code: 10000]')).toBe(false);
  });
});

describe('runWranglerWithRetry — the loop', () => {
  it('returns the success that follows a 504, after two attempts', async () => {
    const script = scripted([
      result(1, '', GATEWAY_TIMEOUT),
      result(0, '{"vectors":[],"isTruncated":false}', ''),
    ]);
    const { wait, delays } = recorder();

    const stdout = await runWranglerWithRetry(
      ['vectorize', 'list-vectors', 'holocron-vectors', '--count', '1000', '--json'],
      script.run,
      { wait }
    );

    expect(stdout).toBe('{"vectors":[],"isTruncated":false}');
    expect(script.calls()).toBe(2);
    // One retry, so one wait: the first backoff, not a doubled one.
    expect(delays).toHaveLength(1);
  });

  it('doubles the backoff on each later attempt', async () => {
    const script = scripted([
      result(1, '', '503 Service Unavailable'),
      result(1, '', '503 Service Unavailable'),
      result(1, '', '503 Service Unavailable'),
      result(0, 'ok', ''),
    ]);
    const { wait, delays } = recorder();

    const stdout = await runWranglerWithRetry(['vectorize', 'info', 'idx', '--json'], script.run, {
      wait,
      backoffMs: 250,
      jitter: 0,
    });

    expect(stdout).toBe('ok');
    expect(script.calls()).toBe(4);
    expect(delays).toEqual([250, 500, 1000]);
  });

  it('fails a 400 on the first attempt, with the sentence it printed before the policy', async () => {
    const script = scripted([result(1, '', BAD_REQUEST)]);
    const { wait, delays } = recorder();

    const failure = runWranglerWithRetry(
      ['vectorize', 'info', 'holocron-vectors', '--json'],
      script.run,
      { wait }
    );

    await expect(failure).rejects.toBeInstanceOf(CfApiError);
    await expect(failure).rejects.toMatchObject({
      code: 'CF_API_REQUEST',
      message:
        'CF_API_REQUEST: wrangler vectorize info holocron-vectors --json exited 1: ✘ [ERROR] 400 Bad Request: count must be between 1 and 1000',
    });
    // Not transient: one attempt, no wait.
    expect(script.calls()).toBe(1);
    expect(delays).toEqual([]);
  });

  it('never retries an authorization refusal', async () => {
    const script = scripted([result(1, '', '✘ [ERROR] authentication error [code: 10000]')]);
    const { wait, delays } = recorder();

    const failure = runWranglerWithRetry(['r2', 'object', 'put', 'b/k', '--remote'], script.run, {
      wait,
    });

    await expect(failure).rejects.toMatchObject({
      code: 'CF_API_AUTH',
      message: 'CF_API_AUTH: Cloudflare refused the credential for r2 object',
    });
    expect(script.calls()).toBe(1);
    expect(delays).toEqual([]);
  });

  it('throws the named error when the retry budget is exhausted', async () => {
    const script = scripted([result(1, '', GATEWAY_TIMEOUT)]);
    const { wait, delays } = recorder();

    const failure = runWranglerWithRetry(
      ['vectorize', 'list-vectors', 'holocron-vectors', '--count', '1000', '--json'],
      script.run,
      { wait }
    );

    await expect(failure).rejects.toBeInstanceOf(CfApiError);
    await expect(failure).rejects.toMatchObject({ code: 'CF_API_REQUEST' });
    // The final error still names the command and the last output.
    await expect(failure).rejects.toThrow(
      /^CF_API_REQUEST: wrangler vectorize list-vectors holocron-vectors --count 1000 --json exited 1: .*504 Gateway Timeout/
    );
    // Bounded by the same attempt count the REST transport uses.
    expect(script.calls()).toBe(CF_API_MAX_ATTEMPTS);
    expect(delays).toHaveLength(CF_API_MAX_ATTEMPTS - 1);
  });

  it('shares the REST transport’s attempt count', () => {
    expect(CF_API_MAX_ATTEMPTS).toBe(6);
  });

  it('spreads each wait by the jitter fraction, and not at all at zero', () => {
    // The bare doubling, which is what a caller asking for no spread gets.
    expect(retryDelayMs(1, 2_000, 0)).toBe(2_000);
    expect(retryDelayMs(3, 2_000, 0)).toBe(8_000);

    // A quarter either side of the base: 1,500 to 2,500 for the first wait.
    expect(retryDelayMs(1, 2_000, 0.25, () => 0)).toBe(1_500);
    expect(retryDelayMs(1, 2_000, 0.25, () => 0.5)).toBe(2_000);
    expect(retryDelayMs(1, 2_000, 0.25, () => 1)).toBe(2_500);
  });

  it('gives a 504 burst about a minute of tolerance, not two seconds', () => {
    // The whole point of the change: six attempts on a 2 s base.
    const waits = Array.from({ length: CF_API_MAX_ATTEMPTS - 1 }, (_, index) =>
      retryDelayMs(index + 1, 2_000, 0)
    );
    expect(waits).toEqual([2_000, 4_000, 8_000, 16_000, 32_000]);
    expect(waits.reduce((total, ms) => total + ms, 0)).toBe(62_000);
  });
});
