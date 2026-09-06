/**
 * Fulcrum ZERO-INFERENCE rescore + leader-comparison reconsider set
 * (FUL-PLAT-019, UC-LED-06).
 *
 * `rescoreFulcrumMission` recomputes each candidate's belief score from
 * ALREADY-ADMITTED claims (`claims.status = 'admitted'`, graded at their last
 * admission/reassay pass) against the mission's CURRENT frozen
 * `weight_components` (weight_version) and stamps the CURRENT
 * `domain_tier_versions` version for interpretability — it never regrades a
 * claim, never touches `sources`/`claims`, and never calls a model or fleet
 * role. This is the cheap AGGREGATION-only recompute UC-LED-06 describes;
 * re-grading admitted claims against a changed tier ladder is FUL-PLAT-018's
 * (`reassay`) job, not this one's.
 *
 * Formula (06-uc-led.md § UC-LED-05, unchanged by re-versioning):
 *   Per evidence component, f_support = mean of the top-3 admitted
 *   support-claim grades, f_refute = mean of the top-3 admitted refute-claim
 *   grades (saturating — a 4th source adds nothing). A judgment-kind
 *   component never touches claim admission; it scores a neutral prior (0.5)
 *   until an operator-scored rubric value exists (not yet stored anywhere —
 *   documented gap, no fixture in this task exercises it).
 *   Total = Σ weightᵢ·(f_supportᵢ − m·f_refuteᵢ), m = the weight version's
 *   disconfirmation multiplier, clamped to [0,1] before persisting — Postgres
 *   enforces `belief_scores_score_range_check` (migration 0041) and heavy
 *   disconfirmation can otherwise drive the raw sum negative. A component with
 *   ZERO admitted claims (either polarity) scores UNKNOWN — omitted from
 *   `components_json` and from the total, never zero-as-if-challenged.
 *
 * Every result row is a fresh INSERT (belief_scores is append-only by DB
 * trigger); a candidate with no admitted claims is left untouched and is not
 * counted in `rescored`.
 *
 * Leader comparison: candidates are grouped into a "niche" by
 * `nicheKey ?? missionId` (a candidate without a niche key competes
 * mission-wide). The niche leader is the highest-scoring candidate whose
 * stage is neither 'retired' nor 'killed', read from each candidate's LATEST
 * belief_scores row (including rows this same rescore run just appended). A
 * retired candidate whose latest score STRICTLY exceeds its niche leader's
 * enters the reconsider set; a niche with no leader (nobody scored, not
 * retired) contributes nothing.
 */
import { z } from 'zod';
import { createSql, type Sql } from '../db/client.ts';
import { resolveHolocronNonprodDatabaseUrl } from '../db/connection.ts';
import {
  fetchLatestFulcrumDomainTierVersion,
  fetchLatestFulcrumWeightVersion,
} from './contract-compile.ts';

/** Saturating mean of the top-N grades (default 3) — 0 for an empty set. */
export function topNMean(grades: readonly number[], n = 3): number {
  if (grades.length === 0) return 0;
  const top = [...grades].sort((a, b) => b - a).slice(0, n);
  return top.reduce((sum, g) => sum + g, 0) / top.length;
}

export type FulcrumRescoreComponentBreakdown = {
  kind: 'evidence' | 'judgment';
  weight: number;
  fSupport: number;
  fRefute: number;
  contribution: number;
  supportCount: number;
  refuteCount: number;
};

/**
 * Score ONE component from its admitted support/refute grades — pure, no I/O.
 * Returns null (UNKNOWN) for an evidence component with zero admitted claims
 * of either polarity. A judgment component always scores a neutral 0.5 prior
 * (never routed through claim admission — no support/refute grades apply).
 */
export function computeComponentBreakdown(
  kind: 'evidence' | 'judgment',
  weight: number,
  disconfirmationMultiplier: number,
  supportGrades: readonly number[],
  refuteGrades: readonly number[]
): FulcrumRescoreComponentBreakdown | null {
  if (kind === 'judgment') {
    const neutralPrior = 0.5;
    return {
      kind,
      weight,
      fSupport: neutralPrior,
      fRefute: 0,
      contribution: weight * neutralPrior,
      supportCount: 0,
      refuteCount: 0,
    };
  }
  if (supportGrades.length === 0 && refuteGrades.length === 0) return null; // UNKNOWN
  const fSupport = topNMean(supportGrades);
  const fRefute = topNMean(refuteGrades);
  return {
    kind,
    weight,
    fSupport,
    fRefute,
    contribution: weight * (fSupport - disconfirmationMultiplier * fRefute),
    supportCount: supportGrades.length,
    refuteCount: refuteGrades.length,
  };
}

