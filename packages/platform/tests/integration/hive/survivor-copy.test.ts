/**
 * HIVE-009 — the hive's host database holds the survivor tables, copied once from a
 * source the host built itself, with a recorded watermark.
 *
 * Everything here is real. The case reaches the host named by `HOLO_HIVE_HOST`
 * through the real Herdr client `hc` (or `bash` when the value is `local`), ships
 * this worktree to a private home with the real `scripts/hive-release.sh`, and then
 * runs the real `scripts/hive-survivor-copy.sh` against it:
 *
 *   - `source --db fulcrum_src_<run> --documents 3` creates its own database in the
 *     host's real `fulcrum-hive-pg` container, applies the DEVICE migration set (no
 *     `HOLO_MIGRATIONS_DIR`), writes three committed corpus documents through the
 *     product's own `writeDocumentCorpus`, and embeds every passage through the
 *     host's own keyed router `embed` role;
 *   - the fixture adds 2 `research_sessions` through the real session writer and 5
 *     `queue_jobs` through the real queue's `enqueue`;
 *   - `copy --source-db … --target-db fulcrum_dst_<run>` refuses with no host set,
 *     then copies only the survivor tables into the empty private target in one
 *     snapshot and one transaction with one `hive_survivor_copy` row, then refuses a
 *     second copy.
 *
 * `HIVE-SURVIVOR-LOADED` reads the host's own `fulcrum` — gate step 3's query and the
 * copy row — and writes nothing.
 *
 * No mock, no stub, no skip. The suite fails closed when `PLATFORM_IT` is not `1`,
 * when `HOLO_HIVE_HOST` is unset (naming that variable), or when the host does not
 * answer.
 *
 *   PLATFORM_IT=1 HOLO_HIVE_HOST=<machine> pnpm vitest run --project integration \
 *     packages/platform/tests/integration/hive/survivor-copy.test.ts -t "HIVE-SURVIVOR-COPY"
 *
 * Every case prints its counts, its copy row and the host's own answers as
 * `HIVE-SURVIVOR-COPY observation …` / `HIVE-SURVIVOR-LOADED observation …` lines, so
 * a reader never has to trust this file's code for what happened on the host. The two
 * private databases and the private home are removed on every terminal path.
 */
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { hostExec, hostFileRead, hostFileWrite, hostListing } from './harness/private-hive';

const PLATFORM_IT = process.env.PLATFORM_IT === '1';
const HOST = (process.env.HOLO_HIVE_HOST ?? '').trim();

const TEST_DIR = dirname(fileURLToPath(import.meta.url));
/** tests/integration/hive → the repository root. */
const REPO_ROOT = resolve(TEST_DIR, '../../../../..');
const RELEASE_SCRIPT = join(REPO_ROOT, 'scripts/hive-release.sh');
const COPY_SCRIPT = join(REPO_ROOT, 'scripts/hive-survivor-copy.sh');

/** The host's Postgres 18 + pgvector container, prepared once by HIVE-002. */
const CONTAINER = 'fulcrum-hive-pg';
const PG_USER = 'fulcrum';
/** Every private home lives here, under the host account's home. */
const WORLDS_DIR = 'fulcrum-it';

/** `r` plus twelve lowercase hex characters: valid in a database, a home and a slug. */
const RUN = `r${randomBytes(6).toString('hex')}`;
const RELEASE_ID = `${RUN}-sc`;
const PRIVATE_HOME = `~/fulcrum-it/${RUN}`;
const SOURCE_DB = `fulcrum_src_${RUN}`;
const TARGET_DB = `fulcrum_dst_${RUN}`;
/** The host's own survivor database: the one the delivered hive retrieves from. */
const LIVE_DB = 'fulcrum';
/** The source the one production load was taken from. */
const LIVE_SOURCE_DB = 'hive_source';

/** Gate step 3's query, verbatim from the sprint's gate. */
const GATE_STEP_3 = [
  "select to_regclass('public.documents') is null",
  "and to_regclass('public.etl_stage') is null",
  "and to_regclass('public.convex_id_map') is null,",
  '(select count(*) from sources) > 0,',
  '(select count(*) from hive_survivor_copy) = 1,',
  '(select count(*) from passages where embedding is not null) > 0,',
  '(select count(*) from hive_delivery_outbox)',
].join(' ');

