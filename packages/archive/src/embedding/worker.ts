/**
 * EMB-002 — the D1-owned embedding worker.
 *
 * One run does three things, in this order: drain the vectors of passages that no
 * longer exist, claim the jobs that are due, and embed them. D1 owns completion —
 * every step is a committed state change — so a run that dies halfway leaves work
 * the next run picks up rather than work nobody remembers.
 *
 * The rules this file keeps:
 *
 * - Claim by lease. A due job is claimed with one predicated `UPDATE` that pushes
 *   `next_attempt_at` 120 seconds out, and the run proceeds only when exactly one
 *   row changed. That is what keeps the request-started run (`ctx.waitUntil`) and
 *   the every-minute cron from embedding the same job twice: the loser's `WHERE`
 *   no longer matches.
 * - Identity is the revision. A job names the document revision it was created
 *   for. If `documents.revision` has moved past it, the job closes `complete` with
 *   `SUPERSEDED_BY_REVISION <n>` and makes no provider or Vectorize call at all,
 *   so a slow stale run can never overwrite the current vector.
 * - Failures are classified, never swallowed. An unknown model or an invalid input
 *   is a permanent rejection: the job ends `failed` with the provider's words and
 *   is never retried. Everything else — a network error, a Vectorize refusal — is
 *   retryable: the job stays `pending`, its attempt count rises, and it becomes due
 *   again after `nextAttemptDelaySeconds(attempts)`. Anything unrecognised is
 *   treated as retryable, because retrying a permanent failure is cheap and
 *   dropping a retryable one loses the save.
 * - No provider, no pretending. When `AI` or `VECTORIZE` is absent — which is the
 *   production block of `wrangler.jsonc` during this sprint — every pending job is
 *   left pending with `EMBEDDING_PROVIDER_UNBOUND`, its attempts and next attempt
 *   untouched, and nothing is thrown: the top-level cron must not fail because a
 *   binding it never had is missing.
 * - One spelling. Migration 0001 ships `attempts`, `embeddingSpaceId`, `lastError`,
 *   `completedAt`; migration 0003 adds `embedding_space_id`, `next_attempt_at`,
 *   `last_error`, `completed_at`. This worker reads and writes the 0003 snake_case
 *   retry state, because `embedding_jobs_due_idx` is `(status, next_attempt_at)`
 *   and a row this worker schedules must be a row that index can see. `attempts`
 *   stays in 0001's spelling: 0003 deliberately did not re-add it, so there is
 *   only one. 0001's `lastError` and `completedAt` are now written by nobody.
 *
 * The module imports nothing from the Workers runtime; `env` is structural, so the
 * same file runs inside workerd and inside the Node proof harness against the real
 * account's Workers AI and Vectorize bindings.
 */
import {
  EMBEDDING_MODEL,
  EMBEDDING_SPACE_ID,
  type EmbeddingDatabase,
  type EmbeddingEnv,
  embedTexts,
  getVectorNamespace,
  MAX_PASSAGES_PER_CALL,
  providerFailureText,
} from './space';

/** The retry ceiling the PRD pins: no job waits longer than this between tries. */
export const RETRY_CAP_SECONDS = 120;

/** The first retry waits ten seconds; every further one doubles. */
export const FIRST_RETRY_SECONDS = 10;

/**
 * How long a claim holds a job.
 *
 * A claimed job's `next_attempt_at` is pushed this far out, so an overlapping run
 * cannot claim it again. It is intentionally the same 120 seconds as the retry
 * cap: one number for "how long an attempt owns its job".
 */
export const CLAIM_LEASE_SECONDS = 120;

/** How many due jobs one pass claims, so a cron run stays bounded. */
export const MAX_JOBS_PER_PASS = 25;

/** How many tombstones one pass drains. Vectorize deletions are per-id calls. */
export const MAX_TOMBSTONES_PER_PASS = 100;

/** How many vectors one upsert sends. Vectorize accepts up to 1000 per call. */
export const MAX_VECTORS_PER_UPSERT = 1000;

/** The `last_error` of a job left pending because the provider is not bound. */
export const EMBEDDING_PROVIDER_UNBOUND = 'EMBEDDING_PROVIDER_UNBOUND';

/** The `last_error` prefix of a job closed because the document moved on. */
export const SUPERSEDED_BY_REVISION = 'SUPERSEDED_BY_REVISION';

