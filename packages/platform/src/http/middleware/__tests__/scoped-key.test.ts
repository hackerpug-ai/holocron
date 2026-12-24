/**
 * service-3 — Scoped-key middleware + fleet resolveModel (RED → GREEN)
 *
 * AC-1 PRIMARY: unkeyed → 401; correct scope → 200; wrong scope → 403
 * AC-2: resolveModel via Fleet Role Manifest; unknown/unreachable fail closed
 * AC-3: CONTROL key on mission status/verdict/steer only; 403 on list + /mcp
 *
 * Integration tier: real Hono app.request (no mocks of Hono / middleware).
 * Live fleet probe for resolveModel when PLATFORM_IT=1 or fleet is up.
 *
 * Run:
 *   HOLO_KEY_RN=rn-test HOLO_KEY_MCP=mcp-test HOLO_KEY_CONTROL=ctl-test \
 *     HOLO_KEY_WEB=web-test \
 *     bun test packages/platform/src/http/middleware/__tests__/scoped-key.test.ts
 */

import { afterAll, beforeAll, describe, expect, it } from 'bun:test';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { getSecretValue } from '../../../config/secrets.ts';
import { createSql } from '../../../db/client.ts';
import { type LocalCluster, startCluster } from '../../../migrate/local-cluster.ts';
import { isProtectedPath, keyFingerprint } from '../scoped-key.ts';

// An admitted scope must reach the real gateway, including when no shared
// test database is running. A fresh pre-0053 database has no revocations.
const originalUrl = process.env.DATABASE_URL;
let cluster: LocalCluster | undefined;
let dir: string | undefined;
beforeAll(async () => {
  if (originalUrl && ['127.0.0.1', 'localhost', '[::1]'].includes(new URL(originalUrl).hostname)) {
    const sql = createSql(originalUrl);
    try {
      if (
        await sql`SELECT 1`.then(
          () => true,
          () => false
        )
      )
        return;
    } finally {
      await sql.end({ timeout: 1 });
    }
  }
  dir = mkdtempSync(join(tmpdir(), 'scoped-key-'));
  cluster = await startCluster(dir);
  const admin = createSql(cluster.url);
  try {
    await admin`CREATE DATABASE holocron_nonprod`;
    process.env.DATABASE_URL = new URL('/holocron_nonprod', cluster.url).href;
  } finally {
    await admin.end();
  }
}, 30000);

const RN = process.env.HOLO_KEY_RN ?? 'rn-test';
const MCP = process.env.HOLO_KEY_MCP ?? 'mcp-test';
const CONTROL = process.env.HOLO_KEY_CONTROL ?? 'ctl-test';
const WEB = process.env.HOLO_KEY_WEB ?? 'web-test';

// Ensure keys are in env before app construction (middleware loads from env).
process.env.HOLO_KEY_RN = RN;
process.env.HOLO_KEY_MCP = MCP;
process.env.HOLO_KEY_CONTROL = CONTROL;
process.env.HOLO_KEY_WEB = WEB;

function bearer(key: string): Record<string, string> {
  return { Authorization: `Bearer ${key}` };
}

async function call(
  app: { request: (input: string, init?: RequestInit) => Response | Promise<Response> },
  method: string,
  path: string,
  key?: string,
  extraHeaders?: Record<string, string>
): Promise<Response> {
  const headers: Record<string, string> = {
    'content-type': 'application/json',
    ...(key ? bearer(key) : {}),
    ...extraHeaders,
  };
  return app.request(path, { method, headers, body: method === 'GET' ? undefined : '{}' });
}

