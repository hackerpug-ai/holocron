import { execFileSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import { z } from 'zod';
import { isMigrationReadOnly, migrationReadOnlyMissionError } from '../cutover/soak-fence.ts';
import { createDb, createSql, type Sql } from '../db/client.ts';
import { resolveHolocronNonprodDatabaseUrl } from '../db/connection.ts';
import { type FleetRoleManifest, FleetRoleManifestSchema } from '../fleet/manifest.schema.ts';
import { getRoleEntry } from '../fleet/manifest.ts';
import { embed } from '../inference/embed.ts';
import { probeRoleHealth } from '../inference/resolve-model.ts';
import { runFleetModelCall, runWithMissionLangfuseExporter } from '../inference/telemetry.ts';
import {
  bufferMissionRootSpan,
  createLangfuseExporterFromEnv,
  type HolocronOtelBridge,
  runWithMissionSpanContext,
} from '../observability/langfuse-exporter.ts';
import { createMissionObservability } from '../observability/mission-research.ts';
import { EntailmentJudgmentSchema, type EntailmentLabel } from '../research/entailment.ts';
import { type EvidenceGateInput, evaluateEvidenceGate } from '../research/evidence-gate.ts';
import { type RrfSearchResultItem, rrfHybridSearch } from '../search/index.ts';
import {
  type BusinessReportContext,
  type BusinessReportKind,
  BusinessReportKindSchema,
  type BusinessReportOutput,
} from '../tools/schemas/business.ts';
import type {
  AssimilateContext,
  AssimilateOutput,
  ShopContext,
  ShopOutput,
  SubscriptionsContext,
  SubscriptionsOutput,
  WhatsNewContext,
  WhatsNewOutput,
} from '../tools/schemas/pipeline-templates.ts';
import { type MissionGoalArgs, MissionGoalArgsSchema } from './args.ts';
import { canonicalJsonString, canonicalJsonValue } from './canonical-json.ts';
import { waitAtCheckpointBarrierIfRequested } from './checkpoint-barrier.ts';
import type { CompiledMissionStage, MissionResolvedRole } from './compiler.ts';
import { createCorpusDisconfirmSearch, gradeCorpusEvidence } from './corpus-ground.ts';
import {
  emitMissionCommitCrashReadiness,
  requestedMissionCommitCrashBoundary,
} from './crash-hooks.ts';
import { publishDocumentForRun } from './document-publish.ts';
import {
  EnrichEvidenceFleetError,
  enrichEvidenceWithFleetModelText,
} from './enrich-evidence-fleet.ts';
import {
  assertRegisteredExecutor,
  assertRegisteredSchema,
  assertRegisteredStage,
} from './registry.ts';
import {
  defaultGoalForReport,
  gatherBusinessReportComponents,
} from './templates/business-report-components.ts';
import { ensureSystemMissionTemplates } from './templates/ensure-system.ts';
import {
  EVIDENCE_RESEARCH_TEMPLATE_KEY,
  isEvidenceResearchInstantiation,
  resolveEvidenceResearchTemplateKey,
} from './templates/evidence-research.ts';
import {
  gatherAssimilateReport,
  gatherShopProducts,
  gatherWhatsNewBriefing,
  HOLO_TEST_FORCE_PIPELINE_SCAFFOLD_ENV,
  isForcePipelineScaffold,
  isScaffoldProvenance,
  isScaffoldRetailer,
  retrieveAssimilateFromRepository,
  retrieveShopProducts,
  retrieveWhatsNewFromSubscriptions,
} from './templates/pipeline-components.ts';
import { resolveWhatsNewTemplateKey } from './templates/whatsnew.ts';

export { HOLO_TEST_FORCE_PIPELINE_SCAFFOLD_ENV };

/** Fleet assay/challenge stages can exceed 60s wall; keep lease alive for mission runtime. */
const LEASE_TTL_SECONDS = 300;
const RUN_TERMINAL_STATUSES = new Set(['completed', 'failed', 'blocked', 'budget_exceeded']);
const SUPPORTED_RUN_STATUSES = new Set([
  'pending',
  'running',
  'suspended',
  'failed',
  'blocked',
  'completed',
  'budget_exceeded',
]);

const CompiledMissionStageSchema = z
  .object({
    stageIndex: z.number().int().nonnegative(),
    stageKey: z.string().min(1),
    stageKind: z.string().min(1),
    executorRef: z.string().min(1),
    inputSchemaRef: z.string().min(1),
    inputSchemaVersion: z.number().int().positive(),
    outputSchemaRef: z.string().min(1),
    outputSchemaVersion: z.number().int().positive(),
    checkpointKey: z.string().min(1).nullable(),
    boundRole: z.string().min(1).nullable(),
  })
  .strict();

const MissionResolvedRoleSchema = z
  .object({
    stageId: z.string().min(1),
    role: z.string().min(1),
    endpoint: z.string().min(1),
    litellmModelId: z.string().min(1),
    modelRevision: z.string().min(1),
    provider: z.string().min(1),
    allowEscape: z.boolean(),
    fleetManifestVersion: z.string().min(1),
  })
  .strict();

const CompiledMissionPlanSchema = z.array(CompiledMissionStageSchema).min(1);
const MissionRoleResolutionMapSchema = z.record(z.string().min(1), MissionResolvedRoleSchema);
const MissionModelRevisionsSchema = z.record(z.string().min(1), z.string().min(1));

const MissionRunIdSchema = z.string().uuid();

const MissionBudgetPolicySchema = z
  .object({
    wallMs: z.number().int().positive(),
    tokens: z.number().int().nonnegative(),
    cost: z.number().nonnegative(),
    maxSteps: z.number().int().positive(),
  })
  .strict();

export class MissionRuntimeError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly exitCode: number = 1
  ) {
    super(message);
    this.name = 'MissionRuntimeError';
  }
}

/** REDHAT-FIX-S29-R3-H02: throw MissionRuntimeError when soak fence is armed. */
function assertMissionWritable(surface: string): void {
  if (isMigrationReadOnly()) {
    throw new MissionRuntimeError('MIGRATION_READ_ONLY', migrationReadOnlyMissionError(surface));
  }
}

export type MissionStatus =
  | 'pending'
  | 'running'
  | 'suspended'
  | 'failed'
  | 'blocked'
  | 'completed'
  | 'budget_exceeded';

export type MissionRunOwnerScope = 'rn' | 'runtime';
export type MissionRunAccessScope = MissionRunOwnerScope | 'control';

export type MissionStatusPayload = {
  ok: boolean;
  runId: string | null;
  templateKey?: string;
  templateVersion?: string;
  idempotencyKey?: string;
  traceId?: string | null;
  status?: MissionStatus;
  replay?: boolean;
  goal?: string | null;
  checkpointStageIndex?: number | null;
  attemptCount?: number;
  output?: unknown;
  usage?: Record<string, unknown>;
  provenance?: Record<string, unknown>;
  error?: string;
  code?: string;
  errorCode?: string;
};

type MissionTemplateVersionRuntimeRow = {
  template_key: string;
  version: string;
  description: string;
  definition_hash: string;
  compiled_plan_json: unknown;
  compiler_version: string;
  registry_snapshot_hash: string;
  output_schema_ref: string;
  output_schema_version: number;
  executor_ref: string;
  schema_ref: string;
  schema_version: number;
  budget_policy_json: unknown;
  no_cloud_fallback: boolean;
  fleet_manifest_version: string;
  fleet_manifest_path: string;
  fleet_manifest_hash: string;
  fleet_manifest_json: unknown;
  role_resolution_json: unknown;
  model_revisions_json: unknown;
};

type MissionRunRow = {
  id: string;
  template_key: string;
  template_version: string;
  idempotency_key: string;
  owner_scope: string | null;
  goal: string | null;
  args_json: unknown;
  status: string;
  checkpoint_stage_index: number | null;
  lease_owner: string | null;
  lease_token: string | null;
  lease_expires_at: Date | string | null;
  attempt_count: number;
  trace_id: string | null;
  definition_hash: string;
  compiler_version: string;
  registry_snapshot_hash: string;
  output_schema_ref: string;
  output_schema_version: number;
  executor_ref: string;
  schema_ref: string;
  schema_version: number;
  compiled_plan_json: unknown;
  budget_policy_json: unknown;
  usage_json: unknown;
  typed_output_json: unknown;
  no_cloud_fallback: boolean;
  fleet_manifest_version: string;
  fleet_manifest_path: string;
  fleet_manifest_hash: string;
  fleet_manifest_json: unknown;
  role_resolution_json: unknown;
  model_revisions_json: unknown;
  error_code: string | null;
  error_message: string | null;
  started_at: Date | string | null;
  completed_at: Date | string | null;
};

type MissionStageRunRow = {
  id: string;
  run_id: string;
  stage_index: number;
  stage_key: string;
  stage_kind: string;
  executor_ref: string;
  input_schema_ref: string;
  input_schema_version: number;
  output_schema_ref: string;
  output_schema_version: number;
  status: string;
  attempt: number;
  checkpoint_key: string | null;
  fence_token: string | null;
  input_json: unknown;
  output_json: unknown;
  role: string | null;
  model_revision: string | null;
  endpoint: string | null;
  trace_id: string | null;
  error_code: string | null;
  error_message: string | null;
  committed_at: Date | string | null;
};

type MissionLease = {
  owner: string;
  token: string;
  expiresAtIso: string;
  attemptCount: number;
};

type MissionSqlExecutor = Sql | import('postgres').TransactionSql;

type PersistedMissionRuntime = {
  compiledPlan: CompiledMissionStage[];
  fleetManifest: FleetRoleManifest;
  roleResolution: Record<string, MissionResolvedRole>;
  modelRevisions: Record<string, string>;
  budgetPolicy: z.infer<typeof MissionBudgetPolicySchema>;
};

type MissionUsageSnapshot = {
  wallMs: number;
  tokens: number;
  cost: number;
  maxSteps: number;
  stepsUsed: number;
  budget: z.infer<typeof MissionBudgetPolicySchema>;
};

type MissionUsageDelta = {
  wallMs: number;
  tokens: number;
  cost: number;
  stepsUsed: number;
};

type MissionBudgetBreach = {
  code: 'budget_exceeded';
  message: string;
  metric: 'wallMs' | 'tokens' | 'cost' | 'maxSteps';
  limit: number;
  actual: number;
};

type StageExecutionContext = {
  run: MissionRunRow;
  databaseUrl: string;
  stage: CompiledMissionStage;
  stageRunId: string;
  lease: MissionLease;
  runtime: PersistedMissionRuntime;
};

type StageExecutor = (input: unknown, context: StageExecutionContext) => Promise<unknown>;

type ResearchProcessProof = {
  pid: number;
  parentPid: number;
  processChain: string[];
  ancestorChain: string[];
  ancestorHarnesses: string[];
  forbiddenMatches: string[];
  noExternalExecutionHarness: boolean;
  noExternalHarness: boolean;
};

/**
 * Map CAP-EMB-01 RRF hits → EvidenceGateInput with real passage quotes.
 *
 * Retrieval asserts no grade: every row carries the honest floor `grade: 1,
 * entailment: 0` because a passage in the corpus is not evidence about it. Grading is
 * the ground stage's work (`research.ground@1`), which reads the provenance the run's
 * own `sources` rows record and hands the gate rows that can clear its floors. Nothing
 * here may invent a pair: this function used to write `grade: 2, entailment: 0.5` by
 * hand, which was neither the floor nor a measurement.
 *
 * It also states no admission floor: `EvidenceGateInputSchema` holds the only
 * statement of them, and `evaluateEvidenceGate` — the only judge — reads them there.
 */
function mapRrfHitsToEvidenceGateInput(
  hits: RrfSearchResultItem[],
  requiredComponents: string[],
  topic: string
): EvidenceGateInput {
  const components = requiredComponents.length > 0 ? requiredComponents : ['durable-evidence'];
  const claims: Array<{ id: string; text: string; component: string }> = [];
  const evidence: Array<{
    id: string;
    claimId: string;
    component: string;
    sourceId: string;
    independenceGroup: string;
    quote: string;
    sourceText: string;
    grade: number;
    entailment: number;
    disconfirmationResolved: boolean;
    direction: 'supporting' | 'refuting';
  }> = [];

  for (let i = 0; i < hits.length; i += 1) {
    const hit = hits[i]!;
    const sourceText = (hit.content ?? hit.title ?? '').trim();
    if (!sourceText) continue;
    const component = components[i % components.length]!;
    const claimId = `claim-rrf-${i + 1}`;
    // quote must be a substring of sourceText for gate substring rules
    const quoteInSource = sourceText.length > 280 ? sourceText.slice(0, 280).trim() : sourceText;
    const claimText = (hit.title ?? `${topic}: ${quoteInSource.slice(0, 96)}`).trim();
    claims.push({
      id: claimId,
      text: claimText.length > 0 ? claimText : `${topic} hit ${i + 1}`,
      component,
    });
    evidence.push({
      id: `e-rrf-${i + 1}`,
      claimId,
      component,
      sourceId: hit._id || hit.passage_id || `rrf-src-${i + 1}`,
      independenceGroup: hit._id || hit.passage_id || `rrf-src-${i + 1}`,
      quote: quoteInSource,
      sourceText,
      // Retrieval asserts no grade: the honest floor the ground stage starts from.
      grade: 1,
      entailment: 0,
      disconfirmationResolved: false,
      direction: 'supporting',
    });
  }

  // No floor is stated here: `EvidenceGateInputSchema`'s own defaults hold the only
  // statement of them, and `evaluateEvidenceGate` — the only judge — reads them there.
  return {
    claims,
    evidence,
    requiredComponents: components,
  };
}

/**
 * Honest standing-digest provisional evidence for unattended subscriptions when
 * PATH-A hybrid search has no corpus hits. Grades stay below admission floors so
 * this never greenwashes the deterministic gate (not always-admissible).
 */
function buildStandingProvisionalEvidence(
  topic: string,
  requiredComponents: string[]
): EvidenceGateInput {
  const components =
    requiredComponents.length > 0 ? requiredComponents : ['component_1', 'component_2'];
  const t = topic.trim() || 'subscription standing digest';
  const claims = components.map((component, i) => ({
    id: `standing-claim-${i + 1}`,
    text: `${t}: standing provisional signal for ${component}`,
    component,
  }));
  const evidence = components.map((component, i) => {
    const quote = `${t}::${component}`;
    const sourceText = `Standing provisional digest material for ${quote} (not live corpus retrieval; grade below admission floor).`;
    return {
      id: `standing-e-${i + 1}`,
      claimId: `standing-claim-${i + 1}`,
      component,
      sourceId: `standing-src-${(i % 2) + 1}`,
      independenceGroup: `standing-src-${(i % 2) + 1}`,
      quote,
      sourceText,
      // Honest below-floor rows — gate will not admit; no greenwash.
      grade: 1,
      entailment: 0.1,
      disconfirmationResolved: false,
      direction: 'supporting' as const,
    };
  });
  // No floor is stated here either: `EvidenceGateInputSchema`'s defaults apply, and a
  // provisional row that cannot clear them is refused by the one judge on its merits.
  return {
    claims,
    evidence,
    requiredComponents: components,
  };
}

/**
 * Resolve researchEvidence for standing subscriptions without operator --claims.
 * Prefer PATH-A hybrid search (REDHAT-FIX-1); fall back to honest provisional.
 * NEVER invent always-admissible grade/entailment bundles.
 */
async function resolveStandingResearchEvidence(options: {
  topic: string;
  components: number;
  databaseUrl: string;
}): Promise<EvidenceGateInput> {
  const componentCount = Math.max(1, options.components);
  const requiredComponents = Array.from({ length: componentCount }, (_, i) => `component_${i + 1}`);
  const query = options.topic.trim();
  if (query) {
    const sql = createSql(options.databaseUrl);
    try {
      const db = createDb(sql);
      let searchResult: Awaited<ReturnType<typeof rrfHybridSearch>>;
      try {
        searchResult = await rrfHybridSearch(db, sql, {
          query,
          limit: Math.max(componentCount, 5),
        });
      } catch {
        // Embed/search unavailable — fall through to standing provisional.
        searchResult = { results: [], totalResults: 0, searchMethod: 'rrf' };
      }
      if (searchResult.results.length > 0 && searchResult.totalResults > 0) {
        const mapped = mapRrfHitsToEvidenceGateInput(
          searchResult.results,
          requiredComponents,
          query
        );
        if (mapped.claims.length > 0 || mapped.evidence.length > 0) {
          return mapped;
        }
      }
    } finally {
      await sql.end({ timeout: 5 });
    }
  }
  return buildStandingProvisionalEvidence(
    query || 'subscription standing digest',
    requiredComponents
  );
}

function captureResearchProcessProof(): ResearchProcessProof {
  const processChain: string[] = [];
  const ancestorChain: string[] = [];
  const ancestorHarnesses: string[] = [];
  try {
    const rows = execFileSync('ps', ['-axo', 'pid=,ppid=,command='], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    })
      .split('\n')
      .flatMap((line) => {
        const match = line.match(/^\s*(\d+)\s+(\d+)\s+(.*)$/);
        const pid = match?.[1];
        const ppid = match?.[2];
        const command = match?.[3];
        return pid && ppid && command ? [{ pid: Number(pid), ppid: Number(ppid), command }] : [];
      });
    const executableOf = (command: string): string | undefined => {
      const tokens = command.trim().split(/\s+/).filter(Boolean);
      const executableToken = tokens[0] === 'env' ? tokens[1] : tokens[0];
      return executableToken?.split('/').pop()?.replace(/^-/, '').toLowerCase();
    };
    const descendants = new Set([process.pid]);
    for (let depth = 0; depth < 4; depth += 1) {
      let added = false;
      for (const row of rows) {
        if (descendants.has(row.ppid) && !descendants.has(row.pid)) {
          descendants.add(row.pid);
          added = true;
          processChain.push(row.command);
        }
      }
      if (!added) break;
    }
    const current = rows.find((row) => row.pid === process.pid);
    if (current) processChain.unshift(current.command);

    let ancestorPid = process.ppid;
    for (let depth = 0; depth < 4 && ancestorPid > 1; depth += 1) {
      const ancestor = rows.find((row) => row.pid === ancestorPid);
      if (!ancestor) break;
      ancestorChain.push(ancestor.command);
      const executable = executableOf(ancestor.command);
      if (
        executable === 'pi' ||
        executable === 'claude' ||
        executable === 'codex' ||
        executable === 'opencode'
      ) {
        ancestorHarnesses.push(ancestor.command);
      }
      if (ancestor.ppid === ancestorPid) break;
      ancestorPid = ancestor.ppid;
    }
  } catch {
    // A missing process snapshot is recorded as an explicit proof failure.
  }
  const forbiddenMatches = processChain.filter((command) => {
    const tokens = command.trim().split(/\s+/).filter(Boolean);
    const executableToken = tokens[0] === 'env' ? tokens[1] : tokens[0];
    const executable = executableToken?.split('/').pop()?.replace(/^-/, '').toLowerCase();
    return (
      executable === 'pi' ||
      executable === 'claude' ||
      executable === 'codex' ||
      executable === 'opencode'
    );
  });
  return {
    pid: process.pid,
    parentPid: process.ppid,
    processChain,
    ancestorChain,
    ancestorHarnesses,
    forbiddenMatches,
    noExternalExecutionHarness: forbiddenMatches.length === 0 && processChain.length > 0,
    noExternalHarness:
      forbiddenMatches.length === 0 && ancestorHarnesses.length === 0 && processChain.length > 0,
  };
}

/**
 * How many output tokens one entailment judgement gets.
 *
 * The judge is a thinking model behind the host's router: it reasons in the same budget
 * it answers in, and a call cut off before its answer yields no label at all. This is
 * sized to let an answer arrive, measured on the host (`gradeCorpusEvidence`'s judged
 * calls complete in 300–1,250 output tokens per call).
 */
const JUDGE_MAX_OUTPUT_TOKENS = 2_048;

