/**
 * holo fulcrum:reassay <mission> — re-run the real admission gate against
 * every claim still provisional for `domain_unclassified`, against the
 * mission's CURRENT active ladder (FUL-PLAT-018's reassayFulcrumMission).
 * Thin CLI wiring only — the re-assay logic lives entirely in
 * fulcrum/reassay.ts.
 */
import {
  type FulcrumReassayResult,
  formatFulcrumReassayStdout,
  reassayFulcrumMission,
} from '../../fulcrum/reassay.ts';

export type FulcrumReassayCommandResult = {
  ok: true;
  result: FulcrumReassayResult;
  text: string;
};

export async function runFulcrumReassay(
  missionId: string,
  options?: { databaseUrl?: string }
): Promise<FulcrumReassayCommandResult> {
  const result = await reassayFulcrumMission(missionId, options);
  return { ok: true, result, text: formatFulcrumReassayStdout(result) };
}
