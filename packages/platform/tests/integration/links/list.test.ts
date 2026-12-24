import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createLocalArchive } from '../../../../archive/tests/harness/door-harness.ts';
import { d1Rows, type HoloResult, holo } from '../../../../archive/tests/harness/holo-cli.ts';
import { readShareState } from '../../../src/web/share-state.ts';

const root = resolve(import.meta.dirname, '../../../../..');
const tokens = [`mcp-${randomUUID()}`, randomUUID(), randomUUID()] as const;
const credential = `invalid-${randomUUID()}`;

// Only the fixture writes. The door would clear the token on unshare.
function seed(persistTo: string, sql: string) {
  const result = spawnSync(
    join(root, 'node_modules/.bin/wrangler'),
    ['d1', 'execute', 'DB', '--local', '--persist-to', persistTo, '--json', '--command', sql],
    {
      cwd: join(root, 'packages/archive'),
      env: { ...process.env, CI: '1', WRANGLER_SEND_METRICS: 'false' },
      timeout: 60_000,
    }
  );
  expect(result.status, 'seed the local D1').toBe(0);
}

function snapshot(persistTo: string) {
  return ['documents', 'document_assets', 'file_objects'].map((table) =>
    d1Rows(persistTo, `SELECT * FROM ${table} ORDER BY rowid`)
  );
}

function expectPrivate(output: string) {
  for (const value of [...tokens, credential]) {
    expect(output.includes(value), 'unexpected credential or whole token').toBe(false);
  }
}

