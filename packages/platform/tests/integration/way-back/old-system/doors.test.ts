import { randomUUID } from 'node:crypto';
import { readdirSync, writeFileSync } from 'node:fs';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { expect, it } from 'vitest';
import { BlobStore } from '../../../../src/blob/store.ts';
import { MIGRATION_READ_ONLY_BODY } from '../../../../src/cutover/soak-fence.ts';
import { defaultManifestPath, loadManifest } from '../../../../src/mcp/manifest-loader.ts';
import { pauseOldSystem, resumeOldSystem } from '../../../../src/way-back/old-system-pause.ts';
import { call, moving, unknownState, withService } from './service.ts';

const manifest = loadManifest(defaultManifestPath()).tools;
const save = { title: 'Original', content: 'This article has a figure.' };
function refusal(message = moving) {
  return { isError: true, content: [{ type: 'text', text: JSON.stringify(message) }] };
}

it('AC-1 refuses every manifest mutation at /mcp and a real stdio save without side effects', async () => {
  await withService(async ({ sql, url, env, client, origin }) => {
    const id = randomUUID();
    const inputs: Record<string, Record<string, unknown>> = {
      store_document: save,
      update_document: { documentId: id, ...save },
      share_document: { documentId: id },
      unshare_document: { documentId: id },
      add_subscription: { sourceType: 'github', identifier: id, name: 'local' },
      remove_subscription: { subscriptionId: id },
      check_subscriptions: {},
      set_subscription_filter: { ruleName: id, ruleType: 'keyword', ruleValue: 'local' },
      store_tool: { title: 'local', sourceType: 'github', category: 'tool' },
      update_tool: { toolId: id, description: 'local' },
      remove_tool: { toolId: id },
      shop_products: { query: 'local' },
      start_assimilation: { repositoryUrl: 'http://127.0.0.1:9/example/project' },
      approve_assimilation_plan: { sessionId: id },
      reject_assimilation_plan: { sessionId: id, feedback: 'declined' },
      cancel_assimilation: { sessionId: id },
      steer_assimilation: { sessionId: id, note: 'later' },
      assimilate_creator: { profileId: id },
      regenerate_transcript: { contentId: id },
      add_improvement: { items: [{ description: 'local', sourceScreen: 'test' }] },
      close_improvement: { id, reason: 'done' },
      set_improvement_status: { id, status: 'open' },
      deep_research: { topic: 'Offline research' },
      quick_research: { topic: 'Offline research' },
      deep_research_control: { sessionId: id, action: 'cancel' },
    };
    await pauseOldSystem(url);
    const before =
      await sql`select sum(n_tup_ins) as n from pg_stat_user_tables where schemaname='public'`;
    // Probe a local write first so an absent gate never starts outside work.
    expect(await call(client, 'store_document', save)).toMatchObject(refusal());
    const writes = manifest.filter((tool) => tool.side_effects !== null);
    expect(writes.map((t) => t.id)).toContain('check_subscriptions');
    for (const { id } of writes) {
      const args = inputs[id];
      if (!args) throw new Error(`Missing input for ${id}`);
      expect(await call(client, id, args), id).toMatchObject(refusal());
    }
    const stdio = new Client({ name: 'way-back-stdio', version: '1.0.0' });
    try {
      await stdio.connect(
        new StdioClientTransport({
          command: 'bun',
          cwd: 'packages/platform',
          args: ['src/cli/holo.ts', 'mcp:stdio'],
          env,
        })
      );
      expect(await call(stdio, 'store_document', save)).toMatchObject(refusal());
      expect((await call(stdio, 'list_documents', {})).isError).toBeFalsy();
    } finally {
      await stdio.close();
    }
    // The unified stdio client delegates over HTTP and renders code: message.
    const delegate = new Client({ name: 'way-back-delegate', version: '1.0.0' });
    try {
      await delegate.connect(
        new StdioClientTransport({
          command: 'bun',
          args: ['packages/mcp/src/mastra/stdio.ts'],
          stderr: 'pipe',
          env: { ...env, PLATFORM_URL: origin },
        })
      );
      const result = await call(delegate, 'store_document', save);
      expect(result.isError).toBe(true);
      expect(result.content[0]).toMatchObject({
        text: expect.stringContaining(`${moving.code}: ${moving.message}`),
      });
    } finally {
      await delegate.close();
    }
    expect(
      await sql`select sum(n_tup_ins) as n from pg_stat_user_tables where schemaname='public'`
    ).toEqual(before);
    expect(await sql`select * from queue_jobs`).toHaveLength(0);
    expect(readdirSync(env.HOLO_BLOB_ROOT)).toEqual([]);
  });
});

