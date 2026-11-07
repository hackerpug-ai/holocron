/**
 * EMB-002 — the D1-owned embedding worker, proven against the real account.
 *
 * Every case here drives real services. Workers AI (`@cf/baai/bge-large-en-v1.5`)
 * and the preview Vectorize index (`holocron-archive-passages-preview`) arrive
 * through Wrangler's `getPlatformProxy` with `remoteBindings: true`, which opens
 * a real remote-binding session and hands back the real bindings; D1 is the
 * run-scoped local database each case creates for itself with the package's own
 * migrations applied. Nothing is mocked, nothing is recorded and nothing is
 * skipped: with no Cloudflare login the account cases fail closed with the CLI's
 * own words.
 *
 * The rules this file keeps:
 *
 * - One throwaway state directory per case (`createLocalArchive()`), never the
 *   shared `.wrangler` state. `CLOUDFLARE_ENV=preview` is set once at load so the
 *   CLI seeds, the door boot and the platform proxy all resolve the SAME preview
 *   D1 and the same preview AI/Vectorize bindings. Without it the seeds would
 *   land in the production database and every read would find nothing.
 * - Seeding is real D1 writes through the pinned Wrangler CLI, exactly the rows
 *   `store_document`'s one batch writes (document, source, passages, their FTS
 *   rows via the trigger, and one pending `embedding_jobs` row). Nothing is
 *   inserted through a fabricated binding.
 * - Vectorize applies writes asynchronously, so every read that waits on one
 *   polls with a 300 second ceiling (the PRD's 5-minute readiness bound) instead
 *   of reading once straight after an upsert.
 * - AC-2 is the only case that boots the Worker, and it never calls
 *   `runEmbeddingJobs` itself: the request-time `ctx.waitUntil` start is what has
 *   to reach `complete`, so the case can only poll.
 *
 * The two-spellings decision (EMB-001 review, F-EMB-001-2): migration 0001 ships
 * `attempts`, `embeddingSpaceId`, `lastError`, `completedAt`; migration 0003 adds
 * `embedding_space_id`, `next_attempt_at`, `last_error`, `completed_at`. The
 * worker reads and writes the 0003 snake_case columns for the retry state —
 * `next_attempt_at`, `last_error`, `completed_at`, `embedding_space_id` — because
 * the due index `(status, next_attempt_at)` has to see the rows it schedules, and
 * `attempts` stays in 0001's spelling because that is the only one that exists.
 * `SELECT *` readbacks below name the columns they assert so a re-spelling shows
 * up as a failure instead of silently passing.
 */
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { describe, expect, it } from 'vitest';
import { queryVectors } from '../../src/embedding/query';
import {
  type AiBinding,
  EMBEDDING_DIMENSIONS,
  EMBEDDING_SPACE_ID,
  type EmbeddingDatabase,
  type EmbeddingStatement,
  embedQuery,
  getVectorNamespace,
  type VectorizeBinding,
} from '../../src/embedding/space';
import {
  CLAIM_LEASE_SECONDS,
  EMBEDDING_PROVIDER_UNBOUND,
  nextAttemptDelaySeconds,
  runEmbeddingJobs,
} from '../../src/embedding/worker';
import { connectClient, createLocalArchive, startDoor } from '../harness/door-harness';
import { type D1Row, d1Rows, holo } from '../harness/holo-cli';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ARCHIVE_DIR = path.resolve(HERE, '../..');
const REPO_ROOT = path.resolve(ARCHIVE_DIR, '../..');
const WRANGLER_CONFIG = path.join(ARCHIVE_DIR, 'wrangler.jsonc');

/**
 * The PRD's readiness bound: a save is findable within five minutes. Every wait
 * on Vectorize polls against this ceiling rather than reading once.
 */
const READINESS_CEILING_MS = 300_000;
/** How often a polling read wakes up. Vectorize settles in seconds, not minutes. */
const POLL_INTERVAL_MS = 5_000;
/** One case's own timeout: a 300 second ceiling plus setup and teardown. */
const CASE_TIMEOUT_MS = 360_000;

/**
 * The preview stack, selected for the whole file.
 *
 * The CLI lanes, the door boot and `getPlatformProxy` each resolve their own
 * environment; `CLOUDFLARE_ENV` is the one switch all three honour (wrangler
 * reads it as the default `--env`), so the seed, the Worker and the proof's
 * bindings can never end up on different databases.
 */
process.env.CLOUDFLARE_ENV = 'preview';

/**
 * The sentences the worlds are built from. They are deliberately far apart in
 * meaning so "its own text finds it at rank 1" is a statement about the retrieval
 * and not about two passages that happen to be near neighbours.
 */
const CAPE_SORREL = 'The heliograph relay at Cape Sorrel flashed its last message in 1911.';
const CAPE_SORREL_2 = 'A copper kettledrum was beaten at noon to mark the end of the market.';
const GLACIER = 'Glacier meltwater feeds the Kangerlussuaq fjord every July.';
const FJORD = 'The Kangerlussuaq fjord carries glacier meltwater to the sea every July.';
const UNKNOWN_MODEL = '@cf/baai/bge-model-that-does-not-exist';

/**
 * The `pending_job_vectorize_missing` world's namespace: 100 bytes, past
 * Vectorize's 64-byte cap.
 *
 * AC-4 needs "the provider answers and Vectorize refuses". A live Vectorize
 * binding cannot be made to name an index that does not exist — the account
 * validates a remote-binding session's bindings and answers
 * `10159 Vectorize binding 'VECTORIZE' references index … which was not found`,
 * so the session (and therefore `getPlatformProxy`, and therefore `wrangler dev`)
 * never starts, and no test-only wrangler config can put a missing index in front
 * of the worker. The refusal is made real a different way instead: this namespace
 * is what D1 holds, the worker reads it, and the real Vectorize rejects the
 * upsert with `VECTOR_UPSERT_ERROR (code = 40013) … max is 64 bytes`. Same shape
 * of failure — a real Vectorize refusal the worker must classify as retryable —
 * with no fake anywhere.
 */
const OVERLONG_NAMESPACE = `ns-${'a'.repeat(97)}`;

/** The pinned wrangler: the package's own install, or the workspace-hoisted one. */
function wranglerBin(): string {
  const local = path.join(ARCHIVE_DIR, 'node_modules', '.bin', 'wrangler');
  return existsSync(local) ? local : path.join(REPO_ROOT, 'node_modules', '.bin', 'wrangler');
}

/** A SQL string literal with single quotes doubled, so a seed cannot be injected. */
function sqlText(value: string): string {
  return `'${value.replace(/'/g, "''")}'`;
}

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Writes one observation line into the run's own output.
 *
 * These are the case's evidence, not decoration: the GREEN log has to carry the
 * `embedding_jobs` rows and the Vectorize read-backs a reader can check against
 * the acceptance criteria, because an assertion that only fails tells nobody what
 * the index actually held. No secret, token or bearer is ever passed here.
 */
function observe(caseToken: string, label: string, payload: unknown): void {
  console.log(`[${caseToken}] ${label} ${JSON.stringify(payload)}`);
}

/**
 * Runs one statement against the case's local D1 through the pinned CLI.
 *
 * This is the seed path every world uses: real `wrangler d1 execute --local`
 * against the same `--persist-to` directory the harness migrated and the platform
 * proxy opens. It throws with the CLI's own words when the write is refused, so a
 * seed that silently did not land can never look like a passing case.
 */
function executeSql(persistTo: string, sql: string): void {
  const answer = spawnSync(
    wranglerBin(),
    ['d1', 'execute', 'DB', '--local', '--persist-to', persistTo, '--json', '--command', sql],
    {
      cwd: ARCHIVE_DIR,
      encoding: 'utf8',
      env: { ...process.env, CI: '1', WRANGLER_SEND_METRICS: 'false' },
      timeout: 60_000,
    }
  );
  const output = `${answer.stdout ?? ''}${answer.stderr ?? ''}`;
  if (answer.status !== 0) {
    throw new Error(`wrangler d1 execute exited ${String(answer.status)} for ${sql}\n${output}`);
  }
  if (/"success"\s*:\s*false/.test(output)) {
    throw new Error(`wrangler d1 execute reported a failure for ${sql}\n${output}`);
  }
}

/** Polls `read` until `holds` or the ceiling runs out, and returns the last value. */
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

/**
 * A latch that holds one provider call open until the case opens it.
 */
type Gate = { readonly promise: Promise<void>; readonly open: () => void };

/** A gate that starts closed. */
function createGate(): Gate {
  let open: () => void = () => {};
  const promise = new Promise<void>((resolve) => {
    open = resolve;
  });
  return { promise, open };
}

/**
 * The real Workers AI binding with one of its calls held open.
 *
 * This holds a real call; it does not stand in for one. The same model and the
 * same texts still reach Workers AI and the provider's own vectors come back, so
 * the pass being observed is the pass production runs. The hold is what makes a
 * pass that outlives its 120 second claim reproducible against real services: the
 * case reads D1 and starts a competing run while this pass is provably between
 * one of its own steps, where no sleep and no timing guess could place it.
 *
 * `holdAt` is 1-based: 1 holds before the first provider call (the pass has
 * claimed and is about to embed), 2 holds before the second (the pass has crossed
 * a batch boundary and can be observed mid-pass).
 */
