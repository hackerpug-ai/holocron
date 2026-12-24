import { randomUUID } from 'node:crypto';
import { expect, it } from 'vitest';
import { withDatabase } from './database.ts';
import { oldCli } from './old-cli.ts';

it('AWD-002 AC-6 prepares a snapshot and safely repeats each local control', async () => {
  await withDatabase(async ({ url, sql }) => {
    await sql`drop table revoked_client_keys,way_back_control`;
    const db = new URL(url).pathname.slice(1);
    const command = (verb: string) => {
      const result = oldCli(url, [verb, '--json']);
      expect(result.code).toBe(0);
      expect(result.output).toContain(db);
      return JSON.parse(result.output);
    };
    expect(command('status')).toMatchObject({ prepared: false, paused: false, systemId: null });
    expect(oldCli(url, ['pause']).code).toBe(2);
    const prepared = command('prepare');
    expect(prepared).toMatchObject({ prepared: true, paused: false, systemId: expect.any(String) });
    expect(command('prepare')).toEqual(prepared);
    const paused = command('pause');
    expect(paused).toMatchObject({
      paused: true,
      pausedAt: expect.any(String),
      systemId: prepared.systemId,
    });
    expect(command('pause')).toEqual(paused);
    expect(command('status')).toMatchObject(paused);
    const text = oldCli(url, ['status']);
    expect(text.code).toBe(0);
    expect(text.output).toContain(db);
    expect(text.output).toContain(paused.pausedAt);
    expect(command('resume')).toMatchObject({ paused: false, pausedAt: null });
    expect(command('resume')).toMatchObject({ paused: false, pausedAt: null });
  });
});

it('AWD-002 AC-6 refuses absent and nonlocal targets and never echoes arguments', () => {
  const secret = randomUUID();
  for (const verb of ['prepare', 'pause', 'resume', 'status']) {
    for (const url of [
      '',
      `postgres://user:${secret}@192.0.2.1/db`,
      `postgres://127.0.0.1/db?host=${secret}`,
    ]) {
      const result = oldCli(url, [verb, '--json']);
      expect(result.output.includes(secret)).toBe(false);
      expect(result.code).toBe(2);
      expect(JSON.parse(result.output).error).toContain('DATABASE_URL');
    }
  }
  const bad = oldCli('postgres://127.0.0.1:9/db', ['pause', '--key', secret]);
  expect(bad.output.includes(secret)).toBe(false);
  expect(bad.code).toBe(2);
});

it('AWD-002 AC-6 releases a queued pause on lock timeout and permits a safe retry', async () => {
  await withDatabase(async ({ url, sql }) => {
    await sql.begin(async (tx) => {
      await tx`update documents set is_public=false where false`;
      const blocked = oldCli(url, ['pause', '--json']);
      expect(blocked.code).toBe(4);
      expect(blocked.output).toMatch(/LOCK_TIMEOUT.*retry/i);
    });
    expect((await sql`select paused_at from way_back_control`)[0]?.paused_at).toBeNull();
    expect(oldCli(url, ['pause']).code).toBe(0);
    expect((await sql`select paused_at from way_back_control`)[0]?.paused_at).toBeInstanceOf(Date);
  });
});
