/**
 * TOOL-004 — `search_vector` queries a matching embedding space, and refuses any
 * other by name.
 *
 * Everything here is real. `createLocalArchive()` migrates a run-scoped local D1,
 * `holo clients issue --local` writes the client rows through the real operator
 * CLI, `startDoor()` boots the package's Worker with the real `wrangler dev` on
 * that same state directory, and every call goes over Streamable HTTP through
 * the official MCP SDK client. The vector the matching call sends is the one the
 * real remote Vectorize index holds for the saved passage, read back with the
 * real `wrangler vectorize get-vectors`; it is never recorded, replayed or
 * synthesised anywhere in this file.
 *
 * The two worlds the acceptance criterion names:
 *
 * - `vector_world` — `CLOUDFLARE_ENV=preview` is set for the whole file, so the
 *   CLI seed, the door boot and the Worker's own bindings all resolve the same
 *   preview D1 and the same preview AI/Vectorize bindings. `vec-agent` saves
 *   `Vector target` through `store_document`, and the case waits until
 *   `search_vector` answers the passage's own stored vector, so the passage is
 *   queryable before the proof asserts on its page.
 * - `vector_bare_door` — the same boot with `CLOUDFLARE_ENV` deleted, so the
 *   Worker has no `AI` and no `VECTORIZE` binding at all. That is a real
 *   disconnected provider, not a mock: a refusal that still answers there is a
 *   refusal that ran before any index call, and a full call must name the absent
 *   provider instead of failing as a bare HTTP 500.
 */
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { describe, expect, it } from 'vitest';
import { DEFAULT_VECTOR_LIMIT, MAX_VECTOR_LIMIT } from '../../src/door/tools/vector';
import { connectClient, createLocalArchive, startDoor } from '../harness/door-harness';
import { type D1Row, d1Rows, holo } from '../harness/holo-cli';

/**
 * The preview stack, selected for the whole file.
 *
 * The CLI seed, the door boot and the Worker's own bindings each resolve their
 * own environment; `CLOUDFLARE_ENV` is the one switch all three honour (wrangler
 * reads it as the default `--env`), so the seed and the Worker can never end up
 * on different databases. `vector_bare_door` deletes it for its own boot.
 */
process.env.CLOUDFLARE_ENV = 'preview';

/** The PRD's readiness bound: a save is findable within five minutes. */
const READINESS_CEILING_MS = 300_000;
/** How often the readiness poll wakes up. Vectorize settles in seconds. */
const POLL_INTERVAL_MS = 10_000;
/** One case's own timeout: the readiness ceiling plus two boots and teardown. */
const CASE_TIMEOUT_MS = 420_000;

/** The live embedding space the door's index holds, spelled as the wire states it. */
const LIVE_SPACE = 'cf-bge-large-en-v1.5';
/** The live dimension, spelled as the wire states it. */
const LIVE_DIMENSIONS = 1024;
/** A foreign space with the same length as the live one: dimension is not identity. */
const FOREIGN_SPACE = 'qwen3-embedding-1024';
/** The preview Vectorize index every passage vector lands in. */
const PREVIEW_INDEX = 'holocron-archive-passages-preview';

/** The document `vector_world` saves through the door. */
const TARGET_TITLE = 'Vector target';
const TARGET_CONTENT =
  'The heliograph relay at Cape Sorrel flashed its last message in 1911. Marker zqvector.';
/** The situating header the door must build at read time, from `documents.title`. */
const TARGET_HEADER = `Document: ${TARGET_TITLE} | Passage 1/1`;
/** The phrase in the saved passage, so a row is provably the passage itself. */
const TARGET_PHRASE = 'Cape Sorrel';

/** A marker the passage carries, so the lexical leg finds it by exact word. */
const MARKER_QUERY = 'zqvector';

/** A three-number vector: the wrong length, and the shortest one Zod accepts. */
const SHORT_VECTOR = [0.1, 0.2, 0.3];

/** A vector of the live length whose values are irrelevant: the space check runs first. */
const LIVE_LENGTH_VECTOR = Array.from({ length: LIVE_DIMENSIONS }, (_, index) => (index % 7) / 7);

/** A `callTool` answer as this file reads it. The SDK's return type is a union. */
type CallToolAnswer = {
  readonly content?: readonly { readonly type?: string; readonly text?: string }[];
  readonly structuredContent?: Record<string, unknown>;
  readonly isError?: boolean;
};

/** One search row as the door answers it. */
type SearchRow = Record<string, unknown>;

/** One search answer as the door answers it. */
type SearchAnswer = {
  readonly results: readonly SearchRow[];
  readonly totalResults: number;
};

/** One vector as `wrangler vectorize get-vectors` prints it. */
type StoredVector = {
  readonly id: string;
  readonly namespace?: string;
  readonly metadata?: Record<string, unknown>;
  readonly values?: readonly number[];
};

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ARCHIVE_DIR = path.resolve(HERE, '../..');
const REPO_ROOT = path.resolve(ARCHIVE_DIR, '../..');

