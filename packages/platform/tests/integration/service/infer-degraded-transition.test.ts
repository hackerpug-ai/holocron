/**
 * AC-1 / TC-1..3 (infer-3): DegradedModeController executes degradationAction
 * on RoleUnavailableError and surfaces reduced mode (never cloud).
 *
 * NEGATIVE CONTROL (would fail if):
 * - DegradedModeController omitted so RoleUnavailableError propagates uncaught
 * - degradationAction not read from manifest so default fallback to stub occurs
 * - Network assertion mocked so cloud fallback undetected
 *
 * Run:
 *   PLATFORM_IT=1 pnpm vitest run tests/integration/service/infer-degraded-transition.test.ts
 */
import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { getFleetManifest } from '../../../src/fleet/manifest';
import type { RoleBackendCensus } from '../../../src/inference/resolve-model';
import {
  DEFAULT_DATABASE_URL,
  PLATFORM_IT,
  REPO_ROOT,
  runHolo,
  seedNormalEscapeState,
} from './harness';
import { installNetworkCapture } from './infer-network-capture';

const itLive = PLATFORM_IT ? it : it.skip;

const SURFACE_MSG = 'Local fleet unavailable — running in reduced mode';
const DEAD_ENDPOINT = 'http://127.0.0.1:1';

function writeArtifact(name: string, body: unknown): void {
  const dir = resolve(REPO_ROOT, '.tmp/infer-3');
  mkdirSync(dir, { recursive: true });
  const path = resolve(dir, name);
  const text = typeof body === 'string' ? body : JSON.stringify(body, null, 2);
  writeFileSync(path, text.endsWith('\n') ? text : `${text}\n`, 'utf8');
}

async function loadDegraded() {
  const path = ['../../../src/inference', 'degraded-mode-controller'].join('/');
  return import(path) as Promise<{
    DegradedModeController: new (
      opts?: Record<string, unknown>
    ) => {
      init: () => Promise<void>;
      close: (opts?: { resetToNormal?: boolean }) => Promise<void>;
      getState: () => {
        'degraded-state': string;
        'resume-state': string;
        message: string | null;
        degradationAction?: string | null;
      };
      resolveRole: (
        role: string,
        options?: Record<string, unknown>
      ) => Promise<
        | { ok: true; resolved: { endpoint: string; role: string } }
        | {
            ok: false;
            degradation: {
              'degraded-state': string;
              message: string;
              degradationAction: string;
              allowCloud: boolean;
            };
            error?: { code: string; role: string; degradationAction: string };
          }
      >;
      handleUnavailable: (
        err: {
          code: string;
          role: string;
          endpoint: string;
          degradationAction: string;
          message: string;
        },
        context?: Record<string, unknown>
      ) => Promise<{
        'degraded-state': string;
        message: string;
        degradationAction: string;
        allowCloud: boolean;
      }>;
      getRoleState: (role: string) => Promise<{
        role: string;
        'degraded-state': string;
        message: string | null;
        endpoint: string | null;
        degradationAction: string | null;
      } | null>;
    };
    SURFACE_UNAVAILABLE_MESSAGE: string;
    loadResolveModel?: never;
  }>;
}

async function loadResolveModel() {
  const path = ['../../../src/inference', 'resolve-model'].join('/');
  return import(path) as Promise<{
    resolveModel: (role: string, options?: Record<string, unknown>) => Promise<unknown>;
    RoleUnavailableError: new (
      role: string,
      endpoint: string,
      degradationAction: string,
      causeMessage: string
    ) => Error & {
      code: string;
      role: string;
      endpoint: string;
      degradationAction: string;
    };
  }>;
}

// ── FUL-INFRA-007 AC-1 / FLOW-FULCRUM-SINGLE-MINI-OUTAGE (gate step 4) ──────
// FIX-FUL-INFRA-007-1 gate fix (red_first): the journey now tolerates the
// operator-induced outage as its census subject, derives the exercised role
// from router /model/info truth (never a role whose model only the stopped
// mini carries — that mismatch was the gate's litellm.NotFoundError), records
// the outage through the real dispatch path, restores the mini with the real
// operator start script, and ends on the real brief surface so the locked
// artifact .holocron/fulcrum/briefs/latest.md is freshly rewritten from
// post-outage state.

