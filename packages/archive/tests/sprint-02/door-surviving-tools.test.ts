/**
 * TOOL-002 — every surviving tool answers by its pre-split name, in the
 * pre-split shape, `update_document` included.
 *
 * Two proofs live here, and both drive real services exactly as
 * `door-tool-answers.test.ts` does: a run-scoped local D1 is migrated by
 * `createLocalArchive()`, `holo clients issue --local` writes the three client
 * rows through the real operator CLI, `startDoor()` boots the package's own
 * Worker with the real `wrangler dev` (workerd) on that same state directory,
 * and every call goes over Streamable HTTP through the official MCP SDK client.
 * `CLOUDFLARE_ENV=preview` is set once at load so the CLI, the door boot and the
 * Vectorize reads all resolve the SAME preview stack — the one that binds
 * Workers AI and the `holocron-archive-passages-preview` index. D1 is read only
 * through `d1Rows()` with a `SELECT`.
 *
 * 1. `FLOW-RETR02-surviving-tools-same-name` (AC-1) — one client lists the tools
 *    FIRST, so the official client validates every later answer against the
 *    listed output schema, then calls each of the 13 surviving names with real
 *    arguments. The listed definitions are compared with the committed pre-split
 *    capture (`tests/harness/pre-split/tools.json`) and the answers with
 *    `samples/`.
 * 2. `TOOL-002-UPDATE-KEEPS-WRITER` (AC-2) — an editor updates saved documents
 *    through the door and the writer, revision, job rows, search rows and
 *    vectors all read as the device's rules require.
 *
 * Each flow writes its declared evidence artifact
 * (`.tmp/<sprint-id>/e2e-evidence/<flow-id>.json`) from what this run actually
 * observed, after the assertions, so an artifact on disk means a passing run
 * produced it. No key, hash or bearer is ever written.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { describe, expect, it } from 'vitest';
import { MAX_ROW_BYTES } from '../../src/door/limits';
import { connectClient, createLocalArchive, startDoor } from '../harness/door-harness';
import { type D1Row, d1Rows, holo } from '../harness/holo-cli';

/**
 * The preview stack, selected for the whole file.
 *
 * The CLI lanes, the door boot and the Vectorize reads each resolve their own
 * environment; `CLOUDFLARE_ENV` is the one switch all three honour (wrangler
 * reads it as the default `--env`), so the seed, the Worker and the proof's
 * index reads can never end up on different stacks.
 */
process.env.CLOUDFLARE_ENV = 'preview';

/** This test file's own directory: the anchor the capture path resolves from. */
const HERE = path.dirname(fileURLToPath(import.meta.url));
const ARCHIVE_DIR = path.resolve(HERE, '../..');
const REPO_ROOT = path.resolve(ARCHIVE_DIR, '../..');
const PRE_SPLIT_DIR = path.join(HERE, '..', 'harness', 'pre-split');

/** The sprint whose locked flow list declares these artifacts. */
const SPRINT_ID = 'sprint-02-every-tool-name-an-agent-knew-still-answers-at-the-cloud-door';

/** The directory the flow contract declares each artifact in. */
const EVIDENCE_DIR = path.join(REPO_ROOT, '.tmp', SPRINT_ID, 'e2e-evidence');

/** The PRD's readiness bound: a save is findable within five minutes. */
const READINESS_CEILING_MS = 300_000;
/** How often a polling read wakes up. */
const POLL_INTERVAL_MS = 5_000;
/** One case's own timeout: a 300 second ceiling plus setup and teardown. */
const CASE_TIMEOUT_MS = 600_000;

/** The preview Vectorize index every passage vector lands in. */
const VECTORIZE_INDEX = 'holocron-archive-passages-preview';

/** The live embedding space's name, as `embedding/space.ts` pins it. */
const LIVE_SPACE_ID = 'cf-bge-large-en-v1.5';

/** The 13 pre-split names the split keeps at the archive door. */
const SURVIVING_NAMES = [
  'store_document',
  'update_document',
  'get_document',
  'search_fts',
  'list_documents',
  'share_document',
  'unshare_document',
  'hybrid_search',
  'search_vector',
  'quick_research',
  'deep_research',
  'deep_research_control',
  'deep_research_result',
] as const;

/**
 * The only output properties the split adds, per tool. Every other captured
 * property must be present with the same schema, and nothing else may be added.
 */
const ADDED_OUTPUT_PROPERTIES: Readonly<Record<string, readonly string[]>> = {
  store_document: ['writer'],
  deep_research: ['hiveLastSeen'],
  quick_research: ['hiveLastSeen'],
  deep_research_result: ['hiveLastSeen'],
};

/** The one input property the split adds: `search_vector`'s space selector. */
const ADDED_INPUT_PROPERTIES: Readonly<Record<string, readonly string[]>> = {
  search_vector: ['embeddingSpaceId'],
};

/**
 * The only input `required` entries the split adds, per tool.
 *
 * `search_vector` advertises its space selector as required (TOOL-007,
 * `04-api-design.md:79`) while its registered Zod schema keeps it optional so a
 * pre-split caller still reaches the handler and reads `EMBEDDING_SPACE_MISMATCH`
 * (T-ARCH-012). This mirrors `ADDED_INPUT_PROPERTIES` exactly: one documented
 * member for one tool. The listed list must equal the capture's `required` plus
 * that member, deduplicated and sorted, so a dropped captured member, an
 * undocumented second member and a repeated member all still fail.
 * The output-side comparison keeps no allowance.
 */
const ADDED_REQUIRED_INPUTS: Readonly<Record<string, readonly string[]>> = {
  search_vector: ['embeddingSpaceId'],
};

/**
 * The seven `get_document` keys whose value is a string or null, so a null on
 * this run and a string in the capture are the same type.
 */
const NULLABLE_GET_DOCUMENT_KEYS = [
  'category',
  'researchType',
  'shareToken',
  'shareUrl',
  'date',
  'publishedAt',
  'updatedAt',
] as const;

/** The pre-split capture DOOR-001 recorded: the 49 names the device answered. */
type CapturedTool = {
  readonly name: string;
  readonly description: string;
  readonly inputSchema: Record<string, unknown>;
  readonly outputSchema: Record<string, unknown> | null;
};

const CAPTURE: readonly CapturedTool[] = JSON.parse(
  readFileSync(path.join(PRE_SPLIT_DIR, 'tools.json'), 'utf8')
) as readonly CapturedTool[];

/** One captured tool by name. */
function captured(name: string): CapturedTool {
  const found = CAPTURE.find((tool) => tool.name === name);
  if (found === undefined) throw new Error(`the capture holds no ${name}`);
  return found;
}

/** One committed sample, as the capture recorded the whole `CallToolResult`. */
type Sample = {
  readonly content?: readonly { readonly type?: string; readonly text?: string }[];
  readonly structuredContent?: Record<string, unknown>;
};

/** Reads one sample file. */
function sample(file: string): Sample {
  return JSON.parse(readFileSync(path.join(PRE_SPLIT_DIR, 'samples', file), 'utf8')) as Sample;
}

/** The pinned wrangler: the package's own install, or the workspace-hoisted one. */
function wranglerBin(): string {
  const local = path.join(ARCHIVE_DIR, 'node_modules', '.bin', 'wrangler');
  return existsSync(local) ? local : path.join(REPO_ROOT, 'node_modules', '.bin', 'wrangler');
}

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

/** Polls `read` until `holds` or the ceiling runs out, and returns the last value. */
async function until<T>(
  read: () => Promise<T>,
  holds: (value: T) => boolean,
  what: string,
  ceilingMs = READINESS_CEILING_MS
): Promise<T> {
  const deadline = Date.now() + ceilingMs;
  let value = await read();
  while (!holds(value)) {
    if (Date.now() >= deadline) {
      throw new Error(
        `${what} did not hold within ${ceilingMs}ms; last value ${JSON.stringify(value)}`
      );
    }
    await sleep(POLL_INTERVAL_MS);
    value = await read();
  }
  return value;
}

