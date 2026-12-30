/**
 * One read-only reader for the old system, in the three shapes every MOVE step
 * needs: `ssh://<alias>` (the real old system, over the host's own shell),
 * `postgres://…` (a restored snapshot or a lane's private cluster) and a
 * snapshot directory (which starts its own cluster through local-cluster.ts).
 *
 * Every statement runs inside `BEGIN TRANSACTION READ ONLY`, and the session's
 * `default_transaction_read_only` is set to `on` before the first statement, so
 * Postgres itself refuses a write with `cannot execute INSERT in a read-only
 * transaction`. Nothing here matches SQL text to decide what a write is: the
 * refusal is Postgres's, carried back as its own message and SQLSTATE (25006).
 *
 * The `ssh://` form never brings the old system's database credential to this
 * machine: `$POSTGRES_USER` is expanded by the container's own shell, inside
 * `docker exec`, and the statement arrives on `psql`'s stdin, so no SQL text
 * passes through two shells' quoting.
 *
 * Rows come back the same way from every form: a row-returning statement is
 * wrapped as `SELECT coalesce(json_agg(q), '[]') AS rows FROM (<statement>) q`
 * and read as one JSON text, so the `ssh://` and `postgres://` forms agree on
 * types as well as shape.
 */
import { join } from 'node:path';
import postgres from 'postgres';
import {
  ClusterRefusedError,
  ClusterShutdownError,
  type ClusterStopReceipt,
  type LocalCluster,
  type StartupCleanupResult,
  startCluster,
} from './local-cluster.ts';
import { firstLine, runProcess } from './proc.ts';

/** The default source: the old system, read over the operator's own SSH alias. */
export const OLD_SYSTEM_SOURCE = 'ssh://holocron';

/** The old system's Postgres container on that host. */
export const OLD_SYSTEM_CONTAINER = 'holocron-production-postgres-1';

/** The old system's database inside that container. */
export const OLD_SYSTEM_DATABASE = 'holocron';

/** The database a restored snapshot's cluster holds. */
export const SNAPSHOT_DATABASE = 'holocron';

/** The group's exit codes (lead ruling F2). */
export const MIGRATE_EXIT = {
  /** Done, or read successfully. */
  ok: 0,
  /** Checked and not done. */
  notDone: 1,
  /** Refused, or a malformed request. */
  refused: 2,
  /** The old system is being written. */
  writing: 3,
  /** Could not check. */
  couldNotCheck: 4,
} as const;

/** SQLSTATE Postgres raises for a write inside a read-only transaction. */
export const READ_ONLY_SQLSTATE = '25006';

/** Content tables get an exact `count(*)`; everything else keeps the estimate. */
export const CONTENT_TABLES: readonly string[] = [
  'analysis_sessions',
  'assimilation_sessions',
  'audio_segments',
  'audio_transcripts',
  'chat_messages',
  'citations',
  'conversations',
  'creator_profiles',
  'document_assets',
  'documents',
  'feed_items',
  'file_objects',
  'improvement_requests',
  'passages',
  'research_findings',
  'research_iterations',
  'research_sessions',
  'sources',
  'subscription_content',
  'subscription_sources',
  'video_transcripts',
  'whats_new_reports',
];

/** Queue bookkeeping: never counted exactly, only sized. */
export const QUEUE_BOOKKEEPING_TABLES: readonly string[] = [
  'job_runs',
  'queue_effects',
  'queue_inbox',
  'queue_jobs',
  'queue_outbox',
];

/** One row of `tableSizes()`: bytes always, a row count marked exact or estimated. */
export type TableSize = {
  table: string;
  /** `pg_total_relation_size` — the bytes this table really occupies. */
  bytes: number;
  /** `count(*)` on a content table, or `pg_class.reltuples` everywhere else. */
  rowCount: number;
  /** True only when `rowCount` is an exact `count(*)`. */
  exact: boolean;
};

/** A row as the reader returns it: JSON text, so both forms agree on types. */
export type SourceRow = Record<string, unknown>;

/** How a source is reached. */
export type SourceForm = 'ssh' | 'postgres' | 'snapshot';

