/**
 * EMB-002 — the namespaced vector read that the door's meaning search compiles
 * against.
 *
 * Two entry points turn a vector into ranked passage ids here. `queryVectors`
 * reads Vectorize's page and reports its scores as they arrive; `queryVectorsExact`
 * takes that page and rescores every row from its own stored vector in the space's
 * own metric, and it is the only one of the two that reports a cosine. Three
 * decisions are made here so no caller has to make them again:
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
 * The cosine of two vectors, computed here from the stored values: the metric this
 * space is built on.
 *
 * bge's vectors are unit length, and the norms are still divided out because a
 * vector read back from the index is quantised and need not sum to one. This is the
 * one copy both callers report — this module for the page `queryVectorsExact`
 * rescores, and `tools/hybrid.ts` for the passages the page did not reach — and it
 * is computed from the vectors, never read from the index's compressed query score.
 */
export function cosineSimilarity(left: readonly number[], right: readonly number[]): number {
  const length = Math.min(left.length, right.length);
  let dot = 0;
  let leftNorm = 0;
  let rightNorm = 0;
  for (let index = 0; index < length; index += 1) {
    const a = left[index] ?? 0;
    const b = right[index] ?? 0;
    dot += a * b;
    leftNorm += a * a;
    rightNorm += b * b;
  }
  if (leftNorm === 0 || rightNorm === 0) return 0;
  return dot / Math.sqrt(leftNorm * rightNorm);
}

/**
 * `queryVectors`, with every row's score the cosine of that row's own stored
 * vector — the number a caller reading `score` is told it is.
 *
 * Vectorize's query path answers a COMPRESSED score, not the cosine of the vector
 * it holds for the same id: measured on the live preview index, sixty-two rows a
 * query returned carried numbers between `0.8054` and `0.8097` times their own
 * cosines, so a passage's own vector scored `0.80537343` on the page and exactly
 * `1.0` from its stored values. That ratio is not a constant — it moves by
 * `0.004` across six measured pairs — so no divisor turns one into the other.
 * The only honest way to report the cosine is to read the vector and compute it,
 * which is what this function does.
 *
 * The page is still Vectorize's page, unchanged: the query runs WITHOUT
 * `returnValues` at the caller's own `topK`, so the answer's candidate set, its
 * `topK` range (up to `MAX_TOP_K`) and every other caller of `queryVectors` are
 * exactly what they were. The stored values come from `getStoredVectors`, at
 * `MAX_VECTOR_READ_IDS` ids per call and its one bounded retry pass, so a page of
 * 100 costs one query plus five reads — never a per-row call, and never a
 * `returnValues` page, which the index refuses above `topK` 50.
 *
 * A hit whose vector the read cannot return KEEPS Vectorize's own number and
 * stays in the answer. A short read is indistinguishable from "this passage has
 * no vector", dropping the row would lose a live passage, and inventing a number
 * is worse than a number that understates: this is the same rule
 * `tools/hybrid.ts` applies to the page it completes.
 *
 * The answer is ordered by the reported score, descending, and a tie keeps
 * Vectorize's own order, so two identical calls never answer in a different
 * sequence. After a rescoring, a caller reading the rows top-down therefore reads
 * a non-increasing sequence on ONE scale — which is what makes the order a
 * consequence of the number rather than of the index's ordering.
 */
export async function queryVectorsExact(
  env: EmbeddingEnv,
  vector: readonly number[],
  opts: QueryVectorsOptions = {}
): Promise<VectorHit[]> {
  const page = await queryVectors(env, vector, opts);
  if (page.length === 0) return [];

  const stored = await getStoredVectors(
    env,
    page.map((hit) => hit.id)
  );
  const valuesById = new Map(stored.map((entry) => [entry.id, entry.values]));

  return page
    .map((hit, order) => {
      const values = valuesById.get(hit.id);
      return {
        hit: values === undefined ? hit : { id: hit.id, score: cosineSimilarity(vector, values) },
        order,
      };
    })
    .sort((left, right) =>
      right.hit.score === left.hit.score
        ? left.order - right.order
        : right.hit.score - left.hit.score
    )
    .map(({ hit }) => hit);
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
