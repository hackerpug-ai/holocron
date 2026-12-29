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
 * 2. **The committed-chunk record is the destination, row values included.** A
 *    rerun reads the import-owned columns out of D1 and compares them, value for
 *    value, against the bundle it was given: a chunk whose every row is present
 *    AND equal is skipped, the rest is sent, and the `skipped` line counts what
 *    the destination already held. A row whose key is the bundle's and whose body
 *    is not is a conflict, never a skip — a primary key and `count(*)` alone
 *    cannot tell two same-shaped bundles apart, which is exactly the edit this
 *    rule exists to catch. The loader never trusts its own send counter, so a lost
 *    chunk is a chunk it re-sends rather than a chunk it believes in. Every insert
 *    is `ON CONFLICT(id) DO NOTHING`, never `INSERT OR REPLACE`: a replace fires
 *    0003's `passages_vector_tombstone` trigger and writes a tombstone for a
 *    vector that was never retired.
 * 3. **A conflict is refused whole, before the first write.** ONE comparison of
 *    import-owned values, taken before any chunk is sent, decides verification,
 *    the preflight and the chunk skip. A destination that holds a different row
 *    under the bundle's own key — or a row the bundle does not name — ends the run
 *    before its first write, naming the table, the first key that differs and the
 *    one command that starts the destination over. The archive is never repaired
 *    in place: a rehearsal must not quietly load half of one bundle onto another.
 *    The one value a later stage owns is `file_objects.r2_key`, which
 *    `r2-upload.ts` sets to `files/<content_hash>` after a proven upload; that
 *    transition, for the same content hash, is the only difference allowed.
 * 4. **A row the archive cannot hold is refused whole, by name, before any send.**
 *    The row guard measures `document.content` in BYTES against `MAX_ROW_BYTES`,
 *    read out of `packages/archive/src/door/limits.ts` as data (this zone may not
 *    import that package's source). It runs over the whole bundle before the first
 *    chunk, so a refusal leaves the destination exactly as it was — 0 documents,
 *    not the first thirty-nine. Content is never truncated to fit.
 * 5. **An imported document names no writer.** `writer_client_id` and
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
import { fileObjectKey } from './r2-upload.ts';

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

/**
 * How many values one `SELECT` may bind.
 *
 * D1 caps a statement's bound parameters, so a comparison that asks about many
 * bundle keys at once pages them: the read is bounded by the cap, never by the
 * size of the bundle. Mirrors `MAX_BOUND_PARAMETERS` in
 * `packages/archive/src/door/tools/hybrid.ts`, which this zone may not import.
 */
export const D1_MAX_BOUND_PARAMS = 100;

/** The one column a later stage owns, and the prefix `r2-upload.ts` writes. */
const STAGE_MANAGED_COLUMN = 'r2_key';
/** A digest reaches the stage-managed comparison only in the shape BlobStore writes. */
const CONTENT_HASH = /^[0-9a-f]{64}$/;

/** The kinds of refusal a bundle can earn, so a caller never parses prose. */
export type ImportRefusalCode =
  | 'IMPORT_ROW_TOO_BIG'
  | 'IMPORT_CREATION_WRITER'
  | 'IMPORT_NO_LIMIT'
  | 'IMPORT_DESTINATION_DIVERGED'
  | 'IMPORT_DUPLICATE_KEY';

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

/**
 * The two D1 calls a load makes: one `batch` (one transaction) and one `rows`
 * query. Narrower than `CfApi` on purpose — the load never touches a bucket or an
 * index, so a caller (and a lane's local adapter) supplies only what is used.
 */
export type ImportApi = Pick<CfApi, 'batch' | 'rows'>;

/**
 * One table's destination, compared row by row against the bundle meant to be
 * its only content.
 *
 * This is the single comparison the loader shares between `verifyImported`, the
 * preflight and the chunk skip: a resumed chunk and a verified table are the same
 * question asked at two granularities.
 */
export interface TableComparison {
  readonly table: MovingTable;
  /** Rows the destination holds right now. */
  readonly total: number;
  /** Bundle rows the destination does not hold at all. */
  readonly missing: number;
  /** Bundle rows the destination holds under a key but with different values. */
  readonly diverged: number;
  /** Destination rows this bundle does not name. */
  readonly extra: number;
  /** A safe surrogate for the first diverged row (a key, never a body), or null. */
  readonly example: string | null;
  /** Bundle keys whose every import-owned value matches — what a chunk may skip on. */
  readonly identical: ReadonlySet<string>;
}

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
  readonly api?: ImportApi;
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
  /** True only when the counts AND every import-owned value agree. */
  readonly matches: boolean;
  /** Bundle rows the destination does not hold at all. */
  readonly missing: number;
  /** Bundle rows the destination holds under a key but with different values. */
  readonly diverged: number;
  /** Destination rows this bundle does not name. */
  readonly extra: number;
  /** A safe surrogate for the first diverged row, or null. */
  readonly example: string | null;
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
  readonly api?: ImportApi;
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

/** A key as a person reads it back: `documents id=…`, never a body. */
function describeKey(table: MovingTable, key: string): string {
  const parts = key.split('\u0000');
  const named = KEY_COLUMNS[table]
    .map((column, index) => `${column}=${parts[index] ?? ''}`)
    .join(', ');
  return `${table} ${named}`;
}

/**
 * The bundle's rows, one per key — or a refusal naming the first repeated key.
 *
 * A repeated key makes a bundle unimportable: `INSERT … ON CONFLICT DO NOTHING`
 * would silently keep one of the two rows, and a comparison that walked the raw
 * lines would either keep only the last row in a map or ask about the same key on
 * two pages and count the one stored row twice — hiding a destination row the
 * bundle does not name. The check runs over every table before the first
 * comparison or write, so a duplicate on an EMPTY target is refused just as
 * loudly as one on a populated archive.
 */
function distinctBundleRows(table: MovingTable, rows: readonly unknown[]): readonly unknown[] {
  const seen = new Set<string>();
  const distinct: unknown[] = [];
  for (const row of rows) {
    const key = rowKey(table, row);
    if (seen.has(key)) {
      throw new ImportRefusal(
        `the bundle's ${table} part repeats ${describeKey(table, key)}, so it cannot be loaded: ` +
          'one of the two rows would be dropped and the other could hide a row the destination holds. ' +
          'Write the bundle again from one snapshot, then import it.',
        'IMPORT_DUPLICATE_KEY'
      );
    }
    seen.add(key);
    distinct.push(row);
  }
  return distinct;
}

/**
 * One stored value, read under the import contract, or null when the value is
 * not one the contract supports.
 *
 * The loader binds `values[column] ?? null`, so a column that is absent and a
 * column that is null are the same value here, and D1's INTEGER 0/1 is the same
 * value as a bundle's `false`/`true`. Text stays text: a numeric string is not a
 * number, which is what keeps a stored encoding from passing for a bound one.
 *
 * Everything else is NOT coerced. A SQLite BLOB arrives as a `Uint8Array`, and
 * `String(Uint8Array.from([65, 66]))` is `"65,66"` — the same text a document
 * whose body literally reads `65,66` holds. Stringifying it would report a
 * wrong-typed row as the bundle's own, so an unsupported stored (or bundle) type
 * answers null and the row is a divergence, never a match.
 */
function canonicalValue(value: unknown): string | null {
  if (value === null || value === undefined) return 'null';
  if (typeof value === 'boolean') return value ? 'int:1' : 'int:0';
  if (typeof value === 'bigint') return `int:${value.toString()}`;
  if (typeof value === 'number') {
    return Number.isInteger(value) ? `int:${String(value)}` : `num:${String(value)}`;
  }
  if (typeof value === 'string') return `text:${value}`;
  return null;
}

/**
 * `file_objects.r2_key` is written by stage 30 after a proven upload, so the
 * destination may hold `files/<content_hash>` where the bundle holds null. That
 * one transition, for the row's own content hash, is the only difference the
 * load allows; any other key would name a different object's bytes.
 */
function stageManagedR2KeyMatches(
  bundleRow: Record<string, unknown>,
  storedRow: Record<string, unknown>
): boolean {
  const carried = bundleRow.r2_key ?? null;
  const held = storedRow.r2_key ?? null;
  if (carried === held) return true;
  if (carried !== null) return false;
  const hash = bundleRow.content_hash;
  if (typeof hash !== 'string' || !CONTENT_HASH.test(hash)) return false;
  return held === fileObjectKey(hash);
}

/** True when the destination row is the bundle row, value for value. */
function storedRowIsTheBundleRow(
  table: MovingTable,
  bundleRow: Record<string, unknown>,
  storedRow: Record<string, unknown>
): boolean {
  for (const column of INSERT_COLUMNS[table]) {
    if (column === STAGE_MANAGED_COLUMN && table === 'file_objects') {
      if (!stageManagedR2KeyMatches(bundleRow, storedRow)) return false;
      continue;
    }
    const stored = canonicalValue(storedRow[column]);
    const carried = canonicalValue(bundleRow[column]);
    // `null` here means a type this contract cannot encode (a BLOB, an object):
    // it is never equal to anything, including another unsupported value.
    if (stored === null || carried === null || stored !== carried) return false;
  }
  return true;
}

/**
 * Compares one table's destination against the bundle it is meant to hold.
 *
 * Only the bundle's own keys are asked about, so the read is bounded by the
 * bundle — paged under D1's bound-parameter cap — and never by however much the
 * destination holds. `extra` is what the destination holds beyond those keys.
 */
async function compareTable(
  api: ImportApi,
  databaseId: string,
  table: MovingTable,
  rows: readonly unknown[]
): Promise<TableComparison> {
  // Distinct keys only: one page asks about one key once, so a stored row can
  // never be counted twice and a repeated bundle line is refused, not collapsed.
  const distinct = distinctBundleRows(table, rows);
  const total = await countRows(api, databaseId, table);
  const identical = new Set<string>();
  if (total === 0 || distinct.length === 0) {
    return {
      table,
      total,
      missing: distinct.length,
      diverged: 0,
      extra: total,
      example: null,
      identical,
    };
  }

  const keys = KEY_COLUMNS[table];
  const columns = INSERT_COLUMNS[table];
  const pageRows = Math.max(1, Math.floor(D1_MAX_BOUND_PARAMS / keys.length));
  const byKey = new Map<string, Record<string, unknown>>();
  for (const row of distinct) byKey.set(rowKey(table, row), row as Record<string, unknown>);

  let found = 0;
  let diverged = 0;
  let example: string | null = null;

  for (let index = 0; index < distinct.length; index += pageRows) {
    const page = distinct.slice(index, index + pageRows) as Record<string, unknown>[];
    // A full single-key page can bind 100 values, but 100 OR terms exceed
    // D1's expression depth. Composite pages already fit under both limits.
    const where =
      keys.length === 1
        ? `${keys[0]} IN (${page.map(() => '?').join(', ')})`
        : page.map(() => `(${keys.map((column) => `${column} = ?`).join(' AND ')})`).join(' OR ');
    const params: unknown[] = [];
    for (const row of page) for (const column of keys) params.push(row[column] ?? null);
    const stored = await api.rows<Record<string, unknown>>(
      databaseId,
      `SELECT ${columns.join(', ')} FROM ${table} WHERE ${where}`,
      params
    );
    for (const row of stored) {
      const key = rowKey(table, row);
      const bundleRow = byKey.get(key);
      if (bundleRow === undefined) continue;
      found += 1;
      if (storedRowIsTheBundleRow(table, bundleRow, row)) {
        identical.add(key);
      } else {
        diverged += 1;
        if (example === null) example = describeKey(table, key);
      }
    }
  }

  return {
    table,
    total,
    missing: byKey.size - found,
    diverged,
    extra: Math.max(0, total - found),
    example,
    identical,
  };
}

/** `count(*)` on one table, through the same bound-parameter client. */
async function countRows(api: ImportApi, databaseId: string, table: string): Promise<number> {
  const rows = await api.rows<{ n: number }>(databaseId, `SELECT count(*) AS n FROM ${table}`);
  return Number(rows[0]?.n ?? -1);
}

/**
 * The refusal a destination earns when it holds a row that is not the bundle's.
 *
 * The archive is never repaired here — nothing is deleted, updated or reset — so
 * the message names the table, the first key that differs and the one command
 * that starts the destination over. Bodies, tokens and bound SQL never appear.
 */
function destinationDiverged(table: MovingTable, comparison: TableComparison): ImportRefusal {
  const reasons: string[] = [];
  if (comparison.diverged > 0) {
    reasons.push(`${formatCount(comparison.diverged)} row(s) are not this bundle's`);
  }
  if (comparison.extra > 0) {
    reasons.push(`${formatCount(comparison.extra)} row(s) this bundle does not carry`);
  }
  const example = comparison.example === null ? '' : ` (first: ${comparison.example})`;
  return new ImportRefusal(
    `the destination's ${table} table holds ${reasons.join(' and ')}${example}, so this bundle ` +
      'cannot resume into it and nothing was written. Reset the rehearsal archive with ' +
      '`holo migrate reset --env <env>`, then import this bundle again.',
    'IMPORT_DESTINATION_DIVERGED'
  );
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
 * The caller must be the only writer to the import-owned values from verification
 * through the last committed chunk. D1 commits each chunk separately; preflight
 * is not a lock. In particular, a concurrent edit or import can invalidate a
 * previously identical row. A preflight refusal writes nothing.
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

  // A repeated bundle key is refused over the whole bundle before the destination
  // is read, let alone written — the same boundary on an empty target — so no
  // later comparison ever sees two rows under one key.
  const bundleRows = {} as Record<MovingTable, readonly unknown[]>;
  for (const table of IMPORT_TABLE_ORDER) {
    bundleRows[table] = distinctBundleRows(table, bundle.rows(table));
  }

  // One comparison of import-owned values, taken before any chunk is sent. It
  // decides verification, the preflight and the chunk skip, so a same-key
  // divergent row cannot read as committed at any of the three.
  const comparisons = {} as Record<MovingTable, TableComparison>;
  for (const table of IMPORT_TABLE_ORDER) {
    const comparison = await compareTable(api, target.databaseId, table, bundleRows[table] ?? []);
    if (comparison.diverged > 0 || comparison.extra > 0) {
      throw destinationDiverged(table, comparison);
    }
    comparisons[table] = comparison;
  }

  const tables: TableImportReport[] = [];
  const rowsByTable = {} as Record<MovingTable, number>;
  const insertedByTable = {} as Record<MovingTable, number>;
  let skippedTotal = 0;
  let sentTotal = 0;

  for (const table of IMPORT_TABLE_ORDER) {
    const rows = bundleRows[table] ?? [];
    const comparison = comparisons[table];
    const chunks = planChunks(table, rows, chunkBytes);
    const presentBefore = comparison.total;
    const startedAt = now();

    let skippedChunks = 0;
    let sentChunks = 0;
    for (const chunk of chunks) {
      if (chunk.every((row) => comparison.identical.has(rowKey(table, row)))) {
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
 * `rows`, and then every bundle row is compared with the destination's stored
 * values through the same comparison the load's preflight and chunk skip use —
 * so equal counts over a different body answer "no". `passages_fts` is
 * integrity-checked as well. Nothing here counts what a load sent: a stage is
 * skippable only when the store it writes agrees, value for value.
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
    const comparison = await compareTable(api, target.databaseId, table, bundle.rows(table));
    tables.push({
      table,
      expected,
      actual: comparison.total,
      matches:
        expected === comparison.total &&
        comparison.missing === 0 &&
        comparison.diverged === 0 &&
        comparison.extra === 0,
      missing: comparison.missing,
      diverged: comparison.diverged,
      extra: comparison.extra,
      example: comparison.example,
    });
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
  /**
   * The D1 client both halves of the stage use. Omitted in the rehearsal, where the
   * stage creates one for the target's account; a lane that owns a local D1 passes
   * the same `batch`/`rows` pair the load itself would use, so `verify` reads the
   * destination the `run` wrote.
   */
  readonly api?: ImportApi;
}

/**
 * Stage 20 of the rehearsal: the load. Run only with exclusive write access to
 * import-owned values for the entire verify/run operation (see importBundle).
 *
 * `verify` is what makes a rerun cheap and what the gate reads: it compares the
 * destination with the bundle manifest, so a rerun on a loaded archive prints
 * `already complete — nothing changed` and a rerun after one deleted row loads only
 * that row.
 */
export function d1ImportStage(options: D1ImportStageOptions = {}): Stage {
  const resolveTarget = (context: StageContext): ImportTarget =>
    options.target ?? archiveTarget(context.env);
  const apiOptions: VerifyOptions = options.api === undefined ? {} : { api: options.api };
  return {
    name: D1_IMPORT_STAGE_NAME,
    order: D1_IMPORT_STAGE_ORDER,
    async run(context: StageContext): Promise<StageResult> {
      return importStageResult(
        await importBundle(context.bundle, resolveTarget(context), apiOptions)
      );
    },
    async verify(context: StageContext): Promise<boolean> {
      return (await verifyImported(context.bundle, resolveTarget(context), apiOptions)).ok;
    },
  };
}

/** The stage `stage-list.ts` registers. */
export const D1_IMPORT_STAGE: Stage = d1ImportStage();
