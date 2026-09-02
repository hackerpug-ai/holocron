# REGATE-WEB-009-R3 evidence bundle — re-gate of WEB-009 on merged main

**Verdict: RED — no flip.** Two consecutive turnkey `pnpm e2e:web` attempts (charter cap
consumed) against the real stack at HEAD `0515e45c7396ebd3c01783de1307f6e9ca6ea0f2`
(merged main with FIX-E2E-MUTEX landed; `git diff main` empty at run time — evidence-only
branch). Both exited 1. Suite NOT green. No source files changed; evidence-only commit.

## Per-run results

| gate | run 1 (04:30:20Z) | run 2 (04:30:54Z, back-to-back) |
|------|--------------------|----------------------------------|
| early target gate | PASS | PASS |
| seed gate | **PASS 1.0s (documents=17 document_assets=3)** | **PASS 3.0s (17/3)** |
| build gate | PASS | PASS |
| late target gate (workerd identity) | PASS | PASS |
| Playwright | **48 passed / 8 failed / 0 skipped** | **45 passed / 11 failed / 0 skipped** |
| exit | 1 | 1 |
| cleanup | 3/3 owned descendants, ports free, .dev.vars removed, DB advisory lock released, blob-mutex lock state removed | identical, 3/3 |

Run environment: private ports base 24641 / origin 14131 (wire 14132), explicit
`DATABASE_URL=postgres://127.0.0.1:5432/holocron_nonprod`, `E2E_BLOB_ROOT=$PWD/.tmp/holocron-blobs`,
cold boot, harness-owned stack only. Pre-run mutex-lifecycle selfcheck: GREEN
(mutex-lifecycle-selfcheck-output.txt). Charter cap: exactly 2 attempts — both consumed;
no third attempt, no code fixes (evidence-only task).

## Failure-family classification (honest, source-verified)

