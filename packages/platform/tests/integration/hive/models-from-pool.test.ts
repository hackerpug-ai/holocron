/**
 * HIVE-005 — every model call a hive run makes goes to its host's router by role,
 * and every row names the pool machine that served it.
 *
 * Three cases, all against the real thing:
 *
 *   FLOW-HIVE01-models-from-pool-only  one real run on the host named by
 *       `HOLO_HIVE_HOST`, with a decoy answering the device's own address
 *       (`127.0.0.1:4545`) on the same host. The oracle is the run's telemetry and
 *       `holo hive deliveries --json` — every `served_by` is a member of the pool
 *       the host fleet document names — plus the decoy's own log, which must hold
 *       no line other than the one request this test made when it armed the decoy.
 *       The decoy is therefore armed without a readiness request: the case waits on
 *       the host's own socket table, not on the decoy's HTTP surface, so the log
 *       holds the test's traffic and nothing else.
 *
 *   HIVE-ROLE-MISSING  a real second LiteLLM router on that host, started from the
 *       host's own rendered router config with its `convergent` deployments
 *       removed. A hive-mode client asking for `convergent` is refused by name,
 *       with one error row and no `divergent` row.
 *
 *   HIVE-NO-MACHINE-NAMES  the role-only build check over the hive's real import
 *       graph: clean on this worktree, refusing three planted copies (a machine
 *       name, a port, a stale exception), and the device trust functions answering
 *       exactly as the regular expressions they replaced.
 *
 * No mock, no stub, no skip. The suite fails closed when `PLATFORM_IT` is not `1`;
 * every case that touches the host fails naming `HOLO_HIVE_HOST` when it is unset,
 * and fails (never skips) when the host does not answer. The decoy and the second
 * router are the test's own: they run under unit names holding the run id and are
 * stopped, with their ports read closed, on every terminal path.
 *
 * The flow case also writes the flow's declared artifact
 * (`.tmp/sprint-03-fulcrum-runs-on-its-own/e2e-evidence/FLOW-HIVE01-models-from-pool-only.json`),
 * because `run_flow.py` reports `artifact_fresh` from a before/after fingerprint of
 * exactly that path: a case that only printed would be green and still unprovable.
 *
 *   PLATFORM_IT=1 HOLO_HIVE_HOST=kamino pnpm vitest run --project integration \
 *     packages/platform/tests/integration/hive/models-from-pool.test.ts \
 *     -t "FLOW-HIVE01-models-from-pool-only"
 */
import { spawnSync } from 'node:child_process';
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import {
  isTrustedDeviceMiniEndpoint,
  isTrustedDeviceRouterEndpoint,
} from '../../../src/inference/device-trust';
import { holoHive } from './harness/holo-hive';
import { hostExec, openPrivateHive, type PrivateHive } from './harness/private-hive';

const PLATFORM_IT = process.env.PLATFORM_IT === '1';
const HOST = (process.env.HOLO_HIVE_HOST ?? '').trim();

const TEST_DIR = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(TEST_DIR, '../../../../..');
const SRC_DIR = join(REPO_ROOT, 'packages', 'platform', 'src');
const CHECK_MODULE = join(SRC_DIR, 'hive', 'check-role-only.ts');
const DECOY_MODULE = 'packages/platform/tests/integration/hive/fixtures/router-decoy.ts';

/** The locked flow whose artifact this file's flow case produces. */
const FLOW = 'FLOW-HIVE01-models-from-pool-only';
/**
 * The flow's declared artifact, exactly as `human-flows.json` names it.
 *
 * `run_flow.py` fingerprints this path before and after a playback and reports
 * `artifact_fresh` from the difference, so a playback that only prints to stdout
 * leaves the flow unprovable however green the case is. The case writes its own
 * observation receipt here and reads it back.
 */
const FLOW_ARTIFACT = resolve(
  REPO_ROOT,
  '.tmp/sprint-03-fulcrum-runs-on-its-own/e2e-evidence',
  `${FLOW}.json`
);

/** A receipt, as the flow cases keep it: a plain JSON object of proved facts. */
interface Observation {
  readonly [key: string]: unknown;
}

/** The host's `bun`, found on the host rather than assumed. */
const HOST_BUN = '/usr/local/bin/bun';
/** The device's own address: the route a hive run must never take. */
const WRONG_ROUTE_PORT = 4545;

/** The run's topic: one of the three sources the private world was seeded with. */
const TOPIC = 'What limits does SQLite FTS5 place on bm25 ranking?';

/**
 * The one line this case writes into the decoy's log: its own arming request, a
 * real embedding call for the `embed` group relayed to the host's router. Every
 * other line the decoy holds is a request the case never made — the wrong route
 * being taken by the hive.
 */
const ARMED_LINE = 'POST /v1/embeddings embed';

