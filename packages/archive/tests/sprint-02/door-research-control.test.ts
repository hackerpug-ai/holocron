/**
 * TOOL-006 — `deep_research_control` cancels or steers a queued request.
 *
 * The pre-split device cancelled and steered an in-process Mastra session
 * (`packages/platform/src/mcp/executor.ts:669-779`, with the latch in
 * `packages/platform/src/research/kickoff.ts:224-275`). The door has no workflow
 * and no running hive: TOOL-005 stores one `research_requests` row per request,
 * so a queued cancel ends that row in ONE write and a steer is stored on
 * `pending_controls` for the hive check-in of a later sprint to read.
 *
 * Everything here is real, exactly as `door-research-request.test.ts` runs: a
 * run-scoped local D1 is migrated by `createLocalArchive()`, `holo clients issue
 * --local` writes the client row through the real operator CLI, `startDoor()`
 * boots the package's own Worker with the real `wrangler dev` (workerd) on that
 * same state directory, and every call goes over Streamable HTTP through the
 * official MCP SDK client. The two requests are seeded through `quick_research`,
 * and `research_requests` is read only through `d1Rows()` with a `SELECT` — no
 * test writes a row by SQL.
 *
 * The order of the calls is the contract, and two details of it are load-bearing:
 *
 * - The cancel case stores `c1`, replays `c1` and stores `c2`. The replay must not
 *   write, so the row holds exactly two controls, and the second cancel proves a
 *   cancelled request latches instead of refusing.
 * - The steer case repeats the SAME steer after the cancel, with no
 *   `controlRequestKey`, so the second call derives the same default key. The
 *   device checks the request's state BEFORE it looks for a replay when it
 *   steers, so a cancelled request answers `INVALID_STATE` rather than replaying;
 *   this file proves the door kept that order.
 */
import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { connectClient, createLocalArchive, startDoor } from '../harness/door-harness';
import { d1Rows, holo } from '../harness/holo-cli';

/** One Worker boot, one CLI issue and a dozen tool calls. */
const CASE_TIMEOUT_MS = 300_000;

/** The first seeded topic: 18 characters, so `quick_research` stores it quick. */
const TOPIC_ONE = 'Control target one';

/** The second seeded topic, also quick, and a different request from the first. */
const TOPIC_TWO = 'Control target two';

/** The steering note the requirement names. */
const STEER_NOTE = 'prefer primary sources';

/** A uuid no request holds. */
const UNKNOWN_SESSION_ID = '00000000-0000-4000-8000-000000000000';

/** The client the whole case runs as: the terminal agent's four scopes. */
const AGENT_SCOPES = 'archive:read,archive:write,share:manage,research:request';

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

/**
 * The object a tool answered: the door's `structuredContent` when it placed one,
 * otherwise the JSON its one text item carries. A refusal is never read here.
 */
