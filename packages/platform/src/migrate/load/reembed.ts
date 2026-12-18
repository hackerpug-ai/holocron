/**
 * LOAD-005 — the vectors the new archive makes for itself.
 *
 * The old system's search vectors do not move. Every migrated passage is
 * re-created through the new archive's own remote embedding service, and this
 * module is the three things that decide *which* passages and *whether* they are
 * really there:
 *
 * 1. **`enqueueEmbeddingBackfill(target)`** — one set-based statement that
 *    inserts a `pending` `embedding_jobs` row at each document's current revision
 *    for every document that has none. Nothing is read into the client and
 *    nothing is inserted row by row, so the statement is one transaction and a
 *    second run inserts nothing: the job key
 *    `(documentId, documentRevision, embeddingSpaceRevision)` is what the
 *    `NOT EXISTS` asks about. Documents that already carry passages are queued
 *    too — a passage without a vector is exactly what this stage exists to
 *    prevent — and no vector, and no embedding column, is copied from anywhere.
 * 2. **stage `embed-queue` (order 40)** — it QUEUES and returns; it never waits
 *    for an embedding, because the rehearsal Worker's own minute cron is what
 *    embeds (Sprint 02's `runEmbeddingJobs`). Its `verify` asks the destination
 *    whether every document has a job at its current revision, so a rerun on a
 *    queued archive prints `already complete — nothing changed` and a rerun after
 *    one deleted job re-queues exactly that document.
 * 3. **`verifyVectorCompleteness(target)`** — the report `holo migrate vectors
 *    --env rehearsal` prints. Vectorize applies writes asynchronously, so it
 *    polls `wrangler vectorize info` until `vectorCount` and
 *    `processedUpToMutation` stop changing (up to five minutes) BEFORE it calls
 *    any vector missing. The metadata lags what the index holds, so agreement has
 *    to HOLD for a quiet window (45 s) before it is believed, and the listing
 *    joins it: the verdict's ids are a listing that stayed unchanged for that
 *    window AND agreed with the count the index reports, never one read taken
 *    while the index was still propagating. Then it compares D1's passage ids
 *    with that listing, one id at a time, and reads remote embedding provenance
 *    solely from destination Cloudflare D1 (`documents`, `embedding_jobs`, and
 *    `embedding_state`). Equal counts never pass: one deleted vector and one
 *    foreign vector read as `missing 1, extra 1` and `vectors: not complete`,
 *    exit 1. Remote provenance is part of `complete`, not a footnote beside it:
 *    every document in the destination archive (with at least one document
 *    present) must have a current-revision `complete` job in the pinned Workers
 *    AI space with `last_error IS NULL`, zero incomplete/errored jobs, zero jobs
 *    in any foreign space, zero complete jobs with NULL/blank space, and a
 *    present `vector_namespace`.
 *
 * **Every Vectorize read names its account twice, and neither is the archive's.**
 * The counters (`wrangler vectorize info`) and the id listing (`wrangler vectorize
 * list-vectors`) are subprocess reads, and `wrangler` prefers an `account_id` in
 * the configuration file it loads over `CLOUDFLARE_ACCOUNT_ID` — and it finds
 * `packages/archive/wrangler.jsonc` by walking up from its working directory. So
 * each read runs in its own scratch directory with an explicit `--config` naming
 * only the validated account, and its child environment names the same account
 * (`vectorizeReadEnv`). F-016 was the read that took the tracked config's account
 * while every name in the report belonged to this one.
 *
 * **The settle bit is part of the verdict, not a note beside it.** A poll that
 * reaches its budget with the ids agreeing is a poll that never observed the index
 * settled, and equal ids from a timed-out read are a coincidence rather than
 * evidence: Vectorize's listing lags its own writes, so a read taken while the
 * index was still propagating can name every passage by accident and still be
 * wrong a second later. So `settled` is required on the observation the report is
 * assembled from, an unsettled poll makes the report incomplete (exit 1) with the
 * advice to retry, and the two id lists are printed unchanged beside that verdict
 * rather than being tuned to agree with it.
 *
 * What this module never does: import the local fleet's embedding client, its
 * model resolver or its telemetry writer (a search of this directory for those
 * imports must find nothing), read any local database, wait for an embedding
 * inside the rehearsal, or accept a count match as proof. The archive package is
 * read as DATA — its pinned space id, its namespace state key and the door's
 * "unassigned" space revision — because this zone may not import that package's
 * source.
 */
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { formatCount } from '../export.ts';
import { MIGRATE_EXIT, MigrateError } from '../source.ts';
import type { Stage, StageContext, StageResult } from '../stages.ts';
import {
  type ArchiveTarget,
  archiveTarget,
  type CfApi,
  collectVectorIds,
  createCfApi,
  runWranglerWithRetry,
} from './cf-api.ts';

/** This file → load → migrate → src → platform → repo root. */
const HERE = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(HERE, '../../../../..');
const ARCHIVE_DIR = join(REPO_ROOT, 'packages', 'archive');
/** The pinned wrangler: the package's own install when it has one, the workspace binary otherwise. */
const WRANGLER_BIN = existsSync(join(ARCHIVE_DIR, 'node_modules', '.bin', 'wrangler'))
  ? join(ARCHIVE_DIR, 'node_modules', '.bin', 'wrangler')
  : join(REPO_ROOT, 'node_modules', '.bin', 'wrangler');
/** The throwaway Worker name the read's own config declares; nothing ever deploys it. */
const VECTORIZE_READ_WORKER_NAME = 'holocron-migrate-vectorize-read';
/** A date the pinned wrangler accepts, so the read's config validates without a warning. */
const VECTORIZE_READ_COMPATIBILITY_DATE = '2026-07-22';

/** Where the pinned embedding space's identity lives. */
export const EMBEDDING_SPACE_PATH = join(ARCHIVE_DIR, 'src', 'embedding', 'space.ts');
/** Where the door's own pending-job shape and its space revision live. */
export const ARCHIVE_DOCUMENTS_PATH = join(ARCHIVE_DIR, 'src', 'door', 'tools', 'documents.ts');

/** The stage's name in the transcript and the checkpoint. */
export const EMBED_QUEUE_STAGE_NAME = 'embed-queue';
/** Its position: after `r2-upload` (30); nothing this sprint registers after it. */
export const EMBED_QUEUE_STAGE_ORDER = 40;
/** The line the backfill prints: the number of jobs it inserted. */
export const QUEUED_LINE_PREFIX = 'embedding jobs queued: ';
/** The verdict line a report prints when any id, settle, namespace, or provenance check fails. */
export const NOT_COMPLETE_LINE = 'vectors: not complete';
/** How long Vectorize gets to apply its writes before a vector is called missing. */
export const VECTORIZE_SETTLE_BUDGET_MS = 300_000;
/** How often the settle poll reads the index. */
export const VECTORIZE_POLL_MS = 2_000;
/**
 * How many consecutive unchanged readings make an index "settled".
 *
 * Measured against the live service: a fresh index answers `vectorCount: 0` with
 * `processedUpToMutation` absent for about twenty seconds after an upsert, so one
 * pair of equal readings is not evidence of anything. A mutation id that has not
 * moved across this many polls is.
 */
