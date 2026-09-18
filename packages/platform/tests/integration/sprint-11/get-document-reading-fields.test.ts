/**
 * PLAT11-001 — get_document reading fields (category, researchType, publishedAt,
 * updatedAt, shareUrl), a boolean isPublic, and the pinned bare-null not-found.
 *
 * Live-only lane over REAL services: the real origin (createHonoApp + scoped-key
 * middleware + MCP SDK gateway) served by Bun.serve in a spawned bun child, the
 * real Postgres 18 lane database holocron_test_s11_getdoc on a private cluster
 * (seeded by the REAL seed CLI), and a tools/list-primed MCP SDK Client under
 * the lane web key. InMemoryTransport is never used here — it keeps Date
 * objects and would hide the wire serialization this task pins.
 *
 * Worlds:
 *   - getdoc_default_world: migrations + real `holo.ts seed:e2e --reset --json`
 *     (19 documents / 6 document_assets) + the lane's own NULL is_public row.
 *   - getdoc_doc7_unshared: the same world after the REAL unshare_document tool
 *     for document 7 over the same HTTP gateway under the lane mcp key.
 *
 * The lane refuses any database other than holocron_test_s11_getdoc before it
 * writes a single row (LIB10-001 pattern); it never touches holocron_nonprod.
 *
 * Run (worktree root):
 *   env PLATFORM_IT=1 HOLO_DANGEROUS_ALLOW_PROD_DB=1 \
 *     DATABASE_URL=postgres://127.0.0.1:55411/holocron_test_s11_getdoc \
 *     ./node_modules/.bin/vitest run --project integration \
 *     packages/platform/tests/integration/sprint-11/get-document-reading-fields.test.ts
 */

import { type ChildProcess, execFile, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { promisify } from 'node:util';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  evaluateReadToolSuccess,
  selectPostgresOracleForTool,
  type VerifyToolSeeds,
} from '../../../src/cutover/soak-fence.ts';
import { createSql, type Sql } from '../../../src/db/client.ts';
import { applyMigrations } from '../../../src/db/migrate.ts';

const execFileAsync = promisify(execFile);

const PLATFORM_IT = process.env.PLATFORM_IT === '1';
const DATABASE_URL = process.env.DATABASE_URL?.trim() ?? '';
const LANE_DB_NAME = 'holocron_test_s11_getdoc';
const LANE_TIMEOUT_MS = 600_000;

const KEYS = {
  rn: 'plat11-001-lane-rn-key',
  mcp: 'plat11-001-lane-mcp-key',
  control: 'plat11-001-lane-control-key',
  web: 'plat11-001-lane-web-key',
};

const HERE = import.meta.dirname;
const REPO_ROOT = resolve(HERE, '../../../../..');
const EVIDENCE_DIR = resolve(REPO_ROOT, '.tmp/PLAT11-001');
const HOLO_TS = resolve(HERE, '../../../src/cli/holo.ts');
const HONO_APP_TS = resolve(REPO_ROOT, 'packages/platform/src/http/hono-app.ts');

const DOC_12 = '00000000-0000-4000-8000-b0000000000c';
const DOC_18 = '00000000-0000-4000-8000-b00000000012';
const DOC_7 = '00000000-0000-4000-8000-b00000000007';
const DOC_ABSENT = '00000000-0000-4000-8000-b000000000ff';
const DOC_NULL_SHARE = '00000000-0000-4000-8000-c11000000001';

/** The ten pre-change keys every get_document answer must keep. */
const TEN_EXISTING_KEYS = [
  'documentId',
  'title',
  'content',
  'status',
  'isPublic',
  'shareToken',
  'date',
  'createdAt',
  'data_plane',
  'source',
] as const;

