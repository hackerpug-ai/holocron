/**
 * LOAD-006 — the rebuild of last resort: the whole corpus into a NEW index with a
 * second provider, and the first index left exactly as it was.
 *
 * **WITHDRAWN 2026-11-09 by owner ruling (`SPRINT.md`, owner answer 7).** The
 * OpenAI `text-embedding-3-small` fallback rebuild is withdrawn: Cloudflare
 * Workers AI `bge-large-en-v1.5` at 1024 dimensions is the only embedding
 * provider, no `OPENAI_API_KEY` is used, no second provider's index is created or
 * promoted, and gate step 31 must not be run. A meaning-search parity failure is
 * now remediated as a product defect against the same 1024-dimension space. This
 * module is retained for the record, not as a live path: `holo migrate reembed`
 * still runs it unchanged, and its help says it is withdrawn.
 *
 * A Vectorize index fixes its dimension and its metric when it is created, and
 * this archive's first index is 1024 numbers from Workers AI's
 * `bge-large-en-v1.5`. If meaning-search parity fails, the PRD's only fallback is
 * OpenAI's `text-embedding-3-small`, which emits 1536 numbers, so the fallback
 * cannot live in the index that already exists: it needs a new one. This module
 * is that fallback, and it is four decisions:
 *
 * 1. **A new index, of the second provider's own dimension.** The index is read
 *    first (`wrangler vectorize get`) and created (1536, cosine) only when it is
 *    absent, with the same three metadata indexes the first index carries —
 *    `category`, `research_type`, `status` — created BEFORE the first upsert,
 *    because Vectorize only indexes metadata for vectors written after the
 *    metadata index exists. An index of any other dimension is refused by naming
 *    both numbers; nothing here truncates or pads a vector to fit.
 * 2. **Every passage, from D1, re-embedded by the second provider.** Nothing is
 *    copied: the first provider's vectors are never read, never reused and never
 *    moved. The vectors are written under this D1's own namespace (read from
 *    `embedding_state`) so a rebuild can never answer another archive's search,
 *    and carry the second space's id so a mixed index is visible in the metadata.
 * 3. **Verified by exact passage id, with LOAD-005's verifier.** The rebuild is
 *    not reported complete because it sent N vectors; it is reported complete
 *    when the index's own listing equals `SELECT id FROM passages` — the same
 *    settle-wait, quiet-window and id-by-id comparison `holo migrate vectors`
 *    runs. Equal counts never pass.
 * 4. **The first index is read-only here.** The rebuild refuses to write into the
 *    index the target names, so a flag mistake cannot refill it, and the caller
 *    records the first index's `vectorCount`, `processedUpToMutation` and id hash
 *    before and after. Promoting the new index is a binding change and belongs to
 *    the cutover sprints; this module never edits a binding.
 *
 * What this module never does: import the archive package's source (its space
 * file is read as DATA, exactly as LOAD-005 reads it), import the local fleet's
 * embedding client, print or store the OpenAI key, or accept a count as proof.
 */
import { spawn } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { formatCount } from '../export.ts';
import { sleep } from '../proc.ts';
import { MIGRATE_EXIT, MigrateError } from '../source.ts';
import { type CfApi, createCfApi } from './cf-api.ts';
import {
  type EmbeddingSpaceFacts,
  type ReembedTarget,
  readEmbeddingSpace,
  verifyVectorCompleteness,
} from './reembed.ts';

/** This file → load → migrate → src → platform → repo root. */
const HERE = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(HERE, '../../../../..');
const ARCHIVE_DIR = join(REPO_ROOT, 'packages', 'archive');
/** The pinned wrangler the workspace installs. */
const WRANGLER_BIN = join(REPO_ROOT, 'node_modules', '.bin', 'wrangler');

/** The one provider a fallback rebuild may use. */
export const SECOND_PROVIDER = 'openai';

/** The second space's name. Stamped on every vector this module writes. */
export const OPENAI_EMBEDDING_SPACE_ID = 'openai-text-embedding-3-small';
/**
 * The second space's revision.
 *
 * One revision and one dimension serve both passages and queries in the new index:
 * a query is embedded by the same model, so there is nothing to pair across
 * spaces and nothing to mix.
 */