/** Lifecycle events emitted when `openSource()` manages a local snapshot cluster. */
export type SourceClusterLifecycleEvent =
  | { readonly type: 'start-attempt'; readonly dataDir: string }
  | { readonly type: 'started'; readonly lifetimeId: string; readonly dataDir: string }
  | {
      readonly type: 'start-failed';
      readonly dataDir: string;
      readonly error: unknown;
      readonly startupCleanup?: StartupCleanupResult | null;
    }
  | {
      readonly type: 'stopped';
      readonly lifetimeId: string;
      readonly dataDir: string;
      readonly receipt: ClusterStopReceipt;
    }
  | {
      readonly type: 'stop-failed';
      readonly lifetimeId: string;
      readonly dataDir: string;
      readonly error: unknown;
      readonly receipt: ClusterStopReceipt | null;
    };

export type SourceClusterLifecycleListener = (event: SourceClusterLifecycleEvent) => void;

export interface OpenSourceOptions {
  readonly database?: string;
  readonly timeoutMs?: number;
  readonly onClusterLifecycle?: SourceClusterLifecycleListener;
}

/** The reader every MOVE step shares. */
export type MigrateSource = {
  form: SourceForm;
  /** The spec the caller opened, so a log line can repeat it verbatim. */
  spec: string;
  /** Cluster lifetime id when this source started a local snapshot cluster. */
  readonly clusterLifetimeId?: string;
  /** Run ONE statement inside `BEGIN TRANSACTION READ ONLY`. */
  query<T extends SourceRow = SourceRow>(statement: string): Promise<T[]>;
  /** Every public table: bytes, and a row count marked exact or estimated. */
  tableSizes(): Promise<TableSize[]>;
  /** Release the connection and, for a snapshot, stop its cluster. */
  close(): Promise<void>;
  /** Release the connection and, for a snapshot, return its checked `ClusterStopReceipt`. */
  closeChecked?(): Promise<ClusterStopReceipt | null>;
};

/** Every failure carries the exit code the `holo migrate` group maps. */
export class MigrateError extends Error {
  constructor(
    message: string,
    readonly exitCode: number,
    /** Postgres's SQLSTATE when Postgres was the one that refused. */
    readonly sqlState?: string
  ) {
    super(message);
    this.name = 'MigrateError';
  }
}

/** True for anything that knows its own exit code. */
export function isMigrateFailure(error: unknown): error is Error & { exitCode: number } {
  if (error instanceof MigrateError) return true;
  if (!(error instanceof Error)) return false;
  const exitCode = (error as { exitCode?: unknown }).exitCode;
  return typeof exitCode === 'number' && Number.isInteger(exitCode);
}

/** The one unreachable sentence, so every form says the same thing. */
export function unreachableMessage(alias: string, detail: string): string {
  return `cannot reach the old system: ssh ${alias} failed (${detail}). Nothing was read.`;
}

/** Postgres's own error line, split into its machine code and its message. */
function postgresRefusal(stderr: string): { message: string; sqlState?: string } {
  const verbose = /^ERROR:\s+([0-9A-Z]{5}):\s+(.*)$/m.exec(stderr);
  if (verbose?.[1] !== undefined && verbose[2] !== undefined) {
    return { message: verbose[2].trim(), sqlState: verbose[1] };
  }
  const plain = /^ERROR:\s+(.*)$/m.exec(stderr);
  if (plain?.[1] !== undefined) return { message: plain[1].trim() };
  return { message: firstLine(stderr) };
}

/**
 * The envelope a row-returning statement needs. Anything else (INSERT, UPDATE,
 * DDL, CALL) is sent as written, so Postgres — not this module — decides what
 * it is, and refuses a write inside the read-only transaction.
 */
function isRowReturning(statement: string): boolean {
  return /^\s*(select|with|values|table)\b/i.test(statement);
}

/** `select …` → one JSON text; every other statement is sent verbatim. */
function wrapForRows(statement: string): string {
  const body = statement.trim().replace(/;\s*$/, '');
  return `SELECT coalesce(json_agg(q), '[]') AS rows FROM (${body}) q`;
}

