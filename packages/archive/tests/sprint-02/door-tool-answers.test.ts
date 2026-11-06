/**
 * TOOL-001 — a tool that moved or retired answers by name at the door.
 *
 * UC-RETR-02 asks one clear outcome for every pre-split name. `tools/list` is
 * where an agent looks first, so a name that is missing from the list reaches no
 * door at all: the SDK client answers `tool_not_found` itself and never sends a
 * request. Both flows below therefore read the list as well as the answer.
 *
 * Everything here is real, exactly as `door-admission.test.ts` runs: a run-scoped
 * local D1 is migrated by `createLocalArchive()`, `holo clients issue --local`
 * writes the `ans-reader` row through the real operator CLI, `startDoor()` boots
 * the package's own Worker with the real `wrangler dev` (workerd) on that same
 * state directory with no wrangler environment selected, and every call goes
 * over Streamable HTTP through the official MCP SDK client. `documents` is read
 * only through `d1Rows()` with a `SELECT`.
 *
 * The proofs, in the order the acceptance criteria name them:
 *
 * 1. AC-1 — `search_research` and `get_research_session` answer `isError` true
 *    with code `TOOL_MOVED`, each naming `hybrid_search`; the session answer says
 *    a pre-split session id cannot be looked up here and its action names
 *    `hybrid_search`, the word `topic` and `deep_research_result`, with and
 *    without a session id; `tools/list` holds exactly two `[MOVED` entries, each
 *    a read.
 * 2. AC-2 — the 34 retired names read from the committed capture answer
 *    `TOOL_RETIRED` with their own name and `will not return`; the 6 retired
 *    aliases answer `TOOL_RETIRED` and stay out of the list; a retired name
 *    called with real arguments stores nothing; `no_such_tool` keeps the SDK's
 *    own answer; and a bad key is refused `KEY_UNKNOWN` before any name is read.
 *
 * The retired set is derived in this file from `tests/harness/pre-split/
 * tools.json` — the capture, never a second copy of it — minus the names the
 * split keeps and the two it moves. The 13 kept names are named here because a
 * later task registers the research ones; deriving them from the live list would
 * make this proof pass on a door that had quietly dropped one.
 *
 * Each flow also writes its declared evidence artifact
 * (`.tmp/<sprint-id>/e2e-evidence/<flow-id>.json`) from what this run actually
 * observed — the answers and the `tools/list` entries it read, never a canned
 * payload — because `run_flow.py` proves a flow ran by watching that file appear
 * or change. The writer runs last, after the assertions, so an artifact on disk
 * means a passing run produced it. No key, no hash and no bearer is ever written.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { connectClient, createLocalArchive, rawPost, startDoor } from '../harness/door-harness';
import { d1Rows, holo } from '../harness/holo-cli';

/** Two Worker boots, one CLI issue and about 50 tool calls per case. */
const CASE_TIMEOUT_MS = 300_000;

/** This test file's own directory: the anchor the capture path resolves from. */
const HERE = path.dirname(fileURLToPath(import.meta.url));

/** The repository root this door lane runs in: the worktree the flow was played in. */
const REPO_ROOT = path.resolve(HERE, '..', '..', '..', '..');

/** The sprint whose locked flow list declares these artifacts. */
const SPRINT_ID = 'sprint-02-every-tool-name-an-agent-knew-still-answers-at-the-cloud-door';

/** The directory the flow contract declares each artifact and RED proof in. */
const EVIDENCE_DIR = path.join(REPO_ROOT, '.tmp', SPRINT_ID, 'e2e-evidence');

/** The session id a caller still holding a pre-split research session would pass. */
const PRE_SPLIT_SESSION_ID = '00000000-0000-4000-8000-000000000001';

/** The pre-split capture DOOR-001 recorded: the 49 names the device answered. */
const PRE_SPLIT_NAMES: readonly string[] = (
  JSON.parse(
    readFileSync(path.join(HERE, '..', 'harness', 'pre-split', 'tools.json'), 'utf8')
  ) as readonly { readonly name: string }[]
).map((tool) => tool.name);

/**
 * The 13 pre-split names the split keeps at the archive door, from
 * `.spec/prds/archive-fulcrum-split/11-technical-requirements/04-api-design.md`.
 * `research_deliver` is absent on purpose: the door introduced it, so it is not
 * a pre-split name.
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

/** The two names whose work moved to `hybrid_search`. */
const MOVED_NAMES = ['get_research_session', 'search_research'] as const;

