/**
 * MOVE-005 — `holo migrate export` turns a snapshot into archive rows with no
 * creation writer, and `holo migrate rehearse` runs the copy stage by stage.
 *
 * What this lane proves, against real services only:
 *
 * - the fixture snapshot is a real Postgres 18 cluster under `<run>/snap/pg`,
 *   filled by the old system's own `bin/holo db:migrate` and
 *   `bin/holo seed:e2e --reset --search-corpus` (200 documents, share tokens,
 *   three committed PNG file objects), plus `<run>/snap/blobs` and a
 *   `manifest.json` that says `dataset: fixture`;
 * - `bin/holo migrate export --snapshot <run>/snap` exits 0, prints
 *   `documents 200 rows` and `creation writer recorded on 0 of 200 documents`,
 *   and writes the bundle;
 * - every bundle document carries `writer_client_id` and `last_editor_client_id`
 *   null, and the restored cluster's own `share_token` and `is_public` (0 or 1);
 * - no passage row carries `embedding`, every `created_at` is ISO-8601 UTC, and
 *   the bundle manifest's row counts equal the cluster's `count(*)`;
 * - no chat or citation part exists in the bundle;
 * - `bin/holo migrate rehearse --dataset snapshot --snapshot <run>/snap --env
 *   rehearsal` exits 2 naming `this snapshot was taken from the fixture world
 *   (dataset fixture)` and writes no checkpoint;
 * - a rehearsal with no `--env` is refused with MOVE-011's production sentence
 *   before anything runs;
 * - a rehearsal of the matching dataset runs the export stage, never claims the
 *   vectors exist, and a rerun reports the stage already complete;
 * - `--since` / `--until` narrow every moving table to the rows the old system
 *   wrote in that window, a malformed timestamp is refused with exit 2, and a
 *   window that spans every row writes every row.
 *
 * MOVE-004 owns `bin/holo migrate snapshot`, the command that copies a world
 * into a snapshot directory; it has not landed on this branch. The fixture
 * snapshot below is therefore built here out of the SAME primitives MOVE-004
 * uses — a private Postgres 18 cluster (local-cluster.ts), the old system's own
 * migrations and seed, and the snapshot layout's own `writeSnapshotManifest` —
 * so nothing the export or the rehearsal is asked to do is stubbed. When
 * MOVE-004 lands, this harness should call it instead.
 *
 * Gating (never a skip):
 *   - Without PLATFORM_IT=1 the lane throws its named refusal in `beforeAll`.
 *   - A fleet `embed` role that is down fails here with the seed's own refusal,
 *     because `seed:e2e --search-corpus` probes it before writing a row.
 *
 * Run (worktree root):
 *   PLATFORM_IT=1 pnpm vitest run --project integration \
 *     packages/platform/tests/integration/migrate/export.test.ts \
 *     -t "MOVE-EXPORT-TRANSFORM"
 */
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import postgres from 'postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { MOVING_TABLES, openBundle } from '../../../src/migrate/bundle.ts';
import { startCluster } from '../../../src/migrate/local-cluster.ts';
import {
  type SnapshotManifest,
  snapshotPaths,
  writeSnapshotManifest,
} from '../../../src/migrate/snapshot-layout.ts';
import { type MigrateSource, openSource } from '../../../src/migrate/source.ts';

const execFileAsync = promisify(execFile);

const PLATFORM_IT = process.env.PLATFORM_IT === '1';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(HERE, '../../../../..');
const HOLO = join(REPO_ROOT, 'bin', 'holo');

/** A seed child process (200 documents plus their embeddings) may take minutes. */
const FIXTURE_TIMEOUT_MS = 900_000;
/** One CLI call, one cluster start and one table read are each seconds. */
const TEST_TIMEOUT_MS = 300_000;

/** The fixture world's pinned document count. */
const FIXTURE_DOCUMENT_COUNT = 200;

/** The snapshot's own database, the one `openSource(<dir>)` reads. */
const SNAPSHOT_DATABASE = 'holocron';

/**
 * The database the seed writes into: the old system's own seeder refuses a name
 * outside `holocron_nonprod` / `holocron_test*`, so the fixture world is seeded
 * under an allowlisted name and renamed to the snapshot's `holocron` afterwards —
 * which is what a restored snapshot really holds.
 */
const SEED_DATABASE = `holocron_test_migrate_m005_${process.pid.toString(36)}_${Date.now().toString(36)}`;

