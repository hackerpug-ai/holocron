/**
 * MOVE-013 — FLOW-MIGR01-parity-searches.
 *
 * What this lane proves, against real services only:
 *
 * - An empty rehearsal archive answers `not passed — 0 of 7` (exit 1) while the
 *   header line names the rehearsal door read from
 *   `packages/archive/wrangler.jsonc` — never a literal address.
 * - Seven rows ask four questions. The same-first bar is 4 of 4 distinct
 *   questions, not 6 of 7 rows. q01 and q03 share no word with their known
 *   document, and neither query has a word-index hit anywhere. AC-2 changes
 *   q07 separately to prove a word match elsewhere does not disqualify it.
 * - A known document a real fixture document stands in for, absent from the
 *   door's first 10, reads `not found in the first 10` and `6 of 7` (exit 1).
 * - A revoked read key reads one line naming `KEY_REVOKED` and `no search was
 *   run`, prints no count and no search line, and exits 4 — a refused key is
 *   never counted as a miss.
 * - Removing both meaning-only searches invalidates the original approval
 *   (exit 2). With a matching record, the shortened file is searched and
 *   reads `none was found by meaning alone; at least 1 must` (exit 1).
 * - Missing and mismatched approval records refuse before any door call.
 *   Every approval fixture lives in a private HOME, never the operator's home.
 *
 * The new archive side is the rehearsal stack's DEPLOYED door, called through
 * the official MCP SDK client with a real read key issued and revoked by
 * `bin/holo clients`. The old side is the old system's own search code over the
 * snapshot's restored Postgres with the fleet's real `embed` role.
 *
 * Nothing here is mocked, stubbed or skipped. Every prerequisite this lane needs
 * (the snapshot runner, the rehearsal environment, its reset, its rehearsal and
 * its vector poll) belongs to another task in this sprint; when one is missing
 * the lane fails with a sentence that names it, so a red run is never mistaken
 * for a green one.
 *
 * Run (worktree root):
 *   PLATFORM_IT=1 pnpm vitest run --project integration \
 *     packages/platform/tests/integration/migrate/known-answers.test.ts \
 *     -t "FLOW-MIGR01-parity-searches"
 */
import { execFile } from 'node:child_process';
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  SEARCH_CORPUS_DOCUMENTS,
  SEARCH_CORPUS_PUBLIC_NS,
} from '../../../src/db/fixtures/search-corpus.ts';
import {
  prepareKnownAnswers,
  queryWords,
  runKnownAnswerSearches,
  sharedWordsIn,
} from '../../../src/migrate/known-answers.ts';
import { VECTORIZE_SETTLE_BUDGET_MS } from '../../../src/migrate/load/reembed.ts';
import { MIGRATE_EXIT, openSource } from '../../../src/migrate/source.ts';
import { requirePlatformIt } from '../helpers/require-platform-it.ts';
import { buildFixtureWorld, type FixtureWorld } from './harness/fixture-world.ts';

requirePlatformIt('MOVE-007 FLOW-MIGR01-parity-searches + FLOW-MIGR01 old side');

const execFileAsync = promisify(execFile);

/** This file → migrate → integration → tests → platform → repo. */
const HERE = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(HERE, '../../../../..');

/** The operator CLI, run exactly as the operator runs it. */
const HOLO = join(REPO_ROOT, 'bin/holo');

/** This candidate checkout's own CLI entry point, pinned against inheritance. */
const HOLO_ENTRY = join(REPO_ROOT, 'packages', 'platform', 'src', 'cli', 'holo.ts');

/** The archive's own wrangler config — the only place a door address is read. */
const WRANGLER_CONFIG = join(REPO_ROOT, 'packages', 'archive', 'wrangler.jsonc');

/** The environment this flow rehearses into. */
const ENV = 'rehearsal';

/** How long one `bin/holo` call may take. */
const CLI_TIMEOUT_MS = 120_000;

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
 * How long the flow's own case may take.
 *
 * The case makes one reset, one snapshot, one rehearsal, one vector wait, five
 * search runs and three short client calls. A case ceiling shorter than the sum
 * of the calls it makes kills a working flow before the product can answer, so
 * this is that sum rather than a guess.
 */
const FLOW_TIMEOUT_MS =
  RESET_TIMEOUT_MS + REHEARSE_TIMEOUT_MS * 8 + VECTORS_TIMEOUT_MS + CLI_TIMEOUT_MS * 3;

/** `e2eUuid('b', n)` — the fixture corpus's own document id for document n. */
function fixtureDocumentId(n: number): string {
  return `00000000-0000-4000-8000-${`b${n.toString(16).padStart(11, '0')}`}`;
}

/** Document 20 — the neighbor whose title and text hold none of q01's words. */
const NEIGHBOR_ID = fixtureDocumentId(20);
/** Document 18 — the document the batch-size sentence appears in. */
const BATCHING_ID = fixtureDocumentId(18);

/** Document 22 — `Diminishing returns of deep batching`, a public document. */
const DEEP_BATCHING_ID = fixtureDocumentId(22);
/** Document 40 — `Last-writer-wins registers are a trap for structured data`. */
const LAST_WRITER_WINS_ID = fixtureDocumentId(40);
/**
 * Document 11 — `Usage-based billing rollout`. AC-2 pairs `canary math` with it:
 * the door answers this document at rank 3, the query's words occur in another
 * archive document but nowhere in this one, so the row is found by meaning alone
 * while its `lexical_matches` is above zero.
 */
const USAGE_BILLING_ID = fixtureDocumentId(11);

// "frugal" is a meaningful pricing term absent from this corpus. The full
// ANDed word search must answer zero, while the real vector search still has
// to find both pricing documents. Document 18 shares the other query words.
const FIRST_MEANING_QUERY = 'frugal cost math';
const SECOND_MEANING_QUERY = 'cost math frugal';

/**
 * Seven searches over four distinct questions. Each repeated question names
 * two different real documents. The neighbor holds none of the first two
 * questions' words; document 18 does. No result is invented or seeded here.
 */
const FIXTURE_SEARCHES: readonly { readonly query: string; readonly document: string }[] = [
  { query: FIRST_MEANING_QUERY, document: NEIGHBOR_ID },
  { query: FIRST_MEANING_QUERY, document: BATCHING_ID },
  { query: SECOND_MEANING_QUERY, document: NEIGHBOR_ID },
  { query: SECOND_MEANING_QUERY, document: BATCHING_ID },
  {
    query: 'Batch size above 32 stops improving throughput on the smaller node',
    document: BATCHING_ID,
  },
  {
    query: 'Batch size above 32 stops improving throughput on the smaller node',
    document: 'Diminishing returns of deep batching',
  },
  {
    query: 'Last-writer-wins registers are a trap for structured data',
    document: 'Last-writer-wins registers are a trap for structured data',
  },
];

/** The corpus's own title for document n — the source the spelled-out lines are checked against. */
function corpusTitle(n: number): string {
  const entry = SEARCH_CORPUS_DOCUMENTS.find((candidate) => candidate.n === n);
  if (entry === undefined) throw new Error(`the corpus holds no document ${String(n)}`);
  return entry.title;
}

/**
 * The two lines that name their document by exact title, paired with the
 * document number the task's FIXTURES block gives them. Checked at run time
 * against the corpus, so a corpus change fails the flow loudly instead of
 * quietly resolving to another document.
 */
const TITLE_NAMED_LINES: readonly (readonly [number, number])[] = [
  [5, 22],
  [6, 40],
];

/** Write only this test's approval fixture, never the operator's home record. */
function writeApproval(
  home: string,
  searches: readonly { query: string; document: string }[],
  approvedIndices: readonly number[] = [0, 2]
): void {
  mkdirSync(home, { recursive: true });
  const rows = approvedIndices.map((index) => {
    const row = searches[index];
    if (row === undefined) throw new Error('the fixture is missing an approved row');
    return `q${String(index + 1).padStart(2, '0')}: ${row.query} -> ${row.document}`;
  });
  writeFileSync(
    join(home, 'known-answers-approval.txt'),
    [...rows, 'approved by owner 2026-11-12', ''].join('\n')
  );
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

/** The environment block one `--env` names, or a sentence saying what is missing. */
function environmentBlock(env: string): {
  readonly vars?: { readonly DOOR_URL?: string };
  readonly d1_databases?: readonly { readonly binding?: string }[];
} {
  const config = JSON.parse(stripJsonc(readFileSync(WRANGLER_CONFIG, 'utf8'))) as {
    readonly env?: Readonly<Record<string, { readonly vars?: { readonly DOOR_URL?: string } }>>;
  };
  const block = config.env?.[env];
  if (block === undefined) {
    throw new Error(
      `FLOW-MIGR01 cannot run: packages/archive/wrangler.jsonc declares no env.${env} — no rehearsal archive or door exists yet (LOAD-001 owns that block). No search was run.`
    );
  }
  return block;
}

/** The door address the rehearsal environment names, read from the archive's config. */
function rehearsalDoorUrl(): string {
  const block = environmentBlock(ENV);
  const url = block.vars?.DOOR_URL;
  if (url === undefined || url === '') {
    throw new Error(
      `FLOW-MIGR01 cannot run: env.${ENV} in packages/archive/wrangler.jsonc names no DOOR_URL. No search was run.`
    );
  }
  return url;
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
    const failure = error as {
      code?: unknown;
      stdout?: string;
      stderr?: string;
      signal?: string;
    };
    const status = typeof failure.code === 'number' ? failure.code : 70;
    return { status, stdout: failure.stdout ?? '', stderr: failure.stderr ?? '' };
  }
}

/**
 * Every name Wrangler or the XDG spec reads to decide where tool state lives.
 *
 * A private HOME is not enough on its own: an inherited `XDG_CONFIG_HOME` or
 * `WRANGLER_HOME` can point a child at the operator's stored Wrangler login
 * while `HOME` says otherwise. These are stripped and pinned inside the run's
 * own home, so no hosted child can read a credential outside it.
 */
const TOOL_CONFIG_VARS = [
  'XDG_CONFIG_HOME',
  'XDG_DATA_HOME',
  'XDG_CACHE_HOME',
  'WRANGLER_HOME',
  'WRANGLER_CONFIG',
  'WRANGLER_CONFIG_PATH',
] as const;

/** Pin every Wrangler/XDG location inside `home`, whatever the parent exported. */
function isolateToolConfig(env: NodeJS.ProcessEnv, home: string): void {
  for (const name of TOOL_CONFIG_VARS) delete env[name];
  env.XDG_CONFIG_HOME = join(home, '.config');
  env.XDG_DATA_HOME = join(home, '.local', 'share');
  env.XDG_CACHE_HOME = join(home, '.cache');
  env.WRANGLER_HOME = join(home, '.wrangler');
}

/**
 * The one environment every CLI child gets.
 *
 * `bin/holo:11` reads its entry point from `HOLO_CLI`, and its node_modules
 * fallback reads `HOLO_PRIMARY_ROOT`; a lane that inherited either could serve
 * another checkout. `HOLO_REPO_ROOT`, `HOLO_MIGRATIONS_DIR` and `BUN_BIN` are
 * dropped for the same reason, every inherited libpq target variable is swept,
 * HOME is always the run's private directory — never the operator's — and
 * Wrangler's config roots are pinned inside it. `HOLO_CLI` is assigned LAST, after
 * every removal, so nothing written earlier can put an inherited value back.
 */
