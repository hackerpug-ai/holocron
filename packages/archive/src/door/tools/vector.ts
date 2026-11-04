/**
 * TOOL-004 — `search_vector`, served from the one live Vectorize index.
 *
 * The pre-split device answered this tool from Postgres
 * (`packages/platform/src/mcp/executor.ts:1267-1280`): `limit` default 20 and cap
 * 100, one row per passage keyed `_id`, `title`, `content`, `score`, with `score`
 * the cosine similarity. This module ports the same shape onto the archive, and
 * adds the one thing the split makes necessary: provenance.
 *
 * The rules this module keeps:
 *
 * - Only a declared, matching space reaches the index. `embeddingSpaceId` must
 *   equal `EMBEDDING_SPACE_ID`; anything else — an absent id, a foreign id, a
 *   vector from another model at the same length — answers
 *   `EMBEDDING_SPACE_MISMATCH` naming the live space, and makes no Vectorize
 *   call at all. Dimension alone is not identity (`03-data-schema.md:50-56`).
 * - The space is checked BEFORE the dimension. A caller who changed only the
 *   address and the key keeps their old space id, so a foreign id with a stale
 *   length must still read as a space mismatch — the named exception
 *   `04-api-design.md:79-82` documents.
 * - `embeddingSpaceId` is optional in Zod and required by the handler on
 *   purpose. Required in Zod would make the SDK answer `Input validation error`
 *   before the handler ran, which names neither the live space nor the action;
 *   the description says it is required, and the refusal says why.
 * - The rows are per passage, not grouped: `_id` is the passage id, `content` is
 *   the passage text, `score` is Vectorize's own cosine score. `title` is the
 *   device's situating header (`Document: <title> | Passage i/n`) built HERE, at
 *   read time, from `documents.title`, the passage's `ordinal` + 1 and the
 *   document's passage count. The stored `passages.situating_header` is
 *   deliberately not read: a title-only update would leave it stale, and
 *   building it at read time needs no `revision` bump.
 * - A provider that is absent or fails is refused by name (`ROLE_UNAVAILABLE`,
 *   as `embedding/query.ts` throws it), never answered as if nothing matched and
 *   never left to become a bare HTTP `500`.
 * - A hit whose passage row is gone is dropped, not answered as a row: a vector
 *   with no passage is not a hit, exactly as `tools/hybrid.ts` decides it.
 *
 * The module imports nothing from the Workers runtime: `env` is structural, and
 * the D1 slice is declared locally, the same discipline `src/embedding/space.ts`
 * and `src/door/tools/search.ts` keep.
 */
import { z } from 'zod';
import { queryVectors, type VectorHit } from '../../embedding/query';
import {
  EMBEDDING_DIMENSIONS,
  EMBEDDING_SPACE_ID,
  type EmbeddingDatabase,
  type EmbeddingEnv,
  providerFailureText,
  ROLE_UNAVAILABLE,
} from '../../embedding/space';
import { buildSituatingHeader } from '../../ingest/chunk';
import { refusal, toolFailure } from '../errors';
import type { DoorToolContext, DoorToolHandler } from './documents';
import { type DoorEmbeddingBindings, MAX_BOUND_PARAMETERS } from './hybrid';

/** The `limit` a search without one runs, as the device answered. */
export const DEFAULT_VECTOR_LIMIT = 20;

/** The `limit` no search may exceed, as the device answered. */
export const MAX_VECTOR_LIMIT = 100;

/**
 * `search_vector` input: the device's `embedding`/`limit` shape plus the space id
 * the split requires.
 *
 * `embeddingSpaceId` is optional here only so a missing value reaches the handler
 * and answers the named refusal. `embedding` has no length bound for the same
 * reason: a wrong length is `EMBEDDING_DIMENSION_MISMATCH`, not the SDK's
 * validation error.
 */
export const searchVectorInputSchema = z.object({
  embedding: z.array(z.number()),
  embeddingSpaceId: z
    .string()
    .min(1)
    .optional()
    .describe(
      `Required: the live embedding space id, "${EMBEDDING_SPACE_ID}". This schema leaves it optional only so a missing value answers EMBEDDING_SPACE_MISMATCH instead of the SDK's input validation error.`
    ),
  limit: z.number().int().positive().optional(),
});

export type SearchVectorInput = z.infer<typeof searchVectorInputSchema>;

/**
 * One row as the door answers it.
 *
 * Every key is present: the title is built, never copied from a nullable column,
 * and the passage text is NOT NULL in the schema. A row therefore never carries
 * a `null` the listed schema would refuse.
 */
const searchVectorRowSchema = z.object({
  _id: z.string(),
  title: z.string(),
  content: z.string(),
  score: z.number(),
});

