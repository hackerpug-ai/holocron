/**
 * LOAD-001 — the rehearsal stack, the D1 REST client and the reset that empties
 * the rehearsal archive again.
 *
 * Three cases, each driving real services:
 *
 * - `LOAD-001-STACK` reads `packages/archive/wrangler.jsonc` as data and then
 *   asks the operator's Cloudflare account, through the pinned wrangler CLI, for
 *   the rehearsal Vectorize index, its three metadata indexes, the rehearsal D1,
 *   the rehearsal bucket, the deployed Worker and the applied migrations.
 * - `LOAD-001-CF-API` builds a throwaway stack with `createPrivateStack(runId)`
 *   and proves the REST client sends bound parameters in one transaction: a
 *   failed two-statement batch commits nothing, a 150,000-byte value travels as
 *   one bound parameter, a wrong token is named `CF_API_AUTH` with no token text,
 *   and `destroy()` leaves no `holocron-archive-it-` name behind.
 * - `LOAD-001-RESET` loads the private stack, runs `resetArchive` on it, and then
 *   proves `bin/holo migrate reset --env production` and `--env preview` refuse
 *   before any request.
 *
 * Gating (never a skip): without `PLATFORM_IT=1` each case throws its named
 * refusal, so an unset gate is a failed task rather than a green no-op. Without a
 * Cloudflare login the account cases fail closed with wrangler's own words.
 *
 * Each case also writes its own log to `.tmp/LOAD-001/<cycle>/<case>.log`, so
 * the read-backs the evidence gate asks for exist on disk as well as in the
 * runner's output. The logs never hold a credential.
 *
 * Run (worktree root):
 *   PLATFORM_IT=1 pnpm vitest run --project integration \
 *     packages/platform/tests/integration/migrate/load-foundation.test.ts \
 *     -t "LOAD-001-STACK"
 */
import { spawn } from 'node:child_process';
import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';
import { type CfApi, CfApiError, createCfApi } from '../../../src/migrate/load/cf-api.ts';
import { DEFAULT_VECTOR_WAIT_MS, resetArchive } from '../../../src/migrate/load/reset.ts';
import { requirePlatformIt } from '../helpers/require-platform-it.ts';
import { createPrivateStack, type PrivateStack } from './harness/private-stack.ts';

requirePlatformIt('LOAD-001 LOAD-001-STACK + LOAD-001-CF-API + LOAD-001-RESET');

const HERE = dirname(fileURLToPath(import.meta.url));
/** This file → migrate → integration → tests → platform → repo root. */
const REPO_ROOT = resolve(HERE, '../../../../..');
const ARCHIVE_DIR = join(REPO_ROOT, 'packages', 'archive');
const WRANGLER_CONFIG = join(ARCHIVE_DIR, 'wrangler.jsonc');
/** The pinned wrangler the archive package installs. */
const WRANGLER_BIN = join(REPO_ROOT, 'node_modules', '.bin', 'wrangler');

/** The rehearsal Worker, and the three resources it owns. */
const WORKER_NAME = 'holocron-archive-rehearsal';
const DATABASE_NAME = 'holocron-archive-rehearsal';
const INDEX_NAME = 'holocron-archive-passages-rehearsal';
const BUCKET_NAME = 'holocron-files-rehearsal';

/** The value the rehearsal door must answer on. */
const DOOR_URL = 'https://holocron-archive-rehearsal.justin-d51.workers.dev/mcp';

/** The preview and production database ids the rehearsal must never reuse. */
const PREVIEW_DATABASE_ID = 'e79af9cc-4b2f-474d-900d-05d55d2a9bd4';
const PRODUCTION_DATABASE_ID = '118d915f-2bfc-4b6c-aae5-8664d4d38925';
/** The preview bucket name the rehearsal block must not name. */
const PREVIEW_BUCKET_NAME = 'holocron-files-preview';

/** Workers AI bge-large-en-v1.5 emits 1024 dimensions; fixed at creation. */
const INDEX_DIMENSIONS = 1024;
const INDEX_METRIC = 'cosine';
/** Decided once, before the first vector lands in the rehearsal index. */
const METADATA_PROPERTIES = ['category', 'research_type', 'status'] as const;