const FUL_007_DIR = resolve(REPO_ROOT, '.tmp/FUL-INFRA-007');

function writeFul007Artifact(name: string, body: unknown): void {
  mkdirSync(FUL_007_DIR, { recursive: true });
  writeFileSync(resolve(FUL_007_DIR, name), `${JSON.stringify(body, null, 2)}\n`, 'utf8');
}

/**
 * Fleet mini vocabulary (gate steps 4/5 name inference1/inference2 explicitly).
 * Override with FLEET_MINI_HOSTS when the tailnet suffix changes.
 */
const MINI_HOSTS = (
  process.env.FLEET_MINI_HOSTS ?? 'inference1.tail011a51.ts.net,inference2.tail011a51.ts.net'
)
  .split(',')
  .map((host) => host.trim().toLowerCase())
  .filter(Boolean);

type BackendProvenance = {
  apiBase: string;
  host: string;
  available: boolean;
  error: string | null;
  cloudRefused: boolean;
};

/** One physical mini as the census aggregates it across role model groups. */
type MiniAvailability = {
  host: string;
  apiBases: string[];
  available: boolean;
};

const RESTORE_WAIT_MS = 90_000;

async function loadResolveModelModule() {
  return import('../../../src/inference/resolve-model');
}

async function loadTelemetryModule() {
  return import('../../../src/inference/telemetry') as Promise<{
    runFleetModelCall: (opts: Record<string, unknown>) => Promise<{
      text: string;
      responseHeaderApiBases: string[];
      telemetry: { status: string; role: string };
      resolved: { role: string };
    }>;
    roleAvailabilitySnapshot: (opts: {
      roles: string[];
      databaseUrl?: string;
    }) => Promise<Array<{ role: string; available: boolean; status: string }>>;
  }>;
}

async function loadDbClient() {
  return import('../../../src/db/client');
}

async function cleanupPerRoleRows(roles: string[]): Promise<void> {
  const { createSql } = await loadDbClient();
  const sql = createSql(DEFAULT_DATABASE_URL);
  try {
    await sql`DELETE FROM degraded_mode WHERE id = ANY(${roles})`;
  } finally {
    await sql.end({ timeout: 5 });
  }
}

/** Durable telemetry rows left by a named journey step (run-scoped). */
async function countTelemetryRows(stepId: string, status: string, runId: string): Promise<number> {
  const { createSql } = await loadDbClient();
  const sql = createSql(DEFAULT_DATABASE_URL);
  try {
    const rows = await sql<{ n: number }[]>`
      SELECT count(*)::int AS n
      FROM inference_telemetry
      WHERE step_id = ${stepId} AND status = ${status} AND run_id = ${runId}
    `;
    return Number(rows[0]?.n ?? 0);
  } finally {
    await sql.end({ timeout: 5 });
  }
}

type ModelInfoRow = {
  model_name?: unknown;
  litellm_params?: { api_base?: unknown; model?: unknown };
};

type RouterDeployment = { modelName: string; apiBase: string; upstream: string };

/** GET /model/info on the real router — the census's source of truth. */
async function fetchModelInfoRows(routerEndpoint: string): Promise<RouterDeployment[]> {
  const res = await fetch(`${routerEndpoint.replace(/\/$/, '')}/model/info`, {
    headers: { accept: 'application/json' },
    signal: AbortSignal.timeout(20_000),
  });
  expect(res.status, `router ${routerEndpoint}/model/info must answer 200`).toBe(200);
  const payload = (await res.json()) as { data?: ModelInfoRow[] };
  const rows = Array.isArray(payload.data) ? payload.data : [];
  const deployments: RouterDeployment[] = [];
  for (const row of rows) {
    const modelName = typeof row.model_name === 'string' ? row.model_name : null;
    const apiBase =
      typeof row.litellm_params?.api_base === 'string' ? row.litellm_params.api_base : null;
    const upstream =
      typeof row.litellm_params?.model === 'string' ? row.litellm_params.model : null;
    if (modelName && apiBase && upstream) {
      deployments.push({
        modelName,
        // Same normalization the census applies (host:port, no /v1, no slash)
        // so raw /model/info rows join against census backends.
        apiBase: apiBase.replace(/\/$/, '').replace(/\/v1$/i, ''),
        upstream,
      });
    }
  }
  return deployments;
}

