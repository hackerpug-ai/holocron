/**
 * FUL-PLAT-020 standalone RED→GREEN verification harness.
 *
 * The task's official verify command targets
 * packages/platform/tests/integration/sprint-03/reconsider-brief.test.ts,
 * which is FUL-INFRA-010's scope (wave D, depends on FUL-PLAT-021) and does
 * not exist in this worktree yet — captured as RED under
 * .tmp/FUL-PLAT-020/cycle-1/red/official-verify-command.log ("No test files
 * found", not a failing assertion).
 *
 * This harness exercises the REAL renderer functions
 * (dossier-regenerator.ts, brief-renderer.ts) against REAL holocron_nonprod
 * Postgres — no stubs, no mocks — proving AC-1, AC-2's renderer half, and
 * AC-3 exactly as specified, plus both negative controls.
 */
import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createSql } from '../../packages/platform/src/db/client.ts';

const DB_URL = process.env.DATABASE_URL?.trim() || 'postgres://127.0.0.1:5432/holocron_nonprod';
if (!DB_URL.includes('/holocron_nonprod')) {
  throw new Error('FUL-PLAT-020 verify requires holocron_nonprod');
}

const ROOT = resolve(import.meta.dirname, '../..');
const PHASE = process.argv[2]; // 'red' | 'green'
if (PHASE !== 'red' && PHASE !== 'green') {
  throw new Error('usage: verify-reconsider-brief.ts <red|green>');
}

let passed = 0;
let failed = 0;
function assert(condition: boolean, message: string): void {
  if (condition) {
    passed += 1;
    console.log(`  [PASS] ${message}`);
  } else {
    failed += 1;
    console.error(`  [FAIL] ${message}`);
  }
}

