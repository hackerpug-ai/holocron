import { createHash, randomUUID } from 'node:crypto';
import { z } from 'zod';
import {
  createLocalArchive,
  startDoor,
} from '../../../../../archive/tests/harness/door-harness.ts';
import { holo } from '../../../../../archive/tests/harness/holo-cli.ts';
import {
  collectJournal,
  openCollection,
  pauseArchive,
  resumeArchive,
  startJournal,
} from '../../../../src/migrate/archive-journal.ts';
import { pauseOldSystem, resumeOldSystem } from '../../../../src/way-back/old-system-pause.ts';
import { recordRevokedKeys } from '../../../../src/way-back/revoked-keys.ts';
import { oldCli } from './old-cli.ts';
import type { withService } from './service.ts';

type Service = Parameters<Parameters<typeof withService>[0]>[0];

// Drive the local Worker just as an archive client does. Keep the archive
// entirely offline (including its D1 directory) during old-system checks.
export async function collectChanges(service: Service, dir: string) {
  if (process.env.DOOR_TARGET_URL) throw new Error('Only local archives are allowed');
  const { persistTo, dispose } = await createLocalArchive();
  try {
    const target = { persistTo };
    const clients = (...args: string[]) => {
      const result = holo(['clients', ...args, '--local'], target);
      if (result.status !== 0) throw new Error(`Client command ${args[0]} failed`);
      return result.stdout;
    };
    const key = /^secret: (.+)$/m.exec(
      clients('issue', 'editor', '--scopes', 'archive:read,archive:write,share:manage')
    )?.[1];
    if (!key) throw new Error('No editor key');
    const hash = (value: string) => createHash('sha256').update(value).digest('hex');
    const { HOLO_KEY_MCP: mcp, HOLO_KEY_RN: rn } = service.env;
    clients('import-legacy', '--hash', `agents=${hash(mcp)}`, '--scopes', 'archive:read');
    await startJournal(target);
    const emptyDir = `${dir}-empty`;
    await pauseArchive(target);
    await collectJournal(target, emptyDir);
    await resumeArchive(target);
    const door = await startDoor(target);
    const secrets = [key, mcp, rn, hash(key), hash(mcp)];
    const password = new URL(service.url).password ? undefined : randomUUID();
    if (password) secrets.push(password);
    const call = async (name: string, args: Record<string, string>) => {
      const res = await fetch(door.url, {
        method: 'POST',
        headers: {
          connection: 'close',
          authorization: `Bearer ${key}`,
          'content-type': 'application/json',
          accept: 'application/json, text/event-stream',
        },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 1,
          method: 'tools/call',
          params: { name, arguments: args },
        }),
      });
      const text = await res.text();
      const data = text.split('\n').find((line) => line.startsWith('data:'));
      const result = JSON.parse(data?.slice(5) ?? text).result;
      if (!res.ok || !result || result.isError) throw new Error(`Archive tool ${name} failed`);
      return z
        .object({ documentId: z.string(), shareToken: z.string().nullish() })
        .parse(result.structuredContent);
    };
    const withdraw = async (title: string) => {
      const { documentId } = await call('store_document', {
        title,
        content: 'Saved on the archive',
      });
      const { shareToken } = await call('share_document', { documentId });
      if (!shareToken) throw new Error('No share token');
      secrets.push(shareToken);
      await call('unshare_document', { documentId });
      return { documentId, shareToken };
    };
    const change = async () => {
      const first = await withdraw('Private again');
      const second = await withdraw(
        `Reissued link ${first.shareToken} ${rn} ${password ?? ''} ${key} ${hash(mcp)}`
      );
      const { shareToken } = await call('share_document', { documentId: second.documentId });
      if (!shareToken) throw new Error('No second link');
      secrets.push(shareToken);
      return { first, second };
    };
    const { first, second } = await change().finally(() => door.stop());
    clients('revoke', 'agents');
    clients('revoke', 'editor');
    await pauseArchive(target);
    await collectJournal(target, dir);
    // Reissuing a name frees its old hash for a second import. Both
    // revocations remain in the journal, even though they deny one bearer.
    await resumeArchive(target);
    clients('issue', 'agents', '--scopes', 'archive:read');
    clients(
      'import-legacy',
      '--hash',
      `agents (shared key)=${hash(mcp)}`,
      '--scopes',
      'archive:read'
    );
    clients('revoke', 'agents (shared key)');
    await pauseArchive(target);
    const repeatedDir = `${dir}-repeated`;
    await collectJournal(target, repeatedDir);
    const collection = await openCollection(dir);
    const { sql, url, origin } = service;
    const restore = async () => {
      await resumeOldSystem(url);
      await sql`delete from documents`;
      await sql`delete from revoked_client_keys`;
      for await (const doc of collection.rows('documents')) {
        await sql`insert into documents(id,title,content,is_public,share_token) values(${doc.id},${doc.title},${doc.content},${doc.is_public === 1},${doc.share_token})`;
      }
      await pauseOldSystem(url);
      await sql.begin((tx) => recordRevokedKeys(tx, collection.rows('client_keys')));
    };
    const db = new URL(url);
    if (password) db.password = password;
    const cli = (args: string[], doorKey = rn) => {
      const result = oldCli(db.href, args, doorKey);
      if (secrets.some((secret) => result.output.includes(secret)))
        throw new Error('Private data in command output');
      return result;
    };
    const verify = (door = origin, json = true, doorKey = rn) =>
      cli(['verify', '--collection', dir, '--door', door, ...(json ? ['--json'] : [])], doorKey);
    return {
      ...service,
      emptyDir,
      repeatedDir,
      first,
      second,
      dir,
      restore,
      cli,
      verify,
      privateHash: hash(mcp),
    };
  } finally {
    dispose();
  }
}