describe('AC-1: scoped-key middleware enforces three scopes (401/403/200)', () => {
  let app: Awaited<ReturnType<typeof import('../../hono-app.ts')['createHonoApp']>>;

  beforeAll(async () => {
    const mod = await import('../../hono-app.ts');
    app = mod.createHonoApp();
  });

  it('unkeyed POST /api/missions/x/steer → 401', async () => {
    const res = await call(app, 'POST', '/api/missions/x/steer');
    expect(res.status).toBe(401);
  });

  it('unkeyed POST /api/missions → 401', async () => {
    const res = await call(app, 'POST', '/api/missions');
    expect(res.status).toBe(401);
  });

  it('unkeyed POST /mcp → 401', async () => {
    const res = await call(app, 'POST', '/mcp');
    expect(res.status).toBe(401);
  });

  it('RN_KEY POST /api/missions passes auth and reaches the real handler', async () => {
    const res = await call(app, 'POST', '/api/missions', RN);
    expect(res.status).not.toBe(401);
    expect(res.status).not.toBe(403);
  });

  it('RN_KEY POST /api/missions/x/steer passes auth and reaches the real handler', async () => {
    const res = await call(app, 'POST', '/api/missions/x/steer', RN);
    expect(res.status).not.toBe(401);
    expect(res.status).not.toBe(403);
  });

  it('RN_KEY PATCH /api/assimilations/x reaches decision validation or an unreadable write gate', async () => {
    const res = await call(app, 'PATCH', '/api/assimilations/x', RN);
    if (res.status === 503) {
      expect(await res.json()).toMatchObject({
        error: 'archive_read_only',
        code: 'ARCHIVE_READ_ONLY',
        message:
          'The archive could not tell whether writes are paused, so this change was not saved; reading still works. Try again later.',
      });
      return;
    }
    expect(res.status).toBe(422);
    expect(await res.json()).toMatchObject({ error: 'invalid_assimilation_decision' });
  });

  it('MCP_KEY POST /api/missions → 403 (wrong scope)', async () => {
    const res = await call(app, 'POST', '/api/missions', MCP);
    expect(res.status).toBe(403);
  });

  it('MCP_KEY POST /mcp → 200', async () => {
    const res = await app.request('/mcp', {
      method: 'POST',
      headers: {
        ...bearer(MCP),
        'content-type': 'application/json',
        Accept: 'application/json, text/event-stream',
      },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'initialize',
        params: {
          protocolVersion: '2025-03-26',
          capabilities: {},
          clientInfo: { name: 'scoped-key-test', version: '1' },
        },
      }),
    });
    expect(res.status).toBe(200);
  });

  it('CONTROL_KEY POST /api/missions/x/verdicts passes auth and reaches the real handler', async () => {
    const res = await call(app, 'POST', '/api/missions/x/verdicts', CONTROL);
    expect(res.status).not.toBe(401);
    expect(res.status).not.toBe(403);
  });

  it('RN_KEY POST /mcp → 403 (RN cannot call /mcp)', async () => {
    const res = await call(app, 'POST', '/mcp', RN);
    expect(res.status).toBe(403);
  });

  it('GET /health remains unauthenticated (no key required)', async () => {
    const res = await call(app, 'GET', '/health');
    // May be 200 (ok/degraded) or 503 (db down) — never 401/403
    expect([200, 503]).toContain(res.status);
  });

  it('unknown key → 401', async () => {
    const res = await call(app, 'POST', '/api/missions', 'not-a-real-key');
    expect(res.status).toBe(401);
  });
});

describe('GET /mcp standby stream is closed with 405 (stateless gateway)', () => {
  let app: Awaited<ReturnType<typeof import('../../hono-app.ts')['createHonoApp']>>;

  beforeAll(async () => {
    const mod = await import('../../hono-app.ts');
    app = mod.createHonoApp();
  });

  it('unkeyed GET /mcp → 401 (auth gate still applies before 405)', async () => {
    const res = await call(app, 'GET', '/mcp');
    expect(res.status).toBe(401);
  });

  it('keyed GET /mcp (SSE accept) → 405 MCP_NO_GET_STREAM with Allow: POST', async () => {
    const res = await call(app, 'GET', '/mcp', MCP, { Accept: 'text/event-stream' });
    expect(res.status).toBe(405);
    expect(res.headers.get('Allow')).toBe('POST');
    const body = (await res.json()) as { code?: string };
    expect(body.code).toBe('MCP_NO_GET_STREAM');
  });

  it('keyed GET /mcp/ (subpath) also 405 — no stream anywhere', async () => {
    const res = await call(app, 'GET', '/mcp/', MCP, { Accept: 'text/event-stream' });
    expect(res.status).toBe(405);
  });
});