function cliEnv(home: string, extra: NodeJS.ProcessEnv = {}): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...process.env, ...extra };
  delete env.XDG_CONFIG_HOME;
  delete env.XDG_DATA_HOME;
  delete env.XDG_CACHE_HOME;
  delete env.WRANGLER_HOME;
  delete env.WRANGLER_CONFIG;
  delete env.WRANGLER_CONFIG_PATH;
  delete env.HOLO_PRIMARY_ROOT;
  delete env.HOLO_REPO_ROOT;
  delete env.HOLO_MIGRATIONS_DIR;
  delete env.BUN_BIN;
  if (!('DATABASE_URL' in extra)) delete env.DATABASE_URL;
  if (!('DATABASE_URL_OWNER' in extra)) delete env.DATABASE_URL_OWNER;
  for (const name of Object.keys(env)) {
    if (/^PG[A-Z]/.test(name)) delete env[name];
  }
  env.HOME = home;
  env.XDG_CONFIG_HOME = join(home, '.config');
  env.XDG_DATA_HOME = join(home, '.local', 'share');
  env.XDG_CACHE_HOME = join(home, '.cache');
  env.WRANGLER_HOME = join(home, '.wrangler');
  env.HOLO_CLI = HOLO_ENTRY;
  return env;
}

/**
 * Run `body` with the same pinned environment in this process, so children the
 * harness spawns indirectly (the old system's own seed) inherit it too.
 *
 * `extra` carries the scoped Cloudflare credential a HOSTED seed needs; the
 * local refusals never pass it, so they stay offline.
 */
async function withCliEnv<T>(
  home: string,
  body: () => Promise<T>,
  extra: NodeJS.ProcessEnv = {}
): Promise<T> {
  const saved: NodeJS.ProcessEnv = { ...process.env };
  process.env.HOME = home;
  process.env.HOLO_CLI = HOLO_ENTRY;
  delete process.env.HOLO_PRIMARY_ROOT;
  delete process.env.HOLO_REPO_ROOT;
  Object.assign(process.env, extra);
  isolateToolConfig(process.env, home);
  try {
    return await body();
  } finally {
    for (const name of Object.keys(process.env)) {
      if (!(name in saved)) delete process.env[name];
    }
    Object.assign(process.env, saved);
  }
}

/**
 * The `bun` a hostile parent offers, and the marker it would leave if run.
 *
 * `bin/holo` runs `"${BUN_BIN:-bun}"`: a builder that failed to drop the override
 * would execute this script instead of this machine's Bun. The script writes the
 * marker and exits 0 — a "successful" run that never reached the candidate CLI.
 */
function hostileBun(hostileRoot: string): { readonly script: string; readonly marker: string } {
  const dir = join(hostileRoot, 'bin');
  return { script: join(dir, 'bun'), marker: join(dir, 'bun-was-invoked') };
}

/**
 * Run `body` with a poisoned parent environment, then restore every name.
 *
 * The positive controls run INSIDE this: an environment builder that forgot to
 * strip an inherited override, a migrations root, a Wrangler/XDG root or a libpq
 * target would be caught by the same values the unpinned negative control proves
 * are hostile. `PGHOST` is TEST-NET (192.0.2.1), which is never routed, so even a
 * leaked setting could not reach a database.
 */
async function withHostileParent<T>(hostileRoot: string, body: () => Promise<T>): Promise<T> {
  const saved: NodeJS.ProcessEnv = { ...process.env };
  const bun = hostileBun(hostileRoot);
  mkdirSync(dirname(bun.script), { recursive: true });
  rmSync(bun.marker, { force: true });
  writeFileSync(bun.script, `#!/bin/sh\n: > "${bun.marker}"\nexit 0\n`);
  chmodSync(bun.script, 0o755);
  process.env.HOLO_CLI = join(hostileRoot, 'packages', 'platform', 'src', 'cli', 'holo.ts');
  process.env.HOLO_PRIMARY_ROOT = hostileRoot;
  process.env.HOLO_REPO_ROOT = hostileRoot;
  process.env.HOLO_MIGRATIONS_DIR = join(hostileRoot, 'migrations');
  process.env.BUN_BIN = bun.script;
  process.env.HOME = join(hostileRoot, 'home');
  process.env.XDG_CONFIG_HOME = join(hostileRoot, 'xdg-config');
  process.env.XDG_DATA_HOME = join(hostileRoot, 'xdg-data');
  process.env.XDG_CACHE_HOME = join(hostileRoot, 'xdg-cache');
  process.env.WRANGLER_HOME = join(hostileRoot, 'wrangler-home');
  process.env.WRANGLER_CONFIG = join(hostileRoot, 'wrangler.toml');
  process.env.WRANGLER_CONFIG_PATH = join(hostileRoot, 'wrangler.toml');
  process.env.PGHOST = '192.0.2.1';
  process.env.PGPORT = '1';
  process.env.PGDATABASE = 'never-opened';
  process.env.PGUSER = 'nobody';
  process.env.PGSERVICE = 'never-opened';
  process.env.PGOPTIONS = '-c statement_timeout=1';
  try {
    return await body();
  } finally {
    for (const name of Object.keys(process.env)) {
      if (!(name in saved)) delete process.env[name];
    }
    Object.assign(process.env, saved);
  }
}

/** The one value `name` carries in the repo's ignored `.env`, or undefined. */
function dotenvValue(name: string): string | undefined {
  let text: string;
  try {
    text = readFileSync(join(REPO_ROOT, '.env'), 'utf8');
  } catch {
    return undefined;
  }
  for (const line of text.split('\n')) {
    const trimmed = line.trim();
    if (trimmed === '' || trimmed.startsWith('#')) continue;
    const pattern = new RegExp(`^(?:export\\s+)?${name}\\s*=\\s*(.*)$`);
    const match = pattern.exec(trimmed);
    if (match === null) continue;
    const raw = (match[1] ?? '').trim();
    const unquoted =
      (raw.startsWith('"') && raw.endsWith('"')) || (raw.startsWith("'") && raw.endsWith("'"))
        ? raw.slice(1, -1)
        : raw;
    return unquoted === '' ? undefined : unquoted;
  }
  return undefined;
}

/**
 * A value that carries something besides whitespace, trimmed; otherwise absent.
 *
 * An exported `CLOUDFLARE_API_TOKEN=""` (or `"   "`) is not a credential. Read
 * through this, a blank export is absent, so it can neither mask the repo
 * `.env` fallback nor slip past the named preflight refusal below.
 */
function nonBlank(value: string | undefined): string | undefined {
  if (value === undefined) return undefined;
  const trimmed = value.trim();
  return trimmed === '' ? undefined : trimmed;
}

/**
 * The scoped Cloudflare credential from one explicit environment and reader.
 *
 * Split out from the cached wrapper so a local control can prove the blank and
 * unset cases — and the `.env` fallback — without a real credential and without
 * spawning anything.
 */
function cloudflareCredentialFrom(
  env: NodeJS.ProcessEnv,
  readDotenv: (name: string) => string | undefined,
  lane: string
): NodeJS.ProcessEnv {
  const token = nonBlank(env.CLOUDFLARE_API_TOKEN) ?? nonBlank(readDotenv('CLOUDFLARE_API_TOKEN'));
  if (token === undefined) {
    const state = env.CLOUDFLARE_API_TOKEN === undefined ? 'is unset' : 'is blank';
    throw new Error(
      `${lane} cannot run: the private HOME hides wrangler’s stored login and CLOUDFLARE_API_TOKEN ${state} in this process and in the repo .env. Export a nonblank scoped Cloudflare credential for the hosted children; no remote command was spawned.`
    );
  }
  const account =
    nonBlank(env.CLOUDFLARE_ACCOUNT_ID) ?? nonBlank(readDotenv('CLOUDFLARE_ACCOUNT_ID'));
  return {
    CLOUDFLARE_API_TOKEN: token,
    ...(account === undefined ? {} : { CLOUDFLARE_ACCOUNT_ID: account }),
  };
}

/**
 * The scoped Cloudflare credential every HOSTED child is given.
 *
 * A private HOME is what keeps the operator's files out of this lane, and the
 * same isolation hides wrangler's stored OAuth login from the child. The
 * credential therefore travels in the child's environment, read from this
 * process or the repo's ignored `.env`, for the whole command budget: reset, key
 * management and the rehearsal all keep working. Nothing here copies, refreshes
 * or writes anything in the operator's HOME.
 *
 * A token that is exported but blank counts as absent, exactly like an unset
 * one. A missing or blank credential fails by name BEFORE any remote command is
 * spawned, so a hosted run never half-works on a login it cannot see.
 */
let hostedCredential: NodeJS.ProcessEnv | null = null;

function cloudflareCredential(): NodeJS.ProcessEnv {
  if (hostedCredential !== null) return hostedCredential;
  hostedCredential = cloudflareCredentialFrom(process.env, dotenvValue, 'FLOW-MIGR01');
  return hostedCredential;
}

/**
 * The one environment a HOSTED child gets: this checkout's pinned CLI, the run's
 * private HOME, and the scoped Cloudflare credential. `extra` wins last, so a
 * caller's own `HOLO_ARCHIVE_KEY` or `DATABASE_URL` still applies.
 */
function hostedEnv(home: string, extra: NodeJS.ProcessEnv = {}): NodeJS.ProcessEnv {
  return cliEnv(home, { ...cloudflareCredential(), ...extra });
}

/** One controllable clock, so a bounded poll can reach its deadline at once. */
function fakeClock(start = 0): { now: () => number; sleep: (ms: number) => Promise<void> } {
  let time = start;
  return {
    now: () => time,
    sleep: async (ms: number) => {
      time += ms;
    },
  };
}

/**
 * The exact structured line a clean vectors answer carries.
 *
 * `reembed.ts` prints `vectors: P of P passages, missing 0, extra 0` on a line of
 * its own, unformatted. The WHOLE line is matched and anchored: prose that merely
 * mentions `missing 0, extra 0` is not a verdict, and neither is a mismatched
 * passage count printed beside the right words.
 */
const VECTORS_CLEAN = /^vectors: (\d+) of \1 passages, missing 0, extra 0$/m;
/** The destination-only provenance line a clean answer must also carry (`<D> >= 1`, matching counts). */
const VECTORS_MADE_BY_CLEAN =
  /^made by: cf-bge-large-en-v1\.5 \(Workers AI\) — ([1-9]\d{0,2}(?:,\d{3})*) of \1 documents embedded in that space, none in any other$/m;
/** Legacy local-fleet output must never appear in a clean destination-only vectors report. */
const VECTORS_LOCAL_FLEET = /local-fleet/i;

/** The summary line one complete successful answer carries. */
const VECTORS_SUCCESS_SUMMARY = 'vectors: 13 of 13 passages, missing 0, extra 0';
/** The destination provenance line a complete successful answer must also carry. */
const VECTORS_SUCCESS_MADE_BY =
  'made by: cf-bge-large-en-v1.5 (Workers AI) — 4 of 4 documents embedded in that space, none in any other';

