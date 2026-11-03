/**
 * DOOR-018 — the reference flow against the deployed door, preview and
 * production.
 *
 * A Worker change is not done until it is deployed and verified live, so this
 * file talks to nothing local. It presents a key the real operator CLI issued
 * (`holo clients issue … --env preview`) to the preview Worker over Streamable
 * HTTP with the official MCP SDK client, saves one document, finds it by its
 * run marker, finds nothing for a token that was never written, and reads the
 * two refusals a public door owes: `KEY_UNKNOWN` for an unknown key and `404`
 * for any path other than `/mcp`.
 *
 * Production is asked the same questions a stranger may ask and one it must
 * refuse: a random key answers `KEY_UNKNOWN`, and the imported shared key —
 * the one the agents already carry — is refused `ARCHIVE_READ_ONLY` because
 * production carries `DOOR_MODE=read-only` until the cutover. Nothing is ever
 * written to production, and the `documents` count is read before and after
 * the refused save so "stored nothing" is observed, not assumed.
 *
 * The preview address comes from `env.preview.vars.DOOR_URL` in
 * `wrangler.jsonc` — never a literal, and no Worker address is spelled out in
 * this file. The shared key is read from `~/.claude.json` inside this process
 * only: the value there is the `${HOLO_KEY_MCP}` reference the harness expands,
 * so the bearer is resolved from the environment and handed straight to the
 * client. It is never printed, logged or written to the evidence file.
 *
 * Both Current Version IDs are recorded by running the real pinned wrangler CLI
 * (`deployments status` and `versions list`) for each environment and writing
 * them to `.tmp/DOOR-018/evidence.json`, so a rollback target exists.
 */
import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { describe, expect, it } from 'vitest';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PACKAGE_DIR = path.resolve(HERE, '../..');
const REPO_ROOT = path.resolve(PACKAGE_DIR, '../..');
const WRANGLER_CONFIG = path.join(PACKAGE_DIR, 'wrangler.jsonc');
const EVIDENCE_DIR = path.join(REPO_ROOT, '.tmp/DOOR-018');
const EVIDENCE_FILE = path.join(EVIDENCE_DIR, 'evidence.json');
const CLAUDE_CONFIG = path.join(homedir(), '.claude.json');

/** The fastest honest ceiling: a deploy proof that stalls is a broken door. */
const CASE_TIMEOUT_MS = 600_000;

/** How long one wrangler CLI call gets before it is a failure, not a slow account. */
const WRANGLER_TIMEOUT_MS = 180_000;

/** The preview environment key `wrangler deploy --env preview` deploys. */
const PREVIEW_ENV = 'preview';

/** The seven tools this sprint serves, sorted so the comparison states the set. */
const SERVED_TOOLS = [
  'get_document',
  'list_documents',
  'research_deliver',
  'search_fts',
  'share_document',
  'store_document',
  'unshare_document',
] as const;

/** A bearer that was never issued: the door must name it unknown, not fall through. */
const UNKNOWN_KEY = 'holo_not-a-real-key';

/** The protocol version the door must negotiate at least, as a date string. */
const MIN_PROTOCOL_VERSION = '2025-06-18';

/** The named client DOOR-020 imported into production from the shared key's digest. */
const SHARED_CLIENT_NAME = 'agents (shared key)';

/** The pause the production door answers a write with (CFW-007). */
const ARCHIVE_READ_ONLY = 'ARCHIVE_READ_ONLY';

/** A reference-shaped header value the harness expands at launch. */
const ENV_REFERENCE = /^\$\{([A-Z0-9_]+)\}$/;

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
 * The pinned wrangler: the package's own install when it has one, then the
 * first `node_modules/.bin/wrangler` on the way up from this package. A
 * worktree keeps its dependencies in the checkout above it, and the version
 * that answered is the one the evidence records.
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
function run(cwd: string, file: string, args: readonly string[]): RunResult {
  const result = spawnSync(file, [...args], {
    cwd,
    encoding: 'utf8',
    env: { ...process.env, CI: '1', WRANGLER_SEND_METRICS: 'false' },
    timeout: WRANGLER_TIMEOUT_MS,
  });
  return {
    status: result.status ?? -1,
    stdout: result.stdout ?? '',
    stderr: result.stderr ?? '',
  };
}

