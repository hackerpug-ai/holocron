/**
 * LIB10-001 — list_documents strict nested chip filters, filtered totalCount,
 * and archive-wide facets.
 *
 * Every strictness leg drives the REAL server (createMcpServer + MCP SDK
 * Client over InMemoryTransport): the executor has no parse of its own, so
 * executor-direct calls cannot stand in for the SDK's Zod gate.
 *
 * Two worlds on the lane-private database holocron_test_s10_list:
 *   - facet_spread_world: migrations + TRUNCATE, 22 deterministic L rows via
 *     the sprint-09 documents INSERT shape, S1/S2 through the REAL
 *     store_document tool, S2 shared through the REAL share_document tool.
 *     list_documents reads no passages, so no fleet is needed.
 *   - default_world_19: the same database re-seeded by the REAL seed CLI
 *     (`holo.ts seed:e2e --reset --json`, lane-private HOLO_BLOB_ROOT).
 *
 * The lane refuses any database other than holocron_test_s10_list before it
 * writes a single row; HOLO_DANGEROUS_ALLOW_PROD_DB is set in-process and
 * restored (LIB09-001 pattern).
 *
 * Run (worktree root):
 *   env PLATFORM_IT=1 HOLO_DANGEROUS_ALLOW_PROD_DB=1 \
 *     DATABASE_URL=postgres://127.0.0.1:5432/holocron_test_s10_list \
 *     ./node_modules/.bin/vitest run --project integration \
 *     packages/platform/tests/integration/sprint-10/list-documents-filters.test.ts
 */

import { execFile } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { promisify } from 'node:util';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createSql, type Sql } from '../../../src/db/client.ts';
import { applyMigrations } from '../../../src/db/migrate.ts';
import { deterministicUuidV7 } from '../../../src/etl/deterministic-uuidv7.ts';
import { createMcpServer } from '../../../src/mcp/gateway.ts';
import { getTool } from '../../../src/tools/registry.ts';

const execFileAsync = promisify(execFile);

const PLATFORM_IT = process.env.PLATFORM_IT === '1';
const DATABASE_URL = process.env.DATABASE_URL?.trim() ?? '';
const LANE_DB_NAME = 'holocron_test_s10_list';
const LANE_TIMEOUT_MS = 300_000;

const itLive = (name: string, fn: () => Promise<unknown> | undefined, timeout = 180_000) => {
  if (PLATFORM_IT) it(name, fn, timeout);
  else it.skip(name, fn);
};

const HERE = import.meta.dirname;
const REPO_ROOT = resolve(HERE, '../../../../..');
const EVIDENCE_DIR = resolve(REPO_ROOT, '.tmp/LIB10-001');
const HOLO_TS = resolve(HERE, '../../../src/cli/holo.ts');

/** Deterministic L-row base (2026-09-16T00:00:00Z); S rows use now() and sort newest. */
const DOC_MS_BASE = 1_764_988_800_000;

/**
 * The 19 default-world ids in the pinned sprint-start order, captured by the
 * unfiltered list_documents {} call at the sprint-start SHA (evidence
 * .tmp/LIB10-001/red/default-ids.json). The seed CLI is deterministic, so the
 * GREEN run must reproduce them byte-for-byte.
 */
const PINNED_DEFAULT_IDS: string[] = [
  '00000000-0000-4000-8000-b00000000013',
  '00000000-0000-4000-8000-b00000000012',
  '00000000-0000-4000-8000-b00000000011',
  '00000000-0000-4000-8000-b00000000010',
  '00000000-0000-4000-8000-b0000000000f',
  '00000000-0000-4000-8000-b0000000000e',
  '00000000-0000-4000-8000-b0000000000d',
  '00000000-0000-4000-8000-b0000000000c',
  '00000000-0000-4000-8000-b0000000000b',
  '00000000-0000-4000-8000-b0000000000a',
  '00000000-0000-4000-8000-b00000000009',
  '00000000-0000-4000-8000-b00000000008',
  '00000000-0000-4000-8000-b00000000007',
  '00000000-0000-4000-8000-b00000000006',
  '00000000-0000-4000-8000-b00000000005',
  '00000000-0000-4000-8000-b00000000004',
  '00000000-0000-4000-8000-b00000000003',
  '00000000-0000-4000-8000-b00000000002',
  '00000000-0000-4000-8000-b00000000001',
];

