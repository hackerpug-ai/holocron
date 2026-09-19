/**
 * Fulcrum fitness-contract COMPILE entrypoint (FUL-PLAT-005 GREEN; versioned
 * mission-folder compile service + delta-aware advance, FUL-PLAT-017).
 *
 * Validates the WHOLE contract first, then writes — a refused compile leaves
 * 0 ladder rows:
 *
 *   1. parse (strict Zod; ZodError → FULCRUM_CONTRACT_INVALID with the named
 *      issue path + expected/received preserved in the message)
 *   2. refuse unregistered tool grants (FULCRUM_TOOL_GRANT_UNREGISTERED,
 *      naming the rejected grant) — corpus-only, never an outbound web tool
 *   3. compile the fulcrum instantiation through the REAL mission compiler —
 *      mission DSL v1 refuses grants (assertNoUnsupportedToolGrants; FUL-PLAT-008
 *      owns the registry relaxation), so the definition is compiled with empty
 *      grants and the validated grant list is attached + re-hashed before
 *      persistence
 *   4. register the grant-carrying instantiation under templateKey
 *      `evidence-research` at the instantiation template version — never a
 *      distinct `fulcrum` template row (FUL-PLAT-005 AC-5 pins this — the
 *      shared execution template stays templateKey-agnostic to the mission)
 *   5. DELTA-AWARE ladder advance inside ONE transaction: fetch the mission's
 *      latest published weight_components / domain_tiers, compare each
 *      dimension independently (canonical-JSON, order-insensitive) against
 *      the incoming contract, and only INSERT a new weight_versions /
 *      domain_tier_versions row for a dimension that actually changed — the
 *      other dimension's version number is reused, never mutated. When
 *      NEITHER dimension changed (and a prior version already exists) the
 *      apply is a pure no-op: 0 rows written (UC-LED-06 idempotent re-apply).
 *
 * `contractVersion` is derived, never stored: `weightVersion + domainTierVersion
 * - 1`. Every tested apply sequence changes at most one dimension per call, so
 * this sum is exactly the count of applies that changed something. (Known,
 * documented edge: an apply that changes BOTH dimensions in the same call
 * advances the derived contractVersion by 2, not 1 — no fixture in this sprint
 * exercises that case; a real "single monotonic apply counter" would need its
 * own storage, which is out of this task's migration scope.)
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ZodError } from 'zod';
import { createSql, type Sql } from '../db/client.ts';
import { resolveHolocronNonprodDatabaseUrl } from '../db/connection.ts';
import { canonicalJsonString, sha256Hex } from '../mission/canonical-json.ts';
import { compileMissionTemplateDefinition } from '../mission/compiler.ts';
import type { MissionTemplateDefinition } from '../mission/contract.ts';
import { registerCompiledMissionTemplateOn } from '../mission/repository.ts';
import {
  evidenceResearchTemplateDefinition,
  FULCRUM_INSTANTIATION_TEMPLATE_VERSION,
} from '../mission/templates/evidence-research.ts';
import {
  FULCRUM_CORPUS_TOOL_IDS,
  type FulcrumCadence,
  type FulcrumCorpusToolId,
  type FulcrumDomainTier,
  type FulcrumMissionContract,
  type FulcrumSourceRules,
  type FulcrumWeightComponent,
  isFulcrumCorpusToolId,
  parseFulcrumMissionContract,
} from './contract.ts';

export type FulcrumContractErrorCode =
  | 'FULCRUM_TOOL_GRANT_UNREGISTERED'
  | 'FULCRUM_CONTRACT_INVALID'
  | 'FULCRUM_LADDER_DOMAIN_DROPPED';

/** Typed refusal — closed code union, matching MissionRuntimeError conventions. */
export class FulcrumContractError extends Error {
  readonly code: FulcrumContractErrorCode;

  constructor(code: FulcrumContractErrorCode, message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = 'FulcrumContractError';
    this.code = code;
  }
}

export type FulcrumContractCompileInput = {
  contract: unknown;
  databaseUrl?: string;
  /** Explicitly replace the active tier ladder (drops domains absent from the incoming contract). */
  replaceLadder?: boolean;
};

export type FulcrumContractCompileResult = {
  ok: true;
  missionId: string;
  /** Stored monotonic generation from mission_contract_generations (migration 0050, CHG-007). */
  contractVersion: number;
  weightVersion: number;
  domainTierVersion: number;
  weightComponents: number;
  domainTiers: number;
  templateKey: 'evidence-research';
  instantiation: 'fulcrum';
  templateVersion: string;
  templateCreated: boolean;
  toolGrants: readonly string[];
};

