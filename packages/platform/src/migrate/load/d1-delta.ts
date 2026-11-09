/**
 * LOAD-003 — a later change set into a loaded rehearsal archive, timed.
 *
 * `applyDelta(bundleDir, target)` is how a cutover catches up: the archive already
 * holds a snapshot, and a second export of the same corpus holds the rows the old
 * system wrote since. This module copies **only what moved**, queues the moved
 * documents for re-embedding, and reports how long the writes took per table so
 * Sprint 07 can hold the 10-minute pause bound against a measured number
 * (MOVE-008 prints it).
 *
 * The five rules it keeps, each one the gate reads back:
 *
 * 1. **Identity is `id` and `updated_at`.** A row is new when its id is absent, and
 *    changed when its id is present and its `updated_at` differs from the
 *    destination's, byte for byte. Every other row is left alone — not rewritten,
 *    not re-timestamped, and given no job — so 35 untouched documents really do
 *    cost nothing. One extra case is treated as changed: a document whose export
 *    holds passages and whose destination holds none was torn by an interrupted
 *    run (its `updated_at` can already read as the export's while its passages are
 *    missing), and only rewriting it makes the row whole again.
 * 2. **A change retires the passages the export drops; it never updates one in
 *    place and never deletes one the export still states.** The changed document
 *    keeps its id, `revision` is bumped by one, the rows DELETED are exactly the
 *    passage ids the destination holds and the export no longer carries (migration
 *    0003's `passages_vector_tombstone` trigger records those ids), and the rows
 *    inserted are exactly the export's ids the destination lacks. A passage id the
 *    export restates is left as the store holds it, so a change that moves no
 *    passage — the door's `UPDATE_DOCUMENT_TITLE_SQL` path, which writes `title` and
 *    `updated_at` only — retires nothing and inserts nothing while the document
 *    still reaches its new revision holding every passage its export states. The
 *    vectors of the removed text are deleted by the embedding worker from those
 *    tombstones — never here.
 * 3. **One pending job per changed or new document, at that document's new
 *    revision.** The row mirrors the door's `INSERT_UPDATE_JOB_SQL`
 *    (`packages/archive/src/door/tools/documents.ts:181`) exactly: the same
 *    columns, `embeddingSpaceId` unset, `embeddingSpaceRevision` `unassigned`, and
 *    the document's own revision bound. A job whose revision falls behind is closed
 *    `SUPERSEDED_BY_REVISION` by the worker, which is why a job written before its
 *    passages is safe and a document at a new revision with no job would not be.
 * 4. **One transaction per document.** A normal document's row, its new sources,
 *    its retire, its passages and its job are one `batch` — the door's own write
 *    shape — so a killed run leaves a document either as it was or as the export
 *    has it. A document whose passages do not fit one chunk is split by LOAD-002's
 *    chunk planner (`planChunks`), which is the only chunker this module calls.
 * 5. **The numbers are measured, not planned.** `seconds` is the wall clock around
 *    the statements sent, and each table's `rows` counts the rows those statements
 *    wrote or retired. Reading the export, reading the destination to compare with
 *    it, and process start are outside the clock: a run with nothing to do sends
 *    nothing, reports `seconds` 0, and prints
 *    `delta: 0 documents changed, 0 documents new`.
 *
 * What it deliberately does not do: write `file_objects` or `document_assets` (the
 * load copies those and `r2-upload` proves their bytes), touch any share token or
 * key, name a writer (`writer_client_id` is never set by the export and never
 * replaced by the update, exactly as the door's update keeps the creation writer),
 * or rebuild `passages_fts` — the passage triggers maintain it inside the same
 * transaction, so a rebuild would be a write the delta does not need.
 *
 * This module composes LOAD-002 rather than re-implementing it: `planChunks` cuts
 * the chunks, `readMaxRowBytes` reads DOOR-013's row cap out of the archive as
 * data, and `ImportRefusal` names a refusal with the same codes the load uses.
 */
import { randomUUID } from 'node:crypto';

