/**
 * Fleet backend reachability (FUL-FIX-020).
 *
 * Compare declared model_list rows from the checked-in router compose (or an
 * explicit --config) against each node's OWN :8003/v1/models, and compare
 * fleet/manifest.json roles against GET /health deployment rows.
 *
 * NEVER take a verdict from the router's aggregated /v1/models alias list.
 * NEVER write the declaration files. Every probe is a read-only GET.
 */
import { readFileSync } from 'node:fs';
import { dirname, relative, resolve as resolvePath } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse as parseYaml } from 'yaml';

export type FetchImpl = (url: string, init?: RequestInit) => Promise<Response>;

const NODE_PROBE_TIMEOUT_MS = 8_000;
const HEALTH_PROBE_TIMEOUT_MS = 120_000;
const DEFAULT_OMLX_PORT = 8003;

export function platformPackageRoot(): string {
  return resolvePath(dirname(fileURLToPath(import.meta.url)), '..', '..');
}

export function defaultRepoRoot(): string {
  return resolvePath(platformPackageRoot(), '..', '..');
}

export function defaultRouterComposePath(repoRoot: string): string {
  return resolvePath(repoRoot, 'packages/platform/deploy/compose/router.compose.yaml');
}

export function defaultFleetManifestPath(repoRoot: string): string {
  return resolvePath(repoRoot, 'packages/platform/fleet/manifest.json');
}

export type DeclaredPair = {
  model: string;
  basename: string;
  modelName: string;
  apiBase: string;
  node: string;
  port: number;
  modelsUrl: string;
  label: string;
};

export type NodeProbe = {
  node: string;
  url: string;
  reachable: boolean;
  error: string | null;
  models: string[];
};

export type PairVerdict = DeclaredPair & {
  status: 'served' | 'stranded' | 'unreachable';
  error: string | null;
};

export type DeclaredRole = {
  role: string;
  endpoint: string;
  modelRevision: string;
  litellmModelId: string | null;
};

export type HealthRow = {
  model: string | null;
  error: string | null;
  haystack: string;
};

export type HealthProbe = {
  url: string;
  reachable: boolean;
  error: string | null;
  healthy: HealthRow[];
  unhealthy: HealthRow[];
};

export type RoleVerdict = {
  role: string;
  model: string;
  verdict: 'healthy' | 'unhealthy' | 'undeclared';
  error: string | null;
};

export type BackendReachabilityReport = {
  config_source: string;
  manifest_source: string;
  health_source: string;
  verdict_source: 'per_node_v1_models' | 'health_endpoint_rows';
  pair_verdict_source: 'per_node_v1_models';
  role_verdict_source: 'health_endpoint_rows';
  declared_pairs: number;
  served_pairs: number;
  stranded_pairs: number;
  unreachable_pairs: number;
  nodes: string[];
  declared_models: string[];
  declared_rows_naming: Record<string, number>;
  pairs: PairVerdict[];
  node_probes: NodeProbe[];
  roles_checked: number;
  undeclared_roles: number;
  roles: RoleVerdict[];
  ok: boolean;
};

function asRecord(value: unknown, label: string): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error(`${label} must be an object`);
  }
  return value as Record<string, unknown>;
}

