/**
 * HIVE-007 — `holo hive`: one dispatcher, one failure table, one transport.
 *
 * The group has five verbs — `start`, `stop`, `status`, `deliveries`, `run` — and
 * every one of them checks the same things in the same order, so a machine is
 * never touched before the settings that name it are known to be good:
 *
 *   1. the verb and its flags          `usage`, exit 2
 *   2. `HOLO_HIVE_HOST`                `host_not_set` / `host_invalid`, exit 2
 *   3. `HOLO_HIVE_HOME`                `home_invalid`, exit 2
 *   4. the transport                   `herdr_not_found` / `host_unreachable` /
 *                                      `hive_not_installed`, and whatever the verb says
 *
 * `HOLO_HIVE_HOST` has NO default and no fallback: unset or empty names the
 * setting and contacts no machine. `local` acts on this machine in-process (that
 * is what the hive's own host uses, and what a test lane uses); any other value is
 * a Herdr machine name, and every host-side program runs there through exactly one
 * form — `hc exec --json --on <host> … -- <argv>` with `hc` from the PATH and no
 * local shell (see `hive-host.ts`).
 *
 * A verb's two sides live in its own module, loaded by name through a variable
 * path so a release that predates the verb answers `verb_unavailable` instead of
 * failing to load this file at all:
 *
 *   `status`, `deliveries` → `hive-read.ts`
 *   `start`, `stop`        → `hive-lifecycle.ts`  (HIVE-008)
 *   `run`                  → `hive-run.ts`        (HIVE-006)
 *
 * A module may export `host(argv, io)` (its host side, run in-process) and
 * `operator(argv, call, io)` (its operator side, which makes one or more calls).
 * With no `operator`, this dispatcher makes one call and relays the answer byte
 * for byte.
 *
 * Failure objects print on ONE line with `", "` and `": "` separators — the exact
 * bytes gate step 26 reads — and each has one stderr line, `holo hive: <code>:
 * <sentence>`. No error object or line holds a count, a `failed` key, a router or
 * model-server address, a port, a tailnet name or a key, and this file names no
 * machine.
 */
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, join } from 'node:path';

import { type HiveCall, hostCall } from './hive-host.ts';

/** Every machine name `hc machine ls` could list, plus the one local value. */
const HOST_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;
/** `~/` or `/`, then letters, digits, dots, dashes, underscores or slashes. */
const HOME_PATTERN = /^(~\/|\/)[A-Za-z0-9._/-]+$/;
/** The hive home when `HOLO_HIVE_HOME` is not set. */
const DEFAULT_HOME = '~/fulcrum';
/** The unit name the hive's own `start` installs for the default home. */
const DEFAULT_UNIT = 'fulcrum-hive.service';

/** `status` and `deliveries` read; Herdr ends them after this many seconds. */
const READ_TIMEOUT_S = 20;
/** A single relayed `start`, `stop` or `run` call; the verb's own side may pass less. */
const CALL_TIMEOUT_S = 60;

/** The verbs, in the order the failure table and the usage block list them. */
const VERBS = ['start', 'stop', 'status', 'deliveries', 'run'] as const;
export type HiveVerb = (typeof VERBS)[number];

/** The module each verb's two sides live in. Loaded by name; never imported statically. */
const VERB_MODULES: Record<HiveVerb, string> = {
  start: 'hive-lifecycle',
  stop: 'hive-lifecycle',
  status: 'hive-read',
  deliveries: 'hive-read',
  run: 'hive-run',
};

const USAGE_HEADLINE =
  'holo hive <start | stop | status [--json] | deliveries [--json] | run "<topic>" | --enqueue "<topic>" | --wait <localRunId>>';