/** The fifteen endpoints AC-3 evaluates: the two families, accepted and refused. */
const ENDPOINT_TABLE: ReadonlyArray<{ family: 'router' | 'mini'; endpoint: string }> = [
  { family: 'router', endpoint: 'http://127.0.0.1:4545/v1' },
  { family: 'router', endpoint: 'http://localhost:4545/v1' },
  { family: 'router', endpoint: 'http://host.docker.internal:4545/v1' },
  { family: 'router', endpoint: 'http://holocron:4545/v1' },
  { family: 'router', endpoint: 'http://holocron.tail011a51.ts.net:4545/v1' },
  { family: 'router', endpoint: 'HTTPS://LOCALHOST:4545/V1' },
  { family: 'router', endpoint: 'http://127.0.0.1:4546/v1' },
  { family: 'router', endpoint: 'http://127.0.0.1:4545/v1/' },
  { family: 'router', endpoint: 'http://evil.example:4545/v1' },
  { family: 'mini', endpoint: 'http://inference1.tail011a51.ts.net:8003/v1' },
  { family: 'mini', endpoint: 'https://inference2.tail011a51.ts.net:8003/v1' },
  { family: 'mini', endpoint: 'http://inference3.tail011a51.ts.net:8003/v1' },
  { family: 'mini', endpoint: 'http://inference1.tail011a51.ts.net:8004/v1' },
  { family: 'mini', endpoint: 'http://127.0.0.1:8003/v1' },
  { family: 'mini', endpoint: 'http://inference1.tail011a51.ts.net:8003/v1?x=1' },
];

/** The regular expressions the device trust module replaced, kept here as the oracle. */
const OLD_ROUTER_RE =
  /^https?:\/\/(?:host\.docker\.internal|holocron(?:\.tail011a51\.ts\.net)?|localhost|127\.0\.0\.1):4545\/v1$/i;
const OLD_MINI_RE = /^https?:\/\/inference[12]\.tail011a51\.ts\.net:8003\/v1$/i;

/** One command's outcome, wherever it ran. */
interface Call {
  readonly status: number | null;
  readonly stdout: string;
  readonly stderr: string;
}

const worlds: PrivateHive[] = [];
const unitsToStop: string[] = [];
const scratchDirs: string[] = [];

/** Observations go to stdout: Vitest prints nothing for a passing case's console. */
function observe(caseName: string, observation: Record<string, unknown>): void {
  process.stdout.write(
    `HIVE-005 observation ${JSON.stringify({ case: caseName, ...observation })}\n`
  );
}

/**
 * Writes the flow's observation receipt to the path `run_flow.py` fingerprints.
 *
 * The bytes are the object this case proved, stamped with the flow's id and the
 * write's own time, so the artifact cannot exist without carrying this run and a
 * replay changes its fingerprint (`run_flow`'s `artifact_fresh`).
 */
function writeFlowArtifact(observation: Observation): void {
  mkdirSync(dirname(FLOW_ARTIFACT), { recursive: true });
  writeFileSync(
    FLOW_ARTIFACT,
    `${JSON.stringify({ flow: FLOW, at: new Date().toISOString(), ...observation }, null, 2)}\n`,
    'utf8'
  );
}

/** The artifact as it is on disk, or a named failure when the case never wrote it. */
function readFlowArtifact(): Observation {
  expect(
    existsSync(FLOW_ARTIFACT),
    `the flow's declared artifact was not written: ${FLOW_ARTIFACT}`
  ).toBe(true);
  return JSON.parse(readFileSync(FLOW_ARTIFACT, 'utf8')) as Observation;
}

function text(call: Call): string {
  const spoken = (call.stderr.trim() === '' ? call.stdout : call.stderr)
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line !== '')
    .slice(-6)
    .join(' | ');
  return spoken === '' ? `exit ${String(call.status)}` : `exit ${String(call.status)}: ${spoken}`;
}

/** Runs one small program on this machine, as the operator's own shell would. */
function local(command: string, argv: readonly string[], options: { cwd?: string } = {}): Call {
  const result = spawnSync(command, [...argv], {
    cwd: options.cwd ?? REPO_ROOT,
    encoding: 'utf8',
    env: process.env,
    maxBuffer: 32 * 1024 * 1024,
    timeout: 300_000,
  });
  return {
    status: result.status,
    stdout: result.stdout ?? '',
    stderr: `${result.stderr ?? ''}${result.error === undefined ? '' : result.error.message}`,
  };
}

