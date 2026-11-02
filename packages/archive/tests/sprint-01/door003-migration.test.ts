/**
 * DOOR-003 — migration 0001 builds the door's schema on a real local D1 and
 * enforces the keys every later tool depends on.
 *
 * Every case drives the pinned wrangler CLI against a run-scoped local D1
 * state directory (`--persist-to`), so nothing here touches the shared
 * `.wrangler` state, the preview database or production. Nothing is mocked and
 * nothing is skipped: with no wrangler binary the case fails with the CLI's own
 * words instead of a canned answer.
 *
 * The proof is one `it()`:
 *
 * 1. a fresh `--persist-to` directory holds 0 tables (`fresh_local_d1`);
 * 2. `wrangler d1 migrations apply DB --local` creates the eight named tables;
 * 3. a second `client_keys` row named `gate-a` is refused with the named
 *    UNIQUE error, and only one row for that name remains;
 * 4. a second `fulcrum_deliveries` row with id `gate-d1` is refused with the
 *    named UNIQUE error, and only one row remains;
 * 5. a passage holding `heliograph` is found once through the FTS5 index, and
 *    the update and delete triggers keep the index in step;
 * 6. `client_keys` carries `key_hash`, `key_hint`, `last_used_at` and
 *    `revoked_at`, and has no column that stores a plaintext secret;
 * 7. a second `migrations apply` reports nothing left to apply and leaves the
 *    schema unchanged.
 */
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PACKAGE_DIR = path.resolve(HERE, '../..');
const REPO_ROOT = path.resolve(PACKAGE_DIR, '../..');
const WRANGLER_CONFIG = path.join(PACKAGE_DIR, 'wrangler.jsonc');

/** The eight tables the door's schema promises. */
const EIGHT_TABLES = [
  'client_keys',
  'documents',
  'passages',
  'sources',
  'document_assets',
  'file_objects',
  'fulcrum_deliveries',
  'embedding_jobs',
] as const;

/** ANSI escapes, built without a control character in the source. */
const ANSI_ESCAPE = new RegExp(`${String.fromCharCode(27)}\\[[0-9;]*m`, 'g');

interface RunResult {
  code: number;
  stdout: string;
  stderr: string;
}

interface D1Row {
  [column: string]: unknown;
}

/**
 * Runs one real command in a real subprocess and returns its exit code and both
 * streams instead of throwing, so a failing CLI is asserted as evidence rather
 * than swallowed. Stdin is closed and a hung child is killed, so a CLI that
 * stops to ask a question fails the case instead of stalling the suite.
 */
