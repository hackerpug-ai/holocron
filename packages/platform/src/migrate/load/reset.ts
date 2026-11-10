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
 *    completeness check would read `extra 1`. The delete is re-issued when the
 *    listing still reports ids, because a `delete-vectors` call that prints
 *    "successfully enqueued" does not always apply its mutation.
 *
 *    The listing is the expensive signal — `list-vectors` pages at 1,000 ids per
 *    page and every page is one wrangler child process — so the wait reads it
 *    only when its ids are needed: to confirm an empty metric, and to re-send the
 *    delete at the two re-issue points. The metric is polled on its own, and the
 *    deadline is checked between polls rather than after a listing returns.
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

/**
 * How long the index may take to report zero vectors.
 *
 * Vectorize applies a delete asynchronously and its drain is eventual, not
 * bounded by the call that enqueued it: measured on 4.127.1, a few hundred
 * vectors took 5-10 minutes to stop being listed, and the gate's own index holds
 * ~12,000. The previous 300 s ceiling was shorter than the drain it was waiting
 * for, so a reset that was working correctly still exited non-zero. Thirty
 * minutes leaves a gate-sized drain room to finish and is still a ceiling: an
 * index that has not drained by then is a real failure, not a slow one.
 */
export const DEFAULT_VECTOR_WAIT_MS = 1_800_000;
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
/**
 * The stretch at the end of the wait in which the delete is re-issued and given
 * the rest of the budget to land.
 *
 * A `delete-vectors` call can print "successfully enqueued … for deletion" and
 * still fail to apply its mutation. Measured on 4.127.1, an isolated probe
 * watched `vectorCount` flip 1 → 0 → 1 → 0 while `list-vectors` still reported
 * the id, and two of four gate runs then sat out the whole 300 s with that
 * vector still listed. A wait that reads the metric and never re-sends the
 * delete can therefore give up while the index still holds a vector it could
 * have removed. The wait here re-reads the listing on every poll, re-issues the
 * delete once at half the budget and once when this final stretch begins, and
 * spends what is left watching the re-issued mutation land. This reserve is
 * carved out of `waitMs`, not added to it: the ceiling the caller sets is
 * unchanged.
 */
const FINAL_REISSUE_RESERVE_MS = 90_000;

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
  /** How long the index may take to reach zero vectors (1,800 s by default). */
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

/**
 * The three calls the wait makes, so a test can drive it without Cloudflare.
 */
export type VectorWaitApi = Pick<CfApi, 'vectorizeInfo' | 'listVectorIds' | 'deleteVectors'>;

/** Everything the wait reads, with the clock and the pause injectable. */
export type VectorWaitOptions = {
  api: VectorWaitApi;
  indexName: string;
  /** How long the index may take to reach zero vectors. */
  waitMs: number;
  log: (line: string) => void;
  /** The clock the wait reads. `Date.now` for the real caller. */
  now?: () => number;
  /** The pause between two polls. A real timer for the real caller. */
  sleep?: (ms: number) => Promise<void>;
  /** How often the index is asked. `VECTOR_POLL_MS` for the real caller. */
  pollMs?: number;
  /**
   * The id count the caller's own listing reported, so the first waiting line
   * names a number that was really read instead of a zero the wait never saw.
   */
  listedCount?: number;
};

/**
 * Waits until the index reports zero vectors, or fails naming what it saw.
 *
 * Two signals are read, because neither alone is trustworthy: `vectorCount` is a
 * metric that lags and flips while a mutation is pending, and `list-vectors` is
 * the set a delete can actually act on. The index counts as empty only when both
 * agree, three reads in a row.
 *
 * The two signals are not read at the same rate, because they do not cost the
 * same. `vectorizeInfo` is one wrangler call; `list-vectors` is one wrangler call
 * per 1,000 ids, so a poll that listed a 12,000-vector index cost twelve spawns
 * and the wait spent its budget listing instead of waiting. The metric is
 * therefore polled on its own, and the listing is read only when its ids are
 * needed: to confirm an empty metric, and to re-send the delete at the two
 * re-issue points (half the budget, and the final stretch). Between those reads
 * the waiting line's id count is the last listing's, not a fresh one.
 *
 * The deadline is checked between polls, before any listing is spent, so a poll
 * that is already out of budget fails instead of paying for a listing first. The
 * fail-closed refusal is unchanged — an index that still holds vectors when the
 * budget is spent throws, and the reset never prints success.
 */
