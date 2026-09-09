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
import {
  assertComparableBindings,
  type BindingComparisonResult,
  type BindingMeasurementResult,
  loadBindingMeasurementInput,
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

export type BindingMeasureCommandResult =
  | { ok: true; result: BindingMeasurementResult }
  | {
      ok: true;
      result: {
        comparison: BindingComparisonResult;
        a: BindingMeasurementResult;
        b: BindingMeasurementResult;
      };
    };

export async function runFulcrumBindingMeasure(input: {
  captureId: string;
  compareCaptureId?: string;
}): Promise<BindingMeasureCommandResult> {
  return withSql(async (sql) => {
    const a = await loadBindingMeasurementInput(sql, { captureId: input.captureId });
    if (!input.compareCaptureId) {
      return { ok: true, result: a };
    }
    const b = await loadBindingMeasurementInput(sql, { captureId: input.compareCaptureId });
    const comparison = assertComparableBindings(a, b);
    return { ok: true, result: { comparison, a, b } };
  });
}
