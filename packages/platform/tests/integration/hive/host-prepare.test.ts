/**
 * HIVE-002 — the hive's host, prepared once and shipped to.
 *
 * Every case reaches the REAL host named by `HOLO_HIVE_HOST` through the real
 * Herdr client `hc exec` (or `sh -c` when the host is `local`): its Docker
 * container `fulcrum-hive-pg`, its systemd user unit running the keyed LiteLLM
 * router, the pool machines' model servers behind that router, and the real
 * `scripts/hive-host-prepare.sh` / `scripts/hive-release.sh`.
 *
 * No mock, no stub, no skip: the suite fails closed when `PLATFORM_IT` is not
 * `1`, when `HOLO_HIVE_HOST` is unset, or when the host does not answer.
 *
 *   PLATFORM_IT=1 HOLO_HIVE_HOST=kamino \
 *     pnpm vitest run --project integration packages/platform/tests/integration/hive/host-prepare.test.ts
 *
 * The key never leaves the host's own shell: every command that needs it loads
 * `~/.config/fleet/router.env` on the host and prints only what it was asked for.
 * The private home `~/fulcrum-it/<run>` is removed on every terminal path.
 */
import { spawnSync } from 'node:child_process';
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readlinkSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const PLATFORM_IT = process.env.PLATFORM_IT === '1';
const HOST = (process.env.HOLO_HIVE_HOST ?? '').trim();
const IS_LOCAL = HOST === 'local';

const TEST_DIR = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(TEST_DIR, '../../../../..');
const PREPARE_SCRIPT = join(REPO_ROOT, 'scripts/hive-host-prepare.sh');
const RELEASE_SCRIPT = join(REPO_ROOT, 'scripts/hive-release.sh');

const RUN = `hive${Date.now().toString(36)}${Math.floor(Math.random() * 1e6).toString(36)}`;
const PRIVATE_HOME = `~/fulcrum-it/${RUN}`;
const HOST_TMP = `/tmp/hive-it-${RUN}`;

/** Expand a leading `~/` inside the host's shell: `hc` never expands a `~`. */
const HOME_SH = 'case $1 in "~/"*) h="$HOME/${1#\\~/}";; *) h=$1;; esac';

const HOST_TIMEOUT_MS = 600_000;
const OPERATOR_TMP = mkdtempSync(join(tmpdir(), 'hive-it-'));

interface Call {
  status: number | null;
  stdout: string;
  stderr: string;
}

interface CallOptions {
  input?: string;
  env?: NodeJS.ProcessEnv;
  timeoutMs?: number;
}

function spawnCall(command: string, argv: string[], options: CallOptions = {}): Call {
  const result = spawnSync(command, argv, {
    encoding: 'utf8',
    input: options.input,
    env: options.env ?? process.env,
    maxBuffer: 32 * 1024 * 1024,
    timeout: options.timeoutMs ?? HOST_TIMEOUT_MS,
    stdio: [options.input === undefined ? 'ignore' : 'pipe', 'pipe', 'pipe'],
  });
  return { status: result.status, stdout: result.stdout ?? '', stderr: result.stderr ?? '' };
}

/** One host call: the real `hc exec --on <host>`, or `sh -c` for `local`. */
function onHost(script: string, args: string[] = [], options: CallOptions = {}): Call {
  if (IS_LOCAL) {
    return spawnCall('sh', ['-c', script, 'sh', ...args], options);
  }
  return spawnCall(
    'hc',
    [
      'exec',
      ...(options.input === undefined ? [] : ['-i']),
      '--on',
      HOST,
      '--timeout',
      '600',
      '--',
      'sh',
      '-c',
      script,
      'sh',
      ...args,
    ],
    options
  );
}

/** Run one of the task's own scripts on the operator's machine, as the operator does. */
function runScript(
  script: string,
  args: string[],
  options: { env?: NodeJS.ProcessEnv; timeoutMs?: number } = {}
): Call {
  return spawnCall('bash', [script, ...args], {
    env: options.env ?? process.env,
    timeoutMs: options.timeoutMs ?? HOST_TIMEOUT_MS,
  });
}