/** Herdr ends a call, and everything it started, after this many seconds. */
const HOST_TIMEOUT_S = 600;
const CALL_TIMEOUT_MS = (HOST_TIMEOUT_S + 120) * 1000;
/** Shipping the tree is the slow step, and a cold pnpm store makes the install slower. */
const RELEASE_TIMEOUT_MS = 30 * 60_000;

/**
 * Where `hive-release.sh` stages a tree before sending it over Herdr.
 *
 * The scripts stage under `$TMPDIR`, and on an operator's Mac that is the
 * agent-scratch cache, whose disk-hygiene sweep evicted a release's chunks mid-ship
 * during HIVE-004. A directory no sweep owns keeps the staging area out of reach.
 */
const SHIP_SCRATCH_DIR = process.env.HIVE_SCRATCH_DIR ?? '/tmp/hive-009-release';

/** The three documents the private source is built from, in the corpus' own order. */
const FIXTURE_DOCUMENTS = 3;
/** The fixture's sessions and queue jobs, written by the product's own writers. */
const FIXTURE_SESSIONS = 2;
const FIXTURE_JOBS = 5;

/**
 * The fixture writer, put in the private home and run there with the host's own
 * `bun`. It reads the source database from `DATABASE_URL` and imports the shipped
 * tree through `current`: 2 sessions through `startResearchSession` (an explicit
 * `sql` client on the source) and 5 jobs through the real queue's `enqueue`.
 */
const SESSION_FIXTURE = `/**
 * HIVE-009 fixture: the source's research trail and queue bookkeeping, written by
 * the product's own writers so the copy has something to leave behind.
 */
import { createSql } from './current/packages/platform/src/db/client.ts';
import { enqueue } from './current/packages/platform/src/queue/priority.ts';
import { startResearchSession } from './current/packages/platform/src/research/session-writer.ts';

const databaseUrl = (process.env.DATABASE_URL ?? '').trim();
if (databaseUrl === '') {
  throw new Error('HIVE-009 fixture: DATABASE_URL is not set for the source');
}

const sessionSql = createSql(databaseUrl, { max: 2 });
const sessions: string[] = [];
try {
  for (let n = 1; n <= ${FIXTURE_SESSIONS}; n += 1) {
    const started = await startResearchSession({
      query: 'The survivor source session ' + String(n),
      idempotencyKey: 'hive-survivor-fixture-' + String(n),
      topic: 'The survivor source session ' + String(n),
      sql: sessionSql,
    });
    if (!started.ok) {
      throw new Error('HIVE-009 fixture: the session writer refused: ' + started.error);
    }
    sessions.push(started.sessionId);
  }
} finally {
  await sessionSql.end({ timeout: 5 });
}

const jobs: string[] = [];
for (let n = 1; n <= ${FIXTURE_JOBS}; n += 1) {
  const job = await enqueue({
    name: 'hive-survivor-fixture-' + String(n),
    lane: 'background',
    payload: { fixture: 'hive-survivor-copy', n },
    databaseUrl,
    key: 'hive-survivor-fixture-' + String(n),
  });
  jobs.push(job.id);
}

console.log(JSON.stringify({ sessions: sessions.length, jobs: jobs.length }));
`;

interface Call {
  readonly status: number | null;
  readonly stdout: string;
  readonly stderr: string;
}

/** One shell word from any value: single quotes around it, inner quotes escaped. */
function quote(value: string): string {
  return `'${value.split("'").join("'\\''")}'`;
}

