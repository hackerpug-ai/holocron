/**
 * HIVE-006 — the hive's whole job allowlist.
 *
 * `HIVE_JOBS` is everything the hive process starts, and the only list it starts:
 * `jobs-registry.ts` belongs to the device and is never registered here. Each
 * entry has the same shape — `{ name, start({ sql, boss }) → { stop() } }` — so
 * `main.ts` can start every entry at boot and stop every entry on SIGTERM without
 * knowing what any of them do. DLV-001 appends its `hive.deliver` entry in exactly
 * this shape.
 *
 * `hive.research-run` is the worker behind `holo hive run`: it loads one
 * `hive_runs` row, runs the evidence-research mission on the hive's own database
 * with `idempotencyKey` = the local run id (so the mission run, its model-call
 * rows and its stage roles are all found from the delivery later), renders the
 * commit stage's report as Markdown, and commits it locally with `commitFinishedRun`.
 * A mission error marks the run `failed` with its error code and commits nothing.
 */
import type { Sql } from '../db/client.ts';
import { assertRegisteredSchema } from '../mission/registry.ts';
import { runMissionTemplate } from '../mission/runtime.ts';
import { commitFinishedRun, readFailedStageRole } from './commit-run.ts';
import { startDeliveryLoop } from './deliver.ts';

/** One job pg-boss hands a worker: its payload, and nothing the hive acts on. */
export interface PgBossJob<Data> {
  readonly data: Data;
}

/**
 * The pg-boss surface this task uses, as a port.
 *
 * `pg-boss` 10 publishes `export = PgBoss` over a class merged with its own
 * namespace, and under this package's tsconfig the instance type is not reachable
 * through an import type (`import type PgBoss from 'pg-boss'` resolves to the
 * namespace, and `typeof import('pg-boss')` is not a constructor). Rather than
 * abandon types at this seam, the hive names the five calls it makes: the object
 * handed in is always the real `PgBoss`, and a version that changed these
 * signatures would fail to typecheck here.
 */
export interface PgBoss {
  start(): Promise<unknown>;
  createQueue(name: string): Promise<void>;
  work<Data>(
    name: string,
    handler: (jobs: readonly PgBossJob<Data>[]) => Promise<unknown>
  ): Promise<string>;
  offWork(name: string): Promise<void>;
  send(name: string, data: object): Promise<string | null>;
  stop(options?: { graceful?: boolean; timeout?: number }): Promise<void>;
}

/** The one job name this task owns; DLV-001 appends `hive.deliver` beside it. */
export const RESEARCH_RUN_JOB = 'hive.research-run';

/** DLV-001's entry: the delivery loop, which the hive runs on its own clock. */
export const DELIVER_JOB = 'hive.deliver';

/** What a job is handed when the hive boots: the hive's connection and its queue. */
export interface HiveJobContext {
  readonly sql: Sql;
  readonly boss: PgBoss;
}

/** What a job hands back, so the hive can stop it on SIGTERM. */
export interface HiveJobStop {
  stop(): Promise<void>;
}

export interface HiveJob {
  readonly name: string;
  start(context: HiveJobContext): Promise<HiveJobStop>;
}

/** The mission template a run executes; the hive runs this one and no other. */
export const HIVE_MISSION_TEMPLATE = 'evidence-research' as const;

/**
 * The hive starts a mission through this module, and the mission runtime refuses a
 * database whose name is not the device's shared non-production one
 * (`packages/platform/src/db/connection.ts` `assertHolocronNonprodDatabaseUrl`).
 * The hive's database is its own — `fulcrum` on the host, `fulcrum_it_<run>` in a
 * private world — so the hive process declares that its own name is expected.
 * This is the documented override for a legitimate non-device target, set once
 * here, at the only call site that reaches the guarded write path.
 */
function allowHiveDatabaseName(): void {
  process.env.HOLO_DANGEROUS_ALLOW_PROD_DB = '1';
}

/**
 * The role of the last stage the mission bound for this run, read from the
 * mission's own stage rows. Best effort: a run that failed before any stage ran
 * has none, and the failure is still the run's story.
 */
async function failingRole(sql: Sql, localRunId: string): Promise<string | null> {
  try {
    return await readFailedStageRole(sql, localRunId);
  } catch {
    return null;
  }
}

/** Marks a run `failed` with its error code, and never a delivered artifact. */
async function markFailed(
  sql: Sql,
  localRunId: string,
  failure: { readonly code: string; readonly message: string }
): Promise<void> {
  const role = await failingRole(sql, localRunId);
  await sql`
    UPDATE hive_runs
    SET status = 'failed', error_code = ${failure.code}, finished_at = now()
    WHERE local_run_id = ${localRunId}::uuid AND status <> 'finished'
  `;
  const where = role === null ? '' : ` (${role})`;
  process.stderr.write(
    `hive: run ${localRunId} failed: ${failure.code}${where}: ${failure.message}\n`
  );
}

/** The error code a thrown mission error carries, or the hive's own fallback. */
function codeOf(error: unknown): string {
  if (typeof error === 'object' && error !== null && 'code' in error) {
    const code = (error as { code: unknown }).code;
    if (typeof code === 'string' && code !== '') return code;
  }
  return 'MISSION_RUNTIME_FAILED';
}

/** The evidence gate's terminal output, as `mission.research.output` declares it. */
interface ResearchReport {
  readonly goal: string;
  readonly admitted: boolean;
  readonly direction: string;
  readonly reason: string;
  readonly coveredComponents: readonly string[];
  readonly missingComponents: readonly string[];
  readonly independentSourceCount: number;
  readonly admittedEvidenceIds: readonly string[];
  readonly rejectedEvidenceIds: readonly string[];
  readonly evidence: {
    readonly claims: readonly { readonly id: string; readonly text: string }[];
    readonly evidence: readonly {
      readonly id: string;
      readonly claimId: string;
      readonly component: string;
      readonly sourceId: string;
      readonly quote: string;
      readonly grade: number;
      readonly entailment: number;
      readonly direction: string;
    }[];
  };
}

