/**
 * EMB-002 — the embedding space: its identity, its provider calls and the
 * per-database Vectorize namespace.
 *
 * Three things live here and nowhere else:
 *
 * - The space's identity. `EMBEDDING_SPACE_ID` is the name every job row and
 *   every vector's metadata carries. It is written once, here, because a second
 *   spelling is how a vector from the wrong model gets mistaken for the right one.
 * - The provider surface. `embedTexts` makes the one call to Workers AI; `embedQuery`
 *   and `embedPassages` wrap it for the two shapes, because bge-large-en-v1.5 is
 *   asymmetric: a *query* carries an instruction prefix and a *passage* does not, so
 *   the two calls are separate functions rather than one function with a flag a
 *   caller can get backwards. The embedding worker calls `embedTexts` directly with
 *   its own model option.
 * - The namespace. Vectorize has one index for the whole account, so the only
 *   thing keeping a rehearsal's vectors out of the preview door's results is the
 *   namespace string each database owns. `getVectorNamespace` reads it from
 *   `embedding_state` and writes it back with `INSERT OR IGNORE`, so two racing
 *   callers agree on one value instead of minting two.
 *
 * The provider boundary fails closed. `embedQuery` and `queryVectors` throw an
 * `Error` whose `code` is `ROLE_UNAVAILABLE` when the binding is absent or the
 * call fails, which is what the device does when its embedding role is down
 * (`packages/platform/src/inference/embed.ts`): a search that cannot embed is a
 * search that must say so, not one that quietly returns nothing.
 *
 * This module imports nothing from the Workers runtime. `env` is structural —
 * `{ DB, AI?, VECTORIZE? }` — for the same reason `src/door/tools/documents.ts`
 * declares its own slices: the repo-root `tsgo` gate covers this package with no
 * tsconfig edit, and the same file runs unchanged inside workerd and inside the
 * Node proof harness.
 */

/** The space's name. Stamped on every job row and every vector's metadata. */
export const EMBEDDING_SPACE_ID = 'cf-bge-large-en-v1.5';

/**
 * The space's revision. A re-embed under a new model is a new revision, and the
 * job key `(documentId, documentRevision, embeddingSpaceRevision)` is what makes
 * the old work stale instead of wrong.
 */
export const EMBEDDING_SPACE_REVISION = 1;

/** The Workers AI model that produces the vectors. */
export const EMBEDDING_MODEL = '@cf/baai/bge-large-en-v1.5';

/** bge-large-en-v1.5 emits 1024 numbers. The index fixes this at creation. */
export const EMBEDDING_DIMENSIONS = 1024;

/**
 * bge's query-side instruction, verbatim from the model card.
 *
 * Only a query carries it. A passage embedded with it, or a query without it,
 * loses most of the retrieval quality the pairing exists for.
 */
export const EMBEDDING_QUERY_INSTRUCTION =
  'Represent this sentence for searching relevant passages: ';

/** How many texts one provider call sends. bge takes a batch; 50 is the cap here. */
export const MAX_PASSAGES_PER_CALL = 50;

/** The `embedding_state` key that holds this database's namespace. */
export const VECTOR_NAMESPACE_KEY = 'vector_namespace';

/** Every namespace this code mints starts with this, so a stray value is visible. */
export const VECTOR_NAMESPACE_PREFIX = 'ns-';

/** The named failure for a provider that is absent or unreachable. */
export const ROLE_UNAVAILABLE = 'ROLE_UNAVAILABLE';

/** One prepared statement as this module binds and runs it. */
export type EmbeddingStatement = {
  bind(...values: readonly unknown[]): EmbeddingStatement;
  first<T>(): Promise<T | null>;
  all<T>(): Promise<{ readonly results: readonly T[] }>;
  run(): Promise<unknown>;
};

/**
 * The D1 slice the embedding worker uses: prepared statements plus the one
 * transactional `batch()`. Deliberately the same shape as
 * `src/door/tools/delivery-cleanup.ts`'s `CleanupDatabase`, so the Worker's one
 * `DB` binding satisfies both without a cast.
 */
export type EmbeddingDatabase = {
  prepare(sql: string): EmbeddingStatement;
  batch(statements: readonly EmbeddingStatement[]): Promise<unknown>;
};

/** Workers AI's answer for a text batch: one row of numbers per input text. */
export type AiEmbeddingAnswer = {
  readonly shape?: readonly number[];
  readonly data?: readonly (readonly number[])[];
};

/** The Workers AI slice: one model, one input shape, as this package uses it. */
export type AiBinding = {
  run(model: string, input: { text: string[] }): Promise<AiEmbeddingAnswer>;
};

/** A vector's metadata: Vectorize accepts flat string / number / boolean values. */
export type VectorizeVectorMetadata = Record<string, string | number | boolean>;

/** One vector as this package writes it. `id` is a passage id. */
export type VectorizeVector = {
  id: string;
  values: readonly number[];
  namespace?: string;
  metadata?: VectorizeVectorMetadata;
};

/** One scored hit as Vectorize answers a query. */
export type VectorizeMatch = {
  readonly id: string;
  readonly score: number;
  readonly values?: readonly number[];
  readonly namespace?: string;
  readonly metadata?: VectorizeVectorMetadata;
};

/** The Vectorize query options this package uses. */
export type VectorizeQueryOptions = {
  topK?: number;
  namespace?: string;
  returnValues?: boolean;
  returnMetadata?: boolean | 'none' | 'indexed' | 'all';
  filter?: Record<string, string | number | boolean>;
};

/**
 * The Vectorize slice this package uses.
 *
 * `deleteByIds` and `getByIds` take an options object at runtime — the pinned
 * `@cloudflare/workers-types` release still declares them as `ids`-only, but the
 * binding honours `namespace`, and a delete without it would only ever reach the
 * default namespace. The options parameter is declared here rather than cast at
 * the call site so the namespace is impossible to forget.
 */
