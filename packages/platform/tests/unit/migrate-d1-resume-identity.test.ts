/**
 * FIX-RH-01 AC-1 — a resume is allowed only from rows that are the bundle's own.
 *
 * `verifyImported` used to answer "is this bundle loaded?" with `count(*)` alone,
 * and `importBundle` used to decide a chunk was already committed by asking
 * whether its KEY columns were present. Both questions are blind to a row whose
 * key is unchanged and whose body is not: two bundles with the same ids and the
 * same counts, one of which carries a different `document.content`, both read as
 * loaded. That is the counterexample this file pins.
 *
 * Everything here is real: MOVE-011's `writeBundle` writes the two bundles and
 * `openBundle` reads them back through their own sha256 checks, the archive's own
 * migrations 0001–0004 create the destination in a real SQLite engine
 * (`node:sqlite`, FTS5 included), and `importBundle` / `verifyImported` run their
 * own generated SQL and transactions through a `query` / `batch` adapter that
 * speaks D1's two calls. Nothing is mocked: the only substitution is the transport
 * (a local SQLite file instead of Cloudflare's REST endpoint), which is why this
 * lane is `unit`.
 *
 * The adapter is the local-D1 half of the proof. `batch` is ONE transaction that
 * commits whole or not at all, exactly as D1 documents it, so "refuses before its
 * first write" is observed on the database — not read back from a counter the
 * loader kept for itself.
 *
 * The mixed archive is seeded DIRECTLY, through the test's own bound INSERTs
 * against the archive's own schema, never by running the importer and deleting
 * rows afterwards: a resume proof has to start from rows the loader did not
 * write, or it only shows that the loader can repeat itself.
 *
 * UNIT_TEST_JUSTIFIED: the primary counterexample is a deterministic comparison of
 * stored row values against a bundle, and it needs a real SQLite engine carrying
 * the archive's own FTS5 triggers — no network, no Cloudflare account, no
 * Postgres. The live D1 binding is covered by the LOAD integration lanes
 * (`tests/integration/migrate/load-d1-import.test.ts`).
 */
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  type BundleTableRows,
  type MovingTable,
  openBundle,
  writeBundle,
} from '../../src/migrate/bundle.ts';
import type { D1Row, D1Statement } from '../../src/migrate/load/cf-api.ts';
import {
  type ImportReport,
  type ImportTarget,
  importBundle,
  verifyImported,
} from '../../src/migrate/load/d1-import.ts';

const HERE = dirname(fileURLToPath(import.meta.url));
/** tests/unit → tests → platform → packages → repository root. */
const REPO_ROOT = resolve(HERE, '../../../..');
const MIGRATIONS_DIR = join(REPO_ROOT, 'packages', 'archive', 'migrations');
/** The migrations that make the door's schema, in the order D1 applies them. */
const MIGRATIONS = [
  '0001_door_v1.sql',
  '0002_delivery_staging.sql',
  '0003_embedding_and_research.sql',
  '0004_way_back_journal.sql',
] as const;

/** The five moving tables, in the order an import writes them. */
const MOVING: readonly MovingTable[] = [
  'documents',
  'sources',
  'passages',
  'file_objects',
  'document_assets',
];

/** The key columns of each moving table, so a full read is deterministic. */
const KEY_COLUMNS: Readonly<Record<MovingTable, readonly string[]>> = {
  documents: ['id'],
  sources: ['id'],
  passages: ['id'],
  file_objects: ['id'],
  document_assets: ['document_id', 'file_object_id'],
};

/**
 * The archive's own columns for a moving table — `0001_door_v1.sql`'s list,
 * without the bundle-only `blob_path` / `sha256` fields. A direct seed writes
 * exactly these, bound one value at a time, so the archive starts from rows the
 * importer did not produce.
 */
