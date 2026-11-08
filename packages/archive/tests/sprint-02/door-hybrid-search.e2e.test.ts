/**
 * TOOL-003 — `hybrid_search` finds a saved document by meaning, in the pre-split
 * shape, with its two aliases.
 *
 * Everything here is real. `createLocalArchive()` migrates a run-scoped local D1,
 * `holo clients issue --local` writes the client rows through the real operator
 * CLI, `startDoor()` boots the package's Worker with the real `wrangler dev` on
 * that same state directory, and every tool call goes over Streamable HTTP
 * through the official MCP SDK client. The meaning leg is the real remote Workers
 * AI model `@cf/baai/bge-large-en-v1.5` and the real preview Vectorize index: no
 * vector is recorded, replayed or faked anywhere in this file.
 *
 * The two worlds the acceptance criteria name:
 *
 * - `meaning_world` — `CLOUDFLARE_ENV=preview` is set for the whole file, so the
 *   CLI seed, the door boot and the Worker's own bindings all resolve the same
 *   preview D1 and the same preview AI/Vectorize bindings. Two documents are
 *   saved through `store_document`: `Heliograph target` and `Sourdough decoy`.
 * - `no_provider_door` — the same boot with `CLOUDFLARE_ENV` deleted, so the
 *   Worker has no `AI` and no `VECTORIZE` binding at all. That is a real
 *   disconnected provider, not a mock: the door must refuse by name.
 *
 * The two proofs, in the order the acceptance criteria name them:
 *
 * 1. `TOOL-003-MEANING` — the query shares no word with the saved heliograph
 *    document, `search_fts` answers 0 for it, and `hybrid_search` still ranks
 *    that document first; the bread query ranks the decoy first. Rank is
 *    asserted both ways, so a handler that returns every document in a fixed
 *    order fails.
 * 2. `TOOL-003-SHAPE` — both scopes, every filter, both aliases, the unlisted
 *    alias rule, the `INVALID_INPUT` refusal and the `ROLE_UNAVAILABLE` refusal
 *    of a door with no provider.
 *
 * Vectorize applies writes asynchronously, so the meaning proof polls with the
 * PRD's 300 second readiness ceiling instead of reading once after the save.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { describe, expect, it } from 'vitest';
import { connectClient, createLocalArchive, startDoor } from '../harness/door-harness';
import { d1Rows, holo } from '../harness/holo-cli';

/** `packages/archive`, resolved from this file, never from the caller's directory. */
const ARCHIVE_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
/** The checkout that owns the workspace-hoisted `wrangler` binary. */
const REPO_ROOT = path.resolve(ARCHIVE_DIR, '../..');
/** `wrangler.jsonc`, read for the one D1 binding this file seeds through. */
const WRANGLER_CONFIG = path.join(ARCHIVE_DIR, 'wrangler.jsonc');

/**
 * The preview stack, selected for the whole file.
 *
 * The CLI seed, the door boot and the Worker's own bindings each resolve their
 * own environment; `CLOUDFLARE_ENV` is the one switch all three honour (wrangler
 * reads it as the default `--env`), so the seed and the Worker can never end up
 * on different databases. `no_provider_door` deletes it for its own boot.
 */
process.env.CLOUDFLARE_ENV = 'preview';

/** The PRD's readiness bound: a save is findable within five minutes. */
const READINESS_CEILING_MS = 300_000;
/** How often the meaning poll wakes up. Vectorize settles in seconds. */
const POLL_INTERVAL_MS = 15_000;
/**
 * How often the grouping proof re-reads while it waits for a row to stop moving.
 * The four passages of one save are upserted together, so their vectors land
 * together; the shorter interval only keeps that wait cheap.
 */
const SETTLE_INTERVAL_MS = 5_000;
/** One case's own timeout: a 300 second ceiling plus two boots and teardown. */
const CASE_TIMEOUT_MS = 420_000;

/**
 * The query that shares no word with the document it must find. It is a
 * statement about meaning, not about a shared token: the heliograph document
 * never says "signal", "distance", "reflect" or "sunlight".
 */
const MEANING_QUERY = 'signalling across long distances with reflected sunlight';
/** The query that must rank the other document first. */
const BREAD_QUERY = 'bread fermentation using wild yeast';
/** The marker the shape proof searches for: it is in the heliograph body. */
const MARKER_QUERY = 'zqmeaning';

/** The two documents `meaning_world` saves through the door. */
const HELIOGRAPH_TITLE = 'Heliograph target';
const HELIOGRAPH_CONTENT =
  'The heliograph relay at Cape Sorrel flashed its last message in 1911. Marker zqmeaning.';
const SOURDOUGH_TITLE = 'Sourdough decoy';
const SOURDOUGH_CONTENT =
  'Feed a sourdough starter twice a day with equal weights of flour and water. Marker zqdecoy.';

/**
 * The top possible fused score is 2/(60+1) ≈ 0.0328, so a `score` above this
 * means the merger is not running and a cosine value reached the wire.
 */
const MAX_FUSED_SCORE = 0.033;

/**
 * The top score ONE passage can carry: a single leg at rank 0, `1/(60+0+1)`.
 * A document-scope row above this, on a document the lexical leg never matched,
 * is carrying a sum over its passages rather than its best one.
 */
const MAX_ONE_PASSAGE_SCORE = 1 / 61;

/**
 * TOOL-003-GROUPING — the fixture that makes the grouping rule observable.
 *
 * `hybrid_search` answers ONE row per document (document scope) and that row is
 * the document's BEST passage: the highest fused score, never its last passage
 * and never a sum over all of them (`src/door/tools/hybrid.ts`, the `best` map).
 * The other two cases here save single-passage documents, so for them "the best
 * passage" and "the last passage" are the same row and the rule cannot be seen.
 * This fixture is the one where they differ.
 *
 * `GROUPING_TITLE`'s body is built to chunk into exactly four passages at the
 * door's own window (2048 characters, 256 of overlap — `src/ingest/chunk.ts`).
 * Each passage carries its own marker word, and every marker sits inside one
 * passage's non-overlapping region, so the marker a row carries names the passage
 * the row was built from. The four passages, in order:
 *
 * 1. the tower and its watch log — nearest `GROUPING_QUERY` by meaning, and the
 *    carrier of `GROUPING_BEST_MARKER`;
 * 2. the water main repair — `GROUPING_SECOND_MARKER`;
 * 3. the crustose forms — the only passage holding every word of
 *    `GROUPING_ANCHOR_QUERY`, so the lexical leg fixes its rank too, and the
 *    carrier of `GROUPING_THIRD_MARKER`;
 * 4. the abbey survey rolls — the LAST passage, `GROUPING_LAST_MARKER`.
 *
 * `GROUPING_STRONG_TITLE` is one passage that matches strongly: it holds every
 * word of `GROUPING_QUERY`, so it is that query's only lexical hit, and it is the
 * nearest passage by meaning, so it scores on both legs and no passage of the
 * other document can reach it.
 *
 * Why a second query: the candidate read is
 * `SELECT … FROM passages … WHERE p.id IN (…)` with no ORDER BY, so D1 answers it
 * in passage-id order. A regression that keeps the LAST candidate row therefore
 * keeps whichever passage the id order puts last, and with four passages that is
 * the best one a quarter of the time. Asserting the best passage for TWO queries
 * whose best passages differ makes the case independent of that order: one kept
 * row cannot be both the first passage and the third.
 */
const GROUPING_QUERY = 'lighthouse keepers lamp winter storm';
/** The query that names the third passage, so its best passage is fixed by the lexical leg. */
const GROUPING_ANCHOR_QUERY = 'lichen taxonomy northern tundra';

/** The one strongly matching document: single-passage and the query's only lexical hit. */
const GROUPING_STRONG_TITLE = 'Lighthouse storm log';
const GROUPING_STRONG_CONTENT =
  'Lighthouse keepers trim the lamp wick before the winter storm and polish the lens so the beam keeps sweeping the bay until dawn.';

/** The four-passage document. */
const GROUPING_TITLE = 'Harbour board minutes';

/** One marker word per passage, so a row's content names the passage it came from. */
const GROUPING_BEST_MARKER = 'zqgroupbest';
const GROUPING_SECOND_MARKER = 'zqgroupsecond';
const GROUPING_THIRD_MARKER = 'zqgroupthird';
const GROUPING_LAST_MARKER = 'zqgrouplast';

/** How long each fixture section runs; four of them plus the breaks make four passages. */
const GROUPING_SECTION_CHARS = 1746;
/** How far into each section its marker word sits, clear of both passage boundaries. */
const GROUPING_MARKER_OFFSET = 600;

/** The tower and its watch log: the passage nearest `GROUPING_QUERY` by meaning. */
const GROUPING_TOWER_PASSAGE = [
  'The gallery rail was polished with oil every third spring and the tower stair was repainted before the autumn gales.',
  'The logbook recorded the hours of each watch, the trim of the wick, the level in the brass oil drum and the clarity of the beam across the bay.',
  'When the wind rose the glass rattled in its frame and the watch changed at dusk and again at dawn with the oil can and the small tools carried up in a canvas bag.',
  'A note in the margin said the fog horn had been tested twice and that the curtain had been drawn against the glare from the town.',
] as const;

/** The water main repair: unrelated to either query. */
const GROUPING_MAIN_PASSAGE = [
  'The works crew isolated the trunk main at the valve chamber on the east side of the depot and cut out the failed section with a hydraulic saw.',
  'Chlorine residual readings were logged before the line was flushed and the sample bottles went to the laboratory with the custody form folded inside the crate.',
  'Once the pressure test held for an hour the trench was backfilled and the surface plates were laid so the morning traffic could pass over the repair.',
  'A standpipe was left on the corner for the households at the end of the street until the service connections were proven clean.',
] as const;

