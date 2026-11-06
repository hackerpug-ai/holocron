/**
 * HIVE-009 — the corpus loader that builds the hive's own device-shaped source.
 *
 * The hive's survivor data comes from the hive itself: this loader runs ON the
 * hive's host, from the shipped tree, against a database the host created in its own
 * `fulcrum-hive-pg` and migrated with the DEVICE migration set. It writes the
 * repository's committed corpus through the product's own ingestion path
 * (`writeDocumentCorpus`) and fills every NULL passage embedding through the host's
 * own keyed router `embed` role (`embedRun` with an `embedFn`). No passage and no
 * vector is ever written with SQL, and no machine, model or port is named here: the
 * router is read through HIVE-010's `readHiveRouter()`.
 *
 * Nothing is read from another machine's database. `inference_telemetry` is not written:
 * the `embedFn` below calls the router directly rather than through the instrumented
 * client, so the hive's call history starts with its first run.
 *
 * Usage (on the host, from the release tree, with `DATABASE_URL` naming the source):
 *   DATABASE_URL=postgres://…/<source> bun packages/platform/src/hive/survivor-source.ts --documents 3
 *   {"database":"<source>","sources":3,"passages":9,"embedded":9,"withoutEmbedding":0,"processed":9}
 *
 * A rerun resumes: `writeDocumentCorpus` upserts by its deterministic source and
 * passage ids, and `embedRun` embeds only the rows that still hold NULL, so a call
 * cut off by Herdr's 600 s cap leaves nothing to redo and nothing to duplicate.
 */
import { createSql, type Sql } from '../db/client.ts';
import { SEARCH_CORPUS_DOCUMENTS } from '../db/fixtures/search-corpus.ts';
import { writeDocumentCorpus } from '../etl/corpus-write.ts';
import { getFleetManifest } from '../fleet/manifest.ts';
import { applyEmbedPrefix, type EmbedMode } from '../inference/embed.ts';
import { embedRun } from '../inference/embed-run.ts';
import { FleetRouterError, type HiveRouter, readHiveRouter } from './fleet-router.ts';

/**
 * The fixed epoch the source's deterministic ids are derived from. It is a
 * committed constant, never `now()`: a rebuild of the same source produces the same
 * source and passage ids, so a resumed run upserts instead of duplicating.
 */
export const HIVE_SOURCE_EPOCH_MS = Date.UTC(2026, 0, 1);

/** One embed call's ceiling; the host's router answers an embedding in well under it. */
const EMBED_TIMEOUT_MS = 60_000;

/** The source and passage counts the `source` verb prints, plus what is still NULL. */
export interface SourceCounts {
  readonly database: string;
  readonly sources: number;
  readonly passages: number;
  readonly embedded: number;
  readonly withoutEmbedding: number;
  readonly processed: number;
}

/** Why the loader stopped, by name, with the state's own sentence. */
export class SurvivorSourceError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(`${code}: ${message}`);
    this.name = 'SurvivorSourceError';
    this.code = code;
  }
}

/**
 * The database this loader writes, named only — never the URL, and never a
 * credential that could be inside it.
 */
export function databaseNameFromUrl(databaseUrl: string): string {
  try {
    return (new URL(databaseUrl).pathname || '/').replace(/^\//, '') || '(unnamed)';
  } catch {
    throw new SurvivorSourceError(
      'HIVE_SOURCE_NO_DATABASE_URL',
      'DATABASE_URL does not name a database this loader can write'
    );
  }
}

/** `--documents <n>`: the first n committed corpus documents, or all of them. */
export function parseDocumentCount(argv: readonly string[]): number {
  let count = SEARCH_CORPUS_DOCUMENTS.length;
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === '--documents') {
      const value = argv[index + 1];
      const parsed = Number(value);
      if (value === undefined || !Number.isInteger(parsed) || parsed <= 0) {
        throw new SurvivorSourceError(
          'HIVE_SOURCE_BAD_ARGUMENT',
          '--documents needs a positive whole number of documents'
        );
      }
      if (parsed > SEARCH_CORPUS_DOCUMENTS.length) {
        throw new SurvivorSourceError(
          'HIVE_SOURCE_BAD_ARGUMENT',
          `--documents ${parsed} is more than the ${SEARCH_CORPUS_DOCUMENTS.length} committed corpus documents`
        );
      }
      count = parsed;
      index += 1;
    }
  }
  return count;
}

/** The vector the router's `embed` role returned, or a named refusal. */
function vectorFrom(body: unknown): number[] | null {
  if (typeof body !== 'object' || body === null) return null;
  const data = (body as { data?: unknown }).data;
  if (!Array.isArray(data) || data.length === 0) return null;
  const first = data[0];
  if (typeof first !== 'object' || first === null) return null;
  const embedding = (first as { embedding?: unknown }).embedding;
  if (!Array.isArray(embedding)) return null;
  const vector: number[] = [];
  for (const value of embedding) {
    if (typeof value !== 'number' || !Number.isFinite(value)) return null;
    vector.push(value);
  }
  return vector;
}

/**
 * The `embedFn` `embedRun` fills NULL passages with: one POST to the host router's
 * `/v1/embeddings` for the `embed` role, with the manifest's document prefix applied
 * by `applyEmbedPrefix` and the key reached only through `router.authorization()`.
 *
 * Every message this can throw names a state, never the address, the port or the key.
 */
