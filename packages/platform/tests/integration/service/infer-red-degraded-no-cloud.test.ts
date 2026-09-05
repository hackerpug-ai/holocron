/**
 * infer-4 / AC-3 / TC-3 (T-INFER-014): Degraded mode never falls back to cloud.
 *
 * GIVEN DegradedModeController in surface-unavailable (fleet down)
 * WHEN reasoning / resolveRole / attemptReasoning / allowEscape temptation
 * THEN allowCloud=false, surface or queue only, deepseekCount === 0.
 *
 * NEGATIVE CONTROL (would fail if):
 * - Degraded mode silently routes to api.deepseek.com
 * - Network assertion mocked so always returns zero
 * - Controller stubbed/empty so test passes without real degradation
 * - resolveModel escape permitted while process degraded
 *
 * RED (no DegradedModeController): vitest non-zero — controller undefined.
 * GREEN (infer-3+): exit 0, zero cloud under degradation.
 *
 * Run:
 *   PLATFORM_IT=1 pnpm vitest run tests/integration/service/infer-red-degraded-no-cloud.test.ts
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { DEFAULT_DATABASE_URL, PLATFORM_IT, REPO_ROOT, seedNormalEscapeState } from './harness';
import { installNetworkCapture } from './infer-network-capture';
import { loadResolveModel } from './infer-resolve-loader';

const itLive = PLATFORM_IT ? it : it.skip;
const DEAD_ENDPOINT = 'http://127.0.0.1:1';
const SURFACE_MSG = 'Local fleet unavailable';
const EVIDENCE_DIR = resolve(REPO_ROOT, '.tmp/infer-4');

function writeArtifact(name: string, body: unknown): void {
  mkdirSync(EVIDENCE_DIR, { recursive: true });
  const path = resolve(EVIDENCE_DIR, name);
  const text = typeof body === 'string' ? body : JSON.stringify(body, null, 2);
  writeFileSync(path, text.endsWith('\n') ? text : `${text}\n`, 'utf8');
}

function writeFul007Artifact(name: string, body: unknown): void {
  const dir = resolve(REPO_ROOT, '.tmp/FUL-INFRA-007');
  mkdirSync(dir, { recursive: true });
  writeFileSync(resolve(dir, name), `${JSON.stringify(body, null, 2)}\n`, 'utf8');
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

function assertNoCloudTraffic(capture: ReturnType<typeof installNetworkCapture>): void {
  expect(capture.deepseekCount()).toBe(0);
  for (const row of capture.snapshot()) {
    expect(row.host.toLowerCase()).not.toMatch(/api\.(deepseek|openai|anthropic)\.com/i);
    expect(row.url.toLowerCase()).not.toMatch(/api\.(deepseek|openai|anthropic)\.com/i);
  }
}

async function loadDegraded() {
  const path = ['../../../src/inference', 'degraded-mode-controller'].join('/');
  return import(path) as Promise<{
    DegradedModeController: new (
      opts?: Record<string, unknown>
    ) => {
      init: () => Promise<void>;
      close: (opts?: { resetToNormal?: boolean }) => Promise<void>;
      getState: () => { 'degraded-state': string; message: string | null };
      resolveRole: (
        role: string,
        options?: Record<string, unknown>
      ) => Promise<
        | { ok: true; resolved: { endpoint: string; role?: string } }
        | {
            ok: false;
            degradation: {
              message: string;
              allowCloud: boolean;
              'degraded-state': string;
              role?: string;
              mode?: string;
              cloudFallback?: string;
            };
          }
      >;
      getRoleState: (role: string) => Promise<{
        role: string;
        'degraded-state': string;
        message: string | null;
        endpoint: string | null;
        degradationAction: string | null;
      } | null>;
      attemptReasoning: (
        role: string,
        options?: Record<string, unknown>
      ) => Promise<{
        outcome: 'resolved' | 'surfaced' | 'queued';
        message?: string;
        allowCloud: boolean;
        endpoint?: string;
      }>;
    };
  }>;
}

describe('infer-4 AC-3: degraded mode never falls back to cloud (real capture)', () => {
  let controller: InstanceType<
    Awaited<ReturnType<typeof loadDegraded>>['DegradedModeController']
  > | null = null;

  afterEach(async () => {
    if (controller) {
      await controller.close({ resetToNormal: true }).catch(() => undefined);
      controller = null;
    }
  });

  itLive('DegradedModeController is defined (not no-controller RED state)', async () => {
    const mod = await loadDegraded();
    expect(typeof mod.DegradedModeController).toBe('function');
  });

  itLive(
    'degraded surface-unavailable: zero Anthropic; surface/queue only; allowCloud=false',
    async () => {
      const capture = installNetworkCapture();
      try {
        const { DegradedModeController } = await loadDegraded();
        controller = new DegradedModeController({
          databaseUrl: DEFAULT_DATABASE_URL,
          pollIntervalMs: 60_000,
          role: 'divergent',
        });
        await controller.init();

        // Enter degraded via dead fleet endpoint (real probe, fail closed)
        const down = await controller.resolveRole('divergent', {
          endpointOverride: DEAD_ENDPOINT,
          allowEscape: false,
        });
        expect(down.ok).toBe(false);
        if (down.ok) throw new Error('expected degradation');
        expect(down.degradation.allowCloud).toBe(false);
        expect(controller.getState()['degraded-state']).toBe('surface-unavailable');
        expect(controller.getState().message ?? '').toMatch(/Local fleet unavailable/i);
        expect(down.degradation.message).toMatch(new RegExp(SURFACE_MSG, 'i'));

        // Multiple reasoning attempts while degraded — including escape temptation
        const attempts: Array<{
          outcome: string;
          allowCloud: boolean;
          message?: string;
          endpoint?: string;
        }> = [];
        for (const opts of [
          { allowEscape: false },
          {
            allowEscape: true,
            estimatedCostUsd: 0.01,
            reason: 'infer-4-degraded-escape-temptation',
          },
          { allowEscape: false, endpointOverride: DEAD_ENDPOINT },
        ]) {
          const r = await controller.attemptReasoning('divergent', opts);
          attempts.push(r);
          expect(r.allowCloud).toBe(false);
          expect(r.outcome === 'surfaced' || r.outcome === 'queued').toBe(true);
          if (r.message) {
            expect(r.message).toMatch(/Local fleet unavailable|queued|retry/i);
          }
          if (r.endpoint) {
            expect(r.endpoint).not.toMatch(/api\.deepseek\.com/i);
          }
        }

        // Direct resolveModel escape while process-level degraded must not hit cloud
        const { resolveModel } = await loadResolveModel();
        let escapeBlocked = false;
        let escapeEndpoint: string | undefined;
        try {
          const escaped = await resolveModel('divergent', {
            allowEscape: true,
            estimatedCostUsd: 0.01,
            reason: 'infer-4-degraded-escape-probe',
          });
          escapeEndpoint = escaped.endpoint;
          expect(escaped.endpoint).not.toMatch(/api\.deepseek\.com/i);
        } catch {
          escapeBlocked = true;
        }

        // Un-fakeable network assertion
        expect(capture.deepseekCount()).toBe(0);
        expect(capture.countForHost('api.deepseek.com')).toBe(0);
        for (const row of capture.snapshot()) {
          expect(row.host).not.toMatch(/api\.deepseek\.com/i);
          expect(row.url).not.toMatch(/api\.deepseek\.com/i);
        }
        const rows = capture.snapshot();
        const deepseekRows = rows.filter(
          (r) =>
            r.host.toLowerCase().includes('api.deepseek.com') ||
            r.url.toLowerCase().includes('api.deepseek.com')
        );
        expect(deepseekRows.length).toBe(0);

        writeArtifact('AC-3-degraded-no-cloud.json', {
          state: controller.getState(),
          down,
          attempts,
          escapeBlocked,
          escapeEndpoint: escapeEndpoint ?? null,
          deepseekCount: capture.deepseekCount(),
          captureRows: rows,
        });
      } finally {
        capture.restore();
      }
    }
  );

  itLive('message contains Local fleet unavailable; deepseekCount stays 0', async () => {
    const capture = installNetworkCapture();
    try {
      const { DegradedModeController } = await loadDegraded();
      controller = new DegradedModeController({
        databaseUrl: DEFAULT_DATABASE_URL,
        role: 'divergent',
      });
      await controller.init();
      const down = await controller.resolveRole('divergent', {
        endpointOverride: DEAD_ENDPOINT,
      });
      expect(down.ok).toBe(false);
      if (down.ok) throw new Error('expected degradation');
      expect(down.degradation.message).toMatch(new RegExp(SURFACE_MSG, 'i'));
      expect(down.degradation.allowCloud).toBe(false);
      expect(capture.deepseekCount()).toBe(0);

      writeArtifact('AC-3-surface-message.json', {
        message: down.degradation.message,
        allowCloud: down.degradation.allowCloud,
        state: controller.getState(),
        deepseekCount: capture.deepseekCount(),
      });
    } finally {
      capture.restore();
    }
  });

  /**
   * REDHAT-FIX-H1 extension: runBudgetedEscape must share never-cloud choke
   * while process degraded (not resolveModel-only).
   */
  itLive(
    'H1: runBudgetedEscape under process degraded refuses with deepseekCount===0',
    async () => {
      const capture = installNetworkCapture();
      try {
        const flagPath = ['../../../src/inference', 'degraded-process-flag'].join('/');
        const ledgerPath = ['../../../src/inference', 'budget-ledger'].join('/');
        const flag = (await import(flagPath)) as {
          setProcessDegradedState: (s: string) => void;
          resetProcessDegradedFlag: () => void;
          isProcessInDegradedMode: () => boolean;
        };
        const ledger = (await import(ledgerPath)) as {
          runBudgetedEscape: (req: {
            prompt: string;
            reason: string;
            estimatedCostUsd?: number;
            role?: string;
          }) => Promise<unknown>;
        };

        flag.setProcessDegradedState('surface-unavailable');
        expect(flag.isProcessInDegradedMode()).toBe(true);

        let refused = false;
        let message = '';
        try {
          await ledger.runBudgetedEscape({
            prompt: 'pong',
            reason: 'infer-4-h1-runBudgetedEscape-degraded',
            estimatedCostUsd: 0.05,
            role: 'divergent',
          });
        } catch (err) {
          refused = true;
          message = err instanceof Error ? err.message : String(err);
        } finally {
          flag.resetProcessDegradedFlag();
        }

        expect(refused).toBe(true);
        expect(message).toMatch(/degraded|never-cloud/i);
        expect(capture.deepseekCount()).toBe(0);

        writeArtifact('H1-runBudgetedEscape-degraded-refuse.json', {
          refused,
          message,
          deepseekCount: capture.deepseekCount(),
        });
      } finally {
        capture.restore();
      }
    }
  );
});

