/**
 * MOVE-008 — `holo migrate delta-time`: how long the cutover's catch-up copy takes.
 *
 * Sprint 07 pauses writes for at most ten minutes while the catch-up copy carries
 * the rows the old system wrote since the snapshot (00-planning-defaults.md,
 * Cutover write pause). This command measures that copy against a full rehearsal
 * archive, so Sprint 07 holds a number against its bound instead of an estimate.
 *
 * It is a MEASUREMENT, not a verdict: a total inside the pause and a total beyond
 * it both exit 0, and the printed line states the number beside the bound in
 * seconds and in minutes. The one thing it refuses to do is leave the archive
 * different from how it found it.
 *
 * The run is five legs, timed one at a time:
 *
 * 1. `export` — MOVE-005's export reads the window `[watermark − n days,
 *    watermark]` into `<snapshot>/delta/bundle`. The window's rows are one set,
 *    written once: the ids this bundle holds are exactly the ids the next legs
 *    remove and copy back.
 * 2. `delta import` — LOAD-003's `applyDelta` copies that bundle into the
 *    archive, and its per-table rows per second are printed with the leg. There
 *    is no second copy path here, and no reduced one.
 * 3. `files` — the window's R2 objects are deleted first, then the registered
 *    `r2-upload` stage (LOAD-004) runs through MOVE-011's stage runner: its
 *    verify finds the gap and its run uploads exactly those objects, hashing each
 *    one back.
 * 4. `vectors` — the wait for the embedding jobs `applyDelta` queued, until every
 *    one is `complete`. The rehearsal Worker's minute cron makes them through
 *    Workers AI; this is the leg a cutover pause really spends its minutes on.
 * 5. `counts` — MOVE-006's `countSides` polled until every type is equal, bounded
 *    at five minutes because Vectorize applies deletes and upserts
 *    asynchronously. A count still unequal then exits 1 naming the type.
 *
 * What makes the replay real, and what the removal must therefore get right:
 *
 * - The window's D1 rows go through LOAD-001's D1 REST client in one ordered
 *   batch per group: its embedding jobs first (so nothing claims a document that
 *   is about to vanish), then its passages, then exactly those passages'
 *   `vector_tombstones` rows, then its sources, then its documents. The tombstone
 *   rows are removed in the same run as the passages that fired them: the Worker
 *   drains 100 tombstones a pass BEFORE it embeds, so a tombstone drained after
 *   its passage's new vector exists would delete that new vector and the move
 *   would read `move: not done` (packages/archive/src/embedding/worker.ts).
 * - The window's vectors are deleted here, by id, so the index is honest about
 *   what the replay has to rebuild.
 * - The window's R2 objects are deleted with `wrangler r2 object delete --remote`,
 *   and the registered `r2-upload` stage puts them back.
 * - `document_assets` and `file_objects` rows are NOT deleted: `applyDelta`
 *   writes neither, so a row this run deleted would never return and parity's
 *   attachments count would differ.
 *
 * The full bundle under `<snapshot>/bundle/` is never touched: the window's
 * export writes `<snapshot>/delta/bundle` by naming that directory, because
 * MOVE-005's `EXPORT_STAGE` verify compares `<snapshot>/bundle` with the snapshot
 * and a window written there would break it. It is the same exporter reading the
 * same snapshot with a window — never a second exporter.
 *
 * Every refusal happens before any request is built (lead ruling F2): no `--env`,
 * `--env production`, `--env preview`, and an environment
 * `packages/archive/wrangler.jsonc` does not name all exit 2 with a sentence the
 * operator can act on.
 */
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { type BundleReader, openBundle } from './bundle.ts';
import { type CountSides, countSides } from './counts.ts';
import { PRODUCTION_REFUSAL } from './destination.ts';
import { exportSnapshot, formatCount } from './export.ts';
import {
  type ArchiveConfig,
  type ArchiveTarget,
  archiveTarget,
  type CfApi,
  createCfApi,
  type D1Statement,
  readArchiveConfig,
} from './load/cf-api.ts';
import { applyDelta, type DeltaReport } from './load/d1-delta.ts';
import { fileObjectKey, R2_UPLOAD_STAGE } from './load/r2-upload.ts';
import { readSnapshotManifest, SNAPSHOT_MANIFEST_FILE, snapshotPaths } from './snapshot-layout.ts';
import { MIGRATE_EXIT, MigrateError } from './source.ts';
import { runStages } from './stages.ts';

/** The directory inside a snapshot the window's own export writes. */
export const DELTA_DIR = 'delta';

/** The record of the measurement, beside the snapshot it measured. */
export const DELTA_TIMING_FILE = 'delta-timing.json';

/** The cutover's write pause, which Sprint 07 is held to (never a pass claim). */
export const CUTOVER_BOUND_SECONDS = 600;

/** The bound as a person reads it, in the sentence the total line completes. */
export const CUTOVER_PAUSE = 'the 10-minute cutover pause';

/** The window a run measures when the operator does not name one. */
export const DEFAULT_DAYS = 7;

/** The environments a rehearsal command never writes: production and its preview. */
export const REFUSED_ENVIRONMENTS: readonly string[] = ['production', 'preview'];

/** How a `delta-time` call is spelled. */
export const DELTA_TIME_USAGE =
  'holo migrate delta-time --snapshot <dir> --env <name> --days <n> [--json]';

