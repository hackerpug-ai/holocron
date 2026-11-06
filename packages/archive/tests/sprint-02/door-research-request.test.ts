/**
 * TOOL-005 — `deep_research` and `quick_research` leave a request at the archive
 * and `deep_research_result` reads it back.
 *
 * The pre-split device started an in-process Mastra workflow and answered a
 * session snapshot (`packages/platform/src/mcp/executor.ts:472-668`). The door
 * has no workflow to start: it stores one `research_requests` row (EMB-001's
 * migration 0003) and answers the same shape at once, so the hive that claims
 * the row in a later sprint is the only thing that ever runs the research.
 *
 * Everything here is real, exactly as `door-tool-answers.test.ts` runs: a
 * run-scoped local D1 is migrated by `createLocalArchive()`, `holo clients
 * issue --local` writes the two `client_keys` rows through the real operator
 * CLI, `startDoor()` boots the package's own Worker with the real `wrangler dev`
 * (workerd) on that same state directory, and every call goes over Streamable
 * HTTP through the official MCP SDK client. `research_requests` is read only
 * through `d1Rows()` with a `SELECT` — no test writes a row by SQL.
 *
 * The two proofs, in the order the acceptance criteria name them:
 *
 * 1. `TOOL-005-QUEUE-READ` (AC-1, integration) — a `research:request` client
 *    leaves a request and reads it back in the device's shape, with one row per
 *    open topic, the device's mode/rounds/estimate numbers, `hiveLastSeen`
 *    `null`, a `gate` that is always emitted, a repeat that answers the same
 *    session, a reader refused `KEY_SCOPE_MISSING`, and a blank topic refused
 *    `INVALID_ARGUMENT` with no row.
 * 2. `TOOL-005-RESULT-STATE` (AC-2, unit) — the pure table that maps each of the
 *    six request statuses to its `terminal` flag, poll delay and reason, so an
 *    agent that polls until terminal stops on `delivered`. A unit proof is
 *    justified here because no real entrypoint can create a delivered, failed or
 *    claimed request until the hive tools of later sprints exist.
 *
 * The pure function is imported dynamically inside its own case on purpose: a
 * static import of a module that does not exist yet would fail the whole file at
 * collection time, and the integration proof's RED would then read as a module
 * error instead of the door's own `Tool deep_research not found`.
 */
import { describe, expect, it } from 'vitest';
import { connectClient, createLocalArchive, startDoor } from '../harness/door-harness';
import { d1Rows, holo } from '../harness/holo-cli';

/** One Worker boot, two CLI issues and about a dozen tool calls. */
const CASE_TIMEOUT_MS = 300_000;

/** The topic the first case sends: 57 characters, so the device's rule says `depth`. */
const LONG_TOPIC = 'How heliograph relays shaped colonial telegraph networks';

/** The topic the second case sends: 25 characters with no focus, so `quick`. */
const SHORT_TOPIC = 'Cape Sorrel relay history';

/** The same topic as `SHORT_TOPIC` after the door's own trim and lowercase. */
const SHORT_TOPIC_REPEAT = '  cape sorrel RELAY history ';

/** A topic under 40 characters sent to `deep_research`: the device answers `quick`. */
const TINY_TOPIC = 'Short topic';

/** The topic the reader is refused for. It must reach no row. */
const REFUSED_TOPIC = 'Refused request';

/** Three spaces: the schema's `min(1)` passes it, so the handler must refuse it. */
const BLANK_TOPIC = '   ';

/** A uuid no request holds. */
const UNKNOWN_SESSION_ID = '00000000-0000-4000-8000-000000000000';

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
  readonly mode: string;
  readonly max_rounds: number | null;
  readonly focus: string | null;
  readonly on_budget_exhausted: string | null;
  readonly conversation_id: string | null;
  readonly idempotency_key: string;
  readonly status: string;
  readonly requested_by_client_id: string;
};

