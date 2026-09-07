/**
 * FUL-PLAT-018 manual verification harness — real holocron_nonprod Postgres,
 * real evaluateAndRecordAdmission (existing admission-writer.ts), real
 * addFulcrumDomainTier / reassayFulcrumMission (this task). Not a committed
 * test — the official TEST_FILE + fixtures are owned by FUL-INFRA-010 and the
 * CLI wiring by FUL-PLAT-021; neither existed in this worktree at
 * implementation time (see task handoff blockers).
 *
 * The v1 weight/tier ladder is seeded by DIRECT INSERT into weight_versions /
 * weight_components / domain_tier_versions / domain_tiers — the exact same
 * tables + columns FUL-PLAT-017's compileFulcrumMissionContract writes for a
 * brand-new mission's v1 apply — rather than calling that function. Calling
 * it here collides with an unrelated, out-of-scope bug: registerCompiledMissionTemplate
 * (mission/repository.ts) treats fleet_manifest_path (an ABSOLUTE filesystem
 * path baked in at compile time) as part of the evidence-research@1.0.7+fulcrum
 * template's immutable surface, and that template row already exists in the
 * shared holocron_nonprod DB from FUL-PLAT-017's now-deleted worktree — so ANY
 * fresh compile from a new worktree throws "immutable mission template
 * conflict ... drifted ... on fleet_manifest_path". Neither contract-compile.ts
 * nor mission/repository.ts is in this task's writeAllowed scope; flagged as a
 * blocker for the orchestrator.
 *
 * Run with:
 *   DATABASE_URL=postgres://mortal_context:mortal_context_dev@localhost:5432/holocron_nonprod \
 *     bun run .tmp/FUL-PLAT-018/verify-tier-reassay.ts
 */
import { createHash, randomUUID } from 'node:crypto';
import { createSql, type Sql } from '../../packages/platform/src/db/client.ts';
import { evaluateAndRecordAdmission } from '../../packages/platform/src/fulcrum/admission-writer.ts';
import {
  addFulcrumDomainTier,
  FulcrumTierAddError,
  formatFulcrumTierAddStdout,
} from '../../packages/platform/src/fulcrum/tier-publish.ts';
import { formatFulcrumReassayStdout, reassayFulcrumMission } from '../../packages/platform/src/fulcrum/reassay.ts';

const DATABASE_URL =
  process.env.DATABASE_URL ?? 'postgres://mortal_context:mortal_context_dev@localhost:5432/holocron_nonprod';

let failures = 0;
function assert(condition: boolean, message: string): void {
  if (condition) {
    console.log(`  OK   ${message}`);
  } else {
    failures += 1;
    console.error(`  FAIL ${message}`);
  }
}

function sha256Hex(text: string): string {
  return createHash('sha256').update(text).digest('hex');
}

/** Same INSERTs compileFulcrumMissionContract issues for a brand-new mission's v1 apply. */
async function seedMissionV1Ladder(sql: Sql, missionId: string): Promise<void> {
  const [weightVersionRow] = await sql<{ id: string }[]>`
    INSERT INTO weight_versions (mission_id, version, disconfirmation_multiplier)
    VALUES (${missionId}, 1, 2) RETURNING id
  `;
  const weightVersionId = String(weightVersionRow?.id ?? '');
  await sql`
    INSERT INTO weight_components (weight_version_id, component, kind, weight, grade_floor, recency_window_days, half_life_days)
    VALUES (${weightVersionId}, 'demand', 'evidence', 0.4, 0.2, 365, 45)
  `;
  await sql`
    INSERT INTO weight_components (weight_version_id, component, kind, weight)
    VALUES (${weightVersionId}, 'operator_judgment', 'judgment', 0.6)
  `;
  const [tierVersionRow] = await sql<{ id: string }[]>`
    INSERT INTO domain_tier_versions (mission_id, version) VALUES (${missionId}, 1) RETURNING id
  `;
  const tierVersionId = String(tierVersionRow?.id ?? '');
  await sql`
    INSERT INTO domain_tiers (domain_tier_version_id, registrable_domain, tier, tier_value)
    VALUES (${tierVersionId}, 'sec.gov', 'primary', 1.0)
  `;
}

