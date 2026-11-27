/**
 * MOVE-006 — FLOW-MIGR01-counts-side-by-side and FLOW-MIGR01-mismatch-holds.
 *
 * What these lanes prove, against real services only:
 *
 * - On an EMPTY rehearsal archive, `bin/holo migrate parity` prints the header row
 *   `TYPE  SOURCE  DESTINATION  RESULT`, exactly seven rows, `documents  200  0
 *   differs`, the `left on the old system:` line naming chat history and
 *   citations, and a last line starting `move: not done — documents differ: source
 *   200, destination 0`; exit 1.
 * - On the rehearsed fixture (the real runner copied the snapshot onto it and the
 *   rehearsal Worker made every vector), every row reads `same`, the share tokens
 *   row counts the links SHR-001 calls identical, the search vectors row reads
 *   `every id matches a passage`, `creation writer recorded on 0 of 200 imported
 *   documents`, the known-answer summary is MOVE-007's own, and the last line is
 *   `move: done`; exit 0. Every printed count is compared with that store's own
 *   count, read independently: the snapshot's restored Postgres through
 *   `openSource`, the rehearsal D1 through `wrangler d1 execute --remote`, the
 *   rehearsal bucket through `wrangler r2 object get --remote`, the rehearsal
 *   index through `wrangler vectorize list-vectors`.
 * - Without `--searches` the move stays not done and says which file to pass.
 * - One carried link turned private on the new archive only leaves every count
 *   equal and still turns the share-token row to `differs`; the changed link is
 *   named by its first 8 characters and `…`, never in full, and the move is not
 *   done until the link is restored.
 * - One R2 object deleted by hand reads `file objects  3  2  differs` and
 *   `move: not done — file objects differ: source 3, destination 2`; the real
 *   `holo migrate rehearse` rerun uploads exactly that object, and the move reads
 *   `done` again.
 * - The index holding the right NUMBER of vectors for the wrong passages — one
 *   vector under an id no passage holds, one passage's vector absent — reads
 *   `search vectors  N  N  differs — 1 passages have no vector, 1 vectors have no
 *   passage` and `move: not done — search vectors differ: …`; the index is
 *   restored afterwards, so the lane stays repeatable.
 *
 * Nothing here is mocked, stubbed or skipped. Every prerequisite belongs to
 * another task in this sprint (the snapshot runner, the rehearsal environment,
 * its reset, its rehearsal, its vector poll and the known-answer run); when one
 * is missing the lane fails with a sentence that names it, so a red run is never
 * mistaken for a green one.
 *
 * Run (worktree root):
 *   PLATFORM_IT=1 pnpm vitest run --project integration \
 *     packages/platform/tests/integration/migrate/counts.test.ts \
 *     -t "FLOW-MIGR01-counts-side-by-side"
 */
import { execFile, spawnSync } from 'node:child_process';
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  SEARCH_CORPUS_DOCUMENTS,
  SEARCH_CORPUS_PUBLIC_NS,
} from '../../../src/db/fixtures/search-corpus.ts';
import { PRODUCTION_REFUSAL } from '../../../src/migrate/destination.ts';
import { refreshStoredToken, storedWranglerToken } from '../../../src/migrate/load/cf-api.ts';
import { openSource } from '../../../src/migrate/source.ts';
import { requirePlatformIt } from '../helpers/require-platform-it.ts';
import {
  buildFixtureWorld,
  type FixtureWorld,
  fixtureWorldChildEnv,
  requireSetupSuccess,
  SetupFailure,
} from './harness/fixture-world.ts';

requirePlatformIt('MOVE-006 FLOW-MIGR01-counts-side-by-side + FLOW-MIGR01-mismatch-holds');

const execFileAsync = promisify(execFile);

/** This file → migrate → integration → tests → platform → repo. */
const HERE = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(HERE, '../../../../..');

/**
 * FIX-RH-04B — the outcome's evidence root, and the candidate CLI entrypoint.
 *
 * Both are derived from this file, never from the working directory or an
 * inherited override, and the CLI is pinned in every child environment below so
 * an inherited `HOLO_CLI` cannot run a different checkout's CLI.
 */
const EVIDENCE_ROOT = join(REPO_ROOT, '.tmp', 'oc-move-known-worked', 'e2e-evidence');
const HOLO_TS = join(REPO_ROOT, 'packages/platform/src/cli/holo.ts');

/** The operator CLI, run exactly as the operator runs it. */
const HOLO = join(REPO_ROOT, 'bin/holo');

/** The pinned wrangler the workspace installs — the same one the product uses. */
const WRANGLER = join(REPO_ROOT, 'node_modules', '.bin', 'wrangler');

/** The archive's own wrangler config — the only place a door or a stack is read. */
const WRANGLER_CONFIG = join(REPO_ROOT, 'packages', 'archive', 'wrangler.jsonc');

/** The environment both flows rehearse into. */
const ENV = 'rehearsal';

/** How long one `bin/holo` call may take. */
const CLI_TIMEOUT_MS = 120_000;

/** How long one parity run may take: it reads both stores and runs five searches. */
const PARITY_TIMEOUT_MS = 600_000;

/** How long the real runner may take to copy the fixture onto the archive. */
const REHEARSE_TIMEOUT_MS = 900_000;

/** How long the vectors may take to appear: about 8 minutes for 200 documents. */
const VECTORS_TIMEOUT_MS = 900_000;

/** How often the lane asks whether the vectors are complete. */
const VECTORS_POLL_MS = 15_000;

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
 * How long the fixture world may take to build: the harness's own seed and
 * migrate budgets (`SEED_TIMEOUT_MS` + `MIGRATE_TIMEOUT_MS`).
 */
const FIXTURE_WORLD_TIMEOUT_MS = 1_200_000;

/**
 * How long the counts lane's setup may take: the fixture world, the snapshot the
 * real runner copies, the reset's own drain, and the one short call that issues
 * the read key.
 */
const SETUP_TIMEOUT_MS =
  FIXTURE_WORLD_TIMEOUT_MS + REHEARSE_TIMEOUT_MS + RESET_TIMEOUT_MS + CLI_TIMEOUT_MS;

/**
 * How long the mismatch lane's setup may take: the same, plus the rehearsal and
 * the wait for the vectors it makes.
 */
const REHEARSED_SETUP_TIMEOUT_MS = SETUP_TIMEOUT_MS + REHEARSE_TIMEOUT_MS + VECTORS_TIMEOUT_MS;

/** `e2eUuid('b', n)` — the fixture corpus's own document id for document n. */
function fixtureDocumentId(n: number): string {
  return `00000000-0000-4000-8000-${`b${n.toString(16).padStart(11, '0')}`}`;
}

/** Document 20 — the neighbor whose title and text hold none of q01's words. */
const NEIGHBOR_ID = fixtureDocumentId(20);
/** Document 18 — the document the batch-size sentence appears in. */
const BATCHING_ID = fixtureDocumentId(18);

/** The corpus's own title for document n. */
function corpusTitle(n: number): string {
  const entry = SEARCH_CORPUS_DOCUMENTS.find((candidate) => candidate.n === n);
  if (entry === undefined) throw new Error(`the corpus holds no document ${String(n)}`);
  return entry.title;
}

/**
 * The five searches, exactly as this task's FIXTURES block names them — the same
 * file MOVE-007's flow writes, so `parity` reads MOVE-007's own verdict rather
 * than a second meaning-alone rule. q01 is the amendment's measured line.
 */
