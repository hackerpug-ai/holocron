/**
 * FUL-PLAT-028 — pinned-pack capture producer.
 *
 * Owns: source-artifact import (real file bytes -> `sources` rows), pack
 * pinning (immutable source+settings snapshot with a canonical digest), and
 * the capture producer itself (real ASSAY/CHALLENGE fleet calls through
 * model-client.ts, honest attempt persistence via binding-attempts.ts,
 * idempotent replay, and digest-mismatch rejection BEFORE any model call).
 *
 * Every real model call happens BEFORE the single append-only-respecting
 * transaction that persists the capture snapshot — the five ledger tables
 * this module writes are INSERT-only (migration 0047), so every field of a
 * capture row must be known before that row is ever written.
 */
import { createHash, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve as resolvePath } from 'node:path';
import type { Sql } from '../db/client.ts';
import { sha256Hex } from '../mission/canonical-json.ts';
import {
  parseEmittedArray,
  persistAttempt,
  queueKillQuestion,
  resolveOrCreateCandidate,
} from './binding-attempts.ts';
import {
  type BindingAttemptV1,
  type BindingCaptureV1,
  BindingContractError,
  type BindingImportManifest,
  BindingImportManifestSchema,
  type BindingInvocationV1,
  type BindingPackSettings,
  type BindingPackV1,
  type BindingQueuedQuestionV1,
  type BindingSourceRef,
  type ResolvedBindingV1,
} from './binding-contract.ts';
import { ADMISSION_GATE_VERSION } from './gate/admission.ts';
import { runFulcrumModelCall } from './model-client.ts';

const DEFAULT_PROMPT_VERSION = 'fulcrum.binding-capture-prompt@1';
const DEFAULT_CONTRACT_VERSION = 1;

function computePackDigest(
  sourceRefs: readonly BindingSourceRef[],
  settings: BindingPackSettings
): string {
  const sorted = [...sourceRefs].sort((a, b) => a.sourceId.localeCompare(b.sourceId));
  return sha256Hex({
    sources: sorted.map((s) => ({
      sourceId: s.sourceId,
      sha256: s.sha256,
      text: s.normalizedText,
    })),
    settings,
  });
}

type SourceRow = {
  id: string;
  content_hash: string | null;
  normalized_text: string | null;
  source_domain: string | null;
  retrieved_at: Date | null;
};

async function loadSourceRows(sql: Sql, sourceIds: readonly string[]): Promise<SourceRow[]> {
  if (sourceIds.length === 0) return [];
  const rows = await sql<SourceRow[]>`
    SELECT id::text AS id, content_hash, normalized_text, source_domain, retrieved_at
    FROM sources
    WHERE id::text = ANY(${sourceIds as string[]})
  `;
  return rows;
}

function toSourceRefs(rows: readonly SourceRow[]): BindingSourceRef[] {
  return rows.map((r) => ({
    sourceId: r.id,
    sha256: r.content_hash ?? '',
    normalizedText: r.normalized_text ?? '',
    sourceDomain: r.source_domain,
    retrievedAt: (r.retrieved_at ?? new Date(0)).toISOString(),
  }));
}

// ── Pack pin / import / show / verify ──────────────────────────────────────

export type PinBindingPackInput = {
  missionId: string;
  sourceIds: string[];
  label: string;
  maxOutputTokens: number;
  promptVersion?: string;
  gateVersion?: string;
  contractVersion?: number;
};