/** Run an argv under `strace`, recording the same call classes the `hc` wrapper records. */
function runStraced(
  argv: string[],
  recordDir: string,
  options: { env?: NodeJS.ProcessEnv; timeoutMs?: number } = {}
): Call {
  const out = join(
    recordDir,
    `${process.pid}-${Date.now()}-${Math.floor(Math.random() * 1e6)}.strace`
  );
  return spawnCall('strace', ['-f', '-e', 'trace=connect,sendto,sendmsg', '-o', out, ...argv], {
    env: options.env ?? process.env,
    timeoutMs: options.timeoutMs ?? HOST_TIMEOUT_MS,
  });
}

function operatorEnv(extra: NodeJS.ProcessEnv = {}): NodeJS.ProcessEnv {
  return { ...process.env, HOLO_HIVE_HOST: HOST, ...extra };
}

interface FleetDocument {
  node_id: string;
  fleet: {
    tailnet_suffix: string;
    roles: Record<string, { weights: string; kind: string }>;
    nodes: Record<
      string,
      {
        router?: { port?: number };
        servers?: Record<string, { port: number; serves?: Record<string, number> }>;
      }
    >;
  };
}

function readFleetDocument(): FleetDocument {
  const call = onHost('cat "$HOME/.fleet/config.json"');
  expect(call.status, `the host's fleet document: ${call.stderr}`).toBe(0);
  return JSON.parse(call.stdout) as FleetDocument;
}

function isLoopback(address: string): boolean {
  return address === '::1' || address.startsWith('127.') || address.startsWith('::ffff:127.');
}

interface Record {
  files: number;
  tracedLines: number;
  addresses: string[];
  outsideLoopback: string[];
}

