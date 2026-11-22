/**
 * MOVE-007 — the operator's known-answer meaning searches, run on both systems
 * in one pass, and the verdict the move reads.
 *
 * One run answers five questions per search, and each is measured from a real
 * answer rather than trusted from a flag:
 *
 * - **found** — the known document's id is among the door's first 10 rows for
 *   this query (`hybrid_search` with `scope: 'documents'`, `limit: 10`).
 * - **new top / old top** — the rank-1 document each system answers.
 * - **same top** — the two rank-1 ids are equal.
 * - **lexical matches** — the door's own `search_fts` answer for the same text.
 *   `search_fts` and `hybrid_search`'s word leg share `toFtsQuery`, so a
 *   `totalResults` of 0 is the word half finding nothing at all.
 * - **meaning alone** — found, the query's words appear NOWHERE in the known
 *   document's title or text, as measured by `sharedWordsIn`. Word matches in
 *   other documents do not change this known document's verdict.
 *
 * The two sides are reached only the way each one is reachable:
 *
 * - the new archive through its deployed door, as an MCP client of the official
 *   SDK, and only through `hybrid_search` and `search_fts`. Nothing here reads
 *   D1 or Vectorize, and nothing here re-implements the ranking.
 * - the old system through its own search code, `rrfHybridDocumentSearch`, over
 *   the snapshot's restored cluster with the fleet's `embed` role.
 *
 * A refusal ends the run with `MIGRATE_EXIT.couldNotCheck` and never counts as
 * a miss: a key the door will not accept is not evidence about the archive. The
 * door's own `action` text is never relayed — only its stable code and this
 * module's next-step line.
 *
 * The key arrives only in `HOLO_ARCHIVE_KEY`. It is never printed, never
 * written, and never read from argv.
 */
import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import {
  StreamableHTTPClientTransport,
  type StreamableHTTPClientTransportOptions,
} from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { doorUrl, readArchiveConfig } from '../cli/commands/clients.ts';
import { createDb, createSql, type Db, type Sql } from '../db/client.ts';
import { type EmbedMode, embed as fleetEmbed } from '../inference/embed.ts';
import { RoleUnavailableError } from '../inference/resolve-model.ts';
import { rrfHybridDocumentSearch } from '../search/rrf.ts';
import { formatCount } from './export.ts';
import { startCluster } from './local-cluster.ts';
import { SNAPSHOT_PG_DIR } from './snapshot-layout.ts';
import { MIGRATE_EXIT, MigrateError, openSource, SNAPSHOT_DATABASE } from './source.ts';

/** The document depth "found" is judged at: the door's first ten. */
export const KNOWN_ANSWER_DEPTH = 10;

/** A query's shortest and longest legal length, as the door accepts it. */
export const QUERY_MIN_LENGTH = 1;
export const QUERY_MAX_LENGTH = 512;

/** The share of searches that must share the old system's top document. */
export const SAME_TOP_SHARE = 0.8;

/** The door tools this module is allowed to call — never any other. */
export const DOOR_SEARCH_TOOL = 'hybrid_search';
export const DOOR_LEXICAL_TOOL = 'search_fts';

/**
 * The refusal codes a door answers that mean "this run could not check".
 *
 * A key the door does not know, a revoked key, a door with no meaning provider
 * and a search that failed at the door are all the same verdict: the run has no
 * evidence, so it stops rather than reporting misses.
 */
export const DOOR_REFUSAL_CODES = [
  'KEY_UNKNOWN',
  'KEY_REVOKED',
  'ROLE_UNAVAILABLE',
  'SEARCH_FAILED',
  'INVALID_ARGUMENT',
  'INVALID_INPUT',
  'KEY_SCOPE_MISSING',
  'TOOL_UNAVAILABLE',
] as const;

/** One line of the operator's known-answer file. */
export type KnownAnswerEntry = {
  /** The search as the operator wrote it. */
  readonly query: string;
  /** A document id, or an exact title. */
  readonly document: string;
};

/** One meaning-alone row as the approval record must name it. */
export type MeaningAloneRow = {
  readonly id: string;
  readonly query: string;
  readonly document: string;
};

/** One entry as the old system resolved it, before either side is searched. */
export type ResolvedAnswer = {
  /** `q01` … in file order. */
  readonly id: string;
  readonly query: string;
  readonly documentId: string;
  readonly documentTitle: string;
  /** The query lowercased and split on non-letters, empties dropped. */
  readonly words: readonly string[];
  /** Those words that appear in the document's title or text, measured here. */
  readonly sharedWords: readonly string[];
};

/** The old system's answer to one search: its rank-1 document, or none. */
export type OldAnswer = {
  readonly oldTop: string | null;
  readonly oldRows: number;
};

/** Everything the two sides answered about one search. */
export type KnownAnswerVerdict = {
  readonly id: string;
  readonly query: string;
  readonly documentId: string;
  readonly documentTitle: string;
  /** The known document's 1-based position among the door's first 10, or null. */
  readonly foundAt: number | null;
  /** The door's rank-1 document id, or null when it answered nothing. */
  readonly newTop: string | null;
  /** The old system's rank-1 document id, or null when it answered nothing. */
  readonly oldTop: string | null;
  readonly sameTop: boolean;
  /** `search_fts` `totalResults` for the same text. */
  readonly lexicalMatches: number;
  readonly meaningAlone: boolean;
  /**
   * The new archive's rank-1 document title, or null. This is the leader's own
   * title, never the known document's when the known document ranks below it.
   */
  readonly newTitle: string | null;
  /** The old system's rank-1 document title, or null. */
  readonly oldTitle: string | null;
};

/** The whole run: both addresses, one verdict per search, and the rule verdict. */
export type KnownAnswerRun = {
  readonly door: string;
  readonly oldSystem: string;
  readonly searches: readonly KnownAnswerVerdict[];
  readonly found: number;
  readonly sameTop: number;
  readonly distinctQuestions: number;
  readonly sameTopDistinct: number;
  readonly sameTopBar: number;
  readonly meaningAlone: number;
  readonly passed: boolean;
  /** One clause per failing rule, each naming its own bar. */
  readonly reasons: readonly string[];
};