const USAGE_LINES = [
  "holo hive — Fulcrum's hive on its own host",
  '',
  'Usage:',
  '  holo hive start',
  '  holo hive stop',
  '  holo hive status [--json]',
  '  holo hive deliveries [--json]',
  '  holo hive run "<topic>" | --enqueue "<topic>" | --wait <localRunId>',
  '',
  'Settings:',
  "  HOLO_HIVE_HOST   the hive host's Herdr machine name, or local on the host itself;",
  '                   no default, so an unset one answers host_not_set',
  "  HOLO_HIVE_HOME   the hive's home on that host (default ~/fulcrum)",
];

/** A failure from the table: its code, its exit status, its object and its sentence. */
export type HiveFailureCode =
  | 'usage'
  | 'host_not_set'
  | 'host_invalid'
  | 'home_invalid'
  | 'herdr_not_found'
  | 'host_unreachable'
  | 'hive_not_installed'
  | 'hive_database_unavailable'
  | 'hive_answer_unreadable'
  | 'hive_unit_unreadable'
  | 'hive_not_running'
  | 'verb_unavailable';

/** What a failure object may carry besides `error`. Only the table's keys are used. */
export interface HiveFailureFields {
  readonly host?: string;
  readonly home?: string;
  readonly why?: string;
  readonly verb?: string;
  /** The systemd user unit whose state could not be read. */
  readonly unit?: string;
}

const EXIT_CODES: Record<HiveFailureCode, number> = {
  usage: 2,
  host_not_set: 2,
  host_invalid: 2,
  home_invalid: 2,
  herdr_not_found: 2,
  host_unreachable: 3,
  hive_not_installed: 1,
  hive_database_unavailable: 1,
  hive_answer_unreadable: 1,
  hive_unit_unreadable: 1,
  hive_not_running: 1,
  verb_unavailable: 1,
};

/**
 * Everything a verb's two sides write, and the two facts they need: the machine
 * the operator typed (`HOLO_HIVE_HOST_NAME` on the host side, so every output
 * names the machine as it was typed) and the hive's home there.
 */
export interface HiveIo {
  /** What the caller sent on stdin; empty when nothing was piped in. */
  readonly stdin: string;
  /** The machine as the operator named it. */
  readonly host: string;
  /** The hive's home, as `HOLO_HIVE_HOME` named it or its default. */
  readonly home: string;
  stdout(text: string): void;
  stderr(text: string): void;
}

/**
 * The other shape a verb module may speak. HIVE-006's `hive-run.ts` writes with
 * `out`/`err` and reads stdin with `readStdin` — its own console form ends a line
 * the caller did not end — so a module brought in by name must never be handed a
 * stream the caller does not have.
 */
export interface VerbStreams {
  /** One line to stdout, ended if the caller did not end it. */
  out(text: string): void;
  /** One line to stderr, by the same rule. */
  err(text: string): void;
  /** Everything the caller piped in, read once. */
  readStdin(): Promise<string>;
}

/** What a verb module is handed: this dispatcher's own fields, and both stream shapes. */
export type VerbIo = HiveIo & VerbStreams;

/** A verb module's two optional entry points; see the header. */
export interface VerbModule {
  host?(argv: readonly string[], io: VerbIo): Promise<number>;
  operator?(argv: readonly string[], call: HiveCall, io: VerbIo): Promise<number>;
}

/** One `KEY=value` line of a `hive.env`-style file, or null for a line that names nothing. */
export function readAssignment(line: string): [string, string] | null {
  const trimmed = line.trim();
  const body = trimmed.startsWith('export ') ? trimmed.slice('export '.length).trim() : trimmed;
  const at = body.indexOf('=');
  if (at <= 0) return null;
  const name = body.slice(0, at).trim();
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(name)) return null;
  return [name, body.slice(at + 1).trim()];
}

/** `~/x` becomes `<home>/x`; an absolute path is left alone. */
export function expandHome(home: string): string {
  return home.startsWith('~/') ? join(homedir(), home.slice(2)) : home;
}

/**
 * The systemd user unit for a hive home: `fulcrum-hive.service` for the default
 * home, `fulcrum-hive.<name>.service` for `~/fulcrum-it/<name>`, and the same
 * `.service`-per-home rule for any other home.
 */