/** Every `created_at` an archive row carries is ISO-8601 UTC with milliseconds. */
const ISO_UTC = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;

/** The one environment this lane rehearses into. */
const REHEARSAL_ENV = 'rehearsal';

/** The sentence a finished rehearsal ends with — never `rehearsal complete`. */
const VECTORS_LINE = `rehearsal copied — vectors are made in the background; holo migrate vectors --env ${REHEARSAL_ENV} says when every passage has one`;

let runDir = '';
let snapDir = '';
/** The cluster this lane may still have running, so `afterAll` can always stop it. */
let stopCluster: (() => Promise<void>) | null = null;

type HoloAnswer = { code: number; stdout: string; stderr: string };

/** Run `bin/holo …` exactly as the operator does, capturing both streams. */
async function runHolo(args: readonly string[], env?: NodeJS.ProcessEnv): Promise<HoloAnswer> {
  try {
    const result = await execFileAsync(HOLO, [...args], {
      cwd: REPO_ROOT,
      maxBuffer: 64 * 1024 * 1024,
      env: env ?? process.env,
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

/** Throw with both streams when a child the lane depends on refused. */
async function runHoloOrFail(
  args: readonly string[],
  env?: NodeJS.ProcessEnv
): Promise<HoloAnswer> {
  const answer = await runHolo(args, env);
  if (answer.code !== 0) {
    throw new Error(
      `bin/holo ${args.join(' ')} failed (${String(answer.code)})\nstdout:\n${answer.stdout}\nstderr:\n${answer.stderr}`
    );
  }
  return answer;
}

/** The environment the old system's own CLI needs to write into this snapshot's cluster. */
function seedEnvironment(databaseUrl: string, blobRoot: string): NodeJS.ProcessEnv {
  return {
    ...process.env,
    // The two seed children below are the only processes that get this, and both
    // point at this run's private loopback cluster.
    HOLO_DANGEROUS_ALLOW_PROD_DB: '1',
    DATABASE_URL: databaseUrl,
    DATABASE_URL_OWNER: databaseUrl,
    HOLO_BLOB_ROOT: blobRoot,
  };
}

/** One number out of a `select …` through the read-only reader. */
async function numberFrom(source: MigrateSource, statement: string, key: string): Promise<number> {
  const rows = await source.query<Record<string, unknown>>(statement);
  return Number(rows[0]?.[key] ?? -1);
}

/**
 * Build `<run>/snap`: the fixture world's restored cluster, its three blobs and
 * a manifest that says `dataset: fixture`.
 *
 * Nothing is written by SQL: the rows come from `db:migrate` and
 * `seed:e2e --search-corpus`, exactly as they do on the old system.
 */
async function buildFixtureSnapshot(): Promise<void> {
  snapDir = join(runDir, 'snap');
  const blobRoot = join(runDir, 'blobs');
  mkdirSync(blobRoot, { recursive: true });

  // 1. The restored cluster: `<snap>/pg`, owned by this run.
  const cluster = await startCluster(join(snapDir, 'pg'));
  stopCluster = cluster.stop;
  try {
    const admin = postgres(cluster.url, { max: 1, prepare: false, onnotice: () => {} });
    const origin = cluster.url.slice(0, cluster.url.lastIndexOf('/'));
    try {
      await admin.unsafe(`CREATE DATABASE "${SEED_DATABASE}"`);
    } finally {
      await admin.end({ timeout: 5 }).catch(() => undefined);
    }

    const seedUrl = `${origin}/${SEED_DATABASE}`;
    const env = seedEnvironment(seedUrl, blobRoot);

    // 2. The old system's own schema and content.
    await runHoloOrFail(['db:migrate', '--json'], env);
    const seeded = await runHoloOrFail(['seed:e2e', '--reset', '--search-corpus', '--json'], env);
    const report = JSON.parse(seeded.stdout) as {
      ok?: boolean;
      documents?: number;
      errors?: string[];
    };
    if (report.ok !== true) {
      throw new Error(
        `seed:e2e --search-corpus refused (${(report.errors ?? []).join('; ') || 'no reason given'})`
      );
    }
    if (report.documents !== FIXTURE_DOCUMENT_COUNT) {
      throw new Error(
        `seed:e2e --search-corpus wrote ${String(report.documents)} documents, not ${FIXTURE_DOCUMENT_COUNT}`
      );
    }

    // 3. A restored snapshot holds the old system's own database name.
    const rename = postgres(cluster.url, { max: 1, prepare: false, onnotice: () => {} });
    try {
      await rename.unsafe(`ALTER DATABASE "${SEED_DATABASE}" RENAME TO "${SNAPSHOT_DATABASE}"`);
    } finally {
      await rename.end({ timeout: 5 }).catch(() => undefined);
    }
  } finally {
    await cluster.stop();
    stopCluster = null;
  }

  // 4. The file bytes the snapshot carries, in the layout BlobStore writes.
  cpSync(blobRoot, join(snapDir, 'blobs'), { recursive: true });

  // 5. The snapshot's own record of itself, read through the reader the export uses.
  const source = await openSource(snapDir);
  let manifest: SnapshotManifest;
  try {
    const sizes = await source.tableSizes();
    const largest = await source.query<{ documents_content: number; passages_text: number }>(
      `select coalesce((select max(length(content)) from documents), 0)::int as documents_content,
              coalesce((select max(length(text)) from passages), 0)::int as passages_text`
    );
    const files = await source.query<{ n: number; bytes: number }>(
      'select count(*)::int as n, coalesce(sum(byte_size), 0)::bigint::int as bytes from file_objects'
    );
    const live = await numberFrom(
      source,
      'select count(*)::int as live from documents where share_token is not null',
      'live'
    );
    manifest = {
      dataset: 'fixture',
      source: `postgres://127.0.0.1:${String(cluster.port)}/${SNAPSHOT_DATABASE}`,
      taken_at: new Date().toISOString(),
      watermark: 'fixture world, no ordering',
      tables: sizes
        .filter((size) => size.exact)
        .map((size) => ({ name: size.table, rows: size.rowCount, bytes: size.bytes })),
      stays: [
        { name: 'queue_jobs', bytes: 0, reason: 'the fixture world writes no queue bookkeeping' },
      ],
      share_tokens: { live, withdrawn: 0 },
      largest_bytes: {
        documents_content: Number(largest[0]?.documents_content ?? 0),
        passages_text: Number(largest[0]?.passages_text ?? 0),
      },
      file_objects: {
        count: Number(files[0]?.n ?? 0),
        bytes: Number(files[0]?.bytes ?? 0),
      },
    };
  } finally {
    await source.close();
  }
  writeSnapshotManifest(snapDir, manifest);
}

/** A line the operator's transcript carries even when every test passes. */
function witness(line: string): void {
  process.stdout.write(`${line}\n`);
}

/** A share token in a transcript is never the whole token: its first 8 characters and `…`. */
function shownToken(token: string | null | undefined): string {
  if (token === null || token === undefined) return 'null';
  return `${token.slice(0, 8)}…`;
}

/** One part's lines, already parsed, from the bundle directory the export wrote. */
function partLines(dir: string, table: string): Record<string, unknown>[] {
  const file = join(dir, `${table}.jsonl`);
  if (!existsSync(file)) throw new Error(`the bundle holds no ${table} part: ${file}`);
  return readFileSync(file, 'utf8')
    .split('\n')
    .filter((line) => line.trim() !== '')
    .map((line) => JSON.parse(line) as Record<string, unknown>);
}

beforeAll(async () => {
  if (!PLATFORM_IT) {
    throw new Error(
      'MOVE-005 MOVE-EXPORT-TRANSFORM refuses to run without PLATFORM_IT=1 (never in CI, never skipped)'
    );
  }
  runDir = mkdtempSync(join(tmpdir(), 'move-005-'));
  await buildFixtureSnapshot();
}, FIXTURE_TIMEOUT_MS);

afterAll(async () => {
  if (stopCluster !== null) await stopCluster();
  if (runDir.length > 0) rmSync(runDir, { recursive: true, force: true });
}, TEST_TIMEOUT_MS);

describe('MOVE-EXPORT-TRANSFORM', () => {
  it(
    'AC-1 TC-1 TC-2: export writes every document with no creation writer and its own share link',
    async () => {
      const paths = snapshotPaths(snapDir);
      const exported = await runHolo(['migrate', 'export', '--snapshot', snapDir]);
      witness(`[export] exit ${String(exported.code)}\n${exported.stdout}${exported.stderr}`);
      expect(exported.code, 'export exits 0').toBe(0);
      expect(exported.stdout, 'the documents line').toContain(
        `documents ${FIXTURE_DOCUMENT_COUNT} rows`
      );
      expect(exported.stdout, 'the creation-writer line').toContain(
        `creation writer recorded on 0 of ${FIXTURE_DOCUMENT_COUNT} documents`
      );

      // ── the bundle as the archive would open it: every part's sha256 checked.
      const bundle = openBundle(paths.bundle);
      witness(
        `[bundle manifest] ${JSON.stringify(bundle.manifest.parts.map((part) => ({ table: part.table, rows: part.rows })))}`
      );
      expect(bundle.count('documents')).toBe(FIXTURE_DOCUMENT_COUNT);

      // ── TC-1: no creation writer, and no editor either.
      const documents = partLines(paths.bundle, 'documents');
      expect(documents).toHaveLength(FIXTURE_DOCUMENT_COUNT);
      for (const row of documents) {
        expect(
          row.writer_client_id,
          `document ${String(row.id)} carries no creation writer`
        ).toBeNull();
        expect(
          row.last_editor_client_id,
          `document ${String(row.id)} carries no last editor`
        ).toBeNull();
        expect(String(row.created_at)).toMatch(ISO_UTC);
      }

      // ── the restored cluster's own share columns, read through the reader.
      const source = await openSource(snapDir);
      try {
        const cluster = await source.query<{
          id: string;
          share_token: string | null;
          is_public: boolean | null;
        }>('select id::text as id, share_token, is_public from documents order by id');
        expect(cluster).toHaveLength(FIXTURE_DOCUMENT_COUNT);
        const byId = new Map(documents.map((row) => [String(row.id), row]));
        let compared = 0;
        for (const row of cluster) {
          const written = byId.get(row.id);
          expect(written, `the bundle holds document ${row.id}`).toBeDefined();
          expect(written?.share_token, `document ${row.id} keeps its share token`).toBe(
            row.share_token
          );
          expect(written?.is_public, `document ${row.id} keeps its live state`).toBe(
            row.is_public === null ? null : row.is_public ? 1 : 0
          );
          compared += 1;
        }
        expect(compared).toBe(FIXTURE_DOCUMENT_COUNT);
        const shared = cluster.filter((row) => row.share_token !== null);
        witness(
          `[share columns compared] ${String(compared)} documents, ${String(shared.length)} carrying a token`
        );

        // ── three ids side by side: the cluster's own share columns, the bundle's.
        const samples = [
          ...shared.slice(0, 3),
          ...cluster.filter((row) => row.share_token === null).slice(0, 1),
        ];
        for (const row of samples) {
          const writtenRow = byId.get(row.id);
          witness(
            `[share columns side by side] id=${row.id} cluster.share_token=${shownToken(row.share_token)} cluster.is_public=${String(row.is_public)} bundle.share_token=${shownToken(writtenRow?.share_token)} bundle.is_public=${String(writtenRow?.is_public)} same=${String(writtenRow?.share_token === row.share_token)}`
          );
        }

        // ── the manifest's counts are the cluster's counts.
        for (const table of MOVING_TABLES) {
          const counted = await numberFrom(source, `select count(*)::int as n from ${table}`, 'n');
          expect(bundle.count(table), `the bundle's ${table} count`).toBe(counted);
        }
      } finally {
        await source.close();
      }

      // ── no vector, no tsvector: the column never reaches a row.
      const passages = partLines(paths.bundle, 'passages');
      expect(passages.length).toBeGreaterThan(0);
      for (const row of passages) {
        expect(Object.keys(row), 'a passage row carries no embedding').not.toContain('embedding');
        expect(Object.keys(row), 'a passage row carries no search_vector').not.toContain(
          'search_vector'
        );
        expect(String(row.created_at)).toMatch(ISO_UTC);
      }
      for (const table of ['sources', 'file_objects', 'document_assets'] as const) {
        for (const row of partLines(paths.bundle, table)) {
          expect(String(row.created_at)).toMatch(ISO_UTC);
        }
      }

      // ── chat history and citations stay on the old system.
      for (const left of ['conversations.jsonl', 'chat_messages.jsonl', 'citations.jsonl']) {
        expect(existsSync(join(paths.bundle, left)), `the bundle holds no ${left}`).toBe(false);
      }

      // ── the file bytes travel with the bundle and match their digest.
      const files = partLines(paths.bundle, 'file_objects');
      expect(files.length).toBeGreaterThan(0);
      for (const row of files) {
        const bytes = readFileSync(join(paths.bundle, String(row.blob_path)));
        const digest = createHash('sha256').update(bytes).digest('hex');
        expect(digest, `file object ${String(row.id)} carries its own bytes`).toBe(
          String(row.sha256)
        );
      }
    },
    TEST_TIMEOUT_MS
  );

  it(
    'AC-1 TC-3: a rehearsal of the wrong dataset is refused before anything is written',
    async () => {
      const paths = snapshotPaths(snapDir);
      const manifestBefore = readFileSync(paths.manifest, 'utf8');
      const bundleBefore = readdirSync(paths.bundle).sort();

      const refused = await runHolo([
        'migrate',
        'rehearse',
        '--dataset',
        'snapshot',
        '--snapshot',
        snapDir,
        '--env',
        REHEARSAL_ENV,
      ]);
      const output = `${refused.stdout}\n${refused.stderr}`;
      witness(`[rehearse wrong dataset] exit ${String(refused.code)}\n${output}`);
      expect(refused.code, 'the wrong dataset is refused with exit 2').toBe(2);
      expect(output).toContain('this snapshot was taken from the fixture world (dataset fixture)');
      expect(output, 'a refusal never claims the copy is done').not.toContain('rehearsal copied');
      expect(existsSync(paths.rehearsal(REHEARSAL_ENV)), 'no checkpoint is written').toBe(false);
      expect(readFileSync(paths.manifest, 'utf8'), 'the snapshot is untouched').toBe(
        manifestBefore
      );
      expect(readdirSync(paths.bundle).sort(), 'the bundle is untouched').toEqual(bundleBefore);
    },
    TEST_TIMEOUT_MS
  );

  it(
    'AC-1: a rehearsal with no environment is refused with the production sentence',
    async () => {
      const refused = await runHolo([
        'migrate',
        'rehearse',
        '--dataset',
        'fixture',
        '--snapshot',
        snapDir,
      ]);
      const output = `${refused.stdout}\n${refused.stderr}`;
      witness(`[rehearse no env] exit ${String(refused.code)}\n${output}`);
      expect(refused.code, 'a missing --env is refused with exit 2').toBe(2);
      expect(output).toContain(
        'production is never read or written by a rehearsal command; pass --env <rehearsal stack>'
      );
      expect(output).not.toContain('rehearsal copied');
      expect(existsSync(snapshotPaths(snapDir).rehearsal(REHEARSAL_ENV))).toBe(false);
    },
    TEST_TIMEOUT_MS
  );

  it(
    'AC-1: the matching dataset runs the export stage, and a rerun reports it already complete',
    async () => {
      const paths = snapshotPaths(snapDir);
      const rehearseArgs = [
        'migrate',
        'rehearse',
        '--dataset',
        'fixture',
        '--snapshot',
        snapDir,
        '--env',
        REHEARSAL_ENV,
      ];

      // ── the bundle the standalone export already wrote is verified, not rebuilt.
      const first = await runHolo(rehearseArgs);
      witness(`[rehearse fixture] exit ${String(first.code)}\n${first.stdout}${first.stderr}`);
      expect(first.code, 'the matching dataset rehearses').toBe(0);
      expect(first.stdout, 'the export stage is verified against its bundle').toContain(
        'export: already complete — nothing changed'
      );
      expect(first.stdout, 'the last line never claims the vectors exist').toContain(VECTORS_LINE);
      expect(first.stdout).not.toContain('rehearsal complete');

      // The checkpoint is a real file, written by the runner.
      const checkpointOf = (): {
        env?: unknown;
        stages?: Array<{ name?: unknown; already_complete?: unknown }>;
      } =>
        JSON.parse(readFileSync(paths.rehearsal(REHEARSAL_ENV), 'utf8')) as {
          env?: unknown;
          stages?: Array<{ name?: unknown; already_complete?: unknown }>;
        };
      const verifiedCheckpoint = checkpointOf();
      witness(`[checkpoint after a verified pass] ${JSON.stringify(verifiedCheckpoint)}`);
      expect(verifiedCheckpoint.env).toBe(REHEARSAL_ENV);
      expect(verifiedCheckpoint.stages?.map((stage) => stage.name)).toEqual(['export']);
      expect(verifiedCheckpoint.stages?.[0]?.already_complete).toBe(true);

      // ── a deleted bundle is a gap the next pass fills: verify decides, never the log.
      rmSync(paths.bundle, { recursive: true, force: true });
      const rebuilt = await runHolo(rehearseArgs);
      witness(
        `[rehearse after the bundle was deleted] exit ${String(rebuilt.code)}\n${rebuilt.stdout}${rebuilt.stderr}`
      );
      expect(rebuilt.code, 'the gap is filled, not skipped').toBe(0);
      expect(rebuilt.stdout, 'the stage line states the counts and the writer').toMatch(
        new RegExp(
          `^export: ${String(FIXTURE_DOCUMENT_COUNT)} documents, .* written to .*/bundle — creation writer recorded on 0 of ${String(FIXTURE_DOCUMENT_COUNT)} documents$`,
          'm'
        )
      );
      expect(rebuilt.stdout).toContain(VECTORS_LINE);
      expect(rebuilt.stdout).not.toContain('rehearsal complete');
      expect(
        checkpointOf().stages?.[0]?.already_complete,
        'the log records a real run, not a skip'
      ).toBe(false);

      // ── and a third pass is quiet again.
      const second = await runHolo(rehearseArgs);
      witness(
        `[rehearse fixture again] exit ${String(second.code)}\n${second.stdout}${second.stderr}`
      );
      expect(second.code).toBe(0);
      expect(second.stdout).toContain('export: already complete — nothing changed');
      expect(second.stdout).toContain(VECTORS_LINE);
    },
    TEST_TIMEOUT_MS
  );

  it(
    'AC-1: --since and --until narrow the read to the rows the old system wrote in a window',
    async () => {
      const paths = snapshotPaths(snapDir);
      const exportArgs = (...window: string[]): string[] => [
        'migrate',
        'export',
        '--snapshot',
        snapDir,
        ...window,
      ];

      // ── an --until before any row exists reads nothing, and says so.
      const nothing = await runHolo(exportArgs('--until', '2000-01-01T00:00:00.000Z'));
      witness(
        `[window until 2000] exit ${String(nothing.code)}\n${nothing.stdout}${nothing.stderr}`
      );
      expect(nothing.code, 'a window with no rows still exports').toBe(0);
      expect(nothing.stdout, 'the documents line counts the window').toContain('documents 0 rows');
      expect(nothing.stdout).toContain('creation writer recorded on 0 of 0 documents');
      expect(openBundle(paths.bundle).count('documents'), 'the part holds the window only').toBe(0);
      expect(
        openBundle(paths.bundle).count('passages'),
        'every moving table is narrowed, not just documents'
      ).toBe(0);

      // ── a malformed timestamp is refused, and the bundle it would have replaced stays.
      const beforeRefusal = readdirSync(paths.bundle).sort();
      const refused = await runHolo(exportArgs('--since', 'not-a-timestamp'));
      const refusedOutput = `${refused.stdout}\n${refused.stderr}`;
      witness(`[window malformed] exit ${String(refused.code)}\n${refusedOutput}`);
      expect(refused.code, 'a malformed --since is refused with exit 2').toBe(2);
      expect(refusedOutput).toContain("--since 'not-a-timestamp' is not an ISO-8601 timestamp");
      expect(readdirSync(paths.bundle).sort(), 'the bundle is untouched').toEqual(beforeRefusal);

      // ── a window that spans every row writes every row: it narrows, never truncates.
      const everything = await runHolo(exportArgs('--since', '2000-01-01T00:00:00.000Z'));
      witness(
        `[window since 2000] exit ${String(everything.code)}\n${everything.stdout}${everything.stderr}`
      );
      expect(everything.code).toBe(0);
      expect(everything.stdout).toContain(`documents ${FIXTURE_DOCUMENT_COUNT} rows`);
      expect(everything.stdout).toContain(
        `creation writer recorded on 0 of ${FIXTURE_DOCUMENT_COUNT} documents`
      );
      const restored = openBundle(paths.bundle);
      expect(restored.count('documents'), 'the whole world is back').toBe(FIXTURE_DOCUMENT_COUNT);
      for (const row of partLines(paths.bundle, 'documents')) {
        expect(
          row.writer_client_id,
          `windowed document ${String(row.id)} keeps no writer`
        ).toBeNull();
      }
    },
    TEST_TIMEOUT_MS
  );
});