export type VectorizeBinding = {
  query(
    vector: readonly number[],
    options?: VectorizeQueryOptions
  ): Promise<{
    readonly matches: readonly VectorizeMatch[];
  }>;
  upsert(vectors: VectorizeVector[]): Promise<unknown>;
  deleteByIds(ids: string[], options?: { namespace?: string }): Promise<unknown>;
  getByIds(ids: string[], options?: { namespace?: string }): Promise<readonly VectorizeVector[]>;
};

/**
 * What an embedding run needs from the Worker's `env`.
 *
 * `AI` and `VECTORIZE` are optional because the production block in
 * `wrangler.jsonc` binds neither during this sprint: the one cron that runs
 * there must leave jobs pending with a named reason instead of throwing.
 */
export type EmbeddingEnv = {
  readonly DB: EmbeddingDatabase;
  readonly AI?: AiBinding;
  readonly VECTORIZE?: VectorizeBinding;
};

/** The provider failure text of anything thrown, so a caller can classify it. */
export function providerFailureText(error: unknown): string {
  if (error instanceof Error) return error.message;
  return typeof error === 'string' ? error : String(error);
}

/**
 * An `Error` that fails closed under the device's `ROLE_UNAVAILABLE` contract.
 *
 * The original cause is kept in `cause` and its text stays in the message, so an
 * operator reading `last_error` sees the provider's own words beside the code.
 */
export function roleUnavailable(what: string, cause?: unknown): Error {
  const causeText = cause === undefined ? '' : `: ${providerFailureText(cause)}`;
  const error = new Error(`${ROLE_UNAVAILABLE} ${what}${causeText}`);
  Object.assign(error, { code: ROLE_UNAVAILABLE, cause });
  return error;
}

/** The AI binding or a closed-failing error. */
function requireAi(env: EmbeddingEnv): AiBinding {
  const ai = env.AI;
  if (ai === undefined) throw roleUnavailable('the Workers AI binding is absent');
  return ai;
}

/**
 * Embeds `texts` with `model`, at most `MAX_PASSAGES_PER_CALL` per provider call,
 * and returns one vector per input in the same order.
 *
 * The provider's own error is propagated untouched: the worker has to tell a
 * permanent rejection (an unknown model, invalid input) from a retryable one, and
 * that classification reads the provider's words. Only the query/read boundary
 * wraps it — see `embedQuery`.
 */
export async function embedTexts(
  env: EmbeddingEnv,
  texts: readonly string[],
  model: string = EMBEDDING_MODEL
): Promise<number[][]> {
  if (texts.length === 0) return [];
  const ai = requireAi(env);
  const vectors: number[][] = [];
  for (let start = 0; start < texts.length; start += MAX_PASSAGES_PER_CALL) {
    const batch = texts.slice(start, start + MAX_PASSAGES_PER_CALL);
    const answer = await ai.run(model, { text: [...batch] });
    const rows = answer.data;
    if (rows === undefined || rows.length !== batch.length) {
      throw roleUnavailable(
        'the embedding provider answered a different number of vectors than it was given',
        `${String(rows?.length)} rows for ${String(batch.length)} texts`
      );
    }
    for (const row of rows) vectors.push([...row]);
  }
  return vectors;
}

/** Embeds passages for storage: no instruction prefix, at most 50 per call. */
export async function embedPassages(
  env: EmbeddingEnv,
  texts: readonly string[]
): Promise<number[][]> {
  return embedTexts(env, texts, EMBEDDING_MODEL);
}

/**
 * Embeds one search query: bge's query instruction is prepended and the provider
 * is called with exactly one text.
 *
 * Fails closed with `ROLE_UNAVAILABLE` when the binding is absent or the call
 * throws, because a search that cannot embed must not answer as if nothing
 * matched.
 */
export async function embedQuery(env: EmbeddingEnv, text: string): Promise<number[]> {
  try {
    const [vector] = await embedTexts(
      env,
      [`${EMBEDDING_QUERY_INSTRUCTION}${text}`],
      EMBEDDING_MODEL
    );
    if (vector === undefined) throw new Error('the provider answered no vector');
    return vector;
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === ROLE_UNAVAILABLE) throw error;
    throw roleUnavailable('the embedding provider could not embed the query', error);
  }
}

/**
 * This database's Vectorize namespace.
 *
 * One row in `embedding_state` holds it. A missing row is filled with
 * `INSERT OR IGNORE` and then re-read, so two callers racing on a fresh archive
 * agree on whichever value landed first instead of each minting its own — the one
 * failure mode that would split a document's vectors across two namespaces.
 */
export async function getVectorNamespace(db: EmbeddingDatabase): Promise<string> {
  const read = async (): Promise<string | null> => {
    const row = await db
      .prepare(`SELECT value FROM embedding_state WHERE key = ?`)
      .bind(VECTOR_NAMESPACE_KEY)
      .first<{ value: string }>();
    const value = row?.value;
    return typeof value === 'string' && value !== '' ? value : null;
  };

  const existing = await read();
  if (existing !== null) return existing;

  const minted = `${VECTOR_NAMESPACE_PREFIX}${crypto.randomUUID()}`;
  await db
    .prepare('INSERT OR IGNORE INTO embedding_state (key, value) VALUES (?, ?)')
    .bind(VECTOR_NAMESPACE_KEY, minted)
    .run();

  const agreed = await read();
  if (agreed === null) {
    throw new Error(
      `embedding_state holds no ${VECTOR_NAMESPACE_KEY} after writing one; the archive has no namespace`
    );
  }
  return agreed;
}