/** The old side, open and ready: the read-only reader plus the search's own client. */
type OldSide = {
  /** The spec the operator named, so a header line repeats it verbatim. */
  readonly spec: string;
  /** `postgres://…` for the restored cluster — what the fleet's telemetry writes to. */
  readonly databaseUrl: string;
  readonly db: Db;
  readonly sql: Sql;
  /** Release both connections and, for a snapshot, stop its cluster. */
  close(): Promise<void>;
};

// ── reading the operator's file ────────────────────────────────────────────

/** `q01`, `q02`, … — the name a failure and a report line both use. */
export function searchName(index: number): string {
  return `q${String(index + 1).padStart(2, '0')}`;
}

/**
 * Read the known-answer file as a plain array of `{query, document}`.
 *
 * A malformed line is refused by name before any search runs, with the exit code
 * the group maps to a malformed request. Nothing here guesses what the operator
 * meant: a missing key is a refusal, not an empty string.
 */
export function readKnownAnswerFile(
  path: string,
  read: (file: string) => string = (file) => readFileSync(file, 'utf8')
): KnownAnswerEntry[] {
  let raw: string;
  try {
    raw = read(path);
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new MigrateError(
      `cannot read the known-answer file ${path} (${detail}) — no search was run. Pass the file with --searches.`,
      MIGRATE_EXIT.refused
    );
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new MigrateError(
      `the known-answer file ${path} is not JSON (${detail}) — no search was run. Fix that file: it is a plain array of {"query": "…", "document": "<id or exact title>"}.`,
      MIGRATE_EXIT.refused
    );
  }

  if (!Array.isArray(parsed)) {
    throw new MigrateError(
      `the known-answer file ${path} is not a plain array — no search was run. Fix that file: it is a plain array of {"query": "…", "document": "<id or exact title>"}.`,
      MIGRATE_EXIT.refused
    );
  }
  if (parsed.length === 0) {
    throw new MigrateError(
      `the known-answer file ${path} holds no searches — no search was run. Add at least one line to that file.`,
      MIGRATE_EXIT.refused
    );
  }

  return parsed.map((entry, index) => {
    const name = searchName(index);
    if (typeof entry !== 'object' || entry === null || Array.isArray(entry)) {
      throw new MigrateError(
        `${name} of the known-answer file is not an object — no search was run. Fix that line of the known-answer file.`,
        MIGRATE_EXIT.refused
      );
    }
    const record = entry as Record<string, unknown>;
    const query = record.query;
    const document = record.document;

    if (typeof query !== 'string') {
      throw new MigrateError(
        `${name} of the known-answer file names no query — no search was run. Fix that line of the known-answer file.`,
        MIGRATE_EXIT.refused
      );
    }
    if (query.length < QUERY_MIN_LENGTH || query.length > QUERY_MAX_LENGTH) {
      throw new MigrateError(
        `${name}'s query is ${String(query.length)} characters; a query must be ${String(QUERY_MIN_LENGTH)} to ${String(QUERY_MAX_LENGTH)} — no search was run. Fix that line of the known-answer file.`,
        MIGRATE_EXIT.refused
      );
    }
    if (query.trim().length === 0) {
      throw new MigrateError(
        `${name}'s query is only whitespace — no search was run. Fix that line of the known-answer file.`,
        MIGRATE_EXIT.refused
      );
    }
    if (typeof document !== 'string' || document.trim().length === 0) {
      throw new MigrateError(
        `${name} names no document — no search was run. Name one by id or exact title on that line of the known-answer file.`,
        MIGRATE_EXIT.refused
      );
    }

    return { query, document: document.trim() };
  });
}

/** The words a shared-word test reads: lowercased, split on non-letters. */
export function queryWords(query: string): string[] {
  return query
    .toLowerCase()
    .split(/[^a-z]+/)
    .filter((word) => word.length > 0);
}

/**
 * The query's words that appear in a document's title or text.
 *
 * The comparison is a substring test on the lowercased text, which is stricter
 * than a token test on purpose: it is the same rule the fixture corpus is built
 * against ("shares none of the five query words as words OR SUBSTRINGS"), so a
 * document that merely embeds `provider` inside `providers` is not mistaken for
 * one that says nothing about it.
 */
export function sharedWordsIn(
  words: readonly string[],
  title: string,
  text: string
): readonly string[] {
  const haystack = `${title}\n${text}`.toLowerCase();
  return words.filter((word) => haystack.includes(word));
}

// ── the old side ───────────────────────────────────────────────────────────

/**
 * The old system's own migrations that describe `inference_telemetry`.
 *
 * 0013 creates the table; 0028 widens its provider check. Both are re-runnable —
 * every statement is `IF NOT EXISTS` or a drop-then-add — so applying them to an
 * already-migrated cluster changes nothing.
 */
const TELEMETRY_MIGRATIONS: readonly string[] = [
  '0013_inference_telemetry.sql',
  '0028_escape_provider_deepseek.sql',
];

/** The old system's migration directory, read as the schema's own authority. */
const MIGRATIONS_DIR = join(import.meta.dirname, '..', 'db', 'migrations');

/** One migration file's statements, split the way drizzle splits them. */
function migrationStatements(file: string): string[] {
  const text = readFileSync(join(MIGRATIONS_DIR, file), 'utf8');
  return text
    .split('--> statement-breakpoint')
    .map((chunk) => chunk.trim())
    .filter((chunk) =>
      chunk
        .split('\n')
        .map((line) => line.trim())
        .some((line) => line !== '' && !line.startsWith('--'))
    );
}

/**
 * Give the snapshot's restored cluster the one table the fleet's `embed` role
 * writes to.
 *
 * A snapshot carries the eight content tables and nothing else: MOVE-004's own
 * `dropStaysBehind` drops every other public table of the source, and
 * `inference_telemetry` is one of them. The fleet's embed path records a row per
 * call and is fail-closed, so without the table every query vector — and with it
 * the old system's whole side — would be reported as a dead role. The DDL comes
 * from the old system's own migration files, never from a copy typed here.
 */
