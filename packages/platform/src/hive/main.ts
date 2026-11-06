/**
 * HIVE-006 — the hive process: Fulcrum's own runtime, with no listener.
 *
 * What it does, in this order, and nothing else:
 *
 * 1. Reads `<HOLO_HIVE_HOME>/hive.env` — `DATABASE_URL`, the hive's own survivor
 *    database, and `FULCRUM_ARCHIVE_URL`, the address a delivery will be carried
 *    to. An unset home, a missing file or a missing `DATABASE_URL` is a named
 *    refusal, never a default machine or a default database.
 * 2. Runs Mastra on that database, and starts the pg-boss queue on it.
 * 3. Starts every entry of `hive/jobs.ts` with `{ sql, boss }` — the hive's whole
 *    allowlist. No job of `jobs-registry.ts` is ever registered here.
 * 4. Writes one `hive_boots` row: the release's version, the job names it
 *    registered and the mission templates it can run. That row is what `holo hive
 *    status` and the sprint's gate read to see a hive that came up.
 * 5. On `SIGTERM`, stops every entry, closes the queue and the database, and exits 0.
 *
 * What it deliberately never does: it never calls `serve()` or `startService()`,
 * never opens a listening socket (not even on loopback), never writes the
 * archive's `documents` table, and never imports the delivery client. It dials
 * out only.
 *
 * A note on the queue: `packages/platform/src/queue/backend.ts` `startQueueBackend()`
 * cannot start a queue here. It is fail-closed on `public.queue_jobs`, a device
 * bookkeeping table the survivor set deliberately does not carry, so on a hive
 * database it returns `ready: false` without a queue. The hive therefore starts
 * pg-boss itself, on its own database, in pg-boss's own `pgboss` schema — which is
 * exactly what the split's "local queue tables: new, empty" describes.
 */
import { readFileSync, readlinkSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, join, resolve } from 'node:path';
import type { Sql } from '../db/client.ts';
import type { HiveJobStop, PgBoss } from './jobs.ts';

/** How the hive is configured on its host: the home, two settings, the version. */
export interface HiveSettings {
  /** `<HOLO_HIVE_HOME>`, absolute. */
  readonly home: string;
  /** The hive's own survivor database. */
  readonly databaseUrl: string;
  /** Where a delivery will be carried; null when the release names none. */
  readonly archiveUrl: string | null;
  /** The basename of `<home>/current`'s target: the release this process runs. */
  readonly version: string;
}

/** The env file's own syntax: `KEY=value` lines, `#` comments, optional quotes. */ function readEnvFile(
  path: string
): Map<string, string> {
  const text = readFileSync(path, 'utf8');
  const entries = new Map<string, string>();
  for (const raw of text.split('\n')) {
    const line = raw.trim();
    if (line === '' || line.startsWith('#')) continue;
    const at = line.indexOf('=');
    if (at <= 0) continue;
    const value = line.slice(at + 1).trim();
    const first = value.charAt(0);
    const quoted = value.length >= 2 && (first === '"' || first === "'") && value.endsWith(first);
    entries.set(line.slice(0, at).trim(), quoted ? value.slice(1, -1) : value);
  }
  return entries;
}

/**
 * Reads the hive's settings from its home, and fails closed by name.
 *
 * There is no default home, no default database and no machine name anywhere: the
 * home is `HOLO_HIVE_HOME`, and everything else is inside it.
 */
export function readHiveSettings(env: NodeJS.ProcessEnv = process.env): HiveSettings {
  const configured = (env.HOLO_HIVE_HOME ?? '').trim();
  if (configured === '') {
    throw new Error('HIVE_UNAVAILABLE: HOLO_HIVE_HOME is not set');
  }
  const home = configured.startsWith('~/')
    ? join(homedir(), configured.slice(2))
    : resolve(configured);

  const envPath = join(home, 'hive.env');
  let entries: Map<string, string>;
  try {
    entries = readEnvFile(envPath);
  } catch {
    throw new Error(`HIVE_UNAVAILABLE: ${envPath} is not readable`);
  }
  const databaseUrl = (entries.get('DATABASE_URL') ?? '').trim();
  if (databaseUrl === '') {
    throw new Error(`HIVE_UNAVAILABLE: ${envPath} does not name DATABASE_URL`);
  }
  const archiveUrl = (entries.get('FULCRUM_ARCHIVE_URL') ?? '').trim();

  const current = join(home, 'current');
  let target: string;
  try {
    target = readlinkSync(current);
  } catch {
    throw new Error(`HIVE_UNAVAILABLE: ${current} is not a release link`);
  }

  return {
    home,
    databaseUrl,
    archiveUrl: archiveUrl === '' ? null : archiveUrl,
    version: basename(target),
  };
}

