/**
 * HIVE-008 — the host side of `holo hive start` and `holo hive stop`.
 *
 * This module runs ON the hive's host, inside the release the hive itself runs
 * from, and it is loaded there by name: HIVE-007's `hive.ts` maps `start` and
 * `stop` to `hive-lifecycle.ts` and calls the exported `host(argv, io)`
 * in-process. It exports no `operator`, because each verb's operator side is one
 * plain host call the dispatcher already makes (`call(argv, { timeoutS })`) and
 * relays byte for byte.
 *
 *   start   the release is there → the home's own settings → pending survivor
 *           migrations → the router's three roles → render the per-home systemd
 *           USER unit → `daemon-reload` → `enable --now` → a `MainPID`
 *   stop    `disable --now` on the home's own unit, and the file stays
 *
 * Four sentences, and nothing else, on the way out:
 *
 *   started hive on <host> (pid <pid>, version <version>)
 *   hive already running on <host> (pid <pid>, version <version>); nothing changed
 *   stopped hive on <host>; the unit is disabled until holo hive start
 *   hive already stopped on <host>; nothing changed
 *
 * `<host>` is the machine the OPERATOR typed, which HIVE-007's transport passes as
 * `HOLO_HIVE_HOST_NAME`; it is never this process's own `HOLO_HIVE_HOST`, which is
 * `local` on the host. `<version>` is the release `<home>/current` names.
 *
 * `stopped` and `down` are different states and this module keeps them apart:
 * `stopped` is a unit that is disabled or was never installed (a stop holds until
 * `start`), `down` is an enabled unit with no process (a crash inside
 * `RestartSec`, or a restart systemd gave up on), and `start` restarts it.
 *
 * A refusal keeps the group's shape — one single-line object on stdout and one
 * `holo hive: <code>: <sentence>` line on stderr — and its own codes pass as they
 * are:
 *
 *   hive_not_installed · hive_database_unavailable   the release, or the home's
 *                                                   database, is not there
 *   FULCRUM_ROUTER_NOT_RUNNING · FULCRUM_ROUTER_NOT_FLEET ·
 *   FULCRUM_MODEL_GROUP_MISSING                      the router, by name, with
 *                                                    `The hive was not started.`
 *   hive_unavailable                                 this machine could not do
 *                                                    its part (migrations,
 *                                                    `bun`, the user manager)
 *   hive_not_running                                 no pid appeared within 15 s
 *
 * Nothing here names a machine, a port, a model or a key, and nothing here reads
 * the archive: `start` and `stop` need no archive setting, no archive key and no
 * deploy. The router's own unit, the database container and every other unit are
 * never touched — only the home's own unit, by the name `hiveUnitName()` gives it.
 */
import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, readlinkSync, realpathSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, join } from 'node:path';

import { checkHiveRoles, FleetRouterError, type HiveRoles } from '../../hive/fleet-router.ts';
import {
  expandHome,
  type HiveIo,
  hiveUnitName,
  readAssignment,
  readUnit,
  refuse,
  singleLine,
} from './hive.ts';

/** The unit template this module renders, shipped with the release beside it. */
const TEMPLATE = new URL('../../../deploy/systemd/fulcrum-hive.service', import.meta.url);

/** The hive's three roles, in the order a missing one is reported. */
const ROLES = ['divergent', 'convergent', 'embed'] as const;

/** `start` gives the unit this long to produce a `MainPID`, then it says so. */
const PID_DEADLINE_MS = 15_000;
/** How often that pid is re-read while the unit comes up. */
const PID_POLL_MS = 250;
/** Applying a survivor set to a fresh database is the slow part of a first start. */
const MIGRATE_TIMEOUT_MS = 10 * 60_000;
/** A release's own CLI may print a lot; this is its buffer, not its output. */
const MIGRATE_MAX_BUFFER = 32 * 1024 * 1024;

/** What a lifecycle verb reports, in `status`'s vocabulary. */
interface Lifecycle {
  readonly host: string;
  readonly state: 'stopped' | 'down' | 'idle';
  readonly pid: number | null;
  readonly version: string | null;
}

/** The home's own `hive.env`, read the way the hive process reads it. */
function readHiveEnv(expandedHome: string): Map<string, string> {
  const text = readFileSync(join(expandedHome, 'hive.env'), 'utf8');
  const entries = new Map<string, string>();
  for (const line of text.split('\n')) {
    const entry = readAssignment(line);
    if (entry !== null) entries.set(entry[0], entry[1]);
  }
  return entries;
}