async function restoreTelemetryTable(side: OldSide): Promise<void> {
  for (const file of TELEMETRY_MIGRATIONS) {
    for (const statement of migrationStatements(file)) {
      await side.sql.unsafe(statement);
    }
  }
}

/**
 * Open the old system for this run.
 *
 * A snapshot directory starts its own restored cluster once, and both readers
 * (the read-only one and the search's) reach that one cluster. `postgres://` is
 * accepted as it stands, which is what a lane's private cluster is. Anything
 * else — the live `ssh://` old system — is refused: the old system's own search
 * code reaches Postgres over a socket, so this run needs a snapshot or a URL.
 */
export async function openOldSide(snapshot: string): Promise<OldSide> {
  if (snapshot.startsWith('ssh://')) {
    throw new MigrateError(
      `--snapshot ${snapshot} names the live old system; the known-answer run reads a snapshot or a postgres:// URL — no search was run. Pass --snapshot <a snapshot directory>.`,
      MIGRATE_EXIT.refused
    );
  }

  if (snapshot.startsWith('postgres://') || snapshot.startsWith('postgresql://')) {
    const reader = await openSource(snapshot);
    const sql = createSql(snapshot, { max: 2 });
    return {
      spec: snapshot,
      databaseUrl: snapshot,
      db: createDb(sql),
      sql,
      close: async () => {
        await sql.end({ timeout: 5 }).catch(() => undefined);
        await reader.close();
      },
    };
  }

  const dir = resolve(snapshot);
  const cluster = await startCluster(join(dir, SNAPSHOT_PG_DIR));
  const url = `${cluster.url.slice(0, cluster.url.lastIndexOf('/'))}/${SNAPSHOT_DATABASE}`;
  let reader: Awaited<ReturnType<typeof openSource>>;
  try {
    reader = await openSource(url);
  } catch (error) {
    await cluster.stop();
    throw error;
  }
  const sql = createSql(url, { max: 2 });
  const side: OldSide = {
    spec: dir,
    databaseUrl: url,
    db: createDb(sql),
    sql,
    close: async () => {
      await sql.end({ timeout: 5 }).catch(() => undefined);
      await reader.close();
      await cluster.stop();
    },
  };
  try {
    await restoreTelemetryTable(side);
  } catch (error) {
    await side.close();
    throw error;
  }
  return side;
}

/** One document row as the old system holds it. */
type OldDocumentRow = {
  readonly id: string;
  readonly title: string;
  readonly content: string;
};

/**
 * Resolve every line of the file against the old system's own documents.
 *
 * An id is read as an id. Anything else is matched as an exact title, and a
 * title that names no document or two documents is refused by name: a search
 * whose known document is ambiguous cannot say anything about the new archive.
 * No search runs before every line resolves.
 */
export async function resolveAnswers(
  entries: readonly KnownAnswerEntry[],
  side: OldSide
): Promise<ResolvedAnswer[]> {
  const total = await side.sql<{ readonly n: string }[]>`
    select count(*)::text as n from public.documents`;

  const resolved: ResolvedAnswer[] = [];
  for (const [index, entry] of entries.entries()) {
    const name = searchName(index);
    const byId = await side.sql<OldDocumentRow[]>`
      select id::text as id, coalesce(title, '') as title, coalesce(content, '') as content
        from public.documents where id::text = ${entry.document} limit 2`;

    let rows = byId;
    if (rows.length === 0) {
      rows = await side.sql<OldDocumentRow[]>`
        select id::text as id, coalesce(title, '') as title, coalesce(content, '') as content
          from public.documents where title = ${entry.document} limit 2`;
    }

    if (rows.length > 1) {
      throw new MigrateError(
        `${name} names the title "${entry.document}", which matches two or more documents on the old system — no search was run. Name that document by id, on that line of the known-answer file.`,
        MIGRATE_EXIT.refused
      );
    }
    const row = rows[0];
    if (row === undefined) {
      const held = Number(total[0]?.n ?? 0);
      throw new MigrateError(
        `${name} names document ${entry.document}, which the old system does not have (it holds ${formatCount(held)} documents) — no search was run. Fix that line of the known-answer file.`,
        MIGRATE_EXIT.refused
      );
    }

    const words = queryWords(entry.query);
    resolved.push({
      id: name,
      query: entry.query,
      documentId: row.id,
      documentTitle: row.title,
      words,
      sharedWords: sharedWordsIn(words, row.title, row.content),
    });
  }
  return resolved;
}

/**
 * The one migration-specific old-side ranking: the old system's own search code
 * over the restored cluster, run for one known-answer query.
 *
 * The two production callers read the same ordered list differently — parity
 * takes its first id and its unfiltered row count, drafting tests membership
 * anywhere in the first {@link KNOWN_ANSWER_DEPTH} — so the ranking is shared
 * here and the interpretation stays with each caller. `null` positions and
 * duplicates are kept exactly as the search returned them.
 *
 * The fleet's `embed` role makes the query vector; its telemetry row is written
 * to the snapshot's restored cluster, never to the live old system. A role that
 * does not answer is rethrown for each caller to translate into its own refusal.
 */
export async function rankOldSystemQuery(
  side: Pick<OldSide, 'db' | 'sql' | 'databaseUrl'>,
  query: string
): Promise<(string | null)[]> {
  const result = await rrfHybridDocumentSearch(side.db, side.sql, {
    query,
    limit: KNOWN_ANSWER_DEPTH,
    embed: (text: string, mode: EmbedMode) =>
      fleetEmbed(text, mode, { databaseUrl: side.databaseUrl }),
  });
  return result.results.map((row) => row.document_id ?? null);
}

/**
 * Ask the old system's own search code for every search's answer.
 *
 * The fleet's `embed` role makes the query vectors; its telemetry row is written
 * to the snapshot's restored cluster, never to the live old system. A role that
 * does not answer stops the run with `couldNotCheck`, naming the role — it never
 * produces a miss.
 */
