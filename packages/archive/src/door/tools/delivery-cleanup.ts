/**
 * DOOR-014 — durable delivery-staging ownership and the one recovery sweep.
 *
 * This module is the boundary between "bytes nobody can name" and "bytes with
 * an owner": every staged figure key is registered here, with its byte count
 * and digest, BEFORE the first R2 put, and the same module owns collection of
 * the failed ones. It is parameterized — everything takes `(db, files, now)` —
 * so the Worker's tool handler, the Worker's scheduled handler, and the
 * proof's native-binding phase all drive the exact same helpers with no
 * second implementation.
 *
 * The rules this module keeps:
 *
 * - Identity before bytes. `registerDeliveryAttempt` writes the attempt row
 *   and every exact object row of the manifest in ONE batch, before any put.
 *   A partial registration owns no uploaded bytes and cannot commit.
 * - The content commit is fenced in the database itself.
 *   `contentCommitStatements` returns the statement list whose FIRST statement
 *   marks the attempt committed — inside the same transaction that inserts the
 *   document — and migration 0002's `delivery_content_fence` trigger aborts
 *   the whole batch when the attempt is not live staging. A reclaimed attempt
 *   cannot publish; a failed batch rolls the marker back with the content.
 * - Collection is fenced by claim. `runDeliveryCleanupSweep` claims only
 *   explicitly failed attempts or registering/staging attempts whose real
 *   upload lease (or 10-minute staging lifetime) expired, and stale resumed
 *   claims — always uncommitted, always from primary D1. It never collects a
 *   live lease or a committed attempt.
 * - Every deletion is exact and verified. Before deleting, the collector
 *   re-reads fresh primary-D1 state (attempt still claimed by this sweep, no
 *   committed `file_objects` row for the key), then reads the object back and
 *   compares its digest with the manifest. A digest or identity mismatch stays
 *   unresolved. Deletes are idempotent, so overlapping sweeps are safe.
 * - Tombstones are retained and rescanned. A collected attempt keeps its
 *   manifest; every sweep re-checks a bounded page of the collected exact
 *   keys, so a late completing put is detected, deleted, and recorded as
 *   reopened work (`reopenCount`), never silently retained success.
 * - Uncertain I/O is honest. Any dependency error, missing custody or failed
 *   deletion leaves the attempt claimed with a recorded reason and a durable
 *   retry identity (the claim lease expires, the next sweep resumes). Only a
 *   fresh complete absence observation marks the attempt collected.
 * - Bounded work. One sweep handles one indexed page of due attempts and one
 *   page of tombstone keys, ordered by the earliest cleanup deadline, so a
 *   scheduled run stays well inside its wall time and resumes on the next
 *   invocation.
 *
 * This module deliberately imports nothing from the Workers runtime: the same
 * file runs inside workerd (handler + scheduled) and inside the Node proof
 * harness against real local bindings. It is state-free — no module-level
 * queues, no timers — because a Worker can die between any two awaits.
 */
import { chunkDocument, type PassageChunk } from '../../ingest/chunk';
import {
  EMBEDDING_SPACE_ID,
  EMBEDDING_SPACE_REVISION,
  INSERT_DOCUMENT_SQL,
  INSERT_EMBEDDING_JOB_SQL,
  INSERT_PASSAGE_SQL,
} from './documents';

/**
 * The D1 slice the cleanup machinery uses, declared locally for the same
 * reason `documents.ts` declares its own — no Workers ambient types are
 * imported into this package's typecheck. `all()` is the collector's indexed
 * page read: bounded by SQL LIMIT, never by a returned count.
 */
export type CleanupStatement = {
  bind(...values: readonly unknown[]): CleanupStatement;
  first<T>(): Promise<T | null>;
  all<T>(): Promise<{ readonly results: readonly T[] }>;
  run(): Promise<unknown>;
};

/** The database slice: prepared statements plus the one transactional batch. */
export type CleanupDatabase = {
  prepare(sql: string): CleanupStatement;
  batch(statements: readonly CleanupStatement[]): Promise<unknown>;
};

