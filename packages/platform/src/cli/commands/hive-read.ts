/**
 * HIVE-007 — `holo hive status` and `holo hive deliveries`, the hive's read verbs.
 *
 * This module is the host side: it runs ON the machine the hive lives on, in the
 * release the hive itself runs from, and reads that machine's own facts — the
 * systemd user unit, `<home>/current`, the hive's database from `<home>/hive.env`,
 * and the host's keyed router through HIVE-010's `checkHiveRoles()`. Nothing here
 * dials the network, opens a port, or names a machine: `host` is the name the
 * operator typed, carried in `HOLO_HIVE_HOST_NAME`.
 *
 * `status` answers, in this order and never omitting a key (unknown is null):
 *
 *   host  state  pid  version  router{state,roles}  activeRuns  waiting
 *   missionTemplates  registeredJobs
 *
 * `deliveries` answers `{host, waiting, deliveries:[…]}`, oldest commit first
 * then by `deliveryId`; `served_by` is the sorted set of machines the router
 * reported for that run's model calls, read through the run's mission
 * (`mission_runs.idempotency_key` is the local run id).
 *
 * A home with no release answers `hive_not_installed` and prints no count: a
 * silent hive must never read as an empty one. A user manager that cannot be asked
 * at all — no `systemctl` here, or no bus to talk to — answers
 * `hive_unit_unreadable` before a single count is read: a hive whose unit state is
 * unknown must never read as a stopped one either.
 */
import { readFileSync, readlinkSync } from 'node:fs';
import { basename, join } from 'node:path';

import { createSql, type Sql } from '../../db/client.ts';
import { checkHiveRoles, FleetRouterError, type HiveRoles } from '../../hive/fleet-router.ts';
import { expandHome, type HiveIo, readAssignment, readUnitAnswer, refuse } from './hive.ts';

type Row = Record<string, unknown>;

/** The router's three states, as the hive's own reader reports them. */
type RouterState = 'ready' | 'not_running' | 'not_fleet';

const NO_ROLES: HiveRoles = { divergent: false, convergent: false, embed: false };

/** `postgres` error code for a table this release does not know. */
const UNDEFINED_TABLE = '42P01';

/**
 * The hive's database address, from `<home>/hive.env` — the file the hive itself
 * runs with. A missing file is a database this release cannot reach.
 */
function databaseUrlOf(home: string): string | null {
  let text: string;
  try {
    text = readFileSync(join(expandHome(home), 'hive.env'), 'utf8');
  } catch {
    return null;
  }
  for (const line of text.split('\n')) {
    const entry = readAssignment(line);
    if (entry !== null && entry[0] === 'DATABASE_URL') return entry[1];
  }
  return null;
}

/** The release id `<home>/current` names, or null when it names none. */
function releaseVersion(home: string): string | null {
  try {
    return basename(readlinkSync(join(expandHome(home), 'current')));
  } catch {
    return null;
  }
}

/** True when `<home>/current/bin/holo` is readable: the hive's release is installed. */
function releaseInstalled(home: string): boolean {
  try {
    readFileSync(join(expandHome(home), 'current', 'bin', 'holo'));
    return true;
  } catch {
    return false;
  }
}

async function query(sql: Sql, text: string): Promise<Row[]> {
  return (await sql.unsafe(text)) as unknown as Row[];
}

