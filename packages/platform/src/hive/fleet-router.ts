/**
 * HIVE-010 — the hive's model router, found only through its host's fleet document.
 *
 * The hive runs in-process on its own host, beside a keyed LiteLLM router listening
 * on loopback. Nothing here names a machine, a model or a port: the node, the router
 * port, the pool and the tailnet suffix all come from the host's fleet document that
 * `scripts/hive-host-prepare.sh` writes to `~/.fleet/config.json`, and the router's
 * key comes from `~/.config/fleet/router.env` read as a FILE — never through a shell,
 * never from an environment variable a caller could have pointed somewhere else.
 *
 * Three answers:
 *   readHiveRouter()          where this host's router is, and how to authorise to it
 *   checkHiveRoles()          the hive's three roles, read from /model/info with the key
 *   servedByFromApiBase()     which fleet node served a call, from the router's own header
 *
 * Two refusals, by name, naming only the state:
 *   FULCRUM_ROUTER_NOT_RUNNING  nothing answers where the document says the router is
 *   FULCRUM_ROUTER_NOT_FLEET    something answers there that is not the fleet router,
 *                               or the key variable the document names has no value
 *
 * The key never leaves this module: `readHiveRouter()` captures it once in a closure
 * reachable only as `authorization()`, so the router object can be stringified, logged
 * or attached to a caller's error without carrying the key with it.
 *
 * Usage:
 *   bun packages/platform/src/hive/fleet-router.ts
 *   {"divergent":true,"convergent":true,"embed":true}
 *
 * A refusal prints `{"error":"<code>"}` on stdout and the state's sentence on stderr,
 * and exits 1:
 *   bun packages/platform/src/hive/fleet-router.ts
 *   {"error":"FULCRUM_ROUTER_NOT_RUNNING"}
 */
import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

/** The two states a hive router read can be in when it is not a working fleet router. */
export type FleetRouterCode = 'FULCRUM_ROUTER_NOT_RUNNING' | 'FULCRUM_ROUTER_NOT_FLEET';

/**
 * The one sentence each state is reported with. Neither names a host, an address, a
 * port or the key: the state is all a caller may quote.
 */
const STATE_MESSAGES: Record<FleetRouterCode, string> = {
  FULCRUM_ROUTER_NOT_RUNNING:
    "FULCRUM_ROUTER_NOT_RUNNING: the hive's model router is not running on this host",
  FULCRUM_ROUTER_NOT_FLEET:
    "FULCRUM_ROUTER_NOT_FLEET: the program on the router's port is not the fleet router, or it refused the key",
};

/** A refused router read. `code` is the state; `message` is the state's one sentence. */
export class FleetRouterError extends Error {
  readonly code: FleetRouterCode;

  constructor(code: FleetRouterCode) {
    super(STATE_MESSAGES[code]);
    this.name = 'FleetRouterError';
    this.code = code;
  }
}

/** The hive's three roles. No other group the router happens to list is the hive's. */
export type HiveRoles = {
  divergent: boolean;
  convergent: boolean;
  embed: boolean;
};

/**
 * Where this host's router is and how to authorise to it.
 *
 * `port` and `pool` are held as values for this host's own callers; `authorization()`
 * is the only way to reach the key, and nothing serialises it.
 */
export interface HiveRouter {
  /** This host's own node name, from the document. */
  readonly nodeId: string;
  /** The router's loopback port, from the document. Never a default. */
  readonly port: number;
  /** The fleet's tailnet suffix, from the document. */
  readonly tailnetSuffix: string;
  /** Every node the document names, so a serving machine can be recognised. */
  readonly nodeNames: string[];
  /** The machines the router serves the hive's roles from (`router.node_set`). */
  readonly pool: string[];
  /** `Bearer <key>`, read from the key file the document's variable names. */
  readonly authorization: () => string;
}

type Env = Readonly<Record<string, string | undefined>>;
type Json = Record<string, unknown>;

const ROLE_READ_TIMEOUT_MS = 10_000;
const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '::1', '[::1]']);

