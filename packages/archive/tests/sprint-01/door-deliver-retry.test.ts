/**
 * DOOR-015 — a repeated `deliveryId` answers the stored confirmation or the
 * conflict refusal, and never writes.
 *
 * Everything here is real, exactly as `door-deliver.test.ts` (DOOR-014)
 * established the lane: `createLocalArchive()` migrates a run-scoped local D1,
 * `holo clients issue --local` writes the client rows through the real
 * operator CLI, `startDoor()` boots the package's Worker with the real
 * `wrangler dev` on that same state directory, every tool call goes over
 * Streamable HTTP through the official MCP SDK client, D1 is read only
 * through SELECT-only `d1Rows()`, the figure bytes are read back from the
 * local R2 with `r2Object()`, and the object count is a read-only count of the
 * local R2 blob files. No mock, no stub, no skipped case, no SQL write.
 *
 * The world is the contract's `delivered_once` fixture: clients `rty-fulcrum`
 * (archive:read, research:operate) and `rty-reader` (archive:read), then ONE
 * `research_deliver` as `rty-fulcrum` with `deliveryId` `rty-d1`,
 * `localRunId` `rty-run1`, title `Gate delivered report`, content
 * `Signal lamps replaced the heliograph on the Sorrel line.`, one source and
 * the 70-byte figure `dot.png`. The fixture's three records — 1 `documents`
 * row, 1 `fulcrum_deliveries` row, 1 R2 object of 70 bytes — are asserted
 * BEFORE either case runs, which also calibrates the R2 blob counter against
 * the directory it reads.
 *
 * `DOOR-015-RETRY-OR-CONFLICT` then proves AC-1's two cases on that one world:
 *
 * 1. The IDENTICAL payload object sent again answers the same `documentId`
 *    and the same `deliveredAt` (compared as strings) with `status`
 *    `delivered`, and `documents` still holds exactly 1 row and R2 exactly
 *    1 object — the retry path is pure lookup, no second document, no second
 *    figure object.
 * 2. The same `deliveryId` with `document.content` changed to
 *    `A changed report body.` and `dot.png` replaced by different (still
 *    base64-decodable) bytes answers `isError` `true` with `code`
 *    `DELIVERY_ID_CONFLICT`; `get_document` as `rty-reader` still shows
 *    content starting `Signal lamps replaced` and never the changed body;
 *    the R2 object is still 70 bytes with the original SHA-256; and
 *    `documents` still holds exactly 1 row — the conflict wrote nothing.
 */

import { createHash } from 'node:crypto';
import { readdirSync } from 'node:fs';
import path from 'node:path';
import type { Client } from '@modelcontextprotocol/sdk/client/index.js';
import type { CallToolRequest } from '@modelcontextprotocol/sdk/types.js';
import { describe, expect, it } from 'vitest';
import { connectClient, createLocalArchive, r2Object, startDoor } from '../harness/door-harness';
import { d1Rows, holo } from '../harness/holo-cli';

/** One door, two CLI issues, two retry calls, and D1/R2 reads. */
const CASE_TIMEOUT_MS = 180_000;

/** The sentences the `delivered_once` fixture delivers and reads back. */
const DELIVERY_TITLE = 'Gate delivered report';
const DELIVERY_CONTENT = 'Signal lamps replaced the heliograph on the Sorrel line.';

/** The delivery ids and run id the fixture names. */
const DELIVERY_ID = 'rty-d1';
const LOCAL_RUN_ID = 'rty-run1';

/** The changed body case 2 sends on the used delivery id. */
const CHANGED_CONTENT = 'A changed report body.';

/** The one source row the fixture names. */
const SOURCE_URL = 'https://example.com/sorrel';
const SOURCE_TITLE = 'Sorrel line history';

/** The 70-byte 1x1 PNG of gate step 15, sent as `dataBase64`. */
const DOT_PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

/**
 * The case-2 figure: the same `dot.png` filename replaced by different bytes
 * that still decode as base64, so the call reaches the digest comparison and
 * is refused by it — not earlier by `INVALID_FIGURE`.
 */
const CHANGED_FIGURE_BASE64 = Buffer.from('door015-changed-figure-bytes').toString('base64');

/** The exact four keys a confirmation carries, no more. */
const CONFIRMATION_KEYS = ['deliveredAt', 'deliveryId', 'documentId', 'status'] as const;

/** A UUID guard: never interpolate an unchecked id into a SELECT. */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** An ISO-8601 UTC instant with milliseconds, the shape every door time carries. */
const ISO_8601 = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;

/**
 * The `delivered_once` delivery body, built ONCE and frozen: the identical
 * case-1 retry sends the very same object twice, so no rebuild can drift a
 * byte of it.
 */
