import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { readdirSync, writeFileSync } from 'node:fs';
import { createServer, type ServerResponse } from 'node:http';
import { join, resolve } from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createLocalArchive } from '../../../../archive/tests/harness/door-harness.ts';
import { d1Rows, holo } from '../../../../archive/tests/harness/holo-cli.ts';
import { readMaxRowBytes } from '../../../src/migrate/load/d1-import.ts';

const root = resolve(import.meta.dirname, '../../../../..');
const ids = ['good', 'late', 'title', 'bytes', 'absent', 'gone', 'hash', 'private'];
const tokens = new Map(ids.map((id) => [id, randomUUID()]));
const credential = randomUUID();
const figure = Buffer.alloc(3 * 1024 * 1024, 65);
const digest = createHash('sha256').update(figure).digest('hex');
const withdrawn =
  '<h1>This document is no longer shared.</h1><p>The author has withdrawn it from public sharing.</p>';
const seen: string[] = [];
let rendered: string;
let archive: Awaited<ReturnType<typeof createLocalArchive>>;
let baseline: string;
let reader: string;
type Side = 'reader' | 'baseline';
type Route = (res: ServerResponse, id: string, asset: string | undefined, side: Side) => void;
let override: Route | undefined;

function serve(side: Side) {
  return createServer((req, res) => {
    const [, prefix, token, assets, asset, extra] = (req.url ?? '').split('/');
    const id = ids.find((key) => tokens.get(key) === token) ?? 'unknown';
    const safe =
      req.method === 'GET' &&
      prefix === 'd' &&
      token &&
      !extra &&
      (!assets || (assets === 'assets' && asset)) &&
      !Object.keys(req.headers).some((key) =>
        /authorization|cookie|access-client|api-key/i.test(key)
      ) &&
      !JSON.stringify(req.headers).includes(credential);
    seen.push(safe ? [side, id, asset].filter(Boolean).join('/') : 'unsafe');
    if (side === 'reader' && !asset) res.setHeader('x-holocron-origin', 'archive');
    res.setHeader('x-holocron-version', `${side}-v1`);
    res.setHeader('cache-control', 'public, max-age=60');
    override?.(res, id, asset, side);
    if (res.writableEnded || res.destroyed || res.headersSent) return;
    if (asset) {
      if (asset === 'lost') res.writeHead(404).end();
      else res.end(figure);
      return;
    }
    res.setHeader('content-type', 'text/html');
    if (id === 'unknown' || (id === 'private' && side === 'reader')) {
      res.writeHead(404).end(withdrawn);
      return;
    }
    res.setHeader('x-holocron-cache', 'HIT');
    const body =
      id === 'bytes'
        ? rendered.replaceAll('TOKEN', String(token))
        : `<div class="typeset measure"><p>${'word '.repeat(500)}ending</p></div>`;
    const decorated = side === 'reader' ? body.replaceAll('/d/', `${reader}/d/`) : body;
    res.end(`<html><head><title>${side}</title></head><body><article><h1 class="reading-title">${id}</h1>
      <p>${side} date</p>${decorated}<script>window.reader='${side}'</script></article></body></html>`);
  });
}
const servers = [serve('reader'), serve('baseline')] as const;
async function listen(server: ReturnType<typeof serve>) {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('No TCP port');
  return `http://127.0.0.1:${address.port}`;
}

function seed(sql: string) {
  const result = spawnSync(
    join(root, 'node_modules/.bin/wrangler'),
    [
      'd1',
      'execute',
      'DB',
      '--local',
      '--persist-to',
      archive.persistTo,
      '--json',
      '--command',
      sql,
    ],
    {
      cwd: join(root, 'packages/archive'),
      env: { ...process.env, WRANGLER_SEND_METRICS: 'false', CI: '1' },
      timeout: 60000,
    }
  );
  expect(result.status, 'seed local archive').toBe(0);
}

