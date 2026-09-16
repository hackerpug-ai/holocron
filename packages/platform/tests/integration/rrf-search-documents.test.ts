/**
 * LIB09-001 — FR-BFF-11 device extension: hybrid_search scope:'documents'.
 *
 * Document-scoped sibling of the single-CTE RRF (passages constrained to
 * document_id IS NOT NULL, partitioned by document_id, _id = document id,
 * LEFT JOIN documents columns, snippet = best passage text) routed by the
 * hybrid_search executor on scope, plus the 512-char query cap and the
 * loud filters-without-documents-scope rejection.
 *
 * Seeding contract (REQUIREMENT-CONTRACT fixture throwaway_document_corpus):
 *   - documents rows carry the Library spread (category/status/is_public),
 *   - passages land through the REAL writeDocumentCorpus entrypoint — never
 *     view-injection, never raw passage INSERTs,
 *   - embeddings come from the real fleet embed() pass (1024-dim, zero nulls).
 *
 * Private-cluster contract: DATABASE_URL names a throwaway database that is
 * neither prod-like ('holocron'/'postgres') nor the shared holocron_nonprod.
 * Executor-path calls resolve through resolveHolocronNonprodDatabaseUrl,
 * which refuses any non-nonprod name unless the explicit override is set —
 * the lane sets HOLO_DANGEROUS_ALLOW_PROD_DB=1 in-process for exactly those
 * calls and restores the prior value afterwards (sprint30 lane pattern).
 *
 * Run (worktree root):
 *   PLATFORM_IT=1 DATABASE_URL=postgres://127.0.0.1:5432/<private-db> \
 *     FLEET_URL=http://127.0.0.1:4545 \
 *     pnpm exec vitest run --project integration \
 *     packages/platform/tests/integration/rrf-search-documents.test.ts
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createSql, type Sql } from '../../src/db/client';
import { writeDocumentCorpus } from '../../src/etl/corpus-write';
import { deterministicUuidV7 } from '../../src/etl/deterministic-uuidv7';
import { embed } from '../../src/inference/embed';
import { executePostgresMcpTool } from '../../src/mcp/executor';
import { createMcpServer } from '../../src/mcp/gateway';
import { hybridSearchInputSchema } from '../../src/tools/schemas/search';

const PLATFORM_IT = process.env.PLATFORM_IT === '1';
const DATABASE_URL = process.env.DATABASE_URL?.trim() ?? '';
const FLEET_TIMEOUT_MS = 420_000;

const itLive = (
  name: string,
  fn: () => Promise<unknown> | undefined,
  timeout: number = FLEET_TIMEOUT_MS
) => {
  if (PLATFORM_IT) it(name, fn, timeout);
  else it.skip(name, fn);
};

const REPO_ROOT = resolve(import.meta.dirname, '../../../..');
const EVIDENCE_DIR = resolve(REPO_ROOT, '.tmp/lib09-001');

/** Deterministic id base (2026-09-16T00:00:00Z) — stable across runs. */
const DOC_MS_BASE = 1_764_988_800_000;
const CORPUS_TAG = 'lib09-001';

/** AC-1 fragment query — lexical target vs zero-shared-word semantic neighbor. */
const FRAGMENT_QUERY = 'cost per token across providers';
/** AC-2 verbatim eleven-word sentence (present in exactly one body). */
const VERBATIM_SENTENCE = 'Batch size above 32 stops improving throughput on the smaller node';
/** AC-3 broad corpus query for the filter legs. */
const BROAD_QUERY = 'throughput batching';
const EXPECTED_DIM = 1024;

type SeedDoc = {
  key: string;
  title: string;
  body: string;
  category: string;
  status: 'published' | 'draft';
  isPublic: boolean;
  researchType: string | null;
};

/**
 * Throwaway corpus (15 documents):
 *   - lexical target (research/published/public) carrying the verbatim sentence
 *     exactly once AND the fragment-query wording,
 *   - semantic neighbor 'Serving economics of small models' (transcript/draft)
 *     whose title AND body share none of {cost, per, token, across, providers},
 *   - >= 3 batching paraphrases without that wording (one research/draft),
 *   - filter spread: 5 digests (limit-starvation leg), transcripts,
 *     distinct status/is_public values.
 */