export const OPENAI_EMBEDDING_SPACE_REVISION = 1;
/** The model `text-embedding-3-small` is named by. */
export const OPENAI_EMBEDDING_MODEL = 'text-embedding-3-small';
/** `text-embedding-3-small` emits 1536 numbers; fixed at index creation. */
export const OPENAI_EMBEDDING_DIMENSIONS = 1536;
/** The one endpoint a passage is embedded at, unless the runner names another. */
export const OPENAI_API_BASE = 'https://api.openai.com/v1';
/** The variable that may name an OpenAI-compatible base (a proxy or a gateway). */
export const OPENAI_BASE_URL_NAME = 'OPENAI_BASE_URL';
/** The variable the runner supplies the key in. Never printed, never stored. */
export const OPENAI_KEY_NAME = 'OPENAI_API_KEY';

/**
 * The embeddings endpoint this run posts to.
 *
 * `https://api.openai.com/v1/embeddings` is the default and the only endpoint the
 * gate uses. `OPENAI_BASE_URL` exists because the key belongs to the runner, not
 * to the archive, and an OpenAI-compatible base is where a key that is scoped to a
 * gateway lives — the MODEL, the dimension and the space identity do not move
 * with it, so a vector is the same vector wherever the call is answered.
 */
export function openAiEmbeddingsUrl(base: string | undefined): string {
  const trimmed = (base ?? '').trim().replace(/\/+$/, '');
  if (trimmed === '') return `${OPENAI_API_BASE}/embeddings`;
  return `${trimmed}/embeddings`;
}

/** The host an endpoint names, for a line an operator can read. */
function endpointHost(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return '(unreadable endpoint)';
  }
}

/** The index metric: the same one the first index was created with. */
export const INDEX_METRIC = 'cosine';
/** Decided once, before the first vector: the three metadata indexes. */
export const METADATA_PROPERTIES = ['category', 'research_type', 'status'] as const;

/** The sentence a run with no key prints, before any request. */
export const MISSING_KEY_SENTENCE = `holo migrate reembed: ${OPENAI_KEY_NAME} is not set`;
/** The sentence a run against anything but the rehearsal archive prints. */
export const NON_REHEARSAL_SENTENCE =
  'holo migrate reembed: only the rehearsal archive can be rebuilt';

/**
 * The two lines a finished rebuild prints.
 *
 * `rebuilt P of P passages into <index> (1536 dimensions)` is the report the gate
 * reads: the number this run wrote, the number D1 holds, the index and the
 * dimension. `missing 0, extra 0` is the id verdict beside it, so a reader never
 * has to hunt for the figure that decides.
 */
export const REBUILD_REPORT = {
  /** Every rebuilt line starts with this word. */
  linePrefix: 'rebuilt ',
  /** `rebuilt 210 of 210 passages into holocron-…-oai (1536 dimensions)`. */
  line(upserted: number, passages: number, index: string, dimensions: number): string {
    return `rebuilt ${String(upserted)} of ${String(passages)} passages into ${index} (${String(
      dimensions
    )} dimensions)`;
  },
  /** `missing 0, extra 0`. */
  verdict(missing: number, extra: number): string {
    return `missing ${String(missing)}, extra ${String(extra)}`;
  },
} as const;

/** How many vectors one upsert sends, and how many texts one provider call sends. */
export const REBUILD_BATCH_SIZE = 64;

/** How many times one provider call is attempted before its failure is final. */
const PROVIDER_ATTEMPTS = 5;
/** The first wait after a 429; each later one doubles it. */
const PROVIDER_BACKOFF_MS = 2_000;
/** One provider call may take this long. */
const PROVIDER_TIMEOUT_MS = 120_000;
/** One wrangler call may take this long. */
const WRANGLER_TIMEOUT_MS = 240_000;
/** How many times a rate-limited wrangler call is retried. */
const WRANGLER_ATTEMPTS = 5;

