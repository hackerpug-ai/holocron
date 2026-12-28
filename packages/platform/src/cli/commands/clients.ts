/**
 * holo clients — the operator's client-key group for the archive door.
 *
 * The group parses its own arguments. `holo.ts` hands `clients …` here before
 * its global parser runs, because `--scopes`, `--env` and `--local` are this
 * group's flags and the global parser rejects every flag it does not know.
 *
 * What the group guarantees:
 *
 * - A secret is generated with a `holo_` prefix and printed exactly once, on
 *   stdout, and only after D1 confirmed the write. D1 stores its SHA-256 hex
 *   (`key_hash`) and the masked display string (`key_hint`) — never the secret,
 *   which is also never logged.
 * - `issue` writes the row itself through `wrangler d1 execute`, spawned from an
 *   argv array with piped stdio and its working directory at `packages/archive`.
 *   Piped stdio is what makes a refused credential fail closed instead of opening
 *   wrangler's login prompt.
 * - An ACTIVE name is refused: the single `INSERT … ON CONFLICT(name) DO UPDATE
 *   … WHERE revoked_at IS NOT NULL RETURNING name` returns no row, and a
 *   rowless RETURNING is the signal — wrangler's local `--json` carries only
 *   `meta.duration`, so a change count cannot be read (measured on 4.127.1).
 * - Every value that reaches SQL is validated first: `issue` validates its name
 *   against `NAME_PATTERN`, `revoke` accepts any non-empty stored name with no
 *   control character (so an imported `agents (shared key)` can be killed), and
 *   the scopes against the closed set below. Single quotes are doubled as the
 *   last line of defence, so no operator input is ever interpolated raw.
 * - `revoke` sets `revoked_at` on ONE row — `WHERE name = ? AND revoked_at IS
 *   NULL` — and prints `revoked <name> <YYYY-MM-DD> UTC` from the value D1
 *   returned, never from this laptop's clock. A name that a second revoke finds
 *   already revoked prints the date the FIRST revoke stored and moves nothing;
 *   the `revoked_at IS NULL` guard is what keeps that date still. A name that
 *   matches no row exits non-zero and changes nothing. There is no DELETE: a
 *   revoked client stays in `list` with its date until `issue` re-issues it.
 *   The running door reads the row on every call, so a revocation needs no
 *   deploy and no restart to apply on that client's next request.
 * - `import-legacy` writes a row from a digest it is GIVEN — `<name>=<sha256
 *   hex>` — so a key that existed before this CLI can become a named client
 *   without the secret ever reaching the command, its output or its log. Every
 *   pair is validated before the first write, the pair is split at its LAST `=`
 *   (a name may hold spaces and parentheses), and the digest is stored lower
 *   case. `ON CONFLICT(name) DO NOTHING RETURNING name` is the whole answer: a
 *   returned row prints `imported <name>`, no row prints `exists <name>` and
 *   changes nothing, and both exit `0`, so a second run is safe. `--scopes none`
 *   is the one entrypoint that stores an empty scope set, because `issue`
 *   refuses it. The row's hint is the literal `imported`.
 * - `list` reads the table with ONE SELECT, ordered by `created_at` then `name`,
 *   and formats it here rather than in SQL: `NAME  MAY  LAST USED  KEY  REVOKED`.
 *   MAY words each scope in ONE fixed order (`read`, `write`, `share`, `request
 *   research`, `deliver research`), never the order the operator typed, and says
 *   `none` for an empty set. LAST USED says `never` for a key no door call has
 *   used, else `YYYY-MM-DD HH:MM UTC`; REVOKED carries a UTC date, or nothing for
 *   an active client. KEY prints the stored `key_hint` unchanged. No secret, no
 *   `key_hash` and no raw scope name ever reaches the table.
 * - `packages/archive` is read as DATA (`wrangler.jsonc` through `Bun.JSONC`),
 *   never imported: the platform zone may import only fixtures.
 * - The repository is found from this file's own location, so the group works
 *   from any working directory — the same rule holo.ts follows.
 */
import { spawnSync } from 'node:child_process';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { archiveRefusal } from '../../way-back/old-system-pause.ts';

const HERE = path.dirname(fileURLToPath(import.meta.url));
// repo root: packages/platform/src/cli/commands/clients.ts → ../../../../
const REPO_ROOT = path.resolve(HERE, '../../../../..');
const ARCHIVE_DIR = path.join(REPO_ROOT, 'packages', 'archive');
const WRANGLER_CONFIG = path.join(ARCHIVE_DIR, 'wrangler.jsonc');