const FIXTURE_SEARCHES: readonly { readonly query: string; readonly document: string }[] = [
  { query: 'frugal tariff math', document: NEIGHBOR_ID },
  {
    query: 'Batch size above 32 stops improving throughput on the smaller node',
    document: BATCHING_ID,
  },
  { query: corpusTitle(22), document: corpusTitle(22) },
  { query: corpusTitle(28), document: corpusTitle(28) },
  { query: corpusTitle(40), document: corpusTitle(40) },
];

/** The three lines named by exact title, paired with the document each must be. */
const TITLE_NAMED_LINES: readonly (readonly [number, number])[] = [
  [2, 22],
  [3, 28],
  [4, 40],
];

/**
 * The five searches the fixture file holds, checked against the corpus before the
 * file is written: a corpus change fails loudly instead of resolving elsewhere.
 */
function fixtureSearches(): Array<{ query: string; document: string }> {
  for (const [index, n] of TITLE_NAMED_LINES) {
    const line = FIXTURE_SEARCHES[index];
    if (line === undefined) {
      throw new Error(`the fixture file has no q0${String(index + 1)}`);
    }
    const title = corpusTitle(n);
    if (line.document !== title) {
      throw new Error(
        `q0${String(index + 1)} names "${line.document}", but the corpus's document ${String(
          n
        )} is titled "${title}"`
      );
    }
    if (!(SEARCH_CORPUS_PUBLIC_NS as readonly number[]).includes(n)) {
      throw new Error(
        `q0${String(index + 1)} expects document ${String(n)} to be public, and it is not`
      );
    }
  }
  return FIXTURE_SEARCHES.map((line) => ({ query: line.query, document: line.document }));
}

/**
 * Strip `//` and block comments from a JSONC document, leaving string content
 * untouched — a URL's `//` is inside a string and must survive.
 */
function stripJsonc(text: string): string {
  let out = '';
  let inString = false;
  let escaped = false;
  for (let index = 0; index < text.length; index += 1) {
    const character = text[index] as string;
    const next = text[index + 1];
    if (inString) {
      out += character;
      if (escaped) escaped = false;
      else if (character === '\\') escaped = true;
      else if (character === '"') inString = false;
      continue;
    }
    if (character === '"') {
      inString = true;
      out += character;
      continue;
    }
    if (character === '/' && next === '/') {
      while (index < text.length && text[index] !== '\n') index += 1;
      out += '\n';
      continue;
    }
    if (character === '/' && next === '*') {
      index += 2;
      while (index < text.length && !(text[index] === '*' && text[index + 1] === '/')) index += 1;
      index += 1;
      continue;
    }
    out += character;
  }
  return out.replace(/,(\s*[}\]])/g, '$1');
}

/** The rehearsal stack's own names, read from the archive's config as data. */
type Stack = {
  readonly database: string;
  readonly bucket: string;
  readonly index: string;
  readonly door: string;
};

function rehearsalStack(): Stack {
  const config = JSON.parse(stripJsonc(readFileSync(WRANGLER_CONFIG, 'utf8'))) as {
    readonly env?: Readonly<
      Record<
        string,
        {
          readonly d1_databases?: readonly { readonly database_name?: string }[];
          readonly r2_buckets?: readonly { readonly bucket_name?: string }[];
          readonly vectorize?: readonly { readonly index_name?: string }[];
          readonly vars?: { readonly DOOR_URL?: string };
        }
      >
    >;
  };
  const block = config.env?.[ENV];
  if (block === undefined) {
    throw new Error(
      `FLOW-MIGR01 cannot run: packages/archive/wrangler.jsonc declares no env.${ENV} — no rehearsal archive exists yet (LOAD-001 owns that block).`
    );
  }
  const database = block.d1_databases?.[0]?.database_name ?? '';
  const bucket = block.r2_buckets?.[0]?.bucket_name ?? '';
  const index = block.vectorize?.[0]?.index_name ?? '';
  const door = block.vars?.DOOR_URL ?? '';
  if (database === '' || bucket === '' || index === '' || door === '') {
    throw new Error(
      `FLOW-MIGR01 cannot run: env.${ENV} in packages/archive/wrangler.jsonc does not name a D1 database, an R2 bucket, a Vectorize index and a DOOR_URL.`
    );
  }
  return { database, bucket, index, door };
}

/** One `bin/holo` call as the operator makes it: argv, env, exit code, both streams. */
type HoloRun = {
  readonly status: number;
  readonly signal?: string;
  readonly stdout: string;
  readonly stderr: string;
};

/**
 * The only environment any `bin/holo` child gets.
 *
 * `HOLO_CLI` is assigned AFTER the inherited values are spread, so a stale
 * `HOLO_CLI` cannot run another checkout's CLI through this one's wrapper.
 * `HOLO_PRIMARY_ROOT` and `HOLO_REPO_ROOT` are removed so the wrapper cannot be
 * sent looking for a primary checkout, and the libpq target variables are
 * removed so a URL this flow passes is the target Postgres really opens.
 */
function candidateCliEnv(overrides: NodeJS.ProcessEnv = {}): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...process.env, ...overrides };
  delete env.HOLO_PRIMARY_ROOT;
  delete env.HOLO_REPO_ROOT;
  // Candidate-only replay: an inherited migration directory would run another
  // tree's schema under this checkout's CLI.
  delete env.HOLO_MIGRATIONS_DIR;
  // `bin/holo` runs `"${BUN_BIN:-bun}"`. An inherited interpreter override would
  // run a different launcher, so drop it and let the wrapper use this machine's Bun.
  delete env.BUN_BIN;
  for (const name of Object.keys(env)) {
    if (/^PG[A-Z]/.test(name)) delete env[name];
  }
  env.HOLO_CLI = HOLO_TS;
  return env;
}

/** The one place a flow's registered evidence path is computed. */
function evidenceArtifact(flow: string): string {
  return join(EVIDENCE_ROOT, `${flow}.json`);
}

async function runHolo(
  args: readonly string[],
  env: NodeJS.ProcessEnv = candidateCliEnv(),
  timeoutMs: number = CLI_TIMEOUT_MS
): Promise<HoloRun> {
  let childEnv = env;
  if (env.HOME !== process.env.HOME && !env.CLOUDFLARE_API_TOKEN) {
    // Isolating the approval file must not lose the real login or freeze an
    // OAuth bearer across this long flow. Use the product's refresh path and
    // give each child enough lifetime for its own bounded command.
    const stored = storedWranglerToken();
    if (stored === null) throw new Error('the parity fixture needs a real Cloudflare login');
    const token =
      stored.expiresAt !== undefined && stored.expiresAt - Date.now() < timeoutMs + 60_000
        ? await refreshStoredToken(stored)
        : stored;
    if (token === null)
      throw new Error('the parity fixture could not refresh its real Cloudflare login');
    childEnv = { ...env, CLOUDFLARE_API_TOKEN: token.token };
  }
  try {
    const result = await execFileAsync(HOLO, [...args], {
      cwd: REPO_ROOT,
      env: childEnv,
      timeout: timeoutMs,
      maxBuffer: 64 * 1024 * 1024,
    });
    return { status: 0, stdout: result.stdout, stderr: result.stderr };
  } catch (error) {
    const failure = error as { code?: unknown; signal?: string; stdout?: string; stderr?: string };
    const status = typeof failure.code === 'number' ? failure.code : -1;
    return {
      status,
      signal: failure.signal,
      stdout: failure.stdout ?? '',
      stderr: failure.stderr ?? '',
    };
  }
}

