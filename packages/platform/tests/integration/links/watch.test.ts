import { spawn } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { existsSync } from 'node:fs';
import { createServer, type ServerResponse } from 'node:http';
import { join, resolve } from 'node:path';
import type { D1Database } from '@cloudflare/workers-types';
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';
import { getPlatformProxy } from 'wrangler';
import { createLocalArchive } from '../../../../archive/tests/harness/door-harness.ts';
import { d1Rows, holo } from '../../../../archive/tests/harness/holo-cli.ts';
import { requirePlatformIt } from '../helpers/require-platform-it.ts';

requirePlatformIt('AWR-002');
const root = resolve(import.meta.dirname, '../../../../..');
const tokens = { live: randomUUID(), gone: randomUUID(), other: randomUUID() };
const key = `k-${randomUUID()}-k`;
const bytes = Buffer.from('lake in winter');
const calm =
  '<h1>This document is no longer shared.</h1><p>The author has withdrawn it from public sharing.</p>';
const page =
  '<h1>Lake</h1><div class="typeset"><p>Winter</p><img src="/d/' +
  tokens.live +
  '/assets/image"></div>';
type Route = 'live' | 'gone' | 'other' | 'figure';
const calls: Route[] = [];
let unsafe = false;
let change: ((route: Route, n: number, res: ServerResponse) => void) | undefined;
const server = createServer((req, res) => {
  const route =
    req.url === `/d/${tokens.live}/assets/image`
      ? 'figure'
      : (Object.keys(tokens) as (keyof typeof tokens)[]).find(
          (id) => req.url === `/d/${tokens[id]}`
        );
  if (
    !route ||
    req.method !== 'GET' ||
    Object.keys(req.headers).some((name) =>
      /cookie|authorization|api-key|access-client/i.test(name)
    ) ||
    JSON.stringify(req.headers).includes(key)
  ) {
    unsafe = true;
    res.writeHead(400).end();
    return;
  }
  calls.push(route);
  if (route !== 'figure') res.setHeader('x-holocron-origin', 'archive');
  if (route === 'live' || route === 'other') res.setHeader('x-holocron-cache', 'MISS');
  change?.(route, calls.filter((r) => r === route).length, res);
  if (res.headersSent || res.destroyed || res.socket?.writableEnded || res.socket?.destroyed)
    return;
  if (route === 'gone') res.writeHead(404).end(calm);
  else if (route === 'figure') res.end(bytes);
  else if (route === 'other')
    res.end(`<h1>Other ${tokens.live} ${key}</h1><div class="typeset">Blue</div>`);
  else res.end(page);
});
let reader: string;
let archive: Awaited<ReturnType<typeof createLocalArchive>>;
let before: string;
function snapshot() {
  return JSON.stringify(
    ['documents', 'document_assets', 'file_objects', 'mutation_journal'].map((table) =>
      d1Rows(archive.persistTo, `SELECT * FROM ${table} ORDER BY rowid`)
    )
  );
}

beforeAll(async () => {
  archive = await createLocalArchive();
  const proxy = await getPlatformProxy<{ DB: D1Database }>({
    configPath: join(root, 'packages/archive/wrangler.jsonc'),
    remoteBindings: false,
    persist: { path: join(archive.persistTo, 'v3') },
  });
  try {
    const db = proxy.env.DB;
    await db.batch([
      ...Object.entries(tokens).map(([id, token]) =>
        db
          .prepare(
            "INSERT INTO documents(id,title,content,is_public,share_token,created_at) VALUES(?,?,?,?,?,'2026-01-01')"
          )
          .bind(
            id,
            id === 'other' ? `Other ${tokens.live} ${key}` : 'Lake',
            'Winter',
            Number(id !== 'gone'),
            token
          )
      ),
      db.prepare("INSERT INTO documents(id,created_at) VALUES('private','2026-01-01')"),
      db
        .prepare(
          "INSERT INTO file_objects(id,content_hash,created_at) VALUES('image',?,'2026-01-01')"
        )
        .bind(createHash('sha256').update(bytes).digest('hex')),
      db.prepare("INSERT INTO document_assets VALUES('live','image','2026-01-01')"),
    ]);
  } finally {
    await proxy.dispose();
  }
  before = snapshot();
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const addr = server.address();
  if (!addr || typeof addr === 'string') throw new Error('No HTTP port');
  reader = `http://127.0.0.1:${addr.port}`;
}, 90000);
beforeEach(() => {
  calls.length = 0;
  change = undefined;
  unsafe = false;
});
afterAll(() => {
  server.closeAllConnections();
  server.close();
  try {
    if (before) expect(snapshot() === before, 'AC-7 archive unchanged').toBe(true);
  } finally {
    archive?.dispose();
  }
}, 90000);

