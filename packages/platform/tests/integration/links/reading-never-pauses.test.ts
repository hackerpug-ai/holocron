import { execFileSync, fork, spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import {
  cpSync,
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { join, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import type { D1Database } from '@cloudflare/workers-types';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { getPlatformProxy } from 'wrangler';
import { EXPORT_STAGE } from '../../../src/migrate/export.ts';
import { parseJsonc } from '../../../src/migrate/load/cf-api.ts';
import { startCluster } from '../../../src/migrate/local-cluster.ts';
import { rehearse } from '../../../src/migrate/rehearse.ts';
import { takeSnapshot } from '../../../src/migrate/snapshot.ts';
import { snapshotPaths } from '../../../src/migrate/snapshot-layout.ts';
import { abandonmentPath } from '../../../src/migrate/way-back/abandon.ts';
import { openOldSide, readServingSide } from '../../../src/migrate/way-back/old-side.ts';
import { requirePlatformIt } from '../helpers/require-platform-it.ts';
import { type RehearsalWorld, using, withRehearsalWorld } from '../way-back/harness.ts';

requirePlatformIt('AWR-002');
const root = resolve(import.meta.dirname, '../../../../..');
const cli = join(root, 'bin/holo');
const archive = join(root, 'packages/archive');
const web = join(root, 'packages/web');
const cwd = mkdtempSync(join(root, '.tmp/watch-reader-'));
const server = join(cwd, 'dist/server/wrangler.json');
const config = join(cwd, 'local-archive.json');
const env = {
  PATH: process.env.PATH,
  HOME: process.env.HOME,
  TMPDIR: '/tmp',
  CI: '1',
  NEXT_TELEMETRY_DISABLED: '1',
  WRANGLER_SEND_METRICS: 'false',
  WRANGLER_REGISTRY_PATH: join(cwd, 'registry'),
};

beforeAll(() => {
  // Build the same rehearsal bundle as archive-reader.test.mjs. Only copy the
  // storage bindings into its companion Worker so both readers see the door's local state.
  cpSync(web, cwd, {
    recursive: true,
    filter: (path) =>
      !/\/(?:node_modules|dist|\.next|\.wrangler|\.vinext|\.env.*|\.dev\.vars.*)$/.test(path),
  });
  if (existsSync(join(web, 'node_modules')))
    symlinkSync(join(web, 'node_modules'), join(cwd, 'node_modules'), 'dir');
  execFileSync(
    'corepack',
    [
      JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).packageManager,
      'run',
      'build:worker',
    ],
    {
      cwd,
      env: { ...env, CLOUDFLARE_ENV: 'rehearsal' },
      timeout: 600000,
      stdio: 'pipe',
    }
  );
  const target = JSON.parse(readFileSync(server, 'utf8'));
  expect(target.name).toBe('holocron-web-rehearsal');
  expect(target.vars.ORIGIN_BASE_URL).toBeUndefined();
  expect(target.services).toContainEqual(
    expect.objectContaining({
      binding: 'ARCHIVE',
      entrypoint: 'PublicReader',
      service: 'holocron-archive-rehearsal',
    })
  );
  const { d1_databases, r2_buckets } = parseJsonc(
    readFileSync(join(archive, 'wrangler.jsonc'), 'utf8')
  );
  writeFileSync(
    config,
    JSON.stringify({
      name: 'holocron-archive-rehearsal',
      main: join(archive, 'src/index.ts'),
      compatibility_date: target.compatibility_date,
      d1_databases,
      r2_buckets,
    })
  );
}, 620000);
afterAll(() => rmSync(cwd, { recursive: true, force: true }));

async function withReader(
  w: RehearsalWorld,
  work: (reader: string, db: D1Database) => Promise<void>
) {
  const proxy = await getPlatformProxy<{ DB: D1Database }>({
    configPath: config,
    remoteBindings: false,
    persist: { path: join(w.persistTo, 'v3') },
  });
  try {
    const worker = fork(
      join(root, 'node_modules/wrangler/bin/wrangler.js'),
      [
        'dev',
        '--local',
        '--ip',
        '127.0.0.1',
        '--port',
        '0',
        '--inspector-port',
        '0',
        '--log-level',
        'error',
        '--persist-to',
        w.persistTo,
        '--config',
        server,
        '--config',
        config,
      ],
      { cwd, env, execArgv: [], stdio: ['ignore', 'ignore', 'ignore', 'ipc'] }
    );
    const done = once(worker, 'exit');
    try {
      const [raw] = await Promise.race([
        once(worker, 'message', { signal: AbortSignal.timeout(60000) }),
        done,
      ]);
      const ready = JSON.parse(raw);
      expect(ready.event).toBe('DEV_SERVER_READY');
      await work(`http://127.0.0.1:${ready.port}`, proxy.env.DB);
    } finally {
      worker.kill();
      await done;
    }
  } finally {
    await proxy.dispose();
  }
}

async function prepare(w: RehearsalWorld, db: D1Database, abandon: boolean) {
  // Before the split, one link is already withdrawn. A different, still
  // public document shares the kept figure and will lose it in the rehearsal.
  const gone = `mcp-${randomUUID()}`;
  await using(w.url, async (sql) => {
    await sql`UPDATE documents SET share_token=${gone} WHERE id=${w.imported}`;
    await sql`INSERT INTO document_assets(document_id,file_object_id) VALUES(${w.withdrawn},${w.heldFile.id})`;
    if (abandon)
      await sql`INSERT INTO documents(title,content) VALUES('Next','One more row'),('Waiting','Still to copy')`;
  });
  await db.batch([
    db.prepare('UPDATE documents SET share_token=? WHERE id=?').bind(gone, w.imported),
    db
      .prepare(
        "INSERT INTO document_assets(document_id,file_object_id,created_at) VALUES(?,?,'2026-01-01')"
      )
      .bind(w.withdrawn, w.heldFile.id),
  ]);
  const snapshot = join(w.root, 'snapshot');
  await takeSnapshot({
    source: w.url,
    blobs: w.blobs,
    to: snapshot,
    watchSeconds: 1,
    print: () => {},
  });
  if (abandon) {
    // As in AWB-002, interrupt stage two immediately after a committed row.
    await expect(
      rehearse({
        snapshotDir: snapshot,
        env: 'local',
        dataset: 'fixture',
        stages: [
          EXPORT_STAGE,
          {
            name: 'd1-import',
            order: 20,
            verify: async ({ bundle }) =>
              (await db.prepare('SELECT count(*) AS n FROM documents').first('n')) ===
              bundle.count('documents'),
            async run({ bundle }) {
              const row = bundle.rows('documents').find((d) => d.title === 'Next');
              if (!row) throw new Error('Missing export');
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
              throw new Error('Stopped after Next');
            },
          },
        ],
      })
    ).rejects.toThrow('Stopped after Next');
  }
  return { snapshot, gone };
}

async function open(reader: string, w: RehearsalWorld, token: string, withdrawn: boolean) {
  const url = `${reader}/d/${token}`;
  const get = (address: string) =>
    fetch(address, { redirect: 'manual', credentials: 'omit', signal: AbortSignal.timeout(15000) });
  const page = await get(url);
  expect(page.status).toBe(withdrawn ? 404 : 200);
  expect(page.headers.get('x-holocron-origin')).toBe('archive');
  const html = await page.text();
  if (withdrawn) {
    expect(page.headers.get('x-holocron-cache')).toBeNull();
    expect(html.includes('This document is no longer shared.')).toBe(true);
    expect(html.includes('The author has withdrawn it from public sharing.')).toBe(true);
    expect(html.includes('Public until the archive')).toBe(false);
  } else {
    expect(
      html.includes(
        token === w.keptToken
          ? 'Nobody touched the walrus'
          : 'Public until the archive took the link down'
      )
    ).toBe(true);
  }
  const figure = await get(`${url}/assets/${w.heldFile.id}`);
  expect(figure.status).toBe(withdrawn ? 404 : 200);
  expect(Buffer.from(await figure.arrayBuffer())).toEqual(
    withdrawn ? Buffer.alloc(0) : w.heldFile.bytes
  );
}

async function watch(w: RehearsalWorld, reader: string, db: D1Database, abandon: boolean) {
  const { snapshot, gone } = await prepare(w, db, abandon);
  const old = join(w.root, 'old');
  const args = abandon
    ? ['abandon', '--snapshot', snapshot]
    : [
        'rehearse-way-back',
        '--source',
        snapshot,
        '--old',
        old,
        '--update',
        w.updated,
        '--withdraw',
        w.withdrawn,
      ];
  // Let a real, circulating copy approach expiry so the short commands
  // include a cache fill. Never change the cache key, TTL or reader headers.
  await open(reader, w, w.keptToken, false);
  await delay(56000);
  if (!abandon) await open(reader, w, w.withdrawnToken, false);
  const child = spawn(
    cli,
    [
      'links',
      'watch',
      '--local',
      '--reader',
      reader,
      '--document',
      w.kept,
      '--document',
      w.imported,
      '--json',
      '--',
      cli,
      'migrate',
      ...args,
      '--local',
    ],
    {
      env: {
        ...env,
        // PostgreSQL 18 on macOS needs an explicit locale at postmaster startup.
        LC_ALL: 'C',
        PG_BIN: process.env.PG_BIN,
        HOLO_ARCHIVE_KEY: w.key,
        HOLO_ARCHIVE_PERSIST_TO: w.persistTo,
      },
      timeout: 300000,
    }
  );
  let out = '',
    err = '',
    ended = false;
  child.stdout.setEncoding('utf8').on('data', (text) => {
    out += text;
  });
  child.stderr.setEncoding('utf8').on('data', (text) => {
    err += text;
  });
  const done = once(child, 'close').then(([code]) => {
    ended = true;
    return code;
  });
  try {
    if (!abandon) {
      // Measure from the real unshare commit, independently of CLI buffering.
      while (!ended) {
        const stamp = await db
          .prepare(
            "SELECT recorded_at FROM mutation_journal WHERE subject_id=? AND op='withdraw' ORDER BY seq DESC LIMIT 1"
          )
          .bind(w.withdrawn)
          .first<string>('recorded_at');
        if (stamp) {
          await delay(Math.max(0, Date.parse(stamp) + 60001 - Date.now()));
          while (!ended) {
            await open(reader, w, w.withdrawnToken, true);
            await delay(1000);
          }
          break;
        }
        await Promise.race([done, delay(500)]);
      }
    }
    const code = await done;
    expect(
      [w.key, w.keptToken, w.withdrawnToken, gone].some((secret) => (out + err).includes(secret)),
      'private value in watch output'
    ).toBe(false);
    expect(code, err + out.slice(-1300)).toBe(0);
    const report = JSON.parse(out.trim().split('\n').at(-1) ?? '');
    expect(report.command.exitCode).toBe(0);
    expect(report.failed).toBe(0);
    expect(report.links).toHaveLength(2);
    for (const link of report.links) {
      expect(Date.parse(link.firstOpen)).toBeLessThanOrEqual(Date.parse(report.command.startedAt));
      expect(Date.parse(link.lastOpen)).toBeGreaterThanOrEqual(Date.parse(report.command.endedAt));
      expect(link.opens).toBeGreaterThan(3);
      expect(link.failures).toEqual([]);
    }
    const [live, withdrawn] = report.links;
    expect(live).toMatchObject({
      documentId: w.kept,
      title: 'Kept',
      state: 'live',
      figuresCompared: live.opens,
    });
    expect(live.directDuring).toBeGreaterThan(0);
    expect(live.directAfter).toBeGreaterThan(0);
    expect(live.stored).toBeGreaterThan(0);
    expect(live.direct + live.stored).toBe(live.opens);
    expect(withdrawn).toMatchObject({
      documentId: w.imported,
      state: 'withdrawn',
      direct: withdrawn.opens,
    });
    if (abandon) {
      expect(out).toContain('Partial copy abandoned');
      const mark = JSON.parse(
        readFileSync(abandonmentPath(snapshotPaths(snapshot), 'local'), 'utf8')
      );
      expect(mark.archive.documents).toBe(5);
      expect(mark.old_system.documents).toBe(6);
    } else {
      expect(out).toContain('The old system is the truth again.');
      const copy = await openOldSide(old);
      try {
        expect((await readServingSide(copy)).side).toBe('old-system');
      } finally {
        await copy.close();
      }
      const stamp = await db
        .prepare("SELECT recorded_at FROM mutation_journal WHERE subject_id=? AND op='withdraw'")
        .bind(w.withdrawn)
        .first<string>('recorded_at');
      expect(Date.now() - Date.parse(stamp ?? '')).toBeGreaterThanOrEqual(60000);
      await open(reader, w, w.withdrawnToken, true);
    }
  } finally {
    if (!ended) child.kill('SIGINT');
    await done;
  }
}

it.each(['way back', 'abandonment'])('AC-1/4 reads throughout the real %s', async (scenario) => {
  const dir = mkdtempSync('/tmp/awr-');
  const saved = process.env.DATABASE_URL;
  try {
    const pg = await startCluster(join(dir, 'pg'));
    process.env.DATABASE_URL = pg.url;
    try {
      await withRehearsalWorld((w) =>
        withReader(w, (reader, db) => watch(w, reader, db, scenario === 'abandonment'))
      );
      await using(pg.url, async (sql) => {
        expect(
          await sql`SELECT datname FROM pg_database WHERE NOT datistemplate AND datname <> 'postgres'`
        ).toHaveLength(0);
      });
    } finally {
      await pg.stop();
    }
  } finally {
    if (saved === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = saved;
    rmSync(dir, { recursive: true, force: true });
  }
}, 420000);
