/**
 * MOVE-007 — FLOW-MIGR01-parity-searches.
 *
 * What this lane proves, against real services only:
 *
 * - An empty rehearsal archive answers `not passed — 0 of 5` (exit 1) while the
 *   header line names the rehearsal door read from
 *   `packages/archive/wrangler.jsonc` — never a literal address.
 * - The same file on the rehearsed fixture answers `passed — 5 of 5`, with at
 *   least 4 of 5 sharing the old system's top document, and q01 — whose words
 *   appear nowhere in its document — reported `found by meaning alone` with
 *   `lexical_matches` 0 in `--json`, while at least one other search carries a
 *   real word match from the door's own `search_fts`.
 * - A known document a real fixture document stands in for, absent from the
 *   door's first 10, reads `not found in the first 10` and `4 of 5` (exit 1).
 * - A revoked read key reads one line naming `KEY_REVOKED` and `no search was
 *   run`, prints no count and no search line, and exits 4 — a refused key is
 *   never counted as a miss.
 * - A file with the meaning-only search removed reads
 *   `none was found by meaning alone; at least 1 must` (exit 1).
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
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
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
/** Document 28 — `Vendor price ladders for model APIs`, a public document. */
const VENDOR_LADDERS_ID = fixtureDocumentId(28);
/** Document 40 — `Last-writer-wins registers are a trap for structured data`. */
const LAST_WRITER_WINS_ID = fixtureDocumentId(40);

/**
 * The five searches, spelled out exactly as this task's FIXTURES block names
 * them — one line per document, with its number, id and title — so this lane can
 * never choose or adjust a query of its own. q03–q05 are named by their exact
 * titles, each naming its own public document on the old system.
 */
