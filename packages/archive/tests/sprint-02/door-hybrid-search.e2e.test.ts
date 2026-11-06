/**
 * TOOL-003 — `hybrid_search` finds a saved document by meaning, in the pre-split
 * shape, with its two aliases.
 *
 * Everything here is real. `createLocalArchive()` migrates a run-scoped local D1,
 * `holo clients issue --local` writes the client rows through the real operator
 * CLI, `startDoor()` boots the package's Worker with the real `wrangler dev` on
 * that same state directory, and every tool call goes over Streamable HTTP
 * through the official MCP SDK client. The meaning leg is the real remote Workers
 * AI model `@cf/baai/bge-large-en-v1.5` and the real preview Vectorize index: no
 * vector is recorded, replayed or faked anywhere in this file.
 *
 * The two worlds the acceptance criteria name:
 *
 * - `meaning_world` — `CLOUDFLARE_ENV=preview` is set for the whole file, so the
 *   CLI seed, the door boot and the Worker's own bindings all resolve the same
 *   preview D1 and the same preview AI/Vectorize bindings. Two documents are
 *   saved through `store_document`: `Heliograph target` and `Sourdough decoy`.
 * - `no_provider_door` — the same boot with `CLOUDFLARE_ENV` deleted, so the
 *   Worker has no `AI` and no `VECTORIZE` binding at all. That is a real
 *   disconnected provider, not a mock: the door must refuse by name.
 *
 * The two proofs, in the order the acceptance criteria name them:
 *
 * 1. `TOOL-003-MEANING` — the query shares no word with the saved heliograph
 *    document, `search_fts` answers 0 for it, and `hybrid_search` still ranks
 *    that document first; the bread query ranks the decoy first. Rank is
 *    asserted both ways, so a handler that returns every document in a fixed
 *    order fails.
 * 2. `TOOL-003-SHAPE` — both scopes, every filter, both aliases, the unlisted
 *    alias rule, the `INVALID_INPUT` refusal and the `ROLE_UNAVAILABLE` refusal
 *    of a door with no provider.
 *
 * Vectorize applies writes asynchronously, so the meaning proof polls with the
 * PRD's 300 second readiness ceiling instead of reading once after the save.
 */
import type { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { describe, expect, it } from 'vitest';
import { connectClient, createLocalArchive, startDoor } from '../harness/door-harness';
import { holo } from '../harness/holo-cli';

/**
 * The preview stack, selected for the whole file.
 *
 * The CLI seed, the door boot and the Worker's own bindings each resolve their
 * own environment; `CLOUDFLARE_ENV` is the one switch all three honour (wrangler
 * reads it as the default `--env`), so the seed and the Worker can never end up
 * on different databases. `no_provider_door` deletes it for its own boot.
 */
process.env.CLOUDFLARE_ENV = 'preview';

/** The PRD's readiness bound: a save is findable within five minutes. */
const READINESS_CEILING_MS = 300_000;
/** How often the meaning poll wakes up. Vectorize settles in seconds. */
const POLL_INTERVAL_MS = 15_000;
/** One case's own timeout: a 300 second ceiling plus two boots and teardown. */
const CASE_TIMEOUT_MS = 420_000;

/**
 * The query that shares no word with the document it must find. It is a
 * statement about meaning, not about a shared token: the heliograph document
 * never says "signal", "distance", "reflect" or "sunlight".
 */
const MEANING_QUERY = 'signalling across long distances with reflected sunlight';
/** The query that must rank the other document first. */
const BREAD_QUERY = 'bread fermentation using wild yeast';
/** The marker the shape proof searches for: it is in the heliograph body. */
const MARKER_QUERY = 'zqmeaning';

/** The two documents `meaning_world` saves through the door. */
const HELIOGRAPH_TITLE = 'Heliograph target';
const HELIOGRAPH_CONTENT =
  'The heliograph relay at Cape Sorrel flashed its last message in 1911. Marker zqmeaning.';
const SOURDOUGH_TITLE = 'Sourdough decoy';
const SOURDOUGH_CONTENT =
  'Feed a sourdough starter twice a day with equal weights of flour and water. Marker zqdecoy.';

/**
 * The top possible fused score is 2/(60+1) ≈ 0.0328, so a `score` above this
 * means the merger is not running and a cosine value reached the wire.
 */
const MAX_FUSED_SCORE = 0.033;

/** A 36-character UUID: the shape every id this door mints has. */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The keys a default-scope row must never carry. */
const INTERNAL_ROW_KEYS = ['documentId', 'rrf_score', 'passage_id'] as const;

/** The two alias names this task registers from the `hybrid_search` row. */
const ALIAS_NAMES = ['search', 'search_knowledge_base'] as const;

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
  readonly searchMethod?: string;
  readonly facets?: Record<string, unknown>;
};

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Writes one observation line into the run's own output.
 *
 * These are the case's evidence, not decoration: the GREEN log has to carry both
 * ranked answers and the word comparison a reader can check against the
 * acceptance criteria. No secret, token or bearer is ever passed here.
 */
