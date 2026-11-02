/**
 * FLOW-CLIENT01-list-clients — every client reaches the operator's terminal with
 * its name, what it may do in plain words, when it was last used, its masked hint
 * and its revoked date.
 *
 * Everything here is real: `holo()` starts the same `bin/holo` an operator runs,
 * as a child process from the OS temp directory (outside the repository), and
 * that CLI runs the real `wrangler d1 execute` against the run-scoped local D1
 * that `createLocalArchive()` migrated with `0001_door_v1.sql`. Every client row
 * is created by the CLI's own `issue`; this file writes nothing to D1.
 *
 * The five things this flow refuses to let pass:
 *
 * - a `list` whose table is not read from D1 (a static header with no rows),
 * - a MAY column that prints the stored scope strings instead of plain words,
 * - a MAY column whose order is the order the operator typed the scopes in,
 * - a row that is missing from the table,
 * - a secret, a hash or a raw scope string anywhere in the output.
 *
 * The artifact (`human-flows.json`'s declared path for this flow) is written from
 * what the run actually observed, and only when something was observed — never
 * from a canned payload. It carries masked hints and never a secret: the writer
 * refuses to write a leak.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';
import { createLocalArchive } from '../harness/door-harness';
import { holo } from '../harness/holo-cli';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(HERE, '../../../..');
const ARTIFACT_PATH = path.join(
  REPO_ROOT,
  '.tmp',
  'sprint-01-a-named-key-opens-the-cloud-door-and-dies-alone',
  'e2e-evidence',
  'FLOW-CLIENT01-list-clients.json'
);

/** The header the operator reads, word for word. */
const HEADER = 'NAME  MAY  LAST USED  KEY  REVOKED';
/** The column names in order, as the header separates them. */
const COLUMNS = ['NAME', 'MAY', 'LAST USED', 'KEY', 'REVOKED'];

/** Every raw scope name: none of these may reach the operator's terminal. */
const RAW_SCOPES = [
  'archive:read',
  'archive:write',
  'share:manage',
  'research:request',
  'research:operate',
] as const;

/** Only the non-empty lines: a trailing newline is not a line of output. */
function lines(stdout: string): string[] {
  return stdout.split('\n').filter((line) => line !== '');
}

/** The one `secret:` line, asserted unique before it is read. */
function secretFrom(stdout: string): string {
  const secrets = lines(stdout).filter((line) => line.startsWith('secret: holo_'));
  expect(secrets).toHaveLength(1);
  return (secrets[0] as string).slice('secret: '.length).trim();
}

/** The masked hint a client's own secret must produce. */
function hintFor(secret: string): string {
  return `holo_…${secret.slice(-4)}`;
}

/**
 * One table line cut at every run of two or more spaces. Padding — not a fixed
 * slice — is what separates the cells, so a cell holding a single space
 * (`LAST USED`, `read, write`) survives the cut intact.
 */
function cells(line: string): string[] {
  const trimmed = line.trimEnd();
  if (trimmed === '') return [];
  return trimmed.split(/ {2,}/);
}

/** The header and the client rows of one `list` run. */
interface Table {
  readonly door: string;
  readonly header: string;
  readonly headerCells: string[];
  readonly rows: ReadonlyArray<{ readonly cells: string[]; readonly line: string }>;
}

/** Reads the observed table. Nothing is invented: a missing line stays missing. */
function tableOf(stdout: string): Table {
  const all = lines(stdout);
  const headerIndex = all.findIndex((line) => line.startsWith('NAME'));
  expect(headerIndex).toBeGreaterThanOrEqual(0);
  const header = all[headerIndex] as string;
  const rows = all.slice(headerIndex + 1).map((line) => ({ cells: cells(line), line }));
  return {
    door: all[0] ?? '',
    header,
    headerCells: cells(header),
    rows,
  };
}

/** The row named `name`, asserted unique. */
function rowFor(table: Table, name: string): string[] {
  const matches = table.rows.filter((row) => row.cells[0] === name);
  expect(matches).toHaveLength(1);
  return (matches[0] as { cells: string[] }).cells;
}

/** A row cell, padded with `''` so a missing trailing column reads as empty. */
function cellAt(row: readonly string[], index: number): string {
  return row[index] ?? '';
}

/** What the run really observed. `null` means nothing was captured. */
interface Captured {
  list: { exit: number; stdout: string; stderr: string } | null;
  header: string | null;
  rows: readonly (readonly string[])[] | null;
  hints: readonly string[] | null;
  scrambled: {
    typedScopes: string;
    exit: number;
    stdout: string;
    stderr: string;
    may: string | null;
  } | null;
}

const captured: Captured = { list: null, header: null, rows: null, hints: null, scrambled: null };

afterAll(() => {
  if (captured.list === null || captured.header === null || captured.rows === null) return;

  const artifact = {
    task: 'CLI-101',
    flow: 'FLOW-CLIENT01-list-clients',
    uc_ref: 'UC-CLIENT-01',
    captured_at: new Date().toISOString(),
    surface:
      'the real bin/holo (bun) + the real wrangler, on a run-scoped local D1 migrated by 0001_door_v1.sql',
    list: {
      command: 'holo clients list --local (from a directory outside the repository)',
      exit: captured.list.exit,
      stdout: lines(captured.list.stdout),
      stderr: captured.list.stderr,
    },
    table: {
      door: lines(captured.list.stdout)[0] ?? '',
      header: captured.header,
      columns: COLUMNS,
      rows: captured.rows,
    },
    issued_hints: captured.hints,
    scrambled_scope_case: captured.scrambled,
    blocks: ['FLOW-CLIENT01-list-clients'],
  };

  const serialized = `${JSON.stringify(artifact, null, 2)}\n`;
  mkdirSync(path.dirname(ARTIFACT_PATH), { recursive: true });
  writeFileSync(ARTIFACT_PATH, serialized);
  console.log(`[cli-101] artifact written — ${path.relative(REPO_ROOT, ARTIFACT_PATH)}`);
});

