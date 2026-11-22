/**
 * MOVE-001 — `bin/holo migrate inventory`: before anything moves, what moves,
 * what stays behind on purpose and what is still unknown.
 *
 * What this lane proves, against real services only:
 *
 * - FLOW-MIGR01-inventory-before-move (AC-1). On the fixture world (a throwaway
 *   Postgres 18 cluster filled by the old system's own seed CLI, its three
 *   committed PNG blobs under `<run>/blobs`), the bytes of
 *   `e2e-figure-b-1200x800.png` are deleted and `bin/holo migrate inventory
 *   --source <fixture url> --blobs <run>/blobs` is run: the first line starts
 *   `source: postgres://` and holds no password, `What will move` reads
 *   `documents 200` and `file objects 3 — … bytes found for 2 of 3`, `What stays
 *   behind on purpose` names `queue_jobs` and `subscription_content` and reads
 *   chat history and citations with `the new archive has no table for them yet`,
 *   `What is still unknown` names figure-b's file object with `no bytes found`
 *   and `withdrawn share links`, the last line is `Nothing was changed.`, and the
 *   exit code is 0. The documents checksum and the blob listing are identical
 *   afterwards, apart from the one file the test deleted.
 * - Putting figure-b's bytes back makes the same command read `bytes found for
 *   3 of 3` and drop figure-b from `What is still unknown` (AC-1, second run).
 * - `--json` prints the six snake_case keys with plain integers (boundary
 *   contract of the task).
 * - MOVE-INVENTORY-OLD-SYSTEM (AC-2). Against the real old system over the
 *   operator's own `ssh holocron` — production Postgres read inside a read-only
 *   transaction, the Docker volume `holocron-blobs` read-only — the same command
 *   prints `source: ssh://holocron`, at least 1,825 documents, the 1,155 file
 *   objects with their exact byte total and every one of their bytes found, the
 *   queue bookkeeping with 79 GB or more naming `queue_jobs`, `0 attachments`
 *   and `withdrawn share links` as unknowns, and `Nothing was changed.`
 *
 * Gating (never a skip):
 *   - Without PLATFORM_IT=1 the file throws its named refusal at module load.
 *   - A fleet `embed` role that is down fails the fixture world with the seed's
 *     own refusal, because `seed:e2e --search-corpus` probes it before writing.
 *   - The old-system lane fails with the host's own words when `ssh holocron`
 *     cannot be reached.
 *
 * Run (worktree root):
 *   PLATFORM_IT=1 pnpm vitest run --project integration \
 *     packages/platform/tests/integration/migrate/inventory.test.ts \
 *     -t "FLOW-MIGR01-inventory-before-move"
 *   PLATFORM_IT=1 pnpm vitest run --project integration \
 *     packages/platform/tests/integration/migrate/inventory.test.ts \
 *     -t "MOVE-INVENTORY-OLD-SYSTEM"
 */
import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createSql } from '../../../src/db/client.ts';
import { writeDocumentCorpus } from '../../../src/etl/corpus-write.ts';
import { type LocalCluster, startCluster } from '../../../src/migrate/local-cluster.ts';
import { openSource } from '../../../src/migrate/source.ts';
import { requirePlatformIt } from '../helpers/require-platform-it.ts';
import { buildFixtureWorld, type FixtureWorld } from './harness/fixture-world.ts';

requirePlatformIt('MOVE-001 FLOW-MIGR01-inventory-before-move + MOVE-INVENTORY-OLD-SYSTEM');

const execFileAsync = promisify(execFile);

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(HERE, '../../../../..');
/** The operator CLI, run exactly as the operator runs it: `bin/holo …`. */
const HOLO = join(REPO_ROOT, 'bin/holo');
/** The committed PNG whose bytes the seed wrote into the fixture blob directory. */
const FIGURE_B_SOURCE = join(
  REPO_ROOT,
  'packages/platform/src/db/fixtures/e2e-figure-b-1200x800.png'
);

/** A seed child process (200 documents + their embeddings) may take minutes. */
const FIXTURE_TIMEOUT_MS = 900_000;
/** One CLI call, one SSH read and 503.5 MB of hashing fit well inside this. */
const TEST_TIMEOUT_MS = 600_000;

/**
 * FIX-RH-04B — the outcome's evidence root and the candidate CLI entrypoint.
 *
 * Both are derived from this file, never from the working directory or an
 * inherited override, and the CLI is pinned in every child environment below so
 * an inherited `HOLO_CLI` cannot run a different checkout's CLI.
 */
const EVIDENCE_ROOT = join(REPO_ROOT, '.tmp', 'oc-move-known-worked', 'e2e-evidence');
const HOLO_TS = join(REPO_ROOT, 'packages/platform/src/cli/holo.ts');

/** The locked flow this lane is the playback of (gate steps 2 and 7). */
const FLOW_ID = 'FLOW-MIGR01-inventory-before-move';

/** The one place a flow's registered evidence path is computed. */
function evidenceArtifact(flow: string): string {
  return join(EVIDENCE_ROOT, `${flow}.json`);
}

/**
 * The only environment any `bin/holo` child gets.
 *
 * `HOLO_CLI` is assigned AFTER the inherited values are spread, so a stale
 * `HOLO_CLI` cannot run another checkout's CLI through this one's wrapper.
 * `HOLO_PRIMARY_ROOT` and `HOLO_REPO_ROOT` are removed so the wrapper cannot be
 * sent looking for a primary checkout, and the libpq target variables are
 * removed so a URL this lane passes is the target Postgres really opens.
 */
