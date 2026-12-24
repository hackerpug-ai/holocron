import path from 'node:path';
import { expect, it } from 'vitest';
import { getPlatformProxy } from 'wrangler';
import { createLocalArchive } from '../harness/door-harness';
import { holo } from '../harness/holo-cli';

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
      expect(paused.stderr).toContain('wrangler d1 execute DB exited');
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
