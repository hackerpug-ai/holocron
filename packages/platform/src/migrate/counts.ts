/**
 * MOVE-006 — `countSides`: each moving content type's source count beside its
 * destination count, read from the two stores at the moment of the command.
 *
 * The source is the snapshot's restored Postgres, read through `openSource` in a
 * read-only transaction. The destination is the named archive environment's own
 * D1, R2 bucket and Vectorize index: the seven row counts MOVE-011's
 * `readDestination` reports, plus the two identity checks a count alone cannot
 * make.
 *
 * Three rules this module exists for:
 *
 * - **A file object counts only when its bytes are there.** A `file_objects` row
 *   is a claim; the object counts only when the environment's bucket really holds
 *   that `r2_key` at the row's `byte_size`. A D1 row whose object was deleted by
 *   hand is therefore not counted, which is what makes gate step 26 read
 *   `file objects  3  2  differs`.
 * - **Search vectors are compared by id, never by count.** The row is `same` only
 *   when the set of vector ids equals the set of D1 passage ids (OBL-MIGR01-6):
 *   a right-sized index of wrong ids is a difference, and the clause names how
 *   many passages have no vector and how many vectors have no passage.
 * - **Share tokens are compared by SHR-001, never by count.** The share rows are
 *   `SOURCE_SHARE_LINKS_SQL` on the snapshot and `DESTINATION_SHARE_LINKS_SQL` on
 *   D1, compared by `compareShareLinks()`; the row's `same` is that comparison's
 *   `matches`, so a carried link turned private reads `differs` with both counts
 *   equal.
 *
 * Nothing here writes to either side, and nothing here reads the runner's
 * checkpoint or log: a count is the store's answer, not this run's memory of it.
 *
 * The destination's D1 is read through the archive lane's own D1 client
 * (`createCfApi().rows`), with the same SELECT-only guard MOVE-011's reader
 * applies, so there is one transport to D1 rather than a second one written here.
 */
import { resolve } from 'node:path';
import { LEFT_ON_OLD_SYSTEM, MOVING_TABLES, type MovingTable } from './bundle.ts';
import { type Destination, PRODUCTION_REFUSAL, readDestination } from './destination.ts';
import { doorFor } from './known-answers.ts';
import { archiveTarget, type CfApi, createCfApi } from './load/cf-api.ts';
import {
  compareShareLinks,
  DESTINATION_SHARE_LINKS_SQL,
  type ShareLinkComparison,
  type ShareLinkRow,
  SOURCE_SHARE_LINKS_SQL,
} from './share-links.ts';
import { readSnapshotManifest, type SnapshotManifest } from './snapshot-layout.ts';
import { MIGRATE_EXIT, MigrateError, type MigrateSource, openSource } from './source.ts';

/**
 * The rows the report prints, in table order: every moving table under the name
 * a person reads, then the two checks that carry their own identity rule.
 */
export const COUNT_TYPES = [
  'documents',
  'sources',
  'passages',
  'attachments',
  'file objects',
  'share tokens',
  'search vectors',
] as const;

export type CountType = (typeof COUNT_TYPES)[number];

/**
 * The moving tables one count can answer on its own. `attachments` is
 * `document_assets`; `file objects` is deliberately absent, because a D1 row is
 * not proof its bytes are there — that row joins the bucket listing below, and
 * the two identity rows follow it.
 */
const COUNT_SOURCES: readonly { readonly type: CountType; readonly table: MovingTable }[] = [
  { type: 'documents', table: 'documents' },
  { type: 'sources', table: 'sources' },
  { type: 'passages', table: 'passages' },
  { type: 'attachments', table: 'document_assets' },
];

/** One table row: both counts, the verdict, and the sentence after the verdict. */
export interface CountRow {
  readonly type: CountType;
  readonly source: number;
  readonly destination: number;
  /** True only when this row's own rule says the two sides agree. */
  readonly same: boolean;
  /** What the row says after `same`/`differs`; empty for the plain moving tables. */
  readonly detail: string;
}