export async function runOldAnswers(
  answers: readonly ResolvedAnswer[],
  side: OldSide
): Promise<OldAnswer[]> {
  const out: OldAnswer[] = [];
  for (const answer of answers) {
    try {
      const ranked = await rankOldSystemQuery(side, answer.query);
      out.push({
        oldTop: ranked[0] ?? null,
        oldRows: ranked.length,
      });
    } catch (error) {
      if (error instanceof RoleUnavailableError) {
        throw new MigrateError(
          "the fleet's embed role does not answer, so the old system's side cannot be searched — no search was compared. Start the home fleet's embed role, then run this again.",
          MIGRATE_EXIT.couldNotCheck
        );
      }
      throw error;
    }
  }
  return out;
}

/**
 * The old side alone: every line resolved against the old system's documents and
 * answered by its own search code.
 *
 * This is the half of `runKnownAnswerSearches` that needs no door, exported so a
 * lane can prove it against a real restored cluster — and so MOVE-006 can reuse
 * the resolution without a second implementation.
 */
export async function prepareKnownAnswers(options: {
  readonly snapshot: string;
  readonly searches: readonly KnownAnswerEntry[];
}): Promise<{
  readonly spec: string;
  readonly answers: readonly ResolvedAnswer[];
  readonly old: readonly OldAnswer[];
}> {
  const side = await openOldSide(options.snapshot);
  try {
    const answers = await resolveAnswers(options.searches, side);
    const old = await runOldAnswers(answers, side);
    return { spec: side.spec, answers, old };
  } finally {
    await side.close();
  }
}

// ── the new archive, through its door ──────────────────────────────────────

/** What the door answered about one search. */
type DoorAnswer = DoorLeader & {
  /** `search_fts` `totalResults` for the same text. */
  readonly lexicalMatches: number;
};

/** The `{code, message, action}` body a door answers a refusal with. */
type DoorRefusalBody = { readonly code: string; readonly message?: string };

/** True for a body the door's own refusal envelope shaped. */
function asRefusalBody(value: unknown): DoorRefusalBody | null {
  if (typeof value !== 'object' || value === null) return null;
  const code = (value as { code?: unknown }).code;
  return typeof code === 'string' && code.length > 0 ? { code } : null;
}

/**
 * The stable code of a tool result the door refused, or null for a real answer.
 *
 * The door places every expected failure as `isError: true` with one text item
 * holding its `{code, message, action}` object. Only `code` is read: the message
 * and the action are the door's own words and are never relayed to the operator.
 */
function refusalCodeOf(result: unknown): string | null {
  if (typeof result !== 'object' || result === null) return null;
  if ((result as { isError?: unknown }).isError !== true) return null;
  const content = (result as { content?: unknown }).content;
  if (!Array.isArray(content) || content.length === 0) return 'SEARCH_FAILED';
  const first: unknown = content[0];
  if (typeof first !== 'object' || first === null) return 'SEARCH_FAILED';
  const type = (first as { type?: unknown }).type;
  const text = (first as { text?: unknown }).text;
  if (type !== 'text' || typeof text !== 'string') return 'SEARCH_FAILED';
  try {
    const body = asRefusalBody(JSON.parse(text));
    return body?.code ?? 'SEARCH_FAILED';
  } catch {
    return 'SEARCH_FAILED';
  }
}

/** One document-scope row of `hybrid_search`, as this module reads it. */
function rowsOf(structured: unknown): DoorRow[] {
  if (typeof structured !== 'object' || structured === null) return [];
  const results = (structured as { results?: unknown }).results;
  if (!Array.isArray(results)) return [];
  const rows: DoorRow[] = [];
  for (const row of results) {
    if (typeof row !== 'object' || row === null) continue;
    const documentId = (row as { documentId?: unknown }).documentId;
    const title = (row as { title?: unknown }).title;
    if (typeof documentId !== 'string' || documentId === '') continue;
    rows.push({ id: documentId, title: typeof title === 'string' && title !== '' ? title : null });
  }
  return rows;
}

/** One ranked row as the door answered it: the document and the title it printed. */
export type DoorRow = {
  readonly id: string;
  readonly title: string | null;
};

/** What one ordered row set says: the target's place, and the rank-1 leader. */
export type DoorLeader = {
  /** The known document's 1-based position among the first 10, or null. */
  readonly foundAt: number | null;
  /** The rank-1 document id, or null when the door answered no rows. */
  readonly newTop: string | null;
  /** The rank-1 document's own title — never another row's. */
  readonly newTitle: string | null;
};

/**
 * Read one ordered result set: where the known document sits, and who leads.
 *
 * The leader's id and title always come from the same row, `rows[0]`. The
 * target's position is measured separately and never lends its title to the
 * leader: a document at rank two is found at 2 even when the rank-one title is
 * a different document's.
 */
export function doorLeaderOf(rows: readonly DoorRow[], documentId: string): DoorLeader {
  const position = rows.findIndex((row) => row.id === documentId);
  const top = rows[0];
  return {
    foundAt: position === -1 ? null : position + 1,
    newTop: top?.id ?? null,
    newTitle: top?.title ?? null,
  };
}

/** `search_fts`'s own `totalResults`, or null when the answer did not carry one. */
function lexicalMatchesOf(structured: unknown): number | null {
  if (typeof structured !== 'object' || structured === null) return null;
  const total = (structured as { totalResults?: unknown }).totalResults;
  return typeof total === 'number' && Number.isFinite(total) ? total : null;
}

/** A door call that never reached the archive: the refusal code, and what was read. */
export class DoorRefusedError extends Error {
  constructor(
    readonly code: string,
    readonly refusals: readonly DoorRefusalBody[]
  ) {
    super(`the door refused the key (${code})`);
    this.name = 'DoorRefusedError';
  }
}

/**
 * Connect the official MCP SDK client to one door.
 *
 * The bearer travels only in `requestInit.headers`. A custom `fetch` reads the
 * door's 401 body before the SDK turns the response into an error, so the run can
 * name the door's stable code instead of an SDK message.
 */
