/**
 * HIVE-007 — `holo hive` checks its host setting first, then reads the hive's
 * state on that host through Herdr, and refuses by name with no counts when it
 * cannot.
 *
 * Every case drives the REAL `bin/holo hive` as a subprocess (through HIVE-004's
 * `holoHive`), against the REAL host named by `HOLO_HIVE_HOST` — reached through
 * the real Herdr client `hc` — in a REAL never-started private hive world that
 * HIVE-004's `openPrivateHive({ seed: false })` builds and removes. The host's
 * own keyed router answers `/model/info`, and its `fulcrum-hive-pg` holds the
 * world's database. Nothing here is mocked, stubbed or skipped, and the suite
 * fails closed when `PLATFORM_IT` is not `1` or `HOLO_HIVE_HOST` is unset.
 *
 *   PLATFORM_IT=1 HOLO_HIVE_HOST=<machine> \
 *     pnpm vitest run --project integration \
 *     packages/platform/tests/integration/hive/hive-commands.test.ts \
 *     -t "HIVE007-"
 *
 * Each case writes one `HIVE007 observation` line per fact it proved to
 * `$HIVE007_OBSERVATIONS` (default `/tmp/hive007-observations-<pid>.log`), because
 * the default Vitest reporter prints nothing for a passing case: the receipt —
 * the exact bytes of every refusal, the status and deliveries JSON, the host's
 * keyed router group list, the release the world runs and both machines'
 * planted-file checks — is that file, appended by the operator's own `cat`.
 *
 * Two cases carry FIX-HIVE-005-2. A systemd user manager that cannot be asked at
 * all (`env -u XDG_RUNTIME_DIR -u DBUS_SESSION_BUS_ADDRESS`) used to collapse into
 * `state: stopped` and into `hive_not_running`, because the unit's state was decided
 * from `is-enabled`'s stdout compared against `enabled` without ever asking whether
 * the question had been heard. Both cases run the same release from the world's own
 * `current/bin/holo` ON the host, with the manager removed, and print what came back
 * beside the same world's readable read.
 */