const SEED_DELIVERY = Object.freeze({
  deliveryId: DELIVERY_ID,
  localRunId: LOCAL_RUN_ID,
  document: Object.freeze({ title: DELIVERY_TITLE, content: DELIVERY_CONTENT }),
  sources: Object.freeze([Object.freeze({ url: SOURCE_URL, title: SOURCE_TITLE })]),
  figures: Object.freeze([
    Object.freeze({
      filename: 'dot.png',
      contentType: 'image/png',
      dataBase64: DOT_PNG_BASE64,
    }),
  ]),
});

/** The case-2 body: same deliveryId, changed content, changed figure bytes. */
function changedDelivery(): Record<string, unknown> {
  return {
    ...SEED_DELIVERY,
    document: { title: DELIVERY_TITLE, content: CHANGED_CONTENT },
    figures: [{ filename: 'dot.png', contentType: 'image/png', dataBase64: CHANGED_FIGURE_BASE64 }],
  };
}

/**
 * Decodes the fixture PNG and returns its bytes. The proof asserts the decode
 * is exactly 70 bytes BEFORE sending it, so the byte count and digest compared
 * against R2 are the sent figure's own.
 */
function dotPngBytes(): Uint8Array {
  const bytes = Buffer.from(DOT_PNG_BASE64, 'base64');
  expect(bytes.byteLength, 'the fixture PNG decodes to 70 bytes').toBe(70);
  return new Uint8Array(bytes);
}

/** SHA-256 hex of bytes, the digest compared against the R2 object read back. */
function sha256Hex(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex');
}

/**
 * Counts the physical objects of the run's local R2 bucket.
 *
 * Miniflare persists local R2 as a content-addressed blob store under
 * `<persistTo>/v3/r2/<bucket>/blobs` (one file per object for distinct
 * content), so a directory with no blobs holds no objects. A missing directory
 * is a bucket that has never stored anything: also zero. The fixture
 * assertion below pins this counter at `1` after the seed delivery, which
 * proves it reads the right directory before either case relies on it.
 */