/** How long one `get-vectors` read gets before it is a failure, not a slow service. */
const GET_VECTORS_TIMEOUT_MS = 60_000;
/**
 * How many times one `get-vectors` read is retried.
 *
 * Two things make one read unreliable, and both are the service's timing, not
 * this file's:
 *
 * - The read shells out to a second wrangler process while the door's own
 *   `wrangler dev` holds the shared credentials file, and that race has been
 *   observed to answer `Authentication error [code: 10000]` once and succeed on
 *   the next call.
 * - The vector is written after the save answers (`waitUntil` starts the
 *   embedding pass), and the index answers a query before it answers a read by
 *   id: measured on the live preview index, a passage saved through this door
 *   completed its embedding job within 10 seconds and became readable with
 *   `get-vectors` between 10 and 20 seconds later. A three-attempt window was
 *   measured to expire inside that lag and fail the case on a passage whose
 *   vector existed seconds afterwards, so the window is a wait for an
 *   asynchronous write, not a tolerance for a wrong answer.
 *
 * The retry covers that CLI read only: every assertion below is made on one
 * answer and is never retried.
 */
const GET_VECTORS_ATTEMPTS = 20;
/** How long the read waits between attempts. */
const GET_VECTORS_RETRY_MS = 3_000;

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Writes one observation line into the run's own output.
 *
 * These are the case's evidence, not decoration: the GREEN log has to carry every
 * named refusal and the matching row a reader can check against the acceptance
 * criteria. No secret, token or bearer is ever passed here.
 */
function observe(label: string, payload: unknown): void {
  process.stdout.write(`[TOOL-004-SPACE] ${label} ${JSON.stringify(payload)}\n`);
}

/** The pinned wrangler: the package's own install when it has one, the hoisted one otherwise. */
function wranglerBin(): string {
  const local = path.join(ARCHIVE_DIR, 'node_modules', '.bin', 'wrangler');
  return existsSync(local) ? local : path.join(REPO_ROOT, 'node_modules', '.bin', 'wrangler');
}

/** The one `secret:` line `holo clients issue` prints after D1 confirmed the write. */
function issuedSecret(stdout: string): string {
  const secrets = stdout.split('\n').filter((line) => line.startsWith('secret: holo_'));
  expect(secrets, `expected exactly one secret line in:\n${stdout}`).toHaveLength(1);
  return (secrets[0] as string).slice('secret: '.length).trim();
}

/** Issues one client on the run-scoped archive through the real CLI. */
function issueClient(persistTo: string, name: string, scopes: string): string {
  const issued = holo(['clients', 'issue', name, '--scopes', scopes, '--local'], { persistTo });
  expect(issued.status, `holo clients issue ${name} failed: ${issued.stderr}`).toBe(0);
  return issuedSecret(issued.stdout);
}

/** Reads a `callTool` return as its answer shape. */
function answerOf(result: unknown): CallToolAnswer {
  return result as CallToolAnswer;
}

/** The text of one tool result's text items, concatenated. */
function textOf(result: unknown): string {
  return (answerOf(result).content ?? [])
    .map((item) => (item.type === 'text' ? (item.text ?? '') : ''))
    .join('');
}

/** The refusal envelope a named failure carries. */
function refusalOf(result: unknown): { code?: unknown; message?: unknown; action?: unknown } {
  const answer = answerOf(result);
  expect(answer.isError, `the answer is a named failure: ${textOf(result)}`).toBe(true);
  const text = textOf(result);
  // The SDK's own validation gate answers this sentence before any handler runs.
  expect(text, "the refusal is the handler's, not the SDK's validation gate").not.toContain(
    'Input validation error'
  );
  // A door that does not serve the tool at all answers the SDK's own sentence
  // instead of this envelope. Saying so here — rather than letting `JSON.parse`
  // report a stray `M` — is what makes that absence legible in a failing run.
  try {
    return JSON.parse(text) as { code?: unknown; message?: unknown; action?: unknown };
  } catch {
    throw new Error(
      `the answer is not the door's {code, message, action} refusal, so the door did not answer as a tool that exists: ${text}`
    );
  }
}

/** One search answer, read from `structuredContent` and checked for its shape. */
function searchAnswerOf(result: unknown): SearchAnswer {
  const answer = answerOf(result);
  expect(
    answer.isError,
    `the search answered without a refusal: ${textOf(result)}`
  ).toBeUndefined();
  const structured = answer.structuredContent;
  expect(structured, 'the result carries structuredContent').toBeDefined();
  if (structured === undefined) throw new Error('unreachable: structuredContent was undefined');
  expect(Array.isArray(structured.results), 'the answer carries a results array').toBe(true);
  expect(typeof structured.totalResults, 'the answer carries a numeric totalResults').toBe(
    'number'
  );
  return structured as unknown as SearchAnswer;
}

/** Polls `read` until `holds` or the ceiling runs out, and returns the last value. */
async function until<T>(
  read: () => Promise<T>,
  holds: (value: T) => boolean,
  what: string,
  ceilingMs = READINESS_CEILING_MS
): Promise<T> {
  const deadline = Date.now() + ceilingMs;
  let value = await read();
  while (!holds(value)) {
    if (Date.now() >= deadline) {
      throw new Error(
        `${what} did not hold within ${ceilingMs}ms; last value ${JSON.stringify(value)}`
      );
    }
    await sleep(POLL_INTERVAL_MS);
    value = await read();
  }
  return value;
}

/**
 * The `[`-prefixed JSON array `wrangler vectorize get-vectors` prints.
 *
 * Wrangler decorates stdout with banner lines and may colour them, so the array
 * is located by its own first line rather than by the first bracket in the
 * stream: a warning's `[WARNING]` carries brackets too.
 */
