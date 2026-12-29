import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  statSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { expect, it } from 'vitest';
import { connectClient, r2Object } from '../../../../archive/tests/harness/door-harness.ts';
import { d1Rows, holo } from '../../../../archive/tests/harness/holo-cli.ts';
import { selectPublicArticle } from '../../../src/http/article.ts';
import {
  openCollection,
  pauseArchive,
  readArchiveStatus,
  resumeArchive,
  startJournal,
} from '../../../src/migrate/archive-journal.ts';
import { pgTool } from '../../../src/migrate/local-cluster.ts';
import { takeSnapshot } from '../../../src/migrate/snapshot.ts';
import { snapshotPaths } from '../../../src/migrate/snapshot-layout.ts';
import { abandonmentPath } from '../../../src/migrate/way-back/abandon.ts';
import { openOldSide, readServingSide } from '../../../src/migrate/way-back/old-side.ts';
import { readBack } from '../../../src/migrate/way-back/rehearse-way-back.ts';
import { requirePlatformIt } from '../helpers/require-platform-it.ts';
import { dropDatabase, type RehearsalWorld, using, withRehearsalWorld } from './harness.ts';
import { call } from './old-system/service.ts';

requirePlatformIt('AWB-004');
const timeout = 300_000;
const cli = resolve(import.meta.dirname, '../../../../../bin/holo');

function command(
  w: RehearsalWorld,
  options: { source?: string; update?: string; withdraw?: string; flags?: string[] } = {}
) {
  return [
    'migrate',
    'rehearse-way-back',
    '--source',
    options.source ?? w.url,
    ...(options.source ? [] : ['--blobs', w.blobs]),
    '--old',
    join(w.root, 'old'),
    '--update',
    options.update ?? w.updated,
    '--withdraw',
    options.withdraw ?? w.withdrawn,
    ...(options.flags ?? ['--local']),
  ];
}

function files(root: string) {
  return readdirSync(root, { recursive: true, encoding: 'utf8' })
    .map((name) => join(root, name))
    .filter((path) => statSync(path).isFile())
    .sort();
}
function fingerprint(root: string) {
  const hash = createHash('sha256');
  for (const path of files(root)) hash.update(path).update(readFileSync(path));
  return hash.digest('hex');
}
function privateRun(w: RehearsalWorld, text: string) {
  expect(
    [w.key, w.withdrawnToken, w.keptToken].some((secret) => text.includes(secret)),
    'private value in output'
  ).toBe(false);
  expect(/holo_[\w-]{43}/.test(text), 'client secret exposed').toBe(false);
}
function run(w: RehearsalWorld, args = command(w), key = w.key) {
  const result = holo(args, {
    persistTo: w.persistTo,
    env: { HOLO_ARCHIVE_KEY: key, DATABASE_URL: undefined },
  });
  privateRun(w, result.stdout + result.stderr);
  return result;
}
async function snapshot(w: RehearsalWorld) {
  const to = join(w.root, 'snapshot');
  await takeSnapshot({ source: w.url, blobs: w.blobs, to, watchSeconds: 1, print: () => {} });
  return to;
}

// Fault only the temporary old-door launch. Every other invocation still
// executes the real Bun binary with the disposable test's environment.
async function withOldDoorLaunch<T>(
  w: RehearsalWorld,
  behavior: 'slow' | 'unavailable',
  work: (attempted: string) => Promise<T> | T
) {
  const originalPath = process.env.PATH;
  if (!originalPath) throw new Error('Missing test PATH');
  const bin = join(w.root, 'old-door-launch');
  mkdirSync(bin);
  const launcher = join(bin, 'bun');
  const action = behavior === 'slow' ? 'read -r -t 21 ignored || true' : 'exit 71';
  writeFileSync(
    launcher,
    '#!/bin/bash\n' +
      'if [[ "$1" == */way-back/old-door.ts ]]; then\n' +
      '  : > "$0.attempted"\n' +
      `  ${action}\n` +
      'fi\n' +
      'real_bun="$(PATH="${PATH#*:}" command -v bun)"\n' +
      'exec "$real_bun" "$@"\n',
    { mode: 0o700 }
  );
  try {
    process.env.PATH = `${bin}:${originalPath}`;
    return await work(`${launcher}.attempted`);
  } finally {
    process.env.PATH = originalPath;
  }
}

