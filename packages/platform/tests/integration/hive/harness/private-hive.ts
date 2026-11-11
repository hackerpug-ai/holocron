/**
 * HIVE-004 — a private hive world per test, on the hive's host.
 *
 * One call gives a test its own home, database and reserved unit name on the
 * machine named by `HOLO_HIVE_HOST`; one call, or the test process's death,
 * removes all of it.
 *
 *   const world = openPrivateHive();      // ~/fulcrum-it/<run>, fulcrum_it_<run>
 *   world.hostPsql('select count(*) from sources')
 *   world.close();                        // idempotent, and registered for SIGINT/SIGTERM/exit
 *
 * What is real here, and never simulated:
 *
 * - The host is reached through the real Herdr client `hc`: every command runs as
 *   `hc exec --on <host> -i --timeout <s> -- bash -s` with the script on stdin, or
 *   through this machine's own `bash -s` when `HOLO_HIVE_HOST` is `local`.
 * - The database is created with `docker exec fulcrum-hive-pg createdb` and built
 *   by the survivor migration set (`bin/holo db:migrate`), not by a test fixture.
 * - The tree is shipped by `scripts/hive-release.sh` after
 *   `scripts/hive-host-prepare.sh --worktree` filled the host's offline store.
 * - The three sources and their embeddings come from the product's own ingestion
 *   path (`writeDocumentCorpus` then `embedRun` with the real `embed()` client),
 *   run on the host from the shipped tree and served by the host's keyed router.
 *
 * There is no fallback machine: an unset `HOLO_HIVE_HOST` fails by name. Nothing
 * here touches `~/fulcrum`, the database `fulcrum`, the shared non-production
 * database, the unit `fulcrum-hive.service`, the host's router, the
 * `fulcrum-hive-pg` container's settings or the host's pnpm store.
 *
 * A world a killed run left behind is reaped before a new one is built
 * (`reapStaleWorlds`): a flow killed at its own timeout never runs `close()`, so
 * its directory, unit and database used to survive it. The reaper only removes a
 * world whose unit is inactive and whose directory is over two hours old, so it
 * can never take one that is still in use.
 */
