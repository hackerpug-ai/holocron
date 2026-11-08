/**
 * `createPrivateStack(runId)` — the throwaway Cloudflare stack every LOAD proof
 * builds for itself, so no case ever writes to the rehearsal, preview or
 * production archive.
 *
 * One stack is three real resources on the operator's account, named so a
 * leftover is findable by prefix and deletable by one sweep:
 *
 * - D1 `holocron-archive-it-<run>`, carrying migrations 0001 to 0003 of
 *   `packages/archive/migrations/` (applied by `wrangler d1 migrations apply
 *   --remote` against a config this factory writes into the run's own
 *   directory, so the package's own `wrangler.jsonc` is never touched);
 * - Vectorize `holocron-archive-it-<run>` at 1024 dimensions, cosine, with the
 *   three metadata indexes `category`, `research_type` and `status` created
 *   before the first vector exists;
 * - R2 `holocron-files-it-<run>`, empty.
 *
 * `destroy()` deletes all three, and it is called for every stack in `afterAll`
 * as well as by the case that built it. Deletion is not best-effort: a resource
 * that refuses deletion is reported with wrangler's own words, because a silent
 * leftover is exactly what the evidence gate forbids.
 *
 * Nothing here is mocked. Every step is the pinned wrangler CLI in a real child
 * process against the real account.
 */
import { spawn } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { type ArchiveTarget, readArchiveConfig } from '../../../../src/migrate/load/cf-api.ts';

const HERE = dirname(fileURLToPath(import.meta.url));
/** harness → migrate → integration → tests → platform → repo root. */
const REPO_ROOT = resolve(HERE, '../../../../../..');
const ARCHIVE_DIR = join(REPO_ROOT, 'packages', 'archive');
const MIGRATIONS_DIR = join(ARCHIVE_DIR, 'migrations');
const WRANGLER_BIN = join(REPO_ROOT, 'node_modules', '.bin', 'wrangler');
/** Where this factory's per-run scratch files (and its temp config) live. */
const SCRATCH_ROOT = join(REPO_ROOT, '.tmp', 'LOAD-001', 'private-stacks');

/** How long one create/apply/delete step may take. */
const STEP_TIMEOUT_MS = 600_000;

/** Workers AI bge-large-en-v1.5 emits 1024 dimensions; fixed at creation. */
const INDEX_DIMENSIONS = 1024;
const INDEX_METRIC = 'cosine';
/** Decided once, before the first vector: the three metadata indexes. */
const METADATA_PROPERTIES = ['category', 'research_type', 'status'] as const;

/** A throwaway stack and the one call that removes it. */
export type PrivateStack = {
  /** The slug this stack's names are built from. */
  run: string;
  databaseName: string;
  databaseId: string;
  indexName: string;
  bucketName: string;
  accountId: string;
  /** The same stack in the shape `resetArchive` takes. */
  target: ArchiveTarget;
  /** The run's own scratch directory, removed by `destroy()`. */
  scratchDir: string;
  /** Deletes the D1, the index and the bucket. Idempotent. */
  destroy(): Promise<void>;
};

interface RunResult {
  code: number;
  stdout: string;
  stderr: string;
}