/** Read the host-side `strace` records one phase left behind. */
function readRecord(dir: string): Record {
  const listing = onHost('ls -1 "$1"/*.strace 2>/dev/null | wc -l', [dir]);
  const raw = onHost('cat "$1"/*.strace 2>/dev/null || true', [dir]).stdout;
  const tracedLines = raw
    .split('\n')
    .filter((line) => /connect\(|sendto\(|sendmsg\(/.test(line)).length;
  const addresses = [
    ...new Set(
      Array.from(
        raw.matchAll(/sin_addr=inet_addr\("([0-9.]+)"\)|inet_pton\(AF_INET6, "([0-9a-fA-F:.]+)"/g)
      ).map((match) => match[1] ?? match[2])
    ),
  ];
  return {
    files: Number(listing.stdout.trim().split('\n')[0] ?? '0'),
    tracedLines,
    addresses,
    outsideLoopback: addresses.filter((address) => !isLoopback(address)),
  };
}

/**
 * Every case that needs the host calls this first: unset is an error naming the
 * variable, and a silent host is an error naming the machine. HIVE-HOST-NOT-SET
 * runs on the operator's machine alone, so it needs neither.
 */
function requireHost(): void {
  if (!HOST) {
    throw new Error(
      'HOLO_HIVE_HOST is not set: name the hive host (its Herdr machine name, or `local`) so the cases can reach it.'
    );
  }
  const probe = onHost('true', [], { timeoutMs: 120_000 });
  if (probe.status !== 0) {
    throw new Error(`HOLO_HIVE_HOST=${HOST} did not answer through Herdr: ${probe.stderr.trim()}`);
  }
}

describe('HIVE-002 — the hive host is prepared once and takes releases', () => {
  beforeAll(() => {
    if (!PLATFORM_IT) {
      throw new Error(
        'PLATFORM_IT=1 is required: these cases prepare and ship to the real hive host and never skip.'
      );
    }
  });

  afterAll(() => {
    if (HOST) {
      // The only change this suite may leave on a prepared host is a prepare
      // re-run that changes nothing; its private home goes on every path, so the
      // removal is read back and retried once rather than assumed.
      for (let attempt = 0; attempt < 2; attempt += 1) {
        onHost(
          `${HOME_SH}; rm -rf "$h"; rmdir "$(dirname "$h")" 2>/dev/null || true`,
          [PRIVATE_HOME],
          { timeoutMs: 300_000 }
        );
        const gone = onHost(`${HOME_SH}; test -e "$h" && echo present || echo absent`, [
          PRIVATE_HOME,
        ]);
        if (gone.stdout.trim() === 'absent') break;
      }
      onHost('rm -rf "$1"', [HOST_TMP], { timeoutMs: 120_000 });
    }
    rmSync(OPERATOR_TMP, { recursive: true, force: true });
  }, 300_000);

  it('HIVE-HOST-PREPARE — the prepared host serves the fleet document’s three roles from its pool on loopback, and a second prepare changes nothing', () => {
    requireHost();
    const fleet = readFleetDocument();
    const router = fleet.fleet.nodes[fleet.node_id]?.router as
      | { port: number; master_key_env: string; node_set: string[] }
      | undefined;
    expect(router, `${fleet.node_id} names no router in the host's fleet document`).toBeDefined();
    const { port, master_key_env: keyEnv, node_set: nodeSet } = router!;
    const roles = Object.keys(fleet.fleet.roles).sort();
    expect(roles.length).toBeGreaterThan(0);

    // The document is the only source of the expected pairs.
    const expectedPairs: string[] = [];
    for (const role of roles) {
      for (const machine of nodeSet) {
        const servers = fleet.fleet.nodes[machine]?.servers ?? {};
        for (const server of Object.values(servers)) {
          if (server.serves?.[role]) {
            expectedPairs.push(
              `${role}|http://${machine}.${fleet.fleet.tailnet_suffix}:${server.port}/v1`
            );
          }
        }
      }
    }
    expectedPairs.sort();

    const keyed = onHost(
      [
        'set -e',
        'set -a',
        '. "$HOME/.config/fleet/router.env"',
        'set +a',
        'k=$(printenv "$1")',
        '[ -n "$k" ]',
        'curl -s -m 10 -H "Authorization: Bearer $k" "http://127.0.0.1:$2/model/info"',
      ].join('\n'),
      [keyEnv, String(port)]
    );
    expect(keyed.status, `keyed /model/info: ${keyed.stderr}`).toBe(0);
    const listed = JSON.parse(keyed.stdout) as {
      data: { model_name: string; litellm_params: { api_base: string } }[];
    };
    const readPairs = [
      ...new Set(listed.data.map((row) => `${row.model_name}|${row.litellm_params.api_base}`)),
    ].sort();
    expect(readPairs).toEqual(expectedPairs);

    const unkeyed = onHost(
      'curl -s -o /dev/null -w "%{http_code}" -m 10 "http://127.0.0.1:$1/model/info"',
      [String(port)]
    );
    expect(unkeyed.stdout.trim()).toBe('401');

    const chatRole = roles.includes('divergent')
      ? 'divergent'
      : (roles.find((role) => fleet.fleet.roles[role]?.kind === 'chat') ?? roles[0]);
    const embedRole =
      roles.find((role) => fleet.fleet.roles[role]?.kind === 'embedding') ?? 'embed';
    const poolHosts = nodeSet.map((machine) => `${machine}.${fleet.fleet.tailnet_suffix}`);

    const callRouter = (path: string, body: unknown): Call =>
      onHost(
        [
          'set -e',
          'set -a',
          '. "$HOME/.config/fleet/router.env"',
          'set +a',
          'k=$(printenv "$1")',
          `curl -s -m 300 -D - -o /dev/null -H "Authorization: Bearer $k" -H "Content-Type: application/json" -d "$3" "http://127.0.0.1:$2${path}"`,
        ].join('\n'),
        [keyEnv, String(port), JSON.stringify(body)]
      );

    const chat = callRouter('/v1/chat/completions', {
      model: chatRole,
      messages: [{ role: 'user', content: 'Name the largest planet in one word.' }],
      max_tokens: 32,
    });
    expect(chat.status, `keyed chat call: ${chat.stderr}`).toBe(0);
    expect(chat.stdout).toMatch(/^HTTP\/1\.1 200 OK/m);
    const chatBase = chat.stdout.match(/^x-litellm-model-api-base:\s*(\S+)$/im)?.[1] ?? '';
    expect(chatBase).toMatch(/^http:\/\//);
    expect(poolHosts).toContain(new URL(chatBase).hostname);

    const embed = callRouter('/v1/embeddings', {
      model: embedRole,
      input: 'the hive answers on loopback',
    });
    expect(embed.status, `keyed embedding call: ${embed.stderr}`).toBe(0);
    expect(embed.stdout).toMatch(/^HTTP\/1\.1 200 OK/m);
    const embedBase = embed.stdout.match(/^x-litellm-model-api-base:\s*(\S+)$/im)?.[1] ?? '';
    expect(embedBase).toMatch(/^http:\/\//);
    expect(poolHosts).toContain(new URL(embedBase).hostname);

    const db = onHost('docker exec fulcrum-hive-pg psql -U fulcrum -d fulcrum -Atc "$1"', [
      "select extname || '|' || current_setting('server_version_num') from pg_extension where extname = 'vector'",
    ]);
    expect(db.status, `the vector extension query: ${db.stderr}`).toBe(0);
    const [extension, version] = db.stdout.trim().split('|');
    expect(extension).toBe('vector');
    expect(Number(version)).toBeGreaterThanOrEqual(180000);

    const listenersFor = (listenPort: number): string[] =>
      onHost('ss -ltnH "sport = :$1"', [String(listenPort)])
        .stdout.split('\n')
        .map((line) => line.trim())
        .filter((line) => line.length > 0)
        .map((line) => line.split(/\s+/)[3] ?? '');
    const pgListeners = listenersFor(5433);
    expect(pgListeners.length).toBeGreaterThan(0);
    for (const listener of pgListeners) expect(listener).toBe('127.0.0.1:5433');
    const routerListeners = listenersFor(port);
    expect(routerListeners.length).toBeGreaterThan(0);
    for (const listener of routerListeners) expect(listener).toBe(`127.0.0.1:${port}`);

    const identity = (): string[] => {
      const call = onHost(
        'docker inspect -f "{{.Id}}|{{.State.StartedAt}}" fulcrum-hive-pg; systemctl --user show -p MainPID --value fulcrum-hive-router'
      );
      expect(call.status, `the container and router identity: ${call.stderr}`).toBe(0);
      return call.stdout.trim().split('\n');
    };
    const [containerIdBefore, mainPidBefore] = identity();

    const env = operatorEnv();
    const firstPrepare = runScript(PREPARE_SCRIPT, ['--worktree', REPO_ROOT], { env });
    expect(firstPrepare.status, `the first prepare run: ${firstPrepare.stderr}`).toBe(0);
    const secondPrepare = runScript(PREPARE_SCRIPT, ['--worktree', REPO_ROOT], { env });
    expect(secondPrepare.status, `the second prepare run: ${secondPrepare.stderr}`).toBe(0);

    const secondLines = secondPrepare.stdout.trim().split('\n');
    expect(secondLines.at(-1)).toBe(`prepared ${HOST}`);
    for (const line of secondLines.slice(0, -1)) {
      expect(line.startsWith('already present '), `the second run printed "${line}"`).toBe(true);
    }

    const [containerIdAfter, mainPidAfter] = identity();
    expect(containerIdAfter).toBe(containerIdBefore);
    expect(mainPidAfter).toBe(mainPidBefore);

    const mode = onHost('stat -c %a "$HOME/.config/fleet/router.env"');
    expect(mode.stdout.trim()).toBe('600');

    // Nothing this case printed carries the key.
    const captured = [
      keyed.stdout,
      keyed.stderr,
      unkeyed.stdout,
      unkeyed.stderr,
      chat.stdout,
      embed.stdout,
      db.stdout,
      firstPrepare.stdout,
      firstPrepare.stderr,
      secondPrepare.stdout,
      secondPrepare.stderr,
    ].join('\n');
    const keyCount = onHost(
      [
        'set -e',
        'set -a',
        '. "$HOME/.config/fleet/router.env"',
        'set +a',
        'k=$(printenv "$1")',
        'grep -c -F -- "$k" || true',
      ].join('\n'),
      [keyEnv],
      { input: captured }
    );
    expect(Number(keyCount.stdout.trim())).toBe(0);
  }, 1_200_000);

  it('HIVE-HOST-RELEASE — the candidate tree lands under a private hive home, runs there, `current` is repointed, and nothing starts', () => {
    requireHost();
    const env = operatorEnv({ HOLO_HIVE_HOME: PRIVATE_HOME });
    const prepared = runScript(PREPARE_SCRIPT, ['--worktree', REPO_ROOT], { env });
    expect(prepared.status, `the store-filling prepare run: ${prepared.stderr}`).toBe(0);

    const unitState = (): { units: string; mainPid: string } => ({
      units: onHost('systemctl --user list-units --all --plain --no-legend "$1"', ['fulcrum-hive*'])
        .stdout,
      mainPid: onHost('systemctl --user show -p MainPID --value fulcrum-hive-router').stdout.trim(),
    });
    const before = unitState();

    const first = runScript(RELEASE_SCRIPT, ['--id', `${RUN}-a`, '--worktree', REPO_ROOT], { env });
    expect(first.status, `the first release: ${first.stderr}`).toBe(0);
    expect(first.stdout.trim()).toBe(`released ${RUN}-a to ${HOST}`);

    const readCurrent = (): string =>
      onHost(`${HOME_SH}; readlink "$h/current"`, [PRIVATE_HOME]).stdout.trim();
    expect(readCurrent()).toBe(`releases/${RUN}-a`);

    const help = onHost(`${HOME_SH}; "$h/current/bin/holo" --help | head -1`, [PRIVATE_HOME]);
    expect(help.status, `the release's bin/holo --help: ${help.stderr}`).toBe(0);
    expect(help.stdout.trim()).toBe('holo — holocron operator CLI');

    const second = runScript(RELEASE_SCRIPT, ['--id', `${RUN}-b`, '--worktree', REPO_ROOT], {
      env,
    });
    expect(second.status, `the second release: ${second.stderr}`).toBe(0);
    expect(second.stdout.trim()).toBe(`released ${RUN}-b to ${HOST}`);
    expect(readCurrent()).toBe(`releases/${RUN}-b`);

    // FIX-GATE-7-1: `<RUN>-a` exists, but the host is not serving it (`current` is
    // `<RUN>-b`), so the id is claimed again — the previous tree leaves in one
    // rename and the release lands. The guard itself never touches `current`; the
    // release's own INSTALL step, whose last two lines link `current.next` and
    // rename it over `current`, repoints it to the release that just landed, which
    // is the tree `holo hive start` then runs and what the gate's step 17 reads
    // back as `version <id>-u1`.
    const marked = onHost(`${HOME_SH}; : > "$h/releases/$2/STALE-MARKER"`, [
      PRIVATE_HOME,
      `${RUN}-a`,
    ]);
    expect(marked.status, `marking the tree about to be replaced: ${marked.stderr}`).toBe(0);

    const repeated = runScript(RELEASE_SCRIPT, ['--id', `${RUN}-a`, '--worktree', REPO_ROOT], {
      env,
    });
    expect(
      repeated.status,
      `re-releasing a release the host is not serving: ${repeated.stderr}`
    ).toBe(0);
    expect(repeated.stdout.trim()).toBe(`released ${RUN}-a to ${HOST}`);
    expect(repeated.stderr).not.toContain('already exists');
    expect(readCurrent()).toBe(`releases/${RUN}-a`);

    // The displaced tree is gone rather than reused in place: the marker written
    // into it is absent, and nothing named `.replaced` is left behind.
    const marker = onHost(
      `${HOME_SH}; test -e "$h/releases/$2/STALE-MARKER" && echo present || echo absent`,
      [PRIVATE_HOME, `${RUN}-a`]
    );
    expect(marker.stdout.trim()).toBe('absent');
    const leftover = onHost(
      `${HOME_SH}; test -e "$h/releases/$2.replaced" && echo present || echo absent`,
      [PRIVATE_HOME, `${RUN}-a`]
    );
    expect(leftover.stdout.trim()).toBe('absent');
    const landed = onHost(`${HOME_SH}; "$h/releases/$2/bin/holo" --help | head -1`, [
      PRIVATE_HOME,
      `${RUN}-a`,
    ]);
    expect(landed.status, `the replaced release's bin/holo --help: ${landed.stderr}`).toBe(0);
    expect(landed.stdout.trim()).toBe('holo — holocron operator CLI');

    const after = unitState();
    expect(after.units.split('\n').filter((line) => line.includes(RUN))).toEqual([]);
    expect(after.mainPid).toBe(before.mainPid);
  }, 1_800_000);

  it('FIX-GATE-7-1-the-release-refuses-only-the-id-the-host-is-serving', () => {
    // A private home on the operator's own machine, driven through `local`: the
    // guard's decision is what this case reads, and the release's install step is
    // out of its scope. An empty HOME guarantees the install cannot land, so the
    // sibling run is observed past the guard instead of quietly replacing the
    // home's `current` under the assertions.
    const home = mkdtempSync(join(OPERATOR_TMP, 'hive-release-'));
    const emptyHome = join(home, 'home');
    mkdirSync(join(home, 'releases', 'current-one'), { recursive: true });
    mkdirSync(join(home, 'releases', 'old-one'), { recursive: true });
    mkdirSync(emptyHome, { recursive: true });
    symlinkSync('releases/current-one', join(home, 'current'));

    const env: NodeJS.ProcessEnv = {
      ...process.env,
      HOLO_HIVE_HOST: 'local',
      HOLO_HIVE_HOME: home,
      HOME: emptyHome,
    };
    const currentOf = (): string => readlinkSync(join(home, 'current'));

    // The release the home serves is refused, with the bytes the operator knows.
    const served = runScript(RELEASE_SCRIPT, ['--id', 'current-one'], { env });
    expect(served.status, `releasing the id the home serves: ${served.stderr}`).toBe(1);
    expect(served.stderr.trim()).toBe('hive-release: release current-one already exists');
    expect(served.stdout).not.toContain('released');
    expect(existsSync(join(home, 'releases', 'current-one'))).toBe(true);
    expect(currentOf()).toBe('releases/current-one');

    // A sibling id is not refused by the same guard: it reaches the install step,
    // whose outcome this case does not judge, and the pointer stays where it was.
    const sibling = runScript(RELEASE_SCRIPT, ['--id', 'old-one'], { env });
    expect(sibling.stderr).not.toContain('already exists');
    expect(sibling.stderr).toMatch(/release_(store_incomplete|install_failed)/);
    expect(sibling.stdout).not.toContain('released');
    expect(currentOf()).toBe('releases/current-one');
    expect(existsSync(join(home, 'releases', 'old-one'))).toBe(true);
    expect(existsSync(join(home, 'releases', 'old-one.replaced'))).toBe(false);
  }, 900_000);

  it('HIVE-HOST-NOT-SET — an unset, malformed or unknown host is refused by name and ships nothing', () => {
    const noHost: NodeJS.ProcessEnv = { ...process.env, PATH: '/usr/bin:/bin' };
    delete noHost.HOLO_HIVE_HOST;

    const unsetRuns = [
      runScript(RELEASE_SCRIPT, ['--id', `${RUN}-x`], { env: noHost, timeoutMs: 60_000 }),
      runScript(PREPARE_SCRIPT, [], { env: noHost, timeoutMs: 60_000 }),
    ];
    for (const call of unsetRuns) {
      expect(call.status).toBe(2);
      expect(call.stdout.trim()).toBe('{"error": "host_not_set", "setting": "HOLO_HIVE_HOST"}');
      expect(call.stderr).toContain('host_not_set');
      expect(call.stderr).toContain('HOLO_HIVE_HOST');
      expect(call.stdout).not.toMatch(/^(released|prepared) /m);
      expect(call.stderr).not.toContain('command not found');
    }

    const injected = join(OPERATOR_TMP, 'hive-injected');
    const malformed: NodeJS.ProcessEnv = {
      ...process.env,
      PATH: '/usr/bin:/bin',
      HOLO_HIVE_HOST: `-oProxyCommand=touch ${injected}`,
    };
    const malformedRuns = [
      runScript(RELEASE_SCRIPT, ['--id', `${RUN}-x`], { env: malformed, timeoutMs: 60_000 }),
      runScript(PREPARE_SCRIPT, [], { env: malformed, timeoutMs: 60_000 }),
    ];
    for (const call of malformedRuns) {
      expect(call.status).toBe(2);
      expect(call.stdout.trim()).toBe('{"error": "host_invalid", "setting": "HOLO_HIVE_HOST"}');
      expect(call.stderr).not.toContain('ProxyCommand');
      expect(call.stdout).not.toMatch(/^(released|prepared) /m);
    }
    expect(existsSync(injected)).toBe(false);

    const unknownHost = `hive-no-such-host-${RUN}`;
    const unknown = runScript(RELEASE_SCRIPT, ['--id', `${RUN}-x`], {
      env: operatorEnv({ HOLO_HIVE_HOST: unknownHost }),
      timeoutMs: 120_000,
    });
    expect(unknown.status).toBe(1);
    expect(unknown.stderr).toContain(
      `hive-release: host_unreachable: ${unknownHost} did not answer through Herdr`
    );
    expect(unknown.stdout).not.toContain('released');
  }, 300_000);

  it('HIVE-HOST-RELEASE-OFFLINE — the release fetches nothing from the network on the host, and an incomplete store stops it by name', () => {
    requireHost();
    const env = operatorEnv({ HOLO_HIVE_HOME: PRIVATE_HOME });
    const prepared = runScript(PREPARE_SCRIPT, ['--worktree', REPO_ROOT], { env });
    expect(prepared.status, `the store-filling prepare run: ${prepared.stderr}`).toBe(0);

    const releaseDir = join(HOST_TMP, 'release');
    const controlDir = join(HOST_TMP, 'control');
    const emptyDir = join(HOST_TMP, 'empty');
    for (const dir of [HOST_TMP, releaseDir, controlDir, emptyDir]) {
      expect(onHost('mkdir -p "$1"', [dir]).status).toBe(0);
    }

    // A wrapped `hc` first on the PATH: the real one, with `strace` put in
    // front of the host argv after `--`, recording to a host file.
    const wrapperDir = join(OPERATOR_TMP, 'bin');
    mkdirSync(wrapperDir, { recursive: true });
    const wrapperPath = join(wrapperDir, 'hc');
    const wrapper = `#!/usr/bin/env bash
set -euo pipefail
self_dir=$(cd "$(dirname "\${BASH_SOURCE[0]}")" && pwd)
real=''
IFS=: read -r -a parts <<< "\${PATH}"
for d in "\${parts[@]}"; do
  [[ "$d" == "$self_dir" ]] && continue
  if [[ -x "$d/hc" ]]; then real="$d/hc"; break; fi
done
[[ -n "$real" ]] || { echo "hc-wrapper: no hc on PATH" >&2; exit 127; }
: "\${HIVE_STRACE_DIR:?HIVE_STRACE_DIR is not set}"
out=(); injected=0
for a in "$@"; do
  out+=("$a")
  if [[ "$a" == "--" && $injected == 0 ]]; then
    out+=(strace -f -e trace=connect,sendto,sendmsg -o "$HIVE_STRACE_DIR/$$.strace")
    injected=1
  fi
done
exec "$real" "\${out[@]}"
`;
    writeFileSync(wrapperPath, wrapper, 'utf8');
    chmodSync(wrapperPath, 0o755);

    const stracedEnv = (recordDir: string, extra: NodeJS.ProcessEnv = {}): NodeJS.ProcessEnv =>
      operatorEnv({
        HOLO_HIVE_HOME: PRIVATE_HOME,
        PATH: `${wrapperDir}:${process.env.PATH}`,
        HIVE_STRACE_DIR: recordDir,
        ...extra,
      });

    const shipStraced = (id: string, recordDir: string, extra: NodeJS.ProcessEnv = {}): Call => {
      const scriptEnv = stracedEnv(recordDir, extra);
      return IS_LOCAL
        ? runStraced(['bash', RELEASE_SCRIPT, '--id', id, '--worktree', REPO_ROOT], recordDir, {
            env: scriptEnv,
          })
        : runScript(RELEASE_SCRIPT, ['--id', id, '--worktree', REPO_ROOT], { env: scriptEnv });
    };

    const release = shipStraced(`${RUN}-off`, releaseDir);
    expect(release.status, `the straced release: ${release.stderr}`).toBe(0);
    expect(release.stdout.trim()).toBe(`released ${RUN}-off to ${HOST}`);

    const releaseRecord = readRecord(releaseDir);
    expect(releaseRecord.files).toBeGreaterThan(0);
    expect(releaseRecord.tracedLines).toBeGreaterThan(0);
    expect(releaseRecord.outsideLoopback).toEqual([]);

    // The control goes through the same wrapper: its registry connect must be caught.
    const control = IS_LOCAL
      ? runStraced(
          ['curl', '-s', '-m', '10', '-o', '/dev/null', 'https://registry.npmjs.org/'],
          controlDir,
          {
            env: stracedEnv(controlDir),
            timeoutMs: 120_000,
          }
        )
      : onHost('curl -s -m 10 -o /dev/null https://registry.npmjs.org/', [], {
          env: stracedEnv(controlDir),
          timeoutMs: 120_000,
        });
    expect(control.status, `the registry control: ${control.stderr}`).toBe(0);
    const controlRecord = readRecord(controlDir);
    expect(controlRecord.tracedLines).toBeGreaterThan(0);
    expect(controlRecord.outsideLoopback.length).toBeGreaterThan(0);

    const readCurrent = (): string =>
      onHost(`${HOME_SH}; readlink "$h/current"`, [PRIVATE_HOME]).stdout.trim();
    expect(readCurrent()).toBe(`releases/${RUN}-off`);

    // An empty store: stopped by name, `current` untouched, nothing fetched.
    expect(onHost(`${HOME_SH}; mkdir -p "$h/empty-store"`, [PRIVATE_HOME]).status).toBe(0);
    const empty = shipStraced(`${RUN}-empty`, emptyDir, {
      HIVE_PNPM_STORE: `${PRIVATE_HOME}/empty-store`,
    });
    expect(empty.status, `the empty-store release: ${empty.stderr}`).toBe(1);
    expect(empty.stderr).toMatch(
      /hive-release: release_store_incomplete: \S+ is not in the host's pnpm store; re-run scripts\/hive-host-prepare\.sh/
    );
    expect(empty.stdout).not.toContain('released');
    expect(readCurrent()).toBe(`releases/${RUN}-off`);
    const emptyReleaseDir = onHost(
      `${HOME_SH}; test -e "$h/releases/$2" && echo present || echo absent`,
      [PRIVATE_HOME, `${RUN}-empty`]
    );
    expect(emptyReleaseDir.stdout.trim()).toBe('absent');
    expect(readRecord(emptyDir).outsideLoopback).toEqual([]);
  }, 1_800_000);
});
