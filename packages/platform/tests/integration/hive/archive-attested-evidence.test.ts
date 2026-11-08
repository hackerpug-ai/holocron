/**
 * FIX-HIVE-006-1 — a passage from the owner's own archive grades on its recorded
 * attestation, so a hive research run finishes on the corpus the hive actually holds.
 *
 * Three cases, all on the REAL stack named by `HOLO_HIVE_HOST`:
 *
 * - `attests-the-survivor-corpus-and-finishes`  a world whose corpus has exactly the
 *   survivor copy's shape (`holocron://document/<id>` rows, no domain, no
 *   `normalized_text`, each `content_hash` re-computing over its own bytes): the real
 *   operator run attests the two documents of 500+ characters, the gate admits them at
 *   grade 3 on two independent documents, the short document is refused at grade 2, and
 *   one report and one waiting delivery are committed.
 * - `refuses-an-unbound-archive-corpus`  the same run against three archive rows that
 *   record a tampered hash, no hash, and a `document_id` that disagrees with its url:
 *   a bare scheme admits nothing, every row keeps the honest floor, and nothing is
 *   delivered.
 * - `counts-one-document-once`  the release's OWN module, executed on the host against
 *   a world's real database: two passages of one document resolve to one identity, a
 *   second document to a second, the four refusal reasons name themselves, a text an
 *   imported web row also records resolves on the web basis, the shipped stage states
 *   no floor, and the shipped gate is byte-identical to this tree's copy.
 *
 * What is real here, and never simulated: the private world from HIVE-004
 * (`openPrivateHive()` — its own home, its own survivor database in the host's
 * `fulcrum-hive-pg`, its own transient unit), the corpus written on the host by the
 * product's own `writeDocumentCorpus()` + `importBindingPackSources()` + `embedRun()`
 * from the shipped release, the hive process started from the release's own
 * `packages/platform/src/hive/main.ts`, the operator's own `bin/holo hive run`, the
 * host's keyed router serving `divergent`, `convergent` and `embed`, and the dead
 * archive address the world names (`http://127.0.0.1:9/mcp`).
 *
 * No mock, no stub, no skip. The suite fails closed when `PLATFORM_IT` is not `1` or
 * when `HOLO_HIVE_HOST` is unset, naming the setting.
 *
 *   PLATFORM_IT=1 HOLO_HIVE_HOST=<machine> \
 *     pnpm vitest run --project integration \
 *     packages/platform/tests/integration/hive/archive-attested-evidence.test.ts \
 *     -t "FIX-HIVE-006-1-attests-the-survivor-corpus-and-finishes"
 */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';

import { type HoloHiveResult, holoHive } from './harness/holo-hive';
import {
  hostFileRead,
  hostFileWrite,
  openPrivateHive,
  type PrivateHive,
} from './harness/private-hive';

const HERE = dirname(fileURLToPath(import.meta.url));
/** tests/integration/hive → this tree's shipped `evidence-gate.ts`. */
const LOCAL_EVIDENCE_GATE = resolve(HERE, '../../../src/research/evidence-gate.ts');

const PLATFORM_IT = process.env.PLATFORM_IT === '1';
const HOST = (process.env.HOLO_HIVE_HOST ?? '').trim();

/** The locked topic: the question the sprint's gate step 7 runs. */
const TOPIC = 'What limits does SQLite FTS5 place on bm25 ranking?';

/** A run is a real mission on a real pool; give it the room the CLI gives itself. */
const RUN_TIMEOUT_MS = 30 * 60_000;
/** Every case provisions its own world, corpus and (for two of them) a real run. */
const CASE_TIMEOUT_MS = 45 * 60_000;
/** A hive boots in seconds; this is the deadline before the case says it never did. */
const BOOT_DEADLINE_MS = 180_000;
/** The mission row is created by the hive's own worker, after the enqueue answers. */
const MISSION_DEADLINE_MS = 180_000;

const worlds: PrivateHive[] = [];

// ── the corpus the cases write ──────────────────────────────────────────────
//
// Every document is written by the product's own `writeDocumentCorpus()`, which is the
// writer the survivor copy was filled by: url `holocron://document/<id>`, `source_kind`
// `document`, `document_id` `<id>`, `metadata_json` `{"kind":"document_corpus_source"}`,
// `source_domain` and `normalized_text` NULL, and
// `content_hash = sha256(<id> + "\0" + <content>)` with `passages.text` holding the
// chunker's slices of that same content.
//
// Each title is a proposition, and each document's every paragraph opens with that same
// proposition, so the claim retrieval carries (the source row's title) and the quote the
// gate verifies (the passage's first 280 characters) state the same thing — which is
// what "this passage entails this claim" has to mean for the judge to agree.

const ATTEST_FTS5_STATEMENT =
  'SQLite FTS5 bm25() sums one weighted term per column against the query tokens and returns a negative number, so the strongest match is the most negative value and ascending order puts it first.';
const ATTEST_FTS5_ELABORATION =
  'bm25() accepts one argument per FTS5 column, and each argument weights how much that column contributes to the ranking: a weight of 0.0 takes a column out of the ranking and a weight above 1.0 raises its influence. FTS5 keeps its index in shadow tables beside the virtual table, so a query that calls bm25() reads the index rather than the original text column, and the function is only available on a table whose index the query can use. A table that declares no weights ranks every column equally, and the function answers one row score per match rather than a per-column breakdown.';

const ATTEST_HNSW_STATEMENT =
  'pgvector HNSW walks a layered graph and keeps at most hnsw.ef_search candidates while it searches, so raising ef_search buys recall with latency rather than reading every row.';