/** How long one wrangler statement may take before it is a failure. */
const WRANGLER_TIMEOUT_MS = 240_000;

/** The closed set of scopes a client may hold. Nothing else is accepted. */
const SCOPES = [
  'archive:read',
  'archive:write',
  'share:manage',
  'research:request',
  'research:operate',
] as const;

type Scope = (typeof SCOPES)[number];

/**
 * Each scope as the word a person reads, in ONE fixed order: the order this
 * table prints, never the order the scopes were typed or stored in.
 */
const MAY_WORDS: ReadonlyArray<readonly [Scope, string]> = [
  ['archive:read', 'read'],
  ['archive:write', 'write'],
  ['share:manage', 'share'],
  ['research:request', 'request research'],
  ['research:operate', 'deliver research'],
];

/** The columns `list` prints, in the order the operator reads them. */
const LIST_COLUMNS = ['NAME', 'MAY', 'LAST USED', 'KEY', 'REVOKED'] as const;

/** The fewest spaces that separate two columns. */
const COLUMN_GAP = 2;

/** The one SELECT `list` runs: every client, oldest first, then by name. */
const LIST_QUERY =
  'SELECT name, scopes, key_hint, last_used_at, revoked_at FROM client_keys ' +
  'ORDER BY created_at ASC, name ASC';

/** The usage line every refusal repeats, so the group always says what it does. */
const USAGE_LINE =
  'holo clients — usage: issue <name> --scopes <list> [--local | --env <name>], ' +
  'import-legacy --hash <name>=<sha256 hex> [--hash <name>=<sha256 hex> …] --scopes <list | none> ' +
  '[--local | --env <name>], revoke <name> [--local | --env <name>], ' +
  'list [--local | --env <name>]';

/** The `key_hint` every row this group imports carries. */
const IMPORTED_KEY_HINT = 'imported';

/** A digest reaches SQL only when it is the SHA-256 hex the door computes. */
const HASH_PATTERN = /^[0-9a-f]{64}$/;

/** True when any character would break the one-line table: a C0 control or DEL. */
function hasControlCharacter(value: string): boolean {
  for (const character of value) {
    const code = character.codePointAt(0) ?? 0;
    if (code < 0x20 || code === 0x7f) return true;
  }
  return false;
}

/**
 * The one UPDATE `revoke` runs. `strftime` is SQLite's UTC clock, so the stored
 * instant is the database's own and not this machine's; the `revoked_at IS NULL`
 * guard is what keeps a second revoke from moving the first date.
 */
const REVOKE_SQL_HEAD =
  "UPDATE client_keys SET revoked_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') " + 'WHERE name = ';

/** Reads the stored date of a name the UPDATE did not match. */
const REVOKED_AT_QUERY = 'SELECT revoked_at FROM client_keys WHERE name = ';

/** A timestamp D1 stored: an ISO-8601 UTC date and the minute it names. */
const UTC_STAMP = /^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2})/;

/** A name reaches SQL only when it matches this: no quotes, no spaces, no `;`. */
const NAME_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,63}$/;

/**
 * The one refusal every caller without account authority gets. It names
 * Cloudflare authorization because that — not a client secret — is what the
 * write needs.
 */
const AUTHORIZATION_REFUSAL =
  'Cloudflare authorization refused — this change needs an account credential with D1 access. ' +
  'Set CLOUDFLARE_API_TOKEN for the account that owns the archive, or run `wrangler login`.';

/** What wrangler prints when it has no credential and what it prints when it rejects one. */
const AUTHORIZATION_FAILURE =
  /CLOUDFLARE_API_TOKEN|Authentication error|Invalid API Token|Unauthorized|not logged in|not authenticated|code: 10000|code: 9109/i;

interface ArchiveEnvironment {
  readonly vars?: { readonly DOOR_URL?: string };
  readonly d1_databases?: ReadonlyArray<{ readonly binding?: string }>;
}

interface ArchiveWranglerConfig extends ArchiveEnvironment {
  readonly dev?: { readonly port?: number };
  readonly env?: Readonly<Record<string, ArchiveEnvironment>>;
}

interface ExecuteAnswer {
  readonly results?: unknown;
  readonly success?: boolean;
  readonly error?: unknown;
}

type Target =
  | { readonly kind: 'local' }
  | { readonly kind: 'environment'; readonly name: string }
  | { readonly kind: 'production' };