/** Runs one of the task's own scripts on the operator's machine, as the operator does. */
function runScript(
  script: string,
  args: readonly string[],
  options: { env?: NodeJS.ProcessEnv; timeoutMs?: number } = {}
): Call {
  const result = spawnSync('bash', [script, ...args], {
    encoding: 'utf8',
    env: options.env ?? process.env,
    maxBuffer: 32 * 1024 * 1024,
    timeout: options.timeoutMs ?? CALL_TIMEOUT_MS,
    // No stdin: Herdr forwards it only when `-i` is passed, and nothing here reads it.
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const error = result.error === undefined ? '' : result.error.message;
  return {
    status: result.status,
    stdout: result.stdout ?? '',
    stderr: `${result.stderr ?? ''}${error === '' ? '' : `\n${error}`}`,
  };
}

/** The operator's environment plus the one setting a hive command needs. */
function operatorEnv(extra: NodeJS.ProcessEnv = {}): NodeJS.ProcessEnv {
  return { ...process.env, HOLO_HIVE_HOST: HOST, ...extra };
}

/** The environment a shell command on this machine gets, with the host cleared. */
function envWithoutHost(): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...process.env };
  delete env.HOLO_HIVE_HOST;
  return env;
}

/** Reads one value from a database in the host's container; asserts the read worked. */
function psql(database: string, sql: string): string {
  const call = hostExec(
    `docker exec ${CONTAINER} psql -U ${PG_USER} -d ${database} -Atc ${quote(sql)}`,
    {
      timeoutS: 120,
    }
  );
  expect(call.status, `psql -d ${database} ${sql}: ${call.stderr}`).toBe(0);
  return call.stdout.trim();
}

/** One `key|key|…` row, split into its columns. */
function columns(row: string): string[] {
  return row.split('|').map((part) => part.trim());
}

/** The number of `public` tables in a database of the host's container. */
function tableCount(database: string): number {
  return Number(
    psql(database, "select count(*) from information_schema.tables where table_schema = 'public'")
  );
}

/** The target's copy row, as the four columns this task records. */
function copyRow(database: string): { count: number; watermark: string; source: string } {
  const row = psql(
    database,
    "select count(*), coalesce(max(watermark)::text, ''), coalesce(max(source), '') from hive_survivor_copy"
  );
  const [count, watermark, source] = columns(row);
  return { count: Number(count ?? '0'), watermark: watermark ?? '', source: source ?? '' };
}

/** The per-table row counts a copy recorded, read back out of its `table_counts`. */
function recordedCounts(database: string): Record<string, number> {
  const raw = psql(database, 'select table_counts::text from hive_survivor_copy limit 1');
  const parsed = JSON.parse(raw) as Record<string, number | string>;
  const counts: Record<string, number> = {};
  for (const [table, value] of Object.entries(parsed)) counts[table] = Number(value);
  return counts;
}

/** Writes a `HIVE-SURVIVOR-*` observation line the run's own output carries. */
function observe(tag: string, caseName: string, observation: Record<string, unknown>): void {
  // `process.stdout.write` rather than `console.log`: Vitest captures the console API
  // and prints nothing for a passing case, and these lines are the receipt.
  process.stdout.write(
    `${tag} observation ${JSON.stringify({ case: caseName, ...observation })}\n`
  );
}

/**
 * The private databases and the private home, removed on success, on failure and on
 * a signal. Registered before the first host change, so an interrupted run leaves
 * nothing behind either.
 */
let cleaned = false;
function closeWorld(): void {
  if (cleaned) return;
  cleaned = true;
  hostExec(
    [
      `docker exec ${CONTAINER} dropdb -U ${PG_USER} --if-exists --force ${TARGET_DB} >/dev/null 2>&1 || true`,
      `docker exec ${CONTAINER} dropdb -U ${PG_USER} --if-exists --force ${SOURCE_DB} >/dev/null 2>&1 || true`,
      `rm -rf "$HOME/${WORLDS_DIR}/${RUN}"`,
    ].join('\n'),
    { timeoutS: 300 }
  );
}

let detach = (): void => {};
function registerTerminalCleanup(): void {
  const onSignal = (signal: NodeJS.Signals): void => {
    try {
      closeWorld();
    } catch (error) {
      process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
    }
    process.exit(signal === 'SIGINT' ? 130 : 143);
  };
  const signals: readonly NodeJS.Signals[] = ['SIGINT', 'SIGTERM'];
  for (const signal of signals) process.once(signal, onSignal);
  detach = () => {
    for (const signal of signals) process.removeListener(signal, onSignal);
  };
}

/**
 * The host named by `HOLO_HIVE_HOST`, checked before anything is built on it. Unset
 * is an error naming the variable; a silent host is an error naming what is missing.
 */
