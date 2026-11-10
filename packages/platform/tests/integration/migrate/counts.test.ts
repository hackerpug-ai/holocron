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
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  SEARCH_CORPUS_DOCUMENTS,
  SEARCH_CORPUS_PUBLIC_NS,
} from '../../../src/db/fixtures/search-corpus.ts';
import { openSource } from '../../../src/migrate/source.ts';
import { buildFixtureWorld, type FixtureWorld } from './harness/fixture-world.ts';

const execFileAsync = promisify(execFile);

const PLATFORM_IT = process.env.PLATFORM_IT === '1';

/** This file → migrate → integration → tests → platform → repo. */
const HERE = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(HERE, '../../../../..');

/** The operator CLI, run exactly as the operator runs it. */
const HOLO = join(REPO_ROOT, 'bin', 'holo');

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
    const status = typeof failure.code === 'number' ? failure.code : 70;
    return { status, stdout: failure.stdout ?? '', stderr: failure.stderr ?? '' };
  }
}

/** The secret `holo clients issue` prints, and nothing else, from its stdout. */
function secretOf(stdout: string): string {
  const match = /^secret: (.+)$/m.exec(stdout);
  const secret = match?.[1]?.trim() ?? '';
  if (secret === '') throw new Error(`holo clients issue printed no secret:\n${stdout}`);
  return secret;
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
  const group = await runHolo(['migrate'], { ...process.env });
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
  throw new Error(
    `FLOW-MIGR01 cannot run: the migrate group registers no 'parity' subcommand (it has: ${
      names.join(', ') || '(none)'
    }). At this commit \`bin/holo migrate parity\` prints \`holo migrate: unknown subcommand 'parity'\`, so no source count is printed beside a destination count and no verdict exists to hold.`
  );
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
    throw new Error(
      `wrangler d1 execute ${database} failed (exit ${String(answer.status)}): ${(
        answer.stdout + answer.stderr
      ).trim()}`
    );
  }
  const parsed = JSON.parse(answer.stdout) as unknown;
  const answers = (Array.isArray(parsed) ? parsed : [parsed]) as readonly {
    results?: unknown;
    success?: unknown;
  }[];
  const first = answers[0];
  if (first?.success === false) {
    throw new Error(`D1 refused the statement: ${sql}`);
  }
  return Array.isArray(first?.results) ? (first.results as T[]) : [];
}

