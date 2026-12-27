import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { expect, it } from 'vitest';

const ROOT = path.resolve(import.meta.dirname, '../../../..');
const SCRIPTS = path.join(ROOT, 'packages/web/scripts');
const MISSING = [undefined, '', '  \t'];

it('RDR-004-AC1 refuses promotion before starting any child process', () => {
  for (const token of MISSING) {
    // Node refuses any attempt to spawn a build or Wrangler, even with a logged-in CLI.
    const run = spawnSync(
      process.execPath,
      ['--permission', `--allow-fs-read=${SCRIPTS}`, path.join(SCRIPTS, 'promote-web-version.mjs')],
      {
        cwd: ROOT,
        encoding: 'utf8',
        env: { NODE_ENV: 'test', PATH: '', CANARY_TOKEN: token },
        timeout: 5000,
      }
    );
    expect(run.error).toBeUndefined();
    expect(run.status, run.stderr).toBe(1);
    expect(run.stdout).toBe('');
    expect(run.stderr).toContain('CANARY_TOKEN');
    expect(run.stderr).toContain('Doppler project holocron, config dev');
    expect(run.stderr).not.toMatch(/\.env|RDR-001|handoff|create|ERR_ACCESS_DENIED/i);
  }
});
