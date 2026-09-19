---
sprint: 1
slug: contract-edits-version-full-contract
status: Planned
fidelity: committed
prd: .spec/prds/fulcrum-s03-redhat-remediation/README.md
roadmap: .spec/prds/fulcrum-s03-redhat-remediation/ROADMAP.md
proposed_by: mastra-planner
---

# Sprint 01: Contract edits version the full contract and never silently drop policy

**Status:** Planned
**Fidelity:** committed
**Proposed by:** mastra-planner

## Overview

Close red-hat CHG-003 and CHG-012: a contract edit that changes only its
governance (ban-list / courtesy delay / cadence) must advance the weight
version and persist those fields, and a re-apply that omits an active-ladder
domain must fail closed rather than silently reverting an operator `tier-add`.
Template registration becomes atomic with the ladder.

## Human Testing Gate

**Gate:** An operator who re-applies a contract that changed only its governance (ban-list / courtesy delay / cadence) sees `holo fulcrum:mission-apply` print a new `weight_version`, and who re-applies the unchanged contract after a `fulcrum:tier-add` is refused with `FULCRUM_LADDER_DOMAIN_DROPPED` naming the dropped domain instead of silently reverting it.

**Entrypoint:** `./bin/holo fulcrum:mission-apply packages/platform/tests/integration/sprint-03/fixtures/sleep-discipline/v1`

**Before:** Re-applying a contract whose only edit is `sourceRules.banList` prints the SAME `weight_version` and exits 0 (a silent no-op — the governance fields are never persisted), and re-applying the unchanged v1 contract after `fulcrum:tier-add sleep-discipline plos.org academic 0.8` silently reverts the ladder with no refusal.

## Test Steps

1. Run `./bin/holo fulcrum:mission-apply packages/platform/tests/integration/sprint-03/fixtures/sleep-discipline/v1` — exits 0 and prints `mission=sleep-discipline contract_version=<n> weight_version=<n> domain_tier_version=<n>`.   `exercises: RMED-A1`
2. Run `./bin/holo fulcrum:mission-apply packages/platform/tests/integration/sprint-03/fixtures/sleep-discipline/governance-edit` — exits 0 and prints a `weight_version` exactly one greater than step 1's.   `exercises: RMED-A1`
3. Run `./bin/holo fulcrum:tier-add sleep-discipline plos.org academic 0.8` — exits 0 and prints `domain_tier_version=<n> domain=plos.org tier=academic`.   `exercises: RMED-A2`
4. Run `./bin/holo fulcrum:mission-apply packages/platform/tests/integration/sprint-03/fixtures/sleep-discipline/v1 --json` (no `--replace-ladder`) — exits non-zero and prints `"code": "FULCRUM_LADDER_DOMAIN_DROPPED"` naming `plos.org`.   `exercises: RMED-A2`
5. Run `./bin/holo fulcrum:mission-apply packages/platform/tests/integration/sprint-03/fixtures/sleep-discipline/v1 --replace-ladder` — exits 0 and prints `domain_tier_version=<n>`.   `exercises: RMED-A2`
6. First contact — in a fresh terminal on your own machine with `holocron_nonprod` as it is, run `./bin/holo fulcrum:tier-add sleep-discipline pubmed.ncbi.nlm.nih.gov official 0.9`, then `./bin/holo fulcrum:mission-apply packages/platform/tests/integration/sprint-03/fixtures/sleep-discipline/v1 --json` without `--replace-ladder`, and stop there. Promise (mission-apply-versions-full-contract): "an operator re-applying a contract changed only in governance sees a new weight_version, and re-applying the unchanged contract after a tier-add is refused with FULCRUM_LADDER_DOMAIN_DROPPED naming the dropped domain instead of silently reverting it."

**Dark tasks:** RMED-A3 (3 pts) — atomic registration is only observable under a forced mid-apply failure.

## Tasks

| ID | Title | Agent | Points | Wave | Status |
|----|-------|-------|--------|------|--------|
| RMED-A1 | Fold sourceRules and cadence into the contract delta key and persist them | mastra-implementer | 5 | A | ⬜ Pending |
| RMED-A2 | Carry the active ladder forward and fail-closed on dropped domains | mastra-implementer | 5 | B | ⬜ Pending |
| RMED-A3 | Register the template inside the ladder transaction | mastra-implementer | 3 | C | ⬜ Pending |

**Waves:** A(1) → B(1) → C(1)

## Dependencies

- Blocks: Sprint 02, Sprint 03
- Dependent on: None
