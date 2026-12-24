/**
 * DOOR-011 — the door serves `search_fts` from the FTS5 passage index.
 *
 * Everything here is real, exactly as `door-documents.test.ts` runs:
 * `createLocalArchive()` migrates a run-scoped local D1, `holo clients issue
 * --local` writes the two client rows through the real operator CLI,
 * `startDoor()` boots the package's Worker with the real `wrangler dev` on that
 * same state directory, the three documents are saved through the door's own
 * `store_document` (whose batch writes the passage rows the FTS5 triggers
 * index), and every search goes over Streamable HTTP through the official MCP
 * SDK client as `srch-reader`, a key holding `archive:read` alone. D1 is read
 * only through `d1Rows()` with a `SELECT`; the test never writes a row.
 *
 * The proof (AC-1), in the order the acceptance criteria name the cases:
 *
 * 1. `zqheliograph` — the read-only key finds `Heliograph relay` by a word in
 *    its body: `totalResults` 1, `_id` the document's, `title`, a `content`
 *    holding `Cape Sorrel`, a numeric `score`.
 * 2. `zqlongmark` — the marker sits in 2 passages of one document and the
 *    answer is still one result per document.
 * 3. `zqnothingmatches` answers the empty shape with `results` `[]`, and
 *    `Cape "Sorrel` — one unbalanced double quote — is answered with
 *    `totalResults` 1 and no error, the promise the device's
 *    `websearch_to_tsquery` kept on odd text. No answer holds a database
 *    error string.
 *
 * The `tools/list` proof compares the input schemas of `search_fts` and
 * `hybrid_search` with the pre-split capture. The archive also requires
 * `search_vector` callers to name the embedding space alongside the vector.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Client } from '@modelcontextprotocol/sdk/client/index.js';
import type { CallToolRequest } from '@modelcontextprotocol/sdk/types.js';
import { describe, expect, it } from 'vitest';
import { connectClient, createLocalArchive, startDoor } from '../harness/door-harness';
import { d1Rows, holo } from '../harness/holo-cli';

/** A Worker boot, two CLI issues, three saves and four searches per case. */
const CASE_TIMEOUT_MS = 240_000;

/** The `Heliograph relay` body: `Cape Sorrel` and the marker, once each. */
const HELIOGRAPH_CONTENT =
  'The heliograph relay at Cape Sorrel flashed its last message in 1911, marked zqheliograph for the split proof.';

/** One marker of the search world; appears nowhere but where its document puts it. */
const MARKER_HELIOGRAPH = 'zqheliograph';
const MARKER_LONGMARK = 'zqlongmark';
const MARKER_NO_MATCH = 'zqnothingmatches';

/**
 * The `Long survey` body: exactly 6000 characters of a filler word that is
 * neither `Cape` nor `Sorrel`, with `zqlongmark` once in the first 1000
 * characters and once in the last 1000, so two passages match and one
 * document answers.
 */
function longSurveyContent(): string {
  const head = `${MARKER_LONGMARK} marks the first passage here.`;
  const tail = `The survey closes with ${MARKER_LONGMARK} in the final passage.`;
  const unit = 'telemetry readings from the coastal station ';
  const fill = 6000 - head.length - tail.length - 1;
  const body = unit.repeat(Math.ceil(fill / unit.length)).slice(0, fill);
  return `${head} ${body}${tail}`;
}

/** The `Unrelated note` body: no marker, no `Cape`, no `Sorrel`. */
const UNRELATED_CONTENT =
  'A quiet note about lighthouse maintenance schedules and paint inventories.';

/** This test file's own directory, the anchor the capture path resolves from. */
const HERE = path.dirname(fileURLToPath(import.meta.url));

/** One entry of the committed pre-split capture DOOR-001 recorded. */
type PreSplitTool = {
  readonly name: string;
  readonly description: string;
  readonly inputSchema: Record<string, unknown>;
  readonly outputSchema: unknown;
};

/** The schema oracle: the pre-split tools the device served, read once at load. */
const PRE_SPLIT_TOOLS = JSON.parse(
  readFileSync(path.join(HERE, '..', 'harness', 'pre-split', 'tools.json'), 'utf8')
) as readonly PreSplitTool[];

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

/** A `callTool` answer as this file reads it. The SDK's return type is a union. */
type CallToolAnswer = {
  readonly content?: readonly { readonly type?: string; readonly text?: string }[];
  readonly structuredContent?: Record<string, unknown>;
  readonly isError?: boolean;
};

/** Reads a `callTool` return as its answer shape. The SDK answers a union. */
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

/** The `results` array of one search answer, or a named failure. */
function resultsOf(content: Record<string, unknown>): readonly Record<string, unknown>[] {
  const results = content.results;
  expect(Array.isArray(results), 'the answer carries a results array').toBe(true);
  return results as readonly Record<string, unknown>[];
}