export async function waitForEmptyIndex(options: VectorWaitOptions): Promise<number> {
  const { api, indexName, waitMs, log } = options;
  const now = options.now ?? Date.now;
  const sleep =
    options.sleep ??
    ((ms: number): Promise<void> => new Promise((finish) => setTimeout(finish, ms)));
  const pollMs = options.pollMs ?? VECTOR_POLL_MS;

  const startedAt = now();
  const deadline = startedAt + waitMs;
  const midWayAt = startedAt + waitMs / 2;
  // The last stretch, never more than half the budget, so a short `waitMs`
  // still gets a mid-way re-issue instead of both happening at once.
  const finalStretchAt = deadline - Math.min(FINAL_REISSUE_RESERVE_MS, waitMs / 2);
  let reissuedMidWay = false;
  let reissuedFinalStretch = false;
  let agreeing = 0;
  // The last listing's id count. The listing is the expensive signal, so this
  // number can lag the metric between the reads that refresh it.
  let listedCount = options.listedCount ?? 0;

  /** The re-issue point that is due, if any; taking it marks it as spent. */
  const dueReissue = (at: number): string | null => {
    if (!reissuedMidWay && at >= midWayAt) {
      reissuedMidWay = true;
      return 'half the budget has passed';
    }
    if (!reissuedFinalStretch && at >= finalStretchAt) {
      reissuedFinalStretch = true;
      return 'the wait reached its final stretch';
    }
    return null;
  };

  /** Sends the listing's ids back to Vectorize, or says there was nothing to send. */
  const reissueDelete = async (listed: readonly string[], reason: string): Promise<void> => {
    if (listed.length === 0) {
      log(`reset: ${indexName} lists no vector id to delete (${reason})`);
      return;
    }
    log(`reset: re-issuing delete-vectors for ${String(listed.length)} vector id(s) (${reason})`);
    await api.deleteVectors(indexName, listed);
  };

  /** The one refusal a spent budget produces, naming what the index still holds. */
  const exhausted = (vectorCount: number): CfApiError =>
    new CfApiError(
      `CF_API_REQUEST: ${indexName} still holds ${String(vectorCount)} vector(s) after ${
        waitMs / 1000
      }s; the reset did not finish; list-vectors reported ${String(listedCount)} id(s)`,
      'CF_API_REQUEST'
    );

  for (;;) {
    const { vectorCount } = await api.vectorizeInfo(indexName);
    const at = now();

    if (vectorCount === 0) {
      // The metric alone is not proof: it flips while a mutation is pending, so
      // an empty read is confirmed against the listing, three reads in a row.
      const listed = await api.listVectorIds(indexName);
      listedCount = listed.length;
      if (listed.length === 0) {
        agreeing += 1;
        if (agreeing >= STABLE_EMPTY_READS) return 0;
        log(
          `reset: ${indexName} reads 0 vector(s), 0 id(s) listed (${String(agreeing)}/${String(
            STABLE_EMPTY_READS
          )} confirming reads)`
        );
      } else {
        agreeing = 0;
        // The listing still holds ids the delete should have removed. Re-send it:
        // an enqueued mutation is not an applied one.
        const reason = dueReissue(at);
        if (reason !== null) await reissueDelete(listed, reason);
        if (at >= deadline) throw exhausted(vectorCount);
        log(
          `reset: ${indexName} reads 0 vector(s), ${String(listed.length)} id(s) listed, ${String(
            Math.ceil((deadline - at) / 1000)
          )}s left; waiting`
        );
      }
    } else {
      agreeing = 0;
      // Between polls, and before any listing is paid for: a poll that is
      // already out of budget must not spend the rest of it listing.
      if (at >= deadline) throw exhausted(vectorCount);
      const reason = dueReissue(at);
      if (reason !== null) {
        const listed = await api.listVectorIds(indexName);
        listedCount = listed.length;
        await reissueDelete(listed, reason);
      }
      log(
        `reset: ${indexName} reads ${String(vectorCount)} vector(s), ${String(
          listedCount
        )} id(s) listed, ${String(Math.ceil((deadline - at) / 1000))}s left; waiting`
      );
    }
    await sleep(pollMs);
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
  const vectors = await waitForEmptyIndex({
    api,
    indexName: target.indexName,
    waitMs: options.vectorWaitMs ?? DEFAULT_VECTOR_WAIT_MS,
    log,
    listedCount: vectorIds.length,
  });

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