export const VECTORIZE_STABLE_POLLS = 3;
/**
 * How long the index's counters and its listing must agree without changing.
 *
 * A poll COUNT is not enough. Measured against the live service on a private
 * index holding five vectors: after one delete and one upsert the metadata
 * reported the pre-delete world — `vectorCount: 5` beside a listing that still
 * named the deleted id and had not yet named the new one — for about fifteen
 * seconds, which is long enough for three "unchanged" polls to land inside it and
 * call a tampered index complete. Forty-five seconds outlasts every lag measured
 * here, and the 300 s budget above still bounds the whole wait.
 */
export const VECTORIZE_QUIET_MS = 45_000;
/** How long one `wrangler vectorize info` call may take. */
const WRANGLER_TIMEOUT_MS = 120_000;

/** What this module needs to know from the archive package, read as data. */
export interface EmbeddingSpaceFacts {
  /** `EMBEDDING_SPACE_ID` — the pinned space every job and vector carries. */
  readonly spaceId: string;
  /** `EMBEDDING_SPACE_REVISION` — what the door stamps on a first save's job. */
  readonly revision: string;
  /** `VECTOR_NAMESPACE_KEY` — the `embedding_state` key holding this D1's namespace. */
  readonly namespaceKey: string;
}

/**
 * The D1, the index and the label this module acts on.
 *
 * A slice of `ArchiveTarget` rather than the whole type, so a rehearsal of a
 * throwaway stack hands its own target to the same code path the CLI runs.
 */
export type ReembedTarget = Pick<
  ArchiveTarget,
  'label' | 'accountId' | 'databaseId' | 'databaseName' | 'indexName'
>;

/** One value a constant file declares, or a refusal naming the file. */
function declaredConstant(path: string, name: string): string {
  const text = readFileSync(path, 'utf8');
  const match = new RegExp(`export\\s+const\\s+${name}\\s*=\\s*'([^']+)'`).exec(text);
  const value = match?.[1];
  if (value === undefined || value === '') {
    throw new MigrateError(
      `EMBEDDING_SPACE_UNREADABLE: ${path} declares no ${name}, so this run cannot say which space its vectors belong to`,
      MIGRATE_EXIT.couldNotCheck
    );
  }
  return value;
}

/**
 * Reads the pinned space, its namespace state key and the door's space revision
 * out of the archive package as data.
 *
 * A file that no longer declares one refuses rather than falling back to a value
 * typed here: a second spelling of the space's identity is how a vector from the
 * wrong model gets mistaken for the right one.
 */
export function readEmbeddingSpace(
  options: { readonly spacePath?: string; readonly documentsPath?: string } = {}
): EmbeddingSpaceFacts {
  const spacePath = options.spacePath ?? EMBEDDING_SPACE_PATH;
  const documentsPath = options.documentsPath ?? ARCHIVE_DOCUMENTS_PATH;
  return {
    spaceId: declaredConstant(spacePath, 'EMBEDDING_SPACE_ID'),
    namespaceKey: declaredConstant(spacePath, 'VECTOR_NAMESPACE_KEY'),
    revision: declaredConstant(documentsPath, 'EMBEDDING_SPACE_REVISION'),
  };
}

/**
 * One statement, every document that has no job at its current revision.
 *
 * `RETURNING id` is how the count comes back: the REST client returns the rows a
 * statement produced, so this module never has to guess how many rows changed.
 * The id is a UUID v4 built in SQL, because D1 has no `randomUUID()` and the
 * `embedding_jobs.id` column is the row's identity.
 */
const ENQUEUE_BACKFILL_SQL = `INSERT INTO embedding_jobs
        (id, documentId, documentRevision, embeddingSpaceId, embeddingSpaceRevision, status, createdAt)
SELECT lower(hex(randomblob(4)) || '-' || hex(randomblob(2)) || '-4' || substr(hex(randomblob(2)), 2)
             || '-' || substr('89ab', abs(random()) % 4 + 1, 1) || substr(hex(randomblob(2)), 2)
             || '-' || hex(randomblob(6))),
       d.id, d.revision, NULL, ?, 'pending', ?
  FROM documents d
 WHERE NOT EXISTS (
       SELECT 1
         FROM embedding_jobs j
        WHERE j.documentId = d.id
          AND j.documentRevision = d.revision
          AND j.embeddingSpaceRevision = ?)
 RETURNING id`;

/** Every document that has no job at its current revision. */
const DOCUMENTS_WITHOUT_JOB_SQL = `SELECT count(*) AS n
  FROM documents d
 WHERE NOT EXISTS (
       SELECT 1
         FROM embedding_jobs j
        WHERE j.documentId = d.id
          AND j.documentRevision = d.revision
          AND j.embeddingSpaceRevision = ?)`;

/** What one backfill run did, and the line it prints. */
export interface EnqueueReport {
  /** Jobs this run inserted. A second run on the same archive inserts 0. */
  readonly queued: number;
  /** The one line: `embedding jobs queued: <n>`. */
  readonly line: string;
}

/** What `enqueueEmbeddingBackfill` is given. */
export interface EnqueueOptions {
  /** A client to reuse; one is created for the target's account when omitted. */
  readonly api?: CfApi;
  /** Where the one line goes; silent by default, as every LOAD module is. */
  readonly print?: (line: string) => void;
  /** The archive facts; read from the archive package when omitted. */
  readonly space?: EmbeddingSpaceFacts;
  /** The clock the job's `createdAt` is taken from. */
  readonly now?: () => Date;
}

/**
 * Queues every document that has no embedding job at its current revision.
 *
 * One statement, so it is one transaction: a run killed halfway leaves either no
 * jobs or every job, never a document queue that looks complete and is not.
 */
export async function enqueueEmbeddingBackfill(
  target: ReembedTarget,
  options: EnqueueOptions = {}
): Promise<EnqueueReport> {
  const api = options.api ?? createCfApi({ accountId: target.accountId });
  const print = options.print ?? (() => {});
  const space = options.space ?? readEmbeddingSpace();
  const now = options.now ?? (() => new Date());

  const inserted = await api.rows<{ id: string }>(target.databaseId, ENQUEUE_BACKFILL_SQL, [
    space.revision,
    now().toISOString(),
    space.revision,
  ]);
  const report: EnqueueReport = {
    queued: inserted.length,
    line: `${QUEUED_LINE_PREFIX}${String(inserted.length)}`,
  };
  print(report.line);
  return report;
}

/** How many documents still have no job at their current revision. */
export async function countDocumentsWithoutJob(
  target: ReembedTarget,
  options: { readonly api?: CfApi; readonly space?: EmbeddingSpaceFacts } = {}
): Promise<number> {
  const api = options.api ?? createCfApi({ accountId: target.accountId });
  const space = options.space ?? readEmbeddingSpace();
  const rows = await api.rows<{ n: number }>(target.databaseId, DOCUMENTS_WITHOUT_JOB_SQL, [
    space.revision,
  ]);
  return Number(rows[0]?.n ?? -1);
}

// ── the report ─────────────────────────────────────────────────────────────

/** The index as `wrangler vectorize info` reports it. */
export interface VectorizeState {
  /** How many vectors the index holds right now. */
  readonly vectorCount: number;
  /** The last mutation the index has processed; it moves as writes land. */
  readonly processedUpToMutation: string | null;
}