const ATTEST_HNSW_PARAGRAPH_TWO = `pgvector HNSW walks a layered graph and keeps at most hnsw.ef_search candidates while it searches, so raising ef_search buys recall with latency rather than reading every row. The graph is built once and reused by every query that follows: a search starts at one entry point on the top layer, descends through the layers below it, and collects candidates on the bottom layer, where it scores them against the query vector and returns the nearest ones. Every layer above the bottom one is sparse, so the descent costs a handful of comparisons, and the work that grows with the setting happens at the bottom.`;
const ATTEST_HNSW_PARAGRAPH_THREE = `pgvector HNSW walks a layered graph and keeps at most hnsw.ef_search candidates while it searches, so raising ef_search buys recall with latency rather than reading every row. Building the index takes m and ef_construction: larger m gives each node more neighbours and improves recall at the cost of memory, and ef_construction bounds how many candidates the build considers for each node. Neither setting can be changed without rebuilding the index, which is why a table that has settled on m keeps it, and why ef_search is the setting an operator reaches for when a workload changes shape.`;
const ATTEST_HNSW_PARAGRAPH_FOUR = `pgvector HNSW walks a layered graph and keeps at most hnsw.ef_search candidates while it searches, so raising ef_search buys recall with latency rather than reading every row. The setting has to be chosen per workload because it is read on every search: a value large enough to reach the rows that are actually close to the query costs proportionally more comparisons, and a value small enough to be cheap can stop before it reaches them. A query that returns fewer rows than its limit asked for is the signal that the walk ran out of candidates rather than out of matches.`;

const ATTEST_HNSW_PARAGRAPH_FIVE = `pgvector HNSW walks a layered graph and keeps at most hnsw.ef_search candidates while it searches, so raising ef_search buys recall with latency rather than reading every row. Planning matters as much as the setting: a query with a selective filter still walks the graph and then discards the rows the filter rejects, so a table whose searches are always narrow is better served by an exact scan over a smaller candidate set than by a graph walk that spends its budget on rows it will never return.`;

const ATTEST_FTS5_TEXT = `${ATTEST_FTS5_STATEMENT}\n\n${ATTEST_FTS5_ELABORATION}`;
const ATTEST_HNSW_TEXT = [
  ATTEST_HNSW_STATEMENT,
  ATTEST_HNSW_PARAGRAPH_TWO,
  ATTEST_HNSW_PARAGRAPH_THREE,
  ATTEST_HNSW_PARAGRAPH_FOUR,
  ATTEST_HNSW_PARAGRAPH_FIVE,
].join('\n\n');

const SHORT_STATEMENT =
  'The Cloudflare D1 row-size limit rejects an insert whose row crosses the documented ceiling instead of truncating it.';
const SHORT_TEXT = `${SHORT_STATEMENT} The same ceiling applies to a row an UPDATE produces, and because the ceiling is per row rather than per table, splitting a value across rows is the supported way to store more than one row allows.`;

/** The text an imported `https://sqlite.org/…` source records verbatim. */
const WEB_PAIR_STATEMENT =
  'SQLite FTS5 bm25() returns a negative number per row, so the strongest match is the most negative value and ascending order puts it first.';
const WEB_PAIR_TEXT = `${WEB_PAIR_STATEMENT} A weight of 0.0 takes a column out of the ranking and a weight above 1.0 raises its influence, and every argument is a weight for one column in the order the table declares them.`;

/** An archive document a refusal must reject: its own text never names this. */
const WITNESS_QUOTE =
  'The archive door records a document version number beside every figure it stores.';

/** One document the fixture writes into a private world's corpus. */
interface SeedDocument {
  readonly id: string;
  readonly title: string;
  readonly content: string;
  /**
   * What the row records about its own bytes. `recorded` is what the product's writer
   * leaves; the other three are the unbound shapes this task must refuse, written after
   * the writer ran.
   */
  readonly binding: 'recorded' | 'tampered' | 'missing' | 'mismatched';
}

/** One artifact the fixture imports as recorded web provenance. */
interface SeedImport {
  readonly file: string;
  readonly title: string;
  readonly sourceUrl: string;
  readonly sourceDomain: string;
  readonly retrievedAt: string;
  readonly content: string;
}

interface CorpusSeed {
  readonly missionId: string;
  readonly documents: readonly SeedDocument[];
  readonly imports: readonly SeedImport[];
}

/**
 * The survivor copy's shape: three archive rows, each `content_hash` re-computing over
 * its own `document_id` and its own bytes, and no recorded domain anywhere.
 */
function survivorShapedCorpus(runId: string): CorpusSeed {
  return {
    missionId: `fixture-${runId}`,
    documents: [
      {
        id: 'fixture-attest-fts5',
        title: ATTEST_FTS5_STATEMENT,
        content: ATTEST_FTS5_TEXT,
        binding: 'recorded',
      },
      {
        id: 'fixture-attest-pgvector',
        title: ATTEST_HNSW_STATEMENT,
        content: ATTEST_HNSW_TEXT,
        binding: 'recorded',
      },
      {
        id: 'fixture-short-d1',
        title: SHORT_STATEMENT,
        content: SHORT_TEXT,
        binding: 'recorded',
      },
    ],
    imports: [],
  };
}

/**
 * Three archive rows that record an identity and no binding: a tampered hash, no hash,
 * and a `document_id` that disagrees with the url.
 */
function unboundArchiveCorpus(runId: string): CorpusSeed {
  return {
    missionId: `fixture-${runId}`,
    documents: [
      {
        id: 'fixture-unbound-tampered',
        title: ATTEST_FTS5_STATEMENT,
        content: ATTEST_FTS5_TEXT,
        binding: 'tampered',
      },
      {
        id: 'fixture-unbound-nohash',
        title: ATTEST_HNSW_STATEMENT,
        content: ATTEST_HNSW_TEXT,
        binding: 'missing',
      },
      {
        id: 'fixture-unbound-identity',
        title: SHORT_STATEMENT,
        content: SHORT_TEXT,
        binding: 'mismatched',
      },
    ],
    imports: [],
  };
}

