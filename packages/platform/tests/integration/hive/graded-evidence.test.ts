/**
 * FIX-HIVE-008-1 — a hive research run grades its own corpus evidence between CHALLENGE
 * and the gate, and the gate's floors are untouched.
 *
 * Four cases, all on the REAL stack named by `HOLO_HIVE_HOST`:
 *
 * - `refuses-an-ungrounded-corpus`  a corpus whose only source records no binding is
 *   refused at the unchanged floors, and nothing is delivered.
 * - `inserts-ground-without-touching-the-gate`  the real run's persisted plan, template
 *   version, budget and pinned role, and the shipped stage source, state no floor.
 * - `freezes-component-vocabulary`  the release's own `freezeComponents` accepts
 *   `component_<n>` and still refuses every other slug.
 * - `admits-graded-corpus-evidence`  the whole run: two recorded external sources are
 *   graded and admitted through the hive's `convergent` role, the ungrounded document is
 *   refused at grade 1, and one report and one waiting delivery are committed.
 *
 * What is real here, and never simulated: the private world from HIVE-004
 * (`openPrivateHive()` — its own home, its own survivor database in the host's
 * `fulcrum-hive-pg`, its own transient unit), the corpus written through the product's
 * own `writeDocumentCorpus` + `importBindingPackSources` + `embedRun` on the host from
 * the shipped release, the hive process started from the release's own
 * `packages/platform/src/hive/main.ts`, the operator's own `bin/holo hive run`, and the
 * host's keyed router serving `divergent`, `convergent` and `embed`.
 *
 * The unit this file installs is named after the world's home (`fulcrum-hive.<run>.service`),
 * because `holo hive run` reads exactly that unit to decide the hive is running
 * (`cli/commands/hive.ts` `hiveUnitName`). HIVE-004's `close()` removes any unit carrying
 * the run id, so a case that fails half-way still leaves nothing behind.
 *
 * No mock, no stub, no skip. The suite fails closed when `PLATFORM_IT` is not `1` or when
 * `HOLO_HIVE_HOST` is unset, naming the setting.
 *
 *   PLATFORM_IT=1 HOLO_HIVE_HOST=<machine> \
 *     pnpm vitest run --project integration \
 *     packages/platform/tests/integration/hive/graded-evidence.test.ts \
 *     -t "FIX-HIVE-008-1-admits-graded-corpus-evidence"
 */
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { EvidenceGateInputSchema } from '../../../src/research/evidence-gate.ts';
import { type HoloHiveResult, holoHive } from './harness/holo-hive';
import {
  hostFileRead,
  hostFileWrite,
  openPrivateHive,
  type PrivateHive,
} from './harness/private-hive';

const PLATFORM_IT = process.env.PLATFORM_IT === '1';
const HOST = (process.env.HOLO_HIVE_HOST ?? '').trim();

/** The locked topic: the question the sprint's gate step 7 runs. */
const TOPIC = 'What limits does SQLite FTS5 place on bm25 ranking?';

/** A run is a real mission on a real pool; give it the room the CLI gives itself. */
const RUN_TIMEOUT_MS = 30 * 60_000;
/** Every case provisions its own world, corpus, hive and run. */
const CASE_TIMEOUT_MS = 45 * 60_000;
/** A hive boots in seconds; this is the deadline before the case says it never did. */
const BOOT_DEADLINE_MS = 180_000;
/** The mission row is created by the hive's own worker, after the enqueue answers. */
const MISSION_DEADLINE_MS = 180_000;

const worlds: PrivateHive[] = [];

// ── the corpus the cases write ──────────────────────────────────────────────
//
// Each recorded external source is written TWICE on the host: once through
// `importBindingPackSources` (a real url, domain, retrieved_at and content_hash over
// `normalized_text`) and once through `writeDocumentCorpus` (the passages, under a
// `holcron://document/<id>` source row that records no provenance). Retrieval can only
// see the second; the ground stage joins them by attested content.
//
// Each title is a proposition, and each content opens with that same proposition
// followed by a blank line and its elaboration, so the claim retrieval carries (the
// source row's title) and the quote the gate verifies (the passage's first 280
// characters) state the same thing — which is what "this passage entails this claim"
// has to mean for the judge to answer the same way in both framings.

const FTS5_STATEMENT =
  'SQLite FTS5 bm25() sums one weighted term per column against the query tokens and returns a negative number, so the strongest match is the most negative value and ascending order puts it first.';
const FTS5_ELABORATION =
  'A weight of 0.0 removes a column from the ranking and a weight above 1.0 raises that column contribution. FTS5 keeps its index in shadow tables beside the virtual table, so a query that calls bm25() reads the index rather than the original text column, and the function is only available on a table whose index the query can use.';

const HNSW_STATEMENT =
  'pgvector HNSW walks a layered graph and keeps at most hnsw.ef_search candidates while it searches, so raising ef_search buys recall with latency rather than reading every row.';
const HNSW_ELABORATION =
  'Building the index takes m and ef_construction: larger m gives each node more neighbours and improves recall at the cost of memory, and ef_construction bounds how many candidates the build considers per node. A query returns the rows nearest the query vector without reading the whole table, which is why its recall is approximate and why the setting has to be chosen per workload.';

const FTS5_TEXT = `${FTS5_STATEMENT}\n\n${FTS5_ELABORATION}`;
const HNSW_TEXT = `${HNSW_STATEMENT}\n\n${HNSW_ELABORATION}`;

const D1_TITLE = 'The Cloudflare D1 row-size limit';
const D1_CONTENT = [
  'Cloudflare D1 enforces a documented maximum size for each row it stores. An insert whose row crosses the ceiling fails instead of being truncated.',
  'The same ceiling applies to a row an UPDATE produces: widening a text or blob column past it rejects the statement.',
  'Because the ceiling is per row and not per table, splitting a value across rows is the supported way to store more than one row allows.',
].join('\n\n');

/** One document the fixture writes into the corpus. */
interface CorpusDocument {
  readonly id: string;
  readonly title: string;
  readonly content: string;
  /**
   * True when the fixture clears the row's `content_hash` after the product's own writer
   * recorded it, so the row records an identity and no binding.
   */
  readonly recordsNoBinding?: boolean;
}

/** One artifact the fixture imports as recorded provenance. */
interface CorpusImport {
  readonly file: string;
  readonly title: string;
  readonly sourceUrl: string;
  readonly sourceDomain: string;
  readonly retrievedAt: string;
  readonly content: string;
}

