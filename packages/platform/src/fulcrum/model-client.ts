/**
 * FUL-PLAT-028 — instrumented per-call vocabulary adapter for the two
 * canonical live research roles (divergent / convergent).
 *
 * The checked-in Fleet Role Manifest currently aliases divergent→"implementer"
 * and convergent→"reviewer" (coder-role LiteLLM model groups the operator's
 * fleet.roles.divergent/convergent.weights swap does NOT touch). This adapter
 * builds a per-call manifest COPY whose selected litellmModelId is the
 * canonical role name itself ("divergent" / "convergent"), so a router-level
 * model-group swap on that vocabulary actually reaches this call. It never
 * mutates the cached/global manifest and never preserves the coder alias as
 * the requested model name.
 *
 * Before making any call, this adapter verifies the actual GET /model/info
 * group exists for the role vocabulary — configured aliases, manifest health,
 * or a rewritten response model are never accepted as served-model proof; a
 * missing router-side group fails closed with FULCRUM_MODEL_GROUP_MISSING
 * BEFORE any inference call is attempted (never a partial/garbage request).
 * All real calls route through the existing instrumented fleet client
 * (runFleetModelCall) — this module never constructs its own model or fetch
 * client for the generate path.
 */

import type { FleetRoleManifest } from '../fleet/manifest.schema.ts';
import { getFleetManifest } from '../fleet/manifest.ts';
import { normalizeEndpointBase } from '../inference/resolve-model.ts';
import { runFleetModelCall } from '../inference/telemetry.ts';
import { sha256Hex } from '../mission/canonical-json.ts';
import { BindingContractError, type ResolvedBindingV1 } from './binding-contract.ts';

export type FulcrumModelRole = 'divergent' | 'convergent';

export type FulcrumModelCallResult = {
  role: FulcrumModelRole;
  text: string;
  telemetryId: string;
  binding: ResolvedBindingV1 | null;
  /** Set when the call itself failed (not a binding-resolution gap). */
  providerErrorCode: string | null;
  providerErrorMessage: string | null;
};

type ModelInfoRow = {
  model_name?: unknown;
  litellm_params?: { api_base?: unknown; model?: unknown } | undefined;
  model_info?: { id?: unknown } | undefined;
};

async function fetchModelInfoRows(
  routerBase: string,
  fetchImpl: typeof fetch = fetch
): Promise<ModelInfoRow[]> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10_000);
  try {
    const res = await fetchImpl(`${routerBase}/model/info`, {
      method: 'GET',
      signal: controller.signal,
      headers: { accept: 'application/json' },
    });
    if (res.status !== 200) {
      throw new BindingContractError(
        'FULCRUM_MODEL_INFO_UNAVAILABLE',
        `router /model/info HTTP ${res.status} at ${routerBase}`
      );
    }
    const payload = (await res.json()) as { data?: unknown };
    return Array.isArray(payload.data) ? (payload.data as ModelInfoRow[]) : [];
  } catch (err) {
    if (err instanceof BindingContractError) throw err;
    const message = err instanceof Error ? err.message : String(err);
    throw new BindingContractError(
      'FULCRUM_MODEL_INFO_UNAVAILABLE',
      `router /model/info failed at ${routerBase}: ${message}`
    );
  } finally {
    clearTimeout(timer);
  }
}

function resolveRouterBase(manifest: FleetRoleManifest, role: FulcrumModelRole): string {
  const entry = manifest.roles[role];
  const candidate =
    process.env.FLEET_URL?.trim() || entry.endpoint || manifest.defaultEndpoint || undefined;
  if (!candidate) {
    throw new BindingContractError(
      'FULCRUM_MODEL_GROUP_MISSING',
      `no fleet endpoint configured for role ${role}`
    );
  }
  return normalizeEndpointBase(candidate);
}

/** Per-call manifest copy: litellmModelId forced to the canonical role name. */
function withCanonicalRoleVocabulary(
  manifest: FleetRoleManifest,
  role: FulcrumModelRole
): FleetRoleManifest {
  const entry = manifest.roles[role];
  return {
    ...manifest,
    roles: {
      ...manifest.roles,
      [role]: { ...entry, litellmModelId: role },
    },
  };
}

