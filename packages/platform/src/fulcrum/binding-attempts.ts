/**
 * FUL-PLAT-028 — attempt persistence: candidate resolution, real quote-check +
 * admission (reusing evaluateAndRecordAdmission), and durable kill-question
 * origins. Every emitted response member becomes exactly one attempt row,
 * including schema-invalid / rejected members — never one fabricated attempt
 * per invocation, never a repaired claim in place of missing model output.
 */
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import type { Sql } from '../db/client.ts';
import { sha256Hex } from '../mission/canonical-json.ts';
import { evaluateAndRecordAdmission } from './admission-writer.ts';
import type { BindingAttemptV1 } from './binding-contract.ts';

/** Permissive fixed admission policy for the self-sourced binding-capture corpus
 * (see 0041 gate/admission.ts) — grade floor / recency are not this producer's
 * concern; the real quote-check + ladder lookup still run for real. */
const BINDING_ADMISSION_POLICY = { gradeFloor: 0, recencyWindowDays: 36_500 };

export const EmittedClaimMemberSchema = z
  .object({
    sourceId: z.string().min(1),
    quote: z.string().min(1),
    claimText: z.string().min(1),
  })
  .strict();

export const EmittedRefuterMemberSchema = z
  .object({
    sourceId: z.string().min(1),
    quote: z.string().min(1),
    claimText: z.string().min(1),
    killQuestion: z.string().min(1).optional(),
  })
  .strict();

export type ParsedEmitted =
  | { ok: true; items: unknown[] }
  | { ok: false; reason: 'empty' | 'parse_error' };

/**
 * Some served models (verified: Muse-Glimmer-30B-4bit on the fleet, real
 * chat-template evidence in .tmp/FUL-PLAT-028/env-muse-glimmer-fix/) emit a
 * genuine two-channel response: a self-directed reasoning turn first
 * (`to=self<|message|>...<|eom|>`), then the real answer in a final channel
 * (`to=user<|message|>[...]`). oMLX has no channel-splitting support for this
 * model, so the full raw generation — both channels — arrives in one string.
 * Locate the LAST final-answer channel segment and return it; if the marker
 * is absent, return the text unchanged (models that already emit clean JSON
 * are unaffected).
 */
const FINAL_CHANNEL_MARKER = 'to=user<|message|>';

function extractFinalChannelSegment(text: string): string {
  const markerIndex = text.lastIndexOf(FINAL_CHANNEL_MARKER);
  if (markerIndex === -1) return text;
  let segment = text.slice(markerIndex + FINAL_CHANNEL_MARKER.length);
  // A trailing special token (e.g. <|eom|>, <|return|>, <|end|>) ends the
  // channel; strip it without discarding anything that precedes it.
  const trailingToken = segment.indexOf('<|');
  if (trailingToken !== -1) segment = segment.slice(0, trailingToken);
  return segment;
}