/** Runs the pinned wrangler from `packages/archive`; stdin is closed. */
function wrangler(args: readonly string[], timeoutMs = STEP_TIMEOUT_MS): Promise<RunResult> {
  return new Promise((finish) => {
    const child = spawn(WRANGLER_BIN, [...args], {
      cwd: ARCHIVE_DIR,
      env: { ...process.env, CI: '1', WRANGLER_SEND_METRICS: 'false' },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    let settled = false;
    const done = (result: RunResult): void => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      finish(result);
    };
    const timer = setTimeout(() => {
      stderr += `\n[private-stack] wrangler ${args.join(' ')} did not finish in ${timeoutMs}ms`;
      try {
        child.kill('SIGKILL');
      } catch {
        // Already gone.
      }
      done({ code: -1, stdout, stderr });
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
      done({ code: -1, stdout, stderr: `${stderr}${error.message}` });
    });
    child.on('close', (code) => {
      done({ code: code ?? -1, stdout, stderr });
    });
  });
}

/** One wrangler step that must succeed; its own words are the failure. */
async function step(label: string, args: readonly string[]): Promise<string> {
  const result = await wrangler(args);
  if (result.code !== 0) {
    const detail = `${result.stdout}\n${result.stderr}`
      .split('\n')
      .map((line) => line.trim())
      .filter((line) => line !== '' && !line.startsWith('🪵'))
      .slice(-8)
      .join(' | ');
    throw new Error(`private stack: ${label} failed (wrangler ${args.join(' ')}): ${detail}`);
  }
  return result.stdout;
}

/** A run id as a resource-name suffix: lowercase letters, digits and hyphens. */
function runSlug(runId: string): string {
  const slug = runId
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  if (slug.length === 0) throw new Error('createPrivateStack: runId names no run');
  return slug.slice(0, 40);
}

/** The D1 id `wrangler d1 create` printed, or a refusal naming its output. */
function createdDatabaseId(stdout: string): string {
  const match = /"database_id":\s*"([0-9a-f-]{36})"/.exec(stdout);
  const id = match?.[1];
  if (id === undefined) {
    throw new Error(`private stack: wrangler d1 create printed no database_id:\n${stdout}`);
  }
  return id;
}

/**
 * Builds one throwaway stack.
 *
 * Order matters: the database is created first (its id selects the stack), the
 * three metadata indexes are created before any vector can exist (Vectorize only
 * indexes metadata for vectors written after the index is created), and the
 * migrations are applied before the stack is handed back, so a case never sees a
 * half-built archive.
 *
 * @throws when any create/apply step refuses — the refusal is wrangler's own.
 */
export async function createPrivateStack(runId: string): Promise<PrivateStack> {
  const run = runSlug(runId);
  const databaseName = `holocron-archive-it-${run}`;
  const indexName = `holocron-archive-it-${run}`;
  const bucketName = `holocron-files-it-${run}`;
  const scratchDir = join(SCRATCH_ROOT, run);
  mkdirSync(scratchDir, { recursive: true });

  const accountId = readArchiveConfig().accountId;

  const destroy = async (): Promise<void> => {
    // Fixed order, and every step is attempted: the bucket first (it refuses to
    // delete while it still holds objects), then the index, then the database. A
    // resource this run never created answers "not found" and is not a failure;
    // anything else is collected and reported, because a silent leftover is the
    // one thing the evidence gate forbids.
    const failures: string[] = [];
    const attempt = async (args: readonly string[]): Promise<void> => {
      const result = await wrangler(args);
      if (
        result.code !== 0 &&
        !/not found|does not exist|No such/i.test(`${result.stdout}${result.stderr}`)
      ) {
        failures.push(
          `${args.join(' ')} exited ${String(result.code)}: ${`${result.stdout}${result.stderr}`
            .split('\n')
            .map((line) => line.trim())
            .filter((line) => line !== '')
            .slice(-4)
            .join(' | ')}`
        );
      }
    };
    await attempt(['r2', 'bucket', 'delete', bucketName]);
    await attempt(['vectorize', 'delete', indexName, '-y']);
    await attempt(['d1', 'delete', databaseName, '-y']);
    rmSync(scratchDir, { recursive: true, force: true });
    if (failures.length > 0) {
      throw new Error(
        `private stack ${run}: destroy() could not delete every resource:\n${failures.join('\n')}`
      );
    }
  };

  try {
    const database = await step('d1 create', ['d1', 'create', databaseName]);
    const databaseId = createdDatabaseId(database);

    // A config of this run's own: the package's wrangler.jsonc is never edited,
    // and `migrations_dir` is absolute so the file can live outside the package.
    const configPath = join(scratchDir, 'wrangler.jsonc');
    writeFileSync(
      configPath,
      `${JSON.stringify(
        {
          name: databaseName,
          compatibility_date: '2026-07-22',
          d1_databases: [
            {
              binding: 'DB',
              database_name: databaseName,
              database_id: databaseId,
              migrations_dir: MIGRATIONS_DIR,
            },
          ],
        },
        null,
        2
      )}\n`,
      'utf8'
    );

    await step('d1 migrations apply', [
      'd1',
      'migrations',
      'apply',
      'DB',
      '--remote',
      '--config',
      configPath,
    ]);

    await step('vectorize create', [
      'vectorize',
      'create',
      indexName,
      `--dimensions=${INDEX_DIMENSIONS}`,
      `--metric=${INDEX_METRIC}`,
    ]);

    for (const property of METADATA_PROPERTIES) {
      await step(`vectorize create-metadata-index ${property}`, [
        'vectorize',
        'create-metadata-index',
        indexName,
        `--propertyName=${property}`,
        '--type=string',
      ]);
    }

    await step('r2 bucket create', ['r2', 'bucket', 'create', bucketName]);

    const target: ArchiveTarget = {
      label: run,
      accountId,
      databaseName,
      databaseId,
      indexName,
      bucketName,
    };

    return {
      run,
      databaseName,
      databaseId,
      indexName,
      bucketName,
      accountId,
      target,
      scratchDir,
      destroy,
    };
  } catch (error) {
    // A stack that failed to build must not be left on the account.
    await destroy().catch((failure: unknown) => {
      const message = failure instanceof Error ? failure.message : String(failure);
      throw new Error(`${(error as Error).message}\nAND its cleanup failed: ${message}`);
    });
    throw error;
  }
}
