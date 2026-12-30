import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  renameSync,
  statSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { join, resolve } from 'node:path';
import type { D1Database } from '@cloudflare/workers-types';
import { expect, it, onTestFinished } from 'vitest';
import { getPlatformProxy } from 'wrangler';
import {
  assertExclusiveDoorSupport,
  connectClient,
  createLocalArchive,
  resolveExclusiveDoorOption,
  startDoor,
} from '../../../../archive/tests/harness/door-harness.ts';
import { holo } from '../../../../archive/tests/harness/holo-cli.ts';
import { BlobStore } from '../../../src/blob/store.ts';
import { createSql, type Sql } from '../../../src/db/client.ts';
import { applyMigrations } from '../../../src/db/migrate.ts';
import {
  pauseArchive,
  readArchiveStatus,
  startJournal,
} from '../../../src/migrate/archive-journal.ts';
import { EXPORT_STAGE } from '../../../src/migrate/export.ts';
import { startCluster } from '../../../src/migrate/local-cluster.ts';
import { rehearse } from '../../../src/migrate/rehearse.ts';
import { snapshotPaths, writeSnapshotManifest } from '../../../src/migrate/snapshot-layout.ts';
import { requirePlatformIt } from '../helpers/require-platform-it.ts';
import {
  captureAbandonFixtureOwnedDirs,
  connectAbandonClientTracked,
  createAbandonDoorState,
  createAbandonProxyState,
  createAbandonProxyTracked,
  createSourceClusterLifetimeTracker,
  type FixtureLifetimeSummary,
  finalizeAbandonFixture,
  resolveEvidenceDir,
  runTrackedClusterLifetime,
  startAbandonDoorTracked,
  type TestOutcome,
} from './fixture-evidence.ts';

requirePlatformIt('AWB-002');
const root = resolve(import.meta.dirname, '../../../../..');
const timeout = 180_000;
const trackedLifetimes = new Map<string, FixtureLifetimeSummary[]>();

async function withOld<T>(pg: string, work: (sql: Sql, url: string) => Promise<T>, init = false) {
  return await runTrackedClusterLifetime({
    phase: init ? 'setup-init' : 'with-old',
    lifetimes: trackedLifetimes.get(pg),
    startCluster: () => startCluster(pg),
    work: async (cluster) => {
      const url = new URL('holocron', cluster.url).href;
      if (init) {
        const admin = createSql(cluster.url);
        try {
          await admin`create database holocron`;
        } finally {
          await admin.end();
        }
        const result = await applyMigrations({ databaseUrl: url });
        if (!result.ok) throw new Error(result.errors.join('\n'));
      }
      const sql = createSql(url);
      try {
        return await work(sql, url);
      } finally {
        await sql.end();
      }
    },
  });
}

