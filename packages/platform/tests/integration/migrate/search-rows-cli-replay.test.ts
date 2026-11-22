/**
 * CLEAN-MIGR-02 — `holo migrate search-rows` replayed as the operator runs it.
 *
 * Moving the report/draft operation out of the CLI must not change a single
 * byte the operator sees or holds. This lane replays the real command against
 * disposable inputs only:
 *
 * - its own Postgres 18 fixture world (`buildFixtureWorld`, the 200-document
 *   seeded corpus) and its own snapshot directory under that run's temp root,
 *   taken with `bin/holo migrate snapshot` from the fixture's own URL and blob
 *   root — never the operator's `~/holocron-snapshot`;
 * - its own isolated HOME for every CLI subprocess and for every direct call, so
 *   the approval record is this run's and no approval file can appear;
 * - one non-canonical 25-row file, written once, copied fresh per case, so no
 *   input is appended to twice and every original byte can be compared after.
 *
 * Every file comparison is on raw bytes, never on decoded text: an untouched
 * copy must be byte-identical, the draft's insertion must be exactly the two
 * serialized rows between the original prefix and suffix, and the candidate
 * file must be unchanged after every refusal.
 *
 * Cases: the plain and `--json` report (three lines / one indented envelope),
 * the plain and `--json` draft (six lines, exactly q26/q27 inserted between the
 * original prefix and suffix, the two outputs byte-identical), the missing
 * `--candidates` refusal, and the unresolved-row refusal after the old side was
 * opened (plain, `--json` and the direct operation: no report, no byte changed).
 * The post-open refusals name the exact missing title `No Such Fixture
 * Document` and supply only the two rows the successful draft confirmed, so the
 * refusal comes from resolving the file's own bad row. Every refusal's exit
 * status is asserted as the literal `2`, never read back from production's own
 * constant.
 *
 * Lifecycle is proved on the snapshot's OWN cluster, never the seed's: the
 * direct operation's synchronous `onReport` sees `pg/postmaster.pid` present and
 * `pg_ctl status` answering for that directory; the instant the operation
 * returns — and after a consumer that throws, and after the unresolved-row
 * refusal — the same directory reports `pg_ctl status` exit 3 with no
 * postmaster. That is the awaited `finally`, observed in this still-running
 * process, not a process-exit hook.
 *
 * Nothing here reads or writes `~/holocron-snapshot`, `~/known-answers.json` or
 * `~/known-answers-approval.txt`.
 *
 * Run (worktree root):
 *   PLATFORM_IT=1 pnpm vitest run --project integration \
 *     packages/platform/tests/integration/migrate/search-rows-cli-replay.test.ts
 */
import { execFile, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import postgres from 'postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  type KnownAnswerEntry,
  queryWords,
  readKnownAnswerFile,
} from '../../../src/migrate/known-answers.ts';
import { pgTool } from '../../../src/migrate/local-cluster.ts';
import { type DraftCandidate, withSearchRowsReport } from '../../../src/migrate/search-rows.ts';
import { MIGRATE_EXIT, MigrateError } from '../../../src/migrate/source.ts';
import { requirePlatformIt } from '../helpers/require-platform-it.ts';
import { buildFixtureWorld, type FixtureWorld } from './harness/fixture-world.ts';

requirePlatformIt('CLEAN-MIGR-02-CLI-REPLAY');

/** This file → migrate → integration → tests → platform → packages → the repository root. */
const HERE = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(HERE, '../../../../..');

/** The operator CLI, run exactly as the operator runs it. */
const HOLO = join(REPO_ROOT, 'bin', 'holo');

/** This candidate checkout's own CLI entry point, pinned against inheritance. */
const HOLO_ENTRY = join(REPO_ROOT, 'packages', 'platform', 'src', 'cli', 'holo.ts');

const execFileAsync = promisify(execFile);

/** How long one `bin/holo` call may take: a snapshot's cluster start plus queries. */
const CLI_TIMEOUT_MS = 300_000;