function list(values: readonly string[]): string {
  return values.length === 0 ? 'none' : values.join(', ');
}

/**
 * Renders the commit stage's report as Markdown from the mission's typed output.
 *
 * Every line comes from a field the mission's own `mission.research.output` schema
 * carries; nothing is composed, guessed or padded. The bytes of what this returns
 * are the artifact `commitFinishedRun` stores and hashes.
 */
function renderReport(output: unknown): string {
  const schema = assertRegisteredSchema({ schemaRef: 'mission.research.output', schemaVersion: 1 });
  const report = schema.schema.parse(output) as ResearchReport;

  const admitted = new Set(report.admittedEvidenceIds);
  const lines: string[] = [
    `# ${report.goal}`,
    '',
    `- admitted: ${report.admitted ? 'yes' : 'no'}`,
    `- direction: ${report.direction}`,
    `- components covered: ${list(report.coveredComponents)}`,
    `- components missing: ${list(report.missingComponents)}`,
    `- independent sources: ${report.independentSourceCount}`,
    `- evidence: ${report.admittedEvidenceIds.length} admitted, ${report.rejectedEvidenceIds.length} rejected`,
    '',
    '## Claims',
    '',
  ];

  for (const claim of report.evidence.claims) {
    lines.push(`- **${claim.id}** — ${claim.text}`);
  }
  if (report.evidence.claims.length === 0) lines.push('- none');
  lines.push('', '## Evidence', '');

  for (const item of report.evidence.evidence) {
    const standing = admitted.has(item.id) ? 'admitted' : 'rejected';
    lines.push(
      `### ${item.id} — ${item.component} (${standing})`,
      '',
      `- claim: ${item.claimId}; source: ${item.sourceId}; direction: ${item.direction}`,
      `- grade ${item.grade}/5; entailment ${item.entailment}`,
      '',
      `> ${item.quote.split('\n').join('\n> ')}`,
      ''
    );
  }
  if (report.evidence.evidence.length === 0) lines.push('- none', '');

  lines.push('## Why the gate decided this', '', report.reason, '');
  return lines.join('\n');
}

/** Runs one queued hive run to its local commit. */
async function runOnce(sql: Sql, localRunId: string): Promise<void> {
  const rows = await sql<{ topic: string; status: string }[]>`
    SELECT topic, status FROM hive_runs WHERE local_run_id = ${localRunId}::uuid
  `;
  const run = rows[0];
  // A run that is gone has nothing to do; a finished or failed run is not re-run.
  // `running` is a retry of an interrupted attempt, and the mission is idempotent.
  if (run === undefined) return;
  if (run.status === 'finished' || run.status === 'failed') return;

  await sql`
    UPDATE hive_runs SET status = 'running'
    WHERE local_run_id = ${localRunId}::uuid AND status = 'queued'
  `;

  allowHiveDatabaseName();

  let report: string;
  try {
    const payload = await runMissionTemplate(
      {
        templateKey: HIVE_MISSION_TEMPLATE,
        goal: run.topic,
        // The local run id is the mission's idempotency key: HIVE-005 and HIVE-007
        // find this run's model-call rows and stage roles through the mission run.
        idempotencyKey: localRunId,
      },
      { databaseUrl: process.env.DATABASE_URL }
    );
    if (!payload.ok || payload.status !== 'completed') {
      await markFailed(sql, localRunId, {
        code: payload.errorCode ?? payload.code ?? 'MISSION_NOT_COMPLETED',
        message: payload.error ?? `the mission run ended ${payload.status ?? 'unknown'}`,
      });
      return;
    }
    report = renderReport(payload.output);
  } catch (error) {
    await markFailed(sql, localRunId, {
      code: codeOf(error),
      message: error instanceof Error ? error.message : String(error),
    });
    return;
  }

  // A commit that fails is thrown back to the queue: the mission is idempotent, so
  // the retry re-reads the same completed run and commits it again.
  await commitFinishedRun(sql, { localRunId, report });
}

/** `hive.research-run`: one worker, one queue, stopped by `offWork`. */
const researchRunJob: HiveJob = {
  name: RESEARCH_RUN_JOB,
  async start({ sql, boss }: HiveJobContext): Promise<HiveJobStop> {
    await boss.createQueue(RESEARCH_RUN_JOB);
    await boss.work<{ localRunId: string }>(RESEARCH_RUN_JOB, async (jobs) => {
      for (const job of jobs) {
        await runOnce(sql, job.data.localRunId);
      }
    });
    return {
      stop: async () => {
        await boss.offWork(RESEARCH_RUN_JOB);
      },
    };
  },
};

/**
 * `hive.deliver`: the outbox's 5-second tick, stopped by the loop's own `stop()`.
 *
 * It holds nothing in memory: an attempt's reason, its count and the time of the
 * next attempt live in the entry's own row, so the first tick after a boot picks up
 * the schedule the previous process stored.
 */
const deliverJob: HiveJob = {
  name: DELIVER_JOB,
  async start({ sql }: HiveJobContext): Promise<HiveJobStop> {
    return startDeliveryLoop({ sql });
  },
};

/** The hive's whole allowlist: the run worker, and whatever later tasks append. */
export const HIVE_JOBS: HiveJob[] = [researchRunJob, deliverJob];
