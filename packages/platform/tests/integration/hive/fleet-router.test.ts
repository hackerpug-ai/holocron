/**
 * HIVE-010 — the hive reads its router from its host's fleet document, checks its
 * three roles with the key, refuses what is not its router by name, and names the
 * machine that served a call from the router's own response header.
 *
 * Everything here is real. The case reaches the host named by `HOLO_HIVE_HOST`
 * through the real Herdr client `hc exec` (or `sh -c` when the host is `local`),
 * ships this worktree to a private home with the real `scripts/hive-release.sh`,
 * and runs the shipped module there against:
 *   - the host's real keyed LiteLLM router, read through its real fleet document
 *     (`~/.fleet/config.json`) and its real key file (`~/.config/fleet/router.env`);
 *   - a real embedding call served by a pool machine, whose
 *     `x-litellm-model-api-base` header the module maps;
 *   - a real `python3 -m http.server` on a free loopback port as the different
 *     program, a free loopback port nothing listens on, and a copy of the fleet
 *     document naming a key variable `router.env` does not hold.
 *
 * No mock, no stub, no skip. The suite fails closed when `PLATFORM_IT` is not `1`,
 * when `HOLO_HIVE_HOST` is unset (naming that variable), or when the host does not
 * answer.
 *
 *   PLATFORM_IT=1 HOLO_HIVE_HOST=kamino pnpm vitest run --project integration \
 *     packages/platform/tests/integration/hive/fleet-router.test.ts -t "HIVE-FLEET-ROUTER"
 *
 * The key never leaves the host's own shell: every command that needs it loads
 * `~/.config/fleet/router.env` on the host, and only model names, mapped machine
 * names and the counts of lines holding an address or the key come back. The private
 * home `~/fulcrum-it/<run>` is removed on every terminal path.
 */
import { spawnSync } from 'node:child_process';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const PLATFORM_IT = process.env.PLATFORM_IT === '1';
const HOST = (process.env.HOLO_HIVE_HOST ?? '').trim();
const IS_LOCAL = HOST === 'local';

const TEST_DIR = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(TEST_DIR, '../../../../..');
const RELEASE_SCRIPT = join(REPO_ROOT, 'scripts/hive-release.sh');
const MODULE = 'packages/platform/src/hive/fleet-router.ts';

const RUN = `hive${Date.now().toString(36)}${Math.floor(Math.random() * 1e6).toString(36)}`;
const RELEASE_ID = `${RUN}-fr`;
const PRIVATE_HOME = `~/fulcrum-it/${RUN}`;

/** The hive's three roles. No other group the router lists is the hive's. */
const ROLES = ['divergent', 'convergent', 'embed'] as const;

const HOST_TIMEOUT_MS = 600_000;

/** Expand a leading `~/` inside the host's shell: `hc` never expands a `~`. */
const HOME_SH = 'case $1 in "~/"*) h="$HOME/${1#\\~/}";; *) h=$1;; esac';

/** Quote a Bun program for the host's shell. Every program below is `'`-free. */
function shellQuote(program: string): string {
  return `'${program}'`;
}

/** A host script that first resolves the private home into `$h`. */
function withHome(rest: string[]): string {
  return [`${HOME_SH}`, ...rest].join('\n');
}

/** The keyed `/model/info` answer's `model_name` values, sorted — names only. */
const LIST_NAMES_JS = `const body = await Bun.stdin.text();
let names = [];
try {
  const parsed = JSON.parse(body);
  const rows = Array.isArray(parsed.data) ? parsed.data : [];
  names = [...new Set(rows.map((row) => row.model_name))].filter(
    (name) => typeof name === "string" && name.length > 0
  );
} catch {}
console.log(names.sort().join(" "));`;

/** The router's serving-machine header, from a response's raw headers — no body. */
const HEADER_JS = `const text = await Bun.stdin.text();
const match = text.match(/^x-litellm-model-api-base:\\s*(\\S+)/im);
console.log(match ? match[1] : "");`;

