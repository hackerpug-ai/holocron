/**
 * resolveModel(role, { allowEscape }) — local-first fleet router with default-deny DeepSeek escape.
 *
 * Default path (allowEscape=false):
 *   Fleet Role Manifest → live health probe → @ai-sdk/openai-compatible baseURL on :4545.
 *   ZERO cloud. Anthropic/DeepSeek/OpenAI/Google endpoints refused even if misconfigured in the manifest.
 *
 * Escape path (allowEscape=true):
 *   Budget pre-check (Postgres budget_ledger via checkBudget) → real probe to api.deepseek.com
 *   → return DeepSeek endpoint. Never the default.
 *   After a successful DeepSeek generate, call logEscape()/runBudgetedEscape() to meter spend.
 */

import { createOpenAICompatible } from '@ai-sdk/openai-compatible';
import { getFleetManifest, getRoleEntry, UnknownFleetRoleError } from '../fleet/manifest';
import type { DegradationAction, FleetRole, FleetRoleManifest } from '../fleet/manifest.schema';
import {
  checkHiveRoles,
  type HiveRoles,
  type HiveRouter,
  readHiveRouter,
} from '../hive/fleet-router';
import {
  assertBudget,
  type BudgetCheckResult,
  BudgetExceededError,
  checkBudget,
} from './budget-ledger';
import { assertEscapeNotDegraded, EscapeDegradedRefusedError } from './escape-degraded-guard';

export type ResolveModelOptions = {
  /** Override manifest path (tests / CLI). */
  manifestPath?: string;
  /** Pre-loaded manifest (skips disk when provided). */
  manifest?: FleetRoleManifest;
  /**
   * Per-call fleet endpoint override.
   * Used by fail-closed tests (dead port) and explicit operator routing. Does
   * NOT invent a success path: the selected endpoint is always live-probed.
   * Ignored on allowEscape=true (escape uses DeepSeek, not fleet).
   */
  endpointOverride?: string;
  /**
   * When true, skip the live health probe (structural resolve only).
   * Default false — production and AC require a live probe.
   * Ignored on allowEscape=true (escape always probes DeepSeek).
   */
  skipHealth?: boolean;
  /** Optional fetch implementation (defaults to global fetch). */
  fetchImpl?: typeof fetch;
  /**
   * When true, permit the budgeted DeepSeek escape path (api.deepseek.com).
   * Default false — local fleet only; DeepSeek escape is default-deny.
   */
  allowEscape?: boolean;
  /** Estimated USD cost for budget pre-check on escape (default 0.01). */
  estimatedCostUsd?: number;
  /** Operator reason for escape audit trail. */
  reason?: string;
  /** High-stakes flag (implies allowEscape when set via CLI). */
  highStakes?: boolean;
  /** Optional run/step ids for budget context. */
  runId?: string;
  stepId?: string;
  /**
   * Escape model id (DeepSeek). Default HOLO_ESCAPE_MODEL or deepseek-chat.
   * Does NOT introduce provider-specific factory helpers.
   */
  escapeModelId?: string;
  /** Skip DeepSeek network probe on escape (tests only — production probes). */
  skipEscapeProbe?: boolean;
};

export type ResolvedModelProvider = 'fleet' | 'deepseek';

export type ResolvedModel = {
  role: string;
  endpoint: string;
  litellmModelId: string;
  modelRevision: string;
  contextLimit: number;
  concurrency: number;
  timeoutMs: number;
  structuredOutput: boolean;
  degradationAction: DegradationAction;
  /** Health / escape probe succeeded. */
  healthy: true;
  /** OpenAI-compatible base URL for @ai-sdk/openai-compatible (…/v1), or DeepSeek escape base. */
  baseURL: string;
  /** Which provider the endpoint targets. */
  provider: ResolvedModelProvider;
  /** Echo of allowEscape used for this resolve. */
  allowEscape: boolean;
  embeddingDimension?: number;
  prefixPolicy?: { query: string; document: string };
  /** Present when allowEscape=true and budget check ran. */
  budget?: Extract<BudgetCheckResult, { ok: true }>;
  /** Escape probe HTTP status (if probed). */
  escapeProbeStatus?: number;
};