export function modelBasename(model: string): string {
  const stripped = model.replace(/^openai\//, '');
  const slash = stripped.lastIndexOf('/');
  return slash >= 0 ? stripped.slice(slash + 1) : stripped;
}

function pairLabel(basename: string, node: string, port: number, includePort: boolean): string {
  return includePort ? `${basename}@${node}:${port}` : `${basename}@${node}`;
}

function nodeFromApiBase(apiBase: string): { node: string; port: number; modelsUrl: string } {
  const url = new URL(apiBase);
  const host = url.hostname;
  const node = host.split('.')[0] || host;
  const port = url.port ? Number(url.port) : url.protocol === 'https:' ? 443 : 80;
  const modelsUrl = `${apiBase.replace(/\/$/, '')}/models`;
  return { node, port, modelsUrl };
}

function extractModelList(parsed: unknown): unknown[] {
  const obj = asRecord(parsed, 'router config');
  const configs = obj.configs;
  if (configs && typeof configs === 'object' && !Array.isArray(configs)) {
    const routerConfig = (configs as Record<string, unknown>)['router-config'];
    if (routerConfig && typeof routerConfig === 'object' && !Array.isArray(routerConfig)) {
      const content = (routerConfig as Record<string, unknown>).content;
      if (typeof content === 'string') {
        return extractModelList(parseYaml(content));
      }
      if (content && typeof content === 'object') {
        return extractModelList(content);
      }
    }
  }
  const modelList = obj.model_list;
  if (!Array.isArray(modelList) || modelList.length === 0) {
    throw new Error('router config has no model_list (fail-closed)');
  }
  return modelList;
}

export function parseDeclaredPairs(configPath: string): DeclaredPair[] {
  const parsed = parseYaml(readFileSync(configPath, 'utf8'));
  const rows = extractModelList(parsed);
  const parsedRows = rows.map((row, index) => {
    const rec = asRecord(row, `model_list[${index}]`);
    const params = asRecord(rec.litellm_params, `model_list[${index}].litellm_params`);
    const model = params.model;
    const apiBase = params.api_base;
    if (typeof model !== 'string' || model.length === 0) {
      throw new Error(`model_list[${index}] missing litellm_params.model`);
    }
    if (typeof apiBase !== 'string' || apiBase.length === 0) {
      throw new Error(`model_list[${index}] missing litellm_params.api_base`);
    }
    const basename = modelBasename(model);
    const { node, port, modelsUrl } = nodeFromApiBase(apiBase);
    const modelName = typeof rec.model_name === 'string' ? rec.model_name : basename;
    return { model, basename, modelName, apiBase, node, port, modelsUrl };
  });
  const portsByNode = new Map<string, Set<number>>();
  for (const row of parsedRows) {
    const ports = portsByNode.get(row.node) ?? new Set<number>();
    ports.add(row.port);
    portsByNode.set(row.node, ports);
  }
  return parsedRows.map((row) => {
    const ports = portsByNode.get(row.node) ?? new Set<number>();
    const includePort = [...ports].some((port) => port !== DEFAULT_OMLX_PORT);
    return { ...row, label: pairLabel(row.basename, row.node, row.port, includePort) };
  });
}

export function parseDeclaredRoles(manifestPath: string): {
  roles: DeclaredRole[];
  defaultEndpoint: string | null;
} {
  const raw: unknown = JSON.parse(readFileSync(manifestPath, 'utf8'));
  const obj = asRecord(raw, 'fleet manifest');
  const defaultEndpoint = typeof obj.defaultEndpoint === 'string' ? obj.defaultEndpoint : null;
  const rolesObj = asRecord(obj.roles, 'fleet manifest roles');
  const roles: DeclaredRole[] = Object.entries(rolesObj).map(([name, entry]) => {
    const rec = asRecord(entry, `roles.${name}`);
    const endpoint =
      typeof rec.endpoint === 'string' && rec.endpoint.length > 0
        ? rec.endpoint
        : (defaultEndpoint ?? '');
    const modelRevision = typeof rec.modelRevision === 'string' ? rec.modelRevision : '';
    if (!endpoint) {
      throw new Error(`roles.${name} missing endpoint`);
    }
    if (!modelRevision) {
      throw new Error(`roles.${name} missing modelRevision`);
    }
    return {
      role: typeof rec.role === 'string' && rec.role.length > 0 ? rec.role : name,
      endpoint,
      modelRevision,
      litellmModelId: typeof rec.litellmModelId === 'string' ? rec.litellmModelId : null,
    };
  });
  if (roles.length === 0) {
    throw new Error('fleet manifest roles map is empty (fail-closed)');
  }
  return { roles, defaultEndpoint };
}

function extractModelIds(payload: { data?: unknown }): string[] {
  if (!Array.isArray(payload.data)) return [];
  return payload.data.flatMap((entry) => {
    if (!entry || typeof entry !== 'object' || !('id' in entry)) return [];
    const id = (entry as { id?: unknown }).id;
    return typeof id === 'string' && id.length > 0 ? [id] : [];
  });
}

export async function probeNodeModels(
  node: string,
  modelsUrl: string,
  fetchImpl: FetchImpl,
  timeoutMs = NODE_PROBE_TIMEOUT_MS
): Promise<NodeProbe> {
  const probe: NodeProbe = { node, url: modelsUrl, reachable: false, error: null, models: [] };
  try {
    const response = await fetchImpl(modelsUrl, {
      method: 'GET',
      signal: AbortSignal.timeout(timeoutMs),
      headers: { accept: 'application/json' },
    });
    if (!response.ok) {
      probe.error = `HTTP ${response.status} from ${modelsUrl}`;
      return probe;
    }
    const payload = (await response.json()) as { data?: unknown };
    probe.models = extractModelIds(payload);
    probe.reachable = true;
    return probe;
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    probe.error = `probe failed for ${modelsUrl}: ${msg}`;
    return probe;
  }
}

function requestedModelFromError(error: string | null): string {
  if (!error) return '';
  // LiteLLM appends "Available models: …" listing every id the node serves.
  // Matching against that list would mark an unrelated role as present.
  return error.split(/Available models:/i)[0] ?? '';
}

function healthRowFromUnknown(value: unknown): HealthRow {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return { model: null, error: null, haystack: '' };
  }
  const rec = value as Record<string, unknown>;
  const model = typeof rec.model === 'string' ? rec.model : null;
  const error = typeof rec.error === 'string' ? rec.error : null;
  const parts: string[] = [];
  if (model) parts.push(model);
  const requested = requestedModelFromError(error);
  if (requested) parts.push(requested);
  const raw = rec.raw_request_typed_dict;
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    const typed = raw as Record<string, unknown>;
    const body = typed.raw_request_body;
    if (body && typeof body === 'object' && !Array.isArray(body)) {
      const m = (body as Record<string, unknown>).model;
      if (typeof m === 'string') parts.push(m);
    }
  }
  return { model, error, haystack: parts.join('\n') };
}

