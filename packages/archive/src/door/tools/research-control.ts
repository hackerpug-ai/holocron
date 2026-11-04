/**
 * TOOL-006 — `deep_research_control` at the door, over EMB-001's
 * `research_requests` table.
 *
 * The pre-split device cancelled or steered an in-process Mastra session
 * (`packages/platform/src/mcp/executor.ts:669-779`, with the latch and the
 * steering write in `packages/platform/src/research/kickoff.ts:224-275`). The
 * door has no workflow to signal and no running hive to steer this sprint:
 * TOOL-005 stores ONE `research_requests` row per request, so the two controls
 * become two writes on that row.
 *
 * The rules this module keeps:
 *
 * - A queued cancel ends the request in ONE write: `status` and the stored
 *   control land in the same `UPDATE`, as `03-data-schema.md` states ("A queued
 *   cancel sets `cancelled` in the same write"). A second write to cancel would
 *   leave a window where the row is cancelled but the control is missing.
 * - A steer is stored, never dropped: it is appended to
 *   `research_requests.pending_controls` for the hive check-in of a later sprint
 *   to read, exactly as the device stored it on `plan.controlRequests`. Nothing
 *   runs it here, and nothing pretends to.
 * - EVERY accepted control is stored, cancels included, with its
 *   `controlRequestKey` — the replay lookup is a read of that column, so the
 *   column is what makes a repeat answer `replay: true`.
 * - `controlRequestKey` defaults to the device's own derivation: the first 32 hex
 *   characters of SHA-256 over the JSON of `sessionId`, `action`, `note`,
 *   `addSubQuestions`, `dropSubQuestions`, `stop` and `extendBudget` with `null`
 *   for each field the caller left out. A second caller who means the same
 *   control computes the same key, and the door recognises the repeat. Web
 *   Crypto's `crypto.subtle` gives the digest: this Worker runs on workerd with
 *   no `nodejs_compat`, so `node:crypto` is not available here.
 * - The REPLAY lookup happens before the cancel writes and AFTER the steer's
 *   state check, which is the device's own order (`executor.ts:686-760`): a
 *   repeat cancel of a cancelled request replays, while a repeat steer of a
 *   cancelled request is refused `INVALID_STATE`. Reversing those two would make
 *   the second call replay a control the request can no longer accept.
 * - A new-key cancel of an already cancelled request is ACCEPTED and answers
 *   `cancelled`: the cancel is latched, not refused (`kickoff.ts:224-275`).
 * - The running-cancel branch is NOT built. A `claimed` or `cancel_requested`
 *   row cannot exist this sprint — only the hive of a later sprint creates one —
 *   and those rows, like `delivered` and `failed`, answer `INVALID_STATE` and
 *   are not written. Building them here would guess at states the archive cannot
 *   observe.
 * - A degenerate case the fixture may produce: an unknown id answers `NOT_FOUND`
 *   before anything is read from or written to the table.
 * - `appliesAtRound` is the device's `(round ?? 0) + 1`, read from the row's own
 *   `progress` column. No hive has reported a round yet, so it is 1, and it stays
 *   honest once one has.
 * - An expected failure is a `toolFailure(refusal(...))` result, never a thrown
 *   error, so a refusal reaches the caller as `isError: true` with a named code.
 */
import { z } from 'zod';
import { refusal, toolFailure } from '../errors';
import type { DoorToolContext } from './documents';
import { OPEN_STATUSES, researchResultState } from './research';

/**
 * `deep_research_control` input: the device's shape, unchanged
 * (`packages/platform/src/tools/schemas/research.ts:160-171`).
 */
export const deepResearchControlInputSchema = z.object({
  sessionId: z.string().uuid(),
  action: z.enum(['cancel', 'steer']),
  note: z.string().optional(),
  addSubQuestions: z.array(z.string().min(1)).optional(),
  dropSubQuestions: z.array(z.string().min(1)).optional(),
  stop: z.boolean().optional(),
  extendBudget: z.boolean().optional(),
  controlRequestKey: z.string().min(1).optional(),
});

/**
 * `deep_research_control` output: the device's answer shape, unchanged
 * (`packages/platform/src/tools/schemas/research.ts:173-181`). No field is
 * added: a control answers what happened to the control, and the request's own
 * state is read with `deep_research_result`.
 */
export const deepResearchControlOutputSchema = z.object({
  sessionId: z.string().uuid(),
  action: z.enum(['cancel', 'steer']),
  accepted: z.boolean(),
  status: z.string().min(1),
  controlRequestKey: z.string().min(1),
  replay: z.boolean(),
  appliesAtRound: z.number().int().nonnegative().optional(),
});

/**
 * The one row a control reads: its status (what the control may do), its
 * `progress` (the round a steer applies at) and its stored controls (the replay
 * lookup's only source).
 */