/** Read every protected token from the isolated source, before running parity even once. */
async function paritySecrets(sourceUrl: string, key: string): Promise<string[]> {
  const reader = await openSource(sourceUrl);
  try {
    const rows = await reader.query<{ share_token: string }>(
      'select share_token from public.documents where share_token is not null'
    );
    if (!key || !rows.length || rows.some((row) => !row.share_token)) {
      throw new Error('parity fixture has no complete set of protected values');
    }
    return [key, ...rows.map((row) => row.share_token)];
  } finally {
    await reader.close();
  }
}

function requireSafeParityText(text: string, secrets: readonly string[]): void {
  if (secrets.some((value) => text.includes(value)) || /\w+:\/\/[^\s/@]+@/.test(text)) {
    throw new Error('parity output contains a protected value');
  }
}

/** Never pass an unchecked stream or decoded JSON field to Vitest or the evidence writer. */
function checkedParity(run: HoloRun, secrets: readonly string[], json: boolean) {
  requireSafeParityText(run.stdout, secrets);
  requireSafeParityText(run.stderr, secrets);
  let payload: unknown;
  if (json) {
    try {
      payload = JSON.parse(run.stdout);
    } catch {
      throw new Error('parity returned invalid JSON');
    }
    requireSafeParityText(JSON.stringify(payload), secrets);
  }
  return { ...run, payload };
}

async function runCheckedParity(args: string[], env: NodeJS.ProcessEnv, secrets: string[]) {
  return checkedParity(
    await runHolo(args, env, PARITY_TIMEOUT_MS),
    secrets,
    args.includes('--json')
  );
}

/** The secret `holo clients issue` prints, and nothing else, from its stdout. */
function secretOf(stdout: string): string {
  const match = /^secret: (.+)$/m.exec(stdout);
  const secret = match?.[1]?.trim() ?? '';
  if (secret === '') throw new SetupFailure('clients issue returned no key');
  return secret;
}

function issuedReadKey(issued: HoloRun): string {
  requireSetupSuccess('clients issue', issued.status, issued.signal);
  return secretOf(issued.stdout);
}

/** A captured stream with every live key removed. */
function redact(text: string, secrets: readonly string[]): string {
  let out = text;
  for (const secret of secrets) {
    if (secret !== '') out = out.split(secret).join('<the archive key>');
  }
  return out;
}

/** The migrate subcommand names this tree registers, read from the group's own usage. */
async function registeredSubcommands(): Promise<readonly string[]> {
  const group = await runHolo(['migrate'], candidateCliEnv());
  const names: string[] = [];
  for (const line of group.stderr.split('\n')) {
    const match = /^ {2}([a-z][a-z-]*) — /.exec(line);
    if (match?.[1] !== undefined) names.push(match[1]);
  }
  return names;
}

/**
 * Fail closed when the subcommand under test is missing, naming what is there.
 *
 * This is the RED input the task records: with no `parity` registered there is no
 * verdict to hold, and a flow that rehearsed first would spend eight minutes
 * polling vectors to learn the same thing.
 */
async function requireParitySubcommand(): Promise<void> {
  const names = await registeredSubcommands();
  if (names.includes('parity')) return;
  throw new SetupFailure('the candidate CLI did not advertise migrate parity');
}

/** Run one wrangler command as the operator does, and return both streams. */
function wrangler(args: readonly string[]): { status: number; stdout: string; stderr: string } {
  const result = spawnSync(WRANGLER, [...args], {
    cwd: join(REPO_ROOT, 'packages', 'archive'),
    encoding: 'utf8',
    env: { ...process.env, CI: '1', WRANGLER_SEND_METRICS: 'false' },
    timeout: 240_000,
    maxBuffer: 64 * 1024 * 1024,
  });
  return { status: result.status ?? -1, stdout: result.stdout ?? '', stderr: result.stderr ?? '' };
}

/** One D1 statement's rows, read through `wrangler d1 execute --remote --json`. */
function d1Rows<T extends Record<string, unknown>>(database: string, sql: string): T[] {
  const answer = wrangler([
    'd1',
    'execute',
    database,
    '--env',
    ENV,
    '--remote',
    '--json',
    '--command',
    sql,
  ]);
  if (answer.status !== 0) {
    throw new Error(`wrangler d1 execute exited ${answer.status}`);
  }
  const parsed = JSON.parse(answer.stdout) as unknown;
  const answers = (Array.isArray(parsed) ? parsed : [parsed]) as readonly {
    results?: unknown;
    success?: unknown;
  }[];
  const first = answers[0];
  if (first?.success === false) {
    throw new Error('D1 refused the statement');
  }
  return Array.isArray(first?.results) ? (first.results as T[]) : [];
}

/** One D1 `count(*)`, from the environment's own database. */
function d1Count(database: string, sql: string): number {
  const rows = d1Rows<{ n: number | string }>(database, sql);
  const count = rows[0]?.n;
  const value = typeof count === 'string' ? Number(count) : count;
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new Error('D1 answered no numeric count');
  }
  return value;
}

/** Every vector id in the rehearsal index, paged to the end. */
function listVectorIds(index: string): string[] {
  const ids: string[] = [];
  let cursor: string | undefined;
  for (let page = 0; page < 200; page += 1) {
    const args = ['vectorize', 'list-vectors', index, '--env', ENV, '--json', '--count', '1000'];
    if (cursor !== undefined) args.push(`--cursor=${cursor}`);
    const answer = wrangler(args);
    if (answer.status !== 0) {
      throw new Error(`wrangler vectorize list-vectors exited ${answer.status}`);
    }
    const parsed = JSON.parse(answer.stdout) as {
      vectors?: readonly { id?: unknown }[];
      isTruncated?: unknown;
      nextCursor?: unknown;
    };
    for (const vector of parsed.vectors ?? []) {
      if (typeof vector.id === 'string') ids.push(vector.id);
    }
    if (parsed.isTruncated !== true || typeof parsed.nextCursor !== 'string') return ids;
    cursor = parsed.nextCursor;
  }
  throw new Error(`list-vectors ${index} did not reach its last page`);
}

/**
 * The bytes the rehearsal bucket really holds for one key, or null when it holds
 * none. Read with `wrangler r2 object get … --remote --pipe`, so the answer is
 * the object's own length rather than a listing's claim.
 */
function r2ObjectBytes(bucket: string, key: string): number | null {
  const result = spawnSync(
    WRANGLER,
    ['r2', 'object', 'get', `${bucket}/${key}`, '--remote', '--pipe'],
    {
      cwd: join(REPO_ROOT, 'packages', 'archive'),
      env: { ...process.env, CI: '1', WRANGLER_SEND_METRICS: 'false' },
      timeout: 240_000,
      maxBuffer: 64 * 1024 * 1024,
    }
  );
  if (result.status === 0) return (result.stdout as Buffer).length;
  const text = `${result.stdout?.toString() ?? ''}${result.stderr?.toString() ?? ''}`;
  if (/NoSuchKey|does not exist|not found|no such object|\b404\b/i.test(text)) return null;
  throw new Error(`wrangler r2 object get exited ${result.status ?? -1}`);
}

/** The seven rows these flows read, in the order the table prints them. */
const ROW_TYPES = [
  'documents',
  'sources',
  'passages',
  'attachments',
  'file objects',
  'share tokens',
  'search vectors',
] as const;

type RowType = (typeof ROW_TYPES)[number];

/** The store key each table row counts. */
const ROW_KEYS: Readonly<Record<RowType, keyof StoreCounts>> = {
  documents: 'documents',
  sources: 'sources',
  passages: 'passages',
  attachments: 'attachments',
  'file objects': 'file_objects',
  'share tokens': 'share_tokens',
  'search vectors': 'search_vectors',
};

