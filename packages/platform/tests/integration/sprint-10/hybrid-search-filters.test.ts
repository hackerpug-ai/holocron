/**
 * LIB10-002 — hybrid_search scope:'documents' applies researchType and
 * isPublic, refuses unknown nested filter keys, pre-filters BOTH candidate
 * legs (one MATERIALIZED filtered-passages CTE), keeps totalResults as the
 * returned-row count, and carries the archive facets.
 *
 * Every leg drives the REAL server (createMcpServer + MCP SDK Client over
 * InMemoryTransport) — the executor has no parse of its own, so the strict
 * nested-filter gate can only be proven through the SDK's Zod layer.
 *
 * Starvation world (starvation_world fixture) on the lane-private database
 * holocron_test_s10_hybrid: migrations in beforeAll, TRUNCATE documents /
 * passages / sources CASCADE, 64 documents (55 latency research notes, 5
 * sourdough digest docs in the filtered cell, 4 latency transcripts), one
 * passage per document through the REAL writeDocumentCorpus, embedded
 * through the REAL fleet pass (embedRun + embedVerify, 1024-dim, zero nulls).
 *
 * The starvation corpus does not depend on ranking: the cell's documents
 * share no word with the lane query (the FTS leg cannot reach them), and 59
 * out-of-cell documents (more than the candidateLimit floor of 50 at limit
 * 10) contain the query term verbatim. Under the post-filter design both
 * global top-50 candidate lists hold only out-of-cell passages, so the cell
 * call returns 0 rows (measured in RED).
 *
 * Run (worktree root):
 *   env PLATFORM_IT=1 HOLO_DANGEROUS_ALLOW_PROD_DB=1 \
 *     FLEET_URL=http://127.0.0.1:4545 \
 *     DATABASE_URL=postgres://127.0.0.1:5432/holocron_test_s10_hybrid \
 *     ./node_modules/.bin/vitest run --project integration \
 *     packages/platform/tests/integration/sprint-10/hybrid-search-filters.test.ts
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createSql, type Sql } from '../../../src/db/client.ts';
import { applyMigrations } from '../../../src/db/migrate.ts';
import { writeDocumentCorpus } from '../../../src/etl/corpus-write.ts';
import { deterministicUuidV7 } from '../../../src/etl/deterministic-uuidv7.ts';
import { embed } from '../../../src/inference/embed.ts';
import { resolveModel } from '../../../src/inference/resolve-model.ts';
import { createMcpServer } from '../../../src/mcp/gateway.ts';
import { getTool } from '../../../src/tools/registry.ts';

const PLATFORM_IT = process.env.PLATFORM_IT === '1';
const DATABASE_URL = process.env.DATABASE_URL?.trim() ?? '';
const LANE_DB_NAME = 'holocron_test_s10_hybrid';
const SEED_TIMEOUT_MS = 900_000;
const FLEET_TIMEOUT_MS = 420_000;

const itLive = (
  name: string,
  fn: () => Promise<unknown> | undefined,
  timeout = FLEET_TIMEOUT_MS
) => {
  if (PLATFORM_IT) it(name, fn, timeout);
  else it.skip(name, fn);
};

const HERE = import.meta.dirname;
const REPO_ROOT = resolve(HERE, '../../../../..');
const EVIDENCE_DIR = resolve(REPO_ROOT, '.tmp/LIB10-002');
/** Sprint-start recording of the unfiltered answers (write-once). */
const RED_CAPTURE_PATH = resolve(EVIDENCE_DIR, 'red/unfiltered-capture.json');

/** Deterministic id base (2026-09-16T00:00:00Z) — stable across runs. */
const DOC_MS_BASE = 1_764_988_800_000;
const CORPUS_TAG = 'lib10-002';
const EXPECTED_DIM = 1024;
const LANE_QUERY = 'latency';

/** The filtered cell: digest / quick / archived, is_public false C1-C4, NULL C5. */
const CELL_FILTERS = { category: 'digest', researchType: 'quick', status: 'archived' } as const;

/**
 * Pinned sprint-start capture of the unfiltered answers (evidence
 * .tmp/LIB10-002/red/unfiltered-capture.json, recorded by the first lane run
 * on the sprint-start SHA before any product change). Placeholders until the
 * recording run fills them; the pinned assertions are active on every run
 * that is not itself the recording run.
 */