export const SELECT_CONTROL_TARGET_SQL = `SELECT id, status, progress, pending_controls
  FROM research_requests WHERE id = ?`;

/**
 * The queued cancel: ONE statement. The status, the stored control and the
 * timestamp move together, so no reader can observe a cancelled row without the
 * control that ended it.
 */
export const UPDATE_CANCEL_SQL = `UPDATE research_requests
  SET status = 'cancelled', pending_controls = ?, updated_at = ?
  WHERE id = ?`;

/** The steer write: the stored control list and the timestamp, and nothing else. */
export const UPDATE_CONTROLS_SQL = `UPDATE research_requests
  SET pending_controls = ?, updated_at = ?
  WHERE id = ?`;

/** One control as `pending_controls` stores it: the device's own field names. */
type StoredControl = Record<string, unknown>;

/** The control target as the lookup returns it. */
type ControlTargetRow = {
  readonly id: string;
  readonly status: string;
  readonly progress: string | null;
  readonly pending_controls: string | null;
};

/** An accepted control's answer, which both actions build. */
type ControlAnswer = {
  readonly sessionId: string;
  readonly action: 'cancel' | 'steer';
  readonly accepted: boolean;
  readonly status: string;
  readonly controlRequestKey: string;
  readonly replay: boolean;
  readonly appliesAtRound?: number;
};

/** The shape the input schema parses, named once for the helpers below. */
type ControlInput = z.infer<typeof deepResearchControlInputSchema>;

/** A refusal's text, as the door states every expected failure. */
function namedRefusal(code: string, message: string, action: string): unknown {
  return toolFailure(refusal(code, message, action));
}

/** SHA-256 hex of a string, through the Worker's own Web Crypto. */
async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

/**
 * The device's control key (`executor.ts:673-684`): the first 32 hex characters
 * of SHA-256 over the seven fields in the device's own order, each `null` when
 * the caller left it out. The field order is part of the derivation — a key
 * computed over a different order is a different key, and a repeat would stop
 * replaying.
 */
export async function controlRequestKeyFor(input: {
  readonly sessionId: string;
  readonly action: 'cancel' | 'steer';
  readonly note?: string;
  readonly addSubQuestions?: readonly string[];
  readonly dropSubQuestions?: readonly string[];
  readonly stop?: boolean;
  readonly extendBudget?: boolean;
}): Promise<string> {
  const payload = JSON.stringify({
    sessionId: input.sessionId,
    action: input.action,
    note: input.note ?? null,
    addSubQuestions: input.addSubQuestions ?? null,
    dropSubQuestions: input.dropSubQuestions ?? null,
    stop: input.stop ?? null,
    extendBudget: input.extendBudget ?? null,
  });
  return (await sha256Hex(payload)).slice(0, 32);
}

/**
 * The controls a row holds. A null column is an empty list; unreadable JSON — a
 * value no writer in this repository produces — is also an empty list, because a
 * control list that cannot be parsed must not stop a caller from storing its own
 * control.
 */
export function parseControls(value: string | null): readonly StoredControl[] {
  if (value === null || value === '') return [];
  try {
    const parsed: unknown = JSON.parse(value);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (entry): entry is StoredControl =>
        typeof entry === 'object' && entry !== null && !Array.isArray(entry)
    );
  } catch {
    // Unreadable: the row still accepts a new control.
    return [];
  }
}

/** One stored control's string field, or `null` when it does not carry one. */
function stringField(control: StoredControl, field: string): string | null {
  const value = control[field];
  return typeof value === 'string' ? value : null;
}

/** One stored control's non-negative integer field, or `null`. */
function roundField(control: StoredControl): number | null {
  const value = Number(control.appliesAtRound);
  return Number.isFinite(value) && value >= 0 ? Math.floor(value) : null;
}

/**
 * The round a request has run, read from its own `progress` column. No hive has
 * reported one this sprint, so it is 0 and the steer applies at round 1.
 */
export function storedRound(progress: string | null): number {
  if (progress === null || progress === '') return 0;
  try {
    const parsed: unknown = JSON.parse(progress);
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return 0;
    const value = Number((parsed as Record<string, unknown>).round);
    return Number.isFinite(value) && value >= 0 ? Math.floor(value) : 0;
  } catch {
    // Unreadable progress: no round has been recorded.
    return 0;
  }
}

/** True when the request is still open, which is the only state a steer accepts. */
function isOpen(status: string): boolean {
  return (OPEN_STATUSES as readonly string[]).includes(status);
}

/** One refusal for a request the action cannot apply to. */
function invalidState(sessionId: string, status: string, action: 'cancel' | 'steer'): unknown {
  return namedRefusal(
    'INVALID_STATE',
    action === 'cancel'
      ? `deep_research_control cancels a queued request: ${sessionId} is ${status}`
      : `deep_research_control cannot steer a request that is ${status}: ${sessionId}`,
    action === 'cancel'
      ? 'Read the request with deep_research_result. This door cancels a request that is still queued; a request the hive has already claimed or delivered is not cancelled here.'
      : 'Read the request with deep_research_result. Only a queued, claimed or cancel-requested request takes steering.'
  );
}

