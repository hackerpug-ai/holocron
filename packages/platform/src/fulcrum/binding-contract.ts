/**
 * FUL-PLAT-028 — Binding capture contracts.
 *
 * Strict Zod schemas + inferred types for the pinned-pack capture producer:
 * BindingPackV1, ResolvedBindingV1, BindingInvocationV1, BindingAttemptV1,
 * BindingCaptureV1. JSON uses camelCase. No arbitrary records on governance
 * or result fields — every shape here is closed (.strict()).
 */
import { z } from 'zod';

export const BindingSourceRefSchema = z
  .object({
    sourceId: z.string().min(1),
    sha256: z.string().regex(/^[0-9a-f]{64}$/i),
    normalizedText: z.string(),
    sourceDomain: z.string().nullable(),
    retrievedAt: z.string(),
  })
  .strict();
export type BindingSourceRef = z.infer<typeof BindingSourceRefSchema>;

export const BindingPackSettingsSchema = z
  .object({
    promptVersion: z.string().min(1),
    gateVersion: z.string().min(1),
    contractVersion: z.number().int().nonnegative(),
    maxOutputTokens: z.number().int().min(1).max(4096),
  })
  .strict();
export type BindingPackSettings = z.infer<typeof BindingPackSettingsSchema>;

export const BindingPackV1Schema = z
  .object({
    schemaVersion: z.literal(1),
    packId: z.string().min(1),
    missionId: z.string().min(1),
    label: z.string().min(1),
    version: z.number().int().positive(),
    packDigest: z.string().regex(/^[0-9a-f]{64}$/i),
    sources: z.array(BindingSourceRefSchema).min(1),
    settings: BindingPackSettingsSchema,
  })
  .strict();
export type BindingPackV1 = z.infer<typeof BindingPackV1Schema>;

export const ResolvedBindingV1Schema = z
  .object({
    role: z.enum(['divergent', 'convergent']),
    provider: z.literal('fleet'),
    routerBase: z.string().min(1),
    apiBase: z.string().min(1),
    responseModelId: z.string().min(1),
    servedModel: z.string().min(1),
    revision: z.string().nullable(),
    modelInfoDigest: z.string().min(1),
    modelInfoEntry: z.record(z.string(), z.unknown()),
    telemetryId: z.string().min(1),
  })
  .strict();
export type ResolvedBindingV1 = z.infer<typeof ResolvedBindingV1Schema>;

export const BindingInvocationStatusSchema = z.enum([
  'completed',
  'empty',
  'parse_error',
  'provider_error',
]);
export type BindingInvocationStatus = z.infer<typeof BindingInvocationStatusSchema>;

export const BindingInvocationV1Schema = z
  .object({
    invocationId: z.string().min(1),
    captureId: z.string().min(1),
    runId: z.string().min(1),
    stageRunId: z.string().min(1),
    stage: z.enum(['ASSAY', 'CHALLENGE']),
    ordinal: z.number().int().nonnegative(),
    status: BindingInvocationStatusSchema,
    responseDigest: z.string().nullable(),
    rawOutput: z.string().nullable(),
    emittedCount: z.number().int().nonnegative(),
    binding: ResolvedBindingV1Schema.nullable(),
    telemetryId: z.string().nullable(),
    errorCode: z.string().nullable(),
  })
  .strict();
export type BindingInvocationV1 = z.infer<typeof BindingInvocationV1Schema>;

export const BindingAttemptV1Schema = z
  .object({
    attemptId: z.string().min(1),
    invocationId: z.string().min(1),
    ordinal: z.number().int().nonnegative(),
    kind: z.enum(['extracted_claim', 'refuting_claim']),
    sourceId: z.string().nullable(),
    candidateId: z.string().nullable(),
    claimId: z.string().nullable(),
    quoteText: z.string().nullable(),
    quoteVerified: z.boolean(),
    admitted: z.boolean(),
    rejectionReasons: z.array(z.string()),
    payloadDigest: z.string().min(1),
  })
  .strict();
export type BindingAttemptV1 = z.infer<typeof BindingAttemptV1Schema>;

export const BindingQueuedQuestionV1Schema = z
  .object({
    questionId: z.string().min(1),
    candidateId: z.string().min(1),
    originRunId: z.string().min(1),
    originInvocationId: z.string().min(1),
    originCaptureId: z.string().min(1),
    originBindingId: z.string().nullable(),
    text: z.string().min(1),
    queuedAt: z.string(),
  })
  .strict();
export type BindingQueuedQuestionV1 = z.infer<typeof BindingQueuedQuestionV1Schema>;

export const BindingCaptureStatusSchema = z.enum(['complete', 'incomplete']);
export type BindingCaptureStatus = z.infer<typeof BindingCaptureStatusSchema>;

export const BindingCaptureV1Schema = z
  .object({
    schemaVersion: z.literal(1),
    captureId: z.string().min(1),
    missionId: z.string().min(1),
    packId: z.string().min(1),
    packVersion: z.number().int().positive(),
    packDigest: z.string().regex(/^[0-9a-f]{64}$/i),
    settingsDigest: z.string().regex(/^[0-9a-f]{64}$/i),
    bindingId: z.string().nullable(),
    status: BindingCaptureStatusSchema,
    runIds: z.array(z.string().min(1)),
    sourceDigests: z.array(z.object({ sourceId: z.string().min(1), sha256: z.string() }).strict()),
    invocations: z.array(BindingInvocationV1Schema),
    attempts: z.array(BindingAttemptV1Schema),
    queuedQuestions: z.array(BindingQueuedQuestionV1Schema),
    captureDigest: z.string().regex(/^[0-9a-f]{64}$/i),
  })
  .strict();
export type BindingCaptureV1 = z.infer<typeof BindingCaptureV1Schema>;

/** Typed error codes owned by the FUL-PLAT-028 binding-capture surface. */
export type BindingContractErrorCode =
  | 'FULCRUM_PACK_DIGEST_MISMATCH'
  | 'FULCRUM_PACK_SOURCE_CONFLICT'
  | 'FULCRUM_PACK_NOT_FOUND'
  | 'FULCRUM_CAPTURE_NOT_FOUND'
  | 'FULCRUM_MANIFEST_INVALID'
  | 'FULCRUM_MODEL_GROUP_MISSING'
  | 'FULCRUM_MODEL_INFO_UNAVAILABLE'
  | 'FULCRUM_BINDING_UNRESOLVED'
  | 'FULCRUM_IMPORT_MANIFEST_INVALID'
  | 'FULCRUM_IMPORT_FILE_HASH_MISMATCH'
  | 'FULCRUM_IMPORT_FILE_MISSING';

export class BindingContractError extends Error {
  readonly code: BindingContractErrorCode;
  constructor(code: BindingContractErrorCode, message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = 'BindingContractError';
    this.code = code;
  }
}

/** Source-artifact import manifest (schemaVersion=1) — 028's `binding-pack import`. */
export const BindingImportArtifactSchema = z
  .object({
    path: z.string().min(1),
    title: z.string().min(1),
    sourceUrl: z.string().min(1),
    sourceDomain: z.string().min(1),
    retrievedAt: z.string().min(1),
    sha256: z.string().regex(/^[0-9a-f]{64}$/i),
  })
  .strict();
export type BindingImportArtifact = z.infer<typeof BindingImportArtifactSchema>;

export const BindingImportManifestSchema = z
  .object({
    schemaVersion: z.literal(1),
    artifacts: z.array(BindingImportArtifactSchema).min(1),
  })
  .strict();
export type BindingImportManifest = z.infer<typeof BindingImportManifestSchema>;