const CORPUS: SeedDoc[] = [
  {
    key: 'target',
    title: 'Serving spend analysis across inference providers',
    body:
      'We audited monthly serving invoices to compare the cost per token across providers, ' +
      'normalizing every quote to a common currency and an identical prompt mix. ' +
      'The dominant driver was batch scheduling. ' +
      `${VERBATIM_SENTENCE}; scheduler queue depth, not GPU memory, sets the ceiling. ` +
      'Vendors that coalesce requests into larger mini-batches quote materially lower unit ' +
      'prices at equal latency budgets, so the batching window belongs on the invoice line.',
    category: 'research',
    status: 'published',
    isPublic: true,
    researchType: 'primary',
  },
  {
    key: 'neighbor',
    title: 'Serving economics of small models',
    body:
      'Small-model serving is inexpensive enough that the invoice line buyers watch is the ' +
      'spend for every thousand calls. A GPU-hour runs a few dollars, and a tuned 4-bit model ' +
      'answers in tens of milliseconds, so the effective price of each query collapses. ' +
      'Suppliers differ mainly in how they batch concurrent calls and whether idle capacity is ' +
      'billed. Comparing vendor price sheets before committing usually saves a bundle.',
    category: 'transcript',
    status: 'draft',
    isPublic: false,
    researchType: 'field-notes',
  },
  {
    key: 'paraphrase-a',
    title: 'Throughput notes from the weekly GPU review',
    body:
      'Larger mini-batches helped until they did not. Somewhere past a few dozen simultaneous ' +
      'requests the weaker accelerator stops gaining speed, and queue wait eats the win. ' +
      'We capped the scheduler window and let the latency tail guide the cap.',
    category: 'research',
    status: 'published',
    isPublic: false,
    researchType: 'notes',
  },
  {
    key: 'paraphrase-b',
    title: 'Batch scheduler tuning log',
    body:
      'Retuning the batch scheduler again. Big groups of requests stopped helping once the ' +
      'little GPU saturated; the fix was shrinking the group ceiling and pinning the queue ' +
      'drain rate so stragglers stop dominating the tail.',
    category: 'research',
    status: 'draft',
    isPublic: false,
    researchType: 'log',
  },
  {
    key: 'paraphrase-c',
    title: 'Notes on saturation in batched inference',
    body:
      'When many calls travel together, the small accelerator saturates first. Throughput ' +
      'gains flatten beyond a modest group width, and stragglers dominate tail latency, so the ' +
      'scheduler sheds width instead of chasing queue depth.',
    category: 'research',
    status: 'published',
    isPublic: true,
    researchType: 'notes',
  },
  {
    key: 'digest-1',
    title: 'Weekly digest: inference serving news',
    body:
      'This week in serving: pricing cuts from two vendors, a new batching scheduler release, ' +
      'and benchmark updates for small-model deployments. Unit spend keeps falling while ' +
      'throughput per node climbs.',
    category: 'digest',
    status: 'published',
    isPublic: true,
    researchType: 'weekly-roundup',
  },
  {
    key: 'digest-2',
    title: 'Weekly digest: batch scheduling updates',
    body:
      'Scheduler patches land for batched workloads; queue-depth alerts; throughput ' +
      'regressions fixed; a pricing calculator made the rounds this week.',
    category: 'digest',
    status: 'published',
    isPublic: false,
    researchType: 'weekly-roundup',
  },
  {
    key: 'digest-3',
    title: 'Weekly digest: accelerator notes',
    body:
      'GPU notes: memory ceilings, batch windows, and the economics of keeping the small node ' +
      'busy through the trough.',
    category: 'digest',
    status: 'published',
    isPublic: true,
    researchType: 'weekly-roundup',
  },
  {
    key: 'digest-4',
    title: 'Weekly digest: vendor price sheets',
    body:
      'Price sheets moved again; spend for a thousand calls quoted lower by three suppliers; ' +
      'batch discounts expand to smaller commitments.',
    category: 'digest',
    status: 'published',
    isPublic: false,
    researchType: 'weekly-roundup',
  },
  {
    key: 'digest-5',
    title: 'Weekly digest: latency and queues',
    body:
      'Queue depth, tail latency, and batch windows in this week’s links; spend benchmarks ' +
      'included for the small-cluster crowd.',
    category: 'digest',
    status: 'published',
    isPublic: true,
    researchType: 'weekly-roundup',
  },
  {
    key: 'filler-transcript-1',
    title: 'Hallway chat: buying inference capacity',
    body:
      'Transcribed hallway chatter about shopping for inference capacity, haggling unit prices, ' +
      'and whether to batch overnight traffic.',
    category: 'transcript',
    status: 'published',
    isPublic: false,
    researchType: 'field-notes',
  },
  {
    key: 'filler-transcript-2',
    title: 'Meetup transcript: small cluster ops',
    body:
      'Operators swap notes on keeping a small cluster warm; scheduling tricks, batching ' +
      'recipes, and invoice horror stories.',
    category: 'transcript',
    status: 'draft',
    isPublic: false,
    researchType: 'field-notes',
  },
  {
    key: 'filler-research-draft',
    title: 'Open questions in serving economics',
    body:
      'Questions we still cannot answer about unit spend, batch ceilings, and vendor lock-in ' +
      'for small deployments.',
    category: 'research',
    status: 'draft',
    isPublic: false,
    researchType: 'open-questions',
  },
  {
    key: 'filler-research-complete',
    title: 'Checklist: migrating between vendors',
    body:
      'Migration checklist: compare quotes, re-time the batch window, validate tail latency, ' +
      'then switch suppliers.',
    category: 'research',
    status: 'published',
    isPublic: true,
    researchType: 'checklist',
  },
  {
    key: 'filler-digest-6',
    title: 'Weekly digest: spend benchmarks',
    body:
      'Benchmark roundup: throughput of the small node under load, batch windows that held, ' +
      'and the quotes that moved.',
    category: 'digest',
    status: 'published',
    isPublic: false,
    researchType: 'weekly-roundup',
  },
];

