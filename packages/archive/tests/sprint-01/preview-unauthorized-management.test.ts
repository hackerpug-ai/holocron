/**
 * DOOR-007-unauthorized-management — only a Cloudflare account credential can
 * change a client row.
 *
 * The authorized reads run under the operator's own credential: a
 * `CLOUDFLARE_API_TOKEN` read from the repository's `.env` when it has one,
 * otherwise the ambient environment (a `wrangler login`). The unauthorized runs
 * must have neither, so they point `HOME` and `XDG_CONFIG_HOME` at an empty
 * directory and unset the API-token variables: wrangler then has no stored
 * credential to fall back on, and piped stdio means it cannot open a login
 * prompt either.
 *
 * A client secret is a bearer for the door, never a management credential, so
 * the two secrets the door itself issued on a local archive are tried as tokens
 * too. None of the four runs may write a row, and the authorized `list` must read
 * line for line the same afterwards.
 *
 * The lane collects this file only under `HOLO_CLI_TARGET=preview`
 * (cli-vitest.config.ts). It fails closed: with no operator credential the first
 * authorized read fails the test instead of skipping it.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { createLocalArchive } from '../harness/door-harness';
import { holo } from '../harness/holo-cli';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ARCHIVE_DIR = path.resolve(HERE, '../..');
const REPO_ROOT = path.resolve(ARCHIVE_DIR, '../..');
const ENV_FILE = path.join(REPO_ROOT, '.env');

/** Every variable that can hand wrangler an account credential. */
const CREDENTIAL_VARIABLES = [
  'CLOUDFLARE_API_TOKEN',
  'CLOUDFLARE_API_KEY',
  'CLOUDFLARE_EMAIL',
  'CLOUDFLARE_ACCOUNT_ID',
  'WRANGLER_API_ENVIRONMENT',
] as const;

/** A run-scoped suffix, so a leaked row from an earlier run can never mask this one. */
const RUN = `${Date.now().toString(36)}-${process.pid.toString(36)}`;
const PROBE_NAMES = [
  `mgmt-probe-${RUN}-nocred`,
  `mgmt-probe-${RUN}-badtoken`,
  `mgmt-probe-${RUN}-reader`,
  `mgmt-probe-${RUN}-fulcrum`,
];

function lines(stdout: string): string[] {
  return stdout.split('\n').filter((line) => line !== '');
}

/** The one `secret:` line a real issue prints. */
function secretFrom(stdout: string): string {
  const secrets = lines(stdout).filter((line) => line.startsWith('secret: holo_'));
  expect(secrets).toHaveLength(1);
  return secrets[0].slice('secret: '.length).trim();
}

/**
 * The operator's credential, as `.env` states it when it states it. An empty
 * object means "use the ambient environment", which is the wrangler login.
 */
function operatorCredential(): Record<string, string> {
  if (!existsSync(ENV_FILE)) return {};

  const values: Record<string, string> = {};
  for (const raw of readFileSync(ENV_FILE, 'utf8').split('\n')) {
    const line = raw.trim();
    if (line === '' || line.startsWith('#')) continue;
    const separator = line.indexOf('=');
    if (separator <= 0) continue;
    const key = line
      .slice(0, separator)
      .trim()
      .replace(/^export\s+/, '');
    let value = line.slice(separator + 1).trim();
    if (value.length >= 2 && (value.startsWith('"') || value.startsWith("'"))) {
      const quote = value[0];
      if (value.endsWith(quote)) value = value.slice(1, -1);
    }
    values[key] = value;
  }

  const token = values.CLOUDFLARE_API_TOKEN ?? process.env.CLOUDFLARE_API_TOKEN;
  return token === undefined || token === '' ? {} : { CLOUDFLARE_API_TOKEN: token };
}

/** The environment of a caller that holds no account credential at all. */
function credentiallessEnvironment(emptyHome: string): Record<string, string | undefined> {
  const env: Record<string, string | undefined> = {
    HOME: emptyHome,
    XDG_CONFIG_HOME: emptyHome,
    XDG_DATA_HOME: emptyHome,
  };
  for (const name of CREDENTIAL_VARIABLES) env[name] = undefined;
  return env;
}