function candidateCliEnv(overrides: NodeJS.ProcessEnv = {}): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...process.env, ...overrides };
  delete env.HOLO_PRIMARY_ROOT;
  delete env.HOLO_REPO_ROOT;
  // Candidate-only replay: an inherited migration directory would run another
  // tree's schema under this checkout's CLI.
  delete env.HOLO_MIGRATIONS_DIR;
  for (const name of Object.keys(env)) {
    if (/^PG[A-Z]/.test(name)) delete env[name];
  }
  env.HOLO_CLI = HOLO_TS;
  return env;
}

const FIGURE_B = 'e2e-figure-b-1200x800.png';

/**
 * The six labels `What will move` must print. A missing label is a failure, so
 * a human report can never read as zero because its row is simply absent.
 *
 * These helpers are shared by the registered corpus flow and FIX-RH-04-LOCAL:
 * one oracle, two uses, so the local lane cannot drift from the registered one.
 */
const MOVING_LABELS = [
  'documents',
  'sources',
  'passages',
  'attachments',
  'file objects',
  'share tokens',
] as const;
type MovingLabel = (typeof MOVING_LABELS)[number];

/** The six labelled lines under `What will move`, trimmed and in order. */
function movingLines(stdout: string): string[] {
  const lines = stdout.split('\n');
  const start = lines.findIndex((line) => line.trim() === 'What will move');
  if (start < 0) throw new Error('the inventory printed no What will move section');
  const collected: string[] = [];
  for (const line of lines.slice(start + 1)) {
    const trimmed = line.trim();
    if (
      trimmed === '' ||
      trimmed === 'What stays behind on purpose' ||
      trimmed === 'What is still unknown' ||
      trimmed === 'Nothing was changed.'
    ) {
      if (trimmed === 'What stays behind on purpose' || trimmed === 'What is still unknown') break;
      continue;
    }
    collected.push(trimmed);
  }
  return collected;
}

/**
 * Every one of the six labels exactly once, with the integer printed
 * IMMEDIATELY after its label. `documents — 200` or a missing row fails: a
 * number found somewhere later in the line is not that label's count.
 */