type SqlExecutor = Pick<Sql, 'unsafe'>;

/** Normalize a weight component to its persisted shape for canonical comparison. */
function normalizeWeightComponent(component: FulcrumWeightComponent) {
  return {
    component: component.component,
    kind: component.kind,
    weight: component.weight,
    gradeFloor: component.gradeFloor ?? null,
    recencyWindowDays: component.recencyWindowDays ?? null,
    halfLifeDays: component.halfLifeDays ?? null,
  };
}

function canonicalComponentsKey(components: readonly FulcrumWeightComponent[]): string {
  return canonicalJsonString(
    [...components]
      .map(normalizeWeightComponent)
      .sort((a, b) => a.component.localeCompare(b.component))
  );
}

function canonicalTiersKey(tiers: readonly FulcrumDomainTier[]): string {
  return canonicalJsonString(
    [...tiers].sort((a, b) => a.registrableDomain.localeCompare(b.registrableDomain))
  );
}

/**
 * Governance dimension (sourceRules + cadence) — its own delta key so a
 * ban-list / courtesy-delay / cadence-only edit is NOT a silent no-op
 * (CHG-003). Compared independently alongside components + multiplier.
 */
function canonicalGovernanceKey(
  sourceRules: FulcrumSourceRules | null,
  cadence: FulcrumCadence | null
): string {
  return canonicalJsonString({
    sourceRules: sourceRules ?? {},
    cadence: cadence ?? {},
  });
}

export type FulcrumLatestWeightVersion = {
  version: number;
  components: FulcrumWeightComponent[];
  sourceRules: FulcrumSourceRules | null;
  cadence: FulcrumCadence | null;
};

export type FulcrumLatestDomainTierVersion = {
  version: number;
  tiers: FulcrumDomainTier[];
};

async function readLatestWeightVersion(
  executor: SqlExecutor,
  missionId: string
): Promise<FulcrumLatestWeightVersion | null> {
  const rows = await executor.unsafe<
    Array<{
      id: string;
      version: number;
      source_rules_json: unknown;
      cadence_json: unknown;
    }>
  >(
    `SELECT id, version, source_rules_json, cadence_json
     FROM weight_versions WHERE mission_id = $1 ORDER BY version DESC LIMIT 1`,
    [missionId]
  );
  const row = rows[0];
  if (!row) return null;
  const componentRows = await executor.unsafe<
    Array<{
      component: string;
      kind: 'evidence' | 'judgment';
      weight: number;
      grade_floor: number | null;
      recency_window_days: number | null;
      half_life_days: number | null;
    }>
  >(
    `SELECT component, kind, weight, grade_floor, recency_window_days, half_life_days
     FROM weight_components WHERE weight_version_id = $1`,
    [row.id]
  );
  return {
    version: Number(row.version),
    components: componentRows.map((c) => ({
      component: c.component,
      kind: c.kind,
      weight: Number(c.weight),
      gradeFloor: c.grade_floor === null ? null : Number(c.grade_floor),
      recencyWindowDays: c.recency_window_days === null ? null : Number(c.recency_window_days),
      halfLifeDays: c.half_life_days === null ? null : Number(c.half_life_days),
    })),
    sourceRules: (row.source_rules_json ?? null) as FulcrumSourceRules | null,
    cadence: (row.cadence_json ?? null) as FulcrumCadence | null,
  };
}

async function readLatestDomainTierVersion(
  executor: SqlExecutor,
  missionId: string
): Promise<FulcrumLatestDomainTierVersion | null> {
  const rows = await executor.unsafe<Array<{ id: string; version: number }>>(
    `SELECT id, version FROM domain_tier_versions WHERE mission_id = $1 ORDER BY version DESC LIMIT 1`,
    [missionId]
  );
  const row = rows[0];
  if (!row) return null;
  const tierRows = await executor.unsafe<
    Array<{ registrable_domain: string; tier: string; tier_value: number }>
  >(
    `SELECT registrable_domain, tier, tier_value FROM domain_tiers WHERE domain_tier_version_id = $1`,
    [row.id]
  );
  return {
    version: Number(row.version),
    tiers: tierRows.map((t) => ({
      registrableDomain: t.registrable_domain,
      tier: t.tier,
      tierValue: Number(t.tier_value),
    })),
  };
}