**Ruled out — the R1/R2/R3 mechanisms FIX-E2E-MUTEX fixed are FIXED and hold:**
- **R1 convoy: ruled out.** Zero `Test timeout` lines in either run; playwright phases
  12.1s and 18.8s (R1's signature was flat 30s mutex timeouts and multi-minute phases).
- **R2 lock leak: ruled out.** Run 2 was NOT poisoned — every mutex-gated test ran fresh
  in both runs; cleanup verified 3/3 with blob-mutex lock state removed after each run
  (the harness now owns the lock lifecycle).
- **R3 pre-check race (as fixed): ruled out.** The pre-checks that failed here failed
  because the blob was REALLY absent — renamed by a concurrent, unsynchronized writer —
  not because of a cross-project rename window inside the mutex.

**W1 — shared-row body war (structural, suite; data layer).**
`reference-flow.spec.ts` (WEB-010) calls `restoreReferenceBody()`
(`e2e/fixtures/share-e2e-figures.ts:298`), which re-applies WEB-010's own reference body
(different bytes than the seed-canonical body) to `documents.share_token='share-e2e-figures'`
— the SAME row every canonical suite snapshots byte-exact and restores on drift
(`canonical-reader-fixture.ts:232 restoreCanonicalDocumentBody`). Chromium and webkit run
concurrently; when the two write cycles interleave, the canonical restore cannot converge
and throws: `share_token 'share-e2e-figures' drifted mid-test and the byte-exact restore
failed ... — another writer is mutating the shared document` (run 1: 1×; run 2: 2×).

**W2 — blob renames outside the effective mutex (structural, suite; fs layer).**
WEB-010 renames seeded blobs on the real filesystem (`reference-flow.spec.ts:250,517`;
restore 362,587) under `withBlobMutationMutex` (`share-e2e-figures.ts:405`), which locks
`.tmp/WEB-006-blob-mutex.lock` + `.tmp/reference-flow-blob-mutex.lock`. Its docstring
assumes the "WEB-006 shared lock" is "the one sibling mutex that exists" — but
FIX-E2E-MUTEX moved the canonical suites' lock to `.tmp/e2e-web/locks/blob-mutex`
(`canonical-reader-fixture.ts:257`). **No other suite takes WEB-010's lock paths**, so
WEB-010's rename windows never exclude the canonical mutex holders
(figure-treatment, public-asset-route), and vice versa. Both fixtures target the SAME
document (`SHARE_TOKEN = "share-e2e-figures"`) and the same seeded blob set. Concurrent
windows produce, non-deterministically:
- `Resolved seeded blob does not exist on the real filesystem` (mutex-holders resolving a
  blob a WEB-010 window currently has renamed) — 1× run 1, 3× run 2
- `ENOENT: no such file or directory` reading blob bytes mid-rename — 3× run 1, 1× run 2
- asset-serving assertion failures (`origin served the asset`, `each of the 3 asset
  responses is 200 ...`, `owning token still serves the asset`) when the fetch lands
  inside a foreign rename window — 2× run 1, 3× run 2
- plus `wire capture forwarded the calibration request` (1× run 2, harness-channel
  collateral of the same window) and one plain `expect().toBe` mismatch per run.

**Non-determinism proof:** run-1 and run-2 failing-test sets overlap only 4/8 (see
run-N.failures.txt); identical tree, identical command, minutes apart.

**W3 — prior green evidence does not cover the merged collection (measurement gap, not a
merge regression).** The merged tree is byte-identical to FIX-E2E-MUTEX's evidence commit
(`git diff aecc94a7 0515e45c` is EMPTY), yet ALL FOUR FIX evidence runs (run-1, run-2,
round3-precommit ×2) collected **44 tests** and never executed `reference-flow.spec.ts`
(zero log mentions), while this re-gate collects **56 tests** (48+8 / 45+11). The
WEB-010 reference-flow spec (12 tests across both browser projects) has therefore never
participated in any turnkey green full-suite demonstration, and its unserialized shared-
fixture mutations (W1+W2) break the suites FIX did prove green. The "two consecutive
turnkey green full-suite runs" requirement remains UNMET on merged main.

## Evidence index

- `run-1.log` / `run-1.exit`, `run-2.log` / `run-2.exit` — full stdout + exit per run
- `run-N.summary.txt` — harness gate lines per run; `run-N.seed-gate.txt` — seed gate
  output per run (17/3 both)
- `run-N.failures.txt` — failing test list per run; `run-N.error-census.txt` —
  failure→error mapping per run
- `run-2-regenerated-WEB-010-artifacts/` — the reference-flow suite's `saveArtifact`
  writes into the TRACKED `.tmp/WEB-010/artifacts/` (WEB-010 committed its artifacts);
  both runs regenerated 14 tracked files. Copies preserved here; the tracked files were
  restored to HEAD after run 2 (`git restore`), so the committed branch diff carries NO
  WEB-010 artifact churn.
- `mutex-lifecycle-selfcheck.ts` / `-output.txt` — pre-run mechanism probe (GREEN)
- `preflight.md` — environment + port/lock/deps state before run 1
- `verify-manifest.json`, `verify-req1-runs.mjs`, `verify-req2-nosource.mjs` —
  structural verifiers (REQ-1 asserts the green contract over the captured runs and
  reports the RED; no third suite execution per the charter cap)
- `verification-summary.json` — harvest-stamped completion package

## Environment observations (not failures, recorded for the orchestrator)

- A sibling WEB-005 worktree dev stack (wrangler --local, port 24592) ran throughout;
  distinct ports, holds no advisory lock on holocron_nonprod; untouched.
- Concurrent activity note: the PRIMARY checkout (separate working tree, parked on
  main) carries live fulcrum-platform task edits to `.spec/prds/fulcrum/*.md`. An
  early version of this task's REQ-2 verifier resolved its git cwd one level too high
  and briefly read the primary checkout's refs/dirt as this worktree's (observed as
  transient "modified" fulcrum files at 22:38, gone by 22:40; verifier fixed to the
  worktree root and re-verified). No writer touched this worktree's tree; final
  status here is clean apart from this task's evidence.
