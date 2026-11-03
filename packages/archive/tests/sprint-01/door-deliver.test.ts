/**
 * DOOR-014 — one call from a `research:operate` key lands a whole research
 * delivery, and a refused delivery lands nothing.
 *
 * Everything here is real: `createLocalArchive()` migrates a run-scoped local
 * D1, `holo clients issue --local` writes the client rows through the real
 * operator CLI, `startDoor()` boots the package's Worker with the real
 * `wrangler dev` on that same state directory, every tool call goes over
 * Streamable HTTP through the official MCP SDK client, D1 is read only through
 * SELECT-only `d1Rows()`, and the figure bytes are read back from the local R2
 * with `r2Object()`. No mock, no stub, no skipped case, no SQL write.
 *
 * `DOOR-014-DELIVER-WHOLE` proves AC-1 in two cases, each on its own fresh
 * archive:
 *
 * 1. `dlv-fulcrum` (archive:read + research:operate) delivers one document,
 *    one source and the 70-byte figure `dot.png`; the confirmation names
 *    `deliveryId`, a `documentId`, `status` `delivered` and an ISO-8601
 *    `deliveredAt`; `get_document` read by `dlv-reader` shows the title, the
 *    content and the delivering client as `writer`; D1 holds exactly one
 *    source row, one figure row joined through `document_assets`, one
 *    `fulcrum_deliveries` row carrying the payload digest, and one pending
 *    `embedding_jobs` row; the R2 object at the stored key is 70 bytes whose
 *    SHA-256 equals the sent PNG's.
 * 2. Three refused deliveries land nothing: a key without
 *    `research:operate` is refused `KEY_SCOPE_MISSING` naming the scope, a
 *    payload carrying `requestId` is refused `SCHEMA_REJECTED` naming the
 *    field, and a content one byte over the `limits.ts` cap is refused
 *    `PAYLOAD_TOO_LARGE` stating the cap in bytes — after which `documents`
 *    and `fulcrum_deliveries` still hold 0 rows.
 *
 * The `requestId` refusal is decided by the handler, not by the SDK gate: the
 * registered schema deliberately lets unknown keys through so the handler's
 * strict parse can name the field. The `callToolWithRetry` helper is the
 * documented lane pattern from `door-documents.test.ts` — a connection-level
 * reset means the server never received the request, so one retry cannot
 * double-apply a write.
 */

import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Client } from '@modelcontextprotocol/sdk/client/index.js';
import type { CallToolRequest } from '@modelcontextprotocol/sdk/types.js';
import { describe, expect, it } from 'vitest';
import { MAX_ROW_BYTES } from '../../src/door/limits';
import type { CleanupDatabase, CleanupFiles } from '../../src/door/tools/delivery-cleanup';
import { connectClient, createLocalArchive, r2Object, startDoor } from '../harness/door-harness';
import { d1Rows, holo } from '../harness/holo-cli';

/** Two doors, two CLI issues per door, one 8 MiB oversize body, and D1/R2 reads. */
const CASE_TIMEOUT_MS = 180_000;

/** The sentences AC-1 delivers and reads back. */
const DELIVERY_TITLE = 'Gate delivered report';
const DELIVERY_CONTENT = 'Signal lamps replaced the heliograph on the Sorrel line.';

/** The delivery ids AC-1 names, per case. */
const DELIVERED_DELIVERY_ID = 'dlv-d1';
const REFUSED_DELIVERY_IDS = ['dlv-d2', 'dlv-d3', 'dlv-d4'] as const;

/** The 70-byte 1x1 PNG of gate step 15, sent as `dataBase64`. */
const DOT_PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

/** The one source row AC-1 names. */
const SOURCE_URL = 'https://example.com/sorrel';
const SOURCE_TITLE = 'Sorrel line history';

/** The exact four keys the confirmation carries, no more. */
const CONFIRMATION_KEYS = ['deliveredAt', 'deliveryId', 'documentId', 'status'] as const;

/** A UUID guard: never interpolate an unchecked id into a SELECT. */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** This test file's own directory and the package around it. */
const HERE = path.dirname(fileURLToPath(import.meta.url));
const DELIVER_PACKAGE_DIR = path.resolve(HERE, '..', '..');
const DELIVER_REPO_DIR = path.resolve(DELIVER_PACKAGE_DIR, '..', '..');
const DELIVER_CONFIG_PATH = path.join(DELIVER_PACKAGE_DIR, 'wrangler.jsonc');

/** An ISO-8601 UTC instant with milliseconds, the shape every door time carries. */
const ISO_8601 = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;