/** The refusal `--env preview` earns: a preview stack is never written either. */
export const PREVIEW_REFUSAL =
  'holo migrate delta-time: preview is never written by a rehearsal command; pass --env <rehearsal stack>';

/** How long the counts may take to become equal: LOAD-005's verifier bound. */
export const COUNT_BUDGET_MS = 300_000;

/** How often the counts are read while they settle. */
export const COUNT_POLL_MS = 10_000;

/** How long the embedding jobs may take: the gate allows the Worker 120 minutes. */
export const VECTOR_BUDGET_MS = 7_200_000;

/** How often the embedding jobs are read while they run. */
export const VECTOR_POLL_MS = 15_000;

/**
 * How many values one D1 statement may bind.
 *
 * Mirrors `MAX_BOUND_PARAMETERS` in LOAD-003's `d1-delta.ts`, which itself mirrors
 * the archive's own cap: a delete of many ids is cut into statements rather than
 * sent as one list, and every id is still deleted.
 */
export const MAX_BOUND_PARAMETERS = 90;

/**
 * How many statements one batch carries.
 *
 * A batch is one transaction, which is what makes a kill mid-removal leave a
 * document whole; the count is small enough that a batch's body stays well inside
 * D1's request limit even when every statement binds ninety 36-character ids.
 */
export const STATEMENTS_PER_BATCH = 16;

/** The five legs, in the order the run times them and the transcript prints them. */
export const DELTA_LEGS = ['export', 'delta import', 'files', 'vectors', 'counts'] as const;

/** One timed leg. */
export type DeltaLeg = (typeof DELTA_LEGS)[number];

/** The window this run replays: `[watermark − days, watermark]`. */
export interface DeltaWindow {
  /** The whole days before the snapshot the window covers. */
  readonly days: number;
  /** The window's first instant, ISO 8601, inclusive. */
  readonly since: string;
  /** The snapshot's watermark, exclusive — the old system's clock at copy time. */
  readonly until: string;
  /** The watermark exactly as the snapshot recorded it. */
  readonly watermark: string;
}

/** Each moving table's rows in the window bundle. */
export interface DeltaRows {
  readonly documents: number;
  readonly sources: number;
  readonly passages: number;
  readonly attachments: number;
  readonly file_objects: number;
}

/** What the removal took out of the archive, so the transcript can say it. */
export interface RemovedRows {
  readonly documents: number;
  readonly sources: number;
  readonly passages: number;
  readonly file_objects: number;
  readonly vectors: number;
  readonly tombstones: number;
  readonly embedding_jobs: number;
}

/** One table's rows per second, as LOAD-003 measured them. */
export interface DeltaTableRate {
  readonly table: string;
  readonly rows: number;
  readonly rows_per_second: number;
}

/** Everything one run measured, and everything it changed. */
export interface DeltaTimingReport {
  /** The snapshot directory that was measured, absolute. */
  readonly snapshot: string;
  /** The archive environment that was written. */
  readonly env: string;
  /** The window bundle the rows were replayed from, absolute. */
  readonly windowBundle: string;
  /** The record this run wrote, absolute. */
  readonly timing_file: string;
  readonly window: DeltaWindow;
  readonly rows: DeltaRows;
  /** LOAD-003's own numbers: what it considered changed and new, and what it sent. */
  readonly replayed: {
    readonly documents_changed: number;
    readonly documents_new: number;
    readonly statements_sent: number;
  };
  /** LOAD-003's per-table rows per second, printed with the `delta import` leg. */
  readonly tables: readonly DeltaTableRate[];
  /** Seconds per leg, measured with one clock around each leg alone. */
  readonly seconds: Readonly<Record<DeltaLeg, number>>;
  /** The five legs summed, in whole seconds — the number the bound is read against. */
  readonly total_seconds: number;
  readonly bound_seconds: number;
  readonly inside_bound: boolean;
  /** Seconds beyond the bound; 0 when the total is inside it. */
  readonly over_by_seconds: number;
  /** The removal, which is what makes the replay real and is not part of the copy. */
  readonly removed: RemovedRows;
  readonly removal_seconds: number;
  /** The embedding wait: the jobs `applyDelta` queued, and how long they took. */
  readonly vectors: {
    readonly documents: number;
    readonly jobs: Readonly<Record<string, number>>;
  };
}

/** What one run is given. */
export interface DeltaTimingOptions {
  /** The snapshot directory whose restored cluster and bytes the window reads. */
  readonly snapshot: string;
  /** The archive environment to write. Never production, never preview. */
  readonly env: string;
  /** The whole days before the watermark the window covers. */
  readonly days?: number;
  /** Where the human transcript's lines go. */
  readonly print?: (line: string) => void;
  /** True when the caller prints a JSON document itself and wants no prose. */
  readonly quiet?: boolean;
  /** The clock the legs are timed with; `performance.now()` when omitted. */
  readonly now?: () => number;
  /** How long the counts may take to settle. */
  readonly countBudgetMs?: number;
  /** How long the embedding jobs may take. */
  readonly vectorBudgetMs?: number;
  /** How long one poll waits before asking again. */
  readonly pollMs?: number;
}

// ── the window ─────────────────────────────────────────────────────────────