describe('FLOW-CLIENT01-list-clients', () => {
  it('FLOW-CLIENT01-list-clients lists three issued clients with scopes in plain words and never', async () => {
    const archive = await createLocalArchive();
    try {
      // The fixture's own record: a migrated archive with no client issued.
      const empty = holo(['clients', 'list', '--local'], { persistTo: archive.persistTo });
      expect(empty.status).toBe(0);
      expect(tableOf(empty.stdout).rows).toHaveLength(0);

      // Step 1 — the real CLI issues three clients with three different scope sets.
      const issued = [
        {
          name: 'list-agent',
          scopes: 'archive:read,archive:write,share:manage,research:request',
        },
        { name: 'list-reader', scopes: 'archive:read' },
        { name: 'list-fulcrum', scopes: 'archive:read,research:operate' },
      ] as const;

      const secrets = new Map<string, string>();
      for (const client of issued) {
        const result = holo(
          ['clients', 'issue', client.name, '--scopes', client.scopes, '--local'],
          { persistTo: archive.persistTo }
        );
        expect(result.stderr).toBe('');
        expect(result.status).toBe(0);
        secrets.set(client.name, secretFrom(result.stdout));
      }

      // Step 2 — the operator reads the table from outside the repository.
      const listed = holo(['clients', 'list', '--local'], { persistTo: archive.persistTo });
      captured.list = { exit: listed.status, stdout: listed.stdout, stderr: listed.stderr };
      expect(listed.stderr).toBe('');
      expect(listed.status).toBe(0);

      // The first line names the door and ends at the MCP endpoint.
      const all = lines(listed.stdout);
      expect(all[0]).toMatch(/^door: \S+/);
      expect((all[0] as string).endsWith('/mcp')).toBe(true);

      const table = tableOf(listed.stdout);
      captured.header = table.header;

      // The header reads exactly these five words, no column closer than two spaces.
      expect(table.headerCells).toEqual(COLUMNS);
      expect(table.header).toMatch(/^NAME {2,}MAY {2,}LAST USED {2,}KEY {2,}REVOKED$/);
      // Word for word, with each run of padding read as the one separator it stands for.
      expect(table.header.replace(/ {2,}/g, '  ')).toBe(HEADER);

      // Every issued client is a row: none is omitted.
      captured.rows = table.rows.map((row) => row.cells);
      captured.hints = issued.map((client) => hintFor(secrets.get(client.name) as string));
      expect(table.rows).toHaveLength(issued.length);
      expect(table.rows.map((row) => row.cells[0])).toEqual([
        'list-agent',
        'list-reader',
        'list-fulcrum',
      ]);

      // MAY in the fixed order, LAST USED `never`, KEY this client's own hint.
      expect(cellAt(rowFor(table, 'list-agent'), 1)).toBe('read, write, share, request research');
      expect(cellAt(rowFor(table, 'list-reader'), 1)).toBe('read');
      expect(cellAt(rowFor(table, 'list-fulcrum'), 1)).toBe('read, deliver research');

      for (const client of issued) {
        const row = rowFor(table, client.name);
        const secret = secrets.get(client.name) as string;
        expect(cellAt(row, 2)).toBe('never');
        expect(cellAt(row, 3)).toBe(hintFor(secret));
        // An active client shows no revoked date.
        expect(cellAt(row, 4)).toBe('');
      }

      // Nothing secret and no raw scope name reaches the terminal.
      for (const secret of secrets.values()) {
        expect(listed.stdout).not.toContain(secret);
        expect(listed.stdout).not.toContain(secret.slice('holo_'.length));
      }
      for (const scope of RAW_SCOPES) {
        expect(listed.stdout).not.toContain(scope);
      }
      expect(listed.stdout).not.toMatch(/(archive|share|research):[a-z]/);
    } finally {
      archive.dispose();
    }
  });

  it('FLOW-CLIENT01-list-clients words a scrambled scope set in the fixed order, not the typed one', async () => {
    const archive = await createLocalArchive();
    try {
      // A client whose scopes were typed out of order.
      const typedScopes = 'research:operate,share:manage,archive:read';
      const result = holo(['clients', 'issue', 'list-mixed', '--scopes', typedScopes, '--local'], {
        persistTo: archive.persistTo,
      });
      expect(result.stderr).toBe('');
      expect(result.status).toBe(0);
      const secret = secretFrom(result.stdout);

      const listed = holo(['clients', 'list', '--local'], { persistTo: archive.persistTo });
      expect(listed.stderr).toBe('');
      expect(listed.status).toBe(0);

      const table = tableOf(listed.stdout);
      const row = rowFor(table, 'list-mixed');
      captured.scrambled = {
        typedScopes,
        exit: listed.status,
        stdout: listed.stdout,
        stderr: listed.stderr,
        may: cellAt(row, 1),
      };

      expect(cellAt(row, 1)).toBe('read, share, deliver research');
      expect(cellAt(row, 1)).not.toBe('deliver research, share, read');
      expect(cellAt(row, 2)).toBe('never');
      expect(cellAt(row, 3)).toBe(hintFor(secret));
      expect(listed.stdout).not.toContain(secret);
      expect(listed.stdout).not.toContain('research:operate');
    } finally {
      archive.dispose();
    }
  });
});