function payloadOf(result: unknown): Record<string, unknown> {
  const structured = answerOf(result).structuredContent;
  if (structured !== undefined) return structured;
  const text = textOf(result);
  try {
    const parsed: unknown = JSON.parse(text);
    if (typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
  } catch {
    // Fall through to the thrown error below.
  }
  throw new Error(`the answer carries no object payload: ${text}`);
}

/** The `{code, message, action}` envelope decoded from a refusal's text. */
function refusalOf(result: unknown): {
  readonly code?: unknown;
  readonly message?: unknown;
  readonly action?: unknown;
} {
  const text = textOf(result);
  expect(text, 'the refusal carries one text item').not.toBe('');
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

/** One `research_requests` row as this file reads it, through a real `SELECT`. */
type RequestRow = {
  readonly id: string;
  readonly topic: string;
  readonly status: string;
  readonly pending_controls: string | null;
};

/** One control as the door stored it on `pending_controls`. */
type StoredControl = {
  readonly action?: unknown;
  readonly controlRequestKey?: unknown;
  readonly note?: unknown;
  readonly appliesAtRound?: unknown;
};

/** Every `research_requests` row, oldest first, read with a real `SELECT`. */
function requestRows(persistTo: string): RequestRow[] {
  const rows = d1Rows(
    persistTo,
    `SELECT id, topic, status, pending_controls
       FROM research_requests ORDER BY created_at, id`
  );
  process.stdout.write(`[TOOL-006] SELECT research_requests -> ${JSON.stringify(rows)}\n`);
  return rows as unknown as RequestRow[];
}

/** The one row a session id names, or a failure that names what was missing. */
function rowOf(persistTo: string, sessionId: unknown): RequestRow {
  const row = requestRows(persistTo).find((candidate) => candidate.id === sessionId);
  if (row === undefined) throw new Error(`no research_requests row holds id ${String(sessionId)}`);
  return row;
}

/** The controls the row holds, decoded from its `pending_controls` column. */
function controlsOf(row: RequestRow): StoredControl[] {
  expect(row.pending_controls, `${row.id} holds a pending_controls value`).not.toBeNull();
  const parsed: unknown = JSON.parse(String(row.pending_controls));
  expect(Array.isArray(parsed), 'pending_controls is a JSON array').toBe(true);
  return parsed as StoredControl[];
}

/**
 * The key the DEVICE derives when a caller sends none (`executor.ts:669-684`):
 * the first 32 hex characters of SHA-256 over the seven fields, null for each
 * one the caller left out. Computed here with `node:crypto` and not with the
 * door's own code, so agreement is a real observation.
 */
function deviceControlKey(input: {
  readonly sessionId: string;
  readonly action: 'cancel' | 'steer';
  readonly note?: string;
  readonly addSubQuestions?: readonly string[];
  readonly dropSubQuestions?: readonly string[];
  readonly stop?: boolean;
  readonly extendBudget?: boolean;
}): string {
  const payload = JSON.stringify({
    sessionId: input.sessionId,
    action: input.action,
    note: input.note ?? null,
    addSubQuestions: input.addSubQuestions ?? null,
    dropSubQuestions: input.dropSubQuestions ?? null,
    stop: input.stop ?? null,
    extendBudget: input.extendBudget ?? null,
  });
  return createHash('sha256').update(payload).digest('hex').slice(0, 32);
}

/** One line that states which service answered, for the evidence log. */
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
      `[TOOL-006] service real archive Worker on wrangler dev (workerd) at ${door.url}`,
      `[TOOL-006] service local D1 persist-to ${door.persistTo}`,
      banner === '' ? '' : `[TOOL-006] wrangler ${banner}`,
      '',
    ]
      .filter((line) => line !== '')
      .join('\n') + '\n'
  );
}

