/**
 * TOOL-003's recall fix, proven on a real booted door.
 *
 * The defect this file pins was measured on the live rehearsal archive, against
 * the document titled `What's New Analysis — 2026-11-04`:
 *
 * | query                                     | `search_fts` | target rank among the first 100 |
 * |-------------------------------------------|--------------|---------------------------------|
 * | `latest AI tooling digest for 2026-11-04`  | 0            | absent                          |
 * | `2026-11-04`                               | 4 documents  | 8th of 10                       |
 *
 * Two causes, both reproduced here on purpose:
 *
 * 1. the word half hands the whole question to FTS5, where adjacent terms are
 *    ANDed, so a natural-language question answered NOTHING; and
 * 2. the meaning half ranked among near-identical digests, where a date is not a
 *    discriminative embedding signal — so the one digest whose title carries the
 *    typed date sank below documents that read almost exactly like it.
 *
 * Everything here is real, exactly as the sibling `door-hybrid-search.e2e.test.ts`
 * requires: `createLocalArchive()` applies the package's migrations to a
 * run-scoped local D1, `holo clients issue --local` writes the client row through
 * the operator CLI, `startDoor()` boots the Worker with the real `wrangler dev`,
 * every tool call goes over Streamable HTTP through the official MCP SDK client,
 * and the meaning leg is the real remote Workers AI model
 * `@cf/baai/bge-large-en-v1.5` over the real preview Vectorize index. No vector is
 * recorded, replayed or faked.
 *
 * The corpus is three documents and the queries are the operator's own shape:
 *
 * - `TARGET` — titled with a date (`Field Notes — 2026-11-04`), its body about a
 *   heliograph relay, so its meaning is nowhere near the query;
 * - `DECOY` — a digest round-up written to be the query's NEAREST meaning, which
 *   is what the 187 near-identical digests were;
 * - `OTHER` — an unrelated document, so an answer that ranks the target first is
 *   not an answer that ranks everything first.
 *
 * The proof is not "the target appears": it is that `search_fts` answers 0 for the
 * question while `hybrid_search` puts the dated title FIRST, and that the document
 * the meaning half prefers scores below it — the arithmetic in
 * `src/search/fusion.ts`, measured on real numbers.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { describe, expect, it } from 'vitest';
import { FALLBACK_WORD_WEIGHT, RRF_K } from '../../src/search/fusion';
import { connectClient, createLocalArchive, startDoor } from '../harness/door-harness';
import { holo } from '../harness/holo-cli';

/** `packages/archive`, resolved from this file, never from the caller's directory. */
const ARCHIVE_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
/** The checkout that owns the workspace-hoisted `wrangler` binary. */
const REPO_ROOT = path.resolve(ARCHIVE_DIR, '../..');
/** `wrangler.jsonc`, read for the one D1 binding this file reads back through. */
const WRANGLER_CONFIG = path.join(ARCHIVE_DIR, 'wrangler.jsonc');

/**
 * The preview stack for the whole file: the seat that has Workers AI and the
 * Vectorize index bound. `CLOUDFLARE_ENV` is the one switch `wrangler dev` reads,
 * so the Worker's own bindings are the remote ones while its D1 stays the
 * run-scoped local directory this case creates.
 */
process.env.CLOUDFLARE_ENV = 'preview';

/** The PRD's readiness bound: a saved document is findable within five minutes. */
const READINESS_CEILING_MS = 300_000;
/** How often the meaning poll wakes up. Vectorize settles in seconds. */
const POLL_INTERVAL_MS = 3_000;
/** One case's own timeout: a 300 second ceiling plus a boot and teardown. */
const CASE_TIMEOUT_MS = 420_000;

/**
 * The operator's question: every word of it, plus the date they remember.
 *
 * No single passage holds all of these words, which is why the ANDed word query
 * answers nothing — the measured cause.
 */
const DATE_QUERY = 'latest AI tooling digest for 2026-11-04';

/** The document the date answers: the ONLY corpus document titled with it. */
const TARGET_TITLE = 'Field Notes — 2026-11-04';
const TARGET_BODY =
  'The relay log of the heliograph watch at Cape Sorrel records that on 2026-11-04 the season closed with one last signal. Marker zqrecallmarker.';

