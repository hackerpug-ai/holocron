/**
 * DOOR-006 — a tool call is admitted only when the key's scopes name it.
 *
 * Everything here is real: `createLocalArchive()` migrates a run-scoped local
 * D1, `holo clients issue --local` writes the three client rows through the
 * real operator CLI, `startDoor()` boots the package's Worker with the real
 * `wrangler dev` on that same state directory, and every tool call goes over
 * Streamable HTTP through the official MCP SDK client. D1 is read only through
 * `d1Rows()` with a `SELECT`; every write goes through the door.
 *
 * The proofs, in the order the acceptance criteria name them:
 *
 * 1. AC-1 — a key that holds only `archive:read` is refused a save by name
 *    (`KEY_SCOPE_MISSING`, the scope `archive:write`, the action `holo clients
 *    issue`) and the refused save stores nothing, while the same key still
 *    reads a document it is scoped to read.
 * 2. AC-2 — every key sees the same served tools, each marked as reading or
 *    writing, and no served tool manages clients.
 * 3. AC-3 — the reserved `delete_document` name answers the genuine named-scope
 *    refusal for keys without `archive:write` and the truthful unavailable
 *    refusal for the holder, while no deletion capability is advertised or
 *    invoked and the target stays byte-identical.
 */
import { describe, expect, it } from 'vitest';
import { connectClient, createLocalArchive, rawPost, startDoor } from '../harness/door-harness';
import { d1Rows, holo } from '../harness/holo-cli';

/** A Worker boot, three CLI issues and a handful of tools/calls per case. */
const CASE_TIMEOUT_MS = 240_000;

/** The document AC-1 saves and reads back. */
const ADMISSION_TARGET = 'Admission target';

/** The two titles the refused saves use. */
const REFUSED_SAVE = 'Refused save';
const REFUSED_SAVE_2 = 'Refused save 2';

/** A 4-character id guard: never interpolate an unchecked value into a SELECT. */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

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

/** The text of one tool result's text items, concatenated. */
function textOf(result: unknown): string {
  return (answerOf(result).content ?? [])
    .map((item) => (item.type === 'text' ? (item.text ?? '') : ''))
    .join('');
}

