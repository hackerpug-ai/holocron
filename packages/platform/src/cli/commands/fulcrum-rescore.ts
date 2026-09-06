/**
 * holo fulcrum:rescore <mission> — zero-inference recompute of every
 * candidate's belief score from already-admitted claims against the current
 * frozen weight version, plus the leader-comparison reconsider set
 * (FUL-PLAT-019's rescoreFulcrumMission). Thin CLI wiring only — the
 * aggregation/reconsider-set logic lives entirely in fulcrum/rescore.ts.
 */
import {
  type FulcrumRescoreResult,
  formatFulcrumRescoreStdout,
  rescoreFulcrumMission,
} from '../../fulcrum/rescore.ts';

export type FulcrumRescoreCommandResult = {
  ok: true;
  result: FulcrumRescoreResult;
  text: string;
};

export async function runFulcrumRescore(
  missionId: string,
  options?: { databaseUrl?: string }
): Promise<FulcrumRescoreCommandResult> {
  const result = await rescoreFulcrumMission(missionId, options);
  return { ok: true, result, text: formatFulcrumRescoreStdout(result) };
}
