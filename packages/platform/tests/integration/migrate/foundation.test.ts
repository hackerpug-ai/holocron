/**
 * MOVE-010 — the `holo migrate` group and the one read-only reader of the old
 * system.
 *
 * What this lane proves, against real services only:
 *
 * - `bin/holo migrate` answers through its own group (exit 2, its own usage, no
 *   `unknown command: migrate`), and an unregistered subcommand is named.
 * - `openSource(<fixture world>)` reads a throwaway Postgres 18 cluster filled
 *   by the old system's own `db:migrate` and `seed:e2e --reset --search-corpus`:
 *   200 documents, a session that is read-only (`SHOW
 *   default_transaction_read_only` answers `on`), a refused INSERT carrying
 *   Postgres's own `cannot execute INSERT in a read-only transaction`, and the
 *   count still 200 afterwards.
 * - A reader whose session is NOT read-only fails closed before any write: the
 *   same URL with `default_transaction_read_only=off` in its connection is
 *   refused by the reader itself, so the refusal of the write above is the
 *   reader's doing, not the database's global setting.
 * - `openSource('ssh://holocron')` reads the real old system over the operator's
 *   SSH alias (read only): 1,825 or more documents today, and Postgres refuses
 *   `UPDATE documents SET title = title WHERE false` with `cannot execute UPDATE
 *   in a read-only transaction` — never `UPDATE 0`.
 * - An SSH alias that does not resolve fails with
 *   `cannot reach the old system: … Nothing was read.` and the group's exit code
 *   4.
 * - No postmaster started by this run survives it.
 *
 * Gating (never a skip):
 *   - Without PLATFORM_IT=1 the lane throws its named refusal in `beforeAll`.
 *   - A fleet `embed` role that is down fails here with the seed's own refusal,
 *     because `seed:e2e --search-corpus` probes it before writing a row.
 *
 * Run (worktree root):
 *   PLATFORM_IT=1 pnpm vitest run --project integration \
 *     packages/platform/tests/integration/migrate/foundation.test.ts \
 *     -t "MOVE-FOUNDATION-SOURCE"
 */