async function partialCopy() {
  if (process.env.DOOR_TARGET_URL) throw new Error('AWB-002 requires a local door');
  if (resolveExclusiveDoorOption(undefined)) {
    assertExclusiveDoorSupport();
  }
  const archive = await createLocalArchive();
  const { persistTo } = archive;
  // Keep the Postgres socket path short even on macOS.
  const paths = snapshotPaths(mkdtempSync('/tmp/awb-'));
  mkdirSync(paths.pg, { recursive: true });
  const ownedDirs = captureAbandonFixtureOwnedDirs({
    sourceRoot: paths.root,
    pgDir: paths.pg,
    archiveDir: persistTo,
  });
  const fixtureId = randomUUID();
  const lifetimes: FixtureLifetimeSummary[] = [];
  const doorState = createAbandonDoorState();
  const proxyState = createAbandonProxyState();
  trackedLifetimes.set(paths.pg, lifetimes);
  // Single coordinated finalizer preserving Vitest's original default onTestFinished hook timeout.
  onTestFinished(async ({ task, signal }) => {
    trackedLifetimes.delete(paths.pg);
    const readOutcome = (): TestOutcome =>
      task.result?.state === 'fail'
        ? 'failed'
        : task.result?.state === 'pass'
          ? 'passed'
          : 'unknown';
    await finalizeAbandonFixture({
      fixtureId,
      label: 'abandon',
      sourceRoot: paths.root,
      pgDir: paths.pg,
      archiveDir: persistTo,
      ownedDirs,
      evidenceDir: resolveEvidenceDir(),
      requireRetention: process.env.HOLO_REQUIRE_FIXTURE_EVIDENCE === '1',
      testOutcome: readOutcome(),
      getTestOutcome: readOutcome,
      isAborted: () => Boolean(signal?.aborted),
      lifetimes,
      door: doorState,
      proxyState,
      disposeProxy: async () => {
        await proxyState.proxy?.dispose();
      },
      disposeArchive: () => {
        archive.dispose();
      },
    });
  });
  const bytes = Buffer.from('original figure');
  const blob = await new BlobStore(paths.blobs).put(bytes);
  const documentId = randomUUID(),
    otherId = randomUUID(),
    fileId = randomUUID();
  await withOld(
    paths.pg,
    async (sql) => {
      await sql`insert into documents(id,title,content,is_public) values
      (${documentId},'Copied','Original 文',false),(${otherId},'Still waiting','Second',false)`;
      await sql`insert into file_objects(id,content_hash,byte_size) values
      (${fileId},${blob.sha256},${blob.byteLength})`;
    },
    true
  );
  writeSnapshotManifest(paths.root, {
    dataset: 'fixture',
    source: 'loopback',
    taken_at: new Date().toISOString(),
    watermark: '1',
    tables: [
      { name: 'documents', rows: 2, bytes: 0 },
      { name: 'file_objects', rows: 1, bytes: bytes.length },
    ],
    stays: [],
    share_tokens: { live: 0, withdrawn: 0 },
    largest_bytes: { documents_content: 12, passages_text: 0 },
    file_objects: { count: 1, bytes: bytes.length },
  });
  const proxy = await createAbandonProxyTracked(
    () =>
      getPlatformProxy<{ DB: D1Database }>({
        configPath: join(root, 'packages/archive/wrangler.jsonc'),
        remoteBindings: false,
        persist: { path: join(persistTo, 'v3') },
      }),
    proxyState
  );
  const db = proxy.env.DB;
  const rerunTracker = createSourceClusterLifetimeTracker({
    phase: 'rehearse-rerun',
    expectedDataDir: paths.pg,
    lifetimes,
  });
  const options = {
    snapshotDir: paths.root,
    env: 'local',
    dataset: 'fixture' as const,
    onClusterLifecycle: rerunTracker.listener,
  };
  const documents = () => db.prepare('SELECT id,title,content FROM documents ORDER BY id').all();
  // Stop an actual rehearsal in its second stage, after one committed document,
  // capturing the checked ClusterStopReceipt propagated from EXPORT_STAGE -> openSource.
  const rehearseTracker = createSourceClusterLifetimeTracker({
    phase: 'rehearse-export',
    expectedDataDir: paths.pg,
    lifetimes,
  });
  try {
    await expect(
      rehearse({
        ...options,
        onClusterLifecycle: rehearseTracker.listener,
        stages: [
          EXPORT_STAGE,
          {
            name: 'd1-import',
            order: 20,
            verify: async () => (await documents()).results.length === 2,
            async run({ bundle }) {
              const row = bundle.rows('documents').find((doc) => doc.id === documentId);
              if (!row) throw new Error('Missing exported document');
              await db
                .prepare(
                  'INSERT INTO documents(id,title,content,is_public,share_token,created_at) VALUES(?,?,?,?,?,?)'
                )
                .bind(
                  row.id,
                  row.title,
                  row.content,
                  row.is_public,
                  row.share_token,
                  row.created_at
                )
                .run();
              throw new Error('Interrupted after one document');
            },
          },
        ],
      })
    ).rejects.toThrow('Interrupted after one document');
  } finally {
    rehearseTracker.finalize({ requireObserved: true });
  }
  expect((await documents()).results).toEqual([
    { id: documentId, title: 'Copied', content: 'Original 文' },
  ]);
  const args = ['migrate', 'abandon', '--local', '--snapshot', paths.root];
  const run = (code: number, ...flags: string[]) => {
    const result = holo([...args, ...flags], { persistTo });
    const output = result.stdout + result.stderr;
    expect(result.status, output).toBe(code);
    return output;
  };
  const doorClient = async () => {
    const issued = holo(
      [
        'clients',
        'issue',
        'move',
        '--scopes',
        'archive:read,archive:write,share:manage',
        '--local',
      ],
      { persistTo }
    );
    const key = /^secret: (.+)$/m.exec(issued.stdout)?.[1];
    if (!key) throw new Error('Local client issue failed');
    doorState.secrets.push(key);
    const door = await startAbandonDoorTracked(() => startDoor({ persistTo }), doorState);
    const client = await connectAbandonClientTracked(() => connectClient(door.url, key), doorState);
    return (name: string, input: Record<string, unknown>) =>
      client.callTool({ name, arguments: input });
  };
  const mark = join(paths.root, 'rehearsal/local.abandoned.json');
  const checkpoint = paths.rehearsal('local');
  return {
    run,
    args,
    paths,
    mark,
    checkpoint,
    db,
    persistTo,
    documentId,
    otherId,
    fileId,
    blob,
    options,
    doorClient,
    documents,
  };
}