/** The report the operator's 25-row file must print, line for line. */
const REPORT_LINES = [
  'known-answer file: 25 rows, 19 distinct questions, 6 asked twice',
  'meaning-alone rows: 0 of 25 — every row shares at least two words with its document',
  'approval record: ~/known-answers-approval.txt is missing — the two meaning-alone rows are not approved yet',
] as const;

/** The last line every draft report ends with: the owner's approval is the next step. */
const ASK_OWNER =
  'ask the owner to approve these two rows in ~/known-answers-approval.txt (gate step 21) before the searches run';

/** The exact title the old system does not hold, used by every post-open refusal. */
const MISSING_TITLE = 'No Such Fixture Document';

/** `e2eUuid('b', n)` — the fixture corpus's own document id for document n. */
function fixtureDocumentId(n: number): string {
  return `00000000-0000-4000-8000-${`b${n.toString(16).padStart(11, '0')}`}`;
}

/**
 * Document 20 `Serving economics of small models` — the corpus's designed
 * zero-shared-words neighbor (`q26`/`q27`'s known document).
 */
const NEIGHBOR_ID = fixtureDocumentId(20);

/**
 * Planner-drafted candidates for document 20 — topical paraphrases in words the
 * corpus guarantees appear nowhere in its title or text, each judged at draft
 * time with `sharedWordsIn` and confirmed by the old system's own meaning search
 * before any row is written. The same pool the landed MOVE-012 lane uses.
 */
const DRAFT_POOL: readonly DraftCandidate[] = [
  { query: 'frugal tariff math', document: NEIGHBOR_ID },
  { query: 'cost per token across providers', document: NEIGHBOR_ID },
  { query: 'token cost across providers', document: NEIGHBOR_ID },
  { query: 'cost across providers per token', document: NEIGHBOR_ID },
  { query: 'frugal cost math', document: NEIGHBOR_ID },
  { query: 'tariff math providers', document: NEIGHBOR_ID },
];

/**
 * Build the 25-row operator file from real document rows: 19 distinct queries,
 * 6 asked twice with a different document, every row sharing at least two words
 * with its document. Derived from the seeded titles, never typed in here.
 */
function build25RowFile(
  docs: ReadonlyArray<{ id: string; title: string; content: string }>
): KnownAnswerEntry[] {
  const entries: KnownAnswerEntry[] = [];
  const usedIds = new Set<string>();

  const pairs: Array<{ query: string; idA: string; idB: string }> = [];
  for (let i = 0; i < docs.length && pairs.length < 6; i++) {
    const left = docs[i];
    if (left === undefined || usedIds.has(left.id)) continue;
    for (let j = i + 1; j < docs.length && pairs.length < 6; j++) {
      const right = docs[j];
      if (right === undefined || usedIds.has(right.id)) continue;
      const wordsA = queryWords(left.title);
      const wordsB = queryWords(right.title);
      const shared = wordsA.filter((w) => wordsB.includes(w) && w.length > 2);
      if (shared.length >= 2) {
        pairs.push({
          query: shared.slice(0, 2).join(' '),
          idA: left.id,
          idB: right.id,
        });
        usedIds.add(left.id);
        usedIds.add(right.id);
        break;
      }
    }
  }
  if (pairs.length < 6) {
    throw new Error(
      `CLEAN-MIGR-02 fixture: found only ${pairs.length} document pairs sharing 2+ title words; need 6`
    );
  }

  for (const pair of pairs) {
    entries.push({ query: pair.query, document: pair.idA });
    entries.push({ query: pair.query, document: pair.idB });
  }

  for (const doc of docs) {
    if (entries.length >= 25) break;
    if (usedIds.has(doc.id)) continue;
    const words = queryWords(doc.title).filter((w) => w.length > 2);
    if (words.length >= 2) {
      entries.push({ query: words.slice(0, 2).join(' '), document: doc.id });
      usedIds.add(doc.id);
    }
  }
  if (entries.length !== 25) {
    throw new Error(`CLEAN-MIGR-02 fixture: built ${entries.length} rows, need exactly 25`);
  }
  return entries;
}