function holdProviderCall(
  real: AiBinding,
  holdAt: number,
  gate: Gate,
  reached?: () => void
): AiBinding {
  let calls = 0;
  return {
    async run(model, input) {
      calls += 1;
      if (calls === holdAt) {
        reached?.();
        await gate.promise;
      }
      return real.run(model, input);
    },
  };
}

/**
 * A promise that resolves when `fire()` is called, beside its resolver.
 *
 * A latch is what makes "the pass is at this step now" an observation instead of
 * a sleep: the case waits for the pass's own call to reach the named point.
 */
function createLatch(): { readonly promise: Promise<void>; readonly fire: () => void } {
  let fire: () => void = () => {};
  const promise = new Promise<void>((resolve) => {
    fire = resolve;
  });
  return { promise, fire };
}

/**
 * The real Workers AI binding with one of its calls held open, and a count of the
 * calls the pass actually made.
 *
 * The same hold as `holdProviderCall`, with the count: "the pass sent no further
 * provider call once it lost its claim" is a statement about the calls the pass
 * made, and only a count can make it.
 */
function holdAndCountProviderCall(
  real: AiBinding,
  holdAt: number,
  gate: Gate,
  reached?: () => void
): { readonly binding: AiBinding; readonly calls: () => number } {
  let calls = 0;
  return {
    binding: {
      async run(model, input) {
        calls += 1;
        if (calls === holdAt) {
          reached?.();
          await gate.promise;
        }
        return real.run(model, input);
      },
    },
    calls: () => calls,
  };
}

/**
 * The real Vectorize binding with a record of the refusal one pass received.
 *
 * No call is replaced: every method is the binding's own, `upsert` is only
 * watched, and whatever the service threw is rethrown untouched. The record is
 * what lets a case prove the failure path ran on a REAL refusal instead of
 * inferring it from a row that happened not to move.
 */
function recordUpsertRefusal(real: VectorizeBinding): {
  readonly binding: VectorizeBinding;
  readonly refusal: () => string | null;
} {
  let refusal: string | null = null;
  return {
    binding: {
      query: (vector, options) => real.query(vector, options),
      getByIds: (ids, options) => real.getByIds(ids, options),
      deleteByIds: (ids, options) => real.deleteByIds(ids, options),
      async upsert(vectors) {
        try {
          return await real.upsert(vectors);
        } catch (error) {
          refusal = error instanceof Error ? error.message : String(error);
          throw error;
        }
      },
    },
    refusal: () => refusal,
  };
}

/** One write as the observing database saw it: the SQL, and the rows it changed. */
type WriteRecord = { readonly sql: string; readonly changed: number };

/** How many rows a `run()` answer changed, read the way the worker reads it. */
function changedRows(answer: unknown): number {
  if (typeof answer !== 'object' || answer === null) return 0;
  const meta = (answer as { readonly meta?: { readonly changes?: unknown } }).meta;
  const changes = meta?.changes;
  return typeof changes === 'number' && Number.isFinite(changes) ? changes : 0;
}

/**
 * The real D1 binding with a log of the rows each write changed.
 *
 * This adds no behaviour: every statement is the binding's own prepared
 * statement, `batch()` receives those same statements, and every result is the
 * binding's own. It records only what `run()` reported, which is how a case can
 * state "this settlement changed no rows" as a fact rather than inferring it from
 * a later read — and how a case fails if the settlement never ran at all.
 */
function observingDatabase(real: EmbeddingDatabase, writes: WriteRecord[]): EmbeddingDatabase {
  const originals = new WeakMap<object, EmbeddingStatement>();
  const observe = (sql: string, statement: EmbeddingStatement): EmbeddingStatement => {
    const observed: EmbeddingStatement = {
      bind: (...values: readonly unknown[]) => observe(sql, statement.bind(...values)),
      first: <T>() => statement.first<T>(),
      all: <T>() => statement.all<T>(),
      run: async () => {
        const answer = await statement.run();
        writes.push({ sql, changed: changedRows(answer) });
        return answer;
      },
    };
    originals.set(observed, statement);
    return observed;
  };
  return {
    prepare: (sql: string) => observe(sql, real.prepare(sql)),
    batch: (statements: readonly EmbeddingStatement[]) =>
      real.batch(statements.map((statement) => originals.get(statement) ?? statement)),
  };
}

/** The `closeComplete` write: the only statement that sets `status = 'complete'`. */
function isCloseComplete(sql: string): boolean {
  return sql.includes("status = 'complete'");
}

/** The retryable `recordFailure` re-arm: `attempts + 1`, a new instant, no status. */
function isRetryRearm(sql: string): boolean {
  return (
    sql.includes('attempts = attempts + 1') &&
    !isCloseComplete(sql) &&
    !sql.includes("status = 'failed'")
  );
}

/** The between-batch re-arm; the claim is the one that also tests `IS NULL`. */
function isClaimRenewal(sql: string): boolean {
  return sql.includes('SET next_attempt_at = ?') && !sql.includes('next_attempt_at IS NULL');
}

/** The bindings a platform proxy must hand over for this task's proof. */
type PlatformBindings = {
  readonly DB: EmbeddingDatabase;
  readonly AI: AiBinding;
  readonly VECTORIZE: VectorizeBinding;
};

type OpenedPlatform = {
  readonly bindings: PlatformBindings;
  readonly dispose: () => Promise<void>;
};

/**
 * Opens the real bindings for one run-scoped archive.
 *
 * `remoteBindings: true` is what makes this the real account: the Vectorize and
 * Workers AI bindings are proxied to the live services for the preview index,
 * while D1 stays the local sqlite the CLI seeded. `persist.path` points at the
 * `v3` directory wrangler writes under `--persist-to`, which is the same root the
 * harness's `wrangler d1 migrations apply` filled.
 */
async function openPlatform(persistTo: string): Promise<OpenedPlatform> {
  const { getPlatformProxy } = await import('wrangler');
  const proxy = await getPlatformProxy({
    configPath: WRANGLER_CONFIG,
    environment: 'preview',
    persist: { path: path.join(persistTo, 'v3') },
    remoteBindings: true,
  });
  const bindings = proxy.env as unknown as PlatformBindings;
  return { bindings, dispose: async () => proxy.dispose() };
}

/** One `embedding_jobs` row as these proofs read it. */
type JobRow = {
  readonly id: string;
  readonly status: string;
  readonly attempts: number;
  readonly last_error: string | null;
  readonly next_attempt_at: string | null;
  readonly completed_at: string | null;
  readonly embedding_space_id: string | null;
};

/** Reads the named jobs through the real D1 binding, retry columns spelled out. */
async function readJobs(bindings: PlatformBindings, jobIds: readonly string[]): Promise<JobRow[]> {
  const placeholders = jobIds.map(() => '?').join(', ');
  const { results } = await bindings.DB.prepare(
    `SELECT id, status, attempts, last_error, next_attempt_at, completed_at, embedding_space_id
       FROM embedding_jobs WHERE id IN (${placeholders}) ORDER BY createdAt, id`
  )
    .bind(...jobIds)
    .all<JobRow>();
  return [...results];
}

/**
 * Drives `runEmbeddingJobs` the way production does — repeatedly, on a timer —
 * until none of the named jobs is still pending.
 *
 * A run that hits a retryable failure leaves the job pending with a 10 second
 * backoff, so calling once would misreport "not embeddable" as "not embedded".
 * The 300 second ceiling is the PRD's readiness bound and the real statement of
 * what "eventually finds it" means.
 */
async function driveUntilSettled(
  bindings: PlatformBindings,
  jobIds: readonly string[],
  options: { readonly model?: string } = {}
): Promise<JobRow[]> {
  const deadline = Date.now() + READINESS_CEILING_MS;
  let rows = await readJobs(bindings, jobIds);
  while (rows.some((row) => row.status === 'pending')) {
    await runEmbeddingJobs(bindings, options);
    rows = await readJobs(bindings, jobIds);
    if (rows.some((row) => row.status === 'pending')) {
      if (Date.now() >= deadline) {
        throw new Error(
          `a job was still pending after ${READINESS_CEILING_MS}ms: ${JSON.stringify(rows)}`
        );
      }
      await sleep(POLL_INTERVAL_MS);
    }
  }
  return rows;
}

/** One vector as Vectorize returns it through the binding's own read-back. */
type ReadBackVector = {
  readonly id: string;
  readonly values?: readonly number[];
  readonly namespace?: string;
  readonly metadata?: Record<string, string | number | boolean>;
};

/** Reads vectors by id inside the archive's namespace. Vectorize settles async. */
function readVectors(
  bindings: PlatformBindings,
  ids: readonly string[],
  namespace: string
): Promise<ReadBackVector[]> {
  return bindings.VECTORIZE.getByIds([...ids], { namespace }) as Promise<ReadBackVector[]>;
}