/** One printed table row, split on the column padding. */
type TableRow = {
  readonly type: string;
  readonly source: string;
  readonly destination: string;
  readonly result: string;
};

/** The rows a parity run printed under its header. */
function tableRows(stdout: string): TableRow[] {
  const rows: TableRow[] = [];
  for (const line of stdout.split('\n')) {
    const cells = line.trimEnd().split(/\s{2,}/);
    if (cells.length < 4) continue;
    const [type, source, destination, ...rest] = cells as [string, string, string, ...string[]];
    if (!/^\d[\d,]*$/.test(source) || !/^\d[\d,]*$/.test(destination)) continue;
    if (!/^(same|differs)\b/.test(rest.join('  '))) continue;
    rows.push({ type, source, destination, result: rest.join('  ') });
  }
  return rows;
}

/** The number a printed cell holds. */
function countOf(cell: string): number {
  return Number(cell.replace(/,/g, ''));
}

/** Every count these flows compare, read from the two stores themselves. */
type StoreCounts = {
  readonly documents: number;
  readonly sources: number;
  readonly passages: number;
  readonly attachments: number;
  readonly file_objects: number;
  readonly share_tokens: number;
  readonly search_vectors: number;
};

/**
 * The source's own counts, read from the snapshot's restored Postgres.
 *
 * Exactly the statements a person would run: `count(*)` per moving table, the
 * documents that carry a share token, and the passages that carry an embedding.
 */
async function sourceCounts(snapshot: string): Promise<StoreCounts> {
  const reader = await openSource(snapshot);
  try {
    const one = async (sql: string): Promise<number> => {
      const rows = await reader.query<{ n: string }>(sql);
      return Number(rows[0]?.n ?? -1);
    };
    return {
      documents: await one('select count(*)::bigint as n from public.documents'),
      sources: await one('select count(*)::bigint as n from public.sources'),
      passages: await one('select count(*)::bigint as n from public.passages'),
      attachments: await one('select count(*)::bigint as n from public.document_assets'),
      file_objects: await one('select count(*)::bigint as n from public.file_objects'),
      share_tokens: await one(
        'select count(*)::bigint as n from public.documents where share_token is not null'
      ),
      search_vectors: await one(
        'select count(*)::bigint as n from public.passages where embedding is not null'
      ),
    };
  } finally {
    await reader.close();
  }
}

/**
 * The destination's own counts, read from the rehearsal stack's D1, bucket and
 * index — the same three services the command reads, reached independently.
 */
function destinationCounts(stack: Stack): StoreCounts {
  const fileObjectRows = d1Rows<{ r2_key: string | null; byte_size: number | null }>(
    stack.database,
    'SELECT r2_key, byte_size FROM file_objects ORDER BY id'
  );
  let fileObjects = 0;
  for (const row of fileObjectRows) {
    const key = typeof row.r2_key === 'string' && row.r2_key !== '' ? row.r2_key : null;
    if (key === null) continue;
    const bytes = r2ObjectBytes(stack.bucket, key);
    const claimed = typeof row.byte_size === 'number' ? row.byte_size : null;
    if (bytes !== null && (claimed === null || bytes === claimed)) fileObjects += 1;
  }
  return {
    documents: d1Count(stack.database, 'SELECT count(*) AS n FROM documents'),
    sources: d1Count(stack.database, 'SELECT count(*) AS n FROM sources'),
    passages: d1Count(stack.database, 'SELECT count(*) AS n FROM passages'),
    attachments: d1Count(stack.database, 'SELECT count(*) AS n FROM document_assets'),
    file_objects: fileObjects,
    share_tokens: d1Count(
      stack.database,
      'SELECT count(*) AS n FROM documents WHERE share_token IS NOT NULL'
    ),
    search_vectors: listVectorIds(stack.index).length,
  };
}

/**
 * The two flows this file's artifacts belong to.
 *
 * Each artifact lives at the path `human-flows.json` declares — under the
 * OUTCOME's evidence root, not a sprint directory — so the gate runner sees
 * that this run observed something before it writes its own receipt.
 */
const FLOW_COUNTS = 'FLOW-MIGR01-counts-side-by-side';
const FLOW_MISMATCH = 'FLOW-MIGR01-mismatch-holds';

/** What a flow observed, in the shape the artifact holds. */
type FlowObservation = {
  flow: string;
  observed_at: string;
  status: 'running' | 'passed' | 'failed';
  door: string;
  old_system: string;
  cases: Record<string, unknown>;
  failure?: string;
};

/** Write the declared artifact: what this run saw, and when. No key ever reaches it. */
function writeArtifact(flow: string, observation: FlowObservation): void {
  const path = evidenceArtifact(flow);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, `${JSON.stringify(observation, null, 2)}\n`, 'utf8');
}

/**
 * Write the declared artifact AND print what the run observed.
 *
 * The gate runner overwrites the artifact with its own receipt after the run, so
 * the evidence this lane read — every printed row, every verdict line, and each
 * count the stores answered on their own — also goes to stdout. The flow's log is
 * therefore enough for a reviewer to check a printed count against the store's
 * own `count(*)` without re-running anything.
 */
function recordObservation(
  flow: string,
  observation: FlowObservation,
  secrets: readonly string[]
): void {
  requireSafeParityText(JSON.stringify(observation), secrets);
  writeArtifact(flow, observation);
  process.stdout.write(`[${flow}] observed:\n${JSON.stringify(observation, null, 2)}\n`);
}

/** The snapshot directory the real runner made for this run. */
function snapshotPath(runDir: string): string {
  return join(runDir, 'snap');
}

/** The known-answer file this run writes. */
function knownAnswersPath(runDir: string): string {
  return join(runDir, 'known-answers.json');
}

/** The parity caller's private approval fixture, never the operator's record. */
function approvedEnvironment(runDir: string, key: string, databaseUrl: string): NodeJS.ProcessEnv {
  const home = join(runDir, 'approved-home');
  mkdirSync(home, { recursive: true });
  const row = FIXTURE_SEARCHES[0];
  if (row === undefined) throw new Error('the fixture has no meaning-alone row');
  writeFileSync(
    join(home, 'known-answers-approval.txt'),
    `q01: ${row.query} -> ${row.document}\napproved by owner 2026-11-12\n`
  );
  return candidateCliEnv({
    HOME: home,
    HOLO_ARCHIVE_KEY: key,
    DATABASE_URL: databaseUrl,
  });
}

/** Make the fixture snapshot with the real runner, and refuse when it does not answer. */
async function makeSnapshot(runDir: string, world: FixtureWorld): Promise<void> {
  const made = await runHolo(
    [
      'migrate',
      'snapshot',
      '--source',
      world.databaseUrl,
      '--blobs',
      world.blobDir,
      '--to',
      snapshotPath(runDir),
      '--json',
    ],
    { ...candidateCliEnv() },
    REHEARSE_TIMEOUT_MS
  );
  requireSetupSuccess('snapshot', made.status, made.signal);
}

/** Empty the rehearsal archive with the one command that may. */
async function emptyArchive(): Promise<void> {
  const reset = await runHolo(
    ['migrate', 'reset', '--env', ENV],
    candidateCliEnv(),
    RESET_TIMEOUT_MS
  );
  requireSetupSuccess('reset', reset.status, reset.signal);
}

/**
 * Copy the fixture onto the rehearsal archive with the real runner, then wait for
 * the rehearsal Worker to make every vector. No poll, no shortcut: the command's
 * own `missing 0, extra 0` is the only thing that ends the wait.
 */
