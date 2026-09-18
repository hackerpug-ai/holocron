/**
 * PLAT11-003 — live deploy lane for the sprint-11 release-archive deploy of
 * the sprint merge SHA (PLAT11-001's get_document fields + PLAT11-002's
 * document-asset route, plus every committed device change since sprint 07).
 *
 * The lane touches the production holocron host ONLY with HOLO_DEPLOY_LIVE=1:
 *   - live (HOLO_DEPLOY_LIVE=1, never CI): registers AC-1..AC-5 against the
 *     real host over `ssh -o BatchMode=yes holocron` — container labels, a
 *     live deploy:verify subprocess, the deployed platform at
 *     https://holocron.tail011a51.ts.net:44111, read-only psql. Keys are read
 *     on the host from the host store inside the probes; only fingerprints
 *     leave it.
 *   - CI (CI=true): registers exactly ONE passing test — the closed gate.
 *     CI has no route to the holocron host and must stay green without
 *     touching production. Even a leaked HOLO_DEPLOY_LIVE stays closed.
 *   - local without the flag: registers AC-1..AC-5 and each FAILS in its
 *     first line with the named refusal (no it.skip anywhere, so no filtered
 *     run can pass green without probing).
 *
 * Run (worktree root):
 *   env HOLO_DEPLOY_LIVE=1 ./node_modules/.bin/vitest run --project integration \
 *     packages/platform/tests/integration/sprint-11/deploy-live.test.ts
 *   ./node_modules/.bin/vitest run --project integration \
 *     packages/platform/tests/integration/sprint-11/deploy-live.test.ts        # exit 1, refusals
 *   env CI=true PLATFORM_IT=1 ./node_modules/.bin/vitest run --project integration \
 *     packages/platform/tests/integration/sprint-11/deploy-live.test.ts \
 *     -t "PLAT11-003 deploy-live gate"                                          # 1 passed
 *
 * Evidence contract lives in .tmp/PLAT11-003/ (deploy.json, red/ and green/
 * host probes, apply/verify logs). The RED probe is captured on the host
 * BEFORE deploy:apply; this lane re-runs the probe live after the deploy.
 */

import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';

const LIVE_FLAG = process.env.HOLO_DEPLOY_LIVE === '1';
const CI = process.env.CI === 'true';
/** CI never reaches the host, even if the flag leaks in (fail-closed). */
const LIVE = LIVE_FLAG && !CI;
const REFUSAL =
  'PLAT11-003 deploy-live refuses to probe the production holocron host: set HOLO_DEPLOY_LIVE=1 (never in CI)';

const HERE = import.meta.dirname;
const REPO_ROOT = resolve(HERE, '../../../../..');
const EVIDENCE_DIR = resolve(REPO_ROOT, '.tmp/PLAT11-003');
const DEPLOY_JSON = resolve(EVIDENCE_DIR, 'deploy.json');
const RED_PROBE = resolve(EVIDENCE_DIR, 'red/host-probe.json');
const GREEN_PROBE = resolve(EVIDENCE_DIR, 'green/host-probe.json');
const PROBE_SCRIPT = resolve(EVIDENCE_DIR, 'host-probe.mjs');

const HOST_BUN = '/Users/holocron/.bun/bin/bun';
const HOST_DOCKER = '/usr/local/bin/docker';
const HOST_STORE = '/Users/holocron/Projects/holocron/services/platform/config/secrets.yaml';
const SERVE_URL = 'https://holocron.tail011a51.ts.net:44111';
const SPRINT_07_REVISION = '7d598258480c7f54ac39694ccf2cd110d5f58ed5';

/** Every ssh child this lane spawns goes through these two wrappers. */
let sshChildren = 0;

function assertDeployLive(): void {
  if (!LIVE) throw new Error(REFUSAL);
}

type RunResult = { status: number | null; stdout: string; stderr: string };

function runSsh(command: string, options?: { input?: string; timeoutMs?: number }): RunResult {
  sshChildren += 1;
  const proc = spawnSync('ssh', ['-o', 'BatchMode=yes', 'holocron', command], {
    input: options?.input,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
    timeout: options?.timeoutMs ?? 240_000,
  });
  return { status: proc.status, stdout: proc.stdout ?? '', stderr: proc.stderr ?? '' };
}

