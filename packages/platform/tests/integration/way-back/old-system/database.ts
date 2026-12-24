import { randomUUID } from 'node:crypto';
import { createSql, type Sql } from '../../../../src/db/client.ts';
import { applyMigrations } from '../../../../src/db/migrate.ts';

export type Database = { url: string; sql: Sql };

export async function withDatabase<T>(work: (db: Database) => Promise<T>): Promise<T> {
  if (process.env.PLATFORM_IT !== '1' || !process.env.DATABASE_URL) {
    throw new Error('Set PLATFORM_IT=1 and DATABASE_URL for a local Postgres 18 server');
  }
  const target = new URL(process.env.DATABASE_URL);
  if (!['127.0.0.1', 'localhost', '[::1]'].includes(target.hostname)) {
    throw new Error('Way back tests need a local server');
  }
  target.pathname = '/postgres';
  const admin = createSql(target.href);
  const name = `awd001_${randomUUID().replaceAll('-', '')}`;
  try {
    await admin`create database ${admin(name)}`;
    target.pathname = `/${name}`;
    const sql = createSql(target.href);
    try {
      const result = await applyMigrations({ databaseUrl: target.href });
      if (!result.ok) throw new Error(result.errors.join('\n'));
      return await work({ url: target.href, sql });
    } finally {
      await sql.end({ timeout: 5 });
      await admin`drop database ${admin(name)} with (force)`;
    }
  } finally {
    await admin.end({ timeout: 5 });
  }
}