/** A failure with the exit code the group should end on. */
class ClientsError extends Error {
  readonly exitCode: number;

  constructor(message: string, exitCode = 1) {
    super(message);
    this.name = 'ClientsError';
    this.exitCode = exitCode;
  }
}

interface ParsedGroup {
  readonly subcommand: string | null;
  readonly positional: readonly string[];
  readonly scopes: string | null;
  readonly hashes: readonly string[];
  readonly environment: string | null;
  readonly local: boolean;
  readonly help: boolean;
}

/**
 * Runs `holo clients …`. `argv` is everything after the `clients` token.
 * Returns the process exit code; it never calls `process.exit` itself.
 */
export function runClientsGroup(argv: readonly string[]): number {
  try {
    return run(argv);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    process.stderr.write(`holo clients: ${message}\n`);
    return error instanceof ClientsError ? error.exitCode : 1;
  }
}

function run(argv: readonly string[]): number {
  const parsed = parseGroup(argv);

  if (parsed.help || parsed.subcommand === null) {
    printUsage(parsed.help ? 0 : 2);
    return parsed.help ? 0 : 2;
  }

  const target = resolveTarget(parsed);
  const config = readArchiveConfig();

  switch (parsed.subcommand) {
    case 'issue':
      return issue(parsed, target, config);
    case 'import-legacy':
      return importLegacy(parsed, target, config);
    case 'revoke':
      return revoke(parsed, target, config);
    case 'list':
      return list(target, config);
    default:
      process.stderr.write(
        `holo clients: unknown subcommand: ${parsed.subcommand}\n${USAGE_LINE}\n`
      );
      return 2;
  }
}

function parseGroup(argv: readonly string[]): ParsedGroup {
  let scopes: string | null = null;
  let environment: string | null = null;
  let local = false;
  let help = false;
  const positional: string[] = [];
  const hashes: string[] = [];

  for (let index = 0; index < argv.length; index += 1) {
    const token = argv[index] as string;

    if (token === '--help' || token === '-h') {
      help = true;
    } else if (token === '--local') {
      local = true;
    } else if (token === '--scopes') {
      index += 1;
      scopes = argv[index] ?? null;
    } else if (token.startsWith('--scopes=')) {
      scopes = token.slice('--scopes='.length);
    } else if (token === '--hash') {
      index += 1;
      const pair = argv[index];
      if (pair === undefined) {
        throw new ClientsError('--hash needs a <name>=<sha256 hex> pair', 2);
      }
      hashes.push(pair);
    } else if (token.startsWith('--hash=')) {
      hashes.push(token.slice('--hash='.length));
    } else if (token === '--env') {
      index += 1;
      environment = argv[index] ?? null;
    } else if (token.startsWith('--env=')) {
      environment = token.slice('--env='.length);
    } else if (token.startsWith('-')) {
      throw new ClientsError(`unknown flag: ${token}`, 2);
    } else {
      positional.push(token);
    }
  }

  const [subcommand = null, ...rest] = positional;
  return { subcommand, positional: rest, scopes, hashes, environment, local, help };
}

function resolveTarget(parsed: ParsedGroup): Target {
  if (parsed.local && parsed.environment !== null) {
    throw new ClientsError('--local and --env name different archives; pass one of them', 2);
  }
  if (parsed.local) return { kind: 'local' };
  if (parsed.environment !== null) {
    if (parsed.environment === '') throw new ClientsError('--env needs a name', 2);
    return { kind: 'environment', name: parsed.environment };
  }
  return { kind: 'production' };
}

function printUsage(exitCode: number): void {
  const usage = [
    'holo clients — issue, import, revoke and read the archive door client keys',
    '',
    '  holo clients issue <name> --scopes <list> [--local | --env <name>]',
    '  holo clients import-legacy --hash <name>=<sha256 hex> [--hash <name>=<sha256 hex> …]',
    '                            --scopes <list | none> [--local | --env <name>]',
    '  holo clients revoke <name> [--local | --env <name>]',
    '  holo clients list [--local | --env <name>]',
    '',
    `  scopes: ${SCOPES.join(', ')}`,
    '  import-legacy takes a SHA-256 digest and no secret; `--scopes none` stores an empty set',
    '  targets: --local (run-scoped D1 via HOLO_ARCHIVE_PERSIST_TO), --env <name>, or production',
  ].join('\n');
  const stream = exitCode === 0 ? process.stdout : process.stderr;
  stream.write(`${usage}\n`);
}