/** The `inputSchema` of one listed tool, or a named failure. */
function schemaOf(
  tools: readonly { name: string; inputSchema: unknown }[],
  name: string
): Record<string, unknown> {
  const tool = tools.find((candidate) => candidate.name === name);
  expect(tool, `tools/list names ${name}`).toBeDefined();
  return (tool as { inputSchema: Record<string, unknown> }).inputSchema;
}

/** One pre-split capture entry by name, or a named failure. */
function preSplitTool(name: string): PreSplitTool {
  const entry = PRE_SPLIT_TOOLS.find((candidate) => candidate.name === name);
  expect(entry, `the pre-split capture DOOR-001 recorded names ${name}`).toBeDefined();
  return entry as PreSplitTool;
}

/**
 * One `callTool`, retried once on a connection-level failure.
 *
 * The same one-retry rule DOOR-010 landed: a reset means the server never
 * received the request — `door.logs()` at a reproduction shows no request line
 * for the failed call — so the retry cannot double-apply a write. A business
 * failure is an `isError` result, never an exception, so it is never retried
 * here. The same client retries: the SDK opens a fresh socket per fetch.
 */
async function callToolWithRetry(
  client: Client,
  params: CallToolRequest['params']
): Promise<ReturnType<Client['callTool']>> {
  try {
    return await client.callTool(params);
  } catch (err) {
    const causeCode = (err as { cause?: { code?: string } }).cause?.code;
    const message = err instanceof Error ? err.message : '';
    const transportLevel =
      message === 'fetch failed' ||
      causeCode === 'ECONNRESET' ||
      causeCode === 'ECONNREFUSED' ||
      causeCode === 'ECONNABORTED' ||
      causeCode === 'ETIMEDOUT' ||
      /socket hang up/i.test(message);
    if (!transportLevel) throw err;
    return await client.callTool(params);
  }
}

