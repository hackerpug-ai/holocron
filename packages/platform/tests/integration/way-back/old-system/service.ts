import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { CallToolResultSchema } from '@modelcontextprotocol/sdk/types.js';
import { z } from 'zod';
import { type Database, withDatabase } from './database.ts';

const Ready = z.object({
  origin: z.string().startsWith('http://127.0.0.1:'),
  routes: z.array(z.object({ method: z.string(), path: z.string() })).nonempty(),
});

export const moving = {
  code: 'ARCHIVE_READ_ONLY',
  message:
    'The archive is moving. Writes are paused and this change was not saved; reading still works. Try again later.',
  action: 'Keep reading as usual, and retry this change later.',
};
export const unknownState = {
  ...moving,
  message:
    'The archive could not tell whether writes are paused, so this change was not saved; reading still works. Try again later.',
};

type Service = Database &
  z.infer<typeof Ready> & {
    env: Record<string, string> & {
      HOLO_SECRETS_PATH: string;
      HOLO_BLOB_ROOT: string;
      HOLO_KEY_MCP: string;
      HOLO_KEY_RN: string;
    };
    client: Client;
    request: (path: string, method?: string, body?: unknown, key?: string) => Promise<Response>;
  };

export function call(client: Client, name: string, args: Record<string, unknown>) {
  return client.request(
    { method: 'tools/call', params: { name, arguments: args } },
    CallToolResultSchema
  );
}

export async function withService(work: (service: Service) => Promise<void>) {
  await withDatabase(async (db) => {
    const dir = mkdtempSync(join(tmpdir(), 'awd001-'));
    const env = {
      PATH: process.env.PATH ?? '',
      DATABASE_URL: db.url,
      HOLO_DANGEROUS_ALLOW_PROD_DB: '1',
      HOLO_SECRETS_PATH: join(dir, 'control.yaml'),
      HOLOCRON_SECRETS_PATH: join(dir, 'control.yaml'),
      HOLO_BLOB_ROOT: join(dir, 'blobs'),
      FLEET_URL: 'http://127.0.0.1:9',
      GATE06_LIVE_ORIGIN: 'http://127.0.0.1:9',
      HOLO_KEY_RN: randomUUID(),
      HOLO_KEY_MCP: randomUUID(),
    };
    const child = spawn('bun', [join(import.meta.dirname, 'serve.ts')], {
      env,
      stdio: ['ignore', 'pipe', 'inherit'],
    });
    const client = new Client({ name: 'way-back-test', version: '1.0.0' });
    try {
      const output = createInterface({ input: child.stdout });
      const line = await output[Symbol.asyncIterator]().next();
      if (line.done) throw new Error('Bun exited before listening');
      const { origin, routes } = Ready.parse(JSON.parse(line.value));
      await client.connect(
        new StreamableHTTPClientTransport(new URL('/mcp', origin), {
          requestInit: { headers: { authorization: `Bearer ${env.HOLO_KEY_MCP}` } },
        })
      );
      function request(
        path: string,
        method = 'GET',
        body?: unknown,
        key: string = env.HOLO_KEY_RN
      ) {
        return fetch(origin + path, {
          method,
          headers: {
            'content-type': 'application/json',
            accept: 'application/json',
            ...(key ? { authorization: `Bearer ${key}` } : {}),
          },
          body: JSON.stringify(body),
        });
      }
      await work({ ...db, env, client, request, origin, routes });
    } finally {
      await client.close().catch(() => undefined);
      if (child.exitCode === null && child.signalCode === null) {
        const exited = once(child, 'exit');
        child.kill();
        await exited;
      }
      rmSync(dir, { recursive: true, force: true });
    }
  });
}
