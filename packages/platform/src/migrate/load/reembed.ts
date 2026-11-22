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
 *    with that listing, one id at a time. Equal counts
 *    never pass: one deleted vector and one foreign vector read as `missing 1,
 *    extra 1` and `vectors: not complete`, exit 1. The last figure is the local
 *    fleet's own telemetry row count for role `embed`, read from the platform's
 *    Postgres — the archive's embedding service is Workers AI, so this number must
 *    be 0, and a nonzero one fails the verdict (it is part of `complete`, not a
 *    footnote beside it). It is counted from THIS archive and no other: the
 *    platform's ledger holds every `embed` row it has ever written, so an
 *    unscoped count is a property of which database `DATABASE_URL` names rather
 *    than of the move (measured 2026-11-10: 321 rows on a rehearsal that embedded
 *    all 220 passages through Workers AI). The window opens at the first job this
 *    archive queued — `embed-queue` is the LAST stage (order 40), every stage that
 *    writes content runs before it, and nothing under `load/` may call the fleet's
 *    embed client, so no embedding of this move can predate its own queue — and it
 *    closes at the instant the report reads the ledger, so the line names the
 *    whole interval a nonzero figure would have to come from. An archive that has
 *    queued no job has no window, and this report refuses (exit 4) rather than
 *    printing a zero it did not measure; so does a start older than the archive's
 *    own oldest content, because an instant that merely parses (1970, say) would
 *    count the platform's entire history; and so does a start later than the
 *    check itself, because a queue stamped in the future has not happened and its
 *    window is empty for a reason that has nothing to do with this move. So does
 *    content stamped AFTER the check: that archive's age cannot be measured, so
 *    the floor the queue is held to cannot be applied, and an unapplied floor is
 *    exactly how the platform's whole ledger gets counted — which is why the
 *    reader refuses such an archive instead of standing the floor down.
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
 * imports must find nothing), wait for an embedding inside the rehearsal, or
 * accept a count match as proof. The archive package is read as DATA — its pinned
 * space id, its namespace state key and the door's "unassigned" space revision —
 * because this zone may not import that package's source.
 */
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import postgres from 'postgres';

import { resolveDatabaseUrl } from '../../db/connection.ts';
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
/** The line the report prints when the local fleet was asked for no embedding. */
export const LOCAL_FLEET_LINE = 'local-fleet embedding calls: 0';
/** The verdict line a report prints when any id is missing or extra. */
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
/** The role whose rows are the local fleet's embedding calls. */
export const LOCAL_FLEET_EMBED_ROLE = 'embed';
/**
 * An ISO 8601 instant, as this archive's own rows spell one.
 *
 * Every writer of `embedding_jobs.createdAt` stamps `new Date().toISOString()`,
 * so anything else is a value this module cannot place in time. A shape this
 * strict refuses a guess: `Date.parse` happily reads `2026` as the first of
 * January, which would widen the window back over the platform's whole ledger.
 * The capture groups are there because the SHAPE alone is not enough: both
 * `Date.parse` and SQLite normalize an impossible calendar date (`2026-02-30`
 * becomes 2 March), so `parsedInstant` round-trips every component through
 * `Date.UTC` and refuses a stamp the calendar does not have instead of silently
 * moving it. A window opened by a normalized date would be a window nobody wrote.
 *
 * Two things this shape does NOT buy, both of which the report states rather than
 * hides. (a) The D1 read that selects the first job sorts by the instant SQLite
 * parses out of the stamp rather than by the raw text, so an offset-bearing row is
 * placed where it belongs — but a stamp SQLite cannot parse sorts FIRST (a NULL
 * key), which is deliberate: the unreadable row is handed to `instantOf` and
 * refused by name instead of being quietly skipped for a later, readable one. (b)
 * An instant this module can read is not automatically this archive's:
 * `1970-01-01T00:00:00.000Z` parses, so the content floor below is what refuses
 * it, and a stamp later than the check itself is refused for the same reason.
 */