/** The 34 retired names: the capture minus what the split keeps and moves. */
const RETIRED_NAMES: readonly string[] = PRE_SPLIT_NAMES.filter(
  (name) =>
    !(SURVIVING_NAMES as readonly string[]).includes(name) &&
    !(MOVED_NAMES as readonly string[]).includes(name)
);

/**
 * The 6 retired aliases. They answer through the SDK client, which does not
 * check the list, and they stay unlisted so a client that reads the list first
 * never receives a name the door has retired.
 */
const RETIRED_ALIASES = [
  'subscribe',
  'unsubscribe',
  'create_plan',
  'shop_search',
  'whats_new',
  'assimilate',
] as const;

/** A bearer that was never issued: the door must name it unknown, not answer a name. */
const UNKNOWN_KEY = 'holo_not-a-real-key';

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
function refusalOf(result: unknown): {
  readonly code?: unknown;
  readonly message?: unknown;
  readonly action?: unknown;
} {
  const text = textOf(result);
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

/** One `documents` row count, read with a real `SELECT` from the run's local D1. */
function documentsCount(persistTo: string): number {
  const rows = d1Rows(persistTo, 'SELECT count(*) AS n FROM documents');
  const first = rows[0];
  expect(first, 'the count query answered one row').toBeDefined();
  const count = (first as { readonly n?: unknown }).n;
  expect(typeof count, `the count query answered a number: ${JSON.stringify(rows)}`).toBe('number');
  process.stdout.write(
    `[TOOL-001] SELECT count(*) AS n FROM documents -> ${JSON.stringify(first)}\n`
  );
  return count as number;
}

/** One line that states which service answered, for the evidence file. */
function announceService(door: Awaited<ReturnType<typeof startDoor>>): void {
  const banner = door
    .logs()
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line !== '')
    .slice(0, 2)
    .join(' | ');
  process.stdout.write(
    [
      `[TOOL-001] service real archive Worker on wrangler dev (workerd) at ${door.url}`,
      `[TOOL-001] service local D1 persist-to ${door.persistTo}`,
      banner === '' ? '' : `[TOOL-001] wrangler ${banner}`,
      '',
    ]
      .filter((line) => line !== '')
      .join('\n') + '\n'
  );
}

/** The listed tool names, sorted, from one `tools/list` answer. */
function listedNames(tools: readonly { readonly name: string }[]): string[] {
  return tools.map((tool) => tool.name).sort();
}

/** One name's answer as this run read it, ready for the artifact. */
type ObservedAnswer = {
  readonly name: string;
  readonly arguments: Record<string, unknown> | null;
  readonly isError: boolean;
  readonly code: unknown;
  readonly message: unknown;
  readonly action: unknown;
};

/** Builds the artifact's record of one call from the answer the door returned. */
function observed(
  name: string,
  args: Record<string, unknown> | null,
  result: unknown
): ObservedAnswer {
  const decoded = refusalOf(result);
  return {
    name,
    arguments: args,
    isError: answerOf(result).isError === true,
    code: decoded.code,
    message: decoded.message,
    action: decoded.action,
  };
}

/**
 * Writes one flow's declared evidence artifact from what this run observed.
 *
 * The file is the flow contract's `artifact` path, and `run_flow.py` proves the
 * flow ran by fingerprinting it before and after the playback, so it is written
 * by the test itself and only after the assertions have passed. Nothing here is
 * canned: every field is an answer or a `tools/list` entry this run read, plus
 * the `documents` rows a real `SELECT` returned. No key, hash or bearer appears
 * in it.
 */
function writeArtifact(flow: string, artifact: Record<string, unknown>): void {
  const file = path.join(EVIDENCE_DIR, `${flow}.json`);
  mkdirSync(EVIDENCE_DIR, { recursive: true });
  writeFileSync(
    file,
    `${JSON.stringify({ ...artifact, flow, captured_at: new Date().toISOString() }, null, 2)}\n`
  );
  process.stdout.write(`[TOOL-001] artifact written — ${path.relative(REPO_ROOT, file)}\n`);
}

