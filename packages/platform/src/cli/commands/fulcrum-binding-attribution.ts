/**
 * holo fulcrum:binding-attribution — FUL-PLAT-026 database-only reader for
 * committed Fulcrum cycle-binding attribution. This module makes ZERO
 * inference/provider calls of its own: `deriveInitialCycleFromCapture` only
 * projects ALREADY-PERSISTED FUL-PLAT-028 capture/invocation rows into the
 * append-only `fulcrum_cycle_bindings` ledger (once, idempotently); every
 * subsequent read is a plain SELECT. Real logic lives in
 * packages/platform/src/fulcrum/cycle-attribution.ts.
 */
import { createSql } from '../../db/client.ts';
import { resolveHolocronNonprodDatabaseUrl } from '../../db/connection.ts';
import {
  type CycleBindingSnapshot,
  deriveInitialCycleFromCapture,
  loadCycleBindingAttribution,
} from '../../fulcrum/cycle-attribution.ts';

export type FulcrumBindingAttributionResult = {
  runId: string;
  cycles: CycleBindingSnapshot[];
};

export async function runFulcrumBindingAttribution(input: {
  runId: string;
  cycleIndex?: number;
}): Promise<{ ok: true; result: FulcrumBindingAttributionResult }> {
  const databaseUrl = resolveHolocronNonprodDatabaseUrl({
    context: 'fulcrum binding-attribution CLI',
  });
  const sql = createSql(databaseUrl);
  try {
    // Idempotent, database-only: derives cycle 0 from an already-persisted
    // capture on first read only; every later read is a plain SELECT.
    await deriveInitialCycleFromCapture(sql, { runId: input.runId });
    const result = await loadCycleBindingAttribution(sql, {
      runId: input.runId,
      cycleIndex: input.cycleIndex,
    });
    return { ok: true, result };
  } finally {
    await sql.end({ timeout: 5 });
  }
}
