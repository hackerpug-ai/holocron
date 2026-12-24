/**
 * DOOR-019 — the door serves `list_documents` from D1 with the creation writer.
 *
 * Everything here is real, exactly as `door-documents.test.ts` and
 * `door-search.test.ts` run: `createLocalArchive()` migrates a run-scoped local
 * D1, `holo clients issue --local` writes the two client rows through the real
 * operator CLI, `startDoor()` boots the package's Worker with the real
 * `wrangler dev` on that same state directory, the three documents are saved
 * one at a time through the door's own `store_document` 5 ms apart, and every
 * list call goes over Streamable HTTP through the official MCP SDK client as
 * `list-reader`, a key holding `archive:read` alone. The proof reads only
 * through `list_documents` — no D1 query answers anything here; `totalCount`
 * 3 on an archive this test just seeded through the door is the world check.
 *
 * The proof (AC-1), in the order the acceptance criteria name the cases:
 *
 * 1. pages — `limit` 2 holds `List C` then `List B` (newest first), each row
 *    keyed `id` with the creation writer and the keys the pre-split sample
 *    (`tests/harness/pre-split/samples/list_documents.json`) shows, with
 *    `totalCount` 3, `hasMore` true, a non-empty `nextCursor` and the four
 *    facet arrays; the returned `nextCursor` pages to `List A` alone, with
 *    `nextCursor` null and `totalCount` still 3.
 * 2. filters — `isPublic` false answers all three rows; `isPublic` true
 *    answers zero rows and `totalCount` 0 while `facets.status` stays the
 *    archive-wide vocabulary the unfiltered page reported.
 * 3. refusals — the unknown filter key `tag` is refused by name (never
 *    silently stripped), and the malformed cursor `not-a-cursor` is answered
 *    with the one fixed text that names no caller input and no database
 *    internals.
 *
 * The `tools/list` proof asserts the `list_documents` `inputSchema` and
 * description deep-equal the committed pre-split capture
 * (`tests/harness/pre-split/tools.json`, resolved from this file's own
 * location) with just the writer additions, and that the row is a read (`readOnlyHint` true).
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Client } from '@modelcontextprotocol/sdk/client/index.js';
import type { CallToolRequest } from '@modelcontextprotocol/sdk/types.js';
import { describe, expect, it } from 'vitest';
import { connectClient, createLocalArchive, startDoor } from '../harness/door-harness';
import { holo } from '../harness/holo-cli';

/** A Worker boot, two CLI issues, three saves and eight list calls per case. */
const CASE_TIMEOUT_MS = 240_000;

/** The gap the fixture demands between two saves, so `created_at` orders them. */
const SAVE_GAP_MS = 5;

/** This test file's own directory, the anchor the capture paths resolve from. */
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

/**
 * The row-key oracle: the captured pre-split `list_documents` answer. Its
 * first document's keys plus writer are the exact key set every row must carry.
 */
const SAMPLE_LIST_ANSWER = JSON.parse(
  readFileSync(
    path.join(HERE, '..', 'harness', 'pre-split', 'samples', 'list_documents.json'),
    'utf8'
  )
) as { structuredContent?: { documents?: readonly Record<string, unknown>[] } };

/** The row keys the capture sample shows, sorted. */
const SAMPLE_ROW_KEYS = Object.keys(
  SAMPLE_LIST_ANSWER.structuredContent?.documents?.[0] ?? {}
).sort();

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

/** The `documents` array of one list answer, or a named failure. */
function documentsOf(content: Record<string, unknown>): readonly Record<string, unknown>[] {
  const documents = content.documents;
  expect(Array.isArray(documents), 'the answer carries a documents array').toBe(true);
  return documents as readonly Record<string, unknown>[];
}

/** The `facets` object of one list answer, or a named failure. */
function facetsOf(content: Record<string, unknown>): Record<string, unknown> {
  const facets = content.facets;
  expect(facets && typeof facets === 'object', 'the answer carries facets').toBe(true);
  return facets as Record<string, unknown>;
}

/** The text items of one tool result, as the SDK answered them. */
function itemsOf(result: unknown): readonly { readonly type?: string; readonly text?: string }[] {
  return answerOf(result).content ?? [];
}