/** The R2 slice the staging and the collector use, as workerd provides it. */
export type CleanupFiles = {
  put(
    key: string,
    value: ArrayBuffer | ArrayBufferView<ArrayBuffer>,
    options?: { httpMetadata?: { contentType?: string } }
  ): Promise<unknown>;
  head(key: string): Promise<{ readonly size: number } | null>;
  get(key: string): Promise<{
    readonly size: number;
    readonly arrayBuffer: () => Promise<ArrayBuffer>;
  } | null>;
  delete(key: string): Promise<unknown>;
  list(options: { prefix?: string; cursor?: string; limit?: number }): Promise<{
    readonly objects: readonly { readonly key: string }[];
    readonly truncated: boolean;
    readonly cursor?: string;
  }>;
};

/** The real staging lease: 120 seconds, renewed only while the attempt is live. */
export const STAGING_LEASE_SECONDS = 120;

/** The maximum staging lifetime, whatever renewals do. */
export const STAGING_MAX_LIFETIME_SECONDS = 600;

/** The original cleanup-completion bound: first staging plus 24 hours. */
export const CLEANUP_BOUND_SECONDS = 24 * 60 * 60;

/** A collector claim's lease; a dead claimant's work is resumable after it. */
export const CLAIM_LEASE_SECONDS = 300;

/** How many due attempts one sweep claims, earliest cleanup deadline first. */
const SWEEP_PAGE = 25;

/** How many tombstone keys one sweep re-checks per pass. */
const RESCAN_PAGE = 100;

/** An ISO-8601 UTC instant `seconds` after `now`. */
function isoAfter(now: string, seconds: number): string {
  return new Date(Date.parse(now) + seconds * 1000).toISOString();
}

/** Reads the changed-row count a D1 `run()` answered, zero when unreadable. */
function changesOf(runResult: unknown): number {
  if (typeof runResult !== 'object' || runResult === null) return 0;
  const meta = (runResult as { meta?: unknown }).meta;
  if (typeof meta !== 'object' || meta === null) return 0;
  const changes = (meta as { changes?: unknown }).changes;
  return typeof changes === 'number' ? changes : 0;
}

/** One manifest object: the exact immutable identity of a staged figure. */
export type ManifestObject = {
  readonly ordinal: number;
  readonly r2Key: string;
  readonly byteSize: number;
  readonly sha256: string;
  readonly contentType: string;
};

/** The arguments `registerDeliveryAttempt` persists. */
export type AttemptIdentity = {
  readonly attemptId: string;
  readonly documentId: string;
  readonly deliveryId: string;
};

const INSERT_ATTEMPT_SQL = `INSERT INTO delivery_staging_attempts
  (id, documentId, deliveryId, state, uploadLeaseExpiresAt, stagingDeadlineAt, cleanupDeadlineAt, createdAt, updatedAt)
  VALUES (?, ?, ?, 'staging', ?, ?, ?, ?, ?)`;

const INSERT_MANIFEST_OBJECT_SQL = `INSERT INTO delivery_staging_objects
  (attemptId, ordinal, r2Key, byteSize, sha256, contentType) VALUES (?, ?, ?, ?, ?, ?)`;

/**
 * Durably registers the attempt and EVERY exact object key before the first
 * put. One batch: the manifest is complete or the attempt does not exist.
 */
export async function registerDeliveryAttempt(
  db: CleanupDatabase,
  identity: AttemptIdentity,
  objects: readonly ManifestObject[],
  now: string
): Promise<void> {
  const statements: CleanupStatement[] = [
    db
      .prepare(INSERT_ATTEMPT_SQL)
      .bind(
        identity.attemptId,
        identity.documentId,
        identity.deliveryId,
        isoAfter(now, STAGING_LEASE_SECONDS),
        isoAfter(now, STAGING_MAX_LIFETIME_SECONDS),
        isoAfter(now, CLEANUP_BOUND_SECONDS),
        now,
        now
      ),
    ...objects.map((object) =>
      db
        .prepare(INSERT_MANIFEST_OBJECT_SQL)
        .bind(
          identity.attemptId,
          object.ordinal,
          object.r2Key,
          object.byteSize,
          object.sha256,
          object.contentType
        )
    ),
  ];
  await db.batch(statements);
}