const itLive = (name: string, fn: () => Promise<unknown> | undefined, timeout = 180_000) => {
  if (PLATFORM_IT) it(name, fn, timeout);
  else it.skip(name, fn);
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
      `PLAT11-001 lane refuses database '${name || '(unset DATABASE_URL)'}' — this lane writes only to ${LANE_DB_NAME}`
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
    throw new Error(`PLAT11-001 migrations failed: ${JSON.stringify(migrated)}`);
  }
  return createSql(DATABASE_URL);
}

function makeSecretsFile(): string {
  mkdirSync(EVIDENCE_DIR, { recursive: true });
  const dir = mkdtempSync(join(EVIDENCE_DIR, 'secrets-'));
  temporaryDirectories.push(dir);
  const path = join(dir, 'secrets.yaml');
  writeFileSync(
    path,
    [
      'HOLO_MIGRATION_READ_ONLY: "0"',
      'HOLO_DATA_PLANE: postgres',
      'HOLO_ROLLBACK_TARGET: postgres',
      '',
    ].join('\n'),
    'utf8'
  );
  return path;
}

async function freePort(): Promise<number> {
  return new Promise((resolvePort, reject) => {
    const server = createServer();
    server.unref();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      if (!address || typeof address === 'string') {
        server.close();
        reject(new Error('failed to bind an ephemeral gateway port'));
        return;
      }
      const port = address.port;
      server.close((error) => (error ? reject(error) : resolvePort(port)));
    });
  });
}

type GatewayHandle = { baseUrl: string; stop: () => Promise<void> };

const gateways: GatewayHandle[] = [];
const temporaryDirectories: string[] = [];