/** Runs one wrangler subcommand for an environment; the empty list is production. */
function wrangler(env: string | null, args: readonly string[]): RunResult {
  const scope = env === null ? [] : ['--env', env];
  return run(PACKAGE_DIR, WRANGLER_BIN, [...args, ...scope]);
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

/** The one `secret: holo_…` line `holo clients issue` prints after D1 confirmed the write. */
function issuedSecret(stdout: string): string {
  const secrets = stdout.split('\n').filter((line) => line.startsWith('secret: holo_'));
  expect(secrets, `expected exactly one secret line in:\n${stdout}`).toHaveLength(1);
  return (secrets[0] as string).slice('secret: '.length).trim();
}

/**
 * Issues one write-scoped client on the preview stack through the real operator
 * CLI. The name carries the run marker, so a second run of this file issues its
 * own client instead of colliding with an active one.
 */
function issuePreviewClient(name: string): string {
  const issued = run(PACKAGE_DIR, path.join(REPO_ROOT, 'bin', 'holo'), [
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
    `holo clients issue ${name} --env ${PREVIEW_ENV} exited ${issued.status}\n${issued.stdout}${issued.stderr}`
  ).toBe(0);
  return issuedSecret(issued.stdout);
}

/**
 * The shared key the agents already carry, read from `~/.claude.json` in this
 * process only. The stored header is the `${HOLO_KEY_MCP}` reference the harness
 * expands at launch, so the reference is resolved from this process's
 * environment and the bearer never leaves this variable.
 */
function sharedKey(): string {
  const parsed = JSON.parse(readFileSync(CLAUDE_CONFIG, 'utf8')) as {
    mcpServers?: Record<string, { headers?: Record<string, string> }>;
  };
  const header = parsed.mcpServers?.holocron?.headers?.Authorization ?? '';
  const presented = header.trim();
  const prefix = 'bearer ';
  expect(
    presented.toLowerCase().slice(0, prefix.length),
    'the holocron MCP entry in ~/.claude.json carries a bearer Authorization header'
  ).toBe(prefix);
  const token = presented.slice(prefix.length).trim();
  const reference = ENV_REFERENCE.exec(token);
  const resolved = reference === null ? token : (process.env[reference[1] as string] ?? '').trim();
  expect(
    resolved.length,
    `the shared key resolves (${reference === null ? 'literal header' : `reference ${reference[1]}`})`
  ).toBeGreaterThan(0);
  return resolved;
}

/** Connects the official MCP client to `url` over Streamable HTTP with `key`. */
async function connect(
  url: string,
  key: string
): Promise<{ client: Client; transport: StreamableHTTPClientTransport }> {
  const transport = new StreamableHTTPClientTransport(new URL(url), {
    requestInit: { headers: { authorization: `Bearer ${key}` } },
  });
  const client = new Client({ name: 'door018-reference-flow', version: '0.0.0' });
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

/** One JSON-RPC POST to a door, so a refusal can be read as the exact HTTP answer. */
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

/** The `documents` row count of one deployed database, read with a real SELECT. */
function documentsCount(env: string | null): number {
  const database = env === PREVIEW_ENV ? 'holocron-archive-preview' : 'holocron-archive';
  const answer = wrangler(env, [
    'd1',
    'execute',
    database,
    '--remote',
    '--json',
    '--command',
    'SELECT count(*) AS n FROM documents',
  ]);
  expect(
    answer.status,
    `wrangler d1 execute ${database} --remote --json exited ${answer.status}\n${answer.stdout}${answer.stderr}`
  ).toBe(0);
  const parsed = JSON.parse(answer.stdout) as Array<{ results?: Array<{ n?: number }> }>;
  const count = parsed[0]?.results?.[0]?.n;
  expect(typeof count, `the ${database} count query answered a number`).toBe('number');
  return count as number;
}

/** The deployed version and the newest listed version of one environment. */
interface RecordedVersion {
  readonly deployed: string | null;
  readonly newest: string | null;
  readonly output: string;
}

/** Runs the two real CLI reads the evidence needs for one environment. */
function recordVersion(env: string | null): RecordedVersion {
  const status = wrangler(env, ['deployments', 'status']);
  const listed = wrangler(env, ['versions', 'list']);
  const output = `deployments status:\n${status.stdout}${status.stderr}\nversions list:\n${listed.stdout}${listed.stderr}`;
  return {
    deployed: uuidAfter(`${status.stdout}${status.stderr}`, 'Version(s):'),
    newest: newestVersionId(`${listed.stdout}${listed.stderr}`),
    output,
  };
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

/** True when `candidate` is a protocol date at least as new as the minimum. */
function protocolAtLeast(candidate: string, minimum: string): boolean {
  const toParts = (value: string): number[] => value.split('-').map((part) => Number(part));
  const left = toParts(candidate);
  const right = toParts(minimum);
  if (left.some((part) => !Number.isFinite(part)) || right.length !== left.length) return false;
  for (let index = 0; index < right.length; index += 1) {
    const a = left[index] as number;
    const b = right[index] as number;
    if (a !== b) return a > b;
  }
  return true;
}

describe('DOOR-018 — the deployed door reference flow', () => {
  it(
    'DOOR-018-REFERENCE-FLOW preview serves the seven tools over the real flow and production refuses an unknown key and a write',
    async () => {
      // ── the fixture: the deployed door, read from the config, never a literal.
      const config = readWranglerConfig();
      const previewBlock = config.env?.[PREVIEW_ENV];
      const previewDoorUrl = previewBlock?.vars?.DOOR_URL;
      const productionDoorUrl = config.vars?.DOOR_URL;
      expect(typeof previewDoorUrl, 'env.preview.vars.DOOR_URL names the preview door').toBe(
        'string'
      );
      expect(typeof productionDoorUrl, 'vars.DOOR_URL names the production door').toBe('string');
      const previewWorkerName = previewBlock?.name;
      expect(typeof previewWorkerName, 'env.preview.name names the preview Worker').toBe('string');
      const previewDoor = new URL(previewDoorUrl as string);
      const productionDoor = new URL(productionDoorUrl as string);
      expect(previewDoor.pathname, 'the preview door serves /mcp').toBe('/mcp');
      expect(productionDoor.pathname, 'the production door serves /mcp').toBe('/mcp');
      expect(previewDoor.host, 'the preview door answers on the preview Worker').toContain(
        previewWorkerName as string
      );
      expect(previewDoor.host, 'preview and production are different doors').not.toBe(
        productionDoor.host
      );

      // ── the run marker and the preview client, issued by the real CLI.
      const runTag = randomUUID().replaceAll('-', '').slice(0, 10);
      const marker = `zq${runTag}`;
      const absentToken = `zq${randomUUID().replaceAll('-', '').slice(0, 12)}`;
      const clientName = `door018-${runTag}`;
      const previewKey = issuePreviewClient(clientName);

      // ── preview: initialize, tools/list, save, find, find nothing.
      const preview = await connect(previewDoor.toString(), previewKey);
      try {
        const serverVersion = preview.client.getServerVersion();
        const negotiated = preview.transport.protocolVersion ?? '';
        expect(typeof serverVersion?.name, 'initialize answers serverInfo.name').toBe('string');
        expect(serverVersion?.name, 'the preview door announces the archive Worker').toBe(
          config.name ?? 'holocron-archive'
        );
        expect(negotiated.length, 'initialize negotiates a protocolVersion').toBeGreaterThan(0);
        expect(
          protocolAtLeast(negotiated, MIN_PROTOCOL_VERSION),
          `the negotiated protocolVersion ${JSON.stringify(negotiated)} is at least ${MIN_PROTOCOL_VERSION}`
        ).toBe(true);

        const listed = await preview.client.listTools();
        const names = listed.tools.map((tool) => tool.name).sort();
        expect(names, 'preview tools/list names exactly the seven served tools').toEqual([
          ...SERVED_TOOLS,
        ]);

        const saved = await preview.client.callTool({
          name: 'store_document',
          arguments: {
            title: `DOOR-018 reference flow ${marker}`,
            content: `A document the deployed preview door saved for ${marker}.`,
          },
        });
        const savedAnswer = answerOf(saved);
        const savedId = structuredContentOf(saved).documentId;
        expect(savedAnswer.isError, 'the preview door saves the document').toBeUndefined();
        expect(typeof savedId, 'store_document answers a documentId').toBe('string');
        expect(String(savedId).length, 'the documentId is a real id').toBeGreaterThan(0);

        const found = await preview.client.callTool({
          name: 'search_fts',
          arguments: { query: marker },
        });
        expect(
          structuredContentOf(found).totalResults,
          `search_fts finds the saved marker ${marker} once`
        ).toBe(1);

        const missing = await preview.client.callTool({
          name: 'search_fts',
          arguments: { query: absentToken },
        });
        expect(
          structuredContentOf(missing).totalResults,
          'search_fts finds nothing for a token that was never written'
        ).toBe(0);

        // ── the two refusals a public door owes, read as the exact HTTP answer.
        const unknownKey = await postJson(previewDoor.toString(), UNKNOWN_KEY, {
          jsonrpc: '2.0',
          id: 1,
          method: 'tools/list',
        });
        expect(unknownKey.status, `an unknown key answers 401: ${unknownKey.text}`).toBe(401);
        expect(
          refusalCodeOf(unknownKey.parsed),
          `an unknown key answers KEY_UNKNOWN: ${unknownKey.text}`
        ).toBe('KEY_UNKNOWN');

        const otherPath = await fetch(new URL('/anything-else', previewDoor).toString(), {
          method: 'GET',
        });
        const otherBody = await otherPath.text();
        expect(
          otherPath.status,
          `GET /anything-else answers 404, not a page: ${otherBody.slice(0, 120)}`
        ).toBe(404);
        expect(
          otherBody.toLowerCase(),
          'the unknown path answers the door, never a Cloudflare error page'
        ).not.toContain('cloudflare');
      } finally {
        await preview.client.close();
      }

      // ── production: an unknown key is refused, the imported key cannot write.
      const randomKey = `holo_${randomUUID().replaceAll('-', '')}`;
      const productionUnknown = await postJson(productionDoor.toString(), randomKey, {
        jsonrpc: '2.0',
        id: 1,
        method: 'tools/list',
      });
      expect(
        productionUnknown.status,
        `a random key against production answers 401: ${productionUnknown.text}`
      ).toBe(401);
      expect(
        refusalCodeOf(productionUnknown.parsed),
        `a random key against production answers KEY_UNKNOWN: ${productionUnknown.text}`
      ).toBe('KEY_UNKNOWN');

      const beforeWrite = documentsCount(null);
      const production = await connect(productionDoor.toString(), sharedKey());
      try {
        const refused = await production.client.callTool({
          name: 'store_document',
          arguments: {
            title: `DOOR-018 production refusal ${marker}`,
            content: `This write must never land in production: ${marker}.`,
          },
        });
        const refusedAnswer = answerOf(refused);
        expect(
          refusedAnswer.isError,
          `the shared key against production is refused: ${textOf(refused)}`
        ).toBe(true);
        const envelope = JSON.parse(textOf(refused)) as { code?: unknown };
        expect(
          envelope.code,
          `the production write is refused ${ARCHIVE_READ_ONLY}: ${textOf(refused)}`
        ).toBe(ARCHIVE_READ_ONLY);
        expect(
          refusedAnswer.structuredContent,
          'a refused write carries no stored document'
        ).toBeUndefined();
      } finally {
        await production.client.close();
      }
      const afterWrite = documentsCount(null);
      expect(afterWrite, 'production stores nothing: the count stays 0').toBe(0);
      expect(afterWrite, 'production stores nothing: the count did not move').toBe(beforeWrite);

      // ── the rollback targets: each environment's deployed and listed version.
      const previewVersion = recordVersion(PREVIEW_ENV);
      const productionVersion = recordVersion(null);
      expect(
        previewVersion.deployed,
        `preview deployments status names a deployed version:\n${previewVersion.output}`
      ).not.toBeNull();
      expect(
        previewVersion.newest,
        `preview versions list names its newest version:\n${previewVersion.output}`
      ).not.toBeNull();
      expect(
        previewVersion.deployed,
        'the preview version this proof ran against is the one versions list shows'
      ).toBe(previewVersion.newest);
      expect(
        productionVersion.deployed,
        `production deployments status names a deployed version:\n${productionVersion.output}`
      ).not.toBeNull();
      expect(
        productionVersion.newest,
        `production versions list names its newest version:\n${productionVersion.output}`
      ).not.toBeNull();
      expect(
        productionVersion.deployed,
        'the production version this proof ran against is the one versions list shows'
      ).toBe(productionVersion.newest);

      mkdirSync(EVIDENCE_DIR, { recursive: true });
      writeFileSync(
        EVIDENCE_FILE,
        `${JSON.stringify(
          {
            task: 'DOOR-018',
            capturedAt: new Date().toISOString(),
            marker,
            wranglerVersion: run(PACKAGE_DIR, WRANGLER_BIN, ['--version']).stdout.trim(),
            preview: {
              workerName: previewBlock?.name,
              doorUrl: previewDoor.toString(),
              clientName,
              currentVersionId: previewVersion.deployed,
              versionsListVersionId: previewVersion.newest,
            },
            production: {
              workerName: config.name,
              doorUrl: productionDoor.toString(),
              sharedClientName: SHARED_CLIENT_NAME,
              currentVersionId: productionVersion.deployed,
              versionsListVersionId: productionVersion.newest,
              documentsCount: afterWrite,
            },
          },
          null,
          2
        )}\n`,
        'utf8'
      );

      const evidence = JSON.parse(readFileSync(EVIDENCE_FILE, 'utf8')) as Record<string, unknown>;
      const recorded = versionIdsIn(evidence);
      expect(
        recorded.length,
        `the evidence JSON holds one currentVersionId per environment: ${JSON.stringify(recorded)}`
      ).toBe(2);
      for (const versionId of recorded) {
        expect(typeof versionId, 'each recorded version id is a string').toBe('string');
        expect(
          UUID.test(versionId as string),
          `each recorded version id is a 36-character UUID: ${String(versionId)}`
        ).toBe(true);
      }
      expect(recorded[0], 'the preview version is the deployed preview version').toBe(
        previewVersion.deployed
      );
      expect(recorded[1], 'the production version is the deployed production version').toBe(
        productionVersion.deployed
      );

      // ── what a reader of the log can check without ever seeing a key.
      process.stdout.write(
        [
          `DOOR-018-REFERENCE-FLOW preview ${previewDoor.host} tools=${SERVED_TOOLS.length} marker=${marker}`,
          `DOOR-018-REFERENCE-FLOW preview version ${String(previewVersion.deployed)}`,
          `DOOR-018-REFERENCE-FLOW production ${productionDoor.host} documents=${afterWrite} version ${String(productionVersion.deployed)}`,
          `DOOR-018-REFERENCE-FLOW evidence ${EVIDENCE_FILE}`,
          '',
        ].join('\n')
      );
    },
    CASE_TIMEOUT_MS
  );
});