function healthUrlForEndpoint(endpoint: string): string {
  const trimmed = endpoint.replace(/\/$/, '').replace(/\/v1$/, '');
  return `${trimmed}/health`;
}

export async function probeRouterHealth(
  healthUrl: string,
  fetchImpl: FetchImpl,
  timeoutMs = HEALTH_PROBE_TIMEOUT_MS
): Promise<HealthProbe> {
  const probe: HealthProbe = {
    url: healthUrl,
    reachable: false,
    error: null,
    healthy: [],
    unhealthy: [],
  };
  try {
    const response = await fetchImpl(healthUrl, {
      method: 'GET',
      signal: AbortSignal.timeout(timeoutMs),
      headers: { accept: 'application/json' },
    });
    if (!response.ok) {
      probe.error = `HTTP ${response.status} from ${healthUrl}`;
      return probe;
    }
    const payload = (await response.json()) as Record<string, unknown>;
    const healthy = Array.isArray(payload.healthy_endpoints) ? payload.healthy_endpoints : [];
    const unhealthy = Array.isArray(payload.unhealthy_endpoints) ? payload.unhealthy_endpoints : [];
    probe.healthy = healthy.map(healthRowFromUnknown);
    probe.unhealthy = unhealthy.map(healthRowFromUnknown);
    probe.reachable = true;
    return probe;
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    probe.error = `health probe failed for ${healthUrl}: ${msg}`;
    return probe;
  }
}

function servedOnNode(basename: string, models: readonly string[]): boolean {
  return models.some((id) => id === basename || modelBasename(id) === basename);
}