/** DOOR-014's every-minute recovery sweep, restated in the environment. */
const CRONS = ['* * * * *'];

/** The sentence wrangler prints when a remote database is fully migrated. */
const UP_TO_DATE = 'No migrations to apply!';

/** The account every resource lives in: the one wrangler.jsonc pins. */
const ACCOUNT_ID = 'd5110b1895ee190e145c0c8756f49879';

/** The prefix every throwaway resource carries, so a leftover is findable. */
const THROWAWAY_PREFIX = 'holocron-archive-it-';
const THROWAWAY_BUCKET_PREFIX = 'holocron-files-it-';

/** One value big enough to prove the statement cap no longer applies. */
const BIG_VALUE_BYTES = 150_000;

/**
 * How long one `holo migrate reset` may take.
 *
 * The reset waits for the rehearsal index to drain, and that drain is the
 * product's own budget (`DEFAULT_VECTOR_WAIT_MS`, 1,800 s). A CLI ceiling shorter
 * than the budget it is waiting on kills a reset that is working correctly, so
 * this must exceed the reset's own 1,800 s drain budget.
 */
const RESET_TIMEOUT_MS = 1_900_000;

/**
 * How long the private stack may take to build: seven wrangler steps at the
 * harness's own per-step ceiling (`STEP_TIMEOUT_MS`, 600 s).
 */
const STACK_BUILD_TIMEOUT_MS = 600_000 * 7;

/**
 * How long the reset case may take.
 *
 * The case builds the private stack, loads it, waits for its vector, runs the
 * in-process reset twice (each at the product's own drain budget), reads the
 * result back, and runs the CLI reset at its ceiling. A case ceiling shorter than
 * the sum of the calls it makes kills a working case before the product can
 * answer.
 */