/** What one rebuild is given. */
export interface RebuildOptions {
  /** The second provider. Only `openai` exists. */
  readonly provider: typeof SECOND_PROVIDER;
  /** The new index's name. Never the first index's. */
  readonly newIndex: string;
  /** A client to reuse; one is created for the target's account when omitted. */
  readonly api?: CfApi;
  /** The key; read from the runner's environment when omitted. Never printed. */
  readonly apiKey?: string;
  /** An OpenAI-compatible base; the runner's `OPENAI_BASE_URL`, else the pinned base. */
  readonly baseUrl?: string;
  /** Where each report line goes; silent by default. */
  readonly print?: (line: string) => void;
  /** The platform Postgres the verifier's telemetry read goes to. */
  readonly databaseUrl?: string;
  /** The archive facts; read from the archive package when omitted. */
  readonly space?: EmbeddingSpaceFacts;
  /** Where the ndjson upsert payloads are written; a run directory by default. */
  readonly scratchDir?: string;
  /** How many passages one provider call and one upsert carry. */
  readonly batchSize?: number;
}

/** What one rebuild did, and every line it printed. */
export interface RebuildReport {
  readonly indexName: string;
  readonly dimensions: number;
  /** Passages D1 holds — the letter P of `P of P`. */
  readonly passages: number;
  /** Vectors this run wrote into the new index. */
  readonly rebuilt: number;
  /** Passage ids the new index does not hold, sorted. */
  readonly missing: readonly string[];
  /** Index ids that are not passages, sorted. */
  readonly extra: readonly string[];
  /** The smallest local-fleet embedding figure the verifier could read. */
  readonly localFleetEmbeddingCalls: number;
  /** Every line this run printed, in order. */
  readonly lines: readonly string[];
  /** 0 when the ids agree, else 1 — the number `holo migrate` exits with. */
  readonly exitCode: number;
}

/** One passage as the rebuild reads it. */
interface PassageRow extends Record<string, unknown> {
  readonly id: string;
  readonly text: string;
  readonly document_id: string | null;
  readonly revision: number | null;
  readonly category: string | null;
  readonly research_type: string | null;
  readonly status: string | null;
}

/** Every passage, with the document state its metadata carries. */
const PASSAGES_SQL = `SELECT p.id AS id,
       p.text AS text,
       p.document_id AS document_id,
       d.revision AS revision,
       d.category AS category,
       d.research_type AS research_type,
       d.status AS status
  FROM passages p
  LEFT JOIN documents d ON d.id = p.document_id
 ORDER BY p.id`;

/** The index as `wrangler vectorize get` reports it. */
interface IndexShape {
  readonly name: string;
  readonly dimensions: number;
  readonly metric: string;
}

interface WranglerResult {
  readonly code: number;
  readonly stdout: string;
  readonly stderr: string;
}

/** One wrangler call, argv only, stdin closed. */
function runWranglerOnce(args: readonly string[]): Promise<WranglerResult> {
  return new Promise((finish) => {
    const child = spawn(WRANGLER_BIN, [...args], {
      cwd: ARCHIVE_DIR,
      env: { ...process.env, CI: '1', WRANGLER_SEND_METRICS: 'false' },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    let settled = false;
    const done = (result: WranglerResult): void => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      finish(result);
    };
    const timer = setTimeout(() => {
      stderr += `\n[rebuild] wrangler ${args.join(' ')} did not finish in ${String(WRANGLER_TIMEOUT_MS)}ms`;
      try {
        child.kill('SIGKILL');
      } catch {
        // Already gone.
      }
      done({ code: -1, stdout, stderr });
    }, WRANGLER_TIMEOUT_MS);
    child.stdout?.setEncoding('utf8');
    child.stderr?.setEncoding('utf8');
    child.stdout?.on('data', (chunk: string) => {
      stdout += chunk;
    });
    child.stderr?.on('data', (chunk: string) => {
      stderr += chunk;
    });
    child.on('error', (error) => {
      done({ code: -1, stdout, stderr: `${stderr}${error.message}` });
    });
    child.on('close', (code) => {
      done({ code: code ?? -1, stdout, stderr });
    });
  });
}

/** True when Cloudflare answered "slow down" rather than "no". */
function rateLimited(result: WranglerResult): boolean {
  return /rate limited|10429|\b429\b/i.test(`${result.stdout}\n${result.stderr}`);
}

/**
 * True when Cloudflare failed for a moment rather than refusing.
 *
 * A rebuild issues many calls over many minutes, and any one of them can land on
 * a bad moment of the control plane (a 5xx, a gateway timeout, a reset socket).
 * Repeating the same call is the right answer; the last attempt is still the
 * verdict, so nothing is excused forever. A definite answer — including
 * `vectorize.index.not_found` — never matches, so absence is not retried.
 */
function transientlyFailed(result: WranglerResult): boolean {
  return transientlyFailedText(`${result.stdout}\n${result.stderr}`);
}

/**
 * The same test, for a failure that arrived as a thrown message rather than a
 * child process. A rate limit belongs here too: a read that Cloudflare asked us to
 * slow down for is not an answer about the index.
 */
function transientlyFailedText(text: string): boolean {
  return /Gateway Timeout|\b50[0234]\b|timed out|ECONNRESET|socket hang up|internal error|rate limited|10429/i.test(
    text
  );
}

/** Wrangler's own words, cleaned of its progress lines. */
function wranglerDetail(result: WranglerResult): string {
  return `${result.stdout}\n${result.stderr}`
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line !== '' && !line.startsWith('🪵'))
    .slice(-6)
    .join(' | ');
}