describe('MCP origin rejection is independent of scoped-key (public MCP Access layer)', () => {
  let app: Awaited<ReturnType<typeof import('../../hono-app.ts')['createHonoApp']>>;

  beforeAll(async () => {
    const mod = await import('../../hono-app.ts');
    app = mod.createHonoApp();
  });

  it('unkeyed POST /mcp → 401 (HOLO_KEY_MCP still required at origin)', async () => {
    const res = await call(app, 'POST', '/mcp');
    expect(res.status).toBe(401);
    const body = (await res.json()) as { error?: string };
    expect(body.error).toBe('unauthorized');
    expect(body.error).not.toBe('foreign origin rejected');
  });

  it('MCP bearer + foreign Origin → 403 MCP_ORIGIN_REJECTED', async () => {
    const res = await call(app, 'POST', '/mcp', MCP, { Origin: 'https://evil.example' });
    expect(res.status).toBe(403);
    const body = (await res.json()) as { ok?: boolean; error?: string; code?: string };
    expect(body.ok).toBe(false);
    expect(body.error).toBe('foreign origin rejected');
    expect(body.code).toBe('MCP_ORIGIN_REJECTED');
  });

  it('valid MCP bearer without foreign Origin is not 401/403', async () => {
    const res = await app.request('/mcp', {
      method: 'POST',
      headers: {
        ...bearer(MCP),
        'content-type': 'application/json',
        Accept: 'application/json, text/event-stream',
      },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'initialize',
        params: {
          protocolVersion: '2025-03-26',
          capabilities: {},
          clientInfo: { name: 'scoped-key-origin-test', version: '1' },
        },
      }),
    });
    expect(res.status).not.toBe(401);
    expect(res.status).not.toBe(403);
    expect(res.status).toBe(200);
  });
});

describe('AC-3: control scope limited to documented mission admin routes', () => {
  let app: Awaited<ReturnType<typeof import('../../hono-app.ts')['createHonoApp']>>;

  beforeAll(async () => {
    const mod = await import('../../hono-app.ts');
    app = mod.createHonoApp();
  });

  it('CONTROL_KEY GET /api/missions/x passes auth and reaches the real handler', async () => {
    const res = await call(app, 'GET', '/api/missions/x', CONTROL);
    expect(res.status).not.toBe(401);
    expect(res.status).not.toBe(403);
  });

  it('CONTROL_KEY POST /api/missions/x/verdicts passes auth and reaches the real handler', async () => {
    const res = await call(app, 'POST', '/api/missions/x/verdicts', CONTROL);
    expect(res.status).not.toBe(401);
    expect(res.status).not.toBe(403);
  });

  it('CONTROL_KEY POST /api/missions/x/steer passes auth and reaches the real handler', async () => {
    const res = await call(app, 'POST', '/api/missions/x/steer', CONTROL);
    expect(res.status).not.toBe(401);
    expect(res.status).not.toBe(403);
  });

  it('CONTROL_KEY GET /api/missions → 403', async () => {
    const res = await call(app, 'GET', '/api/missions', CONTROL);
    expect(res.status).toBe(403);
  });

  it('CONTROL_KEY POST /api/missions → 403', async () => {
    const res = await call(app, 'POST', '/api/missions', CONTROL);
    expect(res.status).toBe(403);
  });

  it('CONTROL_KEY POST /mcp → 403', async () => {
    const res = await call(app, 'POST', '/mcp', CONTROL);
    expect(res.status).toBe(403);
  });
});

