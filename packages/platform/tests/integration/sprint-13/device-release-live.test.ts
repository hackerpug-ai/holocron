/**
 * PLAT13-002 — live deploy lane for the sprint-13 release-archive deploy of
 * main at dispatch (PLAT13-001's keyset list_documents cursor + sprint 12's
 * PLAT12-001 share-token index + the Fulcrum 0050/0051 ride-alongs).
 *
 * The lane touches the production holocron host ONLY with HOLO_DEPLOY_LIVE=1:
 *   - live (HOLO_DEPLOY_LIVE=1, never CI): registers AC-1..AC-4 against the
 *     real host over `ssh -o BatchMode=yes holocron` — container labels, a
 *     live deploy:verify subprocess, the deployed platform at
 *     https://holocron.tail011a51.ts.net:44111, read-only psql. Keys are read
 *     on the host from the host store inside the probes; only fingerprints
 *     leave it.
 *   - CI (CI=true): registers exactly ONE passing test — the closed gate.
 *     CI has no route to the holocron host and must stay green without
 *     touching production. Even a leaked HOLO_DEPLOY_LIVE stays closed.
 *   - local without the flag: registers AC-1..AC-4 and each FAILS in its
 *     first line with the named refusal (no it.skip anywhere, so no filtered
 *     run can pass green without probing).
 *
 * Run (worktree root):
 *   env HOLO_DEPLOY_LIVE=1 ./node_modules/.bin/vitest run --project integration \
 *     packages/platform/tests/integration/sprint-13/device-release-live.test.ts
 *   ./node_modules/.bin/vitest run --project integration \
 *     packages/platform/tests/integration/sprint-13/device-release-live.test.ts   # exit 1, refusals
 *   env CI=true PLATFORM_IT=1 ./node_modules/.bin/vitest run --project integration \
 *     packages/platform/tests/integration/sprint-13/device-release-live.test.ts   # 1 passed
 *
 * Evidence contract lives in .tmp/PLAT13-002/ (deploy.json, host-probe.mjs,
 * red/ and green/ host probes, apply/verify logs). The RED probe is captured
 * on the host BEFORE deploy:apply; this lane re-runs the probe live after the
 * deploy and records verified + productionTotals back into deploy.json.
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
  'PLAT13-002 device-release-live refuses to probe the production holocron host: set HOLO_DEPLOY_LIVE=1 (never in CI)';

const HERE = import.meta.dirname;
const REPO_ROOT = resolve(HERE, '../../../../..');
const EVIDENCE_DIR = resolve(REPO_ROOT, '.tmp/PLAT13-002');
const DEPLOY_JSON = resolve(EVIDENCE_DIR, 'deploy.json');
const RED_PROBE = resolve(EVIDENCE_DIR, 'red/host-probe.json');
const GREEN_PROBE = resolve(EVIDENCE_DIR, 'green/host-probe.json');
const PROBE_SCRIPT = resolve(EVIDENCE_DIR, 'host-probe.mjs');

const HOST_BUN = '/Users/holocron/.bun/bin/bun';
const HOST_DOCKER = '/usr/local/bin/docker';
const HOST_STORE = '/Users/holocron/Projects/holocron/services/platform/config/secrets.yaml';
const SERVE_URL = 'https://holocron.tail011a51.ts.net:44111';

/** The exact indexdef sprint 12's gate step 5 line (PLAT12-001). */
const SHARE_TOKEN_INDEX_DEF =
  'CREATE UNIQUE INDEX documents_share_token_live_unique ON public.documents USING btree (share_token) WHERE (share_token IS NOT NULL)';
/** The fixed refusal PLAT13-001's executor throws for every malformed cursor. */
const CURSOR_REFUSAL = 'INVALID_ARGUMENT: cursor is not a list_documents cursor';
/** The only migration files this release may carry (anything else: STOP). */
const ALLOWED_MIGRATIONS = [
  '0050_fulcrum_contract_generation.sql',
  '0051_domain_tier_uniqueness.sql',
  '0052_documents_share_token_unique.sql',
];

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

type UniqueIndexPreflight = Record<string, { predicate: string; duplicateGroups: number }>;