function flags(ids = ['live', 'gone']) {
  return ['--local', '--reader', reader, ...ids.flatMap((id) => ['--document', id]), '--json'];
}
const wait = [
  process.execPath,
  '-e',
  'console.log("started"); setTimeout(()=>console.log("finished"), 1300)',
];

async function run(
  options = flags(),
  command = wait,
  interrupt: boolean | ((send: () => void) => void) = false,
  persistTo = archive.persistTo
) {
  const child = spawn(join(root, 'bin/holo'), ['links', 'watch', ...options, '--', ...command], {
    detached: true,
    timeout: 90000,
    env: {
      ...process.env,
      HOLO_CLI: '',
      HOLO_ARCHIVE_PERSIST_TO: persistTo,
      HOLO_ARCHIVE_KEY: key,
    },
  });
  let out = '',
    err = '',
    sent = false;
  const send = () => {
    if (!sent && child.pid && child.exitCode === null && child.signalCode === null) {
      sent = true;
      process.kill(-child.pid, 'SIGINT');
    }
  };
  if (typeof interrupt === 'function') interrupt(send);
  child.stdout.setEncoding('utf8').on('data', (data) => {
    out += data;
    if (interrupt === true && out.includes('ready\n')) send();
  });
  child.stderr.setEncoding('utf8').on('data', (data) => {
    err += data;
  });
  const [code, signal] = await once(child, 'close');
  expect(signal).toBeNull();
  expect(
    [...Object.values(tokens), key].some((secret) => (out + err).includes(secret)),
    'private output'
  ).toBe(false);
  expect(unsafe, 'only anonymous GETs').toBe(false);
  return { code, out, err, report: () => JSON.parse(out.trim().split('\n').at(-1) ?? '') };
}

it.each([
  ['live', 'HTTP 502', (res: ServerResponse) => res.writeHead(502).end('Try again')],
  ['live', '404', (res: ServerResponse) => res.writeHead(404).end(calm)],
  ['live', 'title', (res: ServerResponse) => res.end(page.replace('Lake', 'Hill'))],
  ['live', 'body', (res: ServerResponse) => res.end(page.replace('Winter', 'Summer'))],
  ['figure', 'bytes', (res: ServerResponse) => res.end('different')],
  [
    'live',
    'timed out',
    (res: ServerResponse) => {
      res.writeHead(200);
      res.write('incomplete');
    },
  ],
  ['live', 'archive', (res: ServerResponse) => res.setHeader('x-holocron-origin', 'device')],
  ['gone', '200', (res: ServerResponse) => res.end(page)],
  ['gone', '404', (res: ServerResponse) => res.writeHead(404).end('not found')],
  ['gone', '404', (res: ServerResponse) => res.writeHead(404).end(calm + page)],
] as const)('AC-2 one bad %s response (%s) stays in the report', async (route, reason, fail) => {
  change = (id, n, res) => {
    if (id === route && n === 2) fail(res);
  };
  const result = await run();
  expect(result.code).toBe(1);
  expect(result.out).toContain('finished');
  const report = result.report();
  expect(report.command.exitCode).toBe(0);
  expect(report.failed).toBe(1);
  const link = report.links.find(
    (row: { documentId: string }) => row.documentId === (route === 'gone' ? 'gone' : 'live')
  );
  expect(link.failures).toHaveLength(1);
  expect(link.failures[0].reason).toContain(reason);
  expect(link.failures[0].at).toMatch(/^\d{4}-.*Z$/);
  expect(link.opens).toBe(calls.filter((id) => id === link.documentId).length);
  expect(link.opens).toBeGreaterThanOrEqual(4);
  expect(calls.filter((id) => id === 'live')).toHaveLength(
    calls.filter((id) => id === 'gone').length
  );
});

for (const drop of ['FIN', 'RST']) {
  it.each([
    'live',
    'gone',
    'figure',
  ] as const)(`AC-2 F1 never retries a dropped %s connection (${drop})`, async (route) => {
    // The first two rounds prime Bun's connection pool. Drop the next GET
    // before sending headers, then answer any further requests normally.
    change = (id, n, res) => {
      if (id !== route || n !== 3) return;
      if (drop === 'FIN') res.socket?.end();
      else res.socket?.resetAndDestroy();
    };
    const result = await run();
    const report = result.report();
    const [live, gone] = report.links;
    const link = route === 'gone' ? gone : live;
    const requests = calls.filter((id) => id === route).length;
    expect({ exit: result.code, failed: report.failed, requests }).toEqual({
      exit: 1,
      failed: 1,
      requests: link.opens,
    });
    expect(link.failures).toEqual([
      expect.objectContaining({ phase: 'during', reason: expect.stringMatching(/connection/i) }),
    ]);
    expect(link.opens).toBeGreaterThanOrEqual(4);
    expect(report.command.exitCode).toBe(0);
  });
}

