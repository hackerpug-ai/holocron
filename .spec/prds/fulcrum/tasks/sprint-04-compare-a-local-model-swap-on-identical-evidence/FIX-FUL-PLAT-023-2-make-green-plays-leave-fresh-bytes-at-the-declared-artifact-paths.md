# Task FIX-FUL-PLAT-023-2: Make green plays leave fresh bytes at the declared artifact paths

> Sprint: [Sprint 04](./SPRINT.md)
> Status: ✅ Completed
> Commit: 6d108dd0054caf4843fca45321f3516582ae1a84
> Type: FIX / GATE-MACHINERY
> Priority: P0
> Points: 1
> Assignee: devops-engineer
> Reviewer: mastra-reviewer
> Proposed By: kb-run-sprint driver (from the FUL-PLAT-023 review, verdict APPROVED, fixes named outside that task's allowed files)
> Remediated By: devops-engineer
> TDD Mode: red_first
> RED_GREEN_REQUIRED: yes
> Dependencies: FIX-FUL-PLAT-023-1 (the GREEN play below must show `surface_ok=true`, which needs the sprint-04 surface tokens)

## What this does

Five sprint-04 flows declare their `artifact` under
`.tmp/kb-sprint-tasks-plan/sprint-04-compare-a-local-model-swap-on-identical-evidence/e2e-evidence/FLOW-*.log`
— a path only the planner's RED-proof capture writes, never a green play. An inline
`run_flow.py` green play writes exactly one tamper-evident log per flow, at its evidence
store `.tmp/<sprint-id>/e2e-evidence/<flow-id>.log` (the `@@RUN-FLOW ...@@` header +
literal command + full output + `@@GATE-EXIT=<n>@@` trailer), and never copies it to the
declared path, so `artifact_fresh` is `false` forever and the verdict sub-gate reads
"artifact was not created or changed by this playback".

Minimal honest fix (sprint-04 test files are locked, so the FIX-FUL-INFRA-010-1 route —
appending to the artifact from inside each lane — is not available): redeclare the five
flows' `artifact` fields to the path the machinery itself produces at play time, the
per-sprint evidence store:

- `.tmp/kb-sprint-tasks-plan/sprint-04-.../e2e-evidence/<FLOW-ID>.log` →
  `.tmp/sprint-04-compare-a-local-model-swap-on-identical-evidence/e2e-evidence/<FLOW-ID>.log`

A green play then honestly refreshes the declared artifact: the play's own log IS the
playback record, fingerprinted before/after by the runner. Flows affected:
`FLOW-FULCRUM-ASSAY-QUOTE-CHECK-FLOOR`, `FLOW-FULCRUM-CHALLENGE-REFUTING-GATE-FLOOR`,
`FLOW-FULCRUM-CYCLE-RESOLVED-BINDING-ATTRIBUTION`,
`FLOW-FULCRUM-KILL-QUESTION-LATER-DISCONFIRM`,
`FLOW-FULCRUM-MEASUREMENT-NO-MODEL-CALL`.

NOT touched: the two product-owned artifact declarations
(`.holocron/fulcrum/briefs/latest.md` for FLOW-FULCRUM-BINDING-COMPARISON-SIDE-BY-SIDE,
`.holocron/fulcrum/briefs/{YYYY-MM-DD}.md` for FLOW-FULCRUM-ROLE-SWAP-MEASURED-BINDING —
written by the product at play time, and their lanes are not implemented yet), every
`red_proof` field (the runner already writes declared red paths on `--expect red`
plays), flow ids, gate_steps, run_cmd, and expected outputs.

## WRITE-ALLOWED

- `.spec/prds/fulcrum/tasks/sprint-04-compare-a-local-model-swap-on-identical-evidence/human-flows.json`
  (MODIFY — the five `artifact` fields listed above ONLY)
- `.tmp/FIX-FUL-PLAT-023-2/**` (RED/GREEN evidence)

## Acceptance criteria

- **AC-1 (RED, integration tier — real runner, real test).** Before the change, a green
  play of `FLOW-FULCRUM-MEASUREMENT-NO-MODEL-CALL` (the no-model-call flow — pure code,
  no fleet needed) shows `artifact_fresh=False` while the test itself exits 0 (saved to
  `.tmp/FIX-FUL-PLAT-023-2/red-play.txt`).

  ```bash
  python3 ~/Projects/brain/tools/gate-evidence/run_flow.py \
    --sprint-dir .spec/prds/fulcrum/tasks/sprint-04-compare-a-local-model-swap-on-identical-evidence \
    --flow FLOW-FULCRUM-MEASUREMENT-NO-MODEL-CALL
  ```

- **AC-2 (GREEN, integration tier).** After the change, the same play shows
  `exit=0 artifact_fresh=True surface_ok=True coldboot_ok=True`, and the declared
  artifact path exists with fresh bytes carrying this play's `@@RUN-FLOW` header and
  `@@GATE-EXIT=0@@` trailer (saved to `.tmp/FIX-FUL-PLAT-023-2/green-play.txt`).

- **AC-3 (no drift).** The human-flows.json diff changes ONLY the five `artifact`
  strings; every `id`, `gate_steps`, `run_cmd`, `test`, `red_proof`, policy field and
  the two product-owned artifact paths are byte-identical.

## Constraints

- The sprint-04 test files, run_flow.py, and the checkers are locked — the fix must be
  a declaration the real machinery can satisfy, not a machinery change.
- No stubs: the GREEN play must be a real vitest run of the real lane against real
  Postgres through the real `holo` CLI.
