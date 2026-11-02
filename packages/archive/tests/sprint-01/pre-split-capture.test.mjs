/**
 * DOOR-001 — the pre-split door contract, captured from the running device gateway.
 *
 * Everything here is real. The file starts the BFF-001 hold script
 * (`node packages/web/e2e/contracts/hold-device-stack.mjs`), which boots the
 * REAL device stack on a run-scoped private Postgres and prints one JSON line
 * (`mcpUrl`, `key`, `seed`); the capture script then reads that gateway over
 * HTTP with the official MCP SDK client. Nothing is mocked and nothing is
 * skipped: when the gateway, the seeded world or the local fleet is absent the
 * run fails closed.
 *
 * The three proofs, in the order the acceptance criteria name them:
 *
 * 1. AC-1 — `--check` re-reads the live gateway (49 tools), compares schemas
 *    with the committed `tools.json` for equality and cross-checks the names
 *    against the frozen manifest, then prints `49 tools match the manifest`.
 * 2. AC-2 — `samples/` holds exactly the 9 pinned raw `CallToolResult`s; the
 *    miss is the bare `null` text with no `structuredContent`, the hit carries
 *    the 13+ cockpit keys, and the five research/vector tools have no sample.
 * 3. AC-3 — with no gateway listening the check exits non-zero, names the URL,
 *    leaves the committed files untouched, and the script source never reaches
 *    into the web package.
 *
 * RUNNER: this is `.mjs` on purpose. `bun test` needs no vitest config, and the
 * door lane's `tests/sprint-*\/**\/*.test.ts` include never collects it.
 */
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { spawn, spawnSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

const REPO_ROOT = path.resolve(import.meta.dirname, '..', '..', '..', '..');
const SCRIPT = path.join(REPO_ROOT, 'packages/archive/scripts/capture-pre-split-door.ts');
const CAPTURE_DIR = path.join(REPO_ROOT, 'packages/archive/tests/harness/pre-split');
const TOOLS_JSON = path.join(CAPTURE_DIR, 'tools.json');
const SAMPLES_DIR = path.join(CAPTURE_DIR, 'samples');
const MANIFEST = path.join(
  REPO_ROOT,
  '.spec/prds/mk6-migration/10-technical-requirements/14-mcp-compatibility-manifest.yaml'
);
const HOLD_SCRIPT = path.join(REPO_ROOT, 'packages/web/e2e/contracts/hold-device-stack.mjs');

/** The registry's tool count — `listTools()` in the device registry today. */
const EXPECTED_TOOL_COUNT = 49;

/** The nine surviving stored-data tools, one raw result each. */
const SAMPLE_FILES = [
  'get_document.hit.json',
  'get_document.miss.json',
  'hybrid_search.json',
  'list_documents.json',
  'search_fts.json',
  'share_document.json',
  'store_document.json',
  'unshare_document.json',
  'update_document.json',
];

/** Pinned by schema only: no sample file for any of these. */
const SCHEMA_ONLY_TOOLS = [
  'deep_research',
  'quick_research',
  'deep_research_result',
  'deep_research_control',
  'search_vector',
];

/** A private-Postgres boot, a real seed, an origin boot and one full capture. */
const BOOT_TIMEOUT_MS = 600_000;
/** A capture run: tools/list, nine tool calls, one fleet embedding round trip. */
const RUN_TIMEOUT_MS = 300_000;

let holdProcess;
let holdExit;
let mcpUrl;
let gatewayKey;

/** The manifest's `tools:` ids — the frozen 49-name contract. */
function manifestToolIds() {
  const lines = readFileSync(MANIFEST, 'utf8').split('\n');
  const start = lines.findIndex((line) => line === 'tools:');
  if (start === -1) throw new Error(`manifest has no top-level tools: block: ${MANIFEST}`);
  const ids = [];
  for (const line of lines.slice(start + 1)) {
    if (line.length > 0 && !line.startsWith(' ')) break;
    const match = /^ {2}- id: (\S+)$/.exec(line);
    if (match) ids.push(match[1]);
  }
  return ids;
}

function git_status_capture_dir() {
  const run = spawnSync(
    'git',
    ['status', '--porcelain', 'packages/archive/tests/harness/pre-split'],
    {
      cwd: REPO_ROOT,
      encoding: 'utf8',
    }
  );
  expect(run.status).toBe(0);
  return run.stdout.trim();
}

function runCapture(args) {
  return spawnSync('bun', [SCRIPT, ...args], {
    cwd: REPO_ROOT,
    encoding: 'utf8',
    timeout: RUN_TIMEOUT_MS,
  });
}

beforeAll(async () => {
  holdProcess = spawn('node', [HOLD_SCRIPT], {
    cwd: REPO_ROOT,
    stdio: ['pipe', 'pipe', 'pipe'],
  });

  let stderr = '';
  holdProcess.stderr.on('data', (chunk) => {
    stderr += chunk.toString();
  });

  holdExit = new Promise((resolve) => {
    holdProcess.once('exit', (code, signal) => resolve({ code, signal }));
  });

  // The contract BFF-001 publishes: ONE JSON object, first line of stdout.
  const banner = await new Promise((resolve, reject) => {
    let buffered = '';
    const timer = setTimeout(
      () =>
        reject(new Error(`hold script printed no banner within ${BOOT_TIMEOUT_MS}ms;\n${stderr}`)),
      BOOT_TIMEOUT_MS
    );
    holdProcess.stdout.on('data', (chunk) => {
      buffered += chunk.toString();
      const newline = buffered.indexOf('\n');
      if (newline === -1) return;
      clearTimeout(timer);
      resolve(buffered.slice(0, newline));
    });
    holdProcess.once('exit', (code) => {
      clearTimeout(timer);
      reject(new Error(`hold script exited ${code} before its banner;\n${stderr}`));
    });
  });

  const parsed = JSON.parse(banner);
  mcpUrl = parsed.mcpUrl;
  gatewayKey = parsed.key;
}, BOOT_TIMEOUT_MS);

afterAll(async () => {
  if (!holdProcess || holdProcess.exitCode !== null) return;
  // Closing stdin is the documented clean-shutdown path; the script stops its
  // own process groups before exiting 0.
  holdProcess.stdin.end();
  const exited = await Promise.race([
    holdExit,
    new Promise((resolve) => setTimeout(() => resolve({ code: 'timeout' }), 120_000)),
  ]);
  if (exited.code !== 0) holdProcess.kill('SIGTERM');
}, 180_000);

test(
  'DOOR-001-CAPTURE-CHECK',
  () => {
    expect(typeof mcpUrl).toBe('string');
    expect(mcpUrl.endsWith('/mcp')).toBe(true);
    expect(typeof gatewayKey).toBe('string');

    const run = runCapture(['--url', mcpUrl, '--key', gatewayKey, '--check']);

    expect(run.stderr).toBe('');
    expect(run.status).toBe(0);
    expect(run.stdout).toContain(`${EXPECTED_TOOL_COUNT} tools match the manifest`);

    const tools = JSON.parse(readFileSync(TOOLS_JSON, 'utf8'));
    expect(Array.isArray(tools)).toBe(true);
    expect(tools.length).toBe(EXPECTED_TOOL_COUNT);

    for (const tool of tools) {
      expect(typeof tool.name).toBe('string');
      expect(tool.name.length).toBeGreaterThan(0);
      expect(typeof tool.description).toBe('string');
      expect(tool.inputSchema).not.toBeNull();
      expect(typeof tool.inputSchema).toBe('object');
      // `null` records "the gateway declares no output schema for this tool" —
      // `get_document` answers a nullable record, which the device gateway
      // legitimately does not advertise. The key must always be present.
      expect(Object.hasOwn(tool, 'outputSchema')).toBe(true);
    }

    const storeDocument = tools.find((tool) => tool.name === 'store_document');
    expect(storeDocument).toBeDefined();
    expect(storeDocument.inputSchema.required).toEqual(
      expect.arrayContaining(['title', 'content'])
    );
    expect(storeDocument.outputSchema).not.toBeNull();

    const committed = tools.map((tool) => tool.name).sort();
    expect(committed).toEqual(expect.arrayContaining(manifestToolIds()));
    expect(committed).toEqual([...manifestToolIds()].sort());
  },
  RUN_TIMEOUT_MS
);

test(
  'DOOR-001-SAMPLES',
  () => {
    const files = readdirSync(SAMPLES_DIR).sort();
    expect(files).toEqual([...SAMPLE_FILES].sort());

    const load = (name) => {
      const text = readFileSync(path.join(SAMPLES_DIR, name), 'utf8');
      expect(text.trim().length).toBeGreaterThan(0);
      return JSON.parse(text);
    };

    const miss = load('get_document.miss.json');
    // `JSON.stringify(null)` — the gateway places the bare `null` as text and
    // never builds a `structuredContent` for it.
    expect(miss.content[0].text).toBe('null');
    expect(Object.hasOwn(miss, 'structuredContent')).toBe(false);

    const hit = load('get_document.hit.json');
    expect(hit.structuredContent).toBeDefined();
    const hitKeys = Object.keys(hit.structuredContent);
    expect(hitKeys.length).toBeGreaterThanOrEqual(13);
    expect(hitKeys).toEqual(expect.arrayContaining(['documentId', 'shareToken', 'shareUrl']));
    expect(typeof hit.structuredContent.shareToken).toBe('string');

    const share = load('share_document.json');
    const shareUrl = share.structuredContent.shareUrl;
    expect(shareUrl.endsWith(`/d/${share.structuredContent.shareToken}`)).toBe(true);

    for (const name of SAMPLE_FILES) {
      const result = load(name);
      expect(Object.hasOwn(result, 'content')).toBe(true);
      expect(Array.isArray(result.content)).toBe(true);
      expect(result.content.length).toBeGreaterThan(0);
    }

    for (const toolName of SCHEMA_ONLY_TOOLS) {
      expect(files).not.toContain(`${toolName}.json`);
    }
  },
  RUN_TIMEOUT_MS
);

test(
  'DOOR-001-FAILS-CLOSED',
  () => {
    const DEAD_URL = 'http://127.0.0.1:9/mcp';
    const before = git_status_capture_dir();

    const run = runCapture(['--check', '--url', DEAD_URL, '--key', 'x']);
    const output = `${run.stdout ?? ''}${run.stderr ?? ''}`;

    expect(run.status).toBeGreaterThanOrEqual(1);
    expect(output).toContain(DEAD_URL);
    expect(output).not.toContain(`${EXPECTED_TOOL_COUNT} tools match the manifest`);
    expect(output.trim().length).toBeGreaterThan(0);

    // The check compares, it never writes — and a failed check writes nothing.
    expect(git_status_capture_dir()).toBe(before);
    expect(git_status_capture_dir()).toBe('');

    const source = readFileSync(SCRIPT, 'utf8');
    expect(source.split('packages/web').length - 1).toBe(0);
  },
  RUN_TIMEOUT_MS
);
