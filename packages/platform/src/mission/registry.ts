import { z } from 'zod';
import { EvidenceGateInputSchema } from '../research/evidence-gate.ts';
import {
  BusinessReportContextSchema,
  BusinessReportOutputSchema,
} from '../tools/schemas/business.ts';
import {
  AssimilateContextSchema,
  AssimilateOutputSchema,
  ShopContextSchema,
  ShopOutputSchema,
  SubscriptionsContextSchema,
  SubscriptionsOutputSchema,
  WhatsNewContextSchema,
  WhatsNewOutputSchema,
} from '../tools/schemas/pipeline-templates.ts';
import { missionResearchRetrieveOutputSchema } from '../tools/schemas/research.ts';
import { MissionGoalArgsSchema } from './args.ts';
import { canonicalJsonValue, sha256Hex } from './canonical-json.ts';
import type {
  MissionSchemaRef,
  MissionStageDefinition,
  MissionTemplateDefinition,
} from './contract.ts';

export const MISSION_COMPILER_VERSION = 'mission-compiler@1.0.0';

export type MissionSchemaRegistration = {
  schemaRef: string;
  schemaVersion: number;
  schema: z.ZodType;
  description: string;
};

export type MissionStageRegistration = {
  stageKind: string;
  executorRef: string;
  inputSchema: MissionSchemaRef;
  outputSchema: MissionSchemaRef;
  description: string;
  roleBinding: 'required' | 'optional' | 'forbidden';
  checkpointAllowed: boolean;
};

export type MissionExecutorRegistration = {
  executorRef: string;
  stageKind: string;
  description: string;
};

const missionProbeResultSchema = z
  .object({
    goal: z.string().min(1),
    role: z.string().min(1),
    endpoint: z.string().url(),
    litellmModelId: z.string().min(1),
    modelRevision: z.string().min(1),
    fleetManifestVersion: z.string().min(1),
  })
  .strict();

const missionTestEchoOutputSchema = z
  .object({
    goal: z.string().min(1),
    echo: z.string().min(1),
    probeRole: z.string().min(1),
  })
  .strict();

const missionCheckpointOutputSchema = z
  .object({
    goal: z.string().min(1),
    checkpointKey: z.string().min(1),
    probeRole: z.string().min(1),
  })
  .strict();

const missionTestSigkillOutputSchema = z
  .object({
    goal: z.string().min(1),
    resumed: z.literal(true),
    checkpointKey: z.string().min(1),
  })
  .strict();

const missionTestBudgetOutputSchema = z
  .object({
    goal: z.string().min(1),
    budgetExceeded: z.boolean(),
  })
  .strict();

const missionToolbeltOutputSchema = z
  .object({
    documentId: z.string().uuid(),
    title: z.string().min(1),
    category: z.enum(['libraries', 'cli', 'framework', 'service', 'database', 'tool']),
    sourceUrl: z.string().url(),
    sourceType: z.enum(['github', 'npm', 'pypi', 'website', 'cargo', 'go', 'other']),
    isNew: z.boolean(),
  })
  .strict();

/** D05-05 / CAP-BAK-01 monthly fire-drill mission output (parity artifact pointer). */
const missionFireDrillOutputSchema = z
  .object({
    ok: z.boolean(),
    reportPath: z.string().min(1),
    targetTimestamp: z.string().min(1),
    scratch: z.string().min(1),
    blobDir: z.string().min(1),
    POSTGRES_PARITY_PASS: z.boolean(),
    LEDGER_CHECKSUM_MATCH: z.boolean(),
    BLOB_PARITY_PASS: z.boolean(),
    /** Mission artifact map — AC-2 requires parity-report.json pointer. */
    output_artifacts: z
      .object({
        'parity-report.json': z.string().min(1),
      })
      .strict(),
    exitCode: z.number().int(),
    errors: z.array(z.string()),
    durationMs: z.number().nonnegative(),
  })
  .strict();

// missionResearchRetrieveOutputSchema imported from tools/schemas/research.ts
// (includes optional retrievalMethod / searchMethod for CAP-EMB-01 provenance).

const missionResearchAssayOutputSchema = z
  .object({
    goal: z.string().min(1),
    evidence: EvidenceGateInputSchema,
    instanceId: z.string().min(1),
    modelRevision: z.string().min(1),
    text: z.string(),
  })
  .strict();

const missionResearchChallengeOutputSchema = z
  .object({
    goal: z.string().min(1),
    assayInstanceId: z.string().min(1),
    challengeInstanceId: z.string().min(1),
    evidence: EvidenceGateInputSchema,
    assayText: z.string(),
    challengeText: z.string(),
  })
  .strict();