const MARK_OBJECT_UPLOADED_SQL =
  'UPDATE delivery_staging_objects SET uploadedAt = ? WHERE attemptId = ? AND ordinal = ?';

/** Records one object's verified put time. */
export async function markObjectUploaded(
  db: CleanupDatabase,
  attemptId: string,
  ordinal: number,
  now: string
): Promise<void> {
  await db.prepare(MARK_OBJECT_UPLOADED_SQL).bind(now, attemptId, ordinal).run();
}

const NOTE_FIRST_STAGED_SQL =
  'UPDATE delivery_staging_attempts SET firstStagedAt = COALESCE(firstStagedAt, ?), updatedAt = ? WHERE id = ?';

/** Retains the first-staging instant, once, as the 24-hour bound's anchor. */
export async function noteFirstStaged(
  db: CleanupDatabase,
  attemptId: string,
  now: string
): Promise<void> {
  await db.prepare(NOTE_FIRST_STAGED_SQL).bind(now, now, attemptId).run();
}

const RENEW_LEASE_SQL =
  "UPDATE delivery_staging_attempts SET uploadLeaseExpiresAt = ?, updatedAt = ? WHERE id = ? AND state = 'staging' AND stagingDeadlineAt > ?";

/**
 * Renews the staging lease, only while the same attempt is still live staging
 * and inside its maximum lifetime. An expired or reclaimed attempt stops
 * writing: this updates nothing for it.
 */
export async function renewStagingLease(
  db: CleanupDatabase,
  attemptId: string,
  now: string
): Promise<void> {
  await db
    .prepare(RENEW_LEASE_SQL)
    .bind(isoAfter(now, STAGING_LEASE_SECONDS), now, attemptId, now)
    .run();
}

const MARK_ATTEMPT_FAILED_SQL =
  "UPDATE delivery_staging_attempts SET state = 'failed', lastError = ?, updatedAt = ? WHERE id = ? AND state IN ('registering', 'staging', 'claimed')";

/** Marks a failed attempt so the next sweep — often the awaited eager one — collects it. */
export async function markAttemptFailed(
  db: CleanupDatabase,
  attemptId: string,
  reason: string,
  now: string
): Promise<void> {
  await db.prepare(MARK_ATTEMPT_FAILED_SQL).bind(reason.slice(0, 500), now, attemptId).run();
}

const COMMIT_ATTEMPT_SQL = `UPDATE delivery_staging_attempts
  SET state = 'committed', updatedAt = ?, claimExpiresAt = NULL, claimedBy = NULL
  WHERE id = ? AND state IN ('registering', 'staging')
    AND uploadLeaseExpiresAt > ? AND stagingDeadlineAt > ?`;

/** The sources a content commit writes, as the caller supplies them. */
export type CommitSource = {
  readonly url: string;
  readonly title: string;
};

/** A figure as the content commit references it: the manifest identity. */
export type CommitFigure = {
  readonly ordinal: number;
  readonly filename: string;
  readonly contentType: string;
  readonly r2Key: string;
  readonly byteSize: number;
  readonly sha256: string;
};

/** Everything the content commit needs, as the delivery handler supplies it. */
export type ContentCommitArgs = {
  readonly attemptId: string;
  readonly documentId: string;
  readonly deliveryId: string;
  readonly localRunId: string;
  readonly writerClientId: string;
  readonly title: string;
  readonly content: string;
  readonly sources: readonly CommitSource[];
  readonly figures: readonly CommitFigure[];
  readonly deliveredAt: string;
  readonly payloadDigestHex: string;
  /**
   * `file_objects` ids already archived for these exact bytes, keyed by
   * `sha256`. `file_objects.content_hash` is UNIQUE, so a figure an earlier
   * delivery already archived reuses that object row instead of inserting a
   * second one; only the `document_assets` join row is new.
   */
  readonly archivedFileObjectIds?: ReadonlyMap<string, string>;
};