/**
 * The module probe's world: two attestable documents (one with two passages, one with
 * one), the three unbound documents, and one document whose text an imported web row
 * also records — the pair that proves the web basis wins.
 */
function probeArchiveCorpus(runId: string): CorpusSeed {
  return {
    missionId: `fixture-${runId}`,
    documents: [
      {
        id: 'fixture-attest-fts5',
        title: ATTEST_FTS5_STATEMENT,
        content: ATTEST_FTS5_TEXT,
        binding: 'recorded',
      },
      {
        id: 'fixture-attest-pgvector',
        title: ATTEST_HNSW_STATEMENT,
        content: ATTEST_HNSW_TEXT,
        binding: 'recorded',
      },
      {
        id: 'fixture-unbound-tampered',
        title: ATTEST_FTS5_STATEMENT,
        content: ATTEST_FTS5_TEXT,
        binding: 'tampered',
      },
      {
        id: 'fixture-unbound-nohash',
        title: ATTEST_HNSW_STATEMENT,
        content: ATTEST_HNSW_TEXT,
        binding: 'missing',
      },
      {
        id: 'fixture-unbound-identity',
        title: SHORT_STATEMENT,
        content: SHORT_TEXT,
        binding: 'mismatched',
      },
      {
        id: 'fixture-attest-webpair',
        title: WEB_PAIR_STATEMENT,
        content: WEB_PAIR_TEXT,
        binding: 'recorded',
      },
    ],
    imports: [
      {
        file: 'note-fts5-bm25.txt',
        title: WEB_PAIR_STATEMENT,
        sourceUrl: 'https://sqlite.org/fts5.html',
        sourceDomain: 'sqlite.org',
        retrievedAt: '2026-01-02T03:04:05Z',
        content: WEB_PAIR_TEXT,
      },
    ],
  };
}

// ── host plumbing ───────────────────────────────────────────────────────────

