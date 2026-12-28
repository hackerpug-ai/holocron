import path from 'node:path';
import { expect, it, onTestFinished } from 'vitest';
import { getPlatformProxy } from 'wrangler';
import { connectClient, createLocalArchive, rawPost, startDoor } from '../harness/door-harness';
import { d1Rows, holo } from '../harness/holo-cli';

const moving =
  'The archive is moving. Writes are paused and this change was not saved; reading still works. Try again later.';

it('AWJ-001 AC-1/2/3 fences holo clients revoke and keeps the original revocation across reissue', async () => {
  const archive = await createLocalArchive();
  const { persistTo } = archive;
  const name = 'journal-client';
  const issue = () =>
    holo(['clients', 'issue', name, '--scopes', 'archive:read', '--local'], { persistTo });
  const revoke = () => holo(['clients', 'revoke', name, '--local'], { persistTo });
  try {
    const proxy = await getPlatformProxy<{ DB: D1Database }>({
      configPath: path.resolve(import.meta.dirname, '../../wrangler.jsonc'),
      remoteBindings: false,
      persist: { path: path.join(persistTo, 'v3') },
    });
    try {
      const { DB } = proxy.env;
      const key = DB.prepare(
        'SELECT clientId, key_hash, revoked_at FROM client_keys WHERE name = ?'
      ).bind(name);
      const readKey = () =>
        key.first<{ clientId: string; key_hash: string; revoked_at: string | null }>();
      const count = () => DB.prepare('SELECT count(*) AS n FROM mutation_journal').first('n');

      expect(issue().status).toBe(0);
      const original = await readKey();
      if (!original) throw new Error('Missing issued client');
      expect(await count()).toBe(0);

      await DB.prepare(
        "INSERT INTO archive_control (id, paused_at) VALUES (1, datetime('now'))"
      ).run();
      const paused = revoke();
      expect(paused.status).not.toBe(0);
      expect(paused.stderr).toContain(moving);
      // The CLI keeps only the first line of Wrangler's multiline JSON error.
      // Read the exact abort text from the same guarded statement on the binding.
      await expect(
        DB.prepare(
          `UPDATE client_keys SET revoked_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
           WHERE name = ? AND revoked_at IS NULL RETURNING name, revoked_at`
        )
          .bind(name)
          .first()
      ).rejects.toThrow(/ARCHIVE_PAUSED/);
      expect((await readKey())?.revoked_at).toBeNull();
      expect(await count()).toBe(0);

      await DB.prepare('UPDATE archive_control SET paused_at = NULL WHERE id = 1').run();
      expect(revoke().status).toBe(0);
      const revokedAt = (await readKey())?.revoked_at;
      expect(revokedAt).toBeTruthy();
      expect(revoke().status).toBe(0);
      expect(issue().status).toBe(0);
      const current = await readKey();
      expect(current?.revoked_at).toBeNull();
      expect(current?.key_hash !== original.key_hash).toBe(true);

      // Compare the hash inside D1 so a failed assertion never prints one.
      const { results } = await DB.prepare(
        `SELECT seq, class, op, subject_id, recorded_at,
                json_extract(payload, '$.name') AS name,
                json_extract(payload, '$.revokedAt') AS revokedAt,
                json_extract(payload, '$.keyHash') = ? AS originalHash,
                (SELECT count(*) FROM json_each(payload)) AS fields
         FROM mutation_journal ORDER BY seq`
      )
        .bind(original.key_hash)
        .all();
      expect(results).toEqual([
        {
          seq: 1,
          class: 'client-key',
          op: 'revoke',
          subject_id: original.clientId,
          recorded_at: expect.stringMatching(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/),
          name,
          revokedAt,
          originalHash: 1,
          fields: 3,
        },
      ]);
    } finally {
      await proxy.dispose();
    }
  } finally {
    archive.dispose();
  }
});

it('AWJ-002 AC-4/6 pauses and resumes the same running door and keeps a refused key active', async () => {
  if (process.env.DOOR_TARGET_URL) throw new Error('Only a local archive is allowed');
  const archive = await createLocalArchive();
  onTestFinished(archive.dispose);
  const { persistTo } = archive;
  const local = (...args: string[]) => holo([...args, '--local'], { persistTo });
  const name = 'moving-client';
  const issued = local('clients', 'issue', name, '--scopes', 'archive:read,archive:write');
  expect(issued.status).toBe(0);
  const key = /^secret: (.+)$/m.exec(issued.stdout)?.[1];
  if (!key) throw new Error('No client credential');
  const door = await startDoor({ persistTo });
  onTestFinished(() => door.stop());
  const client = await connectClient(door.url, key);
  onTestFinished(() => client.close());
  const save = (title: string) =>
    client.callTool({ name: 'store_document', arguments: { title, content: 'Notes' } });
  const checkKey = () => rawPost(door.url, key, { jsonrpc: '2.0', id: 1, method: 'tools/list' });

  expect(d1Rows(persistTo, 'SELECT id FROM archive_control')).toEqual([]);
  expect(await save('Before')).toMatchObject({
    structuredContent: { documentId: expect.any(String) },
  });
  expect(local('archive', 'pause').status).toBe(0);
  expect(await save('During')).toMatchObject({
    isError: true,
    content: [{ type: 'text', text: expect.stringContaining(moving) }],
  });
  const refused = local('clients', 'revoke', name);
  expect(refused.status).toBe(1);
  expect(refused.stdout).toBe('');
  expect(refused.stderr.trim()).toBe(
    `holo clients: ${moving}\n${name} still works: nothing was revoked.`
  );
  expect((await checkKey()).status).toBe(200);

  expect(local('archive', 'resume').status).toBe(0);
  expect(await save('After')).toMatchObject({
    structuredContent: { documentId: expect.any(String) },
  });
  expect(d1Rows(persistTo, 'SELECT title FROM documents ORDER BY rowid')).toEqual([
    { title: 'Before' },
    { title: 'After' },
  ]);
  const revoked = local('clients', 'revoke', name);
  expect(revoked.status).toBe(0);
  expect(revoked.stdout).toContain(`revoked ${name} `);
  expect(await checkKey()).toMatchObject({ status: 401, body: { code: 'KEY_REVOKED' } });
  // A repeat reports the stored date even while paused. No new change is due.
  expect(local('archive', 'pause').status).toBe(0);
  expect(local('clients', 'revoke', name)).toEqual(revoked);
}, 180_000);

it('AWJ-002 keeps an unrelated Wrangler failure distinct from a refused revocation', async () => {
  const archive = await createLocalArchive();
  onTestFinished(archive.dispose);
  const result = holo(['clients', 'revoke', 'other', '--local'], {
    persistTo: path.join(archive.persistTo, 'unmigrated'),
  });
  expect(result.status).toBe(1);
  expect(result.stderr).toContain('wrangler d1 execute DB exited');
  expect(result.stderr).not.toContain('still works');
});