/**
 * One wrangler call that must succeed, with a 429 or a transient 5xx waited out.
 *
 * Vectorize refuses bursts with `10429 Rate limited`, and a rebuild of six
 * million tokens issues many calls: a rate limit is a wait, not a failure, and it
 * is retried before anything is called missing.
 */
async function wrangler(args: readonly string[]): Promise<WranglerResult> {
  let last: WranglerResult = { code: -1, stdout: '', stderr: 'not run' };
  for (let attempt = 1; attempt <= WRANGLER_ATTEMPTS; attempt += 1) {
    last = await runWranglerOnce(args);
    if (last.code === 0 || (!rateLimited(last) && !transientlyFailed(last))) return last;
    await sleep(5_000 * attempt);
  }
  return last;
}

/** The index as the account reports it, or null when it does not exist. */
async function readIndex(indexName: string): Promise<IndexShape | null> {
  const result = await wrangler(['vectorize', 'get', indexName, '--json']);
  if (result.code !== 0) {
    const words = `${result.stdout}${result.stderr}`;
    // Wrangler names an absent index `vectorize.index.not_found` (and older
    // builds say `not found`); both mean the index is not there to read, which
    // is the state a first run starts from — not a failure.
    if (/not found|not_found|does not exist|No such|\b404\b/i.test(words)) return null;
    throw new MigrateError(
      `CF_API_REQUEST: wrangler vectorize get ${indexName} exited ${String(result.code)}: ${wranglerDetail(result)}`,
      MIGRATE_EXIT.couldNotCheck
    );
  }
  let parsed: { name?: unknown; config?: { dimensions?: unknown; metric?: unknown } };
  try {
    parsed = JSON.parse(result.stdout) as typeof parsed;
  } catch {
    throw new MigrateError(
      `CF_API_REQUEST: wrangler vectorize get ${indexName} printed no JSON`,
      MIGRATE_EXIT.couldNotCheck
    );
  }
  const dimensions = Number(parsed.config?.dimensions);
  if (!Number.isFinite(dimensions)) {
    throw new MigrateError(
      `CF_API_REQUEST: wrangler vectorize get ${indexName} printed no dimensions`,
      MIGRATE_EXIT.couldNotCheck
    );
  }
  return {
    name: typeof parsed.name === 'string' ? parsed.name : indexName,
    dimensions,
    metric: typeof parsed.config?.metric === 'string' ? parsed.config.metric : '',
  };
}

/** The metadata indexes the index carries, by property name. */
async function readMetadataIndexes(
  indexName: string
): Promise<{ propertyName: string; type: string }[]> {
  const result = await wrangler(['vectorize', 'list-metadata-index', indexName, '--json']);
  if (result.code !== 0) {
    throw new MigrateError(
      `CF_API_REQUEST: wrangler vectorize list-metadata-index ${indexName} exited ${String(
        result.code
      )}: ${wranglerDetail(result)}`,
      MIGRATE_EXIT.couldNotCheck
    );
  }
  try {
    const parsed = JSON.parse(result.stdout) as { propertyName?: unknown; type?: unknown }[];
    return parsed.map((entry) => ({
      propertyName: String(entry.propertyName ?? ''),
      type: String(entry.type ?? ''),
    }));
  } catch {
    throw new MigrateError(
      `CF_API_REQUEST: wrangler vectorize list-metadata-index ${indexName} printed no JSON`,
      MIGRATE_EXIT.couldNotCheck
    );
  }
}

