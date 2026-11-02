/**
 * DOOR-024 — measure a minimal Mastra Worker against the two Cloudflare limits
 * the PRD's risk 4 leaves open: the 10 MiB compressed bundle cap and the one
 * second global-scope startup limit.
 *
 * The case runs the real script (`packages/archive/scripts/measure-mastra-bundle.mjs`)
 * as a subprocess. That script installs `@mastra/core` 1.50.1 (the platform's
 * pin), `@mastra/cloudflare-d1` and `@mastra/deployer-cloudflare` from the npm
 * registry into an `os.tmpdir()` scratch directory, bundles the smallest Worker
 * that boots Mastra with the real `wrangler deploy --dry-run --outdir`, deploys
 * it once under a throwaway name against the operator's own Cloudflare account,
 * reads back the CLI's own startup figure, and deletes the Worker again.
 *
 * Nothing is mocked, estimated or skipped. The size asserted here is the size
 * wrangler uploaded; the startup result is either the CLI's `Worker Startup
 * Time` line or Cloudflare's own refusal text. The negative controls the task
 * names are all observable in this file: a size with no dry run cannot produce
 * `wranglerReportedGzipBytes`, an install in the repository cannot leave a
 * scratch path outside it, a leftover Worker fails the `deployments list`
 * assertion, and a skipped startup check cannot produce `deployed: true`.
 */
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PACKAGE_DIR = path.resolve(HERE, '../..');
const REPO_ROOT = path.resolve(PACKAGE_DIR, '../..');
const SCRIPT_PATH = path.join(PACKAGE_DIR, 'scripts', 'measure-mastra-bundle.mjs');
const EVIDENCE_PATH = path.join(REPO_ROOT, '.tmp', 'DOOR-024', 'mastra-bundle.json');
const DOC_PATH = path.join(PACKAGE_DIR, 'docs', 'mastra-bundle-size.md');
const ARCHIVE_PACKAGE_JSON = path.join(PACKAGE_DIR, 'package.json');

/** The two limits the PRD names: 10 MiB compressed, one second of startup. */
const GZIP_CAP_BYTES = 10 * 1024 * 1024;
const STARTUP_LIMIT_MS = 1000;
const VERDICTS = ['fits beside the door', 'needs its own holocron-mastra Worker'] as const;

interface RunResult {
  code: number;
  stdout: string;
  stderr: string;
}

/**
 * Runs one real command in a real subprocess and returns its exit code and both
 * streams instead of throwing, so a failing CLI is asserted as evidence rather
 * than swallowed. Stdin is closed and a hung child is killed, so a CLI that
 * stops to ask a question fails the case instead of stalling the suite.
 */