it(
  'S12 returns a snapshot with a full page of large unchanged documents',
  async () => {
    const record = '# Survey export\n"Station","Observation"\n"Coast","Heavy rain"\n\n';
    const body = record.repeat(Math.floor((1_950_000 - 1) / record.length));
    await withRehearsalWorld(
      async (w) => {
        const source = await snapshot(w);
        const before = fingerprint(source);
        const client = await connectClient(w.door, w.key);
        try {
          const list = await call(client, 'list_documents', { limit: 1 });
          expect(Array.isArray(list.structuredContent?.documents)).toBe(true);
          const missing = await call(client, 'update_document', { documentId: randomUUID() });
          expect(missing.isError).toBe(true);
          const first = missing.content[0];
          expect(first?.type === 'text' && JSON.parse(first.text).code).toBe('NOT_FOUND');
        } finally {
          await client.close();
        }
        const result = run(w, command(w, { source, flags: ['--local', '--json'] }));
        expect(result.status, result.stderr).toBe(0);
        const verdict = JSON.parse(result.stdout);
        expect(verdict.steps).toEqual(
          JSON.parse(holo(['migrate', 'way-back', '--json']).stdout).steps
        );
        expect(verdict.checks).toHaveLength(6);
        expect(fingerprint(source)).toBe(before);
        const status = await readArchiveStatus(w);
        expect(status.pausedAt).toBeTruthy();
        const copy = await openOldSide(join(w.root, 'old'));
        try {
          expect(await readServingSide(copy)).toMatchObject({
            side: 'old-system',
            windowId: status.windowId,
          });
          expect(await selectPublicArticle(copy.sql, w.withdrawnToken)).toBeNull();
          expect(await copy.sql`SELECT name FROM revoked_client_keys`).toHaveLength(1);
          const [unchanged] = await copy.sql`
          SELECT count(*)::int AS n FROM documents
          WHERE id::text LIKE '00000000-0000-4000-8000-%' AND content = ${body}
        `;
          expect(unchanged?.n).toBe(8);
        } finally {
          await copy.close();
        }
      },
      {
        beforeLoad: async (sql) => {
          for (let index = 0; index < 16; index += 1) {
            const id = `00000000-0000-4000-8000-${String(index).padStart(12, '0')}`;
            await sql`
            INSERT INTO documents (id, title, content, status, is_public, created_at)
            VALUES (${id}, 'Synthetic survey', ${index < 8 ? 'Short survey' : body}, 'published',
              false, date_trunc('milliseconds', now()))
          `;
          }
        },
      }
    );
  },
  timeout
);

function keys(w: RehearsalWorld) {
  return d1Rows(
    w.persistTo,
    'SELECT clientId,name,revoked_at,last_used_at FROM client_keys ORDER BY name'
  );
}

it(
  'S12 identifies a failed start door check without exposing connection details',
  async () => {
    await withRehearsalWorld(async (w) => {
      const source = await snapshot(w);
      const before = fingerprint(source);
      const status = await readArchiveStatus(w);
      await w.stopDoor();
      const result = run(w, command(w, { source, flags: ['--local', '--json'] }));
      expect(result.status).toBe(4);
      expect(result.stderr.includes(source) || result.stderr.includes(w.url)).toBe(false);
      expect(JSON.parse(result.stderr)).toEqual({
        ok: false,
        message: 'Could not check the rehearsal archive door admission.',
        steps: [],
        checks: [],
        deliveries: [],
      });
      expect(await readArchiveStatus(w)).toEqual(status);
      expect(fingerprint(source)).toBe(before);
      expect(existsSync(join(w.root, 'old'))).toBe(false);
    });
  },
  timeout
);

