/**
 * DOOR-020 — a key that existed before the import opens the door as its named
 * client, from its SHA-256 hash alone.
 *
 * Everything here is real, and nothing here writes a client row itself:
 *
 * - `createLocalArchive()` migrates a run-scoped local D1 with `0001_door_v1.sql`.
 * - `holo()` runs the same `bin/holo` an operator runs, from the OS temp
 *   directory, for `clients import-legacy` and `clients list`. The import is the
 *   only writer, and it is given the secret's digest — never the secret.
 * - `startDoor({ persistTo })` boots the package's own Worker with the real
 *   `wrangler dev` on that directory, so the admitted and refused statuses below
 *   are workerd's own answers, read with `rawPost()`.
 * - `connectClient(url, secret)` completes the official SDK handshake with the
 *   imported secret, so the SDK client is on the path and not only a raw POST.
 *
 * The secret is made here and never leaves this file: the CLI sees its 64-hex
 * digest, D1 stores that digest, and the door hashes the bearer it is given. After
 * every CLI call the output is checked for a `secret:` line and for the secret
 * text, so a command that printed what it was never given cannot pass.
 *
 * The negative controls this proof refuses to let through: an `imported` line
 * over no row, a digest the door does not compute, a row under a hardcoded name,
 * and a door that admits any bearer.
 */
import { createHash, randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { connectClient, createLocalArchive, rawPost, startDoor } from '../harness/door-harness';
import { holo } from '../harness/holo-cli';

/** Three real `wrangler dev` boots sit inside this one case. */
const CASE_TIMEOUT_MS = 240_000;

/** The handshake the criterion names. It is answered before any session exists. */
const INITIALIZE_BODY = {
  jsonrpc: '2.0',
  id: 1,
  method: 'initialize',
  params: {
    protocolVersion: '2025-06-18',
    capabilities: {},
    clientInfo: { name: 'holocron-archive-door-contract', version: '0.0.0' },
  },
} as const;

/** One admitted call, used to move `last_used_at` only. */
const TOOLS_LIST_BODY = { jsonrpc: '2.0', id: 2, method: 'tools/list' } as const;

/** The bearer that matches no row: it must answer `401 KEY_UNKNOWN`. */
const MADE_UP_KEY = 'holo_not-imported';

/** The two names this task's proof imports. The first holds spaces and parentheses. */
const LEGACY_AGENTS = 'legacy agents (shared key)';
const LEGACY_OPERATOR = 'legacy operator';

/** The `key_hint` an imported row carries. */
const IMPORTED_HINT = 'imported';

/** A stored LAST USED cell: a UTC day, the minute, the zone. */
const LAST_USED_STAMP = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2} UTC$/;

interface CliRun {
  readonly status: number;
  readonly stdout: string;
  readonly stderr: string;
}

/** A fresh secret that exists only in this test file. */
function newSecret(): string {
  return `holo_legacy_${randomUUID()}`;
}

/** The digest the CLI is given instead of the secret. */
function sha256Hex(secret: string): string {
  return createHash('sha256').update(secret, 'utf8').digest('hex');
}

/** Only the non-empty lines: a trailing newline is not a line of output. */
function lines(text: string): string[] {
  return text.split('\n').filter((line) => line !== '');
}

/**
 * One table line cut at every run of two or more spaces. Padding — not a fixed
 * slice — is what separates the cells, so the single spaces inside
 * `legacy agents (shared key)` survive the cut intact.
 */
function cells(line: string): string[] {
  const trimmed = line.trimEnd();
  return trimmed === '' ? [] : trimmed.split(/ {2,}/);
}

/** The client rows of one `list` run, with the header and the door line dropped. */
function tableRows(stdout: string): string[][] {
  const all = lines(stdout);
  const headerIndex = all.findIndex((line) => line.startsWith('NAME'));
  expect(headerIndex, `holo clients list printed no header:\n${stdout}`).toBeGreaterThanOrEqual(0);
  return all.slice(headerIndex + 1).map((line) => cells(line));
}

/** The one row named `name`, asserted unique before it is read. */
function rowFor(stdout: string, name: string): string[] {
  const matches = tableRows(stdout).filter((row) => row[0] === name);
  expect(matches, `expected exactly one row for ${name} in:\n${stdout}`).toHaveLength(1);
  return matches[0] as string[];
}

/** A row cell, padded with `''` so a missing trailing column reads as empty. */
function cellAt(row: readonly string[], index: number): string {
  return row[index] ?? '';
}

