/**
 * DOOR-001 — capture the pre-split door contract from a running device gateway.
 *
 * The cloud door must keep the tool names and result shapes agents use today,
 * so this script records what the DEVICE gateway answers, over HTTP, with the
 * official MCP SDK client:
 *
 *   bun packages/archive/scripts/capture-pre-split-door.ts \
 *     --url http://127.0.0.1:PORT/mcp --key <run-scoped> \
 *     [--out packages/archive/tests/harness/pre-split] [--check]
 *
 * It writes two kinds of file under `--out`:
 *
 *   tools.json          every tool's name, description, inputSchema and
 *                       outputSchema, sorted by name. `outputSchema: null`
 *                       records a tool whose output the gateway legitimately
 *                       does not advertise (`get_document` answers a nullable
 *                       record). Schemas are the contract: they are compared
 *                       for EQUALITY.
 *   samples/<tool>.json one raw `CallToolResult` per surviving stored-data
 *                       tool. They are compared by KEY SET and VALUE TYPE,
 *                       because ids, tokens and timestamps differ every run.
 *
 * `deep_research`, `quick_research`, `deep_research_result`,
 * `deep_research_control` and `search_vector` are pinned by schema only: they
 * appear in `tools.json` and get no sample.
 *
 * `--check` captures again IN MEMORY, compares it with the committed files and
 * writes nothing. It exits 0 only when the live gateway answered AND every
 * comparison held, then prints `<n> tools match the manifest`. A connection
 * failure, a name difference or a shape difference exits non-zero, so a green
 * check always means a gateway was read — never that the committed files agree
 * with themselves.
 *
 * The 49 names are cross-checked against the frozen manifest
 * (`.spec/prds/mk6-migration/10-technical-requirements/14-mcp-compatibility-manifest.yaml`);
 * on any difference the two name sets are printed and the run exits non-zero.
 *
 * Extra data a sample needs is created THROUGH THE DOOR being captured
 * (`store_document`), so the seeded world is never widened. The run-scoped key
 * is read from the command line only: it is never written to a file and never
 * logged — this script prints the URL and counts, never the key.
 */

import { randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';

// ── paths ────────────────────────────────────────────────────────────

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(HERE, '../../..');
const DEFAULT_OUT = path.join(REPO_ROOT, 'packages/archive/tests/harness/pre-split');
const MANIFEST_PATH = path.join(
  REPO_ROOT,
  '.spec/prds/mk6-migration/10-technical-requirements/14-mcp-compatibility-manifest.yaml'
);

// ── the contract this script records ─────────────────────────────────

/** Pinned by schema only: they appear in `tools.json` and get no sample. */
const SCHEMA_ONLY_TOOL_NAMES: readonly string[] = [
  'deep_research',
  'quick_research',
  'deep_research_result',
  'deep_research_control',
  'search_vector',
];

/**
 * The nine surviving stored-data tools, in the order the sample run executes
 * them. The order is load-bearing: `share_document` runs before the
 * `get_document` hit sample so the hit carries `shareToken` and `shareUrl`,
 * and `unshare_document` runs last so it revokes that same link.
 */
const SAMPLE_TOOL_NAMES: readonly string[] = [
  'store_document',
  'update_document',
  'share_document',
  'get_document.hit',
  'list_documents',
  'search_fts',
  'hybrid_search',
  'get_document.miss',
  'unshare_document',
];

// ── JSON + shape helpers ─────────────────────────────────────────────

type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };

/** A value's contract: its key set and the type of every value beneath it. */
type JsonShape =
  | 'null'
  | 'boolean'
  | 'number'
  | 'string'
  | { readonly array: JsonShape | null }
  | { readonly object: { readonly [key: string]: JsonShape } };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Normalize anything the SDK hands back into the JSON that goes to disk. */
function toJson(value: unknown): JsonValue {
  return JSON.parse(JSON.stringify(value ?? null)) as JsonValue;
}

/**
 * The shape of a value: null/boolean/number/string, an array's element shape
 * (null for an empty array), or an object's key set with each key's shape.
 */