function printedArray(stdout: string): unknown {
  const lines = stdout.split('\n');
  const start = lines.findIndex((line) => line.trim() === '[');
  if (start === -1) {
    throw new Error(`wrangler printed no vector array:\n${stdout}`);
  }
  return JSON.parse(lines.slice(start).join('\n').trim()) as unknown;
}

/** One `get-vectors` attempt: the parsed vectors and the raw streams. */
function readVectorsOnce(passageId: string): {
  readonly status: number | null;
  readonly stdout: string;
  readonly stderr: string;
  readonly vectors: readonly StoredVector[];
} {
  const read = spawnSync(
    wranglerBin(),
    ['vectorize', 'get-vectors', PREVIEW_INDEX, '--ids', passageId],
    {
      cwd: ARCHIVE_DIR,
      encoding: 'utf8',
      env: { ...process.env, CI: '1', WRANGLER_SEND_METRICS: 'false' },
      timeout: GET_VECTORS_TIMEOUT_MS,
    }
  );
  const stdout = read.stdout ?? '';
  const stderr = read.stderr ?? '';
  let vectors: readonly StoredVector[] = [];
  let parsed = true;
  try {
    const value = printedArray(stdout);
    if (Array.isArray(value)) vectors = value as StoredVector[];
    else parsed = false;
  } catch {
    parsed = false;
  }
  return { status: read.status, stdout, stderr, vectors: parsed ? vectors : [] };
}

/**
 * The real values Vectorize holds for `passageId`, read with the real CLI.
 *
 * `.wrangler`'s credentials file is shared with the running door, so a failed
 * attempt is retried a bounded number of times; a read that never answers is a
 * failure carrying the CLI's own words.
 */
async function storedVectorOf(passageId: string): Promise<StoredVector> {
  let last = readVectorsOnce(passageId);
  for (let attempt = 1; attempt < GET_VECTORS_ATTEMPTS; attempt += 1) {
    if (last.status === 0 && last.vectors.length > 0) break;
    await sleep(GET_VECTORS_RETRY_MS);
    last = readVectorsOnce(passageId);
  }
  expect(
    last.status,
    `wrangler vectorize get-vectors exited ${String(last.status)}:\n${last.stdout}${last.stderr}`
  ).toBe(0);
  const [vector] = last.vectors;
  expect(
    vector,
    `the preview index holds no vector for passage ${passageId}:\n${last.stdout}${last.stderr}`
  ).toBeDefined();
  if (vector === undefined) throw new Error('unreachable: no vector');
  return vector;
}

/** Saves one document through the door and returns its id. */
async function saveDocument(client: Client, title: string, content: string): Promise<string> {
  const saved = await client.callTool({
    name: 'store_document',
    arguments: { title, content },
  });
  const answer = answerOf(saved);
  expect(answer.isError, `store_document saved ${title}: ${textOf(saved)}`).toBeUndefined();
  const documentId = answer.structuredContent?.documentId;
  expect(typeof documentId, `store_document answered a documentId for ${title}`).toBe('string');
  return documentId as string;
}

/** One document-scope meaning search, as the readiness poll reads it. */
async function documentSearch(client: Client, query: string): Promise<SearchAnswer> {
  return searchAnswerOf(
    await client.callTool({
      name: 'hybrid_search',
      arguments: { query, scope: 'documents', limit: 10 },
    })
  );
}

// ── FIX-GATE-23-1 — the exact-cosine case and the world it builds ───────────

/**
 * Writes one observation line for the exact-cosine case.
 *
 * Separate from `observe()` so a reader of either log can tell which case wrote
 * the line: `TOOL-004-SPACE` and `FIX-GATE-23-1-EXACT` share this file, and the
 * exact case's lines are the receipt for a number, not for a refusal.
 */
function observeExact(label: string, payload: unknown): void {
  process.stdout.write(`[FIX-GATE-23-1-EXACT] ${label} ${JSON.stringify(payload)}\n`);
}

/** How many filler documents the exact world saves beside the target. */
const EXACT_FILLER_DOCUMENTS = 14;
/** How many sections each filler document carries: one per passage at the door's window. */
const EXACT_SECTIONS_PER_DOCUMENT = 4;
/**
 * How long one filler section runs.
 *
 * The chunker's window is 2048 characters with 256 of overlap, so a document of
 * four ~1746-character sections breaks at the three paragraph boundaries and
 * answers four passages — the count each save is asserted against below.
 */
const EXACT_SECTION_CHARS = 1746;
/** Every passage the exact world holds: 14 × 4 filler passages plus the target's one. */
const EXACT_PASSAGE_TOTAL = EXACT_FILLER_DOCUMENTS * EXACT_SECTIONS_PER_DOCUMENT + 1;
/** The document the cross pair reads its second vector from. */
const EXACT_TARGET_TITLE = 'Exact target';
const EXACT_TARGET_CONTENT =
  'The tide gauge at the harbour mouth was read at every slack water and entered in the harbour book. Marker zqexacttarget.';
/**
 * How close a reported score must be to the cosine computed from the same two
 * stored vectors, and to 1.0 for a vector sent as its own query.
 */
const EXACT_TOLERANCE = 1e-3;
/**
 * The smallest cosine a cross pair may carry.
 *
 * Below this the pair is not informative: two passages that similar could both
 * read near 1.0 for reasons other than the metric, so the pair the case asserts
 * on is chosen to sit above it.
 */
