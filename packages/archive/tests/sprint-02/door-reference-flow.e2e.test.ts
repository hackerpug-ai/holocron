/**
 * TOOL-007 — the full catalog on the deployed preview door, and the deployed
 * cron finishing a job no request started.
 *
 * Nothing here runs locally. Sprint 01's seven-tool door is still what
 * `holocron-archive-preview` serves, so the first case records the Current
 * Version ID — the rollback target — writes it to the evidence file, deploys the
 * tree with the real `wrangler deploy --env preview`, and only then drives the
 * address `env.preview.vars.DOOR_URL` names with the official MCP SDK client and
 * a key the real operator CLI issued (`holo clients issue … --env preview`).
 *
 * The two proofs:
 *
 * 1. `TOOL-007-REFERENCE-FLOW` — reference flow 2 on the freshly deployed door:
 *    initialize, `tools/list` naming all 50 names (the catalog plus the listed
 *    dead ones), `store_document` with a run marker, `hybrid_search` finding that
 *    marker, a filtered document-scope search answering `totalResults` 0 with
 *    `facets`, the retired `add_subscription` answering `TOOL_RETIRED`, and a
 *    key that was never issued answering HTTP 401 `KEY_UNKNOWN`. The same case
 *    also measures UC-RETR-02's surviving-shape promise on the deployed door: for
 *    the 13 pre-split names the split keeps, the listed `inputSchema` and
 *    `outputSchema` must be the committed capture's
 *    (`tests/harness/pre-split/tools.json`), plus only the documented additions
 *    (`search_vector`'s `embeddingSpaceId`; `writer` and `hiveLastSeen` on the
 *    answers that carry them), and the answers this flow produces must carry
 *    every pre-split result property with its pre-split type. `get_document` —
 *    the one survivor that lists no output schema — is read once, so its answer
 *    is compared with the committed pre-split sample.
 * 2. `TOOL-007-CRON-COMPLETES` — one document saved through the same door, its
 *    `embedding_jobs` row waiting for `complete`, that one row set back to
 *    `pending` through the real `wrangler d1 execute --remote --env preview`, and
 *    then no `/mcp` request at all while the every-minute cron is left to finish
 *    it again inside the PRD's 300 second bound.
 * 3. `TOOL-007-LISTED-REQUIRED` — the door's own advertisement, read from the
 *    same deploy: `search_vector`'s listed `inputSchema.required` states both
 *    `embedding` and `embeddingSpaceId` while every other surviving name still
 *    lists the capture's own `required`; neither the listed property description
 *    nor the listed tool description claims the schema leaves the space optional;
 *    and a raw `tools/call` carrying only `{embedding, limit}` still reads the
 *    named `EMBEDDING_SPACE_MISMATCH`, never the SDK's `-32602`. That last half is
 *    the guard against tightening the registered Zod schema instead of the
 *    listing, which is why `src/door/tools/vector.ts` stays untouched.
 *
 * The rules this file keeps:
 *
 * - The address is read from `wrangler.jsonc`, never spelled: no `workers.dev`
 *   literal appears here.
 * - Nothing is written by SQL except the one `embedding_jobs` row of the
 *   document this test saved, and no document, passage or vector is ever
 *   inserted or patched by hand.
 * - No key and no Cloudflare credential is printed, logged or written to the
 *   evidence file. A key lives in a variable and goes straight into a bearer
 *   header.
 * - The evidence file holds exactly one `currentVersionId`, read from the real
 *   `wrangler versions list --env preview` before the deploy, plus the job row's
 *   before and after reads.
 * - No flow answer is read until the edge serves the build this run deployed.
 *   The readiness gate is the build, never the catalog count: the build deployed
 *   before a re-review run already answers 50 names, so a count-only gate accepts
 *   a door that never picked the deploy up and the whole case then asserts against
 *   the build it replaced. The gate therefore requires `search_vector`'s listed
 *   `inputSchema.required` to name both `embedding` and `embeddingSpaceId` — the
 *   one listing difference this task makes — answered no earlier than the edge
 *   settle window after the deploy and confirmed by a second, spaced answer with
 *   the same listing signature. `waitForDeployedBuild` is that gate.
 */

import { spawnSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { describe, expect, it } from 'vitest';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PACKAGE_DIR = path.resolve(HERE, '../..');
const REPO_ROOT = path.resolve(PACKAGE_DIR, '../..');
const WRANGLER_CONFIG = path.join(PACKAGE_DIR, 'wrangler.jsonc');

/**
 * The evidence directory.
 *
 * A kb-run-sprint worktree sits at
 * `<.kb-run-sprint>/worktrees/<sprint>/<TASK>`, and the run's evidence root is the
 * sibling `evidence/` of that task directory — outside the worktree, so evidence
 * is never committed. When this file runs anywhere else (the primary checkout, a
 * CI clone) the repository-local `.tmp/` is used instead, and
 * `TOOL_007_EVIDENCE_DIR` overrides both.
 */
function evidenceDirectory(): string {
  const override = process.env.TOOL_007_EVIDENCE_DIR;
  if (override !== undefined && override !== '') return path.resolve(override);
  // .../<repo>/.kb-run-sprint/worktrees/<sprint>/<TASK> — the run keeps its
  // evidence beside the worktrees, under `.kb-run-sprint/<sprint>/<TASK>/`.
  const sprintDirectory = path.dirname(REPO_ROOT);
  const worktreesDirectory = path.dirname(sprintDirectory);
  const kbRunDirectory = path.dirname(worktreesDirectory);
  const isRunWorktree =
    path.basename(worktreesDirectory) === 'worktrees' &&
    path.basename(kbRunDirectory) === '.kb-run-sprint';
  return isRunWorktree
    ? path.join(
        kbRunDirectory,
        path.basename(sprintDirectory),
        path.basename(REPO_ROOT),
        'evidence'
      )
    : path.join(REPO_ROOT, '.tmp/TOOL-007');
}

const EVIDENCE_DIR = evidenceDirectory();
const EVIDENCE_FILE = path.join(EVIDENCE_DIR, 'evidence.json');

/** The committed pre-split capture UC-RETR-02 is measured against. */
const PRE_SPLIT_DIR = path.join(PACKAGE_DIR, 'tests/harness/pre-split');
const CAPTURE_FILE = path.join(PRE_SPLIT_DIR, 'tools.json');
const GET_DOCUMENT_SAMPLE = path.join(PRE_SPLIT_DIR, 'samples/get_document.hit.json');

/** Each proof runs on the deployed door and may wait out a 300 second ceiling. */
const CASE_TIMEOUT_MS = 600_000;

/** How long one ordinary wrangler CLI call gets before it is a failure. */
const WRANGLER_TIMEOUT_MS = 180_000;

/** A deploy uploads the Worker; it gets its own, longer budget. */
const DEPLOY_TIMEOUT_MS = 300_000;

/** The preview environment `wrangler deploy --env preview` deploys. */
const PREVIEW_ENV = 'preview';

/** The preview database DOOR-021 made, and the only one this file writes to. */
const PREVIEW_DATABASE = 'holocron-archive-preview';

/**
 * The names `tools/list` must hold: the catalog's 14 executable rows plus the 36
 * listed dead ones. Measured against the same tree on a local boot by
 * `tests/sprint-02/door-surviving-tools.test.ts`.
 */
const SERVED_TOOL_COUNT = 50;

/** The names this flow needs to see, each for a different reason. */
const REQUIRED_TOOL_NAMES = [
  'add_subscription',
  'deep_research_control',
  'hybrid_search',
  'search_vector',
  'store_document',
  'update_document',
] as const;

/**
 * The 13 pre-split names the split keeps at this door (TOOL-002's list). The
 * deployed `tools/list` and the deployed answers are compared against the
 * committed capture for exactly these, because UC-RETR-02 promises each of them
 * keeps its pre-split name, input and result shape.
 */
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

/** The one input property the split adds: `search_vector`'s space selector. */
const ADDED_INPUT_PROPERTIES: Readonly<Record<string, readonly string[]>> = {
  search_vector: ['embeddingSpaceId'],
};

/**
 * The only input `required` entries the split adds, per tool.
 *
 * `search_vector` advertises its space selector as required (TOOL-007,
 * `04-api-design.md:79`) while the registered Zod schema keeps it optional so a
 * pre-split caller still reaches the handler and reads `EMBEDDING_SPACE_MISMATCH`
 * (T-ARCH-012). One documented member for one tool: the listed list must equal
 * the capture's `required` plus that member, deduplicated and sorted, so a
 * dropped captured member, an undocumented second member and a repeated member
 * all still fail.
 */
const ADDED_REQUIRED_INPUTS: Readonly<Record<string, readonly string[]>> = {
  search_vector: ['embeddingSpaceId'],
};

/** The only output properties the split adds. Every other captured one must stay. */
const ADDED_OUTPUT_PROPERTIES: Readonly<Record<string, readonly string[]>> = {
  store_document: ['writer'],
  deep_research: ['hiveLastSeen'],
  quick_research: ['hiveLastSeen'],
  deep_research_result: ['hiveLastSeen'],
};

/** A bearer that was never issued: the door must name it unknown. */
const UNKNOWN_KEY = 'holo_not-a-real-key';

/** The one input property the split adds to a surviving tool's schema. */
const EMBEDDING_SPACE_INPUT = 'embeddingSpaceId';

/** The live embedding space the door's index holds (EMB-001). */
const LIVE_SPACE_ID = 'cf-bge-large-en-v1.5';

/** How many numbers one vector of the live space carries. */
const LIVE_SPACE_DIMENSIONS = 1024;

/** The code a `search_vector` call without the space answers (T-ARCH-012). */
const EMBEDDING_SPACE_MISMATCH = 'EMBEDDING_SPACE_MISMATCH';

/** The SDK's input-validation failure, which a legacy call must never read. */
const SDK_INPUT_VALIDATION_ERROR = 'Input validation error';

/** The JSON-RPC code the SDK answers an argument it refuses before the handler. */
const SDK_INVALID_PARAMS_CODE = '-32602';

/** The code a retired pre-split name answers (TOOL-001's `dispositions.ts`). */
const TOOL_RETIRED = 'TOOL_RETIRED';

/** The code a door answers an unknown key with (DOOR-006). */
const KEY_UNKNOWN = 'KEY_UNKNOWN';

/** The PRD's readiness bound: a save is embedded within five minutes. */
const READINESS_CEILING_MS = 300_000;

/** How often the job poll wakes up. Each wake is one real remote D1 read. */
const POLL_INTERVAL_MS = 10_000;

/**
 * How long the edge gets, counted from the deploy's completion, before any answer
 * it gives is allowed to stand for the build this run deployed.
 *
 * `wrangler deploy` is acknowledged by the control plane before the edge starts
 * answering from the new version, so the first `tools/list` a run sends can be
 * served by the build that was deployed BEFORE it. A readiness gate that accepts
 * that answer lets a run assert against a build it did not deploy.
 *
 * One minute is measured, not guessed. Cycle 6's mutation record shows the
 * replaced build answering for a whole 21s run that had already deployed its
 * replacement, with the preview edge answering from the new build about a minute
 * later; a fresh `tools/list` on this stack before a re-review deploy answers the
 * same 50-name listing as the tree under test, so the listing shape alone is not
 * enough. The gate refuses every answer inside this window and then requires the
 * listing to hold still across `BUILD_CONFIRMATION_GAP_MS`.
 */
const EDGE_SETTLE_MS = 60_000;

/** How long a freshly deployed Worker may take to answer from the new version. */
const PROPAGATION_CEILING_MS = 180_000;

/**
 * How far apart the gate's two agreeing answers are read.
 *
 * The first answer proves the shape; the second proves the edge is not still
 * moving underneath the flow. A run reads the flow only after both agree.
 */
const BUILD_CONFIRMATION_GAP_MS = 10_000;

/** How long one build-gate round waits before asking the door again. */
const BUILD_PROBE_INTERVAL_MS = 3_000;

/**
 * The `required` list only a build carrying this task's catalog advertises for
 * `search_vector` — sorted, as every comparison of this field in this repo reads
 * it.
 *
 * This is the one listing difference the build under test makes (TOOL-007's
 * `listedInputSchema`), so it is the cheapest thing the pre-split door cannot
 * serve. The tool count alone is not: the build deployed before this run already
 * answers 50 names, so a bare count passes on a door that never picked the deploy
 * up.
 */
const LISTED_SEARCH_VECTOR_REQUIRED = ['embedding', EMBEDDING_SPACE_INPUT] as const;

/** How long the door's own request-started pass gets to settle before the reset. */
const SETTLE_MS = 10_000;

/**
 * How far before the reset a finishing pass's own start stamp may sit.
 *
 * EMB-002 stamps `completed_at` with the pass's start instant, so the every-minute
 * cron can begin a moment before the reset and claim the row a moment after it.
 */
const CRON_PASS_GRACE_MS = 5_000;

/** How many times one D1 statement is sent when the Cloudflare API refuses it. */
const D1_ATTEMPTS = 3;

/** How long a refused D1 statement waits before it is sent again. */
const D1_RETRY_MS = 5_000;

/** A category no document carries, so the filtered query can only answer zero. */
const ABSENT_CATEGORY = 'category-no-document-carries';

/** A 36-character UUID, the only shape a version id may have. */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** The same UUID inside a decorated CLI line. */
const UUID_IN_LINE = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/;

/** ANSI escapes, built without a control character in the source. */
const ANSI_ESCAPE = new RegExp(`${String.fromCharCode(27)}\\[[0-9;]*m`, 'g');

interface WranglerEnvironmentBlock {
  readonly name?: string;
  readonly vars?: Record<string, string>;
}

interface WranglerConfig {
  readonly name?: string;
  readonly vars?: Record<string, string>;
  readonly env?: Record<string, WranglerEnvironmentBlock>;
}

interface RunResult {
  readonly status: number;
  readonly stdout: string;
  readonly stderr: string;
}

/** One `callTool` answer as this file reads it. The SDK's return type is a union. */
type ToolAnswer = {
  readonly content?: readonly { readonly type?: string; readonly text?: string }[];
  readonly structuredContent?: Record<string, unknown>;
  readonly isError?: boolean;
};

/** A connected official client and the transport it speaks over. */
interface DoorSession {
  readonly client: Client;
  readonly transport: StreamableHTTPClientTransport;
}

/** One `embedding_jobs` row, in the column spellings migrations 0001 and 0003 use. */
interface JobRow {
  readonly id: string;
  readonly status: string;
  readonly attempts: number;
  readonly last_error: string | null;
  readonly next_attempt_at: string | null;
  readonly completed_at: string | null;
}

/** One `wrangler d1 execute --json` answer, as this file reads it. */
interface D1Answer {
  readonly rows: Record<string, unknown>[];
  readonly changes: number;
  readonly output: string;
}

/**
 * `wrangler.jsonc` is JSONC. The package keeps its comments on their own lines
 * and never uses block comments, so dropping `//`-prefixed lines and trailing
 * commas is enough — the `https://` inside a var value survives untouched.
 */
function readWranglerConfig(): WranglerConfig {
  const raw = readFileSync(WRANGLER_CONFIG, 'utf8');
  const stripped = raw
    .split('\n')
    .filter((line) => !line.trimStart().startsWith('//'))
    .join('\n')
    .replace(/,(\s*[}\]])/g, '$1');
  return JSON.parse(stripped) as WranglerConfig;
}

