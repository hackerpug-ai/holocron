/**
 * HIVE-006 — `holo hive run`, the verb that starts one research run on the hive
 * and waits for it, split so no single host call is ever long.
 *
 * Herdr ends one `hc exec` call after at most 600 s and a research run can take
 * longer, so the verb has two sides and three shapes:
 *
 *   operator side (`operator`), on the operator's machine:
 *     holo hive run '<topic>'                 enqueue, print the started line, wait
 *     holo hive run --enqueue '<topic>'       print {"host","localRunId","status":"queued"}
 *     holo hive run --wait <localRunId> [--within <s>]   print the run's status
 *
 *   host side (`host`), on the hive's host, one short call per invocation:
 *     run --enqueue --json                    topic on stdin; creates the run row,
 *                                             enqueues `hive.research-run`, answers
 *     run --wait <id> --within <s> --json      polls the run row, answers within `s`
 *
 * The operator never spawns `hc`, `ssh` or a shell: every host call goes through
 * the `call` HIVE-007's dispatcher passes in. The host side never reads systemd,
 * never starts the hive and never waits for a whole run.
 *
 * Nothing here names a machine: `host` comes from `HOLO_HIVE_HOST` on the operator
 * side and from `HOLO_HIVE_HOST_NAME` (else `local`) on the host side, and the
 * topic travels as JSON on stdin rather than on a command line.
 */
import type { Sql } from '../../db/client.ts';
import { createHiveRun, readFailedStageRole } from '../../hive/commit-run.ts';
import { hiveQueue, readHiveSettings } from '../../hive/main.ts';
import { singleLine } from './hive.ts';

/**
 * The mission template a hive run executes.
 *
 * `hive/jobs.ts` spells the same literal (`HIVE_MISSION_TEMPLATE`), and this file
 * repeats it on purpose: importing that module would load the mission runtime and
 * pg-boss into a verb whose job is one row and one job. `run-refusals.test.ts`
 * reads both shipped files and fails if the two declarations ever disagree.
 */
export const HIVE_RUN_TEMPLATE_KEY = 'evidence-research';

/** How often the host side re-reads a run row while it waits. */
const POLL_MS = 2_000;
/** `--enqueue` is one short host call: creating a row and one job. */
const ENQUEUE_TIMEOUT_S = 60;
/** A plain `holo hive run` waits this long before it hands the run back. */
const WAIT_BUDGET_MS = 25 * 60_000;
/** The `--within` bound a plain run asks the host for, and the call's own timeout. */
const WAIT_WINDOW_S = 240;
const WAIT_CALL_TIMEOUT_S = WAIT_WINDOW_S + 60;
/** A run id an operator may wait for: a UUID, checked before any host call. */
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const USAGE = "holo hive run '<topic>' | --enqueue '<topic>' | --wait <localRunId> [--within <s>]";

/** What one host call answered, or that it failed after the dispatcher spoke. */
export type HiveHostCallAnswer =
  | {
      readonly kind: 'answered';
      readonly exitCode: number;
      readonly stdout: string;
      readonly stderr: string;
    }
  | { readonly kind: 'failed'; readonly exitCode: number };

export interface HiveHostCallOptions {
  /** What the host side reads on stdin; the topic travels this way. */
  readonly stdin?: string;
  /** How long Herdr may give the call. */
  readonly timeoutS?: number;
}

/** HIVE-007's transport: one `hc exec` on the host, or a failure it already printed. */
export type HiveHostCall = (
  argv: readonly string[],
  options?: HiveHostCallOptions
) => Promise<HiveHostCallAnswer>;

/** Where a verb speaks: stdout, stderr, and whatever the caller piped in. */
export interface RunIo {
  out(text: string): void;
  err(text: string): void;
  readStdin(): Promise<string>;
}