it('AC-3 checks scope first, then the pause on every registered API write, then the older fence', async () => {
  await withService(async ({ sql, url, env, routes, client, request }) => {
    await pauseOldSystem(url);
    const path = '/api/documents';
    expect((await request(path, 'POST', save, '')).status).toBe(401);
    expect((await request(path, 'POST', save, env.HOLO_KEY_MCP)).status).toBe(403);
    for (const route of routes) {
      const response = await request(
        route.path.replaceAll(':id', randomUUID()),
        route.method,
        save
      );
      expect(response.status, route.path).toBe(423);
      expect(await response.json()).toEqual({ error: 'archive_read_only', ...moving });
    }
    writeFileSync(env.HOLO_SECRETS_PATH, 'HOLO_MIGRATION_READ_ONLY: "1"\n');
    expect(await call(client, 'store_document', save)).toMatchObject(refusal());
    expect(await (await request(path, 'POST', save)).json()).toEqual({
      error: 'archive_read_only',
      ...moving,
    });
    await resumeOldSystem(url);
    const older = await request(path, 'POST', save);
    expect(older.status).toBe(423);
    expect(await older.json()).toEqual(MIGRATION_READ_ONLY_BODY);
    expect((await call(client, 'store_document', save)).content[0]).toMatchObject({
      text: expect.stringContaining('MIGRATION_READ_ONLY'),
    });
    expect(await sql`select * from documents`).toHaveLength(0);
  });
});

it('AC-5 switches a running server on the next write without a restart', async () => {
  await withService(async ({ sql, url, client, request }) => {
    await pauseOldSystem(url);
    expect(await call(client, 'store_document', save)).toMatchObject(refusal());
    await resumeOldSystem(url);
    expect((await call(client, 'store_document', save)).isError).toBeFalsy();
    expect((await request('/api/documents', 'POST', save)).status).toBe(201);
    expect(await sql`select title,content from documents`).toEqual([save, save]);
  });
});

it('AC-6 fails closed only on writes when control is unreadable and opens on an unprepared database', async () => {
  await withService(async ({ sql, client, request }) => {
    await sql`delete from way_back_control`;
    const response = await request('/api/documents', 'POST', save);
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ error: 'archive_read_only', ...unknownState });
    expect(await call(client, 'store_document', save)).toMatchObject(refusal(unknownState));
    expect((await call(client, 'list_documents', {})).isError).toBeFalsy();
    expect((await request('/api/documents/' + randomUUID())).status).toBe(404);
    await sql`drop table way_back_control`;
    expect((await request('/api/documents', 'POST', save)).status).toBe(201);
    expect((await call(client, 'store_document', save)).isError).toBeFalsy();
    expect((await call(client, 'list_documents', {})).isError).toBeFalsy();
  });
});

it('AC-2 preserves the catalog, every local read tool, public and authenticated reads and withdrawals', async () => {
  await withService(async ({ sql, url, client, env, request }) => {
    const id = randomUUID(),
      file = randomUUID();
    const bytes = Buffer.from('figure bytes');
    const { sha256 } = await new BlobStore(env.HOLO_BLOB_ROOT).put(bytes);
    await sql`insert into documents(id,title,content,is_public,share_token) values
      (${id},'Original','An article',true,'live'),(gen_random_uuid(),'Withdrawn','Private',false,'withdrawn')`;
    await sql`insert into file_objects(id,content_hash,mime_type) values(${file},${sha256},'image/png')`;
    await sql`insert into document_assets(document_id,file_object_id) values(${id},${file})`;
    const read = async () => {
      const catalog = await client.listTools();
      const tools = new Map<string, unknown>();
      for (const tool of manifest) {
        if (
          tool.side_effects !== null ||
          ['findRecommendations', 'hybrid_search'].includes(tool.id)
        )
          continue;
        const result = await call(client, tool.id, {
          query: 'Original',
          sessionId: id,
          subscriptionId: id,
          toolId: id,
          profileId: id,
          id,
          documentId: id,
          embedding: Array(1024).fill(1),
        });
        expect(result.content[0], tool.id).not.toMatchObject({
          text: expect.stringMatching(/ARCHIVE_READ_ONLY|Invalid arguments/),
        });
        tools.set(tool.id, result);
      }
      expect(tools.get('get_document')).toMatchObject({
        content: [{ text: expect.stringContaining('An article') }],
      });
      const responses = [];
      for (const path of [
        '/article/live',
        '/article/live/assets/' + file,
        '/api/documents/' + id,
        '/api/documents/' + id + '/assets/' + file,
        '/article/withdrawn',
      ]) {
        const res = await request(
          path,
          'GET',
          undefined,
          path.startsWith('/article') ? '' : env.HOLO_KEY_RN
        );
        expect(res.status, path).toBe(path.endsWith('withdrawn') ? 404 : 200);
        const body = await res.text();
        if (path.includes('assets')) expect(body).toBe(bytes.toString());
        responses.push(body);
      }
      const health = await request('/health');
      expect(health.status).toBe(200);
      const body = await health.json();
      expect(body).toMatchObject({ db: { ready: true } });
      return { catalog, tools, responses, status: body.status };
    };
    const baseline = await read();
    await pauseOldSystem(url);
    expect((await request('/api/documents', 'POST', save)).status).toBe(423);
    expect(await read()).toEqual(baseline);
  });
});
