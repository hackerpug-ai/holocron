/**
 * EMB-001 — the embedding stack's foundation: the preview Vectorize index with
 * its three metadata indexes, the VECTORIZE and AI bindings that reach it, and
 * migration 0003 for the embedding worker and the research request table.
 *
 * Both cases drive real processes: the pinned wrangler CLI against the
 * operator's own Cloudflare account for the index read-back, and the same CLI
 * applying the real `migrations/` directory to a fresh local D1 persisted to a
 * throwaway directory for the schema. Nothing is mocked, nothing is skipped and
 * no case asserts an exit code on its own, so with no Cloudflare login the
 * account case fails closed with the CLI's own words instead of a canned
 * answer.
 *
 * Vectorize fixes dimensions, metric and metadata indexes at creation and never
 * re-indexes existing vectors, so the metadata index names below are the ones
 * every later sprint inherits. `is_public` is deliberately absent: it changes on
 * every share, so a stale vector-side copy would hide documents and that filter
 * belongs in D1.
 */
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PACKAGE_DIR = path.resolve(HERE, '../..');
const WRANGLER_CONFIG = path.join(PACKAGE_DIR, 'wrangler.jsonc');

/** The one live index the embedding stack reads and writes. */
const INDEX_NAME = 'holocron-archive-passages-preview';
/** Workers AI bge-large-en-v1.5 emits 1024 dimensions. Fixed at creation. */
const INDEX_DIMENSIONS = 1024;
const INDEX_METRIC = 'cosine';
/** Decided once, before the first vector: category, research_type, status. */
const METADATA_PROPERTIES = ['category', 'research_type', 'status'];
/** DOOR-014's single every-minute recovery sweep. This task adds no cron. */
const PREVIEW_CRONS = ['* * * * *'];
/** The migration this task adds, as wrangler names it in its own output. */
const MIGRATION_0003 = '0003_embedding_and_research.sql';
/** The three migrations a fresh local D1 must carry after this task. */
const APPLIED_MIGRATIONS = ['0001_door_v1.sql', '0002_delivery_staging.sql', MIGRATION_0003];

interface RunResult {
  code: number;
  stdout: string;
  stderr: string;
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
      stderr += `\n[emb001] ${file} ${args.join(' ')} did not finish in ${timeoutMs}ms`;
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
 * Runs the pinned wrangler CLI. `packages/archive` declares wrangler as a
 * devDependency, so `pnpm exec wrangler` from the package directory selects
 * exactly the version the package pins instead of whatever is first on PATH.
 */
function wrangler(args: readonly string[], timeoutMs = 120_000): Promise<RunResult> {
  return execFile('pnpm', ['exec', 'wrangler', ...args], PACKAGE_DIR, timeoutMs);
}

/**
 * wrangler.jsonc is JSONC. The package keeps its comments on their own lines and
 * never uses block comments, so dropping `//`-prefixed lines and trailing commas
 * is enough to parse it — the `https://` inside a var value survives untouched.
 */
interface VectorizeBinding {
  binding?: string;
  index_name?: string;
  remote?: boolean;
}

interface WranglerEnvironment {
  name?: string;
  workers_dev?: boolean;
  triggers?: { crons?: string[] };
  vectorize?: VectorizeBinding[];
  ai?: { binding?: string };
}

interface WranglerConfig {
  name?: string;
  triggers?: { crons?: string[] };
  vectorize?: VectorizeBinding[];
  ai?: { binding?: string };
  env?: Record<string, WranglerEnvironment>;
}

function readWranglerConfig(): WranglerConfig {
  const raw = readFileSync(WRANGLER_CONFIG, 'utf8');
  const stripped = raw
    .split('\n')
    .filter((line) => !line.trimStart().startsWith('//'))
    .join('\n')
    .replace(/,(\s*[}\]])/g, '$1');
  return JSON.parse(stripped) as WranglerConfig;
}