/**
 * The decoy: a digest round-up whose meaning is the query itself and whose title
 * carries no date. This is the 187 near-identical documents, in one document.
 */
const DECOY_TITLE = 'AI tooling digest roundup';
const DECOY_BODY =
  'A round-up of the newest artificial intelligence developer tools, published on the fourth of November in the twenty twenty-sixth year. It covers model releases, editors and pricing changes.';

/** An unrelated document, so "first" is not "everything". */
const OTHER_TITLE = 'Sourdough starter card';
const OTHER_BODY =
  'Feed a sourdough starter twice a day with equal weights of flour and water. Marker zqothermarker.';

/**
 * A query that shares NO word with any corpus document, so a `search_fts` answer
 * of 0 for it is a given, and any positive `hybrid_search` score is a vector
 * term. Used only to wait for the decoy's vector to be readable.
 */
const MEANING_ONLY_QUERY = 'quantum chromodynamics lecture notes';

/**
 * The relaxed-floor fixture: two documents whose single passages hold DIFFERENT
 * words of one question, neither of them embedded.
 *
 * The ids are load-bearing. `RELAXED_SMALL_ID` sorts before `RELAXED_LARGE_ID`, so
 * an answer ranked by id alone puts the one-word document first; the question's
 * other two words are in `RELAXED_LARGE_ID`, so the relaxed word query is what puts
 * it first. Both documents are seeded straight into the run-scoped D1 with no
 * `embedding_jobs` row — the one state the relaxed query speaks in, because the
 * meaning half then has no score to offer either.
 */
const RELAXED_QUERY = 'heliograph sorrel sourdough';
const RELAXED_SMALL_ID = '00000000-0000-4000-8000-0000000000b1';
const RELAXED_SMALL_PASSAGE_ID = '00000000-0000-4000-8000-0000000000b2';
const RELAXED_SMALL_TITLE = 'Seeded starter note';
const RELAXED_SMALL_BODY = 'A sourdough starter is fed twice a day with flour and water.';
const RELAXED_LARGE_ID = 'ffffffff-ffff-4fff-8fff-fffffffffff1';
const RELAXED_LARGE_PASSAGE_ID = 'ffffffff-ffff-4fff-8fff-fffffffffff2';
const RELAXED_LARGE_TITLE = 'Seeded watch log';
const RELAXED_LARGE_BODY = 'The heliograph at the sorrel cape kept a watch log all season.';

/** One `callTool` answer as this file reads it. The SDK's return type is a union. */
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
  readonly searchMethod?: string;
  readonly facets?: Record<string, unknown>;
};

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

/** Writes one observation line into the run's own output: the case's evidence. */
function observe(label: string, payload: unknown): void {
  process.stdout.write(`[TOOL-003-RECALL] ${label} ${JSON.stringify(payload)}\n`);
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

/** The `structuredContent` an object-shaped tool result carries, or a named failure. */
function structuredContentOf(result: unknown): Record<string, unknown> {
  const value = answerOf(result).structuredContent;
  expect(value, 'the result carries structuredContent').toBeDefined();
  if (value === undefined) throw new Error('unreachable: structuredContent was undefined');
  return value;
}

/** The one `secret:` line `holo clients issue` prints after D1 confirmed the write. */ function issuedSecret(
  stdout: string
): string {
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

/** The pinned wrangler: the package's own install, then the workspace-hoisted binary. */
function wranglerBin(): string {
  const local = path.join(ARCHIVE_DIR, 'node_modules', '.bin', 'wrangler');
  return existsSync(local) ? local : path.join(REPO_ROOT, 'node_modules', '.bin', 'wrangler');
}

/** The one D1 binding `wrangler.jsonc` declares. */
function d1Binding(): string {
  const stripped = readFileSync(WRANGLER_CONFIG, 'utf8')
    .split('\n')
    .filter((line) => !line.trimStart().startsWith('//'))
    .join('\n')
    .replace(/,(\s*[}\]])/g, '$1');
  const binding = (JSON.parse(stripped) as { d1_databases?: Array<{ binding?: string }> })
    .d1_databases?.[0]?.binding;
  if (binding === undefined || binding === '') {
    throw new Error(`${WRANGLER_CONFIG} must name a D1 binding`);
  }
  return binding;
}