it(
  'AC-1/2/5/6 marks and fences a real partial copy, preserves the old rows and bytes, and clears only after emptying',
  async () => {
    const {
      run,
      paths,
      mark,
      checkpoint,
      db,
      persistTo,
      documentId,
      blob,
      options,
      doorClient,
      documents,
    } = await partialCopy();
    const call = await doorClient();
    const state = () =>
      withOld(paths.pg, async (sql) => ({
        docs: await sql`select * from documents order by id`,
        files: await sql`select * from file_objects order by id`,
        bytes: readFileSync(blob.path),
      }));
    const before = await state();
    const copy = (await documents()).results;
    const record = readFileSync(checkpoint);
    const output = run(0);
    expect(output).toMatch(/old system is the truth/i);
    expect(output).toMatch(/2 documents.*1 file.*all present/i);
    expect(output).toMatch(/abandoned.*1 document/i);
    expect(await state()).toEqual(before);
    const first = readFileSync(mark, 'utf8');
    const since = JSON.parse(first).abandoned_at;
    expect(Date.parse(since)).toBeGreaterThan(0);
    expect(JSON.parse(first)).toMatchObject({
      stages: ['export'],
      archive: { documents: 1, file_objects: 0 },
    });
    const mtime = statSync(mark).mtimeMs;
    const paused = await readArchiveStatus({ persistTo });
    expect(paused.pausedAt).toBeTruthy();
    expect(paused.lastSeq).toBe(1);
    expect((await call('store_document', { title: 'Late', content: 'Too late' })).isError).toBe(
      true
    );
    expect((await call('get_document', { documentId })).structuredContent).toMatchObject({
      title: 'Copied',
      content: 'Original 文',
    });
    expect((await documents()).results).toEqual(copy);
    expect(run(0)).toContain(`already abandoned since ${since}`);
    expect(statSync(mark).mtimeMs).toBe(mtime);
    expect(readFileSync(mark, 'utf8')).toBe(first);
    const continued = holo(
      ['migrate', 'rehearse', '--env', 'local', '--dataset', 'fixture', '--snapshot', paths.root],
      { persistTo }
    );
    expect(continued.status).toBe(2);
    expect(continued.stderr).toMatch(/local\.abandoned\.json.*--clear/);
    await expect(rehearse({ ...options, stages: [EXPORT_STAGE] })).rejects.toThrow(/abandoned/);
    expect(readFileSync(checkpoint)).toEqual(record);
    expect(run(2, '--clear')).toMatch(/new local archive/i);
    expect(await readArchiveStatus({ persistTo })).toEqual(paused);
    expect(readFileSync(mark, 'utf8')).toBe(first);
    await db.prepare('DELETE FROM documents').run();
    await db
      .prepare(
        "INSERT INTO file_objects(id,content_hash,byte_size,created_at) VALUES(?,?,?,datetime('now'))"
      )
      .bind(randomUUID(), blob.sha256, blob.byteLength)
      .run();
    expect(run(2, '--clear')).toMatch(/new local archive/i);
    expect(readFileSync(checkpoint)).toEqual(record);
    await db.prepare('DELETE FROM file_objects').run();
    expect(JSON.parse(run(0, '--clear', '--json'))).toMatchObject({ cleared: true });
    expect(existsSync(mark)).toBe(false);
    expect(existsSync(checkpoint)).toBe(false);
    expect((await readArchiveStatus({ persistTo })).pausedAt).toBeNull();
    expect(
      (await call('store_document', { title: 'Fresh', content: 'Writable' })).structuredContent
    ).toMatchObject({ title: 'Fresh' });
    expect((await rehearse({ ...options, stages: [EXPORT_STAGE] })).alreadyComplete).toEqual([
      'export',
    ]);
  },
  timeout
);

