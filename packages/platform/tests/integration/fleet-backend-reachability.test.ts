/**
 * FUL-FIX-020 — Detect a declared model that no node actually serves.
 *
 * Drives the real CLI (`holo fleet:backend-check`) against live oMLX 0.5.7
 * on inference1/inference2 :8003 and the live LiteLLM router /health on
 * 127.0.0.1:4545. Verdicts come from each node's OWN /v1/models and from
 * /health deployment rows — never from the router's /v1/models alias list.
 *
 * Run:
 *   PLATFORM_IT=1 pnpm vitest run --project integration \
 *     packages/platform/tests/integration/fleet-backend-reachability.test.ts
 */
import { spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';

const PLATFORM_IT = process.env.PLATFORM_IT === '1';
const REPO_ROOT = resolve(import.meta.dirname, '../../../..');
const EVIDENCE_DIR = resolve(REPO_ROOT, '.tmp/FUL-FIX-020');
const HOLO_CLI = resolve(REPO_ROOT, 'packages/platform/src/cli/holo.ts');
const BUN_BIN = process.env.BUN_BIN ?? 'bun';
const STRANDED_CONFIG = 'packages/platform/tests/fixtures/fleet/stranded-router.config.yaml';
const UNREACHABLE_CONFIG =
  'packages/platform/tests/fixtures/fleet/unreachable-node-router.config.yaml';
const GHOST_MANIFEST = 'packages/platform/tests/fixtures/fleet/ghost-role-manifest.json';
const LIVE_COMPOSE = 'packages/platform/deploy/compose/router.compose.yaml';
const INFERENCE1_MODELS = 'http://inference1.tail011a51.ts.net:8003/v1/models';
const INFERENCE2_MODELS = 'http://inference2.tail011a51.ts.net:8003/v1/models';

type SpawnResult = { status: number; stdout: string; stderr: string; combined: string };

function requirePlatformIt(): void {
  if (!PLATFORM_IT) {
    throw new Error(
      'PLATFORM_IT=1 required for fleet backend reachability — refusing skip-to-green'
    );
  }
}

function capture(name: string, content: string): void {
  mkdirSync(EVIDENCE_DIR, { recursive: true });
  writeFileSync(resolve(EVIDENCE_DIR, name), content);
}

function emitForVerify(text: string): void {
  process.stdout.write(`\n${text}\n`);
}

function runLocal(
  bin: string,
  args: string[],
  timeoutMs: number,
  env?: NodeJS.ProcessEnv
): SpawnResult {
  const r = spawnSync(bin, args, {
    encoding: 'utf8',
    timeout: timeoutMs,
    cwd: REPO_ROOT,
    env: env ?? process.env,
  });
  const stdout = r.stdout ?? '';
  const stderr = r.stderr ?? '';
  return {
    status: r.status ?? -1,
    stdout,
    stderr,
    combined: `${stdout}\n${stderr}`,
  };
}

function backendCheck(args: string[], timeoutMs = 180_000): SpawnResult {
  return runLocal(BUN_BIN, [HOLO_CLI, 'fleet:backend-check', ...args], timeoutMs);
}

function parseJsonLine(r: SpawnResult): Record<string, unknown> {
  const lines = r.stdout
    .trim()
    .split('\n')
    .filter((line) => line.length > 0);
  for (let i = lines.length - 1; i >= 0; i--) {
    const line = lines[i] ?? '';
    try {
      return JSON.parse(line) as Record<string, unknown>;
    } catch {
      // keep scanning upward for the machine-readable object
    }
  }
  return { __parse_error: r.stdout.slice(-500) };
}

type ModelsPayload = { data?: Array<{ id?: unknown }> };

async function fetchModels(url: string): Promise<{ ok: boolean; ids: string[]; raw: string }> {
  const res = await fetch(url, {
    method: 'GET',
    signal: AbortSignal.timeout(8_000),
    headers: { accept: 'application/json' },
  });
  const raw = await res.text();
  let ids: string[] = [];
  try {
    const payload = JSON.parse(raw) as ModelsPayload;
    ids = Array.isArray(payload.data)
      ? payload.data.flatMap((entry) =>
          typeof entry.id === 'string' && entry.id.length > 0 ? [entry.id] : []
        )
      : [];
  } catch {
    ids = [];
  }
  return { ok: res.ok, ids, raw };
}

beforeAll(() => {
  mkdirSync(EVIDENCE_DIR, { recursive: true });
});

describe('FUL-FIX-020 fleet backend reachability', () => {
  it('AC-1: stranded basename is named per live node and the served pair is not', async () => {
    requirePlatformIt();
    const i1 = await fetchModels(INFERENCE1_MODELS);
    const i2 = await fetchModels(INFERENCE2_MODELS);
    expect(i1.ok, `inference1 :8003/v1/models failed: ${i1.raw}`).toBe(true);
    expect(i2.ok, `inference2 :8003/v1/models failed: ${i2.raw}`).toBe(true);
    expect(i1.ids.length, 'inference1 /v1/models returned an empty data array').toBeGreaterThan(0);
    expect(i2.ids.length, 'inference2 /v1/models returned an empty data array').toBeGreaterThan(0);
    expect(i1.ids).toContain('Qwen3.8-27B-8bit');
    expect(i2.ids).toContain('Qwen3.8-27B-8bit');
    expect(i1.ids).not.toContain('Qwen3.9-999B-NOT-SERVED');
    expect(i2.ids).not.toContain('Qwen3.9-999B-NOT-SERVED');

    const r = backendCheck(['--config', STRANDED_CONFIG, '--json']);
    emitForVerify(r.stdout);
    capture(
      'AC-1-green.txt',
      `exit=${r.status}\n${r.stdout}\n${r.stderr}\ninference1_ids=${i1.ids.join(',')}\ninference2_ids=${i2.ids.join(',')}\n`
    );
    capture(
      'AC-1-seeded-artifact.txt',
      `declared_pairs=4 served_pairs=2 stranded_pairs=2\n${r.stdout}\n`
    );

    expect(r.status).toBe(1);
    expect(r.stdout).toContain('declared_pairs=4 served_pairs=2 stranded_pairs=2');
    expect(r.stdout).toContain('stranded: Qwen3.9-999B-NOT-SERVED@inference1');
    expect(r.stdout).toContain('stranded: Qwen3.9-999B-NOT-SERVED@inference2');
    expect(r.stdout).toContain('served: Qwen3.8-27B-8bit@inference1');
    expect(r.stdout).not.toContain('stranded_pairs=0');
    expect(r.stdout).not.toContain('declared_pairs=0');
    expect(r.stdout).not.toContain('served_pairs=0');
    expect(r.stdout).not.toMatch(/(^|\n)exit=0(\n|$)/);

    const json = parseJsonLine(r);
    expect(json.verdict_source).toBe('per_node_v1_models');
    expect(json.verdict_source).not.toBe('router_v1_models');
    const probes = (json.node_probes ?? []) as Array<{ models?: unknown[]; url?: string }>;
    expect(probes.length).toBeGreaterThanOrEqual(2);
    for (const probe of probes) {
      expect(Array.isArray(probe.models) && probe.models.length > 0, JSON.stringify(probe)).toBe(
        true
      );
      expect(String(probe.url ?? '')).toMatch(/:8003\/v1\/models$/);
      expect(String(probe.url ?? '')).not.toContain(':4545');
    }
  }, 180_000);

  it('AC-2: live compose model_list is the declaration source, probed per node', async () => {
    requirePlatformIt();
    const r = backendCheck(['--json']);
    emitForVerify(r.stdout);
    capture('AC-2-green.txt', `exit=${r.status}\n${r.stdout}\n${r.stderr}\n`);
    capture('AC-2-seeded-artifact.txt', r.stdout);

    expect(r.stdout).toContain(
      'declared_pairs=8 nodes=inference1,inference2 verdict_source=per_node_v1_models'
    );
    expect(r.stdout).toContain(
      'declared_models=Qwen3-Embedding-0.6B-4bit-DWQ,Qwen3.6-35B-A3B-MLX-8bit'
    );
    expect(r.stdout).toContain('declared_rows_naming_Qwen3.6-35B-A3B-MLX-8bit=6');
    expect(r.stdout).toContain(`config_source=${LIVE_COMPOSE}`);
    expect(r.stdout).not.toContain('declared_pairs=0');
    expect(r.stdout).not.toMatch(/declared_models=\s*($|\n)/);
    expect(r.stdout).not.toContain('verdict_source=router_v1_models');
    expect(r.stdout).not.toContain('nodes=inference1 alone');

    const json = parseJsonLine(r);
    const pairs = (json.pairs ?? []) as unknown[];
    expect(pairs.length, 'empty declared-pair table').toBe(8);
    expect(json.verdict_source).toBe('per_node_v1_models');
    expect(json.config_source).toBe(LIVE_COMPOSE);
    const nodes = String(json.nodes ?? '');
    expect(nodes).toContain('inference1');
    expect(nodes).toContain('inference2');
  }, 240_000);

  it('AC-3: ghost role is undeclared from /health rows; live roles match health rows', async () => {
    requirePlatformIt();
    const ghost = backendCheck(['--manifest', GHOST_MANIFEST, '--json'], 180_000);
    emitForVerify(ghost.stdout);
    capture('AC-3-green.txt', `exit=${ghost.status}\n${ghost.stdout}\n${ghost.stderr}\n`);
    capture('AC-3-seeded-artifact.txt', ghost.stdout);

    expect(ghost.status).toBe(1);
    expect(ghost.stdout).toContain(
      'roles_checked=1 undeclared_roles=1 verdict_source=health_endpoint_rows'
    );
    expect(ghost.stdout).toContain(
      'ghost: no deployment row in healthy_endpoints or unhealthy_endpoints for Qwen3.9-999B-NOT-SERVED'
    );
    expect(ghost.stdout).not.toContain('undeclared_roles=0');
    expect(ghost.stdout).not.toContain('roles_checked=0');
    expect(ghost.stdout).not.toContain('verdict_source=models_list');
    expect(ghost.stdout).not.toMatch(/(^|\n)exit=0(\n|$)/);

    const ghostJson = parseJsonLine(ghost);
    expect(ghostJson.verdict_source).toBe('health_endpoint_rows');
    const ghostRoles = (ghostJson.roles ?? []) as Array<{
      role?: string;
      verdict?: string;
      model?: string;
      error?: string;
    }>;
    expect(ghostRoles).toHaveLength(1);
    expect(ghostRoles[0]?.role).toBe('ghost');
    expect(ghostRoles[0]?.verdict).not.toBe('healthy');
    expect(String(ghostRoles[0]?.model ?? '').length).toBeGreaterThan(0);

    const live = backendCheck(['--json'], 180_000);
    emitForVerify(live.stdout);
    capture('AC-3-live-green.txt', `exit=${live.status}\n${live.stdout}\n${live.stderr}\n`);

    expect(live.stdout).toContain('roles_checked=6 verdict_source=health_endpoint_rows');
    expect(live.stdout).toContain('roles=convergent,divergent,embed,judge,rerank,synthesis');
    expect(live.stdout).toContain('health_source=http://127.0.0.1:4545/health');
    expect(live.stdout).not.toContain('roles_checked=0');
    expect(live.stdout).not.toContain('verdict_source=models_list');
    expect(live.stdout).not.toContain('health_source=http://127.0.0.1:4545/v1/models');

    const liveJson = parseJsonLine(live);
    const liveRoles = (liveJson.roles ?? []) as Array<{
      role?: string;
      verdict?: string;
      model?: string;
      error?: string;
    }>;
    expect(liveRoles.length, 'empty per-role table').toBe(6);
    for (const role of liveRoles) {
      expect(String(role.model ?? '').length, JSON.stringify(role)).toBeGreaterThan(0);
      if (role.verdict === 'unhealthy' || role.verdict === 'undeclared') {
        expect(String(role.error ?? '').length, `empty error for ${role.role}`).toBeGreaterThan(0);
      }
    }
  }, 300_000);

  it('AC-4: a dead port is unreachable, not stranded, and does not take down the live pair', () => {
    requirePlatformIt();
    const r = backendCheck(['--config', UNREACHABLE_CONFIG, '--json']);
    emitForVerify(r.stdout);
    capture('AC-4-green.txt', `exit=${r.status}\n${r.stdout}\n${r.stderr}\n`);
    capture('AC-4-seeded-artifact.txt', r.stdout);

    expect(r.status).toBe(1);
    expect(r.stdout).toContain('unreachable_pairs=1 served_pairs=1 stranded_pairs=0');
    expect(r.stdout).toContain('unreachable: Qwen3.8-27B-8bit@inference2:8013');
    expect(r.stdout).toContain('served: Qwen3.8-27B-8bit@inference2:8003');
    expect(r.stdout).not.toContain('unreachable_pairs=0');
    expect(r.stdout).not.toContain('served_pairs=2');
    expect(r.stdout).not.toContain('stranded_pairs=1 for the :8013 row');
    expect(r.stdout).not.toMatch(/(^|\n)exit=0(\n|$)/);

    const json = parseJsonLine(r);
    const pairs = (json.pairs ?? []) as Array<{
      label?: string;
      status?: string;
      error?: string;
      port?: number;
    }>;
    const dead = pairs.find((p) => p.port === 8013 || String(p.label ?? '').includes(':8013'));
    expect(dead, 'missing :8013 pair').toBeTruthy();
    expect(dead?.status).toBe('unreachable');
    expect(
      String(dead?.error ?? '').length,
      'empty error string on unreachable row'
    ).toBeGreaterThan(0);
    expect(dead?.status).not.toBe('stranded');
    expect(dead?.status).not.toBe('served');
  }, 180_000);

  it('AC-5: unset PLATFORM_IT refuses skip-to-green instead of skipping', () => {
    requirePlatformIt();
    if (process.env.FUL_FIX_020_AC5_CHILD === '1') {
      throw new Error('PLATFORM_IT=1 required — refusing skip-to-green');
    }
    const r = runLocal(
      'env',
      [
        '-u',
        'PLATFORM_IT',
        'FUL_FIX_020_AC5_CHILD=1',
        'pnpm',
        'vitest',
        'run',
        '--project',
        'integration',
        'packages/platform/tests/integration/fleet-backend-reachability.test.ts',
      ],
      120_000
    );
    emitForVerify(r.combined);
    capture('AC-5-green.txt', `exit=${r.status}\n${r.combined}\n`);
    capture('AC-5-seeded-artifact.txt', r.combined);

    expect(r.status).toBe(1);
    expect(r.combined).toContain('refusing skip-to-green');
    expect(r.combined).toContain('PLATFORM_IT=1 required');
    const summaryLines = r.combined
      .split('\n')
      .filter((line) => /^\s*(Test Files|Tests|Start at|Duration)\b/.test(line));
    const summary = summaryLines.join('\n');
    expect(summary.toLowerCase(), summary).not.toContain('skipped');
    expect(r.combined).not.toContain('Tests 5 skipped (5)');
    expect(r.combined).not.toMatch(/\btests\s+5 skipped \(5\)/i);
  }, 180_000);
});