async function insertSource(
  db: ReturnType<typeof createSql>,
  domain: string | null,
  label: string
): Promise<string> {
  const normalizedText = `FUL-PLAT-020 fixture source ${randomUUID()} — ${label}`;
  const { createHash } = await import('node:crypto');
  const contentHash = createHash('sha256').update(normalizedText).digest('hex');
  const rows = await db<{ id: string }[]>`
    INSERT INTO sources (source_kind, title, url, normalized_text, retrieved_at, source_domain, provenance_group, self_sourced, content_hash, metadata_json)
    VALUES (
      'web', ${`020 source (${label})`}, ${`https://${domain ?? 'example.test'}/example/${randomUUID().slice(0, 8)}`},
      ${normalizedText}, now(), ${domain}, 'web', false, ${contentHash},
      ${db.json({ fulcrum_it: 'true' })}
    )
    RETURNING id::text AS id
  `;
  const id = rows[0]?.id;
  if (!id) throw new Error('fixture: sources insert returned no id');
  return id;
}

async function insertClaim(
  db: ReturnType<typeof createSql>,
  candidateId: string,
  sourceId: string,
  status: 'admitted' | 'provisional',
  claimText: string
): Promise<string> {
  const rows = await db<{ id: string }[]>`
    INSERT INTO claims (source_id, claim_text, claim_category, candidate_id, component, polarity, status, quote_text, qualifying_grade, metadata_json)
    VALUES (
      ${sourceId}::uuid, ${claimText}, 'support', ${candidateId}::uuid,
      'demand', 'support', ${status}, ${claimText}, ${status === 'admitted' ? 0.8 : null},
      ${db.json({ fulcrum_it: 'true' })}
    )
    RETURNING id::text AS id
  `;
  const id = rows[0]?.id;
  if (!id) throw new Error('fixture: claims insert returned no id');
  await db`
    INSERT INTO claim_evidence_bindings (claim_id, source_id, source_domain, provenance_group, self_sourced)
    VALUES (${id}::uuid, ${sourceId}::uuid, (SELECT source_domain FROM sources WHERE id = ${sourceId}::uuid), 'web', 0)
  `;
  return id;
}

async function insertCandidate(
  db: ReturnType<typeof createSql>,
  missionId: string,
  stage: string,
  title: string,
  nicheKey: string
): Promise<string> {
  const rows = await db<{ id: string }[]>`
    INSERT INTO candidates (mission_id, stage, title, question, niche_key, metadata_json)
    VALUES (${missionId}, ${stage}, ${title}, 'Does the ledger preserve score history?', ${nicheKey}, ${db.json(
      { fulcrum_it: 'true' }
    )})
    RETURNING id::text AS id
  `;
  const id = rows[0]?.id;
  if (!id) throw new Error('fixture: candidates insert returned no id');
  return id;
}

async function insertBeliefScore(
  db: ReturnType<typeof createSql>,
  candidateId: string,
  score: number,
  weightVersion: number,
  domainTierVersion: number,
  contractVersion: number,
  daysAgo: number
): Promise<void> {
  await db`
    INSERT INTO belief_scores (candidate_id, weight_version, domain_tier_version, contract_version, score, components_json, created_at)
    VALUES (
      ${candidateId}::uuid, ${weightVersion}, ${domainTierVersion}, ${contractVersion}, ${score},
      ${db.json({ demand: {} })}, now() - ${`${daysAgo * 3600} seconds`}::interval
    )
  `;
}

async function main(): Promise<void> {
  const db = createSql(DB_URL);
  const { loadMaterialState, fingerprintMaterialState, renderFulcrumDossier, regenerateFulcrumDossiers } =
    await import('../../packages/platform/src/fulcrum/dossier-regenerator.ts');
  const { generateFulcrumBrief } = await import('../../packages/platform/src/fulcrum/brief-renderer.ts');

  try {
    const missionId = `ful-020-${PHASE}-${randomUUID()}`;
    console.log(`\n=== FUL-PLAT-020 ${PHASE.toUpperCase()} — mission ${missionId} ===`);

    // ---- AC-1 fixture: 1 candidate stamped v1 -> v2 -> v3, 1 admitted
    // (plos.org) claim, 1 provisional (never-laddered) claim. ------------
    const scoredCandidate = await insertCandidate(db, missionId, 'contender', 'demand-signal-01', missionId);
    await insertBeliefScore(db, scoredCandidate, 0.3, 1, 1, 1, 10);
    await insertBeliefScore(db, scoredCandidate, 0.45, 1, 2, 2, 5);
    await insertBeliefScore(db, scoredCandidate, 0.6, 2, 2, 3, 0);

    const plosSource = await insertSource(db, 'plos.org', 'plos admitted on re-assay');
    await insertClaim(db, scoredCandidate, plosSource, 'admitted', 'PLOS evidence admitted after re-assay.');
    const unclassifiedSource = await insertSource(db, 'never-laddered.example', 'unclassified domain');
    await insertClaim(
      db,
      scoredCandidate,
      unclassifiedSource,
      'provisional',
      'Evidence from a domain never added to any ladder.'
    );

    if (PHASE === 'red') {
      // RED: before this task's implementation, the dossier renders NO
      // score-history labels and NO Admission lines — assert their absence.
      const state = await loadMaterialState(db, missionId);
      const fingerprint = fingerprintMaterialState(state);
      const markdown = renderFulcrumDossier({ missionId, sourceRunId: randomUUID(), fingerprint, state });
      assert(!markdown.includes('Contract version:'), 'RED: dossier has no Contract version: label yet');
      assert(!markdown.includes('Prior score:'), 'RED: dossier has no Prior score: label yet');
      assert(!markdown.includes('Admission: admitted'), 'RED: dossier has no Admission: admitted line yet');
      assert(!markdown.includes('Admission: provisional'), 'RED: dossier has no Admission: provisional line yet');

      // Brief RED: no Reconsider section support yet.
      const leader = await insertCandidate(db, missionId, 'contender', 'niche-leader-01', 'niche-a');
      await insertBeliefScore(db, leader, 0.3, 2, 2, 3, 0);
      const retired = await insertCandidate(db, missionId, 'retired', 'sleep-window-cortisol-01', 'niche-a');
      await insertBeliefScore(db, retired, 0.75, 2, 2, 3, 0);
      const brief = await generateFulcrumBrief({ missionId, databaseUrl: DB_URL, root: ROOT });
      assert(
        !brief.markdown.includes('## Reconsider'),
        'RED: brief has no Reconsider section support yet'
      );
      // Note: sleep-window-cortisol-01 legitimately appears under the
      // pre-existing "Retired this cycle" section (it IS retired) — the RED
      // assertion that matters is the absence of the Reconsider HEADING above.
      return;
    }

    // ---- GREEN: AC-1 ----------------------------------------------------
    const state = await loadMaterialState(db, missionId);
    const fingerprint = fingerprintMaterialState(state);
    const markdown = renderFulcrumDossier({ missionId, sourceRunId: randomUUID(), fingerprint, state });

    for (const label of ['Contract version:', 'Domain tier version:', 'Weight version:', 'Prior score:', 'Current score:']) {
      const line = markdown.split('\n').find((l) => l.includes(label));
      assert(!!line, `AC-1: dossier contains "${label}"`);
      const value = line?.split(label)[1]?.trim();
      assert(!!value && value.length > 0, `AC-1: "${label}" has a non-empty value ("${value}")`);
    }
    assert(
      markdown.split('\n').some((l) => l.includes('plos.org') && l.includes('Admission: admitted')),
      'AC-1: plos.org evidence item renders Admission: admitted'
    );
    assert(
      markdown
        .split('\n')
        .some((l) => l.includes('never-laddered.example') && l.includes('Admission: provisional')),
      'AC-1: never-laddered evidence item renders Admission: provisional'
    );

    // ---- AC-1 negative control: a candidate with a current-generation row
    // (v3) but NO prior-generation row (v2) — belief_scores is append-only
    // (a real DB trigger), so the negative control adds a fresh candidate
    // missing its v2 row rather than deleting one. The mission-wide previous
    // contract version (2) is still established by scoredCandidate above, so
    // this candidate's missing v2 row must fail closed, not render blank.
    const noPriorCandidate = await insertCandidate(db, missionId, 'contender', 'no-prior-history-01', missionId);
    await insertBeliefScore(db, noPriorCandidate, 0.5, 2, 2, 3, 0);
    let failedClosed = false;
    try {
      const stateWithGap = await loadMaterialState(db, missionId);
      const fpGap = fingerprintMaterialState(stateWithGap);
      renderFulcrumDossier({ missionId, sourceRunId: randomUUID(), fingerprint: fpGap, state: stateWithGap });
    } catch (e) {
      failedClosed = e instanceof Error && e.message.includes('fail closed');
    }
    assert(failedClosed, 'AC-1 negative control: missing prior-generation row fails closed (throws), no blank label');

    // Confirm regenerateFulcrumDossiers ALSO fails closed end-to-end on this
    // same gapped mission — it must not swallow the render error into a fake
    // success (the full persistence path shares the same renderer).
    let regenFailedClosed = false;
    try {
      await regenerateFulcrumDossiers({ missionId, databaseUrl: DB_URL, root: ROOT });
    } catch (e) {
      regenFailedClosed = e instanceof Error && e.message.includes('fail closed');
    }
    assert(
      regenFailedClosed,
      'AC-1 negative control: regenerateFulcrumDossiers itself fails closed end-to-end (no fake success)'
    );

    // Full regen through the real persistence path on a SEPARATE, complete
    // mission (belief_scores is append-only — no way to remove the gap
    // candidate from the mission above to re-test the happy path there).
    const cleanMissionId = `${missionId}-clean`;
    const cleanCandidate = await insertCandidate(db, cleanMissionId, 'contender', 'demand-signal-01', cleanMissionId);
    await insertBeliefScore(db, cleanCandidate, 0.3, 1, 1, 1, 10);
    await insertBeliefScore(db, cleanCandidate, 0.45, 1, 2, 2, 5);
    await insertBeliefScore(db, cleanCandidate, 0.6, 2, 2, 3, 0);
    const regen = await regenerateFulcrumDossiers({ missionId: cleanMissionId, databaseUrl: DB_URL, root: ROOT });
    assert(regen.ok && regen.regenerated, 'AC-1: regenerateFulcrumDossiers writes a real dossier file');
    const onDisk = readFileSync(resolve(ROOT, regen.dossierPath), 'utf8');
    assert(onDisk.includes('Prior score:'), 'AC-1: the on-disk dossier file carries the score-history block');

    // ---- AC-2/AC-3: brief Reconsider section ----------------------------
    const leader = await insertCandidate(db, cleanMissionId, 'contender', 'niche-leader-01', 'niche-a');
    await insertBeliefScore(db, leader, 0.3, 2, 2, 3, 0);
    const retired = await insertCandidate(db, cleanMissionId, 'retired', 'sleep-window-cortisol-01', 'niche-a');
    await insertBeliefScore(db, retired, 0.75, 2, 2, 3, 0);

    const briefNonEmpty = await generateFulcrumBrief({ missionId: cleanMissionId, databaseUrl: DB_URL, root: ROOT });
    assert(briefNonEmpty.markdown.includes('## Reconsider'), 'AC-2: brief contains a Reconsider heading');
    const reconsiderBody = briefNonEmpty.markdown
      .split('## Reconsider\n')[1]
      ?.split('\n## ')[0];
    assert(
      !!reconsiderBody?.includes('sleep-window-cortisol-01'),
      'AC-2: Reconsider entry names sleep-window-cortisol-01'
    );

    // AC-3: sprint-02 sections survive alongside the new section.
    for (const heading of ['Movers', 'Seed pool', 'Discovery wildcard', 'Retired this cycle', 'Loop health']) {
      assert(briefNonEmpty.markdown.includes(`## ${heading}`), `AC-3: sprint-02 section "${heading}" survives`);
    }

    // AC-3 negative control: clear the reconsider set (retire the leader
    // instead, so nobody in the niche is beaten) and verify 0 Reconsider
    // headings while Movers/etc. remain.
    await db`UPDATE candidates SET stage = 'killed' WHERE id = ${retired}::uuid`;
    const briefEmpty = await generateFulcrumBrief({ missionId: cleanMissionId, databaseUrl: DB_URL, root: ROOT });
    assert(
      !briefEmpty.markdown.includes('## Reconsider'),
      'AC-3 negative control: 0 Reconsider headings when the reconsider set is empty'
    );
    assert(
      briefEmpty.markdown.includes('## Movers'),
      'AC-3 negative control: Movers section still present (preservation proven in the same run)'
    );
  } finally {
    await db.end({ timeout: 5 });
  }
}

main()
  .then(() => {
    console.log(`\n${PHASE.toUpperCase()} summary: ${passed} passed, ${failed} failed`);
    process.exit(failed > 0 ? 1 : 0);
  })
  .catch((e) => {
    console.error('harness error:', e);
    process.exit(1);
  });
