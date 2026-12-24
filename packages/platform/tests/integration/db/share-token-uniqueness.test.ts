/**
 * PLAT12-001 — partial unique index documents_share_token_live_unique.
 *
 * Real Postgres 18 on this sprint's private cluster only
 * (127.0.0.1:55412, database holocron_nonprod). Throws in beforeAll when
 * PLATFORM_IT is unset, DATABASE_URL is unset, or Postgres is unreachable.
 * Never skips to green.
 *
 *   PLATFORM_IT=1 DATABASE_URL=postgres://127.0.0.1:55412/holocron_nonprod \
 *     pnpm vitest run packages/platform/tests/integration/db/share-token-uniqueness.test.ts --project integration
 */

import { randomUUID } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { connect as netConnect } from 'node:net';
import { basename, join, resolve } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createSql, type Sql } from '../../../src/db/client.ts';
import {
  applyMigrations,
  checkMigrationOrdinals,
  MIGRATIONS_DIR,
  parseMigrationOrdinal,
} from '../../../src/db/migrate.ts';

const MIGRATION_FILE = '0052_documents_share_token_unique.sql';
const INDEX_NAME = 'documents_share_token_live_unique';
const EXPECTED_INDEXDEF =
  'CREATE UNIQUE INDEX documents_share_token_live_unique ON public.documents USING btree (share_token) WHERE (share_token IS NOT NULL)';
const SUBJECT_A = '00000000-0000-4000-8000-b00000000007';
const SUBJECT_B = '00000000-0000-4000-8000-b00000000013';
const DUP_A = '11111111-1111-4111-8111-111111111111';
const DUP_B = '22222222-2222-4222-8222-222222222222';
const SCRATCH_DB = `holocron_plat12_dup_${randomUUID().replaceAll('-', '')}`;
const PROBE_TOKEN = 'collision-probe';

const REPO_ROOT = resolve(import.meta.dirname, '../../../../..');
const EVIDENCE_ROOT = join(REPO_ROOT, '.tmp', SCRATCH_DB);
const GREEN_DIR = join(EVIDENCE_ROOT, 'green');
const PRE_MIGRATIONS = join(EVIDENCE_ROOT, 'migrations-pre-0052');

const PLATFORM_IT = process.env.PLATFORM_IT === '1';
const DATABASE_URL = process.env.DATABASE_URL;

class IntentionalRollback extends Error {
  constructor() {
    super('intentional rollback');
    this.name = 'IntentionalRollback';
  }
}

type PgFailure = {
  code: string;
  constraintName: string;
  message: string;
};

type ColumnShape = {
  column_name: string;
  data_type: string;
  is_nullable: string;
  column_default: string | null;
};

type DupRow = {
  id: string;
  is_public: boolean | null;
  share_token: string | null;
};

function parsePgUrl(url: string): { host: string; port: number } {
  const u = new URL(url);
  return {
    host: u.hostname || '127.0.0.1',
    port: u.port ? Number(u.port) : 5432,
  };
}

/** Real TCP connect. A stopped cluster must fail the suite, not skip it. */
function probePostgresTcp(url: string, timeoutMs = 2000): Promise<void> {
  const { host, port } = parsePgUrl(url);
  return new Promise((resolvePromise, reject) => {
    const socket = netConnect({ host, port });
    const timer = setTimeout(() => {
      socket.destroy();
      reject(new Error(`Postgres TCP timeout ${host}:${port}`));
    }, timeoutMs);
    socket.once('connect', () => {
      clearTimeout(timer);
      socket.end();
      resolvePromise();
    });
    socket.once('error', (err) => {
      clearTimeout(timer);
      reject(new Error(`Postgres unreachable at ${host}:${port}: ${err.message}`));
    });
  });
}

function adminUrlFrom(url: string): string {
  const u = new URL(url);
  u.pathname = '/postgres';
  return u.toString();
}

