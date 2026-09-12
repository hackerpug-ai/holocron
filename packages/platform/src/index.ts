/**
 * Mastra composition root — the sole backend process (AP-1 / C-2).
 *
 * Boots exactly ONE `new Mastra({...})` against @mastra/pg PostgresStore,
 * starts the Postgres-backed queue (pg-boss preferred), and serves Hono
 * HTTP/SSE on :4111 (PORT / HOLO_PORT override).
 *
 * Usage:
 *   bun run packages/platform/src/index.ts
 *   bun packages/platform/src/cli/holo.ts service:up
 */

// Must remain the first service dependency: ESM dependencies such as Mastra,
// queue, and HTTP configuration may capture environment values at evaluation.
import './config/bootstrap-secrets.ts';

import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Mastra } from '@mastra/core/mastra';
import { serve } from 'bun';
import { assimilateRepoWorkflow } from './assimilate/workflow.ts';
import { applyConsolidatedSecretsToEnv } from './config/secrets.ts';
import { serviceQueue } from './http/health.ts';
import { createHonoApp } from './http/hono-app.ts';
import { initOriginRequestLog } from './http/origin-request-log.ts';
import { createObservability, createStorage, DATABASE_URL } from './mastra.ts';
import { startExportHealthProbe, stopExportHealthProbe } from './observability/export-health.ts';
import { setResearchMastra } from './research/research-mastra.ts';
import { researchBreadthWorkflow } from './research/workflow/research-breadth.ts';
import { researchDepthWorkflow } from './research/workflow/research-depth.ts';
import { toolsAsRecord } from './tools/registry.ts';

export const DEFAULT_PORT = 4111;

/**
 * PostgresStore may surface async init failures (ECONNREFUSED, missing role)
 * without rejecting createStorage() itself. Keep the process alive so /health
 * can still report db.ready:false (AC-2 negative control).
 */
process.on('unhandledRejection', (reason) => {
  const msg = reason instanceof Error ? reason.message : String(reason);
  if (
    msg.includes('ECONNREFUSED') ||
    msg.includes('MASTRA_STORAGE') ||
    msg.includes('does not exist') ||
    msg.includes('connect')
  ) {
    console.error('[mastra-service] storage/async error (server stays up for /health):', msg);
    return;
  }
  console.error('[mastra-service] Unhandled rejection:', msg);
});

export type ServiceHandle = {
  mastra: Mastra;
  port: number;
  server: ReturnType<typeof serve>;
  stop: () => Promise<void>;
};

export function resolvePort(env: NodeJS.ProcessEnv = process.env): number {
  const raw = env.PORT ?? env.HOLO_PORT;
  if (raw === undefined || raw === '') return DEFAULT_PORT;
  const n = Number(raw);
  if (!Number.isFinite(n) || n <= 0 || n > 65535) {
    throw new Error(`Invalid PORT/HOLO_PORT: ${raw}`);
  }
  return n;
}

/**
 * Create the single Mastra instance for this process.
 * Tools come from the shared registry (S31-05); agents/workflows land in later
 * sprint tasks. Storage + observability share one durable root with /health.
 */
export function createMastra(): Mastra {
  const storage = createStorage();
  const observability = createObservability();
  const mastra = new Mastra({
    storage,
    observability,
    agents: {},
    workflows: {
      assimilateRepo: assimilateRepoWorkflow,
      researchDepth: researchDepthWorkflow,
      researchBreadth: researchBreadthWorkflow,
    },
    tools: toolsAsRecord(),
  });
  setResearchMastra(mastra);
  return mastra;
}

/**
 * Boot Mastra + Hono. Prints the AC-required Starting/Listening lines.
 */
export async function startService(options?: {
  port?: number;
  /** Network interface for native-simulator and tailnet callers. */
  hostname?: string;
  /** When true (default), log Starting/Listening lines to stdout. */
  log?: boolean;
}): Promise<ServiceHandle> {
  // RH-1: launchd injects only DATABASE_URL/PORT/FLEET_URL/HOLO_ROOT — not
  // HOLO_KEY_* / MASTRA_API_KEY / FLEET_KEY. Overlay missing keys from
  // consolidated secrets (env wins) BEFORE scoped-key middleware reads env.
  // Never write secret values into 0644 LaunchAgent plists.
  applyConsolidatedSecretsToEnv();

  const port = options?.port ?? resolvePort();
  const hostname = options?.hostname ?? process.env.HOLO_BIND_HOST ?? '0.0.0.0';
  const log = options?.log !== false;

  if (log) {
    console.log(`Starting Mastra service on :${port}`);
  }

  // Postgres-backed queue (pg-boss preferred) — await the single backend start
  // so /health is honest and stop() owns the same instance it must shut down.
  await serviceQueue.start();

  const mastra = createMastra();
  const app = createHonoApp();

  // PLATFORM-REQLOG: run-scope the calibration-gated article request channel
  // (no-op unless HOLO_ORIGIN_REQUEST_LOG enables it). Each gated origin run
  // starts with a fresh log file so verifiers window their reads cleanly.
  const requestLog = initOriginRequestLog();
  if (requestLog && log) {
    console.log(`  origin request log: ${requestLog.path}`);
  }

  // Touch mastra so the instance is retained and storage is the active store.
  // listAgents() is a real 1.x API (not a stub); empty registry is expected here.
  void mastra.listAgents();

  const server = serve({
    port,
    hostname,
    fetch: app.fetch,
    // /health + MCP tools (findRecommendations/Jina) can exceed default 10s idle.
    idleTimeout: 120,
  });

  if (log) {
    console.log(`Listening on :${port}`);
    console.log(`  health:  http://127.0.0.1:${port}/health`);
    console.log(`  storage: PostgresStore → ${DATABASE_URL}`);
    console.log(`  queue:   backend=${serviceQueue.getBackend()} (Postgres leased queue)`);
    console.log(
      `  mastra:  single composition root (44 shared-registry tools; agents/workflows later)`
    );
  }

  // OBS C2: periodic end-to-end export probe keeps /observability/export-health
  // state fresh even when nothing is exporting. Unref'd timer; disabled when
  // HOLO_EXPORT_HEALTH_PROBE_MS <= 0.
  startExportHealthProbe();

  const stop = async () => {
    stopExportHealthProbe();
    server.stop(true);
    const results = await Promise.allSettled([serviceQueue.stop(), mastra.shutdown()]);
    const failure = results.find(
      (result): result is PromiseRejectedResult => result.status === 'rejected'
    );
    if (failure) throw failure.reason;
  };

  return { mastra, port, server, stop };
}

// Composition-root entry: `bun run packages/platform/src/index.ts`
const argvEntry = process.argv[1];
const isMain =
  argvEntry !== undefined &&
  (resolve(argvEntry) === fileURLToPath(import.meta.url) ||
    argvEntry.endsWith('/packages/platform/src/index.ts') ||
    argvEntry.endsWith('packages/platform/src/index.ts') ||
    argvEntry.endsWith('/index.ts'));

if (isMain) {
  startService().catch((err) => {
    console.error(err instanceof Error ? err.message : String(err));
    process.exit(1);
  });
}