const missionResearchGateOutputSchema = z
  .object({
    goal: z.string().min(1),
    assayInstanceId: z.string().min(1),
    challengeInstanceId: z.string().min(1),
    evidence: EvidenceGateInputSchema,
    admitted: z.boolean(),
    direction: z.enum(['supporting', 'refuting', 'mixed', 'none']),
    coveredComponents: z.array(z.string()),
    missingComponents: z.array(z.string()),
    reason: z.string(),
    /** Count of components covered by admitted evidence (pipes-1 metrics). */
    componentsCovered: z.number().int().nonnegative(),
    independentSourceCount: z.number().int().nonnegative(),
    admittedEvidenceIds: z.array(z.string()),
    rejectedEvidenceIds: z.array(z.string()),
    executorRef: z.literal('evidence-gate'),
    topic: z.string().optional(),
    instantiation: z
      .enum(['research', 'deepResearch', 'subscriptions-research', 'fulcrum'])
      .optional(),
  })
  .strict();

const missionResearchOutputSchema = missionResearchGateOutputSchema.extend({
  assayInstanceId: z.string().min(1),
  challengeInstanceId: z.string().min(1),
});

export const MISSION_SCHEMAS: readonly MissionSchemaRegistration[] = [
  {
    schemaRef: 'mission.goal',
    schemaVersion: 1,
    schema: MissionGoalArgsSchema,
    description: 'Operator-provided mission goal input.',
  },
  {
    schemaRef: 'mission.probe.result',
    schemaVersion: 1,
    schema: missionProbeResultSchema,
    description: 'Pinned fleet probe output.',
  },
  {
    schemaRef: 'mission.test.echo.output',
    schemaVersion: 1,
    schema: missionTestEchoOutputSchema,
    description: 'Deterministic echo output.',
  },
  {
    schemaRef: 'mission.checkpoint.output',
    schemaVersion: 1,
    schema: missionCheckpointOutputSchema,
    description: 'Deterministic checkpoint output.',
  },
  {
    schemaRef: 'mission.test.sigkill.output',
    schemaVersion: 1,
    schema: missionTestSigkillOutputSchema,
    description: 'Deterministic resumed output.',
  },
  {
    schemaRef: 'mission.test.budget.output',
    schemaVersion: 1,
    schema: missionTestBudgetOutputSchema,
    description: 'Deterministic budget output.',
  },
  {
    schemaRef: 'mission.toolbelt.output',
    schemaVersion: 1,
    schema: missionToolbeltOutputSchema,
    description: 'Durable Toolbelt document created from a validated deep link.',
  },
  {
    schemaRef: 'mission.fire-drill.output',
    schemaVersion: 1,
    schema: missionFireDrillOutputSchema,
    description: 'CAP-BAK-01 fire-drill parity report artifact + pass flags (D05-05).',
  },
  {
    schemaRef: 'mission.research.retrieve.output',
    schemaVersion: 1,
    schema: missionResearchRetrieveOutputSchema,
    description: 'Retrieved evidence handed to extraction.',
  },
  {
    schemaRef: 'mission.research.assay.output',
    schemaVersion: 1,
    schema: missionResearchAssayOutputSchema,
    description: 'Fleet ASSAY output with pinned instance provenance.',
  },
  {
    schemaRef: 'mission.research.challenge.output',
    schemaVersion: 1,
    schema: missionResearchChallengeOutputSchema,
    description: 'Fleet CHALLENGE output with distinct instance provenance.',
  },
  {
    schemaRef: 'mission.research.gate.output',
    schemaVersion: 1,
    schema: missionResearchGateOutputSchema,
    description: 'Pure TypeScript evidence gate output.',
  },
  {
    schemaRef: 'mission.research.output',
    schemaVersion: 1,
    schema: missionResearchOutputSchema,
    description: 'Durable research mission terminal output.',
  },
  {
    schemaRef: 'mission.business.context',
    schemaVersion: 1,
    schema: BusinessReportContextSchema,
    description: 'Accumulating business-report pipeline context.',
  },
  {
    schemaRef: 'mission.business.report',
    schemaVersion: 1,
    schema: BusinessReportOutputSchema,
    description: 'Terminal parameterized business-report output (4 kinds).',
  },
  {
    schemaRef: 'mission.whatsnew.context',
    schemaVersion: 1,
    schema: WhatsNewContextSchema,
    description: 'Accumulating whatsNew daily-briefing context.',
  },
  {
    schemaRef: 'mission.whatsnew.briefing',
    schemaVersion: 1,
    schema: WhatsNewOutputSchema,
    description: 'Terminal daily-briefing output (former whatsNew shape).',
  },
  {
    schemaRef: 'mission.assimilate.context',
    schemaVersion: 1,
    schema: AssimilateContextSchema,
    description: 'Accumulating assimilate repo analysis context.',
  },
  {
    schemaRef: 'mission.assimilate.report',
    schemaVersion: 1,
    schema: AssimilateOutputSchema,
    description: 'Terminal assimilate architecture/patterns/evaluation report.',
  },
  {
    schemaRef: 'mission.shop.context',
    schemaVersion: 1,
    schema: ShopContextSchema,
    description: 'Accumulating shop product search context.',
  },
  {
    schemaRef: 'mission.shop.results',
    schemaVersion: 1,
    schema: ShopOutputSchema,
    description: 'Terminal shop product list with prices/ratings/links.',
  },
  {
    schemaRef: 'mission.subscriptions.context',
    schemaVersion: 1,
    schema: SubscriptionsContextSchema,
    description: 'Accumulating subscriptions sub-workflow + publish context.',
  },
  {
    schemaRef: 'mission.subscriptions.output',
    schemaVersion: 1,
    schema: SubscriptionsOutputSchema,
    description: 'Terminal subscriptions standing mission output with document id.',
  },
] as const;