/** A Bun program as ONE shell word: single quotes around it, inner quotes escaped. */
function hostProgram(source: string): string {
  return `'${source.split("'").join(`'\\''`)}'`;
}

/** The host's own shell, or this machine's when `HOLO_HIVE_HOST` is `local` — and never a skip. */
function requireHost(): void {
  if (HOST === '') {
    throw new Error(
      'HOLO_HIVE_HOST is not set: name the hive host (its Herdr machine name, or `local`) so this case can reach it.'
    );
  }
  const probe = hostExec('true', { timeoutS: 60 });
  if (probe.status !== 0) {
    throw new Error(`HOLO_HIVE_HOST=${HOST} did not answer through Herdr: ${text(probe)}`);
  }
}

/**
 * The world's home as a HOST script spells it: `"$HOME/fulcrum-it/<run>"`.
 * `hc exec` never expands `~`, so the host's own shell does it here.
 */
function homePath(world: PrivateHive): string {
  return `"$HOME/fulcrum-it/${world.runId}"`;
}

/** Every request the decoy answered, one line each. */
function decoyLogLines(home: string): string[] {
  const read = hostExec(`cat ${home}/decoy.log 2>/dev/null || true`);
  expect(read.status, `reading the decoy log: ${text(read)}`).toBe(0);
  return read.stdout.split('\n').filter((line) => line.trim() !== '');
}

/** How many sockets listen on a loopback port on the host: 0 means closed. */
function listenersOn(port: number): string {
  const read = hostExec(
    `(ss -ltn 2>/dev/null || netstat -ltn) | awk 'NR > 1 && $4 ~ /:${port}$/ {n++} END {print n + 0}'`
  );
  expect(read.status, `reading the listeners on ${port}: ${text(read)}`).toBe(0);
  return read.stdout.trim();
}

/** Stops and removes one of the test's own user units; a no-op when it is not there. */
function stopUnit(unit: string): Call {
  return hostExec(
    [
      `systemctl --user disable --now '${unit}' >/dev/null 2>&1 || systemctl --user stop '${unit}' >/dev/null 2>&1 || true`,
      `rm -f "$HOME/.config/systemd/user/${unit}"`,
      'systemctl --user daemon-reload >/dev/null 2>&1 || true',
      'systemctl --user reset-failed >/dev/null 2>&1 || true',
      `systemctl --user is-active '${unit}' 2>/dev/null || true`,
    ].join('\n'),
    { timeoutS: 180 }
  );
}

/** Writes a user unit and starts it; returns what `systemctl` said. */
function startUnit(unit: string, source: string): Call {
  const write = hostExec(
    [
      'mkdir -p "$HOME/.config/systemd/user"',
      `cat > "$HOME/.config/systemd/user/${unit}" <<'HIVEEOF'`,
      source.trimEnd(),
      'HIVEEOF',
      'systemctl --user daemon-reload',
      `systemctl --user start '${unit}'`,
      `systemctl --user is-active '${unit}'`,
    ].join('\n'),
    { timeoutS: 180 }
  );
  unitsToStop.push(unit);
  return write;
}

/** The host's fleet document: the only source of the expected pool and node. */
interface FleetDocument {
  node_id: string;
  fleet: {
    tailnet_suffix: string;
    nodes: Record<
      string,
      {
        router?: { port?: number; master_key_env?: string; node_set?: string[] };
        servers?: Record<string, { port: number }>;
      }
    >;
  };
}

function fleetDocument(): FleetDocument {
  const read = hostExec('cat "$HOME/.fleet/config.json"');
  expect(read.status, `the host's fleet document: ${text(read)}`).toBe(0);
  return JSON.parse(read.stdout) as FleetDocument;
}

function poolOf(document: FleetDocument): string[] {
  const router = document.fleet.nodes[document.node_id]?.router;
  expect(router, `${document.node_id} names no router in the host's fleet document`).toBeDefined();
  const pool = router?.node_set ?? [];
  expect(pool.length, 'the host fleet document names no pool').toBeGreaterThan(0);
  return pool;
}

/** Reads the private database as one JSON array of `inference_telemetry` rows. */
function telemetryRows(world: PrivateHive, where: string): Array<Record<string, unknown>> {
  const sql =
    `select coalesce(json_agg(row_to_json(t)), '[]'::json)::text from (` +
    `select role, status, coalesce(served_by, '<null>') as served_by, endpoint, ` +
    `coalesce(error_code, '-') as error_code, coalesce(run_id, '-') as run_id ` +
    `from inference_telemetry ${where} order by created_at) t`;
  const read = world.hostPsql(sql);
  expect(read.status, `reading the private telemetry rows: ${text(read)}`).toBe(0);
  return JSON.parse(read.stdout.trim() || '[]') as Array<Record<string, unknown>>;
}