const RescoreMissionInputSchema = z.object({ missionId: z.string().min(1) });

export type FulcrumRescoreCandidateResult = {
  candidateId: string;
  score: number;
  disconfirmationTotal: number;
  componentsJson: Record<string, FulcrumRescoreComponentBreakdown>;
};

export type FulcrumRescoreResult = {
  ok: true;
  missionId: string;
  /** Candidates that received a fresh belief_scores row this run. */
  rescored: number;
  /** Zero-inference invariant — this module never calls a model or fleet role. */
  inferenceCalls: 0;
  weightVersion: number;
  domainTierVersion: number;
  contractVersion: number;
  candidates: FulcrumRescoreCandidateResult[];
  /** Retired candidates whose rescored score now strictly beats their niche leader. */
  reconsiderSet: string[];
};

type AdmittedClaimRow = {
  candidate_id: string;
  component: string;
  polarity: 'support' | 'refute';
  qualifying_grade: number;
};

type CandidateRow = { id: string; stage: string; niche_key: string | null };

type LatestScoreRow = { candidate_id: string; score: number | null };

type SqlExecutor = Pick<Sql, 'unsafe' | 'json'>;

/** Group admitted claim grades by candidate → component → polarity. */
function groupAdmittedGrades(
  rows: readonly AdmittedClaimRow[]
): Map<string, Map<string, { support: number[]; refute: number[] }>> {
  const byCandidate = new Map<string, Map<string, { support: number[]; refute: number[] }>>();
  for (const row of rows) {
    let byComponent = byCandidate.get(row.candidate_id);
    if (!byComponent) {
      byComponent = new Map();
      byCandidate.set(row.candidate_id, byComponent);
    }
    let bucket = byComponent.get(row.component);
    if (!bucket) {
      bucket = { support: [], refute: [] };
      byComponent.set(row.component, bucket);
    }
    bucket[row.polarity].push(row.qualifying_grade);
  }
  return byCandidate;
}

/**
 * Recompute belief scores for a mission's already-admitted claims against the
 * CURRENT weight version, zero inference calls, and derive the
 * leader-comparison reconsider set. Runs inside one transaction so the reads
 * that feed the leader comparison see exactly the rows this run appended.
 */
export async function rescoreFulcrumMission(
  missionId: string,
  options?: { databaseUrl?: string }
): Promise<FulcrumRescoreResult> {
  const input = RescoreMissionInputSchema.parse({ missionId });
  const databaseUrl = resolveHolocronNonprodDatabaseUrl({
    databaseUrl: options?.databaseUrl,
    context: 'fulcrum zero-inference rescore',
  });

  const [latestWeight, latestTiers] = await Promise.all([
    fetchLatestFulcrumWeightVersion(input.missionId, { databaseUrl }),
    fetchLatestFulcrumDomainTierVersion(input.missionId, { databaseUrl }),
  ]);
  if (latestWeight === null) {
    throw new Error(
      `fulcrum rescore: mission '${input.missionId}' has no published weight version`
    );
  }
  if (latestTiers === null) {
    throw new Error(
      `fulcrum rescore: mission '${input.missionId}' has no published domain tier version`
    );
  }
  const contractVersion = latestWeight.version + latestTiers.version - 1;

  const sql = createSql(databaseUrl);
  try {
    return await sql.begin(async (tx) => {
      const executor = tx as unknown as SqlExecutor;

      const [multiplierRow] = await executor.unsafe<Array<{ disconfirmation_multiplier: number }>>(
        `SELECT disconfirmation_multiplier FROM weight_versions WHERE mission_id = $1 AND version = $2`,
        [input.missionId, latestWeight.version]
      );
      const disconfirmationMultiplier = Number(multiplierRow?.disconfirmation_multiplier ?? 2);

      const admittedRows = await executor.unsafe<AdmittedClaimRow[]>(
        `SELECT cl.candidate_id::text AS candidate_id, cl.component, cl.polarity, cl.qualifying_grade
         FROM claims cl
         JOIN candidates c ON c.id::text = cl.candidate_id
         WHERE c.mission_id = $1
           AND cl.status = 'admitted'
           AND cl.component IS NOT NULL
           AND cl.polarity IS NOT NULL
           AND cl.qualifying_grade IS NOT NULL`,
        [input.missionId]
      );
      const gradesByCandidate = groupAdmittedGrades(admittedRows);

      const candidateResults: FulcrumRescoreCandidateResult[] = [];
      for (const [candidateId, byComponent] of gradesByCandidate) {
        const componentsJson: Record<string, FulcrumRescoreComponentBreakdown> = {};
        let score = 0;
        let disconfirmationTotal = 0;
        for (const component of latestWeight.components) {
          const grades = byComponent.get(component.component) ?? { support: [], refute: [] };
          const breakdown = computeComponentBreakdown(
            component.kind,
            component.weight,
            disconfirmationMultiplier,
            grades.support,
            grades.refute
          );
          if (breakdown === null) continue; // UNKNOWN — omitted from total and componentsJson
          componentsJson[component.component] = breakdown;
          score += breakdown.contribution;
          disconfirmationTotal += component.weight * disconfirmationMultiplier * breakdown.fRefute;
        }
        // belief_scores_score_range_check (migration 0041) requires score IN [0,1];
        // heavy disconfirmation can drive the raw sum negative, so saturate it —
        // the unclamped total, sign included, is still visible per-component in
        // componentsJson/disconfirmationTotal for the dossier breakdown.
        score = Math.max(0, Math.min(1, score));

        await tx`
          INSERT INTO belief_scores
            (candidate_id, weight_version, domain_tier_version, contract_version, score, disconfirmation_total, components_json)
          VALUES (
            ${candidateId},
            ${latestWeight.version},
            ${latestTiers.version},
            ${contractVersion},
            ${score},
            ${disconfirmationTotal},
            ${tx.json(componentsJson)}
          )
        `;
        candidateResults.push({ candidateId, score, disconfirmationTotal, componentsJson });
      }

      const reconsiderSet = await computeReconsiderSet(executor, input.missionId);

      return {
        ok: true,
        missionId: input.missionId,
        rescored: candidateResults.length,
        inferenceCalls: 0,
        weightVersion: latestWeight.version,
        domainTierVersion: latestTiers.version,
        contractVersion,
        candidates: candidateResults,
        reconsiderSet,
      } satisfies FulcrumRescoreResult;
    });
  } finally {
    await sql.end({ timeout: 5 });
  }
}