export const MISSION_EXECUTORS: readonly MissionExecutorRegistration[] = [
  {
    executorRef: 'builtin.fleet-probe@1',
    stageKind: 'fleet.probe@1',
    description: 'Resolve and pin a real fleet role.',
  },
  {
    executorRef: 'builtin.test-echo@1',
    stageKind: 'test.echo@1',
    description: 'Deterministic echo executor.',
  },
  {
    executorRef: 'builtin.test-checkpoint@1',
    stageKind: 'test.checkpoint@1',
    description: 'Deterministic checkpoint executor.',
  },
  {
    executorRef: 'builtin.test-resume@1',
    stageKind: 'test.resume@1',
    description: 'Deterministic resume executor.',
  },
  {
    executorRef: 'builtin.test-consume-budget@1',
    stageKind: 'test.consume-budget@1',
    description: 'Real fleet-backed budget consumer executor.',
  },
  {
    executorRef: 'builtin.toolbelt-commit@1',
    stageKind: 'toolbelt.commit@1',
    description: 'Atomically publish a source-backed Toolbelt document.',
  },
  {
    executorRef: 'builtin.research-plan@1',
    stageKind: 'research.plan@1',
    description: 'Durable PLAN phase with real fleet role resolution.',
  },
  {
    executorRef: 'builtin.research-retrieve@1',
    stageKind: 'research.retrieve@1',
    description: 'Durable RETRIEVE phase.',
  },
  {
    executorRef: 'builtin.research-extract@1',
    stageKind: 'research.extract@1',
    description: 'Durable EXTRACT phase.',
  },
  {
    executorRef: 'builtin.research-assay@1',
    stageKind: 'research.assay@1',
    description: 'Real fleet ASSAY model stage.',
  },
  {
    executorRef: 'builtin.research-challenge@1',
    stageKind: 'research.challenge@1',
    description: 'Real fleet CHALLENGE model stage.',
  },
  {
    executorRef: 'builtin.research-ground@1',
    stageKind: 'research.ground@1',
    description:
      'Honest corpus grounding: provenance grade, judged entailment, corpus-only disconfirmation.',
  },
  {
    executorRef: 'evidence-gate',
    stageKind: 'research.gate@1',
    description: 'Pure TypeScript evidence gate stage (deterministic admission).',
  },
  {
    // Backward-compat alias for Sprint 17 fixtures that still name the gate executor.
    executorRef: 'builtin.research-gate@1',
    stageKind: 'research.gate@1',
    description: 'Alias of evidence-gate (deprecated name).',
  },
  {
    executorRef: 'builtin.research-commit@1',
    stageKind: 'research.commit@1',
    description: 'Research terminal output stage.',
  },
  {
    executorRef: 'builtin.business-plan@1',
    stageKind: 'business.plan@1',
    description: 'Business-report PLAN with real fleet role health probe.',
  },
  {
    executorRef: 'builtin.business-component-validate@1',
    stageKind: 'business.component-validate@1',
    description: 'Validate required components per report kind before reasoning.',
  },
  {
    executorRef: 'builtin.business-checkpoint@1',
    stageKind: 'business.checkpoint@1',
    description: 'Durable checkpoint before/after business-report reasoning.',
  },
  {
    executorRef: 'builtin.business-assay@1',
    stageKind: 'business.assay@1',
    description: 'Fleet ASSAY reasoning for business-report draft.',
  },
  {
    executorRef: 'builtin.business-challenge@1',
    stageKind: 'business.challenge@1',
    description: 'Fleet CHALLENGE reasoning (distinct role from ASSAY).',
  },
  {
    executorRef: 'builtin.business-commit@1',
    stageKind: 'business.commit@1',
    description: 'Assemble terminal business-report output.',
  },
  // ── pipes-3 whatsnew ───────────────────────────────────────────────────
  {
    executorRef: 'builtin.whatsnew-plan@1',
    stageKind: 'whatsnew.plan@1',
    description: 'whatsNew PLAN with real fleet role health probe.',
  },
  {
    executorRef: 'builtin.whatsnew-gather@1',
    stageKind: 'whatsnew.gather@1',
    description: 'Gather daily-briefing headlines/summaries/links.',
  },
  {
    executorRef: 'builtin.whatsnew-assay@1',
    stageKind: 'whatsnew.assay@1',
    description: 'Fleet ASSAY for daily briefing synthesis.',
  },
  {
    executorRef: 'builtin.whatsnew-commit@1',
    stageKind: 'whatsnew.commit@1',
    description: 'Commit terminal daily-briefing document.',
  },
  // ── pipes-3 assimilate ─────────────────────────────────────────────────
  {
    executorRef: 'builtin.assimilate-plan@1',
    stageKind: 'assimilate.plan@1',
    description: 'assimilate PLAN with real fleet role health probe.',
  },
  {
    executorRef: 'builtin.assimilate-gather@1',
    stageKind: 'assimilate.gather@1',
    description: 'Gather architecture/patterns/evaluation for a repo.',
  },
  {
    executorRef: 'builtin.assimilate-assay@1',
    stageKind: 'assimilate.assay@1',
    description: 'Fleet ASSAY for assimilation report.',
  },
  {
    executorRef: 'builtin.assimilate-commit@1',
    stageKind: 'assimilate.commit@1',
    description: 'Commit terminal assimilate report.',
  },
  // ── pipes-3 shop ───────────────────────────────────────────────────────
  {
    executorRef: 'builtin.shop-plan@1',
    stageKind: 'shop.plan@1',
    description: 'shop PLAN with real fleet role health probe.',
  },
  {
    executorRef: 'builtin.shop-gather@1',
    stageKind: 'shop.gather@1',
    description: 'Gather product list with prices/ratings/links.',
  },
  {
    executorRef: 'builtin.shop-assay@1',
    stageKind: 'shop.assay@1',
    description: 'Fleet ASSAY for shop results ranking notes.',
  },
  {
    executorRef: 'builtin.shop-commit@1',
    stageKind: 'shop.commit@1',
    description: 'Commit terminal shop product list.',
  },
  // ── pipes-3 subscriptions ──────────────────────────────────────────────
  {
    executorRef: 'builtin.subscriptions-plan@1',
    stageKind: 'subscriptions.plan@1',
    description: 'subscriptions PLAN with real fleet role health probe.',
  },
  {
    executorRef: 'subworkflow:evidence-research',
    stageKind: 'subscriptions.subworkflow@1',
    description: 'Invoke evidence-research as a sub-workflow (template reference).',
  },
  {
    executorRef: 'builtin.subscriptions-checkpoint@1',
    stageKind: 'subscriptions.checkpoint@1',
    description: 'Checkpoint after research sub-workflow.',
  },
  {
    executorRef: 'builtin.subscriptions-publish@1',
    stageKind: 'subscriptions.publish@1',
    description: 'Idempotent document publish with source_run_id.',
  },
  {
    executorRef: 'builtin.subscriptions-commit@1',
    stageKind: 'subscriptions.commit@1',
    description: 'Commit terminal subscriptions output.',
  },
  // ── D05-05 fire-drill-monthly (ops / CAP-BAK-01) ────────────────────────
  {
    executorRef: 'builtin.fire-drill-execute@1',
    stageKind: 'fire-drill.execute@1',
    description: 'Run holo restore:fire-drill and fail closed on any PARITY_PASS=false.',
  },
] as const;