/** The `last_error` of a job whose document row no longer exists. */
export const DOCUMENT_MISSING = 'DOCUMENT_MISSING';

/**
 * How long the job waits after `attempts` failed attempts: 10, 20, 40, 80, 120,
 * 120, … Never above `RETRY_CAP_SECONDS`, so a save is either embedded or visibly
 * failed inside the PRD's five-minute readiness bound.
 */
export function nextAttemptDelaySeconds(attempts: number): number {
  const attempt = Number.isFinite(attempts) ? Math.max(1, Math.floor(attempts)) : 1;
  return Math.min(RETRY_CAP_SECONDS, FIRST_RETRY_SECONDS * 2 ** (attempt - 1));
}

/**
 * The provider rejections retrying cannot fix, in the provider's own words.
 *
 * Both were captured from the real Workers AI binding before this function was
 * written:
 *
 * - an unknown model answers `5007: No such model @cf/baai/bge-model-that-does-not-exist or task`
 * - a malformed input answers `3030: invalid input`
 *
 * The numeric codes and the phrases are both matched, because the binding reports
 * them inside `Error.message` and nowhere else (there is no `code` or `status` on
 * the thrown error). Every other message — including every Vectorize error, which
 * arrives as `VECTOR_UPSERT_ERROR (code = …)` — is retryable.
 */
const PERMANENT_PROVIDER_REJECTIONS: readonly RegExp[] = [
  /\b5007\b/,
  /\b3030\b/,
  /no such model/i,
  /invalid input/i,
];

/** True when `message` is a provider rejection that a retry cannot change. */
export function isPermanentProviderError(message: string): boolean {
  return PERMANENT_PROVIDER_REJECTIONS.some((pattern) => pattern.test(message));
}

/** One due job as the claim reads it. */
export type EmbeddingJob = {
  readonly id: string;
  readonly documentId: string;
  readonly documentRevision: number;
  readonly attempts: number;
};

/** The document columns the embedding decisions need. */
type DocumentEmbeddingRow = {
  readonly revision: number | null;
  readonly category: string | null;
  readonly research_type: string | null;
  readonly status: string | null;
};

/** One passage vector on its way to Vectorize. */
type PassageVector = {
  readonly id: string;
  readonly values: readonly number[];
  readonly namespace: string;
  readonly metadata: Record<string, string | number>;
};

/** Splits `items` into runs of at most `size`. */
function chunk<T>(items: readonly T[], size: number): T[][] {
  const runs: T[][] = [];
  for (let start = 0; start < items.length; start += size) {
    runs.push(items.slice(start, start + size));
  }
  return runs;
}

/** An ISO-8601 UTC instant `seconds` after `now`. */
function isoAfter(now: Date, seconds: number): string {
  return new Date(now.getTime() + seconds * 1000).toISOString();
}

/**
 * How many rows a statement changed.
 *
 * D1 answers `run()` with `{ meta: { changes } }`. A shape that does not report a
 * count reads as zero, which makes a claim fail closed: the job is skipped and its
 * lease is untouched, so the work is retried on the next pass instead of being run
 * twice.
 */
function changesOf(answer: unknown): number {
  if (typeof answer !== 'object' || answer === null) return 0;
  const meta = (answer as { readonly meta?: { readonly changes?: unknown } }).meta;
  const changes = meta?.changes;
  return typeof changes === 'number' && Number.isFinite(changes) ? changes : 0;
}

/** The due jobs: pending, and either never scheduled or due now. */
const SELECT_DUE_JOBS_SQL = `SELECT id, documentId, documentRevision, attempts
   FROM embedding_jobs
  WHERE status = 'pending' AND (next_attempt_at IS NULL OR next_attempt_at <= ?)
  ORDER BY createdAt, id
  LIMIT ?`;

/**
 * The lease. Proceeding only when one row changed is what makes two overlapping
 * runs safe: the second run's predicate no longer matches.
 */
const CLAIM_JOB_SQL = `UPDATE embedding_jobs SET next_attempt_at = ?
  WHERE id = ? AND status = 'pending'
    AND (next_attempt_at IS NULL OR next_attempt_at <= ?)`;

