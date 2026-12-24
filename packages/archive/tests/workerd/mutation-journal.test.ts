import { applyD1Migrations, createExecutionContext, env, reset } from 'cloudflare:test';
import { isDeepStrictEqual } from 'node:util';
import { beforeEach, describe, expect, it } from 'vitest';
import { hashBearer } from '../../src/door/auth';
import { MAX_ROW_BYTES, MEASURED_MAX_ROW_BYTES } from '../../src/door/limits';
import { payloadDigest } from '../../src/door/tools/deliver';
import {
  contentCommitStatements,
  registerDeliveryAttempt,
} from '../../src/door/tools/delivery-cleanup';
import {
  INSERT_DOCUMENT_SQL,
  UPDATE_DOCUMENT_TEXT_SQL,
  UPDATE_DOCUMENT_TITLE_SQL,
} from '../../src/door/tools/documents';
import { SHARE_DOCUMENT_SQL, UNSHARE_DOCUMENT_SQL } from '../../src/door/tools/share';
import worker, { type Env } from '../../src/index';

const document = { title: 'Field notes', content: 'First observation' };
const delivery = {
  deliveryId: 'survey',
  localRunId: 'survey-run',
  document,
  sources: [{ title: 'Survey', url: 'https://example.test/survey' }],
  figures: ['north', 'south'].map((name) => ({
    filename: `${name}.png`,
    contentType: 'image/png',
    dataBase64: btoa(name),
  })),
};

// Exercise admission, last-used stamping and the actual tool handlers with the
// local bindings. Leave the Worker write lock off so the database decides.
async function openDoor() {
  const secret = crypto.randomUUID();
  const clientId = crypto.randomUUID();
  const scopes = ['archive:read', 'archive:write', 'share:manage', 'research:operate'];
  await env.DB.prepare(
    "INSERT INTO client_keys (clientId, name, scopes, key_hash, key_hint) VALUES (?, 'journal', ?, ?, 'imported')"
  )
    .bind(clientId, JSON.stringify(scopes), await hashBearer(secret))
    .run();
  const bindings: Env = {
    DB: env.DB,
    FILES: env.FILES,
    DOOR_URL: 'https://door.test/mcp',
    PUBLIC_DOCS_ORIGIN: 'https://reader.test',
  };

  async function call(name: string, args: Record<string, unknown>) {
    const response = await worker.fetch(
      new Request(bindings.DOOR_URL, {
        method: 'POST',
        headers: {
          authorization: `Bearer ${secret}`,
          'content-type': 'application/json',
          accept: 'application/json, text/event-stream',
        },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 1,
          method: 'tools/call',
          params: { name, arguments: args },
        }),
      }),
      bindings
    );
    expect(response.status, name).toBe(200);
    const body = await response.text();
    const frame = body.split('\n').find((line) => line.startsWith('data:'));
    const { result } = JSON.parse(frame?.slice(5) ?? body);
    if (result?.isError) throw new Error(JSON.parse(result.content[0].text).code);
    expect(typeof result?.structuredContent?.documentId, name).toBe('string');
    return result.structuredContent as {
      documentId: string;
      shareToken?: string;
      content?: string;
    };
  }
  return { call, bindings, clientId };
}

type Entry = [kind: string, subject: string, payload: Record<string, unknown>];

async function expectJournal(expected: Entry[]) {
  const { results } = await env.DB.prepare('SELECT * FROM mutation_journal ORDER BY seq').all<{
    seq: number;
    class: string;
    op: string;
    subject_id: string;
    payload: string;
    recorded_at: string;
  }>();
  expect(results.length).toBe(expected.length);
  for (const [index, row] of results.entries()) {
    const [kind, subject, payload] = expected[index];
    expect(row.seq).toBe(index + 1);
    expect(`${row.class}/${row.op}`).toBe(kind);
    expect(row.subject_id).toBe(subject);
    expect(row.recorded_at).toMatch(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/);
    // Never include a live or withdrawn token in a failed assertion's diff.
    expect(isDeepStrictEqual(JSON.parse(row.payload), payload), `payload at seq ${row.seq}`).toBe(
      true
    );
  }
}