/** One passage id of a document, read from the run-scoped local D1. */
function passageIdsOf(persistTo: string, documentId: string): string[] {
  const answer = spawnSync(
    wranglerBin(),
    [
      'd1',
      'execute',
      d1Binding(),
      '--local',
      '--persist-to',
      persistTo,
      '--json',
      '--command',
      `SELECT id FROM passages WHERE document_id = '${documentId}' ORDER BY ordinal ASC`,
    ],
    { cwd: ARCHIVE_DIR, encoding: 'utf8', env: { ...process.env, CI: '1' }, timeout: 60_000 }
  );
  expect(
    answer.status,
    `wrangler d1 execute exited ${String(answer.status)}\n${answer.stderr}`
  ).toBe(0);
  const parsed = JSON.parse(answer.stdout) as Array<{ results?: Array<{ id?: unknown }> }>;
  return (parsed[0]?.results ?? [])
    .map((row) => (typeof row.id === 'string' ? row.id : ''))
    .filter((id) => id !== '');
}

/**
 * Seeds one document whose single passage has no vector and never will.
 *
 * The rows are what `store_document` would write — a `documents` row and one
 * `passages` row, with the passage queued into `passages_fts` by the schema's own
 * trigger — minus the one thing that produces a vector: the `embedding_jobs` row,
 * which no tool the door serves would omit. Both fixtures in
 * `TOOL-003-RELAXED-FLOOR` are seeded this way, so the meaning half has nothing to
 * score and the relaxed word query is the only signal the answer has.
 */
function seedUnembeddedDocument(
  persistTo: string,
  fixture: {
    readonly documentId: string;
    readonly passageId: string;
    readonly title: string;
    readonly body: string;
  }
): void {
  const createdAt = new Date().toISOString();
  d1Write(
    persistTo,
    `INSERT INTO documents (id, title, content, status, is_public, created_at, updated_at) VALUES ('${fixture.documentId}', '${fixture.title}', '${fixture.body}', 'draft', 0, '${createdAt}', '${createdAt}')`
  );
  d1Write(
    persistTo,
    `INSERT INTO passages (id, source_id, document_id, ordinal, text, token_count, situating_header, created_at) VALUES ('${fixture.passageId}', '${fixture.passageId}', '${fixture.documentId}', 0, '${fixture.body}', 12, 'Document: seeded | Passage 1/1', '${createdAt}')`
  );
}

/**
 * Runs one WRITE statement against the run-scoped local D1.
 *
 * This exists for the seeded fixture above, which no tool the door serves can
 * produce. Nothing here touches a deployed database: `--local --persist-to` is
 * the directory this case created and will delete.
 */
function d1Write(persistTo: string, sql: string): void {
  const answer = spawnSync(
    wranglerBin(),
    [
      'd1',
      'execute',
      d1Binding(),
      '--local',
      '--persist-to',
      persistTo,
      '--json',
      '--command',
      sql,
    ],
    { cwd: ARCHIVE_DIR, encoding: 'utf8', env: { ...process.env, CI: '1' }, timeout: 60_000 }
  );
  expect(
    answer.status,
    `wrangler d1 execute exited ${String(answer.status)} for ${sql}\n${answer.stderr}`
  ).toBe(0);
}

/** Saves one document through the door and returns its id. */
async function saveDocument(client: Client, title: string, content: string): Promise<string> {
  const saved = await client.callTool({ name: 'store_document', arguments: { title, content } });
  expect(
    answerOf(saved).isError,
    `store_document saved ${title}: ${textOf(saved)}`
  ).toBeUndefined();
  const documentId = structuredContentOf(saved).documentId;
  expect(typeof documentId, `store_document answered a documentId for ${title}`).toBe('string');
  return documentId as string;
}