interface CorpusFixture {
  readonly mode: 'graded' | 'ungrounded';
  readonly missionId: string;
  readonly documents: readonly CorpusDocument[];
  readonly imports: readonly CorpusImport[];
}

/** The graded world's corpus: two recorded external sources, one document that binds nothing. */
function gradedCorpus(runId: string): CorpusFixture {
  return {
    mode: 'graded',
    missionId: `fixture-${runId}`,
    documents: [
      { id: 'fixture-fts5-bm25', title: FTS5_STATEMENT, content: FTS5_TEXT },
      { id: 'fixture-pgvector-hnsw', title: HNSW_STATEMENT, content: HNSW_TEXT },
      {
        id: 'fixture-d1-row-limit',
        title: D1_TITLE,
        content: D1_CONTENT,
        // The corpus this case is about records no binding, so its third document's
        // digest is cleared after the writer recorded one.
        recordsNoBinding: true,
      },
    ],
    imports: [
      {
        file: 'note-fts5-bm25.txt',
        title: FTS5_STATEMENT,
        sourceUrl: 'https://sqlite.org/fts5.html',
        sourceDomain: 'sqlite.org',
        // No publication date is recorded: the grader's own −1 penalty applies.
        retrievedAt: '2026-01-02T03:04:05Z',
        content: FTS5_TEXT,
      },
      {
        file: 'note-pgvector-hnsw.txt',
        title: HNSW_STATEMENT,
        sourceUrl: 'https://www.postgresql.org/docs/current/pgvector.html',
        sourceDomain: 'postgresql.org',
        retrievedAt: '2026-01-02T03:04:06Z',
        content: HNSW_TEXT,
      },
    ],
  };
}

/** The ungrounded world's corpus: one document whose source row records no binding. */
function ungroundedCorpus(runId: string): CorpusFixture {
  return {
    mode: 'ungrounded',
    missionId: `fixture-${runId}`,
    documents: [
      {
        id: 'fixture-d1-row-limit',
        title: D1_TITLE,
        content: D1_CONTENT,
        recordsNoBinding: true,
      },
    ],
    imports: [],
  };
}

// ── host plumbing ───────────────────────────────────────────────────────────

function observe(name: string, observation: Record<string, unknown>): void {
  process.stdout.write(
    `FIX-HIVE-008-1 observation ${JSON.stringify({ case: name, ...observation })}\n`
  );
}

