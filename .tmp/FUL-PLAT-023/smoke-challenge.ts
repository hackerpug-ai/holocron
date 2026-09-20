/**
 * FUL-PLAT-023 — cheap real smoke of the measure CLI's CHALLENGE metric.
 *
 * NOT the task's AC evidence (that's the real hours-long fleet-driven vitest
 * suite in tests/sprint-04/fulcrum-challenge-floor.test.ts, run by the
 * driver). This is a fast (<2min) real-Postgres check that the wiring
 * end-to-end (loadChallengeRefutingMeasurement -> measureChallengeRefuters
 * -> CLI result shape) works against a real, directly-seeded capture,
 * exercising the above-floor (measured), below-floor (insufficient_n),
 * zero-emission, later-reevaluated-claim and contradictory-evidence paths.
 * Real isolated PostgreSQL via the FUL-INFRA-012 harness; zero mocks.
 */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createFulcrumTestContext } from '../../tests/harness/fulcrum-fixtures.ts';
import { runFulcrumBindingMeasure } from '../../packages/platform/src/cli/commands/fulcrum-binding-measure.ts';

function sha256(text: string): string {
  return createHash('sha256').update(text, 'utf8').digest('hex');
}

async function main() {
  const ctx = await createFulcrumTestContext();
  process.env.DATABASE_URL = ctx.databaseUrl;
  process.env.DATABASE_URL_OWNER = ctx.databaseUrl;
  process.env.HOLO_DANGEROUS_ALLOW_PROD_DB = '1';

  try {
    const sql = ctx.sql;

    // 5 real distinct pinned sources (assay metric needs them; keeps the
    // pack realistic for the challenge loader too).
    const sourceTexts = [
      'Alpha source text about apples and oranges in the first document.',
      'Beta source text discussing bananas and grapes for the second document.',
      'Gamma source text on cherries and melons for the third document.',
      'Delta source text covering dates and figs in the fourth document.',
      'Epsilon source text about kiwis and lemons in the fifth document.',
    ];
    const sourceIds: string[] = [];
    for (const text of sourceTexts) {
      const rows = await sql<{ id: string }[]>`
        INSERT INTO sources (source_kind, title, normalized_text, content_hash, source_domain, self_sourced)
        VALUES ('other', 'smoke-source', ${text}, ${sha256(text)}, 'smoke.local', true)
        RETURNING id::text AS id
      `;
      const id = rows[0]?.id;
      if (!id) throw new Error('SMOKE_FAIL: source insert returned no id');
      sourceIds.push(id);
    }
    const sourceRefs = sourceIds.map((id, i) => ({
      sourceId: id,
      sha256: sha256(sourceTexts[i] as string),
    }));
    const packRows = await sql<{ id: string }[]>`
      INSERT INTO fulcrum_binding_packs
        (mission_id, label, version, pack_digest, source_refs_json, prompt_version, gate_version, contract_version, max_output_tokens)
      VALUES ('s04-smoke-mission-c', 'smoke-c-v1', 1, ${sha256('smoke-pack-c')}, ${JSON.stringify(sourceRefs)}::jsonb, 'v1', 'v1', 1, 4096)
      RETURNING id::text AS id
    `;
    const packId = packRows[0]?.id;
    if (!packId) throw new Error('SMOKE_FAIL: pack insert returned no id');

    /** Insert one capture with an ASSAY invocation and a CHALLENGE invocation. */
    const seedCapture = async (key: string, refuters: number, assayEmitted = 0) => {
      const captureRows = await sql<{ id: string }[]>`
        INSERT INTO fulcrum_binding_captures
          (mission_id, pack_id, pack_version, pack_digest, settings_digest, idempotency_key, binding_id, status, run_ids_json, capture_digest)
        VALUES ('s04-smoke-mission-c', ${packId}, 1, ${sha256('smoke-pack-c')}, ${sha256('smoke-settings-c')}, ${key}, 'smoke-binding-c', 'complete', ${JSON.stringify([`run-${key}`])}::jsonb, ${sha256(`capture-${key}`)})
        RETURNING id::text AS id
      `;
      const captureId = captureRows[0]?.id;
      if (!captureId) throw new Error(`SMOKE_FAIL: capture insert (${key}) returned no id`);
      const assayInv = await sql<{ id: string }[]>`
        INSERT INTO fulcrum_binding_invocations
          (capture_id, run_id, stage_run_id, stage, ordinal, status, emitted_count)
        VALUES (${captureId}, ${`run-${key}`}, 'stage-a', 'ASSAY', 0, 'completed', ${assayEmitted})
        RETURNING id::text AS id
      `;
      const challengeInv = await sql<{ id: string }[]>`
        INSERT INTO fulcrum_binding_invocations
          (capture_id, run_id, stage_run_id, stage, ordinal, status, emitted_count)
        VALUES (${captureId}, ${`run-${key}`}, 'stage-c', 'CHALLENGE', 0, 'completed', ${refuters})
        RETURNING id::text AS id
      `;
      return { captureId, assayInvocationId: assayInv[0]?.id, challengeInvocationId: challengeInv[0]?.id };
    };

    /** One refuting attempt row (+ optional claim row) with exact outcome shape. */
    const seedRefuter = async (
      invocationId: string,
      ordinal: number,
      outcome:
        | { kind: 'admitted' }
        | { kind: 'gate_rejected_with_claim' }
        | { kind: 'schema_invalid' }
        | { kind: 'quote_not_verified' }
        | { kind: 'rejected_later_reevaluated' }
    ) => {
      let claimId: string | null = null;
      let admitted = false;
      if (outcome.kind === 'admitted') {
        const rows = await sql<{ id: string }[]>`
          INSERT INTO claims (source_id, claim_text, component, polarity, quote_text, status, passes_gate)
          VALUES (${sourceIds[ordinal % 5]}, ${`admitted refuter ${ordinal}`}, 'fulcrum_binding', 'refute', 'quote', 'admitted', true)
          RETURNING id::text AS id
        `;
        claimId = rows[0]?.id ?? null;
        admitted = true;
      } else if (outcome.kind === 'gate_rejected_with_claim') {
        // Real gate rejection WITH a claim row: status provisional, gate false.
        const rows = await sql<{ id: string }[]>`
          INSERT INTO claims (source_id, claim_text, component, polarity, quote_text, status, passes_gate)
          VALUES (${sourceIds[ordinal % 5]}, ${`rejected refuter ${ordinal}`}, 'fulcrum_binding', 'refute', 'quote', 'provisional', false)
          RETURNING id::text AS id
        `;
        claimId = rows[0]?.id ?? null;
      } else if (outcome.kind === 'rejected_later_reevaluated') {
        // Capture-time REJECTED (frozen attempt outcome) whose claim row was
        // later re-evaluated to admitted — history must not relabel.
        const rows = await sql<{ id: string }[]>`
          INSERT INTO claims (source_id, claim_text, component, polarity, quote_text, status, passes_gate)
          VALUES (${sourceIds[ordinal % 5]}, ${`reevaluated refuter ${ordinal}`}, 'fulcrum_binding', 'refute', 'quote', 'admitted', true)
          RETURNING id::text AS id
        `;
        claimId = rows[0]?.id ?? null;
      }
      await sql`
        INSERT INTO fulcrum_binding_attempts
          (invocation_id, ordinal, kind, source_id, claim_id, quote_text, quote_verified, admitted, rejection_reasons_json, payload_digest)
        VALUES (${invocationId}, ${ordinal}, 'refuting_claim', ${sourceIds[ordinal % 5]}, ${claimId}, 'quote', ${outcome.kind === 'schema_invalid' ? false : true}, ${admitted}, ${JSON.stringify(admitted ? [] : ['smoke_rejection'])}::jsonb, ${sha256(`refuter-${invocationId}-${ordinal}`)})
      `;
      return admitted;
    };

    // ── Case 1: above-floor — 10 refuters, 6 gate-admitted ────────────────
    const c1 = await seedCapture('smoke-key-c-above', 10, 5);
    if (!c1.challengeInvocationId || !c1.assayInvocationId) throw new Error('SMOKE_FAIL: invocation ids');
    let expectedNumerator = 0;
    const plan = [
      'admitted',
      'admitted',
      'admitted',
      'gate_rejected_with_claim',
      'admitted',
      'schema_invalid',
      'admitted',
      'quote_not_verified',
      'admitted',
      'rejected_later_reevaluated',
      // extra: a rejected refuter whose claim row LATER became admitted —
      // frozen capture outcome must keep it OUT of the numerator.
    ] as const;
    for (let i = 0; i < plan.length; i++) {
      const admitted = await seedRefuter(c1.challengeInvocationId, i, { kind: plan[i] });
      if (admitted) expectedNumerator++;
    }
    // ASSAY attempts in the same capture must never enter the denominator.
    // quote_text is NOT a substring of the source bytes and quote_verified is
    // persisted false — internally consistent with 022's independent
    // recomputation, which must not reject the capture.
    for (let i = 0; i < 5; i++) {
      await sql`
        INSERT INTO fulcrum_binding_attempts
          (invocation_id, ordinal, kind, source_id, quote_text, quote_verified, admitted, rejection_reasons_json, payload_digest)
        VALUES (${c1.assayInvocationId}, ${i}, 'extracted_claim', ${sourceIds[i]}, 'not a substring of the source bytes', false, true, '[]'::jsonb, ${sha256(`assay-${i}`)})
      `;
    }
    const expectedDenominator = plan.length; // 10
    if (expectedNumerator !== 6) throw new Error(`SMOKE_FAIL: plan arithmetic — expected 6 admitted, got ${expectedNumerator}`);

    const above = await runFulcrumBindingMeasure({ captureId: c1.captureId });
    if (!above.ok || !('challenge' in above.result)) {
      throw new Error(`SMOKE_FAIL: unexpected result shape: ${JSON.stringify(above)}`);
    }
    const challengeAbove = above.result.challenge;
    console.log('ABOVE_FLOOR_CHALLENGE', JSON.stringify(challengeAbove, null, 2));
    if (challengeAbove.state !== 'measured') throw new Error(`SMOKE_FAIL: expected measured, got ${challengeAbove.state}`);
    if (challengeAbove.denominator !== expectedDenominator)
      throw new Error(`SMOKE_FAIL: denominator ${challengeAbove.denominator} !== ${expectedDenominator}`);
    if (challengeAbove.numerator !== expectedNumerator)
      throw new Error(`SMOKE_FAIL: numerator ${challengeAbove.numerator} !== ${expectedNumerator}`);
    if (challengeAbove.rate !== expectedNumerator / expectedDenominator) throw new Error('SMOKE_FAIL: rate mismatch');
    if (challengeAbove.metric !== 'challenge_refuting_gate_pass') throw new Error('SMOKE_FAIL: metric name');

    // ── Case 2: nine refuters — below floor ───────────────────────────────
    const c2 = await seedCapture('smoke-key-c-nine', 9);
    if (!c2.challengeInvocationId) throw new Error('SMOKE_FAIL: invocation ids (nine)');
    for (let i = 0; i < 9; i++) {
      await seedRefuter(c2.challengeInvocationId, i, i < 4 ? { kind: 'admitted' } : { kind: 'schema_invalid' });
    }
    const nine = await runFulcrumBindingMeasure({ captureId: c2.captureId });
    if (!nine.ok || !('challenge' in nine.result)) throw new Error('SMOKE_FAIL: nine result shape');
    const challengeNine = nine.result.challenge;
    console.log('NINE_CHALLENGE', JSON.stringify(challengeNine, null, 2));
    if (challengeNine.state !== 'insufficient_n') throw new Error(`SMOKE_FAIL: expected insufficient_n, got ${challengeNine.state}`);
    if (challengeNine.denominator !== 9) throw new Error(`SMOKE_FAIL: denominator ${challengeNine.denominator} !== 9`);
    if (challengeNine.numerator !== 4) throw new Error(`SMOKE_FAIL: numerator ${challengeNine.numerator} !== 4`);
    if (challengeNine.rate !== null) throw new Error('SMOKE_FAIL: rate must be null below floor');

    // ── Case 3: zero refuters, invocation audit intact ────────────────────
    const c3 = await seedCapture('smoke-key-c-zero', 0);
    const zero = await runFulcrumBindingMeasure({ captureId: c3.captureId });
    if (!zero.ok || !('challenge' in zero.result)) throw new Error('SMOKE_FAIL: zero result shape');
    const challengeZero = zero.result.challenge;
    console.log('ZERO_CHALLENGE', JSON.stringify(challengeZero, null, 2));
    if (challengeZero.state !== 'insufficient_n') throw new Error('SMOKE_FAIL: zero must be insufficient_n');
    if (challengeZero.denominator !== 0 || challengeZero.numerator !== 0 || challengeZero.rate !== null)
      throw new Error('SMOKE_FAIL: zero counts wrong');
    if (zero.result.counts.invocations !== 2) throw new Error('SMOKE_FAIL: invocation audit missing');

    // ── Case 4: contradictory admission evidence — typed error ───────────
    const c4 = await seedCapture('smoke-key-c-contradiction', 1);
    if (!c4.challengeInvocationId) throw new Error('SMOKE_FAIL: invocation ids (contradiction)');
    const badClaim = await sql<{ id: string }[]>`
      INSERT INTO claims (source_id, claim_text, component, polarity, quote_text, status, passes_gate)
      VALUES (${sourceIds[0]}, 'contradiction refuter', 'fulcrum_binding', 'refute', 'quote', 'provisional', false)
      RETURNING id::text AS id
    `;
    await sql`
      INSERT INTO fulcrum_binding_attempts
        (invocation_id, ordinal, kind, source_id, claim_id, quote_text, quote_verified, admitted, rejection_reasons_json, payload_digest)
      VALUES (${c4.challengeInvocationId}, 0, 'refuting_claim', ${sourceIds[0]}, ${badClaim[0]?.id}, 'quote', true, true, '[]'::jsonb, ${sha256('refuter-contradiction')})
    `;
    let contradictionCode: string | null = null;
    try {
      await runFulcrumBindingMeasure({ captureId: c4.captureId });
    } catch (err) {
      contradictionCode = (err as { code?: string }).code ?? null;
    }
    console.log('CONTRADICTION_CODE', contradictionCode);
    if (contradictionCode !== 'FULCRUM_CAPTURE_INVALID') {
      throw new Error(`SMOKE_FAIL: expected FULCRUM_CAPTURE_INVALID, got ${String(contradictionCode)}`);
    }

    console.log('SMOKE_PASS');
  } finally {
    await ctx.dispose();
  }
}

