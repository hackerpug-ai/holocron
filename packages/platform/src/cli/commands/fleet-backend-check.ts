/**
 * holo fleet:backend-check — name declared model/node pairs no node serves,
 * and manifest roles whose router /health rows are unhealthy or missing.
 *
 * Exit 0 only when every declared pair is served and every role matches a
 * healthy /health row. Exit 1 on stranded, unreachable, undeclared, or
 * unhealthy. Verdicts never come from the router's /v1/models alias list.
 */
import { resolve } from 'node:path';
import {
  defaultRepoRoot,
  formatBackendReachabilityText,
  runBackendReachabilityCheck,
} from '../../fleet/backend-reachability.ts';

export type FleetBackendCheckResult = {
  ok: boolean;
  text: string;
};

export async function runFleetBackendCheck(options?: {
  repoRoot?: string;
  configPath?: string | null;
  manifestPath?: string | null;
  json?: boolean;
}): Promise<FleetBackendCheckResult> {
  const repoRoot = options?.repoRoot ?? defaultRepoRoot();
  const report = await runBackendReachabilityCheck({
    repoRoot,
    configPath: options?.configPath ? resolve(options.configPath) : null,
    manifestPath: options?.manifestPath ? resolve(options.manifestPath) : null,
    manifestOverride: Boolean(options?.manifestPath),
  });
  return {
    ok: report.ok,
    text: formatBackendReachabilityText(report, options?.json ?? false),
  };
}