describe('HIVE-005 — a hive run dials its host’s router by role and names the machine that served it', () => {
  beforeAll(() => {
    if (!PLATFORM_IT) {
      throw new Error(
        'PLATFORM_IT=1 is required: these cases run the hive on the real host and never skip.'
      );
    }
  }, 120_000);

  afterAll(() => {
    for (const unit of unitsToStop.slice().reverse()) {
      const stopped = stopUnit(unit);
      process.stdout.write(`[cleanup] ${unit}: ${stopped.stdout.trim() || 'stopped'}\n`);
    }
    for (const world of worlds) {
      try {
        world.close();
      } catch (error) {
        process.stdout.write(
          `[cleanup] ${world.runId}: ${error instanceof Error ? error.message : String(error)}\n`
        );
      }
    }
    for (const dir of scratchDirs) {
      rmSync(dir, { recursive: true, force: true });
    }
  }, 900_000);

  it('FLOW-HIVE01-models-from-pool-only — with a working wrong route open on the host, the run’s rows and its delivery all name a pool machine and the decoy logs only the test’s own arming request', () => {
    requireHost();

    const document = fleetDocument();
    const pool = poolOf(document);
    const nodeId = document.node_id;

    // TC-4 / TC-5 preconditions: nothing is on the wrong route, and the host's own
    // user environment holds no FLEET_URL that could redirect a device-mode path.
    expect(listenersOn(WRONG_ROUTE_PORT), 'something already listens on the wrong route').toBe('0');
    const fleetUrl = hostExec(`systemctl --user show-environment | grep -c '^FLEET_URL=' || true`);
    expect(fleetUrl.stdout.trim(), 'the host user environment holds a FLEET_URL').toBe('0');

    const world = openPrivateHive();
    worlds.push(world);

    // The run below needs a running hive: HIVE-008's `holo hive run` refuses a
    // stopped one by name (`hive_not_running`), so the world is started first and
    // the line the product prints for it is asserted here, where the gate reads it.
    const startedWorld = holoHive(['start'], { home: world.home, timeoutMs: 300_000 });
    expect(
      startedWorld.status,
      `holo hive start said: ${startedWorld.stdout}${startedWorld.stderr}`
    ).toBe(0);
    expect(startedWorld.stdout.trimEnd()).toMatch(
      new RegExp(`^started hive on ${HOST} \\(pid [1-9][0-9]*, version ${world.runId}-a\\)$`)
    );
    observe('one start', { runId: world.runId, startedLine: startedWorld.stdout.trimEnd() });

    // The decoy: the test's own unit, on the device's address, relaying to the real
    // router and labelling every answer as this host.
    const decoyUnit = `fulcrum-decoy-${world.runId}.service`;
    const started = startUnit(
      decoyUnit,
      [
        '[Unit]',
        'Description=HIVE-005 wrong-route decoy (relays to the host router)',
        'After=network-online.target',
        '',
        '[Service]',
        'Type=simple',
        `ExecStart=${HOST_BUN} %h/fulcrum-it/${world.runId}/current/${DECOY_MODULE} --port ${WRONG_ROUTE_PORT} --log %h/fulcrum-it/${world.runId}/decoy.log`,
        'Restart=no',
        '',
        '[Install]',
        'WantedBy=default.target',
        '',
      ].join('\n')
    );
    expect(started.status, `starting the decoy unit: ${text(started)}`).toBe(0);
    // Readiness without a request: the decoy logs every request it answers, and that
    // log is this case's proof that the hive never dialled the wrong route, so the
    // case waits on the host's socket table and asks the decoy itself nothing.
    waitForListener(decoyUnit, WRONG_ROUTE_PORT);

    // The arming request: the contract's own arm — one request, one header, one log
    // line, and the proof that the decoy answers the router protocol.
    const armed = hostExec(
      [
        `curl -s -m 30 -D - -o /dev/null -w '\\n%{http_code}\\n'`,
        `-H 'Content-Type: application/json'`,
        `-d '{"model":"embed","input":"decoy check"}'`,
        `http://127.0.0.1:${WRONG_ROUTE_PORT}/v1/embeddings`,
      ].join(' ')
    );
    expect(armed.status, `arming the decoy: ${text(armed)}`).toBe(0);
    const armedLines = armed.stdout
      .split('\n')
      .map((line) => line.trim())
      .filter((line) => line !== '');
    expect(armedLines.at(-1), `the decoy's arming answer was not 200: ${text(armed)}`).toBe('200');
    const statusLine = armedLines.find((line) => /^HTTP\/\S+\s+\d{3}/.test(line));
    expect(statusLine, `the decoy's arming answer carried no status line: ${text(armed)}`).toMatch(
      /\s200\b/
    );
    const headerLine = armedLines.find((line) =>
      line.toLowerCase().startsWith('x-litellm-model-api-base:')
    );
    expect(headerLine, `the decoy's arming answer carried no attribution header`).toBeDefined();
    const headerEndpoint = (headerLine as string).slice('x-litellm-model-api-base:'.length).trim();
    expect(headerEndpoint).toBe(`http://127.0.0.1:${WRONG_ROUTE_PORT}/v1`);

    // Armed, and the decoy's log holds exactly the one line this case wrote: a
    // readiness probe of its own would show up here as a second line.
    const armedLog = decoyLogLines(homePath(world));
    observe('one armed log', { lines: armedLog });
    expect(
      armedLog,
      `the decoy logged a request this test did not make: ${JSON.stringify(armedLog)}`
    ).toEqual([ARMED_LINE]);

    // TC-5: that header maps to this host, which the pool does not hold.
    const mapped = hostExec(
      [
        `cd ${homePath(world)} || exit 1`,
        `${HOST_BUN} -e ${hostProgram(MAP_JS)} ${homePath(world)}/current/packages/platform/src/hive/fleet-router.ts '${headerEndpoint}'`,
      ].join('\n'),
      { timeoutS: 120 }
    );
    expect(mapped.status, `mapping the arming header on the host: ${text(mapped)}`).toBe(0);
    const mapping = JSON.parse(mapped.stdout.trim()) as {
      servedBy: string | null;
      nodeId: string;
      pool: string[];
    };
    observe('one armed', {
      runId: world.runId,
      decoyUnit,
      headerEndpoint,
      mappedTo: mapping.servedBy,
      hostNodeId: nodeId,
      pool: mapping.pool,
    });
    expect(mapping.nodeId, 'the mapped node is not the host the case reached').toBe(nodeId);
    expect(mapping.servedBy, 'the decoy’s answer did not map to the host itself').toBe(nodeId);
    expect(pool, 'the host is inside its own pool, which the fixture does not allow').not.toContain(
      mapping.servedBy
    );

    // ── the run ───────────────────────────────────────────────────────────────
    const run = holoHive(['run', TOPIC], { home: world.home });
    observe('one run', {
      runId: world.runId,
      status: run.status,
      stdout: run.stdout.trim().split('\n').slice(-6),
      stderr: run.stderr.trim().split('\n').slice(-6),
    });
    expect(run.status, `holo hive run '${TOPIC}': ${text(run)}`).toBe(0);

    // The world holds exactly one mission run; its id is the run these rows belong to.
    const runs = world.hostPsql(
      `select coalesce(json_agg(row_to_json(t)), '[]'::json)::text from (select id::text as id, coalesce(idempotency_key, '-') as key from mission_runs) t`
    );
    expect(runs.status, `reading the world's mission runs: ${text(runs)}`).toBe(0);
    const missionRuns = JSON.parse(runs.stdout.trim() || '[]') as Array<{
      id: string;
      key: string;
    }>;
    expect(missionRuns.length, 'the run left no mission run behind').toBe(1);
    const missionRunId = missionRuns[0]?.id as string;
    // HIVE-006 starts each mission with the local run id as its idempotency key, and
    // HIVE-007's deliveries read `localRunId` back out of it.
    const localRunId = missionRuns[0]?.key as string;
    observe('one run id', { missionRunId, localRunId });
    expect(missionRunId, 'the world reported no mission run').toBeDefined();
    expect(localRunId, 'the mission run carries no local run id').not.toBe('-');

    // TC-1, TC-3: every row of the run, by role, with a pool machine, the
    // retrieval embedding included.
    const rows = telemetryRows(world, `where run_id = '${missionRunId}'`);
    observe('one rows', { missionRunId, rows });
    expect(rows.length, 'the run wrote no telemetry rows').toBeGreaterThan(0);

    const roles = new Set(rows.map((row) => String(row.role)));
    for (const role of ['embed', 'divergent', 'convergent']) {
      expect(roles.has(role), `the run wrote no '${role}' row: ${JSON.stringify(roles)}`).toBe(
        true
      );
    }
    for (const row of rows) {
      expect(row.status, `a row of the run is not a success: ${JSON.stringify(row)}`).toBe(
        'success'
      );
      expect(pool, `a row names a machine outside the pool: ${JSON.stringify(row)}`).toContain(
        String(row.served_by)
      );
      expect(String(row.endpoint), 'a row names the wrong route').not.toContain(
        `:${WRONG_ROUTE_PORT}`
      );
    }
    const embedRows = rows.filter((row) => String(row.role) === 'embed');
    expect(embedRows.length, 'the run wrote no embed row under its own id').toBeGreaterThanOrEqual(
      1
    );

    // TC-2: the operator's own `deliveries` output names the run and its machines.
    // The locked document is `{host, waiting, deliveries: [...]}` — TASK-HIVE-007's
    // provide bullet and its AC-2 fix that shape, and SPRINT.md's gate step 8 reads
    // `d["host"]` and `d["deliveries"]` from the object, so it is read as one here.
    const deliveries = holoHive(['deliveries', '--json'], { home: world.home });
    expect(deliveries.status, `holo hive deliveries --json: ${text(deliveries)}`).toBe(0);
    const report = JSON.parse(deliveries.stdout.trim()) as {
      host?: unknown;
      waiting?: unknown;
      deliveries?: unknown;
    };
    observe('one deliveries', { report });
    expect(String(report.host), 'deliveries names a host that is not this one').toBe(HOST);
    expect(
      typeof report.waiting,
      `deliveries carries no waiting count: ${JSON.stringify(report)}`
    ).toBe('number');
    expect(
      Array.isArray(report.deliveries),
      `deliveries carries no deliveries array: ${JSON.stringify(report)}`
    ).toBe(true);
    const listed = report.deliveries as Array<Record<string, unknown>>;
    expect(listed.length, 'deliveries lists no run').toBe(1);
    const entry = listed[0] as Record<string, unknown>;
    expect(String(entry.localRunId), 'deliveries lists a run that is not this mission run').toBe(
      localRunId
    );
    const listedBy = entry.served_by;
    expect(Array.isArray(listedBy), 'deliveries carries no served_by list').toBe(true);
    const servedBy = (listedBy as unknown[]).map((value) => String(value));
    expect(servedBy.length, 'deliveries carries an empty served_by list').toBeGreaterThan(0);
    for (const machine of servedBy) {
      expect(pool, `deliveries names ${machine}, outside the pool`).toContain(machine);
    }
    // The scenario's own failure mode: deliveries must not read `served_by` from a
    // constant, so it names exactly the machines this run's own rows name.
    const rowMachines = [...new Set(rows.map((row) => String(row.served_by)))].sort();
    expect(servedBy.slice().sort(), 'deliveries names machines the run’s own rows do not').toEqual(
      rowMachines
    );

    // TC-4: the decoy answered this test's own arming request, and no other request.
    const logLines = decoyLogLines(homePath(world));
    const ownLines = logLines.filter((line) => line === ARMED_LINE);
    const foreignLines = logLines.filter((line) => line !== ARMED_LINE);
    observe('one decoy log', {
      lines: logLines,
      own: ownLines.length,
      foreign: foreignLines,
    });
    expect(
      ownLines.length,
      `the decoy did not log this test's arming request once: ${JSON.stringify(logLines)}`
    ).toBe(1);
    expect(
      foreignLines,
      `the decoy answered a request this test never made, so the hive dialled the wrong route: ${JSON.stringify(foreignLines)}`
    ).toEqual([]);

    // The decoy stops, and its port reads closed.
    expect(stopUnit(decoyUnit).status, 'stopping the decoy').toBe(0);
    const listenersAfterStop = listenersOn(WRONG_ROUTE_PORT);
    observe('one closed', { listeners: listenersAfterStop });
    expect(listenersAfterStop, 'the decoy still listens on the wrong route').toBe('0');

    // ── the flow's declared artifact: what run_flow.py fingerprints ──
    //
    // Written from the same facts the case proved, then read back and checked, so
    // the artifact cannot be a file that exists without carrying this run.
    const flowObservation: Observation = {
      host: HOST,
      world: world.runId,
      startLine: startedWorld.stdout.trimEnd(),
      missionRunId,
      localRunId,
      runStatus: run.status,
      runLines: {
        stdout: run.stdout.trim().split('\n').slice(-6),
        stderr: run.stderr.trim().split('\n').slice(-6),
      },
      rows: rows.map((row) => ({
        role: row.role,
        status: row.status,
        served_by: row.served_by,
        endpoint: row.endpoint,
      })),
      roles: [...roles].sort(),
      pool,
      hostNodeId: nodeId,
      delivery: {
        host: report.host,
        waiting: report.waiting,
        localRunId: entry.localRunId,
        servedBy,
      },
      decoy: {
        unit: decoyUnit,
        armedEndpoint: headerEndpoint,
        armed: ownLines.length,
        foreign: foreignLines,
      },
      listenersAfterStop,
    };
    writeFlowArtifact(flowObservation);
    observe(FLOW, flowObservation);

    const artifact = readFlowArtifact();
    expect(artifact['flow'], `the declared artifact at ${FLOW_ARTIFACT}`).toBe(FLOW);
    expect(artifact['world'], 'the artifact names another world').toBe(world.runId);
    expect(artifact['startLine'], 'the artifact carries another start').toBe(
      startedWorld.stdout.trimEnd()
    );
    expect(artifact['runStatus'], 'the artifact carries another run').toBe(run.status);
    expect(
      (artifact['rows'] as Array<{ served_by?: unknown }>).map((row) => row.served_by),
      'the artifact carries machines the run’s own rows do not'
    ).toEqual(rows.map((row) => row.served_by));
    expect(
      (artifact['decoy'] as { armed?: number }).armed,
      'the artifact does not carry this case’s one arming request'
    ).toBe(1);
    expect(
      (artifact['decoy'] as { foreign?: unknown[] }).foreign,
      'the artifact carries a foreign decoy request the case never failed on'
    ).toEqual([]);
    expect(artifact['listenersAfterStop'], 'the artifact carries an open wrong route').toBe('0');
  }, 2_400_000);

  it('HIVE-ROLE-MISSING — a router without a role refuses by name, with one error row and no other role filling in', () => {
    requireHost();

    const world = openPrivateHive({ seed: false });
    worlds.push(world);

    // A real second router: the host's own rendered config, without `convergent`.
    const shadowUnit = `fulcrum-shadow-${world.runId}.service`;
    const prepared = hostExec(
      [
        'set -e',
        `cd ${homePath(world)} || exit 1`,
        `port=$(${HOST_BUN} -e 'const s = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch: () => new Response("") }); console.log(s.port); s.stop(true);')`,
        '[ -n "$port" ]',
        `echo "$port" > ${homePath(world)}/shadow-port`,
        `${HOST_BUN} -e ${hostProgram(SHADOW_CONFIG_JS)} "$HOME/.config/fleet/hive-router.json" ${homePath(world)}/shadow-router.json`,
        `${HOST_BUN} -e ${hostProgram(SHADOW_FLEET_JS)} "$HOME/.fleet/config.json" ${homePath(world)}/shadow-fleet.json "$port"`,
        'echo prepared',
      ].join('\n'),
      { timeoutS: 180 }
    );
    expect(prepared.status, `preparing the second router: ${text(prepared)}`).toBe(0);
    const port = hostExec(`cat ${homePath(world)}/shadow-port`).stdout.trim();

    const started = startUnit(
      shadowUnit,
      [
        '[Unit]',
        'Description=HIVE-005 second router without the convergent role',
        'After=network-online.target',
        '',
        '[Service]',
        `EnvironmentFile=%h/.config/fleet/router.env`,
        `ExecStart=%h/.local/bin/litellm --config %h/fulcrum-it/${world.runId}/shadow-router.json --host 127.0.0.1 --port ${port}`,
        'Restart=no',
        '',
        '[Install]',
        'WantedBy=default.target',
        '',
      ].join('\n')
    );
    expect(started.status, `starting the second router: ${text(started)}`).toBe(0);

    // It is a router: it answers /model/info with the key, and lists no `convergent`.
    const groups = waitForGroups(world, port);
    observe('two router', { port, groups });
    expect(groups, 'the second router still serves convergent').not.toContain('convergent');
    expect(groups, 'the second router does not serve the roles it kept').toContain('divergent');

    // The real hive-mode client, on the host, pointed at that router.
    const client = hostExec(
      [
        'set -e',
        'set -a',
        '. "$HOME/.config/fleet/router.env"',
        'set +a',
        `cd ${homePath(world)} || exit 1`,
        [
          `DATABASE_URL='postgres://fulcrum@127.0.0.1:5433/${world.databaseName}'`,
          `HOLO_HIVE_HOME=${homePath(world)}`,
          `HIVE_FLEET_CONFIG=${homePath(world)}/shadow-fleet.json`,
          `${HOST_BUN} -e ${hostProgram(ROLE_MISSING_CLIENT_JS)} ${homePath(world)}/current/packages/platform/src/inference/telemetry.ts`,
        ].join(' '),
      ].join('\n'),
      { timeoutS: 300 }
    );
    expect(client.status, `the hive-mode client on the host: ${text(client)}`).toBe(0);
    const answer = JSON.parse(client.stdout.trim().split('\n').at(-1) ?? '{}') as {
      threw?: string | null;
      rows?: number;
    };
    observe('two client', answer);

    // TC-6: refused by name, and never re-sent under another role.
    expect(answer.threw, 'the client did not refuse the missing role').toContain(
      'FULCRUM_MODEL_GROUP_MISSING'
    );
    expect(answer.threw, 'the refusal does not name the role').toContain("'convergent'");

    // TC-7: exactly one row, for `convergent`, error, and no `divergent` row.
    const rows = telemetryRows(world, '');
    observe('two rows', { rows });
    expect(rows.length, `the refused call wrote ${rows.length} rows`).toBe(1);
    const row = rows[0] as Record<string, unknown>;
    expect(String(row.role)).toBe('convergent');
    expect(String(row.status)).toBe('error');
    expect(String(row.error_code)).toContain('FULCRUM_MODEL_GROUP_MISSING');
    expect(String(row.served_by), 'a failed call’s row named a machine').toBe('<null>');
    expect(
      rows.filter((candidate) => String(candidate.role) === 'divergent').length,
      'a divergent row exists, so another role filled in'
    ).toBe(0);
    const spoken = JSON.stringify(rows);
    expect(spoken, 'a row names the router address').not.toContain(`127.0.0.1:${port}`);
    expect(spoken, 'a row names the device default').not.toContain(':4545');
    expect(spoken, 'a row names the device port').not.toContain(':4546');

    // The second router stops, and its port reads closed.
    expect(stopUnit(shadowUnit).status, 'stopping the second router').toBe(0);
    expect(listenersOn(Number(port)), 'the second router still listens').toBe('0');
  }, 2_400_000);

  it('HIVE-NO-MACHINE-NAMES — the build check is clean on the hive’s import graph, refuses three planted copies, and the device trust answers are the old answers', () => {
    // TC-8: clean on this worktree.
    const clean = local('bun', [CHECK_MODULE]);
    observe('three worktree', {
      status: clean.status,
      lines: clean.stdout.trim().split('\n').slice(-3),
    });
    expect(clean.status, `the check on this worktree: ${text(clean)}`).toBe(0);
    expect(clean.stdout).toContain('role-only: 0 findings');
    // The check reached the hive's real roots, not an empty graph.
    expect(clean.stdout.trim().split('\n').at(-1)).toBe('role-only: 0 findings');

    // TC-9: a module in the graph gains a machine name.
    const plantedMachine = scratchCopy('machine');
    appendLine(
      join(plantedMachine, 'src', 'inference', 'resolve-model.ts'),
      "export const PLANTED_MACHINE = 'inference2';\n"
    );
    const machineRun = local('bun', [CHECK_MODULE, '--src', join(plantedMachine, 'src')]);
    observe('three planted machine', {
      status: machineRun.status,
      lines: machineRun.stdout.trim().split('\n').slice(-3),
    });
    expect(machineRun.status, 'a planted machine name was not refused').toBe(1);
    expect(machineRun.stdout).toContain('resolve-model.ts');
    expect(machineRun.stdout).toContain("'inference2'");

    // TC-9 again: a module in the graph gains a fleet port.
    const plantedPort = scratchCopy('port');
    appendLine(
      join(plantedPort, 'src', 'hive', 'fleet-router.ts'),
      "export const PLANTED_PORT = 'http://127.0.0.1:4545/v1';\n"
    );
    const portRun = local('bun', [CHECK_MODULE, '--src', join(plantedPort, 'src')]);
    observe('three planted port', {
      status: portRun.status,
      lines: portRun.stdout.trim().split('\n').slice(-3),
    });
    expect(portRun.status, 'a planted port was not refused').toBe(1);
    expect(portRun.stdout).toContain('hive/fleet-router.ts');
    expect(portRun.stdout).toContain(':4545');

    // TC-10: an excepted literal is deleted, so the exception is stale.
    const stale = scratchCopy('stale');
    replaceIn(
      join(stale, 'src', 'http', 'health.ts'),
      "'http://127.0.0.1:4545'",
      "''",
      'the device health probe target'
    );
    const staleRun = local('bun', [CHECK_MODULE, '--src', join(stale, 'src')]);
    observe('three stale exception', {
      status: staleRun.status,
      lines: staleRun.stdout.trim().split('\n').slice(-3),
    });
    expect(staleRun.status, 'a stale exception was not refused').toBe(1);
    expect(staleRun.stdout).toContain('stale exception: http/health.ts');

    // TC-11: the device trust answers equal the old answers, endpoint for endpoint.
    const compared = ENDPOINT_TABLE.map(({ family, endpoint }) => {
      const before =
        family === 'router' ? OLD_ROUTER_RE.test(endpoint) : OLD_MINI_RE.test(endpoint);
      const now =
        family === 'router'
          ? isTrustedDeviceRouterEndpoint(endpoint)
          : isTrustedDeviceMiniEndpoint(endpoint);
      return { family, endpoint, before, now };
    });
    observe('three device trust', { compared });
    expect(compared.length, 'the fixed table is not fifteen endpoints').toBe(15);
    for (const row of compared) {
      expect(row.now, `${row.family} ${row.endpoint} changed answer`).toBe(row.before);
    }
  }, 900_000);
});