describe('DOOR-011 — search_fts served from the passage FTS5 index', () => {
  it(
    'DOOR-011-SEARCH-HIT finds a saved document by a body word, once per document, in the pre-split shape',
    async () => {
      const archive = await createLocalArchive();
      let door: Awaited<ReturnType<typeof startDoor>> | undefined;
      try {
        const srchAgent = issueClient(
          archive.persistTo,
          'srch-agent',
          'archive:read,archive:write'
        );
        const srchReader = issueClient(archive.persistTo, 'srch-reader', 'archive:read');

        door = await startDoor({ persistTo: archive.persistTo });
        const agent = await connectClient(door.url, srchAgent);
        const reader = await connectClient(door.url, srchReader);
        try {
          // 1. The world is seeded only through the door's own store_document,
          //    as srch-agent. Three documents, no SQL insert anywhere.
          const survey = longSurveyContent();
          expect(survey.length, 'Long survey is exactly 6000 characters').toBe(6000);
          expect(
            survey.indexOf(MARKER_LONGMARK),
            'the marker falls inside the first 1000 characters'
          ).toBeLessThan(1000);
          expect(
            survey.lastIndexOf(MARKER_LONGMARK),
            'the marker falls again inside the last 1000 characters'
          ).toBeGreaterThanOrEqual(5000);
          expect(survey, 'the filler holds neither Cape nor Sorrel').not.toContain('Cape');
          expect(survey, 'the filler holds neither Cape nor Sorrel').not.toContain('Sorrel');

          const savedHeliograph = await callToolWithRetry(agent, {
            name: 'store_document',
            arguments: { title: 'Heliograph relay', content: HELIOGRAPH_CONTENT },
          });
          expect(savedHeliograph.isError, 'the Heliograph save is not an error').not.toBe(true);
          const heliographId = structuredContentOf(savedHeliograph).documentId;
          expect(typeof heliographId, 'the save answers a documentId').toBe('string');

          const savedSurvey = await callToolWithRetry(agent, {
            name: 'store_document',
            arguments: { title: 'Long survey', content: survey },
          });
          expect(savedSurvey.isError, 'the Long survey save is not an error').not.toBe(true);
          const surveyId = structuredContentOf(savedSurvey).documentId;
          expect(typeof surveyId, 'the save answers a documentId').toBe('string');

          const savedUnrelated = await callToolWithRetry(agent, {
            name: 'store_document',
            arguments: { title: 'Unrelated note', content: UNRELATED_CONTENT },
          });
          expect(savedUnrelated.isError, 'the Unrelated save is not an error').not.toBe(true);

          // 2. The fixture is confirmed on D1: three documents, and Long survey
          //    cut into at least two passages so two of them can match.
          const documentCount = d1Rows(archive.persistTo, 'SELECT count(*) AS n FROM documents');
          console.log(`[DOOR-011] documents -> ${JSON.stringify(documentCount)}`);
          expect(Number(documentCount[0]?.n), 'the world holds exactly three documents').toBe(3);
          const surveyPassages = d1Rows(
            archive.persistTo,
            `SELECT count(*) AS n FROM passages WHERE document_id = '${String(surveyId)}'`
          );
          console.log(`[DOOR-011] Long survey passages -> ${JSON.stringify(surveyPassages)}`);
          expect(
            Number(surveyPassages[0]?.n),
            'Long survey is cut into at least two passages'
          ).toBeGreaterThanOrEqual(2);

          // 3. Case 1 — the read-only key finds Heliograph relay by a body word.
          const hit = await callToolWithRetry(reader, {
            name: 'search_fts',
            arguments: { query: MARKER_HELIOGRAPH },
          });
          console.log(`[DOOR-011] search ${MARKER_HELIOGRAPH} -> ${JSON.stringify(hit)}`);
          expect(hit.isError, 'the hit search is not an error').not.toBe(true);
          const hitContent = structuredContentOf(hit);
          expect(hitContent.totalResults, 'exactly one document answers').toBe(1);
          const hitResults = resultsOf(hitContent);
          expect(hitResults, 'one result, not one per passage or none').toHaveLength(1);
          expect(String(hitResults[0]?._id), 'the result names the Heliograph relay document').toBe(
            String(heliographId)
          );
          expect(hitResults[0]?.title, 'the result carries the title').toBe('Heliograph relay');
          expect(String(hitResults[0]?.content), 'the result content holds Cape Sorrel').toContain(
            'Cape Sorrel'
          );
          expect(typeof hitResults[0]?.score, 'the score is a number').toBe('number');
          expect(
            JSON.stringify(hitResults),
            'the Unrelated note is not in the results'
          ).not.toContain('Unrelated note');

          // 4. Case 2 — two passages match, one document answers.
          const longHit = await callToolWithRetry(reader, {
            name: 'search_fts',
            arguments: { query: MARKER_LONGMARK },
          });
          console.log(`[DOOR-011] search ${MARKER_LONGMARK} -> ${JSON.stringify(longHit)}`);
          expect(longHit.isError, 'the two-passage search is not an error').not.toBe(true);
          const longContent = structuredContentOf(longHit);
          expect(
            longContent.totalResults,
            'one result per document although two passages match'
          ).toBe(1);
          const longResults = resultsOf(longContent);
          expect(longResults, 'the result list carries that one document').toHaveLength(1);
          expect(String(longResults[0]?._id), 'the result names the Long survey document').toBe(
            String(surveyId)
          );

          // 5. Case 3 — no match, and one unbalanced double quote.
          const none = await callToolWithRetry(reader, {
            name: 'search_fts',
            arguments: { query: MARKER_NO_MATCH },
          });
          console.log(`[DOOR-011] search ${MARKER_NO_MATCH} -> ${JSON.stringify(none)}`);
          expect(none.isError, 'the no-match search is not an error').not.toBe(true);
          const noneContent = structuredContentOf(none);
          expect(noneContent.totalResults, 'nothing answers the empty query').toBe(0);
          expect(resultsOf(noneContent), 'the results array is empty').toEqual([]);

          const quoted = await callToolWithRetry(reader, {
            name: 'search_fts',
            arguments: { query: 'Cape "Sorrel' },
          });
          console.log(`[DOOR-011] search unbalanced quote -> ${JSON.stringify(quoted)}`);
          expect(quoted.isError, 'the unbalanced quote is not an error').not.toBe(true);
          const quotedContent = structuredContentOf(quoted);
          expect(
            quotedContent.totalResults,
            'the quoted terms answer the one matching document'
          ).toBe(1);

          // 6. No database error text reaches any caller, in any answer.
          for (const answer of [hit, longHit, none, quoted]) {
            const rendered = JSON.stringify(answer) ?? '';
            expect(rendered, 'no answer leaks the FTS5 syntax error').not.toContain(
              'fts5: syntax error'
            );
            expect(rendered, 'no answer leaks a SQLITE error').not.toContain('SQLITE_ERROR');
          }

          // 7. Check the search schemas because retired names also appear in tools/list.
          const listed = await reader.listTools();
          console.log(
            `[DOOR-011] tools/list -> ${JSON.stringify(listed.tools.map((t) => t.name))}`
          );
          const searchSchema = schemaOf(listed.tools, 'search_fts');
          expect(searchSchema, 'search_fts inputSchema deep-equals the pre-split capture').toEqual(
            preSplitTool('search_fts').inputSchema
          );
          const searchAnnotations = listed.tools.find(
            (tool) => tool.name === 'search_fts'
          )?.annotations;
          expect(searchAnnotations?.readOnlyHint, 'search_fts is a read').toBe(true);
          expect(
            schemaOf(listed.tools, 'hybrid_search'),
            'hybrid_search inputSchema matches the pre-split capture'
          ).toEqual(preSplitTool('hybrid_search').inputSchema);
          const required = schemaOf(listed.tools, 'search_vector').required;
          expect(
            Array.isArray(required) ? [...required].sort() : required,
            'search_vector requires exactly embedding and embeddingSpaceId'
          ).toEqual(['embedding', 'embeddingSpaceId']);
        } finally {
          await agent.close();
          await reader.close();
        }
      } finally {
        await door?.stop();
        archive.dispose();
      }
    },
    CASE_TIMEOUT_MS
  );
});