/** The version of the wrangler the CLI will spawn, so the evidence names it. */
function wranglerVersion(): string {
  const local = path.join(ARCHIVE_DIR, 'node_modules', '.bin', 'wrangler');
  const bin = existsSync(local) ? local : path.join(REPO_ROOT, 'node_modules', '.bin', 'wrangler');
  const result = spawnSync(bin, ['--version'], { encoding: 'utf8', timeout: 60_000 });
  return (result.stdout ?? '').trim() || (result.stderr ?? '').trim() || 'unknown';
}

describe('DOOR-007-unauthorized-management', () => {
  it('DOOR-007-unauthorized-management refuses every caller without a Cloudflare account credential', async () => {
    const operator = operatorCredential();

    // The authorized read is the fixture's own record: it must exit 0 and print
    // the door line. Without an operator credential this fails here — the test
    // never skips.
    const before = holo(['clients', 'list', '--env', 'preview'], { env: operator });
    expect(
      before.status,
      `authorized list failed (wrangler ${wranglerVersion()}): ${before.stderr}`
    ).toBe(0);
    const beforeLines = lines(before.stdout);
    expect(
      beforeLines.filter((line) => line.startsWith('door: ') && line.endsWith('/mcp'))
    ).toHaveLength(1);

    // Two real client secrets, issued by the door's own CLI on a local archive:
    // a bearer is not a management credential.
    const local = await createLocalArchive();
    let readOnlySecret: string;
    let fulcrumSecret: string;
    try {
      const reader = holo(
        ['clients', 'issue', 'probe-reader', '--scopes', 'archive:read', '--local'],
        { persistTo: local.persistTo }
      );
      expect(reader.status, reader.stderr).toBe(0);
      readOnlySecret = secretFrom(reader.stdout);

      const fulcrum = holo(
        [
          'clients',
          'issue',
          'probe-fulcrum',
          '--scopes',
          'archive:read,research:operate',
          '--local',
        ],
        { persistTo: local.persistTo }
      );
      expect(fulcrum.status, fulcrum.stderr).toBe(0);
      fulcrumSecret = secretFrom(fulcrum.stdout);
    } finally {
      local.dispose();
    }

    const emptyHome = mkdtempSync(path.join(tmpdir(), `door007-nocred-${RUN}-`));
    try {
      const attempts: Array<{ name: string; env: Record<string, string | undefined> }> = [
        // No credential, no stored login, no terminal.
        { name: PROBE_NAMES[0] as string, env: credentiallessEnvironment(emptyHome) },
        // A token that is not a token.
        {
          name: PROBE_NAMES[1] as string,
          env: { ...credentiallessEnvironment(emptyHome), CLOUDFLARE_API_TOKEN: 'not-a-token' },
        },
        // The door's own read-only client secret.
        {
          name: PROBE_NAMES[2] as string,
          env: { ...credentiallessEnvironment(emptyHome), CLOUDFLARE_API_TOKEN: readOnlySecret },
        },
        // The door's own Fulcrum client secret.
        {
          name: PROBE_NAMES[3] as string,
          env: { ...credentiallessEnvironment(emptyHome), CLOUDFLARE_API_TOKEN: fulcrumSecret },
        },
      ];

      for (const attempt of attempts) {
        const refused = holo(
          ['clients', 'issue', attempt.name, '--scopes', 'archive:read', '--env', 'preview'],
          { env: attempt.env }
        );

        expect(
          refused.status,
          `${attempt.name} was not refused (stdout: ${refused.stdout})`
        ).toBeGreaterThanOrEqual(1);
        expect(refused.stderr).toContain('Cloudflare authorization');
        expect(refused.stdout).not.toContain('secret:');
        expect(refused.stdout).not.toContain(attempt.name);
      }
    } finally {
      rmSync(emptyHome, { recursive: true, force: true });
    }

    // The authorized read is unchanged, line for line, and holds no probe row.
    const after = holo(['clients', 'list', '--env', 'preview'], { env: operator });
    expect(after.status, after.stderr).toBe(0);
    expect(lines(after.stdout)).toEqual(beforeLines);
    for (const name of PROBE_NAMES) expect(after.stdout).not.toContain(name);
  });
});