async function rehearseFixture(runDir: string, databaseUrl: string): Promise<void> {
  const rehearsed = await runHolo(
    [
      'migrate',
      'rehearse',
      '--dataset',
      'fixture',
      '--snapshot',
      snapshotPath(runDir),
      '--env',
      ENV,
    ],
    candidateCliEnv(),
    REHEARSE_TIMEOUT_MS
  );
  requireSetupSuccess('rehearse', rehearsed.status, rehearsed.signal);
  if (!rehearsed.stdout.includes('rehearsal copied'))
    throw new SetupFailure('rehearse did not confirm the copy');

  const deadline = Date.now() + VECTORS_TIMEOUT_MS;
  while (Date.now() < deadline) {
    const poll = await runHolo(
      ['migrate', 'vectors', '--env', ENV],
      candidateCliEnv({ DATABASE_URL: databaseUrl })
    );
    const vectors = `${poll.stdout}\n${poll.stderr}`;
    if (poll.status === 0 && vectors.includes('missing 0, extra 0')) return;
    await new Promise((wake) => setTimeout(wake, VECTORS_POLL_MS));
  }
  throw new SetupFailure('rehearsal vector verification timed out');
}

/** Never forward unexpected setup errors (including parser, login and driver diagnostics). */
function beforeRehearsal(setup: () => Promise<void>, timeout: number) {
  beforeAll(async () => {
    try {
      await setup();
    } catch (error) {
      if (error instanceof SetupFailure) throw error;
      throw new SetupFailure('rehearsal setup failed');
    }
  }, timeout);
}