import { type BundleReader, openBundle } from '../bundle.ts';
import { type CfApi, createCfApi, type D1Statement } from './cf-api.ts';
import {
  DEFAULT_CHUNK_BYTES,
  ImportRefusal,
  type ImportTarget,
  planChunks,
  readMaxRowBytes,
} from './d1-import.ts';

/** The line this function prints, and the only place it is printed. */
export const DELTA_LINE_PREFIX = 'delta: ';
/** The summary line MOVE-008 reads: one JSON object per line, after the delta line. */
export const DELTA_SUMMARY_PREFIX = 'summary: ';
/** The tables this function writes and reports, in report order. */
export const DELTA_TABLES = ['documents', 'sources', 'passages'] as const;

export type DeltaTable = (typeof DELTA_TABLES)[number];

/**
 * The embedding-space revision a pending job carries.
 *
 * Mirrors `EMBEDDING_SPACE_REVISION` in
 * `packages/archive/src/door/tools/documents.ts:47`, which this package may not
 * import. The value is `unassigned` on purpose: a job carrying the pinned space's
 * revision could collide with (or be mistaken for) it, and EMB-002's worker fills
 * the pinned space on completion.
 */
export const DELTA_EMBEDDING_SPACE_REVISION = 'unassigned';

/** The door's job row names no space: `EMBEDDING_SPACE_ID` is null there too. */
const DELTA_EMBEDDING_SPACE_ID: string | null = null;

/** The door's job insert, column for column (`INSERT_UPDATE_JOB_SQL`). */
const INSERT_JOB_SQL =
  "INSERT INTO embedding_jobs (id, documentId, documentRevision, embeddingSpaceId, embeddingSpaceRevision, status, createdAt) VALUES (?, ?, ?, ?, ?, 'pending', ?)";

/**
 * How many values one D1 statement may bind.
 *
 * Mirrors `MAX_BOUND_PARAMETERS` in `packages/archive/src/door/tools/hybrid.ts:134`,
 * which this package may not import: D1 caps a statement's bound parameters, so a
 * retire of many ids is cut into statements rather than sent as one list. It is a
 * chunk size, never a ceiling — every retired id is still deleted.
 */
const MAX_BOUND_PARAMETERS = 90;

/** The one parameter a retire spends on the document itself. */
const DOCUMENT_PARAMETERS = 1;

/**
 * The retire a changed document sends: exactly the passage ids it owns and the
 * export no longer carries.
 *
 * Narrowed to those ids on purpose. The door retires a document's whole passage set
 * because a content change replaces every passage; the delta cannot assume that. An
 * export that restates a passage id the destination holds — a title-only edit, which
 * moves `updated_at` and no passage — must leave that row alone, so the set deleted
 * is the set the export dropped and nothing else.
 */
function deleteRetiredStatement(documentId: string, ids: readonly string[]): D1Statement {
  return {
    sql: `DELETE FROM passages WHERE document_id = ? AND id IN (${ids.map(() => '?').join(', ')})`,
    params: [documentId, ...ids],
  };
}

/** The retired ids cut so one statement binds no more than D1 accepts. */
function retireChunks(ids: readonly string[]): readonly (readonly string[])[] {
  const perStatement = MAX_BOUND_PARAMETERS - DOCUMENT_PARAMETERS;
  const chunks: string[][] = [];
  for (let start = 0; start < ids.length; start += perStatement) {
    chunks.push(ids.slice(start, start + perStatement));
  }
  return chunks;
}

/** The part this module names in a refusal, as the load does. */
const DOCUMENT_PART = 'documents.jsonl';

/** One table's work, in rows and rows per second over the run's one window. */
export interface DeltaTableReport {
  readonly table: DeltaTable;
  /** Rows the statements sent for this table inserted, updated or retired. */
  readonly rows: number;
  readonly rowsPerSecond: number;
}

/** What one `applyDelta` did. */
export interface DeltaReport {
  readonly documentsChanged: number;
  readonly documentsNew: number;
  /** Statements sent to D1. Zero when the export held nothing the destination lacked. */
  readonly statementsSent: number;
  /** Wall-clock seconds around the statements sent; 0 when none was sent. */
  readonly seconds: number;
  readonly tables: readonly DeltaTableReport[];
}