import { type SpawnSyncReturns, spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
/** tests/integration/hive/harness → the repository root. */
const REPO_ROOT = resolve(HERE, '../../../../../..');

const PREPARE_SCRIPT = join(REPO_ROOT, 'scripts/hive-host-prepare.sh');
const RELEASE_SCRIPT = join(REPO_ROOT, 'scripts/hive-release.sh');

/** The Herdr client every host command goes through. */
const HC = 'hc';
/** The host's Postgres 18 + pgvector container, prepared once by HIVE-002. */
const PG_CONTAINER = 'fulcrum-hive-pg';
const PG_USER = 'fulcrum';
const PG_DSN_HOST = '127.0.0.1:5433';
/** Every private home lives here, under the host account's home. */
const WORLDS_DIR = 'fulcrum-it';
/** The archive address a world names: nothing listens there, by design. */
const DEAD_ARCHIVE_URL = 'http://127.0.0.1:9/mcp';
/** `r` plus twelve lowercase hex characters: valid in a database, a home and a unit. */
const RUN_ID_PATTERN = /^r[0-9a-f]{12}$/;

/** A world no run has touched for this long is a world a killed run left behind. */
const STALE_WORLD_AGE_MINUTES = 120;
/** What the reap script prints when the host's user manager does not answer. */
const REAP_UNAVAILABLE = 'systemd-unavailable';
/** The prefix on the line the reap script prints for each world it removed. */
const REAPED_PREFIX = 'reaped ';

/** Herdr ends a call, and everything it started, after this many seconds. */
const HERDR_MAX_TIMEOUT_S = 600;
const DEFAULT_HOST_TIMEOUT_S = 120;
/** Removing a world stops a unit, drops a database and deletes a home. */
const CLOSE_TIMEOUT_S = 300;
/** Shipping and installing a release on the host; the script's own calls stay under 600 s. */
const RELEASE_TIMEOUT_MS = 30 * 60_000;
/** Filling the host's offline pnpm store is the network step, and a cold store is slow. */
const STORE_PREPARE_TIMEOUT_MS = 60 * 60_000;
const MAX_BUFFER = 32 * 1024 * 1024;

/**
 * Where the two shipping scripts stage a tree before sending it over Herdr.
 *
 * They stage under `$TMPDIR`, and on an operator's Mac `$TMPDIR` is the
 * agent-scratch cache, which a disk-hygiene sweep keeps inside a fixed budget by
 * evicting its least recently used entries. A tree is hundreds of megabytes, so
 * that sweep deleted the release's chunks in the middle of a ship. Handing the
 * two scripts a directory no sweep owns keeps the staging area out of reach.
 */
const SHIP_SCRATCH_DIR = process.env.HIVE_SCRATCH_DIR ?? '/tmp/hive-004-release';

/** One command's outcome on the host (or on this machine when the host is `local`). */
export interface HostCall {
  /** The exit status; -1 when the process never started. */
  readonly status: number;
  readonly stdout: string;
  readonly stderr: string;
}

export interface HostExecOptions {
  /** Seconds Herdr gives the call before it ends it; clamped to its 600 s cap. */
  readonly timeoutS?: number;
}

/** What the host still holds under a run id, section by section. */
export interface HostListing {
  /** `ls -1` of `~/fulcrum-it` on the host. */
  readonly directories: string[];
  /** `select datname from pg_database` in the host's container. */
  readonly databases: string[];
  /** `systemctl --user list-units --all --no-legend`. */
  readonly units: string[];
  /** `systemctl --user list-unit-files --no-legend`. */
  readonly unitFiles: string[];
  /** `pgrep -af <run id>`: whatever still carries the run id in its command line. */
  readonly processes: string[];
  /** Every place the run id still appears, as a sentence; empty means clean. */
  readonly leftovers: string[];
  /** The sections as the host printed them, for a receipt. */
  readonly raw: string;
}

/** A private hive world: its names, its two helpers and its removal. */
export interface PrivateHive {
  /** `r` plus twelve lowercase hex characters. */
  readonly runId: string;
  /** The machine this world lives on, as `HOLO_HIVE_HOST` named it. */
  readonly host: string;
  /** `~/fulcrum-it/<run>` on the host. */
  readonly home: string;
  /** `fulcrum_it_<run>` in the host's `fulcrum-hive-pg` container. */
  readonly databaseName: string;
  /** `fulcrum-hive.<run>.service`: the name the hive's own `start` installs. */
  readonly unit: string;
  /** True once `close()` returned, or began. */
  readonly closed: boolean;
  /** Runs one script on this world's host, through the same transport. */
  hostExec(script: string, options?: HostExecOptions): HostCall;
  /** Reads the private database; consumers use it for reads only. */
  hostPsql(sql: string, options?: HostExecOptions): HostCall;
  /** Stops and removes the unit, the database and the home; a no-op after the first call. */
  close(): void;
}

export interface OpenPrivateHiveOptions {
  /** Seed three embedded sources through the real ingestion path. Default true. */
  readonly seed?: boolean;
}

/**
 * The hive's host: `HOLO_HIVE_HOST`, and nothing else.
 *
 * There is no default machine and no fallback: an unset or empty setting is the
 * named failure below, raised before any host is contacted.
 */
export function hiveHost(): string {
  const host = (process.env.HOLO_HIVE_HOST ?? '').trim();
  if (host === '') {
    throw new Error('PRIVATE_HIVE_UNAVAILABLE: HOLO_HIVE_HOST is not set');
  }
  return host;
}

/** Runs one script on the host named by `HOLO_HIVE_HOST`; see `hiveHost()`. */
export function hostExec(script: string, options: HostExecOptions = {}): HostCall {
  return runHost(hiveHost(), script, options);
}

/** Reads one text file on the host; a leading `~/` is the host account's home. */
export function hostFileRead(path: string): HostCall {
  return readHostFile(hiveHost(), path);
}

/** Writes one text file on the host, making missing folders. */
export function hostFileWrite(path: string, content: string): HostCall {
  return writeHostFile(hiveHost(), path, content);
}

/**
 * Lists what the host holds, and what of it still carries `runId`.
 *
 * With no run id it is a plain census of `~/fulcrum-it` and the container's
 * databases, which is what a case needs to prove that a refused call created
 * nothing.
 */
export function hostListing(runId?: string): HostListing {
  return readHostListing(hiveHost(), runId);
}

/**
 * Builds a private, seeded, never-started world on the hive's host.
 *
 * The order is the task's: check the host answers and its database is ready, pick
 * a free run id, register removal for every terminal path, then create the
 * database, fill the host's offline store, ship the tree, apply the survivor set,
 * write `hive.env`, and seed through the real ingestion path. A step that fails
 * removes whatever the earlier steps made and reports
 * `PRIVATE_HIVE_UNAVAILABLE: <what is missing>`.
 *
 * `openPrivateHive()` never starts a unit: the unit name it reserves is the one
 * the hive's own `start` installs for this home.
 */
export function openPrivateHive(options: OpenPrivateHiveOptions = {}): PrivateHive {
  if (process.env.PLATFORM_IT !== '1') {
    throw new Error(
      'PRIVATE_HIVE_UNAVAILABLE: PLATFORM_IT is not 1, so no private hive world is built'
    );
  }
  const host = hiveHost();

  const answered = hostAnswers(host);
  if (answered.status !== 0) {
    throw new Error(
      `PRIVATE_HIVE_UNAVAILABLE: ${host} did not answer ${describeProbe(host)}: ${text(answered)}`
    );
  }
  const ready = runHost(host, `docker exec ${PG_CONTAINER} pg_isready -U ${PG_USER}`, {
    timeoutS: 60,
  });
  if (ready.status !== 0) {
    throw new Error(
      `PRIVATE_HIVE_UNAVAILABLE: ${PG_CONTAINER} did not answer pg_isready -U ${PG_USER} on ${host}: ${text(ready)}`
    );
  }

  // Before a new world is made: remove what a killed run left behind, so a host
  // that lost a flow to its timeout does not accumulate worlds.
  reapStaleWorlds(host);

  const runId = pickRunId(host);
  const databaseName = `fulcrum_it_${runId}`;
  const state = { closed: false };
  let detach = (): void => {};

  const world: PrivateHive = {
    runId,
    host,
    home: `~/${WORLDS_DIR}/${runId}`,
    databaseName,
    unit: `fulcrum-hive.${runId}.service`,
    get closed() {
      return state.closed;
    },
    hostExec: (script, execOptions) => runHost(host, script, execOptions),
    hostPsql: (sql, execOptions) => runHost(host, psqlScript(databaseName, sql), execOptions),
    close: () => {
      closeWorld();
    },
  };

  /**
   * Removal runs before the first host change, so a SIGINT during provisioning
   * leaves nothing behind either.
   */
  function closeWorld(): void {
    if (state.closed) return;
    state.closed = true;
    detach();

    let leftovers = readHostListing(host, runId).leftovers;
    if (leftovers.length === 0) return;

    removeWorld(host, runId);
    leftovers = readHostListing(host, runId).leftovers;
    if (leftovers.length === 0) return;

    // One more pass, after the five seconds the task allows the host to settle.
    sleepSync(5_000);
    removeWorld(host, runId);
    const remaining = readHostListing(host, runId).leftovers;
    if (remaining.length > 0) {
      throw new Error(`PRIVATE_HIVE_LEFTOVER: ${remaining.join('; ')}`);
    }
  }

  detach = registerTerminalCleanup(world, closeWorld);

  try {
    createDatabase(host, databaseName);
    prepareStore(host);
    release(host, runId, world.home);
    migrate(host, runId, databaseName);
    writeHiveEnv(host, world.home, databaseName);
    if (options.seed !== false) seedWorld(host, runId, databaseName);
  } catch (error) {
    // A failed provisioning leaves no world: the removal above is not only for success.
    try {
      closeWorld();
    } catch {
      // The original failure is the one worth reporting; close() said its piece.
    }
    throw error;
  }

  return world;
}

// ── the transport ───────────────────────────────────────────────────────────

function runCommand(
  command: string,
  argv: readonly string[],
  options: { input?: string; timeoutMs?: number } = {}
): HostCall {
  const result = spawnSync(command, [...argv], {
    encoding: 'utf8',
    input: options.input,
    maxBuffer: MAX_BUFFER,
    timeout: options.timeoutMs ?? DEFAULT_HOST_TIMEOUT_S * 1000,
  });
  return toCall(result);
}

function toCall(result: SpawnSyncReturns<string>): HostCall {
  const stderr = result.stderr ?? '';
  const error = result.error === undefined ? '' : result.error.message;
  return {
    status: result.status ?? -1,
    stdout: result.stdout ?? '',
    stderr: error === '' ? stderr : `${stderr}${stderr === '' ? '' : '\n'}${error}`,
  };
}

/** Runs one script on `host`: `hc exec … -- bash -s`, or `bash -s` when it is `local`. */
function runHost(host: string, script: string, options: HostExecOptions = {}): HostCall {
  const timeoutS = clampTimeoutS(options.timeoutS ?? DEFAULT_HOST_TIMEOUT_S);
  const timeoutMs = (timeoutS + 120) * 1000;
  if (host === 'local') {
    return runCommand('bash', ['-s'], { input: script, timeoutMs });
  }
  return runCommand(
    HC,
    ['exec', '--on', host, '-i', '--timeout', String(timeoutS), '--', 'bash', '-s'],
    { input: script, timeoutMs }
  );
}

/** `true` on the host, the way the task words the first check. */
function hostAnswers(host: string): HostCall {
  if (host === 'local') return runCommand('bash', ['-c', 'true'], { timeoutMs: 30_000 });
  return runCommand(HC, ['exec', '--on', host, '--timeout', '10', '--', 'true'], {
    timeoutMs: 60_000,
  });
}

function describeProbe(host: string): string {
  return `hc exec --on ${host} --timeout 10 -- true`;
}

function clampTimeoutS(timeoutS: number): number {
  if (!Number.isFinite(timeoutS) || timeoutS <= 0) return DEFAULT_HOST_TIMEOUT_S;
  return Math.min(Math.round(timeoutS), HERDR_MAX_TIMEOUT_S);
}

/** Writes a host file over `hc file write`; `local` writes on this machine. */
function writeHostFile(host: string, path: string, content: string): HostCall {
  if (host === 'local') {
    const target = expandHome(path);
    try {
      mkdirSync(dirname(target), { recursive: true });
      writeFileSync(target, content, 'utf8');
      return { status: 0, stdout: target, stderr: '' };
    } catch (error) {
      return { status: -1, stdout: '', stderr: message(error) };
    }
  }
  return runCommand(HC, ['file', 'write', '--on', host, '--', hostRelative(path)], {
    input: content,
  });
}

/** Reads a host file over `hc file read`; `local` reads on this machine. */
function readHostFile(host: string, path: string): HostCall {
  if (host === 'local') {
    try {
      return { status: 0, stdout: readFileSync(expandHome(path), 'utf8'), stderr: '' };
    } catch (error) {
      return { status: -1, stdout: '', stderr: message(error) };
    }
  }
  return runCommand(HC, ['file', 'read', '--on', host, '--', hostRelative(path)]);
}

/**
 * `hc` never expands `~`, and with `--on` its `--cwd` is the host account's home,
 * so a `~/…` path becomes the path a relative read or write already means.
 */
function hostRelative(path: string): string {
  return path.startsWith('~/') ? path.slice(2) : path;
}

function expandHome(path: string): string {
  return path.startsWith('~/') ? join(homedir(), path.slice(2)) : path;
}

// ── provisioning ────────────────────────────────────────────────────────────

function createDatabase(host: string, databaseName: string): void {
  const created = runHost(
    host,
    `docker exec ${PG_CONTAINER} createdb -U ${PG_USER} ${databaseName}`,
    {
      timeoutS: 120,
    }
  );
  if (created.status !== 0) {
    throw new Error(
      `PRIVATE_HIVE_UNAVAILABLE: ${PG_CONTAINER} did not create ${databaseName} on ${host}: ${text(created)}`
    );
  }
}

/**
 * The environment the two shipping scripts run with.
 *
 * `COPYFILE_DISABLE` keeps macOS extended attributes out of the archive: BSD tar
 * stores them, and GNU tar on the Linux host then writes an AppleDouble
 * `._<name>` sidecar beside every file that carries one — a `._` beside a
 * migration makes the ordinal gate refuse the set before anything is applied.
 *
 * `TMPDIR` is a directory no cache sweep owns; see `SHIP_SCRATCH_DIR`.
 */
function shippingEnv(host: string, home?: string): NodeJS.ProcessEnv {
  mkdirSync(SHIP_SCRATCH_DIR, { recursive: true });
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    HOLO_HIVE_HOST: host,
    COPYFILE_DISABLE: '1',
    TMPDIR: SHIP_SCRATCH_DIR,
  };
  if (home !== undefined) env.HOLO_HIVE_HOME = home;
  return env;
}