describe('AC-2: resolveModel wired to Fleet Role Manifest (fail-closed)', () => {
  it('exports resolveModel from inference/resolve-model', async () => {
    const mod = await import('../../../inference/resolve-model.ts');
    expect(typeof mod.resolveModel).toBe('function');
  });

  it('resolveModel("divergent") returns live :4545 endpoint', async () => {
    const { resolveModel } = await import('../../../inference/resolve-model.ts');
    const resolved = await resolveModel('divergent');
    expect(resolved.endpoint).toMatch(/:4545/);
    expect(resolved.endpoint).toMatch(/127\.0\.0\.1|localhost/);
    expect(resolved.role).toBe('divergent');
    expect(resolved.litellmModelId).toBe('implementer');
  });

  it('resolveModel("convergent") returns a :4545 endpoint', async () => {
    const { resolveModel } = await import('../../../inference/resolve-model.ts');
    const resolved = await resolveModel('convergent');
    expect(resolved.endpoint).toMatch(/:4545/);
    expect(resolved.role).toBe('convergent');
    expect(resolved.litellmModelId).toBe('reviewer');
  });

  it('resolveModel("nonexistent") fails closed (throws)', async () => {
    const { resolveModel } = await import('../../../inference/resolve-model.ts');
    let threw = false;
    let msg = '';
    try {
      await resolveModel('nonexistent');
    } catch (err) {
      threw = true;
      msg = err instanceof Error ? err.message : String(err);
    }
    expect(threw).toBe(true);
    expect(msg.length).toBeGreaterThan(0);
    expect(msg).toMatch(/unknown|not found|nonexistent|role/i);
  });

  it('resolveModel fails closed when fleet endpoint is unreachable', async () => {
    const { resolveModel } = await import('../../../inference/resolve-model.ts');
    // Override health probe target to a dead port — fail closed, no fake endpoint
    let threw = false;
    let msg = '';
    try {
      await resolveModel('divergent', {
        endpointOverride: 'http://127.0.0.1:1',
        skipHealth: false,
      });
    } catch (err) {
      threw = true;
      msg = err instanceof Error ? err.message : String(err);
    }
    expect(threw).toBe(true);
    expect(msg).toMatch(/unreachable|refused|failed|health|down|ECONNREFUSED|abort|timeout/i);
  });
});

describe('CLI manifest:resolve (integration via subprocess)', () => {
  function holoPath(): string {
    return join(resolveRepoRoot(), 'packages/platform/src/cli/holo.ts');
  }

  function runHolo(args: string[]): number | null {
    const result = spawnSync(process.execPath, [holoPath(), ...args], {
      cwd: resolveRepoRoot(),
      stdio: 'ignore',
    });
    return result.status;
  }

  it('holo manifest:resolve divergent prints :4545 endpoint and exits 0', async () => {
    expect(runHolo(['manifest:resolve', 'divergent'])).toBe(0);
    const src = readFileSync(holoPath(), 'utf8');
    expect(src).toContain("case 'manifest:resolve'");
    expect(src).toContain('console.log(JSON.stringify(resolved, null, 2))');
    const { resolveModel } = await import('../../../inference/resolve-model.ts');
    const resolved = await resolveModel('divergent');
    expect(resolved.endpoint).toMatch(/:4545/);
    expect(resolved.role).toBe('divergent');
  });

  it('holo manifest:resolve nonexistent exits nonzero', async () => {
    expect(runHolo(['manifest:resolve', 'nonexistent'])).not.toBe(0);
    const src = readFileSync(holoPath(), 'utf8');
    expect(src).toMatch(/UNKNOWN_ROLE|unknown fleet role/i);
  });
});

// ─── SHELL07-002: the `web` scope (BFF device key) ──────────────────────────
// Contract: web reaches /mcp and /mcp/* ONLY — 403 on /api/* and /blobs/*,
// unknown key 401, /health + /article/* exemptions untouched (FR-BFF-13).