/** `SHOW x` → the variable name; the value comes back as one text line. */
function shownVariable(statement: string): string | null {
  const match = /^\s*show\s+([a-zA-Z0-9_.]+)\s*;?\s*$/i.exec(statement);
  return match?.[1] ?? null;
}

/** The statement script every ssh query sends: read-only, in one psql session. */
function readOnlyScript(statement: string): string {
  return [
    'SET default_transaction_read_only = on;',
    'BEGIN TRANSACTION READ ONLY;',
    statement.trim().replace(/;\s*$/, '') + ';',
    'COMMIT;',
  ].join('\n');
}

/** Validate an SSH alias before it reaches `ssh` as an argument. */
function assertAlias(alias: string, spec: string): void {
  if (!/^[A-Za-z0-9_][A-Za-z0-9._@-]*$/.test(alias)) {
    throw new MigrateError(
      `malformed source '${spec}': an ssh:// source names one host alias`,
      MIGRATE_EXIT.refused
    );
  }
}

/** The old system as it is, read through the host's own shell and container. */
function openSshSource(alias: string, spec: string, timeoutMs: number): MigrateSource {
  assertAlias(alias, spec);
  const remoteCommand =
    'export PATH=/usr/local/bin:$PATH; ' +
    `docker exec -i ${OLD_SYSTEM_CONTAINER} sh -c ` +
    `'psql -X -q -At -v ON_ERROR_STOP=1 -v VERBOSITY=verbose -U "$POSTGRES_USER" -d ${OLD_SYSTEM_DATABASE}'`;
  const sshArgs = ['-o', 'BatchMode=yes', '-o', 'ConnectTimeout=15', alias, remoteCommand];

  /** One statement, one psql session on the host, one read-only transaction. */
  const runText = async (statement: string): Promise<string> => {
    const result = await runProcess('ssh', sshArgs, {
      input: readOnlyScript(statement),
      timeoutMs,
    });
    if (result.code !== 0) {
      const refusal = postgresRefusal(result.stderr);
      if (refusal.sqlState === READ_ONLY_SQLSTATE) {
        throw new MigrateError(refusal.message, MIGRATE_EXIT.writing, refusal.sqlState);
      }
      if (refusal.sqlState !== undefined) {
        throw new MigrateError(refusal.message, MIGRATE_EXIT.couldNotCheck, refusal.sqlState);
      }
      throw new MigrateError(
        unreachableMessage(alias, firstLine(result.stderr)),
        MIGRATE_EXIT.couldNotCheck
      );
    }
    return result.stdout;
  };

  /** Typed rows through the same JSON envelope the postgres form uses. */
  const runRows = async <T extends SourceRow>(statement: string): Promise<T[]> => {
    const shown = shownVariable(statement);
    if (shown !== null) {
      const value = (await runText(statement)).trim();
      return [{ [shown]: value } as T];
    }
    const output = await runText(isRowReturning(statement) ? wrapForRows(statement) : statement);
    const text = output.trim();
    if (text.length === 0) return [];
    const parsed: unknown = JSON.parse(text);
    return Array.isArray(parsed) ? (parsed as T[]) : [parsed as T];
  };

  return {
    form: 'ssh',
    spec,
    query: (statement) => runRows(statement),
    tableSizes: () => tableSizesThrough(runRows),
    close: async () => {},
    closeChecked: async () => null,
  };
}

