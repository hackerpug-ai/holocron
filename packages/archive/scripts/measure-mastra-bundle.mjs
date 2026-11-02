#!/usr/bin/env node
/**
 * DOOR-024 — measure a minimal Mastra Worker against the two Cloudflare limits
 * the PRD's risk 4 leaves open: the 10 MiB compressed bundle cap and the one
 * second global-scope startup limit.
 *
 * Everything here is real. The packages come from the npm registry at the
 * versions the platform pins, the bundle comes from the pinned wrangler's own
 * `deploy --dry-run --outdir`, the startup figure is the CLI's own
 * `Worker Startup Time` line from a real deploy against the operator's account,
 * and the Worker is deleted before this process exits.
 *
 * Nothing is installed into the repository: the whole project lives in a
 * `mkdtemp` directory under `os.tmpdir()`, so packages/archive/package.json and
 * pnpm-lock.yaml are never touched. The archive's own wrangler.jsonc is only
 * READ, for the account id, the compatibility date and the preview D1 binding.
 *
 * Usage:
 *   node packages/archive/scripts/measure-mastra-bundle.mjs
 *
 * Environment:
 *   DOOR024_EVIDENCE     evidence JSON path (default .tmp/DOOR-024/mastra-bundle.json)
 *   DOOR024_KEEP_SCRATCH 1 keeps the temp directory for inspection
 *   WRANGLER_BIN         explicit wrangler binary (default: the workspace pin)
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import zlib from 'node:zlib';

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const PACKAGE_DIR = path.resolve(SCRIPT_DIR, '..');
const REPO_ROOT = path.resolve(PACKAGE_DIR, '..', '..');
const ARCHIVE_CONFIG = path.join(PACKAGE_DIR, 'wrangler.jsonc');
const EVIDENCE_PATH = process.env.DOOR024_EVIDENCE
  ? path.resolve(process.env.DOOR024_EVIDENCE)
  : path.join(REPO_ROOT, '.tmp', 'DOOR-024', 'mastra-bundle.json');

/** The platform's pin (packages/platform/package.json) and the versions that fit it. */
const MASTRA_CORE = '1.50.1';
const MASTRA_D1_STORE = '1.1.1';
const MASTRA_DEPLOYER = '1.2.6';
const ZOD = '4.4.3';

/** The two limits: 10 MiB compressed upload and one second of global-scope startup. */
const GZIP_CAP_BYTES = 10 * 1024 * 1024;
const STARTUP_LIMIT_MS = 1000;

const THROWAWAY_PREFIX = 'holocron-mastra-measure';

// Built from a char code so the escape sequence never appears in the source:
// biome rejects a control character written into a regex literal.
const ANSI = new RegExp(`${String.fromCharCode(27)}\\[[0-9;]*m`, 'g');

function clean(text) {
  return String(text ?? '').replace(ANSI, '');
}

function run(file, args, cwd, timeoutMs = 300_000) {
  const result = spawnSync(file, args, {
    cwd,
    encoding: 'utf8',
    timeout: timeoutMs,
    // A CLI that stops to ask a question must fail the run, not stall it.
    stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, CI: '1', WRANGLER_SEND_METRICS: 'false', NO_COLOR: '1' },
  });
  const output = `${clean(result.stdout)}${clean(result.stderr)}`;
  if (result.error) {
    return { code: -1, output: `${output}${result.error.message}`, stdout: '', stderr: '' };
  }
  return {
    code: typeof result.status === 'number' ? result.status : -1,
    output,
    stdout: clean(result.stdout),
    stderr: clean(result.stderr),
  };
}

/** wrangler.jsonc is JSONC: comments on their own lines, no block comments. */
function readJsonc(file) {
  const raw = fs.readFileSync(file, 'utf8');
  const stripped = raw
    .split('\n')
    .filter((line) => !line.trimStart().startsWith('//'))
    .join('\n')
    .replace(/,(\s*[}\]])/g, '$1');
  return JSON.parse(stripped);
}

/**
 * The pinned wrangler this package installs, then the workspace-hoisted binary,
 * then PATH. The version that answered is what the evidence records, so a run
 * under a stray global wrangler is visible instead of silent.
 */
function resolveWranglerBin() {
  const candidates = [
    process.env.WRANGLER_BIN,
    path.join(PACKAGE_DIR, 'node_modules', '.bin', 'wrangler'),
    path.join(REPO_ROOT, 'node_modules', '.bin', 'wrangler'),
  ].filter(Boolean);
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) return candidate;
  }
  return 'wrangler';
}

