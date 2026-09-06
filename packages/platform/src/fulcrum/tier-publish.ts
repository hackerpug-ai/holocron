/**
 * Fulcrum tier publish (FUL-PLAT-018) — the single-domain operator path.
 *
 * `fulcrum:tier-add <mission> <registrable_domain> <tier>` (CLI wiring:
 * FUL-PLAT-021) appends ONE new domain_tier_versions row + its domain_tiers
 * entry: the prior ladder's domains carried forward unchanged, plus the new
 * domain. This is UC-LED-01's "operator adds a domain to the ladder" path —
 * the whole-contract sibling lives in contract-compile.ts's
 * compileFulcrumMissionContract (mission-apply, FUL-PLAT-017).
 *
 * Reuses FUL-PLAT-017's exported READ-ONLY helper
 * (fetchLatestFulcrumDomainTierVersion) to resolve the current ladder — never
 * re-authors that query. The append itself is new code owned by this task;
 * prior domain_tier_versions/domain_tiers rows are never touched (the DB
 * enforces this independently via append-only triggers, migration 0041).
 */
import { createSql } from '../db/client.ts';
import { resolveHolocronNonprodDatabaseUrl } from '../db/connection.ts';
import { FulcrumDomainTierSchema } from './contract.ts';
import { fetchLatestFulcrumDomainTierVersion } from './contract-compile.ts';

export type FulcrumTierAddErrorCode = 'FULCRUM_DOMAIN_ALREADY_LADDERED';

/** Typed refusal — fail closed, never a silent duplicate append. */
export class FulcrumTierAddError extends Error {
  readonly code: FulcrumTierAddErrorCode;

  constructor(code: FulcrumTierAddErrorCode, message: string) {
    super(message);
    this.name = 'FulcrumTierAddError';
    this.code = code;
  }
}

export type FulcrumTierAddResult = {
  missionId: string;
  domainTierVersion: number;
  registrableDomain: string;
  tier: string;
  tierValue: number;
};

/**
 * Append a new domain to the mission's tier ladder as version N+1 (N=0 when
 * no ladder has ever been published — mirrors compileFulcrumMissionContract's
 * `latestTiers?.version ?? 0`). Fails closed when the domain is already
 * present in the ACTIVE (highest) version — no duplicate row is appended.
 */
export async function addFulcrumDomainTier(
  missionId: string,
  registrableDomain: string,
  tier: string,
  tierValue: number,
  options?: { databaseUrl?: string }
): Promise<FulcrumTierAddResult> {
  const newTier = FulcrumDomainTierSchema.parse({ registrableDomain, tier, tierValue });

  const databaseUrl = resolveHolocronNonprodDatabaseUrl({
    databaseUrl: options?.databaseUrl,
    context: 'fulcrum tier-add',
  });

  const latest = await fetchLatestFulcrumDomainTierVersion(missionId, { databaseUrl });
  const priorTiers = latest?.tiers ?? [];
  if (priorTiers.some((t) => t.registrableDomain === newTier.registrableDomain)) {
    throw new FulcrumTierAddError(
      'FULCRUM_DOMAIN_ALREADY_LADDERED',
      `fulcrum tier-add: registrable domain '${newTier.registrableDomain}' already has a tier in ${missionId}'s active ladder (version ${latest?.version})`
    );
  }

  const nextVersion = (latest?.version ?? 0) + 1;
  const sql = createSql(databaseUrl);
  try {
    return await sql.begin(async (tx) => {
      const [versionRow] = await tx<{ id: string; version: number }[]>`
        INSERT INTO domain_tier_versions (mission_id, version)
        VALUES (${missionId}, ${nextVersion})
        RETURNING id, version
      `;
      const domainTierVersionId = String(versionRow?.id ?? '');

      for (const t of [...priorTiers, newTier]) {
        await tx`
          INSERT INTO domain_tiers (domain_tier_version_id, registrable_domain, tier, tier_value)
          VALUES (${domainTierVersionId}, ${t.registrableDomain}, ${t.tier}, ${t.tierValue})
        `;
      }

      return {
        missionId,
        domainTierVersion: nextVersion,
        registrableDomain: newTier.registrableDomain,
        tier: newTier.tier,
        tierValue: newTier.tierValue,
      } satisfies FulcrumTierAddResult;
    });
  } finally {
    await sql.end({ timeout: 5 });
  }
}

/** `domain_tier_version=<n> domain=<dom> tier=<t>` (UC-GATE-01 CLI contract). */
export function formatFulcrumTierAddStdout(result: FulcrumTierAddResult): string {
  return `domain_tier_version=${result.domainTierVersion} domain=${result.registrableDomain} tier=${result.tier}`;
}
