/**
 * DOOR-013 — the deployed size limits the door states are measured, not read
 * from documentation.
 *
 * Official docs disagree on the D1 row cap, so this proof measures it on the
 * deployed preview stack: it runs `scripts/probe-limits.ts`, which deploys the
 * throwaway `holocron-archive-limits-probe` Worker bound ONLY to the preview
 * database, POSTs bodies of growing size, inserts each through a bound
 * parameter (a 100 KB statement cap makes `wrangler d1 execute` unable to write
 * a large row, so a bound parameter is the only honest way to see the cap),
 * records the first refusal and the largest accepted request body, then deletes
 * the Worker and drops the scratch table.
 *
 * Every case drives the pinned wrangler CLI and a real deployed Worker against
 * the operator's own Cloudflare account. Nothing is mocked and nothing is
 * skipped: with no Cloudflare login each step fails with the platform's own
 * words instead of a canned answer.
 */
import { spawn } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PACKAGE_DIR = path.resolve(HERE, '../..');
const REPO_ROOT = path.resolve(PACKAGE_DIR, '../..');
const WRANGLER_CONFIG = path.join(PACKAGE_DIR, 'wrangler.jsonc');
const PROBE_SCRIPT = path.join(PACKAGE_DIR, 'scripts/probe-limits.ts');
const PROBE_WORKER_DIR = path.join(PACKAGE_DIR, 'scripts/probe-worker');
const PROBE_WORKER_CONFIG = path.join(PROBE_WORKER_DIR, 'wrangler.jsonc');
const PROBE_WORKER_SOURCE = path.join(PROBE_WORKER_DIR, 'index.ts');
const PROBE_RESULT = path.join(REPO_ROOT, '.tmp/DOOR-013/probe-result.json');
const LIMITS_FILE = path.join(PACKAGE_DIR, 'src/door/limits.ts');
const INDEX_FILE = path.join(PACKAGE_DIR, 'src/index.ts');

