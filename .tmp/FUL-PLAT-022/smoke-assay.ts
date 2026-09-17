/**
 * FUL-PLAT-022 — cheap real smoke of the measure CLI's ASSAY metric.
 *
 * NOT the task's AC evidence (that's the real hours-long fleet-driven vitest
 * suite in tests/sprint-04/fulcrum-assay-floor.test.ts, run by the driver).
 * This is a fast (<8min) real-Postgres check that the wiring end-to-end
 * (loadAssayQuoteCheckMeasurement -> measureAssayQuoteChecks -> CLI result
 * shape) actually works against a real, directly-seeded capture, exercising
 * both above-floor (measured) and below-floor (insufficient_n) paths and the
 * quote-verification-vs-admission distinction (AC-3). Real isolated
 * PostgreSQL via the FUL-INFRA-012 harness; zero mocks.
 */
import { createHash } from 'node:crypto';
import { createFulcrumTestContext } from '../../tests/harness/fulcrum-fixtures.ts';
import { verifyQuote } from '../../packages/platform/src/fulcrum/gate/verify-quote.ts';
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

    // 5 real distinct pinned sources with real normalized_text bytes.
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

    // One real pack pinning all 5 sources.
    const sourceRefs = sourceIds.map((id, i) => ({ sourceId: id, sha256: sha256(sourceTexts[i] as string) }));
    const packRows = await sql<{ id: string }[]>`
      INSERT INTO fulcrum_binding_packs
        (mission_id, label, version, pack_digest, source_refs_json, prompt_version, gate_version, contract_version, max_output_tokens)
      VALUES ('s04-smoke-mission', 'smoke-v1', 1, ${sha256('smoke-pack')}, ${JSON.stringify(sourceRefs)}::jsonb, 'v1', 'v1', 1, 4096)
      RETURNING id::text AS id
    `;
    const packId = packRows[0]?.id;
    if (!packId) throw new Error('SMOKE_FAIL: pack insert returned no id');

    // Above-floor capture: 20 extracted_claim attempts across all 5 sources,
    // exact-quote (verified) for the first 12, unrelated garbage (unverified)
    // for the rest.
    const captureRows = await sql<{ id: string }[]>`
      INSERT INTO fulcrum_binding_captures
        (mission_id, pack_id, pack_version, pack_digest, settings_digest, idempotency_key, binding_id, status, run_ids_json, capture_digest)
      VALUES ('s04-smoke-mission', ${packId}, 1, ${sha256('smoke-pack')}, ${sha256('smoke-settings')}, 'smoke-key-above', 'smoke-binding-a', 'complete', '["smoke-run-1"]'::jsonb, ${sha256('smoke-capture-above')})
      RETURNING id::text AS id
    `;
    const captureId = captureRows[0]?.id;
    if (!captureId) throw new Error('SMOKE_FAIL: capture insert returned no id');

    const invRows = await sql<{ id: string }[]>`
      INSERT INTO fulcrum_binding_invocations
        (capture_id, run_id, stage_run_id, stage, ordinal, status, emitted_count)
      VALUES (${captureId}, 'smoke-run-1', 'smoke-stage-1', 'ASSAY', 0, 'completed', 21)
      RETURNING id::text AS id
    `;
    const invocationId = invRows[0]?.id;
    if (!invocationId) throw new Error('SMOKE_FAIL: invocation insert returned no id');

    let expectedNumerator = 0;
    for (let i = 0; i < 20; i++) {
      const sourceId = sourceIds[i % 5] as string;
      const sourceText = sourceTexts[i % 5] as string;
      const verified = i < 12;
      const quoteText = verified
        ? sourceText.slice(0, 15) // real exact substring
        : `unrelated garbage text ${i}`; // real, but not a substring
      const recomputed = verifyQuote(quoteText, sourceText);
      if (recomputed !== verified) {
        throw new Error(
          `SMOKE_FAIL: quote plan mismatch at i=${i}: expected verified=${verified}, verifyQuote()=${recomputed}`
        );
      }
      if (recomputed) expectedNumerator++;
      await sql`
        INSERT INTO fulcrum_binding_attempts
          (invocation_id, ordinal, kind, source_id, quote_text, quote_verified, admitted, rejection_reasons_json, payload_digest)
        VALUES (${invocationId}, ${i}, 'extracted_claim', ${sourceId}, ${quoteText}, ${recomputed}, ${verified}, '[]'::jsonb, ${sha256(`attempt-${i}`)})
      `;
    }

    // AC-3 smoke: one verified-but-REJECTED attempt (quote checks true,
    // admission false) proving numerator counts quote truth, not admission.
    await sql`
      INSERT INTO fulcrum_binding_attempts
        (invocation_id, ordinal, kind, source_id, quote_text, quote_verified, admitted, rejection_reasons_json, payload_digest)
      VALUES (${invocationId}, 20, 'extracted_claim', ${sourceIds[0]}, ${(sourceTexts[0] as string).slice(0, 15)}, true, false, '["smoke_grade_below_floor"]'::jsonb, ${sha256('attempt-verified-rejected')})
    `;
    expectedNumerator++;
    const expectedDenominator = 21;

    const aboveResult = await runFulcrumBindingMeasure({ captureId });
    if (!aboveResult.ok || !('assay' in aboveResult.result)) {
      throw new Error(`SMOKE_FAIL: unexpected above-floor result shape: ${JSON.stringify(aboveResult)}`);
    }
    const assayAbove = aboveResult.result.assay;
    console.log('ABOVE_FLOOR_RESULT', JSON.stringify(assayAbove, null, 2));
    if (assayAbove.state !== 'measured') throw new Error(`SMOKE_FAIL: expected measured, got ${assayAbove.state}`);
    if (assayAbove.denominator !== expectedDenominator)
      throw new Error(`SMOKE_FAIL: denominator ${assayAbove.denominator} !== ${expectedDenominator}`);
    if (assayAbove.numerator !== expectedNumerator)
      throw new Error(`SMOKE_FAIL: numerator ${assayAbove.numerator} !== ${expectedNumerator}`);
    if (assayAbove.sourceCount !== 5) throw new Error(`SMOKE_FAIL: sourceCount ${assayAbove.sourceCount} !== 5`);
    if (assayAbove.rate !== expectedNumerator / expectedDenominator)
      throw new Error(`SMOKE_FAIL: rate mismatch`);

    // Below-floor capture: only 5 real extracted_claim attempts (< 20).
    const captureRows2 = await sql<{ id: string }[]>`
      INSERT INTO fulcrum_binding_captures
        (mission_id, pack_id, pack_version, pack_digest, settings_digest, idempotency_key, binding_id, status, run_ids_json, capture_digest)
      VALUES ('s04-smoke-mission', ${packId}, 1, ${sha256('smoke-pack')}, ${sha256('smoke-settings')}, 'smoke-key-below', 'smoke-binding-b', 'complete', '["smoke-run-2"]'::jsonb, ${sha256('smoke-capture-below')})
      RETURNING id::text AS id
    `;
    const captureId2 = captureRows2[0]?.id;
    if (!captureId2) throw new Error('SMOKE_FAIL: capture2 insert returned no id');
    const invRows2 = await sql<{ id: string }[]>`
      INSERT INTO fulcrum_binding_invocations
        (capture_id, run_id, stage_run_id, stage, ordinal, status, emitted_count)
      VALUES (${captureId2}, 'smoke-run-2', 'smoke-stage-2', 'ASSAY', 0, 'completed', 5)
      RETURNING id::text AS id
    `;
    const invocationId2 = invRows2[0]?.id;
    if (!invocationId2) throw new Error('SMOKE_FAIL: invocation2 insert returned no id');
    for (let i = 0; i < 5; i++) {
      const sourceId = sourceIds[i] as string;
      const sourceText = sourceTexts[i] as string;
      const quoteText = sourceText.slice(0, 15);
      await sql`
        INSERT INTO fulcrum_binding_attempts
          (invocation_id, ordinal, kind, source_id, quote_text, quote_verified, admitted, rejection_reasons_json, payload_digest)
        VALUES (${invocationId2}, ${i}, 'extracted_claim', ${sourceId}, ${quoteText}, true, true, '[]'::jsonb, ${sha256(`attempt2-${i}`)})
      `;
    }

    const belowResult = await runFulcrumBindingMeasure({ captureId: captureId2 });
    if (!belowResult.ok || !('assay' in belowResult.result)) {
      throw new Error(`SMOKE_FAIL: unexpected below-floor result shape: ${JSON.stringify(belowResult)}`);
    }
    const assayBelow = belowResult.result.assay;
    console.log('BELOW_FLOOR_RESULT', JSON.stringify(assayBelow, null, 2));
    if (assayBelow.state !== 'insufficient_n')
      throw new Error(`SMOKE_FAIL: expected insufficient_n, got ${assayBelow.state}`);
    if (assayBelow.rate !== null) throw new Error(`SMOKE_FAIL: expected rate null, got ${assayBelow.rate}`);
    if (assayBelow.denominator !== 5) throw new Error(`SMOKE_FAIL: denominator ${assayBelow.denominator} !== 5`);

    console.log('SMOKE_PASS: real CLI ASSAY metric measured above-floor and insufficient_n below-floor correctly, against real seeded Postgres capture rows.');
  } finally {
    await ctx.dispose();
  }
}

main().catch((err) => {
  console.error('SMOKE_ERROR', err);
  process.exitCode = 1;
});
