/** LNW-001 — creation writers through the local MCP door, including edits and revocation. */
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import type { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { expect, it } from 'vitest';
import { WRITER_NOT_RECORDED } from '../../src/door/tools/documents';
import { connectClient, createLocalArchive, startDoor } from '../harness/door-harness';
import { holo } from '../harness/holo-cli';

const BEFORE_SPLIT = '00000000-0000-4000-8000-000000000001';
const WRITERS = ['fulcrum', 'laptop'] as const;

function seedBeforeSplit(persistTo: string) {
  // q-libw-surface-policy-insert grants a written exception for this one local
  // row and the writer proof's product targets. Every door creation records a key.
  const sql = `INSERT INTO documents (id, title, content, category, research_type, status, created_at, writer_client_id)
    VALUES ('${BEFORE_SPLIT}', 'Old notes', 'Original', 'history', 'report', 'archived', '2020-01-01T00:00:00.000Z', NULL)`;
  execFileSync(
    'pnpm',
    [
      'exec',
      'wrangler',
      'd1',
      'execute',
      'DB',
      '--local',
      '--persist-to',
      persistTo,
      '--command',
      sql,
    ],
    {
      cwd: path.resolve(import.meta.dirname, '../..'),
      timeout: 60_000,
    }
  );
}

function issue(persistTo: string, name: string, scopes: string): string {
  const issued = holo(['clients', 'issue', name, '--scopes', scopes, '--local'], { persistTo });
  expect(issued.status, `issue ${name}`).toBe(0);
  const secret = /^secret: (holo_\S+)$/m.exec(issued.stdout)?.[1];
  if (!secret) throw new Error(`No key issued for ${name}`);
  return secret;
}

// Match the door lane's single retry for a dropped local connection. A tool
// refusal is an answer and must reach the assertion unchanged.
async function onReset<T>(send: () => Promise<T>): Promise<T> {
  try {
    return await send();
  } catch (error) {
    const code = (error as { cause?: { code?: string } }).cause?.code;
    if (
      !(error instanceof Error && /^(fetch failed|socket hang up)$/i.test(error.message)) &&
      !['ECONNRESET', 'ECONNREFUSED', 'ECONNABORTED', 'ETIMEDOUT'].includes(code ?? '')
    ) {
      throw error;
    }
    return send();
  }
}

async function call(client: Client, name: string, args: Record<string, unknown>) {
  const result = await onReset(() => client.callTool({ name, arguments: args }));
  expect(result.isError, name).not.toBe(true);
  const content = result.structuredContent;
  if (!content) throw new Error(`${name} did not return structured content`);
  return content as Record<string, unknown>;
}

type Page = {
  documents: { id: string; writer: string }[];
  facets: { writer: string[] };
  totalCount: number;
  hasMore: boolean;
  nextCursor: string | null;
};

async function list(client: Client, args: Record<string, unknown> = {}) {
  return (await call(client, 'list_documents', args)) as Page;
}

async function checkRows(client: Client, expected: [unknown, string][]) {
  const page = await list(client);
  expect(page.totalCount).toBe(expected.length);
  expect(page.documents.map(({ id, writer }) => [id, writer])).toEqual(expected);
  for (const row of page.documents) {
    const read = await call(client, 'get_document', { documentId: row.id });
    expect(row).toEqual({
      id: read.documentId,
      title: read.title,
      content: read.content,
      status: read.status,
      isPublic: read.isPublic,
      date: read.date,
      category: read.category,
      researchType: read.researchType,
      createdAt: read.createdAt,
      writer: read.writer,
    });
  }
  return page;
}

async function checkFilter(client: Client, filters: Record<string, unknown>, ids: unknown[]) {
  const page = await list(client, { filters });
  expect(
    page.documents.map((row) => row.id),
    JSON.stringify(filters)
  ).toEqual(ids);
  expect(page.totalCount).toBe(ids.length);
  expect(page.hasMore).toBe(false);
  expect(page.nextCursor).toBeNull();
  expect(page.facets.writer).toEqual(WRITERS);
}

it('LNW-001 lists and filters creation writers across pages, edits and revocation', async () => {
  const archive = await createLocalArchive();
  const { persistTo } = archive;
  const clients: Client[] = [];
  let door: Awaited<ReturnType<typeof startDoor>> | undefined;
  try {
    seedBeforeSplit(persistTo);
    const readerKey = issue(persistTo, 'tablet-reader', 'archive:read');
    const laptopKey = issue(persistTo, 'laptop', 'archive:read,archive:write');
    const fulcrumKey = issue(
      persistTo,
      'fulcrum',
      'archive:read,archive:write,research:operate,share:manage'
    );
    door = await startDoor({ persistTo });
    expect(door.persistTo, 'only the local door may receive these writes').toBe(persistTo);
    const { url } = door;
    async function connect(key: string) {
      const client = await connectClient(url, key);
      clients.push(client);
      // The SDK caches the listed output validators for subsequent calls.
      const listed = await onReset(() => client.listTools());
      expect(listed.tools.map((t) => t.name)).toContain('list_documents');
      return client;
    }
    const reader = await connect(readerKey);
    const laptop = await connect(laptopKey);
    const fulcrum = await connect(fulcrumKey);
    const old = await checkRows(reader, [[BEFORE_SPLIT, WRITER_NOT_RECORDED]]);
    expect(old.facets.writer).toEqual([]);

    // Interleave both writers. The delivery sits between two ordinary saves.
    async function save(client: Client, title: string) {
      await delay(5);
      return call(client, 'store_document', {
        title,
        content: title,
        metadata: { writer: 'spoof', writer_client_id: 'wrong' },
      });
    }
    const first = await save(fulcrum, 'First');
    const own = await save(laptop, 'Notes');
    expect(own.writer).toBe('laptop');
    await delay(5);
    const delivery = await call(fulcrum, 'research_deliver', {
      deliveryId: 'lnw-delivery',
      localRunId: 'lnw-run',
      document: { title: 'Delivered', content: 'Research findings' },
      sources: [],
      figures: [],
    });
    const other = await save(laptop, 'More notes');
    const last = await save(fulcrum, 'Last');
    await call(fulcrum, 'share_document', { documentId: delivery.documentId });

    const expected: [unknown, string][] = [
      [last.documentId, 'fulcrum'],
      [other.documentId, 'laptop'],
      [delivery.documentId, 'fulcrum'],
      [own.documentId, 'laptop'],
      [first.documentId, 'fulcrum'],
      [BEFORE_SPLIT, WRITER_NOT_RECORDED],
    ];
    const all = await checkRows(reader, expected);
    expect(all.facets.writer).toEqual(WRITERS);
    await checkRows(laptop, expected);

    const ids = [last.documentId, delivery.documentId, first.documentId];
    const filters = { writer: 'fulcrum' };
    let cursor: string | null = null;
    for (const [index, id] of ids.entries()) {
      const page: Page = await list(reader, { filters, limit: 1, ...(cursor && { cursor }) });
      expect(page.documents).toMatchObject([{ id, writer: 'fulcrum' }]);
      expect(page.totalCount).toBe(ids.length);
      expect(page.facets.writer).toEqual(WRITERS);
      const more = index < ids.length - 1;
      expect(page.hasMore).toBe(more);
      if (more) expect(page.nextCursor).toMatch(/.+/);
      else expect(page.nextCursor).toBeNull();
      cursor = page.nextCursor;
    }

    // Only the pre-split row has a category and research type.
    for (const filter of [
      { category: 'history' },
      { researchType: 'report' },
      { status: 'archived' },
    ]) {
      await checkFilter(reader, filter, [BEFORE_SPLIT]);
      await checkFilter(reader, { ...filters, ...filter }, []);
    }
    await checkFilter(reader, { ...filters, status: 'draft' }, ids);
    await checkFilter(reader, { ...filters, isPublic: true }, [delivery.documentId]);
    await checkFilter(reader, { ...filters, isPublic: false }, [last.documentId, first.documentId]);
    for (const writer of ['unknown', 'Fulcrum', WRITER_NOT_RECORDED, 'spoof', 'tablet-reader']) {
      await checkFilter(reader, { writer }, []);
    }
    for (const key of ['writer', 'category']) {
      const refused = await onReset(() =>
        reader.callTool({ name: 'list_documents', arguments: { filters: { [key]: '' } } })
      );
      expect(refused.isError).toBe(true);
      expect(refused.structuredContent).toBeUndefined();
      expect(JSON.stringify(refused.content)).toContain(key);
    }

    await call(fulcrum, 'update_document', {
      documentId: own.documentId,
      title: 'Edited',
      content: 'Revised',
    });
    await call(laptop, 'update_document', {
      documentId: BEFORE_SPLIT,
      title: 'Old notes edited',
      content: 'Revision',
    });
    const revoked = holo(['clients', 'revoke', 'fulcrum', '--local'], { persistTo });
    expect(revoked.status).toBe(0);
    const after = await checkRows(laptop, expected);
    expect(after.documents[3]).toMatchObject({ title: 'Edited', content: 'Revised' });
    expect(after.documents.at(-1)).toMatchObject({
      title: 'Old notes edited',
      content: 'Revision',
    });
    await checkFilter(laptop, filters, ids);
  } finally {
    await Promise.allSettled(clients.map((client) => client.close()));
    await door?.stop();
    archive.dispose();
  }
}, 240_000);
