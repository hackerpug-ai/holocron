/**
 * MOVE-005 — `holo migrate export`: a snapshot's restored cluster → the bundle.
 *
 * The export reads the moving tables through MOVE-010's read-only reader (a
 * session Postgres itself will not let write), transforms each row with
 * `transform.ts`, copies every file object's bytes beside its row, and writes
 * MOVE-011's bundle: one JSONL part per table plus a `manifest.json` naming each
 * part's row count and sha256.
 *
 * Three rules this module is the only place for:
 *
 * - What moves is `MOVING_TABLES` and nothing else. Chat history and citations
 *   stay in the snapshot (owner question 6), and the export cannot add a part
 *   even by mistake: `writeBundle` writes exactly those five.
 * - No document reaches the bundle with a creation writer, and no share token is
 *   minted. `0 of <n> documents` in the printed line is counted from the rows
 *   that were written, not asserted; a nonzero count refuses the run instead of
 *   printing a number that is wrong.
 * - A `--since` / `--until` window narrows every table on the column that says
 *   when that table's row changed: `created_at` for the four append-only tables,
 *   `updated_at` for `documents`, which is mutated in place. MOVE-008 can then
 *   replay exactly the rows the old system wrote in a window.
 *
 * The export is also stage 10 of the rehearsal (`EXPORT_STAGE`), and its `verify`
 * is what makes a rerun cheap: the bundle is reopened and every part's sha256 is
 * checked against the manifest, then the part counts are compared with the
 * snapshot's own. A bundle that fails either is rebuilt, never skipped.
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import {
  type BundleManifest,
  type BundleReader,
  type BundleRow,
  MANIFEST_FILE,
  MOVING_TABLES,
  type MovingTable,
  openBundle,
  writeBundle,
} from './bundle.ts';
import type { ClusterStopReceipt } from './local-cluster.ts';
import {
  readSnapshotManifest,
  SNAPSHOT_MANIFEST_FILE,
  type SnapshotManifest,
  snapshotBlobPath,
  snapshotPaths,
} from './snapshot-layout.ts';
import {
  MIGRATE_EXIT,
  MigrateError,
  type MigrateSource,
  type OpenSourceOptions,
  openSource,
  type SourceClusterLifecycleListener,
} from './source.ts';
import type { Stage, StageContext, StageResult } from './stages.ts';
import {
  type BlobPlacement,
  toArchiveDocument,
  toArchiveDocumentAsset,
  toArchiveFileObject,
  toArchivePassage,
  toArchiveSource,
} from './transform.ts';

/** The name a moving table prints under, in the rehearsal's own vocabulary. */
export const MOVING_TABLE_LABELS: Readonly<Record<MovingTable, string>> = {
  documents: 'documents',
  document_assets: 'attachments',
  sources: 'sources',
  passages: 'passages',
  file_objects: 'file objects',
};

/** The bundle's own byte directory: what the upload stage reads. */
export const BUNDLE_BLOBS_DIR = 'blobs';

/**
 * The column a `--since` / `--until` window compares, per table.
 *
 * `document_assets`, `sources`, `passages` and `file_objects` are append-only:
 * the instant a row entered the table is the instant it changed, so
 * `created_at` is the window column. `documents` is not — it is mutated in
 * place, and `0048_documents_updated_at.sql`'s `documents_touch_updated_at`
 * trigger bumps `updated_at` on every UPDATE. Windowed on `created_at`, a
 * document edited inside the window would be missing while every passage
 * chunked from it came back, and the replay would recreate an orphan passage
 * whose document the copy never carried.
 */
const WINDOW_COLUMNS: Readonly<Record<MovingTable, string>> = {
  documents: 'updated_at',
  document_assets: 'created_at',
  sources: 'created_at',
  passages: 'created_at',
  file_objects: 'created_at',
};

/**
 * Each table's columns, written out.
 *
 * `select *` never appears here on purpose: `documents.search_vector`,
 * `sources.search_vector` and `passages.embedding` are the columns the archive
 * drops, and a column this file does not name cannot cross the wire at all.
 */
