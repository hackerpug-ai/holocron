import { execFileSync, spawnSync } from 'node:child_process';
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { expect, it } from 'vitest';
import type { JsonTestResults } from 'vitest/reporters';

const ROOT = path.resolve(import.meta.dirname, '../../../..');
const SCRIPTS = path.join(ROOT, 'packages/web/scripts');
const MISSING = [undefined, '', '  \t'];

// Both the reader and the MCP helper use fetch. Stop at request creation, before
// any bytes go out, with an exit code distinct from the expected refusal.
const NO_REQUESTS = `data:text/javascript,${encodeURIComponent(`
  import { subscribe } from 'node:diagnostics_channel';
  subscribe('undici:request:create', () => process.exit(86));
`)}`;

function expectRemedy(message: string, name: string) {
  expect(message).toContain(name);
  expect(message).toContain('Doppler project holocron, config dev');
  expect(message).not.toMatch(
    /\.env|RDR-001|handoff|create|unused-key|unused-token|ERR_ACCESS_DENIED/i
  );
}

function expectRefusal(args: string[], name: string, values: Record<string, string | undefined>) {
  // An explicit environment excludes operator credentials. Node denies child
  // processes, so neither the build nor Wrangler can run even on regression.
  const run = spawnSync(
    process.execPath,
    ['--permission', `--allow-fs-read=${SCRIPTS}`, '--import', NO_REQUESTS, ...args],
    {
      cwd: ROOT,
      encoding: 'utf8',
      env: {
        NODE_ENV: 'test',
        PATH: '',
        PUBLIC_DOCS_ORIGIN: 'http://127.0.0.1:0',
        ORIGIN_MCP_URL: 'http://127.0.0.1:0',
        ...values,
      },
      timeout: 5000,
    }
  );
  expect(run.error).toBeUndefined();
  expect(run.status, run.stderr).toBe(1);
  expect(run.stdout).toBe('');
  expectRemedy(run.stderr, name);
}

it('RDR-004-AC1 refuses promotion before starting any child process', () => {
  for (const token of MISSING) {
    expectRefusal([path.join(SCRIPTS, 'promote-web-version.mjs')], 'CANARY_TOKEN', {
      CANARY_TOKEN: token,
    });
  }
});

it.each([
  ['status', 'HOLO_KEY_MCP'],
  ['status', 'CANARY_TOKEN'],
  ['break', 'HOLO_KEY_MCP'],
  ['break', 'CANARY_TOKEN'],
  ['break', 'CANARY_DOCUMENT_ID'],
  ['restore', 'HOLO_KEY_MCP'],
  ['restore', 'CANARY_TOKEN'],
  ['restore', 'CANARY_DOCUMENT_ID'],
])('RDR-004-AC2 refuses %s before HTTP when %s is missing', (command, name) => {
  for (const value of MISSING) {
    expectRefusal([path.join(SCRIPTS, 'canary-page.mjs'), command], name, {
      HOLO_KEY_MCP: 'unused-key',
      CANARY_TOKEN: 'unused-token',
      CANARY_DOCUMENT_ID: '00000000-0000-4000-8000-000000000000',
      [name]: value,
    });
  }
});

it.each([
  'checkout',
  'primary',
])('RDR-004-AC3 both live proofs ignore the %s .env file', (location) => {
  const primary = mkdtempSync(path.join(tmpdir(), 'rdr-004-'));
  const checkout = path.join(primary, 'copy');
  const archive = path.join(checkout, 'packages/archive');
  const proofs = path.join(archive, 'tests/sprint-06');
  const bin = path.join(primary, 'bin');
  try {
    // The proofs resolve the checkout from their file paths and the primary
    // root from git rev-parse --git-common-dir. Keep both under the temp dir.
    mkdirSync(proofs, { recursive: true });
    for (const file of ['rdr-001-canary-page.e2e.test.ts', 'rdr-003-web-promotion.e2e.test.ts']) {
      copyFileSync(path.join(import.meta.dirname, file), path.join(proofs, file));
    }
    mkdirSync(path.join(checkout, 'node_modules'));
    const vitest = path.join(ROOT, 'node_modules/vitest');
    symlinkSync(vitest, path.join(checkout, 'node_modules/vitest'), 'dir');
    // Only Git is on PATH. Even if validation regresses, the proofs cannot
    // start curl, pnpm, Wrangler, the canary script or the poller.
    mkdirSync(bin);
    const gitDir = execFileSync('git', ['--exec-path'], { encoding: 'utf8' }).trim();
    symlinkSync(path.join(gitDir, 'git'), path.join(bin, 'git'));
    const env = {
      NODE_ENV: 'test',
      HOME: primary,
      PATH: bin,
      NODE_OPTIONS: `--import=${NO_REQUESTS}`,
    };
    execFileSync('git', ['init', '--template=', '-q', primary], { env });
    const commonDir = execFileSync('git', ['rev-parse', '--git-common-dir'], {
      cwd: checkout,
      env,
      encoding: 'utf8',
    });
    expect(realpathSync(path.resolve(checkout, commonDir.trim(), '..'))).toBe(
      realpathSync(primary)
    );
    writeFileSync(
      path.join(location === 'checkout' ? checkout : primary, '.env'),
      'HOLO_KEY_MCP=unused-key\nCANARY_DOCUMENT_ID=unused-id\nCANARY_TOKEN=unused-token\n'
    );

    const run = spawnSync(
      process.execPath,
      [path.join(vitest, 'vitest.mjs'), 'run', '--reporter=json'],
      {
        cwd: archive,
        encoding: 'utf8',
        env,
        timeout: 30_000,
      }
    );
    expect(run.error).toBeUndefined();
    expect(run.status, run.stderr).toBe(1);
    const report: JsonTestResults = JSON.parse(run.stdout);
    const cases = report.testResults.flatMap((file) => file.assertionResults);
    expect(cases.map((entry) => entry.title).sort()).toEqual([
      'RDR-001-AC1',
      'RDR-001-AC2',
      'RDR-001-AC3',
      'RDR-003-AC1',
      'RDR-003-AC2',
    ]);
    for (const entry of cases) {
      expect(entry.status, entry.title).toBe('failed');
      const message = entry.failureMessages?.[0]?.split('\n')[0] ?? '';
      expectRemedy(message, entry.title.startsWith('RDR-001') ? 'HOLO_KEY_MCP' : 'CANARY_TOKEN');
    }
  } finally {
    rmSync(primary, { recursive: true, force: true });
  }
});