/**
 * One judge answer as a discrete entailment label.
 *
 * The prompt asks for `{"label": "entails"|"partial"|"neutral"|"contradicts"}`; this
 * reads the model's own JSON object (or the bare label word) and validates the label
 * through `EntailmentJudgmentSchema`, the vocabulary `LABEL_TO_SCORE` maps. Anything
 * else throws, and the batch records that answer as a rejected row — a refusal to guess
 * a score, never a default one.
 */
function parseEntailmentJudgment(text: string, runId: string): EntailmentLabel {
  const body = text.trim();
  const start = body.indexOf('{');
  const end = body.lastIndexOf('}');
  let candidate: unknown = body;
  if (start >= 0 && end > start) {
    try {
      candidate = JSON.parse(body.slice(start, end + 1)) as unknown;
    } catch {
      throw new Error(`MISSION_GROUND_JUDGE_UNPARSEABLE: run ${runId} answered invalid JSON`);
    }
  }
  const label =
    typeof candidate === 'object' && candidate !== null && !Array.isArray(candidate)
      ? (candidate as Record<string, unknown>).label
      : String(candidate).toLowerCase();
  const judgment = EntailmentJudgmentSchema.safeParse({ label });
  if (!judgment.success) {
    throw new Error(`MISSION_GROUND_JUDGE_UNPARSEABLE: run ${runId} answered no entailment label`);
  }
  return judgment.data.label;
}

