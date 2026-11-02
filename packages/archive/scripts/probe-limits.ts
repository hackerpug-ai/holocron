/**
 * DOOR-013 — measure the deployed size limits the door must state.
 *
 * The probe is a throwaway Worker deployed beside the product and deleted
 * before this script returns:
 *
 *   1. deploy `holocron-archive-limits-probe`, bound ONLY to the preview D1
 *      database (`scripts/probe-worker/wrangler.jsonc`), behind a run-scoped
 *      token;
 *   2. create the `probe_scratch` table; its existence is asserted in the
 *      result so a missing table cannot pass as a clean run;
 *   3. POST bodies of growing size to `/row`, which inserts each one through a
 *      fixed statement with a bound parameter, until D1 refuses; then binary
 *      search the boundary down to `ROW_PROBE_GRANULARITY_BYTES`;
 *   4. POST bodies of growing size to `/body` to learn the largest request body
 *      a deployed Worker accepts, up to a bounded ceiling;
 *   5. drop the scratch table and delete the Worker, then prove both with the
 *      pinned wrangler CLI;
 *   6. write every measured integer to `.tmp/DOOR-013/probe-result.json`, the
 *      artifact `src/door/limits.ts` is written from.
 *
 * Run with `bun run scripts/probe-limits.ts` from `packages/archive`. The
 * numbers are real platform answers; when the login, the network or the
 * database is unavailable the script fails with the platform's own words and
 * still tries to delete what it deployed.
 */
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PACKAGE_DIR = path.resolve(HERE, '..');
const REPO_ROOT = path.resolve(HERE, '../../..');

const PROBE_WORKER_NAME = 'holocron-archive-limits-probe';
const PROBE_CONFIG = path.join(HERE, 'probe-worker/wrangler.jsonc');
const PRODUCT_CONFIG = path.join(PACKAGE_DIR, 'wrangler.jsonc');
const PREVIEW_DATABASE = 'holocron-archive-preview';
const SCRATCH_TABLE = 'probe_scratch';
const RESULT_PATH =
  process.env.PROBE_RESULT_PATH ?? path.join(REPO_ROOT, '.tmp/DOOR-013/probe-result.json');

/** The binary search narrows the row boundary to this many bytes. */
const ROW_PROBE_GRANULARITY_BYTES = 4096;
/** The first row size tried. Well under any candidate cap. */
const ROW_PROBE_START_BYTES = 65_536;
/** Grow until this, then give up rather than loop forever. The refusal sits
 * between 8 MiB and 16 MiB (D1 answers SQLITE_TOOBIG); staying under 24 MiB
 * keeps the search below the separate 32 MiB D1 RPC argument limit, which is a
 * different boundary and must never be reported as the row cap. */
const ROW_PROBE_CEILING_BYTES = 24 * 1024 * 1024;
/** Request bodies are doubled from one mebibyte to this ceiling. */
const BODY_PROBE_START_BYTES = 1024 * 1024;
const BODY_PROBE_CEILING_BYTES = 32 * 1024 * 1024;

interface RunResult {
  code: number;
  stdout: string;
  stderr: string;
}

function execFile(
  file: string,
  args: readonly string[],
  cwd: string = PACKAGE_DIR,
  timeoutMs = 180_000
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
      stderr += `\n[probe-limits] ${file} ${args.join(' ')} did not finish in ${timeoutMs}ms`;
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
    child.on('error', (error) => finish({ code: -1, stdout, stderr: `${stderr}${error.message}` }));
    child.on('close', (code) => finish({ code: code ?? -1, stdout, stderr }));
  });
}

function wranglerBin(): string {
  const local = path.join(PACKAGE_DIR, 'node_modules/.bin/wrangler');
  return existsSync(local) ? local : path.join(REPO_ROOT, 'node_modules/.bin/wrangler');
}