/** The 25 rows as one non-canonical JSON array: compact rows, a suffix after `]`. */
function fileBytes(rows: readonly KnownAnswerEntry[]): string {
  const serialized = rows.map((row) =>
    JSON.stringify({ query: row.query, document: row.document })
  );
  return `[${serialized.join(',\n')}\n]  \n`;
}

/** A file's bytes exactly as they sit on disk, never decoded. */
function bytesOf(path: string): Buffer {
  return readFileSync(path);
}

/** `actual` must equal `expected` byte for byte. */
function expectSameBytes(actual: Buffer, expected: Buffer, context: string): void {
  expect(actual.length, `${context}: byte length`).toBe(expected.length);
  expect(Buffer.compare(actual, expected), `${context}: bytes must be identical`).toBe(0);
}

/** One `bin/holo` call: exit code and both streams exactly as they came back. */
type HoloRun = {
  readonly status: number;
  readonly stdout: string;
  readonly stderr: string;
};

async function runHolo(
  args: readonly string[],
  env: NodeJS.ProcessEnv,
  timeoutMs: number = CLI_TIMEOUT_MS
): Promise<HoloRun> {
  try {
    const result = await execFileAsync(HOLO, [...args], {
      cwd: REPO_ROOT,
      env,
      timeout: timeoutMs,
      maxBuffer: 64 * 1024 * 1024,
    });
    return { status: 0, stdout: result.stdout, stderr: result.stderr };
  } catch (error) {
    const failure = error as { code?: unknown; stdout?: string; stderr?: string };
    return {
      status: typeof failure.code === 'number' ? failure.code : 70,
      stdout: failure.stdout ?? '',
      stderr: failure.stderr ?? '',
    };
  }
}

/**
 * `pg_ctl -D <dir> status` for exactly that cluster: 0 while it runs, 3 when no
 * server runs there. A missing executable or directory throws instead, so a
 * teardown check can never pass by accident.
 */
function pgStatus(dataDir: string): number {
  const result = spawnSync(pgTool('pg_ctl'), ['-D', dataDir, 'status'], {
    encoding: 'utf8',
    timeout: 30_000,
  });
  if (result.error !== undefined) {
    throw new Error(`pg_ctl status could not run: ${result.error.message}`);
  }
  return result.status ?? -1;
}