/** The console implementation; a dispatcher may pass its own instead. */
export function consoleIo(): RunIo {
  return {
    out: (text) => {
      process.stdout.write(text.endsWith('\n') ? text : `${text}\n`);
    },
    err: (text) => {
      process.stderr.write(text.endsWith('\n') ? text : `${text}\n`);
    },
    readStdin: async () => {
      const chunks: string[] = [];
      for await (const chunk of process.stdin) chunks.push(String(chunk));
      return chunks.join('');
    },
  };
}

/** The machine the hive is on, as the host-side transport named it, else `local`. */
function hostName(): string {
  return (process.env.HOLO_HIVE_HOST_NAME ?? '').trim() || 'local';
}

/** The machine the operator named, or the refusal below. */
function operatorHost(): string {
  return (process.env.HOLO_HIVE_HOST ?? '').trim();
}

/** What a `run` invocation asks for, parsed the same way on both sides. */
interface RunInvocation {
  readonly mode: 'topic' | 'enqueue' | 'wait';
  readonly topic: string;
  readonly localRunId: string;
  readonly within: number | null;
}

function parseInvocation(argv: readonly string[]): RunInvocation {
  let enqueue = false;
  let localRunId = '';
  let within: number | null = null;
  const words: string[] = [];

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index] ?? '';
    if (arg === 'run' && index === 0) continue;
    if (arg === '--json') continue;
    if (arg === '--enqueue') {
      enqueue = true;
      continue;
    }
    if (arg === '--wait') {
      localRunId = argv[index + 1] ?? '';
      index += 1;
      continue;
    }
    if (arg === '--within') {
      const raw = argv[index + 1] ?? '';
      index += 1;
      within = /^[0-9]+$/.test(raw) ? Number(raw) : Number.NaN;
      continue;
    }
    if (arg.startsWith('--')) continue;
    words.push(arg);
  }

  const topic = words.join(' ').trim();
  if (localRunId !== '') return { mode: 'wait', topic, localRunId, within };
  if (enqueue) return { mode: 'enqueue', topic, localRunId, within };
  return { mode: 'topic', topic, localRunId, within };
}

/** Prints one result the way every verb in this CLI prints one. */
function print(io: RunIo, value: unknown): void {
  io.out(JSON.stringify(value, null, 2));
}

/** The usage refusal: exit 2, before any host call, with nothing counted. */
function usage(io: RunIo, detail: string): number {
  print(io, { error: 'usage', usage: USAGE });
  io.err(`holo hive: usage: ${detail}; ${USAGE}`);
  return 2;
}

