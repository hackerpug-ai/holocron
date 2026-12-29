import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { type OldSide, readPreparedState, requireOpenCopy } from './old-side.ts';

type DoorKeys = { rn: string; mcp: string; web?: string };
// A cold Hono import can wait behind snapshot I/O. Allow the same readiness
// budget as the restored Postgres cluster.
const STARTUP_TIMEOUT_MS = 60_000;

/** Only the HTTP surface. No workers, storage initialization or machine credentials. */
export async function startOldDoor(
  handle: OldSide,
  { keys = {} }: { keys?: Partial<DoorKeys> } = {}
) {
  const { systemId } = await requireOpenCopy(handle);
  if (!systemId) throw new Error('Missing copy identity');
  const rn = keys.rn ?? randomUUID();
  const mcp = keys.mcp ?? randomUUID();
  const secrets = join(handle.blobs.root, randomUUID());
  const child = spawn('bun', [import.meta.filename], {
    env: {
      PATH: process.env.PATH,
      DATABASE_URL: handle.databaseUrl,
      HOLO_DANGEROUS_ALLOW_PROD_DB: '1',
      HOLO_BLOB_ROOT: handle.blobs.root,
      HOLO_SECRETS_PATH: secrets,
      HOLOCRON_SECRETS_PATH: secrets,
      HOLO_KEY_RN: rn,
      HOLO_KEY_MCP: mcp,
      HOLO_KEY_WEB: keys.web,
      FLEET_URL: 'http://127.0.0.1:9',
      GATE06_LIVE_ORIGIN: 'http://127.0.0.1:9',
      COPY_ID: systemId,
    },
    stdio: ['pipe', 'pipe', 'ignore'],
  });
  const closed = once(child, 'close').catch(() => undefined);
  async function stop() {
    if (child.exitCode === null && child.signalCode === null) child.kill('SIGTERM');
    await closed;
  }
  const timer = setTimeout(() => child.kill('SIGKILL'), STARTUP_TIMEOUT_MS);
  try {
    const lines = createInterface({ input: child.stdout });
    const line = await lines[Symbol.asyncIterator]().next();
    if (line.done || !/^http:\/\/127\.0\.0\.1:\d+$/.test(line.value))
      throw new Error('Old system door did not start');
    return { origin: line.value, keys: { rn, mcp, web: keys.web }, stop };
  } catch (error) {
    await stop();
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

// The parent owns the only writer of this pipe. EOF stops the HTTP server
// even when the owner did not get to call stop().
if (import.meta.main) {
  const env = process.env;
  const database = env.DATABASE_URL;
  if (!database || !env.COPY_ID || (await readPreparedState(database)).systemId !== env.COPY_ID)
    throw new Error('Wrong old system');
  // Load the app only in the child, with the restored copy's environment.
  const { createHonoApp } = await import('../../http/hono-app.ts');
  const app = createHonoApp();
  const server = Bun.serve({ hostname: '127.0.0.1', port: 0, fetch: app.fetch });
  process.stdin.once('end', () => {
    server.stop(true);
    process.exit(0);
  });
  process.stdin.resume();
  process.stdout.write(`${server.url.origin}\n`);
}
