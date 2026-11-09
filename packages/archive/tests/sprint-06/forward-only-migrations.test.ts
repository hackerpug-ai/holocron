/**
 * SHIP-FORWARD-ONLY-REFUSES-DESTRUCTIVE — a migration that drops, renames or
 * retypes anything is refused before it can ship with an archive version.
 *
 * Why this exists: nothing checked that a migration shipped with an archive
 * version only adds. A version that dropped a column, once rolled back, leaves
 * the old code reading a column that no longer exists — CAP-DEPL-01's boundary
 * says schema changes are forward-only (expand then contract) so a code rollback
 * never needs a schema rollback.
 *
 * Everything here is real. Every case spawns `node
 * scripts/check-forward-only-migrations.mjs` as its own OS process, over the
 * package's real `migrations/` directory and over real copies of it written into
 * a fresh OS temp folder. Nothing is mocked, nothing is stubbed, and no case
 * reads the scanner from inside the test process except the one that proves the
 * module exports `checkForwardOnly` and does nothing when imported.
 *
 * The four things this case refuses to let pass:
 *
 * - a check that is a no-op, so the DROP COLUMN copy passes,
 * - a scanner that reads a comment as a statement, so the real directory fails,
 * - a scanner that stops at the first finding and misses a later file,
 * - a refusal that omits the file name or the statement kind.
 */