/**
 * The new index, at the second provider's dimension, with the same three metadata
 * indexes — created before the first vector is sent.
 *
 * An existing index is accepted only at 1536 numbers. Any other dimension is
 * refused by naming both numbers, because the alternative is either a mixed index
 * or a truncation, and both are wrong in a way nobody sees until a search
 * answers badly.
 */
async function ensureNewIndex(
  indexName: string,
  print: (line: string) => void
): Promise<IndexShape> {
  const existing = await readIndex(indexName);
  if (existing !== null) {
    if (existing.dimensions !== OPENAI_EMBEDDING_DIMENSIONS) {
      throw new MigrateError(
        `holo migrate reembed: ${indexName} holds ${String(existing.dimensions)} dimensions and this rebuild writes ${String(
          OPENAI_EMBEDDING_DIMENSIONS
        )}; a vector is never truncated or padded to fit, so name a new index`,
        MIGRATE_EXIT.refused
      );
    }
    print(`index: ${indexName} (${String(existing.dimensions)} dimensions, already created)`);
  } else {
    const created = await wrangler([
      'vectorize',
      'create',
      indexName,
      `--dimensions=${String(OPENAI_EMBEDDING_DIMENSIONS)}`,
      `--metric=${INDEX_METRIC}`,
    ]);
    if (created.code !== 0) {
      throw new MigrateError(
        `CF_API_REQUEST: wrangler vectorize create ${indexName} exited ${String(created.code)}: ${wranglerDetail(created)}`,
        MIGRATE_EXIT.couldNotCheck
      );
    }
    print(
      `index: ${indexName} created (${String(OPENAI_EMBEDDING_DIMENSIONS)} dimensions, ${INDEX_METRIC})`
    );
  }

  // The metadata indexes have to exist before the first vector: Vectorize only
  // indexes metadata for vectors written after the metadata index is created.
  const present = new Set(
    (await readMetadataIndexes(indexName)).map((entry) => entry.propertyName)
  );
  const created: string[] = [];
  for (const property of METADATA_PROPERTIES) {
    if (present.has(property)) continue;
    const result = await wrangler([
      'vectorize',
      'create-metadata-index',
      indexName,
      `--propertyName=${property}`,
      '--type=string',
    ]);
    if (result.code !== 0) {
      throw new MigrateError(
        `CF_API_REQUEST: wrangler vectorize create-metadata-index ${indexName} ${property} exited ${String(
          result.code
        )}: ${wranglerDetail(result)}`,
        MIGRATE_EXIT.couldNotCheck
      );
    }
    created.push(property);
  }
  const final = await readIndex(indexName);
  if (final === null || final.dimensions !== OPENAI_EMBEDDING_DIMENSIONS) {
    throw new MigrateError(
      `CF_API_REQUEST: ${indexName} did not read back at ${String(OPENAI_EMBEDDING_DIMENSIONS)} dimensions`,
      MIGRATE_EXIT.couldNotCheck
    );
  }
  print(
    `metadata indexes: ${METADATA_PROPERTIES.join(', ')}${
      created.length === 0 ? ' (already present)' : ` (created ${created.join(', ')})`
    }`
  );
  return final;
}

/** This D1's Vectorize namespace, from `embedding_state`; null when nothing wrote one. */
async function readNamespace(
  api: CfApi,
  databaseId: string,
  space: EmbeddingSpaceFacts
): Promise<string | null> {
  const rows = await api.rows<{ value: string }>(
    databaseId,
    'SELECT value FROM embedding_state WHERE key = ?',
    [space.namespaceKey]
  );
  const value = rows[0]?.value;
  return typeof value === 'string' && value !== '' ? value : null;
}

