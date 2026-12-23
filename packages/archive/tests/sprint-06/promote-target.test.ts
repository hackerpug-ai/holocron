import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const PACKAGE_DIR = path.resolve(import.meta.dirname, '../..');

/** Runs the real script with credentials Cloudflare refuses, so nothing can be deployed. */
function promote(...args: string[]) {
  const run = spawnSync('node', ['scripts/promote-archive.mjs', ...args], {
    cwd: PACKAGE_DIR,
    encoding: 'utf8',
    env: {
      ...process.env,
      CLOUDFLARE_API_TOKEN: 'not-a-token',
      CLOUDFLARE_ACCOUNT_ID: '0'.repeat(32),
      PROMOTE_KEY: 'not-a-key',
    },
  });
  return { status: run.status, output: `${run.stdout}${run.stderr}` };
}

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