export async function openDoor(
  url: string,
  key: string
): Promise<{ client: Client; refusals: DoorRefusalBody[] }> {
  const refusals: DoorRefusalBody[] = [];
  // The transport's own `fetch` option type, so a Bun-flavoured global `fetch`
  // (which carries `preconnect`) is still one assignable function here.
  const captureFetch: NonNullable<StreamableHTTPClientTransportOptions['fetch']> = async (
    input,
    init
  ) => {
    const response = await fetch(input, init);
    if (response.status === 401) {
      try {
        const body: unknown = await response.clone().json();
        const refused = asRefusalBody(body);
        if (refused !== null) refusals.push(refused);
      } catch {
        // A 401 body this run cannot read is still a refusal; the caller names it
        // SEARCH_FAILED rather than inventing a key code.
      }
    }
    return response;
  };

  const client = new Client({ name: 'holo-migrate-searches', version: '1.0.0' });
  const transport = new StreamableHTTPClientTransport(new URL(url), {
    requestInit: { headers: { Authorization: `Bearer ${key}` } },
    fetch: captureFetch,
  });
  try {
    await client.connect(transport);
  } catch {
    throw new DoorRefusedError(refusedCode(refusals, null), refusals);
  }
  return { client, refusals };
}

/** The refusal one door call ended on, as the run reports it. */
export function refusedCode(refusals: readonly DoorRefusalBody[], seen: string | null): string {
  if (seen !== null) return seen;
  const first = refusals[0];
  return first?.code ?? 'SEARCH_FAILED';
}

/**
 * Ask one door for every search: `hybrid_search` for the meaning leg and
 * `search_fts` for the word leg, in that order per search.
 *
 * A refusal throws the group's "could not check" failure with the door's stable
 * code. No search is judged before the first call answers, so a refused key can
 * never be counted as misses.
 */
export async function searchDoor(options: {
  readonly url: string;
  readonly key: string;
  readonly env: string;
  readonly answers: readonly ResolvedAnswer[];
  /** Called after the first search answers, so the run can probe the old side. */
  readonly afterFirst?: () => Promise<void>;
}): Promise<DoorAnswer[]> {
  let handle: { client: Client; refusals: DoorRefusalBody[] } | null = null;
  const doorAnswers: DoorAnswer[] = [];

  const refusalFailure = (code: string): MigrateError =>
    new MigrateError(
      `the ${options.env} door refused the key in HOLO_ARCHIVE_KEY (${code}) — no search was run. Issue a new read key with: holo clients issue <new name> --scopes archive:read --env ${options.env}.`,
      MIGRATE_EXIT.couldNotCheck
    );

  try {
    try {
      handle = await openDoor(options.url, options.key);
    } catch (error) {
      // The transport's own `fetch` already read the door's 401 body, so a
      // refusal names the door's code rather than an SDK message.
      const code = error instanceof DoorRefusedError ? error.code : refusedCode([], null);
      throw refusalFailure(code);
    }

    for (const [index, answer] of options.answers.entries()) {
      let result: Awaited<ReturnType<Client['callTool']>>;
      try {
        result = await handle.client.callTool({
          name: DOOR_SEARCH_TOOL,
          arguments: { query: answer.query, scope: 'documents', limit: KNOWN_ANSWER_DEPTH },
        });
      } catch {
        throw refusalFailure(refusedCode(handle.refusals, null));
      }

      const refused = refusalCodeOf(result);
      if (refused !== null) throw refusalFailure(refused);

      const rows = rowsOf(result.structuredContent);
      const leader = doorLeaderOf(rows, answer.documentId);

      let lexical: number | null;
      try {
        const lexicalResult = await handle.client.callTool({
          name: DOOR_LEXICAL_TOOL,
          arguments: { query: answer.query },
        });
        const lexicalRefusal = refusalCodeOf(lexicalResult);
        if (lexicalRefusal !== null) throw refusalFailure(lexicalRefusal);
        lexical = lexicalMatchesOf(lexicalResult.structuredContent);
      } catch (error) {
        if (error instanceof MigrateError) throw error;
        throw refusalFailure(refusedCode(handle.refusals, null));
      }
      if (lexical === null) {
        throw new MigrateError(
          `the ${options.env} door answered ${DOOR_LEXICAL_TOOL} for ${answer.id} without a totalResults count — no search was compared. Re-deploy the archive so the tool reports its count.`,
          MIGRATE_EXIT.couldNotCheck
        );
      }

      doorAnswers.push({
        ...leader,
        lexicalMatches: lexical,
      });

      if (index === 0 && options.afterFirst !== undefined) await options.afterFirst();
    }
  } catch (error) {
    // The door refused a search: no verdict is written from a refusal.
    if (error instanceof MigrateError) throw error;
    throw refusalFailure(refusedCode(handle === null ? [] : handle.refusals, null));
  } finally {
    if (handle !== null) await handle.client.close().catch(() => undefined);
  }

  return doorAnswers;
}

// ── the verdict ────────────────────────────────────────────────────────────

/** The least number of distinct questions sharing the old system's top document. */
export function sameTopBar(total: number): number {
  return Math.ceil(total * SAME_TOP_SHARE);
}

/**
 * Judge one run against the five rules, in the order the summary states them.
 *
 * Every failing rule is a clause naming its own bar, so a `not passed` line is
 * actionable without a second command. Same-top counts once per exact query
 * text, over the file's own distinct-question count, including unanswered ones.
 */