/**
 * The pinned wrangler: the package's own install when it has one, then the first
 * `node_modules/.bin/wrangler` on the way up from this package. A worktree keeps
 * its dependencies above it in the checkout, and the version that answered is the
 * one the evidence records.
 */
function findWranglerBin(): string {
  let current = PACKAGE_DIR;
  for (let depth = 0; depth < 8; depth += 1) {
    const candidate = path.join(current, 'node_modules', '.bin', 'wrangler');
    if (existsSync(candidate)) return candidate;
    const parent = path.dirname(current);
    if (parent === current) break;
    current = parent;
  }
  throw new Error(`no node_modules/.bin/wrangler found above ${PACKAGE_DIR}`);
}

const WRANGLER_BIN = findWranglerBin();

/** Runs one real command from an argv array and returns its streams, never throwing. */
function run(file: string, args: readonly string[], timeoutMs = WRANGLER_TIMEOUT_MS): RunResult {
  const result = spawnSync(file, [...args], {
    cwd: PACKAGE_DIR,
    encoding: 'utf8',
    env: { ...process.env, CI: '1', WRANGLER_SEND_METRICS: 'false' },
    timeout: timeoutMs,
  });
  return {
    status: result.status ?? -1,
    stdout: result.stdout ?? '',
    stderr: result.stderr ?? '',
  };
}

/** Runs one wrangler subcommand for the preview environment. */
function wrangler(args: readonly string[]): RunResult {
  return run(WRANGLER_BIN, [...args, '--env', PREVIEW_ENV]);
}

/** The first 36-character UUID on the line that starts with `prefix`. */
function uuidAfter(output: string, prefix: string): string | null {
  const plain = output.replace(ANSI_ESCAPE, '');
  const line = plain
    .split('\n')
    .map((candidate) => candidate.trim())
    .find((candidate) => candidate.startsWith(prefix));
  if (line === undefined) return null;
  return UUID_IN_LINE.exec(line)?.[0] ?? null;
}

/**
 * The newest version `wrangler versions list` printed.
 *
 * Wrangler does not promise an order for this table, so the newest is chosen by
 * the `Created:` stamp that follows each `Version ID:` line — the same field the
 * CLI prints and the only one that states which version came last.
 */
function newestVersionId(output: string): string | null {
  const plain = output.replace(ANSI_ESCAPE, '');
  let newest: { id: string; created: string } | null = null;
  let pending: string | null = null;
  for (const rawLine of plain.split('\n')) {
    const line = rawLine.trim();
    if (line.startsWith('Version ID:')) {
      pending = UUID_IN_LINE.exec(line)?.[0] ?? null;
      continue;
    }
    if (pending !== null && line.startsWith('Created:')) {
      const created = line.slice('Created:'.length).trim();
      if (newest === null || created > newest.created) newest = { id: pending, created };
      pending = null;
    }
  }
  return newest === null ? null : newest.id;
}

/** The version id `wrangler deployments status` says the environment runs now. */
function deployedVersionId(): { readonly id: string | null; readonly output: string } {
  const answer = wrangler(['deployments', 'status']);
  const output = `${answer.stdout}${answer.stderr}`;
  return { id: uuidAfter(output, 'Version(s):'), output };
}

/** The newest id `wrangler versions list` printed for the preview environment. */
function listedVersionId(): { readonly id: string | null; readonly output: string } {
  const answer = wrangler(['versions', 'list']);
  const output = `${answer.stdout}${answer.stderr}`;
  return { id: newestVersionId(output), output };
}

/**
 * A CLI stream with every issued key masked.
 *
 * `holo clients issue` prints the one secret a client will ever see, and this
 * file must never put it in a log, an assertion message or the evidence file — so
 * any `holo_…` token is masked before an abnormal answer is quoted.
 */
function redactSecrets(text: string): string {
  return text.replace(/holo_[A-Za-z0-9_-]+/g, 'holo_<redacted>');
}

/** The one `secret: holo_…` line `holo clients issue` prints after D1 confirmed the write. */
function issuedSecret(stdout: string): string {
  const secrets = stdout.split('\n').filter((line) => line.startsWith('secret: holo_'));
  expect(
    secrets,
    `expected exactly one secret line in: ${redactSecrets(stdout).trim()}`
  ).toHaveLength(1);
  return (secrets[0] as string).slice('secret: '.length).trim();
}

/**
 * Issues one write-scoped client on the preview stack through the real operator
 * CLI. The name carries the run marker, so a second run of this file issues its
 * own client instead of colliding with an active one.
 */
