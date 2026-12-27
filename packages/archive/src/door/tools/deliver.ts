/**
 * DOOR-014 — `research_deliver`, the door half of CAP-DELIV-01 and the only
 * way Fulcrum creates documents (`04-api-design.md` line 25).
 *
 * The autonomous form is the only form this sprint serves: `{deliveryId,
 * localRunId, document, sources[], figures[]}`. The requested form's fields
 * arrive with claims in a later sprint, so an unknown key — including
 * `requestId` — is refused `SCHEMA_REJECTED` naming the field. That decision
 * lives in THIS handler, not in the SDK gate: the registered schema is a loose
 * object on purpose, because a plain object schema would strip the unknown key
 * and accept the delivery, and a strict one would answer the SDK's own
 * validation text with no `code`. The handler re-parses strictly and names the
 * first offending field.
 *
 * The rules this module keeps:
 *
 * - Everything is checked before the first write, in order: the strict input
 *   shape, the byte length of `document.content` against `MAX_ROW_BYTES` from
 *   `limits.ts` (`PAYLOAD_TOO_LARGE` stating the cap in bytes), and each
 *   figure's base64 decode (`INVALID_FIGURE` naming the filename). A refused
 *   delivery has written nothing.
 * - The document id, the delivered time and the writer come only from the
 *   Worker: `crypto.randomUUID()`, one `new Date().toISOString()` and the
 *   authenticated client. No caller input chooses identity.
 * - Identity before bytes: the attempt and its exact immutable object manifest
 *   are registered in D1 (one batch, via `delivery-cleanup.ts`) BEFORE the
 *   first R2 put, so an interruption can never leave undiscoverable staged
 *   bytes. The staged key holds the new document id, so a repeated delivery id
 *   cannot overwrite a committed figure.
 * - The ONE content batch commits the document, its sources, its figure rows,
 *   its passages with their FTS rows, one pending embedding intent and the
 *   `fulcrum_deliveries` row together — with the attempt's commit fence as its
 *   first statement, so a reclaimed or expired attempt is rejected by the
 *   database itself and a failed batch rolls the marker back with the content.
 *   No visible row points at the staged keys until this batch commits; a
 *   failed batch leaves nothing, and its staged bytes are collected by the
 *   eager sweep.
 * - The delivery row stores the SHA-256 digest of the payload, computed by
 *   `payloadDigest()` from a canonical array, so equal payloads give equal
 *   digests whatever key order the caller used.
 * - A repeated `deliveryId` never reaches the write path: one lookup after the
 *   input checks answers the row's stored confirmation when the digest matches
 *   (the same `documentId` and `deliveredAt` as the first call, no new write),
 *   and refuses the delivery by name when the digest differs. The first
 *   delivery path below the lookup is unchanged.
 * - The confirmation is exactly `{deliveryId, documentId, status: 'delivered',
 *   deliveredAt}` — the same values the batch stored.
 * - An expected failure is a `toolFailure(refusal(...))` result, never a
 *   thrown error, so a refusal reaches the caller as `isError: true` with a
 *   named code.
 *
 * Web-standard APIs only (this Worker runs on workerd with no nodejs_compat):
 * base64 decodes through `atob`, digests through `crypto.subtle`. The R2
 * binding is read from the Workers runtime `env` at call time — `endpoint.ts`
 * hands the handler a D1-only context by design, and the binding is the
 * bucket `wrangler.jsonc` names `FILES`.
 */
import { z } from 'zod';
import { archiveFenceFailure } from '../archive-state';
import type { DoorClient } from '../auth';
import { refusal, toolFailure } from '../errors';
import { MAX_ROW_BYTES } from '../limits';
import {
  type CleanupDatabase,
  type CleanupFiles,
  type CleanupStatement,
  contentCommitStatements,
  type ManifestObject,
  markAttemptFailed,
  markObjectUploaded,
  noteFirstStaged,
  registerDeliveryAttempt,
  renewStagingLease,
  runDeliveryCleanupSweep,
} from './delivery-cleanup';
import type { DoorPreparedStatement, DoorToolContext } from './documents';

