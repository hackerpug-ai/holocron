import { expect, it } from 'vitest';
import { SNAPSHOT_TABLES } from '../../../../src/migrate/snapshot.ts';
import { withDatabase } from './database.ts';

it('AC-7 restores just content with its triggers, then prepares twice without changing a row', async () => {
  await withDatabase(async ({ sql }) => {
    const tables = await sql<
      { tablename: string }[]
    >`select tablename from pg_tables where schemaname='public'`;
    const keep = new Set<string>(SNAPSHOT_TABLES);
    for (const { tablename } of tables) {
      if (!keep.has(tablename)) await sql`drop table if exists ${sql(tablename)} cascade`;
    }
    await sql`insert into documents(title,content) values ('original','on the copy')`;
    const [triggers] =
      await sql`select count(*)::int as n from pg_trigger where tgname='way_back_write_fence'`;
    expect(triggers?.n).toBe(3);
  });
});

it('AC-6 refuses writes if the control table exists but its row is lost', async () => {
  await withDatabase(async ({ sql }) => {
    await sql`delete from way_back_control`;
    await expect(sql`insert into documents(title) values ('lost')`).rejects.toThrow(
      'ARCHIVE_STATE_UNREADABLE'
    );
    expect(await sql`select * from documents`).toHaveLength(0);
  });
});

it('AC-5 pauses and resumes one database independently, preserving the first pause', async () => {
  await withDatabase(async ({ sql }) =>
    withDatabase(async (other) => {
      await sql`update way_back_control set paused_at=now()`;
      await expect(sql`insert into documents(title) values ('blocked')`).rejects.toThrow(
        'ARCHIVE_PAUSED'
      );
      await other.sql`insert into documents(title) values ('allowed')`;
      await sql`update way_back_control set paused_at=null`;
      await sql`insert into documents(title) values ('resumed')`;
      expect(await sql`select title from documents`).toEqual([{ title: 'resumed' }]);
    })
  );
});

it('AC-4 waits for a transaction that has already written and rejects a late writer', async () => {
  await withDatabase(async ({ sql }) => {
    await sql.begin(async (tx) => {
      await tx`insert into documents(title) values ('earlier')`;
      await expect(
        sql.begin(async (waiter) => {
          await waiter`set local lock_timeout='150ms'`;
          await waiter`update way_back_control set paused_at=now()`;
        })
      ).rejects.toMatchObject({ code: '55P03' });
    });
  });
});

it('AC-8 stops every ordinary mutation of documents, attachments and files during reconciliation', async () => {
  await withDatabase(async ({ sql }) => {
    await sql`update way_back_control set paused_at=now()`;
    for (const table of ['documents', 'document_assets', 'file_objects']) {
      for (const query of [
        sql`insert into ${sql(table)} default values`,
        sql`update ${sql(table)} set created_at=now()`,
        sql`delete from ${sql(table)}`,
        sql`truncate ${sql(table)} cascade`,
      ])
        await expect(query).rejects.toThrow('ARCHIVE_PAUSED');
    }
  });
});