/** What `applyDelta` is given beyond the bundle and the destination. */
export interface DeltaOptions {
  /** A client to reuse; one is created for the target's account when omitted. */
  readonly api?: CfApi;
  /** At most this many bound-parameter bytes per batch (LOAD-002's 2 MB default). */
  readonly chunkBytes?: number;
  /** The row cap; read from the archive's `limits.ts` when omitted. */
  readonly maxRowBytes?: number;
  /** Where this function's own lines go. */
  readonly print?: (line: string) => void;
  /** The clock the run is timed with. */
  readonly now?: () => number;
}

/** One bundle row, after the bundle's own schema has accepted it. */
type Row = Readonly<Record<string, unknown>>;

/** `planChunks` hands back the rows it was given, so a chunk entry is a bundle row. */
function asRow(value: unknown): Row {
  return value as Row;
}

/** One statement, the table it writes and how many rows that write costs. */
interface PlannedStatement {
  readonly table: DeltaTable | null;
  readonly rows: number;
  readonly statement: D1Statement;
}

/** The run's running totals: statements sent, and rows written per table. */
interface Totals {
  statementsSent: number;
  rows: Record<DeltaTable, number>;
}

/** The destination, read once, as the comparison needs it. */
interface Destination {
  readonly updatedAt: ReadonlyMap<string, string | null>;
  readonly revisions: ReadonlyMap<string, number>;
  readonly sourceIds: ReadonlySet<string>;
  readonly passageIds: ReadonlySet<string>;
  /** The passage ids the destination holds for each document. */
  readonly passageIdsByDocument: ReadonlyMap<string, ReadonlySet<string>>;
}

/** One document's whole change: what to write, and what to retire. */
interface DocumentWork {
  readonly kind: 'changed' | 'added';
  readonly document: Row;
  /** The revision the document holds after the write, and the job names. */
  readonly revision: number;
  /** New source rows belonging to this document. */
  readonly sources: Row[];
  /** Passage rows to insert: every export id the destination lacks. */
  readonly passages: Row[];
  /** Destination passage ids the export no longer carries; each one is deleted. */
  readonly retireIds: readonly string[];
}

/** Everything one run has to write, decided before the first statement is sent. */
interface DeltaPlan {
  readonly work: readonly DocumentWork[];
  /** New rows whose document is not part of this change set. */
  readonly orphanSources: readonly Row[];
  readonly orphanPassages: readonly Row[];
}

/** A document body's byte length, as the row guard measures it. */
function contentBytes(row: Row): number {
  const content = row.content;
  return typeof content === 'string' ? Buffer.byteLength(content, 'utf8') : 0;
}

/**
 * Refuses a bundle the archive cannot hold, before any statement is sent.
 *
 * The load's two rules, applied to the same whole bundle: a body over
 * `MAX_ROW_BYTES` and a document that names a creation writer. The cap and the
 * refusal kind are LOAD-002's (`readMaxRowBytes`, `ImportRefusal`); the check is
 * repeated here because the load's guard is not exported and a delta that skipped
 * it could reach `SQLITE_TOOBIG` after earlier documents had committed.
 */
