#!/usr/bin/env bun
/**
 * Render the hive host's fleet document into the LiteLLM router config.
 *
 * The fleet document is the only place a machine, a pool address or a model
 * name is allowed to live: this renderer is what turns it into the router's
 * model list, so no script and no config file carries one.
 *
 *   bun scripts/hive-router-config.ts < fleet.json            # the LiteLLM config
 *   bun scripts/hive-router-config.ts --router-port < fleet.json
 *   bun scripts/hive-router-config.ts --key-env < fleet.json
 *   bun scripts/hive-router-config.ts --roles < fleet.json     # sorted role names
 *
 * A document that cannot render the router is refused by field path:
 *   fleet_document_invalid: <field path>   (exit 1)
 *
 * Every role in `fleet.roles` is served by every model server of every machine
 * in `fleet.nodes[node_id].router.node_set` whose `serves` names that role:
 *   api_base = http://<machine>.<tailnet_suffix>:<server port>/v1
 * The pool's model servers take no key; `"none"` fills the field the OpenAI
 * client requires.
 */
import { readFileSync } from 'node:fs';

type Json = Record<string, unknown>;

const RENDERER = 'hive-router-config';

function refuse(field: string): never {
  process.stderr.write(`${RENDERER}: fleet_document_invalid: ${field}\n`);
  process.exit(1);
}

function usage(): never {
  process.stderr.write(
    `usage: ${RENDERER} [--router-port | --key-env | --roles] < fleet-document.json\n`
  );
  process.exit(2);
}

function isObject(value: unknown): value is Json {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isFilled(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0;
}

function isInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value);
}

/** The last path segment of a weights reference: `org/model-name` → `model-name`. */
function weightsModel(weights: string): string {
  const segments = weights.split('/').filter((segment) => segment.length > 0);
  return segments[segments.length - 1] ?? weights;
}

/** JSON with every object's keys sorted, so one document always renders the same bytes. */
function canonical(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(canonical);
  }
  if (isObject(value)) {
    const out: Json = {};
    for (const key of Object.keys(value).sort()) {
      out[key] = canonical(value[key]);
    }
    return out;
  }
  return value;
}

interface FleetRole {
  name: string;
  weights: string;
  mode: 'chat' | 'embedding';
}

interface Deployment {
  model_name: string;
  litellm_params: { model: string; api_base: string; api_key: string };
  model_info: { mode: 'chat' | 'embedding' };
}

interface Fleet {
  nodeId: string;
  port: number;
  keyEnv: string;
  nodeSet: string[];
  suffix: string;
  roles: FleetRole[];
  deployments: Deployment[];
}

function parseFleet(raw: string): Fleet {
  let document: unknown;
  try {
    document = JSON.parse(raw);
  } catch {
    refuse('(document)');
  }
  if (!isObject(document)) refuse('(document)');

  const nodeId = document.node_id;
  if (!isFilled(nodeId)) refuse('node_id');

  const fleet = document.fleet;
  if (!isObject(fleet)) refuse('fleet');

  const suffix = fleet.tailnet_suffix;
  if (!isFilled(suffix)) refuse('fleet.tailnet_suffix');

  const nodes = fleet.nodes;
  if (!isObject(nodes)) refuse('fleet.nodes');

  const self = nodes[nodeId];
  if (!isObject(self)) refuse(`fleet.nodes.${nodeId}`);

  const router = self.router;
  if (!isObject(router)) refuse(`fleet.nodes.${nodeId}.router`);

  const port = router.port;
  if (!isInteger(port)) refuse(`fleet.nodes.${nodeId}.router.port`);

  const keyEnv = router.master_key_env;
  if (typeof keyEnv !== 'string' || !/^[A-Z][A-Z0-9_]*$/.test(keyEnv)) {
    refuse(`fleet.nodes.${nodeId}.router.master_key_env`);
  }

  const nodeSet = router.node_set;
  if (!Array.isArray(nodeSet) || nodeSet.length === 0) {
    refuse(`fleet.nodes.${nodeId}.router.node_set`);
  }
  const pool: string[] = [];
  for (const machine of nodeSet) {
    if (!isFilled(machine) || machine === nodeId) refuse(`fleet.nodes.${nodeId}.router.node_set`);
    pool.push(machine);
  }

  const rolesAt = 'fleet.roles';
  const rawRoles = fleet.roles;
  if (!isObject(rawRoles)) refuse(rolesAt);

  const roles: FleetRole[] = [];
  for (const name of Object.keys(rawRoles).sort()) {
    const role = rawRoles[name];
    if (!isObject(role)) refuse(`${rolesAt}.${name}`);
    const weights = role.weights;
    if (!isFilled(weights)) refuse(`${rolesAt}.${name}.weights`);
    const kind = role.kind;
    if (kind !== 'chat' && kind !== 'embedding') refuse(`${rolesAt}.${name}.kind`);
    roles.push({ name, weights, mode: kind });
  }
  if (roles.length === 0) refuse(rolesAt);

  const deployments: Deployment[] = [];
  for (const role of roles) {
    const served: Deployment[] = [];
    for (const machine of pool) {
      const node = nodes[machine];
      if (!isObject(node)) refuse(`fleet.nodes.${machine}`);
      const servers = node.servers;
      if (!isObject(servers)) refuse(`fleet.nodes.${machine}.servers`);
      for (const serverName of Object.keys(servers).sort()) {
        const server = servers[serverName];
        const at = `fleet.nodes.${machine}.servers.${serverName}`;
        if (!isObject(server)) refuse(at);
        const serverPort = server.port;
        if (!isInteger(serverPort)) refuse(`${at}.port`);
        const serves = server.serves;
        if (!isObject(serves)) refuse(`${at}.serves`);
        if (!serves[role.name]) continue;
        served.push({
          model_name: role.name,
          litellm_params: {
            model: `openai/${weightsModel(role.weights)}`,
            api_base: `http://${machine}.${suffix}:${serverPort}/v1`,
            api_key: 'none',
          },
          model_info: { mode: role.mode },
        });
      }
    }
    if (served.length === 0) refuse(`${rolesAt}.${role.name} is served by no machine in the pool`);
    deployments.push(...served);
  }

  deployments.sort((a, b) => {
    if (a.model_name !== b.model_name) return a.model_name < b.model_name ? -1 : 1;
    return a.litellm_params.api_base < b.litellm_params.api_base ? -1 : 1;
  });

  return { nodeId, port, keyEnv, nodeSet: pool, suffix, roles, deployments };
}

function main(argv: string[]): void {
  let mode: 'config' | 'port' | 'key-env' | 'roles' = 'config';
  for (const flag of argv) {
    if (flag === '--router-port') mode = 'port';
    else if (flag === '--key-env') mode = 'key-env';
    else if (flag === '--roles') mode = 'roles';
    else usage();
  }

  const fleet = parseFleet(readFileSync(0, 'utf8'));

  if (mode === 'port') {
    process.stdout.write(`${fleet.port}\n`);
    return;
  }
  if (mode === 'key-env') {
    process.stdout.write(`${fleet.keyEnv}\n`);
    return;
  }
  if (mode === 'roles') {
    process.stdout.write(`${fleet.roles.map((role) => role.name).join(' ')}\n`);
    return;
  }

  const config = canonical({
    model_list: fleet.deployments,
    general_settings: { master_key: `os.environ/${fleet.keyEnv}` },
  });
  process.stdout.write(`${JSON.stringify(config, null, 2)}\n`);
}

main(process.argv.slice(2));