function shapeOf(value: JsonValue): JsonShape {
  if (value === null) return 'null';
  if (Array.isArray(value)) {
    return { array: value.length === 0 ? null : shapeOf(value[0] as JsonValue) };
  }
  if (isRecord(value)) {
    const keys = Object.keys(value).sort();
    const entries: Record<string, JsonShape> = {};
    for (const key of keys) entries[key] = shapeOf(value[key] as JsonValue);
    return { object: entries };
  }
  if (typeof value === 'string') return 'string';
  if (typeof value === 'number') return 'number';
  if (typeof value === 'boolean') return 'boolean';
  // `JsonValue` has no other member, so a value that reaches here was never JSON.
  throw new Error(`not a JSON value: ${String(value)}`);
}

function shapeEquals(left: JsonShape, right: JsonShape): boolean {
  if (typeof left === 'string' || typeof right === 'string') return left === right;
  if ('array' in left || 'array' in right) {
    if (!('array' in left) || !('array' in right)) return false;
    if (left.array === null || right.array === null) return left.array === right.array;
    return shapeEquals(left.array, right.array);
  }
  const leftKeys = Object.keys(left.object).sort();
  const rightKeys = Object.keys(right.object).sort();
  if (leftKeys.length !== rightKeys.length) return false;
  for (let index = 0; index < leftKeys.length; index += 1) {
    if (leftKeys[index] !== rightKeys[index]) return false;
    const key = leftKeys[index] as string;
    if (!shapeEquals(left.object[key] as JsonShape, right.object[key] as JsonShape)) return false;
  }
  return true;
}

/** Structural equality over JSON — key order never matters. */
function jsonEquals(left: JsonValue, right: JsonValue): boolean {
  return JSON.stringify(sortKeys(left)) === JSON.stringify(sortKeys(right));
}

function sortKeys(value: JsonValue): JsonValue {
  if (Array.isArray(value)) return value.map(sortKeys);
  if (isRecord(value)) {
    const sorted: Record<string, JsonValue> = {};
    for (const key of Object.keys(value).sort()) sorted[key] = sortKeys(value[key] as JsonValue);
    return sorted;
  }
  return value;
}

function renderJson(value: JsonValue): string {
  return `${JSON.stringify(sortKeys(value), null, 2)}\n`;
}

// ── the frozen manifest ──────────────────────────────────────────────

/** The manifest's `tools:` ids — the 49-name contract the door must keep. */
function readManifestToolIds(): string[] {
  const lines = readFileSync(MANIFEST_PATH, 'utf8').split('\n');
  const start = lines.findIndex((line) => line === 'tools:');
  if (start === -1) {
    throw new Error(`frozen manifest has no top-level tools: block: ${MANIFEST_PATH}`);
  }
  const ids: string[] = [];
  for (const line of lines.slice(start + 1)) {
    if (line.length > 0 && !line.startsWith(' ')) break;
    const match = /^ {2}- id: (\S+)$/.exec(line);
    if (match?.[1] !== undefined) ids.push(match[1]);
  }
  if (ids.length === 0) {
    throw new Error(`frozen manifest lists no tool ids under tools:: ${MANIFEST_PATH}`);
  }
  return ids;
}

// ── args ─────────────────────────────────────────────────────────────

type Options = {
  url: string;
  key: string;
  out: string;
  check: boolean;
};

function parseArgs(argv: readonly string[]): Options {
  const values = new Map<string, string>();
  const flags = new Set<string>();
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index] as string;
    if (!arg.startsWith('--')) throw new Error(`unexpected argument: ${arg}`);
    const name = arg.slice(2);
    if (name === 'check') {
      flags.add(name);
      continue;
    }
    if (name !== 'url' && name !== 'key' && name !== 'out') {
      throw new Error(`unknown option: ${arg}`);
    }
    const value = argv[index + 1];
    if (value === undefined) throw new Error(`option ${arg} needs a value`);
    values.set(name, value);
    index += 1;
  }
  const url = values.get('url');
  const key = values.get('key');
  if (url === undefined) throw new Error('--url is required');
  if (key === undefined) throw new Error('--key is required');
  return { url, key, out: values.get('out') ?? DEFAULT_OUT, check: flags.has('check') };
}

// ── the capture ──────────────────────────────────────────────────────