const PINNED_DOCUMENTS_IDS: string[] = [
  '019af187-cc36-7bf8-8af2-a26220c82e3d',
  '019af187-cc34-73a8-a3bf-b5e60414f3f5',
  '019af187-cc33-74c7-a47b-1ee49caf4ba6',
  '019af187-cc2a-7d76-b3b9-85b09534a842',
  '019af187-cc35-7e67-b183-042334464442',
  '019af187-cc31-75cc-aaad-3bd9ab18a549',
  '019af187-cc2d-712a-9baa-6467fb84c7b4',
  '019af187-cc2e-7592-88eb-08878d125bee',
  '019af187-cc14-7899-a620-ac2ef8e9819d',
  '019af187-cc32-7b83-9612-9872b6c5dac8',
];
const PINNED_DOCUMENTS_SCORES: number[] = [
  0.03278688524590164, 0.031024531024531024, 0.031009615384615385, 0.0293236301369863,
  0.02832415420928403, 0.02813852813852814, 0.027984344422700588, 0.027650648360030512,
  0.0266553480475382, 0.02662057044079516,
];
const PINNED_OMITTED_IDS: string[] = [
  '019af187-cc36-7c3a-8fbb-bb27bb002752',
  '019af187-cc34-7733-962d-df97c9075330',
  '019af187-cc33-7abd-8f21-44ccf7c8de8b',
  '019af187-cc2a-74a6-a3bc-d5af758a18f4',
  '019af187-cc35-7a48-ba00-3f3222d5de97',
  '019af187-cc31-7ae6-9474-adbdfc638f5d',
  '019af187-cc2d-7440-9bdd-e94d92a73058',
  '019af187-cc2e-708a-854d-5774d31a7901',
  '019af187-cc14-7332-8799-256b882bf49f',
  '019af187-cc32-79d6-9954-423fdf31fb5d',
];
const PINNED_OMITTED_SCORES: number[] = [
  0.03278688524590164, 0.031024531024531024, 0.031009615384615385, 0.0293236301369863,
  0.02832415420928403, 0.02813852813852814, 0.027984344422700588, 0.027650648360030512,
  0.0266553480475382, 0.02662057044079516,
];
const PINNED_EMBED_MODEL_ID = 'qwen3-embedding';

type SeedDoc = {
  key: string;
  title: string;
  body: string;
  category: string;
  researchType: string;
  status: string;
  isPublic: boolean | null;
};

/**
 * 55 UNIQUE themes — one per O document. No rotation: rotated themes made
 * bodies lexically near-identical, and the resulting ts_rank_cd / cosine
 * near-ties flipped the unfiltered top-10 order between seeds (AC-4 pins
 * that order). Unique vocabulary keeps both legs well-separated and the
 * ranking deterministic across re-seeds.
 */
const O_THEMES = [
  'tail latency after the scheduler rewrite',
  'median request latency across the whole fleet',
  'p99 latency spikes during the nightly batch window',
  'cold-start latency on the freshly provisioned node',
  'write-path latency while the index rebuild ran',
  'read-path latency under the new cache tier',
  'latency budget burn in the gateway hop',
  'queue wait dominating end-to-end latency',
  'latency regression traced to a provider change',
  'steady-state latency after the routing fix',
  'latency percentiles flattened by request coalescing',
  'dns resolution adding hidden latency to every call',
  'tls handshake latency on resumed connections',
  'garbage collection pauses inflating tail latency',
  'connection pool exhaustion doubling observed latency',
  'latency owed to the overloaded replica',
  'streaming first-token latency after the prompt cache warm',
  'latency introduced by the cross-region hop',
  'disk flush latency on the write-ahead log',
  'kernel scheduling latency under cpu contention',
  'latency from the json serialization path',
  'uploader retry storms stretching p95 latency',
  'latency measured at the edge versus the origin',
  'webhook delivery latency during the backlog drain',
  'query planning latency on the wide join',
  'latency cliff past sixty concurrent requests',
  'cache stampede latency spike after the key expiry',
  'latency noise floor on the idle cluster',
  'embedding batch latency in the nightly run',
  'latency attribution split between network and compute',
  'heartbeat latency drift across the worker pool',
  'latency spike correlated with the snapshot upload',
  'compaction latency spikes on the log-structured store',
  'latency headroom left in the slo budget',
  'redirect chains adding whole seconds of latency',
  'latency variance across availability zones',
  'rate limiter queuing latency under burst traffic',
  'latency improvement from the protocol upgrade',
  'shader compile latency on the first frame',
  'sub-millisecond latency on the pinned-core path',
  'latency amplification through the retry budget',
  'keep-alive reuse cutting connection latency',
  'latency cost of the extra validation pass',
  'backpressure signaling flattening queue latency',
  'latency dip during the maintenance window',
  'tablet split latency on the sharded store',
  'latency flat after the index warm-up',
  'priority queue starvation lifting tail latency',
  'latency bounds from the scheduler deadline',
  'compression trade-offs on transfer latency',
  'latency outliers clustered at the top of the hour',
  'warm pool residency taming cold latency',
  'latency convergence after the routing table sync',
  'thundering herd latency on the shared counter',
  'latency ledger kept per tenant for the review',
];

/**
 * Per-document repetition of the query term. ts_rank_cd on a single-lexeme
 * query depends only on the term's occurrence count — every O passage with
 * the same count ties EXACTLY (all-5s tied at 5.4), and the tie-break rides
 * on the heap order of the seq scan, which varies between seeds. A unique
 * count per carrier passage makes the FTS ranking a total order, so the
 * pinned unfiltered capture reproduces across re-seeds.
 */
function latencyRepeats(n: number): string {
  return ` Sampled again:${' latency,'.repeat(n)} end of run.`;
}