/** `search_vector` output: the device's answer shape, one row per passage. */
export const searchVectorOutputSchema = z.object({
  results: z.array(searchVectorRowSchema),
  totalResults: z.number().int(),
});

/** One prepared statement as this module binds and reads it: D1's `all()` result. */
type VectorPreparedStatement = {
  bind(...values: readonly unknown[]): VectorPreparedStatement;
  all<T>(): Promise<{ readonly results?: readonly T[] }>;
};

/** The D1 slice the join reads through. */
type VectorDatabase = {
  prepare(sql: string): VectorPreparedStatement;
};

/** One passage hit joined to its document, as the read returns it. */
type PassageRow = {
  readonly passageId: unknown;
  readonly content: unknown;
  readonly ordinal: unknown;
  readonly title: unknown;
  readonly passageTotal: unknown;
};

/** One passage row in the shape the row builder reads. */
type JoinedPassage = {
  readonly passageId: string;
  readonly content: string;
  readonly ordinal: number;
  readonly title: string | null;
  readonly passageTotal: number;
};

/** The named action a space refusal states. */
const SPACE_ACTION = `Send embeddingSpaceId "${EMBEDDING_SPACE_ID}" together with a vector @cf/baai/bge-large-en-v1.5 produced for that space. A vector from another model is not a substitute, even at 1024 numbers.`;

/** The named action a dimension refusal states. */
const DIMENSION_ACTION = `Send exactly ${EMBEDDING_DIMENSIONS} numbers from @cf/baai/bge-large-en-v1.5, or embed the text again in the live space.`;

/**
 * The space refusal's message: what arrived, and what the index holds.
 *
 * An absent id can only be described, never quoted; a foreign one is named, so a
 * caller who sent `qwen3-embedding-1024` reads their own value back beside the
 * live space.
 */
function spaceRefusalMessage(received: string | undefined): string {
  const live = `the live space is ${EMBEDDING_SPACE_ID} (${EMBEDDING_DIMENSIONS} numbers)`;
  if (received === undefined) {
    return `search_vector needs an embeddingSpaceId and received none: ${live}, and this archive's index holds no vector from any other space.`;
  }
  return `embeddingSpaceId ${JSON.stringify(received)} is not this archive's space: ${live}, and a vector from another model is not a match even at the same length.`;
}

/** The dimension refusal's message: both lengths, named. */
function dimensionRefusalMessage(received: number): string {
  return `the embedding has ${received} numbers; ${EMBEDDING_SPACE_ID} holds ${EMBEDDING_DIMENSIONS}-number vectors, so this one cannot be compared with them.`;
}

/**
 * The candidate join: one row per passage id, with the document columns the
 * title is built from. `passageTotal` is the document's whole passage count, so
 * `Passage i/n` is `ordinal + 1` of the document, not of the page.
 */
function selectPassageRowsSql(count: number): string {
  const placeholders = Array.from({ length: count }, () => '?').join(', ');
  return `SELECT p.id AS passageId,
       p.text AS content,
       p.ordinal AS ordinal,
       d.title AS title,
       (SELECT COUNT(*) FROM passages s WHERE s.document_id = p.document_id) AS passageTotal
  FROM passages p
  JOIN documents d ON d.id = p.document_id
 WHERE p.id IN (${placeholders})`;
}

/** The embedding bindings the door put on the context, as `EmbeddingEnv` reads them. */
function embeddingEnvOf(ctx: DoorToolContext): EmbeddingEnv {
  const bound = ctx as DoorToolContext & DoorEmbeddingBindings;
  return {
    DB: bound.db as unknown as EmbeddingDatabase,
    AI: bound.ai,
    VECTORIZE: bound.vectorize,
  };
}

/** The D1 slice, read through the shared document binding. */
function databaseOf(ctx: DoorToolContext): VectorDatabase {
  return ctx.db as unknown as VectorDatabase;
}

/** A TEXT column as the row carries it: a non-empty string, or null. */
function textOrNull(value: unknown): string | null {
  return typeof value === 'string' && value !== '' ? value : null;
}

/** One joined row in the shape the builder reads, or null when it is unusable. */
function asJoinedPassage(row: PassageRow): JoinedPassage | null {
  if (typeof row.passageId !== 'string' || row.passageId === '') return null;
  const ordinal = Number(row.ordinal ?? 0);
  const passageTotal = Number(row.passageTotal ?? 0);
  return {
    passageId: row.passageId,
    content: typeof row.content === 'string' ? row.content : '',
    ordinal: Number.isFinite(ordinal) ? ordinal : 0,
    title: textOrNull(row.title),
    passageTotal: Number.isFinite(passageTotal) ? passageTotal : 0,
  };
}

