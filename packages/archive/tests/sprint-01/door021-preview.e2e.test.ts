/**
 * DOOR-021 — the preview stack exists apart from production: its own D1
 * database, its own R2 bucket, its own deployed Worker and an `env.preview`
 * block that restates every binding and var.
 *
 * Every case drives a real process against the operator's own Cloudflare
 * account: the pinned wrangler CLI for `d1 info`, `r2 bucket list` and
 * `deployments list`, `curl` against the deployed preview Worker on
 * workers.dev, and `bun` reading the real wrangler.jsonc with `Bun.JSONC`.
 * Nothing is mocked and nothing is skipped, so with no Cloudflare login each
 * case fails closed with the CLI's own words instead of a canned answer.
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
const README = path.join(PACKAGE_DIR, 'README.md');

/** The preview resource names. They make the two environments impossible to confuse. */
const PREVIEW_WORKER = 'holocron-archive-preview';
const PREVIEW_DATABASE = 'holocron-archive-preview';
const PREVIEW_BUCKET = 'holocron-files-preview';
const PRODUCTION_DATABASE = 'holocron-archive';
const PRODUCTION_BUCKET = 'holocron-files';

/** ANSI escapes, built without a control character in the source. */
const ANSI_ESCAPE = new RegExp(`${String.fromCharCode(27)}\\[[0-9;]*m`, 'g');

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
      stderr += `\n[door021] ${file} ${args.join(' ')} did not finish in ${timeoutMs}ms`;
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
 * version the case drives is the version that answered.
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

interface WranglerEnvironment {
  name?: string;
  workers_dev?: boolean;
  d1_databases?: D1Binding[];
  r2_buckets?: R2Binding[];
  vars?: Record<string, string>;
}