export function hiveUnitName(home: string): string {
  const expanded = expandHome(home);
  if (expanded === join(homedir(), 'fulcrum')) return DEFAULT_UNIT;
  return `fulcrum-hive.${basename(expanded)}.service`;
}

/** What `systemctl --user` says about a hive home's unit. */
export interface HiveUnit {
  /** The unit's name, from the home. */
  readonly name: string;
  /** True only when `systemctl --user is-enabled` printed `enabled`. */
  readonly enabled: boolean;
  /** `MainPID` while the unit is enabled; 0 when it is enabled and not running. */
  readonly mainPid: number;
}

/**
 * What `systemctl --user is-enabled` answered, or that it could not be asked at all.
 *
 * `answered` carries the unit's state; `unreadable` carries only the unit's name,
 * because nothing about its state is known.
 */
export type HiveUnitAnswer =
  | { readonly kind: 'answered'; readonly unit: HiveUnit }
  | { readonly kind: 'unreadable'; readonly name: string };

/**
 * Asks the user manager whether a hive home's unit is enabled, and says whether the
 * question was heard at all.
 *
 * `is-enabled` prints a state word on stdout for every question systemd can hear —
 * `enabled`, `disabled`, `not-found`, `masked`, `static` — and prints nothing when it
 * cannot be asked: no `systemctl` on the machine (a spawn error), or a user manager
 * that is not there (`Failed to connect to bus`). The exit status cannot tell those
 * apart: a genuinely `disabled` unit exits 1, and so does an unreachable manager. The
 * stdout is therefore the discriminator, and an empty one is `unreadable` — never
 * `disabled`, and never a state invented for a hive nobody could ask about.
 */
export function readUnitAnswer(home: string): HiveUnitAnswer {
  const name = hiveUnitName(home);
  const enabled = spawnSync('systemctl', ['--user', 'is-enabled', name], { encoding: 'utf8' });
  const state = (enabled.stdout ?? '').trim();
  if (enabled.error !== undefined || state === '') return { kind: 'unreadable', name };
  if (state !== 'enabled') return { kind: 'answered', unit: { name, enabled: false, mainPid: 0 } };
  const shown = spawnSync('systemctl', ['--user', 'show', '-p', 'MainPID', '--value', name], {
    encoding: 'utf8',
  });
  const pid = Number((shown.stdout ?? '').trim());
  return {
    kind: 'answered',
    unit: { name, enabled: true, mainPid: Number.isInteger(pid) && pid > 0 ? pid : 0 },
  };
}

/**
 * The unit, or the refusal that answers when the manager could not be asked.
 *
 * The caller decides what an unreadable unit means for its own verb; every such
 * caller refuses `hive_unit_unreadable` with the same object and the same sentence,
 * so that answer is decided once, here.
 */
export function unitOrRefusal(io: HiveIo): HiveUnit | number {
  const answer = readUnitAnswer(io.home);
  if (answer.kind === 'unreadable') {
    return refuse(io, 'hive_unit_unreadable', { host: io.host, unit: answer.name });
  }
  return answer.unit;
}

/**
 * Reads the unit's own state, answering `enabled: false` when the manager could not be
 * asked. That is the shape its callers already read, and `not installed` and
 * `disabled` — the states a machine without `systemctl` (the operator's Mac) and a
 * stopped hive both present — keep reading the same way.
 *
 * A caller that must not treat "could not be asked" as "stopped" asks
 * `readUnitAnswer()` instead; `status` and `run` do.
 */
export function readUnit(home: string): HiveUnit {
  const answer = readUnitAnswer(home);
  return answer.kind === 'answered'
    ? answer.unit
    : { name: answer.name, enabled: false, mainPid: 0 };
}