const ISO_INSTANT =
  /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.(\d+))?(Z|[+-]\d{2}:\d{2})$/;

/**
 * The instant one ISO stamp names, or `NaN` when the calendar does not have it.
 *
 * `Date.UTC` normalizes an out-of-range component the same way `Date.parse` does,
 * so the check is a round trip: build the instant from the written components and
 * ask the resulting `Date` for those same components. February 30 answers March 2
 * and is refused; so is hour 24, minute 60 and a `-00:00`-free offset that is not
 * a real zone shape (the regex already pins the shape). Only a stamp whose every
 * written component survives the round trip is an instant this module will use.
 *
 * The UTC OFFSET is not a date component, so the round trip above cannot see it:
 * `2026-11-10T10:31:45.123+00:99` has a perfectly valid calendar date and would
 * be turned into a finite instant by offset arithmetic, which is a stamp no
 * writer ever produced. A zone offset's hour is 00–23 and its minute 00–59, so
 * both are validated before any arithmetic — an impossible offset is refused
 * exactly like an impossible date, never normalized into a window.
 */
function parsedInstant(match: RegExpExecArray): number {
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const hour = Number(match[4]);
  const minute = Number(match[5]);
  const second = Number(match[6]);
  const fraction = match[7];
  const millis = fraction === undefined ? 0 : Number(fraction.padEnd(3, '0').slice(0, 3));
  const literal = Date.UTC(year, month - 1, day, hour, minute, second, millis);
  const probe = new Date(literal);
  if (
    probe.getUTCFullYear() !== year ||
    probe.getUTCMonth() !== month - 1 ||
    probe.getUTCDate() !== day ||
    probe.getUTCHours() !== hour ||
    probe.getUTCMinutes() !== minute ||
    probe.getUTCSeconds() !== second ||
    probe.getUTCMilliseconds() !== millis
  ) {
    return Number.NaN;
  }
  const zone = match[8] ?? 'Z';
  if (zone === 'Z') return literal;
  const offsetHours = Number(zone.slice(1, 3));
  const offsetMinutes = Number(zone.slice(4, 6));
  // A UTC offset is not a date component, so the calendar round trip above never
  // sees it: `+00:99` would add 99 minutes and make a finite instant out of a
  // stamp no writer produced. Validate the offset itself before the arithmetic.
  if (offsetHours > 23 || offsetMinutes > 59) return Number.NaN;
  const sign = zone.startsWith('-') ? -1 : 1;
  const offsetMs = (offsetHours * 60 + offsetMinutes) * 60_000;
  return literal - sign * offsetMs;
}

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