const SELECTS: Readonly<Record<MovingTable, string>> = {
  documents: `select id::text as id, legacy_convex_id, title, content, category,
                     file_path, file_type, status, date, time, research_type, iterations,
                     is_public, share_token, source_run_id::text as source_run_id,
                     published_at, publish_idempotency_key, updated_at, created_at
                from documents`,
  document_assets: `select document_id, file_object_id, created_at
                      from document_assets`,
  sources: `select id::text as id, legacy_convex_id, source_kind, document_id, content_hash,
                   title, url, metadata_json, normalized_text, retrieved_at, source_domain,
                   provenance_group, self_sourced, created_at
              from sources`,
  passages: `select id::text as id, legacy_convex_id, source_id, document_id, ordinal, text,
                    token_count, situating_header, metadata_json, created_at
               from passages`,
  file_objects: `select id::text as id, legacy_convex_id, content_hash, mime_type, byte_size,
                        storage_path, original_name, metadata_json, created_at
                   from file_objects`,
};

/** Each table's tie-break, so two exports of one snapshot write identical bytes. */
const ORDERS: Readonly<Record<MovingTable, string>> = {
  documents: 'order by created_at, id',
  document_assets: 'order by created_at, document_id, file_object_id',
  sources: 'order by created_at, id',
  passages: 'order by created_at, id',
  file_objects: 'order by created_at, id',
};

/** How `--json` spells a table's count. */
const JSON_KEYS: Readonly<Record<MovingTable, string>> = {
  documents: 'documents',
  document_assets: 'attachments',
  sources: 'sources',
  passages: 'passages',
  file_objects: 'file_objects',
};

/** A row window: `--since` inclusive, `--until` exclusive. */
export interface RowWindow {
  readonly since?: string;
  readonly until?: string;
}

/** What one export produced. */
export interface ExportReport {
  /** The snapshot root, absolute. */
  readonly snapshotDir: string;
  /** The bundle directory the rows went to, absolute. */
  readonly bundleDir: string;
  /** The snapshot's own clock, which the bundle manifest repeats. */
  readonly takenAt: string;
  /** Each moving table's row count, as written. */
  readonly counts: Readonly<Record<MovingTable, number>>;
  /** Documents whose `writer_client_id` or `last_editor_client_id` is not null. */
  readonly creationWriterDocuments: number;
  /** The bundle manifest exactly as written. */
  readonly manifest: BundleManifest;
  /** Checked shutdown receipt when exporting from a snapshot-owned cluster. */
  readonly clusterStopReceipt?: ClusterStopReceipt | null;
}

/** What `exportSnapshot` is given. */
export interface ExportOptions extends RowWindow {
  /** The snapshot directory to read. */
  readonly snapshotDir: string;
  /**
   * Where the parts go; `<snapshot>/bundle` when absent.
   *
   * A caller that wants its window written somewhere else — MOVE-008's catch-up
   * copy is one — points this at its own directory rather than building a
   * snapshot-shaped view of the snapshot whose only difference is `bundle`.
   */
  readonly bundleDir?: string;
  /** Where a caller's per-table lines go; a stage prints nothing of its own. */
  readonly print?: (line: string) => void;
  /** Optional lifecycle observer receiving checked cluster start/stop receipts. */
  readonly onClusterLifecycle?: SourceClusterLifecycleListener;
  /** Optional source opener override for inert unit tests. */
  readonly openSource?: (spec: string, options?: OpenSourceOptions) => Promise<MigrateSource>;
}

/** `1234567` → `1,234,567`, the one thousands separator every migrate line uses. */
export function formatCount(value: number): string {
  return value.toLocaleString('en-US');
}

/**
 * A window bound reaches SQL only as a validated ISO-8601 literal.
 *
 * The reader takes a statement, not parameters, so the bound is refused unless it
 * matches an ISO-8601 shape first — which is also what keeps a quote out of it.
 */