function issuePreviewClient(name: string): string {
  const issued = run(path.join(REPO_ROOT, 'bin', 'holo'), [
    'clients',
    'issue',
    name,
    '--scopes',
    'archive:read,archive:write',
    '--env',
    PREVIEW_ENV,
  ]);
  expect(
    issued.status,
    `holo clients issue ${name} --env ${PREVIEW_ENV} exited ${issued.status}\n${redactSecrets(
      `${issued.stdout}${issued.stderr}`
    )}`
  ).toBe(0);
  return issuedSecret(issued.stdout);
}

/** Connects the official MCP client to `url` over Streamable HTTP with `key`. */
async function connect(url: string, key: string): Promise<DoorSession> {
  const transport = new StreamableHTTPClientTransport(new URL(url), {
    requestInit: { headers: { authorization: `Bearer ${key}` } },
  });
  const client = new Client({ name: 'tool-007-reference-flow', version: '0.0.0' });
  await client.connect(transport);
  return { client, transport };
}

/** Reads a `callTool` return as its answer shape. */
function answerOf(result: unknown): ToolAnswer {
  return result as ToolAnswer;
}

/** The `structuredContent` an object-shaped tool result carries, or a named failure. */
function structuredContentOf(result: unknown): Record<string, unknown> {
  const value = answerOf(result).structuredContent;
  expect(value, 'the result carries structuredContent').toBeDefined();
  if (value === undefined) throw new Error('unreachable: structuredContent was undefined');
  return value;
}

/** The text of one tool result's text items, concatenated. */
function textOf(result: unknown): string {
  return (answerOf(result).content ?? [])
    .map((item) => (item.type === 'text' ? (item.text ?? '') : ''))
    .join('');
}

/** One captured pre-split tool as `tests/harness/pre-split/tools.json` records it. */
type CapturedTool = {
  readonly name: string;
  readonly inputSchema: Record<string, unknown>;
  readonly outputSchema: Record<string, unknown> | null;
};

/** The committed capture, read once. It is the oracle UC-RETR-02 is measured against. */
const CAPTURE: readonly CapturedTool[] = JSON.parse(
  readFileSync(CAPTURE_FILE, 'utf8')
) as readonly CapturedTool[];

/** One captured tool by name. */
function capturedTool(name: string): CapturedTool {
  const found = CAPTURE.find((tool) => tool.name === name);
  if (found === undefined) throw new Error(`the pre-split capture holds no ${name}`);
  return found;
}

/** One JSON Schema node's `properties`, or an empty record. */
function propertiesOf(schema: Record<string, unknown> | undefined): Record<string, unknown> {
  const properties = schema?.properties;
  return typeof properties === 'object' && properties !== null
    ? (properties as Record<string, unknown>)
    : {};
}

/**
 * One JSON Schema node's `required`, sorted.
 *
 * A sorted comparison is what both surviving-shape sites in this repo use for
 * this field, so a member's order can never turn into a failure and a member's
 * presence still can.
 */
function requiredOf(schema: Record<string, unknown> | undefined): string[] {
  const required = schema?.required;
  return Array.isArray(required) ? required.map(String).sort() : [];
}

/**
 * One JSON Schema node with the two spellings of a nullable type made equal.
 *
 * The capture was written by the device's `zod-to-json-schema`, which spells "a
 * string or null" as `anyOf: [{type: 'string'}, {type: 'null'}]`; the door lists
 * the same type through the SDK's zod v4 conversion, which spells it
 * `type: ['string', 'null']`. Both accept exactly the same values, so only THAT
 * spelling is canonicalised — every other key, type and `required` array is
 * compared as it arrives, and a property that stops accepting null still fails.
 */
function canonicalSchema(node: unknown): unknown {
  if (Array.isArray(node)) return node.map((entry) => canonicalSchema(entry));
  if (node === null || typeof node !== 'object') return node;
  const source = node as Record<string, unknown>;
  const anyOf = source.anyOf;
  const isNullableSpelling =
    Array.isArray(anyOf) &&
    anyOf.length > 1 &&
    anyOf.every(
      (entry) =>
        entry !== null &&
        typeof entry === 'object' &&
        Object.keys(entry as Record<string, unknown>).length === 1 &&
        typeof (entry as Record<string, unknown>).type === 'string'
    );
  const out: Record<string, unknown> = {};
  for (const key of Object.keys(source).sort()) {
    if (key === 'anyOf' && isNullableSpelling) continue;
    out[key] = canonicalSchema(source[key]);
  }
  if (isNullableSpelling) {
    out.type = (anyOf as { type: string }[]).map((entry) => entry.type).sort();
  }
  return out;
}

/** The JSON type name of one value, spelled the way a JSON Schema `type` is. */
function typeNameOf(value: unknown): string {
  if (value === null) return 'null';
  if (Array.isArray(value)) return 'array';
  if (typeof value === 'number') return Number.isInteger(value) ? 'integer' : 'number';
  return typeof value;
}

/** The type names one schema node accepts, with `number` also accepting integers. */
function declaredTypes(schema: Record<string, unknown>): string[] {
  const direct = schema.type;
  const names = Array.isArray(direct)
    ? direct.map(String)
    : typeof direct === 'string'
      ? [direct]
      : [];
  const anyOf = schema.anyOf;
  const branches = Array.isArray(anyOf)
    ? anyOf.flatMap((entry) =>
        entry !== null &&
        typeof entry === 'object' &&
        typeof (entry as Record<string, unknown>).type === 'string'
          ? [String((entry as Record<string, unknown>).type)]
          : []
      )
    : [];
  return [...names, ...branches]
    .map((entry) => entry.toLowerCase())
    .flatMap((entry) => (entry === 'number' ? ['number', 'integer'] : [entry]));
}

/**
 * Asserts one real answer carries every pre-split property with the capture's
 * type, and adds nothing beyond the documented additions.
 *
 * This is the check the promise needs and the listed schema alone cannot give: a
 * tool can advertise the capture's shape and still answer a reshaped row.
 */
function assertAnswerShape(
  label: string,
  value: Record<string, unknown>,
  captured: Record<string, unknown>,
  added: readonly string[]
): void {
  const want = propertiesOf(captured);
  const required = (captured.required as readonly string[] | undefined) ?? [];
  for (const key of required) {
    expect(value[key], `${label} carries the required pre-split property ${key}`).toBeDefined();
  }
  for (const key of Object.keys(value)) {
    if (added.includes(key)) continue;
    expect(
      want[key],
      `${label} adds no property outside the pre-split schema (${key})`
    ).toBeDefined();
  }
  for (const [key, schema] of Object.entries(want)) {
    if (!(key in value) || value[key] === null) continue;
    const declared = declaredTypes(schema as Record<string, unknown>);
    expect(
      declared,
      `${label}.${key} is one of the capture's types ${JSON.stringify(declared)}, not ${typeNameOf(
        value[key]
      )}`
    ).toContain(typeNameOf(value[key]));
  }
}

/** Asserts every row of one listing answer carries the capture's row shape. */
function assertRowShape(
  label: string,
  rows: readonly Record<string, unknown>[],
  listedOutputSchema: Record<string, unknown> | null
): void {
  if (listedOutputSchema === null) return;
  const itemSchema = (listedOutputSchema.properties as Record<string, unknown> | undefined)
    ?.results as Record<string, unknown> | undefined;
  const rowSchema = itemSchema?.items as Record<string, unknown> | undefined;
  if (rowSchema === undefined) return;
  rows.forEach((row, index) => assertAnswerShape(`${label}.results[${index}]`, row, rowSchema, []));
}

/** One listed `tools/list` entry, as this file reads it. */
type ListedTool = {
  readonly name: string;
  readonly description?: string;
  readonly inputSchema?: Record<string, unknown>;
  readonly outputSchema?: Record<string, unknown>;
};

/** One listed entry by name, or a named failure. */
function listedTool(tools: readonly ListedTool[], name: string): ListedTool {
  const found = tools.find((tool) => tool.name === name);
  if (found === undefined) throw new Error(`tools/list does not name ${name}`);
  return found;
}

/**
 * Asserts that one listed schema is the capture's, plus only the documented
 * additions.
 *
 * A lost property, a retyped property, a new required entry or an undocumented
 * extra property all fail here, which is what makes a silent reshape of a
 * surviving tool impossible to ship: the deployed list is what an agent reads
 * before it calls.
 *
 * `addedRequired` is the `required` counterpart of `added`: the expected list is
 * the capture's own `required` plus exactly that documented member, deduplicated
 * and sorted, and the listed list must equal it. That shape is deliberate and is
 * not a blanket — an undocumented second member fails, a member the capture
 * requires that the listing dropped fails, and a repeated member fails. The
 * output side passes none, because the split adds no required answer key.
 */
function assertListedShape(
  name: string,
  side: 'inputSchema' | 'outputSchema',
  listed: Record<string, unknown> | undefined,
  captured: Record<string, unknown> | null,
  added: readonly string[],
  addedRequired: readonly string[] = []
): void {
  if (captured === null) {
    expect(listed, `${name} lists no ${side}, exactly as the capture records`).toBeUndefined();
    return;
  }
  expect(listed, `${name} lists a ${side}, as the capture records`).toBeDefined();
  const want = propertiesOf(captured);
  const got = propertiesOf(listed);
  expect(
    Object.keys(got).sort(),
    `${name} ${side} properties are the capture's plus ${JSON.stringify(added)}`
  ).toEqual([...Object.keys(want), ...added].sort());
  for (const property of Object.keys(want)) {
    expect(
      canonicalSchema(got[property]),
      `${name} ${side}.${property} deep-equals the capture`
    ).toEqual(canonicalSchema(want[property]));
  }
  expect(
    requiredOf(listed),
    `${name} ${side}.required is the capture's plus the documented ${JSON.stringify(addedRequired)}`
  ).toEqual([...new Set([...requiredOf(captured), ...addedRequired])].sort());
}

