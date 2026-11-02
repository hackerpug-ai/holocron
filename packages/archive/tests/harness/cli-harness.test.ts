/**
 * CLI-102 — the CLI lane's self-check.
 *
 * This file exists so the lane proves its own two helpers before any flow test
 * trusts them:
 *
 * - `d1Rows()` reads the run's real local D1 through the real `wrangler d1
 *   execute --json` and refuses every statement that does not start with
 *   `SELECT`. The refusal is the contract: wrangler 4.127.1 will happily drop a
 *   table locally (measured), so the guard — not the database — is what makes
 *   the helper read-only. The second case asserts the table is still there
 *   after the refused `DROP`, which is the only observable difference.
 * - `holo()` starts the same `bin/holo` an operator runs, as a real child
 *   process, from a directory outside the repository. Reaching the repository
 *   from `process.cwd()` would find nothing there and print an empty stdout.
 *
 * Nothing is mocked: the evidence is the rows wrangler returned and the words
 * the CLI printed. The archive directory comes from DOOR-016's harness — this
 * file owns no boot code (fusion ruling F4).
 */
import { describe, expect, it } from 'vitest';
import { createLocalArchive } from './door-harness';
import { d1Rows, holo } from './holo-cli';

/** The one statement shape the d1 self-check needs: does the table exist? */
const CLIENT_KEYS_EXISTS = "SELECT name FROM sqlite_master WHERE name = 'client_keys'";

/** The first line `bin/holo --help` prints; asserted verbatim by AC-2. */
const HELP_FIRST_LINE = 'holo — holocron operator CLI';

describe('CLI-102', () => {
  it('CLI-102-D1ROWS reads client_keys from a migrated run directory', async () => {
    const archive = await createLocalArchive();
    try {
      const rows = d1Rows(archive.persistTo, CLIENT_KEYS_EXISTS);

      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({ name: 'client_keys' });
    } finally {
      archive.dispose();
    }
  });

  it('CLI-102-D1ROWS refuses a DROP and the table survives it', async () => {
    const archive = await createLocalArchive();
    try {
      expect(() => d1Rows(archive.persistTo, 'DROP TABLE client_keys')).toThrowError(/SELECT/);

      // The refusal must leave the database untouched: a helper that ran the
      // DROP and then threw would report 0 rows here.
      const rows = d1Rows(archive.persistTo, CLIENT_KEYS_EXISTS);
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({ name: 'client_keys' });
    } finally {
      archive.dispose();
    }
  });

  it('CLI-102-HOLO-HELP runs bin/holo from outside the repository', () => {
    const result = holo(['--help']);

    expect(result.status).toBe(0);
    expect(result.stdout.split('\n')[0]).toBe(HELP_FIRST_LINE);
    expect(result.stdout).not.toContain('holo: platform CLI not found');
  });
});