function windowLiteral(value: string, flag: string): string {
  const shape =
    /^\d{4}-\d{2}-\d{2}(?:[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?)?$/;
  if (!shape.test(value) || Number.isNaN(new Date(value).getTime())) {
    throw new MigrateError(
      `holo migrate export: ${flag} '${value}' is not an ISO-8601 timestamp`,
      MIGRATE_EXIT.refused
    );
  }
  return `'${value}'`;
}

/** One table's statement, narrowed to the window when the operator named one. */
function statementFor(table: MovingTable, window: RowWindow): string {
  const column = WINDOW_COLUMNS[table];
  const clauses: string[] = [];
  if (window.since !== undefined) {
    clauses.push(`${column} >= ${windowLiteral(window.since, '--since')}`);
  }
  if (window.until !== undefined) {
    clauses.push(`${column} < ${windowLiteral(window.until, '--until')}`);
  }
  const where = clauses.length === 0 ? '' : ` where ${clauses.join(' and ')}`;
  return `${SELECTS[table]}${where} ${ORDERS[table]}`;
}

/** The digest of the bytes a file object's row points at. */
function sha256(bytes: Buffer): string {
  return createHash('sha256').update(bytes).digest('hex');
}

/**
 * Copy one file object's bytes into the bundle and say where they went.
 *
 * The bytes come from the snapshot's own content-addressed store. A row whose
 * bytes are absent is refused by name: a bundle that names a digest for bytes it
 * does not hold would make the upload stage upload nothing and call it uploaded.
 */
function placeBlob(
  snapshotDir: string,
  bundleDir: string,
  row: Record<string, unknown>
): BlobPlacement {
  const id = String(row.id);
  const contentHash = row.content_hash;
  if (typeof contentHash !== 'string' || contentHash === '') {
    throw new MigrateError(
      `holo migrate export: file object ${id} names no content_hash, so its bytes cannot be found`,
      MIGRATE_EXIT.notDone
    );
  }
  const from = snapshotBlobPath(snapshotDir, contentHash);
  if (!existsSync(from)) {
    throw new MigrateError(
      `holo migrate export: file object ${id} (content hash ${contentHash}) has no bytes at ${from}`,
      MIGRATE_EXIT.notDone
    );
  }
  const bytes = readFileSync(from);
  const digest = sha256(bytes);
  const relative = path.posix.join(
    BUNDLE_BLOBS_DIR,
    digest.slice(0, 2),
    digest.slice(2, 4),
    digest
  );
  const to = path.join(bundleDir, relative);
  mkdirSync(path.dirname(to), { recursive: true });
  writeFileSync(to, bytes);
  return { blob_path: relative, sha256: digest };
}

/** Every table's rows, transformed, once one export has read them. */
function transformedRows(
  table: MovingTable,
  rows: readonly Record<string, unknown>[],
  placements: readonly BlobPlacement[]
): readonly unknown[] {
  switch (table) {
    case 'documents':
      return rows.map(toArchiveDocument);
    case 'document_assets':
      return rows.map(toArchiveDocumentAsset);
    case 'sources':
      return rows.map(toArchiveSource);
    case 'passages':
      return rows.map(toArchivePassage);
    case 'file_objects':
      return rows.map((row, index) => {
        const placement = placements[index];
        if (placement === undefined) {
          throw new Error(`file_objects row ${String(index)} has no placement`);
        }
        return toArchiveFileObject(row, placement);
      });
  }
}

/**
 * Read one snapshot and write its bundle.
 *
 * The cluster is started and stopped around the read by MOVE-010's reader; a throw
 * anywhere still stops it.
 */
export async function exportSnapshot(options: ExportOptions): Promise<ExportReport> {
  const paths = snapshotPaths(options.snapshotDir);
  if (!existsSync(paths.manifest)) {
    throw new MigrateError(
      `holo migrate export: ${paths.root} holds no ${SNAPSHOT_MANIFEST_FILE}; --snapshot names a snapshot directory`,
      MIGRATE_EXIT.refused
    );
  }
  const snapshot = readSnapshotManifest(paths.root);
  const bundleDir =
    options.bundleDir === undefined ? paths.bundle : path.resolve(options.bundleDir);
  const window: RowWindow = { since: options.since, until: options.until };
  const rows: Record<MovingTable, readonly unknown[]> = {
    documents: [],
    document_assets: [],
    sources: [],
    passages: [],
    file_objects: [],
  };

  const open = options.openSource ?? openSource;
  const source = await open(
    paths.root,
    options.onClusterLifecycle === undefined
      ? {}
      : { onClusterLifecycle: options.onClusterLifecycle }
  );
  let workError: unknown;
  let hasWorkError = false;
  try {
    for (const table of MOVING_TABLES) {
      const read = await source.query(statementFor(table, window));
      const placements =
        table === 'file_objects' ? read.map((row) => placeBlob(paths.root, bundleDir, row)) : [];
      rows[table] = transformedRows(table, read, placements);
    }
  } catch (error) {
    workError = error;
    hasWorkError = true;
  }

  let clusterStopReceipt: ClusterStopReceipt | null = null;
  let closeError: unknown;
  let hasCloseError = false;
  try {
    if (source.closeChecked) {
      clusterStopReceipt = await source.closeChecked();
    } else {
      await source.close();
    }
  } catch (error) {
    closeError = error;
    hasCloseError = true;
  }

  if (hasWorkError && hasCloseError) {
    throw new AggregateError(
      [workError, closeError],
      'holo migrate export and cluster shutdown both failed'
    );
  }
  if (hasWorkError) throw workError;
  if (hasCloseError) throw closeError;

  // Counted from the rows about to be written, so the printed line cannot lie.
  const written = rows.documents as readonly BundleRow<'documents'>[];
  const creationWriterDocuments = written.filter(
    (row) => row.writer_client_id !== null || row.last_editor_client_id !== null
  ).length;
  if (creationWriterDocuments > 0) {
    throw new MigrateError(
      `holo migrate export: ${String(creationWriterDocuments)} of ${String(written.length)} documents carry a creation writer; the archive's Authority rule says a pre-split document has none`,
      MIGRATE_EXIT.notDone
    );
  }

  const manifest = writeBundle(bundleDir, { taken_at: snapshot.taken_at, rows });
  const counts = {} as Record<MovingTable, number>;
  for (const part of manifest.parts) counts[part.table] = part.rows;

  if (options.print !== undefined) {
    for (const table of MOVING_TABLES) {
      options.print(`${MOVING_TABLE_LABELS[table]} ${formatCount(counts[table])} rows`);
    }
    options.print(
      `creation writer recorded on ${formatCount(creationWriterDocuments)} of ${formatCount(counts.documents)} documents`
    );
  }

  return {
    snapshotDir: paths.root,
    bundleDir,
    takenAt: snapshot.taken_at,
    counts,
    creationWriterDocuments,
    manifest,
    clusterStopReceipt,
  };
}

/**
 * True when the bundle beside the snapshot is the one this snapshot produced.
 *
 * `openBundle` checks every part's sha256 against the bundle manifest, so a
 * single changed byte is already a false here. The part counts are then compared
 * with the snapshot's own record: a bundle made from a different snapshot, or a
 * bundle that predates rows the snapshot holds, is rebuilt rather than trusted.
 */
export function bundleMatchesSnapshot(snapshotDir: string): boolean {
  const paths = snapshotPaths(snapshotDir);
  if (!existsSync(path.join(paths.bundle, MANIFEST_FILE))) return false;

  let bundle: BundleReader;
  try {
    bundle = openBundle(paths.bundle);
  } catch {
    return false;
  }

  let snapshot: SnapshotManifest;
  try {
    snapshot = readSnapshotManifest(paths.root);
  } catch {
    // Nothing here can describe what the bundle should hold; `run` reports the
    // snapshot's own refusal in its own words.
    return false;
  }

  if (bundle.manifest.taken_at !== snapshot.taken_at) return false;
  for (const table of MOVING_TABLES) {
    const declared = snapshot.tables.find((entry) => entry.name === table);
    if (declared === undefined) continue;
    if (bundle.count(table) !== declared.rows) return false;
  }
  return true;
}

/** The one line a rehearsal prints for the export, and the numbers behind it. */
export function exportStageResult(report: ExportReport): StageResult {
  const counts = report.counts;
  const line =
    `${formatCount(counts.documents)} documents, ${formatCount(counts.sources)} sources, ` +
    `${formatCount(counts.passages)} passages, ${formatCount(counts.document_assets)} attachments, ` +
    `${formatCount(counts.file_objects)} file objects written to ${report.bundleDir} — ` +
    `creation writer recorded on ${formatCount(report.creationWriterDocuments)} of ` +
    `${formatCount(counts.documents)} documents`;
  const numbers: Record<string, number> = { documents: report.creationWriterDocuments };
  for (const table of MOVING_TABLES) numbers[JSON_KEYS[table]] = counts[table];
  return { line, counts: numbers };
}

/** Builds the export rehearsal stage (optional `openSource` override for inert tests). */
export function createExportStage(
  overrides: { readonly openSource?: ExportOptions['openSource'] } = {}
): Stage {
  return {
    name: 'export',
    order: 10,
    async run(context: StageContext): Promise<StageResult> {
      const report = await exportSnapshot({
        snapshotDir: context.snapshotDir,
        ...(context.onClusterLifecycle === undefined
          ? {}
          : { onClusterLifecycle: context.onClusterLifecycle }),
        ...(overrides.openSource === undefined ? {} : { openSource: overrides.openSource }),
      });
      return exportStageResult(report);
    },
    async verify(context: StageContext): Promise<boolean> {
      return bundleMatchesSnapshot(context.snapshotDir);
    },
  };
}

/**
 * Stage 10 of the rehearsal: the export, verified against the bundle it wrote.
 *
 * `verify` is the whole reason a rerun is cheap (gate step 12): it reopens the
 * bundle and compares it with the snapshot before the runner is allowed to skip.
 */
export const EXPORT_STAGE: Stage = createExportStage();

/** The flags `holo migrate export` understands. */
const EXPORT_FLAGS: readonly string[] = ['--snapshot', '--since', '--until'];

/** How `holo migrate export` is spelled. */
export const EXPORT_USAGE = 'holo migrate export --snapshot <dir> [--since <iso>] [--until <iso>]';

/** One flag's value: `--name value`, or a refusal naming the flag. */
function flagValue(argv: readonly string[], flag: string): string | undefined {
  const index = argv.indexOf(flag);
  if (index < 0) return undefined;
  const value = argv[index + 1];
  if (value === undefined || value.startsWith('--')) {
    throw new MigrateError(
      `holo migrate export: ${flag} needs a value. ${EXPORT_USAGE}`,
      MIGRATE_EXIT.refused
    );
  }
  return value;
}

/** Every token that is neither a flag nor a flag's value is refused. */
function assertOnlyKnownFlags(argv: readonly string[]): void {
  for (let index = 0; index < argv.length; index += 1) {
    const token = argv[index];
    if (token === undefined) continue;
    if (EXPORT_FLAGS.includes(token)) {
      index += 1;
      continue;
    }
    throw new MigrateError(
      `holo migrate export: '${token}' is not a flag this subcommand takes. ${EXPORT_USAGE}`,
      MIGRATE_EXIT.refused
    );
  }
}

/**
 * Run `holo migrate export …` and return its exit code.
 *
 * The per-table lines are the operator's, not a stage's: a rehearsal prints one
 * line for the whole export through the runner, and the two never share a print.
 */
export async function runExportCommand(argv: readonly string[], json: boolean): Promise<number> {
  assertOnlyKnownFlags(argv);
  const snapshotDir = flagValue(argv, '--snapshot');
  if (snapshotDir === undefined) {
    throw new MigrateError(
      `holo migrate export: --snapshot names the snapshot directory to read. ${EXPORT_USAGE}`,
      MIGRATE_EXIT.refused
    );
  }

  const report = await exportSnapshot({
    snapshotDir,
    since: flagValue(argv, '--since'),
    until: flagValue(argv, '--until'),
    ...(json ? {} : { print: (line: string) => process.stdout.write(`${line}\n`) }),
  });

  if (json) process.stdout.write(exportJson(report));
  return MIGRATE_EXIT.ok;
}

/** The one JSON document `holo migrate export --json` prints. */
export function exportJson(report: ExportReport): string {
  const tables: Record<string, number> = {};
  for (const table of MOVING_TABLES) tables[JSON_KEYS[table]] = report.counts[table];
  return `${JSON.stringify(
    {
      ok: true,
      snapshot: report.snapshotDir,
      bundle: report.bundleDir,
      taken_at: report.takenAt,
      tables,
      creation_writer: {
        recorded: report.creationWriterDocuments,
        documents: report.counts.documents,
      },
    },
    null,
    2
  )}\n`;
}
