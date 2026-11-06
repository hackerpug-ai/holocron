/**
 * HIVE-006 — a finished hive run commits once, in one transaction.
 *
 * The hive keeps its own record of a finished run: the report's bytes, the run's
 * terminal status, and one delivery outbox entry saying the research is waiting to
 * be carried to the archive. All three are written inside one `sql.begin`, so no
 * crash, restart or release can leave a report with no delivery, a delivery with
 * no run, or a finished run with no bytes.
 *
 * Two properties are deliberate:
 *
 * - The outbox entry is inserted with every column at its default: `status` is
 *   `waiting` (the table's own default), `attempts` is 0, `reason` is null and
 *   `archive_document_id` is null. Nothing here ever writes another status: a
 *   delivery is never dropped, expired or marked failed.
 * - The report is committed with a `sha256` of exactly the bytes stored, so the
 *   artifact can be verified against itself long after the run is gone.
 *
 * Both functions take the caller's connection (`Sql`) and nothing else: no
 * connection string, no environment, no machine. A freshly migrated survivor
 * database with nothing else written first is all they need.
 */
import { createHash } from 'node:crypto';
import type { Sql } from '../db/client.ts';

/** The report is Markdown: what the hive's commit stage renders for a person. */
const REPORT_CONTENT_TYPE = 'text/markdown; charset=utf-8';

export interface HiveRunInput {
  /** What the run is about, as the operator typed it. */
  readonly topic: string;
}

export interface HiveCommitInput {
  /** The run this finishes, as `createHiveRun` returned it. */
  readonly localRunId: string;
  /** The finished report, rendered as Markdown. Its UTF-8 bytes are the artifact. */
  readonly report: string;
}

/**
 * The role of the last stage a run's mission bound, read from the mission's own
 * stage rows through the mission run the local run id identifies. This is the only
 * place a failed run's role lives: `hive_runs` records the error code, and the
 * mission's stage rows record which role was in play.
 */
export async function readFailedStageRole(sql: Sql, localRunId: string): Promise<string | null> {
  const rows = await sql<{ role: string | null }[]>`
    SELECT s.role
    FROM mission_stage_runs s
    JOIN mission_runs r ON r.id = s.run_id
    WHERE r.idempotency_key = ${localRunId}
    ORDER BY s.stage_index DESC, s.attempt DESC
    LIMIT 1
  `;
  return rows[0]?.role ?? null;
}

/**
 * Creates one `hive_runs` row in `queued` and returns its local run id.
 *
 * The id is the run's durable identity: it is the mission's idempotency key, the
 * key an operator waits with, and the key a delivery is found by.
 */
export async function createHiveRun(sql: Sql, input: HiveRunInput): Promise<string> {
  const topic = input.topic.trim();
  if (topic === '') {
    throw new Error('HIVE_RUN_TOPIC_EMPTY: a hive run needs a topic');
  }
  const rows = await sql<{ local_run_id: string }[]>`
    INSERT INTO hive_runs (local_run_id, topic)
    VALUES (gen_random_uuid(), ${topic})
    RETURNING local_run_id
  `;
  const created = rows[0];
  if (created === undefined) {
    throw new Error('HIVE_RUN_NOT_CREATED: the hive_runs insert returned no row');
  }
  return created.local_run_id;
}

/**
 * Commits a finished run and returns the delivery id it minted.
 *
 * One transaction: the report artifact, the run's terminal status and the waiting
 * outbox entry. A run that is missing, or already finished, is refused before any
 * write, and a second call for the same run leaves the database exactly as the
 * first call left it.
 */
export async function commitFinishedRun(sql: Sql, input: HiveCommitInput): Promise<string> {
  const { localRunId, report } = input;
  if (report.trim() === '') {
    throw new Error('HIVE_REPORT_EMPTY: a finished run commits a non-empty report');
  }
  const bytes = Buffer.from(report, 'utf8');
  const sha256 = createHash('sha256').update(bytes).digest('hex');

  return sql.begin(async (tx) => {
    const existing = await tx<{ status: string }[]>`
      SELECT status FROM hive_runs WHERE local_run_id = ${localRunId}::uuid FOR UPDATE
    `;
    const run = existing[0];
    if (run === undefined) {
      throw new Error(`HIVE_RUN_NOT_FOUND: no hive run ${localRunId}`);
    }
    if (run.status === 'finished') {
      throw new Error(`HIVE_RUN_ALREADY_FINISHED: hive run ${localRunId} is already committed`);
    }

    await tx`
      INSERT INTO hive_artifacts (local_run_id, kind, content_type, bytes, sha256)
      VALUES (${localRunId}::uuid, 'report', ${REPORT_CONTENT_TYPE}, ${bytes}, ${sha256})
    `;
    await tx`
      UPDATE hive_runs
      SET status = 'finished', finished_at = now(), error_code = NULL
      WHERE local_run_id = ${localRunId}::uuid
    `;
    // `status`, `attempts`, `reason` and `archive_document_id` keep their defaults:
    // the entry is committed `waiting` and no delivery field holds a host path.
    const outbox = await tx<{ delivery_id: string }[]>`
      INSERT INTO hive_delivery_outbox (delivery_id, local_run_id)
      VALUES (gen_random_uuid(), ${localRunId}::uuid)
      RETURNING delivery_id
    `;
    const delivery = outbox[0];
    if (delivery === undefined) {
      throw new Error('HIVE_DELIVERY_NOT_CREATED: the outbox insert returned no row');
    }
    return delivery.delivery_id;
  });
}
