/**
 * DOOR-009 — put `holo` on the operator's PATH.
 *
 * Real bash, the real `scripts/install-holo-cli.sh`, the real `bin/holo`
 * wrapper, the real filesystem under a sandboxed HOME, and the real bun
 * runtime. Every spawn sets HOME and PATH explicitly; the operator's real
 * HOME is never reached. The operator's own `~/.local/bin` and `~/bin` are
 * never on the sandbox PATH.
 *
 * Negative controls (each would fail this file):
 *   - `bin/holo` derives ROOT from the link's own directory → the CLI path is
 *     wrong and `holo --help` exits 127 through the installed link.
 *   - the installer prints a path but creates nothing.
 *   - the refuse-to-overwrite check is removed.
 *
 * Run:
 *   pnpm vitest run --project integration tests/integration/sprint01-holo-install-path.test.ts -t DOOR-009-holo-on-path
 */
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readlinkSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(HERE, '..', '..');
const WRAPPER = join(REPO_ROOT, 'bin', 'holo');
const HELP_FIRST_LINE = 'holo — holocron operator CLI';
const SYSTEM_PATH = '/usr/bin:/bin';

const sandboxHomes: string[] = [];

type RunResult = { stdout: string; stderr: string; status: number };

function run(command: string, args: string[], env: { HOME: string; PATH: string }): RunResult {
  const result = spawnSync(command, args, {
    cwd: '/',
    encoding: 'utf8',
    timeout: 120_000,
    env,
  });
  return {
    stdout: result.stdout ?? '',
    stderr: result.stderr ?? '',
    status: result.status ?? 1,
  };
}

function firstStdoutLine(stdout: string): string {
  return (stdout.split(/\r?\n/)[0] ?? '').trim();
}

function lastStdoutLine(stdout: string): string {
  const lines = stdout
    .trim()
    .split(/\r?\n/)
    .filter((line) => line.length > 0);
  return lines.at(-1) ?? '';
}

/** Run the real installer from the repository root, as the spec's step states. */
function runInstaller(home: string, path: string): RunResult {
  const result = spawnSync('bash', ['scripts/install-holo-cli.sh'], {
    cwd: REPO_ROOT,
    encoding: 'utf8',
    timeout: 120_000,
    env: { HOME: home, PATH: path },
  });
  return {
    stdout: result.stdout ?? '',
    stderr: result.stderr ?? '',
    status: result.status ?? 1,
  };
}

/** SHA-256 of a regular file's bytes. */
function sha256(path: string): string {
  return createHash('sha256').update(readFileSync(path)).digest('hex');
}

/** Resolve a path with the real `/usr/bin/readlink -f`. */
function readlinkF(target: string, home: string): string {
  const result = run('/usr/bin/readlink', ['-f', target], { HOME: home, PATH: SYSTEM_PATH });
  if (result.status !== 0) {
    throw new Error(`readlink -f ${target} failed: ${result.stderr || 'no stderr'}`);
  }
  return result.stdout.trim();
}

/** `command -v holo` under the sandbox PATH; exit 1 when nothing resolves. */
function commandVHolo(home: string, path: string): RunResult {
  return run('bash', ['-c', 'command -v holo'], { HOME: home, PATH: path });
}

/** A fresh sandboxed HOME with empty `.local/bin` and `bin` directories. */
function makeSandboxHome(): string {
  const home = mkdtempSync(join(tmpdir(), 'door009-home-'));
  mkdirSync(join(home, '.local', 'bin'), { recursive: true });
  mkdirSync(join(home, 'bin'), { recursive: true });
  sandboxHomes.push(home);
  return home;
}

/** `<HOME>/.local/bin:<bun dir>:/usr/bin:/bin` or `<HOME>/bin:<bun dir>:/usr/bin:/bin`. */
function sandboxPath(home: string, which: 'local' | 'bin'): string {
  const target = which === 'local' ? join(home, '.local', 'bin') : join(home, 'bin');
  return [target, BUN_DIR, SYSTEM_PATH].join(':');
}

/**
 * Locate bun's install directory once so the sandbox PATH can include it.
 * The operator's PATH is not inherited into any product spawn; this lookup is
 * only the prerequisite path for the runtime `bin/holo` invokes.
 */
function resolveBunDir(): string {
  const candidates = [
    process.env.BUN_INSTALL ? join(process.env.BUN_INSTALL, 'bin') : '',
    join(homedir(), '.bun', 'bin'),
    '/opt/homebrew/bin',
    '/usr/local/bin',
    '/usr/bin',
  ].filter((candidate) => candidate.length > 0);
  for (const dir of candidates) {
    const candidate = join(dir, 'bun');
    if (!existsSync(candidate)) continue;
    const probe = spawnSync(candidate, ['--version'], {
      encoding: 'utf8',
      timeout: 20_000,
      env: { HOME: tmpdir(), PATH: `${dir}:${SYSTEM_PATH}` },
    });
    if (probe.status === 0) return dir;
  }
  throw new Error('bun not found in known install locations; bin/holo cannot run');
}

