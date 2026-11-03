/**
 * DOOR-014 — two deliveries carrying the same figure bytes both land.
 *
 * `file_objects.content_hash` is UNIQUE and `document_assets` is the
 * (document_id, file_object_id) join, so the schema is content-addressed: one
 * object row may back many documents. The commit used to insert a NEW
 * `file_objects` row per delivery, so a second delivery of the same 1x1 PNG
 * aborted the whole single batch with
 * `SQLITE_CONSTRAINT_UNIQUE: file_objects.content_hash` and answered
 * `SAVE_FAILED`. An operator delivering two reports that share an image could
 * not deliver the second one.
 *
 * Everything here is real: `createLocalArchive()` migrates a run-scoped local
 * D1 (0001 and 0002), `holo clients issue --local` writes the client row
 * through the real operator CLI, `startDoor()` boots the package's Worker with
 * the real `wrangler dev` on that same state directory, and every tool call
 * goes over Streamable HTTP through the official MCP SDK client. D1 is read
 * only through SELECT-only `d1Rows()`.
 *
 * The negative control this proof refutes: reverting the archived-object reuse
 * in `contentCommitStatements` / `researchDeliver` makes the SECOND delivery of
 * this file fail with `SAVE_FAILED` naming `file_objects.content_hash`, so the
 * second assertion below is the pin.
 */

import { createHash } from 'node:crypto';
import type { Client } from '@modelcontextprotocol/sdk/client/index.js';
import type { CallToolRequest } from '@modelcontextprotocol/sdk/types.js';
import { describe, expect, it } from 'vitest';
import { connectClient, createLocalArchive, r2Object, startDoor } from '../harness/door-harness';
import { d1Rows, holo } from '../harness/holo-cli';

/** Two CLI issues, one door boot and two deliveries on one archive. */
const CASE_TIMEOUT_MS = 180_000;

/** The 70-byte 1x1 PNG of gate step 15, sent as `dataBase64` to BOTH deliveries. */
const DOT_PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

/** The two delivery ids: different ids, identical figure bytes. */
const FIRST_DELIVERY_ID = 'dlv-dup-1';
const SECOND_DELIVERY_ID = 'dlv-dup-2';

/** A UUID guard: never interpolate an unchecked id into a SELECT. */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** One wrapped `callTool` answer, as this file reads it. */
type Answer = {
  readonly content?: readonly { readonly type?: string; readonly text?: string }[];
  readonly structuredContent?: Record<string, unknown>;
  readonly isError?: boolean;
};

/** Reads a `callTool` return as its answer shape. */
function answerOf(result: unknown): Answer {
  return result as Answer;
}

/** The joined text of one tool result's text items. */
function textOf(result: unknown): string {
  return (answerOf(result).content ?? [])
    .map((item) => (item.type === 'text' ? (item.text ?? '') : ''))
    .join('');
}

/**
 * One `callTool`, retried once on a connection-level failure: a reset means the
 * server never received the request, so the retry cannot double-apply a write.
 */
async function callToolWithRetry(
  client: Client,
  params: CallToolRequest['params']
): Promise<ReturnType<Client['callTool']>> {
  try {
    return await client.callTool(params);
  } catch (error) {
    const causeCode = (error as { cause?: { code?: string } }).cause?.code;
    const message = error instanceof Error ? error.message : '';
    const transportLevel =
      message === 'fetch failed' ||
      causeCode === 'ECONNRESET' ||
      causeCode === 'ECONNREFUSED' ||
      causeCode === 'ECONNABORTED' ||
      causeCode === 'ETIMEDOUT' ||
      /socket hang up/i.test(message);
    if (!transportLevel) throw error;
    return await client.callTool(params);
  }
}

/** The one `secret:` line `holo clients issue` prints. */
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

/** One delivery carrying the shared figure and a title unique to its id. */
function deliveryBody(deliveryId: string): Record<string, unknown> {
  return {
    deliveryId,
    localRunId: `${deliveryId}-run1`,
    document: {
      title: `Duplicate-figure report ${deliveryId}`,
      content: `One 1x1 PNG is attached to both reports. Marker ${deliveryId}.`,
    },
    sources: [{ url: 'https://example.com/sorrel', title: 'Sorrel line history' }],
    figures: [{ filename: 'dot.png', contentType: 'image/png', dataBase64: DOT_PNG_BASE64 }],
  };
}

