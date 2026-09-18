/**
 * PLAT11-002 — GET /api/documents/:documentId/assets/:fileObjectId on the
 * device, authorized by the document_assets join (never share_token or
 * is_public), to the web scope only.
 *
 * Real services only (no mocks of Hono, the DB, or the BlobStore):
 *   - the lane creates its OWN database holocron_test_s11_assets on the
 *     sprint's private Postgres 18 cluster at 127.0.0.1:55411 (SPRINT.md gate
 *     step 2's cluster, /tmp/holocron-s11-pg) and refuses any other database
 *     before it writes a single row;
 *   - the world is seeded by the real seed CLI (holo.ts seed:e2e --reset);
 *   - the app under test is createHonoApp served by a spawned `bun -e`
 *     Bun.serve child (sprint33-mcp-01 pattern) with lane keys;
 *   - doc7_unshared is produced through the REAL unshare_document executor;
 *   - every request is a real fetch over loopback HTTP.
 *
 * Run (worktree root):
 *   env PLATFORM_IT=1 HOLO_DANGEROUS_ALLOW_PROD_DB=1 \
 *     DATABASE_URL=postgres://127.0.0.1:55411/holocron_test_s11_assets \
 *     HOLO_BLOB_ROOT=/tmp/holocron-s11-blobs \
 *     ./node_modules/.bin/vitest run --project integration \
 *     packages/platform/tests/integration/sprint-11/document-asset-route.test.ts
 */

import { type ChildProcess, execFile, spawn, spawnSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createConnection, createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { promisify } from 'node:util';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { createSql, type Sql } from '../../../src/db/client.ts';
import { applyMigrations } from '../../../src/db/migrate.ts';
import { executePostgresMcpTool } from '../../../src/mcp/executor.ts';

const execFileAsync = promisify(execFile);

const PLATFORM_IT = process.env.PLATFORM_IT === '1';
const DATABASE_URL = process.env.DATABASE_URL?.trim() ?? '';

// ─── the lane's fixed universe ───────────────────────────────────────────────

const LANE_HOST = '127.0.0.1';
const LANE_PORT = 55411;
const LANE_DB_NAME = 'holocron_test_s11_assets';
const LANE_DATABASE_URL = `postgres://${LANE_HOST}:${LANE_PORT}/${LANE_DB_NAME}`;
const BLOB_ROOT = '/tmp/holocron-s11-blobs'; // SPRINT.md step 12's lane blob root

/** The sprint's private Postgres 18 cluster (SPRINT.md gate step 2). */
const PG18 = process.env.PG18 ?? '/opt/homebrew/opt/postgresql@18/bin';
const S11PG = '/tmp/holocron-s11-pg';
const BOOTSTRAP_LOCK = '/tmp/holocron-s11-pg.bootstrap.lock';

const HERE = import.meta.dirname;
const REPO_ROOT = resolve(HERE, '../../../../..');
const EVIDENCE_DIR = join(REPO_ROOT, '.tmp/PLAT11-002');
const HOLO_TS = resolve(HERE, '../../../src/cli/holo.ts');

const LANE_TIMEOUT_MS = 300_000;
const TEST_TIMEOUT_MS = 180_000;

const DOC12 = '00000000-0000-4000-8000-b0000000000c'; // share-e2e-figures
const DOC7 = '00000000-0000-4000-8000-b00000000007'; // share-e2e-legacy
const DOC11 = '00000000-0000-4000-8000-b0000000000b'; // share-e2e-plain, 0 assets
const UNKNOWN_DOC = '00000000-0000-4000-8000-0000000000ff';
const CHART = '00000000-0000-77cf-a990-297acca9f8ce'; // e2e-chart-2400x1600.png
const FIGA = '00000000-0000-78ef-ac20-a38380222349'; // e2e-figure-a-1200x800.png
const FIGB = '00000000-0000-737e-9d49-1dffb4c2ef28'; // e2e-figure-b-1200x800.png
const CHART_SHA = '305df7e093667c195c2fded8845d3464690ce886829ab6f02946c4ba2f55bbc6';
const FIGA_SHA = '2f0e7d034a5d6f1b76c8c300d4c5149d1e1b86494e67a3c7d76b4c1b854c6dfa';
const FIGB_SHA = 'ae4b4abb62ac2aa7908db935b40fef9ba3d0915cc6f4f9afca66dbfce2f9da47';
const NOT_FOUND_BODY = { error: 'not_found', message: 'document asset not found' };

/** Lane keys: four distinct per-run values; never printed, never in evidence. */
const KEYS = {
  rn: `plat11-002-rn-${randomUUID()}`,
  mcp: `plat11-002-mcp-${randomUUID()}`,
  control: `plat11-002-control-${randomUUID()}`,
  web: `plat11-002-web-${randomUUID()}`,
};

const itLive = (name: string, fn: () => Promise<unknown>, timeout = TEST_TIMEOUT_MS) => {
  if (PLATFORM_IT) it(name, fn, timeout);
  else it.skip(name, fn);
};

// ─── helpers ─────────────────────────────────────────────────────────────────

function writeEvidence(name: string, data: unknown): void {
  const target = join(EVIDENCE_DIR, name);
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, `${JSON.stringify(data, null, 2)}\n`);
}