/** The `structuredContent` an object-shaped tool result carries, or a named failure. */
function structuredContentOf(result: unknown): Record<string, unknown> {
  const value = answerOf(result).structuredContent;
  expect(value, 'the result carries structuredContent').toBeDefined();
  if (value === undefined) throw new Error('unreachable: structuredContent was undefined');
  return value;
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

describe('DOOR-006 — scope admission', () => {
  it(
    'DOOR-006-SCOPE-MISSING refuses a save without archive:write and still reads with archive:read',
    async () => {
      const archive = await createLocalArchive();
      let door: Awaited<ReturnType<typeof startDoor>> | undefined;
      try {
        const admAgent = issueClient(
          archive.persistTo,
          'adm-agent',
          'archive:read,archive:write,share:manage,research:request'
        );
        const admReader = issueClient(archive.persistTo, 'adm-reader', 'archive:read');
        const admFulcrum = issueClient(
          archive.persistTo,
          'adm-fulcrum',
          'archive:read,research:operate'
        );

        door = await startDoor({ persistTo: archive.persistTo });
        const agentClient = await connectClient(door.url, admAgent);
        let readerClient: Awaited<ReturnType<typeof connectClient>> | undefined;
        let fulcrumClient: Awaited<ReturnType<typeof connectClient>> | undefined;
        try {
          // Seed the fixture: as adm-agent, save Admission target through the
          // real store_document call. This is the one document AC-1 counts.
          const seeded = await agentClient.callTool({
            name: 'store_document',
            arguments: { title: ADMISSION_TARGET, content: 'The admission target document.' },
          });
          console.log(`[DOOR-006] adm-agent save -> ${JSON.stringify(seeded)}`);
          expect(seeded.isError, 'the adm-agent save is not an error').not.toBe(true);
          const seededContent = structuredContentOf(seeded);
          const documentId = seededContent.documentId;
          expect(typeof documentId, 'the save answers a documentId').toBe('string');
          if (typeof documentId !== 'string' || !UUID.test(documentId)) {
            throw new Error(`store_document returned a non-uuid documentId: ${String(documentId)}`);
          }

          // 1. adm-reader, whose key holds only archive:read, tries to save.
          readerClient = await connectClient(door.url, admReader);
          const refusedByReader = await readerClient.callTool({
            name: 'store_document',
            arguments: { title: REFUSED_SAVE, content: 'This refused save must not land.' },
          });
          console.log(`[DOOR-006] adm-reader refused save -> ${JSON.stringify(refusedByReader)}`);
          expect(refusedByReader.isError, 'the read-only key save is an error').toBe(true);
          expect(
            refusedByReader.structuredContent,
            'the refusal carries no documentId'
          ).toBeUndefined();
          const readerRefusal = refusalOf(refusedByReader);
          expect(readerRefusal.code, 'the refusal names KEY_SCOPE_MISSING').toBe(
            'KEY_SCOPE_MISSING'
          );
          expect(
            String(readerRefusal.message),
            'the refusal names the missing scope archive:write'
          ).toContain('archive:write');
          expect(
            String(readerRefusal.action),
            'the refusal names the action holo clients issue'
          ).toContain('holo clients issue');

          // 2. adm-fulcrum, whose key holds archive:read + research:operate but
          //    not archive:write, tries to save.
          fulcrumClient = await connectClient(door.url, admFulcrum);
          const refusedByFulcrum = await fulcrumClient.callTool({
            name: 'store_document',
            arguments: { title: REFUSED_SAVE_2, content: 'This refused save must not land.' },
          });
          console.log(`[DOOR-006] adm-fulcrum refused save -> ${JSON.stringify(refusedByFulcrum)}`);
          expect(refusedByFulcrum.isError, 'the fulcrum key save is an error').toBe(true);
          expect(
            refusedByFulcrum.structuredContent,
            'the refusal carries no documentId'
          ).toBeUndefined();
          const fulcrumRefusal = refusalOf(refusedByFulcrum);
          expect(fulcrumRefusal.code, 'the refusal names KEY_SCOPE_MISSING').toBe(
            'KEY_SCOPE_MISSING'
          );
          expect(
            String(fulcrumRefusal.message),
            'the refusal names the missing scope archive:write'
          ).toContain('archive:write');
          expect(
            String(fulcrumRefusal.action),
            'the refusal names the action holo clients issue'
          ).toContain('holo clients issue');

          // 3. documents still holds exactly 1 row: the refused saves stored nothing.
          const documents = d1Rows(archive.persistTo, 'SELECT count(*) AS n FROM documents');
          console.log(`[DOOR-006] documents count -> ${JSON.stringify(documents)}`);
          expect(Number(documents[0]?.n), 'the refused saves stored nothing').toBe(1);

          // 4. adm-reader still reads Admission target: archive:read is enough.
          const readerRead = await readerClient.callTool({
            name: 'get_document',
            arguments: { documentId },
          });
          console.log(`[DOOR-006] adm-reader read -> ${JSON.stringify(readerRead)}`);
          expect(readerRead.isError, 'the read-only key read is not an error').not.toBe(true);
          expect(
            structuredContentOf(readerRead).title,
            'the read-only key reads Admission target'
          ).toBe(ADMISSION_TARGET);

          // 5. adm-fulcrum still reads Admission target.
          const fulcrumRead = await fulcrumClient.callTool({
            name: 'get_document',
            arguments: { documentId },
          });
          console.log(`[DOOR-006] adm-fulcrum read -> ${JSON.stringify(fulcrumRead)}`);
          expect(fulcrumRead.isError, 'the fulcrum key read is not an error').not.toBe(true);
          expect(
            structuredContentOf(fulcrumRead).title,
            'the fulcrum key reads Admission target'
          ).toBe(ADMISSION_TARGET);
        } finally {
          await readerClient?.close();
          await fulcrumClient?.close();
          await agentClient.close();
        }
      } finally {
        await door?.stop();
        archive.dispose();
      }
    },
    CASE_TIMEOUT_MS
  );

  it(
    'DOOR-006-TOOLS-LIST-STABLE serves the same annotated tools to every key',
    async () => {
      const archive = await createLocalArchive();
      let door: Awaited<ReturnType<typeof startDoor>> | undefined;
      try {
        const admAgent = issueClient(
          archive.persistTo,
          'adm-agent',
          'archive:read,archive:write,share:manage,research:request'
        );
        const admReader = issueClient(archive.persistTo, 'adm-reader', 'archive:read');
        const admFulcrum = issueClient(
          archive.persistTo,
          'adm-fulcrum',
          'archive:read,research:operate'
        );

        door = await startDoor({ persistTo: archive.persistTo });
        const agentClient = await connectClient(door.url, admAgent);
        let readerClient: Awaited<ReturnType<typeof connectClient>> | undefined;
        let fulcrumClient: Awaited<ReturnType<typeof connectClient>> | undefined;
        try {
          readerClient = await connectClient(door.url, admReader);
          fulcrumClient = await connectClient(door.url, admFulcrum);

          const [agentList, readerList, fulcrumList] = await Promise.all([
            agentClient.listTools(),
            readerClient.listTools(),
            fulcrumClient.listTools(),
          ]);
          console.log(`[DOOR-006] adm-agent tools/list -> ${JSON.stringify(agentList.tools)}`);
          console.log(`[DOOR-006] adm-reader tools/list -> ${JSON.stringify(readerList.tools)}`);
          console.log(`[DOOR-006] adm-fulcrum tools/list -> ${JSON.stringify(fulcrumList.tools)}`);

          const agentNames = agentList.tools.map((tool) => tool.name).sort();
          const readerNames = readerList.tools.map((tool) => tool.name).sort();
          const fulcrumNames = fulcrumList.tools.map((tool) => tool.name).sort();

          // All three keys receive the same tool names.
          expect(readerNames, 'the read-only key sees the same names').toEqual(agentNames);
          expect(fulcrumNames, 'the fulcrum key sees the same names').toEqual(agentNames);
          expect(agentNames, 'the tool list is not empty').not.toHaveLength(0);
          expect(agentNames, 'the list names store_document').toContain('store_document');
          expect(agentNames, 'the list names get_document').toContain('get_document');

          // Every listed tool carries a boolean readOnlyHint: false on
          // store_document, true on get_document.
          for (const tool of agentList.tools) {
            expect(
              typeof tool.annotations?.readOnlyHint,
              `${tool.name} carries a boolean readOnlyHint`
            ).toBe('boolean');
          }
          const storeAnnotations = agentList.tools.find(
            (tool) => tool.name === 'store_document'
          )?.annotations;
          const getAnnotations = agentList.tools.find(
            (tool) => tool.name === 'get_document'
          )?.annotations;
          expect(storeAnnotations?.readOnlyHint, 'store_document is a write').toBe(false);
          expect(getAnnotations?.readOnlyHint, 'get_document is a read').toBe(true);

          // The complete normal schema is still served.
          const storeSchema = schemaOf(agentList.tools, 'store_document');
          expect(storeSchema.type, 'store_document inputSchema is an object').toBe('object');
          expect(storeSchema.required, 'title and content are required').toEqual([
            'title',
            'content',
          ]);

          // 0 listed names contain client, key, issue or revoke.
          const forbidden = agentNames.filter((name) =>
            ['client', 'key', 'issue', 'revoke'].some((word) => name.includes(word))
          );
          expect(forbidden, 'no served tool manages clients').toEqual([]);
        } finally {
          await readerClient?.close();
          await fulcrumClient?.close();
          await agentClient.close();
        }
      } finally {
        await door?.stop();
        archive.dispose();
      }
    },
    CASE_TIMEOUT_MS
  );

  it(
    'DOOR-006-RESERVED-REFUSAL answers genuine named-scope refusal for keys without archive:write and the truthful unavailable refusal for the holder, without advertising or invoking deletion capability',
    async () => {
      const archive = await createLocalArchive();
      let door: Awaited<ReturnType<typeof startDoor>> | undefined;
      try {
        const admAgent = issueClient(
          archive.persistTo,
          'adm-agent',
          'archive:read,archive:write,share:manage,research:request'
        );
        const admReader = issueClient(archive.persistTo, 'adm-reader', 'archive:read');
        const admFulcrum = issueClient(
          archive.persistTo,
          'adm-fulcrum',
          'archive:read,research:operate'
        );

        door = await startDoor({ persistTo: archive.persistTo });
        const agentClient = await connectClient(door.url, admAgent);
        let readerClient: Awaited<ReturnType<typeof connectClient>> | undefined;
        let fulcrumClient: Awaited<ReturnType<typeof connectClient>> | undefined;
        try {
          // Seed the fixture: as adm-agent, save Admission target through the
          // real store_document call. This is the one document AC-3 counts.
          const seeded = await agentClient.callTool({
            name: 'store_document',
            arguments: { title: ADMISSION_TARGET, content: 'The admission target document.' },
          });
          console.log(`[DOOR-006-RESERVED] adm-agent save -> ${JSON.stringify(seeded)}`);
          expect(seeded.isError, 'the adm-agent save is not an error').not.toBe(true);
          const seededContent = structuredContentOf(seeded);
          const documentId = seededContent.documentId;
          if (typeof documentId !== 'string' || !UUID.test(documentId)) {
            throw new Error(`store_document returned a non-uuid documentId: ${String(documentId)}`);
          }

          // Full SELECT-only snapshots of the target and its content rows.
          const beforeDocs = d1Rows(archive.persistTo, 'SELECT * FROM documents ORDER BY id');
          const beforeSources = d1Rows(archive.persistTo, 'SELECT * FROM sources ORDER BY id');
          const beforePassages = d1Rows(archive.persistTo, 'SELECT * FROM passages ORDER BY id');
          console.log(`[DOOR-006-RESERVED] before documents -> ${JSON.stringify(beforeDocs)}`);
          console.log(`[DOOR-006-RESERVED] before sources -> ${JSON.stringify(beforeSources)}`);
          console.log(`[DOOR-006-RESERVED] before passages -> ${JSON.stringify(beforePassages)}`);

          // 1. adm-reader lacks archive:write. The genuine named-scope refusal.
          readerClient = await connectClient(door.url, admReader);
          const readerRefusal = await readerClient.callTool({
            name: 'delete_document',
            arguments: { documentId, reason: 'test' },
          });
          console.log(`[DOOR-006-RESERVED] adm-reader delete -> ${JSON.stringify(readerRefusal)}`);
          expect(readerRefusal.isError, 'adm-reader deletion is an error').toBe(true);
          expect(
            readerRefusal.structuredContent,
            'the refusal carries no documentId'
          ).toBeUndefined();
          const readerRefusalBody = refusalOf(readerRefusal);
          expect(readerRefusalBody.code, 'adm-reader refusal names KEY_SCOPE_MISSING').toBe(
            'KEY_SCOPE_MISSING'
          );
          expect(
            String(readerRefusalBody.message),
            'adm-reader refusal names archive:write'
          ).toContain('archive:write');
          expect(
            String(readerRefusalBody.action),
            'adm-reader refusal names holo clients issue'
          ).toContain('holo clients issue');

          // 2. adm-fulcrum also lacks archive:write. Same named-scope refusal.
          fulcrumClient = await connectClient(door.url, admFulcrum);
          const fulcrumRefusal = await fulcrumClient.callTool({
            name: 'delete_document',
            arguments: { documentId, reason: 'test' },
          });
          console.log(
            `[DOOR-006-RESERVED] adm-fulcrum delete -> ${JSON.stringify(fulcrumRefusal)}`
          );
          expect(fulcrumRefusal.isError, 'adm-fulcrum deletion is an error').toBe(true);
          expect(
            fulcrumRefusal.structuredContent,
            'the refusal carries no documentId'
          ).toBeUndefined();
          const fulcrumRefusalBody = refusalOf(fulcrumRefusal);
          expect(fulcrumRefusalBody.code, 'adm-fulcrum refusal names KEY_SCOPE_MISSING').toBe(
            'KEY_SCOPE_MISSING'
          );
          expect(
            String(fulcrumRefusalBody.message),
            'adm-fulcrum refusal names archive:write'
          ).toContain('archive:write');
          expect(
            String(fulcrumRefusalBody.action),
            'adm-fulcrum refusal names holo clients issue'
          ).toContain('holo clients issue');

          // 3. adm-agent holds archive:write. It gets TOOL_UNAVAILABLE.
          const agentRefusal = await agentClient.callTool({
            name: 'delete_document',
            arguments: { documentId, reason: 'test' },
          });
          console.log(`[DOOR-006-RESERVED] adm-agent delete -> ${JSON.stringify(agentRefusal)}`);
          expect(agentRefusal.isError, 'adm-agent deletion is an error').toBe(true);
          expect(
            agentRefusal.structuredContent,
            'the refusal carries no documentId'
          ).toBeUndefined();
          const agentRefusalBody = refusalOf(agentRefusal);
          expect(agentRefusalBody.code, 'adm-agent refusal names TOOL_UNAVAILABLE').toBe(
            'TOOL_UNAVAILABLE'
          );
          expect(
            String(agentRefusalBody.message),
            'adm-agent refusal states deletion is unavailable'
          ).toContain('not available');
          expect(agentRefusalBody.action, 'adm-agent refusal names an action').toBeDefined();

          // 4. The document and its content rows are byte-identical.
          const afterDocs = d1Rows(archive.persistTo, 'SELECT * FROM documents ORDER BY id');
          const afterSources = d1Rows(archive.persistTo, 'SELECT * FROM sources ORDER BY id');
          const afterPassages = d1Rows(archive.persistTo, 'SELECT * FROM passages ORDER BY id');
          console.log(`[DOOR-006-RESERVED] after documents -> ${JSON.stringify(afterDocs)}`);
          expect(afterDocs, 'the documents rows are byte-identical').toEqual(beforeDocs);
          expect(afterSources, 'the sources rows are byte-identical').toEqual(beforeSources);
          expect(afterPassages, 'the passages rows are byte-identical').toEqual(beforePassages);

          // 5. The reserved name is absent from all three tool lists; the normal
          //    definitions stay identical across scopes.
          const lists: { readonly label: string; readonly client: typeof agentClient }[] = [
            { label: 'adm-agent', client: agentClient },
            { label: 'adm-reader', client: readerClient },
            { label: 'adm-fulcrum', client: fulcrumClient },
          ];
          for (const { label, client } of lists) {
            const list = await client.listTools();
            const names = list.tools.map((tool) => tool.name).sort();
            console.log(`[DOOR-006-RESERVED] ${label} tools/list -> ${JSON.stringify(names)}`);
            expect(names, `${label} does not advertise delete_document`).not.toContain(
              'delete_document'
            );
            expect(names, `${label} still advertises store_document`).toContain('store_document');
            expect(names, `${label} still advertises get_document`).toContain('get_document');
          }

          // 6. A different unknown name keeps the original generic unsupported
          //    response rather than inheriting the reserved scope.
          const unknown = await rawPost(door.url, admAgent, {
            jsonrpc: '2.0',
            id: 9,
            method: 'tools/call',
            params: { name: 'nonexistent_tool', arguments: {} },
          });
          console.log(`[DOOR-006-RESERVED] unknown tool -> ${unknown.status} ${unknown.text}`);
          expect(unknown.text, 'an unknown name answers the generic not-found response').toContain(
            'not found'
          );
          expect(
            unknown.text,
            'an unknown name does not inherit the reserved refusal'
          ).not.toContain('TOOL_UNAVAILABLE');

          // 7. An off-/mcp path keeps the original 404.
          const elsewhere = await rawPost(door.url.replace('/mcp', '/elsewhere'), admAgent, {
            jsonrpc: '2.0',
            id: 10,
            method: 'tools/list',
          });
          console.log(`[DOOR-006-RESERVED] off-path -> ${elsewhere.status} ${elsewhere.text}`);
          expect(elsewhere.status, 'every other path keeps the 404').toBe(404);
        } finally {
          await readerClient?.close();
          await fulcrumClient?.close();
          await agentClient.close();
        }
      } finally {
        await door?.stop();
        archive.dispose();
      }
    },
    CASE_TIMEOUT_MS
  );
});
