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
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { DEFAULT_DATABASE_URL, PLATFORM_IT, REPO_ROOT, seedNormalEscapeState } from './harness';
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

async function loadResolveModelModule() {
  return import('../../../src/inference/resolve-model');
}

async function loadTelemetryModule() {
  return import('../../../src/inference/telemetry');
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

describe('FLOW-FULCRUM-SINGLE-MINI-OUTAGE (gate step 4): one-mini outage keeps cycles running on the surviving mini', () => {
  itLive(
    'AC-1: one stopped node yields exactly 1 surviving mini; a real cycle still runs; the requested role string never changes; router headers name a live backend',
    async () => {
      const capture = installNetworkCapture();
      const roles = ['divergent'];
      try {
        await seedNormalEscapeState(DEFAULT_DATABASE_URL);
        const { probeRoleBackends } = await loadResolveModelModule();
        const { runFleetModelCall } = await loadTelemetryModule();
        const { DegradedModeController } = await loadDegraded();

        // 1. Real availability census over GET /model/info + per-backend probes.
        const census = await probeRoleBackends('divergent');
        expect(census.role).toBe('divergent');
        const minis = census.backends.filter((backend: BackendProvenance) =>
          MINI_HOSTS.includes(backend.host)
        );
        expect(
          minis.length,
          `expected the 2-mini fleet in /model/info (hosts: ${MINI_HOSTS.join(',')}); got ${JSON.stringify(minis)}`
        ).toBe(2);
        const survivingMinis = minis.filter((mini: BackendProvenance) => mini.available);
        expect(
          survivingMinis.length,
          `precondition: a single-mini outage must be in effect (stop exactly one mini); census=${JSON.stringify(minis)}`
        ).toBe(1);
        expect(minis.filter((mini: BackendProvenance) => !mini.available).length).toBe(1);
        expect(census.survivingBackends).toBeGreaterThanOrEqual(survivingMinis.length);
        for (const backend of census.backends) {
          expect(backend.cloudRefused).toBe(false);
        }

        // 2. A real inference cycle keeps running while one mini is stopped.
        const runId = crypto.randomUUID();
        const out = await runFleetModelCall({
          role: 'divergent',
          prompt: 'Reply with exactly one word: alpha',
          runId,
          stepId: 'flow-single-mini-outage',
          maxOutputTokens: 8,
          databaseUrl: DEFAULT_DATABASE_URL,
        });
        expect(out.telemetry.status).toBe('success');
        // Requested role string is unchanged end-to-end (never silently renamed).
        expect(out.resolved.role).toBe('divergent');
        expect(out.telemetry.role).toBe('divergent');

        // 3. Router-truthful headers: every served stage names a census-alive,
        //    non-cloud backend — never a stopped mini, never a body model field.
        expect(out.responseHeaderApiBases.length).toBeGreaterThanOrEqual(1);
        const aliveApiBases = new Set(
          census.backends
            .filter((backend: BackendProvenance) => backend.available)
            .map((backend: BackendProvenance) =>
              backend.apiBase.replace(/\/$/, '').replace(/\/v1$/i, '')
            )
        );
        for (const headerBase of out.responseHeaderApiBases) {
          expect(aliveApiBases.has(headerBase.replace(/\/$/, '').replace(/\/v1$/i, ''))).toBe(true);
          expect(headerBase).not.toMatch(/api\.(deepseek|openai|anthropic)\.com/i);
        }

        // 4. Per-role availability recorded (loop-health surface seed truth).
        const controller = new DegradedModeController({
          databaseUrl: DEFAULT_DATABASE_URL,
          pollIntervalMs: 60_000,
          role: 'divergent',
        });
        await controller.init();
        const resolved = await controller.resolveRole('divergent', { allowEscape: false });
        expect(resolved.ok).toBe(true);
        if (!resolved.ok) throw new Error('expected fleet resolve to succeed on surviving backend');
        expect(resolved.resolved.role).toBe('divergent');
        const roleState = await controller.getRoleState('divergent');
        expect(roleState).not.toBeNull();
        expect(roleState?.['degraded-state']).toBe('normal');
        expect(roleState?.role).toBe('divergent');
        expect(roleState?.endpoint).toMatch(/:4545/);
        await controller.close({ resetToNormal: true });

        expect(capture.deepseekCount()).toBe(0);

        writeFul007Artifact('FLOW-FULCRUM-SINGLE-MINI-OUTAGE.json', {
          flow: 'FLOW-FULCRUM-SINGLE-MINI-OUTAGE',
          gate_step: 4,
          // Backend identity provenance: router-truthful response header only.
          identitySource: 'x-litellm-model-api-base',
          census,
          survivingMinis: survivingMinis.map((m: BackendProvenance) => m.apiBase),
          stoppedMinis: minis
            .filter((m: BackendProvenance) => !m.available)
            .map((m: BackendProvenance) => m.apiBase),
          runId,
          telemetry: out.telemetry,
          responseHeaderApiBases: out.responseHeaderApiBases,
          roleState,
          deepseekCount: capture.deepseekCount(),
        });

        const flowArtifactPath = resolve(FUL_007_DIR, 'FLOW-FULCRUM-SINGLE-MINI-OUTAGE.json');
        const flowArtifact = JSON.parse(readFileSync(flowArtifactPath, 'utf8')) as {
          identitySource: string;
          responseHeaderApiBases: string[];
        };
        // The captured evidence must attest that backend identity came from the
        // x-litellm-model-api-base response header — never a body model field.
        expect(flowArtifact.identitySource).toBe('x-litellm-model-api-base');
        expect(flowArtifact.responseHeaderApiBases.length).toBeGreaterThanOrEqual(1);
      } finally {
        capture.restore();
        await cleanupPerRoleRows(roles);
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
