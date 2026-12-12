/**
 * CFW-007 — the production door's write lock.
 *
 * This file runs INSIDE workerd through `@cloudflare/vitest-pool-workers`
 * (`packages/archive/vitest.workers.config.ts`). It calls the Worker's own
 * `fetch` handler with the Worker's own local D1 and R2 — nothing is mocked:
 * the client rows are seeded by SQL with the same SHA-256 digest the operator
 * CLI stores (the CLI cannot run inside workerd), every document write goes
 * through the real `store_document` handler, and every count is read from D1.
 *
 * The proof is the pause CAP-CUT-01 reuses: with the Worker var `DOOR_MODE` set
 * to `read-only`, a caller that HOLDS the write scope is refused
 * `ARCHIVE_READ_ONLY` and stores nothing, while a caller that does not hold it
 * still gets the ordinary `KEY_SCOPE_MISSING` — the mode check runs after the
 * scope check. With the var unset the same call saves. Reads are never refused.
 *
 * The lock keys on `readOnlyHint: false` in the catalog, never on a list of
 * tool names, so `share_document`, `unshare_document` and `research_deliver`
 * are locked without another edit; the last case walks the catalog so a write
 * row added later is covered by the same proof.
 */
import { env } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import { catalog } from '../../src/door/catalog';
import worker from '../../src/index';

/** The Worker's env as `src/index.ts` declares it. */
type WorkerEnv = Parameters<typeof worker.fetch>[1];

/** The pause value the production var carries. */
const READ_ONLY = 'read-only';

/** The refusal code the pause answers with. */
const ARCHIVE_READ_ONLY = 'ARCHIVE_READ_ONLY';

/** The scope a write refusal names. */
const WRITE_SCOPE = 'archive:write';

/** The fixture's three client names. */
const WRITE_A = 'cfw007-write-a';
const READ_B = 'cfw007-read-b';
const FULL_A = 'cfw007-full-a';

/** The secrets whose SHA-256 hex the seeded rows store. Never printed. */
const WRITE_A_SECRET = 'holo_cfw007_write_a_secret';
const READ_B_SECRET = 'holo_cfw007_read_b_secret';
const FULL_A_SECRET = 'holo_cfw007_full_a_secret';

/** One `tools/call` answer as this file reads it. */
type ToolAnswer = {
  readonly isError?: boolean;
  readonly content?: readonly { readonly type?: string; readonly text?: string }[];
  readonly structuredContent?: Record<string, unknown>;
};

/** The document a locked call must never create. */
const LOCKED_TITLE = 'Locked write';
const LOCKED_CONTENT = 'A write the read-only door must refuse.';

/** The document the unlocked call saves. */
const SAVED_TITLE = 'Saved once the switch is flipped';
const SAVED_CONTENT = 'A write the live door accepts.';

/** The refusal envelope a `toolFailure` text item carries. */
type RefusalEnvelope = { readonly code?: string; readonly message?: string };

/** SHA-256 hex of a secret: the digest `client_keys.key_hash` stores. */
async function sha256Hex(secret: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(secret));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

/**
 * Seeds one client row by SQL. The digest is computed here exactly as the
 * operator CLI computes it and as `auth.ts` recomputes the presented bearer, so
 * the seeded row authenticates the same way an issued key does.
 */
async function seedClient(name: string, scopes: readonly string[], secret: string): Promise<void> {
  await env.DB.prepare(
    'INSERT INTO client_keys (clientId, name, scopes, key_hash, key_hint) VALUES (?, ?, ?, ?, ?)'
  )
    .bind(
      crypto.randomUUID(),
      name,
      JSON.stringify([...scopes]),
      await sha256Hex(secret),
      `holo_…${secret.slice(-4)}`
    )
    .run();
}

/** The Worker's env with `DOOR_MODE` overridden, exactly as the contract states it. */
function envWithMode(mode: string | undefined): WorkerEnv {
  return {
    ...(env as unknown as Record<string, unknown>),
    DOOR_MODE: mode,
  } as unknown as WorkerEnv;
}

/**
 * Reads the JSON-RPC message out of one door answer. The stateless transport
 * requires a client to accept both media types and then chooses the event
 * stream, so the body is one `data:` frame carrying the JSON message.
 */
function readMessage(text: string): unknown {
  const trimmed = text.trim();
  if (trimmed.startsWith('{')) return JSON.parse(trimmed);
  const frames = trimmed.split('\n').filter((line) => line.startsWith('data:'));
  const last = frames[frames.length - 1] ?? '';
  return JSON.parse(last.slice('data:'.length).trim());
}

