/**
 * The lane fixture world: the old system's own data model, filled by the old
 * system's own tools.
 *
 * `buildFixtureWorld(runDir)` builds exactly what every MOVE proof reads:
 *
 * 1. a throwaway Postgres 18 cluster under `<runDir>/pg` (local-cluster.ts),
 *    loopback only, with its socket inside the run directory;
 * 2. the database `holocron_test_migrate_<run>` on that cluster;
 * 3. the old system's schema — `bin/holo db:migrate`, the same migration set
 *    the old server runs;
 * 4. the old system's content — `bin/holo seed:e2e --reset --search-corpus`,
 *    which pins the 200-document search world, its sources and passages, its
 *    embedded passages, the three committed PNG file objects under
 *    `<runDir>/blobs/<aa>/<bb>/<sha256>`, the standing conversations, chat
 *    messages, citations, share tokens, retired-workload rows and empty queue
 *    bookkeeping tables.
 *
 * Two rules this harness does NOT bend:
 *
 * - Nothing is written by SQL. Every row comes from the old system's own CLI, so
 *   a lane that reads the fixture world reads what the old product really
 *   produces.
 * - Nothing is skipped. When the fleet's `embed` role is down the seed refuses
 *   before writing a row, and that refusal fails the test without echoing its output; there is no zero-vector fallback and no skip path here.
 *
 * `HOLO_DANGEROUS_ALLOW_PROD_DB=1` reaches ONLY the two seed child processes
 * below, both pointed at this run's private loopback cluster — never the runner
 * under test, and never another process in the suite.
 */
import { execFile } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { constants } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import postgres from 'postgres';
import { type LocalCluster, startCluster } from '../../../../src/migrate/local-cluster.ts';
import { SNAPSHOT_BLOBS_DIR } from '../../../../src/migrate/snapshot-layout.ts';

const execFileAsync = promisify(execFile);

/** The repository root: this file → harness → migrate → integration → tests → platform → repo. */
const HERE = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(HERE, '../../../../../..');

/** Where the operator CLI lives, run exactly as the operator runs it. */
const HOLO = join(REPO_ROOT, 'bin', 'holo');

/** The candidate CLI entrypoint; an inherited `HOLO_CLI` must never redirect it. */
const HOLO_TS = join(REPO_ROOT, 'packages/platform/src/cli/holo.ts');

/** Remove every inherited libpq target variable, so the URL is the real target. */
function deleteInheritedPgTargets(env: NodeJS.ProcessEnv): void {
  for (const name of Object.keys(env)) {
    if (/^PG[A-Z]/.test(name)) delete env[name];
  }
}

/**
 * The exact environment both fixture children receive.
 *
 * The pin is applied AFTER the inherited environment and after `extraEnv`, so a
 * parent `HOLO_CLI`, `HOLO_PRIMARY_ROOT`, `HOLO_REPO_ROOT` or `PG*` value can
 * never run another checkout's CLI or redirect the connection. `buildFixtureWorld`
 * passes this same object to `db:migrate` and `seed:e2e`.
 */
export function fixtureWorldChildEnv(options: {
  databaseUrl: string;
  blobDir: string;
  extraEnv?: NodeJS.ProcessEnv;
}): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...process.env, ...options.extraEnv };
  delete env.HOLO_PRIMARY_ROOT;
  delete env.HOLO_REPO_ROOT;
  // The migration directory is part of the candidate: an inherited override
  // could replay another tree's schema under this checkout's CLI.
  delete env.HOLO_MIGRATIONS_DIR;
  // `bin/holo` runs `"${BUN_BIN:-bun}"`. An inherited interpreter override would
  // run a different launcher, so drop it and let the wrapper use this machine's Bun.
  delete env.BUN_BIN;
  deleteInheritedPgTargets(env);
  env.HOLO_CLI = HOLO_TS;
  // The two seed children below are the only processes that get this, and
  // both point at this run's private loopback cluster.
  env.HOLO_DANGEROUS_ALLOW_PROD_DB = '1';
  env.DATABASE_URL = options.databaseUrl;
  env.DATABASE_URL_OWNER = options.databaseUrl;
  env.HOLO_BLOB_ROOT = options.blobDir;
  return env;
}

/** How long one seed child process may take: 200 documents plus their embeddings. */
const SEED_TIMEOUT_MS = 900_000;

/** How long db:migrate may take on a cold cluster. */
const MIGRATE_TIMEOUT_MS = 300_000;

