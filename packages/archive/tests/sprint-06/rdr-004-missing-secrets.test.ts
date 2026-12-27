import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { expect, it } from 'vitest';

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