const D1_COLUMNS: Readonly<Record<MovingTable, readonly string[]>> = {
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

const DOCUMENTS = 6;
const PASSAGES_PER_DOCUMENT = 3;
/** One file object, and the row that joins it to the first document. */
const FILE_OBJECT_ID = '30000000-0000-4000-8000-000000000001';
/** A chunk budget small enough that every table is cut into several chunks. */
const CHUNK_BYTES = 700;
/** What the mismatched bundle says instead of document 2's body. */
const CHANGED_BODY = 'A different body under the same id.';

/** The same document ids and the same row counts on both sides. */
function documentId(index: number): string {
  return `00000000-0000-4000-8000-${String(index).padStart(12, '0')}`;
}

function sourceId(index: number): string {
  return `10000000-0000-4000-8000-${String(index).padStart(12, '0')}`;
}

function passageId(index: number): string {
  return `20000000-0000-4000-8000-${String(index).padStart(12, '0')}`;
}

/** One second apart, so `created_at` never ties and a read order is total. */
function isoAt(index: number): string {
  return new Date(Date.UTC(2026, 10, 2, 0, 0, 0) + index * 1000).toISOString();
}

function sha256Hex(bytes: Buffer): string {
  return createHash('sha256').update(bytes).digest('hex');
}

/** A body a person can recognise in a refusal, and one that is nobody's secret. */
function bodyFor(index: number): string {
  return `This is document ${String(index)}. It names the archive and its passages.`;
}

/** The file object's bytes: content-addressed, at the layout `blobs.ts` reads. */
const BLOB_BYTES = Buffer.from('Fig 1 — the archive door, drawn once.\n', 'utf8');
const BLOB_HASH = sha256Hex(BLOB_BYTES);

interface CorpusOptions {
  /** Replace one document's body, keeping its id, its sources and its passages. */
  readonly documentBody?: { readonly index: number; readonly content: string };
  /** Replace one document's title, keeping its id and every other row. */
  readonly documentTitle?: { readonly index: number; readonly title: string };
}

/**
 * Every row of the five moving tables, written through MOVE-011's own schemas.
 *
 * The two variants this file writes differ in exactly one `document.content`; the
 * ids, the row counts and every other column are identical.
 */
function corpus(options: CorpusOptions = {}): BundleTableRows {
  const documents: Record<string, unknown>[] = [];
  const sources: Record<string, unknown>[] = [];
  const passages: Record<string, unknown>[] = [];
  let passagesSoFar = 0;

  for (let index = 0; index < DOCUMENTS; index += 1) {
    const created = isoAt(index);
    const changed = options.documentBody?.index === index;
    documents.push({
      id: documentId(index),
      legacy_convex_id: null,
      title:
        options.documentTitle?.index === index
          ? options.documentTitle.title
          : `Document ${String(index)}`,
      content: changed ? (options.documentBody?.content ?? bodyFor(index)) : bodyFor(index),
      category: 'prd',
      file_path: `docs/${String(index)}.md`,
      file_type: 'md',
      status: 'ready',
      date: null,
      time: null,
      research_type: null,
      iterations: null,
      is_public: index === 0 ? 1 : 0,
      share_token: index === 0 ? 'share-token-0000000000000000' : null,
      source_run_id: null,
      published_at: null,
      publish_idempotency_key: null,
      updated_at: created,
      created_at: created,
      writer_client_id: null,
      last_editor_client_id: null,
    });

    sources.push({
      id: sourceId(index),
      legacy_convex_id: null,
      source_kind: 'document',
      document_id: documentId(index),
      content_hash: sha256Hex(Buffer.from(documentId(index), 'utf8')),
      title: `Source of document ${String(index)}`,
      url: null,
      metadata_json: null,
      normalized_text: null,
      retrieved_at: null,
      source_domain: null,
      provenance_group: null,
      self_sourced: 1,
      created_at: created,
    });

    for (let ordinal = 0; ordinal < PASSAGES_PER_DOCUMENT; ordinal += 1) {
      passagesSoFar += 1;
      passages.push({
        id: passageId(passagesSoFar),
        legacy_convex_id: null,
        source_id: sourceId(index),
        document_id: documentId(index),
        ordinal,
        text: `Passage ${String(ordinal)} of document ${String(index)} holds the archive's words.`,
        token_count: 12,
        situating_header: `Document ${String(index)}`,
        metadata_json: null,
        created_at: created,
      });
    }
  }

  const fileObjects: Record<string, unknown>[] = [
    {
      id: FILE_OBJECT_ID,
      legacy_convex_id: null,
      content_hash: BLOB_HASH,
      mime_type: 'image/svg+xml',
      byte_size: BLOB_BYTES.byteLength,
      storage_path: 'docs/0.svg',
      r2_key: null,
      original_name: '0.svg',
      metadata_json: null,
      created_at: isoAt(DOCUMENTS),
      blob_path: `blobs/${BLOB_HASH.slice(0, 2)}/${BLOB_HASH.slice(2, 4)}/${BLOB_HASH}`,
      sha256: BLOB_HASH,
    },
  ];
  const documentAssets: Record<string, unknown>[] = [
    {
      document_id: documentId(0),
      file_object_id: FILE_OBJECT_ID,
      created_at: isoAt(DOCUMENTS),
    },
  ];

  return {
    documents,
    sources,
    passages,
    file_objects: fileObjects,
    document_assets: documentAssets,
  };
}

/** One statement batch, as the loader issues it: one transaction on D1. */
type BatchCall = (databaseId: string, statements: readonly D1Statement[]) => Promise<void>;

/** One row-returning statement, as the loader issues it. */
type RowsCall = <T extends D1Row>(
  databaseId: string,
  sql: string,
  params?: readonly unknown[]
) => Promise<T[]>;

/** A destination loaded through a local SQLite file: D1's two calls, nothing else. */
interface LocalArchive {
  readonly api: { batch: BatchCall; rows: RowsCall };
  /** sha256 over every row of every moving table, so a write cannot hide in a count. */
  digest(): Promise<string>;
  count(table: MovingTable): number;
  scalar(sql: string, params?: readonly unknown[]): unknown;
  /** SQLite's own row-change counter for this connection: a delta is a real write. */
  totalChanges(): number;
  /** Run one write directly, standing in for another stage or a human. */
  write(sql: string, params?: readonly unknown[]): void;
  close(): void;
}

const scratch: string[] = [];

/** Applies the archive's own migrations to a fresh file and opens it. */
function openLocalArchive(): LocalArchive {
  const dir = mkdtempSync(join(tmpdir(), 'fix-rh-01-d1-'));
  scratch.push(dir);
  const database = new DatabaseSync(join(dir, 'archive.sqlite'));
  for (const name of MIGRATIONS) {
    database.exec(readFileSync(join(MIGRATIONS_DIR, name), 'utf8'));
  }

  const rows: RowsCall = async <T extends D1Row>(
    _databaseId: string,
    sql: string,
    params: readonly unknown[] = []
  ): Promise<T[]> => {
    const statement = database.prepare(sql);
    return statement.all(...(params as never[])) as unknown as T[];
  };

  // D1's `batch` is ONE transaction: it commits whole or not at all, which is
  // what makes "refuses before its first write" an observation.
  const batch: BatchCall = async (_databaseId, statements) => {
    database.exec('BEGIN');
    try {
      for (const entry of statements) {
        database.prepare(entry.sql).run(...((entry.params ?? []) as never[]));
      }
      database.exec('COMMIT');
    } catch (error) {
      database.exec('ROLLBACK');
      throw error;
    }
  };

  const digest = async (): Promise<string> => {
    const hash = createHash('sha256');
    for (const table of MOVING) {
      const order = KEY_COLUMNS[table].join(', ');
      const all = await rows<D1Row>(TARGET.databaseId, `SELECT * FROM ${table} ORDER BY ${order}`);
      hash.update(`${table}\n`);
      for (const row of all) hash.update(`${JSON.stringify(row)}\n`);
    }
    return hash.digest('hex');
  };

  const count = (table: MovingTable): number => {
    const statement = database.prepare(`SELECT count(*) AS n FROM ${table}`);
    const row = statement.get() as { n?: number } | undefined;
    return Number(row?.n ?? -1);
  };

  const scalar = (sql: string, params: readonly unknown[] = []): unknown => {
    const row = database.prepare(sql).get(...(params as never[])) as
      | Record<string, unknown>
      | undefined;
    return row?.v ?? null;
  };

  const totalChanges = (): number => {
    const row = database.prepare('SELECT total_changes() AS v').get() as { v?: number } | undefined;
    return Number(row?.v ?? -1);
  };

  const write = (sql: string, params: readonly unknown[] = []): void => {
    database.prepare(sql).run(...(params as never[]));
  };

  return {
    api: { batch, rows },
    digest,
    count,
    scalar,
    totalChanges,
    write,
    close: () => {
      database.close();
    },
  };
}

/** What every case loads into: a name, an account and a database id. */
const TARGET: ImportTarget = {
  label: 'fix-rh-01-local',
  accountId: 'local-account',
  databaseId: 'local-database',
  databaseName: 'fix-rh-01-local',
};

/** One row written by this test's own bound INSERT, not by the loader. */
function seedRow(archive: LocalArchive, table: MovingTable, row: Record<string, unknown>): void {
  const columns = D1_COLUMNS[table];
  archive.write(
    `INSERT INTO ${table} (${columns.join(', ')}) VALUES (${columns.map(() => '?').join(', ')})`,
    columns.map((column) => row[column] ?? null)
  );
}

/** Every row of `rows`, bound value by value by this test. */
function seedRows(
  archive: LocalArchive,
  table: MovingTable,
  rows: readonly Record<string, unknown>[]
): void {
  for (const row of rows) seedRow(archive, table, row);
}

/** The ids of the documents a partial seed starts with. */
function seededDocumentIds(indexes: readonly number[]): ReadonlySet<string> {
  return new Set(indexes.map((index) => documentId(index)));
}

/** One import's printed lines, so a skip line can be read back. */
interface PrintRecord {
  readonly lines: string[];
  print(line: string): void;
}

function recorder(): PrintRecord {
  const lines: string[] = [];
  return { lines, print: (line: string) => lines.push(line) };
}

let root: string;
let archive: LocalArchive;
let bundleA: ReturnType<typeof openBundle>;
let bundleB: ReturnType<typeof openBundle>;
let firstImport: ImportReport;

beforeEach(async () => {
  root = mkdtempSync(join(tmpdir(), 'fix-rh-01-'));
  scratch.push(root);
  const dirA = join(root, 'a', 'bundle');
  const dirB = join(root, 'b', 'bundle');
  writeBundle(dirA, { taken_at: '2026-11-02T00:00:00.000Z', rows: corpus() });
  writeBundle(dirB, {
    taken_at: '2026-11-02T00:00:00.000Z',
    rows: corpus({ documentBody: { index: 2, content: CHANGED_BODY } }),
  });
  bundleA = openBundle(dirA);
  bundleB = openBundle(dirB);

  archive = openLocalArchive();
  firstImport = await importBundle(bundleA, TARGET, {
    api: archive.api,
    chunkBytes: CHUNK_BYTES,
  });
});

afterEach(() => {
  archive.close();
  for (const dir of scratch.splice(0)) rmSync(dir, { recursive: true, force: true });
});

describe('FIX-RH-01 AC-1 — resume only from the selected bundle’s own rows', () => {
  it('rejects changed content under identical keys before writing', async () => {
    // The two bundles are indistinguishable by key and by count.
    for (const table of MOVING) {
      expect(bundleB.count(table), `${table}: same row count`).toBe(bundleA.count(table));
    }
    expect(bundleB.rows('documents').map((row) => row.id)).toEqual(
      bundleA.rows('documents').map((row) => row.id)
    );

    const before = await archive.digest();
    const verified = await verifyImported(bundleB, TARGET, { api: archive.api });
    expect(verified.ok, 'the mismatched bundle is not verified').toBe(false);
    const documents = verified.tables.find((entry) => entry.table === 'documents');
    expect(documents?.diverged, 'exactly one document row diverges').toBe(1);
    expect(documents?.missing).toBe(0);
    expect(documents?.expected).toBe(documents?.actual);
    expect(documents?.example, 'the divergence is named by its id').toContain(documentId(2));

    const printed = recorder();
    let refusal: unknown;
    try {
      await importBundle(bundleB, TARGET, {
        api: archive.api,
        chunkBytes: CHUNK_BYTES,
        print: printed.print,
      });
    } catch (error) {
      refusal = error;
    }

    expect(refusal, 'the import refuses the changed bundle').toBeInstanceOf(Error);
    const failure = refusal as Error & { code?: string };
    expect(failure.code, 'the refusal carries its own machine code').toBe(
      'IMPORT_DESTINATION_DIVERGED'
    );
    expect(failure.message, 'the refusal names the table').toContain('documents');
    expect(failure.message, 'the refusal names the row by id').toContain(documentId(2));
    expect(failure.message, 'the refusal names a repair').toContain('holo migrate reset --env');
    expect(failure.message, 'the refusal never repeats a body').not.toContain(CHANGED_BODY);

    const after = await archive.digest();
    expect(after, 'a refusal writes nothing at all').toBe(before);
    expect(printed.lines, 'a refusal prints no table line').toEqual([]);
    for (const table of MOVING) {
      expect(archive.count(table), `${table} holds the first bundle’s rows`).toBe(
        bundleA.count(table)
      );
    }
  });

  it('reports already complete for the same bundle without sending a chunk', async () => {
    expect(
      firstImport.tables.some((entry) => entry.chunks > 1),
      'the fixture is cut into more than one chunk'
    ).toBe(true);

    const verified = await verifyImported(bundleA, TARGET, { api: archive.api });
    expect(verified.ok, 'the loaded bundle verifies').toBe(true);
    expect(verified.integrity).toBe('ok');
    for (const entry of verified.tables) {
      expect(entry.matches, `${entry.table} matches`).toBe(true);
      expect(entry.missing, `${entry.table} has no missing row`).toBe(0);
      expect(entry.diverged, `${entry.table} has no diverged row`).toBe(0);
      expect(entry.extra, `${entry.table} has no extra row`).toBe(0);
    }

    const before = await archive.digest();
    const printed = recorder();
    const replay = await importBundle(bundleA, TARGET, {
      api: archive.api,
      chunkBytes: CHUNK_BYTES,
      print: printed.print,
    });

    const planned = replay.tables.reduce((total, entry) => total + entry.chunks, 0);
    expect(replay.sentChunks, 'the identical bundle sends no chunk').toBe(0);
    expect(replay.skippedChunks, 'every committed chunk is skipped').toBe(planned);
    expect(
      printed.lines.filter((line) => line.startsWith('skipped ')).length,
      'the loader prints its skipped line'
    ).toBe(1);
    expect(await archive.digest(), 'a replay leaves the archive byte-identical').toBe(before);
  });

  it('loads only the missing rows of a directly seeded partial archive', async () => {
    // A mixed archive this test wrote itself: documents 0, 2 and 4 with their
    // sources and passages, every file object, and no attachment row. Nothing
    // here was produced by the importer, so the resume below starts from rows it
    // did not write — the shape a run killed at a chunk boundary leaves behind,
    // reconstructed independently.
    const seeded = openLocalArchive();
    try {
      const rows = corpus();
      const present = seededDocumentIds([0, 2, 4]);
      const documents = (rows.documents as Record<string, unknown>[]).filter((row) =>
        present.has(String(row.id))
      );
      const sources = (rows.sources as Record<string, unknown>[]).filter((row) =>
        present.has(String(row.document_id))
      );
      const passages = (rows.passages as Record<string, unknown>[]).filter((row) =>
        present.has(String(row.document_id))
      );
      seedRows(seeded, 'documents', documents);
      seedRows(seeded, 'sources', sources);
      seedRows(seeded, 'passages', passages);
      seedRows(seeded, 'file_objects', rows.file_objects as Record<string, unknown>[]);
      expect(seeded.count('documents'), 'the seed is a real mixed archive').toBe(3);
      expect(seeded.count('document_assets'), 'the attachment row is missing').toBe(0);

      const partial = await verifyImported(bundleA, TARGET, { api: seeded.api });
      expect(partial.ok, 'the partial archive is not complete').toBe(false);
      expect(partial.tables.find((entry) => entry.table === 'documents')?.missing).toBe(3);
      expect(partial.tables.find((entry) => entry.table === 'sources')?.missing).toBe(3);
      expect(partial.tables.find((entry) => entry.table === 'passages')?.missing).toBe(9);
      expect(partial.tables.find((entry) => entry.table === 'document_assets')?.missing).toBe(1);

      const printed = recorder();
      const resume = await importBundle(bundleA, TARGET, {
        api: seeded.api,
        chunkBytes: CHUNK_BYTES,
        print: printed.print,
      });

      expect(resume.inserted.documents, 'only the three missing documents are loaded').toBe(3);
      expect(resume.inserted.sources, 'only their three sources are loaded').toBe(3);
      expect(resume.inserted.passages, 'only their nine passages are loaded').toBe(9);
      expect(resume.inserted.file_objects, 'the seeded file object is not re-sent').toBe(0);
      expect(resume.inserted.document_assets, 'the composite-key row is loaded').toBe(1);
      expect(resume.skippedChunks, 'the committed chunks skip').toBeGreaterThan(0);
      expect(seeded.count('documents')).toBe(bundleA.count('documents'));
      expect(seeded.count('document_assets')).toBe(1);

      const complete = await verifyImported(bundleA, TARGET, { api: seeded.api });
      expect(complete.ok, 'the resumed archive verifies').toBe(true);
    } finally {
      seeded.close();
    }
  });

  it('accepts the stage-managed r2 key and refuses any other change to it', async () => {
    const contentHash = bundleA.rows('file_objects')[0]?.content_hash ?? '';
    archive.write('UPDATE file_objects SET r2_key = ? WHERE id = ?', [
      `files/${contentHash}`,
      FILE_OBJECT_ID,
    ]);

    const afterUpload = await verifyImported(bundleA, TARGET, { api: archive.api });
    expect(afterUpload.ok, 'a proven upload is not a divergence').toBe(true);
    const replay = await importBundle(bundleA, TARGET, {
      api: archive.api,
      chunkBytes: CHUNK_BYTES,
    });
    expect(replay.inserted.file_objects, 'the uploaded row is not re-sent').toBe(0);

    archive.write('UPDATE file_objects SET r2_key = ? WHERE id = ?', [
      'files/00000000000000000000000000000000000000000000000000000000deadbeef',
      FILE_OBJECT_ID,
    ]);
    const wrongKey = await verifyImported(bundleA, TARGET, { api: archive.api });
    expect(wrongKey.ok, 'a key for other bytes is a divergence').toBe(false);
    expect(wrongKey.tables.find((entry) => entry.table === 'file_objects')?.diverged).toBe(1);

    await expect(
      importBundle(bundleA, TARGET, { api: archive.api, chunkBytes: CHUNK_BYTES })
    ).rejects.toMatchObject({ code: 'IMPORT_DESTINATION_DIVERGED' });
  });

  it('compares every moving table, including the composite document_assets key', async () => {
    // One import-owned column per table, each changed under an unchanged key.
    const edits: readonly {
      table: MovingTable;
      column: string;
      key: string;
      value: string;
    }[] = [
      { table: 'documents', column: 'title', key: 'id', value: documentId(3) },
      { table: 'sources', column: 'title', key: 'id', value: sourceId(3) },
      { table: 'passages', column: 'text', key: 'id', value: passageId(4) },
      { table: 'file_objects', column: 'mime_type', key: 'id', value: FILE_OBJECT_ID },
      {
        table: 'document_assets',
        column: 'created_at',
        key: 'document_id',
        value: documentId(0),
      },
    ];

    for (const edit of edits) {
      const before = await archive.digest();
      const original = archive.scalar(
        `SELECT ${edit.column} AS v FROM ${edit.table} WHERE ${edit.key} = ?`,
        [edit.value]
      );
      archive.write(`UPDATE ${edit.table} SET ${edit.column} = ? WHERE ${edit.key} = ?`, [
        'changed under an unchanged key',
        edit.value,
      ]);
      const edited = await archive.digest();
      expect(edited, `${edit.table}: the edit reached the database`).not.toBe(before);

      const verified = await verifyImported(bundleA, TARGET, { api: archive.api });
      const entry = verified.tables.find((candidate) => candidate.table === edit.table);
      expect(verified.ok, `${edit.table}: a changed value is not a match`).toBe(false);
      expect(entry?.diverged, `${edit.table}: exactly one row diverges`).toBe(1);
      expect(entry?.example, `${edit.table}: the divergence names its key`).not.toBeNull();

      let refusal: unknown;
      try {
        await importBundle(bundleA, TARGET, { api: archive.api, chunkBytes: CHUNK_BYTES });
      } catch (error) {
        refusal = error;
      }
      expect(refusal, `${edit.table}: the loader refuses the divergence`).toMatchObject({
        code: 'IMPORT_DESTINATION_DIVERGED',
      });
      expect(await archive.digest(), `${edit.table}: the refusal wrote nothing`).toBe(edited);

      archive.write(`UPDATE ${edit.table} SET ${edit.column} = ? WHERE ${edit.key} = ?`, [
        original,
        edit.value,
      ]);
      expect(await archive.digest(), `${edit.table}: the row is back as the bundle has it`).toBe(
        before
      );
    }

    const restored = await verifyImported(bundleA, TARGET, { api: archive.api });
    expect(restored.ok, 'every table verifies again once the rows are the bundle’s own').toBe(true);
  });

  it('refuses a stored value of a different type even when both stringify the same', async () => {
    // SQLite stores the bytes 0x41 0x42 as a Uint8Array, whose `String(...)` is
    // "65,66" — exactly the text this bundle's title holds. Coercing the stored
    // value would report a wrong-typed row as the bundle's own.
    const sameText = '65,66';
    const dir = join(root, 'typed', 'bundle');
    writeBundle(dir, {
      taken_at: '2026-11-02T00:00:00.000Z',
      rows: corpus({ documentTitle: { index: 1, title: sameText } }),
    });
    const typed = openBundle(dir);

    // The archive holds the same key with its title as a BLOB, not as text.
    archive.write("UPDATE documents SET title = X'4142' WHERE id = ?", [documentId(1)]);

    const verified = await verifyImported(typed, TARGET, { api: archive.api });
    expect(verified.ok, 'a BLOB is not the bundle’s text').toBe(false);
    const documents = verified.tables.find((entry) => entry.table === 'documents');
    expect(documents?.diverged, 'exactly the wrong-typed row diverges').toBe(1);
    expect(documents?.example, 'the divergence names its key').toContain(documentId(1));

    const before = await archive.digest();
    const changes = archive.totalChanges();
    let refusal: unknown;
    try {
      await importBundle(typed, TARGET, { api: archive.api, chunkBytes: CHUNK_BYTES });
    } catch (error) {
      refusal = error;
    }
    expect(refusal, 'the loader refuses the wrong-typed row').toMatchObject({
      code: 'IMPORT_DESTINATION_DIVERGED',
    });
    expect(archive.totalChanges(), 'the refusal wrote nothing').toBe(changes);
    expect(await archive.digest(), 'the archive is unchanged').toBe(before);

    // The control: the same characters as TEXT are the bundle's own row.
    archive.write('UPDATE documents SET title = ? WHERE id = ?', [sameText, documentId(1)]);
    const control = await verifyImported(typed, TARGET, { api: archive.api });
    expect(control.ok, 'the identical text is not a divergence').toBe(true);
  });

  it('refuses a repeated bundle key across a comparison page before writing anything', async () => {
    // A row the bundle does not name sits in the archive. 101 bundle documents
    // put one key on the first comparison page and the same key on the second
    // (D1_MAX_BOUND_PARAMS is 100): the shape that used to count one stored row
    // twice and hide this extra row from the preflight.
    archive.write("INSERT INTO documents (id, status, created_at) VALUES (?, 'ready', ?)", [
      '90000000-0000-4000-8000-000000000001',
      isoAt(DOCUMENTS),
    ]);
    const before = await archive.digest();
    const changes = archive.totalChanges();

    const rows = corpus();
    const documents = [...rows.documents] as Record<string, unknown>[];
    const template = documents[0] as Record<string, unknown>;
    for (let index = DOCUMENTS; index < 100; index += 1) {
      documents.push({
        ...template,
        id: documentId(index),
        title: `Document ${String(index)}`,
        content: bodyFor(index),
        file_path: `docs/${String(index)}.md`,
        is_public: 0,
        share_token: null,
        updated_at: isoAt(index),
        created_at: isoAt(index),
      });
    }
    // The 101st line repeats line 1's key, on the second comparison page.
    documents.push({ ...(documents[0] as Record<string, unknown>) });

    const dir = join(root, 'duplicate', 'bundle');
    writeBundle(dir, {
      taken_at: '2026-11-02T00:00:00.000Z',
      rows: { ...rows, documents },
    });
    const duplicated = openBundle(dir);
    expect(duplicated.count('documents'), 'the duplicate really crosses the page cap').toBe(101);

    let refusal: unknown;
    try {
      await importBundle(duplicated, TARGET, { api: archive.api, chunkBytes: CHUNK_BYTES });
    } catch (error) {
      refusal = error;
    }
    expect(refusal, 'a repeated bundle key is refused').toMatchObject({
      code: 'IMPORT_DUPLICATE_KEY',
    });
    const failure = refusal as Error;
    expect(failure.message, 'the refusal names the table').toContain('documents');
    expect(failure.message, 'the refusal names the repeated key').toContain(documentId(0));
    expect(archive.totalChanges(), 'a duplicate is refused before its first write').toBe(changes);
    expect(await archive.digest(), 'the destination is unchanged').toBe(before);
  });

  it('refuses a repeated bundle key on an empty archive before its first write', async () => {
    const empty = openLocalArchive();
    try {
      const rows = corpus();
      const documents = [...rows.documents] as Record<string, unknown>[];
      documents.push({ ...(documents[3] as Record<string, unknown>) });

      const dir = join(root, 'duplicate-empty', 'bundle');
      writeBundle(dir, {
        taken_at: '2026-11-02T00:00:00.000Z',
        rows: { ...rows, documents },
      });
      const duplicated = openBundle(dir);

      const before = await empty.digest();
      const changes = empty.totalChanges();
      let refusal: unknown;
      try {
        await importBundle(duplicated, TARGET, { api: empty.api, chunkBytes: CHUNK_BYTES });
      } catch (error) {
        refusal = error;
      }

      expect(refusal, 'a duplicate is refused on an empty target too').toMatchObject({
        code: 'IMPORT_DUPLICATE_KEY',
      });
      expect(empty.totalChanges(), 'nothing was written').toBe(changes);
      expect(await empty.digest(), 'the empty archive is unchanged').toBe(before);
      for (const table of MOVING) {
        expect(empty.count(table), `${table} is still empty`).toBe(0);
      }
    } finally {
      empty.close();
    }
  });

  it('checks a later table before writing an earlier table’s missing row', async () => {
    // Seeded directly: every row except document 3 exists, and passage 2 holds a
    // different body under the key the bundle names. Nothing the importer wrote
    // is involved, so a per-table compare-then-load pipeline would fill document
    // 3 before it ever looked at passages.
    const seeded = openLocalArchive();
    try {
      const rows = corpus();
      const documents = (rows.documents as Record<string, unknown>[]).filter(
        (row) => String(row.id) !== documentId(3)
      );
      const passages = (rows.passages as Record<string, unknown>[]).map((row) =>
        String(row.id) === passageId(2)
          ? { ...row, text: 'a different passage body under the same key' }
          : row
      );
      seedRows(seeded, 'documents', documents);
      seedRows(seeded, 'sources', rows.sources as Record<string, unknown>[]);
      seedRows(seeded, 'passages', passages);
      seedRows(seeded, 'file_objects', rows.file_objects as Record<string, unknown>[]);
      seedRows(seeded, 'document_assets', rows.document_assets as Record<string, unknown>[]);
      expect(seeded.count('documents'), 'the earlier table is missing exactly one row').toBe(
        bundleA.count('documents') - 1
      );

      const before = await seeded.digest();
      const changes = seeded.totalChanges();

      let refusal: unknown;
      try {
        await importBundle(bundleA, TARGET, { api: seeded.api, chunkBytes: CHUNK_BYTES });
      } catch (error) {
        refusal = error;
      }

      expect(refusal, 'the later divergence refuses the whole import').toMatchObject({
        code: 'IMPORT_DESTINATION_DIVERGED',
      });
      const failure = refusal as Error;
      expect(failure.message, 'the refusal names the later table').toContain('passages');
      expect(failure.message, 'the refusal names the row').toContain(passageId(2));
      expect(seeded.totalChanges(), 'the import attempt changed no row').toBe(changes);
      expect(await seeded.digest(), 'every stored value is unchanged').toBe(before);
      expect(seeded.count('documents'), 'the earlier missing row was not filled first').toBe(
        bundleA.count('documents') - 1
      );
    } finally {
      seeded.close();
    }
  });
});
