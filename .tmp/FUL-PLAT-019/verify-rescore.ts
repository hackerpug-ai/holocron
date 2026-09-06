/**
 * Manual real-Postgres verification for FUL-PLAT-019 (rescore.ts).
 *
 * The official lane test (packages/platform/tests/integration/sprint-03/
 * contract-edit-rescore.test.ts) is owned by FUL-INFRA-010 and does not exist
 * in this worktree yet (see .tmp/FUL-PLAT-019/cycle-1/red/ — vitest reports
 * "No test files found", not a failing assertion). This script exercises
 * rescoreFulcrumMission against the REAL holocron_nonprod Postgres — real
 * INSERTs, real weight_versions/domain_tier_versions/weight_components ledger
 * rows, real belief_scores append-only trigger — to prove AC-1/AC-2/AC-3
 * before FUL-INFRA-010's lane lands.
 *
 * NOTE ON CLEANUP: weight_versions, weight_components, domain_tier_versions,
 * domain_tiers, and belief_scores are DB-trigger append-only (no UPDATE/DELETE
 * for ANY role, migration 0041) — this script's rows are NOT deleted at the
 * end (matches every other fulcrum integration test in this repo, which all
 * leave permanent ledger rows under uniquely-named test missions/candidates).
 * candidates and claims have no such trigger and ARE deleted at the end.
 */
import { randomUUID } from 'node:crypto';
import { createSql } from '../../packages/platform/src/db/client.ts';
import { formatFulcrumRescoreStdout, rescoreFulcrumMission } from '../../packages/platform/src/fulcrum/rescore.ts';

// Hardcoded, explicit — the ambient shell DATABASE_URL in this environment
// points at an unrelated project's database (ask why before ever relying on
// process.env.DATABASE_URL here). Never resolve implicitly in this script.
const HOLOCRON_NONPROD_URL = 'postgres://127.0.0.1:5432/holocron_nonprod';

const missionId = `fulcrum-test-rescore-ful-plat-019-${Date.now()}`;
const sql = createSql(HOLOCRON_NONPROD_URL);

function assert(condition: boolean, message: string): void {
  if (!condition) throw new Error(`ASSERTION FAILED: ${message}`);
  console.log(`  ok — ${message}`);
}

function closeTo(a: number, b: number, eps = 1e-9): boolean {
  return Math.abs(a - b) < eps;
}

async function insertWeightVersion(version: number, multiplier: number, components: Array<{ component: string; weight: number }>) {
  const [row] = await sql<{ id: string }[]>`
    INSERT INTO weight_versions (mission_id, version, disconfirmation_multiplier)
    VALUES (${missionId}, ${version}, ${multiplier})
    RETURNING id::text AS id
  `;
  if (!row) throw new Error('insertWeightVersion: no row returned');
  for (const c of components) {
    await sql`
      INSERT INTO weight_components (weight_version_id, component, kind, weight)
      VALUES (${row.id}, ${c.component}, 'evidence', ${c.weight})
    `;
  }
}

async function insertDomainTierVersion(version: number) {
  const [row] = await sql<{ id: string }[]>`
    INSERT INTO domain_tier_versions (mission_id, version)
    VALUES (${missionId}, ${version})
    RETURNING id::text AS id
  `;
  if (!row) throw new Error('insertDomainTierVersion: no row returned');
  await sql`
    INSERT INTO domain_tiers (domain_tier_version_id, registrable_domain, tier, tier_value)
    VALUES (${row.id}, 'example.org', 'peer-reviewed', 0.9)
  `;
}

async function insertCandidate(stage: string, nicheKey: string): Promise<string> {
  const [row] = await sql<{ id: string }[]>`
    INSERT INTO candidates (mission_id, stage, niche_key)
    VALUES (${missionId}, ${stage}, ${nicheKey})
    RETURNING id::text AS id
  `;
  if (!row) throw new Error('insertCandidate: no row returned');
  return row.id;
}

async function insertAdmittedClaim(
  candidateId: string,
  component: string,
  polarity: 'support' | 'refute',
  grade: number
): Promise<void> {
  await sql`
    INSERT INTO claims (candidate_id, component, polarity, status, qualifying_grade, claim_text)
    VALUES (${candidateId}, ${component}, ${polarity}, 'admitted', ${grade}, ${`fixture claim ${randomUUID()}`})
  `;
}

