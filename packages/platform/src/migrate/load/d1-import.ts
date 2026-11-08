/**
 * LOAD-002 — the bundle, loaded into the archive's D1 in resumable chunks.
 *
 * `importExport(bundleDir, target)` is the one writer of the rehearsal D1: it
 * reads MOVE-011's bundle and inserts each moving table in dependency order
 * (`documents`, `sources`, `passages`, `file_objects`, `document_assets`) through
 * bound-parameter batches. This module is the only place that decides four
 * things, and each of them is a rule the gate reads back:
 *
 * 1. **A chunk is one transaction, at most 2 MB of bound parameters.** A chunk is
 *    one `batch` on the LOAD-001 REST client, and a batch commits whole or not at
 *    all. So a run killed mid-chunk leaves either the previous chunk or the whole
 *    one — never half a chunk, which would make the destination's count off by a
 *    few rows in a way no later read can explain.
 * 2. **The committed-chunk record is the destination.** A rerun reads the key
 *    columns out of D1, counts the chunks whose every row is already there, prints
 *    the `skipped` line and sends only the rest. The loader never trusts its own
 *    send counter, so a lost chunk is a chunk it re-sends rather than a chunk it
 *    believes in. Every insert is `ON CONFLICT(id) DO NOTHING`, never
 *    `INSERT OR REPLACE`: a replace fires 0003's `passages_vector_tombstone`
 *    trigger and writes a tombstone for a vector that was never retired.
 * 3. **A row the archive cannot hold is refused whole, by name, before any send.**
 *    The row guard measures `document.content` in BYTES against `MAX_ROW_BYTES`,
 *    read out of `packages/archive/src/door/limits.ts` as data (this zone may not
 *    import that package's source). It runs over the whole bundle before the first
 *    chunk, so a refusal leaves the destination exactly as it was — 0 documents,
 *    not the first thirty-nine. Content is never truncated to fit.
 * 4. **An imported document names no writer.** `writer_client_id` and
 *    `last_editor_client_id` travel as the bundle holds them and a bundle line
 *    that carries either is refused by line number. The importer is not the author
 *    of a pre-split document (00-planning-defaults.md, Authority).
 *
 * What this module never touches: `client_keys`, `fulcrum_deliveries`,
 * `research_requests`, any embedding column, and any share token. `share_token`
 * and `is_public` are copied from the bundle row byte for byte; nothing here mints
 * a token or calls `share_document`.
 *
 * After the last chunk the full-text index is rebuilt and integrity-checked, because
 * the lexical half of search is served by D1 and the gate's word search reads it.
 */
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { type BundleReader, MOVING_TABLES, type MovingTable, openBundle } from '../bundle.ts';
import { formatCount, MOVING_TABLE_LABELS } from '../export.ts';
import type { Stage, StageContext, StageResult } from '../stages.ts';
import {
  type ArchiveTarget,
  archiveTarget,
  type CfApi,
  createCfApi,
  type D1Statement,
} from './cf-api.ts';

/** This file → load → migrate → src → platform → repo root. */
const HERE = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(HERE, '../../../../..');

/** DOOR-013's measured row cap, read as data from the archive package. */
export const ARCHIVE_LIMITS_PATH = join(
  REPO_ROOT,
  'packages',
  'archive',
  'src',
  'door',
  'limits.ts'
);

/**
 * Each moving table's position in a load.
 *
 * An exhaustive record, so a moving table added to `MOVING_TABLES` fails to
 * compile until someone decides where it loads: a table this module skipped would
 * be a part the load drops and `verify` never notices, because both read
 * `IMPORT_TABLE_ORDER`.
 *
 * Not `MOVING_TABLES`' own order: `document_assets` joins a document to a file
 * object, so both parents are written first.
 */
const LOAD_ORDER: Readonly<Record<MovingTable, number>> = {
  documents: 0,
  sources: 1,
  passages: 2,
  file_objects: 3,
  document_assets: 4,
};

