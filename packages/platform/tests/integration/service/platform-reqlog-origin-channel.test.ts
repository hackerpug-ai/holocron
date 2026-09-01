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
import { deflateSync } from 'node:zlib';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { upsertFileObject } from '../../../src/blob/file-objects';
import { BlobStore, defaultBlobRoot } from '../../../src/blob/store';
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
  kind?: string;
  ts: string;
  pid: number;
  method: string;
  path: string;
  shareToken: string;
  outcome: number;
  fileObjectId?: string;
};

function parseRecords(text: string): ParsedRecord[] {
  return text
    .split('\n')
    .filter((line) => line.trim().length > 0)
    .map((line) => JSON.parse(line) as ParsedRecord);
}

// ── FIX-ASSET-REQLOG fixture helpers (real served asset bytes) ──────────────

/** CRC-32 (ISO 3309) table for PNG chunk trailers. */
const PNG_CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function pngCrc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (const byte of buf) c = PNG_CRC_TABLE[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Buffer): Buffer {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(pngCrc32(body), 0);
  return Buffer.concat([length, body, crc]);
}

/**
 * Minimal valid 1x1 truecolor PNG. The RGB triple salts the bytes per run so
 * the blob content hash (and therefore the file_objects row) stays unique to
 * this run — sibling worktree runs share holocron_nonprod and the blob root.
 */