/** One group of tables the new archive has no home for, with the source's count. */
export interface LeftBehindCount {
  readonly type: string;
  /** Every row the group's tables hold on the source. */
  readonly count: number;
  readonly why: string;
  /** Each table the group names, with the rows it holds, in the group's order. */
  readonly tables: readonly { readonly table: string; readonly count: number }[];
}

/** The creation-writer count: imported documents, and those naming a writer. */
export interface CreationWriterCount {
  readonly documents: number;
  readonly withWriter: number;
}

/** The vector identity: passage ids on D1 against vector ids in the index. */
export interface VectorIdentity {
  /** How many passages the destination's D1 holds. */
  readonly passages: number;
  /** How many ids the destination's index holds. */
  readonly vectors: number;
  /** Passage ids the index has no vector for, sorted. */
  readonly missing: readonly string[];
  /** Vector ids no passage claims, sorted. */
  readonly extra: readonly string[];
}

/** Both stores' share links, as SHR-001 compares them, and the titles to name them. */
export interface ShareSides {
  /** `compareShareLinks()`'s answer, unchanged. */
  readonly comparison: ShareLinkComparison;
  /** A title for every document a difference names, when either side has one. */
  readonly titles: Readonly<Record<string, string>>;
}

/** Everything one `countSides` call read: the rows, and what the report needs beside them. */
export interface CountSides {
  readonly rows: readonly CountRow[];
  readonly leftOnOldSystem: readonly LeftBehindCount[];
  readonly creationWriter: CreationWriterCount;
  readonly shareLinks: ShareLinkComparison;
  readonly shareTitles: Readonly<Record<string, string>>;
  readonly vectors: VectorIdentity;
  readonly source: { readonly snapshot: string; readonly takenAt: string };
  readonly destination: {
    readonly env: string;
    readonly d1: string;
    readonly door: string;
    readonly bucket: string;
    readonly index: string;
  };
}

/** Every `file_objects` row the destination holds, and the size it claims. */
const FILE_OBJECT_ROWS_SQL = 'SELECT id, r2_key, byte_size FROM file_objects ORDER BY id';

/** Every imported document, and how many of them name a creation writer. */
const CREATION_WRITER_SQL =
  "SELECT count(*) AS documents, sum(CASE WHEN writer_client_id IS NOT NULL AND writer_client_id <> '' THEN 1 ELSE 0 END) AS with_writer FROM documents";

/** Every passage id the destination's D1 holds. */
const DESTINATION_PASSAGE_IDS_SQL = 'SELECT id FROM passages ORDER BY id';

/** A document id reaches a statement only in the shape an id is stored in. */
const SAFE_ID = /^[A-Za-z0-9_.:-]{1,128}$/;

/** Refuses any statement that is not a read, exactly as MOVE-011's reader does. */
function assertSelect(statement: string): void {
  if (!/^\s*SELECT\b/i.test(statement)) {
    throw new MigrateError(
      `holocron reads the archive with SELECT only, and refuses: ${statement}`,
      MIGRATE_EXIT.couldNotCheck
    );
  }
}

/** One D1 statement's rows, through the archive lane's own D1 client. */
async function d1Rows<T extends Record<string, unknown>>(
  api: CfApi,
  databaseId: string,
  statement: string
): Promise<T[]> {
  assertSelect(statement);
  try {
    return await api.rows<T>(databaseId, statement);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new MigrateError(
      `the rehearsal archive's D1 could not answer (${message})`,
      MIGRATE_EXIT.couldNotCheck
    );
  }
}

/** The refusal a production or unknown-environment call earns, or a could-not-check. */
function destinationFailure(error: unknown): MigrateError {
  if (error instanceof MigrateError) return error;
  const message = error instanceof Error ? error.message : String(error);
  const refused = message.startsWith(PRODUCTION_REFUSAL);
  return new MigrateError(message, refused ? MIGRATE_EXIT.refused : MIGRATE_EXIT.couldNotCheck);
}