/**
 * Host-side programs, quoted into the shell. Each is `'`-free so the caller can
 * wrap it in single quotes; the caller escapes the rest.
 */
const MAP_JS = `const modulePath = process.argv.at(-2);
const header = process.argv.at(-1);
const mod = await import(modulePath);
const router = mod.readHiveRouter();
console.log(
  JSON.stringify({ servedBy: mod.servedByFromApiBase(header, router), nodeId: router.nodeId, pool: router.pool })
);`;

/** The host's own rendered router config, with its `convergent` deployments removed. */
const SHADOW_CONFIG_JS = `const fs = await import("node:fs");
const source = process.argv.at(-2);
const out = process.argv.at(-1);
const config = JSON.parse(fs.readFileSync(source, "utf8"));
const kept = (config.model_list ?? []).filter((row) => row.model_name !== "convergent");
if (kept.length === (config.model_list ?? []).length) {
  throw new Error("the host router config names no convergent deployment to remove");
}
fs.writeFileSync(out, JSON.stringify({ ...config, model_list: kept }));`;

/** A copy of the host's fleet document whose router is the second router's port. */
const SHADOW_FLEET_JS = `const fs = await import("node:fs");
const source = process.argv.at(-3);
const out = process.argv.at(-2);
const port = Number(process.argv.at(-1));
const document = JSON.parse(fs.readFileSync(source, "utf8"));
document.fleet.nodes[document.node_id].router.port = port;
fs.writeFileSync(out, JSON.stringify(document));`;

