/**
 * MOVE-011 — the bundle: what a snapshot moves, and how each row looks.
 *
 * `MOVING_TABLES` and `LEFT_ON_OLD_SYSTEM` below are the ONLY statement of what
 * moves. MOVE-001's inventory, MOVE-005's export and MOVE-006's verdict import
 * them; no other module repeats the lists.
 *
 * The row shapes are copied column for column from
 * `packages/archive/migrations/0001_door_v1.sql`, read as data (this package
 * never imports archive code). Two deliberate departures from the D1 row:
 *
 * - `file_objects` rows carry the bundle-only fields `blob_path` (where the
 *   export put the bytes inside the bundle) and `sha256` (their digest), so the
 *   load stage can check the bytes it uploads against what the export read.
 * - `passages` rows carry no `embedding`. The archive keeps vectors in Vectorize,
 *   so the bundle moves text only and the load stage re-embeds.
 *
 * A part is one `<table>.jsonl` file of one JSON object per line, plus an entry
 * in `manifest.json` naming the part's row count and its sha256. `openBundle`
 * refuses a part whose bytes no longer match, naming the part.
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { z } from 'zod';

/** The bundle format this module reads and writes. */
export const BUNDLE_VERSION = 1;
/** The one file that names every part's row count and digest. */
export const MANIFEST_FILE = 'manifest.json';
/** Each part is one JSON object per line. */
export const PART_EXTENSION = '.jsonl';

/** The archive's content tables a snapshot moves. */
export const MOVING_TABLES = [
  'documents',
  'document_assets',
  'sources',
  'passages',
  'file_objects',
] as const;

export type MovingTable = (typeof MOVING_TABLES)[number];

/** The one sentence every table left behind carries. */
export const LEFT_ON_OLD_SYSTEM_REASON =
  'the new archive has no table for them yet; the old system keeps them and every snapshot holds a copy';

export interface LeftOnOldSystemEntry {
  /** The name the inventory prints. */
  readonly label: string;
  /** The old system's tables this snapshot does not move. */
  readonly tables: readonly string[];
  /** Why the tables stay where they are. */
  readonly reason: string;
}

/** What a snapshot deliberately does not move. Disjoint from `MOVING_TABLES`. */
export const LEFT_ON_OLD_SYSTEM: readonly LeftOnOldSystemEntry[] = [
  {
    label: 'chat history',
    tables: ['conversations', 'chat_messages'],
    reason: LEFT_ON_OLD_SYSTEM_REASON,
  },
  { label: 'citations', tables: ['citations'], reason: LEFT_ON_OLD_SYSTEM_REASON },
];

const nullableText = z.string().nullable();
const nullableInteger = z.number().int().nullable();
const nullableFlag = z.union([z.literal(0), z.literal(1)]).nullable();
const requiredText = z.string();
const chosen = <const T extends readonly [string, ...string[]]>(values: T) => z.enum(values);

/** `documents` — 0001_door_v1.sql:42-67, including the two provenance columns. */
export const DocumentRowSchema = z
  .object({
    id: requiredText,
    legacy_convex_id: nullableText,
    title: nullableText,
    content: nullableText,
    category: nullableText,
    file_path: nullableText,
    file_type: nullableText,
    status: chosen([
      'draft',
      'pending',
      'processing',
      'in_progress',
      'ready',
      'published',
      'failed',
      'archived',
    ]),
    date: nullableText,
    time: nullableText,
    research_type: nullableText,
    iterations: nullableInteger,
    is_public: nullableFlag,
    share_token: nullableText,
    source_run_id: nullableText,
    published_at: nullableText,
    publish_idempotency_key: nullableText,
    updated_at: nullableText,
    created_at: requiredText,
    writer_client_id: nullableText,
    last_editor_client_id: nullableText,
  })
  .strict();

/** `document_assets` — 0001_door_v1.sql:154-159. */
export const DocumentAssetRowSchema = z
  .object({
    document_id: requiredText,
    file_object_id: requiredText,
    created_at: requiredText,
  })
  .strict();

/** `sources` — 0001_door_v1.sql:82-99. */
export const SourceRowSchema = z
  .object({
    id: requiredText,
    legacy_convex_id: nullableText,
    source_kind: chosen(['self_sourced', 'web', 'document', 'subscription', 'import', 'other']),
    document_id: nullableText,
    content_hash: nullableText,
    title: nullableText,
    url: nullableText,
    metadata_json: nullableText,
    normalized_text: nullableText,
    retrieved_at: nullableText,
    source_domain: nullableText,
    provenance_group: nullableText,
    self_sourced: z.union([z.literal(0), z.literal(1)]),
    created_at: requiredText,
  })
  .strict();

/** `passages` — 0001_door_v1.sql:107-118. Text only: no `embedding` column. */
export const PassageRowSchema = z
  .object({
    id: requiredText,
    legacy_convex_id: nullableText,
    source_id: requiredText,
    document_id: nullableText,
    ordinal: nullableInteger,
    text: requiredText,
    token_count: nullableInteger,
    situating_header: nullableText,
    metadata_json: nullableText,
    created_at: requiredText,
  })
  .strict();