describe('FLOW-MIGR01-counts-side-by-side', () => {
  let runDir = '';
  let key = '';
  let stack: Stack | null = null;
  let world: FixtureWorld | null = null;

  beforeRehearsal(async () => {
    runDir = mkdtempSync(join(tmpdir(), 'move-006-'));
    stack = rehearsalStack();
    await requireParitySubcommand();
    // The old system's own data model, filled by the old system's own tools, so the
    // snapshot this flow rehearses is what the old product really writes.
    const built = await buildFixtureWorld(runDir, {
      runId: `move006_flow_${String(process.pid)}`,
      env: candidateCliEnv(),
    });
    world = built;
    await makeSnapshot(runDir, built);
    await emptyArchive();
    const issued = await runHolo(
      [
        'clients',
        'issue',
        `migrate-${String(process.pid)}`,
        '--scopes',
        'archive:read',
        '--env',
        ENV,
      ],
      candidateCliEnv()
    );
    key = issuedReadKey(issued);
  }, SETUP_TIMEOUT_MS);

  afterAll(async () => {
    if (key !== '') {
      await runHolo(
        ['clients', 'revoke', `migrate-${String(process.pid)}`, '--env', ENV],
        candidateCliEnv()
      );
    }
    if (world !== null) await world.stop();
    if (runDir !== '') rmSync(runDir, { recursive: true, force: true });
  }, 300_000);

  it('FLOW-MIGR01-counts-side-by-side', async () => {
    if (stack === null) throw new Error('the rehearsal stack did not resolve');
    if (world === null) throw new Error('the fixture world did not build');
    const secrets = await paritySecrets(world.databaseUrl, key).catch(() => {
      throw new SetupFailure('could not read the fixture share tokens');
    });
    const runs = stack;
    const observation: FlowObservation = {
      flow: FLOW_COUNTS,
      observed_at: new Date().toISOString(),
      status: 'running',
      door: runs.door,
      old_system: snapshotPath(runDir),
      cases: {},
    };

    try {
      writeFileSync(
        knownAnswersPath(runDir),
        `${JSON.stringify(fixtureSearches(), null, 2)}\n`,
        'utf8'
      );
      const withKey = approvedEnvironment(runDir, key, world.databaseUrl);
      const parityArgs = [
        'migrate',
        'parity',
        '--snapshot',
        snapshotPath(runDir),
        '--env',
        ENV,
        '--searches',
        knownAnswersPath(runDir),
      ];

      // ── the empty archive: every destination count is 0 and the move is not done ──
      const empty = await runCheckedParity(parityArgs, withKey, secrets);
      const emptyWords = 'parity: empty stage';
      expect(empty.status, emptyWords).toBe(1);
      expect(empty.stdout, emptyWords).toMatch(/^TYPE\s{2,}SOURCE\s{2,}DESTINATION\s{2,}RESULT$/m);
      const emptyRows = tableRows(empty.stdout);
      expect(
        emptyRows.map((row) => row.type),
        emptyWords
      ).toEqual([...ROW_TYPES]);
      expect(emptyRows, emptyWords).toHaveLength(7);
      expect(empty.stdout, emptyWords).toMatch(/^documents\s{2,}200\s{2,}0\s{2,}differs$/m);
      expect(empty.stdout, emptyWords).toMatch(/^file objects\s{2,}3\s{2,}0\s{2,}differs$/m);
      for (const row of emptyRows) expect(countOf(row.destination), emptyWords).toBe(0);
      expect(empty.stdout, emptyWords).toContain('left on the old system:');
      expect(empty.stdout, emptyWords).toMatch(/left on the old system:.*chat history/);
      expect(empty.stdout, emptyWords).toMatch(/left on the old system:.*citations/);
      const emptyLines = empty.stdout.trimEnd().split('\n');
      expect(emptyLines.at(-1), emptyWords).toMatch(
        /^move: not done — documents differ: source 200, destination 0/
      );
      expect(empty.stdout, emptyWords).not.toContain('move: done');
      expect(emptyRows.some((row) => /citations|chat messages/.test(row.type))).toBe(false);
      observation.cases.empty_archive = { exit: empty.status, stdout: redact(empty.stdout, [key]) };

      // ── the real runner copies the fixture, then its vectors arrive ──────────
      await rehearseFixture(runDir, world.databaseUrl);

      // ── the rehearsed archive: every row is the same, and the move is done ───
      const rehearsed = await runCheckedParity(parityArgs, withKey, secrets);
      const doneWords = 'parity: done stage';
      expect(rehearsed.status, doneWords).toBe(0);
      expect(rehearsed.stdout, doneWords).toContain(`source: snapshot ${snapshotPath(runDir)}`);
      expect(rehearsed.stdout, doneWords).toContain(`destination: ${ENV} archive ${runs.database}`);
      expect(rehearsed.stdout, doneWords).toContain(`(door ${runs.door})`);
      expect(rehearsed.stdout, doneWords).toMatch(/^documents\s{2,}200\s{2,}200\s{2,}same$/m);
      expect(rehearsed.stdout, doneWords).toMatch(/^file objects\s{2,}3\s{2,}3\s{2,}same$/m);

      const rehearsedRows = tableRows(rehearsed.stdout);
      expect(
        rehearsedRows.map((row) => row.type),
        doneWords
      ).toEqual([...ROW_TYPES]);
      for (const row of rehearsedRows) {
        expect(row.result, `${doneWords}\nrow: ${row.type}`).toMatch(/^same\b/);
      }
      const shareRow = rehearsedRows.find((row) => row.type === 'share tokens');
      expect(shareRow?.result, doneWords).toMatch(
        /^same — (\d+) of \1 links identical \(same token, same document, same live state\)$/
      );
      const vectorRow = rehearsedRows.find((row) => row.type === 'search vectors');
      expect(vectorRow?.result, doneWords).toBe('same — every id matches a passage');
      expect(rehearsed.stdout, doneWords).toContain(
        'creation writer recorded on 0 of 200 imported documents'
      );
      expect(rehearsed.stdout, doneWords).toContain(
        'known-answer searches: passed — 5 of 5 found their document on the new archive'
      );
      expect(rehearsed.stdout, doneWords).toMatch(
        /, [45] of 5 distinct questions have the old system's top document, 1 found by meaning alone \(q01\)/
      );
      expect(rehearsed.stdout.trimEnd().split('\n').at(-1), doneWords).toBe('move: done');

      // Every printed count against that store's own count, read independently.
      const source = await sourceCounts(snapshotPath(runDir));
      const destination = destinationCounts(runs);
      for (const row of rehearsedRows) {
        const storeKey = ROW_KEYS[row.type as RowType];
        expect(storeKey, doneWords).toBeDefined();
        expect(countOf(row.source), `${doneWords}\nsource of ${row.type}`).toBe(source[storeKey]);
        expect(countOf(row.destination), `${doneWords}\ndestination of ${row.type}`).toBe(
          destination[storeKey]
        );
      }
      expect(source.documents).toBe(200);
      expect(source.file_objects).toBe(3);
      expect(destination.documents).toBe(200);
      expect(destination.file_objects).toBe(3);

      const json = await runCheckedParity([...parityArgs, '--json'], withKey, secrets);
      expect(json.status, 'rehearsed parity JSON').toBe(0);
      const document = json.payload as {
        move: string;
        reasons: string[];
        source: { snapshot: string; taken_at: string };
        destination: { env: string; d1: string; door: string };
        counts: Array<{ type: string; source: number; destination: number; same: boolean }>;
        left_on_old_system: Array<{ type: string; count: number; why: string }>;
        creation_writer: { documents: number; with_writer: number };
        share_links: {
          source: number;
          destination: number;
          identical: number;
          live: { source: number; destination: number };
          differences: Array<{ document_id: string; token: string; change: string }>;
          matches: boolean;
        };
        vectors: { passages: number; vectors: number; missing: number; extra: number };
        searches: unknown;
      };
      expect(document.move).toBe('done');
      expect(document.reasons).toEqual([]);
      expect(document.source.snapshot).toBe(snapshotPath(runDir));
      expect(document.source.taken_at).not.toBe('');
      expect(document.destination).toEqual({ env: ENV, d1: runs.database, door: runs.door });
      expect(document.counts.map((entry) => entry.type)).toEqual([...ROW_TYPES]);
      for (const entry of document.counts) expect(entry.same).toBe(true);
      expect(document.left_on_old_system.map((entry) => entry.type)).toEqual([
        'chat history',
        'citations',
      ]);
      expect(document.creation_writer).toEqual({ documents: 200, with_writer: 0 });
      expect(document.share_links.matches).toBe(true);
      expect(document.share_links.differences).toEqual([]);
      expect(document.share_links.identical).toBe(document.share_links.source);
      expect(document.vectors).toMatchObject({
        passages: document.vectors.vectors,
        missing: 0,
        extra: 0,
      });
      expect(document.searches).not.toBeNull();
      observation.cases.rehearsed = {
        exit: rehearsed.status,
        stdout: redact(rehearsed.stdout, [key]),
        counts_read_independently: { source, destination },
        json: document,
      };

      // ── without --searches the known-answer check is the one thing missing ──
      const withoutSearches = await runCheckedParity(
        ['migrate', 'parity', '--snapshot', snapshotPath(runDir), '--env', ENV],
        withKey,
        secrets
      );
      expect(withoutSearches.status, 'parity without searches').toBe(1);
      expect(withoutSearches.stdout.trimEnd().split('\n').at(-1)).toBe(
        'move: not done — known-answer searches not run — pass --searches <file>'
      );
      expect(withoutSearches.stdout).not.toContain('move: done');
      observation.cases.without_searches = {
        exit: withoutSearches.status,
        stdout: redact(withoutSearches.stdout, [key]),
      };

      // ── one carried link turned private on the new archive only ─────────────
      const shared = await (async () => {
        const reader = await openSource(snapshotPath(runDir));
        try {
          const rows = await reader.query<{ id: string }>(
            'select id::text as id from public.documents where share_token is not null and is_public = true order by id limit 1'
          );
          const id = rows[0]?.id;
          if (id === undefined) throw new Error('the snapshot holds no live share link to drill');
          return id;
        } finally {
          await reader.close();
        }
      })();
      const before = d1Rows<{ id: string; share_token: string | null; is_public: number | null }>(
        runs.database,
        `SELECT id, share_token, is_public FROM documents WHERE id = '${shared}'`
      );
      const token = before[0]?.share_token ?? '';
      expect(token.length, `the rehearsal row for ${shared} holds no share token`).toBeGreaterThan(
        8
      );
      expect(secrets.includes(token), 'destination token belongs to the fixture').toBe(true);
      const preview = `${token.slice(0, 8)}\u2026`;
      expect(before[0]?.is_public).toBe(1);

      const turned = wrangler([
        'd1',
        'execute',
        runs.database,
        '--env',
        ENV,
        '--remote',
        '--json',
        '--command',
        `update documents set is_public = 0 where id = '${shared}'`,
      ]);
      expect(turned.status, 'wrangler d1 execute (private)').toBe(0);

      try {
        const privJson = await runCheckedParity([...parityArgs, '--json'], withKey, secrets);
        // VALUE-FREE leak gate: a leak is reported as a boolean failure BEFORE any
        // captured stream is parsed, printed, serialized or placed in a message.
        expect(privJson.status, 'holo migrate parity --json must exit 1').toBe(1);
        const privDocument = privJson.payload as typeof document;
        expect(privDocument.move).toBe('not done');
        expect(privDocument.share_links.matches).toBe(false);
        expect(privDocument.share_links.differences).toHaveLength(1);
        expect(privDocument.share_links.differences[0]?.document_id).toBe(shared);
        expect(privDocument.share_links.differences[0]?.change).toBe('live_state_changed');
        expect(privDocument.share_links.differences[0]?.token).toHaveLength(9);
        expect(privDocument.share_links.differences[0]?.token).toBe(preview);
        const privCounts = privDocument.counts.find((entry) => entry.type === 'documents');
        expect(privCounts).toMatchObject({ source: 200, destination: 200, same: true });

        const priv = await runCheckedParity(parityArgs, withKey, secrets);
        const privWords = 'parity: priv stage';
        expect(priv.status, privWords).toBe(1);
        expect(priv.stdout, privWords).toMatch(/^share tokens\s{2,}(\d+)\s{2,}\1\s{2,}differs/m);
        const changed = priv.stdout
          .split('\n')
          .filter((line) => line.startsWith('share link changed:'));
        expect(changed, privWords).toHaveLength(1);
        expect(changed[0], privWords).toContain(shared);
        expect(changed[0], privWords).toContain(preview);
        expect(changed[0], privWords).toContain('live on one side and private on the other');
        expect(priv.stdout, privWords).not.toMatch(/^documents\s{2,}200\s{2,}200\s{2,}differs$/m);
        expect(priv.stdout.trimEnd().split('\n').at(-1), privWords).toBe(
          'move: not done — 1 share link changed (listed above)'
        );
        observation.cases.private_link = {
          exit: priv.status,
          stdout: redact(priv.stdout, [key]),
          json: privDocument,
        };
      } finally {
        const restored = wrangler([
          'd1',
          'execute',
          runs.database,
          '--env',
          ENV,
          '--remote',
          '--json',
          '--command',
          `update documents set is_public = 1 where id = '${shared}'`,
        ]);
        expect(restored.status, 'wrangler d1 execute (restore)').toBe(0);
      }

      const back = await runCheckedParity(parityArgs, withKey, secrets);
      expect(back.status, 'restored parity').toBe(0);
      expect(back.stdout.trimEnd().split('\n').at(-1)).toBe('move: done');
      observation.cases.restored = { exit: back.status, stdout: redact(back.stdout, [key]) };

      observation.status = 'passed';
    } catch {
      observation.status = 'failed';
      observation.failure = 'parity flow failed its checks';
      throw new Error(observation.failure);
    } finally {
      observation.observed_at = new Date().toISOString();
      recordObservation(FLOW_COUNTS, observation, secrets);
    }
  }, 3_600_000);
});