/** Fills the host's offline pnpm store for this worktree's lockfile. */
function prepareStore(host: string): void {
  const result = spawnSync('bash', [PREPARE_SCRIPT, '--worktree', REPO_ROOT], {
    encoding: 'utf8',
    env: shippingEnv(host),
    maxBuffer: MAX_BUFFER,
    timeout: STORE_PREPARE_TIMEOUT_MS,
  });
  if (result.status !== 0) {
    throw new Error(
      `PRIVATE_HIVE_UNAVAILABLE: scripts/hive-host-prepare.sh did not fill the offline store for ${host}: ${text(toCall(result))}`
    );
  }
}

/** Ships this worktree to `<home>/releases/<run id>-a` and repoints `current`. */
function release(host: string, runId: string, home: string): void {
  const result = spawnSync(
    'bash',
    [RELEASE_SCRIPT, '--id', `${runId}-a`, '--worktree', REPO_ROOT],
    {
      encoding: 'utf8',
      env: shippingEnv(host, home),
      maxBuffer: MAX_BUFFER,
      timeout: RELEASE_TIMEOUT_MS,
    }
  );
  if (result.status === 0) return;

  const call = toCall(result);
  const named = call.stderr
    .split('\n')
    .map((line) => line.trim())
    .find((line) => line.includes('release_store_incomplete'));
  throw new Error(`PRIVATE_HIVE_UNAVAILABLE: ${named ?? text(call)}`);
}

