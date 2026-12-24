import { spawn } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { isDeepStrictEqual } from 'node:util';
import type { D1Database, R2Bucket } from '@cloudflare/workers-types';
import { expect, it, onTestFinished } from 'vitest';
import { getPlatformProxy } from 'wrangler';
import { createLocalArchive, startDoor } from '../../../../archive/tests/harness/door-harness.ts';
import { holo } from '../../../../archive/tests/harness/holo-cli.ts';
import { openCollection } from '../../../src/migrate/archive-journal.ts';
import { DocumentRowSchema, SourceRowSchema } from '../../../src/migrate/bundle.ts';

const root = resolve(import.meta.dirname, '../../../../..');
const scopes = 'archive:read,archive:write,share:manage,research:operate';

it('AC-4 refuses to collect without a window and pause', async () => {
  const archive = await createLocalArchive();
  const { persistTo } = archive;
  const out = join(persistTo, 'absent');
  const refusals = (reason: string) => {
    const result = holo(['archive', 'collect', '--local', '--out', out], { persistTo });
    expect(result.status).toBe(2);
    expect(result.stderr).toContain(reason);
    expect(existsSync(out)).toBe(false);
  };
  try {
    refusals('JOURNAL_NOT_STARTED');
    expect(holo(['archive', 'journal-start', '--local'], { persistTo }).status).toBe(0);
    refusals('ARCHIVE_NOT_PAUSED');
    const unreadable = holo(['archive', 'status', '--local'], {
      persistTo: join(persistTo, 'unmigrated'),
    });
    expect(unreadable.status).toBe(4);
  } finally {
    archive.dispose();
  }
}, 90_000);

async function interrupt(persistTo: string) {
  const out = join(persistTo, 'interrupted');
  const before = new Set(readdirSync(persistTo));
  const child = spawn(join(root, 'bin/holo'), ['archive', 'collect', '--local', '--out', out], {
    env: { ...process.env, HOLO_ARCHIVE_PERSIST_TO: persistTo },
    stdio: 'ignore',
    detached: true,
  });
  const stopped = once(child, 'exit');
  try {
    const until = Date.now() + 60_000;
    while (Date.now() < until && child.exitCode === null) {
      if (
        readdirSync(persistTo).some(
          (file) => !before.has(file) && existsSync(join(persistTo, file, 'journal.jsonl'))
        )
      )
        break;
      await delay(25);
    }
    expect(Date.now()).toBeLessThan(until);
    expect(child.exitCode).toBeNull();
  } finally {
    if (child.pid && child.exitCode === null) process.kill(-child.pid, 'SIGKILL');
    await stopped;
  }
  expect(existsSync(out)).toBe(false);
}

async function snapshot(DB: D1Database, FILES: R2Bucket) {
  const tables = [
    'documents',
    'sources',
    'passages',
    'file_objects',
    'document_assets',
    'client_keys',
    'fulcrum_deliveries',
    'embedding_jobs',
    'archive_control',
    'mutation_journal',
    'sqlite_sequence',
  ];
  const rows = await DB.batch(
    tables.map((table) => DB.prepare(`SELECT * FROM ${table} ORDER BY rowid`))
  );
  const blobs = [];
  for (const { key } of (await FILES.list()).objects)
    blobs.push([key, await (await FILES.get(key))?.arrayBuffer()]);
  return { rows: rows.map((result) => result.results), blobs };
}