/**
 * Writes one observation line into the run's own output.
 *
 * These are the case's evidence, not decoration: the GREEN log has to carry the
 * answers and the D1 rows a reader can check against the acceptance criteria.
 * No secret, token or bearer is ever passed here.
 */
function observe(caseToken: string, label: string, payload: unknown): void {
  process.stdout.write(`[${caseToken}] ${label} ${JSON.stringify(payload)}\n`);
}

/**
 * Waits until every embedding job of one document has settled.
 *
 * Every `/mcp` answer starts EMB-002's embedding pass under `waitUntil`, and the
 * pass is the only thing that finishes a job on a local door. This polls D1 for
 * the document's job rows and, between reads, makes one cheap read through the
 * door, so the job is picked up by the pass the request starts — exactly the way
 * TC-10's vector poll does. It returns only when no job of that document is still
 * `pending`, so the case's later reads see a settled worker rather than a job a
 * provider retry is still pacing.
 *
 * A job that a provider rejection has ended reads `failed`, which is settled too:
 * this waits for the pass to stop working, not for success, because the case's own
 * assertions are what state whether the embedding succeeded.
 */
async function settleEmbeddings(
  caseToken: string,
  client: Client,
  persistTo: string,
  documentId: string
): Promise<void> {
  const settled = await until(
    async () => {
      const rows = d1Rows(
        persistTo,
        `SELECT documentRevision, status FROM embedding_jobs WHERE documentId = '${documentId}' ORDER BY documentRevision`
      );
      if (rows.every((row) => row.status !== 'pending')) return rows;
      await callTool(client, 'get_document', { documentId });
      return d1Rows(
        persistTo,
        `SELECT documentRevision, status FROM embedding_jobs WHERE documentId = '${documentId}' ORDER BY documentRevision`
      );
    },
    (rows) => rows.every((row) => row.status !== 'pending'),
    `the embedding jobs of ${documentId} to settle`
  );
  observe(caseToken, `embedding jobs settled for ${documentId}`, settled);
}

/** The one `secret:` line `holo clients issue` prints after D1 confirmed the write. */
function issuedSecret(stdout: string): string {
  const secrets = stdout.split('\n').filter((line) => line.startsWith('secret: holo_'));
  expect(secrets, `expected exactly one secret line in:\n${stdout}`).toHaveLength(1);
  return (secrets[0] as string).slice('secret: '.length).trim();
}

/** Issues one client on the run-scoped archive through the real CLI. */
function issueClient(persistTo: string, name: string, scopes: string): string {
  const issued = holo(['clients', 'issue', name, '--scopes', scopes, '--local'], { persistTo });
  expect(
    issued.status,
    `holo clients issue ${name} exited ${issued.status}\n${issued.stdout}${issued.stderr}`
  ).toBe(0);
  return issuedSecret(issued.stdout);
}

/** A `callTool` answer as this file reads it. The SDK's return type is a union. */
type ToolAnswer = {
  readonly content?: readonly { readonly type?: string; readonly text?: string }[];
  readonly structuredContent?: Record<string, unknown>;
  readonly isError?: boolean;
};

/** Reads a `callTool` return as its answer shape. */
function answerOf(result: unknown): ToolAnswer {
  return result as ToolAnswer;
}

/** The text of one tool result's text items, concatenated. */
function textOf(result: unknown): string {
  return (answerOf(result).content ?? [])
    .map((item) => (item.type === 'text' ? (item.text ?? '') : ''))
    .join('');
}

/** The `{code, message, action}` envelope decoded from a tool result's text. */
function refusalOfText(text: string): {
  readonly code?: unknown;
  readonly message?: unknown;
  readonly action?: unknown;
} {
  expect(text, 'the answer carries one text item').not.toBe('');
  try {
    return JSON.parse(text) as {
      readonly code?: unknown;
      readonly message?: unknown;
      readonly action?: unknown;
    };
  } catch {
    throw new Error(`the answer text is not the door's refusal envelope: ${text}`);
  }
}

/** One call this run made, as the artifact records it. */
type CallRecord = {
  readonly name: string;
  readonly arguments: Record<string, unknown> | null;
  readonly isError: boolean;
  readonly clientError: string | null;
  readonly structured: Record<string, unknown> | null;
  readonly text: string;
  /** How many connections were re-established because no HTTP answer came back. */
  readonly transportRetries: number;
};

/** One error's message plus its cause chain, which is where a socket failure says why. */
function errorChain(error: unknown): string {
  const parts: string[] = [];
  let current: unknown = error;
  for (let depth = 0; depth < 5 && current !== undefined && current !== null; depth += 1) {
    if (current instanceof Error) {
      parts.push(`${current.name}: ${current.message}`);
      current = (current as { readonly cause?: unknown }).cause;
    } else {
      parts.push(String(current));
      break;
    }
  }
  return parts.join(' <- ');
}

/**
 * True when a call failed before any HTTP answer came back.
 *
 * `wrangler dev`'s local server drops a connection occasionally while the previous
 * request's `waitUntil` embedding pass is calling Workers AI and Vectorize: the
 * client reports `TypeError: fetch failed` with `read ECONNRESET` underneath, and
 * the Worker neither logs the request nor records a span for it. That is a
 * transport reset, not a refusal: no tool handler ran, and the request has to be
 * sent again to be answered at all.
 */
function isTransportReset(clientError: string): boolean {
  return /fetch failed/i.test(clientError) || /ECONNRESET|socket hang up/i.test(clientError);
}

/**
 * Calls one tool and records what came back, including a client-side rejection.
 *
 * The official client validates a `structuredContent` answer against the output
 * schema it listed, and throws `Structured content does not match the tool's
 * output schema` when they disagree. That throw is the failure TC-4 counts, so
 * it is captured here rather than allowed to abort the run.
 *
 * A call that got no HTTP answer at all is re-sent once, and the re-send is
 * recorded on the answer rather than hidden: the request never reached the
 * Worker, so the re-send is the same call and not a second write. If the first
 * attempt had in fact landed, its effect is still in D1 and the case's own
 * revision, row-count and marker assertions are what catch it.
 */
async function callTool(
  client: Client,
  name: string,
  args: Record<string, unknown> | null
): Promise<CallRecord> {
  const attempt = async (): Promise<CallRecord> => {
    try {
      const result = await client.callTool(args === null ? { name } : { name, arguments: args });
      const answer = answerOf(result);
      return {
        name,
        arguments: args,
        isError: answer.isError === true,
        clientError: null,
        structured: answer.structuredContent ?? null,
        text: textOf(result),
        transportRetries: 0,
      };
    } catch (error) {
      return {
        name,
        arguments: args,
        isError: true,
        clientError: errorChain(error),
        structured: null,
        text: '',
        transportRetries: 0,
      };
    }
  };

  const first = await attempt();
  if (first.clientError === null || !isTransportReset(first.clientError)) return first;
  await sleep(500);
  const second = await attempt();
  return { ...second, transportRetries: 1 };
}

/** The value type a sample comparison uses. `null` is its own type. */
function typeOf(value: unknown): string {
  if (value === null) return 'null';
  if (Array.isArray(value)) return 'array';
  return typeof value;
}

/** One `documents` row count, read with a real `SELECT` from the run's local D1. */
function countRows(persistTo: string, sql: string): number {
  const rows = d1Rows(persistTo, sql);
  const first = rows[0];
  expect(first, `the count query answered one row: ${sql}`).toBeDefined();
  const count = (first as { readonly n?: unknown }).n;
  expect(typeof count, `the count query answered a number: ${JSON.stringify(rows)}`).toBe('number');
  return count as number;
}

/** One line that states which service answered, for the evidence file. */
function announceService(caseToken: string, door: Awaited<ReturnType<typeof startDoor>>): void {
  const banner = door
    .logs()
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line !== '')
    .slice(0, 2)
    .join(' | ');
  process.stdout.write(
    [
      `[${caseToken}] service real archive Worker on wrangler dev (workerd) at ${door.url}`,
      `[${caseToken}] service local D1 persist-to ${door.persistTo}`,
      `[${caseToken}] service preview Vectorize index ${VECTORIZE_INDEX}`,
      banner === '' ? '' : `[${caseToken}] wrangler ${banner}`,
      '',
    ]
      .filter((line) => line !== '')
      .join('\n') + '\n'
  );
}