function assertRowsFit(bundle: BundleReader, maxRowBytes: number): void {
  bundle.rows('documents').forEach((row, index) => {
    const bytes = contentBytes(row as unknown as Row);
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

/**
 * One row's insert, every value bound and none interpolated into the SQL text.
 *
 * The column list is the row's own: the bundle's strict schema (MOVE-011) has
 * already fixed which columns a table has, so the statement cannot drift from it.
 */
function insertStatement(table: DeltaTable, row: Row): D1Statement {
  const columns = Object.keys(row);
  return {
    sql:
      `INSERT INTO ${table} (${columns.join(', ')}) ` +
      `VALUES (${columns.map(() => '?').join(', ')}) ` +
      `ON CONFLICT(id) DO NOTHING`,
    params: columns.map((column) => row[column] ?? null),
  };
}

/**
 * A changed document's write: the export's row, a bumped revision, no writer.
 *
 * `id` is the WHERE clause and `writer_client_id` is never named — the creation
 * writer survives every update, including when it is null, exactly as
 * `UPDATE_DOCUMENT_TEXT_SQL` in the door keeps it. `revision` is not a bundle
 * column, so it is the database's to increment.
 */
function updateDocumentStatement(row: Row): D1Statement {
  const columns = Object.keys(row).filter(
    (column) => column !== 'id' && column !== 'writer_client_id'
  );
  return {
    sql:
      `UPDATE documents SET ${columns.map((column) => `${column} = ?`).join(', ')}, ` +
      'revision = revision + 1 WHERE id = ?',
    params: [...columns.map((column) => row[column] ?? null), row.id ?? null],
  };
}

/** The one pending embedding intent a changed or new document earns. */
function jobStatement(documentId: string, revision: number, createdAt: string): D1Statement {
  return {
    sql: INSERT_JOB_SQL,
    params: [
      randomUUID(),
      documentId,
      revision,
      DELTA_EMBEDDING_SPACE_ID,
      DELTA_EMBEDDING_SPACE_REVISION,
      createdAt,
    ],
  };
}

/** The destination's identity columns, read in three statements. */
async function readDestination(api: CfApi, databaseId: string): Promise<Destination> {
  const documents = await api.rows<{ id: unknown; updated_at: unknown; revision: unknown }>(
    databaseId,
    'SELECT id, updated_at, revision FROM documents'
  );
  const updatedAt = new Map<string, string | null>();
  const revisions = new Map<string, number>();
  for (const row of documents) {
    const id = String(row.id);
    updatedAt.set(
      id,
      row.updated_at === null || row.updated_at === undefined ? null : String(row.updated_at)
    );
    const revision = Number(row.revision);
    revisions.set(id, Number.isFinite(revision) ? revision : 1);
  }

  const sources = await api.rows<{ id: unknown }>(databaseId, 'SELECT id FROM sources');
  const sourceIds = new Set(sources.map((row) => String(row.id)));

  const passages = await api.rows<{ id: unknown; document_id: unknown }>(
    databaseId,
    'SELECT id, document_id FROM passages'
  );
  const passageIds = new Set<string>();
  const passageIdsByDocument = new Map<string, Set<string>>();
  for (const row of passages) {
    const passageId = String(row.id);
    passageIds.add(passageId);
    if (row.document_id === null || row.document_id === undefined) continue;
    const documentId = String(row.document_id);
    const held = passageIdsByDocument.get(documentId) ?? new Set<string>();
    held.add(passageId);
    passageIdsByDocument.set(documentId, held);
  }

  return { updatedAt, revisions, sourceIds, passageIds, passageIdsByDocument };
}

/** The document id a row names, or null when it names none. */
function documentIdOf(row: Row): string | null {
  return typeof row.document_id === 'string' ? row.document_id : null;
}

/** The `updated_at` a row carries, as text or null. */
function updatedAtOf(row: Row): string | null {
  const value = row.updated_at;
  return value === null || value === undefined ? null : String(value);
}

/**
 * Decides, from the bundle and the destination alone, every row this run writes.
 *
 * Pure: no statement is sent here, so the plan can be inspected, and a run with an
 * empty plan sends nothing at all.
 */
function planDelta(bundle: BundleReader, destination: Destination): DeltaPlan {
  const documentRows = bundle.rows('documents') as unknown as readonly Row[];
  const sourceRows = bundle.rows('sources') as unknown as readonly Row[];
  const passageRows = bundle.rows('passages') as unknown as readonly Row[];

  const passagesByDocument = new Map<string, Row[]>();
  for (const row of passageRows) {
    const documentId = documentIdOf(row);
    if (documentId === null) continue;
    const held = passagesByDocument.get(documentId) ?? [];
    held.push(row);
    passagesByDocument.set(documentId, held);
  }

  const work: DocumentWork[] = [];
  const inDelta = new Set<string>();
  for (const row of documentRows) {
    const id = String(row.id);
    const owned = passagesByDocument.get(id) ?? [];
    const absent = owned.filter((passage) => !destination.passageIds.has(String(passage.id)));
    // The rows this change removes: the ids the destination holds for this document
    // and the export no longer states. An id the export restates is not among them,
    // so a change that moves no passage retires nothing — the retire and the insert
    // name the same passage set, and neither can lose a row the export still holds.
    const held = destination.passageIdsByDocument.get(id) ?? new Set<string>();
    const ownedIds = new Set(owned.map((passage) => String(passage.id)));
    const retireIds = [...held].filter((passageId) => !ownedIds.has(passageId)).sort();
    const present = destination.updatedAt.has(id);
    const moved = present && updatedAtOf(row) !== (destination.updatedAt.get(id) ?? null);
    // An interrupted run can leave `updated_at` already matching while the
    // passages never landed. The export's passages, absent from the destination,
    // are what says so; a document the export gives no passages is not torn.
    const torn = present && owned.length > 0 && held.size === 0;

    if (!present) {
      inDelta.add(id);
      work.push({
        kind: 'added',
        document: row,
        revision: 1,
        sources: [],
        passages: absent,
        // Normally empty. A torn store can hold passages whose document row is gone
        // (a window removal that stopped halfway); those rows are retired rather
        // than left beside the document this run inserts.
        retireIds,
      });
      continue;
    }
    if (!moved && !torn) continue;
    inDelta.add(id);
    work.push({
      kind: 'changed',
      document: row,
      revision: (destination.revisions.get(id) ?? 1) + 1,
      sources: [],
      passages: absent,
      retireIds,
    });
  }

  // A source row has no `updated_at`: its id is its identity. One that belongs to a
  // document in this change set travels in that document's transaction.
  const orphanSources: Row[] = [];
  for (const row of sourceRows) {
    if (destination.sourceIds.has(String(row.id))) continue;
    const documentId = documentIdOf(row);
    const owner =
      documentId === null
        ? undefined
        : work.find((entry) => String(entry.document.id) === documentId);
    if (owner === undefined) orphanSources.push(row);
    else owner.sources.push(row);
  }

  // A new passage normally travels with its document. One whose document is not in
  // this change set — or which names no document at all — is still a row the
  // destination lacks, so it is written on its own rather than dropped.
  const orphanPassages = passageRows.filter((row) => {
    if (destination.passageIds.has(String(row.id))) return false;
    const documentId = documentIdOf(row);
    return documentId === null || !inDelta.has(documentId);
  });

  return { work, orphanSources, orphanPassages };
}

/** Sends one batch — one transaction — and counts what it cost. */
async function send(
  api: CfApi,
  databaseId: string,
  group: readonly PlannedStatement[],
  totals: Totals
): Promise<void> {
  if (group.length === 0) return;
  await api.batch(
    databaseId,
    group.map((entry) => entry.statement)
  );
  totals.statementsSent += group.length;
  for (const entry of group) {
    if (entry.table === null) continue;
    totals.rows[entry.table] += entry.rows;
  }
}

/** One document's whole write, as one transaction unless its passages need more. */
async function writeDocument(
  work: DocumentWork,
  api: CfApi,
  databaseId: string,
  chunkBytes: number,
  createdAt: string,
  totals: Totals
): Promise<void> {
  const documentId = String(work.document.id);
  // The door's order: the row, its sources, the retire, then the one pending job.
  // The job is inside the first transaction on purpose — a run killed after the
  // retire but before the job would leave a document at a new revision that nobody
  // was told to embed, while a job whose passages arrive in a later chunk is fenced
  // by the document's revision and closed SUPERSEDED_BY_REVISION if work moved on.
  const head: PlannedStatement[] = [
    work.kind === 'added'
      ? { table: 'documents', rows: 1, statement: insertStatement('documents', work.document) }
      : { table: 'documents', rows: 1, statement: updateDocumentStatement(work.document) },
  ];
  for (const source of work.sources) {
    head.push({ table: 'sources', rows: 1, statement: insertStatement('sources', source) });
  }
  // Only the ids the export dropped leave the table, so the retire and the insert
  // below can never disagree: every retired id is deleted, every remaining exported
  // id stays or arrives.
  for (const retired of retireChunks(work.retireIds)) {
    head.push({
      table: 'passages',
      rows: retired.length,
      statement: deleteRetiredStatement(documentId, retired),
    });
  }
  head.push({
    table: null,
    rows: 0,
    statement: jobStatement(documentId, work.revision, createdAt),
  });

  const chunks = planChunks('passages', work.passages, chunkBytes).map((chunk) =>
    chunk.map(
      (row): PlannedStatement => ({
        table: 'passages',
        rows: 1,
        statement: insertStatement('passages', asRow(row)),
      })
    )
  );

  const [first, ...rest] = chunks;
  if (first === undefined) {
    await send(api, databaseId, head, totals);
    return;
  }
  await send(api, databaseId, [...head, ...first], totals);
  for (const chunk of rest) await send(api, databaseId, chunk, totals);
}

/**
 * Applies one later change set to `target`'s D1 and reports what the writes cost.
 *
 * @throws ImportRefusal when a row cannot be held; a refused run writes nothing.
 */
export async function applyDelta(
  dir: string,
  target: ImportTarget,
  options: DeltaOptions = {}
): Promise<DeltaReport> {
  const print = options.print ?? ((line: string) => process.stdout.write(`${line}\n`));
  const now = options.now ?? (() => Date.now());
  const api = options.api ?? createCfApi({ accountId: target.accountId });
  const chunkBytes = options.chunkBytes ?? DEFAULT_CHUNK_BYTES;

  // Both of these are reads: the export, and the destination it is compared with.
  // Neither is inside the clock below, because neither is the copy being timed.
  const bundle = openBundle(dir);
  assertRowsFit(bundle, options.maxRowBytes ?? readMaxRowBytes());
  const destination = await readDestination(api, target.databaseId);
  const plan = planDelta(bundle, destination);

  const totals: Totals = {
    statementsSent: 0,
    rows: { documents: 0, sources: 0, passages: 0 },
  };
  const createdAt = new Date(now()).toISOString();

  // The clock starts here, at the first statement this run will send, and stops
  // before the report is built.
  const startedAt = now();
  for (const work of plan.work) {
    await writeDocument(work, api, target.databaseId, chunkBytes, createdAt, totals);
  }
  for (const chunk of planChunks('sources', plan.orphanSources, chunkBytes)) {
    await send(
      api,
      target.databaseId,
      chunk.map(
        (row): PlannedStatement => ({
          table: 'sources',
          rows: 1,
          statement: insertStatement('sources', asRow(row)),
        })
      ),
      totals
    );
  }
  for (const chunk of planChunks('passages', plan.orphanPassages, chunkBytes)) {
    await send(
      api,
      target.databaseId,
      chunk.map(
        (row): PlannedStatement => ({
          table: 'passages',
          rows: 1,
          statement: insertStatement('passages', asRow(row)),
        })
      ),
      totals
    );
  }
  const seconds = totals.statementsSent === 0 ? 0 : (now() - startedAt) / 1000;

  const report: DeltaReport = {
    documentsChanged: plan.work.filter((work) => work.kind === 'changed').length,
    documentsNew: plan.work.filter((work) => work.kind === 'added').length,
    statementsSent: totals.statementsSent,
    seconds: Math.round(seconds * 1_000_000) / 1_000_000,
    tables: DELTA_TABLES.map((table) => ({
      table,
      rows: totals.rows[table],
      rowsPerSecond: seconds > 0 ? Math.round((totals.rows[table] / seconds) * 1000) / 1000 : 0,
    })),
  };

  print(
    `${DELTA_LINE_PREFIX}${String(report.documentsChanged)} documents changed, ${String(report.documentsNew)} documents new`
  );
  print(`${DELTA_SUMMARY_PREFIX}${JSON.stringify(report)}`);
  return report;
}