export const MISSION_STAGES: readonly MissionStageRegistration[] = [
  {
    stageKind: 'fleet.probe@1',
    executorRef: 'builtin.fleet-probe@1',
    inputSchema: { schemaRef: 'mission.goal', schemaVersion: 1 },
    outputSchema: { schemaRef: 'mission.probe.result', schemaVersion: 1 },
    description: 'Real resolveModel(role) probe stage.',
    roleBinding: 'required',
    checkpointAllowed: false,
  },
  {
    stageKind: 'test.echo@1',
    executorRef: 'builtin.test-echo@1',
    inputSchema: { schemaRef: 'mission.probe.result', schemaVersion: 1 },
    outputSchema: { schemaRef: 'mission.test.echo.output', schemaVersion: 1 },
    description: 'Deterministic echo stage.',
    roleBinding: 'forbidden',
    checkpointAllowed: false,
  },
  {
    stageKind: 'test.checkpoint@1',
    executorRef: 'builtin.test-checkpoint@1',
    inputSchema: { schemaRef: 'mission.probe.result', schemaVersion: 1 },
    outputSchema: { schemaRef: 'mission.checkpoint.output', schemaVersion: 1 },
    description: 'Deterministic checkpoint stage.',
    roleBinding: 'forbidden',
    checkpointAllowed: true,
  },
  {
    stageKind: 'test.resume@1',
    executorRef: 'builtin.test-resume@1',
    inputSchema: { schemaRef: 'mission.checkpoint.output', schemaVersion: 1 },
    outputSchema: { schemaRef: 'mission.test.sigkill.output', schemaVersion: 1 },
    description: 'Deterministic resume stage.',
    roleBinding: 'forbidden',
    checkpointAllowed: false,
  },
  {
    stageKind: 'test.consume-budget@1',
    executorRef: 'builtin.test-consume-budget@1',
    inputSchema: { schemaRef: 'mission.probe.result', schemaVersion: 1 },
    outputSchema: { schemaRef: 'mission.test.budget.output', schemaVersion: 1 },
    description: 'Real token-consuming budget stage.',
    roleBinding: 'optional',
    checkpointAllowed: false,
  },
  {
    stageKind: 'toolbelt.commit@1',
    executorRef: 'builtin.toolbelt-commit@1',
    inputSchema: { schemaRef: 'mission.probe.result', schemaVersion: 1 },
    outputSchema: { schemaRef: 'mission.toolbelt.output', schemaVersion: 1 },
    description: 'Idempotent Toolbelt document publish from deep-link metadata.',
    roleBinding: 'forbidden',
    checkpointAllowed: false,
  },
  {
    stageKind: 'research.plan@1',
    executorRef: 'builtin.research-plan@1',
    inputSchema: { schemaRef: 'mission.goal', schemaVersion: 1 },
    outputSchema: { schemaRef: 'mission.probe.result', schemaVersion: 1 },
    description: 'PLAN phase with real fleet probe.',
    roleBinding: 'required',
    checkpointAllowed: true,
  },
  {
    stageKind: 'research.retrieve@1',
    executorRef: 'builtin.research-retrieve@1',
    inputSchema: { schemaRef: 'mission.probe.result', schemaVersion: 1 },
    outputSchema: { schemaRef: 'mission.research.retrieve.output', schemaVersion: 1 },
    description: 'RETRIEVE phase persists retrieved evidence.',
    roleBinding: 'forbidden',
    checkpointAllowed: true,
  },
  {
    stageKind: 'research.extract@1',
    executorRef: 'builtin.research-extract@1',
    inputSchema: { schemaRef: 'mission.research.retrieve.output', schemaVersion: 1 },
    outputSchema: { schemaRef: 'mission.research.retrieve.output', schemaVersion: 1 },
    description: 'EXTRACT phase persists the extracted evidence boundary.',
    roleBinding: 'forbidden',
    checkpointAllowed: true,
  },
  {
    stageKind: 'research.assay@1',
    executorRef: 'builtin.research-assay@1',
    inputSchema: { schemaRef: 'mission.research.retrieve.output', schemaVersion: 1 },
    outputSchema: { schemaRef: 'mission.research.assay.output', schemaVersion: 1 },
    description: 'ASSAY generation on the bound fleet role.',
    roleBinding: 'required',
    checkpointAllowed: true,
  },
  {
    stageKind: 'research.challenge@1',
    executorRef: 'builtin.research-challenge@1',
    inputSchema: { schemaRef: 'mission.research.assay.output', schemaVersion: 1 },
    outputSchema: { schemaRef: 'mission.research.challenge.output', schemaVersion: 1 },
    description: 'CHALLENGE generation on a distinct bound fleet role.',
    roleBinding: 'required',
    checkpointAllowed: true,
  },
  {
    stageKind: 'research.ground@1',
    executorRef: 'builtin.research-ground@1',
    inputSchema: { schemaRef: 'mission.research.challenge.output', schemaVersion: 1 },
    outputSchema: { schemaRef: 'mission.research.challenge.output', schemaVersion: 1 },
    description:
      'Honest corpus grounding: provenance grade, judged entailment, corpus-only disconfirmation.',
    roleBinding: 'required',
    checkpointAllowed: true,
  },
  {
    stageKind: 'research.gate@1',
    executorRef: 'evidence-gate',
    inputSchema: { schemaRef: 'mission.research.challenge.output', schemaVersion: 1 },
    outputSchema: { schemaRef: 'mission.research.gate.output', schemaVersion: 1 },
    description: 'Deterministic evidence admission stage; no model call.',
    roleBinding: 'forbidden',
    checkpointAllowed: true,
  },
  {
    stageKind: 'research.commit@1',
    executorRef: 'builtin.research-commit@1',
    inputSchema: { schemaRef: 'mission.research.gate.output', schemaVersion: 1 },
    outputSchema: { schemaRef: 'mission.research.output', schemaVersion: 1 },
    description: 'Terminal research output stage.',
    roleBinding: 'forbidden',
    checkpointAllowed: true,
  },
  {
    stageKind: 'business.plan@1',
    executorRef: 'builtin.business-plan@1',
    inputSchema: { schemaRef: 'mission.goal', schemaVersion: 1 },
    outputSchema: { schemaRef: 'mission.probe.result', schemaVersion: 1 },
    description: 'PLAN phase: fleet health probe for business-report.',
    roleBinding: 'required',
    checkpointAllowed: false,
  },
  {
    stageKind: 'business.component-validate@1',
    executorRef: 'builtin.business-component-validate@1',
    inputSchema: { schemaRef: 'mission.probe.result', schemaVersion: 1 },
    outputSchema: { schemaRef: 'mission.business.context', schemaVersion: 1 },
    description: 'Component validation per report kind (fails closed if missing).',
    roleBinding: 'forbidden',
    checkpointAllowed: false,
  },
  {
    stageKind: 'business.checkpoint@1',
    executorRef: 'builtin.business-checkpoint@1',
    inputSchema: { schemaRef: 'mission.business.context', schemaVersion: 1 },
    outputSchema: { schemaRef: 'mission.business.context', schemaVersion: 1 },
    description: 'Checkpoint barrier around fleet reasoning.',
    roleBinding: 'forbidden',
    checkpointAllowed: true,
  },
  {
    stageKind: 'business.assay@1',
    executorRef: 'builtin.business-assay@1',
    inputSchema: { schemaRef: 'mission.business.context', schemaVersion: 1 },
    outputSchema: { schemaRef: 'mission.business.context', schemaVersion: 1 },
    description: 'ASSAY generation on the bound fleet role (divergent).',
    roleBinding: 'required',
    checkpointAllowed: true,
  },
  {
    stageKind: 'business.challenge@1',
    executorRef: 'builtin.business-challenge@1',
    inputSchema: { schemaRef: 'mission.business.context', schemaVersion: 1 },
    outputSchema: { schemaRef: 'mission.business.context', schemaVersion: 1 },
    description: 'CHALLENGE generation on a distinct fleet role (convergent).',
    roleBinding: 'required',
    checkpointAllowed: true,
  },
  {
    stageKind: 'business.commit@1',
    executorRef: 'builtin.business-commit@1',
    inputSchema: { schemaRef: 'mission.business.context', schemaVersion: 1 },
    outputSchema: { schemaRef: 'mission.business.report', schemaVersion: 1 },
    description: 'Terminal business-report commit.',
    roleBinding: 'forbidden',
    checkpointAllowed: false,
  },
  // whatsnew
  {
    stageKind: 'whatsnew.plan@1',
    executorRef: 'builtin.whatsnew-plan@1',
    inputSchema: { schemaRef: 'mission.goal', schemaVersion: 1 },
    outputSchema: { schemaRef: 'mission.probe.result', schemaVersion: 1 },
    description: 'PLAN phase: fleet health probe for whatsNew.',
    roleBinding: 'required',
    checkpointAllowed: false,
  },
  {
    stageKind: 'whatsnew.gather@1',
    executorRef: 'builtin.whatsnew-gather@1',
    inputSchema: { schemaRef: 'mission.probe.result', schemaVersion: 1 },
    outputSchema: { schemaRef: 'mission.whatsnew.context', schemaVersion: 1 },
    description: 'Gather headlines/summaries/links for daily briefing.',
    roleBinding: 'forbidden',
    checkpointAllowed: true,
  },
  {
    stageKind: 'whatsnew.assay@1',
    executorRef: 'builtin.whatsnew-assay@1',
    inputSchema: { schemaRef: 'mission.whatsnew.context', schemaVersion: 1 },
    outputSchema: { schemaRef: 'mission.whatsnew.context', schemaVersion: 1 },
    description: 'Fleet ASSAY for daily briefing.',
    roleBinding: 'required',
    checkpointAllowed: true,
  },
  {
    stageKind: 'whatsnew.commit@1',
    executorRef: 'builtin.whatsnew-commit@1',
    inputSchema: { schemaRef: 'mission.whatsnew.context', schemaVersion: 1 },
    outputSchema: { schemaRef: 'mission.whatsnew.briefing', schemaVersion: 1 },
    description: 'Terminal whatsNew commit.',
    roleBinding: 'forbidden',
    checkpointAllowed: false,
  },
  // assimilate
  {
    stageKind: 'assimilate.plan@1',
    executorRef: 'builtin.assimilate-plan@1',
    inputSchema: { schemaRef: 'mission.goal', schemaVersion: 1 },
    outputSchema: { schemaRef: 'mission.probe.result', schemaVersion: 1 },
    description: 'PLAN phase: fleet health probe for assimilate.',
    roleBinding: 'required',
    checkpointAllowed: false,
  },
  {
    stageKind: 'assimilate.gather@1',
    executorRef: 'builtin.assimilate-gather@1',
    inputSchema: { schemaRef: 'mission.probe.result', schemaVersion: 1 },
    outputSchema: { schemaRef: 'mission.assimilate.context', schemaVersion: 1 },
    description: 'Gather architecture/patterns/evaluation.',
    roleBinding: 'forbidden',
    checkpointAllowed: true,
  },
  {
    stageKind: 'assimilate.assay@1',
    executorRef: 'builtin.assimilate-assay@1',
    inputSchema: { schemaRef: 'mission.assimilate.context', schemaVersion: 1 },
    outputSchema: { schemaRef: 'mission.assimilate.context', schemaVersion: 1 },
    description: 'Fleet ASSAY for assimilate.',
    roleBinding: 'required',
    checkpointAllowed: true,
  },
  {
    stageKind: 'assimilate.commit@1',
    executorRef: 'builtin.assimilate-commit@1',
    inputSchema: { schemaRef: 'mission.assimilate.context', schemaVersion: 1 },
    outputSchema: { schemaRef: 'mission.assimilate.report', schemaVersion: 1 },
    description: 'Terminal assimilate commit.',
    roleBinding: 'forbidden',
    checkpointAllowed: false,
  },
  // shop
  {
    stageKind: 'shop.plan@1',
    executorRef: 'builtin.shop-plan@1',
    inputSchema: { schemaRef: 'mission.goal', schemaVersion: 1 },
    outputSchema: { schemaRef: 'mission.probe.result', schemaVersion: 1 },
    description: 'PLAN phase: fleet health probe for shop.',
    roleBinding: 'required',
    checkpointAllowed: false,
  },
  {
    stageKind: 'shop.gather@1',
    executorRef: 'builtin.shop-gather@1',
    inputSchema: { schemaRef: 'mission.probe.result', schemaVersion: 1 },
    outputSchema: { schemaRef: 'mission.shop.context', schemaVersion: 1 },
    description: 'Gather products with prices/ratings/links.',
    roleBinding: 'forbidden',
    checkpointAllowed: true,
  },
  {
    stageKind: 'shop.assay@1',
    executorRef: 'builtin.shop-assay@1',
    inputSchema: { schemaRef: 'mission.shop.context', schemaVersion: 1 },
    outputSchema: { schemaRef: 'mission.shop.context', schemaVersion: 1 },
    description: 'Fleet ASSAY for shop.',
    roleBinding: 'required',
    checkpointAllowed: true,
  },
  {
    stageKind: 'shop.commit@1',
    executorRef: 'builtin.shop-commit@1',
    inputSchema: { schemaRef: 'mission.shop.context', schemaVersion: 1 },
    outputSchema: { schemaRef: 'mission.shop.results', schemaVersion: 1 },
    description: 'Terminal shop commit.',
    roleBinding: 'forbidden',
    checkpointAllowed: false,
  },
  // subscriptions
  {
    stageKind: 'subscriptions.plan@1',
    executorRef: 'builtin.subscriptions-plan@1',
    inputSchema: { schemaRef: 'mission.goal', schemaVersion: 1 },
    outputSchema: { schemaRef: 'mission.probe.result', schemaVersion: 1 },
    description: 'PLAN phase: fleet health probe for subscriptions.',
    roleBinding: 'required',
    checkpointAllowed: false,
  },
  {
    stageKind: 'subscriptions.subworkflow@1',
    executorRef: 'subworkflow:evidence-research',
    inputSchema: { schemaRef: 'mission.probe.result', schemaVersion: 1 },
    outputSchema: { schemaRef: 'mission.subscriptions.context', schemaVersion: 1 },
    description: 'Sub-workflow call to evidence-research template.',
    roleBinding: 'forbidden',
    checkpointAllowed: true,
  },
  {
    stageKind: 'subscriptions.checkpoint@1',
    executorRef: 'builtin.subscriptions-checkpoint@1',
    inputSchema: { schemaRef: 'mission.subscriptions.context', schemaVersion: 1 },
    outputSchema: { schemaRef: 'mission.subscriptions.context', schemaVersion: 1 },
    description: 'Checkpoint after sub-workflow.',
    roleBinding: 'forbidden',
    checkpointAllowed: true,
  },
  {
    stageKind: 'subscriptions.publish@1',
    executorRef: 'builtin.subscriptions-publish@1',
    inputSchema: { schemaRef: 'mission.subscriptions.context', schemaVersion: 1 },
    outputSchema: { schemaRef: 'mission.subscriptions.context', schemaVersion: 1 },
    description: 'Idempotent document publish.',
    roleBinding: 'forbidden',
    checkpointAllowed: true,
  },
  {
    stageKind: 'subscriptions.commit@1',
    executorRef: 'builtin.subscriptions-commit@1',
    inputSchema: { schemaRef: 'mission.subscriptions.context', schemaVersion: 1 },
    outputSchema: { schemaRef: 'mission.subscriptions.output', schemaVersion: 1 },
    description: 'Terminal subscriptions commit.',
    roleBinding: 'forbidden',
    checkpointAllowed: false,
  },
  // D05-05 fire-drill-monthly
  {
    stageKind: 'fire-drill.execute@1',
    executorRef: 'builtin.fire-drill-execute@1',
    inputSchema: { schemaRef: 'mission.goal', schemaVersion: 1 },
    outputSchema: { schemaRef: 'mission.fire-drill.output', schemaVersion: 1 },
    description:
      'Execute CAP-BAK-01 fire drill (holo restore:fire-drill); emit parity-report.json; fail if any PARITY_PASS is false.',
    roleBinding: 'forbidden',
    checkpointAllowed: false,
  },
] as const;