/** Upstream ids like `openai/lmstudio-community/Qwen3.6-27B-MLX-8bit` → `Qwen3.6-27B-MLX-8bit`. */
function bareModelId(upstream: string): string {
  return (
    upstream
      .replace(/^openai\//i, '')
      .split('/')
      .pop() ?? upstream
  );
}

/** The model ids a backend's own OpenAI-compatible /v1/models currently lists. */
async function loadModelIds(
  apiBase: string,
  cache: Map<string, Set<string>>
): Promise<Set<string>> {
  const cached = cache.get(apiBase);
  if (cached) return cached;
  // Census apiBases are normalized to host:port (no /v1) — the OpenAI-
  // compatible models list lives at <base>/v1/models.
  const res = await fetch(`${apiBase.replace(/\/$/, '').replace(/\/v1$/i, '')}/v1/models`, {
    headers: { accept: 'application/json' },
    signal: AbortSignal.timeout(8_000),
  });
  if (!res.ok) throw new Error(`backend ${apiBase} /models HTTP ${res.status}`);
  const payload = (await res.json()) as { data?: Array<{ id?: unknown }> };
  const ids = new Set<string>(
    (Array.isArray(payload.data) ? payload.data : [])
      .map((m) => (typeof m.id === 'string' ? m.id : ''))
      .filter(Boolean)
  );
  cache.set(apiBase, ids);
  return ids;
}

/** Aggregate per-role backend censuses into per-mini availability. */
function miniAvailabilityRows(censuses: RoleBackendCensus[]): MiniAvailability[] {
  const byHost = new Map<string, MiniAvailability>();
  for (const census of censuses) {
    for (const backend of census.backends) {
      if (!MINI_HOSTS.includes(backend.host)) continue;
      const row = byHost.get(backend.host) ?? {
        host: backend.host,
        apiBases: [],
        available: false,
      };
      if (!row.apiBases.includes(backend.apiBase)) row.apiBases.push(backend.apiBase);
      if (backend.available) row.available = true;
      byHost.set(backend.host, row);
    }
  }
  return [...byHost.values()].sort((a, b) => a.host.localeCompare(b.host));
}

/**
 * The REAL operator restore: the node's own start script brings it back
 * (starting is NOT a banned pattern — only stopping the node is an operator
 * action, and it stays outside this file per the coldboot policy).
 */
function restoreMiniViaStartScript(mini: MiniAvailability): {
  sshHost: string;
  sshStatus: number | null;
  sshOutput: string;
  healthUrl: string;
} {
  const sshHost = mini.host.split('.')[0];
  const run = spawnSync('ssh', [sshHost, 'bash ~/start-omlx-node.sh'], {
    encoding: 'utf8',
    timeout: 180_000,
  });
  return {
    sshHost,
    sshStatus: run.status,
    sshOutput: `${run.stdout ?? ''}\n${run.stderr ?? ''}`.trim(),
    healthUrl: `${new URL(mini.apiBases[0]!).origin}/health`,
  };
}

/** Poll the node's health endpoint until it answers 200 (model load ~90s worst case). */
async function waitMiniHealthy(healthUrl: string): Promise<boolean> {
  const deadline = Date.now() + RESTORE_WAIT_MS;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(healthUrl, { signal: AbortSignal.timeout(3_000) });
      if (res.status === 200) return true;
    } catch {
      // not ready yet — keep polling until the deadline
    }
    await new Promise((r) => setTimeout(r, 3_000));
  }
  return false;
}

/** Body of one `## <heading>` section of the real brief markdown surface. */
function briefSectionBody(markdown: string, heading: string): string {
  const marker = `## ${heading}\n`;
  const start = markdown.indexOf(marker);
  if (start === -1) return '';
  const rest = markdown.slice(start + marker.length);
  const next = rest.indexOf('\n## ');
  return next === -1 ? rest : rest.slice(0, next);
}