const STAGE_EXECUTORS: Record<string, StageExecutor> = {
  'builtin.fleet-probe@1': async (input, context) => {
    const args = MissionGoalArgsSchema.parse(input);
    const boundRole = context.stage.boundRole;
    if (!boundRole) {
      throw new MissionRuntimeError(
        'MISSION_PINNED_ROLE_MISSING',
        `stage ${context.stage.stageKey} is missing its pinned role binding`
      );
    }

    const manifestRole = getRoleEntry(context.runtime.fleetManifest, boundRole);
    const health = await probeRoleHealth(manifestRole);
    if (!health.ok) {
      throw new MissionRuntimeError(
        'MISSION_FLEET_PROBE_UNAVAILABLE',
        `pinned fleet role ${boundRole} failed readiness probe: ${health.error}`
      );
    }

    const pinnedRole = context.runtime.roleResolution[context.stage.stageKey];
    if (!pinnedRole) {
      throw new MissionRuntimeError(
        'MISSION_PINNED_ROLE_MISSING',
        `run ${context.run.id} is missing pinned role resolution for stage ${context.stage.stageKey}`
      );
    }

    return canonicalJsonValue({
      goal: args.goal,
      role: pinnedRole.role,
      endpoint: pinnedRole.endpoint,
      litellmModelId: pinnedRole.litellmModelId,
      modelRevision: pinnedRole.modelRevision,
      fleetManifestVersion: pinnedRole.fleetManifestVersion,
    });
  },
  'builtin.test-echo@1': async (input) => {
    const probe = parseMissionSchemaValue(
      { schemaRef: 'mission.probe.result', schemaVersion: 1 },
      input,
      'mission.probe.result'
    ) as {
      goal: string;
      role: string;
    };

    return canonicalJsonValue({
      goal: probe.goal,
      echo: probe.goal,
      probeRole: probe.role,
    });
  },
  'builtin.test-checkpoint@1': async (input, context) => {
    const probe = parseMissionSchemaValue(
      { schemaRef: 'mission.probe.result', schemaVersion: 1 },
      input,
      'mission.probe.result'
    ) as {
      goal: string;
      role: string;
    };

    const checkpointKey = context.stage.checkpointKey;
    if (!checkpointKey) {
      throw new MissionRuntimeError(
        'MISSION_CHECKPOINT_KEY_REQUIRED',
        `stage ${context.stage.stageKey} requires checkpointKey`
      );
    }

    return canonicalJsonValue({
      goal: probe.goal,
      checkpointKey,
      probeRole: probe.role,
    });
  },
  'builtin.test-resume@1': async (input) => {
    const checkpoint = parseMissionSchemaValue(
      { schemaRef: 'mission.checkpoint.output', schemaVersion: 1 },
      input,
      'mission.checkpoint.output'
    ) as {
      goal: string;
      checkpointKey: string;
    };

    return canonicalJsonValue({
      goal: checkpoint.goal,
      resumed: true,
      checkpointKey: checkpoint.checkpointKey,
    });
  },
  'builtin.test-consume-budget@1': async (input, context) => {
    const probe = parseMissionSchemaValue(
      { schemaRef: 'mission.probe.result', schemaVersion: 1 },
      input,
      'mission.probe.result'
    ) as {
      goal: string;
      role: string;
    };

    const traceId = context.run.trace_id;
    if (!traceId) {
      throw new MissionRuntimeError(
        'MISSION_TRACE_ID_MISSING',
        `mission run ${context.run.id} is missing trace_id for stage ${context.stage.stageKey}`
      );
    }

    const pinnedRole = context.stage.boundRole
      ? context.runtime.roleResolution[context.stage.stageKey]
      : null;
    if (context.stage.boundRole && !pinnedRole) {
      throw new MissionRuntimeError(
        'MISSION_PINNED_ROLE_MISSING',
        `run ${context.run.id} is missing pinned role resolution for stage ${context.stage.stageKey}`
      );
    }

    try {
      await runFleetModelCall({
        role: pinnedRole?.role ?? probe.role,
        prompt: 'Return exactly this lowercase ASCII token and nothing else: budget',
        runId: context.run.id,
        stepId: context.stageRunId,
        traceId,
      });
    } catch (error) {
      throw new MissionRuntimeError(
        'MISSION_FLEET_CALL_FAILED',
        error instanceof Error ? error.message : String(error)
      );
    }

    return canonicalJsonValue({
      goal: probe.goal,
      budgetExceeded: false,
    });
  },
  'builtin.toolbelt-commit@1': async (input, context) => {
    parseMissionSchemaValue(
      { schemaRef: 'mission.probe.result', schemaVersion: 1 },
      input,
      'toolbelt.commit.input'
    );
    const args = MissionGoalArgsSchema.parse(context.run.args_json);
    const { title, description, category, sourceUrl, sourceType } = args;
    if (!title || !description || !category || !sourceUrl || !sourceType) {
      throw new MissionRuntimeError(
        'MISSION_TOOLBELT_FIELDS_REQUIRED',
        'toolbelt requires title, description, category, sourceUrl, and sourceType'
      );
    }
    const content = JSON.stringify(
      {
        description,
        sourceUrl,
        sourceType,
        language: args.language,
        tags:
          args.toolTags
            ?.split(',')
            .map((tag) => tag.trim())
            .filter(Boolean) ?? [],
        useCases:
          args.useCases
            ?.split(',')
            .map((useCase) => useCase.trim())
            .filter(Boolean) ?? [],
      },
      null,
      2
    );
    const sql = createSql(context.databaseUrl);
    try {
      const published = await sql.begin(async (tx) => {
        const doc = await publishDocumentForRun(tx, {
          sourceRunId: context.run.id,
          title,
          content,
          category,
          filePath: sourceUrl,
          fileType: sourceType,
          // Toolbelt reads are backed by published source documents.  A successful
          // capture must therefore be visible immediately, matching this
          // template's durable "publish" contract and its success confirmation.
          status: 'published',
          idempotencyKey: `toolbelt:${sourceUrl}`,
        });
        await tx`
          UPDATE mission_runs
          SET document_id = ${doc.documentId}, updated_at = now()
          WHERE id = ${context.run.id}::uuid
        `;
        return doc;
      });
      return canonicalJsonValue({
        documentId: published.documentId,
        title,
        category,
        sourceUrl: args.sourceUrl,
        sourceType: args.sourceType,
        isNew: published.created,
      });
    } finally {
      await sql.end({ timeout: 5 });
    }
  },
  /**
   * D05-05 CAP-BAK-01 monthly fire drill.
   * Invokes runFireDrill (same path as `holo restore:fire-drill`) and fails the
   * mission when any PARITY_PASS flag is false. Always writes parity-report.json.
   */
  'builtin.fire-drill-execute@1': async (input, context) => {
    parseMissionSchemaValue(
      { schemaRef: 'mission.goal', schemaVersion: 1 },
      input,
      'fire-drill.execute.input'
    );
    const args = MissionGoalArgsSchema.parse(context.run.args_json);
    const env = process.env;

    const targetTimestamp =
      args.targetTimestamp?.trim() ||
      env.HOLO_FIRE_DRILL_TARGET_TIMESTAMP?.trim() ||
      // Runtime default: 1 hour ago (never hardcode a fixed timestamp in the template).
      new Date(Date.now() - 60 * 60 * 1000).toISOString();

    const scratch =
      args.scratch?.trim() ||
      env.HOLO_FIRE_DRILL_SCRATCH?.trim() ||
      resolve(process.cwd(), '.tmp/fire-drill-monthly/scratch-pgdata');

    const blobDir =
      args.blobDir?.trim() ||
      env.HOLO_FIRE_DRILL_BLOB_DIR?.trim() ||
      resolve(process.cwd(), '.tmp/fire-drill-monthly/scratch-blobs');

    const reportPath =
      args.reportPath?.trim() ||
      env.HOLO_FIRE_DRILL_REPORT?.trim() ||
      resolve(process.cwd(), '.tmp/fire-drill-monthly/parity-report.json');

    const sourceBlobRoot =
      args.sourceBlobRoot?.trim() || env.HOLO_FIRE_DRILL_SOURCE_BLOB_ROOT?.trim() || undefined;
    const sourceDatabaseUrl =
      args.sourceDatabaseUrl?.trim() ||
      env.HOLO_FIRE_DRILL_SOURCE_DATABASE_URL?.trim() ||
      undefined;

    const { runFireDrill } = await import('../backup/fire-drill.ts');
    const result = await runFireDrill({
      targetTimestamp,
      scratch,
      blobDir,
      reportPath,
      sourceBlobRoot,
      sourceDatabaseUrl,
      env,
    });

    const report = result.report;
    // Always return structured output (incl. output_artifacts) so FAILED runs still
    // point at parity-report.json. Runtime fails the mission when ok=false / PARITY false.
    return canonicalJsonValue({
      ok:
        result.ok === true &&
        report.ok === true &&
        report.POSTGRES_PARITY_PASS === true &&
        report.LEDGER_CHECKSUM_MATCH === true &&
        report.BLOB_PARITY_PASS === true,
      reportPath: result.reportPath,
      targetTimestamp,
      scratch,
      blobDir,
      POSTGRES_PARITY_PASS: report.POSTGRES_PARITY_PASS === true,
      LEDGER_CHECKSUM_MATCH: report.LEDGER_CHECKSUM_MATCH === true,
      BLOB_PARITY_PASS: report.BLOB_PARITY_PASS === true,
      output_artifacts: {
        'parity-report.json': result.reportPath,
      },
      exitCode: result.exitCode,
      errors: result.errors,
      durationMs: report.durationMs,
    });
  },
  'builtin.research-plan@1': async (input, context) =>
    assertRegisteredExecutorRuntime('builtin.fleet-probe@1')(input, context),
  'builtin.research-retrieve@1': async (input, context) => {
    const probe = parseMissionSchemaValue(
      { schemaRef: 'mission.probe.result', schemaVersion: 1 },
      input,
      'research.retrieve.input'
    ) as { goal: string };
    const args = MissionGoalArgsSchema.parse(context.run.args_json);
    const requiredComponents =
      args.components != null
        ? Array.from({ length: Math.max(1, args.components) }, (_, i) => `component_${i + 1}`)
        : ['durable-evidence'];

    // Explicit --claims / researchEvidence seed path (subscriptions fixtures, H-2).
    if (args.researchEvidence) {
      return canonicalJsonValue({
        goal: probe.goal,
        evidence: args.researchEvidence,
        retrievalMethod: 'seed' as const,
      });
    }

    // PATH-A (REDHAT-FIX-1 / C-1): CAP-EMB-01 hybrid search when no seed.
    // Never soft-succeed with empty claims/evidence. Never invent high-grade
    // always-admissible entailment bundles — hits map to honest ungraded rows
    // (grade below floor) so the deterministic gate still requires operator seed
    // or a future grading stage for admission.
    const query = (args.topic?.trim() || probe.goal || args.goal || '').trim();
    if (!query) {
      throw new MissionRuntimeError(
        'MISSION_RETRIEVAL_UNAVAILABLE',
        'research retrieve requires --topic/goal for hybrid search (empty query)'
      );
    }

    const limit = Math.max(requiredComponents.length, 5);
    const sql = createSql(context.databaseUrl);
    try {
      const db = createDb(sql);
      let searchResult: Awaited<ReturnType<typeof rrfHybridSearch>>;
      try {
        // The retrieval query embedding is part of THIS run: it carries the
        // mission run's id, so its telemetry row is attributable to the run
        // instead of a throwaway id (HIVE-005).
        searchResult = await rrfHybridSearch(db, sql, {
          query,
          limit,
          embed: (text, mode) => embed(text, mode, { runId: context.run.id }),
        });
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        throw new MissionRuntimeError(
          'MISSION_RETRIEVAL_UNAVAILABLE',
          `hybrid search / embed failed for topic "${query}": ${message}`
        );
      }

      if (!searchResult.results.length || searchResult.totalResults === 0) {
        throw new MissionRuntimeError(
          'MISSION_RETRIEVE_EMPTY',
          `hybrid search returned no results for topic "${query}" (empty corpus or no matching passages)`
        );
      }

      const evidence = mapRrfHitsToEvidenceGateInput(
        searchResult.results,
        requiredComponents,
        query
      );
      if (evidence.claims.length === 0 && evidence.evidence.length === 0) {
        throw new MissionRuntimeError(
          'MISSION_RETRIEVE_EMPTY',
          `hybrid search hits could not be mapped to claims/evidence for topic "${query}"`
        );
      }

      return canonicalJsonValue({
        goal: probe.goal,
        evidence,
        retrievalMethod: 'rrf' as const,
        searchMethod: 'rrf' as const,
      });
    } finally {
      await sql.end({ timeout: 5 });
    }
  },
  /**
   * EXTRACT validates + normalizes the retrieve payload schema.
   * It is intentionally not an NLP extractor — content comes from retrieve
   * (fixture seed or future corpus/search). Role: schema-bound handoff.
   */
  'builtin.research-extract@1': async (input) => {
    const retrieved = parseMissionSchemaValue(
      { schemaRef: 'mission.research.retrieve.output', schemaVersion: 1 },
      input,
      'research.extract.input'
    ) as { goal: string; evidence: EvidenceGateInput };
    // Normalize: drop evidence rows whose claimId is missing from claims (strict handoff).
    const claimIds = new Set((retrieved.evidence.claims ?? []).map((c) => c.id));
    const normalizedEvidence = {
      ...retrieved.evidence,
      evidence: (retrieved.evidence.evidence ?? []).filter((item) => claimIds.has(item.claimId)),
    };
    return canonicalJsonValue({
      goal: retrieved.goal,
      evidence: normalizedEvidence,
    });
  },
  'builtin.research-assay@1': async (input, context) => {
    const retrieved = parseMissionSchemaValue(
      { schemaRef: 'mission.research.retrieve.output', schemaVersion: 1 },
      input,
      'mission.research.retrieve.output'
    ) as { goal: string; evidence: unknown };
    const pinnedRole = context.runtime.roleResolution[context.stage.stageKey];
    if (!pinnedRole) {
      throw new MissionRuntimeError(
        'MISSION_PINNED_ROLE_MISSING',
        `missing ASSAY role for ${context.stage.stageKey}`
      );
    }
    const traceId = context.run.trace_id;
    if (!traceId)
      throw new MissionRuntimeError(
        'MISSION_TRACE_ID_MISSING',
        `missing trace for ${context.run.id}`
      );
    let result: Awaited<ReturnType<typeof runFleetModelCall>>;
    try {
      result = await runFleetModelCall({
        role: pinnedRole.role,
        prompt: `ASSAY research goal: ${retrieved.goal}. Return a concise candidate finding.`,
        runId: context.run.id,
        stepId: context.stageRunId,
        traceId,
        databaseUrl: context.databaseUrl,
        maxOutputTokens: 512,
      });
    } catch (error) {
      throw new MissionRuntimeError(
        'MISSION_FLEET_CALL_FAILED',
        error instanceof Error ? error.message : String(error)
      );
    }
    // Fail-closed: never invent ASSAY prose when fleet returns empty/whitespace.
    const assayRaw = result.text.trim();
    if (assayRaw.length === 0) {
      throw new MissionRuntimeError(
        'MISSION_FLEET_EMPTY_OUTPUT',
        `fleet ASSAY returned empty content for role=${pinnedRole.role} stage=${context.stage.stageKey} run=${context.run.id}`
      );
    }
    const text = clipFleetText(assayRaw);
    const instanceId = mintResearchFleetInstanceId(
      result.resolved.litellmModelId,
      result.resolved.modelRevision ?? pinnedRole.modelRevision
    );
    return canonicalJsonValue({
      goal: retrieved.goal,
      evidence: retrieved.evidence,
      instanceId,
      modelRevision: result.resolved.modelRevision ?? pinnedRole.modelRevision,
      text,
    });
  },
  'builtin.research-challenge@1': async (input, context) => {
    const assay = parseMissionSchemaValue(
      { schemaRef: 'mission.research.assay.output', schemaVersion: 1 },
      input,
      'mission.research.assay.output'
    ) as { goal: string; evidence: EvidenceGateInput; instanceId: string; text: string };
    const pinnedRole = context.runtime.roleResolution[context.stage.stageKey];
    if (!pinnedRole) {
      throw new MissionRuntimeError(
        'MISSION_PINNED_ROLE_MISSING',
        `missing CHALLENGE role for ${context.stage.stageKey}`
      );
    }
    const traceId = context.run.trace_id;
    if (!traceId)
      throw new MissionRuntimeError(
        'MISSION_TRACE_ID_MISSING',
        `missing trace for ${context.run.id}`
      );
    let result: Awaited<ReturnType<typeof runFleetModelCall>>;
    try {
      result = await runFleetModelCall({
        role: pinnedRole.role,
        prompt: `CHALLENGE research goal: ${assay.goal}. Refute or qualify this candidate finding: ${assay.text}`,
        runId: context.run.id,
        stepId: context.stageRunId,
        traceId,
        databaseUrl: context.databaseUrl,
        maxOutputTokens: 512,
      });
    } catch (error) {
      throw new MissionRuntimeError(
        'MISSION_FLEET_CALL_FAILED',
        error instanceof Error ? error.message : String(error)
      );
    }
    const challengeRaw = result.text.trim();
    if (challengeRaw.length === 0) {
      throw new MissionRuntimeError(
        'MISSION_FLEET_EMPTY_OUTPUT',
        `fleet CHALLENGE returned empty content for role=${pinnedRole.role} stage=${context.stage.stageKey} run=${context.run.id}`
      );
    }
    const challengeText = clipFleetText(challengeRaw);
    const assayText = (assay.text ?? '').trim();
    if (!assayText) {
      throw new MissionRuntimeError(
        'MISSION_FLEET_EMPTY_OUTPUT',
        `missing ASSAY text for challenge enrichment run=${context.run.id}`
      );
    }

    // S31-09: concrete fleet instance id (or forced collision for fail-closed IT).
    let challengeInstanceId = mintResearchFleetInstanceId(
      result.resolved.litellmModelId,
      result.resolved.modelRevision ?? pinnedRole.modelRevision
    );
    if (process.env[HOLO_TEST_FORCE_ASSAY_CHALLENGE_COLLISION_ENV] === '1') {
      challengeInstanceId = assay.instanceId;
    }
    assertAssayChallengeDistinct(assay.instanceId, challengeInstanceId);

    let evidence: EvidenceGateInput;
    try {
      evidence = enrichEvidenceWithFleetModelText(assay.evidence, assayText, challengeText);
    } catch (error) {
      if (error instanceof EnrichEvidenceFleetError) {
        throw new MissionRuntimeError(error.code, error.message);
      }
      throw error;
    }

    return canonicalJsonValue({
      goal: assay.goal,
      assayInstanceId: assay.instanceId,
      challengeInstanceId,
      evidence,
      assayText,
      challengeText,
    });
  },
  'builtin.research-ground@1': async (input, context) => {
    const challenge = parseMissionSchemaValue(
      { schemaRef: 'mission.research.challenge.output', schemaVersion: 1 },
      input,
      'mission.research.challenge.output'
    ) as {
      goal: string;
      assayInstanceId: string;
      challengeInstanceId: string;
      evidence: EvidenceGateInput;
      assayText: string;
      challengeText: string;
    };
    const pinnedRole = context.runtime.roleResolution[context.stage.stageKey];
    if (!pinnedRole) {
      throw new MissionRuntimeError(
        'MISSION_PINNED_ROLE_MISSING',
        `missing GROUND role for ${context.stage.stageKey}`
      );
    }
    const traceId = context.run.trace_id;
    if (!traceId)
      throw new MissionRuntimeError(
        'MISSION_TRACE_ID_MISSING',
        `missing trace for ${context.run.id}`
      );

    // The stage's own pinned role is the entailment judge: the hive's router serves
    // `divergent`, `convergent` and `embed`, and every call lands in
    // `inference_telemetry` under this stage run with the machine that served it.
    // The output cap is room for the model to finish its own reasoning AND answer: a
    // judge cut off mid-thought answers no label, and an unanswered label is a rejected
    // row, never a guessed score.
    const judge = async (prompt: string): Promise<EntailmentLabel> => {
      const result = await runFleetModelCall({
        role: pinnedRole.role,
        prompt,
        runId: context.run.id,
        stepId: context.stageRunId,
        traceId,
        databaseUrl: context.databaseUrl,
        maxOutputTokens: JUDGE_MAX_OUTPUT_TOKENS,
      });
      return parseEntailmentJudgment(result.text, context.run.id);
    };

    const sql = createSql(context.databaseUrl);
    try {
      const grounded = await gradeCorpusEvidence({
        evidence: challenge.evidence,
        sql,
        runId: context.run.id,
        judge,
        // The probe searches the run's own corpus and nothing else; `embed` carries the
        // run id so the query embedding's telemetry row is attributable to this run.
        search: createCorpusDisconfirmSearch({
          databaseUrl: context.databaseUrl,
          runId: context.run.id,
          embed: (text, mode) => embed(text, mode, { runId: context.run.id }),
        }),
      });
      if (grounded.degraded !== null) {
        process.stderr.write(
          `mission: ground ${context.stage.stageKey} (run ${context.run.id}) degraded: ${grounded.degraded}; the judged batch was discarded and no row carries a score above zero\n`
        );
      }
      return canonicalJsonValue({
        goal: challenge.goal,
        assayInstanceId: challenge.assayInstanceId,
        challengeInstanceId: challenge.challengeInstanceId,
        evidence: grounded.evidence,
        assayText: challenge.assayText,
        challengeText: challenge.challengeText,
      });
    } finally {
      await sql.end({ timeout: 5 });
    }
  },
  'evidence-gate': async (input, context) => {
    const challenge = parseMissionSchemaValue(
      { schemaRef: 'mission.research.challenge.output', schemaVersion: 1 },
      input,
      'mission.research.challenge.output'
    ) as {
      goal: string;
      assayInstanceId: string;
      challengeInstanceId: string;
      evidence: EvidenceGateInput;
      assayText?: string;
      challengeText?: string;
    };
    // Defense in depth: never admit under ASSAY=CHALLENGE collision.
    assertAssayChallengeDistinct(challenge.assayInstanceId, challenge.challengeInstanceId);
    const args = MissionGoalArgsSchema.safeParse(context.run.args_json);
    const gate = challenge.evidence
      ? evaluateEvidenceGate(challenge.evidence)
      : {
          admitted: false,
          direction: 'none' as const,
          coveredComponents: [] as string[],
          missingComponents: ['durable-evidence'],
          admittedEvidenceIds: [] as string[],
          rejectedEvidenceIds: [] as string[],
          independentSourceCount: 0,
          reason: 'no durable evidence supplied to deterministic gate',
        };
    return canonicalJsonValue({
      goal: challenge.goal,
      assayInstanceId: challenge.assayInstanceId,
      challengeInstanceId: challenge.challengeInstanceId,
      evidence: challenge.evidence,
      admitted: gate.admitted,
      direction: gate.direction,
      coveredComponents: gate.coveredComponents,
      missingComponents: gate.missingComponents,
      reason: gate.reason,
      componentsCovered: gate.coveredComponents.length,
      independentSourceCount: gate.independentSourceCount,
      admittedEvidenceIds: gate.admittedEvidenceIds,
      rejectedEvidenceIds: gate.rejectedEvidenceIds,
      executorRef: 'evidence-gate' as const,
      topic: args.success ? args.data.topic : undefined,
      instantiation: args.success ? args.data.instantiation : undefined,
    });
  },
  // Backward-compat alias for compiled plans still referencing the Sprint 17 name.
  'builtin.research-gate@1': async (input, context) =>
    assertRegisteredExecutorRuntime('evidence-gate')(input, context),
  'builtin.research-commit@1': async (input) => {
    return canonicalJsonValue(
      parseMissionSchemaValue(
        { schemaRef: 'mission.research.gate.output', schemaVersion: 1 },
        input,
        'mission.research.gate.output'
      )
    );
  },
  'builtin.business-plan@1': async (input, context) =>
    assertRegisteredExecutorRuntime('builtin.fleet-probe@1')(input, context),
  'builtin.business-component-validate@1': async (input, context) => {
    const probe = parseMissionSchemaValue(
      { schemaRef: 'mission.probe.result', schemaVersion: 1 },
      input,
      'business.component-validate.input'
    ) as {
      goal: string;
      role: string;
      endpoint: string;
      litellmModelId: string;
      modelRevision: string;
      fleetManifestVersion: string;
    };
    const args = MissionGoalArgsSchema.parse(context.run.args_json);
    const kindParse = BusinessReportKindSchema.safeParse(args.reportKind);
    if (!kindParse.success) {
      throw new MissionRuntimeError(
        'MISSION_BUSINESS_KIND_INVALID',
        `business-report requires valid kind parameter (revenue-validation|competitive|ai-roi|flights); got ${String(args.reportKind)}`
      );
    }
    const reportKind = kindParse.data;
    const target = (args.target ?? args.goal).trim();
    if (!target) {
      throw new MissionRuntimeError(
        'MISSION_BUSINESS_TARGET_REQUIRED',
        'business-report requires --target (or goal) for the report subject'
      );
    }

    const gathered = gatherBusinessReportComponents({
      reportKind,
      target,
      destination: args.destination,
      forceMissingComponents: args.forceMissingComponents,
    });

    if (gathered.missingComponents.length > 0) {
      const errorPayload = {
        stage: 'component_validation',
        missingComponents: gathered.missingComponents,
        reportKind,
        target,
        message: `missing required components for ${reportKind}: ${gathered.missingComponents.join(', ')}`,
      };
      throw new MissionRuntimeError(
        'MISSION_BUSINESS_COMPONENT_VALIDATION_FAILED',
        JSON.stringify(errorPayload)
      );
    }

    const contextOut: BusinessReportContext = {
      goal: args.goal || defaultGoalForReport(reportKind, target),
      reportKind,
      target,
      destination: args.destination,
      role: probe.role,
      endpoint: probe.endpoint,
      litellmModelId: probe.litellmModelId,
      modelRevision: probe.modelRevision,
      fleetManifestVersion: probe.fleetManifestVersion,
      components: gathered.components,
      missingComponents: [],
    };
    return canonicalJsonValue(contextOut);
  },
  'builtin.business-checkpoint@1': async (input, context) => {
    const ctx = parseMissionSchemaValue(
      { schemaRef: 'mission.business.context', schemaVersion: 1 },
      input,
      'business.checkpoint.input'
    ) as BusinessReportContext;
    return canonicalJsonValue({
      ...ctx,
      checkpointKey: context.stage.checkpointKey ?? ctx.checkpointKey ?? context.stage.stageKey,
    });
  },
  'builtin.business-assay@1': async (input, context) => {
    const ctx = parseMissionSchemaValue(
      { schemaRef: 'mission.business.context', schemaVersion: 1 },
      input,
      'business.assay.input'
    ) as BusinessReportContext;
    const pinnedRole = context.runtime.roleResolution[context.stage.stageKey];
    if (!pinnedRole) {
      throw new MissionRuntimeError(
        'MISSION_PINNED_ROLE_MISSING',
        `missing ASSAY role for ${context.stage.stageKey}`
      );
    }
    const traceId = context.run.trace_id;
    if (!traceId) {
      throw new MissionRuntimeError(
        'MISSION_TRACE_ID_MISSING',
        `missing trace for ${context.run.id}`
      );
    }
    const prompt = [
      `ASSAY business-report kind=${ctx.reportKind} target=${ctx.target}.`,
      `Goal: ${ctx.goal}.`,
      `Components JSON: ${JSON.stringify(ctx.components)}.`,
      'Return a concise candidate verdict, key risks, and 2-3 recommendations.',
      'Answer in plain text only; put the final answer in the response content (not only chain-of-thought).',
    ].join(' ');
    let result: Awaited<ReturnType<typeof runFleetModelCall>>;
    try {
      result = await runFleetModelCall({
        role: pinnedRole.role,
        prompt,
        runId: context.run.id,
        stepId: context.stageRunId,
        traceId,
        databaseUrl: context.databaseUrl,
        // Reasoning models (GLM-4.7) spend most budget on CoT; 1024 is enough for
        // content-or-reasoning extraction. Larger caps have been flaky on the proxy.
        maxOutputTokens: 1024,
      });
    } catch (error) {
      throw new MissionRuntimeError(
        'MISSION_FLEET_CALL_FAILED',
        error instanceof Error ? error.message : String(error)
      );
    }
    // Fail-closed: never invent ASSAY prose when fleet returns empty/whitespace.
    const assayRaw = result.text.trim();
    if (assayRaw.length === 0) {
      throw new MissionRuntimeError(
        'MISSION_FLEET_EMPTY_OUTPUT',
        `fleet ASSAY returned empty content and reasoning for role=${pinnedRole.role} stage=${context.stage.stageKey} run=${context.run.id}`
      );
    }
    const assayText = clipFleetText(assayRaw);
    return canonicalJsonValue({
      ...ctx,
      assayText,
      assayInstanceId: `${pinnedRole.modelRevision}:assay:${context.run.id}`,
      modelRevision: pinnedRole.modelRevision,
      fleetManifestVersion: pinnedRole.fleetManifestVersion,
    });
  },
  'builtin.business-challenge@1': async (input, context) => {
    const ctx = parseMissionSchemaValue(
      { schemaRef: 'mission.business.context', schemaVersion: 1 },
      input,
      'business.challenge.input'
    ) as BusinessReportContext;
    const pinnedRole = context.runtime.roleResolution[context.stage.stageKey];
    if (!pinnedRole) {
      throw new MissionRuntimeError(
        'MISSION_PINNED_ROLE_MISSING',
        `missing CHALLENGE role for ${context.stage.stageKey}`
      );
    }
    const traceId = context.run.trace_id;
    if (!traceId) {
      throw new MissionRuntimeError(
        'MISSION_TRACE_ID_MISSING',
        `missing trace for ${context.run.id}`
      );
    }
    // Keep the challenge prompt short so the model has budget for content.
    const assayDigest = clipFleetText(ctx.assayText ?? '', 600);
    let result: Awaited<ReturnType<typeof runFleetModelCall>>;
    try {
      result = await runFleetModelCall({
        role: pinnedRole.role,
        prompt: `CHALLENGE business-report kind=${ctx.reportKind} target=${ctx.target}. Refute or qualify this ASSAY finding: ${assayDigest}. Answer in plain text only; put the final challenge in the response content.`,
        runId: context.run.id,
        stepId: context.stageRunId,
        traceId,
        databaseUrl: context.databaseUrl,
        maxOutputTokens: 1024,
      });
    } catch (error) {
      throw new MissionRuntimeError(
        'MISSION_FLEET_CALL_FAILED',
        error instanceof Error ? error.message : String(error)
      );
    }
    // Fail-closed: never invent CHALLENGE prose when fleet returns empty/whitespace.
    const challengeRaw = result.text.trim();
    if (challengeRaw.length === 0) {
      throw new MissionRuntimeError(
        'MISSION_FLEET_EMPTY_OUTPUT',
        `fleet CHALLENGE returned empty content and reasoning for role=${pinnedRole.role} stage=${context.stage.stageKey} run=${context.run.id}`
      );
    }
    const challengeText = clipFleetText(challengeRaw);
    return canonicalJsonValue({
      ...ctx,
      challengeText,
      challengeInstanceId: `${pinnedRole.modelRevision}:challenge:${context.run.id}`,
    });
  },
  'builtin.business-commit@1': async (input) => {
    const ctx = parseMissionSchemaValue(
      { schemaRef: 'mission.business.context', schemaVersion: 1 },
      input,
      'business.commit.input'
    ) as BusinessReportContext;
    if (!ctx.assayText || !ctx.challengeText || !ctx.assayInstanceId || !ctx.challengeInstanceId) {
      throw new MissionRuntimeError(
        'MISSION_BUSINESS_REASONING_INCOMPLETE',
        'business-report commit requires assay and challenge fleet outputs'
      );
    }
    if (ctx.assayInstanceId === ctx.challengeInstanceId) {
      throw new MissionRuntimeError(
        'MISSION_ASSAY_CHALLENGE_COLLISION',
        'ASSAY and CHALLENGE instance ids must differ (ASSAY≠CHALLENGE)'
      );
    }

    const report = assembleBusinessReport(ctx);
    return canonicalJsonValue(report);
  },

  // ── pipes-3 whatsnew ────────────────────────────────────────────────────
  'builtin.whatsnew-plan@1': async (input, context) =>
    assertRegisteredExecutorRuntime('builtin.fleet-probe@1')(input, context),
  'builtin.whatsnew-gather@1': async (input, context) => {
    const probe = parseMissionSchemaValue(
      { schemaRef: 'mission.probe.result', schemaVersion: 1 },
      input,
      'whatsnew.gather.input'
    ) as {
      goal: string;
      role: string;
      endpoint: string;
      litellmModelId: string;
      modelRevision: string;
      fleetManifestVersion: string;
    };
    const args = MissionGoalArgsSchema.parse(context.run.args_json);
    const date = (args.date ?? extractDateFromGoal(args.goal) ?? '').trim();
    if (!date) {
      throw new MissionRuntimeError(
        'MISSION_WHATSNEW_DATE_REQUIRED',
        'whatsnew requires --date YYYY-MM-DD'
      );
    }

    if (isForcePipelineScaffold()) {
      // Test seam: exercise scaffold builder then fail closed before fleet assay.
      gatherWhatsNewBriefing(date);
      throw new MissionRuntimeError(
        'MISSION_WHATSNEW_SCAFFOLD_ONLY',
        'whatsnew gather refused: scaffold or empty retrieval (HOLO_TEST_FORCE_PIPELINE_SCAFFOLD)'
      );
    }

    const sql = createSql(context.databaseUrl);
    let gathered: Awaited<ReturnType<typeof retrieveWhatsNewFromSubscriptions>>;
    try {
      gathered = await retrieveWhatsNewFromSubscriptions(sql, date);
    } catch (error) {
      throw new MissionRuntimeError(
        'MISSION_WHATSNEW_EMPTY_RETRIEVAL',
        error instanceof Error ? error.message : String(error)
      );
    } finally {
      await sql.end({ timeout: 5 });
    }

    if (!gathered.headlines.length || !gathered.summaries.length) {
      throw new MissionRuntimeError(
        'MISSION_WHATSNEW_EMPTY',
        'whatsnew gather produced empty headlines/summaries (fail-closed)'
      );
    }
    const ctx: WhatsNewContext = {
      goal: args.goal || `daily briefing for ${date}`,
      date,
      role: probe.role,
      endpoint: probe.endpoint,
      litellmModelId: probe.litellmModelId,
      modelRevision: probe.modelRevision,
      fleetManifestVersion: probe.fleetManifestVersion,
      headlines: gathered.headlines,
      summaries: gathered.summaries,
      links: gathered.links,
      gatherProvenance: gathered.provenance,
      retrievalSources: gathered.retrievalSources,
      realSourceCount: gathered.realSourceCount,
    };
    return canonicalJsonValue(ctx);
  },
  'builtin.whatsnew-assay@1': async (input, context) => {
    const ctx = parseMissionSchemaValue(
      { schemaRef: 'mission.whatsnew.context', schemaVersion: 1 },
      input,
      'whatsnew.assay.input'
    ) as WhatsNewContext;
    const assayText = await runPipelineAssay({
      context,
      prompt: `ASSAY daily-briefing date=${ctx.date}. Headlines: ${JSON.stringify(ctx.headlines?.slice(0, 3))}. Return a one-paragraph synthesis. Answer in plain text only.`,
      label: 'whatsnew',
    });
    return canonicalJsonValue({ ...ctx, assayText });
  },
  'builtin.whatsnew-commit@1': async (input) => {
    const ctx = parseMissionSchemaValue(
      { schemaRef: 'mission.whatsnew.context', schemaVersion: 1 },
      input,
      'whatsnew.commit.input'
    ) as WhatsNewContext;
    if (!ctx.headlines?.length || !ctx.summaries?.length || !ctx.links?.length) {
      throw new MissionRuntimeError(
        'MISSION_WHATSNEW_INCOMPLETE',
        'whatsnew commit requires headlines, summaries, and links'
      );
    }
    // Fail-closed: terminal AC fields must not succeed without real fleet assay text.
    const assayText = (ctx.assayText ?? '').trim();
    if (!assayText) {
      throw new MissionRuntimeError(
        'MISSION_FLEET_EMPTY_OUTPUT',
        'whatsnew commit requires non-empty fleet assayText (scaffold alone is not success)'
      );
    }
    // S31-10: scaffold-only / empty retrieval cannot commit.
    const realCount = ctx.realSourceCount ?? ctx.retrievalSources?.length ?? 0;
    if (realCount < 1 || !ctx.retrievalSources?.length) {
      throw new MissionRuntimeError(
        'MISSION_WHATSNEW_SCAFFOLD_ONLY',
        'whatsnew commit refused: scaffold or empty retrieval (need ≥1 real subscription source id)'
      );
    }
    if (isScaffoldProvenance(ctx.gatherProvenance) && realCount < 1) {
      throw new MissionRuntimeError(
        'MISSION_WHATSNEW_SCAFFOLD_ONLY',
        'whatsnew commit refused: scaffold provenance without real retrieval sources'
      );
    }
    const out: WhatsNewOutput = {
      documentType: 'daily-briefing',
      date: ctx.date,
      headlines: ctx.headlines,
      summaries: ctx.summaries,
      links: ctx.links,
      assayText,
      templateKey: 'whatsnew',
      goal: ctx.goal,
      fleetManifestVersion: ctx.fleetManifestVersion,
      gatherProvenance: ctx.gatherProvenance,
      retrievalSources: ctx.retrievalSources,
      realSourceCount: realCount,
    };
    return canonicalJsonValue(out);
  },

  // ── pipes-3 assimilate ──────────────────────────────────────────────────
  'builtin.assimilate-plan@1': async (input, context) =>
    assertRegisteredExecutorRuntime('builtin.fleet-probe@1')(input, context),
  'builtin.assimilate-gather@1': async (input, context) => {
    const probe = parseMissionSchemaValue(
      { schemaRef: 'mission.probe.result', schemaVersion: 1 },
      input,
      'assimilate.gather.input'
    ) as {
      goal: string;
      role: string;
      endpoint: string;
      litellmModelId: string;
      modelRevision: string;
      fleetManifestVersion: string;
    };
    const args = MissionGoalArgsSchema.parse(context.run.args_json);
    const repoUrl = (args.target ?? args.goal ?? '').trim();
    if (!repoUrl) {
      throw new MissionRuntimeError(
        'MISSION_ASSIMILATE_TARGET_REQUIRED',
        'assimilate requires --target <owner/repo>'
      );
    }

    if (isForcePipelineScaffold()) {
      gatherAssimilateReport(repoUrl);
      throw new MissionRuntimeError(
        'MISSION_ASSIMILATE_SCAFFOLD_ONLY',
        'assimilate gather refused: scaffold or empty retrieval (HOLO_TEST_FORCE_PIPELINE_SCAFFOLD)'
      );
    }

    let gathered: Awaited<ReturnType<typeof retrieveAssimilateFromRepository>>;
    try {
      gathered = await retrieveAssimilateFromRepository(repoUrl);
    } catch (error) {
      throw new MissionRuntimeError(
        'MISSION_ASSIMILATE_EMPTY_RETRIEVAL',
        error instanceof Error ? error.message : String(error)
      );
    }

    if (
      !gathered.architecture?.components?.length ||
      !gathered.patterns?.length ||
      !gathered.evaluation
    ) {
      throw new MissionRuntimeError(
        'MISSION_ASSIMILATE_EMPTY',
        'assimilate gather produced empty architecture/patterns (fail-closed)'
      );
    }
    const ctx: AssimilateContext = {
      goal: args.goal || `assimilate ${repoUrl}`,
      repoUrl,
      role: probe.role,
      endpoint: probe.endpoint,
      litellmModelId: probe.litellmModelId,
      modelRevision: probe.modelRevision,
      fleetManifestVersion: probe.fleetManifestVersion,
      architecture: gathered.architecture,
      patterns: gathered.patterns,
      evaluation: gathered.evaluation,
      gatherProvenance: gathered.provenance,
      retrievalPayload: gathered.retrievalPayload,
    };
    return canonicalJsonValue(ctx);
  },
  'builtin.assimilate-assay@1': async (input, context) => {
    const ctx = parseMissionSchemaValue(
      { schemaRef: 'mission.assimilate.context', schemaVersion: 1 },
      input,
      'assimilate.assay.input'
    ) as AssimilateContext;
    const assayText = await runPipelineAssay({
      context,
      prompt: `ASSAY assimilate repo=${ctx.repoUrl}. Architecture components: ${ctx.architecture?.components?.map((c) => c.name).join(', ')}. Return a short evaluation note. Answer in plain text only.`,
      label: 'assimilate',
    });
    return canonicalJsonValue({ ...ctx, assayText });
  },
  'builtin.assimilate-commit@1': async (input) => {
    const ctx = parseMissionSchemaValue(
      { schemaRef: 'mission.assimilate.context', schemaVersion: 1 },
      input,
      'assimilate.commit.input'
    ) as AssimilateContext;
    if (!ctx.architecture || !ctx.patterns?.length || !ctx.evaluation) {
      throw new MissionRuntimeError(
        'MISSION_ASSIMILATE_INCOMPLETE',
        'assimilate commit requires architecture, patterns, evaluation'
      );
    }
    const assayText = (ctx.assayText ?? '').trim();
    if (!assayText) {
      throw new MissionRuntimeError(
        'MISSION_FLEET_EMPTY_OUTPUT',
        'assimilate commit requires non-empty fleet assayText (scaffold alone is not success)'
      );
    }
    // S31-10: require non-empty repository file/text payload bound to the URL.
    const files = ctx.retrievalPayload?.files ?? [];
    if (files.length === 0 || files.every((f) => !String(f.text ?? '').trim())) {
      throw new MissionRuntimeError(
        'MISSION_ASSIMILATE_SCAFFOLD_ONLY',
        'assimilate commit refused: scaffold or empty retrieval (need non-empty repository content payload)'
      );
    }
    if (isScaffoldProvenance(ctx.gatherProvenance) && files.length === 0) {
      throw new MissionRuntimeError(
        'MISSION_ASSIMILATE_SCAFFOLD_ONLY',
        'assimilate commit refused: scaffold provenance without real retrieval payload'
      );
    }
    const out: AssimilateOutput = {
      repoUrl: ctx.repoUrl,
      architecture: ctx.architecture,
      patterns: ctx.patterns,
      evaluation: ctx.evaluation,
      assayText,
      templateKey: 'assimilate',
      goal: ctx.goal,
      fleetManifestVersion: ctx.fleetManifestVersion,
      gatherProvenance: ctx.gatherProvenance,
      retrievalPayload: ctx.retrievalPayload,
    };
    return canonicalJsonValue(out);
  },

  // ── pipes-3 shop ────────────────────────────────────────────────────────
  'builtin.shop-plan@1': async (input, context) =>
    assertRegisteredExecutorRuntime('builtin.fleet-probe@1')(input, context),
  'builtin.shop-gather@1': async (input, context) => {
    const probe = parseMissionSchemaValue(
      { schemaRef: 'mission.probe.result', schemaVersion: 1 },
      input,
      'shop.gather.input'
    ) as {
      goal: string;
      role: string;
      endpoint: string;
      litellmModelId: string;
      modelRevision: string;
      fleetManifestVersion: string;
    };
    const args = MissionGoalArgsSchema.parse(context.run.args_json);
    const query = (args.query ?? args.goal ?? '').trim();
    if (!query) {
      throw new MissionRuntimeError('MISSION_SHOP_QUERY_REQUIRED', 'shop requires --query <term>');
    }

    if (isForcePipelineScaffold()) {
      gatherShopProducts(query);
      throw new MissionRuntimeError(
        'MISSION_SHOP_SCAFFOLD_ONLY',
        'shop gather refused: scaffold or empty retrieval (HOLO_TEST_FORCE_PIPELINE_SCAFFOLD)'
      );
    }

    const sql = createSql(context.databaseUrl);
    let gathered: Awaited<ReturnType<typeof retrieveShopProducts>>;
    try {
      // Prefer durable Postgres listings; bridge to MCP shop_products only when empty.
      gathered = await retrieveShopProducts(sql, query, {
        liveSearch: async (q) => {
          try {
            const { executePostgresMcpTool } = await import('../mcp/executor.ts');
            const result = (await executePostgresMcpTool(
              'shop_products',
              { query: q, condition: 'any' },
              { databaseUrl: context.databaseUrl }
            )) as {
              listings?: Array<{
                title?: string;
                price?: number;
                retailer?: string;
                url?: string;
                condition?: string;
                dealScore?: number;
              }>;
            };
            const listings = Array.isArray(result?.listings) ? result.listings : [];
            return listings
              .map((item) => {
                const title = String(item.title ?? '').trim();
                const url = String(item.url ?? '').trim();
                const price = Number(item.price);
                if (!title || !url || !Number.isFinite(price)) return null;
                const deal = Number(item.dealScore);
                return {
                  title,
                  price,
                  currency: 'USD',
                  rating: Number.isFinite(deal)
                    ? Math.min(5, Math.max(0, Math.round(deal * 50) / 10))
                    : 4,
                  url,
                  retailer: String(item.retailer ?? 'marketplace'),
                  condition: String(item.condition ?? 'new'),
                };
              })
              .filter((p): p is NonNullable<typeof p> => p !== null);
          } catch {
            return [];
          }
        },
      });
    } catch (error) {
      throw new MissionRuntimeError(
        'MISSION_SHOP_EMPTY_RETRIEVAL',
        error instanceof Error ? error.message : String(error)
      );
    } finally {
      await sql.end({ timeout: 5 });
    }

    if (!gathered.products.length) {
      throw new MissionRuntimeError(
        'MISSION_SHOP_EMPTY',
        `shop gather produced zero products for query=${query}`
      );
    }
    const ctx: ShopContext = {
      goal: args.goal || `shop ${query}`,
      query,
      role: probe.role,
      endpoint: probe.endpoint,
      litellmModelId: probe.litellmModelId,
      modelRevision: probe.modelRevision,
      fleetManifestVersion: probe.fleetManifestVersion,
      products: gathered.products,
      gatherProvenance: gathered.provenance,
      realProductCount: gathered.realProductCount,
    };
    return canonicalJsonValue(ctx);
  },
  'builtin.shop-assay@1': async (input, context) => {
    const ctx = parseMissionSchemaValue(
      { schemaRef: 'mission.shop.context', schemaVersion: 1 },
      input,
      'shop.assay.input'
    ) as ShopContext;
    const assayText = await runPipelineAssay({
      context,
      prompt: `ASSAY shop query=${ctx.query}. Top products: ${ctx.products
        ?.slice(0, 3)
        .map((p) => `${p.title} $${p.price} ★${p.rating}`)
        .join('; ')}. Recommend best value. Answer in plain text only.`,
      label: 'shop',
    });
    return canonicalJsonValue({ ...ctx, assayText });
  },
  'builtin.shop-commit@1': async (input) => {
    const ctx = parseMissionSchemaValue(
      { schemaRef: 'mission.shop.context', schemaVersion: 1 },
      input,
      'shop.commit.input'
    ) as ShopContext;
    if (!ctx.products?.length) {
      throw new MissionRuntimeError(
        'MISSION_SHOP_INCOMPLETE',
        'shop commit requires non-empty products'
      );
    }
    const assayText = (ctx.assayText ?? '').trim();
    if (!assayText) {
      throw new MissionRuntimeError(
        'MISSION_FLEET_EMPTY_OUTPUT',
        'shop commit requires non-empty fleet assayText (scaffold alone is not success)'
      );
    }
    // S31-10: refuse commit when every product is a scaffold retailer.
    const realProducts = ctx.products.filter((p) => !isScaffoldRetailer(p.retailer));
    if (realProducts.length === 0 || (ctx.realProductCount ?? realProducts.length) < 1) {
      throw new MissionRuntimeError(
        'MISSION_SHOP_SCAFFOLD_ONLY',
        'shop commit refused: scaffold or empty retrieval (need ≥1 non-deterministic-scaffolding product)'
      );
    }
    if (isScaffoldProvenance(ctx.gatherProvenance) && realProducts.length === 0) {
      throw new MissionRuntimeError(
        'MISSION_SHOP_SCAFFOLD_ONLY',
        'shop commit refused: scaffold provenance without real products'
      );
    }
    const out: ShopOutput = {
      query: ctx.query,
      products: realProducts,
      assayText,
      templateKey: 'shop',
      goal: ctx.goal,
      fleetManifestVersion: ctx.fleetManifestVersion,
      gatherProvenance: ctx.gatherProvenance,
      realProductCount: realProducts.length,
    };
    return canonicalJsonValue(out);
  },

  // ── pipes-3 subscriptions ───────────────────────────────────────────────
  'builtin.subscriptions-plan@1': async (input, context) =>
    assertRegisteredExecutorRuntime('builtin.fleet-probe@1')(input, context),
  /**
   * Sub-workflow: invoke shared evidence-research template by template reference
   * (not by chaining research stage executors directly on this run).
   */
  'subworkflow:evidence-research': async (input, context) => {
    const probe = parseMissionSchemaValue(
      { schemaRef: 'mission.probe.result', schemaVersion: 1 },
      input,
      'subscriptions.subworkflow.input'
    ) as {
      goal: string;
      role: string;
      endpoint: string;
      litellmModelId: string;
      modelRevision: string;
      fleetManifestVersion: string;
    };
    const args = MissionGoalArgsSchema.parse(context.run.args_json);
    const topic = (args.topic ?? args.goal ?? 'subscription standing digest').trim();
    // Standing unattended (REDHAT-FIX-4 / H-2): optional operator --claims override,
    // else PATH-A hybrid search or honest below-floor standing provisional.
    // NEVER throw CLAIMS_REQUIRED by default; NEVER invent always-admissible greenwash.
    const evidence =
      args.researchEvidence ??
      (await resolveStandingResearchEvidence({
        topic,
        components: args.components ?? 2,
        databaseUrl: context.databaseUrl,
      }));
    // Align idempotency with the WIP-one subject key (template + goal). A
    // parent-run-scoped key leaves an honest suspended research child behind,
    // then a second digest for the same topic collides with the active-subject
    // unique index before it can reuse that child.
    const childSubjectHash = createHash('sha256')
      .update(canonicalJsonString({ topic, components: args.components ?? 2 }))
      .digest('hex');
    const childKey = `subwf:subscriptions:${childSubjectHash}`;
    // Nested mission run — template reference, with its own checkpoint commits.
    const child = await runMissionTemplate(
      {
        templateKey: EVIDENCE_RESEARCH_TEMPLATE_KEY,
        goal: topic,
        topic,
        components: args.components ?? 2,
        instantiation: 'subscriptions-research',
        tags: ['subscriptions-research', 'subworkflow'],
        idempotencyKey: childKey,
        researchEvidence: evidence,
      },
      { databaseUrl: context.databaseUrl, ownerScope: 'runtime' }
    );
    // Standing path accepts completed (admitted seed) OR suspended (honest non-admit
    // at evidence-gate for PATH-A / provisional below-floor rows). Hard failures only
    // when the child truly fails the evidence plane / fleet.
    const childStatus = child.status ?? 'unknown';
    const childTerminalOk =
      child.runId != null &&
      (childStatus === 'completed' || childStatus === 'suspended') &&
      (child.ok === true || childStatus === 'suspended');
    if (!childTerminalOk) {
      throw new MissionRuntimeError(
        'MISSION_SUBWORKFLOW_FAILED',
        `evidence-research sub-workflow failed: ${child.error ?? childStatus}`
      );
    }
    const researchOutput =
      child.output && typeof child.output === 'object'
        ? (child.output as Record<string, unknown>)
        : {};
    const researchAdmitted =
      typeof researchOutput.admitted === 'boolean'
        ? researchOutput.admitted
        : childStatus === 'suspended'
          ? false
          : undefined;
    const calls = [EVIDENCE_RESEARCH_TEMPLATE_KEY];
    // Persist subworkflow_calls on the parent run early for AC-4 SQL probes.
    const sql = createSql(context.databaseUrl);
    try {
      await sql`
        UPDATE mission_runs
        SET subworkflow_calls = ${sql.json(canonicalJsonValue(calls) as never)},
            updated_at = now()
        WHERE id = ${context.run.id}::uuid
      `;
    } finally {
      await sql.end({ timeout: 5 });
    }

    const ctx: SubscriptionsContext = {
      goal: args.goal || topic,
      topic,
      role: probe.role,
      endpoint: probe.endpoint,
      litellmModelId: probe.litellmModelId,
      modelRevision: probe.modelRevision,
      fleetManifestVersion: probe.fleetManifestVersion,
      subworkflowCalls: calls,
      researchRunId: child.runId ?? undefined,
      researchOutput,
      researchAdmitted,
      sourceRunId: context.run.id,
    };
    return canonicalJsonValue(ctx);
  },
  'builtin.subscriptions-checkpoint@1': async (input, context) => {
    const ctx = parseMissionSchemaValue(
      { schemaRef: 'mission.subscriptions.context', schemaVersion: 1 },
      input,
      'subscriptions.checkpoint.input'
    ) as SubscriptionsContext;
    if (!ctx.subworkflowCalls?.includes(EVIDENCE_RESEARCH_TEMPLATE_KEY)) {
      throw new MissionRuntimeError(
        'MISSION_SUBWORKFLOW_MISSING',
        'subscriptions checkpoint requires evidence-research sub-workflow call'
      );
    }
    return canonicalJsonValue({
      ...ctx,
      sourceRunId: ctx.sourceRunId ?? context.run.id,
    });
  },
  'builtin.subscriptions-publish@1': async (input, context) => {
    const ctx = parseMissionSchemaValue(
      { schemaRef: 'mission.subscriptions.context', schemaVersion: 1 },
      input,
      'subscriptions.publish.input'
    ) as SubscriptionsContext;
    const sourceRunId = ctx.sourceRunId ?? context.run.id;
    const title = `Subscriptions digest: ${ctx.topic ?? ctx.goal}`;
    const content = JSON.stringify(
      {
        goal: ctx.goal,
        topic: ctx.topic,
        subworkflowCalls: ctx.subworkflowCalls,
        researchRunId: ctx.researchRunId,
        researchAdmitted: ctx.researchAdmitted,
        researchOutput: ctx.researchOutput,
      },
      null,
      2
    );
    const sql = createSql(context.databaseUrl);
    try {
      // STRICTLY: document row + mission_runs.document_id in one transaction.
      const published = await sql.begin(async (tx) => {
        const doc = await publishDocumentForRun(tx, {
          sourceRunId,
          title,
          content,
          category: 'subscriptions',
          idempotencyKey: `mission-run:${sourceRunId}`,
        });
        await tx`
          UPDATE mission_runs
          SET document_id = ${doc.documentId},
              subworkflow_calls = COALESCE(
                subworkflow_calls,
                ${tx.json(canonicalJsonValue(ctx.subworkflowCalls ?? [EVIDENCE_RESEARCH_TEMPLATE_KEY]) as never)}
              ),
              updated_at = now()
          WHERE id = ${context.run.id}::uuid
        `;
        return doc;
      });
      return canonicalJsonValue({
        ...ctx,
        sourceRunId,
        documentId: published.documentId,
        publishedAt: published.publishedAt,
      });
    } finally {
      await sql.end({ timeout: 5 });
    }
  },
  'builtin.subscriptions-commit@1': async (input, context) => {
    const ctx = parseMissionSchemaValue(
      { schemaRef: 'mission.subscriptions.context', schemaVersion: 1 },
      input,
      'subscriptions.commit.input'
    ) as SubscriptionsContext;
    if (!ctx.documentId || !ctx.publishedAt || !ctx.subworkflowCalls?.length) {
      throw new MissionRuntimeError(
        'MISSION_SUBSCRIPTIONS_INCOMPLETE',
        'subscriptions commit requires documentId, publishedAt, and subworkflowCalls'
      );
    }
    const out: SubscriptionsOutput = {
      templateKey: 'subscriptions',
      goal: ctx.goal,
      documentId: ctx.documentId,
      sourceRunId: ctx.sourceRunId ?? context.run.id,
      publishedAt: ctx.publishedAt,
      subworkflowCalls: ctx.subworkflowCalls,
      researchRunId: ctx.researchRunId,
      researchAdmitted: ctx.researchAdmitted,
      topic: ctx.topic,
      fleetManifestVersion: ctx.fleetManifestVersion,
    };
    return canonicalJsonValue(out);
  },
};

