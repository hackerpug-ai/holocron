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
 * - a repeated `issue` of an active name that changes any part of the client
 *   row or fails to explain the refusal.
 *
 * The secret is read from the one `secret:` line and checked against what D1
 * stored; the hint is checked against the secret's last four characters. The
 * evidence artifact (`human-flows.json`'s declared path for this flow) is written
 * from what the run actually observed, and only when something was observed —
 * never from a canned payload. It carries the masked hint and the hash, never
 * the secret: the writer refuses to write a leak.
 */
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';
import { createLocalArchive } from '../harness/door-harness';
import { d1Rows, holo } from '../harness/holo-cli';

/** Compare every column, including the client id, scopes and timestamps. */
const CLIENT_ROWS = 'SELECT * FROM client_keys ORDER BY name';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(HERE, '../../../..');
const ARTIFACT_PATH = path.join(
  REPO_ROOT,
  '.tmp',
  'sprint-01-a-named-key-opens-the-cloud-door-and-dies-alone',
  'e2e-evidence',
  'FLOW-CLIENT01-issue-secret-once.json'
);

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

/** What the run really observed. `null` means nothing was captured. */
interface Captured {
  issued: { exit: number; stdout: string; stderr: string } | null;
  listed: { exit: number; stdout: string; rows: Record<string, unknown>[] } | null;
  secret: string | null;
  repeated: { exit: number; stdout: string; stderr: string } | null;
}

const captured: Captured = { issued: null, listed: null, secret: null, repeated: null };

afterAll(() => {
  if (captured.issued === null || captured.listed === null || captured.secret === null) return;

  const secret = captured.secret;
  // The issued stdout IS the one place the secret ever appears, so the artifact
  // records that line's shape with the value redacted. The leak guard below is
  // what proves the redaction actually happened.
  const redact = (text: string): string => text.split(secret).join('<redacted>');
  const artifact = {
    task: 'DOOR-007',
    flow: 'FLOW-CLIENT01-issue-secret-once',
    uc_ref: 'UC-CLIENT-01',
    captured_at: new Date().toISOString(),
    surface:
      'the real bin/holo (bun) + the real wrangler, on a run-scoped local D1 migrated by 0001_door_v1.sql',
    issue: {
      command: 'holo clients issue tablet-reader --scopes archive:read --local',
      exit: captured.issued.exit,
      stdout: lines(redact(captured.issued.stdout)),
      stderr: captured.issued.stderr,
      secret_lines: lines(captured.issued.stdout).filter((line) => line.startsWith('secret: holo_'))
        .length,
      secret_hint: `holo_…${secret.slice(-4)}`,
      secret_length: secret.length,
    },
    list: {
      command: 'holo clients list --local',
      exit: captured.listed.exit,
      stdout: lines(redact(captured.listed.stdout)),
    },
    d1: {
      query: CLIENT_ROWS,
      rows: captured.listed.rows,
      key_hash_is_sha256_of_secret: captured.listed.rows[0]?.key_hash === sha256Hex(secret),
      secret_absent_from_every_column: !JSON.stringify(captured.listed.rows).includes(secret),
    },
    repeated_issue: {
      command:
        'holo clients issue tablet-reader --scopes archive:read --local (second time, active)',
      exit: captured.repeated?.exit ?? null,
      stderr: captured.repeated?.stderr ?? '',
      secret_lines: lines(captured.repeated?.stdout ?? '').filter((line) =>
        line.startsWith('secret:')
      ).length,
    },
    blocks: ['FLOW-CLIENT01-issue-secret-once'],
  };

  const serialized = `${JSON.stringify(artifact, null, 2)}\n`;
  // Leak bound: the artifact may hold the hash and the masked hint, never the secret.
  if (serialized.includes(secret)) {
    throw new Error('the client secret leaked into the evidence artifact — refusing to write it');
  }
  mkdirSync(path.dirname(ARTIFACT_PATH), { recursive: true });
  writeFileSync(ARTIFACT_PATH, serialized);
  console.log(`[door-007] artifact written — ${path.relative(REPO_ROOT, ARTIFACT_PATH)}`);
});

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
      captured.issued = { exit: issued.status, stdout: issued.stdout, stderr: issued.stderr };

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
      captured.secret = secret;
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
      captured.listed = { exit: listed.status, stdout: listed.stdout, rows: stored };
      expect(stored).toHaveLength(1);
      expect(stored[0]?.name).toBe('tablet-reader');
      expect(stored[0]?.scopes).toBe('["archive:read"]');
      expect(stored[0]?.revoked_at).toBeNull();
      expect(stored[0]?.key_hint).toBe(`holo_…${secret.slice(-4)}`);
      expect(stored[0]?.key_hash).toBe(sha256Hex(secret));
      expect(String(stored[0]?.key_hash)).toMatch(/^[0-9a-f]{64}$/);
      expect(JSON.stringify(stored)).not.toContain(secret);

      // Step 4 — both a retry and a request for different scopes must leave
      // the single active client exactly as it was.
      for (const scopes of ['archive:read', 'archive:write']) {
        const repeated = holo(
          ['clients', 'issue', 'tablet-reader', '--scopes', scopes, '--local'],
          {
            persistTo: archive.persistTo,
          }
        );

        // Check for leaks before Vitest or the evidence writer can show the output.
        expect(repeated.stdout.length, `refused ${scopes} issue wrote to stdout`).toBe(0);
        expect(/secret:|holo_/i.test(repeated.stderr), 'secret on stderr').toBe(false);
        expect(repeated.status).toBeGreaterThanOrEqual(1);
        expect(repeated.stderr).toContain('tablet-reader is already issued to an existing client');
        expect(repeated.stderr).toContain('client was not changed');
        expect(repeated.stderr).toContain('no new secret was created');
        expect(repeated.stderr).toContain('Choose another name or revoke that client first');

        const after = d1Rows(archive.persistTo, CLIENT_ROWS);
        expect(after, `client rows after refused ${scopes} issue`).toStrictEqual(stored);

        if (scopes === 'archive:read') {
          captured.repeated = {
            exit: repeated.status,
            stdout: repeated.stdout,
            stderr: repeated.stderr,
          };
        }
      }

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