/** Every `research_requests` row, oldest first, read with a real `SELECT`. */
function requestRows(persistTo: string): RequestRow[] {
  const rows = d1Rows(
    persistTo,
    `SELECT id, topic, mode, max_rounds, focus, on_budget_exhausted, conversation_id,
            idempotency_key, status, requested_by_client_id
       FROM research_requests ORDER BY created_at, id`
  );
  process.stdout.write(`[TOOL-005] SELECT research_requests -> ${JSON.stringify(rows)}\n`);
  return rows as unknown as RequestRow[];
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
      `[TOOL-005] service real archive Worker on wrangler dev (workerd) at ${door.url}`,
      `[TOOL-005] service local D1 persist-to ${door.persistTo}`,
      banner === '' ? '' : `[TOOL-005] wrangler ${banner}`,
      '',
    ]
      .filter((line) => line !== '')
      .join('\n') + '\n'
  );
}

/** True when `value` is a canonical lowercase uuid, which the output schema requires. */
function isUuid(value: unknown): boolean {
  return (
    typeof value === 'string' &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(value)
  );
}

describe('TOOL-005 — a research request waits at the archive for the hive', () => {
  it(
    'TOOL-005-QUEUE-READ stores a request and reads it back in the pre-split shape',
    async () => {
      // The preview bindings carry no `DOOR_MODE`, so the door is live and the
      // two kickoffs are admitted. Set before the archive is created, because
      // the migration, the boot and every `d1Rows()` read must select the same
      // environment's local D1.
      const previousEnv = process.env.CLOUDFLARE_ENV;
      process.env.CLOUDFLARE_ENV = 'preview';

      const archive = await createLocalArchive();
      let door: Awaited<ReturnType<typeof startDoor>> | undefined;
      try {
        const agentKey = issueClient(
          archive.persistTo,
          'rsch-agent',
          'archive:read,archive:write,share:manage,research:request'
        );
        const readerKey = issueClient(archive.persistTo, 'rsch-reader', 'archive:read');
        door = await startDoor({ persistTo: archive.persistTo });
        announceService(door);

        const agent = await connectClient(door.url, agentKey);
        const reader = await connectClient(door.url, readerKey);
        try {
          // ── the fixture: this archive holds no research request to begin with.
          expect(requestRows(archive.persistTo), 'the door starts with 0 requests').toHaveLength(0);

          // ── TC-1 / TC-2 / TC-3 — a long topic is stored and read back.
          const kickoff = await agent.callTool({
            name: 'deep_research',
            arguments: { topic: LONG_TOPIC },
          });
          process.stdout.write(`[TOOL-005] deep_research -> ${textOf(kickoff)}\n`);
          expect(answerOf(kickoff).isError, 'deep_research is admitted for rsch-agent').toBeFalsy();
          const kickoffPayload = payloadOf(kickoff);
          expect(isUuid(kickoffPayload.sessionId), 'sessionId is a uuid').toBe(true);
          expect(kickoffPayload.status, 'a fresh request is queued').toBe('queued');
          expect(kickoffPayload.mode, 'a 57-character topic is depth').toBe('depth');
          expect(kickoffPayload.pollAfterMs, 'depth polls after 1500ms').toBe(1500);
          expect(kickoffPayload.estimatedMs, 'depth 3 rounds estimates 120000ms').toBe(120_000);
          expect(
            Object.hasOwn(kickoffPayload, 'hiveLastSeen'),
            'hiveLastSeen is present, so an agent can tell no hive has been heard from'
          ).toBe(true);
          expect(kickoffPayload.hiveLastSeen, 'no hive can report yet').toBeNull();
          expect(kickoffPayload.existing, 'a first request is not an existing one').toBeUndefined();

          const afterKickoff = requestRows(archive.persistTo);
          expect(afterKickoff, 'deep_research stored exactly one row').toHaveLength(1);
          const stored = afterKickoff[0] as RequestRow;
          expect(stored.id, 'the row id is the answered sessionId').toBe(kickoffPayload.sessionId);
          expect(stored.topic, 'the row keeps the topic').toBe(LONG_TOPIC);
          expect(stored.status, 'the row is queued').toBe('queued');
          expect(stored.mode, 'the row keeps the mode').toBe('depth');
          expect(stored.max_rounds, 'the row keeps the depth round count').toBe(3);
          expect(stored.requested_by_client_id, 'the row names the authenticated client').not.toBe(
            ''
          );

          const result = await agent.callTool({
            name: 'deep_research_result',
            arguments: { sessionId: kickoffPayload.sessionId },
          });
          process.stdout.write(`[TOOL-005] deep_research_result -> ${textOf(result)}\n`);
          expect(answerOf(result).isError, 'deep_research_result is admitted').toBeFalsy();
          const resultPayload = payloadOf(result);
          expect(resultPayload.sessionId, 'the result names the same session').toBe(
            kickoffPayload.sessionId
          );
          expect(resultPayload.status, 'the result reports the row status').toBe('queued');
          expect(resultPayload.terminal, 'a queued request is not terminal').toBe(false);
          expect(resultPayload.mode, 'the result reports the row mode').toBe('depth');
          expect(resultPayload.nextPollAfterMs, 'a queued depth request polls after 1500ms').toBe(
            1500
          );
          const progress = resultPayload.progress as Record<string, unknown>;
          expect(progress, 'the result carries progress').toBeDefined();
          expect(progress.maxRounds, 'progress.maxRounds is the row round count').toBe(3);
          expect(progress.round, 'a queued request has run no round').toBe(0);
          expect(
            Object.keys(progress).sort(),
            'progress carries the device’s six integers'
          ).toEqual([
            'elapsedMs',
            'findingsVerified',
            'maxRounds',
            'round',
            'subQuestionsClosed',
            'subQuestionsTotal',
          ]);
          const gate = resultPayload.gate as Record<string, unknown>;
          expect(gate, 'the gate is always emitted').toBeDefined();
          expect(gate.admitted, 'a queued request admits no evidence').toBe(false);
          expect(gate.missingComponents, 'no component is missing yet').toEqual([]);
          expect(gate.independentSourceCount, 'no source has been counted').toBe(0);
          expect(gate.reasonCode, 'a queued request is in progress').toBe('in_progress');
          expect(resultPayload.hiveLastSeen, 'no hive can report yet').toBeNull();

          // ── TC-4 / TC-5 — a short topic is quick, and a repeat reuses the row.
          const quick = await agent.callTool({
            name: 'quick_research',
            arguments: { topic: SHORT_TOPIC },
          });
          process.stdout.write(`[TOOL-005] quick_research -> ${textOf(quick)}\n`);
          const quickPayload = payloadOf(quick);
          expect(quickPayload.mode, 'quick_research is always quick').toBe('quick');
          expect(quickPayload.pollAfterMs, 'quick polls after 500ms').toBe(500);
          expect(quickPayload.estimatedMs, 'quick estimates 180000ms').toBe(180_000);
          expect(quickPayload.status, 'a fresh quick request is queued').toBe('queued');

          const rowsBeforeRepeat = requestRows(archive.persistTo).length;
          const repeat = await agent.callTool({
            name: 'quick_research',
            arguments: { topic: SHORT_TOPIC_REPEAT },
          });
          process.stdout.write(`[TOOL-005] quick_research (repeat) -> ${textOf(repeat)}\n`);
          const repeatPayload = payloadOf(repeat);
          expect(repeatPayload.sessionId, 'a repeat answers the same session').toBe(
            quickPayload.sessionId
          );
          expect(repeatPayload.existing, 'a repeat says the request already existed').toBe(true);
          expect(requestRows(archive.persistTo).length, 'a repeat adds no row').toBe(
            rowsBeforeRepeat
          );

          const tiny = await agent.callTool({
            name: 'deep_research',
            arguments: { topic: TINY_TOPIC },
          });
          process.stdout.write(`[TOOL-005] deep_research (short topic) -> ${textOf(tiny)}\n`);
          const tinyPayload = payloadOf(tiny);
          expect(tinyPayload.mode, 'a topic under 40 characters with no focus is quick').toBe(
            'quick'
          );
          expect(tinyPayload.mode, 'mode is never auto on the wire').not.toBe('auto');

          // ── TC-6 / TC-7 — explicit options are stored, and waitMs really waits.
          const breadth = await agent.callTool({
            name: 'deep_research',
            arguments: {
              topic: 'Breadth over the Sorrel relay network',
              mode: 'breadth',
              maxRounds: 2,
              focus: ['mirrors'],
              onBudgetExhausted: 'partial',
            },
          });
          process.stdout.write(`[TOOL-005] deep_research (breadth) -> ${textOf(breadth)}\n`);
          const breadthPayload = payloadOf(breadth);
          expect(breadthPayload.mode, 'an explicit mode wins').toBe('breadth');
          expect(breadthPayload.estimatedMs, 'breadth 2 rounds estimates 90000ms').toBe(90_000);
          expect(breadthPayload.pollAfterMs, 'breadth polls after 1500ms').toBe(1500);

          const breadthRow = requestRows(archive.persistTo).find(
            (row) => row.id === breadthPayload.sessionId
          );
          expect(breadthRow, 'the breadth request has a row').toBeDefined();
          const storedBreadth = breadthRow as RequestRow;
          expect(storedBreadth.mode, 'the row keeps mode breadth').toBe('breadth');
          expect(storedBreadth.max_rounds, 'the row keeps max rounds 2').toBe(2);
          expect(storedBreadth.focus, 'the row keeps the focus for the hive').not.toBeNull();
          expect(String(storedBreadth.focus), 'the row keeps the focus value').toContain('mirrors');
          expect(
            storedBreadth.on_budget_exhausted,
            'the row keeps the budget rule for the hive'
          ).toBe('partial');

          const waitedFrom = Date.now();
          const waited = await agent.callTool({
            name: 'deep_research_result',
            arguments: { sessionId: breadthPayload.sessionId, waitMs: 1000 },
          });
          const waitedMs = Date.now() - waitedFrom;
          process.stdout.write(
            `[TOOL-005] deep_research_result (waitMs 1000) answered after ${waitedMs}ms -> ${textOf(waited)}\n`
          );
          expect(waitedMs, 'waitMs 1000 really waits at least 1000ms').toBeGreaterThanOrEqual(1000);
          expect(payloadOf(waited).sessionId, 'the waited read names the same session').toBe(
            breadthPayload.sessionId
          );

          // ── TC-8 / TC-9 — the reader is refused, and a blank topic stores nothing.
          const rowsBeforeRefusals = requestRows(archive.persistTo).length;
          const refused = await reader.callTool({
            name: 'deep_research',
            arguments: { topic: REFUSED_TOPIC },
          });
          const refusedEnvelope = refusalOf(refused);
          process.stdout.write(`[TOOL-005] rsch-reader deep_research -> ${textOf(refused)}\n`);
          expect(answerOf(refused).isError, 'the reader is refused').toBe(true);
          expect(refusedEnvelope.code, 'the reader is refused KEY_SCOPE_MISSING').toBe(
            'KEY_SCOPE_MISSING'
          );
          expect(
            String(refusedEnvelope.message),
            'the refusal names the scope the tool requires'
          ).toContain('research:request');
          expect(
            requestRows(archive.persistTo).filter((row) => row.topic === REFUSED_TOPIC),
            'a refused request reaches no row'
          ).toHaveLength(0);

          const unknown = await agent.callTool({
            name: 'deep_research_result',
            arguments: { sessionId: UNKNOWN_SESSION_ID },
          });
          const unknownEnvelope = refusalOf(unknown);
          process.stdout.write(
            `[TOOL-005] deep_research_result (unknown id) -> ${textOf(unknown)}\n`
          );
          expect(answerOf(unknown).isError, 'an unknown id is refused').toBe(true);
          expect(unknownEnvelope.code, 'an unknown id answers NOT_FOUND').toBe('NOT_FOUND');
          expect(String(unknownEnvelope.message), 'the refusal says what is missing').toContain(
            'research session does not exist'
          );

          for (const name of ['deep_research', 'quick_research'] as const) {
            const blank = await agent.callTool({ name, arguments: { topic: BLANK_TOPIC } });
            const blankEnvelope = refusalOf(blank);
            process.stdout.write(`[TOOL-005] ${name} (blank topic) -> ${textOf(blank)}\n`);
            expect(answerOf(blank).isError, `${name} refuses a blank topic`).toBe(true);
            expect(blankEnvelope.code, `${name} answers INVALID_ARGUMENT`).toBe('INVALID_ARGUMENT');
            expect(String(blankEnvelope.message), `${name} says the topic is required`).not.toBe(
              ''
            );
          }
          expect(requestRows(archive.persistTo).length, 'a blank topic adds no row').toBe(
            rowsBeforeRefusals
          );
        } finally {
          await agent.close();
          await reader.close();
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

  it('TOOL-005-RESULT-STATE ends the poll on delivered, cancelled and failed', async () => {
    // Imported here, not at the top: a static import of a module that does not
    // exist yet would fail this file at collection time and hide the door's own
    // RED for the integration proof above.
    const { researchResultState } = await import('../../src/door/tools/research');

    const statuses = [
      'queued',
      'claimed',
      'cancel_requested',
      'delivered',
      'cancelled',
      'failed',
    ] as const;
    const modes = ['quick', 'depth', 'breadth'] as const;

    for (const status of statuses) {
      for (const mode of modes) {
        const state = researchResultState(status, mode);
        const terminal = status === 'delivered' || status === 'cancelled' || status === 'failed';
        process.stdout.write(
          `[TOOL-005] researchResultState(${status}, ${mode}) -> ${JSON.stringify(state)}\n`
        );
        expect(state.terminal, `${status} in ${mode} is terminal: ${terminal}`).toBe(terminal);
        expect(
          state.nextPollAfterMs,
          `${status} in ${mode} polls after ${terminal ? 0 : mode === 'quick' ? 500 : 1500}`
        ).toBe(terminal ? 0 : mode === 'quick' ? 500 : 1500);
        expect(state.reasonCode, `${status} answers a reason code`).not.toBe('');
      }
    }

    // ── TC-10 — delivered ends the poll, which the device's list did not.
    expect(researchResultState('delivered', 'depth')).toMatchObject({
      terminal: true,
      nextPollAfterMs: 0,
    });

    // ── TC-11 — a queued quick request polls after 500ms.
    expect(researchResultState('queued', 'quick').nextPollAfterMs).toBe(500);

    // ── the three open statuses are in progress and never terminal.
    for (const status of ['queued', 'claimed', 'cancel_requested'] as const) {
      expect(researchResultState(status, 'depth')).toMatchObject({
        terminal: false,
        reasonCode: 'in_progress',
      });
    }

    // ── a cancelled request says so, and its report is partial.
    expect(researchResultState('cancelled', 'depth')).toMatchObject({
      terminal: true,
      reasonCode: 'cancelled',
      stopReason: 'cancelled',
      partial: true,
    });

    // ── a failed request says so.
    expect(researchResultState('failed', 'depth')).toMatchObject({
      terminal: true,
      reasonCode: 'failed',
    });
  });

  it('TOOL-005-MODE-BOUNDARY resolves the mode at 40 characters and defaults the round counts', async () => {
    // Imported here for the same reason as the case above: a static import of a
    // module that did not exist yet would fail this file at collection time.
    const { defaultMaxRounds, resolveMode } = await import('../../src/door/tools/research');

    /** A topic of exactly `length` characters with no whitespace at its edges. */
    const topicOfLength = (length: number): string => 'a'.repeat(length);
    const underBoundary = topicOfLength(39);
    const atBoundary = topicOfLength(40);
    expect(underBoundary.length, 'the short topic is 39 characters').toBe(39);
    expect(atBoundary.length, 'the boundary topic is 40 characters').toBe(40);

    // ── TC-12 — the 40-character boundary, both sides of it.
    expect(resolveMode({ topic: underBoundary }), '39 characters with no focus is quick').toBe(
      'quick'
    );
    expect(resolveMode({ topic: atBoundary }), '40 characters with no focus is depth').toBe(
      'depth'
    );

    // ── TC-13 — a focus widens even a short topic to depth.
    expect(
      resolveMode({ topic: 'Short topic', focus: ['mirrors'] }),
      'a short topic with a focus is depth'
    ).toBe('depth');

    // ── TC-14 — `auto` is an input word only: it resolves by the same rule.
    expect(
      resolveMode({ topic: 'Short topic', mode: 'auto' }),
      'auto on a short topic is quick'
    ).toBe('quick');
    expect(resolveMode({ topic: underBoundary, mode: 'auto' }), 'auto is never a stored mode').toBe(
      'quick'
    );

    // ── TC-15 — the device's round defaults, its override and its cap.
    expect(defaultMaxRounds('quick'), 'quick runs 1 round').toBe(1);
    expect(defaultMaxRounds('breadth'), 'breadth runs 5 rounds').toBe(5);
    expect(defaultMaxRounds('depth'), 'depth runs 3 rounds').toBe(3);
    expect(defaultMaxRounds('depth', 25), 'an override is capped at 20 rounds').toBe(20);
    expect(defaultMaxRounds('depth', 0), 'a zero override keeps the depth default').toBe(3);
  });
});