function expectReadFailure(result: HoloResult) {
  expectPrivate(result.stdout + result.stderr);
  expect(result.status).toBe(4);
  expect(result.stdout).toBe('');
  expect(result.stderr).toMatch(/Cloudflare|D1|archive/i);
  expect(result.stderr).not.toMatch(/\d+ links|"total"|\/d\//);
}

const unshared =
  "INSERT INTO documents (id, title, created_at) VALUES ('never', 'Unshared', '2026-01-01')";

describe('holo links list on a migrated local archive', () => {
  let archive: Awaited<ReturnType<typeof createLocalArchive>>;
  let before: ReturnType<typeof snapshot>;

  beforeAll(async () => {
    archive = await createLocalArchive();
    seed(
      archive.persistTo,
      `
      ${unshared};
      INSERT INTO documents (id, title, content, is_public, share_token, created_at) VALUES
        ('a', '文 "one"' || char(10) || 'two' || char(27) || char(8232) || 'three',
         'café文', 1, '${tokens[0]}', '2026-01-01'),
        ('b', '', NULL, 0, '${tokens[1]}', '2026-01-01'),
        ('c', NULL, '', 1, '${tokens[2]}', '2026-01-01');
      INSERT INTO file_objects (id, content_hash, created_at) VALUES
        ('fig1', 'hash1', '2026-01-01'), ('fig2', 'hash2', '2026-01-01');
      INSERT INTO document_assets VALUES
        ('a', 'fig1', '2026-01-01'), ('a', 'fig2', '2026-01-01'),
        ('b', 'fig1', '2026-01-01'), ('never', 'fig2', '2026-01-01');
    `
    );
    before = snapshot(archive.persistTo);
  }, 120_000);

  afterAll(() => {
    try {
      expect(snapshot(archive.persistTo)).toEqual(before);
    } finally {
      archive.dispose();
    }
  }, 90_000);

  function list(...flags: string[]) {
    const result = holo(['links', 'list', '--local', ...flags], { persistTo: archive.persistTo });
    expectPrivate(result.stderr);
    expect(result.status).toBe(0);
    expect(result.stderr).toBe('');
    return result.stdout.trimEnd();
  }

  it('AC-1 supplies LNK-002 with the original tokens, body byte lengths and figure hashes', async () => {
    const rows = await readShareState({ persistTo: archive.persistTo });
    expect(rows.map((row) => row.token)).toEqual(tokens);
    expect(rows.map((row) => row.bodyBytes)).toEqual([8, 0, 0]);
    expect(rows.map((row) => row.figures)).toEqual([
      [
        { id: 'fig1', content_hash: 'hash1' },
        { id: 'fig2', content_hash: 'hash2' },
      ],
      [{ id: 'fig1', content_hash: 'hash1' }],
      [],
    ]);
  });

  it('AC-1 lists each token once, including the private link, with a single-line title and counts', () => {
    const output = list();
    expectPrivate(output);
    const lines = output.split('\n');
    expect(lines).toHaveLength(5);
    expect(lines[0]).toMatch(/STATE\s+DOCUMENT\s+FIGURES\s+TOKEN\s+TITLE/);
    expect(lines[1]).toMatch(/^live\s+a\s+2\s+\S+\s+文 "one" two three$/);
    expect(lines[2]).toMatch(/^withdrawn\s+b\s+1\s+/);
    expect(lines[3]).toMatch(/^live\s+c\s+0\s+/);
    expect(lines[4]).toBe('3 links: 2 live, 1 withdrawn');
    expect(output).not.toMatch(/Unshared|never|\/d\//);
    tokens.forEach((token, index) => {
      expect(lines[index + 1]).toContain(`${token.slice(0, 8)}…`);
    });
  });

  it('AC-5 keeps whole tokens out of JSON and adds only requested paths in either format', () => {
    const plain = list('--json');
    expectPrivate(plain);
    const links = [
      { state: 'live', documentId: 'a', figureCount: 2, title: '文 "one" two three' },
      { state: 'withdrawn', documentId: 'b', figureCount: 1, title: '' },
      { state: 'live', documentId: 'c', figureCount: 0, title: '' },
    ].map((row, index) => ({ ...row, token: `${tokens[index]?.slice(0, 8)}…` }));
    const counts = { total: 3, live: 2, withdrawn: 1 };
    expect(JSON.parse(plain)).toEqual({ links, ...counts });
    const shown = list('--show-links');
    const json = JSON.parse(list('--show-links', '--json'));
    expect(json).toEqual({
      ...counts,
      links: links.map((link, index) => ({ ...link, path: `/d/${tokens[index]}` })),
    });
    tokens.forEach((token, index) => {
      expect(shown.split('\n')[index + 1]).toContain(`/d/${token}`);
      expect(shown.split(token)).toHaveLength(2);
    });
    expect(shown.split('\n').at(-1)).toBe('3 links: 2 live, 1 withdrawn');
  });
});

describe('AC-1 complete output through a slow pipe (F-LNK-001-1)', () => {
  let archive: Awaited<ReturnType<typeof createLocalArchive>>;
  const ids = Array.from({ length: 1500 }, (_, i) => `article-${String(i + 1).padStart(4, '0')}`);

  beforeAll(async () => {
    archive = await createLocalArchive();
    seed(
      archive.persistTo,
      `
      INSERT INTO documents (id, title, share_token, is_public, created_at)
      WITH RECURSIVE docs(i) AS (VALUES(1) UNION ALL SELECT i + 1 FROM docs WHERE i < 1500)
      SELECT printf('article-%04d', i), 'Archive document number ' || i,
             lower(hex(randomblob(16))), i % 2, '2026-01-01' FROM docs
    `
    );
  }, 120_000);

  afterAll(() => archive?.dispose());

  // holo() drains stdout immediately. Pause after the first byte instead, so
  // the pipe fills regardless of how long Wrangler takes to start.
  function slowPipe(...flags: string[]) {
    const result = spawnSync(
      'bash',
      [
        '-o',
        'pipefail',
        '-c',
        '"$@" | { IFS= read -r -n 1 first && sleep 0.25 && printf "%s" "$first" && cat; }',
        'slow-reader',
        join(root, 'bin/holo'),
        'links',
        'list',
        '--local',
        ...flags,
      ],
      {
        encoding: 'utf8',
        timeout: 90_000,
        env: { ...process.env, HOLO_CLI: '', HOLO_ARCHIVE_PERSIST_TO: archive.persistTo },
      }
    );
    expect(result.status).toBe(0);
    expect(Buffer.byteLength(result.stdout)).toBeGreaterThan(64 * 1024);
    return result.stdout;
  }

  it('delivers every text row and the closing counts', () => {
    const lines = slowPipe().trimEnd().split('\n');
    expect(lines.at(-1)).toBe('1500 links: 750 live, 750 withdrawn');
    expect(lines.slice(1, -1).map((line) => line.split(/\s+/)[1])).toEqual(ids);
  });

  it('delivers complete JSON with the requested paths', () => {
    const report = JSON.parse(slowPipe('--json', '--show-links'));
    expect(report.total).toBe(1500);
    expect(report.links.map((link: { documentId: string }) => link.documentId)).toEqual(ids);
    expect(
      report.links.every((link: { path: string }) => /^\/d\/[a-f0-9]{32}$/.test(link.path))
    ).toBe(true);
  });
});

it('AC-2 distinguishes a successful read of unshared documents from a failed read', async () => {
  const archive = await createLocalArchive();
  try {
    seed(archive.persistTo, unshared);
    const rows = () => d1Rows(archive.persistTo, 'SELECT * FROM documents');
    const before = rows();
    const result = holo(['links', 'list', '--local'], archive);
    expect(result.status).toBe(0);
    expect(result.stdout.trim()).toBe('0 links: 0 live, 0 withdrawn');
    expect(rows()).toEqual(before);
  } finally {
    archive.dispose();
  }
});

it('AC-5 masks links copied into other titles and never echoes credentials', async () => {
  const archive = await createLocalArchive();
  try {
    seed(
      archive.persistTo,
      `
      INSERT INTO documents (id, title, share_token, is_public, created_at) VALUES
        ('a', 'See /d/${tokens[1]} and ${credential}', '${tokens[0]}', 1, '2026-01-01'),
        ('b', 'Private', '${tokens[1]}', NULL, '2026-01-01')
    `
    );
    for (const flags of [[], ['--json'], ['--show-links']]) {
      const result = holo(['links', 'list', '--local', ...flags], {
        persistTo: archive.persistTo,
        env: { CLOUDFLARE_API_TOKEN: credential },
      });
      expect(result.status).toBe(0);
      expectPrivate(result.stderr);
      expect(result.stdout.includes(credential)).toBe(false);
      if (!flags.includes('--show-links')) expectPrivate(result.stdout);
      expect(result.stdout).toContain(`See /d/${tokens[1].slice(0, 8)}…`);
      expect(result.stdout).toContain('withdrawn');
    }
  } finally {
    archive.dispose();
  }
});

it('AC-3 reports missing tables and missing or refused Cloudflare access without counts', () => {
  const home = mkdtempSync(join(tmpdir(), 'links-empty-'));
  try {
    const env = {
      HOME: home,
      WRANGLER_HOME: home,
      XDG_CONFIG_HOME: home,
      CLOUDFLARE_API_TOKEN: undefined,
    };
    expectReadFailure(holo(['links', 'list', '--local'], { persistTo: home, env }));
    const missing = holo(['links', 'list', '--env', 'rehearsal'], { env });
    expectReadFailure(missing);
    expect(missing.stderr).toMatch(/credential/i);
    expectReadFailure(
      holo(['links', 'list', '--env', 'preview', '--json'], {
        env: { ...env, CLOUDFLARE_API_TOKEN: credential },
      })
    );
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

it('AC-3 rejects a malformed row without emitting earlier links, even with --show-links', async () => {
  const archive = await createLocalArchive();
  try {
    seed(
      archive.persistTo,
      `
      INSERT INTO documents (id, title, share_token, created_at) VALUES
        ('a', 'Valid', '${tokens[0]}', '2026-01-01'),
        ('b', X'FF', '${tokens[1]}', '2026-01-01')
    `
    );
    expectReadFailure(holo(['links', 'list', '--local', '--show-links'], archive));
  } finally {
    archive.dispose();
  }
});

it('AC-4 refuses missing, unknown, production and ambiguous targets before requesting access', () => {
  const env = { HOLO_ARCHIVE_PERSIST_TO: undefined, CLOUDFLARE_API_TOKEN: credential };
  for (const args of [
    [],
    ['--local'],
    ['--env'],
    ['--env', 'production'],
    ['--env=unknown'],
    ['--env', 'constructor'],
    ['--env', '__proto__'],
    ['--env', 'preview', '--local'],
    ['--env', 'production', '--env', 'preview'],
    ['--env', 'preview', '--unknown'],
    ['--env', 'preview', credential],
  ]) {
    const result = holo(['links', 'list', ...args], { env });
    expectPrivate(result.stdout + result.stderr);
    expect(result.status).toBe(2);
    expect(result.stdout).toBe('');
    expect(result.stderr).toContain('preview');
    expect(result.stderr).toContain('rehearsal');
    expect(result.stderr).toContain('--local');
  }
});

it('AC-4 advertises the group and its targets without changing the existing groups', () => {
  expect(holo(['--help']).stdout).toContain('links list');
  expect(holo(['links', '--help']).stdout).toContain('--show-links');
  expect(holo(['clients', '--help']).status).toBe(0);
  expect(holo(['migrate', '--help']).status).toBe(0);
});
