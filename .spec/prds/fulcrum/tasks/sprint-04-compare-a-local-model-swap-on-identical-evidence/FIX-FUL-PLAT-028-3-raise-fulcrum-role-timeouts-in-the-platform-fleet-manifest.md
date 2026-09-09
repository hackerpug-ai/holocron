# Task FIX-FUL-PLAT-028-3: Raise Fulcrum role timeouts in the platform fleet manifest to match the real router

> Sprint: [Sprint 04](./SPRINT.md)
> Status: ✅ Completed
> Commit: e6730159c9cd463dfab1bb59ae17969ca3fcdae3
> Type: FIX
> Priority: P0
> Points: 1
> Assignee: mastra-implementer
> Reviewer: mastra-reviewer
> Proposed By: kb-run-sprint driver (driver-run AC-4 verify, run3-driver.log)
> Remediated By: mastra-implementer
> TDD Mode: skipped
> RED_GREEN_REQUIRED: no

## What this does

Raise `timeoutMs` for the `divergent` and `convergent` roles in `packages/platform/fleet/manifest.json` from 120000/180000 to 600000, matching the fleet router's per-deployment timeout (600s) so realistically-sized Fulcrum ASSAY/CHALLENGE calls through the real local models can complete.

## Why

Driver-run verify evidence (`.tmp/FUL-PLAT-028/cycle-3/green/run3-driver.log` in the FUL-PLAT-028 worktree): AC-1/2/3 pass; AC-4 fails with `completedChallenge` undefined — the CHALLENGE call through `convergent` (Muse-Glimmer-30B-4bit on inference2, the only reachable node while inference1 is hung) cannot finish inside the manifest's 180s. Direct measurements: 37.96s cold for ~2K tokens, 161s for ~7.5K tokens; a driver-run ~2K-token completion through the router succeeded in 152.8s once the ROUTER timeout was raised to 600s (driver environment fix, already live). The manifest is now the tightest bound and kills real calls. `fulcrum:manifest:resolve divergent --json` shows the effective values.

## How to verify

- `./bin/holo manifest:resolve divergent --json` and `... convergent --json` report `timeoutMs: 600000` for both roles; other roles unchanged.
- `pnpm typecheck` passes; `pnpm biome check --no-errors-on-unmatched packages/platform/fleet` passes.

## Scope

- packages/platform/fleet/manifest.json (ONLY the two `timeoutMs` values for `divergent` and `convergent`; no litellmModelId/endpoint/other-role changes)

## Critical constraints

- MUST NOT alter `litellmModelId`, endpoints, concurrency, contextLimit, or any other role's entry — the legacy litellmModelId map is deliberately overridden by FUL-PLAT-028's adapter; this task touches ONLY the two timeout values.
- MUST NOT touch the router config or anything in ~/models.

## Acceptance criteria

### AC-1: Manifest timeouts match the router [PRIMARY]

GIVEN: the platform fleet manifest as the effective per-call limit source for Fulcrum roles.

WHEN: `manifest:resolve` is run for `divergent` and `convergent`.

THEN: both report `timeoutMs: 600000`, everything else in their entries byte-identical to before, and every other role's entry untouched.

## Dependencies

```json
{
  "depends_on": [],
  "blocks": []
}
```