import { spawnSync } from 'node:child_process';
import { appendFileSync, chmodSync, existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { type HoloHiveResult, holoHive } from './harness/holo-hive';
import {
  hostExec,
  hostFileWrite,
  hostListing,
  openPrivateHive,
  type PrivateHive,
} from './harness/private-hive';

const PLATFORM_IT = process.env.PLATFORM_IT === '1';
const HOST = (process.env.HOLO_HIVE_HOST ?? '').trim();

const HERE = dirname(fileURLToPath(import.meta.url));
/** tests/integration/hive → the repository root. */
const REPO_ROOT = resolve(HERE, '../../../../..');
const HOLO_BIN = join(REPO_ROOT, 'bin', 'holo');

/**
 * Where the `holo` shim lives. Not `$TMPDIR`: on an operator's Mac that is the
 * agent-scratch cache, which the cache sweeper evicts under budget — and a
 * swept shim silently hands the gate's `holo` word to whatever else is on PATH
 * (this bit once during this task's own cycle). `/tmp` is a directory no sweep
 * owns, the same reason HIVE-004 stages its release under one.
 */
const SHIM_ROOT = '/tmp';

/** Where the gate's `holo` word resolves to: this repository's real `bin/holo`. */
let shimPath = '';

/** The receipt: one appended line per proved fact. */
const OBSERVATIONS =
  process.env.HIVE007_OBSERVATIONS ?? join(SHIM_ROOT, `hive007-observations-${process.pid}.log`);

/** Gate step 26's stdout, byte for byte. */
const HOST_NOT_SET_STDOUT = '{"error": "host_not_set", "setting": "HOLO_HIVE_HOST"}';
/** Gate step 26's stderr line, byte for byte. */
const HOST_NOT_SET_STDERR =
  "holo hive: host_not_set: HOLO_HIVE_HOST is not set, so no machine was contacted. Set it to the name of the hive's host as hc machine ls lists it, or to local on the host itself.";

/** Keys no failure output may hold: a silent host must never read as a count. */
const FORBIDDEN_COUNT_KEYS = ['"waiting"', '"failed"', '"delivered"', '"activeRuns"'];

/** The topic every `run` case uses; it is the gate's own question. */
const TOPIC = 'What limits does SQLite FTS5 place on bm25 ranking?';

/** The five verbs, with the argv an operator types for each. */
const VERBS: ReadonlyArray<{ readonly label: string; readonly argv: readonly string[] }> = [
  { label: 'status --json', argv: ['status', '--json'] },
  { label: 'deliveries --json', argv: ['deliveries', '--json'] },
  { label: 'start', argv: ['start'] },
  { label: 'stop', argv: ['stop'] },
  { label: 'run <topic>', argv: ['run', TOPIC] },
];

/** Gate step 4's reader, verbatim, with the host this run names. */
const GATE_STEP_4_READER = [
  `hs() { HOLO_HIVE_HOST=${HOST} holo hive status --json | python3 -c 'import json,sys; d=json.load(sys.stdin); print(d["host"], d["state"], "pid=%s" % d["pid"], d["router"]["state"], sorted(k for k,v in d["router"]["roles"].items() if v))'; }; hs`,
].join('\n');

/** Gate step 13's loop, verbatim; `holo` resolves to this repository's `bin/holo`. */
const GATE_STEP_13_LOOP = [
  "for c in 'status --json' 'deliveries --json' start stop; do",
  '  out=$(env -u HOLO_HIVE_HOST holo hive $c 2>&1); rc=$?;',
  '  echo "$c rc=$rc host_not_set=$(grep -q host_not_set <<<"$out" && echo yes || echo no) names_setting=$(grep -q HOLO_HIVE_HOST <<<"$out" && echo yes || echo no) counts=$(grep -q -E \'"(waiting|failed)"\' <<<"$out" && echo yes || echo no)";',
  'done',
].join('\n');

/**
 * The host's own keyed `/model/info` read, run on the host from the world's
 * release. It prints the router's answer status and the sorted group names and
 * nothing else: no address, no port, no key.
 */
const ROUTER_GROUPS_SOURCE = `import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

const home = homedir();
const document = JSON.parse(readFileSync(join(home, '.fleet', 'config.json'), 'utf8'));
const router = document.fleet.nodes[document.node_id].router;
const keyVariable = router.master_key_env;

let key = '';
for (const line of readFileSync(join(home, '.config', 'fleet', 'router.env'), 'utf8').split('\\n')) {
  const at = line.indexOf('=');
  if (at > 0 && line.slice(0, at).trim() === keyVariable) key = line.slice(at + 1).trim();
}
if (key === '') {
  process.stdout.write(JSON.stringify({ error: 'the router key is not in the host router env' }) + '\\n');
} else {
  const res = await fetch('http://127.0.0.1:' + String(router.port) + '/model/info', {
    headers: { accept: 'application/json', authorization: 'Bearer ' + key },
  });
  const body = await res.json();
  const groups = [...new Set(body.data.map((row) => row.model_name))].sort();
  process.stdout.write(JSON.stringify({ status: res.status, groups }) + '\\n');
}
`;

let world: PrivateHive;
let shimDir: string;
let bunPath: string;

function observe(kase: string, observation: Record<string, unknown>): void {
  appendFileSync(
    OBSERVATIONS,
    `HIVE007 observation ${JSON.stringify({ case: kase, ...observation })}\n`
  );
}

/** The whole of one command's result, for the receipt. */
function receipt(result: HoloHiveResult): Record<string, unknown> {
  return { status: result.status, stdout: result.stdout, stderr: result.stderr };
}

/** The world's home as a host shell script must spell it. */
function hostHome(): string {
  return homeOf(world);
}

/** One world's home as a host shell script must spell it: the host expands `$HOME`. */
function homeOf(target: PrivateHive): string {
  return `"$HOME/fulcrum-it/${target.runId}"`;
}

/** One shell word from any value: single quotes around it, inner quotes escaped. */
function shellQuoted(value: string): string {
  return `'${value.split("'").join(`'\\''`)}'`;
}

/** The `@@name` sections one host script printed, each body's trailing space removed. */
function hostSections(raw: string): Map<string, string> {
  const found = new Map<string, string>();
  let name = '';
  let body: string[] = [];
  const flush = (): void => {
    if (name !== '') found.set(name, body.join('\n'));
  };
  for (const line of raw.split('\n')) {
    const marker = /^@@([a-z]+)$/.exec(line.trim());
    if (marker !== null) {
      flush();
      name = marker[1] ?? '';
      body = [];
      continue;
    }
    if (name !== '') body.push(line);
  }
  flush();
  return found;
}

/** One verb run on the hive's host, from the world's own release, and what it said. */
interface HostLocalRun {
  readonly status: number;
  readonly stdout: string;
  readonly stderr: string;
  /** What the two streams and the exit status were, as one block, for the receipt. */
  readonly raw: string;
}

/**
 * Runs one `holo hive` verb ON the hive's host, from the world's own release, with
 * exactly the environment HIVE-007's transport gives a host-side verb
 * (`hive-host.ts`: `HOLO_HIVE_HOST=local`, `HOLO_HIVE_HOST_NAME=<typed>`,
 * `HOLO_HIVE_HOME=<home>`) — and with the named environment keys removed.
 *
 * Removing `XDG_RUNTIME_DIR` and `DBUS_SESSION_BUS_ADDRESS` is how a person meets a
 * host whose systemd user manager cannot be asked at all: the same release, the same
 * home, one unreachable bus. Everything else about the call is the operator's own.
 */
function hostLocalHive(
  target: PrivateHive,
  argv: readonly string[],
  options: { readonly clear?: readonly string[]; readonly stdin?: string } = {}
): HostLocalRun {
  const home = homeOf(target);
  const env = [
    'env',
    ...(options.clear ?? []).map((name) => `-u ${name}`),
    'HOLO_HIVE_HOST=local',
    `HOLO_HIVE_HOST_NAME=${HOST}`,
    `HOLO_HIVE_HOME=${home}`,
  ].join(' ');
  const verb = `${home}/current/bin/holo hive ${argv.join(' ')}`;
  const invocation =
    options.stdin === undefined
      ? `${env} ${verb}`
      : `printf '%s' ${shellQuoted(options.stdin)} | ${env} ${verb}`;
  const script = [
    `cd ${home} || exit 1`,
    'out=$(mktemp) && err=$(mktemp) || exit 1',
    `${invocation} > "$out" 2> "$err"; rc=$?`,
    'printf \'@@exit\\n%s\\n\' "$rc"',
    'printf \'@@stdout\\n%s\\n\' "$(base64 -w0 < "$out")"',
    'printf \'@@stderr\\n%s\\n\' "$(base64 -w0 < "$err")"',
    'rm -f "$out" "$err"',
  ].join('\n');

  const call = target.hostExec(script, { timeoutS: 120 });
  const sections = hostSections(call.stdout);
  const answered = (sections.get('exit') ?? '').trim();
  const decoded = (name: string): string => {
    const encoded = (sections.get(name) ?? '').trim();
    return encoded === '' ? '' : Buffer.from(encoded, 'base64').toString('utf8');
  };
  return {
    status: /^[0-9]+$/.test(answered) ? Number(answered) : call.status,
    stdout: decoded('stdout'),
    stderr: decoded('stderr'),
    raw: `${call.stdout}${call.stderr === '' ? '' : `\n${call.stderr}`}`,
  };
}

function resolveBun(): string {
  const configured = process.env.BUN_BIN;
  if (configured !== undefined && configured !== '') return configured;
  const found = spawnSync('which', ['bun'], { encoding: 'utf8' });
  const path = (found.stdout ?? '').trim();
  if (path === '') {
    throw new Error('bun is not on PATH: these cases start the real hive release with it');
  }
  return path;
}

/** Runs one shell script here, with `holo` resolving to this repository's bin/holo. */
function runShell(script: string, env: NodeJS.ProcessEnv, cwd: string) {
  return spawnSync('bash', ['-c', script], {
    cwd,
    encoding: 'utf8',
    env: { ...process.env, PATH: `${shimDir}:${process.env.PATH ?? ''}`, ...env },
  });
}

function expectNoCountKeys(label: string, result: HoloHiveResult): void {
  const both = `${result.stdout}\n${result.stderr}`;
  for (const key of FORBIDDEN_COUNT_KEYS) {
    expect(both, `${label}: holds ${key}`).not.toContain(key);
  }
}

function expectHostNotSet(label: string, result: HoloHiveResult): void {
  expect(result.status, `${label}: exit code`).toBe(2);
  expect(result.stdout.trimEnd(), `${label}: stdout`).toBe(HOST_NOT_SET_STDOUT);
  expect(result.stderr.trimEnd(), `${label}: stderr`).toBe(HOST_NOT_SET_STDERR);
  expectNoCountKeys(label, result);
}

describe('HIVE-007 — holo hive checks its host setting first, then reads the hive through Herdr', () => {
  beforeAll(() => {
    if (!PLATFORM_IT) {
      throw new Error(
        'PLATFORM_IT=1 is required: these cases drive the real hive CLI against the real hive host and never skip.'
      );
    }
    if (HOST === '') {
      throw new Error(
        'HOLO_HIVE_HOST is not set: name the hive host (its Herdr machine name, or `local`) so these cases can reach it.'
      );
    }

    bunPath = resolveBun();

    // `holo` resolving to this repository's `bin/holo`, so gate steps 4 and 13 run
    // byte for byte with their own word for the CLI.
    shimDir = mkdtempSync(join(SHIM_ROOT, 'hive007-path-'));
    shimPath = join(shimDir, 'holo');
    writeFileSync(shimPath, `#!/usr/bin/env bash\nexec '${HOLO_BIN}' "$@"\n`, 'utf8');
    chmodSync(shimPath, 0o755);

    world = openPrivateHive({ seed: false });
  }, 1_800_000);

  afterAll(() => {
    try {
      world?.close();
    } finally {
      if (shimDir !== undefined) rmSync(shimDir, { recursive: true, force: true });
    }
  }, 600_000);

  it('HIVE007-host-not-set — with no host setting every verb refuses by name on this machine, prints no count and contacts nothing', () => {
    // The ten commands: five verbs with the setting removed, then five with it empty.
    const unset: Record<string, unknown>[] = [];
    for (const verb of VERBS) {
      const result = holoHive(verb.argv, { home: world.home, env: { HOLO_HIVE_HOST: undefined } });
      expectHostNotSet(`${verb.label} (removed)`, result);
      unset.push({ verb: verb.label, setting: 'removed', ...receipt(result) });
    }
    const empty: Record<string, unknown>[] = [];
    for (const verb of VERBS) {
      const result = holoHive(verb.argv, { home: world.home, env: { HOLO_HIVE_HOST: '' } });
      expectHostNotSet(`${verb.label} (empty)`, result);
      empty.push({ verb: verb.label, setting: 'empty', ...receipt(result) });
    }

    // The gate's own word for the CLI must be this repository's `bin/holo`; a
    // shim the operator's cache sweep removed would silently test another checkout.
    const resolved = runShell('command -v holo', {}, SHIM_ROOT);
    expect(resolved.status, `command -v holo: ${resolved.stderr}`).toBe(0);
    expect(resolved.stdout.trim()).toBe(shimPath);

    // Gate step 13's loop, verbatim.
    const loop = runShell(
      GATE_STEP_13_LOOP,
      { HOLO_HIVE_HOST: HOST, HOLO_HIVE_HOME: world.home },
      SHIM_ROOT
    );
    expect(loop.status, `gate step 13's loop: ${loop.stderr}`).toBe(0);
    expect(loop.stdout.trimEnd().split('\n')).toEqual([
      'status --json rc=2 host_not_set=yes names_setting=yes counts=no',
      'deliveries --json rc=2 host_not_set=yes names_setting=yes counts=no',
      'start rc=2 host_not_set=yes names_setting=yes counts=no',
      'stop rc=2 host_not_set=yes names_setting=yes counts=no',
    ]);

    // Every one of the ten commands was refused here, so nothing reached the host.
    observe('host-not-set', {
      commands: [...unset, ...empty],
      gateStep13: loop.stdout.trimEnd().split('\n'),
      gateStep13Exit: loop.status,
    });

    // The world is untouched: still stopped, no unit holding the run id, no run row.
    const status = holoHive(['status', '--json'], { home: world.home });
    expect(status.status, `status with the host restored: ${status.stderr}`).toBe(0);
    const parsed = JSON.parse(status.stdout) as Record<string, unknown>;
    expect(parsed['state']).toBe('stopped');

    const listing = hostListing(world.runId);
    expect(listing.units.filter((line) => line.includes(world.runId))).toEqual([]);
    expect(listing.unitFiles.filter((line) => line.includes(world.runId))).toEqual([]);

    const runs = world.hostPsql('select count(*) from hive_runs');
    expect(runs.status, `select count(*) from hive_runs: ${runs.stderr}`).toBe(0);
    expect(runs.stdout.trim()).toBe('0');

    observe('host-not-set read back', {
      state: parsed['state'],
      host: parsed['host'],
      unitsHoldingRunId: listing.units.filter((line) => line.includes(world.runId)),
      unitFilesHoldingRunId: listing.unitFiles.filter((line) => line.includes(world.runId)),
      hiveRunsCount: runs.stdout.trim(),
    });
  }, 900_000);

  it('HIVE007-status-deliveries-read — status and deliveries read the hive on its host, and a home with no release is named', async () => {
    const status = holoHive(['status', '--json'], { home: world.home });
    expect(status.status, `status --json: ${status.stderr}`).toBe(0);

    const parsed = JSON.parse(status.stdout) as Record<string, unknown>;
    // TC-4 — the nine keys, in the fixed order.
    expect(Object.keys(parsed)).toEqual([
      'host',
      'state',
      'pid',
      'version',
      'router',
      'activeRuns',
      'waiting',
      'missionTemplates',
      'registeredJobs',
    ]);
    expect(parsed['host']).toBe(HOST);
    expect(parsed['state']).toBe('stopped');
    expect(parsed['pid']).toBeNull();
    expect(parsed['activeRuns']).toBe(0);
    expect(parsed['waiting']).toBe(0);
    expect(parsed['missionTemplates']).toEqual([]);
    expect(parsed['registeredJobs']).toEqual([]);

    // `version` is the release `<home>/current` names, read on the host itself.
    const release = hostExec(`readlink ${hostHome()}/current`);
    expect(release.status, `readlink <home>/current: ${release.stderr}`).toBe(0);
    const releaseId = release.stdout.trim().split('/').pop();
    expect(releaseId).toBeTruthy();
    expect(parsed['version']).toBe(releaseId);

    // TC-5 — the roles come from the host's own keyed `/model/info`, read there.
    // `hc file write` resolves a `~/` path itself, so the write uses that form and
    // the run uses the shell's own `$HOME`.
    const written = hostFileWrite(`${world.home}/router-groups.ts`, ROUTER_GROUPS_SOURCE);
    expect(written.status, `writing the router probe: ${written.stderr}`).toBe(0);
    const read = hostExec(`cd ${hostHome()}/current && bun ${hostHome()}/router-groups.ts`, {
      timeoutS: 120,
    });
    expect(read.status, `the host's keyed /model/info read: ${read.stderr}`).toBe(0);
    const routerAnswer = JSON.parse(read.stdout.trim().split('\n').pop() ?? '{}') as {
      status: number;
      groups: string[];
    };
    expect(routerAnswer.status).toBe(200);
    const router = parsed['router'] as { state: string; roles: Record<string, boolean> };
    expect(router.state).toBe('ready');
    for (const role of ['divergent', 'convergent', 'embed']) {
      expect(router.roles[role], `role ${role} against the keyed group list`).toBe(
        routerAnswer.groups.includes(role)
      );
      expect(router.roles[role], `role ${role} is served by the host's router`).toBe(true);
    }

    // Gate step 4's reader, verbatim.
    const readerResolved = runShell('command -v holo', {}, SHIM_ROOT);
    expect(readerResolved.stdout.trim()).toBe(shimPath);
    const reader = runShell(GATE_STEP_4_READER, { HOLO_HIVE_HOME: world.home }, SHIM_ROOT);
    expect(reader.status, `gate step 4's reader: ${reader.stderr}`).toBe(0);
    const readerLine = reader.stdout.trim();
    expect(readerLine).toBe(`${HOST} stopped pid=None ready ['convergent', 'divergent', 'embed']`);

    // deliveries: exactly three keys, and a never-started hive waits for nothing.
    const deliveries = holoHive(['deliveries', '--json'], { home: world.home });
    expect(deliveries.status, `deliveries --json: ${deliveries.stderr}`).toBe(0);
    const deliveryFacts = JSON.parse(deliveries.stdout) as Record<string, unknown>;
    expect(Object.keys(deliveryFacts)).toEqual(['host', 'waiting', 'deliveries']);
    expect(deliveryFacts).toEqual({ host: HOST, waiting: 0, deliveries: [] });

    observe('status-deliveries-read', {
      status: parsed,
      statusRaw: status.stdout,
      releaseId,
      releaseReadlink: release.stdout.trim(),
      routerAnswer,
      gateStep4Reader: readerLine,
      deliveries: deliveryFacts,
      deliveriesRaw: deliveries.stdout,
    });

    // TC-6 — a home with no release is named, and prints no count.
    const absentHome = `~/fulcrum-it/${world.runId}-absent`;
    const absent = holoHive(['status', '--json'], { home: absentHome });
    expect(absent.status, `status on a home with no release: ${absent.stderr}`).toBe(1);
    expect(absent.stdout.trimEnd()).toBe(
      `{"error": "hive_not_installed", "host": "${HOST}", "home": "${absentHome}"}`
    );
    expect(absent.stderr.trimEnd()).toBe(
      `holo hive: hive_not_installed: no hive release is installed at ${absentHome} on ${HOST}. Ship one with scripts/hive-release.sh.`
    );
    expectNoCountKeys('status on a home with no release', absent);

    observe('status-deliveries-read absent home', {
      home: absentHome,
      ...receipt(absent),
    });
  }, 900_000);

  it('HIVE007-unreachable-host-named — every verb names a host Herdr cannot reach, fails, and prints no count', () => {
    const absentName = `hive-it-absent-${world.runId}`;

    // The name really is one the operator's own Herdr core does not know.
    const machines = spawnSync('hc', ['machine', 'ls', '--json'], { encoding: 'utf8' });
    expect(machines.status, `hc machine ls --json: ${machines.stderr}`).toBe(0);
    const known = (JSON.parse(machines.stdout) as { machines: { name: string }[] }).machines.map(
      (machine) => machine.name
    );
    expect(known).not.toContain(absentName);

    const unreachable: Record<string, unknown>[] = [];
    for (const verb of VERBS) {
      const result = holoHive(verb.argv, {
        home: world.home,
        env: { HOLO_HIVE_HOST: absentName },
      });
      expect(result.status, `${verb.label}: exit code`).toBe(3);
      expect(result.stdout.trimEnd(), `${verb.label}: stdout`).toBe(
        `{"error": "host_unreachable", "host": "${absentName}", "why": "machine_unknown"}`
      );
      expect(result.stderr.trimEnd(), `${verb.label}: stderr`).toBe(
        `holo hive: host_unreachable: Herdr knows no machine named ${absentName}, so no counts are shown. List the machines it knows with: hc machine ls`
      );
      expectNoCountKeys(verb.label, result);
      // Herdr's own words are never printed, and its own exit code is never relayed.
      expect(`${result.stdout}${result.stderr}`).not.toContain('unknown machine');
      unreachable.push({ verb: verb.label, ...receipt(result) });
    }

    // TC-9 — no `hc` on PATH is named, and no machine is contacted.
    const noHerdr = holoHive(['status', '--json'], {
      home: world.home,
      env: { PATH: '/usr/bin:/bin', BUN_BIN: bunPath },
    });
    expect(noHerdr.status, 'status with no hc on PATH: exit code').toBe(2);
    expect(noHerdr.stdout.trimEnd()).toBe('{"error": "herdr_not_found"}');
    expect(noHerdr.stderr.trimEnd()).toBe(
      "holo hive: herdr_not_found: the hc command was not found on this machine, so no machine was contacted. Put Herdr's hc on PATH."
    );
    expectNoCountKeys('status with no hc on PATH', noHerdr);

    observe('unreachable-host-named', {
      absentName,
      machinesHerdrKnows: known,
      unreachable,
      noHerdr: receipt(noHerdr),
    });

    // The same commands report real counts once a host that answers is named.
    const status = holoHive(['status', '--json'], { home: world.home });
    expect(status.status, `status against the real host: ${status.stderr}`).toBe(0);
    const deliveries = holoHive(['deliveries', '--json'], { home: world.home });
    expect(deliveries.status, `deliveries against the real host: ${deliveries.stderr}`).toBe(0);
    expect(JSON.parse(deliveries.stdout)).toMatchObject({ host: HOST, waiting: 0 });

    observe('unreachable-host-named real host', {
      status: receipt(status),
      deliveries: receipt(deliveries),
    });
  }, 900_000);

  it('HIVE007-transport-safe — no hostile setting or topic runs anything on either machine, and a stopped hive refuses a run', () => {
    const injectionDir = mkdtempSync(join(SHIM_ROOT, 'hive007-inject-'));
    const injected = join(injectionDir, 'hive-injected');
    const hostileHost = `-oProxyCommand=touch ${injected}`;

    // TC-10 — a host value that is not a machine name is refused, never echoed.
    const hostile = holoHive(['status', '--json'], {
      home: world.home,
      env: { HOLO_HIVE_HOST: hostileHost },
    });
    expect(hostile.status, 'hostile host: exit code').toBe(2);
    expect(hostile.stdout.trimEnd()).toBe('{"error": "host_invalid", "setting": "HOLO_HIVE_HOST"}');
    expect(hostile.stderr.trimEnd()).toBe(
      'holo hive: host_invalid: HOLO_HIVE_HOST is not a machine name hc machine ls could list, so no machine was contacted.'
    );
    expect(`${hostile.stdout}${hostile.stderr}`).not.toContain('ProxyCommand');
    expect(existsSync(injected), `${injected} was created on this machine`).toBe(false);

    // A home holding a quote is refused the same way, and its value never printed.
    const hostileHome = `${world.home}'x`;
    const badHome = holoHive(['status', '--json'], { home: hostileHome });
    expect(badHome.status, 'hostile home: exit code').toBe(2);
    expect(badHome.stdout.trimEnd()).toBe('{"error": "home_invalid", "setting": "HOLO_HIVE_HOME"}');
    expect(badHome.stderr.trimEnd()).toBe(
      'holo hive: home_invalid: HOLO_HIVE_HOME must be ~/ or / followed by letters, digits, dots, dashes, underscores or slashes, so no machine was contacted.'
    );
    expect(`${badHome.stdout}${badHome.stderr}`).not.toContain(hostileHome);
    expect(`${badHome.stdout}${badHome.stderr}`).not.toContain(`${world.runId}'x`);

    // TC-11 — a topic holding a quote and `touch` runs nothing: the hive is stopped.
    const hostileTopic = "x'; touch ~/hive-injected; echo '";
    const run = holoHive(['run', hostileTopic], { home: world.home });
    expect(run.status, 'run on a stopped hive: exit code').toBe(1);
    const runFacts = JSON.parse(run.stdout) as Record<string, unknown>;
    expect(runFacts['error']).toBe('hive_not_running');
    expect(runFacts['host']).toBe(HOST);
    expect(run.stderr.trimEnd()).toBe(
      `holo hive: hive_not_running: the hive on ${HOST} is stopped, so the run was not started. Start it with: holo hive start`
    );
    expectNoCountKeys('run on a stopped hive', run);

    // Neither machine holds the planted file, and the world recorded no run.
    const plantedHere = existsSync(injected);
    const plantedThere = hostExec('test -e "$HOME/hive-injected"');
    expect(plantedHere, `${injected} exists on this machine`).toBe(false);
    expect(plantedThere.status, 'test -e ~/hive-injected on the host').toBe(1);
    expect(plantedThere.stdout.trim()).toBe('');

    const runs = world.hostPsql('select count(*) from hive_runs');
    expect(runs.status, `select count(*) from hive_runs: ${runs.stderr}`).toBe(0);
    expect(runs.stdout.trim()).toBe('0');

    observe('transport-safe', {
      hostileHost: receipt(hostile),
      hostileHome: receipt(badHome),
      hostileTopic: receipt(run),
      plantedHere,
      plantedOnHost: { status: plantedThere.status, stdout: plantedThere.stdout.trim() },
      hiveRunsCount: runs.stdout.trim(),
    });

    rmSync(injectionDir, { recursive: true, force: true });
  }, 900_000);

  it('FIX-HIVE-005-2-status-names-an-unaskable-unit-instead-of-a-stopped-hive — a hive that is running reads idle, and a manager that cannot be asked is a named refusal', () => {
    const own = openPrivateHive({ seed: false });
    try {
      // ── the world's own hive, running, and the readable read of it ──
      const started = holoHive(['start'], { home: own.home, timeoutMs: 300_000 });
      expect(started.status, `holo hive start said: ${started.stdout}${started.stderr}`).toBe(0);
      expect(started.stdout.trimEnd()).toMatch(
        new RegExp(`^started hive on ${HOST} \\(pid [1-9][0-9]*, version ${own.runId}-a\\)$`)
      );

      const readable = holoHive(['status', '--json'], { home: own.home });
      expect(readable.status, `the readable status read: ${readable.stderr}`).toBe(0);
      const facts = JSON.parse(readable.stdout) as Record<string, unknown>;
      expect(facts['state'], `the hive just started read ${String(facts['state'])}`).toBe('idle');
      expect(Number(facts['pid']), 'the readable read names no pid').toBeGreaterThan(0);
      expect(facts['version'], 'the readable read names another release').toBe(`${own.runId}-a`);

      // ── the same release, on the host, with the user manager unaskable ──
      const unit = own.unit;
      const unitName = `fulcrum-hive.${own.runId}.service`;
      expect(unit).toBe(unitName);
      const unaskable = hostLocalHive(own, ['status', '--json'], {
        clear: ['XDG_RUNTIME_DIR', 'DBUS_SESSION_BUS_ADDRESS'],
      });

      // TC-1 — one single-line object, three keys in this order, exit 1.
      expect(
        unaskable.status,
        `the unaskable read exited ${String(unaskable.status)}: ${unaskable.stdout}${unaskable.stderr}`
      ).toBe(1);
      const refused = unaskable.stdout.trimEnd();
      expect(refused.split('\n').length, `stdout was not one line: ${refused}`).toBe(1);
      expect(refused).toBe(
        `{"error": "hive_unit_unreadable", "host": "${HOST}", "unit": "${unitName}"}`
      );
      const told = JSON.parse(refused) as Record<string, unknown>;
      expect(Object.keys(told), 'the refusal is not the three keys in order').toEqual([
        'error',
        'host',
        'unit',
      ]);
      // No state, no pid, no count, no router: an unread unit is not a stopped hive.
      for (const key of ['state', 'pid', 'activeRuns', 'waiting', 'router', 'version']) {
        expect(Object.hasOwn(told, key), `the refusal carries ${key}`).toBe(false);
      }
      expectNoCountKeys('the unaskable status read', unaskable);

      // TC-2 — one stderr line, naming the host, the unit and the remedy.
      const refusalLines = unaskable.stderr.trimEnd().split('\n');
      expect(refusalLines.length, `stderr was not one line: ${unaskable.stderr}`).toBe(1);
      expect(refusalLines[0]).toBe(
        `holo hive: hive_unit_unreadable: the systemd user manager on ${HOST} could not say whether ${unitName} is enabled, so the hive's state is unknown and no counts are shown. Check it there with: systemctl --user is-enabled ${unitName}`
      );

      // TC-3 — the operator's own read, after the refusal, is the bytes it was.
      const again = holoHive(['status', '--json'], { home: own.home });
      expect(again.status, `the readable read after the refusal: ${again.stderr}`).toBe(0);
      expect(again.stdout, 'the refusal changed what the operator reads of this hive').toBe(
        readable.stdout
      );

      observe('FIX-HIVE-005-2 status-names-an-unaskable-unit', {
        world: own.runId,
        unit: unitName,
        startLine: started.stdout.trimEnd(),
        readableRaw: readable.stdout,
        readable: { state: facts['state'], pid: facts['pid'], version: facts['version'] },
        hostExecEnv: 'env -u XDG_RUNTIME_DIR -u DBUS_SESSION_BUS_ADDRESS',
        unaskableRefusal: receipt(unaskable),
        unaskableRaw: unaskable.raw,
        readableAfterRefusal: receipt(again),
        byteIdentical: again.stdout === readable.stdout,
      });
    } finally {
      own.close();
    }
  }, 1_800_000);

  it('FIX-HIVE-005-2-run-names-an-unaskable-unit-instead-of-a-stopped-hive — a not-found unit still refuses hive_not_running, and only a manager that cannot be asked is hive_unit_unreadable', () => {
    const unitName = `fulcrum-hive.${world.runId}.service`;

    // ── TC-4: a not-found unit is an answer, not a refusal ──
    const readableStatus = holoHive(['status', '--json'], { home: world.home });
    expect(readableStatus.status, `the readable status read: ${readableStatus.stderr}`).toBe(0);
    const stoppedFacts = JSON.parse(readableStatus.stdout) as Record<string, unknown>;
    expect(stoppedFacts['state'], 'a never-started world is not stopped').toBe('stopped');
    expect(stoppedFacts['pid']).toBeNull();

    // ── TC-5: a readable stopped hive still refuses the run, in the same bytes ──
    const readableRun = holoHive(['run', '--enqueue', TOPIC], {
      home: world.home,
      timeoutMs: 90_000,
    });
    expect(readableRun.status, `the readable enqueue: ${readableRun.stdout}`).toBe(1);
    expect(readableRun.stdout.trimEnd()).toBe(`{"error": "hive_not_running", "host": "${HOST}"}`);
    expect(readableRun.stderr.trimEnd()).toBe(
      `holo hive: hive_not_running: the hive on ${HOST} is stopped, so the run was not started. Start it with: holo hive start`
    );
    expectNoCountKeys('the readable enqueue', readableRun);

    // ── TC-6: the same enqueue on the host, with the user manager unaskable ──
    const unaskable = hostLocalHive(world, ['run', '--enqueue', '--json'], {
      clear: ['XDG_RUNTIME_DIR', 'DBUS_SESSION_BUS_ADDRESS'],
      stdin: JSON.stringify({ topic: TOPIC }),
    });
    expect(
      unaskable.status,
      `the unaskable enqueue exited ${String(unaskable.status)}: ${unaskable.stdout}${unaskable.stderr}`
    ).toBe(1);
    const refused = unaskable.stdout.trimEnd();
    expect(refused.split('\n').length, `stdout was not one line: ${refused}`).toBe(1);
    expect(refused).toBe(
      `{"error": "hive_unit_unreadable", "host": "${HOST}", "unit": "${unitName}"}`
    );
    expect(Object.keys(JSON.parse(refused) as Record<string, unknown>)).toEqual([
      'error',
      'host',
      'unit',
    ]);
    const refusalLines = unaskable.stderr.trimEnd().split('\n');
    expect(refusalLines.length, `stderr was not one line: ${unaskable.stderr}`).toBe(1);
    expect(refusalLines[0]).toBe(
      `holo hive: hive_unit_unreadable: the systemd user manager on ${HOST} could not say whether ${unitName} is enabled, so the hive's state is unknown and no counts are shown. Check it there with: systemctl --user is-enabled ${unitName}`
    );
    expectNoCountKeys('the unaskable enqueue', unaskable);

    // ── neither refusal recorded anything ──
    const counted = world.hostPsql(
      "select (select count(*) from hive_runs)::text || '|' || (select count(*) from mission_runs)::text"
    );
    expect(counted.status, `reading the two counts: ${counted.stderr}`).toBe(0);
    expect(counted.stdout.trim(), 'a refusal recorded a run').toBe('0|0');

    observe('FIX-HIVE-005-2 run-names-an-unaskable-unit', {
      world: world.runId,
      unit: unitName,
      readableStatus: { state: stoppedFacts['state'], pid: stoppedFacts['pid'] },
      readableStatusRaw: readableStatus.stdout,
      readableRun: receipt(readableRun),
      hostExecEnv: 'env -u XDG_RUNTIME_DIR -u DBUS_SESSION_BUS_ADDRESS',
      unaskableRun: receipt(unaskable),
      unaskableRaw: unaskable.raw,
      counts: counted.stdout.trim(),
    });
  }, 900_000);
});
