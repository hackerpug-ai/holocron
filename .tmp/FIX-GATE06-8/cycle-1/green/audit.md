# FIX-GATE06-8 — gate-plan `assertion.flow_ids` audit (cycle 1)

Audited state: `f32cbd276` (main, includes FIX-GATE06-7's step-26 correction).
All 27 gate-plan steps carry non-empty `assertion.flow_ids`; all 27 are classified below.

## Method

`run_flow.py --step N` selects exactly the flows whose `human-flows.json` `gate_steps`
contain N (`select_flows`, run_flow.py:176-187). A step's asserted ids must therefore be
ids that (a) exist in human-flows.json and (b) have N in their `gate_steps` — otherwise
the grader grades evidence for a flow that step's own literal_cmd never plays.

Rule (c) per step — which clause decided the target:

- **TEXT** — the step's text names a spec file / the flow's exact subject; the asserted
  flow's `run_cmd`/`test` targets that file or subject.
- **BIND** — the text names no spec file; the flow(s) whose `gate_steps` bind the step
  decide the assertion set. Where two flows bind one step, both flow `desc` fields in
  human-flows.json explicitly split the step's halves.

## Audit table

| Step | Asserted before | After | (a) id exists | (b) N in gate_steps | Rule (c) evidence |
|---|---|---|---|---|---|
| 1 | links, token-path, j-cold | unchanged | yes ×3 | 1 ∈ [1,2,3,4,6,7,8,9,10], [1,5,11], [1,12,13,14,15] | BIND — text is the `seed:e2e` hard precondition shared by all three LOCAL lanes; all three bind step 1 |
| 2 | links | unchanged | yes | 2 ∈ [1,2,3,4,6,7,8,9,10] | BIND — origin+worker startup, jq token dump; no spec file named |
| 3 | links | unchanged | yes | 3 ∈ links' gate_steps | BIND — browser render of `/d/share-e2e-legacy`, the circulating-legacy-token check |
| 4 | links | unchanged | yes | 4 ∈ links' gate_steps | TEXT — text runs `circulating-links.spec.ts` with the links flow-id grep = links flow's exact run_cmd |
| 5 | token-path (LOCAL) | unchanged | yes | 5 ∈ [1,5,11] | TEXT — text runs `token-path-outcomes.spec.ts` with the LOCAL UC-READ-06 grep = LOCAL flow's spec. D1 rename made this id correct, not stale |
| 6 | links | unchanged | yes | 6 ∈ links' gate_steps | BIND — local-zone canonical `<link>` check on `/d/share-e2e-figures` |
| 7 | links | unchanged | yes | 7 ∈ links' gate_steps | BIND — sprint-03/04/05 deviation discharge (head specs with their own flow-id greps) |
| 8 | links | unchanged | yes | 8 ∈ links' gate_steps | BIND — mint script no-drift proof; no spec file named |
| 9 | links | unchanged | yes | 9 ∈ links' gate_steps | BIND — vitest unit `public-share-mcp-tools.test.ts` |
| 10 | links | unchanged | yes | 10 ∈ links' gate_steps | BIND — platform lockstep integration test |
| 11 | token-path (LOCAL) | unchanged | yes | 11 ∈ [1,5,11] | BIND — text runs `revoke-e2e-shared-document.mjs` with no flags (names no spec file); the only flow binding 11 is the LOCAL token-path flow. The live EDGE-008 ids do NOT bind 11 ([24,26]), so re-pointing there would violate (b) — this discharges the FIX-GATE06-6 handoff flag on step 11 |
| 12 | j-cold | unchanged | yes | 12 ∈ [1,12,13,14,15] | BIND — targetable revocation, the journey's unshare step |
| 13 | j-cold | unchanged | yes | 13 ∈ j-cold's gate_steps | TEXT — text runs `j-cold-forward.spec.ts` with the journey grep |
| 14 | j-cold | unchanged | yes | 14 ∈ j-cold's gate_steps | BIND — `pnpm e2e:web` harness includes journeys |
| 15 | j-cold | unchanged | yes | 15 ∈ j-cold's gate_steps | BIND — surface/coldboot checks name three LOCAL spec files, but only j-cold binds 15; links' and token-path's gate_steps lack 15, so asserting them would violate (b). Finding F-1 below |
| 16 | links | **EDGE-PROD/cloudflare-account-is-pinned** | yes | 16 ∉ links' [1..10] → divergent; 16 ∈ [16] | BIND — wrangler whoami account-pin pre-flight = the EDGE-PROD flow's exact subject |
| 17 | links | **EDGE-PROD/production-corpus-baseline-is-recorded** | yes | 17 ∉ links'; 17 ∈ [17] | BIND — `capture-circulating-baseline.sh` zone baseline |
| 18 | links | **EDGE-PROD/access-policy-accepts-the-service-token** | yes | 18 ∉ links'; 18 ∈ [18] | BIND — Access policy accepts/rejects curls |
| 19 | links | **EDGE-PROD/secrets-are-attached** | yes | 19 ∉ links'; 19 ∈ [19] | BIND — Worker creation + secret attach, no hostname touch |
| 20 | links | **EDGE-PROD/preview-address-answers-nothing-publicly** | yes | 20 ∉ links'; 20 ∈ [20,23] | BIND — preview-address proof before route move; flow desc: "Backs the amended gate step 20 and half of gate step 23" |
| 21 | links | **EDGE-PROD/rollback-lever-is-armed + EDGE-PROD/deployment-histories-are-intact** | yes ×2 | 21 ∉ links'; 21 ∈ both [21,27] | BIND — gap-free poll + deploy cutover; deployment-histories desc: "Backs gate steps 21 and 27" |
| 22 | links | **EDGE-PROD/worker-attribution-and-identity-on-the-live-hostname** | yes | 22 ∉ links'; 22 ∈ [22] | BIND — the sprint-gate live-hostname render of a pre-rewrite circulating token |
| 23 | links, token-path | **EDGE-PROD/preview-address-answers-nothing-publicly + READ06-CANON/canonical-string-is-stable-on-the-live-zone** | yes ×2 | neither links [1..10] nor token-path [1,5,11] contains 23; 23 ∈ [20,23] and ∈ [23] | TEXT+BIND — text targets the live-zone canonical check = READ06-CANON's spec (`canonical-origin-live.spec.ts`); READ06-CANON desc: "Backs the canonical half of gate step 23; the 'one public hostname' half is EDGE-PROD/preview-address-answers-nothing-publicly's job" — both halves asserted. This discharges the handoff flag on step 23. **Classification: assertion re-pointed; live pass required at gate** — the recorded 2026-09-12 run graded this step FAIL twice over: the then-asserted links flow GENUINELY executed and failed (exit=1 fresh=True), and token-path graded stale (exit=0 fresh=False); neither newly-asserted flow has green evidence yet (only a RED proof exists for READ06-CANON; EDGE-PROD/preview-address has none in this snapshot). The re-point is necessary but not sufficient — see F-3 |
| 24 | token-path (LOCAL) | **EDGE-008/the-two-outcome-contract-holds-on-the-live-zone + EDGE-008/the-reachable-surface-holdout-and-the-named-zone-edge-exception** | yes ×2 | 24 ∉ token-path's [1,5,11] → divergent; 24 ∈ both EDGE-008 [26,24] / [24,26] | BIND — hostile paths + never-minted token against the live zone are the reachable-surface holdout and two-outcome contract subjects; both live flows' spec is `token-matrix-live.spec.ts`. This discharges the handoff flag on step 24 |
| 25 | links | **MCP-005/a-throwaway-minted-after-the-cutover-resolves-and-is-revoked + EDGE-PROD/no-orphaned-public-throwaways-from-earlier-runs** | yes ×2 | 25 ∉ links'; 25 ∈ both [25] | BIND — post-cutover throwaway mint/resolve/revoke + orphan audit; MCP-005 desc: "Proves gate step 25"; no-orphaned binds only 25 |
| 26 | EDGE-008 ×2 | unchanged | yes ×2 | 26 ∈ [26,24] and ∈ [24,26] | TEXT — text runs `token-matrix-live.spec.ts` grepping EDGE-008/the-two-outcome-contract; FIX-GATE06-7's correction verified correct, both binding flows asserted |
| 27 | links | **EDGE-PROD/rollback-lever-is-armed + EDGE-PROD/deployment-histories-are-intact** | yes ×2 | 27 ∉ links'; 27 ∈ both [21,27] | TEXT+BIND — text is the wrangler.jsonc routes-count rollback-lever check = rollback-lever flow's desc verbatim; deployment-histories desc: "Backs gate steps 21 and 27" |

Flow id shorthand: links = `UC-READ-06/links-already-in-circulation-resolve-unchanged-after-the-rewrite`
(gate_steps 1,2,3,4,6,7,8,9,10 · `circulating-links.spec.ts`); token-path =
`UC-READ-06/the-token-path-has-exactly-two-outcomes-and-no-third` (gate_steps 1,5,11 ·
`token-path-outcomes.spec.ts`); j-cold = `journeys/j-cold-forward` (gate_steps
1,12,13,14,15 · `j-cold-forward.spec.ts`).

## Summary

- 16 steps unchanged (1-15, 26) — every assertion already satisfies (a), (b), (c).
- 11 steps re-pointed (16-25 except 26, plus 27): each still asserted the pre-D1 LOCAL
  `UC-READ-06` ids while the EDGE-PROD / EDGE-008 / READ06-CANON / MCP-005 flows are the
  ones that bind those steps. Left as-is they would make the grader grade circulating-links
  or token-path-outcomes evidence for live-zone steps whose `run_flow --step N` never plays
  those LOCAL flows there.
- Recorded-run status (gate-results.json, run 2026-09-12T17:54:57Z, verdict fail 0/27): all eleven
  re-pointed steps graded FAIL under the stale ids — the false-FAIL mis-wiring class this
  task fixes. Step 23 is the one where the graded evidence additionally shows a REAL
  execution failure (links flow exit=1 fresh=True), not just a wrong-id grade; every other
  re-pointed step's FAIL came from grading a flow its `--step N` never played. No green
  evidence exists yet for any newly-asserted flow (the live-zone flows carry only RED
  proofs in this snapshot), so a genuine passing gate run against the current tree is
  required for all of them — id re-alignment alone makes nothing green.
- Coverage closure: after the re-points, every flow's every `gate_steps` entry is asserted
  by exactly the step(s) that bind it — no flow's evidence goes ungraded, no step grades a
  flow it does not play.
- Steps 5 and 15 untouched, per contract: step 5's text targets the LOCAL spec and 5 ∈ its
  gate_steps; step 15's only binding flow is j-cold (see F-1).

## Findings (text issues — NOT edited, per contract)

- **F-1 (step 15):** the text names all three LOCAL spec files
  (`circulating-links.spec.ts`, `token-path-outcomes.spec.ts`, `j-cold-forward.spec.ts`)
  for the governed surface/coldboot checks, but only `journeys/j-cold-forward` binds step
  15 in human-flows.json. The links and token-path surface/coldboot evidence is graded at
  their own binding steps (4 and 5), where those specs' runs are asserted. Not an
  assertion divergence; recorded because the task named step 15 among the
  "keeps the LOCAL id" steps while its actual asserted id is the journey flow.
- **F-2 (step 23):** the stored 280-char text covers only the canonical half of the step;
  the "one public hostname" half carried by EDGE-PROD/preview-address-answers-nothing-publicly
  is not visible in the truncated text (the full step prose predates the truncation). The
  flow descs in human-flows.json document the split; no text edit made.
- No other text/assertion mismatches found: every step whose text names a spec file
  (4, 5, 13, 26) asserts a flow whose run_cmd targets that same file.
- **F-3 (step 23, execution not wiring):** the recorded 2026-09-12 gate run shows the links
  flow failing for real at step 23 (exit=1 fresh=True). gate-results.json's own root-cause
  hypotheses name three candidates outside this task's write-allowance: (a) STRUCTURAL —
  human-flows.json red_proof fields carry planner prose where run_flow expects a capture
  path, so red_proof_ok can never be true; (b) the journey's corpus-restore seed ran under
  the exec pane's ambient mortal_context DATABASE_URL and was refused, leaving
  share-e2e-long revoked for later links-flow plays; (c) the production corpus has 0
  figure-bearing shared documents (recorded NO_FIGURE_BEARING_SHARED_DOCUMENT halt).
  These belong to the sprint-06 gate-run task (and human-flows.json, which is
  WRITE-PROHIBITED here), not to this assertion sweep.