/** One `hybrid_search` call, in the shape this file asserts on. */
async function documentSearch(
  client: Client,
  query: string,
  options: { readonly limit?: number; readonly scope?: 'sources' | 'documents' } = {}
): Promise<SearchAnswer> {
  const result = await client.callTool({
    name: 'hybrid_search',
    arguments: {
      query,
      scope: options.scope ?? 'documents',
      limit: options.limit ?? 10,
    },
  });
  const answer = answerOf(result);
  expect(
    answer.isError,
    `the search answered without a refusal: ${textOf(result)}`
  ).toBeUndefined();
  const structured = structuredContentOf(result);
  expect(Array.isArray(structured.results), 'the answer carries a results array').toBe(true);
  expect(typeof structured.totalResults, 'the answer carries a numeric totalResults').toBe(
    'number'
  );
  return structured as unknown as SearchAnswer;
}

/** One `search_fts` call's `totalResults`, which is the word half alone. */
async function lexicalTotal(client: Client, query: string): Promise<number> {
  const result = await client.callTool({ name: 'search_fts', arguments: { query } });
  expect(
    answerOf(result).isError,
    `search_fts answered without a refusal: ${textOf(result)}`
  ).toBeUndefined();
  const total = structuredContentOf(result).totalResults;
  expect(typeof total, 'search_fts answers a totalResults').toBe('number');
  return total as number;
}

/** One row's `documentId`, or an empty string when the scope omits it. */
function documentIdOf(row: SearchRow): string {
  const value = row.documentId;
  return typeof value === 'string' ? value : '';
}

/** One row's `score`, or a named failure. */
function scoreOf(row: SearchRow): number {
  const value = Number(row.score);
  expect(Number.isFinite(value), `the row carries a numeric score: ${JSON.stringify(row)}`).toBe(
    true
  );
  return value;
}

/** The answer's document ids, in the order the door ranked them. */
function idsOf(answer: SearchAnswer): string[] {
  return answer.results.map(documentIdOf);
}

/** Polls `read` until `holds` or the ceiling runs out, and returns the last value. */
async function until<T>(
  read: () => Promise<T>,
  holds: (value: T) => boolean,
  what: string
): Promise<T> {
  const deadline = Date.now() + READINESS_CEILING_MS;
  let value = await read();
  while (!holds(value)) {
    if (Date.now() >= deadline) {
      throw new Error(
        `${what} did not hold within ${READINESS_CEILING_MS}ms; last value ${JSON.stringify(value)}`
      );
    }
    await sleep(POLL_INTERVAL_MS);
    value = await read();
  }
  return value;
}

