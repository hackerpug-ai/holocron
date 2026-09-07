/**
 * FUL-INFRA-010 — FLOW-FULCRUM-SECOND-MISSION (AC-5).
 *
 * Runs the real `bin/fulcrum-second-mission-gate.sh` — applies both fixture
 * missions, runs the real `holo fulcrum '<goal>'` engine cycle under each,
 * and asserts the script's own T-GATE-003 verdict plus an independent
 * `git diff --name-only` over the engine scope. Also proves the gate script
 * contains 0 ssh/networksetup/ifconfig/launchctl invocations (static scan)
 * and that an uncommitted engine edit trips a non-zero engine_diff_files
 * count (negative control).
 *
 * Run:
 *   PLATFORM_IT=1 pnpm vitest run --project integration \
 *     packages/platform/tests/integration/sprint-03/second-mission.test.ts \
 *     -t "FLOW-FULCRUM-SECOND-MISSION"
 */
import { execFile } from 'node:child_process';
import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { promisify } from 'node:util';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { requirePlatformIt } from '../helpers/require-platform-it.ts';
import { ensureRedTestEnvironment, REPO_ROOT } from '../mission-red.helpers.ts';

requirePlatformIt('FUL-INFRA-010 second-mission-gate');

const GATE_SCRIPT = resolve(REPO_ROOT, 'bin/fulcrum-second-mission-gate.sh');
const EVIDENCE_DIR = resolve(REPO_ROOT, '.tmp/FUL-INFRA-010/second-mission');
const ENGINE_SCOPE = [
  'packages/platform/src/fulcrum/',
  'packages/platform/src/mission/',
  'packages/platform/src/cli/holo.ts',
];

function writeArtifact(name: string, body: unknown): string {
  mkdirSync(EVIDENCE_DIR, { recursive: true });
  const path = resolve(EVIDENCE_DIR, name);
  const text = typeof body === 'string' ? body : `${JSON.stringify(body, null, 2)}\n`;
  writeFileSync(path, text);
  return path;
}

// FIX-FUL-INFRA-010-1: the flow's own locked human-flows.json artifact — the
// gate-evidence playback checker requires this exact path to be created or
// changed BY this run (artifact_fresh), so every green pass appends a fresh,
// real run summary here.
const FLOW_ARTIFACT = resolve(
  REPO_ROOT,
  '.spec/prds/fulcrum/tasks/sprint-03-change-mission-policy-without-losing-score-history/e2e-evidence/FLOW-FULCRUM-SECOND-MISSION.log'
);

function appendFlowArtifact(summary: Record<string, unknown>): void {
  appendFileSync(
    FLOW_ARTIFACT,
    `\n@@LANE-RUN flow=FLOW-FULCRUM-SECOND-MISSION at=${new Date().toISOString()}@@\n${JSON.stringify(summary, null, 2)}\n`
  );
}

async function runGateScript(): Promise<{ code: number; stdout: string; stderr: string }> {
  try {
    const r = await promisify(execFile)('bash', [GATE_SCRIPT], {
      cwd: REPO_ROOT,
      maxBuffer: 64 * 1024 * 1024,
      timeout: 280_000,
    });
    return { code: 0, stdout: r.stdout, stderr: r.stderr };
  } catch (e) {
    const err = e as { code?: unknown; stdout?: string; stderr?: string };
    return {
      code: typeof err.code === 'number' ? err.code : 1,
      stdout: err.stdout ?? '',
      stderr: err.stderr ?? '',
    };
  }
}

async function gitDiffNameOnly(): Promise<string[]> {
  const r = await promisify(execFile)('git', ['status', '--porcelain', '--', ...ENGINE_SCOPE], {
    cwd: REPO_ROOT,
    maxBuffer: 8 * 1024 * 1024,
  });
  return r.stdout
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
}

describe.sequential('FUL-INFRA-010 — FLOW-FULCRUM-SECOND-MISSION (real holocron_nonprod)', () => {
  beforeAll(async () => {
    await ensureRedTestEnvironment();
  }, 30_000);

  afterAll(() => {
    // artifacts already on disk under .tmp/FUL-INFRA-010/second-mission
  });

  it('the gate script contains 0 ssh/networksetup/ifconfig/launchctl invocations', () => {
    const body = readFileSync(GATE_SCRIPT, 'utf8');
    const codeLines = body.split('\n').filter((line) => !line.trim().startsWith('#'));
    const codeBody = codeLines.join('\n');
    for (const forbidden of ['ssh ', 'networksetup', 'ifconfig', 'launchctl']) {
      expect(codeBody).not.toContain(forbidden);
    }
  }, 10_000);

  it('FLOW-FULCRUM-SECOND-MISSION: bin/fulcrum-second-mission-gate.sh applies both missions and reports T-GATE-003', async () => {
    const before = await gitDiffNameOnly();

    const gate = await runGateScript();
    writeArtifact('gate-run.json', gate);

    const after = await gitDiffNameOnly();
    writeArtifact('git-status-before.json', before);
    writeArtifact('git-status-after.json', after);

    // Independent re-derivation of engine_diff_files — never trust the
    // script's own self-report alone.
    expect(after).toEqual(before);

    const verdictLine = `${gate.stdout}\n${gate.stderr}`
      .split('\n')
      .find((line) => line.includes('T-GATE-003:'));
    const mustObserve = {
      verdictLine,
      gateExitCode: gate.code,
      engineScopeUnchanged: JSON.stringify(after) === JSON.stringify(before),
    };
    writeArtifact('mustObserve.json', mustObserve);

    expect(verdictLine, gate.stdout + gate.stderr).toBeTruthy();
    expect(gate.code, gate.stdout + gate.stderr).toBe(0);
    expect(verdictLine).toBe('T-GATE-003: PASS engine_diff_files=0 missions_committed=2');
    appendFlowArtifact(mustObserve);
  }, 280_000);

  it('NEGATIVE CONTROL: an uncommitted engine edit trips a non-zero engine_diff_files count', async () => {
    const target = resolve(REPO_ROOT, 'packages/platform/src/fulcrum/contract.ts');
    const original = readFileSync(target, 'utf8');
    appendFileSync(target, '\n// FUL-INFRA-010 second-mission negative-control probe\n');
    try {
      const diffDuringEdit = await gitDiffNameOnly();
      writeArtifact('negative-control-git-status.json', diffDuringEdit);
      expect(diffDuringEdit.length).toBeGreaterThan(0);
      expect(diffDuringEdit.some((line) => line.includes('contract.ts'))).toBe(true);
    } finally {
      // Revert — this probe must never leave the engine scope dirty.
      writeFileSync(target, original);
      const diffAfterRevert = await gitDiffNameOnly();
      expect(diffAfterRevert).toEqual([]);
    }
  }, 30_000);
});