/** Applies the survivor set to the private database with the shipped `bin/holo`. */
function migrate(host: string, runId: string, databaseName: string): void {
  // `home/current` is a symlink to this release, and the runner judges the set by
  // comparing the migrations directory with the one its own module lives in — a
  // real path. Pointing it at `current` would compare two different strings and
  // fall back to the device rule, so the release directory is named directly.
  const releaseDir = `${homeInScript(runId)}/releases/${runId}-a`;
  const applied = runHost(
    host,
    [
      `cd ${releaseDir} || exit 1`,
      // Nothing inherited may redirect the migration: the private database is
      // the only one this command reaches.
      'unset DATABASE_URL_OWNER',
      [
        `DATABASE_URL=${quote(databaseUrlFor(databaseName))}`,
        `HOLO_MIGRATIONS_DIR=${releaseDir}/packages/platform/src/hive/migrations`,
        'bin/holo db:migrate --json',
      ].join(' '),
    ].join('\n'),
    { timeoutS: 600 }
  );
  if (applied.status !== 0) {
    throw new Error(
      `PRIVATE_HIVE_UNAVAILABLE: the survivor set did not apply to ${databaseName} on ${host}: ${text(applied)}`
    );
  }
}

/** Writes `<home>/hive.env`: two lines, the private database and the dead archive. */
function writeHiveEnv(host: string, home: string, databaseName: string): void {
  const content = [
    `DATABASE_URL=${databaseUrlFor(databaseName)}`,
    `FULCRUM_ARCHIVE_URL=${DEAD_ARCHIVE_URL}`,
    '',
  ].join('\n');
  const written = writeHostFile(host, `${home}/hive.env`, content);
  if (written.status !== 0) {
    throw new Error(
      `PRIVATE_HIVE_UNAVAILABLE: ${home}/hive.env was not written on ${host}: ${text(written)}`
    );
  }
}

/**
 * Seeds three sources and their embeddings through the product's own ingestion
 * path, run on the host from the shipped tree.
 */
function seedWorld(host: string, runId: string, databaseName: string): void {
  const home = homeInScript(runId);
  const written = writeHostFile(host, `~/${WORLDS_DIR}/${runId}/seed-fixture.ts`, SEED_SOURCE);
  if (written.status !== 0) {
    throw new Error(
      `PRIVATE_HIVE_UNAVAILABLE: the seeding script was not written to ${host}: ${text(written)}`
    );
  }
  const seeded = runHost(
    host,
    [
      `cd ${home} || exit 1`,
      'unset DATABASE_URL_OWNER',
      `DATABASE_URL=${quote(databaseUrlFor(databaseName))} bun ${home}/seed-fixture.ts`,
    ].join('\n'),
    { timeoutS: 600 }
  );
  if (seeded.status !== 0) {
    throw new Error(
      `PRIVATE_HIVE_UNAVAILABLE: the fixture seeding did not finish on ${host}: ${text(seeded)}`
    );
  }
  // The seed prints one JSON line of counts and the three document lengths; carrying
  // it to the case's own stdout is how a reader of the run's log sees the corpus it
  // was seeded with, without a second query against a world that is about to close.
  const printed = seeded.stdout
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.startsWith('{'))
    .pop();
  process.stdout.write(`PRIVATE_HIVE seed ${printed ?? seeded.stdout.trim()}\n`);
}

/** A mission run id as the runtime writes them: a UUID, checked before any SQL runs. */
const MISSION_RUN_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/**
 * The line a close's `RETURNING` prints: `<uuid>|<status>`.
 *
 * `psql -At -c` prints a statement's returned rows and then its command tag
 * (`UPDATE 1`), so the answer is found by shape rather than by position — the tag is
 * not a row and the row is not the last line.
 */