import { spawnSync } from 'node:child_process';
import {
  copyFileSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PACKAGE_DIR = path.resolve(HERE, '../..');
const SCRIPT_PATH = path.join(PACKAGE_DIR, 'scripts', 'check-forward-only-migrations.mjs');
const MIGRATIONS_DIR = path.join(PACKAGE_DIR, 'migrations');

/** The real migrations, in file-name order — the input every case starts from. */
const REAL_MIGRATIONS = readdirSync(MIGRATIONS_DIR)
  .filter((file) => file.endsWith('.sql'))
  .sort();

/** Temporary folders this case created, removed together at the end. */
const tempRoots: string[] = [];

afterAll(() => {
  for (const dir of tempRoots) rmSync(dir, { recursive: true, force: true });
});

function freshTempDir(): string {
  const dir = mkdtempSync(path.join(tmpdir(), 'forward-only-'));
  tempRoots.push(dir);
  return dir;
}

/**
 * A copy of the real `migrations/` in a fresh temp folder, with the case's own
 * files written into it. Copying file by file keeps the fixture honest: what
 * the case scans is exactly the real migrations plus its extra files.
 */
function copyMigrations(extra: Record<string, string>): string {
  const dir = freshTempDir();
  for (const file of REAL_MIGRATIONS) {
    copyFileSync(path.join(MIGRATIONS_DIR, file), path.join(dir, file));
  }
  for (const [file, body] of Object.entries(extra)) {
    writeFileSync(path.join(dir, file), body, 'utf8');
  }
  return dir;
}

/** Run the real script as its own node process and keep both streams. */
function runCheck(args: string[], cwd: string) {
  const result = spawnSync(process.execPath, [SCRIPT_PATH, ...args], { cwd, encoding: 'utf8' });
  const stdout = result.stdout ?? '';
  const stderr = result.stderr ?? '';
  const output = `${stdout}${stderr}`;
  // The artifact line that proves which service was hit: this node process, this
  // script, this directory — printed for every invocation the case makes.
  console.log(
    `[SHIP-002] ${process.execPath} (node ${process.version}) ${SCRIPT_PATH} ${args.join(' ')} -> exit ${String(result.status)}`
  );
  console.log(output.trimEnd());
  return { status: result.status, stdout, stderr, output };
}

describe('SHIP-FORWARD-ONLY-REFUSES-DESTRUCTIVE', () => {
  it('SHIP-FORWARD-ONLY-REFUSES-DESTRUCTIVE refuses a drop, rename or retype and passes an additive migration', async () => {
    // ── the real migrations/ directory, run from an unrelated working directory
    // so the default path is proven to come from the script's own location.
    const outside = freshTempDir();
    // A directory with nothing to scan would make "ok" meaningless.
    expect(REAL_MIGRATIONS.length).toBeGreaterThan(0);
    const real = runCheck([], outside);
    expect(real.status, real.output).toBe(0);
    expect(real.output, real.output).toContain(
      `forward-only ok: ${REAL_MIGRATIONS.length} migrations`
    );

    // ── a copy carrying a dropped column: refused, with file name and kind.
    const dropCopy = copyMigrations({
      '0099_drop_title.sql': 'ALTER TABLE documents DROP COLUMN title;\n',
    });
    const drop = runCheck(['--dir', dropCopy], outside);
    expect(drop.status, drop.output).toBe(1);
    expect(drop.output, drop.output).toContain(
      'FORWARD-ONLY REFUSED 0099_drop_title.sql: DROP COLUMN'
    );
    expect(drop.output, drop.output).not.toContain('forward-only ok');

    // ── a copy whose extra file only adds a column and only comments a drop:
    // an added column is forward-only and a commented statement is not a statement.
    const additiveCopy = copyMigrations({
      '0099_add_note.sql': [
        'ALTER TABLE documents ADD COLUMN note TEXT;',
        '-- DROP TABLE documents;',
        '',
      ].join('\n'),
    });
    const additive = runCheck(['--dir', additiveCopy], outside);
    expect(additive.status, additive.output).toBe(0);
    expect(additive.output, additive.output).toContain(
      `forward-only ok: ${REAL_MIGRATIONS.length + 1} migrations`
    );

    // ── the other four kinds, one file each, all reported in the same run:
    // the scan never stops at the first finding, and every line names its file
    // in file-name order.
    const fourKindsCopy = copyMigrations({
      '0099_drop_table.sql': 'DROP TABLE documents;\n',
      '0099_rename_column.sql': 'ALTER TABLE documents RENAME COLUMN title TO title_old;\n',
      '0099_rename_to.sql': 'ALTER TABLE documents RENAME TO documents_old;\n',
      '0099_alter_column.sql': 'ALTER TABLE documents ALTER COLUMN title TYPE TEXT;\n',
    });
    const fourKinds = runCheck(['--dir', fourKindsCopy], outside);
    expect(fourKinds.status, fourKinds.output).toBe(1);
    const refusals = fourKinds.output
      .split('\n')
      .filter((line) => line.startsWith('FORWARD-ONLY REFUSED '));
    expect(refusals).toEqual([
      'FORWARD-ONLY REFUSED 0099_alter_column.sql: ALTER COLUMN',
      'FORWARD-ONLY REFUSED 0099_drop_table.sql: DROP TABLE',
      'FORWARD-ONLY REFUSED 0099_rename_column.sql: RENAME COLUMN',
      'FORWARD-ONLY REFUSED 0099_rename_to.sql: RENAME TO',
    ]);

    // ── only the five kinds are refused: DROP INDEX, CREATE INDEX and CREATE
    // TABLE are not table drops wearing another word.
    const indexCopy = copyMigrations({
      '0099_indexes.sql': [
        'DROP INDEX client_keys_key_hash_uidx;',
        'CREATE INDEX documents_title_idx ON documents (title);',
        'CREATE TABLE note_scratch (id TEXT PRIMARY KEY NOT NULL);',
        '',
      ].join('\n'),
    });
    const indexes = runCheck(['--dir', indexCopy], outside);
    expect(indexes.status, indexes.output).toBe(0);
    expect(indexes.output, indexes.output).toContain(
      `forward-only ok: ${REAL_MIGRATIONS.length + 1} migrations`
    );

    // ── the package wires the same command, so a deploy step can call it.
    const manifest = JSON.parse(readFileSync(path.join(PACKAGE_DIR, 'package.json'), 'utf8'));
    expect(manifest.scripts['check:forward-only']).toBe(
      'node scripts/check-forward-only-migrations.mjs'
    );

    // ── SHIP-001 imports the same scan. Importing the module must do nothing:
    // the process stays alive and no check runs until `checkForwardOnly` is called.
    const module = await import(pathToFileURL(SCRIPT_PATH).href);
    expect(typeof module.checkForwardOnly).toBe('function');
    expect(module.checkForwardOnly(MIGRATIONS_DIR)).toEqual([]);
    expect(module.checkForwardOnly(dropCopy)).toEqual([
      { file: '0099_drop_title.sql', kind: 'DROP COLUMN' },
    ]);
    console.log(`[SHIP-002] imported exports: ${Object.keys(module).sort().join(', ')}`);
  }, 120_000);
});
