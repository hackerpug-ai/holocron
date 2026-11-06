/**
 * DOOR-012 — the door serves `share_document` and `unshare_document` from D1.
 *
 * Everything here is real: `createLocalArchive()` migrates a run-scoped local
 * D1, `holo clients issue --local` writes the two client rows through the real
 * operator CLI, `startDoor()` boots the package's Worker with the real
 * `wrangler dev` on that same state directory, and every tool call goes over
 * Streamable HTTP through the official MCP SDK client. D1 is read only through
 * `d1Rows()` with a `SELECT`; every share-state change goes through the door.
 * The link itself is never opened: no reader serves cloud-archive tokens in
 * this sprint (CAP-SHAR-01's purge hop belongs to the sprint that attaches the
 * public reader to the cloud archive).
 *
 * The one proof, `DOOR-012-SHARE-UNSHARE`, walks AC-1's three cases, each
 * against its own `Share target` saved through `store_document` as
 * `share-agent`:
 *
 * 1. A share answers exactly `{documentId, isPublic true, shareToken,
 *    shareUrl}` with `shareUrl` equal to the top-level `PUBLIC_DOCS_ORIGIN` in
 *    `wrangler.jsonc` + `/d/` + the token; a second share keeps the token;
 *    `get_document` reads it all back with `writer` still `share-agent`.
 * 2. An unshare answers exactly `{documentId, isPublic false}`; the read-back
 *    shows `shareToken` null and `shareUrl` null; the next share mints a
 *    different token.
 * 3. A key without `share:manage` is refused `KEY_SCOPE_MISSING` naming the
 *    scope on both tools and changes nothing; an unknown id is `NOT_FOUND`.
 *
 * The `tools/list` assertions deep-equal the committed pre-split capture
 * DOOR-001 recorded (`tests/harness/pre-split/tools.json`), so the door's two
 * `inputSchema` objects can never drift from the device's shapes. They sit
 * AFTER the behavioral calls so a catalog without the share rows fails this
 * file at the first share call — the RED the TDD flow requires.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Client } from '@modelcontextprotocol/sdk/client/index.js';
import type { CallToolRequest } from '@modelcontextprotocol/sdk/types.js';
import { describe, expect, it } from 'vitest';
import { connectClient, createLocalArchive, startDoor } from '../harness/door-harness';
import { d1Rows, holo } from '../harness/holo-cli';

/** A Worker boot, two CLI issues, three saves and a dozen share calls. */
const CASE_TIMEOUT_MS = 240_000;

/** The title every case saves its own copy of, verbatim. */
const SHARE_TARGET = 'Share target';

/** The sentence every `Share target` carries as its content. */
const SHARE_TARGET_CONTENT = 'The semaphored link to this target opens once and dies alone.';

/** An id that names no document. */
const UNKNOWN_DOCUMENT_ID = '00000000-0000-4000-8000-000000000000';

/** The token shape a share mints: `mcp-` plus one UUID. */
const MINTED_TOKEN = /^mcp-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** A 4-character id guard: never interpolate an unchecked value into a SELECT. */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** This test file's own directory, the anchor the config and capture resolve from. */
const HERE = path.dirname(fileURLToPath(import.meta.url));

/** One entry of the committed pre-split capture DOOR-001 recorded. */
type PreSplitTool = {
  readonly name: string;
  readonly description: string;
  readonly inputSchema: Record<string, unknown>;
  readonly outputSchema: unknown;
};

/** The schema oracle: 49 pre-split tools the device served, read once at load. */
const PRE_SPLIT_TOOLS = JSON.parse(
  readFileSync(path.join(HERE, '..', 'harness', 'pre-split', 'tools.json'), 'utf8')
) as readonly PreSplitTool[];

/**
 * The top-level `PUBLIC_DOCS_ORIGIN` of `wrangler.jsonc`, read as text: the
 * first occurrence is the top-level var `wrangler dev` serves. Never hardcoded.
 */
