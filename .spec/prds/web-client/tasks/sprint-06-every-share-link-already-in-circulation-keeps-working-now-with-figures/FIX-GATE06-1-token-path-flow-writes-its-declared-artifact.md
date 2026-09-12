# TASK: FIX-GATE06-1 — The token-path flow writes the artifact its locked flow declares

> **Sprint:** [sprint-06-every-share-link-already-in-circulation-keeps-working-now-with-figures](./SPRINT.md)
> **Agent:** nextjs-implementer · **Type:** INFRA · **Points:** 1 · **Wave:** G (gate repair)
> **Status:** ✅ Completed — reviewer APPROVED cycle 1 at 22d635b1; landed b0c52f084
> **Priority:** P0 · **Assignee:** nextjs-implementer · **Proposed by:** kb-run-sprint driver (gate diagnosis, cause A)
> **TDD_MODE:** red_first · **RED_GREEN_REQUIRED:** yes

## What this does

`human-flows.json` locks the flow `UC-READ-06/the-token-path-has-exactly-two-outcomes-and-no-third` with the declared artifact:

```
.tmp/sprint-06-every-share-link-already-in-circulation-keeps-working-now-with-figures/e2e-evidence/token-path-outcomes.json
```

`packages/web/e2e/sprint-06/token-path-outcomes.spec.ts` never writes that file. It writes three lane files under `.tmp/READ06-002/` through `writeLaneArtifact()` (`fixtures/token-matrix.ts:247-253`). `run_flow.py` grades a flow on whether the play created or changed its declared artifact, so this flow fails every play ("no captured artifact on disk") even when the spec passes.

Make the test that the flow's locked `run_cmd` selects (`--grep "UC-READ-06/the-token-path-has-exactly-two-outcomes-and-no-third"`) write the declared artifact on every run. The artifact carries the run's real matrix: each entry's case name, status, content type, outcome, and `bodyCarriesTitle`, plus the revocation precondition record (`fresh` or idempotent) and the run time. Keep the existing lane artifacts.

## Why

The human testing gate plays this flow in six gate steps (1, 5, 11, 23, 24, 26). Until the declared artifact is written, all six fail no matter what the reader does.

## How to verify

Run against a real stack: the built Worker on workerd plus the real Hono origin plus Postgres seeded to v19. Use the private-stack pattern the sprint's lanes used when ports are contended. Set `DATABASE_URL=postgres://127.0.0.1:5432/holocron_nonprod` explicitly: interactive shells export a `mortal_context` value that the seed refuses.

- **AC-1:** `python3 ~/Projects/brain/tools/gate-evidence/run_flow.py --sprint-dir <worktree>/.spec/prds/web-client/tasks/sprint-06-every-share-link-already-in-circulation-keeps-working-now-with-figures --flow "UC-READ-06/the-token-path-has-exactly-two-outcomes-and-no-third"` prints `exit=0 artifact_fresh=True surface_ok=True coldboot_ok=True`. The only remaining FAIL reason allowed is the missing RED proof; the orchestrator captures REDs separately.
- **AC-2:** The declared artifact's values come from the run. Play the flow twice: the file's modification time changes, and its six entries' `status` and `contentType` equal the same fields in `.tmp/READ06-002/matrix-artifact.json` from that play.
- **AC-3:** RED first: before the change, AC-1's line shows `artifact_fresh=False` with "no captured artifact on disk". Save it under `.tmp/FIX-GATE06-1/cycle-1/red/`.
- **AC-4:** `pnpm typecheck` exits 0. Biome is clean on the touched files. `e2e_surface_check.py --governed` and `coldboot_check.py --governed` pass on the spec.

## CRITICAL CONSTRAINTS (Never tier)

- No assertion changes. The declared artifact is a record of what the test observed, never a substitute for an assertion.
- Do not edit `human-flows.json`, `SPRINT.md`, the harness, or product source.
- Keep the three `.tmp/READ06-002/` lane artifacts; other evidence reads them.
- The artifact is written from real observed values. A constant or placeholder payload is a stub.

## WRITE-ALLOWED:

- `packages/web/e2e/sprint-06/token-path-outcomes.spec.ts`
- `packages/web/e2e/sprint-06/fixtures/token-matrix.ts`
- `.tmp/FIX-GATE06-1/**` (evidence)

**WRITE-PROHIBITED:**

- Everything else.

## SPECIFICATION

**Objective.** A `run_flow.py` play of the token-path flow produces its declared artifact from the run's real observations.

**Success state.** AC-1 through AC-4 hold, with evidence committed under `.tmp/FIX-GATE06-1/cycle-1/`.