/** The crustose forms: the words `GROUPING_ANCHOR_QUERY` names live only in this passage. */
const GROUPING_CRUST_PASSAGE = [
  'Collectors press each specimen between sheets of acid free paper and write the substrate, the slope and the date on the label before the sheet goes into the cabinet.',
  'A hand lens is enough for most of the foliose groups but the smallest crusts need a microscope and a spot test with potassium hydroxide.',
  'The herbarium stores the type material in a cool room and the loan requests are answered in the order they arrive.',
  'The printed keys split the crustose forms by the shape of the thallus and the chemistry of the medulla is recorded on a separate card.',
] as const;

/** The one sentence holding every word of `GROUPING_ANCHOR_QUERY`. */
const GROUPING_ANCHOR_SENTENCE =
  'The lichen taxonomy of the northern tundra is revised about once a decade by a small committee.';

/** The abbey survey rolls: the LAST passage, and the one furthest from both queries. */
const GROUPING_ROLLS_PASSAGE = [
  'The survey rolls of the abbey lands were copied by a clerk who measured in perches and roods and recorded the boundary marks as stones, thorns and ditches.',
  'Each parcel was described by the name of its tenant, the crop of the previous year and the rent owed at the feast of Saint Michael.',
  'The marginal notes complain about a mill race that had silted up and about a hedge that two villages both claimed to maintain.',
  'Later hands added the acreages in a different ink and the totals in the last column do not always agree with the sums in the body of the roll.',
] as const;

/** How many sentences of a pool a section lays out before it is cut to length. */
const GROUPING_POOL_REPEATS = 80;

/** A pool of `sentences` repeated, so a section can be cut to a length without running out. */
function groupingPool(sentences: readonly string[]): string {
  return Array.from(
    { length: GROUPING_POOL_REPEATS },
    (_, index) => sentences[index % sentences.length]
  ).join(' ');
}

/** The first `at` characters of `text`, cut back to the last word boundary so no word is split. */
function groupingCut(text: string, at: number): string {
  if (at >= text.length) return text;
  const cut = text.lastIndexOf(' ', at);
  return text.slice(0, cut > 0 ? cut : at);
}

/**
 * One fixture section: padding, then a marker word a fixed distance in, then more
 * padding, cut to `GROUPING_SECTION_CHARS` so four sections chunk into four
 * passages. `anchor` is the one sentence placed just after the marker.
 */
function groupingSection(marker: string, sentences: readonly string[], anchor?: string): string {
  const text = groupingPool(sentences);
  const head = groupingCut(text, GROUPING_MARKER_OFFSET);
  const opening = ` Marker ${marker}.`;
  const placed = anchor === undefined ? '' : ` ${anchor}`;
  const tail = groupingCut(
    text.slice(head.length),
    GROUPING_SECTION_CHARS - head.length - opening.length - placed.length - 1
  );
  return `${head}${opening}${placed}${tail}`;
}

/** The four-passage body, in passage order: best, second, third, last. */
const GROUPING_CONTENT = [
  groupingSection(GROUPING_BEST_MARKER, GROUPING_TOWER_PASSAGE),
  groupingSection(GROUPING_SECOND_MARKER, GROUPING_MAIN_PASSAGE),
  groupingSection(GROUPING_THIRD_MARKER, GROUPING_CRUST_PASSAGE, GROUPING_ANCHOR_SENTENCE),
  groupingSection(GROUPING_LAST_MARKER, GROUPING_ROLLS_PASSAGE),
].join('\n\n');

/**
 * TOOL-003-CORPUS-COVERAGE — the fixture that makes a candidate-set cut visible.
 *
 * `hybrid_search`'s meaning leg can only ask Vectorize for one page of vectors
 * (100 without metadata, the index's own ceiling). A page is not the archive: on
 * an archive whose live passages outnumber the page, the documents behind the
 * cut are invisible to every query, however complete their embeddings are. The
 * live preview archive reached exactly that state — 31 documents with complete
 * embeddings, and `Gate-134931-sourdough` absent from a `limit: 100` answer
 * because 100 nearer vectors filled the page.
 *
 * This fixture reproduces it without borrowing the preview database: the case
 * saves `COVERAGE_FILLER_COUNT` documents whose four passages each are about
 * signalling and light — nearer `MEANING_QUERY` than a sourdough starter is —
 * and then the two documents the promise is about. The archive therefore holds
 * more live passages than one page can return, and the decoy is the least
 * relevant passage of them all: it is only answerable if the leg covers the
 * corpus rather than a page of it.
 *
 * One filler body is `COVERAGE_FILLER_PASSAGES` sections of the tower-and-beam
 * prose the grouping fixture already uses, cut to the door's own window, so each
 * filler document chunks into exactly four passages.
 */
const COVERAGE_FILLER_COUNT = 27;
/** The passages one filler document chunks into. Four, at the door's window. */
const COVERAGE_FILLER_PASSAGES = 4;
/** The filler title; each document is numbered so the fixture is readable. */
const COVERAGE_FILLER_TITLE = 'Signal house log';

/** The index's own ceiling: one query returns at most this many vectors. */
const MAX_ONE_PAGE_OF_VECTORS = 100;

/**
 * The `limit` a readiness read asks for when the count it waits on is a document
 * count, not a page: the two fixture documents of one case are never more than
 * this, and a filter's answer is read at the same size the assertion reads it.
 */
const DEFAULT_SEARCH_LIMIT = 10;

/** One filler body: four sections of tower prose, each carrying its own marker. */
function coverageFillerContent(index: number): string {
  return Array.from({ length: COVERAGE_FILLER_PASSAGES }, (_, section) =>
    groupingSection(`zqcov${String(index)}${String(section)}`, GROUPING_TOWER_PASSAGE)
  ).join('\n\n');
}

/**
 * TOOL-003-FILTERED-CORPUS — the fixture that makes a page's rows the WRONG
 * evidence for coverage.
 *
 * The meaning leg completes the archive only when the page it got is not the
 * archive (`src/door/tools/hybrid.ts`, `readMeaningCandidates`). What that page
 * holds is decided by `queryVectors`, whose metadata filter carries `category`,
 * `research_type` and `status` — and never `isPublic`, because a share changes
 * without re-embedding. So an `isPublic` filter reaches D1 only, and a page of
 * documents the filter drops is still a full page: a leg that counted those
 * rows as coverage answered as if it had read the archive, and every document
 * the filter admits behind the page was silently omitted. That is the observed
 * failure — `filters: {isPublic: false}` on an archive of public filler and one
 * private document answered `totalResults` 0 from a successful-looking call.
 *
 * The fixture: `FILTERED_FILLER_COUNT` PUBLIC documents of the tower prose that
 * sits near `MEANING_QUERY`, one PUBLIC heliograph document, and one PRIVATE
 * sourdough document — the least relevant of them all, and the only document
 * `isPublic: false` admits.
 *
 * `limit: 1` is deliberate: the vector leg asks for `max(limit*5, 50)`, so this
 * is the smallest fixture that still fills a page (`FILTERED_PAGE_FLOOR`) and
 * leaves the private document behind it. The unfiltered call uses
 * `MAX_ONE_PAGE_OF_VECTORS` so both documents are on its page and the pass it
 * must not lose is asserted on a row count the caller asked for.
 */
const FILTERED_FILLER_COUNT = 16;
/** The page floor: `limit` below 10 still asks the vector leg for this many ids. */
const FILTERED_PAGE_FLOOR = 50;

/**
 * TOOL-003-VECTOR-READ-GAP — the fixture that makes a SHORT vector read visible.
 *
 * `readMeaningCandidates` completes the archive by reading the stored vectors of
 * the passages the page did not reach (`embedding/query.ts`'s `getStoredVectors`,
 * one `getByIds` call per 20 ids). A read that comes back short is
 * indistinguishable from "this passage has no vector": the completion used to
 * drop every id the read did not return, so the document behind it vanished from
 * a SUCCESSFUL answer while `isError` stayed false and the facets still came
 * back. That is the observed flake — a clean run of
 * `TOOL-003-FILTERED-CORPUS` answered `isPublic:false` → `totalResults: 0`.
 *
 * This case does not hope for that flake; it states the condition. The document
 * below is written straight into the run-scoped D1 — one `documents` row and one
 * `passages` row, PRIVATE, and no `embedding_jobs` row — so the door never
 * embeds it and the index never holds its vector. The door cannot produce this
 * state through any tool it serves (`store_document` and `update_document` are
 * the only writers of `embedding_jobs`, and each commits its job in the same
 * transaction as the passage), so the fixture is seeded, and the premise is
 * checked from D1 on both sides: one live passage, zero embedding jobs.
 *
 * What the test then claims is the invariant: a live passage the read cannot
 * score is still a candidate. It is absent from a `limit: 100` answer before the
 * fix and present at the TAIL after it (a zero semantic score ranks below every
 * passage whose vector was read), and an `isPublic: false` search — whose only
 * admitted document is this one — answers it instead of nothing.
 */
const READ_GAP_DOCUMENT_ID = '00000000-0000-4000-8000-0000000a9e01';
const READ_GAP_PASSAGE_ID = '00000000-0000-4000-8000-0000000a9e02';
const READ_GAP_SOURCE_ID = '00000000-0000-4000-8000-0000000a9e03';
/*
 * The three ids above are deliberately the SMALLEST spellings a UUID can take,
 * and that is load-bearing for the readiness signal, not cosmetic. A passage the
 * read could not score is appended in `ORDER BY p.id ASC` order, so with the
 * smallest id this document is always FIRST among the unscored rows. The case can
 * therefore tell "the door's own document was scored" (it outranks this one, so it
 * comes first) from "both were unscored" (this one comes first) — with any other
 * id the two states would be one coin toss apart.
 */