/** Map the real header and the four fixed inputs through the shipped module. */
const MAP_JS = `const modulePath = process.argv.at(-3);
const header = process.argv.at(-2);
const suffix = process.argv.at(-1);
const mod = await import(modulePath);
console.log(
  JSON.stringify({
    header: mod.servedByFromApiBase(header),
    loopback: mod.servedByFromApiBase("http://127.0.0.1:8003/v1"),
    localhost: mod.servedByFromApiBase("http://localhost:8003/v1"),
    foreign: mod.servedByFromApiBase("http://not-a-node." + suffix + ":8003/v1"),
    offFleet: mod.servedByFromApiBase("http://" + suffix + ":8003/v1"),
    garbage: mod.servedByFromApiBase("not a url"),
    empty: mod.servedByFromApiBase(""),
    missing: mod.servedByFromApiBase(null),
  })
);`;

/** One free loopback port, chosen by the host's own `python3`. */
const FREE_PORT_PY = `import socket
s = socket.socket()
s.bind(("127.0.0.1", 0))
print(s.getsockname()[1])
s.close()`;

/** Three copies of the host's real fleet document, each pointing somewhere else. */
const WRITE_DOCUMENTS_JS = `const fs = await import("node:fs");
const doc = process.argv.at(-4);
const out = process.argv.at(-3);
const other = Number(process.argv.at(-2));
const dead = Number(process.argv.at(-1));
const base = JSON.parse(fs.readFileSync(doc, "utf8"));
const clone = () => JSON.parse(JSON.stringify(base));
const withPort = (port) => {
  const copy = clone();
  copy.fleet.nodes[copy.node_id].router.port = port;
  return copy;
};
const absent = clone();
absent.fleet.nodes[absent.node_id].router.master_key_env = "HIVE_IT_ABSENT_KEY";
fs.writeFileSync(out + "/other.json", JSON.stringify(withPort(other)));
fs.writeFileSync(out + "/dead.json", JSON.stringify(withPort(dead)));
fs.writeFileSync(out + "/absent.json", JSON.stringify(absent));`;

/** The refusal report: each run's exit and stdout, plus what no output may hold. */
const REPORT_JS = `const fs = await import("node:fs");
const work = process.argv.at(-2);
const realPort = process.argv.at(-1);
const runs = fs
  .readFileSync(work + "/runs.txt", "utf8")
  .split("\\n")
  .filter((line) => line.length > 0);
const report = {};
for (const line of runs) {
  const parts = line.split("|");
  report[parts[0]] = { exit: Number(parts[1]), stdout: parts.slice(2).join("|") };
}
const stderr = fs.readFileSync(work + "/stderr-all.txt", "utf8");
const outputs = runs.join("\\n") + "\\n" + stderr;
const ports = fs
  .readFileSync(work + "/ports.txt", "utf8")
  .split("\\n")
  .filter((line) => line.length > 0);
console.log(
  JSON.stringify({
    runs: report,
    stderr,
    addressLines: (outputs.match(/127\\.0\\.0\\.1|localhost|::1/g) ?? []).length,
    portLines: [...ports, realPort].filter((port) => outputs.includes(":" + port)).length,
  })
);`;

interface Call {
  status: number | null;
  stdout: string;
  stderr: string;
}

interface CallOptions {
  input?: string;
  timeoutMs?: number;
}

