/**
 * HIVE-008 — `holo hive start` and `holo hive stop` act on the hive's own systemd
 * user unit on its host, and a stop holds until the operator starts it.
 *
 * Three cases, each on its own private world from HIVE-004's `openPrivateHive()`,
 * each driving the REAL operator CLI `bin/holo` as a subprocess (through
 * HIVE-004's `holoHive`) against the REAL host named by `HOLO_HIVE_HOST`, reached
 * through the REAL Herdr client `hc`:
 *
 * - `FLOW-HIVE01-lifecycle-independent` (AC-1, TC-1..TC-3, TC-9, TC-10): a private
 *   hive started from release `<run>-a` with one finished run waiting is stopped,
 *   updated to `<run>-b` and started again. Those three operator-side commands run
 *   inside a `sandbox-exec` profile that allows Unix sockets and name lookups and
 *   denies every outbound TCP connection except to port 22 — the Herdr channel to
 *   the host. Every host-side command they run goes through a test-side `hc`
 *   wrapper that inserts
 *   `strace -f -e trace=connect,sendto,sendmsg -o <home>/trace/<step>.<n>` after
 *   the `--` of every `hc exec`; the case reads those trace files back through
 *   Herdr and fails on any inet or inet6 address outside loopback. A control
 *   `curl` on the host to the host's own non-loopback address proves the oracle
 *   catches one.
 * - `HIVE-CRASH-RESTART` (AC-2, TC-4..TC-6): `kill -9` on the hive's `MainPID`
 *   brings a new pid back under the unit's own `Restart=always`; a stop then holds
 *   for 20 s with the unit `disabled`; a second stop says nothing changed; a start
 *   brings the hive back.
 * - `HIVE-START-REFUSES-ROUTER` (AC-3, TC-7, TC-8): a never-started world whose
 *   home's fleet document copy names a loopback port nothing listens on, then the
 *   port of a stock `python3 -m http.server`, is refused by name, and nothing is
 *   installed, enabled or started.
 *
 * Two mechanisms this file relies on, stated because neither is obvious:
 *
 * 1. `bin/holo` is a `#!/usr/bin/env bash` script, so `spawnSync(HOLO_BIN)` asks
 *    `/usr/bin/env` for `bash` on the PATH it is given. A `bash` shim first on
 *    that PATH therefore runs the whole CLI — and the release script, which this
 *    case also starts through `bash` — inside `sandbox-exec`, without changing the
 *    product or the harness.
 * 2. `strace` writes to its own `-o` file, passes the traced program's stdout and
 *    stderr through untouched, and exits with the traced program's code, so the
 *    product sees exactly what it would see without it.
 *
 * No mock, no stub, no skip. The suite fails closed when `PLATFORM_IT` is not `1`,
 * when `HOLO_HIVE_HOST` is unset, when the host is `local` (the tracing wrapper's
 * channel is Herdr's), and when the machine running it has no `sandbox-exec`.
 *
 * The two cases that need "1 run finished with `holo hive run`, waiting" write their
 * fixture's corpus themselves (see "the corpus the two run-bearing fixtures hold"
 * below): three documents through `writeDocumentCorpus`, two of them also imported
 * through `importBindingPackSources` so their `sources` rows record a real url,
 * domain and content hash. Without recorded provenance the mission's ground stage
 * grades every row at 1 and the gate refuses the run, which is FIX-HIVE-008-1's
 * correct behaviour and would leave no delivery to follow.
 *
 * That gate ends in a model call, the entailment judge on the `convergent` role, so
 * one refusal is a refusal of that reading rather than a property of the corpus.
 * The waiting delivery is therefore seeded with a bounded retry (see
 * `seedWaitingDelivery`): every refusal is recorded with the gate's own code, and a
 * world whose every attempt is refused fails naming those codes. No assertion about
 * stop, release, start, the unit or the traces is relaxed by it.
 *
 * The flow case also writes the flow's declared artifact
 * (`.tmp/sprint-03-fulcrum-runs-on-its-own/e2e-evidence/FLOW-HIVE01-lifecycle-independent.json`),
 * because `run_flow.py` reports `artifact_fresh` from a before/after fingerprint of
 * exactly that path: a case that only printed would be green and still unprovable.
 *
 *   PLATFORM_IT=1 HOLO_HIVE_HOST=<machine> \
 *     pnpm vitest run --project integration \
 *     packages/platform/tests/integration/hive/lifecycle.test.ts \
 *     -t "FLOW-HIVE01-lifecycle-independent"
 *
 * Every case writes one `HIVE008 observation` line per fact it proved, to stdout
 * and to `$HIVE008_OBSERVATIONS` (default `/tmp/hive008-observations-<pid>.log`),
 * because a passing Vitest case prints nothing: that file is the receipt.
 */