const BUN_DIR = resolveBunDir();

afterAll(() => {
  for (const home of sandboxHomes) {
    rmSync(home, { recursive: true, force: true });
  }
});

describe('DOOR-009 — install holo onto PATH', () => {
  it('DOOR-009-holo-on-path installs into $HOME/.local/bin and runs holo from / through the link', () => {
    const home = makeSandboxHome();
    const path = sandboxPath(home, 'local');
    const dest = join(home, '.local', 'bin', 'holo');

    // Fixture invariant: nothing named holo resolves before the install.
    expect(commandVHolo(home, path).status).toBe(1);
    // Fixture invariant: the operator's real PATH dirs are not on this PATH.
    expect(path.split(':')).not.toContain(join(homedir(), '.local', 'bin'));
    expect(path.split(':')).not.toContain(join(homedir(), 'bin'));

    const install1 = runInstaller(home, path);
    expect(install1.status).toBe(0);
    expect(lastStdoutLine(install1.stdout)).toBe(dest);

    expect(existsSync(dest)).toBe(true);
    expect(lstatSync(dest).isSymbolicLink()).toBe(true);
    expect(readlinkF(dest, home)).toBe(readlinkF(WRAPPER, home));
    const linkTargetAfterFirstRun = readlinkSync(dest);

    // A new shell started in `/` runs the installed command.
    const help = run('bash', ['-c', 'cd / && holo --help'], { HOME: home, PATH: path });
    expect(help.status).toBe(0);
    expect(firstStdoutLine(help.stdout)).toBe(HELP_FIRST_LINE);
    expect(help.stderr).not.toContain('command not found');
    expect(help.stderr).not.toContain('platform CLI not found');

    // A second install run is a no-op: same link target, same printed path.
    const install2 = runInstaller(home, path);
    expect(install2.status).toBe(0);
    expect(lastStdoutLine(install2.stdout)).toBe(dest);
    expect(readlinkSync(dest)).toBe(linkTargetAfterFirstRun);
    expect(readlinkF(dest, home)).toBe(readlinkF(WRAPPER, home));
  });

  it('DOOR-009-holo-on-path refuses to replace a foreign file at the destination', () => {
    const home = makeSandboxHome();
    const path = sandboxPath(home, 'local');
    const dest = join(home, '.local', 'bin', 'holo');

    writeFileSync(dest, '#!/bin/sh\n');
    const before = sha256(dest);
    expect(lstatSync(dest).isSymbolicLink()).toBe(false);

    const install = runInstaller(home, path);
    expect(install.status).toBeGreaterThanOrEqual(1);
    expect(install.stderr).toContain(dest);
    expect(install.stderr).toMatch(/refus|will not replace|cannot replace|different file/i);
    // Not a silent exit 0: the refusal carries a message.
    expect(`${install.stdout}${install.stderr}`.trim().length).toBeGreaterThan(0);

    expect(sha256(dest)).toBe(before);
    expect(lstatSync(dest).isSymbolicLink()).toBe(false);
    expect(existsSync(dest)).toBe(true);
  });

  it('DOOR-009-holo-on-path falls back to $HOME/bin when .local/bin is not on PATH', () => {
    const home = makeSandboxHome();
    const path = sandboxPath(home, 'bin');
    const dest = join(home, 'bin', 'holo');
    const localDest = join(home, '.local', 'bin', 'holo');

    expect(commandVHolo(home, path).status).toBe(1);

    const install = runInstaller(home, path);
    expect(install.status).toBe(0);
    expect(lastStdoutLine(install.stdout)).toBe(dest);

    expect(existsSync(dest)).toBe(true);
    expect(lstatSync(dest).isSymbolicLink()).toBe(true);
    expect(readlinkF(dest, home)).toBe(readlinkF(WRAPPER, home));
    // The directory that is not on PATH never receives a link.
    expect(existsSync(localDest)).toBe(false);

    const help = run('bash', ['-c', 'cd / && holo --help'], { HOME: home, PATH: path });
    expect(help.status).toBe(0);
    expect(firstStdoutLine(help.stdout)).toBe(HELP_FIRST_LINE);
    expect(help.stderr).not.toContain('command not found');
    expect(help.stderr).not.toContain('platform CLI not found');
  });
});