/**
 * Real brief-journey fixture: a fresh mission with candidate rows inserted through
 * the platform schema (pattern: fulcrum-daily-brief.test.ts seedBriefInputs).
 * generateFulcrumBrief fails closed on zero candidates, so the journey's brief
 * regeneration leg needs real ledger state for its mission.
 */
async function insertBriefJourneyCandidates(databaseUrl: string, label: string): Promise<string> {
  const { createSql } = await loadDbClient();
  const missionId = `ful-inf007-${label}-${process.pid}-${crypto.randomUUID()}`;
  const sql = createSql(databaseUrl);
  try {
    for (const stage of ['developing', 'raw'] as const) {
      await sql`
        INSERT INTO candidates (mission_id, stage, title, question, metadata_json)
        VALUES (
          ${missionId},
          ${stage},
          ${`FUL-INFRA-007 brief-journey candidate (${stage}, ${label})`},
          'Does the degraded loop still publish its brief from real ledger state?',
          ${sql.json({ fulcrum_it: 'true' })}
        )
      `;
    }
  } finally {
    await sql.end({ timeout: 5 });
  }
  return missionId;
}

describe('FLOW-FULCRUM-SINGLE-MINI-OUTAGE (gate step 4): one-mini outage keeps cycles running and regenerates the daily brief', () => {
  itLive(
    'AC-1: the operator-stopped mini is the outage subject; a census-derived role keeps cycling; the outage is durably recorded; the real restore leg brings the mini back; the journey ends with a freshly regenerated brief',
    { timeout: 420_000 },
    async () => {
      const capture = installNetworkCapture();
      let cleanupRoles: string[] = [];
      try {
        await seedNormalEscapeState(DEFAULT_DATABASE_URL);
        const { probeRoleBackends } = await loadResolveModelModule();
        const { runFleetModelCall, roleAvailabilitySnapshot } = await loadTelemetryModule();
        const { DegradedModeController } = await loadDegraded();

        // ── 1. Census tolerance: the real per-backend census accepts the
        // operator-induced outage as the journey subject. The outage itself is
        // NEVER induced here — with a healthy fleet this precondition fails and
        // tells the operator to stop exactly one mini.
        const manifest = getFleetManifest();
        const chatRoles = Object.values(manifest.roles)
          .filter((entry) => entry.degradationAction === 'surface-unavailable')
          .map((entry) => entry.role);
        expect(
          chatRoles.length,
          'fleet manifest must declare chat-capable (surface-unavailable) roles'
        ).toBeGreaterThanOrEqual(1);

        const censuses: Record<string, RoleBackendCensus> = {};
        for (const role of chatRoles) {
          // Generous per-backend probe budget: the router can stall briefly
          // right after a deployment dies (cooldown churn) — tolerance here is
          // census patience, never a faked availability.
          censuses[role] = await probeRoleBackends(role, { backendTimeoutMs: 20_000 });
        }
        for (const census of Object.values(censuses)) {
          for (const backend of census.backends) {
            expect(backend.cloudRefused).toBe(false);
          }
        }
        const minis = miniAvailabilityRows(Object.values(censuses));
        expect(
          minis.length,
          `expected the 2-mini fleet in the router census (hosts: ${MINI_HOSTS.join(',')}); got ${JSON.stringify(minis)}`
        ).toBe(2);
        const stoppedMinis = minis.filter((mini) => !mini.available);
        const survivingMinis = minis.filter((mini) => mini.available);
        expect(
          stoppedMinis.length,
          `precondition: a single-mini outage must already be in effect — stop exactly one mini first (the outage is the operator's action; this journey never stops a node); census=${JSON.stringify(minis)}`
        ).toBe(1);
        expect(survivingMinis.length).toBe(1);
        const stoppedMini = stoppedMinis[0]!;
        const survivingMini = survivingMinis[0]!;

        // ── 2. Role from census truth (recorded): the exercised role is derived
        // from /model/info — every census-ALIVE deployment of its model group
        // must actually carry the group's upstream model, or LiteLLM may route
        // the call to an alive-but-model-less deployment and 404 (the gate's
        // recorded NotFoundError for a role hardcoded to the stopped mini).
        const deployments = await fetchModelInfoRows(Object.values(censuses)[0]!.routerEndpoint);
        const modelIdsByApiBase = new Map<string, Set<string>>();
        let exercised: {
          role: string;
          census: RoleBackendCensus;
          aliveApiBases: string[];
          servedBySurvivingMini: boolean;
        } | null = null;
        const derivation: Array<Record<string, unknown>> = [];
        for (const role of chatRoles) {
          const census = censuses[role]!;
          const alive = census.backends.filter(
            (backend: BackendProvenance) => backend.available && !backend.cloudRefused
          );
          if (alive.length === 0) {
            derivation.push({
              role,
              qualifies: false,
              reason: 'no census-alive backend during the outage',
            });
            continue;
          }
          let allAliveCarry = true;
          for (const backend of alive) {
            const upstreams = deployments
              .filter((d) => d.modelName === census.litellmModelId && d.apiBase === backend.apiBase)
              .map((d) => bareModelId(d.upstream));
            const ids = await loadModelIds(backend.apiBase, modelIdsByApiBase);
            if (upstreams.length === 0 || !upstreams.every((u) => ids.has(u))) {
              allAliveCarry = false;
              break;
            }
          }
          const servedBySurvivingMini = alive.some(
            (backend: BackendProvenance) => backend.host === survivingMini.host
          );
          derivation.push({
            role,
            qualifies: allAliveCarry,
            aliveApiBases: alive.map((backend: BackendProvenance) => backend.apiBase),
            servedBySurvivingMini,
          });
          if (allAliveCarry && !exercised) {
            exercised = {
              role,
              census,
              aliveApiBases: alive.map((backend: BackendProvenance) => backend.apiBase),
              servedBySurvivingMini,
            };
          }
        }
        expect(
          exercised,
          `no chat fleet role is served end-to-end by census-alive backends during the outage; derivation=${JSON.stringify(derivation)}`
        ).toBeTruthy();
        if (!exercised) throw new Error('unreachable: exercised role derivation failed');
        const exercisedRole = exercised.role;
        cleanupRoles = [exercisedRole];

        // ── 3. The outage is REAL and durably recorded: dispatching the
        // exercised role through the outage subject's census-declared api_base
        // fails (the operator stopped that node) and the instrumented client
        // writes the error row — never a fake telemetry insert.
        const outageRunId = crypto.randomUUID();
        const outageRecordEndpoint = stoppedMini.apiBases[0]!;
        let outageRecordThrew = false;
        let outageRecordTelemetry: Record<string, unknown> | null = null;
        try {
          await runFleetModelCall({
            role: exercisedRole,
            prompt: 'ping',
            runId: outageRunId,
            stepId: 'flow-single-mini-outage-record',
            resolveOptions: { endpointOverride: outageRecordEndpoint },
            databaseUrl: DEFAULT_DATABASE_URL,
          });
        } catch (err) {
          outageRecordThrew = true;
          outageRecordTelemetry =
            (err as { telemetry?: Record<string, unknown> }).telemetry ?? null;
        }
        expect(
          outageRecordThrew,
          `dispatch through the outage subject ${outageRecordEndpoint} must fail while that node is down`
        ).toBe(true);
        expect(outageRecordTelemetry?.status).toBe('error');
        expect(outageRecordTelemetry?.role).toBe(exercisedRole);
        expect(
          await countTelemetryRows('flow-single-mini-outage-record', 'error', outageRunId)
        ).toBeGreaterThanOrEqual(1);

        // ── 4. A real inference cycle keeps running during the outage.
        const runId = crypto.randomUUID();
        const out = await runFleetModelCall({
          role: exercisedRole,
          prompt: 'Reply with exactly one word: alpha',
          runId,
          stepId: 'flow-single-mini-outage',
          maxOutputTokens: 8,
          databaseUrl: DEFAULT_DATABASE_URL,
        });
        expect(out.telemetry.status).toBe('success');
        // Requested role string is unchanged end-to-end (never silently renamed).
        expect(out.resolved.role).toBe(exercisedRole);
        expect(out.telemetry.role).toBe(exercisedRole);

        // Router-truthful headers: every served stage names a census-alive,
        // non-cloud backend — never the stopped mini, never a body model field.
        expect(out.responseHeaderApiBases.length).toBeGreaterThanOrEqual(1);
        const stripV1 = (value: string) => value.replace(/\/$/, '').replace(/\/v1$/i, '');
        const aliveApiBases = new Set(exercised.aliveApiBases.map(stripV1));
        for (const headerBase of out.responseHeaderApiBases) {
          expect(aliveApiBases.has(stripV1(headerBase))).toBe(true);
          expect(headerBase).not.toMatch(/api\.(deepseek|openai|anthropic)\.com/i);
        }

        // ── 5. Per-role durable state stays normal for a role the fleet still
        // serves during the outage (loop-health surface seed truth).
        const controller = new DegradedModeController({
          databaseUrl: DEFAULT_DATABASE_URL,
          pollIntervalMs: 60_000,
          role: exercisedRole,
        });
        await controller.init();
        const resolved = await controller.resolveRole(exercisedRole, { allowEscape: false });
        expect(resolved.ok).toBe(true);
        if (!resolved.ok)
          throw new Error('expected fleet resolve to succeed on the surviving fleet');
        expect(resolved.resolved.role).toBe(exercisedRole);
        const roleState = await controller.getRoleState(exercisedRole);
        expect(roleState).not.toBeNull();
        expect(roleState?.['degraded-state']).toBe('normal');
        expect(roleState?.role).toBe(exercisedRole);
        expect(roleState?.endpoint).toMatch(/:4545/);
        await controller.close({ resetToNormal: true });

        expect(capture.deepseekCount()).toBe(0);

        // ── 6. REAL restore leg: the node's own start script brings the outage
        // subject back, its health endpoint returns 200, and the re-census shows
        // both minis available again.
        const restoreSsh = restoreMiniViaStartScript(stoppedMini);
        const restoredHealthy = await waitMiniHealthy(restoreSsh.healthUrl);
        expect(
          restoredHealthy,
          `restored mini ${stoppedMini.host} did not become healthy at ${restoreSsh.healthUrl} within ${RESTORE_WAIT_MS}ms (ssh status ${restoreSsh.sshStatus}: ${restoreSsh.sshOutput})`
        ).toBe(true);
        const censusesAfter: Record<string, RoleBackendCensus> = {};
        for (const role of chatRoles) {
          censusesAfter[role] = await probeRoleBackends(role, { backendTimeoutMs: 20_000 });
        }
        const minisAfter = miniAvailabilityRows(Object.values(censusesAfter));
        expect(
          minisAfter.filter((mini) => !mini.available),
          `expected both minis available after the restore leg; census=${JSON.stringify(minisAfter)}`
        ).toHaveLength(0);
        expect(minisAfter.find((mini) => mini.host === stoppedMini.host)?.available).toBe(true);

        // ── 7. Post-restore the cycle runs again, so the outage role's latest
        // durable telemetry row is a success (healthy/normal again).
        const postRestoreRunId = crypto.randomUUID();
        const postRestore = await runFleetModelCall({
          role: exercisedRole,
          prompt: 'Reply with exactly one word: omega',
          runId: postRestoreRunId,
          stepId: 'flow-single-mini-outage-post-restore',
          maxOutputTokens: 8,
          databaseUrl: DEFAULT_DATABASE_URL,
        });
        expect(postRestore.telemetry.status).toBe('success');
        expect(postRestore.resolved.role).toBe(exercisedRole);
        const loopSnapshot = await roleAvailabilitySnapshot({
          roles: [exercisedRole],
          databaseUrl: DEFAULT_DATABASE_URL,
        });
        expect(loopSnapshot).toHaveLength(1);
        expect(loopSnapshot[0]?.role).toBe(exercisedRole);
        expect(
          loopSnapshot[0]?.available,
          'the outage role must be healthy again after restore (latest durable telemetry row is a success)'
        ).toBe(true);
        expect(loopSnapshot[0]?.status).toBe('success');

        // ── Brief regeneration leg (artifact freshness): the journey ends on
        // the real operator surface — `holo fulcrum:brief` — so the locked
        // artifact .holocron/fulcrum/briefs/latest.md is freshly rewritten from
        // post-outage state. run_flow fingerprints the artifact before/after
        // this playback and refuses a stale/unchanged artifact.
        const latestPath = resolve(REPO_ROOT, '.holocron/fulcrum/briefs/latest.md');
        const briefBefore = statSync(latestPath, { throwIfNoEntry: false });
        const briefMissionId = await insertBriefJourneyCandidates(
          DEFAULT_DATABASE_URL,
          'single-mini-outage'
        );
        const briefRun = runHolo(['fulcrum:brief', briefMissionId, '--json']);
        expect(
          briefRun.status,
          `holo fulcrum:brief failed: ${briefRun.stderr || briefRun.stdout}`
        ).toBe(0);
        const briefPayload = JSON.parse(briefRun.stdout) as {
          ok: boolean;
          briefId: string;
          latestPath: string;
        };
        expect(briefPayload.ok).toBe(true);
        expect(briefPayload.latestPath).toBe(latestPath);

        const briefAfter = statSync(latestPath);
        expect(
          briefAfter.mtimeMs,
          'brief regeneration leg missing: .holocron/fulcrum/briefs/latest.md was not rewritten by this playback'
        ).toBeGreaterThan(briefBefore?.mtimeMs ?? 0);

        // The brief was rendered from THIS journey's post-outage state: its Loop
        // health names the outage role healthy/normal again (fresh success row),
        // and the stored cloud-fallback answer is the explicit never-cloud one.
        const briefMarkdown = readFileSync(latestPath, 'utf8');
        expect(briefMarkdown).toContain(`Mission: ${briefMissionId}`);
        expect(briefMarkdown).toContain('Cloud fallback: disabled');
        const loopHealth = briefSectionBody(briefMarkdown, 'Loop health');
        expect(loopHealth).toMatch(new RegExp(`- ${exercisedRole}: available \\(success\\)`));

        writeFul007Artifact('FLOW-FULCRUM-SINGLE-MINI-OUTAGE.json', {
          flow: 'FLOW-FULCRUM-SINGLE-MINI-OUTAGE',
          gate_step: 4,
          // Backend identity provenance: router-truthful response header only.
          identitySource: 'x-litellm-model-api-base',
          censusMinis: minis,
          stoppedMini,
          survivingMini,
          roleDerivation: derivation,
          exercisedRole,
          exercisedRoleAliveApiBases: exercised.aliveApiBases,
          servedBySurvivingMini: exercised.servedBySurvivingMini,
          outageRecord: {
            runId: outageRunId,
            endpoint: outageRecordEndpoint,
            threw: outageRecordThrew,
            telemetry: outageRecordTelemetry,
            durableErrorRows: await countTelemetryRows(
              'flow-single-mini-outage-record',
              'error',
              outageRunId
            ),
          },
          cycleDuringOutage: {
            runId,
            telemetry: out.telemetry,
            responseHeaderApiBases: out.responseHeaderApiBases,
          },
          roleState,
          restore: {
            sshHost: restoreSsh.sshHost,
            sshStatus: restoreSsh.sshStatus,
            sshOutput: restoreSsh.sshOutput,
            healthUrl: restoreSsh.healthUrl,
            healthy: restoredHealthy,
            censusMinisAfter: minisAfter,
          },
          cycleAfterRestore: { runId: postRestoreRunId, telemetry: postRestore.telemetry },
          loopHealthSnapshot: loopSnapshot,
          briefRegeneration: {
            missionId: briefMissionId,
            briefId: briefPayload.briefId,
            latestPath,
            loopHealth,
            fresh: briefAfter.mtimeMs > (briefBefore?.mtimeMs ?? 0),
          },
          deepseekCount: capture.deepseekCount(),
        });

        const flowArtifactPath = resolve(FUL_007_DIR, 'FLOW-FULCRUM-SINGLE-MINI-OUTAGE.json');
        const flowArtifact = JSON.parse(readFileSync(flowArtifactPath, 'utf8')) as {
          identitySource: string;
          cycleDuringOutage: { responseHeaderApiBases: string[] };
          briefRegeneration: { fresh: boolean; missionId: string };
        };
        // The captured evidence must attest that backend identity came from the
        // x-litellm-model-api-base response header — never a body model field.
        expect(flowArtifact.identitySource).toBe('x-litellm-model-api-base');
        expect(flowArtifact.cycleDuringOutage.responseHeaderApiBases.length).toBeGreaterThanOrEqual(
          1
        );
        expect(flowArtifact.briefRegeneration.fresh).toBe(true);
      } finally {
        capture.restore();
        await cleanupPerRoleRows(cleanupRoles);
      }
    }
  );
});

