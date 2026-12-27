import { randomUUID } from 'node:crypto';
import { aroundAll, expect, it } from 'vitest';
import { connectClient } from '../../../../archive/tests/harness/door-harness.ts';
import { startOldDoor } from '../../../src/migrate/way-back/old-door.ts';
import { pauseOldSystem } from '../../../src/way-back/old-system-pause.ts';
import { requirePlatformIt } from '../helpers/require-platform-it.ts';
import { type RollbackWorld, withRollbackWorld } from './harness.ts';
import { call, moving } from './old-system/service.ts';

requirePlatformIt('AWB-003');
const timeout = 300_000;
let world: RollbackWorld;
aroundAll(async (run) => {
  await withRollbackWorld(async (made) => {
    world = made;
    await run();
  });
}, 1_800_000);

it(
  'AC-2 serves the copy on loopback with run keys without creating a table',
  async () => {
    await world.withCopy(async (copy) => {
      const tables = () =>
        copy.sql`SELECT tablename FROM pg_tables WHERE schemaname='public' ORDER BY tablename`;
      const before = await tables();
      const door = await startOldDoor(copy, { keys: { web: world.revokedKey } });
      try {
        expect(door.origin).toMatch(/^http:\/\/127\.0\.0\.1:\d+$/);
        const client = await connectClient(`${door.origin}/mcp`, world.revokedKey);
        try {
          expect((await call(client, 'list_documents', { limit: 1 })).isError).toBeFalsy();
          await pauseOldSystem(copy.databaseUrl);
          expect(
            (await call(client, 'update_document', { documentId: randomUUID() })).content[0]
          ).toMatchObject({ text: JSON.stringify(moving) });
        } finally {
          await client.close();
        }
        expect(await tables()).toEqual(before);
      } finally {
        await door.stop();
      }
      await expect(fetch(`${door.origin}/api/way-back/status`)).rejects.toThrow();
    });
  },
  timeout
);