function observe(name: string, observation: Record<string, unknown>): void {
  process.stdout.write(
    `FIX-HIVE-006-1 observation ${JSON.stringify({ case: name, ...observation })}\n`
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

/** What a seeded corpus left behind, as the host read it back. */
interface CorpusCounts {
  readonly sources: number;
  readonly domained: number;
  readonly corpusSources: number;
  readonly embedded: number;
  /** `document_id` → the `sources` row's own uuid, from the product's writer. */
  readonly sourceIds: Record<string, string>;
  /** The imported web row's uuid, or null when the seed imports nothing. */
  readonly importedSourceId: string | null;
}

/**
 * The corpus script, written to the world's home and run there from the release with
 * the host's own `bun`. It reads the router's port and key variable from the host's
 * fleet document and the key itself from the host's own `router.env`; the key is never
 * printed. Every corpus row comes from the product's own writers, and every embedding
 * from the real `embed()` client through `embedRun`.
 *
 * The three unbound shapes are written AFTER `writeDocumentCorpus()` ran, because that
 * is the only way to produce a row whose identity its bytes do not bind: the survivor
 * migrations' own `sources_content_hash_binds_text` CHECK passes vacuously on a NULL
 * `normalized_text`, so a tampered digest is a row the database accepts and only the
 * module's own re-computation can refuse.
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
const databaseUrl = (process.env.DATABASE_URL || '').trim();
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
const sourceIds = {};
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
    sourceIds[document.id] = written.sourceId;
    if (document.binding === 'tampered') {
      const tampered = createHash('sha256').update('tampered:' + document.id, 'utf8').digest('hex');
      await sql.unsafe(
        "update sources set content_hash = '" + tampered + "' where id = '" + written.sourceId + "'::uuid"
      );
    } else if (document.binding === 'missing') {
      await sql.unsafe(
        "update sources set content_hash = null where id = '" + written.sourceId + "'::uuid"
      );
    } else if (document.binding === 'mismatched') {
      await sql.unsafe(
        "update sources set document_id = '" + document.id + "-other' where id = '" +
          written.sourceId + "'::uuid"
      );
    }
    ordinal += 1;
  }

  let importedSourceId = null;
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
    const pack = await importBindingPackSources(sql, {
      missionId: fixture.missionId,
      manifestPath,
      label: 'fixture-corpus',
      maxOutputTokens: 512,
    });
    importedSourceId = pack.sources[0] ? pack.sources[0].sourceId : null;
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
      sourceIds,
      importedSourceId,
      processed: run.processed,
    })
  );
} finally {
  await sql.end({ timeout: 5 });
}
`;

/** Writes the fixture JSON + script on the host and runs it from the release tree. */
function writeCorpus(world: PrivateHive, seed: CorpusSeed): CorpusCounts {
  const home = world.home.replace(/^~\//, '');
  const fixtureWritten = hostFileWrite(`${world.home}/corpus-fixture.json`, JSON.stringify(seed));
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

/**
 * The module probe as it runs on the host: the release's OWN `corpus-ground.ts` and
 * `provenance.ts`, against that world's real database, under the host's real `bun`.
 *
 * It reports what it could reach rather than failing on a missing export, so the same
 * program answers on the tree before this task and after it: before, every archive
 * probe is refused and the two helpers are absent; after, the identities, the four
 * refusal reasons and the web-basis answer are printed. The case's assertions are what
 * demand the second.
 */
const PROBE_SCRIPT = `import { readFileSync } from 'node:fs';
import * as corpusGround from './current/packages/platform/src/mission/corpus-ground.ts';
import * as provenance from './current/packages/platform/src/research/provenance.ts';
import { createSql } from './current/packages/platform/src/db/client.ts';

const fixture = JSON.parse(readFileSync('./probe-fixture.json', 'utf8'));
const databaseUrl = (process.env.DATABASE_URL || '').trim();
if (databaseUrl === '') throw new Error('archive probe: DATABASE_URL is not set');

const sql = createSql(databaseUrl);
const store = provenance.createProvenanceStore();
try {
  const candidates = await corpusGround.readCorpusProvenance(
    sql,
    fixture.probes.map(function (probe) {
      return { sourceId: probe.sourceId, quote: probe.quote };
    })
  );
  const resolved = corpusGround.resolveEvidenceProvenance({
    probes: fixture.probes,
    candidates: candidates,
    store: store,
  });
  const grounded = resolved.grounded.map(function (row) {
    return {
      evidenceId: row.evidenceId,
      basis: row.basis === undefined ? null : row.basis,
      sourceId: row.provenance.sourceId,
      documentId: row.provenance.documentId === undefined ? null : row.provenance.documentId,
    };
  });
  const refused = resolved.refused.map(function (row) {
    return { evidenceId: row.evidenceId, reason: row.reason };
  });

  function identityOf(evidenceId) {
    const found = grounded.find(function (row) {
      return row.evidenceId === evidenceId;
    });
    if (found === undefined) return null;
    return found.documentId === null ? found.sourceId : found.documentId;
  }
  const pairIdentities = new Set(
    fixture.pairEvidenceIds.map(identityOf).filter(function (identity) {
      return identity !== null;
    })
  ).size;
  const distinctIdentities = new Set(
    fixture.distinctEvidenceIds.map(identityOf).filter(function (identity) {
      return identity !== null;
    })
  ).size;
  const documents = Array.from(
    new Set(
      grounded
        .filter(function (row) {
          return row.basis === 'archive' && row.documentId !== null;
        })
        .map(function (row) {
          return row.documentId;
        })
    )
  ).sort();

  const exportsSeen = {
    reconstruct: typeof corpusGround.reconstructArchiveText,
    attest: typeof corpusGround.attestArchiveDocument,
  };

  let attested = null;
  let reconstruction = null;
  const list = candidates.get(fixture.attest.sourceId) || [];
  const own = list.find(function (candidate) {
    return candidate.sourceId === fixture.attest.sourceId;
  });
  if (own !== undefined) {
    if (typeof corpusGround.attestArchiveDocument === 'function') {
      const answer = corpusGround.attestArchiveDocument(own);
      if (answer.reason !== undefined) {
        attested = { reason: answer.reason };
      } else {
        attested = {
          documentId: answer.attested.documentId,
          length: answer.attested.text.length,
          digestMatches:
            provenance.sha256Text(answer.attested.documentId + '\\0' + answer.attested.text) ===
            answer.attested.contentHash,
        };
      }
    }
    if (typeof corpusGround.reconstructArchiveText === 'function') {
      const text = corpusGround.reconstructArchiveText(own.passages || []);
      reconstruction = { length: text === null ? null : text.length };
    }
  }

  console.log(
    JSON.stringify({
      exports: exportsSeen,
      grounded,
      refused,
      pairIdentities,
      distinctIdentities,
      documents,
      attested,
      reconstruction,
      ownRowSeen: own !== undefined,
      ownRowFields:
        own === undefined
          ? null
          : {
              sourceKind: own.sourceKind === undefined ? null : own.sourceKind,
              documentId: own.documentId === undefined ? null : own.documentId,
              passages: own.passages === undefined ? null : own.passages.length,
            },
    })
  );
} finally {
  await sql.end({ timeout: 5 });
}
`;

/** One probe the module probe runs: which `sources` row, and the quote to attest. */
interface ModuleProbe {
  readonly evidenceId: string;
  readonly claimId: string;
  readonly sourceId: string;
  readonly quote: string;
}

/** What the module probe printed, as the case reads it. */
interface ProbeAnswer {
  readonly exports: { reconstruct: string; attest: string };
  readonly grounded: Array<{
    evidenceId: string;
    basis: string | null;
    sourceId: string;
    documentId: string | null;
  }>;
  readonly refused: Array<{ evidenceId: string; reason: string }>;
  readonly pairIdentities: number;
  readonly distinctIdentities: number;
  readonly documents: string[];
  readonly attested: { documentId: string; length: number; digestMatches: boolean } | null;
  readonly reconstruction: { length: number | null } | null;
  readonly ownRowSeen: boolean;
  readonly ownRowFields: { sourceKind: string | null; documentId: string | null } | null;
}

/** Runs the module probe on the host against one world's database. */
function runModuleProbe(
  world: PrivateHive,
  probes: readonly ModuleProbe[],
  attest: { sourceId: string; quote: string },
  pairEvidenceIds: readonly string[],
  distinctEvidenceIds: readonly string[]
): ProbeAnswer {
  const home = world.home.replace(/^~\//, '');
  const written = hostFileWrite(
    `${world.home}/probe-fixture.json`,
    JSON.stringify({ probes, attest, pairEvidenceIds, distinctEvidenceIds })
  );
  expect(written.status, `writing the probe fixture: ${written.stderr}`).toBe(0);
  const script = hostFileWrite(`${world.home}/archive-probe.ts`, PROBE_SCRIPT);
  expect(script.status, `writing the probe script: ${script.stderr}`).toBe(0);

  const ran = world.hostExec(
    [
      `cd "$HOME/${home}" || exit 1`,
      'unset DATABASE_URL_OWNER',
      `DATABASE_URL=${databaseUrl(world)} bun "$HOME/${home}/archive-probe.ts"`,
    ].join('\n'),
    { timeoutS: 300 }
  );
  expect(ran.status, `running the module probe on ${HOST}: ${ran.stdout}${ran.stderr}`).toBe(0);
  const printed = ran.stdout
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.startsWith('{'))
    .pop();
  expect(printed, `the module probe printed nothing: ${ran.stdout}${ran.stderr}`).toBeDefined();
  return JSON.parse(printed ?? '{}') as ProbeAnswer;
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
    `Description=FIX-HIVE-006-1 private hive ${world.runId}`,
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

/** One evidence row as the gate payload records it. */
interface GateEvidenceRow {
  id: string;
  claimId: string;
  component: string;
  sourceId: string;
  quote: string;
  grade: number;
  entailment: number;
  disconfirmationResolved: boolean;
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
    evidence?: GateEvidenceRow[];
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

/** The host router's pool, from the host's own fleet document. */
function routerPool(): string[] {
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

describe('FIX-HIVE-006-1 — an archive passage grades on its own recorded attestation', () => {
  it(
    'FIX-HIVE-006-1-attests-the-survivor-corpus-and-finishes',
    async () => {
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

      const world = openPrivateHive({ seed: false });
      worlds.push(world);
      try {
        // ── the fixture: exactly the survivor copy's shape ──
        const counts = writeCorpus(world, survivorShapedCorpus(world.runId));
        expect(counts.sources, 'three corpus documents').toBe(3);
        expect(counts.domained, 'no row records a domain').toBe(0);
        expect(counts.corpusSources, 'every row is a holocron://document/<id> row').toBe(3);
        expect(
          psqlOne(world, 'select count(*)::text from sources where content_hash is not null'),
          'every row records a binding'
        ).toBe('3');
        expect(
          psqlOne(world, 'select count(*)::text from sources where normalized_text is not null'),
          'no row records normalized_text'
        ).toBe('0');
        expect(counts.embedded, 'at least four passages carry an embedding').toBeGreaterThanOrEqual(
          4
        );
        expect(psqlOne(world, 'select count(*)::text from hive_runs')).toBe('0');
        expect(psqlOne(world, 'select count(*)::text from hive_artifacts')).toBe('0');
        expect(psqlOne(world, 'select count(*)::text from hive_delivery_outbox')).toBe('0');

        startHive(world);
        expect(psqlOne(world, 'select count(*)::text from hive_boots')).toBe('1');

        // ── the real operator run, timed ──
        const startedAt = Date.now();
        const run = hive(world, ['run', TOPIC], RUN_TIMEOUT_MS);
        const elapsedMs = Date.now() - startedAt;
        const answered = hiveJson(run, 'holo hive run on the survivor-shaped corpus');
        const localRunId = String(answered.localRunId ?? '');
        const diagnosis = diagnose(world, localRunId);
        observe('FIX-HIVE-006-1-attests-the-survivor-corpus-and-finishes-diagnosis', {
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
        expect(answered.status, `the run ended ${String(answered.status)}`).toBe('finished');
        expect(elapsedMs).toBeLessThan(25 * 60_000);
        expect(
          psqlOne(world, `select status from hive_runs where local_run_id = '${localRunId}'::uuid`)
        ).toBe('finished');

        // ── TC-2: one report whose digest is of its own bytes ──
        const artifact = psqlOne(
          world,
          [
            'select count(*)::text from hive_artifacts',
            "where kind = 'report' and octet_length(bytes) > 0",
            "and sha256 = encode(sha256(bytes), 'hex')",
          ].join(' ')
        );
        expect(artifact).toBe('1');
        expect(psqlOne(world, 'select count(*)::text from hive_artifacts')).toBe('1');

        // ── TC-3: one waiting delivery for the dead archive address ──
        const outboxQuery = (): string =>
          psqlOne(
            world,
            `select count(*)::text || '|' || min(status) || '|' || min(reason) || '|' ||
             min(attempts)::text
             from hive_delivery_outbox where local_run_id = '${localRunId}'::uuid`
          );
        const attemptDeadline = Date.now() + 20_000;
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

        // ── TC-4 / TC-5 / TC-6: admitted on two attested documents ──
        const gate = committedGate(world);
        expect(gate.admitted).toBe(true);
        expect(gate.independentSourceCount).toBe(2);
        const evidenceRows = gate.evidence?.evidence ?? [];
        expect(evidenceRows.length, 'one evidence row per corpus document').toBe(3);

        // The document identity is the key: the gate counts one document once, so an
        // admitted row names the document — never the `sources` row's own uuid.
        const longDocumentIds = ['fixture-attest-fts5', 'fixture-attest-pgvector'];
        const admittedIds = [...(gate.admittedEvidenceIds ?? [])].sort();
        const rejectedIds = [...(gate.rejectedEvidenceIds ?? [])].sort();
        const bySourceId = new Map(evidenceRows.map((row) => [row.sourceId, row]));
        for (const documentId of longDocumentIds) {
          const row = bySourceId.get(documentId);
          expect(
            row,
            `an admitted row is keyed to its document identity ${documentId}: ${JSON.stringify(evidenceRows)}`
          ).toBeDefined();
          expect({
            id: row?.id,
            grade: row?.grade,
            resolved: row?.disconfirmationResolved,
          }).toEqual({ id: row?.id, grade: 3, resolved: true });
          expect(
            row?.entailment ?? -1,
            `the judge's score for ${documentId}`
          ).toBeGreaterThanOrEqual(0.8);
        }
        expect(admittedIds).toEqual(
          [...longDocumentIds.map((documentId) => bySourceId.get(documentId)?.id)].sort()
        );
        // The fixtures' own row uuids are nowhere in the payload's keys.
        for (const documentId of longDocumentIds) {
          expect(
            evidenceRows.map((row) => row.sourceId),
            `no row is keyed to ${documentId}'s sources-row uuid`
          ).not.toContain(counts.sourceIds[documentId]);
        }

        const shortRow = evidenceRows.find((row) => row.sourceId === 'fixture-short-d1');
        expect(shortRow, 'the short document is keyed to its own identity').toBeDefined();
        expect({ grade: shortRow?.grade, id: shortRow?.id }).toEqual({
          grade: 2,
          id: shortRow?.id,
        });
        expect(rejectedIds).toEqual([shortRow?.id]);
        // Nothing is keyed to a `sources` row's uuid: the document identity is the key.
        expect([...new Set(evidenceRows.map((row) => row.sourceId))].sort()).toEqual([
          'fixture-attest-fts5',
          'fixture-attest-pgvector',
          'fixture-short-d1',
        ]);

        // ── TC-7: every admitted entailment rests on recorded convergent calls ──
        const pool = routerPool();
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
        ).toBeGreaterThanOrEqual(2 * admittedIds.length);
        for (const call of convergent) {
          expect({
            model: Boolean(call.model_id),
            pool: pool.includes(String(call.served_by)),
          }).toEqual({ model: true, pool: true });
        }
        expect(
          psqlOne(
            world,
            "select count(*)::text from research_web_calls where branch_id like 'disconfirm:%'"
          ),
          'the probe searched the corpus and only the corpus'
        ).toBe('0');

        // ── TC-8: the template, the stage graph, the pinned role and the budget ──
        const mission = awaitMission(world, localRunId);
        expect(mission.template_version).toBe('1.0.8');
        expect(mission.compiled_plan.map((stage) => stage.stageKey)).toEqual([
          'plan',
          'retrieve',
          'extract',
          'assay',
          'challenge',
          'ground',
          'gate',
          'commit',
        ]);
        expect(mission.role_resolution.ground?.role).toBe('convergent');
        expect(mission.budget_policy.wallMs).toBe(1_440_000);

        observe('FIX-HIVE-006-1-attests-the-survivor-corpus-and-finishes', {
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
          outbox: { row: outbox, attempts: Number(outboxAttempts), deliveryId, printedDeliveryId },
          artifact,
          pool,
        });
      } finally {
        world.close();
      }
    },
    CASE_TIMEOUT_MS
  );

  it(
    'FIX-HIVE-006-1-refuses-an-unbound-archive-corpus',
    async () => {
      const world = openPrivateHive({ seed: false });
      worlds.push(world);
      try {
        const seed = unboundArchiveCorpus(world.runId);
        const counts = writeCorpus(world, seed);
        expect(counts.sources, 'three archive documents').toBe(3);
        expect(counts.domained, 'no row records a domain').toBe(0);
        expect(
          psqlOne(world, 'select count(*)::text from sources where content_hash is null')
        ).toBe('1');
        expect(
          psqlOne(
            world,
            "select count(*)::text from sources where document_id is not null and url <> 'holocron://document/' || document_id"
          ),
          'one row names a document its url does not'
        ).toBe('1');
        expect(counts.embedded, 'every passage carries an embedding').toBeGreaterThanOrEqual(3);

        startHive(world);
        expect(psqlOne(world, 'select count(*)::text from hive_boots')).toBe('1');

        const run = hive(world, ['run', TOPIC], RUN_TIMEOUT_MS);
        const answered = hiveJson(run, 'holo hive run on the unbound archive corpus');
        const localRunId = String(answered.localRunId ?? '');
        const diagnosis = diagnose(world, localRunId);
        observe('FIX-HIVE-006-1-refuses-an-unbound-archive-corpus-diagnosis', {
          host: HOST,
          world: world.runId,
          localRunId,
          answered,
          diagnosis,
        });

        // ── TC-9: suspended at the gate, at the schema's own floors ──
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
        expect(gate.independentSourceCount).toBe(0);
        expect({
          gradeFloor: gate.evidence?.gradeFloor,
          entailmentFloor: gate.evidence?.entailmentFloor,
          independentSourceFloor: gate.evidence?.independentSourceFloor,
        }).toEqual({ gradeFloor: 3, entailmentFloor: 0.8, independentSourceFloor: 2 });

        // ── TC-10: every row at the honest floor, nothing delivered ──
        const rows = gate.evidence?.evidence ?? [];
        expect(rows.length, 'one evidence row per unbound document').toBe(3);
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
        expect(psqlOne(world, 'select count(*)::text from hive_delivery_outbox')).toBe('0');
        expect(psqlOne(world, 'select count(*)::text from hive_artifacts')).toBe('0');
        const failed = psqlOne(
          world,
          `select status || '|' || coalesce(error_code, '') from hive_runs where local_run_id = '${localRunId}'::uuid`
        );
        expect(failed.startsWith('failed|')).toBe(true);
        expect(failed.slice('failed|'.length).length).toBeGreaterThan(0);

        // ── the four refusals name themselves on the SAME shipped module ──
        // An unbound row is not "no provenance": it is an archive identity whose bytes,
        // digest or words do not bind, and each of those has its own name here.
        const probes: ModuleProbe[] = [
          {
            evidenceId: 'probe-tampered',
            claimId: 'claim-tampered',
            sourceId: counts.sourceIds['fixture-unbound-tampered'] ?? '',
            quote: ATTEST_FTS5_STATEMENT,
          },
          {
            evidenceId: 'probe-nohash',
            claimId: 'claim-nohash',
            sourceId: counts.sourceIds['fixture-unbound-nohash'] ?? '',
            quote: ATTEST_HNSW_STATEMENT,
          },
          {
            evidenceId: 'probe-identity',
            claimId: 'claim-identity',
            sourceId: counts.sourceIds['fixture-unbound-identity'] ?? '',
            quote: SHORT_STATEMENT,
          },
        ];
        const answer = runModuleProbe(
          world,
          probes,
          probes[0]!,
          [probes[0]!.evidenceId],
          [probes[0]!.evidenceId, probes[1]!.evidenceId, probes[2]!.evidenceId]
        );
        const reasons = new Map(answer.refused.map((row) => [row.evidenceId, row.reason]));
        expect(reasons.get('probe-tampered')).toBe('CONTENT_HASH_MISMATCH');
        expect(reasons.get('probe-nohash')).toBe('CONTENT_HASH_MISMATCH');
        expect(reasons.get('probe-identity')).toBe('ARCHIVE_IDENTITY_MISSING');
        expect(answer.grounded, 'none of the three unbound rows grounds').toEqual([]);

        observe('FIX-HIVE-006-1-refuses-an-unbound-archive-corpus', {
          host: HOST,
          world: world.runId,
          localRunId,
          missionStatus: mission.status,
          gate: {
            admitted: gate.admitted,
            reason: gate.reason,
            independentSourceCount: gate.independentSourceCount,
            rows,
          },
          floors: {
            gradeFloor: gate.evidence?.gradeFloor,
            entailmentFloor: gate.evidence?.entailmentFloor,
            independentSourceFloor: gate.evidence?.independentSourceFloor,
          },
          outbox: 0,
          artifacts: 0,
          hiveRun: failed,
          probe: answer,
        });
      } finally {
        world.close();
      }
    },
    CASE_TIMEOUT_MS
  );

  it(
    'FIX-HIVE-006-1-counts-one-document-once',
    async () => {
      const world = openPrivateHive({ seed: false });
      worlds.push(world);
      try {
        const counts = writeCorpus(world, probeArchiveCorpus(world.runId));
        // The fixture describes six corpus documents (two attestable, the three unbound,
        // and the web-pair one) and one imported web row; `importBindingPackSources()`
        // writes its own row because its digest is over the text alone, not over the
        // document identity — so the world holds six `holocron://` rows and one web row.
        expect(counts.sources, 'six archive rows and one imported web row').toBe(7);
        expect(counts.domained, 'exactly one row records a domain').toBe(1);
        expect(counts.corpusSources, 'six rows are holocron://document/<id> rows').toBe(6);
        expect(counts.embedded, 'at least six passages carry an embedding').toBeGreaterThanOrEqual(
          6
        );
        expect(counts.importedSourceId, 'the import answered its row id').not.toBeNull();
        expect(psqlOne(world, 'select count(*)::text from hive_runs')).toBe('0');
        expect(psqlOne(world, 'select count(*)::text from hive_boots')).toBe('0');
        expect(
          psqlOne(
            world,
            `select count(*)::text from information_schema.tables
            where table_schema = 'public' and table_name in ('documents', 'etl_stage', 'convex_id_map')`
          ),
          'the survivor set carries no device graph'
        ).toBe('0');

        const fts5 = counts.sourceIds['fixture-attest-fts5'] ?? '';
        const pgvector = counts.sourceIds['fixture-attest-pgvector'] ?? '';
        const tampered = counts.sourceIds['fixture-unbound-tampered'] ?? '';
        const nohash = counts.sourceIds['fixture-unbound-nohash'] ?? '';
        const identity = counts.sourceIds['fixture-unbound-identity'] ?? '';
        const webpair = counts.sourceIds['fixture-attest-webpair'] ?? '';

        // Two passages of one document, taken from different slices of it, plus one
        // passage of another: the pair must count once and the two documents twice.
        const probes: ModuleProbe[] = [
          {
            evidenceId: 'probe-fts5-passage-0',
            claimId: 'claim-fts5-a',
            sourceId: fts5,
            quote: ATTEST_FTS5_TEXT.slice(0, 200),
          },
          {
            evidenceId: 'probe-pgvector-passage-0',
            claimId: 'claim-hnsw-a',
            sourceId: pgvector,
            quote: ATTEST_HNSW_TEXT.slice(0, 200),
          },
          {
            evidenceId: 'probe-pgvector-passage-1',
            claimId: 'claim-hnsw-b',
            sourceId: pgvector,
            quote: ATTEST_HNSW_TEXT.slice(ATTEST_HNSW_TEXT.length - 200),
          },
          {
            evidenceId: 'probe-tampered',
            claimId: 'claim-tampered',
            sourceId: tampered,
            quote: ATTEST_FTS5_STATEMENT,
          },
          {
            evidenceId: 'probe-nohash',
            claimId: 'claim-nohash',
            sourceId: nohash,
            quote: ATTEST_HNSW_STATEMENT,
          },
          {
            evidenceId: 'probe-identity',
            claimId: 'claim-identity',
            sourceId: identity,
            quote: SHORT_STATEMENT,
          },
          {
            evidenceId: 'probe-witness',
            claimId: 'claim-witness',
            sourceId: pgvector,
            quote: WITNESS_QUOTE,
          },
          {
            evidenceId: 'probe-webpair',
            claimId: 'claim-webpair',
            sourceId: webpair,
            quote: WEB_PAIR_TEXT.slice(0, 200),
          },
        ];
        const answer = runModuleProbe(
          world,
          probes,
          { sourceId: pgvector, quote: ATTEST_HNSW_STATEMENT },
          ['probe-pgvector-passage-0', 'probe-pgvector-passage-1'],
          ['probe-pgvector-passage-0', 'probe-pgvector-passage-1', 'probe-fts5-passage-0']
        );
        // The probe's own answer, before any assertion reads it: this is the receipt that
        // shows what the shipped module did with these probes on this world.
        observe('FIX-HIVE-006-1-counts-one-document-once-probe', {
          host: HOST,
          world: world.runId,
          answer,
        });

        // ── TC-11: one document counts once, two count twice ──
        expect({
          pairIdentities: answer.pairIdentities,
          distinctIdentities: answer.distinctIdentities,
        }).toEqual({ pairIdentities: 1, distinctIdentities: 2 });
        expect(answer.documents).toEqual(['fixture-attest-fts5', 'fixture-attest-pgvector']);
        const groundedByEvidenceId = new Map(answer.grounded.map((row) => [row.evidenceId, row]));
        const pairA = groundedByEvidenceId.get('probe-pgvector-passage-0');
        const pairB = groundedByEvidenceId.get('probe-pgvector-passage-1');
        expect({
          a: pairA?.documentId,
          b: pairB?.documentId,
          basis: [pairA?.basis, pairB?.basis],
        }).toEqual({
          a: 'fixture-attest-pgvector',
          b: 'fixture-attest-pgvector',
          basis: ['archive', 'archive'],
        });
        expect(groundedByEvidenceId.get('probe-fts5-passage-0')?.documentId).toBe(
          'fixture-attest-fts5'
        );

        // ── TC-12: the four refusals, and none of them grounds ──
        const reasons = new Map(answer.refused.map((row) => [row.evidenceId, row.reason]));
        expect(reasons.get('probe-tampered')).toBe('CONTENT_HASH_MISMATCH');
        expect(reasons.get('probe-nohash')).toBe('CONTENT_HASH_MISMATCH');
        expect(reasons.get('probe-identity')).toBe('ARCHIVE_IDENTITY_MISSING');
        expect(reasons.get('probe-witness')).toBe('QUOTE_NOT_ATTESTED');
        expect([...groundedByEvidenceId.keys()].sort()).toEqual([
          'probe-fts5-passage-0',
          'probe-pgvector-passage-0',
          'probe-pgvector-passage-1',
          'probe-webpair',
        ]);

        // ── TC-13: the web basis wins where a domain is recorded ──
        const web = groundedByEvidenceId.get('probe-webpair');
        expect({ basis: web?.basis, sourceId: web?.sourceId }).toEqual({
          basis: 'web',
          sourceId: counts.importedSourceId,
        });
        const importedDomain = psqlOne(
          world,
          `select source_domain from sources where id = '${String(counts.importedSourceId)}'::uuid`
        );
        expect(importedDomain).toBe('sqlite.org');

        // ── the two helpers the module exports, answering on the real row ──
        expect({ reconstruct: answer.exports.reconstruct, attest: answer.exports.attest }).toEqual({
          reconstruct: 'function',
          attest: 'function',
        });
        expect(answer.ownRowSeen, 'the probe row is reachable').toBe(true);
        expect(answer.ownRowFields).toEqual({
          sourceKind: 'document',
          documentId: 'fixture-attest-pgvector',
          // One statement carried the row and its own two slices.
          passages: 2,
        });
        expect(answer.attested).toEqual({
          documentId: 'fixture-attest-pgvector',
          length: ATTEST_HNSW_TEXT.length,
          digestMatches: true,
        });
        expect(answer.reconstruction).toEqual({ length: ATTEST_HNSW_TEXT.length });

        // ── TC-14: no floor in the shipped stage, and the shipped gate is unchanged ──
        const shipped = hostFileRead(
          `${world.home}/current/packages/platform/src/mission/corpus-ground.ts`
        );
        expect(shipped.status, `reading the shipped stage: ${shipped.stderr}`).toBe(0);
        expect(shipped.stdout.length, 'the shipped stage has content').toBeGreaterThan(1_000);
        for (const forbidden of [
          'gradeFloor:',
          'entailmentFloor:',
          'independentSourceFloor:',
          'ladderSearch',
          "from '../web/",
          "from '../fulcrum/",
        ]) {
          expect({
            forbidden,
            occurrences: shipped.stdout.split(forbidden).length - 1,
          }).toEqual({ forbidden, occurrences: 0 });
        }
        const localDigest = createHash('sha256')
          .update(readFileSync(LOCAL_EVIDENCE_GATE))
          .digest('hex');
        const home = world.home.replace(/^~\//, '');
        const shippedGate = world.hostExec(
          `sha256sum "$HOME/${home}/current/packages/platform/src/research/evidence-gate.ts"`,
          { timeoutS: 60 }
        );
        expect(shippedGate.status, `digesting the shipped gate: ${shippedGate.stderr}`).toBe(0);
        const shippedDigest = shippedGate.stdout.trim().split(/\s+/)[0] ?? '';
        expect(localDigest).toMatch(/^[0-9a-f]{64}$/);
        expect(shippedDigest, "the shipped gate is byte-identical to this tree's copy").toBe(
          localDigest
        );

        observe('FIX-HIVE-006-1-counts-one-document-once', {
          host: HOST,
          world: world.runId,
          corpus: counts,
          answer,
          web: { basis: web?.basis, sourceId: web?.sourceId, domain: importedDomain },
          digests: { local: localDigest, shipped: shippedDigest },
        });
      } finally {
        world.close();
      }
    },
    CASE_TIMEOUT_MS
  );
});

// A world that a failing case left open is removed once the suite ends, the way HIVE-004
// registers it. `close()` is idempotent, so the per-case `finally` above keeps the
// cleanup close to its failure.
afterAll(() => {
  for (const world of worlds) {
    try {
      world.close();
    } catch (error) {
      process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
    }
  }
}, 900_000);