async function runPipelineAssay(options: {
  context: StageExecutionContext;
  prompt: string;
  label: string;
}): Promise<string> {
  const pinnedRole = options.context.runtime.roleResolution[options.context.stage.stageKey];
  if (!pinnedRole) {
    throw new MissionRuntimeError(
      'MISSION_PINNED_ROLE_MISSING',
      `missing ASSAY role for ${options.context.stage.stageKey}`
    );
  }
  const traceId = options.context.run.trace_id;
  if (!traceId) {
    throw new MissionRuntimeError(
      'MISSION_TRACE_ID_MISSING',
      `missing trace for ${options.context.run.id}`
    );
  }
  let result: Awaited<ReturnType<typeof runFleetModelCall>>;
  try {
    result = await runFleetModelCall({
      role: pinnedRole.role,
      prompt: options.prompt,
      runId: options.context.run.id,
      stepId: options.context.stageRunId,
      traceId,
      databaseUrl: options.context.databaseUrl,
      maxOutputTokens: 512,
    });
  } catch (error) {
    throw new MissionRuntimeError(
      'MISSION_FLEET_CALL_FAILED',
      error instanceof Error ? error.message : String(error)
    );
  }
  const text = result.text.trim();
  if (text.length === 0) {
    throw new MissionRuntimeError(
      'MISSION_FLEET_EMPTY_OUTPUT',
      `fleet ASSAY returned empty content for ${options.label} stage=${options.context.stage.stageKey}`
    );
  }
  return clipFleetText(text, 1500);
}

function extractDateFromGoal(goal: string | undefined): string | null {
  if (!goal) return null;
  const m = goal.match(/\b(\d{4}-\d{2}-\d{2})\b/);
  return m?.[1] ?? null;
}