it(
  'AC-3 checks title, text, sharing, extra documents and missing proof even without a window',
  async () => {
    const { run, paths, mark, persistTo, documentId, doorClient } = await partialCopy();
    const call = await doorClient();
    const refuse = async (count: number) => {
      const output = run(2);
      expect(output).toContain(`${count} archive-only document`);
      expect(output).toMatch(/way.back/i);
      expect(existsSync(mark)).toBe(false);
      expect((await readArchiveStatus({ persistTo })).pausedAt).toBeNull();
    };
    renameSync(paths.bundle, `${paths.bundle}-away`);
    await refuse(1);
    renameSync(`${paths.bundle}-away`, paths.bundle);
    for (const change of [{ title: 'Changed' }, { title: 'Copied', content: 'Revised' }]) {
      expect((await call('update_document', { documentId, ...change })).isError).not.toBe(true);
      await refuse(1);
    }
    expect(
      (await call('update_document', { documentId, content: 'Original 文' })).isError
    ).not.toBe(true);
    expect((await call('share_document', { documentId })).isError).not.toBe(true);
    await refuse(1);
    expect(
      (await call('store_document', { title: 'Extra', content: 'Only here' })).isError
    ).not.toBe(true);
    await refuse(2);
  },
  timeout
);

it(
  'AC-3 refuses a journal change alone and preserves an existing pause',
  async () => {
    const { run, mark, persistTo, doorClient } = await partialCopy();
    await doorClient();
    const start = await startJournal({ persistTo });
    expect(holo(['clients', 'revoke', 'move', '--local'], { persistTo }).status).toBe(0);
    const paused = await pauseArchive({ persistTo });
    expect(paused.counts['client-key']).toBe(1);
    const output = run(2);
    expect(output).toMatch(/1 journal.*way.back/is);
    expect(output).toContain(`holo archive journal-start --replace ${start.windowId}`);
    expect(await readArchiveStatus({ persistTo })).toEqual(paused);
    expect(existsSync(mark)).toBe(false);
  },
  timeout
);

it(
  'AC-3 catches a save between status and pause, then opens the archive again',
  async () => {
    const { args, paths, mark, persistTo, doorClient } = await partialCopy();
    const call = await doorClient();
    await startJournal({ persistTo });
    await withOld(paths.pg, async (sql, url) => {
      let stopped: Promise<unknown[]> | undefined;
      let output = '';
      await sql.begin(async (tx) => {
        await tx`lock table documents in access exclusive mode`;
        const child = spawn(
          join(root, 'bin/holo'),
          [...args, '--source', url, '--blobs', paths.blobs],
          {
            env: { ...process.env, HOLO_ARCHIVE_PERSIST_TO: persistTo },
          }
        );
        stopped = once(child, 'close');
        child.stderr.on('data', (chunk) => {
          output += chunk;
        });
        child.stdout.on('data', (chunk) => {
          output += chunk;
        });
        await expect
          .poll(
            async () => {
              const [row] =
                await sql`select count(*)::int as n from pg_locks where relation='documents'::regclass and not granted`;
              return row?.n;
            },
            { timeout: 15_000 }
          )
          .toBe(1);
        expect(
          (await call('store_document', { title: 'Late', content: 'Before pause' })).isError
        ).not.toBe(true);
      });
      expect((await stopped)?.[0], output).toBe(2);
      expect(output).toMatch(/1 journal/);
    });
    expect(existsSync(mark)).toBe(false);
    expect((await readArchiveStatus({ persistTo })).pausedAt).toBeNull();
  },
  timeout
);