/**
 * The ONE complete successful response every vector-poll control starts from.
 *
 * It carries the whole summary line and the destination `made by:` line, so a
 * control can change exactly one thing: the process status for the nonzero-exit
 * case, or the vector summary line for the mismatch and misleading-prose cases.
 */
const VECTORS_SUCCESS: HoloRun = {
  status: MIGRATE_EXIT.ok,
  stdout: `${VECTORS_SUCCESS_SUMMARY}\n${VECTORS_SUCCESS_MADE_BY}`,
  stderr: '',
};

/** A copy of the complete success with only its vector summary line replaced. */
function vectorsWithSummary(summary: string): HoloRun {
  return {
    ...VECTORS_SUCCESS,
    stdout: `${summary}\n${VECTORS_SUCCESS_MADE_BY}`,
  };
}

/**
 * How long one `holo migrate vectors` call may take.
 *
 * The command's own settle wait is `VECTORIZE_SETTLE_BUDGET_MS` (300 s): an index
 * written moments ago answers a stale listing for minutes, and the CLI keeps
 * reading until its counters and its listing agree. A per-call ceiling shorter
 * than that budget kills a healthy settle and reads as a terminal failure, so
 * every call gets the settle budget plus room for its own wrangler calls.
 */
const VECTORS_CALL_TIMEOUT_MS = VECTORIZE_SETTLE_BUDGET_MS + 120_000;

/** True only for a clean destination-only vectors report at exit 0. */
function isCleanVectors(run: HoloRun): boolean {
  return (
    run.status === MIGRATE_EXIT.ok &&
    VECTORS_CLEAN.test(run.stdout) &&
    VECTORS_MADE_BY_CLEAN.test(run.stdout) &&
    !VECTORS_LOCAL_FLEET.test(run.stdout)
  );
}

/**
 * Poll the vectors check until one poll both exits 0 and carries the whole clean
 * summary line.
 *
 * Matching text from a nonzero exit never advances: only a clean process can say
 * the index is complete. Exit 0 with a different count is still settling, so the
 * poll asks again; a refusal or an unreadable index (2 or 4) is terminal because
 * asking again would repeat it. Each call gets the remaining budget, never less
 * than the CLI's own settle window while the budget can afford one, and an answer
 * that arrives after the deadline is refused however clean it reads. A spent
 * deadline throws with the last poll's scrubbed exit and streams — a green lane
 * can never stand on a line a failed, or late, run printed.
 */
async function pollCleanVectors(options: {
  readonly run: (timeoutMs: number) => Promise<HoloRun>;
  readonly deadlineMs: number;
  readonly pollMs: number;
  readonly scrub?: (text: string) => string;
  readonly now?: () => number;
  readonly sleep?: (ms: number) => Promise<void>;
}): Promise<string> {
  const now = options.now ?? (() => Date.now());
  const sleep =
    options.sleep ?? ((ms: number) => new Promise<void>((wake) => setTimeout(wake, ms)));
  const scrub = options.scrub ?? ((text: string) => text);
  const deadline = now() + options.deadlineMs;
  const describe = (run: HoloRun): string =>
    `exit ${String(run.status)}; stdout:\n${scrub(run.stdout)}\nstderr:\n${scrub(run.stderr)}`;

  let last: HoloRun | null = null;
  let polls = 0;
  while (now() < deadline) {
    const remaining = deadline - now();
    // The child's own ceiling: never more than the budget has left, and never a
    // slice smaller than its settle window while the budget could afford one.
    const callTimeout = Math.min(remaining, VECTORS_CALL_TIMEOUT_MS);
    last = await options.run(callTimeout);
    polls += 1;
    const finishedAt = now();
    if (finishedAt > deadline) {
      throw new Error(
        `the vectors check answered ${String(finishedAt - deadline)} ms after its ${String(
          options.deadlineMs
        )} ms deadline — a late answer is not evidence about this run (poll ${String(polls)}) ${describe(last)}`
      );
    }
    if (isCleanVectors(last)) {
      return `${last.stdout}\n${last.stderr}`;
    }
    if (last.status !== MIGRATE_EXIT.ok && last.status !== MIGRATE_EXIT.notDone) {
      throw new Error(
        `the vectors check stopped at a terminal failure (poll ${String(polls)}): ${describe(last)}`
      );
    }
    await sleep(options.pollMs);
  }

  if (last === null) {
    throw new Error(
      `the vectors check was never polled: its ${String(options.deadlineMs)} ms deadline had already passed`
    );
  }
  throw new Error(
    `the vectors check never answered \`vectors: P of Q passages, missing 0, extra 0\` at exit 0 before its deadline; the last poll (of ${String(
      polls
    )}) ${describe(last)}`
  );
}

/** The secret `holo clients issue` prints, and nothing else, from its stdout. */
function secretOf(stdout: string): string {
  const match = /^secret: (.+)$/m.exec(stdout);
  const secret = match?.[1]?.trim() ?? '';
  if (secret === '') throw new Error(`holo clients issue printed no secret:\n${stdout}`);
  return secret;
}

/**
 * A captured stream with every live key removed.
 *
 * No key reaches the artifact or a failure sentence: the run's own key and the
 * revoked key are both blanked, so evidence can be read and shared safely.
 */
function redact(text: string, secrets: readonly string[]): string {
  let out = text;
  for (const secret of secrets) {
    if (secret !== '') out = out.split(secret).join('<the archive key>');
  }
  return out;
}

/** The snapshot directory the real runner made for this run. */
function snapshotPath(runDir: string): string {
  return join(runDir, 'snap');
}

/** The known-answer file this run writes. */
function knownAnswersPath(runDir: string): string {
  return join(runDir, 'known-answers.json');
}

const FLOW = 'FLOW-MIGR01-parity-searches';

/** Path declared by .spec/outcomes/oc-move-known-worked/human-flows.json. */
const ARTIFACT = join('.tmp', 'oc-move-known-worked', 'e2e-evidence', `${FLOW}.json`);

/** What the flow observed, in the shape the artifact holds. */
type FlowObservation = {
  flow: string;
  observed_at: string;
  status: 'running' | 'passed' | 'failed';
  door: string;
  old_system: string;
  cases: Record<string, unknown>;
  failure?: string;
};

/**
 * Write the declared artifact: what this run saw, and when.
 *
 * No key ever reaches this file — every captured stream is redacted first — and a
 * refused key is recorded by its code, never by its secret.
 */
function writeArtifact(observation: FlowObservation): void {
  const path = join(REPO_ROOT, ARTIFACT);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, `${JSON.stringify(observation, null, 2)}\n`, 'utf8');
}

/** The migrate subcommand names this tree registers, read from the group's own usage. */
async function registeredSubcommands(home: string): Promise<readonly string[]> {
  const group = await runHolo(['migrate'], cliEnv(home));
  const names: string[] = [];
  for (const line of group.stderr.split('\n')) {
    const match = /^ {2}([a-z][a-z-]*) — /.exec(line);
    if (match?.[1] !== undefined) names.push(match[1]);
  }
  return names;
}

/**
 * Fail closed when a prerequisite another task owns is missing from this tree.
 *
 * `holo migrate vectors` (LOAD-005) is what says every passage on the rehearsal
 * archive has its vector; the rehearsed half of this flow cannot be judged
 * without it, so the lane stops with a sentence naming the task instead of
 * polling a command that does not exist and calling the result a product
 * failure.
 */
async function requireVectorsCheck(home: string): Promise<void> {
  const names = await registeredSubcommands(home);
  if (names.includes('vectors')) return;
  throw new Error(
    `FLOW-MIGR01 cannot run: the migrate group registers no 'vectors' subcommand (it has: ${
      names.join(', ') || '(none)'
    }). LOAD-005's 'holo migrate vectors --env rehearsal' is what says the rehearsal archive's vectors are all made, so the rehearsed archive cannot be judged and no search was compared.`
  );
}

/**
 * The seven searches, named q01…q07 by file order. Title-named documents are
 * checked against the committed corpus before the file is written.
 */
function fixtureSearches(): Array<{ query: string; document: string }> {
  for (const [index, n] of TITLE_NAMED_LINES) {
    const line = FIXTURE_SEARCHES[index];
    if (line === undefined) {
      throw new Error(`FLOW-MIGR01's fixture file has no q0${String(index + 1)}`);
    }
    const title = corpusTitle(n);
    if (line.document !== title) {
      throw new Error(
        `FLOW-MIGR01's q0${String(index + 1)} names "${line.document}", but the corpus's document ${String(n)} is titled "${title}"`
      );
    }
    if (!(SEARCH_CORPUS_PUBLIC_NS as readonly number[]).includes(n)) {
      throw new Error(
        `FLOW-MIGR01's q0${String(index + 1)} expects document ${String(n)} to be public, and it is not`
      );
    }
  }
  return FIXTURE_SEARCHES.map((line) => ({ query: line.query, document: line.document }));
}

/** Every `qNN` line the report printed. */
function searchLines(stdout: string): string[] {
  return stdout
    .split('\n')
    .filter((line) => /^q\d\d\s/.test(line))
    .map((line) => line.trimEnd());
}