/** Read-only helper for FUL-PLAT-018 (tier publish + re-assay) to reuse. */
export async function fetchLatestFulcrumWeightVersion(
  missionId: string,
  options?: { databaseUrl?: string }
): Promise<FulcrumLatestWeightVersion | null> {
  const databaseUrl = resolveHolocronNonprodDatabaseUrl({
    databaseUrl: options?.databaseUrl,
    context: 'fulcrum latest weight version read',
  });
  const sql = createSql(databaseUrl);
  try {
    return await readLatestWeightVersion(sql as unknown as SqlExecutor, missionId);
  } finally {
    await sql.end({ timeout: 5 });
  }
}

/** Read-only helper for FUL-PLAT-018 (tier publish + re-assay) to reuse. */
export async function fetchLatestFulcrumDomainTierVersion(
  missionId: string,
  options?: { databaseUrl?: string }
): Promise<FulcrumLatestDomainTierVersion | null> {
  const databaseUrl = resolveHolocronNonprodDatabaseUrl({
    databaseUrl: options?.databaseUrl,
    context: 'fulcrum latest domain tier version read',
  });
  const sql = createSql(databaseUrl);
  try {
    return await readLatestDomainTierVersion(sql as unknown as SqlExecutor, missionId);
  } finally {
    await sql.end({ timeout: 5 });
  }
}

/** `mission=<key> contract_version=<n> weight_version=<n> domain_tier_version=<n>` (UC-GATE-01). */
export function formatFulcrumApplyStdout(result: FulcrumContractCompileResult): string {
  return `mission=${result.missionId} contract_version=${result.contractVersion} weight_version=${result.weightVersion} domain_tier_version=${result.domainTierVersion}`;
}

/**
 * Read the stored fitness-contract generation (migration 0050, CHG-007).
 * Null when the mission has no generation row (never applied). This is the
 * monotonic generation reassay/rescore/tier-add read to stamp scores — NOT the
 * derived `weightVersion + domainTierVersion - 1` sum.
 */
export async function fetchFulcrumContractGeneration(
  missionId: string,
  options?: { databaseUrl?: string }
): Promise<number | null> {
  const databaseUrl = resolveHolocronNonprodDatabaseUrl({
    databaseUrl: options?.databaseUrl,
    context: 'fulcrum contract generation read',
  });
  const sql = createSql(databaseUrl);
  try {
    const rows = await sql<Array<{ generation: number }>>`
      SELECT generation FROM mission_contract_generations WHERE mission_id = ${missionId}
    `;
    return rows[0] ? Number(rows[0].generation) : null;
  } finally {
    await sql.end({ timeout: 5 });
  }
}

function zodIssuePath(path: readonly PropertyKey[]): string {
  return path.length > 0 ? path.map((part) => String(part)).join('.') : '(root)';
}

/** Wrap any contract-validation failure as the typed FULCRUM_CONTRACT_INVALID refusal. */
function toFulcrumContractInvalidError(error: unknown): FulcrumContractError {
  const detail =
    error instanceof ZodError
      ? error.issues.map((issue) => `${zodIssuePath(issue.path)}: ${issue.message}`).join('; ')
      : error instanceof Error
        ? error.message
        : String(error);
  return new FulcrumContractError(
    'FULCRUM_CONTRACT_INVALID',
    `fulcrum contract invalid — ${detail}`,
    {
      cause: error,
    }
  );
}