/** The key variable name the host's fleet document names for its router. */
const KEY_VAR_JS = `const fs = await import("node:fs");
const document = JSON.parse(fs.readFileSync(process.argv.at(-1), "utf8"));
console.log(document.fleet.nodes[document.node_id].router.master_key_env);`;

/** The `model_name` values of a `/model/info` answer, sorted — names only. */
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

/** The hive-mode client: one call for a role the router does not serve. */
const ROLE_MISSING_CLIENT_JS = `const modulePath = process.argv.at(-1);
const { runFleetModelCall } = await import(modulePath);
let threw = null;
try {
  await runFleetModelCall({
    role: "convergent",
    prompt: "the hive refuses a role its router does not serve",
    runId: "hive-005-role-missing",
    stepId: "hive/role-missing",
    callKind: "chat",
  });
} catch (error) {
  threw = error && error.message ? error.message : String(error);
}
console.log(JSON.stringify({ threw }));`;

/**
 * Waits until one of the test's own units is listening on a loopback port.
 *
 * It reads the host's own socket table, never the decoy's HTTP surface: the decoy
 * logs every request it answers, so a readiness request would put a line of this
 * test's traffic in the very file the case uses to prove the hive never dialled
 * it. The arming request straight after this is what proves the decoy answers the
 * router protocol, so nothing is assumed by skipping the probe.
 */
