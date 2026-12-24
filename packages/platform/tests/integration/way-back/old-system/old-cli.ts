import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';

export function oldCli(databaseUrl: string, args: string[], doorKey?: string) {
  const result = spawnSync(
    resolve(import.meta.dirname, '../../../../../../bin/holo'),
    ['old-system', ...args],
    {
      env: {
        PATH: process.env.PATH,
        DATABASE_URL: databaseUrl,
        HOLO_KEY_RN: doorKey,
        FLEET_URL: 'http://127.0.0.1:9',
        GATE06_LIVE_ORIGIN: 'http://127.0.0.1:9',
        HOLO_SECRETS_PATH: process.env.HOLO_SECRETS_PATH,
      },
      timeout: 15000,
      encoding: 'utf8',
    }
  );
  if (result.error) throw new Error('Could not complete old-system command');
  return { code: result.status, output: result.stdout + result.stderr };
}