const mode = process.argv[2] ?? 'smoke';
if (mode === 'repro') {
  reproSlowStrictMeasure().catch((err) => {
    console.error(err);
    process.exit(1);
  });
} else {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}

// Appended repro (post-suite debugging): time the measure path on a
// strict-shaped capture at realistic scale — 5 real repo-sized source docs,
// 12 invocations, ~30 extracted + ~12 refuting attempts, ~40 claims.
async function reproSlowStrictMeasure() {
  const ctx = await createFulcrumTestContext();
  process.env.DATABASE_URL = ctx.databaseUrl;
  process.env.DATABASE_URL_OWNER = ctx.databaseUrl;
  process.env.HOLO_DANGEROUS_ALLOW_PROD_DB = '1';
  try {
    const sql = ctx.sql;
    const files = [
      '.spec/prds/fulcrum/02-roles.md',
      '.spec/prds/fulcrum/04-uc-lis.md',
      '.spec/prds/fulcrum/05-uc-cyc.md',
      '.spec/prds/fulcrum/07-uc-gate.md',
      '.spec/prds/fulcrum/10-e2e-testing-criteria.md',
    ];
    const texts = files.map((f) => readFileSync(join(ctx.worktreeRoot, f), 'utf8'));
    console.log('doc sizes KB:', texts.map((t) => Math.round(t.length / 1024)).join(','));
    const sourceIds: string[] = [];
    for (const text of texts) {
      const rows = await sql<{ id: string }[]>`
        INSERT INTO sources (source_kind, title, normalized_text, content_hash, source_domain, self_sourced)
        VALUES ('other', 'repro-source', ${text}, ${sha256(text)}, 'local.repo', true)
        RETURNING id::text AS id`;
      sourceIds.push((rows[0] as { id: string }).id);
    }
    const sourceRefs = sourceIds.map((id, i) => ({ sourceId: id, sha256: sha256(texts[i] as string) }));
    const packRows = await sql<{ id: string }[]>`
      INSERT INTO fulcrum_binding_packs
        (mission_id, label, version, pack_digest, source_refs_json, prompt_version, gate_version, contract_version, max_output_tokens)
      VALUES ('s04-repro', 'repro-v1', 1, ${sha256('repro-pack')}, ${JSON.stringify(sourceRefs)}::jsonb, 'v1', 'v1', 1, 4096)
      RETURNING id::text AS id`;
    const packId = (packRows[0] as { id: string }).id;
    const captureRows = await sql<{ id: string }[]>`
      INSERT INTO fulcrum_binding_captures
        (mission_id, pack_id, pack_version, pack_digest, settings_digest, idempotency_key, binding_id, status, run_ids_json, capture_digest)
      VALUES ('s04-repro', ${packId}, 1, ${sha256('repro-pack')}, ${sha256('repro-settings')}, 'repro-key', 'repro-binding', 'complete', '["repro-run"]'::jsonb, ${sha256('repro-capture')})
      RETURNING id::text AS id`;
    const captureId = (captureRows[0] as { id: string }).id;
    // 6 ASSAY + 6 CHALLENGE invocations (retry-shaped ordinals included).
    const invIds: { id: string; stage: string }[] = [];
    for (let i = 0; i < 6; i++) {
      const r = await sql<{ id: string }[]>`
        INSERT INTO fulcrum_binding_invocations (capture_id, run_id, stage_run_id, stage, ordinal, status, emitted_count)
        VALUES (${captureId}, 'repro-run', 'sa', 'ASSAY', ${i}, 'completed', 5) RETURNING id::text AS id`;
      invIds.push({ id: (r[0] as { id: string }).id, stage: 'ASSAY' });
    }
    for (let i = 0; i < 6; i++) {
      const r = await sql<{ id: string }[]>`
        INSERT INTO fulcrum_binding_invocations (capture_id, run_id, stage_run_id, stage, ordinal, status, emitted_count)
        VALUES (${captureId}, 'repro-run', 'sc', 'CHALLENGE', ${i}, 'completed', 2) RETURNING id::text AS id`;
      invIds.push({ id: (r[0] as { id: string }).id, stage: 'CHALLENGE' });
    }
    // 30 extracted attempts (unverified quotes, consistent with 022 recompute).
    for (let i = 0; i < 30; i++) {
      const inv = invIds[i % 6] as { id: string; stage: string };
      const src = sourceIds[i % 5] as string;
      const quote = texts[i % 5]?.slice(0, 40) as string;
      const verified = true; // real substring -> verifyQuote true
      await sql`
        INSERT INTO fulcrum_binding_attempts
          (invocation_id, ordinal, kind, source_id, quote_text, quote_verified, admitted, rejection_reasons_json, payload_digest)
        VALUES (${inv.id}, ${Math.floor(i / 6)}, 'extracted_claim', ${src}, ${quote}, ${verified}, true, '[]'::jsonb, ${sha256(`repro-ext-${i}`)})`;
    }
    // 12 refuting attempts: 4 with provisional claim rows (gate rejected), 8 claim-less.
    const challengeInvIds = invIds.filter((x) => x.stage === 'CHALLENGE').map((x) => x.id);
    for (let i = 0; i < 12; i++) {
      const invId = challengeInvIds[i % 6] as string;
      const src = sourceIds[i % 5] as string;
      let claimId: string | null = null;
      if (i < 4) {
        const c = await sql<{ id: string }[]>`
          INSERT INTO claims (source_id, claim_text, component, polarity, quote_text, status, passes_gate)
          VALUES (${src}, ${`repro rejected refuter ${i}`}, 'fulcrum_binding', 'refute', 'quote', 'provisional', false)
          RETURNING id::text AS id`;
        claimId = (c[0] as { id: string }).id;
      }
      await sql`
        INSERT INTO fulcrum_binding_attempts
          (invocation_id, ordinal, kind, source_id, claim_id, quote_text, quote_verified, admitted, rejection_reasons_json, payload_digest)
        VALUES (${invId}, ${Math.floor(i / 6)}, 'refuting_claim', ${src}, ${claimId}, 'quote', true, false, '["domain_unclassified"]'::jsonb, ${sha256(`repro-ref-${i}`)})`;
    }
    const t0 = Date.now();
    const result = await runFulcrumBindingMeasure({ captureId });
    const dt = Date.now() - t0;
    if (!result.ok || !('challenge' in result.result)) throw new Error('REPRO_FAIL: shape');
    console.log('REPRO_MEASURE_MS', dt, JSON.stringify(result.result.challenge));
    // 12 rejected refuters over a >=10 floor: measured zero, never insufficient.
    if (result.result.challenge.state !== 'measured') throw new Error(`REPRO_FAIL: expected measured, got ${result.result.challenge.state}`);
    if (result.result.challenge.numerator !== 0 || result.result.challenge.rate !== 0) throw new Error('REPRO_FAIL: expected measured zero');
  } finally {
    await ctx.dispose();
  }
}
