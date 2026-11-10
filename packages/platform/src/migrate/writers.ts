/**
 * Who is writing the old system's database — the migration runner's precondition.
 *
 * The old system is written all the time: its scheduler container fires a
 * janitor storm that leaves thousands of `job_runs` rows an hour. A snapshot
 * taken while anything writes is not one instant, so every step that copies
 * content asks this module first.
 *
 * The verdict is ROWS CHANGED, never sessions: an idle pool session is not a
 * writer, and the queue backend keeps one open on purpose. Postgres keeps that
 * count in `pg_stat_user_tables`, one row per table, so the check reads
 * `n_tup_ins + n_tup_upd + n_tup_del` twice — once before the window and once
 * after it, in two separate read-only transactions:
 *
 * - under the default `stats_fetch_consistency = cache` a second read inside ONE
 *   transaction answers the first read's numbers, so a steady writer would read
 *   as quiet;
 * - a writing session flushes its counters when it goes idle (about once a
 *   second for short transactions), so a single read cannot tell a writer from a
 *   quiet database either.
 *
 * Two tables are the platform's own liveness bookkeeping and are never counted
 * (`PLATFORM_LIVENESS_TABLES`): the serving process writes them on a timer
 * whether or not any content changed, and the snapshot copies neither, so they
 * cannot make a snapshot inconsistent. Every other table still counts — the
 * queue tables and `job_runs` included — so a running scheduler is still caught.
 *
 * Naming the writer is what the host can prove, never a name written into this
 * file. Every non-idle-inside-the-window backend is read from
 * `pg_stat_activity`; for `ssh://` sources each client address is mapped to the
 * container holding it through `docker inspect` (`.Name`, `.Path`, `.Args` and
 * every `.NetworkSettings.Networks.*.IPAddress`), and for `postgres://` sources
 * the application name and client address are printed as they are.
 *
 * Nothing here writes, stops or starts anything: the operator stops the writer.
 * The refusal's wording never decides an exit code — the group maps the error's
 * own `exitCode`, which is 3 while anything writes and 0 when nothing did.
 */
import { spawn } from 'node:child_process';
import { firstLine, sleep } from './proc.ts';
import { MIGRATE_EXIT, MigrateError, type MigrateSource } from './source.ts';

/** The window `holo migrate writers` watches when the operator names none. */
export const DEFAULT_WATCH_SECONDS = 30;

/** The writing report's first line (the gate's step 3 reads it verbatim). */
export const WRITING_FIRST_LINE = "the old system's database is being written right now";

/** The quiet answer, which always names the window it watched. */
export function quietLine(watchedSeconds: number): string {
  return `no one is writing the old system's database (watched ${watchedSeconds} seconds)`;
}

/** The last line every refusal ends with (the boundary contract's one sentence). */
export const NOTHING_COPIED_LINE = 'Nothing was copied.';

/**
 * The platform's own liveness tables, which never make a snapshot inconsistent.
 *
 * The serving process writes both of them on a timer, whatever the content is
 * doing: `version` records the build that is running and `queue_backend_meta`
 * records the queue backend's own bookkeeping. The snapshot copies neither, so a
 * change in either cannot make a snapshot inconsistent — and counting them would
 * make `holo migrate writers` refuse forever while the platform serves, which is
 * exactly when a snapshot has to be taken.
 *
 * Nothing else is excluded. `job_runs` and the queue tables still count, so a
 * running scheduler is still detected and named.
 */
export const PLATFORM_LIVENESS_TABLES: readonly string[] = ['version', 'queue_backend_meta'];

/** The same names as a lookup, so the count skips them without a scan per row. */
const PLATFORM_LIVENESS_TABLE_SET = new Set(PLATFORM_LIVENESS_TABLES);

/** One table's changed rows between the two reads. */
export type ChangedTable = {
  /** The table's name in `pg_stat_user_tables`. */
  name: string;
  /** Rows inserted, updated or deleted inside the window. */
  changedRows: number;
};