/** A restored cluster or a lane's own database, through postgres.js. */
async function openPostgresSource(
  url: string,
  spec: string,
  form: SourceForm,
  clusterLifetimeId?: string,
  stopOwnedCluster?: () => Promise<ClusterStopReceipt>
): Promise<MigrateSource> {
  // `connection` is a startup parameter, so EVERY pooled connection is born
  // read-only rather than relying on a statement that only the first one ran.
  const sql = postgres(url, {
    max: 1,
    prepare: false,
    onnotice: () => {},
    connection: { default_transaction_read_only: true },
  });

  const run = async <T extends SourceRow>(statement: string): Promise<T[]> => {
    try {
      const rows = (await sql.begin('read only', async (tx): Promise<unknown> => {
        const result = await tx.unsafe(
          isRowReturning(statement) ? `${wrapForRows(statement)}` : statement
        );
        if (!isRowReturning(statement)) return result;
        const envelope = result[0] as { rows?: unknown } | undefined;
        return envelope?.rows ?? [];
      })) as T[];
      return rows;
    } catch (error) {
      const failure = error as { message?: string; code?: string };
      const message = failure.message ?? String(error);
      if (failure.code === READ_ONLY_SQLSTATE) {
        throw new MigrateError(message, MIGRATE_EXIT.writing, failure.code);
      }
      throw new MigrateError(message, MIGRATE_EXIT.couldNotCheck, failure.code);
    }
  };

  const closeChecked = async (): Promise<ClusterStopReceipt | null> => {
    await sql.end({ timeout: 5 }).catch(() => undefined);
    if (stopOwnedCluster !== undefined) {
      return await stopOwnedCluster();
    }
    return null;
  };

  const source: MigrateSource = {
    form,
    spec,
    ...(clusterLifetimeId === undefined ? {} : { clusterLifetimeId }),
    query: (statement) => run(statement),
    tableSizes: () => tableSizesThrough(run),
    close: async () => {
      await closeChecked();
    },
    closeChecked,
  };

  // Fail closed before anything reads through a session Postgres would let write.
  const readOnly = await run<{ default_transaction_read_only: string }>(
    'SHOW default_transaction_read_only'
  );
  const value = String(readOnly[0]?.default_transaction_read_only ?? '');
  if (value !== 'on') {
    const readOnlyError = new MigrateError(
      `refusing to read ${spec}: the session is not read-only (default_transaction_read_only is '${value || '(empty)'}')`,
      MIGRATE_EXIT.notDone
    );
    try {
      await source.close();
    } catch (closeError) {
      throw new AggregateError(
        [readOnlyError, closeError],
        `${readOnlyError.message}; snapshot cluster cleanup also failed`
      );
    }
    throw readOnlyError;
  }

  return source;
}

/**
 * `tableSizes()` for every form: one sizing query, then an exact `count(*)` on
 * the content tables only. Queue bookkeeping keeps `reltuples`, because an exact
 * count over ~114 GB of job rows would read all of it on the production host.
 */
async function tableSizesThrough(
  run: <T extends SourceRow>(statement: string) => Promise<T[]>
): Promise<TableSize[]> {
  const rows = await run<{ table_name: string; estimated_rows: string; bytes: string }>(
    `select c.relname as table_name, c.reltuples::bigint as estimated_rows, pg_total_relation_size(c.oid)::bigint as bytes
       from pg_class c
       join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relkind = 'r'`
  );

  const sizes: TableSize[] = [];
  for (const row of rows) {
    const table = String(row.table_name);
    const bytes = Number(row.bytes);
    const estimated = Number(row.estimated_rows);
    sizes.push({ table, bytes, rowCount: estimated < 0 ? 0 : estimated, exact: false });
  }

  const content = new Set(CONTENT_TABLES);
  const queue = new Set(QUEUE_BOOKKEEPING_TABLES);
  for (const size of sizes) {
    if (!content.has(size.table) || queue.has(size.table)) continue;
    if (!/^[a-z0-9_]+$/.test(size.table)) continue;
    const exact = await run<{ n: string }>(
      `select count(*)::bigint as n from public."${size.table}"`
    );
    size.rowCount = Number(exact[0]?.n ?? 0);
    size.exact = true;
  }

  return sizes.sort((a, b) => b.bytes - a.bytes);
}

/**
 * Starts a snapshot cluster, emits checked lifecycle events, and guarantees
 * that any error during `openWithCluster` attempts checked cluster shutdown
 * while preserving both the original error and any cleanup error (`AggregateError`).
 */