it(
  'AC-4 names missing and altered files and missing documents without a pause or mark',
  async () => {
    const { paths, run, mark, blob, fileId, otherId, persistTo } = await partialCopy();
    await withOld(paths.pg, async (sql, url) => {
      const check = (id: string) => {
        const output = run(1, '--source', url, '--blobs', paths.blobs);
        expect(output).toContain(id);
        expect(output).not.toMatch(/all present|safe to discard/i);
        expect(existsSync(mark)).toBe(false);
      };
      const bytes = readFileSync(blob.path);
      renameSync(paths.blobs, `${paths.blobs}-away`);
      check(fileId);
      renameSync(`${paths.blobs}-away`, paths.blobs);
      writeFileSync(blob.path, Buffer.alloc(bytes.length));
      check(fileId);
      unlinkSync(blob.path);
      check(fileId);
      writeFileSync(blob.path, bytes);
      await sql`delete from file_objects where id=${fileId}`;
      check(fileId);
      await sql`delete from documents where id=${otherId}`;
      check(otherId);
      await sql`insert into documents(title) values ('Replacement')`;
      check(otherId);
    });
    expect((await readArchiveStatus({ persistTo })).pausedAt).toBeNull();
  },
  timeout
);

it(
  'AC-3 reports one failure if the archive cannot reopen after a refused abandonment',
  async () => {
    const { paths, run, mark, db, persistTo } = await partialCopy();
    renameSync(paths.bundle, `${paths.bundle}-away`);
    // Exercise a real D1 constraint failure in the final resume, after the
    // dirty-copy check. A refusal printed before cleanup would emit two replies.
    await db
      .prepare('ALTER TABLE archive_control ADD COLUMN hold INTEGER CHECK (paused_at IS NOT NULL)')
      .run();
    const report = JSON.parse(run(4, '--json'));
    expect(report.message).toMatch(/resume|reopen/i);
    expect(existsSync(mark)).toBe(false);
    expect((await readArchiveStatus({ persistTo })).pausedAt).toBeTruthy();
  },
  timeout
);

it(
  'AC-1/6 fails closed for an unreadable archive and can finish after an interrupted pause',
  async () => {
    const { paths, args, run, mark, persistTo } = await partialCopy();
    expect(holo(args, { persistTo: join(paths.root, 'unmigrated') }).status).toBe(4);
    expect(existsSync(mark)).toBe(false);
    const paused = await pauseArchive({ persistTo });
    const report = JSON.parse(run(0, '--json'));
    expect(report).toMatchObject({
      old_system: { documents: 2, files: 1 },
      archive: { documents: 1 },
    });
    expect(await readArchiveStatus({ persistTo })).toEqual(paused);
    expect(existsSync(mark)).toBe(true);
  },
  timeout
);

it(
  'AC-6 refuses production, unknown or ambiguous targets before opening either side',
  () => {
    for (const flags of [
      [],
      ['--env', 'production'],
      ['--env=unknown'],
      ['--local'],
      ['--env', 'preview', '--local'],
      ['--env', 'production', '--env', 'preview'],
    ]) {
      const result = holo(['migrate', 'abandon', '--snapshot', 'missing', ...flags], {
        env: { HOLO_ARCHIVE_PERSIST_TO: undefined },
      });
      expect(result.status).toBe(2);
      expect(result.stderr).toContain('holo migrate abandon --snapshot');
      expect(result.stderr).not.toContain('unknown subcommand');
    }
    expect(holo(['migrate', '--help']).stderr).toMatch(/abandon.*pause/);
  },
  timeout
);

it(
  'AC-5 cannot use --clear to resume a paused archive without an abandonment mark',
  async () => {
    const { persistTo, run, checkpoint, mark } = await partialCopy();
    const record = readFileSync(checkpoint);
    const paused = await pauseArchive({ persistTo });
    expect(run(2, '--clear')).toMatch(/no abandonment mark/i);
    expect(await readArchiveStatus({ persistTo })).toEqual(paused);
    expect(existsSync(mark)).toBe(false);
    expect(readFileSync(checkpoint)).toEqual(record);
  },
  timeout
);