async function main() {
  const sql = createSql(DATABASE_URL);

  const missionM1 = `verify-ful-plat-018-m1-${Date.now()}`;
  const missionM2 = `verify-ful-plat-018-m2-${Date.now()}`;

  async function insertCandidate(missionId: string): Promise<string> {
    const rows = await sql<{ id: string }[]>`
      INSERT INTO candidates (mission_id, stage) VALUES (${missionId}, 'raw') RETURNING id::text AS id
    `;
    const id = rows[0]?.id;
    if (!id) throw new Error('candidate insert returned no id');
    return id;
  }

  async function insertSourceAndClaim(
    candidateId: string,
    domain: string,
    quote: string
  ): Promise<string> {
    const normalizedText = `${quote} (source verification text for ${domain}, nonce ${randomUUID()})`;
    const [sourceRow] = await sql<{ id: string }[]>`
      INSERT INTO sources (source_kind, normalized_text, content_hash, retrieved_at, source_domain)
      VALUES ('web', ${normalizedText}, ${sha256Hex(normalizedText)}, now(), ${domain})
      RETURNING id::text AS id
    `;
    const sourceId = sourceRow?.id;
    if (!sourceId) throw new Error('source insert returned no id');
    const [claimRow] = await sql<{ id: string }[]>`
      INSERT INTO claims (source_id, claim_text, candidate_id, component, polarity, status, quote_text)
      VALUES (${sourceId}, ${quote}, ${candidateId}, 'demand', 'support', 'provisional', ${quote})
      RETURNING id::text AS id
    `;
    const claimId = claimRow?.id;
    if (!claimId) throw new Error('claim insert returned no id');
    return claimId;
  }

  async function loadClaim(claimId: string) {
    const rows = await sql<{ status: string; metadata_json: unknown }[]>`
      SELECT status, metadata_json FROM claims WHERE id = ${claimId}::uuid
    `;
    return rows[0];
  }

  async function beliefScoresFor(candidateId: string) {
    return sql<
      { id: string; weight_version: number; domain_tier_version: number; contract_version: number; score: number | null }[]
    >`
      SELECT id::text AS id, weight_version, domain_tier_version, contract_version, score
      FROM belief_scores WHERE candidate_id = ${candidateId} ORDER BY created_at
    `;
  }

  const policy = { gradeFloor: 0.2, recencyWindowDays: 365 };

  // ── MISSION M1 — single-item AC-1 flow (tier-only reassay, immediate-rerun no-op) ──
  console.log(`\n=== M1 (${missionM1}): tier-only publish -> reassay flips provisional -> admitted ===`);
  await seedMissionV1Ladder(sql, missionM1);

  const m1Candidate = await insertCandidate(missionM1);
  const m1ClaimId = await insertSourceAndClaim(m1Candidate, 'plos.org', 'sleep timing lowers next-day cortisol');

  const m1FirstDecision = await evaluateAndRecordAdmission(sql, { claimId: m1ClaimId, policy, now: Date.now() });
  assert(m1FirstDecision.decision.status === 'provisional', 'm1 claim starts provisional (plos.org unladdered)');
  assert(
    m1FirstDecision.decision.reasons.includes('domain_unclassified'),
    'm1 claim reason is domain_unclassified before tier-add'
  );

  const preTierReassay = await reassayFulcrumMission(missionM1, { databaseUrl: DATABASE_URL });
  assert(
    formatFulcrumReassayStdout(preTierReassay) === 'reassayed=1 admitted=0',
    `m1 reassay before tier-add is a no-admit pass: ${formatFulcrumReassayStdout(preTierReassay)}`
  );

  const tierAddResult = await addFulcrumDomainTier(missionM1, 'plos.org', 'peer-reviewed', 0.8, {
    databaseUrl: DATABASE_URL,
  });
  assert(tierAddResult.domainTierVersion === 2, 'tier-add publishes domain_tier_version=2');
  assert(
    formatFulcrumTierAddStdout(tierAddResult) === 'domain_tier_version=2 domain=plos.org tier=peer-reviewed',
    `tier-add stdout format: ${formatFulcrumTierAddStdout(tierAddResult)}`
  );

  let duplicateRejected = false;
  try {
    await addFulcrumDomainTier(missionM1, 'plos.org', 'peer-reviewed', 0.8, { databaseUrl: DATABASE_URL });
  } catch (error) {
    duplicateRejected = error instanceof FulcrumTierAddError && error.code === 'FULCRUM_DOMAIN_ALREADY_LADDERED';
  }
  assert(duplicateRejected, 'tier-add fails closed on a domain already in the active ladder');

  const [ladderCountRow] = await sql<{ count: string }[]>`
    SELECT count(*)::text AS count FROM domain_tier_versions WHERE mission_id = ${missionM1}
  `;
  assert(ladderCountRow?.count === '2', `exactly one new domain_tier_versions row appended (count=${ladderCountRow?.count})`);

  const reassayResult = await reassayFulcrumMission(missionM1, { databaseUrl: DATABASE_URL });
  assert(
    formatFulcrumReassayStdout(reassayResult) === 'reassayed=1 admitted=1',
    `AC-1 literal: ${formatFulcrumReassayStdout(reassayResult)}`
  );

  const m1ClaimAfter = await loadClaim(m1ClaimId);
  assert(m1ClaimAfter?.status === 'admitted', 'plos.org claim flips provisional -> admitted');

  const m1Scores = await beliefScoresFor(m1Candidate);
  assert(m1Scores.length === 1, `exactly one new belief_scores row (count=${m1Scores.length})`);
  const stamped = m1Scores[0];
  assert(
    stamped?.weight_version === 1 && stamped?.domain_tier_version === 2 && stamped?.contract_version === 2,
    `belief_scores stamps weight_version=1 domain_tier_version=2 contract_version=2 (got ${JSON.stringify(stamped)})`
  );

  const rerunResult = await reassayFulcrumMission(missionM1, { databaseUrl: DATABASE_URL });
  assert(
    formatFulcrumReassayStdout(rerunResult) === 'reassayed=0 admitted=0',
    `AC-1 negative control (immediate re-run no-op): ${formatFulcrumReassayStdout(rerunResult)}`
  );
  const m1ScoresAfterRerun = await beliefScoresFor(m1Candidate);
  assert(m1ScoresAfterRerun.length === 1, 'immediate re-run appends 0 new belief_scores rows');
  assert(m1ScoresAfterRerun[0]?.id === stamped?.id, 'the single belief_scores row is untouched by the re-run');

  // ── MISSION M2 — AC-3 permanently-unclassified domain + prior-row immutability ──
  console.log(`\n=== M2 (${missionM2}): permanently-unclassified domain stays UNCLASSIFIED_DOMAIN; prior rows immutable ===`);
  await seedMissionV1Ladder(sql, missionM2);

  // A pre-existing admitted candidate + a manually-seeded prior belief_scores row —
  // this row must survive every reassay call below byte-identical (append-only).
  const m2AdmittedCandidate = await insertCandidate(missionM2);
  const m2AdmittedClaimId = await insertSourceAndClaim(m2AdmittedCandidate, 'sec.gov', 'a laddered domain claim');
  const m2AdmittedDecision = await evaluateAndRecordAdmission(sql, {
    claimId: m2AdmittedClaimId,
    policy,
    now: Date.now(),
  });
  assert(m2AdmittedDecision.decision.status === 'admitted', 'm2 classified-domain claim admits immediately');
  const [priorScoreRow] = await sql<{ id: string }[]>`
    INSERT INTO belief_scores (candidate_id, weight_version, domain_tier_version, contract_version, score)
    VALUES (${m2AdmittedCandidate}, 1, 1, 1, 0.42)
    RETURNING id::text AS id
  `;
  const priorScoreId = priorScoreRow?.id;
  if (!priorScoreId) throw new Error('prior belief_scores seed insert returned no id');

  const m2UnclassifiedCandidate = await insertCandidate(missionM2);
  const m2UnclassifiedClaimId = await insertSourceAndClaim(
    m2UnclassifiedCandidate,
    'still-unclassified.example',
    'an evidence claim on a domain never added to any ladder'
  );
  const m2Decision1 = await evaluateAndRecordAdmission(sql, {
    claimId: m2UnclassifiedClaimId,
    policy,
    now: Date.now(),
  });
  assert(m2Decision1.decision.status === 'provisional', 'm2 unclassified claim starts provisional');
  assert(m2Decision1.decision.reasons.includes('domain_unclassified'), 'm2 unclassified claim reason is domain_unclassified');

  const m2First = await reassayFulcrumMission(missionM2, { databaseUrl: DATABASE_URL });
  const m2Second = await reassayFulcrumMission(missionM2, { databaseUrl: DATABASE_URL });
  assert(
    formatFulcrumReassayStdout(m2First) === formatFulcrumReassayStdout(m2Second),
    `AC-3: two consecutive reassay runs are byte-identical (${formatFulcrumReassayStdout(m2First)} === ${formatFulcrumReassayStdout(m2Second)})`
  );
  assert(formatFulcrumReassayStdout(m2First) === 'reassayed=1 admitted=0', 'AC-3: item stays unclassified, 0 admits');

  const m2ClaimStillUnclassified = await loadClaim(m2UnclassifiedClaimId);
  assert(m2ClaimStillUnclassified?.status === 'provisional', 'AC-3: claim remains provisional across both runs');
  const m2Reasons = (m2ClaimStillUnclassified?.metadata_json as { admission?: { reasons?: string[] } } | undefined)
    ?.admission?.reasons;
  assert(
    Array.isArray(m2Reasons) && m2Reasons.includes('domain_unclassified'),
    `AC-3: reason stays domain_unclassified (UNCLASSIFIED_DOMAIN): ${JSON.stringify(m2Reasons)}`
  );

  const m2ScoresAfterTwoRuns = await beliefScoresFor(m2UnclassifiedCandidate);
  assert(m2ScoresAfterTwoRuns.length === 0, 'AC-3: 0 belief_scores rows ever written for the unclassified candidate');

  // Prior row immutability: the manually-seeded belief_scores row for the OTHER
  // candidate must be byte-identical after two full reassay passes on this mission.
  const priorRowAfter = await sql<
    { id: string; weight_version: number; domain_tier_version: number; contract_version: number; score: number | null }[]
  >`SELECT id::text AS id, weight_version, domain_tier_version, contract_version, score FROM belief_scores WHERE id = ${priorScoreId}::uuid`;
  assert(
    priorRowAfter[0]?.id === priorScoreId &&
      priorRowAfter[0]?.weight_version === 1 &&
      priorRowAfter[0]?.domain_tier_version === 1 &&
      priorRowAfter[0]?.contract_version === 1 &&
      priorRowAfter[0]?.score === 0.42,
    `prior belief_scores row untouched by reassay runs on an unrelated candidate: ${JSON.stringify(priorRowAfter[0])}`
  );

  // AC-3 negative control: laddering the domain flips it — proving the earlier
  // provisional state was the ladder (deterministic), never a model judgment.
  const m2TierAdd = await addFulcrumDomainTier(missionM2, 'still-unclassified.example', 'blog', 0.3, {
    databaseUrl: DATABASE_URL,
  });
  assert(m2TierAdd.domainTierVersion === 2, 'AC-3 negative control: tier-add publishes version 2 for m2');
  const m2AfterLadder = await reassayFulcrumMission(missionM2, { databaseUrl: DATABASE_URL });
  assert(
    formatFulcrumReassayStdout(m2AfterLadder) === 'reassayed=1 admitted=1',
    `AC-3 negative control: item flips to admitted once laddered: ${formatFulcrumReassayStdout(m2AfterLadder)}`
  );

  // Zero-inference-call proof: no model/fleet import anywhere in the two new modules.
  const tierPublishSrc = await Bun.file(
    new URL('../../packages/platform/src/fulcrum/tier-publish.ts', import.meta.url)
  ).text();
  const reassaySrc = await Bun.file(new URL('../../packages/platform/src/fulcrum/reassay.ts', import.meta.url)).text();
  const noModelImports = !/generateText|doGenerate|anthropic|openai|fleet/i.test(tierPublishSrc + reassaySrc);
  assert(noModelImports, 'zero inference/model/fleet imports in tier-publish.ts + reassay.ts (static proof)');

  await sql.end({ timeout: 5 });

  console.log(`\n${failures === 0 ? 'ALL CHECKS PASSED' : `${failures} CHECK(S) FAILED`}`);
  process.exit(failures === 0 ? 0 : 1);
}

main().catch((error) => {
  console.error('verify-tier-reassay crashed:', error);
  process.exit(1);
});
