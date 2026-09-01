import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

import { expect, test } from '@playwright/test';

/**
 * SEC-001 — hostile public-boundary specs (repo-root `.e2e/web`).
 *
 * These specs mirror the four SEC-001 scenarios against the REAL cold-booted
 * stack: the built vinext Worker under wrangler-local workerd (E2E_BASE_URL)
 * backed by the real platform origin and the seeded non-production Postgres.
 * Nothing here mocks fetch, the origin, or the Worker: every assertion reads
 * real HTTP responses, and the origin-side claims are checked against the
 * real PLATFORM-REQLOG request log the origin itself writes
 * (packages/platform/src/http/origin-request-log.ts, gated with
 * HOLO_ORIGIN_REQUEST_LOG=1 — the same channel
 * `packages/web/scripts/verify-hostile-public-boundary.mjs` calibrates and
 * windows).
 *
 * Environment (defaults match `pnpm e2e:web`):
 * - E2E_BASE_URL            built Worker base, default http://127.0.0.1:8788
 * - E2E_ORIGIN_URL          real Hono origin base, default
 *                           http://127.0.0.1:4111
 * - E2E_ORIGIN_REQUEST_LOG  path of the live gated origin request log.
 *                           REQUIRED, fail-closed: a run without it cannot
 *                           observe origin traffic and is refused rather
 *                           than allowed to imply a zero.
 * - DATABASE_URL            real non-production Postgres for the seeded
 *                           asset rows (default
 *                           postgres://127.0.0.1:5432/holocron_nonprod; an
 *                           ambient value that does not name
 *                           `holocron_nonprod` is ignored — this suite is
 *                           read-side and must hit the seeded namespace).
 *
 * Scenario contracts: SC-SEC-001-1 .. SC-SEC-001-4 in the task file
 * `.spec/prds/web-client/tasks/sprint-01-a-shared-document-renders-every-
 * figure-it-carries/SEC-001-prove-a-hostile-token-never-reaches-the-origin.md`.
 *
 * Concurrency note: the two Playwright projects (chromium, webkit) run in
 * parallel, so per-request log windows would interleave. Every origin-log
 * assertion here is therefore scan-style — a hostile path must NEVER appear
 * in the origin's own request log, which is invariant under interleaving.
 */

const FIGURES_TOKEN = 'share-e2e-figures';
const PLAIN_TOKEN = 'share-e2e-plain';
const HOSTILE_TRAVERSAL = '..%2F..%2Fapi%2Fdocuments';
const HOSTILE_ASSET_IDS = [
  { id: '..%2F..%2Fsecrets%2Fholocron.env', klass: 'encoded traversal' },
  {
    id: '00000000-0000-4000-8000-A00000000000',
    klass: 'non-canonical uppercase hex',
  },
  { id: 'not-a-uuid-at-all', klass: 'bare garbage' },
];

const ORIGIN_BASE = (process.env.E2E_ORIGIN_URL ?? 'http://127.0.0.1:4111').replace(/\/+$/, '');
const DEFAULT_DATABASE_URL = 'postgres://127.0.0.1:5432/holocron_nonprod';

type OriginArticle = { title?: unknown; content?: unknown };

type OriginRequestRecord = {
  kind?: string;
  path?: string;
  outcome?: number;
};

function databaseUrl(): string {
  const configured = process.env.DATABASE_URL;
  if (!configured || configured.trim().length === 0) {
    return DEFAULT_DATABASE_URL;
  }
  return configured.includes('/holocron_nonprod') ? configured : DEFAULT_DATABASE_URL;
}

function requestLogPath(): string {
  const configured = process.env.E2E_ORIGIN_REQUEST_LOG;
  if (!configured || configured.trim().length === 0) {
    throw new Error(
      'E2E_ORIGIN_REQUEST_LOG is required: SEC-001 observes origin traffic through the ' +
        'real PLATFORM-REQLOG channel (boot the origin with HOLO_ORIGIN_REQUEST_LOG=1 and ' +
        'HOLO_ORIGIN_REQUEST_LOG_PATH=<run-scoped jsonl>), it never infers origin activity'
    );
  }
  return configured;
}

