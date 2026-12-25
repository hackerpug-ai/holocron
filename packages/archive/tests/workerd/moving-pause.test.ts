/**
 * AWJ-002 — the door while the archive is paused.
 *
 * The Worker's own handler runs against real local D1 and R2. The pause is the
 * real `archive_control` row, so migration 0004's fence is live in every case.
 */
import { applyD1Migrations, env, reset } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import { hashBearer } from '../../src/door/auth';
import { catalog } from '../../src/door/catalog';
import worker, { type Env } from '../../src/index';

const MOVING = {
  code: 'ARCHIVE_READ_ONLY',
  message:
    'The archive is moving. Writes are paused and this change was not saved; reading still works. Try again later.',
  action: 'Keep reading as usual, and retry this change later.',
};
const UNKNOWN = {
  ...MOVING,
  message:
    'The archive could not tell whether writes are paused, so this change was not saved; reading still works. Try again later.',
};
const SCOPES = [
  'archive:read',
  'archive:write',
  'share:manage',
  'research:request',
  'research:operate',
];
const document = { title: 'Field notes', content: 'First observation' };
const delivery = {
  deliveryId: 'survey',
  localRunId: 'survey-run',
  document,
  sources: [],
  figures: [{ filename: 'north.png', contentType: 'image/png', dataBase64: btoa('north') }],
};

type Answer = {
  isError?: boolean;
  content: { text: string }[];
  structuredContent?: Record<string, unknown>;
};

const bindings: Env = {
  DB: env.DB,
  FILES: env.FILES,
  DOOR_URL: 'https://door.test/mcp',
  PUBLIC_DOCS_ORIGIN: 'https://reader.test',
};

async function issue(scopes: string[] = SCOPES) {
  const secret = crypto.randomUUID();
  await env.DB.prepare(
    "INSERT INTO client_keys (clientId, name, scopes, key_hash, key_hint) VALUES (?, ?, ?, ?, 'imported')"
  )
    .bind(
      crypto.randomUUID(),
      crypto.randomUUID(),
      JSON.stringify(scopes),
      await hashBearer(secret)
    )
    .run();
  return secret;
}

async function rpc(secret: string, method: string, params: object, doorEnv: object = {}) {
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
    { ...bindings, ...doorEnv }
  );
  const body = await response.text();
  if (response.status !== 200) return { status: response.status, body };
  const frame = body.split('\n').find((line) => line.startsWith('data:'));
  return JSON.parse(frame?.slice(5) ?? body).result;
}

const call = (secret: string, name: string, args: object, doorEnv?: object): Promise<Answer> =>
  rpc(secret, 'tools/call', { name, arguments: args }, doorEnv);

const refusalOf = (answer: Answer) => {
  expect(answer.isError, answer.content[0].text).toBe(true);
  expect(answer.structuredContent).toBeUndefined();
  return JSON.parse(answer.content[0].text);
};

async function saved(secret: string, name: string, args: object) {
  const answer = await call(secret, name, args);
  expect(answer.isError, answer.content[0].text).toBeUndefined();
  return answer.structuredContent as { documentId: string; shareToken: string; sessionId: string };
}

const pause = (at = new Date().toISOString()) =>
  env.DB.prepare(
    'INSERT INTO archive_control (id, paused_at) VALUES (1, ?) ON CONFLICT(id) DO UPDATE SET paused_at = excluded.paused_at'
  )
    .bind(at)
    .run();
const resume = () =>
  env.DB.prepare('UPDATE archive_control SET paused_at = NULL WHERE id = 1').run();

/** Every row and object a write could leave, without the staging registry. */
async function stored() {
  const tables = [
    'documents',
    'sources',
    'passages',
    'embedding_jobs',
    'file_objects',
    'document_assets',
    'fulcrum_deliveries',
    'research_requests',
    'mutation_journal',
  ];
  const rows = await env.DB.batch(tables.map((table) => env.DB.prepare(`SELECT * FROM ${table}`)));
  const objects = (await env.FILES.list()).objects.map(({ key }) => key);
  return { rows: rows.map(({ results }) => results), objects };
}