function tryParseArray(candidateText: string): unknown[] | null {
  // Models frequently wrap JSON in a fenced code block despite instructions.
  const fenced = candidateText.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced?.[1]?.trim() ?? candidateText;
  try {
    const parsed = JSON.parse(candidate);
    return Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

/**
 * Deterministically parse a raw model response into an emitted-member array.
 * Tries the full response first (clean-JSON models); if that fails, extracts
 * the honest final-answer channel from a two-channel response and retries.
 * Never fabricates content — rawOutput persisted by the caller always keeps
 * the complete, untouched raw response regardless of which candidate parsed.
 */
export function parseEmittedArray(rawOutput: string): ParsedEmitted {
  const trimmed = rawOutput.trim();
  if (trimmed.length === 0) return { ok: false, reason: 'empty' };

  const candidates = new Set<string>([trimmed]);
  const finalSegment = extractFinalChannelSegment(trimmed).trim();
  if (finalSegment.length > 0) candidates.add(finalSegment);

  for (const candidateText of candidates) {
    const parsed = tryParseArray(candidateText);
    if (parsed) return { ok: true, items: parsed };
  }
  return { ok: false, reason: 'parse_error' };
}

/** Resolve an existing mission candidate or create one from the first valid finding. */
export async function resolveOrCreateCandidate(
  sql: Sql,
  input: { missionId: string; title: string; question: string }
): Promise<string> {
  const existing = await sql<{ id: string }[]>`
    SELECT id::text AS id FROM candidates
    WHERE mission_id = ${input.missionId} AND stage != 'killed'
    ORDER BY created_at ASC
    LIMIT 1
  `;
  if (existing[0]) return existing[0].id;

  const inserted = await sql<{ id: string }[]>`
    INSERT INTO candidates (mission_id, stage, title, question)
    VALUES (${input.missionId}, 'raw', ${input.title.slice(0, 500)}, ${input.question.slice(0, 2000)})
    RETURNING id::text AS id
  `;
  const id = inserted[0]?.id;
  if (!id) throw new Error('fulcrum binding-attempts: candidate insert returned no row');
  return id;
}

export type PersistAttemptInput = {
  invocationId: string;
  ordinal: number;
  kind: 'extracted_claim' | 'refuting_claim';
  candidateId: string | null;
  /** The raw emitted array member (pre-validation) for digesting/persisting. */
  rawMember: unknown;
  /** Pinned source IDs valid for this pack (schema-invalid sourceId is a rejection). */
  validSourceIds: ReadonlySet<string>;
  /** sourceId -> normalizedText, for the real substring quote-check. */
  sourceTextById: ReadonlyMap<string, string>;
};

/**
 * Persist one emitted attempt. Real path: valid shape + known source + a
 * quote that is an exact substring of the pinned source bytes creates a real
 * `claims` row and runs it through the real admission gate. Any other shape
 * is a rejected attempt row (never fabricated, never silently dropped).
 */
export async function persistAttempt(
  sql: Sql,
  input: PersistAttemptInput
): Promise<BindingAttemptV1> {
  const attemptId = randomUUID();
  const payloadDigest = sha256Hex(input.rawMember);
  const schema =
    input.kind === 'extracted_claim' ? EmittedClaimMemberSchema : EmittedRefuterMemberSchema;
  const parsed = schema.safeParse(input.rawMember);

  if (!parsed.success) {
    await sql`
      INSERT INTO fulcrum_binding_attempts (
        id, invocation_id, ordinal, kind, source_id, candidate_id, claim_id,
        quote_text, quote_verified, admitted, rejection_reasons_json, payload_digest
      ) VALUES (
        ${attemptId}, ${input.invocationId}, ${input.ordinal}, ${input.kind},
        NULL, ${input.candidateId}, NULL, NULL, false, false,
        ${sql.json(['schema_invalid'])}, ${payloadDigest}
      )
    `;
    return {
      attemptId,
      invocationId: input.invocationId,
      ordinal: input.ordinal,
      kind: input.kind,
      sourceId: null,
      candidateId: input.candidateId,
      claimId: null,
      quoteText: null,
      quoteVerified: false,
      admitted: false,
      rejectionReasons: ['schema_invalid'],
      payloadDigest,
    };
  }

  const member = parsed.data;
  const sourceKnown = input.validSourceIds.has(member.sourceId);
  const sourceText = input.sourceTextById.get(member.sourceId) ?? '';
  const quoteIsSubstring = sourceKnown && sourceText.includes(member.quote);

  if (!sourceKnown || !quoteIsSubstring) {
    const reasons = [
      ...(sourceKnown ? [] : ['unknown_source_id']),
      ...(sourceKnown && !quoteIsSubstring ? ['quote_not_verified'] : []),
    ];
    await sql`
      INSERT INTO fulcrum_binding_attempts (
        id, invocation_id, ordinal, kind, source_id, candidate_id, claim_id,
        quote_text, quote_verified, admitted, rejection_reasons_json, payload_digest
      ) VALUES (
        ${attemptId}, ${input.invocationId}, ${input.ordinal}, ${input.kind},
        ${sourceKnown ? member.sourceId : null}, ${input.candidateId}, NULL,
        ${member.quote}, false, false, ${sql.json(reasons)}, ${payloadDigest}
      )
    `;
    return {
      attemptId,
      invocationId: input.invocationId,
      ordinal: input.ordinal,
      kind: input.kind,
      sourceId: sourceKnown ? member.sourceId : null,
      candidateId: input.candidateId,
      claimId: null,
      quoteText: member.quote,
      quoteVerified: false,
      admitted: false,
      rejectionReasons: reasons,
      payloadDigest,
    };
  }

  // Real quote-verified claim: persist through the real claims table + the
  // real deterministic admission gate (evaluateAndRecordAdmission).
  const claimRows = await sql<{ id: string }[]>`
    INSERT INTO claims (source_id, claim_text, candidate_id, component, polarity, quote_text, status)
    VALUES (
      ${member.sourceId}, ${member.claimText}, ${input.candidateId}, 'fulcrum_binding',
      ${input.kind === 'extracted_claim' ? 'support' : 'refute'}, ${member.quote}, 'provisional'
    )
    RETURNING id::text AS id
  `;
  const claimId = claimRows[0]?.id;
  if (!claimId) throw new Error('fulcrum binding-attempts: claims insert returned no row');

  const outcome = await evaluateAndRecordAdmission(sql, {
    claimId,
    policy: BINDING_ADMISSION_POLICY,
    now: Date.now(),
  });
  const admitted = outcome.decision.passesGate;
  const rejectionReasons = admitted ? [] : outcome.decision.reasons;

  await sql`
    INSERT INTO fulcrum_binding_attempts (
      id, invocation_id, ordinal, kind, source_id, candidate_id, claim_id,
      quote_text, quote_verified, admitted, rejection_reasons_json, payload_digest
    ) VALUES (
      ${attemptId}, ${input.invocationId}, ${input.ordinal}, ${input.kind},
      ${member.sourceId}, ${input.candidateId}, ${claimId},
      ${member.quote}, true, ${admitted}, ${sql.json(rejectionReasons)}, ${payloadDigest}
    )
  `;

  return {
    attemptId,
    invocationId: input.invocationId,
    ordinal: input.ordinal,
    kind: input.kind,
    sourceId: member.sourceId,
    candidateId: input.candidateId,
    claimId,
    quoteText: member.quote,
    quoteVerified: true,
    admitted,
    rejectionReasons,
    payloadDigest,
  };
}

export async function queueKillQuestion(
  sql: Sql,
  input: {
    candidateId: string;
    originRunId: string;
    originInvocationId: string;
    originCaptureId: string;
    originBindingId: string | null;
    text: string;
  }
): Promise<{ questionId: string; queuedAt: string }> {
  const rows = await sql<{ id: string; queued_at: Date }[]>`
    INSERT INTO fulcrum_kill_questions (
      candidate_id, origin_run_id, origin_invocation_id, origin_capture_id, origin_binding_id, text
    ) VALUES (
      ${input.candidateId}, ${input.originRunId}, ${input.originInvocationId},
      ${input.originCaptureId}, ${input.originBindingId}, ${input.text}
    )
    RETURNING id::text AS id, queued_at
  `;
  const row = rows[0];
  if (!row) throw new Error('fulcrum binding-attempts: kill-question insert returned no row');
  return { questionId: row.id, queuedAt: row.queued_at.toISOString() };
}