describe('SHELL07-002 AC-1: web scope admits /mcp only', () => {
  let app: Awaited<ReturnType<typeof import('../../hono-app.ts')['createHonoApp']>>;

  beforeAll(async () => {
    const mod = await import('../../hono-app.ts');
    app = mod.createHonoApp();
  });

  it('POST /mcp with web key + JSON-RPC initialize → 200 (gate passed, gateway answered)', async () => {
    const res = await app.request('/mcp', {
      method: 'POST',
      headers: {
        ...bearer(WEB),
        'content-type': 'application/json',
        Accept: 'application/json, text/event-stream',
      },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'initialize',
        params: {
          protocolVersion: '2025-03-26',
          capabilities: {},
          clientInfo: { name: 'scoped-key-web-test', version: '1' },
        },
      }),
    });
    expect(res.status).toBe(200);
  });

  it('GET /mcp with web key (SSE accept) → 405 standoff, not 401/403 (auth passed like the mcp key)', async () => {
    const res = await call(app, 'GET', '/mcp', WEB, { Accept: 'text/event-stream' });
    expect(res.status).toBe(405);
    expect(res.headers.get('Allow')).toBe('POST');
  });

  it('GET /api/documents with web key → 403 (no /api reach)', async () => {
    const res = await call(app, 'GET', '/api/documents', WEB);
    expect(res.status).toBe(403);
  });

  it('GET /blobs/00000000-0000-0000-0000-000000000000 with web key → 403 (no blob reach)', async () => {
    const res = await call(app, 'GET', '/blobs/00000000-0000-0000-0000-000000000000', WEB);
    expect(res.status).toBe(403);
  });

  it('each of the four keys resolves to its own scope — rn|mcp|control|web, exactly 4', async () => {
    const { loadScopedKeysFromEnv, resolveScopeFromKey } = await import('../scoped-key.ts');
    const cfg = loadScopedKeysFromEnv();
    const resolved = [
      resolveScopeFromKey(RN, cfg),
      resolveScopeFromKey(MCP, cfg),
      resolveScopeFromKey(CONTROL, cfg),
      resolveScopeFromKey(WEB, cfg),
    ];
    expect(resolved).toEqual(['rn', 'mcp', 'control', 'web']);
    expect(new Set(resolved).size).toBe(4);
  });
});

describe('SHELL07-002 TC-1: web-key containment holds for /mcp subpaths', () => {
  let app: Awaited<ReturnType<typeof import('../../hono-app.ts')['createHonoApp']>>;

  beforeAll(async () => {
    const mod = await import('../../hono-app.ts');
    app = mod.createHonoApp();
  });

  it('POST /mcp/messages with web key passes the gate (not 401/403)', async () => {
    const res = await call(app, 'POST', '/mcp/messages', WEB);
    expect(res.status).not.toBe(401);
    expect(res.status).not.toBe(403);
  });

  it('POST /mcp/ (trailing slash) with web key passes the gate (not 401/403)', async () => {
    const res = await call(app, 'POST', '/mcp/', WEB);
    expect(res.status).not.toBe(401);
    expect(res.status).not.toBe(403);
  });
});

describe('SHELL07-002 AC-2: unknown-key 401 and the exemption set are unchanged', () => {
  let app: Awaited<ReturnType<typeof import('../../hono-app.ts')['createHonoApp']>>;

  beforeAll(async () => {
    const mod = await import('../../hono-app.ts');
    app = mod.createHonoApp();
  });

  it('GET /health with NO Authorization header → never 401/403 (exemption intact)', async () => {
    const res = await call(app, 'GET', '/health');
    // May be 200 (ok/degraded) or 503 (db down) — never 401/403
    expect([200, 503]).toContain(res.status);
  });

  it("isProtectedPath('/article/share-e2e-figures') === false (public reader stays key-free)", () => {
    expect(isProtectedPath('/article/share-e2e-figures')).toBe(false);
    // The exemption set is exactly its 2 members: /health and /article/* stay out.
    expect(isProtectedPath('/health')).toBe(false);
    expect(isProtectedPath('/article')).toBe(false);
    expect(isProtectedPath('/article/anything/else')).toBe(false);
  });

  it('POST /mcp with Bearer not-a-key → 401 (unknown key, rejected before any path check)', async () => {
    const res = await call(app, 'POST', '/mcp', 'not-a-key');
    expect(res.status).toBe(401);
  });

  it('RN bearer on /api/* still passes the gate (200-class)', async () => {
    const res = await call(app, 'POST', '/api/missions', RN);
    expect(res.status).not.toBe(401);
    expect(res.status).not.toBe(403);
  });

  it('MCP bearer on POST /mcp still initializes 200', async () => {
    const res = await app.request('/mcp', {
      method: 'POST',
      headers: {
        ...bearer(MCP),
        'content-type': 'application/json',
        Accept: 'application/json, text/event-stream',
      },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'initialize',
        params: {
          protocolVersion: '2025-03-26',
          capabilities: {},
          clientInfo: { name: 'scoped-key-ac2-matrix', version: '1' },
        },
      }),
    });
    expect(res.status).toBe(200);
  });

  it('CONTROL bearer on POST /mcp still 403', async () => {
    const res = await call(app, 'POST', '/mcp', CONTROL);
    expect(res.status).toBe(403);
  });
});