export class RoleUnavailableError extends Error {
  readonly code = 'ROLE_UNAVAILABLE' as const;
  constructor(
    readonly role: string,
    readonly endpoint: string,
    readonly degradationAction: DegradationAction,
    readonly causeMessage: string
  ) {
    super(
      `fleet role '${role}' unreachable at ${endpoint} (degradation=${degradationAction}): ${causeMessage}`
    );
    this.name = 'RoleUnavailableError';
  }
}

export const DEEPSEEK_API_HOST = 'api.deepseek.com';
export const DEEPSEEK_ENDPOINT = `https://${DEEPSEEK_API_HOST}`;
export const DEFAULT_ESCAPE_MODEL_ID = 'deepseek-chat';

const CLOUD_ENDPOINT_RE =
  /api\.anthropic\.com|api\.deepseek\.com|api\.openai\.com|generativelanguage\.googleapis\.com/i;

/** Normalize endpoint to host:port base without trailing slash or /v1. */
export function normalizeEndpointBase(endpoint: string): string {
  return endpoint.replace(/\/$/, '').replace(/\/v1$/i, '');
}

/** OpenAI-compatible base URL (…/v1) for AI SDK clients. */
export function toOpenAiCompatibleBaseURL(endpoint: string): string {
  const base = normalizeEndpointBase(endpoint);
  return `${base}/v1`;
}

export function isCloudEndpoint(endpoint: string): boolean {
  return CLOUD_ENDPOINT_RE.test(endpoint);
}

// ── HIVE-005: the hive's own routing mode ───────────────────────────────────
//
// A process started with `HOLO_HIVE_HOME` is the hive, not a device. Every model
// call it makes goes by ROLE to the router its host's fleet document names, with
// the key that document's key file holds, and the role name itself is the model
// id. Nothing here names a machine, a model or a device port: the port, the pool
// and the key come from `readHiveRouter()`, and hive mode never falls back to
// FLEET_URL, a manifest endpoint or a device default.
//
// Device mode is untouched: without `HOLO_HIVE_HOME` every path below behaves
// exactly as it did.

/** The only roles a hive run may ask for, in the order a run uses them. */
export const HIVE_MODEL_ROLES = ['divergent', 'convergent', 'embed'] as const;

/** What a hive-mode failure records in the endpoint column: a name, never an address. */
export const HIVE_ROUTER_LABEL = 'hive-router';

/** How long one process trusts a role read and a router read. */
const HIVE_READ_TTL_MS = 60_000;

/**
 * True in a hive process. `HOLO_HIVE_HOME` is the only selector: an unset or
 * blank value is device mode, and no other variable can move a process between
 * the two.
 */
export function isHiveMode(env: NodeJS.ProcessEnv = process.env): boolean {
  return (env.HOLO_HIVE_HOME ?? '').trim().length > 0;
}

type HiveRoleName = (typeof HIVE_MODEL_ROLES)[number];

function isHiveRole(role: string): role is HiveRoleName {
  return (HIVE_MODEL_ROLES as readonly string[]).includes(role);
}

let routerMemo: { readonly router: HiveRouter; readonly at: number } | null = null;

/** This host's router, re-read at most once a minute within this process. */
export function hiveRouter(now = Date.now()): HiveRouter {
  if (routerMemo !== null && now - routerMemo.at < HIVE_READ_TTL_MS) return routerMemo.router;
  const router = readHiveRouter();
  routerMemo = { router, at: now };
  return router;
}

let rolesMemo: { readonly port: number; readonly roles: HiveRoles; readonly at: number } | null =
  null;

