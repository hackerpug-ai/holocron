#!/usr/bin/env bun
/**
 * holo fleet:bind-check — compare each mini's live :8003/v1/models set against
 * that node's ~/models/fulcrum bind directory (FUL-FIX-021).
 *
 * One GET per node to its OWN :8003/v1/models. One `ls` of ~/models/fulcrum
 * over the documented SSH alias. Verdicts never come from the LiteLLM router
 * /v1/models alias list.
 *
 * Exit 0 only when every probed node has drift=0 (served ids ⊆ bind entries
 * is equality). Exit 1 on drift, unreachable node, empty bind, empty served
 * set, or a transport error.
 *
 * Flags:
 *   --json   append the machine-readable report (single line)
 *
 * This file is the command implementation. `holo.ts` is outside this task's
 * write-allowed set, so the operator surface is:
 *   bun packages/platform/src/cli/commands/fleet-bind-check.ts [--json]
 */
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const NODE_PROBE_TIMEOUT_MS = 8_000;
const SSH_TIMEOUT_MS = 30_000;
const ROUTER_ALIAS_PORT = '4545';

export type BindNodeReport = {
  node: string;
  endpoint: string;
  models_url: string;
  reachable: boolean;
  error: string | null;
  bind_entries: number;
  served_ids: number;
  drift: number;
  bind: string[];
  served: string[];
  drift_ids: string[];
};

export type BindCheckReport = {
  command: 'holo fleet:bind-check';
  verdict_source: 'per_node_v1_models_and_ssh_fulcrum_ls';
  nodes: BindNodeReport[];
  ok: boolean;
};

export type FleetBindCheckResult = {
  ok: boolean;
  text: string;
  report: BindCheckReport;
};

function defaultRepoRoot(): string {
  return resolve(import.meta.dirname, '../../../../..');
}

function defaultRolesPath(repoRoot: string): string {
  return resolve(repoRoot, 'packages/platform/deploy/fleet/fulcrum-roles.json');
}

function asRecord(value: unknown, label: string): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error(`${label} must be an object`);
  }
  return value as Record<string, unknown>;
}

function loadNodeEndpoints(rolesPath: string): Array<{ node: string; endpoint: string }> {
  const raw: unknown = JSON.parse(readFileSync(rolesPath, 'utf8'));
  const doc = asRecord(raw, 'fulcrum-roles.json');
  const nodesObj = asRecord(doc.nodes, 'fulcrum-roles.json nodes');
  const nodes = Object.entries(nodesObj)
    .map(([node, entry]) => {
      const rec = asRecord(entry, `nodes.${node}`);
      const endpoint = typeof rec.endpoint === 'string' ? rec.endpoint : '';
      if (!endpoint) throw new Error(`nodes.${node} missing endpoint`);
      return { node, endpoint };
    })
    .sort((a, b) => a.node.localeCompare(b.node));
  if (nodes.length === 0) {
    throw new Error('fulcrum-roles.json nodes map is empty (fail-closed)');
  }
  return nodes;
}

function modelsUrlFor(endpoint: string): string {
  return `${endpoint.replace(/\/$/, '')}/models`;
}

function extractIds(payload: { data?: unknown }): string[] {
  if (!Array.isArray(payload.data)) return [];
  return payload.data
    .flatMap((entry) => {
      if (!entry || typeof entry !== 'object' || !('id' in entry)) return [];
      const id = (entry as { id?: unknown }).id;
      return typeof id === 'string' && id.length > 0 ? [id] : [];
    })
    .sort((a, b) => a.localeCompare(b));
}

async function probeServed(
  node: string,
  modelsUrl: string
): Promise<{ reachable: boolean; ids: string[]; error: string | null }> {
  if (modelsUrl.includes(`:${ROUTER_ALIAS_PORT}`)) {
    return {
      reachable: false,
      ids: [],
      error: `refusing router alias list ${modelsUrl}`,
    };
  }
  try {
    const response = await fetch(modelsUrl, {
      method: 'GET',
      signal: AbortSignal.timeout(NODE_PROBE_TIMEOUT_MS),
      headers: { accept: 'application/json' },
    });
    if (!response.ok) {
      return {
        reachable: false,
        ids: [],
        error: `HTTP ${response.status} from ${modelsUrl}`,
      };
    }
    const payload = (await response.json()) as { data?: unknown };
    return { reachable: true, ids: extractIds(payload), error: null };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return { reachable: false, ids: [], error: `GET ${modelsUrl} failed for ${node}: ${msg}` };
  }
}