export async function compileFulcrumMissionContract(
  input: FulcrumContractCompileInput
): Promise<FulcrumContractCompileResult> {
  // ── 1. Validate the WHOLE contract before any write (named Zod paths) ────
  let contract: FulcrumMissionContract;
  try {
    contract = parseFulcrumMissionContract(input.contract);
  } catch (error) {
    throw toFulcrumContractInvalidError(error);
  }

  // ── 2. Refuse unregistered tool grants BEFORE any write ──────────────────
  const rejectedGrant = contract.toolGrants.find((grant) => !isFulcrumCorpusToolId(grant));
  if (rejectedGrant !== undefined) {
    throw new FulcrumContractError(
      'FULCRUM_TOOL_GRANT_UNREGISTERED',
      `tool grant '${rejectedGrant}' is not a registered Fulcrum corpus tool (allowed: ${FULCRUM_CORPUS_TOOL_IDS.join(', ')})`
    );
  }
  const validatedGrants: FulcrumCorpusToolId[] = contract.toolGrants.filter(isFulcrumCorpusToolId);

  const databaseUrl = resolveHolocronNonprodDatabaseUrl({
    databaseUrl: input.databaseUrl,
    context: 'fulcrum fitness-contract compile',
  });

  // ── 3. Compile the fulcrum instantiation through the REAL mission compiler.
  // DSL v1 refuses grants, so compile with empty grants, then attach the
  // validated list + re-hash so definition_json and definition_hash agree.
  const instantiationDefinition: MissionTemplateDefinition = {
    ...evidenceResearchTemplateDefinition,
    version: FULCRUM_INSTANTIATION_TEMPLATE_VERSION,
    toolGrants: [],
  };
  const compiled = await compileMissionTemplateDefinition(instantiationDefinition);

  const grantedDefinition: MissionTemplateDefinition = {
    ...compiled.definition,
    toolGrants: [...validatedGrants],
  };
  const registrationPayload = {
    ...compiled,
    definition: grantedDefinition,
    definitionHash: sha256Hex(grantedDefinition),
  };

  // ── 4. Delta-aware ladder advance + template registration in ONE transaction.
  // The template version and the ladder advance atomically (CHG-012 / RMED-A3):
  // a ladder failure rolls back the template registration, and vice versa.
  const sql = createSql(databaseUrl);
  try {
    return await sql.begin(async (tx) => {
      const executor = tx as unknown as SqlExecutor;
      const registration = await registerCompiledMissionTemplateOn(executor, registrationPayload);
      const latestWeight = await readLatestWeightVersion(executor, contract.missionId);
      const latestTiers = await readLatestDomainTierVersion(executor, contract.missionId);

      // Stored contract generation (migration 0050, CHG-007) — read inside the
      // transaction so the increment below is atomic with the ladder writes.
      const [genRow] = await executor.unsafe<Array<{ generation: number }>>(
        `SELECT generation FROM mission_contract_generations WHERE mission_id = $1`,
        [contract.missionId]
      );
      const currentGeneration = genRow ? Number(genRow.generation) : null;

      // Weight dimension = disconfirmationMultiplier (weight_versions header)
      // + components (weight_components) — either changing counts as a delta.
      const [latestWeightHeaderRow] =
        latestWeight === null
          ? []
          : await executor.unsafe<Array<{ disconfirmation_multiplier: number }>>(
              `SELECT disconfirmation_multiplier FROM weight_versions WHERE mission_id = $1 AND version = $2`,
              [contract.missionId, latestWeight.version]
            );
      const latestMultiplier =
        latestWeightHeaderRow === undefined
          ? null
          : Number(latestWeightHeaderRow.disconfirmation_multiplier);
      const weightChanged =
        latestWeight === null ||
        latestMultiplier !== contract.disconfirmationMultiplier ||
        canonicalComponentsKey(contract.components) !==
          canonicalComponentsKey(latestWeight.components) ||
        canonicalGovernanceKey(contract.sourceRules, contract.cadence) !==
          canonicalGovernanceKey(latestWeight.sourceRules, latestWeight.cadence);

      const incomingTiersKey = canonicalTiersKey(contract.domainTiers);
      const tiersChanged =
        latestTiers === null || incomingTiersKey !== canonicalTiersKey(latestTiers.tiers);

      // Ladder carry-forward guard (CHG-003, RMED-A2): a re-apply whose incoming
      // ladder omits a domain still present in the ACTIVE ladder is a silent
      // revert of an operator tier-add. Fail closed BEFORE any write unless the
      // operator explicitly passes --replace-ladder.
      if (tiersChanged && latestTiers !== null && !input.replaceLadder) {
        const incomingDomains = new Set(contract.domainTiers.map((t) => t.registrableDomain));
        const dropped = latestTiers.tiers
          .map((t) => t.registrableDomain)
          .filter((d) => !incomingDomains.has(d))
          .sort();
        if (dropped.length > 0) {
          throw new FulcrumContractError(
            'FULCRUM_LADDER_DOMAIN_DROPPED',
            `fulcrum ladder: re-apply drops domain(s) from the active ladder — ${dropped.join(', ')}. Pass --replace-ladder to replace the ladder explicitly.`
          );
        }
      }

      if (!weightChanged && !tiersChanged) {
        // Pure no-op re-apply: nothing to publish, reuse both version numbers
        // and the stored generation (fall back to the derived value for a
        // pre-0050 mission that has no generation row).
        return {
          ok: true,
          missionId: contract.missionId,
          contractVersion:
            currentGeneration ?? (latestWeight?.version ?? 1) + (latestTiers?.version ?? 1) - 1,
          weightVersion: latestWeight?.version ?? 1,
          domainTierVersion: latestTiers?.version ?? 1,
          weightComponents: contract.components.length,
          domainTiers: contract.domainTiers.length,
          templateKey: 'evidence-research',
          instantiation: 'fulcrum',
          templateVersion: FULCRUM_INSTANTIATION_TEMPLATE_VERSION,
          templateCreated: registration.created,
          toolGrants: [...validatedGrants],
        } satisfies FulcrumContractCompileResult;
      }

      // A dimension changed → advance the monotonic generation exactly once.
      const contractVersion = (currentGeneration ?? 0) + 1;
      await tx`
        INSERT INTO mission_contract_generations (mission_id, generation)
        VALUES (${contract.missionId}, ${contractVersion})
        ON CONFLICT (mission_id) DO UPDATE
          SET generation = EXCLUDED.generation, updated_at = now()
      `;

      let weightVersion = latestWeight?.version ?? 1;
      if (weightChanged) {
        weightVersion = (latestWeight?.version ?? 0) + 1;
        const [weightVersionRow] = await tx<{ id: string; version: number }[]>`
          INSERT INTO weight_versions
            (mission_id, version, disconfirmation_multiplier, source_rules_json, cadence_json)
          VALUES (
            ${contract.missionId},
            ${weightVersion},
            ${contract.disconfirmationMultiplier},
            ${tx.json(contract.sourceRules)},
            ${tx.json(contract.cadence)}
          )
          RETURNING id, version
        `;
        const weightVersionId = String(weightVersionRow?.id ?? '');

        // Source governance round-trips to Postgres so the retrieval client can
        // enforce the ban list + per-domain courtesy delay (FUL-PLAT-006).
        const sourceRulesSnapshot = { sourceRules: contract.sourceRules };
        for (const component of contract.components) {
          await tx`
            INSERT INTO weight_components
              (weight_version_id, component, kind, weight, grade_floor, recency_window_days, half_life_days, rubric_json)
            VALUES (
              ${weightVersionId},
              ${component.component},
              ${component.kind},
              ${component.weight},
              ${component.gradeFloor ?? null},
              ${component.recencyWindowDays ?? null},
              ${component.halfLifeDays ?? null},
              ${tx.json(sourceRulesSnapshot)}
            )
          `;
        }
      }

      let domainTierVersion = latestTiers?.version ?? 1;
      if (tiersChanged) {
        domainTierVersion = (latestTiers?.version ?? 0) + 1;
        const [tierVersionRow] = await tx<{ id: string; version: number }[]>`
          INSERT INTO domain_tier_versions (mission_id, version)
          VALUES (${contract.missionId}, ${domainTierVersion})
          RETURNING id, version
        `;
        const domainTierVersionId = String(tierVersionRow?.id ?? '');
        for (const tier of contract.domainTiers) {
          await tx`
            INSERT INTO domain_tiers (domain_tier_version_id, registrable_domain, tier, tier_value)
            VALUES (${domainTierVersionId}, ${tier.registrableDomain}, ${tier.tier}, ${tier.tierValue})
          `;
        }
      }

      return {
        ok: true,
        missionId: contract.missionId,
        contractVersion,
        weightVersion,
        domainTierVersion,
        weightComponents: contract.components.length,
        domainTiers: contract.domainTiers.length,
        templateKey: 'evidence-research',
        instantiation: 'fulcrum',
        templateVersion: FULCRUM_INSTANTIATION_TEMPLATE_VERSION,
        templateCreated: registration.created,
        toolGrants: [...validatedGrants],
      } satisfies FulcrumContractCompileResult;
    });
  } finally {
    await sql.end({ timeout: 5 });
  }
}

/**
 * Compile a mission FOLDER (`<folder>/contract.json`) — the CLI-facing entry
 * (`holo fulcrum:mission-apply <folder>`, wired by FUL-PLAT-021). Delegates to
 * `compileFulcrumMissionContract`; a folder with an unparsable or invalid
 * contract file refuses before any write, same as the raw-object path.
 */
export async function compileFulcrumMissionContractFolder(
  folderPath: string,
  options?: { databaseUrl?: string; replaceLadder?: boolean }
): Promise<FulcrumContractCompileResult> {
  const contractPath = join(folderPath, 'contract.json');
  let raw: unknown;
  try {
    raw = JSON.parse(readFileSync(contractPath, 'utf8'));
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new FulcrumContractError(
      'FULCRUM_CONTRACT_INVALID',
      `fulcrum contract invalid — could not read/parse ${contractPath}: ${message}`,
      { cause: error }
    );
  }
  return compileFulcrumMissionContract({
    contract: raw,
    databaseUrl: options?.databaseUrl,
    replaceLadder: options?.replaceLadder,
  });
}

export type { FulcrumMissionContract };
