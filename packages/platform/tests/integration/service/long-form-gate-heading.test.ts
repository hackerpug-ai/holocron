/**
 * PLAT-007 AC-1 — the pinned gate heading (`E2E_LONG_FORM_GATE_HEADING`,
 * `long-form-gate-heading.ts`) is what the reader actually sees, on both the
 * real Hono origin (127.0.0.1:4111) and the built vinext Worker under
 * wrangler-local workerd (127.0.0.1:8788), reading from real Postgres.
 *
 * Preconditions (established by the task's verification harness, not by this
 * file): `pnpm seed:e2e --json` has run against the renamed fixture, the
 * origin is serving on :4111, and the built Worker is serving on :8788. This
 * test performs real TCP fetches only — no server is spawned or mocked here.
 *
 * NEGATIVE CONTROL (would fail if):
 * - the rename is not applied and the fixture still carries the old heading
 * - the heading text changed but the id= attribute was never emitted
 * - a stale/empty database still answers because the seed was not re-run
 */
import { describe, expect, it } from 'vitest';
import { PLATFORM_IT } from './harness';

const itLive = PLATFORM_IT ? it : it.skip;

const ORIGIN_BASE_URL = process.env.PLAT007_ORIGIN_URL ?? 'http://127.0.0.1:4111';
const WORKER_BASE_URL = process.env.PLAT007_WORKER_URL ?? 'http://127.0.0.1:8788';
const SHARE_TOKEN = 'share-e2e-long';

const GATE_HEADING = 'Latency under batch load';
const GATE_HEADING_ID = 'latency-under-batch-load';
const OLD_HEADING = 'Batch size and the knee of the curve';

function countOccurrences(haystack: string, needle: string): number {
  return haystack.split(needle).length - 1;
}

async function fetchText(url: string): Promise<{ status: number; body: string }> {
  const res = await fetch(url, {
    headers: { Accept: 'text/html' },
    signal: AbortSignal.timeout(15_000),
  });
  return { status: res.status, body: await res.text() };
}

describe('PLAT-007 AC-1: serves the gate heading with the pinned slug on both the origin and the built Worker', () => {
  itLive(
    'serves the gate heading with the pinned slug on both the origin and the built Worker',
    async () => {
      const origin = await fetchText(`${ORIGIN_BASE_URL}/article/${SHARE_TOKEN}`);
      expect(
        origin.status,
        `origin ${ORIGIN_BASE_URL} returned ${origin.status} for /article/${SHARE_TOKEN} — ` +
          'start it and run `pnpm seed:e2e --json` first'
      ).toBe(200);

      const worker = await fetchText(`${WORKER_BASE_URL}/d/${SHARE_TOKEN}`);
      expect(
        worker.status,
        `built Worker ${WORKER_BASE_URL} returned ${worker.status} for /d/${SHARE_TOKEN} — ` +
          'run `pnpm --filter @holocron/web build:worker && pnpm --filter @holocron/web dev:worker` first'
      ).toBe(200);

      // Origin: exactly one <h2 id="latency-under-batch-load">
      expect(
        countOccurrences(origin.body, `<h2 id="${GATE_HEADING_ID}">`),
        'origin body must contain <h2 id="latency-under-batch-load"> exactly once'
      ).toBe(1);
      expect(origin.body, 'origin body must show the gate heading text').toContain(GATE_HEADING);
      expect(
        countOccurrences(origin.body, '<h2'),
        'origin body must still contain 14 <h2 elements'
      ).toBe(14);
      expect(origin.body, 'the old heading must not appear on the origin').not.toContain(
        OLD_HEADING
      );
      expect(origin.body).not.toContain('id=""');

      // Worker: exactly one occurrence of id="latency-under-batch-load"
      expect(
        countOccurrences(worker.body, `id="${GATE_HEADING_ID}"`),
        'Worker body must contain id="latency-under-batch-load" exactly once'
      ).toBe(1);
      expect(worker.body, 'Worker body must show the gate heading text').toContain(GATE_HEADING);
      expect(
        countOccurrences(worker.body, '<h2'),
        'Worker body must still contain 14 <h2 elements'
      ).toBe(14);
      expect(worker.body, 'the old heading must not appear on the Worker').not.toContain(
        OLD_HEADING
      );
      expect(worker.body).not.toContain('id=""');
    },
    30_000
  );
});