// ── the three subcommands ──────────────────────────────────────────────────

function issue(parsed: ParsedGroup, target: Target, config: ArchiveWranglerConfig): number {
  const name = requireName(parsed, 'issue');
  const scopes = requireScopes(parsed.scopes);

  const secret = generateSecret();
  const keyHash = createHash('sha256').update(secret, 'utf8').digest('hex');
  const keyHint = `holo_…${secret.slice(-4)}`;
  const createdAt = new Date().toISOString();

  // One statement serves a new name and a revoked name. An active name matches
  // the conflict target but fails the WHERE, so it returns no row and no secret
  // is printed.
  const statement = [
    insertClientSql({ name, hash: keyHash, keyHint, scopes, createdAt }),
    'ON CONFLICT(name) DO UPDATE SET',
    '  key_hash = excluded.key_hash, key_hint = excluded.key_hint,',
    '  scopes = excluded.scopes, revoked_at = NULL',
    'WHERE client_keys.revoked_at IS NOT NULL',
    'RETURNING name',
  ].join('\n');

  const rows = executeSql(target, config, statement);
  if (rows.length === 0) {
    throw new ClientsError(
      `The name ${name} is already issued to an existing client. ` +
        'That client was not changed, and no new secret was created. ' +
        'Choose another name or revoke that client first.'
    );
  }

  // Only now, with D1's confirmation in hand, does the secret reach stdout.
  process.stdout.write(
    [
      `client: ${name}`,
      `scopes: ${scopes.join(',')}`,
      `door: ${doorUrl(target, config)}`,
      `secret: ${secret}`,
      '',
    ].join('\n')
  );
  return 0;
}

/**
 * Imports keys that already exist as named clients, from their SHA-256 digest.
 *
 * The command is never given a secret and never prints one: the operator supplies
 * `<name>=<sha256 hex>` pairs, and each pair becomes one `client_keys` row whose
 * `key_hint` is `imported`. The door then resolves that digest exactly as it
 * resolves one `issue` minted.
 *
 * Three rules, in this order:
 *
 * 1. every pair is validated — split at the LAST `=` so a name may hold spaces
 *    and parentheses, trimmed, lower-cased, 64 hex characters — before the first
 *    write, so one bad pair writes no row at all;
 * 2. a name that already has a row is left untouched: `ON CONFLICT(name) DO
 *    NOTHING RETURNING name` returns no row, and a rowless RETURNING is the
 *    signal (wrangler's local `--json` carries no change count);
 * 3. both answers exit `0`, so a second run of the same import is safe.
 */
function importLegacy(parsed: ParsedGroup, target: Target, config: ArchiveWranglerConfig): number {
  const scopes = importedScopes(parsed.scopes);
  // Parsed and validated in full before the loop below writes anything.
  const rows = parsed.hashes.map((pair) => pairOf(pair));
  if (rows.length === 0) {
    throw new ClientsError('import-legacy: give at least one --hash <name>=<sha256 hex> pair', 2);
  }

  const createdAt = new Date().toISOString();
  for (const row of rows) {
    const statement = [
      insertClientSql({
        name: row.name,
        hash: row.hash,
        keyHint: IMPORTED_KEY_HINT,
        scopes,
        createdAt,
      }),
      'ON CONFLICT(name) DO NOTHING',
      'RETURNING name',
    ].join('\n');

    const made = executeSql(target, config, statement);
    // The RETURNING row is the only proof a row was written.
    process.stdout.write(made.length === 1 ? `imported ${row.name}\n` : `exists ${row.name}\n`);
  }
  return 0;
}

/** One validated `<name>=<sha256 hex>` pair. */
interface ImportPair {
  readonly name: string;
  readonly hash: string;
}

/**
 * Cuts one `--hash` pair into its name and its digest.
 *
 * The cut is the LAST `=`, because a name may hold `=` — and spaces, parentheses
 * and quotes. Only the digest is normalised (trimmed, lower-cased: `shasum -a
 * 256` prints lower case and the door hashes the bearer to lower case). A name is
 * stored as the operator wrote it; the column is only ever reached through
 * `sqlText`, which doubles its single quotes.
 */
function pairOf(pair: string): ImportPair {
  const cut = pair.lastIndexOf('=');
  const name = cut > 0 ? pair.slice(0, cut).trim() : '';
  const hash =
    cut > 0
      ? pair
          .slice(cut + 1)
          .trim()
          .toLowerCase()
      : '';

  if (name === '' || hasControlCharacter(name) || !HASH_PATTERN.test(hash)) {
    const subject = name === '' ? pair : name;
    throw new ClientsError(
      `import-legacy: ${subject}: the hash must be 64 hex characters (the SHA-256 of the key)`,
      2
    );
  }
  return { name, hash };
}