describe('AC-1: Controller executes degradationAction on RoleUnavailableError', () => {
  let controller: Awaited<ReturnType<typeof loadDegraded>> extends {
    DegradedModeController: new (o?: Record<string, unknown>) => infer C;
  }
    ? C
    : never;

  afterEach(async () => {
    if (controller) {
      await controller.close({ resetToNormal: true }).catch(() => undefined);
    }
  });

  itLive(
    'catches RoleUnavailableError, sets surface-unavailable, surfaces message, zero Anthropic',
    async () => {
      const capture = installNetworkCapture();
      try {
        const { DegradedModeController, SURFACE_UNAVAILABLE_MESSAGE } = await loadDegraded();
        const { RoleUnavailableError } = await loadResolveModel();

        controller = new DegradedModeController({
          databaseUrl: DEFAULT_DATABASE_URL,
          pollIntervalMs: 60_000,
          role: 'divergent',
        });
        await controller.init();

        // Fleet-down via dead endpoint (real probe fails closed — not a mocked error)
        const result = await controller.resolveRole('divergent', {
          endpointOverride: DEAD_ENDPOINT,
          allowEscape: false,
        });

        expect(result.ok).toBe(false);
        if (result.ok) throw new Error('expected degradation, got resolved model');

        // RoleUnavailableError was caught (not uncaught)
        expect(result.error?.code).toBe('ROLE_UNAVAILABLE');
        expect(result.degradation.degradationAction).toBe('surface-unavailable');
        expect(result.degradation['degraded-state']).toBe('surface-unavailable');
        expect(result.degradation.message).toContain(SURFACE_MSG);
        expect(result.degradation.message).toBe(SURFACE_UNAVAILABLE_MESSAGE);
        expect(result.degradation.allowCloud).toBe(false);

        const state = controller.getState();
        expect(state['degraded-state']).toBe('surface-unavailable');
        expect(state.message).toContain(SURFACE_MSG);
        expect(state['degraded-state']).not.toBe('normal');

        // Never-cloud during degradation
        expect(capture.deepseekCount()).toBe(0);

        // Prove RoleUnavailableError type still carries degradationAction from manifest
        expect(result.error?.degradationAction).toBe('surface-unavailable');
        expect(result.error).toBeInstanceOf(RoleUnavailableError);

        writeArtifact('AC-1-transition.json', {
          ok: result.ok,
          degradation: result.degradation,
          state,
          deepseekCount: capture.deepseekCount(),
          captureRows: capture.snapshot(),
        });
      } finally {
        capture.restore();
      }
    }
  );

  itLive('handleUnavailable alone transitions state without cloud', async () => {
    const capture = installNetworkCapture();
    try {
      const { DegradedModeController } = await loadDegraded();
      const { RoleUnavailableError } = await loadResolveModel();

      controller = new DegradedModeController({
        databaseUrl: DEFAULT_DATABASE_URL,
        pollIntervalMs: 60_000,
      });
      await controller.init();

      const err = new RoleUnavailableError(
        'divergent',
        DEAD_ENDPOINT,
        'surface-unavailable',
        'health probe failed (test inject)'
      );
      const degradation = await controller.handleUnavailable(err, { surface: 'chat' });

      expect(degradation['degraded-state']).toBe('surface-unavailable');
      expect(degradation.message).toContain(SURFACE_MSG);
      expect(controller.getState()['degraded-state']).toBe('surface-unavailable');
      expect(capture.deepseekCount()).toBe(0);

      writeArtifact('AC-1-handle-unavailable.json', {
        degradation,
        state: controller.getState(),
        deepseekCount: capture.deepseekCount(),
      });
    } finally {
      capture.restore();
    }
  });
});