/**
 * `[watermark − days, watermark]`, or the refusal that names what is wrong.
 *
 * The watermark is the snapshot's own record of the old system's clock at copy
 * time, so the window is measured against the moment that was copied — never
 * against the instant the operator typed the command.
 */
export function deltaWindow(watermark: string, days: number): DeltaWindow {
  if (!Number.isInteger(days) || days < 1) {
    throw new MigrateError(
      `--days '${String(days)}' is not a whole number of days, 1 or more. ${DELTA_TIME_USAGE}`,
      MIGRATE_EXIT.refused
    );
  }
  const at = Date.parse(watermark);
  if (Number.isNaN(at)) {
    throw new MigrateError(
      `the snapshot's watermark '${watermark}' is not a time this run can read, so it has no window`,
      MIGRATE_EXIT.refused
    );
  }
  return {
    days,
    since: new Date(at - days * 86_400_000).toISOString(),
    until: watermark,
    watermark,
  };
}

/** Where a snapshot's window bundle lives: `<snapshot>/delta/bundle`. */
export interface DeltaViewPaths {
  /** The window's root: `<snapshot>/delta`. */
  readonly dir: string;
  /** The window bundle the export writes. */
  readonly bundle: string;
}

/** The paths of the window view one snapshot owns. */
export function deltaViewPaths(snapshotDir: string): DeltaViewPaths {
  const root = path.resolve(snapshotDir);
  const dir = path.join(root, DELTA_DIR);
  return {
    dir,
    bundle: path.join(dir, 'bundle'),
  };
}

/**
 * Empty the window's bundle so this run's rows are the only ones in it.
 *
 * The exporter reads the snapshot the operator named and writes its rows where it
 * is told, so nothing here has to look like a snapshot: `bundleDir` is the whole
 * difference between the full bundle and this one.
 */
export function prepareDeltaView(snapshotDir: string): DeltaViewPaths {
  const paths = deltaViewPaths(snapshotDir);
  // The window bundle holds exactly this run's rows: a leftover part from an
  // earlier, wider window would silently replay rows that are not in this one.
  rmSync(paths.bundle, { recursive: true, force: true });
  mkdirSync(paths.dir, { recursive: true });
  return paths;
}

// ── the removal ────────────────────────────────────────────────────────────

/** One bundle's rows, as the removal needs them: ids and the two digests. */
interface WindowIds {
  readonly documents: readonly string[];
  readonly sources: readonly string[];
  readonly passages: readonly string[];
  readonly fileObjects: readonly string[];
}

/** Every id the window bundle holds, read once from the bundle it wrote. */
export function windowIds(bundle: BundleReader): WindowIds {
  const ids = (table: 'documents' | 'sources' | 'passages'): string[] =>
    bundle.rows(table).map((row) => String((row as { id: unknown }).id));
  return {
    documents: ids('documents'),
    sources: ids('sources'),
    passages: ids('passages'),
    fileObjects: bundle
      .rows('file_objects')
      .map((row) => String((row as { content_hash: unknown }).content_hash)),
  };
}

/** The rows cut so one statement binds no more than D1 accepts. */
function chunks(ids: readonly string[]): readonly (readonly string[])[] {
  const out: string[][] = [];
  for (let start = 0; start < ids.length; start += MAX_BOUND_PARAMETERS) {
    out.push(ids.slice(start, start + MAX_BOUND_PARAMETERS));
  }
  return out;
}

/** One `DELETE … WHERE <column> IN (…)` per chunk, or nothing when the set is empty. */
function deleteStatement(
  sql: (placeholders: string) => string,
  ids: readonly string[]
): D1Statement[] {
  return chunks(ids).map((chunk) => ({
    sql: sql(chunk.map(() => '?').join(', ')),
    params: [...chunk],
  }));
}

/** Sends statements in order, a batch at a time, so a kill leaves documents whole. */
async function sendInBatches(
  api: CfApi,
  databaseId: string,
  statements: readonly D1Statement[]
): Promise<void> {
  for (let start = 0; start < statements.length; start += STATEMENTS_PER_BATCH) {
    await api.batch(databaseId, statements.slice(start, start + STATEMENTS_PER_BATCH));
  }
}

/** True when wrangler's refusal is "there was nothing there", not a real failure. */
function isAbsentObject(text: string): boolean {
  return /not found|does not exist|NoSuchKey|\b404\b/i.test(text);
}

/**
 * Remove exactly the window's rows from the named archive, so the replay copies
 * something real.
 *
 * The order is the contract (see the module comment). The tombstone rows are
 * deleted after the passages that fired them and in the same run: the rehearsal
 * Worker drains 100 tombstones a pass BEFORE it embeds, so a tombstone left
 * behind would be drained after its passage's new vector exists and would delete
 * that new vector, and the move would read `move: not done`.
 */