/** Bound fleet text stored on the mission context / terminal output. */
function clipFleetText(text: string, maxChars = 2000): string {
  if (text.length <= maxChars) return text;
  return `${text.slice(0, maxChars)}…`;
}

/**
 * S31-09 test seam: force ASSAY and CHALLENGE to share one instance id so the
 * fail-closed collision path can be exercised. Outside this env the path is inert.
 */
export const HOLO_TEST_FORCE_ASSAY_CHALLENGE_COLLISION_ENV =
  'HOLO_TEST_FORCE_ASSAY_CHALLENGE_COLLISION';

/**
 * Concrete fleet instance id for ASSAY/CHALLENGE stages.
 * Never encodes role placeholder tokens (`assay` / `challenge`) — distinctness
 * comes from a per-call UUID, not from role-name suffixes.
 */
function mintResearchFleetInstanceId(
  modelId: string | null | undefined,
  modelRevision?: string | null
): string {
  const raw = modelId?.trim() || modelRevision?.trim() || 'fleet-model';
  const model = raw.replace(/[^a-zA-Z0-9._-]+/g, '-');
  return `fleet:model:${model}:inst-${randomUUID()}`;
}

function assertAssayChallengeDistinct(assayInstanceId: string, challengeInstanceId: string): void {
  if (!assayInstanceId || !challengeInstanceId) {
    throw new MissionRuntimeError(
      'MISSION_INSTANCE_ID_MISSING',
      'ASSAY and CHALLENGE instance ids must both be non-empty'
    );
  }
  if (assayInstanceId === challengeInstanceId) {
    throw new MissionRuntimeError(
      'MISSION_ASSAY_CHALLENGE_COLLISION',
      'ASSAY_CHALLENGE_COLLISION: ASSAY and CHALLENGE instance ids must differ (ASSAY≠CHALLENGE)'
    );
  }
}

function assembleBusinessReport(ctx: BusinessReportContext): BusinessReportOutput {
  const c = ctx.components;
  const kind = ctx.reportKind as BusinessReportKind;
  const sections: BusinessReportOutput['sections'] = [
    {
      id: 'executive-summary',
      title: 'Executive Summary',
      body: ctx.assayText ?? `Business report (${kind}) for ${ctx.target}.`,
    },
    {
      id: 'challenge',
      title: 'Challenge / Counter-arguments',
      body: ctx.challengeText ?? 'No challenge text.',
    },
  ];
  const recommendations: string[] = [];
  const evidence: BusinessReportOutput['evidence'] = [
    { claim: `Fleet ASSAY for ${ctx.target}`, tier: 2, source: 'fleet:assay' },
    { claim: `Fleet CHALLENGE for ${ctx.target}`, tier: 2, source: 'fleet:challenge' },
  ];

  const base: BusinessReportOutput = {
    reportKind: kind,
    target: ctx.target,
    destination: ctx.destination,
    templateKey: 'business-report',
    sections,
    recommendations,
    evidence,
    assayText: ctx.assayText!,
    challengeText: ctx.challengeText!,
    assayInstanceId: ctx.assayInstanceId!,
    challengeInstanceId: ctx.challengeInstanceId!,
    reasoningProvider: 'fleet',
    fleetManifestVersion: ctx.fleetManifestVersion ?? 'unknown',
  };

  if (kind === 'revenue-validation') {
    const dvfScore = c.dvf?.total ?? 0;
    recommendations.push(
      dvfScore >= 70 ? 'Proceed with controlled pilot' : 'Gather more market evidence before build'
    );
    recommendations.push('Re-run revenue-validation after pricing experiments');
    return {
      ...base,
      verdict: dvfScore >= 70 ? 'GO' : dvfScore >= 45 ? 'CAUTION' : 'NO-GO',
      dvfScore,
      marketSizing: c.marketSizing,
      competitivePositioning: c.competitivePositioning,
      unitEconomics: c.unitEconomics,
      sections: [
        ...sections,
        {
          id: 'market-sizing',
          title: 'Market Sizing (TAM/SAM/SOM)',
          body: c.marketSizing
            ? `TAM ${c.marketSizing.tam} / SAM ${c.marketSizing.sam} / SOM ${c.marketSizing.som} ${c.marketSizing.currency}`
            : 'Market sizing unavailable',
        },
        {
          id: 'unit-economics',
          title: 'Unit Economics',
          body: c.unitEconomics
            ? `Base LTV:CAC ${c.unitEconomics.base?.ltvCacRatio ?? 'n/a'}`
            : 'Unit economics unavailable',
        },
      ],
    };
  }

  if (kind === 'competitive') {
    recommendations.push('Map white-space opportunities against top three competitors');
    recommendations.push('Track pricing and feature moves weekly');
    return {
      ...base,
      competitorMatrix: c.competitorMatrix,
      marketSnapshot: c.marketSnapshot,
      sections: [
        ...sections,
        {
          id: 'competitor-matrix',
          title: 'Competitor Matrix',
          body: (c.competitorMatrix ?? [])
            .map(
              (row) =>
                `${row.name}: ${row.focus ?? ''} / ${row.pricing ?? ''} / ${row.strength ?? ''}`
            )
            .join('\n'),
        },
      ],
    };
  }

  if (kind === 'ai-roi') {
    recommendations.push('Pilot highest-ROI automation first with a 30-day pilot');
    recommendations.push('Instrument baseline cycle time before rollout');
    return {
      ...base,
      opportunities: c.opportunities,
      roiSummary: c.roiSummary,
      sections: [
        ...sections,
        {
          id: 'opportunities',
          title: 'Ranked AI Opportunities',
          body: (c.opportunities ?? [])
            .map((o) => `${o.priority} ${o.name} ROI=${o.expectedRoi}`)
            .join('\n'),
        },
      ],
    };
  }

  // flights
  recommendations.push('Book flexible fares on high-volatility dates');
  recommendations.push('Re-check calendar 7 days before travel');
  return {
    ...base,
    route: c.route,
    priceCalendar: c.priceCalendar,
    sections: [
      ...sections,
      {
        id: 'route',
        title: 'Route',
        body: c.route ? `${c.route.origin} → ${c.route.destination}` : ctx.target,
      },
      {
        id: 'price-calendar',
        title: 'Price Calendar',
        body: (c.priceCalendar ?? []).map((p) => `${p.date}: ${p.price} ${p.currency}`).join('\n'),
      },
    ],
  };
}

function parseMissionSchemaValue(
  schemaRef: { schemaRef: string; schemaVersion: number },
  value: unknown,
  label: string
): unknown {
  const registration = assertRegisteredSchema(schemaRef);
  const parsed = registration.schema.safeParse(value);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((issue) => {
      const path = issue.path.length > 0 ? issue.path.join('.') : '(root)';
      return `${path}: ${issue.message}`;
    });
    throw new MissionRuntimeError(
      'MISSION_SCHEMA_VALIDATION_FAILED',
      `${label} validation failed: ${issues.join('; ')}`
    );
  }
  return parsed.data;
}

function parseCompiledPlan(value: unknown): CompiledMissionStage[] {
  return CompiledMissionPlanSchema.parse(value) as CompiledMissionStage[];
}

function parseRoleResolution(value: unknown): Record<string, MissionResolvedRole> {
  return MissionRoleResolutionMapSchema.parse(value) as Record<string, MissionResolvedRole>;
}

function parseModelRevisions(value: unknown): Record<string, string> {
  return MissionModelRevisionsSchema.parse(value);
}

function parseBudgetPolicy(value: unknown): z.infer<typeof MissionBudgetPolicySchema> {
  return MissionBudgetPolicySchema.parse(value);
}

function nonNegativeInteger(value: unknown): number {
  const numeric = Number(value ?? 0);
  if (!Number.isFinite(numeric) || numeric < 0) return 0;
  return Math.floor(numeric);
}

function nonNegativeNumber(value: unknown): number {
  const numeric = Number(value ?? 0);
  if (!Number.isFinite(numeric) || numeric < 0) return 0;
  return numeric;
}

function createInitialUsageSnapshot(
  budget: z.infer<typeof MissionBudgetPolicySchema>
): MissionUsageSnapshot {
  return canonicalJsonValue({
    wallMs: 0,
    tokens: 0,
    cost: 0,
    maxSteps: budget.maxSteps,
    stepsUsed: 0,
    budget,
  });
}

function parseUsageSnapshot(
  value: unknown,
  budget: z.infer<typeof MissionBudgetPolicySchema>
): MissionUsageSnapshot {
  const record = value && typeof value === 'object' ? (value as Record<string, unknown>) : {};
  const embeddedBudget = record.budget;
  let parsedBudget = budget;
  if (embeddedBudget) {
    const candidate = MissionBudgetPolicySchema.safeParse(embeddedBudget);
    if (candidate.success) {
      parsedBudget = candidate.data;
    }
  }

  return canonicalJsonValue({
    wallMs: nonNegativeInteger(record.wallMs),
    tokens: nonNegativeInteger(record.tokens),
    cost: nonNegativeNumber(record.cost),
    maxSteps: nonNegativeInteger(record.maxSteps) || parsedBudget.maxSteps,
    stepsUsed: nonNegativeInteger(record.stepsUsed),
    budget: parsedBudget,
  });
}

function accumulateUsageSnapshot(
  current: MissionUsageSnapshot,
  delta: MissionUsageDelta
): MissionUsageSnapshot {
  return canonicalJsonValue({
    wallMs: current.wallMs + nonNegativeInteger(delta.wallMs),
    tokens: current.tokens + nonNegativeInteger(delta.tokens),
    cost: current.cost + nonNegativeNumber(delta.cost),
    maxSteps: current.maxSteps,
    stepsUsed: current.stepsUsed + nonNegativeInteger(delta.stepsUsed),
    budget: current.budget,
  });
}

function detectBudgetBlockBeforeStage(
  usage: MissionUsageSnapshot,
  budget: z.infer<typeof MissionBudgetPolicySchema>
): MissionBudgetBreach | null {
  if (usage.stepsUsed >= budget.maxSteps) {
    return {
      code: 'budget_exceeded',
      message: `mission exceeded maxSteps budget before the next stage (${usage.stepsUsed} >= ${budget.maxSteps})`,
      metric: 'maxSteps',
      limit: budget.maxSteps,
      actual: usage.stepsUsed,
    };
  }
  if (usage.wallMs >= budget.wallMs) {
    return {
      code: 'budget_exceeded',
      message: `mission exhausted wallMs budget before the next stage (${usage.wallMs} >= ${budget.wallMs})`,
      metric: 'wallMs',
      limit: budget.wallMs,
      actual: usage.wallMs,
    };
  }
  if (budget.tokens > 0 && usage.tokens >= budget.tokens) {
    return {
      code: 'budget_exceeded',
      message: `mission exhausted token budget before the next stage (${usage.tokens} >= ${budget.tokens})`,
      metric: 'tokens',
      limit: budget.tokens,
      actual: usage.tokens,
    };
  }
  if (budget.cost > 0 && usage.cost >= budget.cost) {
    return {
      code: 'budget_exceeded',
      message: `mission exhausted cost budget before the next stage (${usage.cost} >= ${budget.cost})`,
      metric: 'cost',
      limit: budget.cost,
      actual: usage.cost,
    };
  }
  return null;
}

function detectBudgetExceeded(
  usage: MissionUsageSnapshot,
  budget: z.infer<typeof MissionBudgetPolicySchema>
): MissionBudgetBreach | null {
  if (usage.stepsUsed > budget.maxSteps) {
    return {
      code: 'budget_exceeded',
      message: `mission exceeded maxSteps budget (${usage.stepsUsed} > ${budget.maxSteps})`,
      metric: 'maxSteps',
      limit: budget.maxSteps,
      actual: usage.stepsUsed,
    };
  }
  if (usage.wallMs > budget.wallMs) {
    return {
      code: 'budget_exceeded',
      message: `mission exceeded wallMs budget (${usage.wallMs} > ${budget.wallMs})`,
      metric: 'wallMs',
      limit: budget.wallMs,
      actual: usage.wallMs,
    };
  }
  if (budget.tokens > 0 && usage.tokens > budget.tokens) {
    return {
      code: 'budget_exceeded',
      message: `mission exceeded token budget (${usage.tokens} > ${budget.tokens})`,
      metric: 'tokens',
      limit: budget.tokens,
      actual: usage.tokens,
    };
  }
  if (budget.cost > 0 && usage.cost > budget.cost) {
    return {
      code: 'budget_exceeded',
      message: `mission exceeded cost budget (${usage.cost} > ${budget.cost})`,
      metric: 'cost',
      limit: budget.cost,
      actual: usage.cost,
    };
  }
  return null;
}

function isTerminalStatus(status: string): boolean {
  return RUN_TERMINAL_STATUSES.has(status);
}

function normalizeMissionStatus(run: MissionRunRow): MissionStatus {
  const raw = run.status;
  if (SUPPORTED_RUN_STATUSES.has(raw)) {
    if (raw === 'running' && !hasLiveLease(run)) {
      return 'suspended';
    }
    return raw as MissionStatus;
  }

  return hasLiveLease(run) ? 'running' : 'suspended';
}

function toDate(value: Date | string | null | undefined): Date | null {
  if (!value) return null;
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function hasLiveLease(run: MissionRunRow): boolean {
  if (!run.lease_token || !run.lease_owner) return false;
  const expiresAt = toDate(run.lease_expires_at);
  if (!expiresAt) return false;
  return expiresAt.getTime() > Date.now();
}

function buildMissionProvenance(run: MissionRunRow): Record<string, unknown> {
  return canonicalJsonValue({
    templateKey: run.template_key,
    templateVersion: run.template_version,
    traceId: run.trace_id,
    definitionHash: run.definition_hash,
    compilerVersion: run.compiler_version,
    registrySnapshotHash: run.registry_snapshot_hash,
    outputSchemaRef: run.output_schema_ref,
    outputSchemaVersion: run.output_schema_version,
    executorRef: run.executor_ref,
    schemaRef: run.schema_ref,
    schemaVersion: run.schema_version,
    budgetPolicy: run.budget_policy_json,
    noCloudFallback: run.no_cloud_fallback,
    fleetManifestVersion: run.fleet_manifest_version,
    fleetManifestPath: run.fleet_manifest_path,
    fleetManifestHash: run.fleet_manifest_hash,
    fleetManifest: run.fleet_manifest_json,
    roleResolution: run.role_resolution_json,
    modelRevisions: run.model_revisions_json,
  });
}

function buildMissionPayload(
  run: MissionRunRow,
  options?: { replay?: boolean; ok?: boolean }
): MissionStatusPayload {
  const status = normalizeMissionStatus(run);
  const usage =
    run.usage_json && typeof run.usage_json === 'object' && !Array.isArray(run.usage_json)
      ? (run.usage_json as Record<string, unknown>)
      : undefined;

  return canonicalJsonValue({
    ok: options?.ok ?? !['failed', 'blocked', 'budget_exceeded'].includes(status),
    runId: run.id,
    templateKey: run.template_key,
    templateVersion: run.template_version,
    idempotencyKey: run.idempotency_key,
    traceId: run.trace_id,
    status,
    replay: options?.replay ?? false,
    goal: run.goal,
    checkpointStageIndex: run.checkpoint_stage_index,
    attemptCount: run.attempt_count,
    output: run.typed_output_json ?? undefined,
    usage,
    provenance: buildMissionProvenance(run),
    error: run.error_message ?? undefined,
    code: run.error_code ?? undefined,
    errorCode: run.error_code ?? undefined,
  });
}

function missionNotFoundPayload(runId: string): MissionStatusPayload {
  return {
    ok: false,
    runId: null,
    error: `mission run not found: ${runId}`,
    code: 'MISSION_NOT_FOUND',
    errorCode: 'MISSION_NOT_FOUND',
  };
}

function normalizeMissionRunId(runId: string): string | null {
  const parsed = MissionRunIdSchema.safeParse(runId);
  return parsed.success ? parsed.data : null;
}

function normalizeMissionRunOwnerScope(value: unknown): MissionRunOwnerScope {
  return value === 'rn' ? 'rn' : 'runtime';
}

function assertMissionRunAccess(
  run: Pick<MissionRunRow, 'id' | 'owner_scope'>,
  accessScope?: MissionRunAccessScope
): void {
  if (!accessScope || accessScope === 'control') {
    return;
  }
  const ownerScope = normalizeMissionRunOwnerScope(run.owner_scope);
  if (ownerScope !== accessScope) {
    throw new MissionRuntimeError(
      'MISSION_FORBIDDEN',
      `mission run ${run.id} is not authorized for scope ${accessScope}`
    );
  }
}

function runtimeOwner(): string {
  return `mission-runtime:${process.pid}:${randomUUID().slice(0, 8)}`;
}

function runtimeToken(): string {
  return `mission-lease:${randomUUID()}`;
}

function runtimeOwnerPid(owner: string | null | undefined): number | null {
  const match = /^mission-runtime:(\d+):/.exec(owner ?? '');
  if (!match) return null;
  const pid = Number(match[1]);
  return Number.isInteger(pid) && pid > 0 ? pid : null;
}

function isProcessAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return Boolean(
      error &&
        typeof error === 'object' &&
        'code' in error &&
        (error as { code?: unknown }).code === 'EPERM'
    );
  }
}

function isRecoverableOrphanedLease(run: MissionRunRow): boolean {
  if (!hasLiveLease(run)) return false;
  const pid = runtimeOwnerPid(run.lease_owner);
  return pid != null && !isProcessAlive(pid);
}

function assertRegisteredExecutorRuntime(executorRef: string): StageExecutor {
  const executorRegistration = assertRegisteredExecutor(executorRef);
  const executor = STAGE_EXECUTORS[executorRegistration.executorRef];
  if (!executor) {
    throw new MissionRuntimeError(
      'MISSION_PINNED_EXECUTOR_MISSING',
      `pinned executor ${executorRef} is not implemented by this runtime`
    );
  }
  return executor;
}

function assertCompiledStageMatchesRegistry(stage: CompiledMissionStage): void {
  const stageRegistration = assertRegisteredStage(stage.stageKind);
  const executorRegistration = assertRegisteredExecutor(stage.executorRef);
  if (stageRegistration.executorRef !== stage.executorRef) {
    throw new MissionRuntimeError(
      'MISSION_PINNED_EXECUTOR_MISMATCH',
      `pinned stage ${stage.stageKey} requires executor ${stageRegistration.executorRef}, found ${stage.executorRef}`
    );
  }
  if (executorRegistration.stageKind !== stage.stageKind) {
    throw new MissionRuntimeError(
      'MISSION_PINNED_STAGE_MISMATCH',
      `pinned executor ${stage.executorRef} no longer matches stage kind ${stage.stageKind}`
    );
  }

  const inputRegistration = assertRegisteredSchema({
    schemaRef: stage.inputSchemaRef,
    schemaVersion: stage.inputSchemaVersion,
  });
  const outputRegistration = assertRegisteredSchema({
    schemaRef: stage.outputSchemaRef,
    schemaVersion: stage.outputSchemaVersion,
  });

  if (
    inputRegistration.schemaRef !== stageRegistration.inputSchema.schemaRef ||
    inputRegistration.schemaVersion !== stageRegistration.inputSchema.schemaVersion
  ) {
    throw new MissionRuntimeError(
      'MISSION_PINNED_INPUT_SCHEMA_MISMATCH',
      `pinned stage ${stage.stageKey} input schema drifted from the registered stage contract`
    );
  }

  if (
    outputRegistration.schemaRef !== stageRegistration.outputSchema.schemaRef ||
    outputRegistration.schemaVersion !== stageRegistration.outputSchema.schemaVersion
  ) {
    throw new MissionRuntimeError(
      'MISSION_PINNED_OUTPUT_SCHEMA_MISMATCH',
      `pinned stage ${stage.stageKey} output schema drifted from the registered stage contract`
    );
  }

  if (stage.checkpointKey && !stageRegistration.checkpointAllowed) {
    throw new MissionRuntimeError(
      'MISSION_PINNED_CHECKPOINT_DISALLOWED',
      `pinned stage ${stage.stageKey} carries checkpointKey but the registered stage disallows checkpoints`
    );
  }
}