/**
 * Writes the Worker's own output, so a transport-level failure names its cause.
 *
 * `fetch failed` is what the client reports when no HTTP answer came back at all;
 * the reason then lives in `wrangler dev`'s output and nowhere else. Only the tail
 * is written, and the run's own captured lines carry no secret.
 */
async function noteWorkerOutput(
  caseToken: string,
  door: Awaited<ReturnType<typeof startDoor>>,
  label: string
): Promise<void> {
  const lines = door
    .logs()
    .split('\n')
    .filter((line) => line.trim() !== '');
  process.stdout.write(`[${caseToken}] worker output at ${label} (last ${lines.length} lines)\n`);
  for (const line of lines.slice(-80)) {
    process.stdout.write(`[${caseToken}] | ${line}\n`);
  }
  const origin = new URL(door.url).origin;
  const query = async (sql: string): Promise<unknown> => {
    try {
      const answer = await fetch(`${origin}/cdn-cgi/local/explorer/api/local/observability/query`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ sql }),
      });
      return (await answer.json()) as unknown;
    } catch (error) {
      return errorChain(error);
    }
  };
  process.stdout.write(
    `[${caseToken}] explorer spans ${JSON.stringify(
      await query(
        'SELECT name, outcome, duration_ms, attributes FROM spans ORDER BY rowid DESC LIMIT 25'
      )
    )}\n`
  );
  process.stdout.write(
    `[${caseToken}] explorer logs ${JSON.stringify(
      await query('SELECT level, message, attributes FROM logs ORDER BY rowid DESC LIMIT 25')
    )}\n`
  );
}

/**
 * The first complete JSON array in a CLI answer, or `null`.
 *
 * `wrangler vectorize get-vectors` prints its JSON on stdout, and wrangler also
 * writes configuration warnings on stderr, so the two streams can never be
 * concatenated before parsing: the trailing warning makes `JSON.parse` reject an
 * array that is otherwise whole. This walks the text from the first `[` to the
 * `]` that closes it, counting brackets outside string literals, and parses only
 * that slice.
 */
function firstJsonArray(text: string, from: number): readonly unknown[] | null {
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let index = from; index < text.length; index += 1) {
    const character = text[index];
    if (inString) {
      if (escaped) escaped = false;
      else if (character === '\\') escaped = true;
      else if (character === '"') inString = false;
      continue;
    }
    if (character === '"') inString = true;
    else if (character === '[') depth += 1;
    else if (character === ']') {
      depth -= 1;
      if (depth === 0) {
        try {
          const parsed: unknown = JSON.parse(text.slice(from, index + 1));
          return Array.isArray(parsed) ? parsed : null;
        } catch {
          return null;
        }
      }
    }
  }
  return null;
}

/**
 * Reads vectors by id with the real `wrangler vectorize get-vectors`.
 *
 * Returns the parsed array when the index holds them, and `null` when it does
 * not — the CLI's own words are returned beside it so a caller can assert on
 * `does not contain vectors` instead of guessing. The parse reads stdout alone;
 * `output` is both streams, which is what the "does not contain vectors"
 * assertion reads.
 */
function getVectors(ids: readonly string[]): {
  readonly vectors: readonly { readonly id?: string; readonly values?: readonly number[] }[] | null;
  readonly output: string;
} {
  const answer = spawnSync(
    wranglerBin(),
    // `--ids` is variadic: one argv element per id, never a joined string.
    ['vectorize', 'get-vectors', VECTORIZE_INDEX, '--ids', ...ids],
    {
      cwd: ARCHIVE_DIR,
      encoding: 'utf8',
      env: { ...process.env, CI: '1', WRANGLER_SEND_METRICS: 'false' },
      timeout: 120_000,
    }
  );
  const output = `${answer.stdout ?? ''}${answer.stderr ?? ''}`;
  const stdout = answer.stdout ?? '';
  const start = stdout.indexOf('[\n');
  if (start === -1) return { vectors: null, output };
  const parsed = firstJsonArray(stdout, start);
  return {
    vectors: parsed as
      | readonly {
          readonly id?: string;
          readonly values?: readonly number[];
        }[]
      | null,
    output,
  };
}

/**
 * Writes one flow's declared evidence artifact from what this run observed.
 *
 * The file is the flow contract's `artifact` path, and `run_flow.py` proves the
 * flow ran by fingerprinting it before and after the playback, so it is written
 * by the test itself and only after the assertions have passed.
 */
function writeArtifact(flow: string, artifact: Record<string, unknown>): void {
  const file = path.join(EVIDENCE_DIR, `${flow}.json`);
  mkdirSync(EVIDENCE_DIR, { recursive: true });
  writeFileSync(
    file,
    `${JSON.stringify({ ...artifact, flow, captured_at: new Date().toISOString() }, null, 2)}\n`
  );
  process.stdout.write(`[TOOL-002] artifact written — ${path.relative(REPO_ROOT, file)}\n`);
}

/** The listed tool names, sorted, from one `tools/list` answer. */
function listedNames(tools: readonly { readonly name: string }[]): string[] {
  return tools.map((tool) => tool.name).sort();
}

/** One listed tool definition as this file reads it. */
type ListedTool = {
  readonly name: string;
  readonly description?: string;
  readonly inputSchema?: Record<string, unknown>;
  readonly outputSchema?: Record<string, unknown>;
  readonly annotations?: { readonly readOnlyHint?: boolean };
};

/** The listed definition of one name, or a failure naming what was missing. */
function listed(listedTools: readonly ListedTool[], name: string): ListedTool {
  const found = listedTools.find((tool) => tool.name === name);
  if (found === undefined) throw new Error(`tools/list does not name ${name}`);
  return found;
}

/**
 * `tools/list`, re-sent once when the connection was reset before any answer.
 *
 * The list is a read with no side effect, and the reset `wrangler dev`'s local
 * server sometimes gives a request is not an answer — the Worker logs and spans
 * carry no trace of it. A second reset is thrown as the failure it is.
 */
async function listTools(client: Client): Promise<readonly ListedTool[]> {
  for (let attempt = 1; attempt <= 2; attempt += 1) {
    try {
      const answer = await client.listTools();
      return answer.tools as readonly ListedTool[];
    } catch (error) {
      if (attempt === 2 || !isTransportReset(errorChain(error))) throw error;
      await sleep(500);
    }
  }
  throw new Error('tools/list did not answer and was re-sent twice');
}

/** The property map of one JSON Schema object, or an empty map. */
function propertiesOf(schema: Record<string, unknown> | undefined): Record<string, unknown> {
  const properties = schema?.properties;
  return typeof properties === 'object' && properties !== null
    ? (properties as Record<string, unknown>)
    : {};
}

/** One JSON Schema node's `required`, sorted, whatever it arrived as. */
function requiredList(required: unknown): string[] {
  return Array.isArray(required) ? required.map(String).sort() : [];
}

/** One JSON Schema node, as the nullable canonicaliser walks it. */
type SchemaNode = Record<string, unknown>;

/**
 * One JSON Schema node with the two spellings of a nullable type made equal.
 *
 * The capture (`tools.json`) was written by the device's `zod-to-json-schema`,
 * which spells "a string or null" as `anyOf: [{type: 'string'}, {type: 'null'}]`.
 * The door writes the same type through the SDK's `toJsonSchemaCompat`, which
 * spells zod v4's own form, `type: ['string', 'null']`. Both accept exactly the
 * same set of values, so this comparison canonicalises THAT spelling and nothing
 * else: `type` arrays are sorted, and an `anyOf` of plain `{type}` entries that
 * names `null` becomes one `type` array. Every other key, type, `required` entry
 * and `additionalProperties` value is compared exactly as it arrives, so a
 * property that stops accepting null — or changes type at all — still fails.
 */
