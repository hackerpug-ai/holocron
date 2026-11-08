/**
 * MOVE-011 — `readDestination(env)`: what a named archive environment holds.
 *
 * One rehearsal command answers the same three counts the finish line compares:
 * each moving table's row count from the environment's own D1, every object's key
 * and size from its own R2 bucket, and every vector id from its own Vectorize
 * index.
 *
 * What this module guarantees:
 *
 * - Production is never read. The top-level configuration of
 *   `packages/archive/wrangler.jsonc` IS production, so a call that names no
 *   environment — and a call that names an environment the file does not declare
 *   — is refused by name before any network call, with the one sentence an
 *   operator can act on.
 * - Nothing but a `SELECT` reaches D1. The guard refuses any statement that does
 *   not start with `SELECT`, as the archive lane's `d1Rows()` does.
 * - `wrangler vectorize list-vectors` is followed to its last page, so an index
 *   above one page is counted whole; the R2 list follows its cursor the same way.
 * - The Cloudflare credential is read from the environment or from the account
 *   wrangler is already logged in as, and it never reaches an error message, a
 *   log line or this module's return value.
 *
 * `wrangler.jsonc` is read as DATA. This package never imports archive code.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { MOVING_TABLES, type MovingTable } from './bundle.ts';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(HERE, '../../../..');
const ARCHIVE_DIR = path.join(REPO_ROOT, 'packages/archive');
const WRANGLER_CONFIG = path.join(ARCHIVE_DIR, 'wrangler.jsonc');

/** Every rehearsal command's refusal of the top-level (production) configuration. */
export const PRODUCTION_REFUSAL =
  'holo migrate: production is never read or written by a rehearsal command; pass --env <rehearsal stack>';

/** How long one wrangler call gets. A remote count is seconds; a hang is a bug. */
const WRANGLER_TIMEOUT_MS = 180_000;
/** The R2 list API's largest page. */
const R2_PAGE_SIZE = 1000;
/** `list-vectors` takes at most 1,000 ids per page on wrangler 4.127.1. */
const VECTOR_PAGE_SIZE = 1000;
/** A paging loop that never ends is a bug, not a slow archive. */
const MAX_PAGES = 10_000;
/** The account R2 list endpoint. */
const R2_API = 'https://api.cloudflare.com/client/v4/accounts';

/** One object in the bucket: its key and its size in bytes. */
export interface DestinationObject {
  readonly key: string;
  readonly size: number;
}

/** A named environment's counts, read from that environment's own services. */
export interface Destination {
  /** The environment this was read from. */
  readonly env: string;
  /** The Cloudflare account both the D1 and the bucket live in. */
  readonly accountId: string;
  /** The environment's D1 database name. */
  readonly database: string;
  /** The environment's R2 bucket name. */
  readonly bucket: string;
  /** The environment's Vectorize index name. */
  readonly index: string;
  /** Each moving table's row count, from this environment's D1. */
  readonly tables: Readonly<Record<MovingTable, number>>;
  /** Every object in this environment's bucket, by key. */
  readonly r2Objects: readonly DestinationObject[];
  /** Every vector id in this environment's index, paged to the last page. */
  readonly vectorIds: readonly string[];
  /** When this answer was read. */
  readonly readAt: string;
}

interface WranglerVectorize {
  readonly binding?: string;
  readonly index_name?: string;
}

interface WranglerEnvironment {
  readonly name?: string;
  readonly account_id?: string;
  readonly d1_databases?: ReadonlyArray<{
    readonly binding?: string;
    readonly database_name?: string;
  }>;
  readonly r2_buckets?: ReadonlyArray<{ readonly binding?: string; readonly bucket_name?: string }>;
  readonly vectorize?: readonly WranglerVectorize[];
}

/** The parts of `wrangler.jsonc` this module reads, and nothing else. */
export interface ArchiveWranglerConfig extends WranglerEnvironment {
  readonly env?: Readonly<Record<string, WranglerEnvironment>>;
}

interface ExecuteAnswer {
  readonly results?: unknown;
  readonly success?: unknown;
  readonly error?: unknown;
}

interface R2ListAnswer {
  readonly success?: unknown;
  readonly errors?: ReadonlyArray<{ readonly message?: unknown }>;
  readonly result?: ReadonlyArray<{ readonly key?: unknown; readonly size?: unknown }>;
  readonly result_info?: { readonly cursor?: unknown };
  readonly cursor?: unknown;
}

interface ListVectorsAnswer {
  readonly vectors?: ReadonlyArray<{ readonly id?: unknown }>;
  readonly isTruncated?: unknown;
  readonly nextCursor?: unknown;
  readonly totalCount?: unknown;
}