/** The tables a load writes, in dependency order — every moving table, once each. */
export const IMPORT_TABLE_ORDER: readonly MovingTable[] = [...MOVING_TABLES].sort(
  (left, right) => LOAD_ORDER[left] - LOAD_ORDER[right]
);

/** The stage name the rehearsal's transcript and checkpoint key on. */
export const D1_IMPORT_STAGE_NAME = 'd1-import';
/** The stage's position: after `export` (10), before `r2-upload` (30). */
export const D1_IMPORT_STAGE_ORDER = 20;
/** At most this many bound-parameter bytes travel in one batch — one transaction. */
export const DEFAULT_CHUNK_BYTES = 2 * 1024 * 1024;
/** The line the loader prints for what it did not have to send. */
export const SKIPPED_LINE_PREFIX = 'skipped ';

/** The one statement each table's rows are inserted with, per table's columns. */
const INSERT_COLUMNS: Readonly<Record<MovingTable, readonly string[]>> = {
  documents: [
    'id',
    'legacy_convex_id',
    'title',
    'content',
    'category',
    'file_path',
    'file_type',
    'status',
    'date',
    'time',
    'research_type',
    'iterations',
    'is_public',
    'share_token',
    'source_run_id',
    'published_at',
    'publish_idempotency_key',
    'updated_at',
    'created_at',
    'writer_client_id',
    'last_editor_client_id',
  ],
  sources: [
    'id',
    'legacy_convex_id',
    'source_kind',
    'document_id',
    'content_hash',
    'title',
    'url',
    'metadata_json',
    'normalized_text',
    'retrieved_at',
    'source_domain',
    'provenance_group',
    'self_sourced',
    'created_at',
  ],
  passages: [
    'id',
    'legacy_convex_id',
    'source_id',
    'document_id',
    'ordinal',
    'text',
    'token_count',
    'situating_header',
    'metadata_json',
    'created_at',
  ],
  file_objects: [
    'id',
    'legacy_convex_id',
    'content_hash',
    'mime_type',
    'byte_size',
    'storage_path',
    'r2_key',
    'original_name',
    'metadata_json',
    'created_at',
  ],
  document_assets: ['document_id', 'file_object_id', 'created_at'],
};

/**
 * What makes one of a table's rows already present: its primary key.
 *
 * `document_assets` has no `id` column — migration 0001 gives it a composite
 * primary key — so a conflict target of `(id)` would be a refusal, not a no-op.
 */
const KEY_COLUMNS: Readonly<Record<MovingTable, readonly string[]>> = {
  documents: ['id'],
  sources: ['id'],
  passages: ['id'],
  file_objects: ['id'],
  document_assets: ['document_id', 'file_object_id'],
};

/** The `document.content` columns the row guard measures, and the part it names. */
const DOCUMENT_PART = 'documents.jsonl';

/** The exit code a refusal maps to: `MIGRATE_EXIT.notDone` — checked, not done. */
const NOT_DONE_EXIT = 1;
/** The exit code for a limit this machine could not read: `MIGRATE_EXIT.refused`. */
const REFUSED_EXIT = 2;

/** The kinds of refusal a bundle can earn, so a caller never parses prose. */
export type ImportRefusalCode = 'IMPORT_ROW_TOO_BIG' | 'IMPORT_CREATION_WRITER' | 'IMPORT_NO_LIMIT';

/**
 * A row the archive cannot hold, with the exit code the migrate group maps.
 *
 * Deliberately not `CfApiError`: nothing here is Cloudflare's answer. It mirrors
 * that class's shape so both families report a machine-readable kind.
 */
export class ImportRefusal extends Error {
  constructor(
    message: string,
    readonly code: ImportRefusalCode,
    readonly exitCode: number = NOT_DONE_EXIT
  ) {
    super(message);
    this.name = 'ImportRefusal';
  }
}

/** The D1 half of an archive a load writes to. Vectorize and R2 belong to other tasks. */
export type ImportTarget = Pick<
  ArchiveTarget,
  'label' | 'accountId' | 'databaseId' | 'databaseName'
>;