function scratchUrlFrom(url: string): string {
  const u = new URL(url);
  u.pathname = `/${SCRATCH_DB}`;
  return u.toString();
}

function writeEvidence(name: string, body: unknown): void {
  mkdirSync(GREEN_DIR, { recursive: true });
  writeFileSync(join(GREEN_DIR, name), `${JSON.stringify(body, null, 2)}\n`);
}

function asPgFailure(err: unknown): PgFailure {
  if (!(err instanceof Error)) {
    return { code: '', constraintName: '', message: String(err) };
  }
  const extra = err as Error & { code?: string; constraint_name?: string };
  return {
    code: extra.code ?? '',
    constraintName: extra.constraint_name ?? '',
    message: err.message,
  };
}

function required<T>(rows: readonly T[], label: string): T {
  const row = rows[0];
  if (row === undefined) {
    throw new Error(`${label}: expected a row`);
  }
  return row;
}

async function countText(sql: Sql, query: string): Promise<number> {
  const rows = (await sql.unsafe(query)) as { n: string }[];
  return Number(required(rows, query).n);
}

/** Stage the complete migration history immediately before 0052. */
function stagePre0052Migrations(): string {
  rmSync(PRE_MIGRATIONS, { recursive: true, force: true });
  mkdirSync(EVIDENCE_ROOT, { recursive: true });
  cpSync(MIGRATIONS_DIR, PRE_MIGRATIONS, {
    recursive: true,
    filter: (path) => (parseMigrationOrdinal(basename(path)) ?? -1) < 52,
  });
  const copied = join(PRE_MIGRATIONS, MIGRATION_FILE);
  const real = join(MIGRATIONS_DIR, MIGRATION_FILE);
  if (!existsSync(real)) {
    throw new Error(
      `refusing to continue: ${MIGRATION_FILE} is missing from the real migrations directory`
    );
  }
  if (existsSync(copied)) {
    throw new Error(`failed to remove ${MIGRATION_FILE} from the pre-0052 copy`);
  }
  return PRE_MIGRATIONS;
}

function assertDisposableDatabase(name: string): void {
  if (
    !/^[a-z0-9_]+$/.test(name) ||
    name === 'holocron_nonprod' ||
    name === 'holocron' ||
    name === 'postgres'
  ) {
    throw new Error(`refusing database name ${name}`);
  }
}

async function dropScratch(databaseUrl: string): Promise<void> {
  assertDisposableDatabase(SCRATCH_DB);
  const admin = createSql(adminUrlFrom(databaseUrl));
  try {
    await admin.unsafe(
      `SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = '${SCRATCH_DB}' AND pid <> pg_backend_pid()`
    );
    await admin.unsafe(`DROP DATABASE IF EXISTS ${SCRATCH_DB}`);
  } finally {
    await admin.end({ timeout: 5 }).catch(() => undefined);
  }
}

async function scratchDatabaseCount(databaseUrl: string): Promise<number> {
  const admin = createSql(adminUrlFrom(databaseUrl));
  try {
    const rows = await admin<{ n: string }[]>`
      SELECT count(*)::text AS n FROM pg_database WHERE datname = ${SCRATCH_DB}
    `;
    return Number(required(rows, 'scratch database count').n);
  } finally {
    await admin.end({ timeout: 5 }).catch(() => undefined);
  }
}

