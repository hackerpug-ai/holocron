/**
 * holo fulcrum:mission-apply <folder> — compile+apply a Fulcrum mission's
 * fitness contract folder (`<folder>/contract.json`) through the real
 * versioned compile service (FUL-PLAT-017's compileFulcrumMissionContractFolder).
 * Thin CLI wiring only — the delta-aware ladder-advance logic lives entirely
 * in fulcrum/contract-compile.ts; this module just calls it and formats the
 * UC-GATE-01 stdout contract.
 */
import {
  compileFulcrumMissionContractFolder,
  type FulcrumContractCompileResult,
  formatFulcrumApplyStdout,
} from '../../fulcrum/contract-compile.ts';

export type FulcrumMissionApplyCommandResult = {
  ok: true;
  result: FulcrumContractCompileResult;
  text: string;
};

export async function runFulcrumMissionApply(
  folderPath: string,
  options?: { databaseUrl?: string; replaceLadder?: boolean }
): Promise<FulcrumMissionApplyCommandResult> {
  const result = await compileFulcrumMissionContractFolder(folderPath, options);
  return { ok: true, result, text: formatFulcrumApplyStdout(result) };
}