/** The failure's object, in the table's key order; never a count and never a `failed` key. */
function failureObject(code: HiveFailureCode, fields: HiveFailureFields): Record<string, string> {
  const host = fields.host ?? '';
  switch (code) {
    case 'host_not_set':
      return { error: code, setting: 'HOLO_HIVE_HOST' };
    case 'host_invalid':
      return { error: code, setting: 'HOLO_HIVE_HOST' };
    case 'home_invalid':
      return { error: code, setting: 'HOLO_HIVE_HOME' };
    case 'herdr_not_found':
    case 'usage':
      return { error: code };
    case 'host_unreachable':
      return { error: code, host, why: fields.why ?? 'no_answer' };
    case 'hive_not_installed':
      return { error: code, host, home: fields.home ?? '' };
    case 'hive_database_unavailable':
    case 'hive_answer_unreadable':
    case 'hive_not_running':
      return { error: code, host };
    case 'hive_unit_unreadable':
      return { error: code, host, unit: fields.unit ?? '' };
    case 'verb_unavailable':
      return { error: code, host, verb: fields.verb ?? '' };
  }
}

/** The one sentence a failure is reported with, after `holo hive: <code>: `. */
function failureSentence(code: HiveFailureCode, fields: HiveFailureFields): string {
  const host = fields.host ?? '';
  const verb = fields.verb ?? '';
  switch (code) {
    case 'host_not_set':
      return (
        "HOLO_HIVE_HOST is not set, so no machine was contacted. Set it to the name of the hive's " +
        'host as hc machine ls lists it, or to local on the host itself.'
      );
    case 'host_invalid':
      return 'HOLO_HIVE_HOST is not a machine name hc machine ls could list, so no machine was contacted.';
    case 'home_invalid':
      return (
        'HOLO_HIVE_HOME must be ~/ or / followed by letters, digits, dots, dashes, underscores or ' +
        'slashes, so no machine was contacted.'
      );
    case 'herdr_not_found':
      return "the hc command was not found on this machine, so no machine was contacted. Put Herdr's hc on PATH.";
    case 'host_unreachable': {
      if (fields.why === 'machine_unknown') {
        return `Herdr knows no machine named ${host}, so no counts are shown. List the machines it knows with: hc machine ls`;
      }
      if (verb === 'status' || verb === 'deliveries') {
        return `${host} did not answer through Herdr within 20 s, so no counts are shown. Check it with: hc machine ls`;
      }
      return (
        `${host} did not answer through Herdr, so this command cannot say what happened there. ` +
        'Once it answers, read the hive with holo hive status --json'
      );
    }
    case 'hive_not_installed':
      return `no hive release is installed at ${fields.home ?? ''} on ${host}. Ship one with scripts/hive-release.sh.`;
    case 'hive_database_unavailable':
      return `the hive's database on ${host} did not answer, so no counts are shown.`;
    case 'hive_answer_unreadable':
      return (
        `${host} answered, but not with what this holo reads, so no counts are shown. ` +
        'Ship this release to it with scripts/hive-release.sh.'
      );
    case 'hive_unit_unreadable': {
      const unit = fields.unit ?? '';
      return (
        `the systemd user manager on ${host} could not say whether ${unit} is enabled, ` +
        `so the hive's state is unknown and no counts are shown. ` +
        `Check it there with: systemctl --user is-enabled ${unit}`
      );
    }
    case 'hive_not_running':
      return `the hive on ${host} is stopped, so the run was not started. Start it with: holo hive start`;
    case 'verb_unavailable':
      return (
        `the hive release on ${host} does not have holo hive ${verb} yet. ` +
        'Ship a newer release with scripts/hive-release.sh.'
      );
    case 'usage':
      return USAGE_HEADLINE;
  }
}

/** One line, `", "` between entries and `": "` after each key — gate step 26's bytes. */
export function singleLine(object: Record<string, string>): string {
  const entries = Object.entries(object).map(
    ([key, value]) => `${JSON.stringify(key)}: ${JSON.stringify(value)}`
  );
  return `{${entries.join(', ')}}`;
}

