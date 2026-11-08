/**
 * `resetArchive(target)` — returns a rehearsal archive to empty, and does it in
 * the one order that leaves nothing behind.
 *
 * Why this exists: the load gate compares the old system's counts with the new
 * archive's counts, so the new archive must start empty. The door has no delete
 * tool, and preview now holds another sprint's gate evidence, so the gate writes
 * to `env.rehearsal` and this function is how that archive is emptied again
 * between two runs (gate step 8).
 *
 * The order is load-bearing, not stylistic:
 *
 * 1. R2 objects are deleted first, named by the `file_objects.r2_key` rows that
 *    are about to disappear. The bucket is never listed — wrangler has no object
 *    listing — so an object no D1 row ever recorded survives (the task's measured
 *    ceiling).
 * 2. `passages` is deleted BEFORE `documents`, because migration 0003's
 *    `passages_vector_tombstone` trigger writes a tombstone row for every deleted
 *    passage. `vector_tombstones` is cleared last, in the same transaction, so
 *    the batch commits whole or not at all and no tombstone survives it.
 * 3. Every vector the index lists is deleted in batches of 100, then the index is
 *    polled until `vectorCount` reads 0. A reset that skipped the listing would
 *    leave a vector for a passage that no longer exists, and the gate's later
 *    completeness check would read `extra 1`.
 *
 * What it must never touch: `client_keys` (the read key issued at gate step 9 has
 * to survive a second reset), `embedding_state` (the embedding space's identity),
 * `fulcrum_deliveries` and `delivery_staging_*` (delivery bookkeeping) and
 * `research_requests`. None of them is in the delete list below.
 *
 * Every statement is one REST `batch`, so the D1 half of the reset is a single
 * transaction; the vector and object halves are separate services and are given
 * the counts the caller prints only after they agree.
 */
import { type ArchiveTarget, type CfApi, CfApiError, createCfApi } from './cf-api.ts';

/**
 * The tables a reset empties, in the order the delete triggers require.
 * `vector_tombstones` is last because deleting `passages` writes it first.
 */
export const RESET_TABLE_ORDER = [
  'document_assets',
  'embedding_jobs',
  'passages',
  'sources',
  'documents',
  'file_objects',
  'vector_tombstones',
] as const;

/** The tables a reset proves empty before it reports success. */
const EMPTIED_TABLES = ['documents', 'passages', 'file_objects'] as const;

/** How long the index may take to report zero vectors. */
const DEFAULT_VECTOR_WAIT_MS = 300_000;
/** How often the index is asked, while it still holds vectors. */
const VECTOR_POLL_MS = 2_000;
/**
 * How many consecutive agreeing reads prove the index empty.
 *
 * Vectorize applies a delete asynchronously and its `vectorCount` is not
 * monotonic while a mutation is pending: measured on 4.127.1, a delete enqueued
 * at T read 0 immediately and read 1 again a moment later, before the mutation
 * landed. One zero is therefore not proof. Three consecutive reads that agree
 * with an empty `list-vectors` are.
 */
const STABLE_EMPTY_READS = 3;

/** What a reset leaves behind: the three content counts and the vector count. */
export type ResetCounts = {
  documents: number;
  passages: number;
  fileObjects: number;
  vectors: number;
};

export type ResetOptions = {
  /** A client to reuse; one is created for the target's account when omitted. */
  api?: CfApi;
  /** Where the reset's own lines go; nothing is printed when omitted. */
  log?: (line: string) => void;
  /** How long the index may take to reach zero vectors (300 s by default). */
  vectorWaitMs?: number;
};

/** True for the refusal a missing object produces, which a reset may ignore. */
function isMissingObject(message: string): boolean {
  return /not found|does not exist|NoSuchKey|no such object|\b404\b/i.test(message);
}

/**
 * Deletes every object the archive's own catalog names.
 *
 * A key whose object is already gone is not a failure: a second reset must be a
 * no-op, and the gate runs this more than once.
 */
async function deleteNamedObjects(
  api: CfApi,
  target: ArchiveTarget,
  log: (line: string) => void
): Promise<number> {
  const rows = await api.rows<{ r2_key: string }>(
    target.databaseId,
    "SELECT r2_key FROM file_objects WHERE r2_key IS NOT NULL AND r2_key <> '' ORDER BY r2_key"
  );
  let deleted = 0;
  for (const row of rows) {
    const key = String(row.r2_key);
    try {
      await api.r2Delete(target.bucketName, key);
      deleted += 1;
      log(`reset: deleted r2 object ${target.bucketName}/${key}`);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (isMissingObject(message)) {
        log(`reset: ${target.bucketName}/${key} was already gone`);
        continue;
      }
      throw error;
    }
  }
  return deleted;
}

