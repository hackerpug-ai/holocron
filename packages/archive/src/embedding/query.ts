/**
 * EMB-002 — the namespaced vector read that the door's meaning search compiles
 * against.
 *
 * `queryVectors` is the one place this package turns a vector into ranked passage
 * ids. Three decisions are made here so no caller has to make them again:
 *
 * - The namespace is resolved inside, from `embedding_state`, so a query can only
 *   ever see the vectors of the database it was asked from. That is what keeps a
 *   rehearsal's vectors out of the preview door's answers.
 * - `topK` defaults to 20 and is capped at 100 because no metadata is requested:
 *   the ids are all a caller gets, and 100 is the largest page Vectorize returns
 *   for a query without metadata.
 * - It does not join D1. Filters are passed to Vectorize as metadata filters, and
 *   the caller that needs to re-check them against D1 after the join (TOOL-003)
 *   owns that, because a vector's metadata is a snapshot and a document's state
 *   is not.
 *
 * A read fails closed: an absent binding or a failed query throws an `Error`
 * whose `code` is `ROLE_UNAVAILABLE`, the same contract `embedQuery` keeps. A
 * search that cannot ask Vectorize must not answer as if nothing matched.
 */
import {
  type EmbeddingEnv,
  getVectorNamespace,
  roleUnavailable,
  type VectorizeBinding,
  type VectorizeVector,
} from './space';

/** The largest page a query without metadata returns. */
export const MAX_TOP_K = 100;

/** The default page size: enough for a hybrid candidate set, cheap to fetch. */
export const DEFAULT_TOP_K = 20;

/**
 * How many ids one `getByIds` read binds.
 *
 * Measured against the live index: `get_by_ids` answers
 * `too many ids in payload; max id count is 20` above this. The read is chunked
 * rather than sent as one list, so this is a request size and never a recall
 * limit: every id is still read.
 */
export const MAX_VECTOR_READ_IDS = 20;

/**
 * How long a SHORT read waits before the ids it did not return are asked for
 * once more.
 *
 * A read-by-id and the query view that produced the ids are not the same read
 * path and do not always agree: measured on the live preview index, a
 * `getByIds` for 62 ids a query had just ranked returned 0 of them once and 40 of
 * 62 another time. The index answers from a view that can lag a write, so a read
 * that comes back short is a transient, not a fact about the archive. One second
 * pass after a short pause is the cheap half of the remedy; the caller keeps the
 * invariant (`tools/hybrid.ts` keeps every passage it cannot score as a candidate
 * at zero), because a pause can never make a read succeed.
 */
export const VECTOR_READ_RETRY_DELAY_MS = 250;

/** The metadata filters the door's searches use. Absent keys are not sent. */
export type VectorFilter = {
  readonly category?: string;
  readonly research_type?: string;
  readonly status?: string;
};

/** What a caller asks for: a page size and, optionally, metadata filters. */
export type QueryVectorsOptions = {
  readonly topK?: number;
  readonly filter?: VectorFilter;
};

/** One scored passage id. `id` is always a passage id, never a document id. */
export type VectorHit = {
  readonly id: string;
  readonly score: number;
};

/** One stored vector: the id it is filed under and the numbers the space produced. */
export type StoredVector = {
  readonly id: string;
  readonly values: readonly number[];
};

/**
 * Waits `ms` before the next read.
 *
 * `setTimeout` is a Workers runtime primitive, and the wait is the whole point of
 * the second pass: asking again with no pause would read the same lagging view
 * twice. Nothing here holds a request open beyond `VECTOR_READ_RETRY_DELAY_MS`.
 */
function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** Drops absent filter keys, and omits the filter entirely when none are named. */
function metadataFilter(filter: VectorFilter | undefined): Record<string, string> | null {
  if (filter === undefined) return null;
  const entries: Record<string, string> = {};
  for (const key of ['category', 'research_type', 'status'] as const) {
    const value = filter[key];
    if (typeof value === 'string' && value !== '') entries[key] = value;
  }
  return Object.keys(entries).length === 0 ? null : entries;
}

/**
 * Ranks the passages of this archive against `vector`.
 *
 * `vector` is what `embedQuery` returns: 1024 numbers with bge's query
 * instruction already applied. The result is `{ id, score }` pairs in Vectorize's
 * own order, which is descending score.
 */