/** Remote embedding provenance read solely from destination Cloudflare D1. */
export interface EmbeddingProvenance {
  /** Total documents in destination D1 (`SELECT count(*) FROM documents`). */
  readonly documents: number;
  /**
   * Distinct documents that have a clean `complete` job at their current
   * revision in the pinned space with `last_error IS NULL`.
   */
  readonly embeddedDocuments: number;
  /** Jobs that are not `complete` or carry a non-null `last_error`. */
  readonly incompleteJobs: number;
  /** Distinct documents that have any job attributed to a foreign space. */
  readonly otherSpaceDocuments: number;
  /** Jobs attributed to any non-blank `embedding_space_id` other than the pinned space. */
  readonly otherSpaceJobs: number;
  /** Sorted distinct foreign `embedding_space_id` values present in `embedding_jobs`. */
  readonly otherSpaces: readonly string[];
  /** Complete jobs whose `embedding_space_id` is NULL or blank. */
  readonly unattributedCompleteJobs: number;
  /** Every `embedding_jobs` row, counted by `embedding_space_id` (`(unassigned)` when NULL/blank). */
  readonly jobsBySpace: Readonly<Record<string, number>>;
}

/** What `verifyVectorCompleteness` is given. */
export interface CompletenessOptions {
  /** A client to reuse; one is created for the target's account when omitted. */
  readonly api?: CfApi;
  /** How long Vectorize gets to catch up (five minutes by contract). */
  readonly settleBudgetMs?: number;
  /** How often the settle poll reads the index. */
  readonly pollMs?: number;
  /** Where each report line goes; silent by default. */
  readonly print?: (line: string) => void;
  /** The archive facts; read from the archive package when omitted. */
  readonly space?: EmbeddingSpaceFacts;
  /** The clock the settle budget is measured with. */
  readonly now?: () => number;
  /** The pause between two reads of the index. */
  readonly sleep?: (ms: number) => Promise<void>;
}

/** What `verifyVectorCompleteness` found. */
export interface CompletenessReport {
  /** The archive's environment label, as the report's first line names it. */
  readonly archive: string;
  /** The archive's D1 database name — the private stack the report actually read. */
  readonly database: string;
  /** The index the report listed. */
  readonly index: string;
  /** `EMBEDDING_SPACE_ID` — the space every counted vector must carry. */
  readonly spaceId: string;
  /** Total passage count (`facts.passageIds.length`), printed after `'of'` in the `'vectors:'` line. */
  readonly passages: number;
  /** Observed vector count (`facts.indexIds.length`), printed before `'of'` in the `'vectors:'` line. */
  readonly vectors: number;
  /** Passage ids the index does not hold, sorted. */
  readonly missing: readonly string[];
  /** Index ids that are not passages, sorted. */
  readonly extra: readonly string[];
  /** Every `embedding_jobs` row, counted by status. */
  readonly jobsByStatus: Readonly<Record<string, number>>;
  /** Total documents in destination D1. */
  readonly documents: number;
  /** Documents with a clean current-revision complete job in the pinned space. */
  readonly embeddedDocuments: number;
  /** Jobs that are pending, failed, or carry a non-null `last_error`. */
  readonly incompleteJobs: number;
  /** Distinct documents that have any job in a foreign embedding space. */
  readonly otherSpaceDocuments: number;
  /** Jobs attributed to any foreign embedding space. */
  readonly otherSpaceJobs: number;
  /** Sorted distinct foreign embedding spaces observed in `embedding_jobs`. */
  readonly otherSpaces: readonly string[];
  /** Complete jobs with NULL or blank `embedding_space_id`. */
  readonly unattributedCompleteJobs: number;
  /** Every `embedding_jobs` row, counted by `embedding_space_id`. */
  readonly jobsBySpace: Readonly<Record<string, number>>;
  /** The human `made by:` provenance line rendered from destination D1 alone. */
  readonly madeBy: string;
  /** This D1's Vectorize namespace, from `embedding_state`. */
  readonly namespace: string | null;
  /** `wrangler vectorize info`'s `vectorCount` after the index settled. */
  readonly vectorCount: number;
  /** `wrangler vectorize info`'s `processedUpToMutation` after the index settled. */
  readonly processedUpToMutation: string | null;
  /** How long the settle poll waited before it believed the index. */
  readonly settledAfterMs: number;
  /** Whether the settle poll believed the index. False means the ids are a coincidence, not evidence. */
  readonly settled: boolean;
  /** The stable token naming why this report is incomplete; null when it is complete. */
  readonly reason: VectorVerdictReason | null;
  /** The retry advice an unsettled report carries, bound included; null when it settled. */
  readonly recheck: string | null;
  /** Every line the command prints, in order. */
  readonly lines: readonly string[];
  /** True only when settled, IDs match, namespace exists, and destination provenance is complete. */
  readonly complete: boolean;
  /** 0 when complete, else 1 — the number `holo migrate` exits with. */
  readonly exitCode: number;
}

/**
 * The environment one account-bound Vectorize read runs in.
 *
 * The account is written LAST, so an inherited `CLOUDFLARE_ACCOUNT_ID` can never
 * win: whatever the surrounding shell was logged into, the read answers for the
 * account the target was validated with. `CI` and the metrics opt-out are set here
 * too, because both reads are subprocess calls and neither should depend on what
 * the caller exported.
 *
 * Exported because this object IS the boundary: a local lane asserts on the exact
 * value that reaches the child, and `runWrangler` builds every read from it, so
 * the assertion cannot drift from the production call.
 */
export function vectorizeReadEnv(
  accountId: string,
  inherited: Readonly<Record<string, string | undefined>> = process.env
): Record<string, string> {
  const env: Record<string, string> = {};
  for (const [name, value] of Object.entries(inherited)) {
    if (value === undefined) continue;
    env[name] = value;
  }
  return { ...env, CLOUDFLARE_ACCOUNT_ID: accountId, CI: '1', WRANGLER_SEND_METRICS: 'false' };
}

/** One wrangler call: the argv, and the account it must run under. */
export type VectorizeReadRunner = (
  args: readonly string[],
  accountId: string
) => Promise<{ readonly code: number; readonly stdout: string; readonly stderr: string }>;

/**
 * The wrangler config one account-bound read is pointed at, as text.
 *
 * Wrangler resolves `account_id` from the configuration file it is given AHEAD of
 * `CLOUDFLARE_ACCOUNT_ID`, and it discovers `packages/archive/wrangler.jsonc` by
 * walking up from the directory it runs in. Both were how F-016 happened: a read
 * that ran with `cwd: packages/archive` and no `--config` answered for the tracked
 * account while every name in the report belonged to the validated one. The file
 * below is that account and nothing else — no bindings, no production ids, no
 * environment names — so there is no second account for wrangler to prefer.
 */
export function vectorizeAccountConfigText(accountId: string): string {
  return `${JSON.stringify(
    {
      name: VECTORIZE_READ_WORKER_NAME,
      account_id: accountId,
      compatibility_date: VECTORIZE_READ_COMPATIBILITY_DATE,
    },
    null,
    2
  )}\n`;
}

/** One account-bound read: the argv it spawns, and the scratch directory it runs in. */
export interface VectorizeReadPlan {
  /** The argv to spawn; `--config` names the account's own file. */
  readonly argv: readonly string[];
  /** The scratch directory the child runs in — outside the archive on purpose. */
  readonly cwd: string;
  /** The file wrangler is pointed at; its only account is `accountId`. */
  readonly configPath: string;
  /** The account the plan binds. */
  readonly accountId: string;
  /** Removes the scratch directory. Idempotent. */
  readonly dispose: () => void;
}