describe('PLAT12-001', () => {
  let sql: Sql | undefined;

  function db(): Sql {
    if (!sql) {
      throw new Error('Postgres connection was not opened');
    }
    return sql;
  }

  beforeAll(async () => {
    if (!PLATFORM_IT) {
      throw new Error(
        'PLATFORM_IT=1 required for fail-closed integration lane — refusing skip-to-green'
      );
    }
    if (!DATABASE_URL) {
      throw new Error('DATABASE_URL required for fail-closed integration lane');
    }
    if (!['127.0.0.1', 'localhost', '[::1]'].includes(new URL(DATABASE_URL).hostname))
      throw new Error('PLAT12-001 requires loopback');
    try {
      await probePostgresTcp(DATABASE_URL);
    } catch (err) {
      throw new Error(
        `Postgres unreachable at local DATABASE_URL: ${
          err instanceof Error ? err.message : String(err)
        }`
      );
    }
    sql = createSql(DATABASE_URL);
    const ident = await sql<{ ident: string }[]>`
      select current_database() || ':' || current_setting('port') as ident
    `;
    const identRow = ident[0];
    if (!identRow || identRow.ident !== 'holocron_nonprod:55412') {
      throw new Error(
        `refusing database ${identRow?.ident ?? 'unknown'}; PLAT12-001 requires holocron_nonprod:55412`
      );
    }
  });

  afterAll(async () => {
    if (sql) {
      await sql.end({ timeout: 5 }).catch(() => undefined);
    }
    rmSync(EVIDENCE_ROOT, { recursive: true, force: true });
    if (!sql || !DATABASE_URL) return;
    try {
      await probePostgresTcp(DATABASE_URL, 500);
    } catch {
      // Cluster is down. beforeAll already failed closed on that fact.
      return;
    }
    await dropScratch(DATABASE_URL);
    const left = await scratchDatabaseCount(DATABASE_URL);
    if (left !== 0) {
      throw new Error(`scratch database ${SCRATCH_DB} survived the run (count ${left})`);
    }
  });

  it('PLAT12-001 AC-1 — migration 0052 lands and documents_share_token_live_unique reads byte-exact on a real migrated Postgres', async () => {
    const defs = await db()<{ indexdef: string }[]>`
      select indexdef from pg_indexes
      where tablename = 'documents' and indexname = ${INDEX_NAME}
    `;
    expect(defs).toHaveLength(1);
    const indexdef = required(defs, 'indexdef').indexdef;
    expect(indexdef).toBe(EXPECTED_INDEXDEF);
    expect(indexdef).toContain('UNIQUE');
    expect(indexdef).toContain('WHERE (share_token IS NOT NULL)');

    const hashed = await db()<{ n: string }[]>`
      select count(*)::text as n from drizzle_migrations where hash = ${MIGRATION_FILE}
    `;
    expect(Number(required(hashed, '0052 hash count').n)).toBe(1);

    const gate = await checkMigrationOrdinals();
    const maxOrdinal = gate.ordinals.length === 0 ? -1 : Math.max(...gate.ordinals);
    expect(gate.ok).toBe(true);
    expect(gate.errors).toHaveLength(0);
    expect(gate.ordinals).toContain(52);

    const shareToken = await db()<ColumnShape[]>`
      select column_name, data_type, is_nullable, column_default
      from information_schema.columns
      where table_schema = 'public' and table_name = 'documents' and column_name = 'share_token'
    `;
    const shareColumn = required(shareToken, 'share_token column');
    expect(shareColumn.data_type).toBe('text');
    expect(shareColumn.is_nullable).toBe('YES');

    const indexes = await db()<{ indexname: string }[]>`
      select indexname from pg_indexes where tablename = 'documents' order by indexname
    `;
    const shareIndexes = indexes.filter((row) => row.indexname.includes('share_token'));
    expect(shareIndexes.map((row) => row.indexname)).toEqual([INDEX_NAME]);

    writeEvidence('index-shape.json', {
      indexdef,
      index_names: indexes.map((row) => row.indexname),
      share_token_indexes: shareIndexes.map((row) => row.indexname),
      drizzle_0052_rows: 1,
      ordinal_gate: { ok: gate.ok, errors: gate.errors, max_ordinal: maxOrdinal },
      share_token_column: {
        data_type: shareColumn.data_type,
        is_nullable: shareColumn.is_nullable,
      },
    });
  });

  it('PLAT12-001 AC-2 — a second document taking a live share_token is rejected by documents_share_token_live_unique', async () => {
    const before = await db()<{ id: string; share_token: string | null }[]>`
      select id::text as id, share_token
      from documents
      where id in (${SUBJECT_A}::uuid, ${SUBJECT_B}::uuid)
    `;
    const beforeById = new Map(before.map((row) => [row.id, row.share_token]));
    const tokenA = beforeById.get(SUBJECT_A);
    const tokenB = beforeById.get(SUBJECT_B);
    if (tokenA === undefined || tokenB === undefined) {
      throw new Error(
        `missing subject document; found ids: ${before.map((row) => row.id).join(',') || '(none)'}`
      );
    }
    if (tokenA === null || tokenB === null) {
      throw new Error('a subject share_token is null before the probe');
    }

    const probeBefore = await countText(
      db(),
      `select count(*)::text as n from documents where share_token = '${PROBE_TOKEN}'`
    );
    expect(probeBefore).toBe(0);

    let firstAffected = -1;
    let secondAffected: number | null = null;
    let secondError: unknown = null;
    try {
      await db().begin(async (tx) => {
        const first = await tx.unsafe(
          `update documents set share_token = '${PROBE_TOKEN}' where id = '${SUBJECT_A}'`
        );
        firstAffected = Number(first.count);
        try {
          const second = await tx.unsafe(
            `update documents set share_token = '${PROBE_TOKEN}' where id = '${SUBJECT_B}'`
          );
          secondAffected = Number(second.count);
        } catch (err) {
          secondError = err;
        }
        throw new IntentionalRollback();
      });
    } catch (err) {
      if (!(err instanceof IntentionalRollback)) {
        if (!secondError) secondError = err;
      }
    }

    const failure = asPgFailure(secondError);
    const probeAfter = await countText(
      db(),
      `select count(*)::text as n from documents where share_token = '${PROBE_TOKEN}'`
    );
    const after = await db()<{ id: string; share_token: string | null }[]>`
      select id::text as id, share_token
      from documents
      where id in (${SUBJECT_A}::uuid, ${SUBJECT_B}::uuid)
    `;
    const afterById = new Map(after.map((row) => [row.id, row.share_token]));
    const documents = await countText(db(), 'select count(*)::text as n from documents');

    writeEvidence('collision-probe.json', {
      first_update_count: firstAffected,
      second_update_count: secondAffected,
      sqlstate: failure.code,
      constraint_name: failure.constraintName,
      message: failure.message,
      collision_probe_count: probeAfter,
      subjects_match_pre_probe:
        afterById.get(SUBJECT_A) === tokenA && afterById.get(SUBJECT_B) === tokenB,
      subjects_non_null: afterById.get(SUBJECT_A) !== null && afterById.get(SUBJECT_B) !== null,
      documents_count: documents,
    });

    expect(firstAffected).toBe(1);
    expect(secondAffected).toBeNull();
    expect(failure.code).toBe('23505');
    expect(failure.constraintName).toBe(INDEX_NAME);
    expect(failure.message).toContain(
      'duplicate key value violates unique constraint "documents_share_token_live_unique"'
    );
    expect(probeAfter).toBe(0);
    expect(afterById.get(SUBJECT_A)).toBe(tokenA);
    expect(afterById.get(SUBJECT_B)).toBe(tokenB);
    expect(afterById.get(SUBJECT_A)).not.toBeNull();
    expect(afterById.get(SUBJECT_B)).not.toBeNull();
    expect(documents).toBe(19);
  });

  it('PLAT12-001 AC-3 — the index is partial: every documents row may hold share_token NULL at once and the column shape is untouched', async () => {
    const documentsBefore = await countText(db(), 'select count(*)::text as n from documents');
    const nonNullBefore = await countText(
      db(),
      'select count(*)::text as n from documents where share_token is not null'
    );
    expect(documentsBefore).toBe(19);
    expect(nonNullBefore).toBe(19);

    let updatedCount = -1;
    let nullCount = -1;
    let nonNullInside = -1;
    try {
      await db().begin(async (tx) => {
        const updated = await tx.unsafe('update documents set share_token = null');
        updatedCount = Number(updated.count);
        const census = await tx<{ nulls: string; nonnulls: string }[]>`
          select
            count(*) filter (where share_token is null)::text as nulls,
            count(*) filter (where share_token is not null)::text as nonnulls
          from documents
        `;
        const row = required(census, 'in-transaction null census');
        nullCount = Number(row.nulls);
        nonNullInside = Number(row.nonnulls);
        throw new IntentionalRollback();
      });
    } catch (err) {
      if (!(err instanceof IntentionalRollback)) throw err;
    }

    const columns = await db()<ColumnShape[]>`
      select column_name, data_type, is_nullable, column_default
      from information_schema.columns
      where table_schema = 'public'
        and table_name = 'documents'
        and column_name in ('share_token', 'is_public')
    `;
    const shareColumn = columns.find((row) => row.column_name === 'share_token');
    const publicColumn = columns.find((row) => row.column_name === 'is_public');
    if (!shareColumn || !publicColumn) {
      throw new Error('missing share_token or is_public column metadata');
    }

    const nonNullAfter = await countText(
      db(),
      'select count(*)::text as n from documents where share_token is not null'
    );
    const duplicateGroups = await countText(
      db(),
      `select count(*)::text as n from (
        select share_token from documents
        where share_token is not null
        group by share_token
        having count(*) > 1
      ) x`
    );

    writeEvidence('partial-predicate.json', {
      updated_count: updatedCount,
      in_transaction_null_count: nullCount,
      in_transaction_non_null_count: nonNullInside,
      non_null_before: nonNullBefore,
      non_null_after: nonNullAfter,
      duplicate_groups_after: duplicateGroups,
      share_token: {
        data_type: shareColumn.data_type,
        is_nullable: shareColumn.is_nullable,
        column_default: shareColumn.column_default,
      },
      is_public: {
        data_type: publicColumn.data_type,
        is_nullable: publicColumn.is_nullable,
        column_default: publicColumn.column_default,
      },
    });

    expect(updatedCount).toBe(19);
    expect(nullCount).toBe(19);
    expect(nonNullInside).toBe(0);
    expect(shareColumn.data_type).toBe('text');
    expect(shareColumn.is_nullable).toBe('YES');
    expect(shareColumn.column_default).toBeNull();
    expect(publicColumn.data_type).toBe('boolean');
    expect(publicColumn.is_nullable).toBe('YES');
    expect(publicColumn.column_default).toBe('false');
    expect(nonNullAfter).toBe(nonNullBefore);
    expect(nonNullAfter).toBe(19);
    expect(duplicateGroups).toBe(0);
  });

  it('PLAT12-001 AC-4 — the migration fails closed on pre-existing duplicate share_tokens and rewrites no data', async () => {
    if (!DATABASE_URL) {
      throw new Error('DATABASE_URL required for fail-closed integration lane');
    }
    const scratchUrl = scratchUrlFrom(DATABASE_URL);
    if (new URL(scratchUrl).pathname === '/holocron_nonprod') {
      throw new Error('scratch database resolved to holocron_nonprod');
    }

    await dropScratch(DATABASE_URL);
    const admin = createSql(adminUrlFrom(DATABASE_URL));
    try {
      await admin.unsafe(`CREATE DATABASE ${SCRATCH_DB}`);
    } finally {
      await admin.end({ timeout: 5 });
    }

    const pre = await applyMigrations({
      databaseUrl: scratchUrl,
      migrationsDir: stagePre0052Migrations(),
    });
    expect(pre.ok, pre.errors.join('\n')).toBe(true);

    const scratch = createSql(scratchUrl);
    const dupToken = `plat12-dup-${randomUUID()}`;
    try {
      const dbName = await scratch<{ n: string }[]>`select current_database() as n`;
      expect(required(dbName, 'scratch database name').n).toBe(SCRATCH_DB);

      const preRows = await countText(
        scratch,
        'select count(*)::text as n from drizzle_migrations'
      );
      const pre0052 = await countText(
        scratch,
        `select count(*)::text as n from drizzle_migrations where hash = '${MIGRATION_FILE}'`
      );
      expect(preRows).toBe(52);
      expect(pre0052).toBe(0);

      await scratch`
        insert into documents (id, title, status, is_public, share_token)
        values (${DUP_A}::uuid, 'plat12 duplicate a', 'draft', true, ${dupToken})
      `;
      await scratch`
        insert into documents (id, title, status, is_public, share_token)
        values (${DUP_B}::uuid, 'plat12 duplicate b', 'draft', false, ${dupToken})
      `;

      const beforeRows = await scratch<DupRow[]>`
        select id::text as id, is_public, share_token
        from documents
        order by id
      `;
      expect(beforeRows).toHaveLength(2);

      const refused = await applyMigrations({ databaseUrl: scratchUrl });
      const errorText = refused.errors.join('\n');
      const namedIds =
        errorText.match(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g) ?? [];

      const afterRows = await scratch<DupRow[]>`
        select id::text as id, is_public, share_token
        from documents
        order by id
      `;
      const hashAfter = await countText(
        scratch,
        `select count(*)::text as n from drizzle_migrations where hash = '${MIGRATION_FILE}'`
      );
      const indexAfter = await countText(
        scratch,
        `select count(*)::text as n from pg_indexes where indexname = '${INDEX_NAME}'`
      );

      const tokensUntouched = beforeRows.every((before) => {
        const after = afterRows.find((row) => row.id === before.id);
        return (
          after !== undefined &&
          after.share_token === before.share_token &&
          after.is_public === before.is_public &&
          after.share_token === dupToken
        );
      });

      const evidence = {
        pre_state: {
          drizzle_rows: preRows,
          hash_0052: pre0052,
          migrate_ok: pre.ok,
        },
        refused: {
          ok: refused.ok,
          exitCode: refused.exitCode,
          errors: refused.errors,
          migrations_applied: refused.migrationsApplied,
        },
        after: {
          hash_0052: hashAfter,
          index_count: indexAfter,
          row_count: afterRows.length,
          document_ids: afterRows.map((row) => row.id),
          is_public: afterRows.map((row) => row.is_public),
          tokens_untouched: tokensUntouched,
          named_document_ids: namedIds,
        },
      };
      writeEvidence('fail-closed-duplicates.json', evidence);
      const captured = readFileSync(join(GREEN_DIR, 'fail-closed-duplicates.json'), 'utf8');

      expect(refused.ok).toBe(false);
      expect(refused.exitCode).toBe(1);
      expect(errorText).toContain(MIGRATION_FILE);
      expect(errorText).toContain('MIGRATION_0052_DUPLICATE_SHARE_TOKEN');
      expect(errorText).toContain(DUP_A);
      expect(errorText).toContain(DUP_B);
      expect(namedIds).toHaveLength(2);
      expect(new Set(namedIds)).toEqual(new Set([DUP_A, DUP_B]));
      expect(refused.migrationsApplied.filter((name) => name === MIGRATION_FILE)).toHaveLength(0);
      expect(hashAfter).toBe(0);
      expect(indexAfter).toBe(0);
      expect(afterRows).toHaveLength(2);
      expect(tokensUntouched).toBe(true);
      expect(errorText.includes(dupToken)).toBe(false);
      expect(captured.includes(dupToken)).toBe(false);
    } finally {
      await scratch.end({ timeout: 5 }).catch(() => undefined);
    }
  });
});