type DeployRecord = {
  task: string;
  sourceRevision: string;
  releaseTree: string;
  previousRevision: string;
  previousImage: string;
  previousReleaseTree: string;
  rollbackCommand: string;
  pureForwardCount: number;
  migrationDiffFiles: string[];
  migrationsAlreadyApplied: string[];
  uniqueIndexPreflight: UniqueIndexPreflight;
  redProbePath: string;
  keyFingerprints: { web: string; mcp: string };
  productionTotals: { all: number; public: number } | null;
  verified: boolean;
  deployedAt: string;
};

function readDeployJson(): DeployRecord {
  if (!existsSync(DEPLOY_JSON)) {
    throw new Error(
      `PLAT13-002 deploy.json is missing at ${DEPLOY_JSON} — the release-archive deploy has not been recorded`
    );
  }
  return JSON.parse(readFileSync(DEPLOY_JSON, 'utf8')) as DeployRecord;
}

function updateDeployJson(mutate: (record: DeployRecord) => void): DeployRecord {
  const record = readDeployJson();
  mutate(record);
  writeFileSync(DEPLOY_JSON, `${JSON.stringify(record, null, 2)}\n`);
  return record;
}

type HostProbe = {
  capturedAt: string;
  serveUrl: string;
  runningRevision: string | null;
  storeKeyNames: string[];
  keyFingerprints: { web: string; mcp: string };
  counts: { documents: number; publicDocuments: number };
  duplicateGroups: {
    documentsShareToken: number;
    domainTierVersionsMissionVersion: number;
    domainTiersVersionDomain: number;
  };
  shareTokenIndexDef: string;
  shareTokenIndexDefMatchesContract: boolean;
  mcpInitializeWeb: { status: number };
  page1: {
    mcpStatus: number;
    isError: boolean;
    hasMore: boolean | null;
    nextCursorIsNull: boolean | null;
    nextCursorPresent: boolean;
    firstId: string | null;
    totalCount: number | null;
    docCount: number | null;
  };
  page2: null | {
    mcpStatus: number;
    isError: boolean;
    firstId: string | null;
    totalCount: number | null;
  };
  sharedWalk: {
    pages: number;
    fetched: number;
    distinct: number;
    repeats: number;
    lastHasMore: boolean | null;
    lastTotalCount: number | null;
    stoppedAtCap: boolean;
    error: string | null;
  };
  forgedCursor: {
    mcpStatus: number;
    isError: boolean;
    code: string | null;
    message: string | null;
    messageMatchesFixedRefusal: boolean;
    docCount: number | null;
  };
  emptyCursor: {
    mcpStatus: number;
    isError: boolean;
    code: string | null;
    message: string | null;
    messageMatchesFixedRefusal: boolean;
    docCount: number | null;
  };
};

function readHostProbe(path: string, label: string): HostProbe {
  if (!existsSync(path)) {
    throw new Error(`PLAT13-002 ${label} host probe is missing at ${path}`);
  }
  return JSON.parse(readFileSync(path, 'utf8')) as HostProbe;
}

/**
 * Host-side leak counter — runs with bun on the host, where the key values
 * exist. Tars the laptop's .tmp/PLAT13-002 evidence, scans every file, and
 * reports how many times a real key VALUE appears. Only counts leave.
 */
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
  "const dir = mkdtempSync(join(tmpdir(), 'plat13-002-scan-'));",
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