const FIXTURE_SEARCHES: readonly { readonly query: string; readonly document: string }[] = [
  // q01 — document 20 `Serving economics of small models`
  // (`00000000-0000-4000-8000-b00000000014`): none of `frugal`, `tariff` or
  // `math` appears in its title or text, even as a substring.
  { query: 'frugal tariff math', document: NEIGHBOR_ID },
  // q02 — document 18 `Edge Inference Cost Curves`
  // (`00000000-0000-4000-8000-b00000000012`), which carries the batch-size sentence.
  {
    query: 'Batch size above 32 stops improving throughput on the smaller node',
    document: BATCHING_ID,
  },
  // q03 — document 22 `Diminishing returns of deep batching`
  // (`00000000-0000-4000-8000-b00000000016`), named by its exact title.
  {
    query: 'Diminishing returns of deep batching',
    document: 'Diminishing returns of deep batching',
  },
  // q04 — document 28 `Vendor price ladders for model APIs`
  // (`00000000-0000-4000-8000-b0000000001c`), named by its exact title.
  { query: 'Vendor price ladders for model APIs', document: 'Vendor price ladders for model APIs' },
  // q05 — document 40 `Last-writer-wins registers are a trap for structured data`
  // (`00000000-0000-4000-8000-b00000000028`), named by its exact title.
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
 * The three lines that name their document by exact title, paired with the
 * document number the task's FIXTURES block gives them. Checked at run time
 * against the corpus, so a corpus change fails the flow loudly instead of
 * quietly resolving to another document.
 */
const TITLE_NAMED_LINES: readonly (readonly [number, number])[] = [
  [2, 22],
  [3, 28],
  [4, 40],
];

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

/**
 * The sprint the locked flow list belongs to, and the flow's own id.
 *
 * The artifact this file writes lives at the path
 * `.spec/prds/archive-fulcrum-split/tasks/<SPRINT_ID>/human-flows.json` declares
 * for `FLOW`, so the gate runner can see the run observed something before it
 * overwrites the file with its own receipt.
 */
const SPRINT_ID = 'sprint-04-watch-the-move-and-know-it-worked';
const FLOW = 'FLOW-MIGR01-parity-searches';

/** The declared artifact path, relative to the repository root. */
const ARTIFACT = join('.tmp', SPRINT_ID, 'e2e-evidence', `${FLOW}.json`);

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
 * Fail closed when a prerequisite another task owns is missing from this tree.
 *
 * `holo migrate vectors` (LOAD-005) is what says every passage on the rehearsal
 * archive has its vector; the rehearsed half of this flow cannot be judged
 * without it, so the lane stops with a sentence naming the task instead of
 * polling a command that does not exist and calling the result a product
 * failure.
 */
async function requireVectorsCheck(): Promise<void> {
  const names = await registeredSubcommands();
  if (names.includes('vectors')) return;
  throw new Error(
    `FLOW-MIGR01 cannot run: the migrate group registers no 'vectors' subcommand (it has: ${
      names.join(', ') || '(none)'
    }). LOAD-005's 'holo migrate vectors --env rehearsal' is what says the rehearsal archive's vectors are all made, so the rehearsed archive cannot be judged and no search was compared.`
  );
}

/**
 * The five searches the fixture file holds, named q01…q05 by file order.
 *
 * The lines are the task's own FIXTURES block, verbatim; q03–q05 name their
 * documents by exact title, and those titles are checked against the corpus
 * before the file is written so a corpus change fails loudly.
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
      { ...process.env }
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
      { ...process.env, HOME: runDir }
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
});

describe('FLOW-MIGR01-parity-searches', () => {
  let runDir = '';
  let key = '';
  let revokedKey = '';
  let door = '';
  let world: FixtureWorld | null = null;

  beforeAll(async () => {
    runDir = mkdtempSync(join(tmpdir(), 'move-007-'));
    door = rehearsalDoorUrl();
    // The old system's own data model, filled by the old system's own tools. It is
    // the source the real snapshot runner copies, so the fixture the flow rehearses
    // is the commit corpus as the old product writes it — never a hand-built one.
    world = await buildFixtureWorld(runDir, { runId: `move007_flow_${String(process.pid)}` });
  }, 1_200_000);

  afterAll(async () => {
    if (key !== '') {
      await runHolo(['clients', 'revoke', `migrate-${String(process.pid)}`, '--env', ENV], {
        ...process.env,
      });
    }
    if (revokedKey !== '') {
      await runHolo(['clients', 'revoke', `migrate-revoked-${String(process.pid)}`, '--env', ENV], {
        ...process.env,
      });
    }
    if (world !== null) await world.stop();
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

      // Observe the real missing-record refusal before resetting a shared
      // rehearsal archive or opening the snapshot. Do not create an approval
      // or turn this stop into a passing flow. A present record is still
      // validated by the searches run.
      if (!existsSync(join(homedir(), 'known-answers-approval.txt'))) {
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
          { ...process.env },
          REHEARSE_TIMEOUT_MS
        );
        observation.cases.approval_preflight = {
          exit: approvalPreflight.status,
          stdout: redact(approvalPreflight.stdout, [process.env.HOLO_ARCHIVE_KEY ?? '']),
          stderr: redact(approvalPreflight.stderr, [process.env.HOLO_ARCHIVE_KEY ?? '']),
        };
        throw new Error(
          `FLOW-MIGR01 stopped before reset: searches approval preflight exited ${String(approvalPreflight.status)}: ${approvalPreflight.stderr.trim()} The owner must record approval before this flow can continue; no rehearsal reset was run.`
        );
      }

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
        { ...process.env },
        REHEARSE_TIMEOUT_MS
      );
      if (made.status !== 0) {
        throw new Error(
          `FLOW-MIGR01 cannot run: the fixture snapshot runner (holo migrate snapshot) did not answer (exit ${String(made.status)}): ${made.stderr.trim()} No search was run.`
        );
      }

      // ── an empty rehearsal archive and a real read key ────────────────────
      const reset = await runHolo(
        ['migrate', 'reset', '--env', ENV],
        { ...process.env },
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
        { ...process.env }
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
      const withKey = { ...process.env, HOLO_ARCHIVE_KEY: key };

      // ── TC-1: the empty archive finds nothing ────────────────────────────
      const empty = await runHolo(searchesArgs, withKey, REHEARSE_TIMEOUT_MS);
      const emptyWords = `holo migrate searches exited ${String(empty.status)}; stderr:\n${empty.stderr}`;
      expect(empty.status, emptyWords).toBe(MIGRATE_EXIT.notDone);
      expect(empty.stdout, emptyWords).toContain(`door: ${door}`);
      expect(empty.stdout, emptyWords).toContain(
        'known-answer searches: not passed — 0 of 5 found their document on the new archive'
      );
      for (const line of searchLines(empty.stdout)) {
        expect(line, emptyWords).toContain('not found in the first 10');
      }
      expect(searchLines(empty.stdout), emptyWords).toHaveLength(5);
      observation.cases.empty_archive = {
        exit: empty.status,
        stdout: redact(empty.stdout, [key]),
      };

      // The rehearsed half cannot be judged until LOAD-005's vectors check is in
      // this tree: fail closed here, naming it, rather than rehearsing and then
      // polling a subcommand that does not exist.
      await requireVectorsCheck();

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
        { ...process.env },
        REHEARSE_TIMEOUT_MS
      );
      expect(rehearsed.status).toBe(0);
      expect(rehearsed.stdout).toContain('rehearsal copied');

      const vectorsDeadline = Date.now() + VECTORS_TIMEOUT_MS;
      let vectors = '';
      while (Date.now() < vectorsDeadline) {
        const poll = await runHolo(
          ['migrate', 'vectors', '--env', ENV],
          { ...process.env },
          CLI_TIMEOUT_MS
        );
        vectors = `${poll.stdout}\n${poll.stderr}`;
        if (poll.status === 0 && vectors.includes('missing 0, extra 0')) break;
        await new Promise((wake) => setTimeout(wake, VECTORS_POLL_MS));
      }
      expect(vectors).toContain('missing 0, extra 0');
      observation.cases.vectors = { output: redact(vectors, [key]) };

      // ── TC-2 and TC-3: the rehearsed archive finds all five ──────────────
      const loaded = await runHolo(searchesArgs, withKey, REHEARSE_TIMEOUT_MS);
      expect(loaded.status).toBe(MIGRATE_EXIT.ok);
      expect(loaded.stdout).toContain(
        'known-answer searches: passed — 5 of 5 found their document on the new archive'
      );
      expect(loaded.stdout).toContain('1 found by meaning alone (q01)');
      const lines = searchLines(loaded.stdout);
      expect(lines).toHaveLength(5);
      expect(lines[0]).toContain('found by meaning alone');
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
      expect(document.found).toBe(5);
      expect(document.same_top).toBeGreaterThanOrEqual(4);
      expect(document.meaning_alone).toBe(1);
      // The file's five pairs, judged in file order: the task's own FIXTURES
      // block, exactly — q01 first, and every document resolved to its id.
      expect(
        document.searches.map((search) => [search.id, search.query, search.document_id])
      ).toEqual([
        ['q01', 'frugal tariff math', NEIGHBOR_ID],
        ['q02', 'Batch size above 32 stops improving throughput on the smaller node', BATCHING_ID],
        ['q03', 'Diminishing returns of deep batching', DEEP_BATCHING_ID],
        ['q04', 'Vendor price ladders for model APIs', VENDOR_LADDERS_ID],
        ['q05', 'Last-writer-wins registers are a trap for structured data', LAST_WRITER_WINS_ID],
      ]);
      const q01 = document.searches[0];
      expect(q01?.id).toBe('q01');
      expect(q01?.document_id).toBe(NEIGHBOR_ID);
      expect(q01?.meaning_alone).toBe(true);
      expect(q01?.lexical_matches).toBe(0);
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

      // ── TC-4: a real fixture document outside the first 10 ───────────────
      const oldSide = await openSource(snapshotPath(runDir));
      let outsideThePage: string;
      try {
        const rows = await oldSide.query<{ id: string }>(
          'select id::text as id from public.documents order by id asc'
        );
        const { client, close } = await openTestDoor(door, key);
        let pageIds: readonly string[];
        try {
          const result = await client.callTool({
            name: 'hybrid_search',
            arguments: { query: searches[1]?.query, scope: 'documents', limit: 10 },
          });
          pageIds = rowsOfDocumentId(result.structuredContent);
        } finally {
          await close();
        }
        const candidate = rows
          .map((row) => row.id)
          .find((id) => !pageIds.includes(id) && id !== BATCHING_ID && id !== NEIGHBOR_ID);
        if (candidate === undefined) {
          throw new Error("the archive holds no document outside q02's first 10 to judge by id");
        }
        outsideThePage = candidate;
      } finally {
        await oldSide.close();
      }

      const movedSearches = fixtureSearches();
      movedSearches[1] = { query: searches[1]?.query ?? '', document: outsideThePage };
      writeFileSync(
        knownAnswersPath(runDir),
        `${JSON.stringify(movedSearches, null, 2)}\n`,
        'utf8'
      );

      const moved = await runHolo(searchesArgs, withKey, REHEARSE_TIMEOUT_MS);
      const movedLines = searchLines(moved.stdout);
      expect(movedLines[1]).toContain('not found in the first 10');
      expect(moved.stdout).toContain(
        'known-answer searches: not passed — 4 of 5 found their document on the new archive (q02 did not)'
      );
      expect(moved.status).toBe(MIGRATE_EXIT.notDone);
      observation.cases.judged_by_id = {
        outside_the_page: outsideThePage,
        exit: moved.status,
        stdout: redact(moved.stdout, [key]),
      };

      // ── TC-5: a revoked key is "could not check", never misses ───────────
      const revokedName = `migrate-revoked-${String(process.pid)}`;
      const revokedIssue = await runHolo(
        ['clients', 'issue', revokedName, '--scopes', 'archive:read', '--env', ENV],
        { ...process.env }
      );
      expect(revokedIssue.status).toBe(0);
      revokedKey = secretOf(revokedIssue.stdout);
      const revoked = await runHolo(['clients', 'revoke', revokedName, '--env', ENV], {
        ...process.env,
      });
      expect(revoked.status).toBe(0);

      writeFileSync(knownAnswersPath(runDir), `${JSON.stringify(searches, null, 2)}\n`, 'utf8');
      const refused = await runHolo(
        searchesArgs,
        { ...process.env, HOLO_ARCHIVE_KEY: revokedKey },
        REHEARSE_TIMEOUT_MS
      );
      expect(refused.status).toBe(MIGRATE_EXIT.couldNotCheck);
      expect(refused.stderr).toContain('KEY_REVOKED');
      expect(refused.stderr).toContain('no search was run');
      expect(refused.stderr).not.toContain('of 5 found');
      expect(refused.stdout).not.toContain('q01');
      expect(refused.stderr).not.toContain(revokedKey);
      observation.cases.revoked_key = {
        exit: refused.status,
        stderr: redact(refused.stderr, [revokedKey, key]),
        stdout: redact(refused.stdout, [revokedKey, key]),
      };

      // ── TC-6: a file with no meaning-only search fails its own bar ───────
      const withoutNeighbor = fixtureSearches().slice(1);
      writeFileSync(
        knownAnswersPath(runDir),
        `${JSON.stringify(withoutNeighbor, null, 2)}\n`,
        'utf8'
      );
      const noMeaning = await runHolo(searchesArgs, withKey, REHEARSE_TIMEOUT_MS);
      expect(noMeaning.stdout).toContain(
        'known-answer searches: not passed — 4 of 4 found their document on the new archive'
      );
      expect(noMeaning.stdout).toContain('none was found by meaning alone; at least 1 must');
      expect(noMeaning.stdout).not.toContain('found by meaning alone (');
      expect(noMeaning.status).toBe(MIGRATE_EXIT.notDone);
      observation.cases.without_meaning_alone = {
        exit: noMeaning.status,
        stdout: redact(noMeaning.stdout, [key]),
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
  let world: FixtureWorld | null = null;

  beforeAll(async () => {
    runDir = mkdtempSync(join(tmpdir(), 'move-007-old-'));
    world = await buildFixtureWorld(runDir, { runId: `move007_${String(process.pid)}` });
  }, 1_200_000);

  afterAll(async () => {
    if (world !== null) await world.stop();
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