/**
 * The command never sees a secret, so it can never print one: no `secret:` line
 * and no secret text in either stream, after every CLI invocation.
 */
function expectNoSecret(run: CliRun, secret: string): void {
  const output = `${run.stdout}${run.stderr}`;
  const secretLines = output.split('\n').filter((line) => line.startsWith('secret:'));
  expect(secretLines, `a secret line appeared in:\n${output}`).toHaveLength(0);
  expect(output, 'the secret text reached the terminal').not.toContain(secret);
  expect(output, 'the secret text reached the terminal').not.toContain(
    secret.slice('holo_'.length)
  );
}

/** Runs one import-legacy invocation and proves it printed no secret. */
function importLegacy(
  persistTo: string,
  pairs: readonly string[],
  scopes: string,
  secret: string
): CliRun {
  const args = ['clients', 'import-legacy'];
  for (const pair of pairs) args.push('--hash', pair);
  args.push('--scopes', scopes, '--local');
  const run = holo(args, { persistTo });
  console.log(
    `[DOOR-020] holo ${args.join(' ')} -> exit ${run.status}\n${run.stdout}${run.stderr}`
  );
  expectNoSecret(run, secret);
  return run;
}

/** Runs one list and proves it printed no secret. */
function listClients(persistTo: string, secret: string): CliRun {
  const run = holo(['clients', 'list', '--local'], { persistTo });
  console.log(`[DOOR-020] holo clients list --local -> exit ${run.status}\n${run.stdout}`);
  expectNoSecret(run, secret);
  return run;
}

/** A JSON-RPC body read back from a door answer, whether JSON or SSE. */
interface JsonRpcAnswer {
  readonly id?: unknown;
  readonly error?: unknown;
}

function readJsonRpc(text: string): JsonRpcAnswer[] {
  const trimmed = text.trim();
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    const parsed: unknown = JSON.parse(trimmed);
    return Array.isArray(parsed) ? (parsed as JsonRpcAnswer[]) : [parsed as JsonRpcAnswer];
  }
  return trimmed
    .split('\n')
    .filter((line) => line.startsWith('data:'))
    .map((line) => JSON.parse(line.slice('data:'.length).trim()) as JsonRpcAnswer);
}