/**
 * `file_objects` — 0001_door_v1.sql:165-176, plus the two bundle-only fields the
 * bytes need: where the export wrote them (`blob_path`) and their digest.
 */
export const FileObjectRowSchema = z
  .object({
    id: requiredText,
    legacy_convex_id: nullableText,
    content_hash: requiredText,
    mime_type: nullableText,
    byte_size: nullableInteger,
    storage_path: nullableText,
    r2_key: nullableText,
    original_name: nullableText,
    metadata_json: nullableText,
    created_at: requiredText,
    blob_path: z.string().min(1),
    sha256: z.string().regex(/^[0-9a-f]{64}$/),
  })
  .strict();

/** One schema per moving table. `BUNDLE_SCHEMAS[table]` is that table's row. */
export const BUNDLE_SCHEMAS = {
  documents: DocumentRowSchema,
  document_assets: DocumentAssetRowSchema,
  sources: SourceRowSchema,
  passages: PassageRowSchema,
  file_objects: FileObjectRowSchema,
} as const;

export type BundleRow<T extends MovingTable> = z.infer<(typeof BUNDLE_SCHEMAS)[T]>;

/** Every moving table's rows, keyed by table. */
export type BundleTableRows = { readonly [T in MovingTable]: readonly unknown[] };

/** One part's entry in the manifest. */
export interface BundlePartManifest {
  readonly table: MovingTable;
  /** The part's file name inside the bundle directory. */
  readonly file: string;
  /** How many rows the part holds. */
  readonly rows: number;
  /** The sha256 hex of the part's exact bytes. */
  readonly sha256: string;
}

/** `manifest.json`: what a snapshot took, and every part's count and digest. */
export interface BundleManifest {
  readonly version: number;
  /** When the snapshot was taken, from the snapshot's own `taken_at`. */
  readonly taken_at: string;
  readonly parts: readonly BundlePartManifest[];
}

/** A bundle directory opened for reading, already verified against its manifest. */
export interface BundleReader {
  readonly dir: string;
  readonly manifest: BundleManifest;
  rows<T extends MovingTable>(table: T): readonly BundleRow<T>[];
  count(table: MovingTable): number;
}

/** What `writeBundle` is given: the snapshot's clock and every table's rows. */
export interface BundleSource {
  readonly taken_at: string;
  readonly rows: BundleTableRows;
}

const ROW_REQUIRED_MESSAGE = 'must be an object with the columns 0001_door_v1.sql declares';

/** The part's file name inside a bundle directory. */
export function partFile(table: MovingTable): string {
  return `${table}${PART_EXTENSION}`;
}

function sha256(bytes: Buffer): string {
  return createHash('sha256').update(bytes).digest('hex');
}

function schemaFor(table: MovingTable): z.ZodType {
  return BUNDLE_SCHEMAS[table] as z.ZodType;
}

/**
 * Writes one table's rows as a part and returns its manifest entry.
 *
 * Every row is validated against the table's schema first, so a column the
 * archive does not have — or a `passages` row carrying an `embedding` — is
 * refused here, naming the table and the row.
 */
export function writeBundlePart(
  dir: string,
  table: MovingTable,
  rows: readonly unknown[]
): BundlePartManifest {
  mkdirSync(dir, { recursive: true });
  const schema = schemaFor(table);
  const lines = rows.map((row, index) => {
    const parsed = schema.safeParse(row);
    if (!parsed.success) {
      throw new Error(
        `bundle part ${table} row ${String(index)} ${ROW_REQUIRED_MESSAGE}: ${parsed.error.message}`
      );
    }
    return JSON.stringify(parsed.data);
  });
  const body = lines.length === 0 ? '' : `${lines.join('\n')}\n`;
  const file = partFile(table);
  const bytes = Buffer.from(body, 'utf8');
  writeFileSync(path.join(dir, file), bytes);
  return { table, file, rows: lines.length, sha256: sha256(bytes) };
}

function tableOrder(table: MovingTable): number {
  return MOVING_TABLES.indexOf(table);
}

/**
 * Writes `manifest.json` through a temporary file and a rename, so a kill during
 * the write leaves the previous manifest whole.
 */
export function writeBundleManifest(dir: string, manifest: BundleManifest): BundleManifest {
  const parts = [...manifest.parts].sort(
    (left, right) => tableOrder(left.table) - tableOrder(right.table)
  );
  const written: BundleManifest = { version: manifest.version, taken_at: manifest.taken_at, parts };
  const body = `${JSON.stringify(written, null, 2)}\n`;
  const target = path.join(dir, MANIFEST_FILE);
  const temporary = `${target}.${String(process.pid)}.${Date.now()}.tmp`;
  writeFileSync(temporary, body, 'utf8');
  renameSync(temporary, target);
  return written;
}