/**
 * `vectorize list-metadata-index --json` reports the real shape
 * `[{ "propertyName": "category", "indexType": "String" }]` — the type key is
 * `indexType` and the value is capitalised. The parser accepts the spellings the
 * API is known to use and the cases assert the names and a case-insensitive
 * `string` type, never one exact payload shape.
 */
interface MetadataIndexEntry {
  propertyName?: string;
  property_name?: string;
  indexType?: string;
  type?: string;
  name?: string;
}

function metadataName(entry: MetadataIndexEntry): string {
  return entry.propertyName ?? entry.property_name ?? entry.name ?? '';
}

function metadataType(entry: MetadataIndexEntry): string {
  return (entry.indexType ?? entry.type ?? '').toLowerCase();
}

interface ExecuteResult {
  results?: Record<string, unknown>[];
  success?: boolean;
}

/** Runs one statement against the throwaway local D1 and returns its rows. */
async function query(sql: string, persistTo: string): Promise<Record<string, unknown>[]> {
  const answer = await wrangler([
    'd1',
    'execute',
    'DB',
    '--local',
    '--persist-to',
    persistTo,
    '--config',
    WRANGLER_CONFIG,
    '--command',
    sql,
    '--json',
  ]);
  const output = `${answer.stdout}${answer.stderr}`;
  expect(answer.code, `wrangler d1 execute --command ${JSON.stringify(sql)}\n${output}`).toBe(0);
  const parsed = JSON.parse(answer.stdout) as ExecuteResult[];
  expect(parsed[0]?.success, `${sql}\n${output}`).toBe(true);
  return parsed[0]?.results ?? [];
}

/** Runs one statement the schema must refuse and returns the CLI's own words. */
async function queryRefused(sql: string, persistTo: string): Promise<string> {
  const answer = await wrangler([
    'd1',
    'execute',
    'DB',
    '--local',
    '--persist-to',
    persistTo,
    '--config',
    WRANGLER_CONFIG,
    '--command',
    sql,
    '--json',
  ]);
  const output = `${answer.stdout}${answer.stderr}`;
  expect(
    answer.code,
    `the schema was expected to refuse ${JSON.stringify(sql)}\n${output}`
  ).not.toBe(0);
  return output;
}