describe('FLOW-MIGR01-parity-searches approval boundary', () => {
  let runDir = '';

  beforeAll(() => {
    runDir = mkdtempSync(join(tmpdir(), 'move-013-approval-'));
    writeFileSync(knownAnswersPath(runDir), JSON.stringify(fixtureSearches()), 'utf8');
  });

  afterAll(() => {
    if (runDir !== '') rmSync(runDir, { recursive: true, force: true });
  });

  it('requires a named candidates file before drafting or opening a store', async () => {
    const result = await runHolo(
      [
        'migrate',
        'search-rows',
        '--draft',
        '--snapshot',
        snapshotPath(runDir),
        '--searches',
        knownAnswersPath(runDir),
      ],
      cliEnv(runDir)
    );
    expect(result.status).toBe(MIGRATE_EXIT.refused);
    expect(result.stderr).toContain('--draft requires --candidates <file>');
    expect(result.stderr).not.toContain('unknown subcommand');
    expect(result.stdout).toBe('');
    expect(existsSync(snapshotPath(runDir))).toBe(false);
  });

  it('refuses a missing approval through the real CLI before opening any store', async () => {
    // HOME belongs to this test. No approval file is created, and the owner's
    // home file is never changed. Even an absent snapshot must remain unopened.
    const result = await runHolo(
      [
        'migrate',
        'searches',
        '--snapshot',
        snapshotPath(runDir),
        '--env',
        ENV,
        '--searches',
        knownAnswersPath(runDir),
        '--json',
      ],
      cliEnv(runDir)
    );
    expect(result.status).toBe(MIGRATE_EXIT.refused);
    expect(result.stderr).toContain('approval record missing: ~/known-answers-approval.txt');
    expect(result.stderr).toContain(
      "the owner's approval of the meaning-alone rows is not on record"
    );
    expect(result.stderr).toContain('no search was run');
    expect(result.stdout).toBe('');
    expect(existsSync(snapshotPath(runDir))).toBe(false);
    expect(existsSync(join(runDir, 'known-answers-approval.txt'))).toBe(false);
  });

  it('also gates direct callers before reading the door configuration or opening a store', async () => {
    const approvalPath = join(runDir, 'absent-approval.txt');
    await expect(
      runKnownAnswerSearches({
        snapshot: snapshotPath(runDir),
        env: 'not-a-configured-archive',
        searches: fixtureSearches(),
        approvalPath,
      })
    ).rejects.toMatchObject({
      exitCode: MIGRATE_EXIT.refused,
      message: expect.stringContaining(`approval record missing: ${approvalPath}`),
    });
    expect(existsSync(snapshotPath(runDir))).toBe(false);
  });

  it('refuses a mismatched recorded row before opening any store', async () => {
    const home = join(runDir, 'mismatched');
    mkdirSync(home);
    writeFileSync(
      join(home, 'known-answers-approval.txt'),
      'q99: not in this file -> no such document\napproved by owner 2026-11-12\n'
    );
    const result = await runHolo(
      [
        'migrate',
        'searches',
        '--snapshot',
        snapshotPath(runDir),
        '--env',
        ENV,
        '--searches',
        knownAnswersPath(runDir),
      ],
      cliEnv(home, { HOLO_ARCHIVE_KEY: '' })
    );
    expect(result.status).toBe(MIGRATE_EXIT.refused);
    expect(result.stderr).toContain('approval record does not match the searches file');
    expect(result.stderr).toContain('q99');
    expect(result.stderr).toContain('no search was run');
    expect(result.stdout).toBe('');
    expect(existsSync(snapshotPath(runDir))).toBe(false);
  });

  it.each([
    'query',
    'document',
    'owner',
    'date',
  ] as const)('refuses a changed approval %s before opening any store', async (field) => {
    const searches = fixtureSearches();
    const home = join(runDir, `changed-${field}`);
    writeApproval(home, searches);
    const path = join(home, 'known-answers-approval.txt');
    const row = searches[0];
    if (row === undefined) throw new Error('the fixture has no q01');
    const record = readFileSync(path, 'utf8');
    const changed =
      field === 'query'
        ? record.replace(row.query, `${row.query} changed`)
        : field === 'document'
          ? record.replace(row.document, 'changed-document')
          : field === 'owner'
            ? record.replace('approved by owner', 'approved by ')
            : record.replace('2026-11-12', '2026-02-30');
    writeFileSync(path, changed);
    const result = await runHolo(
      [
        'migrate',
        'searches',
        '--snapshot',
        snapshotPath(runDir),
        '--env',
        ENV,
        '--searches',
        knownAnswersPath(runDir),
      ],
      cliEnv(home, { HOLO_ARCHIVE_KEY: '' })
    );
    expect(result.status).toBe(MIGRATE_EXIT.refused);
    expect(result.stderr).toContain('approval record does not match the searches file');
    expect(result.stdout).toBe('');
    expect(existsSync(snapshotPath(runDir))).toBe(false);
  });
});

