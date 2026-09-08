/**
 * FIX-FUL-PLAT-028-2 — byte-safe `sources_content_hash_binds_text` CHECK.
 *
 * Real isolated PostgreSQL only (own database, created/dropped here — same
 * `holocron_fulcrum_s04_` naming convention as the FUL-INFRA-012 harness
 * fixture), driven through the REAL production migration runner
 * (`applyMigrations` from `packages/platform/src/db/migrate.ts`) in two
 * phases so a single test proves both halves of the fix:
 *
 *   1. A database migrated only through the pre-fix migration set (every
 *      real `NNNN_*.sql` file whose ordinal predates this fix) rejects a
 *      backslash-bearing `normalized_text` insert with `22P02` — the bug
 *      this task fixes, reproduced against a real Postgres 18 on every run
 *      (not just captured once as a screenshot of history).
 *   2. Applying the REST of the real migrations directory (which, once this
 *      task lands, includes the new byte-safe migration) against that same
 *      database — already holding a "historical" row hashed under the old
 *      formula — succeeds without violating the re-added CHECK, and the
 *      same backslash insert that failed in phase 1 now succeeds.
 *
 * No mocks: real `CREATE DATABASE`, real `applyMigrations`, real INSERTs,
 * real Postgres error codes.
 */
import { createHash, randomBytes } from 'node:crypto';
import { cp, mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { createSql, type Sql } from '../../packages/platform/src/db/client.ts';
import {
  applyMigrations,
  MIGRATIONS_DIR,
  parseMigrationOrdinal,
} from '../../packages/platform/src/db/migrate.ts';

/** Mirrors FUL-INFRA-012's fixture prefix so an owned test database is
 * unmistakable in `pg_database` even though this file creates its own
 * (fixtures.ts's create/drop/owner-resolution helpers aren't exported, and
 * this task's scope doesn't include editing that shared fixture). */
const TEST_DB_PREFIX = 'holocron_fulcrum_s04_bytehash_';

/** Local trust-auth Postgres superuser — same fallback fixtures.ts uses when
 * the configured owner role (e.g. an app-scoped `mortal_context` login)
 * lacks CREATEDB. */
const DEFAULT_ADMIN_URL = 'postgres://127.0.0.1:5432/postgres';

function assertOwnedDbName(name: string): void {
  if (!name.startsWith(TEST_DB_PREFIX)) {
    throw new Error(`FIX_FUL_PLAT_028_2_UNSAFE_DB_NAME: refusing non-owned database ${name}`);
  }
}

function resolveCandidateOwnerUrl(): string {
  return (
    process.env.DATABASE_URL_OWNER?.trim() || process.env.DATABASE_URL?.trim() || DEFAULT_ADMIN_URL
  );
}

function adminUrlFrom(url: string): string {
  const u = new URL(url);
  u.pathname = '/postgres';
  return u.toString();
}

function dbUrlFrom(baseUrl: string, databaseName: string): string {
  const u = new URL(baseUrl);
  u.pathname = `/${databaseName}`;
  return u.toString();
}

/**
 * Real `CREATE DATABASE` against the configured owner role; on a genuine
 * "permission denied to create database" (42501 — an app-scoped runtime
 * role with no CREATEDB, as observed with `mortal_context` on this box),
 * retries once against the local trust-auth superuser. Returns whichever
 * base URL actually succeeded so the caller builds the per-test database
 * URL with matching, working credentials.
 */
async function createOwnedDatabase(databaseName: string): Promise<string> {
  assertOwnedDbName(databaseName);
  const attempt = async (ownerUrl: string): Promise<void> => {
    const admin = createSql(adminUrlFrom(ownerUrl), { max: 1 });
    try {
      await admin.unsafe("SET statement_timeout = '150000'");
      await admin.unsafe(`CREATE DATABASE "${databaseName}"`);
    } finally {
      await admin.end({ timeout: 5 }).catch(() => undefined);
    }
  };

  const candidateOwnerUrl = resolveCandidateOwnerUrl();
  try {
    await attempt(candidateOwnerUrl);
    return candidateOwnerUrl;
  } catch (err) {
    const code = (err as { code?: string }).code;
    if (code !== '42501' || candidateOwnerUrl === DEFAULT_ADMIN_URL) {
      throw err;
    }
    await attempt(DEFAULT_ADMIN_URL);
    return DEFAULT_ADMIN_URL;
  }
}

async function dropOwnedDatabase(ownerUrl: string, databaseName: string): Promise<void> {
  assertOwnedDbName(databaseName);
  const admin = createSql(adminUrlFrom(ownerUrl), { max: 1 });
  try {
    await admin.unsafe("SET statement_timeout = '150000'");
    await admin.unsafe(`DROP DATABASE IF EXISTS "${databaseName}" WITH (FORCE)`);
  } finally {
    await admin.end({ timeout: 5 }).catch(() => undefined);
  }
}

/**
 * Copy every real migration file whose leading ordinal is <= maxOrdinal
 * into a fresh temp directory. Always reflects "the migrations directory
 * as it looked before this fix landed", regardless of whether the fix's
 * migration file exists in the worktree yet — so this same test file is
 * RED before the fix is implemented and GREEN after, with no edits needed.
 */
async function buildPreFixMigrationsDir(maxOrdinal: number): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'ful-plat-028-2-prefix-migrations-'));
  const entries = await readdir(MIGRATIONS_DIR);
  for (const file of entries) {
    if (!file.endsWith('.sql')) continue;
    const ordinal = parseMigrationOrdinal(file);
    if (ordinal === null || ordinal > maxOrdinal) continue;
    await cp(join(MIGRATIONS_DIR, file), join(dir, file));
  }
  return dir;
}