/**
 * The R2 slice the delivery stages figures through. Structurally the same
 * slice `delivery-cleanup.ts` owns; declared here as the return type of the
 * runtime binding read below.
 */
export type DoorFilesBinding = CleanupFiles;

/**
 * The Workers runtime `env`, read at call time for the `FILES` binding. The
 * runtime module provides it in workerd; the read is guarded so a Worker
 * launched without the bucket answers a misconfiguration error instead of a
 * bare TypeError.
 */
async function filesBinding(): Promise<DoorFilesBinding> {
  const runtime = (await import('cloudflare:workers')) as { readonly env?: unknown };
  const bound = (runtime.env as { readonly FILES?: unknown } | undefined)?.FILES;
  if (
    typeof bound !== 'object' ||
    bound === null ||
    typeof (bound as DoorFilesBinding).put !== 'function' ||
    typeof (bound as DoorFilesBinding).head !== 'function'
  ) {
    throw new Error('the door needs its FILES binding: wrangler.jsonc r2_buckets[0] is FILES');
  }
  return bound as DoorFilesBinding;
}

/**
 * The schema the SDK gate registers and `tools/list` advertises: the
 * autonomous form's shape, loose about unknown keys so the handler can name
 * them. Type-level checks here only keep gross shape errors at the gate; the
 * strict shape decision below is the handler's.
 */
export const researchDeliverInputSchema = z.looseObject({
  deliveryId: z.string().min(1),
  localRunId: z.string().min(1),
  document: z.record(z.string(), z.unknown()),
  sources: z.array(z.record(z.string(), z.unknown())),
  figures: z.array(z.record(z.string(), z.unknown())),
});

/**
 * The strict autonomous form. An unknown key is an issue whose path names it;
 * a figure filename is restricted to this character set because the staged
 * R2 key is built from it and the collector's deletion authority is exact keys
 * under the attempt's own namespace — a path separator in a filename would
 * escape that namespace.
 */
const strictDeliverySchema = z.strictObject({
  deliveryId: z.string().min(1),
  localRunId: z.string().min(1),
  document: z.strictObject({
    title: z.string().min(1),
    content: z.string().min(1),
  }),
  sources: z.array(
    z.strictObject({
      url: z.string().min(1),
      title: z.string().min(1),
    })
  ),
  figures: z.array(
    z.strictObject({
      filename: z
        .string()
        .min(1)
        .max(128)
        .regex(/^[A-Za-z0-9][A-Za-z0-9._-]*$/),
      contentType: z.string().min(1),
      dataBase64: z.string().min(1),
    })
  ),
});

/** The strict parsed delivery, as the rest of the handler reads it. */
type StrictDelivery = z.infer<typeof strictDeliverySchema>;

/** One figure after decoding: bytes, digest and the staged key. */
type StagedFigure = {
  readonly ordinal: number;
  readonly filename: string;
  readonly contentType: string;
  readonly bytes: Uint8Array<ArrayBuffer>;
  readonly sha256: string;
  key: string;
};

/**
 * The SHA-256 hex of a canonical JSON array built from the parsed input in a
 * fixed order, so equal payloads give equal digests whatever key order the
 * caller used. Exported for the delivery row's digest discipline: DOOR-015
 * adds only the lookup and the comparison on top of this value.
 */