export async function removeWindowRows(options: {
  readonly bundle: BundleReader;
  readonly target: ArchiveTarget;
  readonly api: CfApi;
  readonly print?: (line: string) => void;
}): Promise<RemovedRows> {
  const print = options.print ?? (() => {});
  const { target, api } = options;
  const ids = windowIds(options.bundle);
  const databaseId = target.databaseId;

  const statements: D1Statement[] = [
    ...deleteStatement(
      (list) => `DELETE FROM embedding_jobs WHERE documentId IN (${list})`,
      ids.documents
    ),
    ...deleteStatement((list) => `DELETE FROM passages WHERE id IN (${list})`, ids.passages),
    ...deleteStatement(
      (list) => `DELETE FROM vector_tombstones WHERE passage_id IN (${list})`,
      ids.passages
    ),
    ...deleteStatement((list) => `DELETE FROM sources WHERE id IN (${list})`, ids.sources),
    ...deleteStatement((list) => `DELETE FROM documents WHERE id IN (${list})`, ids.documents),
  ];
  await sendInBatches(api, databaseId, statements);

  // The index is told what the replay has to rebuild, by id: the Worker's own
  // tombstone sweep would otherwise be the only writer, and it may run late.
  await api.deleteVectors(target.indexName, ids.passages);

  let fileObjectsRemoved = 0;
  const fileObjectIds = options.bundle.rows('file_objects').map((row) => String(row.id));
  for (const chunk of chunks(fileObjectIds)) {
    const rows = await api.rows<{ content_hash: unknown; r2_key: unknown }>(
      databaseId,
      `SELECT content_hash, r2_key FROM file_objects WHERE id IN (${chunk.map(() => '?').join(', ')})`,
      chunk
    );
    for (const row of rows) {
      // Both keys are tried: the row's own claim, and the key LOAD-004 derives
      // from the digest. Deleting one that is already absent is not a failure —
      // the object this run needs gone is gone either way.
      const keys = new Set<string>();
      if (typeof row.r2_key === 'string' && row.r2_key !== '') keys.add(row.r2_key);
      if (typeof row.content_hash === 'string' && row.content_hash !== '') {
        keys.add(fileObjectKey(row.content_hash));
      }
      for (const key of keys) {
        try {
          await api.r2Delete(target.bucketName, key);
          fileObjectsRemoved += 1;
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error);
          if (!isAbsentObject(message)) throw error;
          print(`r2: ${key} was already absent`);
        }
      }
    }
  }

  return {
    documents: ids.documents.length,
    sources: ids.sources.length,
    passages: ids.passages.length,
    file_objects: fileObjectsRemoved,
    vectors: ids.passages.length,
    tombstones: ids.passages.length,
    embedding_jobs: ids.documents.length,
  };
}

// ── the waits ──────────────────────────────────────────────────────────────

/** Sleep for `ms`; the run's one pause, so a lane can hand its own clock in. */
function defaultSleep(ms: number): Promise<void> {
  return new Promise((wake) => setTimeout(wake, ms));
}

/**
 * The failures a read is asked again through: Cloudflare's own bad days.
 *
 * The count endpoint is the one this run polls hardest, and it answers a 504 or a
 * non-JSON body under load without saying anything about the archive's contents.
 * A read that failed that way is not a count and not a verdict, so the poll asks
 * again until its budget runs out. Anything else — a refused name, a missing
 * credential, a malformed statement — is reported at once, because asking again
 * would only repeat it.
 */
const TRANSIENT_READ_PATTERN =
  /\b(429|500|502|503|504)\b|Gateway Timeout|Bad Gateway|Service Unavailable|Too Many Requests|malformed response from the API|ECONNRESET|ECONNREFUSED|ETIMEDOUT|socket hang up|fetch failed/i;

/** True when a read failed for a reason worth asking again. */
export function isTransientReadFailure(error: unknown): boolean {
  if (!(error instanceof MigrateError)) return false;
  return TRANSIENT_READ_PATTERN.test(error.message);
}

/** What a read said when it failed, for the sentence a spent budget prints. */
function failureText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** Every embedding job's status for one set of documents, summed by status. */
async function jobStatuses(
  api: CfApi,
  databaseId: string,
  documentIds: readonly string[]
): Promise<Record<string, number>> {
  const counts: Record<string, number> = {};
  for (const chunk of chunks(documentIds)) {
    const rows = await api.rows<{ status: unknown; n: unknown }>(
      databaseId,
      `SELECT status, count(*) AS n FROM embedding_jobs WHERE documentId IN (${chunk
        .map(() => '?')
        .join(', ')}) GROUP BY status`,
      chunk
    );
    for (const row of rows) {
      const status = String(row.status);
      counts[status] = (counts[status] ?? 0) + Number(row.n);
    }
  }
  return counts;
}

/**
 * Wait until every replayed document's embedding job is `complete`.
 *
 * The jobs this waits on are the ones `applyDelta` queued — its own rows, at each
 * document's new revision. A document's OLD `complete` job cannot stop this timer
 * early because the removal deleted it with the document, which is why the
 * removal comes before the copy.
 */