/** The snapshot's own manifest, with a malformed directory refused by name. */
function snapshotManifest(snapshotDir: string): SnapshotManifest {
  try {
    return readSnapshotManifest(snapshotDir);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new MigrateError(
      `--snapshot ${snapshotDir} is not a snapshot this run can read (${message})`,
      MIGRATE_EXIT.refused
    );
  }
}

/** One `count(*)` on the snapshot, read in a read-only transaction. */
async function countOn(source: MigrateSource, statement: string): Promise<number> {
  const rows = await source.query<{ n: string }>(statement);
  const count = Number(rows[0]?.n ?? 0);
  if (!Number.isFinite(count)) {
    throw new MigrateError(
      `the snapshot answered no numeric count for: ${statement}`,
      MIGRATE_EXIT.couldNotCheck
    );
  }
  return count;
}

/** Every moving table's row count on the snapshot, plus the two identity inputs. */
async function sourceCounts(source: MigrateSource): Promise<{
  readonly tables: Readonly<Record<MovingTable, number>>;
  readonly shareTokens: number;
  readonly vectors: number;
}> {
  const tables = {} as Record<MovingTable, number>;
  for (const table of MOVING_TABLES) {
    tables[table] = await countOn(source, `select count(*)::bigint as n from public."${table}"`);
  }
  const shareTokens = await countOn(
    source,
    'select count(*)::bigint as n from public.documents where share_token is not null'
  );
  const vectors = await countOn(
    source,
    'select count(*)::bigint as n from public.passages where embedding is not null'
  );
  return { tables, shareTokens, vectors };
}

/** Each group's rows on the snapshot, table by table and summed across the group. */
async function leftBehindCounts(source: MigrateSource): Promise<readonly LeftBehindCount[]> {
  const counts: LeftBehindCount[] = [];
  for (const entry of LEFT_ON_OLD_SYSTEM) {
    const tables: { table: string; count: number }[] = [];
    for (const table of entry.tables) {
      const rows = await countOn(source, `select count(*)::bigint as n from public."${table}"`);
      tables.push({ table, count: rows });
    }
    counts.push({
      type: entry.label,
      count: tables.reduce((total, table) => total + table.count, 0),
      why: entry.reason,
      tables,
    });
  }
  return counts;
}

/** A share-link row as either store hands it back, or null when it is not one. */
function shareRowOf(value: Record<string, unknown>): ShareLinkRow | null {
  const id = value.id;
  const token = value.share_token;
  if (typeof id !== 'string' || id === '') return null;
  if (typeof token !== 'string' || token === '') return null;
  const live = value.is_public;
  return {
    id,
    share_token: token,
    is_public: typeof live === 'boolean' || typeof live === 'number' ? live : null,
  };
}

/** A title for every id, from the snapshot first and from D1 for anything it lacks. */
function titlesStatement(ids: readonly string[]): string | null {
  const safe = ids.filter((id) => SAFE_ID.test(id));
  if (safe.length === 0) return null;
  return safe.map((id) => `'${id}'`).join(', ');
}

async function titlesFor(
  ids: readonly string[],
  source: MigrateSource,
  api: CfApi,
  databaseId: string
): Promise<Readonly<Record<string, string>>> {
  const titles: Record<string, string> = {};
  if (ids.length === 0) return titles;

  const list = titlesStatement(ids);
  if (list === null) return titles;

  const fromSource = await source.query<{ id: string; title: string | null }>(
    `select id::text as id, title from public.documents where id::text in (${list})`
  );
  for (const row of fromSource) {
    if (typeof row.title === 'string' && row.title !== '') titles[row.id] = row.title;
  }

  const missing = ids.filter((id) => titles[id] === undefined && SAFE_ID.test(id));
  if (missing.length === 0) return titles;
  const rest = titlesStatement(missing);
  if (rest === null) return titles;
  const fromArchive = await d1Rows<{ id: string; title: string | null }>(
    api,
    databaseId,
    `SELECT id, title FROM documents WHERE id IN (${rest})`
  );
  for (const row of fromArchive) {
    if (typeof row.title === 'string' && row.title !== '' && titles[row.id] === undefined) {
      titles[row.id] = row.title;
    }
  }
  return titles;
}

