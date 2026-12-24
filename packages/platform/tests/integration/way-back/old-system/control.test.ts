import { expect, it } from 'vitest';
import type { Sql } from '../../../../src/db/client.ts';
import { SNAPSHOT_TABLES } from '../../../../src/migrate/snapshot.ts';
import {
  pauseOldSystem,
  prepareOldSystem,
  readOldSystemState,
  reconcileTransaction,
  resumeOldSystem,
} from '../../../../src/way-back/old-system-pause.ts';
import { withDatabase } from './database.ts';

// Query from outside the open writer transaction for a fresh activity snapshot.
async function blockedSessions(sql: Sql) {
  const [row] = await sql`
    SELECT count(*)::int AS n FROM pg_stat_activity
    WHERE datname = current_database() AND cardinality(pg_blocking_pids(pid)) > 0
  `;
  return row?.n;
}

it('AC-7 restores just content with its triggers, then prepares twice without changing a row', async () => {
  await withDatabase(async ({ sql, url }) => {
    const original = await readOldSystemState(url);
    expect(original.prepared).toBe(true);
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
    expect(await readOldSystemState(url)).toEqual({
      prepared: false,
      systemId: null,
      paused: false,
      pausedAt: null,
    });
    await expect(pauseOldSystem(url)).rejects.toThrow(/not prepared/i);
    const before = await sql`select * from documents`;
    await prepareOldSystem(url);
    const copy = await readOldSystemState(url);
    expect(copy.systemId).toBeTruthy();
    expect(copy.systemId).not.toBe(original.systemId);
    expect(copy.paused).toBe(false);
    await prepareOldSystem(url);
    expect(await readOldSystemState(url)).toEqual(copy);
    expect(await sql`select * from documents`).toEqual(before);
    await pauseOldSystem(url);
    await expect(sql`delete from documents`).rejects.toThrow('ARCHIVE_PAUSED');
  });
});

it('AC-6 refuses writes if the control table exists but its row is lost', async () => {
  await withDatabase(async ({ sql, url }) => {
    await sql`delete from way_back_control`;
    await expect(readOldSystemState(url)).rejects.toThrow('ARCHIVE_STATE_UNREADABLE');
    await expect(sql`insert into documents(title) values ('lost')`).rejects.toThrow(
      'ARCHIVE_STATE_UNREADABLE'
    );
    expect(await sql`select * from documents`).toHaveLength(0);
  });
});

it('AC-5 pauses and resumes one database independently, preserving the first pause', async () => {
  await withDatabase(async ({ sql, url }) =>
    withDatabase(async (other) => {
      await prepareOldSystem(url);
      await pauseOldSystem(url);
      const paused = await readOldSystemState(url);
      expect(paused.paused).toBe(true);
      expect(paused.pausedAt).toBeTruthy();
      await prepareOldSystem(url);
      await pauseOldSystem(url);
      expect(await readOldSystemState(url)).toEqual(paused);
      expect((await readOldSystemState(other.url)).paused).toBe(false);
      await expect(sql`insert into documents(title) values ('blocked')`).rejects.toThrow(
        'ARCHIVE_PAUSED'
      );
      await other.sql`insert into documents(title) values ('allowed')`;
      await resumeOldSystem(url);
      await resumeOldSystem(url);
      expect(await readOldSystemState(url)).toEqual({ ...paused, paused: false, pausedAt: null });
      await sql`insert into documents(title) values ('resumed')`;
      expect(await sql`select title from documents`).toEqual([{ title: 'resumed' }]);
    })
  );
});

it('AC-4 waits for a transaction that has already written and rejects a late writer', async () => {
  await withDatabase(async ({ sql, url }) => {
    let pause: Promise<unknown> | undefined;
    await sql.begin(async (tx) => {
      await tx`insert into documents(title) values ('earlier')`;
      pause = pauseOldSystem(url);
      await expect.poll(() => blockedSessions(sql), { timeout: 3000 }).toBe(1);
    });
    await pause;
    expect(await sql`select title from documents`).toEqual([{ title: 'earlier' }]);
    await expect(sql`update documents set title='late'`).rejects.toThrow('ARCHIVE_PAUSED');
    await resumeOldSystem(url);
    await expect(
      sql.begin('isolation level repeatable read', async (tx) => {
        await tx`select * from documents`;
        await pauseOldSystem(url);
        await tx`delete from documents`;
      })
    ).rejects.toMatchObject({ code: '40001' });
    expect(await sql`select title from documents`).toEqual([{ title: 'earlier' }]);
  });
});