function isObject(value: unknown): value is Json {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isFilled(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0;
}

function isPort(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value > 0 && value <= 65_535;
}

function refuse(code: FleetRouterCode): never {
  throw new FleetRouterError(code);
}

/** Read a file as text, or refuse with `code`. Never quotes the path it failed on. */
function readOrRefuse(path: string, code: FleetRouterCode): string {
  try {
    return readFileSync(path, 'utf8');
  } catch {
    return refuse(code);
  }
}

/** `HIVE_FLEET_CONFIG`, else the host's own `~/.fleet/config.json`. */
function fleetDocumentPath(env: Env): string {
  const override = env.HIVE_FLEET_CONFIG;
  return isFilled(override) ? override : join(homedir(), '.fleet', 'config.json');
}

/** The key file `scripts/hive-host-prepare.sh` fills. Not relocated by the document. */
function routerEnvPath(): string {
  return join(homedir(), '.config', 'fleet', 'router.env');
}

/**
 * One `KEY=value` line's pair, with an optional leading `export ` and surrounding
 * quotes stripped; `null` for a line that names no variable.
 */
function parseAssignment(line: string): [string, string] | null {
  const trimmed = line.trim();
  const body = trimmed.startsWith('export ') ? trimmed.slice('export '.length).trim() : trimmed;
  const at = body.indexOf('=');
  if (at <= 0) return null;
  const name = body.slice(0, at).trim();
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(name)) return null;
  let value = body.slice(at + 1).trim();
  for (const quote of ['"', "'"]) {
    if (value.length >= 2 && value.startsWith(quote) && value.endsWith(quote)) {
      value = value.slice(1, -1);
      break;
    }
  }
  return value.length === 0 ? null : [name, value];
}

/** Every `KEY=value` pair in the key file, read as a file rather than through a shell. */
function readRouterEnv(): Map<string, string> {
  const values = new Map<string, string>();
  for (const line of readOrRefuse(routerEnvPath(), 'FULCRUM_ROUTER_NOT_FLEET').split('\n')) {
    const entry = parseAssignment(line);
    if (entry !== null) values.set(entry[0], entry[1]);
  }
  return values;
}

/**
 * The host's fleet document, parsed.
 *
 * A document that cannot be read, cannot be parsed, or does not describe a router for
 * this node is `FULCRUM_ROUTER_NOT_RUNNING`: the hive cannot find its router, which is
 * the same state as the router not being up. Only the key's absence is
 * `FULCRUM_ROUTER_NOT_FLEET`, because that is the state where something was found but
 * the hive cannot speak to it.
 */
function readFleetDocument(env: Env): Json {
  let parsed: unknown;
  try {
    parsed = JSON.parse(readOrRefuse(fleetDocumentPath(env), 'FULCRUM_ROUTER_NOT_RUNNING'));
  } catch {
    return refuse('FULCRUM_ROUTER_NOT_RUNNING');
  }
  if (!isObject(parsed)) refuse('FULCRUM_ROUTER_NOT_RUNNING');
  return parsed;
}

/**
 * The hive's router on this host: `node_id`, then `fleet.nodes[node_id].router`, then
 * the key variable that entry names. There is no default port and no fallback address,
 * so an unset document cannot reach some other program.
 */
export function readHiveRouter(env: Env = process.env): HiveRouter {
  const document = readFleetDocument(env);

  const nodeId = document.node_id;
  if (!isFilled(nodeId)) refuse('FULCRUM_ROUTER_NOT_RUNNING');

  const fleet = document.fleet;
  if (!isObject(fleet)) refuse('FULCRUM_ROUTER_NOT_RUNNING');

  const tailnetSuffix = fleet.tailnet_suffix;
  if (!isFilled(tailnetSuffix)) refuse('FULCRUM_ROUTER_NOT_RUNNING');

  const nodes = fleet.nodes;
  if (!isObject(nodes)) refuse('FULCRUM_ROUTER_NOT_RUNNING');

  const self = nodes[nodeId];
  if (!isObject(self)) refuse('FULCRUM_ROUTER_NOT_RUNNING');

  const router = self.router;
  if (!isObject(router)) refuse('FULCRUM_ROUTER_NOT_RUNNING');

  const port = router.port;
  if (!isPort(port)) refuse('FULCRUM_ROUTER_NOT_RUNNING');

  const keyVariable = router.master_key_env;
  if (!isFilled(keyVariable)) refuse('FULCRUM_ROUTER_NOT_RUNNING');

  const nodeSet = router.node_set;
  if (!Array.isArray(nodeSet) || nodeSet.length === 0) refuse('FULCRUM_ROUTER_NOT_RUNNING');
  const pool: string[] = [];
  for (const machine of nodeSet) {
    if (!isFilled(machine)) refuse('FULCRUM_ROUTER_NOT_RUNNING');
    pool.push(machine);
  }

  const key = readRouterEnv().get(keyVariable);
  if (!isFilled(key)) refuse('FULCRUM_ROUTER_NOT_FLEET');

  return {
    nodeId,
    port,
    tailnetSuffix,
    nodeNames: Object.keys(nodes),
    pool,
    authorization: () => `Bearer ${key}`,
  };
}