function sha256(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex');
}

function assetUrl(base: string, documentId: string, fileObjectId: string): string {
  return `${base}/api/documents/${documentId}/assets/${fileObjectId}`;
}

function bearer(key: string): Record<string, string> {
  return { authorization: `Bearer ${key}` };
}

/** The lane writes only to its own throwaway database on the private cluster. */
function assertLaneDatabase(): void {
  const parsed = (() => {
    try {
      return new URL(DATABASE_URL);
    } catch {
      return null;
    }
  })();
  const name = parsed ? parsed.pathname.replace(/^\//, '') : '';
  const host = parsed?.hostname ?? '';
  const port = parsed?.port ?? '';
  if (host !== LANE_HOST || port !== String(LANE_PORT) || name !== LANE_DB_NAME) {
    throw new Error(
      `PLAT11-002 lane refuses database '${name || '(unset DATABASE_URL)'}' at ${host}:${port} — this lane writes only to ${LANE_DATABASE_URL} (never holocron_nonprod, never the shared 5432 cluster)`
    );
  }
}

function portOpen(port: number, host = LANE_HOST, timeoutMs = 750): Promise<boolean> {
  return new Promise((resolveOpen) => {
    const socket = createConnection({ host, port });
    const done = (open: boolean) => {
      socket.destroy();
      resolveOpen(open);
    };
    socket.setTimeout(timeoutMs, () => done(false));
    socket.once('connect', () => done(true));
    socket.once('error', () => done(false));
  });
}

function runPg(tool: string, args: string[]): void {
  const binary = join(PG18, tool);
  const result = spawnSync(binary, args, { encoding: 'utf8' });
  if (result.status !== 0) {
    throw new Error(
      `${tool} ${args.join(' ')} failed (${result.status}): ${result.stderr || result.error}`
    );
  }
}

/**
 * Bring up the sprint's private Postgres 18 cluster if it is not already
 * listening — exactly SPRINT.md gate step 2's commands (initdb -U $USER -A
 * trust at /tmp/holocron-s11-pg, pg_ctl start -p 55411). Idempotent; a
 * mkdir lock keeps parallel sprint-11 lanes from racing the bootstrap.
 */
async function ensurePrivateCluster(): Promise<void> {
  if (await portOpen(LANE_PORT)) return;

  let holdLock = false;
  try {
    mkdirSync(BOOTSTRAP_LOCK);
    holdLock = true;
  } catch {
    holdLock = false;
  }
  if (holdLock) {
    try {
      mkdirSync(S11PG, { recursive: true });
      const data = join(S11PG, 'data');
      if (!existsSync(data)) {
        runPg('initdb', ['-D', data, '-U', process.env.USER ?? 'postgres', '-A', 'trust']);
      }
      const status = spawnSync(join(PG18, 'pg_ctl'), ['-D', data, 'status'], { encoding: 'utf8' });
      if (status.status !== 0) {
        runPg('pg_ctl', [
          '-D',
          data,
          '-o',
          `-p ${LANE_PORT} -k ${S11PG}`,
          '-l',
          join(S11PG, 'pg.log'),
          '-w',
          'start',
        ]);
      }
    } finally {
      rmSync(BOOTSTRAP_LOCK, { recursive: true, force: true });
    }
  }

  const deadline = Date.now() + 60_000;
  while (Date.now() < deadline) {
    if (await portOpen(LANE_PORT)) return;
    await new Promise((resolveWait) => setTimeout(resolveWait, 250));
  }
  throw new Error(
    'PLAT11-002: the private Postgres 18 cluster at 127.0.0.1:55411 did not come up (SPRINT.md gate step 2)'
  );
}

async function ensureLaneDatabase(): Promise<Sql> {
  assertLaneDatabase();
  await ensurePrivateCluster();
  const admin = createSql(`postgres://${LANE_HOST}:${LANE_PORT}/postgres`, { max: 1 });
  try {
    const existing = await admin`SELECT 1 FROM pg_database WHERE datname = ${LANE_DB_NAME}`;
    if (existing.length === 0) {
      await admin.unsafe(`CREATE DATABASE ${LANE_DB_NAME}`);
    }
  } finally {
    await admin.end({ timeout: 5 }).catch(() => undefined);
  }
  const migrated = await applyMigrations({ databaseUrl: LANE_DATABASE_URL });
  if (!migrated.ok) {
    throw new Error(`PLAT11-002 migrations failed: ${JSON.stringify(migrated)}`);
  }
  return createSql(LANE_DATABASE_URL);
}

function freePort(): Promise<number> {
  return new Promise((resolvePort, reject) => {
    const server = createServer();
    server.unref();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      if (!address || typeof address === 'string') {
        server.close();
        reject(new Error('failed to bind an ephemeral app port'));
        return;
      }
      const port = address.port;
      server.close((error) => (error ? reject(error) : resolvePort(port)));
    });
  });
}