/** One job name the source wrote into `job_runs` inside the window. */
export type WrittenJob = {
  /** `job_runs.job_name`. */
  name: string;
  /** How many rows it wrote inside the window. */
  count: number;
};

/** One backend that changed state inside the window, named as far as the host proves. */
export type WriterSession = {
  /** The container holding this address, when the source is `ssh://`. */
  container: string | null;
  /** That container's entrypoint, or null when it could not be read. */
  command: string | null;
  /** The backend's `application_name`, or null when it set none. */
  applicationName: string | null;
  /** The backend's client address, or null for a local socket. */
  clientAddr: string | null;
  /** How many backends share this shape. */
  sessions: number;
};

/** What one watch of the old system found. */
export type WritersReport = {
  /** True when any user table's counters moved between the two reads. */
  writing: boolean;
  /** The window the check actually watched. */
  watchedSeconds: number;
  /** The source spec, so a line can repeat it verbatim. */
  source: string;
  /** `n_tup_ins + n_tup_upd + n_tup_del` deltas summed across user tables. */
  changedRows: number;
  /** The tables whose counters moved, largest first. */
  tables: ChangedTable[];
  /** The processes the host proves were connected inside the window. */
  writers: WriterSession[];
  /** The job names written inside the window, busiest first. */
  jobs: WrittenJob[];
  /** Why `job_runs` could not be read, when it could not be. */
  jobsError: string | null;
  /** Why the host's containers could not be read, when they could not be. */
  containersError: string | null;
};

/** One running container on the old system's host, as `docker inspect` describes it. */
export type HostContainer = {
  /** `.Name` without Docker's leading slash. */
  name: string;
  /** `.Path` plus `.Args`, or the command its entrypoint `exec`s. */
  command: string;
  /** Every `.NetworkSettings.Networks.*.IPAddress` it holds. */
  addresses: string[];
};

/** Two reads of one number, each in its own transaction. */
const CHANGED_ROWS_SQL = `select relname as name,
       (n_tup_ins + n_tup_upd + n_tup_del)::bigint as changed
  from pg_stat_user_tables`;

/** Drop the session's cached statistics, so the next read is this moment's. */
const CLEAR_STATS_SNAPSHOT_SQL = 'select pg_stat_clear_snapshot() as cleared';

/**
 * Every client backend other than the reader's own whose state changed inside
 * the window, grouped by its address and application name.
 */
function recentSessionsSql(seconds: number): string {
  return `select host(client_addr) as client_addr,
       nullif(application_name, '') as application_name,
       count(*)::int as sessions
  from pg_stat_activity
 where pid <> pg_backend_pid()
   and backend_type = 'client backend'
   and datname = current_database()
   and state_change >= now() - make_interval(secs => ${seconds})
 group by 1, 2
 order by sessions desc, client_addr nulls last`;
}

/** The job names one window wrote, busiest first. */
function jobsSql(seconds: number): string {
  return `select job_name as name, count(*)::int as n
  from job_runs
 where created_at > now() - make_interval(secs => ${seconds})
 group by job_name
 order by n desc, name`;
}

/** `docker inspect`'s one line per container: name, path, addresses, args. */
const CONTAINER_FORMAT =
  '{{.Name}}|{{.Path}}|{{range .NetworkSettings.Networks}}{{.IPAddress}},{{end}}|{{json .Args}}';

/** The `exec` a wrapper entrypoint hands its real work to, when there is one. */
const EXEC_COMMAND = /(?:^|[;&|]\s*|\s)exec\s+([^;&|]+)/;

/** A window must be a whole number of seconds: the group refuses anything else. */
function assertWatchSeconds(seconds: number): number {
  if (!Number.isInteger(seconds) || seconds < 1) {
    throw new MigrateError(
      `malformed --watch '${String(seconds)}': a window is a whole number of seconds, 1 or more`,
      MIGRATE_EXIT.refused
    );
  }
  return seconds;
}