describe('CLEAN-MIGR-02-CLI-REPLAY', () => {
  let runDir = '';
  let homeDir = '';
  let snapshotDir = '';
  let world: FixtureWorld | null = null;
  let entries: KnownAnswerEntry[] = [];
  let originalBytes = '';
  /** The same input as raw bytes: every untouched-copy check compares these. */
  let originalBuffer: Buffer = Buffer.alloc(0);

  /** The snapshot's own data directory — the only cluster these checks ask about. */
  function snapshotPgDir(): string {
    return join(snapshotDir, 'pg');
  }

  /**
   * The isolated HOME every CLI call uses — and this candidate checkout's own
   * CLI. An inherited `HOLO_CLI` could otherwise point `bin/holo` at another
   * checkout (`bin/holo:11`), and an inherited `HOLO_PRIMARY_ROOT` could borrow
   * that checkout's node_modules; both are dropped. Every other variable,
   * including the fleet settings, is kept.
   */
  function cliEnv(): NodeJS.ProcessEnv {
    const inherited: NodeJS.ProcessEnv = { ...process.env };
    delete inherited.HOLO_CLI;
    delete inherited.HOLO_PRIMARY_ROOT;
    return { ...inherited, HOME: homeDir, HOLO_CLI: HOLO_ENTRY };
  }

  /**
   * Run `body` with this run's isolated HOME in the test process itself, then
   * put back exactly what was there — even when `body` throws. Every direct
   * operation call runs inside this, not only the CLI subprocesses.
   */
  async function withIsolatedHome<T>(body: () => Promise<T>): Promise<T> {
    const previous = process.env.HOME;
    process.env.HOME = homeDir;
    try {
      return await body();
    } finally {
      if (previous === undefined) delete process.env.HOME;
      else process.env.HOME = previous;
    }
  }

  /** The snapshot's cluster must be gone: no postmaster file, `pg_ctl status` 3. */
  function expectClusterStopped(context: string): void {
    expect(existsSync(snapshotPgDir()), `${context}: the cluster directory must still exist`).toBe(
      true
    );
    expect(
      existsSync(join(snapshotPgDir(), 'postmaster.pid')),
      `${context}: no postmaster may be left behind`
    ).toBe(false);
    expect(pgStatus(snapshotPgDir()), `${context}: pg_ctl status must report no server`).toBe(3);
  }

  beforeAll(async () => {
    // A deep TMPDIR puts the cluster's Unix socket over macOS's 103-byte path
    // limit, so prefer a short base when the temp root is long.
    const shortBase = tmpdir().length <= 40 ? tmpdir() : '/tmp';
    runDir = mkdtempSync(join(shortBase, 'cmigr02-replay-'));
    homeDir = join(runDir, 'home');
    mkdirSync(homeDir, { recursive: true });

    world = await buildFixtureWorld(runDir, {
      runId: `cleanmigr02_${String(process.pid)}`,
    });
    const sql = postgres(world.databaseUrl, { max: 2, prepare: false, onnotice: () => {} });
    let docs: Array<{ id: string; title: string; content: string }>;
    try {
      docs = await sql`
        select id::text as id, coalesce(title, '') as title, coalesce(content, '') as content
          from public.documents order by id`;
    } finally {
      await sql.end({ timeout: 5 }).catch(() => undefined);
    }

    entries = build25RowFile(docs);
    originalBytes = fileBytes(entries);
    originalBuffer = Buffer.from(originalBytes, 'utf8');

    // The snapshot is disposable BY CONSTRUCTION: a fresh directory inside this
    // run's own temp root, taken from the fixture's URL and blob root. The
    // operator's snapshot is never named, read or written.
    snapshotDir = join(runDir, 'snapshot');
    const snapshot = await runHolo(
      [
        'migrate',
        'snapshot',
        '--source',
        world.databaseUrl,
        '--blobs',
        world.blobDir,
        '--to',
        snapshotDir,
      ],
      cliEnv(),
      600_000
    );
    if (snapshot.status !== 0) {
      throw new Error(
        `the disposable snapshot failed (exit ${String(snapshot.status)}):\nstdout:\n${snapshot.stdout}\nstderr:\n${snapshot.stderr}`
      );
    }
    expect(snapshotDir.startsWith(`${resolve(runDir)}/`)).toBe(true);
    expect(existsSync(join(snapshotDir, 'manifest.json'))).toBe(true);
    expect(existsSync(join(snapshotPgDir(), 'PG_VERSION'))).toBe(true);
    expectClusterStopped('after the snapshot was taken');
  }, 900_000);

  afterAll(async () => {
    // Stop only this run's cluster, even when a case failed mid-flight.
    if (snapshotDir !== '' && existsSync(join(snapshotPgDir(), 'postmaster.pid'))) {
      spawnSync(pgTool('pg_ctl'), ['-D', snapshotPgDir(), '-m', 'fast', '-w', '-t', '60', 'stop'], {
        encoding: 'utf8',
        timeout: 120_000,
      });
    }
    if (world !== null) await world.stop();
    if (runDir !== '') rmSync(runDir, { recursive: true, force: true });
  }, 300_000);

  it('replays the report, the draft and both refusals on a disposable snapshot', {
    timeout: 900_000,
  }, async () => {
    const approvalPath = join(homeDir, 'known-answers-approval.txt');
    const displayPath = '~/known-answers-approval.txt';
    const searchRowsArgs = (searches: string): string[] => [
      'migrate',
      'search-rows',
      '--snapshot',
      snapshotDir,
      '--searches',
      searches,
    ];

    const candidatesPath = join(runDir, 'candidates.json');
    const candidateBytes = `${JSON.stringify(DRAFT_POOL)}\n`;
    writeFileSync(candidatesPath, candidateBytes, 'utf8');
    const candidateBuffer = Buffer.from(candidateBytes, 'utf8');

    // ── Plain report: three exact lines, exit 0, input untouched ──────────
    const reportPlainFile = join(runDir, 'searches-report-plain.json');
    writeFileSync(reportPlainFile, originalBytes, 'utf8');
    const reportPlain = await runHolo(searchRowsArgs(reportPlainFile), cliEnv());
    expect(reportPlain.status).toBe(MIGRATE_EXIT.ok);
    expect(reportPlain.stderr).toBe('');
    expect(reportPlain.stdout).toBe(`${REPORT_LINES.join('\n')}\n`);
    expectSameBytes(bytesOf(reportPlainFile), originalBuffer, 'after the plain report');
    expectClusterStopped('after the plain report');

    // ── JSON report: the same lines in the one indented envelope ──────────
    const reportJsonFile = join(runDir, 'searches-report-json.json');
    writeFileSync(reportJsonFile, originalBytes, 'utf8');
    const reportJson = await runHolo([...searchRowsArgs(reportJsonFile), '--json'], cliEnv());
    expect(reportJson.status).toBe(MIGRATE_EXIT.ok);
    expect(reportJson.stderr).toBe('');
    expect(reportJson.stdout.endsWith('\n')).toBe(true);
    expect(reportJson.stdout).toBe(
      `${JSON.stringify({ lines: [...REPORT_LINES], exit_code: 0 }, null, 2)}\n`
    );
    expectSameBytes(bytesOf(reportJsonFile), originalBuffer, 'after the JSON report');
    expectClusterStopped('after the JSON report');

    // ── Plain draft: q26/q27 inserted between the original prefix/suffix ──
    const draftPlainFile = join(runDir, 'searches-draft-plain.json');
    writeFileSync(draftPlainFile, originalBytes, 'utf8');
    const draftPlain = await runHolo(
      [...searchRowsArgs(draftPlainFile), '--draft', '--candidates', candidatesPath],
      cliEnv()
    );
    expect(draftPlain.status).toBe(MIGRATE_EXIT.ok);
    expect(draftPlain.stderr).toBe('');

    const drafted = readKnownAnswerFile(draftPlainFile);
    expect(drafted).toHaveLength(27);
    const q26 = drafted[25];
    const q27 = drafted[26];
    if (q26 === undefined || q27 === undefined) {
      throw new Error('the draft appended fewer than two rows');
    }
    // Two real pool candidates, in pool order, both naming the one document.
    const firstIndex = DRAFT_POOL.findIndex((candidate) => candidate.query === q26.query);
    const secondIndex = DRAFT_POOL.findIndex((candidate) => candidate.query === q27.query);
    expect(firstIndex).toBeGreaterThanOrEqual(0);
    expect(secondIndex).toBeGreaterThan(firstIndex);
    expect(q26.document).toBe(NEIGHBOR_ID);
    expect(q27.document).toBe(NEIGHBOR_ID);
    expect(new Set(drafted.map((row) => row.query)).size).toBe(21);

    // The state report's own lines come first (counts, meaning-alone, approval),
    // then the draft's row lines and the ask-the-owner line.
    const draftLines = [
      'known-answer file: 27 rows, 21 distinct questions, 6 asked twice',
      'meaning-alone rows: 2 of 27 (q26, q27)',
      'approval record: ~/known-answers-approval.txt is missing — the two meaning-alone rows are not approved yet',
      `q26: ${q26.query} -> ${q26.document}`,
      `q27: ${q27.query} -> ${q27.document}`,
      ASK_OWNER,
    ];
    expect(draftPlain.stdout).toBe(`${draftLines.join('\n')}\n`);

    // Exactly the two serialized rows, after the original prefix and before the
    // original suffix: every other byte the operator wrote survives.
    const closeAt = originalBytes.lastIndexOf(']');
    const prefixBuffer = Buffer.from(originalBytes.slice(0, closeAt), 'utf8');
    const suffixBuffer = Buffer.from(originalBytes.slice(closeAt), 'utf8');
    const inserted = [q26, q27]
      .map((row) => JSON.stringify({ query: row.query, document: row.document }))
      .join(', ');
    const expectedDraftBuffer = Buffer.concat([
      prefixBuffer,
      Buffer.from(`, ${inserted}`, 'utf8'),
      suffixBuffer,
    ]);
    expectSameBytes(bytesOf(draftPlainFile), expectedDraftBuffer, 'after the plain draft');
    expectClusterStopped('after the plain draft');

    // ── JSON draft: same lines, same file bytes, candidate file untouched ──
    const draftJsonFile = join(runDir, 'searches-draft-json.json');
    writeFileSync(draftJsonFile, originalBytes, 'utf8');
    const draftJson = await runHolo(
      [...searchRowsArgs(draftJsonFile), '--draft', '--candidates', candidatesPath, '--json'],
      cliEnv()
    );
    expect(draftJson.status).toBe(MIGRATE_EXIT.ok);
    expect(draftJson.stderr).toBe('');
    expect(draftJson.stdout.endsWith('\n')).toBe(true);
    expect(draftJson.stdout).toBe(
      `${JSON.stringify({ lines: draftLines, exit_code: 0 }, null, 2)}\n`
    );
    expectSameBytes(bytesOf(draftJsonFile), expectedDraftBuffer, 'after the JSON draft');
    expectSameBytes(bytesOf(draftJsonFile), bytesOf(draftPlainFile), 'plain and JSON drafts');
    expectSameBytes(bytesOf(candidatesPath), candidateBuffer, 'after the two drafts');
    expectClusterStopped('after the JSON draft');

    // The two rows the successful draft confirmed — and nothing else. Every
    // post-open refusal supplies exactly these two, so the refusal can only come
    // from resolving the file's own bad row.
    const confirmedCandidatesPath = join(runDir, 'candidates-confirmed.json');
    const confirmedBytes = `${JSON.stringify([
      { query: q26.query, document: q26.document },
      { query: q27.query, document: q27.document },
    ])}\n`;
    writeFileSync(confirmedCandidatesPath, confirmedBytes, 'utf8');
    const confirmedBuffer = Buffer.from(confirmedBytes, 'utf8');

    // ── Refusal: --draft without --candidates, before any other flag ──────
    const noCandidates = await runHolo(['migrate', 'search-rows', '--draft'], cliEnv());
    expect(noCandidates.status).toBe(2);
    expect(noCandidates.stdout).toBe('');
    expect(noCandidates.stderr).toBe(
      'holo migrate: --draft requires --candidates <file> naming the planner-drafted queries and documents — no row was written.\n'
    );
    expectSameBytes(
      bytesOf(confirmedCandidatesPath),
      confirmedBuffer,
      'after the missing-candidates refusal'
    );
    expect(existsSync(approvalPath), 'the missing-candidates refusal wrote an approval').toBe(
      false
    );

    // ── Refusal: one row names a document the old system does not have ────
    // The exact missing title, and only the two confirmed candidates: both are
    // retrievable, so the old side really opens and the refusal has to come from
    // resolving the file's rows after that.
    const unresolvedEntries = entries.map((entry, index) =>
      index === 0 ? { ...entry, document: MISSING_TITLE } : entry
    );
    const unresolvedBytes = fileBytes(unresolvedEntries);
    const unresolvedBuffer = Buffer.from(unresolvedBytes, 'utf8');
    const unresolvedRefusal = `holo migrate: q01 names document ${MISSING_TITLE}, which the old system does not have — refusing to report meaning-alone rows by guess\n`;
    for (const mode of ['plain', 'json'] as const) {
      const file = join(runDir, `searches-unresolved-${mode}.json`);
      writeFileSync(file, unresolvedBytes, 'utf8');
      const args = [...searchRowsArgs(file), '--draft', '--candidates', confirmedCandidatesPath];
      if (mode === 'json') args.push('--json');
      const refused = await runHolo(args, cliEnv());
      expect(refused.status).toBe(2);
      expect(refused.stdout).toBe('');
      expect(refused.stderr).toBe(unresolvedRefusal);
      expectSameBytes(bytesOf(file), unresolvedBuffer, `after the unresolved refusal (${mode})`);
      expectSameBytes(
        bytesOf(confirmedCandidatesPath),
        confirmedBuffer,
        `the unresolved refusal changed the candidates (${mode})`
      );
      expect(existsSync(approvalPath), `the unresolved refusal wrote an approval (${mode})`).toBe(
        false
      );
      expectClusterStopped(`after the unresolved-row refusal (${mode})`);
    }

    // ── Lifecycle: the cluster is live at onReport, gone on return ────────
    const directReportFile = join(runDir, 'searches-direct-report.json');
    writeFileSync(directReportFile, originalBytes, 'utf8');
    const observed: Array<{ running: boolean; pidPresent: boolean; lines: readonly string[] }> = [];
    const returned = await withIsolatedHome(() =>
      withSearchRowsReport(
        {
          snapshot: snapshotDir,
          searchesFile: directReportFile,
          candidatesFile: null,
          approvalPath,
          approvalDisplayPath: displayPath,
        },
        (report) => {
          observed.push({
            running: pgStatus(snapshotPgDir()) === 0,
            pidPresent: existsSync(join(snapshotPgDir(), 'postmaster.pid')),
            lines: report.lines,
          });
          return 9;
        }
      )
    );
    expect(returned).toBe(9);
    expect(observed).toHaveLength(1);
    expect(observed[0]?.running).toBe(true);
    expect(observed[0]?.pidPresent).toBe(true);
    expect(observed[0]?.lines).toEqual([...REPORT_LINES]);
    expectSameBytes(bytesOf(directReportFile), originalBuffer, 'after the direct report');
    expectClusterStopped('after the direct operation returned');

    // A consumer that throws: the error propagates and the close still runs.
    const throwingFile = join(runDir, 'searches-direct-throw.json');
    writeFileSync(throwingFile, originalBytes, 'utf8');
    const sentinel = new Error('the consumer refused to print');
    const thrown = await withIsolatedHome(() =>
      withSearchRowsReport(
        {
          snapshot: snapshotDir,
          searchesFile: throwingFile,
          candidatesFile: null,
          approvalPath,
          approvalDisplayPath: displayPath,
        },
        () => {
          throw sentinel;
        }
      ).then(
        () => null,
        (error: unknown) => error
      )
    );
    expect(thrown).toBe(sentinel);
    expectSameBytes(bytesOf(throwingFile), originalBuffer, 'after a consumer that threw');
    expectClusterStopped('after a consumer that threw');

    // The unresolved-row refusal through the operation itself: the exact missing
    // title, the two confirmed candidates, no report, no changed bytes, and the
    // same cluster already stopped.
    const directUnresolvedFile = join(runDir, 'searches-direct-unresolved.json');
    writeFileSync(directUnresolvedFile, unresolvedBytes, 'utf8');
    let consumerCalls = 0;
    const refusal = await withIsolatedHome(() =>
      withSearchRowsReport(
        {
          snapshot: snapshotDir,
          searchesFile: directUnresolvedFile,
          candidatesFile: confirmedCandidatesPath,
          approvalPath,
          approvalDisplayPath: displayPath,
        },
        () => {
          consumerCalls += 1;
          return MIGRATE_EXIT.ok;
        }
      ).then(
        () => null,
        (error: unknown) => error
      )
    );
    expect(refusal).toBeInstanceOf(MigrateError);
    expect((refusal as MigrateError).exitCode).toBe(2);
    expect((refusal as MigrateError).message).toBe(
      `q01 names document ${MISSING_TITLE}, which the old system does not have — refusing to report meaning-alone rows by guess`
    );
    expect(consumerCalls).toBe(0);
    expectSameBytes(
      bytesOf(directUnresolvedFile),
      unresolvedBuffer,
      'after the direct unresolved refusal'
    );
    expectSameBytes(
      bytesOf(confirmedCandidatesPath),
      confirmedBuffer,
      'the direct unresolved refusal changed the candidates'
    );
    expect(existsSync(approvalPath), 'the direct refusal wrote an approval').toBe(false);
    expectClusterStopped('after the direct unresolved-row refusal');
  });
});