const READ_GAP_TITLE = 'Sourdough starter note';
const READ_GAP_CONTENT =
  'Feed a sourdough starter twice a day with equal weights of flour and water. Marker zqreadgap.';

/** A 36-character UUID: the shape every id this door mints has. */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The keys a default-scope row must never carry. */
const INTERNAL_ROW_KEYS = ['documentId', 'rrf_score', 'passage_id'] as const;

/** The two alias names this task registers from the `hybrid_search` row. */
const ALIAS_NAMES = ['search', 'search_knowledge_base'] as const;

/** A `callTool` answer as this file reads it. The SDK's return type is a union. */
type CallToolAnswer = {
  readonly content?: readonly { readonly type?: string; readonly text?: string }[];
  readonly structuredContent?: Record<string, unknown>;
  readonly isError?: boolean;
};

/** One search row as the door answers it. */
type SearchRow = Record<string, unknown>;

/** One search answer as the door answers it. */
type SearchAnswer = {
  readonly results: readonly SearchRow[];
  readonly totalResults: number;
  readonly searchMethod?: string;
  readonly facets?: Record<string, unknown>;
};

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Writes one observation line into the run's own output.
 *
 * These are the case's evidence, not decoration: the GREEN log has to carry both
 * ranked answers and the word comparison a reader can check against the
 * acceptance criteria. No secret, token or bearer is ever passed here.
 */
function observe(caseToken: string, label: string, payload: unknown): void {
  process.stdout.write(`[${caseToken}] ${label} ${JSON.stringify(payload)}\n`);
}

/** The one `secret:` line `holo clients issue` prints after D1 confirmed the write. */
function issuedSecret(stdout: string): string {
  const secrets = stdout.split('\n').filter((line) => line.startsWith('secret: holo_'));
  expect(secrets, `expected exactly one secret line in:\n${stdout}`).toHaveLength(1);
  return (secrets[0] as string).slice('secret: '.length).trim();
}

/** Issues one client on the run-scoped archive through the real CLI. */
function issueClient(persistTo: string, name: string, scopes: string): string {
  const issued = holo(['clients', 'issue', name, '--scopes', scopes, '--local'], { persistTo });
  expect(issued.status, `holo clients issue ${name} failed: ${issued.stderr}`).toBe(0);
  return issuedSecret(issued.stdout);
}

/**
 * The pinned wrangler: the package's own install, then the workspace-hoisted
 * binary. The same resolution `tests/harness/holo-cli.ts` uses, so a seeded
 * fixture and a read-back fixture run the version that ran the migrations.
 */
function wranglerBin(): string {
  const local = path.join(ARCHIVE_DIR, 'node_modules', '.bin', 'wrangler');
  return existsSync(local) ? local : path.join(REPO_ROOT, 'node_modules', '.bin', 'wrangler');
}

/** The one D1 binding `wrangler.jsonc` declares, as the harness reads it too. */
function d1Binding(): string {
  const stripped = readFileSync(WRANGLER_CONFIG, 'utf8')
    .split('\n')
    .filter((line) => !line.trimStart().startsWith('//'))
    .join('\n')
    .replace(/,(\s*[}\]])/g, '$1');
  const binding = (JSON.parse(stripped) as { d1_databases?: Array<{ binding?: string }> })
    .d1_databases?.[0]?.binding;
  if (binding === undefined || binding === '') {
    throw new Error(`${WRANGLER_CONFIG} must name a D1 binding`);
  }
  return binding;
}

/**
 * Runs one WRITE statement against the run-scoped local D1.
 *
 * This exists for exactly one fixture: a live passage with no `embedding_jobs`
 * row, which no tool the door serves can produce (see `TOOL-003-VECTOR-READ-GAP`).
 * `d1Rows()` deliberately refuses anything that is not a `SELECT`, because an
 * accidental `DROP` really does drop; a seeding write is a different act and is
 * kept to this one helper, which only `seedUnembeddedPassage()` calls. Nothing
 * here touches a deployed database: `--local --persist-to` is the directory this
 * case created and will delete.
 */
function d1Write(persistTo: string, sql: string): void {
  const answer = spawnSync(
    wranglerBin(),
    [
      'd1',
      'execute',
      d1Binding(),
      '--local',
      '--persist-to',
      persistTo,
      '--json',
      '--command',
      sql,
    ],
    {
      cwd: ARCHIVE_DIR,
      encoding: 'utf8',
      env: { ...process.env, CI: '1', WRANGLER_SEND_METRICS: 'false' },
      timeout: 60_000,
    }
  );
  const output = `${answer.stdout ?? ''}${answer.stderr ?? ''}`;
  expect(
    answer.status,
    `wrangler d1 execute exited ${String(answer.status)} for ${sql}\n${output}`
  ).toBe(0);
}

/**
 * Seeds one PRIVATE document whose single passage has no vector and never will.
 *
 * The rows are what `store_document` would write — a `documents` row and one
 * `passages` row, with the passage queued into `passages_fts` by the schema's own
 * trigger — minus the one thing that produces a vector: the `embedding_jobs` row.
 * The door's only vector writers are the two document tools, and both commit that
 * job in the passage's transaction, so this passage is live in D1 and absent from
 * the index for the whole case. The read-by-id the completion performs therefore
 * cannot return it, which is the condition under test.
 */
function seedUnembeddedPassage(persistTo: string): void {
  const createdAt = new Date().toISOString();
  d1Write(
    persistTo,
    `INSERT INTO documents (id, title, content, status, is_public, created_at, updated_at) VALUES ('${READ_GAP_DOCUMENT_ID}', '${READ_GAP_TITLE}', '${READ_GAP_CONTENT}', 'draft', 0, '${createdAt}', '${createdAt}')`
  );
  d1Write(
    persistTo,
    `INSERT INTO passages (id, source_id, document_id, ordinal, text, token_count, situating_header, created_at) VALUES ('${READ_GAP_PASSAGE_ID}', '${READ_GAP_SOURCE_ID}', '${READ_GAP_DOCUMENT_ID}', 0, '${READ_GAP_CONTENT}', 23, 'Document: ${READ_GAP_TITLE} | Passage 1/1', '${createdAt}')`
  );
}

/** Reads a `callTool` return as its answer shape. */
function answerOf(result: unknown): CallToolAnswer {
  return result as CallToolAnswer;
}

/** The `structuredContent` an object-shaped tool result carries, or a named failure. */
function structuredContentOf(result: unknown): Record<string, unknown> {
  const value = answerOf(result).structuredContent;
  expect(value, 'the result carries structuredContent').toBeDefined();
  if (value === undefined) throw new Error('unreachable: structuredContent was undefined');
  return value;
}

/** The text of one tool result's text items, concatenated. */
function textOf(result: unknown): string {
  return (answerOf(result).content ?? [])
    .map((item) => (item.type === 'text' ? (item.text ?? '') : ''))
    .join('');
}

/** The refusal envelope a named failure carries. */
function refusalOf(result: unknown): { code?: unknown; message?: unknown; action?: unknown } {
  const answer = answerOf(result);
  expect(answer.isError, `the answer is a named failure: ${textOf(result)}`).toBe(true);
  return JSON.parse(textOf(result)) as { code?: unknown; message?: unknown; action?: unknown };
}

/** One search answer, read from `structuredContent` and checked for its shape. */
function searchAnswerOf(result: unknown): SearchAnswer {
  const answer = answerOf(result);
  expect(
    answer.isError,
    `the search answered without a refusal: ${textOf(result)}`
  ).toBeUndefined();
  const structured = structuredContentOf(result);
  expect(Array.isArray(structured.results), 'the answer carries a results array').toBe(true);
  expect(typeof structured.totalResults, 'the answer carries a numeric totalResults').toBe(
    'number'
  );
  return structured as unknown as SearchAnswer;
}

/** The lowercased word set of a text, so two texts can be compared by word. */
function wordsOf(text: string): Set<string> {
  return new Set(
    text
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((word) => word.length > 0)
  );
}

/** The words two texts share, as a sorted list. */
function sharedWords(left: string, right: string): string[] {
  const rightWords = wordsOf(right);
  return [...wordsOf(left)].filter((word) => rightWords.has(word)).sort();
}

/** The `documentId` of one row, or a named failure. */
function documentIdOf(row: SearchRow): string {
  const value = row.documentId;
  expect(typeof value, `the row carries a documentId: ${JSON.stringify(row)}`).toBe('string');
  return value as string;
}

/** The `title` of one row, or a named failure. */
function titleOf(row: SearchRow): string {
  const value = row.title;
  expect(typeof value, `the row carries a title: ${JSON.stringify(row)}`).toBe('string');
  return value as string;
}

/** One row's `documentId` as a poll reads it: no assertion, an empty string when absent. */
function rowDocumentId(row: SearchRow): string {
  const value = row.documentId;
  return typeof value === 'string' ? value : '';
}

/** Saves one document through the door and returns its id. */
async function saveDocument(client: Client, title: string, content: string): Promise<string> {
  const saved = await client.callTool({
    name: 'store_document',
    arguments: { title, content },
  });
  const answer = answerOf(saved);
  expect(answer.isError, `store_document saved ${title}: ${textOf(saved)}`).toBeUndefined();
  const documentId = structuredContentOf(saved).documentId;
  expect(typeof documentId, `store_document answered a documentId for ${title}`).toBe('string');
  return documentId as string;
}