export async function waitForEmbeddingJobs(options: {
  readonly api: CfApi;
  readonly databaseId: string;
  readonly documentIds: readonly string[];
  readonly budgetMs?: number;
  readonly pollMs?: number;
  readonly now?: () => number;
  readonly sleep?: (ms: number) => Promise<void>;
}): Promise<{ readonly jobs: Record<string, number>; readonly waitedMs: number }> {
  const now = options.now ?? (() => Date.now());
  const sleep = options.sleep ?? defaultSleep;
  const budget = options.budgetMs ?? VECTOR_BUDGET_MS;
  const pollMs = options.pollMs ?? VECTOR_POLL_MS;
  const wanted = options.documentIds.length;
  const startedAt = now();
  let jobs: Record<string, number> = {};
  let unreadable: unknown = null;

  const describe = (): string =>
    Object.entries(jobs)
      .map(([status, count]) => `${status} ${String(count)}`)
      .join(', ') || 'no jobs at all';

  while (now() - startedAt < budget) {
    // A transient failure to read the jobs says nothing about the jobs: ask
    // again until the budget runs out. A refusal or a bad statement is thrown.
    try {
      jobs = await jobStatuses(options.api, options.databaseId, options.documentIds);
      unreadable = null;
    } catch (error) {
      if (!isTransientReadFailure(error)) throw error;
      unreadable = error;
      await sleep(pollMs);
      continue;
    }
    const failed = jobs.failed ?? 0;
    if (failed > 0) {
      throw new MigrateError(
        `holo migrate delta-time: ${String(failed)} of the ${String(wanted)} replayed documents' embedding jobs failed (${describe()}); the archive cannot make their vectors and no count can become equal`,
        MIGRATE_EXIT.notDone
      );
    }
    const complete = jobs.complete ?? 0;
    const pending = wanted - complete - failed;
    if (pending <= 0 && complete >= wanted) {
      return { jobs, waitedMs: now() - startedAt };
    }
    await sleep(pollMs);
  }

  if (unreadable !== null) {
    throw new MigrateError(
      `holo migrate delta-time: the replayed documents' jobs could not be read in ${String(
        Math.round(budget / 1000)
      )} s, so the vectors leg has no measurement to report — the last read said: ${failureText(
        unreadable
      )}`,
      MIGRATE_EXIT.couldNotCheck
    );
  }

  throw new MigrateError(
    `holo migrate delta-time: the replayed documents' vectors were still not made after ${String(
      Math.round(budget / 1000)
    )} s (${describe()} of ${String(wanted)} documents); the vectors leg has no measurement to report`,
    MIGRATE_EXIT.notDone
  );
}

/** True when every count row is equal and both vector id lists are empty. */
export function countsEqual(counts: CountSides): boolean {
  return (
    counts.rows.every((row) => row.same) &&
    counts.vectors.missing.length === 0 &&
    counts.vectors.extra.length === 0 &&
    counts.creationWriter.withWriter === 0
  );
}

/** The types that still differ, in a sentence naming each side's number. */
function unequalSentence(counts: CountSides): string {
  const rows = counts.rows
    .filter((row) => !row.same)
    .map(
      (row) => `${row.type} source ${String(row.source)}, destination ${String(row.destination)}`
    );
  if (counts.vectors.missing.length > 0) {
    rows.push(
      `${String(counts.vectors.missing.length)} passages have no vector (first: ${counts.vectors.missing[0] ?? '(none)'})`
    );
  }
  if (counts.vectors.extra.length > 0) {
    rows.push(
      `${String(counts.vectors.extra.length)} vectors have no passage (first: ${counts.vectors.extra[0] ?? '(none)'})`
    );
  }
  return rows.length === 0 ? 'every count reads equal but the move is not done' : rows.join('; ');
}

/**
 * Poll MOVE-006's counts until every type is equal, bounded like LOAD-005's
 * verifier.
 *
 * Vectorize applies deletes and upserts asynchronously, so the counts are the one
 * leg that repolls instead of waiting on something the archive says it finished:
 * a read taken straight after an upsert can still miss the new vector.
 */
export async function waitForEqualCounts(options: {
  readonly snapshot: string;
  readonly env: string;
  readonly budgetMs?: number;
  readonly pollMs?: number;
  readonly now?: () => number;
  readonly sleep?: (ms: number) => Promise<void>;
}): Promise<{ readonly counts: CountSides; readonly waitedMs: number }> {
  const now = options.now ?? (() => Date.now());
  const sleep = options.sleep ?? defaultSleep;
  const budget = options.budgetMs ?? COUNT_BUDGET_MS;
  const pollMs = options.pollMs ?? COUNT_POLL_MS;
  const startedAt = now();
  let last: CountSides | null = null;
  let unreadable: unknown = null;

  while (now() - startedAt < budget) {
    // Cloudflare answers the index's list endpoint with a 504 under load; that is
    // not a count, so the poll asks again instead of ending the measurement on
    // the archive's worst minute. A real refusal is still thrown at once.
    try {
      last = await countSides({ snapshot: options.snapshot, env: options.env });
      unreadable = null;
    } catch (error) {
      if (!isTransientReadFailure(error)) throw error;
      unreadable = error;
      await sleep(pollMs);
      continue;
    }
    if (countsEqual(last)) return { counts: last, waitedMs: now() - startedAt };
    await sleep(pollMs);
  }

  // A run that lost the ability to read the counts cannot claim the archive is
  // unequal either: it says it could not check, and repeats what it last saw.
  if (unreadable !== null) {
    throw new MigrateError(
      `holo migrate delta-time: the archive's counts could not be read in ${String(
        Math.round(budget / 1000)
      )} s, so the run cannot say the archive is as it found it — the last read said: ${failureText(
        unreadable
      )}${last === null ? '' : ` (the last count it did read: ${unequalSentence(last)})`}`,
      MIGRATE_EXIT.couldNotCheck
    );
  }

  if (last === null) {
    throw new MigrateError(
      `holo migrate delta-time: the archive's counts could not be read in ${String(
        Math.round(budget / 1000)
      )} s, so the run cannot say the archive is as it found it`,
      MIGRATE_EXIT.couldNotCheck
    );
  }
  throw new MigrateError(
    `holo migrate delta-time: the archive's counts are still not equal after ${String(
      Math.round(budget / 1000)
    )} s — ${unequalSentence(last)}`,
    MIGRATE_EXIT.notDone
  );
}