function requireHost(): void {
  if (HOST === '') {
    throw new Error(
      'HOLO_HIVE_HOST is not set: name the hive host (its Herdr machine name, or `local`) so this case can reach it.'
    );
  }
  const answered = hostExec('true', { timeoutS: 60 });
  if (answered.status !== 0) {
    throw new Error(
      `HOLO_HIVE_HOST=${HOST} did not answer through Herdr: ${answered.stderr.trim()}`
    );
  }
  const ready = hostExec(`docker exec ${CONTAINER} pg_isready -U ${PG_USER}`, { timeoutS: 60 });
  if (ready.status !== 0) {
    throw new Error(
      `${CONTAINER} did not answer pg_isready -U ${PG_USER} on ${HOST}: ${(ready.stderr || ready.stdout).trim()}`
    );
  }
}

describe('HIVE-009 — the hive host copies the survivor tables from a source it built itself, once', () => {
  beforeAll(() => {
    if (!PLATFORM_IT) {
      throw new Error(
        'PLATFORM_IT=1 is required: these cases build and drop real databases in the real hive host and never skip.'
      );
    }
    if (HOST === '') {
      throw new Error(
        'HOLO_HIVE_HOST is not set: name the hive host (its Herdr machine name, or `local`) so the cases can reach it.'
      );
    }
    registerTerminalCleanup();
  });

  afterAll(() => {
    detach();
    if (HOST === '') return;
    closeWorld();
    const after = hostListing(RUN);
    console.log(`[cleanup] ${RUN} on ${HOST}: leftovers ${after.leftovers.length}`);
  }, 600_000);

  it('HIVE-SURVIVOR-COPY — a host-built device-shaped source copies its survivor tables, and only them, into an empty hive database with one watermark, once', () => {
    requireHost();

    // ── ship this worktree to the host's private home ────────────────────────
    mkdirSync(SHIP_SCRATCH_DIR, { recursive: true });
    const release = runScript(RELEASE_SCRIPT, ['--id', RELEASE_ID, '--worktree', REPO_ROOT], {
      env: operatorEnv({
        HOLO_HIVE_HOME: PRIVATE_HOME,
        COPYFILE_DISABLE: '1',
        TMPDIR: SHIP_SCRATCH_DIR,
      }),
      timeoutMs: RELEASE_TIMEOUT_MS,
    });
    expect(release.status, `the ship of this worktree to the host: ${release.stderr}`).toBe(0);
    expect(release.stdout.trim()).toBe(`released ${RELEASE_ID} to ${HOST}`);
    console.log(`[release] ${release.stdout.trim()} under ${PRIVATE_HOME}`);

    // The private home carries the hive's own connection settings, so the script
    // reads them exactly as it reads the host's: never through a flag, never printed.
    const hiveEnv = hostFileRead('~/fulcrum/hive.env');
    expect(hiveEnv.status, `reading the host's ~/fulcrum/hive.env: ${hiveEnv.stderr}`).toBe(0);
    expect(hiveEnv.stdout).toContain('DATABASE_URL=');
    const hiveEnvWritten = hostFileWrite(`${PRIVATE_HOME}/hive.env`, hiveEnv.stdout);
    expect(
      hiveEnvWritten.status,
      `writing ${PRIVATE_HOME}/hive.env: ${hiveEnvWritten.stderr}`
    ).toBe(0);
    console.log(`[hive.env] ${PRIVATE_HOME}/hive.env carries the host hive's two settings`);

    // ── the empty private target, made by the container's own createdb ───────
    const created = hostExec(`docker exec ${CONTAINER} createdb -U ${PG_USER} ${TARGET_DB}`, {
      timeoutS: 120,
    });
    expect(created.status, `createdb ${TARGET_DB}: ${created.stderr}`).toBe(0);
    expect(tableCount(TARGET_DB), `the private target starts with no table`).toBe(0);
    console.log(`[target] ${TARGET_DB}: ${tableCount(TARGET_DB)} public tables`);

    // ── the host builds its own device-shaped source ─────────────────────────
    const source = runScript(
      COPY_SCRIPT,
      ['source', '--db', SOURCE_DB, '--documents', String(FIXTURE_DOCUMENTS)],
      { env: operatorEnv({ HOLO_HIVE_HOME: PRIVATE_HOME }) }
    );
    expect(source.status, `the source build on the host: ${source.stderr}`).toBe(0);
    expect(source.stdout, `the source build's own line: ${source.stdout}`).toContain(
      `source ${SOURCE_DB}: ${FIXTURE_DOCUMENTS} sources`
    );
    expect(source.stdout, `every passage of the source is embedded: ${source.stdout}`).toContain(
      '0 without embedding'
    );
    const sourceCounts = {
      sources: Number(psql(SOURCE_DB, 'select count(*) from sources')),
      passages: Number(psql(SOURCE_DB, 'select count(*) from passages')),
      unembedded: Number(psql(SOURCE_DB, 'select count(*) from passages where embedding is null')),
    };
    expect(sourceCounts.sources, `the source's own sources: ${source.stdout}`).toBe(
      FIXTURE_DOCUMENTS
    );
    expect(sourceCounts.unembedded, 'the source leaves no passage without an embedding').toBe(0);
    console.log(`[source] ${source.stdout.trim()}`);

    // ── the fixture the copy must leave behind ───────────────────────────────
    const fixtureWritten = hostFileWrite(`${PRIVATE_HOME}/session-fixture.ts`, SESSION_FIXTURE);
    expect(fixtureWritten.status, `writing the fixture to ${HOST}: ${fixtureWritten.stderr}`).toBe(
      0
    );
    const fixture = hostExec(
      [
        'set -e',
        'h="$HOME/' + WORLDS_DIR + '/' + RUN + '"',
        'base=$(sed -n "s/^DATABASE_URL=//p" "$h/hive.env" | head -1)',
        '[ -n "$base" ] || { echo "the private hive.env holds no DATABASE_URL" >&2; exit 1; }',
        'prefix=${base%%\\?*}',
        'prefix=${prefix%/*}',
        'unset DATABASE_URL_OWNER',
        'cd "$h"',
        'DATABASE_URL="$prefix/' + SOURCE_DB + '" bun "$h/session-fixture.ts"',
      ].join('\n'),
      { timeoutS: 300 }
    );
    expect(fixture.status, `the session and queue fixture on the host: ${fixture.stderr}`).toBe(0);
    expect(JSON.parse(fixture.stdout.trim())).toEqual({
      sessions: FIXTURE_SESSIONS,
      jobs: FIXTURE_JOBS,
    });
    const sourceSessions = Number(psql(SOURCE_DB, 'select count(*) from research_sessions'));
    const sourceJobs = Number(psql(SOURCE_DB, 'select count(*) from queue_jobs'));
    expect(sourceSessions, `the source's research sessions: ${fixture.stdout.trim()}`).toBe(
      FIXTURE_SESSIONS
    );
    expect(sourceJobs, `the source's queue jobs: ${fixture.stdout.trim()}`).toBe(FIXTURE_JOBS);
    console.log(
      `[source] ${sourceSessions} research_sessions; ${sourceJobs} queue_jobs; ${sourceCounts.passages} passages`
    );

    // ── the copy with no host configured: refused by name, nothing written ───
    const noHost = runScript(
      COPY_SCRIPT,
      ['copy', '--source-db', SOURCE_DB, '--target-db', TARGET_DB],
      {
        env: envWithoutHost(),
      }
    );
    expect(noHost.status, `the copy with no host must exit 2, not ${String(noHost.status)}`).toBe(
      2
    );
    expect(
      noHost.stderr,
      `the copy with no host names the setting it needs: ${noHost.stderr}`
    ).toBe('hive-survivor-copy: host_not_set: set HOLO_HIVE_HOST\n');
    expect(tableCount(TARGET_DB), 'a refused copy created a table').toBe(0);
    console.log(
      `[no-host] exit ${String(noHost.status)}: ${noHost.stderr.trim()}; ${TARGET_DB} still holds ${tableCount(TARGET_DB)} tables`
    );

    // ── the copy itself ──────────────────────────────────────────────────────
    const copy = runScript(
      COPY_SCRIPT,
      ['copy', '--source-db', SOURCE_DB, '--target-db', TARGET_DB],
      {
        env: operatorEnv({ HOLO_HIVE_HOME: PRIVATE_HOME }),
      }
    );
    expect(copy.status, `the copy on the host: ${copy.stderr}`).toBe(0);
    expect(copy.stdout, `the copy's own line: ${copy.stdout}`).toContain('copied ');
    expect(copy.stdout, `the copy reports its watermark: ${copy.stdout}`).toContain('watermark ');
    console.log(`[copy] ${copy.stdout.trim()}`);

    // ── both sides, counted ──────────────────────────────────────────────────
    const targetCounts = {
      sources: Number(psql(TARGET_DB, 'select count(*) from sources')),
      passages: Number(psql(TARGET_DB, 'select count(*) from passages')),
      unembedded: Number(psql(TARGET_DB, 'select count(*) from passages where embedding is null')),
      sessions: Number(psql(TARGET_DB, 'select count(*) from research_sessions')),
      queueJobs: psql(TARGET_DB, "select to_regclass('public.queue_jobs') is null"),
      documents: psql(TARGET_DB, "select to_regclass('public.documents') is null"),
      etlStage: psql(TARGET_DB, "select to_regclass('public.etl_stage') is null"),
    };

    // TC-1: the source's three sources land in the empty target.
    expect(
      targetCounts.sources,
      `the target's sources against the source's ${sourceCounts.sources}`
    ).toBe(sourceCounts.sources);
    expect(targetCounts.sources, 'the target holds three sources').toBe(FIXTURE_DOCUMENTS);

    // TC-2: the passages match and every one of them carries an embedding.
    expect(targetCounts.passages, 'the target holds the passages the source holds').toBe(
      sourceCounts.passages
    );
    expect(targetCounts.passages, 'the target holds at least one passage').toBeGreaterThan(0);
    expect(targetCounts.unembedded, 'a copied passage lost its embedding').toBe(0);

    // The research trail travels; the queue bookkeeping never does.
    expect(targetCounts.sessions, 'the target holds the source’s research sessions').toBe(
      sourceSessions
    );

    // TC-4: no queue_jobs, no documents, no retired ETL table in the target.
    expect(targetCounts.queueJobs, 'the target holds a queue_jobs table').toBe('t');
    expect(targetCounts.documents, 'the target holds a documents table').toBe('t');
    expect(targetCounts.etlStage, 'the target holds an etl_stage table').toBe('t');

    // TC-3: one copy row, naming the host database it came from, with the counts.
    const copyRowAfter = copyRow(TARGET_DB);
    expect(copyRowAfter.count, 'the target records exactly one survivor copy').toBe(1);
    expect(copyRowAfter.source, 'the copy row names the host database it came from').toBe(
      `host:${SOURCE_DB}`
    );
    const recorded = recordedCounts(TARGET_DB);
    expect(recorded.sources, 'the copy row records the source count').toBe(sourceCounts.sources);
    expect(recorded.passages, 'the copy row records the passage count').toBe(sourceCounts.passages);
    expect(recorded.research_sessions, 'the copy row records the session count').toBe(
      sourceSessions
    );
    expect(recorded.citations, 'the copy row records the empty tables too').toBe(
      Number(psql(SOURCE_DB, 'select count(*) from citations'))
    );

    // …and every other table it records equals the source, table for table: the copy
    // neither dropped a row nor doubled one in any of the tables it moved.
    const recordedTables = Object.keys(recorded);
    expect(
      recordedTables.length,
      'the copy row records the survivor tables it moved'
    ).toBeGreaterThan(0);
    for (const table of recordedTables) {
      expect(table, `the copy row names "${table}" as a table`).toMatch(/^[a-z][a-z0-9_]*$/);
    }
    const sourceAggregate = JSON.parse(
      psql(
        SOURCE_DB,
        `select jsonb_build_object(${recordedTables
          .map((table) => `'${table}', (select count(*) from public.${table})`)
          .join(', ')})::text`
      )
    ) as Record<string, number | string>;
    const sourceByTable: Record<string, number> = {};
    for (const [table, value] of Object.entries(sourceAggregate)) {
      sourceByTable[table] = Number(value);
    }
    expect(recorded, 'the copy row’s counts against the source, table for table').toEqual(
      sourceByTable
    );
    console.log(
      `[both sides] source ${JSON.stringify(sourceCounts)} target ${JSON.stringify(targetCounts)} recorded ${JSON.stringify(recorded)}`
    );

    // TC-5: a second copy is refused before it writes anything.
    const second = runScript(
      COPY_SCRIPT,
      ['copy', '--source-db', SOURCE_DB, '--target-db', TARGET_DB],
      {
        env: operatorEnv({ HOLO_HIVE_HOME: PRIVATE_HOME }),
      }
    );
    expect(second.status, `the second copy must exit 1, not ${String(second.status)}`).toBe(1);
    expect(second.stderr, `the second copy names what it found: ${second.stderr}`).toContain(
      `SURVIVOR_ALREADY_COPIED: the target already holds a survivor copy taken at ${copyRowAfter.watermark}`
    );
    const afterSecond = copyRow(TARGET_DB);
    expect(afterSecond.count, 'the refused second copy wrote a row').toBe(1);
    expect(
      Number(psql(TARGET_DB, 'select count(*) from sources')),
      'the refused second copy doubled the target'
    ).toBe(sourceCounts.sources);
    console.log(`[second copy] exit ${String(second.status)}: ${second.stderr.trim()}`);

    observe('HIVE-SURVIVOR-COPY', 'copy', {
      run: RUN,
      host: HOST,
      sourceDatabase: SOURCE_DB,
      targetDatabase: TARGET_DB,
      source: sourceCounts,
      target: {
        sources: targetCounts.sources,
        passages: targetCounts.passages,
        unembedded: targetCounts.unembedded,
        researchSessions: targetCounts.sessions,
        queueJobsTable: targetCounts.queueJobs,
        documentsTable: targetCounts.documents,
      },
      copyRow: copyRowAfter,
      recorded,
      noHostExit: noHost.status,
      noHostStderr: noHost.stderr.trim(),
      secondCopyExit: second.status,
      secondCopyStderrLines: second.stderr.trim().split('\n').slice(-2),
      copyOutput: copy.stdout.trim(),
    });
  }, 2_400_000);

  it('HIVE-SURVIVOR-LOADED — the hive host’s own database holds the survivor tables from exactly one recorded copy of the host’s own source', () => {
    requireHost();

    // Gate step 3's query, then the copy row it was loaded with. Read-only.
    const gate = psql(LIVE_DB, GATE_STEP_3);
    expect(gate, `gate step 3's columns on ${LIVE_DB}`).toBe('t|t|t|t|0');

    const row = psql(
      LIVE_DB,
      "select count(*), coalesce(max(source), ''), (max(watermark) < max(copied_at)), (max(table_counts->>'passages')) from hive_survivor_copy"
    );
    const [copies, copySource, watermarkFirst, recordedPassages] = columns(row);
    expect(Number(copies), `the copy rows ${LIVE_DB} holds`).toBe(1);
    expect(copySource, `the copy row's source`).toBe(`host:${LIVE_SOURCE_DB}`);
    expect(watermarkFirst, 'the watermark must not be later than the copy').toBe('t');

    const embedded = Number(
      psql(LIVE_DB, 'select count(*) from passages where embedding is not null')
    );
    expect(Number(recordedPassages), 'the copy records no passage').toBeGreaterThan(0);
    expect(
      embedded,
      'the loaded database carries fewer embedded passages than it copied'
    ).toBeGreaterThanOrEqual(Number(recordedPassages));
    expect(
      psql(
        LIVE_DB,
        "select to_regclass('public.documents') is null and to_regclass('public.etl_stage') is null and to_regclass('public.convex_id_map') is null"
      ),
      'the loaded database holds a retired table'
    ).toBe('t');

    observe('HIVE-SURVIVOR-LOADED', 'loaded', {
      host: HOST,
      database: LIVE_DB,
      gateStep3: gate,
      copyRows: Number(copies),
      copySource,
      watermarkBeforeCopiedAt: watermarkFirst,
      recordedPassages: Number(recordedPassages),
      embeddedPassages: embedded,
    });
  }, 900_000);
});