function matchModelInfoRow(
  rows: ModelInfoRow[],
  role: FulcrumModelRole,
  headerApiBase: string | undefined
): ModelInfoRow | null {
  const candidates = rows.filter((row) => row.model_name === role);
  if (candidates.length === 0) return null;
  if (!headerApiBase) return candidates.length === 1 ? (candidates[0] ?? null) : null;
  const normalizedHeader = normalizeEndpointBase(headerApiBase);
  const match = candidates.find((row) => {
    const apiBase = row.litellm_params?.api_base;
    return typeof apiBase === 'string' && normalizeEndpointBase(apiBase) === normalizedHeader;
  });
  return match ?? (candidates.length === 1 ? (candidates[0] ?? null) : null);
}

/**
 * One real fleet model call for the divergent or convergent research role,
 * using the canonical role name as the requested LiteLLM model group.
 * Fails closed BEFORE any call when the router has no such model group.
 */
export async function runFulcrumModelCall(opts: {
  role: FulcrumModelRole;
  prompt: string;
  runId: string;
  stepId: string;
  traceId?: string;
  maxOutputTokens: number;
  databaseUrl?: string;
  fetchImpl?: typeof fetch;
}): Promise<FulcrumModelCallResult> {
  if (opts.role !== 'divergent' && opts.role !== 'convergent') {
    throw new BindingContractError(
      'FULCRUM_MANIFEST_INVALID',
      `runFulcrumModelCall accepts only role divergent or convergent (got ${opts.role})`
    );
  }

  const baseManifest = getFleetManifest();
  const routerBase = resolveRouterBase(baseManifest, opts.role);
  const modelInfoRows = await fetchModelInfoRows(routerBase, opts.fetchImpl);
  const groupExists = modelInfoRows.some((row) => row.model_name === opts.role);
  if (!groupExists) {
    throw new BindingContractError(
      'FULCRUM_MODEL_GROUP_MISSING',
      `router at ${routerBase} declares no model group named '${opts.role}' — the ` +
        `fleet.roles.${opts.role}.weights vocabulary swap requires a router-level ` +
        `model_name group literally named '${opts.role}' (legacy coder aliases ` +
        `implementer/reviewer do not satisfy this)`
    );
  }

  const perCallManifest = withCanonicalRoleVocabulary(baseManifest, opts.role);
  const configuredRevision = baseManifest.roles[opts.role].modelRevision;

  let call: Awaited<ReturnType<typeof runFleetModelCall>>;
  try {
    call = await runFleetModelCall({
      role: opts.role,
      prompt: opts.prompt,
      runId: opts.runId,
      stepId: opts.stepId,
      traceId: opts.traceId,
      maxOutputTokens: opts.maxOutputTokens,
      databaseUrl: opts.databaseUrl,
      resolveOptions: { manifest: perCallManifest, allowEscape: false },
    });
  } catch (err) {
    const telemetry = (err as { telemetry?: { id: string } } | undefined)?.telemetry;
    return {
      role: opts.role,
      text: '',
      telemetryId: telemetry?.id ?? '',
      binding: null,
      providerErrorCode: 'FULCRUM_PROVIDER_CALL_FAILED',
      providerErrorMessage: err instanceof Error ? err.message : String(err),
    };
  }

  const headerApiBase = call.responseHeaderApiBases[0];
  const headerModelId = call.responseHeaderModelIds[0];
  const matched = matchModelInfoRow(modelInfoRows, opts.role, headerApiBase);

  if (!headerModelId || !headerApiBase || !matched) {
    // Real call succeeded but provenance cannot be attributed to a concrete
    // provider entry — never substitute the configured alias for identity.
    return {
      role: opts.role,
      text: call.text,
      telemetryId: call.telemetry.id,
      binding: null,
      providerErrorCode: null,
      providerErrorMessage: null,
    };
  }

  if (
    typeof matched.litellm_params?.model !== 'string' ||
    matched.litellm_params.model.length === 0
  ) {
    // model-info row matched but carries no served-model identity — never
    // substitute the configured role alias for identity.
    return {
      role: opts.role,
      text: call.text,
      telemetryId: call.telemetry.id,
      binding: null,
      providerErrorCode: null,
      providerErrorMessage: null,
    };
  }
  const servedModel = matched.litellm_params.model;

  const binding: ResolvedBindingV1 = {
    role: opts.role,
    provider: 'fleet',
    routerBase,
    apiBase: headerApiBase,
    responseModelId: headerModelId,
    servedModel,
    revision: configuredRevision ?? null,
    modelInfoDigest: sha256Hex(matched),
    modelInfoEntry: matched as Record<string, unknown>,
    telemetryId: call.telemetry.id,
  };

  return {
    role: opts.role,
    text: call.text,
    telemetryId: call.telemetry.id,
    binding,
    providerErrorCode: null,
    providerErrorMessage: null,
  };
}
