/**
 * Sprint 16 public article gate: real Postgres, filesystem blob, and Hono HTTP.
 * Run with PLATFORM_IT=1 against holocron_nonprod.
 */
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { BlobStore } from '../../../src/blob/store';
import { createSql, type Sql } from '../../../src/db/client';
import { type ArticleDoc, notFoundHtml } from '../../../src/http/article';
import { type LiveService, PLATFORM_IT, startLiveService } from './harness';

const itLive = PLATFORM_IT ? it : it.skip;
const DATABASE_URL = process.env.DATABASE_URL ?? 'postgres://127.0.0.1:5432/holocron_nonprod';
const EVIDENCE_DIR = resolve('.tmp/sprint-16-public-article');
const BLOB_ROOT = resolve(EVIDENCE_DIR, 'blobs');
const GOLDEN = resolve('packages/platform/tests/fixtures/public-article/convex-era.html');

function sha256(bytes: Buffer): string {
  return createHash('sha256').update(bytes).digest('hex');
}

describe('Sprint 16 public article', () => {
  let sql: Sql | undefined;
  let service: LiveService | undefined;
  let shareToken = '';
  let privateToken = '';
  let fileObjectId = '';
  let blobHash = '';
  let assetBody = '';
  const content =
    '# Public article\n\nA byte-comparable article body with [a link](https://example.com).';

  beforeAll(async () => {
    if (!PLATFORM_IT) return;
    mkdirSync(EVIDENCE_DIR, { recursive: true });
    rmSync(BLOB_ROOT, { recursive: true, force: true });
    sql = createSql(DATABASE_URL);
    // Run-unique tokens + asset bytes: sibling worktrees share holocron_nonprod, so
    // fixture rows must never collide with (or be deleted by) another run.
    const runSuffix = crypto.randomUUID().slice(0, 8);
    shareToken = `sprint16-public-article-${runSuffix}`;
    privateToken = `sprint16-private-article-${runSuffix}`;
    const documentId = crypto.randomUUID();
    const privateId = crypto.randomUUID();
    const bytes = Buffer.from(`sprint-16-public-asset ${shareToken}`);
    assetBody = bytes.toString('utf8');
    blobHash = sha256(bytes);
    const blob = new BlobStore(BLOB_ROOT);
    await blob.put(bytes, { filename: 'asset.txt' });
    const file = await sql<{ id: string }[]>`
      INSERT INTO file_objects (content_hash, mime_type, byte_size, storage_path, original_name)
      VALUES (${blobHash}, 'text/plain', ${bytes.length}, ${blob.resolvePath(blobHash)}, 'asset.txt')
      RETURNING id
    `;
    fileObjectId = file[0]?.id ?? '';
    await sql`
      INSERT INTO documents (id, title, content, category, status, date, research_type, is_public, share_token)
      VALUES (${documentId}::uuid, 'Public article', ${content}, 'gate', 'published', '2026-07-18T12:00:00Z', 'test', true, ${shareToken}),
             (${privateId}::uuid, 'Private article', ${content}, 'gate', 'draft', '2026-07-18T12:00:00Z', 'test', false, ${privateToken})
    `;
    await sql`
      INSERT INTO document_assets (document_id, file_object_id)
      VALUES (${documentId}, ${fileObjectId})
    `;
    service = await startLiveService({
      databaseUrl: DATABASE_URL,
      extraEnv: { HOLO_BLOB_ROOT: BLOB_ROOT },
    });
  }, 30_000);

  afterAll(async () => {
    await service?.stop();
    if (sql) {
      // Exact-token cleanup only: a LIKE-based sweep would delete rows a concurrent
      // run of this suite in another worktree still depends on.
      await sql`DELETE FROM document_assets WHERE document_id IN (SELECT id::text FROM documents WHERE share_token IN (${shareToken}, ${privateToken}))`;
      await sql`DELETE FROM documents WHERE share_token IN (${shareToken}, ${privateToken})`;
      await sql`DELETE FROM file_objects WHERE content_hash = ${blobHash}`;
      await sql.end({ timeout: 5 });
    }
  });

  it('refuses skip-to-green without PLATFORM_IT=1', () => {
    if (PLATFORM_IT) {
      expect(DATABASE_URL).toContain('holocron_nonprod');
      return;
    }
    throw new Error('set PLATFORM_IT=1 to run this live article suite — refusing skip-to-green');
  });

  itLive('returns byte-comparable public HTML and preserves the compatibility path', async () => {
    const response = await fetch(`${service?.baseUrl}/article/${shareToken}`);
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toContain('text/html');
    const html = await response.text();
    expect(html).toBe(readFileSync(GOLDEN, 'utf8'));
    expect(html).toContain('<title>Public article</title>');
  });

  itLive('returns 404 for private and unknown share tokens', async () => {
    expect((await fetch(`${service?.baseUrl}/article/${privateToken}`)).status).toBe(404);
    expect((await fetch(`${service?.baseUrl}/article/never-public`)).status).toBe(404);
  });

  // ── PLAT-003: content-negotiated public article route ──────────────────────
  // These tests must run BEFORE the asset test below, which flips is_public off.

  itLive(
    'PLAT-003 AC-1: Accept application/json returns 200 JSON with the exact stored raw Markdown',
    async () => {
      const response = await fetch(`${service?.baseUrl}/article/${shareToken}`, {
        headers: { Accept: 'application/json' },
      });
      expect(response.status).toBe(200);
      expect((response.headers.get('content-type') ?? '').startsWith('application/json')).toBe(
        true
      );
      const rawBody = await response.text();
      expect(rawBody).not.toContain('<!DOCTYPE html>');
      const article = JSON.parse(rawBody) as ArticleDoc;
      expect(article.title).toBe('Public article');
      expect(article.content).toBe(content);
      // The content must come from the stored document row, not a static response.
      if (!sql) throw new Error('Sprint 16 SQL client missing');
      const rows = await sql<{ content: string | null }[]>`
      SELECT content FROM documents WHERE share_token = ${shareToken} LIMIT 1
    `;
      expect(article.content).toBe(rows[0]?.content);
    }
  );

  itLive(
    'RFC 9110 specificity: Accept application/json, text/* returns JSON ArticleDoc',
    async () => {
      const response = await fetch(`${service?.baseUrl}/article/${shareToken}`, {
        headers: { Accept: 'application/json, text/*' },
      });
      expect(response.status).toBe(200);
      const contentType = response.headers.get('content-type') ?? '';
      expect(contentType.startsWith('application/json')).toBe(true);
      const rawBody = await response.text();
      expect(rawBody).not.toContain('<!DOCTYPE html>');
      const article = JSON.parse(rawBody) as ArticleDoc;
      expect(article.content).toBe(content);
      if (!sql) throw new Error('Sprint 16 SQL client missing');
      const rows = await sql<{ content: string | null }[]>`
      SELECT content FROM documents WHERE share_token = ${shareToken} LIMIT 1
    `;
      expect(article.content).toBe(rows[0]?.content);
    }
  );

  itLive(
    'PLAT-003 AC-2: no-Accept and text/html requests keep the incumbent HTML bytes byte-identical',
    async () => {
      const golden = readFileSync(GOLDEN);
      const goldenSha256 = sha256(golden);
      const goldenByteLength = golden.length;
      let htmlStatus200Count = 0;
      let htmlContentTypeMatchCount = 0;
      let doctypeExactMatchCount = 0;
      let htmlBodyNonemptyCount = 0;
      let htmlBodyByteLengthMatchCount = 0;
      let htmlBodySha256MatchCount = 0;
      let jsonContentTypeCount = 0;
      let jsonShapedBodyCount = 0;
      for (const headers of [{}, { Accept: 'text/html' }]) {
        const response = await fetch(`${service?.baseUrl}/article/${shareToken}`, { headers });
        if (response.status === 200) htmlStatus200Count += 1;
        if ((response.headers.get('content-type') ?? '').startsWith('text/html')) {
          htmlContentTypeMatchCount += 1;
        }
        if ((response.headers.get('content-type') ?? '').startsWith('application/json')) {
          jsonContentTypeCount += 1;
        }
        const body = Buffer.from(await response.arrayBuffer());
        if (body.length > 0) htmlBodyNonemptyCount += 1;
        if ((body.toString('utf8').split('\n')[0] ?? '') === '<!DOCTYPE html>') {
          doctypeExactMatchCount += 1;
        }
        if (body.subarray(0, 1).toString('utf8') === '{') jsonShapedBodyCount += 1;
        if (body.length === goldenByteLength) htmlBodyByteLengthMatchCount += 1;
        if (sha256(body) === goldenSha256) htmlBodySha256MatchCount += 1;
      }
      expect(htmlStatus200Count).toBe(2);
      expect(htmlContentTypeMatchCount).toBe(2);
      expect(doctypeExactMatchCount).toBe(2);
      expect(htmlBodyNonemptyCount).toBe(2);
      expect(htmlBodyByteLengthMatchCount).toBe(2);
      expect(htmlBodySha256MatchCount).toBe(2);
      expect(jsonContentTypeCount).toBe(0);
      expect(jsonShapedBodyCount).toBe(0);
    }
  );

  itLive(
    'PLAT-003 AC-3: private and unknown tokens return real 404s with representation-appropriate bodies',
    async () => {
      const cases = [
        { label: 'private-json', token: privateToken, accept: 'application/json' },
        { label: 'unknown-json', token: 'never-public', accept: 'application/json' },
        { label: 'private-html', token: privateToken, accept: 'text/html' },
        { label: 'unknown-html', token: 'never-public', accept: 'text/html' },
      ];
      for (const testCase of cases) {
        const response = await fetch(`${service?.baseUrl}/article/${testCase.token}`, {
          headers: { Accept: testCase.accept },
        });
        expect(response.status, testCase.label).toBe(404);
        const body = await response.text();
        expect(body.length, testCase.label).toBeGreaterThan(0);
        if (testCase.accept === 'application/json') {
          expect(
            (response.headers.get('content-type') ?? '').startsWith('application/json'),
            testCase.label
          ).toBe(true);
          const parsed = JSON.parse(body) as { error?: string };
          expect(parsed.error, testCase.label).toBe('not_found');
        } else {
          expect(
            (response.headers.get('content-type') ?? '').startsWith('text/html'),
            testCase.label
          ).toBe(true);
          expect(body, testCase.label).toBe(notFoundHtml());
        }
      }
    }
  );

  itLive(
    'PLAT-003 AC-4: anonymous JSON and HTML requests succeed with no Set-Cookie and no Vary: Cookie',
    async () => {
      let anonymousSuccessCount = 0;
      let anonymousResponseNonemptyCount = 0;
      let setCookieHeaderCount = 0;
      let varyCookieHeaderCount = 0;
      const bodies: string[] = [];
      // No Authorization, Cookie, or API-key header is attached to either request.
      for (const accept of ['application/json', 'text/html'] as const) {
        const response = await fetch(`${service?.baseUrl}/article/${shareToken}`, {
          headers: { Accept: accept },
        });
        const body = await response.text();
        bodies.push(body);
        if (response.status === 200) anonymousSuccessCount += 1;
        if (body.length > 0) anonymousResponseNonemptyCount += 1;
        if (response.headers.get('set-cookie')) setCookieHeaderCount += 1;
        if ((response.headers.get('vary') ?? '').toLowerCase().includes('cookie')) {
          varyCookieHeaderCount += 1;
        }
      }
      expect(anonymousSuccessCount).toBe(2);
      expect(setCookieHeaderCount).toBe(0);
      expect(varyCookieHeaderCount).toBe(0);
      expect(anonymousResponseNonemptyCount).toBe(2);
      const article = JSON.parse(bodies[0] ?? '') as ArticleDoc;
      expect(article.title).toBe('Public article');
      expect((bodies[1] ?? '').startsWith('<!DOCTYPE html>')).toBe(true);
    }
  );

  itLive('serves linked assets only through the public article capability', async () => {
    const response = await fetch(
      `${service?.baseUrl}/article/${shareToken}/assets/${fileObjectId}`
    );
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toContain('text/plain');
    expect(await response.text()).toBe(assetBody);
    expect(
      (await fetch(`${service?.baseUrl}/article/${privateToken}/assets/${fileObjectId}`)).status
    ).toBe(404);
    if (!sql) throw new Error('Sprint 16 SQL client missing');
    await sql`UPDATE documents SET is_public = false WHERE share_token = ${shareToken}`;
    expect((await fetch(`${service?.baseUrl}/article/${shareToken}`)).status).toBe(404);
    expect(
      (await fetch(`${service?.baseUrl}/article/${shareToken}/assets/${fileObjectId}`)).status
    ).toBe(404);
  });
});
