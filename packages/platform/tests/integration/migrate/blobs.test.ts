/**
 * MOVE-002 — `bin/holo migrate blobs`: where every file object's bytes sit, and
 * whether each one's byte size and sha256 still equal its `file_objects` row.
 *
 * What this lane proves, against real services only:
 *
 * - On the fixture world (a throwaway Postgres 18 cluster filled by the old
 *   system's own seed CLI, its three committed PNG blobs under
 *   `<run>/blobs/<aa>/<bb>/<sha256>`), `bin/holo migrate blobs` finds all three
 *   and prints `3 file objects: bytes found for 3 of 3, every sha256 matches`,
 *   then exits 0.
 * - The test then deletes `e2e-figure-b-1200x800.png`'s blob file and overwrites
 *   the first 5 bytes of `e2e-figure-a-1200x800.png`'s: the same command prints
 *   `bytes found for 2 of 3`, names figure-b's file object id with `no bytes
 *   found`, names figure-a's with `sha256 does not match`, prints no `every
 *   sha256 matches`, and exits 1.
 * - Nothing is written: the blob directory holds exactly the files it held, and
 *   `file_objects` still holds three rows, after both runs.
 * - `streamBlobs()` — what the snapshot (MOVE-004) copies through — streams the
 *   checked bytes as one real tar stream carrying the three digests.
 * - Against the real old system on the `holocron` host (read only), the same
 *   command finds all 1,155 file objects' bytes in the Docker volume
 *   `holocron-blobs`, hashes them inside a read-only throwaway container that
 *   pulls nothing, and prints the empty live server mount beside it.
 *
 * Gating (never a skip):
 *   - Without PLATFORM_IT=1 each lane throws its named refusal in `beforeAll`.
 *   - A fleet `embed` role that is down fails the fixture world with the seed's
 *     own refusal, because `seed:e2e --search-corpus` probes it before writing.
 *   - The old-system lane fails with the host's own words when `ssh holocron`
 *     cannot be reached or the host holds no image to run the checker from.
 *
 * Run (worktree root):
 *   PLATFORM_IT=1 pnpm vitest run --project integration \
 *     packages/platform/tests/integration/migrate/blobs.test.ts \
 *     -t "MOVE-BLOBS-CHECKSUM"
 *   PLATFORM_IT=1 pnpm vitest run --project integration \
 *     packages/platform/tests/integration/migrate/blobs.test.ts \
 *     -t "MOVE-BLOBS-OLD-SYSTEM"
 */
import { execFile } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { streamBlobs } from '../../../src/migrate/blobs.ts';
import { openSource } from '../../../src/migrate/source.ts';
import { buildFixtureWorld, type FixtureWorld } from './harness/fixture-world.ts';

const execFileAsync = promisify(execFile);

const PLATFORM_IT = process.env.PLATFORM_IT === '1';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(HERE, '../../../../..');
/** The operator CLI, run exactly as the operator runs it: `bin/holo …`. */
const HOLO = join(REPO_ROOT, 'bin', 'holo');

/** A seed child process (200 documents + their embeddings) may take minutes. */
const FIXTURE_TIMEOUT_MS = 900_000;
/** One CLI call, one SSH read and 503.5 MB of hashing fit well inside this. */
const TEST_TIMEOUT_MS = 600_000;

/** The fixture world's three committed PNG file objects. */
const FIGURE_A = 'e2e-figure-a-1200x800.png';
const FIGURE_B = 'e2e-figure-b-1200x800.png';

/** One `file_objects` row as the check reads it. */
type FileObjectRow = {
  id: string;
  content_hash: string;
  byte_size: number | null;
  original_name: string | null;
};

let runDir = '';
let fixture: FixtureWorld | null = null;

