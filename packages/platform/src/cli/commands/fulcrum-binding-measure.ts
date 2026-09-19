/**
 * holo fulcrum:binding-measure — thin CLI wiring for FUL-PLAT-025's
 * database-only capture measurement surface. This module (and every module
 * it imports) makes ZERO model/provider/fleet calls: it never imports
 * binding-capture.ts, model-client.ts, or anything under
 * packages/platform/src/inference/. Real logic lives in
 * packages/platform/src/fulcrum/binding-measure.ts.
 */
import { createSql } from '../../db/client.ts';
import { resolveHolocronNonprodDatabaseUrl } from '../../db/connection.ts';
import type { AssayMetricResult } from '../../fulcrum/binding-assay-metric.ts';
import type { ChallengeMetricResult } from '../../fulcrum/binding-challenge-metric.ts';
import {
  assertComparableBindings,
  type BindingComparisonResult,
  type BindingMeasurementResult,
  loadAssayQuoteCheckMeasurement,
  loadBindingMeasurementInput,
  loadChallengeRefutingMeasurement,
} from '../../fulcrum/binding-measure.ts';

async function withSql<T>(fn: (sql: ReturnType<typeof createSql>) => Promise<T>): Promise<T> {
  const databaseUrl = resolveHolocronNonprodDatabaseUrl({ context: 'fulcrum binding-measure CLI' });
  const sql = createSql(databaseUrl);
  try {
    return await fn(sql);
  } finally {
    await sql.end({ timeout: 5 });
  }
}

/** FUL-PLAT-025's raw counts/digests, extended (FUL-PLAT-022) with the real
 * ASSAY quote-check metric and (FUL-PLAT-023) with the real CHALLENGE
 * refuting-gate-pass metric — read-only materializations from durable
 * evidence, never a mutable metric table. */
export type BindingMeasurementResultWithAssay = BindingMeasurementResult & {
  assay: AssayMetricResult;
  challenge: ChallengeMetricResult;
};

export type BindingMeasureCommandResult =
  | { ok: true; result: BindingMeasurementResultWithAssay }
  | {
      ok: true;
      result: {
        comparison: BindingComparisonResult;
        a: BindingMeasurementResultWithAssay;
        b: BindingMeasurementResultWithAssay;
      };
    };

async function measureWithAssay(
  sql: Parameters<typeof loadBindingMeasurementInput>[0],
  captureId: string
): Promise<BindingMeasurementResultWithAssay> {
  const base = await loadBindingMeasurementInput(sql, { captureId });
  const assay = await loadAssayQuoteCheckMeasurement(sql, { captureId });
  const challenge = await loadChallengeRefutingMeasurement(sql, { captureId });
  return { ...base, assay, challenge };
}

export async function runFulcrumBindingMeasure(input: {
  captureId: string;
  compareCaptureId?: string;
}): Promise<BindingMeasureCommandResult> {
  return withSql(async (sql) => {
    const a = await measureWithAssay(sql, input.captureId);
    if (!input.compareCaptureId) {
      return { ok: true, result: a };
    }
    const b = await measureWithAssay(sql, input.compareCaptureId);
    const comparison = assertComparableBindings(a, b);
    return { ok: true, result: { comparison, a, b } };
  });
}