/** One D1 `count(*)`, from the environment's own database. */
function d1Count(database: string, sql: string): number {
  const rows = d1Rows<{ n: number | string }>(database, sql);
  const count = rows[0]?.n;
  const value = typeof count === 'string' ? Number(count) : count;
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new Error(`D1 answered no numeric count for: ${sql} (${JSON.stringify(rows)})`);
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
      throw new Error(
        `wrangler vectorize list-vectors ${index} failed (exit ${String(answer.status)}): ${(
          answer.stdout + answer.stderr
        ).trim()}`
      );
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

/** One vector as `wrangler vectorize get-vectors` prints it. */
type VectorRecord = {
  readonly id: string;
  readonly values: readonly number[];
  readonly metadata?: unknown;
  readonly namespace?: string;
};

/**
 * One vector's own record, read from the index with `wrangler vectorize
 * get-vectors`. The command prints a banner line before its JSON, so the JSON is
 * taken from the first `[`.
 */
function getVector(index: string, id: string): VectorRecord {
  const answer = wrangler(['vectorize', 'get-vectors', index, '--env', ENV, '--ids', id]);
  if (answer.status !== 0) {
    throw new Error(
      `wrangler vectorize get-vectors ${index} --ids ${id} failed (exit ${String(
        answer.status
      )}): ${(answer.stdout + answer.stderr).trim()}`
    );
  }
  const start = answer.stdout.indexOf('[');
  if (start < 0) {
    throw new Error(
      `wrangler vectorize get-vectors printed no JSON for ${id}: ${answer.stdout.trim()}`
    );
  }
  const parsed = JSON.parse(answer.stdout.slice(start)) as VectorRecord[];
  const found = parsed.find((vector) => vector.id === id);
  if (found === undefined) {
    throw new Error(`the index ${index} holds no vector ${id}`);
  }
  return found;
}

/**
 * The ndjson record for one vector: its id, its values, and the metadata and
 * namespace it already had. An empty namespace is omitted, because the index's
 * default namespace is spelled by absence.
 */
function vectorRecord(id: string, source: VectorRecord): VectorRecord {
  return {
    id,
    values: source.values,
    ...(source.metadata === undefined || source.metadata === null
      ? {}
      : { metadata: source.metadata }),
    ...(typeof source.namespace === 'string' && source.namespace !== ''
      ? { namespace: source.namespace }
      : {}),
  };
}

/** Upsert one vector record through the pinned wrangler's own ndjson file. */
function upsertVector(index: string, record: VectorRecord, dir: string): void {
  const safe = record.id.replace(/[^a-zA-Z0-9._-]/g, '_');
  const file = join(dir, `vector-${safe}.ndjson`);
  writeFileSync(file, `${JSON.stringify(record)}\n`, 'utf8');
  const answer = wrangler(['vectorize', 'upsert', index, '--env', ENV, '--file', file]);
  if (answer.status !== 0) {
    throw new Error(
      `wrangler vectorize upsert ${index} failed (exit ${String(answer.status)}): ${(
        answer.stdout + answer.stderr
      ).trim()}`
    );
  }
}

/** Delete vectors by id through the pinned wrangler. */
function deleteVectors(index: string, ids: readonly string[]): void {
  const answer = wrangler(['vectorize', 'delete-vectors', index, '--env', ENV, '--ids', ...ids]);
  if (answer.status !== 0) {
    throw new Error(
      `wrangler vectorize delete-vectors ${index} failed (exit ${String(answer.status)}): ${(
        answer.stdout + answer.stderr
      ).trim()}`
    );
  }
}

/**
 * Wait until the index's own id list satisfies `done`.
 *
 * A Vectorize mutation is asynchronous, so the index is asked, never assumed: the
 * same rule `holo migrate vectors` follows.
 */
async function waitForVectorIds(
  index: string,
  done: (ids: readonly string[]) => boolean,
  what: string,
  timeoutMs: number = VECTORS_TIMEOUT_MS
): Promise<string[]> {
  const deadline = Date.now() + timeoutMs;
  let ids: string[] = [];
  while (Date.now() < deadline) {
    ids = listVectorIds(index);
    if (done(ids)) return ids;
    await new Promise((wake) => setTimeout(wake, VECTORS_POLL_MS));
  }
  throw new Error(
    `the index ${index} never ${what} within ${String(timeoutMs)}ms (last answer: ${String(
      ids.length
    )} ids)`
  );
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
  throw new Error(
    `wrangler r2 object get ${bucket}/${key} failed (exit ${String(result.status ?? -1)}): ${text.trim()}`
  );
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
 * The sprint and the two flows this file's artifacts belong to.
 *
 * Each artifact lives at the path `human-flows.json` declares, so the gate runner
 * sees that this run observed something before it writes its own receipt.
 */
const SPRINT_ID = 'sprint-04-watch-the-move-and-know-it-worked';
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
  const path = join(REPO_ROOT, '.tmp', SPRINT_ID, 'e2e-evidence', `${flow}.json`);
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
function recordObservation(flow: string, observation: FlowObservation): void {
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
    { ...process.env },
    REHEARSE_TIMEOUT_MS
  );
  if (made.status !== 0) {
    throw new Error(
      `FLOW-MIGR01 cannot run: the fixture snapshot runner (holo migrate snapshot) did not answer (exit ${String(
        made.status
      )}): ${made.stderr.trim()}`
    );
  }
}

/** Empty the rehearsal archive with the one command that may. */
async function emptyArchive(): Promise<void> {
  const reset = await runHolo(['migrate', 'reset', '--env', ENV], { ...process.env });
  if (reset.status !== 0) {
    throw new Error(
      `FLOW-MIGR01 cannot run: holo migrate reset --env ${ENV} did not answer (exit ${String(
        reset.status
      )}): ${reset.stderr.trim()}`
    );
  }
}

/**
 * Copy the fixture onto the rehearsal archive with the real runner, then wait for
 * the rehearsal Worker to make every vector. No poll, no shortcut: the command's
 * own `missing 0, extra 0` is the only thing that ends the wait.
 */
async function rehearseFixture(runDir: string): Promise<void> {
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
    { ...process.env },
    REHEARSE_TIMEOUT_MS
  );
  if (rehearsed.status !== 0) {
    throw new Error(
      `FLOW-MIGR01 cannot run: holo migrate rehearse did not answer (exit ${String(
        rehearsed.status
      )}): ${rehearsed.stderr.trim()}`
    );
  }
  expect(rehearsed.stdout).toContain('rehearsal copied');

  const deadline = Date.now() + VECTORS_TIMEOUT_MS;
  let vectors = '';
  while (Date.now() < deadline) {
    const poll = await runHolo(['migrate', 'vectors', '--env', ENV], { ...process.env });
    vectors = `${poll.stdout}\n${poll.stderr}`;
    if (poll.status === 0 && vectors.includes('missing 0, extra 0')) return;
    await new Promise((wake) => setTimeout(wake, VECTORS_POLL_MS));
  }
  throw new Error(
    `FLOW-MIGR01 cannot run: the rehearsal archive's vectors never completed (last answer: ${vectors.trim()})`
  );
}