/** The `topK`-ranked ids of one semantic query, read through the product helper. */
async function rankedIds(
  bindings: PlatformBindings,
  text: string,
  topK = 5
): Promise<{ id: string; score: number }[]> {
  const vector = await embedQuery(bindings, text);
  return queryVectors(bindings, vector, { topK });
}

/** One passage as a world seeds it. */
type SeedPassage = { readonly id: string; readonly text: string };

/** One pending job as a world seeds it. */
type SeedJob = {
  readonly id: string;
  readonly documentRevision: number;
  readonly createdAt: string;
  /** `embeddingSpaceId` (0001's spelling) — the space the intent names. */
  readonly embeddingSpaceId?: string | null;
  /** `embeddingSpaceRevision` (NOT NULL in 0001) — the intent's space revision. */
  readonly embeddingSpaceRevision?: string;
};

/**
 * Seeds one document exactly as `store_document`'s single batch would: the
 * document row, its one source row, every passage (whose FTS5 trigger writes the
 * index rows in the same statement) and one pending `embedding_jobs` row per
 * listed revision.
 *
 * Only the columns the door writes (plus the revision/job columns this task
 * reads) are set. `embedding_space_id` is written when the world pins a space and
 * left NULL when it wants the save path's own shape — a job with no space id is
 * the pinned space by contract.
 */
function seedDocument(
  persistTo: string,
  world: {
    readonly documentId: string;
    readonly title: string;
    readonly revision: number;
    readonly passages: readonly SeedPassage[];
    readonly jobs: readonly SeedJob[];
    readonly category?: string;
  }
): void {
  const createdAt = '2026-11-01T00:00:00.000Z';
  const sourceId = `src-${world.documentId}`;
  executeSql(
    persistTo,
    `INSERT INTO documents (id, title, content, status, is_public, created_at, revision, category)
     VALUES (${sqlText(world.documentId)}, ${sqlText(world.title)},
             ${sqlText(world.passages.map((passage) => passage.text).join(' '))},
             'draft', 0, '${createdAt}', ${String(world.revision)},
             ${world.category === undefined ? 'NULL' : sqlText(world.category)})`
  );
  executeSql(
    persistTo,
    `INSERT INTO sources (id, source_kind, document_id, title, self_sourced, created_at)
     VALUES (${sqlText(sourceId)}, 'document', ${sqlText(world.documentId)},
             ${sqlText(world.title)}, 1, '${createdAt}')`
  );
  world.passages.forEach((passage, ordinal) => {
    executeSql(
      persistTo,
      `INSERT INTO passages (id, source_id, document_id, ordinal, text, created_at)
       VALUES (${sqlText(passage.id)}, ${sqlText(sourceId)}, ${sqlText(world.documentId)},
               ${String(ordinal)}, ${sqlText(passage.text)}, '${createdAt}')`
    );
  });
  for (const job of world.jobs) {
    executeSql(
      persistTo,
      `INSERT INTO embedding_jobs (id, documentId, documentRevision, embeddingSpaceId,
                                   embeddingSpaceRevision, status, attempts, createdAt, embedding_space_id)
       VALUES (${sqlText(job.id)}, ${sqlText(world.documentId)}, ${String(job.documentRevision)},
               ${job.embeddingSpaceId === undefined || job.embeddingSpaceId === null ? 'NULL' : sqlText(job.embeddingSpaceId)},
               ${sqlText(job.embeddingSpaceRevision ?? String(world.revision))}, 'pending', 0,
               '${job.createdAt}', ${sqlText(EMBEDDING_SPACE_ID)})`
    );
  }
}

/**
 * A run-scoped id fragment.
 *
 * Passage ids become Vectorize vector ids, and Vectorize keeps a deleted or
 * abandoned namespace's vectors, so a fixed id would make the next run's world
 * start *already embedded* — the "no vector before the worker runs" observation
 * would then be false for reasons that have nothing to do with this code. Every
 * world therefore names its rows with a fragment from this run.
 */
function runId(): string {
  return crypto.randomUUID().slice(0, 8);
}

/** The three passages of the Cape Sorrel world, named for one run. */
function capePassages(suffix: string): readonly SeedPassage[] {
  return [
    { id: `pssg-${suffix}-0`, text: CAPE_SORREL },
    { id: `pssg-${suffix}-1`, text: FJORD },
    { id: `pssg-${suffix}-2`, text: CAPE_SORREL_2 },
  ];
}

/** One seeded Cape Sorrel world, by the ids this run gave it. */
type CapeWorld = {
  readonly documentId: string;
  readonly passages: readonly SeedPassage[];
  readonly passageIds: string[];
  readonly jobIds: string[];
};

/** Seeds the unembedded three-passage Cape Sorrel world for this run. */
function seedCapeWorld(persistTo: string): CapeWorld {
  const suffix = runId();
  const documentId = `doc-${suffix}-cape`;
  const passages = capePassages(suffix);
  const jobId = `job-${suffix}-rev1`;
  seedDocument(persistTo, {
    documentId,
    title: 'Cape Sorrel signal station',
    revision: 1,
    passages,
    jobs: [{ id: jobId, documentRevision: 1, createdAt: '2026-11-01T00:00:01.000Z' }],
    category: 'signal-station',
  });
  return {
    documentId,
    passages,
    passageIds: passages.map((passage) => passage.id),
    jobIds: [jobId],
  };
}

