import { spawnSync } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const PACKAGE_DIR = path.resolve(import.meta.dirname, '../..');
const SCRIPT = 'scripts/promote-archive.mjs';
// Keep operator credentials out of the tests. Even the real Wrangler status
// command can only address an unused loopback port.
const OFFLINE_ENV = {
  NODE_ENV: 'test',
  PATH: process.env.PATH,
  CLOUDFLARE_API_BASE_URL: 'http://127.0.0.1:0',
  CLOUDFLARE_API_TOKEN: 'not-a-token',
  CLOUDFLARE_ACCOUNT_ID: '0'.repeat(32),
};

function promote(...args: string[]) {
  const run = spawnSync(process.execPath, [SCRIPT, ...args], {
    cwd: PACKAGE_DIR,
    encoding: 'utf8',
    env: { ...OFFLINE_ENV, PROMOTE_KEY: 'not-a-key' },
    timeout: 30_000,
  });
  expect(run.error).toBeUndefined();
  expect(`${run.stdout}${run.stderr}`).not.toContain('not-a-key');
  return { status: run.status, output: `${run.stdout}${run.stderr}` };
}

describe('the archive promotion key', () => {
  it.each([
    ['explicit key only', 'unused-explicit', undefined, false],
    ['Doppler key only', undefined, 'unused-fallback', true],
    ['blank explicit key', '  \t', 'unused-fallback', true],
    ['both keys', 'unused-explicit', 'unused-fallback', false],
  ] as const)('passes the key check with %s', (_, explicit, fallback, readsFallback) => {
    // Stop at target resolution, before child environments are assembled.
    // Node traces variable names only, so we can see which key won without
    // exposing either value or changing the script to make it importable.
    const run = spawnSync(
      process.execPath,
      ['--trace-env', '--permission', `--allow-fs-read=${PACKAGE_DIR}`, SCRIPT, '--env', 'previw'],
      {
        cwd: PACKAGE_DIR,
        encoding: 'utf8',
        env: { NODE_ENV: 'test', PROMOTE_KEY: explicit, HOLO_KEY_PROMOTION: fallback },
        timeout: 5000,
      }
    );
    expect(run.error).toBeUndefined();
    expect(run.status).toBe(2);
    expect(run.stdout).toBe('');
    expect(run.stderr).toContain('names no Worker for --env previw');
    expect(run.stderr).toContain('get "PROMOTE_KEY"');
    expect(run.stderr.includes('get "HOLO_KEY_PROMOTION"')).toBe(readsFallback);
    expect(run.stderr).not.toMatch(/unused-explicit|unused-fallback/);
  });

  it.each([
    undefined,
    '',
    '  \t',
  ])('ignores .env if both keys are %j and refuses before Wrangler', (value) => {
    const root = mkdtempSync(path.join(realpathSync(tmpdir()), 'dpl-001-'));
    const archive = path.join(root, 'packages/archive');
    try {
      cpSync(path.join(PACKAGE_DIR, 'scripts'), path.join(archive, 'scripts'), { recursive: true });
      writeFileSync(path.join(root, '.env'), 'HOLO_KEY_PROMOTION=unused-file\n');
      const run = spawnSync(process.execPath, ['--permission', `--allow-fs-read=${root}`, SCRIPT], {
        cwd: archive,
        encoding: 'utf8',
        env: { NODE_ENV: 'test', PROMOTE_KEY: value, HOLO_KEY_PROMOTION: value },
        timeout: 5000,
      });
      expect(run.error).toBeUndefined();
      expect(run.status).toBe(2);
      expect(run.stdout).toBe('');
      expect(run.stderr).toContain('PROMOTE_KEY');
      expect(run.stderr).toContain('HOLO_KEY_PROMOTION');
      expect(run.stderr).toContain('Doppler project holocron, config dev');
      expect(run.stderr).not.toMatch(/\.env|unused-file|deployments status/);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});

it('deploy and promote run the same gate and refuse missing keys on either stack', () => {
  const { scripts } = JSON.parse(readFileSync(path.join(PACKAGE_DIR, 'package.json'), 'utf8'));
  // Check the entry points before invoking either, even on a regression.
  expect(scripts.promote).toBe(`node ${SCRIPT}`);
  expect(scripts.deploy).toBe(scripts.promote);
  expect(Object.values(scripts).join('\n')).not.toMatch(/\bwrangler\s+deploy\b/);
  for (const command of ['promote', 'deploy']) {
    for (const args of [[], ['--', '--env', 'preview']]) {
      const run = spawnSync('pnpm', ['run', command, ...args], {
        cwd: PACKAGE_DIR,
        encoding: 'utf8',
        env: OFFLINE_ENV,
        timeout: 10_000,
      });
      expect(run.error).toBeUndefined();
      expect(run.status).toBe(2);
      expect(run.stderr).toContain('no promotion key');
      expect(run.stderr).toContain('Doppler project holocron, config dev');
    }
  }
});

describe('the Worker a promotion targets', () => {
  it.each([
    [['--env', 'preview'], 'holocron-archive-preview'],
    [['--env', 'rehearsal'], 'holocron-archive-rehearsal'],
    [['--env', 'preview', '--name', 'hm-ship-abc123'], 'hm-ship-abc123'],
    [[], 'holocron-archive'],
  ])(
    '%j targets %s',
    (args, worker) => {
      const { status, output } = promote(...args);
      expect(output).toContain(`deployments status --name ${worker} exited`);
      expect(status).toBe(1);
    },
    60_000
  );

  it('refuses an environment the config does not name', () => {
    const { status, output } = promote('--env', 'previw');
    expect(output).toContain('previw');
    expect(output).not.toContain('deployments status');
    expect(status).toBe(2);
  });
});