/**
 * The scopes an import stores. `none` is the literal that stores an empty set —
 * the one entrypoint able to, because `issue` refuses an empty list. Every other
 * value goes through the group's ONE scope validator.
 */
function importedScopes(raw: string | null): readonly Scope[] {
  if (raw !== null && raw.trim().toLowerCase() === 'none') return [];
  return requireScopes(raw);
}

/** One row to insert: the columns `issue` and `import-legacy` share. */
interface NewClientRow {
  readonly name: string;
  readonly scopes: readonly Scope[];
  readonly hash: string;
  readonly keyHint: string;
  readonly createdAt: string;
}

/**
 * The `INSERT … VALUES (…)` prefix both writers use, so there is one row shape
 * and one quoting rule. The caller appends its own conflict clause and RETURNING.
 */
function insertClientSql(row: NewClientRow): string {
  return [
    'INSERT INTO client_keys (clientId, name, scopes, key_hash, key_hint, created_at)',
    `VALUES (${sqlText(randomUUID())}, ${sqlText(row.name)}, ${sqlText(JSON.stringify(row.scopes))}, ` +
      `${sqlText(row.hash)}, ${sqlText(row.keyHint)}, ${sqlText(row.createdAt)})`,
  ].join('\n');
}

/**
 * Sets `revoked_at` on exactly one named client and prints the stored date.
 *
 * The journal fence can abort the UPDATE while the archive is moving.
 * Otherwise the command has three answers:
 *
 * - the UPDATE matched: one row came back, so its `revoked_at` — D1's own UTC
 *   clock — is the date printed;
 * - the UPDATE matched nothing and the row is already revoked: the stored date
 *   is printed unchanged, because a second revoke must not move it;
 * - the name has no row: nothing was changed, so the operator is told, and the
 *   exit code is non-zero.
 */
function revoke(parsed: ParsedGroup, target: Target, config: ArchiveWranglerConfig): number {
  const name = requireStoredName(parsed, 'revoke');

  // One statement does the work, and its RETURNING row is the proof: an empty
  // answer means the guard refused, not that the row is gone.
  const statement = [
    `${REVOKE_SQL_HEAD}${sqlText(name)} AND revoked_at IS NULL`,
    'RETURNING name, revoked_at',
  ].join('\n');

  const updated = executeSql(target, config, statement, name);
  const matched = updated[0];
  if (matched !== undefined) {
    printRevoked(name, revokedDate(name, matched.revoked_at));
    return 0;
  }

  const stored = executeSql(target, config, `${REVOKED_AT_QUERY}${sqlText(name)}`);
  const row = stored[0];
  if (row === undefined) {
    throw new ClientsError(
      `${name} is not a client — no client row was changed. ` +
        '`holo clients issue ' +
        `${name} --scopes <list>` +
        '` creates one; `holo clients list` shows the names that exist.'
    );
  }

  const date = utcStamp(row.revoked_at);
  if (date === null) {
    // The row exists and is active, yet the guarded UPDATE matched nothing:
    // something outside this command moved the row between the two statements.
    throw new ClientsError(
      `${name} is active but no revocation was recorded — run the command again.`
    );
  }
  printRevoked(name, date.date);
  return 0;
}

/** The UTC day of the instant D1 returned for the row just revoked. */
function revokedDate(name: string, raw: unknown): string {
  const stamp = utcStamp(raw);
  if (stamp === null) {
    throw new ClientsError(`D1 stored no revoked_at for ${name}, which the UPDATE reported`);
  }
  return stamp.date;
}

/** The one line a revoke prints: the name, the stored UTC day, the zone. */
function printRevoked(name: string, date: string): void {
  process.stdout.write(`revoked ${name} ${date} UTC\n`);
}

function list(target: Target, config: ArchiveWranglerConfig): number {
  // ONE SELECT. A second query per row is how a list becomes a round-trip farm.
  const rows = executeSql(target, config, LIST_QUERY);

  const table: string[][] = [[...LIST_COLUMNS], ...rows.map((row) => cellsOf(row))];
  // Pad each column to its longest cell plus the gap, so a cell that holds a
  // single space (`LAST USED`, `read, write`) still reads as one column.
  const widths = LIST_COLUMNS.map(
    (_column, index) => Math.max(...table.map((cells) => (cells[index] ?? '').length)) + COLUMN_GAP
  );

  const lines = [
    `door: ${doorUrl(target, config)}`,
    ...table.map((cells) => padRow(cells, widths)),
  ];
  process.stdout.write(`${lines.join('\n')}\n`);
  return 0;
}