const INSERT_COMMIT_SOURCE_SQL =
  "INSERT INTO sources (id, source_kind, document_id, title, url, created_at) VALUES (?, 'web', ?, ?, ?, ?)";

const INSERT_SELF_SOURCE_SQL =
  "INSERT INTO sources (id, source_kind, document_id, title, self_sourced, created_at) VALUES (?, 'document', ?, ?, 1, ?)";

const INSERT_FILE_OBJECT_SQL =
  'INSERT INTO file_objects (id, content_hash, mime_type, byte_size, storage_path, r2_key, original_name, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)';

const INSERT_DOCUMENT_ASSET_SQL =
  'INSERT INTO document_assets (document_id, file_object_id, created_at) VALUES (?, ?, ?)';

const INSERT_DELIVERY_ROW_SQL =
  "INSERT INTO fulcrum_deliveries (deliveryId, localRunId, payloadDigest, documentId, status, deliveredAt, createdAt) VALUES (?, ?, ?, ?, 'delivered', ?, ?)";

/**
 * The ONE content batch's statements, in order: the attempt-commit fence
 * first, then the document, its sources, the passages (whose FTS5 triggers
 * index them in the same transaction), the pending embedding intent, the
 * figure rows with their document joins, and the delivery row. Migration
 * 0002's trigger makes the first statement load-bearing: when the attempt is
 * not live staging — reclaimed, expired, already collected — the document
 * insert aborts and the batch commits nothing.
 */
export function contentCommitStatements(
  db: CleanupDatabase,
  args: ContentCommitArgs
): CleanupStatement[] {
  const createdAt = args.deliveredAt;
  const chunks: PassageChunk[] = chunkDocument(args.content, { title: args.title });
  const sourceRows = (
    args.sources.length > 0
      ? args.sources.map((source) => ({
          id: crypto.randomUUID(),
          url: source.url,
          title: source.title,
          selfSourced: false,
        }))
      : [
          {
            id: crypto.randomUUID(),
            url: null,
            title: args.title,
            selfSourced: true,
          },
        ]
  ) satisfies { id: string; url: string | null; title: string; selfSourced: boolean }[];
  const primarySourceId = sourceRows[0].id;
  const statements: CleanupStatement[] = [
    db.prepare(COMMIT_ATTEMPT_SQL).bind(createdAt, args.attemptId, createdAt, createdAt),
    db
      .prepare(INSERT_DOCUMENT_SQL)
      .bind(args.documentId, args.title, args.content, 'draft', createdAt, args.writerClientId),
    ...sourceRows.map((source) =>
      source.selfSourced
        ? db
            .prepare(INSERT_SELF_SOURCE_SQL)
            .bind(source.id, args.documentId, source.title, createdAt)
        : db
            .prepare(INSERT_COMMIT_SOURCE_SQL)
            .bind(source.id, args.documentId, source.title, source.url, createdAt)
    ),
    ...chunks.map((chunk) =>
      db
        .prepare(INSERT_PASSAGE_SQL)
        .bind(
          crypto.randomUUID(),
          primarySourceId,
          args.documentId,
          chunk.ordinal,
          chunk.text,
          chunk.tokenCount,
          chunk.situatingHeader,
          createdAt
        )
    ),
    ...(chunks.length > 0
      ? [
          db
            .prepare(INSERT_EMBEDDING_JOB_SQL)
            .bind(
              crypto.randomUUID(),
              args.documentId,
              EMBEDDING_SPACE_ID,
              EMBEDDING_SPACE_REVISION,
              createdAt
            ),
        ]
      : []),
    ...(() => {
      // One `file_objects` row per distinct content hash, and one join row per
      // distinct hash: the content address is unique, and a payload may carry
      // the same bytes twice. A hash already archived by an earlier delivery
      // keeps that row and adds only this document's join.
      const idsByHash = new Map<string, string>();
      for (const figure of args.figures) {
        if (idsByHash.has(figure.sha256)) continue;
        idsByHash.set(
          figure.sha256,
          args.archivedFileObjectIds?.get(figure.sha256) ?? crypto.randomUUID()
        );
      }
      return [...idsByHash.entries()].flatMap(([sha256, fileObjectId]) => {
        const figure = args.figures.find((candidate) => candidate.sha256 === sha256);
        if (figure === undefined) return [];
        const assetRow = db
          .prepare(INSERT_DOCUMENT_ASSET_SQL)
          .bind(args.documentId, fileObjectId, createdAt);
        if (args.archivedFileObjectIds?.has(sha256) === true) return [assetRow];
        return [
          db
            .prepare(INSERT_FILE_OBJECT_SQL)
            .bind(
              fileObjectId,
              figure.sha256,
              figure.contentType,
              figure.byteSize,
              figure.r2Key,
              figure.r2Key,
              figure.filename,
              createdAt
            ),
          assetRow,
        ];
      });
    })(),
    db
      .prepare(INSERT_DELIVERY_ROW_SQL)
      .bind(
        args.deliveryId,
        args.localRunId,
        args.payloadDigestHex,
        args.documentId,
        createdAt,
        createdAt
      ),
  ];
  return statements;
}