/** `count(*)` on one table, through the same bound-parameter client. */
async function countRows(api: CfApi, databaseId: string, table: string): Promise<number> {
  const rows = await api.rows<{ n: number }>(databaseId, `SELECT count(*) AS n FROM ${table}`);
  return Number(rows[0]?.n ?? -1);
}

/** Waits until the index reports zero vectors, or fails naming what it saw. */
async function waitForEmptyIndex(
  api: CfApi,
  indexName: string,
  waitMs: number,
  log: (line: string) => void
): Promise<number> {
  const deadline = Date.now() + waitMs;
  let agreeing = 0;
  for (;;) {
    const { vectorCount } = await api.vectorizeInfo(indexName);
    // A zero is only proof when the listing agrees: Vectorize reads 0 while a
    // delete mutation is still pending, then reads its old count again.
    const listed = vectorCount === 0 ? await api.listVectorIds(indexName) : [];
    if (vectorCount === 0 && listed.length === 0) {
      agreeing += 1;
      if (agreeing >= STABLE_EMPTY_READS) return 0;
      log(
        `reset: ${indexName} reads 0 (${String(agreeing)}/${String(STABLE_EMPTY_READS)} confirming reads)`
      );
    } else {
      agreeing = 0;
      if (Date.now() > deadline) {
        throw new CfApiError(
          `CF_API_REQUEST: ${indexName} still holds ${String(vectorCount)} vector(s) after ${
            waitMs / 1000
          }s; the reset did not finish`,
          'CF_API_REQUEST'
        );
      }
      log(
        `reset: ${indexName} reads ${String(vectorCount)} vector(s), ${String(listed.length)} listed; waiting`
      );
    }
    await new Promise((finish) => setTimeout(finish, VECTOR_POLL_MS));
  }
}

/**
 * Empties `target`'s archive: its named bucket objects, every content row, every
 * tombstone and every vector — and proves the result before returning.
 *
 * @throws CfApiError when a step is refused or the archive does not end up empty;
 *         a half-done reset is never reported as a success.
 */
export async function resetArchive(
  target: ArchiveTarget,
  options: ResetOptions = {}
): Promise<ResetCounts> {
  const api = options.api ?? createCfApi({ accountId: target.accountId });
  const log = options.log ?? (() => {});
  log(
    `reset: target ${target.label} (d1 ${target.databaseName}, bucket ${target.bucketName}, index ${target.indexName})`
  );

  // 1. The bucket objects the rows below are about to name.
  const objectsDeleted = await deleteNamedObjects(api, target, log);
  log(`reset: ${String(objectsDeleted)} r2 object(s) deleted`);

  // 2. Every content row and every tombstone, in ONE transaction and in the
  //    order the passage-delete trigger requires.
  await api.batch(
    target.databaseId,
    RESET_TABLE_ORDER.map((table) => ({ sql: `DELETE FROM ${table}` }))
  );
  log(`reset: deleted every row from ${RESET_TABLE_ORDER.join(', ')}`);

  // 3. Every vector the index still lists, then wait for it to agree.
  const vectorIds = await api.listVectorIds(target.indexName);
  log(`reset: ${String(vectorIds.length)} vector id(s) listed`);
  if (vectorIds.length > 0) await api.deleteVectors(target.indexName, vectorIds);
  const vectors = await waitForEmptyIndex(
    api,
    target.indexName,
    options.vectorWaitMs ?? DEFAULT_VECTOR_WAIT_MS,
    log
  );

  // 4. Prove the D1 half is empty before this returns: a reset that printed a
  //    zero while a table kept rows is the one failure the gate cannot detect.
  const counts: ResetCounts = {
    documents: 0,
    passages: 0,
    fileObjects: 0,
    vectors,
  };
  for (const table of EMPTIED_TABLES) {
    const count = await countRows(api, target.databaseId, table);
    if (count !== 0) {
      throw new CfApiError(
        `CF_API_SQL: ${table} still holds ${String(count)} row(s) after the reset`,
        'CF_API_SQL'
      );
    }
  }
  log(
    `reset: emptied ${target.label} — documents ${String(counts.documents)}, passages ${String(
      counts.passages
    )}, file objects ${String(counts.fileObjects)}, vectors ${String(counts.vectors)}`
  );
  return counts;
}
