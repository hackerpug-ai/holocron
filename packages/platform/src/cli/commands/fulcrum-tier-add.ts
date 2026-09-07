/**
 * holo fulcrum:tier-add <mission> <domain> <tier> <tierValue> — append ONE
 * domain to a mission's tier ladder as the next domain_tier_versions row
 * (FUL-PLAT-018's addFulcrumDomainTier; single-domain sibling of the
 * whole-contract fulcrum:mission-apply). Thin CLI wiring only — ladder-append
 * logic lives entirely in fulcrum/tier-publish.ts.
 *
 * `<tier>` is the ladder's descriptive label (e.g. "authoritative"); `<tierValue>`
 * is the numeric grade in [0,1] the fitness contract schema requires
 * (fulcrum/contract.ts FulcrumDomainTierSchema) — the two are independent
 * fields on every domain_tiers row, so both are required CLI arguments.
 */
import {
  addFulcrumDomainTier,
  type FulcrumTierAddResult,
  formatFulcrumTierAddStdout,
} from '../../fulcrum/tier-publish.ts';

export type FulcrumTierAddCommandResult = {
  ok: true;
  result: FulcrumTierAddResult;
  text: string;
};

export async function runFulcrumTierAdd(
  missionId: string,
  registrableDomain: string,
  tier: string,
  tierValue: number,
  options?: { databaseUrl?: string }
): Promise<FulcrumTierAddCommandResult> {
  const result = await addFulcrumDomainTier(missionId, registrableDomain, tier, tierValue, options);
  return { ok: true, result, text: formatFulcrumTierAddStdout(result) };
}