/** One table's load, as the destination and the bundle agree on it. */
export interface TableImportReport {
  readonly table: MovingTable;
  /** The bundle's line count for this table. */
  readonly rows: number;
  /** How many chunks the budget cut this table into. */
  readonly chunks: number;
  /** The chunks the destination already held, in full. */
  readonly skippedChunks: number;
  /** The chunks this run sent. */
  readonly sentChunks: number;
  /** Rows the destination gained, read from the destination before and after. */
  readonly inserted: number;
  /** Rows already in the destination before this run. */
  readonly presentBefore: number;
  /** `inserted` over this table's wall-clock seconds. */
  readonly rowsPerSecond: number;
}

/** What one `importExport` did. */
export interface ImportReport {
  readonly tables: readonly TableImportReport[];
  /** Every table's bundle line count, keyed by the table name. */
  readonly rows: Readonly<Record<MovingTable, number>>;
  /** Every table's inserted row count, keyed by the table name. */
  readonly inserted: Readonly<Record<MovingTable, number>>;
  /** Chunks the destination already held across every table. */
  readonly skippedChunks: number;
  /** Chunks this run sent across every table. */
  readonly sentChunks: number;
  /** True once `passages_fts` has been rebuilt and integrity-checked. */
  readonly fullTextRebuilt: boolean;
}

/** What `importExport` and `importBundle` are given. */
export interface ImportOptions {
  /** At most this many bound-parameter bytes per batch (2 MB by default). */
  readonly chunkBytes?: number;
  /** Where this function's own lines go; silent by default, as the export is. */
  readonly print?: (line: string) => void;
  /** A client to reuse; one is created for the target's account when omitted. */
  readonly api?: CfApi;
  /** The row cap; read from `limits.ts` when omitted. */
  readonly maxRowBytes?: number;
  /** The clock the rows-per-second figures are measured with. */
  readonly now?: () => number;
}

/** What `verifyImported` saw: the manifest's count and the destination's, per table. */
export interface TableVerification {
  readonly table: MovingTable;
  /** The bundle manifest's `rows` for this table. */
  readonly expected: number;
  /** `SELECT count(*)` in the destination. */
  readonly actual: number;
  readonly matches: boolean;
}

/** The destination's answer to "is this bundle loaded?". */
export interface ImportVerification {
  readonly ok: boolean;
  readonly tables: readonly TableVerification[];
  /** `'ok'` when `integrity-check` passed, else the reason it did not. */
  readonly integrity: string;
}

/** What `verifyImported` is given. */
export interface VerifyOptions {
  /** A client to reuse; one is created for the target's account when omitted. */
  readonly api?: CfApi;
}

/**
 * Reads DOOR-013's row cap out of the archive package as data.
 *
 * The platform zone may not import `packages/archive` source, so the constant is
 * read the way `cf-api.ts` reads `wrangler.jsonc`: as text. A file that no longer
 * declares it refuses rather than falling back to a number typed here, because a
 * re-measurement must reach this loader or the guard is measuring yesterday's cap.
 */
export function readMaxRowBytes(path: string = ARCHIVE_LIMITS_PATH): number {
  const text = readFileSync(path, 'utf8');
  const match = /export\s+const\s+MAX_ROW_BYTES\s*=\s*([0-9][0-9_]*)\s*;/.exec(text);
  const literal = match?.[1];
  if (literal === undefined) {
    throw new ImportRefusal(
      `${path} declares no MAX_ROW_BYTES, so the import cannot say which rows the archive refuses`,
      'IMPORT_NO_LIMIT',
      REFUSED_EXIT
    );
  }
  const value = Number(literal.replace(/_/g, ''));
  if (!Number.isSafeInteger(value) || value <= 0) {
    throw new ImportRefusal(
      `${path} declares MAX_ROW_BYTES as '${literal}', which is not a byte count`,
      'IMPORT_NO_LIMIT',
      REFUSED_EXIT
    );
  }
  return value;
}

/** The bytes one bound value costs on the wire, before JSON framing. */
function boundBytes(value: unknown): number {
  if (value === null || value === undefined) return 1;
  if (typeof value === 'string') return Buffer.byteLength(value, 'utf8');
  if (typeof value === 'number') return 8;
  return Buffer.byteLength(String(value), 'utf8');
}

