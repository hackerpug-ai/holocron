/**
 * Pins the fix for the defect that killed the sprint's third gate attempt: the
 * Cloudflare token refresh rotated the OAuth refresh token in memory and threw
 * the rotated one away, so the machine's wrangler config kept a spent token and
 * the next command was refused with `CF_API_AUTH`.
 *
 * Two proofs, both against real files:
 *
 * 1. **The compare-and-swap** (`persistRotatedToken`) — a second refresh whose
 *    file already holds a different `refresh_token` must not write, and a
 *    matching one must. Real files in a temp directory, no mocks.
 * 2. **The real refresh** — the machine's own wrangler config is refreshed in
 *    place, through the same `refreshStoredToken` the client calls, with the
 *    token `storedWranglerToken()` reads and the `path` it carries. The real file
 *    must then hold a different `oauth_token` and a different `refresh_token`,
 *    `expiration_time` must move forward, the mode must be `0600`, every other
 *    line must be byte-identical, and a real `wrangler whoami` must answer
 *    logged-in.
 *
 * Why the real file and not a copy: Cloudflare rotates the refresh token
 * server-side, so a refresh spends the token for the machine whichever file it
 * was read from. Refreshing a copy therefore logged the machine out — the copy
 * held the rotated token and the real file kept the spent one — and the next run
 * of this test was refused. The fix under test is exactly the write-back, so the
 * proof drives it against the file the client reads and leaves the machine
 * holding the rotated token. The old values are spent and are never restored.
 *
 * A refused refresh is a failure, not a skip: it means the stored token is
 * already spent (a previous run of the copy-based test spent it) and the machine
 * is logged out. The failure names the repair, `wrangler login`.
 *
 * Skipped only when no real credential exists on this machine.
 */
