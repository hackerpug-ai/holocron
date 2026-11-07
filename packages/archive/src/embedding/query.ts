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
import { type EmbeddingEnv, getVectorNamespace, roleUnavailable } from './space';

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
 * order asked, and silently skips an id the index does not hold, because a
 * passage with no vector is a passage the meaning search cannot score.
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

  const stored: StoredVector[] = [];
  for (let start = 0; start < unique.length; start += MAX_VECTOR_READ_IDS) {
    const batch = unique.slice(start, start + MAX_VECTOR_READ_IDS);
    let answer: Awaited<ReturnType<typeof vectorize.getByIds>>;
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