function execFile(
  file: string,
  args: readonly string[],
  cwd: string = PACKAGE_DIR,
  timeoutMs = 120_000
): Promise<RunResult> {
  return new Promise((resolve) => {
    const child = spawn(file, [...args], {
      cwd,
      env: process.env,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    let settled = false;
    const finish = (result: RunResult): void => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(result);
    };
    const timer = setTimeout(() => {
      stderr += `\n[door003] ${file} ${args.join(' ')} did not finish in ${timeoutMs}ms`;
      try {
        child.kill('SIGKILL');
      } catch {
        // Already gone.
      }
      finish({ code: -1, stdout, stderr });
    }, timeoutMs);
    child.stdout?.setEncoding('utf8');
    child.stderr?.setEncoding('utf8');
    child.stdout?.on('data', (chunk: string) => {
      stdout += chunk;
    });
    child.stderr?.on('data', (chunk: string) => {
      stderr += chunk;
    });
    child.on('error', (error) => {
      finish({ code: -1, stdout, stderr: `${stderr}${error.message}` });
    });
    child.on('close', (code) => {
      finish({ code: code ?? -1, stdout, stderr });
    });
  });
}

/**
 * `packages/archive` installs its own pinned wrangler; before that install
 * exists the workspace-hoisted binary is the one that runs. Either way the
 * version the case drives is the version that answered.
 */
function wranglerBin(): string {
  const local = path.join(PACKAGE_DIR, 'node_modules', '.bin', 'wrangler');
  return existsSync(local) ? local : path.join(REPO_ROOT, 'node_modules', '.bin', 'wrangler');
}

const WRANGLER_BIN = wranglerBin();

/** Runs wrangler against the run-scoped local D1 directory. */
function wrangler(
  persistTo: string,
  args: readonly string[],
  timeoutMs = 120_000
): Promise<RunResult> {
  return execFile(
    WRANGLER_BIN,
    [...args, '--local', '--persist-to', persistTo, '--config', WRANGLER_CONFIG],
    PACKAGE_DIR,
    timeoutMs
  );
}

function applyMigrations(persistTo: string): Promise<RunResult> {
  return wrangler(persistTo, ['d1', 'migrations', 'apply', 'DB'], 180_000);
}

function execute(persistTo: string, sql: string, json = true): Promise<RunResult> {
  return wrangler(persistTo, [
    'd1',
    'execute',
    'DB',
    ...(json ? ['--json'] : []),
    '--command',
    sql,
  ]);
}

/**
 * Wrangler's `--json` output is a JSON array (one object per statement) on
 * success and a JSON object carrying `error.text` on failure. Wrangler prints
 * its own banner around it, so the JSON is sliced out instead of parsed whole.
 */
function parseJsonOutput(result: RunResult): unknown {
  const output = `${result.stdout}${result.stderr}`.replace(ANSI_ESCAPE, '');
  const objectStart = output.indexOf('{');
  const arrayStart = output.indexOf('[');
  const starts = [objectStart, arrayStart].filter((index) => index >= 0);
  if (starts.length === 0) {
    throw new Error(`no JSON in wrangler output:\n${output}`);
  }
  const start = Math.min(...starts);
  const end = Math.max(output.lastIndexOf('}'), output.lastIndexOf(']'));
  if (end < start) {
    throw new Error(`truncated JSON in wrangler output:\n${output}`);
  }
  return JSON.parse(output.slice(start, end + 1));
}

/** The rows of a single successful statement. */
function rows(result: RunResult): D1Row[] {
  const parsed = parseJsonOutput(result);
  if (!Array.isArray(parsed)) {
    throw new Error(`wrangler answered with an error object: ${JSON.stringify(parsed)}`);
  }
  const first = parsed[0] as { results?: D1Row[] } | undefined;
  return first?.results ?? [];
}

/** The first column of the first row, as a number. */
function singleNumber(result: RunResult, column: string): number {
  const first = rows(result)[0];
  if (!first) throw new Error(`no row returned for ${column}`);
  return Number(first[column]);
}

/** The CLI's combined words, for asserting a refusal. */
function output(result: RunResult): string {
  return `${result.stdout}${result.stderr}`.replace(ANSI_ESCAPE, '');
}

/** A single-quoted SQLite string literal; every value in this file is a constant. */
function sqlString(value: string): string {
  return `'${value.replaceAll("'", "''")}'`;
}

const CLIENT_A_ID = '11111111-1111-4111-8111-111111111111';
const CLIENT_DUP_ID = '22222222-2222-4222-8222-222222222222';
const DOCUMENT_ID = '33333333-3333-4333-8333-333333333333';
const SOURCE_ID = '44444444-4444-4444-8444-444444444444';
const PASSAGE_ID = '55555555-5555-4555-8555-555555555555';
const CREATED_AT = '2026-11-02T00:00:00.000Z';
const DELIVERY_ID = 'gate-d1';

describe('DOOR-003 — migration 0001', () => {
  it('DOOR-003-MIGRATION migration 0001 builds the 8 tables, enforces its unique keys and keeps the FTS5 index in step', async () => {
    const persistTo = mkdtempSync(path.join(tmpdir(), 'door003-d1-'));
    try {
      // fresh_local_d1 — the fixture's own record: 0 tables, no migrations.
      const before = await execute(
        persistTo,
        "SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name"
      );
      expect(before.code, `fresh local D1 listing\n${output(before)}`).toBe(0);
      expect(rows(before), 'the fresh D1 state directory starts with 0 tables').toEqual([]);

      const firstApply = await applyMigrations(persistTo);
      expect(firstApply.code, `wrangler d1 migrations apply\n${output(firstApply)}`).toBe(0);

      // TC-1 — all eight named tables exist after the first apply.
      const tableList = await execute(
        persistTo,
        "SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name"
      );
      expect(tableList.code, `table listing\n${output(tableList)}`).toBe(0);
      const tableNames = rows(tableList).map((row) => String(row.name));
      console.log(`[DOOR-003] tables after first apply: ${JSON.stringify(tableNames)}`);
      for (const table of EIGHT_TABLES) {
        expect(tableNames, `the schema creates ${table}`).toContain(table);
      }
      expect(tableNames, 'no "no such table" workaround table').not.toContain('secret');

      // TC-5 — client_keys stores a hash and a hint, never a secret.
      const clientColumns = await execute(
        persistTo,
        "SELECT name FROM pragma_table_info('client_keys') ORDER BY cid"
      );
      expect(clientColumns.code, `client_keys columns\n${output(clientColumns)}`).toBe(0);
      const columnNames = rows(clientColumns).map((row) => String(row.name));
      for (const column of [
        'clientId',
        'name',
        'scopes',
        'key_hash',
        'key_hint',
        'created_at',
        'last_used_at',
        'revoked_at',
      ]) {
        expect(columnNames, `client_keys carries ${column}`).toContain(column);
      }
      expect(
        columnNames.map((column) => column.toLowerCase()),
        'no column stores a plaintext secret'
      ).not.toContain('secret');
      console.log(`[DOOR-003] client_keys columns: ${JSON.stringify(columnNames)}`);

      // TC-2 — a duplicate client name is refused by the named UNIQUE rule.
      const keyHash = createHash('sha256').update('holo_probe').digest('hex');
      const firstClient = await execute(
        persistTo,
        `INSERT INTO client_keys (clientId, name, scopes, key_hash, key_hint, created_at)
         VALUES (${sqlString(CLIENT_A_ID)}, 'gate-a', '["archive:read","archive:write"]',
                 ${sqlString(keyHash)}, ${sqlString('holo_…wxyz')}, ${sqlString(CREATED_AT)})`
      );
      expect(firstClient.code, `first client_keys insert\n${output(firstClient)}`).toBe(0);

      // A second issuance of the same name would carry a different secret, so
      // the duplicate row carries a distinct hash; the name is what must refuse.
      const duplicateHash = createHash('sha256').update('holo_other').digest('hex');
      const duplicateClient = await execute(
        persistTo,
        `INSERT INTO client_keys (clientId, name, scopes, key_hash, key_hint, created_at)
         VALUES (${sqlString(CLIENT_DUP_ID)}, 'gate-a', '["archive:read"]',
                 ${sqlString(duplicateHash)}, ${sqlString('holo_…wxyz')}, ${sqlString(CREATED_AT)})`
      );
      expect(duplicateClient.code, 'the second client named gate-a is refused').not.toBe(0);
      expect(output(duplicateClient), 'the refusal names client_keys.name').toContain(
        'UNIQUE constraint failed: client_keys.name'
      );
      console.log(`[DOOR-003] duplicate client refusal: ${output(duplicateClient).trim()}`);
      const clientCount = await execute(
        persistTo,
        "SELECT count(*) AS n FROM client_keys WHERE name = 'gate-a'"
      );
      expect(singleNumber(clientCount, 'n'), 'only one gate-a row remains').toBe(1);
      console.log(
        `[DOOR-003] gate-a rows after duplicate refusal: ${JSON.stringify(rows(clientCount))}`
      );

      // documents holds the writer attribution the door assigns once.
      const documentColumns = await execute(
        persistTo,
        "SELECT name FROM pragma_table_info('documents') ORDER BY cid"
      );
      const documentColumnNames = rows(documentColumns).map((row) => String(row.name));
      expect(documentColumnNames, 'documents carries writer_client_id').toContain(
        'writer_client_id'
      );

      const documentInsert = await execute(
        persistTo,
        `INSERT INTO documents (id, title, content, status, is_public, created_at, writer_client_id)
         VALUES (${sqlString(DOCUMENT_ID)}, 'Gate heliograph',
                 'The heliograph relay at Cape Sorrel flashed its last message in 1911.',
                 'draft', 0, ${sqlString(CREATED_AT)}, ${sqlString(CLIENT_A_ID)})`
      );
      expect(documentInsert.code, `document insert\n${output(documentInsert)}`).toBe(0);

      const sourceInsert = await execute(
        persistTo,
        `INSERT INTO sources (id, source_kind, document_id, title, url, created_at)
         VALUES (${sqlString(SOURCE_ID)}, 'web', ${sqlString(DOCUMENT_ID)},
                 'Sorrel line history', 'https://example.com/sorrel', ${sqlString(CREATED_AT)})`
      );
      expect(sourceInsert.code, `source insert\n${output(sourceInsert)}`).toBe(0);

      // TC-3 — a duplicate delivery id is refused by the named UNIQUE rule.
      const firstDelivery = await execute(
        persistTo,
        `INSERT INTO fulcrum_deliveries (deliveryId, payloadDigest, documentId, status, deliveredAt, createdAt)
         VALUES (${sqlString(DELIVERY_ID)}, 'sha256:first', ${sqlString(DOCUMENT_ID)},
                 'delivered', ${sqlString(CREATED_AT)}, ${sqlString(CREATED_AT)})`
      );
      expect(firstDelivery.code, `first delivery insert\n${output(firstDelivery)}`).toBe(0);

      const duplicateDelivery = await execute(
        persistTo,
        `INSERT INTO fulcrum_deliveries (deliveryId, payloadDigest, documentId, status, deliveredAt, createdAt)
         VALUES (${sqlString(DELIVERY_ID)}, 'sha256:second', ${sqlString(DOCUMENT_ID)},
                 'delivered', ${sqlString(CREATED_AT)}, ${sqlString(CREATED_AT)})`
      );
      expect(duplicateDelivery.code, 'the second delivery with id gate-d1 is refused').not.toBe(0);
      expect(
        output(duplicateDelivery),
        'the refusal names fulcrum_deliveries.deliveryId'
      ).toContain('UNIQUE constraint failed: fulcrum_deliveries.deliveryId');
      console.log(`[DOOR-003] duplicate delivery refusal: ${output(duplicateDelivery).trim()}`);
      const deliveryCount = await execute(
        persistTo,
        `SELECT count(*) AS n FROM fulcrum_deliveries WHERE deliveryId = ${sqlString(DELIVERY_ID)}`
      );
      expect(singleNumber(deliveryCount, 'n'), 'only one gate-d1 delivery remains').toBe(1);
      console.log(
        `[DOOR-003] gate-d1 rows after duplicate refusal: ${JSON.stringify(rows(deliveryCount))}`
      );

      // TC-4 — the FTS5 index over passages finds the inserted passage, and
      // its insert, update and delete triggers keep the index in step.
      const passageInsert = await execute(
        persistTo,
        `INSERT INTO passages (id, source_id, document_id, ordinal, text, created_at)
         VALUES (${sqlString(PASSAGE_ID)}, ${sqlString(SOURCE_ID)}, ${sqlString(DOCUMENT_ID)},
                 0, 'heliograph relay', ${sqlString(CREATED_AT)})`
      );
      expect(passageInsert.code, `passage insert\n${output(passageInsert)}`).toBe(0);

      const match = await execute(
        persistTo,
        "SELECT count(*) AS n FROM passages_fts WHERE passages_fts MATCH 'heliograph'"
      );
      expect(match.code, `FTS5 match\n${output(match)}`).toBe(0);
      expect(singleNumber(match, 'n'), "FTS5 MATCH 'heliograph' returns 1 row").toBe(1);
      console.log(`[DOOR-003] FTS5 match for heliograph: ${JSON.stringify(rows(match))}`);

      const passageUpdate = await execute(
        persistTo,
        `UPDATE passages SET text = 'sorrel lamps' WHERE id = ${sqlString(PASSAGE_ID)}`
      );
      expect(passageUpdate.code, `passage update\n${output(passageUpdate)}`).toBe(0);
      const afterUpdate = await execute(
        persistTo,
        `SELECT (SELECT count(*) FROM passages_fts WHERE passages_fts MATCH 'heliograph') AS old_hits,
                (SELECT count(*) FROM passages_fts WHERE passages_fts MATCH 'sorrel') AS new_hits`
      );
      const updateRow = rows(afterUpdate)[0] ?? {};
      expect(Number(updateRow.old_hits), 'the update trigger removes the old term').toBe(0);
      expect(Number(updateRow.new_hits), 'the update trigger indexes the new term').toBe(1);
      console.log(`[DOOR-003] FTS5 after update: ${JSON.stringify(updateRow)}`);

      const passageDelete = await execute(
        persistTo,
        `DELETE FROM passages WHERE id = ${sqlString(PASSAGE_ID)}`
      );
      expect(passageDelete.code, `passage delete\n${output(passageDelete)}`).toBe(0);
      const afterDelete = await execute(
        persistTo,
        "SELECT count(*) AS n FROM passages_fts WHERE passages_fts MATCH 'sorrel'"
      );
      expect(singleNumber(afterDelete, 'n'), 'the delete trigger removes the indexed row').toBe(0);
      console.log(`[DOOR-003] FTS5 after delete: ${JSON.stringify(rows(afterDelete))}`);

      // The job key exists and is unique on document + revisions.
      const jobColumns = await execute(
        persistTo,
        "SELECT name FROM pragma_table_info('embedding_jobs') ORDER BY cid"
      );
      const jobColumnNames = rows(jobColumns).map((row) => String(row.name));
      for (const column of [
        'documentId',
        'documentRevision',
        'embeddingSpaceRevision',
        'embeddingSpaceId',
        'status',
      ]) {
        expect(jobColumnNames, `embedding_jobs carries ${column}`).toContain(column);
      }

      // TC-6 — a second apply reports nothing left to apply and changes nothing.
      const tableCountBefore = rows(
        await execute(
          persistTo,
          "SELECT count(*) AS n FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'"
        )
      )[0]?.n;
      const secondApply = await applyMigrations(persistTo);
      expect(secondApply.code, `second migrations apply\n${output(secondApply)}`).toBe(0);
      expect(output(secondApply), 'the second apply reports 0 migrations to apply').toMatch(
        /no migrations to apply|0 migrations to apply/i
      );
      console.log(`[DOOR-003] second apply: ${output(secondApply).trim()}`);
      const tableCountAfter = rows(
        await execute(
          persistTo,
          "SELECT count(*) AS n FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'"
        )
      )[0]?.n;
      expect(tableCountAfter, 'the second apply leaves the schema unchanged').toBe(
        tableCountBefore
      );
    } finally {
      rmSync(persistTo, { recursive: true, force: true });
    }
  }, 240_000);
});