function oDoc(n: number): SeedDoc {
  const closers = [
    'The on-call rotation flagged the latency trend in the weekly review.',
    'Dashboards chart the latency trend hourly.',
    'A follow-up ticket tracks the latency budget left this quarter.',
  ];
  return {
    key: `O${n}`,
    title: `Latency field note ${n}`,
    body:
      `Latency note ${n}: ${O_THEMES[n - 1]}. ` +
      `Request latency averaged ${18 + ((n * 7) % 23)}ms this week, and the ` +
      `${n % 2 === 0 ? 'cold-start' : 'steady-state'} latency budget still holds after the routing change. ` +
      closers[n % 3] +
      latencyRepeats(6 + n),
    category: 'research',
    researchType: 'deep',
    status: 'published',
    isPublic: n % 2 === 1,
  };
}

function cDoc(n: number): SeedDoc {
  return {
    key: `C${n}`,
    title: `Sourdough bake log ${n}`,
    body:
      `Sourdough log ${n}: the starter doubled in ${3 + n} hours, the crumb stayed open ` +
      `after a cold retard, and the crust sang while cooling. Hydration drifted to ` +
      `${74 + n} percent, so the next bake shortens the autolyse.`,
    category: 'digest',
    researchType: 'quick',
    status: 'archived',
    isPublic: n === 5 ? null : false,
  };
}

function xDoc(n: number): SeedDoc {
  return {
    key: `X${n}`,
    title: `Hallway transcript ${n} on tail latency`,
    body:
      `Transcript ${n}: we traced user-visible latency to the cache tier; request latency ` +
      `dropped ${8 + n * 3}ms after the warm pool change, and the on-call rotation felt it.` +
      latencyRepeats(n),
    category: 'transcript',
    researchType: 'web',
    status: 'draft',
    isPublic: true,
  };
}

/** O1-O55, C1-C5, X1-X4 — exactly 64 documents. */
const CORPUS: SeedDoc[] = [
  ...Array.from({ length: 55 }, (_, i) => oDoc(i + 1)),
  ...Array.from({ length: 5 }, (_, i) => cDoc(i + 1)),
  ...Array.from({ length: 4 }, (_, i) => xDoc(i + 1)),
];

const corpusIndex = (key: string): number => CORPUS.findIndex((d) => d.key === key);
const docId = (key: string): string => {
  const index = corpusIndex(key);
  if (index < 0) throw new Error(`corpus key ${key} missing`);
  return deterministicUuidV7(DOC_MS_BASE + index, `doc:${CORPUS_TAG}:${index}`);
};
const CELL_IDS = ['C1', 'C2', 'C3', 'C4', 'C5'].map(docId);
const X_IDS = ['X1', 'X2', 'X3', 'X4'].map(docId);

/** The corpus must satisfy the starvation contract before anything runs. */
function assertStarvationContract(): void {
  if (CORPUS.length !== 64) throw new Error('starvation contract: corpus must hold 64 documents');
  const o = CORPUS.filter((d) => d.key.startsWith('O'));
  const c = CORPUS.filter((d) => d.key.startsWith('C'));
  const x = CORPUS.filter((d) => d.key.startsWith('X'));
  if (o.length !== 55) throw new Error('starvation contract: O spread must be 55');
  if (c.length !== 5) throw new Error('starvation contract: cell must be 5');
  if (x.length !== 4) throw new Error('starvation contract: X spread must be 4');

  const oOdd = o.filter((d, i) => (i + 1) % 2 === 1 && d.isPublic === true).length;
  const oEven = o.filter((d, i) => (i + 1) % 2 === 0 && d.isPublic === false).length;
  if (oOdd !== 28 || oEven !== 27) {
    throw new Error(`starvation contract: O parity broken (odd true ${oOdd}, even false ${oEven})`);
  }
  for (const doc of c.slice(0, 4)) {
    if (doc.isPublic !== false) throw new Error(`starvation contract: ${doc.key} must be private`);
  }
  if (c[4]?.isPublic !== null) throw new Error('starvation contract: C5 must be written NULL');
  for (const doc of x) {
    if (doc.isPublic !== true) throw new Error(`starvation contract: ${doc.key} must be public`);
  }

  // The FTS leg must not be able to reach the cell: no 'latenc' substring
  // anywhere in title or body.
  for (const doc of c) {
    if (`${doc.title} ${doc.body}`.toLowerCase().includes('latenc')) {
      throw new Error(`starvation contract: ${doc.key} leaks the query lexeme`);
    }
  }
  // 59 out-of-cell documents carry the query term verbatim (55 O + 4 X) —
  // more than the candidateLimit floor of max(limit*5, 50) at limit 10.
  const carriers = [...o, ...x].filter((d) =>
    `${d.title} ${d.body}`.toLowerCase().includes(LANE_QUERY)
  );
  if (carriers.length !== 59) {
    throw new Error(`starvation contract: carrier spread must be 59 (got ${carriers.length})`);
  }
  const distinctBodies = new Set(CORPUS.map((d) => d.body)).size;
  if (distinctBodies !== 64) throw new Error('starvation contract: bodies must be distinct');
  if (new Set(O_THEMES).size !== 55) {
    throw new Error('starvation contract: O themes must be unique');
  }
  // Every carrier passage must hold a DISTINCT total query-term count: equal
  // counts tie ts_rank_cd exactly and the tie-break rides on heap order.
  const carrierCounts = [...o, ...x].map(
    (d) => `${d.title} ${d.body}`.toLowerCase().split('latency').length - 1
  );
  if (new Set(carrierCounts).size !== carrierCounts.length) {
    throw new Error('starvation contract: carrier latency counts must be pairwise distinct');
  }
}