/** Every `model_name` the answer lists, or `null` when the answer is not `/model/info`. */
function modelNamesFrom(body: unknown): string[] | null {
  if (!isObject(body)) return null;
  const data = body.data;
  if (!Array.isArray(data)) return null;
  const names: string[] = [];
  for (const row of data) {
    if (!isObject(row)) return null;
    const name = row.model_name;
    if (typeof name !== 'string') return null;
    names.push(name);
  }
  return names;
}

/** The answer's JSON body, or `null` when it is not JSON at all. */
async function bodyOf(res: Response): Promise<unknown> {
  try {
    return await res.json();
  } catch {
    return null;
  }
}

/**
 * The hive's three roles, read from the router's `/model/info` WITH the key.
 *
 * Exactly `divergent`, `convergent` and `embed`, each true when the router lists at
 * least one deployment whose `model_name` is that role. The router's list is never
 * compared with a fixed one, so a router that also serves other groups still reads
 * true for these three.
 */
export async function checkHiveRoles(router: HiveRouter = readHiveRouter()): Promise<HiveRoles> {
  let res: Response;
  try {
    res = await fetch(`http://127.0.0.1:${router.port}/model/info`, {
      headers: { accept: 'application/json', authorization: router.authorization() },
      signal: AbortSignal.timeout(ROLE_READ_TIMEOUT_MS),
    });
  } catch {
    // A refused connection, a refused key handshake or a timeout: nothing is serving
    // the hive's roles where the document says its router is.
    return refuse('FULCRUM_ROUTER_NOT_RUNNING');
  }

  const names = res.status === 200 ? modelNamesFrom(await bodyOf(res)) : null;
  if (names === null) refuse('FULCRUM_ROUTER_NOT_FLEET');

  const groups = new Set(names);
  return {
    divergent: groups.has('divergent'),
    convergent: groups.has('convergent'),
    embed: groups.has('embed'),
  };
}

/**
 * The fleet node that served a call, from the router's `x-litellm-model-api-base`
 * header.
 *
 * A loopback address means the host served it itself, so it reads as this host's own
 * name; `<name>.<tailnet_suffix>` reads as `<name>` when the document names that node;
 * anything else — an empty, an unparsable or a missing header, a host outside the
 * document — reads as `null`. The mapping names any node in the document, not just a
 * pool member, so HIVE-005 can hold a `served_by` to the pool and see a host-served
 * call fail that check rather than read as unknown.
 */
export function servedByFromApiBase(
  header: string | null | undefined,
  router: HiveRouter = readHiveRouter()
): string | null {
  const value = (header ?? '').trim();
  if (value.length === 0) return null;

  let hostname: string;
  try {
    hostname = new URL(value).hostname;
  } catch {
    return null;
  }
  if (LOOPBACK_HOSTS.has(hostname)) return router.nodeId;

  const suffix = `.${router.tailnetSuffix}`;
  if (!hostname.endsWith(suffix)) return null;
  const name = hostname.slice(0, -suffix.length);
  return router.nodeNames.includes(name) ? name : null;
}

// Import-safe module: the entrypoint runs only when this file IS the entry
// (`bun packages/platform/src/hive/fleet-router.ts`), so HIVE-005, HIVE-007 and
// HIVE-008 import these functions without running a probe.
if (import.meta.main) {
  try {
    process.stdout.write(`${JSON.stringify(await checkHiveRoles())}\n`);
  } catch (error) {
    if (!(error instanceof FleetRouterError)) throw error;
    process.stdout.write(`${JSON.stringify({ error: error.code })}\n`);
    process.stderr.write(`${error.message}\n`);
    process.exit(1);
  }
}