/** Writes every moving table's part and the manifest that names them. */
export function writeBundle(dir: string, source: BundleSource): BundleManifest {
  const parts = MOVING_TABLES.map((table) => writeBundlePart(dir, table, source.rows[table]));
  return writeBundleManifest(dir, { version: BUNDLE_VERSION, taken_at: source.taken_at, parts });
}

function parseManifest(text: string, file: string): BundleManifest {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text) as unknown;
  } catch (error) {
    throw new Error(`${file} is not JSON: ${(error as Error).message}`);
  }
  const manifest = parsed as Partial<BundleManifest> | null;
  if (manifest === null || typeof manifest !== 'object') {
    throw new Error(`${file} holds no manifest object`);
  }
  if (typeof manifest.taken_at !== 'string' || manifest.taken_at === '') {
    throw new Error(`${file} names no taken_at`);
  }
  if (typeof manifest.version !== 'number') {
    throw new Error(`${file} names no version`);
  }
  if (!Array.isArray(manifest.parts)) {
    throw new Error(`${file} names no parts`);
  }
  const parts = (manifest.parts as readonly unknown[]).map((entry, index): BundlePartManifest => {
    const part = entry as Partial<BundlePartManifest> | null;
    if (part === null || typeof part !== 'object') {
      throw new Error(`${file} part ${String(index)} is not an object`);
    }
    if (!MOVING_TABLES.includes(part.table as MovingTable)) {
      throw new Error(
        `${file} part ${String(index)} names ${String(part.table)}, not a moving table`
      );
    }
    const table = part.table as MovingTable;
    if (typeof part.file !== 'string' || part.file === '') {
      throw new Error(`${file} part ${table} names no file`);
    }
    if (typeof part.rows !== 'number' || !Number.isInteger(part.rows) || part.rows < 0) {
      throw new Error(`${file} part ${table} names no row count`);
    }
    if (typeof part.sha256 !== 'string' || !/^[0-9a-f]{64}$/.test(part.sha256)) {
      throw new Error(`${file} part ${table} names no sha256`);
    }
    return { table, file: part.file, rows: part.rows, sha256: part.sha256 };
  });
  return { version: manifest.version, taken_at: manifest.taken_at, parts };
}

function parsePart(dir: string, part: BundlePartManifest): readonly unknown[] {
  const file = path.join(dir, part.file);
  if (!existsSync(file)) {
    throw new Error(`bundle part ${part.table} is missing: ${file}`);
  }
  const bytes = readFileSync(file);
  const actual = sha256(bytes);
  if (actual !== part.sha256) {
    throw new Error(
      `bundle part ${part.table} failed its sha256 check: ${file} holds ${actual}, the manifest names ${part.sha256}`
    );
  }
  const text = bytes.toString('utf8');
  const lines = text.split('\n').filter((line) => line.trim() !== '');
  if (lines.length !== part.rows) {
    throw new Error(
      `bundle part ${part.table} holds ${String(lines.length)} rows, the manifest names ${String(part.rows)}`
    );
  }
  const schema = schemaFor(part.table);
  return lines.map((line, index) => {
    let row: unknown;
    try {
      row = JSON.parse(line) as unknown;
    } catch (error) {
      throw new Error(
        `bundle part ${part.table} line ${String(index + 1)} is not JSON: ${(error as Error).message}`
      );
    }
    const parsed = schema.safeParse(row);
    if (!parsed.success) {
      throw new Error(
        `bundle part ${part.table} line ${String(index + 1)} ${ROW_REQUIRED_MESSAGE}: ${parsed.error.message}`
      );
    }
    return parsed.data;
  });
}

/**
 * Opens a bundle for reading, verifying it first.
 *
 * Every part is checked against its sha256 before any row is handed out, and the
 * manifest must name every moving table — an absent part is a refusal, not an
 * empty table. A part whose bytes differ is refused by name.
 */
export function openBundle(dir: string): BundleReader {
  const manifestFile = path.join(dir, MANIFEST_FILE);
  if (!existsSync(manifestFile)) {
    throw new Error(`bundle ${dir} holds no ${MANIFEST_FILE}`);
  }
  const manifest = parseManifest(readFileSync(manifestFile, 'utf8'), manifestFile);
  const rowsByTable = new Map<MovingTable, readonly unknown[]>();
  for (const table of MOVING_TABLES) {
    const part = manifest.parts.find((entry) => entry.table === table);
    if (part === undefined) {
      throw new Error(`bundle manifest names no ${table} part`);
    }
    rowsByTable.set(table, parsePart(dir, part));
  }
  for (const part of manifest.parts) {
    if (!MOVING_TABLES.includes(part.table)) {
      throw new Error(`bundle manifest names ${part.table}, which is not a moving table`);
    }
  }
  const rows = <T extends MovingTable>(table: T): readonly BundleRow<T>[] =>
    (rowsByTable.get(table) ?? []) as readonly BundleRow<T>[];
  return {
    dir,
    manifest,
    rows,
    count: (table) => rows(table).length,
  };
}