import { spawnSync } from 'node:child_process';
import {
  appendFileSync,
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';

import { type HoloHiveResult, holoHive } from './harness/holo-hive';
import {
  abandonMissionRun,
  type HostCall,
  hostExec,
  hostFileRead,
  hostFileWrite,
  openPrivateHive,
  type PrivateHive,
} from './harness/private-hive';

const HERE = dirname(fileURLToPath(import.meta.url));
/** tests/integration/hive → the repository root. */
const REPO_ROOT = resolve(HERE, '../../../../..');
const RELEASE_SCRIPT = join(REPO_ROOT, 'scripts', 'hive-release.sh');

/** The locked flow whose artifact this file's flow case produces. */
const FLOW = 'FLOW-HIVE01-lifecycle-independent';
/**
 * The flow's declared artifact, exactly as `human-flows.json` names it.
 *
 * `run_flow.py` fingerprints this path before and after a playback and reports
 * `artifact_fresh` from the difference, so a playback that only prints to stdout
 * leaves the flow unprovable however green the case is. The case writes its own
 * observation receipt here and reads it back.
 */
const FLOW_ARTIFACT = resolve(
  REPO_ROOT,
  '.tmp/sprint-03-fulcrum-runs-on-its-own/e2e-evidence',
  `${FLOW}.json`
);

const PLATFORM_IT = process.env.PLATFORM_IT === '1';
const HOST = (process.env.HOLO_HIVE_HOST ?? '').trim();

/** The one topic this file runs; the fixtures' own question. */
const TOPIC = 'What limits does SQLite FTS5 place on bm25 ranking?';

/** The three flow steps, as the trace files are named. */
const STEPS = ['stop', 'release', 'start'] as const;
/** The negative control's step name: a traced connection to a non-loopback address. */
const CONTROL_STEP = 'control';

/** A release tree is shipped and installed once per step; a cold store is slow. */
const RELEASE_TIMEOUT_MS = 30 * 60_000;
/** A plain `holo hive run` gives itself 25 minutes; the process gets a little more. */
const RUN_TIMEOUT_MS = 28 * 60_000;
/** `start` polls the unit's `MainPID` for 15 s and boots a hive behind it. */
const START_TIMEOUT_MS = 300_000;
/** Status and deliveries are 20 s Herdr reads; the CLI's own relay allows 30 s. */
const READ_TIMEOUT_MS = 120_000;
/** AC-2: the hive must read `idle` with a new pid within 15 s of the kill. */
const RESTART_DEADLINE_MS = 15_000;
/** AC-2: a stop must still hold 20 s later. */
const STOP_HOLD_MS = 20_000;
/** A restarted hive writes its boot row after its pid appears. */
const VERSION_DEADLINE_MS = 180_000;

const MAX_BUFFER = 32 * 1024 * 1024;

/**
 * Where a case stages its sandbox and its release chunks.
 *
 * Not `$TMPDIR`: on an operator's Mac that is the agent-scratch cache, which a
 * disk-hygiene sweep evicts under budget, and a swept staging area deletes a
 * release's chunks in the middle of a ship (HIVE-004 records the same hazard).
 * `/tmp` is a directory no sweep owns.
 */
const SCRATCH_ROOT = '/tmp';

/** The receipt: one appended line per proved fact. */
const OBSERVATIONS =
  process.env.HIVE008_OBSERVATIONS ?? join(SCRATCH_ROOT, `hive008-observations-${process.pid}.log`);

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface Observation {
  readonly [key: string]: unknown;
}

function observe(name: string, observation: Observation): void {
  const line = `HIVE008 observation ${JSON.stringify({ case: name, ...observation })}\n`;
  process.stdout.write(line);
  appendFileSync(OBSERVATIONS, line);
}

/**
 * Writes the flow's observation receipt to the path `run_flow.py` fingerprints.
 *
 * The bytes are the same object the case appends to the observation log, so the
 * artifact and the log cannot disagree, and a replay changes the file's fingerprint
 * (`run_flow`'s `artifact_fresh`).
 */
function writeFlowArtifact(observation: Observation): void {
  mkdirSync(dirname(FLOW_ARTIFACT), { recursive: true });
  writeFileSync(
    FLOW_ARTIFACT,
    `${JSON.stringify({ flow: FLOW, at: new Date().toISOString(), ...observation }, null, 2)}\n`,
    'utf8'
  );
}

/** The artifact as it is on disk, or a named failure when the case never wrote it. */
function readFlowArtifact(): Observation {
  expect(
    existsSync(FLOW_ARTIFACT),
    `the flow's declared artifact was not written: ${FLOW_ARTIFACT}`
  ).toBe(true);
  return JSON.parse(readFileSync(FLOW_ARTIFACT, 'utf8')) as Observation;
}

/** Blocks this thread without a timer, the way HIVE-004's harness does. */
function sleepSync(ms: number): void {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

/** The whole of one command's result, for the receipt. */
function receipt(result: HoloHiveResult | HostCall): Observation {
  return { status: result.status, stdout: result.stdout, stderr: result.stderr };
}

// ── the corpus the two run-bearing fixtures hold ────────────────────────────
//
// Each fixture is "three sources and their passages", and the flow and crash cases
// need "1 run finished with `holo hive run`, waiting". Since FIX-HIVE-008-1 the
// mission grades every evidence row from the provenance its OWN `sources` row
// records, between CHALLENGE and the gate, and the gate's floors (grade 3,
// entailment 0.8) are the schema's. A corpus written only through
// `writeDocumentCorpus` records no provenance — its source row is
// `holocron://document/<id>`, with no domain and no publication date — so every row
// lands at grade 1 and the gate refuses it: the run ends `failed|MISSION_NOT_COMPLETED`
// and no delivery is ever written. That is the cycle-1 blocker, and it is the correct
// behaviour of the fixed build.
//
// So each recorded source is written TWICE on the host, the way FIX-HIVE-008-1's
// `graded_private_hive` does it, because that is what a hive whose corpus came
// through the ingestion path with recorded origins actually holds:
//
//   importBindingPackSources   a real `.org` url, `source_domain`, `retrieved_at` and
//                              a `content_hash` over `normalized_text` — the row the
//                              ground stage reads provenance from.
//   writeDocumentCorpus        the same text as a document, so its passages carry the
//                              embeddings retrieval searches; that row names no
//                              provenance, and the ground stage joins the two by
//                              attested content.
//
// The third document (the D1 row-size note) stays ungrounded on purpose: it must
// still be refused at grade 1, so one world exercises both the admitted and the
// refused path, and nothing silently drops the refusal.
//
// Each title is a proposition and each content opens with that same proposition,
// a blank line, then its elaboration, so the claim retrieval carries (the source
// row's title) and the quote the gate verifies (the passage's first characters)
// state the same thing — which is what "this passage entails this claim" has to
// mean for the judge to answer the same way in both framings.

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

/** One document the fixture writes through `writeDocumentCorpus`. */
interface CorpusDocument {
  readonly id: string;
  readonly title: string;
  readonly content: string;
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
  readonly missionId: string;
  readonly documents: readonly CorpusDocument[];
  readonly imports: readonly CorpusImport[];
}

/** The fixture's corpus: two recorded sources and one document that records none. */
function gradedCorpus(runId: string): CorpusFixture {
  return {
    missionId: `fixture-${runId}`,
    documents: [
      { id: 'fixture-fts5-bm25', title: FTS5_STATEMENT, content: FTS5_TEXT },
      { id: 'fixture-pgvector-hnsw', title: HNSW_STATEMENT, content: HNSW_TEXT },
      { id: 'fixture-d1-row-limit', title: D1_TITLE, content: D1_CONTENT },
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

/**
 * The fixture script, written to the world's home and run there from the release with
 * the host's own `bun`.
 *
 * It reads the router's port and the name of its key variable from the host's fleet
 * document, and the key itself from the host's own `router.env`; the key is never
 * printed. Every corpus row comes from the product's own writers, and every embedding
 * from the real `embed()` client through `embedRun` — no row is written with SQL.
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
    await writeDocumentCorpus(
      sql,
      {
        id: document.id,
        title: document.title,
        content: document.content,
        created_at_ms: startedMs + ordinal,
      },
      { embeddingMeta }
    );
    ordinal += 1;
  }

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
      '(select count(*) from passages)::text as passages, ' +
      '(select count(*) from passages where embedding is not null)::text as embedded'
  );
  console.log(
    JSON.stringify({
      sources: Number(rows[0].sources),
      domained: Number(rows[0].domained),
      corpusSources: Number(rows[0].corpus_sources),
      passages: Number(rows[0].passages),
      embedded: Number(rows[0].embedded),
      processed: run.processed,
    })
  );
} finally {
  await sql.end({ timeout: 5 });
}
`;

interface CorpusCounts {
  readonly sources: number;
  readonly domained: number;
  readonly corpusSources: number;
  readonly passages: number;
  readonly embedded: number;
}

/** Writes the fixture's corpus into a world's database, on the host, from the release. */
function writeCorpus(world: PrivateHive, fixture: CorpusFixture): CorpusCounts {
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
  return JSON.parse(printed ?? '{}') as CorpusCounts;
}

// ── the fixture's waiting delivery ─────────────────────────────────────────

/** One `holo hive run` on the fixture's world, refused or finished. */
interface RunAttempt {
  readonly attempt: number;
  readonly status: number;
  /** What the verb printed as its `status`: `finished`, `failed`, or nothing readable. */
  readonly runStatus: string;
  /** The gate's own refusal code, when it refused: `MISSION_NOT_COMPLETED` and friends. */
  readonly error: string | null;
  /**
   * The verb's own refusal code, when `holo hive run` refused to start at all:
   * `run_already_active` is the one the fixture can act on.
   */
  readonly refusal: string | null;
  /** The active run a refusal named, so the fixture can close exactly that one. */
  readonly refusedRunId: string | null;
  readonly stderr: string;
}

interface WaitingDelivery {
  readonly deliveryId: string;
  readonly attempts: readonly RunAttempt[];
}

/** Bounded: a refusal is a model's reading of one corpus, not a property of the world. */
const RUN_ATTEMPTS = 3;

/**
 * Seeds the fixture's "1 run finished with `holo hive run`, waiting".
 *
 * The run's gate ends in the entailment judge on the `convergent` role, a model call:
 * the same corpus that is admitted on one reading is refused on another, and a
 * refusal is terminal for that run (`runOnce` never re-runs a failed hive row). So
 * each attempt here is a FRESH `holo hive run` — a new `hive_runs` row, nothing
 * re-run, overwritten or patched — and every refusal is kept with the code the gate
 * answered. When every attempt is refused the case fails naming those codes; it does
 * not die as an anonymous seed error and it does not weaken a later assertion.
 *
 * A refused attempt leaves its mission run behind, and a refused gate leaves that
 * run `suspended`, which is what `mission_runs_active_subject_wip_one_uidx` holds the
 * topic with. The next attempt therefore meets `holo hive run`'s own refusal
 * (`run_already_active`, naming the run and its status) rather than a raw `23505`, and
 * the fixture closes that run with `abandonMissionRun()` before trying again — the
 * runtime's own terminal status, in the world's own database, so the retry is a
 * genuine fresh run and not a second attempt on the same subject. A refusal naming a
 * `pending` or `running` run is not that case: the run is still going, so the fixture
 * fails by name instead of closing a run a model is still working in.
 *
 * What this does NOT do: change the corpus, the topic, the gate or the mission. The
 * fixture is the fixture; only the number of readings it takes is bounded.
 */
function seedWaitingDelivery(world: PrivateHive): WaitingDelivery {
  const attempts: RunAttempt[] = [];
  for (let attempt = 1; attempt <= RUN_ATTEMPTS; attempt += 1) {
    const run = holoHive(['run', TOPIC], { home: world.home, timeoutMs: RUN_TIMEOUT_MS });
    // The verb prints ONE pretty-printed JSON object on stdout (a status line goes to
    // stderr), so the whole of stdout is the answer.
    let told: { status?: unknown; error?: unknown; deliveryId?: unknown; runId?: unknown } = {};
    try {
      told = JSON.parse(run.stdout.trim()) as typeof told;
    } catch {
      told = {};
    }
    const deliveryId = typeof told.deliveryId === 'string' ? told.deliveryId : '';
    const refusal =
      typeof told.error === 'string' && told.error === 'run_already_active' ? told.error : null;
    const refusedRunId = typeof told.runId === 'string' ? told.runId : null;
    attempts.push({
      attempt,
      status: run.status,
      runStatus: typeof told.status === 'string' ? told.status : 'unreadable',
      error: typeof told.error === 'string' ? told.error : null,
      refusal,
      refusedRunId,
      stderr: run.stderr.trim(),
    });
    if (run.status === 0 && told.status === 'finished' && UUID_PATTERN.test(deliveryId)) {
      return { deliveryId, attempts };
    }

    if (refusal !== null) {
      const named = refusedRunId !== null && UUID_PATTERN.test(refusedRunId) ? refusedRunId : '';
      if (named === '') {
        throw new Error(
          `the fixture was refused ${refusal} on ${HOST} without the run id that holds the topic: ${run.stdout}${run.stderr}`
        );
      }
      const holder = world.hostPsql(`select status from mission_runs where id = '${named}'::uuid`);
      expect(holder.status, `reading the run ${named} a refusal named: ${holder.stderr}`).toBe(0);
      const held = holder.stdout.trim();
      if (held !== 'suspended') {
        throw new Error(
          `the fixture was refused ${refusal} by run ${named}, which is ${held || 'gone'} on ${HOST}: only a suspended run may be closed, because a ${held || 'missing'} one is still going or already ended`
        );
      }
      const closed = abandonMissionRun(world, named);
      expect(closed, `closing the suspended run ${named}`).toEqual({ id: named, status: 'failed' });
    }
  }

  throw new Error(
    `the fixture's waiting delivery never committed on ${HOST} in ${RUN_ATTEMPTS} attempts: ` +
      attempts
        .map(
          (attempt) =>
            `attempt ${attempt.attempt} exited ${attempt.status} (${attempt.runStatus}` +
            `${attempt.error === null ? '' : ` ${attempt.error}`})` +
            `${attempt.refusal === null ? '' : ` refused by run ${String(attempt.refusedRunId)}`}` +
            `${attempt.stderr === '' ? '' : `: ${attempt.stderr}`}`
        )
        .join('; ')
  );
}

// ── reading the world back ──────────────────────────────────────────────────

/** The world's home as a host shell script must spell it. */
function hostHome(world: PrivateHive): string {
  return `"$HOME/fulcrum-it/${world.runId}"`;
}

/** `holo hive status --json`. */
function status(world: PrivateHive): Record<string, unknown> {
  const call = holoHive(['status', '--json'], { home: world.home, timeoutMs: READ_TIMEOUT_MS });
  expect(call.status, `holo hive status --json said: ${call.stdout}${call.stderr}`).toBe(0);
  return JSON.parse(call.stdout) as Record<string, unknown>;
}

interface Delivery {
  readonly deliveryId?: string;
  readonly status?: string;
}

interface Deliveries {
  readonly host?: string;
  readonly waiting?: number;
  readonly deliveries?: readonly Delivery[];
}

/** `holo hive deliveries --json`, the operator's own reader. */
function deliveries(world: PrivateHive): Deliveries {
  const call = holoHive(['deliveries', '--json'], {
    home: world.home,
    timeoutMs: READ_TIMEOUT_MS,
  });
  expect(call.status, `holo hive deliveries --json said: ${call.stdout}${call.stderr}`).toBe(0);
  return JSON.parse(call.stdout) as Deliveries;
}

/** The unit's `MainPID`, or `0` when it owns no process. */
function hivePid(world: PrivateHive): string {
  const read = world.hostExec(`systemctl --user show -p MainPID --value '${world.unit}'`, {
    timeoutS: 60,
  });
  expect(read.status, `reading ${world.unit}'s MainPID: ${read.stderr}`).toBe(0);
  return read.stdout.trim();
}

/** What `systemctl --user is-enabled` prints: `enabled`, `disabled` or `not-found`. */
function isEnabled(world: PrivateHive): string {
  const read = world.hostExec(`systemctl --user is-enabled '${world.unit}'`, { timeoutS: 60 });
  return read.stdout.trim();
}

/** `<home>/hive.env`, byte for byte, as the host holds it. */
function hiveEnvBytes(world: PrivateHive): string {
  const read = hostFileRead(`${world.home}/hive.env`);
  expect(read.status, `reading ${world.home}/hive.env: ${read.stderr}`).toBe(0);
  return read.stdout;
}

/**
 * The home's own `DATABASE_URL`, as `hive.env` records it: the database the hive runs
 * on, so the corpus this file writes lands in the same one.
 */
function databaseUrl(world: PrivateHive): string {
  for (const line of hiveEnvBytes(world).split('\n')) {
    if (line.startsWith('DATABASE_URL=')) return line.slice('DATABASE_URL='.length).trim();
  }
  throw new Error(`${world.home}/hive.env names no DATABASE_URL`);
}

/** The router facts a status read reports. */
function routerOf(facts: Record<string, unknown>): {
  state: unknown;
  roles: Record<string, boolean>;
} {
  return facts['router'] as { state: unknown; roles: Record<string, boolean> };
}

/** The ctx of one decision the flow must record. */
interface Waited {
  readonly facts: Record<string, unknown>;
  readonly waitedMs: number;
}

/** Waits for a fact a booting hive writes after its pid appears. */
function waitForStatus(
  world: PrivateHive,
  done: (facts: Record<string, unknown>) => boolean,
  deadlineMs: number
): Waited {
  const startedAt = Date.now();
  let facts = status(world);
  while (Date.now() - startedAt < deadlineMs) {
    if (done(facts)) return { facts, waitedMs: Date.now() - startedAt };
    sleepSync(1_000);
    facts = status(world);
  }
  return { facts, waitedMs: Date.now() - startedAt };
}

// ── the sandbox and the tracing `hc` ────────────────────────────────────────

interface Sandbox {
  /** The directory put first on PATH: a `bash` shim and the tracing `hc` live there. */
  readonly dir: string;
  readonly profilePath: string;
  /** The trace folder as the HOST spells it: relative to the host account's home. */
  readonly traceDir: string;
}

/** Anything that can run one script on the hive's host: a world, or the harness itself. */
interface HostShell {
  exec(script: string, options?: { readonly timeoutS?: number }): HostCall;
}

/**
 * A private world as the host shell these cases run one script through.
 *
 * The world spells its own transport `hostExec`; this is the one adapter between
 * the two names, so no case has to remember which it holds.
 */
function hostShellOf(world: PrivateHive): HostShell {
  return { exec: (script, options) => world.hostExec(script, options) };
}

/** The absolute path of a program on this machine, or a named failure. */
function which(program: string): string {
  const found = spawnSync('which', [program], { encoding: 'utf8' });
  const path = (found.stdout ?? '').trim();
  if (found.status !== 0 || path === '') {
    throw new Error(`HIVE008_UNAVAILABLE: ${program} is not on this machine's PATH`);
  }
  return path;
}

/** The sandbox profile: everything but an outbound TCP connection that is not port 22. */
const PROFILE = [
  '(version 1)',
  ';; The operator side of FLOW-HIVE01-lifecycle-independent.',
  ';;',
  ';; This machine may run the CLI and the release script, read its own files, use',
  ';; Unix sockets and look names up. The one thing it may not do is open an outbound',
  ';; TCP connection that is not the Herdr channel to the hive host, port 22.',
  '(allow default)',
  '(deny network-outbound)',
  '(allow network-outbound (remote unix-socket))',
  '(allow network-outbound (remote tcp "*:22"))',
  '',
].join('\n');

/**
 * The profile's own proof, run under the same profile before the flow: a connect
 * to a non-22 port is refused by the kernel with `EPERM`. An inert profile cannot
 * pass this case by doing nothing.
 */
const PROFILE_PROBE = [
  'import socket',
  'import sys',
  's = socket.socket(socket.AF_INET, socket.SOCK_STREAM)',
  's.settimeout(5)',
  'try:',
  '    s.connect((sys.argv[1], int(sys.argv[2])))',
  '    print("connected")',
  'except OSError as error:',
  '    print("errno", error.errno, getattr(error, "strerror", ""))',
  'finally:',
  '    s.close()',
].join('\n');

/**
 * The test-side `hc`: forwards every call to the real Herdr client and, for one
 * `hc exec`, puts the host program under `strace` so no host command runs unseen.
 *
 * It refuses any other subcommand and an `hc exec` with no `--`, because either
 * would run something on the host that the oracle never sees.
 */
function hcWrapper(realHc: string, shimDir: string): string {
  return [
    '#!/usr/bin/env bash',
    '# Test-side `hc` (HIVE-008): forwards to the real Herdr client, and inserts',
    '# `strace -f -e trace=connect,sendto,sendmsg -o <home>/trace/<step>.<n>`',
    '# after the `--` of every `hc exec`.',
    'set -euo pipefail',
    `REAL_HC=${JSON.stringify(realHc)}`,
    `SHIM_DIR=${JSON.stringify(shimDir)}`,
    'trace_dir=${HIVE_TRACE_DIR:-}',
    'step=${HIVE_TRACE_STEP:-}',
    '',
    'if [[ $# -eq 0 ]]; then',
    '  echo "hive008-hc: refusing an hc with no subcommand" >&2',
    '  exit 2',
    'fi',
    'subcommand=$1',
    'shift',
    '',
    'case "$subcommand" in',
    '  file | machine)',
    '    exec "$REAL_HC" "$subcommand" "$@"',
    '    ;;',
    '  exec) ;;',
    '  *)',
    '    echo "hive008-hc: refusing the hc subcommand $subcommand: only exec, file and machine may run" >&2',
    '    exit 2',
    '    ;;',
    'esac',
    '',
    'args=("$@")',
    'dashdash=-1',
    'for index in "${!args[@]}"; do',
    '  if [[ ${args[$index]} == "--" ]]; then',
    '    dashdash=$index',
    '    break',
    '  fi',
    'done',
    'if [[ $dashdash -lt 0 ]]; then',
    '  echo "hive008-hc: refusing an hc exec with no --: the host program would run unseen" >&2',
    '  exit 2',
    'fi',
    'if [[ -z $trace_dir || -z $step ]]; then',
    '  echo "hive008-hc: HIVE_TRACE_DIR and HIVE_TRACE_STEP must name where the trace files go" >&2',
    '  exit 2',
    'fi',
    '',
    '# One trace file per `hc exec`, numbered within its step. The counter is this',
    "# machine's bookkeeping; the trace file itself is where the host writes it.",
    'counter="$SHIM_DIR/.$step.count"',
    'n=1',
    'if [[ -f $counter ]]; then n=$(( $(cat "$counter") + 1 )); fi',
    'printf "%s" "$n" > "$counter"',
    'file="$trace_dir/$step.$n"',
    '',
    'options=("${args[@]:0:$dashdash}")',
    'program=("${args[@]:$((dashdash + 1))}")',
    'if [[ ${#program[@]} -eq 0 ]]; then',
    '  echo "hive008-hc: refusing an hc exec with no program after --" >&2',
    '  exit 2',
    'fi',
    '',
    'exec "$REAL_HC" exec "${options[@]}" strace -f -e trace=connect,sendto,sendmsg -o "$file" "${program[@]}"',
    '',
  ].join('\n');
}

/**
 * The test-side `bash`: every command this case starts through `bash` — the CLI,
 * whose `bin/holo` begins `#!/usr/bin/env bash`, and the release script — runs
 * inside the sandbox profile.
 */
function bashShim(profilePath: string): string {
  return [
    '#!/bin/bash',
    '# Test-side `bash` (HIVE-008): the same shell, inside the operator-side sandbox.',
    'set -euo pipefail',
    `exec /usr/bin/sandbox-exec -f ${JSON.stringify(profilePath)} /bin/bash "$@"`,
    '',
  ].join('\n');
}

/**
 * Writes the profile and both shims, makes the host's trace folder, and warms
 * Herdr so its local core is up before a sandboxed command asks for it.
 *
 * `traceDir` is the folder as the HOST spells it, relative to the host account's
 * home: it is what `strace -o` writes, and what this test reads back.
 */
function openSandbox(host: HostShell, traceDir: string): Sandbox {
  const sandboxExec = which('sandbox-exec');
  if (sandboxExec !== '/usr/bin/sandbox-exec') {
    throw new Error(`SANDBOX_UNAVAILABLE: sandbox-exec resolved to ${sandboxExec}`);
  }
  const realHc = which('hc');

  const dir = mkdtempSync(join(SCRATCH_ROOT, 'hive008-sandbox-'));
  const profilePath = join(dir, 'operator-side.sb');
  writeFileSync(profilePath, PROFILE, 'utf8');

  const hcPath = join(dir, 'hc');
  writeFileSync(hcPath, hcWrapper(realHc, dir), 'utf8');
  chmodSync(hcPath, 0o755);

  const bashPath = join(dir, 'bash');
  writeFileSync(bashPath, bashShim(profilePath), 'utf8');
  chmodSync(bashPath, 0o755);

  const made = host.exec(`mkdir -p "$HOME/${traceDir}"`, { timeoutS: 60 });
  expect(made.status, `making ${traceDir} on the host: ${made.stderr}`).toBe(0);

  // The real client, once, outside the sandbox: its core is already up, so a
  // sandboxed `hc` never has to bootstrap it from inside the profile.
  const warm = spawnSync(realHc, ['machine', 'ls'], { encoding: 'utf8', timeout: 60_000 });
  expect(warm.status, `hc machine ls: ${warm.stderr}`).toBe(0);

  return { dir, profilePath, traceDir };
}

function sandboxEnv(sandbox: Sandbox, step: string): Record<string, string> {
  return {
    PATH: `${sandbox.dir}:${process.env.PATH ?? ''}`,
    HIVE_TRACE_DIR: sandbox.traceDir,
    HIVE_TRACE_STEP: step,
  };
}

/** Runs one `holo hive` verb inside the operator-side sandbox, tracing its host side. */
function holoInSandbox(
  world: PrivateHive,
  sandbox: Sandbox,
  argv: readonly string[],
  step: string
): HoloHiveResult {
  return holoHive(argv, {
    home: world.home,
    env: sandboxEnv(sandbox, step),
    timeoutMs: START_TIMEOUT_MS,
  });
}

/** Runs `scripts/hive-release.sh` inside the same sandbox, tracing its host side. */
function releaseInSandbox(world: PrivateHive, sandbox: Sandbox, id: string): HostCall {
  const scratch = join(SCRATCH_ROOT, 'hive008-release');
  mkdirSync(scratch, { recursive: true });
  const result = spawnSync('bash', [RELEASE_SCRIPT, '--id', id, '--worktree', REPO_ROOT], {
    cwd: SCRATCH_ROOT,
    encoding: 'utf8',
    env: {
      ...process.env,
      PATH: `${sandbox.dir}:${process.env.PATH ?? ''}`,
      HOLO_HIVE_HOST: HOST,
      HOLO_HIVE_HOME: world.home,
      HIVE_TRACE_DIR: sandbox.traceDir,
      HIVE_TRACE_STEP: 'release',
      COPYFILE_DISABLE: '1',
      TMPDIR: scratch,
    },
    maxBuffer: MAX_BUFFER,
    timeout: RELEASE_TIMEOUT_MS,
  });
  const stderr = result.stderr ?? '';
  const error = result.error === undefined ? '' : result.error.message;
  return {
    status: result.status ?? -1,
    stdout: result.stdout ?? '',
    stderr: error === '' ? stderr : `${stderr}${stderr === '' ? '' : '\n'}${error}`,
  };
}

/** Proves the profile is in force: a connect to a non-22 port is refused with EPERM. */
function proveProfile(sandbox: Sandbox, address: string): string {
  const probe = spawnSync(
    '/usr/bin/sandbox-exec',
    ['-f', sandbox.profilePath, '/usr/bin/python3', '-c', PROFILE_PROBE, address, '9'],
    { encoding: 'utf8', timeout: 60_000 }
  );
  return `${probe.stdout}${probe.stderr}`.trim();
}

// ── the trace oracle ────────────────────────────────────────────────────────

const CONNECT_CALLS = ['connect(', 'sendto(', 'sendmsg('];
const IPV4 = /inet_addr\("([^"]+)"\)/g;
const IPV6 = /inet_pton\(AF_INET6, "([^"]+)"\)/g;

/** True when a traced address is loopback, which every step may use. */
function isLoopback(address: string): boolean {
  if (address === '::1') return true;
  return /^127\./.test(address);
}

/**
 * The oracle: every address one trace file names on a connection call, and the
 * ones outside loopback. Only `connect`, `sendto` and `sendmsg` are read, so a Unix
 * socket (`AF_UNIX`) or a netlink socket (`AF_NETLINK`) is never a finding.
 */
function tracedAddresses(trace: string): { all: string[]; outside: string[] } {
  const all: string[] = [];
  const outside: string[] = [];
  for (const line of trace.split('\n')) {
    if (line.trim() === '') continue;
    if (!CONNECT_CALLS.some((call) => line.includes(call))) continue;
    if (line.includes('AF_UNIX') || line.includes('AF_NETLINK')) continue;
    const found = [
      ...[...line.matchAll(IPV4)].map((match) => match[1] ?? ''),
      ...[...line.matchAll(IPV6)].map((match) => match[1] ?? ''),
    ].filter((address) => address !== '');
    for (const address of found) {
      all.push(address);
      if (!isLoopback(address)) outside.push(address);
    }
  }
  return { all, outside };
}

/** Every trace file in the world's trace folder, as the host lists them, sorted. */
function traceFiles(world: PrivateHive): string[] {
  const listing = world.hostExec(`ls -1 "$HOME/fulcrum-it/${world.runId}/trace"`, {
    timeoutS: 60,
  });
  expect(listing.status, `listing <home>/trace: ${listing.stderr}`).toBe(0);
  return listing.stdout
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line !== '')
    .filter((line) => !line.startsWith('.'))
    .sort();
}

/** Reads one trace file back through Herdr. */
function traceBytes(world: PrivateHive, name: string): string {
  const read = hostFileRead(`~/fulcrum-it/${world.runId}/trace/${name}`);
  expect(read.status, `reading <home>/trace/${name}: ${read.stderr}`).toBe(0);
  return read.stdout;
}

/** The host's first non-loopback IPv4 address, read on the host itself. */
function hostAddress(host: HostShell): string {
  const read = host.exec('hostname -I', { timeoutS: 60 });
  expect(read.status, `hostname -I on ${HOST}: ${read.stderr}`).toBe(0);
  const address = read.stdout
    .split(/\s+/)
    .map((token) => token.trim())
    .find((token) => /^[0-9]+\.[0-9]+\.[0-9]+\.[0-9]+$/.test(token) && !/^127\./.test(token));
  expect(address, `${HOST} reported no non-loopback IPv4 address: ${read.stdout}`).toBeDefined();
  return address ?? '';
}

// ── the case bodies ─────────────────────────────────────────────────────────

describe('HIVE-008 — the hive runs under its own systemd user unit, and a stop holds', () => {
  beforeAll(() => {
    // Fail closed, never skip: these cases drive the real unit on the real host.
    if (!PLATFORM_IT) {
      throw new Error(
        'PLATFORM_IT=1 is required: these cases start and stop a real systemd user unit on the real hive host and never skip.'
      );
    }
    if (HOST === '') {
      throw new Error(
        'HOLO_HIVE_HOST is not set: name the hive host (its Herdr machine name) so these cases can reach it.'
      );
    }
    if (HOST === 'local') {
      throw new Error(
        'HOLO_HIVE_HOST is local: these cases trace every host-side command through Herdr, so they need the hive host machine name itself.'
      );
    }
    which('sandbox-exec');
    which('hc');
  });

  // Supplementary evidence, added by this implementer: the flow case cannot reach
  // its sandbox or tracing steps while `holo hive run` cannot finish (see the note
  // above HIVE-LIFECYCLE-STOP-HOLDS), so the machinery the flow depends on — the
  // profile, the tracing `hc` wrapper that refuses anything it cannot see, and the
  // address oracle — is proved here on its own, without a world.
  it('HIVE-TRACE-ORACLE — the sandbox profile refuses a non-22 port, the wrapper traces every hc exec and refuses the rest, and the oracle catches a non-loopback address', () => {
    const traceDir = '.hive008-oracle/trace';
    const host: HostShell = { exec: (script, options) => hostExec(script, options) };
    let sandbox: Sandbox | null = null;
    try {
      expect(
        host.exec('rm -rf "$HOME/.hive008-oracle"', { timeoutS: 60 }).status,
        'clearing the oracle folder'
      ).toBe(0);
      sandbox = openSandbox(host, traceDir);
      const address = hostAddress(host);

      // 1. The profile is in force: a connect to a port that is not 22 is refused.
      const profileProof = proveProfile(sandbox, address);
      expect(profileProof, `the profile let this machine reach ${address}:9`).toContain('errno 1');

      // 2. A real `hc exec`, through the wrapper: the host program ran, and the
      //    trace of it names no address outside loopback.
      const traced = spawnSync(
        join(sandbox.dir, 'hc'),
        ['exec', '--on', HOST, '--timeout', '30', '--', 'sh', '-c', 'echo traced-on-the-host'],
        { encoding: 'utf8', env: { ...process.env, ...sandboxEnv(sandbox, 'probe') } }
      );
      expect(traced.status, `the traced hc exec said: ${traced.stderr}`).toBe(0);
      expect(traced.stdout).toContain('traced-on-the-host');
      const probeRead = hostFileRead(`~/${traceDir}/probe.1`);
      expect(probeRead.status, `reading <trace>/probe.1: ${probeRead.stderr}`).toBe(0);
      const probe = tracedAddresses(probeRead.stdout);
      expect(probe.outside, 'the probe reached an address outside loopback').toEqual([]);

      // 3. `hc file` passes straight through, which is how this test reads the
      //    trace files back.
      const passed = spawnSync(
        join(sandbox.dir, 'hc'),
        ['file', 'read', '--on', HOST, '--', `${traceDir}/probe.1`],
        { encoding: 'utf8', env: { ...process.env } }
      );
      expect(passed.status, `hc file read through the wrapper said: ${passed.stderr}`).toBe(0);
      expect(passed.stdout).toBe(probeRead.stdout);

      // 4. The control: the same traced path, on a host command that connects to a
      //    non-loopback address, records that address — and the oracle says so.
      const control = spawnSync(
        join(sandbox.dir, 'hc'),
        [
          'exec',
          '--on',
          HOST,
          '--timeout',
          '30',
          '--',
          'curl',
          '-m',
          '2',
          '-s',
          '-o',
          '/dev/null',
          `http://${address}:9/`,
        ],
        { encoding: 'utf8', env: { ...process.env, ...sandboxEnv(sandbox, 'control') } }
      );
      expect(control.status, `the control hc exec said: ${control.stderr}`).not.toBe(2);
      const controlRead = hostFileRead(`~/${traceDir}/control.1`);
      expect(controlRead.status, `reading <trace>/control.1: ${controlRead.stderr}`).toBe(0);
      const controlTraced = tracedAddresses(controlRead.stdout);
      expect(controlTraced.outside, 'the oracle passed a non-loopback connection').toContain(
        address
      );

      // 5. Anything the wrapper cannot trace is refused, so no host program runs
      //    unseen: an `hc exec` with no `--`, and a subcommand that is not
      //    exec, file or machine.
      const noDash = spawnSync(join(sandbox.dir, 'hc'), ['exec', '--on', HOST, 'true'], {
        encoding: 'utf8',
        env: { ...process.env, ...sandboxEnv(sandbox, 'probe') },
      });
      expect(noDash.status, 'an hc exec with no -- was not refused').toBe(2);
      expect(noDash.stderr).toContain('no --');
      const other = spawnSync(join(sandbox.dir, 'hc'), ['version'], {
        encoding: 'utf8',
        env: { ...process.env, ...sandboxEnv(sandbox, 'probe') },
      });
      expect(other.status, 'an hc subcommand other than exec/file/machine was not refused').toBe(2);
      expect(other.stderr).toContain('refusing the hc subcommand version');

      observe('HIVE-TRACE-ORACLE', {
        host: HOST,
        address,
        profileProof,
        tracedFile: 'probe.1',
        tracedAddresses: probe.all,
        controlFile: 'control.1',
        controlOutside: controlTraced.outside,
        refusedNoDashDash: { status: noDash.status, stderr: noDash.stderr.trim() },
        refusedSubcommand: { status: other.status, stderr: other.stderr.trim() },
      });
    } finally {
      host.exec('rm -rf "$HOME/.hive008-oracle"', { timeoutS: 60 });
      if (sandbox !== null) rmSync(sandbox.dir, { recursive: true, force: true });
    }
  }, 600_000);

  it('FLOW-HIVE01-lifecycle-independent — stop, update and start act only on the hive’s own unit, and the waiting delivery stays', () => {
    // No seed: the fixture's corpus is written below with recorded provenance, which is
    // what lets the run finish and commit the waiting delivery this case follows.
    const world = openPrivateHive({ seed: false });
    let sandbox: Sandbox | null = null;
    try {
      // ── the fixture: started from release <run>-a, with one finished run waiting ──
      const releaseA = `${world.runId}-a`;
      const releaseB = `${world.runId}-b`;
      const corpus = writeCorpus(world, gradedCorpus(world.runId));
      expect({
        sources: corpus.sources,
        domained: corpus.domained,
        corpusSources: corpus.corpusSources,
      }).toEqual({ sources: 5, domained: 2, corpusSources: 3 });
      expect(corpus.passages, 'the corpus produced passages').toBeGreaterThanOrEqual(3);
      expect(corpus.embedded, 'every passage carries an embedding').toBeGreaterThanOrEqual(3);

      const started = holoHive(['start'], { home: world.home, timeoutMs: START_TIMEOUT_MS });
      expect(started.status, `holo hive start said: ${started.stdout}${started.stderr}`).toBe(0);
      expect(started.stdout.trimEnd()).toMatch(
        new RegExp(`^started hive on ${HOST} \\(pid [1-9][0-9]*, version ${releaseA}\\)$`)
      );

      const seeded = seedWaitingDelivery(world);
      const deliveryId = seeded.deliveryId;
      expect(deliveryId).toMatch(UUID_PATTERN);

      const statusBefore = status(world);
      expect(statusBefore['state']).toBe('idle');
      expect(statusBefore['version']).toBe(releaseA);
      const deliveriesBefore = deliveries(world);
      expect(deliveriesBefore.waiting).toBe(1);
      expect(deliveriesBefore.deliveries?.[0]?.deliveryId).toBe(deliveryId);
      const envBefore = hiveEnvBytes(world);
      const pidBefore = hivePid(world);
      expect(pidBefore).toMatch(/^[1-9][0-9]*$/);

      // ── the operator side, inside the sandbox, with a traced host side ──
      const host = hostShellOf(world);
      sandbox = openSandbox(host, `fulcrum-it/${world.runId}/trace`);
      const address = hostAddress(host);
      const profileProof = proveProfile(sandbox, address);
      expect(
        profileProof,
        `the operator-side profile let this machine reach ${address}:9: ${profileProof}`
      ).toContain('errno 1');

      const stopped = holoInSandbox(world, sandbox, ['stop'], 'stop');
      expect(stopped.status, `holo hive stop said: ${stopped.stdout}${stopped.stderr}`).toBe(0);
      expect(stopped.stdout.trimEnd()).toBe(
        'stopped hive on ' + HOST + '; the unit is disabled until holo hive start'
      );

      // TC-3 — stopped, with the router still ready and its three roles true.
      const afterStop = status(world);
      expect(afterStop['state']).toBe('stopped');
      expect(afterStop['pid']).toBeNull();
      expect(routerOf(afterStop).state).toBe('ready');
      for (const role of ['divergent', 'convergent', 'embed']) {
        expect(routerOf(afterStop).roles[role], `router role ${role} after stop`).toBe(true);
      }
      // Read at the moment it is true: an observation built at the end of the case
      // would report the unit as `start` left it, not as `stop` left it.
      const unitAfterStop = isEnabled(world);
      expect(unitAfterStop).toBe('disabled');

      const released = releaseInSandbox(world, sandbox, releaseB);
      expect(
        released.status,
        `scripts/hive-release.sh --id ${releaseB} said: ${released.stdout}${released.stderr}`
      ).toBe(0);
      expect(released.stdout).toContain(`released ${releaseB} to ${HOST}`);
      expect(status(world)['state'], 'the release started something').toBe('stopped');

      const restarted = holoInSandbox(world, sandbox, ['start'], 'start');
      expect(restarted.status, `holo hive start said: ${restarted.stdout}${restarted.stderr}`).toBe(
        0
      );
      expect(restarted.stdout.trimEnd()).toMatch(
        new RegExp(`^started hive on ${HOST} \\(pid [1-9][0-9]*, version ${releaseB}\\)$`)
      );

      // TC-1 — the new release is the one running. A restarted hive writes its
      // boot row after its pid appears, so this waits for that fact.
      const afterStart = waitForStatus(
        world,
        (facts) => facts['state'] === 'idle' && facts['version'] === releaseB,
        VERSION_DEADLINE_MS
      );
      expect(
        afterStart.facts,
        `status never read idle at ${releaseB} within ${VERSION_DEADLINE_MS} ms`
      ).toMatchObject({ state: 'idle', version: releaseB });
      expect(Number(afterStart.facts['pid'])).toBeGreaterThan(0);
      expect(isEnabled(world)).toBe('enabled');
      expect(routerOf(afterStart.facts).state).toBe('ready');

      // TC-2 — the same delivery still waits, and `hive.env` is untouched.
      const deliveriesAfter = deliveries(world);
      expect(deliveriesAfter.waiting).toBe(1);
      expect(deliveriesAfter.deliveries?.[0]?.deliveryId).toBe(deliveryId);
      expect(hiveEnvBytes(world), '<home>/hive.env changed').toBe(envBefore);

      // ── TC-9: every step left trace files, and none reaches an address ──
      const files = traceFiles(world);
      const perStep: Record<string, string[]> = {};
      const outside: { file: string; address: string }[] = [];
      const everyAddress: string[] = [];
      for (const step of STEPS) {
        perStep[step] = files.filter((name) => name.startsWith(`${step}.`));
        expect(
          perStep[step].length,
          `the ${step} step left no trace file: ${JSON.stringify(files)}`
        ).toBeGreaterThan(0);
        for (const name of perStep[step] ?? []) {
          const traced = tracedAddresses(traceBytes(world, name));
          everyAddress.push(...traced.all);
          for (const found of traced.outside) outside.push({ file: name, address: found });
        }
      }
      expect(outside, 'a traced host command reached an address outside loopback').toEqual([]);

      // ── TC-10: the control trace, through the same wrapper, fails the oracle ──
      const control = spawnSync(
        join(sandbox.dir, 'hc'),
        [
          'exec',
          '--on',
          HOST,
          '--timeout',
          '30',
          '--',
          'curl',
          '-m',
          '2',
          '-s',
          '-o',
          '/dev/null',
          `http://${address}:9/`,
        ],
        { encoding: 'utf8', env: { ...process.env, ...sandboxEnv(sandbox, CONTROL_STEP) } }
      );
      expect(control.status, `the control hc exec said: ${control.stderr}`).not.toBe(2);
      const controlName = `${CONTROL_STEP}.1`;
      expect(
        traceFiles(world).includes(controlName),
        `the control left no ${controlName}: ${control.stdout}${control.stderr}`
      ).toBe(true);
      const controlTraced = tracedAddresses(traceBytes(world, controlName));
      expect(controlTraced.all, 'the control traced no address').toContain(address);
      expect(
        controlTraced.outside,
        'the oracle passed a trace of a connection to a non-loopback address'
      ).toContain(address);

      const refusals: string[] = [];
      for (const [label, result] of [
        ['stop', stopped],
        ['release', released],
        ['start', restarted],
      ] as const) {
        const both = `${result.stdout}${result.stderr}`;
        if (/Operation not permitted/.test(both) || /sandbox-exec/.test(both)) {
          refusals.push(`${label}: ${both}`);
        }
      }
      expect(refusals, 'the sandbox refused something during the flow').toEqual([]);

      // ── the flow's declared artifact: what run_flow.py fingerprints ──
      //
      // Written from the same facts the case proved, then read back and checked, so
      // the artifact cannot be a file that exists without carrying this run.
      const flowObservation: Observation = {
        host: HOST,
        world: world.runId,
        corpus,
        runAttempts: seeded.attempts,
        deliveryId,
        pidBefore,
        pidAfter: afterStart.facts['pid'],
        statusBefore: {
          state: statusBefore['state'],
          version: statusBefore['version'],
          router: routerOf(statusBefore).state,
        },
        statusAfterStop: {
          state: afterStop['state'],
          pid: afterStop['pid'],
          router: routerOf(afterStop).state,
          roles: routerOf(afterStop).roles,
          unit: unitAfterStop,
        },
        stopLine: stopped.stdout.trimEnd(),
        releaseLine: released.stdout.trimEnd(),
        startLine: restarted.stdout.trimEnd(),
        statusAfterStart: {
          state: afterStart.facts['state'],
          version: afterStart.facts['version'],
          router: routerOf(afterStart.facts).state,
        },
        deliveriesBefore: {
          waiting: deliveriesBefore.waiting,
          deliveryId: deliveriesBefore.deliveries?.[0]?.deliveryId,
        },
        deliveriesAfter: {
          waiting: deliveriesAfter.waiting,
          deliveryId: deliveriesAfter.deliveries?.[0]?.deliveryId,
        },
        hiveEnvUnchanged: hiveEnvBytes(world) === envBefore,
        waitedForVersionMs: afterStart.waitedMs,
        tracedFiles: files,
        tracedAddresses: [...new Set(everyAddress)].sort(),
        profileProof,
        controlTrace: controlName,
        controlOutside: controlTraced.outside,
        unitsAfterStart: isEnabled(world),
        sandboxRefusals: refusals,
      };
      writeFlowArtifact(flowObservation);
      observe(FLOW, flowObservation);

      const artifact = readFlowArtifact();
      expect(artifact['flow'], `the declared artifact at ${FLOW_ARTIFACT}`).toBe(FLOW);
      expect(artifact['world'], 'the artifact names another world').toBe(world.runId);
      expect(
        (artifact['deliveriesAfter'] as { deliveryId?: string }).deliveryId,
        'the artifact carries a different delivery'
      ).toBe(deliveryId);
      expect(artifact['startLine'], 'the artifact carries another start').toBe(
        restarted.stdout.trimEnd()
      );
    } finally {
      try {
        world.close();
      } finally {
        if (sandbox !== null) rmSync(sandbox.dir, { recursive: true, force: true });
      }
    }
  }, 3_600_000);

  it('HIVE-CRASH-RESTART — the host’s supervisor brings a killed hive back, never a stopped one, and only start brings it back', () => {
    // The same graded corpus as the flow case: this world also needs one finished run
    // with a waiting delivery, and it follows that delivery through the restart.
    const world = openPrivateHive({ seed: false });
    try {
      const releaseA = `${world.runId}-a`;
      const corpus = writeCorpus(world, gradedCorpus(world.runId));
      expect(corpus.domained, 'two rows record where their text came from').toBe(2);
      const started = holoHive(['start'], { home: world.home, timeoutMs: START_TIMEOUT_MS });
      expect(started.status, `holo hive start said: ${started.stdout}${started.stderr}`).toBe(0);
      const seeded = seedWaitingDelivery(world);
      const deliveryId = seeded.deliveryId;
      expect(deliveryId).toMatch(UUID_PATTERN);

      const pidBefore = hivePid(world);
      expect(pidBefore).toMatch(/^[1-9][0-9]*$/);

      // ── kill -9, then a poll every second for 15 s ──
      const killed = world.hostExec(`kill -9 '${pidBefore}' && echo killed`, { timeoutS: 60 });
      expect(killed.status, `kill -9 ${pidBefore}: ${killed.stderr}`).toBe(0);

      const polls: { atMs: number; state: unknown; pid: unknown }[] = [];
      const killAt = Date.now();
      let pidAfter = '';
      while (Date.now() - killAt < RESTART_DEADLINE_MS) {
        const facts = status(world);
        polls.push({ atMs: Date.now() - killAt, state: facts['state'], pid: facts['pid'] });
        // `pid` is null while the unit owns no process (`down`), so a missing pid is
        // '0' and never an empty string: the two are different answers.
        const pid = String(facts['pid'] ?? '0');
        if (pid !== '0' && pid !== pidBefore && facts['state'] === 'idle') {
          pidAfter = pid;
          break;
        }
        sleepSync(1_000);
      }

      // TC-4 — a new pid reads idle within 15 s, and never `stopped` in between.
      expect(
        pidAfter,
        `no new pid within ${RESTART_DEADLINE_MS} ms of killing ${pidBefore}: ${JSON.stringify(polls)}`
      ).not.toBe('');
      expect(pidAfter).not.toBe(pidBefore);
      expect(
        polls.filter((poll) => poll.state === 'stopped'),
        'the hive read stopped between the kill and the new pid'
      ).toEqual([]);
      const deliveriesAfterRestart = deliveries(world);
      expect(deliveriesAfterRestart.waiting).toBe(1);
      expect(deliveriesAfterRestart.deliveries?.[0]?.deliveryId).toBe(deliveryId);

      // ── the stop that holds ──
      const stopped = holoHive(['stop'], { home: world.home, timeoutMs: START_TIMEOUT_MS });
      expect(stopped.status, `holo hive stop said: ${stopped.stdout}${stopped.stderr}`).toBe(0);
      expect(stopped.stdout.trimEnd()).toBe(
        'stopped hive on ' + HOST + '; the unit is disabled until holo hive start'
      );
      expect(isEnabled(world)).toBe('disabled');

      sleepSync(STOP_HOLD_MS);
      const heldFacts = status(world);
      expect(heldFacts['state'], `${STOP_HOLD_MS} ms after stop`).toBe('stopped');
      expect(heldFacts['pid']).toBeNull();
      const unitAtHold = isEnabled(world);
      expect(unitAtHold, `${STOP_HOLD_MS} ms after stop`).toBe('disabled');

      // TC-6 — the second stop says nothing changed and exits 0.
      const second = holoHive(['stop'], { home: world.home, timeoutMs: START_TIMEOUT_MS });
      expect(
        second.status,
        `the second holo hive stop said: ${second.stdout}${second.stderr}`
      ).toBe(0);
      expect(second.stdout.trimEnd()).toBe(`hive already stopped on ${HOST}; nothing changed`);

      // ── start brings it back ──
      const restarted = holoHive(['start'], { home: world.home, timeoutMs: START_TIMEOUT_MS });
      expect(restarted.status, `holo hive start said: ${restarted.stdout}${restarted.stderr}`).toBe(
        0
      );
      expect(restarted.stdout.trimEnd()).toMatch(
        new RegExp(`^started hive on ${HOST} \\(pid [1-9][0-9]*, version ${releaseA}\\)$`)
      );
      const backFacts = waitForStatus(
        world,
        (facts) => facts['state'] === 'idle',
        VERSION_DEADLINE_MS
      );
      expect(backFacts.facts['state']).toBe('idle');

      observe('HIVE-CRASH-RESTART', {
        host: HOST,
        world: world.runId,
        corpus,
        runAttempts: seeded.attempts,
        deliveryId,
        pidBefore,
        pidAfter,
        polls,
        stopLine: stopped.stdout.trimEnd(),
        secondStopLine: second.stdout.trimEnd(),
        statusAfterHold: { state: heldFacts['state'], pid: heldFacts['pid'] },
        unitAtHold,
        startLine: restarted.stdout.trimEnd(),
        statusAfterStart: {
          state: backFacts.facts['state'],
          version: backFacts.facts['version'],
        },
      });
    } finally {
      world.close();
    }
  }, 3_600_000);

  // Supplementary evidence, kept from the cycles in which `holo hive run` could not
  // finish. FIX-HIVE-008-1 has since made a grounded corpus admissible, so the
  // contract cases reach their own runs; this case keeps proving the rendered unit
  // and the stop/start mechanism on the same real host with no delivery to check, so
  // a flow-case failure can be told apart from a broken `start` or `stop`. It is
  // named after nothing in the contract, so it never stands in for AC-1 or AC-2.
  it('HIVE-LIFECYCLE-STOP-HOLDS — a real start, a stop that disables and holds 20 s, the idempotent second stop, and a start that re-enables', () => {
    const world = openPrivateHive();
    try {
      const releaseA = `${world.runId}-a`;
      const started = holoHive(['start'], { home: world.home, timeoutMs: START_TIMEOUT_MS });
      expect(started.status, `holo hive start said: ${started.stdout}${started.stderr}`).toBe(0);
      expect(started.stdout.trimEnd()).toMatch(
        new RegExp(`^started hive on ${HOST} \\(pid [1-9][0-9]*, version ${releaseA}\\)$`)
      );
      const pidBefore = hivePid(world);
      expect(pidBefore).toMatch(/^[1-9][0-9]*$/);

      // ── the rendered unit, as the host holds it ──
      const unitRead = hostFileRead(`~/.config/systemd/user/${world.unit}`);
      expect(unitRead.status, `reading the unit file: ${unitRead.stderr}`).toBe(0);
      const unit = unitRead.stdout;
      const bunRead = world.hostExec('command -v bun', { timeoutS: 60 });
      expect(bunRead.status, `reading the host's bun: ${bunRead.stderr}`).toBe(0);
      const bun = bunRead.stdout.trim();
      expect(bun.startsWith('/'), `bun resolved to ${bun}`).toBe(true);
      expect(unit, 'the restart policy').toContain('Restart=always');
      expect(unit, 'the restart delay').toContain('RestartSec=2');
      expect(unit, 'the install target').toContain('WantedBy=default.target');
      // The home is an ABSOLUTE path on the host, and the program the unit runs is
      // that same home's release, started with the host's own bun by absolute path.
      const homeLine = new RegExp(
        `^Environment=HOLO_HIVE_HOME=(/\\S*/fulcrum-it/${world.runId})$`,
        'm'
      ).exec(unit);
      expect(homeLine, 'the unit names no absolute hive home').not.toBeNull();
      const unitHome = homeLine?.[1] ?? '';
      expect(unit, 'the program the unit runs').toContain(
        `ExecStart=${bun} ${unitHome}/current/packages/platform/src/hive/main.ts`
      );

      // ── the stop that holds ──
      const stopped = holoHive(['stop'], { home: world.home, timeoutMs: START_TIMEOUT_MS });
      expect(stopped.status, `holo hive stop said: ${stopped.stdout}${stopped.stderr}`).toBe(0);
      expect(stopped.stdout.trimEnd()).toBe(
        `stopped hive on ${HOST}; the unit is disabled until holo hive start`
      );
      expect(isEnabled(world)).toBe('disabled');

      sleepSync(STOP_HOLD_MS);
      const heldFacts = status(world);
      expect(heldFacts['state'], `${STOP_HOLD_MS} ms after stop`).toBe('stopped');
      expect(heldFacts['pid']).toBeNull();
      expect(routerOf(heldFacts).state, 'the router after stop').toBe('ready');
      for (const role of ['divergent', 'convergent', 'embed']) {
        expect(routerOf(heldFacts).roles[role], `router role ${role} after stop`).toBe(true);
      }
      expect(isEnabled(world)).toBe('disabled');
      const afterHold = hostFileRead(`~/.config/systemd/user/${world.unit}`);
      expect(afterHold.status, `re-reading the unit file: ${afterHold.stderr}`).toBe(0);
      expect(afterHold.stdout, 'stop removed the unit file').toBe(unit);
      const unitAtHold = isEnabled(world);

      const second = holoHive(['stop'], { home: world.home, timeoutMs: START_TIMEOUT_MS });
      expect(
        second.status,
        `the second holo hive stop said: ${second.stdout}${second.stderr}`
      ).toBe(0);
      expect(second.stdout.trimEnd()).toBe(`hive already stopped on ${HOST}; nothing changed`);

      // ── only a start brings it back, from the same release ──
      const restarted = holoHive(['start'], { home: world.home, timeoutMs: START_TIMEOUT_MS });
      expect(restarted.status, `holo hive start said: ${restarted.stdout}${restarted.stderr}`).toBe(
        0
      );
      expect(restarted.stdout.trimEnd()).toMatch(
        new RegExp(`^started hive on ${HOST} \\(pid [1-9][0-9]*, version ${releaseA}\\)$`)
      );
      expect(isEnabled(world)).toBe('enabled');
      const backFacts = waitForStatus(
        world,
        (facts) => facts['state'] === 'idle' && Number(facts['pid'] ?? 0) > 0,
        VERSION_DEADLINE_MS
      );
      expect(backFacts.facts['state']).toBe('idle');
      expect(Number(backFacts.facts['pid'])).toBeGreaterThan(0);

      observe('HIVE-LIFECYCLE-STOP-HOLDS', {
        host: HOST,
        world: world.runId,
        unit: world.unit,
        unitBytes: unit,
        bun,
        pidBefore,
        stopLine: stopped.stdout.trimEnd(),
        secondStopLine: second.stdout.trimEnd(),
        statusAfterHold: { state: heldFacts['state'], pid: heldFacts['pid'] },
        unitAfterHold: unitAtHold,
        startLine: restarted.stdout.trimEnd(),
        statusAfterStart: { state: backFacts.facts['state'], pid: backFacts.facts['pid'] },
      });
    } finally {
      world.close();
    }
  }, 3_600_000);

  // Supplementary evidence for the other half of AC-2, kept for the same reason as
  // the case above: it proves the supervision itself — the unit's own `Restart=always`
  // brings a `kill -9`'d hive back with no person and no `holo hive start`, and the
  // hive never reads `stopped` — on the same real host, with no delivery to check. It
  // is named after nothing in the contract, so it never stands in for AC-2.
  it('HIVE-CRASH-SUPERVISION — the unit brings a killed hive back with no person, and the hive never reads stopped', () => {
    const world = openPrivateHive();
    try {
      const started = holoHive(['start'], { home: world.home, timeoutMs: START_TIMEOUT_MS });
      expect(started.status, `holo hive start said: ${started.stdout}${started.stderr}`).toBe(0);
      const pidBefore = hivePid(world);
      expect(pidBefore).toMatch(/^[1-9][0-9]*$/);
      expect(isEnabled(world)).toBe('enabled');
      const beforeFacts = status(world);
      expect(beforeFacts['state']).toBe('idle');
      expect(String(beforeFacts['pid'])).toBe(pidBefore);

      // ── kill -9, then a poll every second for 15 s: nothing else is run ──
      const killed = world.hostExec(`kill -9 '${pidBefore}' && echo killed`, { timeoutS: 60 });
      expect(killed.status, `kill -9 ${pidBefore}: ${killed.stderr}`).toBe(0);

      const polls: { atMs: number; state: unknown; pid: unknown }[] = [];
      const killAt = Date.now();
      let pidAfter = '';
      while (Date.now() - killAt < RESTART_DEADLINE_MS) {
        const facts = status(world);
        polls.push({ atMs: Date.now() - killAt, state: facts['state'], pid: facts['pid'] });
        // `pid` is null while the unit owns no process (`down`), so a missing pid is
        // '0' and never an empty string: the two are different answers.
        const pid = String(facts['pid'] ?? '0');
        if (pid !== '0' && pid !== pidBefore) {
          pidAfter = pid;
          break;
        }
        sleepSync(1_000);
      }

      expect(
        pidAfter,
        `no new pid within ${RESTART_DEADLINE_MS} ms of killing ${pidBefore}: ${JSON.stringify(polls)}`
      ).not.toBe('');
      expect(pidAfter).not.toBe(pidBefore);
      // A killed hive is `down` between the kill and the restart, never `stopped`:
      // nothing disabled its unit.
      expect(
        polls.filter((poll) => poll.state === 'stopped'),
        'the hive read stopped between the kill and the new pid'
      ).toEqual([]);
      expect(isEnabled(world), 'something disabled the unit around the kill').toBe('enabled');

      // The restarted process answers the hive's own reader, so the new pid is a
      // live hive and not a pid the user manager is still writing.
      const backFacts = waitForStatus(
        world,
        (facts) => facts['state'] === 'idle' && String(facts['pid']) === pidAfter,
        VERSION_DEADLINE_MS
      );
      expect(backFacts.facts['state']).toBe('idle');
      expect(String(backFacts.facts['pid'])).toBe(pidAfter);
      expect(routerOf(backFacts.facts).state, 'the router after the restart').toBe('ready');

      observe('HIVE-CRASH-SUPERVISION', {
        host: HOST,
        world: world.runId,
        unit: world.unit,
        pidBefore,
        pidAfter,
        polls,
        restartedAfterMs: backFacts.waitedMs,
        unitAfterRestart: isEnabled(world),
        statusAfterRestart: { state: backFacts.facts['state'], pid: backFacts.facts['pid'] },
      });
    } finally {
      world.close();
    }
  }, 1_800_000);

  it('HIVE-START-REFUSES-ROUTER — start refuses by name and starts nothing when the router is dead or is not the fleet’s', () => {
    // The `stopped_private_hive` fixture, as the requirement words it: HIVE-004's
    // harness seeds three sources and their passages through the real ingestion path
    // on the host from the shipped tree, builds the database from the survivor
    // migrations only, and never starts the hive. That shape is asserted below, so
    // the refusal is proven on the world the requirement names rather than on an
    // unstated default.
    const world = openPrivateHive();
    try {
      const shape = world.hostPsql(
        [
          'select (select count(*) from sources) as sources,',
          '(select count(*) from passages where embedding is not null) as embedded,',
          '(select count(*) from hive_runs) as runs,',
          '(select count(*) from hive_delivery_outbox) as outbox,',
          "(select count(*) from pg_tables where schemaname = 'public'",
          "and tablename in ('documents', 'etl_stage', 'convex_id_map')) as non_survivor",
        ].join(' ')
      );
      expect(shape.status, `reading the world's shape: ${shape.stderr}`).toBe(0);
      const [sources, embedded, runs, outbox, nonSurvivor] = shape.stdout.trim().split('|');
      // Three sources and at least three embedded passages: the fixture's corpus.
      expect(Number(sources), `stopped_private_hive holds ${sources} sources`).toBe(3);
      expect(
        Number(embedded),
        `stopped_private_hive holds ${embedded} embedded passages`
      ).toBeGreaterThanOrEqual(3);
      // Never started: no run and no delivery, and no table the survivor set omits.
      expect(Number(runs), `stopped_private_hive holds ${runs} hive runs`).toBe(0);
      expect(Number(outbox), `stopped_private_hive holds ${outbox} deliveries`).toBe(0);
      expect(Number(nonSurvivor), 'the database is not survivor-only').toBe(0);

      // ── the home's fleet document copies, and two loopback ports nothing holds ──
      const document = hostFileRead('~/.fleet/config.json');
      expect(document.status, `reading the host's fleet document: ${document.stderr}`).toBe(0);
      const fleet = JSON.parse(document.stdout) as {
        node_id?: string;
        fleet?: { nodes?: Record<string, { router?: { port?: number } }> };
      };
      const nodeId = fleet.node_id ?? '';
      expect(
        fleet.fleet?.nodes?.[nodeId],
        'the host fleet document does not name its own node'
      ).toBeDefined();

      const listeners = world.hostExec('ss -ltnH', { timeoutS: 60 });
      expect(listeners.status, `reading the host's listeners: ${listeners.stderr}`).toBe(0);
      const held = new Set(
        listeners.stdout
          .split('\n')
          .map((line) => line.trim())
          .filter((line) => line !== '')
          .map((line) => (line.split(/\s+/)[3] ?? '').replace(/^.*:/, ''))
      );
      const pickPort = (from: number): number => {
        for (let port = from; port < from + 400; port += 1) {
          if (!held.has(String(port))) {
            held.add(String(port));
            return port;
          }
        }
        throw new Error(`HIVE008_UNAVAILABLE: no free loopback port from ${from} was found`);
      };
      const deadPort = pickPort(45_117);
      const webPort = pickPort(45_517);

      /** Writes a copy of the host's fleet document naming `port` for this node. */
      const writeCopy = (name: string, port: number): string => {
        const copy = JSON.parse(JSON.stringify(fleet)) as typeof fleet;
        const target = copy.fleet?.nodes?.[nodeId];
        if (target?.router === undefined) {
          throw new Error('HIVE008_UNAVAILABLE: the fleet copy has no router for its node');
        }
        target.router.port = port;
        const path = `${world.home}/${name}`;
        const written = hostFileWrite(path, `${JSON.stringify(copy, null, 2)}\n`);
        expect(written.status, `writing ${path}: ${written.stderr}`).toBe(0);
        return path;
      };

      const baseEnv = `cp ${hostHome(world)}/hive.env ${hostHome(world)}/hive.env.base`;
      expect(world.hostExec(baseEnv, { timeoutS: 60 }).status, 'saving <home>/hive.env').toBe(0);

      /** Points the home's own `hive.env` at one fleet document copy. */
      const pointHome = (path: string): void => {
        const relative = path.startsWith(`${world.home}/`)
          ? path.slice(world.home.length + 1)
          : path;
        const done = world.hostExec(
          [
            `cp ${hostHome(world)}/hive.env.base ${hostHome(world)}/hive.env`,
            `printf 'HIVE_FLEET_CONFIG=%s\\n' "$HOME/fulcrum-it/${world.runId}/${relative}" >> ${hostHome(world)}/hive.env`,
          ].join('\n'),
          { timeoutS: 60 }
        );
        expect(done.status, `pointing <home>/hive.env at ${path}: ${done.stderr}`).toBe(0);
      };

      // ── TC-7: a loopback port nothing listens on ──
      pointHome(writeCopy('fleet-dead-router.json', deadPort));
      const dead = holoHive(['start'], { home: world.home, timeoutMs: START_TIMEOUT_MS });
      const deadText = `${dead.stdout}${dead.stderr}`;
      expect(dead.status, `start against an unused port said: ${deadText}`).toBe(1);
      expect(deadText).toContain('FULCRUM_ROUTER_NOT_RUNNING');
      expect(deadText).toContain(HOST);
      expect(deadText).toContain('The hive was not started');
      expect(deadText.trim(), 'start printed nothing').not.toBe('');

      // ── TC-8: a real program that answers, and is not the router ──
      const web = `fulcrum-hive.${world.runId}-web.service`;
      const serving = world.hostExec(
        [
          // A stock static file server on a loopback port: it answers, and it is
          // not a model router. Its unit carries the run id, so the harness's own
          // removal takes it when this case ends, however it ends.
          `systemd-run --user --collect --unit '${web}' --working-directory "$HOME" python3 -m http.server --bind 127.0.0.1 ${webPort}`,
          'for _ in $(seq 1 40); do',
          `  if curl -s -o /dev/null -m 1 'http://127.0.0.1:${webPort}/'; then exit 0; fi`,
          '  sleep 0.5',
          'done',
          'exit 1',
        ].join('\n'),
        { timeoutS: 120 }
      );
      expect(serving.status, `starting the web server: ${serving.stderr}`).toBe(0);

      let notFleet: HoloHiveResult;
      try {
        pointHome(writeCopy('fleet-web-server.json', webPort));
        notFleet = holoHive(['start'], { home: world.home, timeoutMs: START_TIMEOUT_MS });
      } finally {
        world.hostExec(`systemctl --user stop '${web}' >/dev/null 2>&1 || true`, {
          timeoutS: 60,
        });
      }
      const notFleetText = `${notFleet.stdout}${notFleet.stderr}`;
      expect(notFleet.status, `start against the web server said: ${notFleetText}`).toBe(1);
      expect(notFleetText).toContain('FULCRUM_ROUTER_NOT_FLEET');
      expect(notFleetText).toContain('The hive was not started');

      // ── nothing was installed, enabled or started ──
      const installed = world.hostExec(
        `test -e "$HOME/.config/systemd/user/${world.unit}" && echo present || echo absent`,
        { timeoutS: 60 }
      );
      expect(installed.stdout.trim()).toBe('absent');
      const unitFiles = world.hostExec(
        `systemctl --user list-unit-files --no-legend 'fulcrum-hive.${world.runId}*'`,
        { timeoutS: 60 }
      );
      expect(unitFiles.stdout.trim()).toBe('');
      expect(status(world)['state']).toBe('stopped');

      // ── no output names a port, a loopback address or a key ──
      const everyByte = `${deadText}${notFleetText}`;
      expect(everyByte).not.toContain('127.0.0.1');
      expect(everyByte).not.toContain('sk-');
      for (const port of [deadPort, webPort]) {
        expect(everyByte, `an answer named the port ${port}`).not.toContain(String(port));
      }

      observe('HIVE-START-REFUSES-ROUTER', {
        host: HOST,
        world: world.runId,
        fixture: {
          name: 'stopped_private_hive',
          sources: Number(sources),
          embeddedPassages: Number(embedded),
          hiveRuns: Number(runs),
          deliveries: Number(outbox),
          nonSurvivorTables: Number(nonSurvivor),
        },
        deadPortRefusal: receipt(dead),
        notFleetRefusal: receipt(notFleet),
        unitFileAbsent: installed.stdout.trim(),
        unitFilesForRun: unitFiles.stdout.trim(),
        status: status(world)['state'],
        webUnit: web,
      });
    } finally {
      world.close();
    }
  }, 1_800_000);
});