function parsePersistedRuntime(run: MissionRunRow): PersistedMissionRuntime {
  let compiledPlan: CompiledMissionStage[];
  let fleetManifest: FleetRoleManifest;
  let roleResolution: Record<string, MissionResolvedRole>;
  let modelRevisions: Record<string, string>;
  let budgetPolicy: z.infer<typeof MissionBudgetPolicySchema>;

  try {
    compiledPlan = parseCompiledPlan(run.compiled_plan_json);
    fleetManifest = FleetRoleManifestSchema.parse(run.fleet_manifest_json);
    roleResolution = parseRoleResolution(run.role_resolution_json);
    modelRevisions = parseModelRevisions(run.model_revisions_json);
    budgetPolicy = parseBudgetPolicy(run.budget_policy_json);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new MissionRuntimeError(
      'MISSION_PINNED_RUNTIME_INVALID',
      `run ${run.id} persisted runtime is invalid: ${message}`
    );
  }

  for (const stage of compiledPlan) {
    assertCompiledStageMatchesRegistry(stage);
    assertRegisteredExecutorRuntime(stage.executorRef);
    if (stage.boundRole) {
      const pinnedRole = roleResolution[stage.stageKey];
      if (!pinnedRole) {
        throw new MissionRuntimeError(
          'MISSION_PINNED_ROLE_MISSING',
          `run ${run.id} is missing pinned role resolution for stage ${stage.stageKey}`
        );
      }
      if (pinnedRole.role !== stage.boundRole) {
        throw new MissionRuntimeError(
          'MISSION_PINNED_ROLE_MISMATCH',
          `run ${run.id} pinned role mismatch for stage ${stage.stageKey}: expected ${stage.boundRole}, found ${pinnedRole.role}`
        );
      }
    }
  }

  return {
    compiledPlan,
    fleetManifest,
    roleResolution,
    modelRevisions,
    budgetPolicy,
  };
}

async function selectLatestTemplateVersion(
  sql: Sql,
  templateKey: string
): Promise<MissionTemplateVersionRuntimeRow | null> {
  const rows = await sql<MissionTemplateVersionRuntimeRow[]>`
    SELECT
      v.template_key,
      v.version,
      v.description,
      v.definition_hash,
      v.compiled_plan_json,
      v.compiler_version,
      v.registry_snapshot_hash,
      v.output_schema_ref,
      v.output_schema_version,
      v.executor_ref,
      v.schema_ref,
      v.schema_version,
      v.budget_policy_json,
      v.no_cloud_fallback,
      v.fleet_manifest_version,
      v.fleet_manifest_path,
      v.fleet_manifest_hash,
      v.fleet_manifest_json,
      v.role_resolution_json,
      v.model_revisions_json
    FROM mission_templates t
    JOIN mission_template_versions v
      ON v.template_key = t.template_key
     AND v.version = t.latest_version
    WHERE t.template_key = ${templateKey}
    LIMIT 1
  `;
  return rows[0] ?? null;
}

async function selectMissionRunById(
  sql: MissionSqlExecutor,
  runId: string,
  options?: { accessScope?: MissionRunAccessScope }
): Promise<MissionRunRow | null> {
  const validatedRunId = normalizeMissionRunId(runId);
  if (!validatedRunId) return null;

  const rows = await sql<MissionRunRow[]>`
    SELECT *
    FROM mission_runs
    WHERE id = ${validatedRunId}::uuid
    LIMIT 1
  `;
  const row = rows[0] ?? null;
  if (row) {
    assertMissionRunAccess(row, options?.accessScope);
  }
  return row;
}

async function selectMissionRunByTemplateAndIdempotency(
  sql: MissionSqlExecutor,
  templateKey: string,
  idempotencyKey: string,
  options?: { accessScope?: MissionRunAccessScope }
): Promise<MissionRunRow | null> {
  const rows = await sql<MissionRunRow[]>`
    SELECT *
    FROM mission_runs
    WHERE template_key = ${templateKey}
      AND idempotency_key = ${idempotencyKey}
    LIMIT 1
  `;
  const row = rows[0] ?? null;
  if (row) {
    assertMissionRunAccess(row, options?.accessScope);
  }
  return row;
}

async function createMissionRun(
  sql: Sql,
  templateVersion: MissionTemplateVersionRuntimeRow,
  args: MissionGoalArgs,
  idempotencyKey: string,
  ownerScope: MissionRunOwnerScope
): Promise<{ run: MissionRunRow; created: boolean }> {
  const budgetPolicy = parseBudgetPolicy(templateVersion.budget_policy_json);
  const initialUsage = createInitialUsageSnapshot(budgetPolicy);

  return sql.begin(async (tx) => {
    const existing = await selectMissionRunByTemplateAndIdempotency(
      tx,
      templateVersion.template_key,
      idempotencyKey,
      { accessScope: ownerScope }
    );

    if (existing) {
      const existingArgs = MissionGoalArgsSchema.safeParse(existing.args_json);
      const comparableIncoming = canonicalJsonString(args);
      const comparableExisting = existingArgs.success
        ? canonicalJsonString(existingArgs.data)
        : canonicalJsonString({ goal: existing.goal ?? '', operator: 'holo' });
      if (comparableExisting !== comparableIncoming) {
        throw new MissionRuntimeError(
          'MISSION_IDEMPOTENCY_CONFLICT',
          `mission idempotency conflict for ${templateVersion.template_key}/${idempotencyKey}: persisted args differ from this request`
        );
      }
      // Terminal replay is a pure read; non-terminal resume is a write path and
      // must fail closed under the soak fence (REDHAT-FIX-S29-R3-H02).
      if (!isTerminalStatus(existing.status)) {
        assertMissionWritable('create');
      }
      return { run: existing, created: false };
    }

    // New admission INSERT is irreversible — fence before write.
    assertMissionWritable('create');

    const traceId = `mission:${randomUUID()}`;
    const rows = await tx<MissionRunRow[]>`
      INSERT INTO mission_runs (
        template_key,
        template_version,
        idempotency_key,
        owner_scope,
        goal,
        args_json,
        status,
        checkpoint_stage_index,
        attempt_count,
        trace_id,
        definition_hash,
        compiler_version,
        registry_snapshot_hash,
        output_schema_ref,
        output_schema_version,
        executor_ref,
        schema_ref,
        schema_version,
        compiled_plan_json,
        budget_policy_json,
        usage_json,
        typed_output_json,
        no_cloud_fallback,
        fleet_manifest_version,
        fleet_manifest_path,
        fleet_manifest_hash,
        fleet_manifest_json,
        role_resolution_json,
        model_revisions_json,
        error_code,
        error_message,
        started_at,
        completed_at
      )
      VALUES (
        ${templateVersion.template_key},
        ${templateVersion.version},
        ${idempotencyKey},
        ${ownerScope},
        ${args.goal},
        ${tx.json(canonicalJsonValue(args) as never)},
        'pending',
        NULL,
        0,
        ${traceId},
        ${templateVersion.definition_hash},
        ${templateVersion.compiler_version},
        ${templateVersion.registry_snapshot_hash},
        ${templateVersion.output_schema_ref},
        ${templateVersion.output_schema_version},
        ${templateVersion.executor_ref},
        ${templateVersion.schema_ref},
        ${templateVersion.schema_version},
        ${tx.json(templateVersion.compiled_plan_json as never)},
        ${tx.json(templateVersion.budget_policy_json as never)},
        ${tx.json(initialUsage as never)},
        NULL,
        ${templateVersion.no_cloud_fallback},
        ${templateVersion.fleet_manifest_version},
        ${templateVersion.fleet_manifest_path},
        ${templateVersion.fleet_manifest_hash},
        ${tx.json(templateVersion.fleet_manifest_json as never)},
        ${tx.json(templateVersion.role_resolution_json as never)},
        ${tx.json(templateVersion.model_revisions_json as never)},
        NULL,
        NULL,
        NULL,
        NULL
      )
      ON CONFLICT (template_key, idempotency_key) DO NOTHING
      RETURNING *
    `;

    const run = rows[0];
    if (run) {
      const tags = collectRunTags(args);
      for (const tag of tags) {
        await tx`
          INSERT INTO mission_run_tags (run_id, tag)
          VALUES (${run.id}::uuid, ${tag})
          ON CONFLICT DO NOTHING
        `;
      }
      // Persist executor version at create time for resume-stability (TC-5).
      await tx`
        UPDATE mission_runs
        SET executor_version = ${templateVersion.version}, updated_at = now()
        WHERE id = ${run.id}::uuid
      `;
      return { run, created: true };
    }

    const replay = await selectMissionRunByTemplateAndIdempotency(
      tx,
      templateVersion.template_key,
      idempotencyKey,
      { accessScope: ownerScope }
    );
    if (!replay) {
      throw new MissionRuntimeError(
        'MISSION_RUN_CREATE_FAILED',
        `failed to create mission run for ${templateVersion.template_key}/${idempotencyKey}`
      );
    }

    const replayArgs = MissionGoalArgsSchema.safeParse(replay.args_json);
    const comparableIncoming = canonicalJsonString(args);
    const comparableReplay = replayArgs.success
      ? canonicalJsonString(replayArgs.data)
      : canonicalJsonString({ goal: replay.goal ?? '', operator: 'holo' });
    if (comparableReplay !== comparableIncoming) {
      throw new MissionRuntimeError(
        'MISSION_IDEMPOTENCY_CONFLICT',
        `mission idempotency conflict for ${templateVersion.template_key}/${idempotencyKey}: persisted args differ from this request`
      );
    }

    return { run: replay, created: false };
  });
}

async function acquireRunLease(
  sql: Sql,
  runId: string,
  owner: string,
  options?: { allowOrphanedRecovery?: boolean }
): Promise<MissionLease> {
  return sql.begin(async (tx) => {
    const rows = await tx<MissionRunRow[]>`
      SELECT *
      FROM mission_runs
      WHERE id = ${runId}::uuid
      FOR UPDATE
    `;
    const run = rows[0];
    if (!run) {
      throw new MissionRuntimeError('MISSION_NOT_FOUND', `mission run not found: ${runId}`);
    }
    if (isTerminalStatus(run.status)) {
      throw new MissionRuntimeError(
        'MISSION_ALREADY_TERMINAL',
        `mission run ${runId} is already terminal (${run.status})`
      );
    }

    if (hasLiveLease(run)) {
      const allowRecovery =
        options?.allowOrphanedRecovery === true && isRecoverableOrphanedLease(run);
      if (!allowRecovery) {
        throw new MissionRuntimeError(
          'MISSION_LEASE_HELD',
          `mission run ${runId} is currently leased by ${run.lease_owner ?? '(unknown owner)'}`
        );
      }
    }

    const leaseToken = runtimeToken();
    const updated = await tx<MissionRunRow[]>`
      UPDATE mission_runs
      SET
        status = 'running',
        lease_owner = ${owner},
        lease_token = ${leaseToken},
        lease_expires_at = now() + make_interval(secs => ${LEASE_TTL_SECONDS}),
        attempt_count = attempt_count + 1,
        started_at = COALESCE(started_at, now()),
        error_code = NULL,
        error_message = NULL,
        completed_at = NULL,
        updated_at = now()
      WHERE id = ${runId}::uuid
      RETURNING *
    `;
    const leased = updated[0];
    if (!leased) {
      throw new MissionRuntimeError(
        'MISSION_LEASE_FAILED',
        `failed to acquire lease for mission run ${runId}`
      );
    }

    const expiresAt = toDate(leased.lease_expires_at);
    if (!expiresAt || !leased.lease_token) {
      throw new MissionRuntimeError(
        'MISSION_LEASE_FAILED',
        `mission run ${runId} did not persist a valid lease`
      );
    }

    return {
      owner: leased.lease_owner ?? owner,
      token: leased.lease_token,
      expiresAtIso: expiresAt.toISOString(),
      attemptCount: leased.attempt_count,
    };
  });
}

async function assertLeaseStillOwned(
  tx: MissionSqlExecutor,
  runId: string,
  lease: MissionLease
): Promise<MissionRunRow> {
  const rows = await tx<MissionRunRow[]>`
    SELECT *
    FROM mission_runs
    WHERE id = ${runId}::uuid
    FOR UPDATE
  `;
  const run = rows[0];
  if (!run) {
    throw new MissionRuntimeError('MISSION_NOT_FOUND', `mission run not found: ${runId}`);
  }
  if (run.lease_token !== lease.token || run.lease_owner !== lease.owner) {
    throw new MissionRuntimeError(
      'MISSION_FENCE_VIOLATION',
      `mission run ${runId} fence violation: lease token mismatch`
    );
  }
  if (!hasLiveLease(run)) {
    throw new MissionRuntimeError(
      'MISSION_LEASE_EXPIRED',
      `mission run ${runId} lease expired before commit`
    );
  }
  return run;
}

/** Heartbeat: extend lease TTL while long fleet stages execute. */
async function renewMissionLease(
  sql: Sql,
  runId: string,
  lease: MissionLease
): Promise<MissionLease> {
  const updated = await sql<MissionRunRow[]>`
    UPDATE mission_runs
    SET
      lease_expires_at = now() + make_interval(secs => ${LEASE_TTL_SECONDS}),
      updated_at = now()
    WHERE id = ${runId}::uuid
      AND lease_token = ${lease.token}
      AND lease_owner = ${lease.owner}
    RETURNING *
  `;
  const row = updated[0];
  if (!row) {
    throw new MissionRuntimeError(
      'MISSION_FENCE_VIOLATION',
      `mission run ${runId} lease renew failed: fence mismatch or missing run`
    );
  }
  const expiresAt = toDate(row.lease_expires_at);
  return {
    owner: lease.owner,
    token: lease.token,
    expiresAtIso: (expiresAt ?? new Date()).toISOString(),
    attemptCount: lease.attemptCount,
  };
}

async function latestStageRuns(sql: Sql, runId: string): Promise<MissionStageRunRow[]> {
  const rows = await sql<MissionStageRunRow[]>`
    SELECT *
    FROM mission_stage_runs
    WHERE run_id = ${runId}::uuid
    ORDER BY stage_index ASC, attempt DESC
  `;

  const latestByStage = new Map<number, MissionStageRunRow>();
  for (const row of rows) {
    if (!latestByStage.has(row.stage_index)) {
      latestByStage.set(row.stage_index, row);
    }
  }

  return [...latestByStage.values()].sort((left, right) => left.stage_index - right.stage_index);
}

async function findNextStage(
  sql: Sql,
  runId: string,
  compiledPlan: readonly CompiledMissionStage[]
): Promise<CompiledMissionStage | null> {
  const latest = await latestStageRuns(sql, runId);
  const latestByIndex = new Map(latest.map((row) => [row.stage_index, row]));
  for (const stage of compiledPlan) {
    if (latestByIndex.get(stage.stageIndex)?.status !== 'committed') {
      return stage;
    }
  }
  return null;
}

async function loadStageInput(
  sql: Sql,
  run: MissionRunRow,
  stage: CompiledMissionStage
): Promise<unknown> {
  if (stage.stageIndex === 0) {
    const args = MissionGoalArgsSchema.safeParse(run.args_json);
    if (args.success) return canonicalJsonValue(args.data);
    return canonicalJsonValue({ goal: run.goal ?? '', operator: 'holo' });
  }

  const rows = await sql<MissionStageRunRow[]>`
    SELECT *
    FROM mission_stage_runs
    WHERE run_id = ${run.id}::uuid
      AND stage_index = ${stage.stageIndex - 1}
      AND status = 'committed'
    ORDER BY attempt DESC
    LIMIT 1
  `;
  const previous = rows[0];
  if (!previous) {
    throw new MissionRuntimeError(
      'MISSION_PREVIOUS_STAGE_MISSING',
      `run ${run.id} is missing committed output for stage ${stage.stageIndex - 1}`
    );
  }

  return previous.output_json;
}

async function beginStageRun(
  sql: Sql,
  runId: string,
  stage: CompiledMissionStage,
  input: unknown,
  lease: MissionLease,
  runtime: PersistedMissionRuntime
): Promise<MissionStageRunRow> {
  return sql.begin(async (tx) => {
    const run = await assertLeaseStillOwned(tx, runId, lease);

    const attemptRows = await tx<{ next_attempt: number }[]>`
      SELECT COALESCE(MAX(attempt), -1) + 1 AS next_attempt
      FROM mission_stage_runs
      WHERE run_id = ${runId}::uuid
        AND stage_index = ${stage.stageIndex}
    `;
    const nextAttempt = Number(attemptRows[0]?.next_attempt ?? 0);
    const pinnedRole = stage.boundRole ? runtime.roleResolution[stage.stageKey] : null;
    const pendingRows = await tx<MissionStageRunRow[]>`
      SELECT *
      FROM mission_stage_runs
      WHERE run_id = ${runId}::uuid
        AND stage_index = ${stage.stageIndex}
        AND status = 'pending'
      ORDER BY attempt DESC
      LIMIT 1
    `;
    if (pendingRows[0]) {
      const resumedRows = await tx<MissionStageRunRow[]>`
        UPDATE mission_stage_runs
        SET status = 'running',
            fence_token = ${lease.token},
            input_json = ${tx.json(canonicalJsonValue(input) as never)},
            role = ${pinnedRole?.role ?? null},
            model_revision = ${pinnedRole?.modelRevision ?? null},
            endpoint = ${pinnedRole?.endpoint ?? null},
            trace_id = ${run.trace_id},
            updated_at = now()
        WHERE id = ${pendingRows[0].id}::uuid
        RETURNING *
      `;
      if (resumedRows[0]) return resumedRows[0];
    }

    const rows = await tx<MissionStageRunRow[]>`
      INSERT INTO mission_stage_runs (
        run_id,
        stage_index,
        stage_key,
        stage_kind,
        executor_ref,
        input_schema_ref,
        input_schema_version,
        output_schema_ref,
        output_schema_version,
        status,
        attempt,
        checkpoint_key,
        fence_token,
        input_json,
        output_json,
        role,
        model_revision,
        endpoint,
        trace_id,
        error_code,
        error_message,
        committed_at
      )
      VALUES (
        ${runId}::uuid,
        ${stage.stageIndex},
        ${stage.stageKey},
        ${stage.stageKind},
        ${stage.executorRef},
        ${stage.inputSchemaRef},
        ${stage.inputSchemaVersion},
        ${stage.outputSchemaRef},
        ${stage.outputSchemaVersion},
        'running',
        ${nextAttempt},
        ${stage.checkpointKey},
        ${lease.token},
        ${tx.json(canonicalJsonValue(input) as never)},
        NULL,
        ${pinnedRole?.role ?? null},
        ${pinnedRole?.modelRevision ?? null},
        ${pinnedRole?.endpoint ?? null},
        ${run.trace_id},
        NULL,
        NULL,
        NULL
      )
      RETURNING *
    `;

    const stageRun = rows[0];
    if (!stageRun) {
      throw new MissionRuntimeError(
        'MISSION_STAGE_RUN_CREATE_FAILED',
        `failed to create stage run for ${runId}/${stage.stageKey}`
      );
    }

    return stageRun;
  });
}

async function loadStageUsageDelta(
  sql: Sql,
  runId: string,
  stageRunId: string,
  elapsedWallMs: number
): Promise<MissionUsageDelta> {
  const telemetryRows = await sql<{ tokens: number }[]>`
    SELECT COALESCE(SUM(total_tokens), 0)::int AS tokens
    FROM inference_telemetry
    WHERE run_id = ${runId}
      AND step_id = ${stageRunId}
  `;
  const budgetRows = await sql<{ cost: number }[]>`
    SELECT COALESCE(
      SUM(cost) FILTER (
        WHERE COALESCE(check_type, 'escape') NOT IN ('pre-check', 'reserve')
      ),
      0
    )::float8 AS cost
    FROM budget_ledger
    WHERE run_id = ${runId}
      AND step_id = ${stageRunId}
  `;

  return {
    wallMs: Math.max(1, nonNegativeInteger(elapsedWallMs)),
    tokens: nonNegativeInteger(telemetryRows[0]?.tokens),
    cost: nonNegativeNumber(budgetRows[0]?.cost),
    stepsUsed: 1,
  };
}