export function hiveEmbedFn(
  router: HiveRouter,
  policy: { readonly dimension: number; readonly prefix: { query: string; document: string } }
): (text: string, mode: EmbedMode) => Promise<number[]> {
  const endpoint = `http://127.0.0.1:${router.port}`;
  return async (text, mode) => {
    const input = applyEmbedPrefix(text, mode, {
      query: policy.prefix.query,
      document: policy.prefix.document,
    });

    let res: Response;
    try {
      res = await fetch(`${endpoint}/v1/embeddings`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: router.authorization() },
        body: JSON.stringify({ model: 'embed', input }),
        signal: AbortSignal.timeout(EMBED_TIMEOUT_MS),
      });
    } catch {
      // A refused connection, a refused key handshake or a timeout. The state is all
      // a caller may quote: the address and the key never leave this function.
      throw new SurvivorSourceError(
        'HIVE_SOURCE_ROUTER_UNAVAILABLE',
        "the hive's model router did not answer an embed call on this host"
      );
    }

    if (res.status !== 200) {
      throw new SurvivorSourceError(
        'HIVE_SOURCE_ROUTER_UNAVAILABLE',
        `the hive's model router refused an embed call (status ${res.status})`
      );
    }

    let body: unknown;
    try {
      body = await res.json();
    } catch {
      throw new SurvivorSourceError(
        'HIVE_SOURCE_EMBED_UNREADABLE',
        "the hive's model router answered an embed call with something that is not JSON"
      );
    }

    const vector = vectorFrom(body);
    if (vector === null) {
      throw new SurvivorSourceError(
        'HIVE_SOURCE_EMBED_UNREADABLE',
        "the hive's model router answered an embed call without a vector"
      );
    }
    if (vector.length !== policy.dimension) {
      throw new SurvivorSourceError(
        'HIVE_SOURCE_EMBED_DIMENSION',
        `the hive's model router answered with ${vector.length} dimensions, and the embed role's policy names ${policy.dimension}`
      );
    }
    return vector;
  };
}

/**
 * Writes the first `count` committed corpus documents through `writeDocumentCorpus`,
 * embeds every NULL passage through the host's router, and reports the counts.
 */
export async function buildSurvivorSource(options: {
  readonly databaseUrl: string;
  readonly count: number;
  readonly router?: HiveRouter;
}): Promise<SourceCounts> {
  const database = databaseNameFromUrl(options.databaseUrl);
  const router = options.router ?? readHiveRouter();
  const manifest = getFleetManifest();
  const embedRole = manifest.roles.embed;
  const policy = embedRole.embed;
  if (policy === undefined) {
    throw new SurvivorSourceError(
      'HIVE_SOURCE_MANIFEST_INCOMPLETE',
      'the fleet manifest declares no embed dimension and prefix policy for the embed role'
    );
  }

  const endpoint = `http://127.0.0.1:${router.port}`;
  const documents = SEARCH_CORPUS_DOCUMENTS.slice(0, options.count);
  const sql: Sql = createSql(options.databaseUrl);

  try {
    for (const document of documents) {
      await writeDocumentCorpus(
        sql,
        {
          id: `hive-source-${document.n}`,
          title: document.title,
          content: document.body,
          created_at_ms: HIVE_SOURCE_EPOCH_MS + document.n * 1000,
        },
        {
          embeddingMetaSource: 'hive:survivor-source',
          embeddingMeta: {
            embeddingDimension: policy.embeddingDimension,
            modelId: 'embed',
            modelRevision: embedRole.modelRevision,
            provider: 'fleet',
            endpoint,
          },
        }
      );
    }

    const run = await embedRun({
      sql,
      embedFn: hiveEmbedFn(router, {
        dimension: policy.embeddingDimension,
        prefix: policy.prefixPolicy,
      }),
    });

    const rows = await sql<
      { sources: string; passages: string; embedded: string; without_embedding: string }[]
    >`
      SELECT
        (SELECT count(*) FROM sources)::text AS sources,
        (SELECT count(*) FROM passages)::text AS passages,
        (SELECT count(*) FROM passages WHERE embedding IS NOT NULL)::text AS embedded,
        (SELECT count(*) FROM passages WHERE embedding IS NULL)::text AS without_embedding
    `;
    const row = rows[0];
    return {
      database,
      sources: Number(row?.sources ?? '0'),
      passages: Number(row?.passages ?? '0'),
      embedded: Number(row?.embedded ?? '0'),
      withoutEmbedding: Number(row?.without_embedding ?? '0'),
      processed: run.processed,
    };
  } finally {
    await sql.end({ timeout: 5 });
  }
}

// Import-safe module: the loader runs only when this file IS the entry, so a test or
// another module can import `buildSurvivorSource` without writing anything.
if (import.meta.main) {
  try {
    const databaseUrl = (process.env.DATABASE_URL ?? '').trim();
    if (databaseUrl === '') {
      throw new SurvivorSourceError(
        'HIVE_SOURCE_NO_DATABASE_URL',
        'DATABASE_URL is not set, so no database was written'
      );
    }
    const counts = await buildSurvivorSource({
      databaseUrl,
      count: parseDocumentCount(process.argv.slice(2)),
    });
    process.stdout.write(`${JSON.stringify(counts)}\n`);
  } catch (error) {
    if (error instanceof FleetRouterError) {
      // The router state is the whole message: it names no address, port or key.
      process.stderr.write(`${error.message}\n`);
      process.exit(1);
    }
    if (error instanceof SurvivorSourceError) {
      process.stderr.write(`${error.message}\n`);
      process.exit(1);
    }
    throw error;
  }
}