const MISSION_RUN_ROW_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\|/i;
/** What a fixture-abandoned run records, so the row names the actor that closed it. */
const FIXTURE_ABANDONED_MESSAGE =
  'HIVE FIXTURE: closed by the test harness so its topic could be run again';

/**
 * Closes one of a private world's own mission runs, so its subject is free again.
 *
 * A hive run whose gate refuses ends `suspended`, and the partial unique index
 * `mission_runs_active_subject_wip_one_uidx` keeps that subject un-runnable until
 * the row leaves the active set.
 * A fixture that has to try the same topic twice therefore needs a way to close the
 * predecessor — in `mission_runs` only, with the columns `markStageRunFailure()`
 * writes, and with `failed`, which is both in the table's status check and in the
 * runtime's terminal set. It never deletes a row and never writes a status the
 * schema rejects; a second close of the same id moves nothing and says so.
 *
 * Throws `PRIVATE_HIVE_FIXTURE: …` when the id is not a UUID or when no active row
 * carried it.
 */
export function abandonMissionRun(
  world: PrivateHive,
  missionRunId: string
): { id: string; status: string } {
  if (!MISSION_RUN_ID_PATTERN.test(missionRunId)) {
    throw new Error(`PRIVATE_HIVE_FIXTURE: "${missionRunId}" is not a mission run id`);
  }
  const closed = world.hostPsql(
    [
      "UPDATE mission_runs SET status = 'failed', completed_at = now(), updated_at = now(),",
      `error_code = 'HIVE_FIXTURE_ABANDONED', error_message = '${FIXTURE_ABANDONED_MESSAGE}',`,
      'lease_owner = NULL, lease_token = NULL, lease_expires_at = NULL',
      `WHERE id = '${missionRunId}'::uuid AND status IN ('pending','running','suspended')`,
      "RETURNING id::text || '|' || status",
    ].join(' ')
  );
  if (closed.status !== 0) {
    throw new Error(
      `PRIVATE_HIVE_FIXTURE: closing ${missionRunId} on ${world.host} did not run: ${text(closed)}`
    );
  }
  const answered = closed.stdout
    .split('\n')
    .map((line) => line.trim())
    .find((line) => MISSION_RUN_ROW_PATTERN.test(line));
  const at = answered === undefined ? -1 : answered.indexOf('|');
  if (answered === undefined || at < 0) {
    throw new Error(
      `PRIVATE_HIVE_FIXTURE: no mission run ${missionRunId} on ${world.host} was active, so nothing was closed`
    );
  }
  return { id: answered.slice(0, at), status: answered.slice(at + 1) };
}

/** A run id no home and no database on the host already uses. */
function pickRunId(host: string): string {
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const runId = `r${randomBytes(6).toString('hex')}`;
    const databaseName = `fulcrum_it_${runId}`;
    const taken = runHost(
      host,
      [
        `if [ -e "$HOME/${WORLDS_DIR}/${runId}" ]; then echo directory; fi`,
        `docker exec ${PG_CONTAINER} psql -U ${PG_USER} -Atc ${quote(
          `select datname from pg_database where datname = '${databaseName}'`
        )} 2>/dev/null || true`,
      ].join('\n'),
      { timeoutS: 60 }
    );
    if (taken.status === 0 && taken.stdout.trim() === '') return runId;
  }
  throw new Error(`PRIVATE_HIVE_UNAVAILABLE: no unused run id was free on ${host} after 8 tries`);
}

// ── removal ─────────────────────────────────────────────────────────────────

/**
 * Removes the worlds a killed run left behind.
 *
 * A flow killed by its runner never runs `close()`, so its home, its unit and its
 * database outlive the test that made them; two enabled units and three databases
 * were found on the host that way. Every world build therefore starts by reaping
 * what an earlier death left, under three rules that keep the reaper off live work:
 *
 * - only a home older than `STALE_WORLD_AGE_MINUTES` is considered, so a world
 *   that is being provisioned right now is never touched;
 * - a world whose unit is anything but `inactive` or `failed` is skipped, so a
 *   world that is running is never touched;
 * - nothing is judged at all when the host's user manager does not answer, since
 *   an unreachable systemd reports every unit as unknown, active ones included.
 *
 * A reap that cannot run is reported on stderr and does not stop the world being
 * built: it is hygiene, and it is not this world's work.
 */
function reapStaleWorlds(host: string): void {
  const reaped = runHost(host, reapScript(), { timeoutS: CLOSE_TIMEOUT_S });
  if (reaped.status !== 0) {
    process.stderr.write(`PRIVATE_HIVE reap skipped on ${host}: ${text(reaped)}\n`);
    return;
  }
  for (const line of reaped.stdout.split('\n')) {
    const trimmed = line.trim();
    if (trimmed === REAP_UNAVAILABLE) {
      process.stderr.write(
        `PRIVATE_HIVE reap skipped on ${host}: its user manager did not answer, so no world was judged\n`
      );
      continue;
    }
    if (trimmed.startsWith(REAPED_PREFIX)) {
      process.stdout.write(
        `PRIVATE_HIVE reaped ${trimmed.slice(REAPED_PREFIX.length)} on ${host}\n`
      );
    }
  }
}

/**
 * The host script `reapStaleWorlds` runs. One world is removed exactly as
 * `removeWorld` removes it — unit stopped and disarmed, unit file deleted, database
 * dropped, home deleted — because the same four things are what a killed `close()`
 * left behind.
 */