it(
  'AC-1/2/3/4 returns all six real changes on a snapshot, in the printed order, preserving other links',
  async () => {
    await withRehearsalWorld(async (w) => {
      const source = await snapshot(w);
      const before = fingerprint(source);
      const printed = holo(['migrate', 'way-back']).stdout.match(/^\d+\. .+$/gm);
      const result = run(w, command(w, { source }));
      expect(result.status, result.stderr).toBe(0);
      const output = result.stdout;
      expect(output.match(/^\d+\. .+$/gm)).toEqual(printed);
      expect(output).toMatch(/1\. journal[\s\S]*revoked way-back-[\s\S]*2\. pause/);
      const lines = output.match(/^came back: .+$/gm);
      expect(lines).toHaveLength(6);
      for (const kind of [
        'save',
        'update',
        'figure file',
        'withdrawal',
        'delivered research document',
        'key revocation',
      ])
        expect(
          lines?.some((line) => line.startsWith(`came back: ${kind} `)),
          kind
        ).toBe(true);
      expect(output).toContain('KEY_REVOKED');
      expect(output.trim().split('\n').at(-1)).toMatch(/old system is the truth again/i);
      expect(fingerprint(source)).toBe(before);
      const status = await readArchiveStatus(w);
      expect(status.pausedAt).toBeTruthy();
      expect(status.counts).toEqual({ content: 4, share: 2, asset: 2, 'client-key': 1 });
      const clientKeys = keys(w);
      expect(clientKeys).toHaveLength(2);
      const key = clientKeys.find((row) => row.name !== 'operator');
      expect(key?.revoked_at).toBeTruthy();
      const events = d1Rows(
        w.persistTo,
        `SELECT op FROM mutation_journal WHERE seq > ${status.startSeq} ORDER BY seq`
      );
      expect(events.at(-1)?.op).toBe('revoke');
      const dir = join(w.root, 'old');
      expect(existsSync(join(dir, 'pg/postmaster.pid'))).toBe(false);
      const transcript = readFileSync(
        join(dir, 'way-back', String(status.windowId), 'transcript.json'),
        'utf8'
      );
      privateRun(w, transcript);
      expect(JSON.parse(transcript).steps.map((step: { line: string }) => step.line)).toEqual(
        printed
      );
      const copy = await openOldSide(dir);
      try {
        expect(await readServingSide(copy)).toMatchObject({
          side: 'old-system',
          windowId: status.windowId,
        });
        const { sql } = copy;
        const saved =
          await sql`SELECT id,title,content,share_token FROM documents WHERE is_public AND id<> ${w.kept}`;
        expect(saved).toHaveLength(1);
        expect((await selectPublicArticle(sql, saved[0]?.share_token))?.content).toEqual(
          saved[0]?.content
        );
        expect(await selectPublicArticle(sql, w.withdrawnToken)).toBeNull();
        const [edit] = await sql`SELECT title,content FROM documents WHERE id=${w.updated}`;
        expect(edit?.content).toMatch(/^A heron, first draft\n.+/);
        expect(await sql`SELECT name FROM revoked_client_keys`).toMatchObject([
          { name: key?.name },
        ]);
        const archive = await connectClient(w.door, w.key);
        try {
          for (const id of [w.kept, w.imported]) {
            const original = await using(w.url, (s) => s`SELECT * FROM documents WHERE id=${id}`);
            expect(
              JSON.stringify(await sql`SELECT * FROM documents WHERE id=${id}`) ===
                JSON.stringify(original)
            ).toBe(true);
            const answer = (await call(archive, 'get_document', { documentId: id }))
              .structuredContent;
            expect(answer?.content).toBe(original[0]?.content);
            expect(answer?.title).toBe(original[0]?.title);
            if (id === w.kept) {
              expect(answer?.shareToken === w.keptToken && answer.isPublic === true).toBe(true);
              expect((await selectPublicArticle(sql, w.keptToken))?.content).toBe(
                original[0]?.content
              );
            }
          }
        } finally {
          await archive.close();
        }
        const deliveries = d1Rows(
          w.persistTo,
          `SELECT d.deliveryId, d.documentId, d.localRunId, a.file_object_id, f.r2_key, x.writer_client_id, x.title, x.content
        FROM fulcrum_deliveries d JOIN document_assets a ON a.document_id=d.documentId
        JOIN documents x ON x.id=d.documentId JOIN file_objects f ON f.id=a.file_object_id ORDER BY d.deliveredAt`
        );
        expect(deliveries).toHaveLength(2);
        const directory = join(dir, 'way-back', String(status.windowId));
        const collections = readdirSync(directory).filter((name) => name.startsWith('collection-'));
        expect(collections).toHaveLength(1);
        const collection = await openCollection(join(directory, String(collections[0])));
        expect(collection.manifest.notReconciled.fulcrum_deliveries).toBe(2);
        const counted = new Map<string, string>();
        for await (const row of collection.rows('deliveries'))
          counted.set(row.deliveryId, row.documentId);
        expect(deliveries[0]?.localRunId).toMatch(/no run/i);
        const expected: Parameters<typeof readBack>[3]['figure'][] = [];
        for (const row of deliveries) {
          expect(counted.get(String(row.deliveryId))).toBe(row.documentId);
          expect(row.writer_client_id).toBe(key?.clientId);
          expect(output).toContain(String(row.file_object_id));
          expect(output).toContain(`delivery ${row.deliveryId} counted, not returned`);
          const [file] =
            await sql`SELECT f.content_hash,d.content FROM document_assets a JOIN file_objects f ON f.id::text=a.file_object_id
          JOIN documents d ON d.id::text=a.document_id WHERE a.document_id=${String(row.documentId)} AND a.file_object_id=${String(row.file_object_id)}`;
          expect(file?.content).toBe(row.content);
          const object = await r2Object(w.persistTo, String(row.r2_key));
          expect(object.found).toBe(true);
          expect(copy.blobs.get(file?.content_hash)).toEqual(Buffer.from(object.bytes));
          const sources = d1Rows(
            w.persistTo,
            `SELECT title,url FROM sources WHERE source_kind='web' AND document_id='${row.documentId}' ORDER BY url`
          );
          expect(sources).toHaveLength(row === deliveries[0] ? 0 : 2);
          expect(
            Array.from(
              await sql`SELECT title,url FROM sources WHERE source_kind='web' AND document_id=${String(row.documentId)} ORDER BY url`
            )
          ).toEqual(sources);
          expected.push({
            id: String(row.documentId),
            title: String(row.title),
            content: String(row.content),
            fileId: String(row.file_object_id),
            bytes: Buffer.from(object.bytes),
            sources: sources.map(({ title, url }) => ({ title: String(title), url: String(url) })),
          });
        }
        const [figure, research] = expected;
        const [withdraw] = await sql`SELECT title,content FROM documents WHERE id=${w.withdrawn}`;
        const doc = saved[0];
        if (!doc || !edit || !withdraw || !figure || !research)
          throw new Error('Incomplete return');
        // F4: present one wrong expectation at a time to the real old door.
        // No SQL mutation and no need to retain the run secret. A fresh web
        // bearer would work, so the final probe must reject it as unrevoked.
        const input = { update: w.updated, withdraw: w.withdrawn, key: w.key };
        const start = { update: edit, withdraw, token: w.withdrawnToken };
        const changes = {
          name: String(key?.name),
          secret: randomUUID(),
          figure,
          research,
          updated: String(edit.content),
          saved: {
            id: String(doc.id),
            title: String(doc.title),
            content: String(doc.content),
            shareToken: String(doc.share_token),
          },
        };
        // A cold startup must not hide the incorrect save behind a door error.
        await withOldDoorLaunch(w, 'slow', async (attempted) => {
          const started = performance.now();
          await expect(
            readBack(copy, input, start, {
              ...changes,
              saved: { ...changes.saved, content: 'Missing save' },
            })
          ).rejects.toThrow('Missing or incorrect save on the old system.');
          expect(existsSync(attempted)).toBe(true);
          expect(performance.now() - started).toBeGreaterThanOrEqual(21_000);
        });
        for (const [kind, change, before] of [
          ['save', { saved: { ...changes.saved, shareToken: w.keptToken } }, start],
          ['update', { updated: 'Missing edit' }, start],
          ['withdrawal', {}, { ...start, token: w.keptToken }],
          [
            'delivered research document',
            { research: { ...research, sources: research.sources.slice(1) } },
            start,
          ],
          ['key revocation', {}, start],
        ] as const) {
          await expect(readBack(copy, input, before, { ...changes, ...change })).rejects.toThrow(
            `Missing or incorrect ${kind} on the old system.`
          );
        }
      } finally {
        await copy.close();
      }
    });
  },
  timeout
);