async function localDoor() {
  if (process.env.DOOR_TARGET_URL) throw new Error('Only a local archive is allowed');
  const archive = await createLocalArchive();
  const { persistTo } = archive;
  onTestFinished(archive.dispose);
  const clients = (...args: string[]) => holo(['clients', ...args, '--local'], { persistTo });
  const issue = () => {
    const result = clients('issue', 'return', '--scopes', scopes);
    expect(result.status).toBe(0);
    const secret = /^secret: (.+)$/m.exec(result.stdout)?.[1];
    if (!secret) throw new Error('No client credential');
    return secret;
  };
  const privateValues: string[] = [randomUUID()];
  const run = (code: number, ...args: string[]) => {
    const result = holo(['archive', ...args, '--local'], {
      persistTo,
      env: { CLOUDFLARE_API_TOKEN: privateValues[0] },
    });
    const output = result.stdout + result.stderr;
    for (const value of privateValues) expect(output.includes(value), 'private output').toBe(false);
    expect(result.status, output).toBe(code);
    return output;
  };
  let secret = issue();
  const keyHash = createHash('sha256').update(secret).digest('hex');
  privateValues.push(secret, keyHash);
  const door = await startDoor({ persistTo });
  onTestFinished(() => door.stop());
  const proxy = await getPlatformProxy<{ DB: D1Database; FILES: R2Bucket }>({
    configPath: join(root, 'packages/archive/wrangler.jsonc'),
    remoteBindings: false,
    persist: { path: join(persistTo, 'v3') },
  });
  onTestFinished(() => proxy.dispose());
  const call = async (name: string, args: Record<string, unknown>) => {
    const response = await fetch(door.url, {
      method: 'POST',
      headers: {
        connection: 'close',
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
    });
    expect(response.status, name).toBe(200);
    const body = await response.text();
    const frame = body.split('\n').find((line) => line.startsWith('data:'));
    const result = JSON.parse(frame?.slice(5) ?? body).result;
    expect(result?.isError ?? false, name).toBe(false);
    expect(typeof result?.structuredContent?.documentId, name).toBe('string');
    return result.structuredContent as { documentId: string; shareToken: string };
  };
  const reissue = () => {
    secret = issue();
    privateValues.push(secret, createHash('sha256').update(secret).digest('hex'));
  };
  return {
    DB: proxy.env.DB,
    FILES: proxy.env.FILES,
    call,
    clients,
    reissue,
    run,
    keyHash,
    persistTo,
    privateValues,
  };
}

it('AC-1/2/5/6/7 collects real door changes twice, detects damage and accounts for every class', async () => {
  const { DB, FILES, call, clients, reissue, run, keyHash, persistTo, privateValues } =
    await localDoor();
  const document = { title: 'Pictures', content: 'Original' };
  const deliver = (id: string) =>
    call('research_deliver', {
      document,
      deliveryId: id,
      localRunId: id,
      sources: [{ title: 'Source', url: 'https://example.test/source' }],
      figures: [{ filename: 'view.png', contentType: 'image/png', dataBase64: btoa(id) }],
    });
  const old = await deliver('before');
  const start = JSON.parse(run(0, 'journal-start', '--json'));
  expect(start.startSeq).toBe(2);
  const { documentId } = await call('store_document', document);
  await call('update_document', { documentId, content: 'Revised 文' });
  const { shareToken } = await call('share_document', { documentId });
  expect(Boolean(shareToken)).toBe(true);
  privateValues.push(shareToken);
  await call('unshare_document', { documentId });
  const delivered = await deliver('inside');
  await call('update_document', { documentId: old.documentId, title: 'Earlier figure' });
  expect(clients('revoke', 'return').status).toBe(0);
  reissue();
  const paused = JSON.parse(run(0, 'pause', '--json'));
  const before = await snapshot(DB, FILES);
  expect(run(0, 'status')).toContain(paused.pausedAt);
  const state = JSON.parse(run(0, 'status', '--json'));
  expect(state.counts).toEqual({ content: 4, share: 2, asset: 1, 'client-key': 1 });
  const out = join(persistTo, 'first');
  const second = join(persistTo, 'second');
  await interrupt(persistTo);
  run(0, 'collect', '--out', out, '--json');
  run(2, 'collect', '--out', out);
  run(0, 'collect', '--out', second);
  expect(isDeepStrictEqual(before, await snapshot(DB, FILES)), 'archive unchanged').toBe(true);
  const { manifest } = await openCollection(out);
  expect(manifest).toMatchObject({
    format: 'holocron-way-back/v1',
    target: { persistTo },
    windowId: start.windowId,
    windowStartedAt: start.windowStartedAt,
    startSeq: 2,
    throughSeq: 10,
    pausedAt: paused.pausedAt,
    counts: {
      byClass: state.counts,
      documents: 3,
      sources: 3,
      journal: 8,
      document_assets: 1,
      file_objects: 1,
      client_keys: 1,
      deliveries: 2,
    },
    notReconciled: { fulcrum_deliveries: 2 },
  });
  expect(statSync(out).mode & 0o077).toBe(0);
  expect(manifest.parts).toEqual((await openCollection(second)).manifest.parts);
  const read = (part: string) =>
    readFileSync(join(out, `${part}.jsonl`), 'utf8')
      .trimEnd()
      .split('\n')
      .map((line) => JSON.parse(line));
  const journal = read('journal');
  const original = await DB.prepare(
    'SELECT seq,class,op,subject_id AS subjectId,payload,recorded_at AS recordedAt FROM mutation_journal WHERE seq>2 ORDER BY seq'
  ).all<{ payload: string }>();
  expect(
    isDeepStrictEqual(
      journal,
      original.results.map((row) => ({ ...row, payload: JSON.parse(row.payload) }))
    )
  ).toBe(true);
  expect(journal[3].payload.shareToken === shareToken).toBe(true);
  expect(read('client_keys')[0].keyHash === keyHash).toBe(true);
  const docs = read('documents').map((row) => DocumentRowSchema.parse(row));
  expect(docs.find((row) => row.id === documentId)).toMatchObject({
    content: 'Revised 文',
    is_public: 0,
    share_token: null,
    writer_client_id: journal.at(-1).subjectId,
  });
  expect(
    read('sources')
      .map((row) => SourceRowSchema.parse(row).document_id)
      .sort()
  ).toEqual(docs.map((row) => row.id).sort());
  expect(
    read('deliveries')
      .map((row) => row.deliveryId)
      .sort()
  ).toEqual(['before', 'inside']);
  const file = read('file_objects')[0];
  expect(read('document_assets')[0]).toMatchObject({
    document_id: delivered.documentId,
    file_object_id: file.id,
  });
  expect(file.blob_path).toBe(`blobs/${createHash('sha256').update('inside').digest('hex')}`);
  for (const dir of [out, second])
    expect(readFileSync(join(dir, file.blob_path), 'utf8')).toBe('inside');

  writeFileSync(join(second, file.blob_path), 'alter!');
  await expect(openCollection(second)).rejects.toThrow(/blobs|file_objects/);
  for (const part of manifest.parts) {
    const path = join(out, part.file);
    const bytes = readFileSync(path);
    expect(statSync(path).mode & 0o077).toBe(0);
    writeFileSync(path, bytes.subarray(0, -1));
    await expect(openCollection(out)).rejects.toThrow(part.file);
    writeFileSync(path, bytes);
  }

  const missing = () => {
    const path = join(persistTo, 'missing');
    const message = run(1, 'collect', '--out', path);
    expect(existsSync(path)).toBe(false);
    return message;
  };
  await FILES.put(file.r2_key, 'alter!');
  expect(missing()).toContain(file.id);
  await FILES.delete(file.r2_key);
  await DB.prepare('DELETE FROM mutation_journal WHERE seq=4').run();
  await DB.prepare('DELETE FROM documents WHERE id=?').bind(documentId).run();
  const damaged = missing();
  expect(damaged).toContain('missing asset:');
  expect(damaged).toContain(file.id);
  expect(damaged).toContain('missing content:');
  expect(damaged).toContain('missing share:');
  expect(damaged).toContain(documentId);
  expect(damaged).toMatch(/missing journal: .*4/);
  expect(JSON.parse(run(0, 'status', '--json')).pausedAt).toBe(paused.pausedAt);

  run(0, 'resume');
  run(0, 'journal-start', '--replace', state.windowId);
  for (const trigger of ['journal_document_save', 'journal_asset', 'journal_client_revoke'])
    await DB.prepare(`DROP TRIGGER ${trigger}`).run();
  const { documentId: silent } = await deliver('silent');
  expect(clients('revoke', 'return').status).toBe(0);
  run(0, 'pause');
  const lost = missing();
  for (const kind of ['asset', 'content', 'client-key']) expect(lost).toContain(`missing ${kind}:`);
  expect(lost).toContain(silent);
  expect(lost).toContain(journal.at(-1).subjectId);
}, 600_000);

it('AC-1/2 crosses a journal page and refuses a door save that lost its source or final event', async () => {
  const { DB, persistTo, run, call } = await localDoor();
  run(0, 'journal-start');
  const content = '文'.repeat(24_000);
  const { documentId } = await call('store_document', { title: 'Original', content });
  for (let index = 1; index <= 100; index++)
    await call('update_document', { documentId, title: `Title ${index}` });
  run(0, 'pause');
  const dir = join(persistTo, 'pages');
  run(0, 'collect', '--out', dir);
  const copy = await openCollection(dir);
  expect(copy.manifest.counts).toMatchObject({ journal: 101, documents: 1, sources: 1 });
  for await (const doc of copy.rows('documents')) {
    expect(doc.title).toBe('Title 100');
    expect(doc.content === content).toBe(true);
  }

  const broken = join(persistTo, 'broken');
  await DB.prepare('DELETE FROM sources WHERE document_id=?').bind(documentId).run();
  await DB.prepare('DELETE FROM mutation_journal WHERE seq=101').run();
  const failure = run(1, 'collect', '--out', broken);
  expect(failure).toMatch(/missing journal: .*101/);
  expect(failure).toContain('missing content: source');
  expect(failure).toContain(documentId);
  expect(existsSync(broken)).toBe(false);
}, 240_000);