describe('TOOL-006 — a queued research request can be cancelled or steered', () => {
  it(
    'TOOL-006-CANCEL-STEER cancels at once, stores a steer, replays a repeat and refuses a late steer',
    async () => {
      // The preview bindings carry no `DOOR_MODE`, so the door is live and the
      // controls are admitted. Set before the archive is created, because the
      // migration, the boot and every `d1Rows()` read must select the same
      // environment's local D1.
      const previousEnv = process.env.CLOUDFLARE_ENV;
      process.env.CLOUDFLARE_ENV = 'preview';

      const archive = await createLocalArchive();
      let door: Awaited<ReturnType<typeof startDoor>> | undefined;
      try {
        const agentKey = issueClient(archive.persistTo, 'ctl-agent', AGENT_SCOPES);
        door = await startDoor({ persistTo: archive.persistTo });
        announceService(door);

        const agent = await connectClient(door.url, agentKey);
        try {
          // ── the fixture: two queued requests, left through `quick_research`.
          expect(requestRows(archive.persistTo), 'the door starts with 0 requests').toHaveLength(0);
          const first = payloadOf(
            await agent.callTool({ name: 'quick_research', arguments: { topic: TOPIC_ONE } })
          );
          const second = payloadOf(
            await agent.callTool({ name: 'quick_research', arguments: { topic: TOPIC_TWO } })
          );
          process.stdout.write(
            `[TOOL-006] seeded quick_research -> ${JSON.stringify([first, second])}\n`
          );
          expect(first.status, 'the first request is queued').toBe('queued');
          expect(second.status, 'the second request is queued').toBe('queued');
          expect(first.sessionId, 'the two requests are different sessions').not.toBe(
            second.sessionId
          );
          const seeded = requestRows(archive.persistTo);
          expect(seeded, 'two requests are stored').toHaveLength(2);
          expect(
            seeded.filter((row) => row.status === 'queued'),
            'both stored requests are queued'
          ).toHaveLength(2);
          const firstId = String(first.sessionId);
          const secondId = String(second.sessionId);

          // ── TC-1 — a queued cancel is accepted and ends the request.
          const cancelOne = await agent.callTool({
            name: 'deep_research_control',
            arguments: { sessionId: firstId, action: 'cancel', controlRequestKey: 'c1' },
          });
          process.stdout.write(`[TOOL-006] cancel c1 -> ${textOf(cancelOne)}\n`);
          expect(answerOf(cancelOne).isError, 'ctl-agent may cancel its own request').toBeFalsy();
          const cancelOnePayload = payloadOf(cancelOne);
          expect(cancelOnePayload.sessionId, 'the answer names the session').toBe(firstId);
          expect(cancelOnePayload.action, 'the answer states the action').toBe('cancel');
          expect(cancelOnePayload.accepted, 'a queued cancel is accepted').toBe(true);
          expect(cancelOnePayload.status, 'a queued cancel answers cancelled').toBe('cancelled');
          expect(cancelOnePayload.replay, 'a first cancel is not a replay').toBe(false);
          expect(cancelOnePayload.controlRequestKey, 'the answer echoes the key').toBe('c1');

          // The ONE write really moved the row out of queued.
          const cancelledRow = rowOf(archive.persistTo, firstId);
          expect(cancelledRow.status, 'the stored row is cancelled').toBe('cancelled');

          // ── TC-2 — the same key replays, and a replay stores nothing.
          const cancelRepeat = await agent.callTool({
            name: 'deep_research_control',
            arguments: { sessionId: firstId, action: 'cancel', controlRequestKey: 'c1' },
          });
          process.stdout.write(`[TOOL-006] cancel c1 (repeat) -> ${textOf(cancelRepeat)}\n`);
          expect(answerOf(cancelRepeat).isError, 'the repeat is answered, not refused').toBeFalsy();
          const cancelRepeatPayload = payloadOf(cancelRepeat);
          expect(cancelRepeatPayload.accepted, 'a replay answers accepted').toBe(true);
          expect(cancelRepeatPayload.replay, 'the same key replays').toBe(true);
          expect(cancelRepeatPayload.status, 'a replay answers the current status').toBe(
            'cancelled'
          );
          expect(cancelRepeatPayload.controlRequestKey, 'a replay echoes the same key').toBe('c1');

          // ── TC-3 — a NEW key on an already cancelled request latches.
          const cancelTwo = await agent.callTool({
            name: 'deep_research_control',
            arguments: { sessionId: firstId, action: 'cancel', controlRequestKey: 'c2' },
          });
          process.stdout.write(`[TOOL-006] cancel c2 -> ${textOf(cancelTwo)}\n`);
          expect(
            answerOf(cancelTwo).isError,
            'a second cancel is accepted, not refused'
          ).toBeFalsy();
          const cancelTwoPayload = payloadOf(cancelTwo);
          expect(cancelTwoPayload.accepted, 'a latched cancel answers accepted').toBe(true);
          expect(cancelTwoPayload.status, 'a latched cancel answers cancelled').toBe('cancelled');
          expect(cancelTwoPayload.replay, 'a new key is not a replay').toBe(false);
          expect(cancelTwoPayload.controlRequestKey, 'the answer echoes the new key').toBe('c2');

          // Every accepted control is stored, cancels included, and the replay
          // above stored nothing: exactly c1 then c2.
          const controlsAfterCancels = controlsOf(rowOf(archive.persistTo, firstId));
          process.stdout.write(
            `[TOOL-006] stored controls for ${firstId} -> ${JSON.stringify(controlsAfterCancels)}\n`
          );
          expect(
            controlsAfterCancels.map((control) => control.controlRequestKey),
            'the row holds c1 and c2, and the replay added nothing'
          ).toEqual(['c1', 'c2']);
          expect(
            controlsAfterCancels.map((control) => control.action),
            'both stored controls are cancels'
          ).toEqual(['cancel', 'cancel']);

          // ── TC-4 — the reader sees a terminal request and stops polling.
          const result = await agent.callTool({
            name: 'deep_research_result',
            arguments: { sessionId: firstId },
          });
          process.stdout.write(
            `[TOOL-006] deep_research_result (cancelled) -> ${textOf(result)}\n`
          );
          expect(answerOf(result).isError, 'the result is admitted').toBeFalsy();
          const resultPayload = payloadOf(result);
          expect(resultPayload.status, 'the result reports the stored status').toBe('cancelled');
          expect(resultPayload.terminal, 'a cancelled request is terminal').toBe(true);
          expect(resultPayload.stopReason, 'the result states why it stopped').toBe('cancelled');
          expect(resultPayload.partial, 'a cancelled report is partial').toBe(true);
          expect(resultPayload.nextPollAfterMs, 'a terminal request stops the poll').toBe(0);
          const gate = resultPayload.gate as Record<string, unknown>;
          expect(gate, 'the gate is always emitted').toBeDefined();
          expect(gate.reasonCode, 'the gate names the cancellation').toBe('cancelled');

          // ── TC-5 — the same topic opens a NEW request after the cancel.
          const again = await agent.callTool({
            name: 'quick_research',
            arguments: { topic: TOPIC_ONE },
          });
          process.stdout.write(`[TOOL-006] quick_research (same topic) -> ${textOf(again)}\n`);
          expect(answerOf(again).isError, 'the same topic is accepted again').toBeFalsy();
          const againPayload = payloadOf(again);
          expect(againPayload.sessionId, 'the cancelled row cannot answer the retry').not.toBe(
            firstId
          );
          expect(againPayload.status, 'the retry opens a queued request').toBe('queued');
          expect(
            Object.hasOwn(againPayload, 'existing'),
            'the retry is not answered as an existing request'
          ).toBe(false);
          expect(
            rowOf(archive.persistTo, againPayload.sessionId).status,
            'the retry stored a queued row'
          ).toBe('queued');

          // ── TC-6 — a steer with no key answers the device's derived key.
          const steerArguments = {
            sessionId: secondId,
            action: 'steer',
            note: STEER_NOTE,
          };
          const steer = await agent.callTool({
            name: 'deep_research_control',
            arguments: steerArguments,
          });
          process.stdout.write(`[TOOL-006] steer (no key) -> ${textOf(steer)}\n`);
          expect(answerOf(steer).isError, 'ctl-agent may steer its own request').toBeFalsy();
          const steerPayload = payloadOf(steer);
          expect(steerPayload.accepted, 'a steer of a queued request is accepted').toBe(true);
          expect(steerPayload.status, 'a steer leaves the request queued').toBe('queued');
          expect(steerPayload.replay, 'the first steer is not a replay').toBe(false);
          expect(steerPayload.action, 'the answer states the action').toBe('steer');
          expect(steerPayload.appliesAtRound, 'the steer applies at round 1').toBe(1);
          const steerKey = steerPayload.controlRequestKey;
          expect(typeof steerKey, 'the answer carries a key').toBe('string');
          expect(String(steerKey), 'the key is 32 hex characters').toMatch(/^[0-9a-f]{32}$/);
          expect(String(steerKey), 'the derived key is the device’s own').toBe(
            deviceControlKey({ sessionId: secondId, action: 'steer', note: STEER_NOTE })
          );

          // ── TC-7 — the repeat replays, and the row holds ONE stored control.
          const steerRepeat = await agent.callTool({
            name: 'deep_research_control',
            arguments: steerArguments,
          });
          process.stdout.write(`[TOOL-006] steer (repeat) -> ${textOf(steerRepeat)}\n`);
          expect(answerOf(steerRepeat).isError, 'the repeat is answered, not refused').toBeFalsy();
          const steerRepeatPayload = payloadOf(steerRepeat);
          expect(steerRepeatPayload.replay, 'the same derived key replays').toBe(true);
          expect(steerRepeatPayload.controlRequestKey, 'the replay echoes the same key').toBe(
            steerKey
          );
          expect(steerRepeatPayload.appliesAtRound, 'the replay states the stored round').toBe(1);

          const steeredRow = rowOf(archive.persistTo, secondId);
          expect(steeredRow.status, 'a steer does not move the status').toBe('queued');
          const storedSteer = controlsOf(steeredRow);
          process.stdout.write(
            `[TOOL-006] stored controls for ${secondId} -> ${JSON.stringify(storedSteer)}\n`
          );
          expect(
            storedSteer,
            'the row holds exactly one control, so the repeat stored nothing'
          ).toHaveLength(1);
          expect(storedSteer[0]?.action, 'the stored control is a steer').toBe('steer');
          expect(storedSteer[0]?.note, 'the row holds the steering note').toBe(STEER_NOTE);
          expect(storedSteer[0]?.controlRequestKey, 'the stored control keeps the key').toBe(
            steerKey
          );
          expect(storedSteer[0]?.appliesAtRound, 'the stored control keeps its round').toBe(1);

          // ── TC-8 — a steer of a cancelled request answers INVALID_STATE.
          const cancelSecond = await agent.callTool({
            name: 'deep_research_control',
            arguments: { sessionId: secondId, action: 'cancel', controlRequestKey: 'c3' },
          });
          process.stdout.write(`[TOOL-006] cancel c3 -> ${textOf(cancelSecond)}\n`);
          expect(answerOf(cancelSecond).isError, 'the second request is cancelled too').toBeFalsy();
          expect(payloadOf(cancelSecond).status, 'the second request is cancelled').toBe(
            'cancelled'
          );
          expect(rowOf(archive.persistTo, secondId).status, 'the stored row is cancelled').toBe(
            'cancelled'
          );

          const lateSteer = await agent.callTool({
            name: 'deep_research_control',
            arguments: steerArguments,
          });
          const lateEnvelope = refusalOf(lateSteer);
          process.stdout.write(`[TOOL-006] steer after cancel -> ${textOf(lateSteer)}\n`);
          expect(answerOf(lateSteer).isError, 'a steer of a cancelled request is refused').toBe(
            true
          );
          expect(lateEnvelope.code, 'a cancelled request refuses a steer INVALID_STATE').toBe(
            'INVALID_STATE'
          );
          expect(
            controlsOf(rowOf(archive.persistTo, secondId)),
            'the refused steer stored nothing'
          ).toHaveLength(2);

          // ── TC-9 — an unknown id answers NOT_FOUND and writes nothing.
          const beforeUnknown = requestRows(archive.persistTo).length;
          const unknown = await agent.callTool({
            name: 'deep_research_control',
            arguments: { sessionId: UNKNOWN_SESSION_ID, action: 'cancel' },
          });
          const unknownEnvelope = refusalOf(unknown);
          process.stdout.write(`[TOOL-006] cancel unknown id -> ${textOf(unknown)}\n`);
          expect(answerOf(unknown).isError, 'an unknown id is refused').toBe(true);
          expect(unknownEnvelope.code, 'an unknown id answers NOT_FOUND').toBe('NOT_FOUND');
          expect(String(unknownEnvelope.message), 'the refusal says what is missing').toContain(
            'research session does not exist'
          );
          expect(
            requestRows(archive.persistTo).filter((row) => row.id === UNKNOWN_SESSION_ID),
            'the unknown id created no row'
          ).toHaveLength(0);
          expect(
            requestRows(archive.persistTo).length,
            'no control call created a request row'
          ).toBe(beforeUnknown);
        } finally {
          await agent.close();
        }
      } finally {
        await door?.stop();
        archive.dispose();
        if (previousEnv === undefined) delete process.env.CLOUDFLARE_ENV;
        else process.env.CLOUDFLARE_ENV = previousEnv;
      }
    },
    CASE_TIMEOUT_MS
  );
});