function movingCounts(stdout: string): Record<MovingLabel, number> {
  const found = new Map<MovingLabel, number>();
  for (const line of movingLines(stdout)) {
    const label = MOVING_LABELS.find(
      (candidate) => line === candidate || line.startsWith(`${candidate} `)
    );
    if (label === undefined) continue;
    if (found.has(label)) throw new Error(`What will move printed '${label}' twice`);
    const match = /^\s+([0-9][0-9,]*)(?=$|[\s—(])/.exec(line.slice(label.length));
    if (match?.[1] === undefined) {
      throw new Error(`What will move printed no integer immediately after '${label}': ${line}`);
    }
    const digits = match[1];
    // Only a plain integer or correctly grouped thousands is a count. Stripping
    // every comma first would accept `1,23` or `12,34` as the number they spell.
    if (!/^\d+$/.test(digits) && !/^\d{1,3}(?:,\d{3})+$/.test(digits)) {
      throw new Error(`What will move printed a malformed integer for '${label}': ${line}`);
    }
    found.set(label, Number(digits.replace(/,/g, '')));
  }
  for (const label of MOVING_LABELS) {
    if (!found.has(label)) throw new Error(`What will move printed no '${label}' row`);
  }
  expect(found.size, 'every moving label is printed exactly once').toBe(MOVING_LABELS.length);
  return Object.fromEntries(found) as Record<MovingLabel, number>;
}

/** The `--json` rows, keyed by label, with the same presence rule. */
function jsonMovingCounts(stdout: string): Record<MovingLabel, number> {
  const document = JSON.parse(stdout) as {
    will_move?: Array<{ label?: string; rows?: number | null }>;
  };
  const found = new Map<MovingLabel, number>();
  for (const entry of document.will_move ?? []) {
    const label = MOVING_LABELS.find((candidate) => candidate === entry.label);
    if (label === undefined) continue;
    if (found.has(label)) throw new Error(`--json printed '${label}' twice`);
    if (typeof entry.rows !== 'number' || !Number.isInteger(entry.rows)) {
      throw new Error(`--json printed no integer rows for '${label}'`);
    }
    found.set(label, entry.rows);
  }
  for (const label of MOVING_LABELS) {
    if (!found.has(label)) throw new Error(`--json printed no '${label}' row`);
  }
  return Object.fromEntries(found) as Record<MovingLabel, number>;
}

/** Independent SQL: one projection per moving type, never the inventory's own query. */
async function independentMovingCounts(databaseUrl: string): Promise<Record<MovingLabel, number>> {
  const reader = await openSource(databaseUrl);
  try {
    const one = async (statement: string): Promise<number> => {
      const rows = await reader.query<{ n: string | number }>(statement);
      return Number(rows[0]?.n ?? -1);
    };
    return {
      documents: await one('select count(*)::bigint as n from public.documents'),
      sources: await one('select count(*)::bigint as n from public.sources'),
      passages: await one('select count(*)::bigint as n from public.passages'),
      attachments: await one('select count(*)::bigint as n from public.document_assets'),
      'file objects': await one('select count(*)::bigint as n from public.file_objects'),
      'share tokens': await one(
        'select count(*)::bigint as n from public.documents where share_token is not null'
      ),
    };
  } finally {
    await reader.close();
  }
}

/**
 * One inventory run — human and JSON — compared label by label with independent
 * SQL. Every caller gets the same oracle: the registered corpus flow and the
 * local seeded/zero worlds cannot disagree about what "all six counts match"
 * means.
 */
async function assertSixMovingCounts(
  databaseUrl: string,
  blobs: string,
  label: string
): Promise<{
  human: Record<MovingLabel, number>;
  json: Record<MovingLabel, number>;
  sql: Record<MovingLabel, number>;
}> {
  const sql = await independentMovingCounts(databaseUrl);
  const humanRun = await runHolo([
    'migrate',
    'inventory',
    '--source',
    databaseUrl,
    '--blobs',
    blobs,
  ]);
  expect(humanRun.code, `${label}: inventory exits 0\n${humanRun.stderr}`).toBe(0);
  const human = movingCounts(humanRun.stdout);

  const jsonRun = await runHolo([
    'migrate',
    'inventory',
    '--source',
    databaseUrl,
    '--blobs',
    blobs,
    '--json',
  ]);
  expect(jsonRun.code, `${label}: inventory --json exits 0\n${jsonRun.stderr}`).toBe(0);
  const json = jsonMovingCounts(jsonRun.stdout);

  for (const movingLabel of MOVING_LABELS) {
    expect(human[movingLabel], `${label}: human ${movingLabel}`).toBe(sql[movingLabel]);
    expect(json[movingLabel], `${label}: json ${movingLabel}`).toBe(sql[movingLabel]);
  }
  return { human, json, sql };
}

/** One `file_objects` row as the test reads it. */
type FileObjectRow = {
  id: string;
  content_hash: string;
  original_name: string | null;
};

let runDir = '';
let fixture: FixtureWorld | null = null;

/** Run `bin/holo …` with the pinned candidate environment and capture both streams. */
async function runHolo(
  args: readonly string[],
  env: NodeJS.ProcessEnv = candidateCliEnv(),
  timeout = TEST_TIMEOUT_MS
): Promise<{
  code: number;
  stdout: string;
  stderr: string;
}> {
  try {
    const result = await execFileAsync(HOLO, [...args], {
      cwd: REPO_ROOT,
      env,
      maxBuffer: 64 * 1024 * 1024,
      timeout,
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
  if (fixture === null) throw new Error('MOVE-001: the fixture world was not built');
  return fixture;
}

/** Write one block of evidence to stdout. */
function out(text: string): void {
  process.stdout.write(`${text}\n`);
}

/**
 * The md5 of every document's id and `updated_at`, in id order.
 *
 * A row added, changed or deleted anywhere in `documents` moves this value, so an
 * inventory that wrote anything would change it.
 */
async function documentsChecksum(): Promise<string> {
  const source = await openSource(world().databaseUrl);
  try {
    const rows = await source.query<{ checksum: string | null }>(
      "select md5(string_agg(id::text || coalesce(updated_at::text, ''), ',' order by id)) as checksum from documents"
    );
    return String(rows[0]?.checksum ?? '');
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

/** One file object's row, by original name. */
async function fileObjectRow(name: string): Promise<FileObjectRow> {
  const source = await openSource(world().databaseUrl);
  try {
    const rows = await source.query<FileObjectRow>(
      `select id::text as id, content_hash, original_name
         from file_objects
        where original_name = '${name}'`
    );
    const row = rows[0];
    if (row === undefined) {
      throw new Error(`MOVE-001: the fixture world holds no file object named ${name}`);
    }
    return row;
  } finally {
    await source.close();
  }
}

/** Where one content-addressed object's bytes live under the fixture blob root. */
function blobPath(contentHash: string): string {
  return join(world().blobDir, contentHash.slice(0, 2), contentHash.slice(2, 4), contentHash);
}

/** The lines printed under one inventory heading, up to the next heading. */
function section(stdout: string, heading: string): string {
  const lines = stdout.split('\n');
  const start = lines.findIndex((line) => line.trim() === heading);
  if (start < 0) return '';
  const collected: string[] = [];
  for (const line of lines.slice(start + 1)) {
    if (line.trim() === 'What will move') break;
    if (line.trim() === 'What stays behind on purpose') break;
    if (line.trim() === 'What is still unknown') break;
    if (line.trim() === 'Nothing was changed.') break;
    collected.push(line);
  }
  return collected.join('\n');
}

/** The document count the `What will move` section names. */
function documentsCount(stdout: string): number {
  const line = section(stdout, 'What will move')
    .split('\n')
    .map((entry) => entry.trim())
    .find((entry) => entry.startsWith('documents '));
  const match = /^documents ([\d,]+)$/.exec(line ?? '');
  return match?.[1] === undefined ? Number.NaN : Number(match[1].replace(/,/g, ''));
}

/** The queue bookkeeping's size in GB, as the `What stays behind on purpose` section prints it. */
function queueBookkeepingGb(stdout: string): number {
  const staying = section(stdout, 'What stays behind on purpose');
  const match = /queue bookkeeping ([\d.]+) GB\b/.exec(staying);
  return match?.[1] === undefined ? Number.NaN : Number(match[1]);
}

/** One section of the inventory as the operator reads it: trimmed, blank lines dropped. */
function sectionLines(stdout: string, heading: string): string[] {
  return section(stdout, heading)
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line !== '');
}

/**
 * The labelled counts the inventory printed, exactly as they appeared.
 *
 * Nothing is recomputed here: a label with no matching line is simply absent from
 * the artifact, so the record can never claim a number the operator did not read.
 */
function printedCounts(stdout: string): Record<string, string> {
  // Every line under a heading carries the inventory's two-space indent, so trim
  // first: `^label` then matches the line the operator actually read.
  const normalized = stdout
    .split('\n')
    .map((line) => line.trim())
    .join('\n');
  const patterns: readonly (readonly [label: string, pattern: RegExp])[] = [
    ['documents', /^documents ([\d,]+)$/m],
    ['sources', /^sources ([\d,]+)/m],
    ['passages', /^passages ([\d,]+)/m],
    ['attachments', /^attachments ([\d,]+)/m],
    ['file_objects', /^file objects ([\d,]+) —/m],
    ['bytes_found', /bytes found for (\d+ of \d+)/],
    ['share_tokens', /^share tokens ([\d,]+)/m],
    ['queue_bookkeeping_gb', /queue bookkeeping ([\d.]+) GB\b/],
    ['old_search_vectors', /^old search vectors ([\d,]+)/m],
  ];
  const counts: Record<string, string> = {};
  for (const [label, pattern] of patterns) {
    const found = pattern.exec(normalized)?.[1];
    if (found !== undefined) counts[label] = found;
  }
  return counts;
}

/** What one playback of the locked flow read off the operator's stdout. */
type FlowObservation = {
  flow: string;
  task: string;
  written_at: string;
  exit_code: number;
  source_line: string;
  headings: { heading: string; lines: number }[];
  counts: Record<string, string>;
  will_move: string[];
  stays_behind: string[];
  still_unknown: string[];
  promise: string;
  second_run: { exit_code: number; bytes_found: string | null; still_unknown: string[] };
};

/**
 * Write the artifact the locked flow declares: what this playback actually read.
 *
 * `run_flow.py` fingerprints the path before and after `run_cmd`, so this write is
 * what makes a green run provable as a fresh read; the runner then replaces the
 * file with its own receipt. Written last, after every assertion, so a run that
 * failed leaves no artifact behind.
 */
function writeFlowArtifact(observation: FlowObservation): void {
  const artifact = evidenceArtifact(observation.flow);
  mkdirSync(dirname(artifact), { recursive: true });
  writeFileSync(artifact, `${JSON.stringify(observation, null, 2)}\n`);
  out(`flow artifact → ${artifact}`);
}

describe('FLOW-MIGR01-inventory-before-move', () => {
  beforeAll(async () => {
    runDir = mkdtempSync(join(tmpdir(), 'move-001-'));
    fixture = await buildFixtureWorld(runDir, {
      runId: `m001_${process.pid.toString(36)}`,
      env: candidateCliEnv(),
    });
  }, FIXTURE_TIMEOUT_MS);

  afterAll(async () => {
    await fixture?.stop();
    if (runDir.length > 0) rmSync(runDir, { recursive: true, force: true });
  }, TEST_TIMEOUT_MS);

  it(
    'AC-1 TC-1 TC-2 TC-3 TC-5: the three plain-word sections before anything moves, the missing file named as unknown, and nothing changed',
    async () => {
      const figureB = await fileObjectRow(FIGURE_B);
      out(`figure-b: id=${figureB.id} content_hash=${figureB.content_hash}`);

      const checksumBefore = await documentsChecksum();
      const listingBefore = blobFiles();
      out(`documents checksum before=${checksumBefore}`);
      out(`blob files before=${String(listingBefore.length)}`);

      // ── the one change this test makes: figure-b's bytes are gone ─────────
      const figureBPath = blobPath(figureB.content_hash);
      rmSync(figureBPath);

      // ── run 1: figure-b is unknown, everything else is named ──────────────
      const first = await runHolo([
        'migrate',
        'inventory',
        '--source',
        world().databaseUrl,
        '--blobs',
        world().blobDir,
      ]);
      out(`run 1 → exit=${first.code}\n${first.stdout}${first.stderr}`);
      expect(first.code, 'a read exits 0').toBe(0);

      const firstLines = first.stdout.split('\n');
      expect(firstLines[0], 'the first line names the source').toMatch(
        /^source: postgres:\/\/postgres@127\.0\.0\.1:\d+\/holocron_test_migrate_[a-z0-9_]+ \(read \d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z\)$/
      );
      expect(firstLines[0], 'no password is printed').not.toMatch(/:\*\*\*@|password=/);

      const willMove = section(first.stdout, 'What will move');
      out(`What will move →\n${willMove}`);
      expect(willMove, 'the fixture world holds 200 documents').toContain('documents 200');
      expect(willMove, 'the three file objects are named with their bytes check').toContain(
        'file objects 3 —'
      );
      expect(willMove, 'figure-b’s bytes are missing, so 2 of 3').toContain(
        'bytes found for 2 of 3'
      );
      expect(willMove, 'attachments sit beside a plain label').toContain('attachments');
      expect(willMove, 'chat history never moves').not.toContain('chat history');
      expect(willMove, 'citations never move').not.toContain('citations');

      const stays = section(first.stdout, 'What stays behind on purpose');
      out(`What stays behind on purpose →\n${stays}`);
      expect(stays, 'queue bookkeeping is named as staying behind').toContain('queue_jobs');
      expect(stays, 'a retired workload table is named').toContain('subscription_content');
      expect(stays, 'chat history stays behind with its reason').toContain('chat history');
      expect(stays, 'citations stay behind with their reason').toContain('citations');
      expect(
        stays.match(/the new archive has no table for them yet/g)?.length ?? 0
      ).toBeGreaterThanOrEqual(2);
      expect(stays, 'the old search vectors stay behind').toContain('old search vectors');

      const unknown = section(first.stdout, 'What is still unknown');
      out(`What is still unknown →\n${unknown}`);
      const figureBLine = unknown.split('\n').find((line) => line.includes(figureB.id)) ?? '';
      out(`figure-b line: ${figureBLine}`);
      expect(figureBLine, 'the object with no bytes is named by id').toContain(FIGURE_B);
      expect(figureBLine, 'and says no bytes were found').toContain('no bytes found');
      expect(unknown, 'withdrawn share links are an unknown, never a count').toContain(
        'withdrawn share links'
      );
      expect(unknown, 'the unknown section is never empty').not.toBe('nothing');
      expect(first.stdout, 'no line claims a withdrawn count').not.toMatch(/\d+ withdrawn/);
      expect(first.stdout, 'the command is registered').not.toContain('unknown subcommand');

      const trailing = firstLines.filter((line) => line.trim() !== '');
      expect(trailing.at(-1), 'the last line is the promise').toBe('Nothing was changed.');

      // ── nothing changed: the database and the blob directory are as they were ──
      expect(await documentsChecksum(), 'the documents checksum is unchanged').toBe(checksumBefore);
      expect(blobFiles(), 'the inventory deleted nothing and created nothing').toEqual(
        listingBefore.filter((path) => path !== relative(world().blobDir, figureBPath))
      );

      // ── the same request as a machine document: six snake_case keys ────────
      const asJson = await runHolo([
        'migrate',
        'inventory',
        '--source',
        world().databaseUrl,
        '--blobs',
        world().blobDir,
        '--json',
      ]);
      out(`--json → exit=${asJson.code}\n${asJson.stdout}${asJson.stderr}`);
      expect(asJson.code, 'the json read exits 0').toBe(0);
      const document = JSON.parse(asJson.stdout) as Record<string, unknown>;
      expect(Object.keys(document).sort()).toEqual([
        'changed',
        'read_at',
        'source',
        'stays_behind',
        'unknown',
        'will_move',
      ]);
      expect(document.changed, 'the document never claims a change').toBe(false);
      expect(String(document.source), 'the json source is the printed source line').toContain(
        'postgres://'
      );
      const willMoveDocument = document.will_move as { label: string; rows: number | null }[];
      const documentsEntry = willMoveDocument.find((entry) => entry.label === 'documents');
      expect(documentsEntry?.rows, 'json numbers are plain integers').toBe(200);

      // ── all six moving counts, the same oracle the local lane uses ────────
      const six = await assertSixMovingCounts(
        world().databaseUrl,
        world().blobDir,
        'registered corpus'
      );
      expect(six.sql.documents, 'the registered corpus holds 200 documents').toBe(200);
      expect(six.sql.sources, 'the corpus really holds sources').toBeGreaterThan(0);
      expect(six.sql.passages, 'the corpus really holds passages').toBeGreaterThan(0);
      expect(six.sql['file objects'], 'the corpus holds its three file objects').toBe(3);
      for (const movingLabel of MOVING_LABELS) {
        expect(six.human[movingLabel], `registered human ${movingLabel}`).toBe(
          six.sql[movingLabel]
        );
        expect(six.json[movingLabel], `registered json ${movingLabel}`).toBe(six.sql[movingLabel]);
      }

      // ── put figure-b’s bytes back, exactly where the seed put them ─────────
      mkdirSync(dirname(figureBPath), { recursive: true });
      copyFileSync(FIGURE_B_SOURCE, figureBPath);
      expect(readFileSync(figureBPath).length, 'figure-b’s bytes are back').toBeGreaterThan(0);

      // ── run 2: 3 of 3 bytes found, figure-b no longer unknown ─────────────
      const second = await runHolo([
        'migrate',
        'inventory',
        '--source',
        world().databaseUrl,
        '--blobs',
        world().blobDir,
      ]);
      out(`run 2 → exit=${second.code}\n${second.stdout}${second.stderr}`);
      expect(second.code, 'the second read exits 0').toBe(0);
      expect(section(second.stdout, 'What will move'), 'every byte is found now').toContain(
        'bytes found for 3 of 3'
      );
      expect(second.stdout, 'no object is unknown now').not.toContain('no bytes found');
      expect(second.stdout, 'figure-b is no longer named as unknown').not.toContain(figureB.id);
      expect(second.stdout, 'the promise holds on the second run too').toContain(
        'Nothing was changed.'
      );

      expect(await documentsChecksum(), 'the documents checksum is still unchanged').toBe(
        checksumBefore
      );
      expect(blobFiles(), 'the blob directory holds exactly the files it held').toEqual(
        listingBefore
      );

      // ── the flow's declared artifact: what this playback read ─────────────
      // Written last, after every assertion, so a run that failed leaves no
      // artifact and can never be read as a green playback.
      writeFlowArtifact({
        flow: FLOW_ID,
        task: 'MOVE-001',
        written_at: new Date().toISOString(),
        exit_code: first.code,
        source_line: firstLines[0] ?? '',
        headings: [
          { heading: 'What will move', lines: sectionLines(first.stdout, 'What will move').length },
          {
            heading: 'What stays behind on purpose',
            lines: sectionLines(first.stdout, 'What stays behind on purpose').length,
          },
          {
            heading: 'What is still unknown',
            lines: sectionLines(first.stdout, 'What is still unknown').length,
          },
        ],
        counts: printedCounts(first.stdout),
        will_move: sectionLines(first.stdout, 'What will move'),
        stays_behind: sectionLines(first.stdout, 'What stays behind on purpose'),
        still_unknown: sectionLines(first.stdout, 'What is still unknown'),
        promise: trailing.at(-1) ?? '',
        second_run: {
          exit_code: second.code,
          bytes_found: printedCounts(second.stdout).bytes_found ?? null,
          still_unknown: sectionLines(second.stdout, 'What is still unknown'),
        },
      });
    },
    TEST_TIMEOUT_MS
  );
});

describe('MOVE-INVENTORY-OLD-SYSTEM', () => {
  it(
    'AC-2 TC-4: the real old system over real SSH, read only, with its real moves, stays and unknowns',
    async () => {
      const result = await runHolo(['migrate', 'inventory']);
      out(`bin/holo migrate inventory → exit=${result.code}\n${result.stdout}${result.stderr}`);
      expect(result.code, 'a read exits 0').toBe(0);

      const firstLine = result.stdout.split('\n')[0] ?? '';
      expect(firstLine, 'the old system is named as the source').toMatch(
        /^source: ssh:\/\/holocron \(the old system, read \d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z\)$/
      );

      const willMove = section(result.stdout, 'What will move');
      out(`What will move →\n${willMove}`);
      expect(
        documentsCount(result.stdout),
        'at least the documents the old system holds'
      ).toBeGreaterThanOrEqual(1825);
      expect(willMove, 'every file object’s bytes were found').toContain(
        'file objects 1,155 — 503.5 MB (503,549,928 bytes)'
      );
      expect(willMove, 'the byte check reads 1,155 of 1,155').toContain(
        'bytes found for 1,155 of 1,155'
      );
      expect(willMove, 'the old system links none of its file objects').toContain('attachments 0');
      expect(willMove, 'the share tokens are counted, never withdrawn').toMatch(
        /share tokens [\d,]+ \(the public links in circulation;/
      );

      const stays = section(result.stdout, 'What stays behind on purpose');
      out(`What stays behind on purpose →\n${stays}`);
      expect(stays, 'queue bookkeeping is named').toContain('queue_jobs');
      expect(
        queueBookkeepingGb(result.stdout),
        'the queue bookkeeping is at least 79 GB'
      ).toBeGreaterThanOrEqual(79);
      expect(stays, 'chat history stays behind').toContain('chat history');
      expect(stays, 'citations stay behind').toContain('citations');
      expect(stays, 'the old search vectors stay behind').toContain('old search vectors');

      const unknown = section(result.stdout, 'What is still unknown');
      out(`What is still unknown →\n${unknown}`);
      expect(unknown, 'withdrawn share links cannot be counted').toContain('withdrawn share links');
      expect(unknown, 'which document each file object belongs to is unknown').toContain(
        'which document each of the 1,155 file objects belongs to'
      );
      expect(unknown, 'and says why: the old system links none of them').toContain(
        'the old system links none of them to a document (0 attachments)'
      );
      expect(result.stdout, 'no line claims a withdrawn count').not.toMatch(/\d+ withdrawn/);
      expect(result.stdout, 'a password never prints').not.toMatch(/:\*\*\*@|password=/);
      expect(result.stdout, 'not one file object misses its bytes').not.toContain(
        'bytes found for 0 of 1,155'
      );
      expect(result.stdout, 'the command is registered').not.toContain('unknown subcommand');

      const trailing = result.stdout.split('\n').filter((line) => line.trim() !== '');
      expect(trailing.at(-1), 'the last line is the promise').toBe('Nothing was changed.');
    },
    TEST_TIMEOUT_MS
  );
});

/**
 * FIX-RH-04-LOCAL — six independent moving counts, an explicit zero, and the
 * controls that keep a missing row from reading as zero.
 *
 * A private Postgres 18 cluster holds two databases: one filled by the
 * candidate default seed (documents, sources, passages, attachments, file
 * objects and share tokens all above zero) and one only migrated (all six
 * genuinely zero). Each is read three ways — the operator's human output, its
 * `--json` document, and independent SQL — and every label must agree in all
 * three. No hosted service is touched.
 */
describe('FIX-RH-04-LOCAL inventory counts', () => {
  const RUN = randomUUID().replace(/-/g, '').slice(0, 10);
  const SOURCE_DB = `holocron_test_fixrh04_${RUN}`;
  const ZERO_DB = `holocron_test_fixrh04zero_${RUN}`;

  let localRunDir = '';
  let localCluster: LocalCluster | null = null;
  let sourceUrl = '';
  let zeroUrl = '';
  let blobRoot = '';
  let zeroBlobRoot = '';

  function adminUrl(cluster: LocalCluster): string {
    const parsed = new URL(cluster.url);
    parsed.pathname = '/postgres';
    return parsed.toString();
  }

  async function createDatabase(cluster: LocalCluster, name: string): Promise<string> {
    if (!/^holocron_test[a-z0-9_]*$/.test(name)) throw new Error(`refusing database ${name}`);
    const admin = createSql(adminUrl(cluster), { max: 1 });
    try {
      await admin.unsafe(`CREATE DATABASE ${name}`);
    } finally {
      await admin.end({ timeout: 5 }).catch(() => undefined);
    }
    const target = new URL(cluster.url);
    target.pathname = `/${name}`;
    return target.toString();
  }

  async function dropDatabase(cluster: LocalCluster, name: string): Promise<void> {
    if (!/^holocron_test[a-z0-9_]*$/.test(name)) return;
    const admin = createSql(adminUrl(cluster), { max: 1 });
    try {
      await admin.unsafe(
        `SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = '${name}' AND pid <> pg_backend_pid()`
      );
      await admin.unsafe(`DROP DATABASE IF EXISTS ${name}`);
    } finally {
      await admin.end({ timeout: 5 }).catch(() => undefined);
    }
  }

  async function documentsChecksum(databaseUrl: string): Promise<string> {
    const reader = await openSource(databaseUrl);
    try {
      const rows = await reader.query<{ checksum: string | null }>(
        "select md5(string_agg(id::text || coalesce(updated_at::text, ''), ',' order by id)) as checksum from public.documents"
      );
      return String(rows[0]?.checksum ?? '');
    } finally {
      await reader.close();
    }
  }

  /**
   * The default seed writes documents, not a documents corpus. The product's own
   * corpus writer — the same one the search-corpus seed calls — creates genuine
   * sources and passages for one seeded document without the fleet: it records
   * NULL embeddings and makes no network call. This test writes no SQL itself.
   */
  async function seedLocalCorpus(): Promise<{ sources: number; passages: number }> {
    const reader = await openSource(sourceUrl);
    let document: {
      id: string;
      title: string | null;
      content: string | null;
      created_at_ms: string;
    };
    try {
      const rows = await reader.query<typeof document>(
        `select id::text as id, title, content,
                (extract(epoch from created_at) * 1000)::bigint::text as created_at_ms
           from public.documents
          order by length(content) desc nulls last, id
          limit 1`
      );
      const first = rows[0];
      if (first === undefined)
        throw new Error('the seeded source holds no document for the corpus');
      document = first;
    } finally {
      await reader.close();
    }
    const writer = createSql(sourceUrl, { max: 1 });
    try {
      const written = await writeDocumentCorpus(writer, {
        id: document.id,
        title: document.title,
        content: document.content,
        created_at_ms: Number(document.created_at_ms),
      });
      return { sources: 1, passages: written.passageCount };
    } finally {
      await writer.end({ timeout: 5 }).catch(() => undefined);
    }
  }

  beforeAll(async () => {
    if (!existsSync(HOLO_TS))
      throw new Error(`FIX-RH-04-LOCAL needs the candidate CLI at ${HOLO_TS}`);
    localRunDir = mkdtempSync(join(tmpdir(), 'fix-rh-04-'));
    blobRoot = join(localRunDir, 'blobs');
    zeroBlobRoot = join(localRunDir, 'empty-blobs');
    mkdirSync(blobRoot, { recursive: true });
    mkdirSync(zeroBlobRoot, { recursive: true });

    localCluster = await startCluster(join(localRunDir, 'pg'));
    sourceUrl = await createDatabase(localCluster, SOURCE_DB);
    zeroUrl = await createDatabase(localCluster, ZERO_DB);

    const sourceEnv = candidateCliEnv({
      DATABASE_URL: sourceUrl,
      DATABASE_URL_OWNER: sourceUrl,
      HOLO_BLOB_ROOT: blobRoot,
    });
    assertHoloExit(await runHolo(['db:migrate', '--json'], sourceEnv), 'source db:migrate');
    const seed = await runHolo(['seed:e2e', '--reset', '--json'], sourceEnv, FIXTURE_TIMEOUT_MS);
    assertHoloExit(seed, 'source default seed');
    const seeded = JSON.parse(seed.stdout) as { ok?: boolean; documents?: number };
    expect(seeded.ok, `the default seed refused: ${seed.stdout}`).toBe(true);
    expect(seeded.documents, 'the default seed writes 19 documents').toBe(19);
    const corpus = await seedLocalCorpus();
    expect(corpus.passages, 'the product corpus writer really wrote passages').toBeGreaterThan(0);

    const zeroEnv = candidateCliEnv({
      DATABASE_URL: zeroUrl,
      DATABASE_URL_OWNER: zeroUrl,
      HOLO_BLOB_ROOT: zeroBlobRoot,
    });
    assertHoloExit(await runHolo(['db:migrate', '--json'], zeroEnv), 'zero db:migrate');
  }, 1_200_000);

  afterAll(async () => {
    if (localCluster !== null) {
      await dropDatabase(localCluster, SOURCE_DB).catch(() => undefined);
      await dropDatabase(localCluster, ZERO_DB).catch(() => undefined);
      await localCluster.stop();
      localCluster = null;
    }
    if (localRunDir !== '') rmSync(localRunDir, { recursive: true, force: true });
  }, 300_000);

  /** The CLI must answer; a refusal here is the lane's failure, with its words. */
  function assertHoloExit(
    run: { code: number; stdout: string; stderr: string },
    what: string
  ): void {
    if (run.code === 0) return;
    throw new Error(
      `${what} exited ${String(run.code)}\nstdout:\n${run.stdout}\nstderr:\n${run.stderr}`
    );
  }

  it('FIX-RH-04-LOCAL checks six independent moving counts, an explicit zero and the missing-byte control', async () => {
    const checksumBefore = await documentsChecksum(sourceUrl);

    const baseline = await assertSixMovingCounts(sourceUrl, blobRoot, 'seeded source');
    expect(baseline.sql.documents).toBe(19);
    expect(baseline.sql.attachments).toBe(6);
    expect(baseline.sql['file objects']).toBe(3);
    expect(baseline.sql['share tokens']).toBe(19);
    expect(baseline.sql.sources, 'the seeded source really holds a source').toBeGreaterThan(0);
    expect(baseline.sql.passages, 'one source spans multiple passages').toBeGreaterThan(
      baseline.sql.sources
    );

    const baselineHuman = await runHolo([
      'migrate',
      'inventory',
      '--source',
      sourceUrl,
      '--blobs',
      blobRoot,
    ]);
    expect(baselineHuman.stdout).toContain('bytes found for 3 of 3');

    // ── a missing or malformed human row can never read as zero ───────────
    expect(() => movingCounts(baselineHuman.stdout.replace(/^\s*attachments .*$/m, ''))).toThrow(
      /printed no 'attachments' row/
    );
    expect(() =>
      movingCounts(baselineHuman.stdout.replace(/^\s*attachments .*$/m, '  attachments — 0'))
    ).toThrow(/no integer immediately after 'attachments'/);
    expect(() =>
      movingCounts(baselineHuman.stdout.replace(/^\s*documents .*$/m, '  documents — 19'))
    ).toThrow(/no integer immediately after 'documents'/);
    expect(() =>
      movingCounts(baselineHuman.stdout.replace(/^\s*documents .*$/m, '  documents 1,23'))
    ).toThrow(/malformed integer for 'documents'/);
    expect(() =>
      movingCounts(baselineHuman.stdout.replace(/^\s*sources .*$/m, '  sources 12,34'))
    ).toThrow(/malformed integer for 'sources'/);

    // ── one file object's bytes are gone: 2 of 3, counts unchanged ────────
    const reader = await openSource(sourceUrl);
    let contentHash = '';
    try {
      const rows = await reader.query<{ content_hash: string }>(
        `select content_hash from public.file_objects where original_name = '${FIGURE_B}'`
      );
      contentHash = String(rows[0]?.content_hash ?? '');
    } finally {
      await reader.close();
    }
    if (!/^[0-9a-f]{64}$/.test(contentHash)) {
      throw new Error('the seeded source holds no figure-b content hash');
    }
    const figurePath = join(
      blobRoot,
      contentHash.slice(0, 2),
      contentHash.slice(2, 4),
      contentHash
    );
    expect(existsSync(figurePath), 'figure-b bytes are in the seeded blob root').toBe(true);
    rmSync(figurePath);
    expect(existsSync(figurePath)).toBe(false);

    const missingBytes = await assertSixMovingCounts(sourceUrl, blobRoot, 'one missing byte set');
    expect(missingBytes.human['file objects']).toBe(baseline.sql['file objects']);
    const missingHuman = await runHolo([
      'migrate',
      'inventory',
      '--source',
      sourceUrl,
      '--blobs',
      blobRoot,
    ]);
    expect(missingHuman.stdout).toContain('bytes found for 2 of 3');

    // ── the bytes go back: 3 of 3, and the source never changed ───────────
    mkdirSync(dirname(figurePath), { recursive: true });
    copyFileSync(FIGURE_B_SOURCE, figurePath);
    const restored = await assertSixMovingCounts(sourceUrl, blobRoot, 'restored bytes');
    expect(restored.human).toEqual(baseline.human);
    expect(restored.json).toEqual(baseline.json);
    const restoredHuman = await runHolo([
      'migrate',
      'inventory',
      '--source',
      sourceUrl,
      '--blobs',
      blobRoot,
    ]);
    expect(restoredHuman.stdout).toContain('bytes found for 3 of 3');
    expect(restoredHuman.stdout).toContain('Nothing was changed.');
    expect(await documentsChecksum(sourceUrl)).toBe(checksumBefore);

    // ── a freshly migrated database answers six explicit zeros ────────────
    const zero = await assertSixMovingCounts(zeroUrl, zeroBlobRoot, 'zero-row database');
    for (const label of MOVING_LABELS) {
      expect(zero.sql[label], `zero SQL ${label}`).toBe(0);
      expect(zero.human[label], `zero human ${label}`).toBe(0);
      expect(zero.json[label], `zero json ${label}`).toBe(0);
    }
    const zeroHuman = await runHolo([
      'migrate',
      'inventory',
      '--source',
      zeroUrl,
      '--blobs',
      zeroBlobRoot,
    ]);
    const zeroLines = movingLines(zeroHuman.stdout);
    for (const label of MOVING_LABELS) {
      expect(
        zeroLines.some((line) => line === label || line.startsWith(`${label} `)),
        `the zero database prints an explicit '${label}' row`
      ).toBe(true);
    }
    expect(zeroHuman.stdout).toMatch(/^\s*attachments 0\b/m);

    // ── the local observation is stdout only, never the registered artifact ─
    // FLOW-MIGR01-inventory-before-move owns its registered path; this lane must
    // not overwrite it with a local observation.
    process.stdout.write(
      `[FIX-RH-04-LOCAL] inventory counts ${JSON.stringify({
        source: {
          database: SOURCE_DB,
          counts: baseline.sql,
          human: baseline.human,
          json: baseline.json,
        },
        zero: {
          database: ZERO_DB,
          counts: zero.sql,
          human: zero.human,
          json: zero.json,
        },
        controls: {
          missing_bytes: 'bytes found for 2 of 3, six counts unchanged',
          restored_bytes: 'bytes found for 3 of 3, documents checksum unchanged',
          zero_rows: 'all six labels printed with an explicit 0',
          malformed_rows:
            'omitted, misplaced-count and malformed-grouping rows (1,23 / 12,34) all fail the parser',
        },
      })}\n`
    );
  }, 1_200_000);
});
