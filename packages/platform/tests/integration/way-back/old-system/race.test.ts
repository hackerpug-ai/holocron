import { randomUUID } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { pauseOldSystem, resumeOldSystem } from '../../../../src/way-back/old-system-pause.ts';
import { call, moving, withService } from './service.ts';

it('AC-4 loses an admitted save, edit, import, publish, share or withdrawal as a whole', async () => {
  await withService(async ({ url, sql, client, request }) => {
    const id = randomUUID(),
      publicId = randomUUID();
    await sql`insert into documents(id,title,content,is_public,share_token) values
      (${id},'before','unchanged',false,null),(${publicId},'public','linked',true,'original')`;
    const before = await sql`select * from documents order by id`;
    const save = { title: 'after', content: 'replaced' };
    const actions = [
      ...Object.entries({
        store_document: save,
        update_document: { documentId: id, ...save },
        share_document: { documentId: id },
        unshare_document: { documentId: publicId },
      }).map(([name, input]) => async () => {
        const result = await call(client, name, input);
        expect(result, name).toMatchObject({
          isError: true,
          content: [{ type: 'text', text: JSON.stringify(moving) }],
        });
      }),
      ...['', `/${id}/import`, `/${id}/publish`].map((suffix) => async () => {
        const response = await request('/api/documents' + suffix, 'POST', {
          ...save,
          text: 'appended',
        });
        expect(response.status, suffix).toBe(423);
        expect(await response.json()).toEqual({ error: 'archive_read_only', ...moving });
      }),
    ];
    for (const action of actions) {
      let result: Promise<void> | undefined;
      await sql.begin(async (tx) => {
        // The handler has checked the gate by the time it requests the document lock.
        await tx`lock table documents in access exclusive mode`;
        result = action();
        await expect
          .poll(
            async () => {
              const [row] = await sql`select count(*)::int as n from pg_locks
            where relation='documents'::regclass and database=(select oid from pg_database where datname=current_database())
            and not granted`;
              return row?.n;
            },
            { timeout: 5000 }
          )
          .toBe(1);
        await pauseOldSystem(url);
      });
      await result;
      expect(await sql`select * from documents order by id`).toEqual(before);
      await resumeOldSystem(url);
    }
  });
});

it('AC-4 a rejected replacement cannot leave just the new title committed', async () => {
  await withService(async ({ sql, client }) => {
    const id = randomUUID();
    await sql`insert into documents(id,title,content) values(${id},'before','original')`;
    await sql`alter table documents add constraint reject_content check(content <> 'rejected')`;
    const result = await call(client, 'update_document', {
      documentId: id,
      title: 'after',
      content: 'rejected',
    });
    expect(result.isError).toBe(true);
    expect(result.content[0]).toMatchObject({ text: expect.stringContaining('reject_content') });
    expect(await sql`select title,content from documents`).toEqual([
      { title: 'before', content: 'original' },
    ]);
    let expected = { title: 'before', content: 'original' };
    for (const patch of [
      { title: 'new title' },
      { content: 'new text' },
      { title: 'both', content: 'together' },
    ]) {
      const updated = await call(client, 'update_document', { documentId: id, ...patch });
      expect(updated.structuredContent).toMatchObject({ documentId: id, updated: true });
      expected = { ...expected, ...patch };
      expect(await sql`select title,content from documents`).toEqual([expected]);
    }
  });
});

it('AC-1 retains the older fence if it lifts during the database admission read', async () => {
  await withService(async ({ sql, env, client, request }) => {
    const file = env.HOLO_SECRETS_PATH;
    if (!file) throw new Error('missing isolated control path');
    const save = { title: 'racing', content: 'must not be stored' };
    writeFileSync(file, 'HOLO_MIGRATION_READ_ONLY: "1"\n');
    type Pending = [ReturnType<typeof call>, Promise<Response>];
    const pending = await sql.begin(async (tx) => {
      await tx`lock table way_back_control in access exclusive mode`;
      const requests: Pending = [
        call(client, 'store_document', save),
        request('/api/documents', 'POST', save),
      ];
      await expect
        .poll(
          async () => {
            const [row] = await sql`select count(*)::int as n from pg_locks
          where relation='way_back_control'::regclass and database=(select oid from pg_database where datname=current_database())
          and not granted`;
            return row?.n;
          },
          { timeout: 5000 }
        )
        .toBe(2);
      writeFileSync(file, 'HOLO_MIGRATION_READ_ONLY: "0"\n');
      return { requests };
    });
    const [mcp, api] = await Promise.all(pending.requests);
    expect(mcp.content[0]).toMatchObject({ text: expect.stringContaining('MIGRATION_READ_ONLY') });
    expect(api.status).toBe(423);
    expect(await sql`select * from documents`).toHaveLength(0);
  });
});