import { execFile, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import postgres from 'postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { BlobStore } from '../../../src/blob/store.ts';
import { startCluster } from '../../../src/migrate/local-cluster.ts';
import {
  MIGRATE_EXIT,
  MigrateError,
  type MigrateSource,
  OLD_SYSTEM_SOURCE,
  openSource,
} from '../../../src/migrate/source.ts';
import { buildFixtureWorld, type FixtureWorld } from './harness/fixture-world.ts';

const execFileAsync = promisify(execFile);

const PLATFORM_IT = process.env.PLATFORM_IT === '1';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(HERE, '../../../../..');
const HOLO = join(REPO_ROOT, 'bin', 'holo');

/** A seed child process (200 documents + their embeddings) may take minutes. */
const FIXTURE_TIMEOUT_MS = 900_000;
/** One CLI call and one SSH read are fast; ten minutes is already generous. */
const TEST_TIMEOUT_MS = 600_000;

/** The old system's measured document count, 2026-11-05; the floor this proof holds to. */
const OLD_SYSTEM_DOCUMENT_FLOOR = 1825;

/** The fixture world's pinned document count. */
const FIXTURE_DOCUMENT_COUNT = 200;

let runDir = '';
let fixture: FixtureWorld | null = null;

/** Run `bin/holo …` exactly as the operator does, capturing both streams. */
async function runHolo(args: readonly string[]): Promise<{
  code: number;
  stdout: string;
  stderr: string;
}> {
  try {
    const result = await execFileAsync(HOLO, [...args], {
      cwd: REPO_ROOT,
      maxBuffer: 16 * 1024 * 1024,
    });
    return { code: 0, stdout: result.stdout, stderr: result.stderr };
  } catch (error) {
    const failure = error as { code?: unknown; stdout?: string; stderr?: string };
    return {
      code: typeof failure.code === 'number' ? failure.code : 1,
      stdout: failure.stdout ?? '',
      stderr: failure.stderr ?? '',
    };
  }
}

/** The fixture world, built once for the lane. */
function world(): FixtureWorld {
  if (fixture === null) throw new Error('MOVE-FOUNDATION-SOURCE: the fixture world was not built');
  return fixture;
}

/** `select count(*) from documents` through the reader under test. */
async function countDocuments(source: MigrateSource): Promise<number> {
  const rows = await source.query<{ count: number }>('select count(*) from documents');
  return Number(rows[0]?.count ?? -1);
}

/** The refusal one statement takes, or null when it unexpectedly succeeded. */
async function refusalOf(source: MigrateSource, statement: string): Promise<MigrateError | null> {
  try {
    await source.query(statement);
    return null;
  } catch (error) {
    return error instanceof MigrateError ? error : null;
  }
}

beforeAll(async () => {
  if (!PLATFORM_IT) {
    throw new Error(
      'MOVE-010 MOVE-FOUNDATION-SOURCE refuses to run without PLATFORM_IT=1 (never in CI, never skipped)'
    );
  }
  runDir = mkdtempSync(join(tmpdir(), 'move-010-'));
  fixture = await buildFixtureWorld(runDir, { runId: `m010_${process.pid.toString(36)}` });
}, FIXTURE_TIMEOUT_MS);

afterAll(async () => {
  await fixture?.stop();
  if (runDir.length > 0) rmSync(runDir, { recursive: true, force: true });
}, TEST_TIMEOUT_MS);

describe('MOVE-FOUNDATION-SOURCE', () => {
  it(
    'AC-1 TC-1 TC-2: `holo migrate` answers through its own group, and an unknown subcommand is named',
    async () => {
      const bare = await runHolo(['migrate']);
      console.log(`holo migrate → exit=${bare.code}\n${bare.stderr}`);
      expect(bare.code, 'holo migrate with no subcommand exits 2').toBe(MIGRATE_EXIT.refused);
      expect(bare.stderr, 'the group prints its own usage').toContain('holo migrate');
      expect(
        bare.stderr,
        'the group is handed off before the global parser, so it never says unknown command'
      ).not.toContain('unknown command: migrate');

      const unknown = await runHolo(['migrate', 'frobnicate']);
      console.log(`holo migrate frobnicate → exit=${unknown.code}\n${unknown.stderr}`);
      expect(unknown.code, 'an unregistered subcommand exits 2').toBe(MIGRATE_EXIT.refused);
      expect(unknown.stderr).toContain("unknown subcommand 'frobnicate'");
      expect(unknown.stderr).not.toContain('unknown command: migrate');
    },
    TEST_TIMEOUT_MS
  );

  it(
    'AC-1 TC-3 TC-4 TC-5: the fixture world answers 200, refuses an INSERT itself, and still holds 200',
    async () => {
      const source = await openSource(world().databaseUrl);
      try {
        const readOnly = await source.query<{ default_transaction_read_only: string }>(
          'SHOW default_transaction_read_only'
        );
        expect(
          String(readOnly[0]?.default_transaction_read_only),
          'the reader session is read-only'
        ).toBe('on');

        // Negative control: the database itself is NOT globally read-only, so the
        // refusal below is the reader's session setting and Postgres enforcing it.
        const plain = postgres(world().databaseUrl, { max: 1, prepare: false, onnotice: () => {} });
        try {
          const plainReadOnly = await plain.unsafe<{ default_transaction_read_only: string }[]>(
            'SHOW default_transaction_read_only'
          );
          expect(
            String(plainReadOnly[0]?.default_transaction_read_only),
            'a plain connection to the same database is not read-only'
          ).toBe('off');
        } finally {
          await plain.end({ timeout: 5 }).catch(() => undefined);
        }

        const before = await countDocuments(source);
        console.log(`documents=${before}`);

        const refusal = await refusalOf(
          source,
          'INSERT INTO documents (id) VALUES (gen_random_uuid())'
        );
        console.log(`INSERT refused: ${refusal?.message ?? '(not refused)'}`);
        expect(String(refusal?.message)).toContain(
          'cannot execute INSERT in a read-only transaction'
        );
        expect(refusal?.exitCode, 'a refused write is the group exit code 3').toBe(
          MIGRATE_EXIT.writing
        );

        const after = await countDocuments(source);
        expect(before).toBe(FIXTURE_DOCUMENT_COUNT);
        expect(after, 'the refused INSERT changed nothing').toBe(FIXTURE_DOCUMENT_COUNT);

        // tableSizes(): bytes for every table, an exact count only on content.
        const sizes = await source.tableSizes();
        const documents = sizes.find((size) => size.table === 'documents');
        const queue = sizes.find((size) => size.table === 'queue_jobs');
        console.log(
          `tableSizes: documents=${JSON.stringify(documents)} queue_jobs=${JSON.stringify(queue)} tables=${sizes.length}`
        );
        expect(documents?.rowCount, 'documents counted exactly').toBe(FIXTURE_DOCUMENT_COUNT);
        expect(documents?.exact).toBe(true);
        expect(
          documents?.bytes,
          'documents bytes come from pg_total_relation_size'
        ).toBeGreaterThan(0);
        expect(queue, 'the queue bookkeeping table is sized').toBeDefined();
        expect(queue?.exact, 'queue bookkeeping keeps the reltuples estimate').toBe(false);
      } finally {
        await source.close();
      }
    },
    TEST_TIMEOUT_MS
  );

  it(
    'AC-1: a reader whose session is not read-only fails closed before any write',
    async () => {
      const writable = `${world().databaseUrl}?default_transaction_read_only=off`;
      await expect(openSource(writable)).rejects.toThrow(/the session is not read-only/);
    },
    TEST_TIMEOUT_MS
  );

  it(
    'AC-1 TC-6 TC-7: ssh://holocron reads the old system and Postgres refuses an UPDATE',
    async () => {
      const source = await openSource(OLD_SYSTEM_SOURCE);
      try {
        const documents = await countDocuments(source);
        console.log(`${OLD_SYSTEM_SOURCE} documents=${documents}`);
        expect(documents).toBeGreaterThanOrEqual(OLD_SYSTEM_DOCUMENT_FLOOR);

        const refusal = await refusalOf(source, 'UPDATE documents SET title = title WHERE false');
        console.log(`UPDATE refused: ${refusal?.message ?? '(not refused)'}`);
        expect(String(refusal?.message)).toContain(
          'cannot execute UPDATE in a read-only transaction'
        );
        expect(String(refusal?.message)).not.toContain('UPDATE 0');
        expect(refusal?.exitCode, 'a refused write is the group exit code 3').toBe(
          MIGRATE_EXIT.writing
        );
      } finally {
        await source.close();
      }
    },
    TEST_TIMEOUT_MS
  );

  it(
    'AC-1 TC-8: an SSH alias that does not resolve says the old system was not reached, exit 4',
    async () => {
      const alias = `no-such-host-${process.pid.toString(36)}`;
      let failure: unknown = null;
      try {
        await openSource(`ssh://${alias}`);
      } catch (error) {
        failure = error;
      }
      const message = failure instanceof Error ? failure.message : String(failure);
      console.log(`ssh://${alias} → ${message}`);
      expect(message).toContain('cannot reach the old system');
      expect(message).toContain(`ssh ${alias} failed`);
      expect(message).toContain('Nothing was read.');
      expect((failure as { exitCode?: number }).exitCode, 'could not check is exit code 4').toBe(
        MIGRATE_EXIT.couldNotCheck
      );
    },
    TEST_TIMEOUT_MS
  );

  it(
    'AC-1: the fixture world holds the three PNG file objects where BlobStore puts them',
    async () => {
      const source = await openSource(world().databaseUrl);
      try {
        const objects = await source.query<{
          content_hash: string;
          original_name: string;
          byte_size: number;
        }>(
          "select content_hash, original_name, byte_size from file_objects where original_name like 'e2e-%' order by original_name"
        );
        console.log(
          `file_objects=${JSON.stringify(objects.map((o) => [o.original_name, o.byte_size]))}`
        );
        expect(objects.map((o) => o.original_name)).toEqual([
          'e2e-chart-2400x1600.png',
          'e2e-figure-a-1200x800.png',
          'e2e-figure-b-1200x800.png',
        ]);
        for (const object of objects) {
          const sha256 = String(object.content_hash);
          // The layout the old system's own BlobStore writes: <root>/<aa>/<bb>/<sha256>.
          const bytes = new BlobStore(world().blobDir).resolvePath(sha256);
          expect(
            existsSync(bytes),
            `${object.original_name} bytes at blobs/<aa>/<bb>/<sha256>`
          ).toBe(true);
          expect(readFileSync(bytes).length).toBeGreaterThan(0);
        }
      } finally {
        await source.close();
      }
    },
    TEST_TIMEOUT_MS
  );

  it(
    'AC-1: startCluster refuses a data directory that is not Postgres 18',
    async () => {
      const notEighteen = join(runDir, 'not-18');
      mkdirSync(notEighteen, { recursive: true });
      writeFileSync(join(notEighteen, 'PG_VERSION'), '16\n', 'utf8');
      let refusal: unknown = null;
      try {
        await startCluster(notEighteen);
      } catch (error) {
        refusal = error;
      }
      const message = refusal instanceof Error ? refusal.message : String(refusal);
      console.log(`startCluster(not-18) → ${message}`);
      expect(message).toContain('is a Postgres 16 cluster');
      expect((refusal as { exitCode?: number }).exitCode, 'a refusal is exit code 2').toBe(
        MIGRATE_EXIT.refused
      );
    },
    TEST_TIMEOUT_MS
  );

  it(
    'AC-1: no postmaster from this run survives the lane',
    async () => {
      const dataDir = world().dataDir;
      await world().stop();
      // pgrep matches the postmaster's own command line, which names its data directory.
      const survivors = spawnSync('pgrep', ['-f', dataDir], { encoding: 'utf8' });
      console.log(`pgrep -f ${dataDir} → exit=${survivors.status} pids=${survivors.stdout.trim()}`);
      expect(survivors.stdout.trim(), 'no postgres process from this run is still alive').toBe('');
    },
    TEST_TIMEOUT_MS
  );
});
