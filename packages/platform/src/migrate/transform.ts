/**
 * MOVE-005 — the Postgres → archive dialect transform.
 *
 * `packages/archive/migrations/0001_door_v1.sql` states the one rule this module
 * applies, column by column:
 *
 * - uuid and timestamptz become TEXT (ids are UUID strings, timestamps are
 *   ISO-8601 UTC such as `2026-11-02T00:00:00.000Z`);
 * - jsonb becomes TEXT holding JSON text;
 * - boolean becomes INTEGER 0 or 1, because D1 returns it that way;
 * - `vector` and `tsvector` are dropped: passage vectors live in Vectorize and
 *   the archive's search index is FTS5 over the passage text.
 *
 * Two columns are not a dialect change at all, and this module is the only place
 * allowed to decide them (00-planning-defaults.md, Authority):
 *
 * - `writer_client_id` and `last_editor_client_id` are null on every exported
 *   document. A document born before the split has no writer, and the import is
 *   not its author, so nothing here can ever fill them.
 * - `share_token` and `is_public` are the old system's own values, carried byte
 *   for byte (CAP-SHAR-01). Nothing here mints a token or shares a document.
 *
 * Every function BUILDS its row column by column: there is no spread of the
 * source row, so a column the archive does not have — `embedding`,
 * `search_vector`, a renamed field — cannot reach a bundle part by accident. The
 * bundle's own `.strict()` schema refuses one anyway, naming the table and the
 * row. A value this module cannot represent (a status outside the archive's
 * eight, a timestamp that is not a timestamp) is refused with the same words,
 * never coerced into something plausible.
 */
import { documentStatusValues, sourceKindValues } from '../db/enums.ts';
import type { BundleRow } from './bundle.ts';
import type { SourceRow } from './source.ts';

/** `0` or `1`: the archive's boolean, as D1 hands it back. */
export type ArchiveFlag = 0 | 1;

/** Where a file object's bytes went inside the bundle, and what they digest to. */
export interface BlobPlacement {
  /** The path inside the bundle, POSIX separators: `blobs/<aa>/<bb>/<sha256>`. */
  readonly blob_path: string;
  /** The sha256 hex of the bytes this transform's row describes. */
  readonly sha256: string;
}

/** The one sentence a value the archive cannot hold is refused with. */
function unrepresentable(where: string, value: unknown, expected: string): never {
  throw new Error(`${where} is ${JSON.stringify(value) ?? 'undefined'}, not ${expected}`);
}

/** A nullable text column: `null` stays `null`, everything else becomes its text. */
function text(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  return typeof value === 'string' ? value : String(value);
}

/** A text column the archive requires: an absent one is refused, never blanked. */
function requiredText(value: unknown, where: string): string {
  if (value === null || value === undefined) {
    throw new Error(`${where} is required and the source row holds none`);
  }
  return typeof value === 'string' ? value : String(value);
}

/** A nullable integer column. */
function integer(value: unknown, where: string): number | null {
  if (value === null || value === undefined) return null;
  const parsed = typeof value === 'number' ? value : Number(value);
  if (!Number.isInteger(parsed)) unrepresentable(where, value, 'an integer');
  return parsed;
}

/** A nullable boolean column, as the archive's 0/1. */
function flag(value: unknown, where: string): ArchiveFlag | null {
  if (value === null || value === undefined) return null;
  return requiredFlag(value, where);
}

/** A boolean column the archive requires. */
function requiredFlag(value: unknown, where: string): ArchiveFlag {
  if (value === true || value === 1 || value === '1' || value === 't' || value === 'true') return 1;
  if (value === false || value === 0 || value === '0' || value === 'f' || value === 'false')
    return 0;
  return unrepresentable(where, value, 'a boolean');
}

/**
 * A nullable timestamptz column, as the archive's ISO-8601 UTC text.
 *
 * The source renders a timestamptz as `2026-11-02T00:00:00+00:00`; the archive
 * wants `2026-11-02T00:00:00.000Z`. Both name the same instant, and `toISOString`
 * is the one conversion that keeps it.
 */
function iso(value: unknown, where: string): string | null {
  if (value === null || value === undefined) return null;
  return requiredIso(value, where);
}

/** A timestamptz column the archive requires. */
function requiredIso(value: unknown, where: string): string {
  if (value === null || value === undefined) {
    throw new Error(`${where} is required and the source row holds none`);
  }
  const parsed = value instanceof Date ? value : new Date(String(value));
  if (Number.isNaN(parsed.getTime())) unrepresentable(where, value, 'a timestamp');
  return parsed.toISOString();
}

/** A nullable jsonb column, as the archive's JSON text. */
function jsonText(value: unknown, where: string): string | null {
  if (value === null || value === undefined) return null;
  if (typeof value === 'string') {
    // Postgres renders jsonb through `to_json`, so a string here is already JSON
    // text — unless it is not JSON at all, which is a source the archive cannot hold.
    try {
      JSON.parse(value);
    } catch {
      return unrepresentable(where, value, 'JSON');
    }
    return value;
  }
  return JSON.stringify(value);
}