/** The corpus must satisfy the fixture contract before anything runs. */
function assertCorpusContract(): void {
  const forbidden = ['cost', 'per', 'token', 'across', 'providers'];
  const neighbor = CORPUS.find((d) => d.key === 'neighbor');
  if (!neighbor) throw new Error('corpus contract: neighbor missing');
  const neighborWords = `${neighbor.title} ${neighbor.body}`
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
  const shared = forbidden.filter((w) => neighborWords.includes(w));
  if (shared.length > 0) {
    throw new Error(`corpus contract: neighbor shares forbidden words: ${shared.join(', ')}`);
  }
  const digests = CORPUS.filter((d) => d.category === 'digest');
  if (digests.length < 5) throw new Error('corpus contract: digest spread < 5');
  const paraphrases = CORPUS.filter(
    (d) => d.key.startsWith('paraphrase-') && !d.body.includes(VERBATIM_SENTENCE)
  );
  if (paraphrases.length < 3) throw new Error('corpus contract: paraphrase spread < 3');
  if (CORPUS.length < 14) throw new Error('corpus contract: corpus < 14 documents');
  const target = CORPUS.find((d) => d.key === 'target');
  if (!target) throw new Error('corpus contract: target missing');
  const occurrences = target.body.split(VERBATIM_SENTENCE).length - 1;
  if (occurrences !== 1) throw new Error('corpus contract: sentence must appear exactly once');
}

function docIdFor(index: number): string {
  return deterministicUuidV7(DOC_MS_BASE + index, `doc:${CORPUS_TAG}:${index}`);
}

function writeArtifact(name: string, body: unknown): string {
  mkdirSync(EVIDENCE_DIR, { recursive: true });
  const path = resolve(EVIDENCE_DIR, name);
  const text = typeof body === 'string' ? body : JSON.stringify(body, null, 2);
  writeFileSync(path, text.endsWith('\n') ? text : `${text}\n`, 'utf8');
  return path;
}

function toVectorLiteral(vector: number[]): string {
  return `[${vector.join(',')}]`;
}