it('AC-3 stored copies alone cannot pass, even if another link has direct answers', async () => {
  change = (id, n, res) => {
    if (id === 'live' && n > 1) res.setHeader('x-holocron-cache', 'HIT');
  };
  const result = await run(flags(['live', 'other']));
  expect(result.code).toBe(4);
  const link = result.report().links[0];
  expect(link.stored).toBeGreaterThan(1);
  expect(link.direct).toBe(1);
  expect(link.directDuring).toBe(0);
  expect(link.directAfter).toBe(0);
  expect(result.out).toMatch(/no direct.*during/i);
});
it('AC-3 a direct answer after the command cannot replace a missing one during it', async () => {
  change = (id, n, res) => {
    if (id === 'live' && n === 2) res.setHeader('x-holocron-cache', 'HIT');
  };
  const result = await run(flags(), [process.execPath, '-e', 'setTimeout(()=>{},200)']);
  expect(result.code).toBe(4);
  expect(result.report().links[0]).toMatchObject({ directDuring: 0, directAfter: 1, stored: 1 });
});
it('AC-3 a response after exit does not count while inherited output pipes drain', async () => {
  change = (id, n, res) => {
    if (id === 'live' && n === 2) {
      res.writeHead(200);
      setTimeout(() => res.end(page), 500);
    }
  };
  const result = await run(flags(), [
    process.execPath,
    '-e',
    `require('node:child_process').spawn(process.execPath, ['-e', 'setTimeout(()=>{},1000)'], {stdio:'inherit'}).unref()`,
  ]);
  expect(result.report().links[0].directDuring).toBe(0);
  expect(result.code).toBe(4);
});
it('AC-3 after the command, wait through HITs for a fresh page and count all opens', async () => {
  change = (id, n, res) => {
    if (id === 'live' && n === 3) res.setHeader('x-holocron-cache', 'HIT');
  };
  const result = await run(flags(), [process.execPath, '-e', 'setTimeout(()=>{},200)']);
  expect(result.code).toBe(0);
  expect(result.report().links[0]).toMatchObject({
    directDuring: 1,
    directAfter: 1,
    stored: 1,
    opens: 4,
  });
});

it('AC-5 rejects bad arguments and unknown, unshared or withdrawn-only selections without starting', async () => {
  const marker = join(archive.persistTo, 'started');
  const command = [
    process.execPath,
    '-e',
    `require("fs").writeFileSync(${JSON.stringify(marker)},"started")`,
  ];
  for (const opts of [
    flags(['missing', 'live']),
    flags(['live', 'private']),
    flags(['gone']),
    flags([]),
    ['--env', 'production', '--reader', reader, '--document', 'live'],
    ['--local', '--reader', 'https://DOCS.holocrnlib.com.:443', '--document', 'live'],
    ['--local', '--reader', `http://user:${key}@localhost`, '--document', 'live'],
  ]) {
    const result = await run(opts, command);
    expect(result.code).toBe(2);
    expect(result.err).toMatch(/watch/i);
    if (opts.includes('production')) expect(result.err).toMatch(/production is refused/i);
    expect(existsSync(marker)).toBe(false);
  }
  expect((await run(flags(), [])).code).toBe(2);
  expect(calls).toEqual([]);
});
it('AC-5 unreadable archive never starts the command', async () => {
  const result = await run(flags(), wait, false, join(archive.persistTo, 'missing'));
  expect(result.code).toBe(4);
  expect(result.out).not.toContain('started');
  expect(result.err).toMatch(/archive/i);
});
it.each([
  'origin',
  'page',
  'figure',
  'withdrawn',
  'connection',
])('AC-5 preflight rejects a broken %s before launch', async (fault) => {
  change = (id, _, res) => {
    if (fault === 'origin' && id === 'gone') res.setHeader('x-holocron-origin', 'device');
    if (fault === 'page' && id === 'live') res.writeHead(503).end();
    if (fault === 'figure' && id === 'figure') res.end('wrong bytes');
    if (fault === 'withdrawn' && id === 'gone') res.end(page);
    if (fault === 'connection' && id === 'live') res.destroy();
  };
  const result = await run();
  expect(result.code).toBe(fault === 'origin' ? 2 : 4);
  expect(result.out).not.toContain('started');
  expect(result.out + result.err).toMatch(/archive|503|bytes|200|connection/i);
  expect(calls.filter((id) => id === 'live').length).toBe(1);
});
it('AC-6/7 streams stdout and stderr, redacts even split tokens, preserves argv and exit', async () => {
  const result = await run(flags(['live', 'other']), [
    process.execPath,
    '-e',
    `
    console.log(process.argv[1]);
    process.stdout.write(process.argv[2].slice(0,13));
    setTimeout(()=>{console.log(process.argv[2].slice(13)); console.error(process.env.HOLO_ARCHIVE_KEY); process.exitCode=23;},200);
  `,
    '$(echo expanded)',
    tokens.live,
  ]);
  expect(result.code).toBe(23);
  expect(result.out).toContain('$(echo expanded)');
  expect(result.report().links[1].title.endsWith('[redacted]')).toBe(true);
  expect(result.err.trim()).not.toBe('');
  expect(result.report().command.exitCode).toBe(23);
});
it('AC-6 Ctrl-C reaches the command once, its handler chooses the exit code and the watch finishes', async () => {
  const result = await run(
    flags(),
    [
      process.execPath,
      '-e',
      `
    process.on('SIGINT',()=>{console.error('interrupted'); setTimeout(()=>process.exit(42),100);});
    setTimeout(()=>console.log('ready'),250);
    setTimeout(()=>process.exit(99),5000);
  `,
    ],
    true
  );
  expect(result.err.match(/interrupted/g)).toHaveLength(1);
  expect(result.code).toBe(42);
  expect(result.report().command.exitCode).toBe(42);
  expect(result.report().links[0].directAfter).toBeGreaterThan(0);
});