async function check(flags: string[] = [], against = baseline) {
  const child = spawn(
    join(root, 'bin/holo'),
    ['links', 'check', '--local', '--reader', reader, '--baseline', against, ...flags],
    {
      timeout: 90000,
      env: {
        ...process.env,
        HOLO_CLI: '',
        HOLO_ARCHIVE_PERSIST_TO: archive.persistTo,
        CLOUDFLARE_API_TOKEN: credential,
      },
    }
  );
  let out = '';
  let err = '';
  child.stdout.setEncoding('utf8').on('data', (data) => {
    out += data;
  });
  child.stderr.setEncoding('utf8').on('data', (data) => {
    err += data;
  });
  const [status] = await once(child, 'close');
  for (const secret of [...tokens.values(), credential]) {
    expect((out + err).includes(secret), 'no credential or full token in output').toBe(false);
  }
  expect(seen).not.toContain('unsafe');
  return { status, out, err };
}

function note(id: string, tokenId = id) {
  const path = join(archive.persistTo, 'note.json');
  writeFileSync(
    path,
    JSON.stringify({
      title: 'Carried share',
      documentId: id,
      shareToken: tokens.get(tokenId) ?? randomUUID(),
    })
  );
  return ['--share-note', path];
}

function snapshot() {
  return ['documents', 'file_objects', 'document_assets'].map((table) =>
    d1Rows(archive.persistTo, `SELECT * FROM ${table} ORDER BY rowid`)
  );
}

beforeAll(async () => {
  // Render the real reader's figure, including its second (popover) image.
  rendered = execFileSync(
    'bun',
    [
      '-e',
      `
    import {createElement} from 'react';
    import {renderToStaticMarkup} from 'react-dom/server';
    import {DocumentBody} from './components/organisms/DocumentBody.tsx';
    console.log(renderToStaticMarkup(createElement(DocumentBody,{
      markdown:'![photo](large)',assetBase:'/d/TOKEN/assets'
    })));
  `,
    ],
    { cwd: join(root, 'packages/web'), encoding: 'utf8' }
  );
  archive = await createLocalArchive();
  [reader, baseline] = (await Promise.all(servers.map(listen))) as [string, string];
}, 120000);
beforeEach(() => {
  seen.length = 0;
  override = undefined;
});
afterAll(async () => {
  for (const server of servers) {
    server.closeAllConnections();
    await new Promise<void>((done) => server.close(() => done()));
  }
  archive?.dispose();
});