/** One row's insert, every value bound and none interpolated into the SQL text. */
function statementFor(table: MovingTable, row: unknown): D1Statement {
  const values = row as Record<string, unknown>;
  const columns = INSERT_COLUMNS[table];
  const conflict = KEY_COLUMNS[table];
  return {
    sql:
      `INSERT INTO ${table} (${columns.join(', ')}) ` +
      `VALUES (${columns.map(() => '?').join(', ')}) ` +
      `ON CONFLICT(${conflict.join(', ')}) DO NOTHING`,
    params: columns.map((column) => values[column] ?? null),
  };
}

/** What one row costs as bound parameters. */
function statementBytes(statement: D1Statement): number {
  let total = 0;
  for (const value of statement.params ?? []) total += boundBytes(value);
  return total;
}

/**
 * Cuts one table's rows into chunks of at most `chunkBytes` bound parameters.
 *
 * A single row larger than the budget is sent alone: the row guard, not the chunk
 * budget, decides whether the archive can hold a row, and splitting or truncating
 * one to fit would change the content the load is meant to copy.
 *
 * The cut is a pure function of the bundle's order and the budget, so a rerun
 * computes exactly the chunk boundaries the killed run used and can say which of
 * them the destination already holds.
 */
export function planChunks(
  table: MovingTable,
  rows: readonly unknown[],
  chunkBytes: number
): readonly (readonly unknown[])[] {
  if (!Number.isFinite(chunkBytes) || chunkBytes <= 0) {
    throw new ImportRefusal(
      `the chunk budget must be a positive byte count, not ${String(chunkBytes)}`,
      'IMPORT_NO_LIMIT',
      REFUSED_EXIT
    );
  }
  const chunks: unknown[][] = [];
  let current: unknown[] = [];
  let used = 0;
  for (const row of rows) {
    const size = statementBytes(statementFor(table, row));
    if (current.length > 0 && used + size > chunkBytes) {
      chunks.push(current);
      current = [];
      used = 0;
    }
    current.push(row);
    used += size;
  }
  if (current.length > 0) chunks.push(current);
  return chunks;
}

/** The key that makes `row` already present in its table. */
function rowKey(table: MovingTable, row: unknown): string {
  const values = row as Record<string, unknown>;
  return KEY_COLUMNS[table].map((column) => String(values[column] ?? '')).join('\u0000');
}

/** Every key the destination already holds for one table. */
async function destinationKeys(
  api: CfApi,
  databaseId: string,
  table: MovingTable
): Promise<Set<string>> {
  const columns = KEY_COLUMNS[table];
  const rows = await api.rows<Record<string, unknown>>(
    databaseId,
    `SELECT ${columns.join(', ')} FROM ${table}`
  );
  return new Set(rows.map((row) => rowKey(table, row)));
}

/** `count(*)` on one table, through the same bound-parameter client. */
async function countRows(api: CfApi, databaseId: string, table: string): Promise<number> {
  const rows = await api.rows<{ n: number }>(databaseId, `SELECT count(*) AS n FROM ${table}`);
  return Number(rows[0]?.n ?? -1);
}

/**
 * Refuses a row the archive cannot hold, before any chunk is sent.
 *
 * Two rules, both checked over the whole bundle: a document body larger than
 * `MAX_ROW_BYTES` bytes (measured in bytes, because a body of two-byte characters
 * is half that many characters and a character count would let it through to
 * `SQLITE_TOOBIG` after earlier chunks had already committed), and a document that
 * names a creation writer. Neither row is skipped and carried on past, and neither
 * is truncated.
 */
