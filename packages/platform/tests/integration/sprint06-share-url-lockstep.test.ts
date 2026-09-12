/**
 * MCP-005 / T-READ-024 — the no-drift lockstep proof against the real wire.
 *
 * The promise (`tools/list` description) and the behaviour (`tools/call
 * share_document`'s returned shareUrl) must be ONE value: both derive from
 * PUBLIC_DOCS_ORIGIN (src/public-docs.ts). This file asserts that over the
 * REAL in-process Hono MCP gateway (createHonoApp -> POST /mcp) against REAL
 * Postgres — initialize, then tools/list, then tools/call.
 *
 * STRING-ONLY by contract: no request is ever made to docs.holocrnlib.com.
 * The property under test is that two strings derive from one source; a
 * network hop adds zero signal and would turn Cloudflare outages, DNS and
 * CF Access into red CI builds.
 *
 * Run (seeded corpus v19 is the hard precondition — `pnpm seed:e2e --reset --json`):
 *   PLATFORM_IT=1 DATABASE_URL=postgres://127.0.0.1:5432/holocron_nonprod \
 *     pnpm exec vitest run --project integration packages/platform/tests/integration/sprint06-share-url-lockstep.test.ts
 */
import { describe, expect, it } from 'vitest';
import { isOriginShareToken as readerIsOriginShareToken } from '../../../docs-reader/src/reader.ts';
import { isOriginShareToken as webIsOriginShareToken } from '../../../web/lib/share-token.ts';
import { createHonoApp } from '../../src/http/hono-app';
import {
  buildPublicShareUrl,
  PUBLIC_DOCS_ORIGIN,
  SHARE_DOCUMENT_DESCRIPTION,
} from '../../src/public-docs';
import { PLATFORM_IT } from './service/harness';

const itLive = PLATFORM_IT ? it : it.skip;

// Handed from AC-1's real wire call to AC-2 (vitest runs cases in file order).
let ac2Token = '';
let ac2ShareUrl = '';

const KEYS = { rn: 'sprint06-lockstep-rn', mcp: 'sprint06-lockstep-key' };

// Seeded revocable fixture (PLAT-012, seed v19, document 19) — public with
// share_token `share-e2e-revoked`, so AC-1's share is the idempotent branch
// and AC-3's unshare-then-share takes the REAL mint branch.
const DOC_ID = '00000000-0000-4000-8000-b00000000013';
const SEEDED_TOKEN = 'share-e2e-revoked';
const SHAPE_RE = /^https:\/\/docs\.holocrnlib\.com\/d\/[A-Za-z0-9_-]+$/;
const CHAT_PUNCTUATION = ['.', ')', '>', ',', ';'];

type RpcEnvelope = {
  result?: {
    isError?: boolean;
    structuredContent?: Record<string, unknown>;
    content?: Array<{ text?: string }>;
    tools?: Array<{ name?: string; description?: string }>;
  };
  error?: { code?: number | string; message?: string };
};

const app = createHonoApp({ keys: KEYS });

async function rpc(method: string, params: Record<string, unknown>): Promise<RpcEnvelope> {
  const call = await app.request('/mcp', {
    method: 'POST',
    headers: {
      authorization: `Bearer ${KEYS.mcp}`,
      'content-type': 'application/json',
      accept: 'application/json, text/event-stream',
    },
    body: JSON.stringify({ jsonrpc: '2.0', id: Date.now(), method, params }),
  });
  const raw = await call.text();
  expect(call.status, `POST /mcp ${method} -> HTTP ${call.status}: ${raw.slice(0, 200)}`).toBe(200);
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    // SSE envelope: the JSON-RPC response rides a data: line.
    const payloads: RpcEnvelope[] = [];
    for (const line of raw.split('\n')) {
      const trimmed = line.trim();
      if (!trimmed.startsWith('data:')) continue;
      try {
        payloads.push(JSON.parse(trimmed.slice('data:'.length).trim()) as RpcEnvelope);
      } catch {
        // progress comments and keep-alives are not JSON-RPC payloads
      }
    }
    const withPayload = [...payloads]
      .reverse()
      .find((candidate) => candidate.result !== undefined || candidate.error !== undefined);
    expect(
      withPayload,
      `SSE stream from POST /mcp ${method} carried no JSON-RPC result: ${raw.slice(0, 300)}`
    ).toBeDefined();
    return withPayload as RpcEnvelope;
  }
  return parsed as RpcEnvelope;
}

/** initialize (defensive — the gateway is stateless), then the named call. */
async function mcpCall(
  name: string,
  args: Record<string, unknown>
): Promise<{ isError: boolean; structured: Record<string, unknown>; text: string }> {
  await rpc('initialize', {
    protocolVersion: '2025-11-25',
    capabilities: {},
    clientInfo: { name: 'sprint06-share-url-lockstep', version: '1' },
  });
  const envelope = await rpc('tools/call', { name, arguments: args });
  const result = envelope.result;
  expect(result, `tools/call ${name} omitted result`).toBeDefined();
  const text = result?.content?.[0]?.text ?? '';
  let structured = result?.structuredContent ?? {};
  if (!structured || Object.keys(structured).length === 0) {
    try {
      structured = JSON.parse(text) as Record<string, unknown>;
    } catch {
      structured = {};
    }
  }
  return { isError: Boolean(result?.isError), structured, text };
}