describe('FLOW-MIGR01-mismatch-holds', () => {
  let runDir = '';
  let key = '';
  let stack: Stack | null = null;
  let world: FixtureWorld | null = null;

  beforeRehearsal(async () => {
    runDir = mkdtempSync(join(tmpdir(), 'move-006-mismatch-'));
    stack = rehearsalStack();
    await requireParitySubcommand();
    const built = await buildFixtureWorld(runDir, {
      runId: `move006_mismatch_${String(process.pid)}`,
      env: candidateCliEnv(),
    });
    world = built;
    await makeSnapshot(runDir, built);
    await emptyArchive();
    const issued = await runHolo(
      [
        'clients',
        'issue',
        `migrate-mismatch-${String(process.pid)}`,
        '--scopes',
        'archive:read',
        '--env',
        ENV,
      ],
      candidateCliEnv()
    );
    key = issuedReadKey(issued);
    writeFileSync(
      knownAnswersPath(runDir),
      `${JSON.stringify(fixtureSearches(), null, 2)}\n`,
      'utf8'
    );
    await rehearseFixture(runDir, built.databaseUrl);
  }, REHEARSED_SETUP_TIMEOUT_MS);

  afterAll(async () => {
    if (key !== '') {
      await runHolo(
        ['clients', 'revoke', `migrate-mismatch-${String(process.pid)}`, '--env', ENV],
        candidateCliEnv()
      );
    }
    if (world !== null) await world.stop();
    if (runDir !== '') rmSync(runDir, { recursive: true, force: true });
  }, 300_000);

  it('FLOW-MIGR01-mismatch-holds', async () => {
    if (stack === null) throw new Error('the rehearsal stack did not resolve');
    if (world === null) throw new Error('the fixture world did not build');
    const secrets = await paritySecrets(world.databaseUrl, key).catch(() => {
      throw new SetupFailure('could not read the fixture share tokens');
    });
    const runs = stack;
    const observation: FlowObservation = {
      flow: FLOW_MISMATCH,
      observed_at: new Date().toISOString(),
      status: 'running',
      door: runs.door,
      old_system: snapshotPath(runDir),
      cases: {},
    };

    try {
      const withKey = approvedEnvironment(runDir, key, world.databaseUrl);
      const parityArgs = [
        'migrate',
        'parity',
        '--snapshot',
        snapshotPath(runDir),
        '--env',
        ENV,
        '--searches',
        knownAnswersPath(runDir),
      ];

      const green = await runCheckedParity(parityArgs, withKey, secrets);
      expect(green.status, 'the rehearsed archive must read move: done first').toBe(0);
      expect(green.stdout.trimEnd().split('\n').at(-1)).toBe('move: done');

      // ── one object deleted from the rehearsal bucket, by hand ────────────────
      const rows = d1Rows<{ id: string; r2_key: string | null }>(
        runs.database,
        'SELECT id, r2_key FROM file_objects ORDER BY id'
      );
      const victim = rows.find((row) => typeof row.r2_key === 'string' && row.r2_key !== '');
      if (victim?.r2_key == null)
        throw new Error('the rehearsal D1 holds no file object with a key');
      const k = victim.r2_key;
      expect(r2ObjectBytes(runs.bucket, k), `the object ${k} was already missing`).not.toBeNull();

      const deleted = wrangler(['r2', 'object', 'delete', `${runs.bucket}/${k}`, '--remote']);
      expect(deleted.status, 'wrangler r2 object delete').toBe(0);
      expect(r2ObjectBytes(runs.bucket, k)).toBeNull();

      try {
        const held = await runCheckedParity(parityArgs, withKey, secrets);
        const heldWords = 'parity: held stage';
        expect(held.status, heldWords).toBe(1);
        expect(held.stdout, heldWords).toMatch(/^file objects\s{2,}3\s{2,}2\s{2,}differs$/m);
        const heldRows = tableRows(held.stdout);
        expect(
          heldRows.map((row) => row.type),
          heldWords
        ).toEqual([...ROW_TYPES]);
        for (const row of heldRows) {
          if (row.type === 'file objects') continue;
          expect(row.result, `${heldWords}\nrow: ${row.type}`).toMatch(/^same\b/);
        }
        expect(held.stdout.trimEnd().split('\n').at(-1), heldWords).toBe(
          'move: not done — file objects differ: source 3, destination 2'
        );
        expect(held.stdout, heldWords).not.toContain('move: done');
        observation.cases.one_object_missing = {
          exit: held.status,
          stdout: redact(held.stdout, [key]),
          deleted_key: k,
        };
      } finally {
        // The real runner rebuilds exactly what was deleted; nothing is restored by hand.
        const repair = await runHolo(
          [
            'migrate',
            'rehearse',
            '--dataset',
            'fixture',
            '--snapshot',
            snapshotPath(runDir),
            '--env',
            ENV,
          ],
          candidateCliEnv(),
          REHEARSE_TIMEOUT_MS
        );
        const again = checkedParity(repair, secrets, false);
        const againWords = 'rehearse after object deletion';
        expect(again.status, againWords).toBe(0);
        expect(again.stdout, againWords).toMatch(
          /^r2-upload: .*uploaded 1 of 1.*already verified 2/m
        );
        expect(again.stdout, againWords).toContain('already complete — nothing changed');
        expect(again.stdout, againWords).toContain('rehearsal copied');
        observation.cases.rehearse_again = {
          exit: again.status,
          stdout: redact(again.stdout, [key]),
        };
      }

      const restored = await runCheckedParity(parityArgs, withKey, secrets);
      const restoredWords = 'parity: restored stage';
      expect(restored.status, restoredWords).toBe(0);
      expect(restored.stdout, restoredWords).toMatch(/^file objects\s{2,}3\s{2,}3\s{2,}same$/m);
      expect(restored.stdout.trimEnd().split('\n').at(-1), restoredWords).toBe('move: done');
      expect(restored.stdout, restoredWords).not.toContain('differs');
      observation.cases.restored = {
        exit: restored.status,
        stdout: redact(restored.stdout, [key]),
      };

      observation.status = 'passed';
    } catch {
      observation.status = 'failed';
      observation.failure = 'parity flow failed its checks';
      throw new Error(observation.failure);
    } finally {
      observation.observed_at = new Date().toISOString();
      recordObservation(FLOW_MISMATCH, observation, secrets);
    }
  }, 2_400_000);
});

