/**
 * FUL-FIX-021 — Arbitrate the :8003 model-dir bind so the provisioned Fulcrum
 * substrate survives a normal fleet start.
 *
 * Real surfaces only:
 *   packages/platform/deploy/fleet/omlx-bind.sh
 *   ~/start-omlx-node.sh on each mini (operator launcher)
 *   bun packages/platform/src/cli/holo.ts fleet:bind-check --json
 *   GET http://inference{1,2}.tail011a51.ts.net:8003/v1/models
 *   ssh inferenceN 'ls -1 "$HOME/models/fulcrum"'
 *
 * NEVER take a verdict from the LiteLLM router /v1/models alias list.
 * NEVER stop oMLX on inference1 (surviving node). NEVER touch Wi-Fi/Tailscale.
 * NEVER derive AC-2 expectedExit from live extra-id counts.
 *
 * Run:
 *   PLATFORM_IT=1 pnpm vitest run --project integration \
 *     packages/platform/tests/integration/fleet-bind-arbitration.test.ts
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';

const PLATFORM_IT = process.env.PLATFORM_IT === '1';
const REPO_ROOT = resolve(import.meta.dirname, '../../../..');
const EVIDENCE_DIR = resolve(REPO_ROOT, '.tmp/FUL-FIX-021');
const BUN_BIN = process.env.BUN_BIN ?? 'bun';
const BIND_SH = resolve(REPO_ROOT, 'packages/platform/deploy/fleet/omlx-bind.sh');
const PROVISION_SH = resolve(
  REPO_ROOT,
  'packages/platform/deploy/fleet/provision-fulcrum-roles.sh'
);
const HOLO_CLI = resolve(REPO_ROOT, 'packages/platform/src/cli/holo.ts');

const INFERENCE1_MODELS = 'http://inference1.tail011a51.ts.net:8003/v1/models';
const INFERENCE2_MODELS = 'http://inference2.tail011a51.ts.net:8003/v1/models';

/**
 * Both minis log in as user inference1 (DEVICES.md). inference2 Tailscale $HOME
 * is /Users/inference1 — /Users/inference2 does not exist on that mini.
 */
const SERVICE_HOME = {
  inference1: '/Users/inference1',
  inference2: '/Users/inference1',
} as const;

const INFERENCE2_POINTER_FILE = '/Users/inference1/models/.omlx-model-dir';
const INFERENCE2_FULCRUM_DIR = '/Users/inference1/models/fulcrum';
const INFERENCE1_MODELS_ROOT = '/Users/inference1/models';

const FULCRUM_IDS = [
  'Muse-Glimmer-30B-4bit',
  'Qwen3-Embedding-0.6B-4bit-DWQ',
  'Qwen3.8-27B-8bit',
] as const;

const FULCRUM_SERVED_JSON =
  '"served":["Muse-Glimmer-30B-4bit","Qwen3-Embedding-0.6B-4bit-DWQ","Qwen3.8-27B-8bit"]';

const I1_FORBIDDEN_DRIFT_IDS = ['Qwen3.5-9B-MLX-4bit', 'Qwen3.8-27B-MLX-8bit'] as const;

type SpawnResult = { status: number; stdout: string; stderr: string; combined: string };
type ModelsProbe = { ok: boolean; status: number; ids: string[]; raw: string };
type BindNodeJson = {
  node?: unknown;
  served?: unknown;
  bind_entries?: unknown;
  served_ids?: unknown;
  drift?: unknown;
};

function requirePlatformIt(): void {
  if (!PLATFORM_IT) {
    throw new Error('PLATFORM_IT=1 required for fleet bind arbitration — refusing skip-to-green');
  }
}

function capture(name: string, content: string): void {
  mkdirSync(EVIDENCE_DIR, { recursive: true });
  writeFileSync(resolve(EVIDENCE_DIR, name), content);
}

function emitForVerify(text: string): void {
  process.stdout.write(`\n${text}\n`);
}

function linesOf(text: string): string[] {
  return text.split(/\r?\n/);
}

function kv(text: string, key: string): string | null {
  const prefix = `${key}=`;
  const line = linesOf(text).find((entry) => entry.startsWith(prefix));
  return line ? line.slice(prefix.length) : null;
}

