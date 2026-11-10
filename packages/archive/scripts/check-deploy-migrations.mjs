#!/usr/bin/env node
/**
 * check-deploy-migrations — refuse to call a deploy finished while a remote D1
 * is still missing a migration.
 *
 * Why this exists: sprint-01 deployed the archive door to preview and production
 * and verified its reference flow, but neither deployed database had
 * `0002_delivery_staging.sql`. The local lanes apply migrations themselves, so
 * every automated proof was green while `research_deliver` failed on the live
 * door with `no such table: delivery_staging_attempts`. Nothing in the deploy
 * path compared the remote schema to `migrations/`.
 *
 * `wrangler d1 migrations list <binding> --remote` prints the UNAPPLIED files.
 * This script runs it for all three environments and fails unless each one says
 * "No migrations to apply!", so a deploy that skipped a migration is a red
 * exit, not a discovery six steps into a human test.
 *
 * LOAD-001 added `rehearsal`: the load gate's archive is its own D1, and a
 * rehearsal that is behind `migrations/` fails the gate's first step exactly as
 * a stale preview fails this sprint's checks.
 *
 * Usage:
 *   node scripts/check-deploy-migrations.mjs             # all three environments
 *   node scripts/check-deploy-migrations.mjs --preview   # preview only
 *   node scripts/check-deploy-migrations.mjs --rehearsal # rehearsal only
 *   node scripts/check-deploy-migrations.mjs --production
 *
 * The verdict itself is `deployCheckVerdict`, and the argv each run is spawned
 * with is `migrationListArgs`; both are exported so a test can pin them without
 * spawning wrangler. Importing this module runs nothing: the command only runs
 * when this file is the entry point.
 */

import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PACKAGE_DIR = path.resolve(HERE, '..');

/** The D1 binding every environment declares in `wrangler.jsonc`. */
const BINDING = 'DB';

/** The sentence wrangler prints when a remote database is fully migrated. */
const UP_TO_DATE = 'No migrations to apply!';

/** One deployable environment: its label and the `--env` flag that selects it. */
export const ENVIRONMENTS = [
  { label: 'preview', args: ['--env', 'preview'] },
  { label: 'rehearsal', args: ['--env', 'rehearsal'] },
  { label: 'production', args: [] },
];

/**
 * The argv one environment's `wrangler d1 migrations list` run is spawned with.
 *
 * `--remote` is the whole point of this gate: without it wrangler reads the LOCAL
 * D1, which every local lane migrates for itself, so a stale production database
 * would print "No migrations to apply!" and the gate would pass while the live
 * door was behind `migrations/`. Production passes no `--env`, because production
 * is the top-level configuration.
 *
 * Exported so a test can pin the argv without spawning wrangler.
 *
 * @param {{ label: string, args: readonly string[] }} environment
 * @returns {string[]}
 */
export function migrationListArgs(environment) {
  return ['wrangler', 'd1', 'migrations', 'list', BINDING, '--remote', ...environment.args];
}

/**
 * The verdict for one environment's `wrangler d1 migrations list` run.
 *
 * A deploy is finished only when wrangler exited 0 *and* said there is nothing
 * left to apply: a zero exit with a listed migration is still a stale remote
 * database. `reason` is the line the script prints, so it names the environment
 * the run was for.
 *
 * @param {number|null} status wrangler's exit status (`null` when it never ran)
 * @param {string} output wrangler's stdout and stderr, concatenated
 * @param {string} label the environment this run was for
 * @returns {{ ok: boolean, reason: string }}
 */
export function deployCheckVerdict(status, output, label) {
  const upToDate = output.includes(UP_TO_DATE);

  if (status !== 0 || !upToDate) {
    return { ok: false, reason: `${label}: a remote migration is not applied` };
  }

  return { ok: true, reason: `${label}: every migration in migrations/ is applied` };
}

function main() {
  const argv = new Set(process.argv.slice(2));
  const wanted = argv.has('--preview')
    ? ENVIRONMENTS.filter((environment) => environment.label === 'preview')
    : argv.has('--rehearsal')
      ? ENVIRONMENTS.filter((environment) => environment.label === 'rehearsal')
      : argv.has('--production')
        ? ENVIRONMENTS.filter((environment) => environment.label === 'production')
        : ENVIRONMENTS;

  let failed = false;

  for (const environment of wanted) {
    const result = spawnSync('npx', migrationListArgs(environment), {
      cwd: PACKAGE_DIR,
      encoding: 'utf8',
    });

    const output = `${result.stdout ?? ''}${result.stderr ?? ''}`;
    const verdict = deployCheckVerdict(result.status, output, environment.label);

    if (!verdict.ok) {
      failed = true;
      console.error(`✗ ${verdict.reason}`);
      console.error(`  wrangler exited ${String(result.status)}`);
      for (const line of output
        .split('\n')
        .filter((entry) => entry.trim() !== '')
        .slice(-12)) {
        console.error(`  | ${line}`);
      }
      const flag = environment.args.length > 0 ? `${environment.args.join(' ')} ` : '';
      console.error(
        `  repair: cd packages/archive && npx wrangler d1 migrations apply ${BINDING} ${flag}--remote`
      );
      continue;
    }

    console.log(`✓ ${verdict.reason}`);
  }

  if (failed) {
    console.error('\nA deploy is not finished while a remote database is behind migrations/.');
    process.exit(1);
  }
}

/**
 * Only run the command when this file is the entry point: a test imports
 * `deployCheckVerdict`, and importing it must not spawn wrangler, print or exit.
 */
const invokedAsEntryPoint =
  process.argv[1] !== undefined && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (invokedAsEntryPoint) {
  main();
}