describe('DOOR-020 — an imported key opens the door as its named client', () => {
  it('DOOR-020-IMPORTED-KEY-OPENS-DOOR imports a pre-existing key from its hash, refuses a bad one and leaves an existing name alone', {
    timeout: CASE_TIMEOUT_MS,
  }, async () => {
    // ── Case 1: the import, then the door ────────────────────────────────
    const agentsSecret = newSecret();
    const agentsHash = sha256Hex(agentsSecret);
    expect(agentsHash, 'the digest is 64 lower-case hex characters').toMatch(/^[0-9a-f]{64}$/);

    const archive = await createLocalArchive();
    let door: Awaited<ReturnType<typeof startDoor>> | undefined;
    try {
      // The fixture's own record: a migrated archive with no client row.
      const empty = holo(['clients', 'list', '--local'], { persistTo: archive.persistTo });
      expect(empty.status).toBe(0);
      expect(tableRows(empty.stdout)).toHaveLength(0);

      // Step: import the pre-existing key from its digest only.
      const imported = importLegacy(
        archive.persistTo,
        [`${LEGACY_AGENTS}=${agentsHash}`],
        'archive:read',
        agentsSecret
      );
      expect(imported.status, 'a 64-hex pair is imported').toBe(0);
      expect(imported.stdout).toContain(`imported ${LEGACY_AGENTS}`);

      // Step: the operator reads the row before any door call.
      const firstList = listClients(archive.persistTo, agentsSecret);
      expect(firstList.status).toBe(0);
      const firstRow = rowFor(firstList.stdout, LEGACY_AGENTS);
      expect(cellAt(firstRow, 1), 'MAY is the imported scope in plain words').toBe('read');
      expect(cellAt(firstRow, 2), 'an unused key has never been used').toBe('never');
      expect(cellAt(firstRow, 3), 'KEY is the imported hint').toBe(IMPORTED_HINT);
      expect(tableRows(firstList.stdout), 'the list is not empty').toHaveLength(1);

      // Step: the door answers the pre-existing secret.
      door = await startDoor({ persistTo: archive.persistTo });

      const initialized = await rawPost(door.url, agentsSecret, INITIALIZE_BODY);
      console.log(`[DOOR-020] initialize with the imported secret -> ${initialized.status}`);
      expect(initialized.status, 'the imported secret completes initialize').toBe(200);
      const initializedAnswer = readJsonRpc(initialized.text).find((entry) => entry.id === 1);
      expect(
        initializedAnswer?.error,
        'the admitted initialize is not a protocol error'
      ).toBeUndefined();

      // Step: a bearer nobody imported is refused by code.
      const unknown = await rawPost(door.url, MADE_UP_KEY, TOOLS_LIST_BODY);
      console.log(
        `[DOOR-020] ${MADE_UP_KEY} -> ${unknown.status} body=${unknown.text.slice(0, 200)}`
      );
      expect(unknown.status, 'an unimported bearer is refused').toBe(401);
      const unknownBody = unknown.body as { code?: unknown };
      expect(unknownBody.code, 'the refusal names KEY_UNKNOWN').toBe('KEY_UNKNOWN');

      // Step: the official SDK client completes the same handshake.
      const client = await connectClient(door.url, agentsSecret);
      try {
        await client.ping();
      } finally {
        await client.close();
      }

      // Step: the admitted call moved LAST USED on that row only.
      const secondList = listClients(archive.persistTo, agentsSecret);
      expect(secondList.status).toBe(0);
      const usedRow = rowFor(secondList.stdout, LEGACY_AGENTS);
      expect(cellAt(usedRow, 2), 'an admitted call stamps a UTC time').toMatch(LAST_USED_STAMP);

      // Step: the same name again, with a different valid digest. It exists,
      // so nothing is written and the first secret keeps working.
      const otherHash = sha256Hex(`holo_other_${randomUUID()}`);
      expect(otherHash).not.toBe(agentsHash);
      const repeated = importLegacy(
        archive.persistTo,
        [`${LEGACY_AGENTS}=${otherHash}`],
        'archive:read',
        agentsSecret
      );
      expect(repeated.status, 'an existing name is not an error').toBe(0);
      expect(repeated.stdout).toContain(`exists ${LEGACY_AGENTS}`);

      const replayed = await rawPost(door.url, agentsSecret, TOOLS_LIST_BODY);
      console.log(`[DOOR-020] first secret after the repeated import -> ${replayed.status}`);
      expect(replayed.status, 'the first secret still opens the door').toBe(200);

      // Step: a 6-character digest is refused before any write.
      const short = importLegacy(archive.persistTo, ['short=abc123'], 'archive:read', agentsSecret);
      expect(short.status, 'a bad digest exits non-zero').not.toBe(0);
      expect(`${short.stdout}${short.stderr}`, 'the refusal names 64 hex characters').toContain(
        '64'
      );

      const afterShort = listClients(archive.persistTo, agentsSecret);
      expect(afterShort.status).toBe(0);
      const rows = tableRows(afterShort.stdout);
      expect(rows, 'a refused pair writes no row').toHaveLength(1);
      expect(
        rows.filter((row) => row[0] === 'short'),
        'the refused name is not in the list'
      ).toHaveLength(0);
    } finally {
      await door?.stop();
      archive.dispose();
    }

    // ── Case 2: an existing name is reported and left alone ──────────────
    const keepSecret = newSecret();
    const keepHash = sha256Hex(keepSecret);
    const secondArchive = await createLocalArchive();
    let secondDoor: Awaited<ReturnType<typeof startDoor>> | undefined;
    const secondSecret = keepSecret;
    try {
      const first = importLegacy(
        secondArchive.persistTo,
        [`${LEGACY_AGENTS}=${keepHash}`],
        'archive:read',
        secondSecret
      );
      expect(first.status).toBe(0);
      expect(first.stdout).toContain(`imported ${LEGACY_AGENTS}`);

      const replacement = sha256Hex(`holo_other_${randomUUID()}`);
      const again = importLegacy(
        secondArchive.persistTo,
        [`${LEGACY_AGENTS}=${replacement}`],
        'archive:read',
        secondSecret
      );
      expect(again.status, 'a repeated name exits zero').toBe(0);
      expect(again.stdout, 'the repeated name is reported as existing').toContain(
        `exists ${LEGACY_AGENTS}`
      );

      const refused = importLegacy(
        secondArchive.persistTo,
        ['short=abc123'],
        'archive:read',
        secondSecret
      );
      expect(refused.status, 'a 6-character digest exits non-zero').not.toBe(0);
      expect(`${refused.stdout}${refused.stderr}`).toContain('64');

      secondDoor = await startDoor({ persistTo: secondArchive.persistTo });
      const replayed = await rawPost(secondDoor.url, secondSecret, TOOLS_LIST_BODY);
      console.log(
        `[DOOR-020] case 2 — the first secret after a replacement attempt -> ${replayed.status}`
      );
      expect(replayed.status, 'the first secret was not replaced').toBe(200);

      const listed = listClients(secondArchive.persistTo, secondSecret);
      expect(listed.status).toBe(0);
      const rows = tableRows(listed.stdout);
      expect(rows, 'exactly one row survives both later calls').toHaveLength(1);
      expect(rowFor(listed.stdout, LEGACY_AGENTS)[3]).toBe(IMPORTED_HINT);

      // Step: the imported name holds spaces and parentheses, and revoke must
      // address it — the red-hat crossing case. Before the fix, `revoke`
      // enforced NAME_PATTERN and exited 2 without touching the row, so the one
      // key that opens production could not be killed.
      const revoked = holo(['clients', 'revoke', LEGACY_AGENTS, '--local'], {
        persistTo: secondArchive.persistTo,
      });
      console.log(
        `[DOOR-020] holo clients revoke '${LEGACY_AGENTS}' --local -> exit ${revoked.status}\n${revoked.stdout}${revoked.stderr}`
      );
      expectNoSecret(revoked, secondSecret);
      expect(revoked.status, 'a stored name with spaces is revocable').toBe(0);
      expect(revoked.stdout, 'the revoke line names the stored name').toContain(
        `revoked ${LEGACY_AGENTS} `
      );
      expect(revoked.stdout, 'the revoke line carries the UTC zone').toContain(' UTC');

      // Step: the revoked key dies — the door refuses its very next call.
      const afterRevoke = await rawPost(secondDoor.url, secondSecret, TOOLS_LIST_BODY);
      console.log(
        `[DOOR-020] the imported secret after revoke -> ${afterRevoke.status} body=${afterRevoke.text.slice(0, 200)}`
      );
      expect(afterRevoke.status, 'the revoked imported key is refused').toBe(401);
      expect((afterRevoke.body as { code?: unknown }).code, 'the refusal names KEY_REVOKED').toBe(
        'KEY_REVOKED'
      );

      // Step: the fix widened `revoke` only. `issue` must still refuse a name
      // with spaces, or the safety argument ("only revoke changed") is unpinned.
      const issueSpaced = holo(
        ['clients', 'issue', LEGACY_AGENTS, '--scopes', 'archive:read', '--local'],
        { persistTo: secondArchive.persistTo }
      );
      expect(issueSpaced.status, 'issue still refuses a name with spaces').toBe(2);
      expect(`${issueSpaced.stdout}${issueSpaced.stderr}`, 'no secret is printed').not.toContain(
        'secret:'
      );
    } finally {
      await secondDoor?.stop();
      secondArchive.dispose();
    }

    // ── Case 3: `--scopes none` still authenticates ──────────────────────
    const operatorSecret = newSecret();
    const operatorHash = sha256Hex(operatorSecret);
    const thirdArchive = await createLocalArchive();
    let thirdDoor: Awaited<ReturnType<typeof startDoor>> | undefined;
    try {
      const imported = importLegacy(
        thirdArchive.persistTo,
        [`${LEGACY_OPERATOR}=${operatorHash}`],
        'none',
        operatorSecret
      );
      expect(imported.status, 'a no-scope import succeeds').toBe(0);
      expect(imported.stdout).toContain(`imported ${LEGACY_OPERATOR}`);

      const listed = listClients(thirdArchive.persistTo, operatorSecret);
      expect(listed.status).toBe(0);
      const row = rowFor(listed.stdout, LEGACY_OPERATOR);
      expect(cellAt(row, 1), 'MAY reads none for an empty scope set').toBe('none');
      expect(cellAt(row, 3), 'KEY is the imported hint').toBe(IMPORTED_HINT);
      expect(tableRows(listed.stdout), 'the list is not empty').toHaveLength(1);

      thirdDoor = await startDoor({ persistTo: thirdArchive.persistTo });
      const initialized = await rawPost(thirdDoor.url, operatorSecret, INITIALIZE_BODY);
      console.log(
        `[DOOR-020] case 3 — initialize with the no-scope secret -> ${initialized.status}`
      );
      expect(initialized.status, 'a client with no scopes still authenticates').toBe(200);
      const answer = readJsonRpc(initialized.text).find((entry) => entry.id === 1);
      expect(answer?.error, 'the no-scope initialize is not a protocol error').toBeUndefined();
    } finally {
      await thirdDoor?.stop();
      thirdArchive.dispose();
    }
  });
});