function schemaKey(value: MissionSchemaRef): string {
  return `${value.schemaRef}@${value.schemaVersion}`;
}

const schemaMap = new Map(MISSION_SCHEMAS.map((schema) => [schemaKey(schema), schema]));
const executorMap = new Map(MISSION_EXECUTORS.map((executor) => [executor.executorRef, executor]));
const stageMap = new Map(MISSION_STAGES.map((stage) => [stage.stageKind, stage]));

export function getMissionSchemaRegistration(
  schemaRef: MissionSchemaRef
): MissionSchemaRegistration | null {
  return schemaMap.get(schemaKey(schemaRef)) ?? null;
}

export function getMissionExecutorRegistration(
  executorRef: string
): MissionExecutorRegistration | null {
  return executorMap.get(executorRef) ?? null;
}

export function getMissionStageRegistration(stageKind: string): MissionStageRegistration | null {
  return stageMap.get(stageKind) ?? null;
}

export function assertRegisteredSchema(schemaRef: MissionSchemaRef): MissionSchemaRegistration {
  const registration = getMissionSchemaRegistration(schemaRef);
  if (!registration) {
    throw new Error(
      `unknown or unregistered mission schema: ${schemaRef.schemaRef}@${schemaRef.schemaVersion}`
    );
  }
  return registration;
}