export function judgeRun(options: {
  readonly door: string;
  readonly oldSystem: string;
  readonly verdicts: readonly KnownAnswerVerdict[];
}): KnownAnswerRun {
  const verdicts = options.verdicts;
  const found = verdicts.filter((verdict) => verdict.foundAt !== null).length;
  const sameTopCount = verdicts.filter((verdict) => verdict.sameTop).length;
  const distinctQuestions = new Set(verdicts.map((verdict) => verdict.query)).size;
  // A repeated question contributes at most one point, however many known
  // documents the file names for it. Keep the old per-row count separately.
  const sameTopDistinct = new Set(
    verdicts.filter((verdict) => verdict.sameTop).map((verdict) => verdict.query)
  ).size;
  const bar = sameTopBar(distinctQuestions);
  const meaningAlone = verdicts.filter((verdict) => verdict.meaningAlone).length;
  const overlooked = verdicts.filter(
    (verdict) => verdict.oldTop !== null && verdict.newTop === null
  );
  const lexicalSeen = verdicts.filter((verdict) => verdict.lexicalMatches > 0);

  const reasons: string[] = [];
  const missed = verdicts.filter((verdict) => verdict.foundAt === null);

  if (missed.length > 0) {
    // The names ride on the summary's own found-count clause (see `summaryLine`),
    // so this clause states the bar without repeating the count.
    reasons.push('every search must find its document');
  }

  if (sameTopDistinct < bar) {
    reasons.push(
      `only ${sameTopDistinct} of ${distinctQuestions} distinct questions have the old system's top document; at least ${bar} of ${distinctQuestions} must`
    );
  }

  if (overlooked.length > 0) {
    const names = overlooked.map((verdict) => verdict.id).join(', ');
    reasons.push(
      `${names} came back empty though the old system answered; no search may come back empty`
    );
  }

  if (meaningAlone < 1) {
    reasons.push('none was found by meaning alone; at least 1 must');
  }

  if (lexicalSeen.length < 1) {
    reasons.push('none of the searches has a word match on the door; at least 1 must');
  }

  return {
    door: options.door,
    oldSystem: options.oldSystem,
    searches: verdicts,
    found,
    sameTop: sameTopCount,
    distinctQuestions,
    sameTopDistinct,
    sameTopBar: bar,
    meaningAlone,
    passed: reasons.length === 0,
    reasons,
  };
}

/** One search's verdict from the two sides' answers. */
export function verdictOf(
  answer: ResolvedAnswer,
  door: DoorAnswer,
  old: OldAnswer,
  oldTitle: string | null
): KnownAnswerVerdict {
  const sameTop = door.newTop !== null && old.oldTop !== null && door.newTop === old.oldTop;
  return {
    id: answer.id,
    query: answer.query,
    documentId: answer.documentId,
    documentTitle: answer.documentTitle,
    foundAt: door.foundAt,
    newTop: door.newTop,
    oldTop: old.oldTop,
    sameTop,
    lexicalMatches: door.lexicalMatches,
    meaningAlone: door.foundAt !== null && answer.sharedWords.length === 0,
    newTitle: door.newTitle,
    oldTitle,
  };
}

/** The old system's title for one document id, or null. */
async function titleOf(side: OldSide, documentId: string | null): Promise<string | null> {
  if (documentId === null) return null;
  const rows = await side.sql<{ readonly title: string | null }[]>`
    select title from public.documents where id::text = ${documentId} limit 1`;
  return rows[0]?.title ?? null;
}

// ── the owner's approval record ────────────────────────────────────────────

/** The one approval line: an owner name and an ISO date. */
const APPROVAL_LINE = /^approved by (.+?) (\d{4}-\d{2}-\d{2})$/;

/** True for a real `YYYY-MM-DD` calendar date — not merely digit-shaped. */
function isIsoDate(text: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return false;
  const [year, month, day] = text.split('-').map((part) => Number(part));
  const date = new Date(Date.UTC(year ?? 0, (month ?? 0) - 1, day ?? 0));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === (month ?? 0) - 1 &&
    date.getUTCDate() === day
  );
}

/**
 * Parse one record row line — shaped `qNN: <query> -> <document>` — into its
 * id, query and document, or null when the line names no row.
 */
function parseRowLine(line: string): { id: string; query: string; document: string } | null {
  const separator = line.indexOf(': ');
  if (separator === -1) return null;
  const id = line.slice(0, separator);
  if (!/^q\d+$/.test(id)) return null;
  const rest = line.slice(separator + ': '.length);
  const arrow = rest.indexOf(' -> ');
  if (arrow === -1) return null;
  return {
    id,
    query: rest.slice(0, arrow),
    document: rest.slice(arrow + ' -> '.length),
  };
}

/**
 * Check the approval record against the meaning-alone rows.
 *
 * The match is strict. Each record line is parsed into id, query and document
 * and must equal the file's row exactly — a superstring query, a swapped or
 * wrong id, or a changed document is refused naming the row and the differing
 * field with its expected and found values. One line can never satisfy two
 * rows. When the caller supplies the searches file, recorded rows bind to its
 * file-order ids, and every measured meaning-alone row needs its own line.
 * Legacy draft callers still require q26 and q27. The record also carries one
 * approval line naming the owner and an ISO date. Anything else exits 2 naming
 * what differs. The tool never writes this file.
 *
 * There is exactly one checker: this function. `search-rows.ts` re-exports it
 * for MOVE-012's callers, and this module calls it here, so neither entry point
 * bypasses or duplicates the rule.
 */
