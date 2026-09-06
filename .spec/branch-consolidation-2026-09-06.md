# Branch consolidation ledger — 2026-09-06

Authorized by operator ("you may consolidate and merge your work") after the sibling
sprint session stopped. Every branch below was ahead of main with unique commits.
Tips are recorded here for recovery (git branch <name> <sha>) before deletion.
Recoverable from reflog ~90 days regardless. None belong to an in-flight sprint.

| branch | tip sha | subject | last commit |
|--------|---------|---------|-------------|
| fix/edge-mcp-route | 88bb8e2986a5 | fix(deploy): route /mcp through edge (Caddy) to mastra | 2026-08-24 |
| fix/p0-compose-dotenv | 5b2dc17738e7 | style(platform): format Compose release repair | 2026-08-26 |
| fix/research-rerank-degraded | d3c81e099d65 | fix(research): treat transient rerank degradation as a gap, not a fatal stop | 2026-08-25 |
| fix/research-wall-budget | 438cc4644f24 | fix(research): stop double-counting per-round wall time in decideStop | 2026-08-24 |
| kb-run-sprint/holocron-observability-console/OBS-05 | d64bc3c999d6 | test(OBS-05): RED private /observability route and browser console proofs | 2026-08-21 |
| kb-run-sprint/imp-mk6-functional-completeness-1786837297/MK6-DATA-001 | ad7cdf9a6fe4 | fix: keep MK6 data verifier portable on macOS | 2026-08-16 |
| kb-run-sprint/imp-mk6-functional-completeness-1786837297/MK6-HOST-001 | 51205097f907 | fix: seed deterministic credential canary scan | 2026-08-16 |
| kb-run-sprint/imp-mk6-functional-completeness-1786837297/imp-mk6-functional-completeness-1786837297-mk6-functional-completeness | 43fc73016629 | style(mastra): retain recovered ledger formatting | 2026-08-16 |
| kb-run-sprint/sprint-01-a-shared-document-renders-every-figure-it-carries/FIX-AC4-RACE | feb4e9885cce | fix(e2e): move WEB-006 AC-4 victim pre-read inside the withBlobMutex window | 2026-09-01 |
| kb-run-sprint/sprint-01-a-shared-document-renders-every-figure-it-carries/REGATE-WEB-009 | dd01250afcfa | evidence(REGATE-WEB-009): re-gate WEB-009 deferred trio — seed gate GREEN, suite RED with classified structural blockers | 2026-09-01 |
| kb-run-sprint/sprint-01-a-shared-document-renders-every-figure-it-carries/REGATE-WEB-009-R2 | 67b2777c2a9e | evidence(REGATE-WEB-009-R2): re-gate WEB-009 AC-5 e2e-half + TC-1 — RED, no flip; seed gate 17/3 green twice, suite red with verified structural mechanism | 2026-09-01 |
| kb-run-sprint/sprint-01-a-shared-document-renders-every-figure-it-carries/REGATE-WEB-009-R3 | 3d9b6d691680 | REGATE-WEB-009-R3: completion package — harvest-stamped summary + hardened REQ-2 verifier (correct worktree root, merge-base diff, -z status parse) | 2026-09-01 |
| kb-run-sprint/sprint-01-a-shared-document-renders-every-figure-it-carries/REGATE-WEB-009-R4 | 79204239bbf9 | REGATE-WEB-009-R4: harvest-stamped verification-summary.json + seeded-evidence/negative-control fields | 2026-09-02 |
| kb-run-sprint/sprint-01-produce-one-trustworthy-candidate-dossier-on-self-owned-inference/EXTERNAL-FIX-FUL-INFRA-002-OMLX-START-LISTEN | 34bdba78e9de | plan(fulcrum): define oMLX launcher external fix | 2026-08-31 |
| kb-run-sprint/sprint-01-produce-one-trustworthy-candidate-dossier-on-self-owned-inference/FUL-PLAT-002-remediation-2 | 6f2102973e5a | test(FUL-PLAT-002): bind remediation lineage | 2026-08-31 |
| kb-run-sprint/sprint-01-produce-one-trustworthy-candidate-dossier-on-self-owned-inference/FUL-PLAT-005-remediation-2 | 86efe6a83567 | test(FUL-PLAT-005): add task-specific GREEN lineage | 2026-08-31 |
| kb-run-sprint/sprint-01/FUL-INFRA-002 | 832d9551b353 | fix(platform): split Fulcrum router compose unit | 2026-08-31 |
| kb-run-sprint/sprint-33-fleet-routing-and-deployed-service-restoration/S33-MCP-02 | 0d000565e6bd | feat(mcp): route hybrid search through fleet RRF | 2026-08-17 |
| kb-run-sprint/sprint-33-fleet-routing-and-deployed-service-restoration/S33-MCP-02-r2 | 3ce047dca048 | feat(mcp): route hybrid search through fleet RRF | 2026-08-18 |
| kb-run-sprint/sprint-33-fleet-routing-and-deployed-service-restoration/S33-PLAT-05 | 53e721b976ce | fix: preserve chat run identity through model resolution | 2026-08-18 |
| kb-run-sprint/sprint-33-fleet-routing-and-deployed-service-restoration/S33-PLAT-05-compose-project-fix | 496dd88daea0 | fix: preserve live verifier auth and accounting | 2026-08-18 |
| kb-run-sprint/sprint-33-fleet-routing-and-deployed-service-restoration/S33-PLAT-05-multicall-impl | 0c0809b4249a | fix: preserve live verifier auth and accounting | 2026-08-18 |
| kb-run-sprint/sprint-33-fleet-routing-and-deployed-service-restoration/S33-PLAT-05-r3-main | ca7b6f341cea | feat: prove deployed chat turns use fleet accounting | 2026-08-18 |
| pi-agent-7ca61bcf-8d0b-4cc | ee53297ba6ab | pi-agent: Trace fleet auth failure | 2026-08-26 |
| task/obs-remediation-mt88s12y | 8afe8b7cc4ea | test: reconcile A5 queue-bound contract with delivered collector config | 2026-08-27 |
