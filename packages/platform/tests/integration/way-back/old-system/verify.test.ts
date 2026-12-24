import { createHash, randomUUID } from 'node:crypto';
import {
  appendFileSync,
  cpSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { aroundAll, beforeEach, expect, it } from 'vitest';
import { openCollection } from '../../../../src/migrate/archive-journal.ts';
import {
  reconcileTransaction,
  resumeOldSystem,
} from '../../../../src/way-back/old-system-pause.ts';
import { recordRevokedKeys } from '../../../../src/way-back/revoked-keys.ts';
import { collectChanges } from './collection.ts';
import { withService } from './service.ts';

let world: Awaited<ReturnType<typeof collectChanges>>;
aroundAll(async (run) => {
  await withService(async (service) => {
    const root = mkdtempSync(join(tmpdir(), 'awd002-'));
    try {
      world = await collectChanges(service, join(root, 'collection'));
      await run();
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
}, 300000);
beforeEach(async () => {
  await world.restore();
});

const labels = ['Private again', 'Reissued link', 'agents', 'editor'];
function report(result: ReturnType<typeof world.verify>, code: number) {
  expect(result.code).toBe(code);
  for (const label of labels) expect(result.output).toContain(label);
  const parsed = JSON.parse(result.output);
  expect(parsed.checked).toHaveLength(4);
  expect(parsed.verdict).toBe(
    code === 0 ? 'in_force' : code === 1 ? 'not_in_force' : 'could_not_check'
  );
  return parsed;
}

it('AWD-002 AC-1 names every withdrawal and refusal, even after re-sharing and while paused', async () => {
  const { request, env, verify, url } = world;
  const denied = await request('/mcp', 'GET', undefined, env.HOLO_KEY_MCP);
  expect(denied.status).toBe(401);
  expect(await denied.json()).toMatchObject({ code: 'KEY_REVOKED' });
  const good = report(verify(), 0);
  expect(good).toMatchObject({ withdrawals: 2, revocations: 2, systemId: expect.any(String) });
  for (const row of good.checked) {
    expect(row.state).toBe('in_force');
    expect(row.found).toMatch(row.kind === 'withdrawal' ? /not found/i : /refused/i);
  }
  await resumeOldSystem(url);
  const text = verify(undefined, false);
  expect(text.code).toBe(0);
  for (const label of labels) expect(text.output).toContain(label);
  for (const event of [world.first, world.second]) {
    expect(text.output).toContain(`${event.shareToken.slice(0, 8)}…`);
  }
  expect(text.output).toMatch(/2 withdrawals.*2 revocations/i);
});

it('AWD-002 AC-1 names both clients when one bearer is revoked twice', async () => {
  const { repeatedDir, url, origin, cli, sql, request, env, privateHash } = world;
  const collection = await openCollection(repeatedDir);
  const rows = await Array.fromAsync(collection.rows('client_keys'));
  expect(
    rows
      .filter((row) => row.keyHash === privateHash)
      .map((row) => row.name)
      .sort()
  ).toEqual(['agents', 'agents (shared key)']);
  const verify = () => cli(['verify', '--collection', repeatedDir, '--door', origin, '--json']);
  for (const order of [rows, rows.toReversed()]) {
    await sql`delete from revoked_client_keys`;
    await reconcileTransaction(url, async (tx) => {
      await recordRevokedKeys(tx, order);
      await recordRevokedKeys(tx, rows);
    });
    const denied = await request('/mcp', 'GET', undefined, env.HOLO_KEY_MCP);
    expect(denied.status).toBe(401);
    expect(await denied.json()).toMatchObject({ code: 'KEY_REVOKED' });
    const result = verify();
    expect(result.code).toBe(0);
    const answer = JSON.parse(result.output);
    expect(answer).toMatchObject({ verdict: 'in_force', withdrawals: 2, revocations: 3 });
    expect(answer.checked).toHaveLength(5);
    for (const row of rows) {
      expect(answer.checked).toContainEqual(
        expect.objectContaining({ subjectId: row.clientId, label: row.name, state: 'in_force' })
      );
    }
  }
  await sql`update revoked_client_keys set name='unrelated' where key_hash=${privateHash}`;
  const broken = verify();
  expect(broken.code).toBe(1);
  expect(
    JSON.parse(broken.output).checked.filter(
      (row: { state: string }) => row.state === 'not_in_force'
    )
  ).toHaveLength(2);
});

it('AWD-002 AC-1/3 reports zero counts and still requires the right door', () => {
  const { emptyDir, origin, cli } = world;
  const check = (door: string) =>
    cli(['verify', '--collection', emptyDir, '--door', door, '--json']);
  const good = check(origin);
  expect(good.code).toBe(0);
  expect(JSON.parse(good.output)).toMatchObject({
    withdrawals: 0,
    revocations: 0,
    verdict: 'in_force',
    checked: [],
  });
  const stopped = check('http://127.0.0.1:9');
  expect(stopped.code).toBe(4);
  expect(JSON.parse(stopped.output)).toMatchObject({
    verdict: 'could_not_check',
    checked: [],
    reason: expect.any(String),
  });
});

it('AWD-002 AC-2 isolates each missing confirmation and prioritizes a known failure', async () => {
  const { sql, url, restore, verify, first, second, privateHash } = world;
  const broken = (label: string, reason: RegExp) => {
    const result = report(verify(), 1);
    const bad = result.checked.filter((row: { state: string }) => row.state !== 'in_force');
    expect(bad).toHaveLength(1);
    expect(bad[0].label).toContain(label);
    expect(bad[0].found).toMatch(reason);
  };
  await resumeOldSystem(url);
  await sql`update documents set share_token=${second.shareToken} where id=${second.documentId}`;
  broken('Reissued link', /open|public/i);
  await restore();
  await resumeOldSystem(url);
  await sql`update documents set is_public=true,share_token=${randomUUID()} where id=${first.documentId}`;
  broken('Private again', /public/i);
  await restore();
  await sql`update revoked_client_keys set client_id=${randomUUID()} where key_hash=${privateHash}`;
  broken('agents', /door/i);
  await restore();
  await sql`delete from revoked_client_keys where key_hash=${privateHash}`;
  broken('agents', /record|missing/i);
  const mixed = report(verify('http://127.0.0.1:9'), 1);
  expect(mixed.checked.map((r: { state: string }) => r.state).sort()).toEqual([
    'could_not_check',
    'could_not_check',
    'could_not_check',
    'not_in_force',
  ]);
});

it('AWD-002 AC-2 rejects a listed revocation when the door admits the bearer', async () => {
  const { sql, verify } = world;
  await withService(async (door) => {
    const [control] = await sql`select system_id from way_back_control`;
    await door.sql`update way_back_control set system_id=${control?.system_id}`;
    const bearer = door.env.HOLO_KEY_MCP;
    const digest = createHash('sha256').update(bearer).digest('hex');
    for (const row of await sql`select * from revoked_client_keys`) {
      const hash = row.name === 'editor' ? row.key_hash : digest;
      await door.sql`insert into revoked_client_keys values(${hash},${row.client_id},${row.name},${row.revoked_at})`;
    }
    const probe = () => door.request('/mcp', 'GET', undefined, bearer);
    expect((await probe()).status).toBe(401);
    // Damage only the door's copy. The client still appears in a scan, but
    // its missing digest cannot match the gate's equality lookup.
    await door.sql`alter table revoked_client_keys drop constraint revoked_client_keys_pkey`;
    await door.sql`alter table revoked_client_keys alter column key_hash drop not null`;
    await door.sql`update revoked_client_keys set key_hash=null where key_hash=${digest}`;
    expect((await probe()).status).toBe(405);
    const status = await (await door.request('/api/way-back/status')).json();
    expect
      .soft(status.revokedKeys)
      .toContainEqual(expect.objectContaining({ name: 'agents', refused: false }));
    const answer = report(verify(door.origin, true, door.env.HOLO_KEY_RN), 1);
    expect(
      answer.checked.filter((entry: { state: string }) => entry.state !== 'in_force')
    ).toMatchObject([{ label: 'agents', state: 'not_in_force' }]);
  });
});

it('AWD-002 AC-2 will not substitute another client on a stale door with the same system ID', async () => {
  const { sql, verify } = world;
  await withService(async (other) => {
    const [control] = await sql`select system_id from way_back_control`;
    await other.sql`update way_back_control set system_id=${control?.system_id}`;
    // A copy taken before the reconcile can have the right system ID but a
    // different refused client. Check the door independently of the local rows.
    const rows = await sql`select * from revoked_client_keys`;
    for (const row of rows) {
      const stale = row.name === 'editor';
      const digest = stale ? createHash('sha256').update(randomUUID()).digest('hex') : row.key_hash;
      await other.sql`insert into revoked_client_keys values(${digest},${row.client_id},${stale ? 'wrong client' : row.name},${row.revoked_at})`;
    }
    const answer = report(verify(other.origin, true, other.env.HOLO_KEY_RN), 1);
    expect(
      answer.checked.filter((entry: { state: string }) => entry.state !== 'in_force')
    ).toMatchObject([{ label: 'editor', state: 'not_in_force' }]);
  });
});

it('AWD-002 AC-3 rejects a damaged export and a stopped, wrong, failing or refusing door', async () => {
  const { sql, dir, origin, verify, cli, env } = world;
  const stopped = report(verify('http://127.0.0.1:9'), 4);
  for (const row of stopped.checked) expect(row.state).toBe('could_not_check');
  await withService(async (other) => {
    const wrong = report(verify(other.origin, true, other.env.HOLO_KEY_RN), 4);
    for (const row of wrong.checked) expect(row.found).toMatch(/different|mismatch|wrong/i);
  });
  await sql`alter table documents rename column category to category_unavailable`;
  try {
    const failed = report(verify(), 4);
    expect(failed.checked[0].found).toContain('500');
  } finally {
    await sql`alter table documents rename column category_unavailable to category`;
  }
  const damaged = join(dir, '..', 'damaged');
  cpSync(dir, damaged, { recursive: true });
  appendFileSync(join(damaged, 'journal.jsonl'), '!');
  const refused = cli(['verify', '--collection', damaged, '--door', origin, '--json']);
  expect(refused.code).toBe(2);
  expect(refused.output).toMatch(/collection/i);
  await sql`insert into revoked_client_keys values(${createHash('sha256').update(env.HOLO_KEY_RN).digest('hex')},'operator','operator',now())`;
  const refusedKey = report(verify(), 4);
  expect(refusedKey.checked[0].found).toContain('KEY_REVOKED');
});

it('AWD-002 AC-7 never writes or exposes secrets in text, JSON or errors', async () => {
  const { sql, dir, env, cli, verify } = world;
  const snapshot = async () => {
    const digest = createHash('sha256');
    for (const root of [dir, env.HOLO_BLOB_ROOT]) {
      for (const file of readdirSync(root, { recursive: true, encoding: 'utf8' }).sort()) {
        const path = join(root, file);
        digest.update(file).update(String(statSync(path).mtimeMs));
        if (statSync(path).isFile()) digest.update(readFileSync(path));
      }
    }
    for (const table of [
      'documents',
      'revoked_client_keys',
      'way_back_control',
      'file_objects',
      'document_assets',
    ]) {
      digest.update(JSON.stringify(await sql`select xmin::text,* from ${sql(table)} order by 2`));
    }
    return digest.digest('hex');
  };
  const before = await snapshot();
  for (const json of [true, false]) {
    expect(verify(undefined, json).code).toBe(0);
    expect(verify('http://127.0.0.1:9', json).code).toBe(4);
    expect(cli(['status', ...(json ? ['--json'] : [])]).code).toBe(0);
    expect(cli(['verify', '--door', env.HOLO_KEY_RN, ...(json ? ['--json'] : [])]).code).toBe(2);
  }
  expect(await snapshot()).toBe(before);
  await sql`alter table revoked_client_keys rename to inaccessible`;
  try {
    for (const json of [true, false]) {
      expect(cli(['status', ...(json ? ['--json'] : [])]).code).toBe(4);
      expect(verify(undefined, json).code).toBe(4);
    }
  } finally {
    await sql`alter table inaccessible rename to revoked_client_keys`;
  }
  expect(await snapshot()).toBe(before);
});