/**
 * One JSON-RPC POST to the door, so a refusal is read as the exact HTTP answer
 * instead of what a client library chose to surface.
 */
async function postJson(
  url: string,
  key: string | null,
  body: unknown
): Promise<{ status: number; text: string; parsed: unknown }> {
  const headers: Record<string, string> = {
    'content-type': 'application/json',
    accept: 'application/json, text/event-stream',
  };
  if (key !== null && key !== '') headers.authorization = `Bearer ${key}`;
  const answer = await fetch(url, { method: 'POST', headers, body: JSON.stringify(body) });
  const text = await answer.text();
  let parsed: unknown = text;
  try {
    parsed = JSON.parse(text) as unknown;
  } catch {
    // Not JSON: the raw text is what the door actually sent.
  }
  return { status: answer.status, text, parsed };
}

/** The refusal code an HTTP answer carries, whether it is a body or a JSON-RPC error. */
function refusalCodeOf(parsed: unknown): unknown {
  if (parsed === null || typeof parsed !== 'object') return undefined;
  const body = parsed as { code?: unknown; error?: { data?: { code?: unknown } } };
  return body.code ?? body.error?.data?.code;
}

/**
 * The JSON-RPC envelope of one door answer, framed however the door framed it.
 *
 * A request whose `Accept` names `text/event-stream` is answered as one
 * `data:` line, so the envelope is read out of the door's own frame instead of
 * being re-encoded here. A JSON body is read as it arrived.
 */
function jsonRpcPayloadOf(text: string): Record<string, unknown> {
  const framed = text
    .split('\n')
    .filter((line) => line.startsWith('data:'))
    .map((line) => line.slice('data:'.length).trim())
    .join('');
  const parsed = JSON.parse(framed === '' ? text : framed) as unknown;
  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error(`the door answered no JSON-RPC envelope: ${text.slice(0, 400)}`);
  }
  return parsed as Record<string, unknown>;
}

/** One raw `tools/call` result, as the door put it on the wire. */
type RawToolResult = {
  readonly isError?: unknown;
  readonly content?: readonly { readonly type?: string; readonly text?: string }[];
  readonly structuredContent?: unknown;
};

/** The `result` of one raw JSON-RPC answer, when it carried one. */
function rawToolResultOf(payload: Record<string, unknown>): RawToolResult | undefined {
  const result = payload.result;
  return result !== null && typeof result === 'object' ? (result as RawToolResult) : undefined;
}

/** The concatenated text of one raw tool answer's text items. */
function rawTextOf(result: RawToolResult | undefined): string {
  return (result?.content ?? [])
    .map((item) => (item.type === 'text' ? (item.text ?? '') : ''))
    .join('');
}

/**
 * The argument a pre-split `search_vector` caller sends: a vector of the live
 * space's own length and no space id. The space is checked before the length, so
 * the answer must be the named space refusal and never the dimension one.
 */
function legacyVector(): number[] {
  return Array.from({ length: LIVE_SPACE_DIMENSIONS }, (_unused, index) => (index % 7) / 7);
}

const delay = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

/** A synchronous pause, for the retry between two spawned CLI calls. */
function sleepSync(ms: number): void {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

/** Polls `read` until `done` holds or `ceilingMs` runs out, and returns the last read. */
async function poll<T>(read: () => T, done: (value: T) => boolean, ceilingMs: number): Promise<T> {
  const deadline = Date.now() + ceilingMs;
  let value = read();
  while (!done(value) && Date.now() < deadline) {
    await delay(POLL_INTERVAL_MS);
    value = read();
  }
  return value;
}

/**
 * Parses one `wrangler d1 execute … --json` answer, which is
 * `[{ results, success, meta }]`. Wrangler writes its decorative lines to stderr,
 * but a version that mixed them into stdout is handled by narrowing to the
 * outermost bracket pair instead of inventing a value.
 */
function parseD1(stdout: string, sql: string): D1Answer {
  const parsed = ((): Array<Record<string, unknown>> => {
    try {
      const value = JSON.parse(stdout) as unknown;
      if (Array.isArray(value)) return value as Array<Record<string, unknown>>;
    } catch {
      // Fall through to the bracketed slice below.
    }
    const start = stdout.indexOf('[');
    const end = stdout.lastIndexOf(']');
    if (start !== -1 && end > start) {
      try {
        const value = JSON.parse(stdout.slice(start, end + 1)) as unknown;
        if (Array.isArray(value)) return value as Array<Record<string, unknown>>;
      } catch {
        // Fall through to the thrown error.
      }
    }
    throw new Error(`wrangler d1 execute printed no JSON answer for ${sql}\n${stdout}`);
  })();

  const first = parsed[0];
  if (first === undefined) {
    throw new Error(`wrangler d1 execute printed no answer for ${sql}\n${stdout}`);
  }
  if (first.success === false) {
    throw new Error(`wrangler d1 execute reported a failure for ${sql}: ${stdout}`);
  }
  const results = Array.isArray(first.results) ? first.results : [];
  const meta = first.meta;
  const changes =
    typeof meta === 'object' &&
    meta !== null &&
    typeof (meta as { changes?: unknown }).changes === 'number'
      ? ((meta as { changes: number }).changes as number)
      : 0;
  return { rows: results as Record<string, unknown>[], changes, output: stdout };
}

/**
 * Runs one statement against the deployed preview D1 through the real pinned
 * CLI, in the exact shape the task pins:
 * `wrangler d1 execute holocron-archive-preview --remote --env preview --json`.
 *
 * A Cloudflare API auth refusal (`7403`, "the given account is not valid or is
 * not authorized") was observed once on this account between two answers a
 * second apart, so a statement the API refused is sent again, at most
 * `D1_ATTEMPTS` times. Nothing is read from a refused answer and the CLI's own
 * words are what a final failure carries; the UPDATE is idempotent, so a repeat
 * writes the same values.
 */
function executePreviewD1(sql: string): D1Answer {
  let lastStatus = -1;
  let lastOutput = '';
  for (let attempt = 1; attempt <= D1_ATTEMPTS; attempt += 1) {
    const answer = run(WRANGLER_BIN, [
      'd1',
      'execute',
      PREVIEW_DATABASE,
      '--remote',
      '--env',
      PREVIEW_ENV,
      '--json',
      '--command',
      sql,
    ]);
    if (answer.status === 0) return parseD1(answer.stdout, sql);
    lastStatus = answer.status;
    lastOutput = `${answer.stdout}${answer.stderr}`;
    if (attempt < D1_ATTEMPTS) sleepSync(D1_RETRY_MS);
  }
  expect(lastStatus, `wrangler d1 execute --command ${JSON.stringify(sql)}\n${lastOutput}`).toBe(0);
  throw new Error(`wrangler d1 execute kept failing for ${sql}`);
}

/** The newest `embedding_jobs` row of one document, or null when the door wrote none. */
function jobRowOf(documentId: string): JobRow | null {
  const answer = executePreviewD1(
    `SELECT id, status, attempts, last_error, next_attempt_at, completed_at
       FROM embedding_jobs
      WHERE documentId = '${documentId}'
      ORDER BY createdAt DESC, id DESC
      LIMIT 1`
  );
  const row = answer.rows[0];
  if (row === undefined) return null;
  return {
    id: String(row.id ?? ''),
    status: String(row.status ?? ''),
    attempts: Number(row.attempts ?? 0),
    last_error: typeof row.last_error === 'string' ? row.last_error : null,
    next_attempt_at: typeof row.next_attempt_at === 'string' ? row.next_attempt_at : null,
    completed_at: typeof row.completed_at === 'string' ? row.completed_at : null,
  };
}

/**
 * Sets exactly that one job row back to `pending` with the attempt fields
 * cleared, so only a fresh run can finish it again. The `changes` count is
 * asserted so this cannot quietly touch a second row.
 */
function resetJobRow(jobId: string): D1Answer {
  const answer = executePreviewD1(
    `UPDATE embedding_jobs
        SET status = 'pending',
            attempts = 0,
            last_error = NULL,
            next_attempt_at = NULL,
            completed_at = NULL
      WHERE id = '${jobId}'`
  );
  expect(answer.changes, `the reset changed exactly one row of ${jobId}`).toBe(1);
  return answer;
}

/** Every `currentVersionId` value in a parsed evidence document, in document order. */
function versionIdsIn(value: unknown, found: unknown[] = []): unknown[] {
  if (Array.isArray(value)) {
    for (const entry of value) versionIdsIn(entry, found);
    return found;
  }
  if (value !== null && typeof value === 'object') {
    for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
      if (key === 'currentVersionId') found.push(entry);
      else versionIdsIn(entry, found);
    }
  }
  return found;
}