function message(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

/** One run row as the host side reads it, with its delivery when it has one. */
interface RunState {
  readonly status: string;
  readonly deliveryId: string | null;
  readonly errorCode: string | null;
}

async function readRunState(sql: Sql, localRunId: string): Promise<RunState | null> {
  const rows = await sql<
    { status: string; delivery_id: string | null; error_code: string | null }[]
  >`
    SELECT r.status, o.delivery_id, r.error_code
    FROM hive_runs r
    LEFT JOIN hive_delivery_outbox o ON o.local_run_id = r.local_run_id
    WHERE r.local_run_id = ${localRunId}::uuid
  `;
  const row = rows[0];
  if (row === undefined) return null;
  return { status: row.status, deliveryId: row.delivery_id, errorCode: row.error_code };
}

function isTerminal(status: string): boolean {
  return status === 'finished' || status === 'failed';
}

/** One mission run still holding the topic it was admitted for. */
export interface ActiveMissionRun {
  /** `mission_runs.id` — the holder whose subject blocks the topic, and the row a close names. */
  readonly id: string;
  readonly status: string;
  /**
   * `mission_runs.idempotency_key` — the local run id the runtime was handed, which
   * is the key `hive_runs.local_run_id` and `holo hive run --wait` share.
   */
  readonly localRunId: string;
}

/** What a refusal is about: the topic that was asked for, and the machine it is on. */
export interface RunRefusalContext {
  readonly host: string;
  readonly topic: string;
}

/**
 * The mission run already holding one topic, or null when no run holds it.
 *
 * The database, not this verb, owns the one-active-run-per-subject rule:
 * `mission_runs_active_subject_wip_one_uidx` is a partial unique index on
 * `(template_key, goal)` for `status IN ('pending','running','suspended')`, so this
 * reads exactly that predicate — the same template, the goal the runtime records
 * (the trimmed topic `createHiveRun()` wrote), the three active statuses — and the
 * newest row when several somehow exist. One statement, no lock: nothing here
 * writes, and the index remains the only thing that admits a second row.
 */
export async function readActiveMissionRun(
  sql: Sql,
  topic: string
): Promise<ActiveMissionRun | null> {
  // `idempotency_key` rides beside `id` because the two name different things: `id`
  // is the holder whose subject blocks the topic (and the id `abandonMissionRun()`
  // closes), while `idempotency_key` is the local run id the runtime was handed —
  // the key `hive_runs.local_run_id` and `--wait` share.
  const rows = await sql<{ id: string; status: string; idempotency_key: string }[]>`
    SELECT id::text AS id, status, idempotency_key
    FROM mission_runs
    WHERE template_key = ${HIVE_RUN_TEMPLATE_KEY}
      AND goal = ${topic}
      AND status IN ('pending', 'running', 'suspended')
    ORDER BY created_at DESC
    LIMIT 1
  `;
  const row = rows[0];
  if (row === undefined) return null;
  return { id: row.id, status: row.status, localRunId: row.idempotency_key };
}

/** What the operator can do about the run that holds the topic, in that run's own terms. */
function closingClause(active: ActiveMissionRun): string {
  if (active.status === 'suspended') {
    return `A suspended run never finishes by itself, so it must be closed in the hive's database before this topic can run again.`;
  }
  // The remedy names the id `--wait` resolves, never the mission row's own id: an
  // operator who follows the sentence must reach the run, not `run_not_found`. A key
  // that is not a run id would be refused as `usage`, so that case prescribes the read
  // verb instead of a wait that cannot be typed.
  if (!UUID_PATTERN.test(active.localRunId)) {
    return 'Watch it with: holo hive status --json';
  }
  return `Wait for it with: holo hive run --wait ${active.localRunId}`;
}

/**
 * Refuses one run because an earlier run of the same topic still holds it.
 *
 * The answer is the group's: one single-line object on stdout with the five keys
 * in order, one sentence on stderr naming the topic, the host, the status and the
 * run, and exit 1 — the code `hive_not_running` uses for a run that was not
 * started. `rule` is the name the same index already answers on the HTTP path, and
 * nothing here names a count, a raw SQL error, a constraint, an address or a key.
 */
export function refuseRunAlreadyActive(
  io: RunIo,
  active: ActiveMissionRun,
  context: RunRefusalContext
): number {
  io.out(
    singleLine({
      error: 'run_already_active',
      rule: 'WIP_ONE_EXCEEDED',
      host: context.host,
      runId: active.id,
      status: active.status,
    })
  );
  io.err(
    `holo hive: run_already_active: an earlier run of "${context.topic}" is ${active.status} on ${context.host} (run ${active.id}), so this run was not started and nothing was recorded. ${closingClause(active)}`
  );
  return 1;
}

// ── the host side ───────────────────────────────────────────────────────────

/**
 * The host side of `holo hive run`: one short call, one answer.
 *
 * `--enqueue` creates the `hive_runs` row and puts one `hive.research-run` job on
 * the hive's own queue; `--wait` re-reads the run row every two seconds until it
 * is finished or failed, or until the `--within` window is spent.
 */
export async function host(argv: readonly string[], io: RunIo = consoleIo()): Promise<number> {
  const invocation = parseInvocation(argv);
  if (invocation.mode === 'topic') {
    return usage(io, 'the host side takes --enqueue or --wait');
  }
  if (invocation.mode === 'wait') {
    if (!UUID_PATTERN.test(invocation.localRunId)) {
      return usage(io, '--wait needs a run id');
    }
    if (invocation.within === null || !Number.isInteger(invocation.within)) {
      return usage(io, '--wait needs --within <seconds>');
    }
    if (invocation.within < 1 || invocation.within > 300) {
      return usage(io, '--within is 1 to 300 seconds');
    }
  }

  try {
    if (invocation.mode === 'wait') {
      return await hostWait(invocation.localRunId, invocation.within ?? WAIT_WINDOW_S, io);
    }
    return await hostEnqueue(io);
  } catch (error) {
    // A missing home, an unreadable hive.env or a refused database is named here,
    // before the caller prints anything a person could mistake for a run.
    print(io, { error: 'hive_unavailable', detail: message(error) });
    io.err(`holo hive: hive_unavailable: ${message(error)}`);
    return 1;
  }
}

async function hostEnqueue(io: RunIo): Promise<number> {
  const settings = readHiveSettings();
  const raw = await io.readStdin();
  let topic = '';
  try {
    const parsed = JSON.parse(raw) as { topic?: unknown };
    topic = typeof parsed.topic === 'string' ? parsed.topic : '';
  } catch {
    topic = '';
  }
  if (topic.trim() === '') {
    return usage(io, 'the topic must arrive as JSON on stdin');
  }

  const { createSql } = await import('../../db/client.ts');
  const { RESEARCH_RUN_JOB } = await import('../../hive/jobs.ts');
  const { default: PgBoss } = await import('pg-boss');

  const sql = createSql(settings.databaseUrl);
  try {
    // The refusal is decided here, before `createHiveRun()`: below it a refused
    // call would leave a queued `hive_runs` row and a job for a run the operator
    // was just told did not start. The topic that runs is the trimmed one
    // `createHiveRun()` writes, so the same subject is the one looked up.
    const askedTopic = topic.trim();
    const active = await readActiveMissionRun(sql, askedTopic);
    if (active !== null) {
      return refuseRunAlreadyActive(io, active, { host: hostName(), topic: askedTopic });
    }
    const localRunId = await createHiveRun(sql, { topic });
    const boss = hiveQueue(
      new PgBoss({
        connectionString: settings.databaseUrl,
        application_name: 'fulcrum-hive-enqueue',
      })
    );
    await boss.start();
    try {
      await boss.createQueue(RESEARCH_RUN_JOB);
      const jobId = await boss.send(RESEARCH_RUN_JOB, { localRunId });
      if (jobId === null) {
        throw new Error('HIVE_ENQUEUE_DROPPED: the queue accepted no job');
      }
    } finally {
      await boss.stop({ graceful: false, timeout: 5_000 });
    }
    print(io, { host: hostName(), localRunId, status: 'queued' });
    return 0;
  } catch (error) {
    print(io, { error: 'enqueue_failed', host: hostName(), detail: message(error) });
    io.err(`holo hive: enqueue_failed: ${message(error)}`);
    return 1;
  } finally {
    await sql.end({ timeout: 5 });
  }
}

async function hostWait(localRunId: string, within: number, io: RunIo): Promise<number> {
  const settings = readHiveSettings();
  const { createSql } = await import('../../db/client.ts');
  const sql = createSql(settings.databaseUrl);
  try {
    const deadline = Date.now() + within * 1_000;
    let state = await readRunState(sql, localRunId);
    if (state === null) {
      print(io, { error: 'run_not_found', host: hostName(), localRunId });
      io.err(`holo hive: run_not_found: no run ${localRunId} on ${hostName()}`);
      return 1;
    }
    while (!isTerminal(state.status) && Date.now() < deadline) {
      await sleep(Math.max(0, Math.min(POLL_MS, deadline - Date.now())));
      const next = await readRunState(sql, localRunId);
      if (next === null) break;
      state = next;
    }

    if (state.status === 'failed') {
      const role = await readFailedStageRole(sql, localRunId).catch(() => null);
      print(io, {
        host: hostName(),
        localRunId,
        status: 'failed',
        error: state.errorCode ?? 'MISSION_RUNTIME_FAILED',
        role,
      });
      return 1;
    }
    print(io, {
      host: hostName(),
      localRunId,
      status: state.status,
      deliveryId: state.deliveryId,
    });
    return 0;
  } finally {
    await sql.end({ timeout: 5 });
  }
}

// ── the operator side ───────────────────────────────────────────────────────

/** The host's answer as an object, or null when it was not JSON. */
function answerObject(answer: HiveHostCallAnswer): Record<string, unknown> | null {
  if (answer.kind !== 'answered') return null;
  try {
    const parsed = JSON.parse(answer.stdout) as unknown;
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return null;
    return parsed as Record<string, unknown>;
  } catch {
    return null;
  }
}

async function enqueueOnHost(
  topic: string,
  call: HiveHostCall,
  io: RunIo
): Promise<Record<string, unknown> | number> {
  const answer = await call(['run', '--enqueue', '--json'], {
    stdin: JSON.stringify({ topic }),
    timeoutS: ENQUEUE_TIMEOUT_S,
  });
  if (answer.kind === 'failed') return answer.exitCode;
  const asked = answerObject(answer);
  if (answer.exitCode !== 0 || asked === null) {
    // The host's own refusal is the answer: its object on stdout and its one line
    // on stderr, relayed as they are so nothing it said about why no run started is
    // lost between the machines. The success path below prints its own object.
    if (answer.stdout !== '') io.out(answer.stdout);
    if (answer.stderr !== '') io.err(answer.stderr.trimEnd());
    return answer.exitCode === 0 ? 1 : answer.exitCode;
  }
  if (typeof asked.localRunId !== 'string' || asked.localRunId === '') {
    io.err('holo hive: enqueue_failed: the host answered no localRunId');
    return 1;
  }
  return asked;
}

/**
 * One bounded wait on the host, with the operator's own host name on the answer.
 *
 * A `failed` run is printed with its error and role and exits 1; anything else the
 * run reports is printed and exits 0 unless the host call itself failed.
 */
async function waitOnHost(
  localRunId: string,
  withinSeconds: number,
  host: string,
  call: HiveHostCall,
  io: RunIo
): Promise<number> {
  const answer = await call(
    ['run', '--wait', localRunId, '--within', String(withinSeconds), '--json'],
    {
      timeoutS: withinSeconds + 60,
    }
  );
  if (answer.kind === 'failed') return answer.exitCode;

  const told = answerObject(answer);
  if (told === null) {
    // Not an object this side reads: relay the host's own bytes and code, object
    // and line both, rather than leaving the operator with an empty stdout.
    if (answer.stdout !== '') io.out(answer.stdout);
    if (answer.stderr !== '') io.err(answer.stderr.trimEnd());
    return answer.exitCode === 0 ? 1 : answer.exitCode;
  }
  if (told.error === 'run_not_found') {
    print(io, { error: 'run_not_found', host, localRunId });
    io.err(`holo hive: run_not_found: no run ${localRunId} on ${host}`);
    return 1;
  }
  if (told.status === 'failed') {
    const error = typeof told.error === 'string' ? told.error : 'MISSION_RUNTIME_FAILED';
    const role = typeof told.role === 'string' ? told.role : null;
    print(io, { host, localRunId, status: 'failed', error, role });
    io.err(`holo hive: ${error}: run ${localRunId} on ${host} failed. The run stopped.`);
    return 1;
  }
  print(io, {
    host,
    localRunId,
    status: told.status ?? 'unknown',
    deliveryId: told.deliveryId ?? null,
  });
  return answer.exitCode;
}

/**
 * The operator side of `holo hive run`.
 *
 * Plain `holo hive run '<topic>'` enqueues in one short call, prints the started
 * line at once, and then waits with short calls until the run ends or 25 minutes
 * pass. `--enqueue` stops after the first call; `--wait` makes exactly one bounded
 * wait. Every host call goes through `call`, and a call the dispatcher already
 * reported returns its exit code untouched.
 */
export async function operator(
  argv: readonly string[],
  call: HiveHostCall,
  io: RunIo = consoleIo()
): Promise<number> {
  const invocation = parseInvocation(argv);
  const host = operatorHost();
  if (host === '') {
    print(io, { error: 'host_not_set', setting: 'HOLO_HIVE_HOST' });
    io.err(
      "holo hive: host_not_set: HOLO_HIVE_HOST is not set, so no machine was contacted. Set it to the name of the hive's host as hc machine ls lists it, or to local on the host itself."
    );
    return 2;
  }

  if (invocation.mode === 'topic' && invocation.topic === '') {
    return usage(io, 'a topic is required');
  }
  if (invocation.mode === 'enqueue' && invocation.topic === '') {
    return usage(io, 'a topic is required');
  }
  if (invocation.mode === 'wait') {
    if (!UUID_PATTERN.test(invocation.localRunId)) {
      return usage(io, '--wait needs a run id');
    }
    if (
      invocation.within !== null &&
      (!Number.isInteger(invocation.within) || invocation.within < 1 || invocation.within > 300)
    ) {
      return usage(io, '--within is 1 to 300 seconds');
    }
  }

  if (invocation.mode === 'wait') {
    return waitOnHost(invocation.localRunId, invocation.within ?? WAIT_WINDOW_S, host, call, io);
  }

  const asked = await enqueueOnHost(invocation.topic, call, io);
  if (typeof asked === 'number') return asked;
  const localRunId = String(asked.localRunId);

  if (invocation.mode === 'enqueue') {
    print(io, { host, localRunId, status: 'queued' });
    return 0;
  }

  io.err(
    `holo hive: run ${localRunId} started on ${host}; waiting for it to finish (Ctrl-C stops the waiting, not the run)`
  );

  const endsAt = Date.now() + WAIT_BUDGET_MS;
  while (Date.now() < endsAt) {
    const answer = await call(
      ['run', '--wait', localRunId, '--within', String(WAIT_WINDOW_S), '--json'],
      { timeoutS: WAIT_CALL_TIMEOUT_S }
    );
    if (answer.kind === 'failed') return answer.exitCode;

    const told = answerObject(answer);
    if (told === null) {
      if (answer.stderr !== '') io.err(answer.stderr.trimEnd());
      return answer.exitCode === 0 ? 1 : answer.exitCode;
    }
    if (told.error === 'run_not_found') {
      print(io, { error: 'run_not_found', host, localRunId });
      io.err(`holo hive: run_not_found: no run ${localRunId} on ${host}`);
      return 1;
    }
    if (told.status === 'failed') {
      const error = typeof told.error === 'string' ? told.error : 'MISSION_RUNTIME_FAILED';
      const role = typeof told.role === 'string' ? told.role : null;
      print(io, { host, localRunId, status: 'failed', error, role });
      io.err(`holo hive: ${error}: run ${localRunId} on ${host} failed. The run stopped.`);
      return 1;
    }
    if (told.status === 'finished') {
      print(io, { host, localRunId, status: 'finished', deliveryId: told.deliveryId ?? null });
      return 0;
    }
  }

  print(io, { error: 'wait_timed_out', host, localRunId });
  io.err(
    `holo hive: wait_timed_out: run ${localRunId} is still going on ${host} after 25 minutes; it keeps running. Wait again with: holo hive run --wait ${localRunId}`
  );
  return 1;
}