/** The autonomous delivery body AC-1 sends, parameterised by delivery id. */
function deliveryBody(
  deliveryId: string,
  extra: Record<string, unknown> = {}
): {
  [key: string]: unknown;
} {
  return {
    deliveryId,
    localRunId: 'dlv-run1',
    document: { title: DELIVERY_TITLE, content: DELIVERY_CONTENT },
    sources: [{ url: SOURCE_URL, title: SOURCE_TITLE }],
    figures: [{ filename: 'dot.png', contentType: 'image/png', dataBase64: DOT_PNG_BASE64 }],
    ...extra,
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
 * is a bucket that has never stored anything: also zero.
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
 * received the request, so the retry cannot double-apply a write. A business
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

describe('DOOR-014 — one whole research delivery lands through research_deliver', () => {
  it(
    'DOOR-014-DELIVER-WHOLE delivers a document, source and figure as the delivering client, and three refusals land nothing',
    async () => {
      dotPngBytes();
      const sentDigest = sha256Hex(dotPngBytes());

      // ── Case 1 — deliver_world: one call from a research:operate key ──
      const archive = await createLocalArchive();
      let door: Awaited<ReturnType<typeof startDoor>> | undefined;
      try {
        const fulcrumSecret = issueClient(
          archive.persistTo,
          'dlv-fulcrum',
          'archive:read,research:operate'
        );
        const readerSecret = issueClient(archive.persistTo, 'dlv-reader', 'archive:read');

        door = await startDoor({ persistTo: archive.persistTo });

        // The fixture's own record: an empty archive before the first call.
        const beforeDocs = d1Rows(archive.persistTo, 'SELECT count(*) AS n FROM documents');
        const beforeDeliveries = d1Rows(
          archive.persistTo,
          'SELECT count(*) AS n FROM fulcrum_deliveries'
        );
        const beforeSources = d1Rows(archive.persistTo, 'SELECT count(*) AS n FROM sources');
        const beforeR2Objects = localR2ObjectCount(archive.persistTo);
        console.log(
          `[DOOR-014] world before -> documents=${JSON.stringify(beforeDocs)} deliveries=${JSON.stringify(beforeDeliveries)} sources=${JSON.stringify(beforeSources)} r2Objects=${beforeR2Objects}`
        );
        expect(Number(beforeDocs[0]?.n), 'documents starts at 0 rows').toBe(0);
        expect(Number(beforeDeliveries[0]?.n), 'fulcrum_deliveries starts at 0 rows').toBe(0);
        expect(Number(beforeSources[0]?.n), 'sources starts at 0 rows').toBe(0);
        expect(beforeR2Objects, 'the local R2 bucket starts with 0 objects').toBe(0);

        const fulcrum = await connectClient(door.url, fulcrumSecret);
        const reader = await connectClient(door.url, readerSecret);
        try {
          // The delivery: one call, one document, one source, one 70-byte figure.
          const delivered = await callToolWithRetry(fulcrum, {
            name: 'research_deliver',
            arguments: deliveryBody(DELIVERED_DELIVERY_ID),
          });
          console.log(`[DOOR-014] research_deliver -> ${JSON.stringify(delivered)}`);
          expect(delivered.isError, 'the delivery is not an error').not.toBe(true);
          const confirmation = structuredContentOf(delivered);
          expect(
            Object.keys(confirmation).sort(),
            'the confirmation carries exactly the four contract keys'
          ).toEqual([...CONFIRMATION_KEYS]);
          expect(confirmation.deliveryId, 'the confirmation names the delivery').toBe(
            DELIVERED_DELIVERY_ID
          );
          expect(confirmation.status, 'the confirmation status is delivered').toBe('delivered');
          const documentId = confirmation.documentId;
          expect(typeof documentId, 'the confirmation carries a documentId').toBe('string');
          if (typeof documentId !== 'string' || !UUID.test(documentId)) {
            throw new Error(
              `research_deliver returned a non-uuid documentId: ${String(documentId)}`
            );
          }
          const deliveredAt = confirmation.deliveredAt;
          expect(typeof deliveredAt, 'the confirmation carries deliveredAt').toBe('string');
          expect(deliveredAt, 'deliveredAt is ISO-8601 UTC').toMatch(ISO_8601);
          const deliveredClock = Date.parse(deliveredAt as string);
          expect(Number.isNaN(deliveredClock), 'deliveredAt parses as a time').toBe(false);
          expect(
            Math.abs(deliveredClock - Date.now()),
            'deliveredAt is the delivery moment, not a canned value'
          ).toBeLessThan(120_000);

          // The delivered document, read back by the read-only client.
          const read = await callToolWithRetry(reader, {
            name: 'get_document',
            arguments: { documentId },
          });
          console.log(`[DOOR-014] get_document -> ${JSON.stringify(read)}`);
          expect(read.isError, 'the read is not an error').not.toBe(true);
          const readBack = structuredContentOf(read);
          expect(readBack.title, 'the read shows the delivered title').toBe(DELIVERY_TITLE);
          expect(
            String(readBack.content).startsWith('Signal lamps replaced'),
            'the read shows the delivered content'
          ).toBe(true);
          expect(readBack.writer, 'the writer is the delivering client').toBe('dlv-fulcrum');

          // D1: exactly one source row with the delivered url.
          const sourceRows = d1Rows(
            archive.persistTo,
            `SELECT url, title, source_kind FROM sources WHERE document_id = '${documentId}'`
          );
          console.log(`[DOOR-014] sources -> ${JSON.stringify(sourceRows)}`);
          expect(sourceRows, 'exactly one source row for the delivered document').toHaveLength(1);
          expect(sourceRows[0]?.url, 'the source row carries the delivered url').toBe(SOURCE_URL);
          expect(sourceRows[0]?.title, 'the source row carries the delivered title').toBe(
            SOURCE_TITLE
          );

          // D1: exactly one figure row, joined to the document, pointing at R2.
          const figureRows = d1Rows(
            archive.persistTo,
            `SELECT id, r2_key, original_name, byte_size, content_hash FROM file_objects WHERE original_name = 'dot.png'`
          );
          console.log(`[DOOR-014] figure rows -> ${JSON.stringify(figureRows)}`);
          expect(figureRows, 'exactly one figure row for dot.png').toHaveLength(1);
          const figure = figureRows[0] as {
            id: string;
            r2_key: string;
            byte_size: number;
            content_hash: string;
          };
          expect(typeof figure.r2_key, 'the figure row names its R2 key').toBe('string');
          expect(figure.r2_key.length, 'the figure R2 key is non-empty').toBeGreaterThan(0);
          expect(Number(figure.byte_size), 'the figure row states 70 bytes').toBe(70);
          expect(figure.content_hash, 'the figure row carries the sent PNG SHA-256').toBe(
            sentDigest
          );
          const assetRows = d1Rows(
            archive.persistTo,
            `SELECT document_id, file_object_id FROM document_assets WHERE document_id = '${documentId}'`
          );
          console.log(`[DOOR-014] document_assets -> ${JSON.stringify(assetRows)}`);
          expect(assetRows, 'the figure is joined to the delivered document').toHaveLength(1);
          expect(assetRows[0]?.file_object_id, 'the join names the figure row').toBe(figure.id);

          // D1: exactly one delivery row, stored with the digest and the answer's values.
          const deliveryRows = d1Rows(
            archive.persistTo,
            `SELECT deliveryId, documentId, status, deliveredAt, payloadDigest, localRunId FROM fulcrum_deliveries WHERE deliveryId = '${DELIVERED_DELIVERY_ID}'`
          );
          console.log(`[DOOR-014] fulcrum_deliveries -> ${JSON.stringify(deliveryRows)}`);
          expect(deliveryRows, 'exactly one delivery row for dlv-d1').toHaveLength(1);
          const deliveryRow = deliveryRows[0] as Record<string, unknown>;
          expect(deliveryRow.documentId, 'the delivery row names the document').toBe(documentId);
          expect(deliveryRow.status, 'the delivery row status is delivered').toBe('delivered');
          expect(deliveryRow.deliveredAt, 'the delivery row stores the answered deliveredAt').toBe(
            deliveredAt
          );
          expect(deliveryRow.localRunId, 'the delivery row carries the local run id').toBe(
            'dlv-run1'
          );
          expect(deliveryRow.payloadDigest, 'the delivery row stores a SHA-256 hex digest').toMatch(
            /^[0-9a-f]{64}$/
          );

          // D1: exactly one pending embedding intent for the delivered document.
          const jobRows = d1Rows(
            archive.persistTo,
            `SELECT status, count(*) AS n FROM embedding_jobs WHERE documentId = '${documentId}' GROUP BY status`
          );
          console.log(`[DOOR-014] embedding_jobs -> ${JSON.stringify(jobRows)}`);
          expect(jobRows, 'exactly one embedding job group').toHaveLength(1);
          expect(jobRows[0]?.status, 'the embedding job is pending').toBe('pending');
          expect(Number(jobRows[0]?.n), 'exactly one pending embedding job').toBe(1);

          // D1: the writer is the delivering client's row.
          const writerRows = d1Rows(
            archive.persistTo,
            `SELECT writer_client_id FROM documents WHERE id = '${documentId}'`
          );
          const clientIds = d1Rows(
            archive.persistTo,
            "SELECT name, clientId FROM client_keys WHERE name = 'dlv-fulcrum'"
          );
          expect(
            writerRows[0]?.writer_client_id,
            'writer_client_id is the authenticated delivering client'
          ).toBe(clientIds[0]?.clientId);

          // R2: the staged figure at the stored key is the sent PNG.
          const staged = await r2Object(archive.persistTo, figure.r2_key);
          console.log(
            `[DOOR-014] r2 object -> found=${String(staged.found)} bytes=${String(staged.bytes.byteLength)} key=${figure.r2_key}`
          );
          expect(staged.found, 'the staged figure exists in local R2').toBe(true);
          expect(staged.bytes.byteLength, 'the R2 object is 70 bytes').toBe(70);
          expect(sha256Hex(staged.bytes), 'the R2 object is the sent PNG').toBe(sentDigest);
          expect(
            localR2ObjectCount(archive.persistTo),
            'the bucket holds the staged object'
          ).toBeGreaterThanOrEqual(1);
        } finally {
          await fulcrum.close();
          await reader.close();
        }
      } finally {
        await door?.stop();
        archive.dispose();
      }

      // ── Case 2 — a second fresh archive: three refusals land nothing ──
      const refusedArchive = await createLocalArchive();
      let refusedDoor: Awaited<ReturnType<typeof startDoor>> | undefined;
      try {
        const fulcrumSecret = issueClient(
          refusedArchive.persistTo,
          'dlv-fulcrum',
          'archive:read,research:operate'
        );
        const readerSecret = issueClient(refusedArchive.persistTo, 'dlv-reader', 'archive:read');
        refusedDoor = await startDoor({ persistTo: refusedArchive.persistTo });

        const beforeDocs = d1Rows(refusedArchive.persistTo, 'SELECT count(*) AS n FROM documents');
        expect(Number(beforeDocs[0]?.n), 'the second archive starts with 0 documents').toBe(0);

        const fulcrum = await connectClient(refusedDoor.url, fulcrumSecret);
        const reader = await connectClient(refusedDoor.url, readerSecret);
        try {
          // 1. A key without research:operate is refused by name.
          const scopeRefused = await callToolWithRetry(reader, {
            name: 'research_deliver',
            arguments: deliveryBody(REFUSED_DELIVERY_IDS[0]),
          });
          console.log(
            `[DOOR-014] scope refusal -> ${JSON.stringify({ ...answerOf(scopeRefused), content: textOf(scopeRefused).slice(0, 300) })}`
          );
          const scopeEnvelope = refusalOf(scopeRefused);
          expect(scopeEnvelope.code, 'the refusal names KEY_SCOPE_MISSING').toBe(
            'KEY_SCOPE_MISSING'
          );
          expect(textOf(scopeRefused), 'the refusal names research:operate').toContain(
            'research:operate'
          );

          // 2. The requested form's requestId is refused by the handler, naming the field.
          const schemaRefused = await callToolWithRetry(fulcrum, {
            name: 'research_deliver',
            arguments: deliveryBody(REFUSED_DELIVERY_IDS[1], { requestId: 'req-1' }),
          });
          console.log(
            `[DOOR-014] schema refusal -> ${JSON.stringify({ ...answerOf(schemaRefused), content: textOf(schemaRefused).slice(0, 300) })}`
          );
          const schemaEnvelope = refusalOf(schemaRefused);
          expect(schemaEnvelope.code, 'the refusal names SCHEMA_REJECTED').toBe('SCHEMA_REJECTED');
          expect(textOf(schemaRefused), 'the refusal names requestId').toContain('requestId');

          // 3. One byte over the limits.ts cap is refused, stating the cap.
          const oversizeContent = 'a'.repeat(MAX_ROW_BYTES + 1);
          const oversizeRefused = await callToolWithRetry(fulcrum, {
            name: 'research_deliver',
            arguments: deliveryBody(REFUSED_DELIVERY_IDS[2], {
              document: { title: DELIVERY_TITLE, content: oversizeContent },
            }),
          });
          console.log(
            `[DOOR-014] oversize refusal -> ${JSON.stringify({ ...answerOf(oversizeRefused), content: textOf(oversizeRefused).slice(0, 300) })}`
          );
          const oversizeEnvelope = refusalOf(oversizeRefused);
          expect(oversizeEnvelope.code, 'the refusal names PAYLOAD_TOO_LARGE').toBe(
            'PAYLOAD_TOO_LARGE'
          );
          expect(
            textOf(oversizeRefused),
            'the refusal states the cap in bytes as limits.ts measures it'
          ).toContain(String(MAX_ROW_BYTES));

          // No refusal leaks a documentId, and none is empty.
          for (const refused of [scopeRefused, schemaRefused, oversizeRefused]) {
            expect(UUID.test(textOf(refused)), 'no refusal carries a documentId').toBe(false);
          }

          // After the three refusals nothing landed.
          const afterDocs = d1Rows(refusedArchive.persistTo, 'SELECT count(*) AS n FROM documents');
          const afterDeliveries = d1Rows(
            refusedArchive.persistTo,
            'SELECT count(*) AS n FROM fulcrum_deliveries'
          );
          const afterSources = d1Rows(
            refusedArchive.persistTo,
            'SELECT count(*) AS n FROM sources'
          );
          const afterR2Objects = localR2ObjectCount(refusedArchive.persistTo);
          console.log(
            `[DOOR-014] world after refusals -> documents=${JSON.stringify(afterDocs)} deliveries=${JSON.stringify(afterDeliveries)} sources=${JSON.stringify(afterSources)} r2Objects=${afterR2Objects}`
          );
          expect(Number(afterDocs[0]?.n), 'documents still holds 0 rows').toBe(0);
          expect(Number(afterDeliveries[0]?.n), 'fulcrum_deliveries still holds 0 rows').toBe(0);
          expect(Number(afterSources[0]?.n), 'sources still holds 0 rows').toBe(0);
          expect(afterR2Objects, 'no figure bytes were staged by a refused delivery').toBe(0);
        } finally {
          await fulcrum.close();
          await reader.close();
        }
      } finally {
        await refusedDoor?.stop();
        refusedArchive.dispose();
      }
    },
    CASE_TIMEOUT_MS
  );
});

/**
 * AC-2 — real failed staging is collected after interruption without losing
 * committed or valid in-flight figures.
 *
 * Two persisted worlds, both owned by this test for their whole life:
 *
 * - `fault_world` proves TC-9: a run-named, predicated real D1 fault trigger
 *   (created and dropped through the pinned wrangler CLI against exactly this
 *   run's `--persist-to`; it does bounded real SQL work and then rejects the
 *   marked content insert, so the request is observable mid-flight and the
 *   batch fails for real) aborts the content batch after nonempty figure bytes
 *   were staged and independently observed. The attempt stays invisible, the
 *   product's own collector removes the exact staged bytes, and a complete
 *   absence readback lands before the original 24-hour cleanup deadline.
 * - `restart_world` proves TC-10 through TC-14: the Worker's process group —
 *   the one the owned harness recorded in its pidfile — is stopped between the
 *   observed staging and the content commit; the same persisted D1/R2 state is
 *   restarted; the real scheduled endpoint (no synthetic time) collects the
 *   expired-lease attempt; overlapping scheduled invocations run alongside a
 *   valid concurrent delivery while the committed control stays byte-identical;
 *   and, with the Worker stopped, the pinned Wrangler `getPlatformProxy` (the
 *   same persistTo/v3, remote bindings off) drives the production
 *   prepare/commit/collect helpers directly: a reclaimed identity receives the
 *   native D1 guard rejection, a committed attempt is never reclaimed, and a
 *   late upload onto a fenced tombstone is reconciled and removed. The proxy is
 *   disposed before anything else reads the state, and teardown happens only
 *   after every observation is captured.
 *//**
 * AC-2 — real failed staging is collected after interruption without losing
 * committed or valid in-flight figures.
 *
 * Two persisted worlds, both owned by this test for their whole life:
 *
 * - `fault_world` proves TC-9 and TC-12's durable-identity half: a run-named,
 *   predicated real D1 fault trigger (created and dropped through the pinned
 *   wrangler CLI against exactly this run's `--persist-to`; it does bounded
 *   real SQL work and then rejects the marked content insert, so the request is
 *   observable mid-flight and the batch fails for real) aborts the content
 *   batch after nonempty figure bytes were staged and independently observed.
 *   The attempt stays invisible, the product's own collector removes the exact
 *   staged keys, and the complete absence readback lands before the original
 *   24-hour cleanup deadline.
 * - `restart_world` proves TC-10 through TC-14: the Worker's process group —
 *   the one the owned harness recorded in its pidfile — is stopped between the
 *   observed staging and the content commit; the same persisted D1/R2 state is
 *   restarted; the real local scheduled endpoint (no synthetic time) collects
 *   the expired-lease attempt; overlapping scheduled invocations run alongside
 *   a valid concurrent delivery while the committed control stays
 *   byte-identical; and, with the Worker stopped, the pinned Wrangler
 *   `getPlatformProxy` (the same persistTo/v3, remote bindings off) drives the
 *   same production prepare/commit/collect helpers the handler uses: a
 *   reclaimed identity receives the native D1 guard rejection, a committed
 *   attempt is never reclaimed, and a late upload onto a fenced tombstone is
 *   reconciled and removed. The proxy is disposed before the state is read
 *   again, and teardown happens only after every observation is captured.
 */
describe('DOOR-014 — failed staging is collected after interruption without losing committed figures', () => {
  /** One JSONC strip of the package config: the fixed dev port. */
  function readDevPort(): number {
    const stripped = readFileSync(DELIVER_CONFIG_PATH, 'utf8')
      .split('\n')
      .filter((line) => !line.trimStart().startsWith('//'))
      .join('\n')
      .replace(/,(\s*[}\]])/g, '$1');
    const port = (JSON.parse(stripped) as { dev?: { port?: number } }).dev?.port;
    if (typeof port !== 'number') throw new Error('wrangler.jsonc must name dev.port');
    return port;
  }

  /** The harness pidfile that records the door's process group for `port`. */
  function pidfileFor(port: number): string {
    return path.join(tmpdir(), `holocron-archive-door-${port}.pid`);
  }

  const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

  /** Real wall-clock timestamp for observation lines. */
  const stamp = (): string => new Date().toISOString();

  /**
   * Runs one guarded fault-DDL statement through the pinned wrangler CLI
   * against exactly this run's `--persist-to`. Only CREATE/DROP TRIGGER passes
   * — this is the AC-2-only schema fault permission, and nothing else is sent.
   * The statement's exit is returned for the evidence trail.
   */
  function faultDdl(persistTo: string, sql: string): { status: number; output: string } {
    if (!/^CREATE TRIGGER|^DROP TRIGGER/i.test(sql)) {
      throw new Error(`faultDdl refuses everything but trigger DDL: ${sql.slice(0, 80)}`);
    }
    const bin = [
      path.join(DELIVER_PACKAGE_DIR, 'node_modules', '.bin', 'wrangler'),
      path.join(DELIVER_REPO_DIR, 'node_modules', '.bin', 'wrangler'),
    ].find((candidate) => existsSync(candidate));
    if (bin === undefined) throw new Error('no wrangler binary found for the fault DDL');
    const result = spawnSync(
      bin,
      ['d1', 'execute', 'DB', '--local', '--persist-to', persistTo, '--command', sql],
      {
        cwd: DELIVER_PACKAGE_DIR,
        encoding: 'utf8',
        env: { ...process.env, CI: '1', WRANGLER_SEND_METRICS: 'false' },
        timeout: 60_000,
      }
    );
    return {
      status: result.status ?? -1,
      output: `${result.stdout ?? ''}${result.stderr ?? ''}${result.error?.message ?? ''}`,
    };
  }

  /**
   * The bounded real SQL work of the fault trigger: a recursive count long
   * enough (measured ~6s on the pinned local stack) that the test can observe
   * staged bytes mid-flight before the batch resolves or the group is stopped.
   */
  const FAULT_TRIGGER_BODY = [
    'WITH RECURSIVE t(x) AS (SELECT 1 UNION ALL SELECT x+1 FROM t WHERE x < 60000000)',
    'SELECT count(*) FROM t;',
  ].join(' ');

  function faultTriggerDdl(triggerName: string, markerTitle: string): string {
    return [
      `CREATE TRIGGER "${triggerName}" BEFORE INSERT ON documents`,
      `WHEN NEW.title = '${markerTitle}'`,
      'BEGIN',
      `  ${FAULT_TRIGGER_BODY}`,
      "  SELECT RAISE(ABORT, 'DOOR-014 fault: marked content insert rejected');",
      'END;',
    ].join(' ');
  }

  /**
   * Invokes the real local scheduled event with no time parameter. Wrangler
   * 4.127.1 serves `/cdn-cgi/local/scheduled`; if a future harness stops
   * intercepting that path, `/__scheduled` is tried once, so the invocation is
   * always the runtime's own scheduled dispatch and never a product route.
   */
  async function scheduledInvoke(
    origin: string
  ): Promise<{ ok: boolean; path: string; status: number; body: string }> {
    for (const scheduledPath of ['/cdn-cgi/local/scheduled', '/__scheduled']) {
      const answer = await fetch(`${origin}${scheduledPath}?cron=*+*+*+*+*`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
      });
      const text = await answer.text();
      if (answer.status !== 404) {
        return {
          ok: answer.status === 200,
          path: scheduledPath,
          status: answer.status,
          body: text.slice(0, 200),
        };
      }
    }
    return { ok: false, path: 'none', status: 0, body: 'no scheduled path answered' };
  }

  /** Figures with distinct bytes per label, so content-hash dedup never collides. */
  function figureFor(label: string): {
    filename: string;
    contentType: string;
    dataBase64: string;
  } {
    return {
      filename: `${label}.bin`,
      contentType: 'application/octet-stream',
      dataBase64: Buffer.from(`door014-recovery-figure-${label}`).toString('base64'),
    };
  }

  /** SHA-256 hex of a fixture figure's decoded bytes. */
  function figureDigest(label: string): string {
    return createHash('sha256')
      .update(Buffer.from(figureFor(label).dataBase64, 'base64'))
      .digest('hex');
  }

  /** The filenames of every blob in the run's local R2 blob store right now. */
  function blobFileSet(persistTo: string): Set<string> {
    const blobsDir = path.join(persistTo, 'v3', 'r2', 'holocron-files', 'blobs');
    try {
      return new Set(readdirSync(blobsDir));
    } catch {
      return new Set();
    }
  }

  /**
   * SHA-256 hexes of the blob files that appeared since `known` was taken. The
   * blob store is content-addressed, so a new file IS new staged bytes;
   * hashing the file observes the actual bytes without touching D1 — which
   * matters because a `d1Rows` read while the door's workerd holds the write
   * transaction (the fault trigger's bounded work) is answered with an
   * internal error, not with data.
   */
  function newBlobDigests(persistTo: string, known: Set<string>): string[] {
    const blobsDir = path.join(persistTo, 'v3', 'r2', 'holocron-files', 'blobs');
    const digests: string[] = [];
    try {
      for (const name of readdirSync(blobsDir)) {
        if (known.has(name)) continue;
        digests.push(sha256Hex(new Uint8Array(readFileSync(path.join(blobsDir, name)))));
      }
    } catch {
      // The store vanished mid-read; the observation stays empty, never fabricated.
    }
    return digests;
  }

  /** Guards the proxy's bindings into the cleanup module's structural slices. */
  function asCleanupDb(binding: unknown): CleanupDatabase {
    const candidate = binding as CleanupDatabase | undefined;
    if (typeof candidate?.prepare !== 'function' || typeof candidate?.batch !== 'function') {
      throw new Error('getPlatformProxy did not return a D1-shaped DB binding');
    }
    return candidate;
  }

  function asCleanupFiles(binding: unknown): CleanupFiles {
    const candidate = binding as CleanupFiles | undefined;
    if (
      typeof candidate?.put !== 'function' ||
      typeof candidate?.head !== 'function' ||
      typeof candidate?.get !== 'function' ||
      typeof candidate?.delete !== 'function' ||
      typeof candidate?.list !== 'function'
    ) {
      throw new Error('getPlatformProxy did not return an R2-shaped FILES binding');
    }
    return candidate;
  }

  type AttemptRow = {
    id: string;
    documentId: string;
    state: string;
    uploadLeaseExpiresAt: string;
    cleanupDeadlineAt: string;
    firstStagedAt: string | null;
    claimedBy: string | null;
    reopenCount: number;
  };

  it('DOOR-014-STAGING-RECOVERY collects failed and interrupted staging after real restarts, and never touches committed figures', async () => {
    // ── fault_world: a real failed content batch is collected eagerly ──
    const faultPersist = (await createLocalArchive()).persistTo;
    const faultControlTitle = `DOOR-014 control fault-world ${stamp()}`;
    const faultMarkerTitle = `DOOR-014 FAULT MARKER fault-world ${stamp()}`;
    let faultDoor: Awaited<ReturnType<typeof startDoor>> | undefined;
    try {
      const fulcrumSecret = issueClient(
        faultPersist,
        'dlv-fulcrum',
        'archive:read,research:operate'
      );
      const readerSecret = issueClient(faultPersist, 'dlv-reader', 'archive:read');
      faultDoor = await startDoor({ persistTo: faultPersist });
      const fulcrum = await connectClient(faultDoor.url, fulcrumSecret);
      const reader = await connectClient(faultDoor.url, readerSecret);
      try {
        // The committed control delivery, created through the real door.
        const control = await callToolWithRetry(fulcrum, {
          name: 'research_deliver',
          arguments: deliveryBody('dlv-ctl-fault', {
            document: {
              title: faultControlTitle,
              content: `${DELIVERY_CONTENT} Control for the fault world.`,
            },
            figures: [figureFor('fault-control')],
          }),
        });
        expect(control.isError, 'the control delivery commits').not.toBe(true);
        const controlDocumentId = structuredContentOf(control).documentId;

        // The run-named, predicated fault trigger. Recorded here and dropped below.
        const triggerName = `door014_fault_${Date.now()}`;
        const created = faultDdl(faultPersist, faultTriggerDdl(triggerName, faultMarkerTitle));
        console.log(
          `[DOOR-014-AC2] ${stamp()} fault trigger ${triggerName} created, exit=${String(created.status)}`
        );
        expect(created.status, 'the fault trigger DDL succeeded').toBe(0);

        // The marked delivery, observed mid-flight. The bounded trigger work
        // is the observation window. D1 reads inside it are answered with an
        // internal error (the door's workerd holds the write transaction), so
        // the D1-side observations here are recorded-when-possible, and the
        // byte-level observation goes through the content-addressed blob
        // store: a new blob file hashed against the fixture's own digest is
        // the actual staged bytes, observed live.
        const blobsBeforeFault = localR2ObjectCount(faultPersist);
        const knownBlobs = blobFileSet(faultPersist);
        let stagedBlobGrowth = 0;
        let observedStagedDigest = '';
        const failing = callToolWithRetry(fulcrum, {
          name: 'research_deliver',
          arguments: deliveryBody('dlv-fault', {
            document: {
              title: faultMarkerTitle,
              content: `${DELIVERY_CONTENT} This batch must fail.`,
            },
            figures: [figureFor('fault-marked')],
          }),
        });
        await sleep(1_500);
        for (let poll = 0; poll < 8 && observedStagedDigest === ''; poll += 1) {
          try {
            const attempts = d1Rows(
              faultPersist,
              `SELECT id, state, uploadLeaseExpiresAt FROM delivery_staging_attempts WHERE deliveryId = 'dlv-fault'`
            );
            console.log(
              `[DOOR-014-AC2] ${stamp()} during-window attempt poll #${String(poll)} -> ${JSON.stringify(attempts)}`
            );
            const objects = d1Rows(
              faultPersist,
              `SELECT r2Key, byteSize, sha256 FROM delivery_staging_objects WHERE attemptId IN (SELECT id FROM delivery_staging_attempts WHERE deliveryId = 'dlv-fault')`
            );
            console.log(
              `[DOOR-014-AC2] ${stamp()} during-window manifest -> ${JSON.stringify(objects)}`
            );
          } catch (observationError) {
            // The door holds the D1 write transaction inside the window; the
            // gap is recorded, never hidden, and the blob-level observation
            // below still proves the staged bytes.
            console.log(
              `[DOOR-014-AC2] ${stamp()} during-window D1 observation unavailable (recorded, not hidden): ${observationError instanceof Error ? observationError.message.split('\n')[0] : String(observationError)}`
            );
          }
          const fresh = newBlobDigests(faultPersist, knownBlobs);
          for (const digest of fresh) {
            console.log(
              `[DOOR-014-AC2] ${stamp()} during-window new staged blob -> sha256=${digest} expected=${figureDigest('fault-marked')} match=${String(digest === figureDigest('fault-marked'))}`
            );
            if (digest === figureDigest('fault-marked')) observedStagedDigest = digest;
          }
          const blobsNow = localR2ObjectCount(faultPersist);
          if (blobsNow > blobsBeforeFault) {
            stagedBlobGrowth = blobsNow - blobsBeforeFault;
            console.log(
              `[DOOR-014-AC2] ${stamp()} during-window blob store grew ${String(blobsBeforeFault)} -> ${String(blobsNow)} (staging observed)`
            );
          }
          if (observedStagedDigest !== '') break;
          await sleep(1_000);
        }

        // The real failed batch: the refusal carries the trigger's own words.
        const failure = await failing;
        console.log(
          `[DOOR-014-AC2] ${stamp()} failing delivery -> ${JSON.stringify({ ...answerOf(failure), content: textOf(failure).slice(0, 400) })}`
        );
        expect(failure.isError, 'the marked delivery really fails').toBe(true);
        expect(textOf(failure), 'the refusal carries the real D1 trigger error').toContain(
          'marked content insert rejected'
        );
        expect(
          observedStagedDigest,
          'the actual staged bytes were observed mid-flight and hash to the fixture figure'
        ).toBe(figureDigest('fault-marked'));
        expect(
          stagedBlobGrowth,
          'nonempty figure bytes were observed staged before the failed batch'
        ).toBeGreaterThan(0);

        // The attempt must be durably registered and answer for this delivery:
        // a red run has no registration at all, which is the absent-cleanup
        // failure this cycle's red log demonstrates.
        const attemptRows = d1Rows(
          faultPersist,
          `SELECT id, documentId, state, uploadLeaseExpiresAt, cleanupDeadlineAt, firstStagedAt, claimedBy, reopenCount FROM delivery_staging_attempts WHERE deliveryId = 'dlv-fault'`
        );
        console.log(`[DOOR-014-AC2] ${stamp()} attempt row -> ${JSON.stringify(attemptRows)}`);
        expect(attemptRows, 'the failed attempt is durably registered').toHaveLength(1);
        const attempt = attemptRows[0] as unknown as AttemptRow;
        expect(
          ['staging', 'failed', 'claimed', 'collected'],
          'the attempt registered before the batch and never committed'
        ).toContain(attempt.state);
        expect(attempt.firstStagedAt !== null, 'first staging time was retained').toBe(true);

        // Nothing from the failed attempt is visible: the product relations
        // still hold exactly the control's rows.
        const documentRows = d1Rows(
          faultPersist,
          `SELECT count(*) AS n FROM documents WHERE title = '${faultMarkerTitle}'`
        );
        const sourceRows = d1Rows(
          faultPersist,
          `SELECT count(*) AS n FROM sources WHERE document_id = '${String(attempt.documentId)}'`
        );
        const passageRows = d1Rows(
          faultPersist,
          `SELECT count(*) AS n FROM passages WHERE document_id = '${String(attempt.documentId)}'`
        );
        const jobRows = d1Rows(
          faultPersist,
          `SELECT count(*) AS n FROM embedding_jobs WHERE documentId = '${String(attempt.documentId)}'`
        );
        const deliveryRows = d1Rows(
          faultPersist,
          `SELECT count(*) AS n FROM fulcrum_deliveries WHERE deliveryId = 'dlv-fault'`
        );
        console.log(
          `[DOOR-014-AC2] ${stamp()} failed-attempt visibility -> docs=${JSON.stringify(documentRows)} sources=${JSON.stringify(sourceRows)} passages=${JSON.stringify(passageRows)} jobs=${JSON.stringify(jobRows)} deliveries=${JSON.stringify(deliveryRows)}`
        );
        expect(Number(documentRows[0]?.n), 'no document row from the failed attempt').toBe(0);
        expect(Number(sourceRows[0]?.n), 'no source row from the failed attempt').toBe(0);
        expect(Number(passageRows[0]?.n), 'no passage row from the failed attempt').toBe(0);
        expect(Number(jobRows[0]?.n), 'no embedding intent from the failed attempt').toBe(0);
        expect(Number(deliveryRows[0]?.n), 'no delivery row from the failed attempt').toBe(0);

        // The product collector completes: the exact staged key is deleted,
        // the attempt reaches its tombstone state, and all of it happens
        // before first staging plus the original 24 hours.
        const deadline = Date.parse(attempt.cleanupDeadlineAt);
        expect(Number.isNaN(deadline), 'the cleanup deadline is a real time').toBe(false);
        const firstStaging = Date.parse(String(attempt.firstStagedAt));
        expect(
          deadline - firstStaging,
          'the deadline is first staging plus the original 24-hour bound (conservative)'
        ).toBeLessThanOrEqual(24 * 60 * 60 * 1000 + 1_000);
        let collectedState = '';
        for (let poll = 0; poll < 20; poll += 1) {
          const states = d1Rows(
            faultPersist,
            `SELECT state, claimedBy, lastObservationAt FROM delivery_staging_attempts WHERE id = '${String(attempt.id)}'`
          );
          collectedState = String(states[0]?.state);
          const manifestRows = d1Rows(
            faultPersist,
            `SELECT r2Key, deletedAt FROM delivery_staging_objects WHERE attemptId = '${String(attempt.id)}'`
          );
          console.log(
            `[DOOR-014-AC2] ${stamp()} collection poll #${String(poll)} -> state=${collectedState} manifest=${JSON.stringify(manifestRows)}`
          );
          if (collectedState === 'collected') break;
          await sleep(1_000);
        }
        expect(collectedState, 'the product collector completes the attempt').toBe('collected');
        const objectRows = d1Rows(
          faultPersist,
          `SELECT r2Key, deletedAt, byteSize, sha256 FROM delivery_staging_objects WHERE attemptId = '${String(attempt.id)}'`
        );
        expect(objectRows.length, 'the manifest retained every exact key').toBeGreaterThan(0);
        for (const row of objectRows) {
          const manifest = row as { r2Key: string; deletedAt: string | null };
          expect(
            manifest.deletedAt !== null,
            `exact key ${manifest.r2Key} has a deletion time`
          ).toBe(true);
          const absent = await r2Object(faultPersist, manifest.r2Key);
          console.log(
            `[DOOR-014-AC2] ${stamp()} absence readback -> key=${manifest.r2Key} found=${String(absent.found)}`
          );
          expect(absent.found, `the product deleted ${manifest.r2Key}`).toBe(false);
          expect(
            Date.now() < deadline,
            'the physical absence is observed before the original 24-hour deadline'
          ).toBe(true);
        }
        expect(
          localR2ObjectCount(faultPersist),
          'the owned staged bytes are gone from the blob store'
        ).toBe(blobsBeforeFault);

        // The committed control survived the whole episode unchanged.
        const controlRead = await callToolWithRetry(reader, {
          name: 'get_document',
          arguments: { documentId: controlDocumentId },
        });
        expect(controlRead.isError, 'the control is still readable').not.toBe(true);
        expect(structuredContentOf(controlRead).title, 'the control title is unchanged').toBe(
          faultControlTitle
        );
        const controlFigures = d1Rows(
          faultPersist,
          `SELECT fo.r2_key, fo.byte_size, fo.content_hash FROM file_objects fo JOIN document_assets da ON da.file_object_id = fo.id WHERE da.document_id = '${String(controlDocumentId)}'`
        );
        expect(controlFigures, 'the control keeps its figure row').toHaveLength(1);
        const controlFigure = controlFigures[0] as {
          r2_key: string;
          byte_size: number;
          content_hash: string;
        };
        const controlObject = await r2Object(faultPersist, controlFigure.r2_key);
        expect(controlObject.found, 'the control bytes are still in R2').toBe(true);
        expect(sha256Hex(controlObject.bytes), 'the control bytes are unchanged').toBe(
          controlFigure.content_hash
        );
      } finally {
        await fulcrum.close();
        await reader.close();
      }
    } finally {
      await faultDoor?.stop();
    }
    // fault_world stays on disk until this test's end; it is disposed last,
    // after every observation is captured.

    // ── restart_world: interruption, persisted recovery, concurrency, fence ──
    const port = readDevPort();
    const restartPersist = (await createLocalArchive()).persistTo;
    const restartControlTitle = `DOOR-014 control restart-world ${stamp()}`;
    const restartMarkerTitle = `DOOR-014 FAULT MARKER restart-world ${stamp()}`;
    // Assigned inside the phases below; read by the proxy phase afterwards.
    let held: AttemptRow | undefined;
    let controlDocumentId = '';
    let controlFigure = { r2_key: '', content_hash: '' };
    let door: Awaited<ReturnType<typeof startDoor>> | undefined;
    try {
      const fulcrumSecret = issueClient(
        restartPersist,
        'dlv-fulcrum',
        'archive:read,research:operate'
      );
      const readerSecret = issueClient(restartPersist, 'dlv-reader', 'archive:read');
      door = await startDoor({ persistTo: restartPersist });
      const fulcrum = await connectClient(door.url, fulcrumSecret);
      const reader = await connectClient(door.url, readerSecret);
      try {
        // The committed control delivery.
        const control = await callToolWithRetry(fulcrum, {
          name: 'research_deliver',
          arguments: deliveryBody('dlv-ctl-restart', {
            document: {
              title: restartControlTitle,
              content: `${DELIVERY_CONTENT} Control for the restart world.`,
            },
            figures: [figureFor('restart-control')],
          }),
        });
        expect(control.isError, 'the restart-world control commits').not.toBe(true);
        controlDocumentId = String(structuredContentOf(control).documentId);
        const controlFigures = d1Rows(
          restartPersist,
          `SELECT fo.r2_key, fo.content_hash FROM file_objects fo JOIN document_assets da ON da.file_object_id = fo.id WHERE da.document_id = '${controlDocumentId}'`
        );
        controlFigure = controlFigures[0] as { r2_key: string; content_hash: string };
        const controlObject = await r2Object(restartPersist, controlFigure.r2_key);
        expect(controlObject.found, 'the control bytes are staged and committed').toBe(true);

        // The fault trigger, recorded.
        const triggerName = `door014_fault_${Date.now()}`;
        const created = faultDdl(restartPersist, faultTriggerDdl(triggerName, restartMarkerTitle));
        console.log(
          `[DOOR-014-AC2] ${stamp()} restart-world trigger ${triggerName} created, exit=${String(created.status)}`
        );
        expect(created.status, 'the restart-world fault trigger DDL succeeded').toBe(0);

        // Start the marked real request, observe its staged bytes (through
        // the content-addressed blob store — D1 reads inside the trigger's
        // write transaction answer an internal error), then stop only the
        // process group the owned harness recorded — before the content
        // commit, before any collection. The durable attempt registration
        // committed BEFORE the batch, so it is read back after the stop, when
        // the killed worker has released the database.
        const interrupted = callToolWithRetry(fulcrum, {
          name: 'research_deliver',
          arguments: deliveryBody('dlv-interrupted', {
            document: {
              title: restartMarkerTitle,
              content: `${DELIVERY_CONTENT} Interrupted before commit.`,
            },
            figures: [figureFor('interrupted')],
          }),
        });
        // The in-flight request dies with the Worker. Its outcome is observed
        // and logged, never asserted: the post-stop D1 state below carries the
        // proof that the content never committed.
        void interrupted.then(
          (result) => {
            console.log(
              `[DOOR-014-AC2] ${stamp()} interrupted request resolved after the stop (the post-stop state decides): ${textOf(result).slice(0, 200)}`
            );
          },
          (error: unknown) => {
            console.log(
              `[DOOR-014-AC2] ${stamp()} interrupted request died with the Worker: ${error instanceof Error ? error.message : String(error)}`
            );
          }
        );
        const knownRestartBlobs = blobFileSet(restartPersist);
        let observedStagedDigest = '';
        for (let poll = 0; poll < 10 && observedStagedDigest === ''; poll += 1) {
          await sleep(1_000);
          const fresh = newBlobDigests(restartPersist, knownRestartBlobs);
          for (const digest of fresh) {
            console.log(
              `[DOOR-014-AC2] ${stamp()} mid-flight staged blob -> sha256=${digest} expected=${figureDigest('interrupted')} match=${String(digest === figureDigest('interrupted'))}`
            );
            if (digest === figureDigest('interrupted')) observedStagedDigest = digest;
          }
        }
        expect(
          observedStagedDigest,
          'the interrupted attempt staged its actual bytes before the stop'
        ).toBe(figureDigest('interrupted'));

        // Stop ONLY the recorded process group, then confirm the port is free.
        const pidfile = pidfileFor(port);
        const recordedGroup = Number(readFileSync(pidfile, 'utf8').trim());
        console.log(
          `[DOOR-014-AC2] ${stamp()} stopping the owned process group ${String(recordedGroup)} recorded by ${pidfile}`
        );
        process.kill(-recordedGroup, 'SIGKILL');
        let portClosed = false;
        for (let poll = 0; poll < 40; poll += 1) {
          await sleep(500);
          try {
            await fetch(`http://127.0.0.1:${String(port)}/`, {
              signal: AbortSignal.timeout(1_000),
            });
          } catch {
            portClosed = true;
            break;
          }
        }
        expect(portClosed, 'the owned Worker is really stopped').toBe(true);
        console.log(`[DOOR-014-AC2] ${stamp()} the owned Worker stopped before content commit`);
        await door.stop();
        door = undefined;

        // Durable identity survives on the persisted state: the registration
        // and its manifest committed before the batch, and the killed worker
        // has now released the database. The exact staged key is read back
        // with its bytes and digest before anything restarts.
        const survivedRows = d1Rows(
          restartPersist,
          `SELECT id, documentId, state, uploadLeaseExpiresAt, cleanupDeadlineAt, firstStagedAt, claimedBy, reopenCount FROM delivery_staging_attempts WHERE deliveryId = 'dlv-interrupted'`
        );
        console.log(
          `[DOOR-014-AC2] ${stamp()} post-stop attempt row -> ${JSON.stringify(survivedRows)}`
        );
        expect(survivedRows, 'the interrupted attempt durably registered').toHaveLength(1);
        held = survivedRows[0] as unknown as AttemptRow;
        const interruptedAttempt = held as AttemptRow;
        expect(held.state, 'the interrupted attempt is still uncollected staging').toBe('staging');
        expect(held.firstStagedAt !== null, 'first staging time was retained').toBe(true);
        const interruptedObjects = d1Rows(
          restartPersist,
          `SELECT r2Key, byteSize, sha256 FROM delivery_staging_objects WHERE attemptId = '${String(held.id)}'`
        );
        const interruptedManifest = interruptedObjects[0] as
          | { r2Key: string; byteSize: number; sha256: string }
          | undefined;
        expect(interruptedManifest !== undefined, 'the manifest survived the stop').toBe(true);
        const interruptedManifestRow = interruptedManifest as {
          r2Key: string;
          byteSize: number;
          sha256: string;
        };
        const stagedBefore = await r2Object(restartPersist, interruptedManifestRow.r2Key);
        console.log(
          `[DOOR-014-AC2] ${stamp()} staged bytes after the stop -> found=${String(stagedBefore.found)} bytes=${String(stagedBefore.bytes.byteLength)} shaMatch=${String(sha256Hex(stagedBefore.bytes) === interruptedManifestRow.sha256)}`
        );
        expect(stagedBefore.found, 'the staged bytes are still physically present').toBe(true);
        expect(sha256Hex(stagedBefore.bytes), 'the staged bytes hash to the manifest digest').toBe(
          interruptedManifestRow.sha256
        );

        // Drop the fault trigger; its removal is recorded.
        const dropped = faultDdl(restartPersist, `DROP TRIGGER IF EXISTS "${triggerName}"`);
        console.log(
          `[DOOR-014-AC2] ${stamp()} fault trigger dropped, exit=${String(dropped.status)}`
        );
        expect(dropped.status, 'the fault trigger removal succeeded').toBe(0);

        // Restart against the same persisted storage, without removing it.
        door = await startDoor({ persistTo: restartPersist });
        console.log(`[DOOR-014-AC2] ${stamp()} restarted on the same persistTo`);

        // Durable identity survived the interruption.
        const survived = d1Rows(
          restartPersist,
          `SELECT id, documentId, state, uploadLeaseExpiresAt, cleanupDeadlineAt, firstStagedAt FROM delivery_staging_attempts WHERE id = '${String(interruptedAttempt.id)}'`
        );
        expect(survived, 'the attempt identity survived the restart').toHaveLength(1);
        const survivor = survived[0] as unknown as AttemptRow;
        expect(survivor.state, 'the interrupted attempt is still uncollected staging').toBe(
          'staging'
        );
        const leaseMs = Date.parse(survivor.uploadLeaseExpiresAt) - Date.now();
        console.log(
          `[DOOR-014-AC2] ${stamp()} waiting real elapsed time ${String(Math.max(leaseMs, 0) + 3_000)}ms for the production lease to expire`
        );
        if (leaseMs > -3_000) await sleep(Math.max(leaseMs, 0) + 3_000);

        // The real local scheduled invocation, with no time parameter.
        const scheduled = await scheduledInvoke(`http://127.0.0.1:${String(port)}`);
        console.log(
          `[DOOR-014-AC2] ${stamp()} scheduled invocation -> ${JSON.stringify(scheduled)}`
        );
        expect(scheduled.ok, 'the real scheduled endpoint dispatched').toBe(true);

        // The collector completes through the restart path: attempt collected,
        // exact key deleted, no content rows, and the deadline still ahead.
        let restartedState = '';
        for (let poll = 0; poll < 20; poll += 1) {
          const states = d1Rows(
            restartPersist,
            `SELECT state, claimedBy, lastObservationAt FROM delivery_staging_attempts WHERE id = '${String(interruptedAttempt.id)}'`
          );
          restartedState = String(states[0]?.state);
          console.log(
            `[DOOR-014-AC2] ${stamp()} restart collection poll #${String(poll)} -> ${JSON.stringify(states)}`
          );
          if (restartedState === 'collected') break;
          await sleep(1_000);
        }
        expect(restartedState, 'the scheduled handler completes collection').toBe('collected');
        const collectedObjects = d1Rows(
          restartPersist,
          `SELECT r2Key, deletedAt FROM delivery_staging_objects WHERE attemptId = '${String(interruptedAttempt.id)}'`
        );
        for (const row of collectedObjects) {
          const manifest = row as { r2Key: string; deletedAt: string | null };
          expect(manifest.deletedAt !== null, 'the interrupted key has a deletion time').toBe(true);
          const absent = await r2Object(restartPersist, manifest.r2Key);
          expect(absent.found, `the interrupted bytes were removed (${manifest.r2Key})`).toBe(
            false
          );
        }
        const invisibleRows = d1Rows(
          restartPersist,
          `SELECT (SELECT count(*) FROM documents WHERE id = '${String(interruptedAttempt.documentId)}') AS docs,
                    (SELECT count(*) FROM fulcrum_deliveries WHERE deliveryId = 'dlv-interrupted') AS deliveries`
        );
        expect(Number(invisibleRows[0]?.docs), 'the interrupted attempt published nothing').toBe(0);
        expect(
          Number(invisibleRows[0]?.deliveries),
          'the interrupted attempt stored no delivery'
        ).toBe(0);
        expect(
          Date.now() < Date.parse(survivor.cleanupDeadlineAt),
          'collection completed inside the original 24-hour bound'
        ).toBe(true);

        // Overlapping scheduled invocations and a valid concurrent delivery,
        // while the committed control stays byte-identical throughout.
        const controlBefore = await callToolWithRetry(reader, {
          name: 'get_document',
          arguments: { documentId: controlDocumentId },
        });
        expect(controlBefore.isError, 'the control reads before the concurrency').not.toBe(true);
        const [sweepOne, sweepTwo, validDelivery] = await Promise.all([
          scheduledInvoke(`http://127.0.0.1:${String(port)}`),
          scheduledInvoke(`http://127.0.0.1:${String(port)}`),
          callToolWithRetry(fulcrum, {
            name: 'research_deliver',
            arguments: deliveryBody('dlv-valid-concurrent', {
              document: {
                title: `DOOR-014 valid concurrent ${stamp()}`,
                content: `${DELIVERY_CONTENT} Concurrent and valid.`,
              },
              figures: [figureFor('concurrent')],
            }),
          }),
        ]);
        console.log(
          `[DOOR-014-AC2] ${stamp()} overlapping sweeps -> ${JSON.stringify([sweepOne.status, sweepTwo.status])}`
        );
        expect(sweepOne.ok, 'the first overlapping sweep dispatched').toBe(true);
        expect(sweepTwo.ok, 'the second overlapping sweep dispatched').toBe(true);
        expect(validDelivery.isError, 'the valid concurrent delivery commits').not.toBe(true);

        const controlAfter = await callToolWithRetry(reader, {
          name: 'get_document',
          arguments: { documentId: controlDocumentId },
        });
        expect(structuredContentOf(controlAfter).title, 'the control title is identical').toBe(
          restartControlTitle
        );
        expect(structuredContentOf(controlAfter).content, 'the control content is identical').toBe(
          structuredContentOf(controlBefore).content
        );
        const controlObjectAfter = await r2Object(restartPersist, controlFigure.r2_key);
        expect(
          sha256Hex(controlObjectAfter.bytes),
          'the control bytes are unchanged after concurrent sweeps and a restart'
        ).toBe(controlFigure.content_hash);
        const validFigures = d1Rows(
          restartPersist,
          `SELECT fo.r2_key, fo.content_hash FROM file_objects fo JOIN document_assets da ON da.file_object_id = fo.id WHERE da.document_id = '${String(structuredContentOf(validDelivery).documentId)}'`
        );
        const validFigure = validFigures[0] as { r2_key: string; content_hash: string };
        const validObject = await r2Object(restartPersist, validFigure.r2_key);
        expect(validObject.found, 'the concurrent delivery bytes are committed and readable').toBe(
          true
        );
        expect(sha256Hex(validObject.bytes), 'the concurrent bytes match their row').toBe(
          validFigure.content_hash
        );
      } finally {
        await fulcrum.close();
        await reader.close();
      }

      // ── the Worker is stopped: the native-binding fence and reconciliation
      // proofs run through the same production helpers the handler uses ──
      await door.stop();
      door = undefined;
      const cleanup = await import('../../src/door/tools/delivery-cleanup');
      const { getPlatformProxy } = await import('wrangler');
      const proxy = await getPlatformProxy({
        configPath: DELIVER_CONFIG_PATH,
        remoteBindings: false,
        persist: { path: path.join(restartPersist, 'v3') },
      });
      try {
        const db = asCleanupDb(proxy.env.DB);
        const files = asCleanupFiles(proxy.env.FILES);
        const fenceAttempt = held as AttemptRow;

        // A reclaimed identity receives the native D1 guard rejection and
        // leaves no content rows.
        const reclaimed = d1Rows(
          restartPersist,
          `SELECT id, documentId, state FROM delivery_staging_attempts WHERE id = '${String(fenceAttempt.id)}'`
        );
        const reclaimedAttempt = reclaimed[0] as unknown as AttemptRow;
        expect(reclaimedAttempt.state, 'the interrupted attempt is collected (fenced)').toBe(
          'collected'
        );
        const fenceDelivery = deliveryBody('dlv-fence-publish', {
          document: {
            title: `DOOR-014 fence probe ${stamp()}`,
            content: `${DELIVERY_CONTENT} Fenced publish.`,
          },
          figures: [figureFor('fence')],
        });
        const fenceStatements = cleanup.contentCommitStatements(db, {
          attemptId: String(fenceAttempt.id),
          documentId: String(fenceAttempt.documentId),
          deliveryId: 'dlv-fence-publish',
          localRunId: 'dlv-run1',
          writerClientId: '90000000-0000-4000-8000-000000000001',
          title: String((fenceDelivery.document as { title: string }).title),
          content: String((fenceDelivery.document as { content: string }).content),
          sources: [{ url: SOURCE_URL, title: SOURCE_TITLE }],
          figures: [
            {
              ordinal: 0,
              filename: 'fence.bin',
              contentType: 'application/octet-stream',
              r2Key: `deliveries/${String(fenceAttempt.documentId)}/0-fence.bin`,
              byteSize: Buffer.from(figureFor('fence').dataBase64, 'base64').byteLength,
              sha256: figureDigest('fence'),
            },
          ],
          deliveredAt: new Date().toISOString(),
          payloadDigestHex: figureDigest('fence'),
        });
        let fenceError = '';
        try {
          await db.batch(fenceStatements);
        } catch (error) {
          fenceError = error instanceof Error ? error.message : String(error);
        }
        console.log(
          `[DOOR-014-AC2] ${stamp()} reclaimed publish attempt -> ${fenceError.slice(0, 300)}`
        );
        expect(fenceError, 'the reclaimed publish receives the native guard rejection').toContain(
          'DELIVERY_STAGING_FENCED'
        );
        const fenceRows = d1Rows(
          restartPersist,
          `SELECT (SELECT count(*) FROM documents WHERE id = '${String(fenceAttempt.documentId)}') AS docs,
                    (SELECT count(*) FROM fulcrum_deliveries WHERE deliveryId = 'dlv-fence-publish') AS deliveries`
        );
        expect(Number(fenceRows[0]?.docs), 'the fenced publish left no content rows').toBe(0);
        expect(Number(fenceRows[0]?.deliveries), 'the fenced publish stored no delivery').toBe(0);

        // A committed attempt is never reclaimed and its bytes are never
        // collected, even by an explicit sweep pass.
        const committedAttempt = d1Rows(
          restartPersist,
          `SELECT id, state FROM delivery_staging_attempts WHERE deliveryId = 'dlv-ctl-restart'`
        );
        const committedRow = committedAttempt[0] as unknown as AttemptRow;
        expect(committedRow.state, 'the control attempt committed').toBe('committed');
        const sweepResult = await cleanup.runDeliveryCleanupSweep(
          db,
          files,
          new Date().toISOString()
        );
        console.log(`[DOOR-014-AC2] ${stamp()} explicit sweep -> ${JSON.stringify(sweepResult)}`);
        const committedAfter = d1Rows(
          restartPersist,
          `SELECT state FROM delivery_staging_attempts WHERE id = '${String(committedRow.id)}'`
        );
        expect(String(committedAfter[0]?.state), 'the committed attempt is not reclaimed').toBe(
          'committed'
        );
        const committedObject = await files.get(controlFigure.r2_key);
        expect(committedObject !== null, 'the control bytes survive the sweep').toBe(true);
        expect(
          sha256Hex(
            new Uint8Array(
              await (committedObject as { arrayBuffer: () => Promise<ArrayBuffer> }).arrayBuffer()
            )
          ),
          'the control bytes still hash to their committed digest'
        ).toBe(controlFigure.content_hash);

        // A late upload for the fenced tombstone is reopened work: visible,
        // reconciled, and removed — while committed objects stay untouched.
        const lateKey = `deliveries/${String(fenceAttempt.documentId)}/0-interrupted.bin`;
        const lateBytes = Buffer.from(figureFor('interrupted').dataBase64, 'base64');
        await files.put(lateKey, new Uint8Array(lateBytes), {
          httpMetadata: { contentType: 'application/octet-stream' },
        });
        const latePresent = await files.head(lateKey);
        expect(latePresent !== null, 'the late upload is physically present').toBe(true);
        console.log(
          `[DOOR-014-AC2] ${stamp()} late upload observed at ${lateKey} (${String(lateBytes.byteLength)} bytes)`
        );
        const reopenResult = await cleanup.runDeliveryCleanupSweep(
          db,
          files,
          new Date().toISOString()
        );
        console.log(
          `[DOOR-014-AC2] ${stamp()} reconciliation sweep -> ${JSON.stringify(reopenResult)}`
        );
        const lateAbsent = await files.head(lateKey);
        expect(lateAbsent, 'the late upload was removed by reconciliation').toBeNull();
        const reopenRows = d1Rows(
          restartPersist,
          `SELECT reopenCount, lastObservationAt FROM delivery_staging_attempts WHERE id = '${String(fenceAttempt.id)}'`
        );
        console.log(
          `[DOOR-014-AC2] ${stamp()} tombstone after reconciliation -> ${JSON.stringify(reopenRows)}`
        );
        expect(
          Number(reopenRows[0]?.reopenCount),
          'the reappearance is recorded as reopened work, never silent success'
        ).toBeGreaterThanOrEqual(1);
        const controlStillThere = await files.head(controlFigure.r2_key);
        expect(controlStillThere !== null, 'the committed control object is untouched').toBe(true);

        // The complete owned-prefix inventory, paginated with real cursors:
        // only committed keys remain under the delivery namespace.
        const ownedKeys: string[] = [];
        let cursor: string | undefined;
        let pages = 0;
        do {
          const page = await files.list({ prefix: 'deliveries/', cursor, limit: 2 });
          for (const object of page.objects) ownedKeys.push(object.key);
          console.log(
            `[DOOR-014-AC2] ${stamp()} inventory page ${String(pages)} -> ${JSON.stringify(page.objects.map((object) => object.key))} truncated=${String(page.truncated)} cursor=${page.cursor ?? 'none'}`
          );
          pages += 1;
          cursor = page.truncated ? page.cursor : undefined;
        } while (cursor !== undefined && pages < 25);
        const committedKeys = d1Rows(
          restartPersist,
          `SELECT fo.r2_key FROM file_objects fo WHERE fo.r2_key LIKE 'deliveries/%'`
        );
        const committedKeyList = committedKeys.map((row) => String(row.r2_key)).sort();
        console.log(
          `[DOOR-014-AC2] ${stamp()} inventory complete -> ${JSON.stringify(ownedKeys.sort())} vs committed ${JSON.stringify(committedKeyList)} over ${String(pages)} pages`
        );
        expect(ownedKeys.sort(), 'only committed keys remain under the owned prefix').toEqual(
          committedKeyList
        );
      } finally {
        await proxy.dispose();
      }
      console.log(`[DOOR-014-AC2] ${stamp()} proxy disposed; all observations captured`);

      // Final control readback through a restarted door, before teardown.
      door = await startDoor({ persistTo: restartPersist });
      const finalReader = await connectClient(door.url, readerSecret);
      try {
        const finalControl = await callToolWithRetry(finalReader, {
          name: 'get_document',
          arguments: { documentId: controlDocumentId },
        });
        expect(finalControl.isError, 'the control is readable after every phase').not.toBe(true);
        expect(
          structuredContentOf(finalControl).title,
          'the control title survives everything'
        ).toBe(restartControlTitle);
      } finally {
        await finalReader.close();
      }
    } finally {
      await door?.stop();
      // Teardown happens only after every observation above was captured.
      rmSync(faultPersist, { recursive: true, force: true });
      rmSync(restartPersist, { recursive: true, force: true });
      console.log(`[DOOR-014-AC2] ${stamp()} both worlds disposed after complete observations`);
    }
  }, 600_000);
});