type AppHandle = { baseUrl: string; stop: () => Promise<void> };

const runningApps: AppHandle[] = [];

/** createHonoApp in a spawned `bun -e` Bun.serve child (sprint33-mcp-01 pattern). */
async function spawnApp(options: {
  blobRoot: string;
  extraEnv?: Record<string, string>;
}): Promise<AppHandle> {
  const port = await freePort();
  const honoPath = resolve(REPO_ROOT, 'packages/platform/src/http/hono-app.ts');
  const script = `
import { createHonoApp } from ${JSON.stringify(honoPath)};
const app = createHonoApp({
  keys: {
    rn: ${JSON.stringify(KEYS.rn)},
    mcp: ${JSON.stringify(KEYS.mcp)},
    control: ${JSON.stringify(KEYS.control)},
    web: ${JSON.stringify(KEYS.web)},
  },
});
const server = Bun.serve({ port: ${port}, hostname: '127.0.0.1', fetch: app.fetch });
console.error('plat11-002-app-ready ' + server.port);
`;
  const child: ChildProcess = spawn('bun', ['-e', script], {
    cwd: REPO_ROOT,
    env: {
      ...process.env,
      DATABASE_URL: LANE_DATABASE_URL,
      HOLO_HARNESS: '1',
      HOLO_DANGEROUS_ALLOW_PROD_DB: '1',
      HOLO_BLOB_ROOT: options.blobRoot,
      ...options.extraEnv,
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
    if (stdout.includes('plat11-002-app-ready') || stderr.includes('plat11-002-app-ready')) {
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
      // still booting
    }
    await new Promise((resolveWait) => setTimeout(resolveWait, 100));
  }
  if (!ready) {
    child.kill('SIGKILL');
    throw new Error(`PLAT11-002 app failed to start\nstdout=${stdout}\nstderr=${stderr}`);
  }

  let exited = false;
  child.once('exit', () => {
    exited = true;
  });
  const handle: AppHandle = {
    baseUrl,
    stop: async () => {
      if (exited) return;
      child.kill('SIGTERM');
      await new Promise<void>((resolveStop) => {
        const stopDeadline = setTimeout(() => {
          if (!exited) {
            child.kill('SIGKILL');
            exited = true;
          }
          resolveStop();
        }, 1_000);
        child.once('exit', () => {
          clearTimeout(stopDeadline);
          resolveStop();
        });
      });
    },
  };
  runningApps.push(handle);
  return handle;
}

async function fetchAsset(
  base: string,
  documentId: string,
  fileObjectId: string,
  key: string
): Promise<{ status: number; bytes: Uint8Array; headers: Headers; sha: string }> {
  const response = await fetch(assetUrl(base, documentId, fileObjectId), {
    headers: bearer(key),
  });
  const bytes = new Uint8Array(await response.arrayBuffer());
  return { status: response.status, bytes, headers: response.headers, sha: sha256(bytes) };
}

type AssetRow = {
  document_id: string;
  id: string;
  byte_size: number | string;
  content_hash: string;
};

async function liveAssetRows(db: Sql): Promise<AssetRow[]> {
  return db<AssetRow[]>`
    SELECT a.document_id, f.id::text AS id, f.byte_size, f.content_hash
    FROM document_assets a
    JOIN file_objects f ON f.id::text = a.file_object_id
    ORDER BY a.document_id, f.id
  `;
}

// ─── the lane ────────────────────────────────────────────────────────────────

let db: Sql | null = null;
let app: AppHandle | null = null; // default_world_assets (seeded blob root)
let emptyBlobApp: AppHandle | null = null; // empty_blob_root fixture
let armedApp: AppHandle | null = null; // armed_request_log fixture
let armedLogPath = '';
let emptyBlobRoot = '';
let priorDangerousOverride: string | undefined;

beforeAll(async () => {
  if (!PLATFORM_IT) return;
  priorDangerousOverride = process.env.HOLO_DANGEROUS_ALLOW_PROD_DB;
  process.env.HOLO_DANGEROUS_ALLOW_PROD_DB = '1';

  db = await ensureLaneDatabase();

  // default_world_assets: the real seed CLI, lane blob root.
  mkdirSync(BLOB_ROOT, { recursive: true });
  const seed = await execFileAsync('bun', [HOLO_TS, 'seed:e2e', '--reset', '--json'], {
    cwd: REPO_ROOT,
    env: {
      ...process.env,
      DATABASE_URL: LANE_DATABASE_URL,
      DATABASE_URL_OWNER: LANE_DATABASE_URL,
      HOLO_BLOB_ROOT: BLOB_ROOT,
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
  writeEvidence('seed.json', { task: 'PLAT11-002', report });

  app = await spawnApp({ blobRoot: BLOB_ROOT });

  // empty_blob_root: same database, bytes absent on disk.
  emptyBlobRoot = mkdtempSync(join(tmpdir(), 'plat11-002-empty-blobs-'));
  emptyBlobApp = await spawnApp({ blobRoot: emptyBlobRoot });

  // armed_request_log: log gated ON to a fresh lane temp file (0 lines now).
  const armedDir = mkdtempSync(join(tmpdir(), 'plat11-002-armed-'));
  armedLogPath = join(armedDir, 'origin-request-log.jsonl');
  armedApp = await spawnApp({
    blobRoot: BLOB_ROOT,
    extraEnv: { HOLO_ORIGIN_REQUEST_LOG: '1', HOLO_ORIGIN_REQUEST_LOG_PATH: armedLogPath },
  });
}, LANE_TIMEOUT_MS);

afterAll(async () => {
  for (const handle of [...runningApps].reverse()) await handle.stop();
  if (PLATFORM_IT) {
    if (priorDangerousOverride === undefined) {
      delete process.env.HOLO_DANGEROUS_ALLOW_PROD_DB;
    } else {
      process.env.HOLO_DANGEROUS_ALLOW_PROD_DB = priorDangerousOverride;
    }
    if (emptyBlobRoot) rmSync(emptyBlobRoot, { recursive: true, force: true });
  }
  void db?.end({ timeout: 5 }).catch(() => undefined);
});

itLive(
  'PLAT11-002 AC-1: the web key reads every attached figure of documents 12 and 7 with Postgres-equal bytes',
  async () => {
    if (!db || !app) throw new Error('PLAT11-002 live setup was not initialized');
    const rows = await liveAssetRows(db);
    expect(rows, 'documents 12 and 7 attach exactly 6 assets').toHaveLength(6);

    const evidence: Array<Record<string, unknown>> = [];
    for (const row of rows) {
      const result = await fetchAsset(app.baseUrl, row.document_id, row.id, KEYS.web);
      const cacheControl = result.headers.get('cache-control') ?? '';
      evidence.push({
        documentId: row.document_id,
        fileObjectId: row.id,
        status: result.status,
        contentType: result.headers.get('content-type'),
        contentLength: result.headers.get('content-length'),
        cacheControl,
        sha256: result.sha,
        byteSize: Number(row.byte_size),
      });
      expect(result.status, `web key must not be 403-forbidden on ${row.document_id}`).toBe(200);
      expect(result.headers.get('content-type')).toBe('image/png');
      expect(result.headers.get('content-length')).toBe(String(row.byte_size));
      expect(cacheControl).toBe('no-store');
      expect(cacheControl).not.toMatch(/public|max-age/);
      expect(result.bytes.length).toBe(Number(row.byte_size));
      expect(result.bytes.length).toBeGreaterThan(0);
      expect(result.sha, 'body sha256 equals file_objects.content_hash').toBe(row.content_hash);
    }
    expect(evidence.filter((e) => e.status === 200)).toHaveLength(6);

    const pinned: Array<[string, string, string, string]> = [
      [DOC12, CHART, CHART_SHA, '69344'],
      [DOC7, CHART, CHART_SHA, '69344'],
      [DOC12, FIGA, FIGA_SHA, '73622'],
      [DOC7, FIGA, FIGA_SHA, '73622'],
      [DOC12, FIGB, FIGB_SHA, '16474'],
      [DOC7, FIGB, FIGB_SHA, '16474'],
    ];
    for (const [documentId, fileObjectId, expectedSha, expectedLength] of pinned) {
      const hit = evidence.find(
        (e) => e.documentId === documentId && e.fileObjectId === fileObjectId
      );
      expect(hit, `${documentId}/${fileObjectId} was fetched`).toBeDefined();
      expect(hit?.sha256).toBe(expectedSha);
      expect(hit?.contentLength).toBe(expectedLength);
    }
    writeEvidence('ac-1.json', { task: 'PLAT11-002', rows, evidence });
  }
);

itLive(
  'PLAT11-002 AC-2: authorization is the document_assets join, never the share state',
  async () => {
    if (!db || !app || !emptyBlobApp) {
      throw new Error('PLAT11-002 live setup was not initialized');
    }

    // doc7_unshared: through the REAL unshare_document executor.
    const unshared = (await executePostgresMcpTool(
      'unshare_document',
      { documentId: DOC7 },
      { databaseUrl: LANE_DATABASE_URL }
    )) as { documentId?: string; isPublic?: boolean };
    expect(unshared).toMatchObject({ documentId: DOC7, isPublic: false });
    const doc7Row = await db<{ is_public: boolean; share_token: string | null }[]>`
    SELECT is_public, share_token FROM documents WHERE id = ${DOC7}::uuid
  `;
    expect(doc7Row[0]?.is_public).toBe(false);
    expect(doc7Row[0]?.share_token).toBeNull();
    const stillAttached = await db<{ count: number }[]>`
    SELECT count(*)::int AS count FROM document_assets WHERE document_id = ${DOC7}
  `;
    expect(stillAttached[0]?.count).toBe(3);

    const rows = await liveAssetRows(db);
    const doc7Evidence: Array<Record<string, unknown>> = [];
    for (const row of rows.filter((r) => r.document_id === DOC7)) {
      const result = await fetchAsset(app.baseUrl, DOC7, row.id, KEYS.web);
      doc7Evidence.push({ fileObjectId: row.id, status: result.status, sha256: result.sha });
      expect(result.status, 'document 7 figures still answer 200 once unshared').toBe(200);
      expect(result.bytes.length).toBeGreaterThan(0);
      expect(result.sha).toBe(row.content_hash);
    }
    expect(doc7Evidence).toHaveLength(3);
    expect(
      doc7Evidence.find((e) => e.fileObjectId === CHART)?.sha256,
      'the chart under document 7 still hashes to the committed fixture bytes'
    ).toBe(CHART_SHA);

    // The stranger's path is closed: the public route answers 404 with no key.
    const publicRoute = await fetch(`${app.baseUrl}/article/share-e2e-legacy/assets/${CHART}`);
    expect(publicRoute.status).toBe(404);

    // Unattached + unknown documents: 404 with the not-found JSON, never 500.
    for (const documentId of [DOC11, UNKNOWN_DOC]) {
      const response = await fetch(assetUrl(app.baseUrl, documentId, CHART), {
        headers: bearer(KEYS.web),
      });
      expect(response.status).toBe(404);
      expect(await response.json()).toEqual(NOT_FOUND_BODY);
    }

    // Missing blob (empty_blob_root): 404 with the same body while rows remain.
    const missingBlob = await fetch(assetUrl(emptyBlobApp.baseUrl, DOC12, CHART), {
      headers: bearer(KEYS.web),
    });
    expect(missingBlob.status).toBe(404);
    expect(await missingBlob.json()).toEqual(NOT_FOUND_BODY);
    const assetsAfter = await db<{ count: number }[]>`
    SELECT count(*)::int AS count FROM document_assets
  `;
    expect(assetsAfter[0]?.count).toBe(6);

    writeEvidence('ac-2.json', {
      task: 'PLAT11-002',
      unshared,
      doc7Evidence,
      publicRouteStatus: publicRoute.status,
      missingBlobStatus: missingBlob.status,
      documentAssetsCount: assetsAfter[0]?.count,
    });
  }
);

itLive(
  'PLAT11-002 AC-3: exactly one new web path; every other key and path keeps its answer',
  async () => {
    if (!app) throw new Error('PLAT11-002 live setup was not initialized');
    const url = assetUrl(app.baseUrl, DOC12, CHART);

    const unkeyed = await fetch(url);
    expect(unkeyed.status, 'an unkeyed request is 401, never served').toBe(401);
    const unkeyedBody = (await unkeyed.json()) as { error?: string };
    expect(unkeyedBody.error).toBe('unauthorized');

    const mcp = await fetch(url, { headers: bearer(KEYS.mcp) });
    expect(mcp.status).toBe(403);
    const control = await fetch(url, { headers: bearer(KEYS.control) });
    expect(control.status).toBe(403);

    // rn keeps its /api/* reach: the route answers it too.
    const rn = await fetch(url, { headers: bearer(KEYS.rn) });
    expect(rn.status).toBe(200);
    const rnBody = new Uint8Array(await rn.arrayBuffer());
    expect(sha256(rnBody)).toBe(CHART_SHA);

    const web = await fetch(url, { headers: bearer(KEYS.web) });
    expect(web.status).toBe(200);

    // The web key stays barred from every neighbour.
    const neighbours: Array<[string, string, number]> = [
      ['/api/documents/<id>', `${app.baseUrl}/api/documents/${DOC12}`, 403],
      ['/blobs/<sha>', `${app.baseUrl}/blobs/${CHART_SHA}`, 403],
      ['/api/documents/not-a-uuid/assets/<chart>', assetUrl(app.baseUrl, 'not-a-uuid', CHART), 403],
      [
        '36-character non-UUID id',
        assetUrl(app.baseUrl, '000000000000000000000000000000000000', CHART),
        404,
      ],
    ];
    const neighbourEvidence: Array<Record<string, unknown>> = [];
    for (const [label, target, expected] of neighbours) {
      const response = await fetch(target, { headers: bearer(KEYS.web) });
      neighbourEvidence.push({ label, status: response.status, expected });
      expect(response.status, label).toBe(expected);
      if (expected === 404) {
        const body = (await response.json()) as { error?: string };
        expect(body.error).toBe('not_found');
      }
    }

    // The web key still initializes the MCP gateway.
    const initialize = await fetch(`${app.baseUrl}/mcp`, {
      method: 'POST',
      headers: {
        ...bearer(KEYS.web),
        'content-type': 'application/json',
        accept: 'application/json, text/event-stream',
      },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'initialize',
        params: {
          protocolVersion: '2025-03-26',
          capabilities: {},
          clientInfo: { name: 'plat11-002-web', version: '1' },
        },
      }),
    });
    expect(initialize.status).toBe(200);

    writeEvidence('ac-3.json', {
      task: 'PLAT11-002',
      unkeyed: unkeyed.status,
      mcp: mcp.status,
      control: control.status,
      rn: { status: rn.status, sha256: sha256(rnBody) },
      web: web.status,
      neighbourEvidence,
      mcpInitialize: initialize.status,
    });
  }
);

itLive('PLAT11-002 AC-4: the private route never writes the origin request log', async () => {
  if (!db || !armedApp) throw new Error('PLAT11-002 live setup was not initialized');

  // Control: one public asset request, no key (the log must be armed — this
  // line is what proves a 0-line result afterwards is meaningful).
  const control = await fetch(`${armedApp.baseUrl}/article/share-e2e-figures/assets/${CHART}`);
  expect(control.status).toBe(200);

  const rows = await liveAssetRows(db);
  expect(rows).toHaveLength(6);
  const statuses: number[] = [];
  for (const row of rows) {
    const response = await fetch(assetUrl(armedApp.baseUrl, row.document_id, row.id), {
      headers: bearer(KEYS.web),
    });
    statuses.push(response.status);
    expect(response.status).toBe(200);
  }
  expect(statuses.filter((status) => status === 200)).toHaveLength(6);

  const raw = existsSync(armedLogPath) ? readFileSync(armedLogPath, 'utf8') : '';
  const lines = raw.split('\n').filter((line) => line.trim() !== '');
  expect(lines, 'exactly 1 log line (the public control request)').toHaveLength(1);
  const entry = JSON.parse(lines[0] ?? '{}') as { kind?: string; path?: string };
  expect(entry.kind).toBe('asset');
  expect(entry.path).toBe(`/article/share-e2e-figures/assets/${CHART}`);
  expect(
    lines.filter((line) => line.includes('/api/documents/')),
    'zero private-route log lines'
  ).toHaveLength(0);

  writeEvidence('ac-4.json', {
    task: 'PLAT11-002',
    controlStatus: control.status,
    privateRouteStatuses: statuses,
    logLines: lines.length,
    entry,
  });
});