type HybridRow = {
  _id?: string;
  title?: string;
  content?: string;
  score?: number;
  documentId?: string;
  category?: string;
  status?: string;
  isPublic?: boolean;
  updatedAt?: string;
  researchType?: string;
};

type HybridPayload = {
  results?: HybridRow[];
  totalResults?: number;
  searchMethod?: string;
  facets?: { category?: string[]; researchType?: string[]; status?: string[] };
};

function writeArtifact(name: string, data: unknown): void {
  const target = resolve(EVIDENCE_DIR, name);
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, `${JSON.stringify(data, null, 2)}\n`);
}

function laneDatabaseName(url: string): string {
  try {
    return new URL(url).pathname.replace(/^\//, '');
  } catch {
    return '';
  }
}

/** The lane writes only to its own throwaway database — refuse anything else. */
function assertLaneDatabase(): void {
  const name = laneDatabaseName(DATABASE_URL);
  if (name !== LANE_DB_NAME) {
    throw new Error(
      `LIB10-002 lane refuses database '${name || '(unset DATABASE_URL)'}' — this lane writes only to ${LANE_DB_NAME}`
    );
  }
}

async function ensureLaneDatabase(): Promise<Sql> {
  assertLaneDatabase();
  const adminUrl = new URL(DATABASE_URL);
  adminUrl.pathname = '/postgres';
  const admin = createSql(adminUrl.toString(), { max: 1 });
  try {
    const existing = await admin`SELECT 1 FROM pg_database WHERE datname = ${LANE_DB_NAME}`;
    if (existing.length === 0) {
      await admin.unsafe(`CREATE DATABASE ${LANE_DB_NAME}`);
    }
  } finally {
    await admin.end({ timeout: 5 }).catch(() => undefined);
  }
  const migrated = await applyMigrations({ databaseUrl: DATABASE_URL });
  if (!migrated.ok) {
    throw new Error(`LIB10-002 migrations failed: ${JSON.stringify(migrated)}`);
  }
  return createSql(DATABASE_URL);
}

async function withSdk<T>(fn: (client: Client) => Promise<T>): Promise<T> {
  const server = createMcpServer();
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  await server.connect(serverTransport);
  const client = new Client({ name: 'lib10-002-lane', version: '1.0.0' });
  await client.connect(clientTransport);
  try {
    return await fn(client);
  } finally {
    try {
      await client.close();
    } catch {
      // Already closed.
    }
    try {
      await server.close();
    } catch {
      // Already closed.
    }
  }
}

async function callHybrid(
  client: Client,
  args: Record<string, unknown>
): Promise<{ isError: boolean; text: string; payload?: HybridPayload }> {
  const result = await client.callTool({ name: 'hybrid_search', arguments: args });
  const text = (Array.isArray(result.content) ? result.content : [])
    .map((part) => (part as { text?: string }).text ?? '')
    .join(' ');
  return {
    isError: result.isError === true,
    text,
    payload: (result as { structuredContent?: HybridPayload }).structuredContent,
  };
}

/** Registry hybrid_search output schema, strict — the declared contract. */
function strictOutputSchema(): { safeParse: (value: unknown) => { success: boolean } } {
  return (
    getTool('hybrid_search').outputSchema as unknown as {
      strict: () => { safeParse: (value: unknown) => { success: boolean } };
    }
  ).strict();
}

function toVectorLiteral(vector: number[]): string {
  return `[${vector.join(',')}]`;
}

/** SHOW on a FRESH connection — database-level GUCs apply at connect time. */
async function freshShowEnableSeqscan(): Promise<string> {
  const probe = createSql(DATABASE_URL, { max: 1 });
  try {
    const rows = await probe<{ enable_seqscan: string }[]>`SHOW enable_seqscan`;
    return rows[0]?.enable_seqscan ?? '';
  } finally {
    await probe.end({ timeout: 5 }).catch(() => undefined);
  }
}

/** Real fleet embedding pass over every not-yet-embedded passage. */
async function embedRun(db: Sql): Promise<number> {
  const pending = await db<{ id: string; text: string }[]>`
    SELECT id::text AS id, text FROM passages WHERE embedding IS NULL
  `;
  for (const passage of pending) {
    const vector = await embed(passage.text, 'document');
    if (vector.length !== EXPECTED_DIM) {
      throw new Error(`fleet embed dimension ${vector.length} !== ${EXPECTED_DIM}`);
    }
    await db`
      UPDATE passages SET embedding = ${toVectorLiteral(vector)}::vector
      WHERE id = ${passage.id}::uuid
    `;
  }
  return pending.length;
}

describe('LIB10-002: hybrid_search documents filters, recall, and facets', () => {
  let sql: Sql | null = null;
  let seeded = false;
  let embedModelId = '';
  let embedModelRevision: string | null = null;
  let priorDangerousOverride: string | undefined;

  beforeAll(async () => {
    if (!PLATFORM_IT) return;
    assertStarvationContract();
    priorDangerousOverride = process.env.HOLO_DANGEROUS_ALLOW_PROD_DB;
    process.env.HOLO_DANGEROUS_ALLOW_PROD_DB = '1';
    sql = await ensureLaneDatabase();

    // Hermetic wipe on the lane-private database only.
    await sql`TRUNCATE documents, passages, sources CASCADE`;

    // 64 documents rows (sprint-09 lane column shape), pinned created_at.
    for (const [index, doc] of CORPUS.entries()) {
      await sql`
        INSERT INTO documents (
          id, title, content, category, status, research_type, is_public, updated_at, created_at
        ) VALUES (
          ${docId(doc.key)}::uuid,
          ${doc.title},
          ${doc.body},
          ${doc.category},
          ${doc.status},
          ${doc.researchType},
          ${doc.isPublic},
          ${new Date(DOC_MS_BASE + index + 1000)},
          ${new Date(DOC_MS_BASE + index)}
        )
      `;
    }

    // Passages through the REAL writeDocumentCorpus — one per document.
    const corpusReport: Array<{ key: string; passageCount: number }> = [];
    for (const [index, doc] of CORPUS.entries()) {
      const written = await writeDocumentCorpus(sql, {
        id: docId(doc.key),
        title: doc.title,
        content: doc.body,
        created_at_ms: DOC_MS_BASE + index,
      });
      if (written.passageCount !== 1) {
        throw new Error(`${doc.key}: expected exactly 1 passage, got ${written.passageCount}`);
      }
      corpusReport.push({ key: doc.key, passageCount: written.passageCount });
    }

    // Real fleet embedding pass + verify (zero nulls, 1024-dim).
    const embeddedCount = await embedRun(sql);
    if (embeddedCount !== 64) {
      throw new Error(`embedding pass covered ${embeddedCount} passages, expected 64`);
    }
    const nullCount = await sql<{ count: string }[]>`
      SELECT count(*)::text AS count FROM passages WHERE embedding IS NULL
    `;
    expect(Number(nullCount[0]?.count ?? -1), 'fleet embedding pass left nulls').toBe(0);

    // Normalize planner statistics every run. Mirrored rank pairs (a,b)/(b,a)
    // produce EXACT fused-score ties, and the unfiltered statement's
    // ORDER BY rrf_score DESC has no secondary key — the tie order is the
    // plan's scan order, which autovacuum ANALYZE timing otherwise perturbs
    // between runs. Deterministic stats keep the pinned unfiltered capture
    // (AC-4) byte-reproducible across re-seeds.
    await sql`ANALYZE documents`;
    await sql`ANALYZE passages`;
    await sql`ANALYZE sources`;

    // Fixture self-checks: 64 docs, public/private 32/32 under COALESCE.
    const worldCounts = await sql<
      {
        documents: number;
        publicCount: number;
        privateCount: number;
      }[]
    >`
      SELECT
        count(*)::int AS documents,
        count(*) FILTER (WHERE COALESCE(is_public, false))::int AS "publicCount",
        count(*) FILTER (WHERE NOT COALESCE(is_public, false))::int AS "privateCount"
      FROM documents
    `;
    expect(worldCounts[0]?.documents).toBe(64);
    expect(worldCounts[0]?.publicCount).toBe(32);
    expect(worldCounts[0]?.privateCount).toBe(32);

    const resolved = await resolveModel('embed', { skipHealth: true });
    embedModelId = resolved.litellmModelId;
    embedModelRevision = resolved.modelRevision;

    seeded = true;
    writeArtifact('seed.json', {
      task: 'LIB10-002',
      database: DATABASE_URL,
      corpusTag: CORPUS_TAG,
      documents: 64,
      passages: 64,
      publicCount: 32,
      privateCount: 32,
      cellIds: CELL_IDS,
      xIds: X_IDS,
      embedModelId,
      embedModelRevision,
      corpus: corpusReport,
    });
  }, SEED_TIMEOUT_MS);

  afterAll(async () => {
    if (PLATFORM_IT) {
      if (priorDangerousOverride === undefined) {
        delete process.env.HOLO_DANGEROUS_ALLOW_PROD_DB;
      } else {
        process.env.HOLO_DANGEROUS_ALLOW_PROD_DB = priorDangerousOverride;
      }
      if (sql) {
        // Belt: the seqscan leg resets in finally; reset again so a crashed
        // leg can never leave the database with enable_seqscan off.
        await sql
          .unsafe(`ALTER DATABASE ${LANE_DB_NAME} RESET enable_seqscan`)
          .catch(() => undefined);
      }
    }
    await sql?.end({ timeout: 5 }).catch(() => undefined);
    sql = null;
  });

  itLive('LIB10-002 AC-1 / TC-1: the narrow filtered cell is returned whole', async () => {
    expect(seeded).toBe(true);
    await withSdk(async (client) => {
      const cell = await callHybrid(client, {
        query: LANE_QUERY,
        limit: 10,
        scope: 'documents',
        filters: { ...CELL_FILTERS },
      });
      expect(cell.isError).not.toBe(true);
      const payload = cell.payload;
      expect(payload, 'cell call returned structuredContent').toBeDefined();

      const rows = payload?.results ?? [];
      expect(rows.length, 'cell must return all 5 rows (RED start signature: 0)').toBe(5);
      expect(payload?.totalResults).toBe(5);
      expect(payload?.totalResults).toBe(rows.length);

      expect(new Set(rows.map((r) => r.documentId))).toEqual(new Set(CELL_IDS));
      const violations = rows.filter(
        (r) => r.category !== 'digest' || r.researchType !== 'quick' || r.status !== 'archived'
      );
      expect(violations, 'no row may violate a predicate').toEqual([]);

      // The returned set equals the SQL cell exactly.
      expect(sql).toBeTruthy();
      const db = sql as Sql;
      const sqlCell = await db<{ id: string }[]>`
        SELECT id::text AS id FROM documents
        WHERE category = 'digest' AND research_type = 'quick' AND status = 'archived'
      `;
      expect(new Set(sqlCell.map((r) => r.id))).toEqual(new Set(CELL_IDS));

      writeArtifact('AC-1.json', payload);
    });
  });

  itLive('LIB10-002 AC-2 / TC-2: recall holds on the HNSW index (enable_seqscan off)', async () => {
    expect(seeded).toBe(true);
    expect(sql).toBeTruthy();
    const db = sql as Sql;
    await db.unsafe(`ALTER DATABASE ${LANE_DB_NAME} SET enable_seqscan = off`);
    try {
      const during = await freshShowEnableSeqscan();
      expect(during, 'SHOW enable_seqscan during the leg').toBe('off');

      await withSdk(async (client) => {
        const cell = await callHybrid(client, {
          query: LANE_QUERY,
          limit: 10,
          scope: 'documents',
          filters: { ...CELL_FILTERS },
        });
        expect(cell.isError).not.toBe(true);
        const rows = cell.payload?.results ?? [];
        expect(rows.length, 'cell under the forced index plan').toBe(5);
        expect(new Set(rows.map((r) => r.documentId))).toEqual(new Set(CELL_IDS));

        const cellFalse = await callHybrid(client, {
          query: LANE_QUERY,
          limit: 10,
          scope: 'documents',
          filters: { ...CELL_FILTERS, isPublic: false },
        });
        expect(cellFalse.isError).not.toBe(true);
        const falseRows = cellFalse.payload?.results ?? [];
        expect(falseRows.length, 'cell + isPublic false under the forced index plan').toBe(5);
        expect(falseRows.map((r) => r.documentId)).toContain(docId('C5'));

        writeArtifact('AC-2.json', {
          enableSeqscanDuring: during,
          cell: cell.payload,
          cellFalse: cellFalse.payload,
        });
      });
    } finally {
      await db.unsafe(`ALTER DATABASE ${LANE_DB_NAME} RESET enable_seqscan`);
    }
    const after = await freshShowEnableSeqscan();
    expect(after, 'SHOW enable_seqscan after the reset').toBe('on');
  });

  itLive(
    'LIB10-002 AC-3 / TC-3: researchType and isPublic are real predicates; isPublic is COALESCEd',
    async () => {
      expect(seeded).toBe(true);
      expect(sql).toBeTruthy();
      const db = sql as Sql;
      const privateIds = new Set(
        (
          await db<{ id: string }[]>`
            SELECT id::text AS id FROM documents WHERE NOT COALESCE(is_public, false)
          `
        ).map((r) => r.id)
      );
      expect(privateIds.size).toBe(32);

      await withSdk(async (client) => {
        const web = await callHybrid(client, {
          query: LANE_QUERY,
          limit: 20,
          scope: 'documents',
          filters: { researchType: 'web' },
        });
        expect(web.isError).not.toBe(true);
        expect(web.payload?.results ?? [], 'researchType web returns exactly X1-X4').toHaveLength(
          4
        );
        expect(new Set((web.payload?.results ?? []).map((r) => r.documentId))).toEqual(
          new Set(X_IDS)
        );

        const priv = await callHybrid(client, {
          query: LANE_QUERY,
          limit: 20,
          scope: 'documents',
          filters: { isPublic: false },
        });
        expect(priv.isError).not.toBe(true);
        const privRows = priv.payload?.results ?? [];
        expect(privRows.length, 'isPublic false fills the limit-20 page').toBe(20);
        for (const row of privRows) {
          expect(
            privateIds.has(row.documentId ?? ''),
            `row ${row.documentId} must be private`
          ).toBe(true);
          expect(row.isPublic, 'no public row may leak under isPublic false').toBe(false);
        }

        const cellFalse = await callHybrid(client, {
          query: LANE_QUERY,
          limit: 10,
          scope: 'documents',
          filters: { ...CELL_FILTERS, isPublic: false },
        });
        expect(cellFalse.isError).not.toBe(true);
        const cellFalseRows = cellFalse.payload?.results ?? [];
        expect(cellFalseRows.length).toBe(5);
        const c5Row = cellFalseRows.find((r) => r.documentId === docId('C5'));
        expect(c5Row, 'C5 (NULL is_public) is private under COALESCE').toBeDefined();
        expect(c5Row?.isPublic, 'the C5 row carries isPublic false, never a missing field').toBe(
          false
        );

        const cellTrue = await callHybrid(client, {
          query: LANE_QUERY,
          limit: 10,
          scope: 'documents',
          filters: { ...CELL_FILTERS, isPublic: true },
        });
        expect(cellTrue.isError, 'unsatisfiable filters must not error').not.toBe(true);
        expect(cellTrue.payload?.results).toEqual([]);
        expect(cellTrue.payload?.totalResults).toBe(0);

        writeArtifact('AC-3.json', {
          web: web.payload,
          private: priv.payload,
          cellFalse: cellFalse.payload,
          cellTrue: cellTrue.payload,
        });
      });
    }
  );

  itLive('LIB10-002 AC-4 / TC-4: unfiltered and scope-omitted answers are unchanged', async () => {
    expect(seeded).toBe(true);
    await withSdk(async (client) => {
      const documents = await callHybrid(client, {
        query: LANE_QUERY,
        limit: 10,
        scope: 'documents',
      });
      const documentsEmptyFilters = await callHybrid(client, {
        query: LANE_QUERY,
        limit: 10,
        scope: 'documents',
        filters: {},
      });
      const omitted = await callHybrid(client, { query: LANE_QUERY, limit: 10 });
      const stdioShape = await callHybrid(client, {
        query: LANE_QUERY,
        limit: 10,
        category: 'digest',
      });
      const plainLimit = await callHybrid(client, { query: LANE_QUERY, limit: 10 });

      for (const leg of [documents, documentsEmptyFilters, omitted, stdioShape, plainLimit]) {
        expect(leg.isError).not.toBe(true);
        expect((leg.payload?.results ?? []).length, 'no compared call may return 0 rows').toBe(10);
      }

      const docIds = (documents.payload?.results ?? []).map((r) => r._id ?? '');
      const docScores = (documents.payload?.results ?? []).map((r) => r.score ?? 0);
      const omittedIds = (omitted.payload?.results ?? []).map((r) => r._id ?? '');
      const omittedScores = (omitted.payload?.results ?? []).map((r) => r.score ?? 0);

      // filters:{} === filters absent (same ids, same scores).
      const emptyIds = (documentsEmptyFilters.payload?.results ?? []).map((r) => r._id ?? '');
      const emptyScores = (documentsEmptyFilters.payload?.results ?? []).map((r) => r.score ?? 0);
      expect(emptyIds).toEqual(docIds);
      expect(emptyScores).toEqual(docScores);

      // Scope-omitted rows carry exactly the four-field key set, no facets.
      for (const row of omitted.payload?.results ?? []) {
        expect(Object.keys(row).sort().join(',')).toBe('_id,content,score,title');
      }
      expect(
        'facets' in (omitted.payload ?? {}),
        'scope-omitted answer must not carry facets'
      ).toBe(false);

      // stdio shape {query, limit, category} === {query, limit}.
      expect(stdioShape.payload).toEqual(plainLimit.payload);

      // filters without scope reject through the gateway wire.
      const rejected = await callHybrid(client, {
        query: LANE_QUERY,
        filters: { category: 'digest' },
      });
      expect(rejected.isError, 'filters without scope must reject').toBe(true);
      const decoded = JSON.parse(rejected.text || '{}') as { code?: string; message?: string };
      expect(decoded.message ?? '').toContain('filters require scope "documents"');

      // The sprint-start capture: write-once recording, then a byte-compare
      // against the capture and the pinned constants (the unfiltered
      // statement is unchanged by LIB10-002).
      const captureExisted = existsSync(RED_CAPTURE_PATH);
      const live = {
        documentsIds: docIds,
        documentsScores: docScores,
        omittedIds,
        omittedScores,
        embedModelId,
        embedModelRevision,
      };
      if (!captureExisted) {
        writeArtifact('red/unfiltered-capture.json', {
          task: 'LIB10-002',
          recordedBy: 'unfiltered documents-scope and scope-omitted calls at the sprint-start SHA',
          ...live,
        });
      }
      const capture = JSON.parse(readFileSync(RED_CAPTURE_PATH, 'utf8')) as typeof live & {
        task?: string;
      };
      expect(live.documentsIds).toEqual(capture.documentsIds);
      expect(live.documentsScores).toEqual(capture.documentsScores);
      expect(live.omittedIds).toEqual(capture.omittedIds);
      expect(live.omittedScores).toEqual(capture.omittedScores);
      expect(live.embedModelId).toBe(capture.embedModelId);

      // The pinned constants are active on every non-recording run.
      if (captureExisted) {
        expect(docIds).toEqual(PINNED_DOCUMENTS_IDS);
        expect(docScores).toEqual(PINNED_DOCUMENTS_SCORES);
        expect(omittedIds).toEqual(PINNED_OMITTED_IDS);
        expect(omittedScores).toEqual(PINNED_OMITTED_SCORES);
        expect(embedModelId).toBe(PINNED_EMBED_MODEL_ID);
      }

      writeArtifact('AC-4.json', live);
    });
  });

  itLive(
    'LIB10-002 AC-5 / TC-5: unknown nested keys and a string isPublic refused by the SDK gate',
    async () => {
      expect(seeded).toBe(true);
      await withSdk(async (client) => {
        const shareState = await callHybrid(client, {
          query: LANE_QUERY,
          limit: 10,
          scope: 'documents',
          filters: { shareState: 'shared' },
        });
        expect(shareState.isError, 'unknown nested key must be refused').toBe(true);
        expect(shareState.text).toContain('Unrecognized key: "shareState" at filters');
        expect(shareState.payload).toBeUndefined();

        const stringIsPublic = await callHybrid(client, {
          query: LANE_QUERY,
          limit: 10,
          scope: 'documents',
          filters: { isPublic: 'true' },
        });
        expect(stringIsPublic.isError, 'string isPublic must be refused').toBe(true);
        expect(stringIsPublic.text).toContain('at filters.isPublic');
        expect(stringIsPublic.payload).toBeUndefined();

        // Top-level unknown keys stay Zod-stripped (the stdio caller shape).
        const topLevel = await callHybrid(client, {
          query: LANE_QUERY,
          limit: 10,
          scope: 'documents',
          category: 'digest',
        });
        expect(topLevel.isError).not.toBe(true);
        expect((topLevel.payload?.results ?? []).length).toBe(10);

        writeArtifact('AC-5.json', {
          shareState: { isError: shareState.isError, text: shareState.text },
          stringIsPublic: { isError: stringIsPublic.isError, text: stringIsPublic.text },
          topLevelCategory: { rows: (topLevel.payload?.results ?? []).length },
        });
      });
    }
  );

  itLive(
    'LIB10-002 AC-6 / TC-6: every documents answer carries facets and an honest totalResults',
    async () => {
      expect(seeded).toBe(true);
      expect(sql).toBeTruthy();
      const db = sql as Sql;
      const distinctValues = async (column: 'category' | 'research_type' | 'status') => {
        const rows = await db.unsafe<{ v: string }[]>(
          `SELECT DISTINCT ${column} AS v FROM documents WHERE ${column} IS NOT NULL`
        );
        return rows.map((r) => r.v).sort();
      };
      const expectedFacets = {
        category: await distinctValues('category'),
        researchType: await distinctValues('research_type'),
        status: await distinctValues('status'),
      };
      expect(expectedFacets).toEqual({
        category: ['digest', 'research', 'transcript'],
        researchType: ['deep', 'quick', 'web'],
        status: ['archived', 'draft', 'published'],
      });

      await withSdk(async (client) => {
        const legs = [
          {
            label: 'whitespace',
            args: { query: '   ', scope: 'documents' },
            expectedRows: 0,
          },
          {
            label: 'cell',
            args: {
              query: LANE_QUERY,
              limit: 10,
              scope: 'documents',
              filters: { ...CELL_FILTERS },
            },
            expectedRows: 5,
          },
          {
            label: 'cellTrue',
            args: {
              query: LANE_QUERY,
              limit: 10,
              scope: 'documents',
              filters: { ...CELL_FILTERS, isPublic: true },
            },
            expectedRows: 0,
          },
          {
            label: 'unfiltered',
            args: { query: LANE_QUERY, limit: 10, scope: 'documents' },
            expectedRows: 10,
          },
        ];

        let strictFailures = 0;
        const evidence: Record<string, unknown> = {};
        for (const leg of legs) {
          const call = await callHybrid(client, leg.args);
          expect(call.isError, `${leg.label} must not error`).not.toBe(true);
          const payload = call.payload;
          expect(payload, `${leg.label} returned structuredContent`).toBeDefined();
          expect(payload?.results ?? []).toHaveLength(leg.expectedRows);
          expect(payload?.totalResults).toBe(leg.expectedRows);
          expect(payload?.totalResults).toBe((payload?.results ?? []).length);
          expect(payload?.totalResults).not.toBe(64);

          expect(payload?.facets, `${leg.label} must carry facets`).toEqual(expectedFacets);
          expect(
            Object.keys(payload?.facets ?? {}).sort(),
            'facets carry exactly the three vocabulary keys'
          ).toEqual(['category', 'researchType', 'status']);

          const parsed = strictOutputSchema().safeParse(payload);
          if (!parsed.success) strictFailures += 1;
          evidence[leg.label] = {
            totalResults: payload?.totalResults,
            rows: (payload?.results ?? []).length,
            facets: payload?.facets,
          };
        }
        expect(strictFailures, 'strict output-schema parse failures').toBe(0);
        evidence.strictFailures = strictFailures;
        writeArtifact('AC-6.json', evidence);
      });
    }
  );
});