// The two local workerd builds in the workspace have different SQLite limits.
// Probe the binding independently of the triggers, in the same 4 KiB steps
// used for the door's measurement. Only a real size error lowers the ceiling.
async function localDocumentLimit() {
  const step = 4096;
  let accepted = 0;
  let refused = MEASURED_MAX_ROW_BYTES / step + 1;
  while (refused - accepted > 1) {
    const pages = Math.floor((accepted + refused) / 2);
    try {
      const length = await env.DB.prepare('SELECT length(zeroblob(?)) AS bytes')
        .bind(pages * step)
        .first('bytes');
      expect(length).toBe(pages * step);
      accepted = pages;
    } catch (error) {
      if (!(error instanceof Error && error.message.includes('SQLITE_TOOBIG'))) throw error;
      refused = pages;
    }
  }
  return accepted * step - (MEASURED_MAX_ROW_BYTES - MAX_ROW_BYTES);
}

describe('AWJ-001 mutation journal', () => {
  beforeEach(async () => {
    await reset();
    await applyD1Migrations(env.DB, env.TEST_MIGRATIONS);
  });

  it('AC-1/2 records committed changes in order, ignoring refusals, retries, no-ops and cron', async () => {
    const { call, bindings } = await openDoor();
    const { documentId } = await call('store_document', document);
    await call('update_document', { documentId, content: 'Revised' });
    await call('update_document', { documentId, title: 'Renamed' });
    await call('update_document', { documentId, title: 'Renamed', content: 'Revised' });
    await expect(call('share_document', { documentId, isPublic: false })).rejects.toThrow(
      'INVALID_ARGUMENT'
    );
    const { shareToken } = await call('share_document', { documentId });
    expect(Boolean(shareToken)).toBe(true);
    await call('share_document', { documentId });
    await call('unshare_document', { documentId });
    await call('unshare_document', { documentId });

    const delivered = await call('research_deliver', delivery);
    const retry = await call('research_deliver', delivery);
    expect(retry.documentId).toBe(delivered.documentId);
    await worker.scheduled({}, bindings, createExecutionContext());

    const { results: files } = await env.DB.prepare(
      `SELECT f.id, f.r2_key FROM document_assets a JOIN file_objects f ON a.file_object_id = f.id
       WHERE a.document_id = ? ORDER BY a.rowid`
    )
      .bind(delivered.documentId)
      .all<{ id: string; r2_key: string }>();
    expect(files.length).toBe(delivery.figures.length);
    const assets: Entry[] = [];
    for (const [index, file] of files.entries()) {
      const bytes = atob(delivery.figures[index].dataBase64);
      expect(await (await env.FILES.get(file.r2_key))?.text()).toBe(bytes);
      assets.push([
        'asset/file',
        delivered.documentId,
        {
          fileObjectId: file.id,
          sha256: await hashBearer(bytes),
          byteSize: bytes.length,
        },
      ]);
    }
    await expectJournal([
      ['content/save', documentId, { revision: 1 }],
      ['content/update', documentId, { revision: 2 }],
      ['content/update', documentId, { revision: 2 }],
      ['share/share', documentId, { shareToken }],
      ['share/withdraw', documentId, { shareToken }],
      ['content/save', delivered.documentId, { revision: 1 }],
      ...assets,
    ]);
  });

  it('AC-2/3 rolls back a late failure and fences a delivery prepared before pause', async () => {
    const { bindings, clientId } = await openDoor();
    const { DB } = bindings;
    const identity = {
      documentId: crypto.randomUUID(),
      attemptId: crypto.randomUUID(),
      deliveryId: 'pending',
    };
    const now = new Date().toISOString();
    const pending = { ...delivery, deliveryId: identity.deliveryId, figures: [] };
    await registerDeliveryAttempt(DB, identity, [], now);
    const batch = contentCommitStatements(DB, {
      ...identity,
      ...document,
      localRunId: pending.localRunId,
      sources: pending.sources,
      figures: [],
      writerClientId: clientId,
      deliveredAt: now,
      payloadDigestHex: await payloadDigest(pending),
    });

    // Duplicate the final delivery row after the document and its trigger ran.
    await expect(DB.batch([...batch, batch[batch.length - 1]])).rejects.toThrow(/UNIQUE/);
    await expectJournal([]);
    await env.DB.prepare('INSERT INTO archive_control (id, paused_at) VALUES (1, ?)')
      .bind(now)
      .run();
    await expect(DB.batch(batch)).rejects.toThrow(/ARCHIVE_PAUSED/);
    expect(await env.DB.prepare('SELECT state FROM delivery_staging_attempts').first('state')).toBe(
      'staging'
    );
    expect(await env.DB.prepare('SELECT id FROM documents').first()).toBeNull();
    expect(await env.DB.prepare('SELECT id FROM sources').first()).toBeNull();
    expect(await env.DB.prepare('SELECT deliveryId FROM fulcrum_deliveries').first()).toBeNull();
    await expectJournal([]);

    await env.DB.prepare('UPDATE archive_control SET paused_at = NULL WHERE id = 1').run();
    await DB.batch(batch);
    await expectJournal([['content/save', identity.documentId, { revision: 1 }]]);
  });

  it('AC-3 fences saves, text, titles, shares, withdrawals and asset joins but permits reads and stamps', async () => {
    const { call, clientId } = await openDoor();
    const { documentId } = await call('store_document', document);
    const shared = await call('research_deliver', delivery);
    const { shareToken } = await call('share_document', { documentId: shared.documentId });
    const now = new Date().toISOString();
    await env.DB.prepare(
      'INSERT INTO archive_control (id, window_id, window_started_at, window_start_seq, paused_at) VALUES (1, ?, ?, 5, ?)'
    )
      .bind(crypto.randomUUID(), now, now)
      .run();
    for (const statement of [
      env.DB.prepare(INSERT_DOCUMENT_SQL).bind(
        crypto.randomUUID(),
        'New',
        'Text',
        'draft',
        now,
        clientId
      ),
      env.DB.prepare(UPDATE_DOCUMENT_TEXT_SQL).bind(document.title, 'Changed', now, documentId),
      env.DB.prepare(UPDATE_DOCUMENT_TITLE_SQL).bind('Changed', now, documentId),
      env.DB.prepare(SHARE_DOCUMENT_SQL).bind(documentId, crypto.randomUUID(), now),
      env.DB.prepare(UNSHARE_DOCUMENT_SQL).bind(shared.documentId, now),
      env.DB.prepare('UPDATE documents SET share_token = ? WHERE id = ?').bind(
        crypto.randomUUID(),
        shared.documentId
      ),
      env.DB.prepare('UPDATE documents SET is_public = 0 WHERE id = ?').bind(shared.documentId),
      env.DB.prepare('INSERT INTO document_assets SELECT ?, id, ? FROM file_objects LIMIT 1').bind(
        documentId,
        now
      ),
    ]) {
      await expect(statement.run()).rejects.toThrow(/ARCHIVE_PAUSED/);
    }
    await env.DB.prepare('UPDATE documents SET title = title, content = content WHERE id = ?')
      .bind(documentId)
      .run();
    await env.DB.prepare('UPDATE client_keys SET last_used_at = NULL WHERE clientId = ?')
      .bind(clientId)
      .run();
    expect((await call('get_document', { documentId })).content).toBe(document.content);
    expect(
      await env.DB.prepare('SELECT last_used_at FROM client_keys').first('last_used_at')
    ).toBeTruthy();
    expect(await env.DB.prepare('SELECT count(*) AS n FROM documents').first('n')).toBe(2);
    expect(await env.DB.prepare('SELECT count(*) AS n FROM document_assets').first('n')).toBe(2);
    expect(
      (await env.DB.prepare('SELECT share_token FROM documents WHERE id = ?')
        .bind(shared.documentId)
        .first('share_token')) === shareToken
    ).toBe(true);
    expect(await env.DB.prepare('SELECT max(seq) AS n FROM mutation_journal').first('n')).toBe(5);
    await env.DB.prepare('UPDATE archive_control SET paused_at = NULL WHERE id = 1').run();
    await call('update_document', { documentId, title: 'Changed' });
    expect(
      await env.DB.prepare(
        'SELECT seq, class, op FROM mutation_journal WHERE seq > (SELECT window_start_seq FROM archive_control) ORDER BY seq'
      )
        .all()
        .then(({ results }) => results)
    ).toEqual([{ seq: 6, class: 'content', op: 'update' }]);
  });

  it('AC-4 saves and updates at the local D1 limit without journaling text', async () => {
    // EMB-001-MIGRATION also runs both handlers at the full MAX_ROW_BYTES.
    const bytes = await localDocumentLimit();
    console.log('AWJ-001 local document bytes', bytes);
    expect(bytes).toBeGreaterThanOrEqual(2 * 1024 * 1024);
    const { call } = await openDoor();
    const { documentId } = await call('store_document', {
      title: 'Limit',
      content: 'a'.repeat(bytes),
    });
    await call('update_document', { documentId, content: 'b'.repeat(bytes) });
    const row = await env.DB.prepare(
      'SELECT length(CAST(content AS BLOB)) AS bytes, substr(content, 1, 1) AS initial FROM documents WHERE id = ?'
    )
      .bind(documentId)
      .first();
    expect(row).toEqual({ bytes, initial: 'b' });
    await expectJournal([
      ['content/save', documentId, { revision: 1 }],
      ['content/update', documentId, { revision: 2 }],
    ]);
  });
});