describe('FLOW-MIGR01-parity-searches', () => {
  let runDir = '';
  /** The run's private HOME: every child gets this, never the operator's. */
  let runHome = '';
  let key = '';
  let revokedKey = '';
  let door = '';
  let world: FixtureWorld | null = null;

  beforeAll(async () => {
    runDir = mkdtempSync(join(tmpdir(), 'move-007-'));
    runHome = join(runDir, 'home');
    mkdirSync(runHome, { recursive: true });
    door = rehearsalDoorUrl();
    // The old system's own data model, filled by the old system's own tools. It is
    // the source the real snapshot runner copies, so the fixture the flow rehearses
    // is the commit corpus as the old product writes it — never a hand-built one.
    // The seed's children inherit the pinned CLI, this run's HOME and the same
    // scoped credential every hosted child gets.
    world = await withCliEnv(
      runHome,
      () =>
        buildFixtureWorld(runDir, {
          runId: `move007_flow_${String(process.pid)}`,
          env: hostedEnv(runHome),
        }),
      cloudflareCredential()
    );
  }, 1_200_000);

  afterAll(async () => {
    if (key !== '') {
      await runHolo(
        ['clients', 'revoke', `migrate-${String(process.pid)}`, '--env', ENV],
        hostedEnv(runHome)
      );
    }
    if (revokedKey !== '') {
      await runHolo(
        ['clients', 'revoke', `migrate-revoked-${String(process.pid)}`, '--env', ENV],
        hostedEnv(runHome)
      );
    }
    const fixture = world;
    if (fixture !== null) {
      await withCliEnv(runHome, () => fixture.stop(), cloudflareCredential());
    }
    if (runDir !== '') rmSync(runDir, { recursive: true, force: true });
  }, 300_000);

  it('FLOW-MIGR01-parity-searches', { timeout: FLOW_TIMEOUT_MS }, async () => {
    const observation: FlowObservation = {
      flow: FLOW,
      observed_at: new Date().toISOString(),
      status: 'running',
      door,
      old_system: snapshotPath(runDir),
      cases: {},
    };

    try {
      if (world === null) throw new Error('the fixture world did not build');
      const searches = fixtureSearches();
      writeFileSync(knownAnswersPath(runDir), `${JSON.stringify(searches, null, 2)}\n`, 'utf8');

      // The missing-record case uses its own HOME and precedes any reset.
      // The separate matching fixture below supplies no operator approval.
      const missingHome = join(runDir, 'missing-home');
      mkdirSync(missingHome);
      {
        const approvalPreflight = await runHolo(
          [
            'migrate',
            'searches',
            '--snapshot',
            snapshotPath(runDir),
            '--env',
            ENV,
            '--searches',
            knownAnswersPath(runDir),
          ],
          cliEnv(missingHome),
          REHEARSE_TIMEOUT_MS
        );
        observation.cases.approval_preflight = {
          exit: approvalPreflight.status,
          stdout: redact(approvalPreflight.stdout, [process.env.HOLO_ARCHIVE_KEY ?? '']),
          stderr: redact(approvalPreflight.stderr, [process.env.HOLO_ARCHIVE_KEY ?? '']),
        };
        expect(approvalPreflight.status).toBe(MIGRATE_EXIT.refused);
        expect(approvalPreflight.stdout).toBe('');
        expect(approvalPreflight.stderr).toContain(
          'approval record missing: ~/known-answers-approval.txt'
        );
        expect(approvalPreflight.stderr).toContain(
          "the owner's approval of the meaning-alone rows is not on record"
        );
        expect(existsSync(snapshotPath(runDir))).toBe(false);
      }

      const approvedHome = join(runDir, 'approved-home');
      writeApproval(approvedHome, searches);

      // ── the fixture snapshot, made by the real runner ──────────────────────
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
        hostedEnv(runHome),
        REHEARSE_TIMEOUT_MS
      );
      if (made.status !== 0) {
        throw new Error(
          `FLOW-MIGR01 cannot run: the fixture snapshot runner (holo migrate snapshot) did not answer (exit ${String(made.status)}): ${made.stderr.trim()} No search was run.`
        );
      }

      // Use this flow's restored snapshot for both drafts. The successful draft
      // proves the candidates qualify even though approval is not on record.
      const draftFile = join(runDir, 'draft-searches.json');
      const candidatesFile = join(runDir, 'draft-candidates.json');
      const candidates = [
        'frugal tariff math',
        'cost per token across providers',
        'token cost across providers',
        'cost across providers per token',
        FIRST_MEANING_QUERY,
        'tariff math providers',
      ].map((query) => ({ query, document: NEIGHBOR_ID }));
      writeFileSync(candidatesFile, JSON.stringify(candidates));
      const draftArgs = [
        'migrate',
        'search-rows',
        '--draft',
        '--candidates',
        candidatesFile,
        '--snapshot',
        snapshotPath(runDir),
        '--searches',
        draftFile,
      ];
      const draftEnv = cliEnv(missingHome);
      const existing = { query: corpusTitle(22), document: DEEP_BATCHING_ID };
      writeFileSync(draftFile, JSON.stringify([existing]));
      const validDraft = await runHolo(draftArgs, draftEnv);
      expect(validDraft.status, validDraft.stderr).toBe(MIGRATE_EXIT.ok);
      expect(validDraft.stdout).toContain('meaning-alone rows: 2 of 3 (q02, q03)');
      expect(JSON.parse(readFileSync(draftFile, 'utf8'))).toHaveLength(3);

      const missingDocument = 'No Such Fixture Document';
      const invalid = [{ ...existing, document: missingDocument }];
      writeFileSync(draftFile, `${JSON.stringify(invalid, null, 2)}\r\n`);
      const originalBytes = readFileSync(draftFile);
      const invalidDraft = await runHolo(draftArgs, draftEnv);
      const unchanged = readFileSync(draftFile).equals(originalBytes);
      observation.cases.draft_missing_document = {
        exit: invalidDraft.status,
        stderr: redact(invalidDraft.stderr, [process.env.HOLO_ARCHIVE_KEY ?? '']),
        input_unchanged: unchanged,
      };
      expect(invalidDraft.status, invalidDraft.stderr).toBe(MIGRATE_EXIT.refused);
      expect(invalidDraft.stderr).toContain(`q01 names document ${missingDocument}`);
      expect(unchanged, 'a refused draft must preserve every input byte').toBe(true);

      // ── an empty rehearsal archive and a real read key ────────────────────
      const reset = await runHolo(
        ['migrate', 'reset', '--env', ENV],
        hostedEnv(runHome),
        RESET_TIMEOUT_MS
      );
      if (reset.status !== 0) {
        throw new Error(
          `FLOW-MIGR01 cannot run: holo migrate reset --env ${ENV} did not answer (exit ${String(reset.status)}): ${reset.stderr.trim()}`
        );
      }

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
        hostedEnv(runHome)
      );
      if (issued.status !== 0) {
        throw new Error(`holo clients issue did not answer: ${issued.stderr.trim()}`);
      }
      key = secretOf(issued.stdout);

      const searchesArgs = [
        'migrate',
        'searches',
        '--snapshot',
        snapshotPath(runDir),
        '--env',
        ENV,
        '--searches',
        knownAnswersPath(runDir),
      ];
      const withKey = hostedEnv(approvedHome, { HOLO_ARCHIVE_KEY: key });

      // ── TC-1: the empty archive finds nothing ────────────────────────────
      const empty = await runHolo(searchesArgs, withKey, REHEARSE_TIMEOUT_MS);
      const emptyWords = `holo migrate searches exited ${String(empty.status)}; stderr:\n${empty.stderr}`;
      expect(empty.status, emptyWords).toBe(MIGRATE_EXIT.notDone);
      expect(empty.stdout, emptyWords).toContain(`door: ${door}`);
      expect(empty.stdout, emptyWords).toContain(
        'known-answer searches: not passed — 0 of 7 found their document on the new archive'
      );
      for (const line of searchLines(empty.stdout)) {
        expect(line, emptyWords).toContain('not found in the first 10');
      }
      expect(searchLines(empty.stdout), emptyWords).toHaveLength(7);
      observation.cases.empty_archive = {
        exit: empty.status,
        stdout: redact(empty.stdout, [key]),
      };

      // The rehearsed half cannot be judged until LOAD-005's vectors check is in
      // this tree: fail closed here, naming it, rather than rehearsing and then
      // polling a subcommand that does not exist.
      await requireVectorsCheck(runHome);

      // ── the real runner copies the fixture, then its vectors arrive ───────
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
        hostedEnv(runHome),
        REHEARSE_TIMEOUT_MS
      );
      expect(rehearsed.status).toBe(0);
      expect(rehearsed.stdout).toContain('rehearsal copied');

      const vectors = await pollCleanVectors({
        deadlineMs: VECTORS_TIMEOUT_MS,
        pollMs: VECTORS_POLL_MS,
        scrub: (text) => redact(text, [key, process.env.HOLO_ARCHIVE_KEY ?? '']),
        // Destination-only: `cliEnv` scrubs DATABASE_URL, DATABASE_URL_OWNER and PG*
        // so `holo migrate vectors` reads only Cloudflare D1 and Vectorize.
        run: (timeoutMs) =>
          runHolo(['migrate', 'vectors', '--env', ENV], hostedEnv(runHome), timeoutMs),
      });
      expect(vectors).toContain('missing 0, extra 0');
      observation.cases.vectors = { output: redact(vectors, [key]) };

      // ── TC-2: the rehearsed archive finds all seven ──────────────────────
      const loaded = await runHolo(searchesArgs, withKey, REHEARSE_TIMEOUT_MS);
      observation.cases.rehearsed = {
        exit: loaded.status,
        stdout: redact(loaded.stdout, [key]),
        stderr: redact(loaded.stderr, [key]),
      };
      expect(loaded.status, loaded.stderr || loaded.stdout).toBe(MIGRATE_EXIT.ok);
      expect(loaded.stdout).toContain(
        "known-answer searches: passed — 7 of 7 found their document on the new archive, 4 of 4 distinct questions have the old system's top document, 2 found by meaning alone (q01, q03)"
      );
      const lines = searchLines(loaded.stdout);
      expect(lines).toHaveLength(7);
      expect(lines[0]).toContain('found by meaning alone');
      expect(lines[2]).toContain('found by meaning alone');
      expect(lines[0]).toMatch(/q01\s+found at \d+ of 10/);
      expect(lines[1]).toContain('found at');
      expect(
        lines.filter((line) => line.includes('same top document as the old system')).length
      ).toBeGreaterThanOrEqual(4);

      const json = await runHolo([...searchesArgs, '--json'], withKey, REHEARSE_TIMEOUT_MS);
      expect(json.status).toBe(MIGRATE_EXIT.ok);
      const document = JSON.parse(json.stdout) as {
        door: string;
        old_system: string;
        passed: boolean;
        found: number;
        same_top: number;
        distinct_questions: number;
        same_top_distinct: number;
        same_top_bar: number;
        meaning_alone: number;
        reasons: string[];
        searches: Array<{
          id: string;
          query: string;
          document_id: string;
          document_title: string;
          found_at: number | null;
          new_top: string | null;
          old_top: string | null;
          same_top: boolean;
          lexical_matches: number;
          meaning_alone: boolean;
        }>;
      };
      expect(document.door).toBe(door);
      expect(document.old_system).toContain(snapshotPath(runDir));
      expect(document.passed).toBe(true);
      expect(document.found).toBe(7);
      expect(document.same_top).toBe(7);
      expect(document.distinct_questions).toBe(4);
      expect(document.same_top_distinct).toBe(4);
      expect(document.same_top_bar).toBe(4);
      expect(document.meaning_alone).toBe(2);
      // Every row keeps its original per-search keys and file-order id.
      expect(
        document.searches.map((search) => [search.id, search.query, search.document_id])
      ).toEqual([
        ['q01', FIRST_MEANING_QUERY, NEIGHBOR_ID],
        ['q02', FIRST_MEANING_QUERY, BATCHING_ID],
        ['q03', SECOND_MEANING_QUERY, NEIGHBOR_ID],
        ['q04', SECOND_MEANING_QUERY, BATCHING_ID],
        ['q05', 'Batch size above 32 stops improving throughput on the smaller node', BATCHING_ID],
        [
          'q06',
          'Batch size above 32 stops improving throughput on the smaller node',
          DEEP_BATCHING_ID,
        ],
        ['q07', 'Last-writer-wins registers are a trap for structured data', LAST_WRITER_WINS_ID],
      ]);

      // FIX-RH-03: each printed line names the leader the JSON row recorded, and
      // the title it prints is the fixture's own title for that id. The snapshot's
      // documents table is the authority — it is what the runner copied — so a
      // line that named another document, or that borrowed the requested
      // document's title, cannot pass. Two ids are not proof of two titles (the
      // corpus carries one title on more than one document), so the requested
      // document's title is only required absent when the fixture titles actually
      // differ. The fixture requires all seven rows to agree, so the divergence
      // branch is exercised by the unit lane's row mapping control instead of
      // being pretended reachable here.
      const titleById = new Map<string, string>();
      {
        const titled = await openSource(snapshotPath(runDir));
        try {
          const rows = await titled.query<{ id: string; title: string }>(
            "select id::text as id, coalesce(title, '') as title from public.documents"
          );
          for (const row of rows) titleById.set(row.id, row.title);
        } finally {
          await titled.close();
        }
      }
      const authoritativeTitle = (documentId: string | null): string => {
        const title = documentId === null ? undefined : titleById.get(documentId);
        if (title === undefined) {
          throw new Error(`the fixture snapshot holds no title for leader ${String(documentId)}`);
        }
        return title;
      };

      const leaderWords = loaded.stderr || loaded.stdout;
      for (const [index, search] of document.searches.entries()) {
        const line = lines[index] ?? '';
        expect(search.new_top, leaderWords).not.toBeNull();
        const leaderTitle = authoritativeTitle(search.new_top);
        expect(search.same_top, `${search.id} must share the old system's leader`).toBe(true);
        const agreement = /same top document as the old system: "([^"]+)"/.exec(line);
        expect(agreement, leaderWords).not.toBeNull();
        expect(agreement?.[1], leaderWords).toBe(leaderTitle);
        if (search.document_id !== search.new_top) {
          // Only a target title that really differs can prove the line did not
          // borrow it. When the fixture carries the same title on both documents,
          // the agreement is correct and must not be failed by its wording.
          const targetTitle = authoritativeTitle(search.document_id);
          if (targetTitle !== leaderTitle) {
            expect(agreement?.[1], leaderWords).not.toBe(targetTitle);
            expect(line, leaderWords).not.toContain(`new archive: "${targetTitle}"`);
          }
        }
      }

      const q01 = document.searches[0];
      expect(q01?.id).toBe('q01');
      expect(q01?.document_id).toBe(NEIGHBOR_ID);
      expect(q01?.meaning_alone).toBe(true);
      // AC-1's baseline proves the word half contributed nothing. AC-2 below
      // separately exercises a word match elsewhere in the archive.
      expect(q01?.lexical_matches).toBe(0);
      expect(document.searches[2]?.meaning_alone).toBe(true);
      expect(document.searches[2]?.lexical_matches).toBe(0);
      expect(q01?.found_at).not.toBeNull();
      const q02 = document.searches[1];
      expect(q02?.document_id).toBe(BATCHING_ID);
      expect(document.searches.slice(2).some((search) => search.lexical_matches >= 1)).toBe(true);
      expect(document.reasons).toEqual([]);
      observation.cases.rehearsed = {
        exit: loaded.status,
        stdout: redact(loaded.stdout, [key]),
        json: document,
      };

      // TC-6 also holds on the populated archive with a valid read key. A
      // matching first row cannot stand in for the omitted second approval.
      const incompleteHome = join(runDir, 'incomplete-home');
      writeApproval(incompleteHome, searches);
      const incompletePath = join(incompleteHome, 'known-answers-approval.txt');
      writeFileSync(
        incompletePath,
        readFileSync(incompletePath, 'utf8')
          .split('\n')
          .filter((line) => !line.startsWith('q03: '))
          .join('\n')
      );
      for (const [name, home, message] of [
        ['missing', missingHome, "the owner's approval of the meaning-alone rows is not on record"],
        ['incomplete', incompleteHome, 'approval record does not match the searches file'],
      ] as const) {
        const refusal = await runHolo(
          searchesArgs,
          hostedEnv(home, { HOLO_ARCHIVE_KEY: key }),
          REHEARSE_TIMEOUT_MS
        );
        expect(refusal.status, refusal.stderr).toBe(MIGRATE_EXIT.refused);
        expect(refusal.stderr).toContain(message);
        expect(refusal.stderr).toContain('no search was run');
        expect(refusal.stdout).toBe('');
        observation.cases[`${name}_approval_rehearsed`] = {
          exit: refusal.status,
          stdout: redact(refusal.stdout, [key]),
          stderr: redact(refusal.stderr, [key]),
        };
      }

      // ── TC-3: a real fixture document outside the first 10 ───────────────
      const oldSide = await openSource(snapshotPath(runDir));
      let outsideThePage: string;
      try {
        const rows = await oldSide.query<{ id: string; title: string; content: string }>(
          "select id::text as id, coalesce(title, '') as title, coalesce(content, '') as content from public.documents order by id asc"
        );
        const { client, close } = await openTestDoor(door, key);
        let pageIds: readonly string[];
        try {
          const result = await client.callTool({
            name: 'hybrid_search',
            arguments: { query: searches[5]?.query, scope: 'documents', limit: 10 },
          });
          pageIds = rowsOfDocumentId(result.structuredContent);
        } finally {
          await close();
        }
        // Keep this a missed-document control, not an unapproved-meaning-row
        // control: choose a real document sharing words with the same query.
        const words = queryWords(searches[5]?.query ?? '');
        const candidate = rows.find(
          (row) =>
            !pageIds.includes(row.id) &&
            row.id !== BATCHING_ID &&
            row.id !== NEIGHBOR_ID &&
            sharedWordsIn(words, row.title, row.content).length > 0
        );
        if (candidate === undefined) {
          throw new Error("the archive holds no word-sharing document outside q06's first 10");
        }
        outsideThePage = candidate.id;
      } finally {
        await oldSide.close();
      }

      const movedSearches = fixtureSearches();
      movedSearches[5] = { query: searches[5]?.query ?? '', document: outsideThePage };
      writeFileSync(
        knownAnswersPath(runDir),
        `${JSON.stringify(movedSearches, null, 2)}\n`,
        'utf8'
      );

      const moved = await runHolo(searchesArgs, withKey, REHEARSE_TIMEOUT_MS);
      const movedLines = searchLines(moved.stdout);
      expect(movedLines[5]).toContain('not found in the first 10');
      expect(moved.stdout).toContain(
        'known-answer searches: not passed — 6 of 7 found their document on the new archive (q06 did not)'
      );
      expect(moved.status).toBe(MIGRATE_EXIT.notDone);
      observation.cases.judged_by_id = {
        outside_the_page: outsideThePage,
        exit: moved.status,
        stdout: redact(moved.stdout, [key]),
      };

      // ── TC-4: a revoked key is "could not check", never misses ───────────
      const revokedName = `migrate-revoked-${String(process.pid)}`;
      const revokedIssue = await runHolo(
        ['clients', 'issue', revokedName, '--scopes', 'archive:read', '--env', ENV],
        hostedEnv(runHome)
      );
      expect(revokedIssue.status).toBe(0);
      revokedKey = secretOf(revokedIssue.stdout);
      const revoked = await runHolo(
        ['clients', 'revoke', revokedName, '--env', ENV],
        hostedEnv(runHome)
      );
      expect(revoked.status).toBe(0);

      writeFileSync(knownAnswersPath(runDir), `${JSON.stringify(searches, null, 2)}\n`, 'utf8');
      const refused = await runHolo(
        searchesArgs,
        hostedEnv(approvedHome, { HOLO_ARCHIVE_KEY: revokedKey }),
        REHEARSE_TIMEOUT_MS
      );
      expect(refused.status).toBe(MIGRATE_EXIT.couldNotCheck);
      expect(refused.stderr).toContain('KEY_REVOKED');
      expect(refused.stderr).toContain('no search was run');
      expect(refused.stderr).not.toContain('found their document');
      expect(refused.stdout).not.toContain('q01');
      expect(refused.stderr).not.toContain(revokedKey);
      observation.cases.revoked_key = {
        exit: refused.status,
        stderr: redact(refused.stderr, [revokedKey, key]),
        stdout: redact(refused.stdout, [revokedKey, key]),
      };

      // ── TC-5: a file with no meaning-only search fails its own bar ───────
      const withoutNeighbor = fixtureSearches().filter((_, index) => index !== 0 && index !== 2);
      writeFileSync(
        knownAnswersPath(runDir),
        `${JSON.stringify(withoutNeighbor, null, 2)}\n`,
        'utf8'
      );
      // Removing rows does not update their approval: the old record must stop
      // the run. Only a separate, matching record lets us test the search bar.
      const stale = await runHolo(searchesArgs, withKey, REHEARSE_TIMEOUT_MS);
      observation.cases.without_meaning_alone_stale_approval = {
        exit: stale.status,
        stdout: redact(stale.stdout, [key]),
        stderr: redact(stale.stderr, [key]),
      };
      expect(stale.status, stale.stderr).toBe(MIGRATE_EXIT.refused);
      expect(stale.stderr).toContain('approval record does not match the searches file');
      expect(stale.stderr).toContain('no search was run');
      expect(stale.stdout).toBe('');
      expect(searchLines(stale.stderr)).toHaveLength(0);

      const noMeaningHome = join(runDir, 'no-meaning-home');
      writeApproval(noMeaningHome, withoutNeighbor, []);
      const noMeaning = await runHolo(
        searchesArgs,
        hostedEnv(noMeaningHome, { HOLO_ARCHIVE_KEY: key }),
        REHEARSE_TIMEOUT_MS
      );
      expect(noMeaning.stdout).toMatch(
        /^known-answer searches: not passed — 5 of 5 found their document on the new archive; none was found by meaning alone; at least 1 must$/m
      );
      expect(noMeaning.stdout).not.toContain('found by meaning alone (');
      expect(noMeaning.status).toBe(MIGRATE_EXIT.notDone);
      observation.cases.without_meaning_alone = {
        exit: noMeaning.status,
        stdout: redact(noMeaning.stdout, [key]),
      };

      // AC-2's separate counterexample runs after every AC-1 control, so its
      // failure cannot hide those controls. q07 asks `canary math` and names
      // document 11: the door answers that document at rank 3, but the query's
      // words occur in another archive document and nowhere in this one. Bind
      // this changed fixture's approval to all three meaning-alone rows; never
      // reuse a stale record.
      const lexicalElsewhere = fixtureSearches();
      lexicalElsewhere[6] = { query: 'canary math', document: USAGE_BILLING_ID };
      writeFileSync(knownAnswersPath(runDir), JSON.stringify(lexicalElsewhere));
      const lexicalHome = join(runDir, 'lexical-home');
      writeApproval(lexicalHome, lexicalElsewhere, [0, 2, 6]);
      const lexicalEnv = hostedEnv(lexicalHome, { HOLO_ARCHIVE_KEY: key });
      const lexicalJson = await runHolo(
        [...searchesArgs, '--json'],
        lexicalEnv,
        REHEARSE_TIMEOUT_MS
      );
      // This counterexample checks one row, not AC-1's baseline parity bar.
      // A measured parity disagreement is still a searchable JSON report;
      // a refused run (2 or 4) must never satisfy this case.
      expect([MIGRATE_EXIT.ok, MIGRATE_EXIT.notDone], lexicalJson.stderr).toContain(
        lexicalJson.status
      );
      const lexicalDocument = JSON.parse(lexicalJson.stdout) as typeof document;
      observation.cases.lexical_elsewhere = { exit: lexicalJson.status, json: lexicalDocument };
      expect(lexicalDocument.searches[6]).toMatchObject({
        id: 'q07',
        document_id: USAGE_BILLING_ID,
        meaning_alone: true,
        lexical_matches: expect.any(Number),
      });
      expect(lexicalDocument.searches[6]?.lexical_matches).toBeGreaterThan(0);
      const lexicalHuman = await runHolo(searchesArgs, lexicalEnv, REHEARSE_TIMEOUT_MS);
      expect([MIGRATE_EXIT.ok, MIGRATE_EXIT.notDone], lexicalHuman.stderr).toContain(
        lexicalHuman.status
      );
      expect(searchLines(lexicalHuman.stdout)[6]).toContain('found by meaning alone');
      observation.cases.lexical_elsewhere = {
        exit: lexicalHuman.status,
        stdout: redact(lexicalHuman.stdout, [key]),
        json: lexicalDocument,
      };

      observation.status = 'passed';
    } catch (error) {
      observation.status = 'failed';
      observation.failure = redact(error instanceof Error ? error.message : String(error), [
        key,
        revokedKey,
      ]);
      throw error;
    } finally {
      observation.observed_at = new Date().toISOString();
      writeArtifact(observation);
    }
  });
});