function rowsMatching(rows: readonly HealthRow[], revision: string): HealthRow[] {
  return rows.filter((row) => row.haystack.includes(revision));
}

function repoRelative(repoRoot: string, absPath: string): string {
  const rel = relative(repoRoot, absPath);
  return rel.length > 0 && !rel.startsWith('..') ? rel.replaceAll('\\', '/') : absPath;
}

export async function runBackendReachabilityCheck(options: {
  repoRoot?: string;
  configPath?: string | null;
  manifestPath?: string | null;
  fetchImpl?: FetchImpl;
  /** When true, JSON verdict_source is health_endpoint_rows (explicit --manifest). */
  manifestOverride?: boolean;
}): Promise<BackendReachabilityReport> {
  const repoRoot = options.repoRoot ?? defaultRepoRoot();
  const configPath = options.configPath
    ? resolvePath(options.configPath)
    : defaultRouterComposePath(repoRoot);
  const manifestPath = options.manifestPath
    ? resolvePath(options.manifestPath)
    : defaultFleetManifestPath(repoRoot);
  const fetchImpl = options.fetchImpl ?? ((url, init) => fetch(url, init));

  const declared = parseDeclaredPairs(configPath);
  const { roles, defaultEndpoint } = parseDeclaredRoles(manifestPath);

  const uniqueNodeUrls = [...new Map(declared.map((p) => [p.modelsUrl, p] as const)).values()];
  const nodeProbes = await Promise.all(
    uniqueNodeUrls.map((p) => probeNodeModels(p.node, p.modelsUrl, fetchImpl))
  );
  const probeByUrl = new Map(nodeProbes.map((p) => [p.url, p]));

  const pairs: PairVerdict[] = declared.map((row) => {
    const probe = probeByUrl.get(row.modelsUrl);
    if (!probe?.reachable) {
      return {
        ...row,
        status: 'unreachable',
        error: probe?.error && probe.error.length > 0 ? probe.error : 'transport error',
      };
    }
    if (servedOnNode(row.basename, probe.models)) {
      return { ...row, status: 'served', error: null };
    }
    return { ...row, status: 'stranded', error: null };
  });

  const healthEndpoints = [
    ...new Set(
      roles
        .map((r) => healthUrlForEndpoint(r.endpoint))
        .concat(defaultEndpoint ? [healthUrlForEndpoint(defaultEndpoint)] : [])
    ),
  ];
  const healthProbes = await Promise.all(
    healthEndpoints.map((url) => probeRouterHealth(url, fetchImpl))
  );
  const healthByUrl = new Map(healthProbes.map((p) => [p.url, p]));
  const primaryHealth =
    healthByUrl.get(healthUrlForEndpoint(defaultEndpoint ?? roles[0]?.endpoint ?? '')) ??
    healthProbes[0];

  const roleVerdicts: RoleVerdict[] = roles.map((role) => {
    const health = healthByUrl.get(healthUrlForEndpoint(role.endpoint)) ?? primaryHealth;
    if (!health?.reachable) {
      return {
        role: role.role,
        model: role.modelRevision,
        verdict: 'undeclared',
        error: health?.error && health.error.length > 0 ? health.error : 'health probe failed',
      };
    }
    const healthyHits = rowsMatching(health.healthy, role.modelRevision);
    const unhealthyHits = rowsMatching(health.unhealthy, role.modelRevision);
    const matchedModel = unhealthyHits[0]?.model || healthyHits[0]?.model || role.modelRevision;
    if (healthyHits.length === 0 && unhealthyHits.length === 0) {
      return {
        role: role.role,
        model: matchedModel,
        verdict: 'undeclared',
        error: `no deployment row in healthy_endpoints or unhealthy_endpoints for ${role.modelRevision}`,
      };
    }
    if (unhealthyHits.length > 0) {
      const err =
        unhealthyHits.find((row) => row.error && row.error.length > 0)?.error ??
        `unhealthy deployment row for ${role.modelRevision}`;
      return { role: role.role, model: matchedModel, verdict: 'unhealthy', error: err };
    }
    return { role: role.role, model: matchedModel, verdict: 'healthy', error: null };
  });

  const served_pairs = pairs.filter((p) => p.status === 'served').length;
  const stranded_pairs = pairs.filter((p) => p.status === 'stranded').length;
  const unreachable_pairs = pairs.filter((p) => p.status === 'unreachable').length;
  const undeclared_roles = roleVerdicts.filter((r) => r.verdict === 'undeclared').length;
  const unhealthy_roles = roleVerdicts.filter((r) => r.verdict === 'unhealthy').length;
  const nodes = [...new Set(declared.map((p) => p.node))].sort();
  const declared_models = [...new Set(declared.map((p) => p.basename))].sort();
  const declared_rows_naming: Record<string, number> = {};
  for (const pair of declared) {
    declared_rows_naming[pair.basename] = (declared_rows_naming[pair.basename] ?? 0) + 1;
  }

  const ok =
    stranded_pairs === 0 &&
    unreachable_pairs === 0 &&
    undeclared_roles === 0 &&
    unhealthy_roles === 0;

  return {
    config_source: repoRelative(repoRoot, configPath),
    manifest_source: repoRelative(repoRoot, manifestPath),
    health_source: primaryHealth?.url ?? 'http://127.0.0.1:4545/health',
    verdict_source: options.manifestOverride ? 'health_endpoint_rows' : 'per_node_v1_models',
    pair_verdict_source: 'per_node_v1_models',
    role_verdict_source: 'health_endpoint_rows',
    declared_pairs: declared.length,
    served_pairs,
    stranded_pairs,
    unreachable_pairs,
    nodes,
    declared_models,
    declared_rows_naming,
    pairs,
    node_probes: nodeProbes,
    roles_checked: roleVerdicts.length,
    undeclared_roles,
    roles: roleVerdicts,
    ok,
  };
}

