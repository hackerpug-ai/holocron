/**
 * PLAT13-001 — list_documents keyset cursor on the 200-document search world.
 *
 * The lane drives the real MCP server (createMcpServer + SDK Client over
 * InMemoryTransport) against Postgres 18 at holocron_test_s13_list. The world
 * comes from the real seed CLI (`seed:e2e --reset --search-corpus`). The lane
 * itself runs SELECT only; share changes go through share_document and
 * unshare_document.
 *
 * Gating (PLAT11-003 shape, no it.skip):
 *   - CI=true registers exactly one passing closed-gate test and does not seed.
 *   - Without PLATFORM_IT=1 each AC throws a named refusal on its first line.
 *   - Any database other than holocron_test_s13_list is refused before a write.
 *
 * Run (worktree root):
 *   env PLATFORM_IT=1 HOLO_DANGEROUS_ALLOW_PROD_DB=1 FLEET_URL=http://127.0.0.1:4545 \
 *     DATABASE_URL=postgres://127.0.0.1:55413/holocron_test_s13_list \
 *     ./node_modules/.bin/vitest run --project integration \
 *     packages/platform/tests/integration/sprint-13/list-documents-cursor.test.ts
 */

import { execFile } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { promisify } from 'node:util';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createSql, type Sql } from '../../../src/db/client.ts';
import { applyMigrations } from '../../../src/db/migrate.ts';
import { createMcpServer } from '../../../src/mcp/gateway.ts';

const execFileAsync = promisify(execFile);

const PLATFORM_IT = process.env.PLATFORM_IT === '1';
const CI = process.env.CI === 'true';
const DATABASE_URL = process.env.DATABASE_URL?.trim() ?? '';
const LANE_DB_NAME = 'holocron_test_s13_list';
const REFUSAL =
  'PLAT13-001 list-documents-cursor refuses to run without PLATFORM_IT=1 (never in CI)';
const INVALID_CURSOR = 'INVALID_ARGUMENT: cursor is not a list_documents cursor';

const DOC_200 = '00000000-0000-4000-8000-b000000000c8';
const RANK_50 = '00000000-0000-4000-8000-b00000000097';
const RANK_51 = '00000000-0000-4000-8000-b00000000096';
const PUBLIC_10 = '00000000-0000-4000-8000-b00000000011';
const PUBLIC_26 = '00000000-0000-4000-8000-b00000000001';
const PUBLIC_LIMIT5_END = '00000000-0000-4000-8000-b0000000001c';

const HERE = import.meta.dirname;
const REPO_ROOT = resolve(HERE, '../../../../..');
const EVIDENCE_DIR = resolve(REPO_ROOT, '.tmp/PLAT13-001');
const HOLO_TS = resolve(HERE, '../../../src/cli/holo.ts');

type ListRow = {
  id?: string;
  isPublic?: boolean | null;
};

type ListPayload = {
  documents?: ListRow[];
  hasMore?: boolean;
  nextCursor?: string | null;
  totalCount?: number;
};

type ToolCall = {
  isError: boolean | undefined;
  text: string;
  payload?: ListPayload;
};

type OrderedRow = { id: string; createdAt: string };

type SeedReport = {
  ok?: boolean;
  documents?: number;
  document_assets?: number;
};

function assertLaneOpen(): void {
  if (CI || !PLATFORM_IT) throw new Error(REFUSAL);
}

function laneDatabaseName(url: string): string {
  try {
    return new URL(url).pathname.replace(/^\//, '');
  } catch {
    return '';
  }
}

/** Refuse any database but the lane's own before a connection that can write. */
function assertLaneDatabase(): void {
  const name = laneDatabaseName(DATABASE_URL);
  if (name !== LANE_DB_NAME) {
    throw new Error(
      `PLAT13-001 lane refuses database '${name || '(unset DATABASE_URL)'}' — this lane writes only to ${LANE_DB_NAME}`
    );
  }
}

function writeArtifact(name: string, data: unknown): void {
  const target = resolve(EVIDENCE_DIR, name);
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, `${JSON.stringify(data, null, 2)}\n`);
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
    throw new Error(`PLAT13-001 migrations failed: ${JSON.stringify(migrated)}`);
  }
  return createSql(DATABASE_URL);
}