/** The text of one tool result's text items, concatenated. */
function textOf(result: unknown): string {
  return itemsOf(result)
    .map((item) => (item.type === 'text' ? (item.text ?? '') : ''))
    .join('');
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
 * The same one-retry rule DOOR-010 and DOOR-011 landed: a reset means the
 * server never received the request — `door.logs()` at a reproduction shows no
 * request line for the failed call — so the retry cannot double-apply a write.
 * A business failure is an `isError` result, never an exception, so it is
 * never retried here. The same client retries: the SDK opens a fresh socket
 * per fetch.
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

/** Waits `ms` milliseconds, so two saves land with distinct `created_at` texts. */
const delay = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

describe('DOOR-019 — list_documents served from D1', () => {
  it(
    'DOOR-019-NEWEST-FIRST-PAGES pages the archive newest first with a true total, facets and strict filters',
    async () => {
      // The oracle cannot rot silently: the capture sample must still carry
      // the keys the cockpit's mapper reads before this proof keys off it.
      expect(
        SAMPLE_ROW_KEYS,
        'the capture sample carries the cockpit keys this proof keys off'
      ).toEqual(expect.arrayContaining(['id', 'title', 'status', 'isPublic', 'createdAt']));

      const archive = await createLocalArchive();
      let door: Awaited<ReturnType<typeof startDoor>> | undefined;
      try {
        const listAgent = issueClient(
          archive.persistTo,
          'list-agent',
          'archive:read,archive:write'
        );
        const listReader = issueClient(archive.persistTo, 'list-reader', 'archive:read');

        door = await startDoor({ persistTo: archive.persistTo });
        const agent = await connectClient(door.url, listAgent);
        const reader = await connectClient(door.url, listReader);
        try {
          // 0. Keep the captured filters and description, adding only writer.
          const listed = await client_listTools(reader);
          console.log(`[DOOR-019] tools/list -> ${JSON.stringify(listed.tools)}`);
          const listedTool = listed.tools.find((tool) => tool.name === 'list_documents');
          expect(listedTool, 'tools/list names list_documents').toBeDefined();
          const listSchema = schemaOf(listed.tools, 'list_documents');
          const captured = preSplitTool('list_documents');
          const expectedInput = structuredClone(captured.inputSchema);
          const { filters } = expectedInput.properties as {
            filters: { properties: Record<string, unknown> };
          };
          filters.properties.writer = { type: 'string', minLength: 1 };
          expect(listSchema).toEqual(expectedInput);
          const expectedOutput = structuredClone(captured.outputSchema) as {
            properties: { facets: { properties: Record<string, unknown> } };
          };
          expectedOutput.properties.facets.properties.writer = {
            type: 'array',
            items: { type: 'string' },
          };
          expect(listedTool?.outputSchema?.properties?.facets).toEqual(
            expectedOutput.properties.facets
          );
          expect(listedTool?.description).toBe(
            captured.description
              .replace('isPublic}', 'isPublic, writer}')
              .replace('researchType/status', 'researchType/status/writer')
          );
          expect(listedTool?.annotations?.readOnlyHint, 'list_documents is a read').toBe(true);

          // 1. The world: three saves through the door as list-agent, 5 ms
          //    apart, so created_at orders them. No SQL insert anywhere.
          for (const title of ['List A', 'List B', 'List C']) {
            const saved = await callToolWithRetry(agent, {
              name: 'store_document',
              arguments: { title, content: `The ${title} body, saved for the list proof.` },
            });
            console.log(`[DOOR-019] store_document ${title} -> ${JSON.stringify(saved)}`);
            expect(saved.isError, `the ${title} save is not an error`).not.toBe(true);
            await delay(SAVE_GAP_MS);
          }

          // 2. Case 1 — page 1 as the read-only key: newest first, true total,
          //    facets, a cursor.
          const page1 = await callToolWithRetry(reader, {
            name: 'list_documents',
            arguments: { limit: 2 },
          });
          console.log(`[DOOR-019] page 1 -> ${JSON.stringify(page1)}`);
          expect(page1.isError, 'page 1 is not an error').not.toBe(true);
          const content1 = structuredContentOf(page1);
          const rows1 = documentsOf(content1);
          expect(rows1, 'page 1 holds two rows').toHaveLength(2);
          expect(
            rows1.map((row) => row.title),
            'page 1 holds List C then List B, newest first'
          ).toEqual(['List C', 'List B']);
          for (const row of rows1) {
            expect(Object.hasOwn(row, 'id'), 'each row is keyed id').toBe(true);
            expect(Object.hasOwn(row, 'documentId'), 'no row is keyed documentId').toBe(false);
            expect(typeof row.title, 'each row carries a title string').toBe('string');
            expect(typeof row.status, 'each row carries a status string').toBe('string');
            expect(row.isPublic, 'each saved row is not public').toBe(false);
            expect(typeof row.createdAt, 'each row carries a createdAt string').toBe('string');
            expect(
              Object.keys(row).sort(),
              'each row carries the captured keys plus writer'
            ).toEqual([...SAMPLE_ROW_KEYS, 'writer'].sort());
            expect(row.writer).toBe('list-agent');
          }
          expect(content1.totalCount, 'the total is the whole archive, not the page').toBe(3);
          expect(content1.hasMore, 'page 1 says more rows follow').toBe(true);
          expect(typeof content1.nextCursor, 'the cursor is a string when hasMore is true').toBe(
            'string'
          );
          expect((content1.nextCursor as string).length, 'the cursor is non-empty').toBeGreaterThan(
            0
          );
          const facets1 = facetsOf(content1);
          expect(Array.isArray(facets1.category), 'facets carry category').toBe(true);
          expect(Array.isArray(facets1.researchType), 'facets carry researchType').toBe(true);
          expect(Array.isArray(facets1.status), 'facets carry status').toBe(true);
          expect(
            facets1.status,
            'the archive-wide status vocabulary is the one saved value'
          ).toEqual(['draft']);

          // 3. Page 2 through the returned cursor: the last row, done.
          const page2 = await callToolWithRetry(reader, {
            name: 'list_documents',
            arguments: { limit: 2, cursor: content1.nextCursor },
          });
          console.log(`[DOOR-019] page 2 -> ${JSON.stringify(page2)}`);
          expect(page2.isError, 'page 2 is not an error').not.toBe(true);
          const content2 = structuredContentOf(page2);
          const rows2 = documentsOf(content2);
          expect(rows2, 'page 2 holds exactly one row').toHaveLength(1);
          expect(rows2[0]?.title, 'page 2 holds List A').toBe('List A');
          expect(content2.totalCount, 'the total under the same filters on page 2').toBe(3);
          expect(content2.hasMore, 'page 2 says the walk is done').toBe(false);
          expect(content2.nextCursor, 'the cursor is null when hasMore is false').toBeNull();

          // 4. Case 2 — the isPublic filters against an all-private archive.
          const priv = await callToolWithRetry(reader, {
            name: 'list_documents',
            arguments: { filters: { isPublic: false } },
          });
          console.log(`[DOOR-019] isPublic false -> ${JSON.stringify(priv)}`);
          expect(priv.isError, 'the isPublic false page is not an error').not.toBe(true);
          const privContent = structuredContentOf(priv);
          expect(documentsOf(privContent), 'the false filter answers all three rows').toHaveLength(
            3
          );
          expect(privContent.totalCount, 'the false filter counts all three').toBe(3);

          const pub = await callToolWithRetry(reader, {
            name: 'list_documents',
            arguments: { filters: { isPublic: true } },
          });
          console.log(`[DOOR-019] isPublic true -> ${JSON.stringify(pub)}`);
          expect(pub.isError, 'the isPublic true page is not an error').not.toBe(true);
          const pubContent = structuredContentOf(pub);
          expect(documentsOf(pubContent), 'the true filter answers no rows').toHaveLength(0);
          expect(pubContent.totalCount, 'the true filter counts none').toBe(0);
          expect(
            facetsOf(pubContent).status,
            'the empty page still carries the archive-wide status facets'
          ).toEqual(facets1.status);

          // 5. Case 3 — the strict filters refuse an unknown key by name, and
          //    a malformed cursor takes the one fixed refusal.
          const tagRefused = await callToolWithRetry(reader, {
            name: 'list_documents',
            arguments: { filters: { tag: 'x' } },
          });
          console.log(
            `[DOOR-019] unknown filter key refusal -> ${JSON.stringify({
              isError: answerOf(tagRefused).isError,
              text: textOf(tagRefused),
            })}`
          );
          expect(tagRefused.isError, 'the unknown filter key is an error').toBe(true);
          expect(tagRefused.structuredContent, 'the refusal carries no page').toBeUndefined();
          expect(textOf(tagRefused), 'the refusal names the unknown key').toContain('tag');

          const badCursor = await callToolWithRetry(reader, {
            name: 'list_documents',
            arguments: { cursor: 'not-a-cursor' },
          });
          console.log(
            `[DOOR-019] bad cursor refusal -> ${JSON.stringify({
              isError: answerOf(badCursor).isError,
              text: textOf(badCursor),
            })}`
          );
          expect(badCursor.isError, 'the malformed cursor is an error').toBe(true);
          expect(badCursor.structuredContent, 'the refusal carries no page').toBeUndefined();
          const refusalText = textOf(badCursor);
          expect(refusalText.length, 'the refusal text is not empty').toBeGreaterThan(0);
          expect(refusalText, 'the refusal is the one fixed text').toContain(
            'INVALID_ARGUMENT: cursor is not a list_documents cursor'
          );
          expect(refusalText, 'the refusal never echoes the caller cursor').not.toContain(
            'not-a-cursor'
          );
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

/** One `listTools` call, wrapped in the same transport-retry rule as callTool. */
async function client_listTools(client: Client): Promise<Awaited<ReturnType<Client['listTools']>>> {
  try {
    return await client.listTools();
  } catch (err) {
    const causeCode = (err as { cause?: { code?: string } }).cause?.code;
    const message = err instanceof Error ? err.message : '';
    const transportLevel =
      message === 'fetch failed' ||
      causeCode === 'ECONNRESET' ||
      causeCode === 'ECONNREFUSED' ||
      /socket hang up/i.test(message);
    if (!transportLevel) throw err;
    return await client.listTools();
  }
}