/** One real `tools/call` through the Worker's own fetch handler. */
async function callTool(
  doorEnv: WorkerEnv,
  secret: string,
  name: string,
  args: Record<string, unknown>
): Promise<ToolAnswer> {
  const response = await worker.fetch(
    new Request('https://door.test/mcp', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        accept: 'application/json, text/event-stream',
        authorization: `Bearer ${secret}`,
      },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'tools/call',
        params: { name, arguments: args },
      }),
    }),
    doorEnv
  );
  const text = await response.text();
  expect(response.status, `tools/call ${name} answered ${response.status}: ${text}`).toBe(200);
  const body = readMessage(text) as {
    readonly result?: ToolAnswer;
    readonly error?: { readonly message?: string };
  };
  expect(body.error, `tools/call ${name} failed: ${text}`).toBeUndefined();
  return body.result ?? {};
}

/** The named refusal a locked or unscoped answer carries. */
function refusalOf(answer: ToolAnswer): RefusalEnvelope {
  const text = answer.content?.[0]?.text ?? '{}';
  try {
    return JSON.parse(text) as RefusalEnvelope;
  } catch {
    return {};
  }
}

/** `SELECT count(*) FROM documents` — the row count the pause must not move. */
async function documentsCount(): Promise<number> {
  const row = await env.DB.prepare('SELECT count(*) AS n FROM documents').first<{ n: number }>();
  return row?.n ?? 0;
}

/**
 * The Worker's own `wrangler.jsonc` text. The lane reads it in Node and hands
 * it into workerd as the `WRANGLER_JSONC` binding, because workerd has no
 * filesystem: this is the real file, not a restated copy.
 */
function wranglerJsoncText(): string {
  const bound = (env as unknown as { readonly WRANGLER_JSONC?: unknown }).WRANGLER_JSONC;
  return typeof bound === 'string' ? bound : '';
}

/** Strips JSONC comments so the Worker's own config parses as JSON. */
function stripJsoncComments(text: string): string {
  let out = '';
  let inString = false;
  let inLine = false;
  let inBlock = false;
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index] ?? '';
    const next = text[index + 1] ?? '';
    if (inLine) {
      if (char === '\n') {
        inLine = false;
        out += char;
      }
      continue;
    }
    if (inBlock) {
      if (char === '*' && next === '/') {
        inBlock = false;
        index += 1;
      }
      continue;
    }
    if (inString) {
      out += char;
      if (char === '\\') {
        out += next;
        index += 1;
      } else if (char === '"') {
        inString = false;
      }
      continue;
    }
    if (char === '"') {
      inString = true;
      out += char;
      continue;
    }
    if (char === '/' && next === '/') {
      inLine = true;
      index += 1;
      continue;
    }
    if (char === '/' && next === '*') {
      inBlock = true;
      index += 1;
      continue;
    }
    out += char;
  }
  return out.replace(/,\s*([}\]])/g, '$1');
}

const FIXTURE_ID = '00000000-0000-4000-8000-000000000000';

/** Valid request arguments let the MCP SDK reach the door's admission check. */
const WRITE_ARGS: Readonly<Record<string, Record<string, unknown>>> = {
  store_document: { title: LOCKED_TITLE, content: LOCKED_CONTENT },
  update_document: { documentId: FIXTURE_ID, title: LOCKED_TITLE },
  share_document: { documentId: FIXTURE_ID },
  unshare_document: { documentId: FIXTURE_ID },
  deep_research: { topic: 'Read-only test' },
  quick_research: { topic: 'Read-only test' },
  deep_research_control: { sessionId: FIXTURE_ID, action: 'cancel' },
  research_deliver: {
    deliveryId: 'cfw007-delivery',
    localRunId: 'cfw007-run',
    document: { title: LOCKED_TITLE, content: LOCKED_CONTENT },
    sources: [],
    figures: [],
  },
};