function installedVersion(dir, name) {
  const manifest = path.join(dir, 'node_modules', name, 'package.json');
  if (!fs.existsSync(manifest)) return null;
  return JSON.parse(fs.readFileSync(manifest, 'utf8')).version ?? null;
}

function parseWranglerSize(output) {
  const match = /Total Upload:\s*([\d.]+)\s*KiB\s*\/\s*gzip:\s*([\d.]+)\s*KiB/i.exec(output);
  if (!match) return null;
  return {
    uploadBytes: Math.round(Number(match[1]) * 1024),
    gzipBytes: Math.round(Number(match[2]) * 1024),
  };
}

function parseStartupMs(output) {
  const match = /Worker Startup Time:\s*([\d.]+)\s*ms/i.exec(output);
  return match ? Math.round(Number(match[1])) : null;
}

/** gzip each file wrangler actually uploads: the entry module and any wasm. */
function measureOutdir(outdir) {
  const files = [];
  for (const name of fs.readdirSync(outdir).sort()) {
    if (name.endsWith('.map') || name.toLowerCase() === 'readme.md') continue;
    const bytes = fs.readFileSync(path.join(outdir, name));
    files.push({
      name,
      bytes: bytes.length,
      gzipBytes: zlib.gzipSync(bytes, { level: 9 }).length,
    });
  }
  return {
    files,
    uncompressedBytes: files.reduce((total, entry) => total + entry.bytes, 0),
    gzipBytes: files.reduce((total, entry) => total + entry.gzipBytes, 0),
  };
}

const WORKER_ENTRY = `import { Mastra } from '@mastra/core';
import { Agent } from '@mastra/core/agent';
import { D1Store } from '@mastra/cloudflare-d1';

// The smallest Worker that boots Mastra: one agent registered on one Mastra
// instance, constructed at module scope so the deploy's startup figure covers
// the boot that matters. The D1 store is constructed per request because a
// Worker's bindings only exist inside a handler.
export const agent = new Agent({
  id: 'door024-mastra-measure',
  name: 'Door 024 Mastra measure',
  instructions: 'Answer with the single word ok.',
  model: 'openai/gpt-4o-mini',
});

export const mastra = new Mastra({ agents: { measure: agent } });

export default {
  async fetch(_request, env) {
    const storage = new D1Store({ id: 'door024-mastra-measure', binding: env.DB });
    return Response.json({
      booted: Boolean(mastra.getAgent('measure')),
      storage: storage.constructor.name,
    });
  },
};
`;

function writeEvidence(evidence) {
  fs.mkdirSync(path.dirname(EVIDENCE_PATH), { recursive: true });
  fs.writeFileSync(EVIDENCE_PATH, `${JSON.stringify(evidence, null, 2)}\n`);
}