/**
 * `deep_research_control`: cancel a queued request at once, store a steer for the
 * hive's later check-in, and replay a repeated control request.
 *
 * The read order is the contract, per action:
 *
 * - an unknown id answers `NOT_FOUND` before anything else;
 * - a cancel replays a stored key first, then writes — a repeat cancel of a
 *   cancelled request must replay rather than be refused;
 * - a steer checks the request's state first, then replays — a repeat steer of a
 *   cancelled request must be refused `INVALID_STATE` rather than replay a
 *   control the request can no longer accept.
 */
export async function deepResearchControl(input: unknown, ctx: DoorToolContext): Promise<unknown> {
  const parsed = deepResearchControlInputSchema.safeParse(input);
  if (!parsed.success) {
    return namedRefusal(
      'INVALID_ARGUMENT',
      `deep_research_control needs a sessionId and an action: ${parsed.error.message}`,
      'Send {sessionId, action} where action is cancel or steer; note, addSubQuestions, dropSubQuestions, stop, extendBudget and controlRequestKey are optional.'
    );
  }
  const request: ControlInput = parsed.data;
  const { sessionId, action } = request;
  const sentKey = request.controlRequestKey?.trim();
  const controlRequestKey =
    sentKey === undefined || sentKey === '' ? await controlRequestKeyFor(request) : sentKey;

  const row = await ctx.db
    .prepare(SELECT_CONTROL_TARGET_SQL)
    .bind(sessionId)
    .first<ControlTargetRow>();
  if (row === null || row === undefined) {
    return namedRefusal(
      'NOT_FOUND',
      'research session does not exist',
      'Call deep_research or quick_research first, then control the sessionId it answered.'
    );
  }

  const controls = parseControls(row.pending_controls);

  if (action === 'cancel') {
    // A repeat cancel replays: every accepted control, cancels included, is on
    // the row with its key, which is what this lookup reads.
    const prior = controls.find(
      (control) =>
        stringField(control, 'controlRequestKey') === controlRequestKey &&
        stringField(control, 'action') === 'cancel'
    );
    if (prior !== undefined) {
      return {
        sessionId,
        action,
        accepted: true,
        status: row.status,
        controlRequestKey,
        replay: true,
      } satisfies ControlAnswer;
    }

    // A queued request ends now; an already cancelled one latches without a
    // refusal. Any other status is a row this door does not cancel: the running
    // and delivered branches belong to the sprints that can create those rows.
    if (row.status !== 'queued' && row.status !== 'cancelled') {
      return invalidState(sessionId, row.status, action);
    }

    const now = new Date().toISOString();
    const next = [...controls, { action: 'cancel', controlRequestKey, createdAt: now }];
    await ctx.db.prepare(UPDATE_CANCEL_SQL).bind(JSON.stringify(next), now, sessionId).run();

    return {
      sessionId,
      action,
      accepted: true,
      status: 'cancelled',
      controlRequestKey,
      replay: false,
    } satisfies ControlAnswer;
  }

  // A steer the request can no longer accept is refused before the replay
  // lookup, so a repeated steer of a cancelled request never answers `replay`.
  if (!isOpen(row.status)) return invalidState(sessionId, row.status, action);

  const priorSteer = controls.find(
    (control) =>
      stringField(control, 'controlRequestKey') === controlRequestKey &&
      stringField(control, 'action') === 'steer'
  );
  if (priorSteer !== undefined) {
    const storedAt = roundField(priorSteer);
    return {
      sessionId,
      action,
      accepted: true,
      status: row.status,
      controlRequestKey,
      replay: true,
      ...(storedAt === null ? {} : { appliesAtRound: storedAt }),
    } satisfies ControlAnswer;
  }

  const appliesAtRound = storedRound(row.progress) + 1;
  const now = new Date().toISOString();
  const control = {
    action: 'steer',
    controlRequestKey,
    note: request.note ?? null,
    addSubQuestions: request.addSubQuestions ?? [],
    dropSubQuestions: request.dropSubQuestions ?? [],
    stop: Boolean(request.stop),
    extendBudget: Boolean(request.extendBudget),
    appliesAtRound,
    createdAt: now,
  };
  await ctx.db
    .prepare(UPDATE_CONTROLS_SQL)
    .bind(JSON.stringify([...controls, control]), now, sessionId)
    .run();

  return {
    sessionId,
    action,
    accepted: true,
    status: row.status,
    controlRequestKey,
    replay: false,
    appliesAtRound,
  } satisfies ControlAnswer;
}