/**
 * Binds one read to one account, in a scratch directory outside the archive.
 *
 * Three things make that binding real rather than a note beside it: the child runs
 * with `cwd` at a fresh directory (so the tracked config cannot be discovered by
 * walking up), it is handed `--config` explicitly (so the tracked config cannot be
 * discovered by name), and the file it is handed names this account (so wrangler's
 * preference for a config's `account_id` over the environment resolves to the same
 * account either way). A blank account refuses here, before anything is written.
 *
 * The caller MUST `dispose()`. The directory holds the read's config and whatever
 * state the child writes beside it, and a settle wait makes 150-odd reads: a leak
 * would be one scratch directory per poll.
 */
export function vectorizeReadPlan(accountId: string, args: readonly string[]): VectorizeReadPlan {
  const account = accountId.trim();
  if (account === '') {
    throw new MigrateError(
      'holo migrate vectors: no Cloudflare account was named for the Vectorize read, so this check cannot say which account\u2019s index it read',
      MIGRATE_EXIT.couldNotCheck
    );
  }
  const cwd = mkdtempSync(join(tmpdir(), 'holocron-vectorize-'));
  try {
    const configPath = join(cwd, 'wrangler.json');
    writeFileSync(configPath, vectorizeAccountConfigText(account), 'utf8');
    // Read back exactly what wrangler will read: a file whose account is not this
    // one is a binding that did not happen, and no read is made against it.
    const written = JSON.parse(readFileSync(configPath, 'utf8')) as { account_id?: unknown };
    if (written.account_id !== account) {
      throw new MigrateError(
        `holo migrate vectors: the Vectorize read\u2019s own config at ${configPath} does not name account ${account}, so no index was read`,
        MIGRATE_EXIT.couldNotCheck
      );
    }
    return {
      argv: [...args, '--config', configPath],
      cwd,
      configPath,
      accountId: account,
      dispose: () => {
        rmSync(cwd, { recursive: true, force: true });
      },
    };
  } catch (error) {
    rmSync(cwd, { recursive: true, force: true });
    throw error;
  }
}

/**
 * One child, already bound to one account's config: argv, cwd and environment.
 *
 * The account arrives inside the plan rather than being read from the process: a
 * read that took it from `process.env` would silently follow the shell's login
 * while the report named this run's index.
 */