type CapturedTool = {
  name: string;
  description: string;
  inputSchema: JsonValue;
  outputSchema: JsonValue;
};

type Capture = {
  tools: CapturedTool[];
  samples: Map<string, JsonValue>;
};

function describeResult(result: unknown): Record<string, unknown> {
  const record = isRecord(result) ? result : {};
  const structured = record.structuredContent;
  if (isRecord(structured)) return structured;
  const text = (record.content as unknown[] | undefined)?.[0];
  if (isRecord(text) && typeof text.text === 'string') {
    try {
      const parsed: unknown = JSON.parse(text.text);
      if (isRecord(parsed)) return parsed;
    } catch {
      // A non-JSON text result carries no record to read.
    }
  }
  return {};
}

/** One tool call, normalized to the JSON that later door tasks compare. */
async function readToolResult(
  client: Client,
  name: string,
  args: Record<string, unknown>
): Promise<JsonValue> {
  const result = await client.callTool({ name, arguments: args });
  return toJson(result);
}

/**
 * The miss contract, stated once: a tool that answers `null` places the bare
 * `null` text and builds no `structuredContent`. `"null"` is a constant, not a
 * run-scoped value, so it is the ONE literal the check pins — a gateway that
 * started answering `{}` would otherwise leave the oracle silently wrong.
 */
function missContractProblem(result: JsonValue): string | null {
  if (!isRecord(result)) return 'it is not a CallToolResult object';
  if (Object.hasOwn(result, 'structuredContent')) return 'it carries a structuredContent key';
  const content = result.content;
  if (!Array.isArray(content) || content.length === 0) return 'it carries no content';
  const first = content[0];
  if (!isRecord(first)) return 'content[0] is not a text block';
  if (first.text !== 'null') {
    return `content[0].text is ${JSON.stringify(first.text)}, not the bare "null"`;
  }
  return null;
}

/**
 * Capture the nine raw results. Underscore-prefixed helpers create their data
 * through the door being captured — never by touching the seed.
 */
async function captureSamples(client: Client): Promise<Map<string, JsonValue>> {
  const samples = new Map<string, JsonValue>();
  const marker = randomUUID();
  const title = `Pre-split sample ${marker}`;
  const content = `The heliograph relay at Cape Sorrel ${marker} flashed its last message in 1911.`;

  const stored = await readToolResult(client, 'store_document', { title, content });
  samples.set('store_document', stored);
  const documentId = describeResult(stored).documentId;
  if (typeof documentId !== 'string' || documentId.length === 0) {
    throw new Error('store_document answered no documentId; the sample run cannot continue');
  }

  samples.set(
    'update_document',
    await readToolResult(client, 'update_document', {
      documentId,
      title,
      content: `${content} Revised by the pre-split capture.`,
    })
  );

  const shared = await readToolResult(client, 'share_document', { documentId });
  samples.set('share_document', shared);
  const shareToken = describeResult(shared).shareToken;
  if (typeof shareToken !== 'string' || shareToken.length === 0) {
    throw new Error('share_document answered no shareToken; the hit sample needs one');
  }

  // The hit is taken while the link is live, so it carries shareToken and
  // shareUrl exactly as a reader tool sees them.
  samples.set('get_document.hit', await readToolResult(client, 'get_document', { documentId }));

  samples.set('list_documents', await readToolResult(client, 'list_documents', { limit: 5 }));

  // Both searches carry the run-scoped marker, so the stored document is a
  // real hit rather than a lucky one. `hybrid_search` embeds the query on the
  // local fleet, which is why this capture needs the fleet up.
  samples.set(
    'search_fts',
    await readToolResult(client, 'search_fts', { query: marker, limit: 5 })
  );
  samples.set(
    'hybrid_search',
    await readToolResult(client, 'hybrid_search', { query: marker, limit: 5 })
  );

  // A miss is the bare `null` the gateway emits for a record it does not have.
  const miss = await readToolResult(client, 'get_document', { documentId: randomUUID() });
  const missProblem = missContractProblem(miss);
  if (missProblem !== null) {
    throw new Error(`get_document answered a miss that breaks the contract: ${missProblem}`);
  }
  samples.set('get_document.miss', miss);

  samples.set('unshare_document', await readToolResult(client, 'unshare_document', { documentId }));

  const missing = SAMPLE_TOOL_NAMES.filter((name) => !samples.has(name));
  if (missing.length > 0) throw new Error(`capture produced no sample for: ${missing.join(', ')}`);
  // The schema-only tools are pinned by schema alone: a sample for one of them
  // would mean the contract drifted, so refuse it here rather than at review.
  const schemaOnlySamples = [...samples.keys()].filter((name) =>
    SCHEMA_ONLY_TOOL_NAMES.includes(name)
  );
  if (schemaOnlySamples.length > 0) {
    throw new Error(`these tools are pinned by schema only: ${schemaOnlySamples.join(', ')}`);
  }
  return samples;
}