/**
 * A `file_objects` row the destination really holds: its D1 row exists AND the
 * bucket returns that `r2_key` at the row's own byte size.
 */
function objectPresent(
  row: Record<string, unknown>,
  objects: ReadonlyMap<string, number>
): boolean {
  const key = typeof row.r2_key === 'string' && row.r2_key !== '' ? row.r2_key : null;
  if (key === null) return false;
  const size = objects.get(key);
  if (size === undefined) return false;
  const claimed = typeof row.byte_size === 'number' ? row.byte_size : null;
  return claimed === null || claimed === size;
}

/** The counts of an id set against another, sorted, so a clause can name them. */
function difference(left: readonly string[], right: ReadonlySet<string>): string[] {
  return left.filter((id) => !right.has(id)).sort();
}

/** The share-token row's sentence, from SHR-001's answer. */
function shareDetail(comparison: ShareLinkComparison, countsEqual: boolean): string {
  if (!countsEqual) return '';
  if (comparison.matches) {
    return `${comparison.identical} of ${comparison.source} links identical (same token, same document, same live state)`;
  }
  const changed = comparison.differences.length;
  return changed === 1 ? '1 link changed' : `${String(changed)} links changed`;
}

/** The vector row's sentence, from the two id sets. */
function vectorDetail(identity: VectorIdentity, countsEqual: boolean): string {
  if (!countsEqual) return '';
  if (identity.missing.length === 0 && identity.extra.length === 0) {
    return 'every id matches a passage';
  }
  return `${String(identity.missing.length)} passages have no vector, ${String(
    identity.extra.length
  )} vectors have no passage`;
}

/**
 * The `search vectors` row: equal counts are never enough on their own.
 *
 * `same` is the count comparison AND both id lists empty, so a right-sized index
 * of wrong ids reads `differs` and the clause names how many passages have no
 * vector and how many vectors have no passage (OBL-MIGR01-6). The row is built
 * here rather than inline so the identity branch can be pinned on the pure
 * comparison, with no index and no service:
 * `tests/unit/migrate-parity-identity.test.ts`.
 */
export function vectorRow(sourceVectors: number, identity: VectorIdentity): CountRow {
  const countsEqual = sourceVectors === identity.vectors;
  return {
    type: 'search vectors',
    source: sourceVectors,
    destination: identity.vectors,
    same: countsEqual && identity.missing.length === 0 && identity.extra.length === 0,
    detail: vectorDetail(identity, countsEqual),
  };
}

/**
 * Reads both stores and answers every row, the left-behind groups, the creation
 * writer and the two identity checks.
 *
 * Order is part of what this guarantees: `readDestination` runs first, so a call
 * with no environment (or an environment the archive does not declare) is refused
 * by MOVE-011's own sentence before a cluster starts and before a byte is read.
 */