/** Pin a pack from already-registered `sources` IDs (idempotent per identical content). */
export async function pinBindingPack(sql: Sql, input: PinBindingPackInput): Promise<BindingPackV1> {
  const rows = await loadSourceRows(sql, input.sourceIds);
  if (rows.length !== input.sourceIds.length) {
    const found = new Set(rows.map((r) => r.id));
    const missing = input.sourceIds.filter((id) => !found.has(id));
    throw new BindingContractError(
      'FULCRUM_PACK_NOT_FOUND',
      `binding-pack pin: source(s) not found: ${missing.join(', ')}`
    );
  }
  const sourceRefs = toSourceRefs(rows);
  const settings: BindingPackSettings = {
    promptVersion: input.promptVersion ?? DEFAULT_PROMPT_VERSION,
    gateVersion: input.gateVersion ?? ADMISSION_GATE_VERSION,
    contractVersion: input.contractVersion ?? DEFAULT_CONTRACT_VERSION,
    maxOutputTokens: input.maxOutputTokens,
  };
  const packDigest = computePackDigest(sourceRefs, settings);

  const latestRows = await sql<{ id: string; version: number; pack_digest: string }[]>`
    SELECT id::text AS id, version, pack_digest
    FROM fulcrum_binding_packs
    WHERE mission_id = ${input.missionId} AND label = ${input.label}
    ORDER BY version DESC
    LIMIT 1
  `;
  const latest = latestRows[0];
  if (latest && latest.pack_digest === packDigest) {
    // Idempotent re-pin of identical content — never repin, reuse the row.
    return {
      schemaVersion: 1,
      packId: latest.id,
      missionId: input.missionId,
      label: input.label,
      version: latest.version,
      packDigest,
      sources: sourceRefs,
      settings,
    };
  }

  const version = (latest?.version ?? 0) + 1;
  const sourceRefsJson = sourceRefs.map((s) => ({ sourceId: s.sourceId, sha256: s.sha256 }));
  const inserted = await sql<{ id: string }[]>`
    INSERT INTO fulcrum_binding_packs (
      mission_id, label, version, pack_digest, source_refs_json,
      prompt_version, gate_version, contract_version, max_output_tokens
    ) VALUES (
      ${input.missionId}, ${input.label}, ${version}, ${packDigest}, ${sql.json(sourceRefsJson)},
      ${settings.promptVersion}, ${settings.gateVersion}, ${settings.contractVersion}, ${settings.maxOutputTokens}
    )
    RETURNING id::text AS id
  `;
  const packId = inserted[0]?.id;
  if (!packId) throw new Error('fulcrum binding-capture: pack insert returned no row');

  return {
    schemaVersion: 1,
    packId,
    missionId: input.missionId,
    label: input.label,
    version,
    packDigest,
    sources: sourceRefs,
    settings,
  };
}

export type ImportBindingPackSourcesInput = {
  missionId: string;
  manifestPath: string;
  label: string;
  maxOutputTokens: number;
};

/** Read real UTF-8 file bytes named by a source-artifact manifest, verify declared
 * hashes, normalize documented line endings, insert/reuse canonical `sources`
 * rows, then pin them into a new binding pack. */
export async function importBindingPackSources(
  sql: Sql,
  input: ImportBindingPackSourcesInput
): Promise<BindingPackV1> {
  let raw: unknown;
  try {
    raw = JSON.parse(readFileSync(input.manifestPath, 'utf8'));
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    throw new BindingContractError(
      'FULCRUM_IMPORT_MANIFEST_INVALID',
      `binding-pack import: could not read/parse manifest ${input.manifestPath}: ${message}`
    );
  }
  const parsed = BindingImportManifestSchema.safeParse(raw);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `${i.path.join('.') || '(root)'}: ${i.message}`);
    throw new BindingContractError(
      'FULCRUM_IMPORT_MANIFEST_INVALID',
      `binding-pack import: manifest invalid (${issues.join('; ')})`
    );
  }
  const manifest: BindingImportManifest = parsed.data;

  const sourceIds: string[] = [];
  for (const artifact of manifest.artifacts) {
    const filePath = resolvePath(process.cwd(), artifact.path);
    let bytes: Buffer;
    try {
      bytes = readFileSync(filePath);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      throw new BindingContractError(
        'FULCRUM_IMPORT_FILE_MISSING',
        `binding-pack import: could not read ${filePath}: ${message}`
      );
    }
    const rawHash = createHash('sha256').update(bytes).digest('hex');
    if (rawHash.toLowerCase() !== artifact.sha256.toLowerCase()) {
      throw new BindingContractError(
        'FULCRUM_IMPORT_FILE_HASH_MISMATCH',
        `binding-pack import: ${artifact.path} sha256 mismatch (declared ${artifact.sha256}, actual ${rawHash})`
      );
    }
    const normalizedText = bytes.toString('utf8').replace(/\r\n/g, '\n');
    const contentHash = createHash('sha256').update(normalizedText, 'utf8').digest('hex');

    const existing = await sql<{ id: string }[]>`
      SELECT id::text AS id FROM sources WHERE content_hash = ${contentHash}
    `;
    if (existing[0]) {
      sourceIds.push(existing[0].id);
      continue;
    }
    const inserted = await sql<{ id: string }[]>`
      INSERT INTO sources (
        source_kind, title, url, normalized_text, retrieved_at, source_domain, self_sourced, content_hash
      ) VALUES (
        'self_sourced', ${artifact.title}, ${artifact.sourceUrl}, ${normalizedText},
        ${artifact.retrievedAt}::timestamptz, ${artifact.sourceDomain}, true, ${contentHash}
      )
      RETURNING id::text AS id
    `;
    const id = inserted[0]?.id;
    if (!id) throw new Error('fulcrum binding-capture: sources insert returned no row');
    sourceIds.push(id);
  }

  return pinBindingPack(sql, {
    missionId: input.missionId,
    sourceIds,
    label: input.label,
    maxOutputTokens: input.maxOutputTokens,
  });
}

