/**
 * DOOR-010 — the door serves `store_document` and `get_document` from D1.
 *
 * Everything here is real: `createLocalArchive()` migrates a run-scoped local
 * D1, `holo clients issue --local` writes the two client rows through the real
 * operator CLI, `startDoor()` boots the package's Worker with the real
 * `wrangler dev` on that same state directory, and every tool call goes over
 * Streamable HTTP through the official MCP SDK client. D1 is read only through
 * `d1Rows()` with a `SELECT`; every write goes through the door.
 *
 * The three proofs, in the order the acceptance criteria name them:
 *
 * 1. AC-1 — a document saved through the door is read back in the pre-split
 *    shape with all 13 cockpit keys plus the creation `writer`, while D1 holds
 *    its passages, their FTS rows and exactly one pending `embedding_jobs` row.
 * 2. AC-2 — an unknown id answers the bare `null` text with no
 *    `structuredContent` and no `isError`, while a known id still answers
 *    `structuredContent`.
 * 3. AC-3 — a save one byte over the cap in `limits.ts` is refused by the door
 *    with `PAYLOAD_TOO_LARGE` naming that cap, and stores nothing.
 *
 * The `tools/list` proof asserts the door's two `inputSchema` objects deep-equal
 * the committed pre-split capture DOOR-001 recorded from the device before the
 * split (`tests/harness/pre-split/tools.json`, resolved from this file's own
 * location), so any schema the door ever serves that drifts from the capture
 * fails this file. The assertions below additionally name the shapes the
 * capture carries (title + content required strings, optional metadata object;
 * documentId required) and the annotations the catalog must carry.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Client } from '@modelcontextprotocol/sdk/client/index.js';
import type { CallToolRequest } from '@modelcontextprotocol/sdk/types.js';
import { describe, expect, it } from 'vitest';
import { MAX_ROW_BYTES } from '../../src/door/limits';
import { connectClient, createLocalArchive, startDoor } from '../harness/door-harness';
import { d1Rows, holo } from '../harness/holo-cli';

/** A Worker boot, two CLI issues and a handful of tools/calls per case. */
const CASE_TIMEOUT_MS = 240_000;

/** The sentence AC-1 saves and reads back verbatim. */
const CAPE_SORREL = 'The heliograph relay at Cape Sorrel flashed its last message in 1911.';

/** An id that names no document. */
const UNKNOWN_DOCUMENT_ID = '00000000-0000-4000-8000-000000000000';

/** This test file's own directory, the anchor the capture path resolves from. */
const HERE = path.dirname(fileURLToPath(import.meta.url));

/** One entry of the committed pre-split capture DOOR-001 recorded. */
type PreSplitTool = {
  readonly name: string;
  readonly description: string;
  readonly inputSchema: Record<string, unknown>;
  readonly outputSchema: unknown;
};

/** The schema oracle: 49 pre-split tools the device served, read once at load. */
const PRE_SPLIT_TOOLS = JSON.parse(
  readFileSync(path.join(HERE, '..', 'harness', 'pre-split', 'tools.json'), 'utf8')
) as readonly PreSplitTool[];

/** The thirteen keys the cockpit's mapper reads from `get_document`. */
const COCKPIT_KEYS = [
  'documentId',
  'title',
  'content',
  'status',
  'isPublic',
  'createdAt',
  'category',
  'researchType',
  'shareToken',
  'shareUrl',
  'date',
  'publishedAt',
  'updatedAt',
] as const;

/** A 4-character id guard: never interpolate an unchecked value into a SELECT. */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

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
 * The retry is safe because a reset means the server never received the
 * request — `door.logs()` at a reproduction shows no request line for the
 * failed call — so the retry cannot double-apply a write. A business failure
 * is an `isError` result, never an exception, so it is never retried here. The
 * same client retries: the SDK opens a fresh socket per fetch.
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