// ── the run ────────────────────────────────────────────────────────────────

/** One decimal, which is how every leg's seconds print (`vectors 412.0 s`). */
function legSecondsText(seconds: number): string {
  return seconds.toFixed(1);
}

/** A number of seconds as minutes and seconds: `252` → `4 min 12 s`. */
function minutesAndSeconds(seconds: number): string {
  return `${String(Math.floor(seconds / 60))} min ${String(seconds % 60)} s`;
}

/**
 * The measurement beside its bound, in one sentence.
 *
 * Both outcomes are a measurement and both exit 0: a total beyond the pause is a
 * finding for Sprint 07, never a failure of this run.
 */
export function describeTotal(totalSeconds: number): string {
  const total = Math.max(0, Math.round(totalSeconds));
  const inside = total <= CUTOVER_BOUND_SECONDS;
  const bound = `${String(total)} s (${minutesAndSeconds(total)})`;
  if (inside) return `total ${bound} — inside ${CUTOVER_PAUSE}`;
  return `total ${bound} — longer than ${CUTOVER_PAUSE} by ${minutesAndSeconds(
    total - CUTOVER_BOUND_SECONDS
  )}`;
}

/** LOAD-003's own rates, in the words the transcript uses for them. */
function rateSentence(tables: readonly DeltaTableRate[]): string {
  const written = tables.filter((entry) => entry.rows > 0);
  if (written.length === 0) return 'nothing written';
  return written
    .map(
      (entry) =>
        `${entry.table} ${entry.rows_per_second.toLocaleString('en-US', {
          maximumFractionDigits: 0,
        })} a second`
    )
    .join(', ');
}

/** The five timing lines and the total, exactly as the contract words them. */
export function deltaTimingLines(report: DeltaTimingReport): string[] {
  const lines = [
    `catch-up copy of ${formatCount(report.rows.documents)} documents, ` +
      `${formatCount(report.rows.passages)} passages, ` +
      `${formatCount(report.rows.file_objects)} file objects ` +
      `(the ${String(report.window.days)} days before the snapshot)`,
    `export ${legSecondsText(report.seconds.export)} s`,
    `delta import ${legSecondsText(report.seconds['delta import'])} s (${rateSentence(report.tables)})`,
    `files ${legSecondsText(report.seconds.files)} s`,
    `vectors ${legSecondsText(report.seconds.vectors)} s`,
    `counts ${legSecondsText(report.seconds.counts)} s`,
    describeTotal(report.total_seconds),
    `recorded in ${report.timing_file}`,
  ];
  return lines;
}

/** What the record holds: snake_case, the same totals the transcript printed. */
export function deltaTimingJson(report: DeltaTimingReport): Record<string, unknown> {
  return {
    snapshot: report.snapshot,
    env: report.env,
    window_bundle: report.windowBundle,
    window: {
      days: report.window.days,
      since: report.window.since,
      until: report.window.until,
      watermark: report.window.watermark,
    },
    rows: {
      documents: report.rows.documents,
      sources: report.rows.sources,
      passages: report.rows.passages,
      attachments: report.rows.attachments,
      file_objects: report.rows.file_objects,
    },
    replayed: {
      documents_changed: report.replayed.documents_changed,
      documents_new: report.replayed.documents_new,
      statements_sent: report.replayed.statements_sent,
    },
    tables: report.tables.map((entry) => ({
      table: entry.table,
      rows: entry.rows,
      rows_per_second: entry.rows_per_second,
    })),
    seconds: {
      export: report.seconds.export,
      delta_import: report.seconds['delta import'],
      files: report.seconds.files,
      vectors: report.seconds.vectors,
      counts: report.seconds.counts,
    },
    total_seconds: report.total_seconds,
    bound_seconds: report.bound_seconds,
    inside_bound: report.inside_bound,
    over_by_seconds: report.over_by_seconds,
    removed: {
      documents: report.removed.documents,
      sources: report.removed.sources,
      passages: report.removed.passages,
      file_objects: report.removed.file_objects,
      vectors: report.removed.vectors,
      tombstones: report.removed.tombstones,
      embedding_jobs: report.removed.embedding_jobs,
    },
    removal_seconds: report.removal_seconds,
    vectors: { documents: report.vectors.documents, jobs: report.vectors.jobs },
  };
}

/** Write `<snapshot>/delta-timing.json` and return its absolute path. */
function writeTimingFile(report: DeltaTimingReport): string {
  const file = path.join(path.resolve(report.snapshot), DELTA_TIMING_FILE);
  writeFileSync(file, `${JSON.stringify(deltaTimingJson(report), null, 2)}\n`, 'utf8');
  return file;
}

/**
 * The whole measurement: the window export, the removal, the copy, the files, the
 * vectors and the counts — each leg timed alone, then the total against the bound.
 */