/** The roles the router serves, re-read at most once a minute per port. */
export async function hiveRoles(router: HiveRouter, now = Date.now()): Promise<HiveRoles> {
  if (
    rolesMemo !== null &&
    rolesMemo.port === router.port &&
    now - rolesMemo.at < HIVE_READ_TTL_MS
  ) {
    return rolesMemo.roles;
  }
  const roles = await checkHiveRoles(router);
  rolesMemo = { port: router.port, roles, at: now };
  return roles;
}

/** The one sentence a missing role is refused with. It names the role and nothing else. */
export function hiveRoleRefusal(role: string): string {
  return `FULCRUM_MODEL_GROUP_MISSING: the hive's router serves no '${role}' model group`;
}

/** The hive router's base URL, on loopback: the only endpoint hive mode dials. */
export function hiveEndpoint(router: HiveRouter = hiveRouter()): string {
  return `http://127.0.0.1:${router.port}`;
}

/**
 * The authorization header a hive-mode client sends: the form `readHiveRouter()`
 * built from the host's key file. The key itself never leaves that closure.
 */
export function hiveAuthorization(): Record<string, string> {
  return { authorization: hiveRouter().authorization() };
}

/**
 * The hive-mode `ResolvedModel` for one role: loopback endpoint, the role as the
 * model id, `fleet` provider, no escape, and the manifest's embedding policy so the
 * prefix asymmetry and the dimension stay the manifest's business.
 *
 * A role outside the three, or one the router does not serve, is refused by name
 * through the same `RoleUnavailableError` a device-mode probe failure uses, with
 * `hive-router` as the endpoint so no address enters the message.
 */
async function resolveHiveModel(
  role: string,
  options: ResolveModelOptions
): Promise<ResolvedModel> {
  const router = hiveRouter();
  const roles = await hiveRoles(router);
  if (!isHiveRole(role) || !roles[role]) {
    throw new RoleUnavailableError(role, HIVE_ROUTER_LABEL, 'fail-closed', hiveRoleRefusal(role));
  }

  const manifest = options.manifest ?? getFleetManifest(options.manifestPath);
  let entry: FleetRole;
  try {
    entry = getRoleEntry(manifest, role);
  } catch (err) {
    if (err instanceof UnknownFleetRoleError) throw err;
    throw err;
  }

  const endpoint = hiveEndpoint(router);
  const resolved: ResolvedModel = {
    role: entry.role,
    endpoint,
    litellmModelId: role,
    modelRevision: entry.modelRevision,
    contextLimit: entry.contextLimit,
    concurrency: entry.concurrency,
    timeoutMs: entry.timeoutMs,
    structuredOutput: entry.structuredOutput,
    degradationAction: entry.degradationAction,
    healthy: true,
    baseURL: toOpenAiCompatibleBaseURL(endpoint),
    provider: 'fleet',
    allowEscape: false,
  };
  if (entry.embed) {
    resolved.embeddingDimension = entry.embed.embeddingDimension;
    resolved.prefixPolicy = entry.embed.prefixPolicy;
  }
  return resolved;
}

/**
 * Live health probe against the role's configured probe path.
 * Fail closed on non-OK / network error / timeout.
 *
 * In hive mode the probe is the router's own role list read with the key: no
 * request is made to a manifest endpoint, and an unserved role answers with the
 * refusal its name carries.
 */