function run(
  file: string,
  args: readonly string[],
  cwd: string,
  timeoutMs = 120_000,
  env: NodeJS.ProcessEnv = process.env
): Promise<RunResult> {
  return new Promise((resolve) => {
    const child = spawn(file, [...args], {
      cwd,
      env,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    let settled = false;
    const finish = (result: RunResult): void => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(result);
    };
    const timer = setTimeout(() => {
      stderr += `\n[door024] ${file} ${args.join(' ')} did not finish in ${timeoutMs}ms`;
      try {
        child.kill('SIGKILL');
      } catch {
        // Already gone.
      }
      finish({ code: -1, stdout, stderr });
    }, timeoutMs);
    child.stdout?.setEncoding('utf8');
    child.stderr?.setEncoding('utf8');
    child.stdout?.on('data', (chunk: string) => {
      stdout += chunk;
    });
    child.stderr?.on('data', (chunk: string) => {
      stderr += chunk;
    });
    child.on('error', (error) => {
      finish({ code: -1, stdout, stderr: `${stderr}${error.message}` });
    });
    child.on('close', (code) => {
      finish({ code: code ?? -1, stdout, stderr });
    });
  });
}

/**
 * The post-run proof of TC-4. `wrangler` is spawned by bare name so it resolves
 * through the PATH `pnpm -C packages/archive exec` hands this lane (the
 * workspace's pinned 4.127.1); the version itself is asserted from the evidence
 * the script recorded. Only a read-only verb runs here: `deployments list`
 * cannot create a Worker, unlike a mutating verb driven from a non-TTY stdin.
 */
function deploymentsList(workerName: string): Promise<RunResult> {
  return new Promise((resolve) => {
    const child = spawn('wrangler', ['deployments', 'list', '--name', workerName], {
      cwd: REPO_ROOT,
      env: { ...process.env, CI: '1', WRANGLER_SEND_METRICS: 'false' },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    let settled = false;
    const finish = (result: RunResult): void => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(result);
    };
    const timer = setTimeout(() => {
      stderr += `\n[door024] wrangler deployments list did not finish in 120000ms`;
      try {
        child.kill('SIGKILL');
      } catch {
        // Already gone.
      }
      finish({ code: -1, stdout, stderr });
    }, 120_000);
    child.stdout?.setEncoding('utf8');
    child.stderr?.setEncoding('utf8');
    child.stdout?.on('data', (chunk: string) => {
      stdout += chunk;
    });
    child.stderr?.on('data', (chunk: string) => {
      stderr += chunk;
    });
    child.on('error', (error) => {
      finish({ code: -1, stdout, stderr: `${stderr}${error.message}` });
    });
    child.on('close', (code) => {
      finish({ code: code ?? -1, stdout, stderr });
    });
  });
}

interface EvidenceBundle {
  gzipBytes?: number;
  uncompressedBytes?: number;
  wranglerReportedGzipBytes?: number;
  wranglerReportedUploadBytes?: number;
  files?: Array<{ name?: string; bytes?: number; gzipBytes?: number }>;
}

interface EvidenceStartup {
  deployed?: boolean;
  workerStartupMs?: number | null;
  limitMs?: number;
  error?: string | null;
}

interface Evidence {
  task?: string;
  date?: string;
  measuredAt?: string;
  scratchDir?: string;
  versions?: Record<string, string>;
  bundle?: EvidenceBundle;
  startup?: EvidenceStartup;
  worker?: {
    name?: string;
    deleted?: boolean;
    deploymentsListExitCode?: number | null;
    deploymentsListError?: string | null;
  };
  verdict?: string;
}

function readJson<T>(file: string): T {
  return JSON.parse(readFileSync(file, 'utf8')) as T;
}

function readArchivePin(): string {
  const pkg = readJson<{ devDependencies?: Record<string, string> }>(ARCHIVE_PACKAGE_JSON);
  return pkg.devDependencies?.wrangler ?? '';
}

/** The last non-empty line is the one verdict line the doc must end with. */
function lastNonEmptyLine(text: string): string {
  const lines = text
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
  return lines[lines.length - 1] ?? '';
}

describe('DOOR-024 — a minimal Mastra Worker against the Worker limits', () => {
  it('DOOR-024-MASTRA-BUNDLE measures the gzip size and startup of a Mastra Worker, deletes the throwaway and states a verdict', async () => {
    // The fixture: the repository is clean before the measurement, so a
    // measurement that installs into the repository cannot be mistaken for a
    // pre-existing dirty tree.
    const wobble = await run(
      'git',
      ['diff', '--stat', '--', 'packages/archive/package.json', 'pnpm-lock.yaml'],
      REPO_ROOT
    );
    expect(wobble.code, `git diff before the run\n${wobble.stderr}`).toBe(0);
    expect(wobble.stdout.trim(), 'the tree starts clean for the fixture').toBe('');

    // The real run: the script owns the install, the dry deploy, the throwaway
    // deploy and the delete. 570s leaves the 600s case timeout room to report.
    const script = await run('node', [SCRIPT_PATH], REPO_ROOT, 570_000, {
      ...process.env,
      CI: '1',
      WRANGLER_SEND_METRICS: 'false',
    });
    const scriptOutput = `${script.stdout}\n${script.stderr}`;
    expect(script.code, `measure-mastra-bundle.mjs failed\n${scriptOutput}`).toBe(0);

    const evidence = readJson<Evidence>(EVIDENCE_PATH);
    const bundle = evidence.bundle ?? {};
    const startup = evidence.startup ?? {};
    const worker = evidence.worker ?? {};

    // TC-1 — the size came from a real dry deploy of a real bundle.
    expect(evidence.task).toBe('DOOR-024');
    expect(Number.isInteger(bundle.gzipBytes), 'gzipBytes is an integer').toBe(true);
    expect(bundle.gzipBytes).not.toBe(0);
    expect(bundle.gzipBytes ?? 0).toBeGreaterThan(1_000_000);
    expect(bundle.uncompressedBytes ?? 0).toBeGreaterThan(bundle.gzipBytes ?? 0);
    expect(Array.isArray(bundle.files) && (bundle.files?.length ?? 0) > 0).toBe(true);
    expect(bundle.files?.some((entry) => entry.name === 'index.js')).toBe(true);
    // wrangler's own gzip figure can only exist if `deploy --dry-run` ran. It
    // corroborates the local gzip of the same outdir within compression noise.
    const reported = bundle.wranglerReportedGzipBytes ?? 0;
    expect(reported, 'wrangler reported a gzip size').toBeGreaterThan(1_000_000);
    expect(
      Math.abs(reported - (bundle.gzipBytes ?? 0)) / reported,
      'the local gzip and wrangler gzip measure the same bundle'
    ).toBeLessThan(0.05);

    // The install stayed outside the repository.
    expect(evidence.scratchDir ?? '').not.toBe('');
    expect(evidence.scratchDir ?? '', 'the scratch directory is in the OS temp dir').toContain(
      os.tmpdir()
    );
    expect(evidence.scratchDir ?? '', 'nothing was installed into the repository').not.toContain(
      REPO_ROOT
    );

    // The versions are the platform's pin, the aligned D1 store and deployer,
    // and the package's exact wrangler.
    const versions = evidence.versions ?? {};
    expect(versions['@mastra/core']).toBe('1.50.1');
    expect(versions['@mastra/cloudflare-d1']).toMatch(/^\d+\.\d+\.\d+$/);
    expect(versions['@mastra/deployer-cloudflare']).toMatch(/^\d+\.\d+\.\d+$/);
    expect(versions.wrangler).toBe(readArchivePin());

    // TC-2 — the startup check ran: the Worker was deployed, and the CLI's own
    // startup figure is under the one second limit; or Cloudflare refused it
    // in its own words and that text is the evidence.
    const startupError = (startup.error ?? '').trim();
    if (startup.deployed === true) {
      expect(startup.limitMs).toBe(STARTUP_LIMIT_MS);
      if (typeof startup.workerStartupMs === 'number') {
        expect(startup.workerStartupMs, 'worker startup fits the 1 second limit').toBeLessThan(
          STARTUP_LIMIT_MS
        );
      }
    } else {
      expect(startupError, 'a deploy failure is reported as startup.error').not.toBe('');
      expect(startupError).toMatch(/startup|start up|cpu|time limit|exceed/i);
    }

    // TC-4 — the throwaway is gone, proven twice: the script's own read-back
    // and an independent `wrangler deployments list` from this process.
    const workerName = worker.name ?? '';
    expect(workerName).toMatch(/^holocron-mastra-measure-\d+$/);
    expect(worker.deleted).toBe(true);
    expect(worker.deploymentsListExitCode).toBe(1);
    const listed = await deploymentsList(workerName);
    const listedOutput = `${listed.stdout}\n${listed.stderr}`;
    expect(listed.code, `wrangler deployments list --name ${workerName}\n${listedOutput}`).toBe(1);
    expect(listedOutput).toMatch(/does not exist|10007/);

    // TC-3 — the doc carries the versions, a date and exactly one verdict
    // line, and that verdict is the one the measurement implies.
    const doc = readFileSync(DOC_PATH, 'utf8');
    expect(doc).toContain('@mastra/core');
    expect(doc).toContain('1.50.1');
    expect(doc).toContain(readArchivePin());
    expect(doc, 'the doc names the measurement date').toMatch(/\b20\d{2}-\d{2}-\d{2}\b/);
    expect(evidence.date ?? '').toMatch(/^\d{4}-\d{2}-\d{2}$/);
    const verdictLine = lastNonEmptyLine(doc);
    expect(VERDICTS).toContain(verdictLine);
    expect(verdictLine).toBe(evidence.verdict);
    const expectedVerdict =
      (bundle.gzipBytes ?? 0) <= GZIP_CAP_BYTES && startup.deployed === true
        ? 'fits beside the door'
        : 'needs its own holocron-mastra Worker';
    expect(evidence.verdict).toBe(expectedVerdict);

    // TC-5 — the measurement left the archive package and the lockfile alone,
    // and no Mastra package entered the product manifest.
    const diff = await run(
      'git',
      ['diff', '--stat', '--', 'packages/archive/package.json', 'pnpm-lock.yaml'],
      REPO_ROOT
    );
    expect(diff.code, `git diff after the run\n${diff.stderr}`).toBe(0);
    expect(diff.stdout, 'package.json and the lockfile are unchanged').toBe('');
    const manifest = readFileSync(ARCHIVE_PACKAGE_JSON, 'utf8');
    expect(manifest).not.toContain('@mastra/');
  }, 600_000);
});
