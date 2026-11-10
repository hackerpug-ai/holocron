/**
 * SN-15 — the deploy gate's verdict is a function, and a zero exit with an
 * unapplied migration is a failure.
 *
 * Why this exists: `check-deploy-migrations.mjs` decided "a deploy is finished"
 * inline in its spawn loop, so the only way to observe the decision was to run
 * the script — which spawns `wrangler` against Cloudflare. The gate that exists
 * to catch a stale remote D1 therefore had no test of its own, and the one
 * condition that matters most (wrangler exits 0 but still lists a migration) was
 * invisible to every automated proof.
 *
 * What this pins, and what it refuses to let pass:
 *
 * - a zero exit with a listed migration is a failure, not a pass;
 * - a non-zero exit is a failure even when the output says "No migrations to
 *   apply!";
 * - a failure's reason names the environment it was for;
 * - the three environments are preview, rehearsal and production, and rehearsal
 *   is selected by `--env rehearsal`;
 * - every run asks wrangler for the REMOTE database (`--remote`), and production
 *   passes no `--env` — without `--remote` the gate would read the local D1 that
 *   every local lane migrates, and a stale production would read as up to date.
 *
 * Nothing here reaches Cloudflare. The verdict is a pure function, and the one
 * case that runs the script as its own process empties `PATH` first, so `npx`
 * cannot be found: the run proves the entry-point guard and the printed lines
 * without spawning wrangler or touching the network.
 */
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PACKAGE_DIR = path.resolve(HERE, '../..');
const SCRIPT_PATH = path.join(PACKAGE_DIR, 'scripts', 'check-deploy-migrations.mjs');

/** A directory with no executables in it: `npx` cannot be found through it. */
const emptyPath = mkdtempSync(path.join(tmpdir(), 'deploy-gate-'));

afterAll(() => {
  rmSync(emptyPath, { recursive: true, force: true });
});

/**
 * Import the module with `npx` unreachable. Importing must run nothing; if that
 * guard ever regresses, the spawn fails fast with ENOENT instead of reaching
 * Cloudflare.
 */
const realPath = process.env.PATH;
process.env.PATH = emptyPath;
const gate = await import(pathToFileURL(SCRIPT_PATH).href);
process.env.PATH = realPath;

/** Run the real script as its own node process, with `npx` unreachable. */
function runScript(args: string[]) {
  const result = spawnSync(process.execPath, [SCRIPT_PATH, ...args], {
    cwd: PACKAGE_DIR,
    encoding: 'utf8',
    env: { ...process.env, PATH: emptyPath },
  });
  return {
    status: result.status,
    output: `${result.stdout ?? ''}${result.stderr ?? ''}`,
  };
}

describe('SN-15 deploy gate verdict', () => {
  it('SN-15 passes only when wrangler exited 0 and said there is nothing to apply', () => {
    expect(gate.deployCheckVerdict(0, 'No migrations to apply!', 'preview')).toEqual({
      ok: true,
      reason: 'preview: every migration in migrations/ is applied',
    });
  });

  it('SN-15 fails a zero exit that still lists a migration, and names the environment', () => {
    const verdict = gate.deployCheckVerdict(
      0,
      'Migrations to be applied:\n  0003_delivery_staging.sql\n',
      'rehearsal'
    );

    expect(verdict).toEqual({
      ok: false,
      reason: 'rehearsal: a remote migration is not applied',
    });
    expect(verdict.reason).toContain('rehearsal');
  });

  it('SN-15 fails a non-zero exit even when the output says there is nothing to apply', () => {
    expect(gate.deployCheckVerdict(1, 'No migrations to apply!', 'production')).toEqual({
      ok: false,
      reason: 'production: a remote migration is not applied',
    });
  });

  it('SN-15 fails a non-zero exit with no output at all', () => {
    expect(gate.deployCheckVerdict(1, '', 'preview')).toEqual({
      ok: false,
      reason: 'preview: a remote migration is not applied',
    });
  });

  it('SN-15 checks preview, rehearsal and production, and rehearsal is selected by --env rehearsal', () => {
    expect(gate.ENVIRONMENTS).toEqual([
      { label: 'preview', args: ['--env', 'preview'] },
      { label: 'rehearsal', args: ['--env', 'rehearsal'] },
      { label: 'production', args: [] },
    ]);
    expect(gate.ENVIRONMENTS.map((environment: { label: string }) => environment.label)).toEqual([
      'preview',
      'rehearsal',
      'production',
    ]);
    expect(
      gate.ENVIRONMENTS.find((environment: { label: string }) => environment.label === 'rehearsal')
        .args
    ).toEqual(['--env', 'rehearsal']);
  });

  it('SN-15 asks wrangler for the REMOTE database, and production passes no --env', () => {
    // `--remote` is what makes the gate read the deployed database. Without it
    // wrangler reads the LOCAL D1, which every local lane migrates for itself, so
    // a stale production would print "No migrations to apply!" and the gate would
    // pass while the live door was behind `migrations/`.
    expect(gate.migrationListArgs({ label: 'preview', args: ['--env', 'preview'] })).toEqual([
      'wrangler',
      'd1',
      'migrations',
      'list',
      'DB',
      '--remote',
      '--env',
      'preview',
    ]);
    expect(gate.migrationListArgs({ label: 'rehearsal', args: ['--env', 'rehearsal'] })).toEqual([
      'wrangler',
      'd1',
      'migrations',
      'list',
      'DB',
      '--remote',
      '--env',
      'rehearsal',
    ]);
    // Production is the top-level configuration, so it names no environment.
    expect(gate.migrationListArgs({ label: 'production', args: [] })).toEqual([
      'wrangler',
      'd1',
      'migrations',
      'list',
      'DB',
      '--remote',
    ]);

    // The same three answers through the environments the script really runs.
    for (const environment of gate.ENVIRONMENTS) {
      const argv = gate.migrationListArgs(environment);
      expect(argv, `${environment.label} must read the remote database`).toContain('--remote');
      expect(argv.slice(0, 6)).toEqual(['wrangler', 'd1', 'migrations', 'list', 'DB', '--remote']);
      expect(argv.slice(6)).toEqual(environment.args);
    }
    const production = gate.ENVIRONMENTS.find(
      (environment: { label: string }) => environment.label === 'production'
    );
    expect(gate.migrationListArgs(production)).not.toContain('--env');
  });

  it('SN-15 still runs the command when the file is the entry point', () => {
    // `npx` is unreachable, so every environment fails the same way the gate
    // fails a real stale database: one ✗ line per environment, exit 1.
    const run = runScript([]);

    expect(run.status, run.output).toBe(1);
    expect(run.output.split('\n').filter((line) => line.startsWith('✗ '))).toEqual([
      '✗ preview: a remote migration is not applied',
      '✗ rehearsal: a remote migration is not applied',
      '✗ production: a remote migration is not applied',
    ]);
    expect(run.output).toContain(
      '\nA deploy is not finished while a remote database is behind migrations/.'
    );
  });
});