/**
 * The candidate passages, joined to their documents.
 *
 * The ids are chunked because D1 caps a statement's bound parameters; every
 * candidate is still read, so the chunking costs round trips and never recall.
 */
async function readPassageRows(
  ctx: DoorToolContext,
  passageIds: readonly string[]
): Promise<JoinedPassage[]> {
  const db = databaseOf(ctx);
  const rows: JoinedPassage[] = [];
  for (let start = 0; start < passageIds.length; start += MAX_BOUND_PARAMETERS) {
    const chunk = passageIds.slice(start, start + MAX_BOUND_PARAMETERS);
    const answer = await db
      .prepare(selectPassageRowsSql(chunk.length))
      .bind(...chunk)
      .all<PassageRow>();
    for (const row of answer.results ?? []) {
      const joined = asJoinedPassage(row);
      if (joined !== null) rows.push(joined);
    }
  }
  return rows;
}

/** The named refusal a provider failure answers, never a bare 500. */
function providerRefusal(error: unknown): unknown {
  const unavailable = error instanceof Error && 'code' in error && error.code === ROLE_UNAVAILABLE;
  return toolFailure(
    refusal(
      unavailable ? ROLE_UNAVAILABLE : 'SEARCH_FAILED',
      `search_vector could not reach its provider: ${providerFailureText(error)}`,
      'Retry the search. If it fails again, the embedding space or the Vectorize index is the cause.'
    )
  );
}

/** The named refusal a door-side read failure answers, with no database text. */
function readRefusal(): unknown {
  return toolFailure(
    refusal(
      'SEARCH_FAILED',
      'the vector search could not be answered from the passages table',
      'Retry the search. If it fails again, the D1 binding is the cause.'
    )
  );
}

/**
 * `search_vector`: the index's own ranking, joined to D1 for the row shape.
 *
 * The order of the work is the contract: validate, check the space, check the
 * length, then — and only then — ask Vectorize, join, and build each title at
 * read time.
 */
export const searchVector: DoorToolHandler = async (
  input: unknown,
  ctx: DoorToolContext
): Promise<unknown> => {
  const parsed = searchVectorInputSchema.safeParse(input);
  if (!parsed.success) {
    return toolFailure(
      refusal(
        'INVALID_ARGUMENT',
        `search_vector needs an embedding array of numbers, an embeddingSpaceId and an optional positive limit: ${parsed.error.message}`,
        `Send {embedding, embeddingSpaceId: "${EMBEDDING_SPACE_ID}"} with limit optional.`
      )
    );
  }

  const { embedding, embeddingSpaceId } = parsed.data;

  // The space before the dimension. A refused call never reaches the index, so a
  // door with no binding refuses a foreign space exactly as a bound door does.
  if (embeddingSpaceId !== EMBEDDING_SPACE_ID) {
    return toolFailure(
      refusal('EMBEDDING_SPACE_MISMATCH', spaceRefusalMessage(embeddingSpaceId), SPACE_ACTION)
    );
  }
  if (embedding.length !== EMBEDDING_DIMENSIONS) {
    return toolFailure(
      refusal(
        'EMBEDDING_DIMENSION_MISMATCH',
        dimensionRefusalMessage(embedding.length),
        DIMENSION_ACTION
      )
    );
  }

  const limit = Math.min(parsed.data.limit ?? DEFAULT_VECTOR_LIMIT, MAX_VECTOR_LIMIT);

  let hits: VectorHit[];
  try {
    hits = await queryVectors(embeddingEnvOf(ctx), embedding, { topK: limit });
  } catch (error) {
    return providerRefusal(error);
  }
  if (hits.length === 0) return { results: [], totalResults: 0 };

  let passages: JoinedPassage[];
  try {
    passages = await readPassageRows(
      ctx,
      hits.map((hit) => hit.id)
    );
  } catch {
    return readRefusal();
  }

  // Vectorize's order is the answer's order: the join only supplies the row, and
  // a hit whose passage is gone supplies nothing and is dropped.
  const byId = new Map(passages.map((passage) => [passage.passageId, passage]));
  const results: z.infer<typeof searchVectorRowSchema>[] = [];
  for (const hit of hits) {
    const passage = byId.get(hit.id);
    if (passage === undefined) continue;
    results.push({
      _id: passage.passageId,
      title: buildSituatingHeader({
        title: passage.title ?? undefined,
        ordinal: passage.ordinal,
        total: passage.passageTotal,
      }),
      content: passage.content,
      score: hit.score,
    });
  }

  return { results, totalResults: results.length };
};