export async function withOwnedSnapshotCluster<T>(
  dataDir: string,
  openWithCluster: (
    cluster: Pick<LocalCluster, 'url' | 'lifetimeId' | 'dataDir' | 'stopChecked'>,
    stopOwnedCluster: () => Promise<ClusterStopReceipt>
  ) => Promise<T>,
  onClusterLifecycle?: SourceClusterLifecycleListener,
  startClusterFn: (
    dir: string
  ) => Promise<Pick<LocalCluster, 'url' | 'lifetimeId' | 'dataDir' | 'stopChecked'>> = startCluster
): Promise<T> {
  onClusterLifecycle?.({ type: 'start-attempt', dataDir });
  let cluster: Pick<LocalCluster, 'url' | 'lifetimeId' | 'dataDir' | 'stopChecked'>;
  try {
    cluster = await startClusterFn(dataDir);
  } catch (error) {
    onClusterLifecycle?.({
      type: 'start-failed',
      dataDir,
      error,
      startupCleanup: error instanceof ClusterRefusedError ? (error.startupCleanup ?? null) : null,
    });
    throw error;
  }

  onClusterLifecycle?.({
    type: 'started',
    lifetimeId: cluster.lifetimeId,
    dataDir: cluster.dataDir,
  });

  let stopAttempted = false;
  let stoppedReceipt: ClusterStopReceipt | null = null;
  const stopOwnedCluster = async (): Promise<ClusterStopReceipt> => {
    if (stoppedReceipt !== null) return stoppedReceipt;
    stopAttempted = true;
    try {
      const receipt = await cluster.stopChecked();
      stoppedReceipt = receipt;
      onClusterLifecycle?.({
        type: 'stopped',
        lifetimeId: cluster.lifetimeId,
        dataDir: cluster.dataDir,
        receipt,
      });
      return receipt;
    } catch (stopError) {
      const receipt = stopError instanceof ClusterShutdownError ? stopError.receipt : null;
      onClusterLifecycle?.({
        type: 'stop-failed',
        lifetimeId: cluster.lifetimeId,
        dataDir: cluster.dataDir,
        error: stopError,
        receipt,
      });
      throw stopError;
    }
  };

  try {
    return await openWithCluster(cluster, stopOwnedCluster);
  } catch (openError) {
    if (!stopAttempted) {
      try {
        await stopOwnedCluster();
      } catch (stopError) {
        throw new AggregateError(
          [openError, stopError],
          'snapshot source open and cluster cleanup both failed'
        );
      }
    }
    throw openError;
  }
}

/** A snapshot directory: `<dir>/pg` starts, and the restored database is read. */
async function openSnapshotSource(
  dir: string,
  spec: string,
  database: string,
  onClusterLifecycle?: SourceClusterLifecycleListener
): Promise<MigrateSource> {
  return await withOwnedSnapshotCluster(
    join(dir, 'pg'),
    async (cluster, stopOwnedCluster) => {
      const url = `${cluster.url.slice(0, cluster.url.lastIndexOf('/'))}/${database}`;
      return await openPostgresSource(url, spec, 'snapshot', cluster.lifetimeId, stopOwnedCluster);
    },
    onClusterLifecycle
  );
}

/**
 * Open the old system in whichever shape the caller names.
 *
 * - `ssh://<alias>` — the real old system (the default, `ssh://holocron`).
 * - `postgres://…` — a lane's private cluster or a restored snapshot's Postgres.
 * - anything else — a snapshot directory, whose `<dir>/pg` is started first.
 */
export async function openSource(
  spec: string = OLD_SYSTEM_SOURCE,
  options: OpenSourceOptions = {}
): Promise<MigrateSource> {
  if (spec.startsWith('ssh://')) {
    const alias = spec.slice('ssh://'.length);
    const source = openSshSource(alias, spec, options.timeoutMs ?? 300_000);
    // Read something real before handing the reader back: an alias that cannot
    // be reached must fail here, with the one sentence the operator reads.
    await source.query('select 1 as reachable');
    return source;
  }
  if (spec.startsWith('postgres://') || spec.startsWith('postgresql://')) {
    return openPostgresSource(spec, spec, 'postgres');
  }
  return openSnapshotSource(
    spec,
    spec,
    options.database ?? SNAPSHOT_DATABASE,
    options.onClusterLifecycle
  );
}