/** The vector metadata the second space's vectors carry. */
function secondSpaceMetadata(row: PassageRow): Record<string, string | number> {
  const metadata: Record<string, string | number> = {
    embeddingSpaceId: OPENAI_EMBEDDING_SPACE_ID,
    revision: Number(row.revision ?? 1),
  };
  if (row.document_id !== null) metadata.documentId = row.document_id;
  if (typeof row.category === 'string' && row.category !== '') metadata.category = row.category;
  if (typeof row.research_type === 'string' && row.research_type !== '') {
    metadata.research_type = row.research_type;
  }
  if (typeof row.status === 'string' && row.status !== '') metadata.status = row.status;
  return metadata;
}

/**
 * Embeds a batch of passage texts with the second provider.
 *
 * `text-embedding-3-small` answers one vector per input, in the order the inputs
 * were sent. A vector of any other length is a refusal, never something to cut to
 * fit: the index it would land in holds exactly 1536 numbers.
 */
export async function embedWithSecondProvider(
  apiKey: string,
  texts: readonly string[],
  options: {
    readonly model?: string;
    /** The OpenAI-compatible base to post to; the pinned base when omitted. */
    readonly baseUrl?: string;
  } = {}
): Promise<number[][]> {
  const model = options.model ?? OPENAI_EMBEDDING_MODEL;
  const url = openAiEmbeddingsUrl(options.baseUrl ?? process.env[OPENAI_BASE_URL_NAME]);
  let lastFailure = '';
  for (let attempt = 1; attempt <= PROVIDER_ATTEMPTS; attempt += 1) {
    let response: Response;
    try {
      response = await fetch(url, {
        method: 'POST',
        headers: { authorization: `Bearer ${apiKey}`, 'content-type': 'application/json' },
        body: JSON.stringify({ model, input: texts, encoding_format: 'float' }),
        signal: AbortSignal.timeout(PROVIDER_TIMEOUT_MS),
      });
    } catch (error) {
      lastFailure = `the provider could not be reached (${error instanceof Error ? error.message : String(error)})`;
      if (attempt === PROVIDER_ATTEMPTS) break;
      await sleep(PROVIDER_BACKOFF_MS * 2 ** (attempt - 1));
      continue;
    }

    if (response.status === 429 || response.status >= 500) {
      // A 429 or a 5xx is the provider asking for time, not a verdict about the
      // corpus. The body is never echoed: a failure is named by status only.
      lastFailure = `the provider answered ${String(response.status)}`;
      if (attempt === PROVIDER_ATTEMPTS) break;
      await sleep(PROVIDER_BACKOFF_MS * 2 ** (attempt - 1));
      continue;
    }

    if (!response.ok) {
      const detail = (await response.text()).slice(0, 300);
      throw new MigrateError(
        `holo migrate reembed: the second provider refused this batch (${String(
          response.status
        )} ${detail})`,
        MIGRATE_EXIT.couldNotCheck
      );
    }

    const payload = (await response.json()) as {
      data?: { index?: number; embedding?: number[] }[];
    };
    const answered = payload.data ?? [];
    if (answered.length !== texts.length) {
      throw new MigrateError(
        `holo migrate reembed: the second provider answered ${String(answered.length)} vectors for ${String(
          texts.length
        )} texts`,
        MIGRATE_EXIT.couldNotCheck
      );
    }
    const ordered = [...answered].sort((left, right) => Number(left.index) - Number(right.index));
    return ordered.map((entry, at) => {
      const values = entry.embedding;
      if (!Array.isArray(values) || values.length !== OPENAI_EMBEDDING_DIMENSIONS) {
        throw new MigrateError(
          `holo migrate reembed: the second provider answered ${String(
            Array.isArray(values) ? values.length : 0
          )} numbers at position ${String(at)}, not ${String(OPENAI_EMBEDDING_DIMENSIONS)}; a vector is never truncated or padded to fit`,
          MIGRATE_EXIT.couldNotCheck
        );
      }
      return values;
    });
  }
  throw new MigrateError(
    `holo migrate reembed: ${lastFailure || 'the second provider never answered'}`,
    MIGRATE_EXIT.couldNotCheck
  );
}