/** The throwaway probe Worker the run deploys and must delete. */
const PROBE_WORKER_NAME = 'holocron-archive-limits-probe';
/** The preview database. The probe must never bind the production one. */
const PREVIEW_DATABASE = 'holocron-archive-preview';
/** The scratch table the probe creates and drops. */
const SCRATCH_TABLE = 'probe_scratch';
/** How fine the binary search narrows the row boundary. */
const ROW_PROBE_GRANULARITY_BYTES = 4096;
/** A bound parameter is the only way past the 100 KB SQL statement cap. */
const STATEMENT_CAP_BYTES = 102400;
/** One mebibyte, the floor the request-body measurement must clear. */
const ONE_MEBIBYTE = 1048576;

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
function execFile(
  file: string,
  args: readonly string[],
  cwd: string = PACKAGE_DIR,
  timeoutMs = 120_000
): Promise<RunResult> {
  return new Promise((resolve) => {
    const child = spawn(file, [...args], {
      cwd,
      env: process.env,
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
      stderr += `\n[door013] ${file} ${args.join(' ')} did not finish in ${timeoutMs}ms`;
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
 * Runs the pinned wrangler CLI. `packages/archive` declares wrangler as a
 * devDependency, so `pnpm exec wrangler` from the package directory selects
 * exactly the version the package pins — the version limits.ts is stamped with
 * — instead of whatever `wrangler` happens to be first on PATH.
 */
function wrangler(args: readonly string[], timeoutMs = 120_000): Promise<RunResult> {
  return execFile('pnpm', ['exec', 'wrangler', ...args], PACKAGE_DIR, timeoutMs);
}

/** Runs one read-only statement against the deployed preview database. */
async function queryPreview(sql: string): Promise<unknown[]> {
  const answer = await wrangler([
    'd1',
    'execute',
    PREVIEW_DATABASE,
    '--remote',
    '--json',
    '--command',
    sql,
  ]);
  expect(
    answer.code,
    `wrangler d1 execute ${PREVIEW_DATABASE} --remote --command ${JSON.stringify(sql)}\n${answer.stdout}${answer.stderr}`
  ).toBe(0);
  const parsed = JSON.parse(answer.stdout) as Array<{ results?: unknown[] }>;
  return parsed[0]?.results ?? [];
}

interface ProbeResult {
  measuredAt?: string;
  wranglerVersion?: string;
  probeWorkerName?: string;
  probeWorkerUrl?: string;
  previewDatabaseName?: string;
  previewDatabaseId?: string;
  productionDatabaseId?: string;
  rowProbeGranularityBytes?: number;
  maxAcceptedRowBytes?: number;
  firstRefusedRowBytes?: number;
  rowRefusalMessage?: string;
  rowProbeAttempts?: number;
  maxAcceptedRequestBodyBytes?: number;
  requestBodyCeilingBytes?: number;
  requestBodyRefused?: boolean;
  scratchTableCreated?: boolean;
  cleanup?: {
    probeWorkerDeleted?: boolean;
    deploymentsListExitCode?: number;
    scratchTableAbsent?: boolean;
  };
}

describe('DOOR-013 — the measured door limits', () => {
  it('DOOR-013-LIMITS the probe measures the deployed limits, leaves nothing behind, and limits.ts matches the measurement', async () => {
    // FIXTURE preview_d1_migrated: no probe Worker and no scratch table before
    // the run. A stale Worker or table means the previous run left debris, so
    // the case fails closed instead of measuring on top of it.
    const beforeWorker = await wrangler(['deployments', 'list', '--name', PROBE_WORKER_NAME]);
    expect(
      beforeWorker.code,
      `a Worker named ${PROBE_WORKER_NAME} must not exist before the run\n${beforeWorker.stdout}${beforeWorker.stderr}`
    ).toBe(1);
    expect(
      await queryPreview(
        `SELECT name FROM sqlite_master WHERE type='table' AND name='${SCRATCH_TABLE}'`
      ),
      `table ${SCRATCH_TABLE} must not exist before the run`
    ).toEqual([]);

    // WHEN the test runs the probe script against the deployed preview stack.
    expect(existsSync(PROBE_SCRIPT), 'packages/archive/scripts/probe-limits.ts is absent').toBe(
      true
    );
    const probe = await execFile(
      'pnpm',
      ['exec', 'bun', 'run', PROBE_SCRIPT],
      PACKAGE_DIR,
      480_000
    );
    expect(
      probe.code,
      `pnpm exec bun run scripts/probe-limits.ts\n${probe.stdout}\n${probe.stderr}`
    ).toBe(0);
    expect(existsSync(PROBE_RESULT), `the probe wrote no result at ${PROBE_RESULT}`).toBe(true);

    const result = JSON.parse(readFileSync(PROBE_RESULT, 'utf8')) as ProbeResult;

    // TC-1 — a bound parameter, proven by a row above the 100 KB statement cap.
    expect(Number.isInteger(result.maxAcceptedRowBytes), 'maxAcceptedRowBytes is an integer').toBe(
      true
    );
    expect(
      result.maxAcceptedRowBytes as number,
      'the largest accepted row is above the 100 KB SQL statement cap, which a literal statement could not cross'
    ).toBeGreaterThan(STATEMENT_CAP_BYTES);

    // TC-2 — the first refusal sits at most one probe step past the largest
    // acceptance, so the boundary is measured rather than bracketed loosely.
    expect(
      result.firstRefusedRowBytes as number,
      'the first refused row is larger than the largest accepted row'
    ).toBeGreaterThan(result.maxAcceptedRowBytes as number);
    expect(
      (result.firstRefusedRowBytes as number) - (result.maxAcceptedRowBytes as number),
      'the refusal is within one probe step of the acceptance'
    ).toBeLessThanOrEqual(result.rowProbeGranularityBytes ?? ROW_PROBE_GRANULARITY_BYTES);
    expect(result.rowProbeGranularityBytes, 'the probe reports its granularity').toBe(
      ROW_PROBE_GRANULARITY_BYTES
    );
    expect(result.rowProbeAttempts as number, 'the probe made real attempts').toBeGreaterThan(1);

    // The request body proved larger than one mebibyte through the deployed
    // Worker, not through a local runtime.
    expect(
      Number.isInteger(result.maxAcceptedRequestBodyBytes),
      'maxAcceptedRequestBodyBytes is an integer'
    ).toBe(true);
    expect(
      result.maxAcceptedRequestBodyBytes as number,
      'a deployed Worker accepted a request body above one mebibyte'
    ).toBeGreaterThan(ONE_MEBIBYTE);

    // The probe Worker answered on its own workers.dev host and bound only the
    // preview database, never the production one.
    expect(result.probeWorkerName, 'the probe reports its Worker name').toBe(
      'holocron-archive-limits-probe'
    );
    expect(
      new URL(result.probeWorkerUrl as string).host.startsWith(`${PROBE_WORKER_NAME}.`),
      'the probe answered on the probe Worker host'
    ).toBe(true);
    expect(result.previewDatabaseName, 'the probe bound the preview database').toBe(
      'holocron-archive-preview'
    );
    expect(result.previewDatabaseId, 'the preview id is recorded with the measurement').toMatch(
      /^[0-9a-f-]{36}$/
    );
    expect(result.previewDatabaseId, 'the probe never bound the production database').not.toBe(
      result.productionDatabaseId
    );
    expect(result.scratchTableCreated, 'the probe created its scratch table').toBe(true);
    expect(result.cleanup?.probeWorkerDeleted, 'the probe deleted its Worker').toBe(true);

    // TC-3 — limits.ts states limits no larger than the measurement, derived
    // from it (not a guessed round number) and stamped with date and wrangler.
    expect(existsSync(LIMITS_FILE), 'packages/archive/src/door/limits.ts is absent').toBe(true);
    const limits = await import('../../src/door/limits');
    expect(Number.isInteger(limits.MAX_ROW_BYTES), 'MAX_ROW_BYTES is an integer').toBe(true);
    expect(limits.MAX_ROW_BYTES, 'MAX_ROW_BYTES is a real cap, not zero').toBeGreaterThan(
      STATEMENT_CAP_BYTES
    );
    expect(
      limits.MAX_ROW_BYTES,
      'MAX_ROW_BYTES is no larger than the measured row'
    ).toBeLessThanOrEqual(result.maxAcceptedRowBytes as number);
    expect(
      limits.MEASURED_MAX_ROW_BYTES,
      'the recorded measurement is no larger than this run accepted'
    ).toBeLessThanOrEqual(result.maxAcceptedRowBytes as number);
    expect(
      (result.maxAcceptedRowBytes as number) - limits.MEASURED_MAX_ROW_BYTES,
      'the recorded measurement came from this probe, within one step'
    ).toBeLessThanOrEqual(result.rowProbeGranularityBytes ?? ROW_PROBE_GRANULARITY_BYTES);
    expect(
      limits.MEASURED_FIRST_REFUSED_ROW_BYTES,
      'the recorded refusal is above the recorded acceptance'
    ).toBeGreaterThan(limits.MEASURED_MAX_ROW_BYTES);
    expect(
      limits.MAX_REQUEST_BODY_BYTES,
      'MAX_REQUEST_BODY_BYTES is no larger than the measured request body'
    ).toBeLessThanOrEqual(result.maxAcceptedRequestBodyBytes as number);
    expect(
      limits.MEASURED_MAX_REQUEST_BODY_BYTES,
      'the recorded body measurement is no larger than this run accepted'
    ).toBeLessThanOrEqual(result.maxAcceptedRequestBodyBytes as number);
    expect(
      limits.MEASURED_MAX_REQUEST_BODY_BYTES,
      'the recorded body measurement is above one mebibyte'
    ).toBeGreaterThan(ONE_MEBIBYTE);
    expect(limits.LIMITS_MEASURED_ON, 'limits.ts records the measurement date').toMatch(
      /^\d{4}-\d{2}-\d{2}$/
    );
    expect(limits.LIMITS_WRANGLER_VERSION, 'limits.ts records the wrangler version in use').toBe(
      result.wranglerVersion
    );
    const limitsSource = readFileSync(LIMITS_FILE, 'utf8');
    expect(
      limitsSource,
      'the limits.ts comment holds the date and wrangler version the run measured'
    ).toContain(limits.LIMITS_MEASURED_ON as string);
    expect(
      limitsSource,
      'the limits.ts comment holds the date and wrangler version the run measured'
    ).toContain(limits.LIMITS_WRANGLER_VERSION as string);

    // TC-4 — nothing is left behind: the Worker is gone and the scratch table
    // is gone from the deployed preview database.
    const afterWorker = await wrangler(['deployments', 'list', '--name', PROBE_WORKER_NAME]);
    expect(
      afterWorker.code,
      `wrangler deployments list --name ${PROBE_WORKER_NAME} must exit 1 after the run\n${afterWorker.stdout}${afterWorker.stderr}`
    ).toBe(1);
    expect(result.cleanup?.deploymentsListExitCode, 'the probe recorded the deletion check').toBe(
      1
    );
    expect(
      await queryPreview(
        `SELECT name FROM sqlite_master WHERE type='table' AND name='${SCRATCH_TABLE}'`
      ),
      'the deployed preview database holds no probe scratch table after the run'
    ).toEqual([]);
    expect(result.cleanup?.scratchTableAbsent, 'the probe recorded the table check').toBe(true);

    // TC-5 — the product Worker gains no probe route: default deny stays intact,
    // and the probe's own source inserts through a bound parameter.
    const indexSource = readFileSync(INDEX_FILE, 'utf8');
    expect(indexSource, 'packages/archive/src/index.ts carries no probe route').not.toMatch(
      /probe/i
    );
    expect(indexSource, 'the product Worker still serves exactly /mcp').toContain(
      "const MCP_PATH = '/mcp';"
    );

    const probeWorkerSource = readFileSync(PROBE_WORKER_SOURCE, 'utf8');
    expect(
      probeWorkerSource,
      'the probe inserts through a fixed statement with a placeholder'
    ).toMatch(/INSERT INTO probe_scratch \(payload\) VALUES \(\?\)/);
    expect(probeWorkerSource, 'the probe binds the body as a parameter').toMatch(/\.bind\(/);

    const probeConfig = readFileSync(PROBE_WORKER_CONFIG, 'utf8');
    expect(probeConfig, 'the probe Worker config names the preview database').toContain(
      PREVIEW_DATABASE
    );
    const productionConfig = readFileSync(WRANGLER_CONFIG, 'utf8');
    const productionId = /"binding":\s*"DB"[\s\S]*?"database_id":\s*"([0-9a-f-]{36})"/.exec(
      productionConfig
    )?.[1];
    expect(productionId, 'the product wrangler config declares the production database id').toMatch(
      /^[0-9a-f-]{36}$/
    );
    expect(
      probeConfig,
      'the probe Worker config never carries the production database id'
    ).not.toContain(productionId as string);
  }, 600_000);
});