/**
 * Prints a failure from the table — its object on stdout, its one line on stderr —
 * and returns the exit status the group ends on. Nothing else is printed.
 */
export function refuse(io: HiveIo, code: HiveFailureCode, fields: HiveFailureFields = {}): number {
  io.stdout(`${singleLine(failureObject(code, fields))}\n`);
  io.stderr(`holo hive: ${code}: ${failureSentence(code, fields)}\n`);
  return EXIT_CODES[code];
}

/** `usage`: the object, then the one line, then the usage block the operator needs. */
function refuseUsage(io: HiveIo): number {
  io.stdout(`${singleLine({ error: 'usage' })}\n`);
  io.stderr(`holo hive: usage: ${USAGE_HEADLINE}\n${USAGE_LINES.join('\n')}\n`);
  return EXIT_CODES.usage;
}

/** Reads stdin once: the topic of a `run`, and nothing else. A terminal has none. */
function readStdin(): string {
  try {
    if (process.stdin.isTTY === true) return '';
    return readFileSync(0, 'utf8');
  } catch {
    return '';
  }
}

/**
 * This process's own io, in both shapes a verb module may speak: `stdout`/`stderr`
 * (the read verbs) and `out`/`err` (HIVE-006's `run`). One object answers both, so
 * a module loaded by name never sees a stream this caller does not have. `stdin` is
 * read once, lazily, and only when a module asks for it.
 */
function processIo(): VerbIo {
  let stdin: string | null = null;
  const stdinText = (): string => {
    if (stdin === null) stdin = readStdin();
    return stdin;
  };
  return {
    get stdin() {
      return stdinText();
    },
    get host() {
      const named = process.env.HOLO_HIVE_HOST_NAME ?? '';
      if (named !== '') return named;
      const typed = process.env.HOLO_HIVE_HOST ?? '';
      return typed === '' ? 'local' : typed;
    },
    get home() {
      return process.env.HOLO_HIVE_HOME ?? DEFAULT_HOME;
    },
    stdout: (text) => {
      process.stdout.write(text);
    },
    stderr: (text) => {
      process.stderr.write(text);
    },
    out: (text) => {
      process.stdout.write(text.endsWith('\n') ? text : `${text}\n`);
    },
    err: (text) => {
      process.stderr.write(text.endsWith('\n') ? text : `${text}\n`);
    },
    readStdin: async () => stdinText(),
  };
}

function isVerb(value: string): value is HiveVerb {
  return (VERBS as readonly string[]).includes(value);
}

interface ParsedCommand {
  readonly verb: HiveVerb;
  /** The verb's own argv, verb first: `['status', '--json']`. */
  readonly argv: readonly string[];
}

/** The flags each verb accepts here; `run` owns its grammar in `hive-run.ts`. */
function flagsAllowed(verb: HiveVerb, rest: readonly string[]): boolean {
  if (verb === 'run') return true;
  if (verb === 'start' || verb === 'stop') return rest.length === 0;
  return rest.length === 0 || (rest.length === 1 && rest[0] === '--json');
}

function parseCommand(argv: readonly string[]): ParsedCommand | null {
  const head = argv[0];
  if (head === undefined || !isVerb(head)) return null;
  if (!flagsAllowed(head, argv.slice(1))) return null;
  return { verb: head, argv };
}

async function loadVerbModule(verb: HiveVerb): Promise<VerbModule | null> {
  // A variable path on purpose: the module is on the release, not in this file,
  // so a release that predates a verb answers `verb_unavailable` rather than
  // breaking the whole group.
  const specifier = `${new URL('./', import.meta.url).href}${VERB_MODULES[verb]}.ts`;
  try {
    return (await import(specifier)) as VerbModule;
  } catch (error) {
    if (isModuleMissing(error)) return null;
    throw error;
  }
}

function isModuleMissing(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) return false;
  const code = (error as { code?: unknown }).code;
  return code === 'ERR_MODULE_NOT_FOUND' || code === 'MODULE_NOT_FOUND';
}