export function formatBackendReachabilityText(
  report: BackendReachabilityReport,
  json: boolean
): string {
  const lines: string[] = [];
  lines.push(
    `declared_pairs=${report.declared_pairs} served_pairs=${report.served_pairs} stranded_pairs=${report.stranded_pairs} unreachable_pairs=${report.unreachable_pairs}`
  );
  lines.push(
    `unreachable_pairs=${report.unreachable_pairs} served_pairs=${report.served_pairs} stranded_pairs=${report.stranded_pairs}`
  );
  lines.push(
    `declared_pairs=${report.declared_pairs} nodes=${report.nodes.join(',')} verdict_source=per_node_v1_models`
  );
  lines.push(`declared_models=${report.declared_models.join(',')}`);
  for (const [basename, count] of Object.entries(report.declared_rows_naming).sort(([a], [b]) =>
    a.localeCompare(b)
  )) {
    lines.push(`declared_rows_naming_${basename}=${count}`);
  }
  lines.push(`config_source=${report.config_source}`);
  for (const pair of report.pairs) {
    lines.push(`${pair.status}: ${pair.label}`);
  }
  lines.push(
    `roles_checked=${report.roles_checked} undeclared_roles=${report.undeclared_roles} verdict_source=health_endpoint_rows`
  );
  lines.push(`roles_checked=${report.roles_checked} verdict_source=health_endpoint_rows`);
  lines.push(
    `roles=${report.roles
      .map((r) => r.role)
      .sort()
      .join(',')}`
  );
  lines.push(`health_source=${report.health_source}`);
  for (const role of report.roles) {
    if (role.verdict === 'undeclared' && role.error) {
      lines.push(`${role.role}: ${role.error}`);
    }
    const err = role.error ? role.error.replaceAll('\n', ' ').slice(0, 300) : '';
    lines.push(`role ${role.role} model=${role.model} verdict=${role.verdict} error=${err}`);
  }
  if (json) {
    lines.push(JSON.stringify(report));
  }
  return lines.join('\n');
}
