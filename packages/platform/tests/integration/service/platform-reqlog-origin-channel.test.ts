/**
 * PLATFORM-REQLOG — calibration-gated origin-side article-request log channel.
 *
 * Real-stack proof (no mocks of Hono / Postgres / the origin process) that the
 * origin records every GET /article/:shareToken it actually receives into a
 * run-scoped JSONL channel + stdout records, that the channel is env-gated
 * (default OFF), and that a known /article/ request is reproducible through
 * the channel (calibration).
 *
 * Consumer contract (read, not re-implemented): the channel shape must satisfy
 * packages/web/scripts/verify-share-token-boundary.mjs —
 *   channel A: JSONL lines mentioning the requested `/article/...` path
 *              (its `countArticleLines` + byte-mark windowing + calibration),
 *   channel B: owned-origin stdout records with the same property.
 *
 * Run (from repo root):
 *   PLATFORM_IT=1 DATABASE_URL=postgres://127.0.0.1:5432/holocron_nonprod \
 *     pnpm vitest run packages/platform/tests/integration/service/platform-reqlog-origin-channel.test.ts
 */
import { existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createSql, type Sql } from '../../../src/db/client';
import { notFoundHtml } from '../../../src/http/article';
import { type LiveService, PLATFORM_IT, startLiveService } from './harness';

const itLive = PLATFORM_IT ? it : it.skip;
const DATABASE_URL = process.env.DATABASE_URL ?? 'postgres://127.0.0.1:5432/holocron_nonprod';

const EVIDENCE_DIR = resolve('.tmp/PLATFORM-REQLOG/origin-request-log');
const RUN = crypto.randomUUID().slice(0, 8);
const LOG_PATH = resolve(EVIDENCE_DIR, `run-${RUN}`, 'origin-request-log.jsonl');
const GATE_OFF_LOG_PATH = resolve(EVIDENCE_DIR, `run-${RUN}-gate-off`, 'unused.jsonl');
// Verbatim incumbent golden bytes (same fixture as sprint16-public-article).
const GOLDEN = resolve('packages/platform/tests/fixtures/public-article/convex-era.html');

// Run-unique tokens seeded below are the probe targets (self-contained; the
// globally shared sprint fixtures get reseeded by sibling worktree runs).

/** Verbatim algorithm from packages/web/scripts/verify-share-token-boundary.mjs. */
function countArticleLines(text: string): number {
  return text.split('\n').filter((line) => line.includes('/article/')).length;
}

type ParsedRecord = {
  ts: string;
  pid: number;
  method: string;
  path: string;
  shareToken: string;
  outcome: number;
};

function parseRecords(text: string): ParsedRecord[] {
  return text
    .split('\n')
    .filter((line) => line.trim().length > 0)
    .map((line) => JSON.parse(line) as ParsedRecord);
}