describe('FIX-RH-04 local CLI pinning', () => {
  it('FIX-RH-04-LOCAL reports a setup child exit without its secret-bearing streams', () => {
    const nonce = String(process.pid);
    const secrets = [
      `ordinary-link-${nonce}`,
      `archive-key-${nonce}`,
      `https://user:${nonce}@example.invalid/`,
    ];
    const child = spawnSync(
      process.execPath,
      ['-e', 'process.stdin.pipe(process.stderr); process.exitCode = 7'],
      {
        input: secrets.join('\n'),
        encoding: 'utf8',
      }
    );
    expect(child.status).toBe(7);
    expect(secrets.every((secret) => child.stderr.includes(secret))).toBe(true);
    let message = '';
    try {
      issuedReadKey({ status: child.status ?? -1, stdout: child.stdout, stderr: child.stderr });
    } catch (error) {
      if (error instanceof Error) message = error.message;
    }
    expect(message === 'clients issue exited 7', 'setup failure must be value-free').toBe(true);
  });

  it('FIX-RH-04-LOCAL rejects leaks in either stream and in decoded JSON', () => {
    const secrets = ['first-canary', 'second-canary'];
    for (const [stdout, stderr, json] of [
      ['second-canary', '', false],
      ['', 'first-canary', false],
      ['{"nested":"second-\\u0063anary"}', '', true],
    ] as const) {
      expect(() => checkedParity({ status: 0, stdout, stderr }, secrets, json)).toThrow(
        /^parity output contains a protected value$/
      );
    }
  });

  /**
   * FIX-RH-04-LOCAL — no hosted service is touched.
   *
   * It reads the outcome registry, proves both counts flows resolve to the
   * outcome's evidence root (distinct files), and launches the candidate CLI
   * with deliberately poisoned inherited settings. The refusal is the migrate
   * group's own pre-network sentence and exit 2 — not the wrapper's exit 127 —
   * which is what proves `HOLO_CLI` was pinned after the inherited values were
   * applied.
   */
  it(
    'FIX-RH-04-LOCAL pins the candidate CLI and the two registered counts writers',
    async () => {
      const manifest = JSON.parse(
        readFileSync(
          join(REPO_ROOT, '.spec/outcomes/oc-move-known-worked/human-flows.json'),
          'utf8'
        )
      ) as {
        flows: Array<{ id: string; test: string; artifact: string; run_cmd: string }>;
      };
      for (const flow of [FLOW_COUNTS, FLOW_MISMATCH]) {
        const entry = manifest.flows.find((candidate) => candidate.id === flow);
        expect(entry, `${flow} is not registered`).toBeDefined();
        expect(entry?.test).toBe('packages/platform/tests/integration/migrate/counts.test.ts');
        expect(entry?.artifact).toBe(relative(REPO_ROOT, evidenceArtifact(flow)));
        expect(entry?.run_cmd).toContain(`-t "${flow}"`);
      }
      expect(evidenceArtifact(FLOW_COUNTS)).not.toBe(evidenceArtifact(FLOW_MISMATCH));
      expect(evidenceArtifact(FLOW_COUNTS)).toBe(
        join(REPO_ROOT, '.tmp', 'oc-move-known-worked', 'e2e-evidence', `${FLOW_COUNTS}.json`)
      );
      expect(existsSync(HOLO_TS), `the candidate CLI is missing at ${HOLO_TS}`).toBe(true);

      // A poisoned interpreter: `bin/holo` runs `"${BUN_BIN:-bun}"`. If the
      // inherited override survived, this script would run instead of the
      // candidate CLI and leave its marker while "succeeding" with no output.
      const poisonDir = mkdtempSync(join(tmpdir(), 'fix-rh-04-bun-bin-'));
      const poisonMarker = join(poisonDir, 'invoked');
      const poisonBun = join(poisonDir, 'bun');
      writeFileSync(poisonBun, `#!/bin/sh\n: > "${poisonMarker}"\nexit 0\n`);
      chmodSync(poisonBun, 0o755);

      const pinned = candidateCliEnv({
        HOLO_CLI: '/nonexistent/other/packages/platform/src/cli/holo.ts',
        HOLO_PRIMARY_ROOT: '/nonexistent/primary',
        HOLO_REPO_ROOT: '/nonexistent/repo',
        PGDATABASE: 'holocron',
        BUN_BIN: poisonBun,
      });
      expect(pinned.HOLO_CLI).toBe(HOLO_TS);
      expect(pinned.HOLO_PRIMARY_ROOT).toBeUndefined();
      expect(pinned.HOLO_REPO_ROOT).toBeUndefined();
      expect(pinned.PGDATABASE).toBeUndefined();
      expect(pinned.BUN_BIN, 'the interpreter override is scrubbed').toBeUndefined();

      const refusal = await runHolo(['migrate', 'parity'], pinned, CLI_TIMEOUT_MS);
      expect(refusal.status, `a pre-network refusal exits 2, not 127`).toBe(2);
      expect(refusal.stderr.includes(PRODUCTION_REFUSAL)).toBe(true);
      expect(`${refusal.stdout}${refusal.stderr}`.includes('platform CLI not found')).toBe(false);
      expect(existsSync(poisonMarker), 'the poisoned interpreter was never invoked').toBe(false);

      // ── the INDIRECT fixture-world launch path pins the same checkout ─────
      // poison the parent itself, then build the env `buildFixtureWorld` gives
      // its db:migrate and seed:e2e children, then run the candidate CLI with
      // it. Exit 2 with the product's own sentence proves this checkout ran; a
      // stale or missing HOLO_CLI would exit 127 instead.
      const previous: Record<string, string | undefined> = {};
      const poisonedParent: Record<string, string> = {
        HOLO_CLI: '/nonexistent/parent/packages/platform/src/cli/holo.ts',
        HOLO_PRIMARY_ROOT: '/nonexistent/parent-primary',
        HOLO_REPO_ROOT: '/nonexistent/parent-repo',
        HOLO_MIGRATIONS_DIR: '/nonexistent/parent-migrations',
        PGDATABASE: 'holocron',
        BUN_BIN: poisonBun,
      };
      const fixtureEnv = (() => {
        try {
          for (const [name, value] of Object.entries(poisonedParent)) {
            previous[name] = process.env[name];
            process.env[name] = value;
          }
          return fixtureWorldChildEnv({
            databaseUrl: `postgres://postgres@127.0.0.1:1/holocron_test_indirect_${String(process.pid)}`,
            blobDir: join(tmpdir(), `fixture-world-indirect-${String(process.pid)}`),
          });
        } finally {
          for (const [name, value] of Object.entries(previous)) {
            if (value === undefined) delete process.env[name];
            else process.env[name] = value;
          }
        }
      })();
      expect(fixtureEnv.HOLO_CLI, 'the fixture builder pins the candidate CLI').toBe(HOLO_TS);
      expect(fixtureEnv.HOLO_PRIMARY_ROOT).toBeUndefined();
      expect(fixtureEnv.HOLO_REPO_ROOT).toBeUndefined();
      expect(
        fixtureEnv.HOLO_MIGRATIONS_DIR,
        'the fixture builder drops the migration override'
      ).toBeUndefined();
      expect(fixtureEnv.PGDATABASE).toBeUndefined();
      expect(
        fixtureEnv.BUN_BIN,
        'the fixture builder scrubs the interpreter override'
      ).toBeUndefined();
      const indirect = spawnSync(HOLO, ['migrate', 'parity'], {
        cwd: REPO_ROOT,
        env: fixtureEnv,
        encoding: 'utf8',
        timeout: CLI_TIMEOUT_MS,
      });
      const indirectText = `${indirect.stdout ?? ''}${indirect.stderr ?? ''}`;
      expect(indirect.status, 'the indirect launch refused before the network').toBe(2);
      expect(indirectText.includes(PRODUCTION_REFUSAL)).toBe(true);
      expect(indirectText.includes('platform CLI not found')).toBe(false);
      expect(existsSync(poisonMarker), 'the poisoned interpreter was never invoked').toBe(false);
      rmSync(poisonDir, { recursive: true, force: true });
    },
    CLI_TIMEOUT_MS + 30_000
  );
});
