#!/usr/bin/env node
/**
 * check-forward-only-migrations — refuse a migration that drops, renames or
 * retypes anything before it can ship with an archive version.
 *
 * Why this exists: nothing compared what a migration *does* to CAP-DEPL-01's
 * boundary. A version that ships with `DROP COLUMN`, `DROP TABLE`, `RENAME
 * COLUMN`, `RENAME TO` or `ALTER COLUMN` cannot be rolled back without also
 * rolling back the schema — and a code rollback that leaves the old image
 * reading a column the new migration removed is a broken production door. The
 * boundary is schema-forward-only: expand now, contract in a later version once
 * no deployed code reads the old shape.
 *
 * `check-deploy-migrations.mjs` is the sibling check: it compares a *remote*
 * database to `migrations/`. This one reads the files themselves, so a
 * destructive migration is a red exit at review time, before an upload, not a
 * discovery the day someone rolls a version back.
 *
 * Usage:
 *   node scripts/check-forward-only-migrations.mjs             # packages/archive/migrations
 *   node scripts/check-forward-only-migrations.mjs --dir <path>
 *
 * Exit 0 prints `forward-only ok: <N> migrations` (N files scanned). Exit 1
 * prints `FORWARD-ONLY REFUSED <file>: <kind>` for every finding in every file.
 *
 * Known ceiling: this is a text scan. It strips `--` and block comments first,
 * then matches statements, so it cannot see a destructive statement built at run
 * time (a statement assembled from variables, or executed by a trigger body that
 * only reveals itself when run). Expand-then-contract stays a review rule for
 * the cases this scan cannot see.
 *
 * Imported by SHIP-001's upload path: `checkForwardOnly(dir)` returns the
 * findings and the module does nothing until this file is the entry point.
 */

import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PACKAGE_DIR = path.resolve(HERE, '..');

/** The package's own migrations, found from this script's location, not the cwd. */
export const DEFAULT_MIGRATIONS_DIR = path.join(PACKAGE_DIR, 'migrations');

/**
 * The five statement kinds that make a migration un-rollbackable. Only these are
 * refused: `CREATE`, `ADD COLUMN`, `CREATE INDEX` and `DROP INDEX` are additive
 * or reversible without touching the schema a deployed version reads.
 */
const KINDS = [
  { kind: 'DROP TABLE', re: /\bDROP\s+TABLE\b/i },
  { kind: 'DROP COLUMN', re: /\bDROP\s+COLUMN\b/i },
  { kind: 'RENAME COLUMN', re: /\bRENAME\s+COLUMN\b/i },
  { kind: 'RENAME TO', re: /\bRENAME\s+TO\b/i },
  { kind: 'ALTER COLUMN', re: /\bALTER\s+COLUMN\b/i },
];

/**
 * Remove comments before matching, so a statement that a comment mentions is not
 * read as a statement. Block comments first: a `--` inside one must not survive
 * as a line comment that eats the rest of the file.
 */
export function stripComments(sql) {
  return sql.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/--[^\n]*/g, ' ');
}

/**
 * Every `.sql` file in `dir`, in file-name order, scanned for the five refused
 * statement kinds.
 *
 * @param {string} dir
 * @returns {{ file: string, kind: string }[]} one finding per kind per file
 */
export function checkForwardOnly(dir) {
  const files = readdirSync(dir)
    .filter((file) => file.endsWith('.sql'))
    .sort();

  const findings = [];
  for (const file of files) {
    // The last statement is scanned even when it does not end in a newline.
    const sql = stripComments(readFileSync(path.join(dir, file), 'utf8'));
    for (const { kind, re } of KINDS) {
      // `test` on a non-global regex reads from position 0 every call, so a
      // second file is never skipped because the first one matched.
      if (re.test(sql)) findings.push({ file, kind });
    }
  }
  return findings;
}

/** `--dir <path>` or `--dir=<path>`; the default is the package's migrations. */
function parseDir(argv) {
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === '--dir') {
      const value = argv[index + 1];
      if (value === undefined) return { error: '--dir needs a path' };
      return { dir: path.resolve(value) };
    }
    if (arg.startsWith('--dir=')) {
      const value = arg.slice('--dir='.length);
      if (value === '') return { error: '--dir needs a path' };
      return { dir: path.resolve(value) };
    }
  }
  return { dir: DEFAULT_MIGRATIONS_DIR };
}

/**
 * Only run the command when this file is the entry point: SHIP-001 imports
 * `checkForwardOnly`, and importing it must not scan, print or exit.
 */
const invokedAsEntryPoint =
  process.argv[1] !== undefined && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (invokedAsEntryPoint) {
  const parsed = parseDir(process.argv.slice(2));

  if (parsed.error !== undefined) {
    console.error(`✗ ${parsed.error}`);
    console.error('  usage: node scripts/check-forward-only-migrations.mjs [--dir <path>]');
    process.exit(1);
  }

  let files;
  try {
    files = readdirSync(parsed.dir).filter((file) => file.endsWith('.sql'));
  } catch (error) {
    console.error(`✗ cannot read migrations in ${parsed.dir}`);
    console.error(`  ${error.message}`);
    process.exit(1);
  }

  const findings = checkForwardOnly(parsed.dir);
  if (findings.length > 0) {
    for (const { file, kind } of findings) {
      console.error(`FORWARD-ONLY REFUSED ${file}: ${kind}`);
    }
    console.error(
      '\nA schema rollback would be needed to roll this version back. Make the change additive: expand now, contract in a later version.'
    );
    process.exit(1);
  }

  console.log(`forward-only ok: ${files.length} migrations`);
}