function runLocal(bin: string, args: string[], timeoutMs: number): SpawnResult {
  const r = spawnSync(bin, args, {
    encoding: 'utf8',
    timeout: timeoutMs,
    cwd: REPO_ROOT,
    env: process.env,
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

function runRemote(node: string, remote: string, timeoutMs = 60_000): SpawnResult {
  return runLocal(
    'ssh',
    ['-o', 'BatchMode=yes', '-o', 'ConnectTimeout=10', node, remote],
    timeoutMs
  );
}

function bindSh(args: string[], timeoutMs = 180_000): SpawnResult {
  return runLocal('bash', [BIND_SH, ...args], timeoutMs);
}

function bindCheck(args: string[], timeoutMs = 120_000): SpawnResult {
  return runLocal(BUN_BIN, [HOLO_CLI, 'fleet:bind-check', ...args], timeoutMs);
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

function provision(node: string): SpawnResult {
  return runLocal('bash', [PROVISION_SH, '--node', node], 600_000);
}

async function fetchModels(url: string): Promise<ModelsProbe> {
  try {
    const res = await fetch(url, {
      method: 'GET',
      signal: AbortSignal.timeout(8_000),
      headers: { accept: 'application/json' },
    });
    const raw = await res.text();
    let ids: string[] = [];
    try {
      const payload = JSON.parse(raw) as { data?: Array<{ id?: unknown }> };
      ids = Array.isArray(payload.data)
        ? payload.data.flatMap((entry) =>
            typeof entry.id === 'string' && entry.id.length > 0 ? [entry.id] : []
          )
        : [];
    } catch {
      ids = [];
    }
    ids.sort((a, b) => a.localeCompare(b));
    return { ok: res.ok, status: res.status, ids, raw };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return { ok: false, status: 0, ids: [], raw: msg };
  }
}

async function waitUntilReachable(url: string, budgetMs: number, everyMs = 2000): Promise<boolean> {
  const deadline = Date.now() + budgetMs;
  while (Date.now() < deadline) {
    const probe = await fetchModels(url);
    if (probe.ok) return true;
    await new Promise((r) => setTimeout(r, everyMs));
  }
  return false;
}

async function waitUntilDown(url: string, budgetMs: number, everyMs = 2000): Promise<boolean> {
  const deadline = Date.now() + budgetMs;
  while (Date.now() < deadline) {
    const probe = await fetchModels(url);
    if (!probe.ok) return true;
    await new Promise((r) => setTimeout(r, everyMs));
  }
  return false;
}

function listFulcrum(node: string): string[] {
  const r = runRemote(node, 'ls -1 "$HOME/models/fulcrum"');
  if (r.status !== 0) return [];
  return r.stdout
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0)
    .sort((a, b) => a.localeCompare(b));
}

function portPids(node: string): string[] {
  const r = runRemote(node, 'lsof -ti :8003 || true');
  return r.stdout
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => /^\d+$/.test(line))
    .sort();
}

function stopOmlx(node: string): SpawnResult {
  return runRemote(
    node,
    'pkill -x omlx-server 2>/dev/null || true; pkill -f "omlx serve" 2>/dev/null || true; ' +
      'for i in $(seq 1 15); do lsof -ti :8003 >/dev/null 2>&1 || break; sleep 1; done; ' +
      'if lsof -ti :8003 >/dev/null 2>&1; then lsof -ti :8003 | xargs kill -9 2>/dev/null || true; sleep 2; fi; true'
  );
}

function restoreInference2(): SpawnResult {
  if (existsSync(BIND_SH)) {
    return bindSh(['restore', '--node', 'inference2'], 300_000);
  }
  return provision('inference2');
}

function readPointer(node: string): { present: boolean; file: string; value: string } {
  const file = `${SERVICE_HOME[node as keyof typeof SERVICE_HOME]}/models/.omlx-model-dir`;
  const r = runRemote(
    node,
    'if [ -s "$HOME/models/.omlx-model-dir" ]; then echo PRESENT; cat "$HOME/models/.omlx-model-dir"; else echo ABSENT; fi'
  );
  const out = r.stdout.trim();
  if (out.startsWith('PRESENT')) {
    const value = out.split(/\r?\n/).slice(1).join('').trim();
    return { present: value.length > 0, file, value };
  }
  return { present: false, file, value: '' };
}

function printModelDir(node: string): SpawnResult {
  return runRemote(node, 'bash "$HOME/start-omlx-node.sh" --print-model-dir', 30_000);
}

function startOperator(node: string): SpawnResult {
  return runRemote(node, 'bash "$HOME/start-omlx-node.sh"', 180_000);
}

function setEqual(a: readonly string[], b: readonly string[]): boolean {
  if (a.length !== b.length) return false;
  const sa = [...a].sort();
  const sb = [...b].sort();
  return sa.every((v, i) => v === sb[i]);
}

function deltaCount(a: readonly string[], b: readonly string[]): number {
  const sa = new Set(a);
  const sb = new Set(b);
  let n = 0;
  for (const id of sa) if (!sb.has(id)) n += 1;
  for (const id of sb) if (!sa.has(id)) n += 1;
  return n;
}

beforeAll(() => {
  mkdirSync(EVIDENCE_DIR, { recursive: true });
});

describe('FUL-FIX-021 fleet bind arbitration', () => {
  it('AC-1: operator fleet start on inference2 keeps the Fulcrum bind', async () => {
    requirePlatformIt();
    const surviving = await fetchModels(INFERENCE1_MODELS);
    expect(
      surviving.ok && surviving.status === 200,
      `abort: inference1 :8003/v1/models is not 200 (${surviving.status}) ${surviving.raw}`
    ).toBe(true);

    let stopped = false;
    let passed = false;
    let restoreFailure: string | null = null;
    try {
      const beforePointer = readPointer('inference2');
      const beforePrint = printModelDir('inference2');
      const seed = bindSh(['seed', '--node', 'inference2'], 60_000);
      emitForVerify(seed.combined);
      if (seed.status !== 0) {
        capture(
          'AC-1-red-against-start.txt',
          [
            `seed_exit=${seed.status}`,
            `pointer_file=${beforePointer.file}`,
            `pointer_value=${beforePointer.value}`,
            beforePrint.combined,
            seed.combined,
          ].join('\n')
        );
      }
      expect(seed.status, `omlx-bind.sh seed failed:\n${seed.combined}`).toBe(0);

      const pointer = readPointer('inference2');
      const stop = stopOmlx('inference2');
      expect(stop.status, `stop inference2 failed:\n${stop.combined}`).toBe(0);
      stopped = true;
      const down = await waitUntilDown(INFERENCE2_MODELS, 30_000);
      expect(down, 'inference2 :8003 still listening after stop').toBe(true);

      const start = startOperator('inference2');
      emitForVerify(start.combined);
      expect(start.status, `start-omlx-node.sh failed:\n${start.combined}`).toBe(0);
      const up = await waitUntilReachable(INFERENCE2_MODELS, 180_000);
      expect(up, 'nothing listening on inference2 :8003 after operator restart').toBe(true);

      const printed = printModelDir('inference2');
      const served = await fetchModels(INFERENCE2_MODELS);
      const stillSurviving = await fetchModels(INFERENCE1_MODELS);
      const servedCsv = served.ids.join(',');
      const modelDirUsed =
        kv(printed.stdout, 'model_dir_used') ?? kv(start.stdout, 'model_dir_used') ?? '';
      const report = [
        `pointer_file=${pointer.file}`,
        `pointer_value=${pointer.value}`,
        `launcher=~/start-omlx-node.sh model_dir_used=${modelDirUsed}`,
        `served_ids=${served.ids.length}`,
        `served=${servedCsv}`,
        `inference1_reachable=${stillSurviving.ok && stillSurviving.status === 200}`,
        printed.stdout.trim(),
        start.stdout.trim(),
      ].join('\n');
      emitForVerify(report);
      capture('AC-1-green.txt', report);
      capture('AC-1-seeded-artifact.txt', report);

      const reportLines = linesOf(report);
      expect(reportLines).toContain(`pointer_file=${INFERENCE2_POINTER_FILE}`);
      expect(reportLines).toContain(`pointer_value=${INFERENCE2_FULCRUM_DIR}`);
      expect(reportLines).toContain(
        `launcher=~/start-omlx-node.sh model_dir_used=${INFERENCE2_FULCRUM_DIR}`
      );
      expect(reportLines).toContain('served_ids=3');
      expect(reportLines).toContain(`served=${FULCRUM_IDS.join(',')}`);
      expect(reportLines).toContain('inference1_reachable=true');
      expect(reportLines).not.toContain('served_ids=5');
      expect(reportLines).not.toContain('model_dir_used=/Users/inference1/models');
      expect(reportLines.some((line) => /^pointer_value=\s*$/.test(line))).toBe(false);
      expect(reportLines).not.toContain('served_ids=0');
      expect(served.ok, 'nothing listening on :8003 after the restart completes').toBe(true);
      expect(served.ids).toEqual([...FULCRUM_IDS]);
      passed = true;
    } finally {
      if (!passed && stopped) {
        const restore = restoreInference2();
        const back = await waitUntilReachable(INFERENCE2_MODELS, 180_000);
        if (!back) {
          restoreFailure = `RESTORE FAILED: inference2 :8003 down after AC-1\n${restore.combined}`;
        }
      }
    }
    if (restoreFailure) throw new Error(restoreFailure);
  }, 600_000);

  it('AC-2: holo fleet:bind-check reports live equal-bind on both minis', async () => {
    requirePlatformIt();
    const i1 = await fetchModels(INFERENCE1_MODELS);
    const i2 = await fetchModels(INFERENCE2_MODELS);
    expect(i1.ok && i1.ids.length > 0, `inference1 GET failed: ${i1.raw}`).toBe(true);
    expect(i2.ok && i2.ids.length > 0, `inference2 GET failed: ${i2.raw}`).toBe(true);
    const bind1 = listFulcrum('inference1');
    const bind2 = listFulcrum('inference2');
    expect(bind1.length, 'bind_entries=0 on inference1').toBeGreaterThan(0);
    expect(bind2.length, 'bind_entries=0 on inference2').toBeGreaterThan(0);

    const extra1 = i1.ids.filter((id) => !bind1.includes(id)).sort((a, b) => a.localeCompare(b));
    const extra2 = i2.ids.filter((id) => !bind2.includes(id)).sort((a, b) => a.localeCompare(b));
    const live = [
      `independent_get inference1 served=${i1.ids.join(',')} bind=${bind1.join(',')} drift=${extra1.length}`,
      `independent_get inference2 served=${i2.ids.join(',')} bind=${bind2.join(',')} drift=${extra2.length}`,
      'operator_surface=bun packages/platform/src/cli/holo.ts fleet:bind-check --json',
    ].join('\n');

    const r = bindCheck(['--json']);
    const report = `exit=${r.status}\n${r.stdout}\n${r.stderr}\n${live}\n`;
    emitForVerify(report);
    if (
      r.status !== 0 ||
      !r.stdout.includes('node=inference1 bind_entries=3 served_ids=3 drift=0')
    ) {
      capture('AC-2-red-against-start.txt', report);
    }
    capture('AC-2-green.txt', report);
    capture('AC-2-seeded-artifact.txt', r.stdout);

    const outLines = linesOf(r.stdout);
    expect(outLines).toContain('node=inference1 bind_entries=3 served_ids=3 drift=0');
    expect(outLines).toContain('node=inference2 bind_entries=3 served_ids=3 drift=0');
    expect(r.stdout).toContain(FULCRUM_SERVED_JSON);
    expect(r.stdout).toContain('"command":"holo fleet:bind-check"');
    expect(r.status).toBe(0);
    expect(outLines).toContain('exit=0');
    expect(report).toContain('exit=0');

    const parsed = parseJsonLine(r);
    expect(parsed.command).toBe('holo fleet:bind-check');
    const nodes = Array.isArray(parsed.nodes) ? parsed.nodes : [];
    expect(nodes, 'empty drift table with none of the two nodes listed').toHaveLength(2);
    for (const node of nodes) {
      const rec = node as BindNodeJson;
      expect(rec.bind_entries).toBe(3);
      expect(rec.served_ids).toBe(3);
      expect(rec.drift).toBe(0);
      expect(rec.served).toEqual([...FULCRUM_IDS]);
    }
    const nodeNames = nodes.map((node) => (node as BindNodeJson).node);
    expect(nodeNames).toEqual(['inference1', 'inference2']);

    expect(outLines).not.toContain('node=inference1 bind_entries=3 served_ids=5 drift=2');
    for (const id of I1_FORBIDDEN_DRIFT_IDS) {
      expect(outLines).not.toContain(`drift_id: ${id}@inference1`);
    }
    expect(r.stdout).not.toContain('served_ids=0');
    expect(r.stdout).not.toContain('bind_entries=0');
    expect(outLines).not.toContain('exit=1');
    expect(r.status).not.toBe(1);
    expect(r.stdout).not.toContain('unknown command');
    expect(outLines.some((line) => line.startsWith('node=inference1 '))).toBe(true);
    expect(outLines.some((line) => line.startsWith('node=inference2 '))).toBe(true);
    expect(i1.ids).toEqual([...FULCRUM_IDS]);
    expect(i2.ids).toEqual([...FULCRUM_IDS]);
    expect(bind1).toEqual([...FULCRUM_IDS]);
    expect(bind2).toEqual([...FULCRUM_IDS]);
  }, 180_000);

  it('AC-3: print-model-dir on inference1 is inert without a pointer', async () => {
    requirePlatformIt();
    const seed = bindSh(['install-launcher', '--node', 'inference1'], 60_000);
    const rmPointer = runRemote('inference1', 'rm -f "$HOME/models/.omlx-model-dir"');
    expect(rmPointer.status).toBe(0);

    const before = portPids('inference1');
    expect(before.length, 'inference1 :8003 has no pid before dry run').toBeGreaterThan(0);
    const printed = printModelDir('inference1');
    const after = portPids('inference1');
    const served = await fetchModels(INFERENCE1_MODELS);
    const pidsChanged = setEqual(before, after) ? 0 : 1;
    const report = [
      printed.stdout.trim(),
      `pointer_present=false`,
      `model_dir_resolved=${INFERENCE1_MODELS_ROOT}`,
      `pids_changed=${pidsChanged}`,
      `exit=${printed.status}`,
      `served_ids=${served.ids.length}`,
      seed.combined,
    ].join('\n');
    emitForVerify(report);
    if (seed.status !== 0 || printed.status !== 0) {
      capture('AC-3-red-against-start.txt', report);
    }
    capture('AC-3-green.txt', report);
    capture('AC-3-seeded-artifact.txt', report);

    expect(seed.status, `install-launcher inference1 failed:\n${seed.combined}`).toBe(0);
    const reportLines = linesOf(report);
    const printedLines = linesOf(printed.stdout);
    expect(printedLines).toContain('pointer_present=false');
    expect(printedLines).toContain(`model_dir_resolved=${INFERENCE1_MODELS_ROOT}`);
    expect(reportLines).toContain('pids_changed=0');
    expect(printed.status).toBe(0);
    expect(printedLines.some((line) => /^model_dir_resolved=\s*$/.test(line))).toBe(false);
    expect(reportLines).not.toContain('pids_changed=1');
    expect(printedLines).not.toContain(`model_dir_resolved=${INFERENCE2_FULCRUM_DIR}`);
    expect(served.ids.length, 'served_ids=0 after the dry run').toBeGreaterThan(0);
    expect(pidsChanged).toBe(0);
  }, 180_000);

  it('AC-4: omlx-bind.sh restore returns inference2 to the pre-degrade Fulcrum set', async () => {
    requirePlatformIt();
    const survivingBefore = await fetchModels(INFERENCE1_MODELS);
    expect(
      survivingBefore.ok && survivingBefore.status === 200,
      `abort: inference1 :8003/v1/models is not 200 (${survivingBefore.status})`
    ).toBe(true);

    const seed = bindSh(['seed', '--node', 'inference2'], 60_000);
    expect(seed.status, `omlx-bind.sh seed failed:\n${seed.combined}`).toBe(0);

    const pre = await fetchModels(INFERENCE2_MODELS);
    expect(pre.ok && pre.ids.length > 0, `inference2 pre-degrade GET failed: ${pre.raw}`).toBe(
      true
    );
    if (!existsSync(BIND_SH)) {
      capture(
        'AC-4-red-against-start.txt',
        'restore_helper missing: packages/platform/deploy/fleet/omlx-bind.sh\n'
      );
    }
    expect(
      existsSync(BIND_SH),
      'restore helper packages/platform/deploy/fleet/omlx-bind.sh missing'
    ).toBe(true);

    let stopped = false;
    let passed = false;
    let restoreFailure: string | null = null;
    try {
      const stop = stopOmlx('inference2');
      expect(stop.status, `stop inference2 failed:\n${stop.combined}`).toBe(0);
      stopped = true;
      const down = await waitUntilDown(INFERENCE2_MODELS, 30_000);
      expect(down, 'inference2 :8003 still listening after degrade').toBe(true);

      const restore = bindSh(['restore', '--node', 'inference2'], 300_000);
      emitForVerify(restore.combined);
      if (restore.status !== 0) {
        capture('AC-4-red-against-start.txt', restore.combined);
      }
      expect(restore.status, `omlx-bind.sh restore failed:\n${restore.combined}`).toBe(0);
      const up = await waitUntilReachable(INFERENCE2_MODELS, 180_000);
      expect(up, 'inference2 :8003 did not return after restore').toBe(true);

      const post = await fetchModels(INFERENCE2_MODELS);
      const survivingAfter = await fetchModels(INFERENCE1_MODELS);
      const printed = printModelDir('inference2');
      const modelDir =
        kv(restore.stdout, 'post_restore_model_dir') ??
        kv(printed.stdout, 'model_dir_resolved') ??
        '';
      const delta = deltaCount(pre.ids, post.ids);
      const report = [
        `restore_helper=packages/platform/deploy/fleet/omlx-bind.sh`,
        `pre_degrade_served_ids=${pre.ids.length} post_restore_served_ids=${post.ids.length}`,
        `post_restore_model_dir=${modelDir}`,
        `served_set_delta=${delta}`,
        `inference1_reachable=${survivingBefore.ok && survivingAfter.ok}`,
        `pre_ids=${pre.ids.join(',')}`,
        `post_ids=${post.ids.join(',')}`,
        restore.stdout.trim(),
        printed.stdout.trim(),
      ].join('\n');
      emitForVerify(report);
      capture('AC-4-green.txt', report);
      capture('AC-4-seeded-artifact.txt', report);

      const reportLines = linesOf(report);
      expect(reportLines).toContain('restore_helper=packages/platform/deploy/fleet/omlx-bind.sh');
      expect(reportLines).toContain(
        `pre_degrade_served_ids=${pre.ids.length} post_restore_served_ids=${post.ids.length}`
      );
      expect(report).toContain('pre_degrade_served_ids=3 post_restore_served_ids=3');
      expect(reportLines).toContain(`post_restore_model_dir=${INFERENCE2_FULCRUM_DIR}`);
      expect(reportLines).toContain('served_set_delta=0');
      expect(survivingBefore.ok && survivingAfter.ok).toBe(true);
      expect(reportLines).not.toContain('post_restore_model_dir=/Users/inference1/models');
      expect(reportLines).not.toContain('served_set_delta=2');
      expect(reportLines).not.toContain('post_restore_served_ids=0');
      expect(post.ids.length).toBeGreaterThan(0);
      expect(delta).toBe(0);
      passed = true;
    } finally {
      if (!passed && stopped) {
        const restore = restoreInference2();
        const back = await waitUntilReachable(INFERENCE2_MODELS, 180_000);
        if (!back) {
          restoreFailure = `RESTORE FAILED: inference2 :8003 down after AC-4\n${restore.combined}`;
        }
      }
    }
    if (restoreFailure) throw new Error(restoreFailure);
  }, 600_000);
});