function assertBundleFits(bundle: BundleReader, maxRowBytes: number): void {
  const documents = bundle.rows('documents');
  documents.forEach((row, index) => {
    const bytes = row.content === null ? 0 : Buffer.byteLength(row.content, 'utf8');
    if (bytes > maxRowBytes) {
      throw new ImportRefusal(
        `document ${row.id} (${DOCUMENT_PART} line ${String(index + 1)}) has ${String(bytes)} bytes of content, ` +
          `and the archive accepts at most ${String(maxRowBytes)} bytes in one row (MAX_ROW_BYTES)`,
        'IMPORT_ROW_TOO_BIG'
      );
    }
    for (const column of ['writer_client_id', 'last_editor_client_id'] as const) {
      const carried = row[column];
      if (carried !== null) {
        throw new ImportRefusal(
          `${DOCUMENT_PART} line ${String(index + 1)} carries ${column} '${String(carried)}'; ` +
            'an imported document has no creation writer',
          'IMPORT_CREATION_WRITER'
        );
      }
    }
  });
}

/** How the rehearsal's checkpoint spells a table's count. */
const JSON_KEY: Readonly<Record<MovingTable, string>> = {
  documents: 'documents',
  document_assets: 'attachments',
  sources: 'sources',
  passages: 'passages',
  file_objects: 'file_objects',
};

/** The one line a rehearsal prints after a load, and the numbers behind it. */
export function importStageResult(report: ImportReport): StageResult {
  const counts = report.rows;
  const line =
    `${formatCount(counts.documents)} documents, ${formatCount(counts.sources)} sources, ` +
    `${formatCount(counts.passages)} passages, ${formatCount(counts.file_objects)} file objects, ` +
    `${formatCount(counts.document_assets)} attachments loaded; ` +
    'full-text index rebuilt (integrity ok)';
  const numbers: Record<string, number> = {};
  for (const table of IMPORT_TABLE_ORDER) numbers[JSON_KEY[table]] = counts[table];
  return { line, counts: numbers };
}

/**
 * Loads one opened bundle into `target`'s D1 and rebuilds the full-text index.
 *
 * @throws ImportRefusal when a row cannot be held; a refused load writes nothing.
 */
export async function importBundle(
  bundle: BundleReader,
  target: ImportTarget,
  options: ImportOptions = {}
): Promise<ImportReport> {
  const api = options.api ?? createCfApi({ accountId: target.accountId });
  const print = options.print ?? (() => {});
  const chunkBytes = options.chunkBytes ?? DEFAULT_CHUNK_BYTES;
  const now = options.now ?? (() => Date.now());
  const maxRowBytes = options.maxRowBytes ?? readMaxRowBytes();

  // Before the first send: nothing about this bundle is refusable halfway through.
  assertBundleFits(bundle, maxRowBytes);

  const tables: TableImportReport[] = [];
  const rowsByTable = {} as Record<MovingTable, number>;
  const insertedByTable = {} as Record<MovingTable, number>;
  let skippedTotal = 0;
  let sentTotal = 0;

  for (const table of IMPORT_TABLE_ORDER) {
    const rows = bundle.rows(table);
    const chunks = planChunks(table, rows, chunkBytes);
    const present = await destinationKeys(api, target.databaseId, table);
    const presentBefore = await countRows(api, target.databaseId, table);
    const startedAt = now();

    let skippedChunks = 0;
    let sentChunks = 0;
    for (const chunk of chunks) {
      if (chunk.every((row) => present.has(rowKey(table, row)))) {
        skippedChunks += 1;
        continue;
      }
      await api.batch(
        target.databaseId,
        chunk.map((row) => statementFor(table, row))
      );
      sentChunks += 1;
    }

    const inserted = (await countRows(api, target.databaseId, table)) - presentBefore;
    const seconds = Math.max((now() - startedAt) / 1000, 0.001);
    const report: TableImportReport = {
      table,
      rows: rows.length,
      chunks: chunks.length,
      skippedChunks,
      sentChunks,
      inserted,
      presentBefore,
      rowsPerSecond: Math.round((inserted / seconds) * 1000) / 1000,
    };
    tables.push(report);
    rowsByTable[table] = report.rows;
    insertedByTable[table] = report.inserted;
    skippedTotal += skippedChunks;
    sentTotal += sentChunks;
    print(
      `${MOVING_TABLE_LABELS[table]}: ${formatCount(report.rows)} rows in ${String(report.chunks)} chunk(s) — ` +
        `${String(sentChunks)} sent, ${String(skippedChunks)} skipped, ${formatCount(report.inserted)} inserted, ` +
        `${String(report.rowsPerSecond)} rows/s`
    );
  }

  // The destination is the committed-chunk record, so this line is a read, not a tally.
  print(
    `${SKIPPED_LINE_PREFIX}${String(skippedTotal)} committed chunk(s) — the destination already held them`
  );

  // The last chunk is in; the lexical index is the only thing left to rebuild.
  await api.batch(target.databaseId, [
    { sql: "INSERT INTO passages_fts(passages_fts) VALUES('rebuild')" },
  ]);
  await api.batch(target.databaseId, [
    { sql: "INSERT INTO passages_fts(passages_fts, rank) VALUES('integrity-check', 1)" },
  ]);
  print('passages_fts: rebuilt, integrity-check ok');

  return {
    tables,
    rows: rowsByTable,
    inserted: insertedByTable,
    skippedChunks: skippedTotal,
    sentChunks: sentTotal,
    fullTextRebuilt: true,
  };
}