const EXACT_MIN_CROSS_COSINE = 0.25;
/**
 * The ceiling of a reported score.
 *
 * The arithmetic can overshoot 1 by a rounding step (`1.0000000000000002`), and
 * the wire may carry that; anything above this is not a cosine.
 */
const EXACT_SCORE_CEILING = 1.000001;
/** One exact case's own timeout: fifteen saves, a 300 second ceiling, and the reads. */
const EXACT_CASE_TIMEOUT_MS = 600_000;

/** The tower prose every filler section is built from, rotated per document. */
const EXACT_PROSE = [
  'The tower stair was repainted before the autumn gales and the gallery rail was oiled every third spring by the same two keepers.',
  'Each watch began with the wick trimmed and the brass oil drum checked against the level mark scratched into its side.',
  'When the wind rose the glass rattled in its frame and the watch changed at dusk and again at dawn with the small tools carried up in a canvas bag.',
  'The logbook recorded the hours of every watch, the clarity of the beam across the bay and the weather coming up from the west.',
  'A note in the margin said the fog horn had been tested twice and that the curtain had been drawn against the glare from the town.',
  'The supply boat came on the neap tide with oil, lamp glass, flour and the mail for the two families on the headland.',
  'Gulls nested on the outer rocks and their calls carried over the water long before the birds themselves were seen from the gallery.',
  'The survey of the bay took three summers and the soundings were entered on a chart that hangs in the keeper\u2019s room beside the door.',
  'Fresh water was caught from the roof and stored in a cistern below the kitchen floor, which was lined with slate and roofed with brick.',
  'Visitors signed the book at the door and were shown the lens, the clockwork and the bell that rang in thick weather.',
] as const;

/**
 * One filler section: a marker, then tower prose to the section length.
 *
 * The marker is unique per document and section, so no two passages in the exact
 * world are byte-identical and a self query can never be a tie with a sibling —
 * which is what makes "the passage whose vector was sent comes first" an
 * assertion about the score rather than about Vectorize's tie order.
 */
function exactSection(documentIndex: number, sectionIndex: number): string {
  let text = `Section ${sectionIndex + 1} of log ${documentIndex + 1}. Marker zqexact${documentIndex}x${sectionIndex}. `;
  for (let sentence = 0; text.length < EXACT_SECTION_CHARS; sentence += 1) {
    const line = EXACT_PROSE[
      (documentIndex + sectionIndex + sentence) % EXACT_PROSE.length
    ] as string;
    text += `${line} `;
  }
  const clipped = text.slice(0, EXACT_SECTION_CHARS);
  const breakAt = clipped.lastIndexOf(' ');
  return breakAt > 0 ? clipped.slice(0, breakAt) : clipped;
}

/** One filler document: four sections separated by a paragraph break. */
function exactFillerContent(documentIndex: number): string {
  return Array.from({ length: EXACT_SECTIONS_PER_DOCUMENT }, (_, sectionIndex) =>
    exactSection(documentIndex, sectionIndex)
  ).join('\n\n');
}

/**
 * The cosine of two vectors, computed here from the values the index returned.
 *
 * This is the number the case asserts a row's `score` against: the same
 * `dot/(‖a‖·‖b‖)` the door computes, written independently so a door that
 * reuses one side's norm or skips the division is caught rather than echoed.
 */
function cosineOf(left: readonly number[], right: readonly number[]): number {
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

/** Evenly spread members of `items`, so the candidates are not one document's neighbours. */
function spreadOf<T>(items: readonly T[], count: number): T[] {
  if (items.length <= count) return [...items];
  const step = items.length / count;
  return Array.from({ length: count }, (_, index) => items[Math.floor(index * step)] as T);
}

/**
 * The stored vector of `passageId`, or null when the index does not answer it.
 *
 * The same real CLI read `storedVectorOf()` uses, with the same bounded retry,
 * but an unanswered id is a null here rather than a failure: the readiness poll
 * and the candidate pick both ask about vectors that may still be landing, and
 * neither may substitute a number for one that has not arrived.
 */
async function storedVectorOrNull(
  passageId: string,
  attempts = GET_VECTORS_ATTEMPTS
): Promise<StoredVector | null> {
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    const read = readVectorsOnce(passageId);
    const [vector] = read.vectors;
    if (read.status === 0 && vector !== undefined) return vector;
    if (attempt < attempts - 1) await sleep(GET_VECTORS_RETRY_MS);
  }
  return null;
}