/** One value out of a CHECK list, named when it is not in it. */
function oneOf<const T extends readonly string[]>(
  allowed: T,
  value: unknown,
  where: string
): T[number] {
  const present = requiredText(value, where);
  if (!(allowed as readonly string[]).includes(present)) {
    throw new Error(
      `${where} is '${present}', which is not one of the archive's values: ${allowed.join(', ')}`
    );
  }
  return present as T[number];
}

/**
 * `documents` → the archive's `documents` row.
 *
 * The two provenance columns are the archive's own: a pre-split document has no
 * creation writer, so both are null here by construction — never the importer's
 * client, never the last editor of the old system's copy.
 */
export function toArchiveDocument(row: SourceRow): BundleRow<'documents'> {
  return {
    id: requiredText(row.id, 'documents.id'),
    legacy_convex_id: text(row.legacy_convex_id),
    title: text(row.title),
    content: text(row.content),
    category: text(row.category),
    file_path: text(row.file_path),
    file_type: text(row.file_type),
    status: oneOf(documentStatusValues, row.status, 'documents.status'),
    date: text(row.date),
    time: text(row.time),
    research_type: text(row.research_type),
    iterations: integer(row.iterations, 'documents.iterations'),
    is_public: flag(row.is_public, 'documents.is_public'),
    // CAP-SHAR-01: the link is the old system's, carried unchanged.
    share_token: text(row.share_token),
    source_run_id: text(row.source_run_id),
    published_at: iso(row.published_at, 'documents.published_at'),
    publish_idempotency_key: text(row.publish_idempotency_key),
    updated_at: iso(row.updated_at, 'documents.updated_at'),
    created_at: requiredIso(row.created_at, 'documents.created_at'),
    // Authority: a document born before the split has no writer, and the import
    // is not its author. These two are assigned by the archive, never by a copy.
    writer_client_id: null,
    last_editor_client_id: null,
  };
}

/** `document_assets` → the archive's join row. */
export function toArchiveDocumentAsset(row: SourceRow): BundleRow<'document_assets'> {
  return {
    document_id: requiredText(row.document_id, 'document_assets.document_id'),
    file_object_id: requiredText(row.file_object_id, 'document_assets.file_object_id'),
    created_at: requiredIso(row.created_at, 'document_assets.created_at'),
  };
}

/** `sources` → the archive's `sources` row. `search_vector` is dropped. */
export function toArchiveSource(row: SourceRow): BundleRow<'sources'> {
  return {
    id: requiredText(row.id, 'sources.id'),
    legacy_convex_id: text(row.legacy_convex_id),
    source_kind: oneOf(sourceKindValues, row.source_kind, 'sources.source_kind'),
    document_id: text(row.document_id),
    content_hash: text(row.content_hash),
    title: text(row.title),
    url: text(row.url),
    metadata_json: jsonText(row.metadata_json, 'sources.metadata_json'),
    normalized_text: text(row.normalized_text),
    retrieved_at: iso(row.retrieved_at, 'sources.retrieved_at'),
    source_domain: text(row.source_domain),
    provenance_group: text(row.provenance_group),
    self_sourced: requiredFlag(row.self_sourced, 'sources.self_sourced'),
    created_at: requiredIso(row.created_at, 'sources.created_at'),
  };
}

/**
 * `passages` → the archive's `passages` row.
 *
 * Text only: the archive has no `embedding` and no `search_vector` column, and
 * the load stage re-embeds every passage into Vectorize.
 */
export function toArchivePassage(row: SourceRow): BundleRow<'passages'> {
  return {
    id: requiredText(row.id, 'passages.id'),
    legacy_convex_id: text(row.legacy_convex_id),
    source_id: requiredText(row.source_id, 'passages.source_id'),
    document_id: text(row.document_id),
    ordinal: integer(row.ordinal, 'passages.ordinal'),
    text: requiredText(row.text, 'passages.text'),
    token_count: integer(row.token_count, 'passages.token_count'),
    situating_header: text(row.situating_header),
    metadata_json: jsonText(row.metadata_json, 'passages.metadata_json'),
    created_at: requiredIso(row.created_at, 'passages.created_at'),
  };
}

/**
 * `file_objects` → the archive's `file_objects` row, plus where the bytes went.
 *
 * `r2_key` is the archive's own column and the old system has no counterpart, so
 * it stays null: the upload stage names the object when it puts the bytes in the
 * bucket. `blob_path` and `sha256` are the bundle's promise that the bytes beside
 * this row are the ones the old system held.
 */
export function toArchiveFileObject(
  row: SourceRow,
  placement: BlobPlacement
): BundleRow<'file_objects'> {
  return {
    id: requiredText(row.id, 'file_objects.id'),
    legacy_convex_id: text(row.legacy_convex_id),
    content_hash: requiredText(row.content_hash, 'file_objects.content_hash'),
    mime_type: text(row.mime_type),
    byte_size: integer(row.byte_size, 'file_objects.byte_size'),
    storage_path: text(row.storage_path),
    r2_key: null,
    original_name: text(row.original_name),
    metadata_json: jsonText(row.metadata_json, 'file_objects.metadata_json'),
    created_at: requiredIso(row.created_at, 'file_objects.created_at'),
    blob_path: placement.blob_path,
    sha256: placement.sha256,
  };
}