/**
 * `wrangler.jsonc` is JSONC and this package runs under Node as well as Bun, so
 * the comments are stripped here rather than through a Bun-only parser.
 *
 * The scanner tracks string state, so `https://…` inside a value survives while a
 * `// comment` after a value does not.
 */
function parseJsonc(text: string, file: string): unknown {
  let stripped = '';
  let index = 0;
  let inString = false;
  while (index < text.length) {
    const character = text.charAt(index);
    if (inString) {
      stripped += character;
      if (character === '\\') {
        stripped += text.charAt(index + 1);
        index += 2;
        continue;
      }
      if (character === '"') inString = false;
      index += 1;
      continue;
    }
    if (character === '"') {
      inString = true;
      stripped += character;
      index += 1;
      continue;
    }
    if (character === '/' && text.charAt(index + 1) === '/') {
      while (index < text.length && text.charAt(index) !== '\n') index += 1;
      continue;
    }
    if (character === '/' && text.charAt(index + 1) === '*') {
      index += 2;
      while (
        index < text.length &&
        !(text.charAt(index) === '*' && text.charAt(index + 1) === '/')
      ) {
        index += 1;
      }
      index += 2;
      continue;
    }
    stripped += character;
    index += 1;
  }
  const withoutTrailingCommas = stripped.replace(/,(\s*[}\]])/g, '$1');
  try {
    return JSON.parse(withoutTrailingCommas) as unknown;
  } catch (error) {
    throw new Error(`${file} is not readable as JSONC: ${(error as Error).message}`);
  }
}

/** Reads `packages/archive/wrangler.jsonc` as data. */
export function readArchiveWranglerConfig(): ArchiveWranglerConfig {
  return parseJsonc(
    readFileSync(WRANGLER_CONFIG, 'utf8'),
    WRANGLER_CONFIG
  ) as ArchiveWranglerConfig;
}

/** The pinned wrangler: the package's own install, the workspace-hoisted one otherwise. */
function wranglerBin(): string {
  const local = path.join(ARCHIVE_DIR, 'node_modules', '.bin', 'wrangler');
  return existsSync(local) ? local : path.join(REPO_ROOT, 'node_modules', '.bin', 'wrangler');
}

/** A failure's reason: the reportable lines, never the whole decorative banner. */
function failureText(text: string): string {
  const trimmed = text.trim();
  if (trimmed === '') return 'no output';
  const excerpt = trimmed.slice(0, 1500);
  return excerpt.length < trimmed.length ? `${excerpt}…` : excerpt;
}

/** `wrangler … --json` prints JSON on stdout; a future version may add a banner. */
function parseJsonOutput(stdout: string, what: string): unknown {
  const trimmed = stdout.trim();
  if (trimmed === '') throw new Error(`wrangler printed nothing for ${what}`);
  try {
    return JSON.parse(trimmed) as unknown;
  } catch {
    const firstBracket = Math.min(
      ...['[', '{'].map((bracket) => trimmed.indexOf(bracket)).filter((position) => position >= 0)
    );
    const slice = Number.isFinite(firstBracket) ? trimmed.slice(firstBracket) : trimmed;
    try {
      return JSON.parse(slice) as unknown;
    } catch (error) {
      throw new Error(`wrangler printed no JSON for ${what}: ${(error as Error).message}`);
    }
  }
}

/**
 * Runs one wrangler command with piped stdio, so a missing credential fails
 * closed instead of opening a login prompt on a pipe.
 */
function runWrangler(args: readonly string[], what: string): unknown {
  const result = spawnSync(wranglerBin(), [...args], {
    cwd: ARCHIVE_DIR,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, CI: '1', WRANGLER_SEND_METRICS: 'false' },
    timeout: WRANGLER_TIMEOUT_MS,
  });
  if (result.error !== undefined) {
    throw new Error(`wrangler did not run for ${what}: ${result.error.message}`);
  }
  const stdout = result.stdout ?? '';
  const stderr = result.stderr ?? '';
  if (result.status !== 0) {
    throw new Error(
      `wrangler exited ${String(result.status)} for ${what} (args: ${args.join(' ')}): ${failureText(
        `${stdout}\n${stderr}`
      )}`
    );
  }
  return parseJsonOutput(stdout, what);
}

/** The one credential this module reads. It is never printed. */
export function cloudflareBearerToken(): string {
  const fromEnvironment = process.env.CLOUDFLARE_API_TOKEN;
  if (fromEnvironment !== undefined && fromEnvironment !== '') return fromEnvironment;
  const stored = wranglerStoredToken();
  if (stored !== undefined) return stored;
  throw new Error(
    'readDestination needs a Cloudflare credential with R2 read access: set CLOUDFLARE_API_TOKEN, or run `wrangler login` so this machine has an account token.'
  );
}