function pipeSsh(command: string, binaryInput: Buffer, timeoutMs = 240_000): RunResult {
  sshChildren += 1;
  const proc = spawnSync('ssh', ['-o', 'BatchMode=yes', 'holocron', command], {
    input: binaryInput,
    maxBuffer: 64 * 1024 * 1024,
    timeout: timeoutMs,
  });
  return {
    status: proc.status,
    stdout: (proc.stdout as Buffer).toString('utf8'),
    stderr: (proc.stderr as Buffer).toString('utf8'),
  };
}

function runGit(args: string[]): RunResult {
  const proc = spawnSync('git', args, {
    cwd: REPO_ROOT,
    encoding: 'utf8',
    maxBuffer: 16 * 1024 * 1024,
  });
  return { status: proc.status, stdout: proc.stdout ?? '', stderr: proc.stderr ?? '' };
}

function writeArtifact(relativeName: string, data: unknown): void {
  const target = resolve(EVIDENCE_DIR, relativeName);
  mkdirSync(resolve(target, '..'), { recursive: true });
  writeFileSync(target, `${JSON.stringify(data, null, 2)}\n`);
}

type DeployRecord = {
  task: string;
  sourceRevision: string;
  releaseTree: string;
  previousRevision: string;
  previousImage: string;
  previousReleaseTree: string;
  imageDigest: string;
  deployedAt: string;
  keyFingerprints: { web: string; mcp: string };
  securityReview: string;
  rollbackCommand: string;
  pureForwardCount: number;
  migrationDiffFiles: string[];
};

function readDeployJson(): DeployRecord {
  if (!existsSync(DEPLOY_JSON)) {
    throw new Error(
      `PLAT11-003 deploy.json is missing at ${DEPLOY_JSON} — the release-archive deploy has not been recorded`
    );
  }
  return JSON.parse(readFileSync(DEPLOY_JSON, 'utf8')) as DeployRecord;
}

type RouteProbe = { status: number; contentType: string | null; error: string | null };

type HostProbe = {
  capturedAt: string;
  serveUrl: string;
  runningRevision: string | null;
  storeKeyNames: string[];
  keyFingerprints: { web: string; mcp: string };
  counts: {
    documents: number;
    publicDocuments: number;
    documentAssets: number;
    fileObjects: number;
  };
  publicDocument: {
    documentId: string;
    mcpStatus: number;
    isError: boolean;
    mcpKeys: string[];
    isPublic: boolean | null;
    shareUrlPresent: boolean;
    shareUrlMatchesToken: boolean;
    contentLength: number | null;
    psqlContentLength: number;
    contentLengthMatches: boolean;
  };
  privateDocument: {
    documentId: string;
    mcpStatus: number;
    isError: boolean;
    mcpKeys: string[];
    isPublic: boolean | null;
    shareUrl: 'null' | 'string' | 'other' | 'missing';
  };
  assetRoute: { web: RouteProbe; mcp: RouteProbe; none: RouteProbe };
  documentsRouteWeb: RouteProbe;
  mcpInitializeWeb: { status: number };
};

function readHostProbe(path: string, label: string): HostProbe {
  if (!existsSync(path)) {
    throw new Error(`PLAT11-003 ${label} host probe is missing at ${path}`);
  }
  return JSON.parse(readFileSync(path, 'utf8')) as HostProbe;
}

/**
 * The five reading-column keys PLAT11-001 added to get_document, and the ten
 * keys the sprint-07 answer already carried (observed in the executor at
 * 7d5982584: documentId, title, content, status, isPublic, shareToken, date,
 * createdAt, data_plane, source).
 */
const NEW_GET_DOCUMENT_KEYS = ['category', 'researchType', 'publishedAt', 'updatedAt', 'shareUrl'];
const EXISTING_GET_DOCUMENT_KEYS = [
  'content',
  'createdAt',
  'data_plane',
  'date',
  'documentId',
  'isPublic',
  'shareToken',
  'source',
  'status',
  'title',
];