/** The calls the hive makes on its queue, checked one by one below. */
const QUEUE_CALLS = ['start', 'createQueue', 'work', 'offWork', 'send', 'stop'] as const;

/**
 * Checks that an object really is pg-boss's queue, and returns it as the hive's port.
 *
 * `pg-boss` 10's declaration file merges its class with its own namespace, and the
 * instance type is not addressable through an import type here, so the constructed
 * object arrives untyped. Rather than assert a shape nothing verifies, this walks
 * the six calls the hive makes at runtime and refuses by name if any is missing.
 */
export function hiveQueue(value: unknown): PgBoss {
  const record = value as Record<string, unknown> | null;
  const missing: string[] = [];
  for (const call of QUEUE_CALLS) {
    if (typeof record?.[call] !== 'function') missing.push(call);
  }
  if (missing.length > 0) {
    throw new Error(`HIVE_QUEUE_INCOMPATIBLE: the queue is missing ${missing.join(', ')}`);
  }
  return record as unknown as PgBoss;
}

/**
 * Boots the hive: settings, Mastra, the queue, the allowlist, the boot row — then
 * waits for a signal. Returns nothing; the process lives until `SIGTERM`.
 */
export async function startHive(): Promise<void> {
  const settings = readHiveSettings();

  // Before anything that reads the environment is imported: every module the hive
  // then loads finds its database through DATABASE_URL, and every mission write
  // lands in the hive's own database rather than in whatever the shell carried.
  process.env.DATABASE_URL = settings.databaseUrl;
  if (settings.archiveUrl !== null) process.env.FULCRUM_ARCHIVE_URL = settings.archiveUrl;

  const { HIVE_JOBS } = await import('./jobs.ts');
  const { createSql } = await import('../db/client.ts');
  const { default: PgBoss } = await import('pg-boss');
  const { Mastra } = await import('@mastra/core/mastra');
  const { createStorage } = await import('../mastra.ts');
  const { evidenceResearchTemplateDefinition } = await import(
    '../mission/templates/evidence-research.ts'
  );

  const sql: Sql = createSql(settings.databaseUrl);
  const boss = hiveQueue(
    new PgBoss({
      connectionString: settings.databaseUrl,
      application_name: 'fulcrum-hive',
    })
  );
  await boss.start();

  // Mastra's storage is the hive's own database; no agents, workflows or tools are
  // registered yet — the hive's work is the queue, and its framework host does not
  // serve anything.
  const mastra = new Mastra({ storage: createStorage() });

  const started: HiveJobStop[] = [];
  for (const job of HIVE_JOBS) {
    started.push(await job.start({ sql, boss }));
  }

  const jobs = HIVE_JOBS.map((job) => job.name).sort();
  const templates = [evidenceResearchTemplateDefinition.templateKey].sort();
  await sql`
    INSERT INTO hive_boots (version, registered_jobs, mission_templates)
    VALUES (${settings.version}, ${sql.json([...jobs])}, ${sql.json([...templates])})
  `;

  process.stdout.write(
    `hive: ${settings.version} up; jobs ${jobs.join(', ')}; templates ${templates.join(', ')}; no listener\n`
  );

  let stopping = false;
  const stop = async (signal: string): Promise<void> => {
    if (stopping) return;
    stopping = true;
    process.stdout.write(`hive: ${signal}; stopping ${started.length} job(s)\n`);
    for (const entry of [...started].reverse()) {
      try {
        await entry.stop();
      } catch (error) {
        process.stderr.write(
          `hive: stopping a job failed: ${error instanceof Error ? error.message : String(error)}\n`
        );
      }
    }
    try {
      await boss.stop({ graceful: false, timeout: 5_000 });
    } catch (error) {
      process.stderr.write(
        `hive: closing the queue failed: ${error instanceof Error ? error.message : String(error)}\n`
      );
    }
    try {
      await mastra.shutdown();
    } catch (error) {
      process.stderr.write(
        `hive: shutting Mastra down failed: ${error instanceof Error ? error.message : String(error)}\n`
      );
    }
    await sql.end({ timeout: 5 });
    process.exit(0);
  };

  process.once('SIGTERM', () => {
    void stop('SIGTERM');
  });
  process.once('SIGINT', () => {
    void stop('SIGINT');
  });
}

if (import.meta.main) {
  startHive().catch((error: unknown) => {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
    process.exit(1);
  });
}