function observe(caseToken: string, label: string, payload: unknown): void {
  process.stdout.write(`[${caseToken}] ${label} ${JSON.stringify(payload)}\n`);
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

/** The `structuredContent` an object-shaped tool result carries, or a named failure. */
function structuredContentOf(result: unknown): Record<string, unknown> {
  const value = answerOf(result).structuredContent;
  expect(value, 'the result carries structuredContent').toBeDefined();
  if (value === undefined) throw new Error('unreachable: structuredContent was undefined');
  return value;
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
  return JSON.parse(textOf(result)) as { code?: unknown; message?: unknown; action?: unknown };
}

/** One search answer, read from `structuredContent` and checked for its shape. */
function searchAnswerOf(result: unknown): SearchAnswer {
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

/** The lowercased word set of a text, so two texts can be compared by word. */
function wordsOf(text: string): Set<string> {
  return new Set(
    text
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((word) => word.length > 0)
  );
}

/** The words two texts share, as a sorted list. */
function sharedWords(left: string, right: string): string[] {
  const rightWords = wordsOf(right);
  return [...wordsOf(left)].filter((word) => rightWords.has(word)).sort();
}

/** The `documentId` of one row, or a named failure. */
function documentIdOf(row: SearchRow): string {
  const value = row.documentId;
  expect(typeof value, `the row carries a documentId: ${JSON.stringify(row)}`).toBe('string');
  return value as string;
}

/** The `title` of one row, or a named failure. */
function titleOf(row: SearchRow): string {
  const value = row.title;
  expect(typeof value, `the row carries a title: ${JSON.stringify(row)}`).toBe('string');
  return value as string;
}

/** Saves one document through the door and returns its id. */
async function saveDocument(client: Client, title: string, content: string): Promise<string> {
  const saved = await client.callTool({
    name: 'store_document',
    arguments: { title, content },
  });
  const answer = answerOf(saved);
  expect(answer.isError, `store_document saved ${title}: ${textOf(saved)}`).toBeUndefined();
  const documentId = structuredContentOf(saved).documentId;
  expect(typeof documentId, `store_document answered a documentId for ${title}`).toBe('string');
  return documentId as string;
}

/**
 * Polls `read` until `holds` or the ceiling runs out, and returns the last value.
 *
 * Vectorize applies writes asynchronously, so the meaning proof can only poll:
 * nothing in this file calls the embedding worker itself.
 */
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

/** The document-scope search the meaning proof polls. */
async function documentSearch(client: Client, query: string, limit = 10): Promise<SearchAnswer> {
  return searchAnswerOf(
    await client.callTool({
      name: 'hybrid_search',
      arguments: { query, scope: 'documents', limit },
    })
  );
}

describe('TOOL-003 — hybrid_search over FTS5 and Vectorize', () => {
  it(
    'TOOL-003-MEANING a saved document is found by a query that shares no word with it, and the two queries rank the two documents opposite ways',
    async () => {
      const archive = await createLocalArchive();
      let door: Awaited<ReturnType<typeof startDoor>> | undefined;
      let client: Client | undefined;
      try {
        const key = issueClient(
          archive.persistTo,
          'hyb-agent',
          'archive:read,archive:write,share:manage,research:request'
        );
        door = await startDoor({ persistTo: archive.persistTo });
        client = await connectClient(door.url, key);

        // ── the fixture: two documents saved through the door, nothing else.
        const heliographId = await saveDocument(client, HELIOGRAPH_TITLE, HELIOGRAPH_CONTENT);
        const sourdoughId = await saveDocument(client, SOURDOUGH_TITLE, SOURDOUGH_CONTENT);
        observe('TOOL-003-MEANING', 'saved documents', {
          heliographId,
          sourdoughId,
        });

        // ── TC-1 — the query and the saved heliograph text share no word.
        const overlap = sharedWords(MEANING_QUERY, `${HELIOGRAPH_TITLE} ${HELIOGRAPH_CONTENT}`);
        observe('TOOL-003-MEANING', 'word comparison', {
          query: MEANING_QUERY,
          queryWords: [...wordsOf(MEANING_QUERY)].sort(),
          documentWords: [...wordsOf(`${HELIOGRAPH_TITLE} ${HELIOGRAPH_CONTENT}`)].sort(),
          sharedWords: overlap,
        });
        expect(overlap, 'the query and the saved document share 0 words').toHaveLength(0);

        // ── TC-2 — the lexical leg alone finds nothing for that query.
        const lexical = searchAnswerOf(
          await client.callTool({ name: 'search_fts', arguments: { query: MEANING_QUERY } })
        );
        observe('TOOL-003-MEANING', 'search_fts for the meaning query', {
          totalResults: lexical.totalResults,
          results: lexical.results,
        });
        expect(
          lexical.totalResults,
          'search_fts answers 0: no document holds all of the query words'
        ).toBe(0);

        // ── TC-3 — the meaning leg finds it, and ranks the decoy below it.
        // Both documents must be findable before the rank is asserted: Vectorize
        // applies writes asynchronously, so the poll waits for the decoy's vector
        // as well as the target's.
        const ranked = await until(
          () => documentSearch(client as Client, MEANING_QUERY),
          (answer) =>
            answer.results.length >= 2 &&
            documentIdOf(answer.results[0] as SearchRow) === heliographId &&
            answer.results.some((row) => documentIdOf(row) === sourdoughId),
          'hybrid_search to rank the heliograph document first with the decoy below it'
        );
        observe('TOOL-003-MEANING', 'hybrid_search for the meaning query', {
          searchMethod: ranked.searchMethod,
          totalResults: ranked.totalResults,
          results: ranked.results,
        });
        expect(ranked.searchMethod, 'the wire searchMethod is hybrid').toBe('hybrid');
        expect(
          documentIdOf(ranked.results[0] as SearchRow),
          'the first row is the heliograph document'
        ).toBe(heliographId);
        expect(
          titleOf(ranked.results[0] as SearchRow),
          'the first row is titled by the document'
        ).toBe(HELIOGRAPH_TITLE);
        const decoyIndex = ranked.results.findIndex((row) => documentIdOf(row) === sourdoughId);
        expect(decoyIndex, 'the sourdough decoy is in the answer').toBeGreaterThan(0);
        expect(
          Number((ranked.results[0] as SearchRow).score),
          'the first row scores above the decoy'
        ).toBeGreaterThan(Number((ranked.results[decoyIndex] as SearchRow).score));

        // ── TC-4 — the bread query ranks the decoy first: order depends on the query.
        const bread = await documentSearch(client, BREAD_QUERY);
        observe('TOOL-003-MEANING', 'hybrid_search for the bread query', {
          searchMethod: bread.searchMethod,
          totalResults: bread.totalResults,
          results: bread.results,
        });
        expect(bread.results.length, 'the bread query answers rows').toBeGreaterThan(0);
        expect(
          documentIdOf(bread.results[0] as SearchRow),
          'the first row is the sourdough decoy'
        ).toBe(sourdoughId);
        expect(titleOf(bread.results[0] as SearchRow), 'the decoy is titled by its document').toBe(
          SOURDOUGH_TITLE
        );
        expect(
          documentIdOf(bread.results[0] as SearchRow),
          'the two queries do not answer the same first row'
        ).not.toBe(documentIdOf(ranked.results[0] as SearchRow));
      } finally {
        if (client !== undefined) await client.close();
        if (door !== undefined) await door.stop();
        archive.dispose();
      }
    },
    CASE_TIMEOUT_MS
  );

  it(
    'TOOL-003-SHAPE both scopes, every filter and both aliases answer in the device shape, and a door with no provider refuses by name',
    async () => {
      const archive = await createLocalArchive();
      let door: Awaited<ReturnType<typeof startDoor>> | undefined;
      let client: Client | undefined;
      try {
        const key = issueClient(
          archive.persistTo,
          'hyb-agent',
          'archive:read,archive:write,share:manage,research:request'
        );
        door = await startDoor({ persistTo: archive.persistTo });
        client = await connectClient(door.url, key);

        const heliographId = await saveDocument(client, HELIOGRAPH_TITLE, HELIOGRAPH_CONTENT);
        await saveDocument(client, SOURDOUGH_TITLE, SOURDOUGH_CONTENT);

        // ── TC-5 — the default scope answers the document's title and a fused score.
        const defaultAnswer = searchAnswerOf(
          await client.callTool({ name: 'hybrid_search', arguments: { query: MARKER_QUERY } })
        );
        observe('TOOL-003-SHAPE', 'default scope for the marker query', defaultAnswer);
        expect(defaultAnswer.results.length, 'the default scope answers rows').toBeGreaterThan(0);
        const defaultRow = defaultAnswer.results[0] as SearchRow;
        expect(titleOf(defaultRow), 'the default-scope title is the document title').toBe(
          HELIOGRAPH_TITLE
        );
        expect(String(defaultRow.content), 'the row content is the best passage').toContain(
          'Cape Sorrel'
        );
        expect(typeof defaultRow.score, 'the row carries a numeric score').toBe('number');
        expect(
          Number(defaultRow.score),
          'the score is the k=60 fusion, never a cosine value'
        ).toBeLessThanOrEqual(MAX_FUSED_SCORE);
        expect(defaultAnswer.searchMethod, 'the wire searchMethod is hybrid').toBe('hybrid');

        // ── TC-6 — no internal key reaches a default-scope row.
        for (const row of defaultAnswer.results) {
          for (const internal of INTERNAL_ROW_KEYS) {
            expect(
              Object.hasOwn(row, internal),
              `a default-scope row carries no ${internal} key: ${JSON.stringify(row)}`
            ).toBe(false);
          }
        }
        // The default-scope `_id` is the passage id, never the document id.
        expect(typeof defaultRow._id, 'the default-scope row carries an _id').toBe('string');
        expect(UUID.test(String(defaultRow._id)), 'the _id is a minted id').toBe(true);
        expect(
          String(defaultRow._id),
          'the default-scope _id is the passage id, not the document id'
        ).not.toBe(heliographId);

        // ── TC-7 — a document-scope row carries the document keys and omits nulls.
        const documentAnswer = searchAnswerOf(
          await client.callTool({
            name: 'hybrid_search',
            arguments: { query: MARKER_QUERY, scope: 'documents' },
          })
        );
        observe('TOOL-003-SHAPE', 'document scope for the marker query', documentAnswer);
        expect(documentAnswer.results.length, 'the document scope answers rows').toBeGreaterThan(0);
        const documentRow = documentAnswer.results[0] as SearchRow;
        expect(documentRow._id, 'the document-scope _id is the document id').toBe(heliographId);
        expect(documentIdOf(documentRow), 'the row carries the document id').toBe(heliographId);
        expect(titleOf(documentRow), 'the row carries the document title').toBe(HELIOGRAPH_TITLE);
        expect(String(documentRow.content), 'the row content is the best passage').toContain(
          'Cape Sorrel'
        );
        expect(typeof documentRow.score, 'the row carries a numeric score').toBe('number');
        expect(Number(documentRow.score), 'the score is the k=60 fusion').toBeLessThanOrEqual(
          MAX_FUSED_SCORE
        );
        expect(documentRow.status, 'the row carries the document status').toBe('draft');
        expect(documentRow.isPublic, 'the row carries isPublic as a boolean').toBe(false);
        expect(typeof documentRow.updatedAt, 'the row carries updatedAt').toBe('string');
        expect(
          Object.hasOwn(documentRow, 'category'),
          `a row with an empty category carries no category key: ${JSON.stringify(documentRow)}`
        ).toBe(false);
        expect(
          Object.hasOwn(documentRow, 'researchType'),
          'a row with an empty researchType carries no researchType key'
        ).toBe(false);
        expect(documentAnswer.searchMethod, 'the wire searchMethod is hybrid').toBe('hybrid');

        // ── the answer carries the archive-wide facets on every document-scope answer.
        const facets = documentAnswer.facets;
        expect(facets, 'the document-scope answer carries facets').toBeDefined();
        for (const name of ['category', 'researchType', 'status'] as const) {
          expect(Array.isArray(facets?.[name]), `facets.${name} is an array`).toBe(true);
        }
        expect(facets?.status, 'the status vocabulary holds the saved draft').toContain('draft');

        // ── TC-8 — each filter answers the row, and a filter that matches nothing
        // still answers facets.
        const byStatus = searchAnswerOf(
          await client.callTool({
            name: 'hybrid_search',
            arguments: { query: MARKER_QUERY, scope: 'documents', filters: { status: 'draft' } },
          })
        );
        observe('TOOL-003-SHAPE', 'document scope filtered by status', byStatus);
        expect(byStatus.totalResults, 'the status filter answers the saved row').toBe(1);
        expect(documentIdOf(byStatus.results[0] as SearchRow)).toBe(heliographId);

        const notPublic = searchAnswerOf(
          await client.callTool({
            name: 'hybrid_search',
            arguments: { query: MARKER_QUERY, scope: 'documents', filters: { isPublic: false } },
          })
        );
        observe('TOOL-003-SHAPE', 'document scope filtered by isPublic false', notPublic);
        expect(notPublic.totalResults, 'isPublic false answers the saved row').toBe(1);

        const publicOnly = searchAnswerOf(
          await client.callTool({
            name: 'hybrid_search',
            arguments: { query: MARKER_QUERY, scope: 'documents', filters: { isPublic: true } },
          })
        );
        observe('TOOL-003-SHAPE', 'document scope filtered by isPublic true', publicOnly);
        expect(publicOnly.totalResults, 'no saved document is public').toBe(0);
        expect(publicOnly.facets, 'an empty filtered answer still carries facets').toBeDefined();

        const absentCategory = searchAnswerOf(
          await client.callTool({
            name: 'hybrid_search',
            arguments: {
              query: MARKER_QUERY,
              scope: 'documents',
              filters: { category: 'category-no-document-carries' },
            },
          })
        );
        observe('TOOL-003-SHAPE', 'document scope filtered by an absent category', absentCategory);
        expect(absentCategory.totalResults, 'the absent category answers nothing').toBe(0);
        expect(absentCategory.facets, 'the absent category still carries facets').toBeDefined();

        // ── TC-9 — filters without a scope are refused by name, never stripped.
        const unscopedFilters = await client.callTool({
          name: 'hybrid_search',
          arguments: { query: MARKER_QUERY, filters: { status: 'draft' } },
        });
        const unscopedRefusal = refusalOf(unscopedFilters);
        observe('TOOL-003-SHAPE', 'filters with no scope', unscopedRefusal);
        expect(unscopedRefusal.code, 'filters with no scope answer INVALID_INPUT').toBe(
          'INVALID_INPUT'
        );

        // ── TC-10 — both aliases answer the same rows, and neither is listed.
        const primaryIds = defaultAnswer.results.map((row) => String(row._id));
        for (const alias of ALIAS_NAMES) {
          const aliasAnswer = searchAnswerOf(
            await client.callTool({ name: alias, arguments: { query: MARKER_QUERY } })
          );
          observe('TOOL-003-SHAPE', `alias ${alias}`, aliasAnswer);
          expect(
            aliasAnswer.results.map((row) => String(row._id)),
            `${alias} answers the same row ids as hybrid_search`
          ).toEqual(primaryIds);
        }
        const listed = await client.listTools();
        const listedNames = listed.tools.map((tool) => tool.name);
        observe('TOOL-003-SHAPE', 'tools/list names', listedNames);
        expect(listedNames, 'hybrid_search is listed').toContain('hybrid_search');
        for (const alias of ALIAS_NAMES) {
          expect(listedNames, `${alias} answers but stays unlisted`).not.toContain(alias);
        }
        const hybridDefinition = listed.tools.find((tool) => tool.name === 'hybrid_search');
        expect(
          hybridDefinition?.outputSchema,
          'the listed hybrid_search row carries its outputSchema'
        ).toBeDefined();
      } finally {
        if (client !== undefined) await client.close();
        if (door !== undefined) await door.stop();
        archive.dispose();
      }

      // ── the second world: a door with no wrangler environment selected, so the
      // Worker has no AI and no VECTORIZE binding at all.
      const previewEnv = process.env.CLOUDFLARE_ENV;
      delete process.env.CLOUDFLARE_ENV;
      const bareArchive = await createLocalArchive();
      let bareDoor: Awaited<ReturnType<typeof startDoor>> | undefined;
      let bareClient: Client | undefined;
      try {
        const bareKey = issueClient(bareArchive.persistTo, 'hyb-bare', 'archive:read');
        bareDoor = await startDoor({ persistTo: bareArchive.persistTo });
        bareClient = await connectClient(bareDoor.url, bareKey);

        // ── TC-11 — a missing provider is refused by name, never answered empty.
        const bare = await bareClient.callTool({
          name: 'hybrid_search',
          arguments: { query: 'heliograph' },
        });
        const bareRefusal = refusalOf(bare);
        observe('TOOL-003-SHAPE', 'the bare door for a real query', bareRefusal);
        expect(bareRefusal.code, 'a missing provider answers ROLE_UNAVAILABLE').toBe(
          'ROLE_UNAVAILABLE'
        );
        expect(bareRefusal.message, 'the refusal names the absent binding word for word').toBe(
          'the meaning search could not reach its provider: ROLE_UNAVAILABLE the Workers AI binding is absent'
        );
        expect(bareRefusal.action, 'the refusal states what to retry word for word').toBe(
          'Retry the search. If it fails again, the embedding provider or the Vectorize index is the cause.'
        );
        expect(
          answerOf(bare).structuredContent,
          'a refused search carries no results object'
        ).toBeUndefined();

        // ── TC-12 — a whitespace query answers without embedding, even with no provider.
        const spaces = await bareClient.callTool({
          name: 'hybrid_search',
          arguments: { query: '   ' },
        });
        const spacesAnswer = answerOf(spaces);
        observe('TOOL-003-SHAPE', 'the bare door for a whitespace query', {
          isError: spacesAnswer.isError,
          structuredContent: spacesAnswer.structuredContent,
        });
        expect(spacesAnswer.isError, 'a whitespace query is not a failure').not.toBe(true);
        expect(
          structuredContentOf(spaces).totalResults,
          'a whitespace query answers totalResults 0'
        ).toBe(0);
      } finally {
        if (bareClient !== undefined) await bareClient.close();
        if (bareDoor !== undefined) await bareDoor.stop();
        bareArchive.dispose();
        if (previewEnv !== undefined) process.env.CLOUDFLARE_ENV = previewEnv;
      }
    },
    CASE_TIMEOUT_MS
  );
});