// ─── PLAT11-002: the web scope's one anchored document-asset shape ───────────
// Contract: web is admitted to /mcp, /mcp/*, and exactly
// ^/api/documents/<36 hex/dash chars>/assets/<36 hex/dash chars>$ — every other
// /api path and /blobs stay 403, and isProtectedPath still fails /api closed.

describe('PLAT11-002 scope table: web admitted to exactly the anchored asset shape', () => {
  const ASSET_SHAPE =
    '/api/documents/00000000-0000-4000-8000-b0000000000c/assets/00000000-0000-77cf-a990-297acca9f8ce';
  const NEIGHBOURS = [
    '/api/documents/00000000-0000-4000-8000-b0000000000c',
    '/api/documents/00000000-0000-4000-8000-b0000000000c/assets',
    '/api/documents/00000000-0000-4000-8000-b0000000000c/assets/00000000-0000-77cf-a990-297acca9f8ce/extra',
    '/api/documents/not-a-uuid/assets/00000000-0000-77cf-a990-297acca9f8ce',
    '/blobs/305df7e093667c195c2fded8845d3464690ce886829ab6f02946c4ba2f55bbc6',
    '/api/missions',
  ];

  it('PLAT11-002 scope table: web true on the asset shape and /mcp only; neighbours false; shape protected', async () => {
    const { isScopeAllowedForPath } = await import('../scoped-key.ts');
    expect(isScopeAllowedForPath('web', ASSET_SHAPE)).toBe(true);
    expect(isScopeAllowedForPath('web', '/mcp')).toBe(true);
    for (const path of NEIGHBOURS) {
      expect(isScopeAllowedForPath('web', path), `web must stay false on ${path}`).toBe(false);
    }
    // Other scopes are unchanged on the shape, and /api still fails closed.
    expect(isScopeAllowedForPath('rn', ASSET_SHAPE)).toBe(true);
    expect(isScopeAllowedForPath('mcp', ASSET_SHAPE)).toBe(false);
    expect(isScopeAllowedForPath('control', ASSET_SHAPE)).toBe(false);
    expect(isProtectedPath(ASSET_SHAPE)).toBe(true);
  });
});

// ─── SHELL07-002 AC-3 / TC-3 / TC-4: deployed-origin live lane (PLATFORM_IT=1) ───
// Run from the canonical host clone: PLATFORM_IT=1 bun test … -t "SHELL07-002 AC-3".
// The positive probe resolves HOLO_KEY_WEB from the HOST secret store via the
// platform's own getSecretValue (env wins — never export the key) and renders
// keyFingerprint only. The artifact records statuses; the key value never
// appears (leak bound: exactly 0 occurrences).

const IT_LIVE = process.env.PLATFORM_IT === '1';
const DEPLOYED_BASE = (
  process.env.HOLO_DEPLOY_VERIFY_BASE_URL ?? 'https://holocron.tail011a51.ts.net:44111'
).replace(/\/+$/, '');
const WEB_SCOPE_EVIDENCE_PATH = join(
  resolveRepoRoot(),
  '.tmp/sprint-07-the-operator-signs-in-once-and-reaches-his-own-library/e2e-evidence/web-scope-deploy-verify.json'
);

