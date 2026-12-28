import { applyD1Migrations, env, reset } from 'cloudflare:test';
import { isDeepStrictEqual } from 'node:util';
import { beforeEach, describe, expect, it } from 'vitest';
import { hashBearer } from '../../src/door/auth';
import { catalog } from '../../src/door/catalog';
import type { DoorToolResult } from '../../src/door/endpoint';
import worker, { type Env } from '../../src/index';

const moving = {
  code: 'ARCHIVE_READ_ONLY',
  message:
    'The archive is moving. Writes are paused and this change was not saved; reading still works. Try again later.',
  action: 'Keep reading as usual, and retry this change later.',
};
const unknownState = {
  ...moving,
  message:
    'The archive could not tell whether writes are paused, so this change was not saved; reading still works. Try again later.',
};
const document = { title: 'Field notes', content: 'Observations' };
const delivery = {
  document,
  deliveryId: 'survey',
  localRunId: 'survey-run',
  sources: [{ title: 'Survey', url: 'https://example.test/survey' }],
  figures: [{ filename: 'map.png', contentType: 'image/png', dataBase64: btoa('map') }],
};

async function openDoor(scopes = [...new Set(catalog.map((row) => row.scope))]) {
  const secret = crypto.randomUUID();
  await env.DB.prepare(
    "INSERT INTO client_keys (clientId, name, scopes, key_hash, key_hint) VALUES (?, ?, ?, ?, 'local')"
  )
    .bind(
      crypto.randomUUID(),
      crypto.randomUUID(),
      JSON.stringify(scopes),
      await hashBearer(secret)
    )
    .run();

  async function rpc(method: string, params: object, mode?: string) {
    const bindings: Env & { DOOR_MODE?: string } = {
      DB: env.DB,
      FILES: env.FILES,
      PUBLIC_DOCS_ORIGIN: 'https://reader.test',
      DOOR_URL: 'https://door.test/mcp',
      DOOR_MODE: mode,
    };
    const response = await worker.fetch(
      new Request(bindings.DOOR_URL, {
        method: 'POST',
        headers: {
          authorization: `Bearer ${secret}`,
          'content-type': 'application/json',
          accept: 'application/json, text/event-stream',
        },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
      }),
      bindings
    );
    expect(response.status).toBe(200);
    const body = await response.text();
    const frame = body.split('\n').find((line) => line.startsWith('data:'));
    const { result } = JSON.parse(frame?.slice(5) ?? body);
    expect(result).toBeDefined();
    return result;
  }
  const call = (name: string, args: object, mode?: string): Promise<DoorToolResult> =>
    rpc('tools/call', { name, arguments: args }, mode);
  async function write(name: string, args: object) {
    const result = await call(name, args);
    if (result.isError || !result.structuredContent) throw new Error(`Could not seed ${name}`);
    return result.structuredContent;
  }
  return { call, write, list: () => rpc('tools/list', {}) };
}

function expectRefusal(result: DoorToolResult, expected: object) {
  expect(result.isError).toBe(true);
  expect(result.structuredContent).toBeUndefined();
  expect(result.content).toHaveLength(1);
  expect(JSON.parse(result.content[0].text)).toEqual(expected);
}

async function storedData() {
  const rows = await env.DB.batch([
    env.DB.prepare('SELECT * FROM documents ORDER BY id'),
    env.DB.prepare('SELECT * FROM sources ORDER BY id'),
    env.DB.prepare('SELECT * FROM passages ORDER BY id'),
    env.DB.prepare('SELECT * FROM embedding_jobs ORDER BY rowid'),
    env.DB.prepare('SELECT * FROM mutation_journal ORDER BY seq'),
    env.DB.prepare('SELECT * FROM research_requests ORDER BY id'),
    env.DB.prepare('SELECT * FROM fulcrum_deliveries ORDER BY rowid'),
    env.DB.prepare('SELECT * FROM file_objects ORDER BY id'),
    env.DB.prepare('SELECT * FROM document_assets ORDER BY rowid'),
  ]);
  // The fixture starts with no figures. Check the bucket independently of D1.
  expect((await env.FILES.list({ limit: 1 })).objects).toHaveLength(0);
  return rows.map((row) => row.results);
}