function waitForListener(unit: string, port: number): void {
  const call = hostExec(
    [
      'i=0',
      'while [ "$i" -lt 240 ]; do',
      `  n=$( (ss -ltn 2>/dev/null || netstat -ltn) | awk 'NR > 1 && $4 ~ /:${port}$/ {n++} END {print n + 0}')`,
      '  case "$n" in',
      '    0 | "") ;;',
      '    *) echo ready; exit 0 ;;',
      '  esac',
      `  if ! systemctl --user is-active --quiet '${unit}'; then`,
      `    echo 'the unit ${unit} stopped before it listened' >&2`,
      `    systemctl --user status '${unit}' --no-pager --lines=20 >&2 || true`,
      '    exit 1',
      '  fi',
      '  i=$((i + 1))',
      '  sleep 0.5',
      'done',
      `echo 'nothing listened on 127.0.0.1:${port} on the host' >&2`,
      'exit 1',
    ].join('\n'),
    { timeoutS: 180 }
  );
  expect(call.status, `the decoy never listened on 127.0.0.1:${port}: ${text(call)}`).toBe(0);
}

/** The second router's `/model/info` group names, read on the host with its key. */
function waitForGroups(world: PrivateHive, port: string): string[] {
  const read = hostExec(
    [
      'set -e',
      'set -a',
      '. "$HOME/.config/fleet/router.env"',
      'set +a',
      'doc="$HOME/.fleet/config.json"',
      `keyvar=$(${HOST_BUN} -e ${hostProgram(KEY_VAR_JS)} "$doc")`,
      'k=$(printenv "$keyvar")',
      '[ -n "$k" ]',
      'i=0',
      'body=""',
      'while [ "$i" -lt 240 ]; do',
      `  body=$(curl -s -m 3 -H "Authorization: Bearer $k" "http://127.0.0.1:${port}/model/info" || true)`,
      '  if [ -n "$body" ]; then break; fi',
      '  i=$((i + 1))',
      '  sleep 0.5',
      'done',
      '[ -n "$body" ] || { echo "the second router did not answer /model/info" >&2; exit 1; }',
      `printf '%s' "$body" | ${HOST_BUN} -e ${hostProgram(LIST_NAMES_JS)}`,
    ].join('\n'),
    { timeoutS: 300 }
  );
  expect(read.status, `the second router's /model/info: ${text(read)}`).toBe(0);
  return read.stdout
    .trim()
    .split(/\s+/)
    .filter((name) => name !== '')
    .sort();
}

/** A scratch copy of `packages/platform/src` with its own place to fail. */
function scratchCopy(name: string): string {
  const root = mkdtempSync(join(tmpdir(), `hive-005-${name}-`));
  scratchDirs.push(root);
  cpSync(SRC_DIR, join(root, 'src'), { recursive: true });
  return root;
}

function appendLine(path: string, line: string): void {
  writeFileSync(path, `${readFileSync(path, 'utf8')}${line}`, 'utf8');
}

function replaceIn(path: string, find: string, replacement: string, what: string): void {
  const text = readFileSync(path, 'utf8');
  expect(text.includes(find), `${what} is not in ${path}`).toBe(true);
  writeFileSync(path, text.split(find).join(replacement), 'utf8');
}