function spawnCall(command: string, argv: string[], options: CallOptions = {}): Call {
  const result = spawnSync(command, argv, {
    encoding: 'utf8',
    input: options.input,
    env: process.env,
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
  const result = spawnSync('bash', [script, ...args], {
    encoding: 'utf8',
    env: options.env ?? process.env,
    maxBuffer: 32 * 1024 * 1024,
    timeout: options.timeoutMs ?? HOST_TIMEOUT_MS,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  return { status: result.status, stdout: result.stdout ?? '', stderr: result.stderr ?? '' };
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
        router?: { port?: number; master_key_env?: string; node_set?: string[] };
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

/**
 * Unset is an error naming the variable; a silent host is an error naming the
 * machine. Either way the case fails closed rather than skipping.
 */
function requireHost(): void {
  if (!HOST) {
    throw new Error(
      'HOLO_HIVE_HOST is not set: name the hive host (its Herdr machine name, or `local`) so this case can reach it.'
    );
  }
  const probe = onHost('true', [], { timeoutMs: 120_000 });
  if (probe.status !== 0) {
    throw new Error(`HOLO_HIVE_HOST=${HOST} did not answer through Herdr: ${probe.stderr.trim()}`);
  }
}

describe('HIVE-010 — the hive finds its router in its host’s fleet document and checks its roles with the key', () => {
  beforeAll(() => {
    if (!PLATFORM_IT) {
      throw new Error(
        'PLATFORM_IT=1 is required: this case runs the module on the real hive host against its real keyed router, and never skips.'
      );
    }
  }, 120_000);

  afterAll(() => {
    if (!HOST) return;
    // The private home goes on every terminal path, so the removal is read back and
    // retried once rather than assumed.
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
    const siblings = onHost('ls -1 "$HOME/fulcrum-it" 2>/dev/null | wc -l');
    console.log(
      `[cleanup] ~/fulcrum-it entries on ${HOST} after removal: ${siblings.stdout.trim()}`
    );
  }, 300_000);

  it('HIVE-FLEET-ROUTER — the shipped module reads the host’s real fleet document and keyed router, maps a real header to a pool machine, and refuses a different program, a dead port and an absent key by name with no address, port or key in its output', () => {
    requireHost();

    // ── the host's own document is the only source of the expected pairs ──────
    const fleet = readFleetDocument();
    const router = fleet.fleet.nodes[fleet.node_id]?.router;
    expect(router, `${fleet.node_id} names no router in the host's fleet document`).toBeDefined();
    const port = router?.port;
    const keyEnv = router?.master_key_env;
    const pool = router?.node_set ?? [];
    expect(typeof port, 'the document names no router port').toBe('number');
    expect(typeof keyEnv, 'the document names no key variable').toBe('string');
    expect(pool.length, 'the document names no pool').toBeGreaterThan(0);
    const suffix = fleet.fleet.tailnet_suffix;
    const nodeNames = Object.keys(fleet.fleet.nodes);
    const embedRole =
      Object.keys(fleet.fleet.roles).find(
        (role) => fleet.fleet.roles[role]?.kind === 'embedding'
      ) ?? 'embed';
    console.log(
      `[document] node ${fleet.node_id}; pool ${pool.join(' ')}; tailnet suffix ${suffix}; embed role ${embedRole}`
    );

    // ── ship this worktree to the host's private home ────────────────────────
    const release = runScript(RELEASE_SCRIPT, ['--id', RELEASE_ID, '--worktree', REPO_ROOT], {
      env: operatorEnv({ HOLO_HIVE_HOME: PRIVATE_HOME }),
      timeoutMs: 1_800_000,
    });
    expect(release.status, `the ship of this worktree to the host: ${release.stderr}`).toBe(0);
    expect(release.stdout.trim()).toBe(`released ${RELEASE_ID} to ${HOST}`);
    const current = onHost(`${HOME_SH}; readlink "$h/current"`, [PRIVATE_HOME]);
    expect(current.stdout.trim(), `the release the module runs from`).toBe(
      `releases/${RELEASE_ID}`
    );
    console.log(
      `[release] ${release.stdout.trim()}; current -> ${current.stdout.trim()} under ${PRIVATE_HOME}`
    );

    // ── case 1a: the module on the host, from the shipped release ─────────────
    const live = onHost(withHome([`exec bun "$h/current/${MODULE}"`]), [PRIVATE_HOME]);
    expect(live.status, `the shipped module on the host: ${live.stderr}`).toBe(0);
    const roles = JSON.parse(live.stdout) as Record<string, unknown>;
    expect(Object.keys(roles).sort(), `the printed role map: ${live.stdout.trim()}`).toEqual([
      'convergent',
      'divergent',
      'embed',
    ]);
    console.log(`[live] ${live.stdout.trim()}`);

    // ── case 1b: the keyed group list, read in the host's own shell ──────────
    const keyedList = onHost(
      [
        'set -e',
        'set -a',
        '. "$HOME/.config/fleet/router.env"',
        'set +a',
        'k=$(printenv "$1")',
        '[ -n "$k" ]',
        `curl -s -m 20 -H "Authorization: Bearer $k" "http://127.0.0.1:$2/model/info" | bun -e ${shellQuote(LIST_NAMES_JS)}`,
      ].join('\n'),
      [keyEnv as string, String(port)]
    );
    expect(keyedList.status, `the keyed /model/info read: ${keyedList.stderr}`).toBe(0);
    const groups = keyedList.stdout.trim().split(/\s+/).filter(Boolean);
    expect(groups.length, `the keyed group list: "${keyedList.stdout.trim()}"`).toBeGreaterThan(0);
    console.log(`[keyed] group list: ${groups.join(' ')}`);

    // TC-1, TC-2: each role is true exactly when the keyed list holds it, and the
    // prepared host's router serves all three.
    for (const role of ROLES) {
      expect(roles[role], `the module's ${role} against the keyed list`).toBe(
        groups.includes(role)
      );
      expect(roles[role], `the keyed list "${groups.join(' ')}" holds ${role}`).toBe(true);
    }
    console.log(
      `[roles] ${JSON.stringify(roles)} against the keyed list "${groups.join(' ')}" — 3 of 3 true`
    );

    // ── case 1c: a real keyed embed call's header, mapped on the host ────────
    const embedBody = JSON.stringify({ model: embedRole, input: 'the hive answers on loopback' });
    const mapped = onHost(
      withHome([
        'set -e',
        'set -a',
        '. "$HOME/.config/fleet/router.env"',
        'set +a',
        'k=$(printenv "$3")',
        '[ -n "$k" ]',
        `base=$(curl -s -m 300 -D - -o /dev/null -H "Authorization: Bearer $k" -H "Content-Type: application/json" -d "$4" "http://127.0.0.1:$2/v1/embeddings" | bun -e ${shellQuote(HEADER_JS)})`,
        '[ -n "$base" ]',
        `bun -e ${shellQuote(MAP_JS)} "$h/current/${MODULE}" "$base" "$5"`,
      ]),
      [PRIVATE_HOME, String(port), keyEnv as string, embedBody, suffix]
    );
    expect(mapped.status, `mapping the real header on the host: ${mapped.stderr}`).toBe(0);
    const maps = JSON.parse(mapped.stdout) as Record<string, string | null>;
    console.log(`[header] mapped on the host: ${JSON.stringify(maps)}`);

    // TC-3: the real header maps to a machine in the document's pool.
    expect(maps.header, 'the real embed response header mapped to no machine').not.toBeNull();
    expect(pool, 'the header mapped to a machine outside the pool').toContain(maps.header);
    expect(maps.header, 'the real header mapped to the host itself').not.toBe(fleet.node_id);

    // TC-4: the four fixed inputs, and the missing header, map as the document says.
    expect(maps.loopback, 'a loopback address must read as the host').toBe(fleet.node_id);
    expect(maps.localhost, '`localhost` must read as the host').toBe(fleet.node_id);
    expect(maps.foreign, 'a node outside the document must read as unknown').toBeNull();
    expect(maps.offFleet, 'a host off the fleet suffix must read as unknown').toBeNull();
    expect(maps.garbage, 'an unparsable header must read as unknown').toBeNull();
    expect(maps.empty, 'an empty header must read as unknown').toBeNull();
    expect(maps.missing, 'a missing header must read as unknown').toBeNull();
    expect(nodeNames, 'the document must name the mapped machine').toContain(maps.header);

    // ── case 2: the different program, the dead port, the absent key ─────────
    const refusals = onHost(
      withHome([
        'set -u',
        '[ -d "$h" ] || { echo "the private home is not there" >&2; exit 1; }',
        'work="$h/refuse"',
        'rm -rf "$work"',
        'mkdir -p "$work/empty" || exit 1',
        'doc="$HOME/.fleet/config.json"',
        '[ -f "$doc" ] || exit 1',
        `other=$(python3 -c ${shellQuote(FREE_PORT_PY)})`,
        `dead=$(python3 -c ${shellQuote(FREE_PORT_PY)})`,
        'if [ -z "$other" ] || [ -z "$dead" ] || [ "$other" = "$dead" ]; then exit 1; fi',
        'printf "%s\\n" "$other" "$dead" > "$work/ports.txt"',
        `bun -e ${shellQuote(WRITE_DOCUMENTS_JS)} "$doc" "$work" "$other" "$dead" || exit 1`,
        'cd "$work/empty" || exit 1',
        'python3 -m http.server --bind 127.0.0.1 "$other" >"$work/http.log" 2>&1 &',
        'server=$!',
        'stop() { kill "$server" 2>/dev/null; wait "$server" 2>/dev/null; return 0; }',
        'trap stop EXIT INT TERM',
        'i=0',
        'while [ "$i" -lt 100 ]; do',
        '  if curl -s -m 1 -o /dev/null "http://127.0.0.1:$other/"; then break; fi',
        '  i=$((i + 1))',
        '  sleep 0.1',
        'done',
        '[ "$i" -lt 100 ] || { echo "the different program did not answer" >&2; exit 1; }',
        `module="$h/current/${MODULE}"`,
        'run() {',
        '  out=$(HIVE_FLEET_CONFIG="$1" bun "$module" 2>"$work/$2.stderr")',
        '  rc=$?',
        '  printf "%s|%s|%s\\n" "$2" "$rc" "$out" >> "$work/runs.txt"',
        '  cat "$work/$2.stderr" >> "$work/stderr-all.txt"',
        '}',
        ': > "$work/runs.txt"',
        ': > "$work/stderr-all.txt"',
        'run "$work/other.json" other',
        'run "$work/dead.json" dead',
        'run "$work/absent.json" absent',
        'stop',
        'trap - EXIT INT TERM',
        `bun -e ${shellQuote(REPORT_JS)} "$work" "$2"`,
      ]),
      [PRIVATE_HOME, String(port)]
    );
    expect(refusals.status, `the refusal scenario on the host: ${refusals.stderr}`).toBe(0);
    const report = JSON.parse(refusals.stdout) as {
      runs: Record<string, { exit: number; stdout: string }>;
      stderr: string;
      addressLines: number;
      portLines: number;
    };
    console.log(`[refusals] ${JSON.stringify(report.runs)}`);
    console.log(
      `[refusals] address lines ${report.addressLines}; port lines ${report.portLines}; stderr holds the two state sentences`
    );

    const refusal = (name: string): { exit: number; stdout: string } => {
      const run = report.runs[name];
      if (run === undefined) {
        throw new Error(`the refusal scenario reported no run for ${name}: ${refusals.stdout}`);
      }
      return run;
    };
    const differentProgram = refusal('other');
    const deadPort = refusal('dead');
    const absentKey = refusal('absent');

    // TC-5: a different program on the document's port.
    expect(differentProgram.exit, 'the different program must be refused, not served').toBe(1);
    expect(differentProgram.stdout.trim()).toBe('{"error":"FULCRUM_ROUTER_NOT_FLEET"}');
    expect(report.stderr).toContain('or it refused the key');

    // TC-6: nothing listens where the document says the router is.
    expect(deadPort.exit, 'a dead port must be refused, not served').toBe(1);
    expect(deadPort.stdout.trim()).toBe('{"error":"FULCRUM_ROUTER_NOT_RUNNING"}');
    expect(report.stderr).toContain("the hive's model router is not running on this host");

    // TC-7: the document names a key variable the key file does not hold.
    expect(absentKey.exit, 'an absent key variable must be refused').toBe(1);
    expect(absentKey.stdout.trim()).toBe('{"error":"FULCRUM_ROUTER_NOT_FLEET"}');

    // TC-9: no refusal output names an address or a port.
    expect(report.addressLines, 'a module output named an address').toBe(0);
    expect(report.portLines, 'a module output named a port').toBe(0);
    for (const run of [differentProgram, deadPort, absentKey]) {
      expect(run.stdout, 'a refusal printed an address').not.toContain('127.0.0.1');
      expect(run.stdout.trim(), 'a refusal printed nothing').not.toBe('');
    }

    // ── TC-8: the key never reaches any output, counted on the host ──────────
    const captured = [
      release.stdout,
      release.stderr,
      current.stdout,
      live.stdout,
      live.stderr,
      keyedList.stdout,
      keyedList.stderr,
      mapped.stdout,
      mapped.stderr,
      refusals.stdout,
      refusals.stderr,
    ].join('\n');
    const keyCount = onHost(
      [
        'set -e',
        'set -a',
        '. "$HOME/.config/fleet/router.env"',
        'set +a',
        'k=$(printenv "$1")',
        '[ -n "$k" ]',
        'grep -c -F -- "$k" || true',
      ].join('\n'),
      [keyEnv as string],
      { input: captured }
    );
    expect(keyCount.status, `counting the key on the host: ${keyCount.stderr}`).toBe(0);
    const keyLines = Number(keyCount.stdout.trim());
    console.log(`[key] host-side count of output lines holding the key: ${keyLines}`);
    expect(keyLines, 'an output carried the router key').toBe(0);
  }, 2_400_000);
});
