/**
 * TOOL-005 — `deep_research`, `quick_research` and `deep_research_result` at the
 * door, over EMB-001's `research_requests` table.
 *
 * The pre-split device started an in-process Mastra workflow and answered a
 * session snapshot (`packages/platform/src/mcp/executor.ts:472-668`, with the
 * numbers from `packages/platform/src/research/kickoff.ts:60-100`). The door has
 * no workflow to start and no queue to publish to: a kickoff stores ONE
 * `research_requests` row and answers the device's shape at once, and the hive
 * that claims the row in a later sprint is the only thing that ever runs the
 * research. `deep_research_result` reads that row back.
 *
 * The rules this module keeps:
 *
 * - The three names, their input schemas and their output schemas are the
 *   pre-split ones, with one additive field: `hiveLastSeen`. It is `null` until
 *   a later sprint adds check-ins, because no hive can report yet — a fabricated
 *   time would tell an agent a hive had been heard from when none exists.
 * - `mode` is resolved exactly as the device resolves it: an explicit mode wins,
 *   a trimmed topic under 40 characters with no focus is `quick`, and everything
 *   else is `depth`. `auto` is an input word only; it is never answered.
 * - The numbers are the device's: `maxRounds` quick 1, breadth 5, depth 3, capped
 *   at 20; `estimatedMs` quick 180000, breadth rounds x 45000, depth rounds x
 *   40000; `pollAfterMs` quick 500, otherwise 1500.
 * - A repeat answers the same `sessionId` and `existing: true` while the first
 *   request is still open. The key is the device's own
 *   (`rk-<mode>-<sha256 of mode|lowercased trimmed topic|conversationId>`), and
 *   migration 0003's partial unique index on `idempotency_key` — unique only for
 *   `queued`, `claimed` and `cancel_requested` — is what makes two live requests
 *   unable to race. A lost race re-reads the winner's row instead of failing.
 * - The row stores topic, mode, maxRounds, focus, onBudgetExhausted and
 *   conversationId, because the hive that reads them arrives in a later sprint.
 * - A blank topic is refused `INVALID_ARGUMENT` and stores nothing: the schema's
 *   `min(1)` lets three spaces through, so the handler trims and checks.
 * - `researchResultState` is the ONE table of the six request statuses. Its
 *   `terminal` list is delivered, cancelled and failed — not the device's
 *   completed/failed/cancelled, which left `delivered` polling forever.
 * - `gate` is always emitted, even though the pre-split schema marks it
 *   optional: agents read it, and a schema diff alone would not catch its loss.
 * - An expected failure is a `toolFailure(refusal(...))` result, never a thrown
 *   error, so a refusal reaches the caller as `isError: true` with a named code.
 *
 * Web-standard APIs only (this Worker runs on workerd with no nodejs_compat):
 * `crypto.randomUUID`, `crypto.subtle` and `setTimeout`.
 */
import { z } from 'zod';
import { refusal, toolFailure } from '../errors';
import type { DoorToolContext } from './documents';

/** The three modes a request can hold. `auto` is an input word, never a stored one. */
export type ResearchMode = 'quick' | 'depth' | 'breadth';

/** The six statuses `research_requests` holds (`03-data-schema.md`). */
export type RequestStatus =
  | 'queued'
  | 'claimed'
  | 'cancel_requested'
  | 'delivered'
  | 'cancelled'
  | 'failed';

/** The statuses migration 0003's open-key unique index covers. */
export const OPEN_STATUSES: readonly RequestStatus[] = ['queued', 'claimed', 'cancel_requested'];

/** The device's round cap, from `kickoff.ts:73`. */
export const MAX_ROUNDS_CAP = 20;

/** The device's `waitMs` cap, from `executor.ts:504`. */
export const MAX_WAIT_MS = 60_000;

/** The mode word `deep_research` accepts. `auto` is resolved before it is stored. */
const researchKickoffModeSchema = z.enum(['auto', 'depth', 'breadth']);

/** The mode word every answer carries. `auto` is never one of them. */
const researchResultModeSchema = z.enum(['quick', 'depth', 'breadth']);

/**
 * The shared kickoff answer: the device's `researchKickoffOutputSchema` plus the
 * one additive field the split promises. `hiveLastSeen` is `null` while no hive
 * has checked in, which is every request this sprint can create.
 */
export const researchKickoffOutputSchema = z.object({
  sessionId: z.string().uuid(),
  status: z.string().min(1),
  mode: researchResultModeSchema,
  existing: z.boolean().optional(),
  pollAfterMs: z.number().int().nonnegative(),
  estimatedMs: z.number().int().nonnegative(),
  hiveLastSeen: z.string().nullable().optional(),
});