/** The directories wrangler keeps its own account token in, most specific first. */
function wranglerConfigDirs(): readonly string[] {
  const home = homedir();
  const fromHome = process.env.WRANGLER_HOME;
  const candidates = [
    fromHome,
    path.join(home, '.wrangler'),
    path.join(home, '.config', '.wrangler'),
    path.join(home, 'Library', 'Preferences', '.wrangler'),
  ];
  return candidates.filter(
    (candidate): candidate is string => candidate !== undefined && candidate !== ''
  );
}

function tomlValue(text: string, key: string): string | undefined {
  const match = new RegExp(`^${key}\\s*=\\s*"([^"\\n]*)"`, 'm').exec(text);
  const value = match?.[1];
  return value === undefined || value === '' ? undefined : value;
}

/**
 * The account token wrangler is already logged in with.
 *
 * This is a real credential, not a fallback secret: `wrangler whoami` reports the
 * same token, and the operator who can run `wrangler d1 execute --remote` can
 * read the bucket too. An expired token is reported by name so the fix is the
 * operator's next `wrangler` call; the token itself is never included anywhere.
 */
function wranglerStoredToken(): string | undefined {
  for (const dir of wranglerConfigDirs()) {
    const file = path.join(dir, 'config', 'default.toml');
    if (!existsSync(file)) continue;
    const text = readFileSync(file, 'utf8');
    const token = tomlValue(text, 'oauth_token');
    if (token === undefined) continue;
    const expiration = tomlValue(text, 'expiration_time');
    const expiresAt = expiration === undefined ? Number.NaN : Date.parse(expiration);
    if (Number.isFinite(expiresAt) && expiresAt <= Date.now()) {
      throw new Error(
        'wrangler’s stored Cloudflare token has expired: run `wrangler whoami` to refresh it, or set CLOUDFLARE_API_TOKEN.'
      );
    }
    return token;
  }
  return undefined;
}

/** Refuses any statement that is not a read. */
function assertSelect(statement: string): void {
  if (!/^\s*SELECT\b/i.test(statement)) {
    throw new Error(
      `readDestination is read-only and refuses a statement that does not start with SELECT: ${statement}`
    );
  }
}

/** One table's row count, from the environment's own D1. */
function countRows(env: string, database: string, table: MovingTable): number {
  const statement = `SELECT count(*) AS n FROM ${table}`;
  assertSelect(statement);
  const answer = runWrangler(
    ['d1', 'execute', database, '--env', env, '--remote', '--json', '--command', statement],
    `count ${table} in ${database}`
  );
  const answers = (Array.isArray(answer) ? answer : [answer]) as readonly ExecuteAnswer[];
  const first = answers[0];
  if (first === undefined) {
    throw new Error(`wrangler printed no answer for ${table} in ${database}`);
  }
  if (first.success === false) {
    throw new Error(`D1 refused the ${table} count: ${String(first.error ?? 'no reason given')}`);
  }
  if (!Array.isArray(first.results)) {
    throw new Error(`wrangler printed no results array for the ${table} count`);
  }
  const row = first.results[0] as { n?: unknown } | undefined;
  const count = row?.n;
  if (typeof count !== 'number') {
    throw new Error(`wrangler printed no numeric ${table} count: ${JSON.stringify(first.results)}`);
  }
  return count;
}

function describeR2Errors(body: R2ListAnswer): string {
  const messages = (body.errors ?? [])
    .map((entry) => (typeof entry.message === 'string' ? entry.message : ''))
    .filter((message) => message !== '');
  return messages.length === 0 ? 'no reason given' : messages.join('; ');
}

/**
 * Every object in the bucket, key and size, following the API's cursor.
 *
 * Wrangler has no object listing, so this is Cloudflare's own R2 list endpoint,
 * read with GET and the account token. Wrangler's own `wrangler r2 object` has no
 * list verb on 4.127.1.
 */
async function listR2Objects(
  accountId: string,
  bucket: string,
  token: string
): Promise<readonly DestinationObject[]> {
  const objects: DestinationObject[] = [];
  let cursor: string | undefined;
  for (let page = 0; page < MAX_PAGES; page += 1) {
    const url = new URL(`${R2_API}/${accountId}/r2/buckets/${bucket}/objects`);
    url.searchParams.set('per_page', String(R2_PAGE_SIZE));
    if (cursor !== undefined) url.searchParams.set('cursor', cursor);
    const response = await fetch(url, { headers: { authorization: `Bearer ${token}` } });
    const body = (await response.json()) as R2ListAnswer;
    if (!response.ok || body.success === false) {
      throw new Error(
        `the R2 list for ${bucket} was refused: HTTP ${String(response.status)} — ${describeR2Errors(body)}`
      );
    }
    const pageObjects = body.result ?? [];
    for (const object of pageObjects) {
      if (typeof object.key !== 'string') continue;
      objects.push({ key: object.key, size: typeof object.size === 'number' ? object.size : 0 });
    }
    const next = body.result_info?.cursor ?? body.cursor;
    if (next === undefined || next === '' || pageObjects.length === 0) return objects;
    cursor = String(next);
  }
  throw new Error(`the R2 list for ${bucket} did not reach its last page`);
}