function spawnWrangler(
  plan: VectorizeReadPlan
): Promise<{ code: number; stdout: string; stderr: string }> {
  return new Promise((finish) => {
    const child = spawn(WRANGLER_BIN, [...plan.argv], {
      cwd: plan.cwd,
      env: vectorizeReadEnv(plan.accountId),
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    let settled = false;
    const done = (code: number): void => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      finish({ code, stdout, stderr });
    };
    const timer = setTimeout(() => {
      stderr += `\n[vectorize] wrangler ${plan.argv.join(' ')} did not finish in ${String(WRANGLER_TIMEOUT_MS)}ms`;
      try {
        child.kill('SIGKILL');
      } catch {
        // Already gone.
      }
      done(-1);
    }, WRANGLER_TIMEOUT_MS);
    child.stdout?.setEncoding('utf8');
    child.stderr?.setEncoding('utf8');
    child.stdout?.on('data', (chunk: string) => {
      stdout += chunk;
    });
    child.stderr?.on('data', (chunk: string) => {
      stderr += chunk;
    });
    child.on('error', (error) => {
      stderr += error.message;
      done(-1);
    });
    child.on('close', (code) => {
      done(code ?? -1);
    });
  });
}

/**
 * One wrangler call under one account, in a scratch directory removed afterwards.
 *
 * The directory is removed in a `finally` once the child has closed, so a read
 * that fails — a refused credential, a missing index, a killed child — leaves no
 * config behind, and neither does one that succeeds.
 */
async function runWrangler(
  args: readonly string[],
  accountId: string
): Promise<{ code: number; stdout: string; stderr: string }> {
  const plan = vectorizeReadPlan(accountId, args);
  try {
    return await spawnWrangler(plan);
  } finally {
    plan.dispose();
  }
}

/**
 * `wrangler vectorize info <index> --json` — the two numbers that decide whether
 * a missing vector is a fact or a lag.
 *
 * The account is required. It is optional in the TYPE only so the settle poll's
 * default reader keeps its `(indexName) => …` shape; a call that omits it refuses
 * by name instead of inheriting the shell's account. `run` is injected so a local
 * lane can see the account and the argv that reach the read boundary without a
 * Cloudflare account — the same seam `collectVectorIds` already offers.
 */
export async function readVectorizeState(
  indexName: string,
  accountId?: string,
  run: VectorizeReadRunner = (args, account) => runWrangler(args, account)
): Promise<VectorizeState> {
  if (accountId === undefined || accountId.trim() === '') {
    throw new MigrateError(
      'holo migrate vectors: no Cloudflare account was named for the Vectorize read, so this check cannot say which account\u2019s index it read',
      MIGRATE_EXIT.couldNotCheck
    );
  }
  const result = await run(['vectorize', 'info', indexName, '--json'], accountId);
  if (result.code !== 0) {
    const detail = `${result.stdout}\n${result.stderr}`
      .split('\n')
      .map((line) => line.trim())
      .filter((line) => line !== '' && !line.startsWith('🪵'))
      .slice(-6)
      .join(' | ');
    throw new MigrateError(
      `CF_API_REQUEST: wrangler vectorize info ${indexName} exited ${String(result.code)}: ${detail}`,
      MIGRATE_EXIT.couldNotCheck
    );
  }
  let parsed: { vectorCount?: unknown; processedUpToMutation?: unknown };
  try {
    parsed = JSON.parse(result.stdout) as {
      vectorCount?: unknown;
      processedUpToMutation?: unknown;
    };
  } catch {
    throw new MigrateError(
      `CF_API_REQUEST: wrangler vectorize info ${indexName} printed no JSON`,
      MIGRATE_EXIT.couldNotCheck
    );
  }
  const vectorCount = Number(parsed.vectorCount);
  if (!Number.isFinite(vectorCount)) {
    throw new MigrateError(
      `CF_API_REQUEST: wrangler vectorize info ${indexName} printed no vectorCount`,
      MIGRATE_EXIT.couldNotCheck
    );
  }
  const mutation = parsed.processedUpToMutation;
  return {
    vectorCount,
    processedUpToMutation: typeof mutation === 'string' && mutation !== '' ? mutation : null,
  };
}

/**
 * Every id the index lists, read under the account the report validated.
 *
 * The listing pages at 1,000 ids per call, so it keeps `collectVectorIds`' paging
 * and retry policy — what changes is only which account each child runs under.
 * `api.listVectorIds` is deliberately NOT used here: that client's wrangler path
 * builds its own environment and its own working directory, which is how a private
 * override could list one account's index while the report named another's. Every
 * page is spawned by `runWrangler`, so every page is bound to this account's own
 * `--config` in its own scratch directory.
 */
export async function listVectorIdsForAccount(
  indexName: string,
  accountId: string
): Promise<string[]> {
  return await collectVectorIds(indexName, async (args) =>
    runWranglerWithRetry(args, (argv) => runWrangler(argv, accountId))
  );
}

/**
 * Waits until Vectorize has stopped changing, and returns the ids it listed.
 *
 * Two things make an index settled here, and a fresh index fails the first of
 * them: its counters have to show a processed mutation at all (for about twenty
 * seconds after a write the live service answers `vectorCount: 0` with no
 * `processedUpToMutation`, which is "not started", not "finished"), and then
 * `vectorCount` AND `processedUpToMutation` have to stay the same across
 * `stablePolls` consecutive readings. Only then may a vector be called missing; a
 * run that read once straight after the upsert would report vectors that arrive a
 * minute later.
 *
 * The listing is held to the same test when `readIds` is given, because it lags
 * the counters: it has to come back identical as well, and it has to agree with
 * the count the index reports. A single listing read is never evidence — it can
 * still name a vector the index has already dropped, and still miss one it has
 * just taken in.
 *
 * Agreement has to HOLD for `quietMs`, not merely last a few polls: both of these
 * numbers come from replicas that answer a stale-but-internally-consistent view
 * for ten to twenty seconds after a write, so a short window can sit entirely
 * inside one stale view and report it as settled.
 */
export async function waitForVectorizeSettled(
  indexName: string,
  options: {
    readonly budgetMs?: number;
    readonly pollMs?: number;
    readonly stablePolls?: number;
    /** How long the readings must agree without changing before they are believed. */
    readonly quietMs?: number;
    /**
     * The count the index must have reached before an unchanged reading counts.
     *
     * The live service updates `vectorCount` on its own schedule — measured: the
     * counter stayed at 0 for twenty seconds after a write while
     * `processedUpToMutation` was already moving — so "unchanged at 0" is the
     * state that proves nothing. A missing count keeps the poll running to the
     * budget, which is exactly the wait the contract asks for before any vector is
     * called missing.
     */
    readonly minVectorCount?: number;
    /**
     * Reads the ids the index lists, when a verdict depends on them.
     *
     * Given this, the listing joins the settle test: it must stay unchanged for
     * the quiet window and match `vectorCount`, so a verdict is never taken from
     * one read taken while the index is still propagating.
     */
    readonly readIds?: (indexName: string) => Promise<readonly string[]>;
    readonly now?: () => number;
    readonly sleep?: (ms: number) => Promise<void>;
    readonly read?: (indexName: string) => Promise<VectorizeState>;
  } = {}
): Promise<{
  readonly state: VectorizeState;
  /** The ids listed on the poll that settled (the last read when it did not). */
  readonly ids: readonly string[];
  readonly waitedMs: number;
  readonly settled: boolean;
}> {
  const budgetMs = options.budgetMs ?? VECTORIZE_SETTLE_BUDGET_MS;
  const pollMs = options.pollMs ?? VECTORIZE_POLL_MS;
  const stablePolls = Math.max(1, options.stablePolls ?? VECTORIZE_STABLE_POLLS);
  const quietMs = Math.max(0, options.quietMs ?? VECTORIZE_QUIET_MS);
  const now = options.now ?? (() => Date.now());
  const sleep = options.sleep ?? ((ms: number) => new Promise((finish) => setTimeout(finish, ms)));
  const read = options.read ?? readVectorizeState;
  const readIds = options.readIds;

  const startedAt = now();
  let previous = await read(indexName);
  let previousIds: readonly string[] = readIds === undefined ? [] : await readIds(indexName);
  let unchanged = 0;
  // When the counters and the listing first agreed, so agreement has to hold for
  // `quietMs` and not merely for a few polls: a stale view is stable for seconds.
  let quietSince: number | null = null;
  for (;;) {
    const waitedMs = now() - startedAt;
    if (waitedMs >= budgetMs)
      return { state: previous, ids: previousIds, waitedMs, settled: false };
    await sleep(pollMs);
    const next = await read(indexName);
    const sameCounters =
      next.vectorCount === previous.vectorCount &&
      next.processedUpToMutation === previous.processedUpToMutation;
    previous = next;
    const ids = readIds === undefined ? previousIds : await readIds(indexName);
    const sameListing = readIds === undefined || sameIds(ids, previousIds);
    previousIds = ids;
    const processed = next.processedUpToMutation !== null;
    const counted =
      options.minVectorCount === undefined || next.vectorCount >= options.minVectorCount;
    // The listing and the counters are read by different endpoints and disagree
    // for a moment after every write, so a listing that contradicts the count is
    // another reading to wait out, not a verdict.
    const agreesWithCount = readIds === undefined || ids.length === next.vectorCount;
    if (!sameCounters || !sameListing || !agreesWithCount || !processed || !counted) {
      unchanged = 0;
      quietSince = null;
      continue;
    }
    unchanged += 1;
    quietSince ??= now();
    if (unchanged >= stablePolls && now() - quietSince >= quietMs) {
      return { state: next, ids, waitedMs: now() - startedAt, settled: true };
    }
  }
}

/** This D1's Vectorize namespace, from `embedding_state`; null when nothing wrote one. */
async function readNamespace(
  api: CfApi,
  databaseId: string,
  space: EmbeddingSpaceFacts
): Promise<string | null> {
  const rows = await api.rows<{ value: string }>(
    databaseId,
    'SELECT value FROM embedding_state WHERE key = ?',
    [space.namespaceKey]
  );
  const value = rows[0]?.value;
  return typeof value === 'string' && value !== '' ? value : null;
}

/** Destination-D1 provenance summary: document coverage, incomplete/errored jobs, and space attribution. */
const EMBEDDING_PROVENANCE_SUMMARY_SQL = `SELECT (SELECT count(*) FROM documents) AS documents,
       (SELECT count(DISTINCT d.id)
          FROM documents d
          JOIN embedding_jobs j
            ON j.documentId = d.id
           AND j.documentRevision = d.revision
         WHERE j.status = 'complete'
           AND j.embedding_space_id = ?
           AND j.last_error IS NULL) AS embedded_documents,
       (SELECT count(*)
          FROM embedding_jobs
         WHERE status != 'complete'
            OR last_error IS NOT NULL) AS incomplete_jobs,
       (SELECT count(DISTINCT documentId)
          FROM embedding_jobs
         WHERE embedding_space_id IS NOT NULL
           AND trim(embedding_space_id) != ''
           AND embedding_space_id != ?) AS other_space_documents,
       (SELECT count(*)
          FROM embedding_jobs
         WHERE embedding_space_id IS NOT NULL
           AND trim(embedding_space_id) != ''
           AND embedding_space_id != ?) AS other_space_jobs,
       (SELECT count(*)
          FROM embedding_jobs
         WHERE status = 'complete'
           AND (embedding_space_id IS NULL OR trim(embedding_space_id) = '')) AS unattributed_complete_jobs`;

/** Jobs grouped by `embedding_space_id` so every foreign or unassigned space is visible. */
const EMBEDDING_JOBS_BY_SPACE_SQL = `SELECT embedding_space_id AS space_id, count(*) AS n
  FROM embedding_jobs
 GROUP BY embedding_space_id
 ORDER BY embedding_space_id`;

/** Non-negative integer read from a D1 scalar column, failing closed when unreadable. */
function nonNegativeCount(value: unknown, column: string): number {
  const n =
    typeof value === 'number'
      ? value
      : typeof value === 'string' && value.trim() !== ''
        ? Number(value)
        : Number.NaN;
  if (!Number.isFinite(n) || n < 0 || !Number.isInteger(n)) {
    throw new MigrateError(
      `holo migrate vectors: destination D1 answered no valid count for ${column}`,
      MIGRATE_EXIT.couldNotCheck
    );
  }
  return n;
}

/**
 * Reads remote embedding provenance solely from destination Cloudflare D1.
 *
 * Verifies current-revision document coverage (`documents.id = embedding_jobs.documentId
 * AND documents.revision = embedding_jobs.documentRevision AND status = 'complete'
 * AND embedding_space_id = space.spaceId AND last_error IS NULL`), non-complete or
 * errored/superseded jobs, any foreign `embedding_space_id`, and any complete job with
 * a NULL or blank `embedding_space_id`.
 */
export async function readEmbeddingProvenance(
  api: CfApi,
  databaseId: string,
  space: EmbeddingSpaceFacts
): Promise<EmbeddingProvenance> {
  const summaryRows = await api.rows<{
    documents: unknown;
    embedded_documents: unknown;
    incomplete_jobs: unknown;
    other_space_documents: unknown;
    other_space_jobs: unknown;
    unattributed_complete_jobs: unknown;
  }>(databaseId, EMBEDDING_PROVENANCE_SUMMARY_SQL, [space.spaceId, space.spaceId, space.spaceId]);

  const summary = summaryRows[0];
  if (summary === undefined) {
    throw new MigrateError(
      'holo migrate vectors: destination D1 answered no embedding provenance summary',
      MIGRATE_EXIT.couldNotCheck
    );
  }

  const spaceRows = await api.rows<{ space_id: unknown; n: unknown }>(
    databaseId,
    EMBEDDING_JOBS_BY_SPACE_SQL
  );
  const jobsBySpace: Record<string, number> = {};
  const otherSpaceSet = new Set<string>();
  for (const row of spaceRows) {
    const count = nonNegativeCount(row.n, 'embedding_jobs.n');
    const raw = typeof row.space_id === 'string' ? row.space_id : null;
    const isBlank = raw === null || raw.trim() === '';
    const key = isBlank ? '(unassigned)' : raw;
    jobsBySpace[key] = (jobsBySpace[key] ?? 0) + count;
    if (!isBlank && raw !== space.spaceId) {
      otherSpaceSet.add(raw);
    }
  }

  return {
    documents: nonNegativeCount(summary.documents, 'documents'),
    embeddedDocuments: nonNegativeCount(summary.embedded_documents, 'embedded_documents'),
    incompleteJobs: nonNegativeCount(summary.incomplete_jobs, 'incomplete_jobs'),
    otherSpaceDocuments: nonNegativeCount(summary.other_space_documents, 'other_space_documents'),
    otherSpaceJobs: nonNegativeCount(summary.other_space_jobs, 'other_space_jobs'),
    otherSpaces: [...otherSpaceSet].sort((left, right) => left.localeCompare(right)),
    unattributedCompleteJobs: nonNegativeCount(
      summary.unattributed_complete_jobs,
      'unattributed_complete_jobs'
    ),
    jobsBySpace,
  };
}

/**
 * Renders the human `made by:` line from destination D1 provenance.
 *
 * Emits `none in any other` ONLY when `documents > 0`, `embeddedDocuments === documents`,
 * `incompleteJobs === 0`, `otherSpaceJobs === 0`, and `unattributedCompleteJobs === 0`.
 * Otherwise names every foreign/unattributed space or incomplete/empty condition explicitly.
 */
export function formatMadeByLine(spaceId: string, provenance: EmbeddingProvenance): string {
  const base = `made by: ${spaceId} (Workers AI) \u2014 ${formatCount(
    provenance.embeddedDocuments
  )} of ${formatCount(provenance.documents)} documents embedded in that space`;
  const clean =
    provenance.documents > 0 &&
    provenance.embeddedDocuments === provenance.documents &&
    provenance.incompleteJobs === 0 &&
    provenance.otherSpaceJobs === 0 &&
    provenance.unattributedCompleteJobs === 0;
  if (clean) {
    return `${base}, none in any other`;
  }

  const issues: string[] = [];
  if (provenance.otherSpaceJobs > 0) {
    const spaces =
      provenance.otherSpaces.length > 0 ? provenance.otherSpaces.join(', ') : '(unknown space)';
    issues.push(`${formatCount(provenance.otherSpaceJobs)} job(s) in other space(s): ${spaces}`);
  }
  if (provenance.unattributedCompleteJobs > 0) {
    issues.push(
      `${formatCount(provenance.unattributedCompleteJobs)} complete job(s) with unattributed (NULL) embedding_space_id`
    );
  }
  if (provenance.documents === 0) {
    issues.push('archive holds no documents');
  } else if (provenance.embeddedDocuments < provenance.documents) {
    issues.push(
      `${formatCount(provenance.documents - provenance.embeddedDocuments)} document(s) not embedded at current revision`
    );
  }
  if (provenance.incompleteJobs > 0) {
    issues.push(`${formatCount(provenance.incompleteJobs)} incomplete or errored job(s)`);
  }
  if (issues.length === 0) {
    issues.push('embedding provenance incomplete');
  }
  return `${base}; ${issues.join('; ')}`;
}

/** The `embedding jobs` figure: every row counted by status, in a stable order. */
function jobsLine(jobsByStatus: Readonly<Record<string, number>>): string {
  const entries = Object.entries(jobsByStatus).sort(([left], [right]) => left.localeCompare(right));
  if (entries.length === 0) return 'embedding jobs: none';
  return `embedding jobs: ${entries
    .map(([status, count]) => `${status} ${formatCount(count)}`)
    .join(', ')}`;
}

/** True when two listings name the same ids, whatever order they arrive in. */
function sameIds(left: readonly string[], right: readonly string[]): boolean {
  if (left.length !== right.length) return false;
  const sortedLeft = [...left].sort();
  const sortedRight = [...right].sort();
  return sortedLeft.every((id, index) => id === sortedRight[index]);
}

/**
 * Why a report is not complete, as one stable token instead of prose.
 *
 * The order below is also the exact precedence `vectorVerdict` reports them in:
 * `index_unsettled` > `missing_vectors` > `extra_vectors` >
 * `embedding_space_mismatch` > `embedding_jobs_incomplete` > `missing_namespace`.
 */
export type VectorVerdictReason =
  | 'index_unsettled'
  | 'missing_vectors'
  | 'extra_vectors'
  | 'embedding_space_mismatch'
  | 'embedding_jobs_incomplete'
  | 'missing_namespace';

/**
 * What an incomplete report tells the operator to do about an unsettled index.
 *
 * One sentence, exported so the report line and the JSON field cannot drift: the
 * operator reads the same advice whichever format they asked for.
 */
export const UNSETTLED_RECHECK = 'retry after the index settles';

/**
 * The advice with the wait's own bound named.
 *
 * `budgetMs` is the settle budget the report actually ran under — five minutes by
 * contract — so an operator reading the JSON knows how long the failed attempt
 * waited before it asks for the retry, instead of guessing.
 */
export function unsettledRecheck(budgetMs: number): string {
  return `${UNSETTLED_RECHECK} (Vectorize applies writes asynchronously; this check waited up to ${String(
    Math.round(budgetMs / 1000)
  )} s)`;
}

/** The report line for a poll that reached its budget: what happened, and what to do. */
export function unsettledReportLine(waitedMs: number): string {
  return `vectors: the index did not settle after ${String(
    Math.round(waitedMs / 1000)
  )} s — ${UNSETTLED_RECHECK}`;
}

/** What the report's verdict is, and the lines that carry it. */
export interface VectorVerdict {
  /** True only when settled, IDs match, namespace is set, and destination provenance is complete. */
  readonly complete: boolean;
  /** The line naming an unsettled index and the advice; null when the poll settled. */
  readonly unsettledLine: string | null;
  /** The stable token naming why this report is incomplete; null when it is complete. */
  readonly reason: VectorVerdictReason | null;
  /** 0 when complete, else 1 — the number `holo migrate` exits with. */
  readonly exitCode: number;
}

/** What `vectorVerdict` decides from. */
export interface VectorVerdictInput {
  readonly missing: number;
  readonly extra: number;
  readonly provenance: Pick<
    EmbeddingProvenance,
    | 'documents'
    | 'embeddedDocuments'
    | 'incompleteJobs'
    | 'otherSpaceJobs'
    | 'unattributedCompleteJobs'
  >;
  readonly namespace: string | null;
  /**
   * Whether the settle poll believed the index.
   *
   * Optional ONLY for direct unit callers; `vectorReport` takes a
   * `VectorObservation` where `settled` is required, so no production report can
   * omit the bit.
   */
  readonly settled?: boolean;
  /** How long the poll waited, when the caller has a wait to report. */
  readonly settledAfterMs?: number;
}

/**
 * The verdict, decided solely from destination Vectorize settle/ID equality and
 * destination D1 provenance + namespace state.
 */
export function vectorVerdict(input: VectorVerdictInput): VectorVerdict {
  const settled = input.settled ?? true;
  const missingClean = input.missing === 0;
  const extraClean = input.extra === 0;
  const spaceClean =
    input.provenance.otherSpaceJobs === 0 && input.provenance.unattributedCompleteJobs === 0;
  const jobsClean =
    input.provenance.documents > 0 &&
    input.provenance.embeddedDocuments === input.provenance.documents &&
    input.provenance.incompleteJobs === 0;
  const namespaceClean = input.namespace !== null && input.namespace.trim() !== '';

  const reason: VectorVerdictReason | null = !settled
    ? 'index_unsettled'
    : !missingClean
      ? 'missing_vectors'
      : !extraClean
        ? 'extra_vectors'
        : !spaceClean
          ? 'embedding_space_mismatch'
          : !jobsClean
            ? 'embedding_jobs_incomplete'
            : !namespaceClean
              ? 'missing_namespace'
              : null;
  const complete = reason === null;
  return {
    complete,
    unsettledLine: settled
      ? null
      : input.settledAfterMs === undefined
        ? `vectors: the index did not settle — ${UNSETTLED_RECHECK}`
        : unsettledReportLine(input.settledAfterMs),
    reason,
    exitCode: complete ? MIGRATE_EXIT.ok : MIGRATE_EXIT.notDone,
  };
}

/**
 * What the production report is decided from: every bit, the settle included.
 *
 * `settled` is REQUIRED here, and that is the whole point. `verifyVectorCompleteness`
 * hands this object the poll's own `settled` field, so the one place a report is
 * assembled cannot fall back to "assume it settled": a matching id set from a
 * timed-out poll would be an incomplete report only if the bit arrived, and
 * `tsc` refuses the object when it does not.
 */
export interface VectorObservation {
  /** Passage ids the index does not hold. */
  readonly missing: readonly string[];
  /** Index ids that are not passages. */
  readonly extra: readonly string[];
  /** Whether the settle poll believed the index. Never inferred from the ids. */
  readonly settled: boolean;
  /** How long the poll waited before it answered. */
  readonly settledAfterMs?: number;
}

/** Everything the report presents, beside the observation it decides from. */
export interface VectorReportFacts {
  readonly target: Pick<ReembedTarget, 'label' | 'databaseName' | 'indexName'>;
  readonly space: EmbeddingSpaceFacts;
  readonly namespace: string | null;
  readonly passageIds: readonly string[];
  readonly indexIds: readonly string[];
  readonly jobsByStatus: Readonly<Record<string, number>>;
  readonly provenance: EmbeddingProvenance;
  readonly vectorCount: number;
  readonly processedUpToMutation: string | null;
  /** The budget the poll ran under, named in the retry advice. */
  readonly settleBudgetMs: number;
}

/**
 * The report `holo migrate vectors` prints, assembled from one observation.
 *
 * `vectorReport` is the one constructor both presentations read, so the CLI's
 * human lines and its JSON cannot disagree about the verdict: `lines` and the
 * fields `vectorsReportJson` serializes come from this same object.
 */
export function vectorReport(
  observation: VectorObservation,
  facts: VectorReportFacts
): CompletenessReport {
  const verdict = vectorVerdict({
    missing: observation.missing.length,
    extra: observation.extra.length,
    provenance: facts.provenance,
    namespace: facts.namespace,
    settled: observation.settled,
    ...(observation.settledAfterMs === undefined
      ? {}
      : { settledAfterMs: observation.settledAfterMs }),
  });
  // Unformatted, exactly as gate step 19 reads it: `11895 of 11895`, never
  // `11,895 of 11,895`.
  const summary =
    `vectors: ${String(facts.indexIds.length)} of ${String(facts.passageIds.length)} passages, ` +
    `missing ${String(observation.missing.length)}, extra ${String(observation.extra.length)}`;
  const madeBy = formatMadeByLine(facts.space.spaceId, facts.provenance);

  const lines: string[] = [
    `archive: ${facts.target.label} (${facts.target.databaseName})`,
    `index: ${facts.target.indexName}`,
    `space: ${facts.space.spaceId}`,
    `namespace: ${facts.namespace ?? '(none — nothing has been embedded here)'}`,
    `vectorCount: ${formatCount(facts.vectorCount)}${
      observation.settled ? '' : ' (the index did not settle)'
    }`,
    jobsLine(facts.jobsByStatus),
    summary,
  ];
  if (observation.missing.length > 0) {
    lines.push(`missing: ${observation.missing.join(', ')}`);
  }
  if (observation.extra.length > 0) lines.push(`extra: ${observation.extra.join(', ')}`);
  if (verdict.unsettledLine !== null) lines.push(verdict.unsettledLine);
  lines.push(madeBy);
  if (!verdict.complete) lines.push(NOT_COMPLETE_LINE);

  return {
    archive: facts.target.label,
    database: facts.target.databaseName,
    index: facts.target.indexName,
    spaceId: facts.space.spaceId,
    passages: facts.passageIds.length,
    vectors: facts.indexIds.length,
    missing: observation.missing,
    extra: observation.extra,
    jobsByStatus: facts.jobsByStatus,
    documents: facts.provenance.documents,
    embeddedDocuments: facts.provenance.embeddedDocuments,
    incompleteJobs: facts.provenance.incompleteJobs,
    otherSpaceDocuments: facts.provenance.otherSpaceDocuments,
    otherSpaceJobs: facts.provenance.otherSpaceJobs,
    otherSpaces: facts.provenance.otherSpaces,
    unattributedCompleteJobs: facts.provenance.unattributedCompleteJobs,
    jobsBySpace: facts.provenance.jobsBySpace,
    madeBy,
    namespace: facts.namespace,
    vectorCount: facts.vectorCount,
    processedUpToMutation: facts.processedUpToMutation,
    settledAfterMs: observation.settledAfterMs ?? 0,
    settled: observation.settled,
    reason: verdict.reason,
    recheck: observation.settled ? null : unsettledRecheck(facts.settleBudgetMs),
    lines,
    complete: verdict.complete,
    exitCode: verdict.exitCode,
  };
}

/** What one settle poll answered, and the ids it listed on that answer. */
export interface RemoteVectorPoll {
  /** The ids the poll listed; the index's own order, as `list-vectors` returns it. */
  readonly ids: readonly string[];
  /** Whether the poll ever observed the index settled. Never inferred from the ids. */
  readonly settled: boolean;
  /** How long the poll waited before it answered. */
  readonly waitedMs: number;
  /** The counters the poll's last read saw. */
  readonly state: VectorizeState;
}

/** Everything gathered beside the poll, needed to present the report. */
export interface RemoteVectorEvidence {
  readonly target: Pick<ReembedTarget, 'label' | 'databaseName' | 'indexName'>;
  readonly space: EmbeddingSpaceFacts;
  readonly namespace: string | null;
  readonly passageIds: readonly string[];
  readonly jobsByStatus: Readonly<Record<string, number>>;
  readonly provenance: EmbeddingProvenance;
  /** The budget the poll ran under, named in the retry advice. */
  readonly settleBudgetMs: number;
}

/**
 * The report a settle poll answers, assembled at the one boundary between the
 * poll and the constructor.
 *
 * `verifyVectorCompleteness` calls this with the poll it actually ran, and this
 * function does the only two things the boundary may do: compare the poll's ids
 * with the archive's passages, and hand the poll's own `settled` bit and wait to
 * `vectorReport`. A literal `settled: true` here would make an equal-ID timeout
 * read as a complete index — the defect F-005 was — so the bit is copied from the
 * poll, never recomputed from the ids. Exported so the local regression can hand
 * it an unsettled poll without standing up an index.
 */
export function verifyRemoteVectors(
  poll: RemoteVectorPoll,
  evidence: RemoteVectorEvidence
): CompletenessReport {
  const passageSet = new Set(evidence.passageIds);
  const indexSet = new Set(poll.ids);
  const missing = evidence.passageIds.filter((id) => !indexSet.has(id)).sort();
  const extra = poll.ids.filter((id) => !passageSet.has(id)).sort();

  return vectorReport(
    {
      missing,
      extra,
      settled: poll.settled,
      settledAfterMs: poll.waitedMs,
    },
    {
      target: evidence.target,
      space: evidence.space,
      namespace: evidence.namespace,
      passageIds: evidence.passageIds,
      indexIds: poll.ids,
      jobsByStatus: evidence.jobsByStatus,
      provenance: evidence.provenance,
      vectorCount: poll.state.vectorCount,
      processedUpToMutation: poll.state.processedUpToMutation,
      settleBudgetMs: evidence.settleBudgetMs,
    }
  );
}

/**
 * The report `holo migrate vectors --env rehearsal` prints.
 *
 * Reads ONLY destination Cloudflare D1 and Vectorize. Everything this function
 * does is gather: the D1 rows, the settle poll, and destination D1 embedding
 * provenance. The decision and both presentations belong to `verifyRemoteVectors`,
 * which takes the poll's own `settled` bit — there is no path here that recomputes
 * the settle from the ids, and none that can omit it.
 */
export async function verifyVectorCompleteness(
  target: ReembedTarget,
  options: CompletenessOptions = {}
): Promise<CompletenessReport> {
  const api = options.api ?? createCfApi({ accountId: target.accountId });
  const print = options.print ?? (() => {});
  const space = options.space ?? readEmbeddingSpace();
  const settleBudgetMs = options.settleBudgetMs ?? VECTORIZE_SETTLE_BUDGET_MS;

  const passageRows = await api.rows<{ id: string }>(
    target.databaseId,
    'SELECT id FROM passages ORDER BY id'
  );
  const passageIds = passageRows.map((row) => String(row.id));

  // Every verdict passes through the settle wait, and its ids come from the poll
  // that settled: Vectorize's listing lags its own counters, so a read taken
  // straight after a delete can still name the deleted vector and a read taken
  // after an upsert can still miss the new one. Concluding from one such read is
  // how an index that swapped a migrated passage for a stranger reads
  // `missing 0, extra 0` and exits 0. There is no short-circuit: an index whose
  // listing already looks right is waited for like any other, because "looks
  // right" is exactly what a stale listing looks like — and when the wait reaches
  // its budget, the poll's `settled: false` travels into the report instead of
  // being replaced by "the ids match".
  //
  // Both reads are bound to `target.accountId` HERE, because both are subprocess
  // calls: each child runs in its own scratch directory with an explicit `--config`
  // naming only that account, and its environment names the same account. Passing
  // `api.listVectorIds` instead would page the index from whatever account that
  // client's own wrangler path resolved — the same index name in a different
  // account answers a different listing, which is precisely the confusion F-013
  // recorded and the config preference F-016 found still live.
  const poll = await waitForVectorizeSettled(target.indexName, {
    minVectorCount: passageIds.length,
    read: (indexName: string) => readVectorizeState(indexName, target.accountId),
    readIds: (indexName: string) => listVectorIdsForAccount(indexName, target.accountId),
    ...(options.settleBudgetMs === undefined ? {} : { budgetMs: options.settleBudgetMs }),
    ...(options.pollMs === undefined ? {} : { pollMs: options.pollMs }),
    ...(options.now === undefined ? {} : { now: options.now }),
    ...(options.sleep === undefined ? {} : { sleep: options.sleep }),
  });

  const namespace = await readNamespace(api, target.databaseId, space);
  const provenance = await readEmbeddingProvenance(api, target.databaseId, space);

  const jobRows = await api.rows<{ status: string; n: number }>(
    target.databaseId,
    'SELECT status, count(*) AS n FROM embedding_jobs GROUP BY status'
  );
  const jobsByStatus: Record<string, number> = {};
  for (const row of jobRows) jobsByStatus[String(row.status)] = Number(row.n);

  const report = verifyRemoteVectors(
    { ids: poll.ids, settled: poll.settled, waitedMs: poll.waitedMs, state: poll.state },
    { target, space, namespace, passageIds, jobsByStatus, provenance, settleBudgetMs }
  );

  for (const line of report.lines) print(line);
  return report;
}

// ── the stage ──────────────────────────────────────────────────────────────

/** What the stage is given. */
export interface EmbedQueueStageOptions {
  /**
   * The destination to queue. Omitted in the rehearsal: the stage then resolves
   * the environment the runner was given out of `packages/archive/wrangler.jsonc`,
   * so an `--env` is the only thing an operator names. A test owns its own
   * throwaway stack and passes it here.
   */
  readonly target?: ReembedTarget;
  /** The archive facts; read from the archive package when omitted. */
  readonly space?: EmbeddingSpaceFacts;
}

/**
 * Stage 40: queue every document that has no embedding job yet.
 *
 * It queues and returns. The embedding itself belongs to the rehearsal Worker's
 * minute cron (Sprint 02's `runEmbeddingJobs`), and `rehearse` must never wait for
 * it: the wait is the operator's gate step, not the copy.
 */
export function embedQueueStage(options: EmbedQueueStageOptions = {}): Stage {
  const target = (context: StageContext): ReembedTarget =>
    options.target ?? archiveTarget(context.env);
  return {
    name: EMBED_QUEUE_STAGE_NAME,
    order: EMBED_QUEUE_STAGE_ORDER,
    async run(context: StageContext): Promise<StageResult> {
      const report = await enqueueEmbeddingBackfill(target(context), {
        ...(options.space === undefined ? {} : { space: options.space }),
        // The stage's own line is the runner's; the count line is the operator's.
        print: (line: string) => process.stdout.write(`${line}\n`),
      });
      return {
        line: `queued ${formatCount(report.queued)} documents for embedding`,
        counts: { queued: report.queued },
      };
    },
    async verify(context: StageContext): Promise<boolean> {
      return (
        (await countDocumentsWithoutJob(target(context), {
          ...(options.space === undefined ? {} : { space: options.space }),
        })) === 0
      );
    },
  };
}

/** The stage `stage-list.ts` registers. */
export const EMBED_QUEUE_STAGE: Stage = embedQueueStage();
