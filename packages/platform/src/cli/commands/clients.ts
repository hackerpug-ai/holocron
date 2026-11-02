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
 * - Every value that reaches SQL is validated first: the name against a fixed
 *   pattern, the scopes against the closed set below. Single quotes are doubled
 *   as the last line of defence, so no operator input is ever interpolated raw.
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
    case 'list':
      return list(target, config);
    default:
      process.stderr.write(
        `holo clients: unknown subcommand: ${parsed.subcommand}\n` +
          'holo clients — usage: issue <name> --scopes <list> [--local | --env <name>], list [--local | --env <name>]\n'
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
  return { subcommand, positional: rest, scopes, environment, local, help };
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
    'holo clients — issue and read the archive door client keys',
    '',
    '  holo clients issue <name> --scopes <list> [--local | --env <name>]',
    '  holo clients list [--local | --env <name>]',
    '',
    `  scopes: ${SCOPES.join(', ')}`,
    '  targets: --local (run-scoped D1 via HOLO_ARCHIVE_PERSIST_TO), --env <name>, or production',
  ].join('\n');
  const stream = exitCode === 0 ? process.stdout : process.stderr;
  stream.write(`${usage}\n`);
}

// ── the two subcommands ────────────────────────────────────────────────────

function issue(parsed: ParsedGroup, target: Target, config: ArchiveWranglerConfig): number {
  const name = requireName(parsed);
  const scopes = requireScopes(parsed.scopes);

  const secret = generateSecret();
  const keyHash = createHash('sha256').update(secret, 'utf8').digest('hex');
  const keyHint = `holo_…${secret.slice(-4)}`;
  const createdAt = new Date().toISOString();

  // One statement serves a new name and a revoked name. An active name matches
  // the conflict target but fails the WHERE, so it returns no row and no secret
  // is printed.
  const statement = [
    'INSERT INTO client_keys (clientId, name, scopes, key_hash, key_hint, created_at)',
    `VALUES (${sqlText(randomUUID())}, ${sqlText(name)}, ${sqlText(JSON.stringify(scopes))}, ` +
      `${sqlText(keyHash)}, ${sqlText(keyHint)}, ${sqlText(createdAt)})`,
    'ON CONFLICT(name) DO UPDATE SET',
    '  key_hash = excluded.key_hash, key_hint = excluded.key_hint,',
    '  scopes = excluded.scopes, revoked_at = NULL',
    'WHERE client_keys.revoked_at IS NOT NULL',
    'RETURNING name',
  ].join('\n');

  const rows = executeSql(target, config, statement);
  if (rows.length === 0) {
    throw new ClientsError(
      `${name} is already issued and active — no new secret was created. Revoke it first to re-issue.`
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

function list(target: Target, config: ArchiveWranglerConfig): number {
  const rows = executeSql(
    target,
    config,
    'SELECT name, key_hint FROM client_keys ORDER BY name ASC'
  );

  const nameWidth = rows.reduce(
    (width, row) => Math.max(width, String(row.name ?? '').length),
    'NAME'.length
  );
  const lines = [`door: ${doorUrl(target, config)}`, `${'NAME'.padEnd(nameWidth)}  KEY`];
  for (const row of rows) {
    lines.push(`${String(row.name ?? '').padEnd(nameWidth)}  ${String(row.key_hint ?? '')}`);
  }
  process.stdout.write(`${lines.join('\n')}\n`);
  return 0;
}

function requireName(parsed: ParsedGroup): string {
  const [name, ...extra] = parsed.positional;
  if (name === undefined) throw new ClientsError('issue needs a client name', 2);
  if (extra.length > 0)
    throw new ClientsError(`issue takes one client name, got: ${name}, ${extra.join(', ')}`, 2);
  if (!NAME_PATTERN.test(name)) {
    throw new ClientsError(
      `invalid client name: ${name} — use 1-64 letters, digits, dots, colons, dashes or underscores, starting with a letter or digit`,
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
 */
function readArchiveConfig(): ArchiveWranglerConfig {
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

function doorUrl(target: Target, config: ArchiveWranglerConfig): string {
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
  sql: string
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
    throw new ClientsError(
      `wrangler d1 execute ${binding} exited ${String(result.status)}: ${firstFailureText(stdout, stderr)}`
    );
  }

  const answers = parseAnswers(stdout);
  const first = answers[0];
  if (first === undefined) {
    throw new ClientsError(`wrangler printed no answer for ${binding}: ${stdout}${stderr}`);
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