/**
 * Every vector id in the index, paged to the end.
 *
 * `list-vectors` answers at most 1,000 ids per call and says whether it truncated
 * and with which cursor, so a loop that stopped after one page would report a
 * five-figure index as 1,000.
 *
 * The cursor is passed as `--cursor=<value>`, never as a separate token: a
 * Vectorize cursor can begin with `-`, and yargs then reads it as a flag and
 * prints its usage banner instead of listing (measured on wrangler 4.127.1).
 */
function listVectorIds(env: string, index: string): readonly string[] {
  const ids: string[] = [];
  let cursor: string | undefined;
  for (let page = 0; page < MAX_PAGES; page += 1) {
    const args = [
      'vectorize',
      'list-vectors',
      index,
      '--env',
      env,
      '--json',
      '--count',
      String(VECTOR_PAGE_SIZE),
    ];
    if (cursor !== undefined) args.push(`--cursor=${cursor}`);
    const answer = runWrangler(args, `list-vectors ${index}`) as ListVectorsAnswer;
    for (const vector of answer.vectors ?? []) {
      if (typeof vector.id === 'string') ids.push(vector.id);
    }
    const next = answer.nextCursor;
    if (answer.isTruncated !== true || typeof next !== 'string' || next === '') return ids;
    cursor = next;
  }
  throw new Error(`list-vectors ${index} did not reach its last page`);
}

interface ResolvedEnvironment {
  readonly env: string;
  readonly accountId: string;
  readonly database: string;
  readonly bucket: string;
  readonly index: string;
}

/**
 * The environment's own names, or a refusal.
 *
 * Production is the top-level block of `wrangler.jsonc`, so an absent `--env`
 * names production by omission; an environment the file does not declare is
 * refused the same way, before anything is read.
 */
function resolveEnvironment(env: string | undefined): ResolvedEnvironment {
  if (env === undefined || env.trim() === '') throw new Error(PRODUCTION_REFUSAL);
  const config = readArchiveWranglerConfig();
  const scoped = config.env?.[env];
  if (scoped === undefined) {
    throw new Error(
      `${PRODUCTION_REFUSAL}\n${WRANGLER_CONFIG} names no environment called "${env}".`
    );
  }
  const database = scoped.d1_databases?.[0]?.database_name;
  const bucket = scoped.r2_buckets?.[0]?.bucket_name;
  const index = scoped.vectorize?.[0]?.index_name;
  const accountId = scoped.account_id ?? config.account_id;
  if (database === undefined || database === '') {
    throw new Error(`${WRANGLER_CONFIG} names no D1 database for the ${env} environment`);
  }
  if (bucket === undefined || bucket === '') {
    throw new Error(`${WRANGLER_CONFIG} names no R2 bucket for the ${env} environment`);
  }
  if (index === undefined || index === '') {
    throw new Error(
      `${WRANGLER_CONFIG} names no Vectorize index for the ${env} environment, so its vector ids cannot be read`
    );
  }
  if (accountId === undefined || accountId === '') {
    throw new Error(
      `${WRANGLER_CONFIG} names no account_id, so the ${env} bucket cannot be listed`
    );
  }
  return { env, accountId, database, bucket, index };
}

/**
 * Reads one named environment's counts.
 *
 * A call with no environment is the production refusal: nothing is read, and no
 * statement is sent.
 */
export async function readDestination(env?: string): Promise<Destination> {
  const resolved = resolveEnvironment(env);
  const tables = {} as Record<MovingTable, number>;
  for (const table of MOVING_TABLES) {
    tables[table] = countRows(resolved.env, resolved.database, table);
  }
  const r2Objects = await listR2Objects(
    resolved.accountId,
    resolved.bucket,
    cloudflareBearerToken()
  );
  const vectorIds = listVectorIds(resolved.env, resolved.index);
  return {
    env: resolved.env,
    accountId: resolved.accountId,
    database: resolved.database,
    bucket: resolved.bucket,
    index: resolved.index,
    tables,
    r2Objects,
    vectorIds,
    readAt: new Date().toISOString(),
  };
}