function tinyPng(rgb: [number, number, number]): Buffer {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(1, 0); // width
  ihdr.writeUInt32BE(1, 4); // height
  ihdr.writeUInt8(8, 8); // bit depth
  ihdr.writeUInt8(2, 9); // color type: truecolor
  const raw = Buffer.from([0, rgb[0], rgb[1], rgb[2]]); // filter 0 + one pixel
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', deflateSync(raw)),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

describe('PLATFORM-REQLOG origin request channel', () => {
  let sql: Sql | undefined;
  let service: LiveService | undefined;
  let shareToken = '';
  let unknownToken = '';
  let seedDocumentId = '';
  // FIX-ASSET-REQLOG: run-unique real asset served by the origin's own asset route.
  let assetFileObjectId = '';
  let assetContentHash = '';
  let assetBytes: Buffer | undefined;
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
      // Remove ONLY this run's own rows (holocron_nonprod is shared across
      // sibling worktree runs — never touch shared fixtures).
      await sql`DELETE FROM document_assets WHERE document_id = ${seedDocumentId}`;
      await sql`DELETE FROM documents WHERE share_token IN (${shareToken}, ${unknownToken})`;
      if (assetFileObjectId !== '') {
        await sql`DELETE FROM file_objects WHERE id = ${assetFileObjectId}`;
        // Blob GC mirrors seed-e2e: drop the run-unique blob only when no
        // file_objects row still references its content hash.
        if (assetContentHash !== '') {
          const stillReferenced =
            await sql`SELECT 1 FROM file_objects WHERE content_hash = ${assetContentHash} LIMIT 1`;
          if (stillReferenced.length === 0) {
            new BlobStore(defaultBlobRoot()).delete(assetContentHash);
          }
        }
      }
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

  /**
   * FIX-ASSET-REQLOG fixture: attach one run-unique real PNG to this run's
   * public article row (blob → file_objects → document_assets) so the origin's
   * own asset route serves it. Run-unique bytes keep the content hash (and so
   * the file_objects row + blob) collision-free with sibling worktree runs.
   */
  async function seedArticleAsset(): Promise<void> {
    if (!sql) throw new Error('PLATFORM-REQLOG SQL client missing');
    if (assetBytes) return;
    const salt = Buffer.from(crypto.randomUUID().replaceAll('-', ''), 'hex');
    assetBytes = tinyPng([salt[0] ?? 1, salt[1] ?? 2, salt[2] ?? 3]);
    const blobStore = new BlobStore(defaultBlobRoot());
    const put = await blobStore.put(assetBytes, { filename: `platform-reqlog-${RUN}.png` });
    expect(put.mimeType).toBe('image/png');
    const fileObject = await upsertFileObject(sql, {
      contentHash: put.sha256,
      mimeType: put.mimeType,
      byteSize: put.byteLength,
      storagePath: put.relativePath,
      originalName: `platform-reqlog-${RUN}.png`,
      metadata: { producers: ['platform-reqlog'], sourceRefs: [`platform-reqlog:${RUN}`] },
    });
    assetFileObjectId = fileObject.id;
    assetContentHash = put.sha256;
    await sql`
      INSERT INTO document_assets (document_id, file_object_id)
      VALUES (${seedDocumentId}, ${assetFileObjectId})
      ON CONFLICT (document_id, file_object_id) DO NOTHING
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
    expect(hit.kind).toBe('article');
    expect(hit.path).toBe(`/article/${shareToken}`);
    expect(hit.shareToken).toBe(shareToken);
    expect(hit.outcome).toBe(200);
    expect(Number.isNaN(Date.parse(miss.ts))).toBe(false);
    expect(miss.pid).toBe(service?.pid);
    expect(miss.kind).toBe('article');
    expect(miss.path).toBe(`/article/${unknownToken}`);
    expect(miss.shareToken).toBe(unknownToken);
    expect(miss.outcome).toBe(404);
    writeFileSync(
      resolve(EVIDENCE_DIR, `run-${RUN}`, 'records-ac2.jsonl'),
      readFileSync(LOG_PATH, 'utf8')
    );
  });

  itLive(
    'FIX-ASSET-REQLOG: asset requests are recorded with kind:"asset" (200 + 404) and stay visible to the verifier channel',
    async () => {
      await seedPublicArticleRow();
      await seedArticleAsset();
      expect(service).toBeDefined();
      // Byte marks BEFORE the probes — exactly how the verifier windows both
      // channels (begin() precedes the fetch).
      const mark = statSync(LOG_PATH).size;
      const stdoutMark = service?.stdout.length ?? 0;

      // The real origin asset route over a really attached file object.
      const ok = await fetch(
        `${service?.baseUrl}/article/${shareToken}/assets/${assetFileObjectId}`,
        { signal: AbortSignal.timeout(15_000) }
      );
      expect(ok.status).toBe(200);
      expect(ok.headers.get('content-type')).toBe('image/png');
      const served = Buffer.from(await ok.arrayBuffer());
      expect(served.equals(assetBytes)).toBe(true);

      // Asset miss inside a real article scope: recorded as outcome 404.
      const missing = await fetch(
        `${service?.baseUrl}/article/${shareToken}/assets/${crypto.randomUUID()}`,
        { signal: AbortSignal.timeout(15_000) }
      );
      expect(missing.status).toBe(404);
      await missing.text();

      // Channel A window: exactly the two asset requests above.
      const records = parseRecords(readFileSync(LOG_PATH, 'utf8').slice(mark));
      expect(
        records,
        `asset window records: ${readFileSync(LOG_PATH, 'utf8').slice(mark)}`
      ).toHaveLength(2);
      const [hit, miss] = records as [ParsedRecord, ParsedRecord];
      for (const record of records) {
        expect(record.kind).toBe('asset');
        expect(record.pid).toBe(service?.pid);
        expect(record.method).toBe('GET');
        expect(record.shareToken).toBe(shareToken);
        expect(record.path.startsWith(`/article/${shareToken}/assets/`)).toBe(true);
      }
      expect(hit.outcome).toBe(200);
      expect(hit.fileObjectId).toBe(assetFileObjectId);
      expect(miss.outcome).toBe(404);
      expect(miss.fileObjectId).not.toBe(assetFileObjectId);

      // Verifier channel contract (verify-share-token-boundary.mjs): every
      // JSONL line mentions the requested /article/... path, so
      // countArticleLines() byte-mark windowing still counts asset lines — and
      // kind:"asset" (vs "article") is what distinguishes them in a window.
      expect(countArticleLines(readFileSync(LOG_PATH, 'utf8').slice(mark))).toBe(2);

      // Channel B: owned-origin stdout mirror carries the same asset records.
      let seenB = 0;
      for (let waited = 0; waited <= 2000; waited += 100) {
        seenB = countArticleLines((service?.stdout ?? '').slice(stdoutMark));
        if (seenB >= 2) break;
        await new Promise((r) => setTimeout(r, 100));
      }
      expect(
        seenB,
        `stdout tail: ${JSON.stringify((service?.stdout ?? '').slice(-600))}`
      ).toBeGreaterThanOrEqual(2);

      writeFileSync(
        resolve(EVIDENCE_DIR, `run-${RUN}`, 'records-asset.jsonl'),
        readFileSync(LOG_PATH, 'utf8').slice(mark)
      );
      writeFileSync(
        resolve(EVIDENCE_DIR, `run-${RUN}`, 'asset-record-proof.json'),
        JSON.stringify(
          {
            proof:
              'asset requests reproduce through the channel with kind:"asset" (FIX-ASSET-REQLOG)',
            consumer: 'packages/web/scripts/verify-share-token-boundary.mjs openAccountingChannel',
            at: new Date().toISOString(),
            originUrl: service?.baseUrl,
            originPid: service?.pid,
            requests: [
              `GET /article/${shareToken}/assets/${assetFileObjectId} -> 200 (image/png, ${served.length} bytes)`,
              'GET /article/<token>/assets/<unknown-file-object> -> 404',
            ],
            channelA: { kind: `origin request-log (${LOG_PATH})`, windowRecords: records },
            channelB: { kind: 'owned-origin stdout (harness-captured)', windowLinesSeen: seenB },
            accountingNote:
              'Asset record paths are the verbatim request paths (/article/<token>/assets/<id>), so the verifier countArticleLines() byte-mark window still counts them; kind:"asset" distinguishes them from article records. The verifier fetches page HTML only, so its zero-windows (never-minted / traversal / grammar-rejected) contain no origin traffic at all and remain honestly zero.',
          },
          null,
          2
        )
      );
    }
  );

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
      expect(
        newRecords.some(
          (r) => r.kind === 'article' && r.shareToken === shareToken && r.outcome === 200
        )
      ).toBe(true);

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