function canonicalSchema(node: unknown): unknown {
  if (Array.isArray(node)) return node.map((entry) => canonicalSchema(entry));
  if (node === null || typeof node !== 'object') return node;
  const source = node as SchemaNode;

  const anyOf = source.anyOf;
  const nullableSpelling =
    Array.isArray(anyOf) &&
    anyOf.length > 1 &&
    anyOf.every(
      (entry) =>
        entry !== null &&
        typeof entry === 'object' &&
        Object.keys(entry as SchemaNode).length === 1 &&
        typeof (entry as SchemaNode).type === 'string'
    ) &&
    anyOf.some((entry) => (entry as SchemaNode).type === 'null');

  const entries = Object.entries(source)
    .filter(([key]) => !(nullableSpelling && key === 'anyOf'))
    .map(([key, value]) => [key, canonicalSchema(value)] as const);
  const canonical = Object.fromEntries(entries) as SchemaNode;
  if (nullableSpelling) {
    canonical.type = (anyOf as SchemaNode[])
      .map((entry) => String(entry.type))
      .sort((a, b) => a.localeCompare(b));
    return canonical;
  }
  if (Array.isArray(canonical.type)) {
    canonical.type = [...(canonical.type as unknown[])]
      .map((entry) => String(entry))
      .sort((a, b) => a.localeCompare(b));
  }
  return canonical;
}