export async function payloadDigest(p: StrictDelivery): Promise<string> {
  const canonical = JSON.stringify([
    p.deliveryId,
    p.localRunId,
    p.document.title,
    p.document.content,
    p.sources.map((source) => [source.url, source.title]),
    p.figures.map((figure) => [figure.filename, figure.contentType, figure.dataBase64]),
  ]);
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(canonical));
  return [...new Uint8Array(hash)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

/** A refusal's text, as the door states every expected failure. */
function namedRefusal(code: string, message: string, action: string): unknown {
  return toolFailure(refusal(code, message, action));
}

/** The content's byte length, which is what the cap is measured in. */
function byteLength(value: string): number {
  return new TextEncoder().encode(value).byteLength;
}

/** The first offending field of a strict-parse failure, for `SCHEMA_REJECTED`. */
function fieldOf(error: z.ZodError): string {
  const issue = error.issues[0];
  if (!issue) return 'input';
  if (issue.path.length > 0) return issue.path.map(String).join('.');
  const keys = (issue as { keys?: readonly unknown[] }).keys;
  if (Array.isArray(keys) && keys.length > 0) return String(keys[0]);
  return 'input';
}

/** Decodes one figure's base64, or returns null when it does not decode. */
function decodeBase64(value: string): Uint8Array<ArrayBuffer> | null {
  try {
    const binary = atob(value);
    const bytes = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index += 1) {
      bytes[index] = binary.charCodeAt(index);
    }
    return bytes;
  } catch {
    return null;
  }
}