describe('PLAT13-002 device-release-live: release-archive deploy of the sprint-13 merge SHA', () => {
  if (CI) {
    it('PLAT13-002 device-release-live gate stays closed in CI', () => {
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

  it('PLAT13-002 AC-1 the rollback target, migration set and unique-index preflight are recorded before deploy:apply', () => {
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
    // ancestor of the deployed SHA (pure-forward), and the migration set the
    // release carries is exactly the recorded one.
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
    // git prints repo-relative paths; deploy.json records the file names the
    // task names (0050_… / 0051_… / 0052_documents_share_token_unique.sql).
    const diffFiles = migrations.stdout
      .trim()
      .split('\n')
      .filter(Boolean)
      .map((path) => path.split('/').at(-1) ?? path);
    expect(diffFiles).toEqual(deploy.migrationDiffFiles);
    // Every file is one of the three named ones — anything else is a stop.
    for (const file of deploy.migrationDiffFiles) {
      expect(ALLOWED_MIGRATIONS, `${file} is an approved ride-along`).toContain(file);
    }
    // Sprint 12's PLAT12-001 migration must be in the carried set.
    expect(deploy.migrationDiffFiles).toContain('0052_documents_share_token_unique.sql');

    // The read-only duplicate preflight: 0 groups for all three unique
    // indexes, both in deploy.json and in the RED probe that fed it.
    const preflight = deploy.uniqueIndexPreflight;
    expect(Object.keys(preflight).length).toBe(3);
    expect(preflight.documents_share_token_live_unique.duplicateGroups).toBe(0);
    expect(preflight.domain_tier_versions_mission_version_uidx.duplicateGroups).toBe(0);
    expect(preflight.domain_tiers_version_domain_uidx.duplicateGroups).toBe(0);
    expect(red.duplicateGroups.documentsShareToken).toBe(0);
    expect(red.duplicateGroups.domainTierVersionsMissionVersion).toBe(0);
    expect(red.duplicateGroups.domainTiersVersionDomain).toBe(0);

    // The RED probe is the negative control: the old executor answered
    // hasMore true with nextCursor null, and the Shared walk stopped at 50.
    expect(red.page1.hasMore).toBe(true);
    expect(red.page1.nextCursorIsNull).toBe(true);
    expect(red.page1.nextCursorPresent).toBe(false);
    expect(red.sharedWalk.distinct).toBe(50);

    // The RED probe was captured strictly before the deploy.
    expect(typeof deploy.deployedAt).toBe('string');
    expect(red.capturedAt < deploy.deployedAt).toBe(true);
    expect(deploy.redProbePath).toBe('.tmp/PLAT13-002/red/host-probe.json');
  }, 180_000);

  it('PLAT13-002 AC-2 the host runs the sprint SHA, verifies live, carries the index and kept its keys', () => {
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
    expect(label).not.toBe(deploy.previousRevision);

    // A REAL deploy:verify --portable --json subprocess from the release tree.
    // (BatchMode ssh PATH omits /usr/local/bin where docker lives.)
    const verifyRes = runSsh(
      `cd ${deploy.releaseTree} && export PATH=/usr/local/bin:$PATH && ${HOST_BUN} packages/platform/src/cli/holo.ts deploy:verify --portable --json`,
      { timeoutMs: 360_000 }
    );
    expect(verifyRes.status).toBe(0);
    const report = JSON.parse(verifyRes.stdout) as {
      ok?: boolean;
      dimensions?: Array<{ ok?: boolean }>;
    };
    expect(report.ok).toBe(true);
    expect(Array.isArray(report.dimensions)).toBe(true);
    expect(report.dimensions?.length ?? 0).toBeGreaterThan(0);
    expect(report.dimensions?.every((dimension) => dimension.ok === true)).toBe(true);
    writeArtifact('cycle-1/green/deploy-verify-live.json', report);
    // deploy.json records what verify actually printed — never hardcoded.
    updateDeployJson((record) => {
      record.verified = true;
    });

    // PLAT12-001's partial unique index exists with the exact gate-step-5
    // indexdef (read-only pg_indexes read inside the green probe).
    expect(greenProbe).not.toBeNull();
    const green = greenProbe as HostProbe;
    expect(green.shareTokenIndexDef).toBe(SHARE_TOKEN_INDEX_DEF);
    expect(green.shareTokenIndexDefMatchesContract).toBe(true);

    // The store's key names and fingerprints are unchanged; both probes
    // carry the same web+mcp fingerprint pair.
    const red = readHostProbe(RED_PROBE, 'RED');
    expect(green.storeKeyNames).toEqual(red.storeKeyNames);
    expect(green.keyFingerprints).toEqual(red.keyFingerprints);
    expect(Object.keys(green.keyFingerprints).sort()).toEqual(['mcp', 'web']);
    expect(green.keyFingerprints.web).toMatch(/^.{4}….{4}$/);
    expect(green.keyFingerprints.web).not.toBe('empty');

    // Count key-value occurrences in every evidence file, ON the host where
    // the values exist: tar .tmp/PLAT13-002, pipe it over, scan every file.
    const put = runSsh('cat > /tmp/plat13-002-count.mjs', {
      input: SECRET_SCAN_SCRIPT,
      timeoutMs: 60_000,
    });
    expect(put.status).toBe(0);

    const tar = spawnSync('tar', ['-czf', '-', '-C', REPO_ROOT, '.tmp/PLAT13-002'], {
      maxBuffer: 256 * 1024 * 1024,
      timeout: 120_000,
    });
    expect(tar.status).toBe(0);
    const pipe = pipeSsh('cat > /tmp/plat13-002-evidence.tgz', tar.stdout as Buffer, 240_000);
    expect(pipe.status).toBe(0);

    const scanRes = runSsh(
      `HOLO_SECRETS_PATH=${HOST_STORE} ${HOST_BUN} /tmp/plat13-002-count.mjs /tmp/plat13-002-evidence.tgz; rc=$?; rm -f /tmp/plat13-002-count.mjs /tmp/plat13-002-evidence.tgz; exit $rc`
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
  }, 420_000);

  it("PLAT13-002 AC-3 production list_documents pages the operator's real archive", () => {
    assertDeployLive();
    const red = readHostProbe(RED_PROBE, 'RED');
    expect(greenProbe).not.toBeNull();
    const green = greenProbe as HostProbe;

    // Page one pages: hasMore true WITH a non-empty nextCursor.
    expect(green.page1.isError).toBe(false);
    expect(green.page1.hasMore).toBe(true);
    expect(green.page1.nextCursorPresent).toBe(true);
    expect(green.page1.nextCursorIsNull).toBe(false);

    // Page two moves: a different first id, the same filtered totalCount, and
    // that total is the live psql count (never the stale 2026-09-18 figure).
    expect(green.page2).not.toBeNull();
    const page2 = green.page2 as NonNullable<HostProbe['page2']>;
    expect(page2.isError).toBe(false);
    expect(page2.firstId).not.toBe(green.page1.firstId);
    expect(green.page1.totalCount).not.toBeNull();
    expect(page2.totalCount).toBe(green.page1.totalCount);
    expect(green.page1.totalCount).toBe(green.counts.documents);
    expect(green.counts.documents).toBeGreaterThanOrEqual(1785);

    // The Shared walk exhausts: every public document exactly once — the
    // psql public count distinct ids, no repeats, more than one page.
    expect(green.sharedWalk.error).toBeNull();
    expect(green.sharedWalk.repeats).toBe(0);
    expect(green.sharedWalk.distinct).toBe(green.counts.publicDocuments);
    expect(green.counts.publicDocuments).toBeGreaterThanOrEqual(66);
    expect(green.sharedWalk.distinct).toBeGreaterThan(50);
    expect(green.sharedWalk.lastHasMore).toBe(false);
    expect(green.sharedWalk.lastTotalCount).toBe(green.counts.publicDocuments);
    expect(green.sharedWalk.stoppedAtCap).toBe(false);

    // RED side of the same probe: the old executor stranded the operator at
    // 50 with a null cursor (this is what the deploy changed).
    expect(red.sharedWalk.distinct).toBe(50);
    expect(red.page1.nextCursorIsNull).toBe(true);

    // deploy.json productionTotals records the live counts.
    const updated = updateDeployJson((record) => {
      record.productionTotals = {
        all: green.counts.documents,
        public: green.counts.publicDocuments,
      };
    });
    expect(updated.productionTotals).toEqual({
      all: green.counts.documents,
      public: green.counts.publicDocuments,
    });
  }, 180_000);

  it('PLAT13-002 AC-4 a forged or empty cursor is refused on production with INVALID_ARGUMENT', () => {
    assertDeployLive();
    const red = readHostProbe(RED_PROBE, 'RED');
    expect(greenProbe).not.toBeNull();
    const green = greenProbe as HostProbe;

    for (const probe of [green.forgedCursor, green.emptyCursor]) {
      expect(probe.isError).toBe(true);
      expect(probe.code).toBe('INVALID_ARGUMENT');
      expect(probe.message).toBe(CURSOR_REFUSAL);
      expect(probe.messageMatchesFixedRefusal).toBe(true);
      expect(probe.docCount).toBe(0);
    }

    // RED side: the old executor silently returned page one for both — the
    // no-op this release removes.
    expect(red.forgedCursor.isError).toBe(false);
    expect(red.forgedCursor.docCount).toBe(1);
    expect(red.emptyCursor.isError).toBe(false);
    expect(red.emptyCursor.docCount).toBe(1);
  }, 120_000);
});