describe('TOOL-004 — search_vector queries only a matching embedding space', () => {
  it(
    'TOOL-004-SPACE every refusal names its reason, the stored vector returns its own passage first, and a door with no binding refuses the same way',
    async () => {
      const archive = await createLocalArchive();
      let door: Awaited<ReturnType<typeof startDoor>> | undefined;
      let agent: Client | undefined;
      let reader: Client | undefined;
      try {
        // ── the fixture: two named clients, one document saved through the door.
        const agentKey = issueClient(
          archive.persistTo,
          'vec-agent',
          'archive:read,archive:write,share:manage,research:request'
        );
        const readerKey = issueClient(archive.persistTo, 'vec-reader', 'archive:read');
        door = await startDoor({ persistTo: archive.persistTo });
        agent = await connectClient(door.url, agentKey);
        reader = await connectClient(door.url, readerKey);
        const documentId = await saveDocument(agent, TARGET_TITLE, TARGET_CONTENT);
        observe('saved document', { documentId, title: TARGET_TITLE });

        // ── the passage row and the vector the index holds for it. The id comes
        // from D1, the values from the real index: neither is synthesised.
        const passages = d1Rows(
          archive.persistTo,
          'SELECT id, document_id AS documentId, ordinal FROM passages ORDER BY ordinal'
        );
        expect(passages.length, 'the save wrote exactly one passage').toBe(1);
        const passage = passages[0] as D1Row;
        const passageId = String(passage.id);
        expect(String(passage.documentId), 'the passage belongs to the saved document').toBe(
          documentId
        );
        observe('the passage row in D1', { passageId, ordinal: passage.ordinal });

        const stored = await storedVectorOf(passageId);
        expect(stored.id, 'the index holds the passage id').toBe(passageId);
        expect(stored.values?.length, "the stored vector is the live space's length").toBe(
          LIVE_DIMENSIONS
        );
        expect(
          stored.metadata?.embeddingSpaceId,
          'the stored vector carries the live space as its provenance'
        ).toBe(LIVE_SPACE);
        observe('the stored vector', {
          id: stored.id,
          namespace: stored.namespace,
          dimensions: stored.values?.length,
          embeddingSpaceId: stored.metadata?.embeddingSpaceId,
        });

        // ── readiness: Vectorize applies writes asynchronously, and its read-by-id
        // view is not the view a query answers from. The wait is therefore on the
        // view this case asserts on — `search_vector`, sent the passage's own
        // stored vector, answering a page — because `hybrid_search` keeps a live
        // passage it cannot score yet as a candidate and still ranks it, so finding
        // the document there is no proof the index can answer the vector.
        const ready = await until(
          async () => {
            const answer = searchAnswerOf(
              await (agent as Client).callTool({
                name: 'search_vector',
                arguments: {
                  embedding: [...(stored.values ?? [])],
                  embeddingSpaceId: LIVE_SPACE,
                  limit: 3,
                },
              })
            );
            return {
              rows: answer.results.length,
              scores: answer.results.map((row) => row.score),
            };
          },
          (value) => value.rows >= 1,
          'search_vector to answer a page for the passage vector'
        );
        observe('search_vector answers the stored vector', ready);
        const markerSearch = await documentSearch(agent, MARKER_QUERY);
        expect(
          markerSearch.results.some((row) => String(row.documentId) === documentId),
          'the saved passage is findable by its marker word'
        ).toBe(true);

        // ── TC-1 — an absent space is refused by name, before any index call.
        const absent = await (reader as Client).callTool({
          name: 'search_vector',
          arguments: { embedding: SHORT_VECTOR },
        });
        const absentRefusal = refusalOf(absent);
        observe('no embeddingSpaceId', absentRefusal);
        expect(absentRefusal.code, 'an absent space answers EMBEDDING_SPACE_MISMATCH').toBe(
          'EMBEDDING_SPACE_MISMATCH'
        );
        expect(String(absentRefusal.message), 'the refusal names the live space').toContain(
          LIVE_SPACE
        );
        expect(String(absentRefusal.message).trim(), 'the refusal message is not empty').not.toBe(
          ''
        );
        expect(
          answerOf(absent).structuredContent,
          'a refused call carries no results object'
        ).toBeUndefined();

        // ── TC-2 — a foreign space is refused even at the live length: dimension
        // alone is not identity.
        const foreign = await (reader as Client).callTool({
          name: 'search_vector',
          arguments: { embedding: LIVE_LENGTH_VECTOR, embeddingSpaceId: FOREIGN_SPACE },
        });
        const foreignRefusal = refusalOf(foreign);
        observe('a foreign space at the live length', foreignRefusal);
        expect(foreignRefusal.code, 'a foreign space answers EMBEDDING_SPACE_MISMATCH').toBe(
          'EMBEDDING_SPACE_MISMATCH'
        );
        expect(
          String(foreignRefusal.message),
          'the refusal names the foreign space it was given'
        ).toContain(FOREIGN_SPACE);
        expect(String(foreignRefusal.message), 'the refusal names the live space').toContain(
          LIVE_SPACE
        );
        expect(
          answerOf(foreign).structuredContent,
          'a refused call carries no results object'
        ).toBeUndefined();

        // ── TC-3 — a wrong length is refused by name, naming both lengths.
        const wrongLength = await (reader as Client).callTool({
          name: 'search_vector',
          arguments: { embedding: SHORT_VECTOR, embeddingSpaceId: LIVE_SPACE },
        });
        const wrongLengthRefusal = refusalOf(wrongLength);
        observe('a three-number vector in the live space', wrongLengthRefusal);
        expect(wrongLengthRefusal.code, 'a wrong length answers EMBEDDING_DIMENSION_MISMATCH').toBe(
          'EMBEDDING_DIMENSION_MISMATCH'
        );
        expect(
          String(wrongLengthRefusal.message),
          'the refusal names the live dimension'
        ).toContain(String(LIVE_DIMENSIONS));
        expect(String(wrongLengthRefusal.message), 'the refusal names the sent length').toContain(
          String(SHORT_VECTOR.length)
        );
        expect(
          answerOf(wrongLength).structuredContent,
          'a refused call carries no results object'
        ).toBeUndefined();

        // ── TC-4/5/6 — the passage's own stored vector ranks that passage first.
        const matching = await (reader as Client).callTool({
          name: 'search_vector',
          arguments: {
            embedding: [...(stored.values ?? [])],
            embeddingSpaceId: LIVE_SPACE,
            limit: 3,
          },
        });
        const matchingAnswer = searchAnswerOf(matching);
        observe('the stored vector', {
          totalResults: matchingAnswer.totalResults,
          results: matchingAnswer.results,
        });
        expect(
          matchingAnswer.results.length,
          'the matching call answers at least one row'
        ).toBeGreaterThanOrEqual(1);
        expect(matchingAnswer.results.length, 'limit 3 caps the page').toBeLessThanOrEqual(3);
        expect(matchingAnswer.totalResults, 'totalResults equals the number of rows').toBe(
          matchingAnswer.results.length
        );
        const first = matchingAnswer.results[0] as SearchRow;
        expect(first._id, 'the first row is the passage whose vector was sent').toBe(passageId);
        expect(first.title, "the title is the device's situating header, built at read time").toBe(
          TARGET_HEADER
        );
        expect(String(first.content), 'the row content is the passage text').toContain(
          TARGET_PHRASE
        );
        expect(typeof first.score, 'the row carries a numeric score').toBe('number');
        expect(
          Number(first.score),
          'the vector matches itself, so its cosine score is above 0.99'
        ).toBeGreaterThan(0.99);

        // ── the row set is per passage, not grouped: every row is a passage id.
        for (const row of matchingAnswer.results) {
          expect(typeof row._id, `a row carries an _id: ${JSON.stringify(row)}`).toBe('string');
          expect(row.title, 'every row carries a built title').toEqual(expect.any(String));
        }
      } finally {
        if (reader !== undefined) await reader.close();
        if (agent !== undefined) await agent.close();
        if (door !== undefined) await door.stop();
        archive.dispose();
      }

      // ── the second world: a door with no wrangler environment selected, so the
      // Worker has neither AI nor VECTORIZE bound.
      const previewEnv = process.env.CLOUDFLARE_ENV;
      delete process.env.CLOUDFLARE_ENV;
      const bareArchive = await createLocalArchive();
      let bareDoor: Awaited<ReturnType<typeof startDoor>> | undefined;
      let bareClient: Client | undefined;
      try {
        const bareKey = issueClient(bareArchive.persistTo, 'vec-bare', 'archive:read');
        bareDoor = await startDoor({ persistTo: bareArchive.persistTo });
        bareClient = await connectClient(bareDoor.url, bareKey);

        // ── TC-7 — the space refusal runs with no binding at all, so it runs
        // before any index call.
        const bareAbsent = await (bareClient as Client).callTool({
          name: 'search_vector',
          arguments: { embedding: SHORT_VECTOR },
        });
        const bareAbsentRefusal = refusalOf(bareAbsent);
        observe('the bare door, no embeddingSpaceId', bareAbsentRefusal);
        expect(bareAbsentRefusal.code, 'the bare door refuses an absent space the same way').toBe(
          'EMBEDDING_SPACE_MISMATCH'
        );
        expect(String(bareAbsentRefusal.message), 'the refusal names the live space').toContain(
          LIVE_SPACE
        );

        // ── and so does the length check: both precede the provider.
        const bareWrongLength = await (bareClient as Client).callTool({
          name: 'search_vector',
          arguments: { embedding: SHORT_VECTOR, embeddingSpaceId: LIVE_SPACE },
        });
        const bareWrongLengthRefusal = refusalOf(bareWrongLength);
        observe('the bare door, a three-number vector', bareWrongLengthRefusal);
        expect(
          bareWrongLengthRefusal.code,
          'the bare door refuses a wrong length the same way'
        ).toBe('EMBEDDING_DIMENSION_MISMATCH');

        // ── TC-8 — a call that would otherwise run answers the named provider
        // refusal, never a bare HTTP 500 and never an empty answer.
        const bareFull = await (bareClient as Client).callTool({
          name: 'search_vector',
          arguments: { embedding: LIVE_LENGTH_VECTOR, embeddingSpaceId: LIVE_SPACE },
        });
        const bareFullRefusal = refusalOf(bareFull);
        observe('the bare door, a full call', bareFullRefusal);
        expect(bareFullRefusal.code, 'a missing provider answers ROLE_UNAVAILABLE').toBe(
          'ROLE_UNAVAILABLE'
        );
        expect(bareFullRefusal.message, 'the refusal names the absent binding word for word').toBe(
          'search_vector could not reach its provider: ROLE_UNAVAILABLE the Vectorize binding is absent'
        );
        expect(bareFullRefusal.action, 'the refusal states what to retry word for word').toBe(
          'Retry the search. If it fails again, the embedding space or the Vectorize index is the cause.'
        );
        expect(
          answerOf(bareFull).structuredContent,
          'a refused call carries no results object'
        ).toBeUndefined();
      } finally {
        if (bareClient !== undefined) await bareClient.close();
        if (bareDoor !== undefined) await bareDoor.stop();
        bareArchive.dispose();
        if (previewEnv !== undefined) process.env.CLOUDFLARE_ENV = previewEnv;
      }
    },
    CASE_TIMEOUT_MS
  );

  it(
    'FIX-GATE-23-1-EXACT every row scores the cosine of its own stored vector, at every limit the tool accepts',
    async () => {
      const archive = await createLocalArchive();
      let door: Awaited<ReturnType<typeof startDoor>> | undefined;
      let client: Client | undefined;
      try {
        // ── the world: 14 filler documents of four passages, then the target.
        const key = issueClient(
          archive.persistTo,
          'exact-agent',
          'archive:read,archive:write,share:manage,research:request'
        );
        door = await startDoor({ persistTo: archive.persistTo });
        client = await connectClient(door.url, key);

        for (let index = 0; index < EXACT_FILLER_DOCUMENTS; index += 1) {
          const title = `Tower log ${index + 1}`;
          const saved = await (client as Client).callTool({
            name: 'store_document',
            arguments: { title, content: exactFillerContent(index) },
          });
          const answer = answerOf(saved);
          expect(answer.isError, `store_document saved ${title}: ${textOf(saved)}`).toBeUndefined();
          expect(
            answer.structuredContent?.passageCount,
            `${title} chunks into exactly ${String(EXACT_SECTIONS_PER_DOCUMENT)} passages`
          ).toBe(EXACT_SECTIONS_PER_DOCUMENT);
        }
        const targetDocumentId = await saveDocument(
          client as Client,
          EXACT_TARGET_TITLE,
          EXACT_TARGET_CONTENT
        );
        observeExact('saved the target document', {
          documentId: targetDocumentId,
          title: EXACT_TARGET_TITLE,
        });

        const passages = d1Rows(
          archive.persistTo,
          'SELECT id, document_id AS documentId, ordinal FROM passages ORDER BY id'
        );
        expect(
          passages.length,
          'the world holds four passages per filler document plus the target'
        ).toBe(EXACT_PASSAGE_TOTAL);
        const passageIds = passages.map((row) => String(row.id));
        const targetPassage = passages.find((row) => String(row.documentId) === targetDocumentId);
        expect(targetPassage, 'the target document has its own passage row').toBeDefined();
        if (targetPassage === undefined) throw new Error('unreachable: no target passage row');
        const targetPassageId = String(targetPassage.id);
        observeExact('the passages in D1', {
          total: passageIds.length,
          targetPassageId,
        });

        // ── readiness: the target's own vector is READABLE and the page is a
        // fifty-plus row page. A `hybrid_search` hit is not proof the vector
        // landed — the meaning leg keeps a live passage it cannot score as a
        // candidate at zero — so the wait is on the vector read and the page's
        // length, which is what the ceiling below exists to make real.
        const ready = await until(
          async () => {
            const stored = await storedVectorOrNull(targetPassageId, 1);
            if (stored === null || stored.values === undefined) {
              return { rows: 0, hasTarget: false };
            }
            const answer = searchAnswerOf(
              await (client as Client).callTool({
                name: 'search_vector',
                arguments: {
                  embedding: [...stored.values],
                  embeddingSpaceId: LIVE_SPACE,
                  limit: 100,
                },
              })
            );
            return {
              rows: answer.results.length,
              hasTarget: answer.results.some((row) => String(row._id) === targetPassageId),
            };
          },
          (value) => value.rows > 50 && value.hasTarget,
          'search_vector at limit 100 to answer more than 50 rows including the target passage'
        );
        observeExact('the world is ready', ready);

        // ── four passages' stored vectors, read from the live index with the
        // real CLI. A vector the index has not answered yet is skipped, never
        // synthesised: the candidates are spread across the world so they are
        // not one document's neighbours.
        const fillerIds = passageIds.filter((id) => id !== targetPassageId);
        const readable: { readonly id: string; readonly values: readonly number[] }[] = [];
        for (const candidate of spreadOf(fillerIds, 8)) {
          if (readable.length === 4) break;
          const stored = await storedVectorOrNull(candidate);
          if (stored?.values === undefined) {
            observeExact('a passage the index did not answer', { passageId: candidate });
            continue;
          }
          readable.push({ id: candidate, values: stored.values });
          observeExact('a stored vector', {
            id: candidate,
            namespace: stored.namespace,
            dimensions: stored.values.length,
            embeddingSpaceId: stored.metadata?.embeddingSpaceId,
          });
        }
        expect(readable.length, "four of the world's stored vectors are readable").toBe(4);

        const targetVector = await storedVectorOrNull(targetPassageId);
        expect(
          targetVector?.values,
          "the target passage's stored vector is readable"
        ).toBeDefined();
        const targetValues = [...(targetVector?.values ?? [])];

        // ── AC-2, first half: a passage's own stored vector returns it first at
        // the cosine of itself, not at the index's compressed query score.
        for (const selfPair of readable.slice(0, 3)) {
          const answer = searchAnswerOf(
            await (client as Client).callTool({
              name: 'search_vector',
              arguments: {
                embedding: [...selfPair.values],
                embeddingSpaceId: LIVE_SPACE,
                limit: 3,
              },
            })
          );
          const first = answer.results[0] as SearchRow | undefined;
          observeExact('a self pair', {
            sent: selfPair.id,
            first: first?._id,
            score: first?.score,
            rows: answer.results.map((row) => ({ id: row._id, score: row.score })),
          });
          expect(first?._id, `the passage whose vector was sent comes first: ${selfPair.id}`).toBe(
            selfPair.id
          );
          expect(
            Math.abs(1 - Number(first?.score)),
            `a stored vector sent as its own query scores 1 within ${String(EXACT_TOLERANCE)}`
          ).toBeLessThanOrEqual(EXACT_TOLERANCE);
        }

        // ── AC-2, second half: a cross pair reports the cosine the test computes
        // from the same two `get-vectors` reads. Which partner is chosen only
        // decides that the pair is informative; the number is asserted, not fitted.
        const [crossSource, , , crossPartner] = readable;
        if (crossSource === undefined || crossPartner === undefined) {
          throw new Error('unreachable: four readable stored vectors were asserted above');
        }
        const crossChoices = [
          { id: targetPassageId, values: targetValues },
          { id: crossPartner.id, values: crossPartner.values },
        ].map((choice) => ({ ...choice, cosine: cosineOf(crossSource.values, choice.values) }));
        crossChoices.sort(
          (left, right) => Math.abs(left.cosine - 0.5) - Math.abs(right.cosine - 0.5)
        );
        const cross = crossChoices[0] as {
          readonly id: string;
          readonly cosine: number;
        };
        const crossAnswer = searchAnswerOf(
          await (client as Client).callTool({
            name: 'search_vector',
            arguments: {
              embedding: [...crossSource.values],
              embeddingSpaceId: LIVE_SPACE,
              limit: 100,
            },
          })
        );
        const crossRow = crossAnswer.results.find((row) => String(row._id) === cross.id);
        observeExact('the cross pair', {
          sent: crossSource.id,
          row: cross.id,
          reported: crossRow?.score,
          computed: cross.cosine,
          rows: crossAnswer.results.length,
        });
        expect(
          cross.cosine,
          'the cross pair is informative: its cosine is at least the floor'
        ).toBeGreaterThanOrEqual(EXACT_MIN_CROSS_COSINE);
        expect(crossRow, 'the cross passage is on the page').toBeDefined();
        expect(
          Math.abs(Number(crossRow?.score) - cross.cosine),
          `the cross row's score equals the cosine computed from both stored vectors, within ${String(EXACT_TOLERANCE)}`
        ).toBeLessThanOrEqual(EXACT_TOLERANCE);

        // ── AC-3: the limit contract survives the exact rescoring, including a
        // page bigger than the 50 stored values a `returnValues` query carries.
        const defaultAnswer = searchAnswerOf(
          await (client as Client).callTool({
            name: 'search_vector',
            arguments: { embedding: [...crossSource.values], embeddingSpaceId: LIVE_SPACE },
          })
        );
        const hundredAnswer = searchAnswerOf(
          await (client as Client).callTool({
            name: 'search_vector',
            arguments: {
              embedding: [...crossSource.values],
              embeddingSpaceId: LIVE_SPACE,
              limit: 100,
            },
          })
        );
        const thousandAnswer = searchAnswerOf(
          await (client as Client).callTool({
            name: 'search_vector',
            arguments: {
              embedding: [...crossSource.values],
              embeddingSpaceId: LIVE_SPACE,
              limit: 1000,
            },
          })
        );
        observeExact('the page sizes', {
          passages: passageIds.length,
          noLimit: defaultAnswer.results.length,
          limit100: hundredAnswer.results.length,
          limit1000: thousandAnswer.results.length,
        });
        expect(
          defaultAnswer.results.length,
          `no limit answers exactly the default of ${String(DEFAULT_VECTOR_LIMIT)} rows`
        ).toBe(DEFAULT_VECTOR_LIMIT);
        expect(
          hundredAnswer.results.length,
          'limit 100 answers more than the 50 stored values a returnValues page carries'
        ).toBeGreaterThan(50);
        expect(
          hundredAnswer.results.length,
          'limit 100 answers at most 100 rows'
        ).toBeLessThanOrEqual(MAX_VECTOR_LIMIT);
        expect(
          thousandAnswer.results.length,
          'limit 1000 is still capped at 100 rows'
        ).toBeLessThanOrEqual(MAX_VECTOR_LIMIT);

        const knownIds = new Set(passageIds);
        for (const [label, answer] of [
          ['no limit', defaultAnswer],
          ['limit 100', hundredAnswer],
          ['limit 1000', thousandAnswer],
        ] as const) {
          expect(answer.totalResults, `${label}: totalResults equals the number of rows`).toBe(
            answer.results.length
          );
          const seen = new Set<string>();
          let previous = Number.POSITIVE_INFINITY;
          for (const row of answer.results) {
            const rowId = String(row._id);
            expect(knownIds.has(rowId), `${label}: row ${rowId} is a passage id D1 holds`).toBe(
              true
            );
            expect(seen.has(rowId), `${label}: row ${rowId} appears once`).toBe(false);
            seen.add(rowId);
            expect(String(row.title), `${label}: every row carries the built header`).toMatch(
              /^Document: .+ \| Passage \d+\/\d+$/
            );
            const score = Number(row.score);
            expect(Number.isFinite(score), `${label}: the score is a number`).toBe(true);
            expect(
              score,
              `${label}: the score is a cosine, so no lower than -1`
            ).toBeGreaterThanOrEqual(-1);
            expect(
              score,
              `${label}: the score is a cosine, so no higher than 1`
            ).toBeLessThanOrEqual(EXACT_SCORE_CEILING);
            expect(
              score,
              `${label}: rows are ordered by the reported score, descending`
            ).toBeLessThanOrEqual(previous);
            previous = score;
          }
          observeExact(`${label} answer`, {
            totalResults: answer.totalResults,
            distinct: seen.size,
            first: answer.results[0],
            last: answer.results[answer.results.length - 1],
          });
        }
      } finally {
        if (client !== undefined) await client.close();
        if (door !== undefined) await door.stop();
        archive.dispose();
      }
    },
    EXACT_CASE_TIMEOUT_MS
  );
});