/** The SSH alias a `ssh://` source names. */
function aliasOf(spec: string): string {
  return spec.startsWith('ssh://') ? spec.slice('ssh://'.length) : '';
}

/** Every table's changed-row counters, keyed by table name. */
async function changedRowsByTable(source: MigrateSource): Promise<Map<string, number>> {
  // Two transactions, never one: `stats_fetch_consistency = cache` would answer
  // the first read's numbers to a second read inside the same transaction.
  await source.query(CLEAR_STATS_SNAPSHOT_SQL);
  const rows = await source.query<{ name: string; changed: string }>(CHANGED_ROWS_SQL);
  const byTable = new Map<string, number>();
  for (const row of rows) byTable.set(String(row.name), Number(row.changed));
  return byTable;
}

/**
 * The tables whose counters moved between the two reads, largest first.
 *
 * The platform's own liveness tables are skipped by name: they move on a timer
 * while the platform serves and the snapshot copies neither, so counting them
 * would refuse every snapshot taken against a live platform. Everything else
 * counts, so a real writer is still caught.
 */
export function changedSince(
  before: Map<string, number>,
  after: Map<string, number>
): { tables: ChangedTable[]; total: number } {
  const tables: ChangedTable[] = [];
  for (const [name, changed] of after) {
    if (PLATFORM_LIVENESS_TABLE_SET.has(name)) continue;
    const delta = changed - (before.get(name) ?? 0);
    if (delta > 0) tables.push({ name, changedRows: delta });
  }
  tables.sort((a, b) => b.changedRows - a.changedRows || a.name.localeCompare(b.name));
  return { tables, total: tables.reduce((sum, table) => sum + table.changedRows, 0) };
}