describe('FLOW-MIGR01-counts-side-by-side', () => {
  let runDir = '';
  let key = '';
  let stack: Stack | null = null;
  let world: FixtureWorld | null = null;

  beforeAll(async () => {
    // Never a skip: this flow needs two live services and says so.
    if (!PLATFORM_IT) {
      throw new Error(
        'FLOW-MIGR01-counts-side-by-side needs two live services (the rehearsal archive on Cloudflare, and the snapshot’s restored Postgres with the fleet embed role): run it with PLATFORM_IT=1.'
      );
    }
    runDir = mkdtempSync(join(tmpdir(), 'move-006-'));
    stack = rehearsalStack();
    await requireParitySubcommand();
    // The old system's own data model, filled by the old system's own tools, so the
    // snapshot this flow rehearses is what the old product really writes.
    const built = await buildFixtureWorld(runDir, {
      runId: `move006_flow_${String(process.pid)}`,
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
      { ...process.env }
    );
    if (issued.status !== 0)
      throw new Error(`holo clients issue did not answer: ${issued.stderr.trim()}`);
    key = secretOf(issued.stdout);
  }, 1_800_000);

  afterAll(async () => {
    if (key !== '') {
      await runHolo(['clients', 'revoke', `migrate-${String(process.pid)}`, '--env', ENV], {
        ...process.env,
      });
    }
    if (world !== null) await world.stop();
    if (runDir !== '') rmSync(runDir, { recursive: true, force: true });
  }, 300_000);

  it('FLOW-MIGR01-counts-side-by-side', async () => {
    if (stack === null) throw new Error('the rehearsal stack did not resolve');
    if (world === null) throw new Error('the fixture world did not build');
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
      const withKey = { ...process.env, HOLO_ARCHIVE_KEY: key };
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
      const empty = await runHolo(parityArgs, withKey, PARITY_TIMEOUT_MS);
      const emptyWords = `holo migrate parity exited ${String(empty.status)}; stderr:\n${empty.stderr}`;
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
      await rehearseFixture(runDir);

      // ── the rehearsed archive: every row is the same, and the move is done ───
      const rehearsed = await runHolo(parityArgs, withKey, PARITY_TIMEOUT_MS);
      const doneWords = `holo migrate parity exited ${String(
        rehearsed.status
      )}; stdout:\n${rehearsed.stdout}\nstderr:\n${rehearsed.stderr}`;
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

      const json = await runHolo([...parityArgs, '--json'], withKey, PARITY_TIMEOUT_MS);
      expect(json.status, `holo migrate parity --json stderr:\n${json.stderr}`).toBe(0);
      const document = JSON.parse(json.stdout) as {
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
      const withoutSearches = await runHolo(
        ['migrate', 'parity', '--snapshot', snapshotPath(runDir), '--env', ENV],
        withKey,
        PARITY_TIMEOUT_MS
      );
      expect(withoutSearches.status).toBe(1);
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
      expect(turned.status, `wrangler d1 execute (private) failed: ${turned.stderr.trim()}`).toBe(
        0
      );

      try {
        const privJson = await runHolo([...parityArgs, '--json'], withKey, PARITY_TIMEOUT_MS);
        expect(privJson.status, `holo migrate parity --json stderr:\n${privJson.stderr}`).toBe(1);
        const privDocument = JSON.parse(privJson.stdout) as typeof document;
        expect(privDocument.move).toBe('not done');
        expect(privDocument.share_links.matches).toBe(false);
        expect(privDocument.share_links.differences).toHaveLength(1);
        expect(privDocument.share_links.differences[0]?.document_id).toBe(shared);
        expect(privDocument.share_links.differences[0]?.change).toBe('live_state_changed');
        expect(privDocument.share_links.differences[0]?.token).toHaveLength(9);
        expect(privDocument.share_links.differences[0]?.token).toBe(preview);
        const privCounts = privDocument.counts.find((entry) => entry.type === 'documents');
        expect(privCounts).toMatchObject({ source: 200, destination: 200, same: true });

        const priv = await runHolo(parityArgs, withKey, PARITY_TIMEOUT_MS);
        const privWords = `holo migrate parity exited ${String(priv.status)}; stderr:\n${priv.stderr}`;
        expect(priv.status, privWords).toBe(1);
        expect(priv.stdout, privWords).toMatch(/^share tokens\s{2,}(\d+)\s{2,}\1\s{2,}differs/m);
        const changed = priv.stdout
          .split('\n')
          .filter((line) => line.startsWith('share link changed:'));
        expect(changed, privWords).toHaveLength(1);
        expect(changed[0], privWords).toContain(shared);
        expect(changed[0], privWords).toContain(preview);
        expect(changed[0], privWords).toContain('live on one side and private on the other');
        expect(priv.stdout, privWords).not.toContain(token);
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
        expect(
          restored.status,
          `wrangler d1 execute (restore) failed: ${restored.stderr.trim()}`
        ).toBe(0);
      }

      const back = await runHolo(parityArgs, withKey, PARITY_TIMEOUT_MS);
      expect(back.status, `holo migrate parity stderr:\n${back.stderr}`).toBe(0);
      expect(back.stdout.trimEnd().split('\n').at(-1)).toBe('move: done');
      observation.cases.restored = { exit: back.status, stdout: redact(back.stdout, [key]) };

      observation.status = 'passed';
    } catch (error) {
      observation.status = 'failed';
      observation.failure = redact(error instanceof Error ? error.message : String(error), [key]);
      throw error;
    } finally {
      observation.observed_at = new Date().toISOString();
      recordObservation(FLOW_COUNTS, observation);
    }
  }, 3_600_000);

  /**
   * The identity half of the `search vectors` row.
   *
   * `same` is `vectorCountsEqual && missing.length === 0 && extra.length === 0`
   * (counts.ts), and every other case in this file only ever LISTS the index, so
   * the identity branch had no test: a row reduced to `same: vectorCountsEqual`
   * would survive, and a rehearsal holding the right NUMBER of vectors for the
   * wrong passages would read `move: done`.
   *
   * This case makes the index hold the right count with a wrong id set — one
   * vector under an id no passage holds, one passage's vector absent — and reads
   * the row, the clause and the verdict. It restores the index in a `finally`, so
   * the lane stays repeatable.
   */
  it('FLOW-MIGR01-vector-identity-holds', async () => {
    if (stack === null) throw new Error('the rehearsal stack did not resolve');
    const runs = stack;
    const withKey = { ...process.env, HOLO_ARCHIVE_KEY: key };
    // The same file the first case writes, so this case also runs alone.
    writeFileSync(
      knownAnswersPath(runDir),
      `${JSON.stringify(fixtureSearches(), null, 2)}\n`,
      'utf8'
    );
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

    // The rehearsed archive must read `move: done` first: this case perturbs one
    // index and restores it, and a precondition it did not check would make a
    // confusing diff look like a vector bug.
    const green = await runHolo(parityArgs, withKey, PARITY_TIMEOUT_MS);
    expect(green.status, `the rehearsed archive must read move: done first: ${green.stderr}`).toBe(
      0
    );
    expect(green.stdout.trimEnd().split('\n').at(-1)).toBe('move: done');

    // One passage that really has a vector, and an id no passage can hold.
    const passageIds = d1Rows<{ id: string }>(runs.database, 'SELECT id FROM passages ORDER BY id');
    const before = listVectorIds(runs.index);
    const beforeSet = new Set(before);
    const victim = passageIds.find((row) => beforeSet.has(row.id));
    if (victim === undefined) {
      throw new Error('the rehearsal index holds no vector for any passage');
    }
    const extraId = `move006-vector-identity-${String(process.pid)}`;
    expect(beforeSet.has(extraId), `the index already holds ${extraId}`).toBe(false);

    const victimVector = getVector(runs.index, victim.id);
    expect(
      Array.isArray(victimVector.values),
      'wrangler vectorize get-vectors must return the vector values'
    ).toBe(true);
    expect(victimVector.values.length, 'the index is 1024-dimensional').toBe(1024);

    try {
      // The right NUMBER of vectors, the wrong id set: the passage's vector is
      // gone and one vector belongs to no passage.
      upsertVector(runs.index, vectorRecord(extraId, victimVector), runDir);
      deleteVectors(runs.index, [victim.id]);
      const perturbed = await waitForVectorIds(
        runs.index,
        (ids) => ids.includes(extraId) && !ids.includes(victim.id),
        `showed ${extraId} and dropped ${victim.id}`
      );
      expect(perturbed.length, 'the perturbation must keep the vector count').toBe(before.length);

      const held = await runHolo(parityArgs, withKey, PARITY_TIMEOUT_MS);
      const heldWords = `holo migrate parity exited ${String(held.status)}; stdout:\n${
        held.stdout
      }\nstderr:\n${held.stderr}`;
      expect(held.status, heldWords).toBe(1);

      const vectorRow = tableRows(held.stdout).find((row) => row.type === 'search vectors');
      expect(vectorRow, heldWords).toBeDefined();
      // Equal counts, and the row still differs: this is the identity branch.
      expect(vectorRow?.source, heldWords).toBe(vectorRow?.destination);
      expect(vectorRow?.result, heldWords).toBe(
        'differs — 1 passages have no vector, 1 vectors have no passage'
      );
      expect(held.stdout, heldWords).toContain(
        '1 passages have no vector, 1 vectors have no passage'
      );
      expect(held.stdout.trimEnd().split('\n').at(-1), heldWords).toBe(
        'move: not done — search vectors differ: 1 passages have no vector, 1 vectors have no passage'
      );
      expect(held.stdout, heldWords).not.toContain('move: done');

      const json = await runHolo([...parityArgs, '--json'], withKey, PARITY_TIMEOUT_MS);
      expect(json.status, `holo migrate parity --json stderr:\n${json.stderr}`).toBe(1);
      const document = JSON.parse(json.stdout) as {
        move: string;
        reasons: string[];
        counts: Array<{ type: string; source: number; destination: number; same: boolean }>;
        vectors: { passages: number; vectors: number; missing: number; extra: number };
      };
      expect(document.move).toBe('not done');
      expect(document.reasons).toEqual([
        'search vectors differ: 1 passages have no vector, 1 vectors have no passage',
      ]);
      const vectorCounts = document.counts.find((entry) => entry.type === 'search vectors');
      expect(vectorCounts?.source, heldWords).toBe(vectorCounts?.destination);
      expect(vectorCounts?.same, heldWords).toBe(false);
      expect(document.vectors.passages, heldWords).toBe(document.vectors.vectors);
      expect(document.vectors).toMatchObject({ missing: 1, extra: 1 });

      process.stdout.write(
        `[${FLOW_COUNTS}] vector identity: ${String(vectorCounts?.source)} passages and ${String(
          vectorCounts?.destination
        )} vectors, 1 of each unmatched — row differs, move: not done\n`
      );
    } finally {
      // Put the index back exactly as the rehearsal left it: the extra id goes and
      // the passage's own vector returns with the values it had.
      deleteVectors(runs.index, [extraId]);
      upsertVector(runs.index, vectorRecord(victim.id, victimVector), runDir);
      await waitForVectorIds(
        runs.index,
        (ids) => !ids.includes(extraId) && ids.includes(victim.id),
        `dropped ${extraId} and restored ${victim.id}`
      );
    }

    const back = await runHolo(parityArgs, withKey, PARITY_TIMEOUT_MS);
    expect(back.status, `holo migrate parity stderr:\n${back.stderr}`).toBe(0);
    expect(back.stdout.trimEnd().split('\n').at(-1)).toBe('move: done');
  }, 3_600_000);
});

describe('FLOW-MIGR01-mismatch-holds', () => {
  let runDir = '';
  let key = '';
  let stack: Stack | null = null;
  let world: FixtureWorld | null = null;

  beforeAll(async () => {
    if (!PLATFORM_IT) {
      throw new Error(
        'FLOW-MIGR01-mismatch-holds needs two live services (the rehearsal archive on Cloudflare, and the snapshot’s restored Postgres with the fleet embed role): run it with PLATFORM_IT=1.'
      );
    }
    runDir = mkdtempSync(join(tmpdir(), 'move-006-mismatch-'));
    stack = rehearsalStack();
    await requireParitySubcommand();
    const built = await buildFixtureWorld(runDir, {
      runId: `move006_mismatch_${String(process.pid)}`,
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
      { ...process.env }
    );
    if (issued.status !== 0)
      throw new Error(`holo clients issue did not answer: ${issued.stderr.trim()}`);
    key = secretOf(issued.stdout);
    writeFileSync(
      knownAnswersPath(runDir),
      `${JSON.stringify(fixtureSearches(), null, 2)}\n`,
      'utf8'
    );
    await rehearseFixture(runDir);
  }, 2_400_000);

  afterAll(async () => {
    if (key !== '') {
      await runHolo(
        ['clients', 'revoke', `migrate-mismatch-${String(process.pid)}`, '--env', ENV],
        {
          ...process.env,
        }
      );
    }
    if (world !== null) await world.stop();
    if (runDir !== '') rmSync(runDir, { recursive: true, force: true });
  }, 300_000);

  it('FLOW-MIGR01-mismatch-holds', async () => {
    if (stack === null) throw new Error('the rehearsal stack did not resolve');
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
      const withKey = { ...process.env, HOLO_ARCHIVE_KEY: key };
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

      const green = await runHolo(parityArgs, withKey, PARITY_TIMEOUT_MS);
      expect(
        green.status,
        `the rehearsed archive must read move: done first: ${green.stderr}`
      ).toBe(0);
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
      expect(deleted.status, `wrangler r2 object delete failed: ${deleted.stderr.trim()}`).toBe(0);
      expect(r2ObjectBytes(runs.bucket, k)).toBeNull();

      try {
        const held = await runHolo(parityArgs, withKey, PARITY_TIMEOUT_MS);
        const heldWords = `holo migrate parity exited ${String(held.status)}; stdout:\n${
          held.stdout
        }\nstderr:\n${held.stderr}`;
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
        const again = await runHolo(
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
          { ...process.env },
          REHEARSE_TIMEOUT_MS
        );
        const againWords = `holo migrate rehearse exited ${String(
          again.status
        )}; stdout:\n${again.stdout}\nstderr:\n${again.stderr}`;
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

      const restored = await runHolo(parityArgs, withKey, PARITY_TIMEOUT_MS);
      const restoredWords = `holo migrate parity exited ${String(
        restored.status
      )}; stdout:\n${restored.stdout}\nstderr:\n${restored.stderr}`;
      expect(restored.status, restoredWords).toBe(0);
      expect(restored.stdout, restoredWords).toMatch(/^file objects\s{2,}3\s{2,}3\s{2,}same$/m);
      expect(restored.stdout.trimEnd().split('\n').at(-1), restoredWords).toBe('move: done');
      expect(restored.stdout, restoredWords).not.toContain('differs');
      observation.cases.restored = {
        exit: restored.status,
        stdout: redact(restored.stdout, [key]),
      };

      observation.status = 'passed';
    } catch (error) {
      observation.status = 'failed';
      observation.failure = redact(error instanceof Error ? error.message : String(error), [key]);
      throw error;
    } finally {
      observation.observed_at = new Date().toISOString();
      recordObservation(FLOW_MISMATCH, observation);
    }
  }, 2_400_000);
});