function publicDocsOrigin(): string {
  const raw = readFileSync(path.join(HERE, '..', '..', 'wrangler.jsonc'), 'utf8');
  const match = raw.match(/"PUBLIC_DOCS_ORIGIN"\s*:\s*"([^"]+)"/);
  expect(match, 'wrangler.jsonc declares PUBLIC_DOCS_ORIGIN').not.toBeNull();
  return (match as RegExpMatchArray)[1] as string;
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
  expect(issued.status, `holo clients issue ${name} failed: ${issued.stderr}`).toBe(0);
  return issuedSecret(issued.stdout);
}

/** A `callTool` answer as this file reads it. The SDK's return type is a union. */
type CallToolAnswer = {
  readonly content?: readonly { readonly type?: string; readonly text?: string }[];
  readonly structuredContent?: Record<string, unknown>;
  readonly isError?: boolean;
};

/** Reads a `callTool` return as its answer shape. The SDK answers a union. */
function answerOf(result: unknown): CallToolAnswer {
  return result as CallToolAnswer;
}

/** The `structuredContent` an object-shaped tool result carries, or a named failure. */
function structuredContentOf(result: unknown): Record<string, unknown> {
  const value = answerOf(result).structuredContent;
  expect(value, 'the result carries structuredContent').toBeDefined();
  if (value === undefined) throw new Error('unreachable: structuredContent was undefined');
  return value;
}

/** The text items of one tool result, as the SDK answered them. */
function itemsOf(result: unknown): readonly { readonly type?: string; readonly text?: string }[] {
  return answerOf(result).content ?? [];
}

/** The text of one tool result's text items, concatenated. */
function textOf(result: unknown): string {
  return itemsOf(result)
    .map((item) => (item.type === 'text' ? (item.text ?? '') : ''))
    .join('');
}

/** The `inputSchema` of one listed tool, or a named failure. */
function schemaOf(
  tools: readonly { name: string; inputSchema: unknown }[],
  name: string
): Record<string, unknown> {
  const tool = tools.find((candidate) => candidate.name === name);
  expect(tool, `tools/list names ${name}`).toBeDefined();
  return (tool as { inputSchema: Record<string, unknown> }).inputSchema;
}

/** One pre-split capture entry by name, or a named failure. */
function preSplitTool(name: string): PreSplitTool {
  const entry = PRE_SPLIT_TOOLS.find((candidate) => candidate.name === name);
  expect(entry, `the pre-split capture DOOR-001 recorded names ${name}`).toBeDefined();
  return entry as PreSplitTool;
}

/** A refusal envelope decoded from a tool result's text, or a named failure. */
function refusalOf(result: unknown): {
  readonly code?: unknown;
  readonly message?: unknown;
  readonly action?: unknown;
} {
  const text = textOf(result);
  expect(text, 'the refusal text is not empty').not.toBe('');
  try {
    return JSON.parse(text) as {
      readonly code?: unknown;
      readonly message?: unknown;
      readonly action?: unknown;
    };
  } catch {
    throw new Error(`the refusal text is not JSON: ${text}`);
  }
}

/**
 * One `callTool`, retried once on a connection-level failure.
 *
 * The retry is safe because a reset means the server never received the
 * request — `door.logs()` at a reproduction shows no request line for the
 * failed call — so the retry cannot double-apply a write. A business failure
 * is an `isError` result, never an exception, so it is never retried here. The
 * same client retries: the SDK opens a fresh socket per fetch.
 */
async function callToolWithRetry(
  client: Client,
  params: CallToolRequest['params']
): Promise<ReturnType<Client['callTool']>> {
  try {
    return await client.callTool(params);
  } catch (err) {
    const causeCode = (err as { cause?: { code?: string } }).cause?.code;
    const message = err instanceof Error ? err.message : '';
    const transportLevel =
      message === 'fetch failed' ||
      causeCode === 'ECONNRESET' ||
      causeCode === 'ECONNREFUSED' ||
      causeCode === 'ECONNABORTED' ||
      causeCode === 'ETIMEDOUT' ||
      /socket hang up/i.test(message);
    if (!transportLevel) throw err;
    return await client.callTool(params);
  }
}