/** Blocks this thread without a timer, the way the harness does. */
function sleepSync(ms: number): void {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

/** The world's `hive.env`, as the product wrote it. */
function hiveEnv(world: PrivateHive): Map<string, string> {
  const read = hostFileRead(`${world.home}/hive.env`);
  expect(read.status, `reading ${world.home}/hive.env: ${read.stderr}`).toBe(0);
  const entries = new Map<string, string>();
  for (const line of read.stdout.split('\n')) {
    const at = line.indexOf('=');
    if (at > 0) entries.set(line.slice(0, at).trim(), line.slice(at + 1).trim());
  }
  return entries;
}

/** The world's own database URL, as `hive.env` records it. */
function databaseUrl(world: PrivateHive): string {
  const url = hiveEnv(world).get('DATABASE_URL') ?? '';
  expect(url, `${world.home}/hive.env names no DATABASE_URL`).not.toBe('');
  return url;
}

/**
 * The fixture script, written to the world's home and run there from the release with the
 * host's own `bun`. It reads the router's port and key variable from the host's fleet
 * document and the key itself from the host's own `router.env`; the key is never printed.
 * Every corpus row comes from the product's own writers, and every embedding from the
 * real `embed()` client through `embedRun`.
 */
const CORPUS_SCRIPT = `import { createHash } from 'node:crypto';
import { homedir } from 'node:os';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createSql } from './current/packages/platform/src/db/client.ts';
import { writeDocumentCorpus } from './current/packages/platform/src/etl/corpus-write.ts';
import { importBindingPackSources } from './current/packages/platform/src/fulcrum/binding-capture.ts';
import { getFleetManifest } from './current/packages/platform/src/fleet/manifest.ts';
import { embedRun } from './current/packages/platform/src/inference/embed-run.ts';
import { embed } from './current/packages/platform/src/inference/embed.ts';

const fixture = JSON.parse(readFileSync('./corpus-fixture.json', 'utf8'));
const databaseUrl = (process.env.DATABASE_URL ?? '').trim();
if (databaseUrl === '') throw new Error('corpus fixture: DATABASE_URL is not set');

const home = homedir();
const fleetDocument = JSON.parse(readFileSync(join(home, '.fleet/config.json'), 'utf8'));
const nodeId = fleetDocument.node_id;
const router = fleetDocument.fleet.nodes[nodeId].router;
const port = router.port;
const keyEnv = router.master_key_env;

const routerEnv = readFileSync(join(home, '.config/fleet/router.env'), 'utf8');
let apiKey = '';
for (const line of routerEnv.split('\\n')) {
  const at = line.indexOf('=');
  if (at > 0 && line.slice(0, at).trim() === keyEnv) apiKey = line.slice(at + 1).trim();
}
if (apiKey === '') throw new Error('corpus fixture: the router key is not in the host router env');

const base = getFleetManifest();
const manifest = {
  ...base,
  roles: { ...base.roles, embed: { ...base.roles.embed, litellmModelId: 'embed' } },
};
const endpoint = 'http://127.0.0.1:' + String(port);
const embeddingMeta = {
  embeddingDimension: 1024,
  modelId: 'embed',
  modelRevision: base.roles.embed.modelRevision,
  provider: 'fleet',
  endpoint,
};

const startedMs = Date.UTC(2026, 5, 1);
const sql = createSql(databaseUrl);
try {
  let ordinal = 0;
  for (const document of fixture.documents) {
    const written = await writeDocumentCorpus(
      sql,
      {
        id: document.id,
        title: document.title,
        content: document.content,
        created_at_ms: startedMs + ordinal,
      },
      { embeddingMeta }
    );
    // A document that records no binding: the product's own writer recorded a digest
    // over this row's identity and bytes, and the corpus this case is about records
    // none, so the digest is cleared here and the row keeps its identity alone.
    if (document.recordsNoBinding === true) {
      await sql.unsafe(
        "update sources set content_hash = null where id = '" + written.sourceId + "'::uuid"
      );
    }
    ordinal += 1;
  }

  if (fixture.imports.length > 0) {
    const artifactDir = join(process.cwd(), 'corpus-artifacts');
    mkdirSync(artifactDir, { recursive: true });
    const artifacts = [];
    for (const entry of fixture.imports) {
      const bytes = Buffer.from(entry.content, 'utf8');
      const path = join(artifactDir, entry.file);
      writeFileSync(path, bytes);
      artifacts.push({
        path,
        title: entry.title,
        sourceUrl: entry.sourceUrl,
        sourceDomain: entry.sourceDomain,
        retrievedAt: entry.retrievedAt,
        sha256: createHash('sha256').update(bytes).digest('hex'),
      });
    }
    const manifestPath = join(process.cwd(), 'corpus-import.json');
    writeFileSync(manifestPath, JSON.stringify({ schemaVersion: 1, artifacts }));
    await importBindingPackSources(sql, {
      missionId: fixture.missionId,
      manifestPath,
      label: 'fixture-corpus',
      maxOutputTokens: 512,
    });
  }

  const run = await embedRun({
    databaseUrl,
    embedFn: (value, mode) =>
      embed(value, mode, {
        skipHealth: true,
        endpointOverride: endpoint,
        apiKey,
        manifest,
        databaseUrl,
      }),
  });
  if (run.remainingNull !== 0) {
    throw new Error('corpus fixture: ' + String(run.remainingNull) + ' passages were not embedded');
  }

  const rows = await sql.unsafe(
    'select (select count(*) from sources)::text as sources, ' +
      '(select count(*) from sources where source_domain is not null)::text as domained, ' +
      "(select count(*) from sources where url like 'holocron://document/%')::text as corpus_sources, " +
      '(select count(*) from passages where embedding is not null)::text as embedded'
  );
  console.log(
    JSON.stringify({
      sources: Number(rows[0].sources),
      domained: Number(rows[0].domained),
      corpusSources: Number(rows[0].corpus_sources),
      embedded: Number(rows[0].embedded),
      processed: run.processed,
    })
  );
} finally {
  await sql.end({ timeout: 5 });
}
`;

/** Writes the fixture JSON + script on the host and runs it from the release tree. */
function writeCorpus(
  world: PrivateHive,
  fixture: CorpusFixture
): {
  sources: number;
  domained: number;
  corpusSources: number;
  embedded: number;
} {
  const home = world.home.replace(/^~\//, '');
  const fixtureWritten = hostFileWrite(
    `${world.home}/corpus-fixture.json`,
    JSON.stringify(fixture, null, 2)
  );
  expect(fixtureWritten.status, `writing the corpus fixture: ${fixtureWritten.stderr}`).toBe(0);
  const scriptWritten = hostFileWrite(`${world.home}/corpus-fixture.ts`, CORPUS_SCRIPT);
  expect(scriptWritten.status, `writing the corpus script: ${scriptWritten.stderr}`).toBe(0);

  const ran = world.hostExec(
    [
      `cd "$HOME/${home}" || exit 1`,
      'unset DATABASE_URL_OWNER',
      `DATABASE_URL=${databaseUrl(world)} bun "$HOME/${home}/corpus-fixture.ts"`,
    ].join('\n'),
    { timeoutS: 600 }
  );
  expect(ran.status, `writing the corpus on ${HOST}: ${ran.stdout}${ran.stderr}`).toBe(0);
  const printed = ran.stdout
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.startsWith('{'))
    .pop();
  expect(printed, `the corpus script printed no counts: ${ran.stdout}${ran.stderr}`).toBeDefined();
  return JSON.parse(printed ?? '{}') as {
    sources: number;
    domained: number;
    corpusSources: number;
    embedded: number;
  };
}

/**
 * The systemd user unit the hive runs as. Named after the world's home, because
 * `holo hive run` reads exactly that unit to decide the hive is running: any other name
 * would make the verb refuse `hive_not_running` on a machine whose hive is up.
 */
function hiveUnitText(world: PrivateHive, bunPath: string): string {
  const home = world.home.replace(/^~\//, '');
  return [
    '[Unit]',
    `Description=FIX-HIVE-008-1 private hive ${world.runId}`,
    '',
    '[Service]',
    'Type=simple',
    `Environment=HOLO_HIVE_HOME=%h/${home}`,
    `WorkingDirectory=%h/${home}/current`,
    `ExecStart=${bunPath} %h/${home}/current/packages/platform/src/hive/main.ts`,
    'Restart=no',
    'KillSignal=SIGTERM',
    'TimeoutStopSec=30',
    '',
    '[Install]',
    'WantedBy=default.target',
    '',
  ].join('\n');
}

/** The host's own `bun`, as the hive process runs under it. */
function hostBun(): string {
  const found = world0().hostExec('command -v bun', { timeoutS: 60 });
  expect(found.status, `finding bun on ${HOST}: ${found.stderr}`).toBe(0);
  const path = found.stdout.trim();
  expect(path, `no bun on ${HOST}`).not.toBe('');
  return path;
}

let cachedBun: string | null = null;

/** The host's bun, read once per suite. */
function bunPath(): string {
  if (cachedBun === null) cachedBun = hostBun();
  return cachedBun;
}

/** A world is needed to reach the host at all; the first case's world answers. */
function world0(): PrivateHive {
  const first = worlds[0];
  if (first !== undefined) return first;
  throw new Error('FIX_HIVE_NO_WORLD: a private world must be opened before the host is read');
}

/** Installs the unit, starts it, and waits for the hive's own boot row. */
function startHive(world: PrivateHive): void {
  // The unit lives in the host account's own systemd user directory, not in the world.
  const prepared = world.hostExec('mkdir -p "$HOME/.config/systemd/user" && echo prepared', {
    timeoutS: 60,
  });
  expect(prepared.status, `preparing the systemd user directory: ${prepared.stderr}`).toBe(0);
  const unitFile = `~/.config/systemd/user/${world.unit}`;
  const written = hostFileWrite(unitFile, hiveUnitText(world, bunPath()));
  expect(written.status, `writing ${world.unit}: ${written.stderr}`).toBe(0);

  const started = world.hostExec(
    ['systemctl --user daemon-reload', `systemctl --user enable --now '${world.unit}'`].join('\n'),
    { timeoutS: 120 }
  );
  expect(started.status, `starting ${world.unit}: ${started.stdout}${started.stderr}`).toBe(0);

  const deadline = Date.now() + BOOT_DEADLINE_MS;
  let boots = 0;
  while (Date.now() < deadline) {
    const read = world.hostPsql('select count(*)::text from hive_boots');
    boots = Number(read.stdout.trim() === '' ? '0' : read.stdout.trim());
    if (boots > 0) return;
    sleepSync(2_000);
  }
  const status = world.hostExec(
    `systemctl --user status --no-pager '${world.unit}'; journalctl --user -u '${world.unit}' -n 40 --no-pager`,
    { timeoutS: 120 }
  );
  throw new Error(
    `the hive on ${HOST} wrote no hive_boots row within ${BOOT_DEADLINE_MS} ms: ${status.stdout}${status.stderr}`
  );
}

/** One run of `bin/holo hive …` for a world, never skipping on a refusal. */
function hive(world: PrivateHive, args: readonly string[], timeoutMs: number): HoloHiveResult {
  return holoHive(args, { home: world.home, timeoutMs });
}

/** The JSON object a `holo hive` verb printed, or the failure that says why not. */
function hiveJson(result: HoloHiveResult, what: string): Record<string, unknown> {
  const text = result.stdout.trim();
  expect(text, `${what} printed nothing (exit ${result.status}): ${result.stderr}`).not.toBe('');
  const parsed = JSON.parse(text) as unknown;
  expect(typeof parsed, `${what} printed no object: ${text}`).toBe('object');
  return parsed as Record<string, unknown>;
}

/** The single row a `select` answered, or '' when it answered none. */
function psqlOne(world: PrivateHive, sql: string): string {
  const read = world.hostPsql(sql);
  expect(read.status, `psql on ${world.databaseName}: ${read.stderr}`).toBe(0);
  return read.stdout.trim();
}

/** The mission run row of one local run, as the private database holds it. */
interface MissionRow {
  readonly id: string;
  readonly template_version: string;
  readonly status: string;
  readonly compiled_plan: Array<{
    stageKey: string;
    stageKind: string;
    executorRef: string;
    inputSchemaRef: string;
    inputSchemaVersion: number;
    outputSchemaRef: string;
    outputSchemaVersion: number;
    boundRole: string | null;
  }>;
  readonly budget_policy: Record<string, unknown>;
  readonly role_resolution: Record<string, { role?: string }>;
}

/** Reads one mission run by its idempotency key (the local run id), or null. */
function readMission(world: PrivateHive, localRunId: string): MissionRow | null {
  const raw = psqlOne(
    world,
    `select json_build_object(
      'id', id::text,
      'template_version', template_version,
      'status', status,
      'compiled_plan', compiled_plan_json,
      'budget_policy', budget_policy_json,
      'role_resolution', role_resolution_json
    )::text from mission_runs where idempotency_key = '${localRunId}'`
  );
  if (raw === '') return null;
  return JSON.parse(raw) as MissionRow;
}

/** Waits for the hive's worker to create the mission run for one local run id. */
function awaitMission(world: PrivateHive, localRunId: string): MissionRow {
  const deadline = Date.now() + MISSION_DEADLINE_MS;
  while (Date.now() < deadline) {
    const mission = readMission(world, localRunId);
    if (mission !== null) return mission;
    sleepSync(2_000);
  }
  throw new Error(
    `the hive on ${HOST} created no mission_runs row for ${localRunId} within ${MISSION_DEADLINE_MS} ms`
  );
}

/** The gate stage's committed output for one mission run, as the gate handed it on. */
interface GateOutput {
  admitted?: boolean;
  reason?: string;
  missingComponents?: string[];
  independentSourceCount?: number;
  admittedEvidenceIds?: string[];
  rejectedEvidenceIds?: string[];
  evidence?: {
    gradeFloor?: number;
    entailmentFloor?: number;
    independentSourceFloor?: number;
    claims?: Array<{ id: string; text: string; component: string }>;
    evidence?: Array<{
      id: string;
      claimId: string;
      component: string;
      sourceId: string;
      quote: string;
      grade: number;
      entailment: number;
      disconfirmationResolved: boolean;
    }>;
  };
}

/** The gate payload a suspended run recorded in its `research_gate_pending` event. */
function pendingGate(world: PrivateHive): GateOutput {
  const raw = psqlOne(
    world,
    `select (payload_json -> 'gate')::text from mission_events
      where event_type = 'research_gate_pending'
      order by event_index desc limit 1`
  );
  expect(raw, 'no research_gate_pending event was recorded').not.toBe('');
  return JSON.parse(raw) as GateOutput;
}

/** The committed gate stage's output, which is what an admitted run records. */
function committedGate(world: PrivateHive): GateOutput {
  const raw = psqlOne(
    world,
    `select output_json::text from mission_stage_runs
      where stage_kind = 'research.gate@1' and status = 'committed'
      order by stage_index desc limit 1`
  );
  expect(raw, 'the gate stage never committed').not.toBe('');
  return JSON.parse(raw) as GateOutput;
}

/** Every `sources` row a gate payload's evidence names, keyed by source id. */
function sourceDomains(world: PrivateHive, sourceIds: readonly string[]): Map<string, boolean> {
  const list = [...new Set(sourceIds)].map((id) => `'${id}'`).join(', ');
  const raw = psqlOne(
    world,
    `select coalesce(json_object_agg(id::text, source_domain is not null)::text, '{}')
      from sources where id::text in (${list})`
  );
  return new Map(Object.entries(JSON.parse(raw) as Record<string, boolean>));
}

/** The host router's pool, from the host's own fleet document. */
function routerPool(world: PrivateHive): string[] {
  const read = hostFileRead('~/.fleet/config.json');
  expect(read.status, `reading the host's fleet document: ${read.stderr}`).toBe(0);
  const document = JSON.parse(read.stdout) as {
    node_id?: string;
    fleet?: { nodes?: Record<string, { router?: { node_set?: string[] } }> };
  };
  const nodeId = document.node_id ?? '';
  const pool = document.fleet?.nodes?.[nodeId]?.router?.node_set ?? [];
  expect(pool.length, 'the host fleet document names no router pool').toBeGreaterThan(0);
  return pool;
}

/** Every stage of one mission run, as one line each, for a failure's own account. */
function stageLines(world: PrivateHive, localRunId: string): string[] {
  const raw = psqlOne(
    world,
    `select coalesce(string_agg(
        stage_index::text || ':' || stage_kind || ':' || status || ':' ||
        coalesce(error_code, '') || ':' || coalesce(error_message, ''), ' | '
        order by stage_index), '')
      from mission_stage_runs
      where run_id = (select id from mission_runs where idempotency_key = '${localRunId}')`
  );
  return raw === '' ? [] : raw.split(' | ');
}

/** What one run did, in the terms a failing case has to report. */
function diagnose(world: PrivateHive, localRunId: string): Record<string, unknown> {
  const mission = readMission(world, localRunId);
  const pending = psqlOne(
    world,
    `select coalesce((payload_json -> 'gate')::text, '') from mission_events
      where event_type = 'research_gate_pending'
      order by event_index desc limit 1`
  );
  const telemetry = psqlOne(
    world,
    `select coalesce(json_agg(json_build_object(
        'role', role, 'step', step_id, 'status', status,
        'model_id', model_id, 'served_by', served_by, 'tokens', total_tokens,
        'error', coalesce(error_code, '')
      ))::text, '[]') from inference_telemetry`
  );
  return {
    missionStatus: mission?.status ?? null,
    stages: stageLines(world, localRunId),
    pendingGate: pending === '' ? null : (JSON.parse(pending) as unknown),
    telemetry: JSON.parse(telemetry) as unknown,
    usage: psqlOne(
      world,
      `select coalesce(usage_json::text, '{}') from mission_runs where idempotency_key = '${localRunId}'`
    ),
    hiveRun: psqlOne(
      world,
      `select status || '|' || coalesce(error_code, '') from hive_runs where local_run_id = '${localRunId}'::uuid`
    ),
  };
}

describe('FIX-HIVE-008-1 — a hive run grades its own corpus evidence before the gate', () => {
  beforeAll(() => {
    if (!PLATFORM_IT) {
      throw new Error(
        'PLATFORM_IT=1 is required: these cases run a real hive research run on the real hive host against a private survivor database and the host router, and never skip.'
      );
    }
    if (HOST === '') {
      throw new Error(
        'HOLO_HIVE_HOST is not set: name the hive host (its Herdr machine name, or `local`) so the cases can reach it.'
      );
    }
  });

  afterAll(() => {
    for (const world of worlds) {
      try {
        world.close();
      } catch (error) {
        process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
      }
    }
  }, 900_000);

  it(
    'FIX-HIVE-008-1-refuses-an-ungrounded-corpus',
    async () => {
      const world = openPrivateHive({ seed: false });
      worlds.push(world);

      const counts = writeCorpus(world, ungroundedCorpus(world.runId));
      expect(counts.sources, 'the ungrounded corpus holds one source').toBe(1);
      expect(counts.domained, 'that source records no domain').toBe(0);
      expect(counts.embedded, 'its passage carries an embedding').toBeGreaterThanOrEqual(1);
      expect(psqlOne(world, 'select count(*)::text from hive_runs'), 'no run yet').toBe('0');

      startHive(world);
      expect(psqlOne(world, 'select count(*)::text from hive_boots')).toBe('1');

      const run = hive(world, ['run', TOPIC], RUN_TIMEOUT_MS);
      const answered = hiveJson(run, 'holo hive run on the ungrounded corpus');
      expect(answered.status, `the ungrounded run ended ${String(answered.status)}`).toBe('failed');
      const localRunId = String(answered.localRunId ?? '');
      expect(localRunId).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i);

      // ── TC-7: suspended at the gate, and the same refusal as before ──
      const mission = awaitMission(world, localRunId);
      expect(mission.status).toBe('suspended');
      expect(
        psqlOne(
          world,
          `select status from mission_stage_runs where stage_kind = 'research.gate@1' order by stage_index desc limit 1`
        ),
        'the gate stage is the pending one'
      ).toBe('pending');

      const gate = pendingGate(world);
      expect(gate.admitted).toBe(false);
      expect(gate.reason).toBe('missing required components: durable-evidence');
      expect(gate.missingComponents).toEqual(['durable-evidence']);
      expect(gate.independentSourceCount).toBe(0);

      // ── TC-8: every row carries the honest floor, and the floors are the schema's ──
      const rows = gate.evidence?.evidence ?? [];
      expect(rows.length, 'the corpus produced at least one evidence row').toBeGreaterThanOrEqual(
        1
      );
      for (const row of rows) {
        expect({ id: row.id, grade: row.grade, entailment: row.entailment }).toEqual({
          id: row.id,
          grade: 1,
          entailment: 0,
        });
        expect({ id: row.id, resolved: row.disconfirmationResolved }).toEqual({
          id: row.id,
          resolved: false,
        });
      }
      expect(gate.evidence?.gradeFloor).toBe(3);
      expect(gate.evidence?.entailmentFloor).toBe(0.8);
      expect(gate.evidence?.independentSourceFloor).toBe(2);

      // ── F-3: those floors are `EvidenceGateInputSchema`'s own, not a second statement ──
      // The retrieval mapper and the standing-provisional builder pass no floor, so the
      // numbers in the persisted payload can only come from the schema's defaults. Read
      // the schema twice: once as the value the defaults hold, once against the payload.
      const schemaFloors = EvidenceGateInputSchema.parse({
        claims: [],
        evidence: [],
        requiredComponents: ['durable-evidence'],
      });
      expect({
        gradeFloor: schemaFloors.gradeFloor,
        entailmentFloor: schemaFloors.entailmentFloor,
        independentSourceFloor: schemaFloors.independentSourceFloor,
      }).toEqual({ gradeFloor: 3, entailmentFloor: 0.8, independentSourceFloor: 2 });
      expect({
        gradeFloor: gate.evidence?.gradeFloor,
        entailmentFloor: gate.evidence?.entailmentFloor,
        independentSourceFloor: gate.evidence?.independentSourceFloor,
      }).toEqual({
        gradeFloor: schemaFloors.gradeFloor,
        entailmentFloor: schemaFloors.entailmentFloor,
        independentSourceFloor: schemaFloors.independentSourceFloor,
      });
      // And the shipped mission runtime — the file that builds this payload — carries no
      // floor assignment at all, so no builder can outrun the schema's single statement.
      const shippedRuntime = hostFileRead(
        `${world.home}/current/packages/platform/src/mission/runtime.ts`
      );
      expect(shippedRuntime.status, `reading the shipped runtime: ${shippedRuntime.stderr}`).toBe(
        0
      );
      for (const forbidden of ['gradeFloor:', 'entailmentFloor:', 'independentSourceFloor:']) {
        expect({
          forbidden,
          occurrences: shippedRuntime.stdout.split(forbidden).length - 1,
        }).toEqual({ forbidden, occurrences: 0 });
      }

      // ── TC-9: nothing delivered, and the run says why it stopped ──
      expect(psqlOne(world, 'select count(*)::text from hive_delivery_outbox')).toBe('0');
      expect(psqlOne(world, 'select count(*)::text from hive_artifacts')).toBe('0');
      const failed = psqlOne(
        world,
        `select status || '|' || coalesce(error_code, '') from hive_runs where local_run_id = '${localRunId}'::uuid`
      );
      expect(failed.startsWith('failed|')).toBe(true);
      expect(failed.slice('failed|'.length).length).toBeGreaterThan(0);

      // The survivor set carries no device graph: the probe could not have reached one.
      const deviceTables = psqlOne(
        world,
        `select count(*)::text from information_schema.tables
          where table_schema = 'public' and table_name in ('documents', 'etl_stage', 'convex_id_map')`
      );
      expect(deviceTables).toBe('0');

      observe('FIX-HIVE-008-1-refuses-an-ungrounded-corpus', {
        host: HOST,
        world: world.runId,
        localRunId,
        missionStatus: mission.status,
        gate: { admitted: gate.admitted, reason: gate.reason, rows },
        floors: {
          gradeFloor: gate.evidence?.gradeFloor,
          entailmentFloor: gate.evidence?.entailmentFloor,
          independentSourceFloor: gate.evidence?.independentSourceFloor,
        },
        outbox: 0,
        artifacts: 0,
        hiveRun: failed,
      });
    },
    CASE_TIMEOUT_MS
  );

  it(
    'FIX-HIVE-008-1-inserts-ground-without-touching-the-gate',
    async () => {
      const world = openPrivateHive({ seed: false });
      worlds.push(world);

      writeCorpus(world, gradedCorpus(world.runId));
      startHive(world);

      const enqueued = hiveJson(
        hive(world, ['run', '--enqueue', TOPIC], 300_000),
        'holo hive run --enqueue'
      );
      expect(enqueued.status).toBe('queued');
      const localRunId = String(enqueued.localRunId ?? '');

      const mission = awaitMission(world, localRunId);

      // ── TC-10: eight stages, ground between challenge and gate, the gate unchanged ──
      const keys = mission.compiled_plan.map((stage) => stage.stageKey);
      expect(keys).toEqual([
        'plan',
        'retrieve',
        'extract',
        'assay',
        'challenge',
        'ground',
        'gate',
        'commit',
      ]);
      const ground = mission.compiled_plan.find((stage) => stage.stageKey === 'ground');
      const gate = mission.compiled_plan.find((stage) => stage.stageKey === 'gate');
      expect(ground).toBeDefined();
      expect({
        executor: ground?.executorRef,
        kind: ground?.stageKind,
        inRef: ground?.inputSchemaRef,
        inVersion: ground?.inputSchemaVersion,
        outRef: ground?.outputSchemaRef,
        outVersion: ground?.outputSchemaVersion,
      }).toEqual({
        executor: 'builtin.research-ground@1',
        kind: 'research.ground@1',
        inRef: 'mission.research.challenge.output',
        inVersion: 1,
        outRef: 'mission.research.challenge.output',
        outVersion: 1,
      });
      expect({
        executor: gate?.executorRef,
        inRef: gate?.inputSchemaRef,
        outRef: gate?.outputSchemaRef,
      }).toEqual({
        executor: 'evidence-gate',
        inRef: 'mission.research.challenge.output',
        outRef: 'mission.research.gate.output',
      });

      // ── TC-11: the version row, the budget and the pinned role ──
      expect(mission.template_version).toBe('1.0.8');
      expect(
        psqlOne(
          world,
          `select count(*)::text from mission_template_versions
            where template_key = 'evidence-research' and version = '1.0.8'`
        ),
        'a mission_template_versions row for 1.0.8 exists'
      ).toBe('1');
      expect(mission.budget_policy.wallMs).toBe(1_440_000);
      expect(mission.budget_policy.maxSteps).toBe(12);
      expect(mission.role_resolution.ground?.role).toBe('convergent');

      // ── TC-12: the shipped stage states no floor and imports no web or fulcrum search,
      //    keeps the decoys on, and keeps the in-memory probe store ──
      const shipped = hostFileRead(
        `${world.home}/current/packages/platform/src/mission/corpus-ground.ts`
      );
      expect(shipped.status, `reading the shipped stage: ${shipped.stderr}`).toBe(0);
      const source = shipped.stdout;
      expect(source.length, 'the shipped stage has content').toBeGreaterThan(1_000);
      for (const forbidden of [
        'gradeFloor:',
        'entailmentFloor:',
        'independentSourceFloor:',
        'ladderSearch',
        "from '../web/",
        "from '../fulcrum/",
        // The judged batch keeps `scoreEntailmentBatch`'s decoys at their default: a
        // stage that could switch them off would let a discarded batch be retried into
        // an admission.
        'injectDecoys',
        'decoys:',
        // The probe store is the in-memory one, so a corpus read can never become a
        // `research_web_calls` row under a provider that table admits.
        'createSqlDisconfirmProbeStore',
      ]) {
        expect({ forbidden, occurrences: source.split(forbidden).length - 1 }).toEqual({
          forbidden,
          occurrences: 0,
        });
      }

      observe('FIX-HIVE-008-1-inserts-ground-without-touching-the-gate', {
        host: HOST,
        world: world.runId,
        localRunId,
        stages: keys,
        ground,
        gateEntry: gate,
        templateVersion: mission.template_version,
        budget: mission.budget_policy,
        groundRole: mission.role_resolution.ground,
        shippedStageBytes: source.length,
      });
    },
    CASE_TIMEOUT_MS
  );

  it(
    'FIX-HIVE-008-1-freezes-component-vocabulary',
    async () => {
      const world = openPrivateHive({ seed: false });
      worlds.push(world);

      const accepted = ['component_1', 'component_2', 'component_64'];
      const refused = ['Bad_Slug', '', '-leading-dash', 'component_', 'component_1x'];

      // The release's OWN module, read through the host's bun: nothing re-implemented here.
      const probe = `import { freezeComponents } from './current/packages/platform/src/research/components.ts';
const accepted = ${JSON.stringify(accepted)};
const refused = ${JSON.stringify(refused)};
const lines = [];
try {
  const frozen = freezeComponents(accepted);
  lines.push(JSON.stringify({ case: 'accepted', components: frozen.components, hash: frozen.hash }));
} catch (error) {
  lines.push(JSON.stringify({ case: 'accepted', threw: error instanceof Error ? error.message : String(error) }));
}
try {
  const durable = freezeComponents(['durable-evidence']);
  lines.push(JSON.stringify({ case: 'durable', components: durable.components, hash: durable.hash }));
} catch (error) {
  lines.push(JSON.stringify({ case: 'durable', threw: error instanceof Error ? error.message : String(error) }));
}
for (const slug of refused) {
  try {
    freezeComponents([slug]);
    lines.push(JSON.stringify({ case: 'refused', slug, froze: true }));
  } catch (error) {
    lines.push(JSON.stringify({ case: 'refused', slug, threw: error instanceof Error ? error.message : String(error) }));
  }
}
console.log(lines.join('\\n'));
`;
      const written = hostFileWrite(`${world.home}/component-probe.ts`, probe);
      expect(written.status, `writing the component probe: ${written.stderr}`).toBe(0);

      const home = world.home.replace(/^~\//, '');
      const ran = world.hostExec(`cd "$HOME/${home}" && bun "$HOME/${home}/component-probe.ts"`, {
        timeoutS: 300,
      });
      expect(ran.status, `running freezeComponents on ${HOST}: ${ran.stdout}${ran.stderr}`).toBe(0);

      const answers = ran.stdout
        .split('\n')
        .map((line) => line.trim())
        .filter((line) => line.startsWith('{'))
        .map((line) => JSON.parse(line) as Record<string, unknown>);
      const byCase = (name: string): Record<string, unknown> | undefined =>
        answers.find((answer) => answer.case === name);

      // ── TC-13: component_<n> and durable-evidence are frozen, with a 64-hex hash ──
      const frozenAccepted = byCase('accepted');
      expect(
        frozenAccepted?.threw,
        `freezeComponents(${JSON.stringify(accepted)}) threw`
      ).toBeUndefined();
      expect(frozenAccepted?.components).toEqual([...accepted].sort());
      expect(String(frozenAccepted?.hash ?? '')).toMatch(/^[0-9a-f]{64}$/);
      const frozenDurable = byCase('durable');
      expect(frozenDurable?.threw, "freezeComponents(['durable-evidence']) threw").toBeUndefined();
      expect(frozenDurable?.components).toEqual(['durable-evidence']);
      expect(String(frozenDurable?.hash ?? '')).toMatch(/^[0-9a-f]{64}$/);

      // ── TC-14: every other slug still throws, and freezes nothing ──
      const refusals = answers.filter((answer) => answer.case === 'refused');
      expect(refusals.map((answer) => answer.slug)).toEqual(refused);
      for (const refusal of refusals) {
        expect({ slug: refusal.slug, froze: refusal.froze ?? false }).toEqual({
          slug: refusal.slug,
          froze: false,
        });
        expect(String(refusal.threw ?? '')).toContain('invalid component slug');
      }

      observe('FIX-HIVE-008-1-freezes-component-vocabulary', {
        host: HOST,
        world: world.runId,
        accepted: frozenAccepted,
        durable: frozenDurable,
        refusals,
      });
    },
    CASE_TIMEOUT_MS
  );

  it(
    'FIX-HIVE-008-1-admits-graded-corpus-evidence',
    async () => {
      const world = openPrivateHive({ seed: false });
      worlds.push(world);

      // ── the fixture: five sources, two of them recorded provenance ──
      const counts = writeCorpus(world, gradedCorpus(world.runId));
      expect(counts.sources, 'three corpus documents and two imported provenance rows').toBe(5);
      expect(counts.domained, 'exactly two rows record a domain').toBe(2);
      expect(
        counts.corpusSources,
        'the corpus documents carry holocron:// source rows of their own'
      ).toBe(3);
      expect(counts.embedded, 'every passage carries an embedding').toBeGreaterThanOrEqual(3);
      expect(psqlOne(world, 'select count(*)::text from hive_runs')).toBe('0');
      expect(psqlOne(world, 'select count(*)::text from hive_artifacts')).toBe('0');
      expect(psqlOne(world, 'select count(*)::text from hive_delivery_outbox')).toBe('0');

      startHive(world);
      expect(psqlOne(world, 'select count(*)::text from hive_boots')).toBe('1');

      // ── the real operator run, timed ──
      const startedAt = Date.now();
      const run = hive(world, ['run', TOPIC], RUN_TIMEOUT_MS);
      const elapsedMs = Date.now() - startedAt;
      const answered = hiveJson(run, 'holo hive run');
      const localRunId = String(answered.localRunId ?? '');
      const diagnosis = diagnose(world, localRunId);
      observe('FIX-HIVE-008-1-admits-graded-corpus-evidence-diagnosis', {
        host: HOST,
        world: world.runId,
        localRunId,
        elapsedMs,
        answered,
        diagnosis,
      });
      expect(
        run.status,
        `holo hive run said: ${run.stdout}${run.stderr}\n${JSON.stringify(diagnosis, null, 2)}`
      ).toBe(0);

      // ── TC-1: finished, in time, on the hive's own record ──
      expect(answered.status).toBe('finished');
      expect(elapsedMs).toBeLessThan(25 * 60_000);
      expect(
        psqlOne(world, `select status from hive_runs where local_run_id = '${localRunId}'::uuid`)
      ).toBe('finished');

      // ── TC-2: one report whose digest is of its own bytes, one waiting delivery ──
      const artifact = psqlOne(
        world,
        [
          'select count(*)::text from hive_artifacts',
          "where kind = 'report' and octet_length(bytes) > 0",
          "and sha256 = encode(sha256(bytes), 'hex')",
        ].join(' ')
      );
      expect(artifact).toBe('1');

      // The delivery is `waiting` and its own loop's first attempt has been recorded.
      // DLV-001 makes a due entry's first attempt within one 5-second tick of the
      // commit, and this world points the archive at a dead address, so the row's
      // `reason` reaches `ARCHIVE_UNREACHABLE` and `attempts` reaches 1 on a loop that
      // ran. `attempts` is therefore a fact about the loop, not a constant: read it
      // after waiting for the first attempt instead of racing it, so a hive whose loop
      // never ran (which leaves `reason` null and `attempts` 0 forever) fails here.
      const outboxQuery = (): string =>
        psqlOne(
          world,
          `select count(*)::text || '|' || min(status) || '|' || min(reason) || '|' ||
             min(attempts)::text
             from hive_delivery_outbox where local_run_id = '${localRunId}'::uuid`
        );
      const attemptDeadline = Date.now() + 15_000;
      let outbox = outboxQuery();
      while (Date.now() < attemptDeadline && Number(outbox.split('|')[3] ?? '0') < 1) {
        sleepSync(1_000);
        outbox = outboxQuery();
      }
      const [outboxRows, outboxStatus, outboxReason, outboxAttempts] = outbox.split('|');
      expect({ rows: outboxRows, status: outboxStatus, reason: outboxReason }).toEqual({
        rows: '1',
        status: 'waiting',
        reason: 'ARCHIVE_UNREACHABLE',
      });
      expect(
        Number(outboxAttempts),
        `the delivery loop attempted the dead archive address: ${outbox}`
      ).toBeGreaterThanOrEqual(1);
      // The row is the delivery the run committed, not a different one.
      const printedDeliveryId = String(answered.deliveryId ?? '');
      expect(printedDeliveryId, 'holo hive run printed a deliveryId').toMatch(
        /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
      );
      const deliveryId = psqlOne(
        world,
        `select delivery_id::text from hive_delivery_outbox where local_run_id = '${localRunId}'::uuid`
      );
      expect(deliveryId, 'the outbox row carries the delivery id the run printed').toBe(
        printedDeliveryId
      );

      // ── TC-3: the gate admitted, on two independent recorded sources ──
      const gate = committedGate(world);
      expect(gate.admitted).toBe(true);
      expect(gate.independentSourceCount).toBe(2);
      const evidenceRows = gate.evidence?.evidence ?? [];
      expect(evidenceRows.length).toBeGreaterThanOrEqual(3);
      const domains = sourceDomains(
        world,
        evidenceRows.map((row) => row.sourceId)
      );
      const groundedIds = evidenceRows
        .filter((row) => domains.get(row.sourceId) === true)
        .map((row) => row.id);
      const ungroundedIds = evidenceRows
        .filter((row) => domains.get(row.sourceId) !== true)
        .map((row) => row.id);
      expect(groundedIds.length, 'two rows are grounded in recorded provenance').toBe(2);
      expect(ungroundedIds.length, 'one row records nothing').toBe(1);
      expect([...(gate.admittedEvidenceIds ?? [])].sort()).toEqual([...groundedIds].sort());
      expect([...(gate.rejectedEvidenceIds ?? [])].sort()).toEqual([...ungroundedIds].sort());

      // ── TC-4: each admitted row at the floor's own arithmetic, the refused row at 1 ──
      for (const row of evidenceRows.filter((candidate) => groundedIds.includes(candidate.id))) {
        expect({ id: row.id, grade: row.grade, entailment: row.entailment }).toEqual({
          id: row.id,
          grade: 3,
          entailment: 0.9,
        });
        expect(row.disconfirmationResolved).toBe(true);
      }
      for (const row of evidenceRows.filter((candidate) => ungroundedIds.includes(candidate.id))) {
        expect({ id: row.id, grade: row.grade, entailment: row.entailment }).toEqual({
          id: row.id,
          grade: 1,
          entailment: 0,
        });
        expect(row.disconfirmationResolved).toBe(false);
      }

      // ── TC-5: every admitted entailment rests on recorded convergent calls ──
      const pool = routerPool(world);
      const telemetry = psqlOne(
        world,
        `select coalesce(json_agg(json_build_object(
            'role', t.role, 'model_id', t.model_id, 'served_by', t.served_by,
            'status', t.status, 'total_tokens', t.total_tokens
          ))::text, '[]')
          from inference_telemetry t
          join mission_stage_runs s on s.id::text = t.step_id
          where s.stage_kind = 'research.ground@1'`
      );
      const calls = JSON.parse(telemetry) as Array<{
        role: string;
        model_id: string | null;
        served_by: string | null;
        status: string;
        total_tokens: number;
      }>;
      const convergent = calls.filter(
        (call) => call.role === 'convergent' && call.status === 'success'
      );
      expect(
        convergent.length,
        `at least two judged calls per admitted row: ${JSON.stringify(calls)}`
      ).toBeGreaterThanOrEqual(2 * groundedIds.length);
      for (const call of convergent) {
        expect({
          model: Boolean(call.model_id),
          pool: pool.includes(String(call.served_by)),
        }).toEqual({ model: true, pool: true });
      }
      const groundTokens = calls.reduce((sum, call) => sum + call.total_tokens, 0);

      // ── TC-6: the probe searched the corpus and only the corpus ──
      expect(
        psqlOne(
          world,
          "select count(*)::text from research_web_calls where branch_id like 'disconfirm:%'"
        )
      ).toBe('0');

      // The mission's own budget record, for the token figure the template keeps.
      const usage = psqlOne(
        world,
        `select coalesce(usage_json::text, '{}') from mission_runs where idempotency_key = '${localRunId}'`
      );

      observe('FIX-HIVE-008-1-admits-graded-corpus-evidence', {
        host: HOST,
        world: world.runId,
        localRunId,
        elapsedMs,
        corpus: counts,
        gate: {
          admitted: gate.admitted,
          independentSourceCount: gate.independentSourceCount,
          admittedEvidenceIds: gate.admittedEvidenceIds,
          rejectedEvidenceIds: gate.rejectedEvidenceIds,
          reason: gate.reason,
        },
        evidenceRows,
        convergentCalls: convergent.length,
        groundTokens,
        usage,
        outbox: {
          row: outbox,
          attempts: Number(outboxAttempts),
          reason: outboxReason,
          deliveryId,
          printedDeliveryId,
        },
        artifact,
        pool,
      });
    },
    CASE_TIMEOUT_MS
  );
});