describe('DOOR-014 — the same figure bytes may back two delivered documents', () => {
  it(
    'DOOR-014-DUPLICATE-FIGURE delivers twice with one shared file_objects row and two joins',
    async () => {
      const archive = await createLocalArchive();
      const door = await startDoor({ persistTo: archive.persistTo });
      try {
        const secret = issueClient(
          archive.persistTo,
          'dup-writer',
          'archive:read,research:operate'
        );
        const client = await connectClient(door.url, secret);

        // 1. The first delivery archives the figure: one object row, one join.
        const first = await callToolWithRetry(client, {
          name: 'research_deliver',
          arguments: deliveryBody(FIRST_DELIVERY_ID),
        });
        expect(answerOf(first).isError, `first delivery refused: ${textOf(first)}`).not.toBe(true);
        const firstAnswer = answerOf(first).structuredContent ?? {};
        expect(firstAnswer.status, 'the first delivery is delivered').toBe('delivered');
        const firstDocumentId = String(firstAnswer.documentId);
        expect(firstDocumentId, 'the first documentId is a UUID').toMatch(UUID);

        // 2. The second delivery repeats the SAME figure bytes under a new id.
        //    Before the fix this answered SAVE_FAILED naming
        //    `file_objects.content_hash`; that is the pin.
        const second = await callToolWithRetry(client, {
          name: 'research_deliver',
          arguments: deliveryBody(SECOND_DELIVERY_ID),
        });
        expect(
          answerOf(second).isError,
          `second delivery of the same figure bytes refused: ${textOf(second)}`
        ).not.toBe(true);
        const secondAnswer = answerOf(second).structuredContent ?? {};
        expect(secondAnswer.status, 'the second delivery is delivered').toBe('delivered');
        const secondDocumentId = String(secondAnswer.documentId);
        expect(secondDocumentId, 'the second documentId is a UUID').toMatch(UUID);
        expect(secondDocumentId, 'the two deliveries are two documents').not.toBe(firstDocumentId);

        // 3. Content addressing held: one object row for the shared bytes.
        const objectRows = d1Rows(
          archive.persistTo,
          'SELECT id, content_hash, r2_key FROM file_objects'
        );
        expect(objectRows, 'exactly one archived object row').toHaveLength(1);
        const objectId = String(objectRows[0]?.id ?? '');
        const contentHash = String(objectRows[0]?.content_hash ?? '');
        const retainedKey = String(objectRows[0]?.r2_key ?? '');
        expect(objectId, 'the archived object id is a UUID').toMatch(UUID);
        expect(retainedKey, 'the retained key is the first delivery staged copy').toBe(
          `deliveries/${firstDocumentId}/0-dot.png`
        );

        // 4. Both documents join that one row.
        const joins = d1Rows(
          archive.persistTo,
          `SELECT document_id FROM document_assets WHERE file_object_id = '${objectId}'`
        );
        expect(joins, 'one join row per delivered document').toHaveLength(2);
        expect(joins.map((row) => String(row.document_id)).sort()).toEqual(
          [firstDocumentId, secondDocumentId].sort()
        );

        // 5. The retained object still holds the shared bytes, and the second
        //    delivery left no duplicate copy behind. Removing the post-commit
        //    cleanup, or deleting the retained object instead of the duplicate,
        //    fails one of these.
        const retained = await r2Object(archive.persistTo, retainedKey);
        expect(retained.found, `the retained object ${retainedKey} exists`).toBe(true);
        expect(
          createHash('sha256').update(retained.bytes).digest('hex'),
          'the retained bytes are the shared figure'
        ).toBe(contentHash);
        const duplicate = await r2Object(
          archive.persistTo,
          `deliveries/${secondDocumentId}/0-dot.png`
        );
        expect(duplicate.found, 'the second delivery staged copy was removed').toBe(false);

        // 6. Both documents are readable by the delivering writer.
        for (const documentId of [firstDocumentId, secondDocumentId]) {
          const read = await callToolWithRetry(client, {
            name: 'get_document',
            arguments: { documentId },
          });
          const readAnswer = answerOf(read).structuredContent ?? {};
          expect(readAnswer.documentId, 'the read returns the delivered document').toBe(documentId);
          expect(String(readAnswer.writer), 'the delivering client is the writer').toBe(
            'dup-writer'
          );
        }
      } finally {
        await door.stop();
        archive.dispose();
      }
    },
    CASE_TIMEOUT_MS
  );
});