export async function probeRoleHealth(
  role: FleetRole,
  options?: {
    endpointOverride?: string;
    fetchImpl?: typeof fetch;
  }
): Promise<{ ok: true; endpoint: string } | { ok: false; endpoint: string; error: string }> {
  if (isHiveMode()) {
    try {
      const roles = await hiveRoles(hiveRouter());
      if (!isHiveRole(role.role) || !roles[role.role]) {
        return { ok: false, endpoint: HIVE_ROUTER_LABEL, error: hiveRoleRefusal(role.role) };
      }
      return { ok: true, endpoint: HIVE_ROUTER_LABEL };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      return { ok: false, endpoint: HIVE_ROUTER_LABEL, error: message };
    }
  }

  const endpoint = normalizeEndpointBase(options?.endpointOverride ?? role.endpoint);
  const path = role.healthProbe.path.startsWith('/')
    ? role.healthProbe.path
    : `/${role.healthProbe.path}`;
  const url = `${endpoint}${path}`;
  const fetchImpl = options?.fetchImpl ?? fetch;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), role.healthProbe.timeoutMs);
  try {
    const res = await fetchImpl(url, {
      method: role.healthProbe.method,
      signal: controller.signal,
      headers: { accept: 'application/json' },
    });
    const expect = role.healthProbe.expectStatus ?? 200;
    if (res.status !== expect) {
      return {
        ok: false,
        endpoint,
        error: `health probe HTTP ${res.status} (expected ${expect}) at ${url}`,
      };
    }
    return { ok: true, endpoint };
  } catch (err) {
    const error = err instanceof Error ? err.message : String(err);
    return { ok: false, endpoint, error: `health probe failed at ${url}: ${error}` };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Real network probe to api.deepseek.com for the escape path.
 * 200 (valid key) or 401/403 (reachable, auth failed) both count as "host reached".
 * Network errors fail closed.
 */
export async function probeDeepSeekEscape(options?: {
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
  apiKey?: string;
}): Promise<{ ok: true; status: number; url: string } | { ok: false; error: string; url: string }> {
  const url = `${DEEPSEEK_ENDPOINT}/models`;
  const fetchImpl = options?.fetchImpl ?? fetch;
  const timeoutMs = options?.timeoutMs ?? 10_000;
  const apiKey = options?.apiKey ?? process.env.DEEPSEEK_API_KEY ?? 'missing';
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetchImpl(url, {
      method: 'GET',
      signal: controller.signal,
      headers: {
        accept: 'application/json',
        authorization: `Bearer ${apiKey}`,
      },
    });
    // Any HTTP response proves the host was contacted (network assertion surface).
    if (res.status >= 500) {
      return {
        ok: false,
        url,
        error: `deepseek probe HTTP ${res.status} at ${url}`,
      };
    }
    return { ok: true, status: res.status, url };
  } catch (err) {
    const error = err instanceof Error ? err.message : String(err);
    return { ok: false, url, error: `deepseek probe failed at ${url}: ${error}` };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Build an @ai-sdk/openai-compatible chat model for a fleet-resolved role.
 * NEVER used for the DeepSeek escape path (that stays @ai-sdk/openai-compatible at call sites).
 */
export function createFleetChatModel(
  resolved: ResolvedModel,
  options?: {
    apiKey?: string;
    name?: string;
    disableThinking?: boolean;
    /** Extra request headers; hive mode sends the router's key here. */
    headers?: Record<string, string>;
  }
) {
  if (resolved.provider !== 'fleet') {
    throw new Error(
      `createFleetChatModel requires provider=fleet (got ${resolved.provider}) — use DeepSeek escape path instead`
    );
  }
  const provider = createOpenAICompatible({
    name: options?.name ?? 'holocron-fleet',
    baseURL: resolved.baseURL,
    apiKey: options?.apiKey ?? process.env.FLEET_KEY ?? 'sk-none',
    ...(options?.headers === undefined ? {} : { headers: options.headers }),
    // Fleet chat models (Qwen3.6-35B / Qwen3.8-27B on oMLX) default to a long
    // reasoning preamble before every answer. That preamble is pure overhead for
    // the platform's structured extraction / synthesis work and it blows the
    // output budget: in the 2026-08-24 verification runs every claim extraction
    // hit finish_reason=length mid-JSON (2048 AND 4096 token caps) because the
    // thinking block alone exceeded the cap. Disable thinking by default; pass
    // disableThinking:false to opt back in for a reasoning-needing call.
    ...(options?.disableThinking !== false
      ? {
          transformRequestBody: (body: Record<string, unknown>) => ({
            ...body,
            chat_template_kwargs: { enable_thinking: false },
          }),
        }
      : {}),
  });
  return provider.chatModel(resolved.litellmModelId);
}

function resolveEscapeModelId(options: ResolveModelOptions): string {
  return options.escapeModelId ?? process.env.HOLO_ESCAPE_MODEL ?? DEFAULT_ESCAPE_MODEL_ID;
}

/**
 * Resolve a fleet role to a live endpoint (or budgeted DeepSeek escape).
 *
 * @throws UnknownFleetRoleError when role is not in the manifest
 * @throws RoleUnavailableError when the live health/escape probe fails (fail closed)
 * @throws BudgetExceededError when allowEscape=true but budget pre-check fails
 * @throws ManifestIncompleteError when the manifest cannot be loaded
 */
export async function resolveModel(
  role: string,
  options: ResolveModelOptions = {}
): Promise<ResolvedModel> {
  // A hive process resolves every role from its host's router, before any device
  // path: the budgeted escape is not reachable in hive mode, so no call of a hive
  // run can leave the host's pool for a cloud provider.
  if (isHiveMode()) return resolveHiveModel(role, options);

  const allowEscape = options.allowEscape === true || options.highStakes === true;

  // ── Escape path (explicit only) ──────────────────────────────────────────
  if (allowEscape) {
    // Never-cloud during fleet degraded mode (infer-3 / REDHAT-FIX-H1 + H4).
    // Shared choke with runBudgetedEscape — refuse BEFORE any DeepSeek traffic.
    // H4: async durable Postgres degraded_mode read (process flag OR DB non-normal).
    try {
      await assertEscapeNotDegraded(role);
    } catch (err) {
      if (err instanceof EscapeDegradedRefusedError) {
        throw new RoleUnavailableError(role, DEEPSEEK_ENDPOINT, 'fail-closed', err.message);
      }
      throw err;
    }

    // Role must still be a known fleet role (escape is per-step, not free-form).
    const manifest = options.manifest ?? getFleetManifest(options.manifestPath);
    let entry: FleetRole;
    try {
      entry = getRoleEntry(manifest, role);
    } catch (err) {
      if (err instanceof UnknownFleetRoleError) throw err;
      throw err;
    }

    // Budget pre-check BEFORE any DeepSeek network traffic (audits check_type='pre-check')
    const budget = await assertBudget({
      estimatedCostUsd: options.estimatedCostUsd ?? 0.01,
      reason: options.reason,
      role,
      runId: options.runId,
      stepId: options.stepId,
      allowEscape: true,
    });

    let escapeProbeStatus: number | undefined;
    if (!options.skipEscapeProbe) {
      const probe = await probeDeepSeekEscape({
        fetchImpl: options.fetchImpl,
        timeoutMs: Math.min(entry.timeoutMs, 15_000),
      });
      if (!probe.ok) {
        throw new RoleUnavailableError(role, DEEPSEEK_ENDPOINT, 'fail-closed', probe.error);
      }
      escapeProbeStatus = probe.status;
    }

    const modelId = resolveEscapeModelId(options);
    return {
      role: entry.role,
      endpoint: DEEPSEEK_ENDPOINT,
      litellmModelId: modelId,
      modelRevision: `escape:${modelId}`,
      contextLimit: entry.contextLimit,
      concurrency: 1,
      timeoutMs: entry.timeoutMs,
      structuredOutput: entry.structuredOutput,
      degradationAction: 'fail-closed',
      healthy: true,
      baseURL: `${DEEPSEEK_ENDPOINT}/v1`,
      provider: 'deepseek',
      allowEscape: true,
      budget,
      escapeProbeStatus,
    };
  }

  // ── Default path: fleet only ─────────────────────────────────────────────
  const manifest = options.manifest ?? getFleetManifest(options.manifestPath);

  let entry: FleetRole;
  try {
    entry = getRoleEntry(manifest, role);
  } catch (err) {
    if (err instanceof UnknownFleetRoleError) throw err;
    throw err;
  }

  // One configured base must feed both the health probe and the returned
  // client baseURL. FLEET_URL is written into the deployed service by the
  // production-deploy contract; the manifest endpoint/default remains the
  // laptop-safe fallback when no runtime base is configured.
  const endpointCandidates = [
    options.endpointOverride,
    process.env.FLEET_URL,
    entry.endpoint,
    manifest.defaultEndpoint,
  ];
  const probeEndpoint = endpointCandidates.find(
    (candidate): candidate is string => typeof candidate === 'string' && candidate.trim().length > 0
  );
  if (!probeEndpoint) {
    throw new RoleUnavailableError(
      role,
      'unconfigured',
      entry.degradationAction,
      'no fleet endpoint configured (set FLEET_URL or declare a manifest endpoint)'
    );
  }

  // Belt-and-suspenders: refuse cloud endpoints on the default path even if
  // someone misconfigured the manifest (before we probe).
  if (isCloudEndpoint(probeEndpoint)) {
    throw new RoleUnavailableError(
      role,
      normalizeEndpointBase(probeEndpoint),
      'fail-closed',
      'cloud endpoint refused — fleet roles must resolve to local/tailnet endpoints only (allowEscape=false)'
    );
  }

  if (!options.skipHealth) {
    const health = await probeRoleHealth(entry, {
      endpointOverride: probeEndpoint,
      fetchImpl: options.fetchImpl,
    });
    if (!health.ok) {
      throw new RoleUnavailableError(role, health.endpoint, entry.degradationAction, health.error);
    }
  }

  const endpoint = normalizeEndpointBase(probeEndpoint);

  // Second refuse after normalize (canonical belt-and-suspenders)
  if (isCloudEndpoint(endpoint)) {
    throw new RoleUnavailableError(
      role,
      endpoint,
      'fail-closed',
      'cloud endpoint refused — fleet roles must resolve to local/tailnet endpoints only'
    );
  }

  const resolved: ResolvedModel = {
    role: entry.role,
    endpoint,
    litellmModelId: entry.litellmModelId,
    modelRevision: entry.modelRevision,
    contextLimit: entry.contextLimit,
    concurrency: entry.concurrency,
    timeoutMs: entry.timeoutMs,
    structuredOutput: entry.structuredOutput,
    degradationAction: entry.degradationAction,
    healthy: true,
    baseURL: toOpenAiCompatibleBaseURL(endpoint),
    provider: 'fleet',
    allowEscape: false,
  };

  if (entry.embed) {
    resolved.embeddingDimension = entry.embed.embeddingDimension;
    resolved.prefixPolicy = entry.embed.prefixPolicy;
  }

  return resolved;
}

export { BudgetExceededError, checkBudget, UnknownFleetRoleError };

// ── FUL-INFRA-007: per-role backend census (router-truthful availability) ──

export type BackendProvenance = {
  /** OpenAI-compatible api_base declared by the router deployment. */
  apiBase: string;
  host: string;
  available: boolean;
  error: string | null;
  /** True when the deployment api_base is a cloud endpoint (never usable). */
  cloudRefused: boolean;
};

export type RoleBackendCensus = {
  /** The requested role string, never rewritten. */
  role: string;
  litellmModelId: string;
  routerEndpoint: string;
  backends: BackendProvenance[];
  /** Alive, non-cloud backends serving the role's model group. */
  survivingBackends: number;
};

type ModelInfoRow = {
  model_name?: unknown;
  litellm_params?: { api_base?: unknown } | undefined;
};

/**
 * Per-role backend census (FUL-INFRA-007 AC-1).
 *
 * Cross-checks GET /model/info on the configured fleet router for the
 * deployments serving the role's litellmModelId, then live-probes each
 * backend's own health path. Router-attested facts only — response-body
 * model fields are never treated as identity. Fail closed: unknown role,
 * unreachable router, cloud api_base, or no deployments throw.
 */
export async function probeRoleBackends(
  role: string,
  options: ResolveModelOptions & { backendTimeoutMs?: number } = {}
): Promise<RoleBackendCensus> {
  const manifest = options.manifest ?? getFleetManifest(options.manifestPath);
  const entry = getRoleEntry(manifest, role);

  const routerCandidates = [
    options.endpointOverride,
    process.env.FLEET_URL,
    entry.endpoint,
    manifest.defaultEndpoint,
  ];
  const routerCandidate = routerCandidates.find(
    (candidate): candidate is string => typeof candidate === 'string' && candidate.trim().length > 0
  );
  if (!routerCandidate) {
    throw new RoleUnavailableError(
      role,
      'unconfigured',
      entry.degradationAction,
      'no fleet router endpoint configured (set FLEET_URL or declare a manifest endpoint)'
    );
  }
  const routerBase = normalizeEndpointBase(routerCandidate);
  if (isCloudEndpoint(routerBase)) {
    throw new RoleUnavailableError(
      role,
      routerBase,
      'fail-closed',
      'cloud endpoint refused — fleet roles must resolve to local/tailnet endpoints only'
    );
  }

  const fetchImpl = options.fetchImpl ?? fetch;
  const timeoutMs = options.backendTimeoutMs ?? 8_000;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  let payload: { data?: unknown };
  try {
    const res = await fetchImpl(`${routerBase}/model/info`, {
      method: 'GET',
      signal: controller.signal,
      headers: { accept: 'application/json' },
    });
    if (res.status !== 200) {
      throw new RoleUnavailableError(
        role,
        routerBase,
        entry.degradationAction,
        `router /model/info HTTP ${res.status} at ${routerBase}`
      );
    }
    payload = (await res.json()) as { data?: unknown };
  } catch (err) {
    if (err instanceof RoleUnavailableError) throw err;
    const message = err instanceof Error ? err.message : String(err);
    throw new RoleUnavailableError(
      role,
      routerBase,
      entry.degradationAction,
      `router /model/info failed at ${routerBase}: ${message}`
    );
  } finally {
    clearTimeout(timer);
  }

  const rows = Array.isArray(payload.data) ? (payload.data as ModelInfoRow[]) : [];
  const apiBases = new Set<string>();
  for (const row of rows) {
    if (!row || typeof row !== 'object') continue;
    if (row.model_name !== entry.litellmModelId) continue;
    const apiBase = row.litellm_params?.api_base;
    if (typeof apiBase === 'string' && apiBase.trim().length > 0) {
      apiBases.add(normalizeEndpointBase(apiBase.trim()));
    }
  }
  if (apiBases.size === 0) {
    throw new RoleUnavailableError(
      role,
      routerBase,
      entry.degradationAction,
      `router /model/info declares no deployments for model group '${entry.litellmModelId}'`
    );
  }

  const backends: BackendProvenance[] = [];
  for (const apiBase of [...apiBases].sort()) {
    let host: string;
    try {
      host = new URL(apiBase).hostname.toLowerCase();
    } catch {
      backends.push({
        apiBase,
        host: apiBase,
        available: false,
        error: `unparseable api_base: ${apiBase}`,
        cloudRefused: false,
      });
      continue;
    }
    if (isCloudEndpoint(apiBase)) {
      backends.push({
        apiBase,
        host,
        available: false,
        error: 'cloud endpoint refused — fleet backends must be local/tailnet',
        cloudRefused: true,
      });
      continue;
    }
    const probe = await probeRoleHealth(entry, { endpointOverride: apiBase, fetchImpl });
    backends.push({
      apiBase,
      host,
      available: probe.ok,
      error: probe.ok ? null : probe.error,
      cloudRefused: false,
    });
  }

  return {
    role,
    litellmModelId: entry.litellmModelId,
    routerEndpoint: routerBase,
    backends,
    survivingBackends: backends.filter((backend) => backend.available).length,
  };
}
