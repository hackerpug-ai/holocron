/**
 * HIVE-007 — the one way any `holo hive` verb reaches its host.
 *
 * Every host-side program runs as exactly one form, with `hc` found on the PATH
 * and never an absolute path:
 *
 *   hc exec --json --on <host> --timeout <N> --env HOLO_HIVE_HOST=local \
 *     --env HOLO_HIVE_HOST_NAME=<host> --env HOLO_HIVE_HOME=<home> [-i] \
 *     -- <home>/current/bin/holo hive <argv…>
 *
 * The program is spawned from an argv array with no local shell, so no value an
 * operator typed reaches a shell on either machine; free text (a run's topic)
 * travels as JSON on stdin, which is why `-i` is added only when there is stdin.
 * `--on` makes `hc`'s working directory the host account's home, so a `~/x` home
 * becomes `x` in the program's path.
 *
 * `hc --json` answers one of two shapes:
 *
 *   {"code":<exit>,"stdout":"<base64>","stderr":"<base64>","timed_out":false}
 *   {"error":{"kind":"machine_unknown"|"unavailable"|"needs_update"|"spawn_failed",…}}
 *
 * The first is the program's own answer: its bytes and its exit code are relayed
 * as they are, except that a program that never ran (127) is `hive_not_installed`
 * and a call Herdr ended (`timed_out`) is `host_unreachable`. The second is
 * Herdr's own refusal: `machine_unknown`, `unavailable` and `needs_update` are
 * `host_unreachable` with that `why`, and `spawn_failed` is `hive_not_installed`.
 * Herdr's own message and hint are never printed — only the table's object and
 * its one line.
 *
 * `status` and `deliveries` are read verbs: they get `--timeout 20` and a 30 s
 * wall clock, so a silent host can never read as an idle hive. Any other verb
 * takes the `timeoutS` its own side passes.
 */
import { spawn } from 'node:child_process';

import { type HiveIo, type HiveVerb, refuse } from './hive.ts';

/** The Herdr client, always from the PATH. */
const HC = 'hc';
/** Herdr's own ceiling for one call. */
const HERDR_MAX_TIMEOUT_S = 600;
/** The read verbs' Herdr timeout, as the failure table's sentence states it. */
const READ_TIMEOUT_S = 20;
/** The read verbs' wall clock: the answer must be here before this. */
const READ_WALL_CLOCK_MS = 30_000;
/** A single relayed call for a verb with no operator side. */
const DEFAULT_TIMEOUT_S = 60;
/** A long call still gets this much more than its own budget before it is lost. */
const WALL_CLOCK_SLACK_MS = 60_000;

/** What the host program answered: its own bytes and its own exit code. */
export interface HiveAnswer {
  readonly kind: 'answered';
  readonly exitCode: number;
  readonly stdout: string;
  readonly stderr: string;
}

/** A call that produced no program answer; the table's failure was already printed. */
export interface HiveRefusal {
  readonly kind: 'failed';
  readonly exitCode: number;
}

export type HiveCallResult = HiveAnswer | HiveRefusal;

/** One host call: an argv for the host's `holo hive`, and optionally stdin and a budget. */
export type HiveCall = (
  argv: readonly string[],
  options?: { readonly stdin?: string; readonly timeoutS?: number }
) => Promise<HiveCallResult>;

export interface HiveHost {
  readonly call: HiveCall;
}

export interface HostCallOptions {
  /** The machine as the operator typed it. */
  readonly host: string;
  /** The hive's home on that machine, as `HOLO_HIVE_HOME` named it. */
  readonly home: string;
  /** Where the table's object and line go when a call fails. */
  readonly io: HiveIo;
  /** The verb being run, so a failure is reported in that verb's words. */
  readonly verb: HiveVerb;
}

interface HcAnswer {
  readonly status: number;
  readonly stdout: string;
  readonly stderr: string;
  readonly timedOut: boolean;
  /** `ENOENT` when `hc` is not on the PATH; another code when it did not start. */
  readonly spawnCode: string | null;
}

function clampTimeoutS(timeoutS: number): number {
  if (!Number.isFinite(timeoutS) || timeoutS <= 0) return DEFAULT_TIMEOUT_S;
  return Math.min(Math.round(timeoutS), HERDR_MAX_TIMEOUT_S);
}

/** `~/x` becomes `x`: `hc --on` runs the program from the host account's home. */
function hostPath(home: string): string {
  return home.startsWith('~/') ? home.slice(2) : home;
}

/** The argv `hc` receives: one form, `hc` from the PATH, the program after `--`. */
function hcArgv(input: {
  host: string;
  home: string;
  timeoutS: number;
  argv: readonly string[];
  hasStdin: boolean;
}): string[] {
  return [
    'exec',
    '--json',
    '--on',
    input.host,
    '--timeout',
    String(input.timeoutS),
    '--env',
    'HOLO_HIVE_HOST=local',
    '--env',
    `HOLO_HIVE_HOST_NAME=${input.host}`,
    '--env',
    `HOLO_HIVE_HOME=${input.home}`,
    ...(input.hasStdin ? ['-i'] : []),
    '--',
    `${hostPath(input.home)}/current/bin/holo`,
    'hive',
    ...input.argv,
  ];
}