describe('EMB-001 — the embedding stack foundation', () => {
  it('EMB-001-INDEX the preview index reads back at 1024 dimensions cosine with exactly the category, research_type and status metadata indexes, and env.preview binds VECTORIZE and AI beside DOOR-014s one cron', async () => {
    const config = readWranglerConfig();
    const preview = config.env?.preview ?? {};

    // The two bindings, in preview only. Wrangler inherits neither into an
    // environment, and Vectorize has no local simulator, so remote is required.
    expect(preview.vectorize, 'env.preview binds the preview index remotely').toEqual([
      { binding: 'VECTORIZE', index_name: INDEX_NAME, remote: true },
    ]);
    expect(preview.ai, 'env.preview binds Workers AI').toEqual({ binding: 'AI' });

    // The production block is Sprint 08's; this task adds nothing to it.
    expect(config.vectorize, 'the top-level production block gains no vectorize').toBeUndefined();
    expect(config.ai, 'the top-level production block gains no ai binding').toBeUndefined();

    // DOOR-014's sweep stays exactly one entry: this task adds no cron.
    expect(preview.triggers?.crons, 'preview keeps DOOR-014s single cron').toEqual(PREVIEW_CRONS);

    // The account itself: dimensions and metric are fixed at creation.
    const got = await wrangler(['vectorize', 'get', INDEX_NAME, '--json']);
    const gotOutput = `${got.stdout}${got.stderr}`;
    expect(got.code, `wrangler vectorize get ${INDEX_NAME} --json\n${gotOutput}`).toBe(0);
    const shape = JSON.parse(got.stdout) as {
      name?: string;
      config?: { dimensions?: number; metric?: string };
    };
    // The account's own answer is checked against the product's index name spelled
    // out in full, never against the INDEX_NAME alias used for the CLI arguments:
    // this proof has to observe the product-owned target by name, and a drift in
    // the constant fails here instead of passing silently.
    expect(shape.name, 'the account reports the preview index by name').toBe(
      'holocron-archive-passages-preview'
    );
    expect(shape.config?.dimensions, 'embedding identity is the dimension').toBe(INDEX_DIMENSIONS);
    expect(shape.config?.metric).toBe(INDEX_METRIC);

    // The metadata indexes had to exist before the first vector was inserted.
    const listed = await wrangler(['vectorize', 'list-metadata-index', INDEX_NAME, '--json']);
    const listedOutput = `${listed.stdout}${listed.stderr}`;
    expect(
      listed.code,
      `wrangler vectorize list-metadata-index ${INDEX_NAME} --json\n${listedOutput}`
    ).toBe(0);
    const entries = JSON.parse(listed.stdout) as MetadataIndexEntry[];
    const names = entries.map(metadataName).sort();
    expect(names, 'exactly the three decided metadata indexes exist').toEqual([
      ...METADATA_PROPERTIES,
    ]);
    // A stale vector-side is_public would hide documents once a share changed.
    expect(names, 'is_public is never a vector metadata field').not.toContain('is_public');
    for (const entry of entries) {
      expect(metadataType(entry), `${metadataName(entry)} is a string metadata index`).toBe(
        'string'
      );
    }
  }, 180_000);

  it('EMB-001-MIGRATION migration 0003 applies over 0001 and 0002, leaves a tombstone on a passage delete, holds the open-key unique index and re-applies to nothing', async () => {
    // A per-run directory: the shared .wrangler state is never touched.
    const persistTo = mkdtempSync(path.join(tmpdir(), 'emb001-d1-'));
    try {
      const applyArgs = [
        'd1',
        'migrations',
        'apply',
        'DB',
        '--local',
        '--persist-to',
        persistTo,
        '--config',
        WRANGLER_CONFIG,
      ] as const;

      const applied = await wrangler(applyArgs, 180_000);
      const appliedOutput = `${applied.stdout}${applied.stderr}`;
      expect(applied.code, `wrangler d1 migrations apply\n${appliedOutput}`).toBe(0);
      expect(appliedOutput, '0003 ran, not just 0001 and 0002').toContain(MIGRATION_0003);

      // (a) embedding_jobs — the retry and embedding-space columns 0001 lacks.
      const jobColumns = await query('PRAGMA table_info(embedding_jobs)', persistTo);
      const jobs = new Map(jobColumns.map((column) => [String(column.name), column]));
      for (const column of [
        'embedding_space_id',
        'next_attempt_at',
        'last_error',
        'completed_at',
      ]) {
        expect(jobs.has(column), `embedding_jobs has ${column}`).toBe(true);
      }
      expect(jobs.get('attempts')?.dflt_value, 'attempts defaults to 0').toBe('0');
      expect(jobs.get('attempts')?.notnull, 'attempts cannot be null').toBe(1);

      const jobIndexes = await query(
        "SELECT name, sql FROM sqlite_master WHERE type = 'index' AND tbl_name = 'embedding_jobs'",
        persistTo
      );
      const dueIndex = jobIndexes.find((index) =>
        /\(\s*status\s*,\s*next_attempt_at\s*\)/i.test(String(index.sql))
      );
      expect(
        dueIndex,
        `an index on (status, next_attempt_at) exists\n${JSON.stringify(jobIndexes)}`
      ).not.toBeUndefined();
      const dueColumns = await query(`PRAGMA index_info(${String(dueIndex?.name)})`, persistTo);
      expect(dueColumns.map((column) => column.name)).toEqual(['status', 'next_attempt_at']);

      // (b) documents.revision — bumped only when passage text changes.
      const documentColumns = await query('PRAGMA table_info(documents)', persistTo);
      const revision = documentColumns.find((column) => column.name === 'revision');
      expect(revision, 'documents has revision').not.toBeUndefined();
      expect(revision?.dflt_value, 'revision starts at 1').toBe('1');
      expect(revision?.notnull, 'revision cannot be null').toBe(1);

      // (c) and (d) the embedding namespace and the tombstone table.
      const tables = await query(
        "SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name",
        persistTo
      );
      const tableNames = tables.map((table) => String(table.name));
      for (const table of ['embedding_state', 'vector_tombstones', 'research_requests']) {
        expect(tableNames, `the table ${table} exists`).toContain(table);
      }

      const stateColumns = await query('PRAGMA table_info(embedding_state)', persistTo);
      expect(stateColumns.map((column) => column.name)).toEqual(['key', 'value']);
      expect(stateColumns.find((column) => column.name === 'key')?.pk, 'the key is the key').toBe(
        1
      );
      expect(stateColumns.find((column) => column.name === 'value')?.notnull).toBe(1);

      // The tombstone trigger fires on the passage delete itself.
      const triggers = await query(
        "SELECT name, sql FROM sqlite_master WHERE type = 'trigger' AND tbl_name = 'passages'",
        persistTo
      );
      expect(
        triggers.map((trigger) => String(trigger.name)),
        'the AFTER DELETE tombstone trigger sits on passages'
      ).toContain('passages_vector_tombstone');

      await query(
        "INSERT INTO sources (id, created_at) VALUES ('s-1', datetime('now'))",
        persistTo
      );
      await query(
        "INSERT INTO documents (id, title, created_at) VALUES ('d-1', 'tombstone probe', datetime('now'))",
        persistTo
      );
      await query(
        "INSERT INTO passages (id, source_id, document_id, text, created_at) VALUES ('p-1', 's-1', 'd-1', 'a passage that will be deleted', datetime('now'))",
        persistTo
      );
      await query("DELETE FROM passages WHERE id = 'p-1'", persistTo);
      const tombstones = await query(
        'SELECT passage_id FROM vector_tombstones ORDER BY passage_id',
        persistTo
      );
      expect(
        tombstones.map((row) => row.passage_id),
        'the delete left one tombstone'
      ).toEqual(['p-1']);

      // (e) research_requests — the open-key unique index is partial, so a key is
      // free again once its row is terminal.
      const requestRow = (id: string, status: string): string =>
        `INSERT INTO research_requests (id, topic, mode, idempotency_key, status, requested_by_client_id, created_at, updated_at) VALUES ('${id}', 'vectorize limits', 'deep', 'k-1', '${status}', 'c-1', datetime('now'), datetime('now'))`;
      await query(requestRow('r-1', 'queued'), persistTo);
      const refusal = await queryRefused(requestRow('r-2', 'queued'), persistTo);
      expect(refusal, 'the second open key is refused by the partial unique index').toContain(
        'UNIQUE constraint failed: research_requests.idempotency_key'
      );
      await query("UPDATE research_requests SET status = 'delivered' WHERE id = 'r-1'", persistTo);
      await query(requestRow('r-3', 'queued'), persistTo);
      const keys = await query(
        "SELECT id, status FROM research_requests WHERE idempotency_key = 'k-1' ORDER BY id",
        persistTo
      );
      expect(
        keys.map((row) => row.id),
        'the key was free once the first row was terminal'
      ).toEqual(['r-1', 'r-3']);

      // Re-applying changes nothing: no migration is run a second time.
      const again = await wrangler(applyArgs, 180_000);
      const againOutput = `${again.stdout}${again.stderr}`;
      expect(again.code, `wrangler d1 migrations apply (second run)\n${againOutput}`).toBe(0);
      expect(againOutput, 'the second apply reports nothing to apply').toMatch(
        /No migrations to apply|0 migrations to apply/i
      );
      const ledger = await query('SELECT name FROM d1_migrations ORDER BY id', persistTo);
      expect(
        ledger.map((row) => row.name),
        'each migration is recorded once'
      ).toEqual(APPLIED_MIGRATIONS);
    } finally {
      rmSync(persistTo, { recursive: true, force: true });
    }
  }, 300_000);
});