/** ANSI escapes, built without a control character in the source. */
const ANSI_ESCAPE = new RegExp(`${String.fromCharCode(27)}\\[[0-9;]*m`, 'g');

function bare(text: string): string {
  return text.replace(ANSI_ESCAPE, '');
}

/** Reads one binding's database id out of a wrangler.jsonc file. */
function databaseIdOf(configFile: string): string {
  const raw = readFileSync(configFile, 'utf8');
  const stripped = raw
    .split('\n')
    .filter((line) => !line.trimStart().startsWith('//'))
    .join('\n')
    .replace(/,(\s*[}\]])/g, '$1');
  const config = JSON.parse(stripped) as {
    d1_databases?: Array<{ binding?: string; database_id?: string; database_name?: string }>;
  };
  const binding = config.d1_databases?.find((entry) => entry.binding === 'DB');
  if (!binding?.database_id || !binding.database_name) {
    throw new Error(`${configFile} declares no DB d1 binding`);
  }
  return `${binding.database_name}:${binding.database_id}`;
}

interface ProbeAnswer {
  status: number;
  ok: boolean;
  body: {
    ok?: boolean;
    acceptedBytes?: number;
    storedBytes?: number;
    inserted?: number;
    refusedBytes?: number;
    receivedBytes?: number;
    message?: string;
  };
}

async function post(
  url: string,
  token: string,
  route: string,
  body: Uint8Array | undefined,
  timeoutMs = 180_000
): Promise<ProbeAnswer> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(`${url}${route}`, {
      method: 'POST',
      headers: { 'x-probe-token': token, 'content-type': 'application/octet-stream' },
      body: body as unknown as BodyInit,
      signal: controller.signal,
    });
    const text = await response.text();
    let parsed: ProbeAnswer['body'] = {};
    try {
      parsed = JSON.parse(text) as ProbeAnswer['body'];
    } catch {
      parsed = { message: text.slice(0, 400) };
    }
    return { status: response.status, ok: response.ok, body: parsed };
  } finally {
    clearTimeout(timer);
  }
}

const filler = new Uint8Array(BODY_PROBE_CEILING_BYTES).fill(97);