async function refused(w: RehearsalWorld, reason: RegExp, args = command(w), key = w.key) {
  const status = await readArchiveStatus(w);
  const before = keys(w);
  const result = run(w, [...args, '--json'], key);
  expect(result.status).toBe(2);
  expect(result.stderr).not.toMatch(/unknown subcommand/);
  expect(JSON.parse(result.stderr).message).toMatch(reason);
  expect(existsSync(join(w.root, 'old'))).toBe(false);
  expect(await readArchiveStatus(w)).toEqual(status);
  expect(keys(w)).toEqual(before);
}

it(
  'AC-5 refuses unknown, overlapping or unshared ids, unsafe targets, and missing or insufficient pause keys',
  async () => {
    await withRehearsalWorld(async (w) => {
      await refused(w, /HOLO_ARCHIVE_KEY/, command(w), '');
      await refused(w, /production|rehearsal/i, command(w, { flags: ['--env', 'production'] }));
      await refused(w, /update/i, command(w, { update: randomUUID() }));
      await refused(w, /withdraw/i, command(w, { withdraw: randomUUID() }));
      await refused(w, /different|distinct/i, command(w, { update: w.withdrawn }));
      await refused(w, /shared|live link/i, command(w, { withdraw: w.imported }));
      const reader = holo(['clients', 'issue', 'reader', '--local', '--scopes', 'archive:read'], w);
      const key = /^secret: (.+)$/m.exec(reader.stdout)?.[1];
      if (!key) throw new Error('Missing reader');
      await refused(w, /archive:write/, command(w), key);
    });
  },
  timeout
);