/**
 * Retired candidates whose latest belief score strictly beats their niche's
 * leader (highest-scoring non-retired, non-killed candidate in the same
 * niche). A candidate without a `niche_key` competes mission-wide. Read-only —
 * never mutates a belief_scores row (the leader's history is untouched).
 */
async function computeReconsiderSet(executor: SqlExecutor, missionId: string): Promise<string[]> {
  const candidateRows = await executor.unsafe<CandidateRow[]>(
    `SELECT id::text AS id, stage, niche_key FROM candidates WHERE mission_id = $1`,
    [missionId]
  );
  const latestScoreRows = await executor.unsafe<LatestScoreRow[]>(
    `SELECT DISTINCT ON (b.candidate_id) b.candidate_id::text AS candidate_id, b.score
     FROM belief_scores b
     JOIN candidates c ON c.id::text = b.candidate_id
     WHERE c.mission_id = $1
     ORDER BY b.candidate_id, b.created_at DESC, b.id DESC`,
    [missionId]
  );
  const latestScoreByCandidate = new Map(
    latestScoreRows.map((row) => [row.candidate_id, row.score])
  );

  const nicheKeyOf = (candidate: CandidateRow) => candidate.niche_key ?? missionId;
  const leaderByNiche = new Map<string, { candidateId: string; score: number }>();
  for (const candidate of candidateRows) {
    if (candidate.stage === 'retired' || candidate.stage === 'killed') continue;
    const score = latestScoreByCandidate.get(candidate.id);
    if (score === null || score === undefined) continue;
    const nicheKey = nicheKeyOf(candidate);
    const current = leaderByNiche.get(nicheKey);
    if (current === undefined || score > current.score) {
      leaderByNiche.set(nicheKey, { candidateId: candidate.id, score });
    }
  }

  const reconsiderSet: string[] = [];
  for (const candidate of candidateRows) {
    if (candidate.stage !== 'retired') continue;
    const score = latestScoreByCandidate.get(candidate.id);
    if (score === null || score === undefined) continue;
    const leader = leaderByNiche.get(nicheKeyOf(candidate));
    if (leader === undefined) continue;
    if (score > leader.score) reconsiderSet.push(candidate.id);
  }
  return reconsiderSet;
}

/** `rescored=<n> inference_calls=<n>` (UC-GATE-01 stdout convention). */
export function formatFulcrumRescoreStdout(result: FulcrumRescoreResult): string {
  return `rescored=${result.rescored} inference_calls=${result.inferenceCalls}`;
}