describe('CFW-007 write lock', () => {
  it('CFW-007-WRITE-LOCK refuses every readOnlyHint:false row on the read-only door and saves once the var is unset', async () => {
    // The migrated_local_d1 fixture: an empty documents table and named clients
    // whose digests are the ones the operator CLI would store.
    expect(await documentsCount()).toBe(0);
    await seedClient(WRITE_A, ['archive:read', 'archive:write'], WRITE_A_SECRET);
    await seedClient(READ_B, ['archive:read'], READ_B_SECRET);
    const lockedRows = catalog.filter((row) => row.annotations.readOnlyHint === false);
    const writeScopes = [...new Set(lockedRows.map((row) => row.scope))];
    await seedClient(FULL_A, writeScopes, FULL_A_SECRET);

    const readOnly = envWithMode(READ_ONLY);

    // TC-1 — a write-scoped key under read-only is refused and stores nothing.
    const refused = await callTool(readOnly, WRITE_A_SECRET, 'store_document', {
      title: LOCKED_TITLE,
      content: LOCKED_CONTENT,
    });
    const refusedEnvelope = refusalOf(refused);
    console.log(`CFW-007-WRITE-LOCK write-a refusal: ${JSON.stringify(refusedEnvelope)}`);
    expect(refused.isError).toBe(true);
    expect(refusedEnvelope.code).toBe(ARCHIVE_READ_ONLY);
    expect(refusedEnvelope.message ?? '').toMatch(/not live yet/i);
    expect(refused.structuredContent).toBeUndefined();
    const afterRefusal = await documentsCount();
    console.log(`CFW-007-WRITE-LOCK documents after the refused save: ${afterRefusal}`);
    expect(afterRefusal).toBe(0);

    // TC-2 — a read-only key under read-only still gets the scope refusal, so
    // the mode check cannot have been moved in front of the scope check.
    const unscoped = await callTool(readOnly, READ_B_SECRET, 'store_document', {
      title: LOCKED_TITLE,
      content: LOCKED_CONTENT,
    });
    const unscopedEnvelope = refusalOf(unscoped);
    console.log(`CFW-007-WRITE-LOCK read-b refusal: ${JSON.stringify(unscopedEnvelope)}`);
    expect(unscoped.isError).toBe(true);
    expect(unscopedEnvelope.code).toBe('KEY_SCOPE_MISSING');
    expect(unscopedEnvelope.message ?? '').toContain(WRITE_SCOPE);

    // TC-3 — with the var unset the same call saves, and the count moves to 1.
    const saved = await callTool(envWithMode(undefined), WRITE_A_SECRET, 'store_document', {
      title: SAVED_TITLE,
      content: SAVED_CONTENT,
    });
    const savedDocumentId = saved.structuredContent?.documentId;
    console.log(`CFW-007-WRITE-LOCK saved documentId: ${String(savedDocumentId)}`);
    expect(saved.isError).toBeUndefined();
    expect(typeof savedDocumentId).toBe('string');
    const afterSave = await documentsCount();
    console.log(`CFW-007-WRITE-LOCK documents after the accepted save: ${afterSave}`);
    expect(afterSave).toBe(1);

    // TC-4 — every catalog row marked readOnlyHint:false answers the pause when
    // a fully scoped key calls it. A new write tool needs an explicit fixture.
    const lockedNames = lockedRows.map((row) => row.name).sort();
    console.log(`CFW-007-WRITE-LOCK locked rows: ${lockedNames.join(', ')}`);
    expect(lockedNames).toContain('store_document');
    expect(lockedNames).toContain('share_document');
    expect(lockedNames).toContain('unshare_document');
    expect(lockedNames).toContain('research_deliver');
    for (const row of lockedRows) {
      const args = WRITE_ARGS[row.name];
      if (!args) throw new Error(`Missing read-only test arguments for ${row.name}`);
      const answer = await callTool(readOnly, FULL_A_SECRET, row.name, args);
      const envelope = refusalOf(answer);
      console.log(`CFW-007-WRITE-LOCK ${row.name}: ${JSON.stringify(envelope)}`);
      expect(answer.isError, `${row.name} must be refused on the read-only door`).toBe(true);
      expect(envelope.code, `${row.name} must answer ${ARCHIVE_READ_ONLY}`).toBe(ARCHIVE_READ_ONLY);
    }
    expect(await documentsCount()).toBe(1);

    // TC-5 — reads are unchanged: search_fts still answers on the read-only door.
    const searched = await callTool(readOnly, WRITE_A_SECRET, 'search_fts', { query: 'locked' });
    console.log(`CFW-007-WRITE-LOCK search_fts: ${JSON.stringify(searched.structuredContent)}`);
    expect(searched.isError).toBeUndefined();
    expect(typeof searched.structuredContent?.totalResults).toBe('number');

    // TC-6 — production carries the pause and preview does not.
    const parsed = JSON.parse(stripJsoncComments(wranglerJsoncText())) as {
      readonly vars?: Record<string, unknown>;
      readonly env?: { readonly preview?: { readonly vars?: Record<string, unknown> } };
    };
    console.log(`CFW-007-WRITE-LOCK production vars: ${JSON.stringify(parsed.vars)}`);
    console.log(`CFW-007-WRITE-LOCK preview vars: ${JSON.stringify(parsed.env?.preview?.vars)}`);
    expect(parsed.vars?.DOOR_MODE).toBe(READ_ONLY);
    expect(parsed.env?.preview?.vars).toBeDefined();
    expect(parsed.env?.preview?.vars?.DOOR_MODE).toBeUndefined();
  });
});