/** Run one command on the old system's host over the operator's SSH alias. */
function runOnHost(
  alias: string,
  command: string
): Promise<{ code: number; stdout: string; stderr: string }> {
  return new Promise((resolveRun) => {
    const child = spawn('ssh', ['-o', 'BatchMode=yes', '-o', 'ConnectTimeout=15', alias, command], {
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    let settled = false;
    const finish = (result: { code: number; stdout: string; stderr: string }): void => {
      if (settled) return;
      settled = true;
      resolveRun(result);
    };
    const timer = setTimeout(() => {
      child.kill('SIGKILL');
      finish({ code: -1, stdout, stderr: `${stderr}\nssh ${alias} did not finish in 120000ms` });
    }, 120_000);

    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    child.stdout.on('data', (chunk: string) => {
      stdout += chunk;
    });
    child.stderr.on('data', (chunk: string) => {
      stderr += chunk;
    });
    child.on('error', (error) => {
      clearTimeout(timer);
      finish({ code: -1, stdout, stderr: `${stderr}${error.message}` });
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      finish({ code: code ?? -1, stdout, stderr });
    });
  });
}

/** A container's real command: the `exec` its entrypoint hands over to, or its own. */
export function describeCommand(path: string, args: readonly string[]): string {
  const script = args.join(' ');
  const exec = EXEC_COMMAND.exec(script);
  const handed = exec?.[1]?.trim();
  if (handed !== undefined && handed.length > 0) return handed;
  const entrypoint = path.slice(path.lastIndexOf('/') + 1);
  return [entrypoint, ...args].filter((part) => part.length > 0).join(' ');
}

/** One address Docker really reports, or nothing for a container that holds none. */
function realAddresses(field: string): string[] {
  return field
    .split(',')
    .map((address) => address.trim())
    .filter((address) => /^[0-9a-fA-F.:]+$/.test(address) && address.includes('.'));
}

/** Parse `docker inspect`'s one line per container. */
function parseContainers(stdout: string): HostContainer[] {
  const containers: HostContainer[] = [];
  for (const line of stdout.split('\n')) {
    if (line.trim().length === 0) continue;
    const fields = line.split('|');
    if (fields.length < 4) continue;
    const name = String(fields[0]).replace(/^\//, '');
    const path = String(fields[1]);
    const addresses = realAddresses(String(fields[2]));
    let args: string[] = [];
    try {
      const parsed: unknown = JSON.parse(String(fields[3]));
      if (Array.isArray(parsed)) args = parsed.map((arg) => String(arg));
    } catch {
      args = [];
    }
    if (name.length === 0) continue;
    containers.push({ name, command: describeCommand(path, args), addresses });
  }
  return containers;
}

/**
 * Every running container on the old system's host, with the addresses it holds
 * and the command it really runs.
 *
 * A stopped container holds no address (`docker inspect` renders an empty one),
 * so a writer can never be named for a container that is not running — which is
 * what makes a hard-coded name impossible to satisfy.
 */
export async function containersOnHost(alias: string): Promise<HostContainer[]> {
  if (!/^[A-Za-z0-9_][A-Za-z0-9._@-]*$/.test(alias)) {
    throw new MigrateError(
      `malformed source 'ssh://${alias}': an ssh:// source names one host alias`,
      MIGRATE_EXIT.refused
    );
  }
  const remote =
    'export PATH=/usr/local/bin:$PATH; ' +
    `docker inspect --format '${CONTAINER_FORMAT}' $(docker ps -q)`;
  const result = await runOnHost(alias, remote);
  if (result.code !== 0) {
    throw new MigrateError(
      `cannot read the host's containers: docker inspect on ${alias} failed (${firstLine(result.stderr)})`,
      MIGRATE_EXIT.couldNotCheck
    );
  }
  return parseContainers(result.stdout);
}

/** One `pg_stat_activity` group as the reader returns it. */
type SessionRow = {
  client_addr: string | null;
  application_name: string | null;
  sessions: number;
};

/** Name each session by the container holding its address, when a host can prove it. */
async function nameSessions(
  source: MigrateSource,
  sessions: SessionRow[]
): Promise<{ writers: WriterSession[]; containersError: string | null }> {
  let byAddress = new Map<string, HostContainer>();
  let containersError: string | null = null;

  const alias = aliasOf(source.spec);
  if (source.form === 'ssh' && alias.length > 0) {
    try {
      for (const container of await containersOnHost(alias)) {
        for (const address of container.addresses) {
          if (!byAddress.has(address)) byAddress.set(address, container);
        }
      }
    } catch (error) {
      containersError = error instanceof Error ? error.message : String(error);
      byAddress = new Map();
    }
  }

  const writers = sessions.map((session) => {
    const address = session.client_addr === null ? null : String(session.client_addr);
    const container = address === null ? undefined : byAddress.get(address);
    return {
      container: container?.name ?? null,
      command: container?.command ?? null,
      applicationName:
        session.application_name === null || String(session.application_name).length === 0
          ? null
          : String(session.application_name),
      clientAddr: address,
      sessions: Number(session.sessions),
    };
  });

  return { writers, containersError };
}

/**
 * Watch one source for `watchSeconds` and report who wrote it.
 *
 * The window is the same for the statistics, the sessions and the job names, so
 * all three describe one interval. With `--json` the caller prints this object's
 * snake_case twin; nothing here prints.
 */
export async function findWriters(
  source: MigrateSource,
  options: { watchSeconds?: number } = {}
): Promise<WritersReport> {
  const watchedSeconds = assertWatchSeconds(options.watchSeconds ?? DEFAULT_WATCH_SECONDS);

  const before = await changedRowsByTable(source);
  await sleep(watchedSeconds * 1_000);
  const after = await changedRowsByTable(source);

  const { tables, total } = changedSince(before, after);

  const sessions = await source.query<SessionRow>(recentSessionsSql(watchedSeconds));
  const { writers, containersError } = await nameSessions(source, sessions);

  let jobs: WrittenJob[] = [];
  let jobsError: string | null = null;
  try {
    const rows = await source.query<{ name: string; n: number }>(jobsSql(watchedSeconds));
    jobs = rows.map((row) => ({ name: String(row.name), count: Number(row.n) }));
  } catch (error) {
    // A source without the queue ledger still answers the question that matters:
    // who changed rows. The job sample is context, never the verdict.
    jobsError = error instanceof Error ? error.message : String(error);
  }

  return {
    writing: total > 0,
    watchedSeconds,
    source: source.spec,
    changedRows: total,
    tables,
    writers,
    jobs,
    jobsError,
    containersError,
  };
}

/** The line naming one writer, as far as the host proved it. */
function writerLine(writer: WriterSession): string {
  const sessions = count(writer.sessions, 'open session');
  if (writer.container !== null) {
    const command = writer.command === null ? '' : ` (${writer.command})`;
    return `writer: container ${writer.container}${command}, ${sessions}`;
  }
  const name = writer.applicationName ?? '(no application name)';
  const address = writer.clientAddr ?? 'a local socket';
  return `writer: session ${name} at ${address}, ${sessions}`;
}

/** The line naming what the window wrote, or why that could not be read. */
function jobsLine(report: WritersReport): string {
  if (report.jobs.length > 0) {
    const seen = report.jobs.map((job) => `${job.name} ${job.count} rows`).join(', ');
    return `jobs seen: ${seen} (in ${report.watchedSeconds} seconds)`;
  }
  if (report.jobsError !== null)
    return `jobs seen: (job_runs could not be read: ${report.jobsError})`;
  return `jobs seen: (no job_runs row was written in the window)`;
}

/** `1 row` / `2 rows` — the report never says "1 rows". */
function count(n: number, one: string, many = `${one}s`): string {
  return `${n} ${n === 1 ? one : many}`;
}

/**
 * The report as the operator reads it: one verdict line, who wrote, what moved,
 * and which jobs wrote it. The quiet answer is one line that names its window.
 */
export function describeReport(report: WritersReport): string[] {
  if (!report.writing) return [quietLine(report.watchedSeconds)];

  const lines = [
    WRITING_FIRST_LINE,
    `watched ${report.watchedSeconds} seconds: ${count(report.changedRows, 'row')} changed in ${count(report.tables.length, 'table')}`,
  ];

  if (report.containersError !== null) {
    lines.push(`note: could not read the host's containers (${report.containersError})`);
  }
  for (const writer of report.writers) lines.push(writerLine(writer));
  if (report.writers.length === 0) {
    lines.push(
      'writer: (no session was open during the window — the rows were written by sessions that already closed)'
    );
  }

  if (report.tables.length > 0) {
    const changed = report.tables
      .slice(0, 8)
      .map((table) => `${table.name} ${table.changedRows} rows`)
      .join(', ');
    lines.push(`changed: ${changed}`);
  }

  lines.push(jobsLine(report));
  return lines;
}

/** The report's snake_case twin, for `--json`. */
export function reportJson(report: WritersReport): Record<string, unknown> {
  return {
    writing: report.writing,
    watched_seconds: report.watchedSeconds,
    source: report.source,
    changed_rows: report.changedRows,
    tables: report.tables.map((table) => ({ name: table.name, changed_rows: table.changedRows })),
    writers: report.writers.map((writer) => ({
      container: writer.container,
      command: writer.command,
      application_name: writer.applicationName,
      client_addr: writer.clientAddr,
      sessions: writer.sessions,
    })),
    jobs: report.jobs.map((job) => ({ name: job.name, count: job.count })),
    jobs_error: report.jobsError,
    containers_error: report.containersError,
  };
}

/**
 * The precondition every copy step calls first: throw while anything writes.
 *
 * The error carries the group's own exit code for "the old system is being
 * written" (3) and ends with the one sentence the boundary contract names, so
 * the caller never has to read the wording to know what happened.
 */
export async function assertNoWriters(
  source: MigrateSource,
  options: { watchSeconds?: number } = {}
): Promise<WritersReport> {
  const report = await findWriters(source, options);
  if (!report.writing) return report;
  throw new MigrateError(
    [...describeReport(report), NOTHING_COPIED_LINE].join('\n'),
    MIGRATE_EXIT.writing
  );
}