export async function getBindingPack(sql: Sql, packId: string): Promise<BindingPackV1 | null> {
  const rows = await sql<
    {
      id: string;
      mission_id: string;
      label: string;
      version: number;
      pack_digest: string;
      source_refs_json: Array<{ sourceId: string; sha256: string }>;
      prompt_version: string;
      gate_version: string;
      contract_version: number;
      max_output_tokens: number;
    }[]
  >`
    SELECT id::text AS id, mission_id, label, version, pack_digest, source_refs_json,
      prompt_version, gate_version, contract_version, max_output_tokens
    FROM fulcrum_binding_packs
    WHERE id::text = ${packId}
  `;
  const row = rows[0];
  if (!row) return null;
  const sourceIds = row.source_refs_json.map((r) => r.sourceId);
  const sourceRows = await loadSourceRows(sql, sourceIds);
  const byId = new Map(sourceRows.map((s) => [s.id, s]));
  const sources: BindingSourceRef[] = sourceIds.map((id) => {
    const s = byId.get(id);
    return {
      sourceId: id,
      sha256: s?.content_hash ?? '',
      normalizedText: s?.normalized_text ?? '',
      sourceDomain: s?.source_domain ?? null,
      retrievedAt: (s?.retrieved_at ?? new Date(0)).toISOString(),
    };
  });
  return {
    schemaVersion: 1,
    packId: row.id,
    missionId: row.mission_id,
    label: row.label,
    version: row.version,
    packDigest: row.pack_digest,
    sources,
    settings: {
      promptVersion: row.prompt_version,
      gateVersion: row.gate_version,
      contractVersion: row.contract_version,
      maxOutputTokens: row.max_output_tokens,
    },
  };
}

export async function verifyBindingPack(
  sql: Sql,
  packId: string
): Promise<{ ok: boolean; packId: string; storedDigest: string; recomputedDigest: string }> {
  const pack = await getBindingPack(sql, packId);
  if (!pack) {
    throw new BindingContractError('FULCRUM_PACK_NOT_FOUND', `binding pack not found: ${packId}`);
  }
  const recomputedDigest = computePackDigest(pack.sources, pack.settings);
  return {
    ok: recomputedDigest === pack.packDigest,
    packId,
    storedDigest: pack.packDigest,
    recomputedDigest,
  };
}

// ── Capture producer ────────────────────────────────────────────────────────

export type RunBindingCaptureInput = {
  missionId: string;
  packId: string;
  invocations: number;
  idempotencyKey: string;
  expectPackDigest?: string;
  databaseUrl?: string;
};

type PendingItem = { raw: unknown; ordinal: number };

type PendingInvocation = {
  invocationId: string;
  runId: string;
  stageRunId: string;
  stage: 'ASSAY' | 'CHALLENGE';
  ordinal: number;
  status: 'completed' | 'empty' | 'parse_error' | 'provider_error';
  responseDigest: string | null;
  rawOutput: string | null;
  emittedCount: number;
  binding: ResolvedBindingV1 | null;
  telemetryId: string | null;
  errorCode: string | null;
  items: PendingItem[];
};

function buildAssayPrompt(sources: readonly BindingSourceRef[]): string {
  const listing = sources
    .map((s) => `SOURCE ${s.sourceId}:\n${s.normalizedText.slice(0, 2500)}`)
    .join('\n\n');
  return (
    `You are extracting claims from pinned source documents for a research audit.\n` +
    `Return ONLY a JSON array (no prose, no code fence). Each element must be an object:\n` +
    `{"sourceId": "<one of the SOURCE ids below>", "quote": "<verbatim substring copied exactly from that source>", "claimText": "<one sentence claim the quote supports>"}\n` +
    `Return [] if no claim can be supported by an exact quote.\n\n${listing}`
  );
}

