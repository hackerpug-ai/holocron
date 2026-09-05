/**
 * FUL-PLAT-016 — aggregate telemetry for a fulcrum run (UC-LIS-05).
 *
 * One summary over three REAL sources, joined by runId:
 *
 *   mission_stage_runs   — per-stage requested role + backend identity (the
 *                          endpoint recorded from the x-litellm-model-api-base
 *                          response header, never a response-body model field)
 *   inference_telemetry  — numeric tokens + wall-ms per role
 *   router GET /model/info — the attested backend set (litellm_params.api_base)
 *
 * Identity oracle: a committed stage is honestly attributed only when its
 * header-recorded endpoint is attested by the live router's /model/info. A
 * missing endpoint or an endpoint outside the attested set is a SUBSTITUTION —
 * reported, never silently accepted (fail closed). An unreachable router
 * throws: "cannot attest" is not "attested".
 */
import { createSql } from '../db/client.ts';
import { resolveHolocronNonprodDatabaseUrl } from '../db/connection.ts';

export type FulcrumStageTelemetry = {
  stageIndex: number;
  stageKey: string;
  role: string;
  endpoint: string | null;
  modelRevision: string | null;
  status: string;
  inputTokens: number | null;
  outputTokens: number | null;
  wallMs: number | null;
  routerAttested: boolean | null;
};

export type FulcrumBackendRollup = {
  endpoint: string;
  calls: number;
  roles: string[];
  totalInputTokens: number;
  totalOutputTokens: number;
  totalTokens: number;
  totalWallMs: number;
};

export type FulcrumSubstitution = {
  stageIndex: number;
  stageKey: string;
  role: string;
  endpoint: string | null;
  detail: string;
};

export type FulcrumTelemetrySummary = {
  ok: true;
  runId: string;
  missionId: string | null;
  routerBase: string;
  attestedBackends: string[];
  stages: FulcrumStageTelemetry[];
  backends: FulcrumBackendRollup[];
  embeddings: Array<{ id: string; dimensions: number }>;
  substitutions: FulcrumSubstitution[];
  telemetryCalls: number;
  totalTokens: number;
  totalWallMs: number;
};

function normalizeEndpoint(endpoint: string): string {
  return endpoint.trim().replace(/\/+$/, '');
}

/** The live router's attested backend set (real GET /model/info). */
async function fetchAttestedBackends(
  routerBase: string,
  fetchImpl: typeof fetch
): Promise<string[]> {
  let res: Response;
  try {
    res = await fetchImpl(`${routerBase}/model/info`, {
      method: 'GET',
      headers: { accept: 'application/json' },
      signal: AbortSignal.timeout(10_000),
    });
  } catch (error) {
    throw new Error(
      `fulcrum telemetry: router /model/info unreachable at ${routerBase}: ${
        error instanceof Error ? error.message : String(error)
      } (fail closed — identity cannot be attested)`
    );
  }
  if (res.status !== 200) {
    throw new Error(
      `fulcrum telemetry: router /model/info HTTP ${res.status} at ${routerBase} (fail closed)`
    );
  }
  const payload = (await res.json()) as {
    data?: Array<{ litellm_params?: { api_base?: unknown } }>;
  };
  const attested = new Set<string>();
  for (const row of payload.data ?? []) {
    const apiBase = row?.litellm_params?.api_base;
    if (typeof apiBase === 'string' && apiBase.trim().length > 0) {
      attested.add(normalizeEndpoint(apiBase));
    }
  }
  if (attested.size === 0) {
    throw new Error(`fulcrum telemetry: router /model/info attests no backends at ${routerBase}`);
  }
  return [...attested].sort();
}

/**
 * Aggregate telemetry for one fulcrum run: per-stage role + header-truth
 * backend identity, numeric tokens/duration, per-backend rollup, embedding
 * dimensionality, and /model/info attestation with substitution detection.
 */