/** Reads and claims the jobs that are due now. */
async function claimDueJobs(db: EmbeddingDatabase, now: Date): Promise<EmbeddingJob[]> {
  const nowIso = now.toISOString();
  const leaseIso = isoAfter(now, CLAIM_LEASE_SECONDS);
  const { results } = await db
    .prepare(SELECT_DUE_JOBS_SQL)
    .bind(nowIso, MAX_JOBS_PER_PASS)
    .all<EmbeddingJob>();

  const claimed: EmbeddingJob[] = [];
  for (const job of results) {
    const answer = await db.prepare(CLAIM_JOB_SQL).bind(leaseIso, job.id, nowIso).run();
    if (changesOf(answer) === 1) claimed.push(job);
  }
  return claimed;
}

/**
 * Leaves every pending job pending with `EMBEDDING_PROVIDER_UNBOUND`.
 *
 * Only `last_error` is written: neither `attempts` nor `next_attempt_at` moves, so
 * a job that was waiting out a backoff keeps its schedule, and a return of the
 * binding resumes exactly where it stopped.
 */
async function markProviderUnbound(db: EmbeddingDatabase): Promise<void> {
  await db
    .prepare(`UPDATE embedding_jobs SET last_error = ? WHERE status = 'pending'`)
    .bind(EMBEDDING_PROVIDER_UNBOUND)
    .run();
}

/** The tombstone ids one pass is willing to drain, oldest first. */
async function dueTombstones(db: EmbeddingDatabase): Promise<string[]> {
  const { results } = await db
    .prepare('SELECT passage_id FROM vector_tombstones ORDER BY created_at, passage_id LIMIT ?')
    .bind(MAX_TOMBSTONES_PER_PASS)
    .all<{ passage_id: string }>();
  return results.map((row) => row.passage_id);
}

/**
 * Deletes the vectors of passages that are gone, then forgets their tombstones.
 *
 * The order is the point: the row is deleted only after Vectorize accepted the
 * call, so a Vectorize failure leaves the tombstone in place and the next pass
 * retries it. `deleteByIds` is idempotent, so a retry after a timeout is safe.
 */
async function drainTombstones(env: EmbeddingEnv): Promise<void> {
  const vectorize = env.VECTORIZE;
  if (vectorize === undefined) return;
  const ids = await dueTombstones(env.DB);
  if (ids.length === 0) return;

  const namespace = await getVectorNamespace(env.DB);
  await vectorize.deleteByIds(ids, { namespace });
  await env.DB.batch(
    ids.map((id) => env.DB.prepare('DELETE FROM vector_tombstones WHERE passage_id = ?').bind(id))
  );
}

/** Closes a job `complete` and records why. */
async function closeComplete(
  db: EmbeddingDatabase,
  job: EmbeddingJob,
  now: Date,
  lastError: string | null
): Promise<void> {
  await db
    .prepare(
      `UPDATE embedding_jobs
          SET status = 'complete',
              attempts = attempts + 1,
              completed_at = ?,
              next_attempt_at = NULL,
              last_error = ?,
              embedding_space_id = COALESCE(embedding_space_id, ?)
        WHERE id = ?`
    )
    .bind(now.toISOString(), lastError, EMBEDDING_SPACE_ID, job.id)
    .run();
}

/** The metadata one passage vector carries. `is_public` is deliberately absent. */
function vectorMetadata(
  documentId: string,
  revision: number,
  document: DocumentEmbeddingRow
): Record<string, string | number> {
  const metadata: Record<string, string | number> = {
    documentId,
    revision,
    embeddingSpaceId: EMBEDDING_SPACE_ID,
  };
  const category = document.category;
  const researchType = document.research_type;
  const status = document.status;
  if (typeof category === 'string' && category !== '') metadata.category = category;
  if (typeof researchType === 'string' && researchType !== '') {
    metadata.research_type = researchType;
  }
  if (typeof status === 'string' && status !== '') metadata.status = status;
  return metadata;
}

/**
 * Embeds one claimed job, or records why it did not.
 *
 * Throws only for failures the caller classifies; every "nothing to do" outcome is
 * a committed state change.
 */