export async function runDeltaTime(options: DeltaTimingOptions): Promise<DeltaTimingReport> {
  const print = options.print ?? (() => {});
  const now = options.now ?? (() => performance.now());
  const snapshotDir = path.resolve(options.snapshot);
  const paths = snapshotPaths(snapshotDir);
  if (!existsSync(paths.manifest)) {
    throw new MigrateError(
      `holo migrate delta-time: --snapshot ${snapshotDir} holds no ${SNAPSHOT_MANIFEST_FILE}; --snapshot names a snapshot directory. ${DELTA_TIME_USAGE}`,
      MIGRATE_EXIT.refused
    );
  }

  const manifest = readSnapshotManifest(snapshotDir);
  const window = deltaWindow(manifest.watermark, options.days ?? DEFAULT_DAYS);
  const config: ArchiveConfig = readArchiveConfig();
  const target = archiveTarget(options.env, config);
  const api = createCfApi({ accountId: config.accountId });

  const seconds: Record<DeltaLeg, number> = {
    export: 0,
    'delta import': 0,
    files: 0,
    vectors: 0,
    counts: 0,
  };
  /** Time one leg alone and record it; the legs never overlap. */
  const time = async <T>(leg: DeltaLeg, work: () => Promise<T>): Promise<T> => {
    const startedAt = now();
    const result = await work();
    seconds[leg] = Math.round((now() - startedAt) * 1000) / 1_000_000;
    return result;
  };

  // ── 1. export: the window, through MOVE-005's exporter ───────────────────
  const view = prepareDeltaView(snapshotDir);
  const exported = await time('export', () =>
    exportSnapshot({
      snapshotDir,
      bundleDir: view.bundle,
      since: window.since,
      until: window.until,
    })
  );
  const bundle = openBundle(view.bundle);
  // The window's ids, read once: they are the set the removal takes out and the
  // set the vectors and the report are counted from.
  const ids = windowIds(bundle);

  // ── the removal that makes the replay real (not part of the copy) ────────
  const removalStartedAt = now();
  const removed = await removeWindowRows({ bundle, target, api, print });
  const removalSeconds = Math.round((now() - removalStartedAt) * 1000) / 1_000_000;
  print(
    `removed ${formatCount(removed.documents)} documents, ` +
      `${formatCount(removed.passages)} passages, ` +
      `${formatCount(removed.file_objects)} file objects and their vectors, ` +
      `so the copy has something to carry`
  );

  // ── 2. delta import: LOAD-003's own copy path, and its rates ─────────────
  const delta: DeltaReport = await time('delta import', () =>
    applyDelta(view.bundle, target, { api, print: () => {} })
  );

  // ── 3. files: the registered r2-upload stage, through the stage runner ───
  await time('files', async () => {
    await runStages({
      snapshotDir,
      env: target.label,
      bundle,
      stages: [R2_UPLOAD_STAGE],
      print: options.quiet ? () => {} : print,
    });
  });

  // ── 4. vectors: the jobs applyDelta queued, until every one is complete ──
  const waited = await time('vectors', () =>
    waitForEmbeddingJobs({
      api,
      databaseId: target.databaseId,
      documentIds: ids.documents,
      ...(options.vectorBudgetMs === undefined ? {} : { budgetMs: options.vectorBudgetMs }),
      ...(options.pollMs === undefined ? {} : { pollMs: options.pollMs }),
      now,
    })
  );

  // ── 5. counts: every type equal again, or a refusal naming the type ──────
  await time('counts', () =>
    waitForEqualCounts({
      snapshot: snapshotDir,
      env: target.label,
      ...(options.countBudgetMs === undefined ? {} : { budgetMs: options.countBudgetMs }),
      ...(options.pollMs === undefined ? {} : { pollMs: options.pollMs }),
      now,
    })
  );

  const totalSeconds = Math.max(
    0,
    Math.round(DELTA_LEGS.reduce((sum, leg) => sum + seconds[leg], 0))
  );
  const report: DeltaTimingReport = {
    snapshot: snapshotDir,
    env: target.label,
    windowBundle: view.bundle,
    timing_file: path.join(snapshotDir, DELTA_TIMING_FILE),
    window,
    rows: {
      documents: exported.counts.documents,
      sources: exported.counts.sources,
      passages: exported.counts.passages,
      attachments: exported.counts.document_assets,
      file_objects: exported.counts.file_objects,
    },
    replayed: {
      documents_changed: delta.documentsChanged,
      documents_new: delta.documentsNew,
      statements_sent: delta.statementsSent,
    },
    tables: delta.tables.map((entry) => ({
      table: entry.table,
      rows: entry.rows,
      rows_per_second: entry.rowsPerSecond,
    })),
    seconds,
    total_seconds: totalSeconds,
    bound_seconds: CUTOVER_BOUND_SECONDS,
    inside_bound: totalSeconds <= CUTOVER_BOUND_SECONDS,
    over_by_seconds: Math.max(0, totalSeconds - CUTOVER_BOUND_SECONDS),
    removed,
    removal_seconds: removalSeconds,
    vectors: { documents: ids.documents.length, jobs: waited.jobs },
  };

  writeTimingFile(report);
  return report;
}

// ── the command ────────────────────────────────────────────────────────────