const lId = (n: number) => deterministicUuidV7(DOC_MS_BASE + n * 1000, `lib10-001:L${n}`);
const lCategory = (n: number) => (n <= 7 ? 'digest' : n <= 14 ? 'transcript' : 'research');
const lResearchType = (n: number) => (n % 3 === 1 ? 'deep' : n % 3 === 2 ? 'quick' : 'web');
const lStatus = (n: number) => (n % 4 === 1 ? 'draft' : n % 4 === 3 ? 'archived' : 'published');
/** L22 is written NULL — no product writer produces NULL, the column is just nullable. */
const lIsPublic = (n: number): boolean | null => (n === 22 ? null : n % 2 === 1);

type ListRow = {
  id?: string;
  title?: string | null;
  content?: string | null;
  status?: string;
  isPublic?: boolean | null;
  category?: string | null;
  researchType?: string | null;
  date?: string | null;
  createdAt?: string | Date;
};

type ListPayload = {
  documents?: ListRow[];
  hasMore?: boolean;
  nextCursor?: string | null;
  totalCount?: number;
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
      `LIB10-001 lane refuses database '${name || '(unset DATABASE_URL)'}' — this lane writes only to ${LANE_DB_NAME}`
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
    throw new Error(`LIB10-001 migrations failed: ${JSON.stringify(migrated)}`);
  }
  return createSql(DATABASE_URL);
}