it(
  'AC-5 refuses an abandoned snapshot, a pause, a stale replacement and changes inside a window',
  async () => {
    await withRehearsalWorld(async (w) => {
      const source = await snapshot(w);
      const before = fingerprint(source);
      await refused(w, /live link/i, command(w, { source, withdraw: w.imported }));
      expect(fingerprint(source)).toBe(before);
      const mark = abandonmentPath(snapshotPaths(source), 'local');
      mkdirSync(dirname(mark), { recursive: true });
      writeFileSync(mark, JSON.stringify({ env: 'local', abandoned_at: new Date().toISOString() }));
      await refused(w, /abandon/i, command(w, { source }));
      await pauseArchive(w);
      await refused(w, /paused/i);
      await resumeArchive(w);
      const { windowId } = await startJournal(w);
      if (!windowId) throw new Error('No window');
      await refused(
        w,
        /replace|window/i,
        command(w, { flags: ['--local', '--replace', randomUUID()] })
      );
      const issue = holo(
        ['clients', 'issue', 'departed', '--scopes', 'archive:read', '--local'],
        w
      );
      expect(issue.status).toBe(0);
      expect(holo(['clients', 'revoke', 'departed', '--local'], w).status).toBe(0);
      await refused(w, /window/i, command(w, { flags: ['--local', '--replace', windowId] }));
      await refused(w, /window/i);
    });
  },
  timeout
);

async function edit(w: RehearsalWorld, name: string, args: Record<string, string>) {
  const client = await connectClient(w.door, w.key);
  try {
    expect((await call(client, name, args)).isError).toBeFalsy();
  } finally {
    await client.close();
  }
}
it(
  'AC-5 refuses a different named document and an archive-only document before opening a window',
  async () => {
    await withRehearsalWorld(async (w) => {
      await edit(w, 'update_document', {
        documentId: w.updated,
        content: 'Changed before the switch',
      });
      await refused(w, /differ|mismatch/i);
      await edit(w, 'update_document', { documentId: w.updated, content: 'A heron, first draft' });
      await edit(w, 'store_document', { title: 'Only here', content: 'No old copy' });
      await refused(w, /archive.only|missing|extra/i);
    });
  },
  timeout
);

async function dropLoopbackCopy(w: RehearsalWorld) {
  const dir = join(w.root, 'old');
  if (existsSync(join(dir, 'old-side.json'))) {
    const copy = await openOldSide(dir);
    await copy.close();
    await dropDatabase(copy.databaseUrl);
  }
}