export function assertRegisteredExecutor(executorRef: string): MissionExecutorRegistration {
  const registration = getMissionExecutorRegistration(executorRef);
  if (!registration) {
    throw new Error(`unknown or unregistered mission executor: ${executorRef}`);
  }
  return registration;
}

export function assertRegisteredStage(stageKind: string): MissionStageRegistration {
  const registration = getMissionStageRegistration(stageKind);
  if (!registration) {
    throw new Error(`unknown or unregistered mission stage: ${stageKind}`);
  }
  return registration;
}

function registrySchemaSnapshot() {
  return MISSION_SCHEMAS.map((schema) => ({
    schemaRef: schema.schemaRef,
    schemaVersion: schema.schemaVersion,
    description: schema.description,
  }));
}

function registryExecutorSnapshot() {
  return MISSION_EXECUTORS.map((executor) => ({
    executorRef: executor.executorRef,
    stageKind: executor.stageKind,
    description: executor.description,
  }));
}

function registryStageSnapshot() {
  return MISSION_STAGES.map((stage) => ({
    stageKind: stage.stageKind,
    executorRef: stage.executorRef,
    inputSchema: stage.inputSchema,
    outputSchema: stage.outputSchema,
    description: stage.description,
    roleBinding: stage.roleBinding,
    checkpointAllowed: stage.checkpointAllowed,
  }));
}

export function snapshotMissionRegistry() {
  return canonicalJsonValue({
    compilerVersion: MISSION_COMPILER_VERSION,
    schemas: registrySchemaSnapshot(),
    executors: registryExecutorSnapshot(),
    stages: registryStageSnapshot(),
  });
}

export function missionRegistrySnapshotHash(): string {
  return sha256Hex(snapshotMissionRegistry());
}

export function assertNoUnsupportedToolGrants(definition: MissionTemplateDefinition): void {
  if (definition.toolGrants.length > 0) {
    throw new Error('tool grants are not registered for mission DSL v1');
  }
}

export function assertUniqueStageIds(stageGraph: readonly MissionStageDefinition[]): void {
  const seen = new Set<string>();
  for (const stage of stageGraph) {
    if (seen.has(stage.id)) {
      throw new Error(`duplicate stage id in mission template: ${stage.id}`);
    }
    seen.add(stage.id);
  }
}