it('AC-4 queues later writers behind a pending pause while the first writer drains', async () => {
  await withDatabase(async ({ sql, url }) => {
    const { pause, later } = await sql.begin(async (first) => {
      await first`INSERT INTO documents(title) VALUES ('first')`;
      const pause = pauseOldSystem(url);
      await expect.poll(() => blockedSessions(sql), { timeout: 3000 }).toBe(1);
      expect((await readOldSystemState(url)).paused).toBe(false);

      // Hold the first transaction until the later writer has either queued
      // or committed ahead of the pause. No sustained load or sleeps needed.
      const later = Promise.allSettled([
        sql`INSERT INTO file_objects(content_hash) VALUES ('late')`,
      ]);
      await expect
        .poll(
          async () => {
            if ((await blockedSessions(sql)) === 2) return true;
            return (await sql`SELECT 1 FROM file_objects WHERE content_hash = 'late'`).length > 0;
          },
          { timeout: 3000 }
        )
        .toBe(true);
      return { pause, later };
    });
    await pause;
    expect(await later).toMatchObject([
      { status: 'rejected', reason: { message: 'ARCHIVE_PAUSED' } },
    ]);
    expect(await sql`SELECT title FROM documents`).toEqual([{ title: 'first' }]);
    expect(await sql`SELECT * FROM file_objects`).toHaveLength(0);
  });
}, 10000);

it('AC-8 stops every ordinary mutation of documents, attachments and files during reconciliation', async () => {
  await withDatabase(async ({ sql, url }) => {
    await expect(
      reconcileTransaction(url, async (tx) => tx`delete from documents`)
    ).rejects.toThrow(/not paused/i);
    await pauseOldSystem(url);
    const paused = await readOldSystemState(url);
    const saved = await reconcileTransaction(url, async (tx) => {
      await tx`insert into documents(title) values ('reconciled')`;
      await tx`insert into file_objects(content_hash) values ('file')`;
      expect(await readOldSystemState(url)).toEqual(paused);
      await expect(sql`insert into documents(title) values ('competing')`).rejects.toThrow(
        'ARCHIVE_PAUSED'
      );
      await expect(
        sql`insert into file_objects(content_hash) values ('competing')`
      ).rejects.toThrow('ARCHIVE_PAUSED');
      return 'saved';
    });
    expect(saved).toBe('saved');
    await expect(
      reconcileTransaction(url, async (tx) => {
        await tx`delete from documents`;
        throw new Error('abort reconcile');
      })
    ).rejects.toThrow('abort reconcile');
    expect(await sql`select title from documents`).toEqual([{ title: 'reconciled' }]);
    expect(await sql`select content_hash from file_objects`).toEqual([{ content_hash: 'file' }]);
    expect(await readOldSystemState(url)).toEqual(paused);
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

it('AC-6 lets the application role read both tables, never change control, and fails closed if it loses read access', async () => {
  await withDatabase(async ({ sql, url }) => {
    await sql`grant select, insert on documents to holocron_app`;
    const appInsert = () =>
      sql.begin(async (tx) => {
        await tx`set local role holocron_app`;
        await tx`insert into documents(title) values ('app')`;
      });
    await sql.begin(async (tx) => {
      await tx`set local role holocron_app`;
      expect(await tx`select * from way_back_control`).toHaveLength(1);
      expect(await tx`select * from revoked_client_keys`).toHaveLength(0);
    });
    await expect(
      sql.begin(async (tx) => {
        await tx`set local role holocron_app`;
        await tx`update way_back_control set paused_at=null`;
      })
    ).rejects.toMatchObject({ code: '42501' });
    await appInsert();
    await pauseOldSystem(url);
    await expect(appInsert()).rejects.toThrow('ARCHIVE_PAUSED');
    await resumeOldSystem(url);
    await sql`revoke select on way_back_control from holocron_app`;
    await expect(appInsert()).rejects.toThrow('ARCHIVE_STATE_UNREADABLE');
    expect(await sql`select * from documents`).toHaveLength(1);
  });
});