describe('DOOR-010 — documents served from D1', () => {
  it(
    'DOOR-010-SAVE-READ-WRITER saves a document and reads it back in the pre-split shape with its creation writer',
    async () => {
      const archive = await createLocalArchive();
      let door: Awaited<ReturnType<typeof startDoor>> | undefined;
      try {
        const docAgent = issueClient(
          archive.persistTo,
          'doc-agent',
          'archive:read,archive:write,share:manage,research:request'
        );
        const docAgentTwo = issueClient(
          archive.persistTo,
          'doc-agent-2',
          'archive:read,archive:write'
        );

        door = await startDoor({ persistTo: archive.persistTo });
        const client = await connectClient(door.url, docAgent);
        const secondClient = await connectClient(door.url, docAgentTwo);
        try {
          // 1. tools/list names both tools and carries the catalog's annotations.
          const listed = await client.listTools();
          console.log(`[DOOR-010] tools/list -> ${JSON.stringify(listed.tools)}`);
          const names = listed.tools.map((tool) => tool.name);
          expect(names, 'tools/list names store_document').toContain('store_document');
          expect(names, 'tools/list names get_document').toContain('get_document');

          const storeSchema = schemaOf(listed.tools, 'store_document');
          expect(storeSchema.type, 'store_document inputSchema is an object').toBe('object');
          expect(storeSchema.required, 'title and content are required').toEqual([
            'title',
            'content',
          ]);
          const storeProperties = storeSchema.properties as Record<string, Record<string, unknown>>;
          expect(Object.keys(storeProperties).sort()).toEqual(['content', 'metadata', 'title']);
          expect(storeProperties.title?.type, 'title is a string').toBe('string');
          expect(storeProperties.title?.minLength, 'title is not empty').toBe(1);
          expect(storeProperties.content?.type, 'content is a string').toBe('string');
          expect(storeProperties.content?.minLength, 'content is not empty').toBe(1);
          expect(storeProperties.metadata?.type, 'metadata is an optional object').toBe('object');

          const getSchema = schemaOf(listed.tools, 'get_document');
          expect(getSchema.type, 'get_document inputSchema is an object').toBe('object');
          expect(getSchema.required, 'documentId is required').toEqual(['documentId']);
          const getProperties = getSchema.properties as Record<string, Record<string, unknown>>;
          expect(Object.keys(getProperties)).toEqual(['documentId']);
          expect(getProperties.documentId?.type, 'documentId is a string').toBe('string');
          expect(getProperties.documentId?.minLength, 'documentId is not empty').toBe(1);

          // The committed capture is the oracle: the door serves exactly what
          // the device served before the split, or this file fails.
          expect(
            storeSchema,
            'store_document inputSchema deep-equals the pre-split capture'
          ).toEqual(preSplitTool('store_document').inputSchema);
          expect(getSchema, 'get_document inputSchema deep-equals the pre-split capture').toEqual(
            preSplitTool('get_document').inputSchema
          );

          const storeAnnotations = listed.tools.find(
            (tool) => tool.name === 'store_document'
          )?.annotations;
          const getAnnotations = listed.tools.find(
            (tool) => tool.name === 'get_document'
          )?.annotations;
          expect(storeAnnotations?.readOnlyHint, 'store_document is a write').toBe(false);
          expect(getAnnotations?.readOnlyHint, 'get_document is a read').toBe(true);

          // 2. Save through the door as doc-agent.
          const saved = await callToolWithRetry(client, {
            name: 'store_document',
            arguments: { title: 'Heliograph relay', content: CAPE_SORREL },
          });
          console.log(`[DOOR-010] store_document -> ${JSON.stringify(saved)}`);
          expect(saved.isError, 'the save is not an error').not.toBe(true);
          const savedContent = structuredContentOf(saved);
          const documentId = savedContent.documentId;
          expect(typeof documentId, 'the save answers a documentId').toBe('string');
          expect(savedContent.title, 'the save answers the title').toBe('Heliograph relay');
          expect(savedContent.embeddingStatus, 'the save answers pending embedding intent').toBe(
            'pending'
          );
          if (typeof documentId !== 'string' || !UUID.test(documentId)) {
            throw new Error(`store_document returned a non-uuid documentId: ${String(documentId)}`);
          }

          // 3. Read it back: all thirteen cockpit keys, plus the creation writer.
          const read = await callToolWithRetry(client, {
            name: 'get_document',
            arguments: { documentId },
          });
          console.log(`[DOOR-010] get_document -> ${JSON.stringify(read)}`);
          expect(read.isError, 'the read is not an error').not.toBe(true);
          const readContent = structuredContentOf(read);
          for (const key of COCKPIT_KEYS) {
            expect(Object.hasOwn(readContent, key), `the read carries ${key}`).toBe(true);
          }
          expect(readContent.documentId, 'the read names the saved document').toBe(documentId);
          expect(readContent.title, 'the read carries the title').toBe('Heliograph relay');
          expect(readContent.content, 'the read carries the saved sentence').toBe(CAPE_SORREL);
          expect(typeof readContent.status, 'status is a string').toBe('string');
          expect(readContent.isPublic, 'a fresh save is not public').toBe(false);
          expect(typeof readContent.createdAt, 'createdAt is a string').toBe('string');
          for (const key of [
            'category',
            'researchType',
            'shareToken',
            'shareUrl',
            'date',
            'publishedAt',
            'updatedAt',
          ] as const) {
            const value = readContent[key];
            expect(value === null || typeof value === 'string', `${key} is a string or null`).toBe(
              true
            );
          }
          expect(readContent.shareToken, 'a fresh save has no share token').toBeNull();
          expect(readContent.shareUrl, 'a fresh save has no share url').toBeNull();
          expect(readContent.writer, 'the read names its creation writer').toBe('doc-agent');

          // 4. D1 holds the passages, their FTS rows and exactly one pending job.
          const passages = d1Rows(
            archive.persistTo,
            `SELECT count(*) AS n FROM passages WHERE document_id = '${documentId}'`
          );
          console.log(`[DOOR-010] passages -> ${JSON.stringify(passages)}`);
          expect(
            Number(passages[0]?.n),
            'the save writes at least one passage row'
          ).toBeGreaterThanOrEqual(1);

          const fts = d1Rows(archive.persistTo, 'SELECT count(*) AS n FROM passages_fts');
          console.log(`[DOOR-010] passages_fts -> ${JSON.stringify(fts)}`);
          expect(Number(fts[0]?.n), 'the passages land in the FTS index').toBeGreaterThanOrEqual(1);

          const jobs = d1Rows(
            archive.persistTo,
            `SELECT status, count(*) AS n FROM embedding_jobs WHERE documentId = '${documentId}' GROUP BY status`
          );
          console.log(`[DOOR-010] embedding_jobs -> ${JSON.stringify(jobs)}`);
          expect(jobs, 'exactly one embedding_jobs row').toHaveLength(1);
          expect(jobs[0]?.status, 'the embedding job is pending').toBe('pending');
          expect(Number(jobs[0]?.n), 'exactly one pending embedding job').toBe(1);

          const writerRows = d1Rows(
            archive.persistTo,
            `SELECT writer_client_id FROM documents WHERE id = '${documentId}'`
          );
          const clientIds = d1Rows(archive.persistTo, 'SELECT name, clientId FROM client_keys');
          const docAgentId = clientIds.find((row) => row.name === 'doc-agent')?.clientId;
          expect(
            writerRows[0]?.writer_client_id,
            'writer_client_id is the authenticated client'
          ).toBe(docAgentId);

          // 5. A second client saves while passing a spoofed writer in metadata.
          const second = await callToolWithRetry(secondClient, {
            name: 'store_document',
            arguments: {
              title: 'Second writer',
              content: 'Signal lamps replaced the heliograph.',
              metadata: { writer: 'doc-agent', writer_client_id: 'spoofed' },
            },
          });
          console.log(`[DOOR-010] second store_document -> ${JSON.stringify(second)}`);
          expect(second.isError, 'the second save is not an error').not.toBe(true);
          const secondId = structuredContentOf(second).documentId;
          if (typeof secondId !== 'string' || !UUID.test(secondId)) {
            throw new Error(`second store_document returned a non-uuid id: ${String(secondId)}`);
          }

          const readSecond = await callToolWithRetry(client, {
            name: 'get_document',
            arguments: { documentId: secondId },
          });
          console.log(`[DOOR-010] read second -> ${JSON.stringify(readSecond)}`);
          const secondContent = structuredContentOf(readSecond);
          expect(
            secondContent.writer,
            'the second document names the client that made the call'
          ).toBe('doc-agent-2');

          const readFirst = await callToolWithRetry(client, {
            name: 'get_document',
            arguments: { documentId },
          });
          expect(
            structuredContentOf(readFirst).writer,
            'the first document still names doc-agent'
          ).toBe('doc-agent');

          const secondWriter = d1Rows(
            archive.persistTo,
            `SELECT writer_client_id FROM documents WHERE id = '${secondId}'`
          );
          const docAgentTwoId = clientIds.find((row) => row.name === 'doc-agent-2')?.clientId;
          expect(
            secondWriter[0]?.writer_client_id,
            'the second row ignores the spoofed writer and stores the authenticated client'
          ).toBe(docAgentTwoId);
        } finally {
          await client.close();
          await secondClient.close();
        }
      } finally {
        await door?.stop();
        archive.dispose();
      }
    },
    CASE_TIMEOUT_MS
  );

  it(
    'DOOR-010-MISS-SHAPE answers an unknown id with the bare null text and no structuredContent',
    async () => {
      const archive = await createLocalArchive();
      let door: Awaited<ReturnType<typeof startDoor>> | undefined;
      try {
        const docAgent = issueClient(
          archive.persistTo,
          'doc-agent',
          'archive:read,archive:write,share:manage,research:request'
        );
        issueClient(archive.persistTo, 'doc-agent-2', 'archive:read,archive:write');

        door = await startDoor({ persistTo: archive.persistTo });
        const client = await connectClient(door.url, docAgent);
        try {
          const miss = await callToolWithRetry(client, {
            name: 'get_document',
            arguments: { documentId: UNKNOWN_DOCUMENT_ID },
          });
          console.log(`[DOOR-010] miss -> ${JSON.stringify(miss)}`);
          expect(miss.isError, 'the miss is not an error').not.toBe(true);
          expect(miss.structuredContent, 'the miss has no structuredContent').toBeUndefined();
          const missItems = itemsOf(miss);
          expect(missItems, 'the miss has exactly one text item').toHaveLength(1);
          const only = missItems[0];
          expect(only?.type, 'the miss item is text').toBe('text');
          expect(only?.text, 'the miss text is the four characters null').toBe('null');
          expect(only?.text?.length, 'the miss text is four characters').toBe(4);

          const saved = await callToolWithRetry(client, {
            name: 'store_document',
            arguments: { title: 'Miss shape control', content: 'A saved control document.' },
          });
          const savedId = structuredContentOf(saved).documentId;
          if (typeof savedId !== 'string' || !UUID.test(savedId)) {
            throw new Error(`store_document returned a non-uuid id: ${String(savedId)}`);
          }

          const hit = await callToolWithRetry(client, {
            name: 'get_document',
            arguments: { documentId: savedId },
          });
          console.log(`[DOOR-010] hit -> ${JSON.stringify(hit)}`);
          expect(hit.isError, 'the hit is not an error').not.toBe(true);
          expect(
            structuredContentOf(hit).documentId,
            'the hit answers structuredContent with that documentId'
          ).toBe(savedId);
        } finally {
          await client.close();
        }
      } finally {
        await door?.stop();
        archive.dispose();
      }
    },
    CASE_TIMEOUT_MS
  );

  it(
    'DOOR-010-TOO-LARGE refuses an oversize save by name and stores nothing',
    async () => {
      const archive = await createLocalArchive();
      let door: Awaited<ReturnType<typeof startDoor>> | undefined;
      try {
        const docAgent = issueClient(
          archive.persistTo,
          'doc-agent',
          'archive:read,archive:write,share:manage,research:request'
        );
        issueClient(archive.persistTo, 'doc-agent-2', 'archive:read,archive:write');

        door = await startDoor({ persistTo: archive.persistTo });
        const client = await connectClient(door.url, docAgent);
        try {
          const oversize = 'x'.repeat(MAX_ROW_BYTES + 1);
          const refused = await callToolWithRetry(client, {
            name: 'store_document',
            arguments: { title: 'Oversize', content: oversize },
          });
          console.log(
            `[DOOR-010] oversize refusal -> ${JSON.stringify({ ...refused, content: textOf(refused).slice(0, 400) })}`
          );
          expect(refused.isError, 'the oversize save is an error').toBe(true);
          expect(
            refused.structuredContent,
            'the oversize save carries no documentId'
          ).toBeUndefined();
          const refusalText = textOf(refused);
          expect(refusalText, 'the refusal names PAYLOAD_TOO_LARGE').toContain('PAYLOAD_TOO_LARGE');
          expect(
            refusalText,
            'the refusal states the cap as the number limits.ts exports'
          ).toContain(String(MAX_ROW_BYTES));

          const small = await callToolWithRetry(client, {
            name: 'store_document',
            arguments: { title: 'Small', content: 'y'.repeat(1000) },
          });
          console.log(`[DOOR-010] small save -> ${JSON.stringify(small)}`);
          expect(small.isError, 'the small save is not an error').not.toBe(true);
          expect(
            typeof structuredContentOf(small).documentId,
            'the small save returns a documentId'
          ).toBe('string');

          const documents = d1Rows(archive.persistTo, 'SELECT count(*) AS n FROM documents');
          console.log(`[DOOR-010] documents -> ${JSON.stringify(documents)}`);
          expect(Number(documents[0]?.n), 'the refused call stored nothing').toBe(1);
        } finally {
          await client.close();
        }
      } finally {
        await door?.stop();
        archive.dispose();
      }
    },
    CASE_TIMEOUT_MS
  );
});
