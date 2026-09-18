# Gate Results: sprint-10-filter-chips-cut-the-archive-down-to-the-row-he-wants

## ✅ VERIFIED — recomputed pass == claimed pass; 36/36 recomputed; 0 discrepancies
proof: `.spec/prds/web-client/tasks/sprint-10-filter-chips-cut-the-archive-down-to-the-row-he-wants/gate-verification.json`

**Date:** 2026-09-18 · **Verdict:** pass (36 executed / 36 passed) · **Blind judge:** fresh agent, run dir only (`blind: false` recorded — harness cannot strip subagent tools; blindness held by instruction)

**Exec panes (cmux):** service `surface:241 (B044BEFE-D898-44C0-92E5-2EFCEEEC0363)` · exec `surface:242 (BD4D3472-9B1F-4ADE-BCCC-D16C69D8E8DA)`
**UI driver:** playwright-chromium (judge-driven scripts against the real held worker on 127.0.0.1:8788) — per-step screenshots + DOM evidence; no continuous video (screenshots carry the evidence)

## Summary

36/36 passed. Locked-flow precondition: 2/2 flows PASS (`run_flow --all`, red_proof_ok/artifact_fresh/surface_ok/coldboot_ok all true). The gate ran twice: run 1 stopped at step 13 on an environmental false failure; run 2 (fresh judge, same run dir, prior ledger preserved at `run.jsonl.prior-false-fail.bak`) passed every step and the completion check.

## Per-Step Results

| # | Gate (abridged) | Method | Result | Evidence |
|---|---|---|---|---|
| 1 | fleet embed model listed | terminal | pass | `/v1/models` lists `qwen3-embedding` — step1.log |
| 2 | private DBs only | terminal | pass | three `exists` + `holocron_test_s10_gate` — step2.log |
| 3 | facet world holds | terminal | pass | seed gate 32-38s (documents=200) → services ready → holding — step3.log |
| 4–5 | world pins | terminal | pass | exactly `104\|68\|35\|26\|174\|1`; `deep,quick,web\|archived,draft,published` |
| 6–7 | device list filters | api | pass | `totalCount:1` / `totalCount:174`, zero public leak |
| 8–9 | device search filters | api | pass | `totalResults:7`; `Unrecognized key: "shareState" at filters` |
| 10–12 | platform lanes | terminal | pass | `Test Files 1 passed (1)` ×3 (incl. sprint-09 rrf lane) |
| 13 | surface contract | locked-flow | pass | bun 6 pass / 0 fail, 110 expects |
| 14 | BFF lane | locked-flow | pass | bun 6 pass / 0 fail, 507 expects |
| 15–22 | operator UI walk | ui | pass | every ruled literal observed: `50 of 200 documents`, `1 document` (E2E Document 2), 104→68→35, `20 documents`, `7 documents`, one-click clears, `No matches` zero state — per-step PNG + DOM |
| 23, 29 | locked flows | locked-flow | pass | `1 passed` (13.1s / 4.9s) via run_cmd byte-for-byte |
| 24–28, 30–32 | artifact records | observer | pass | five + two pinned records grep exactly 1; screenshot present (112,835 B) |
| 33–34 | sprint-09 regressions | locked-flow | pass | hybrid-fragment + exact-phrase `1 passed` |
| 35 | default world re-hold | terminal | pass | SIGINT exit 130; full seed `documents=19 document_assets=6` |
| 36 | operator sign-in regression | locked-flow | pass | `1 passed`; 19 rows on default Library |

## Failure (resolved during the run)

- **Run 1, step 13 (classification corrected: precondition_drift, not product_bug):** the lane's psql oracle hit `postgres://mortal_context:…` and died on `column "updated_at" does not exist`. Root cause (verified by the orchestrator): the repo's `.env` carries a foreign `DATABASE_URL`, bun auto-loads `.env`, and the judging shell lacked the gate's own step-2 export; a human following the procedure (which exports the gate DSN in terminal 2) is unaffected. Re-proven green in the documented environment: 6 pass / 0 fail, exit 0. Evidence: `.gate-evidence/20260918T054841Z/step13.log` (false failure), `20260918T064212Z/step13.log` (green).

## Notes for the sprint author (cosmetic, no promise broken)

1. Step 35 quotes `exit 130 — received SIGINT while holding`; the product prints `exit 130 — received SIGINT` (no suffix). Exit code and clean shutdown fully kept.
2. The four chip-group names (Category / Research type / Status / Share state) are ARIA labels, not visible heading text.
3. Hardening: `mcp-010-surface-contract.test.mjs` trusts any non-empty `DATABASE_URL`; a stale repo `.env` can silently redirect it (the gate's step-2 export is the guard).

## Artifacts

- Machine verdict: `gate-results.json` · Proof: `gate-verification.json` · Plan: `gate-plan.json`
- Evidence: `.gate-evidence/20260918T054841Z/` (run 1, steps 1-12) + `.gate-evidence/20260918T064212Z/` (run 2, steps 13-36 + completion), merged view at `.gate-evidence/merged-20260918/`
- Judge ledger: `.gate-judge/sequence-10-timeline-phase-2-status-plan-20260917-235642/` (run.jsonl + report.md + verdict.json)
