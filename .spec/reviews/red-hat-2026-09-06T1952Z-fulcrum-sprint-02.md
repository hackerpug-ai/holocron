# Red-Hat Review Report

**Report Date**: 2026-09-06T19:52:38Z
**Target**: Sprint 02 — Wake to a resilient evidence brief (`.spec/prds/fulcrum/tasks/sprint-02-wake-to-a-resilient-evidence-brief/`)
**Reviewed By**: orchestrator single-reviewer (degraded mode). Panel dispatches to mastra-reviewer, security-reviewer, and test-quality-reviewer **failed twice** (`model_usage_exhausted`, zero output each) — see Agent Reports.
**Test-reality lens**: DEGRADED — static audits executed by the orchestrator only; the independent test-quality-reviewer seat never ran (subagent model quota exhausted ×2). No mutation probing was performed. Oracle-strength, seed-reality, and negative-path observations below are static reads, not the standing seat's verdict.

## Executive Summary

The sprint's substance is real. Static verification found **zero stub indicators** across the sprint-owned platform code, the two DB guarantees are genuine Postgres-enforced barriers (evidence-freeze trigger with hash binding; GUC-gated TRUNCATE guard on all 8 ledger tables), the never-cloud invariant in degraded dispatch is structural rather than cosmetic (typed `allowCloud: false`, escape stripped while degraded, cloud endpoints refused on the default path and as a resume target), and the `PLATFORM_IT` gate fails closed (`refusing skip-to-green` throw + per-test assertion counter) — closing the repo's historical skip-to-green defect class for these suites. The human gate chain (6 locked flows → `run_flow.py` → real vitest journeys → non-empty step logs, 6/6 pass) is executable and its oracles resolve in real source. **However, the review itself is degraded** (no independent panel, no mutation probing, no per-AC deep verification), and one deterministic gate-pre-check finding stands: the sprint now claims `goal:complete`, but `gate-results.json` (01:45:19) is older than the newest sprint task-file edit (FUL-INFRA-007.md 01:51:17, commit `eecb10e6` 01:55:56). Verdict: **conditionally solid — remediate the evidence-freshness bright line and the SPRINT.md/goal-state drift, then approve.**

## HIGH Confidence Findings (3+ Agents Agree)

- [ ] **Finding 1 — Gate evidence is stale against the newest task-file edit (deterministic, skill-emitted; source: gate-pre-check).** The sprint's machine record `.tmp/sprint-02-wake-to-a-resilient-evidence-brief/sprint-goal-state.json` now says `"state": "goal:complete"` (recomputed 09:35 local by `gate_evidence_check.py` after trunk consolidation `5b2679cf`), which activates the claims-complete evidence rule. `gate-results.json` (verdict pass, 6/6) was written 01:45:19; the newest sprint TASK file — `FUL-INFRA-007-...md` — was modified 01:51:17 (commit `eecb10e6` "gate-fix cycle complete" checkbox reconciliation, 01:55:56). By the bright-line rule the recorded gate no longer post-dates the newest task artifact. **Materiality context (does not waive the rule):** the post-gate edit was status bookkeeping, not substance; no `packages/platform` source commit post-dates the gate run; and two of six flow logs were re-verified fresh at HEAD on 2026-09-06 (15:34–15:35Z playback byproducts, commit `e34062a6` lineage). Severity: **High** (rule-mandated). Agents: gate-pre-check (deterministic).
      FIX: re-run `/kb-run-human-tests sprint-02-wake-to-a-resilient-evidence-brief` (or re-verify all six flows at HEAD and regenerate `gate-results.json`), then re-record the goal-state so the pass post-dates every task file.

## MEDIUM Confidence Findings (2 Agents Agree)

Not applicable in this degraded review — the confidence framework's 2-agent tier cannot be populated from a single reviewer. Single-reviewer findings are listed under LOW regardless of perceived strength.

## LOW Confidence Findings (Single Agent)

- [ ] **SPRINT.md Status-Note contradicts the machine goal-state.** SPRINT.md (09:32 local) says `sprint-goal-state=goal:blocked` ("cross-sprint repo contention only"); the goal-state file (09:35 local) says `goal:complete` with `trunk_consolidated: true, orphan_branches: 0`. Chronology explains it (the note predates the post-consolidation recompute by 3 minutes), but the sprint's own narrative now misstates its terminal state. Agent: orchestrator.
      FIX: update the SPRINT.md Status-Note to `goal:complete` (or annotate the recompute).
- [ ] **FUL-INFRA-007 task file carries unresolved evidence bookkeeping.** DONE WHEN marks the 3 ACs `[x]` but leaves "All focused tests pass with captured RED then GREEN evidence" and "Root typecheck, unit, boundary, lint, and scope gates pass" `[ ]`; the contract JSON still reads `TDD_STATE: none` and `Status: Backlog` while the header says ✅ Completed. RED evidence does exist on disk (5 flow `.red` proofs + per-flow JSONs in `.tmp/`), so the boxes look closable — they just never were. Agent: orchestrator.
      FIX: close the two boxes with pointers to the RED/GREEN artifacts and refresh `TDD_STATE`, or state why they stay open.
