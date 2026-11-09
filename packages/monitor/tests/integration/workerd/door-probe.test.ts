/**
 * DPRB-001 — the same probe, run inside a real workerd.
 *
 * The monitor is a Worker, so the probe has to work where the monitor runs. The
 * lane is `@cloudflare/vitest-pool-workers` 0.23.0: the test body executes in
 * workerd, and its one outbound request goes to the real deployed preview door.
 *
 * The key and the door's raw tool count are not read from a file — workerd has
 * no filesystem — they are provided by `tests/integration/workerd/door-key.setup.ts`
 * (`globalSetup` in `vitest.workers.config.ts`), which issues a real preview
 * client with `bin/holo` and revokes it in its teardown.
 *
 * What this case proves that no Node lane can: the module bundles and runs where
 * the monitor actually runs — a workerd realm with no Node built-ins, no
 * filesystem and Cloudflare's `fetch` — and its outbound Streamable HTTP
 * handshake reaches the real door from inside that realm.
 *
 * On run-time code generation, measured rather than assumed: this lane does NOT
 * refuse `new Function`. `@cloudflare/vitest-pool-workers` deliberately backs the
 * runner's `Function` with an `unsafeEval` binding, so SDK 1.30.0's `listTools()`
 * helper compiles its AJV validators here happily. A swap to that helper was
 * tried once and PASSED in this lane (evidence:
 * `ac-4-listtools-swap-negative-check.log`), so this case cannot be the proof
 * that the helper is unsafe on the edge. The probe still sends `tools/list`
 * through `client.request(..., ListToolsResultSchema)` because a deployed Worker
 * has no such binding and DPRB-001's contract forbids the helper.
 */
import { describe, expect, inject, it } from 'vitest';
import { probeDoor } from '../../../src/door-probe';

const PREVIEW_DOOR = 'https://holocron-archive-preview.justin-d51.workers.dev/mcp';

describe('DPRB-001 in workerd', () => {
  it('DPRB-WORKERD the same probe reads the real preview door as healthy inside workerd', async () => {
    const key = inject('dprbDoorKey');
    const expectedToolCount = inject('dprbToolCount');
    console.log(`[DPRB-001] provided raw tools/list count: ${expectedToolCount}`);

    const verdict = await probeDoor({ url: PREVIEW_DOOR, key });
    console.log(`[DPRB-001] workerd verdict: ${JSON.stringify(verdict)}`);

    if (!verdict.ok) {
      throw new Error(`inside workerd the door read ${verdict.reason}: ${verdict.detail}`);
    }
    expect(verdict.server, "the verdict carries the door's own serverInfo name").toBe(
      'holocron-archive'
    );
    expect(verdict.toolCount, 'the verdict counts what the setup counted with a raw POST').toBe(
      expectedToolCount
    );
    expect(verdict.toolCount, 'a healthy door lists at least one tool').toBeGreaterThanOrEqual(1);
    expect(
      JSON.stringify(verdict),
      'no validator compiled, so no EvalError is anywhere'
    ).not.toContain('EvalError');
    expect(JSON.stringify(verdict), 'the workerd verdict never holds the key').not.toContain(key);
  });
});
