import path from 'node:path';
import { expect, it } from 'vitest';
import { getPlatformProxy } from 'wrangler';
import { connectClient, createLocalArchive, startDoor } from '../harness/door-harness';
import { holo } from '../harness/holo-cli';

const MOVING =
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
      expect(paused.stderr).toContain(MOVING);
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

it('AWJ-002 AC-4/6 pauses and resumes a running door, and says a stopped revocation left the key working', async () => {
  const archive = await createLocalArchive();
  const { persistTo } = archive;
  const run = (...args: string[]) => holo([...args, '--local'], { persistTo });
  const name = 'moving-client';
  try {
    const door = await startDoor({ persistTo });
    try {
      const issued = run('clients', 'issue', name, '--scopes', 'archive:read,archive:write');
      const secret = /^secret: (holo_\S+)$/m.exec(issued.stdout)?.[1];
      if (!secret) throw new Error('Missing issued secret');
      // Each call opens a new connection, so an answer also proves the key opens the door.
      const save = async () => {
        const client = await connectClient(door.url, secret);
        try {
          return await client.callTool({
            name: 'store_document',
            arguments: { title: 'Moving', content: 'Saved while live' },
          });
        } finally {
          await client.close();
        }
      };

      // The first round starts with no control row, the second with one.
      for (let round = 0; round < 2; round += 1) {
        expect((await save()).isError).toBeUndefined();
        expect(run('archive', 'pause').status).toBe(0);
        const stopped = run('clients', 'revoke', name);
        expect(stopped).toEqual({
          status: 1,
          stdout: '',
          stderr: `holo clients: ${MOVING}\n${name} still works: nothing was revoked.\n`,
        });
        expect(await save()).toEqual({
          isError: true,
          content: [
            {
              type: 'text',
              text: JSON.stringify({
                code: 'ARCHIVE_READ_ONLY',
                message: MOVING,
                action: 'Keep reading as usual, and retry this change later.',
              }),
            },
          ],
        });
        expect(run('archive', 'resume').status).toBe(0);
        expect((await save()).isError).toBeUndefined();
      }

      const revoked = run('clients', 'revoke', name);
      expect(revoked.status).toBe(0);
      expect(revoked.stdout).toMatch(/^revoked moving-client \d{4}-\d\d-\d\d UTC\n$/);
      await expect(save()).rejects.toThrow();
    } finally {
      await door.stop();
    }
  } finally {
    archive.dispose();
  }
});
