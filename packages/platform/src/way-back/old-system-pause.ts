import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createSql, type Sql, type TransactionSql } from '../db/client.ts';
import { MIGRATIONS_DIR } from '../db/migrate.ts';

type OldSystemState = {
  prepared: boolean;
  systemId: string | null;
  paused: boolean;
  pausedAt: string | null;
};

type Control = { system_id: string; paused_at: Date | null };

async function withConnection<T>(databaseUrl: string, work: (sql: Sql) => Promise<T>): Promise<T> {
  const sql = createSql(databaseUrl, { max: 1 });
  try {
    return await work(sql);
  } finally {
    await sql.end({ timeout: 5 });
  }
}

function state(row: Control | undefined): OldSystemState {
  if (!row?.system_id) throw new Error('ARCHIVE_STATE_UNREADABLE');
  return {
    prepared: true,
    systemId: row.system_id,
    paused: row.paused_at !== null,
    pausedAt: row.paused_at?.toISOString() ?? null,
  };
}

async function readState(sql: Sql): Promise<OldSystemState> {
  try {
    const [row] = await sql<Control[]>`
      SELECT system_id, paused_at FROM public.way_back_control WHERE id = 1
    `;
    return state(row);
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === '42P01') {
      const [check] = await sql`SELECT to_regclass('public.way_back_control') IS NULL AS missing`;
      if (check?.missing) return { prepared: false, systemId: null, paused: false, pausedAt: null };
    }
    throw error;
  }
}

export function readOldSystemState(databaseUrl: string) {
  return withConnection(databaseUrl, readState);
}

export async function prepareOldSystem(databaseUrl: string) {
  // A restored snapshot has no migration ledger. Replay only this standalone file.
  const migration = await readFile(join(MIGRATIONS_DIR, '0053_way_back_control.sql'), 'utf8');
  return withConnection(databaseUrl, async (sql) => {
    await sql.begin(async (tx) => {
      await tx.unsafe(migration);
    });
    return readState(sql);
  });
}

async function setPaused(databaseUrl: string, paused: boolean) {
  return withConnection(databaseUrl, async (sql) => {
    const [table] =
      await sql`SELECT to_regclass('public.way_back_control') IS NOT NULL AS prepared`;
    if (!table?.prepared)
      throw new Error('Old system is not prepared. Run prepareOldSystem first.');
    const [row] = await sql<Control[]>`
      UPDATE public.way_back_control
      SET paused_at = CASE WHEN ${paused} THEN COALESCE(paused_at, clock_timestamp()) ELSE NULL END
      WHERE id = 1 RETURNING system_id, paused_at
    `;
    return state(row);
  });
}

export function pauseOldSystem(databaseUrl: string) {
  return setPaused(databaseUrl, true);
}

export function resumeOldSystem(databaseUrl: string) {
  return setPaused(databaseUrl, false);
}

export function reconcileTransaction<T>(
  databaseUrl: string,
  work: (tx: TransactionSql) => Promise<T>
) {
  return withConnection(databaseUrl, (sql) =>
    sql.begin(async (tx) => {
      // Only the owner can update control. MVCC keeps the pause visible to every
      // other connection. Rollback also restores it, with no session flag to leak.
      const [row] = await tx<{ stamp: string | null }[]>`
      SELECT paused_at::text AS stamp FROM public.way_back_control WHERE id = 1 FOR UPDATE
    `;
      if (!row?.stamp) throw new Error('Old system is not paused. Refusing reconciliation.');
      await tx`UPDATE public.way_back_control SET paused_at = NULL WHERE id = 1`;
      const result = await work(tx);
      await tx`UPDATE public.way_back_control SET paused_at = ${row.stamp} WHERE id = 1`;
      return result;
    })
  );
}