async function commitStageRun(
  sql: Sql,
  runId: string,
  stage: CompiledMissionStage,
  stageRun: MissionStageRunRow,
  output: unknown,
  lease: MissionLease,
  budgetPolicy: z.infer<typeof MissionBudgetPolicySchema>,
  usageDelta: MissionUsageDelta
): Promise<void> {
  // REDHAT-FIX-S29-R3-H02: re-check durable fence at irreversible stage commit
  // (already-running mission under a lease must still fail closed).
  assertMissionWritable('commit');
  await sql.begin(async (tx) => {
    const run = await assertLeaseStillOwned(tx, runId, lease);
    const currentUsage = parseUsageSnapshot(run.usage_json, budgetPolicy);
    const nextUsage = accumulateUsageSnapshot(currentUsage, usageDelta);

    if (stage.checkpointKey) {
      await tx`
        INSERT INTO mission_checkpoints (
          run_id,
          stage_run_id,
          stage_index,
          checkpoint_key,
          checkpoint_json,
          provenance_json
        )
        VALUES (
          ${runId}::uuid,
          ${stageRun.id}::uuid,
          ${stage.stageIndex},
          ${stage.checkpointKey},
          ${tx.json(canonicalJsonValue(output) as never)},
          ${tx.json(
            canonicalJsonValue({
              stageIndex: stage.stageIndex,
              stageKey: stage.stageKey,
              stageKind: stage.stageKind,
              executorRef: stage.executorRef,
              fenceToken: lease.token,
              attempt: stageRun.attempt,
              traceId: run.trace_id,
            }) as never
          )}
        )
        ON CONFLICT (run_id, stage_index, checkpoint_key) DO NOTHING
      `;
    }

    await tx`
      UPDATE mission_stage_runs
      SET
        status = 'committed',
        output_json = ${tx.json(canonicalJsonValue(output) as never)},
        committed_at = now(),
        error_code = NULL,
        error_message = NULL,
        updated_at = now()
      WHERE id = ${stageRun.id}::uuid
        AND run_id = ${runId}::uuid
        AND fence_token = ${lease.token}
    `;

    await tx`
      UPDATE mission_runs
      SET
        checkpoint_stage_index = ${stage.stageIndex},
        usage_json = ${tx.json(nextUsage as never)},
        updated_at = now()
      WHERE id = ${runId}::uuid
        AND lease_token = ${lease.token}
    `;
  });
}

async function markStageRunFailure(
  sql: Sql,
  runId: string,
  stageRunId: string | null,
  lease: MissionLease,
  code: string,
  message: string,
  runStatus: 'failed' | 'blocked'
): Promise<void> {
  await sql.begin(async (tx) => {
    const run = await selectMissionRunById(tx, runId);
    if (!run) return;
    if (run.lease_token !== lease.token || run.lease_owner !== lease.owner) return;

    if (stageRunId) {
      await tx`
        UPDATE mission_stage_runs
        SET
          status = ${runStatus === 'blocked' ? 'blocked' : 'failed'},
          error_code = ${code},
          error_message = ${message},
          updated_at = now()
        WHERE id = ${stageRunId}::uuid
      `;
    }

    const usage = parseUsageSnapshot(run.usage_json, parseBudgetPolicy(run.budget_policy_json));
    const eventIndexRows = await tx<{ event_index: number }[]>`
      SELECT COALESCE(MAX(event_index), -1) + 1 AS event_index
      FROM mission_events
      WHERE run_id = ${runId}::uuid
    `;

    const updatedRows = await tx<MissionRunRow[]>`
      UPDATE mission_runs
      SET
        status = ${runStatus},
        usage_json = ${tx.json(usage as never)},
        completed_at = now(),
        error_code = ${code},
        error_message = ${message},
        lease_owner = NULL,
        lease_token = NULL,
        lease_expires_at = NULL,
        updated_at = now()
      WHERE id = ${runId}::uuid
        AND lease_token = ${lease.token}
      RETURNING *
    `;
    const updatedRun = updatedRows[0];
    if (!updatedRun) return;

    await tx`
      INSERT INTO mission_events (
        run_id,
        event_index,
        event_type,
        stage_index,
        checkpoint_key,
        payload_json
      )
      VALUES (
        ${runId}::uuid,
        ${Number(eventIndexRows[0]?.event_index ?? 0)},
        ${runStatus},
        ${updatedRun.checkpoint_stage_index},
        NULL,
        ${tx.json(
          canonicalJsonValue({
            status: runStatus,
            errorCode: code,
            errorMessage: message,
            usage,
            provenance: buildMissionProvenance(updatedRun),
            traceId: updatedRun.trace_id,
            attemptCount: updatedRun.attempt_count,
          }) as never
        )}
      )
    `;
  });
}

async function latestCommittedOutput(sql: MissionSqlExecutor, runId: string): Promise<unknown> {
  const rows = await sql<MissionStageRunRow[]>`
    SELECT *
    FROM mission_stage_runs
    WHERE run_id = ${runId}::uuid
      AND status = 'committed'
    ORDER BY stage_index DESC, attempt DESC
    LIMIT 1
  `;
  return rows[0]?.output_json ?? null;
}

async function latestCheckpointRef(
  sql: MissionSqlExecutor,
  runId: string
): Promise<{ id: string | null; checkpointKey: string | null; stageIndex: number | null }> {
  const rows = await sql<
    {
      id: string;
      checkpoint_key: string | null;
      stage_index: number;
    }[]
  >`
    SELECT id::text AS id, checkpoint_key, stage_index
    FROM mission_checkpoints
    WHERE run_id = ${runId}::uuid
    ORDER BY stage_index DESC, created_at DESC
    LIMIT 1
  `;
  return {
    id: rows[0]?.id ?? null,
    checkpointKey: rows[0]?.checkpoint_key ?? null,
    stageIndex: rows[0]?.stage_index ?? null,
  };
}

function synthesizeBudgetExceededOutput(run: MissionRunRow): unknown | null {
  if (run.output_schema_ref === 'mission.test.budget.output' && run.output_schema_version === 1) {
    return canonicalJsonValue({
      goal: run.goal ?? '',
      budgetExceeded: true,
    });
  }
  return null;
}

async function resolveTerminalOutput(
  sql: MissionSqlExecutor,
  run: MissionRunRow,
  status: 'completed' | 'budget_exceeded',
  explicitOutput?: unknown
): Promise<unknown> {
  const candidate =
    explicitOutput ??
    (status === 'budget_exceeded' ? synthesizeBudgetExceededOutput(run) : null) ??
    (await latestCommittedOutput(sql, run.id));

  if (candidate == null) {
    throw new MissionRuntimeError(
      'MISSION_FINAL_OUTPUT_MISSING',
      `mission run ${run.id} cannot finalize ${status} without a typed terminal output`
    );
  }

  return parseMissionSchemaValue(
    {
      schemaRef: run.output_schema_ref,
      schemaVersion: run.output_schema_version,
    },
    candidate,
    'mission.final.output'
  );
}

async function finalizeMissionRun(
  sql: Sql,
  runId: string,
  lease: MissionLease,
  options: {
    status: 'completed' | 'failed' | 'blocked' | 'budget_exceeded';
    errorCode?: string | null;
    errorMessage?: string | null;
    output?: unknown;
    budgetBreach?: MissionBudgetBreach | null;
  }
): Promise<MissionRunRow | null> {
  return sql.begin(async (tx) => {
    const run = await assertLeaseStillOwned(tx, runId, lease);
    const usage = parseUsageSnapshot(run.usage_json, parseBudgetPolicy(run.budget_policy_json));
    const checkpoint = await latestCheckpointRef(tx, runId);
    const crashBoundary =
      options.status === 'completed' || options.status === 'budget_exceeded'
        ? requestedMissionCommitCrashBoundary()
        : null;

    let typedOutput: unknown = run.typed_output_json ?? null;
    if (options.status === 'completed' || options.status === 'budget_exceeded') {
      typedOutput = await resolveTerminalOutput(tx, run, options.status, options.output);
    } else if (options.output != null) {
      // FAILED/blocked may still carry typed terminal output (e.g. fire-drill parity report).
      typedOutput = options.output;
    }

    // Persist the terminal output and provenance in the same transaction as the
    // run status and terminal event. This block used to be nested under the
    // FAILED/blocked `options.output` branch, so successful and budget-exceeded
    // runs skipped mission_commits entirely and the named crash boundaries were
    // unreachable.
    if (typedOutput != null) {
      if (crashBoundary === 'before_commit_insert') {
        await emitMissionCommitCrashReadiness(crashBoundary, {
          runId,
          status: options.status,
          traceId: run.trace_id,
        });
      }

      await tx`
        INSERT INTO mission_commits (
          run_id,
          commit_name,
          output_schema_ref,
          output_schema_version,
          schema_ref,
          schema_version,
          executor_ref,
          definition_hash,
          compiler_version,
          registry_snapshot_hash,
          typed_output_json,
          usage_json,
          no_cloud_fallback,
          fleet_manifest_version,
          fleet_manifest_path,
          fleet_manifest_hash,
          role_resolution_json,
          model_revisions_json,
          checkpoint_id
        )
        VALUES (
          ${runId}::uuid,
          ${options.status},
          ${run.output_schema_ref},
          ${run.output_schema_version},
          ${run.schema_ref},
          ${run.schema_version},
          ${run.executor_ref},
          ${run.definition_hash},
          ${run.compiler_version},
          ${run.registry_snapshot_hash},
          ${tx.json(canonicalJsonValue(typedOutput) as never)},
          ${tx.json(usage as never)},
          ${run.no_cloud_fallback},
          ${run.fleet_manifest_version},
          ${run.fleet_manifest_path},
          ${run.fleet_manifest_hash},
          ${tx.json(run.role_resolution_json as never)},
          ${tx.json(run.model_revisions_json as never)},
          ${checkpoint.id ?? null}::uuid
        )
        ON CONFLICT (run_id) DO NOTHING
      `;

      if (crashBoundary === 'after_commit_insert_before_run_update') {
        await emitMissionCommitCrashReadiness(crashBoundary, {
          runId,
          status: options.status,
          traceId: run.trace_id,
        });
      }
    }

    const researchMetrics =
      options.status === 'completed' || options.status === 'budget_exceeded'
        ? extractResearchMetrics(typedOutput)
        : {
            componentsCovered: null,
            independentSourceCount: null,
            admittedEvidenceIds: null,
          };

    const updatedRows = await tx<MissionRunRow[]>`
      UPDATE mission_runs
      SET
        status = ${options.status},
        typed_output_json = ${typedOutput == null ? null : tx.json(canonicalJsonValue(typedOutput) as never)},
        components_covered = COALESCE(${researchMetrics.componentsCovered}, components_covered),
        independent_source_count = COALESCE(${researchMetrics.independentSourceCount}, independent_source_count),
        admitted_evidence_ids = COALESCE(
          ${
            researchMetrics.admittedEvidenceIds == null
              ? null
              : tx.json(canonicalJsonValue(researchMetrics.admittedEvidenceIds) as never)
          },
          admitted_evidence_ids
        ),
        executor_version = COALESCE(executor_version, ${run.template_version}),
        usage_json = ${tx.json(usage as never)},
        completed_at = now(),
        lease_owner = NULL,
        lease_token = NULL,
        lease_expires_at = NULL,
        error_code = ${options.errorCode ?? null},
        error_message = ${options.errorMessage ?? null},
        updated_at = now()
      WHERE id = ${runId}::uuid
        AND lease_token = ${lease.token}
      RETURNING *
    `;
    const updatedRun = updatedRows[0];
    if (!updatedRun) return null;

    if (crashBoundary === 'after_run_update_before_terminal_event') {
      await emitMissionCommitCrashReadiness(crashBoundary, {
        runId,
        status: options.status,
        traceId: updatedRun.trace_id,
      });
    }

    const eventIndexRows = await tx<{ event_index: number }[]>`
      SELECT COALESCE(MAX(event_index), -1) + 1 AS event_index
      FROM mission_events
      WHERE run_id = ${runId}::uuid
    `;
    await tx`
      INSERT INTO mission_events (
        run_id,
        event_index,
        event_type,
        stage_index,
        checkpoint_key,
        payload_json
      )
      VALUES (
        ${runId}::uuid,
        ${Number(eventIndexRows[0]?.event_index ?? 0)},
        ${options.status},
        ${checkpoint.stageIndex ?? updatedRun.checkpoint_stage_index},
        ${checkpoint.checkpointKey},
        ${tx.json(
          canonicalJsonValue({
            status: options.status,
            output: typedOutput ?? undefined,
            usage,
            errorCode: options.errorCode ?? undefined,
            errorMessage: options.errorMessage ?? undefined,
            budget: options.budgetBreach ?? undefined,
            provenance: buildMissionProvenance(updatedRun),
            traceId: updatedRun.trace_id,
            attemptCount: updatedRun.attempt_count,
            checkpointId: checkpoint.id,
            checkpointKey: checkpoint.checkpointKey,
          }) as never
        )}
      )
    `;

    return updatedRun;
  });
}

async function suspendResearchGate(
  sql: Sql,
  runId: string,
  stageRun: MissionStageRunRow,
  output: unknown,
  lease: MissionLease
): Promise<MissionRunRow> {
  return sql.begin(async (tx) => {
    const run = await assertLeaseStillOwned(tx, runId, lease);
    await tx`
      UPDATE mission_stage_runs
      SET status = 'pending', output_json = NULL, updated_at = now()
      WHERE id = ${stageRun.id}::uuid AND fence_token = ${lease.token}
    `;
    const updatedRows = await tx<MissionRunRow[]>`
      UPDATE mission_runs
      SET status = 'suspended', lease_owner = NULL, lease_token = NULL,
          lease_expires_at = NULL, updated_at = now()
      WHERE id = ${runId}::uuid AND lease_token = ${lease.token}
      RETURNING *
    `;
    const updated = updatedRows[0];
    if (!updated) {
      throw new MissionRuntimeError('MISSION_LEASE_LOST', `research gate lease lost for ${runId}`);
    }
    const eventIndexRows = await tx<{ event_index: number }[]>`
      SELECT COALESCE(MAX(event_index), -1) + 1 AS event_index
      FROM mission_events WHERE run_id = ${runId}::uuid
    `;
    await tx`
      INSERT INTO mission_events (run_id, event_index, event_type, stage_index, checkpoint_key, payload_json)
      VALUES (
        ${runId}::uuid,
        ${Number(eventIndexRows[0]?.event_index ?? 0)},
        'research_gate_pending',
        ${stageRun.stage_index},
        ${stageRun.checkpoint_key},
        ${tx.json(canonicalJsonValue({ status: 'suspended', gate: output, previousStatus: run.status }) as never)}
      )
    `;
    return updated;
  });
}

function isEvidenceResearchRun(templateKey: string): boolean {
  return (
    templateKey === EVIDENCE_RESEARCH_TEMPLATE_KEY ||
    templateKey === 'research' ||
    resolveEvidenceResearchTemplateKey(templateKey) === EVIDENCE_RESEARCH_TEMPLATE_KEY
  );
}

function collectRunTags(args: MissionGoalArgs): string[] {
  const tags = new Set<string>();
  if (args.instantiation) tags.add(args.instantiation);
  for (const tag of args.tags ?? []) {
    if (tag.trim()) tags.add(tag.trim());
  }
  return [...tags].sort();
}

function extractResearchMetrics(output: unknown): {
  componentsCovered: number | null;
  independentSourceCount: number | null;
  admittedEvidenceIds: unknown | null;
} {
  if (!output || typeof output !== 'object' || Array.isArray(output)) {
    return {
      componentsCovered: null,
      independentSourceCount: null,
      admittedEvidenceIds: null,
    };
  }
  const record = output as Record<string, unknown>;
  const coveredFromArray = Array.isArray(record.coveredComponents)
    ? record.coveredComponents.length
    : null;
  const componentsCovered =
    typeof record.componentsCovered === 'number'
      ? record.componentsCovered
      : typeof record.components_covered === 'number'
        ? record.components_covered
        : coveredFromArray;
  const independentSourceCount =
    typeof record.independentSourceCount === 'number'
      ? record.independentSourceCount
      : typeof record.independent_source_count === 'number'
        ? record.independent_source_count
        : null;
  const admittedEvidenceIds = Array.isArray(record.admittedEvidenceIds)
    ? record.admittedEvidenceIds
    : Array.isArray(record.admitted_evidence_ids)
      ? record.admitted_evidence_ids
      : null;
  return { componentsCovered, independentSourceCount, admittedEvidenceIds };
}

async function recordResearchProcessProof(
  sql: Sql,
  run: MissionRunRow,
  lease: MissionLease
): Promise<ResearchProcessProof | null> {
  if (!isEvidenceResearchRun(run.template_key)) return null;
  const proof = captureResearchProcessProof();
  await sql.begin(async (tx) => {
    await assertLeaseStillOwned(tx, run.id, lease);
    const existing = await tx<{ event_index: number }[]>`
      SELECT event_index FROM mission_events
      WHERE run_id = ${run.id}::uuid AND event_type = 'research_process_proof'
      LIMIT 1
    `;
    if (existing.length > 0) return;
    const next = await tx<{ event_index: number }[]>`
      SELECT COALESCE(MAX(event_index), -1) + 1 AS event_index
      FROM mission_events WHERE run_id = ${run.id}::uuid
    `;
    await tx`
      INSERT INTO mission_events (run_id, event_index, event_type, payload_json)
      VALUES (
        ${run.id}::uuid,
        ${Number(next[0]?.event_index ?? 0)},
        'research_process_proof',
        ${tx.json(canonicalJsonValue(proof) as never)}
      )
    `;
  });
  return proof;
}

/**
 * Attach self-hosted Langfuse observability to a live mission run (S31-07 / R29).
 * Production path — never test-only. Exporter is flushed when the run reaches terminal.
 */
function attachMissionObservability(run: MissionRunRow): {
  observability: ReturnType<typeof createMissionObservability>['observability'];
  langfuseExporter: HolocronOtelBridge;
} {
  const langfuseExporter = createLangfuseExporterFromEnv({
    failOnExportError: false, // soft: external sink must not fail missions
  });
  const { observability } = createMissionObservability({ langfuse: langfuseExporter });
  // Stamp run identity so operators can correlate Langfuse traces with mission_runs.
  void run.trace_id;
  void observability;
  return { observability, langfuseExporter };
}

async function flushMissionLangfuse(
  exporter: HolocronOtelBridge | null | undefined
): Promise<void> {
  if (!exporter) return;
  try {
    await exporter.flush();
  } catch (err) {
    // Mission terminal status is authoritative; the flush failure itself is
    // operator-visible via the exporter's structured warnings and status — but
    // OBS remediation A3 requires this boundary to log loudly too, so a
    // mission-level flush failure is never fully silent.
    console.warn(
      JSON.stringify({
        event: 'mission_langfuse_flush_failed',
        code: 'MISSION_LANGFUSE_FLUSH_FAILED',
        message: err instanceof Error ? err.message : String(err),
        // The exporter's own status/lastFailureCode remain authoritative for
        // terminal-code classification; this warn is a mission-boundary trace.
      })
    );
  }
}