async function withSdk<T>(fn: (client: Client) => Promise<T>): Promise<T> {
  const server = createMcpServer();
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  await server.connect(serverTransport);
  const client = new Client({ name: 'lib10-001-lane', version: '1.0.0' });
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

async function callList(
  client: Client,
  args: Record<string, unknown>
): Promise<{ isError: boolean; text: string; payload?: ListPayload }> {
  const result = await client.callTool({ name: 'list_documents', arguments: args });
  const text = (Array.isArray(result.content) ? result.content : [])
    .map((part) => (part as { text?: string }).text ?? '')
    .join(' ');
  return {
    isError: result.isError === true,
    text,
    payload: (result as { structuredContent?: ListPayload }).structuredContent,
  };
}

/** Registry list_documents output schema, strict — the declared contract. */
function strictOutputSchema(): { safeParse: (value: unknown) => { success: boolean } } {
  return (
    getTool('list_documents').outputSchema as unknown as {
      strict: () => { safeParse: (value: unknown) => { success: boolean } };
    }
  ).strict();
}

async function idsUnder(sql: Sql, whereClause: string, param: string | boolean): Promise<string[]> {
  const rows = await sql.unsafe<{ id: string }[]>(
    `SELECT id::text AS id FROM documents WHERE ${whereClause} ORDER BY created_at DESC, id DESC LIMIT 50`,
    [param]
  );
  return rows.map((r) => r.id);
}

async function countUnder(sql: Sql, whereClause: string, param: string | boolean): Promise<number> {
  const rows = await sql.unsafe<{ count: number }[]>(
    `SELECT count(*)::int AS count FROM documents WHERE ${whereClause}`,
    [param]
  );
  return rows[0]?.count ?? -1;
}

// ─────────────────────────────────────────────────────────────────────────
// World 1 — facet spread (AC-1 .. AC-4)
// ─────────────────────────────────────────────────────────────────────────

describe('LIB10-001 facet spread world: list_documents chip filters', () => {
  let sql: Sql | null = null;
  let s1Id = '';
  let s2Id = '';
  let priorDangerousOverride: string | undefined;

  beforeAll(async () => {
    if (!PLATFORM_IT) return;
    priorDangerousOverride = process.env.HOLO_DANGEROUS_ALLOW_PROD_DB;
    process.env.HOLO_DANGEROUS_ALLOW_PROD_DB = '1';
    sql = await ensureLaneDatabase();

    // Hermetic wipe on the lane-private database only.
    await sql`TRUNCATE documents, passages, sources CASCADE`;

    // 22 deterministic L rows (sprint-09 lane column shape), created_at ascending by n.
    for (let n = 1; n <= 22; n++) {
      await sql`
        INSERT INTO documents (
          id, title, content, category, status, research_type, is_public, updated_at, created_at
        ) VALUES (
          ${lId(n)}::uuid,
          ${`LIB10-001 L${n} ${lCategory(n)}`},
          ${`Hermetic spread row ${n} (${lCategory(n)} / ${lResearchType(n)} / ${lStatus(n)}).`},
          ${lCategory(n)},
          ${lStatus(n)},
          ${lResearchType(n)},
          ${lIsPublic(n)},
          ${new Date(DOC_MS_BASE + n * 1000 + 1000)},
          ${new Date(DOC_MS_BASE + n * 1000)}
        )
      `;
    }

    // S1/S2 through the REAL store_document tool; S2 shared through the REAL
    // share_document tool (category NULL, research_type NULL, status 'draft').
    const created = await withSdk(async (client) => {
      const s1 = (await client.callTool({
        name: 'store_document',
        arguments: {
          title: 'LIB10-001 S1 stored document',
          content:
            'Stored through the real store_document tool over the SDK gateway; category and research_type stay NULL.',
        },
      })) as { isError?: boolean; structuredContent?: { documentId?: string }; content?: unknown };
      const s2 = (await client.callTool({
        name: 'store_document',
        arguments: {
          title: 'LIB10-001 S2 shared document',
          content:
            'Stored through the real store_document tool, then shared through the real share_document tool.',
        },
      })) as { isError?: boolean; structuredContent?: { documentId?: string }; content?: unknown };
      expect(s1.isError, 'store_document S1 must succeed').not.toBe(true);
      expect(s2.isError, 'store_document S2 must succeed').not.toBe(true);
      s1Id = s1.structuredContent?.documentId ?? '';
      s2Id = s2.structuredContent?.documentId ?? '';
      expect(s1Id.length, 'store_document S1 returned a documentId').toBeGreaterThan(0);
      expect(s2Id.length, 'store_document S2 returned a documentId').toBeGreaterThan(0);
      const shared = (await client.callTool({
        name: 'share_document',
        arguments: { documentId: s2Id },
      })) as { isError?: boolean };
      expect(shared.isError, 'share_document S2 must succeed').not.toBe(true);
      return { s1Id, s2Id };
    });
    s1Id = created.s1Id;
    s2Id = created.s2Id;

    const world = await sql<{ count: number }[]>`SELECT count(*)::int AS count FROM documents`;
    expect(world[0]?.count, 'facet spread world holds exactly 24 rows').toBe(24);
    writeArtifact('spread-seed.json', {
      task: 'LIB10-001',
      database: DATABASE_URL,
      documents: 24,
      s1Id,
      s2Id,
      l22Id: lId(22),
    });
  }, LANE_TIMEOUT_MS);

  afterAll(() => {
    if (PLATFORM_IT) {
      if (priorDangerousOverride === undefined) {
        delete process.env.HOLO_DANGEROUS_ALLOW_PROD_DB;
      } else {
        process.env.HOLO_DANGEROUS_ALLOW_PROD_DB = priorDangerousOverride;
      }
    }
    void sql?.end({ timeout: 5 }).catch(() => undefined);
  });

  itLive(
    'LIB10-001 AC-1 / TC-1: single filters are SQL predicates with an exact totalCount',
    async () => {
      expect(sql).not.toBeNull();
      const db = sql as Sql;
      await withSdk(async (client) => {
        const legs = [
          {
            label: 'category digest',
            filters: { category: 'digest' },
            expectedTotal: 7,
            expectedIds: [7, 6, 5, 4, 3, 2, 1].map((n) => lId(n)),
            where: 'category = $1',
            param: 'digest' as string | boolean,
          },
          {
            label: 'researchType deep',
            filters: { researchType: 'deep' },
            expectedTotal: 8,
            expectedIds: [22, 19, 16, 13, 10, 7, 4, 1].map((n) => lId(n)),
            where: 'research_type = $1',
            param: 'deep' as string | boolean,
          },
          {
            label: 'status archived',
            filters: { status: 'archived' },
            expectedTotal: 5,
            expectedIds: [19, 15, 11, 7, 3].map((n) => lId(n)),
            where: 'status = $1',
            param: 'archived' as string | boolean,
          },
        ];

        let mismatches = 0;
        const evidence: Record<string, unknown> = {};
        for (const leg of legs) {
          const call = await callList(client, { limit: 50, filters: leg.filters });
          expect(call.isError, `${leg.label} must not error`).not.toBe(true);
          const payload = call.payload;
          expect(payload, `${leg.label} returned structuredContent`).toBeDefined();
          expect('totalCount' in (payload ?? {}), `${leg.label} carries totalCount`).toBe(true);
          expect(payload?.totalCount).toBe(leg.expectedTotal);
          expect(payload?.totalCount).not.toBe(24);
          const gotIds = (payload?.documents ?? []).map((d) => d.id ?? '');
          const sqlIds = await idsUnder(db, leg.where, leg.param);
          const sqlTotal = await countUnder(db, leg.where, leg.param);
          if (JSON.stringify(gotIds) !== JSON.stringify(sqlIds)) mismatches += 1;
          if (payload?.totalCount !== sqlTotal) mismatches += 1;
          expect(
            gotIds,
            `${leg.label} ids equal the Postgres query under the same predicate`
          ).toEqual(sqlIds);
          expect(payload?.totalCount, `${leg.label} totalCount equals count(*)`).toBe(sqlTotal);
          expect(gotIds).toEqual(leg.expectedIds);
          evidence[leg.label] = { totalCount: payload?.totalCount, ids: gotIds };
          if (leg.label === 'category digest') {
            expect(
              (payload?.documents ?? []).every((d) => d.category === 'digest'),
              'no non-digest row under the digest filter'
            ).toBe(true);
          }
        }
        expect(mismatches, 'id/order/total mismatches against SQL').toBe(0);
        writeArtifact('AC-1.json', evidence);
      });
    }
  );

  itLive(
    'LIB10-001 AC-2 / TC-2: isPublic is a COALESCE predicate partitioning all 24 rows',
    async () => {
      expect(sql).not.toBeNull();
      const db = sql as Sql;
      await withSdk(async (client) => {
        const priv = await callList(client, { limit: 50, filters: { isPublic: false } });
        const pub = await callList(client, { limit: 50, filters: { isPublic: true } });
        expect(priv.isError).not.toBe(true);
        expect(pub.isError).not.toBe(true);

        const privIds = (priv.payload?.documents ?? []).map((d) => d.id ?? '');
        const pubIds = (pub.payload?.documents ?? []).map((d) => d.id ?? '');
        const privSql = await idsUnder(db, 'COALESCE(is_public, false) = $1', false);
        const pubSql = await idsUnder(db, 'COALESCE(is_public, false) = $1', true);

        expect(priv.payload?.totalCount).toBe(12);
        expect(pub.payload?.totalCount).toBe(12);
        expect([...privIds].sort()).toEqual([...privSql].sort());
        expect([...pubIds].sort()).toEqual([...pubSql].sort());
        expect(privIds).toContain(lId(22), 'L22 (NULL is_public) counts as private');
        expect(privIds).toContain(s1Id, 'S1 is private');
        expect(pubIds).toContain(s2Id, 'S2 is public after share_document');
        expect(
          (priv.payload?.documents ?? []).every((d) => d.isPublic === false),
          'every private row emits isPublic false'
        ).toBe(true);
        expect(
          (pub.payload?.documents ?? []).every((d) => d.isPublic === true),
          'every public row emits isPublic true'
        ).toBe(true);
        expect(
          (priv.payload?.documents ?? []).some((d) => d.isPublic === null),
          'no raw NULL isPublic may leak past COALESCE'
        ).toBe(false);
        const s1Row = (priv.payload?.documents ?? []).find((d) => d.id === s1Id);
        expect(s1Row, 'S1 appears in the private page').toBeDefined();
        expect(s1Row?.category).toBe(null);
        expect(s1Row?.researchType).toBe(null);

        const privSet = new Set(privIds);
        const pubSet = new Set(pubIds);
        const intersection = [...privSet].filter((id) => pubSet.has(id));
        expect(intersection, 'the two id sets are disjoint').toEqual([]);
        expect(privSet.size).toBe(12);
        expect(pubSet.size).toBe(12);
        const union = new Set([...privIds, ...pubIds]);
        expect(union.size, 'the two sets partition all 24 rows').toBe(24);
        writeArtifact('AC-2.json', { private: privIds, public: pubIds, union: union.size });
      });
    }
  );

  itLive(
    'LIB10-001 AC-3 / TC-3: combined filters narrow; unsatisfiable returns an honest zero',
    async () => {
      expect(sql).not.toBeNull();
      await withSdk(async (client) => {
        const combo = await callList(client, {
          limit: 50,
          filters: {
            category: 'research',
            researchType: 'deep',
            status: 'published',
            isPublic: false,
          },
        });
        expect(combo.isError).not.toBe(true);
        expect(combo.payload?.totalCount).toBe(2);
        expect(combo.payload?.totalCount).not.toBe(3);
        expect((combo.payload?.documents ?? []).map((d) => d.id ?? '')).toEqual([lId(22), lId(16)]);

        const comboTrue = await callList(client, {
          limit: 50,
          filters: {
            category: 'research',
            researchType: 'deep',
            status: 'published',
            isPublic: true,
          },
        });
        expect(comboTrue.isError, 'unsatisfiable filters must not error').not.toBe(true);
        expect(comboTrue.payload?.totalCount).toBe(0);
        expect(comboTrue.payload?.documents).toEqual([]);

        const unknown = await callList(client, {
          limit: 50,
          filters: { category: 'no-such-category' },
        });
        expect(unknown.isError, 'unknown category must not error').not.toBe(true);
        expect('totalCount' in (unknown.payload ?? {})).toBe(true);
        expect(unknown.payload?.totalCount).toBe(0);
        expect(unknown.payload?.hasMore).toBe(false);
        expect((unknown.payload?.documents ?? []).length).not.toBe(24);
        writeArtifact('AC-3.json', {
          combo: {
            totalCount: combo.payload?.totalCount,
            ids: combo.payload?.documents?.map((d) => d.id),
          },
          comboTrue: { totalCount: comboTrue.payload?.totalCount },
          unknownCategory: { totalCount: unknown.payload?.totalCount },
        });
      });
    }
  );

  itLive(
    'LIB10-001 AC-4 / TC-4: unknown nested keys and string isPublic refused by the SDK gate',
    async () => {
      await withSdk(async (client) => {
        const tag = await callList(client, { limit: 50, filters: { tag: 'x' } });
        expect(tag.isError, 'unknown nested key must be refused').toBe(true);
        expect(tag.text).toContain('Unrecognized key: "tag" at filters');
        expect(tag.payload).toBeUndefined();

        const strPub = await callList(client, { limit: 50, filters: { isPublic: 'true' } });
        expect(strPub.isError, 'string isPublic must be refused').toBe(true);
        expect(strPub.text).toContain('at filters.isPublic');
        expect(strPub.payload).toBeUndefined();

        const top = await callList(client, { limit: 50, category: 'digest' });
        expect(top.isError, 'top-level unknown keys stay stripped, not rejected').not.toBe(true);
        expect((top.payload?.documents ?? []).length).toBe(24);
        expect(top.payload?.totalCount).toBe(24);
        writeArtifact('AC-4.json', {
          tag: { isError: tag.isError, text: tag.text },
          stringIsPublic: { isError: strPub.isError, text: strPub.text },
          topLevelCategory: {
            rows: top.payload?.documents?.length,
            totalCount: top.payload?.totalCount,
          },
        });
      });
    }
  );
});

// ─────────────────────────────────────────────────────────────────────────
// World 2 — real seed CLI default world (AC-5, AC-6)
// ─────────────────────────────────────────────────────────────────────────

describe('LIB10-001 default world: real seed CLI', () => {
  let sql: Sql | null = null;
  let blobRoot = '';
  let priorDangerousOverride: string | undefined;

  beforeAll(async () => {
    if (!PLATFORM_IT) return;
    priorDangerousOverride = process.env.HOLO_DANGEROUS_ALLOW_PROD_DB;
    process.env.HOLO_DANGEROUS_ALLOW_PROD_DB = '1';
    sql = await ensureLaneDatabase();

    blobRoot = mkdtempSync(join(tmpdir(), 'lib10-001-blobs-'));
    const seed = await execFileAsync('bun', [HOLO_TS, 'seed:e2e', '--reset', '--json'], {
      cwd: REPO_ROOT,
      env: {
        ...process.env,
        DATABASE_URL,
        DATABASE_URL_OWNER: DATABASE_URL,
        HOLO_BLOB_ROOT: blobRoot,
      },
      maxBuffer: 64 * 1024 * 1024,
    });
    const report = JSON.parse(seed.stdout) as {
      ok?: boolean;
      documents?: number;
      document_assets?: number;
    };
    expect(report.ok, 'seed:e2e --reset reported ok').toBe(true);
    expect(report.documents, 'default world documents').toBe(19);
    expect(report.document_assets, 'default world document_assets').toBe(6);
    writeArtifact('default-seed.json', { task: 'LIB10-001', report });
  }, LANE_TIMEOUT_MS);

  afterAll(() => {
    if (PLATFORM_IT) {
      if (priorDangerousOverride === undefined) {
        delete process.env.HOLO_DANGEROUS_ALLOW_PROD_DB;
      } else {
        process.env.HOLO_DANGEROUS_ALLOW_PROD_DB = priorDangerousOverride;
      }
    }
    if (blobRoot) rmSync(blobRoot, { recursive: true, force: true });
    void sql?.end({ timeout: 5 }).catch(() => undefined);
  });

  itLive(
    'LIB10-001 AC-5 / TC-5: unfiltered calls are unchanged on the real default world',
    async () => {
      await withSdk(async (client) => {
        const plain = await callList(client, {});
        expect(plain.isError).not.toBe(true);
        const ids = (plain.payload?.documents ?? []).map((d) => d.id ?? '');
        // Write-once: this is the sprint-start capture the pinned constant cites;
        // a later run must not overwrite it.
        const capturePath = resolve(EVIDENCE_DIR, 'red/default-ids.json');
        if (!existsSync(capturePath)) {
          writeArtifact('red/default-ids.json', {
            task: 'LIB10-001',
            world: 'default_world_19',
            capturedBy: 'unfiltered list_documents {} at the sprint-start SHA',
            ids,
          });
        }
        expect(ids.length).toBe(19);
        expect(plain.payload?.hasMore).toBe(false);
        expect(plain.payload?.nextCursor).toBe(null);
        expect(plain.payload?.totalCount).toBe(19);
        expect(ids).toEqual(PINNED_DEFAULT_IDS);
        expect(plain.payload?.facets?.category?.length).toBe(17);
        expect(plain.payload?.facets?.category).toContain('deep-research');
        expect(plain.payload?.facets?.researchType).toEqual([]);
        expect(plain.payload?.facets?.status).toEqual(['published']);

        const one = await callList(client, { limit: 1 });
        expect(one.isError).not.toBe(true);
        expect((one.payload?.documents ?? []).length).toBe(1);
        expect(one.payload?.hasMore).toBe(true);
        expect(one.payload?.totalCount).toBe(19);
        expect(one.payload?.totalCount).not.toBe(1);
        expect(one.payload?.facets?.category?.length).toBe(17);
        writeArtifact('AC-5.json', {
          plain: {
            rows: ids.length,
            totalCount: plain.payload?.totalCount,
            hasMore: plain.payload?.hasMore,
            nextCursor: plain.payload?.nextCursor,
            facets: plain.payload?.facets,
          },
          limitOne: {
            rows: (one.payload?.documents ?? []).length,
            hasMore: one.payload?.hasMore,
            totalCount: one.payload?.totalCount,
            facetCategories: one.payload?.facets?.category?.length,
          },
        });
      });
    }
  );

  describe('LIB10-001 contract checks on the default world', () => {
    itLive(
      'LIB10-001 AC-6 / TC-6: strict output contract parses; description names the new fields',
      async () => {
        await withSdk(async (client) => {
          const toolsList = await client.listTools();
          const entry = toolsList.tools.find((t) => t.name === 'list_documents');
          expect(entry, 'tools/list carries list_documents').toBeDefined();
          const description = entry?.description ?? '';
          expect(description).toContain('filters');
          expect(description).toContain('totalCount');
          expect(description).toContain('facets');
          expect(description).not.toBe('List documents with pagination');
          const inputSchema = entry?.inputSchema as {
            properties?: { filters?: { additionalProperties?: boolean } };
          };
          expect(
            inputSchema?.properties?.filters?.additionalProperties,
            'advertised filters schema is strict'
          ).toBe(false);

          const liveArgs: Array<Record<string, unknown>> = [
            {},
            { limit: 1 },
            { filters: { category: 'deep-research' } },
            { filters: { isPublic: false } },
          ];
          const strictOutput = strictOutputSchema();
          let parseFailures = 0;
          const payloads: ListPayload[] = [];
          for (const args of liveArgs) {
            const call = await callList(client, args);
            expect(call.isError, `live call ${JSON.stringify(args)}`).not.toBe(true);
            const parsed = strictOutput.safeParse(call.payload);
            if (!parsed.success) parseFailures += 1;
            payloads.push(call.payload ?? {});
            expect(Object.keys(call.payload?.facets ?? {}).sort()).toEqual([
              'category',
              'researchType',
              'status',
            ]);
          }
          expect(parseFailures, 'strict-parse failures across the 4 live payloads').toBe(0);

          expect(payloads[2]?.totalCount, 'deep-research filter narrows to 1').toBe(1);
          expect(
            (payloads[2]?.documents ?? []).every((d) => d.category === 'deep-research'),
            'the deep-research row is document 2'
          ).toBe(true);
          expect(payloads[3]?.totalCount, 'isPublic false on the all-public default world').toBe(0);

          const shapeOnly = strictOutput.safeParse({
            documents: [],
            hasMore: false,
            nextCursor: null,
          });
          expect(shapeOnly.success, 'sprint29 shapeOnly payload still parses').toBe(true);
          writeArtifact('AC-6.json', {
            description,
            filtersAdditionalProperties: inputSchema?.properties?.filters?.additionalProperties,
            parseFailures,
            totals: {
              deepResearch: payloads[2]?.totalCount,
              isPublicFalse: payloads[3]?.totalCount,
            },
            shapeOnly: shapeOnly.success,
          });
        });
      }
    );
  });
});