/** Run `bin/holo …` and capture both streams and the process exit code. */
async function runHolo(args: readonly string[]): Promise<{
  code: number;
  stdout: string;
  stderr: string;
}> {
  try {
    const result = await execFileAsync(HOLO, [...args], {
      cwd: REPO_ROOT,
      maxBuffer: 64 * 1024 * 1024,
      timeout: TEST_TIMEOUT_MS,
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

/** The fixture world, built once for this lane. */
function world(): FixtureWorld {
  if (fixture === null) throw new Error('MOVE-BLOBS-CHECKSUM: the fixture world was not built');
  return fixture;
}

/** The three committed file objects, in name order. */
async function fileObjectRows(): Promise<FileObjectRow[]> {
  const source = await openSource(world().databaseUrl);
  try {
    return await source.query<FileObjectRow>(
      `select id::text as id, content_hash, byte_size, original_name
         from file_objects
        where original_name like 'e2e-%'
        order by original_name`
    );
  } finally {
    await source.close();
  }
}

/** Every file under the fixture blob directory, relative to it, sorted. */
function blobFiles(): string[] {
  const root = world().blobDir;
  return readdirSync(root, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => relative(root, join(entry.parentPath, entry.name)))
    .sort();
}

/**
 * Write one block of evidence to stdout.
 *
 * The lane's reporter intercepts `console.log` and flushes it only for a failing
 * test, so the transcript a reviewer reads is written straight to stdout — it is
 * the CLI's own output being quoted, not a summary of it.
 */
function out(text: string): void {
  process.stdout.write(`${text}\n`);
}

/** The one printed line that names an object's id, or '' when none does. */
function lineNaming(stdout: string, id: string): string {
  return stdout.split('\n').find((line) => line.includes(id)) ?? '';
}

describe('MOVE-BLOBS-CHECKSUM', () => {
  beforeAll(async () => {
    if (!PLATFORM_IT) {
      throw new Error(
        'MOVE-002 MOVE-BLOBS-CHECKSUM refuses to run without PLATFORM_IT=1 (never in CI, never skipped)'
      );
    }
    runDir = mkdtempSync(join(tmpdir(), 'move-002-'));
    fixture = await buildFixtureWorld(runDir, { runId: `m002_${process.pid.toString(36)}` });
  }, FIXTURE_TIMEOUT_MS);

  afterAll(async () => {
    await fixture?.stop();
    if (runDir.length > 0) rmSync(runDir, { recursive: true, force: true });
  }, TEST_TIMEOUT_MS);

  it(
    'AC-1 TC-1 TC-2 TC-4: every file object is found and checked by size and sha256, and a missing or altered one is named',
    async () => {
      const rows = await fileObjectRows();
      out(`file_objects=${JSON.stringify(rows.map((r) => [r.original_name, r.id]))}`);
      expect(rows.map((row) => row.original_name)).toEqual([
        'e2e-chart-2400x1600.png',
        FIGURE_A,
        FIGURE_B,
      ]);

      const before = blobFiles();
      out(`blob files=${before.length}`);

      // ── the intact world: 3 of 3, every sha256 matches, exit 0 ─────────────
      const intact = await runHolo([
        'migrate',
        'blobs',
        '--source',
        world().databaseUrl,
        '--blobs',
        world().blobDir,
      ]);
      out(`intact → exit=${intact.code}\n${intact.stdout}${intact.stderr}`);
      expect(intact.code, 'every object found and matching exits 0').toBe(0);
      expect(intact.stdout).toContain(
        '3 file objects: bytes found for 3 of 3, every sha256 matches'
      );
      expect(intact.stdout, 'the place the bytes were found is named').toContain('found in:');

      // The check writes nothing: the blob directory is exactly what it was.
      expect(blobFiles(), 'the check created no file under the blob directory').toEqual(before);

      // ── streamBlobs(): what the snapshot (MOVE-004) copies through ─────────
      // ONE real tar stream out of the same blob directory, carrying the three
      // content-addressed names this check just approved — never a second read
      // of something the check did not look at.
      const streamSource = await openSource(world().databaseUrl);
      const chunks: Buffer[] = [];
      try {
        for await (const chunk of streamBlobs(
          streamSource,
          rows.map((row) => row.id),
          { blobs: world().blobDir }
        )) {
          chunks.push(chunk);
        }
      } finally {
        await streamSource.close();
      }
      const tar = Buffer.concat(chunks);
      out(`streamBlobs → ${tar.length} bytes`);
      expect(tar.length, 'the checked bytes arrive as one tar stream').toBeGreaterThan(0);
      for (const row of rows) {
        expect(
          tar.includes(Buffer.from(row.content_hash)),
          `${String(row.original_name)} rides the stream`
        ).toBe(true);
      }

      // ── the test's two changes: delete figure-b's bytes, alter figure-a's ──
      const figureA = rows.find((row) => row.original_name === FIGURE_A);
      const figureB = rows.find((row) => row.original_name === FIGURE_B);
      if (figureA === undefined || figureB === undefined) {
        throw new Error('MOVE-BLOBS-CHECKSUM: a figure file object is missing');
      }
      const bytesOf = (hash: string): string =>
        join(world().blobDir, hash.slice(0, 2), hash.slice(2, 4), hash);
      const figureAPath = bytesOf(figureA.content_hash);
      const figureBPath = bytesOf(figureB.content_hash);
      const altered = readFileSync(figureAPath);
      altered.write('ALTERED', 0, 'utf8');
      writeFileSync(figureAPath, altered);
      rmSync(figureBPath);

      // ── the harmed world: 2 of 3, both objects named, exit 1 ───────────────
      const harmed = await runHolo([
        'migrate',
        'blobs',
        '--source',
        world().databaseUrl,
        '--blobs',
        world().blobDir,
      ]);
      out(`harmed → exit=${harmed.code}\n${harmed.stdout}${harmed.stderr}`);
      expect(harmed.code, 'an object missing or altered exits 1').toBe(1);
      expect(harmed.stdout).toContain('bytes found for 2 of 3');
      expect(harmed.stdout, 'no summary claims every sha256 matches').not.toContain(
        'every sha256 matches'
      );
      const missingLine = lineNaming(harmed.stdout, figureB.id);
      out(`figure-b line: ${missingLine}`);
      expect(missingLine, 'figure-b is named with no bytes found').toContain('no bytes found');
      const alteredLine = lineNaming(harmed.stdout, figureA.id);
      out(`figure-a line: ${alteredLine}`);
      expect(alteredLine, 'figure-a is named with sha256 does not match').toContain(
        'sha256 does not match'
      );

      // Neither run touched the database: three rows, unchanged byte sizes.
      const after = await fileObjectRows();
      expect(after).toEqual(rows);
    },
    TEST_TIMEOUT_MS
  );
});

describe('MOVE-BLOBS-OLD-SYSTEM', () => {
  beforeAll(() => {
    if (!PLATFORM_IT) {
      throw new Error(
        'MOVE-002 MOVE-BLOBS-OLD-SYSTEM refuses to run without PLATFORM_IT=1 (never in CI, never skipped)'
      );
    }
  });

  it(
    'AC-2 TC-3 TC-5: all 1,155 file objects are found in the Docker volume and checked on the host, beside the empty live mount',
    async () => {
      const result = await runHolo(['migrate', 'blobs']);
      out(`bin/holo migrate blobs → exit=${result.code}\n${result.stdout}${result.stderr}`);
      expect(result.code, 'every object found and matching exits 0').toBe(0);
      expect(result.stdout).toContain(
        '1,155 file objects: bytes found for 1,155 of 1,155, every sha256 matches (503.5 MB)'
      );
      expect(result.stdout).toContain('found in: Docker volume holocron-blobs on holocron');
      expect(result.stdout).toContain('also searched: /var/lib/holocron/blobs — 0 of 1,155');
      expect(result.stdout, 'the empty live mount is never the whole answer').not.toContain(
        'bytes found for 0 of 1,155'
      );
    },
    TEST_TIMEOUT_MS
  );
});