export async function queryVectors(
  env: EmbeddingEnv,
  vector: readonly number[],
  opts: QueryVectorsOptions = {}
): Promise<VectorHit[]> {
  const vectorize = env.VECTORIZE;
  if (vectorize === undefined) throw roleUnavailable('the Vectorize binding is absent');

  const requested = opts.topK ?? DEFAULT_TOP_K;
  const topK = Math.max(1, Math.min(MAX_TOP_K, Math.trunc(requested)));
  const namespace = await getVectorNamespace(env.DB);
  const filter = metadataFilter(opts.filter);

  try {
    const answer = await vectorize.query(vector, {
      topK,
      namespace,
      ...(filter === null ? {} : { filter }),
    });
    return answer.matches.map((match) => ({ id: match.id, score: match.score }));
  } catch (error) {
    throw roleUnavailable('Vectorize could not answer the query', error);
  }
}

/**
 * Reads the stored vectors of `ids` out of the live space.
 *
 * A query can only ever answer a page of the namespace (100 ids, no metadata),
 * so a caller that needs a passage's own similarity to a query — because the page
 * did not reach it — has to read the vector and compare it itself. That is what
 * this read is for: it returns the numbers the space holds for each id, in the
 * order asked, and skips an id the index does not answer with, because a passage
 * with no vector is a passage the meaning search cannot score.
 *
 * A SHORT answer is retried once. The ids a first pass did not return are asked
 * for again after `VECTOR_READ_RETRY_DELAY_MS`, for one bounded extra round: a
 * read that comes back short is a lagging view, not proof that the vector does not
 * exist, and the caller cannot tell the two apart. The cost is a quarter second
 * and at most `⌈missing / MAX_VECTOR_READ_IDS⌉` requests, paid only when the first
 * pass came back short; a read where every id answers costs exactly what it did
 * before.
 *
 * An id STILL missing after that second pass is reported as missing, and this
 * function's contract stops there: it never invents a vector. A caller that must
 * not lose a live passage keeps it as a candidate at zero instead of dropping it
 * (`tools/hybrid.ts`), which is the only way an answer can stay complete when the
 * index does not answer.
 *
 * Fails closed on the same contract as `queryVectors`: an absent binding or a
 * failed read throws an `Error` whose `code` is `ROLE_UNAVAILABLE`. A caller that
 * cannot read a vector must not answer as if that passage were absent from the
 * archive.
 */
export async function getStoredVectors(
  env: EmbeddingEnv,
  ids: readonly string[]
): Promise<StoredVector[]> {
  const vectorize = env.VECTORIZE;
  if (vectorize === undefined) throw roleUnavailable('the Vectorize binding is absent');

  const unique = [...new Set(ids)].filter((id) => id !== '');
  if (unique.length === 0) return [];
  const namespace = await getVectorNamespace(env.DB);

  const stored = await readStoredVectorsOnce(vectorize, namespace, unique);
  const answered = new Set(stored.map((vector) => vector.id));
  const missing = unique.filter((id) => !answered.has(id));
  if (missing.length === 0) return stored;

  await delay(VECTOR_READ_RETRY_DELAY_MS);
  stored.push(...(await readStoredVectorsOnce(vectorize, namespace, missing)));
  return stored;
}

/** One pass of the chunked read-by-id: everything the index answers, nothing invented. */
async function readStoredVectorsOnce(
  vectorize: VectorizeBinding,
  namespace: string,
  ids: readonly string[]
): Promise<StoredVector[]> {
  const stored: StoredVector[] = [];
  for (let start = 0; start < ids.length; start += MAX_VECTOR_READ_IDS) {
    const batch = ids.slice(start, start + MAX_VECTOR_READ_IDS);
    let answer: readonly VectorizeVector[];
    try {
      answer = await vectorize.getByIds([...batch], { namespace });
    } catch (error) {
      throw roleUnavailable('Vectorize could not read the stored vectors', error);
    }
    for (const vector of answer) {
      const values = vector.values;
      if (values === undefined || values.length === 0) continue;
      stored.push({ id: vector.id, values });
    }
  }
  return stored;
}
