/**
 * DOOR-002 — the `@holocron/archive` Worker package's production resources, its
 * default-deny entry, its exact wrangler pin and its deployable config.
 *
 * Every case drives a real process: the pinned wrangler CLI against the
 * operator's own Cloudflare account, `curl` against the workerd that
 * `wrangler dev` serves from the real `src/index.ts`, and `pnpm` against the
 * real workspace and lockfile. Nothing is mocked and nothing is skipped, so
 * with no Cloudflare login each case fails closed with the CLI's own words
 * instead of a canned answer.
 */
import { type ChildProcess, spawn } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PACKAGE_DIR = path.resolve(HERE, '../..');
const REPO_ROOT = path.resolve(PACKAGE_DIR, '../..');
const WRANGLER_CONFIG = path.join(PACKAGE_DIR, 'wrangler.jsonc');
const PACKAGE_JSON = path.join(PACKAGE_DIR, 'package.json');
const DEV_PORT = 8791;
const DEV_ORIGIN = `http://127.0.0.1:${DEV_PORT}`;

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
      stderr += `\n[door002] ${file} ${args.join(' ')} did not finish in ${timeoutMs}ms`;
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
 * `packages/archive` installs its own pinned wrangler; before that install
 * exists the workspace-hoisted binary is the one that runs. Either way the
 * version the case asserts is the version that answered.
 */
function wranglerBin(): string {
  const local = path.join(PACKAGE_DIR, 'node_modules', '.bin', 'wrangler');
  return existsSync(local) ? local : path.join(REPO_ROOT, 'node_modules', '.bin', 'wrangler');
}

const WRANGLER_BIN = wranglerBin();

interface D1Binding {
  binding?: string;
  database_name?: string;
  database_id?: string;
  migrations_dir?: string;
}

interface R2Binding {
  binding?: string;
  bucket_name?: string;
}

interface WranglerConfig {
  name?: string;
  account_id?: string;
  main?: string;
  workers_dev?: boolean;
  routes?: unknown[];
  d1_databases?: D1Binding[];
  r2_buckets?: R2Binding[];
  vars?: Record<string, string>;
}

/**
 * wrangler.jsonc is JSONC. The package keeps its comments on their own lines and
 * never uses block comments, so dropping `//`-prefixed lines and trailing commas
 * is enough to parse it — the `https://` inside a var value survives untouched.
 */
function readWranglerConfig(): WranglerConfig {
  const raw = readFileSync(WRANGLER_CONFIG, 'utf8');
  const stripped = raw
    .split('\n')
    .filter((line) => !line.trimStart().startsWith('//'))
    .join('\n')
    .replace(/,(\s*[}\]])/g, '$1');
  return JSON.parse(stripped) as WranglerConfig;
}

function readPackageJson(): { name?: string; devDependencies?: Record<string, string> } {
  return JSON.parse(readFileSync(PACKAGE_JSON, 'utf8')) as {
    name?: string;
    devDependencies?: Record<string, string>;
  };
}

const delay = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

let devServer: ChildProcess | undefined;

function stopDevServer(): void {
  const child = devServer;
  devServer = undefined;
  if (!child?.pid) return;
  try {
    // `wrangler dev` runs detached so workerd is in its own process group; the
    // negative pid signals the whole group, which is what actually frees 8791.
    process.kill(-child.pid, 'SIGTERM');
  } catch {
    // Already exited: nothing to signal.
  }
}