describe('DOOR-012 — share_document and unshare_document served from D1', () => {
  it(
    'DOOR-012-SHARE-UNSHARE mints one stable link, withdraws it for good, and refuses a key without share:manage',
    async () => {
      const origin = publicDocsOrigin();
      const archive = await createLocalArchive();
      let door: Awaited<ReturnType<typeof startDoor>> | undefined;
      try {
        const shareAgent = issueClient(
          archive.persistTo,
          'share-agent',
          'archive:read,archive:write,share:manage,research:request'
        );
        const shareFulcrum = issueClient(
          archive.persistTo,
          'share-fulcrum',
          'archive:read,research:operate'
        );

        door = await startDoor({ persistTo: archive.persistTo });
        const agent = await connectClient(door.url, shareAgent);
        let fulcrum: Awaited<ReturnType<typeof connectClient>> | undefined;
        try {
          // Each case saves its own `Share target` through the door, so no
          // case depends on another's share state.
          const saveShareTarget = async (): Promise<string> => {
            const saved = await callToolWithRetry(agent, {
              name: 'store_document',
              arguments: { title: SHARE_TARGET, content: SHARE_TARGET_CONTENT },
            });
            expect(saved.isError, 'the fixture save is not an error').not.toBe(true);
            const savedId = structuredContentOf(saved).documentId;
            expect(typeof savedId, 'the fixture save answers a documentId').toBe('string');
            if (typeof savedId !== 'string' || !UUID.test(savedId)) {
              throw new Error(`store_document returned a non-uuid id: ${String(savedId)}`);
            }
            return savedId;
          };

          // ── Case 1: one share, one stable link, kept by a second share. ──
          const doc1 = await saveShareTarget();
          const firstShare = await callToolWithRetry(agent, {
            name: 'share_document',
            arguments: { documentId: doc1 },
          });
          console.log(`[DOOR-012] first share -> ${JSON.stringify(firstShare)}`);
          expect(firstShare.isError, 'the first share is not an error').not.toBe(true);
          const firstContent = structuredContentOf(firstShare);
          expect(Object.keys(firstContent).sort(), 'the share answers exactly 4 keys').toEqual([
            'documentId',
            'isPublic',
            'shareToken',
            'shareUrl',
          ]);
          expect(firstContent.documentId, 'the share names the document asked for').toBe(doc1);
          expect(firstContent.isPublic, 'the share answers isPublic true').toBe(true);
          const token1 = firstContent.shareToken;
          expect(typeof token1, 'the share answers a string shareToken').toBe('string');
          expect(String(token1).length, 'the shareToken is not empty').toBeGreaterThan(0);
          expect(String(token1), 'the shareToken is a minted mcp-<uuid>').toMatch(MINTED_TOKEN);
          const url1 = firstContent.shareUrl;
          expect(typeof url1, 'the share answers a string shareUrl').toBe('string');
          expect(url1, 'shareUrl equals the PUBLIC_DOCS_ORIGIN var + /d/ + the token').toBe(
            `${origin}/d/${String(token1)}`
          );

          const secondShare = await callToolWithRetry(agent, {
            name: 'share_document',
            arguments: { documentId: doc1 },
          });
          console.log(`[DOOR-012] second share -> ${JSON.stringify(secondShare)}`);
          expect(secondShare.isError, 'the second share is not an error').not.toBe(true);
          const secondContent = structuredContentOf(secondShare);
          expect(secondContent.shareToken, 'the second share keeps the same shareToken').toBe(
            token1
          );
          expect(secondContent.shareUrl, 'the second share keeps the same shareUrl').toBe(url1);
          expect(
            Object.keys(secondContent).sort(),
            'the second share answers the same 4 keys'
          ).toEqual(['documentId', 'isPublic', 'shareToken', 'shareUrl']);

          const read1 = await callToolWithRetry(agent, {
            name: 'get_document',
            arguments: { documentId: doc1 },
          });
          console.log(`[DOOR-012] get_document after share -> ${JSON.stringify(read1)}`);
          expect(read1.isError, 'the read-back is not an error').not.toBe(true);
          const read1Content = structuredContentOf(read1);
          expect(read1Content.isPublic, 'the document is now public').toBe(true);
          expect(read1Content.shareToken, 'the read-back carries the same token').toBe(token1);
          expect(read1Content.shareUrl, 'the read-back carries the same URL').toBe(url1);
          expect(read1Content.writer, 'the creation writer is unchanged').toBe('share-agent');

          // D1 holds the share the door wrote: the token came from the row,
          // not from thin air, and writer_client_id is untouched.
          const agentRows = d1Rows(archive.persistTo, 'SELECT clientId FROM client_keys');
          const row1 = d1Rows(
            archive.persistTo,
            `SELECT is_public, share_token, writer_client_id FROM documents WHERE id = '${doc1}'`
          );
          console.log(`[DOOR-012] documents row after share -> ${JSON.stringify(row1)}`);
          expect(Number(row1[0]?.is_public), 'the row is_public is 1').toBe(1);
          expect(row1[0]?.share_token, 'the row holds the answered token').toBe(token1);
          const writerBeforeShares = row1[0]?.writer_client_id;
          expect(writerBeforeShares, 'the row names a creation writer').toBeDefined();
          expect(
            agentRows.some((row) => row.clientId === writerBeforeShares),
            'the creation writer is the share-agent client row'
          ).toBe(true);

          // ── Case 2: the unshare withdraws the link for good. ──
          const doc2 = await saveShareTarget();
          const preShare = await callToolWithRetry(agent, {
            name: 'share_document',
            arguments: { documentId: doc2 },
          });
          expect(preShare.isError, 'the case-2 pre-share is not an error').not.toBe(true);
          const keptToken = structuredContentOf(preShare).shareToken;
          expect(typeof keptToken, 'the case-2 pre-share answers a token').toBe('string');

          const unshare = await callToolWithRetry(agent, {
            name: 'unshare_document',
            arguments: { documentId: doc2 },
          });
          console.log(`[DOOR-012] unshare -> ${JSON.stringify(unshare)}`);
          expect(unshare.isError, 'the unshare is not an error').not.toBe(true);
          const unshareContent = structuredContentOf(unshare);
          expect(Object.keys(unshareContent).sort(), 'the unshare answers exactly 2 keys').toEqual([
            'documentId',
            'isPublic',
          ]);
          expect(unshareContent.documentId, 'the unshare names the document').toBe(doc2);
          expect(unshareContent.isPublic, 'the unshare answers isPublic false').toBe(false);
          expect(
            Object.hasOwn(unshareContent, 'shareToken'),
            'the unshare answer carries no shareToken key'
          ).toBe(false);

          const read2 = await callToolWithRetry(agent, {
            name: 'get_document',
            arguments: { documentId: doc2 },
          });
          console.log(`[DOOR-012] get_document after unshare -> ${JSON.stringify(read2)}`);
          expect(read2.isError, 'the post-unshare read is not an error').not.toBe(true);
          const read2Content = structuredContentOf(read2);
          expect(read2Content.isPublic, 'the document is private again').toBe(false);
          expect(read2Content.shareToken, 'the read-back shows shareToken null').toBeNull();
          expect(read2Content.shareUrl, 'the read-back shows shareUrl null').toBeNull();

          const row2 = d1Rows(
            archive.persistTo,
            `SELECT is_public, share_token, writer_client_id FROM documents WHERE id = '${doc2}'`
          );
          console.log(`[DOOR-012] documents row after unshare -> ${JSON.stringify(row2)}`);
          expect(Number(row2[0]?.is_public), 'the row is_public is back to 0').toBe(0);
          expect(row2[0]?.share_token, 'the row token is cleared in D1').toBeNull();
          expect(row2[0]?.writer_client_id, 'the unshare does not touch writer_client_id').toBe(
            writerBeforeShares
          );

          const postShare = await callToolWithRetry(agent, {
            name: 'share_document',
            arguments: { documentId: doc2 },
          });
          console.log(`[DOOR-012] share after unshare -> ${JSON.stringify(postShare)}`);
          expect(postShare.isError, 'the share after the unshare is not an error').not.toBe(true);
          const postContent = structuredContentOf(postShare);
          const token2 = postContent.shareToken;
          expect(typeof token2, 'the re-share answers a string shareToken').toBe('string');
          expect(token2, 'the re-share mints a token different from the first one').not.toBe(
            keptToken
          );
          expect(postContent.shareUrl, 'the re-share URL is the var + /d/ + the new token').toBe(
            `${origin}/d/${String(token2)}`
          );

          // ── Case 3: a key without share:manage changes nothing; an unknown
          // id is NOT_FOUND. ──
          const doc3 = await saveShareTarget();
          fulcrum = await connectClient(door.url, shareFulcrum);
          const fulcrumShare = await callToolWithRetry(fulcrum, {
            name: 'share_document',
            arguments: { documentId: doc3 },
          });
          console.log(`[DOOR-012] share-fulcrum share -> ${JSON.stringify(fulcrumShare)}`);
          expect(fulcrumShare.isError, 'the fulcrum share is an error').toBe(true);
          expect(
            fulcrumShare.structuredContent,
            'the refusal carries no structuredContent'
          ).toBeUndefined();
          const fulcrumShareRefusal = refusalOf(fulcrumShare);
          expect(fulcrumShareRefusal.code, 'the refusal names KEY_SCOPE_MISSING').toBe(
            'KEY_SCOPE_MISSING'
          );
          expect(
            String(fulcrumShareRefusal.message),
            'the refusal names the missing scope share:manage'
          ).toContain('share:manage');
          expect(textOf(fulcrumShare), 'the refusal carries no shareUrl').not.toContain('shareUrl');

          const fulcrumUnshare = await callToolWithRetry(fulcrum, {
            name: 'unshare_document',
            arguments: { documentId: doc3 },
          });
          console.log(`[DOOR-012] share-fulcrum unshare -> ${JSON.stringify(fulcrumUnshare)}`);
          expect(fulcrumUnshare.isError, 'the fulcrum unshare is an error').toBe(true);
          expect(
            fulcrumUnshare.structuredContent,
            'the refusal carries no structuredContent'
          ).toBeUndefined();
          const fulcrumUnshareRefusal = refusalOf(fulcrumUnshare);
          expect(fulcrumUnshareRefusal.code, 'the refusal names KEY_SCOPE_MISSING').toBe(
            'KEY_SCOPE_MISSING'
          );
          expect(
            String(fulcrumUnshareRefusal.message),
            'the refusal names the missing scope share:manage'
          ).toContain('share:manage');
          expect(textOf(fulcrumUnshare), 'the refusal carries no shareUrl').not.toContain(
            'shareUrl'
          );

          const unknownShare = await callToolWithRetry(agent, {
            name: 'share_document',
            arguments: { documentId: UNKNOWN_DOCUMENT_ID },
          });
          console.log(`[DOOR-012] unknown-id share -> ${JSON.stringify(unknownShare)}`);
          expect(unknownShare.isError, 'the unknown-id share is an error').toBe(true);
          expect(
            unknownShare.structuredContent,
            'the refusal carries no structuredContent'
          ).toBeUndefined();
          const unknownRefusal = refusalOf(unknownShare);
          expect(unknownRefusal.code, 'the unknown id answers NOT_FOUND').toBe('NOT_FOUND');
          expect(textOf(unknownShare), 'the refusal carries no shareUrl').not.toContain('shareUrl');

          const read3 = await callToolWithRetry(agent, {
            name: 'get_document',
            arguments: { documentId: doc3 },
          });
          console.log(`[DOOR-012] get_document of untouched target -> ${JSON.stringify(read3)}`);
          expect(read3.isError, 'the final read is not an error').not.toBe(true);
          const read3Content = structuredContentOf(read3);
          expect(read3Content.isPublic, 'the refused calls changed nothing').toBe(false);
          expect(read3Content.title, 'the target keeps its saved title').toBe(SHARE_TARGET);
          expect(read3Content.content, 'the target keeps its saved content').toBe(
            SHARE_TARGET_CONTENT
          );
          expect(read3Content.writer, 'the target keeps its creation writer').toBe('share-agent');
          expect(read3Content.shareToken, 'the target never gained a token').toBeNull();

          // ── Case 4: the deprecated isPublic flag is answered, never obeyed. ──
          // A caller that still sends `isPublic: false` is told to unshare; the
          // door writes nothing, and the same flag as `true` shares the document
          // exactly as it would without the flag.
          const doc4 = await saveShareTarget();
          const deprecatedRevoke = await callToolWithRetry(agent, {
            name: 'share_document',
            arguments: { documentId: doc4, isPublic: false },
          });
          console.log(
            `[DOOR-012] deprecated isPublic false -> ${JSON.stringify(deprecatedRevoke)}`
          );
          expect(deprecatedRevoke.isError, 'the deprecated revoke is an error').toBe(true);
          expect(
            deprecatedRevoke.structuredContent,
            'the deprecated revoke carries no structuredContent'
          ).toBeUndefined();
          const deprecatedRevokeRefusal = refusalOf(deprecatedRevoke);
          expect(
            deprecatedRevokeRefusal.code,
            'the deprecated revoke answers INVALID_ARGUMENT'
          ).toBe('INVALID_ARGUMENT');
          expect(
            deprecatedRevokeRefusal.message,
            'the deprecated revoke answers the device sentence word for word'
          ).toBe('revoke a public link with unshare_document');
          expect(
            String(deprecatedRevokeRefusal.action),
            'the deprecated revoke says which tool revokes'
          ).toContain('unshare_document');

          const row4 = d1Rows(
            archive.persistTo,
            `SELECT is_public, share_token FROM documents WHERE id = '${doc4}'`
          );
          console.log(
            `[DOOR-012] documents row after the deprecated revoke -> ${JSON.stringify(row4)}`
          );
          expect(Number(row4[0]?.is_public), 'the deprecated revoke left is_public 0').toBe(0);
          expect(row4[0]?.share_token, 'the deprecated revoke left share_token NULL').toBeNull();

          const ignoredFlag = await callToolWithRetry(agent, {
            name: 'share_document',
            arguments: { documentId: doc4, isPublic: true },
          });
          console.log(`[DOOR-012] deprecated isPublic true -> ${JSON.stringify(ignoredFlag)}`);
          expect(ignoredFlag.isError, 'isPublic true is accepted, not an error').not.toBe(true);
          const ignoredFlagToken = structuredContentOf(ignoredFlag).shareToken;
          expect(typeof ignoredFlagToken, 'isPublic true answers a string shareToken').toBe(
            'string'
          );
          expect(String(ignoredFlagToken).length, 'the shareToken is not empty').toBeGreaterThan(0);

          // ── The schema oracle: both tools serve the pre-split capture. ──
          const listed = await agent.listTools();
          console.log(
            `[DOOR-012] tools/list -> ${JSON.stringify(listed.tools.map((tool) => tool.name))}`
          );
          const shareSchema = schemaOf(listed.tools, 'share_document');
          const unshareSchema = schemaOf(listed.tools, 'unshare_document');
          expect(
            shareSchema,
            'share_document inputSchema deep-equals the pre-split capture'
          ).toEqual(preSplitTool('share_document').inputSchema);
          expect(
            unshareSchema,
            'unshare_document inputSchema deep-equals the pre-split capture'
          ).toEqual(preSplitTool('unshare_document').inputSchema);
          const shareAnnotations = listed.tools.find(
            (tool) => tool.name === 'share_document'
          )?.annotations;
          const unshareAnnotations = listed.tools.find(
            (tool) => tool.name === 'unshare_document'
          )?.annotations;
          expect(shareAnnotations?.readOnlyHint, 'share_document is a write').toBe(false);
          expect(unshareAnnotations?.readOnlyHint, 'unshare_document is a write').toBe(false);
        } finally {
          await fulcrum?.close();
          await agent.close();
        }
      } finally {
        await door?.stop();
        archive.dispose();
      }
    },
    CASE_TIMEOUT_MS
  );
});