function reapScript(): string {
  return [
    `root="$HOME/${WORLDS_DIR}"`,
    '[ -d "$root" ] || exit 0',
    '# No answer from the user manager means no unit can be proved inactive.',
    'if ! systemctl --user list-unit-files --no-legend >/dev/null 2>&1; then',
    `  echo ${REAP_UNAVAILABLE}`,
    '  exit 0',
    'fi',
    'for dir in "$root"/*; do',
    '  [ -d "$dir" ] || continue',
    '  id=$(basename "$dir")',
    `  printf '%s' "$id" | grep -Eq '^r[0-9a-f]{12}$' || continue`,
    `  [ -n "$(find "$dir" -maxdepth 0 -mmin +${STALE_WORLD_AGE_MINUTES} 2>/dev/null)" ] || continue`,
    '  unit="fulcrum-hive.$id.service"',
    '  state=$(systemctl --user show -p ActiveState --value "$unit" 2>/dev/null || true)',
    '  case "$state" in',
    '    inactive|failed) ;;',
    '    "") if [ -e "$HOME/.config/systemd/user/$unit" ]; then continue; fi ;;',
    '    *) continue ;;',
    '  esac',
    '  systemctl --user disable --now "$unit" >/dev/null 2>&1 || systemctl --user stop "$unit" >/dev/null 2>&1 || true',
    '  rm -f "$HOME/.config/systemd/user/$unit"',
    `  docker exec ${PG_CONTAINER} dropdb -U ${PG_USER} --if-exists --force fulcrum_it_$id >/dev/null 2>&1 || true`,
    '  rm -rf "$dir"',
    `  echo "${REAPED_PREFIX}$id"`,
    'done',
    'systemctl --user daemon-reload >/dev/null 2>&1 || true',
  ].join('\n');
}

/**
 * Stops and removes every unit whose name holds the run id, drops the database and
 * deletes the home. The shared pnpm store is deliberately absent: it belongs to
 * HIVE-002's preparation and every world shares it.
 */
function removeWorld(host: string, runId: string): void {
  assertRunId(runId);
  const home = homeInScript(runId);
  runHost(
    host,
    [
      "names=''",
      `for unit in $( (systemctl --user list-units --all --no-legend 2>/dev/null; systemctl --user list-unit-files --no-legend 2>/dev/null) | awk '{print $1}' | grep -F ${quote(
        runId
      )} | sort -u ); do`,
      '  systemctl --user disable --now "$unit" >/dev/null 2>&1 || systemctl --user stop "$unit" >/dev/null 2>&1 || true',
      '  file="$HOME/.config/systemd/user/$unit"',
      '  if [ -e "$file" ]; then rm -f "$file"; fi',
      '  names="$names $unit"',
      'done',
      'systemctl --user daemon-reload >/dev/null 2>&1 || true',
      'systemctl --user reset-failed $names >/dev/null 2>&1 || true',
      `docker exec ${PG_CONTAINER} dropdb -U ${PG_USER} --if-exists --force fulcrum_it_${runId} >/dev/null 2>&1 || true`,
      `rm -rf ${home}`,
    ].join('\n'),
    { timeoutS: CLOSE_TIMEOUT_S }
  );
}

/** Reads the host back: the world's home directory, database, units and processes. */
function readHostListing(host: string, runId?: string): HostListing {
  const pattern = runId === undefined ? '' : runId;
  if (pattern !== '') assertRunId(pattern);
  const call = runHost(
    host,
    [
      "echo '@@directories'",
      `ls -1 "$HOME/${WORLDS_DIR}" 2>/dev/null || true`,
      "echo '@@databases'",
      `docker exec ${PG_CONTAINER} psql -U ${PG_USER} -Atc 'select datname from pg_database' 2>/dev/null || true`,
      "echo '@@units'",
      'systemctl --user list-units --all --no-legend 2>/dev/null || true',
      "echo '@@unitFiles'",
      'systemctl --user list-unit-files --no-legend 2>/dev/null || true',
      "echo '@@processes'",
      pattern === '' ? 'true' : `pgrep -af ${quote(pattern)} 2>/dev/null || true`,
    ].join('\n'),
    { timeoutS: 120 }
  );
  if (call.status !== 0) {
    throw new Error(
      `PRIVATE_HIVE_UNAVAILABLE: ${host} did not answer while the world was read back: ${text(call)}`
    );
  }

  const listing: HostListing = {
    directories: section(call.stdout, 'directories'),
    databases: section(call.stdout, 'databases'),
    units: section(call.stdout, 'units'),
    unitFiles: section(call.stdout, 'unitFiles'),
    processes: pattern === '' ? [] : section(call.stdout, 'processes'),
    leftovers: [],
    raw: call.stdout,
  };
  if (pattern === '') return listing;

  const leftovers: string[] = [];
  for (const name of listing.directories) {
    if (name.includes(pattern)) leftovers.push(`directory ~/${WORLDS_DIR}/${name}`);
  }
  for (const name of listing.databases) {
    if (name.includes(pattern)) leftovers.push(`database ${name}`);
  }
  for (const line of listing.units) {
    if (line.includes(pattern)) leftovers.push(`unit ${line}`);
  }
  for (const line of listing.unitFiles) {
    if (line.includes(pattern)) leftovers.push(`unit file ${line}`);
  }
  for (const line of listing.processes) {
    if (line.includes(pattern)) leftovers.push(`process ${line}`);
  }
  return { ...listing, leftovers };
}

/** One `@@name` section of `readHostListing`'s output. */
function section(raw: string, name: string): string[] {
  const lines = raw.split('\n');
  const start = lines.findIndex((line) => line.trim() === `@@${name}`);
  if (start === -1) return [];
  const collected: string[] = [];
  for (const line of lines.slice(start + 1)) {
    if (line.startsWith('@@')) break;
    const trimmed = line.trim();
    if (trimmed !== '') collected.push(trimmed);
  }
  return collected;
}