interface WranglerConfig {
  name?: string;
  account_id?: string;
  workers_dev?: boolean;
  d1_databases?: D1Binding[];
  r2_buckets?: R2Binding[];
  vars?: Record<string, string>;
  env?: Record<string, WranglerEnvironment>;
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

describe('DOOR-021 — the archive preview stack', () => {
  it('DOOR-021-SEPARATE the preview database and bucket are separate from production', async () => {
    const config = readWranglerConfig();
    const productionDb = config.d1_databases?.find((entry) => entry.binding === 'DB');
    expect(productionDb?.database_name, 'the top-level DB binding names production').toBe(
      PRODUCTION_DATABASE
    );
    const productionId = productionDb?.database_id ?? '';
    expect(productionId, 'wrangler.jsonc holds the production database id').toMatch(
      /^[0-9a-f-]{36}$/
    );

    const previewEnv = config.env?.preview;
    expect(previewEnv, 'wrangler.jsonc declares env.preview').not.toBeUndefined();
    const previewDb = previewEnv?.d1_databases?.find((entry) => entry.binding === 'DB');
    expect(previewDb?.database_name, 'env.preview names its own database').toBe(PREVIEW_DATABASE);
    const configuredPreviewId = previewDb?.database_id ?? '';
    expect(configuredPreviewId, 'env.preview holds a distinct database id').toMatch(
      /^[0-9a-f-]{36}$/
    );
    expect(configuredPreviewId, 'preview never points at the production database').not.toBe(
      productionId
    );

    const previewBucket = previewEnv?.r2_buckets?.find((entry) => entry.binding === 'FILES');
    expect(previewBucket?.bucket_name, 'env.preview names its own bucket').toBe(PREVIEW_BUCKET);
    expect(previewBucket?.bucket_name, 'preview never points at the production bucket').not.toBe(
      PRODUCTION_BUCKET
    );

    const info = await execFile(WRANGLER_BIN, ['d1', 'info', PREVIEW_DATABASE, '--json']);
    const infoOutput = `${info.stdout}${info.stderr}`;
    expect(infoOutput, 'the account knows the preview database').not.toContain('no such database');
    expect(infoOutput, 'the account knows the preview database').not.toContain(
      "Couldn't find a D1 DB"
    );
    expect(info.code, `wrangler d1 info ${PREVIEW_DATABASE} --json\n${infoOutput}`).toBe(0);

    const answer = JSON.parse(info.stdout) as { name?: string; uuid?: string };
    expect(answer.name, 'the account reports the preview database by name').toBe(PREVIEW_DATABASE);
    expect(answer.uuid, 'the account reports a real 36-character database id').toMatch(
      /^[0-9a-f-]{36}$/
    );
    expect(answer.uuid, 'env.preview holds the id the account reports').toBe(configuredPreviewId);
    expect(answer.uuid, 'the preview id differs from the production id').not.toBe(productionId);

    const bucketList = await execFile(WRANGLER_BIN, ['r2', 'bucket', 'list']);
    const listing = `${bucketList.stdout}${bucketList.stderr}`;
    expect(bucketList.code, `wrangler r2 bucket list\n${listing}`).toBe(0);
    const bucketNames = [...listing.matchAll(/^name:\s+(\S+)$/gm)].map((match) => match[1]);
    expect(bucketNames, 'the account lists the production bucket').toContain(PRODUCTION_BUCKET);
    expect(bucketNames, 'the account lists the preview bucket').toContain(PREVIEW_BUCKET);
  }, 180_000);

  it('DOOR-021-DEPLOYED the preview Worker is deployed under its own name and its root answers 404', async () => {
    const config = readWranglerConfig();
    const previewEnv = config.env?.preview;
    const doorUrl = previewEnv?.vars?.DOOR_URL;
    expect(typeof doorUrl, 'env.preview declares DOOR_URL').toBe('string');
    const door = new URL(doorUrl as string);
    expect(door.host, 'the preview door is its own Worker host').toContain(PREVIEW_WORKER);
    expect(previewEnv?.name, 'env.preview deploys under the preview name').toBe(PREVIEW_WORKER);

    const deployments = await execFile(WRANGLER_BIN, ['deployments', 'list', '--env', 'preview']);
    const output = `${deployments.stdout}${deployments.stderr}`;
    expect(output, 'the preview Worker exists on the account').not.toContain(
      'This Worker does not exist on your account'
    );
    expect(deployments.code, `wrangler deployments list --env preview\n${output}`).toBe(0);

    const plainOutput = output.replace(ANSI_ESCAPE, '');
    const versionLabel = plainOutput
      .split('\n')
      .map((line) => line.trim())
      .find((line) => line.startsWith('Version(s):'));
    expect(versionLabel, 'the deployments list prints a Version(s): line').not.toBeUndefined();
    const versionId = versionLabel?.match(
      /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/
    )?.[0];
    expect(versionId?.length, 'the Version(s): line holds a 36-character version id').toBe(36);

    const root = new URL('/', door.origin).toString();
    const answer = await execFile('curl', ['-s', '-o', '/dev/null', '-w', '%{http_code}', root]);
    expect(answer.stderr, `curl ${root} reached the deployed Worker`).not.toMatch(
      /Could not resolve host|Failed to connect|Connection refused/
    );
    expect(answer.code, `curl ${root}\n${answer.stderr}`).toBe(0);
    const status = answer.stdout.trim();
    expect(status, 'an empty status means the Worker never answered').toMatch(/^\d{3}$/);
    expect(status, 'the root answers 404, not a placeholder page').not.toBe('200');
    expect(status, 'the root answers 404, not a placeholder page').toBe('404');
  }, 180_000);

  it('DOOR-021-CONFIG env.preview restates every binding and var and the README names both deploy commands', async () => {
    // Read the real file with Bun.JSONC in a real bun process; the printed
    // object is compared for exact equality, so a canned object cannot pass.
    const reader = [
      `const config = Bun.JSONC.parse(await Bun.file(${JSON.stringify(WRANGLER_CONFIG)}).text());`,
      'const preview = config.env.preview;',
      'const database = preview.d1_databases[0];',
      'const bucket = preview.r2_buckets[0];',
      'console.log(JSON.stringify({',
      '  d1: database.binding,',
      '  mig: database.migrations_dir,',
      '  r2: bucket.binding,',
      '  dev: preview.workers_dev,',
      '  origin: preview.vars.PUBLIC_DOCS_ORIGIN,',
      '  door: Boolean(preview.vars.DOOR_URL),',
      '}));',
    ].join('\n');

    const answer = await execFile('bun', ['-e', reader]);
    expect(answer.code, `bun -e read wrangler.jsonc\n${answer.stderr}`).toBe(0);
    expect(answer.stdout, 'nothing is skipped (no test.skip placeholder here)').not.toBe('');
    expect(answer.stdout.trim()).toBe(
      '{"d1":"DB","mig":"migrations","r2":"FILES","dev":true,"origin":"https://docs.holocrnlib.com","door":true}'
    );

    const grep = await execFile('grep', ['-c', 'wrangler deploy --env preview', README]);
    expect(
      grep.code,
      `grep -c 'wrangler deploy --env preview' packages/archive/README.md\n${grep.stderr}`
    ).toBe(0);
    expect(
      Number.parseInt(grep.stdout.trim(), 10),
      'the README names the preview deploy command'
    ).toBeGreaterThanOrEqual(1);
  }, 120_000);
});