describe('TOOL-002 — the surviving tools answer by their pre-split names', () => {
  it(
    'FLOW-RETR02-surviving-tools-same-name answers all 13 surviving names in the pre-split shape on a client that listed them',
    async () => {
      const archive = await createLocalArchive();
      let door: Awaited<ReturnType<typeof startDoor>> | undefined;
      try {
        const agentKey = issueClient(
          archive.persistTo,
          'srv-agent',
          'archive:read,archive:write,share:manage,research:request'
        );
        const readerKey = issueClient(archive.persistTo, 'srv-reader', 'archive:read');
        door = await startDoor({ persistTo: archive.persistTo });
        announceService('TOOL-002', door);

        const agent = await connectClient(door.url, agentKey);
        const reader = await connectClient(door.url, readerKey);
        try {
          // ── the fixture: `Surviving target` and `Long target`, saved by srv-agent.
          const surviving = await callTool(agent, 'store_document', {
            title: 'Surviving target',
            content:
              'The heliograph relay at Cape Sorrel flashed its last message in 1911. Marker zqsurvive.',
          });
          expect(surviving.isError, `the fixture save failed: ${surviving.text}`).toBe(false);
          const survivingId = String(surviving.structured?.documentId ?? '');
          expect(survivingId.length, 'the fixture save answered a documentId').toBeGreaterThan(0);

          const longContent = (() => {
            const filler =
              'The relay station logged wind, rain and the passage of carts along the coast road. ';
            let text = '';
            while (text.length < 5_900) text += filler;
            return `${text.slice(0, 5_900)} Marker zqtail closes the log.`;
          })();
          const long = await callTool(agent, 'store_document', {
            title: 'Long target',
            content: longContent,
          });
          expect(long.isError, `the long fixture save failed: ${long.text}`).toBe(false);
          const longId = String(long.structured?.documentId ?? '');
          expect(longId.length, 'the long fixture save answered a documentId').toBeGreaterThan(0);

          // Both fixture saves settle before the flow makes its 13 calls: each save
          // starts an embedding pass under `waitUntil`, and a call issued into that
          // pass would be racing a Worker that is still calling the provider.
          await settleEmbeddings('TOOL-002', agent, archive.persistTo, survivingId);
          await settleEmbeddings('TOOL-002', agent, archive.persistTo, longId);

          const longPassages = countRows(
            archive.persistTo,
            `SELECT count(*) AS n FROM passages WHERE document_id = '${longId}'`
          );
          observe('TOOL-002', 'Long target passages', longPassages);
          expect(
            longPassages,
            'Long target chunks into at least 3 passages'
          ).toBeGreaterThanOrEqual(3);

          // ── TC-1 / TC-2 / TC-3 — the list, read by srv-reader, against the capture.
          const listedTools = await listTools(reader);
          const readerNames = listedNames(listedTools);
          observe('TOOL-002', 'tools/list count', readerNames.length);
          for (const name of SURVIVING_NAMES) {
            expect(readerNames, `tools/list names ${name}`).toContain(name);
          }
          expect(readerNames.length, 'tools/list holds 50 names').toBe(50);
          expect(readerNames, 'delete_document stays unlisted').not.toContain('delete_document');

          for (const name of SURVIVING_NAMES) {
            const entry = listed(listedTools, name);
            const want = structuredClone(captured(name));
            // Add only the two optional nested properties. The full parent comparisons
            // below still check required, additionalProperties and every sibling.
            if (name === 'list_documents') {
              const filters = propertiesOf(want.inputSchema).filters as Record<string, unknown>;
              const facets = propertiesOf(want.outputSchema ?? undefined).facets as Record<
                string,
                unknown
              >;
              propertiesOf(filters).writer = { type: 'string', minLength: 1 };
              propertiesOf(facets).writer = { type: 'array', items: { type: 'string' } };
            }

            // TC-2 — the input schema is the capture's, plus only the named addition.
            const gotInput = entry.inputSchema ?? {};
            const wantInput = want.inputSchema;
            const addedInput = ADDED_INPUT_PROPERTIES[name] ?? [];
            const gotInputProps = propertiesOf(gotInput);
            const wantInputProps = propertiesOf(wantInput);
            expect(
              Object.keys(gotInputProps).sort(),
              `${name} inputSchema properties are the capture's plus ${JSON.stringify(addedInput)}`
            ).toEqual([...Object.keys(wantInputProps), ...addedInput].sort());
            for (const property of Object.keys(wantInputProps)) {
              expect(
                canonicalSchema(gotInputProps[property]),
                `${name} inputSchema.${property} deep-equals the capture`
              ).toEqual(canonicalSchema(wantInputProps[property]));
            }
            const addedRequiredInput = ADDED_REQUIRED_INPUTS[name] ?? [];
            expect(
              requiredList(gotInput.required),
              `${name} inputSchema.required is the capture's plus ${JSON.stringify(addedRequiredInput)}`
            ).toEqual(
              [...new Set([...requiredList(wantInput.required), ...addedRequiredInput])].sort()
            );

            // TC-3 — the output schema is the capture's, plus only the named additions.
            if (want.outputSchema === null) {
              expect(
                entry.outputSchema,
                `${name} lists no outputSchema, as the capture records`
              ).toBeUndefined();
              continue;
            }
            const gotOutput = entry.outputSchema;
            expect(gotOutput, `${name} lists an outputSchema`).toBeDefined();
            const gotOutputProps = propertiesOf(gotOutput);
            const wantOutputProps = propertiesOf(want.outputSchema);
            const addedOutput = ADDED_OUTPUT_PROPERTIES[name] ?? [];
            expect(
              Object.keys(gotOutputProps).sort(),
              `${name} outputSchema properties are the capture's plus ${JSON.stringify(addedOutput)}`
            ).toEqual([...Object.keys(wantOutputProps), ...addedOutput].sort());
            for (const property of Object.keys(wantOutputProps)) {
              expect(
                canonicalSchema(gotOutputProps[property]),
                `${name} outputSchema.${property} deep-equals the capture`
              ).toEqual(canonicalSchema(wantOutputProps[property]));
            }
            expect(
              (gotOutput as Record<string, unknown>).required,
              `${name} outputSchema.required is the capture's`
            ).toEqual(want.outputSchema.required);
            expect(
              (gotOutput as Record<string, unknown>).additionalProperties,
              `${name} outputSchema.additionalProperties is the capture's`
            ).toEqual(want.outputSchema.additionalProperties);
          }

          // ── the 13 calls, on ONE client that listed the tools first (TC-4).
          const agentNames = listedNames(await listTools(agent));
          expect(agentNames.length, 'the calling client listed the tools first').toBe(50);

          const calls: CallRecord[] = [];
          calls.push(
            await callTool(agent, 'store_document', {
              title: 'Flow target',
              content: 'A second heliograph note. Marker zqflow.',
            })
          );
          const flowId = String(calls[0]?.structured?.documentId ?? '');
          expect(flowId.length, 'the flow save answered a documentId').toBeGreaterThan(0);

          calls.push(await callTool(agent, 'get_document', { documentId: survivingId }));
          // One row per page, so `hasMore` is true and `nextCursor` is the
          // string the pre-split sample carries: the sample was captured from a
          // paginated answer, so a first page over the whole corpus would compare
          // its `nextCursor` type against a `null` this run never promised.
          calls.push(await callTool(agent, 'list_documents', { limit: 1 }));
          calls.push(await callTool(agent, 'search_fts', { query: 'zqsurvive' }));
          calls.push(await callTool(agent, 'hybrid_search', { query: 'zqsurvive', limit: 50 }));
          calls.push(
            await callTool(agent, 'hybrid_search', {
              query: 'zqsurvive',
              scope: 'documents',
              limit: 50,
            })
          );

          // `search_vector` needs a real vector: the saved passage's own, read
          // back from the live index with the real CLI.
          const survivingPassage = d1Rows(
            archive.persistTo,
            `SELECT id FROM passages WHERE document_id = '${survivingId}' ORDER BY ordinal LIMIT 1`
          );
          expect(survivingPassage.length, 'the fixture save wrote a passage').toBeGreaterThan(0);
          const survivingPassageId = String(survivingPassage[0]?.id);
          const embedded = await until(
            async () => getVectors([survivingPassageId]),
            (read) => read.vectors !== null && read.vectors.length === 1,
            'the saved passage vector to land in the preview index'
          );
          const vector = embedded.vectors?.[0]?.values ?? [];
          observe('TOOL-002', 'search_vector input vector', {
            passageId: survivingPassageId,
            dimensions: vector.length,
          });
          expect(vector.length, 'the live space emits 1024 dimensions').toBe(1024);
          calls.push(
            await callTool(agent, 'search_vector', {
              embedding: [...vector],
              embeddingSpaceId: LIVE_SPACE_ID,
              limit: 3,
            })
          );

          calls.push(
            await callTool(agent, 'update_document', {
              documentId: flowId,
              title: 'Flow target edited',
              content: 'An edited heliograph note. Marker zqflowedited.',
            })
          );
          // The update starts its own embedding pass; it settles before the next
          // call so no request races a Worker that is still embedding revision 2.
          await settleEmbeddings('TOOL-002', agent, archive.persistTo, flowId);
          calls.push(await callTool(agent, 'share_document', { documentId: flowId }));
          calls.push(await callTool(agent, 'unshare_document', { documentId: flowId }));

          const deep = await callTool(agent, 'deep_research', {
            topic: 'How heliograph relays shaped colonial telegraph networks',
          });
          calls.push(deep);
          const deepSessionId = String(deep.structured?.sessionId ?? '');
          expect(deepSessionId.length, 'deep_research answered a sessionId').toBeGreaterThan(0);

          const quick = await callTool(agent, 'quick_research', {
            topic: 'Cape Sorrel relay history',
          });
          calls.push(quick);
          const quickSessionId = String(quick.structured?.sessionId ?? '');
          expect(quickSessionId.length, 'quick_research answered a sessionId').toBeGreaterThan(0);

          calls.push(await callTool(agent, 'deep_research_result', { sessionId: deepSessionId }));
          calls.push(
            await callTool(agent, 'deep_research_control', {
              sessionId: quickSessionId,
              action: 'cancel',
            })
          );

          for (const record of calls) {
            observe('TOOL-002', `${record.name} answer`, {
              isError: record.isError,
              clientError: record.clientError,
              transportRetries: record.transportRetries,
              keys: record.structured === null ? null : Object.keys(record.structured).sort(),
            });
          }

          // ── TC-4 — 13 of 13 answer, and the client rejects none of them.
          const clientErrors = calls.filter((record) => record.clientError !== null);
          expect(
            clientErrors.map((record) => `${record.name}: ${String(record.clientError)}`),
            'the client raises 0 "Structured content does not match" errors'
          ).toEqual([]);
          const failed = calls.filter((record) => record.isError);
          expect(
            failed.map((record) => `${record.name}: ${record.text}`),
            '13 of 13 names answer with isError not true'
          ).toEqual([]);
          expect(
            new Set(calls.map((record) => record.name)).size,
            'every one of the 13 surviving names was called'
          ).toBe(13);

          // ── TC-5 — the hit names the plane it came from, and it is D1.
          const hit = calls.find((record) => record.name === 'get_document');
          expect(hit?.structured?.data_plane, 'get_document answers data_plane d1').toBe('d1');
          expect(hit?.structured?.source, 'get_document answers source d1').toBe('d1');
          for (const record of calls) {
            expect(
              JSON.stringify(record.structured ?? {}),
              `${record.name} never answers the device's postgres value`
            ).not.toContain('postgres');
          }

          // ── the named answers the scenario pins.
          const fts = calls.find((record) => record.name === 'search_fts');
          expect(fts?.structured?.totalResults, 'search_fts finds the marker once').toBe(1);
          const deepAnswer = calls.find((record) => record.name === 'deep_research');
          expect(deepAnswer?.structured?.status, 'deep_research answers queued').toBe('queued');
          const control = calls.find((record) => record.name === 'deep_research_control');
          expect(control?.structured?.status, 'deep_research_control answers cancelled').toBe(
            'cancelled'
          );
          const result = calls.find((record) => record.name === 'deep_research_result');
          const gate = result?.structured?.gate as { readonly reasonCode?: unknown } | undefined;
          expect(gate?.reasonCode, 'deep_research_result carries gate.reasonCode in_progress').toBe(
            'in_progress'
          );

          // ── the samples, compared by key set and value type.
          const listRecord = calls.find((record) => record.name === 'list_documents');
          observe('TOOL-002', 'list_documents page shape', {
            hasMore: listRecord?.structured?.hasMore,
            nextCursorType: typeof listRecord?.structured?.nextCursor,
            totalCount: listRecord?.structured?.totalCount,
          });
          const sampleChecks: {
            readonly file: string;
            readonly name: string;
            readonly record: CallRecord | undefined;
          }[] = [
            { file: 'store_document.json', name: 'store_document', record: calls[0] },
            { file: 'get_document.hit.json', name: 'get_document', record: hit },
            {
              file: 'list_documents.json',
              name: 'list_documents',
              record: calls.find((record) => record.name === 'list_documents'),
            },
            { file: 'search_fts.json', name: 'search_fts', record: fts },
            {
              file: 'hybrid_search.json',
              name: 'hybrid_search',
              record: calls.find((record) => record.name === 'hybrid_search'),
            },
            {
              file: 'update_document.json',
              name: 'update_document',
              record: calls.find((record) => record.name === 'update_document'),
            },
            {
              file: 'share_document.json',
              name: 'share_document',
              record: calls.find((record) => record.name === 'share_document'),
            },
            {
              file: 'unshare_document.json',
              name: 'unshare_document',
              record: calls.find((record) => record.name === 'unshare_document'),
            },
          ];
          for (const check of sampleChecks) {
            const want = sample(check.file);
            const got = check.record?.structured ?? {};
            for (const [key, value] of Object.entries(want.structuredContent ?? {})) {
              expect(Object.hasOwn(got, key), `${check.name} answers the sample's ${key}`).toBe(
                true
              );
              const gotType = typeOf(got[key]);
              const wantType = typeOf(value);
              const nullable =
                check.name === 'get_document' &&
                (NULLABLE_GET_DOCUMENT_KEYS as readonly string[]).includes(key);
              expect(
                nullable
                  ? [gotType, wantType].every((t) => t === 'string' || t === 'null')
                  : gotType === wantType,
                `${check.name}.${key} is the sample's type (got ${gotType}, want ${wantType})`
              ).toBe(true);
            }
          }

          // The miss sample: the bare `null` text and no structuredContent.
          const miss = await callTool(agent, 'get_document', {
            documentId: '00000000-0000-4000-8000-0000000000ff',
          });
          const missSample = sample('get_document.miss.json');
          expect(miss.text, 'a miss answers the sample text').toBe(
            missSample.content?.[0]?.text ?? 'null'
          );
          expect(miss.structured, 'a miss answers no structuredContent').toBeNull();

          // ── the flow's declared artifact, written from what this run observed.
          writeArtifact('FLOW-RETR02-surviving-tools-same-name', {
            task: 'TOOL-002',
            uc_ref: 'UC-RETR-02',
            gate_steps: [6, 7, 8, 9, 10, 11, 12, 23, 25, 28, 29, 30, 32, 33, 35],
            surface:
              'the real archive Worker on wrangler dev (workerd) with local D1, driven over Streamable HTTP by the official MCP SDK client; the srv-agent and srv-reader keys were issued by the real holo clients CLI; the vector was read from the preview Vectorize index with the real wrangler CLI',
            client: 'srv-agent (archive:read,archive:write,share:manage,research:request)',
            tools_list: {
              count: readerNames.length,
              surviving_present: SURVIVING_NAMES.filter((name) => readerNames.includes(name)),
              delete_document_listed: readerNames.includes('delete_document'),
            },
            answers: calls.map((record) => ({
              name: record.name,
              arguments: record.arguments,
              isError: record.isError,
              clientError: record.clientError,
              keys: record.structured === null ? null : Object.keys(record.structured).sort(),
            })),
            samples_compared: sampleChecks.map((check) => check.file),
            list_documents_page: {
              hasMore: listRecord?.structured?.hasMore,
              nextCursorType: typeof listRecord?.structured?.nextCursor,
              totalCount: listRecord?.structured?.totalCount,
            },
            get_document_plane: {
              data_plane: hit?.structured?.data_plane,
              source: hit?.structured?.source,
            },
            blocks: ['FLOW-RETR02-surviving-tools-same-name'],
          });
        } finally {
          await agent.close();
          await reader.close();
        }
      } finally {
        await door?.stop();
        archive.dispose();
      }
    },
    CASE_TIMEOUT_MS
  );

  it(
    'TOOL-002-UPDATE-KEEPS-WRITER changes the content and its search rows and keeps the creation writer',
    async () => {
      const archive = await createLocalArchive();
      let door: Awaited<ReturnType<typeof startDoor>> | undefined;
      try {
        const agentKey = issueClient(
          archive.persistTo,
          'srv-agent',
          'archive:read,archive:write,share:manage,research:request'
        );
        const editorKey = issueClient(
          archive.persistTo,
          'srv-editor',
          'archive:read,archive:write'
        );
        const readerKey = issueClient(archive.persistTo, 'srv-reader', 'archive:read');
        door = await startDoor({ persistTo: archive.persistTo });
        announceService('TOOL-002', door);

        const agent = await connectClient(door.url, agentKey);
        const editor = await connectClient(door.url, editorKey);
        const reader = await connectClient(door.url, readerKey);
        try {
          // ── the fixture: `Surviving target` and `Long target`, saved by srv-agent.
          const surviving = await callTool(agent, 'store_document', {
            title: 'Surviving target',
            content:
              'The heliograph relay at Cape Sorrel flashed its last message in 1911. Marker zqsurvive.',
          });
          expect(surviving.isError, `the fixture save failed: ${surviving.text}`).toBe(false);
          const documentId = String(surviving.structured?.documentId ?? '');
          expect(documentId.length, 'the fixture save answered a documentId').toBeGreaterThan(0);

          const longContent = (() => {
            const filler =
              'The relay station logged wind, rain and the passage of carts along the coast road. ';
            let text = '';
            while (text.length < 5_900) text += filler;
            return `${text.slice(0, 5_900)} Marker zqtail closes the log.`;
          })();
          const long = await callTool(agent, 'store_document', {
            title: 'Long target',
            content: longContent,
          });
          expect(long.isError, `the long fixture save failed: ${long.text}`).toBe(false);
          const longId = String(long.structured?.documentId ?? '');
          expect(longId.length, 'the long fixture save answered a documentId').toBeGreaterThan(0);

          // Both fixture saves settle first: each one starts an embedding pass under
          // `waitUntil`, and the next door call must not race a Worker that is still
          // calling Workers AI and Vectorize for the save that just answered.
          await settleEmbeddings('TOOL-002', reader, archive.persistTo, documentId);
          await settleEmbeddings('TOOL-002', agent, archive.persistTo, longId);

          const longPassagesBefore = countRows(
            archive.persistTo,
            `SELECT count(*) AS n FROM passages WHERE document_id = '${longId}'`
          );
          observe('TOOL-002', 'Long target passages before the shrink', longPassagesBefore);
          expect(
            longPassagesBefore,
            'Long target chunks into at least 3 passages'
          ).toBeGreaterThanOrEqual(3);

          // ── case 1 — an editor changes the content.
          const before = await callTool(reader, 'get_document', { documentId });
          const updatedAtBefore = before.structured?.updatedAt;
          // The row itself, not only the read: a save writes no `updated_at`, so
          // the read answers null and a null comparison proves nothing. The
          // stored column is what the update must move.
          const storedBefore = d1Rows(
            archive.persistTo,
            `SELECT revision, updated_at FROM documents WHERE id = '${documentId}'`
          );
          observe('TOOL-002', 'updatedAt before the content change', {
            read: updatedAtBefore,
            stored: storedBefore[0]?.updated_at,
          });
          expect(
            storedBefore[0]?.updated_at,
            'a freshly saved document stores no updated_at'
          ).toBeNull();
          // The clock is millisecond-resolution; a later `updated_at` needs a
          // later instant, not a faster machine.
          await sleep(10);

          const edited = await callTool(editor, 'update_document', {
            documentId,
            title: 'Surviving edited',
            content:
              'The heliograph relay at Cape Sorrel was replaced by the telegraph. Marker zqedited.',
          });
          observe('TOOL-002', 'update_document (content) answer', edited.structured);
          expect(edited.isError, `the content update failed: ${edited.text}`).toBe(false);
          expect(edited.structured?.documentId, 'the update answers the documentId').toBe(
            documentId
          );
          expect(edited.structured?.updated, 'the update answers updated true').toBe(true);
          expect(edited.structured?.embeddingStatus, 'a content change answers pending').toBe(
            'pending'
          );
          expect(
            Number(edited.structured?.pendingEmbeddingCount),
            'a content change answers at least one pending embedding'
          ).toBeGreaterThanOrEqual(1);
          expect(
            Number(edited.structured?.passageCount),
            'a content change answers at least one passage'
          ).toBeGreaterThanOrEqual(1);
          expect(
            typeof edited.structured?.embeddingJobId,
            'a content change answers a string embeddingJobId'
          ).toBe('string');

          // The content change starts its own embedding pass; let it finish before
          // the reads below, so the search and the job rows are read from a quiet
          // Worker rather than one still embedding revision 2.
          await settleEmbeddings('TOOL-002', reader, archive.persistTo, documentId);

          // TC-6 — the writer is the creation writer, not the editor.
          const afterEdit = await callTool(reader, 'get_document', { documentId });
          observe('TOOL-002', 'get_document after the content change', {
            title: afterEdit.structured?.title,
            writer: afterEdit.structured?.writer,
            updatedAt: afterEdit.structured?.updatedAt,
          });
          expect(afterEdit.structured?.title, 'the read shows the new title').toBe(
            'Surviving edited'
          );
          expect(afterEdit.structured?.writer, 'the writer stays srv-agent').toBe('srv-agent');
          expect(afterEdit.structured?.content, 'the read shows the new content').toContain(
            'zqedited'
          );
          const updatedAtAfter = afterEdit.structured?.updatedAt;
          const storedAfter = d1Rows(
            archive.persistTo,
            `SELECT updated_at FROM documents WHERE id = '${documentId}'`
          );
          observe('TOOL-002', 'updatedAt after the content change', {
            read: updatedAtAfter,
            stored: storedAfter[0]?.updated_at,
          });
          expect(typeof updatedAtAfter, 'the update moved updatedAt').toBe('string');
          expect(
            storedBefore[0]?.updated_at === null ||
              (typeof storedAfter[0]?.updated_at === 'string' &&
                Date.parse(String(storedAfter[0]?.updated_at)) >
                  Date.parse(String(storedBefore[0]?.updated_at))),
            `the stored updated_at is later (before ${String(storedBefore[0]?.updated_at)}, after ${String(storedAfter[0]?.updated_at)})`
          ).toBe(true);

          // The FTS rows follow the passages: the old marker is gone.
          const newMarker = await callTool(reader, 'search_fts', { query: 'zqedited' });
          const oldMarker = await callTool(reader, 'search_fts', { query: 'zqsurvive' });
          observe('TOOL-002', 'search_fts after the content change', {
            zqedited: newMarker.structured?.totalResults,
            zqsurvive: oldMarker.structured?.totalResults,
          });
          expect(newMarker.structured?.totalResults, 'the new marker is found once').toBe(1);
          expect(oldMarker.structured?.totalResults, 'the old marker is gone').toBe(0);

          // TC-7 — the revision moved and exactly one job row names it.
          const revisionRows = d1Rows(
            archive.persistTo,
            `SELECT revision FROM documents WHERE id = '${documentId}'`
          );
          observe('TOOL-002', 'documents.revision after the content change', revisionRows);
          expect(Number(revisionRows[0]?.revision), 'documents.revision reads 2').toBe(2);

          const jobRows = d1Rows(
            archive.persistTo,
            `SELECT id, documentRevision, status FROM embedding_jobs WHERE documentId = '${documentId}' ORDER BY documentRevision`
          );
          observe('TOOL-002', 'embedding_jobs after the content change', jobRows);
          const revisionTwoJobs = jobRows.filter((row) => Number(row.documentRevision) === 2);
          expect(revisionTwoJobs, 'embedding_jobs holds 1 row for revision 2').toHaveLength(1);

          // ── case 2 — a title-only change, once the current job is complete.
          // Only polling from here: nothing in this case calls the worker, so the
          // request-time `waitUntil` start is the only thing that can finish it.
          const settled = await until(
            async () =>
              d1Rows(
                archive.persistTo,
                `SELECT status FROM embedding_jobs WHERE documentId = '${documentId}' AND documentRevision = 2`
              ),
            (rows) => rows.length === 1 && rows[0]?.status === 'complete',
            'the content change job to reach complete'
          );
          observe('TOOL-002', 'embedding_jobs after the worker settled', settled);

          const jobsBeforeTitleOnly = countRows(
            archive.persistTo,
            `SELECT count(*) AS n FROM embedding_jobs WHERE documentId = '${documentId}'`
          );
          const beforeTitleOnly = await callTool(reader, 'get_document', { documentId });
          await sleep(10);

          const retitled = await callTool(editor, 'update_document', {
            documentId,
            title: 'Surviving retitled',
          });
          observe('TOOL-002', 'update_document (title only) answer', retitled.structured);
          expect(retitled.isError, `the title-only update failed: ${retitled.text}`).toBe(false);
          expect(retitled.structured?.updated, 'the title-only update answers updated true').toBe(
            true
          );
          // TC-8 — a title needs no new vectors, so the answer is the real count.
          expect(retitled.structured?.embeddingStatus, 'a title-only change answers complete').toBe(
            'complete'
          );
          expect(
            retitled.structured?.pendingEmbeddingCount,
            'a title-only change answers 0 pending'
          ).toBe(0);
          expect(
            retitled.structured?.embeddingJobId,
            'a title-only change answers a null embeddingJobId'
          ).toBeNull();

          const revisionAfterTitleOnly = d1Rows(
            archive.persistTo,
            `SELECT revision, updated_at FROM documents WHERE id = '${documentId}'`
          );
          observe('TOOL-002', 'documents after the title-only change', revisionAfterTitleOnly);
          expect(
            Number(revisionAfterTitleOnly[0]?.revision),
            'a title-only change bumps no revision'
          ).toBe(2);
          expect(
            countRows(
              archive.persistTo,
              `SELECT count(*) AS n FROM embedding_jobs WHERE documentId = '${documentId}'`
            ),
            'a title-only change inserts no job'
          ).toBe(jobsBeforeTitleOnly);
          expect(
            Date.parse(String(revisionAfterTitleOnly[0]?.updated_at)) >
              Date.parse(String(beforeTitleOnly.structured?.updatedAt)),
            'a title-only change still moves updatedAt'
          ).toBe(true);

          // ── case 3 — a shrinking update leaves one passage and no vector.
          const longPassageRows = d1Rows(
            archive.persistTo,
            `SELECT id FROM passages WHERE document_id = '${longId}' ORDER BY ordinal`
          );
          const removedPassageIds = longPassageRows.map((row) => String(row.id));
          observe('TOOL-002', 'Long target passage ids before the shrink', removedPassageIds);
          expect(
            removedPassageIds.length,
            'Long target holds at least 3 passages before the shrink'
          ).toBeGreaterThanOrEqual(3);

          const shrunk = await callTool(editor, 'update_document', {
            documentId: longId,
            content: 'The relay log was reduced to a single line. Marker zqshrunk.',
          });
          observe('TOOL-002', 'update_document (shrink) answer', {
            structured: shrunk.structured,
            isError: shrunk.isError,
            clientError: shrunk.clientError,
            text: shrunk.text,
          });
          if (shrunk.clientError !== null) await noteWorkerOutput('TOOL-002', door, 'the shrink');
          expect(
            shrunk.isError,
            `the shrinking update failed: ${shrunk.text}${shrunk.clientError === null ? '' : ` (client: ${shrunk.clientError})`}`
          ).toBe(false);
          // TC-9 — one passage row, and the answer says so.
          expect(shrunk.structured?.passageCount, 'the shrink answers passageCount 1').toBe(1);

          // The shrink starts a pass that drains the removed passages' vectors and
          // embeds the new one; let it settle before the next door call, so the
          // search below reads a quiet Worker.
          await settleEmbeddings('TOOL-002', agent, archive.persistTo, longId);
          const longPassagesAfter = countRows(
            archive.persistTo,
            `SELECT count(*) AS n FROM passages WHERE document_id = '${longId}'`
          );
          observe('TOOL-002', 'Long target passages after the shrink', longPassagesAfter);
          expect(longPassagesAfter, 'passages holds 1 row for Long target').toBe(1);

          const tail = await callTool(reader, 'search_fts', { query: 'zqtail' });
          observe('TOOL-002', 'search_fts for zqtail after the shrink', tail.structured);
          expect(tail.structured?.totalResults, 'the removed text is no longer found').toBe(0);

          // TC-10 — the removed passages' vectors are gone. Vectorize applies
          // writes asynchronously, so this polls; each poll also makes one door
          // read, because the request-time `waitUntil` start is what drains the
          // tombstones the delete trigger wrote.
          const drained = await until(
            async () => {
              await callTool(reader, 'get_document', { documentId: longId });
              return getVectors(removedPassageIds);
            },
            (read) => read.output.includes('does not contain vectors'),
            'the removed passages to leave the preview index'
          );
          observe('TOOL-002', 'wrangler vectorize get-vectors for the removed ids', {
            removedPassageIds,
            output: droppedWranglerBanner(drained.output),
          });
          expect(
            drained.output,
            'get-vectors prints does not contain vectors for the removed ids'
          ).toContain('does not contain vectors');

          // ── case 4 — the refusals, and the two calls that change nothing.
          const unknown = await callTool(editor, 'update_document', {
            documentId: '00000000-0000-4000-8000-0000000000ff',
            title: 'Nowhere',
          });
          observe('TOOL-002', 'update_document (unknown id) answer', {
            text: unknown.text,
            clientError: unknown.clientError,
          });
          expect(unknown.isError, 'an unknown id answers isError true').toBe(true);
          // TC-11 — the device's own miss.
          expect(refusalOfText(unknown.text).code, 'an unknown id answers NOT_FOUND').toBe(
            'NOT_FOUND'
          );

          const readerUpdate = await callTool(reader, 'update_document', {
            documentId,
            title: 'Reader edit',
          });
          observe('TOOL-002', 'update_document (reader) answer', {
            text: readerUpdate.text,
            clientError: readerUpdate.clientError,
          });
          expect(readerUpdate.isError, 'a reader update answers isError true').toBe(true);
          const readerRefusal = refusalOfText(readerUpdate.text);
          expect(readerRefusal.code, 'a reader update answers KEY_SCOPE_MISSING').toBe(
            'KEY_SCOPE_MISSING'
          );
          expect(String(readerRefusal.message), 'the scope refusal names archive:write').toContain(
            'archive:write'
          );

          const oversize = await callTool(editor, 'update_document', {
            documentId,
            content: 'x'.repeat(MAX_ROW_BYTES + 1),
          });
          observe('TOOL-002', 'update_document (oversize) answer', {
            text: oversize.text,
            clientError: oversize.clientError,
          });
          expect(oversize.isError, 'an oversize update answers isError true').toBe(true);
          const oversizeRefusal = refusalOfText(oversize.text);
          expect(oversizeRefusal.code, 'an oversize update answers PAYLOAD_TOO_LARGE').toBe(
            'PAYLOAD_TOO_LARGE'
          );
          expect(
            String(oversizeRefusal.message),
            'the oversize refusal names the cap in bytes'
          ).toContain(String(MAX_ROW_BYTES));

          const jobsBeforeNoOps = countRows(
            archive.persistTo,
            `SELECT count(*) AS n FROM embedding_jobs WHERE documentId = '${documentId}'`
          );
          const idOnly = await callTool(editor, 'update_document', { documentId });
          observe('TOOL-002', 'update_document (documentId only) answer', idOnly.structured);
          expect(idOnly.isError, `the documentId-only call failed: ${idOnly.text}`).toBe(false);
          expect(idOnly.structured?.updated, 'a documentId-only call answers updated true').toBe(
            true
          );

          const metadataOnly = await callTool(editor, 'update_document', {
            documentId,
            metadata: { k: 'v' },
          });
          observe('TOOL-002', 'update_document (metadata only) answer', metadataOnly.structured);
          expect(metadataOnly.isError, `the metadata-only call failed: ${metadataOnly.text}`).toBe(
            false
          );
          expect(
            metadataOnly.structured?.updated,
            'a metadata-only call answers updated true'
          ).toBe(true);
          expect(
            countRows(
              archive.persistTo,
              `SELECT count(*) AS n FROM embedding_jobs WHERE documentId = '${documentId}'`
            ),
            'neither no-op call adds an embedding_jobs row'
          ).toBe(jobsBeforeNoOps);
          const metadataColumn = d1Rows(
            archive.persistTo,
            `SELECT metadata_json FROM passages WHERE document_id = '${documentId}' LIMIT 1`
          );
          observe(
            'TOOL-002',
            'passages.metadata_json after the metadata-only call',
            metadataColumn
          );
          expect(
            metadataColumn[0]?.metadata_json,
            'metadata is accepted and dropped, never stored'
          ).toBeNull();

          // ── case 5 — share and unshare move updatedAt and never revision.
          const beforeShare = d1Rows(
            archive.persistTo,
            `SELECT revision, updated_at FROM documents WHERE id = '${documentId}'`
          );
          await sleep(2_000);
          const shared = await callTool(agent, 'share_document', { documentId });
          observe('TOOL-002', 'share_document answer', shared.structured);
          expect(shared.isError, `the share failed: ${shared.text}`).toBe(false);
          expect(
            String(shared.structured?.shareToken ?? '').length,
            'the share answers a non-empty shareToken'
          ).toBeGreaterThan(0);
          const afterShare = d1Rows(
            archive.persistTo,
            `SELECT revision, updated_at FROM documents WHERE id = '${documentId}'`
          );
          observe('TOOL-002', 'documents after the share', afterShare);
          // TC-12 — updatedAt later, revision unchanged.
          expect(
            Date.parse(String(afterShare[0]?.updated_at)) >
              Date.parse(String(beforeShare[0]?.updated_at)),
            'share_document moves updatedAt'
          ).toBe(true);
          expect(Number(afterShare[0]?.revision), 'share_document never bumps revision').toBe(
            Number(beforeShare[0]?.revision)
          );

          await sleep(2_000);
          const unshared = await callTool(agent, 'unshare_document', { documentId });
          observe('TOOL-002', 'unshare_document answer', unshared.structured);
          expect(unshared.isError, `the unshare failed: ${unshared.text}`).toBe(false);
          const afterUnshare = d1Rows(
            archive.persistTo,
            `SELECT revision, updated_at FROM documents WHERE id = '${documentId}'`
          );
          observe('TOOL-002', 'documents after the unshare', afterUnshare);
          expect(
            Date.parse(String(afterUnshare[0]?.updated_at)) >
              Date.parse(String(afterShare[0]?.updated_at)),
            'unshare_document moves updatedAt'
          ).toBe(true);
          expect(Number(afterUnshare[0]?.revision), 'unshare_document never bumps revision').toBe(
            Number(afterShare[0]?.revision)
          );

          // ── the case's declared evidence artifact.
          writeArtifact('TOOL-002-UPDATE-KEEPS-WRITER', {
            task: 'TOOL-002',
            uc_ref: 'UC-RETR-02',
            surface:
              'the real archive Worker on wrangler dev (workerd) with local D1, driven over Streamable HTTP by the official MCP SDK client; the srv-agent, srv-editor and srv-reader keys were issued by the real holo clients CLI; the removed vectors were read from the preview Vectorize index with the real wrangler CLI',
            clients: {
              agent: 'srv-agent (archive:read,archive:write,share:manage,research:request)',
              editor: 'srv-editor (archive:read,archive:write)',
              reader: 'srv-reader (archive:read)',
            },
            content_change: {
              answer: edited.structured,
              writer: afterEdit.structured?.writer,
              revision: Number(revisionRows[0]?.revision),
              jobs: jobRows,
              search_fts: {
                zqedited: newMarker.structured?.totalResults,
                zqsurvive: oldMarker.structured?.totalResults,
              },
            },
            title_only_change: {
              answer: retitled.structured,
              revision: Number(revisionAfterTitleOnly[0]?.revision),
              updated_at: revisionAfterTitleOnly[0]?.updated_at,
            },
            shrink: {
              answer: shrunk.structured,
              passages: longPassagesAfter,
              removed_passage_ids: removedPassageIds,
              vectorize: droppedWranglerBanner(drained.output),
            },
            refusals: {
              unknown_id: refusalOfText(unknown.text),
              reader: readerRefusal,
              oversize: oversizeRefusal,
            },
            no_ops: {
              document_id_only: idOnly.structured,
              metadata_only: metadataOnly.structured,
              metadata_json: metadataColumn[0]?.metadata_json,
            },
            share: {
              before: beforeShare[0],
              after_share: afterShare[0],
              after_unshare: afterUnshare[0],
            },
            blocks: ['TOOL-002-UPDATE-KEEPS-WRITER'],
          });
        } finally {
          await agent.close();
          await editor.close();
          await reader.close();
        }
      } finally {
        await door?.stop();
        archive.dispose();
      }
    },
    CASE_TIMEOUT_MS
  );
});

/**
 * The ANSI colouring around a CLI answer, removed so the evidence file carries
 * the sentence a reader can check and nothing else.
 *
 * The escape byte is built from its code point rather than written into a
 * regular-expression literal, because a control character in a pattern is a
 * lint error and a reader cannot see it.
 */
function stripAnsi(text: string): string {
  const escapeByte = String.fromCharCode(27);
  return text
    .split(escapeByte)
    .map((part, index) => (index === 0 ? part : part.replace(/^\[[0-9;]*m/, '')))
    .join('');
}

/**
 * The wrangler banner and the ANSI colouring around a CLI answer, removed so the
 * evidence file carries the sentence a reader can check and nothing else.
 */
function droppedWranglerBanner(output: string): string {
  return stripAnsi(output)
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line !== '' && !line.startsWith('⛅') && !line.startsWith('─'))
    .join(' | ');
}