/** The real origin: createHonoApp under Bun.serve in a spawned bun child. */
async function startGatewayChild(options: {
  databaseUrl: string;
  secretsPath: string;
}): Promise<GatewayHandle> {
  const port = await freePort();
  const script = `
import { createHonoApp } from ${JSON.stringify(HONO_APP_TS)};
const app = createHonoApp({ keys: ${JSON.stringify(KEYS)} });
const server = Bun.serve({ port: ${port}, hostname: '127.0.0.1', fetch: app.fetch });
console.error('plat11-001-gateway-ready ' + server.port);
`;
  const child: ChildProcess = spawn('bun', ['-e', script], {
    cwd: REPO_ROOT,
    env: {
      ...process.env,
      DATABASE_URL: options.databaseUrl,
      HOLO_DANGEROUS_ALLOW_PROD_DB: '1',
      HOLO_HARNESS: '1',
      HOLO_KEY_RN: KEYS.rn,
      HOLO_KEY_MCP: KEYS.mcp,
      HOLO_KEY_CONTROL: KEYS.control,
      HOLO_KEY_WEB: KEYS.web,
      HOLO_SECRETS_PATH: options.secretsPath,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  let stdout = '';
  let stderr = '';
  child.stdout?.on('data', (chunk: Buffer) => {
    stdout += chunk.toString('utf8');
  });
  child.stderr?.on('data', (chunk: Buffer) => {
    stderr += chunk.toString('utf8');
  });

  const baseUrl = `http://127.0.0.1:${port}`;
  const deadline = Date.now() + 20_000;
  let ready = false;
  while (Date.now() < deadline) {
    if (
      stderr.includes('plat11-001-gateway-ready') ||
      stdout.includes('plat11-001-gateway-ready')
    ) {
      ready = true;
      break;
    }
    if (child.exitCode !== null) break;
    try {
      const health = await fetch(`${baseUrl}/health`, { signal: AbortSignal.timeout(500) });
      if (health.status >= 200 && health.status < 600) {
        ready = true;
        break;
      }
    } catch {
      // The child is still booting.
    }
    await new Promise((resolveWait) => setTimeout(resolveWait, 100));
  }
  if (!ready) {
    child.kill('SIGKILL');
    throw new Error(`PLAT11-001 gateway failed to start\nstdout=${stdout}\nstderr=${stderr}`);
  }

  let exited = false;
  child.once('exit', () => {
    exited = true;
  });
  const handle: GatewayHandle = {
    baseUrl,
    stop: async () => {
      if (exited) return;
      child.kill('SIGTERM');
      await new Promise<void>((resolveStop) => {
        const deadline = setTimeout(() => {
          if (!exited) {
            child.kill('SIGKILL');
            exited = true;
          }
          resolveStop();
        }, 1_000);
        child.once('exit', () => {
          clearTimeout(deadline);
          resolveStop();
        });
      });
    },
  };
  gateways.push(handle);
  return handle;
}

type GetDocumentPayload = {
  documentId?: string;
  title?: string | null;
  content?: string | null;
  status?: string;
  isPublic?: boolean | null;
  shareToken?: string | null;
  date?: string | null;
  createdAt?: string;
  category?: string | null;
  researchType?: string | null;
  publishedAt?: string | null;
  updatedAt?: string;
  shareUrl?: string | null;
  data_plane?: string;
  source?: string;
};

type ToolResult = {
  content?: Array<{ type?: string; text?: string }>;
  isError?: boolean;
  structuredContent?: unknown;
};

/** An MCP SDK Client connected over real loopback HTTP under the given lane key. */
async function connectMcpClient(
  baseUrl: string,
  key: string,
  options?: { prime?: boolean }
): Promise<{
  client: Client;
  close: () => Promise<void>;
  tools?: Awaited<ReturnType<Client['listTools']>>;
}> {
  const transport = new StreamableHTTPClientTransport(new URL(`${baseUrl}/mcp`), {
    requestInit: { headers: { authorization: `Bearer ${key}` } },
  });
  const client = new Client({ name: 'plat11-001-lane', version: '1.0.0' });
  await client.connect(transport);
  let tools: Awaited<ReturnType<Client['listTools']>> | undefined;
  if (options?.prime) {
    // tools/list FIRST — the SDK client caches output schemas and starts
    // validating structuredContent on every later callTool.
    tools = await client.listTools();
  }
  return {
    client,
    tools,
    close: async () => {
      try {
        await client.close();
      } catch {
        // Already closed.
      }
    },
  };
}

function payloadOf(result: ToolResult | undefined): GetDocumentPayload | null | undefined {
  if (!result) return undefined;
  if (result.structuredContent !== undefined) {
    return result.structuredContent as GetDocumentPayload | null;
  }
  const text = result.content?.[0]?.text;
  if (typeof text !== 'string') return undefined;
  try {
    return JSON.parse(text) as GetDocumentPayload | null;
  } catch {
    return undefined;
  }
}

function md5(value: string): string {
  return createHash('md5').update(value, 'utf8').digest('hex');
}

function imageNodeCount(content: string): number {
  return (content.match(/!\[/g) ?? []).length;
}

describe('PLAT11-001 get_document reading fields over real HTTP', () => {
  let sql: Sql | null = null;
  let gateway: GatewayHandle | null = null;
  let blobRoot = '';
  let priorDangerousOverride: string | undefined;

  beforeAll(async () => {
    if (!PLATFORM_IT) return;
    priorDangerousOverride = process.env.HOLO_DANGEROUS_ALLOW_PROD_DB;
    process.env.HOLO_DANGEROUS_ALLOW_PROD_DB = '1';
    sql = await ensureLaneDatabase();

    // getdoc_default_world — the REAL seed CLI against the lane database only.
    blobRoot = mkdtempSync(join(tmpdir(), 'plat11-001-blobs-'));
    const seed = await execFileAsync('bun', [HOLO_TS, 'seed:e2e', '--reset', '--json'], {
      cwd: REPO_ROOT,
      env: {
        ...process.env,
        DATABASE_URL,
        DATABASE_URL_OWNER: DATABASE_URL,
        HOLO_BLOB_ROOT: blobRoot,
        HOLO_DANGEROUS_ALLOW_PROD_DB: '1',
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
    writeArtifact('green/default-seed.json', {
      task: 'PLAT11-001',
      database: LANE_DB_NAME,
      report,
    });

    // getdoc_null_share_row — the lane's own INSERT into its own database only
    // (no product writer produces a NULL is_public; the column is nullable).
    await sql`
      INSERT INTO documents (id, title, content, status, is_public, share_token, category)
      VALUES (
        ${DOC_NULL_SHARE}::uuid,
        'PLAT11-001 legacy row with no share flag',
        'A legacy body whose share flag was never written.',
        'published',
        NULL,
        'plat11-001-orphan-token',
        'research'
      )
    `;

    const secretsPath = makeSecretsFile();
    gateway = await startGatewayChild({ databaseUrl: DATABASE_URL, secretsPath });
    writeArtifact('green/world.json', {
      task: 'PLAT11-001',
      origin: gateway.baseUrl,
      database: LANE_DB_NAME,
      keys: { web: KEYS.web, mcp: KEYS.mcp },
    });
  }, LANE_TIMEOUT_MS);

  afterAll(async () => {
    if (PLATFORM_IT) {
      if (priorDangerousOverride === undefined) {
        delete process.env.HOLO_DANGEROUS_ALLOW_PROD_DB;
      } else {
        process.env.HOLO_DANGEROUS_ALLOW_PROD_DB = priorDangerousOverride;
      }
    }
    for (const handle of gateways.reverse()) await handle.stop();
    if (blobRoot) rmSync(blobRoot, { recursive: true, force: true });
    for (const directory of temporaryDirectories)
      rmSync(directory, { recursive: true, force: true });
    void sql?.end({ timeout: 5 }).catch(() => undefined);
  });

  itLive('PLAT11-001 AC-1 tools/list advertises no output schema for get_document', async () => {
    if (!gateway) throw new Error('PLAT11-001 live setup was not initialized');
    const session = await connectMcpClient(gateway.baseUrl, KEYS.web, { prime: true });
    try {
      const tools = session.tools?.tools ?? [];
      const getDocumentTool = tools.find((tool) => tool.name === 'get_document');
      const listDocumentsTool = tools.find((tool) => tool.name === 'list_documents');

      writeArtifact('green/tools-list.json', {
        task: 'PLAT11-001',
        origin: gateway.baseUrl,
        toolCount: tools.length,
        names: tools.map((tool) => tool.name),
        getDocumentTool,
        listDocumentsTool,
      });

      expect(tools.length, 'the tools/list answer names at least 40 tools').toBeGreaterThanOrEqual(
        40
      );
      expect(getDocumentTool, 'get_document is listed').toBeDefined();
      expect(listDocumentsTool, 'list_documents is listed').toBeDefined();
      expect(
        'outputSchema' in (getDocumentTool as object),
        'get_document advertises no outputSchema key'
      ).toBe(false);
      expect(
        (getDocumentTool as { inputSchema: { required: string[] } }).inputSchema.required
      ).toEqual(['documentId']);
      expect(
        (getDocumentTool as { inputSchema: { properties: Record<string, { minLength?: number }> } })
          .inputSchema.properties.documentId.minLength
      ).toBe(1);
      expect(
        (
          listDocumentsTool as unknown as {
            outputSchema: { properties: { documents?: unknown } };
          }
        ).outputSchema.properties.documents,
        'list_documents still advertises its outputSchema (the real registry)'
      ).toBeDefined();
    } finally {
      await session.close();
    }
  });

  itLive('PLAT11-001 AC-2 reading fields equal Postgres for documents 12 and 18', async () => {
    if (!gateway || !sql) throw new Error('PLAT11-001 live setup was not initialized');
    const db = sql as Sql;
    const session = await connectMcpClient(gateway.baseUrl, KEYS.web, { prime: true });
    try {
      const ids = [DOC_18, DOC_12] as const;
      const observations: unknown[] = [];
      for (const documentId of ids) {
        const result = (await session.client.callTool({
          name: 'get_document',
          arguments: { documentId },
        })) as ToolResult;
        expect(result.isError ?? false, `get_document ${documentId} must not be an error`).toBe(
          false
        );
        const payload = payloadOf(result);
        expect(payload, `get_document ${documentId} returned a record`).toBeTruthy();
        const row = (
          await db`
              SELECT category, research_type AS "researchType",
                     to_json(published_at) AS "publishedAtJson",
                     to_json(updated_at) AS "updatedAtJson",
                     is_public AS "isPublic", share_token AS "shareToken",
                     md5(content) AS "contentMd5"
              FROM documents WHERE id = ${documentId}::uuid
            `
        )[0] as {
          category: string | null;
          researchType: string | null;
          publishedAtJson: string | null;
          updatedAtJson: string | null;
          isPublic: boolean | null;
          shareToken: string | null;
          contentMd5: string;
        };
        observations.push({ documentId, payload, psql: row });

        // The ten pre-change keys are all still present.
        expect(Object.keys(payload as object)).toEqual(
          expect.arrayContaining([...TEN_EXISTING_KEYS])
        );

        // New fields equal psql.
        expect(payload?.category, `category equals psql for ${documentId}`).toBe(row.category);
        expect(payload?.researchType, `researchType equals psql for ${documentId}`).toBe(
          row.researchType
        );
        if (row.publishedAtJson === null) {
          expect(payload?.publishedAt, `publishedAt is null for ${documentId}`).toBeNull();
        } else {
          expect(payload?.publishedAt).toBe(new Date(row.publishedAtJson).toISOString());
        }
        expect(
          payload?.updatedAt,
          `updatedAt equals psql to_json(updated_at) for ${documentId}`
        ).toBe(row.updatedAtJson === null ? undefined : new Date(row.updatedAtJson).toISOString());
        expect(payload?.shareToken).toBe(row.shareToken);
        expect(payload?.isPublic).toBe(row.isPublic);

        // content is byte-equal to documents.content.
        expect(md5(payload?.content ?? ''), `content md5 equals psql for ${documentId}`).toBe(
          row.contentMd5
        );

        // shareUrl is device-built from THIS row's token.
        const expectedShareUrl =
          payload?.isPublic === true && row.shareToken
            ? `https://docs.holocrnlib.com/d/${row.shareToken}`
            : null;
        expect(payload?.shareUrl, `shareUrl equals the device-built URL for ${documentId}`).toBe(
          expectedShareUrl
        );
        if (payload?.shareUrl != null) {
          expect(payload.shareUrl.startsWith('https://docs.holocrnlib.com/')).toBe(true);
        }
      }

      // Document 18 specifics.
      const doc18 = observations.find(
        (o) => (o as { documentId: string }).documentId === DOC_18
      ) as {
        payload: GetDocumentPayload;
        psql: { category: string | null };
      };
      expect(doc18.payload.category).toBe('research');
      expect(doc18.payload.researchType).toBeNull();
      expect(doc18.payload.publishedAt).toBe('2026-03-12T12:00:00.000Z');
      expect(doc18.payload.shareUrl).toBe('https://docs.holocrnlib.com/d/share-e2e-long');
      expect(doc18.payload.shareToken).toBe('share-e2e-long');
      expect(doc18.payload.title).toBe('Edge Inference Cost Curves');

      // Document 12 specifics — same title, different row.
      const doc12 = observations.find(
        (o) => (o as { documentId: string }).documentId === DOC_12
      ) as {
        payload: GetDocumentPayload;
      };
      expect(doc12.payload.documentId).toBe(DOC_12);
      expect(doc12.payload.title).toBe('Edge Inference Cost Curves');
      expect(doc12.payload.category).toBe('ai-roi');
      expect(doc12.payload.researchType).toBeNull();
      expect(doc12.payload.publishedAt).toBeNull();
      expect(doc12.payload.shareUrl).toBe('https://docs.holocrnlib.com/d/share-e2e-figures');
      expect(doc12.payload.isPublic).toBe(true);
      expect(doc12.payload.category).not.toBe('research');
      expect(doc12.payload.category).not.toBe('');
      writeArtifact('green/ac-2-reading-fields.json', { task: 'PLAT11-001', observations });
    } finally {
      await session.close();
    }
  });

  itLive('PLAT11-001 AC-3 not-found stays a bare null the primed client accepts', async () => {
    if (!gateway) throw new Error('PLAT11-001 live setup was not initialized');
    const session = await connectMcpClient(gateway.baseUrl, KEYS.web, { prime: true });
    try {
      const absent = (await session.client.callTool({
        name: 'get_document',
        arguments: { documentId: DOC_ABSENT },
      })) as ToolResult;
      const malformed = (await session.client.callTool({
        name: 'get_document',
        arguments: { documentId: 'not-a-document-id' },
      })) as ToolResult;
      const control = (await session.client.callTool({
        name: 'get_document',
        arguments: { documentId: DOC_12 },
      })) as ToolResult;

      writeArtifact('green/ac-3-not-found.json', {
        task: 'PLAT11-001',
        absent,
        malformed,
        controlTitle: payloadOf(control)?.title ?? null,
      });

      for (const [label, result] of [
        ['absent uuid', absent],
        ['not-a-document-id', malformed],
      ] as const) {
        expect(result.content, `${label}: content deep-equals the bare null text`).toEqual([
          { type: 'text', text: 'null' },
        ]);
        expect('structuredContent' in result, `${label}: no structuredContent`).toBe(false);
        expect(result.isError ?? false, `${label}: isError falsy`).toBe(false);
      }
      const controlPayload = payloadOf(control);
      expect(controlPayload?.title, 'document 12 control still returns its record').toBe(
        'Edge Inference Cost Curves'
      );
    } finally {
      await session.close();
    }
  });

  itLive('PLAT11-001 AC-4 an unshared document reads in full with shareUrl null', async () => {
    if (!gateway || !sql) throw new Error('PLAT11-001 live setup was not initialized');
    const db = sql as Sql;
    // getdoc_doc7_unshared — the REAL unshare_document tool over the same
    // HTTP gateway under the lane mcp key.
    const unshareSession = await connectMcpClient(gateway.baseUrl, KEYS.mcp, { prime: true });
    let unshareResult: ToolResult;
    try {
      unshareResult = (await unshareSession.client.callTool({
        name: 'unshare_document',
        arguments: { documentId: DOC_7 },
      })) as ToolResult;
    } finally {
      await unshareSession.close();
    }
    expect(unshareResult.isError ?? false, 'unshare_document must succeed').toBe(false);
    const unsharePayload = payloadOf(unshareResult) as {
      documentId?: string;
      isPublic?: boolean;
    } | null;
    expect(unsharePayload).toEqual({ documentId: DOC_7, isPublic: false });

    // psql confirms the share state flipped and the body is untouched.
    const row = (
      await db`
          SELECT is_public AS "isPublic", share_token AS "shareToken",
                 md5(content) AS "contentMd5",
                 regexp_count(content, ${'!\\['}) AS "imageNodes",
                 (SELECT count(*)::int FROM document_assets WHERE document_id = ${DOC_7}) AS "assetRows"
          FROM documents WHERE id = ${DOC_7}::uuid
        `
    )[0] as {
      isPublic: boolean | null;
      shareToken: string | null;
      contentMd5: string;
      imageNodes: number;
      assetRows: number;
    };
    expect(row.isPublic).toBe(false);
    expect(row.shareToken).toBeNull();
    expect(row.assetRows, 'document 7 keeps its 3 document_assets rows').toBe(3);

    // The read through the primed web-key client is never share-gated.
    const session = await connectMcpClient(gateway.baseUrl, KEYS.web, { prime: true });
    try {
      const result = (await session.client.callTool({
        name: 'get_document',
        arguments: { documentId: DOC_7 },
      })) as ToolResult;
      expect(result.isError ?? false).toBe(false);
      const payload = payloadOf(result);
      expect(payload, 'document 7 still returns a record (not share-gated)').toBeTruthy();
      expect(payload?.title).toBe('E2E Document 7 (academic)');
      expect(md5(payload?.content ?? '')).toBe(row.contentMd5);
      expect(imageNodeCount(payload?.content ?? ''), 'payload holds the 3 image nodes').toBe(
        row.imageNodes
      );
      expect(row.imageNodes).toBe(3);
      expect(payload?.isPublic).toBe(false);
      expect(payload?.shareToken).toBeNull();
      expect(payload?.shareUrl).toBeNull();
      writeArtifact('green/ac-4-unshared.json', {
        task: 'PLAT11-001',
        unshare: unshareResult,
        payload,
        psql: row,
      });
    } finally {
      await session.close();
    }
  });

  itLive('PLAT11-001 AC-5 a NULL is_public row reads isPublic false', async () => {
    if (!gateway) throw new Error('PLAT11-001 live setup was not initialized');
    const session = await connectMcpClient(gateway.baseUrl, KEYS.web, { prime: true });
    try {
      const result = (await session.client.callTool({
        name: 'get_document',
        arguments: { documentId: DOC_NULL_SHARE },
      })) as ToolResult;
      expect(result.isError ?? false).toBe(false);
      const payload = payloadOf(result);
      writeArtifact('green/ac-5-null-share.json', { task: 'PLAT11-001', payload });
      expect(payload?.title).toBe('PLAT11-001 legacy row with no share flag');
      expect(payload?.isPublic, 'isPublic is the boolean false (COALESCE)').toBe(false);
      expect(typeof payload?.isPublic, 'typeof isPublic is boolean').toBe('boolean');
      expect(payload?.shareToken).toBe('plat11-001-orphan-token');
      expect(payload?.shareUrl, 'a not-public row gets no share URL').toBeNull();
    } finally {
      await session.close();
    }
  });

  itLive('PLAT11-001 AC-6 the soak fence accepts the changed answer', async () => {
    if (!gateway || !sql) throw new Error('PLAT11-001 live setup was not initialized');
    const session = await connectMcpClient(gateway.baseUrl, KEYS.web, { prime: true });
    let result: ToolResult;
    try {
      result = (await session.client.callTool({
        name: 'get_document',
        arguments: { documentId: DOC_18 },
      })) as ToolResult;
    } finally {
      await session.close();
    }
    expect(result.isError ?? false).toBe(false);
    const payload = result.structuredContent;
    const raw = result.content?.[0]?.text ?? '';

    const seeds: VerifyToolSeeds = {
      documentId: DOC_18,
      subscriptionId: '',
      researchSessionId: '',
      improvementId: '',
      assimilationSessionId: '',
      toolId: '',
      shopSessionId: '',
      profileId: '',
      runId: 'plat11-001-lane',
    };
    const oracleResult = await selectPostgresOracleForTool('get_document', seeds, {
      databaseUrl: DATABASE_URL,
    });
    expect(oracleResult.ok, 'selectPostgresOracleForTool read the row').toBe(true);
    const oracle = oracleResult.ok ? oracleResult.oracle : null;
    const verdict = evaluateReadToolSuccess(
      'get_document',
      {
        status: 200,
        isError: false,
        payload,
        rawByteLength: Buffer.byteLength(raw, 'utf8'),
        raw,
      },
      { oracle, seeds, oracleOk: oracleResult.ok }
    );
    writeArtifact('green/ac-6-soak-verdict.json', {
      task: 'PLAT11-001',
      oracle,
      verdict,
      payload,
    });
    expect(oracle, 'the oracle row is present').toEqual(
      expect.objectContaining({ title: 'Edge Inference Cost Curves' })
    );
    expect(verdict).toEqual({
      ok: true,
      schema_valid: true,
      postgres_backed: true,
      correspondence_matched: true,
    });
  });
});