describe('holo links check', () => {
  let before: ReturnType<typeof snapshot>;
  beforeAll(() => {
    seed(`INSERT INTO documents(id,title,content,is_public,share_token,created_at,updated_at) VALUES
      ${ids.map((id) => `('${id}','Doc ${id}${id === 'good' ? ` ${tokens.get('late')} ${credential}` : ''}','text',${Number(id !== 'private')},'${tokens.get(id)}','2026-01-01','2026-02-03')`).join(',')};
      INSERT INTO file_objects(id,content_hash,created_at) VALUES
        ('attached','${digest}','2026-01-01'),('lost','other','2026-01-01'),('checksum','${'0'.repeat(64)}','2026-01-01');
      INSERT INTO document_assets VALUES ('absent','attached','2026-01-01'),('good','lost','2026-01-01');`);
    before = snapshot();
  }, 90000);
  afterAll(() => {
    expect(JSON.stringify(snapshot()) === JSON.stringify(before), 'AC-8 unchanged D1 rows').toBe(
      true
    );
  }, 90000);

  it('AC-1 AC-3 AC-6 AC-8 compares distinct readers, checks D1 and page figures once and notes shared absences', async () => {
    const { out, status } = await check(note('good'));
    expect(status).toBe(0);
    expect(out).toContain(reader);
    expect(out).toContain(baseline);
    expect(out).toMatch(/\d{4}-\d\d-\d\dT.*Z/);
    expect(out).toContain('reader-v1');
    expect(out).toContain('baseline-v1');
    expect(out).toMatch(/matched\s+7/i);
    expect(out).toMatch(/oversize\s+0/i);
    expect(out).toMatch(/figures compared\s+2/i);
    expect(out).toMatch(/missing on both.*lost/i);
    expect(out).toMatch(/recorded share.*matched.*good/i);
    expect(out).toMatch(/withdrawn.*private.*baseline.*200/i);
    expect(seen.filter((item) => item.includes('large'))).toEqual([
      'reader/bytes/large',
      'baseline/bytes/large',
    ]);
    expect(seen).toContain('reader/unknown');
    expect(seen).toContain('baseline/absent/attached');
  });

  it('AC-2 names every difference and still counts the good link', async () => {
    seed("INSERT INTO document_assets VALUES ('hash','checksum','2026-01-01')");
    try {
      override = (res, id, asset, side) => {
        if (side !== 'reader') return;
        if (id === 'late' || id === 'title')
          res.end(
            `<h1>${id === 'title' ? 'another' : id}</h1><div class="typeset measure">${'word '.repeat(500)}changed</div>`
          );
        if (id === 'gone' || (id === 'absent' && asset)) res.writeHead(404).end(withdrawn);
        if (id === 'bytes' && asset) {
          res.write(figure.subarray(0, -1));
          res.end('B');
        }
      };
      const { out, status } = await check(['--json']);
      expect(status).toBe(1);
      const report = JSON.parse(out);
      expect(report.counts).toMatchObject({
        matched: 1,
        mismatched: 6,
        withdrawn: 1,
        oversize: 0,
        'not checked': 0,
      });
      expect(report.links).toHaveLength(8);
      for (const [id, reason] of Object.entries({
        late: 'body',
        title: 'title',
        gone: 'link on one reader only',
        absent: 'figure on one reader only',
        bytes: 'figure bytes',
        hash: 'content_hash',
      })) {
        const row = report.links.find((link: { documentId: string }) => link.documentId === id);
        expect(row).toMatchObject({
          result: 'mismatched',
          title: `Doc ${id}`,
          token: `${tokens.get(id)?.slice(0, 8)}…`,
          updatedAt: '2026-02-03',
        });
        expect(row.reasons.join(' ')).toContain(reason);
      }
    } finally {
      seed("DELETE FROM document_assets WHERE document_id='hash'");
    }
  });

  it.each([
    'body',
    'cache',
    'control',
    'generic',
    'still live',
  ])('AC-3 rejects a bad withdrawn answer (%s)', async (defect) => {
    override = (res, id, _, side) => {
      if (side !== 'reader') return;
      if (defect === 'generic' && (id === 'private' || id === 'unknown'))
        res.writeHead(404).end('<h1>Error</h1>');
      if (id !== 'private') return;
      if (defect === 'body') res.writeHead(404).end(`${withdrawn} `);
      if (defect === 'cache') res.setHeader('x-holocron-cache', 'MISS');
      if (defect === 'control') res.setHeader('cache-control', 'private');
      if (defect === 'still live')
        res
          .writeHead(200, { 'x-holocron-cache': 'HIT' })
          .end('<h1>Private</h1><div class="typeset">live</div>');
    };
    const { status, out } = await check();
    expect(status).toBe(1);
    expect(out).toMatch(/mismatched.*private.*withdrawn answer/);
    if (defect === 'still live') expect(out).toContain('x-holocron-cache=HIT');
  });

  it('AC-4 refuses same addresses, bad flags, missing configured readers and URL credentials before any HTTP', () => {
    for (const flags of [
      ['--local', '--reader', reader, '--baseline', `${reader}/`],
      ['--local'],
      ['--env', 'preview'],
      ['--local', '--reader', reader, '--reader', reader],
      ['--local', '--reader', reader, '--show-links'],
      ['--local', '--reader', reader.replace('://', `://${credential}@`)],
      ['--local', '--reader', `${reader}/other`],
      ['--env', 'rehearsal', '--baseline', 'https://holocron-web-rehearsal.justin-d51.workers.dev'],
    ]) {
      const result = holo(['links', 'check', ...flags], {
        persistTo: archive.persistTo,
        env: { CLOUDFLARE_API_TOKEN: undefined },
      });
      expect(result.status).toBe(2);
      expect(result.stderr.includes(credential)).toBe(false);
      expect(result.stderr).toContain(
        flags.includes('--baseline') ? 'BASELINE_SAME_SERVER' : '--reader'
      );
    }
    expect(seen).toEqual([]);
    expect(holo(['links', 'check', '--help']).stdout).toContain('--share-note');
    expect(holo(['--help']).stdout).toContain('links check');
  });

  it.each([
    'reader',
    'baseline',
  ])('AC-4 checks every %s marker before any figure comparison', async (wrong) => {
    override = (res, id, _, side) => {
      if (side === wrong && id === 'title') {
        if (side === 'baseline') res.setHeader('x-holocron-origin', 'archive');
        else res.removeHeader('x-holocron-origin');
      }
    };
    const { out, err, status } = await check();
    expect(status).toBe(2);
    expect(err).toContain(
      wrong === 'baseline' ? 'BASELINE_SAME_SERVER' : 'not served by the archive'
    );
    expect(out).toBe('');
    expect(seen.every((path) => path.split('/').length === 2)).toBe(true);
  });

  it('AC-4 refuses a baseline identifying itself as the archive even on an error response', async () => {
    override = (res, id, _, side) => {
      if (side === 'baseline' && id === 'title')
        res.writeHead(503, { 'x-holocron-origin': 'archive' }).end();
    };
    const answer = await check();
    expect(answer.status).toBe(2);
    expect(answer.err).toContain('BASELINE_SAME_SERVER');
    expect(answer.out).toBe('');
  });

  it('AC-3 rejects identical truncated withdrawal pages', async () => {
    override = (res, id, _, side) => {
      if (side === 'reader' && (id === 'unknown' || id === 'private'))
        res.writeHead(404).end(`<html><body>${withdrawn}`);
    };
    const answer = await check();
    expect(answer.status).toBe(1);
    expect(answer.out).toMatch(/mismatched.*private.*withdrawn answer/);
  });

  it('AC-5 bounds stalled body reads and recovers a transient baseline response', async () => {
    override = (res, id, asset, side) => {
      if (asset) return;
      if (id === 'title' && side === 'reader') res.write('<h1>unfinished response');
      if (
        id === 'good' &&
        side === 'baseline' &&
        seen.filter((path) => path === 'baseline/good').length === 1
      )
        res.writeHead(503).end();
    };
    const answer = await check();
    expect(answer.status).toBe(4);
    expect(answer.out).toMatch(/not checked.*title.*reader.*timed out/);
    expect(answer.out).toMatch(/matched.*good/);
    expect(seen.filter((path) => path === 'baseline/good')).toHaveLength(2);
    expect(seen.filter((path) => path === 'reader/title')).toHaveLength(3);
  });

  it('AC-5 retries transient errors, rejects redirects, broken pages and incomplete figure streams and lets differences win', async () => {
    let mismatch = false;
    override = (res, id, asset, side) => {
      if (side === 'baseline' && id === 'title') res.writeHead(503).end();
      if (side === 'reader' && id === 'gone')
        res.writeHead(302, { location: `${reader}/elsewhere` }).end();
      if (side === 'reader' && id === 'late') res.end('<h1>late</h1><div class="typeset">cut');
      if (side === 'reader' && asset === 'large')
        res
          .writeHead(200, { 'content-length': figure.length + 1, connection: 'close' })
          .end(figure);
      if (mismatch && side === 'baseline' && id === 'good') res.writeHead(404).end();
    };
    const { out, status } = await check();
    expect(status).toBe(4);
    expect(out).toMatch(/not checked\s+4/);
    for (const [side, id] of [
      ['baseline', 'title'],
      ['reader', 'gone'],
      ['reader', 'late'],
      ['reader', 'bytes/large'],
    ]) {
      expect(out).toMatch(new RegExp(`not checked.*${id?.split('/')[0]}.*${side}`));
      const times = seen.filter((path) => path === `${side}/${id}`).length;
      expect(times).toBeGreaterThan(1);
      expect(times).toBeLessThanOrEqual(4);
    }
    mismatch = true;
    expect((await check()).status).toBe(1);
  });

  it('AC-5 reports a refused connection for every live link, separately from withdrawn evidence', async () => {
    const server = serve('baseline');
    const against = await listen(server);
    await new Promise<void>((done) => server.close(() => done()));
    const { out, status } = await check([], against);
    expect(status).toBe(4);
    expect(out).toMatch(/not checked\s+7/);
    expect(out).toMatch(/withdrawn.*private/);
  });

  it('AC-6 refuses invalid notes and stops before HTTP for a missing, private or swapped share', async () => {
    const bad = join(archive.persistTo, 'bad.json');
    writeFileSync(bad, '{');
    for (const path of [bad, `${bad}.absent`])
      expect((await check(['--share-note', path])).status).toBe(2);
    for (const id of ['absent-from-archive', 'private', 'good']) {
      const result = await check(note(id, id === 'good' ? 'title' : id));
      expect(result.status).toBe(1);
      expect(result.err + result.out).toContain('Carried share');
      expect(result.err + result.out).toContain(id);
    }
    expect(seen).toEqual([]);
  });
});

