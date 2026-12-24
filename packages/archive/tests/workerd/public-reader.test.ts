import { env, SELF } from 'cloudflare:test';
import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';

declare global {
  namespace Cloudflare {
    interface Env {
      readonly READER: Fetcher;
      readonly DOOR_MODE: string;
    }
  }
}

const CREATED = '2026-11-01T12:30:00.123Z';
const ORIGIN = 'https://archive.test';
const DOCUMENT_MISS = '{"error":"not_found","message":"article not found"}';
const FIGURE_MISS = '{"error":"not_found","message":"article asset not found"}';

async function share(token: string = `mcp-${crypto.randomUUID()}`) {
  const id = crypto.randomUUID();
  await env.DB.prepare(
    'INSERT INTO documents (id, created_at, share_token, is_public) VALUES (?, ?, ?, 1)'
  )
    .bind(id, CREATED, token)
    .run();
  return { id, url: `${ORIGIN}/article/${token}` };
}

async function attach(
  doc: Awaited<ReturnType<typeof share>>,
  key: string | null,
  mime: string | null = null,
  hash: string = crypto.randomUUID()
) {
  const id = crypto.randomUUID();
  await env.DB.batch([
    env.DB.prepare(
      'INSERT INTO file_objects (id, content_hash, r2_key, mime_type, created_at) VALUES (?, ?, ?, ?, ?)'
    ).bind(id, hash, key, mime, CREATED),
    env.DB.prepare(
      'INSERT INTO document_assets (document_id, file_object_id, created_at) VALUES (?, ?, ?)'
    ).bind(doc.id, id, CREATED),
  ]);
  return { id, url: `${doc.url}/assets/${id}` };
}

async function expectError(url: string, status: number, body: string) {
  const response = await env.READER.fetch(url);
  expect(response.status).toBe(status);
  expect(response.headers.get('cache-control')).toBe('no-store');
  expect(await response.text()).toBe(body);
}