describe('MCP-005 share-URL lockstep (real Postgres + real MCP gateway)', () => {
  itLive(
    'MCP-005 AC-1: the served share_document description and the returned shareUrl name one origin',
    async () => {
      // The SERVED promise: the live tools/list entry, not a local import.
      await rpc('initialize', {
        protocolVersion: '2025-11-25',
        capabilities: {},
        clientInfo: { name: 'sprint06-share-url-lockstep', version: '1' },
      });
      const listing = await rpc('tools/list', {});
      const served = listing.result?.tools?.find((tool) => tool?.name === 'share_document');
      expect(served, 'tools/list did not serve a share_document entry').toBeDefined();
      const description = served?.description ?? '';
      expect(
        description.length,
        'the served share_document description is empty — the comparison has nothing to disagree with'
      ).toBeGreaterThan(0);

      // The RETURNED behaviour: a real mint/share over the same wire.
      const shared = await mcpCall('share_document', { documentId: DOC_ID });
      expect(
        `${shared.text} ${JSON.stringify(shared.structured)}`,
        `share_document failed (isError:${shared.isError}) — reseed the corpus: pnpm seed:e2e --reset --json`
      ).not.toMatch(/NOT_FOUND/);
      expect(shared.isError, `share_document failed: ${shared.text.slice(0, 200)}`).toBe(false);
      const shareUrl = String(shared.structured.shareUrl ?? '');
      expect(
        shareUrl.length,
        `empty shareUrl: ${shared.text.slice(0, 200)}`
      ).toBeGreaterThanOrEqual(1);

      // ONE origin, three ways: parsed from the SERVED description, parsed
      // from the RETURNED shareUrl, and the single source constant — the
      // T-READ-024 no-drift contract, 1 strict equality plus the literal.
      const descriptionOrigin = /https:\/\/[^/\s]+/.exec(description)?.[0] ?? '';
      const shareUrlOrigin = new URL(shareUrl).origin;
      expect(descriptionOrigin).toBe(shareUrlOrigin);
      expect(shareUrlOrigin).toBe(PUBLIC_DOCS_ORIGIN);
      // Both wire values are the derived const's value, not lookalike strings.
      expect(description).toBe(SHARE_DOCUMENT_DESCRIPTION);
      const shareToken = String(shared.structured.shareToken ?? '');
      expect(shareUrl).toBe(buildPublicShareUrl(shareToken));
      expect(shareUrl.startsWith(`${PUBLIC_DOCS_ORIGIN}/d/`)).toBe(true);

      ac2ShareUrl = shareUrl;
      ac2Token = shareToken;
    },
    30_000
  );

  itLive(
    'MCP-005 AC-2: a freshly minted token satisfies both grammars, the documented shape, and chat-client punctuation',
    async () => {
      // The token minted by the same real wire call in AC-1.
      expect(
        ac2Token.length,
        'AC-1 did not leave a minted shareToken — run the AC-1 case first (vitest runs cases in order)'
      ).toBeGreaterThanOrEqual(1);

      expect(ac2ShareUrl).toMatch(SHAPE_RE);

      // Both real modules accept it — 2 of 2. No stubs: these are the actual
      // grammar modules the web public tree and the incumbent reader ship.
      expect(webIsOriginShareToken(ac2Token)).toBe(true);
      expect(readerIsOriginShareToken(ac2Token)).toBe(true);

      // The token draws only from [A-Za-z0-9-] and carries no character a
      // chat client would swallow: each punctuation-appended variant is
      // REJECTED by BOTH grammars rather than silently accepted.
      expect(ac2Token).toMatch(/^[A-Za-z0-9-]+$/);
      for (const punctuation of CHAT_PUNCTUATION) {
        expect(webIsOriginShareToken(`${ac2Token}${punctuation}`)).toBe(false);
        expect(readerIsOriginShareToken(`${ac2Token}${punctuation}`)).toBe(false);
      }
    },
    30_000
  );

  itLive(
    'MCP-005 AC-3: unshare then share mints a new token rather than replaying the old one',
    async () => {
      // Withdraw first: sharing a still-public document returns the EXISTING
      // token (executor's idempotent branch) and no mint is exercised at all.
      const unshared = await mcpCall('unshare_document', { documentId: DOC_ID });
      expect(unshared.isError, `unshare_document failed: ${unshared.text.slice(0, 200)}`).toBe(
        false
      );
      expect(unshared.structured).toEqual({ documentId: DOC_ID, isPublic: false });
      expect(Object.hasOwn(unshared.structured, 'shareToken')).toBe(false);
      expect(Object.hasOwn(unshared.structured, 'shareUrl')).toBe(false);

      // Re-share: the executor's REAL mint branch must produce a fresh
      // mcp-<uuid>, not a replay of the seeded token.
      const reshared = await mcpCall('share_document', { documentId: DOC_ID });
      expect(reshared.isError, `re-share failed: ${reshared.text.slice(0, 200)}`).toBe(false);
      const shareToken = String(reshared.structured.shareToken ?? '');
      expect(shareToken).toMatch(
        /^mcp-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
      );
      expect(shareToken).not.toBe(SEEDED_TOKEN);
      expect(shareToken.length).toBeGreaterThan(0);
      expect(reshared.structured.shareUrl).not.toBeNull();
      expect(String(reshared.structured.shareUrl)).toBe(buildPublicShareUrl(shareToken));
    },
    30_000
  );
});