import { spawnSync } from 'node:child_process';
import {
  existsSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { afterAll, describe, expect, it } from 'vitest';

import {
  persistRotatedToken,
  refreshStoredToken,
  storedWranglerToken,
} from '../../src/migrate/load/cf-api.ts';

const HERE = dirname(fileURLToPath(import.meta.url));
/** tests/unit → tests → platform → packages → repo root. */
const REPO_ROOT = resolve(HERE, '../../../..');
const WRANGLER_BIN = join(REPO_ROOT, 'node_modules', '.bin', 'wrangler');

/** The three values a refresh rewrites. Every other line must survive. */
const ROTATED_KEYS = ['oauth_token', 'refresh_token', 'expiration_time'] as const;

/** One `key = "value"` value, read the way the client reads it. */
function tomlString(text: string, key: string): string | undefined {
  return new RegExp(`^${key}\\s*=\\s*"([^"]*)"\\s*$`, 'm').exec(text)?.[1];
}

/** Every line that is not one of the three rotated values, in order. */
function otherLines(text: string): string[] {
  return text
    .split('\n')
    .filter((line) => !ROTATED_KEYS.some((key) => new RegExp(`^${key}\\s*=`).test(line)));
}

/** The key order of the file, so a rewrite cannot reorder it. */
function keyOrder(text: string): string[] {
  return text
    .split('\n')
    .map((line) => /^([A-Za-z0-9_]+)\s*=/.exec(line)?.[1])
    .filter((key): key is string => key !== undefined);
}

/** The machine's own wrangler config, in the order the CLI looks for it. */
function realWranglerConfig(): string | undefined {
  const candidates: string[] = [];
  const xdg = process.env.XDG_CONFIG_HOME;
  if (xdg !== undefined && xdg !== '')
    candidates.push(join(xdg, '.wrangler', 'config', 'default.toml'));
  candidates.push(join(homedir(), '.wrangler', 'config', 'default.toml'));
  candidates.push(join(homedir(), 'Library', 'Preferences', '.wrangler', 'config', 'default.toml'));
  for (const path of candidates) {
    if (!existsSync(path)) continue;
    const text = readFileSync(path, 'utf8');
    if (
      tomlString(text, 'oauth_token') !== undefined &&
      tomlString(text, 'refresh_token') !== undefined
    ) {
      return path;
    }
  }
  return undefined;
}

/** A config file the operator supplied, else the machine's own. */
const sourceConfig = realWranglerConfig();
const hasRealCredential = sourceConfig !== undefined && existsSync(sourceConfig);

/** Every temp root this file made, removed at the end. */
const roots: string[] = [];

function tempRoot(): string {
  const root = mkdtempSync(join(tmpdir(), 'cf-token-persist-'));
  roots.push(root);
  return root;
}

/** A config file with the shape wrangler writes, for the compare-and-swap. */
const SAMPLE_CONFIG = [
  'oauth_token = "access-before"',
  'expiration_time = "2026-01-01T00:00:00.000Z"',
  'refresh_token = "refresh-before"',
  'scopes = [ "user:read", "offline_access" ]',
  '',
].join('\n');

afterAll(() => {
  for (const root of roots) rmSync(root, { recursive: true, force: true });
});

describe('persistRotatedToken — the compare-and-swap', () => {
  it('writes the rotated values when the file still holds the consumed refresh token', () => {
    const root = tempRoot();
    const path = join(root, 'default.toml');
    writeFileSync(path, SAMPLE_CONFIG, { mode: 0o600 });

    persistRotatedToken(path, 'refresh-before', {
      token: 'access-after',
      refreshToken: 'refresh-after',
      expiresAt: Date.parse('2026-02-02T03:04:05.678Z'),
    });

    const after = readFileSync(path, 'utf8');
    expect(tomlString(after, 'oauth_token')).toBe('access-after');
    expect(tomlString(after, 'refresh_token')).toBe('refresh-after');
    expect(tomlString(after, 'expiration_time')).toBe('2026-02-02T03:04:05.678Z');
    // Every other line, and the key order, survive byte for byte.
    expect(otherLines(after)).toEqual(otherLines(SAMPLE_CONFIG));
    expect(keyOrder(after)).toEqual(keyOrder(SAMPLE_CONFIG));
    expect(statSync(path).mode & 0o777).toBe(0o600);
  });

  it('does not write when the file already holds a different refresh token', () => {
    const root = tempRoot();
    const path = join(root, 'default.toml');
    // Another writer (wrangler itself) refreshed first: the file moved on.
    const alreadyRotated = SAMPLE_CONFIG.replace('refresh-before', 'refresh-someone-else');
    writeFileSync(path, alreadyRotated, { mode: 0o600 });

    persistRotatedToken(path, 'refresh-before', {
      token: 'access-after',
      refreshToken: 'refresh-after',
      expiresAt: Date.parse('2026-02-02T03:04:05.678Z'),
    });

    // Not clobbered: the other writer's token is still the one on disk.
    expect(readFileSync(path, 'utf8')).toBe(alreadyRotated);
  });

  it('leaves no temp file behind and never throws when the file cannot be written', () => {
    const root = tempRoot();
    const missing = join(root, 'no-such-dir', 'default.toml');

    expect(() =>
      persistRotatedToken(missing, 'refresh-before', {
        token: 'access-after',
        refreshToken: 'refresh-after',
        expiresAt: Date.now() + 3_600_000,
      })
    ).not.toThrow();

    const path = join(root, 'default.toml');
    writeFileSync(path, SAMPLE_CONFIG, { mode: 0o600 });
    persistRotatedToken(path, 'refresh-before', {
      token: 'access-after',
      refreshToken: 'refresh-after',
      expiresAt: Date.now() + 3_600_000,
    });
    // The atomic write's temp file is renamed away, never left in the directory.
    expect(readdirSync(root)).toEqual(['default.toml']);
  });
});

describe.skipIf(!hasRealCredential)('refreshStoredToken — the real token endpoint', () => {
  it('rotates the token, writes it back to the file it read, and wrangler still answers', async () => {
    const source = sourceConfig as string;
    const before = readFileSync(source, 'utf8');
    const oldAccess = tomlString(before, 'oauth_token') as string;
    const oldRefresh = tomlString(before, 'refresh_token') as string;
    const oldExpiry = Date.parse(tomlString(before, 'expiration_time') ?? '');

    // The token the client itself would use, and the file it came from.
    const stored = storedWranglerToken();
    expect(stored).not.toBeNull();
    if (stored === null) throw new Error('no stored token to refresh');
    // The path travels with the token, so the refresh knows where to write.
    expect(stored.path).toBe(source);
    expect(stored.refreshToken).toBe(oldRefresh);

    const rotated = await refreshStoredToken(stored);
    if (rotated === null) {
      // Not a skip: a refused refresh means the stored token is already spent,
      // so the machine is logged out and every later command is refused too.
      throw new Error(
        `Cloudflare refused the stored refresh token in ${source}: it is already spent ` +
          `(a previous refresh consumed it), so this machine is logged out. ` +
          `Run \`wrangler login\` to issue a fresh one, then re-run this test.`
      );
    }

    const after = readFileSync(source, 'utf8');
    const newAccess = tomlString(after, 'oauth_token') as string;
    const newRefresh = tomlString(after, 'refresh_token') as string;

    // The rotated values are on disk, not just in memory.
    expect(newAccess).toBe(rotated.token);
    expect(newRefresh).toBe(rotated.refreshToken);
    // Both rotated: the access token and the refresh token are new.
    expect(newAccess).not.toBe(oldAccess);
    expect(newRefresh).not.toBe(oldRefresh);
    // The spent token is gone.
    expect(after).not.toContain(oldRefresh);
    // The expiry moved forward, in wrangler's own shape.
    const newExpiry = Date.parse(tomlString(after, 'expiration_time') ?? '');
    expect(newExpiry).toBeGreaterThan(oldExpiry);
    expect(tomlString(after, 'expiration_time')).toMatch(
      /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/
    );
    // Mode 0600, and every other line byte for byte — `scopes` included.
    expect(statSync(source).mode & 0o777).toBe(0o600);
    expect(otherLines(after)).toEqual(otherLines(before));
    expect(keyOrder(after)).toEqual(keyOrder(before));

    // A real wrangler, reading the machine's own config, still answers logged in.
    const whoami = spawnSync(WRANGLER_BIN, ['whoami'], {
      cwd: REPO_ROOT,
      env: { ...process.env, CI: '1', WRANGLER_SEND_METRICS: 'false' },
      encoding: 'utf8',
      timeout: 120_000,
    });
    const output = `${whoami.stdout}${whoami.stderr}`;
    // eslint-disable-next-line no-console -- the transcript is the proof.
    console.log(`wrangler whoami (exit ${String(whoami.status)}):\n${output}`);
    expect(whoami.status).toBe(0);
    expect(output).toMatch(/You are logged in/);
    expect(output).not.toMatch(/not logged in|Authentication error/i);

    // The old values are spent, so nothing is restored: the file now holds the
    // rotated token, which is exactly what the fix is for.
  }, 180_000);
});