describe('TOOL-001 — a dead pre-split name answers by name', () => {
  it(
    'FLOW-RETR02-moved-tool-answers-where answers both moved names with where they went',
    async () => {
      const archive = await createLocalArchive();
      let door: Awaited<ReturnType<typeof startDoor>> | undefined;
      try {
        const readerKey = issueClient(archive.persistTo, 'ans-reader', 'archive:read');
        door = await startDoor({ persistTo: archive.persistTo });
        announceService(door);

        const reader = await connectClient(door.url, readerKey);
        try {
          // ── TC-1 — `search_research` names the tool it became.
          const searched = await reader.callTool({
            name: 'search_research',
            arguments: { query: 'heliograph' },
          });
          const searchAnswer = answerOf(searched);
          const searchRefusal = refusalOf(searched);
          process.stdout.write(`[TOOL-001] search_research -> ${textOf(searched)}\n`);
          expect(searchAnswer.isError, 'search_research answers isError true').toBe(true);
          expect(searchRefusal.code, 'search_research answers TOOL_MOVED').toBe('TOOL_MOVED');
          expect(
            String(searchRefusal.message),
            'search_research names itself and hybrid_search in its message'
          ).toContain('search_research');
          expect(
            String(searchRefusal.message),
            'search_research names hybrid_search in its message'
          ).toContain('hybrid_search');
          expect(
            String(searchRefusal.action),
            'search_research says to call hybrid_search'
          ).toContain('hybrid_search');
          expect(String(searchRefusal.action), 'the moved answer is not empty').not.toBe('');
          // The exact sentences, not just the words in them: a caller reads this
          // answer once, and a reworded message is a changed contract.
          expect(searchRefusal.message, 'search_research states the move word for word').toBe(
            'search_research moved to hybrid_search: the archive door answers the pre-split name only to say where it went.'
          );
          expect(searchRefusal.action, 'search_research says where to go word for word').toBe(
            'Call hybrid_search with the same query.'
          );

          // ── TC-2 — a pre-split session id is not looked up here.
          const withId = await reader.callTool({
            name: 'get_research_session',
            arguments: { sessionId: PRE_SPLIT_SESSION_ID },
          });
          const idRefusal = refusalOf(withId);
          process.stdout.write(`[TOOL-001] get_research_session -> ${textOf(withId)}\n`);
          expect(answerOf(withId).isError, 'get_research_session answers isError true').toBe(true);
          expect(idRefusal.code, 'get_research_session answers TOOL_MOVED').toBe('TOOL_MOVED');
          expect(
            String(idRefusal.message),
            'get_research_session names itself and hybrid_search'
          ).toContain('get_research_session');
          expect(
            String(idRefusal.message),
            'get_research_session says hybrid_search is where it went'
          ).toContain('hybrid_search');
          expect(
            String(idRefusal.message),
            'get_research_session says a pre-split session id cannot be looked up here'
          ).toContain('pre-split session id cannot be looked up here');
          expect(String(idRefusal.action), 'the session action names hybrid_search').toContain(
            'hybrid_search'
          );
          expect(String(idRefusal.action), 'the session action names a topic').toContain('topic');
          expect(
            String(idRefusal.action),
            'the session action names deep_research_result'
          ).toContain('deep_research_result');

          // ── TC-3 — the answer does not depend on the caller passing anything.
          const withoutArguments = await reader.callTool({ name: 'get_research_session' });
          const bareRefusal = refusalOf(withoutArguments);
          process.stdout.write(
            `[TOOL-001] get_research_session (no arguments) -> ${textOf(withoutArguments)}\n`
          );
          expect(
            answerOf(withoutArguments).isError,
            'get_research_session with no arguments answers isError true'
          ).toBe(true);
          expect(
            bareRefusal.code,
            `get_research_session with no arguments answers TOOL_MOVED: ${textOf(withoutArguments)}`
          ).toBe('TOOL_MOVED');
          expect(textOf(withoutArguments), 'no input validation error is answered').not.toContain(
            'Input validation error'
          );

          // ── TC-4 — both moved names stay in the list, marked as moved reads.
          const listed = await reader.listTools();
          const movedEntries = listed.tools.filter((tool) =>
            (tool.description ?? '').startsWith('[MOVED')
          );
          process.stdout.write(
            `[TOOL-001] tools/list [MOVED entries -> ${JSON.stringify(
              movedEntries.map((tool) => ({
                name: tool.name,
                description: tool.description,
                annotations: tool.annotations,
              }))
            )}\n`
          );
          expect(
            movedEntries.map((tool) => tool.name).sort(),
            'tools/list holds exactly the two moved names, marked [MOVED'
          ).toEqual([...MOVED_NAMES]);
          for (const entry of movedEntries) {
            expect(entry.annotations?.readOnlyHint, `${entry.name} is listed as a read`).toBe(true);
          }
          const movedResearchEntry = movedEntries.find((tool) => tool.name === 'search_research');
          expect(movedResearchEntry, 'tools/list names search_research as moved').toBeDefined();
          expect(
            movedResearchEntry?.description,
            'search_research carries the moved sentence word for word'
          ).toBe('[MOVED] search_research moved to hybrid_search; call hybrid_search instead.');

          // ── the flow's declared artifact, written from what this run observed.
          writeArtifact('FLOW-RETR02-moved-tool-answers-where', {
            task: 'TOOL-001',
            uc_ref: 'UC-RETR-02',
            gate_steps: [37, 38],
            surface:
              'the real archive Worker on wrangler dev (workerd) with local D1, driven over Streamable HTTP by the official MCP SDK client; the ans-reader key was issued by the real holo clients CLI',
            client: 'ans-reader (archive:read)',
            answers: [
              observed('search_research', { query: 'heliograph' }, searched),
              observed('get_research_session', { sessionId: PRE_SPLIT_SESSION_ID }, withId),
              observed('get_research_session', null, withoutArguments),
            ],
            tools_list: {
              moved_count: movedEntries.length,
              moved_entries: movedEntries.map((entry) => ({
                name: entry.name,
                description: entry.description,
                readOnlyHint: entry.annotations?.readOnlyHint,
              })),
            },
            blocks: ['FLOW-RETR02-moved-tool-answers-where'],
          });
        } finally {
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
    'FLOW-RETR02-retired-tool-plain answers every retired name plainly and sweeps nothing else up',
    async () => {
      // The sweep covers the capture, so a name that quietly left the door is
      // caught here rather than by a second copy of the list in this file.
      expect(RETIRED_NAMES, 'the capture leaves 34 retired names').toHaveLength(34);
      expect(PRE_SPLIT_NAMES, 'the capture holds 49 pre-split names').toHaveLength(49);

      const archive = await createLocalArchive();
      let door: Awaited<ReturnType<typeof startDoor>> | undefined;
      try {
        const readerKey = issueClient(archive.persistTo, 'ans-reader', 'archive:read');
        door = await startDoor({ persistTo: archive.persistTo });
        announceService(door);

        const reader = await connectClient(door.url, readerKey);
        try {
          // ── the fixture: this archive holds no document to begin with.
          const documentsBefore = documentsCount(archive.persistTo);
          expect(documentsBefore, 'the door starts with 0 documents').toBe(0);

          // ── TC-5 — 34 of 34 retired names answer for themselves.
          const retired: string[] = [];
          const retiredAnswers: ObservedAnswer[] = [];
          for (const name of RETIRED_NAMES) {
            const answer = await reader.callTool({ name });
            const decoded = refusalOf(answer);
            process.stdout.write(
              `[TOOL-001] ${name} ${String(decoded.code)}${answerOf(answer).isError === true ? '' : ' (isError missing)'}\n`
            );
            expect(answerOf(answer).isError, `${name} answers isError true`).toBe(true);
            expect(decoded.code, `${name} answers TOOL_RETIRED`).toBe('TOOL_RETIRED');
            expect(String(decoded.message), `${name} names itself in its message`).toContain(name);
            expect(String(decoded.message), `${name} says it will not return`).toContain(
              'will not return'
            );
            expect(
              String(decoded.message),
              `${name} is never answered as a name that was not found`
            ).not.toContain('not found');
            expect(String(decoded.message), `${name} answers a non-empty message`).not.toBe('');
            retired.push(name);
            retiredAnswers.push(observed(name, null, answer));
          }
          process.stdout.write(
            `[TOOL-001] retired ${retired.length} of ${RETIRED_NAMES.length} answered TOOL_RETIRED\n`
          );
          expect(retired, 'every retired name answered').toHaveLength(34);

          // ── TC-6 — the 6 aliases answer too, unlisted as they are.
          const aliasAnswers: ObservedAnswer[] = [];
          for (const alias of RETIRED_ALIASES) {
            const answer = await reader.callTool({ name: alias });
            const decoded = refusalOf(answer);
            process.stdout.write(`[TOOL-001] ${alias} ${String(decoded.code)}\n`);
            expect(answerOf(answer).isError, `${alias} answers isError true`).toBe(true);
            expect(decoded.code, `${alias} answers TOOL_RETIRED`).toBe('TOOL_RETIRED');
            expect(String(decoded.message), `${alias} says it will not return`).toContain(
              'will not return'
            );
            aliasAnswers.push(observed(alias, null, answer));
          }

          // ── TC-6b — one alias row, word for word: the sentence is the
          // contract a caller reads, so a reworded one is a changed answer.
          const aliasProbe = refusalOf(await reader.callTool({ name: 'subscribe' }));
          process.stdout.write(`[TOOL-001] subscribe (exact) -> ${JSON.stringify(aliasProbe)}\n`);
          expect(aliasProbe.message, 'subscribe answers the retired sentence word for word').toBe(
            'subscribe will not return at the archive door: it belonged to the subscriptions workload, which the split retired.'
          );
          expect(aliasProbe.action, 'subscribe says to remove it word for word').toBe(
            'Remove subscribe from your workflow; nothing replaces it.'
          );

          // ── TC-7 — the list names the retired names and none of the aliases.
          const listed = await reader.listTools();
          const names = listedNames(listed.tools);
          const retiredEntries = listed.tools.filter((tool) =>
            (tool.description ?? '').startsWith('[RETIRED')
          );
          process.stdout.write(
            `[TOOL-001] tools/list retired=${retiredEntries.length} aliases=${JSON.stringify(
              RETIRED_ALIASES.filter((alias) => names.includes(alias))
            )} delete_document=${names.includes('delete_document')}\n`
          );
          expect(
            retiredEntries.length,
            'tools/list holds one [RETIRED entry per retired name'
          ).toBe(34);
          for (const entry of retiredEntries) {
            expect(entry.annotations?.readOnlyHint, `${entry.name} is listed as a read`).toBe(true);
          }
          const retiredSubscriptionEntry = retiredEntries.find(
            (tool) => tool.name === 'add_subscription'
          );
          expect(
            retiredSubscriptionEntry,
            'tools/list names add_subscription as retired'
          ).toBeDefined();
          expect(
            retiredSubscriptionEntry?.description,
            'add_subscription carries the retired sentence word for word'
          ).toBe(
            '[RETIRED — subscriptions] add_subscription will not return at the archive door; the subscriptions workload is not part of the split.'
          );
          expect(
            RETIRED_ALIASES.filter((alias) => names.includes(alias)),
            'tools/list holds no retired alias'
          ).toEqual([]);
          expect(names, 'delete_document stays unlisted').not.toContain('delete_document');
          expect(
            RETIRED_NAMES.filter((name) => !names.includes(name)),
            'every retired name is still listed, so a client that checks the list reaches the door'
          ).toEqual([]);

          // ── TC-8 — a retired name called with real arguments stores nothing.
          const subscribeAnswer = await reader.callTool({
            name: 'add_subscription',
            arguments: { sourceType: 'youtube', identifier: 'heliograph' },
          });
          const shopAnswer = await reader.callTool({
            name: 'shop_products',
            arguments: { query: 'heliograph mirror' },
          });
          process.stdout.write(
            `[TOOL-001] add_subscription -> ${textOf(subscribeAnswer)}\n[TOOL-001] shop_products -> ${textOf(shopAnswer)}\n`
          );
          for (const [name, answer] of [
            ['add_subscription', subscribeAnswer],
            ['shop_products', shopAnswer],
          ] as const) {
            const decoded = refusalOf(answer);
            expect(decoded.code, `${name} with real arguments answers TOOL_RETIRED`).toBe(
              'TOOL_RETIRED'
            );
            expect(answerOf(answer).isError, `${name} answers isError true`).toBe(true);
            expect(
              answerOf(answer).structuredContent,
              `${name} answers no stored object`
            ).toBeUndefined();
            expect(
              Object.keys(decoded as Record<string, unknown>).sort(),
              `${name} answers the refusal envelope and nothing else`
            ).toEqual(['action', 'code', 'message']);
          }
          // ── TC-8b — one retired tool row, word for word. The loop above proves
          // every name answers; this proves the sentence a caller reads.
          const retiredProbe = refusalOf(subscribeAnswer);
          process.stdout.write(
            `[TOOL-001] add_subscription (exact) -> ${JSON.stringify(retiredProbe)}\n`
          );
          expect(
            retiredProbe.message,
            'add_subscription answers the retired sentence word for word'
          ).toBe(
            'add_subscription will not return at the archive door: it belonged to the subscriptions workload, which the split retired.'
          );
          expect(retiredProbe.action, 'add_subscription says to remove it word for word').toBe(
            'Remove add_subscription from your workflow; nothing replaces it.'
          );
          const documentsAfterStore = documentsCount(archive.persistTo);
          expect(
            documentsAfterStore,
            'a retired name called with real arguments stores no document'
          ).toBe(0);

          // ── TC-9 — a name that was never in the catalog keeps the SDK's answer.
          // The SDK answers a tools/call it cannot route as an `isError` result
          // whose one text item is the protocol error, so the discrimination is
          // the text: an unknown name never carries a refusal envelope.
          const unknown = await reader.callTool({ name: 'no_such_tool' });
          const unknownText = textOf(unknown);
          process.stdout.write(`[TOOL-001] no_such_tool -> ${unknownText}\n`);
          expect(answerOf(unknown).isError, 'no_such_tool answers isError true').toBe(true);
          expect(
            unknownText,
            'no_such_tool answers the SDK default instead of a retired answer'
          ).toBe('MCP error -32602: Tool no_such_tool not found');
          expect(unknownText, 'no_such_tool is never answered as retired').not.toContain(
            'TOOL_RETIRED'
          );

          // ── TC-10 — the key check stays first: a bad key is refused before a name.
          const badKey = await rawPost(door.url, UNKNOWN_KEY, {
            jsonrpc: '2.0',
            id: 1,
            method: 'tools/call',
            params: {
              name: 'add_subscription',
              arguments: { sourceType: 'youtube', identifier: 'heliograph' },
            },
          });
          process.stdout.write(
            `[TOOL-001] bad key tools/call add_subscription -> HTTP ${badKey.status} ${badKey.text}\n`
          );
          expect(badKey.status, `a bad key answers 401: ${badKey.text}`).toBe(401);
          const badKeyBody = badKey.body as { readonly code?: unknown };
          expect(badKeyBody.code, `a bad key answers KEY_UNKNOWN: ${badKey.text}`).toBe(
            'KEY_UNKNOWN'
          );
          expect(badKey.text, 'a bad key never reaches a retired answer').not.toContain(
            'TOOL_RETIRED'
          );

          // ── the flow's declared artifact, written from what this run observed.
          writeArtifact('FLOW-RETR02-retired-tool-plain', {
            task: 'TOOL-001',
            uc_ref: 'UC-RETR-02',
            gate_steps: [39, 40, 41, 42],
            surface:
              'the real archive Worker on wrangler dev (workerd) with local D1, driven over Streamable HTTP by the official MCP SDK client; the ans-reader key (archive:read) was issued by the real holo clients CLI',
            client: 'ans-reader (archive:read)',
            retired: {
              expected: RETIRED_NAMES.length,
              answered: retiredAnswers.length,
              answers: retiredAnswers,
            },
            aliases: {
              expected: RETIRED_ALIASES.length,
              answered: aliasAnswers.length,
              answers: aliasAnswers,
            },
            tools_list: {
              retired_entries: retiredEntries.length,
              alias_names_listed: RETIRED_ALIASES.filter((alias) => names.includes(alias)),
              delete_document_listed: names.includes('delete_document'),
              retired_names_missing: RETIRED_NAMES.filter((name) => !names.includes(name)),
            },
            retired_called_with_arguments: [
              observed(
                'add_subscription',
                { sourceType: 'youtube', identifier: 'heliograph' },
                subscribeAnswer
              ),
              observed('shop_products', { query: 'heliograph mirror' }, shopAnswer),
            ],
            documents: {
              sql: 'SELECT count(*) AS n FROM documents',
              before: documentsBefore,
              after: documentsAfterStore,
            },
            negative_controls: {
              no_such_tool: { isError: answerOf(unknown).isError === true, text: unknownText },
              bad_key: { status: badKey.status, code: badKeyBody.code },
            },
            blocks: ['FLOW-RETR02-retired-tool-plain'],
          });
        } finally {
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
