# Task FIX-FUL-PLAT-023-1: Extend the e2e surface policy to the sprint-04 product tokens

> Sprint: [Sprint 04](./SPRINT.md)
> Status: ✅ Completed
> Commit: 73dbaad5bd62d15d55c058241a00b0c37ab88715
> Type: FIX / GATE-MACHINERY
> Priority: P0
> Points: 1
> Assignee: devops-engineer
> Reviewer: mastra-reviewer
> Proposed By: kb-run-sprint driver (from the FUL-PLAT-023 review, verdict APPROVED, fixes named outside that task's allowed files)
> Remediated By: devops-engineer
> TDD Mode: red_first
> RED_GREEN_REQUIRED: yes
> Dependencies: none

## What this does

`.spec/e2e-policy/fulcrum-surface.json` was authored for sprint-02 and extended for
sprint-03 (FIX-FUL-INFRA-010-1). Its `require_product_target_any` names no sprint-04
product-owned result, so every sprint-04 test file under `tests/sprint-04/` fails the
governed surface lint with `PRODUCT_TARGET_MISSING` and every sprint-04 flow play under
this policy records `surface_ok=false` even though the lanes drive and observe the real
product. Fix: EXTEND (never remove) the policy's OR lists with the sprint-04 drivers and
product targets the six sprint-04 test files actually invoke and assert, exactly the
FIX-FUL-INFRA-010-1 pattern.

Sprint-04 surfaces added to `require_any` (all really driven in active test code):

- `fulcrum:binding-capture` / `fulcrum:binding-measure` — the sprint-04 CLI command
  surface the measurement lanes invoke through the real `holo` binary.
- `fulcrum:substrate-check` — the real CLI command `tests/sprint-04/harness.test.ts`
  drives via `runHolo`.
- `applyMigrations\(` — the real production migration runner
  (`packages/platform/src/db/migrate.ts`) that `fulcrum-byte-safe-hash.test.ts` drives
  in two phases (same precedent as `compileFulcrumMissionContract\(` /
  `rescoreFulcrumMission\(` naming real entrypoints the CLI thin-wraps).

Sprint-04 product targets added to `require_product_target_any` (all observed inside
assertion windows of the named tests — field names of the real measurement results,
the real ledger table, the real floor state, and the real fail-closed error codes):

- `insufficient_n` — the denominator-floor state (`fulcrum-assay-floor`,
  `fulcrum-challenge-floor`, `fulcrum-measurement-no-model-call`).
- `challenge_refuting_gate_pass` — the CHALLENGE metric name
  (`fulcrum-challenge-floor`).
- `fulcrum_binding_invocations` — the real binding ledger table asserted by SQL count
  in observation windows (`fulcrum-cycle-binding-attribution`,
  `fulcrum-measurement-no-model-call`).
- `nodes_ready` / `FULCRUM_SUBSTRATE_UNREACHABLE` — the substrate-check JSON result
  and its fail-closed marker (`harness.test.ts`).
- `migrationsApplied` — the migration runner's own result field
  (`fulcrum-byte-safe-hash.test.ts`).

## WRITE-ALLOWED

- `.spec/e2e-policy/fulcrum-surface.json` (MODIFY — extend OR lists + `$comment` only)
- `.tmp/FIX-FUL-PLAT-023-1/**` (RED/GREEN evidence)

Nothing else. The six sprint-04 test files, the flows, and the product code are locked.

## Acceptance criteria

- **AC-1 (RED→GREEN, integration tier — real checker, real test sources).**
  RED: `e2e_surface_check.py --governed` on each sprint-04 test file against the
  pre-change policy fails with `PRODUCT_TARGET_MISSING` (saved to
  `.tmp/FIX-FUL-PLAT-023-1/red-surface-check-all-six.txt`).
  GREEN, after the change every one of the six files passes:

  ```bash
  for t in fulcrum-assay-floor fulcrum-byte-safe-hash fulcrum-challenge-floor \
           fulcrum-cycle-binding-attribution fulcrum-measurement-no-model-call harness; do
    python3 ~/Projects/brain/tools/e2e-surface/e2e_surface_check.py \
      --test tests/sprint-04/$t.test.ts \
      --policy .spec/e2e-policy/fulcrum-surface.json --governed
  done
  ```

  Expected: `surface_ok=true` and exit 0 for all six (saved to
  `.tmp/FIX-FUL-PLAT-023-1/green-surface-check-all-six.txt`).

- **AC-2 (no weakening).** The diff only appends to `require_any` /
  `require_product_target_any` and updates `$comment`; every sprint-02/03 pattern and
  every banned list is byte-identical.

## Constraints

- NEVER remove or edit an existing sprint-02/03 pattern; the policy is an OR list and
  prior evidence is already harvested against it.
- NEVER touch the six sprint-04 test files — the tokens must match what the tests
  already observe, not the reverse.
- No checker modifications: the fix makes the real machinery certify the real tests.