/** SHA-256 hex over the UTF-8 bytes of `text` — the byte-safe formula this
 * task's migration adds to the CHECK (`convert_to(normalized_text, 'UTF8')`). */
function sha256Utf8Hex(text: string): string {
  return createHash('sha256').update(text, 'utf8').digest('hex');
}

const PRE_FIX_MAX_ORDINAL = 45; // last ordinal that exists before this fix (0045)

const cleanupDbs: Array<{ ownerUrl: string; databaseName: string }> = [];
const cleanupTempDirs: string[] = [];

afterEach(async () => {
  for (const dir of cleanupTempDirs.splice(0)) {
    await rm(dir, { recursive: true, force: true }).catch(() => undefined);
  }
  for (const { ownerUrl, databaseName } of cleanupDbs.splice(0)) {
    await dropOwnedDatabase(ownerUrl, databaseName).catch(() => undefined);
  }
});

describe('FIX-FUL-PLAT-028-2 byte-safe sources content-hash CHECK', () => {
  it('AC-1: backslash-bearing source text imports with a correct hash, historical rows keep validating', async () => {
    const token = randomBytes(6).toString('hex');
    const databaseName = `${TEST_DB_PREFIX}${token}`;
    const ownerUrl = await createOwnedDatabase(databaseName);
    cleanupDbs.push({ ownerUrl, databaseName });
    const databaseUrl = dbUrlFrom(ownerUrl, databaseName);

    const preFixDir = await buildPreFixMigrationsDir(PRE_FIX_MAX_ORDINAL);
    cleanupTempDirs.push(preFixDir);

    // ── Phase 1: migrate through the pre-fix set only ──────────────────
    const preFixResult = await applyMigrations({ databaseUrl, migrationsDir: preFixDir });
    expect(preFixResult.ok, JSON.stringify(preFixResult.errors)).toBe(true);
    console.log(`pre-fix migrations applied: ${preFixResult.migrationsApplied.length}`);

    let sql: Sql = createSql(databaseUrl, { max: 1 });
    try {
      // A "historical" row: plain ASCII, no backslash. Its UTF-8-byte hash
      // and its ::bytea-cast hash are identical, so it satisfies BOTH the
      // old and the new CHECK — this is the row that must keep validating
      // once the new CHECK replaces the old one in phase 2.
      const historicalText = 'historical source text with no escapes, imported pre-fix';
      const historicalHash = sha256Utf8Hex(historicalText);
      await sql`
          INSERT INTO sources (source_kind, content_hash, title, normalized_text)
          VALUES ('other', ${historicalHash}, 'historical', ${historicalText})
        `;
      const historicalRows = await sql<{ id: string }[]>`
          SELECT id FROM sources WHERE content_hash = ${historicalHash}
        `;
      expect(historicalRows).toHaveLength(1);
      console.log(`historical row inserted under pre-fix CHECK: ${historicalRows[0]?.id}`);

      // RED proof: a source row whose normalized_text contains a literal
      // backslash (markdown escaped-pipe `\|`, as in the FUL-PLAT-028
      // fixture files) fails the pre-fix CHECK with 22P02 because
      // `normalized_text::bytea` invokes Postgres's legacy `escape`
      // format parser, which rejects `\|` as an invalid escape sequence.
      const backslashText = 'a table row containing `a \\| b` inside it';
      const backslashHash = sha256Utf8Hex(backslashText);
      let redError: { code?: string; message: string } | undefined;
      try {
        await sql`
            INSERT INTO sources (source_kind, content_hash, title, normalized_text)
            VALUES ('other', ${backslashHash}, 'backslash-pre-fix', ${backslashText})
          `;
      } catch (err) {
        redError = err as { code?: string; message: string };
      }
      console.log(`RED error code: ${redError?.code}`);
      console.log(`RED error message: ${redError?.message}`);
      expect(redError, 'backslash insert must fail on the pre-fix CHECK').toBeDefined();
      expect(redError?.code).toBe('22P02');
    } finally {
      await sql.end({ timeout: 5 }).catch(() => undefined);
    }

    // ── Phase 2: apply the rest of the REAL migrations directory ───────
    // Whatever ordinal(s) exist beyond PRE_FIX_MAX_ORDINAL in the real
    // worktree migrations dir today (the byte-safe fix, once implemented)
    // get applied here, against the SAME database that already holds the
    // historical row above.
    const postFixResult = await applyMigrations({ databaseUrl });
    expect(postFixResult.ok, JSON.stringify(postFixResult.errors)).toBe(true);
    console.log(`post-fix migrations applied: ${postFixResult.migrationsApplied.join(', ')}`);
    expect(postFixResult.migrationsApplied.length).toBeGreaterThan(0);

    sql = createSql(databaseUrl, { max: 1 });
    try {
      // The historical row must still be present and must still satisfy
      // the (now-replaced) CHECK — applyMigrations' transaction would have
      // rolled back and failed loudly above if it hadn't.
      const historicalHash = sha256Utf8Hex(
        'historical source text with no escapes, imported pre-fix'
      );
      const historicalAfter = await sql<{ id: string }[]>`
          SELECT id FROM sources WHERE content_hash = ${historicalHash}
        `;
      expect(historicalAfter).toHaveLength(1);
      console.log(`historical row survives post-fix CHECK: ${historicalAfter[0]?.id}`);

      // GREEN proof: the same backslash-bearing text now inserts cleanly.
      const backslashText = 'a table row containing `a \\| b` inside it';
      const backslashHash = sha256Utf8Hex(backslashText);
      await sql`
          INSERT INTO sources (source_kind, content_hash, title, normalized_text)
          VALUES ('other', ${backslashHash}, 'backslash-post-fix', ${backslashText})
        `;
      const backslashRows = await sql<{ id: string; content_hash: string }[]>`
          SELECT id, content_hash FROM sources WHERE content_hash = ${backslashHash}
        `;
      expect(backslashRows).toHaveLength(1);
      expect(backslashRows[0]?.content_hash).toBe(backslashHash);
      console.log(`backslash row inserted under post-fix CHECK: ${backslashRows[0]?.id}`);

      // The CHECK must still be enforced, not dropped: a mismatched hash
      // is still rejected after the fix.
      let mismatchError: { code?: string } | undefined;
      try {
        await sql`
            INSERT INTO sources (source_kind, content_hash, title, normalized_text)
            VALUES ('other', ${'0'.repeat(64)}, 'mismatched', ${'anything at all'})
          `;
      } catch (err) {
        mismatchError = err as { code?: string };
      }
      console.log(`mismatched-hash error code: ${mismatchError?.code}`);
      expect(mismatchError?.code).toBe('23514'); // check_violation

      // Exactly one instance of the constraint exists post-fix (DROP+ADD,
      // not a stacked duplicate), and its definition names convert_to —
      // never a bare ::bytea cast.
      const constraintRows = await sql<{ definition: string }[]>`
          SELECT pg_get_constraintdef(oid) AS definition
          FROM pg_constraint
          WHERE conname = 'sources_content_hash_binds_text'
        `;
      expect(constraintRows).toHaveLength(1);
      console.log(`constraint definition: ${constraintRows[0]?.definition}`);
      expect(constraintRows[0]?.definition).toContain('convert_to');
      expect(constraintRows[0]?.definition).not.toContain('::bytea');
    } finally {
      await sql.end({ timeout: 5 }).catch(() => undefined);
    }

    // Idempotency: re-running the real migration runner against the same
    // database applies 0 new files and reports 0 errors.
    const idempotent = await applyMigrations({ databaseUrl });
    expect(idempotent.ok, JSON.stringify(idempotent.errors)).toBe(true);
    expect(idempotent.migrationsApplied).toEqual([]);
  }, 120_000);
});