/** One `vectorize upsert` payload, written as ndjson and deleted after the call. */
async function upsertBatch(
  scratchDir: string,
  indexName: string,
  batchNumber: number,
  vectors: readonly Record<string, unknown>[]
): Promise<void> {
  mkdirSync(scratchDir, { recursive: true });
  const file = join(scratchDir, `upsert-${String(batchNumber).padStart(4, '0')}.ndjson`);
  writeFileSync(file, `${vectors.map((vector) => JSON.stringify(vector)).join('\n')}\n`, 'utf8');
  try {
    const result = await wrangler(['vectorize', 'upsert', indexName, '--file', file, '--json']);
    if (result.code !== 0) {
      throw new MigrateError(
        `CF_API_REQUEST: wrangler vectorize upsert ${indexName} exited ${String(result.code)}: ${wranglerDetail(result)}`,
        MIGRATE_EXIT.couldNotCheck
      );
    }
  } finally {
    rmSync(file, { force: true });
  }
}

/** Splits a list into batches of at most `size`. */
function batches<T>(items: readonly T[], size: number): T[][] {
  const out: T[][] = [];
  for (let index = 0; index < items.length; index += size) {
    out.push(items.slice(index, index + size));
  }
  return out;
}

/** How many times the verdict read is repeated when the control plane blinks. */
const VERDICT_ATTEMPTS = 4;

/**
 * The verifier's verdict, repeated while the failure is only a control-plane
 * hiccup.
 *
 * The verifier lists the whole index through the Cloudflare API, and that listing
 * can answer `504 Gateway Timeout` while the index is busy taking the vectors this
 * same run just wrote. A read that failed is not a verdict about the corpus, and
 * reporting it as one would fail a rebuild that actually landed — so the read is
 * repeated. The last attempt is still the answer: a real refusal surfaces at once,
 * and a persistent one surfaces when the attempts run out.
 */
async function verdictWithRetry(
  read: () => Promise<Awaited<ReturnType<typeof verifyVectorCompleteness>>>
): Promise<Awaited<ReturnType<typeof verifyVectorCompleteness>>> {
  let last: unknown = new Error('the verdict was never attempted');
  for (let attempt = 1; attempt <= VERDICT_ATTEMPTS; attempt += 1) {
    try {
      return await read();
    } catch (error) {
      last = error;
      const message = error instanceof Error ? error.message : String(error);
      if (attempt === VERDICT_ATTEMPTS || !transientlyFailedText(message)) break;
      await sleep(5_000 * attempt);
    }
  }
  throw last;
}

/**
 * Rebuilds every passage of `target`'s D1 into `options.newIndex` with the second
 * provider, verifies the result by exact passage id, and returns the report.
 *
 * The first index is never written. A run that cannot finish refuses before it
 * writes anything it cannot verify: the key and the target are checked first, the
 * index is created and read back at 1536 before the first upsert, and the report
 * is exit 0 only when the new index lists exactly D1's passage ids.
 */