/**
 * FIX-RH-03-LOCAL — the parts of this lane that need no archive and no door.
 *
 * Each case works only on this machine: a CLI refusal that happens before any
 * store opens, and the vectors poll driven by a controlled clock. Together they
 * prove the candidate CLI is pinned against inherited overrides, a missing
 * private approval never falls back to the operator's home, and matching stdout
 * from a nonzero vectors exit never advances.
 */
describe('FIX-RH-03-LOCAL known-answer CLI and vector wait', () => {
  let runDir = '';
  let home = '';
  let emptyHome = '';

  beforeAll(() => {
    runDir = mkdtempSync(join(tmpdir(), 'fix-rh-03-known-'));
    home = join(runDir, 'home');
    emptyHome = join(runDir, 'empty-home');
    mkdirSync(emptyHome, { recursive: true });
    const searches = fixtureSearches();
    writeFileSync(knownAnswersPath(runDir), JSON.stringify(searches), 'utf8');
    // Two owned homes: one carries the fixture's approval, one carries none.
    writeApproval(home, searches);
  });

  afterAll(() => {
    if (runDir !== '') rmSync(runDir, { recursive: true, force: true });
  });

  it('FIX-RH-03-LOCAL runs this checkout’s CLI under hostile inherited overrides', async () => {
    const hostileRoot = join(runDir, 'other-checkout');
    mkdirSync(join(hostileRoot, 'home'), { recursive: true });

    await withHostileParent(hostileRoot, async () => {
      // The hostile override really is hostile: inherited, it names an entry point
      // that does not exist. Never launched here: a launch with the raw
      // `process.env` is exactly the unpinned child this lane must not have. The
      // value check says what the wrapper would have been handed.
      expect(existsSync(process.env.HOLO_CLI ?? '')).toBe(false);

      // The SAME poisoned parent, through the real environment builder: the
      // injected CLI entry point, alternate root and HOME are dropped, and THIS
      // candidate's own entry point answers with its pre-network refusal.
      const pinned = await runHolo(['migrate', 'delta-time', '--env', 'production'], cliEnv(home));
      expect(pinned.status).toBe(MIGRATE_EXIT.refused);
      expect(pinned.stderr).toContain(
        'production is never read or written by a rehearsal command; pass --env <rehearsal stack>'
      );
      expect(pinned.stderr).not.toContain('platform CLI not found');
      expect(existsSync(HOLO_ENTRY)).toBe(true);

      // The same builder serves a search run, so the entry point that rejects a
      // missing local approval is this checkout's — never another clone's.
      const refused = await runHolo(
        [
          'migrate',
          'searches',
          '--snapshot',
          snapshotPath(runDir),
          '--env',
          ENV,
          '--searches',
          knownAnswersPath(runDir),
        ],
        cliEnv(emptyHome, { HOLO_ARCHIVE_KEY: '' })
      );
      expect(refused.status).toBe(MIGRATE_EXIT.refused);
      expect(refused.stderr).toContain('approval record missing: ~/known-answers-approval.txt');
      expect(refused.stderr).not.toContain('platform CLI not found');
    });
  });

  it('FIX-RH-03-LOCAL treats a blank Cloudflare token as absent and never spawns', () => {
    const readNothing = () => undefined;
    // An exported empty or whitespace-only token is not a credential. Each case
    // refuses by name before any remote child exists.
    for (const exported of [undefined, '', '   ', '\t\n']) {
      const env: NodeJS.ProcessEnv =
        exported === undefined ? {} : { CLOUDFLARE_API_TOKEN: exported };
      expect(
        () => cloudflareCredentialFrom(env, readNothing, 'FLOW-MIGR01'),
        `exported ${JSON.stringify(exported)}`
      ).toThrow(
        /FLOW-MIGR01 cannot run[\s\S]*CLOUDFLARE_API_TOKEN is (unset|blank)[\s\S]*no remote command was spawned/
      );
    }

    // A blank export never masks the configured fallback: `.env` supplies the
    // nonblank token and account, both trimmed. A blank account with no fallback
    // is absent rather than "".
    expect(
      cloudflareCredentialFrom(
        { CLOUDFLARE_API_TOKEN: '   ', CLOUDFLARE_ACCOUNT_ID: '  ' },
        (name) => (name === 'CLOUDFLARE_API_TOKEN' ? '  scoped-from-dotenv  ' : undefined),
        'FLOW-MIGR01'
      )
    ).toEqual({ CLOUDFLARE_API_TOKEN: 'scoped-from-dotenv' });
    expect(
      cloudflareCredentialFrom(
        { CLOUDFLARE_API_TOKEN: '   ', CLOUDFLARE_ACCOUNT_ID: '  ' },
        (name) =>
          name === 'CLOUDFLARE_API_TOKEN'
            ? '  scoped-from-dotenv  '
            : name === 'CLOUDFLARE_ACCOUNT_ID'
              ? '  account-from-dotenv  '
              : undefined,
        'FLOW-MIGR01'
      )
    ).toEqual({
      CLOUDFLARE_API_TOKEN: 'scoped-from-dotenv',
      CLOUDFLARE_ACCOUNT_ID: 'account-from-dotenv',
    });

    // A nonblank exported token wins over the fallback, trimmed.
    expect(
      cloudflareCredentialFrom(
        { CLOUDFLARE_API_TOKEN: '  exported-token  ', CLOUDFLARE_ACCOUNT_ID: ' account-1 ' },
        () => 'ignored-fallback',
        'FLOW-MIGR01'
      )
    ).toEqual({ CLOUDFLARE_API_TOKEN: 'exported-token', CLOUDFLARE_ACCOUNT_ID: 'account-1' });
  });

  it('FIX-RH-03-LOCAL pins Wrangler and XDG state inside the private HOME', async () => {
    const hostileRoot = join(runDir, 'hostile-config');
    mkdirSync(join(hostileRoot, 'home'), { recursive: true });

    await withHostileParent(hostileRoot, async () => {
      const env = cliEnv(home);
      expect(env.XDG_CONFIG_HOME).toBe(join(home, '.config'));
      expect(env.XDG_DATA_HOME).toBe(join(home, '.local', 'share'));
      expect(env.XDG_CACHE_HOME).toBe(join(home, '.cache'));
      expect(env.WRANGLER_HOME).toBe(join(home, '.wrangler'));
      expect(env.WRANGLER_CONFIG).toBeUndefined();
      expect(env.WRANGLER_CONFIG_PATH).toBeUndefined();

      // The in-process form used by the indirect seed follows the same rule.
      await withCliEnv(home, async () => {
        expect(process.env.XDG_CONFIG_HOME).toBe(join(home, '.config'));
        expect(process.env.WRANGLER_HOME).toBe(join(home, '.wrangler'));
        expect(process.env.WRANGLER_CONFIG).toBeUndefined();
        expect(process.env.WRANGLER_CONFIG_PATH).toBeUndefined();
      });
    });

    // The fixed roots are restored after the hostile parent.
    expect(process.env.XDG_CONFIG_HOME).not.toBe(join(hostileRoot, 'xdg-config'));
  });

  it('FIX-RH-03-LOCAL accepts the approved home and never falls back to the operator’s', async () => {
    const args = [
      'migrate',
      'searches',
      '--snapshot',
      snapshotPath(runDir),
      '--env',
      ENV,
      '--searches',
      knownAnswersPath(runDir),
    ];

    // The fixture's own record passes the real checker, so the run stops at the
    // next gate it meets — the missing key — and never at a missing approval.
    const approved = await runHolo(args, cliEnv(home, { HOLO_ARCHIVE_KEY: '' }));
    expect(approved.status).toBe(MIGRATE_EXIT.refused);
    expect(approved.stderr).toContain('HOLO_ARCHIVE_KEY is not set');
    expect(approved.stderr).not.toContain('approval record missing');

    // A second owned HOME holds no record. If the run fell back to the
    // operator's home it would pass this gate; it must refuse instead.
    const refused = await runHolo(args, cliEnv(emptyHome, { HOLO_ARCHIVE_KEY: '' }));
    expect(refused.status).toBe(MIGRATE_EXIT.refused);
    expect(refused.stderr).toContain('approval record missing: ~/known-answers-approval.txt');
    expect(refused.stderr).toContain(
      "the owner's approval of the meaning-alone rows is not on record"
    );
    expect(refused.stderr).toContain('no search was run');
    expect(refused.stdout).toBe('');
    // The approval is read before any store: an absent snapshot stays unopened.
    expect(existsSync(snapshotPath(runDir))).toBe(false);
    expect(existsSync(join(emptyHome, 'known-answers-approval.txt'))).toBe(false);
  });

  it('FIX-RH-03-LOCAL refuses a nonzero exit whose text matches the complete success answer', async () => {
    // The SAME complete successful answer, with ONLY the process status changed.
    // Removing the exit-status guard would make this control advance, so the
    // rejection is the exit guard's and not a missing line's.
    const onlyStatusDiffers: HoloRun = { ...VECTORS_SUCCESS, status: MIGRATE_EXIT.notDone };
    expect(isCleanVectors(VECTORS_SUCCESS)).toBe(true);
    expect(isCleanVectors(onlyStatusDiffers)).toBe(false);

    const clock = fakeClock();
    let polls = 0;
    await expect(
      pollCleanVectors({
        ...clock,
        deadlineMs: 30_000,
        pollMs: 10_000,
        run: async () => {
          polls += 1;
          return onlyStatusDiffers;
        },
      })
    ).rejects.toThrow(/never answered[\s\S]*exit 1/);
    expect(polls).toBe(3);
  });

  it('FIX-RH-03-LOCAL keeps polling an exit 0 that changed only the vector summary line', async () => {
    const clock = fakeClock();
    let polls = 0;
    const mismatched = vectorsWithSummary('vectors: 13 of 14 passages, missing 1, extra 0');
    // Exit 0 and the made-by line are both intact: only the summary differs.
    expect(mismatched.status).toBe(MIGRATE_EXIT.ok);
    expect(mismatched.stdout).toContain(VECTORS_SUCCESS_MADE_BY);
    expect(isCleanVectors(mismatched)).toBe(false);
    await expect(
      pollCleanVectors({
        ...clock,
        deadlineMs: 30_000,
        pollMs: 10_000,
        run: async () => {
          polls += 1;
          return mismatched;
        },
      })
    ).rejects.toThrow(/missing 1, extra 0/);
    expect(polls).toBe(3);
  });

  it('FIX-RH-03-LOCAL advances on exit 0 with exactly missing 0 and extra 0', async () => {
    const clock = fakeClock();
    let polls = 0;
    const output = await pollCleanVectors({
      ...clock,
      deadlineMs: 30_000,
      pollMs: 10_000,
      run: async () => {
        polls += 1;
        return polls === 1
          ? vectorsWithSummary('vectors: 13 of 14 passages, missing 1, extra 0')
          : VECTORS_SUCCESS;
      },
    });
    expect(output).toContain('missing 0, extra 0');
    expect(polls).toBe(2);
  });

  it('FIX-RH-03-LOCAL stops at a terminal failure and scrubs the last result', async () => {
    const clock = fakeClock();
    let polls = 0;
    const failure = await pollCleanVectors({
      ...clock,
      deadlineMs: 30_000,
      pollMs: 10_000,
      scrub: (text) => text.split('super-secret').join('<the archive key>'),
      run: async () => {
        polls += 1;
        return {
          status: MIGRATE_EXIT.couldNotCheck,
          stdout: '',
          stderr: 'the index could not be read with super-secret',
        };
      },
    }).catch((error: unknown) => error);
    expect(failure).toBeInstanceOf(Error);
    const message = failure instanceof Error ? failure.message : String(failure);
    expect(message).toContain('terminal failure');
    expect(message).toContain('exit 4');
    expect(message).not.toContain('super-secret');
    expect(message).toContain('<the archive key>');
    expect(polls).toBe(1);
  });

  it('FIX-RH-03-LOCAL gives a healthy settle the CLI window, then refuses a late answer', async () => {
    // A poll is allowed the CLI's own settle window. A ceiling shorter than that
    // budget would abort a healthy settle and report it as a terminal failure.
    const timeouts: number[] = [];
    let time = 0;
    const accepted = await pollCleanVectors({
      now: () => time,
      sleep: async (ms) => {
        time += ms;
      },
      deadlineMs: VECTORS_TIMEOUT_MS,
      pollMs: VECTORS_POLL_MS,
      run: async (timeoutMs) => {
        timeouts.push(timeoutMs);
        return VECTORS_SUCCESS;
      },
    });
    expect(accepted).toContain('missing 0, extra 0');
    expect(timeouts).toHaveLength(1);
    expect(timeouts[0]).toBeGreaterThanOrEqual(VECTORIZE_SETTLE_BUDGET_MS);

    // The last poll may not spend more than the budget has left.
    let shortTime = 0;
    const shortTimeouts: number[] = [];
    await pollCleanVectors({
      now: () => shortTime,
      sleep: async (ms) => {
        shortTime += ms;
      },
      deadlineMs: 30_000,
      pollMs: 10_000,
      run: async (timeoutMs) => {
        shortTimeouts.push(timeoutMs);
        shortTime += 10_000;
        return VECTORS_SUCCESS;
      },
    });
    expect(shortTimeouts[0]).toBeLessThanOrEqual(30_000);

    // A clean answer that arrives after the deadline is not evidence.
    let late = 0;
    const lateFailure = await pollCleanVectors({
      now: () => late,
      sleep: async (ms) => {
        late += ms;
      },
      deadlineMs: 30_000,
      pollMs: 10_000,
      run: async () => {
        late += 40_000;
        return VECTORS_SUCCESS;
      },
    }).catch((error: unknown) => error);
    expect(lateFailure).toBeInstanceOf(Error);
    const lateMessage = lateFailure instanceof Error ? lateFailure.message : String(lateFailure);
    expect(lateMessage).toContain('after its 30000 ms deadline');
    expect(lateMessage).toContain('a late answer is not evidence');
    expect(lateMessage).not.toContain('never answered');
  });

  it('FIX-RH-03-LOCAL matches the whole summary and made-by lines, rejecting prose, partial, foreign-space, or local-fleet answers', async () => {
    const cleanMadeBy: HoloRun = {
      status: MIGRATE_EXIT.ok,
      stdout:
        'vectors: 13 of 13 passages, missing 0, extra 0\nmade by: cf-bge-large-en-v1.5 (Workers AI) — 4 of 4 documents embedded in that space, none in any other',
      stderr: '',
    };
    expect(isCleanVectors(cleanMadeBy)).toBe(true);

    const commaMadeBy: HoloRun = {
      status: MIGRATE_EXIT.ok,
      stdout:
        'vectors: 11895 of 11895 passages, missing 0, extra 0\nmade by: cf-bge-large-en-v1.5 (Workers AI) — 1,886 of 1,886 documents embedded in that space, none in any other',
      stderr: '',
    };
    expect(isCleanVectors(commaMadeBy)).toBe(true);

    // Exit 0 and the made-by line are intact; ONLY the vector summary line
    // changed to prose that names the right counts.
    const prose: HoloRun = {
      status: MIGRATE_EXIT.ok,
      stdout:
        'note: a complete index prints missing 0, extra 0\nmade by: cf-bge-large-en-v1.5 (Workers AI) — 4 of 4 documents embedded in that space, none in any other',
      stderr: '',
    };
    expect(isCleanVectors(prose)).toBe(false);

    const clock = fakeClock();
    let polls = 0;
    await expect(
      pollCleanVectors({
        ...clock,
        deadlineMs: 30_000,
        pollMs: 10_000,
        run: async () => {
          polls += 1;
          return prose;
        },
      })
    ).rejects.toThrow(/never answered[\s\S]*note: a complete index prints missing 0, extra 0/);
    expect(polls).toBe(3);

    // Incomplete document count (3 of 4), 0 of 0, foreign space, and legacy local-fleet lines are all rejected.
    const rejectedAnswers: readonly HoloRun[] = [
      {
        status: MIGRATE_EXIT.ok,
        stdout:
          'vectors: 13 of 13 passages, missing 0, extra 0\nmade by: cf-bge-large-en-v1.5 (Workers AI) — 3 of 4 documents embedded in that space, none in any other',
        stderr: '',
      },
      {
        status: MIGRATE_EXIT.ok,
        stdout:
          'vectors: 0 of 0 passages, missing 0, extra 0\nmade by: cf-bge-large-en-v1.5 (Workers AI) — 0 of 0 documents embedded in that space, none in any other',
        stderr: '',
      },
      {
        status: MIGRATE_EXIT.ok,
        stdout:
          'vectors: 13 of 13 passages, missing 0, extra 0\nmade by: openai-text-embedding-3-small (Workers AI) — 4 of 4 documents embedded in that space, none in any other',
        stderr: '',
      },
      {
        status: MIGRATE_EXIT.ok,
        stdout:
          'vectors: 13 of 13 passages, missing 0, extra 0\nmade by: cf-bge-large-en-v1.5 (Workers AI) — 4 of 4 documents embedded in that space; 1 job(s) in other space(s): openai-text-embedding-3-small',
        stderr: '',
      },
      {
        status: MIGRATE_EXIT.ok,
        stdout: 'vectors: 13 of 13 passages, missing 0, extra 0\nlocal-fleet embedding calls: 0',
        stderr: '',
      },
      {
        status: MIGRATE_EXIT.ok,
        stdout:
          'vectors: 13 of 13 passages, missing 0, extra 0\nmade by: cf-bge-large-en-v1.5 (Workers AI) — 4 of 4 documents embedded in that space, none in any other\nlocal-fleet embedding calls: 0',
        stderr: '',
      },
    ];
    for (const answer of rejectedAnswers) {
      expect(isCleanVectors(answer), answer.stdout).toBe(false);
    }

    const fleetClock = fakeClock();
    await expect(
      pollCleanVectors({
        ...fleetClock,
        deadlineMs: 30_000,
        pollMs: 10_000,
        run: async () => rejectedAnswers[5] as HoloRun,
      })
    ).rejects.toThrow(/never answered/);
  });
});