const RESET_CASE_TIMEOUT_MS =
  STACK_BUILD_TIMEOUT_MS +
  180_000 * 4 + // the vector insert, the object read-back, and the two refusals
  120_000 + // the wait for the loaded index to read 1
  DEFAULT_VECTOR_WAIT_MS * 2 + // the in-process reset, twice
  RESET_TIMEOUT_MS; // the CLI reset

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
  cwd: string = ARCHIVE_DIR,
  timeoutMs = 180_000
): Promise<RunResult> {
  return new Promise((finish) => {
    const child = spawn(file, [...args], {
      cwd,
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
      stderr += `\n[load-001] ${file} ${args.join(' ')} did not finish in ${timeoutMs}ms`;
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

/** Runs the pinned wrangler CLI from `packages/archive`. */
function wrangler(args: readonly string[], timeoutMs = 180_000): Promise<RunResult> {
  return run(WRANGLER_BIN, args, ARCHIVE_DIR, timeoutMs);
}

/** Runs `bin/holo …` exactly as the operator does. */
function holo(args: readonly string[], timeoutMs = 180_000): Promise<RunResult> {
  return run(join(REPO_ROOT, 'bin', 'holo'), args, REPO_ROOT, timeoutMs);
}

/** Both streams, so a failure message carries wrangler's own words. */
function both(result: RunResult): string {
  return `${result.stdout}${result.stderr}`;
}

/**
 * One case's log: the read-backs land on stdout AND under `.tmp/LOAD-001/`, so
 * the evidence exists after the runner's own buffer is gone. No credential is
 * ever passed to it — the client's messages never carry one.
 */
type CaseLog = (line: string) => void;

function openCaseLog(name: string): CaseLog {
  const logDir = join(REPO_ROOT, '.tmp', 'LOAD-001', process.env.LOAD001_CYCLE ?? 'cycle-1');
  mkdirSync(logDir, { recursive: true });
  const file = join(logDir, `${name}.log`);
  writeFileSync(file, `# LOAD-001 ${name} — ${new Date().toISOString()}\n`);
  return (line: string) => {
    console.log(line);
    appendFileSync(file, `${line}\n`);
  };
}

/**
 * wrangler.jsonc is JSONC. The archive package keeps its comments on their own
 * lines and never uses block comments, so dropping `//`-prefixed lines and
 * trailing commas is enough — the `https://` inside a var value survives.
 */
interface D1Binding {
  binding?: string;
  database_name?: string;
  database_id?: string;
  migrations_dir?: string;
}
interface WranglerEnvironment {
  name?: string;
  workers_dev?: boolean;
  triggers?: { crons?: string[] };
  d1_databases?: D1Binding[];
  r2_buckets?: { binding?: string; bucket_name?: string }[];
  vectorize?: { binding?: string; index_name?: string; remote?: boolean }[];
  ai?: { binding?: string };
  vars?: Record<string, string>;
}
interface WranglerConfig {
  name?: string;
  account_id?: string;
  workers_dev?: boolean;
  d1_databases?: D1Binding[];
  env?: Record<string, WranglerEnvironment>;
}

function readWranglerConfig(): WranglerConfig {
  const raw = readFileSync(WRANGLER_CONFIG, 'utf8');
  const stripped = raw
    .split('\n')
    .filter((line) => !line.trimStart().startsWith('//'))
    .join('\n')
    .replace(/,(\s*[}\]])/g, '$1');
  return JSON.parse(stripped) as WranglerConfig;
}

/**
 * `vectorize list-metadata-index --json` reports `[{ "propertyName": …,
 * "indexType": "String" }]`. The parser accepts the spellings the API is known to
 * use and the case asserts the names and a case-insensitive `string` type.
 */
interface MetadataIndexEntry {
  propertyName?: string;
  property_name?: string;
  indexType?: string;
  type?: string;
  name?: string;
}
function metadataName(entry: MetadataIndexEntry): string {
  return entry.propertyName ?? entry.property_name ?? entry.name ?? '';
}
function metadataType(entry: MetadataIndexEntry): string {
  return (entry.indexType ?? entry.type ?? '').toLowerCase();
}

/** Every stack this file built, so a failed case still deletes its resources. */
const builtStacks = new Set<PrivateStack>();

/** Builds one throwaway stack and remembers it for the sweep in `afterAll`. */
async function buildStack(label: string): Promise<PrivateStack> {
  const runId = `${label}_${process.pid.toString(36)}_${Date.now().toString(36)}`;
  const stack = await createPrivateStack(runId);
  builtStacks.add(stack);
  return stack;
}

/** Deletes a stack and forgets it, so the sweep never deletes twice. */
async function dropStack(stack: PrivateStack): Promise<void> {
  await stack.destroy();
  builtStacks.delete(stack);
}

/** Every name the three `list` commands report, filtered to throwaway prefixes. */
async function leftoverNames(): Promise<string[]> {
  const found: string[] = [];
  const d1 = await wrangler(['d1', 'list', '--json']);
  const vectorize = await wrangler(['vectorize', 'list', '--json']);
  // `wrangler r2 bucket list` has no `--json`; it prints `name:\t<bucket>` per block.
  const buckets = await wrangler(['r2', 'bucket', 'list']);

  for (const [label, result, parse] of [
    ['d1 list', d1, jsonNames],
    ['vectorize list', vectorize, jsonNames],
    ['r2 bucket list', buckets, textBucketNames],
  ] as const) {
    expect(result.code, `wrangler ${label}\n${both(result)}`).toBe(0);
    for (const name of parse(result.stdout, label)) {
      if (name.startsWith(THROWAWAY_PREFIX) || name.startsWith(THROWAWAY_BUCKET_PREFIX)) {
        found.push(name);
      }
    }
  }
  return found;
}

/** The `name` of every JSON object a `--json` listing printed. */
function jsonNames(stdout: string, label: string): string[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(stdout);
  } catch {
    throw new Error(`wrangler ${label} printed no JSON:\n${stdout}`);
  }
  if (!Array.isArray(parsed)) throw new Error(`wrangler ${label} printed no array:\n${stdout}`);
  return (parsed as { name?: unknown }[]).map((entry) => String(entry.name ?? ''));
}

/** The `name:` line every block of `wrangler r2 bucket list` carries. */
function textBucketNames(stdout: string, label: string): string[] {
  const names: string[] = [];
  for (const line of stdout.split('\n')) {
    const match = /^\s*name:\s*(\S+)\s*$/.exec(line);
    if (match?.[1] !== undefined) names.push(match[1]);
  }
  if (names.length === 0 && !/Listing buckets/.test(stdout)) {
    throw new Error(`wrangler ${label} printed no bucket names:\n${stdout}`);
  }
  return names;
}

/** The row counts `reset` must drive to zero — and the key row it must keep. */
type ResetWorldCounts = {
  documents: number;
  passages: number;
  fileObjects: number;
  embeddingJobs: number;
  sources: number;
  tombstones: number;
  clientKeys: number;
};

/**
 * `count(*)` for every table `reset` touches. The table names are literals from
 * this file, never user input; the values a statement carries are always bound.
 */
async function resetWorldCounts(api: CfApi, databaseId: string): Promise<ResetWorldCounts> {
  const one = async (table: string): Promise<number> => {
    const rows = await api.rows<{ n: number }>(databaseId, `SELECT count(*) AS n FROM ${table}`);
    return Number(rows[0]?.n ?? -1);
  };
  return {
    documents: await one('documents'),
    passages: await one('passages'),
    fileObjects: await one('file_objects'),
    embeddingJobs: await one('embedding_jobs'),
    sources: await one('sources'),
    tombstones: await one('vector_tombstones'),
    clientKeys: await one('client_keys'),
  };
}

/**
 * Waits for Vectorize's own asynchronous ingestion to report `expected`.
 * Vectorize is a separate service: an insert returns long before the index
 * counts it, so a case that reads the count immediately would race it.
 */
async function waitForVectorCount(
  api: CfApi,
  indexName: string,
  expected: number,
  log: CaseLog
): Promise<number> {
  const deadline = Date.now() + 120_000;
  for (;;) {
    const { vectorCount } = await api.vectorizeInfo(indexName);
    log(`wrangler vectorize info ${indexName} → vectorCount=${vectorCount}`);
    if (vectorCount === expected) return vectorCount;
    if (Date.now() > deadline) return vectorCount;
    await new Promise((finish) => setTimeout(finish, 2000));
  }
}

afterAll(async () => {
  for (const stack of [...builtStacks]) await dropStack(stack);
}, 600_000);

describe('LOAD-001', () => {
  it('LOAD-001-STACK the rehearsal stack reads back from the account apart from preview and production', async () => {
    requirePlatformIt('LOAD-001-STACK');
    const log = openCaseLog('LOAD-001-STACK');

    // (1) The config, read as data: the whole block, restated.
    const config = readWranglerConfig();
    const rehearsal = config.env?.rehearsal;
    log(`wrangler.jsonc env.rehearsal:\n${JSON.stringify(rehearsal, null, 2)}`);
    expect(rehearsal, 'wrangler.jsonc declares env.rehearsal').toBeDefined();
    const block = rehearsal as WranglerEnvironment;

    expect(block.name, 'the rehearsal Worker is named').toBe(WORKER_NAME);
    expect(block.workers_dev, 'the rehearsal Worker answers on workers.dev').toBe(true);
    expect(block.triggers?.crons, 'DOOR-014s sweep is restated').toEqual(CRONS);

    const database = block.d1_databases?.[0];
    expect(database, 'env.rehearsal binds D1').toBeDefined();
    expect(database?.binding, 'the D1 binding keeps its name').toBe('DB');
    expect(database?.database_name, 'the rehearsal D1 is its own database').toBe(DATABASE_NAME);
    expect(database?.migrations_dir, "the rehearsal D1 carries the door's migrations").toBe(
      'migrations'
    );
    expect(database?.database_id, 'the rehearsal D1 id was written into the block').toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
    );

    const bucket = block.r2_buckets?.[0];
    expect(bucket?.binding, 'the R2 binding keeps its name').toBe('FILES');
    expect(bucket?.bucket_name, 'the rehearsal bucket is its own bucket').toBe(BUCKET_NAME);

    expect(block.vectorize, 'the rehearsal index is bound remotely').toEqual([
      { binding: 'VECTORIZE', index_name: INDEX_NAME, remote: true },
    ]);
    expect(block.ai, 'Workers AI is bound beside it').toEqual({ binding: 'AI' });

    // TC-4: the vars, and no write lock. DOOR_MODE would make every rehearsal
    // write answer ARCHIVE_READ_ONLY.
    expect(block.vars?.DOOR_URL, 'the rehearsal door answers on its own host').toBe(DOOR_URL);
    expect(block.vars?.PUBLIC_DOCS_ORIGIN, 'the reader origin is restated').toBe(
      'https://docs.holocrnlib.com'
    );
    expect(Object.keys(block.vars ?? {}).sort(), 'env.rehearsal holds two vars').toEqual([
      'DOOR_URL',
      'PUBLIC_DOCS_ORIGIN',
    ]);
    expect(JSON.stringify(block), 'no DOOR_MODE anywhere in env.rehearsal').not.toContain(
      'DOOR_MODE'
    );

    // TC-5 / TC-6: never preview's id, never production's id.
    expect(database?.database_id, "the rehearsal D1 is not preview's").not.toBe(
      PREVIEW_DATABASE_ID
    );
    expect(database?.database_id, "the rehearsal D1 is not production's").not.toBe(
      PRODUCTION_DATABASE_ID
    );
    expect(JSON.stringify(block), 'the preview bucket is never named').not.toContain(
      PREVIEW_BUCKET_NAME
    );
    expect(config.account_id, 'the account is the pinned one').toBe(ACCOUNT_ID);

    // (2) The account itself: the index was created at 1024 dimensions cosine.
    const got = await wrangler(['vectorize', 'get', INDEX_NAME, '--json']);
    log(`$ wrangler vectorize get ${INDEX_NAME} --json → exit=${got.code}\n${both(got)}`);
    expect(got.code, `wrangler vectorize get ${INDEX_NAME} --json\n${both(got)}`).toBe(0);
    const shape = JSON.parse(got.stdout) as {
      name?: string;
      config?: { dimensions?: number; metric?: string };
    };
    expect(shape.name, 'the account reports the rehearsal index by name').toBe(INDEX_NAME);
    expect(shape.config?.dimensions, 'the embedding identity is the dimension').toBe(
      INDEX_DIMENSIONS
    );
    expect(shape.config?.metric).toBe(INDEX_METRIC);

    // (3) The three metadata indexes, created before any vector existed.
    const listed = await wrangler(['vectorize', 'list-metadata-index', INDEX_NAME, '--json']);
    log(
      `$ wrangler vectorize list-metadata-index ${INDEX_NAME} --json → exit=${listed.code}\n${both(listed)}`
    );
    expect(
      listed.code,
      `wrangler vectorize list-metadata-index ${INDEX_NAME} --json\n${both(listed)}`
    ).toBe(0);
    const entries = JSON.parse(listed.stdout) as MetadataIndexEntry[];
    const names = entries.map(metadataName).sort();
    expect(names, 'exactly the three decided metadata indexes exist').toEqual([
      ...METADATA_PROPERTIES,
    ]);
    expect(names, 'is_public is never a vector metadata field').not.toContain('is_public');
    for (const entry of entries) {
      expect(metadataType(entry), `${metadataName(entry)} is a string metadata index`).toBe(
        'string'
      );
    }

    // (4) The database exists, and its id is the one the block names.
    const info = await wrangler(['d1', 'info', DATABASE_NAME, '--json']);
    log(`$ wrangler d1 info ${DATABASE_NAME} --json → exit=${info.code}\n${both(info)}`);
    expect(info.code, `wrangler d1 info ${DATABASE_NAME} --json\n${both(info)}`).toBe(0);
    const infoBody = JSON.parse(info.stdout) as { uuid?: string; name?: string };
    expect(infoBody.uuid, 'the account reports the id the block names').toBe(database?.database_id);

    // (5) The bucket exists, and it is the empty one this task created.
    const bucketInfo = await wrangler(['r2', 'bucket', 'info', BUCKET_NAME]);
    log(`$ wrangler r2 bucket info ${BUCKET_NAME} → exit=${bucketInfo.code}\n${both(bucketInfo)}`);
    expect(bucketInfo.code, `wrangler r2 bucket info ${BUCKET_NAME}\n${both(bucketInfo)}`).toBe(0);

    // (6) TC-7: migrations 0001 to 0003 are applied; wrangler says so.
    const migrations = await wrangler([
      'd1',
      'migrations',
      'list',
      'DB',
      '--env',
      'rehearsal',
      '--remote',
    ]);
    log(
      `$ wrangler d1 migrations list DB --env rehearsal --remote → exit=${migrations.code}\n${both(migrations)}`
    );
    expect(migrations.code, `wrangler d1 migrations list\n${both(migrations)}`).toBe(0);
    expect(both(migrations), 'every migration in migrations/ is applied').toContain(UP_TO_DATE);

    // (7) The archive starts empty: the counts are logged, never asserted, so a
    // later gate run that loads the archive does not break this case.
    const rehearsalDatabaseId = database?.database_id;
    if (rehearsalDatabaseId === undefined) throw new Error('env.rehearsal names no D1 id');
    const emptyCounts = await resetWorldCounts(
      createCfApi({ accountId: ACCOUNT_ID }),
      rehearsalDatabaseId
    );
    log(`rehearsal content counts now → ${JSON.stringify(emptyCounts)}`);

    // (8) The Worker is deployed.
    const deployed = await wrangler(['deployments', 'status', '--name', WORKER_NAME, '--json']);
    log(
      `$ wrangler deployments status --name ${WORKER_NAME} --json → exit=${deployed.code}\n${both(deployed)}`
    );
    expect(
      deployed.code,
      `wrangler deployments status --name ${WORKER_NAME} --json\n${both(deployed)}`
    ).toBe(0);
  }, 900_000);

  it('LOAD-001-CF-API a bound 150 KB value lands whole, a failed batch commits nothing, and the factory leaves nothing behind', async () => {
    requirePlatformIt('LOAD-001-CF-API');
    const log = openCaseLog('LOAD-001-CF-API');
    const stack = await buildStack('cfapi');
    log(
      `private stack: d1=${stack.databaseName} id=${stack.databaseId} index=${stack.indexName} bucket=${stack.bucketName}`
    );

    try {
      const api = createCfApi({ accountId: stack.accountId });
      const big = 'x'.repeat(BIG_VALUE_BYTES);
      const insert = (id: string, body: string) => ({
        sql: 'INSERT INTO documents (id, title, content, created_at) VALUES (?, ?, ?, ?)',
        params: [id, `title-${id}`, body, '2026-11-08T00:00:00.000Z'],
      });

      // TC-8 / TC-9 — the batch whose second statement repeats the first row's
      // primary key. One transaction: the first row must not survive.
      const failure = await api
        .batch(stack.databaseId, [insert('it-doc-1', big), insert('it-doc-1', big)])
        .then(
          () => null,
          (error: unknown) => error as CfApiError
        );
      log(`failed batch → ${failure?.message ?? '(no failure raised)'}`);
      expect(failure, 'a repeated primary key fails the batch').toBeInstanceOf(CfApiError);
      expect(failure?.message, 'the failure names the constraint').toContain(
        'UNIQUE constraint failed: documents.id'
      );

      const afterFailure = await api.rows<{ n: number }>(
        stack.databaseId,
        'SELECT count(*) AS n FROM documents'
      );
      log(
        `SELECT count(*) AS n FROM documents after the failed batch → ${JSON.stringify(afterFailure)}`
      );
      expect(Number(afterFailure[0]?.n), 'the failed batch committed nothing').toBe(0);

      // TC-10 — one 150,000-byte value as ONE bound parameter.
      await api.batch(stack.databaseId, [insert('it-doc-big', big)]);
      const bytes = await api.rows<{ bytes: number }>(
        stack.databaseId,
        'SELECT length(CAST(content AS BLOB)) AS bytes FROM documents WHERE id = ?',
        ['it-doc-big']
      );
      log(`SELECT length(CAST(content AS BLOB)) AS bytes → ${JSON.stringify(bytes)}`);
      expect(Number(bytes[0]?.bytes), 'the whole 150,000 bytes round-trip').toBe(BIG_VALUE_BYTES);

      // TC-11 / TC-12 — a wrong token is named, and never printed.
      const wrongToken = 'not-a-token-0123456789abcdef';
      const wrong = createCfApi({ accountId: stack.accountId, token: wrongToken });
      const authFailure = await wrong.rows(stack.databaseId, 'SELECT 1 AS one').then(
        () => null,
        (error: unknown) => error as CfApiError
      );
      log(`wrong token → ${authFailure?.message ?? '(no failure raised)'}`);
      expect(authFailure, 'a wrong token fails closed').toBeInstanceOf(CfApiError);
      expect(authFailure?.message, 'the failure is named CF_API_AUTH').toContain('CF_API_AUTH');
      expect(authFailure?.message, 'the token text never appears').not.toContain(wrongToken);
    } finally {
      await dropStack(stack);
    }

    // TC-13 — nothing this factory built is listed afterwards.
    const leftovers = await leftoverNames();
    log(`throwaway names after destroy() → ${JSON.stringify(leftovers)}`);
    expect(leftovers, 'no holocron-archive-it- name survives destroy()').toEqual([]);
  }, 900_000);

  it('LOAD-001-RESET a loaded archive is emptied in the order that leaves no tombstone, keeps its client key, and the other environments are refused', {
    timeout: RESET_CASE_TIMEOUT_MS,
  }, async () => {
    requirePlatformIt('LOAD-001-RESET');
    const log = openCaseLog('LOAD-001-RESET');
    const stack = await buildStack('reset');
    log(
      `private stack: d1=${stack.databaseName} id=${stack.databaseId} index=${stack.indexName} bucket=${stack.bucketName}`
    );

    try {
      const api = createCfApi({ accountId: stack.accountId });

      // `reset_world`: 3 documents, 5 passages, 1 file object with its bucket
      // object, 1 embedding job, 1 vector and 1 client key.
      const passageIds = ['passage-1', 'passage-2', 'passage-3', 'passage-4', 'passage-5'];
      const contentHash = 'a'.repeat(64);
      const objectKey = `files/${contentHash}`;
      const createdAt = '2026-11-08T00:00:00.000Z';

      await api.batch(stack.databaseId, [
        {
          sql: 'INSERT INTO documents (id, title, content, status, created_at) VALUES (?, ?, ?, ?, ?)',
          params: ['doc-1', 'one', 'first', 'ready', createdAt],
        },
        {
          sql: 'INSERT INTO documents (id, title, content, status, created_at) VALUES (?, ?, ?, ?, ?)',
          params: ['doc-2', 'two', 'second', 'ready', createdAt],
        },
        {
          sql: 'INSERT INTO documents (id, title, content, status, created_at) VALUES (?, ?, ?, ?, ?)',
          params: ['doc-3', 'three', 'third', 'ready', createdAt],
        },
        {
          sql: 'INSERT INTO sources (id, document_id, source_kind, title, created_at) VALUES (?, ?, ?, ?, ?)',
          params: ['source-1', 'doc-1', 'document', 'the only source', createdAt],
        },
        ...passageIds.map((id, index) => ({
          sql: 'INSERT INTO passages (id, source_id, document_id, ordinal, text, created_at) VALUES (?, ?, ?, ?, ?, ?)',
          params: [id, 'source-1', 'doc-1', index, `passage ${id}`, createdAt],
        })),
        {
          sql: 'INSERT INTO file_objects (id, content_hash, mime_type, byte_size, r2_key, original_name, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
          params: ['file-1', contentHash, 'text/plain', 5, objectKey, 'the-figure.txt', createdAt],
        },
        {
          sql: 'INSERT INTO embedding_jobs (id, documentId, documentRevision, embeddingSpaceRevision, status, createdAt) VALUES (?, ?, ?, ?, ?, ?)',
          params: ['job-1', 'doc-1', 1, 'space-1', 'pending', createdAt],
        },
        {
          sql: 'INSERT INTO client_keys (clientId, name, scopes, key_hash, key_hint) VALUES (?, ?, ?, ?, ?)',
          params: ['key-1', 'load-001 read key', '["archive:read"]', 'b'.repeat(64), 'holo_…0000'],
        },
      ]);

      // The object the D1 row names, and one vector for a passage.
      const payloadPath = join(stack.scratchDir, 'payload.txt');
      writeFileSync(payloadPath, 'hello', 'utf8');
      await api.r2Put(stack.bucketName, objectKey, payloadPath);

      const vectorPath = join(stack.scratchDir, 'vectors.ndjson');
      const values = Array.from({ length: INDEX_DIMENSIONS }, (_, index) => ((index % 7) + 1) / 10);
      writeFileSync(
        vectorPath,
        `${JSON.stringify({ id: passageIds[0], values, metadata: { status: 'ready' } })}\n`,
        'utf8'
      );
      const inserted = await wrangler([
        'vectorize',
        'insert',
        stack.indexName,
        '--file',
        vectorPath,
      ]);
      log(
        `$ wrangler vectorize insert ${stack.indexName} --file … → exit=${inserted.code}\n${both(inserted)}`
      );
      expect(inserted.code, `wrangler vectorize insert\n${both(inserted)}`).toBe(0);

      // Vectorize ingests asynchronously; wait for the loaded index to read 1.
      const loaded = await waitForVectorCount(api, stack.indexName, 1, log);
      expect(loaded, 'the loaded index holds its one vector').toBe(1);

      const before = await resetWorldCounts(api, stack.databaseId);
      log(`before reset → ${JSON.stringify(before)}`);
      expect(before.documents).toBe(3);
      expect(before.passages).toBe(5);
      expect(before.fileObjects).toBe(1);
      expect(before.embeddingJobs).toBe(1);
      expect(before.clientKeys).toBe(1);

      // The reset itself.
      const countsAfter = await resetArchive(stack.target, { api, log });
      log(`resetArchive → ${JSON.stringify(countsAfter)}`);

      // TC-14: every content table, and the tombstone table, count 0.
      const after = await resetWorldCounts(api, stack.databaseId);
      log(`after reset → ${JSON.stringify(after)}`);
      expect(after.documents, 'documents emptied').toBe(0);
      expect(after.passages, 'passages emptied').toBe(0);
      expect(after.fileObjects, 'file_objects emptied').toBe(0);
      expect(after.embeddingJobs, 'embedding_jobs emptied').toBe(0);
      expect(after.sources, 'sources emptied').toBe(0);
      expect(after.tombstones, 'no tombstone is left behind').toBe(0);

      // TC-16: the read key survives.
      expect(after.clientKeys, 'client_keys keeps its row').toBe(1);

      // TC-15: the index reads 0 when the reset returns.
      const info = await api.vectorizeInfo(stack.indexName);
      log(
        `after reset: wrangler vectorize info ${stack.indexName} → vectorCount=${info.vectorCount}`
      );
      expect(info.vectorCount, 'the index reads 0 vectors').toBe(0);

      // The bucket object the D1 row named is gone.
      const fetched = await wrangler([
        'r2',
        'object',
        'get',
        `${stack.bucketName}/${objectKey}`,
        '--file',
        join(stack.scratchDir, 'fetched.txt'),
        '--remote',
      ]);
      log(
        `$ wrangler r2 object get ${stack.bucketName}/${objectKey} → exit=${fetched.code}\n${both(fetched)}`
      );
      expect(fetched.code, 'the object is gone from the bucket').not.toBe(0);

      // A second reset is a no-op, not a failure.
      const again = await resetArchive(stack.target, { api, log });
      log(`resetArchive (second run) → ${JSON.stringify(again)}`);
      expect(again.vectors, 'a second reset finds nothing to delete').toBe(0);
    } finally {
      await dropStack(stack);
    }

    // TC-17 / TC-18: both other environments are refused before a request.
    for (const environment of ['production', 'preview']) {
      const refused = await holo(['migrate', 'reset', '--env', environment]);
      log(`$ bin/holo migrate reset --env ${environment} → exit=${refused.code}\n${both(refused)}`);
      expect(refused.code, `--env ${environment} is refused with exit 2`).toBe(2);
      expect(both(refused), 'the refusal names the one permitted archive').toContain(
        'only the rehearsal archive can be emptied'
      );
    }

    // The command exists, and it empties the rehearsal archive it names.
    const rehearsal = await holo(['migrate', 'reset', '--env', 'rehearsal'], RESET_TIMEOUT_MS);
    log(`$ bin/holo migrate reset --env rehearsal → exit=${rehearsal.code}\n${both(rehearsal)}`);
    expect(rehearsal.code, 'the rehearsal reset runs').toBe(0);
    expect(rehearsal.stdout, 'the success line names every count').toContain(
      'rehearsal archive emptied: documents'
    );
  });
});
