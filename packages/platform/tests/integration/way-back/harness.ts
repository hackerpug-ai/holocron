import { randomUUID } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createSql, type Sql } from '../../../src/db/client.ts';
import { applyMigrations } from '../../../src/db/migrate.ts';

export async function withOldDatabase(
  work: (db: { url: string; root: string; sql: Sql }) => Promise<void>,
  migrationsDir?: string
) {
  if (process.env.PLATFORM_IT !== '1' || !process.env.DATABASE_URL)
    throw new Error('Set PLATFORM_IT=1 and DATABASE_URL for local PostgreSQL 18');
  const target = new URL(process.env.DATABASE_URL);
  if (!['127.0.0.1', 'localhost', '[::1]'].includes(target.hostname) || target.search)
    throw new Error('Only a local test server is allowed');
  const root = await mkdtemp(join(tmpdir(), 'awb-'));
  target.pathname = '/postgres';
  const admin = createSql(target.href);
  const name = `awb_${randomUUID().replaceAll('-', '')}`;
  try {
    await admin`create database ${admin(name)}`;
    target.pathname = `/${name}`;
    const sql = createSql(target.href);
    try {
      const result = await applyMigrations({ databaseUrl: target.href, migrationsDir });
      if (!result.ok) throw new Error(result.errors.join('\n'));
      await work({ url: target.href, root, sql });
    } finally {
      await sql.end({ timeout: 5 });
      await admin`drop database ${admin(name)} with (force)`;
    }
  } finally {
    await admin.end({ timeout: 5 });
    await rm(root, { recursive: true, force: true });
  }
}

export async function dropCopy(databaseUrl: string) {
  const url = new URL(databaseUrl);
  const name = url.pathname.slice(1);
  if (
    !/^holocron_way_back_[a-f0-9]+$/.test(name) ||
    !['localhost', '127.0.0.1'].includes(url.hostname)
  )
    throw new Error('Refusing unexpected copy');
  url.pathname = '/postgres';
  const admin = createSql(url.href);
  try {
    await admin`drop database ${admin(name)} with (force)`;
  } finally {
    await admin.end({ timeout: 5 });
  }
}