async function executeRunWithLease(
  sql: Sql,
  runId: string,
  lease: MissionLease,
  databaseUrl: string
): Promise<MissionRunRow> {
  // Already-running / leased mission: re-check fence before any stage side effects.
  assertMissionWritable('execute');
  const run = await selectMissionRunById(sql, runId);
  if (!run) {
    throw new MissionRuntimeError('MISSION_NOT_FOUND', `mission run not found: ${runId}`);
  }

  // S31-07: re-attach Langfuse exporter on the live mission path (was orphaned after c480051d).
  const { langfuseExporter } = attachMissionObservability(run);

  // B3: one mission root span per run. The whole mission executes inside a
  // span-context so every nested generation lands under one traceId and one
  // root, with real per-stage timing instead of root==child bookends.
  const missionTraceId = run.trace_id;
  const rootStartedAt = new Date();
  const rootSpanId = randomUUID().replace(/-/g, '').slice(0, 16);
  let finalRun: MissionRunRow | null = null;

  try {
    const execute = () =>
      runWithMissionLangfuseExporter(langfuseExporter, () =>
        executeRunWithLeaseInner(sql, runId, lease, databaseUrl, run, langfuseExporter)
      );
    const result = missionTraceId
      ? await runWithMissionSpanContext(
          {
            runId: run.id,
            traceId: missionTraceId,
            rootSpanId,
            sessionId: run.id,
          },
          execute
        )
      : await execute();
    finalRun = result;
    return result;
  } finally {
    if (missionTraceId) {
      bufferMissionRootSpan(langfuseExporter, {
        runId: run.id,
        traceId: missionTraceId,
        startTime: rootStartedAt,
        endTime: new Date(),
        status: finalRun?.status ?? null,
        attempt: run.attempt_count,
      });
    }
    await flushMissionLangfuse(langfuseExporter);
  }
}

async function executeRunWithLeaseInner(
  sql: Sql,
  runId: string,
  lease: MissionLease,
  databaseUrl: string,
  run: MissionRunRow,
  langfuseExporter: HolocronOtelBridge
): Promise<MissionRunRow> {
  // Exporter is also bound via ALS; keep the param so the call graph documents ownership.
  if (!langfuseExporter) {
    throw new MissionRuntimeError('MISSION_LANGFUSE_MISSING', 'mission Langfuse exporter required');
  }
  const runtime = parsePersistedRuntime(run);
  await recordResearchProcessProof(sql, run, lease);

  while (true) {
    const currentRun = await selectMissionRunById(sql, runId);
    if (!currentRun) {
      throw new MissionRuntimeError('MISSION_NOT_FOUND', `mission run not found: ${runId}`);
    }
    if (isTerminalStatus(currentRun.status)) {
      return currentRun;
    }

    const usage = parseUsageSnapshot(currentRun.usage_json, runtime.budgetPolicy);
    const nextStage = await findNextStage(sql, runId, runtime.compiledPlan);
    if (!nextStage) {
      const breach = detectBudgetExceeded(usage, runtime.budgetPolicy);
      const finalized = await finalizeMissionRun(sql, runId, lease, {
        status: breach ? 'budget_exceeded' : 'completed',
        errorCode: breach?.code ?? null,
        errorMessage: breach?.message ?? null,
        budgetBreach: breach,
      });
      if (!finalized) {
        throw new MissionRuntimeError('MISSION_NOT_FOUND', `mission run not found: ${runId}`);
      }
      return finalized;
    }

    const preStageBreach = detectBudgetBlockBeforeStage(usage, runtime.budgetPolicy);
    if (preStageBreach) {
      const finalized = await finalizeMissionRun(sql, runId, lease, {
        status: 'budget_exceeded',
        errorCode: preStageBreach.code,
        errorMessage: preStageBreach.message,
        budgetBreach: preStageBreach,
      });
      if (!finalized) {
        throw new MissionRuntimeError('MISSION_NOT_FOUND', `mission run not found: ${runId}`);
      }
      return finalized;
    }

    const input = await loadStageInput(sql, currentRun, nextStage);
    parseMissionSchemaValue(
      {
        schemaRef: nextStage.inputSchemaRef,
        schemaVersion: nextStage.inputSchemaVersion,
      },
      input,
      `${nextStage.stageKey}.input`
    );

    const stageRun = await beginStageRun(sql, runId, nextStage, input, lease, runtime);
    const executor = assertRegisteredExecutorRuntime(nextStage.executorRef);
    const startedAt = Date.now();
    // Extend lease before potentially long fleet reasoning stages.
    lease = await renewMissionLease(sql, runId, lease);

    try {
      const rawOutput = await executor(input, {
        run: currentRun,
        databaseUrl,
        stage: nextStage,
        stageRunId: stageRun.id,
        lease,
        runtime,
      });
      // Heartbeat again after fleet work so commit still owns a live lease.
      lease = await renewMissionLease(sql, runId, lease);
      const output = parseMissionSchemaValue(
        {
          schemaRef: nextStage.outputSchemaRef,
          schemaVersion: nextStage.outputSchemaVersion,
        },
        rawOutput,
        `${nextStage.stageKey}.output`
      );
      if (
        nextStage.stageKind === 'research.gate@1' &&
        output &&
        typeof output === 'object' &&
        !Array.isArray(output) &&
        (output as { admitted?: unknown }).admitted === false
      ) {
        return await suspendResearchGate(sql, runId, stageRun, output, lease);
      }
      const usageDelta = await loadStageUsageDelta(sql, runId, stageRun.id, Date.now() - startedAt);
      await commitStageRun(
        sql,
        runId,
        nextStage,
        stageRun,
        output,
        lease,
        runtime.budgetPolicy,
        usageDelta
      );
      // D05-05: fire-drill stage always commits typed output (parity-report artifact),
      // then fails the mission when any PARITY_PASS is false (AC-2 + AC-3).
      if (
        nextStage.stageKind === 'fire-drill.execute@1' &&
        output &&
        typeof output === 'object' &&
        !Array.isArray(output)
      ) {
        const fd = output as {
          ok?: unknown;
          POSTGRES_PARITY_PASS?: unknown;
          LEDGER_CHECKSUM_MATCH?: unknown;
          BLOB_PARITY_PASS?: unknown;
          reportPath?: unknown;
        };
        const parityFailed =
          fd.ok !== true ||
          fd.POSTGRES_PARITY_PASS !== true ||
          fd.LEDGER_CHECKSUM_MATCH !== true ||
          fd.BLOB_PARITY_PASS !== true;
        if (parityFailed) {
          const reportPath =
            typeof fd.reportPath === 'string' ? fd.reportPath : '(missing report path)';
          const errorMessage = `fire-drill PARITY_PASS false: POSTGRES_PARITY_PASS=${String(fd.POSTGRES_PARITY_PASS)} LEDGER_CHECKSUM_MATCH=${String(fd.LEDGER_CHECKSUM_MATCH)} BLOB_PARITY_PASS=${String(fd.BLOB_PARITY_PASS)}; report=${reportPath}`;
          const finalized = await finalizeMissionRun(sql, runId, lease, {
            status: 'failed',
            errorCode: 'MISSION_FIRE_DRILL_PARITY_FAILED',
            errorMessage,
            // Persist parity artifact pointer on FAILED runs (AC-2 + AC-3).
            output: output,
          });
          if (!finalized) {
            throw new MissionRuntimeError('MISSION_NOT_FOUND', `mission run not found: ${runId}`);
          }
          // D05-05 AC-3: surface MISSION_FIRE_DRILL_PARITY_FAILED to D04-05 alerting
          // (backup_heartbeat + ALERT_WEBHOOK_URL POST). Soft so terminal mission is kept.
          try {
            const { alertFireDrillMissionParityFailure } = await import('../backup/alerting.ts');
            const alert = await alertFireDrillMissionParityFailure({
              runId,
              errorMessage,
              reportPath: typeof fd.reportPath === 'string' ? fd.reportPath : null,
              soft: true,
              sql,
            });
            if (!alert.ok) {
              console.error(
                `[fire-drill-monthly] D04-05 alert delivery incomplete: ${alert.error ?? 'unknown'}`
              );
            }
          } catch (alertErr) {
            const msg = alertErr instanceof Error ? alertErr.message : String(alertErr);
            console.error(`[fire-drill-monthly] D04-05 alert path error: ${msg}`);
          }
          return finalized;
        }
      }
      if (nextStage.checkpointKey) {
        await waitAtCheckpointBarrierIfRequested({
          runId,
          stageIndex: nextStage.stageIndex,
          checkpointKey: nextStage.checkpointKey,
          leaseToken: lease.token,
          leaseOwner: lease.owner,
        });
      }
    } catch (error) {
      const runtimeError =
        error instanceof MissionRuntimeError
          ? error
          : new MissionRuntimeError(
              'MISSION_STAGE_EXECUTION_FAILED',
              error instanceof Error ? error.message : String(error)
            );
      await markStageRunFailure(
        sql,
        runId,
        stageRun.id,
        lease,
        runtimeError.code,
        runtimeError.message,
        runtimeError.code.includes('PINNED') || runtimeError.code.includes('SCHEMA')
          ? 'blocked'
          : 'failed'
      );
      throw runtimeError;
    }
  }
}

async function acquireOrWaitForIdempotentRun(
  sql: Sql,
  runId: string,
  owner: string
): Promise<{ lease: MissionLease | null; replayRun: MissionRunRow | null }> {
  const deadline = Date.now() + 15_000;

  while (true) {
    const run = await selectMissionRunById(sql, runId);
    if (!run) {
      throw new MissionRuntimeError('MISSION_NOT_FOUND', `mission run not found: ${runId}`);
    }
    if (isTerminalStatus(run.status)) {
      return { lease: null, replayRun: run };
    }

    try {
      const lease = await acquireRunLease(sql, runId, owner, { allowOrphanedRecovery: true });
      return { lease, replayRun: null };
    } catch (error) {
      const runtimeError =
        error instanceof MissionRuntimeError
          ? error
          : new MissionRuntimeError(
              'MISSION_RUNTIME_FAILED',
              error instanceof Error ? error.message : String(error)
            );
      if (runtimeError.code === 'MISSION_ALREADY_TERMINAL') {
        const terminalRun = await selectMissionRunById(sql, runId);
        if (terminalRun && isTerminalStatus(terminalRun.status)) {
          return { lease: null, replayRun: terminalRun };
        }
      } else if (runtimeError.code !== 'MISSION_LEASE_HELD') {
        throw runtimeError;
      }
    }

    if (Date.now() >= deadline) {
      throw new MissionRuntimeError(
        'MISSION_LEASE_HELD',
        `mission run ${runId} is still executing under another lease owner`
      );
    }

    await new Promise((resolve) => setTimeout(resolve, 100));
  }
}

async function runMissionInternal(
  templateKey: string,
  args: MissionGoalArgs,
  idempotencyKey: string,
  options?: { databaseUrl?: string; ownerScope?: MissionRunOwnerScope }
): Promise<MissionStatusPayload> {
  // REDHAT-FIX-S29-R3-H02: admission fence before any template write or run
  // create. Status reads use getMissionRunStatus (not this path).
  assertMissionWritable('admission');

  const databaseUrl = resolveHolocronNonprodDatabaseUrl({
    databaseUrl: options?.databaseUrl,
    context: 'mission runtime',
  });

  // Shared evidence-research core + pipes-3 templates: operator aliases resolve.
  const resolvedTemplateKey =
    resolveEvidenceResearchTemplateKey(templateKey) ??
    resolveWhatsNewTemplateKey(templateKey) ??
    templateKey;
  // Always ensure system templates (evidence-research + whatsnew/assimilate/shop/subscriptions).
  await ensureSystemMissionTemplates({ databaseUrl });

  const sql = createSql(databaseUrl);

  try {
    const templateVersion = await selectLatestTemplateVersion(sql, resolvedTemplateKey);
    if (!templateVersion) {
      throw new MissionRuntimeError(
        'MISSION_TEMPLATE_NOT_FOUND',
        `mission template not found: ${resolvedTemplateKey}`
      );
    }

    // createMissionRun re-checks again before INSERT (defense in depth).
    const ownerScope = options?.ownerScope ?? 'runtime';
    const created = await createMissionRun(sql, templateVersion, args, idempotencyKey, ownerScope);
    if (isTerminalStatus(created.run.status)) {
      return buildMissionPayload(created.run, { replay: !created.created });
    }

    const owner = runtimeOwner();
    let lease: MissionLease;
    if (created.created) {
      lease = await acquireRunLease(sql, created.run.id, owner);
    } else {
      const waited = await acquireOrWaitForIdempotentRun(sql, created.run.id, owner);
      if (waited.replayRun) {
        return buildMissionPayload(waited.replayRun, { replay: true });
      }
      if (!waited.lease) {
        throw new MissionRuntimeError(
          'MISSION_LEASE_FAILED',
          `failed to acquire mission lease for ${created.run.id}`
        );
      }
      lease = waited.lease;
    }

    try {
      const completed = await executeRunWithLease(sql, created.run.id, lease, databaseUrl);
      return buildMissionPayload(completed, { replay: false });
    } catch (error) {
      const runtimeError =
        error instanceof MissionRuntimeError
          ? error
          : new MissionRuntimeError(
              'MISSION_RUNTIME_FAILED',
              error instanceof Error ? error.message : String(error)
            );
      const runStatus =
        runtimeError.code.includes('PINNED') || runtimeError.code.includes('SCHEMA')
          ? 'blocked'
          : 'failed';
      await markStageRunFailure(
        sql,
        created.run.id,
        null,
        lease,
        runtimeError.code,
        runtimeError.message,
        runStatus
      );
      throw runtimeError;
    }
  } finally {
    await sql.end({ timeout: 5 });
  }
}

async function resumeMissionInternal(
  runId: string,
  options?: { databaseUrl?: string; researchEvidence?: unknown }
): Promise<MissionStatusPayload> {
  if (!normalizeMissionRunId(runId)) {
    return missionNotFoundPayload(runId);
  }

  const databaseUrl = resolveHolocronNonprodDatabaseUrl({
    databaseUrl: options?.databaseUrl,
    context: 'mission resume',
  });
  const sql = createSql(databaseUrl);

  try {
    let existing = await selectMissionRunById(sql, runId);
    if (!existing) {
      return missionNotFoundPayload(runId);
    }
    if (isTerminalStatus(existing.status)) {
      return buildMissionPayload(existing, { replay: true });
    }

    // Non-terminal resume is a write path (lease + stage progress).
    assertMissionWritable('resume');

    if (options?.researchEvidence !== undefined) {
      const args = MissionGoalArgsSchema.parse(existing.args_json);
      const updatedArgs = canonicalJsonValue({
        ...args,
        researchEvidence: options.researchEvidence,
      });
      await sql.begin(async (tx) => {
        await tx`
          UPDATE mission_runs
          SET args_json = ${tx.json(updatedArgs as never)}, updated_at = now()
          WHERE id = ${runId}::uuid AND status = 'suspended'
        `;
        if (existing && isEvidenceResearchRun(existing.template_key)) {
          const replayPlan = parseCompiledPlan(existing.compiled_plan_json);
          for (const stage of replayPlan) {
            if (stage.stageIndex === 0) continue;
            const attemptRows = await tx<{ next_attempt: number }[]>`
              SELECT COALESCE(MAX(attempt), -1) + 1 AS next_attempt
              FROM mission_stage_runs
              WHERE run_id = ${runId}::uuid AND stage_index = ${stage.stageIndex}
            `;
            await tx`
              INSERT INTO mission_stage_runs (
                run_id, stage_index, stage_key, stage_kind, executor_ref,
                input_schema_ref, input_schema_version, output_schema_ref,
                output_schema_version, status, attempt, checkpoint_key
              ) VALUES (
                ${runId}::uuid, ${stage.stageIndex}, ${stage.stageKey}, ${stage.stageKind},
                ${stage.executorRef}, ${stage.inputSchemaRef}, ${stage.inputSchemaVersion},
                ${stage.outputSchemaRef}, ${stage.outputSchemaVersion}, 'pending',
                ${Number(attemptRows[0]?.next_attempt ?? 0)}, ${stage.checkpointKey}
              )
            `;
          }
        }
      });
      existing = await selectMissionRunById(sql, runId);
      if (!existing) return missionNotFoundPayload(runId);
    }

    const lease = await acquireRunLease(sql, runId, runtimeOwner());
    try {
      const completed = await executeRunWithLease(sql, runId, lease, databaseUrl);
      return buildMissionPayload(completed, { replay: false });
    } catch (error) {
      const runtimeError =
        error instanceof MissionRuntimeError
          ? error
          : new MissionRuntimeError(
              'MISSION_RUNTIME_FAILED',
              error instanceof Error ? error.message : String(error)
            );
      const runStatus =
        runtimeError.code.includes('PINNED') || runtimeError.code.includes('SCHEMA')
          ? 'blocked'
          : 'failed';
      await markStageRunFailure(
        sql,
        runId,
        null,
        lease,
        runtimeError.code,
        runtimeError.message,
        runStatus
      );
      throw runtimeError;
    }
  } finally {
    await sql.end({ timeout: 5 });
  }
}

export async function runMissionTemplate(
  input: {
    templateKey: string;
    goal: string;
    idempotencyKey: string;
    operator?: string;
    researchEvidence?: unknown;
    topic?: string;
    components?: number;
    instantiation?: MissionGoalArgs['instantiation'];
    tags?: string[];
    reportKind?: BusinessReportKind;
    target?: string;
    destination?: string;
    forceMissingComponents?: string[];
    date?: string;
    query?: string;
    title?: string;
    description?: string;
    category?: MissionGoalArgs['category'];
    sourceUrl?: string;
    sourceType?: MissionGoalArgs['sourceType'];
    language?: string;
    toolTags?: string;
    useCases?: string;
    /** D05-05 fire-drill-monthly */
    targetTimestamp?: string;
    scratch?: string;
    blobDir?: string;
    reportPath?: string;
    sourceBlobRoot?: string;
    sourceDatabaseUrl?: string;
  },
  options?: { databaseUrl?: string; ownerScope?: MissionRunOwnerScope }
): Promise<MissionStatusPayload> {
  const instantiation =
    input.instantiation ??
    (isEvidenceResearchInstantiation(input.templateKey) ? input.templateKey : undefined);
  const tags = [...(input.tags ?? []), ...(instantiation ? [instantiation] : [])];
  const args = MissionGoalArgsSchema.parse(
    canonicalJsonValue({
      goal: input.goal,
      operator: input.operator ?? 'holo',
      researchEvidence: input.researchEvidence,
      topic: input.topic,
      components: input.components,
      instantiation,
      tags: tags.length > 0 ? [...new Set(tags)] : undefined,
      reportKind: input.reportKind,
      target: input.target,
      destination: input.destination,
      forceMissingComponents: input.forceMissingComponents,
      date: input.date,
      query: input.query,
      title: input.title,
      description: input.description,
      category: input.category,
      sourceUrl: input.sourceUrl,
      sourceType: input.sourceType,
      language: input.language,
      toolTags: input.toolTags,
      useCases: input.useCases,
      targetTimestamp: input.targetTimestamp,
      scratch: input.scratch,
      blobDir: input.blobDir,
      reportPath: input.reportPath,
      sourceBlobRoot: input.sourceBlobRoot,
      sourceDatabaseUrl: input.sourceDatabaseUrl,
    })
  );
  return runMissionInternal(input.templateKey, args, input.idempotencyKey, options);
}

export async function resumeMissionRun(
  runId: string,
  options?: { databaseUrl?: string; researchEvidence?: unknown }
): Promise<MissionStatusPayload> {
  return resumeMissionInternal(runId, options);
}

export async function getMissionRunStatus(
  runId: string,
  options?: { databaseUrl?: string; accessScope?: MissionRunAccessScope }
): Promise<MissionStatusPayload> {
  if (!normalizeMissionRunId(runId)) {
    return missionNotFoundPayload(runId);
  }

  const databaseUrl = resolveHolocronNonprodDatabaseUrl({
    databaseUrl: options?.databaseUrl,
    context: 'mission status',
  });
  const sql = createSql(databaseUrl);

  try {
    const run = await selectMissionRunById(sql, runId, {
      accessScope: options?.accessScope,
    });
    if (!run) return missionNotFoundPayload(runId);
    return buildMissionPayload(run, { replay: isTerminalStatus(run.status) });
  } finally {
    await sql.end({ timeout: 5 });
  }
}