/** The evidence file as it stands, so the two cases merge instead of overwriting. */
function readEvidence(): Record<string, unknown> {
  try {
    const parsed = JSON.parse(readFileSync(EVIDENCE_FILE, 'utf8')) as unknown;
    if (parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
  } catch {
    // No evidence yet, or it is not ours to merge: start from an empty document.
  }
  return {};
}

/** The `preview` block already in the evidence file, so a rewrite keeps its keys. */
function previewEvidence(): Record<string, unknown> {
  const value = readEvidence().preview;
  if (value !== null && typeof value === 'object' && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  return {};
}

/** Writes the evidence file: the existing keys, then this case's patch. */
function writeEvidence(patch: Record<string, unknown>): void {
  mkdirSync(EVIDENCE_DIR, { recursive: true });
  const merged = { ...readEvidence(), ...patch, updatedAt: new Date().toISOString() };
  writeFileSync(EVIDENCE_FILE, `${JSON.stringify(merged, null, 2)}\n`, 'utf8');
}

/**
 * The build gate's own observation, for the evidence file.
 *
 * The run's readiness is part of what it proves: this records that the flow's
 * answers came from a build whose listing the edge had served twice, spaced
 * apart, after the window in which it may still have been answering from the
 * build this run replaced.
 */
function buildGateEvidence(ready: BuildGate): Record<string, unknown> {
  return {
    gate: 'the listing only this build serves, answered twice and spaced apart after the edge settle window',
    accepted: ready.confirmations === 2,
    confirmations: ready.confirmations,
    attempts: ready.attempts,
    acceptedMsAfterDeploy: ready.acceptedMsAfterDeploy,
    listingSignature: ready.signature,
    requiredEdgeSettleMs: EDGE_SETTLE_MS,
    confirmationGapMs: BUILD_CONFIRMATION_GAP_MS,
    listedSearchVectorRequired: [...LISTED_SEARCH_VECTOR_REQUIRED].sort(),
    refusedLast: ready.lastRefusal,
  };
}

/** One line of the run's own log, so a reader can check the flow without a key. */
function observe(line: string): void {
  process.stdout.write(`${line}\n`);
}

/**
 * The listing's own signature: one hash of what the door said it serves.
 *
 * Two answers with the same signature are two answers from a build that lists the
 * same surface; the gate requires that agreement across a gap so a listing caught
 * mid-flip cannot stand for the build the run deployed.
 */
function listingSignature(tools: readonly ListedTool[]): string {
  const ordered = [...tools]
    .map((tool) => ({
      name: tool.name,
      description: tool.description ?? '',
      inputSchema: canonicalSchema(tool.inputSchema ?? {}),
    }))
    .sort((left, right) => left.name.localeCompare(right.name));
  return createHash('sha256').update(JSON.stringify(ordered)).digest('hex');
}

/**
 * Why one `tools/list` answer is NOT the build this run deployed, or `null` when
 * the answer can only have come from it.
 *
 * The rule is the build, not the catalog count: the build deployed before this
 * run already answers 50 names, so a count-only gate passes on a door that never
 * picked the deploy up and the flow then asserts against the wrong build. The
 * facts here are the ones this tree's catalog alone produces — the full name
 * count, the six names the flow calls, `delete_document` still unlisted, and
 * `search_vector`'s listed `inputSchema.required` naming both `embedding` and
 * `embeddingSpaceId`, which is the only listing difference this build makes.
 */
function notThisBuildReason(tools: readonly ListedTool[], names: readonly string[]): string | null {
  if (names.length !== SERVED_TOOL_COUNT) {
    return `it listed ${names.length} names, not the ${SERVED_TOOL_COUNT} this build lists`;
  }
  if (names.includes('delete_document')) {
    return 'it lists delete_document, which this build keeps unlisted';
  }
  for (const name of REQUIRED_TOOL_NAMES) {
    if (!names.includes(name)) return `it does not list ${name}`;
  }
  const vector = tools.find((tool) => tool.name === 'search_vector');
  if (vector === undefined) return 'it does not list search_vector';
  const listedRequired = requiredOf(vector.inputSchema);
  const wantRequired = [...LISTED_SEARCH_VECTOR_REQUIRED].sort();
  if (JSON.stringify(listedRequired) !== JSON.stringify(wantRequired)) {
    return `it lists search_vector.inputSchema.required as ${JSON.stringify(
      listedRequired
    )}, not the ${JSON.stringify(wantRequired)} this build lists`;
  }
  return null;
}

/** One accepted-but-unconfirmed answer from the build the gate is waiting on. */
type PendingAnswer = {
  /** The listing signature that answer carried. */
  readonly signature: string;
  /** When the answer arrived, so the confirmation gap is measured, not assumed. */
  readonly at: number;
};

/** What the build gate observed: the listing it accepted and how it settled on it. */
type BuildGate = {
  /** The connected session whose answer was accepted, or `null` when none was. */
  readonly session: DoorSession | null;
  readonly names: string[];
  readonly tools: readonly ListedTool[];
  readonly attempts: number;
  /** How many agreeing answers the accepted build gave: `2` when the gate passed. */
  readonly confirmations: number;
  /** How long after the deploy the accepted answer arrived, or `null`. */
  readonly acceptedMsAfterDeploy: number | null;
  /** The accepted listing's signature, or `null`. */
  readonly signature: string | null;
  /** Why the last answer was refused, so a failed gate says what it saw. */
  readonly lastRefusal: string;
};

/**
 * Waits until the deployed door answers with the build this run deployed, and
 * leaves the accepted session open for the flow.
 *
 * Three things must all hold before any flow answer is read, and none of them is
 * the bare catalog count:
 *
 * 1. The listing is the one only this build serves (`notThisBuildReason`):
 *    `search_vector` advertising both `embedding` and `embeddingSpaceId` is the
 *    listing difference this task makes, so a door still serving the pre-split
 *    build, or any build without that listing, is refused.
 * 2. The answer arrives no earlier than `EDGE_SETTLE_MS` after the deploy
 *    returned. A deploy is acknowledged by the control plane before the edge
 *    serves it, so an answer inside that window may still come from the build
 *    this run replaced — accepting it is exactly the hole this gate closes.
 * 3. A second, spaced answer carries the same listing signature, so the edge is
 *    not still moving underneath the flow the run is about to drive.
 *
 * Every attempt is a real `/mcp` request to the deployed door; nothing here reads
 * the control plane, which is what makes the gate an observation of the serving
 * edge rather than a report about it.
 */
async function waitForDeployedBuild(
  url: string,
  key: string,
  deployedAt: number,
  ceilingMs: number
): Promise<BuildGate> {
  const deadline = deployedAt + ceilingMs;
  let names: string[] = [];
  let tools: readonly ListedTool[] = [];
  let attempts = 0;
  let lastRefusal = 'the door has not answered yet';
  let first: PendingAnswer | null = null;
  for (;;) {
    attempts += 1;
    let session: DoorSession | null = null;
    try {
      session = await connect(url, key);
      const listed = await session.client.listTools();
      const answeredTools = listed.tools as readonly ListedTool[];
      const answeredNames = answeredTools.map((tool) => tool.name);
      names = answeredNames;
      tools = answeredTools;
      const refusal = notThisBuildReason(answeredTools, answeredNames);
      const age = Date.now() - deployedAt;
      if (refusal !== null) {
        first = null;
        lastRefusal = refusal;
      } else if (age < EDGE_SETTLE_MS) {
        first = null;
        lastRefusal = `this build answered ${age}ms after the deploy, inside the ${EDGE_SETTLE_MS}ms the edge gets to start serving it`;
      } else {
        const signature = listingSignature(answeredTools);
        if (first === null) {
          first = { signature, at: Date.now() };
          lastRefusal = `this build answered once, ${age}ms after the deploy; a second answer is read before the flow starts`;
        } else if (Date.now() - first.at < BUILD_CONFIRMATION_GAP_MS) {
          lastRefusal = `the second answer came ${Date.now() - first.at}ms after the first, inside the ${BUILD_CONFIRMATION_GAP_MS}ms the gate waits`;
        } else if (first.signature !== signature) {
          first = { signature, at: Date.now() };
          lastRefusal = 'the listing changed between two answers, so the edge is still moving';
        } else {
          return {
            session,
            names,
            tools,
            attempts,
            confirmations: 2,
            acceptedMsAfterDeploy: age,
            signature,
            lastRefusal: '',
          };
        }
      }
    } catch (error) {
      first = null;
      names = [];
      tools = [];
      lastRefusal = `tools/list answered nothing: ${String(error)}`;
    }
    if (session !== null) await session.client.close().catch(() => undefined);
    if (Date.now() >= deadline) {
      return {
        session: null,
        names,
        tools,
        attempts,
        confirmations: first === null ? 0 : 1,
        acceptedMsAfterDeploy: null,
        signature: null,
        lastRefusal,
      };
    }
    await delay(BUILD_PROBE_INTERVAL_MS);
  }
}

/** The deploy: `wrangler deploy --env preview`, and nothing else. Preview only. */
function deployPreview(): RunResult {
  return run(WRANGLER_BIN, ['deploy', '--env', PREVIEW_ENV], DEPLOY_TIMEOUT_MS);
}

describe('TOOL-007 — the full catalog on the deployed preview door', () => {
  it(
    'TOOL-007-REFERENCE-FLOW the deployed preview door lists 50 names and passes reference flow 2, retired name included, after the version to roll back to was recorded',
    async () => {
      const config = readWranglerConfig();
      const previewBlock = config.env?.[PREVIEW_ENV];
      const doorUrl = previewBlock?.vars?.DOOR_URL;
      expect(typeof doorUrl, 'env.preview.vars.DOOR_URL names the preview door').toBe('string');
      expect(previewBlock?.name, 'env.preview.name names the preview Worker').toBe(
        PREVIEW_DATABASE
      );
      const door = new URL(doorUrl as string);
      expect(door.pathname, 'the preview door serves /mcp').toBe('/mcp');

      const runTag = randomUUID().replaceAll('-', '').slice(0, 10);
      const marker = `zq${runTag}`;
      const clientName = `tool007-${runTag}`;

      // ── TC-6 — the rollback target, read from the real CLI BEFORE the deploy.
      const listedBefore = listedVersionId();
      const deployedBefore = deployedVersionId();
      expect(
        listedBefore.id,
        `wrangler versions list --env preview names a newest version:\n${listedBefore.output}`
      ).not.toBeNull();
      expect(
        deployedBefore.id,
        `wrangler deployments status --env preview names the deployed version:\n${deployedBefore.output}`
      ).not.toBeNull();
      const rollbackTarget = listedBefore.id as string;
      expect(UUID.test(rollbackTarget), `the recorded version is a UUID: ${rollbackTarget}`).toBe(
        true
      );
      expect(
        deployedBefore.id,
        `the version versions list names newest is the one the environment runs (deployments status says ${String(
          deployedBefore.id
        )})`
      ).toBe(rollbackTarget);

      writeEvidence({
        task: 'TOOL-007',
        capturedAt: new Date().toISOString(),
        marker,
        wranglerVersion: run(WRANGLER_BIN, ['--version']).stdout.trim(),
        preview: {
          workerName: previewBlock?.name,
          doorUrl: door.toString(),
          clientName,
          // The constraint's own command: the Current Version ID comes from
          // `wrangler versions list --env preview`, and `deployments status`
          // corroborates that this is the version the environment runs.
          currentVersionId: rollbackTarget,
          deploymentsStatusVersionId: deployedBefore.id,
        },
      });

      // ── the deploy, then the version the environment runs after it.
      const deploy = deployPreview();
      const deployFinishedAt = Date.now();
      const deployOutput = `${deploy.stdout}${deploy.stderr}`;
      expect(
        deploy.status,
        `wrangler deploy --env preview exited ${deploy.status}\n${deployOutput}`
      ).toBe(0);
      const deployedAfter = deployedVersionId();
      expect(
        deployedAfter.id,
        `the deployed preview door names a version after the deploy:\n${deployedAfter.output}`
      ).not.toBeNull();
      const deployedVersion = deployedAfter.id as string;
      expect(UUID.test(deployedVersion), `the deployed version is a UUID: ${deployedVersion}`).toBe(
        true
      );
      observe(
        `TOOL-007-REFERENCE-FLOW deploy exit=${deploy.status} rollback=${rollbackTarget} deployed=${deployedVersion}`
      );

      // ── the run-scoped client, issued by the real operator CLI.
      const key = issuePreviewClient(clientName);

      // ── the door, once the EDGE serves the build this run deployed.
      //
      // The gate is the build, not the catalog count: the build deployed before
      // this run already answers 50 names, so a count-only gate passes on a door
      // that never picked the deploy up and every assertion below would then be
      // read off the build this run replaced.
      const ready = await waitForDeployedBuild(
        door.toString(),
        key,
        deployFinishedAt,
        PROPAGATION_CEILING_MS
      );
      expect(
        ready.confirmations,
        `the edge serves the build this run deployed, not the one it replaced: ${ready.lastRefusal} (attempts ${ready.attempts}, ${
          ready.acceptedMsAfterDeploy === null
            ? 'no accepted answer'
            : `${ready.acceptedMsAfterDeploy}ms after the deploy`
        })`
      ).toBe(2);
      expect(
        ready.names.length,
        `the deployed door lists ${SERVED_TOOL_COUNT} tools; it listed ${ready.names.length} on attempt ${ready.attempts}`
      ).toBe(SERVED_TOOL_COUNT);
      const session = ready.session;
      if (session === null) {
        throw new Error(
          `unreachable: tools/list answered ${ready.names.length} names without a session`
        );
      }
      const names = [...ready.names].sort();
      try {
        // TC-1 — the full catalog, each name once, and the six this flow needs.
        expect(new Set(names).size, 'no name is listed twice').toBe(names.length);
        for (const name of REQUIRED_TOOL_NAMES) {
          expect(names, `tools/list names ${name}`).toContain(name);
        }
        expect(names, 'delete_document stays unlisted').not.toContain('delete_document');
        observe(`TOOL-007-REFERENCE-FLOW tools/list count=${names.length}`);

        // ── UC-RETR-02 surviving shape — every pre-split name this door still
        // runs is listed with the capture's own input and output schema, plus
        // only the documented additions. A silent rename or reshape of a
        // surviving tool fails here, on the deployed list an agent reads first.
        for (const name of SURVIVING_NAMES) {
          const entry = listedTool(ready.tools, name);
          const captured = structuredClone(capturedTool(name));
          // Add only the two optional nested properties. The full parent comparisons
          // below still check required, additionalProperties and every sibling.
          if (name === 'list_documents') {
            const filters = propertiesOf(captured.inputSchema).filters as Record<string, unknown>;
            const facets = propertiesOf(captured.outputSchema ?? undefined).facets as Record<
              string,
              unknown
            >;
            propertiesOf(filters).writer = { type: 'string', minLength: 1 };
            propertiesOf(facets).writer = { type: 'array', items: { type: 'string' } };
          }
          assertListedShape(
            name,
            'inputSchema',
            entry.inputSchema,
            captured.inputSchema,
            ADDED_INPUT_PROPERTIES[name] ?? [],
            ADDED_REQUIRED_INPUTS[name] ?? []
          );
          assertListedShape(
            name,
            'outputSchema',
            entry.outputSchema,
            captured.outputSchema,
            ADDED_OUTPUT_PROPERTIES[name] ?? []
          );
        }
        observe(
          `TOOL-007-REFERENCE-FLOW surviving tools match the pre-split capture: ${JSON.stringify([
            ...SURVIVING_NAMES,
          ])}`
        );

        // initialize — the door announces the archive Worker and negotiates a version.
        const serverVersion = session.client.getServerVersion();
        const negotiated = session.transport.protocolVersion ?? '';
        expect(serverVersion?.name, 'initialize answers serverInfo.name').toBe(
          config.name ?? 'holocron-archive'
        );
        expect(negotiated.length, 'initialize negotiates a protocolVersion').toBeGreaterThan(0);

        // ── TC-2 — a real save, then a real meaning+keyword search for its marker.
        const saved = await session.client.callTool({
          name: 'store_document',
          arguments: {
            title: `TOOL-007 reference flow ${marker}`,
            content: `A document the deployed preview door saved for ${marker}.`,
          },
        });
        expect(
          answerOf(saved).isError,
          `the deployed door saves the document: ${textOf(saved)}`
        ).toBeUndefined();
        const savedId = String(structuredContentOf(saved).documentId ?? '');
        expect(savedId.length, 'store_document answers a documentId').toBeGreaterThan(0);
        assertAnswerShape(
          'store_document',
          structuredContentOf(saved),
          capturedTool('store_document').outputSchema ?? {},
          ADDED_OUTPUT_PROPERTIES.store_document ?? []
        );

        const found = await session.client.callTool({
          name: 'hybrid_search',
          arguments: { query: marker },
        });
        expect(
          answerOf(found).isError,
          `hybrid_search answers on the deployed door: ${textOf(found)}`
        ).toBeUndefined();
        const foundAnswer = structuredContentOf(found);
        const hitRows = Array.isArray(foundAnswer.results)
          ? (foundAnswer.results as Array<Record<string, unknown>>)
          : [];
        expect(
          hitRows.length,
          `hybrid_search finds the saved marker ${marker}: ${JSON.stringify(foundAnswer)}`
        ).toBeGreaterThan(0);
        const carrying = hitRows.filter((row) => String(row.content ?? '').includes(marker));
        expect(
          carrying.length,
          `a hybrid_search row's content holds ${marker}: ${JSON.stringify(hitRows)}`
        ).toBeGreaterThan(0);
        // The answer, not only the listed schema: every pre-split key with its
        // pre-split type, no undocumented addition, on both scopes.
        const hybridCapture = capturedTool('hybrid_search').outputSchema ?? {};
        assertAnswerShape('hybrid_search', foundAnswer, hybridCapture, []);
        assertRowShape('hybrid_search', hitRows, capturedTool('hybrid_search').outputSchema);

        // ── UC-RETR-02 surviving shape — `get_document` is the one surviving tool
        // that lists no output schema, so its pre-split answer is the committed
        // sample. A read, so it adds no state: it proves the tool still answers
        // under its old name with every field the device answered.
        const document = await session.client.callTool({
          name: 'get_document',
          arguments: { documentId: savedId },
        });
        expect(
          answerOf(document).isError,
          `get_document answers the saved document: ${textOf(document)}`
        ).toBeUndefined();
        const documentAnswer = structuredContentOf(document);
        const preSplitSample = JSON.parse(readFileSync(GET_DOCUMENT_SAMPLE, 'utf8')) as {
          readonly content?: readonly { readonly text?: string }[];
        };
        const preSplitDocument = JSON.parse(
          (preSplitSample.content ?? []).map((item) => item.text ?? 'null').join('') || 'null'
        ) as Record<string, unknown>;
        expect(
          Object.keys(preSplitDocument).length,
          'the committed get_document sample carries the pre-split answer'
        ).toBeGreaterThan(0);
        expect(
          Object.keys(preSplitDocument).filter((key) => !(key in documentAnswer)),
          'get_document answers every pre-split property the sample records'
        ).toEqual([]);

        // ── TC-3 — a document-scope filter no document satisfies, with facets.
        const filtered = await session.client.callTool({
          name: 'hybrid_search',
          arguments: {
            query: marker,
            scope: 'documents',
            filters: { category: ABSENT_CATEGORY },
          },
        });
        expect(
          answerOf(filtered).isError,
          `the filtered query answers rather than refusing: ${textOf(filtered)}`
        ).toBeUndefined();
        const filteredAnswer = structuredContentOf(filtered);
        expect(
          filteredAnswer.totalResults,
          `a query for the category no document carries answers 0: ${JSON.stringify(filteredAnswer)}`
        ).toBe(0);
        const facets = filteredAnswer.facets;
        expect(
          facets,
          `the filtered answer still carries facets: ${JSON.stringify(filteredAnswer)}`
        ).toBeDefined();
        expect(
          Array.isArray((facets as Record<string, unknown>).category),
          'facets carry the category vocabulary'
        ).toBe(true);
        assertAnswerShape('hybrid_search.documents', filteredAnswer, hybridCapture, []);
        assertRowShape(
          'hybrid_search.documents',
          Array.isArray(filteredAnswer.results)
            ? (filteredAnswer.results as Array<Record<string, unknown>>)
            : [],
          capturedTool('hybrid_search').outputSchema
        );

        // ── TC-4 — the retired leg DOOR-018 left for this sprint.
        const retired = await session.client.callTool({
          name: 'add_subscription',
          arguments: {},
        });
        expect(
          answerOf(retired).isError,
          `add_subscription is answered as retired, not as a value: ${textOf(retired)}`
        ).toBe(true);
        const retiredEnvelope = JSON.parse(textOf(retired)) as { code?: unknown };
        expect(
          retiredEnvelope.code,
          `add_subscription answers ${TOOL_RETIRED}: ${textOf(retired)}`
        ).toBe(TOOL_RETIRED);
        expect(textOf(retired), 'a retired answer never says "not found"').not.toContain(
          'not found'
        );

        // ── TC-5 — a key that was never issued.
        const unknownKey = await postJson(door.toString(), UNKNOWN_KEY, {
          jsonrpc: '2.0',
          id: 1,
          method: 'tools/list',
        });
        expect(unknownKey.status, `an unknown key answers 401: ${unknownKey.text}`).toBe(401);
        expect(
          refusalCodeOf(unknownKey.parsed),
          `an unknown key answers ${KEY_UNKNOWN}: ${unknownKey.text}`
        ).toBe(KEY_UNKNOWN);

        // ── TC-6 — the evidence file, with the one recorded rollback target.
        writeEvidence({
          marker,
          preview: {
            ...previewEvidence(),
            workerName: previewBlock?.name,
            doorUrl: door.toString(),
            clientName,
            currentVersionId: rollbackTarget,
            deployedVersionId: deployedVersion,
            deployExitCode: deploy.status,
            listedToolCount: names.length,
            buildGate: buildGateEvidence(ready),
          },
          referenceFlow: {
            marker,
            documentId: savedId,
            hybridSearchRows: hitRows.length,
            hybridSearchMarkerHits: carrying.length,
            filteredTotalResults: filteredAnswer.totalResults,
            filteredFacetCategories: ((facets as Record<string, unknown>).category ??
              []) as unknown,
            retiredCode: retiredEnvelope.code,
            badKey: { status: unknownKey.status, code: refusalCodeOf(unknownKey.parsed) },
          },
          survivingShape: {
            comparedAgainst: 'packages/archive/tests/harness/pre-split/tools.json',
            names: [...SURVIVING_NAMES],
            additiveInputProperties: ADDED_INPUT_PROPERTIES,
            additiveOutputProperties: ADDED_OUTPUT_PROPERTIES,
            getDocumentPreSplitProperties: Object.keys(preSplitDocument).length,
            getDocumentAdditiveProperties: Object.keys(documentAnswer).filter(
              (key) => !(key in preSplitDocument)
            ),
          },
        });

        const evidence = JSON.parse(readFileSync(EVIDENCE_FILE, 'utf8')) as Record<string, unknown>;
        const recorded = versionIdsIn(evidence);
        expect(
          recorded.length,
          `the evidence JSON holds exactly one currentVersionId: ${JSON.stringify(recorded)}`
        ).toBe(1);
        expect(recorded[0], 'the recorded version is the one the door ran before the deploy').toBe(
          rollbackTarget
        );
        expect(
          UUID.test(String(recorded[0])),
          `the recorded version is a 36-character UUID: ${String(recorded[0])}`
        ).toBe(true);
        expect(
          deployedVersion,
          `the deploy finished, so the door runs a version other than the one recorded to roll back to (${rollbackTarget})`
        ).not.toBe(rollbackTarget);
        expect(
          (evidence.preview as Record<string, unknown>).deployedVersionId,
          'the evidence records the version the deploy landed, which is not the rollback target'
        ).toBe(deployedVersion);

        observe(
          `TOOL-007-REFERENCE-FLOW door=${door.host} gate=${String(ready.acceptedMsAfterDeploy)}ms/${String(ready.confirmations)}answers/${String(ready.attempts)}attempts marker=${marker} hits=${carrying.length} filtered=${String(filteredAnswer.totalResults)} retired=${String(retiredEnvelope.code)} badKey=${String(unknownKey.status)}/${String(refusalCodeOf(unknownKey.parsed))} rollback=${rollbackTarget} deployed=${deployedVersion} evidence=${EVIDENCE_FILE}`
        );
      } finally {
        await session.client.close().catch(() => undefined);
      }
    },
    CASE_TIMEOUT_MS
  );

  it(
    'TOOL-007-CRON-COMPLETES the deployed every-minute cron finishes a pending job with no /mcp request behind it',
    async () => {
      const config = readWranglerConfig();
      const previewBlock = config.env?.[PREVIEW_ENV];
      const doorUrl = previewBlock?.vars?.DOOR_URL;
      expect(typeof doorUrl, 'env.preview.vars.DOOR_URL names the preview door').toBe('string');
      const door = new URL(doorUrl as string);

      const runTag = randomUUID().replaceAll('-', '').slice(0, 10);
      const marker = `zqcron${runTag}`;
      const clientName = `tool007-cron-${runTag}`;
      const key = issuePreviewClient(clientName);

      // The only /mcp requests this case makes are counted, so "no request after
      // the reset" is an observation and not a claim.
      let mcpRequests = 0;
      const session = await connect(door.toString(), key);
      try {
        // ── the save, through the real door, so the job is the door's own.
        mcpRequests += 1;
        const saved = await session.client.callTool({
          name: 'store_document',
          arguments: {
            title: `TOOL-007 cron proof ${marker}`,
            content: `A document saved through the deployed preview door for ${marker}.`,
          },
        });
        expect(
          answerOf(saved).isError,
          `the deployed door saves the document the cron must finish: ${textOf(saved)}`
        ).toBeUndefined();
        const documentId = String(structuredContentOf(saved).documentId ?? '');
        expect(documentId.length, 'store_document answers a documentId').toBeGreaterThan(0);
        observe(`TOOL-007-CRON-COMPLETES saved document=${documentId} marker=${marker}`);

        // ── the job the save wrote, finished by the request-started pass.
        const firstJob = await poll(
          () => jobRowOf(documentId),
          (row) => row !== null && row.status === 'complete',
          READINESS_CEILING_MS
        );
        if (firstJob === null) {
          expect.fail(
            `the deployed door wrote no embedding_jobs row for ${documentId} inside ${READINESS_CEILING_MS}ms`
          );
        }
        expect(
          firstJob.status,
          `the saved document's job reads complete inside ${READINESS_CEILING_MS}ms: ${JSON.stringify(firstJob)}`
        ).toBe('complete');
        expect(
          firstJob.completed_at,
          'the completed job carries its completed_at stamp'
        ).toBeTruthy();

        // Let the request-started pass finish: its claim lease expires and no run
        // of this document's save is still in flight when the row is reset.
        await delay(SETTLE_MS);

        // ── the one SQL write this file is allowed: that one row, back to pending.
        const resetAnswer = resetJobRow(firstJob.id);
        const resetAt = new Date().toISOString();
        const requestsAtReset = mcpRequests;
        const resetRow = jobRowOf(documentId);
        expect(resetRow, `the reset row is still there for ${documentId}`).not.toBeNull();
        expect(
          (resetRow as JobRow).status,
          `the reset row reads pending with its attempt fields cleared: ${JSON.stringify(resetRow)}`
        ).toBe('pending');
        expect((resetRow as JobRow).attempts, 'the reset cleared attempts').toBe(0);
        expect((resetRow as JobRow).completed_at, 'the reset cleared completed_at').toBeNull();
        expect(resetAnswer.changes, 'the reset wrote exactly one row').toBe(1);
        observe(
          `TOOL-007-CRON-COMPLETES reset row=${firstJob.id} at=${resetAt} mcpRequests=${requestsAtReset}`
        );

        // ── no /mcp request from here on: only the every-minute cron can finish it.
        const secondJob = await poll(
          () => jobRowOf(documentId),
          (row) => row !== null && row.status === 'complete',
          READINESS_CEILING_MS
        );
        expect(
          mcpRequests,
          `no /mcp request followed the reset (sent ${mcpRequests - requestsAtReset})`
        ).toBe(requestsAtReset);
        if (secondJob === null) {
          expect.fail(`the reset row of ${documentId} disappeared during the cron wait`);
        }
        expect(
          secondJob.status,
          `the reset job reads complete inside ${READINESS_CEILING_MS}ms with no request behind it: ${JSON.stringify(secondJob)}`
        ).toBe('complete');
        expect(
          secondJob.completed_at,
          'the cron-started completion carries its own completed_at stamp'
        ).toBeTruthy();
        expect(
          secondJob.completed_at,
          `the completion after the reset is a new one, not the pre-reset stamp (${String(firstJob.completed_at)})`
        ).not.toBe(firstJob.completed_at);
        // EMB-002 stamps `completed_at` with the finishing pass's own start
        // instant, so a cron pass that began moments before the reset (and
        // claimed the row right after it) stamps just before it. The row read
        // `pending` after the reset, so the stamp still belongs to a pass that
        // ran the reset row; the grace only absorbs that pass-start offset.
        expect(
          Date.parse(String(secondJob.completed_at)),
          `the cron completion (${String(secondJob.completed_at)}) is not the pre-reset one and follows the reset (${resetAt})`
        ).toBeGreaterThanOrEqual(Date.parse(resetAt) - CRON_PASS_GRACE_MS);
        expect(secondJob.id, 'the row that completed is the row this test reset').toBe(firstJob.id);

        writeEvidence({
          cron: {
            marker,
            documentId,
            jobId: firstJob.id,
            resetAt,
            resetChanges: resetAnswer.changes,
            mcpRequestsAfterReset: mcpRequests - requestsAtReset,
            before: firstJob,
            reset: resetRow,
            after: secondJob,
          },
        });

        observe(
          `TOOL-007-CRON-COMPLETES job=${firstJob.id} before=${String(firstJob.completed_at)} after=${String(secondJob.completed_at)} mcpAfterReset=${mcpRequests - requestsAtReset} evidence=${EVIDENCE_FILE}`
        );
      } finally {
        await session.client.close().catch(() => undefined);
      }
    },
    CASE_TIMEOUT_MS
  );

  it(
    "TOOL-007-LISTED-REQUIRED the deployed door advertises search_vector's required space and a legacy call still reads the named refusal",
    async () => {
      const config = readWranglerConfig();
      const previewBlock = config.env?.[PREVIEW_ENV];
      const doorUrl = previewBlock?.vars?.DOOR_URL;
      expect(typeof doorUrl, 'env.preview.vars.DOOR_URL names the preview door').toBe('string');
      const door = new URL(doorUrl as string);
      expect(door.pathname, 'the preview door serves /mcp').toBe('/mcp');

      const runTag = randomUUID().replaceAll('-', '').slice(0, 10);
      const clientName = `tool007-listed-${runTag}`;

      // ── TC-6 for this case too: every case deploys, so every case records the
      // rollback target it moves, from the real CLI and BEFORE the deploy.
      const listedBefore = listedVersionId();
      const deployedBefore = deployedVersionId();
      expect(
        listedBefore.id,
        `wrangler versions list --env preview names a newest version:\n${listedBefore.output}`
      ).not.toBeNull();
      expect(
        deployedBefore.id,
        `wrangler deployments status --env preview names the deployed version:\n${deployedBefore.output}`
      ).not.toBeNull();
      const rollbackTarget = listedBefore.id as string;
      expect(UUID.test(rollbackTarget), `the recorded version is a UUID: ${rollbackTarget}`).toBe(
        true
      );
      expect(
        deployedBefore.id,
        `the version versions list names newest is the one the environment runs (deployments status says ${String(
          deployedBefore.id
        )})`
      ).toBe(rollbackTarget);

      writeEvidence({
        preview: {
          ...previewEvidence(),
          workerName: previewBlock?.name,
          doorUrl: door.toString(),
          clientName,
          currentVersionId: rollbackTarget,
          deploymentsStatusVersionId: deployedBefore.id,
        },
      });

      // ── the deploy whose advertisement this case reads.
      const deploy = deployPreview();
      const deployFinishedAt = Date.now();
      expect(
        deploy.status,
        `wrangler deploy --env preview exited ${deploy.status}\n${deploy.stdout}${deploy.stderr}`
      ).toBe(0);
      const deployedAfter = deployedVersionId();
      expect(
        deployedAfter.id,
        `the deployed preview door names a version after the deploy:\n${deployedAfter.output}`
      ).not.toBeNull();
      const deployedVersion = deployedAfter.id as string;
      expect(UUID.test(deployedVersion), `the deployed version is a UUID: ${deployedVersion}`).toBe(
        true
      );
      observe(
        `TOOL-007-LISTED-REQUIRED deploy exit=${deploy.status} rollback=${rollbackTarget} deployed=${deployedVersion}`
      );

      const key = issuePreviewClient(clientName);
      // ── the same build gate AC-1 uses: the listing read below is the deployed
      // build's own, not the one the previous deployment left at the edge.
      const ready = await waitForDeployedBuild(
        door.toString(),
        key,
        deployFinishedAt,
        PROPAGATION_CEILING_MS
      );
      expect(
        ready.confirmations,
        `the edge serves the build this run deployed, not the one it replaced: ${ready.lastRefusal} (attempts ${ready.attempts}, ${
          ready.acceptedMsAfterDeploy === null
            ? 'no accepted answer'
            : `${ready.acceptedMsAfterDeploy}ms after the deploy`
        })`
      ).toBe(2);
      expect(
        ready.names.length,
        `the deployed door lists ${SERVED_TOOL_COUNT} tools; it listed ${ready.names.length} on attempt ${ready.attempts}`
      ).toBe(SERVED_TOOL_COUNT);
      expect(ready.names, 'tools/list names search_vector').toContain('search_vector');
      const session = ready.session;
      if (session === null) {
        throw new Error(
          `unreachable: tools/list answered ${ready.names.length} names without a session`
        );
      }
      try {
        const entry = listedTool(ready.tools, 'search_vector');
        const captured = capturedTool('search_vector');
        const listedInput = entry.inputSchema ?? {};
        const listedProperties = propertiesOf(listedInput);

        // ── TC-8 — the listing states the documented required input, and says
        // so truthfully: no listed text claims the schema leaves it optional.
        // Every assertion here is SOFT so one run reports the whole listing: a
        // run that names only the first defect hides the other two.
        expect
          .soft(
            requiredOf(listedInput),
            `the deployed door lists search_vector.inputSchema.required as exactly the two documented members, not the pre-split ${JSON.stringify(
              requiredOf(captured.inputSchema)
            )}`
          )
          .toEqual(['embedding', EMBEDDING_SPACE_INPUT]);

        const spaceProperty = listedProperties[EMBEDDING_SPACE_INPUT];
        expect.soft(spaceProperty, `the listing names ${EMBEDDING_SPACE_INPUT}`).toBeDefined();
        const spaceSchema = (spaceProperty ?? {}) as Record<string, unknown>;
        expect
          .soft(
            spaceSchema.type,
            `the listed ${EMBEDDING_SPACE_INPUT} is still the registered type`
          )
          .toBe('string');
        expect
          .soft(
            spaceSchema.minLength,
            `the listed ${EMBEDDING_SPACE_INPUT} keeps the registered minLength`
          )
          .toBe(1);
        expect
          .soft(
            typeof spaceSchema.description,
            `the listed ${EMBEDDING_SPACE_INPUT} carries a description`
          )
          .toBe('string');
        expect
          .soft(
            String(spaceSchema.description),
            `the listed ${EMBEDDING_SPACE_INPUT} description never claims the schema leaves it optional: ${String(
              spaceSchema.description
            )}`
          )
          .not.toMatch(/optional/i);
        expect
          .soft(
            String(entry.description ?? ''),
            `the listed search_vector description never claims the schema leaves the space optional: ${String(
              entry.description
            )}`
          )
          .not.toMatch(/optional/i);
        expect
          .soft(
            String(entry.description ?? '').toLowerCase(),
            'the listed search_vector description does state the requirement'
          )
          .toContain('required');

        // ── TC-10 — no other surviving name moved: the capture's own `required`
        // for each, with NO allowance applied to a single one of them, so a
        // second tightened tool (or a widened allowance) fails here.
        const othersCompared: string[] = [];
        for (const name of SURVIVING_NAMES) {
          if (name === 'search_vector') continue;
          expect(
            requiredOf(listedTool(ready.tools, name).inputSchema),
            `${name} lists the capture's inputSchema.required with no allowance`
          ).toEqual(requiredOf(capturedTool(name).inputSchema));
          othersCompared.push(name);
        }
        expect(
          othersCompared.length,
          'every surviving name but search_vector was compared against the capture'
        ).toBe(SURVIVING_NAMES.length - 1);

        // The listing gained a required member, not a reshaped input: the
        // properties are still the capture's plus the one documented addition.
        expect(
          Object.keys(listedProperties).sort(),
          `search_vector input properties are the capture's plus ${EMBEDDING_SPACE_INPUT}`
        ).toEqual(
          [...Object.keys(propertiesOf(captured.inputSchema)), EMBEDDING_SPACE_INPUT].sort()
        );

        // ── TC-9 — the pre-split call, read as the door's own raw answer. A
        // tightened registered schema would answer `-32602` here instead of this
        // named refusal, which is the half TOOL-004's proof also guards.
        const legacy = await postJson(door.toString(), key, {
          jsonrpc: '2.0',
          id: 7,
          method: 'tools/call',
          params: {
            name: 'search_vector',
            arguments: { embedding: legacyVector(), limit: 5 },
          },
        });
        expect(legacy.status, `the door answers the legacy call: ${legacy.text}`).toBe(200);
        const legacyAnswer = jsonRpcPayloadOf(legacy.text);
        expect(
          legacyAnswer.error,
          `the legacy call is answered as a tool result, not a JSON-RPC error: ${legacy.text}`
        ).toBeUndefined();
        const legacyResult = rawToolResultOf(legacyAnswer);
        expect(legacyResult?.isError, `the legacy call answers isError true: ${legacy.text}`).toBe(
          true
        );
        expect(legacyResult?.structuredContent, 'a refusal carries no hits').toBeUndefined();
        const legacyText = rawTextOf(legacyResult);
        const envelope = JSON.parse(legacyText) as {
          readonly code?: unknown;
          readonly message?: unknown;
          readonly action?: unknown;
        };
        expect(
          envelope.code,
          `the legacy call answers ${EMBEDDING_SPACE_MISMATCH}: ${legacyText}`
        ).toBe(EMBEDDING_SPACE_MISMATCH);
        expect(
          String(envelope.message),
          `the refusal names the live space ${LIVE_SPACE_ID}: ${legacyText}`
        ).toContain(LIVE_SPACE_ID);
        expect(legacy.text, `the answer is not the SDK's -32602`).not.toContain(
          SDK_INVALID_PARAMS_CODE
        );
        expect(legacy.text, 'the answer carries no SDK input validation error').not.toContain(
          SDK_INPUT_VALIDATION_ERROR
        );
        observe(
          `TOOL-007-LISTED-REQUIRED gate=${String(ready.acceptedMsAfterDeploy)}ms/${String(ready.confirmations)}answers/${String(ready.attempts)}attempts listed=${JSON.stringify(requiredOf(listedInput))} others=${othersCompared.length} legacy=${String(envelope.code)} space=${LIVE_SPACE_ID}`
        );

        // ── the run's own artifact: the listing as the door returned it, and
        // the raw answer to the pre-split call. No key, no credential.
        writeEvidence({
          preview: {
            ...previewEvidence(),
            listedToolCount: ready.names.length,
            deployedVersionId: deployedVersion,
            buildGate: buildGateEvidence(ready),
          },
          listedRequired: {
            doorUrl: door.toString(),
            listedSearchVector: {
              name: entry.name,
              description: entry.description,
              inputSchema: listedInput,
            },
            capturedSearchVectorRequired: requiredOf(captured.inputSchema),
            otherSurvivingNamesCompared: othersCompared,
            legacyCall: {
              request: {
                name: 'search_vector',
                arguments: { embeddingLength: LIVE_SPACE_DIMENSIONS, limit: 5 },
              },
              status: legacy.status,
              answer: legacyAnswer,
            },
          },
        });
      } finally {
        await session.client.close().catch(() => undefined);
      }
    },
    CASE_TIMEOUT_MS
  );
});