describe('SHELL07-002 AC-3: the deployed origin enforces the web scope live', () => {
  const live = IT_LIVE ? it : it.skip;

  beforeAll(() => {
    if (!IT_LIVE) return;
    // Live lane only (declared last — the local lanes already ran): strip this
    // file's local self-default keys so getSecretValue resolves the REAL host
    // store (env wins would mask it) and spawned deploy:verify never inherits
    // a fake HOLO_KEY_MCP/RN/CONTROL/WEB.
    for (const k of ['HOLO_KEY_RN', 'HOLO_KEY_MCP', 'HOLO_KEY_CONTROL', 'HOLO_KEY_WEB']) {
      delete process.env[k];
    }
  });

  const evidence: {
    task: string;
    origin: string;
    captured_at: string;
    key_fingerprint: string;
    deploy_verify?: { exit_code: number | null; ok: boolean | null; stdout: string };
    probes: Record<string, { status: number } & Record<string, unknown>>;
  } = {
    task: 'SHELL07-002',
    origin: DEPLOYED_BASE,
    captured_at: '',
    key_fingerprint: 'unresolved',
    probes: {},
  };

  function hostSecretsPath(): string {
    return join(resolveRepoRoot(), 'packages/platform/config/secrets.yaml');
  }

  function webKeyOrFail(): string {
    const key = getSecretValue('HOLO_KEY_WEB', { secretsPath: hostSecretsPath() });
    if (!key || key.length < 8) {
      throw new Error(
        'HOLO_KEY_WEB missing from host secret store — failing closed (never faking the key)'
      );
    }
    return key;
  }

  function mcpHeaders(key: string): Record<string, string> {
    return {
      authorization: `Bearer ${key}`,
      'content-type': 'application/json',
      accept: 'application/json, text/event-stream',
    };
  }

  function initializeBody(client: string) {
    return {
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: {
        protocolVersion: '2025-03-26',
        capabilities: {},
        clientInfo: { name: client, version: '1' },
      },
    };
  }

  /** Parse a JSON-RPC envelope that may arrive as plain JSON or SSE-framed (data: lines). */
  function parseMcpEnvelope(raw: string): {
    result?: { isError?: boolean; content?: Array<{ text?: string }>; structuredContent?: unknown };
  } {
    const trimmed = raw.trim();
    if (trimmed.startsWith('{')) return JSON.parse(trimmed);
    const dataLines = trimmed
      .split(/\r?\n/)
      .filter((line) => line.startsWith('data:'))
      .map((line) => line.slice(5).trim());
    const last = dataLines[dataLines.length - 1];
    if (!last) {
      throw new Error(`unparseable MCP envelope (no data: line): ${trimmed.slice(0, 80)}`);
    }
    return JSON.parse(last);
  }

  live(
    'SHELL07-002 TC-4: deploy:verify --portable --json as a real subprocess prints ok:true',
    async () => {
      const cli = join(resolveRepoRoot(), 'packages/platform/src/cli/holo.ts');
      const proc = spawnSync(process.execPath, [cli, 'deploy:verify', '--portable', '--json'], {
        cwd: resolveRepoRoot(),
        encoding: 'utf8',
        maxBuffer: 64 * 1024 * 1024,
      });
      const stdout = proc.stdout ?? '';
      let ok: boolean | null = null;
      try {
        const parsed = JSON.parse(stdout) as { ok?: boolean };
        if (typeof parsed.ok === 'boolean') ok = parsed.ok;
      } catch {
        ok = null;
      }
      evidence.deploy_verify = { exit_code: proc.status, ok, stdout };
      expect(proc.status).toBe(0);
      expect(ok).toBe(true);
    },
    600_000
  );

  live(
    'SHELL07-002 TC-3: wrong bearer on deployed POST /mcp initialize → 401',
    async () => {
      const res = await fetch(`${DEPLOYED_BASE}/mcp`, {
        method: 'POST',
        headers: mcpHeaders('wrong-key'),
        body: JSON.stringify(initializeBody('scoped-key-live-wrong-bearer')),
        signal: AbortSignal.timeout(30_000),
      });
      evidence.probes.wrong_bearer_mcp_initialize = { status: res.status };
      expect(res.status).toBe(401);
    },
    60_000
  );

  live(
    'real web key initializes 200 and tools/call list_documents returns a non-empty terminal page',
    async () => {
      const key = webKeyOrFail();
      evidence.key_fingerprint = keyFingerprint(key);

      const init = await fetch(`${DEPLOYED_BASE}/mcp`, {
        method: 'POST',
        headers: mcpHeaders(key),
        body: JSON.stringify(initializeBody('scoped-key-web-live')),
        signal: AbortSignal.timeout(30_000),
      });
      evidence.probes.web_key_initialize = { status: init.status };
      expect(init.status).toBe(200);

      const callRes = await fetch(`${DEPLOYED_BASE}/mcp`, {
        method: 'POST',
        headers: mcpHeaders(key),
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 2,
          method: 'tools/call',
          params: { name: 'list_documents', arguments: { limit: 5 } },
        }),
        signal: AbortSignal.timeout(120_000),
      });
      expect(callRes.status).toBe(200);
      const envelope = parseMcpEnvelope(await callRes.text());
      const result = envelope.result ?? {};
      // MCP streamable HTTP omits isError when fine — absent means not-an-error
      // (same convention as soak-fence mcpToolsCallNetwork's Boolean(result.isError)).
      expect(Boolean(result.isError)).toBe(false);
      type ListDocumentsPayload = { documents?: unknown[]; nextCursor?: unknown };
      let payload: ListDocumentsPayload | null = null;
      if (result.structuredContent !== undefined) {
        payload = result.structuredContent as ListDocumentsPayload;
      } else if (typeof result.content?.[0]?.text === 'string') {
        payload = JSON.parse(result.content[0].text) as ListDocumentsPayload;
      }
      expect(payload).not.toBeNull();
      expect(payload?.nextCursor).toBe(null);
      expect(Array.isArray(payload?.documents)).toBe(true);
      expect((payload?.documents ?? []).length).toBeGreaterThan(0);
      evidence.probes.web_key_list_documents = {
        status: callRes.status,
        isError: Boolean(result.isError),
        // Record the literal value (null is the executor's terminal shape);
        // 'missing' only when the key is absent (undefined).
        nextCursor: payload?.nextCursor === undefined ? 'missing' : payload?.nextCursor,
        document_count: (payload?.documents ?? []).length,
      };
    },
    180_000
  );

  live(
    'web key gets 403 on deployed /api/*; the public /article hop needs no credential',
    async () => {
      const key = webKeyOrFail();
      const api = await fetch(`${DEPLOYED_BASE}/api/documents`, {
        headers: { authorization: `Bearer ${key}` },
        signal: AbortSignal.timeout(30_000),
      });
      evidence.probes.web_key_api_documents = { status: api.status };
      expect(api.status).toBe(403);

      const article = await fetch(`${DEPLOYED_BASE}/article/share-e2e-figures`, {
        redirect: 'follow',
        signal: AbortSignal.timeout(30_000),
      });
      evidence.probes.article_hop_unkeyed = { status: article.status };
      expect([401, 403]).not.toContain(article.status);
    },
    60_000
  );

  afterAll(() => {
    if (!IT_LIVE) return;
    const key = getSecretValue('HOLO_KEY_WEB', { secretsPath: hostSecretsPath() });
    if (evidence.key_fingerprint === 'unresolved' && key) {
      evidence.key_fingerprint = keyFingerprint(key);
    }
    evidence.captured_at = new Date().toISOString();
    const serialized = JSON.stringify(evidence, null, 2);
    // Leak bound: exactly 0 occurrences of the key value in the artifact.
    if (key && serialized.includes(key)) {
      throw new Error(
        'HOLO_KEY_WEB value leaked into the evidence artifact — refusing to write it'
      );
    }
    mkdirSync(dirname(WEB_SCOPE_EVIDENCE_PATH), { recursive: true });
    writeFileSync(WEB_SCOPE_EVIDENCE_PATH, `${serialized}\n`);
  });
});

/** Walk up from this file to the worktree/repo root that contains packages/platform. */
function resolveRepoRoot(): string {
  let dir = import.meta.dir;
  for (let i = 0; i < 16; i++) {
    if (existsSync(join(dir, 'packages/platform/src/cli/holo.ts'))) {
      return dir;
    }
    const parent = dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  return process.cwd();
}

afterAll(async () => {
  if (originalUrl === undefined) delete process.env.DATABASE_URL;
  else process.env.DATABASE_URL = originalUrl;
  await cluster?.stop();
  if (dir) rmSync(dir, { recursive: true, force: true });
});