async function startDevServer(): Promise<{ child: ChildProcess; log: () => string }> {
  const child = spawn(WRANGLER_BIN, ['dev', '--port', String(DEV_PORT)], {
    cwd: PACKAGE_DIR,
    detached: true,
    env: { ...process.env, CI: '1', WRANGLER_SEND_METRICS: 'false' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let captured = '';
  child.stdout?.setEncoding('utf8');
  child.stderr?.setEncoding('utf8');
  child.stdout?.on('data', (chunk: string) => {
    captured += chunk;
  });
  child.stderr?.on('data', (chunk: string) => {
    captured += chunk;
  });
  devServer = child;
  return { child, log: () => captured };
}

async function waitForDevServer(
  child: ChildProcess,
  log: () => string,
  timeoutMs = 60_000
): Promise<string> {
  const startedAt = Date.now();
  while (Date.now() - startedAt < timeoutMs) {
    if (child.exitCode !== null) {
      throw new Error(`wrangler dev exited ${child.exitCode} before it served\n${log()}`);
    }
    const probe = await execFile('curl', [
      '-s',
      '-o',
      '/dev/null',
      '-w',
      '%{http_code}',
      `${DEV_ORIGIN}/`,
    ]);
    const status = probe.stdout.trim();
    if (probe.code === 0 && /^\d{3}$/.test(status)) return status;
    await delay(250);
  }
  throw new Error(
    `wrangler dev did not answer on port ${DEV_PORT} within ${timeoutMs}ms\n${log()}`
  );
}

async function statusCodeOf(pathname: string): Promise<string> {
  const answer = await execFile('curl', [
    '-s',
    '-o',
    '/dev/null',
    '-w',
    '%{http_code}',
    `${DEV_ORIGIN}${pathname}`,
  ]);
  expect(answer.code, `curl ${DEV_ORIGIN}${pathname}\n${answer.stderr}`).toBe(0);
  return answer.stdout.trim();
}

afterAll(async () => {
  const child = devServer;
  stopDevServer();
  if (!child?.pid) return;
  for (let attempt = 0; attempt < 40 && child.exitCode === null; attempt += 1) {
    await delay(250);
  }
  if (child.exitCode === null) {
    try {
      process.kill(-child.pid, 'SIGKILL');
    } catch {
      // Already exited between the check and the signal.
    }
  }
});

describe('DOOR-002 — the archive Worker package', () => {
  it('DOOR-002-RESOURCES the production D1 holocron-archive and R2 holocron-files exist and wrangler.jsonc names them', async () => {
    const config = readWranglerConfig();
    const database = config.d1_databases?.find((entry) => entry.binding === 'DB');
    const bucket = config.r2_buckets?.find((entry) => entry.binding === 'FILES');

    expect(database?.database_name, 'the DB binding names the production database').toBe(
      'holocron-archive'
    );
    expect(bucket?.bucket_name, 'the FILES binding names the production bucket').toBe(
      'holocron-files'
    );
    const configuredId = database?.database_id ?? '';
    expect(configuredId, 'wrangler.jsonc holds a database_id').toMatch(/^[0-9a-f-]{36}$/);
    expect(configuredId, 'wrangler.jsonc must not name a placeholder id').not.toBe(
      '00000000-0000-0000-0000-000000000000'
    );

    const info = await execFile(WRANGLER_BIN, ['d1', 'info', 'holocron-archive', '--json']);
    expect(info.code, `wrangler d1 info holocron-archive --json\n${info.stderr}`).toBe(0);
    const answer = JSON.parse(info.stdout) as { name?: string; uuid?: string };
    expect(answer.name).toBe('holocron-archive');
    expect(answer.uuid, 'the account reports a real 36-character database id').toMatch(
      /^[0-9a-f-]{36}$/
    );
    expect(answer.uuid, 'wrangler.jsonc holds the id the account reports').toBe(configuredId);

    const bucketInfo = await execFile(WRANGLER_BIN, ['r2', 'bucket', 'info', 'holocron-files']);
    const bucketOutput = `${bucketInfo.stdout}${bucketInfo.stderr}`;
    expect(bucketInfo.code, `wrangler r2 bucket info holocron-files\n${bucketOutput}`).toBe(0);
    expect(bucketOutput).not.toContain('The specified bucket does not exist');
    expect(bucketInfo.stdout).toMatch(/^name:\s+holocron-files$/m);
  }, 180_000);

  it('DOOR-002-DEFAULT-DENY every path except /mcp answers 404 on the local Worker', async () => {
    const { child, log } = await startDevServer();
    try {
      await waitForDevServer(child, log);

      expect(await statusCodeOf('/')).toBe('404');
      expect(await statusCodeOf('/anything-else')).toBe('404');

      const mcp = await execFile('curl', ['-s', '-w', '\n%{http_code}', `${DEV_ORIGIN}/mcp`]);
      expect(mcp.code, `curl ${DEV_ORIGIN}/mcp\n${mcp.stderr}`).toBe(0);
      const lines = mcp.stdout.trimEnd().split('\n');
      const status = lines[lines.length - 1]?.trim() ?? '';
      const body = lines.slice(0, -1).join('\n');
      expect(status, 'an empty status means the Worker never answered').toMatch(/^\d{3}$/);
      expect(status, '/mcp is served, not denied').not.toBe('404');
      expect(status, "/mcp answers the door's refusal for a keyless call").toBe('401');
      expect(body).toContain('KEY_UNKNOWN');
      expect(log(), 'wrangler dev served the real entry').toMatch(/Ready on/);
    } finally {
      stopDevServer();
    }
  }, 180_000);

  it('DOOR-002-PIN wrangler is pinned to one exact version and the lockfile matches', async () => {
    const pkg = readPackageJson();
    const pinned = pkg.devDependencies?.wrangler;

    expect(pkg.name).toBe('@holocron/archive');
    expect(pinned, 'devDependencies.wrangler exists').not.toBeUndefined();
    expect(pinned).toBe('4.127.1');
    expect(pinned ?? '', 'a caret or any range lets local and preview D1 drift').not.toMatch(
      /^[\^~<>]/
    );

    const version = await execFile(WRANGLER_BIN, ['--version']);
    expect(version.code, version.stderr).toBe(0);
    expect(version.stdout.trim()).toBe('4.127.1');

    const install = await execFile('pnpm', ['install', '--frozen-lockfile'], REPO_ROOT, 180_000);
    const installOutput = `${install.stdout}${install.stderr}`;
    expect(installOutput).not.toContain('ERR_PNPM_OUTDATED_LOCKFILE');
    expect(install.code, `pnpm install --frozen-lockfile\n${installOutput}`).toBe(0);
    // An exit code alone proves nothing: a CLI that quits at a prompt without
    // installing also exits 0.
    expect(installOutput, 'the install ran instead of stopping at a prompt').toMatch(
      /Lockfile is up to date|Already up to date/
    );

    const projects = await execFile('pnpm', ['list', '-r', '--depth', '-1', '--json'], REPO_ROOT);
    expect(projects.code, `pnpm list -r --depth -1 --json\n${projects.stderr}`).toBe(0);
    const names = (JSON.parse(projects.stdout) as Array<{ name?: string }>).map(
      (project) => project.name
    );
    expect(names).toContain('@holocron/archive');
  }, 300_000);

  it('DOOR-002-BINDINGS the deployable config lists the bindings and both vars and no route', async () => {
    const config = readWranglerConfig();
    expect(config.name).toBe('holocron-archive');
    expect(config.main).toBe('src/index.ts');
    expect(config.workers_dev, 'the workers.dev address is the public door').toBe(true);
    expect(config.routes, 'no custom domain and no route in this sprint').toBeUndefined();

    const dryRun = await execFile(WRANGLER_BIN, ['deploy', '--dry-run']);
    const output = `${dryRun.stdout}${dryRun.stderr}`;
    expect(dryRun.code, `wrangler deploy --dry-run\n${output}`).toBe(0);
    expect(output, 'an empty bindings table proves nothing').toMatch(
      /Your Worker has access to the following bindings/
    );

    expect(output).toMatch(/env\.DB\b[^\n]*D1 Database/);
    expect(output).toMatch(/env\.FILES\b[^\n]*R2 Bucket/);
    expect(output).toMatch(/env\.PUBLIC_DOCS_ORIGIN\b[^\n]*https:\/\/docs\.holocrnlib\.com/);

    // wrangler shortens a long var value in this table to 40 characters and an
    // ellipsis, so the printed prefix is matched against the configured
    // address and the address itself must be the /mcp door.
    const doorRow = output.split('\n').find((line) => /env\.DOOR_URL\b/.test(line)) ?? '';
    expect(doorRow, 'the dry run lists the DOOR_URL var').toMatch(/Environment Variable/);
    const printedDoorValue = doorRow.match(/"([^"]*)"/)?.[1] ?? '';
    expect(printedDoorValue, 'wrangler truncated the value').toMatch(/\.\.\.$/);
    expect(config.vars?.DOOR_URL?.startsWith(printedDoorValue.slice(0, -3))).toBe(true);
    expect(config.vars?.DOOR_URL?.endsWith('/mcp')).toBe(true);

    expect(output).not.toContain('mcp.holocrnlib.com');
    expect(output).not.toMatch(/custom domain/i);
    expect(output).not.toMatch(/^\s*route:/im);
    expect(config.vars?.PUBLIC_DOCS_ORIGIN).toBe('https://docs.holocrnlib.com');
  }, 180_000);
});