/** `deep_research` input: the device's shape, unchanged. */
export const deepResearchInputSchema = z.object({
  topic: z.string().min(1),
  mode: researchKickoffModeSchema.optional(),
  maxRounds: z.number().int().positive().optional(),
  focus: z.array(z.string().min(1)).optional(),
  onBudgetExhausted: z.enum(['partial', 'ask']).optional(),
  conversationId: z.string().uuid().optional(),
});

/** `deep_research` output: the shared kickoff answer. */
export const deepResearchOutputSchema = researchKickoffOutputSchema;

/** `quick_research` input: the device's shape, unchanged. */
export const quickResearchInputSchema = z.object({
  topic: z.string().min(1),
  focus: z.array(z.string().min(1)).optional(),
  conversationId: z.string().uuid().optional(),
});

/** `quick_research` output: the shared kickoff answer. */
export const quickResearchOutputSchema = researchKickoffOutputSchema;

/** The device's six progress integers. */
const researchProgressSchema = z.object({
  round: z.number().int().nonnegative(),
  maxRounds: z.number().int().nonnegative(),
  subQuestionsTotal: z.number().int().nonnegative(),
  subQuestionsClosed: z.number().int().nonnegative(),
  findingsVerified: z.number().int().nonnegative(),
  elapsedMs: z.number().int().nonnegative(),
});

/** The device's evidence gate. */
const researchGateSchema = z.object({
  admitted: z.boolean(),
  missingComponents: z.array(z.string()),
  independentSourceCount: z.number().int().nonnegative(),
  reasonCode: z.string(),
});

/** `deep_research_result` input: the device's shape, unchanged. */
export const deepResearchResultInputSchema = z.object({
  sessionId: z.string().uuid(),
  waitMs: z.number().int().min(0).max(MAX_WAIT_MS).optional(),
  includeFindings: z.boolean().optional(),
});

/**
 * `deep_research_result` output: the device's shape plus `hiveLastSeen`.
 *
 * `gate` stays optional here because the pre-split schema marks it optional and
 * this schema is the pre-split one; the handler emits it on every answer anyway,
 * which is the rule that matters to an agent.
 */
export const deepResearchResultOutputSchema = z.object({
  sessionId: z.string().uuid(),
  status: z.string().min(1),
  phase: z.string().optional(),
  terminal: z.boolean(),
  mode: researchResultModeSchema,
  progress: researchProgressSchema,
  summary: z.string().optional(),
  findings: z.unknown().optional(),
  gaps: z.unknown().optional(),
  documentId: z.string().uuid().optional(),
  coverageScore: z.number().optional(),
  partial: z.boolean().optional(),
  stopReason: z.string().optional(),
  elapsedMs: z.number().int().nonnegative(),
  nextPollAfterMs: z.number().int().nonnegative(),
  gate: researchGateSchema.optional(),
  hiveLastSeen: z.string().nullable().optional(),
});

/** One `research_requests` row as the result read returns it. */
type RequestRow = {
  readonly id: string;
  readonly topic: string;
  readonly mode: string;
  readonly max_rounds: number | null;
  readonly status: string;
  readonly progress: string | null;
  readonly document_id: string | null;
  readonly failure_reason: string | null;
  readonly created_at: string;
  readonly updated_at: string;
};

/** The open request a repeat answers, as the lookup returns it. */
type OpenRequestRow = {
  readonly id: string;
  readonly status: string;
  readonly mode: string;
  readonly max_rounds: number | null;
};

/** The one row a kickoff inserts. `status` is `queued`: no hive has claimed it. */
export const INSERT_REQUEST_SQL = `INSERT INTO research_requests
  (id, topic, mode, max_rounds, focus, on_budget_exhausted, conversation_id,
   idempotency_key, status, claim_generation, requested_by_client_id, created_at, updated_at)
  VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'queued', 0, ?, ?, ?)`;

/**
 * The repeat lookup. It reads only the statuses the open-key index covers, so a
 * terminal request with the same key never answers as an existing one: a client
 * may resubmit the same topic after its report was delivered.
 */
export const SELECT_OPEN_REQUEST_SQL = `SELECT id, status, mode, max_rounds
  FROM research_requests
 WHERE idempotency_key = ? AND status IN ('queued', 'claimed', 'cancel_requested')
 LIMIT 1`;