/** Host-side leak counter for AC-5 — runs with bun on the host, store only. */
const SECRET_SCAN_SCRIPT = [
  "import { execFileSync } from 'node:child_process';",
  "import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';",
  "import { tmpdir } from 'node:os';",
  "import { join } from 'node:path';",
  'const tgz = process.argv[2];',
  'const secretsPath = process.env.HOLO_SECRETS_PATH;',
  "if (!tgz || !secretsPath) { process.stderr.write('scan: missing tgz or HOLO_SECRETS_PATH\\n'); process.exit(1); }",
  'const secrets = {};',
  "for (const line of readFileSync(secretsPath, 'utf8').split(/\\r?\\n/)) {",
  '  const m = /^([A-Za-z0-9_]+):\\s*(.*)$/.exec(line);',
  '  if (!m) continue;',
  "  const v = m[2].trim().replace(/^[']|'[']$/g, '');",
  '  if (v) secrets[m[1]] = v;',
  '}',
  'const web = secrets.HOLO_KEY_WEB;',
  'const mcp = secrets.HOLO_KEY_MCP;',
  "if (!web || !mcp) { process.stderr.write('scan: store missing keys\\n'); process.exit(1); }",
  "const dir = mkdtempSync(join(tmpdir(), 'plat11-003-scan-'));",
  "execFileSync('/usr/bin/tar', ['-xzf', tgz, '-C', dir]);",
  'let files = 0;',
  'let webCount = 0;',
  'let mcpCount = 0;',
  'function countIn(text, needle) {',
  '  let n = 0;',
  '  let i = text.indexOf(needle);',
  '  while (i !== -1) { n++; i = text.indexOf(needle, i + 1); }',
  '  return n;',
  '}',
  'function walk(p) {',
  '  for (const ent of readdirSync(p, { withFileTypes: true })) {',
  '    const full = join(p, ent.name);',
  '    if (ent.isDirectory()) walk(full);',
  '    else if (ent.isFile()) {',
  '      files += 1;',
  "      let text = '';",
  "      try { text = readFileSync(full, 'utf8'); } catch { text = ''; }",
  '      webCount += countIn(text, web);',
  '      mcpCount += countIn(text, mcp);',
  '    }',
  '  }',
  '}',
  'walk(dir);',
  'rmSync(dir, { recursive: true, force: true });',
  "process.stdout.write(JSON.stringify({ files, webKeyOccurrences: webCount, mcpKeyOccurrences: mcpCount }) + '\\n');",
].join('\n');