/** One stored row as the cells the table prints, in the column order above. */
function cellsOf(row: Record<string, unknown>): string[] {
  const name = String(row.name ?? '');
  return [
    name,
    mayWords(parseStoredScopes(name, row.scopes)),
    lastUsedText(row.last_used_at),
    // The stored hint, unchanged: a row made by `import-legacy` reads `imported`.
    String(row.key_hint ?? ''),
    revokedText(row.revoked_at),
  ];
}

/**
 * Joins the cells with the column padding; a trailing cell is never padded.
 *
 * Exported for MOVE-006, whose parity table lines up the same way `holo clients
 * list` does: one padding rule, never a second copy of it.
 */
export function padRow(cells: readonly string[], widths: readonly number[]): string {
  return cells
    .map((cell, index) =>
      index === cells.length - 1 ? cell : cell.padEnd(widths[index] as number)
    )
    .join('')
    .trimEnd();
}

/**
 * The scopes a row holds, read from the JSON array D1 stores.
 *
 * Fails closed rather than lying: a value that is not a JSON array of the closed
 * scope set means this CLI is older than the data it is reading, and printing
 * `none` or the raw name would both be wrong answers.
 */
function parseStoredScopes(name: string, raw: unknown): readonly Scope[] {
  if (typeof raw !== 'string' || raw === '') {
    throw new ClientsError(`client ${name} holds no scopes text in D1`);
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw) as unknown;
  } catch {
    throw new ClientsError(`client ${name} holds a scopes value that is not JSON: ${raw}`);
  }
  if (!Array.isArray(parsed) || !parsed.every((value) => typeof value === 'string')) {
    throw new ClientsError(
      `client ${name} holds a scopes value that is not a list of names: ${raw}`
    );
  }

  const scopes: Scope[] = [];
  for (const value of parsed as string[]) {
    if (!isScope(value)) {
      throw new ClientsError(
        `client ${name} holds the scope ${value}, which this holo does not know — ` +
          `the closed set is: ${SCOPES.join(', ')}`
      );
    }
    scopes.push(value);
  }
  return scopes;
}

/** What the client may do, in plain words in the fixed order; `none` if nothing. */
function mayWords(scopes: readonly Scope[]): string {
  const words = MAY_WORDS.filter(([scope]) => scopes.includes(scope)).map(([, word]) => word);
  return words.length === 0 ? 'none' : words.join(', ');
}

/** `never` for a key no door call has used, else the stored UTC time. */
function lastUsedText(raw: unknown): string {
  const stamp = utcStamp(raw);
  return stamp === null ? 'never' : `${stamp.date} ${stamp.time} UTC`;
}

/** A UTC date for a revoked client, nothing for an active one. */
function revokedText(raw: unknown): string {
  const stamp = utcStamp(raw);
  return stamp === null ? '' : stamp.date;
}

/**
 * The date and minute of a stored timestamp. The value D1 holds is already UTC
 * (`strftime('%Y-%m-%dT%H:%M:%fZ', 'now')`), so it is cut, never converted from
 * the laptop clock. A value that names no date is a failure, not a blank.
 */
function utcStamp(raw: unknown): { readonly date: string; readonly time: string } | null {
  if (raw === null || raw === undefined || raw === '') return null;
  const text = String(raw);
  const match = UTC_STAMP.exec(text);
  if (match === null) {
    throw new ClientsError(`D1 holds a time that is not an ISO-8601 UTC stamp: ${text}`);
  }
  return { date: match[1] as string, time: match[2] as string };
}

function requireName(parsed: ParsedGroup, subcommand: string): string {
  const [name, ...extra] = parsed.positional;
  if (name === undefined) throw new ClientsError(`${subcommand} needs a client name`, 2);
  if (extra.length > 0)
    throw new ClientsError(
      `${subcommand} takes one client name, got: ${name}, ${extra.join(', ')}`,
      2
    );
  if (!NAME_PATTERN.test(name)) {
    throw new ClientsError(
      `invalid client name: ${name} — use 1-64 letters, digits, dots, colons, dashes or underscores, starting with a letter or digit`,
      2
    );
  }
  return name;
}