function buildChallengePrompt(
  sources: readonly BindingSourceRef[],
  assayItems: readonly unknown[]
): string {
  const listing = sources
    .map((s) => `SOURCE ${s.sourceId}:\n${s.normalizedText.slice(0, 2500)}`)
    .join('\n\n');
  return (
    `You are a refuting-claim CANDIDATE GENERATOR challenging extracted claims against the same pinned source documents.\n` +
    `Claims to challenge: ${JSON.stringify(assayItems)}\n` +
    `You do NOT decide whether a claim is accurate. A separate deterministic gate will judge every candidate you emit, so your job is to always produce your strongest best-effort refuting or qualifying candidate for EACH claim above, even if the claim looks accurate to you — do not silently agree and skip it.\n` +
    `For every claim, find at least one exact quote elsewhere in the sources (a caveat, an edge case, a scope limit, a conflicting detail, a missing precondition, a narrower or broader phrasing) that could qualify, limit, or refute it, and emit that as a candidate. Uncertainty is fine; low confidence is fine; the gate rejects weak candidates, not you.\n` +
    `Return ONLY a JSON array (no prose, no code fence) of refuting/qualifying candidates:\n` +
    `{"sourceId": "<one of the SOURCE ids below>", "quote": "<verbatim substring copied exactly from that source>", "claimText": "<one sentence refuting or qualifying claim>", "killQuestion": "<one open question that would kill this candidate if unanswered>"}\n` +
    `NEVER invent or paraphrase a quote — "quote" must be an exact verbatim substring of one SOURCE's text below.\n` +
    `Return [] ONLY as a last resort, after you attempted a best-effort candidate for every claim above and truly found no source text usable as an exact quote for any of them. An honest single candidate stating you found no strong refutation (with an exact quote and a killQuestion about it) is strongly preferred over an empty array.\n\n${listing}`
  );
}

async function runOneStage(options: {
  role: 'divergent' | 'convergent';
  stage: 'ASSAY' | 'CHALLENGE';
  prompt: string;
  runId: string;
  idempotencyKey: string;
  ordinal: number;
  maxOutputTokens: number;
  databaseUrl?: string;
}): Promise<PendingInvocation> {
  const invocationId = randomUUID();
  const stageRunId = `${options.idempotencyKey}-${options.stage.toLowerCase()}-${options.ordinal}`;
  let call: Awaited<ReturnType<typeof runFulcrumModelCall>>;
  try {
    call = await runFulcrumModelCall({
      role: options.role,
      prompt: options.prompt,
      runId: options.runId,
      stepId: stageRunId,
      maxOutputTokens: options.maxOutputTokens,
      databaseUrl: options.databaseUrl,
    });
  } catch (err) {
    // A pre-call refusal (e.g. FULCRUM_MODEL_GROUP_MISSING) or any other
    // thrown failure still becomes a durable, auditable invocation row —
    // never an uncaught exception that discards the whole capture attempt.
    const code =
      err && typeof err === 'object' && 'code' in err && typeof err.code === 'string'
        ? err.code
        : 'FULCRUM_PROVIDER_CALL_FAILED';
    return {
      invocationId,
      runId: options.runId,
      stageRunId,
      stage: options.stage,
      ordinal: options.ordinal,
      status: 'provider_error',
      responseDigest: null,
      rawOutput: null,
      emittedCount: 0,
      binding: null,
      telemetryId: null,
      errorCode: code,
      items: [],
    };
  }

  if (call.providerErrorCode) {
    return {
      invocationId,
      runId: options.runId,
      stageRunId,
      stage: options.stage,
      ordinal: options.ordinal,
      status: 'provider_error',
      responseDigest: null,
      rawOutput: null,
      emittedCount: 0,
      binding: call.binding,
      telemetryId: call.telemetryId || null,
      errorCode: call.providerErrorCode,
      items: [],
    };
  }

  const parsed = parseEmittedArray(call.text);
  const responseDigest = call.text.length > 0 ? sha256Hex(call.text) : null;
  if (!parsed.ok) {
    return {
      invocationId,
      runId: options.runId,
      stageRunId,
      stage: options.stage,
      ordinal: options.ordinal,
      status: parsed.reason,
      responseDigest,
      rawOutput: call.text,
      emittedCount: 0,
      binding: call.binding,
      telemetryId: call.telemetryId || null,
      errorCode: null,
      items: [],
    };
  }
  if (parsed.items.length === 0) {
    return {
      invocationId,
      runId: options.runId,
      stageRunId,
      stage: options.stage,
      ordinal: options.ordinal,
      status: 'empty',
      responseDigest,
      rawOutput: call.text,
      emittedCount: 0,
      binding: call.binding,
      telemetryId: call.telemetryId || null,
      errorCode: null,
      items: [],
    };
  }
  return {
    invocationId,
    runId: options.runId,
    stageRunId,
    stage: options.stage,
    ordinal: options.ordinal,
    status: 'completed',
    responseDigest,
    rawOutput: call.text,
    emittedCount: parsed.items.length,
    binding: call.binding,
    telemetryId: call.telemetryId || null,
    errorCode: null,
    items: parsed.items.map((raw, idx) => ({ raw, ordinal: idx })),
  };
}