/**
 * Saves one document and returns its id and the passage count the door answered.
 *
 * The count is read from `store_document`'s own answer, so a case that says its
 * document has four passages states something the door wrote, not something the
 * fixture hoped for.
 */
async function saveDocumentWithPassages(
  client: Client,
  title: string,
  content: string
): Promise<{ readonly documentId: string; readonly passageCount: number }> {
  const saved = await client.callTool({
    name: 'store_document',
    arguments: { title, content },
  });
  const answer = answerOf(saved);
  expect(answer.isError, `store_document saved ${title}: ${textOf(saved)}`).toBeUndefined();
  const structured = structuredContentOf(saved);
  const documentId = structured.documentId;
  const passageCount = structured.passageCount;
  expect(typeof documentId, `store_document answered a documentId for ${title}`).toBe('string');
  expect(typeof passageCount, `store_document answered a passageCount for ${title}`).toBe('number');
  return { documentId: documentId as string, passageCount: passageCount as number };
}

/**
 * Makes one saved document public through the door, and checks that it did.
 *
 * Sharing moves `updated_at` and not `revision`, so the document keeps the
 * vectors it was saved with; that is exactly why `isPublic` cannot be a
 * Vectorize metadata filter and has to be applied in D1.
 */
async function shareDocument(client: Client, documentId: string): Promise<void> {
  const shared = await client.callTool({
    name: 'share_document',
    arguments: { documentId },
  });
  const answer = answerOf(shared);
  expect(
    answer.isError,
    `share_document made ${documentId} public: ${textOf(shared)}`
  ).toBeUndefined();
  expect(structuredContentOf(shared).isPublic, `share_document reported ${documentId} public`).toBe(
    true
  );
}

/**
 * Polls `read` until `holds` or the ceiling runs out, and returns the last value.
 *
 * Vectorize applies writes asynchronously, so the meaning proof can only poll:
 * nothing in this file calls the embedding worker itself.
 */
async function until<T>(
  read: () => Promise<T>,
  holds: (value: T) => boolean,
  what: string,
  ceilingMs = READINESS_CEILING_MS
): Promise<T> {
  const deadline = Date.now() + ceilingMs;
  let value = await read();
  while (!holds(value)) {
    if (Date.now() >= deadline) {
      throw new Error(
        `${what} did not hold within ${ceilingMs}ms; last value ${JSON.stringify(value)}`
      );
    }
    await sleep(POLL_INTERVAL_MS);
    value = await read();
  }
  return value;
}

/**
 * The filters a document-scope search may carry, as this file sends them.
 *
 * The whole `filters` object is allowed, so a readiness wait can ask the exact
 * question a later assertion asks instead of reading it twice.
 */
type SearchFilters = {
  readonly category?: string;
  readonly researchType?: string;
  readonly status?: string;
  readonly isPublic?: boolean;
};

/**
 * The document-scope search the meaning proofs poll, optionally under filters.
 *
 * `filters` is sent only when the case names one, so every existing call keeps
 * asking exactly the question it asked before.
 */
async function documentSearch(
  client: Client,
  query: string,
  limit = 10,
  filters?: SearchFilters
): Promise<SearchAnswer> {
  return searchAnswerOf(
    await client.callTool({
      name: 'hybrid_search',
      arguments: {
        query,
        scope: 'documents',
        limit,
        ...(filters === undefined ? {} : { filters }),
      },
    })
  );
}

/**
 * Polls `read` until the reading it derives holds on two consecutive answers, and
 * returns the second one.
 *
 * `reading` returns undefined while the answer is not yet the one to settle on — a
 * document missing, a leg still in flight — and a string once it is. Equality of
 * two consecutive readings is what says the row has stopped moving, which is the
 * only readiness signal a grouping proof has: Vectorize applies writes
 * asynchronously, so the four passages of one save arrive over a few seconds and
 * the document's best passage is not knowable until they all have. Nothing here
 * assumes WHICH passage that turns out to be.
 */
async function untilStable(
  read: () => Promise<SearchAnswer>,
  reading: (answer: SearchAnswer) => string | undefined,
  what: string,
  ceilingMs = READINESS_CEILING_MS
): Promise<SearchAnswer> {
  const deadline = Date.now() + ceilingMs;
  let previous: string | undefined;
  for (;;) {
    const value = await read();
    const current = reading(value);
    if (current !== undefined && current === previous) return value;
    if (Date.now() >= deadline) {
      throw new Error(
        `${what} did not settle within ${ceilingMs}ms; last value ${JSON.stringify(value)}`
      );
    }
    previous = current;
    await sleep(SETTLE_INTERVAL_MS);
  }
}