describe('PLATFORM-REQLOG origin request channel', () => {
  let sql: Sql | undefined;
  let service: LiveService | undefined;
  let shareToken = '';
  let unknownToken = '';
  let seedDocumentId = '';
  // Exact golden seed values (sprint16): title/content/category/date/research_type.
  const content =
    '# Public article\n\nA byte-comparable article body with [a link](https://example.com).';

  beforeAll(async () => {
    if (!PLATFORM_IT) return;
    rmSync(resolve(EVIDENCE_DIR, `run-${RUN}`), { recursive: true, force: true });
    rmSync(resolve(EVIDENCE_DIR, `run-${RUN}-gate-off`), { recursive: true, force: true });
    mkdirSync(resolve(EVIDENCE_DIR, `run-${RUN}`), { recursive: true });
    sql = createSql(DATABASE_URL);
    // Run-unique tokens: sibling worktrees share holocron_nonprod, so fixture
    // rows must never collide with (or be deleted by) another run.
    const runSuffix = crypto.randomUUID().slice(0, 8);
    shareToken = `reqlog-public-${runSuffix}`;
    unknownToken = `reqlog-never-${runSuffix}`;
    seedDocumentId = crypto.randomUUID();
    await seedPublicArticleRow();
    // Real origin, real Postgres, channel ON for this run-scoped file.
    service = await startLiveService({
      databaseUrl: DATABASE_URL,
      extraEnv: {
        HOLO_ORIGIN_REQUEST_LOG: '1',
        HOLO_ORIGIN_REQUEST_LOG_PATH: LOG_PATH,
      },
    });
  }, 60_000);

  afterAll(async () => {
    await service?.stop();
    if (sql) {
      await sql`DELETE FROM documents WHERE share_token IN (${shareToken}, ${unknownToken})`;
      await sql.end({ timeout: 5 });
    }
  });

  /**
   * holocron_nonprod is shared across concurrent worktree runs and sibling
   * suites may reset public tables mid-flight; re-assert the fixture row
   * before any test that fetches it so external resets cannot flake this
   * suite (idempotent re-insert of the same run-unique row).
   */
  async function seedPublicArticleRow(): Promise<void> {
    if (!sql) throw new Error('PLATFORM-REQLOG SQL client missing');
    const existing = await sql<{ n: number }[]>`
      SELECT count(*)::int AS n FROM documents WHERE share_token = ${shareToken}
    `;
    if ((existing[0]?.n ?? 0) > 0) return;
    await sql`
      INSERT INTO documents (id, title, content, category, status, date, research_type, is_public, share_token)
      VALUES (${seedDocumentId}::uuid, 'Public article', ${content}, 'gate', 'published', '2026-07-18T12:00:00Z', 'test', true, ${shareToken})
    `;
  }

  itLive('AC-2: records every /article/ request (200 and 404) with required fields', async () => {
    await seedPublicArticleRow();
    expect(service).toBeDefined();
    // Channel was truncated at boot: exactly the requests made below land.
    const res200 = await fetch(`${service?.baseUrl}/article/${shareToken}`);
    expect(res200.status).toBe(200);
    await res200.text();
    const res404 = await fetch(`${service?.baseUrl}/article/${unknownToken}`);
    expect(res404.status).toBe(404);
    await res404.text();

    expect(existsSync(LOG_PATH)).toBe(true);
    const records = parseRecords(readFileSync(LOG_PATH, 'utf8'));
    expect(records).toHaveLength(2);

    const [hit, miss] = records as [ParsedRecord, ParsedRecord];
    // Required contract fields: timestamp, shareToken, outcome, process id.
    expect(Number.isNaN(Date.parse(hit.ts))).toBe(false);
    expect(hit.pid).toBe(service?.pid);
    expect(hit.method).toBe('GET');
    expect(hit.path).toBe(`/article/${shareToken}`);
    expect(hit.shareToken).toBe(shareToken);
    expect(hit.outcome).toBe(200);
    expect(Number.isNaN(Date.parse(miss.ts))).toBe(false);
    expect(miss.pid).toBe(service?.pid);
    expect(miss.path).toBe(`/article/${unknownToken}`);
    expect(miss.shareToken).toBe(unknownToken);
    expect(miss.outcome).toBe(404);
    writeFileSync(
      resolve(EVIDENCE_DIR, `run-${RUN}`, 'records-ac2.jsonl'),
      readFileSync(LOG_PATH, 'utf8')
    );
  });

  itLive(
    'AC-3: calibration — a known /article/ request reproduces through channel A (JSONL) and channel B (stdout)',
    async () => {
      await seedPublicArticleRow();
      expect(service).toBeDefined();
      // Byte marks BEFORE the probe — exactly how the verifier windows both
      // channels (begin() precedes the calibration fetch).
      const mark = statSync(LOG_PATH).size;
      const stdoutMark = service?.stdout.length ?? 0;
      // Known seeded request: the run-unique public row this suite seeded into
      // the real origin database (self-contained; sibling worktrees reseed the
      // shared DB, so the sprint fixtures are not stable probe targets).
      const probe = await fetch(`${service?.baseUrl}/article/${shareToken}`, {
        signal: AbortSignal.timeout(15_000),
      });
      await probe.text();
      expect(probe.status).toBe(200);
      const seenA = countArticleLines(readFileSync(LOG_PATH, 'utf8').slice(mark));
      expect(seenA).toBeGreaterThanOrEqual(1);
      const newRecords = parseRecords(readFileSync(LOG_PATH, 'utf8').slice(mark));
      expect(newRecords.some((r) => r.shareToken === shareToken && r.outcome === 200)).toBe(true);

      // ── Channel B: owned-origin stdout records ──
      // stdout 'data' events drain asynchronously; give the pipe up to 2s to
      // deliver what the child already wrote before the response was sent.
      let seenB = 0;
      for (let waited = 0; waited <= 2000; waited += 100) {
        seenB = countArticleLines((service?.stdout ?? '').slice(stdoutMark));
        if (seenB >= 1) break;
        await new Promise((r) => setTimeout(r, 100));
      }
      expect(
        seenB,
        `stdout tail: ${JSON.stringify((service?.stdout ?? '').slice(-600))}`
      ).toBeGreaterThanOrEqual(1);

      writeFileSync(
        resolve('.tmp/PLATFORM-REQLOG', 'calibration-proof.json'),
        JSON.stringify(
          {
            proof: 'known /article/ request reproduced through the channel (PLATFORM-REQLOG AC-4)',
            consumer:
              'packages/web/scripts/verify-share-token-boundary.mjs openAccountingChannel (channel A algorithm)',
            at: new Date().toISOString(),
            originUrl: service?.baseUrl,
            originPid: service?.pid,
            calibrationRequest: `GET /article/${shareToken} -> ${probe.status}`,
            calibrationTokenProvenance:
              'published row seeded into real Postgres by this suite (beforeAll); see records for outcome 200',
            channelA: {
              kind: `origin request-log (${LOG_PATH})`,
              windowBytesSeen: seenA,
              records: newRecords,
            },
            channelB: {
              kind: 'owned-origin stdout (harness-captured)',
              windowLinesSeen: seenB,
            },
          },
          null,
          2
        )
      );
    }
  );

  itLive('AC-5: gate ON leaves response bytes byte-for-byte unchanged', async () => {
    await seedPublicArticleRow();
    const res = await fetch(`${service?.baseUrl}/article/${shareToken}`);
    expect(res.status).toBe(200);
    const html = await res.text();
    expect(html).toBe(readFileSync(GOLDEN, 'utf8'));

    const miss = await fetch(`${service?.baseUrl}/article/${unknownToken}`);
    expect(miss.status).toBe(404);
    expect(await miss.text()).toBe(notFoundHtml());
  });

  itLive(
    'AC-1a: run-scoped channel — a gated origin run starts its run with a fresh file',
    { timeout: 120_000 },
    async () => {
      await seedPublicArticleRow();
      expect(service).toBeDefined();
      const before = readFileSync(LOG_PATH, 'utf8');
      expect(countArticleLines(before)).toBeGreaterThanOrEqual(1);
      expect(before.includes(shareToken)).toBe(true);

      await service?.stop();
      // Same path, new run: boot must truncate (run-scoped channel).
      const secondRun = await startLiveService({
        databaseUrl: DATABASE_URL,
        extraEnv: {
          HOLO_ORIGIN_REQUEST_LOG: '1',
          HOLO_ORIGIN_REQUEST_LOG_PATH: LOG_PATH,
        },
      });
      try {
        // Probe the never-seeded token: the fresh run file must hold ONLY this
        // 404 record — no residue from the first run (run-scoped truncation).
        const res = await fetch(`${secondRun.baseUrl}/article/${unknownToken}`);
        expect(res.status).toBe(404);
        await res.text();
        const fresh = readFileSync(LOG_PATH, 'utf8');
        const records = parseRecords(fresh);
        expect(records).toHaveLength(1);
        expect(records[0]?.shareToken).toBe(unknownToken);
        expect(records[0]?.outcome).toBe(404);
        expect(records[0]?.pid).toBe(secondRun.pid);
        expect(fresh.includes(shareToken)).toBe(false);
      } finally {
        await secondRun.stop();
      }
    }
  );

  itLive(
    'AC-1b: gate OFF (default) — no channel file, no stdout records, production unchanged',
    { timeout: 120_000 },
    async () => {
      await seedPublicArticleRow();
      const unGated = await startLiveService({
        databaseUrl: DATABASE_URL,
        extraEnv: {
          // Gate explicitly off while a path is still configured: the gate wins.
          HOLO_ORIGIN_REQUEST_LOG: '0',
          HOLO_ORIGIN_REQUEST_LOG_PATH: GATE_OFF_LOG_PATH,
        },
      });
      try {
        const res = await fetch(`${unGated.baseUrl}/article/${shareToken}`);
        expect(res.status).toBe(200);
        const html = await res.text();
        expect(html.length).toBeGreaterThan(0);
        const miss = await fetch(`${unGated.baseUrl}/article/${unknownToken}`);
        expect(miss.status).toBe(404);
        await miss.text();

        expect(existsSync(GATE_OFF_LOG_PATH)).toBe(false);
        expect(countArticleLines(unGated.stdout)).toBe(0);
      } finally {
        await unGated.stop();
      }
    }
  );
});