export function checkApprovalRecord(options: {
  readonly approvalText: string | null;
  readonly approvalPath: string;
  readonly meaningAloneRows: readonly MeaningAloneRow[];
  /** The current file's rows, when checking a searches run rather than a draft. */
  readonly searches?: readonly KnownAnswerEntry[];
}): { readonly report: readonly string[]; readonly exitCode: number } {
  if (options.approvalText === null) {
    return {
      report: [`approval record missing: ${options.approvalPath}`],
      exitCode: MIGRATE_EXIT.refused,
    };
  }

  const refuseRow = (id: string, what: string) => ({
    report: [`approval record does not match ${id}: ${what}`],
    exitCode: MIGRATE_EXIT.refused,
  });
  const refuseRecord = (what: string) => ({
    report: [`approval record does not match: ${what}`],
    exitCode: MIGRATE_EXIT.refused,
  });

  const expectedRows =
    options.searches === undefined
      ? options.meaningAloneRows
      : options.searches.map((row, index) => ({ id: searchName(index), ...row }));
  const expectedIds = new Set(expectedRows.map((row) => row.id));
  if (
    options.searches === undefined &&
    (options.meaningAloneRows.length !== 2 || !expectedIds.has('q26') || !expectedIds.has('q27'))
  ) {
    const ids = options.meaningAloneRows.map((row) => row.id).join(', ');
    return refuseRecord(
      `the file holds ${options.meaningAloneRows.length} meaning-alone rows${ids === '' ? '' : ` (${ids})`}, expected q26 and q27`
    );
  }

  const lines = options.approvalText
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.length > 0);

  const rowLines: Array<{ id: string; query: string; document: string }> = [];
  const approvalLines: string[] = [];
  for (const line of lines) {
    const row = parseRowLine(line);
    if (row !== null) {
      rowLines.push(row);
      continue;
    }
    if (/^approved by /i.test(line)) {
      approvalLines.push(line);
      continue;
    }
    return refuseRecord(
      `the record carries a line that names neither a row nor an approval: "${line}"`
    );
  }

  const seen = new Set<string>();
  for (const row of rowLines) {
    if (seen.has(row.id)) return refuseRecord(`the record names ${row.id} twice`);
    seen.add(row.id);
  }

  for (const row of rowLines) {
    if (!expectedIds.has(row.id)) {
      return refuseRow(row.id, 'the record names a row the file does not hold');
    }
  }

  // Bind every recorded id, query and document to the supplied file, including
  // rows that are not meaning-alone. No recorded line may name an absent row.
  for (const expected of expectedRows) {
    const recorded = rowLines.find((row) => row.id === expected.id);
    if (recorded === undefined) continue;
    if (recorded.query !== expected.query) {
      return refuseRow(
        recorded.id,
        `query differs — expected "${expected.query}", found "${recorded.query}"`
      );
    }
    if (recorded.document !== expected.document) {
      return refuseRow(
        recorded.id,
        `document differs — expected "${expected.document}", found "${recorded.document}"`
      );
    }
  }

  for (const expected of options.meaningAloneRows) {
    const row = rowLines.find((line) => line.id === expected.id);
    if (row === undefined) {
      return refuseRow(
        expected.id,
        `no line names it — expected "${expected.id}: ${expected.query} -> ${expected.document}"`
      );
    }
  }

  if (approvalLines.length === 0) {
    return refuseRecord(
      'the record carries no approval line naming the owner and a date (for example "approved by owner 2026-11-12")'
    );
  }
  if (approvalLines.length > 1) {
    return refuseRecord(`the record carries ${approvalLines.length} approval lines, expected one`);
  }
  const approval = approvalLines[0] ?? '';
  const approvalMatch = APPROVAL_LINE.exec(approval);
  const owner = approvalMatch?.[1]?.trim() ?? '';
  const dated = approvalMatch?.[2] ?? '';
  if (owner === '' || !isIsoDate(dated)) {
    return refuseRecord(
      `the approval line names no owner and ISO date — expected "approved by <owner> <YYYY-MM-DD>", found "${approval}"`
    );
  }

  return {
    report: [
      `approved: ${options.meaningAloneRows.length} meaning-alone rows (${options.meaningAloneRows
        .map((row) => row.id)
        .join(', ')}) match the record`,
    ],
    exitCode: MIGRATE_EXIT.ok,
  };
}

// ── the whole run ──────────────────────────────────────────────────────────

/** The shared approval checker decides whether the owner's record approves these rows. */
function requireApprovedRows(
  approvalText: string | null,
  approvalPath: string,
  meaningAloneRows: readonly MeaningAloneRow[],
  searches: readonly KnownAnswerEntry[]
): void {
  const approval = checkApprovalRecord({ approvalText, approvalPath, meaningAloneRows, searches });
  if (approval.exitCode === MIGRATE_EXIT.ok) return;
  const reason =
    approvalText === null
      ? `${approval.report.join('; ')} — the owner's approval of the meaning-alone rows is not on record`
      : `approval record does not match the searches file — ${approval.report.join('; ')}`;
  throw new MigrateError(`${reason}; no search was run.`, approval.exitCode);
}

/** The door an `--env` names, read from the archive's own wrangler config. */
export function doorFor(env: string): string {
  try {
    return doorUrl({ kind: 'environment', name: env }, readArchiveConfig());
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new MigrateError(
      `--env ${env} names no archive door (${detail}) — no search was run. Add that environment to packages/archive/wrangler.jsonc, or name one it holds.`,
      MIGRATE_EXIT.refused
    );
  }
}

/**
 * Run every known-answer search on the new archive through its door and on the
 * old system through its own search code, and judge the result.
 *
 * The approval record is read before any store opens. Its absence refuses the
 * run immediately. When present, MOVE-012 checks it against the rows measured
 * on the old system before any search runs. Then ONE door call answers before
 * any old-system search, so a refused key is never counted as misses.
 */