function readRequestLog(): OriginRequestRecord[] {
  return readFileSync(requestLogPath(), 'utf8')
    .split('\n')
    .filter((line) => line.trim().length > 0)
    .map((line) => JSON.parse(line) as OriginRequestRecord);
}

/** Fetch the origin article JSON the worker page route itself consumes. */
async function fetchOriginArticle(token: string): Promise<OriginArticle> {
  const response = await fetch(`${ORIGIN_BASE}/article/${token}`, {
    headers: { accept: 'application/json' },
    signal: AbortSignal.timeout(10_000),
  });
  expect(
    response.status,
    `origin ${ORIGIN_BASE} returned ${response.status} for /article/${token} — boot it with DATABASE_URL pointed at the seeded holocron_nonprod`
  ).toBe(200);
  return (await response.json()) as OriginArticle;
}

/**
 * Origin-content marker: a run of plain words from one markdown block of the
 * origin body. Plain-word runs survive markdown-to-HTML rendering verbatim,
 * so only a genuinely origin-wired worker page can contain them — a
 * detached worker streaming an error shell from its root layout cannot.
 */
async function originContentMarker(): Promise<string> {
  const article = await fetchOriginArticle(FIGURES_TOKEN);
  const content = typeof article.content === 'string' ? article.content : '';
  let best: string | null = null;
  for (const block of content.split(/\n+/)) {
    const words = block
      .replace(/\s+/g, ' ')
      .trim()
      .split(' ')
      .map((word) => word.replace(/[#>*_`~![\]()"']/g, ''));
    let start = -1;
    for (let i = 0; i <= words.length; i += 1) {
      const plain = i < words.length && /^[A-Za-z0-9]+$/.test(words[i]);
      if (plain && start === -1) start = i;
      if ((!plain || i === words.length - 1) && start !== -1) {
        const end = plain ? i + 1 : i;
        for (let j = start; j + 6 <= end; j += 1) {
          const run = words.slice(j, j + 6).join(' ');
          if (run.length >= 24 && (best === null || run.length > best.length)) {
            best = run;
          }
        }
        start = -1;
      }
    }
  }
  expect(
    best,
    'the origin article JSON carries no plain-word content run to derive a marker from'
  ).toBeTruthy();
  return best as string;
}

/** Resolve one REAL seeded asset id through live Postgres (read-side). */
function resolveSeededAssetId(): string {
  const id = execFileSync(
    'psql',
    [
      databaseUrl(),
      '--tuples-only',
      '--no-align',
      '--command',
      `SELECT a.file_object_id FROM document_assets a
       JOIN documents d ON d.id::text = a.document_id
       JOIN file_objects f ON f.id::text = a.file_object_id
       WHERE d.share_token = '${FIGURES_TOKEN}' AND d.is_public = true
       ORDER BY a.created_at, f.id LIMIT 1`,
    ],
    { encoding: 'utf8', timeout: 15_000 }
  )
    .trim()
    .split('\n')[0]
    ?.trim();
  expect(
    id ?? '',
    `no canonical seeded asset id for ${FIGURES_TOKEN} in ${databaseUrl()} — provision the sprint fixture`
  ).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
  return id as string;
}

/** No record in the whole origin request log may mention any hostile path. */
function expectOriginLogNeverMentions(hostileFragments: string[]): void {
  const records = readRequestLog();
  for (const record of records) {
    const requestPath = typeof record.path === 'string' ? record.path : '';
    for (const fragment of hostileFragments) {
      expect(
        requestPath.includes(fragment),
        `the origin request log recorded "${requestPath}" — a hostile path reached origin URL construction`
      ).toBe(false);
    }
  }
}

test.describe('SEC-001 hostile public boundary', () => {
  let contentMarker: string;

  test.beforeAll(async () => {
    // Fail fast when the request-log channel is absent (fail-closed, never
    // imply a zero without a real observation channel).
    requestLogPath();
    contentMarker = await originContentMarker();
  });

  test('AC-1: hostile traversal token renders 404 and never reaches the origin', async ({
    request,
  }) => {
    // Sanity: the stack is genuinely origin-wired before any hostile claim.
    const seeded = await request.get(`/d/${FIGURES_TOKEN}`);
    expect(seeded.status()).toBe(200);
    expect((await seeded.text()).includes(contentMarker)).toBe(true);

    const hostile = await request.get(`/d/${HOSTILE_TRAVERSAL}`);
    expect(hostile.status()).toBe(404);
    const body = await hostile.text();
    expect(body.trim().length).toBeGreaterThan(0);
    expect(body).toMatch(/<html/i);

    expectOriginLogNeverMentions([HOSTILE_TRAVERSAL, '..']);
  });

  test('AC-2: hostile asset ids render 404 with zero origin asset requests', async ({
    request,
  }) => {
    const seeded = await request.get(`/d/${FIGURES_TOKEN}`);
    expect(seeded.status()).toBe(200);
    expect((await seeded.text()).includes(contentMarker)).toBe(true);

    for (const { id, klass } of HOSTILE_ASSET_IDS) {
      const hostile = await request.get(`/d/${FIGURES_TOKEN}/assets/${id}`);
      expect(
        hostile.status(),
        `hostile asset id "${klass}" must be answered with the local 404 branch`
      ).toBe(404);
      expect(await hostile.body()).toHaveLength(0);
      expect(hostile.headers()['content-type'] ?? '').not.toMatch(/^image\//i);
    }

    // Scan-style (concurrency-safe): no hostile id may ever have been
    // requested on the origin — asset or article record, any outcome.
    expectOriginLogNeverMentions(HOSTILE_ASSET_IDS.map(({ id }) => id));
  });

  test('AC-3: a figures asset requested under the plain token is denied with zero bytes', async ({
    request,
  }) => {
    const realAssetId = resolveSeededAssetId();

    const seeded = await request.get(`/d/${FIGURES_TOKEN}`);
    expect(seeded.status()).toBe(200);
    expect((await seeded.text()).includes(contentMarker)).toBe(true);

    const cross = await request.get(`/d/${PLAIN_TOKEN}/assets/${realAssetId}`);
    expect(cross.status()).toBe(404);
    expect(await cross.body()).toHaveLength(0);
    expect(cross.headers()['content-type'] ?? '').not.toMatch(/^image\//i);

    // The origin's own ownership join must deny the cross-document read:
    // every origin record for this asset under the plain token is a 404.
    const crossPath = `/article/${PLAIN_TOKEN}/assets/${realAssetId}`;
    for (const record of readRequestLog()) {
      if (record.path === crossPath) {
        expect(
          record.outcome,
          `the origin served outcome ${record.outcome} for a cross-document asset request`
        ).toBe(404);
      }
    }
  });

  test('AC-4: anonymous valid and hostile responses expose no credential or identity state', async ({
    request,
  }) => {
    const valid = await request.get(`/d/${FIGURES_TOKEN}`);
    expect(valid.status()).toBe(200);
    const validBody = await valid.text();
    expect(validBody.includes(contentMarker)).toBe(true);

    const hostile = await request.get(`/d/${HOSTILE_TRAVERSAL}`);
    expect(hostile.status()).toBe(404);

    for (const [label, response, body] of [
      ['valid', valid, validBody],
      ['hostile', hostile, await hostile.text()],
    ] as const) {
      for (const [name, value] of Object.entries(response.headers())) {
        const lower = name.toLowerCase();
        expect(
          lower.startsWith('cf-access-'),
          `${label} response reflects CF Access header ${name}`
        ).toBe(false);
        expect(
          lower === 'set-cookie' || lower === 'cookie' || lower === 'authorization',
          `${label} response emits identity state via ${name}`
        ).toBe(false);
        if (lower === 'vary') {
          // The vinext framework emits a routing-key Vary set; it must not
          // carry identity-bearing directives (cache partitioning must not
          // follow credentials).
          expect(
            /cookie|authorization|access|session|token|credential/i.test(value),
            `${label} response Vary carries identity-bearing directives: ${value}`
          ).toBe(false);
        }
      }
      expect(
        body.includes('CF-Access-Client-Id') || body.includes('CF-Access-Client-Secret'),
        `${label} response body carries CF Access header names`
      ).toBe(false);
    }
  });
});