async function rowChecksum(id: string): Promise<string> {
  const [row] = await sql<{ checksum: string }[]>`
    SELECT md5(candidate_id || weight_version::text || domain_tier_version::text || contract_version::text || coalesce(score::text,'') || coalesce(disconfirmation_total::text,'') || coalesce(components_json::text,'')) AS checksum
    FROM belief_scores WHERE id = ${id}::uuid
  `;
  if (!row) throw new Error(`rowChecksum: row ${id} not found`);
  return row.checksum;
}

async function latestBeliefScoreId(candidateId: string): Promise<string> {
  const [row] = await sql<{ id: string }[]>`
    SELECT id::text AS id FROM belief_scores WHERE candidate_id = ${candidateId}
    ORDER BY created_at DESC, id DESC LIMIT 1
  `;
  if (!row) throw new Error(`latestBeliefScoreId: no row for ${candidateId}`);
  return row.id;
}

async function main() {
  console.log(`mission=${missionId}`);

  // ── Setup: weight version 1 (componentA=0.6, componentB=0.4), tier v1 ────
  await insertWeightVersion(1, 2, [
    { component: 'componentA', weight: 0.6 },
    { component: 'componentB', weight: 0.4 },
  ]);
  await insertDomainTierVersion(1);

  const leaderId = await insertCandidate('contender', 'niche-1');
  await insertAdmittedClaim(leaderId, 'componentA', 'support', 0.9);
  await insertAdmittedClaim(leaderId, 'componentA', 'support', 0.8);
  await insertAdmittedClaim(leaderId, 'componentB', 'support', 0.7);

  console.log('\n=== AC-1: rescore under v1 (negative control — no weight-only advance yet) ===');
  const result1 = await rescoreFulcrumMission(missionId, { databaseUrl: HOLOCRON_NONPROD_URL });
  console.log(formatFulcrumRescoreStdout(result1));
  assert(result1.rescored === 1, 'call #1 rescored=1 (exactly one admitted candidate)');
  assert(result1.inferenceCalls === 0, 'call #1 inference_calls=0');
  assert(result1.weightVersion === 1, 'call #1 stamps weight_version=1 (version in force, not a constant)');
  assert(result1.domainTierVersion === 1, 'call #1 stamps domain_tier_version=1');
  assert(result1.contractVersion === 1, 'call #1 contract_version=1');
  const expectedScore1 = 0.6 * 0.85 + 0.4 * 0.7; // 0.51 + 0.28 = 0.79
  const leaderCandidate1 = result1.candidates.find((c) => c.candidateId === leaderId);
  if (!leaderCandidate1) throw new Error('leader candidate missing from call #1 result');
  assert(closeTo(leaderCandidate1.score, expectedScore1), `call #1 score ${leaderCandidate1.score} ≈ ${expectedScore1}`);
  const leaderRow1Id = await latestBeliefScoreId(leaderId);
  const leaderRow1ChecksumBefore = await rowChecksum(leaderRow1Id);

  // ── AC-1/AC-2/AC-4 setup: weight-only advance to v2 (tier stays v1) ──────
  await insertWeightVersion(2, 2, [
    { component: 'componentA', weight: 0.3 },
    { component: 'componentB', weight: 0.7 },
  ]);
  await insertAdmittedClaim(leaderId, 'componentB', 'refute', 0.2);

  console.log('\n=== AC-1/AC-2: rescore under v3 weight-only advance ===');
  const result2 = await rescoreFulcrumMission(missionId, { databaseUrl: HOLOCRON_NONPROD_URL });
  console.log(formatFulcrumRescoreStdout(result2));
  assert(result2.rescored === 1, 'call #2 rescored=1');
  assert(result2.inferenceCalls === 0, 'call #2 inference_calls=0');
  assert(result2.weightVersion === 2, 'call #2 stamps weight_version=2');
  assert(result2.domainTierVersion === 1, 'call #2 stamps domain_tier_version=1 (tier unchanged, weight-only advance)');
  assert(result2.contractVersion === 2, 'call #2 contract_version=2');
  // componentA: top3([0.9,0.8]) = 0.85, contribution 0.3*0.85 = 0.255
  // componentB: fSupport top3([0.7])=0.7, fRefute top3([0.2])=0.2, contribution 0.7*(0.7 - 2*0.2) = 0.7*0.3 = 0.21
  const expectedScore2 = 0.3 * 0.85 + 0.7 * (0.7 - 2 * 0.2);
  const leaderCandidate2 = result2.candidates.find((c) => c.candidateId === leaderId);
  if (!leaderCandidate2) throw new Error('leader candidate missing from call #2 result');
  assert(closeTo(leaderCandidate2.score, expectedScore2), `call #2 score ${leaderCandidate2.score} ≈ ${expectedScore2} (uses FROZEN v2 weight_components)`);

  console.log('\n=== AC-2: pre-existing row untouched, count only grows, generations distinct ===');
  const leaderRow1ChecksumAfter = await rowChecksum(leaderRow1Id);
  assert(leaderRow1ChecksumAfter === leaderRow1ChecksumBefore, 'v1 belief_scores row is byte-identical after v2 rescore (append-only)');
  const [countRow] = await sql<{ n: number }[]>`
    SELECT count(*)::int AS n FROM belief_scores WHERE candidate_id = ${leaderId}
  `;
  assert(countRow?.n === 2, `belief_scores row count for leader only grew (2), got ${countRow?.n}`);
  const [distinctStamps] = await sql<{ n: number }[]>`
    SELECT count(DISTINCT weight_version)::int AS n FROM belief_scores WHERE candidate_id = ${leaderId}
  `;
  assert(distinctStamps?.n === 2, 'v1 and v2 generations are distinct/interpretable by stamp');

  // ── AC-3: leader-comparison reconsider set ────────────────────────────────
  const winnerId = await insertCandidate('retired', 'niche-1');
  await insertAdmittedClaim(winnerId, 'componentA', 'support', 0.99);
  await insertAdmittedClaim(winnerId, 'componentB', 'support', 0.99);
  // expected winner score = 0.3*0.99 + 0.7*0.99 = 0.99 > leader's 0.465

  const loserId = await insertCandidate('retired', 'niche-1');
  await insertAdmittedClaim(loserId, 'componentA', 'support', 0.1);
  await insertAdmittedClaim(loserId, 'componentB', 'support', 0.1);
  // expected loser score = 0.3*0.1 + 0.7*0.1 = 0.1 < leader's 0.465

  console.log('\n=== AC-3: reconsider set (retired candidate now beating its niche leader) ===');
  const result3 = await rescoreFulcrumMission(missionId, { databaseUrl: HOLOCRON_NONPROD_URL });
  console.log(formatFulcrumRescoreStdout(result3), 'reconsider_set=', result3.reconsiderSet);
  assert(result3.rescored === 3, 'call #3 rescored=3 (leader + 2 newly-admitted retired candidates)');
  assert(result3.reconsiderSet.length === 1, 'reconsider set has exactly one entry');
  assert(result3.reconsiderSet[0] === winnerId, 'reconsider set contains exactly the winning retired candidate');
  assert(!result3.reconsiderSet.includes(loserId), 'the still-losing retired candidate is absent');
  assert(!result3.reconsiderSet.includes(leaderId), "the leader's own rows are not in the reconsider set");
  const leaderRow1ChecksumAfterAC3 = await rowChecksum(leaderRow1Id);
  assert(leaderRow1ChecksumAfterAC3 === leaderRow1ChecksumBefore, "leader's original v1 row is still unchanged by the comparison");

  console.log('\nALL ASSERTIONS PASSED — GREEN\n');

  // Cleanup: candidates/claims have no append-only trigger.
  await sql`DELETE FROM claims WHERE candidate_id IN (${leaderId}, ${winnerId}, ${loserId})`;
  await sql`DELETE FROM candidates WHERE id::text IN (${leaderId}, ${winnerId}, ${loserId})`;
  console.log('cleaned up candidates/claims (weight/tier/belief_scores rows are append-only — left in place, uniquely tagged by mission id above)');
}

main()
  .catch((error) => {
    console.error('\nFAILED:', error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await sql.end({ timeout: 5 });
  });
