import { createHash, randomUUID } from 'node:crypto';
import { expect, it } from 'vitest';
import { pauseOldSystem } from '../../../../src/way-back/old-system-pause.ts';
import { recordRevokedKeys } from '../../../../src/way-back/revoked-keys.ts';
import { withService } from './service.ts';

const status = '/api/way-back/status';
const revokedAt = '2026-12-08T23:59:59.000Z';

it('AWD-002 AC-4 checks the presented hash on the next request, after checking scope', async () => {
  await withService(async ({ request, sql, url, env }) => {
    const mcp = env.HOLO_KEY_MCP;
    const rn = env.HOLO_KEY_RN;
    const get = (path: string, key: string) => request(path, 'GET', undefined, key);
    expect((await get('/mcp', mcp)).status).toBe(405);
    expect((await get(status, '')).status).toBe(401);
    await pauseOldSystem(url);
    const revoke = async (key: string, name: string) => {
      const clientId = randomUUID();
      const keyHash = createHash('sha256').update(key).digest('hex');
      await sql.begin(async (tx) => {
        for (let i = 0; i < 2; i++)
          await recordRevokedKeys(tx, [{ clientId, keyHash, name, revokedAt }]);
      });
      return { clientId, name, revokedAt, refused: true };
    };
    const first = await revoke(mcp, 'agents (shared key)');
    const refused = async (path: string, key: string, name: string) => {
      const response = await get(path, key);
      expect(response.status).toBe(401);
      expect(await response.json()).toEqual({
        error: 'unauthorized',
        code: 'KEY_REVOKED',
        message: `Client ${name} was revoked on 2026-12-08 UTC.`,
      });
    };
    await refused('/mcp', mcp, first.name);
    await refused(`/blobs/${randomUUID()}`, mcp, first.name);
    expect((await get(status, mcp)).status).toBe(403);
    const state = await get(status, rn);
    expect(state.status).toBe(200);
    expect(await state.json()).toEqual({
      systemId: expect.any(String),
      prepared: true,
      paused: true,
      pausedAt: expect.any(String),
      revokedKeys: [first],
    });
    // Another bearer under the same name is still admitted.
    await revoke(randomUUID(), 'phone');
    expect((await get(status, rn)).status).toBe(200);
    await revoke(rn, 'phone');
    await refused(status, rn, 'phone');
    await refused('/api/documents', rn, 'phone');
  });
});

it('AWD-002 AC-5 fails closed on lost revocations and admits unprepared snapshots', async () => {
  await withService(async ({ request, sql, env }) => {
    const probe = async () => {
      expect((await request('/health', 'GET', undefined, '')).status).toBe(200);
      expect((await request('/article/public', 'GET', undefined, '')).status).toBe(200);
    };
    await sql`insert into documents(id,title,content,is_public,share_token) values(gen_random_uuid(),'Available','Content',true,'public')`;
    await sql`drop table revoked_client_keys`;
    for (const [path, key] of [
      [status, env.HOLO_KEY_RN],
      ['/mcp', env.HOLO_KEY_MCP],
      ['/blobs/file', env.HOLO_KEY_RN],
    ] as const) {
      const result = await request(path, 'GET', undefined, key);
      expect(result.status).toBe(503);
      expect(await result.json()).toMatchObject({
        code: 'KEY_CHECK_UNAVAILABLE',
        message: expect.stringMatching(/could not.*check/i),
      });
    }
    await probe();
    await sql`drop table way_back_control`;
    expect((await request('/mcp', 'GET', undefined, env.HOLO_KEY_MCP)).status).toBe(405);
    expect(await (await request(status)).json()).toEqual({
      prepared: false,
      systemId: null,
      paused: false,
      pausedAt: null,
      revokedKeys: [],
    });
    await probe();
  });
});

it('AWD-002 AC-5 bounds an unreadable list even while a lock is held', async () => {
  await withService(async ({ sql, env, origin }) => {
    await sql.begin(async (tx) => {
      await tx`lock table revoked_client_keys in access exclusive mode`;
      const result = await fetch(`${origin}/mcp`, {
        headers: { authorization: `Bearer ${env.HOLO_KEY_MCP}` },
        signal: AbortSignal.timeout(7000),
      });
      expect(result.status).toBe(503);
      expect(await result.json()).toMatchObject({ code: 'KEY_CHECK_UNAVAILABLE' });
    });
  });
});