export async function rebuildIntoNewIndex(
  target: ReembedTarget,
  options: RebuildOptions
): Promise<RebuildReport> {
  const print = options.print ?? (() => {});
  if (options.provider !== SECOND_PROVIDER) {
    throw new MigrateError(
      `holo migrate reembed: provider '${String(options.provider)}' is not one this rebuild can use (only ${SECOND_PROVIDER})`,
      MIGRATE_EXIT.refused
    );
  }
  const newIndex = options.newIndex.trim();
  if (newIndex === '') {
    throw new MigrateError(
      'holo migrate reembed: --into needs the new index name',
      MIGRATE_EXIT.refused
    );
  }
  if (newIndex === target.indexName) {
    // The one index this task must never write. Refusing here is what makes a
    // flag mistake a refusal instead of a refill.
    throw new MigrateError(
      `holo migrate reembed: ${newIndex} is the first index; the rebuild writes a NEW index and never the one it reads`,
      MIGRATE_EXIT.refused
    );
  }
  const apiKey = options.apiKey ?? process.env[OPENAI_KEY_NAME];
  if (apiKey === undefined || apiKey === '') {
    throw new MigrateError(MISSING_KEY_SENTENCE, MIGRATE_EXIT.refused);
  }
  const space = options.space ?? readEmbeddingSpace();
  const api = options.api ?? createCfApi({ accountId: target.accountId });
  const batchSize = Math.max(1, options.batchSize ?? REBUILD_BATCH_SIZE);
  const scratchDir =
    options.scratchDir ?? join(REPO_ROOT, '.tmp', 'LOAD-006', `rebuild-${String(process.pid)}`);

  // Before anything is written: the index exists at the second provider's
  // dimension with its metadata indexes.
  const index = await ensureNewIndex(newIndex, print);

  const namespace = await readNamespace(api, target.databaseId, space);
  if (namespace === null) {
    throw new MigrateError(
      `holo migrate reembed: ${target.databaseName} holds no Vectorize namespace, so nothing has been embedded here and there is nothing to rebuild`,
      MIGRATE_EXIT.couldNotCheck
    );
  }
  print(`namespace: ${namespace}`);
  print(
    `space: ${OPENAI_EMBEDDING_SPACE_ID} (${OPENAI_EMBEDDING_MODEL}, revision ${String(
      OPENAI_EMBEDDING_SPACE_REVISION
    )})`
  );
  // Which host answered, named by host only: the endpoint a run used is part of
  // the evidence, the credential never is.
  print(
    `endpoint: ${endpointHost(openAiEmbeddingsUrl(options.baseUrl ?? process.env[OPENAI_BASE_URL_NAME]))}`
  );

  const passages = await api.rows<PassageRow>(target.databaseId, PASSAGES_SQL);
  if (passages.length === 0) {
    throw new MigrateError(
      `holo migrate reembed: ${target.databaseName} holds no passages to rebuild`,
      MIGRATE_EXIT.couldNotCheck
    );
  }
  print(`passages: ${formatCount(passages.length)} read from ${target.databaseName}`);

  let rebuilt = 0;
  for (const [batchNumber, batch] of batches(passages, batchSize).entries()) {
    const vectors = await embedWithSecondProvider(
      apiKey,
      batch.map((passage) => passage.text),
      options.baseUrl === undefined ? {} : { baseUrl: options.baseUrl }
    );
    await upsertBatch(
      scratchDir,
      newIndex,
      batchNumber,
      batch.map((passage, at) => ({
        id: passage.id,
        values: vectors[at],
        namespace,
        metadata: secondSpaceMetadata(passage),
      }))
    );
    rebuilt += batch.length;
    print(
      `embedded ${formatCount(rebuilt)} of ${formatCount(passages.length)} passages with ${OPENAI_EMBEDDING_MODEL}`
    );
  }

  // The verdict is the verifier's, on the new index: exact ids, not a count.
  //
  // It is LOAD-005's verifier unchanged, so it brings LOAD-005's local-fleet
  // figure with it — counted from the archive's own first queued embedding job,
  // which means an archive on which `embed-queue` never ran has no window and the
  // verifier refuses (exit 4) instead of printing a figure it did not measure.
  // That prerequisite is recorded in `TASK-LOAD-006.md`: rehearse the archive
  // before rebuilding it. Nothing here relaxes it for `holo migrate vectors`.
  const verdict = await verdictWithRetry(() =>
    verifyVectorCompleteness(
      { ...target, indexName: newIndex },
      {
        api,
        space: { ...space, spaceId: OPENAI_EMBEDDING_SPACE_ID },
        print,
        ...(options.databaseUrl === undefined ? {} : { databaseUrl: options.databaseUrl }),
      }
    )
  );

  const lines: string[] = [
    REBUILD_REPORT.line(rebuilt, passages.length, newIndex, index.dimensions),
    REBUILD_REPORT.verdict(verdict.missing.length, verdict.extra.length),
  ];
  for (const line of lines) print(line);

  return {
    indexName: newIndex,
    dimensions: index.dimensions,
    passages: passages.length,
    rebuilt,
    missing: verdict.missing,
    extra: verdict.extra,
    localFleetEmbeddingCalls: verdict.localFleetEmbeddingCalls,
    lines,
    exitCode:
      verdict.missing.length === 0 && verdict.extra.length === 0
        ? MIGRATE_EXIT.ok
        : MIGRATE_EXIT.notDone,
  };
}