export async function runKnownAnswerSearches(options: {
  readonly snapshot: string;
  readonly env: string;
  readonly searches: readonly KnownAnswerEntry[];
  /** The owner's hand-written record; never created or changed by this run. */
  readonly approvalPath?: string;
  /** The bearer; defaults to `HOLO_ARCHIVE_KEY`, the only place it may come from. */
  readonly key?: string;
}): Promise<KnownAnswerRun> {
  const defaultApprovalPath = join(homedir(), 'known-answers-approval.txt');
  const approvalPath = options.approvalPath ?? defaultApprovalPath;
  const approvalDisplayPath =
    approvalPath === defaultApprovalPath ? '~/known-answers-approval.txt' : approvalPath;
  let approvalText: string | null;
  try {
    approvalText = readFileSync(approvalPath, 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
      const detail = error instanceof Error ? error.message : String(error);
      throw new MigrateError(
        `cannot read approval record ${approvalDisplayPath} (${detail}) — no search was run.`,
        MIGRATE_EXIT.refused
      );
    }
    approvalText = null;
  }
  requireApprovedRows(approvalText, approvalDisplayPath, [], options.searches);

  const key = options.key ?? process.env.HOLO_ARCHIVE_KEY ?? '';
  if (key.trim() === '') {
    throw new MigrateError(
      `HOLO_ARCHIVE_KEY is not set — no search was run. Issue a read key with: holo clients issue <new name> --scopes archive:read --env ${options.env}, then export HOLO_ARCHIVE_KEY=<the secret it prints>.`,
      MIGRATE_EXIT.refused
    );
  }

  const door = doorFor(options.env);
  const side = await openOldSide(options.snapshot);
  try {
    const answers = await resolveAnswers(options.searches, side);
    const meaningAloneRows = answers.flatMap((answer, index) => {
      const entry = options.searches[index];
      return answer.sharedWords.length === 0 && entry !== undefined
        ? [{ id: answer.id, query: entry.query, document: entry.document }]
        : [];
    });
    requireApprovedRows(approvalText, approvalDisplayPath, meaningAloneRows, options.searches);

    const doorAnswers = await searchDoor({
      url: door,
      key,
      env: options.env,
      answers,
      // The door answered, so the key is good; only now is the old side's own
      // provider asked to answer anything.
      afterFirst: async () => {
        try {
          await fleetEmbed(answers[0]?.query ?? 'migrate searches', 'query', {
            databaseUrl: side.databaseUrl,
          });
        } catch (error) {
          if (error instanceof RoleUnavailableError) {
            throw new MigrateError(
              "the fleet's embed role does not answer, so the old system's side cannot be searched — no search was compared. Start the home fleet's embed role, then run this again.",
              MIGRATE_EXIT.couldNotCheck
            );
          }
          throw error;
        }
      },
    });

    const oldAnswers = await runOldAnswers(answers, side);
    const verdicts: KnownAnswerVerdict[] = [];
    for (const [index, answer] of answers.entries()) {
      const doorAnswer = doorAnswers[index];
      const oldAnswer = oldAnswers[index];
      if (doorAnswer === undefined || oldAnswer === undefined) {
        throw new MigrateError(
          `the ${options.env} door answered ${String(doorAnswers.length)} of ${String(answers.length)} searches — no verdict was written.`,
          MIGRATE_EXIT.couldNotCheck
        );
      }
      verdicts.push(
        verdictOf(answer, doorAnswer, oldAnswer, await titleOf(side, oldAnswer.oldTop))
      );
    }

    return judgeRun({ door, oldSystem: side.spec, verdicts });
  } finally {
    await side.close();
  }
}

// ── the report ─────────────────────────────────────────────────────────────

/** `3 of 10`, or `nothing` when the door answered no rows. */
function place(foundAt: number | null): string {
  return foundAt === null ? 'nothing' : `at ${String(foundAt)} of ${String(KNOWN_ANSWER_DEPTH)}`;
}

/** One search's line: what was found, how it compares, and the search itself. */
export function searchLine(verdict: KnownAnswerVerdict): string {
  const tail = `"${verdict.query}"`;
  if (verdict.foundAt === null) {
    return `${verdict.id}  not found in the first ${String(KNOWN_ANSWER_DEPTH)} — looking for "${verdict.documentTitle}" (${verdict.documentId})   ${tail}`;
  }

  const meaning = verdict.meaningAlone ? '   found by meaning alone' : '';
  const comparison = verdict.sameTop
    ? `   same top document as the old system: "${verdict.oldTitle ?? verdict.newTitle ?? 'nothing'}"`
    : `   top document differs — new archive: "${verdict.newTitle ?? 'nothing'}", old system: "${verdict.oldTitle ?? 'nothing'}"`;

  return `${verdict.id}  found ${place(verdict.foundAt)}${meaning}${comparison}   ${tail}`;
}

/** The one-line summary, naming every bar a failing rule missed. */
export function summaryLine(run: KnownAnswerRun): string {
  const total = run.searches.length;
  const missed = run.searches
    .filter((verdict) => verdict.foundAt === null)
    .map((verdict) => verdict.id);
  // The searches that did not find their document ride on the found-count clause
  // itself, so the summary reads `… 4 of 5 found … (q02 did not); every search
  // must find its document` and never repeats the count in a second clause.
  const didNot = missed.length === 0 ? '' : ` (${missed.join(', ')} did not)`;
  const head = `known-answer searches: ${
    run.passed ? 'passed' : 'not passed'
  } — ${String(run.found)} of ${String(total)} found their document on the new archive${didNot}`;
  if (!run.passed) return `${head}; ${run.reasons.join('; ')}`;

  const names = run.searches.filter((verdict) => verdict.meaningAlone).map((verdict) => verdict.id);
  const meaning =
    run.meaningAlone === 1
      ? `1 found by meaning alone (${names.join(', ')})`
      : `${String(run.meaningAlone)} found by meaning alone (${names.join(', ')})`;

  return `${head}, ${String(run.sameTopDistinct)} of ${String(run.distinctQuestions)} distinct questions have the old system's top document, ${meaning}`;
}

/** The whole human report: the two addresses, one line per search, the summary. */
export function reportLines(run: KnownAnswerRun): string[] {
  return [
    `door: ${run.door}`,
    `old system: snapshot ${run.oldSystem}`,
    ...run.searches.map(searchLine),
    summaryLine(run),
  ];
}

/** The `--json` document: snake_case keys, documents named by id. */
export function reportJson(run: KnownAnswerRun): Record<string, unknown> {
  return {
    door: run.door,
    old_system: run.oldSystem,
    searches: run.searches.map((verdict) => ({
      id: verdict.id,
      query: verdict.query,
      document_id: verdict.documentId,
      document_title: verdict.documentTitle,
      found_at: verdict.foundAt,
      new_top: verdict.newTop,
      old_top: verdict.oldTop,
      same_top: verdict.sameTop,
      lexical_matches: verdict.lexicalMatches,
      meaning_alone: verdict.meaningAlone,
    })),
    found: run.found,
    same_top: run.sameTop,
    distinct_questions: run.distinctQuestions,
    same_top_distinct: run.sameTopDistinct,
    same_top_bar: run.sameTopBar,
    meaning_alone: run.meaningAlone,
    passed: run.passed,
    reasons: [...run.reasons],
  };
}