async function capture(options: Options): Promise<Capture> {
  const transport = new StreamableHTTPClientTransport(new URL(options.url), {
    requestInit: { headers: { Authorization: `Bearer ${options.key}` } },
  });
  const client = new Client({ name: 'capture-pre-split-door', version: '1.0.0' });
  try {
    await client.connect(transport);
    const listed = await client.listTools();
    const listedNames = listed.tools.map((tool) => tool.name);
    if (listedNames.length === 0) {
      throw new Error(`${options.url} listed no tools; refusing to record an empty contract`);
    }
    const tools: CapturedTool[] = listed.tools
      .map((tool) => ({
        name: tool.name,
        description: tool.description ?? '',
        inputSchema: toJson(tool.inputSchema),
        // `null` records a tool whose output the gateway does not advertise.
        outputSchema: tool.outputSchema === undefined ? null : toJson(tool.outputSchema),
      }))
      .sort((left, right) => (left.name < right.name ? -1 : left.name > right.name ? 1 : 0));
    return { tools, samples: await captureSamples(client) };
  } finally {
    await client.close().catch(() => {
      // A closed transport is already closed; nothing to report.
    });
  }
}

// ── cross-checks ─────────────────────────────────────────────────────

/**
 * Print the names on each side ONLY, then fail — a difference must never be
 * summarised away, because a renamed tool surfaces at the switch otherwise.
 */
function assertNamesMatchManifest(tools: readonly CapturedTool[]): void {
  const live = tools.map((tool) => tool.name).sort();
  const manifest = readManifestToolIds().sort();
  const liveSet = new Set(live);
  const manifestSet = new Set(manifest);
  const onlyLive = live.filter((name) => !manifestSet.has(name));
  const onlyManifest = manifest.filter((name) => !liveSet.has(name));
  if (onlyLive.length === 0 && onlyManifest.length === 0) return;
  const lines = ['tool names differ from the frozen manifest'];
  if (onlyLive.length > 0) lines.push(`  only in the gateway: ${onlyLive.join(', ')}`);
  if (onlyManifest.length > 0) lines.push(`  only in the manifest: ${onlyManifest.join(', ')}`);
  throw new Error(lines.join('\n'));
}

function toolsJsonPath(out: string): string {
  return path.join(out, 'tools.json');
}

function samplePath(out: string, name: string): string {
  return path.join(out, 'samples', `${name}.json`);
}

// ── write / check ────────────────────────────────────────────────────

function writeCapture(out: string, capture: Capture): void {
  mkdirSync(path.join(out, 'samples'), { recursive: true });
  writeFileSync(toolsJsonPath(out), renderJson(toJson(capture.tools)), 'utf8');
  for (const [name, result] of capture.samples) {
    writeFileSync(samplePath(out, name), renderJson(result), 'utf8');
  }
}

function readCommitted(out: string): Capture {
  const tools = toJson(JSON.parse(readFileSync(toolsJsonPath(out), 'utf8')));
  if (!Array.isArray(tools)) throw new Error(`${toolsJsonPath(out)} does not hold an array`);
  const committedTools = tools.map((entry) => {
    const record = isRecord(entry) ? entry : {};
    return {
      name: String(record.name),
      description: String(record.description),
      inputSchema: toJson(record.inputSchema),
      outputSchema: toJson(record.outputSchema),
    } satisfies CapturedTool;
  });
  const samples = new Map<string, JsonValue>();
  for (const name of SAMPLE_TOOL_NAMES) {
    samples.set(name, toJson(JSON.parse(readFileSync(samplePath(out, name), 'utf8'))));
  }
  return { tools: committedTools, samples };
}