export async function countSides(options: {
  readonly snapshot: string;
  readonly env: string;
}): Promise<CountSides> {
  const snapshotDir = resolve(options.snapshot);
  const manifest = snapshotManifest(snapshotDir);

  let destination: Destination;
  try {
    destination = await readDestination(options.env);
  } catch (error) {
    throw destinationFailure(error);
  }

  const target = archiveTarget(options.env);
  const api = createCfApi({ accountId: destination.accountId });
  const databaseId = target.databaseId;

  const destinationShareRows = (
    await d1Rows<Record<string, unknown>>(api, databaseId, DESTINATION_SHARE_LINKS_SQL)
  )
    .map(shareRowOf)
    .filter((row): row is ShareLinkRow => row !== null);

  const fileRows = await d1Rows<Record<string, unknown>>(api, databaseId, FILE_OBJECT_ROWS_SQL);
  const writerRows = await d1Rows<{ documents?: unknown; with_writer?: unknown }>(
    api,
    databaseId,
    CREATION_WRITER_SQL
  );
  const passageRows = await d1Rows<{ id?: unknown }>(api, databaseId, DESTINATION_PASSAGE_IDS_SQL);
  const destinationPassageIds = passageRows
    .map((row) => (typeof row.id === 'string' ? row.id : null))
    .filter((id): id is string => id !== null);

  const objects = new Map(destination.r2Objects.map((object) => [object.key, object.size]));
  const presentObjects = fileRows.filter((row) => objectPresent(row, objects));

  const writerCount = Number(writerRows[0]?.documents ?? 0);
  const withWriter = Number(writerRows[0]?.with_writer ?? 0);
  if (!Number.isFinite(writerCount) || !Number.isFinite(withWriter)) {
    throw new MigrateError(
      `the rehearsal archive's D1 answered no numeric creation-writer count (${JSON.stringify(
        writerRows
      )})`,
      MIGRATE_EXIT.couldNotCheck
    );
  }

  const vectorIds = destination.vectorIds;
  const vectorSet = new Set(vectorIds);
  const passageSet = new Set(destinationPassageIds);
  const vectors: VectorIdentity = {
    passages: destinationPassageIds.length,
    vectors: vectorIds.length,
    missing: difference(destinationPassageIds, vectorSet),
    extra: difference(vectorIds, passageSet),
  };

  const source = await openSource(snapshotDir);
  try {
    const sourceCountsRead = await sourceCounts(source);
    const leftOnOldSystem = await leftBehindCounts(source);
    const sourceShareRows = (await source.query(SOURCE_SHARE_LINKS_SQL))
      .map(shareRowOf)
      .filter((row): row is ShareLinkRow => row !== null);
    const comparison = compareShareLinks(sourceShareRows, destinationShareRows);
    const shareTitles = await titlesFor(
      comparison.differences.map((entry) => entry.document_id),
      source,
      api,
      databaseId
    );

    const rows: CountRow[] = [];
    const tableRows = COUNT_SOURCES.map((entry): CountRow => {
      const from = sourceCountsRead.tables[entry.table];
      const to = destination.tables[entry.table];
      return { type: entry.type, source: from, destination: to, same: from === to, detail: '' };
    });
    rows.push(...tableRows);

    const sourceFileObjects = sourceCountsRead.tables.file_objects;
    const destinationFileObjects = presentObjects.length;
    rows.push({
      type: 'file objects',
      source: sourceFileObjects,
      destination: destinationFileObjects,
      same: sourceFileObjects === destinationFileObjects,
      detail: '',
    });

    const shareCountsEqual = sourceShareRows.length === destinationShareRows.length;
    rows.push({
      type: 'share tokens',
      source: sourceShareRows.length,
      destination: destinationShareRows.length,
      same: shareCountsEqual && comparison.matches,
      detail: shareDetail(comparison, shareCountsEqual),
    });

    rows.push(vectorRow(sourceCountsRead.vectors, vectors));

    return {
      rows: ordered(rows),
      leftOnOldSystem,
      creationWriter: { documents: writerCount, withWriter },
      shareLinks: comparison,
      shareTitles,
      vectors,
      source: { snapshot: snapshotDir, takenAt: manifest.taken_at },
      destination: {
        env: destination.env,
        d1: destination.database,
        door: doorFor(destination.env),
        bucket: destination.bucket,
        index: destination.index,
      },
    };
  } finally {
    await source.close();
  }
}

/**
 * The rows in table order.
 *
 * `COUNT_TYPES` is the one statement of that order, so a connector that appends
 * rows in another sequence cannot quietly reorder the operator's table.
 */
function ordered(rows: readonly CountRow[]): CountRow[] {
  return [...rows].sort(
    (left, right) => COUNT_TYPES.indexOf(left.type) - COUNT_TYPES.indexOf(right.type)
  );
}