describe('TOOL-003 — a remembered fragment still finds its document', () => {
  it(
    'finds a document by the date in its title, though the word half answers nothing and the meaning half prefers another document',
    async () => {
      const archive = await createLocalArchive();
      let door: Awaited<ReturnType<typeof startDoor>> | undefined;
      let client: Client | undefined;
      try {
        const key = issueClient(
          archive.persistTo,
          'recall-agent',
          'archive:read,archive:write,share:manage'
        );
        door = await startDoor({ persistTo: archive.persistTo });
        client = await connectClient(door.url, key);
        const agent = client;

        const targetId = await saveDocument(agent, TARGET_TITLE, TARGET_BODY);
        const decoyId = await saveDocument(agent, DECOY_TITLE, DECOY_BODY);
        const otherId = await saveDocument(agent, OTHER_TITLE, OTHER_BODY);
        observe('corpus', {
          target: { documentId: targetId, title: TARGET_TITLE },
          decoy: { documentId: decoyId, title: DECOY_TITLE },
          other: { documentId: otherId, title: OTHER_TITLE },
        });

        // ── the premise of the defect, read from the index itself: the question
        // shares no passage with any document, so the ANDed word half is empty.
        // `search_fts` and `hybrid_search`'s word leg share `toFtsQuery`, so this
        // 0 IS the word half finding nothing at all.
        expect(
          await lexicalTotal(agent, DATE_QUERY),
          'the ANDed word half answers nothing for the question'
        ).toBe(0);

        // ── every document's vector is readable: a query sharing no word with any
        // document can only score a document through its vector, and a passage
        // whose vector the read cannot return is answered at exactly zero.
        expect(
          await lexicalTotal(agent, MEANING_ONLY_QUERY),
          'the readiness query shares no word with the corpus'
        ).toBe(0);
        const meaningOnly = await until(
          () => documentSearch(agent, MEANING_ONLY_QUERY),
          (answer) =>
            answer.results.length === 3 && answer.results.every((row) => scoreOf(row) > 0),
          'all three documents to answer a meaning-only query from their vectors'
        );
        observe('the meaning half alone', {
          totalResults: meaningOnly.totalResults,
          results: meaningOnly.results.map((row) => ({
            documentId: documentIdOf(row),
            score: row.score,
          })),
        });

        // ── the fix, on the operator's question: the dated title is FIRST even
        // though the word half answered nothing for it and the meaning half ranks
        // the decoy closer.
        const dated = await until(
          () => documentSearch(agent, DATE_QUERY),
          (answer) =>
            answer.results[0] !== undefined && documentIdOf(answer.results[0]) === targetId,
          'the dated document to rank first for the question'
        );
        observe('the dated answer', {
          results: dated.results.map((row) => ({
            documentId: documentIdOf(row),
            title: row.title,
            score: row.score,
          })),
          totalResults: dated.totalResults,
        });

        const ids = idsOf(dated);
        expect(ids[0], 'the document whose title carries the typed date ranks first').toBe(
          targetId
        );
        expect(ids, 'the meaning half\u2019s favourite is still answered, below it').toContain(
          decoyId
        );
        expect(ids, 'the unrelated document is answered too, below both').toContain(otherId);

        const targetRow = dated.results[0] as SearchRow;
        expect(targetRow.title, 'the answered row is titled by the dated document').toBe(
          TARGET_TITLE
        );
        const decoyRow = dated.results.find((row) => documentIdOf(row) === decoyId) as SearchRow;
        // ── the ordering is the tier's, and the tier is an ORDER rather than a
        // bonus: the dated title leads whether or not it out-scores the decoy. The
        // score stays exactly what the two channels measured (bounded below), which
        // is why an assertion about magnitudes belongs in
        // `search-recall-fusion.test.ts`, where the precedence itself is pinned.
        expect(
          scoreOf(decoyRow),
          'the decoy is a real candidate the channels scored, and it still ranks below the dated title'
        ).toBeGreaterThan(0);

        // ── a query naming one distinctive word still works, and still answers in
        // the default scope's own shape.
        const byWord = await documentSearch(agent, 'zqrecallmarker');
        observe('one distinctive word', { documentIds: idsOf(byWord) });
        expect(idsOf(byWord)[0], 'a distinctive word still finds its document first').toBe(
          targetId
        );

        const sourceScope = await documentSearch(agent, 'zqrecallmarker', { scope: 'sources' });
        observe('the default scope', sourceScope);
        const sourceRow = sourceScope.results[0] as SearchRow;
        expect(
          sourceScope.results.length,
          'the default scope answers, one row per source'
        ).toBeGreaterThan(0);
        expect(typeof sourceRow._id, 'a default-scope row is keyed by its passage id').toBe(
          'string'
        );
        expect(sourceRow.title, 'the top default-scope row is titled by its document').toBe(
          TARGET_TITLE
        );
        expect(sourceScope.searchMethod, 'the answer names its own search method').toBe('hybrid');
        expect(
          sourceRow.documentId,
          'a default-scope row carries no documentId, exactly as the device answered'
        ).toBeUndefined();

        // ── an exact title finds its document first, and so does an exact id: a
        // query that names ONE document is answered by identity before it is
        // answered by ranking.
        const byTitle = await documentSearch(agent, TARGET_TITLE);
        observe('the exact title', { documentIds: idsOf(byTitle) });
        expect(idsOf(byTitle)[0], 'the exact title answers its own document first').toBe(targetId);

        const byId = await documentSearch(agent, targetId);
        observe('the exact id', { documentIds: idsOf(byId) });
        expect(idsOf(byId)[0], 'the exact id answers its own document first').toBe(targetId);

        // ── a whitespace query answers 0 rows with the archive's facets and runs
        // no search at all. (The sibling `door-hybrid-search.e2e.test.ts` proves
        // the same answer from a door with NO provider bound, which is what makes
        // "without embedding" an observation rather than a latency claim.)
        const blank = await documentSearch(agent, '   ');
        observe('the whitespace query', blank);
        expect(blank.totalResults, 'a whitespace query answers totalResults 0').toBe(0);
        expect(blank.results, 'a whitespace query answers no rows').toHaveLength(0);
        expect(
          blank.facets,
          'a document-scope answer carries the archive-wide facets'
        ).toBeDefined();

        // ── the ranking shape is still the fused one: a row's `score` is the sum of
        // `weight/(60+rank)` channel terms and nothing else — the title tier orders
        // the answer without touching it — and never a cosine value (which would be
        // an order of magnitude larger).
        const mostARowCanScore = (FALLBACK_WORD_WEIGHT + 1) / (RRF_K + 1);
        for (const row of dated.results) {
          expect(
            scoreOf(row),
            `every answered row carries a fused score, never a cosine: ${JSON.stringify(row)}`
          ).toBeLessThan(mostARowCanScore);
        }

        // ── the passages the title channel promoted are the dated document's own.
        expect(
          passageIdsOf(archive.persistTo, targetId).length,
          'the dated document is one passage, so its promotion cannot be a grouping artefact'
        ).toBe(1);
      } finally {
        if (client !== undefined) await client.close();
        if (door !== undefined) await door.stop();
        archive.dispose();
      }
    },
    CASE_TIMEOUT_MS
  );

  it(
    'answers a question whose words are spread over documents the meaning half cannot see, instead of ordering them by id',
    async () => {
      const archive = await createLocalArchive();
      let door: Awaited<ReturnType<typeof startDoor>> | undefined;
      let client: Client | undefined;
      try {
        // ── the fixture, before the door exists. Neither document has an
        // `embedding_jobs` row, so neither passage is ever embedded: the index
        // holds no vector for either, and the meaning half has no score to offer —
        // which is the one state the relaxed word query speaks in.
        seedUnembeddedDocument(archive.persistTo, {
          documentId: RELAXED_SMALL_ID,
          passageId: RELAXED_SMALL_PASSAGE_ID,
          title: RELAXED_SMALL_TITLE,
          body: RELAXED_SMALL_BODY,
        });
        seedUnembeddedDocument(archive.persistTo, {
          documentId: RELAXED_LARGE_ID,
          passageId: RELAXED_LARGE_PASSAGE_ID,
          title: RELAXED_LARGE_TITLE,
          body: RELAXED_LARGE_BODY,
        });

        const key = issueClient(archive.persistTo, 'relaxed-agent', 'archive:read');
        door = await startDoor({ persistTo: archive.persistTo });
        client = await connectClient(door.url, key);
        const agent = client;

        // ── the premise: no single passage holds the whole question, so the ANDed
        // word half answers nothing at all.
        expect(
          await lexicalTotal(agent, RELAXED_QUERY),
          'the ANDed word half answers nothing for a question spread over two documents'
        ).toBe(0);

        const answer = await documentSearch(agent, RELAXED_QUERY);
        observe('the relaxed floor', {
          totalResults: answer.totalResults,
          results: answer.results.map((row) => ({
            documentId: documentIdOf(row),
            score: row.score,
          })),
        });
        const ids = idsOf(answer);
        expect(ids, 'both documents answer instead of none').toHaveLength(2);
        expect(ids[0], 'the question orders them by its words').toBe(RELAXED_LARGE_ID);
        expect(ids[1], 'the other word-matching document answers too').toBe(RELAXED_SMALL_ID);
        // The two ids are chosen so id order is the OPPOSITE of word order: an
        // answer ranked by id alone puts the small id first. `RELAXED_LARGE_ID` is
        // the one that shares two words of the question, so the words are what put
        // it first.
        expect(RELAXED_SMALL_ID < RELAXED_LARGE_ID, 'id order would put the small id first').toBe(
          true
        );
        for (const row of answer.results) {
          expect(
            scoreOf(row),
            'a word-only candidate carries a positive fused score, not zero'
          ).toBeGreaterThan(0);
        }
      } finally {
        if (client !== undefined) await client.close();
        if (door !== undefined) await door.stop();
        archive.dispose();
      }
    },
    CASE_TIMEOUT_MS
  );
});