function main() {
  const archiveConfig = readJsonc(ARCHIVE_CONFIG);
  const previewDatabase = archiveConfig.env?.preview?.d1_databases?.[0];
  const wranglerBin = resolveWranglerBin();
  const wranglerVersionRun = run(wranglerBin, ['--version'], REPO_ROOT, 60_000);
  const wranglerVersion = wranglerVersionRun.stdout.trim().split('\n').pop() ?? '';

  const scratchDir = fs.mkdtempSync(path.join(os.tmpdir(), 'door024-mastra-'));
  const workerName = `${THROWAWAY_PREFIX}-${Date.now()}`;
  const measuredAt = new Date().toISOString();
  const date = measuredAt.slice(0, 10);

  const evidence = {
    task: 'DOOR-024',
    measuredAt,
    date,
    scratchDir,
    repoRoot: REPO_ROOT,
    node: process.version,
    versions: {
      '@mastra/core': MASTRA_CORE,
      '@mastra/deployer-cloudflare': MASTRA_DEPLOYER,
      '@mastra/cloudflare-d1': MASTRA_D1_STORE,
      zod: ZOD,
      wrangler: wranglerVersion,
    },
    limits: { gzipCapBytes: GZIP_CAP_BYTES, startupLimitMs: STARTUP_LIMIT_MS },
    worker: {
      name: workerName,
      deleted: false,
      deploymentsListExitCode: null,
      deploymentsListError: null,
    },
    bundle: null,
    startup: { deployed: false, workerStartupMs: null, limitMs: STARTUP_LIMIT_MS, error: null },
    verdict: null,
    error: null,
  };
  // Write the name down before anything is deployed, so a crash still leaves a
  // recognisable leftover to clean up instead of an anonymous Worker.
  writeEvidence(evidence);

  let deployAttempted = false;
  let failure = null;

  try {
    // 1. A scratch project in the OS temp dir — never in the repository.
    fs.mkdirSync(path.join(scratchDir, 'src'), { recursive: true });
    fs.writeFileSync(
      path.join(scratchDir, 'package.json'),
      `${JSON.stringify(
        {
          name: 'door024-mastra-measure',
          private: true,
          version: '1.0.0',
          type: 'module',
          dependencies: {
            '@mastra/core': MASTRA_CORE,
            '@mastra/deployer-cloudflare': MASTRA_DEPLOYER,
            '@mastra/cloudflare-d1': MASTRA_D1_STORE,
            zod: ZOD,
          },
        },
        null,
        2
      )}\n`
    );
    fs.writeFileSync(path.join(scratchDir, 'src', 'index.js'), WORKER_ENTRY);
    const probeConfig = {
      name: workerName,
      main: 'src/index.js',
      compatibility_date: archiveConfig.compatibility_date,
      compatibility_flags: ['nodejs_compat'],
      account_id: archiveConfig.account_id,
      workers_dev: true,
      ...(previewDatabase
        ? {
            d1_databases: [
              {
                binding: 'DB',
                database_name: previewDatabase.database_name,
                database_id: previewDatabase.database_id,
              },
            ],
          }
        : {}),
    };
    fs.writeFileSync(
      path.join(scratchDir, 'wrangler.jsonc'),
      `${JSON.stringify(probeConfig, null, 2)}\n`
    );

    // 2. The real registry install, at the pinned versions. --legacy-peer-deps
    //    because the deployer's optional wrangler peer drags a workers-types
    //    major that conflicts with its own transitive copy; the four packages
    //    this measurement needs are pinned exactly, so peer auto-install adds
    //    nothing but a resolution error.
    const install = run(
      'npm',
      [
        'install',
        '--no-audit',
        '--no-fund',
        '--ignore-scripts',
        '--legacy-peer-deps',
        '--loglevel',
        'error',
      ],
      scratchDir,
      600_000
    );
    evidence.install = {
      command: 'npm install --no-audit --no-fund --ignore-scripts --legacy-peer-deps',
      exitCode: install.code,
      resolved: {
        '@mastra/core': installedVersion(scratchDir, '@mastra/core'),
        '@mastra/deployer-cloudflare': installedVersion(scratchDir, '@mastra/deployer-cloudflare'),
        '@mastra/cloudflare-d1': installedVersion(scratchDir, '@mastra/cloudflare-d1'),
      },
    };
    if (install.code !== 0) throw new Error(`npm install failed\n${install.output.slice(-4000)}`);

    // 3. The gzipped size, from wrangler's own bundler.
    const outdir = path.join(scratchDir, 'dist');
    const dryRun = run(
      wranglerBin,
      ['deploy', '--dry-run', '--outdir', outdir, '--config', 'wrangler.jsonc'],
      scratchDir,
      300_000
    );
    const reported = parseWranglerSize(dryRun.output);
    if (dryRun.code !== 0) {
      throw new Error(`wrangler deploy --dry-run failed\n${dryRun.output.slice(-4000)}`);
    }
    if (!reported || !fs.existsSync(outdir)) {
      throw new Error(`wrangler deploy --dry-run printed no size\n${dryRun.output.slice(-4000)}`);
    }
    const measured = measureOutdir(outdir);
    evidence.bundle = {
      gzipBytes: measured.gzipBytes,
      uncompressedBytes: measured.uncompressedBytes,
      files: measured.files,
      wranglerReportedGzipBytes: reported.gzipBytes,
      wranglerReportedUploadBytes: reported.uploadBytes,
      outdir,
      dryRunExitCode: dryRun.code,
      dryRunSizeLine:
        dryRun.output
          .split('\n')
          .find((line) => /Total Upload/i.test(line))
          ?.trim() ?? null,
    };
    writeEvidence(evidence);

    // 4. One real deploy, for Cloudflare's own startup verdict.
    deployAttempted = true;
    const deploy = run(wranglerBin, ['deploy', '--config', 'wrangler.jsonc'], scratchDir, 300_000);
    evidence.startup.deployExitCode = deploy.code;
    evidence.startup.deployOutput = deploy.output
      .split('\n')
      .map((line) => line.trim())
      .filter((line) => /Startup|Uploaded|Deployed|startup|Error/i.test(line))
      .slice(-12);
    if (deploy.code === 0) {
      evidence.startup.deployed = true;
      evidence.startup.workerStartupMs = parseStartupMs(deploy.output);
    } else {
      evidence.startup.deployed = false;
      evidence.startup.error = deploy.output.slice(-4000);
    }
    writeEvidence(evidence);
  } catch (error) {
    failure = error;
    evidence.error = String(error?.message ?? error);
  } finally {
    // 5. Never leave the throwaway deployed — whatever happened above.
    if (deployAttempted || evidence.startup.deployed) {
      const deleted = run(wranglerBin, ['delete', '--name', workerName], REPO_ROOT, 180_000);
      evidence.worker.deleteExitCode = deleted.code;
      evidence.worker.deleteOutput = deleted.output
        .split('\n')
        .map((line) => line.trim())
        .filter((line) => line.length > 0)
        .slice(-4);
      // A Worker Cloudflare refused at deploy time never existed to delete; the
      // API answers 10007, which is the same end state as a confirmed delete.
      evidence.worker.deleted =
        /Successfully deleted/i.test(deleted.output) ||
        /does not exist|10007/i.test(deleted.output);
      if (!evidence.worker.deleted && !failure) {
        failure = new Error(`wrangler delete did not confirm\n${deleted.output.slice(-2000)}`);
        evidence.error = failure.message;
      }
    }

    // 6. Read Cloudflare's state back: a deleted Worker answers 10007.
    const listed = run(
      wranglerBin,
      ['deployments', 'list', '--name', workerName],
      REPO_ROOT,
      120_000
    );
    evidence.worker.deploymentsListExitCode = listed.code;
    evidence.worker.deploymentsListError =
      listed.output
        .split('\n')
        .map((line) => line.trim())
        .filter((line) => /does not exist|10007|error/i.test(line))
        .slice(0, 2)
        .join(' ') || null;

    const keepScratch = process.env.DOOR024_KEEP_SCRATCH === '1';
    evidence.scratchKept = keepScratch;
    const fitsSize = evidence.bundle && evidence.bundle.gzipBytes <= GZIP_CAP_BYTES;
    const fitsStartup =
      evidence.startup.deployed === true &&
      (evidence.startup.workerStartupMs === null ||
        evidence.startup.workerStartupMs < STARTUP_LIMIT_MS);
    evidence.verdict =
      fitsSize && fitsStartup ? 'fits beside the door' : 'needs its own holocron-mastra Worker';
    writeEvidence(evidence);

    if (!failure && evidence.worker.deploymentsListExitCode !== 1) {
      failure = new Error(
        `the throwaway Worker is still visible to the account\n${evidence.worker.deploymentsListError ?? ''}`
      );
      evidence.error = failure.message;
      writeEvidence(evidence);
    }

    if (!keepScratch) {
      fs.rmSync(scratchDir, { recursive: true, force: true });
    }

    // 7. A short, secret-free summary on stdout — the captured evidence form.
    console.log('[DOOR-024] mastra bundle measurement');
    console.log(
      `[DOOR-024] measuredAt=${measuredAt} node=${process.version} wrangler=${wranglerVersion}`
    );
    console.log(
      `[DOOR-024] versions: @mastra/core=${evidence.versions['@mastra/core']} @mastra/cloudflare-d1=${evidence.versions['@mastra/cloudflare-d1']} @mastra/deployer-cloudflare=${evidence.versions['@mastra/deployer-cloudflare']}`
    );
    if (evidence.bundle) {
      console.log(
        `[DOOR-024] gzipBytes=${evidence.bundle.gzipBytes} uncompressedBytes=${evidence.bundle.uncompressedBytes} wranglerGzipBytes=${evidence.bundle.wranglerReportedGzipBytes} cap=${GZIP_CAP_BYTES}`
      );
      console.log(`[DOOR-024] ${evidence.bundle.dryRunSizeLine ?? 'no size line'}`);
    }
    console.log(
      `[DOOR-024] startup: deployed=${evidence.startup.deployed} workerStartupMs=${evidence.startup.workerStartupMs} limit=${STARTUP_LIMIT_MS} error=${evidence.startup.error ? 'recorded' : 'none'}`
    );
    console.log(
      `[DOOR-024] worker=${workerName} deleted=${evidence.worker.deleted} deploymentsListExitCode=${evidence.worker.deploymentsListExitCode}`
    );
    console.log(`[DOOR-024] scratchDir=${scratchDir} kept=${keepScratch}`);
    console.log(`[DOOR-024] verdict=${evidence.verdict}`);
    console.log(`[DOOR-024] evidence=${EVIDENCE_PATH}`);
    if (failure) {
      console.log(`[DOOR-024] FAILED: ${evidence.error ?? failure.message}`);
    }
  }

  if (failure) {
    process.exitCode = 1;
  }
}

main();