describe('LOC-001 PublicReader service binding', () => {
  it('AC-1 projects only ArticleDoc fields, normalizes dates and omits empty values', async () => {
    const doc = await share();
    await env.DB.prepare(
      `UPDATE documents SET title = ?, content = ?, category = ?, date = ?, research_type = ?,
          published_at = ?, updated_at = ?, writer_client_id = ? WHERE id = ?`
    )
      .bind(
        'Notes',
        'The text',
        'Research',
        '2026-11-01',
        'essay',
        '2026-11-02T01:00:00+01:00',
        '2026-11-03T12:00:00Z',
        'internal',
        doc.id
      )
      .run();
    const response = await env.READER.fetch(doc.url);
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toContain('application/json');
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(await response.json()).toEqual({
      title: 'Notes',
      content: 'The text',
      category: 'Research',
      date: '2026-11-01',
      researchType: 'essay',
      createdAt: Date.parse(CREATED),
      publishedAt: '2026-11-02T00:00:00.000Z',
      updatedAt: '2026-11-03T12:00:00.000Z',
    });

    const sparse = await share(crypto.randomUUID());
    await env.DB.prepare("UPDATE documents SET date = '', research_type = '' WHERE id = ?")
      .bind(sparse.id)
      .run();
    expect(await (await env.READER.fetch(sparse.url)).json()).toEqual({
      title: '',
      content: '',
      category: '',
      createdAt: Date.parse(CREATED),
    });
  });

  it('AC-2 streams a 24 MiB figure matching the catalog SHA-256 and actual R2 length', async () => {
    const doc = await share(`share-${crypto.randomUUID()}`);
    const key = crypto.randomUUID();
    const size = 24 * 1024 * 1024;
    const { readable, writable } = new FixedLengthStream(size);
    const source = createHash('sha256');
    const stored = env.FILES.put(key, readable);
    const writer = writable.getWriter();
    for (let index = 0; index < 24; index++) {
      const chunk = new Uint8Array(1024 * 1024).fill(index);
      source.update(chunk);
      await writer.write(chunk);
    }
    await writer.close();
    await stored;
    const sha256 = source.digest('hex');
    const figure = await attach(doc, key, 'image/png', sha256);
    const response = await env.READER.fetch(figure.url);
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(response.headers.get('content-type')).toBe('image/png');
    expect(response.headers.get('content-length')).toBe(String(size));
    const received = createHash('sha256');
    const reader = response.body?.getReader();
    if (!reader) throw new Error('Expected a figure stream');
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      received.update(value);
    }
    expect(received.digest('hex')).toBe(sha256);
  });

  it('AC-3 rechecks visibility on every read and makes all misses indistinguishable', async () => {
    const doc = await share();
    const key = crypto.randomUUID();
    const figure = await attach(doc, key, 'text/plain');
    await env.FILES.put(key, 'figure');
    expect((await env.READER.fetch(doc.url)).status).toBe(200);
    expect(await (await env.READER.fetch(figure.url)).text()).toBe('figure');

    const malformed = await share('invalid%ZZ');
    const invalidFigure = await attach(malformed, key);
    await expectError(malformed.url, 404, DOCUMENT_MISS);
    await expectError(invalidFigure.url, 404, FIGURE_MISS);

    const other = await share();
    await expectError(`${other.url}/assets/${figure.id}`, 404, FIGURE_MISS);
    await env.DB.prepare('UPDATE documents SET is_public = 0 WHERE id = ?').bind(doc.id).run();
    await expectError(doc.url, 404, DOCUMENT_MISS);
    await expectError(figure.url, 404, FIGURE_MISS);
    await env.DB.prepare('UPDATE documents SET share_token = NULL WHERE id = ?').bind(doc.id).run();
    for (const url of [
      doc.url,
      `${ORIGIN}/article/${crypto.randomUUID()}`,
      `${ORIGIN}/article/%ZZ`,
    ]) {
      await expectError(url, 404, DOCUMENT_MISS);
      await expectError(`${url}/assets/${figure.id}`, 404, FIGURE_MISS);
    }
  });

  it('AC-4 distinguishes missing figure bytes from a failed bucket operation', async () => {
    const doc = await share();
    const missing = '{"error":"figure_bytes_missing"}';
    await expectError((await attach(doc, null)).url, 500, missing);
    await expectError((await attach(doc, crypto.randomUUID())).url, 500, missing);
    const emptyKey = crypto.randomUUID();
    await env.FILES.put(emptyKey, new Uint8Array());
    await expectError((await attach(doc, emptyKey)).url, 500, missing);
    const orphan = await attach(doc, null);
    await env.DB.prepare('DELETE FROM file_objects WHERE id = ?').bind(orphan.id).run();
    await expectError(orphan.url, 500, missing);
    // R2 rejects keys longer than 1024 bytes.
    const bad = await attach(doc, 'x'.repeat(1025));
    await expectError(bad.url, 503, '{"error":"archive_unavailable"}');
  });

  it('AC-4 reports a D1 failure for both routes and recovers after repair', async () => {
    const doc = await share();
    const key = crypto.randomUUID();
    const figure = await attach(doc, key);
    await env.FILES.put(key, 'back online', { httpMetadata: { contentType: 'text/plain' } });
    await env.DB.exec('ALTER TABLE documents RENAME TO offline_documents');
    try {
      for (const url of [doc.url, figure.url]) {
        await expectError(url, 503, '{"error":"archive_unavailable"}');
      }
    } finally {
      await env.DB.exec('ALTER TABLE offline_documents RENAME TO documents');
    }
    expect((await env.READER.fetch(doc.url)).status).toBe(200);
    const response = await env.READER.fetch(figure.url);
    expect(response.headers.get('content-type')).toBe('text/plain');
    expect(await response.text()).toBe('back online');
  });

  it('AC-5 keeps the public address closed and leaves read-only storage alone', async () => {
    expect(env.DOOR_MODE).toBe('read-only');
    const doc = await share('share-reader-example');
    const key = crypto.randomUUID();
    const figure = await attach(doc, key);
    await env.FILES.put(key, 'payload');
    for (const path of [doc.url, figure.url, `${ORIGIN}/other`]) {
      const response = await SELF.fetch(path);
      expect(response.status).toBe(404);
      expect(await response.text()).toBe('not_found');
    }
    await env.DB.prepare(
      `INSERT INTO embedding_jobs (id, documentId, embeddingSpaceRevision, createdAt)
        VALUES (?, ?, 'unassigned', ?)`
    )
      .bind(crypto.randomUUID(), doc.id, CREATED)
      .run();
    const before = await storageState();
    expect((await env.READER.fetch(doc.url)).status).toBe(200);
    const response = await env.READER.fetch(figure.url);
    expect(response.headers.get('content-type')).toBe('application/octet-stream');
    expect(await response.bytes()).toEqual(new TextEncoder().encode('payload'));
    expect(await storageState()).toEqual(before);
    expect((await SELF.fetch(`${ORIGIN}/mcp`, { method: 'POST' })).status).toBe(401);
  });

  it('AC-5 rejects other methods and paths on the binding', async () => {
    const doc = await share();
    for (const method of ['HEAD', 'POST', 'DELETE']) {
      expect((await env.READER.fetch(doc.url, { method })).status).toBe(405);
    }
    for (const path of [`${doc.url}/extra`, `${ORIGIN}/mcp`]) {
      expect((await env.READER.fetch(path)).status).toBe(404);
    }
  });
});

async function storageState() {
  // Local D1 advances SQLite total_changes() even on SELECT. Compare application
  // rows directly, hashing the snapshot so failure diffs cannot print share tokens.
  const tables = await env.DB.batch([
    env.DB.prepare('SELECT * FROM documents ORDER BY id'),
    env.DB.prepare('SELECT * FROM document_assets ORDER BY document_id, file_object_id'),
    env.DB.prepare('SELECT * FROM file_objects ORDER BY id'),
    env.DB.prepare('SELECT * FROM embedding_jobs ORDER BY id'),
  ]);
  return {
    rows: tables.map(({ results }) =>
      createHash('sha256').update(JSON.stringify(results)).digest('hex')
    ),
    objects: (await env.FILES.list()).objects.map(({ key, version }) => [key, version]),
  };
}