/** Opens `bundleDir` through MOVE-011's reader and loads it, verifying it first. */
export async function importExport(
  bundleDir: string,
  target: ImportTarget,
  options: ImportOptions = {}
): Promise<ImportReport> {
  return importBundle(openBundle(bundleDir), target, options);
}

/**
 * Asks the destination whether this bundle is loaded.
 *
 * Every table's destination count is compared with the bundle manifest's own
 * `rows`, and `passages_fts` is integrity-checked. Nothing here counts what a load
 * sent: a stage is skippable only when the store it writes agrees.
 */
export async function verifyImported(
  bundle: BundleReader,
  target: ImportTarget,
  options: VerifyOptions = {}
): Promise<ImportVerification> {
  const api = options.api ?? createCfApi({ accountId: target.accountId });
  const tables: TableVerification[] = [];
  for (const table of IMPORT_TABLE_ORDER) {
    const declared = bundle.manifest.parts.find((part) => part.table === table);
    const expected = declared?.rows ?? bundle.count(table);
    const actual = await countRows(api, target.databaseId, table);
    tables.push({ table, expected, actual, matches: expected === actual });
  }

  let integrity = 'ok';
  try {
    await api.batch(target.databaseId, [
      { sql: "INSERT INTO passages_fts(passages_fts, rank) VALUES('integrity-check', 1)" },
    ]);
  } catch (error) {
    integrity = error instanceof Error ? error.message : String(error);
  }

  return { ok: tables.every((entry) => entry.matches) && integrity === 'ok', tables, integrity };
}

/** What `d1ImportStage` is given. */
export interface D1ImportStageOptions {
  /**
   * The destination to load. Omitted in the rehearsal: the stage then resolves the
   * environment the runner was given out of `packages/archive/wrangler.jsonc`, so a
   * `--env` is the only thing an operator names. A test owns its own throwaway stack
   * and passes it here rather than registering a name it never deployed.
   */
  readonly target?: ImportTarget;
}

/**
 * Stage 20 of the rehearsal: the load.
 *
 * `verify` is what makes a rerun cheap and what the gate reads: it compares the
 * destination with the bundle manifest, so a rerun on a loaded archive prints
 * `already complete — nothing changed` and a rerun after one deleted row loads only
 * that row.
 */
export function d1ImportStage(options: D1ImportStageOptions = {}): Stage {
  const resolveTarget = (context: StageContext): ImportTarget =>
    options.target ?? archiveTarget(context.env);
  return {
    name: D1_IMPORT_STAGE_NAME,
    order: D1_IMPORT_STAGE_ORDER,
    async run(context: StageContext): Promise<StageResult> {
      return importStageResult(await importBundle(context.bundle, resolveTarget(context)));
    },
    async verify(context: StageContext): Promise<boolean> {
      return (await verifyImported(context.bundle, resolveTarget(context))).ok;
    },
  };
}

/** The stage `stage-list.ts` registers. */
export const D1_IMPORT_STAGE: Stage = d1ImportStage();
