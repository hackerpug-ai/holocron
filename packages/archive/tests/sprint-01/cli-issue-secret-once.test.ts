/**
 * FLOW-CLIENT01-issue-secret-once — a named key is issued once and its secret
 * never appears again.
 *
 * Everything here is real: `holo()` starts the same `bin/holo` an operator runs
 * as a child process from a directory outside the repository, that CLI runs the
 * real `wrangler d1 execute` against the run-scoped local D1 that
 * `createLocalArchive()` migrated with `0001_door_v1.sql`, and `d1Rows()` reads
 * the same database back through `wrangler d1 execute --json`.
 *
 * The four things this flow refuses to let pass:
 *
 * - an `issue` that prints a secret without persisting a client row,
 * - a `key_hash` that is a constant rather than the SHA-256 of the printed
 *   secret,
 * - a `list` that prints a table it did not read from D1,
 * - a second `issue` of an active name that overwrites the stored hash instead
 *   of being refused.
 *
 * The secret is read from the one `secret:` line and checked against what D1
 * stored; the hint is checked against the secret's last four characters.
 */
import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { createLocalArchive } from '../harness/door-harness';
import { d1Rows, holo } from '../harness/holo-cli';

/** The columns this flow reads back: the hash and the masked hint, never a secret. */
const CLIENT_ROWS = 'SELECT name, key_hash, key_hint FROM client_keys ORDER BY name';

/** Only the non-empty lines: a trailing newline is not a line of output. */
function lines(stdout: string): string[] {
  return stdout.split('\n').filter((line) => line !== '');
}

/** The one `secret:` line, asserted unique before it is read. */
function secretFrom(stdout: string): string {
  const secrets = lines(stdout).filter((line) => line.startsWith('secret: holo_'));
  expect(secrets).toHaveLength(1);
  return secrets[0].slice('secret: '.length).trim();
}

function sha256Hex(value: string): string {
  return createHash('sha256').update(value, 'utf8').digest('hex');
}

describe('FLOW-CLIENT01-issue-secret-once', () => {
  it('FLOW-CLIENT01-issue-secret-once shows a new client secret once, then only its masked hint', async () => {
    const archive = await createLocalArchive();
    try {
      // The fixture's own record: a migrated archive with no client issued.
      expect(d1Rows(archive.persistTo, CLIENT_ROWS)).toHaveLength(0);

      // Step 1 — issue from outside the repository. `holo()` keeps the caller's
      // working directory at the OS temp directory, so reaching this checkout is
      // bin/holo's own path resolution, never the working directory.
      const issued = holo(
        ['clients', 'issue', 'tablet-reader', '--scopes', 'archive:read', '--local'],
        { persistTo: archive.persistTo }
      );

      expect(issued.stderr).not.toContain('unknown command: $args.command');
      expect(issued.stderr).not.toContain('unknown flag: --scopes');
      expect(issued.status).toBe(0);

      const issuedLines = lines(issued.stdout);
      // Each of these starts at column 1, so an indented line would not match.
      expect(issuedLines).toContain('client: tablet-reader');
      expect(issuedLines).toContain('scopes: archive:read');
      const doorLines = issuedLines.filter((line) => line.startsWith('door: '));
      expect(doorLines).toHaveLength(1);
      expect(doorLines[0].endsWith('/mcp')).toBe(true);

      const secret = secretFrom(issued.stdout);
      expect(secret.length).toBeGreaterThan('holo_'.length);

      // Step 2 — the first `list`: one door line, and one row naming the client
      // with the hint `holo_…` plus the secret's last four characters.
      const listed = holo(['clients', 'list', '--local'], { persistTo: archive.persistTo });
      expect(listed.status).toBe(0);

      const listedLines = lines(listed.stdout);
      expect(listedLines.filter((line) => line.startsWith('door: '))).toHaveLength(1);
      const clientRows = listedLines.filter((line) => line.includes('tablet-reader'));
      expect(clientRows).toHaveLength(1);
      expect(clientRows[0]).toContain(`holo_…${secret.slice(-4)}`);
      expect(listed.stdout).not.toContain(secret);

      // Step 3 — D1 holds the SHA-256 hex and the hint, and no form of the
      // secret itself.
      const stored = d1Rows(archive.persistTo, CLIENT_ROWS);
      expect(stored).toHaveLength(1);
      expect(stored[0]?.name).toBe('tablet-reader');
      expect(stored[0]?.key_hint).toBe(`holo_…${secret.slice(-4)}`);
      expect(stored[0]?.key_hash).toBe(sha256Hex(secret));
      expect(String(stored[0]?.key_hash)).toMatch(/^[0-9a-f]{64}$/);
      expect(JSON.stringify(stored)).not.toContain(secret);

      // Step 4 — the same ACTIVE name is refused, prints no second secret, and
      // leaves the stored hash alone.
      const repeated = holo(
        ['clients', 'issue', 'tablet-reader', '--scopes', 'archive:read', '--local'],
        { persistTo: archive.persistTo }
      );

      expect(repeated.status).toBeGreaterThanOrEqual(1);
      expect(repeated.stderr).toContain('tablet-reader');
      expect(repeated.stderr).toContain('already issued');
      expect(repeated.stdout).not.toContain('secret:');

      const after = d1Rows(archive.persistTo, CLIENT_ROWS);
      expect(after).toHaveLength(1);
      expect(after[0]?.key_hash).toBe(stored[0]?.key_hash);

      const listedAgain = holo(['clients', 'list', '--local'], {
        persistTo: archive.persistTo,
      });
      expect(listedAgain.status).toBe(0);
      expect(
        lines(listedAgain.stdout).filter((line) => line.includes('tablet-reader'))
      ).toHaveLength(1);
    } finally {
      archive.dispose();
    }
  });
});
