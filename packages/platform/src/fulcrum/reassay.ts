/**
 * Fulcrum re-assay (FUL-PLAT-018) — UC-LED-01's operator loop, second half.
 *
 * After a tier-ladder publish (fulcrum:tier-add or a tier-only mission-apply,
 * both contract-compile.ts / tier-publish.ts), claims that were provisional
 * ONLY for `domain_unclassified` may now resolve against the mission's
 * current active ladder. `fulcrum:reassay <mission>` re-runs the SAME real
 * admission gate used everywhere else (admission-writer.evaluateAndRecordAdmission
 * — zero inference, zero model role) against every such claim; for each claim
 * that flips to admitted it appends ONE new belief_scores row stamped with the
 * CURRENT weight_version / domain_tier_version / derived contract_version
 * (matching compileFulcrumMissionContract's `weightVersion + domainTierVersion
 * - 1`, FUL-PLAT-017). Prior belief_scores rows, prior claim decisions, and a
 * domain absent from every ladder version are never touched — a claim stuck
 * on `domain_unclassified` stays provisional and contributes 0 rows.
 */
import { createSql, type Sql } from '../db/client.ts';
import { resolveHolocronNonprodDatabaseUrl } from '../db/connection.ts';
import { evaluateAndRecordAdmission } from './admission-writer.ts';
import {
  fetchLatestFulcrumDomainTierVersion,
  fetchLatestFulcrumWeightVersion,
} from './contract-compile.ts';

export type FulcrumReassayResult = {
  missionId: string;
  reassayed: number;
  admitted: number;
};

/** Same read pattern as cadence.ts's loadAdmissionPolicy (private there; cadence.ts is out of this task's scope). */
async function loadFulcrumAdmissionPolicy(
  sql: Sql,
  missionId: string
): Promise<{ gradeFloor: number; recencyWindowDays: number }> {
  const rows = await sql<{ grade_floor: number | null; recency_window_days: number | null }[]>`
    SELECT wc.grade_floor, wc.recency_window_days
    FROM weight_components wc
    JOIN weight_versions wv ON wv.id::text = wc.weight_version_id
    WHERE wv.mission_id = ${missionId}
    ORDER BY wv.version DESC, wv.created_at DESC
    LIMIT 1
  `;
  const row = rows[0];
  if (!row || row.grade_floor === null || row.recency_window_days === null) {
    throw new Error(`fulcrum reassay: mission ${missionId} has no gate policy (fail closed)`);
  }
  return { gradeFloor: row.grade_floor, recencyWindowDays: row.recency_window_days };
}

/** Claims currently provisional for reason `domain_unclassified`, scoped to the mission. */
async function loadUnclassifiedProvisionalClaimIds(sql: Sql, missionId: string): Promise<string[]> {
  const rows = await sql<{ id: string }[]>`
    SELECT cl.id::text AS id
    FROM claims cl
    JOIN candidates c ON c.id::text = cl.candidate_id
    WHERE c.mission_id = ${missionId}
      AND cl.status = 'provisional'
      AND cl.metadata_json -> 'admission' -> 'reasons' @> '["domain_unclassified"]'::jsonb
    ORDER BY cl.id
  `;
  return rows.map((r) => r.id);
}

async function loadCandidateIdForClaim(sql: Sql, claimId: string): Promise<string> {
  const rows = await sql<{ candidate_id: string | null }[]>`
    SELECT candidate_id FROM claims WHERE id = ${claimId}::uuid
  `;
  const row = rows[0];
  if (!row || row.candidate_id === null) {
    throw new Error(`fulcrum reassay: claim ${claimId} has no bound candidate (fail closed)`);
  }
  return row.candidate_id;
}

/**
 * Re-assay every unclassified-provisional claim of `missionId` against the
 * mission's CURRENT active ladder. `reassayed` counts every claim examined;
 * `admitted` counts how many flipped. A claim whose domain is still absent
 * from every ladder version is re-evaluated (deterministically reproducing
 * the same `domain_unclassified` decision) but appends 0 belief_scores rows.
 */
export async function reassayFulcrumMission(
  missionId: string,
  options?: { databaseUrl?: string; now?: number }
): Promise<FulcrumReassayResult> {
  const databaseUrl = resolveHolocronNonprodDatabaseUrl({
    databaseUrl: options?.databaseUrl,
    context: 'fulcrum reassay',
  });
  const now = options?.now ?? Date.now();

  const sql = createSql(databaseUrl);
  try {
    const [latestWeight, latestTiers] = await Promise.all([
      fetchLatestFulcrumWeightVersion(missionId, { databaseUrl }),
      fetchLatestFulcrumDomainTierVersion(missionId, { databaseUrl }),
    ]);
    if (!latestWeight || !latestTiers) {
      throw new Error(
        `fulcrum reassay: mission ${missionId} has no published contract (fail closed)`
      );
    }
    const contractVersion = latestWeight.version + latestTiers.version - 1;
    const policy = await loadFulcrumAdmissionPolicy(sql, missionId);
    const claimIds = await loadUnclassifiedProvisionalClaimIds(sql, missionId);

    let admitted = 0;
    for (const claimId of claimIds) {
      const outcome = await evaluateAndRecordAdmission(sql, { claimId, policy, now });
      if (outcome.decision.status !== 'admitted') continue;
      admitted += 1;
      const candidateId = await loadCandidateIdForClaim(sql, claimId);
      await sql`
        INSERT INTO belief_scores (candidate_id, weight_version, domain_tier_version, contract_version, score)
        VALUES (${candidateId}, ${latestWeight.version}, ${latestTiers.version}, ${contractVersion}, ${outcome.decision.qualifyingGrade})
      `;
    }

    return { missionId, reassayed: claimIds.length, admitted };
  } finally {
    await sql.end({ timeout: 5 });
  }
}

/** `reassayed=<n> admitted=<n>` (UC-GATE-01 CLI contract). */
export function formatFulcrumReassayStdout(result: FulcrumReassayResult): string {
  return `reassayed=${result.reassayed} admitted=${result.admitted}`;
}