async function count(sql: Sql, text: string): Promise<number> {
  const rows = await query(sql, text);
  const value = rows[0]?.['count'];
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

interface BootFacts {
  readonly version: string | null;
  readonly missionTemplates: string[];
  readonly registeredJobs: string[];
}

function names(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((entry): entry is string => typeof entry === 'string')
    .sort((left, right) => left.localeCompare(right));
}

/** The latest boot row's version, mission templates and registered jobs. */
async function latestBoot(sql: Sql): Promise<BootFacts | null> {
  const rows = await query(
    sql,
    'select version, mission_templates, registered_jobs from hive_boots order by booted_at desc limit 1'
  );
  const row = rows[0];
  if (row === undefined) return null;
  return {
    version: typeof row['version'] === 'string' ? row['version'] : null,
    missionTemplates: names(row['mission_templates']),
    registeredJobs: names(row['registered_jobs']),
  };
}

/** The hive's three roles from the host's keyed router, or why they are unknown. */
async function routerFacts(): Promise<{ state: RouterState; roles: HiveRoles }> {
  try {
    return { state: 'ready', roles: await checkHiveRoles() };
  } catch (error) {
    if (!(error instanceof FleetRouterError)) throw error;
    return {
      state: error.code === 'FULCRUM_ROUTER_NOT_FLEET' ? 'not_fleet' : 'not_running',
      roles: NO_ROLES,
    };
  }
}

/** `stopped` | `down` | `running` | `idle`, from the unit and the hive's own rows. */
function stateOf(unit: { enabled: boolean; mainPid: number }, activeRuns: number): string {
  if (!unit.enabled) return 'stopped';
  if (unit.mainPid === 0) return 'down';
  return activeRuns > 0 ? 'running' : 'idle';
}

function iso(value: unknown): string | null {
  if (value instanceof Date) return value.toISOString();
  if (typeof value === 'string' && value !== '') return new Date(value).toISOString();
  return null;
}

interface StatusFacts {
  readonly host: string;
  readonly state: string;
  readonly pid: number | null;
  readonly version: string | null;
  readonly router: { state: RouterState; roles: HiveRoles };
  readonly activeRuns: number;
  readonly waiting: number;
  readonly missionTemplates: string[];
  readonly registeredJobs: string[];
}

interface DeliveryFacts {
  readonly deliveryId: string;
  readonly localRunId: string;
  readonly status: string;
  readonly reason: string | null;
  readonly reasonDetail: string | null;
  readonly attempts: number;
  readonly lastAttemptAt: string | null;
  readonly nextAttemptAt: string | null;
  readonly served_by: string[];
}

const DELIVERIES_SQL = [
  'select o.delivery_id::text as delivery_id,',
  '       o.local_run_id::text as local_run_id,',
  '       o.status, o.reason, o.reason_detail, o.attempts,',
  '       o.last_attempt_at, o.next_attempt_at,',
  '       coalesce((',
  '         select array_agg(distinct t.served_by order by t.served_by)',
  '           from mission_runs m',
  '           join inference_telemetry t on t.run_id = m.id::text',
  '          where m.idempotency_key = o.local_run_id::text and t.served_by is not null',
  "       ), '{}') as served_by",
  '  from hive_delivery_outbox o',
  ' order by o.created_at asc, o.delivery_id asc',
].join('\n');

/**
 * Runs the verb's host side in-process. Returns the exit status the process ends
 * on; a refusal has already printed its object and its one line.
 */
export async function host(argv: readonly string[], io: HiveIo): Promise<number> {
  const verb = argv[0];
  const asJson = argv.includes('--json');

  if (!releaseInstalled(io.home)) {
    return refuse(io, 'hive_not_installed', { host: io.host, home: io.home });
  }

  const databaseUrl = databaseUrlOf(io.home);
  if (databaseUrl === null) {
    return refuse(io, 'hive_database_unavailable', { host: io.host });
  }

  const sql = createSql(databaseUrl, { max: 1 });
  try {
    // `return await` on purpose: the `finally` below closes the connection, and a
    // bare `return promise` would run it before this `catch` could turn a database
    // failure into the table's `hive_database_unavailable` refusal.
    if (verb === 'deliveries') {
      return await deliveries(sql, asJson, io);
    }
    return await status(sql, asJson, io);
  } catch (error) {
    if (isUndefinedTable(error)) {
      return refuse(io, 'hive_answer_unreadable', { host: io.host });
    }
    return refuse(io, 'hive_database_unavailable', { host: io.host });
  } finally {
    try {
      await sql.end({ timeout: 5 });
    } catch {
      // The answer is already decided; a socket that ended with it changes nothing.
    }
  }
}

function isUndefinedTable(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) return false;
  return (error as { code?: unknown }).code === UNDEFINED_TABLE;
}