async function main(): Promise<void> {
  const wrangler = wranglerBin();
  const versionAnswer = await execFile(wrangler, ['--version']);
  const wranglerVersion = /(\d+\.\d+\.\d+)/.exec(
    bare(`${versionAnswer.stdout}${versionAnswer.stderr}`)
  )?.[1];
  if (!wranglerVersion) {
    throw new Error(
      `could not read the wrangler version:\n${versionAnswer.stdout}${versionAnswer.stderr}`
    );
  }

  const preview = databaseIdOf(PROBE_CONFIG);
  const production = databaseIdOf(PRODUCT_CONFIG);
  const [previewDatabaseName, previewDatabaseId] = preview.split(':');
  const [, productionDatabaseId] = production.split(':');
  if (previewDatabaseId === productionDatabaseId) {
    throw new Error('the probe config binds the production database; refusing to measure');
  }

  const token = `probe-${Date.now()}-${Math.random().toString(16).slice(2)}`;

  const result: Record<string, unknown> = {
    task: 'DOOR-013',
    probeWorkerName: PROBE_WORKER_NAME,
    previewDatabaseName,
    previewDatabaseId,
    productionDatabaseId,
    wranglerVersion,
    rowProbeGranularityBytes: ROW_PROBE_GRANULARITY_BYTES,
    rowProbeStartBytes: ROW_PROBE_START_BYTES,
    rowProbeCeilingBytes: ROW_PROBE_CEILING_BYTES,
    requestBodyCeilingBytes: BODY_PROBE_CEILING_BYTES,
    measuredAt: new Date().toISOString(),
  };

  let workerUrl: string | null = null;
  let deployed = false;
  let attempts = 0;
  let failure: Error | null = null;

  const cleanup = async (): Promise<void> => {
    if (!workerUrl) return;
    try {
      await post(workerUrl, token, '/drop', undefined, 30_000);
    } catch {
      // The Worker may already be unreachable; the CLI drop below still runs.
    }
  };

  try {
    // A stale Worker from an interrupted run must not be measured on top of.
    await execFile(wrangler, ['delete', PROBE_WORKER_NAME, '--force'], PACKAGE_DIR, 120_000);

    const deploy = await execFile(
      wrangler,
      ['deploy', '-c', PROBE_CONFIG, '--var', `PROBE_TOKEN:${token}`],
      PACKAGE_DIR,
      300_000
    );
    const deployText = bare(`${deploy.stdout}${deploy.stderr}`);
    if (deploy.code !== 0) {
      throw new Error(`wrangler deploy failed:\n${deployText}`);
    }
    deployed = true;
    const url = /(https:\/\/\S+\.workers\.dev)/.exec(deployText)?.[1];
    if (!url) {
      throw new Error(`wrangler deploy printed no workers.dev address:\n${deployText}`);
    }
    workerUrl = url.replace(/\/$/, '');
    result.probeWorkerUrl = workerUrl;

    // Wait for the first answer (workers.dev propagation is not instantaneous).
    const deadline = Date.now() + 90_000;
    let ready = false;
    while (Date.now() < deadline) {
      try {
        const answer = await post(workerUrl, token, '/scratch', undefined, 20_000);
        if (answer.status === 200 && answer.body.ok) {
          ready = true;
          break;
        }
      } catch {
        // Not reached yet.
      }
      await new Promise((resolve) => setTimeout(resolve, 2_000));
    }
    if (!ready) {
      throw new Error(`${PROBE_WORKER_NAME} never answered /scratch`);
    }
    result.scratchTableCreated = true;

    // The row boundary: grow until D1 refuses, then narrow it.
    const rowAttempts: Array<{
      bytes: number;
      accepted: boolean;
      storedBytes?: number;
      message?: string;
    }> = [];
    const postRow = async (bytes: number): Promise<{ accepted: boolean; message?: string }> => {
      attempts += 1;
      const answer = await post(workerUrl as string, token, '/row', filler.subarray(0, bytes));
      const accepted = answer.status === 200 && answer.body.ok === true;
      rowAttempts.push({
        bytes,
        accepted,
        storedBytes: answer.body.storedBytes,
        message: answer.body.message,
      });
      return { accepted, message: answer.body.message };
    };

    let acceptedRowBytes = 0;
    let refusedRowBytes = 0;
    let rowRefusalMessage: string | undefined;
    let size = ROW_PROBE_START_BYTES;
    while (size <= ROW_PROBE_CEILING_BYTES) {
      const answer = await postRow(size);
      if (answer.accepted) {
        acceptedRowBytes = size;
        size *= 2;
      } else {
        refusedRowBytes = size;
        rowRefusalMessage = answer.message;
        break;
      }
    }
    if (acceptedRowBytes === 0) {
      throw new Error(
        `the first row probe (${ROW_PROBE_START_BYTES} bytes) was refused: ${rowRefusalMessage}`
      );
    }
    if (refusedRowBytes === 0) {
      throw new Error(`no refusal up to ${ROW_PROBE_CEILING_BYTES} bytes; raise the probe ceiling`);
    }
    while (refusedRowBytes - acceptedRowBytes > ROW_PROBE_GRANULARITY_BYTES && attempts < 80) {
      const middle = acceptedRowBytes + Math.floor((refusedRowBytes - acceptedRowBytes) / 2);
      const answer = await postRow(middle);
      if (answer.accepted) {
        acceptedRowBytes = middle;
      } else {
        refusedRowBytes = middle;
        rowRefusalMessage = answer.message;
      }
    }

    result.maxAcceptedRowBytes = acceptedRowBytes;
    result.firstRefusedRowBytes = refusedRowBytes;
    result.rowRefusalMessage = rowRefusalMessage ?? null;
    result.rowProbeAttempts = attempts;
    result.rowProbeLog = rowAttempts;

    // The request-body boundary: double until the platform refuses or the
    // bounded ceiling is reached.
    const bodyAttempts: Array<{ bytes: number; accepted: boolean; status: number }> = [];
    let acceptedBodyBytes = 0;
    let requestBodyRefused = false;
    for (
      let bodySize = BODY_PROBE_START_BYTES;
      bodySize <= BODY_PROBE_CEILING_BYTES;
      bodySize *= 2
    ) {
      let accepted = false;
      let status = 0;
      try {
        const answer = await post(workerUrl, token, '/body', filler.subarray(0, bodySize));
        status = answer.status;
        accepted = answer.status === 200 && answer.body.ok === true;
      } catch {
        status = -1;
      }
      bodyAttempts.push({ bytes: bodySize, accepted, status });
      if (accepted) {
        acceptedBodyBytes = bodySize;
      } else {
        requestBodyRefused = true;
        break;
      }
    }
    if (acceptedBodyBytes <= 1024 * 1024) {
      throw new Error(
        `a deployed Worker accepted no request body above one mebibyte: ${JSON.stringify(bodyAttempts)}`
      );
    }
    result.maxAcceptedRequestBodyBytes = acceptedBodyBytes;
    result.requestBodyRefused = requestBodyRefused;
    result.requestBodyProbeLog = bodyAttempts;
  } catch (error) {
    failure = error instanceof Error ? error : new Error(String(error));
  } finally {
    await cleanup();

    if (deployed) {
      const deletion = await execFile(
        wrangler,
        ['delete', PROBE_WORKER_NAME, '--force'],
        PACKAGE_DIR,
        180_000
      );
      result.probeWorkerDeletionExitCode = deletion.code;
    }

    const list = await execFile(
      wrangler,
      ['deployments', 'list', '--name', PROBE_WORKER_NAME],
      PACKAGE_DIR,
      120_000
    );
    const scratch = await execFile(
      wrangler,
      [
        'd1',
        'execute',
        PREVIEW_DATABASE,
        '--remote',
        '--json',
        '--command',
        `SELECT name FROM sqlite_master WHERE type='table' AND name='${SCRATCH_TABLE}'`,
      ],
      PACKAGE_DIR,
      180_000
    );
    let scratchTableAbsent = false;
    try {
      const parsed = JSON.parse(scratch.stdout) as Array<{ results?: unknown[] }>;
      scratchTableAbsent = (parsed[0]?.results ?? []).length === 0;
    } catch {
      scratchTableAbsent = false;
    }

    result.cleanup = {
      probeWorkerDeleted: list.code === 1 && deployed,
      deploymentsListExitCode: list.code,
      deploymentsListOutput: bare(`${list.stdout}${list.stderr}`).trim().slice(0, 600),
      scratchTableAbsent,
      scratchTableQueryExitCode: scratch.code,
    };
    if (list.code !== 1) {
      result.cleanupError = `${PROBE_WORKER_NAME} still exists after deletion`;
    }
    if (!scratchTableAbsent) {
      result.cleanupError = `table ${SCRATCH_TABLE} is still present in ${PREVIEW_DATABASE}`;
    }

    result.measuredAt = new Date().toISOString();
    if (failure) {
      result.probeError = failure.message;
    }
    mkdirSync(path.dirname(RESULT_PATH), { recursive: true });
    writeFileSync(RESULT_PATH, `${JSON.stringify(result, null, 2)}\n`, 'utf8');
    console.log(JSON.stringify(result, null, 2));
    console.log(`[probe-limits] result written to ${RESULT_PATH}`);

    if (result.cleanupError) {
      failure = new Error(String(result.cleanupError));
    }
  }

  if (failure) {
    throw failure;
  }
}

await main();