/** What `holo migrate delta-time` was asked for, before any store is read. */
interface DeltaTimeOptions {
  readonly snapshot: string | null;
  readonly env: string | null;
  readonly days: number;
}

/** One flag's value, or the reason the arguments are unreadable. */
function parseDeltaTimeArgs(argv: readonly string[]): {
  readonly options: DeltaTimeOptions;
  readonly problem: string | null;
} {
  const options = { snapshot: null, env: null, days: DEFAULT_DAYS } as {
    snapshot: string | null;
    env: string | null;
    days: number;
  };
  for (let index = 0; index < argv.length; index += 1) {
    const token = argv[index] as string;
    const value = (): { readonly value: string | null; readonly problem: string | null } => {
      const next = argv[index + 1];
      if (next === undefined || next === '' || next.startsWith('--')) {
        return { value: null, problem: `${token} needs a value` };
      }
      index += 1;
      return { value: next, problem: null };
    };

    if (token.startsWith('--') && token.includes('=')) {
      const name = token.slice(0, token.indexOf('='));
      const assigned = token.slice(token.indexOf('=') + 1);
      if (assigned === '') return { options, problem: `${name} needs a value` };
      if (name === '--snapshot') options.snapshot = assigned;
      else if (name === '--env') options.env = assigned;
      else if (name === '--days') {
        const days = Number(assigned);
        if (!Number.isInteger(days) || days < 1) {
          return {
            options,
            problem: `--days '${assigned}' is not a whole number of days, 1 or more`,
          };
        }
        options.days = days;
      } else return { options, problem: `unknown flag: ${name}` };
      continue;
    }
    if (token === '--snapshot' || token === '--env' || token === '--days') {
      const read = value();
      if (read.problem !== null || read.value === null) {
        return { options, problem: read.problem ?? `${token} needs a value` };
      }
      if (token === '--snapshot') options.snapshot = read.value;
      else if (token === '--env') options.env = read.value;
      else {
        const days = Number(read.value);
        if (!Number.isInteger(days) || days < 1) {
          return {
            options,
            problem: `--days '${read.value}' is not a whole number of days, 1 or more`,
          };
        }
        options.days = days;
      }
      continue;
    }
    return { options, problem: `unknown flag: ${token}` };
  }
  return { options, problem: null };
}

/**
 * Run `holo migrate delta-time …` and return its exit code.
 *
 * Exit codes (lead ruling F2): 0 a measurement was taken (inside the bound or
 * beyond it — this command is not a verdict), 1 the archive could not be left as
 * it was found (a count still unequal, a row that could not be restored, an
 * embedding job that failed), 2 refused or malformed, 4 the stores could not be
 * read at all.
 */
export async function runDeltaTimeCommand(argv: readonly string[], json: boolean): Promise<number> {
  const { options, problem } = parseDeltaTimeArgs(argv);
  if (problem !== null) {
    process.stderr.write(`holo migrate delta-time: ${problem}. ${DELTA_TIME_USAGE}\n`);
    return MIGRATE_EXIT.refused;
  }
  // Every refusal below happens before a cluster starts and before a request is
  // built: the environment is decided from the arguments and the wrangler file.
  if (options.env === null || options.env === 'production') {
    process.stderr.write(`${PRODUCTION_REFUSAL}\n`);
    return MIGRATE_EXIT.refused;
  }
  if (options.env === 'preview') {
    process.stderr.write(`${PREVIEW_REFUSAL}\n`);
    return MIGRATE_EXIT.refused;
  }
  const config = readArchiveConfig();
  if (config.environments[options.env] === undefined) {
    const known = Object.keys(config.environments).sort();
    process.stderr.write(
      `holo migrate delta-time: packages/archive/wrangler.jsonc names no archive for '${options.env}' (known: ${
        known.length === 0 ? 'none' : known.join(', ')
      }). Nothing was written.\n`
    );
    return MIGRATE_EXIT.refused;
  }
  if (options.snapshot === null) {
    process.stderr.write(
      `holo migrate delta-time: --snapshot names the snapshot whose rows the window replays. ${DELTA_TIME_USAGE}\n`
    );
    return MIGRATE_EXIT.refused;
  }

  try {
    const report = await runDeltaTime({
      snapshot: options.snapshot,
      env: options.env,
      days: options.days,
      quiet: json,
      ...(json ? {} : { print: (line: string) => process.stdout.write(`${line}\n`) }),
    });
    if (json) process.stdout.write(`${JSON.stringify(deltaTimingJson(report), null, 2)}\n`);
    else for (const line of deltaTimingLines(report)) process.stdout.write(`${line}\n`);
    return MIGRATE_EXIT.ok;
  } catch (error) {
    if (error instanceof MigrateError) {
      // A sentence this command already worded names it once; printing rather than
      // rethrowing is what keeps the operator from reading the prefix twice.
      if (error.message.startsWith('holo migrate delta-time: ')) {
        process.stderr.write(`${error.message}\n`);
        return error.exitCode;
      }
      throw error;
    }
    const message = error instanceof Error ? error.message : String(error);
    const code = (error as { code?: unknown }).code;
    const exitCode =
      code === 'CF_API_AUTH' || code === 'CF_API_UNAVAILABLE'
        ? MIGRATE_EXIT.couldNotCheck
        : MIGRATE_EXIT.notDone;
    throw new MigrateError(message, exitCode);
  }
}