describe('TOOL-003 — hybrid_search over FTS5 and Vectorize', () => {
  it(
    'TOOL-003-MEANING a saved document is found by a query that shares no word with it, and the two queries rank the two documents opposite ways',
    async () => {
      const archive = await createLocalArchive();
      let door: Awaited<ReturnType<typeof startDoor>> | undefined;
      let client: Client | undefined;
      try {
        const key = issueClient(
          archive.persistTo,
          'hyb-agent',
          'archive:read,archive:write,share:manage,research:request'
        );
        door = await startDoor({ persistTo: archive.persistTo });
        client = await connectClient(door.url, key);

        // ── the fixture: two documents saved through the door, nothing else.
        const heliographId = await saveDocument(client, HELIOGRAPH_TITLE, HELIOGRAPH_CONTENT);
        const sourdoughId = await saveDocument(client, SOURDOUGH_TITLE, SOURDOUGH_CONTENT);
        observe('TOOL-003-MEANING', 'saved documents', {
          heliographId,
          sourdoughId,
        });

        // ── TC-1 — the query and the saved heliograph text share no word.
        const overlap = sharedWords(MEANING_QUERY, `${HELIOGRAPH_TITLE} ${HELIOGRAPH_CONTENT}`);
        observe('TOOL-003-MEANING', 'word comparison', {
          query: MEANING_QUERY,
          queryWords: [...wordsOf(MEANING_QUERY)].sort(),
          documentWords: [...wordsOf(`${HELIOGRAPH_TITLE} ${HELIOGRAPH_CONTENT}`)].sort(),
          sharedWords: overlap,
        });
        expect(overlap, 'the query and the saved document share 0 words').toHaveLength(0);

        // ── TC-2 — the lexical leg alone finds nothing for that query.
        const lexical = searchAnswerOf(
          await client.callTool({ name: 'search_fts', arguments: { query: MEANING_QUERY } })
        );
        observe('TOOL-003-MEANING', 'search_fts for the meaning query', {
          totalResults: lexical.totalResults,
          results: lexical.results,
        });
        expect(
          lexical.totalResults,
          'search_fts answers 0: no document holds all of the query words'
        ).toBe(0);

        // ── TC-3 — the meaning leg finds it, and ranks the decoy below it.
        // Both documents must be findable before the rank is asserted: Vectorize
        // applies writes asynchronously, so the poll waits for the decoy's vector
        // as well as the target's.
        const ranked = await until(
          () => documentSearch(client as Client, MEANING_QUERY),
          (answer) =>
            answer.results.length >= 2 &&
            documentIdOf(answer.results[0] as SearchRow) === heliographId &&
            answer.results.some((row) => documentIdOf(row) === sourdoughId),
          'hybrid_search to rank the heliograph document first with the decoy below it'
        );
        observe('TOOL-003-MEANING', 'hybrid_search for the meaning query', {
          searchMethod: ranked.searchMethod,
          totalResults: ranked.totalResults,
          results: ranked.results,
        });
        expect(ranked.searchMethod, 'the wire searchMethod is hybrid').toBe('hybrid');
        expect(
          documentIdOf(ranked.results[0] as SearchRow),
          'the first row is the heliograph document'
        ).toBe(heliographId);
        expect(
          titleOf(ranked.results[0] as SearchRow),
          'the first row is titled by the document'
        ).toBe(HELIOGRAPH_TITLE);
        const decoyIndex = ranked.results.findIndex((row) => documentIdOf(row) === sourdoughId);
        expect(decoyIndex, 'the sourdough decoy is in the answer').toBeGreaterThan(0);
        expect(
          Number((ranked.results[0] as SearchRow).score),
          'the first row scores above the decoy'
        ).toBeGreaterThan(Number((ranked.results[decoyIndex] as SearchRow).score));

        // ── TC-4 — the bread query ranks the decoy first: order depends on the query.
        // The wait is a readiness wait, not a retry of the claim: the meaning leg
        // can only rank the decoy above the heliograph once the decoy's own vector
        // is readable, and until then the decoy is a candidate at the tail (an
        // unread passage ranks below every scored one) with no order to assert. The
        // claim below is unchanged, and the two claims still discriminate: one
        // fixed id order cannot put the heliograph first for one query and the
        // decoy first for the other.
        const bread = await until(
          () => documentSearch(client as Client, BREAD_QUERY),
          (answer) => rowDocumentId(answer.results[0] as SearchRow) === sourdoughId,
          'the bread query to rank the sourdough decoy first, once its vector is readable'
        );
        observe('TOOL-003-MEANING', 'hybrid_search for the bread query', {
          searchMethod: bread.searchMethod,
          totalResults: bread.totalResults,
          results: bread.results,
        });
        expect(bread.results.length, 'the bread query answers rows').toBeGreaterThan(0);
        expect(
          documentIdOf(bread.results[0] as SearchRow),
          'the first row is the sourdough decoy'
        ).toBe(sourdoughId);
        expect(titleOf(bread.results[0] as SearchRow), 'the decoy is titled by its document').toBe(
          SOURDOUGH_TITLE
        );
        expect(
          documentIdOf(bread.results[0] as SearchRow),
          'the two queries do not answer the same first row'
        ).not.toBe(documentIdOf(ranked.results[0] as SearchRow));
      } finally {
        if (client !== undefined) await client.close();
        if (door !== undefined) await door.stop();
        archive.dispose();
      }
    },
    CASE_TIMEOUT_MS
  );

  it(
    'TOOL-003-SHAPE both scopes, every filter and both aliases answer in the device shape, and a door with no provider refuses by name',
    async () => {
      const archive = await createLocalArchive();
      let door: Awaited<ReturnType<typeof startDoor>> | undefined;
      let client: Client | undefined;
      try {
        const key = issueClient(
          archive.persistTo,
          'hyb-agent',
          'archive:read,archive:write,share:manage,research:request'
        );
        door = await startDoor({ persistTo: archive.persistTo });
        client = await connectClient(door.url, key);

        const heliographId = await saveDocument(client, HELIOGRAPH_TITLE, HELIOGRAPH_CONTENT);
        await saveDocument(client, SOURDOUGH_TITLE, SOURDOUGH_CONTENT);

        // ── TC-5 — the default scope answers the document's title and a fused score.
        const defaultAnswer = searchAnswerOf(
          await client.callTool({ name: 'hybrid_search', arguments: { query: MARKER_QUERY } })
        );
        observe('TOOL-003-SHAPE', 'default scope for the marker query', defaultAnswer);
        expect(defaultAnswer.results.length, 'the default scope answers rows').toBeGreaterThan(0);
        const defaultRow = defaultAnswer.results[0] as SearchRow;
        expect(titleOf(defaultRow), 'the default-scope title is the document title').toBe(
          HELIOGRAPH_TITLE
        );
        expect(String(defaultRow.content), 'the row content is the best passage').toContain(
          'Cape Sorrel'
        );
        expect(typeof defaultRow.score, 'the row carries a numeric score').toBe('number');
        expect(
          Number(defaultRow.score),
          'the score is the k=60 fusion, never a cosine value'
        ).toBeLessThanOrEqual(MAX_FUSED_SCORE);
        expect(defaultAnswer.searchMethod, 'the wire searchMethod is hybrid').toBe('hybrid');

        // ── TC-6 — no internal key reaches a default-scope row.
        for (const row of defaultAnswer.results) {
          for (const internal of INTERNAL_ROW_KEYS) {
            expect(
              Object.hasOwn(row, internal),
              `a default-scope row carries no ${internal} key: ${JSON.stringify(row)}`
            ).toBe(false);
          }
        }
        // The default-scope `_id` is the passage id, never the document id.
        expect(typeof defaultRow._id, 'the default-scope row carries an _id').toBe('string');
        expect(UUID.test(String(defaultRow._id)), 'the _id is a minted id').toBe(true);
        expect(
          String(defaultRow._id),
          'the default-scope _id is the passage id, not the document id'
        ).not.toBe(heliographId);

        // ── TC-7 — a document-scope row carries the document keys and omits nulls.
        const documentAnswer = searchAnswerOf(
          await client.callTool({
            name: 'hybrid_search',
            arguments: { query: MARKER_QUERY, scope: 'documents' },
          })
        );
        observe('TOOL-003-SHAPE', 'document scope for the marker query', documentAnswer);
        expect(documentAnswer.results.length, 'the document scope answers rows').toBeGreaterThan(0);
        const documentRow = documentAnswer.results[0] as SearchRow;
        expect(documentRow._id, 'the document-scope _id is the document id').toBe(heliographId);
        expect(documentIdOf(documentRow), 'the row carries the document id').toBe(heliographId);
        expect(titleOf(documentRow), 'the row carries the document title').toBe(HELIOGRAPH_TITLE);
        expect(String(documentRow.content), 'the row content is the best passage').toContain(
          'Cape Sorrel'
        );
        expect(typeof documentRow.score, 'the row carries a numeric score').toBe('number');
        expect(Number(documentRow.score), 'the score is the k=60 fusion').toBeLessThanOrEqual(
          MAX_FUSED_SCORE
        );
        expect(documentRow.status, 'the row carries the document status').toBe('draft');
        expect(documentRow.isPublic, 'the row carries isPublic as a boolean').toBe(false);
        expect(typeof documentRow.updatedAt, 'the row carries updatedAt').toBe('string');
        expect(
          Object.hasOwn(documentRow, 'category'),
          `a row with an empty category carries no category key: ${JSON.stringify(documentRow)}`
        ).toBe(false);
        expect(
          Object.hasOwn(documentRow, 'researchType'),
          'a row with an empty researchType carries no researchType key'
        ).toBe(false);
        expect(documentAnswer.searchMethod, 'the wire searchMethod is hybrid').toBe('hybrid');

        // ── the answer carries the archive-wide facets on every document-scope answer.
        const facets = documentAnswer.facets;
        expect(facets, 'the document-scope answer carries facets').toBeDefined();
        for (const name of ['category', 'researchType', 'status'] as const) {
          expect(Array.isArray(facets?.[name]), `facets.${name} is an array`).toBe(true);
        }
        expect(facets?.status, 'the status vocabulary holds the saved draft').toContain('draft');

        // ── TC-8 — each filter answers the rows it admits, and a filter that
        // matches nothing still answers facets.
        //
        // Both saved documents are drafts and both are PRIVATE, so each filter here
        // admits TWO, and `TOOL-003-CORPUS-COVERAGE` states the contract that makes
        // that the right count: every live document the filters admit is a
        // candidate, however low it ranks. The marker document still comes first,
        // because the lexical leg scores it and the other document can only be a
        // meaning candidate. The wait is the same readiness wait the meaning proofs
        // use — an unscored passage ranks last, so the ORDER is only readable once
        // the meaning leg has scored the other document.
        const byStatus = await until(
          () =>
            documentSearch(client as Client, MARKER_QUERY, DEFAULT_SEARCH_LIMIT, {
              status: 'draft',
            }),
          (answer) =>
            answer.results.length === 2 &&
            rowDocumentId(answer.results[0] as SearchRow) === heliographId,
          'the status filter to answer both saved drafts with the marker document first'
        );
        observe('TOOL-003-SHAPE', 'document scope filtered by status', byStatus);
        expect(byStatus.totalResults, 'the status filter answers both saved drafts').toBe(2);
        expect(
          documentIdOf(byStatus.results[0] as SearchRow),
          'the lexical hit still ranks first'
        ).toBe(heliographId);

        const notPublic = await until(
          () =>
            documentSearch(client as Client, MARKER_QUERY, DEFAULT_SEARCH_LIMIT, {
              isPublic: false,
            }),
          (answer) =>
            answer.results.length === 2 &&
            rowDocumentId(answer.results[0] as SearchRow) === heliographId,
          'isPublic false to answer both private documents with the marker document first'
        );
        observe('TOOL-003-SHAPE', 'document scope filtered by isPublic false', notPublic);
        expect(notPublic.totalResults, 'isPublic false answers both saved documents').toBe(2);
        expect(
          notPublic.results.every((row) => row.isPublic === false),
          'every answered row is private'
        ).toBe(true);

        const publicOnly = searchAnswerOf(
          await client.callTool({
            name: 'hybrid_search',
            arguments: { query: MARKER_QUERY, scope: 'documents', filters: { isPublic: true } },
          })
        );
        observe('TOOL-003-SHAPE', 'document scope filtered by isPublic true', publicOnly);
        expect(publicOnly.totalResults, 'no saved document is public').toBe(0);
        expect(publicOnly.facets, 'an empty filtered answer still carries facets').toBeDefined();

        const absentCategory = searchAnswerOf(
          await client.callTool({
            name: 'hybrid_search',
            arguments: {
              query: MARKER_QUERY,
              scope: 'documents',
              filters: { category: 'category-no-document-carries' },
            },
          })
        );
        observe('TOOL-003-SHAPE', 'document scope filtered by an absent category', absentCategory);
        expect(absentCategory.totalResults, 'the absent category answers nothing').toBe(0);
        expect(absentCategory.facets, 'the absent category still carries facets').toBeDefined();

        // ── TC-9 — filters without a scope are refused by name, never stripped.
        const unscopedFilters = await client.callTool({
          name: 'hybrid_search',
          arguments: { query: MARKER_QUERY, filters: { status: 'draft' } },
        });
        const unscopedRefusal = refusalOf(unscopedFilters);
        observe('TOOL-003-SHAPE', 'filters with no scope', unscopedRefusal);
        expect(unscopedRefusal.code, 'filters with no scope answer INVALID_INPUT').toBe(
          'INVALID_INPUT'
        );

        // ── TC-10 — both aliases answer the same rows, and neither is listed.
        const primaryIds = defaultAnswer.results.map((row) => String(row._id));
        for (const alias of ALIAS_NAMES) {
          const aliasAnswer = searchAnswerOf(
            await client.callTool({ name: alias, arguments: { query: MARKER_QUERY } })
          );
          observe('TOOL-003-SHAPE', `alias ${alias}`, aliasAnswer);
          expect(
            aliasAnswer.results.map((row) => String(row._id)),
            `${alias} answers the same row ids as hybrid_search`
          ).toEqual(primaryIds);
        }
        const listed = await client.listTools();
        const listedNames = listed.tools.map((tool) => tool.name);
        observe('TOOL-003-SHAPE', 'tools/list names', listedNames);
        expect(listedNames, 'hybrid_search is listed').toContain('hybrid_search');
        for (const alias of ALIAS_NAMES) {
          expect(listedNames, `${alias} answers but stays unlisted`).not.toContain(alias);
        }
        const hybridDefinition = listed.tools.find((tool) => tool.name === 'hybrid_search');
        expect(
          hybridDefinition?.outputSchema,
          'the listed hybrid_search row carries its outputSchema'
        ).toBeDefined();
      } finally {
        if (client !== undefined) await client.close();
        if (door !== undefined) await door.stop();
        archive.dispose();
      }

      // ── the second world: a door with no wrangler environment selected, so the
      // Worker has no AI and no VECTORIZE binding at all.
      const previewEnv = process.env.CLOUDFLARE_ENV;
      delete process.env.CLOUDFLARE_ENV;
      const bareArchive = await createLocalArchive();
      let bareDoor: Awaited<ReturnType<typeof startDoor>> | undefined;
      let bareClient: Client | undefined;
      try {
        const bareKey = issueClient(bareArchive.persistTo, 'hyb-bare', 'archive:read');
        bareDoor = await startDoor({ persistTo: bareArchive.persistTo });
        bareClient = await connectClient(bareDoor.url, bareKey);

        // ── TC-11 — a missing provider is refused by name, never answered empty.
        const bare = await bareClient.callTool({
          name: 'hybrid_search',
          arguments: { query: 'heliograph' },
        });
        const bareRefusal = refusalOf(bare);
        observe('TOOL-003-SHAPE', 'the bare door for a real query', bareRefusal);
        expect(bareRefusal.code, 'a missing provider answers ROLE_UNAVAILABLE').toBe(
          'ROLE_UNAVAILABLE'
        );
        expect(bareRefusal.message, 'the refusal names the absent binding word for word').toBe(
          'the meaning search could not reach its provider: ROLE_UNAVAILABLE the Workers AI binding is absent'
        );
        expect(bareRefusal.action, 'the refusal states what to retry word for word').toBe(
          'Retry the search. If it fails again, the embedding provider or the Vectorize index is the cause.'
        );
        expect(
          answerOf(bare).structuredContent,
          'a refused search carries no results object'
        ).toBeUndefined();

        // ── TC-12 — a whitespace query answers without embedding, even with no provider.
        const spaces = await bareClient.callTool({
          name: 'hybrid_search',
          arguments: { query: '   ' },
        });
        const spacesAnswer = answerOf(spaces);
        observe('TOOL-003-SHAPE', 'the bare door for a whitespace query', {
          isError: spacesAnswer.isError,
          structuredContent: spacesAnswer.structuredContent,
        });
        expect(spacesAnswer.isError, 'a whitespace query is not a failure').not.toBe(true);
        expect(
          structuredContentOf(spaces).totalResults,
          'a whitespace query answers totalResults 0'
        ).toBe(0);
      } finally {
        if (bareClient !== undefined) await bareClient.close();
        if (bareDoor !== undefined) await bareDoor.stop();
        bareArchive.dispose();
        if (previewEnv !== undefined) process.env.CLOUDFLARE_ENV = previewEnv;
      }
    },
    CASE_TIMEOUT_MS
  );

  it(
    'TOOL-003-GROUPING a document-scope row carries its best passage — never its last and never a sum — and which passage that is follows the query',
    async () => {
      const archive = await createLocalArchive();
      let door: Awaited<ReturnType<typeof startDoor>> | undefined;
      let client: Client | undefined;
      try {
        const key = issueClient(
          archive.persistTo,
          'hyb-group-agent',
          'archive:read,archive:write,share:manage,research:request'
        );
        door = await startDoor({ persistTo: archive.persistTo });
        client = await connectClient(door.url, key);

        // ── the fixture: one single-passage document that matches strongly, and
        // one document the door writes as four passages.
        const strong = await saveDocumentWithPassages(
          client,
          GROUPING_STRONG_TITLE,
          GROUPING_STRONG_CONTENT
        );
        const grouped = await saveDocumentWithPassages(client, GROUPING_TITLE, GROUPING_CONTENT);
        observe('TOOL-003-GROUPING', 'saved documents', { strong, grouped });
        expect(strong.passageCount, 'the storm log saves as one passage').toBe(1);
        expect(grouped.passageCount, 'the minutes save as four passages').toBe(4);

        // ── TC-1 — the storm query names only the storm log lexically, so the other
        // document's row is decided by the meaning leg alone.
        const lexical = searchAnswerOf(
          await client.callTool({ name: 'search_fts', arguments: { query: GROUPING_QUERY } })
        );
        observe('TOOL-003-GROUPING', 'search_fts for the storm query', {
          totalResults: lexical.totalResults,
          results: lexical.results,
        });
        expect(lexical.totalResults, 'the storm query names one document lexically').toBe(1);
        expect(
          String((lexical.results[0] as SearchRow)._id),
          'the one lexical hit is the storm log'
        ).toBe(strong.documentId);

        // ── TC-2 — the anchor query names one of the four passages, so that
        // passage's fused score is fixed by the lexical leg as well.
        const anchored = searchAnswerOf(
          await client.callTool({ name: 'search_fts', arguments: { query: GROUPING_ANCHOR_QUERY } })
        );
        observe('TOOL-003-GROUPING', 'search_fts for the anchor query', {
          totalResults: anchored.totalResults,
          results: anchored.results,
        });
        expect(anchored.totalResults, 'the anchor query names the four-passage document').toBe(1);
        expect(
          String((anchored.results[0] as SearchRow)._id),
          'the anchor hit is the four-passage document'
        ).toBe(grouped.documentId);

        // ── TC-3 — the documents scope, read once its rows have stopped moving.
        // The wait only absorbs Vectorize's asynchronous writes; the assertions
        // below are what the case claims.
        //
        // The reading returns nothing until the four-passage row carries the
        // passage `GROUPING_QUERY` is nearest by meaning — because a row's content
        // is its BEST SCORED passage, and a passage whose vector the meaning leg
        // has not read yet is a candidate at the tail rather than a contender
        // (`TOOL-003-VECTOR-READ-GAP`). Waiting for a stable reading that is still
        // one of the other passages would settle on an answer the index had not
        // finished describing. The claims below are unchanged: they still say which
        // passage the row carries and that it is not the last, the second or the
        // third.
        const primary = await untilStable(
          () => documentSearch(client as Client, GROUPING_QUERY),
          (answer) => {
            const first = answer.results[0];
            if (first === undefined || rowDocumentId(first) !== strong.documentId) return undefined;
            // The storm log's meaning leg has landed once it scores on both legs.
            if (Number(first.score) <= MAX_ONE_PASSAGE_SCORE) return undefined;
            const row = answer.results.find(
              (candidate) => rowDocumentId(candidate) === grouped.documentId
            );
            if (row === undefined) return undefined;
            // The grouped row's own four passages are read once its best one is in.
            if (!String(row.content).includes(GROUPING_BEST_MARKER)) return undefined;
            return JSON.stringify([String(row.content), Number(row.score), Number(first.score)]);
          },
          'hybrid_search to answer both documents with the storm log first and the four-passage row settled on its best passage'
        );
        observe('TOOL-003-GROUPING', 'documents scope for the storm query', primary);
        expect(primary.searchMethod, 'the wire searchMethod is hybrid').toBe('hybrid');
        const strongRow = primary.results[0] as SearchRow;
        expect(documentIdOf(strongRow), 'the first row is the strongly matching document').toBe(
          strong.documentId
        );
        expect(titleOf(strongRow), 'the first row is titled by its document').toBe(
          GROUPING_STRONG_TITLE
        );
        expect(
          Number(strongRow.score),
          'the storm log scores on both legs, so no passage of the other document reaches it'
        ).toBeGreaterThan(MAX_ONE_PASSAGE_SCORE);
        expect(
          Number(strongRow.score),
          'the storm log score is the k=60 fusion'
        ).toBeLessThanOrEqual(MAX_FUSED_SCORE);

        const groupedIndex = primary.results.findIndex(
          (row) => rowDocumentId(row) === grouped.documentId
        );
        expect(groupedIndex, 'the four-passage document is in the answer').toBeGreaterThan(0);
        const groupedRow = primary.results[groupedIndex] as SearchRow;
        expect(titleOf(groupedRow), 'the row is titled by its document').toBe(GROUPING_TITLE);

        // ── TC-4 — the row carries the document's best passage: the first one,
        // never the last, never the second, never the third.
        const groupedContent = String(groupedRow.content);
        expect(groupedContent, "the row content is the document's best passage").toContain(
          GROUPING_BEST_MARKER
        );
        expect(groupedContent, 'the row content is not the last passage').not.toContain(
          GROUPING_LAST_MARKER
        );
        expect(groupedContent, 'the row content is not the second passage').not.toContain(
          GROUPING_SECOND_MARKER
        );
        expect(groupedContent, 'the row content is not the third passage').not.toContain(
          GROUPING_THIRD_MARKER
        );

        // ── TC-5 — one passage's score, never the sum of the four.
        expect(Number(groupedRow.score), 'the row scores above zero').toBeGreaterThan(0);
        expect(
          Number(groupedRow.score),
          "the row carries one passage's single fused term, never a sum of them"
        ).toBeLessThanOrEqual(MAX_ONE_PASSAGE_SCORE);

        // ── TC-6 — a query that names the third passage moves the row's content
        // there: the kept passage follows the scores, never a fixed position.
        //
        // Same readiness rule as TC-3: the third passage is the row's best once its
        // vector is read, so the answer is read once that is true rather than once
        // it merely exists. The claims that follow are unchanged.
        const anchorAnswer = await until(
          () => documentSearch(client as Client, GROUPING_ANCHOR_QUERY),
          (answer) => {
            const row = answer.results.find(
              (candidate) => rowDocumentId(candidate) === grouped.documentId
            );
            return row !== undefined && String(row.content).includes(GROUPING_THIRD_MARKER);
          },
          'the anchor query to answer the four-passage document with its third passage'
        );
        observe('TOOL-003-GROUPING', 'documents scope for the anchor query', anchorAnswer);
        const anchorIndex = anchorAnswer.results.findIndex(
          (row) => rowDocumentId(row) === grouped.documentId
        );
        expect(
          anchorIndex,
          'the four-passage document answers the anchor query'
        ).toBeGreaterThanOrEqual(0);
        const anchorRow = anchorAnswer.results[anchorIndex] as SearchRow;
        const anchorContent = String(anchorRow.content);
        expect(anchorContent, 'the row content follows the query: the third passage').toContain(
          GROUPING_THIRD_MARKER
        );
        expect(anchorContent, 'the anchor answer is not the first passage').not.toContain(
          GROUPING_BEST_MARKER
        );
        expect(anchorContent, 'the anchor answer is not the last passage').not.toContain(
          GROUPING_LAST_MARKER
        );
        expect(
          anchorContent,
          'two queries answer two different best passages for one document'
        ).not.toBe(groupedContent);
        expect(
          Number(anchorRow.score),
          'the anchor score carries the lexical leg'
        ).toBeGreaterThanOrEqual(MAX_ONE_PASSAGE_SCORE);
        expect(
          Number(anchorRow.score),
          'the anchor score is the k=60 fusion, never a cosine'
        ).toBeLessThanOrEqual(MAX_FUSED_SCORE);
      } finally {
        if (client !== undefined) await client.close();
        if (door !== undefined) await door.stop();
        archive.dispose();
      }
    },
    CASE_TIMEOUT_MS
  );

  it(
    'TOOL-003-CORPUS-COVERAGE every document with a live-space embedding answers a meaning query, including the passage one page of vectors cannot reach',
    async () => {
      const archive = await createLocalArchive();
      let door: Awaited<ReturnType<typeof startDoor>> | undefined;
      let client: Client | undefined;
      try {
        const key = issueClient(
          archive.persistTo,
          'hyb-corpus-agent',
          'archive:read,archive:write,share:manage,research:request'
        );
        door = await startDoor({ persistTo: archive.persistTo });
        client = await connectClient(door.url, key);

        // ── the fixture: an archive whose live passages outnumber the vectors a
        // single meaning query can ask for, and then the two documents the
        // promise is about. The filler prose is about towers, beams and lamps, so
        // it sits nearer the meaning query than a sourdough starter does.
        let livePassages = 0;
        for (let index = 0; index < COVERAGE_FILLER_COUNT; index += 1) {
          const filler = await saveDocumentWithPassages(
            client,
            `${COVERAGE_FILLER_TITLE} ${String(index)}`,
            coverageFillerContent(index)
          );
          expect(
            filler.passageCount,
            `filler document ${String(index)} saves as ${String(COVERAGE_FILLER_PASSAGES)} passages`
          ).toBe(COVERAGE_FILLER_PASSAGES);
          livePassages += filler.passageCount;
        }
        const heliographId = await saveDocument(client, HELIOGRAPH_TITLE, HELIOGRAPH_CONTENT);
        const sourdoughId = await saveDocument(client, SOURDOUGH_TITLE, SOURDOUGH_CONTENT);
        livePassages += 2;
        observe('TOOL-003-CORPUS-COVERAGE', 'the archive the case builds', {
          fillerDocuments: COVERAGE_FILLER_COUNT,
          livePassages,
          heliographId,
          sourdoughId,
        });
        // The premise, stated as a checked fact: the corpus is larger than one
        // page of vectors, so a leg that answers from a page cannot answer it all.
        expect(
          livePassages,
          'the corpus holds more live passages than one page of vectors can return'
        ).toBeGreaterThan(MAX_ONE_PAGE_OF_VECTORS);

        // ── the promise: the decoy is a candidate and ranks below the heliograph.
        // The wait absorbs Vectorize's asynchronous writes; the assertion is what
        // the case claims. A leg that answers from one page never reaches the
        // decoy, however long the case waits, because the page is full of nearer
        // passages.
        const ranked = await until(
          () => documentSearch(client as Client, MEANING_QUERY, MAX_ONE_PAGE_OF_VECTORS),
          (answer) => {
            const ids = answer.results.map((row) => rowDocumentId(row));
            const decoyIndex = ids.indexOf(sourdoughId);
            const targetIndex = ids.indexOf(heliographId);
            return decoyIndex > 0 && targetIndex >= 0 && targetIndex < decoyIndex;
          },
          'hybrid_search to answer the decoy below the heliograph for a query that names neither'
        );
        observe('TOOL-003-CORPUS-COVERAGE', 'the meaning query over the whole corpus', {
          totalResults: ranked.totalResults,
          rows: ranked.results.length,
          heliographIndex: ranked.results.findIndex((row) => rowDocumentId(row) === heliographId),
          decoyIndex: ranked.results.findIndex((row) => rowDocumentId(row) === sourdoughId),
          firstThree: ranked.results.slice(0, 3),
          lastRow: ranked.results[ranked.results.length - 1],
        });

        const ids = ranked.results.map((row) => rowDocumentId(row));
        const targetIndex = ids.indexOf(heliographId);
        const decoyIndex = ids.indexOf(sourdoughId);
        expect(targetIndex, 'the heliograph document is a candidate').toBeGreaterThanOrEqual(0);
        expect(
          decoyIndex,
          'the sourdough decoy is a candidate: every live-space embedding is one, however low it ranks'
        ).toBeGreaterThan(targetIndex);
        // `limit` still truncates the answer, so the promise is asserted on a
        // row count the caller asked for, never on the whole corpus.
        expect(ranked.results.length, 'the answer is bounded by the limit').toBeLessThanOrEqual(
          MAX_ONE_PAGE_OF_VECTORS
        );
        const decoyRow = ranked.results[decoyIndex] as SearchRow;
        expect(titleOf(decoyRow), 'the decoy row is titled by its document').toBe(SOURDOUGH_TITLE);
        expect(
          Number(decoyRow.score),
          'the decoy carries a fused score, however low'
        ).toBeGreaterThan(0);
        expect(
          Number((ranked.results[targetIndex] as SearchRow).score),
          'the heliograph scores above the decoy'
        ).toBeGreaterThan(Number(decoyRow.score));

        // ── the other query ranks them the other way, because both are present.
        // Readiness wait, as everywhere else: the reversal is only evidence about
        // MEANING once the decoy's vector is readable, and an unread passage ranks
        // at the tail instead of scoring (`TOOL-003-VECTOR-READ-GAP`).
        const bread = await until(
          () => documentSearch(client as Client, BREAD_QUERY, MAX_ONE_PAGE_OF_VECTORS),
          (answer) => {
            const rows = answer.results.map((row) => rowDocumentId(row));
            const decoy = rows.indexOf(sourdoughId);
            const target = rows.indexOf(heliographId);
            return decoy >= 0 && target >= 0 && decoy < target;
          },
          'the bread query to rank the decoy above the heliograph over the whole corpus'
        );
        observe('TOOL-003-CORPUS-COVERAGE', 'the bread query over the whole corpus', {
          totalResults: bread.totalResults,
          decoyIndex: bread.results.findIndex((row) => rowDocumentId(row) === sourdoughId),
          heliographIndex: bread.results.findIndex((row) => rowDocumentId(row) === heliographId),
          firstRow: bread.results[0],
        });
        const breadIds = bread.results.map((row) => rowDocumentId(row));
        const breadDecoyIndex = breadIds.indexOf(sourdoughId);
        const breadTargetIndex = breadIds.indexOf(heliographId);
        expect(
          breadDecoyIndex,
          'the decoy is a candidate for the bread query too'
        ).toBeGreaterThanOrEqual(0);
        expect(
          breadTargetIndex,
          'the heliograph is a candidate for the bread query too'
        ).toBeGreaterThanOrEqual(0);
        expect(
          breadDecoyIndex,
          'the two queries rank the two documents opposite ways'
        ).toBeLessThan(breadTargetIndex);
      } finally {
        if (client !== undefined) await client.close();
        if (door !== undefined) await door.stop();
        archive.dispose();
      }
    },
    CASE_TIMEOUT_MS
  );

  it(
    'TOOL-003-FILTERED-CORPUS a filtered search answers the document the filter admits even when it sits behind a page of documents the filter drops',
    async () => {
      const archive = await createLocalArchive();
      let door: Awaited<ReturnType<typeof startDoor>> | undefined;
      let client: Client | undefined;
      try {
        const key = issueClient(
          archive.persistTo,
          'hyb-filtered-agent',
          'archive:read,archive:write,share:manage,research:request'
        );
        door = await startDoor({ persistTo: archive.persistTo });
        client = await connectClient(door.url, key);

        // ── the fixture: PUBLIC filler that outnumbers a page, one PUBLIC
        // document the query is about, and one PRIVATE document it is not. The
        // private one is the only document `isPublic: false` admits, so it is
        // the whole answer once the filter runs.
        let livePassages = 0;
        for (let index = 0; index < FILTERED_FILLER_COUNT; index += 1) {
          const filler = await saveDocumentWithPassages(
            client,
            `${COVERAGE_FILLER_TITLE} F${String(index)}`,
            coverageFillerContent(index)
          );
          expect(
            filler.passageCount,
            `filler document ${String(index)} saves as ${String(COVERAGE_FILLER_PASSAGES)} passages`
          ).toBe(COVERAGE_FILLER_PASSAGES);
          await shareDocument(client, filler.documentId);
          livePassages += filler.passageCount;
        }
        const heliographId = await saveDocument(client, HELIOGRAPH_TITLE, HELIOGRAPH_CONTENT);
        await shareDocument(client, heliographId);
        const sourdoughId = await saveDocument(client, SOURDOUGH_TITLE, SOURDOUGH_CONTENT);
        livePassages += 2;
        observe('TOOL-003-FILTERED-CORPUS', 'the archive the case builds', {
          fillerDocuments: FILTERED_FILLER_COUNT,
          livePassages,
          heliographId,
          sourdoughId,
        });
        // The premise, stated as a checked fact: the archive is larger than the
        // page a `limit: 1` search asks for, so the private document cannot be on
        // that page — it can only be answered by reading what the page did not
        // reach.
        expect(
          livePassages,
          'the corpus holds more live passages than the page a limit:1 search asks for'
        ).toBeGreaterThan(FILTERED_PAGE_FLOOR);

        // ── the unfiltered answer: both documents, the public one first. This is
        // the pass that must not change, and its poll is also the readiness
        // signal — both vectors are in the index once both documents answer.
        const unfiltered = await until(
          () => documentSearch(client as Client, MEANING_QUERY, MAX_ONE_PAGE_OF_VECTORS),
          (answer) => {
            const ids = answer.results.map((row) => rowDocumentId(row));
            return ids.indexOf(heliographId) === 0 && ids.indexOf(sourdoughId) > 0;
          },
          'hybrid_search to answer both the public heliograph and the private decoy, the public one first'
        );
        observe('TOOL-003-FILTERED-CORPUS', 'the unfiltered answer', {
          totalResults: unfiltered.totalResults,
          rows: unfiltered.results.length,
          heliographIndex: unfiltered.results.findIndex(
            (row) => rowDocumentId(row) === heliographId
          ),
          decoyIndex: unfiltered.results.findIndex((row) => rowDocumentId(row) === sourdoughId),
          firstRow: unfiltered.results[0],
        });
        const unfilteredIds = unfiltered.results.map((row) => rowDocumentId(row));
        expect(
          unfilteredIds.indexOf(heliographId),
          'the unfiltered search still ranks the public heliograph first'
        ).toBe(0);
        expect(
          unfilteredIds.indexOf(sourdoughId),
          'the unfiltered search still answers the private decoy below it'
        ).toBeGreaterThan(0);

        // ── the proof: the filter admits one document, and it is the one behind
        // the page. The poll above established that both vectors are in the
        // index, so a leg that reads the corpus the filter admits answers it on
        // this call, while a leg that counts the page's rows answers nothing.
        const privateOnly = await documentSearch(client as Client, MEANING_QUERY, 1, {
          isPublic: false,
        });
        observe(
          'TOOL-003-FILTERED-CORPUS',
          'the isPublic:false answer behind a page of public documents',
          privateOnly
        );
        expect(
          privateOnly.totalResults,
          'the isPublic:false search answers the one document the filter admits'
        ).toBe(1);
        const privateRow = privateOnly.results[0] as SearchRow;
        expect(
          documentIdOf(privateRow),
          'the answered document is the private one, not a public document the filter drops'
        ).toBe(sourdoughId);
        expect(titleOf(privateRow), 'the answered row is titled by its document').toBe(
          SOURDOUGH_TITLE
        );
        expect(privateRow.isPublic, 'the answered row is private').toBe(false);
        expect(
          privateOnly.results.map((row) => rowDocumentId(row)),
          'the public heliograph is not in the filtered answer'
        ).not.toContain(heliographId);
      } finally {
        if (client !== undefined) await client.close();
        if (door !== undefined) await door.stop();
        archive.dispose();
      }
    },
    CASE_TIMEOUT_MS
  );

  it(
    'TOOL-003-VECTOR-READ-GAP a live passage whose stored vector the read cannot return still answers, at the tail',
    async () => {
      const archive = await createLocalArchive();
      let door: Awaited<ReturnType<typeof startDoor>> | undefined;
      let client: Client | undefined;
      try {
        // ── the fixture, before the door exists: one PRIVATE document whose
        // single passage has no embedding job, so the index never holds it.
        seedUnembeddedPassage(archive.persistTo);
        const livePassages = d1Rows(
          archive.persistTo,
          `SELECT COUNT(*) AS passages FROM passages WHERE document_id = '${READ_GAP_DOCUMENT_ID}'`
        );
        const jobs = d1Rows(
          archive.persistTo,
          `SELECT COUNT(*) AS jobs FROM embedding_jobs WHERE documentId = '${READ_GAP_DOCUMENT_ID}'`
        );
        const livePassageCount = Number(livePassages[0]?.passages ?? 0);
        const embeddingJobCount = Number(jobs[0]?.jobs ?? 0);
        observe('TOOL-003-VECTOR-READ-GAP', 'the seeded passage and its missing embedding', {
          documentId: READ_GAP_DOCUMENT_ID,
          passageId: READ_GAP_PASSAGE_ID,
          livePassageCount,
          embeddingJobCount,
        });
        expect(livePassageCount, 'the seeded document has one live passage').toBe(1);
        expect(
          embeddingJobCount,
          'the seeded passage has no embedding job, so the index can never hold its vector'
        ).toBe(0);

        const key = issueClient(
          archive.persistTo,
          'hyb-read-gap-agent',
          'archive:read,archive:write,share:manage,research:request'
        );
        door = await startDoor({ persistTo: archive.persistTo });
        client = await connectClient(door.url, key);

        // ── one document the door DOES embed, so the page is not empty and the
        // completion has a live page row to compare an unread passage against. It
        // is made PUBLIC so the `isPublic: false` filter below admits exactly one
        // document: the seeded one.
        const heliographId = await saveDocument(client, HELIOGRAPH_TITLE, HELIOGRAPH_CONTENT);
        await shareDocument(client, heliographId);
        const unfiltered = await until(
          () => documentSearch(client as Client, MEANING_QUERY, MAX_ONE_PAGE_OF_VECTORS),
          (answer) => answer.results.some((row) => rowDocumentId(row) === heliographId),
          'hybrid_search to answer the document the door embedded'
        );
        observe('TOOL-003-VECTOR-READ-GAP', 'first answer after the save', unfiltered);

        // ── the invariant's first half, asserted on the FIRST answer that carries
        // the embedded document: both live documents are candidates. Before the fix
        // the unread passage had already vanished from a successful answer here —
        // `totalResults` 1, `isError` false, facets present.
        const firstIds = unfiltered.results.map((row) => rowDocumentId(row));
        expect(
          firstIds.length,
          'both live documents answer: the one whose vector was read and the one whose vector was not'
        ).toBe(2);
        expect(
          firstIds,
          'the live passage whose stored vector the read cannot return is a candidate'
        ).toContain(READ_GAP_DOCUMENT_ID);
        expect(firstIds, 'the document the door embedded is a candidate too').toContain(
          heliographId
        );

        // ── the invariant's second half: an unscored passage ranks BELOW every
        // scored one. `until` is only a readiness wait — the embedded document's
        // vector has to be readable before anything can outrank a zero — and the
        // seeded document's smallest-possible id makes the wait unambiguous: an
        // answer where IT comes first is one where both passages were unscored.
        const ranked = await until(
          () => documentSearch(client as Client, MEANING_QUERY, MAX_ONE_PAGE_OF_VECTORS),
          (answer) => {
            const ids = answer.results.map((row) => rowDocumentId(row));
            return ids.length === 2 && ids[0] === heliographId;
          },
          'hybrid_search to rank the scored document above the passage whose vector cannot be read'
        );
        observe('TOOL-003-VECTOR-READ-GAP', 'the ranked answer', ranked);
        const rankedIds = ranked.results.map((row) => rowDocumentId(row));
        expect(rankedIds[0], 'the document whose vector was read ranks first').toBe(heliographId);
        expect(
          rankedIds[rankedIds.length - 1],
          'the unread passage answers at the tail instead of vanishing from the answer'
        ).toBe(READ_GAP_DOCUMENT_ID);
        const seededRow = ranked.results[rankedIds.length - 1] as SearchRow;
        expect(titleOf(seededRow), 'the tail row is titled by its document').toBe(READ_GAP_TITLE);
        expect(seededRow.isPublic, 'the tail row reports the document private').toBe(false);
        expect(
          Number(seededRow.score),
          'the tail row carries a fused score, however low'
        ).toBeGreaterThan(0);
        expect(
          Number(seededRow.score),
          'the unread passage ranks below the passage whose vector was read'
        ).toBeLessThan(Number((ranked.results[0] as SearchRow).score));

        // ── the observed symptom, stated as a case: a filter that admits only the
        // unread passage answers it instead of an empty success.
        const privateOnly = await documentSearch(client as Client, MEANING_QUERY, 1, {
          isPublic: false,
        });
        observe(
          'TOOL-003-VECTOR-READ-GAP',
          'the isPublic:false answer for the passage the read cannot score',
          privateOnly
        );
        expect(
          privateOnly.totalResults,
          'the filter that admits only the unread passage answers it, not nothing'
        ).toBe(1);
        const privateRow = privateOnly.results[0] as SearchRow;
        expect(
          documentIdOf(privateRow),
          'the answered document is the one whose vector could not be read'
        ).toBe(READ_GAP_DOCUMENT_ID);
        expect(titleOf(privateRow), 'the answered row is titled by its document').toBe(
          READ_GAP_TITLE
        );
        expect(
          Number(privateRow.score),
          "the answered row carries one passage's single fused term"
        ).toBeLessThanOrEqual(MAX_ONE_PASSAGE_SCORE);
      } finally {
        if (client !== undefined) await client.close();
        if (door !== undefined) await door.stop();
        archive.dispose();
      }
    },
    CASE_TIMEOUT_MS
  );
});