/** What `verifyVectorCompleteness` is given. */
export interface CompletenessOptions {
  /** A client to reuse; one is created for the target's account when omitted. */
  readonly api?: CfApi;
  /** The platform Postgres holding `inference_telemetry`; resolved from the environment when omitted. */
  readonly databaseUrl?: string;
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
  /** `SELECT count(*) FROM passages` — the letter P of the report line. */
  readonly passages: number;
  /** How many ids the index listed — the letter Q of the report line. */
  readonly vectors: number;
  /** Passage ids the index does not hold, sorted. */
  readonly missing: readonly string[];
  /** Index ids that are not passages, sorted. */
  readonly extra: readonly string[];
  /** Every `embedding_jobs` row, counted by status. */
  readonly jobsByStatus: Readonly<Record<string, number>>;
  /** `inference_telemetry` rows with role `embed`: the local fleet's calls, counted from the window below. */
  readonly localFleetEmbeddingCalls: number;
  /** The instant the local-fleet figure is counted from: this archive's first queued job. */
  readonly localFleetWindowStart: string;
  /** The instant the local-fleet figure stops: the moment it was read. */
  readonly localFleetWindowEnd: string;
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
  /** True only when both id lists are empty, the local fleet made no call, AND the poll settled. */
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

/**
 * The D1's own account of when this archive's embedding work began.
 *
 * `count(*)` is read beside the first job so "no job yet" and "a job whose
 * timestamp cannot be placed" are different answers: the first is an archive that
 * has queued nothing, the second is an archive whose evidence is broken. Both
 * refuse, and each names itself. The oldest content stamp comes along because an
 * instant that parses is not yet an instant this archive could have queued: a
 * `createdAt` of 1970 would otherwise open the window over the platform's whole
 * ledger.
 *
 * The first job is selected by the instant SQLite parses out of the text, not by
 * the text itself: `createdAt` is a TEXT column, so `min(createdAt)` is a
 * lexicographic minimum and a stamp carrying an offset can sort on the wrong side
 * of a `Z` stamp it actually precedes. `julianday` places both correctly, and a
 * stamp it cannot parse sorts first as a NULL key — so the unreadable row is the
 * one handed back and refused, never skipped.
 */
const EMBEDDING_WINDOW_SQL = `SELECT (SELECT count(*) FROM embedding_jobs) AS n,
       (SELECT createdAt FROM embedding_jobs
         ORDER BY julianday(createdAt), rowid
         LIMIT 1) AS at,
       (SELECT min(stamped) FROM (
          SELECT min(created_at) AS stamped FROM documents
           UNION ALL
          SELECT min(created_at) AS stamped FROM passages)) AS content_since`;

/** What `embeddingWindowStart` is given: a job count, its earliest stamp, and the floor. */
export interface EmbeddingWindowFacts {
  /** `SELECT count(*) FROM embedding_jobs` — every job this archive queued. */
  readonly jobs: unknown;
  /** `SELECT min(createdAt) FROM embedding_jobs` — the first of them. */
  readonly firstJobAt: unknown;
  /**
   * The archive's oldest content stamp — `min(created_at)` over documents and
   * passages. The floor the queued-at instant is held to.
   */
  readonly contentSince: unknown;
  /** The instant this check is made; the archive's content clock may run ahead of it. */
  readonly now: Date;
}

/** One value read as an ISO instant, or the refusal naming which value it was. */
function instantOf(value: unknown, what: string): number {
  const text = typeof value === 'string' ? value.trim() : '';
  const match = ISO_INSTANT.exec(text);
  const at = match === null ? Number.NaN : parsedInstant(match);
  if (!Number.isFinite(at)) {
    throw new MigrateError(
      `holo migrate vectors: ${what} carries no usable instant (${text === '' ? 'empty' : text}), so the local fleet\u2019s calls cannot be scoped to this move`,
      MIGRATE_EXIT.couldNotCheck
    );
  }
  return at;
}

/**
 * The instant this archive's own embedding work began.
 *
 * This is the window the local fleet's figure is counted from, and it comes from
 * the archive itself rather than from the platform's ledger: the ledger holds
 * every `embed` row the platform ever wrote, for every piece of work, and has no
 * column naming an archive. The rehearsal's job table does name the moment the
 * move asked for embeddings, so a fleet call that served this move cannot precede
 * it — `embed-queue` is the last stage (order 40), so the content it queues is
 * already in place, and no module under `load/` may call the fleet's embedding
 * client at all.
 *
 * Fails closed, four ways. Zero jobs is not "zero calls": with no window there is
 * nothing to scope the figure to, and this module refuses rather than printing a
 * zero it did not measure. A stamp this module cannot place in time — a blank, a
 * number, a spelling that is not ISO 8601, or an ISO-shaped date the calendar does
 * not have (`2026-02-30`, which both `Date.parse` and SQLite would quietly move to
 * 2 March) — refuses for the same reason. A start
 * older than the archive's own oldest content refuses, because an archive cannot
 * have queued an embedding before it held anything to embed: that floor is what
 * stops `1970-01-01T00:00:00.000Z`, which parses perfectly, from silently
 * widening the window back over the platform's entire history. And a start later
 * than the check itself refuses, because a queue stamped in the future has not
 * happened yet: the interval it opens is empty, and an empty interval would report
 * zero calls for evidence that cannot be trusted — the one answer this report must
 * never print for a broken archive.
 *
 * The floor has one shape this function cannot express, and it is NOT a gap any
 * more: a corpus whose own content stamps lie after `now` has no measurable age,
 * so the floor would be unapplied — and an unapplied floor is how the platform's
 * whole ledger gets counted. `readEmbeddingWindowStart` refuses such an archive
 * with the content stamp named, BEFORE it calls this function, so no production
 * path reaches the stand-down below. Only a caller holding facts of its own can.
 */
export function embeddingWindowStart(facts: EmbeddingWindowFacts): string {
  const { jobs, firstJobAt } = facts;
  // An empty string from `count(*)` is not the answer zero; it is no answer.
  const queued =
    typeof jobs === 'number'
      ? jobs
      : typeof jobs === 'string' && jobs.trim() !== ''
        ? Number(jobs)
        : Number.NaN;
  if (!Number.isFinite(queued) || queued < 0) {
    throw new MigrateError(
      'holo migrate vectors: this archive could not say how many embedding jobs it has queued, so the local fleet\u2019s calls cannot be scoped to this move',
      MIGRATE_EXIT.couldNotCheck
    );
  }
  if (queued === 0) {
    throw new MigrateError(
      'holo migrate vectors: this archive has queued no embedding job, so there is no window to count the local fleet\u2019s calls in — run `holo migrate rehearse` (its own stage queues the jobs) before asking whether every passage has a vector',
      MIGRATE_EXIT.couldNotCheck
    );
  }
  const start = instantOf(firstJobAt, 'this archive\u2019s first embedding job');
  // A queue stamped after this check has not happened. Its interval is empty, so
  // every count taken from it would be 0 for a reason that is not the move's — the
  // clean report a corrupt stamp must never produce.
  if (start > facts.now.getTime()) {
    throw new MigrateError(
      `holo migrate vectors: this archive\u2019s first embedding job is stamped ${new Date(start).toISOString()}, after this check (${facts.now.toISOString()}) — a queue that has not happened yet cannot open the window this move\u2019s calls are counted in`,
      MIGRATE_EXIT.couldNotCheck
    );
  }
  const floor = instantOf(facts.contentSince, 'this archive\u2019s oldest content');
  if (floor <= facts.now.getTime() && start < floor) {
    throw new MigrateError(
      `holo migrate vectors: this archive queued its first embedding job at ${new Date(start).toISOString()}, before its own oldest content (${new Date(floor).toISOString()}) — a start that old would count the platform\u2019s whole ledger, so this report cannot say how many of those calls were this move\u2019s`,
      MIGRATE_EXIT.couldNotCheck
    );
  }
  return new Date(start).toISOString();
}

/**
 * This archive's first queued job and its oldest content stamp, read from its own D1.
 *
 * The age floor is validated HERE, on the observation, and not merely inside the
 * pure helper: content stamped after this check is not a corpus whose age can be
 * measured, so the floor cannot be applied, and a window with no floor counts the
 * platform's entire ledger. Observed on the previous candidate: the fixture's own
 * content was dated ahead of the check, the floor stood down, and the reader
 * returned a clean zero for an archive whose evidence could not be placed in
 * time. Refusing is the only answer that is not a figure nobody measured.
 */
async function readEmbeddingWindowStart(
  api: CfApi,
  databaseId: string,
  now: Date
): Promise<string> {
  const rows = await api.rows<{ n: unknown; at: unknown; content_since: unknown }>(
    databaseId,
    EMBEDDING_WINDOW_SQL
  );
  const contentSince = rows[0]?.content_since ?? null;
  const floor = instantOf(contentSince, 'this archive\u2019s oldest content');
  if (floor > now.getTime()) {
    throw new MigrateError(
      `holo migrate vectors: this archive\u2019s oldest content is stamped ${new Date(floor).toISOString()}, after this check (${now.toISOString()}) — content dated in the future has no age to measure, so the floor this move\u2019s queue is held to cannot be applied and this report cannot say which of the platform\u2019s calls were this move\u2019s`,
      MIGRATE_EXIT.couldNotCheck
    );
  }
  return embeddingWindowStart({
    jobs: rows[0]?.n ?? null,
    firstJobAt: rows[0]?.at ?? null,
    contentSince,
    now,
  });
}

/** What `countLocalFleetEmbeddingCalls` is given. */
export interface LocalFleetEmbeddingCallsQuery {
  /**
   * The instant this move's embedding work began — `embeddingWindowStart`.
   *
   * Required, and structurally so: the platform's ledger holds every `embed` row
   * it has ever written, so a count without a window is a count of somebody
   * else's work. Measured 2026-11-10: 321 rows on a rehearsal whose index was
   * correct, which is why the figure is scoped rather than global.
   */
  readonly since: string;
  /**
   * The instant the figure stops.
   *
   * Required for the same reason as `since`: the ledger keeps being written by the
   * platform's own work, so "until now, whenever now was" is not a figure anyone
   * can check afterwards. The report prints both ends, which is the interval an
   * operator with a nonzero figure has to look at.
   */
  readonly until: string;
  /** The platform Postgres holding `inference_telemetry`; resolved from the environment when omitted. */
  readonly databaseUrl?: string;
}

/**
 * The local fleet's embedding calls made during this move: `inference_telemetry`
 * rows with role `embed`, created inside the interval the archive's own queue
 * opened and the moment this report closed.
 *
 * Fails closed. A missing database or a refused query is "could not check" (exit
 * 4), never the figure 0: a zero nobody measured is the one answer this report
 * must never print.
 *
 * The read runs in a read-only transaction, which is what the group's usage text
 * promises of every read it makes: concluding a rehearsal must never be able to
 * write to the platform's ledger.
 */
export async function countLocalFleetEmbeddingCalls(
  query: LocalFleetEmbeddingCallsQuery
): Promise<number> {
  const url = query.databaseUrl ?? resolveDatabaseUrl({ preferHolocron: true });
  const sql = postgres(url, { max: 1, prepare: false, onnotice: () => {} });
  try {
    const rows = await sql.begin('read only', async (transaction) => {
      return await transaction<{ n: number }[]>`
        SELECT count(*)::int AS n
          FROM inference_telemetry
         WHERE role = ${LOCAL_FLEET_EMBED_ROLE}
           AND created_at >= ${query.since}::timestamptz
           AND created_at <= ${query.until}::timestamptz
      `;
    });
    const count = Number(rows[0]?.n);
    if (!Number.isFinite(count) || count < 0) {
      throw new Error('the telemetry read answered no count');
    }
    return count;
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new MigrateError(
      `holo migrate vectors: the local fleet's telemetry could not be read (${detail.split(url).join('<database>')})`,
      MIGRATE_EXIT.couldNotCheck
    );
  } finally {
    await sql.end({ timeout: 5 }).catch(() => undefined);
  }
}

/** The figure the report's local-fleet line carries, and the interval it covers. */
export interface LocalFleetFigure {
  /** The open of the interval: this archive's first queued job. */
  readonly since: string;
  /** The close of the interval: the instant the count was taken. */
  readonly until: string;
  /** `inference_telemetry` rows with role `embed` created inside the interval. */
  readonly calls: number;
}

/**
 * The whole figure: open the window from the archive's own first job, close it at
 * the instant of the read, and count the ledger inside it.
 *
 * One function so the two steps cannot come apart. Wiring them separately is how
 * an unscoped count (or a `since` of the epoch) can sit behind a passing report:
 * a caller would have to be the thing that decides the window, and no caller
 * decides it — the archive does. `verifyVectorCompleteness` calls this and nothing
 * else, and the integration case `FIX-RH-02-LOCAL` drives it against a real local
 * D1 whose queue it reads independently.
 */
export async function localFleetFigure(
  api: CfApi,
  databaseId: string,
  options: { readonly databaseUrl?: string; readonly now?: () => Date } = {}
): Promise<LocalFleetFigure> {
  const now = (options.now ?? (() => new Date()))();
  const since = await readEmbeddingWindowStart(api, databaseId, now);
  const until = now.toISOString();
  const calls = await countLocalFleetEmbeddingCalls({
    since,
    until,
    ...(options.databaseUrl === undefined ? {} : { databaseUrl: options.databaseUrl }),
  });
  return { since, until, calls };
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
 * The human lines carry the reason in words; this token is what a script reads,
 * so it never changes shape with the wording. The order below is also the
 * precedence `vectorVerdict` reports them in: an unsettled poll comes first
 * because it is the one reason that can make every other reading meaningless.
 */
export type VectorVerdictReason =
  | 'index_unsettled'
  | 'local_fleet_embedding_calls'
  | 'missing_vectors'
  | 'extra_vectors';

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
  /** True only when both id lists are empty, the local fleet made no call, AND the poll settled. */
  readonly complete: boolean;
  /** The `local-fleet embedding calls:` line, with the reason when it is not 0. */
  readonly localFleetLine: string;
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
  readonly localFleetEmbeddingCalls: number;
  /**
   * Whether the settle poll believed the index.
   *
   * Optional ONLY so the pure helper's older callers keep their shape. The
   * production boundary does not use this overload: `vectorReport` takes a
   * `VectorObservation`, where `settled` is required, so no report can be
   * assembled by leaving the bit out — `tsc` refuses the object.
   */
  readonly settled?: boolean;
  /** How long the poll waited, when the caller has a wait to report. */
  readonly settledAfterMs?: number;
}

/**
 * The verdict, from the numbers that decide it.
 *
 * The local fleet's figure is part of the verdict, not a footnote beside it: the
 * archive embeds through Workers AI, so one call through the local fleet means
 * the corpus was not embedded the way the gate requires. A count that only
 * printed would let exactly the condition the gate forbids pass silently — which
 * is what it did, at 321 calls and exit 0.
 *
 * The settle bit is part of the verdict for the same reason, and it is the one the
 * gate cannot see from the outside: a poll that timed out with every id matching
 * prints `missing 0, extra 0` and would read as a pass, while the index was never
 * observed settled at all. Equal ids are not evidence on their own, so an
 * unsettled poll is incomplete with the advice to retry.
 *
 * The line keeps its `local-fleet embedding calls: ` prefix whatever the number,
 * because the gate greps that prefix; the reason is appended after the figure.
 */
export function vectorVerdict(input: VectorVerdictInput): VectorVerdict {
  const settled = input.settled ?? true;
  const localFleetClean = input.localFleetEmbeddingCalls === 0;
  const missingClean = input.missing === 0;
  const extraClean = input.extra === 0;
  const complete = settled && missingClean && extraClean && localFleetClean;
  const figure = `local-fleet embedding calls: ${String(input.localFleetEmbeddingCalls)}`;
  const reason: VectorVerdictReason | null = !settled
    ? 'index_unsettled'
    : !localFleetClean
      ? 'local_fleet_embedding_calls'
      : !missingClean
        ? 'missing_vectors'
        : !extraClean
          ? 'extra_vectors'
          : null;
  return {
    complete,
    localFleetLine: localFleetClean
      ? figure
      : `${figure} — the archive must embed through Workers AI, not the local fleet`,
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
  /** `inference_telemetry` rows with role `embed`, inside the archive's window. */
  readonly localFleetEmbeddingCalls: number;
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
  readonly localFleet: LocalFleetFigure;
  readonly vectorCount: number;
  readonly processedUpToMutation: string | null;
  /** The budget the poll ran under, named in the retry advice. */
  readonly settleBudgetMs: number;
}

/**
 * The report `holo migrate vectors` prints, assembled from one observation.
 *
 * The order is the contract: the archive and the index it read, the jobs, then
 * the one line the gate greps (`vectors: P of Q passages, missing m, extra x`),
 * the ids behind the two counts when there are any, the retry advice when the poll
 * did not settle, the interval the local fleet's figure covers, that figure, and
 * the verdict last. Exit 0 only when both id lists are empty, the local fleet made
 * no embedding call inside the interval, AND the index was observed settled.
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
    localFleetEmbeddingCalls: observation.localFleetEmbeddingCalls,
    settled: observation.settled,
    ...(observation.settledAfterMs === undefined
      ? {}
      : { settledAfterMs: observation.settledAfterMs }),
  });
  // Unformatted, exactly as gate step 19 reads it: `11895 of 11895`, never
  // `11,895 of 11,895`.
  const summary =
    `vectors: ${String(facts.passageIds.length)} of ${String(facts.indexIds.length)} passages, ` +
    `missing ${String(observation.missing.length)}, extra ${String(observation.extra.length)}`;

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
  lines.push(
    `embedding window: since ${facts.localFleet.since} until ${facts.localFleet.until} — the first job this archive queued, to the moment this report read the ledger`
  );
  lines.push(verdict.localFleetLine);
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
    localFleetEmbeddingCalls: observation.localFleetEmbeddingCalls,
    localFleetWindowStart: facts.localFleet.since,
    localFleetWindowEnd: facts.localFleet.until,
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
  readonly localFleet: LocalFleetFigure;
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
      localFleetEmbeddingCalls: evidence.localFleet.calls,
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
      localFleet: evidence.localFleet,
      vectorCount: poll.state.vectorCount,
      processedUpToMutation: poll.state.processedUpToMutation,
      settleBudgetMs: evidence.settleBudgetMs,
    }
  );
}

/**
 * The report `holo migrate vectors --env rehearsal` prints.
 *
 * Everything this function does is gather: the D1 rows, the settle poll, the
 * ledger window. The decision and both presentations belong to
 * `verifyRemoteVectors`, which takes the poll's own `settled` bit — there is no
 * path here that recomputes the settle from the ids, and none that can omit it.
 */
export async function verifyVectorCompleteness(
  target: ReembedTarget,
  options: CompletenessOptions = {}
): Promise<CompletenessReport> {
  const api = options.api ?? createCfApi({ accountId: target.accountId });
  const print = options.print ?? (() => {});
  const space = options.space ?? readEmbeddingSpace();
  const settleBudgetMs = options.settleBudgetMs ?? VECTORIZE_SETTLE_BUDGET_MS;

  const namespace = await readNamespace(api, target.databaseId, space);

  const passageRows = await api.rows<{ id: string }>(
    target.databaseId,
    'SELECT id FROM passages ORDER BY id'
  );
  const passageIds = passageRows.map((row) => String(row.id));

  // The window this report's fleet figure belongs to, and the figure itself, read
  // BEFORE the settle wait: an archive that has queued no job has no window to
  // count in and refuses here, immediately, rather than after five minutes of
  // waiting on an index nothing was ever asked to fill. The interval closes at the
  // instant of the read, so a nonzero figure names the stretch an operator has to
  // look at.
  const localFleet = await localFleetFigure(api, target.databaseId, {
    ...(options.databaseUrl === undefined ? {} : { databaseUrl: options.databaseUrl }),
  });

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

  const jobRows = await api.rows<{ status: string; n: number }>(
    target.databaseId,
    'SELECT status, count(*) AS n FROM embedding_jobs GROUP BY status'
  );
  const jobsByStatus: Record<string, number> = {};
  for (const row of jobRows) jobsByStatus[String(row.status)] = Number(row.n);

  const report = verifyRemoteVectors(
    { ids: poll.ids, settled: poll.settled, waitedMs: poll.waitedMs, state: poll.state },
    { target, space, namespace, passageIds, jobsByStatus, localFleet, settleBudgetMs }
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