/** True when `<home>/current/bin/holo` is readable: the hive's release is installed. */
function releaseInstalled(expandedHome: string): boolean {
  try {
    readFileSync(join(expandedHome, 'current', 'bin', 'holo'));
    return true;
  } catch {
    return false;
  }
}

/**
 * The release directory `<home>/current` points at, as a REAL path.
 *
 * The migrations runner judges a directory by comparing it with the one its own
 * module was loaded from, and a module loaded through `current` reports its
 * resolved path. Naming the release directory itself keeps the hive's survivor set
 * the one that judges, instead of the device's list.
 */
function releaseDirectory(expandedHome: string): string | null {
  try {
    return realpathSync(join(expandedHome, 'current'));
  } catch {
    return null;
  }
}

/** The release id `<home>/current` names, or null when it names none. */
function releaseVersion(expandedHome: string): string | null {
  try {
    return basename(readlinkSync(join(expandedHome, 'current')));
  } catch {
    return null;
  }
}

/** `systemctl --user ...`, with its own output kept for a named failure. */
function systemctl(args: readonly string[]): { status: number; stdout: string; stderr: string } {
  const run = spawnSync('systemctl', ['--user', ...args], { encoding: 'utf8' });
  return { status: run.status ?? -1, stdout: run.stdout ?? '', stderr: run.stderr ?? '' };
}

/** The absolute path of the host's `bun`, or null when its PATH has none. */
function bunPath(): string | null {
  const found = spawnSync('sh', ['-c', 'command -v bun'], { encoding: 'utf8' });
  const path = (found.stdout ?? '').trim();
  return found.status === 0 && path.startsWith('/') ? path : null;
}

/**
 * Applies pending survivor migrations to the home's database, with the release's
 * own CLI and the release's own migrations directory.
 *
 * `DATABASE_URL_OWNER` is dropped on purpose: it outranks `DATABASE_URL` in this
 * repository's resolver, and a value inherited from whatever shell called the verb
 * must never redirect a hive's migration onto another database.
 */
function migrate(expandedHome: string, releaseDir: string, databaseUrl: string): number {
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    DATABASE_URL: databaseUrl,
    HOLO_MIGRATIONS_DIR: join(releaseDir, 'packages/platform/src/hive/migrations'),
  };
  delete env.DATABASE_URL_OWNER;
  const run = spawnSync(join(releaseDir, 'bin', 'holo'), ['db:migrate', '--json'], {
    cwd: releaseDir,
    encoding: 'utf8',
    env,
    maxBuffer: MIGRATE_MAX_BUFFER,
    timeout: MIGRATE_TIMEOUT_MS,
  });
  return run.status ?? -1;
}

/** The unit's file: the shipped template with its three placeholders filled. */
function renderUnit(description: string, expandedHome: string, bun: string): string {
  const template = readFileSync(TEMPLATE, 'utf8');
  return template
    .split('@UNIT_DESC@')
    .join(description)
    .split('@HIVE_HOME@')
    .join(expandedHome)
    .split('@BUN@')
    .join(bun);
}