// Break real dependencies at visible step boundaries, without altering journal rows.
async function interrupt(w: RehearsalWorld, step: string, effect: () => Promise<void>) {
  const child = spawn(cli, command(w), {
    env: { ...process.env, HOLO_ARCHIVE_KEY: w.key, HOLO_ARCHIVE_PERSIST_TO: w.persistTo },
  });
  const closed = once(child, 'close');
  let output = '',
    action: Promise<void> | undefined;
  child.stderr.on('data', (chunk) => {
    output += chunk;
  });
  child.stdout.on('data', (chunk) => {
    output += chunk;
    if (!action && output.includes(step)) action = effect();
  });
  const [code] = await closed;
  await action;
  await dropLoopbackCopy(w);
  privateRun(w, output);
  expect(action, output).toBeDefined();
  expect(code, output).toBe(1);
  expect(output).not.toMatch(/came back:|truth again/i);
  return output;
}
it(
  'AC-6 names missing figure bytes even after successful reconciliation and authority',
  async () => {
    await withRehearsalWorld(async (w) => {
      const output = await interrupt(w, '6. authority', async () => {
        for (const path of files(join(w.root, 'old', 'blobs')))
          if (!path.endsWith(w.heldFile.sha256)) unlinkSync(path);
      });
      expect(output).toMatch(/figure file.*missing|missing.*figure file/i);
      expect(keys(w).every((row) => row.name === 'operator' || row.revoked_at)).toBe(true);
    });
  },
  timeout
);
it(
  'AC-6 closes its key on a mid-run door failure',
  async () => {
    await withRehearsalWorld(async (w) => {
      const output = await interrupt(w, '1. journal', w.stopDoor);
      expect(output).toMatch(/save|door/i);
      const issued = keys(w).filter((row) => row.name !== 'operator');
      expect(issued).toHaveLength(1);
      expect(issued[0]?.revoked_at).toBeTruthy();
    });
  },
  timeout
);

it(
  'AC-1/2/5 replaces a named window after a fresh load and returns a single JSON verdict on loopback',
  async () => {
    await withRehearsalWorld(
      async (w) => {
        const { windowId } = await readArchiveStatus(w);
        if (!windowId) throw new Error('No window before load');
        await refused(w, /window/i);
        const result = run(w, command(w, { flags: ['--local', '--replace', windowId, '--json'] }));
        try {
          expect(result.status, result.stderr).toBe(0);
          const report = JSON.parse(result.stdout);
          expect(report.ok).toBe(true);
          expect(report.steps).toEqual(
            JSON.parse(holo(['migrate', 'way-back', '--json']).stdout).steps
          );
          expect(report.checks).toHaveLength(6);
          expect(report.deliveries).toHaveLength(2);
          expect((await readArchiveStatus(w)).windowId).not.toBe(windowId);
          expect(
            (await using(w.url, (s) => s`SELECT count(*)::int AS n FROM documents`))[0]?.n
          ).toBe(4);
        } finally {
          await dropLoopbackCopy(w);
        }
      },
      { windowBeforeLoad: true }
    );
  },
  timeout
);

it(
  'AC-6 gives the exact revoke command when the archive pauses before cleanup',
  async () => {
    await withRehearsalWorld(async (w) => {
      const output = await interrupt(w, '1. journal', async () => {
        await pauseArchive(w);
      });
      const issued = keys(w).filter((row) => row.name !== 'operator');
      expect(issued).toHaveLength(1);
      expect(issued[0]?.revoked_at).toBeNull();
      const name = String(issued[0]?.name);
      expect(output).toContain(
        `Could not confirm revocation. Once the archive accepts writes, run holo clients revoke ${name} --local`
      );
      await resumeArchive(w);
      expect(holo(['clients', 'revoke', name, '--local'], w).status).toBe(0);
      expect(keys(w).find((row) => row.name === name)?.revoked_at).toBeTruthy();
    });
  },
  timeout
);

