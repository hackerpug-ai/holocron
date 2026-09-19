---
id: RMED-A1
title: Fold sourceRules and cadence into the contract delta key and persist them
agent: mastra-implementer
reviewer: mastra-reviewer
planner: mastra-planner
points: 5
wave: A
proposed_by: mastra-planner
status: in_progress
---

# RMED-A1 — Fold sourceRules and cadence into the contract delta key and persist them

Closes CHG-003 (first half): a governance-only edit must advance the weight
version and persist the governance fields, not silently no-op.

## ACs

- AC-1 (PRIMARY): Applying a contract whose only difference from the active
  contract is `sourceRules`/`cadence` advances `weight_version` and persists
  `source_rules_json`/`cadence_json` on the new `weight_versions` row.
- AC-2: The `weightChanged` delta key includes sourceRules + cadence, so a
  component-only, governance-only, or disconfirmation-only edit each produce a
  new weight version.
- AC-3: contractVersion is the real monotonic generation from
  `mission_contract_generations` (incremented on a dimension change), not the
  derived `weight+tier-1` sum.

## Write allowed

- packages/platform/src/fulcrum/contract-compile.ts (MODIFY)
- packages/platform/tests/integration/sprint-03/fixtures/sleep-discipline/governance-edit/contract.json (NEW)
- packages/platform/tests/integration/sprint-03/governance-delta.test.ts (NEW)

## Verify

`PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/sprint-03/governance-delta.test.ts`