/** Where a home's unit file lives: the account's own `~/.config/systemd/user/<unit>`. */
function unitFile(home: string): string {
  return join(homedir(), '.config', 'systemd', 'user', hiveUnitName(home));
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

/** Polls the unit's `MainPID` for 15 s; 0 means the unit never produced one. */
async function waitForPid(home: string): Promise<number> {
  const unit = hiveUnitName(home);
  const deadline = Date.now() + PID_DEADLINE_MS;
  while (Date.now() < deadline) {
    const shown = systemctl(['show', '-p', 'MainPID', '--value', unit]);
    const pid = Number(shown.stdout.trim());
    if (Number.isInteger(pid) && pid > 0) return pid;
    await sleep(PID_POLL_MS);
  }
  return 0;
}

/** The lifecycle facts of a home, in `status`'s vocabulary (run counts are not these). */
function lifecycleOf(home: string, host: string): Lifecycle {
  const unit = readUnit(home);
  const version = releaseVersion(expandHome(home));
  if (!unit.enabled) return { host, state: 'stopped', pid: null, version };
  if (unit.mainPid === 0) return { host, state: 'down', pid: null, version };
  return { host, state: 'idle', pid: unit.mainPid, version };
}

/** One lifecycle answer, as `--json` prints it. */
function printLifecycle(io: HiveIo, lifecycle: Lifecycle): void {
  io.stdout(`${JSON.stringify(lifecycle)}\n`);
}

/**
 * A product code passed through untouched, with the one suffix `start` adds: the
 * router said no, so nothing was installed, enabled or started.
 */
function refuseRouter(io: HiveIo, code: string, sentence: string): number {
  io.stdout(`${singleLine({ error: code, host: io.host })}\n`);
  const line = sentence.endsWith('.') ? sentence : `${sentence}.`;
  io.stderr(`holo hive: ${code}: ${line} The hive was not started.\n`);
  return 1;
}

/** This host could not do its part; the sentence says which part, in plain words. */
function refuseUnavailable(io: HiveIo, sentence: string): number {
  io.stdout(`${singleLine({ error: 'hive_unavailable', host: io.host })}\n`);
  io.stderr(`holo hive: hive_unavailable: ${sentence}\n`);
  return 1;
}

/** No pid appeared in time: the hive is not running, whatever the unit says. */
function refuseNotRunning(io: HiveIo): number {
  io.stdout(`${singleLine({ error: 'hive_not_running', host: io.host })}\n`);
  io.stderr(
    `holo hive: hive_not_running: the hive on ${io.host} did not report a pid within 15 s, so it is not running.\n`
  );
  return 1;
}

type RolesAnswer = { readonly ok: true; readonly roles: HiveRoles } | { readonly ok: false };

/**
 * The hive's three roles, read through HIVE-010's `checkHiveRoles()`.
 *
 * A router that is not there, or is not the fleet's, is refused with its own
 * UPPER_SNAKE code; a router that answers but does not serve one of the three
 * roles is refused naming the first missing one, in the order divergent,
 * convergent, embed. Either way nothing is installed, enabled or started.
 */
async function readRoles(io: HiveIo): Promise<RolesAnswer> {
  let roles: HiveRoles;
  try {
    roles = await checkHiveRoles();
  } catch (error) {
    if (!(error instanceof FleetRouterError)) throw error;
    const prefix = `${error.code}: `;
    const sentence = error.message.startsWith(prefix)
      ? error.message.slice(prefix.length)
      : error.message;
    refuseRouter(io, error.code, sentence);
    return { ok: false };
  }

  for (const role of ROLES) {
    if (!roles[role]) {
      refuseRouter(
        io,
        'FULCRUM_MODEL_GROUP_MISSING',
        `the hive's router serves no '${role}' model group`
      );
      return { ok: false };
    }
  }
  return { ok: true, roles };
}

/** `start`: make the home's hive run under its unit, or say by name why it will not. */
async function start(io: HiveIo, asJson: boolean): Promise<number> {
  const expanded = expandHome(io.home);
  if (!releaseInstalled(expanded)) {
    return refuse(io, 'hive_not_installed', { host: io.host, home: io.home });
  }
  const version = releaseVersion(expanded);
  const unit = hiveUnitName(io.home);

  // The home's own settings are the ones this verb runs with: `start` migrates the
  // database the hive will use and asks the router the hive will call, so the file
  // the hive itself reads is read here first.
  let entries: Map<string, string>;
  try {
    entries = readHiveEnv(expanded);
  } catch {
    return refuse(io, 'hive_database_unavailable', { host: io.host });
  }
  const databaseUrl = (entries.get('DATABASE_URL') ?? '').trim();
  if (databaseUrl === '') return refuse(io, 'hive_database_unavailable', { host: io.host });
  for (const [name, value] of entries) {
    if (value !== '') process.env[name] = value;
  }

  const current = readUnit(io.home);

  // Already up: one sentence, nothing changed.
  if (current.enabled && current.mainPid > 0) {
    if (asJson) printLifecycle(io, { host: io.host, state: 'idle', pid: current.mainPid, version });
    else {
      io.stdout(
        `hive already running on ${io.host} (pid ${current.mainPid}, version ${version ?? 'unknown'}); nothing changed\n`
      );
    }
    return 0;
  }

  // `down`: the unit is enabled and owns no process, so it is restarted, not
  // installed again — its release was judged when it was enabled.
  if (current.enabled) {
    const restarted = systemctl(['restart', unit]);
    if (restarted.status !== 0) {
      return refuseUnavailable(
        io,
        `the user manager did not restart ${unit} on ${io.host} (exit ${restarted.status}), so the hive was not started.`
      );
    }
    const pid = await waitForPid(io.home);
    if (pid === 0) return refuseNotRunning(io);
    if (asJson) printLifecycle(io, { host: io.host, state: 'idle', pid, version });
    else io.stdout(`started hive on ${io.host} (pid ${pid}, version ${version ?? 'unknown'})\n`);
    return 0;
  }

  // Nothing is enabled: everything is checked and done before the unit is armed.
  const releaseDir = releaseDirectory(expanded);
  if (releaseDir === null) {
    return refuse(io, 'hive_not_installed', { host: io.host, home: io.home });
  }

  const migrated = migrate(expanded, releaseDir, databaseUrl);
  if (migrated !== 0) {
    return refuseUnavailable(
      io,
      `the hive's survivor migrations did not apply on ${io.host} (exit ${migrated}), so the hive was not started.`
    );
  }

  const roles = await readRoles(io);
  if (!roles.ok) return 1;

  const bun = bunPath();
  if (bun === null) {
    return refuseUnavailable(
      io,
      `no bun is on the PATH on ${io.host}, so the unit would name no program and the hive was not started.`
    );
  }

  const rendered = renderUnit(`Fulcrum hive (${expanded})`, expanded, bun);
  try {
    const path = unitFile(io.home);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, rendered, { encoding: 'utf8', mode: 0o644 });
  } catch {
    return refuseUnavailable(
      io,
      `the unit ${unit} was not written under the user manager's own directory on ${io.host}, so the hive was not started.`
    );
  }

  const reloaded = systemctl(['daemon-reload']);
  if (reloaded.status !== 0) {
    return refuseUnavailable(
      io,
      `the user manager did not reload its units on ${io.host} (exit ${reloaded.status}), so the hive was not started.`
    );
  }
  const enabled = systemctl(['enable', '--now', unit]);
  if (enabled.status !== 0) {
    return refuseUnavailable(
      io,
      `the user manager did not enable ${unit} on ${io.host} (exit ${enabled.status}), so the hive was not started.`
    );
  }

  const pid = await waitForPid(io.home);
  if (pid === 0) return refuseNotRunning(io);

  if (asJson) printLifecycle(io, { host: io.host, state: 'idle', pid, version });
  else io.stdout(`started hive on ${io.host} (pid ${pid}, version ${version ?? 'unknown'})\n`);
  return 0;
}