/** One manifest row as the collector reads it back. */
type ManifestRow = {
  readonly ordinal: number;
  readonly r2Key: string;
  readonly byteSize: number;
  readonly sha256: string;
};

const SELECT_MANIFEST_SQL =
  'SELECT ordinal, r2Key, byteSize, sha256 FROM delivery_staging_objects WHERE attemptId = ?';

const SELECT_ATTEMPT_STATE_SQL =
  'SELECT state, claimedBy FROM delivery_staging_attempts WHERE id = ?';

const SELECT_COMMITTED_REFERENCE_SQL = 'SELECT count(*) AS n FROM file_objects WHERE r2_key = ?';

const MARK_OBJECT_DELETED_SQL =
  'UPDATE delivery_staging_objects SET deletedAt = ? WHERE attemptId = ? AND ordinal = ?';

const COLLECT_ATTEMPT_SQL = `UPDATE delivery_staging_attempts
  SET state = 'collected', lastObservationAt = ?, updatedAt = ?
  WHERE id = ? AND state = 'claimed' AND claimedBy = ?`;

const RECORD_REOPEN_SQL = `UPDATE delivery_staging_attempts
  SET reopenCount = reopenCount + 1, lastObservationAt = ?, updatedAt = ?
  WHERE id = ?`;

/** SHA-256 hex of bytes, compared against the manifest's retained digest. */
async function sha256Hex(bytes: Uint8Array<ArrayBuffer>): Promise<string> {
  const hash = await crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(hash)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

/** What one object's verify-and-delete pass concluded. */
type ObjectOutcome =
  | { readonly kind: 'absent' }
  | { readonly kind: 'deleted' }
  | { readonly kind: 'unresolved'; readonly reason: string };

/**
 * Verifies one object against its manifest identity and deletes it. Physical
 * absence counts; a digest or identity mismatch stays unresolved for review;
 * any dependency error is an unresolved outcome, never "treated as zero".
 */
async function verifyAndDeleteObject(
  files: CleanupFiles,
  manifest: ManifestRow
): Promise<ObjectOutcome> {
  try {
    const present = await files.head(manifest.r2Key);
    if (present === null) return { kind: 'absent' };
    if (present.size !== manifest.byteSize) {
      return {
        kind: 'unresolved',
        reason: `${manifest.r2Key} holds ${String(present.size)} bytes, the manifest retained ${String(manifest.byteSize)}`,
      };
    }
    const object = await files.get(manifest.r2Key);
    if (object === null) return { kind: 'absent' };
    const bytes = new Uint8Array(await object.arrayBuffer());
    const digest = await sha256Hex(bytes);
    if (digest !== manifest.sha256) {
      return {
        kind: 'unresolved',
        reason: `${manifest.r2Key} digests to ${digest}, the manifest retained ${manifest.sha256}`,
      };
    }
    await files.delete(manifest.r2Key);
    const after = await files.head(manifest.r2Key);
    if (after !== null) {
      return { kind: 'unresolved', reason: `${manifest.r2Key} still reads after its deletion` };
    }
    return { kind: 'deleted' };
  } catch (error) {
    return {
      kind: 'unresolved',
      reason: `${manifest.r2Key} could not be verified or deleted: ${error instanceof Error ? error.message : String(error)}`,
    };
  }
}

/** The state one attempt's collection reached. */
type CollectOutcome =
  | { readonly state: 'collected' }
  | { readonly state: 'pending'; readonly reason: string };

/**
 * Collects one claimed attempt: fresh primary-D1 state checks, exact-key
 * verify-and-delete for every manifest object, then the collected tombstone —
 * or a recorded pending reason and durable retry identity.
 */
async function collectAttempt(
  db: CleanupDatabase,
  files: CleanupFiles,
  attemptId: string,
  claimant: string,
  now: string
): Promise<CollectOutcome> {
  // Fresh custody check in primary D1: this sweep still owns the claim, and
  // the attempt is still uncommitted.
  const custody = await db
    .prepare(SELECT_ATTEMPT_STATE_SQL)
    .bind(attemptId)
    .first<{ state: string; claimedBy: string | null }>();
  if (custody === null || custody.state !== 'claimed' || custody.claimedBy !== claimant) {
    return { state: 'pending', reason: `attempt ${attemptId} is no longer claimed by this sweep` };
  }

  // The manifest is the only deletion authority: exact keys, retained digests.
  const manifestAnswers = await db.prepare(SELECT_MANIFEST_SQL).bind(attemptId).all<ManifestRow>();
  const manifest = [...manifestAnswers.results];
  if (manifest.length === 0) {
    return { state: 'pending', reason: `attempt ${attemptId} has no readable manifest rows` };
  }

  for (const object of manifest) {
    // Deletion authority: a key a committed figure references is never touched.
    const committed = await db
      .prepare(SELECT_COMMITTED_REFERENCE_SQL)
      .bind(object.r2Key)
      .first<{ n: number }>();
    if (committed !== null && Number(committed.n) > 0) {
      return {
        state: 'pending',
        reason: `attempt ${attemptId} object ${object.r2Key} is referenced by a committed figure; collection stopped`,
      };
    }
    const outcome = await verifyAndDeleteObject(files, object);
    if (outcome.kind === 'unresolved') return { state: 'pending', reason: outcome.reason };
    if (outcome.kind === 'deleted') {
      await db.prepare(MARK_OBJECT_DELETED_SQL).bind(now, attemptId, object.ordinal).run();
    }
  }

  const settled = await db.prepare(COLLECT_ATTEMPT_SQL).bind(now, now, attemptId, claimant).run();
  if (changesOf(settled) === 0) {
    return { state: 'pending', reason: `attempt ${attemptId} could not settle as collected` };
  }
  return { state: 'collected' };
}

const SELECT_DUE_ATTEMPTS_SQL = `SELECT id FROM delivery_staging_attempts
 WHERE state = 'failed'
    OR (state IN ('registering', 'staging') AND (uploadLeaseExpiresAt < ? OR stagingDeadlineAt < ?))
    OR (state = 'claimed' AND claimExpiresAt < ?)
 ORDER BY cleanupDeadlineAt
 LIMIT ?`;

const CLAIM_ATTEMPT_SQL = `UPDATE delivery_staging_attempts
  SET state = 'claimed', claimedBy = ?, claimExpiresAt = ?, updatedAt = ?
  WHERE id = ? AND state <> 'committed' AND state <> 'collected'
    AND (state = 'failed'
         OR (state IN ('registering', 'staging') AND (uploadLeaseExpiresAt < ? OR stagingDeadlineAt < ?))
         OR (state = 'claimed' AND claimExpiresAt < ?))`;

const SELECT_TOMBSTONE_KEYS_SQL = `SELECT o.attemptId AS attemptId, o.ordinal AS ordinal,
       o.r2Key AS r2Key, o.byteSize AS byteSize, o.sha256 AS sha256
  FROM delivery_staging_attempts a
  JOIN delivery_staging_objects o ON o.attemptId = a.id
 WHERE a.state = 'collected'
 ORDER BY a.lastObservationAt, a.id, o.ordinal
 LIMIT ?`;

const SELECT_DEADLINE_BREACHES_SQL = `SELECT id FROM delivery_staging_attempts
 WHERE state NOT IN ('committed', 'collected') AND cleanupDeadlineAt < ?
 LIMIT ?`;

/** The honest result of one sweep: what was collected, reopened, unresolved. */
export type SweepResult = {
  readonly collected: string[];
  readonly reopened: string[];
  readonly pending: readonly { readonly attemptId: string; readonly reason: string }[];
  readonly deadlineBreaches: readonly string[];
};

/**
 * The one recovery sweep, shared by the delivery handler's eager path and the
 * Worker's scheduled handler: claim due attempts, collect them exactly, rescan
 * collected tombstones for late reappearing bytes, and report deadline
 * breaches as breaches — never as capacity claims.
 */
export async function runDeliveryCleanupSweep(
  db: CleanupDatabase,
  files: CleanupFiles,
  now: string
): Promise<SweepResult> {
  const claimant = `sweep-${crypto.randomUUID()}`;
  const collected: string[] = [];
  const reopened: string[] = [];
  const pending: { attemptId: string; reason: string }[] = [];

  // One indexed page of due attempts, earliest cleanup deadline first.
  const dueAnswers = await db
    .prepare(SELECT_DUE_ATTEMPTS_SQL)
    .bind(now, now, now, SWEEP_PAGE)
    .all<{ id: string }>();
  for (const due of dueAnswers.results) {
    const attemptId = due.id;
    const claimed = await db
      .prepare(CLAIM_ATTEMPT_SQL)
      .bind(claimant, isoAfter(now, CLAIM_LEASE_SECONDS), now, attemptId, now, now, now)
      .run();
    if (changesOf(claimed) === 0) continue;
    const outcome = await collectAttempt(db, files, attemptId, claimant, now);
    if (outcome.state === 'collected') collected.push(attemptId);
    else pending.push({ attemptId, reason: outcome.reason });
  }

  // Tombstone reconciliation: retained manifests are rescanned every sweep, so
  // an already-issued put completing after a delete cannot hide.
  const tombstoneAnswers = await db
    .prepare(SELECT_TOMBSTONE_KEYS_SQL)
    .bind(RESCAN_PAGE)
    .all<{ attemptId: string; ordinal: number; r2Key: string; byteSize: number; sha256: string }>();
  const reopenedAttempts = new Set<string>();
  for (const row of tombstoneAnswers.results) {
    const outcome = await verifyAndDeleteObject(files, row);
    if (outcome.kind === 'unresolved') {
      pending.push({ attemptId: row.attemptId, reason: outcome.reason });
      continue;
    }
    if (outcome.kind === 'deleted') {
      await db.prepare(MARK_OBJECT_DELETED_SQL).bind(now, row.attemptId, row.ordinal).run();
      if (!reopenedAttempts.has(row.attemptId)) {
        await db.prepare(RECORD_REOPEN_SQL).bind(now, now, row.attemptId).run();
        reopenedAttempts.add(row.attemptId);
      }
      reopened.push(row.r2Key);
    }
  }

  // A missed deadline is reported as a breach, never silently aged away.
  const breachAnswers = await db
    .prepare(SELECT_DEADLINE_BREACHES_SQL)
    .bind(now, SWEEP_PAGE)
    .all<{ id: string }>();
  const deadlineBreaches = breachAnswers.results.map((row) => row.id);

  return { collected, reopened, pending, deadlineBreaches };
}
