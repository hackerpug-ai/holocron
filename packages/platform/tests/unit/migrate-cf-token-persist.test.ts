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
 * 2. **The real refresh** — the machine's own wrangler config is copied to a
 *    temp directory, `XDG_CONFIG_HOME` is pointed at that copy, and the real
 *    refresh path is called with the real refresh token. The copy must then hold
 *    the rotated `oauth_token` and `refresh_token`, the old refresh token must be
 *    gone, `expiration_time` must move forward, the mode must be `0600`, every
 *    other line must be byte-identical, and a real `wrangler whoami` against the
 *    same directory must answer logged-in.
 *
 * Why `XDG_CONFIG_HOME` and not `WRANGLER_HOME`: wrangler 4.127.1 resolves its
 * config directory from `XDG_CONFIG_HOME` (falling back to
 * `~/Library/Preferences` on macOS) and never reads `WRANGLER_HOME` — measured in
 * its own `wrangler-dist/cli.js`. `wranglerConfigPaths()` honours both, so
 * `XDG_CONFIG_HOME` is the one variable that points the client AND the CLI at
 * the same file. Pointing only `WRANGLER_HOME` would leave `wrangler whoami`
 * reading the real config, which would make the last assertion a fiction.
 *
 * Why the real file is restored afterwards: Cloudflare rotates the refresh token
 * server-side, so spending it from a copy spends it for the machine too. The
 * rotated copy is therefore written back over the real config once the
 * assertions are done — the same write the fix performs — so running this test
 * does not log the machine out. Set `CF_REFRESH_TEST_CONFIG` to a config file of
 * your own to skip that restore entirely.
 *
 * Skipped only when no real credential exists on this machine.
 */
import { spawnSync } from 'node:child_process';
import {
  chmodSync,
  copyFileSync,
  existsSync,
  mkdirSync,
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
const explicitSource = process.env.CF_REFRESH_TEST_CONFIG;
const sourceConfig = explicitSource ?? realWranglerConfig();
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
    const oldRefresh = tomlString(before, 'refresh_token') as string;
    const oldExpiry = Date.parse(tomlString(before, 'expiration_time') ?? '');

    // The copy the client and the CLI will both read.
    const root = tempRoot();
    const configDir = join(root, '.wrangler', 'config');
    mkdirSync(configDir, { recursive: true });
    const target = join(configDir, 'default.toml');
    copyFileSync(source, target);
    chmodSync(target, 0o600);

    const previousXdg = process.env.XDG_CONFIG_HOME;
    const previousWranglerHome = process.env.WRANGLER_HOME;
    process.env.XDG_CONFIG_HOME = root;
    // `wranglerConfigPaths()` checks WRANGLER_HOME first; clear it so the copy wins.
    delete process.env.WRANGLER_HOME;

    try {
      const stored = storedWranglerToken();
      expect(stored).not.toBeNull();
      // The path travels with the token, so the refresh knows where to write.
      expect(stored?.path).toBe(target);
      if (stored === null) throw new Error('no stored token to refresh');

      const rotated = await refreshStoredToken(stored);
      expect(rotated).not.toBeNull();

      const after = readFileSync(target, 'utf8');
      const newRefresh = tomlString(after, 'refresh_token') as string;

      // The rotated values are on disk, not just in memory.
      expect(tomlString(after, 'oauth_token')).toBe(rotated?.token);
      expect(newRefresh).toBe(rotated?.refreshToken);
      expect(newRefresh).not.toBe(oldRefresh);
      // The spent token is gone.
      expect(after).not.toContain(oldRefresh);
      // The expiry moved forward, in wrangler's own shape.
      const newExpiry = Date.parse(tomlString(after, 'expiration_time') ?? '');
      expect(newExpiry).toBeGreaterThan(oldExpiry);
      expect(tomlString(after, 'expiration_time')).toMatch(
        /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/
      );
      // Mode 0600, and every other line byte for byte.
      expect(statSync(target).mode & 0o777).toBe(0o600);
      expect(otherLines(after)).toEqual(otherLines(before));
      expect(keyOrder(after)).toEqual(keyOrder(before));

      // A real wrangler, reading the same directory, still answers logged in.
      const whoami = spawnSync(WRANGLER_BIN, ['whoami'], {
        cwd: REPO_ROOT,
        env: {
          ...process.env,
          XDG_CONFIG_HOME: root,
          CI: '1',
          WRANGLER_SEND_METRICS: 'false',
        },
        encoding: 'utf8',
        timeout: 120_000,
      });
      const output = `${whoami.stdout}${whoami.stderr}`;
      // eslint-disable-next-line no-console -- the transcript is the proof.
      console.log(`wrangler whoami (exit ${String(whoami.status)}):\n${output}`);
      expect(whoami.status).toBe(0);
      expect(output).toMatch(/You are logged in/);
      expect(output).not.toMatch(/not logged in|Authentication error/i);
      // It read the copy, not the machine's real file.
      expect(output).toContain(target);

      // The refresh rotated the token server-side, so the machine's own file
      // must carry the rotated one or the next command is refused. This is the
      // same write the fix performs; skip it when the operator supplied a file.
      if (explicitSource === undefined) {
        copyFileSync(target, source);
        chmodSync(source, 0o600);
      }
    } finally {
      if (previousXdg === undefined) delete process.env.XDG_CONFIG_HOME;
      else process.env.XDG_CONFIG_HOME = previousXdg;
      if (previousWranglerHome === undefined) delete process.env.WRANGLER_HOME;
      else process.env.WRANGLER_HOME = previousWranglerHome;
    }
  }, 180_000);
});