/**
 * A name `revoke` will address. `issue` mints names under `NAME_PATTERN`, but
 * `import-legacy` stores the name exactly as the operator wrote it, so a stored
 * row may hold spaces, parentheses and quotes (`agents (shared key)` is the
 * production one). `revoke` must accept whatever a row can hold, or the key
 * that opens the door cannot be killed. The one rule kept is the table's: a
 * control character would break the one-line output, so it stays refused; the
 * name reaches SQL only through `sqlText`, which doubles its quotes.
 */
function requireStoredName(parsed: ParsedGroup, subcommand: string): string {
  const [name, ...extra] = parsed.positional;
  if (name === undefined) throw new ClientsError(`${subcommand} needs a client name`, 2);
  if (extra.length > 0)
    throw new ClientsError(
      `${subcommand} takes one client name, got: ${name}, ${extra.join(', ')}`,
      2
    );
  if (name === '' || hasControlCharacter(name)) {
    throw new ClientsError(
      `invalid client name: the name must be non-empty and hold no control character`,
      2
    );
  }
  return name;
}

function requireScopes(raw: string | null): readonly Scope[] {
  if (raw === null || raw.trim() === '') {
    throw new ClientsError(
      `--scopes is required and must name at least one of: ${SCOPES.join(', ')}`,
      2
    );
  }
  const requested = raw
    .split(',')
    .map((value) => value.trim())
    .filter((value) => value !== '');
  if (requested.length === 0) {
    throw new ClientsError(`--scopes must name at least one of: ${SCOPES.join(', ')}`, 2);
  }

  const accepted = new Set<Scope>();
  for (const value of requested) {
    if (!isScope(value)) {
      throw new ClientsError(
        `unknown scope: ${value} — the closed set is: ${SCOPES.join(', ')}`,
        2
      );
    }
    accepted.add(value);
  }
  return [...accepted];
}

function isScope(value: string): value is Scope {
  return (SCOPES as readonly string[]).includes(value);
}

// ── wrangler, D1 and the door address ──────────────────────────────────────

/**
 * Reads `packages/archive/wrangler.jsonc` as data. `Bun.JSONC.parse` keeps the
 * file's comments legal, and nothing here imports the archive package.
 *
 * Exported for MOVE-007's known-answer run, which reads the same file for the
 * `--env` it was given: one reader, so the CLI and the run can never disagree
 * about which door an environment names.
 */
export function readArchiveConfig(): ArchiveWranglerConfig {
  return Bun.JSONC.parse(readFileSync(WRANGLER_CONFIG, 'utf8')) as ArchiveWranglerConfig;
}

function wranglerBin(): string {
  const local = path.join(ARCHIVE_DIR, 'node_modules', '.bin', 'wrangler');
  if (existsSync(local)) return local;
  return path.join(REPO_ROOT, 'node_modules', '.bin', 'wrangler');
}

function d1BindingFor(target: Target, config: ArchiveWranglerConfig): string {
  const scoped = target.kind === 'environment' ? config.env?.[target.name] : undefined;
  const binding = scoped?.d1_databases?.[0]?.binding ?? config.d1_databases?.[0]?.binding;
  if (binding === undefined || binding === '') {
    throw new ClientsError(`${WRANGLER_CONFIG} names no D1 binding for this target`);
  }
  return binding;
}

/**
 * The door one target answers on.
 *
 * Exported for MOVE-007: the known-answer run reads the door address of the
 * `--env` it was given from this one function, so no address is ever a literal
 * in the runner or in a test.
 */
export function doorUrl(target: Target, config: ArchiveWranglerConfig): string {
  if (target.kind === 'local') {
    const port = config.dev?.port ?? 8787;
    return `http://127.0.0.1:${port}/mcp`;
  }
  const url =
    target.kind === 'environment'
      ? config.env?.[target.name]?.vars?.DOOR_URL
      : config.vars?.DOOR_URL;
  if (url === undefined || url === '') {
    throw new ClientsError(`${WRANGLER_CONFIG} names no DOOR_URL for this target`);
  }
  return url;
}

/** Only a failed revoke UPDATE can establish that an active key was fenced. */
function checkRevokeFence(name: string | undefined, output: string): void {
  if (!name || !/\bARCHIVE_PAUSED\b/.test(output)) return;
  const paused = archiveRefusal(new Error('ARCHIVE_PAUSED'));
  if (paused) {
    throw new ClientsError(`${paused.body.message}\n${name} still works: nothing was revoked.`);
  }
}