/** The one row `deep_research_result` reads. */
export const SELECT_REQUEST_SQL = `SELECT id, topic, mode, max_rounds, status, progress,
       document_id, failure_reason, created_at, updated_at
  FROM research_requests WHERE id = ?`;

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
 * The device's idempotency key (`kickoff.ts:89-100`): the mode, the lowercased
 * trimmed topic and the conversation id, digested and truncated to 32 hex
 * characters. Two callers that mean the same request compute the same key.
 */
export async function idempotencyKeyFor(
  topic: string,
  mode: ResearchMode,
  conversationId?: string
): Promise<string> {
  const digest = await sha256Hex(
    `research-kickoff|${mode}|${topic.trim().toLowerCase()}|${conversationId ?? ''}`
  );
  return `rk-${mode}-${digest.slice(0, 32)}`;
}

/**
 * The device's mode rule (`kickoff.ts:61-70`): an explicit mode wins, a trimmed
 * topic under 40 characters with no focus is `quick`, everything else is
 * `depth`. `auto` is never returned.
 */
export function resolveMode(input: {
  readonly topic: string;
  readonly mode?: 'auto' | 'depth' | 'breadth' | 'quick';
  readonly focus?: readonly string[];
  readonly forceQuick?: boolean;
}): ResearchMode {
  if (input.forceQuick === true) return 'quick';
  if (input.mode === 'depth' || input.mode === 'breadth' || input.mode === 'quick') {
    return input.mode;
  }
  const topic = input.topic.trim();
  if (topic.length < 40 && (input.focus === undefined || input.focus.length === 0)) return 'quick';
  return 'depth';
}

/** The device's round default and cap (`kickoff.ts:72-77`). */
export function defaultMaxRounds(mode: ResearchMode, override?: number): number {
  if (typeof override === 'number' && override > 0) return Math.min(override, MAX_ROUNDS_CAP);
  if (mode === 'quick') return 1;
  if (mode === 'breadth') return 5;
  return 3;
}

/** The device's estimate (`kickoff.ts:79-83`). */
export function estimatedMsFor(mode: ResearchMode, maxRounds: number): number {
  if (mode === 'quick') return 180_000;
  if (mode === 'breadth') return maxRounds * 45_000;
  return maxRounds * 40_000;
}

/** The device's poll delay (`kickoff.ts:85-87`). */
export function pollAfterMsFor(mode: ResearchMode): number {
  return mode === 'quick' ? 500 : 1_500;
}

/** The reason code each status answers. `delivered` has no evidence to admit yet. */
const REASON_CODE: Record<RequestStatus, string> = {
  queued: 'in_progress',
  claimed: 'in_progress',
  cancel_requested: 'in_progress',
  delivered: 'pending_evidence',
  cancelled: 'cancelled',
  failed: 'failed',
};

/** What one status means to a polling agent. */
export type ResearchResultState = {
  readonly terminal: boolean;
  readonly nextPollAfterMs: number;
  readonly reasonCode: string;
  readonly stopReason?: string;
  readonly partial?: boolean;
};

/**
 * The ONE table of the six request statuses.
 *
 * `terminal` is delivered, cancelled and failed. The device's list was
 * completed/failed/cancelled, which left `delivered` polling forever — the
 * anti-pattern this function exists to prevent. A terminal status answers
 * `nextPollAfterMs` 0 so a polling agent stops; the three open statuses answer
 * the mode's own delay.
 *
 * `stopReason` and `partial` are stated here rather than in the handler so the
 * whole meaning of a status lives in one place; the handler only substitutes the
 * hive's own failure reason when the row carries one.
 */
export function researchResultState(
  status: RequestStatus,
  mode: ResearchMode
): ResearchResultState {
  const terminal = status === 'delivered' || status === 'cancelled' || status === 'failed';
  return {
    terminal,
    nextPollAfterMs: terminal ? 0 : pollAfterMsFor(mode),
    reasonCode: REASON_CODE[status],
    ...(status === 'cancelled' ? { stopReason: 'cancelled', partial: true } : {}),
    ...(status === 'failed' ? { stopReason: 'failed', partial: true } : {}),
  };
}

/** True when a stored status is one of the six the table covers. */
function isRequestStatus(value: string): value is RequestStatus {
  return (
    value === 'queued' ||
    value === 'claimed' ||
    value === 'cancel_requested' ||
    value === 'delivered' ||
    value === 'cancelled' ||
    value === 'failed'
  );
}

/** A stored mode as the answer states it, exactly as the device normalizes it. */
function normalizeMode(value: string): ResearchMode {
  const lower = value.toLowerCase();
  if (lower === 'quick' || lower === 'breadth' || lower === 'depth') return lower;
  if (lower === 'simple') return 'quick';
  return 'depth';
}