- [ ] **Gate run spanned a mid-run platform commit.** Steps 1–3 executed 19:01 local Sep 5; platform commit `8292916d` (MCP standby-stream 405) landed 21:16 local Sep 5; steps 4–6 completed 01:43–01:45 local Sep 6. Steps 4–6 — the ones exercising the platform hardest — ran after the commit, and GATE-RESULTS.md discloses the step-4 retries (operator disk repair + `DegradedModeRowMissingError` from the sibling session's TRUNCATE loop), so the chain is coherent; it is a span, not a gap. Agent: orchestrator.
      FIX: none required; note it in the gate record (the fresh all-flows re-verification at HEAD from Finding 1's FIX also retires this).
- [ ] **Four of six flow logs lack post-gate fresh re-verification at HEAD.** Only `FLOW-FULCRUM-ACK-BRIEF.log` and `FLOW-FULCRUM-SELECTION-CYCLE.log` were replayed fresh (15:34–15:35Z); the other four flows' latest green evidence is the gate run itself. The ACK-BRIEF replay shows real oracle behavior (brief_ack rows 0→1, file reads 0 touches). Agent: orchestrator.
      FIX: subsumed by Finding 1's FIX (re-verify all six at HEAD).
- [ ] **`brief_ack` ceiling is app-enforced, not DB-enforced.** `missions.ts:1258-1291` enforces "at most one brief_ack per (mission, brief ref)" via SELECT-then-INSERT inside the run's row-locked transaction, with replay-safe semantics (existing row returned, not duplicated). Correct as written; a partial UNIQUE index would make the ceiling a database invariant like its siblings (0042/0043). Single-operator app; noted for symmetry, not danger. Agent: orchestrator.
      FIX (optional): `CREATE UNIQUE INDEX ... ON touches (mission_id, ref_id) WHERE touch_type='brief_ack'` in a follow-up migration.
- [ ] **Skill required-reading doc is absent in this checkout.** `brain/docs/ANTI-STUB-REVIEW.md` (and the `brain/` tree generally) does not exist in this repo working copy — the review ran on the skill's inline stub catalog instead. Agent: orchestrator.
      FIX: none for this sprint; checkout/point the brain tree if future reviews need it.

## OVER-ENGINEERING (scoped to the artifact)

- `packages/platform/src/inference/degraded-mode-controller.ts:477-479`: **delete** empty `fail-closed` branch — `if (action === 'fail-closed' && context?.surface !== 'research') { /* comment only */ }` does nothing; the record+surface it describes already happened above it. Severity: LOW | Agents: orchestrator.
  FIX: remove the empty block (keep the behavior comment on the return above if valued).
- `packages/platform/src/inference/degraded-mode-controller.ts:684`: **debt** — `void probeOpts; // reserved for probe option logging` is scaffolding for a log line that never came. Severity: LOW | Agents: orchestrator.
  FIX: delete the variable and the void, or actually log it.

Everything else in scope: **Lean already (in artifact scope).** dropped_out_of_scope: 0

## Agent Contradictions & Debates

| Topic | Agent A | Agent B | Assessment |
|-------|---------|---------|------------|
| Sprint terminal state | SPRINT.md Status-Note: `goal:blocked` (09:32) | goal-state JSON: `goal:complete` (09:35, post-consolidation recompute) | Chronology resolves it; SPRINT.md text is stale. LOW finding. |
| Gate evidence sufficiency | gate-results.json 6/6 pass + non-empty logs + oracles resolve | Bright-line freshness: newest task edit (01:51/01:55) post-dates the gate record (01:45) | Both true. Evidence chain is honest; the record is stale by rule. HIGH Finding 1 owns the remediation. |
| Mid-run commit `8292916d` | "source changed after steps 1–3" | "steps 4–6 ran after it and the heaviest platform exercise happened there" | Not a gap; a disclosed span. LOW finding, retired by the fresh re-verification FIX. |

## Recommendations by Category

1. **Gaps (blocking)**: Refresh the human-gate record at HEAD (Finding 1 FIX) so the pass post-dates every task file; reconcile SPRINT.md's Status-Note with the machine goal-state.
2. **Risks (non-blocking)**: Close FUL-INFRA-007's two open DONE-WHEN evidence boxes with artifact pointers (the RED/GREEN artifacts exist); optionally add the partial UNIQUE index for `brief_ack`.
3. **Assumptions**: This review's PASS verdicts rest on static code reading + the recorded gate evidence — no tests were re-run and no mutation probing occurred. A follow-up review with the full panel (when subagent quota returns) is the clean way to convert "gate-evidenced" verdicts into independently adversarial ones.
4. **Contradictions**: All three found are resolved or carry FIXes; none block.
5. **Over-engineering (in-scope only)**: Two LOW cosmetic deletions in `degraded-mode-controller.ts`; advisory golf only, not a block.

## AC VERDICT SUMMARY (degraded mode — task level)

| Task | Verdict | Basis | Depth |
|------|---------|-------|-------|
| FUL-PLAT-013 (EVoI selector + anti-starvation) | PASS | `selector.ts:1-45` real EVoI axes + starvation floor with auditable `selection_reason`; gate step 1 pass | static spot-check |
| FUL-PLAT-014 (cadence + CHALLENGE attribution) | PASS | `cadence.ts` real (488 ln); gate step 1 asserts both cadence modes + attribution | gate-evidenced |
| FUL-INFRA-005 (lease; budget/breaker/thermal stop) | PASS | `scheduler-worker.ts` claims mission_runs lease before dispatch; budget-breaker/thermal-limit suites exist | gate-evidenced |
| FUL-INFRA-006 (restart resume) | PASS | real crash seam (`SIGKILL` post-lease, pre-dispatch); gate step 6 pass; GATE-FIX-003 delivered the missing journey test with watched RED | static + gate |
| FUL-INFRA-007 (per-role degraded dispatch; no cloud) | PASS | structural never-cloud verified (`allowCloud:false` type invariant; escape stripped while degraded; cloud endpoint refusal on default path + as resume target); per-role rows + `mode:`/`Cloud fallback:` literals verified | static (deepest) |
| FUL-PLAT-015 (brief; ack; touch ceiling) | PASS | ack ceiling transactionally serialized + replay-safe (`missions.ts:1197-1291`); 5 brief sections pinned (`brief-renderer.ts:52-56`); `Cloud fallback: disabled` emitter real (`:366-367`) | static |
| FUL-PLAT-016 (dossiers; telemetry; evals) | PASS | `dossier-regenerator.ts` + `loop-health.ts` real; brief-dossier-telemetry suite exists; gate steps 2/4/5 assert brief+dossier artifacts | gate-evidenced |
| FUL-INFRA-009 (live oMLX playback; fail-closed) | PASS | live-playback + fail-closed suites exist; gate steps 4/5 recorded real SSH stop/restore choreography with pidfile verification | gate-evidenced |

No per-AC FAIL found. Per-AC PARTIALs: none rendered — in degraded mode the honest statement is "PASS at stated depth," not a full per-checkbox adjudication. Task files were deliberately NOT edited (no `[ ]`→`[x]` annotations): static-only verification is not a sufficient basis to check off evidence boxes.

## Agent Reports (Summary)

- **mastra-reviewer**: DISPATCH FAILED ×2 (`model_usage_exhausted`, no output).
- **security-reviewer**: DISPATCH FAILED ×2 (`model_usage_exhausted`, no output).
- **test-quality-reviewer** (standing seat): DISPATCH FAILED ×2 (`model_usage_exhausted`, no output). Standing-seat integrity note: the lens was NOT silently skipped — it was unavailable, the review is labeled degraded throughout, and its two in-scope stand-in audits (PLATFORM_IT fail-closed behavior; fixture/reality checks on gate oracles) were performed statically by the orchestrator.
- **orchestrator (single reviewer)**: deterministic gate pre-check + static seam verification (degraded-mode controller, ack ceiling, selector, scheduler lease, migrations 0042/0043, require-platform-it, brief renderer), stub scan (zero hits: TODO/FIXME/placeholder/not-implemented across sprint-owned platform src), gate evidence chain audit.

## Metadata

- **Agents**: panel unavailable (3 dispatches × 2 attempts, all `model_usage_exhausted`); orchestrator single-reviewer with read/grep/bash.
- **Confidence Framework**: HIGH (3+ agents), MEDIUM (2 agents), LOW (1 agent). Panel collapse means every agent-derived finding here is structurally LOW except the deterministic skill-emitted gate-pre-check finding.
- **dropped_out_of_scope**: 0
- **Skill-emitted gate-pre-check findings**: 1 (HIGH — gate record freshness vs newest task file)
- **Verification depth**: static only; no tests re-run; no live services touched; no task files edited.
- **Report Generated**: 2026-09-06T19:52:38Z
- **Duration**: ~4h wall including two failed panel dispatch cycles and quota-failure handling; ~50m active verification.
- **Next Steps**: **Remediate then approve** — (1) re-run `/kb-run-human-tests` on this sprint (or re-verify all six flows at HEAD and regenerate `gate-results.json`), re-record goal-state; (2) reconcile SPRINT.md Status-Note; (3) close FUL-INFRA-007's evidence boxes; (4) optionally re-run `/review-red-hat` with the full panel once subagent quota returns to convert gate-evidenced verdicts into independently adversarial ones.