/** Runs one verb on this machine, in-process: `local`, or the hive's own host. */
async function runHere(command: ParsedCommand, io: VerbIo): Promise<number> {
  if (command.verb === 'run' && !command.argv.includes('--wait')) {
    // A run needs a hive that is known to be running, and it is decided here:
    // before any module is loaded, and before anything is recorded. A unit whose
    // state could not be read is named as such — refusing `hive_not_running` there
    // would tell a person to start a hive that may already be running.
    const unit = unitOrRefusal(io);
    if (typeof unit === 'number') return unit;
    if (!unit.enabled) {
      return refuse(io, 'hive_not_running', { host: io.host });
    }
  }
  const module = await loadVerbModule(command.verb);
  if (module?.host === undefined) {
    return refuse(io, 'verb_unavailable', { host: io.host, verb: command.verb });
  }
  return module.host(command.argv, io);
}

interface Relay {
  readonly argv: readonly string[];
  readonly stdin?: string;
  readonly timeoutS: number;
}

/**
 * What to run on the host when this machine has no operator side for the verb:
 * the verb and its flags, with any free text moved to stdin. A `run` topic is
 * never part of a command line, on either machine.
 */
function relayOf(verb: HiveVerb, argv: readonly string[]): Relay {
  const timeoutS = verb === 'status' || verb === 'deliveries' ? READ_TIMEOUT_S : CALL_TIMEOUT_S;
  if (verb !== 'run' || argv.includes('--wait')) return { argv, timeoutS };

  const flags: string[] = [];
  let topic: string | null = null;
  for (const token of argv.slice(1)) {
    if (token.startsWith('-')) {
      flags.push(token);
      continue;
    }
    if (topic === null) topic = token;
    else flags.push(token);
  }
  return {
    argv: [verb, ...flags],
    stdin: topic === null ? undefined : JSON.stringify({ topic }),
    timeoutS,
  };
}

/** Runs one verb against the machine `HOLO_HIVE_HOST` named, through Herdr. */
async function runThroughHerdr(command: ParsedCommand, io: VerbIo, host: string): Promise<number> {
  const { call } = hostCall({ host, home: io.home, io, verb: command.verb });
  const module = await loadVerbModule(command.verb);

  if (typeof module?.operator === 'function') {
    return module.operator(command.argv, call, io);
  }

  // No operator side on this machine: one call, relayed exactly. The host's own
  // dispatcher answers `verb_unavailable` for a verb its release lacks.
  const relay = relayOf(command.verb, command.argv);
  const answer = await call(relay.argv, { stdin: relay.stdin, timeoutS: relay.timeoutS });
  if (answer.kind === 'failed') return answer.exitCode;
  io.stdout(answer.stdout);
  if (answer.stderr !== '') io.stderr(answer.stderr);
  return answer.exitCode;
}

/**
 * Runs `holo hive …`. `argv` is everything after the `hive` token. Returns the
 * process exit code; it never calls `process.exit` itself.
 */
export async function runHive(argv: readonly string[]): Promise<number> {
  const io = processIo();

  if (argv[0] === 'help' || argv[0] === '--help' || argv[0] === '-h') {
    io.stdout(`${USAGE_LINES.join('\n')}\n`);
    return 0;
  }

  // 1. the verb and its flags
  const command = parseCommand(argv);
  if (command === null) return refuseUsage(io);

  // 2. the host: no default, and an invalid value is never echoed
  const host = process.env.HOLO_HIVE_HOST ?? '';
  if (host === '') return refuse(io, 'host_not_set');
  if (host !== 'local' && !HOST_PATTERN.test(host)) return refuse(io, 'host_invalid');

  // 3. the home
  const home = process.env.HOLO_HIVE_HOME ?? '';
  if (home !== '' && !HOME_PATTERN.test(home)) return refuse(io, 'home_invalid');

  // 4. the transport
  return host === 'local' ? runHere(command, io) : runThroughHerdr(command, io, host);
}
