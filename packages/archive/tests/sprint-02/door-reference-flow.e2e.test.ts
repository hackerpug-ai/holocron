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
 *    key that was never issued answering HTTP 401 `KEY_UNKNOWN`.
 * 2. `TOOL-007-CRON-COMPLETES` — one document saved through the same door, its
 *    `embedding_jobs` row waiting for `complete`, that one row set back to
 *    `pending` through the real `wrangler d1 execute --remote --env preview`, and
 *    then no `/mcp` request at all while the every-minute cron is left to finish
 *    it again inside the PRD's 300 second bound.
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
 */

import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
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

/** A bearer that was never issued: the door must name it unknown. */
const UNKNOWN_KEY = 'holo_not-a-real-key';

/** The code a retired pre-split name answers (TOOL-001's `dispositions.ts`). */
const TOOL_RETIRED = 'TOOL_RETIRED';

/** The code a door answers an unknown key with (DOOR-006). */
const KEY_UNKNOWN = 'KEY_UNKNOWN';

/** The PRD's readiness bound: a save is embedded within five minutes. */
const READINESS_CEILING_MS = 300_000;

/** How often the job poll wakes up. Each wake is one real remote D1 read. */
const POLL_INTERVAL_MS = 10_000;

/** How long a freshly deployed Worker may take to answer from the new version. */
const PROPAGATION_CEILING_MS = 90_000;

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
    `holo clients issue ${name} --env ${PREVIEW_ENV} exited ${issued.status}\n${issued.stdout}${issued.stderr}`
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

/** One line of the run's own log, so a reader can check the flow without a key. */
function observe(line: string): void {
  process.stdout.write(`${line}\n`);
}

/**
 * Waits for the freshly deployed Worker to answer `tools/list` with the full
 * catalog, then leaves the connected session open for the flow.
 *
 * A `workers.dev` deploy is visible at the edge within seconds, but not always
 * at once, so a stale `7` is retried instead of being read as a permanent
 * failure. Every attempt is a real `/mcp` request to the deployed door.
 */
async function waitForCatalog(
  url: string,
  key: string,
  expected: number,
  ceilingMs: number
): Promise<{ session: DoorSession | null; names: string[]; attempts: number }> {
  const deadline = Date.now() + ceilingMs;
  let names: string[] = [];
  let attempts = 0;
  for (;;) {
    attempts += 1;
    let session: DoorSession | null = null;
    try {
      session = await connect(url, key);
      const listed = await session.client.listTools();
      names = listed.tools.map((tool) => tool.name);
      if (names.length === expected) return { session, names, attempts };
    } catch {
      names = [];
    }
    if (session !== null) await session.client.close().catch(() => undefined);
    if (Date.now() >= deadline) return { session: null, names, attempts };
    await delay(3_000);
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
      const rollbackTarget = deployedBefore.id as string;
      expect(UUID.test(rollbackTarget), `the recorded version is a UUID: ${rollbackTarget}`).toBe(
        true
      );

      writeEvidence({
        task: 'TOOL-007',
        capturedAt: new Date().toISOString(),
        marker,
        wranglerVersion: run(WRANGLER_BIN, ['--version']).stdout.trim(),
        preview: {
          workerName: previewBlock?.name,
          doorUrl: door.toString(),
          clientName,
          currentVersionId: rollbackTarget,
          versionsListNewestBeforeDeploy: listedBefore.id,
        },
      });

      // ── the deploy, then the version the environment runs after it.
      const deploy = deployPreview();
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

      // ── the door, once the new version answers, with the full catalog.
      const ready = await waitForCatalog(
        door.toString(),
        key,
        SERVED_TOOL_COUNT,
        PROPAGATION_CEILING_MS
      );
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
          `TOOL-007-REFERENCE-FLOW door=${door.host} marker=${marker} hits=${carrying.length} filtered=${String(filteredAnswer.totalResults)} retired=${String(retiredEnvelope.code)} badKey=${String(unknownKey.status)}/${String(refusalCodeOf(unknownKey.parsed))} rollback=${rollbackTarget} deployed=${deployedVersion} evidence=${EVIDENCE_FILE}`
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
});