async function withSdk<T>(fn: (client: Client) => Promise<T>): Promise<T> {
  const server = createMcpServer();
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  await server.connect(serverTransport);
  const client = new Client({ name: 'plat13-001-lane', version: '1.0.0' });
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

async function callList(client: Client, args: Record<string, unknown>): Promise<ToolCall> {
  const result = await client.callTool({ name: 'list_documents', arguments: args });
  const text = (Array.isArray(result.content) ? result.content : [])
    .map((part) => (part as { text?: string }).text ?? '')
    .join(' ');
  return {
    isError: result.isError,
    text,
    payload: (result as { structuredContent?: ListPayload }).structuredContent,
  };
}

async function callNamed(
  client: Client,
  name: string,
  args: Record<string, unknown>
): Promise<ToolCall> {
  const result = await client.callTool({ name, arguments: args });
  const text = (Array.isArray(result.content) ? result.content : [])
    .map((part) => (part as { text?: string }).text ?? '')
    .join(' ');
  return { isError: result.isError, text };
}

function idsOf(payload: ListPayload | undefined): string[] {
  return (payload?.documents ?? []).map((row) => row.id ?? '');
}

/** Walk nextCursor until null. More than `hardStop` pages is a failure, not a skip. */
async function walkList(
  client: Client,
  args: Record<string, unknown>,
  options?: { cursor?: string; hardStop?: number }
): Promise<ListPayload[]> {
  const hardStop = options?.hardStop ?? 10;
  const pages: ListPayload[] = [];
  let cursor = options?.cursor;
  for (let n = 0; n < hardStop; n += 1) {
    const call = await callList(client, cursor === undefined ? args : { ...args, cursor });
    if (call.isError === true) {
      throw new Error(`list_documents failed: ${call.text}`);
    }
    const payload = call.payload ?? {};
    pages.push(payload);
    const next = payload.nextCursor;
    if (next == null || next === '') return pages;
    cursor = next;
  }
  throw new Error(`walk exceeded ${hardStop} pages`);
}

async function orderedRows(sql: Sql, onlyPublic: boolean): Promise<OrderedRow[]> {
  if (onlyPublic) {
    return sql<OrderedRow[]>`
      SELECT id::text AS id, created_at::text AS "createdAt"
      FROM documents
      WHERE is_public
      ORDER BY created_at DESC, id DESC
    `;
  }
  return sql<OrderedRow[]>`
    SELECT id::text AS id, created_at::text AS "createdAt"
    FROM documents
    ORDER BY created_at DESC, id DESC
  `;
}

async function worldCounts(sql: Sql): Promise<string> {
  const rows = await sql<{ allN: number; pubN: number; privN: number }[]>`
    SELECT count(*)::int AS "allN",
           count(*) FILTER (WHERE is_public)::int AS "pubN",
           count(*) FILTER (WHERE NOT is_public)::int AS "privN"
    FROM documents
  `;
  const row = rows[0];
  return `${row?.allN ?? -1}|${row?.pubN ?? -1}|${row?.privN ?? -1}`;
}

async function doc200Flag(sql: Sql): Promise<string> {
  const rows = await sql<{ isPublic: boolean | null; token: string | null }[]>`
    SELECT is_public AS "isPublic", share_token AS token
    FROM documents
    WHERE id = ${DOC_200}::uuid
  `;
  const row = rows[0];
  const flag = row?.isPublic === true ? 't' : 'f';
  const token = row?.token == null || row.token === '' ? 'NULL' : row.token;
  return `${flag}|${token}`;
}

function firstSameMillisecondPair(rows: OrderedRow[]): {
  r: number;
  left: OrderedRow;
  right: OrderedRow;
  skipped: OrderedRow | undefined;
} {
  for (let index = 0; index < rows.length - 1; index += 1) {
    const left = rows[index];
    const right = rows[index + 1];
    if (!left || !right) continue;
    if (left.createdAt.slice(0, 23) === right.createdAt.slice(0, 23)) {
      return { r: index + 1, left, right, skipped: rows[index + 2] };
    }
  }
  throw new Error('no same-millisecond adjacent pair in this seed');
}

function assertCursorPages(pages: ListPayload[], totalCount: number): void {
  expect(pages.length).toBeGreaterThan(0);
  for (let index = 0; index < pages.length; index += 1) {
    const page = pages[index];
    const last = index === pages.length - 1;
    expect(page?.totalCount, `page ${index + 1} totalCount`).toBe(totalCount);
    expect((page?.documents ?? []).length, `page ${index + 1} empty`).toBeGreaterThan(0);
    if (last) {
      expect(page?.hasMore, `page ${index + 1} hasMore`).toBe(false);
      expect(page?.nextCursor, `page ${index + 1} nextCursor`).toBeNull();
    } else {
      expect(page?.hasMore, `page ${index + 1} hasMore`).toBe(true);
      expect(page?.nextCursor, `page ${index + 1} nextCursor`).toEqual(expect.any(String));
      expect(page?.nextCursor, `page ${index + 1} nextCursor empty`).not.toBe('');
    }
  }
}

describe('PLAT13-001 list_documents keyset cursor', () => {
  if (CI) {
    it('PLAT13-001 list-documents-cursor gate stays closed in CI', () => {
      expect(() => assertLaneOpen()).toThrowError(REFUSAL);
    });
    return;
  }

  let sql: Sql | null = null;
  let blobRoot = '';
  let priorDangerousOverride: string | undefined;

  beforeAll(async () => {
    if (!PLATFORM_IT) return;
    assertLaneDatabase();
    priorDangerousOverride = process.env.HOLO_DANGEROUS_ALLOW_PROD_DB;
    process.env.HOLO_DANGEROUS_ALLOW_PROD_DB = '1';
    sql = await ensureLaneDatabase();
    blobRoot = mkdtempSync(join(tmpdir(), 'plat13-001-blobs-'));
    let stdout = '';
    let stderr = '';
    try {
      const seed = await execFileAsync(
        'bun',
        [HOLO_TS, 'seed:e2e', '--reset', '--search-corpus', '--json'],
        {
          cwd: REPO_ROOT,
          env: {
            ...process.env,
            DATABASE_URL,
            DATABASE_URL_OWNER: DATABASE_URL,
            HOLO_BLOB_ROOT: blobRoot,
            HOLO_DANGEROUS_ALLOW_PROD_DB: '1',
          },
          maxBuffer: 64 * 1024 * 1024,
          // The search-corpus seed embeds every passage through the real fleet
          // one row at a time (~1s each, measured 2026-09-25) — the pass takes
          // roughly an hour, so the subprocess budget is three hours, not 40
          // minutes (the cycle-1 attempts timed out at 40m/45m with the seed
          // still running).
          timeout: 10_800_000,
        }
      );
      stdout = seed.stdout;
      stderr = seed.stderr;
    } catch (err) {
      const failed = err as { stdout?: string; stderr?: string; message?: string };
      throw new Error(
        `PLAT13-001 seed:e2e --reset --search-corpus failed: ${failed.message ?? 'unknown'}\n${(failed.stderr ?? '').slice(0, 2000)}\n${(failed.stdout ?? '').slice(0, 2000)}`
      );
    }
    const start = stdout.indexOf('{');
    if (start < 0) {
      throw new Error(
        `PLAT13-001 seed stdout had no JSON: ${stdout.slice(0, 500)} ${stderr.slice(0, 500)}`
      );
    }
    const report = JSON.parse(stdout.slice(start)) as SeedReport;
    if (report.ok !== true || report.documents !== 200 || report.document_assets !== 6) {
      throw new Error(`PLAT13-001 seed report mismatch: ${stdout.slice(start, start + 800)}`);
    }
    const counts = await worldCounts(sql);
    console.log(
      `PLAT13-001 seed ok documents=${report.documents} assets=${report.document_assets} counts=${counts}`
    );
    if (counts !== '200|26|174') {
      throw new Error(`PLAT13-001 search world counts ${counts}, expected 200|26|174`);
    }
    // Same three-hour budget as the seed subprocess above (fleet embed pass).
  }, 10_800_000);

  afterAll(async () => {
    if (PLATFORM_IT) {
      if (priorDangerousOverride === undefined) delete process.env.HOLO_DANGEROUS_ALLOW_PROD_DB;
      else process.env.HOLO_DANGEROUS_ALLOW_PROD_DB = priorDangerousOverride;
    }
    if (blobRoot) rmSync(blobRoot, { recursive: true, force: true });
    await sql?.end({ timeout: 5 }).catch(() => undefined);
  }, 30_000);

  it('PLAT13-001 AC-1: an unfiltered walk at limit 50 reaches all 200 documents exactly once', async () => {
    assertLaneOpen();
    if (!sql) throw new Error('PLAT13-001 lane database was not opened');
    const oracle = await orderedRows(sql, false);
    const publicIds = (await orderedRows(sql, true)).map((row) => row.id);
    expect(oracle.map((row) => row.id)).toHaveLength(200);
    expect(oracle[49]?.id).toBe(RANK_50);
    expect(oracle[50]?.id).toBe(RANK_51);
    expect(publicIds).toHaveLength(26);
    const pair = firstSameMillisecondPair(oracle);
    expect(pair.r).toBeGreaterThan(0);
    expect(pair.r).toBeLessThanOrEqual(100);
    expect(pair.left.createdAt.slice(0, 23)).toBe(pair.right.createdAt.slice(0, 23));
    console.log(
      `PLAT13-001 AC-1 pair r=${pair.r} left=${pair.left.id} ${pair.left.createdAt} right=${pair.right.id} ${pair.right.createdAt}`
    );

    await withSdk(async (client) => {
      const pages = await walkList(client, { limit: 50 });
      const ids = pages.flatMap((page) => idsOf(page));
      console.log(
        `PLAT13-001 AC-1 pages=${pages.length} sizes=[${pages.map((page) => (page.documents ?? []).length).join(',')}] next=${pages.map((page) => (page.nextCursor == null ? 'null' : 'cursor')).join(',')} hasMore=[${pages.map((page) => String(page.hasMore)).join(',')}] totals=[${pages.map((page) => String(page.totalCount)).join(',')}] page1End=${ids[49] ?? 'none'} page2Start=${ids[50] ?? 'none'}`
      );
      expect(pages.map((page) => (page.documents ?? []).length)).toEqual([50, 50, 50, 50]);
      assertCursorPages(pages, 200);
      expect(ids).toEqual(oracle.map((row) => row.id));
      expect(new Set(ids).size).toBe(200);
      expect(ids.filter((id) => publicIds.includes(id))).toHaveLength(26);
      expect(ids[49]).toBe(RANK_50);
      expect(ids[50]).toBe(RANK_51);

      const boundary = await callList(client, { limit: pair.r });
      expect(boundary.isError).not.toBe(true);
      expect(idsOf(boundary.payload)).toHaveLength(pair.r);
      expect(idsOf(boundary.payload).at(-1)).toBe(pair.left.id);
      const cursor = boundary.payload?.nextCursor;
      expect(typeof cursor).toBe('string');
      expect(cursor).not.toBe('');
      const decoded = JSON.parse(Buffer.from(String(cursor), 'base64url').toString('utf8')) as {
        c?: unknown;
        i?: unknown;
      };
      expect(decoded.i).toBe(pair.left.id);
      expect(decoded.c).toBe(pair.left.createdAt);
      const page2 = await callList(client, { limit: pair.r, cursor });
      expect(page2.isError).not.toBe(true);
      expect(page2.payload?.documents?.[0]?.id).toBe(pair.right.id);
      if (pair.skipped) {
        expect(page2.payload?.documents?.[0]?.id).not.toBe(pair.skipped.id);
      }

      writeArtifact('green/AC-1.json', {
        task: 'PLAT13-001',
        pages: pages.map((page) => (page.documents ?? []).length),
        page1End: ids[49],
        page2Start: ids[50],
        distinct: new Set(ids).size,
        totalCount: pages.map((page) => page.totalCount),
        nextCursorNullOnlyOnLast: pages.every(
          (page, index) => (page.nextCursor == null) === (index === pages.length - 1)
        ),
        pair: {
          r: pair.r,
          left: pair.left,
          right: pair.right,
          page2First: page2.payload?.documents?.[0]?.id,
        },
      });
    });
  });

  it('PLAT13-001 AC-2: a Shared walk returns exactly Postgres 26 public ids', async () => {
    assertLaneOpen();
    if (!sql) throw new Error('PLAT13-001 lane database was not opened');
    const publicRows = await orderedRows(sql, true);
    const publicIds = publicRows.map((row) => row.id);
    expect(publicIds).toHaveLength(26);
    expect(publicIds[9]).toBe(PUBLIC_10);
    expect(publicIds[25]).toBe(PUBLIC_26);

    await withSdk(async (client) => {
      const pages = await walkList(client, { limit: 10, filters: { isPublic: true } });
      const ids = pages.flatMap((page) => idsOf(page));
      const flags = pages.flatMap((page) => (page.documents ?? []).map((row) => row.isPublic));
      console.log(
        `PLAT13-001 AC-2 pages=${pages.length} sizes=[${pages.map((page) => (page.documents ?? []).length).join(',')}] totals=[${pages.map((page) => String(page.totalCount)).join(',')}] tenth=${ids[9] ?? 'none'} last=${ids.at(-1) ?? 'none'}`
      );
      expect(pages.map((page) => (page.documents ?? []).length)).toEqual([10, 10, 6]);
      assertCursorPages(pages, 26);
      expect(ids).toEqual(publicIds);
      expect(new Set(ids).size).toBe(26);
      expect(flags.every((flag) => flag === true)).toBe(true);
      expect(ids[9]).toBe(PUBLIC_10);
      expect(ids[25]).toBe(PUBLIC_26);
      writeArtifact('green/AC-2.json', {
        task: 'PLAT13-001',
        pages: [10, 10, 6],
        tenth: ids[9],
        last: ids[25],
        totalCount: pages.map((page) => page.totalCount),
        allPublic: true,
      });
    });
  });

  it('PLAT13-001 AC-3: a share ahead of the cursor mid-walk repeats no row', async () => {
    assertLaneOpen();
    if (!sql) throw new Error('PLAT13-001 lane database was not opened');
    expect(await doc200Flag(sql)).toBe('f|NULL');
    expect(await worldCounts(sql)).toBe('200|26|174');
    const publicIds = (await orderedRows(sql, true)).map((row) => row.id);
    expect(publicIds).toHaveLength(26);
    expect(publicIds[4]).toBe(PUBLIC_LIMIT5_END);

    let walkError: unknown;
    let unshareError: unknown;
    let page2Total: number | undefined;
    let walked: string[] = [];
    await withSdk(async (client) => {
      try {
        const page1 = await callList(client, { limit: 5, filters: { isPublic: true } });
        expect(page1.isError).not.toBe(true);
        const firstIds = idsOf(page1.payload);
        expect(firstIds).toHaveLength(5);
        expect(firstIds[4]).toBe(PUBLIC_LIMIT5_END);
        expect(page1.payload?.totalCount).toBe(26);
        const cursor = page1.payload?.nextCursor;
        expect(typeof cursor).toBe('string');
        expect(cursor).not.toBe('');
        const share = await callNamed(client, 'share_document', { documentId: DOC_200 });
        expect(share.isError, share.text).not.toBe(true);
        const rest = await walkList(
          client,
          { limit: 5, filters: { isPublic: true } },
          { cursor: String(cursor) }
        );
        page2Total = rest[0]?.totalCount;
        expect(rest[0]?.documents?.length ?? 0).toBeGreaterThan(0);
        expect(page2Total).toBe(27);
        for (const page of rest) expect(page.totalCount).toBe(27);
        walked = [...firstIds, ...rest.flatMap((page) => idsOf(page))];
        console.log(
          `PLAT13-001 AC-3 page2Total=${String(page2Total)} walked=${walked.length} distinct=${new Set(walked).size} endOnce=${walked.filter((id) => id === PUBLIC_LIMIT5_END).length}`
        );
        expect(walked).toEqual(publicIds);
        expect(new Set(walked).size).toBe(26);
        expect(walked.filter((id) => id === PUBLIC_LIMIT5_END)).toHaveLength(1);
        expect(walked.filter((id) => id === DOC_200)).toHaveLength(0);
      } catch (err) {
        walkError = err;
      } finally {
        const unshare = await callNamed(client, 'unshare_document', { documentId: DOC_200 });
        if (unshare.isError === true) {
          unshareError = new Error(`PLAT13-001 unshare_document failed: ${unshare.text}`);
        }
      }
    });

    expect(await doc200Flag(sql)).toBe('f|NULL');
    const restored = await worldCounts(sql);
    expect(restored).toBe('200|26|174');
    if (unshareError) throw unshareError;
    if (walkError) throw walkError;
    writeArtifact('green/AC-3.json', {
      task: 'PLAT13-001',
      page2Total,
      distinct: new Set(walked).size,
      limit5EndCount: walked.filter((id) => id === PUBLIC_LIMIT5_END).length,
      restored: 'f|NULL',
      counts: '26|174',
    });
  });

  it('PLAT13-001 AC-4: a forged or empty cursor is refused with INVALID_ARGUMENT', async () => {
    assertLaneOpen();
    if (!sql) throw new Error('PLAT13-001 lane database was not opened');
    await withSdk(async (client) => {
      const forged = await callList(client, { limit: 50, cursor: 'not-a-cursor' });
      const empty = await callList(client, { limit: 50, cursor: '' });
      console.log(
        `PLAT13-001 AC-4 forged isError=${String(forged.isError)} empty isError=${String(empty.isError)} forgedText=${forged.text.slice(0, 160)} emptyText=${empty.text.slice(0, 160)}`
      );
      for (const call of [forged, empty]) {
        expect(call.isError).toBe(true);
        expect(call.text.length).toBeGreaterThan(0);
        const parsed = JSON.parse(call.text) as { code?: unknown; message?: unknown };
        expect(parsed.code).toBe('INVALID_ARGUMENT');
        expect(parsed.message).toBe(INVALID_CURSOR);
        expect(String(parsed.message)).not.toContain('not-a-cursor');
        expect(String(parsed.message)).not.toContain('invalid input syntax');
        expect(call.payload?.documents?.length ?? 0).toBe(0);
      }
      writeArtifact('green/AC-4.json', {
        task: 'PLAT13-001',
        forged: JSON.parse(forged.text) as unknown,
        empty: JSON.parse(empty.text) as unknown,
      });
    });
  });
});