async function status(sql: Sql, asJson: boolean, io: HiveIo): Promise<number> {
  // COUNTS BEFORE STATE: the unit is asked before a single count is read, so a
  // manager that cannot be asked never produces a half-read object — and never
  // reads as `stopped` beside a live pid it could not see.
  const answer = readUnitAnswer(io.home);
  if (answer.kind === 'unreadable') {
    return refuse(io, 'hive_unit_unreadable', { host: io.host, unit: answer.name });
  }
  const unit = answer.unit;
  const activeRuns = await count(
    sql,
    "select count(*)::text as count from hive_runs where status in ('queued', 'running')"
  );
  const waiting = await count(
    sql,
    "select count(*)::text as count from hive_delivery_outbox where status = 'waiting'"
  );
  const boot = await latestBoot(sql);
  const router = await routerFacts();
  const pid = unit.mainPid === 0 ? null : unit.mainPid;
  const version = releaseVersion(io.home);

  const facts: StatusFacts = {
    host: io.host,
    state: stateOf(unit, activeRuns),
    pid,
    version: pid === null ? version : (boot?.version ?? null),
    router: { state: router.state, roles: router.roles },
    activeRuns,
    waiting,
    missionTemplates: boot?.missionTemplates ?? [],
    registeredJobs: boot?.registeredJobs ?? [],
  };

  if (asJson) {
    io.stdout(`${JSON.stringify(facts, null, 2)}\n`);
    return 0;
  }

  const roles = facts.router.roles;
  io.stdout(
    [
      `hive on ${facts.host}: ${facts.state}`,
      `  pid: ${facts.pid === null ? 'none' : String(facts.pid)}`,
      `  version: ${facts.version ?? 'none'}`,
      `  router: ${facts.router.state} divergent=${String(roles.divergent)} convergent=${String(roles.convergent)} embed=${String(roles.embed)}`,
      `  active runs: ${String(facts.activeRuns)}`,
      `  waiting deliveries: ${String(facts.waiting)}`,
      `  mission templates: ${facts.missionTemplates.length === 0 ? 'none' : facts.missionTemplates.join(', ')}`,
      `  registered jobs: ${facts.registeredJobs.length === 0 ? 'none' : facts.registeredJobs.join(', ')}`,
      '',
    ].join('\n')
  );
  return 0;
}

async function deliveries(sql: Sql, asJson: boolean, io: HiveIo): Promise<number> {
  const rows = await query(sql, DELIVERIES_SQL);
  const list: DeliveryFacts[] = rows.map((row) => ({
    deliveryId: String(row['delivery_id'] ?? ''),
    localRunId: String(row['local_run_id'] ?? ''),
    status: String(row['status'] ?? ''),
    reason: typeof row['reason'] === 'string' ? row['reason'] : null,
    reasonDetail: typeof row['reason_detail'] === 'string' ? row['reason_detail'] : null,
    attempts: Number(row['attempts'] ?? 0),
    lastAttemptAt: iso(row['last_attempt_at']),
    nextAttemptAt: iso(row['next_attempt_at']),
    served_by: names(row['served_by']),
  }));

  const facts = {
    host: io.host,
    waiting: list.filter((entry) => entry.status === 'waiting').length,
    deliveries: list,
  };

  if (asJson) {
    io.stdout(`${JSON.stringify(facts, null, 2)}\n`);
    return 0;
  }

  const lines = [`hive deliveries on ${facts.host}: ${String(facts.waiting)} waiting`];
  for (const entry of list) {
    lines.push(
      `  ${entry.deliveryId} ${entry.localRunId} ${entry.status} ${entry.reason ?? 'none'} attempts=${String(entry.attempts)}`
    );
  }
  io.stdout(`${lines.join('\n')}\n`);
  return 0;
}