async function embedOneJob(
  env: EmbeddingEnv,
  job: EmbeddingJob,
  model: string,
  now: Date
): Promise<void> {
  const db = env.DB;
  const document = await db
    .prepare('SELECT revision, category, research_type, status FROM documents WHERE id = ?')
    .bind(job.documentId)
    .first<DocumentEmbeddingRow>();

  if (document === null || document === undefined) {
    // The document row is gone, so its passages are gone with it and the AFTER
    // DELETE trigger has already queued the vector deletions. Nothing to embed.
    await closeComplete(db, job, now, DOCUMENT_MISSING);
    return;
  }

  const currentRevision = Number(document.revision ?? job.documentRevision);
  if (currentRevision !== Number(job.documentRevision)) {
    // The document moved on: this job's vectors would be stale on arrival.
    await closeComplete(db, job, now, `${SUPERSEDED_BY_REVISION} ${String(currentRevision)}`);
    return;
  }

  const { results } = await db
    .prepare('SELECT id, text FROM passages WHERE document_id = ? ORDER BY ordinal, id')
    .bind(job.documentId)
    .all<{ id: string; text: string }>();

  if (results.length === 0) {
    // A document with no passages has nothing to embed and needs no provider call.
    await closeComplete(db, job, now, null);
    return;
  }

  const vectorize = env.VECTORIZE;
  if (vectorize === undefined) {
    // Unreachable from `runEmbeddingJobs`, which checks both bindings first; kept
    // so a direct caller cannot write half a document's vectors.
    throw new Error(`${EMBEDDING_PROVIDER_UNBOUND} Vectorize binding is absent`);
  }

  const namespace = await getVectorNamespace(db);
  const metadata = vectorMetadata(job.documentId, currentRevision, document);
  const vectors: PassageVector[] = [];

  for (const run of chunk(results, MAX_PASSAGES_PER_CALL)) {
    const embeddings = await embedTexts(
      env,
      run.map((passage) => passage.text),
      model
    );
    run.forEach((passage, index) => {
      const values = embeddings[index];
      if (values === undefined) {
        throw new Error(`the provider answered no vector for passage ${passage.id}`);
      }
      vectors.push({ id: passage.id, values, namespace, metadata });
    });
  }

  for (const run of chunk(vectors, MAX_VECTORS_PER_UPSERT)) {
    await vectorize.upsert(run.map((vector) => ({ ...vector })));
  }

  await closeComplete(db, job, now, null);
}

/**
 * Records one job's failure: permanent rejections end the job, everything else
 * schedules the next attempt.
 *
 * Both updates are predicated on `status = 'pending'`, so a run that lost its lease
 * to a slower winner cannot resurrect or fail a job somebody else already settled.
 */
async function recordFailure(
  db: EmbeddingDatabase,
  job: EmbeddingJob,
  error: unknown,
  now: Date
): Promise<void> {
  const message = providerFailureText(error).slice(0, 1000);

  if (isPermanentProviderError(message)) {
    await db
      .prepare(
        `UPDATE embedding_jobs
            SET status = 'failed',
                attempts = attempts + 1,
                next_attempt_at = NULL,
                last_error = ?
          WHERE id = ? AND status = 'pending'`
      )
      .bind(message, job.id)
      .run();
    return;
  }

  const attempts = Number(job.attempts ?? 0) + 1;
  await db
    .prepare(
      `UPDATE embedding_jobs
          SET attempts = attempts + 1,
              next_attempt_at = ?,
              last_error = ?
        WHERE id = ? AND status = 'pending'`
    )
    .bind(isoAfter(now, nextAttemptDelaySeconds(attempts)), message, job.id)
    .run();
}

/**
 * One embedding pass: drain, claim, embed.
 *
 * Called under `ctx.waitUntil` after each `/mcp` request and from the scheduled
 * handler beside DOOR-014's recovery sweep. Both callers are accelerators — the
 * durable state D1 holds is what actually finishes a job, so an interrupted run
 * costs a delay, never a document.
 */
export async function runEmbeddingJobs(
  env: EmbeddingEnv,
  opts: { readonly model?: string; readonly now?: Date } = {}
): Promise<void> {
  if (env.AI === undefined || env.VECTORIZE === undefined) {
    await markProviderUnbound(env.DB);
    return;
  }

  await drainTombstones(env);

  const now = opts.now ?? new Date();
  const model = opts.model ?? EMBEDDING_MODEL;
  for (const job of await claimDueJobs(env.DB, now)) {
    try {
      await embedOneJob(env, job, model, now);
    } catch (error) {
      await recordFailure(env.DB, job, error, now);
    }
  }
}