/**
 * A bare SDK client, as the operator-facing test itself makes one.
 *
 * Used to choose a real fixture document the door does not answer in its first
 * 10 rows, so the judged-by-id case names a document that really exists.
 */
async function openTestDoor(
  url: string,
  secret: string
): Promise<{ client: Client; close: () => Promise<void> }> {
  const client = new Client({ name: 'move-007-test-door', version: '1.0.0' });
  const transport = new StreamableHTTPClientTransport(new URL(url), {
    requestInit: { headers: { Authorization: `Bearer ${secret}` } },
  });
  await client.connect(transport);
  return {
    client,
    close: async () => {
      await client.close().catch(() => undefined);
    },
  };
}

/** The `documentId` of every document-scope row a `hybrid_search` answered. */
function rowsOfDocumentId(structured: unknown): string[] {
  if (typeof structured !== 'object' || structured === null) return [];
  const results = (structured as { results?: unknown }).results;
  if (!Array.isArray(results)) return [];
  const ids: string[] = [];
  for (const row of results) {
    if (typeof row !== 'object' || row === null) continue;
    const id = (row as { documentId?: unknown }).documentId;
    if (typeof id === 'string' && id !== '') ids.push(id);
  }
  return ids;
}

/**
 * The old side alone, over a snapshot of the fixture world that the old system's
 * own seed wrote — no door, and nothing invented.
 *
 * This is the half of the run the rehearsal stack is not needed for, so it is
 * proven here on every run: the resolution by id and by exact title, the old
 * system's own rank-1 answer, and the shared-word measurement the meaning-alone
 * rule rests on. It is not the flow's green evidence; the flow above is.
 */
