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
const ENVIRONMENTS = [
  { label: 'preview', args: ['--env', 'preview'] },
  { label: 'rehearsal', args: ['--env', 'rehearsal'] },
  { label: 'production', args: [] },
];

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
  const result = spawnSync(
    'npx',
    ['wrangler', 'd1', 'migrations', 'list', BINDING, '--remote', ...environment.args],
    { cwd: PACKAGE_DIR, encoding: 'utf8' }
  );

  const output = `${result.stdout ?? ''}${result.stderr ?? ''}`;
  const upToDate = output.includes(UP_TO_DATE);

  if (result.status !== 0 || !upToDate) {
    failed = true;
    console.error(`✗ ${environment.label}: a remote migration is not applied`);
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

  console.log(`✓ ${environment.label}: every migration in migrations/ is applied`);
}

if (failed) {
  console.error('\nA deploy is not finished while a remote database is behind migrations/.');
  process.exit(1);
}