function isolatedRehearsal(w: RehearsalWorld, args: string[]) {
  const child = spawn(cli, args, {
    detached: true,
    env: { ...process.env, HOLO_ARCHIVE_KEY: w.key, HOLO_ARCHIVE_PERSIST_TO: w.persistTo },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const closed = once(child, 'close');
  let stdout = '',
    stderr = '';
  child.stdout.on('data', (chunk) => {
    stdout += chunk;
  });
  child.stderr.on('data', (chunk) => {
    stderr += chunk;
  });
  const pid = child.pid;
  const group = (id: number) =>
    Number(execFileSync('ps', ['-p', String(id), '-o', 'pgid='], { encoding: 'utf8' }));
  if (!pid || pid <= 1 || group(pid) !== pid || group(process.pid) === pid) {
    child.kill('SIGKILL');
    throw new Error('Test CLI must lead an isolated process group');
  }
  return {
    output: () => stdout + stderr,
    async stop(signal: 'SIGHUP' | 'SIGINT' | 'SIGKILL' | 'inner') {
      if (signal === 'inner') {
        const worker = Number(
          execFileSync('pgrep', ['-P', String(pid), '-f', 'way-back/rehearse-way-back.ts'], {
            encoding: 'utf8',
          })
        );
        if (!(worker > 1)) throw new Error('Missing rehearsal worker');
        process.kill(worker, 'SIGKILL');
      } else {
        process.kill(-pid, signal);
      }
      const [code, received] = await closed;
      privateRun(w, stdout + stderr);
      if (signal !== 'inner') expect(received).toBe(signal);
      return { code, stdout, stderr };
    },
    async cleanup() {
      if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL');
      await closed;
    },
  };
}

it.each(['SIGINT', 'SIGHUP', 'inner'] as const)(
  'F1 AC-6 protects the issued JSON key on %s interruption',
  async (signal) => {
    await withRehearsalWorld(async (w) => {
      const test = isolatedRehearsal(w, [...command(w), '--json']);
      const runKey = () => keys(w).find((row) => row.name !== 'operator');
      try {
        await expect.poll(runKey, { timeout: 30_000 }).toMatchObject({
          name: expect.stringMatching(/^way-back-/),
          revoked_at: null,
        });
        const { code, stdout, stderr } = await test.stop(signal);
        const key = runKey();
        expect(key).toBeDefined();
        expect(stdout).toBe('');
        if (signal === 'inner') {
          expect(code).toBe(1);
          const result = JSON.parse(stderr.trim().split('\n').at(-1) ?? '');
          expect(result).toMatchObject({
            ok: false,
            message: expect.stringMatching(/archive changes/i),
          });
          expect(result.message).toContain(`holo clients revoke ${key?.name} --local`);
        }
        if (!key?.revoked_at) expect(stderr).toContain(`holo clients revoke ${key?.name} --local`);
      } finally {
        await test.cleanup();
        const key = runKey();
        if (key && !key.revoked_at) holo(['clients', 'revoke', String(key.name), '--local'], w);
        await dropLoopbackCopy(w);
      }
    });
  },
  timeout
);

it.each([
  ['start', 'SIGHUP'],
  ['start', 'SIGKILL'],
  ['read-back', 'SIGHUP'],
  ['read-back', 'SIGKILL'],
] as const)(
  'F2 snapshot %s releases Postgres after %s to the isolated CLI group',
  async (phase, signal) => {
    await withRehearsalWorld(async (w) => {
      const source = await snapshot(w);
      const dir = join(w.root, 'old');
      const pg = join(dir, 'pg');
      const pid = join(pg, 'postmaster.pid');
      const record = join(dir, 'old-side.json');
      const control = (...args: string[]) =>
        spawnSync(pgTool('pg_ctl'), ['-D', pg, ...args]).status;
      const test = isolatedRehearsal(w, command(w, { source }));
      let firstRecord: string | undefined;
      try {
        await expect
          .poll(
            () => {
              if (phase === 'start' && firstRecord === undefined && existsSync(record))
                firstRecord = readFileSync(record, 'utf8');
              const reached =
                phase === 'start'
                  ? firstRecord !== undefined
                  : test.output().includes('6. authority');
              return reached && existsSync(pid) && readFileSync(pid, 'utf8').includes('ready');
            },
            { interval: 5, timeout: 120_000 }
          )
          .toBe(true);
        await test.stop(signal);
        if (phase === 'start') {
          expect(JSON.parse(firstRecord ?? '')).toMatchObject({
            format: 'holocron-old-side/v1',
            databaseUrl: null,
          });
          expect(test.output()).not.toContain('1. journal');
        }
        expect(test.output()).not.toContain('came back:');
        await expect.poll(() => existsSync(pid), { timeout: 10_000 }).toBe(false);
        expect(control('status')).toBe(3);
        const retryArgs = ['migrate', 'roll-back', '--old', dir, '--local'];
        const retry =
          phase === 'read-back' && signal === 'SIGHUP'
            ? await withOldDoorLaunch(w, 'unavailable', (attempted) => {
                const result = run(w, retryArgs);
                expect(result.status, result.stderr).toBe(0);
                expect(existsSync(attempted)).toBe(false);
                return result;
              })
            : run(w, retryArgs);
        if (phase === 'start') {
          expect(retry.status).toBe(2);
          expect(retry.stderr).toMatch(/no matching open archive window/i);
        } else {
          expect(retry.status).toBe(0);
          expect(retry.stdout).toMatch(/already the truth/i);
        }
        expect(control('status')).toBe(3);
      } finally {
        await test.cleanup();
        // Even a failing assertion must release the test's private cluster.
        if (existsSync(pid) && control('status') === 0) control('-m', 'fast', '-w', 'stop');
      }
    });
  },
  timeout
);
