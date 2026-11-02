/**
 * DOOR-023 (AC-2, AC-3, AC-4) — the lane config and the per-PR workflow.
 *
 * This file runs through the package's node-pool `vitest.config.ts`, because it
 * drives real subprocesses: it reads the real `vitest.workers.config.ts`, runs
 * the real actionlint 1.7.7 binary over the real `.github/workflows/archive-door.yml`,
 * and dry-deploys the real Worker with the package's own wrangler so the
 * gzipped size is measured from the bundler's output and nothing else.
 *
 * Nothing here reads a canned number or asserts on a placeholder: a workflow
 * that does not exist fails, an actionlint that does not lint fails, and an
 * empty bundle directory fails.
 */
import { spawn } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PACKAGE_DIR = path.resolve(HERE, '../..');
const REPO_ROOT = path.resolve(PACKAGE_DIR, '../..');
const LANE_CONFIG = path.join(PACKAGE_DIR, 'vitest.workers.config.ts');
const WORKFLOW = path.join(REPO_ROOT, '.github', 'workflows', 'archive-door.yml');
const BUNDLE_DIR = path.join(REPO_ROOT, '.tmp', 'DOOR-023', 'bundle');

/** actionlint's pinned release: the version `.github/workflows/ci-fast.yml` runs. */
const ACTIONLINT_VERSION = '1.7.7';

interface RunResult {
  readonly code: number;
  readonly stdout: string;
  readonly stderr: string;
}

/** Runs one real command from an argv array and returns its streams, never throwing. */
function run(
  file: string,
  args: readonly string[],
  cwd: string = PACKAGE_DIR,
  timeoutMs = 120_000
): Promise<RunResult> {
  return new Promise((resolve) => {
    const child = spawn(file, [...args], {
      cwd,
      env: { ...process.env, CI: '1', WRANGLER_SEND_METRICS: 'false' },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    child.stdout?.setEncoding('utf8');
    child.stderr?.setEncoding('utf8');
    child.stdout?.on('data', (chunk: string) => {
      stdout += chunk;
    });
    child.stderr?.on('data', (chunk: string) => {
      stderr += chunk;
    });
    const timer = setTimeout(() => {
      child.kill('SIGKILL');
    }, timeoutMs);
    child.on('error', (error) => {
      clearTimeout(timer);
      resolve({ code: -1, stdout, stderr: `${stderr}${error.message}` });
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      resolve({ code: code ?? -1, stdout, stderr });
    });
  });
}

/** The pinned wrangler: the package's own install when it has one, the workspace binary otherwise. */
function wranglerBin(): string {
  const local = path.join(PACKAGE_DIR, 'node_modules', '.bin', 'wrangler');
  try {
    statSync(local);
    return local;
  } catch {
    return path.join(REPO_ROOT, 'node_modules', '.bin', 'wrangler');
  }
}

/** The release asset actionlint publishes for this machine. */
function actionlintAsset(): string {
  const arch = process.arch === 'arm64' ? 'arm64' : 'amd64';
  if (process.platform === 'darwin')
    return `actionlint_${ACTIONLINT_VERSION}_darwin_${arch}.tar.gz`;
  if (process.platform === 'linux') return `actionlint_${ACTIONLINT_VERSION}_linux_${arch}.tar.gz`;
  throw new Error(`actionlint publishes no asset for ${process.platform}/${process.arch}`);
}

/** Downloads and extracts the real actionlint binary, returning its path. */
async function downloadActionlint(): Promise<{ dir: string; bin: string }> {
  const dir = mkdtempSync(path.join(tmpdir(), 'door023-actionlint-'));
  const asset = actionlintAsset();
  const url = `https://github.com/rhysd/actionlint/releases/download/v${ACTIONLINT_VERSION}/${asset}`;
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`GET ${url} answered ${response.status} ${response.statusText}`);
  }
  const archive = path.join(dir, asset);
  writeFileSync(archive, Buffer.from(await response.arrayBuffer()));
  const extracted = await run('tar', ['-xzf', archive, '-C', dir]);
  if (extracted.code !== 0) {
    throw new Error(
      `tar -xzf ${archive} exited ${extracted.code}\n${extracted.stdout}${extracted.stderr}`
    );
  }
  return { dir, bin: path.join(dir, 'actionlint') };
}