/** SHA-256 hex of bytes, as the figure row and the staged object carry it. */
async function sha256Hex(bytes: Uint8Array<ArrayBuffer>): Promise<string> {
  const hash = await crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(hash)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

/**
 * Best-effort failure bookkeeping: mark the attempt failed, then run the one
 * recovery sweep so the staged bytes are collected eagerly where possible. A
 * bookkeeping error never replaces the caller's refusal — the scheduled sweep
 * still owns the attempt through its durable identity.
 */
async function reconcileFailedAttempt(
  ctx: DoorToolContext,
  files: DoorFilesBinding,
  attemptId: string,
  reason: string
): Promise<void> {
  const now = new Date().toISOString();
  const cleanupDb = ctx.db as unknown as CleanupDatabase;
  try {
    await markAttemptFailed(cleanupDb, attemptId, reason, now);
  } catch {
    // The durable registration already names the attempt; the sweep resumes it.
  }
  try {
    await runDeliveryCleanupSweep(cleanupDb, files, now);
  } catch {
    // Eager collection is an acceleration only; the scheduled sweep remains.
  }
}

/**
 * `research_deliver`: check everything, register the attempt, stage the
 * figures, then land the ONE content batch — or a named refusal and nothing
 * stored.
 */
export async function researchDeliver(input: unknown, ctx: DoorToolContext): Promise<unknown> {
  // 1. The strict shape, decided here so an unknown key is named, not stripped.
  const parsed = strictDeliverySchema.safeParse(input);
  if (!parsed.success) {
    const field = fieldOf(parsed.error);
    return namedRefusal(
      'SCHEMA_REJECTED',
      `research_deliver received an input that does not match the autonomous form; the first offending field is ${field}`,
      'Send {deliveryId, localRunId, document:{title,content}, sources:[{url,title}], figures:[{filename,contentType,dataBase64}]} with no additional keys.'
    );
  }
  const delivery = parsed.data;

  // 2. The content cap, compared in bytes before anything is written.
  const contentBytes = byteLength(delivery.document.content);
  if (contentBytes > MAX_ROW_BYTES) {
    return namedRefusal(
      'PAYLOAD_TOO_LARGE',
      `document.content is ${contentBytes} bytes; the door's document cap is ${MAX_ROW_BYTES} bytes (limits.ts MAX_ROW_BYTES)`,
      'Send a smaller content value, or split the document before delivering it.'
    );
  }

  // 3. Every figure must decode before any bytes are staged.
  const figures: StagedFigure[] = [];
  for (let index = 0; index < delivery.figures.length; index += 1) {
    const figure = delivery.figures[index];
    const bytes = decodeBase64(figure.dataBase64);
    if (bytes === null) {
      return namedRefusal(
        'INVALID_FIGURE',
        `figure ${figure.filename} does not decode as base64`,
        'Send figures[].dataBase64 as standard base64 text.'
      );
    }
    figures.push({
      ordinal: index,
      filename: figure.filename,
      contentType: figure.contentType,
      bytes,
      sha256: await sha256Hex(bytes),
      key: '',
    });
  }

  // Identity comes only from the Worker; the writer is the authenticated client.
  const documentId = crypto.randomUUID();
  const attemptId = crypto.randomUUID();
  const deliveredAt = new Date().toISOString();
  const digest = await payloadDigest(delivery);

  // DOOR-015 — the idempotent retry: one lookup by deliveryId, placed after
  // every input check and before ANY write (no attempt registration, no R2
  // put, no batch). A row for this id means the delivery already committed,
  // so the whole rest of this handler is the wrong path.
  const prior = await ctx.db
    .prepare(
      'SELECT documentId, deliveredAt, payloadDigest FROM fulcrum_deliveries WHERE deliveryId = ?1'
    )
    .bind(delivery.deliveryId)
    .first<{ documentId: string; deliveredAt: string; payloadDigest: string }>();
  if (prior !== null) {
    if (prior.payloadDigest !== digest) {
      // The same id with a different whole-payload digest is a conflict, not a
      // delivery: refused with nothing written, so the committed document and
      // its figure bytes cannot change under a used id.
      return namedRefusal(
        'DELIVERY_ID_CONFLICT',
        `deliveryId ${delivery.deliveryId} was already delivered with a different payload; nothing was changed`,
        'Resend the identical payload to receive the stored confirmation, or use a new deliveryId for a different payload.'
      );
    }
    // The stored confirmation, read from the row and returned exactly as the
    // first call answered it: the row's own documentId and deliveredAt. No
    // new time, no new id, no write of any kind.
    return {
      deliveryId: delivery.deliveryId,
      documentId: prior.documentId,
      status: 'delivered' as const,
      deliveredAt: prior.deliveredAt,
    };
  }

  // The delivery's database slice, widened to the cleanup module's statement
  // type. The binding `endpoint.ts` hands the door already answers `all()`:
  // `doorDatabase` verified `prepare` and `batch` on the real binding, and D1's
  // own statements carry all three readers — the local `DoorPreparedStatement`
  // type in `documents.ts` simply does not name `all()`.
  const cleanupDb = ctx.db as unknown as CleanupDatabase;

  // The staged keys are decided now and never reused: they hold the new
  // document id, so a repeated delivery id cannot overwrite a committed figure.
  for (const figure of figures) {
    figure.key = `deliveries/${documentId}/${figure.ordinal}-${figure.filename}`;
  }
  const manifest: ManifestObject[] = figures.map((figure) => ({
    ordinal: figure.ordinal,
    r2Key: figure.key,
    byteSize: figure.bytes.byteLength,
    sha256: figure.sha256,
    contentType: figure.contentType,
  }));

  // 4. Identity before bytes: the attempt and the complete manifest are
  //    durably registered in ONE D1 batch before the first put.
  try {
    await registerDeliveryAttempt(
      cleanupDb,
      { attemptId, documentId, deliveryId: delivery.deliveryId },
      manifest,
      deliveredAt
    );
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    return namedRefusal(
      'SAVE_FAILED',
      `the delivery attempt could not be registered, so no bytes were staged: ${reason.slice(0, 300)}`,
      'Retry the delivery. The staging registry must confirm the attempt before bytes are written.'
    );
  }

  // 5. Stage the figures, verifying each put against the manifest's identity.
  const files = await filesBinding();
  let firstStaged = false;
  for (const figure of figures) {
    try {
      await files.put(figure.key, figure.bytes, {
        httpMetadata: { contentType: figure.contentType },
      });
      const staged = await files.head(figure.key);
      if (staged === null || staged.size !== figure.bytes.byteLength) {
        throw new Error(
          `object store did not confirm ${figure.key} at ${String(figure.bytes.byteLength)} bytes`
        );
      }
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      await reconcileFailedAttempt(ctx, files, attemptId, `staging failed: ${reason}`);
      return namedRefusal(
        'STAGING_FAILED',
        `figure ${figure.filename} did not stage at ${figure.key}; the staged bytes are being collected`,
        'Retry the delivery. The object store must confirm every staged figure.'
      );
    }
    const stagedAt = new Date().toISOString();
    if (!firstStaged) {
      await noteFirstStaged(cleanupDb, attemptId, stagedAt);
      firstStaged = true;
    }
    await markObjectUploaded(cleanupDb, attemptId, figure.ordinal, stagedAt);
  }

  // 6. A fresh lease for the commit window, so the fence sees live staging.
  await renewStagingLease(cleanupDb, attemptId, new Date().toISOString());

  // 7. The ONE content batch: every row, or none. Its first statement marks
  //    the attempt committed inside the same transaction; migration 0002's
  //    trigger makes that marking load-bearing.
  //
  //    `file_objects.content_hash` is UNIQUE, so a figure whose exact bytes an
  //    earlier delivery already archived must reuse that object row: a second
  //    INSERT would abort the whole batch with SQLITE_CONSTRAINT_UNIQUE and a
  //    repeated image could never be delivered.
  const archivedFileObjectIds = new Map<string, string>();
  /**
   * The one R2 key each content address keeps: an archived row's own key when
   * the bytes are already archived, otherwise the first figure staged for that
   * hash. Every other staged copy is a duplicate of bytes the commit keeps.
   */
  const retainedKeyByHash = new Map<string, string>();
  for (const figure of figures) {
    if (archivedFileObjectIds.has(figure.sha256)) continue;
    const archived = await cleanupDb
      .prepare('SELECT id, r2_key FROM file_objects WHERE content_hash = ?1')
      .bind(figure.sha256)
      .first<{ id: string; r2_key: string }>();
    if (archived !== null) {
      archivedFileObjectIds.set(figure.sha256, archived.id);
      retainedKeyByHash.set(figure.sha256, archived.r2_key);
    } else {
      retainedKeyByHash.set(figure.sha256, figure.key);
    }
  }

  const statements: CleanupStatement[] = contentCommitStatements(cleanupDb, {
    attemptId,
    documentId,
    deliveryId: delivery.deliveryId,
    localRunId: delivery.localRunId,
    writerClientId: ctx.client.clientId,
    title: delivery.document.title,
    content: delivery.document.content,
    sources: delivery.sources.map((source) => ({ url: source.url, title: source.title })),
    figures: figures.map((figure) => ({
      ordinal: figure.ordinal,
      filename: figure.filename,
      contentType: figure.contentType,
      r2Key: figure.key,
      byteSize: figure.bytes.byteLength,
      sha256: figure.sha256,
    })),
    deliveredAt,
    payloadDigestHex: digest,
    archivedFileObjectIds,
  });

  try {
    await ctx.db.batch(statements);
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    await reconcileFailedAttempt(ctx, files, attemptId, `content batch did not commit: ${reason}`);
    const fenced = archiveFenceFailure(error);
    if (fenced) return fenced;
    return namedRefusal(
      'SAVE_FAILED',
      `the delivery batch did not commit, so nothing was stored, and its staged bytes are being collected: ${reason.slice(0, 300)}`,
      'Retry the delivery. If it fails again, the D1 binding or the payload is the cause.'
    );
  }

  // Bytes stored under a key the commit does not keep are duplicates: a figure
  // an earlier delivery already archived, or the same bytes sent twice in one
  // payload. Their staged copies are removed so R2 holds exactly the objects the
  // committed rows name. The attempt is committed by now, so the sweep will not
  // claim it: a failed delete leaves one unreferenced object with no collector,
  // which cannot invalidate the delivered documents.
  for (const figure of figures) {
    if (retainedKeyByHash.get(figure.sha256) === figure.key) continue;
    try {
      await files.delete(figure.key);
    } catch {
      // best effort: the delivery is committed and the object is unreferenced
    }
  }

  return {
    deliveryId: delivery.deliveryId,
    documentId,
    status: 'delivered' as const,
    deliveredAt,
  };
}