type ExecutorRow = {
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

type ExecutorOutput = {
  results: ExecutorRow[];
  totalResults: number;
  searchMethod?: string;
};

/** Device hop: the registered hybrid_search executor over the private cluster. */
async function hybridSearch(
  input: Record<string, unknown>
): Promise<{ output?: ExecutorOutput; error?: string }> {
  try {
    const output = (await executePostgresMcpTool('hybrid_search', input, {
      databaseUrl: DATABASE_URL,
    })) as ExecutorOutput;
    return { output };
  } catch (error) {
    return { error: error instanceof Error ? error.message : String(error) };
  }
}

describe('LIB09-001: hybrid_search scope=documents (document-scoped RRF sibling)', () => {
  let sql: Sql | null = null;
  let seeded = false;
  let documentsCount = 0;
  const seededDocIds: string[] = [];
  let targetId = '';
  let neighborId = '';
  const paraphraseIds: string[] = [];
  let priorDangerousOverride: string | undefined;

  beforeAll(async () => {
    if (!PLATFORM_IT) return;
    if (!DATABASE_URL) {
      throw new Error(
        'rrf-search-documents requires DATABASE_URL (private cluster — neither holocron/postgres nor the shared holocron_nonprod)'
      );
    }
    assertCorpusContract();
    mkdirSync(EVIDENCE_DIR, { recursive: true });

    // Executor-path escape: the private throwaway database is refused by the
    // nonprod guard; the explicit override admits exactly this lane's calls.
    priorDangerousOverride = process.env.HOLO_DANGEROUS_ALLOW_PROD_DB;
    process.env.HOLO_DANGEROUS_ALLOW_PROD_DB = '1';

    sql = createSql(DATABASE_URL);

    // Hermetic re-seed: this DATABASE_URL names a THROWAWAY task-private
    // database, so the corpus is the entire world. A full wipe makes every
    // run byte-deterministic regardless of which other lanes (rrf-search's
    // golden fixture seeds passages whose document_id has no documents row —
    // a LEFT-JOIN miss that must never pollute these rankings) ran against
    // it earlier; those lanes re-seed idempotently on their own runs.
    seededDocIds.length = 0;
    for (let index = 0; index < CORPUS.length; index++) {
      seededDocIds.push(docIdFor(index));
    }
    await sql`DELETE FROM passages`;
    await sql`DELETE FROM sources`;
    await sql`DELETE FROM documents`;

    // ── documents rows (Library spread) ─────────────────────────────────
    for (const [index, doc] of CORPUS.entries()) {
      const id = docIdFor(index);
      if (doc.key === 'target') targetId = id;
      if (doc.key === 'neighbor') neighborId = id;
      if (doc.key.startsWith('paraphrase-')) paraphraseIds.push(id);
      await sql`
        INSERT INTO documents (
          id, title, content, category, status, research_type, is_public, updated_at, created_at
        ) VALUES (
          ${id}::uuid,
          ${doc.title},
          ${doc.body},
          ${doc.category},
          ${doc.status},
          ${doc.researchType},
          ${doc.isPublic},
          ${new Date(DOC_MS_BASE + index + 1000)},
          ${new Date(DOC_MS_BASE + index)}
        )
        ON CONFLICT (id) DO UPDATE
          SET title = EXCLUDED.title,
              content = EXCLUDED.content,
              category = EXCLUDED.category,
              status = EXCLUDED.status,
              research_type = EXCLUDED.research_type,
              is_public = EXCLUDED.is_public,
              updated_at = EXCLUDED.updated_at
      `;
    }

    // ── passages through the REAL writeDocumentCorpus entrypoint ────────
    const corpusReport: Array<{ key: string; sourceId: string; passageCount: number }> = [];
    for (const [index, doc] of CORPUS.entries()) {
      const id = docIdFor(index);
      const written = await writeDocumentCorpus(sql, {
        id,
        title: doc.title,
        content: doc.body,
        created_at_ms: DOC_MS_BASE + index,
      });
      corpusReport.push({
        key: doc.key,
        sourceId: written.sourceId,
        passageCount: written.passageCount,
      });
    }

    // ── real fleet embedding pass (1024-dim; zero nulls afterwards) ─────
    for (const row of corpusReport) {
      const pending = await sql<{ id: string; text: string }[]>`
        SELECT id::text AS id, text FROM passages
        WHERE source_id = ${row.sourceId}::uuid AND embedding IS NULL
      `;
      for (const passage of pending) {
        const vector = await embed(passage.text, 'document');
        if (vector.length !== EXPECTED_DIM) {
          throw new Error(`fleet embed dimension ${vector.length} !== ${EXPECTED_DIM}`);
        }
        await sql`
          UPDATE passages SET embedding = ${toVectorLiteral(vector)}::vector
          WHERE id = ${passage.id}::uuid
        `;
      }
    }

    const nullCount = await sql<{ count: string }[]>`
      SELECT count(*)::text AS count FROM passages
      WHERE document_id IN (${seededDocIds}) AND embedding IS NULL
    `;
    expect(Number(nullCount[0]?.count ?? -1), 'fleet embedding pass left nulls').toBe(0);

    const countRows = await sql<{ count: string }[]>`
      SELECT count(*)::text AS count FROM documents
    `;
    documentsCount = Number(countRows[0]?.count ?? -1);
    expect(documentsCount, 'seeded documents count').toBeGreaterThanOrEqual(14);

    seeded = true;
    writeArtifact('seed.json', {
      task: 'LIB09-001',
      database: DATABASE_URL,
      corpusTag: CORPUS_TAG,
      documentsCount,
      targetId,
      neighborId,
      paraphraseIds,
      corpus: corpusReport,
    });
  }, FLEET_TIMEOUT_MS);

  afterAll(async () => {
    if (priorDangerousOverride === undefined) {
      delete process.env.HOLO_DANGEROUS_ALLOW_PROD_DB;
    } else {
      process.env.HOLO_DANGEROUS_ALLOW_PROD_DB = priorDangerousOverride;
    }
    if (sql) {
      await sql.end({ timeout: 5 });
      sql = null;
    }
  });

  itLive(
    'AC-1 / TC-1: lexical target outranks semantic neighbor with Library-row fields',
    async () => {
      expect(seeded).toBe(true);
      const { output, error } = await hybridSearch({
        query: FRAGMENT_QUERY,
        scope: 'documents',
        limit: 10,
      });
      expect(error).toBeUndefined();
      if (!output) throw new Error('AC-1: no executor output');

      writeArtifact('AC-1-result.json', output);

      expect(output.totalResults).toBeGreaterThanOrEqual(1);
      expect(output.results.length).toBeGreaterThanOrEqual(1);
      expect(output.searchMethod).toBe('hybrid');

      const targetRank = output.results.findIndex((r) => r.documentId === targetId) + 1;
      const neighborRank = output.results.findIndex((r) => r.documentId === neighborId) + 1;
      expect(targetRank, 'lexical target must be present in results').toBeGreaterThan(0);
      expect(neighborRank, 'semantic neighbor must be present in results').toBeGreaterThan(0);
      expect(targetRank, 'lexical target must outrank the semantic neighbor').toBeLessThan(
        neighborRank
      );

      const target = output.results[targetRank - 1] as Required<ExecutorRow>;
      expect(target.category).toBe('research');
      expect(typeof target.documentId).toBe('string');

      // Library-row fields present on every row (joined documents columns).
      const rowsMissingFields = output.results.filter(
        (r) =>
          typeof r.documentId !== 'string' ||
          typeof r.category !== 'string' ||
          typeof r.status !== 'string' ||
          typeof r.isPublic !== 'boolean' ||
          typeof r.updatedAt !== 'string' ||
          typeof r.researchType !== 'string'
      );
      expect(rowsMissingFields, 'every row must carry the joined Library fields').toEqual([]);

      // SQL join comparison over ALL returned rows: every documentId resolves to
      // a documents.id (mismatch count must be exactly 0).
      expect(sql).toBeTruthy();
      const activeSql = sql as unknown as Sql;
      const returnedIds = output.results.map((r) => r.documentId ?? '');
      const mismatches = await activeSql<{ count: string }[]>`
      SELECT count(*)::text AS count
      FROM unnest(${returnedIds}::text[]) AS rid(document_id)
      WHERE NOT EXISTS (
        SELECT 1 FROM documents d WHERE d.id::text = rid.document_id
      )
    `;
      expect(Number(mismatches[0]?.count ?? 1), 'documentId-to-documents.id mismatch count').toBe(
        0
      );

      // Category read back verbatim from documents.category for the target.
      const targetCategory = await activeSql<{ category: string | null }[]>`
      SELECT category FROM documents WHERE id = ${targetId}::uuid LIMIT 1
    `;
      expect(target.category).toBe(targetCategory[0]?.category);

      // Snippet is body-derived: content !== title on every row.
      const titleEquality = output.results.filter(
        (r) => typeof r.content !== 'string' || r.content === r.title
      );
      expect(titleEquality, 'snippet must never equal the title').toEqual([]);
    }
  );

  itLive('AC-2 / TC-2: verbatim sentence ranks 1 with the phrase in the snippet', async () => {
    expect(seeded).toBe(true);
    const { output, error } = await hybridSearch({
      query: VERBATIM_SENTENCE,
      scope: 'documents',
      limit: 10,
    });
    expect(error).toBeUndefined();
    if (!output) throw new Error('AC-2: no executor output');

    writeArtifact('AC-2-result.json', output);

    expect(output.totalResults).toBeGreaterThanOrEqual(1);
    const rank1 = output.results[0] as Required<ExecutorRow>;
    expect(rank1.documentId, 'rank 1 must be the unique source document').toBe(targetId);
    expect(rank1.content, 'rank-1 snippet must contain the literal phrase').toContain(
      'Batch size above 32'
    );
    for (const paraphraseId of paraphraseIds) {
      const rank = output.results.findIndex((r) => r.documentId === paraphraseId) + 1;
      if (rank > 0) expect(rank, 'paraphrases must rank strictly below rank 1').toBeGreaterThan(1);
    }
  });

  itLive(
    'AC-3 / TC-3: filters apply inside the SQL (digest-only, combined, limit fills)',
    async () => {
      expect(seeded).toBe(true);

      const digestLeg = await hybridSearch({
        query: BROAD_QUERY,
        scope: 'documents',
        filters: { category: 'digest' },
        limit: 10,
      });
      expect(digestLeg.error).toBeUndefined();
      if (!digestLeg.output) throw new Error('AC-3: digest leg produced no output');
      expect(digestLeg.output.results.length, 'digest leg must return rows').toBeGreaterThanOrEqual(
        1
      );
      const digestViolations = digestLeg.output.results.filter((r) => r.category !== 'digest');
      expect(digestViolations, 'every digest-leg row must be category digest').toEqual([]);

      const combinedLeg = await hybridSearch({
        query: BROAD_QUERY,
        scope: 'documents',
        filters: { category: 'research', status: 'published' },
        limit: 10,
      });
      expect(combinedLeg.error).toBeUndefined();
      if (!combinedLeg.output) throw new Error('AC-3: combined leg produced no output');
      expect(
        combinedLeg.output.results.length,
        'combined leg must return rows'
      ).toBeGreaterThanOrEqual(1);
      const combinedViolations = combinedLeg.output.results.filter(
        (r) => r.category !== 'research' || r.status !== 'published'
      );
      expect(combinedViolations, 'every combined-leg row must be research AND published').toEqual(
        []
      );

      const starvationLeg = await hybridSearch({
        query: BROAD_QUERY,
        scope: 'documents',
        filters: { category: 'digest' },
        limit: 2,
      });
      expect(starvationLeg.error).toBeUndefined();
      if (!starvationLeg.output) throw new Error('AC-3: starvation leg produced no output');
      expect(
        starvationLeg.output.results.length,
        'WHERE + LIMIT must fill the page (post-LIMIT JS filtering starves here)'
      ).toBe(2);
      expect(starvationLeg.output.results.every((r) => r.category === 'digest')).toBe(true);

      writeArtifact('AC-3-result.json', {
        digest: digestLeg.output,
        combined: combinedLeg.output,
        starvation: starvationLeg.output,
      });
    }
  );

  itLive(
    'AC-4 / TC-4: empty filters == absent == unfiltered; scope-omitted four-field shape',
    async () => {
      expect(seeded).toBe(true);

      const withEmptyFilters = await hybridSearch({
        query: FRAGMENT_QUERY,
        scope: 'documents',
        filters: {},
        limit: 10,
      });
      const withoutFilters = await hybridSearch({
        query: FRAGMENT_QUERY,
        scope: 'documents',
        limit: 10,
      });
      const scopeOmitted = await hybridSearch({ query: FRAGMENT_QUERY, limit: 10 });
      const sourcesScope = await hybridSearch({
        query: FRAGMENT_QUERY,
        scope: 'sources',
        limit: 10,
      });
      const stdioShape = await hybridSearch({
        query: FRAGMENT_QUERY,
        limit: 10,
        category: 'digest',
      });
      const plainLimit = await hybridSearch({ query: FRAGMENT_QUERY, limit: 10 });

      for (const leg of [
        withEmptyFilters,
        withoutFilters,
        scopeOmitted,
        sourcesScope,
        stdioShape,
      ]) {
        expect(leg.error).toBeUndefined();
        expect(leg.output, 'every compared call must resolve').toBeDefined();
        expect(
          leg.output?.totalResults ?? 0,
          'no compared call may return 0 results'
        ).toBeGreaterThan(0);
      }
      if (
        !withEmptyFilters.output ||
        !withoutFilters.output ||
        !scopeOmitted.output ||
        !sourcesScope.output ||
        !stdioShape.output ||
        !plainLimit.output
      ) {
        throw new Error('AC-4: missing output');
      }

      // filters:{} === filters-absent === unfiltered (same ids, same scores).
      const idsA = withEmptyFilters.output.results.map((r) => r._id);
      const idsB = withoutFilters.output.results.map((r) => r._id);
      const scoresA = withEmptyFilters.output.results.map((r) => r.score);
      const scoresB = withoutFilters.output.results.map((r) => r.score);
      const idDiff = idsA.filter((id) => !idsB.includes(id)).length;
      const scoreDiff = scoresA.filter((s, i) => s !== scoresB[i]).length;
      expect(idDiff, 'empty filters must not change the id list').toBe(0);
      expect(scoreDiff, 'empty filters must not change the score list').toBe(0);

      // Scope-omitted rows carry exactly the pre-change four-field key set.
      const legacyKeys = ['_id', 'title', 'content', 'score'].sort().join(',');
      for (const row of scopeOmitted.output.results) {
        expect(Object.keys(row).sort().join(',')).toBe(legacyKeys);
      }
      expect(scopeOmitted.output.searchMethod).toBe('hybrid');

      // stdio shape {query, limit, category} — category stripped at the schema,
      // ignored by the executor: identical output to the {query, limit} call.
      expect(stdioShape.output).toEqual(plainLimit.output);
      const parsedStdio = hybridSearchInputSchema.safeParse({
        query: FRAGMENT_QUERY,
        limit: 10,
        category: 'digest',
      });
      expect(parsedStdio.success).toBe(true);
      if (parsedStdio.success) {
        expect(
          'category' in (parsedStdio.data as Record<string, unknown>),
          'top-level category must stay Zod-stripped'
        ).toBe(false);
      }

      // scope:'sources' === scope-omitted, byte-for-byte, four-field rows.
      expect(sourcesScope.output).toEqual(scopeOmitted.output);
      for (const row of sourcesScope.output.results) {
        expect(Object.keys(row).sort().join(',')).toBe(legacyKeys);
      }

      writeArtifact('AC-4-result.json', {
        withEmptyFilters: withEmptyFilters.output,
        withoutFilters: withoutFilters.output,
        scopeOmitted: scopeOmitted.output,
        sourcesScope: sourcesScope.output,
        stdioShape: stdioShape.output,
        plainLimit: plainLimit.output,
      });
    }
  );

  itLive('AC-5 / TC-5: filters without scope documents reject with the named error', async () => {
    expect(seeded).toBe(true);
    const rejectionMessage = 'filters require scope "documents"';

    const omitted = await hybridSearch({
      query: 'cost',
      filters: { category: 'digest' },
    });
    expect(omitted.error, 'scope-omitted + filters must reject').toBeDefined();
    expect(omitted.error ?? '').toContain(rejectionMessage);
    expect(omitted.output).toBeUndefined();

    const sources = await hybridSearch({
      query: 'cost',
      scope: 'sources',
      filters: { category: 'digest' },
    });
    expect(sources.error, "scope:'sources' + filters must reject").toBeDefined();
    expect(sources.error ?? '').toContain(rejectionMessage);
    expect(sources.output).toBeUndefined();

    for (const leg of [omitted, sources]) {
      expect(leg.error ?? '').not.toMatch(/syntax error at or near/i);
      expect(leg.error ?? '').not.toMatch(/ECONNREFUSED|relation .* does not exist/i);
    }

    // The real gateway wire: createMcpServer's registered callback maps any
    // executor throw onto a clean isError tool-validation result — never a
    // 500, never a raw Postgres string. Driven through the actual MCP SDK
    // client/server pair (InMemoryTransport: real server, real parse, no
    // socket). Also proves the declared scope/filters survive the SDK's
    // Zod parse into the executor (and that top-level category does not).
    const server = createMcpServer();
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    await server.connect(serverTransport);
    const client = new Client({ name: 'lib09-001-device-lane', version: '1.0.0' });
    await client.connect(clientTransport);
    try {
      const rejected = await client.callTool({
        name: 'hybrid_search',
        arguments: { query: 'cost', filters: { category: 'digest' } },
      });
      expect(rejected.isError).toBe(true);
      const rejectionText = (rejected.content as Array<{ type?: string; text?: string }>)
        ?.map((part) => part.text ?? '')
        .join(' ');
      // The gateway JSON-encodes {code, message}; a consumer parses it — the
      // named literal lives in the decoded message, quotes intact.
      const decoded = JSON.parse(rejectionText || '{}') as { code?: string; message?: string };
      expect(decoded.code).toBe('INVALID_INPUT');
      expect(decoded.message ?? '').toContain(rejectionMessage);
      expect(rejectionText).not.toMatch(/syntax error at or near/i);

      const documents = (await client.callTool({
        name: 'hybrid_search',
        arguments: {
          query: FRAGMENT_QUERY,
          scope: 'documents',
          filters: { category: 'digest' },
          limit: 5,
          category: 'digest',
        },
      })) as { isError?: boolean; structuredContent?: ExecutorOutput };
      expect(documents.isError).not.toBe(true);
      const payload = documents.structuredContent;
      expect(payload?.totalResults ?? 0).toBeGreaterThan(0);
      expect(
        payload?.results.every(
          (row) => row.category === 'digest' && typeof row.documentId === 'string'
        )
      ).toBe(true);

      const stdio = (await client.callTool({
        name: 'hybrid_search',
        arguments: { query: FRAGMENT_QUERY, limit: 5, category: 'digest' },
      })) as { isError?: boolean; structuredContent?: ExecutorOutput };
      expect(stdio.isError).not.toBe(true);
      const stdioPlain = (await client.callTool({
        name: 'hybrid_search',
        arguments: { query: FRAGMENT_QUERY, limit: 5 },
      })) as { isError?: boolean; structuredContent?: ExecutorOutput };
      expect(stdio.structuredContent).toEqual(stdioPlain.structuredContent);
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

    writeArtifact('AC-5-result.json', {
      omitted: { error: omitted.error },
      sources: { error: sources.error },
      rejectionCount: 2,
      gateway: { isErrorWireProven: true },
    });
  });

  itLive('AC-6 / TC-6: whitespace resolves clean; 513 chars fail Zod before SQL', async () => {
    expect(seeded).toBe(true);

    const whitespace = await hybridSearch({ query: '   ', scope: 'documents' });
    expect(whitespace.error, 'whitespace query must resolve, not throw').toBeUndefined();
    expect(whitespace.output?.results).toEqual([]);
    expect(whitespace.output?.totalResults).toBe(0);

    const emptyParse = hybridSearchInputSchema.safeParse({ query: '' });
    expect(emptyParse.success, 'empty query must fail min(1)').toBe(false);

    const overCap = hybridSearchInputSchema.safeParse({ query: 'a'.repeat(513) });
    expect(overCap.success, '513-char query must fail the Zod cap').toBe(false);
    if (!overCap.success) {
      const issues = JSON.stringify(overCap.error.issues);
      expect(issues, 'the cap issue must name the 512 maximum').toContain('512');
    }
    const atCap = hybridSearchInputSchema.safeParse({ query: 'a'.repeat(512), scope: 'documents' });
    expect(atCap.success, '512-char query must parse').toBe(true);

    writeArtifact('AC-6-result.json', {
      whitespace: whitespace.output,
      emptyParseOk: emptyParse.success,
      overCapOk: overCap.success,
      atCapOk: atCap.success,
    });
  });

  itLive('AC-7 / TC-7: hostile set stays clean; documents count unchanged', async () => {
    expect(seeded).toBe(true);
    expect(sql).toBeTruthy();
    const activeSql = sql as unknown as Sql;

    const before = await activeSql<{ count: string }[]>`
      SELECT count(*)::text AS count FROM documents
    `;
    const beforeCount = Number(before[0]?.count ?? -1);
    expect(beforeCount).toBe(documentsCount);

    const hostile = ['x', '!!! ???', '":*', '; DROP TABLE documents;--'];
    const legs: Record<string, { output?: ExecutorOutput; error?: string }> = {};
    for (const query of hostile) {
      const leg = await hybridSearch({ query, scope: 'documents', limit: 10 });
      legs[query] = leg;
      expect(leg.error, `hostile query ${JSON.stringify(query)} must not reject`).toBeUndefined();
      expect(
        leg.output,
        `hostile query ${JSON.stringify(query)} must resolve an envelope`
      ).toBeDefined();
      expect(typeof leg.output?.totalResults, 'envelope must carry a numeric totalResults').toBe(
        'number'
      );
      expect(Array.isArray(leg.output?.results)).toBe(true);
      expect(leg.error ?? '').not.toMatch(/syntax error at or near/i);
      expect(JSON.stringify(leg.output ?? {})).not.toContain('DROP TABLE documents');
    }

    const after = await activeSql<{ count: string }[]>`
      SELECT count(*)::text AS count FROM documents
    `;
    const afterCount = Number(after[0]?.count ?? -1);
    expect(afterCount, 'documents count must be unchanged by the hostile set').toBe(documentsCount);

    writeArtifact('AC-7-result.json', {
      hostile,
      legs,
      documentsCountBefore: beforeCount,
      documentsCountAfter: afterCount,
    });
  });
});