/**
 * Removes the world on SIGINT, SIGTERM and process exit, and returns the
 * function that detaches all three.
 */
function registerTerminalCleanup(world: PrivateHive, close: () => void): () => void {
  const signals: readonly NodeJS.Signals[] = ['SIGINT', 'SIGTERM'];
  const onSignal = (signal: NodeJS.Signals): void => {
    try {
      close();
    } catch (error) {
      process.stderr.write(`${message(error)}\n`);
    }
    process.exit(signal === 'SIGINT' ? 130 : 143);
  };
  const onExit = (): void => {
    try {
      close();
    } catch (error) {
      process.stderr.write(`${message(error)}\n`);
    }
  };
  for (const signal of signals) process.once(signal, onSignal);
  process.once('exit', onExit);
  return () => {
    for (const signal of signals) process.removeListener(signal, onSignal);
    process.removeListener('exit', onExit);
  };
}

function assertRunId(runId: string): void {
  if (!RUN_ID_PATTERN.test(runId)) {
    throw new Error(`PRIVATE_HIVE_UNAVAILABLE: "${runId}" is not a private hive run id`);
  }
}

/** `<home>` as a host script must spell it: quoted, so the host expands `$HOME`. */
function homeInScript(runId: string): string {
  assertRunId(runId);
  return `"$HOME/${WORLDS_DIR}/${runId}"`;
}

function databaseUrlFor(databaseName: string): string {
  return `postgres://${PG_USER}@${PG_DSN_HOST}/${databaseName}`;
}

function psqlScript(databaseName: string, sql: string): string {
  return `docker exec ${PG_CONTAINER} psql -U ${PG_USER} -d ${databaseName} -Atc ${quote(sql)}`;
}