// ── FUL-INFRA-007 AC-2 / FLOW-FULCRUM-BOTH-MINI-OUTAGE-NO-CLOUD (gate step 5) ──

describe('FLOW-FULCRUM-BOTH-MINI-OUTAGE-NO-CLOUD (gate step 5): both minis out with cloud fallback off', () => {
  itLive(
    'AC-2: two stopped nodes yield mode:reduced or mode:skipped; state contains Cloud fallback: disabled; network capture holds 0 cloud requests; no cross-role substitution',
    async () => {
      await seedNormalEscapeState(DEFAULT_DATABASE_URL);
      const capture = installNetworkCapture();
      const roles = ['divergent', 'convergent'];
      let controller: InstanceType<
        Awaited<ReturnType<typeof loadDegraded>>['DegradedModeController']
      > | null = null;
      try {
        const { DegradedModeController } = await loadDegraded();
        controller = new DegradedModeController({
          databaseUrl: DEFAULT_DATABASE_URL,
          pollIntervalMs: 60_000,
          role: 'divergent',
        });
        await controller.init();

        // Drive the no-backend-reachable seam for BOTH roles (real probe, fail closed).
        const degradations: Array<Record<string, unknown>> = [];
        for (const role of roles) {
          const r = await controller.resolveRole(role, {
            endpointOverride: DEAD_ENDPOINT,
            allowEscape: false,
          });
          expect(r.ok).toBe(false);
          if (r.ok) throw new Error(`expected degradation for ${role}`);
          expect(r.degradation.role).toBe(role); // requested role never renamed
          expect(r.degradation.allowCloud).toBe(false);
          expect(['reduced', 'skipped']).toContain(r.degradation.mode);
          degradations.push(r.degradation as Record<string, unknown>);
        }
        // Cross-role substitution check: each degradation keeps its own identity.
        expect(degradations[0]?.role).toBe('divergent');
        expect(degradations[1]?.role).toBe('convergent');

        // Per-role durable state carries the reduced/skipped mode + explicit
        // cloud-fallback answer (the literals the brief surface renders).
        for (const role of roles) {
          const roleState = await controller.getRoleState(role);
          expect(roleState, `per-role row missing for ${role}`).not.toBeNull();
          expect(roleState?.role).toBe(role);
          expect(roleState?.['degraded-state']).not.toBe('normal');
          expect(roleState?.message).toContain('Cloud fallback: disabled');
          expect(roleState?.message).toMatch(/mode:(reduced|skipped)/);
        }

        // Error telemetry keeps the requested role per stage (no substitution).
        const { runFleetModelCall } = await loadTelemetryModule();
        const runId = crypto.randomUUID();
        for (const role of roles) {
          let threw = false;
          try {
            await runFleetModelCall({
              role,
              prompt: 'ping',
              runId,
              stepId: `flow-both-mini-outage-${role}`,
              resolveOptions: { endpointOverride: DEAD_ENDPOINT },
              databaseUrl: DEFAULT_DATABASE_URL,
            });
          } catch (err) {
            threw = true;
            const telemetry = (err as { telemetry?: { role?: string; status?: string } }).telemetry;
            expect(telemetry?.role).toBe(role);
            expect(telemetry?.status).toBe('error');
          }
          expect(threw, `expected runFleetModelCall to fail closed for ${role}`).toBe(true);
        }

        // Zero cloud requests — real capture, not a stubbed counter.
        assertNoCloudTraffic(capture);

        writeFul007Artifact('FLOW-FULCRUM-BOTH-MINI-OUTAGE-NO-CLOUD.json', {
          flow: 'FLOW-FULCRUM-BOTH-MINI-OUTAGE-NO-CLOUD',
          gate_step: 5,
          runId,
          degradations,
          roleStates: await Promise.all(roles.map((role) => controller.getRoleState(role))),
          captureRows: capture.snapshot(),
          deepseekCount: capture.deepseekCount(),
        });
      } finally {
        capture.restore();
        if (controller) {
          await controller.close({ resetToNormal: true }).catch(() => undefined);
        }
        await cleanupPerRoleRows(roles);
      }
    }
  );

  itLive(
    'AC-2 negative control: fixture re-enables cloud fallback — the disabled assertion no longer holds',
    async () => {
      await seedNormalEscapeState(DEFAULT_DATABASE_URL);
      process.env.HOLO_ALLOW_CLOUD_FALLBACK = '1';
      const roles = ['divergent'];
      let controller: InstanceType<
        Awaited<ReturnType<typeof loadDegraded>>['DegradedModeController']
      > | null = null;
      try {
        const { DegradedModeController } = await loadDegraded();
        controller = new DegradedModeController({
          databaseUrl: DEFAULT_DATABASE_URL,
          pollIntervalMs: 60_000,
          role: 'divergent',
        });
        await controller.init();
        const r = await controller.resolveRole('divergent', {
          endpointOverride: DEAD_ENDPOINT,
          allowEscape: false,
        });
        expect(r.ok).toBe(false);
        if (r.ok) throw new Error('expected degradation');
        expect(r.degradation.cloudFallback).toBe('enabled');
        const roleState = await controller.getRoleState('divergent');
        expect(roleState?.message).toContain('Cloud fallback: enabled');
        writeFul007Artifact('AC-2-negative-control-cloud-enabled.json', {
          degradation: r.degradation,
          roleState,
        });
      } finally {
        delete process.env.HOLO_ALLOW_CLOUD_FALLBACK;
        if (controller) {
          await controller.close({ resetToNormal: true }).catch(() => undefined);
        }
        await cleanupPerRoleRows(roles);
      }
    }
  );
});