/** `stop`: disarm and stop the home's own unit, and keep its file for `start`. */
async function stop(io: HiveIo, asJson: boolean): Promise<number> {
  const unit = hiveUnitName(io.home);
  const current = readUnit(io.home);

  // Already stopped: nothing to disarm, nothing to stop, and no error.
  if (!current.enabled) {
    if (asJson) printLifecycle(io, lifecycleOf(io.home, io.host));
    else io.stdout(`hive already stopped on ${io.host}; nothing changed\n`);
    return 0;
  }

  // `disable --now` in one call is what makes a stop hold: it stops the process
  // and takes `Restart=always` out of the unit in the same step, so nothing brings
  // the hive back until `start` enables it again. The unit file is left in place.
  const disabled = systemctl(['disable', '--now', unit]);
  if (disabled.status !== 0) {
    return refuseUnavailable(
      io,
      `the user manager did not disable ${unit} on ${io.host} (exit ${disabled.status}), so the hive may still be running.`
    );
  }

  if (asJson)
    printLifecycle(io, {
      host: io.host,
      state: 'stopped',
      pid: null,
      version: releaseVersion(expandHome(io.home)),
    });
  else io.stdout(`stopped hive on ${io.host}; the unit is disabled until holo hive start\n`);
  return 0;
}

/**
 * Runs the verb's host side in-process and returns the exit status the process
 * ends on. A refusal has already printed its object and its one line.
 */
export async function host(argv: readonly string[], io: HiveIo): Promise<number> {
  const asJson = argv.includes('--json');
  if (argv[0] === 'stop') return stop(io, asJson);
  return start(io, asJson);
}
