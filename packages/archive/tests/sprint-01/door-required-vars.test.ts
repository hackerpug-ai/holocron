/**
 * The door's required Worker vars fail closed.
 *
 * A deployed Worker can omit a var that the local `Env` type declares — the type
 * is a promise the binding does not enforce. `PUBLIC_DOCS_ORIGIN` is the one
 * whose absence used to be silent: `shareUrl` read `undefined/d/<token>`, a link
 * that looks valid and is not. The door now reads it at the boundary beside `DB`
 * and throws when it is missing or empty, so a misconfigured deploy fails on the
 * first request instead of serving a broken URL. The deployed runtime answers an
 * uncaught throw from a `fetch` handler as HTTP `500`.
 *
 * This file runs INSIDE workerd through `@cloudflare/vitest-pool-workers` and
 * calls the Worker's own `fetch` handler with the Worker's own local D1 and R2.
 * Nothing is mocked: the control case reaches the real key check and is refused
 * `401` because the bearer matches no client row.
 *
 * The negative control this proof refutes: delete the `doorPublicDocsOrigin`
 * call from `handleDoor` and both rejection assertions fail, because the door
 * then answers `401` for a missing var exactly as it does for a real one.
 */
import { env } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import worker from '../../src/index';

/** The Worker's env as `src/index.ts` declares it. */
type WorkerEnv = Parameters<typeof worker.fetch>[1];

/** A bearer that matches no client row: the key check refuses it. */
const UNKNOWN_BEARER = 'holo_not-a-real-key';

/** The one request this file sends. */
const TOOLS_LIST = '{"jsonrpc":"2.0","id":1,"method":"tools/list"}';

/** The sentence the guard throws, so the refusal names the missing var. */
const MISSING_ORIGIN = 'vars.PUBLIC_DOCS_ORIGIN must be a non-empty URL';

/** One `tools/list` request with the given bearer. */
function request(bearer: string): Request {
  return new Request('https://door.test/mcp', {
    method: 'POST',
    headers: {
      authorization: `Bearer ${bearer}`,
      'content-type': 'application/json',
      accept: 'application/json, text/event-stream',
    },
    body: TOOLS_LIST,
  });
}

describe('the door refuses to serve without its required vars', () => {
  it('DOOR-REQUIRED-VARS refuses to answer when PUBLIC_DOCS_ORIGIN is absent or blank', async () => {
    // Control: with the real env the request is answered — refused at the key
    // check, not broken. This is the 401 the two failing cases must not be.
    const control = await worker.fetch(request(UNKNOWN_BEARER), env as WorkerEnv);
    expect(control.status, 'the configured door answers the key check').toBe(401);

    await expect(
      worker.fetch(request(UNKNOWN_BEARER), {
        ...(env as WorkerEnv),
        PUBLIC_DOCS_ORIGIN: undefined,
      } as unknown as WorkerEnv),
      'a deploy with no reader origin refuses every request'
    ).rejects.toThrow(MISSING_ORIGIN);

    await expect(
      worker.fetch(request(UNKNOWN_BEARER), {
        ...(env as WorkerEnv),
        PUBLIC_DOCS_ORIGIN: '   ',
      } as unknown as WorkerEnv),
      'a blank reader origin is refused too'
    ).rejects.toThrow(MISSING_ORIGIN);
  });
});