/**
 * Compare a fresh capture with the committed files. Schemas must be EQUAL;
 * samples must agree on key set and value type, because ids, tokens and
 * timestamps differ on every run.
 */
function compareCapture(committed: Capture, fresh: Capture): string[] {
  const differences: string[] = [];

  const committedByName = new Map(committed.tools.map((tool) => [tool.name, tool]));
  const freshByName = new Map(fresh.tools.map((tool) => [tool.name, tool]));

  const onlyCommitted = [...committedByName.keys()].filter((name) => !freshByName.has(name)).sort();
  const onlyFresh = [...freshByName.keys()].filter((name) => !committedByName.has(name)).sort();
  if (onlyCommitted.length > 0) {
    differences.push(`tools.json only: ${onlyCommitted.join(', ')}`);
  }
  if (onlyFresh.length > 0) {
    differences.push(`live gateway only: ${onlyFresh.join(', ')}`);
  }

  for (const [name, committedTool] of committedByName) {
    const freshTool = freshByName.get(name);
    if (freshTool === undefined) continue;
    if (
      !jsonEquals(toJson(committedTool.description), toJson(freshTool.description)) ||
      !jsonEquals(committedTool.inputSchema, freshTool.inputSchema) ||
      !jsonEquals(committedTool.outputSchema, freshTool.outputSchema)
    ) {
      differences.push(`schema differs for tool "${name}"`);
    }
  }

  for (const name of SAMPLE_TOOL_NAMES) {
    const committedSample = committed.samples.get(name);
    const freshSample = fresh.samples.get(name);
    if (committedSample === undefined || freshSample === undefined) {
      differences.push(`sample "${name}" is missing on one side`);
      continue;
    }
    if (!shapeEquals(shapeOf(committedSample), shapeOf(freshSample))) {
      differences.push(`sample "${name}" differs in key set or value type`);
    }
  }

  // The miss literal is the one exception to "compare types, never values":
  // `"null"` is a constant, so a hand-edited file that records `{}` there — or
  // a gateway that started answering one — is caught instead of recorded.
  const committedMiss = committed.samples.get('get_document.miss');
  const committedMissProblem =
    committedMiss === undefined ? 'it is missing' : missContractProblem(committedMiss);
  if (committedMissProblem !== null) {
    differences.push(
      `sample "get_document.miss" breaks the miss contract: ${committedMissProblem}`
    );
  }

  return differences;
}

// ── main ─────────────────────────────────────────────────────────────

async function main(argv: readonly string[]): Promise<number> {
  let options: Options;
  try {
    options = parseArgs(argv);
  } catch (error) {
    process.stderr.write(`capture-pre-split-door: ${(error as Error).message}\n`);
    return 2;
  }

  let fresh: Capture;
  try {
    fresh = await capture(options);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    process.stderr.write(`capture-pre-split-door: could not read ${options.url}: ${message}\n`);
    return 1;
  }

  try {
    assertNamesMatchManifest(fresh.tools);
  } catch (error) {
    process.stderr.write(`capture-pre-split-door: ${(error as Error).message}\n`);
    return 1;
  }

  if (!options.check) {
    writeCapture(options.out, fresh);
    process.stdout.write(
      `captured ${fresh.tools.length} tools and ${fresh.samples.size} samples into ${options.out}\n`
    );
    return 0;
  }

  let committed: Capture;
  try {
    committed = readCommitted(options.out);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    process.stderr.write(`capture-pre-split-door: no committed capture to compare: ${message}\n`);
    return 1;
  }

  const differences = compareCapture(committed, fresh);
  if (differences.length > 0) {
    process.stderr.write(
      `capture-pre-split-door: ${options.url} differs from the committed capture:\n${differences
        .map((line) => `  ${line}`)
        .join('\n')}\n`
    );
    return 1;
  }

  process.stdout.write(`${fresh.tools.length} tools match the manifest\n`);
  return 0;
}

const exitCode = await main(process.argv.slice(2));
process.exit(exitCode);