/**
 * Runs one statement through `wrangler d1 execute … --json` and returns the rows
 * it printed.
 *
 * The child process is spawned from an argv array (never a shell string) with
 * piped stdio, so a caller with no credential fails closed: wrangler cannot open
 * a login prompt on a pipe, and its refusal is mapped onto the one line that
 * names Cloudflare authorization.
 */
function executeSql(
  target: Target,
  config: ArchiveWranglerConfig,
  sql: string,
  revokeName?: string
): readonly Record<string, unknown>[] {
  const binding = d1BindingFor(target, config);
  const args = ['d1', 'execute', binding, '--json', '--command', sql];

  if (target.kind === 'local') {
    args.push('--local');
    const persistTo = process.env.HOLO_ARCHIVE_PERSIST_TO;
    if (persistTo !== undefined && persistTo !== '') args.push('--persist-to', persistTo);
  } else {
    args.push('--remote');
    if (target.kind === 'environment') args.push('--env', target.name);
  }

  const result = spawnSync(wranglerBin(), args, {
    cwd: ARCHIVE_DIR,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, CI: '1', WRANGLER_SEND_METRICS: 'false' },
    timeout: WRANGLER_TIMEOUT_MS,
  });

  if (result.error !== undefined) {
    throw new ClientsError(`wrangler did not run: ${result.error.message}`);
  }

  const stdout = result.stdout ?? '';
  const stderr = result.stderr ?? '';

  if (result.status !== 0) {
    if (target.kind !== 'local' && AUTHORIZATION_FAILURE.test(`${stdout}\n${stderr}`)) {
      throw new ClientsError(AUTHORIZATION_REFUSAL);
    }
    // Wrangler's multiline JSON often has just an opening brace on line one.
    checkRevokeFence(revokeName, `${stdout}\n${stderr}`);
    throw new ClientsError(
      `wrangler d1 execute ${binding} exited ${String(result.status)}: ${firstFailureText(stdout, stderr)}`
    );
  }

  const answers = parseAnswers(stdout);
  const first = answers[0];
  if (first === undefined) {
    throw new ClientsError(`wrangler printed no answer for ${binding}: ${stdout}${stderr}`);
  }
  if (first.success === false || first.error !== undefined) {
    checkRevokeFence(revokeName, `${stdout}\n${stderr}`);
  }
  if (first.success === false) {
    throw new ClientsError(`wrangler reported a failure: ${String(first.error ?? '')}`);
  }
  if (!Array.isArray(first.results)) {
    throw new ClientsError(`wrangler printed no results array for ${binding}: ${stdout}`);
  }
  return first.results as Record<string, unknown>[];
}

/** An empty answer, a JSON error object, or a decorative line — whichever came. */
function firstFailureText(stdout: string, stderr: string): string {
  const trimmed = `${stdout}\n${stderr}`.trim();
  if (trimmed === '') return 'no output';
  const firstLine = trimmed.split('\n')[0] ?? '';
  return firstLine.length > 400 ? `${firstLine.slice(0, 400)}…` : firstLine;
}

/**
 * `wrangler … --json` prints `[{ results, success, meta }]`, and on a failure it
 * may print `{ error: { text } }` instead. A direct parse is the normal path; the
 * bracket slice covers a future version that mixes decorative lines into stdout.
 */
function parseAnswers(stdout: string): ExecuteAnswer[] {
  try {
    const direct = JSON.parse(stdout) as unknown;
    if (Array.isArray(direct)) return direct as ExecuteAnswer[];
    if (direct !== null && typeof direct === 'object') return [direct as ExecuteAnswer];
  } catch {
    // Fall through to the bracketed slice below.
  }

  const start = stdout.indexOf('[');
  const end = stdout.lastIndexOf(']');
  if (start !== -1 && end > start) {
    const sliced = JSON.parse(stdout.slice(start, end + 1)) as unknown;
    if (Array.isArray(sliced)) return sliced as ExecuteAnswer[];
  }
  throw new ClientsError('wrangler printed no JSON answer');
}

/** A SQL string literal with single quotes doubled. */
function sqlText(value: string): string {
  return `'${value.replace(/'/g, "''")}'`;
}

/** `holo_` plus 32 random bytes, base64url — 43 characters after the prefix. */
function generateSecret(): string {
  return `holo_${randomBytes(32).toString('base64url')}`;
}
