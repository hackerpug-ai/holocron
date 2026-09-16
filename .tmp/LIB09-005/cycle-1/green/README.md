# LIB09-005 cycle-1 evidence — sprint-09 gate lane

## Sealed RED (locked paths, committed via git add -f)
- `.tmp/sprint-09-hybrid-search-answers-a-remembered-fragment/e2e-evidence/UC-LIB-01-a-half-remembered-fragment-finds-the-document.red.log`
  — run_flow --expect red on the base-SHA overlay worktree (f8a37ffc05b3fcef22d6573356fccc421a96c17f
  + the five lane files; /tmp/s09-red-overlay, boot log: red-overlay-boot.log).
  Failing reason: "the page ignores q — the URL carries the query but 50 list rows rendered
  (more than the search limit 20): no search ran … documents.search is absent at this base
  (the URL-only pre-sprint state this lane's RED seals)". @@GATE-EXIT=1@@.
- `.tmp/sprint-09-hybrid-search-answers-a-remembered-fragment/e2e-evidence/UC-LIB-01-an-exact-phrase-typed-verbatim-ranks-first.red.log`
  — same overlay; failing reason: "'Edge Inference Cost Curves' … is not rank 1 — observed
  rank absent … the page ignores q so no search ran at all". @@GATE-EXIT=1@@.
- Overlay boot shape: external base origin (14112) + overlay harness
  (`E2E_ORIGIN_MODE=external E2E_SEED_MODE=empty --no-seed --no-playwright --hold`) over the
  pre-seeded 200-doc search corpus on the private cluster (127.0.0.1:45450/
  holocron_test_s09_lib09_005). One-time `wrangler d1 migrations apply holocron-web-auth
  --local` brought the fresh overlay's D1 up (same bring-up the main checkout got in
  sprint-07; the harness never applies D1 migrations).

## GREEN (both locked run_cmds, this tree)
- `UC-LIB-01/...json` + `an-exact-phrase...json` — run_flow --expect green from this
  worktree against the full search-mode hold stack: exit=0, 1 passed each,
  artifact_fresh, surface_ok, coldboot_ok, red_proof_ok → PASS (see *.log / *.surface.json /
  *.coldboot.json).
- `gate-step-greps.txt` — '"queries": 5, "mismatches": 0' => 1; '"target_in_top_5": true' => 1;
  '"kind_mismatch_count": 0' => 1; '"rank_of_source": 1' => 1 (each exactly once).
- Row identification: the corpus carries documents 12 (ai-roi) and 18 (research) BOTH titled
  "Edge Inference Cost Curves" (byte-identical standing fixture; pinned by sprint-07/08
  gates), so rendered rows are identified by title AND body-derived snippet containment —
  every passage is a verbatim body slice, so exactly one same-titled candidate's body can
  contain the snippet (verified in SQL before the runs).
- Wire evidence in flow-1 artifact: calibratedBaseline=8, acceptedSearchDelta=8,
  oneToolsCallPerAcceptedSearch=true.

## AC-3 — harness search mode (gate steps 1-2)
- `ac3-search-mode-hold-boot.log` — `E2E_SEED_MODE=search pnpm e2e:web --no-playwright
  --hold` from this worktree: "seed gate passed in 27.0s (documents=200 document_assets=6)",
  all 7 verify oracles PASSED on the search world, "services ready — origin
  http://127.0.0.1:14112, worker http://127.0.0.1:8788", holding.
  (Fleet embed model verified live at http://127.0.0.1:4545/v1/models → qwen3-embedding.)

## TC-4 — gated collection
- `tc4-collection-list-pair.txt` — default: "Total: 0 tests in 0 files" for the sprint-09
  lane; E2E_SEARCH_GATED=1: both specs collected (4 = 2 specs × chromium/webkit).

## Gate step 10 — default full suite (BLOCKED, pre-existing; stash-proven)
- `default-full-suite.log`, `default-full-suite-rerun.log` — this tree: failed=4
  (operator-sign-in 19-vs-20 rows on BOTH projects; edge07-public-cache-boundary chromium;
  first-paint-cold-cache chromium).
- `default-full-suite-stashed.log` — clean HEAD (my five files stashed): the deterministic
  three STILL fail (operator-sign-in ×2, edge07 chromium); first-paint passed stashed
  (chromium-only timing measurement — load-sensitive, not deterministically broken).
  => the default-suite breakage predates this lane's files (a LIB09-001..004-merged
  regression in WRITE-PROHIBITED surfaces); reported as a FIX-channel blocker, not widened.
- Isolation probe on a fresh default boot: /library renders exactly 19 rows (both
  Edge-Inference-Cost-Curves documents present) — the 20th row appears only in-suite.

## Typecheck / lint
- typecheck.log — `pnpm --filter @holocron/web run typecheck` → exit 0 (tsgo --noEmit, no errors).
- lint.log — `pnpm --filter @holocron/web run lint` → exit 1 PRE-EXISTING at HEAD
  (components/ui/ai-elements/prompt-input.tsx noImgElement ×2; proven by stash-rerun:
  HEAD-only biome exit 1). The lane's own files are biome-clean (sprint-09 dir: exit 0).