describe('PLAT11-003 deploy-live: release-archive deploy of the sprint-11 merge SHA', () => {
  if (CI) {
    it('PLAT11-003 deploy-live gate stays closed in CI', () => {
      expect(() => assertDeployLive()).toThrowError(REFUSAL);
      expect(sshChildren).toBe(0);
    });
    return;
  }

  let greenProbe: HostProbe | null = null;

  beforeAll(() => {
    if (!LIVE) return;
    // Re-run the host probe LIVE from the new release tree every run — a
    // cached or stubbed answer cannot stand in (the live /mcp is the oracle).
    const deploy = readDeployJson();
    const script = readFileSync(PROBE_SCRIPT, 'utf8');
    const res = runSsh(
      `cd ${deploy.releaseTree} && HOLO_SECRETS_PATH=${HOST_STORE} PROBE_SERVE_URL=${SERVE_URL} ${HOST_BUN} -e "$(cat)"`,
      { input: script, timeoutMs: 300_000 }
    );
    if (res.status !== 0) {
      throw new Error(`host probe failed (exit ${res.status}): ${res.stderr.slice(0, 500)}`);
    }
    greenProbe = JSON.parse(res.stdout) as HostProbe;
    mkdirSync(resolve(EVIDENCE_DIR, 'green'), { recursive: true });
    writeFileSync(GREEN_PROBE, `${JSON.stringify(greenProbe, null, 2)}\n`);
  }, 300_000);

  it('PLAT11-003 AC-1 / TC-1: pure-forward preflight and the rollback target are recorded before deploy:apply', () => {
    assertDeployLive();
    const deploy = readDeployJson();
    const red = readHostProbe(RED_PROBE, 'RED');

    expect(deploy.previousRevision).toMatch(/^[0-9a-f]{40}$/);
    expect(deploy.previousRevision).not.toBe(deploy.sourceRevision);
    // The RED probe observed the pre-deploy running label live — it must be
    // the revision deploy.json names as the rollback target.
    expect(red.runningRevision).toBe(deploy.previousRevision);
    expect(deploy.rollbackCommand).toContain('deploy:apply');
    expect(deploy.rollbackCommand).toContain(deploy.previousReleaseTree);

    // The previous release tree exists on the host and its image lock names
    // the same revision (an image rollback is a full rollback).
    const lockRes = runSsh(`cat ${deploy.previousReleaseTree}/../out/image-lock.json`);
    expect(lockRes.status).toBe(0);
    const lock = JSON.parse(lockRes.stdout) as { sourceRevision?: string };
    expect(lock.sourceRevision).toBe(deploy.previousRevision);

    // Laptop git plumbing (never merge-base): the running revision is an
    // ancestor of the deployed SHA, and no migration files differ.
    const pureForward = runGit([
      'rev-list',
      '--count',
      `${deploy.sourceRevision}..${deploy.previousRevision}`,
    ]);
    expect(pureForward.status).toBe(0);
    expect(pureForward.stdout.trim()).toBe('0');
    expect(deploy.pureForwardCount).toBe(0);

    const migrations = runGit([
      'diff',
      '--name-only',
      deploy.previousRevision,
      deploy.sourceRevision,
      '--',
      'packages/platform/src/db/migrations',
    ]);
    expect(migrations.status).toBe(0);
    expect(migrations.stdout.trim()).toBe('');
    expect(deploy.migrationDiffFiles).toEqual([]);

    // security-reviewer approved PLAT11-002 before this deploy.
    expect(deploy.securityReview.startsWith('APPROVED')).toBe(true);

    // The RED probe was captured strictly before the deploy.
    expect(typeof deploy.deployedAt).toBe('string');
    expect(red.capturedAt < deploy.deployedAt).toBe(true);
  }, 180_000);

  it('PLAT11-003 AC-2 / TC-2: the host runs the sprint SHA and deploy:verify certifies it live', () => {
    assertDeployLive();
    const deploy = readDeployJson();
    expect(deploy.sourceRevision).toMatch(/^[0-9a-f]{40}$/);

    // The running container label equals the deployed SHA (read live).
    const labelRes = runSsh(
      `${HOST_DOCKER} inspect holocron-production-mastra-1 --format '{{ index .Config.Labels "io.holocron.source-revision" }}'`
    );
    expect(labelRes.status).toBe(0);
    const label = labelRes.stdout.trim();
    expect(label).toMatch(/^[0-9a-f]{40}$/);
    expect(label).toBe(deploy.sourceRevision);
    expect(label).not.toBe(SPRINT_07_REVISION);

    // The deployed tree carries PLAT11-002's asset route (laptop git plumbing).
    const hono = runGit([
      'show',
      `${deploy.sourceRevision}:packages/platform/src/http/hono-app.ts`,
    ]);
    expect(hono.status).toBe(0);
    expect(hono.stdout).toContain('/api/documents/:documentId/assets/:fileObjectId');

    // A REAL deploy:verify --portable --json subprocess from the release tree.
    // (BatchMode ssh PATH omits /usr/local/bin where docker lives.)
    const verifyRes = runSsh(
      `cd ${deploy.releaseTree} && export PATH=/usr/local/bin:$PATH && ${HOST_BUN} packages/platform/src/cli/holo.ts deploy:verify --portable --json`,
      { timeoutMs: 300_000 }
    );
    expect(verifyRes.status).toBe(0);
    const report = JSON.parse(verifyRes.stdout) as {
      ok?: boolean;
      verification_dimension_count?: number;
      dimensions?: Array<{ ok?: boolean }>;
    };
    expect(report.ok).toBe(true);
    expect(report.verification_dimension_count).toBe(15);
    expect(report.dimensions?.length).toBe(15);
    expect(report.dimensions?.every((dimension) => dimension.ok === true)).toBe(true);
    writeArtifact('cycle-1/green/deploy-verify-live.json', report);

    // The deployment record names the same revision and the previous image.
    const recordRes = runSsh(
      `cat ${deploy.releaseTree}/.tmp/REDHAT-FIX-S29-DEPLOY/deployment-record.json`
    );
    expect(recordRes.status).toBe(0);
    const record = JSON.parse(recordRes.stdout) as {
      sourceRevision?: string;
      previousImage?: string;
    };
    expect(record.sourceRevision).toBe(deploy.sourceRevision);
    expect(record.previousImage).toBe(deploy.previousImage);
  }, 420_000);

  it('PLAT11-003 AC-3 / TC-3: production get_document carries the reading-column fields', () => {
    assertDeployLive();
    const red = readHostProbe(RED_PROBE, 'RED');
    expect(greenProbe).not.toBeNull();
    const green = greenProbe as HostProbe;

    // Public document: all five new keys ride the same device read, plus the
    // ten keys the sprint-07 answer already carried.
    for (const key of [...NEW_GET_DOCUMENT_KEYS, ...EXISTING_GET_DOCUMENT_KEYS]) {
      expect(green.publicDocument.mcpKeys, `public get_document carries ${key}`).toContain(key);
    }
    expect(green.publicDocument.isError).toBe(false);
    expect(green.publicDocument.isPublic).toBe(true);
    expect(green.publicDocument.shareUrlPresent).toBe(true);
    expect(green.publicDocument.shareUrlMatchesToken).toBe(true);
    expect(green.publicDocument.contentLengthMatches).toBe(true);

    // Private document: isPublic false, shareUrl null.
    expect(green.privateDocument.isError).toBe(false);
    expect(green.privateDocument.isPublic).toBe(false);
    expect(green.privateDocument.shareUrl).toBe('null');

    // RED: the pre-deploy answer lacked every one of the new keys — the
    // deploy changed the live key set (an old image still answering fails).
    for (const key of NEW_GET_DOCUMENT_KEYS) {
      expect(red.publicDocument.mcpKeys, `RED probe must lack ${key}`).not.toContain(key);
    }
    expect(red.publicDocument.shareUrlPresent).toBe(false);
  }, 120_000);

  it('PLAT11-003 AC-4 / TC-4: the asset route serves the web key and keeps every other gate', () => {
    assertDeployLive();
    const red = readHostProbe(RED_PROBE, 'RED');
    expect(greenProbe).not.toBeNull();
    const green = greenProbe as HostProbe;

    // Web key: 404 not_found on the asset route (RED recorded 403 forbidden).
    expect(green.assetRoute.web.status).toBe(404);
    expect(green.assetRoute.web.contentType).toBe('application/json');
    expect(green.assetRoute.web.error).toBe('not_found');
    expect(red.assetRoute.web.status).toBe(403);
    expect(red.assetRoute.web.error).toBe('forbidden');

    // Every neighbouring gate keeps its answer.
    expect(green.assetRoute.none.status).toBe(401);
    expect([404, 200]).not.toContain(green.assetRoute.none.status);
    expect(green.assetRoute.mcp.status).toBe(403);
    expect(green.documentsRouteWeb.status).toBe(403);
    expect(green.mcpInitializeWeb.status).toBe(200);

    // The document_assets count is recorded (0 on 2026-09-18).
    expect(Number.isInteger(green.counts.documentAssets)).toBe(true);
    expect(green.counts.documentAssets).toBeGreaterThanOrEqual(0);
  }, 120_000);

  it('PLAT11-003 AC-5 / TC-5: no secret rotated and no credential written', () => {
    assertDeployLive();
    const red = readHostProbe(RED_PROBE, 'RED');
    expect(greenProbe).not.toBeNull();
    const green = greenProbe as HostProbe;

    // The store's key names and the web fingerprint are unchanged.
    expect(green.storeKeyNames).toEqual(red.storeKeyNames);
    expect(green.keyFingerprints.web).toBe(red.keyFingerprints.web);
    expect(green.keyFingerprints.web).not.toBe('empty');
    expect(green.keyFingerprints.web).toMatch(/^.{4}….{4}$/);

    // Count key-value occurrences in every evidence file, ON the host where
    // the values exist: tar .tmp/PLAT11-003, pipe it over, scan every file.
    const put = runSsh('cat > /tmp/plat11-003-count.mjs', {
      input: SECRET_SCAN_SCRIPT,
      timeoutMs: 60_000,
    });
    expect(put.status).toBe(0);

    const tar = spawnSync('tar', ['-czf', '-', '-C', REPO_ROOT, '.tmp/PLAT11-003'], {
      maxBuffer: 256 * 1024 * 1024,
      timeout: 120_000,
    });
    expect(tar.status).toBe(0);
    const pipe = pipeSsh('cat > /tmp/plat11-003-evidence.tgz', tar.stdout as Buffer, 240_000);
    expect(pipe.status).toBe(0);

    const scanRes = runSsh(
      `HOLO_SECRETS_PATH=${HOST_STORE} ${HOST_BUN} /tmp/plat11-003-count.mjs /tmp/plat11-003-evidence.tgz; rc=$?; rm -f /tmp/plat11-003-count.mjs /tmp/plat11-003-evidence.tgz; exit $rc`
    );
    expect(scanRes.status).toBe(0);
    const scan = JSON.parse(scanRes.stdout) as {
      files: number;
      webKeyOccurrences: number;
      mcpKeyOccurrences: number;
    };
    expect(scan.files).toBeGreaterThanOrEqual(5);
    expect(scan.webKeyOccurrences).toBe(0);
    expect(scan.mcpKeyOccurrences).toBe(0);
    writeArtifact('cycle-1/green/secret-scan.json', scan);
  }, 300_000);
});