function localR2ObjectCount(persistTo: string): number {
  const blobsDir = path.join(persistTo, 'v3', 'r2', 'holocron-files', 'blobs');
  try {
    return readdirSync(blobsDir).length;
  } catch {
    return 0;
  }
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

/**
 * One `callTool`, retried once on a connection-level failure (the documented
 * lane pattern from `door-documents.test.ts`): a reset means the server never
 * received the request, so one retry cannot double-apply a write. A business
 * failure is an `isError` result, never an exception, so it is never retried.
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

/** The refusal envelope JSON a refusal's text item carries. */
type RefusalEnvelope = {
  readonly code?: unknown;
  readonly message?: unknown;
  readonly action?: unknown;
};

/** Parses the refusal envelope out of a refusal's text, or a named failure. */
function refusalOf(result: unknown): RefusalEnvelope {
  const text = textOf(result);
  expect(text.length, 'the refusal text is not empty').toBeGreaterThan(0);
  expect(answerOf(result).isError, 'the refusal carries isError true').toBe(true);
  expect(
    answerOf(result).structuredContent,
    'the refusal carries no structuredContent'
  ).toBeUndefined();
  return JSON.parse(text) as RefusalEnvelope;
}

describe('DOOR-015 — a repeated deliveryId answers the stored confirmation or the conflict refusal', () => {
  it(
    'DOOR-015-RETRY-OR-CONFLICT answers an identical retry with the first confirmation and a changed payload with DELIVERY_ID_CONFLICT, writing nothing',
    async () => {
      dotPngBytes();
      const sentDigest = sha256Hex(dotPngBytes());

      // ── The delivered_once fixture, through the real door and CLI ──
      const archive = await createLocalArchive();
      let door: Awaited<ReturnType<typeof startDoor>> | undefined;
      try {
        const fulcrumSecret = issueClient(
          archive.persistTo,
          'rty-fulcrum',
          'archive:read,research:operate'
        );
        const readerSecret = issueClient(archive.persistTo, 'rty-reader', 'archive:read');

        door = await startDoor({ persistTo: archive.persistTo });

        const fulcrum = await connectClient(door.url, fulcrumSecret);
        const reader = await connectClient(door.url, readerSecret);
        try {
          // The one seed delivery of the fixture.
          const first = await callToolWithRetry(fulcrum, {
            name: 'research_deliver',
            arguments: SEED_DELIVERY,
          });
          console.log(`[DOOR-015] first research_deliver -> ${JSON.stringify(first)}`);
          expect(first.isError, 'the seed delivery is not an error').not.toBe(true);
          const firstConfirmation = structuredContentOf(first);
          expect(
            Object.keys(firstConfirmation).sort(),
            'the first confirmation carries exactly the four contract keys'
          ).toEqual([...CONFIRMATION_KEYS]);
          expect(firstConfirmation.deliveryId, 'the first confirmation names the delivery').toBe(
            DELIVERY_ID
          );
          expect(firstConfirmation.status, 'the first confirmation status is delivered').toBe(
            'delivered'
          );
          const firstDocumentId = firstConfirmation.documentId;
          expect(typeof firstDocumentId, 'the first confirmation carries a documentId').toBe(
            'string'
          );
          expect(firstDocumentId, 'the documentId is a uuid').toMatch(UUID);
          const firstDeliveredAt = firstConfirmation.deliveredAt;
          expect(typeof firstDeliveredAt, 'the first confirmation carries deliveredAt').toBe(
            'string'
          );
          expect(String(firstDeliveredAt), 'deliveredAt is ISO-8601 UTC').toMatch(ISO_8601);

          // The fixture's three records, asserted BEFORE either case runs.
          // The R2 count reading exactly 1 calibrates the blob counter.
          const documentRows = d1Rows(archive.persistTo, 'SELECT count(*) AS n FROM documents');
          const deliveryRows = d1Rows(
            archive.persistTo,
            `SELECT deliveryId, documentId, status, deliveredAt, payloadDigest FROM fulcrum_deliveries WHERE deliveryId = '${DELIVERY_ID}'`
          );
          const fixtureR2Count = localR2ObjectCount(archive.persistTo);
          console.log(
            `[DOOR-015] fixture -> documents=${JSON.stringify(documentRows)} deliveries=${JSON.stringify(deliveryRows)} r2Objects=${String(fixtureR2Count)}`
          );
          expect(Number(documentRows[0]?.n), 'the fixture holds exactly 1 documents row').toBe(1);
          expect(deliveryRows, 'the fixture holds exactly 1 delivery row for rty-d1').toHaveLength(
            1
          );
          const deliveryRow = deliveryRows[0] as Record<string, unknown>;
          expect(deliveryRow.documentId, 'the delivery row names the delivered document').toBe(
            firstDocumentId
          );
          expect(deliveryRow.status, 'the delivery row status is delivered').toBe('delivered');
          expect(deliveryRow.deliveredAt, 'the delivery row stores the answered deliveredAt').toBe(
            firstDeliveredAt
          );
          expect(deliveryRow.payloadDigest, 'the delivery row stores a SHA-256 hex digest').toMatch(
            /^[0-9a-f]{64}$/
          );
          expect(fixtureR2Count, 'the fixture holds exactly 1 R2 object').toBe(1);

          // The figure row and its bytes, kept for the before/after oracle.
          const figureRows = d1Rows(
            archive.persistTo,
            `SELECT r2_key, byte_size, content_hash FROM file_objects WHERE original_name = 'dot.png'`
          );
          expect(figureRows, 'exactly one figure row for dot.png').toHaveLength(1);
          const figure = figureRows[0] as {
            r2_key: string;
            byte_size: number;
            content_hash: string;
          };
          expect(Number(figure.byte_size), 'the figure row states 70 bytes').toBe(70);
          expect(figure.content_hash, 'the figure row carries the sent PNG SHA-256').toBe(
            sentDigest
          );
          const originalObject = await r2Object(archive.persistTo, figure.r2_key);
          expect(originalObject.found, 'the original figure object exists in local R2').toBe(true);
          expect(originalObject.bytes.byteLength, 'the original object is 70 bytes').toBe(70);
          const originalObjectSha = sha256Hex(originalObject.bytes);
          expect(originalObjectSha, 'the original object hashes to the sent PNG').toBe(sentDigest);
          console.log(
            `[DOOR-015] figure before -> key=${figure.r2_key} bytes=${String(originalObject.bytes.byteLength)} sha256=${originalObjectSha}`
          );

          // ── Case 1 — the identical payload sent again ──
          const retry = await callToolWithRetry(fulcrum, {
            name: 'research_deliver',
            arguments: SEED_DELIVERY,
          });
          console.log(
            `[DOOR-015] identical retry -> ${JSON.stringify(retry)} (first was ${JSON.stringify(firstConfirmation)})`
          );
          expect(retry.isError, 'the identical retry is not an error').not.toBe(true);
          const retryConfirmation = structuredContentOf(retry);
          expect(
            Object.keys(retryConfirmation).sort(),
            'the retry confirmation carries exactly the four contract keys'
          ).toEqual([...CONFIRMATION_KEYS]);
          expect(retryConfirmation.deliveryId, 'the retry names the same delivery').toBe(
            DELIVERY_ID
          );
          expect(retryConfirmation.status, 'the retry status is delivered').toBe('delivered');
          expect(
            retryConfirmation.documentId,
            'TC-1: the retry answers the first call documentId, never a second document'
          ).toBe(firstDocumentId);
          expect(
            String(retryConfirmation.deliveredAt),
            'TC-2: the retry answers the first call deliveredAt, compared as strings'
          ).toBe(String(firstDeliveredAt));

          // Nothing was added by the retry: the first delivery path stayed put.
          const afterRetryDocs = d1Rows(archive.persistTo, 'SELECT count(*) AS n FROM documents');
          const afterRetryDeliveries = d1Rows(
            archive.persistTo,
            `SELECT count(*) AS n FROM fulcrum_deliveries WHERE deliveryId = '${DELIVERY_ID}'`
          );
          const afterRetryR2 = localR2ObjectCount(archive.persistTo);
          console.log(
            `[DOOR-015] after retry -> documents=${JSON.stringify(afterRetryDocs)} deliveryRows=${JSON.stringify(afterRetryDeliveries)} r2Objects=${String(afterRetryR2)}`
          );
          expect(
            Number(afterRetryDocs[0]?.n),
            'TC-3: documents still holds exactly 1 row after the identical retry'
          ).toBe(1);
          expect(Number(afterRetryDeliveries[0]?.n), 'the delivery row was not duplicated').toBe(1);
          expect(
            afterRetryR2,
            'TC-4: R2 still holds exactly 1 object after the identical retry'
          ).toBe(1);

          // ── Case 2 — the same deliveryId, a changed payload ──
          const conflict = await callToolWithRetry(fulcrum, {
            name: 'research_deliver',
            arguments: changedDelivery(),
          });
          console.log(
            `[DOOR-015] changed-payload conflict -> ${JSON.stringify({ ...answerOf(conflict), content: textOf(conflict).slice(0, 300) })}`
          );
          const conflictEnvelope = refusalOf(conflict);
          expect(conflictEnvelope.code, 'TC-5: the changed payload is refused by name').toBe(
            'DELIVERY_ID_CONFLICT'
          );
          expect(
            typeof conflictEnvelope.message === 'string' && conflictEnvelope.message.length > 0,
            'the conflict refusal states what happened'
          ).toBe(true);

          // The delivered document is unchanged, read by the read-only client.
          const read = await callToolWithRetry(reader, {
            name: 'get_document',
            arguments: { documentId: firstDocumentId },
          });
          console.log(`[DOOR-015] get_document after conflict -> ${JSON.stringify(read)}`);
          expect(read.isError, 'the read is not an error').not.toBe(true);
          const readBack = structuredContentOf(read);
          expect(readBack.title, 'the read still shows the delivered title').toBe(DELIVERY_TITLE);
          expect(
            String(readBack.content).startsWith('Signal lamps replaced'),
            'TC-7: the document content still starts Signal lamps replaced'
          ).toBe(true);
          expect(
            String(readBack.content).includes(CHANGED_CONTENT),
            'the changed body never reached the document'
          ).toBe(false);

          // The figure bytes are unchanged, read back from local R2.
          const afterConflictObject = await r2Object(archive.persistTo, figure.r2_key);
          console.log(
            `[DOOR-015] figure after conflict -> found=${String(afterConflictObject.found)} bytes=${String(afterConflictObject.bytes.byteLength)} sha256=${sha256Hex(afterConflictObject.bytes)} (before sha256=${originalObjectSha})`
          );
          expect(afterConflictObject.found, 'the original figure object still exists').toBe(true);
          expect(afterConflictObject.bytes.byteLength, 'TC-6: the object is still 70 bytes').toBe(
            70
          );
          expect(
            sha256Hex(afterConflictObject.bytes),
            'TC-6: the object SHA-256 equals the original PNG SHA-256'
          ).toBe(originalObjectSha);

          // The conflict wrote nothing anywhere.
          const afterConflictDocs = d1Rows(
            archive.persistTo,
            'SELECT count(*) AS n FROM documents'
          );
          const afterConflictDeliveries = d1Rows(
            archive.persistTo,
            'SELECT count(*) AS n FROM fulcrum_deliveries'
          );
          const afterConflictR2 = localR2ObjectCount(archive.persistTo);
          console.log(
            `[DOOR-015] after conflict -> documents=${JSON.stringify(afterConflictDocs)} deliveries=${JSON.stringify(afterConflictDeliveries)} r2Objects=${String(afterConflictR2)}`
          );
          expect(
            Number(afterConflictDocs[0]?.n),
            'documents still holds exactly 1 row after the conflict'
          ).toBe(1);
          expect(
            Number(afterConflictDeliveries[0]?.n),
            'no new delivery row was written by the conflict'
          ).toBe(1);
          expect(
            afterConflictR2,
            'no figure bytes were staged or overwritten by the conflict'
          ).toBe(1);
        } finally {
          await fulcrum.close();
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