function listBind(node: string): { entries: string[]; error: string | null } {
  const r = spawnSync(
    'ssh',
    ['-o', 'BatchMode=yes', '-o', 'ConnectTimeout=10', node, 'ls -1 "$HOME/models/fulcrum"'],
    { encoding: 'utf8', timeout: SSH_TIMEOUT_MS }
  );
  if (r.status !== 0) {
    const err = (r.stderr || r.stdout || `ssh ${node} ls failed`).trim();
    return {
      entries: [],
      error: err.length > 0 ? err : `ssh ${node} ls failed (exit ${r.status})`,
    };
  }
  const entries = (r.stdout ?? '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && line !== '.' && line !== '..')
    .sort((a, b) => a.localeCompare(b));
  return { entries, error: null };
}

export function formatBindCheckText(report: BindCheckReport, json: boolean): string {
  const lines: string[] = [];
  for (const node of report.nodes) {
    lines.push(
      `node=${node.node} bind_entries=${node.bind_entries} served_ids=${node.served_ids} drift=${node.drift}`
    );
    for (const id of node.drift_ids) {
      lines.push(`drift_id: ${id}@${node.node}`);
    }
    if (node.error) {
      lines.push(`error: ${node.node}: ${node.error}`);
    }
  }
  lines.push(`exit=${report.ok ? 0 : 1}`);
  if (json) {
    lines.push(JSON.stringify(report));
  }
  return lines.join('\n');
}

export async function runFleetBindCheck(options?: {
  repoRoot?: string;
  json?: boolean;
}): Promise<FleetBindCheckResult> {
  const repoRoot = options?.repoRoot ?? defaultRepoRoot();
  const rolesPath = defaultRolesPath(repoRoot);
  const targets = loadNodeEndpoints(rolesPath);
  const nodes: BindNodeReport[] = [];

  for (const target of targets) {
    const modelsUrl = modelsUrlFor(target.endpoint);
    const served = await probeServed(target.node, modelsUrl);
    const bind = listBind(target.node);
    const bindSet = new Set(bind.entries);
    const driftIds = served.ids.filter((id) => !bindSet.has(id));
    const errors = [served.error, bind.error].filter((e): e is string => Boolean(e));
    const error = errors.length > 0 ? errors.join('; ') : null;
    const reachable = served.reachable && bind.error === null;
    nodes.push({
      node: target.node,
      endpoint: target.endpoint,
      models_url: modelsUrl,
      reachable,
      error,
      bind_entries: bind.entries.length,
      served_ids: served.ids.length,
      drift: driftIds.length,
      bind: bind.entries,
      served: served.ids,
      drift_ids: driftIds,
    });
  }

  const ok = nodes.every(
    (n) =>
      n.reachable && n.error === null && n.drift === 0 && n.bind_entries > 0 && n.served_ids > 0
  );
  const report: BindCheckReport = {
    command: 'holo fleet:bind-check',
    verdict_source: 'per_node_v1_models_and_ssh_fulcrum_ls',
    nodes,
    ok,
  };
  return { ok, text: formatBindCheckText(report, options?.json ?? false), report };
}

async function main(): Promise<void> {
  const json = process.argv.includes('--json');
  try {
    const result = await runFleetBindCheck({ json });
    console.log(result.text);
    process.exit(result.ok ? 0 : 1);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error(`fleet:bind-check failed: ${message}`);
    if (json) {
      console.log(JSON.stringify({ ok: false, error: message, command: 'holo fleet:bind-check' }));
    }
    process.exit(1);
  }
}

if (import.meta.main) {
  await main();
}