const PROVIDER_ERROR_RETRY_DELAY_MS = 60_000;

// Stage-boundary settle pause: one 60s wait before the CHALLENGE phase starts,
// giving both minis time to evict the resident ASSAY (divergent) model once.
const STAGE_BOUNDARY_SETTLE_MS = 60_000;

/**
 * Floor for the CHALLENGE stage's output budget. Muse-Glimmer's two-channel
 * format emits a `to=self` reasoning turn before its `to=user` answer array,
 * and on a 5-source CHALLENGE prompt that reasoning turn alone can exceed the
 * pack-pinned 4096 tokens, truncating the response before the answer channel
 * arrives (parse_error, zero emitted members). The ASSAY model's compact
 * output is unaffected, so this floor applies to CHALLENGE only.
 */
const CHALLENGE_MIN_OUTPUT_TOKENS = 8192;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Bounded retry for a stage invocation that ends `provider_error`.
 *
 * LiteLLM does not route-retry a 400 BadRequest, so a transient oMLX prefill
 * memory-guard rejection on the served mini (headroom < KV need because the
 * other role's model is still resident right after a divergent/ASSAY call)
 * kills the whole capture attempt. Waiting out the router's cooldown interval
 * gives the mini's memory guard time to evict the resident model, so a
 * delayed retry recovers the common transient case. The failed invocation row
 * is never overwritten (append-only ledger, honest accounting): each retry is
 * a brand-new row at a fresh ordinal. ASSAY gets one retry (maxRetries=1);
 * CHALLENGE gets two (maxRetries=2), since it has observed a higher transient
 * failure rate on the shared substrate. Once maxRetries retries have also
 * ended `provider_error`, the run proceeds as today.
 */
async function runStageWithRetry(
  options: Parameters<typeof runOneStage>[0],
  nextRetryOrdinal: number,
  maxRetries: number
): Promise<PendingInvocation[]> {
  const rows: PendingInvocation[] = [await runOneStage(options)];
  let ordinal = nextRetryOrdinal;
  for (
    let attempt = 0;
    attempt < maxRetries &&
    (rows[rows.length - 1] as PendingInvocation).status === 'provider_error';
    attempt++
  ) {
    await sleep(PROVIDER_ERROR_RETRY_DELAY_MS);
    rows.push(await runOneStage({ ...options, ordinal }));
    ordinal++;
  }
  return rows;
}

/**
 * Run (or idempotently replay) the pinned-pack capture producer. Real
 * ASSAY/CHALLENGE fleet calls happen BEFORE the single append-only-respecting
 * transaction that persists the immutable capture snapshot.
 */
export async function runBindingCapture(
  sql: Sql,
  input: RunBindingCaptureInput
): Promise<BindingCaptureV1> {
  const existing = await sql<{ id: string }[]>`
    SELECT id::text AS id FROM fulcrum_binding_captures WHERE idempotency_key = ${input.idempotencyKey}
  `;
  if (existing[0]) {
    const replay = await getBindingCapture(sql, existing[0].id);
    if (!replay) throw new Error('fulcrum binding-capture: idempotent replay row vanished');
    return replay;
  }

  const pack = await getBindingPack(sql, input.packId);
  if (!pack) {
    throw new BindingContractError(
      'FULCRUM_PACK_NOT_FOUND',
      `binding pack not found: ${input.packId}`
    );
  }
  if (input.expectPackDigest && input.expectPackDigest !== pack.packDigest) {
    throw new BindingContractError(
      'FULCRUM_PACK_DIGEST_MISMATCH',
      `binding-capture run: expected pack digest ${input.expectPackDigest} but pack ${input.packId} is pinned at ${pack.packDigest}`
    );
  }
  const settingsDigest = sha256Hex(pack.settings);
  const runId = randomUUID();
  const invocationsN = Math.max(1, Math.min(20, Math.floor(input.invocations)));

  const pending: PendingInvocation[] = [];
  // The effective outcome per (stage, i) attempt — the retry's outcome when a
  // retry ran, otherwise the first (and only) outcome. Roll-up status below
  // is judged on this, not on `pending`, so a failed-then-recovered attempt
  // reads as recovered even though its failed row stays in `pending` for the
  // ledger.
  const effective: PendingInvocation[] = [];
  let retryOrdinal = invocationsN;

  // Stage-major execution: every ASSAY runs before any CHALLENGE runs. Both
  // stages target a different served model on the same shared 48GB mini
  // (divergent for ASSAY, convergent for CHALLENGE); interleaving pairs
  // forces a model reload on every single invocation. Running each stage as
  // a batch means the ASSAY model loads once and serves all N invocations,
  // then the CHALLENGE model loads once and serves all N — the stage
  // boundary itself is the settle point, replacing the old per-pair pause.
  const assayByOrdinal: PendingInvocation[] = [];
  for (let i = 0; i < invocationsN; i++) {
    const assayRows = await runStageWithRetry(
      {
        role: 'divergent',
        stage: 'ASSAY',
        prompt: buildAssayPrompt(pack.sources),
        runId,
        idempotencyKey: input.idempotencyKey,
        ordinal: i,
        maxOutputTokens: pack.settings.maxOutputTokens,
        databaseUrl: input.databaseUrl,
      },
      retryOrdinal,
      1
    );
    pending.push(...assayRows);
    if (assayRows.length > 1) retryOrdinal += assayRows.length - 1;
    const assay = assayRows[assayRows.length - 1] as PendingInvocation;
    effective.push(assay);
    assayByOrdinal.push(assay);
  }

  await sleep(STAGE_BOUNDARY_SETTLE_MS);

  for (let i = 0; i < invocationsN; i++) {
    const assay = assayByOrdinal[i] as PendingInvocation;
    if (assay.status !== 'completed') continue; // real stage failure/empty stops the pair

    const challengeRows = await runStageWithRetry(
      {
        role: 'convergent',
        stage: 'CHALLENGE',
        prompt: buildChallengePrompt(
          pack.sources,
          assay.items.map((i) => i.raw)
        ),
        runId,
        idempotencyKey: input.idempotencyKey,
        ordinal: i,
        maxOutputTokens: Math.max(pack.settings.maxOutputTokens, CHALLENGE_MIN_OUTPUT_TOKENS),
        databaseUrl: input.databaseUrl,
      },
      retryOrdinal,
      2
    );
    pending.push(...challengeRows);
    if (challengeRows.length > 1) retryOrdinal += challengeRows.length - 1;
    effective.push(challengeRows[challengeRows.length - 1] as PendingInvocation);
  }

  const validSourceIds = new Set(pack.sources.map((s) => s.sourceId));
  const sourceTextById = new Map(pack.sources.map((s) => [s.sourceId, s.normalizedText]));

  const anyCompleted = effective.some((p) => p.status === 'completed');
  const anyProviderError = effective.some((p) => p.status === 'provider_error');
  const status: 'complete' | 'incomplete' =
    anyCompleted && !anyProviderError ? 'complete' : 'incomplete';

  const assayBindings = pending.flatMap((p) =>
    p.stage === 'ASSAY' && p.binding ? [p.binding] : []
  );
  const challengeBindings = pending.flatMap((p) =>
    p.stage === 'CHALLENGE' && p.binding ? [p.binding] : []
  );
  const [firstAssayBinding] = assayBindings;
  const [firstChallengeBinding] = challengeBindings;
  const bindingId =
    firstAssayBinding && firstChallengeBinding
      ? `${firstAssayBinding.servedModel}::${firstChallengeBinding.servedModel}`
      : null;

  const captureId = randomUUID();

  return sql.begin(async (transaction) => {
    // TransactionSql structurally supports the same tagged-template/`.json`
    // surface as Sql; the postgres.js generic type parameters just don't
    // unify nominally (mirrors contract-compile.ts's SqlExecutor cast).
    const tx = transaction as unknown as Sql;
    let candidateId: string | null = null;
    const anyExtractable = pending.some((p) => p.items.length > 0);
    if (anyExtractable) {
      const firstExtracted = pending.find((p) => p.stage === 'ASSAY' && p.items.length > 0);
      const firstExtractedItem = firstExtracted?.items[0];
      const titleCandidate =
        typeof (firstExtractedItem?.raw as { claimText?: unknown })?.claimText === 'string'
          ? ((firstExtractedItem?.raw as { claimText: string }).claimText as string)
          : `Binding capture finding — pack ${pack.label} v${pack.version}`;
      candidateId = await resolveOrCreateCandidate(tx, {
        missionId: input.missionId,
        title: titleCandidate,
        question: `Binding capture ${input.idempotencyKey} over pack ${pack.packId}`,
      });
    }

    const attempts: BindingAttemptV1[] = [];
    const queuedQuestions: BindingQueuedQuestionV1[] = [];

    for (const inv of pending) {
      await tx`
        INSERT INTO fulcrum_binding_invocations (
          id, capture_id, run_id, stage_run_id, stage, ordinal, status,
          response_digest, raw_output, emitted_count, binding_json, telemetry_id, error_code
        ) VALUES (
          ${inv.invocationId}, ${captureId}, ${inv.runId}, ${inv.stageRunId}, ${inv.stage}, ${inv.ordinal},
          ${inv.status}, ${inv.responseDigest}, ${inv.rawOutput}, ${inv.emittedCount},
          ${inv.binding ? tx.json(inv.binding as never) : null}, ${inv.telemetryId}, ${inv.errorCode}
        )
      `;

      const kind =
        inv.stage === 'ASSAY' ? ('extracted_claim' as const) : ('refuting_claim' as const);
      for (const item of inv.items) {
        const attempt = await persistAttempt(tx, {
          invocationId: inv.invocationId,
          ordinal: item.ordinal,
          kind,
          candidateId,
          rawMember: item.raw,
          validSourceIds,
          sourceTextById,
        });
        attempts.push(attempt);

        if (kind === 'refuting_claim' && candidateId) {
          const killQuestion =
            typeof (item.raw as { killQuestion?: unknown })?.killQuestion === 'string'
              ? ((item.raw as { killQuestion: string }).killQuestion as string)
              : null;
          if (killQuestion) {
            const queued = await queueKillQuestion(tx, {
              candidateId,
              originRunId: inv.runId,
              originInvocationId: inv.invocationId,
              originCaptureId: captureId,
              originBindingId: inv.binding ? bindingId : null,
              text: killQuestion,
            });
            queuedQuestions.push({
              questionId: queued.questionId,
              candidateId,
              originRunId: inv.runId,
              originInvocationId: inv.invocationId,
              originCaptureId: captureId,
              originBindingId: inv.binding ? bindingId : null,
              text: killQuestion,
              queuedAt: queued.queuedAt,
            });
          }
        }
      }
    }

    const invocationsOut: BindingInvocationV1[] = pending.map((inv) => ({
      invocationId: inv.invocationId,
      captureId,
      runId: inv.runId,
      stageRunId: inv.stageRunId,
      stage: inv.stage,
      ordinal: inv.ordinal,
      status: inv.status,
      responseDigest: inv.responseDigest,
      rawOutput: inv.rawOutput,
      emittedCount: inv.emittedCount,
      binding: inv.binding,
      telemetryId: inv.telemetryId,
      errorCode: inv.errorCode,
    }));

    const captureDigest = sha256Hex({
      packDigest: pack.packDigest,
      settingsDigest,
      invocations: invocationsOut.map((i) => ({
        stage: i.stage,
        ordinal: i.ordinal,
        status: i.status,
        responseDigest: i.responseDigest,
        emittedCount: i.emittedCount,
      })),
      attempts: attempts.map((a) => ({
        invocationId: a.invocationId,
        ordinal: a.ordinal,
        kind: a.kind,
        payloadDigest: a.payloadDigest,
        admitted: a.admitted,
      })),
    });

    await tx`
      INSERT INTO fulcrum_binding_captures (
        id, mission_id, pack_id, pack_version, pack_digest, settings_digest,
        idempotency_key, binding_id, status, run_ids_json, capture_digest
      ) VALUES (
        ${captureId}, ${input.missionId}, ${pack.packId}, ${pack.version}, ${pack.packDigest},
        ${settingsDigest}, ${input.idempotencyKey}, ${bindingId}, ${status},
        ${tx.json([runId])}, ${captureDigest}
      )
    `;

    return {
      schemaVersion: 1,
      captureId,
      missionId: input.missionId,
      packId: pack.packId,
      packVersion: pack.version,
      packDigest: pack.packDigest,
      settingsDigest,
      bindingId,
      status,
      runIds: [runId],
      sourceDigests: pack.sources.map((s) => ({ sourceId: s.sourceId, sha256: s.sha256 })),
      invocations: invocationsOut,
      attempts,
      queuedQuestions,
      captureDigest,
    } satisfies BindingCaptureV1;
  });
}

export async function getBindingCapture(
  sql: Sql,
  captureId: string
): Promise<BindingCaptureV1 | null> {
  const captureRows = await sql<
    {
      id: string;
      mission_id: string;
      pack_id: string;
      pack_version: number;
      pack_digest: string;
      settings_digest: string;
      binding_id: string | null;
      status: 'complete' | 'incomplete';
      run_ids_json: string[];
      capture_digest: string | null;
    }[]
  >`
    SELECT id::text AS id, mission_id, pack_id, pack_version, pack_digest, settings_digest,
      binding_id, status, run_ids_json, capture_digest
    FROM fulcrum_binding_captures
    WHERE id::text = ${captureId}
  `;
  const capture = captureRows[0];
  if (!capture) return null;

  const pack = await getBindingPack(sql, capture.pack_id);
  const sourceDigests = pack
    ? pack.sources.map((s) => ({ sourceId: s.sourceId, sha256: s.sha256 }))
    : [];

  const invocationRows = await sql<
    {
      id: string;
      run_id: string;
      stage_run_id: string;
      stage: 'ASSAY' | 'CHALLENGE';
      ordinal: number;
      status: BindingInvocationV1['status'];
      response_digest: string | null;
      raw_output: string | null;
      emitted_count: number;
      binding_json: ResolvedBindingV1 | null;
      telemetry_id: string | null;
      error_code: string | null;
    }[]
  >`
    SELECT id::text AS id, run_id, stage_run_id, stage, ordinal, status,
      response_digest, raw_output, emitted_count, binding_json, telemetry_id, error_code
    FROM fulcrum_binding_invocations
    WHERE capture_id = ${captureId}
    ORDER BY stage ASC, ordinal ASC
  `;
  const invocations: BindingInvocationV1[] = invocationRows.map((r) => ({
    invocationId: r.id,
    captureId,
    runId: r.run_id,
    stageRunId: r.stage_run_id,
    stage: r.stage,
    ordinal: r.ordinal,
    status: r.status,
    responseDigest: r.response_digest,
    rawOutput: r.raw_output,
    emittedCount: r.emitted_count,
    binding: r.binding_json,
    telemetryId: r.telemetry_id,
    errorCode: r.error_code,
  }));

  const invocationIds = invocationRows.map((r) => r.id);
  const attemptRows =
    invocationIds.length === 0
      ? []
      : await sql<
          {
            id: string;
            invocation_id: string;
            ordinal: number;
            kind: BindingAttemptV1['kind'];
            source_id: string | null;
            candidate_id: string | null;
            claim_id: string | null;
            quote_text: string | null;
            quote_verified: boolean;
            admitted: boolean;
            rejection_reasons_json: string[];
            payload_digest: string;
          }[]
        >`
          SELECT id::text AS id, invocation_id, ordinal, kind, source_id, candidate_id, claim_id,
            quote_text, quote_verified, admitted, rejection_reasons_json, payload_digest
          FROM fulcrum_binding_attempts
          WHERE invocation_id = ANY(${invocationIds})
          ORDER BY invocation_id ASC, ordinal ASC
        `;
  const attempts: BindingAttemptV1[] = attemptRows.map((r) => ({
    attemptId: r.id,
    invocationId: r.invocation_id,
    ordinal: r.ordinal,
    kind: r.kind,
    sourceId: r.source_id,
    candidateId: r.candidate_id,
    claimId: r.claim_id,
    quoteText: r.quote_text,
    quoteVerified: r.quote_verified,
    admitted: r.admitted,
    rejectionReasons: r.rejection_reasons_json,
    payloadDigest: r.payload_digest,
  }));

  const questionRows = await sql<
    {
      id: string;
      candidate_id: string;
      origin_run_id: string;
      origin_invocation_id: string;
      origin_binding_id: string | null;
      text: string;
      queued_at: Date;
    }[]
  >`
    SELECT id::text AS id, candidate_id, origin_run_id, origin_invocation_id, origin_binding_id, text, queued_at
    FROM fulcrum_kill_questions
    WHERE origin_capture_id = ${captureId}
    ORDER BY queued_at ASC
  `;
  const queuedQuestions: BindingQueuedQuestionV1[] = questionRows.map((r) => ({
    questionId: r.id,
    candidateId: r.candidate_id,
    originRunId: r.origin_run_id,
    originInvocationId: r.origin_invocation_id,
    originCaptureId: captureId,
    originBindingId: r.origin_binding_id,
    text: r.text,
    queuedAt: r.queued_at.toISOString(),
  }));

  return {
    schemaVersion: 1,
    captureId: capture.id,
    missionId: capture.mission_id,
    packId: capture.pack_id,
    packVersion: capture.pack_version,
    packDigest: capture.pack_digest,
    settingsDigest: capture.settings_digest,
    bindingId: capture.binding_id,
    status: capture.status,
    runIds: capture.run_ids_json,
    sourceDigests,
    invocations,
    attempts,
    queuedQuestions,
    captureDigest: capture.capture_digest ?? '',
  };
}