it('AC-5 AC-7 distinguishes no live links, no withdrawn proof and an oversize link that will not open', async () => {
  seed('DELETE FROM document_assets; DELETE FROM documents');
  expect((await check()).status).toBe(4);
  const size = readMaxRowBytes() + 1;
  seed(`INSERT INTO documents(id,title,content,is_public,share_token,created_at) VALUES
    ('big','Too large','x',1,'${tokens.get('good')}','2026-01-01')`);
  // Local workerd limits printf to 100,000 bytes and rejects oversized
  // expressions. Seed the migrated D1 file with SQLite, then read via Wrangler.
  const files = readdirSync(archive.persistTo, { recursive: true, encoding: 'utf8' }).filter(
    (file) => file.endsWith('.sqlite') && !file.endsWith('metadata.sqlite')
  );
  expect(files).toHaveLength(1);
  const measured = execFileSync(
    'bun',
    [
      '-e',
      `
    import { Database } from 'bun:sqlite';
    const db=new Database(process.argv[1],{readwrite:true});
    db.run("UPDATE documents SET content=printf('%.*c',?,'a') WHERE id='big'",Number(process.argv[2]));
    console.log(db.query("SELECT octet_length(content) AS bytes FROM documents").get().bytes);
    db.close();
  `,
      join(archive.persistTo, String(files[0])),
      String(size),
    ],
    { encoding: 'utf8' }
  );
  expect(Number(measured)).toBe(size);
  override = (res, _, __, side) => {
    if (side === 'reader') res.writeHead(404).end(withdrawn);
  };
  const { out, status } = await check();
  expect(status).toBe(1);
  expect(out).toMatch(new RegExp(`oversize.*big.*${size}`));
  expect(out).not.toMatch(/missing|link on one reader only/i);
  expect(out).toMatch(/withdrawn.*not proved/i);
  expect(out).toMatch(/recorded share.*not checked/i);
  override = undefined;
  const opened = await check(['--json']);
  expect(opened.status).toBe(0);
  expect(JSON.parse(opened.out).counts).toMatchObject({ matched: 0, oversize: 1 });
});