export async function fulcrumTelemetrySummary(options: {
  runId: string;
  databaseUrl?: string;
  /** Fleet router base (default FLEET_URL or the local LiteLLM). */
  routerBase?: string;
  fetchImpl?: typeof fetch;
}): Promise<FulcrumTelemetrySummary> {
  const runId = options.runId.trim();
  if (!/^[0-9a-f-]{36}$/i.test(runId)) {
    throw new Error(`fulcrum telemetry requires a uuid runId; got ${options.runId}`);
  }
  const databaseUrl = resolveHolocronNonprodDatabaseUrl({
    databaseUrl: options?.databaseUrl,
    context: 'fulcrum telemetry summary',
  });
  const routerBase = normalizeEndpoint(
    options.routerBase ?? (process.env.FLEET_URL?.trim() || 'http://127.0.0.1:4545/v1')
  );
  const fetchImpl = options.fetchImpl ?? fetch;
  const sql = createSql(databaseUrl);

  try {
    const runRows = await sql<{ mission_id: string | null }[]>`
      SELECT args_json->>'mission_id' AS mission_id
      FROM mission_runs
      WHERE id = ${runId}::uuid
    `;
    if (!runRows[0]) {
      throw new Error(`fulcrum telemetry: mission run ${runId} not found (fail closed)`);
    }
    const missionId = runRows[0].mission_id;

    // One committed row per stage (latest attempt wins).
    const stageRows = await sql<
      {
        stage_index: number;
        stage_key: string;
        role: string | null;
        endpoint: string | null;
        model_revision: string | null;
        status: string;
      }[]
    >`
      SELECT DISTINCT ON (stage_index)
        stage_index::int AS stage_index, stage_key, role, endpoint, model_revision, status
      FROM mission_stage_runs
      WHERE run_id = ${runId}
      ORDER BY stage_index, attempt DESC
    `;

    // Latest telemetry row per role for this run (numeric tokens + duration).
    const telemetryRows = await sql<
      {
        role: string;
        endpoint: string;
        input_tokens: number;
        output_tokens: number;
        total_tokens: number;
        wall_ms: number;
        status: string;
      }[]
    >`
      SELECT DISTINCT ON (role)
        role, endpoint, input_tokens::int AS input_tokens, output_tokens::int AS output_tokens,
        total_tokens::int AS total_tokens, wall_ms::int AS wall_ms, status
      FROM inference_telemetry
      WHERE run_id = ${runId}
      ORDER BY role, created_at DESC
    `;
    const telemetryByRole = new Map(telemetryRows.map((row) => [row.role, row]));

    // Every telemetry call rolled up per header-truth endpoint (per-backend view).
    const callRows = await sql<
      {
        endpoint: string;
        role: string;
        input_tokens: number;
        output_tokens: number;
        total_tokens: number;
        wall_ms: number;
      }[]
    >`
      SELECT endpoint, role, input_tokens::int AS input_tokens, output_tokens::int AS output_tokens,
             total_tokens::int AS total_tokens, wall_ms::int AS wall_ms
      FROM inference_telemetry
      WHERE run_id = ${runId}
    `;
    const backendMap = new Map<string, FulcrumBackendRollup>();
    for (const call of callRows) {
      const rollup =
        backendMap.get(call.endpoint) ??
        ({
          endpoint: call.endpoint,
          calls: 0,
          roles: [],
          totalInputTokens: 0,
          totalOutputTokens: 0,
          totalTokens: 0,
          totalWallMs: 0,
        } satisfies FulcrumBackendRollup);
      rollup.calls += 1;
      if (!rollup.roles.includes(call.role)) rollup.roles.push(call.role);
      rollup.totalInputTokens += Number(call.input_tokens);
      rollup.totalOutputTokens += Number(call.output_tokens);
      rollup.totalTokens += Number(call.total_tokens);
      rollup.totalWallMs += Number(call.wall_ms);
      backendMap.set(call.endpoint, rollup);
    }

    // Real embedding dimensionality for the mission's passages (vector_dims).
    const embeddings = missionId
      ? await sql<{ id: string; dimensions: number }[]>`
          SELECT p.id::text AS id, vector_dims(p.embedding)::int AS dimensions
          FROM passages p
          INNER JOIN sources s ON s.id::text = p.source_id::text
          WHERE s.metadata_json->>'fulcrum_mission' = ${missionId}
          ORDER BY p.id ASC
        `
      : [];

    // The identity oracle: attest against the live router, fail closed.
    const attestedBackends = await fetchAttestedBackends(routerBase, fetchImpl);
    const attestedSet = new Set(attestedBackends);
    const stages: FulcrumStageTelemetry[] = [];
    const substitutions: FulcrumSubstitution[] = [];
    for (const row of stageRows) {
      const endpoint = row.endpoint ? normalizeEndpoint(row.endpoint) : null;
      const telemetry = row.role ? telemetryByRole.get(row.role) : undefined;
      const attested = endpoint === null ? null : attestedSet.has(endpoint);
      stages.push({
        stageIndex: Number(row.stage_index),
        stageKey: row.stage_key,
        role: row.role ?? '',
        endpoint,
        modelRevision: row.model_revision,
        status: row.status,
        inputTokens: telemetry ? Number(telemetry.input_tokens) : null,
        outputTokens: telemetry ? Number(telemetry.output_tokens) : null,
        wallMs: telemetry ? Number(telemetry.wall_ms) : null,
        routerAttested: attested,
      });
      if (row.status === 'committed' && (endpoint === null || attested === false)) {
        substitutions.push({
          stageIndex: Number(row.stage_index),
          stageKey: row.stage_key,
          role: row.role ?? '',
          endpoint,
          detail:
            endpoint === null
              ? 'committed stage carries no header-recorded backend identity'
              : `header-recorded endpoint ${endpoint} is not attested by router /model/info`,
        });
      }
    }

    return {
      ok: true,
      runId,
      missionId,
      routerBase,
      attestedBackends,
      stages,
      backends: [...backendMap.values()].sort((a, b) => a.endpoint.localeCompare(b.endpoint)),
      embeddings: embeddings.map((row) => ({
        id: row.id,
        dimensions: Number(row.dimensions),
      })),
      substitutions,
      telemetryCalls: callRows.length,
      totalTokens: callRows.reduce((sum, call) => sum + Number(call.total_tokens), 0),
      totalWallMs: callRows.reduce((sum, call) => sum + Number(call.wall_ms), 0),
    };
  } finally {
    await sql.end({ timeout: 5 });
  }
}