describe('EMB-002 — the D1-owned embedding worker', () => {
  it(
    'EMB-002-SAVE-TO-FINDABLE a pending job becomes complete with three 1024-number vectors whose own sentence finds the first passage first',
    async () => {
      const archive = await createLocalArchive();
      const platform = await openPlatform(archive.persistTo);
      try {
        const cape = seedCapeWorld(archive.persistTo);
        const { passageIds, jobIds } = cape;

        // The world starts unembedded: no vector anywhere in the index.
        const before = (await platform.bindings.VECTORIZE.getByIds([
          ...passageIds,
        ])) as ReadBackVector[];
        expect(before, 'the seeded passages have no vector before the worker runs').toHaveLength(0);

        const jobs = await driveUntilSettled(platform.bindings, jobIds);
        const job = jobs[0] as JobRow;
        observe('EMB-002-SAVE-TO-FINDABLE', 'embedding_jobs', jobs);
        expect(job.status, 'the job closed complete').toBe('complete');
        expect(Number(job.attempts), 'the completion counted an attempt').toBeGreaterThanOrEqual(1);
        expect(job.completed_at, 'completed_at (0003 spelling) is written').not.toBeNull();

        const namespace = await getVectorNamespace(platform.bindings.DB);
        const vectors = await until(
          () => readVectors(platform.bindings, passageIds, namespace),
          (found) => found.length === passageIds.length,
          'the three passage vectors'
        );
        expect(vectors, 'one vector per passage').toHaveLength(3);
        observe(
          'EMB-002-SAVE-TO-FINDABLE',
          'vectorize read-back',
          vectors.map((vector) => ({
            id: vector.id,
            namespace: vector.namespace,
            dimensions: vector.values?.length,
            metadata: vector.metadata,
          }))
        );
        for (const vector of vectors) {
          expect(passageIds, `vector ${vector.id} is a passage id`).toContain(vector.id);
          expect(
            vector.values?.length,
            `${vector.id} carries ${EMBEDDING_DIMENSIONS} numbers`
          ).toBe(EMBEDDING_DIMENSIONS);
          expect(vector.namespace, 'the vector lives in the archive namespace').toBe(namespace);
          expect(vector.metadata?.documentId, 'the vector names its document').toBe(
            cape.documentId
          );
          expect(Number(vector.metadata?.revision), 'the vector names its revision').toBe(1);
          expect(vector.metadata?.embeddingSpaceId, 'the vector names its space').toBe(
            EMBEDDING_SPACE_ID
          );
          expect(
            vector.metadata?.is_public,
            'is_public is never a vector metadata field'
          ).toBeUndefined();
        }
        expect(vectors[0]?.metadata?.category, 'the not-null category is carried').toBe(
          'signal-station'
        );

        const ranked = await until(
          () => rankedIds(platform.bindings, CAPE_SORREL),
          (hits) => hits.length > 0 && hits.some((hit) => hit.id === passageIds[0]),
          'the heliograph sentence to find its own passage'
        );
        expect(ranked[0]?.id, 'the heliograph passage ranks first').toBe(passageIds[0]);
        expect(ranked[0]?.score, 'the meaning match is a strong one').toBeGreaterThan(0.7);
        observe('EMB-002-SAVE-TO-FINDABLE', 'queryVectors for the heliograph sentence', ranked);

        // ── the read's own edges, on ONE vector so only the option differs.
        // An empty filter value names no filter, and a page size below the floor
        // is raised to one: neither may change which passages come back. The
        // preview index answers an occasional empty page (the same flake the
        // readiness polls above absorb), so the three reads are taken as one
        // snapshot and re-taken until the baseline and the floored page answered.
        const probe = await until(
          async () => {
            const vector = await embedQuery(platform.bindings, CAPE_SORREL);
            return {
              unfiltered: await queryVectors(platform.bindings, vector, { topK: 5 }),
              filtered: await queryVectors(platform.bindings, vector, {
                topK: 5,
                filter: { category: '' },
              }),
              topKZero: await queryVectors(platform.bindings, vector, { topK: 0 }),
            };
          },
          (snapshot) => snapshot.unfiltered.length > 0 && snapshot.topKZero.length === 1,
          'the probe queries to answer the embedded passages'
        );
        observe('EMB-002-SAVE-TO-FINDABLE', 'queryVectors unfiltered', probe.unfiltered);
        observe('EMB-002-SAVE-TO-FINDABLE', 'queryVectors with an empty category', probe.filtered);
        observe('EMB-002-SAVE-TO-FINDABLE', 'queryVectors with topK 0', probe.topKZero);
        expect(
          probe.filtered.map((hit) => hit.id),
          'an empty category filter answers the same ids in the same order'
        ).toEqual(probe.unfiltered.map((hit) => hit.id));
        expect(probe.topKZero, 'topK 0 is raised to exactly one hit').toHaveLength(1);
        expect(probe.topKZero[0]?.id, 'the one hit is the unfiltered first hit').toBe(
          probe.unfiltered[0]?.id
        );
      } finally {
        await platform.dispose();
        archive.dispose();
      }
    },
    CASE_TIMEOUT_MS
  );

  it(
    'EMB-002-SAVE-REACHES-COMPLETE a store_document through a preview door reaches complete with no cron and no test-side run',
    async () => {
      const archive = await createLocalArchive();
      let door: Awaited<ReturnType<typeof startDoor>> | undefined;
      let client: Client | undefined;
      try {
        const issued = holo(
          ['clients', 'issue', 'emb-agent', '--scopes', 'archive:read,archive:write', '--local'],
          { persistTo: archive.persistTo }
        );
        expect(issued.status, `holo clients issue emb-agent failed: ${issued.stderr}`).toBe(0);
        const secretLines = issued.stdout
          .split('\n')
          .filter((line) => line.startsWith('secret: holo_'));
        expect(secretLines, 'the CLI printed exactly one secret once').toHaveLength(1);
        const secret = (secretLines[0] as string).slice('secret: '.length).trim();

        door = await startDoor({ persistTo: archive.persistTo });
        client = await connectClient(door.url, secret);

        const saved = (await client.callTool({
          name: 'store_document',
          arguments: { title: 'Cape Sorrel signal station', content: CAPE_SORREL },
        })) as { structuredContent?: Record<string, unknown>; isError?: boolean };
        expect(saved.isError, 'the save was admitted').not.toBe(true);
        const structured = saved.structuredContent ?? {};
        expect(structured.embeddingStatus, 'the save answers pending immediately').toBe('pending');
        const documentId = String(structured.documentId);
        expect(documentId.length, 'the save answered a document id').toBeGreaterThan(0);
        observe('EMB-002-SAVE-REACHES-COMPLETE', 'the store_document answer', {
          documentId,
          embeddingStatus: structured.embeddingStatus,
        });

        // Only polling from here: nothing in this case calls runEmbeddingJobs, so
        // the request-time waitUntil start is the only thing that can finish it.
        const jobRow = await until<readonly D1Row[]>(
          async () =>
            d1Rows(
              archive.persistTo,
              `SELECT status, attempts, last_error, completed_at FROM embedding_jobs WHERE documentId = '${documentId}'`
            ),
          (rows) => rows.length === 1 && rows[0]?.status === 'complete',
          'the save-started embedding job to reach complete'
        );
        expect(
          jobRow[0]?.completed_at,
          'completed_at is written by the request-started run'
        ).not.toBe(null);
        observe('EMB-002-SAVE-REACHES-COMPLETE', 'embedding_jobs after the save', jobRow);

        const passageRow = d1Rows(
          archive.persistTo,
          `SELECT id FROM passages WHERE document_id = '${documentId}' ORDER BY ordinal LIMIT 1`
        );
        expect(passageRow.length, 'the save wrote its passage').toBeGreaterThan(0);
        const passageId = String(passageRow[0]?.id);

        // The proof's own bindings read the same Vectorize index the Worker wrote.
        const platform = await openPlatform(archive.persistTo);
        try {
          const ranked = await until(
            () => rankedIds(platform.bindings, CAPE_SORREL),
            (hits) => hits.some((hit) => hit.id === passageId),
            'the request-embedded passage to be findable by meaning'
          );
          expect(ranked[0]?.id, 'the saved passage ranks first').toBe(passageId);
          expect(ranked[0]?.score, 'the meaning match is a strong one').toBeGreaterThan(0.7);
          observe('EMB-002-SAVE-REACHES-COMPLETE', 'queryVectors for the saved sentence', {
            passageId,
            ranked,
          });
        } finally {
          await platform.dispose();
        }
      } finally {
        if (client !== undefined) await client.close();
        if (door !== undefined) await door.stop();
        archive.dispose();
      }
    },
    CASE_TIMEOUT_MS
  );

  it(
    'EMB-002-STALE-REVISION a job for a revision the document has moved past writes nothing and closes as superseded',
    async () => {
      const archive = await createLocalArchive();
      const platform = await openPlatform(archive.persistTo);
      try {
        const suffix = runId();
        const documentId = `doc-${suffix}-glacier`;
        const passageId = `pssg-${suffix}-glacier`;
        const currentJobId = `job-${suffix}-rev2`;
        const staleJobId = `job-${suffix}-rev1`;
        // Revision 2's job is created FIRST and revision 1's second, so a worker
        // that ignored revisions would process the stale one last and overwrite
        // the current vector.
        seedDocument(archive.persistTo, {
          documentId,
          title: 'Kangerlussuaq observations',
          revision: 2,
          passages: [{ id: passageId, text: GLACIER }],
          jobs: [
            { id: currentJobId, documentRevision: 2, createdAt: '2026-11-01T00:00:01.000Z' },
            { id: staleJobId, documentRevision: 1, createdAt: '2026-11-01T00:00:02.000Z' },
          ],
        });

        const jobs = await driveUntilSettled(platform.bindings, [currentJobId, staleJobId]);
        observe('EMB-002-STALE-REVISION', 'embedding_jobs', jobs);
        const byId = new Map(jobs.map((job) => [job.id, job]));
        expect(byId.get(currentJobId)?.status, 'the current revision completed').toBe('complete');
        const stale = byId.get(staleJobId);
        expect(stale?.status, 'the stale job closed complete, not failed').toBe('complete');
        expect(stale?.last_error, 'the stale job names why it wrote nothing').toMatch(
          /^SUPERSEDED/
        );

        const namespace = await getVectorNamespace(platform.bindings.DB);
        const vectors = await until(
          () => readVectors(platform.bindings, [passageId], namespace),
          (found) => found.length === 1,
          'the current-revision vector'
        );
        expect(
          Number(vectors[0]?.metadata?.revision),
          'the vector still carries the current revision'
        ).toBe(2);
        observe('EMB-002-STALE-REVISION', 'vectorize read-back', {
          namespace,
          vectors: vectors.map((vector) => ({ id: vector.id, metadata: vector.metadata })),
        });

        const ranked = await until(
          () => rankedIds(platform.bindings, GLACIER),
          (hits) => hits.length > 0 && hits[0]?.id === passageId,
          'the current revision text to find its passage'
        );
        expect(ranked[0]?.id, 'the current revision text ranks first').toBe(passageId);
        expect(ranked[0]?.score, 'the meaning match is a strong one').toBeGreaterThan(0.7);
        observe('EMB-002-STALE-REVISION', 'queryVectors for the revision-2 text', ranked);
      } finally {
        await platform.dispose();
        archive.dispose();
      }
    },
    CASE_TIMEOUT_MS
  );

  it(
    'EMB-002-RETRY-PENDING a Vectorize refusal leaves the job pending with one counted attempt and a bounded next attempt',
    async () => {
      const archive = await createLocalArchive();
      const platform = await openPlatform(archive.persistTo);
      try {
        const { jobIds } = seedCapeWorld(archive.persistTo);
        // The provider answers; Vectorize refuses the real upsert this namespace
        // forces, because a namespace is capped at 64 bytes and this one is 100.
        executeSql(
          archive.persistTo,
          `INSERT INTO embedding_state (key, value) VALUES ('vector_namespace', ${sqlText(OVERLONG_NAMESPACE)})`
        );

        const startedAt = Date.now();
        await runEmbeddingJobs(platform.bindings);
        const afterFirst = (await readJobs(platform.bindings, jobIds))[0] as JobRow;
        observe('EMB-002-RETRY-PENDING', 'embedding_jobs after the first run', afterFirst);

        expect(afterFirst.status, 'a retryable refusal leaves the job pending').toBe('pending');
        expect(Number(afterFirst.attempts), 'the failed attempt was counted once').toBe(1);
        expect(afterFirst.last_error, 'the reason names the Vectorize refusal').toContain(
          'VECTOR_UPSERT_ERROR'
        );
        expect(afterFirst.last_error, 'the refusal carries Vectorize’s own code').toContain(
          '40013'
        );
        expect(afterFirst.last_error, 'the refusal names the too-long namespace').toContain(
          'namespace too long'
        );
        expect(
          afterFirst.last_error,
          'the refusal counts the too-long namespace this world seeded'
        ).toContain(`got ${String(OVERLONG_NAMESPACE.length)} bytes`);
        expect(afterFirst.completed_at, 'a pending job records no completion').toBeNull();

        const nextAttemptAt = Date.parse(String(afterFirst.next_attempt_at));
        expect(Number.isNaN(nextAttemptAt), 'next_attempt_at (0003 spelling) is an instant').toBe(
          false
        );
        const delaySeconds = (nextAttemptAt - startedAt) / 1000;
        expect(delaySeconds, `next attempt ${delaySeconds}s after the run`).toBeGreaterThanOrEqual(
          10
        );
        expect(delaySeconds, `next attempt ${delaySeconds}s after the run`).toBeLessThanOrEqual(
          120
        );

        // A second run at once must not claim the job again: the lease and the
        // backoff are what keep the cron and the request from doubling work.
        await runEmbeddingJobs(platform.bindings);
        const afterSecond = (await readJobs(platform.bindings, jobIds))[0] as JobRow;
        expect(Number(afterSecond.attempts), 'the second run counted no second attempt').toBe(1);
        expect(afterSecond.status, 'the job is still pending').toBe('pending');
        observe('EMB-002-RETRY-PENDING', 'embedding_jobs after the second run', afterSecond);
      } finally {
        await platform.dispose();
        archive.dispose();
      }
    },
    CASE_TIMEOUT_MS
  );

  it(
    'EMB-002-PERMANENT-FAILED a provider rejection that retrying cannot fix closes the job as visibly failed',
    async () => {
      const archive = await createLocalArchive();
      const platform = await openPlatform(archive.persistTo);
      try {
        const { jobIds } = seedCapeWorld(archive.persistTo);

        await runEmbeddingJobs(platform.bindings, { model: UNKNOWN_MODEL });
        const afterFirst = (await readJobs(platform.bindings, jobIds))[0] as JobRow;
        observe('EMB-002-PERMANENT-FAILED', 'embedding_jobs after the first run', afterFirst);
        expect(afterFirst.status, 'the unrecognised model ends the job as failed').toBe('failed');
        expect(afterFirst.last_error, 'the reason names the model that does not exist').toContain(
          'bge-model-that-does-not-exist'
        );
        expect(Number(afterFirst.attempts), 'the failed attempt was counted once').toBe(1);

        await runEmbeddingJobs(platform.bindings, { model: UNKNOWN_MODEL });
        const afterSecond = (await readJobs(platform.bindings, jobIds))[0] as JobRow;
        expect(Number(afterSecond.attempts), 'a permanent failure is never retried').toBe(1);
        expect(afterSecond.status, 'the job stays failed').toBe('failed');
        observe('EMB-002-PERMANENT-FAILED', 'embedding_jobs after the second run', afterSecond);
      } finally {
        await platform.dispose();
        archive.dispose();
      }
    },
    CASE_TIMEOUT_MS
  );

  it(
    'EMB-002-PROVIDER-UNBOUND a run with no AI or Vectorize binding leaves every pending job pending with a named reason and moves nothing else',
    async () => {
      const archive = await createLocalArchive();
      const platform = await openPlatform(archive.persistTo);
      try {
        const { jobIds } = seedCapeWorld(archive.persistTo);
        const before = (await readJobs(platform.bindings, jobIds))[0] as JobRow;
        expect(before.status, 'the seeded job starts pending').toBe('pending');
        expect(Number(before.attempts), 'the seeded job has no attempts yet').toBe(0);
        expect(before.next_attempt_at, 'the seeded job is due at once').toBeNull();

        // The production block of `wrangler.jsonc` binds neither provider during
        // this sprint, so the top-level cron runs with a D1 binding and nothing
        // else. `EmbeddingEnv` is structural, so this is the real D1 binding the
        // platform proxy handed over and no provider at all — the exact shape the
        // cron sees, not a stand-in for it.
        await expect(
          runEmbeddingJobs({ DB: platform.bindings.DB }),
          'an absent provider throws nothing: the cron must not fail over a binding it never had'
        ).resolves.toBeUndefined();

        const after = (await readJobs(platform.bindings, jobIds))[0] as JobRow;
        observe('EMB-002-PROVIDER-UNBOUND', 'embedding_jobs after the unbound run', after);
        expect(after.status, 'the job is still pending').toBe('pending');
        expect(Number(after.attempts), 'no attempt was counted').toBe(0);
        expect(after.next_attempt_at, 'the schedule was not moved').toBeNull();
        expect(after.completed_at, 'nothing was completed').toBeNull();
        expect(after.last_error, 'the reason names the absent provider').toBe(
          EMBEDDING_PROVIDER_UNBOUND
        );
      } finally {
        await platform.dispose();
        archive.dispose();
      }
    },
    CASE_TIMEOUT_MS
  );

  it('EMB-002-BACKOFF the retry delay doubles from ten seconds and never exceeds one hundred and twenty', () => {
    const delays = [1, 2, 3, 4, 5, 6, 7, 8].map((attempts) => nextAttemptDelaySeconds(attempts));
    expect(delays, 'the whole ladder, attempt 1 through 8').toEqual([
      10, 20, 40, 80, 120, 120, 120, 120,
    ]);
    expect(nextAttemptDelaySeconds(1), 'attempt 1 waits 10 seconds').toBe(10);
    expect(nextAttemptDelaySeconds(4), 'attempt 4 waits 80 seconds').toBe(80);
    expect(nextAttemptDelaySeconds(5), 'attempt 5 hits the cap').toBe(120);
    expect(nextAttemptDelaySeconds(8), 'attempt 8 stays at the cap').toBe(120);
    for (const delay of delays) {
      expect(delay, 'no delay exceeds the 120 second cap').toBeLessThanOrEqual(120);
    }
    observe('EMB-002-BACKOFF', 'nextAttemptDelaySeconds 1..8', delays);
  });

  it(
    'EMB-002-NAMESPACE-ISOLATED each archive database owns its Vectorize namespace, so two archives never see each other',
    async () => {
      const archiveA = await createLocalArchive();
      const archiveB = await createLocalArchive();
      try {
        // The SAME sentence in both archives, with different passage ids: the only
        // thing that can keep them apart is the namespace.
        const seedPair = (
          persistTo: string,
          documentId: string,
          passageId: string,
          jobId: string
        ) =>
          seedDocument(persistTo, {
            documentId,
            title: `Signal log ${documentId}`,
            revision: 1,
            passages: [{ id: passageId, text: CAPE_SORREL }],
            jobs: [{ id: jobId, documentRevision: 1, createdAt: '2026-11-01T00:00:01.000Z' }],
          });
        const suffixA = runId();
        const suffixB = runId();
        const documentA = `doc-${suffixA}-pair`;
        const documentB = `doc-${suffixB}-pair`;
        const passageA = `pssg-${suffixA}-pair`;
        const passageB = `pssg-${suffixB}-pair`;
        seedPair(archiveA.persistTo, documentA, passageA, `job-${suffixA}-pair`);
        seedPair(archiveB.persistTo, documentB, passageB, `job-${suffixB}-pair`);

        /** Embeds one archive and reads back its namespace and its own hit. */
        const embedArchive = async (
          persistTo: string,
          passageId: string,
          jobId: string
        ): Promise<{ namespace: string; ranked: { id: string; score: number }[] }> => {
          const opened = await openPlatform(persistTo);
          try {
            await driveUntilSettled(opened.bindings, [jobId]);
            const namespace = await getVectorNamespace(opened.bindings.DB);
            const readAgain = await getVectorNamespace(opened.bindings.DB);
            expect(readAgain, 'two reads of one namespace return the identical string').toBe(
              namespace
            );
            const ranked = await until(
              () => rankedIds(opened.bindings, CAPE_SORREL),
              (hits) => hits.some((hit) => hit.id === passageId),
              `the vector for ${passageId}`
            );
            return { namespace, ranked };
          } finally {
            await opened.dispose();
          }
        };

        const a = await embedArchive(archiveA.persistTo, passageA, `job-${suffixA}-pair`);
        const b = await embedArchive(archiveB.persistTo, passageB, `job-${suffixB}-pair`);
        observe('EMB-002-NAMESPACE-ISOLATED', 'namespaces and hits', { a, b });

        expect(a.namespace, 'each database owns its own namespace').not.toBe(b.namespace);
        expect(a.namespace, 'archive A names a namespace').toMatch(/^ns-/);
        expect(b.namespace, 'archive B names a namespace').toMatch(/^ns-/);
        expect(
          a.ranked.map((hit) => hit.id),
          "archive A's query never sees archive B's passage"
        ).not.toContain(passageB);
        expect(
          a.ranked.map((hit) => hit.id),
          "archive A's query sees its own passage"
        ).toContain(passageA);
        expect(
          b.ranked.map((hit) => hit.id),
          "archive B's query never sees archive A's passage"
        ).not.toContain(passageA);
        expect(
          b.ranked.map((hit) => hit.id),
          "archive B's query sees its own passage"
        ).toContain(passageB);
      } finally {
        archiveA.dispose();
        archiveB.dispose();
      }
    },
    CASE_TIMEOUT_MS
  );

  it(
    'EMB-002-TOMBSTONE a passage deleted from D1 has its vector deleted by the worker',
    async () => {
      const archive = await createLocalArchive();
      const platform = await openPlatform(archive.persistTo);
      try {
        const cape = seedCapeWorld(archive.persistTo);
        const { passageIds, jobIds } = cape;
        const settledJobs = await driveUntilSettled(platform.bindings, jobIds);
        observe('EMB-002-TOMBSTONE', 'embedding_jobs after the embed', settledJobs);
        expect(settledJobs[0]?.status, 'the document embedded before the delete').toBe('complete');
        const namespace = await getVectorNamespace(platform.bindings.DB);
        const embedded = await until(
          () => readVectors(platform.bindings, passageIds, namespace),
          (found) => found.length === passageIds.length,
          'the embedded three-passage document'
        );
        observe(
          'EMB-002-TOMBSTONE',
          'vectorize read-back before the delete',
          embedded.map((vector) => ({ id: vector.id, namespace: vector.namespace }))
        );

        // A real row delete: migration 0003's trigger records the tombstone.
        const deletedId = passageIds[0] as string;
        executeSql(archive.persistTo, `DELETE FROM passages WHERE id = ${sqlText(deletedId)}`);
        const tombstones = await until(
          () => readTombstones(platform.bindings),
          (rows) => rows.length === 1 && rows[0] === deletedId,
          'the delete to leave exactly one tombstone'
        );
        expect(tombstones, 'the deleted passage left one tombstone').toEqual([deletedId]);
        observe('EMB-002-TOMBSTONE', 'vector_tombstones before the run', tombstones);

        await runEmbeddingJobs(platform.bindings);
        const cleared = await until(
          () => readTombstones(platform.bindings),
          (rows) => rows.length === 0,
          'the worker to clear the tombstone'
        );
        observe('EMB-002-TOMBSTONE', 'vector_tombstones after the run', cleared);

        const survivors = await until(
          () => rankedIds(platform.bindings, CAPE_SORREL),
          (hits) => hits.every((hit) => hit.id !== deletedId),
          "the deleted passage's vector to be gone"
        );
        expect(
          survivors.map((hit) => hit.id),
          'the deleted passage id is no longer returned'
        ).not.toContain(deletedId);
        observe('EMB-002-TOMBSTONE', 'queryVectors for the deleted passage text', {
          deletedId,
          survivors,
        });

        // The other two passages still answer, each at rank 1 by its own text.
        for (const surviving of cape.passages.filter((passage) => passage.id !== deletedId)) {
          const ranked = await until(
            () => rankedIds(platform.bindings, surviving.text),
            (hits) => hits.length > 0 && hits[0]?.id === surviving.id,
            `${surviving.id} to rank first by its own text`
          );
          expect(ranked[0]?.id, `${surviving.id} still ranks first`).toBe(surviving.id);
          observe('EMB-002-TOMBSTONE', `queryVectors for ${surviving.id}'s own text`, ranked);
        }
      } finally {
        await platform.dispose();
        archive.dispose();
      }
    },
    CASE_TIMEOUT_MS
  );

  it(
    'EMB-002-LOST-LEASE a run whose 120 second claim ran out is refused the completion write and leaves the winner’s complete row untouched',
    async () => {
      const archive = await createLocalArchive();
      const platform = await openPlatform(archive.persistTo);
      try {
        const cape = seedCapeWorld(archive.persistTo);
        const [jobId] = cape.jobIds as [string];

        // The late run claims for real, then stops INSIDE its provider call. That
        // is the shape the review found unguarded: a pass that is still working
        // after the 120 seconds its claim bought have run out.
        const gate = createGate();
        const lateStart = new Date();
        const late = runEmbeddingJobs(
          { ...platform.bindings, AI: holdProviderCall(platform.bindings.AI, 1, gate) },
          { now: lateStart }
        );

        // A lease on a pending row is the observation that the late run claimed it,
        // and that it is now between its claim and its settlement.
        const claimed = await until(
          async () => (await readJobs(platform.bindings, [jobId]))[0] as JobRow,
          (row) => row.next_attempt_at !== null,
          'the late run to claim the job',
          60_000
        );
        expect(claimed.status, 'the late run claimed a pending job').toBe('pending');
        const lateLease = String(claimed.next_attempt_at);
        observe('EMB-002-LOST-LEASE', 'the late run’s claim', claimed);

        // The competitor's clock is 200 seconds past the late run's, so the late
        // run's 120 second lease has provably run out and the job is the
        // competitor's to settle.
        const winnerNow = new Date(lateStart.getTime() + 200_000);
        expect(
          lateLease <= winnerNow.toISOString(),
          `the late run’s lease ${lateLease} expired before ${winnerNow.toISOString()}`
        ).toBe(true);
        await runEmbeddingJobs(platform.bindings, { now: winnerNow });

        const afterWinner = (await readJobs(platform.bindings, [jobId]))[0] as JobRow;
        observe('EMB-002-LOST-LEASE', 'embedding_jobs after the winner settled it', afterWinner);
        expect(afterWinner.status, 'the run that held the claim closed the job complete').toBe(
          'complete'
        );
        expect(Number(afterWinner.attempts), 'the winner counted exactly one attempt').toBe(1);
        expect(afterWinner.completed_at, 'the winner wrote a completion instant').not.toBeNull();
        expect(afterWinner.next_attempt_at, 'a completed job holds no lease').toBeNull();

        // The late run resumes and tries to report a completion it no longer owns.
        gate.open();
        await late;
        const afterLate = (await readJobs(platform.bindings, [jobId]))[0] as JobRow;
        observe('EMB-002-LOST-LEASE', 'embedding_jobs after the late run resumed', afterLate);

        expect(afterLate, 'the late run left the winner’s row exactly as it found it').toEqual(
          afterWinner
        );
        expect(Number(afterLate.attempts), 'the late run counted no second attempt').toBe(1);
        expect(afterLate.completed_at, 'the winner’s completion instant survives').toBe(
          afterWinner.completed_at
        );
      } finally {
        await platform.dispose();
        archive.dispose();
      }
    },
    CASE_TIMEOUT_MS
  );

  it(
    'EMB-002-LEASE-RENEWED a pass that crosses a batch boundary re-arms its claim, so the job is still leased to it',
    async () => {
      const archive = await createLocalArchive();
      const platform = await openPlatform(archive.persistTo);
      try {
        // 51 passages is two provider batches (50 then 1), so the pass has a
        // between-batch point where it can be observed still holding its claim.
        const suffix = runId();
        const documentId = `doc-${suffix}-wide`;
        const jobId = `job-${suffix}-wide`;
        const sourceId = `src-${documentId}`;
        const passageIds = Array.from({ length: 51 }, (_, index) => `pssg-${suffix}-w${index}`);
        seedDocument(archive.persistTo, {
          documentId,
          title: 'Kangerlussuaq observation log',
          revision: 1,
          passages: [],
          jobs: [{ id: jobId, documentRevision: 1, createdAt: '2026-11-01T00:00:01.000Z' }],
        });
        // One statement for the 51 passages: the per-row CLI seed used elsewhere
        // would spend a minute on subprocesses and prove nothing extra. The FTS
        // trigger still fires per row, exactly as a save writes them.
        executeSql(
          archive.persistTo,
          `INSERT INTO passages (id, source_id, document_id, ordinal, text, created_at) VALUES ${passageIds
            .map(
              (id, index) =>
                `(${sqlText(id)}, ${sqlText(sourceId)}, ${sqlText(documentId)}, ${String(index)}, ${sqlText(`Observation ${String(index)} of the Kangerlussuaq glacier meltwater series.`)}, '2026-11-01T00:00:00.000Z')`
            )
            .join(', ')}`
        );

        // A pass whose own clock started in the past: its claim writes a lease at
        // `passStart + 120s`, so a lease later than that instant can only come from
        // a re-arm measured on the clock the pass is actually running on.
        const passStart = new Date('2026-01-01T00:00:00.000Z');
        const claimLease = new Date(passStart.getTime() + CLAIM_LEASE_SECONDS * 1000).toISOString();
        const gate = createGate();
        let reachedSecondBatch: () => void = () => {};
        const secondBatch = new Promise<void>((resolve) => {
          reachedSecondBatch = resolve;
        });
        const pass = runEmbeddingJobs(
          {
            ...platform.bindings,
            AI: holdProviderCall(platform.bindings.AI, 2, gate, () => {
              reachedSecondBatch();
            }),
          },
          { now: passStart }
        );

        await Promise.race([
          secondBatch,
          pass.then(() => {
            throw new Error('the pass settled before reaching its second embedding batch');
          }),
        ]);

        const midPass = (await readJobs(platform.bindings, [jobId]))[0] as JobRow;
        observe('EMB-002-LEASE-RENEWED', 'embedding_jobs between batches', midPass);
        expect(midPass.status, 'the pass still holds the job between its batches').toBe('pending');
        expect(midPass.next_attempt_at, 'the claim is still held as a lease').not.toBeNull();
        const rearmed = String(midPass.next_attempt_at);
        expect(
          rearmed > claimLease,
          `the re-armed lease ${rearmed} is later than the lease the pass’s start bought (${claimLease})`
        ).toBe(true);
        expect(
          rearmed >= new Date(Date.now() - 5 * 60_000).toISOString(),
          'the re-armed lease is measured on the clock the pass is running on'
        ).toBe(true);

        gate.open();
        await pass;
        const settled = (await readJobs(platform.bindings, [jobId]))[0] as JobRow;
        observe('EMB-002-LEASE-RENEWED', 'embedding_jobs after the pass', settled);
        expect(settled.status, 'the pass that kept its claim closed the job complete').toBe(
          'complete'
        );
        expect(Number(settled.attempts), 'the completion counted one attempt').toBe(1);
      } finally {
        await platform.dispose();
        archive.dispose();
      }
    },
    CASE_TIMEOUT_MS
  );

  it(
    'EMB-002-TAKEOVER-FENCED a competitor that claims the job and leaves it pending is refused both the completion and the failure write',
    async () => {
      const archive = await createLocalArchive();
      const platform = await openPlatform(archive.persistTo);
      const bindings = platform.bindings;
      try {
        // ── Phase 1: the settlement path ────────────────────────────────
        //
        // The job changes hands WITHOUT being settled: a competitor claims it at
        // a clock past the first pass's lease and then stops inside its own
        // provider call, so the row is `pending` under the competitor's lease —
        // the one state a status-only guard cannot tell from "mine". Every write
        // the first pass makes after that has to be refused, and the row has to
        // keep the competitor's values exactly.
        const cape = seedCapeWorld(archive.persistTo);
        const [jobId] = cape.jobIds as [string];

        const firstStart = new Date();
        const firstClaimLease = new Date(
          firstStart.getTime() + CLAIM_LEASE_SECONDS * 1000
        ).toISOString();
        const firstHeld = createGate();
        const firstAtProvider = createLatch();
        const firstWrites: WriteRecord[] = [];
        const firstPass = runEmbeddingJobs(
          {
            ...bindings,
            DB: observingDatabase(bindings.DB, firstWrites),
            AI: holdProviderCall(bindings.AI, 1, firstHeld, () => firstAtProvider.fire()),
          },
          { now: firstStart }
        );
        await Promise.race([
          firstAtProvider.promise,
          firstPass.then(() => {
            throw new Error('the first pass settled before reaching its first provider call');
          }),
        ]);

        const firstClaim = (await readJobs(bindings, [jobId]))[0] as JobRow;
        observe('EMB-002-TAKEOVER-FENCED', 'the first pass claim', firstClaim);
        expect(firstClaim.status, 'the first pass holds a pending job').toBe('pending');
        expect(firstClaim.next_attempt_at, 'the claim wrote the lease its own clock bought').toBe(
          firstClaimLease
        );
        expect(Number(firstClaim.attempts), 'a claim counts no attempt').toBe(0);

        // The competitor's clock is 200 seconds past the first pass's start, so
        // the first pass's 120 second lease has provably run out and the job is
        // the competitor's to claim. It is held before it settles anything.
        const takeoverAt = new Date(firstStart.getTime() + 200_000);
        const competitorLease = new Date(
          takeoverAt.getTime() + CLAIM_LEASE_SECONDS * 1000
        ).toISOString();
        const competitorHeld = createGate();
        const competitorAtProvider = createLatch();
        const competitorProvider = holdAndCountProviderCall(bindings.AI, 1, competitorHeld, () =>
          competitorAtProvider.fire()
        );
        const competitor = runEmbeddingJobs(
          { ...bindings, AI: competitorProvider.binding },
          { now: takeoverAt }
        );
        await Promise.race([
          competitorAtProvider.promise,
          competitor.then(() => {
            throw new Error('the competitor settled the job instead of leaving it claimed');
          }),
        ]);

        const afterTakeover = (await readJobs(bindings, [jobId]))[0] as JobRow;
        observe('EMB-002-TAKEOVER-FENCED', 'embedding_jobs after the takeover', afterTakeover);
        expect(afterTakeover.status, 'the competitor’s job is still pending').toBe('pending');
        expect(
          afterTakeover.next_attempt_at,
          'the row carries the competitor’s lease, not the first pass’s'
        ).toBe(competitorLease);
        expect(Number(afterTakeover.attempts), 'the takeover counted no attempt').toBe(0);
        expect(afterTakeover.completed_at, 'the takeover completed nothing').toBeNull();

        // The first pass resumes and tries to report a completion of a job that
        // is somebody else's now.
        firstHeld.open();
        await firstPass;
        const afterFirstResume = (await readJobs(bindings, [jobId]))[0] as JobRow;
        observe(
          'EMB-002-TAKEOVER-FENCED',
          'embedding_jobs after the first pass resumed',
          afterFirstResume
        );

        const firstSettlement = firstWrites.filter((write) => isCloseComplete(write.sql));
        expect(
          firstSettlement.length,
          'the first pass reached its settlement write after doing the work'
        ).toBe(1);
        expect(
          firstSettlement[0]?.changed,
          'the settlement changed no rows: the row is the competitor’s'
        ).toBe(0);
        expect(
          afterFirstResume,
          'the first pass left the competitor’s pending row exactly as it found it'
        ).toEqual(afterTakeover);

        // The owner that holds the claim is the one that settles it.
        competitorHeld.open();
        await competitor;
        const settledByOwner = (await readJobs(bindings, [jobId]))[0] as JobRow;
        observe(
          'EMB-002-TAKEOVER-FENCED',
          'embedding_jobs after the owner settled it',
          settledByOwner
        );
        expect(settledByOwner.status, 'the owner closed the job complete').toBe('complete');
        expect(Number(settledByOwner.attempts), 'the owner counted one attempt').toBe(1);
        expect(settledByOwner.completed_at, 'the owner wrote its own completion instant').toBe(
          takeoverAt.toISOString()
        );

        expect(
          competitorProvider.calls(),
          'the owner embedded the document: its settlement lands only after a real upsert returns'
        ).toBe(1);

        // ── Phase 2: the failure path ───────────────────────────────────
        //
        // A second job, in its own world, is taken over the same way and then the
        // first pass FAILS: a real Vectorize refusal, which is retryable, so
        // `recordFailure` wants to count an attempt and re-arm the schedule. It
        // must change no row either. The refusal is forced by a namespace past
        // Vectorize's 64-byte cap that the failing pass reads BEFORE its provider
        // call and keeps; the namespace is put back before the competitor starts,
        // so the competitor is a genuine owner that can settle the job.
        const suffix = runId();
        const documentId = `doc-${suffix}-failure`;
        const passageId = `pssg-${suffix}-failure`;
        const failureJobId = `job-${suffix}-failure`;
        seedDocument(archive.persistTo, {
          documentId,
          title: 'Kangerlussuaq failure log',
          revision: 1,
          passages: [{ id: passageId, text: FJORD }],
          jobs: [{ id: failureJobId, documentRevision: 1, createdAt: '2026-11-01T00:00:02.000Z' }],
        });
        const validNamespace = await getVectorNamespace(bindings.DB);
        executeSql(
          archive.persistTo,
          `INSERT OR REPLACE INTO embedding_state (key, value) VALUES ('vector_namespace', ${sqlText(OVERLONG_NAMESPACE)})`
        );

        const failureStart = new Date();
        const failureHeld = createGate();
        const failureAtProvider = createLatch();
        const failureWrites: WriteRecord[] = [];
        const refusing = recordUpsertRefusal(bindings.VECTORIZE);
        const failingPass = runEmbeddingJobs(
          {
            ...bindings,
            DB: observingDatabase(bindings.DB, failureWrites),
            AI: holdProviderCall(bindings.AI, 1, failureHeld, () => failureAtProvider.fire()),
            VECTORIZE: refusing.binding,
          },
          { now: failureStart }
        );
        await Promise.race([
          failureAtProvider.promise,
          failingPass.then(() => {
            throw new Error('the failing pass settled before reaching its first provider call');
          }),
        ]);

        // The failing pass has read the poisoned namespace by now; the archive
        // gets its real one back so the competitor that claims next can write.
        executeSql(
          archive.persistTo,
          `INSERT OR REPLACE INTO embedding_state (key, value) VALUES ('vector_namespace', ${sqlText(validNamespace)})`
        );

        const failureTakeoverAt = new Date(failureStart.getTime() + 200_000);
        const failureCompetitorLease = new Date(
          failureTakeoverAt.getTime() + CLAIM_LEASE_SECONDS * 1000
        ).toISOString();
        const failureCompetitorHeld = createGate();
        const failureCompetitorAtProvider = createLatch();
        const failureCompetitorProvider = holdAndCountProviderCall(
          bindings.AI,
          1,
          failureCompetitorHeld,
          () => failureCompetitorAtProvider.fire()
        );
        const failureCompetitor = runEmbeddingJobs(
          { ...bindings, AI: failureCompetitorProvider.binding },
          { now: failureTakeoverAt }
        );
        await Promise.race([
          failureCompetitorAtProvider.promise,
          failureCompetitor.then(() => {
            throw new Error('the competitor settled the failing job instead of leaving it claimed');
          }),
        ]);

        const failureTakeover = (await readJobs(bindings, [failureJobId]))[0] as JobRow;
        observe(
          'EMB-002-TAKEOVER-FENCED',
          'embedding_jobs after the failure-path takeover',
          failureTakeover
        );
        expect(failureTakeover.status, 'the competitor’s job is still pending').toBe('pending');
        expect(failureTakeover.next_attempt_at, 'the row carries the competitor’s lease').toBe(
          failureCompetitorLease
        );
        expect(Number(failureTakeover.attempts), 'the takeover counted no attempt').toBe(0);
        expect(failureTakeover.last_error, 'the takeover recorded no failure').toBeNull();

        failureHeld.open();
        await failingPass;
        const afterFailure = (await readJobs(bindings, [failureJobId]))[0] as JobRow;
        observe(
          'EMB-002-TAKEOVER-FENCED',
          'embedding_jobs after the failing pass resumed',
          afterFailure
        );

        const refusal = refusing.refusal();
        observe('EMB-002-TAKEOVER-FENCED', 'the Vectorize refusal', refusal);
        expect(refusal, 'the failing pass really reached Vectorize and was refused').toContain(
          'VECTOR_UPSERT_ERROR'
        );
        expect(refusal, 'the refusal is Vectorize’s own too-long-namespace rejection').toContain(
          '40013'
        );

        const failureWrite = failureWrites.filter((write) => isRetryRearm(write.sql));
        expect(
          failureWrite.length,
          'the failing pass reached its retry re-arm after the refusal'
        ).toBe(1);
        expect(
          failureWrite[0]?.changed,
          'the re-arm changed no rows: the job is the competitor’s'
        ).toBe(0);
        expect(
          afterFailure,
          'the failing pass neither counted its attempt nor moved the owner’s lease'
        ).toEqual(failureTakeover);
        expect(Number(afterFailure.attempts), 'the refused attempt was not counted').toBe(0);
        expect(afterFailure.next_attempt_at, 'the owner’s lease survived the refused re-arm').toBe(
          failureCompetitorLease
        );

        // And the owner still settles it, on its own lease, in the real namespace.
        failureCompetitorHeld.open();
        await failureCompetitor;
        const failureSettled = (await readJobs(bindings, [failureJobId]))[0] as JobRow;
        observe(
          'EMB-002-TAKEOVER-FENCED',
          'embedding_jobs after the failure-path owner settled it',
          failureSettled
        );
        expect(failureSettled.status, 'the owner closed the failed-over job complete').toBe(
          'complete'
        );
        expect(Number(failureSettled.attempts), 'the owner counted its own one attempt').toBe(1);
        expect(
          failureCompetitorProvider.calls(),
          'the owner embedded the document in the real namespace: its settlement lands only after a real upsert returns'
        ).toBe(1);
      } finally {
        await platform.dispose();
        archive.dispose();
      }
    },
    CASE_TIMEOUT_MS
  );

  it(
    'EMB-002-LOST-MIDPASS a pass that loses its claim at a batch boundary stops, writes nothing and sends no further provider call',
    async () => {
      const archive = await createLocalArchive();
      const platform = await openPlatform(archive.persistTo);
      const bindings = platform.bindings;
      try {
        // 51 passages is two provider batches (50 then 1), so the pass has a real
        // between-batch point where its claim can be taken away.
        const suffix = runId();
        const documentId = `doc-${suffix}-midpass`;
        const jobId = `job-${suffix}-midpass`;
        const sourceId = `src-${documentId}`;
        const passageIds = Array.from({ length: 51 }, (_, index) => `pssg-${suffix}-m${index}`);
        seedDocument(archive.persistTo, {
          documentId,
          title: 'Kangerlussuaq mid-pass observation log',
          revision: 1,
          passages: [],
          jobs: [{ id: jobId, documentRevision: 1, createdAt: '2026-11-01T00:00:01.000Z' }],
        });
        executeSql(
          archive.persistTo,
          `INSERT INTO passages (id, source_id, document_id, ordinal, text, created_at) VALUES ${passageIds
            .map(
              (id, index) =>
                `(${sqlText(id)}, ${sqlText(sourceId)}, ${sqlText(documentId)}, ${String(index)}, ${sqlText(`Observation ${String(index)} of the Kangerlussuaq mid-pass series.`)}, '2026-11-01T00:00:00.000Z')`
            )
            .join(', ')}`
        );

        // The pass's own clock starts in the past, so its claim buys a lease that
        // a competitor running 200 seconds later has provably outlived.
        const passStart = new Date('2026-02-01T00:00:00.000Z');
        const claimLease = new Date(passStart.getTime() + CLAIM_LEASE_SECONDS * 1000).toISOString();
        const held = createGate();
        const atFirstProvider = createLatch();
        const writes: WriteRecord[] = [];
        const provider = holdAndCountProviderCall(bindings.AI, 1, held, () =>
          atFirstProvider.fire()
        );
        const pass = runEmbeddingJobs(
          { ...bindings, DB: observingDatabase(bindings.DB, writes), AI: provider.binding },
          { now: passStart }
        );
        await Promise.race([
          atFirstProvider.promise,
          pass.then(() => {
            throw new Error('the pass settled before reaching its first provider call');
          }),
        ]);

        const claimed = (await readJobs(bindings, [jobId]))[0] as JobRow;
        observe('EMB-002-LOST-MIDPASS', 'the pass claim', claimed);
        expect(claimed.next_attempt_at, 'the pass claimed on its own clock').toBe(claimLease);
        expect(provider.calls(), 'the first batch produced one provider call').toBe(1);

        // The competitor claims the job and is held before it settles anything, so
        // the row is `pending` under the competitor's lease: exactly the state a
        // status-only guard reads as "still mine".
        const takeoverAt = new Date(passStart.getTime() + 200_000);
        const competitorLease = new Date(
          takeoverAt.getTime() + CLAIM_LEASE_SECONDS * 1000
        ).toISOString();
        const competitorHeld = createGate();
        const competitorAtProvider = createLatch();
        const competitorProvider = holdAndCountProviderCall(bindings.AI, 1, competitorHeld, () =>
          competitorAtProvider.fire()
        );
        const competitor = runEmbeddingJobs(
          { ...bindings, AI: competitorProvider.binding },
          { now: takeoverAt }
        );
        await Promise.race([
          competitorAtProvider.promise,
          competitor.then(() => {
            throw new Error('the competitor settled the job instead of leaving it claimed');
          }),
        ]);

        const afterTakeover = (await readJobs(bindings, [jobId]))[0] as JobRow;
        observe('EMB-002-LOST-MIDPASS', 'embedding_jobs after the takeover', afterTakeover);
        expect(afterTakeover.status, 'the competitor’s job is still pending').toBe('pending');
        expect(afterTakeover.next_attempt_at, 'the competitor holds the claim now').toBe(
          competitorLease
        );

        // The pass resumes at the batch boundary. Its re-arm no longer matches, so
        // it must stop: no second provider call, no upsert, no settlement.
        held.open();
        await pass;

        const afterAbort = (await readJobs(bindings, [jobId]))[0] as JobRow;
        observe('EMB-002-LOST-MIDPASS', 'embedding_jobs after the pass stopped', afterAbort);

        const renewals = writes.filter((write) => isClaimRenewal(write.sql));
        expect(renewals.length, 'the pass reached its between-batch re-arm').toBe(1);
        expect(renewals[0]?.changed, 'the re-arm changed no rows: the claim is gone').toBe(0);
        expect(provider.calls(), 'only the batch already sent produced a provider call').toBe(1);
        expect(
          writes.filter((write) => isCloseComplete(write.sql)),
          'a pass that lost its claim lands no completion'
        ).toHaveLength(0);
        expect(
          afterAbort,
          'the pass left the competitor’s pending row exactly as it found it'
        ).toEqual(afterTakeover);

        // The owner that holds the claim settles it, in full.
        competitorHeld.open();
        await competitor;
        const settled = (await readJobs(bindings, [jobId]))[0] as JobRow;
        observe('EMB-002-LOST-MIDPASS', 'embedding_jobs after the owner settled it', settled);
        expect(settled.status, 'the owner closed the job complete').toBe('complete');
        expect(Number(settled.attempts), 'the owner counted one attempt').toBe(1);
        expect(settled.completed_at, 'the owner wrote its own completion instant').toBe(
          takeoverAt.toISOString()
        );

        expect(
          competitorProvider.calls(),
          'the owner embedded all 51 passages in its two batches, and its settlement lands only after a real upsert returns'
        ).toBe(2);
      } finally {
        await platform.dispose();
        archive.dispose();
      }
    },
    CASE_TIMEOUT_MS
  );
});

/** The tombstone ids the worker still owes Vectorize, oldest first. */
async function readTombstones(bindings: PlatformBindings): Promise<string[]> {
  const { results } = await bindings.DB.prepare(
    'SELECT passage_id FROM vector_tombstones ORDER BY passage_id'
  ).all<{ passage_id: string }>();
  return [...results].map((row) => row.passage_id);
}