async function pause() {
  // Even an empty string is a non-null pause.
  await env.DB.prepare("INSERT INTO archive_control (id, paused_at) VALUES (1, '')").run();
}

describe('AWJ-002 moving the archive', () => {
  beforeEach(async () => {
    await reset();
    await applyD1Migrations(env.DB, env.TEST_MIGRATIONS);
  });

  it('AC-1 refuses every catalog write and alias before any storage or staging', async () => {
    const { call, write } = await openDoor();
    const { documentId } = await write('store_document', document);
    const shared = await write('store_document', document);
    await write('share_document', { documentId: shared.documentId });
    const { sessionId } = await write('quick_research', { topic: 'Pending' });
    const inputs: Record<string, object> = {
      store_document: document,
      update_document: { documentId, title: 'New title', content: 'New text' },
      share_document: { documentId },
      unshare_document: { documentId: shared.documentId },
      research_deliver: delivery,
      deep_research: { topic: 'Deep' },
      quick_research: { topic: 'Quick' },
      deep_research_control: { sessionId, action: 'cancel' },
    };
    const before = await storedData();
    await pause();
    for (const row of catalog.filter((row) => !row.annotations.readOnlyHint)) {
      expect(inputs[row.name], row.name).toBeDefined();
      for (const name of [row.name, ...(row.aliases ?? [])]) {
        expectRefusal(await call(name, inputs[row.name]), moving);
      }
    }
    expect(isDeepStrictEqual(await storedData(), before)).toBe(true);
    expect(await env.DB.prepare('SELECT id FROM delivery_staging_attempts').first()).toBeNull();
  });

  it('AC-2/5 keeps all read answers, key checks and both links unchanged even without control', async () => {
    const { call, write, list } = await openDoor();
    const { documentId } = await write('store_document', document);
    const withdrawn = await write('share_document', { documentId });
    await write('unshare_document', { documentId });
    const live = await write('share_document', { documentId });
    const { sessionId } = await write('quick_research', { topic: 'Done' });
    await write('deep_research_control', { sessionId, action: 'cancel' });
    const inputs: Record<string, object> = {
      get_document: { documentId },
      list_documents: {},
      search_fts: { query: 'Observations' },
      hybrid_search: { query: 'Observations' },
      search_vector: { embedding: Array(1024).fill(0.1), embeddingSpaceId: 'cf-bge-large-en-v1.5' },
      deep_research_result: { sessionId },
    };
    async function reads() {
      const listing = await list();
      expect(listing.tools.length).toBeGreaterThanOrEqual(catalog.length);
      const answers = [];
      for (const row of catalog.filter((row) => row.annotations.readOnlyHint)) {
        expect(inputs[row.name], row.name).toBeDefined();
        for (const name of [row.name, ...(row.aliases ?? [])]) {
          const answer = await call(name, inputs[row.name]);
          // The local Worker has no AI or Vectorize bindings.
          if (answer.isError)
            expect(JSON.parse(answer.content[0].text).code).toBe('ROLE_UNAVAILABLE');
          answers.push(answer);
        }
      }
      const article = await env.READER.fetch(`https://archive.test/article/${live.shareToken}`);
      const miss = await env.READER.fetch(`https://archive.test/article/${withdrawn.shareToken}`);
      expect(article.status).toBe(200);
      expect(miss.status).toBe(404);
      return [listing, answers, await article.text(), await miss.text()];
    }
    const before = await reads();
    await pause();
    // A mismatch must never print a token in the diff.
    expect(isDeepStrictEqual(await reads(), before)).toBe(true);
    await env.DB.prepare('DROP TABLE archive_control').run();
    expect(isDeepStrictEqual(await reads(), before)).toBe(true);
    expect(
      await env.DB.prepare('SELECT last_used_at FROM client_keys').first('last_used_at')
    ).toBeTruthy();
  });

  it('AC-5 orders scope, reservation, control and the deployment lock', async () => {
    const writer = await openDoor();
    const reader = await openDoor(['archive:read']);
    async function priority() {
      for (const name of ['store_document', 'delete_document']) {
        const refused = await reader.call(name, document, 'read-only');
        expect(JSON.parse(refused.content[0].text).code).toBe('KEY_SCOPE_MISSING');
      }
      const reserved = await writer.call('delete_document', {}, 'read-only');
      expect(JSON.parse(reserved.content[0].text).code).toBe('TOOL_UNAVAILABLE');
      return writer.call('store_document', document, 'read-only');
    }
    expect(JSON.parse((await priority()).content[0].text).message).toContain('not live yet');
    await pause();
    expectRefusal(await priority(), moving);
    await env.DB.prepare('DROP TABLE archive_control').run();
    expectRefusal(await priority(), unknownState);
    expectRefusal(await writer.call('quick_research', { topic: 'Unknown' }), unknownState);
    expect(await env.DB.prepare('SELECT id FROM research_requests').first()).toBeNull();
  });

  it.each([
    'store_document',
    'update_document',
    'share_document',
    'unshare_document',
    'research_deliver',
  ])('AC-3 reports the real journal fence after admitting %s and rolls back the change', async (name) => {
    const { call, write } = await openDoor();
    const { documentId } = await write('store_document', document);
    if (name === 'unshare_document') await write('share_document', { documentId });
    const inputs: Record<string, object> = {
      store_document: document,
      update_document: { documentId, content: 'Revision' },
      share_document: { documentId },
      unshare_document: { documentId },
      research_deliver: delivery,
    };
    const before = await storedData();
    // Set the real control row after admission, just before D1 changes the
    // document. The existing journal trigger aborts the transaction, including
    // this test's switch. Delivery has already staged and verified its figure.
    await env.DB.prepare('INSERT INTO archive_control (id) VALUES (1)').run();
    await env.DB.prepare(`CREATE TRIGGER pause_insert BEFORE INSERT ON documents BEGIN
        UPDATE archive_control SET paused_at = 'moving' WHERE id = 1; END`).run();
    await env.DB.prepare(`CREATE TRIGGER pause_update BEFORE UPDATE ON documents BEGIN
        UPDATE archive_control SET paused_at = 'moving' WHERE id = 1; END`).run();
    expectRefusal(await call(name, inputs[name]), moving);
    expect(isDeepStrictEqual(await storedData(), before)).toBe(true);
    if (name === 'research_deliver') {
      expect(
        await env.DB.prepare(`SELECT state, uploadedAt IS NOT NULL AS uploaded,
            deletedAt IS NOT NULL AS deleted FROM delivery_staging_attempts a
            JOIN delivery_staging_objects o ON o.attemptId = a.id`).first()
      ).toEqual({ state: 'collected', uploaded: 1, deleted: 1 });
    }
  });

  it('AC-3 keeps unrelated transaction failures distinct', async () => {
    const { call, write } = await openDoor();
    const { documentId } = await write('store_document', document);
    await env.DB.prepare('DROP TABLE mutation_journal').run();
    const save = await call('store_document', document);
    const update = await call('update_document', { documentId, title: 'Changed' });
    const deliver = await call('research_deliver', delivery);
    expect(JSON.parse(save.content[0].text).code).toBe('SAVE_FAILED');
    expect(JSON.parse(update.content[0].text).code).toBe('UPDATE_FAILED');
    expect(JSON.parse(deliver.content[0].text).code).toBe('SAVE_FAILED');
  });

  it('AC-4 refuses a delivery replay while paused and returns its original result on resume', async () => {
    const { call, write } = await openDoor();
    const stored = await write('research_deliver', delivery);
    await pause();
    expectRefusal(await call('research_deliver', delivery), moving);
    await env.DB.prepare('UPDATE archive_control SET paused_at = NULL WHERE id = 1').run();
    expect(await write('research_deliver', delivery)).toEqual(stored);
  });
});