/** A stored JSON object, or an empty one when the column is null or unreadable. */
function parseObject(value: string | null): Record<string, unknown> {
  if (value === null || value === '') return {};
  try {
    const parsed: unknown = JSON.parse(value);
    return typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

/** A non-negative integer from a stored value, or `fallback`. */
function nonNegativeInt(value: unknown, fallback: number): number {
  const number = Number(value);
  return Number.isFinite(number) && number >= 0 ? Math.floor(number) : fallback;
}

/** The answer a kickoff gives for a row that already exists. */
function existingAnswer(row: OpenRequestRow): Record<string, unknown> {
  const mode = normalizeMode(row.mode);
  const maxRounds = row.max_rounds ?? defaultMaxRounds(mode);
  return {
    sessionId: row.id,
    status: row.status,
    mode,
    existing: true,
    pollAfterMs: pollAfterMsFor(mode),
    estimatedMs: estimatedMsFor(mode, maxRounds),
    hiveLastSeen: null,
  };
}

/** One kickoff's validated request, whichever of the two tools read it. */
type KickoffRequest = {
  readonly topic: string;
  readonly mode?: 'auto' | 'depth' | 'breadth';
  readonly maxRounds?: number;
  readonly focus?: readonly string[];
  readonly onBudgetExhausted?: 'partial' | 'ask';
  readonly conversationId?: string;
};

/** The tool a kickoff is answering for, which decides its schema and its words. */
type KickoffTool = 'deep_research' | 'quick_research';

/**
 * Reads one kickoff's input through the tool's own schema. `quick_research` has
 * no mode, no round count and no budget rule — the device forces it quick — so
 * its request carries only the three fields its schema declares.
 */
function readKickoff(
  input: unknown,
  tool: KickoffTool
):
  | { readonly ok: true; readonly request: KickoffRequest }
  | { readonly ok: false; readonly error: z.ZodError } {
  if (tool === 'quick_research') {
    const parsed = quickResearchInputSchema.safeParse(input);
    if (!parsed.success) return { ok: false, error: parsed.error };
    return {
      ok: true,
      request: {
        topic: parsed.data.topic,
        focus: parsed.data.focus,
        conversationId: parsed.data.conversationId,
      },
    };
  }
  const parsed = deepResearchInputSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error };
  return { ok: true, request: parsed.data };
}

/**
 * The one kickoff path both tools share: refuse a blank topic, resolve the mode
 * and its numbers, answer an open request with the same key, otherwise store one
 * row and answer it. No workflow, no queue message and no outbound call is made
 * here — the request waits for the hive.
 */
async function kickoff(input: unknown, ctx: DoorToolContext, tool: KickoffTool): Promise<unknown> {
  const read = readKickoff(input, tool);
  if (!read.ok) {
    return namedRefusal(
      'INVALID_ARGUMENT',
      `${tool} needs a topic: ${read.error.message}`,
      'Send {topic} as a non-empty string; mode, maxRounds, focus, onBudgetExhausted and conversationId are optional.'
    );
  }
  const request = read.request;

  // The schema's `min(1)` lets three spaces through, so the blank check is here.
  const topic = request.topic.trim();
  if (topic === '') {
    return namedRefusal(
      'INVALID_ARGUMENT',
      `${tool} needs a topic: the topic is blank after trimming`,
      'Send a topic with at least one non-space character; a blank request would reach the hive as an empty question.'
    );
  }

  const focus = (request.focus ?? []).map((entry) => entry.trim()).filter((entry) => entry !== '');
  const mode = resolveMode({
    topic,
    mode: request.mode,
    focus: request.focus,
    forceQuick: tool === 'quick_research',
  });
  const maxRounds = defaultMaxRounds(mode, request.maxRounds);
  const onBudgetExhausted = request.onBudgetExhausted ?? 'partial';
  const key = await idempotencyKeyFor(topic, mode, request.conversationId);

  // A repeat while the first request is open answers that request, not a new one.
  const open = await ctx.db.prepare(SELECT_OPEN_REQUEST_SQL).bind(key).first<OpenRequestRow>();
  if (open !== null && open !== undefined) return existingAnswer(open);

  const sessionId = crypto.randomUUID();
  const now = new Date().toISOString();
  try {
    await ctx.db
      .prepare(INSERT_REQUEST_SQL)
      .bind(
        sessionId,
        topic,
        mode,
        maxRounds,
        focus.length > 0 ? JSON.stringify(focus) : null,
        onBudgetExhausted,
        request.conversationId ?? null,
        key,
        ctx.client.clientId,
        now,
        now
      )
      .run();
  } catch (error) {
    // A concurrent identical request won the open-key index between the lookup
    // and this insert. Its row is the answer; a second row is never created.
    const raced = await ctx.db.prepare(SELECT_OPEN_REQUEST_SQL).bind(key).first<OpenRequestRow>();
    if (raced !== null && raced !== undefined) return existingAnswer(raced);
    const reason = error instanceof Error ? error.message : String(error);
    return namedRefusal(
      'SAVE_FAILED',
      `the research request did not store, so nothing was queued: ${reason.slice(0, 300)}`,
      'Retry the request. If it fails again, the D1 binding is the cause.'
    );
  }

  return {
    sessionId,
    status: 'queued',
    mode,
    pollAfterMs: pollAfterMsFor(mode),
    estimatedMs: estimatedMsFor(mode, maxRounds),
    hiveLastSeen: null,
  };
}

/** `deep_research`: store one request and answer the device's kickoff shape. */
export async function deepResearch(input: unknown, ctx: DoorToolContext): Promise<unknown> {
  return kickoff(input, ctx, 'deep_research');
}

/** `quick_research`: the same path, forced to `quick` as the device forces it. */
export async function quickResearch(input: unknown, ctx: DoorToolContext): Promise<unknown> {
  return kickoff(input, ctx, 'quick_research');
}

/**
 * `deep_research_result`: one read of the stored request, in the device's shape.
 *
 * `waitMs` is a plain sleep before that one read, capped at 60000 — agents
 * really send it, and the device slept the same way. The status answered is the
 * row's own; `hiveLastSeen` is `null` because no hive can report yet.
 */
export async function deepResearchResult(input: unknown, ctx: DoorToolContext): Promise<unknown> {
  const parsed = deepResearchResultInputSchema.safeParse(input);
  if (!parsed.success) {
    return namedRefusal(
      'INVALID_ARGUMENT',
      `deep_research_result needs a sessionId: ${parsed.error.message}`,
      'Send {sessionId} as the uuid a kickoff answered; waitMs and includeFindings are optional.'
    );
  }

  const waitMs = Math.min(Math.max(parsed.data.waitMs ?? 0, 0), MAX_WAIT_MS);
  if (waitMs > 0) {
    await new Promise<void>((resolve) => {
      setTimeout(resolve, waitMs);
    });
  }

  const row = await ctx.db
    .prepare(SELECT_REQUEST_SQL)
    .bind(parsed.data.sessionId)
    .first<RequestRow>();
  if (row === null || row === undefined) {
    return namedRefusal(
      'NOT_FOUND',
      'research session does not exist',
      'Call deep_research or quick_research first, then poll with the sessionId it answered.'
    );
  }

  const mode = normalizeMode(row.mode);
  // An unknown status is never reported as terminal: a request the table cannot
  // name is still in progress, and saying otherwise would stop a polling agent.
  const state = isRequestStatus(row.status)
    ? researchResultState(row.status, mode)
    : { terminal: false, nextPollAfterMs: pollAfterMsFor(mode), reasonCode: 'in_progress' };

  const maxRounds = row.max_rounds ?? defaultMaxRounds(mode);
  const progressObj = parseObject(row.progress);
  const startedAt = Date.parse(row.created_at);
  const endedAt = state.terminal ? Date.parse(row.updated_at) : Date.now();
  const elapsedMs = Math.max(
    0,
    (Number.isFinite(endedAt) ? endedAt : Date.now()) -
      (Number.isFinite(startedAt) ? startedAt : Date.now())
  );

  return {
    sessionId: row.id,
    status: row.status,
    terminal: state.terminal,
    mode,
    progress: {
      round: nonNegativeInt(progressObj.round, 0),
      maxRounds: nonNegativeInt(progressObj.maxRounds, maxRounds),
      subQuestionsTotal: nonNegativeInt(progressObj.subQuestionsTotal, 0),
      subQuestionsClosed: nonNegativeInt(progressObj.subQuestionsClosed, 0),
      findingsVerified: nonNegativeInt(progressObj.findingsVerified, 0),
      elapsedMs,
    },
    ...(row.document_id === null || row.document_id === '' ? {} : { documentId: row.document_id }),
    ...(state.stopReason === undefined
      ? {}
      : { stopReason: row.failure_reason ?? state.stopReason, partial: true }),
    elapsedMs,
    nextPollAfterMs: state.nextPollAfterMs,
    // Always emitted, even though the pre-split schema marks it optional: no
    // evidence has been admitted for a request the hive has not reported on.
    gate: {
      admitted: false,
      missingComponents: [] as string[],
      independentSourceCount: 0,
      reasonCode: state.reasonCode,
    },
    hiveLastSeen: null,
  };
}