describe('FLOW-MIGR01-parity-searches old side', () => {
  let runDir = '';
  /** The run's private HOME, for the seed and every child it spawns. */
  let runHome = '';
  let world: FixtureWorld | null = null;

  beforeAll(async () => {
    runDir = mkdtempSync(join(tmpdir(), 'move-007-old-'));
    runHome = join(runDir, 'home');
    mkdirSync(runHome, { recursive: true });
    // This describe is selected by the same `-t FLOW-MIGR01-parity-searches`
    // filter as the flow, so its seed gets the one candidate environment too:
    // the pinned CLI, this run's HOME and no inherited CLI/root override. The
    // seed is local-only (Postgres and the fleet's embed role), so it needs no
    // Cloudflare credential and this half stays runnable without one.
    world = await withCliEnv(runHome, () =>
      buildFixtureWorld(runDir, {
        runId: `move007_${String(process.pid)}`,
        env: cliEnv(runHome),
      })
    );
  }, 1_200_000);

  afterAll(async () => {
    const fixture = world;
    if (fixture !== null) await withCliEnv(runHome, () => fixture.stop());
    if (runDir !== '') rmSync(runDir, { recursive: true, force: true });
  }, 300_000);

  it('resolves its documents and answers them with the old system own search', async () => {
    if (world === null) throw new Error('the fixture world did not build');
    const prepared = await prepareKnownAnswers({
      snapshot: world.databaseUrl,
      searches: [
        { query: 'frugal tariff math', document: NEIGHBOR_ID },
        {
          query: 'Batch size above 32 stops improving throughput on the smaller node',
          document: BATCHING_ID,
        },
      ],
    });

    expect(prepared.answers).toHaveLength(2);
    const [neighbor, batching] = prepared.answers;
    expect(neighbor?.id).toBe('q01');
    expect(neighbor?.documentId).toBe(NEIGHBOR_ID);
    expect(neighbor?.documentTitle).toBe('Serving economics of small models');
    // The measured fact the meaning-alone rule rests on: none of q01's words
    // appears in document 20's title or text — not even as a substring.
    expect(neighbor?.sharedWords).toEqual([]);
    expect(queryWords('frugal tariff math')).toEqual(['frugal', 'tariff', 'math']);

    expect(batching?.documentId).toBe(BATCHING_ID);
    expect(batching?.documentTitle).toBe('Edge Inference Cost Curves');
    expect(batching?.sharedWords.length).toBeGreaterThan(0);

    // The old system's own search answers both, and q02's document is its top.
    expect(prepared.old).toHaveLength(2);
    expect(prepared.old[0]?.oldTop).not.toBeNull();
    expect(prepared.old[1]?.oldTop).toBe(BATCHING_ID);
    expect(prepared.spec).toBe(world.databaseUrl);
  }, 900_000);

  it('refuses a line that names no document on the old system', async () => {
    if (world === null) throw new Error('the fixture world did not build');
    await expect(
      prepareKnownAnswers({
        snapshot: world.databaseUrl,
        searches: [{ query: 'anything at all', document: 'No Such Document Exists Anywhere' }],
      })
    ).rejects.toThrow(/q01 names document No Such Document Exists Anywhere/);
  }, 600_000);

  it('refuses a title that names two documents on the old system', async () => {
    if (world === null) throw new Error('the fixture world did not build');
    // A real ambiguity in the committed corpus: document 18's title is carried
    // by more than one document, which is why a known-answer line for it must
    // name the id.
    await expect(
      prepareKnownAnswers({
        snapshot: world.databaseUrl,
        searches: [{ query: 'anything at all', document: 'Edge Inference Cost Curves' }],
      })
    ).rejects.toThrow(/matches two or more documents on the old system/);
  }, 600_000);

  it('measures a shared word rather than trusting the query', () => {
    const words = queryWords('Cost per Token PROVIDER');
    expect(words).toEqual(['cost', 'per', 'token', 'provider']);
    expect(sharedWordsIn(words, 'Serving economics', 'the provider count')).toEqual(['provider']);
    expect(sharedWordsIn(words, 'Serving economics', 'nothing relevant here')).toEqual([]);
  });
});

/**
 * FIX-RH-05-LOCAL — the real `bin/holo` under the hostile parent, with every
 * inherited override this lane can be handed.
 *
 * `cliEnv` is the one builder every child in this file uses. A parent that exports
 * `HOLO_CLI`, `BUN_BIN`, an alternate repository or migrations root, Wrangler/XDG
 * roots or any libpq target must change nothing: the built environment names this
 * checkout's entry point, carries no override and no `PG*` key, and the real
 * wrapper answers with its own pre-network refusal. The poison `bun` is executable
 * and leaves a marker if it ever runs, so the marker's absence is the proof.
 */
describe('FIX-RH-05-LOCAL pinned launch', () => {
  let runDir = '';
  let home = '';

  beforeAll(() => {
    runDir = mkdtempSync(join(tmpdir(), 'fix-rh-05-known-'));
    home = join(runDir, 'home');
    mkdirSync(home, { recursive: true });
  });

  afterAll(() => {
    if (runDir !== '') rmSync(runDir, { recursive: true, force: true });
  });

  it('answers a parent that poisons the interpreter, roots and libpq targets', async () => {
    const hostileRoot = join(runDir, 'other-checkout');
    mkdirSync(join(hostileRoot, 'home'), { recursive: true });
    const bun = hostileBun(hostileRoot);

    await withHostileParent(hostileRoot, async () => {
      expect(statSync(bun.script).mode & 0o111, 'the poison is executable').not.toBe(0);
      expect(existsSync(bun.marker), 'not invoked before the launch').toBe(false);

      // The builder answers every poisoned name with the candidate's own value,
      // with absence, or with the private run-owned home — never with the parent's.
      const env = cliEnv(home);
      expect(env.HOLO_CLI).toBe(HOLO_ENTRY);
      expect(env.BUN_BIN).toBeUndefined();
      expect(env.HOLO_PRIMARY_ROOT).toBeUndefined();
      expect(env.HOLO_REPO_ROOT).toBeUndefined();
      expect(env.HOLO_MIGRATIONS_DIR).toBeUndefined();
      expect(Object.keys(env).filter((name) => /^PG[A-Z]/.test(name))).toEqual([]);
      expect(env.HOME).toBe(home);
      expect(env.XDG_CONFIG_HOME).toBe(join(home, '.config'));
      expect(env.XDG_DATA_HOME).toBe(join(home, '.local', 'share'));
      expect(env.XDG_CACHE_HOME).toBe(join(home, '.cache'));
      expect(env.WRANGLER_HOME).toBe(join(home, '.wrangler'));
      expect(env.WRANGLER_CONFIG).toBeUndefined();
      expect(env.WRANGLER_CONFIG_PATH).toBeUndefined();

      // The same builder feeds the real wrapper. The production refusal happens
      // before any network or store, so the answer can only be this checkout's CLI.
      const refused = await runHolo(['migrate', 'vectors', '--env', 'production'], env);
      expect(refused.status).toBe(MIGRATE_EXIT.refused);
      expect(refused.stderr).toContain(
        'holo migrate vectors: only the rehearsal archive can be checked'
      );
      expect(refused.stderr).not.toContain('platform CLI not found');
      expect(refused.stdout).toBe('');
      expect(existsSync(bun.marker), 'the poisoned interpreter was never invoked').toBe(false);
    });

    // The hostile parent's own values are gone with it.
    expect(process.env.BUN_BIN).not.toBe(bun.script);
  });
});