/** Real D1, reporting each control read and letting a test act right after it. */
function watched(afterControlRead: () => Promise<unknown> = async () => {}) {
  let reads = 0;
  const DB = {
    batch: (statements: D1PreparedStatement[]) => env.DB.batch(statements),
    prepare(sql: string) {
      const statement = env.DB.prepare(sql);
      if (!sql.includes('archive_control')) return statement;
      return {
        async first() {
          reads += 1;
          const row = await statement.first();
          await afterControlRead();
          return row;
        },
      };
    },
  };
  return { DB, reads: () => reads };
}

/** Valid arguments, so the SDK's input check lets each call reach admission. */
const writeArgs = (documentId: string, sessionId: string): Record<string, object> => ({
  store_document: document,
  update_document: { documentId, title: 'Renamed' },
  share_document: { documentId },
  unshare_document: { documentId },
  research_deliver: delivery,
  deep_research: { topic: 'A new question' },
  quick_research: { topic: 'A new question' },
  deep_research_control: { sessionId, action: 'cancel' },
});
const readArgs = (documentId: string, sessionId: string): Record<string, object> => ({
  get_document: { documentId },
  search_fts: { query: 'observation' },
  hybrid_search: { query: 'observation' },
  search_vector: { embedding: [1] },
  list_documents: {},
  deep_research_result: { sessionId },
});

const calls = (readOnly: boolean, args: Record<string, object>) =>
  catalog
    .filter((row) => row.annotations.readOnlyHint === readOnly)
    .flatMap((row) => {
      if (!args[row.name]) throw new Error(`Missing test arguments for ${row.name}`);
      return [row.name, ...(row.aliases ?? [])].map((name) => [name, args[row.name]] as const);
    });

