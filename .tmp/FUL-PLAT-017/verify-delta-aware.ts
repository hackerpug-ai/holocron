/**
 * FUL-PLAT-017 manual verification harness — real holocron_nonprod Postgres,
 * real compileFulcrumMissionContract. Not a committed test (the official
 * TEST_FILE + fixtures are owned by FUL-INFRA-010 and did not exist in this
 * worktree at implementation time). Run with:
 *   DATABASE_URL=postgres://127.0.0.1:5432/holocron_nonprod bun run .tmp/FUL-PLAT-017/verify-delta-aware.ts
 */
import { createSql } from '../../packages/platform/src/db/client.ts';
import { compileFulcrumMissionContract } from '../../packages/platform/src/fulcrum/contract-compile.ts';
import type { FulcrumMissionContract } from '../../packages/platform/src/fulcrum/contract.ts';

const DATABASE_URL = process.env.DATABASE_URL ?? 'postgres://127.0.0.1:5432/holocron_nonprod';
const missionId = `verify-ful-plat-017-${Date.now()}`;

const base: FulcrumMissionContract = {
  missionId,
  templateKey: 'evidence-research',
  instantiation: 'fulcrum',
  rootQuestion: 'Does consistent sleep timing lower next-day cortisol?',
  disconfirmationMultiplier: 2,
  components: [
    { component: 'demand', kind: 'evidence', weight: 0.4, gradeFloor: 0.3 },
    { component: 'operator_judgment', kind: 'judgment', weight: 0.6 },
  ],
  domainTiers: [
    { registrableDomain: 'sec.gov', tier: 'primary', tierValue: 1.0 },
    { registrableDomain: 'github.com', tier: 'code', tierValue: 0.6 },
  ],
  sourceRules: { banList: ['contentfarm.example'], courtesyDelayMs: 1500 },
  cadence: { intervalMinutes: 15 },
  toolGrants: ['hybrid_search','search_fts','search_vector','search_research','get_research_session','get_document'],
};

const tierOnlyDelta: FulcrumMissionContract = {
  ...base,
  domainTiers: [...base.domainTiers, { registrableDomain: 'plos.org', tier: 'academic', tierValue: 0.8 }],
};

const weightOnlyDelta: FulcrumMissionContract = {
  ...tierOnlyDelta,
  components: tierOnlyDelta.components.map((c) =>
    c.component === 'demand' ? { ...c, weight: 0.5 } : c
  ),
};

async function main(): Promise<void> {
  console.log(`missionId=${missionId}`);

  const v1 = await compileFulcrumMissionContract({ contract: base, databaseUrl: DATABASE_URL });
  console.log('apply v1 (first-ever):', JSON.stringify(v1));

  const v1Repeat = await compileFulcrumMissionContract({ contract: base, databaseUrl: DATABASE_URL });
  console.log('apply v1 again (identical — expect no-op):', JSON.stringify(v1Repeat));

  const v2 = await compileFulcrumMissionContract({
    contract: tierOnlyDelta,
    databaseUrl: DATABASE_URL,
  });
  console.log('apply v2 (tier-only delta):', JSON.stringify(v2));

  const v3 = await compileFulcrumMissionContract({
    contract: weightOnlyDelta,
    databaseUrl: DATABASE_URL,
  });
  console.log('apply v3 (weight-only delta):', JSON.stringify(v3));

  const v3Repeat = await compileFulcrumMissionContract({
    contract: weightOnlyDelta,
    databaseUrl: DATABASE_URL,
  });
  console.log('apply v3 again (identical — expect no-op):', JSON.stringify(v3Repeat));

  const sql = createSql(DATABASE_URL);
  try {
    const weightVersions = await sql`
      SELECT version FROM weight_versions WHERE mission_id = ${missionId} ORDER BY version
    `;
    const domainTierVersions = await sql`
      SELECT version FROM domain_tier_versions WHERE mission_id = ${missionId} ORDER BY version
    `;
    console.log('weight_versions rows:', JSON.stringify(weightVersions));
    console.log('domain_tier_versions rows:', JSON.stringify(domainTierVersions));
  } finally {
    await sql.end({ timeout: 5 });
  }
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error('VERIFY_FAILED', error);
    process.exit(1);
  });