/** Blocks this thread without a timer. */
export function sleepSync(ms: number): void {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

/** One shell word from any value: single quotes around it, inner quotes escaped. */
function quote(value: string): string {
  return `'${value.split("'").join(`'\\''`)}'`;
}

/** The last words of a failed call, for a named error the reader can act on. */
function text(call: HostCall): string {
  const spoken = (call.stderr.trim() === '' ? call.stdout : call.stderr)
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line !== '')
    .slice(-4)
    .join(' | ');
  const status = call.status === -1 ? 'the process never started' : `exit ${call.status}`;
  return spoken === '' ? status : `${status}: ${spoken}`;
}

function message(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * The seeding script, written to `<home>/seed-fixture.ts` on the host and run
 * there with the host's own `bun`.
 *
 * It reads the router's port and the name of its key variable from the host's
 * fleet document, and the key itself from the host's own `router.env`; the key is
 * never printed and never returned. The three documents go through
 * `writeDocumentCorpus`, and their embeddings through `embedRun` with the real
 * `embed()` client — no row is written with SQL, and no `hive_*`,
 * `inference_telemetry` or `mission_runs` row is written by hand.
 *
 * Only counts are printed. Everything this script needs, it reads on the host.
 */
const SEED_SOURCE = `/**
 * Fixture seeding for one private hive world, run on the hive's host.
 * Written there by packages/platform/tests/integration/hive/harness/private-hive.ts.
 */
import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { createSql } from './current/packages/platform/src/db/client.ts';
import { writeDocumentCorpus } from './current/packages/platform/src/etl/corpus-write.ts';
import { getFleetManifest } from './current/packages/platform/src/fleet/manifest.ts';
import { embedRun } from './current/packages/platform/src/inference/embed-run.ts';
import { embed } from './current/packages/platform/src/inference/embed.ts';

const FTS5_NOTE = [
  "SQLite's FTS5 extension ranks full-text matches with the bm25() auxiliary function. bm25() scores each row against the query's tokens and returns a negative number, so the strongest match is the most negative value and ordering ascending puts it first.",
  'bm25() accepts one argument per FTS5 column, weighting how much each column contributes. A weight of 0.0 removes that column from the ranking, and a weight above 1.0 raises its influence.',
  'FTS5 keeps its index in shadow tables beside the virtual table, so a query that calls bm25() reads the index rather than the original text column.',
  'The weights are positional: the first argument belongs to the first column of the index in the order the table was created, so a weight written for the wrong column changes the ranking quietly instead of raising an error.',
  'bm25() has to be called in a statement that also filters with MATCH, because the MATCH clause is what supplies the terms to score; a statement that names bm25() without one fails rather than answering a number.',
  'The value is a cost and not a probability. It orders the rows of one result set against each other, and it means nothing beside the score some other query gave another corpus.',
  'Reading the ranking therefore costs the index and nothing else: the scorer never has to open the document to decide where the row belongs, which is the reason a bm25() query stays quick over a table of millions of rows.',
].join('\\n\\n');

const HNSW_NOTE = [
  "pgvector's HNSW index answers a nearest-neighbour query by walking a layered graph. The hnsw.ef_search setting bounds how many candidates the search keeps while it walks, and raising it trades latency for recall.",
  'Building the index takes m and ef_construction: larger m gives each node more neighbours and improves recall at the cost of memory, and ef_construction bounds how many candidates the build considers per node.',
  'A query against an HNSW index returns the rows closest to the query vector without reading the whole table, which is why its recall is approximate rather than exact.',
  'ef_search is read when the query runs, not when the index is built, so one session can raise its candidate list for a difficult question and leave every other session where it was. Nothing has to be rebuilt for that change to take effect.',
  'The neighbours a narrow search misses are the ones the walk never reached, so a smaller candidate list answers sooner and returns a slightly different set than a wider one would have.',
  'Turning index scans off for one statement makes the same query exact at the price of comparing the query vector with every row in the table. That is the comparison a recall measurement needs: until both answers exist, there is no way to say which neighbour the approximate walk left out.',
].join('\\n\\n');

const D1_NOTE = [
  'Cloudflare D1 enforces a documented maximum size for each row it stores. An insert whose row crosses the ceiling fails instead of being truncated.',
  'The same ceiling applies to a row an UPDATE produces: widening a text or blob column past it rejects the statement.',
  'Because the ceiling is per row and not per table, splitting a value across rows is the supported way to store more than one row allows.',
  'The measure is the encoded row, so every column counts and not only the widest one. Adding a text column beside an existing blob can carry a row that fitted before over the ceiling, which is a migration rather than a bug.',
  'A value split across rows has to be put back together by whoever reads it, so the schema records how many pieces a value was cut into and in which order they belong together. A reader that ignores those two columns returns one arbitrary piece and believes it finished.',
  'The smaller answer for a large payload is to keep the bytes in object storage and let the row name the object. The row then stays small, the ceiling never comes up, and the value is fetched only when a reader asks for it.',
  'A migration that loads historical data should report how many rows it wrote and how many it refused, because the ceiling is met while the statement runs and a batch that stops halfway leaves the operator guessing.',
].join('\\n\\n');

const DOCUMENTS = [
  { id: 'fixture-fts5-bm25', title: 'SQLite FTS5 bm25 ranking', content: FTS5_NOTE },
  { id: 'fixture-pgvector-hnsw', title: 'pgvector HNSW recall', content: HNSW_NOTE },
  { id: 'fixture-d1-row-limit', title: 'The Cloudflare D1 row-size limit', content: D1_NOTE },
];

// The corpus has to be attestable at the gate's own floor, and one property decides
// that here: a document shorter than 500 characters loses the grader's length point.
// The ceiling is the chunker's window (2048 characters), so a document in range is one
// passage whose text is the whole content — which is what makes the digest check exact
// rather than a test of the chunker's join. A fixture that drifts out of the range
// fails here, by name, instead of surfacing as a run the gate refuses.
const MIN_DOCUMENT_CHARS = 500;
const MAX_DOCUMENT_CHARS = 2048;
for (const document of DOCUMENTS) {
  if (
    document.content.length < MIN_DOCUMENT_CHARS ||
    document.content.length > MAX_DOCUMENT_CHARS
  ) {
    throw new Error(
      'PRIVATE_HIVE_UNAVAILABLE: ' +
        document.id +
        ' is ' +
        String(document.content.length) +
        ' characters, outside the fixture corpus\\'s ' +
        String(MIN_DOCUMENT_CHARS) +
        ' to ' +
        String(MAX_DOCUMENT_CHARS)
    );
  }
}

const databaseUrl = (process.env.DATABASE_URL ?? '').trim();
if (databaseUrl === '') {
  throw new Error('PRIVATE_HIVE_UNAVAILABLE: DATABASE_URL is not set for the seeding');
}

const home = homedir();
const fleetDocument = JSON.parse(readFileSync(join(home, '.fleet/config.json'), 'utf8'));
const nodeId = fleetDocument.node_id;
const router = fleetDocument.fleet.nodes[nodeId].router;
const port = router.port;
const keyEnv = router.master_key_env;

const routerEnv = readFileSync(join(home, '.config/fleet/router.env'), 'utf8');
let apiKey = '';
for (const line of routerEnv.split('\\n')) {
  const at = line.indexOf('=');
  if (at > 0 && line.slice(0, at).trim() === keyEnv) apiKey = line.slice(at + 1).trim();
}
if (apiKey === '') {
  throw new Error('PRIVATE_HIVE_UNAVAILABLE: the router key is not in the host router env');
}

const base = getFleetManifest();
const manifest = {
  ...base,
  roles: { ...base.roles, embed: { ...base.roles.embed, litellmModelId: 'embed' } },
};
const endpoint = 'http://127.0.0.1:' + String(port);
const embeddingMeta = {
  embeddingDimension: 1024,
  modelId: 'embed',
  modelRevision: base.roles.embed.modelRevision,
  provider: 'fleet',
  endpoint,
};

const startedMs = Date.UTC(2026, 0, 1);
const sql = createSql(databaseUrl);
try {
  let ordinal = 0;
  for (const document of DOCUMENTS) {
    await writeDocumentCorpus(
      sql,
      {
        id: document.id,
        title: document.title,
        content: document.content,
        created_at_ms: startedMs + ordinal,
      },
      { embeddingMeta }
    );
    ordinal += 1;
  }

  const run = await embedRun({
    databaseUrl,
    embedFn: (value, mode) =>
      embed(value, mode, {
        skipHealth: true,
        endpointOverride: endpoint,
        apiKey,
        manifest,
        databaseUrl,
      }),
  });
  if (run.remainingNull !== 0) {
    throw new Error(
      'PRIVATE_HIVE_UNAVAILABLE: ' + String(run.remainingNull) + ' passages were not embedded'
    );
  }

  const rows = await sql.unsafe(
    'select (select count(*) from sources)::text as sources, ' +
      '(select count(*) from passages)::text as passages, ' +
      '(select count(*) from passages where embedding is not null)::text as embedded'
  );
  console.log(
    JSON.stringify({
      sources: Number(rows[0].sources),
      passages: Number(rows[0].passages),
      embedded: Number(rows[0].embedded),
      processed: run.processed,
      lengths: DOCUMENTS.map((document) => document.content.length),
    })
  );
} finally {
  await sql.end({ timeout: 5 });
}
`;