describe('AWJ-002 moving pause', () => {
  beforeEach(async () => {
    await reset();
    await applyD1Migrations(env.DB, env.TEST_MIGRATIONS);
  });

  it('AC-1 refuses every write with the moving message and changes nothing', async () => {
    const key = await issue();
    const { documentId } = await saved(key, 'store_document', document);
    await saved(key, 'share_document', { documentId });
    const { sessionId } = await saved(key, 'deep_research', { topic: 'Open question' });
    const before = await stored();
    // Any non-null value pauses, the empty string included, exactly as the fence reads it.
    for (const at of [new Date().toISOString(), '']) {
      await pause(at);
      for (const [name, args] of calls(false, writeArgs(documentId, sessionId))) {
        const { DB, reads } = watched();
        expect(refusalOf(await call(key, name, args, { DB })), name).toEqual(MOVING);
        expect(reads(), name).toBe(1);
      }
    }
    expect(await stored()).toEqual(before);
    expect(
      await env.DB.prepare('SELECT count(*) AS n FROM delivery_staging_attempts').first('n')
    ).toBe(0);
  });

  it('AC-2 answers every read, the tool list, key checks and shared links as when live', async () => {
    const key = await issue();
    const { documentId, shareToken } = await saved(key, 'store_document', document).then((doc) =>
      saved(key, 'share_document', { documentId: doc.documentId })
    );
    const withdrawn = await saved(key, 'store_document', document).then((doc) =>
      saved(key, 'share_document', { documentId: doc.documentId })
    );
    await saved(key, 'unshare_document', { documentId: withdrawn.documentId });
    const { sessionId } = await saved(key, 'deep_research', { topic: 'Open question' });
    // A finished request reports a fixed elapsed time, so its answer can be compared.
    await saved(key, 'deep_research_control', { sessionId, action: 'cancel' });

    async function everyRead() {
      const { DB, reads } = watched();
      const answers: unknown[] = [];
      for (const [name, args] of calls(true, readArgs(documentId, sessionId))) {
        answers.push([name, await call(key, name, args, { DB })]);
      }
      answers.push(await rpc(key, 'tools/list', {}, { DB }));
      answers.push(await rpc('not a key', 'tools/list', {}, { DB }));
      for (const token of [shareToken, withdrawn.shareToken]) {
        const response = await env.READER.fetch(`https://archive.test/article/${token}`);
        answers.push([response.status, await response.text()]);
      }
      expect(reads()).toBe(0);
      return answers;
    }
    const live = await everyRead();
    expect(live.slice(-3)).toEqual([
      expect.objectContaining({ status: 401 }),
      [200, expect.stringContaining(document.content)],
      [404, expect.any(String)],
    ]);
    await pause();
    expect(await everyRead()).toEqual(live);
  });

  it('AC-3 tells a write caught between admission and commit the same thing', async () => {
    const key = await issue();
    const { documentId } = await saved(key, 'store_document', document);
    const shared = await saved(key, 'store_document', document);
    await saved(key, 'share_document', { documentId: shared.documentId });
    const before = await stored();
    for (const [name, args] of [
      ['store_document', document],
      ['update_document', { documentId, content: 'Late' }],
      ['update_document', { documentId, title: 'Late' }],
      ['share_document', { documentId }],
      ['unshare_document', { documentId: shared.documentId }],
      ['research_deliver', delivery],
    ] as const) {
      const { DB, reads } = watched(() => pause());
      expect(refusalOf(await call(key, name, args, { DB })), name).toEqual(MOVING);
      expect(reads(), name).toBe(1);
      expect(await stored(), name).toEqual(before);
      await resume();
    }
    // The figure really was staged before the fence stopped it, then collected.
    expect(
      await env.DB.prepare(
        `SELECT a.state, o.uploadedAt IS NOT NULL AS uploaded, o.deletedAt IS NOT NULL AS deleted
         FROM delivery_staging_attempts a JOIN delivery_staging_objects o ON o.attemptId = a.id`
      ).first()
    ).toEqual({ state: 'collected', uploaded: 1, deleted: 1 });
    await saved(key, 'research_deliver', delivery);
  });

  it('AC-3 keeps SAVE_FAILED and UPDATE_FAILED for every other failed commit', async () => {
    const key = await issue();
    const { documentId } = await saved(key, 'store_document', document);
    await env.DB.exec('DROP TABLE embedding_jobs');
    for (const [name, args, code] of [
      ['store_document', document, 'SAVE_FAILED'],
      ['research_deliver', delivery, 'SAVE_FAILED'],
      ['update_document', { documentId, content: 'Late' }, 'UPDATE_FAILED'],
    ] as const) {
      expect(refusalOf(await call(key, name, args)).code, name).toBe(code);
    }
  });

  it('AC-4 follows the control row from one call to the next', async () => {
    const key = await issue();
    await saved(key, 'store_document', document);
    for (let round = 0; round < 2; round += 1) {
      await pause();
      expect(refusalOf(await call(key, 'store_document', document))).toEqual(MOVING);
      await resume();
      await saved(key, 'store_document', document);
    }
  });

  it('AC-5 keeps the scope, reserved-name and read-only refusals, in that order', async () => {
    const key = await issue();
    const reader = await issue(['archive:read']);
    const { documentId } = await saved(key, 'store_document', document);
    const readOnly = { DOOR_MODE: 'read-only' };
    const save = (secret: string, doorEnv?: object) =>
      call(secret, 'store_document', document, doorEnv).then(refusalOf);
    const remove = (secret: string) =>
      call(secret, 'delete_document', { documentId }).then(refusalOf);

    async function unchanged() {
      expect((await save(reader)).code).toBe('KEY_SCOPE_MISSING');
      expect((await remove(reader)).code).toBe('KEY_SCOPE_MISSING');
      expect((await remove(key)).code).toBe('TOOL_UNAVAILABLE');
      const read = await call(reader, 'get_document', { documentId });
      expect(read.structuredContent?.content).toBe(document.content);
    }

    await unchanged();
    expect(await save(key, readOnly)).toMatchObject({
      code: 'ARCHIVE_READ_ONLY',
      message: expect.stringContaining('not live yet'),
    });

    await pause();
    await unchanged();
    expect(await save(key, readOnly)).toEqual(MOVING);

    await env.DB.exec('DROP TABLE archive_control');
    await unchanged();
    expect(await save(key)).toEqual(UNKNOWN);
    expect(await save(key, readOnly)).toEqual(UNKNOWN);
    expect(await env.DB.prepare('SELECT count(*) AS n FROM documents').first('n')).toBe(1);
  });
});