/** A fixture world: the cluster, the database on it, the blob root and how to stop it. */
export type FixtureWorld = {
  /** `postgres://postgres@127.0.0.1:<port>/holocron_test_migrate_<run>`. */
  databaseUrl: string;
  /** `<runDir>/blobs` — where the old system's own seed wrote the PNG bytes. */
  blobDir: string;
  /** The database's name, so a refusal can name it. */
  database: string;
  /** The cluster's data directory, so a test can prove no postmaster survived. */
  dataDir: string;
  /** Stop the cluster. Idempotent. */
  stop(): Promise<void>;
};

/** The run name: lowercase, digits and underscores only, so it is a legal database suffix. */
function runSlug(runId: string): string {
  const slug = runId
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  if (slug.length === 0) throw new Error('buildFixtureWorld: runId names no run');
  return slug.slice(0, 40);
}

/** Setup children can emit secrets we do not yet know. Only stage and exit metadata are public. */
type SetupStage = 'db:migrate' | 'seed:e2e' | 'snapshot' | 'reset' | 'rehearse' | 'clients issue';
export class SetupFailure extends Error {}

export function requireSetupSuccess(stage: SetupStage, status: unknown, signal?: unknown): void {
  if (status === 0) return;
  if (typeof status === 'number' && Number.isInteger(status) && status >= 0)
    throw new SetupFailure(`${stage} exited ${status}`);
  if (typeof signal === 'string' && Object.hasOwn(constants.signals, signal))
    throw new SetupFailure(`${stage} stopped by ${signal}`);
  throw new SetupFailure(`${stage} failed without an exit code`);
}

async function runHolo(
  args: readonly ['db:migrate' | 'seed:e2e', ...string[]],
  env: NodeJS.ProcessEnv,
  timeoutMs: number
): Promise<string> {
  try {
    const result = await execFileAsync(HOLO, [...args], {
      cwd: REPO_ROOT,
      env,
      timeout: timeoutMs,
      maxBuffer: 64 * 1024 * 1024,
    });
    return result.stdout;
  } catch (error) {
    const failure = error as { code?: unknown; signal?: unknown };
    requireSetupSuccess(args[0], failure.code, failure.signal);
    throw new SetupFailure('fixture child did not complete');
  }
}

/**
 * Build the fixture world in `runDir` and hand back the URL, the blob root and
 * the one call that stops it.
 *
 * @throws when Postgres 18 is missing, when the cluster refuses the directory,
 *         or when a migration or seed child refuses. No raw subprocess output is reported.
 */
export async function buildFixtureWorld(
  runDir: string,
  options: {
    runId?: string;
    /**
     * Extra environment for the two candidate children, applied BEFORE the
     * checkout pin: `HOLO_CLI`, `DATABASE_URL*` and `HOLO_BLOB_ROOT` always win.
     */
    env?: NodeJS.ProcessEnv;
  } = {}
): Promise<FixtureWorld> {
  const root = resolve(runDir);
  const run = runSlug(options.runId ?? `lane_${process.pid}_${Date.now().toString(36)}`);
  const database = `holocron_test_migrate_${run}`;
  const blobDir = join(root, SNAPSHOT_BLOBS_DIR);
  mkdirSync(blobDir, { recursive: true });

  let cluster: LocalCluster | null = null;
  try {
    cluster = await startCluster(join(root, 'pg'));

    const admin = postgres(cluster.url, { max: 1, prepare: false, onnotice: () => {} });
    try {
      await admin.unsafe(`CREATE DATABASE "${database}"`);
    } finally {
      await admin.end({ timeout: 5 }).catch(() => undefined);
    }

    const databaseUrl = `${cluster.url.slice(0, cluster.url.lastIndexOf('/'))}/${database}`;
    const env = fixtureWorldChildEnv({
      databaseUrl,
      blobDir,
      extraEnv: options.env,
    });

    await runHolo(['db:migrate', '--json'], env, MIGRATE_TIMEOUT_MS);
    const seeded = await runHolo(
      ['seed:e2e', '--reset', '--search-corpus', '--json'],
      env,
      SEED_TIMEOUT_MS
    );

    const report = JSON.parse(seeded) as {
      ok?: boolean;
      documents?: number;
      embeddedPassages?: number;
    };
    if (report.ok !== true) {
      throw new SetupFailure('fixture seed reported failure');
    }
    if (report.documents !== 200) {
      throw new SetupFailure('fixture seed did not report 200 documents');
    }

    const built = cluster;
    return {
      databaseUrl,
      blobDir,
      database,
      dataDir: built.dataDir,
      stop: async () => {
        await built.stop().catch(() => {
          throw new SetupFailure('fixture cluster cleanup failed');
        });
      },
    };
  } catch (error) {
    if (cluster !== null) {
      await cluster.stop().catch(() => {
        throw new SetupFailure('fixture cluster cleanup failed');
      });
    }
    if (error instanceof SetupFailure) throw error;
    throw new SetupFailure('fixture setup failed');
  }
}