it('AC-3 a direct page during cannot replace an entire cache window of stored pages after', async () => {
  change = (id, n, res) => {
    if (id === 'live' && n >= 3) res.setHeader('x-holocron-cache', 'HIT');
  };
  const result = await run(flags(), [process.execPath, '-e', 'setTimeout(()=>{},200)']);
  expect(result.code).toBe(4);
  expect(result.report().links[0]).toMatchObject({ directDuring: 1, directAfter: 0 });
  expect(result.out).toMatch(/no direct.*after/i);
});

it('AC-6 F2 Ctrl-C during the cache wait reports missing proof and the command exit', async () => {
  const result = await run(
    flags(),
    [process.execPath, '-e', 'setTimeout(()=>process.exit(23),200)'],
    (send) => {
      change = (id, n, res) => {
        if (id !== 'live' || n !== 3) return;
        res.setHeader('x-holocron-cache', 'HIT');
        res.once('finish', () => setTimeout(send, 100));
      };
    }
  );
  expect(result.code).toBe(4);
  const report = result.report();
  expect(report.command.exitCode).toBe(23);
  expect(report.failed).toBe(0);
  expect(report.links[0]).toMatchObject({ directDuring: 1, directAfter: 0, stored: 1, opens: 3 });
  expect(result.out).toMatch(/no direct.*after/i);
});

it('AC-3/6 F4 explains when missing proof takes precedence over a command failure', async () => {
  change = (id, n, res) => {
    if (id === 'live' && n > 1) res.setHeader('x-holocron-cache', 'HIT');
  };
  const result = await run(flags(), [
    process.execPath,
    '-e',
    'setTimeout(()=>process.exit(23),200)',
  ]);
  expect(result.code).toBe(4);
  expect(result.report().command.exitCode).toBe(23);
  const help = holo(['links', 'watch', '--help']);
  expect(help.status).toBe(0);
  expect(help.stdout).toMatch(
    /1 for any failed open.*4 for missing direct reads.*command's exit code/i
  );
});

it('AC-6 an unhandled interrupt maps to exit 130 and still gets a human report', async () => {
  const result = await run(
    flags().slice(0, -1),
    [
      process.execPath,
      '-e',
      `
    setTimeout(()=>console.log('ready'),250);
    setTimeout(()=>process.exit(99),5000);
  `,
    ],
    true
  );
  expect(result.code).toBe(130);
  expect(result.out).toMatch(/Command .*exit 130/);
  expect(result.out).toMatch(/Lake[\s\S]*direct [1-9][\s\S]*Failed opens 0/);
});

it('AC-7 redacts a complete credential at EOF even when its last character starts another match', async () => {
  const result = await run(flags(), [
    process.execPath,
    '-e',
    'setTimeout(()=>process.stderr.write(process.env.HOLO_ARCHIVE_KEY),150)',
  ]);
  expect(result.code).toBe(0);
  expect(result.err.trim()).not.toBe('');
});

it('AC-6 reports a missing executable without echoing its name or blaming the archive', async () => {
  const result = await run(flags(), [join(archive.persistTo, tokens.live)]);
  expect(result.code).toBe(127);
  expect(result.report().command.exitCode).toBe(127);
  expect(result.err).toMatch(/command/i);
});