/** Every regular file under `dir`, recursively. */
function walk(dir: string): string[] {
  const found: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) found.push(...walk(full));
    else if (entry.isFile()) found.push(full);
  }
  return found;
}

describe('DOOR-023 lane config', () => {
  it('DOOR-023-RETRY pins the lane to retry: 0 exactly once', () => {
    const source = readFileSync(LANE_CONFIG, 'utf8');
    const retryAssignments = source.match(/\bretry\s*:/g) ?? [];
    const zeroRetries = source.match(/\bretry\s*:\s*0\b/g) ?? [];

    console.log(`DOOR-023-RETRY retry assignments: ${retryAssignments.length}`);
    console.log(`DOOR-023-RETRY retry: 0 occurrences: ${zeroRetries.length}`);
    expect(zeroRetries).toHaveLength(1);
    expect(retryAssignments).toHaveLength(1);
  });

  it('DOOR-023-ACTIONLINT lints the workflow and counts three SHA-pinned jobs', async () => {
    const { dir, bin } = await downloadActionlint();
    try {
      const version = await run(bin, ['-version'], REPO_ROOT, 60_000);
      console.log(`${version.stdout}${version.stderr}`);
      expect(`${version.stdout}${version.stderr}`).toContain(ACTIONLINT_VERSION);

      const linted = await run(bin, ['-color', WORKFLOW], REPO_ROOT, 120_000);
      console.log(linted.stdout);
      console.log(linted.stderr);
      expect(linted.code).toBe(0);
      expect(`${linted.stdout}${linted.stderr}`).not.toMatch(/error/i);

      const workflow = readFileSync(WORKFLOW, 'utf8');
      const runners = workflow.match(/^\s*runs-on:\s*ubuntu-latest\s*$/gm) ?? [];
      console.log(`DOOR-023-ACTIONLINT runs-on lines: ${runners.length}`);
      expect(runners).toHaveLength(3);

      const usesLines = workflow
        .split('\n')
        .map((line) => line.trim())
        .filter((line) => line.startsWith('uses:'));
      expect(usesLines.length).toBeGreaterThan(0);
      for (const line of usesLines) {
        const ref = line.slice('uses:'.length).trim().split(/\s+/)[0] ?? '';
        const revision = ref.split('@')[1] ?? '';
        expect(revision, `${line} must end in a 40-character commit SHA`).toMatch(/^[0-9a-f]{40}$/);
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('DOOR-023-BUNDLE measures the real gzipped Worker and finds the thresholds', async () => {
    rmSync(BUNDLE_DIR, { recursive: true, force: true });
    const dryRun = await run(
      wranglerBin(),
      ['deploy', '--dry-run', '--outdir', BUNDLE_DIR, '--config', 'wrangler.jsonc'],
      PACKAGE_DIR,
      300_000
    );
    console.log(dryRun.stdout);
    console.log(dryRun.stderr);
    expect(dryRun.code).toBe(0);

    const emitted = walk(BUNDLE_DIR);
    console.log(
      `DOOR-023-BUNDLE emitted files: ${emitted.map((file) => path.relative(BUNDLE_DIR, file)).join(', ')}`
    );
    expect(emitted.length).toBeGreaterThan(0);

    const size = gzipSync(Buffer.concat(emitted.map((file) => readFileSync(file)))).length;
    console.log(`DOOR-023-BUNDLE gzipped bytes: ${size}`);
    expect(Number.isInteger(size)).toBe(true);
    expect(size).toBeGreaterThan(1000);
    expect(size).toBeLessThan(7_000_000);

    const workflow = readFileSync(WORKFLOW, 'utf8');
    const thresholdChecks = workflow
      .split('\n')
      .filter((line) =>
        /\$BUNDLE_FAIL_BYTES|\$BUNDLE_WARN_BYTES|\$\{BUNDLE_FAIL_BYTES\}|\$\{BUNDLE_WARN_BYTES\}/.test(
          line
        )
      );
    console.log(`DOOR-023-BUNDLE threshold lines: ${thresholdChecks.length}`);
    console.log(thresholdChecks.join('\n'));
    expect(thresholdChecks.length).toBeGreaterThanOrEqual(2);

    expect(workflow).toContain('BUNDLE_FAIL_BYTES');
    expect(workflow).toContain('BUNDLE_WARN_BYTES');
    expect(workflow).toContain('10485760');
    expect(workflow).toContain('7340032');
  });
});