/** Runs `hc` once and collects its answer, killing it at the wall clock. */
function runHc(
  args: readonly string[],
  stdin: string | undefined,
  wallClockMs: number
): Promise<HcAnswer> {
  return new Promise((resolve) => {
    let stdout = '';
    let stderr = '';
    let timedOut = false;
    let spawnCode: string | null = null;

    const child = spawn(HC, [...args], { stdio: ['pipe', 'pipe', 'pipe'] });
    const timer = setTimeout(() => {
      timedOut = true;
      child.kill('SIGKILL');
    }, wallClockMs);

    child.stdout?.on('data', (chunk: Buffer | string) => {
      stdout += chunk.toString();
    });
    child.stderr?.on('data', (chunk: Buffer | string) => {
      stderr += chunk.toString();
    });
    child.on('error', (error: NodeJS.ErrnoException) => {
      spawnCode = error.code ?? 'spawn_failed';
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      resolve({ status: code ?? -1, stdout, stderr, timedOut, spawnCode });
    });

    child.stdin?.end(stdin ?? '');
  });
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function parseJson(text: string): unknown {
  const trimmed = text.trim();
  if (trimmed === '') return null;
  try {
    return JSON.parse(trimmed);
  } catch {
    return null;
  }
}

/** Herdr's own refusal kind, or null when the answer is the program's. */
function herdrErrorKind(parsed: unknown): string | null {
  const record = asRecord(parsed);
  if (record === null) return null;
  const error = asRecord(record.error);
  if (error === null) return null;
  const kind = error.kind;
  return typeof kind === 'string' ? kind : null;
}

interface ProgramAnswer {
  readonly code: number;
  readonly stdout: string;
  readonly stderr: string;
  readonly timedOut: boolean;
}

function programAnswer(parsed: unknown): ProgramAnswer | null {
  const record = asRecord(parsed);
  if (record === null) return null;
  const code = record.code;
  if (typeof code !== 'number') return null;
  return {
    code,
    stdout: typeof record.stdout === 'string' ? record.stdout : '',
    stderr: typeof record.stderr === 'string' ? record.stderr : '',
    timedOut: record.timed_out === true,
  };
}

/** The program's bytes, as Herdr carried them. */
function decode(base64: string): string {
  if (base64 === '') return '';
  return Buffer.from(base64, 'base64').toString('utf8');
}

/** Herdr's kind as the failure table's `why`, or `no_answer` for anything else. */
function whyOf(kind: string): string {
  if (kind === 'machine_unknown' || kind === 'unavailable' || kind === 'needs_update') return kind;
  return 'no_answer';
}

/**
 * Reads one `hc` answer as the table says: the program's own answer relayed, or
 * a named failure that has already been printed.
 */
function readAnswer(
  answer: HcAnswer,
  input: { host: string; home: string; io: HiveIo; verb: HiveVerb }
): HiveCallResult {
  const { host, home, io, verb } = input;

  if (answer.spawnCode === 'ENOENT') {
    return { kind: 'failed', exitCode: refuse(io, 'herdr_not_found') };
  }
  if (answer.timedOut) {
    return {
      kind: 'failed',
      exitCode: refuse(io, 'host_unreachable', { host, why: 'no_answer', verb }),
    };
  }

  // The program's own answer arrives on stdout as `{code, stdout, stderr, timed_out}`;
  // Herdr's own refusal arrives on stderr as `{error: {kind, message, hint}}`. Each is
  // looked for on both streams so a Herdr release that swaps them still reads right.
  const program = programAnswer(parseJson(answer.stdout));
  if (program !== null) {
    if (program.timedOut) {
      return {
        kind: 'failed',
        exitCode: refuse(io, 'host_unreachable', { host, why: 'no_answer', verb }),
      };
    }
    if (program.code === 127) {
      return { kind: 'failed', exitCode: refuse(io, 'hive_not_installed', { host, home }) };
    }
    return {
      kind: 'answered',
      exitCode: program.code,
      stdout: decode(program.stdout),
      stderr: decode(program.stderr),
    };
  }

  const kind = herdrErrorKind(parseJson(answer.stderr)) ?? herdrErrorKind(parseJson(answer.stdout));
  if (kind !== null) {
    if (kind === 'spawn_failed') {
      return { kind: 'failed', exitCode: refuse(io, 'hive_not_installed', { host, home }) };
    }
    return {
      kind: 'failed',
      exitCode: refuse(io, 'host_unreachable', { host, why: whyOf(kind), verb }),
    };
  }

  // Herdr answered nothing this transport can read. Its own exit code still says
  // which refusal it was; anything else is a machine that did not answer.
  const why =
    answer.status === 4 ? 'machine_unknown' : answer.status === 5 ? 'unavailable' : 'no_answer';
  return { kind: 'failed', exitCode: refuse(io, 'host_unreachable', { host, why, verb }) };
}

/**
 * The host call for one hive home: `call(argv, { stdin?, timeoutS })` runs one
 * `holo hive` on that machine and answers with its bytes and its exit code, or
 * with `{ kind: 'failed', exitCode }` after printing the table's failure.
 */
export function hostCall({ host, home, io, verb }: HostCallOptions): HiveHost {
  const readVerb = verb === 'status' || verb === 'deliveries';

  const call: HiveCall = async (argv, options = {}) => {
    const timeoutS = clampTimeoutS(
      options.timeoutS ?? (readVerb ? READ_TIMEOUT_S : DEFAULT_TIMEOUT_S)
    );
    const args = hcArgv({
      host,
      home,
      timeoutS,
      argv,
      hasStdin: options.stdin !== undefined,
    });
    const wallClockMs = readVerb
      ? READ_WALL_CLOCK_MS
      : (timeoutS + Math.floor(WALL_CLOCK_SLACK_MS / 1000)) * 1000;
    const answer = await runHc(args, options.stdin, wallClockMs);
    return readAnswer(answer, { host, home, io, verb });
  };

  return { call };
}
