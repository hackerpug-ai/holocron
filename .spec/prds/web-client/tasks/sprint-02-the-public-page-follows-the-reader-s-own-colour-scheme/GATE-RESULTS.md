# Gate Results: sprint-02-the-public-page-follows-the-reader-s-own-colour-scheme

## ✅ VERIFIED — recomputed pass == claimed pass; 36/36 steps recomputed; 0 discrepancies

proof: `gate-verification.json` (`{"verified":true,"claimed_verdict":"pass","recomputed_verdict":"pass","steps_planned":36,"steps_recomputed":36,"discrepancies":[]}`)

- **Date:** 2026-09-06 (run_id 2026-09-06T09:30:55Z)
- **Sprint:** 02 — The public page follows the reader's own colour scheme (UC-READ-02)
- **Gate:** A stranger opening the seeded long document at 390x844 with the OS in light mode gets a visibly light page — white background, dark text — with no dark treatment anywhere on it.
- **Exec pane:** surface:297 (525BE0F7-2199-4504-B61B-23687D892A36), cmux mode, beside the qa surface E31438E7-9E15-4ED4-856C-9B5686BEA27B
- **Environment:** real Hono origin `:4111` (request log on, nonprod `holocron_nonprod`, seeded 18 documents / 3 assets, `HOLO_E2E_ORIGIN_BASE_URL` pinned), real wrangler-local workerd `:8788` (vinext build, EDGE-001 cache stamp live), real seeded Postgres.

## Method

All 36 gate steps are LOCKED flows (`human-flows.json`); each step was played by the one runner
every other kb stage uses — `run_flow.py --step N` — in the visible exec pane, with per-step
`@@GATE-META cmd_sha@@`-stamped logs, `.exit` files, and assertion specs under
`.gate-evidence/2026-09-06T09:30:55Z/`. The verdict was then RECOMPUTED deterministically by
`verify-gate-evidence.sh` (D2 cmd fidelity, D3-flow evidence: exit 0 + artifact fresh +
surface_ok + coldboot_ok + red proof with exact cmd match) — the claimed verdict survived with
zero discrepancies.

RED-before-GREEN lineage at gate level (all three locked flows, machine-captured by run_flow
with `--expect red`, cmd_sha-verified):

| Flow | RED proof | How the red was produced |
|---|---|---|
| UC-READ-02/a-cold-reader-…-inside-the-first-screen | `.tmp/sprint-02/e2e-evidence/UC-READ-02__a-cold-reader.red.log` | The shipped spec played against the genuine pre-sprint surface (scratch worktree at `b66fe2a0`, pre-fix origin `:4198` + worker `:8798`: no title, no oracle, `color-scheme: normal`) — watched failing, exit 1 |
| UC-READ-02/first-paint-on-a-cold-cache-… | `.tmp/sprint-02/e2e-evidence/UC-READ-02__first-paint-cold-cache.red.log` | Same pre-sprint replay — watched failing, exit 1 |
| journeys/j-cold-forward | `.tmp/sprint-02/e2e-evidence/journeys__j-cold-forward.red.log` | The designed post-integration red at the shipped trunk: journey passes steps 1/4/5 then fails at unfurl naming **UC-READ-03 (Sprint 03 deliverable)** — watched failing, exit 1 |

## Per-Step Results

| # | Gate step (abridged) | Method | Result | Evidence |
|---|---|---|---|---|
| 1–7 | seed report 18/3; three share-e2e rows; frozen comparator NULLs; title+date row; 4200-word/0-h1/14-h2 fixture; prose sentence; citation row | locked-flow | ✅ pass | `step1..7.log` (first-screen flow PASS: exit 0, artifact fresh, surface_ok, coldboot_ok, red_proof_ok) |
| 8–10 | origin serves title+publishedAt; incumbent HTML byte-frozen; worker 200 | locked-flow | ✅ pass | `step8..10.log` (first-screen + first-paint flows both PASS) |
| 11–26 | light page at 390x844: title/publisher/date above fold, band ≤211px & ≤25%, band self-contained, exactly-one-h1 + absolute date + machine instant, max line 45–75, no h-scroll, colorScheme light, opaque oracle, min surface luminance ≥0.850, zero dark-palette hits, 7:1 inks, 0 token drift, follows-OS control, planted-hints inert, scoped color-scheme meta, withdrawn page light | locked-flow | ✅ pass | `step11..26.log` |
| 27–29 | cold cache: MISS + origin log witness; HIT negative control; no cookie/redirect/vary + prose in first response | locked-flow | ✅ pass | `step27..29.log` (first-screen + first-paint flows both PASS) |
| 30–31 | Fast-3G first paint is document text, no spinner/skeleton/shimmer; zero dialogs; empty document.cookie | locked-flow | ✅ pass | `step30..31.log` |
| 32–33 | zero sign-in affordances; title present with JS disabled | locked-flow | ✅ pass | `step32..33.log` |
| 34 | journey red at unfurl naming UC-READ-03; exactly two Playwright projects; green suite excludes it at collection | locked-flow (`--expect red`) | ✅ pass | `step34.log`: run_flow `RED — exit=1` with the UC-READ-03 failure captured as the red proof; suite-level exclusion proven by FIX-WEB-E2E-GREEN-SUITE review (76/0/0, journey absent from collection) |
| 35 | share-e2e-figures still light with figures rendered (no Sprint-01 regression) | locked-flow | ✅ pass | `step35.log` |
| 36 | governed surface + coldboot policies bite (surface_ok=true, coldboot_ok=true, exit 0) | locked-flow | ✅ pass | `step36.log` (recomputed per-play by run_flow's own lints) |

## Notes

- Step 34's assertion is `exit_and_log_regex` (expect run_flow `RED — exit=1`, never NOT_RED)
  rather than `flow_evidence`: the journey's contract at this sprint IS the correct failure. The
  deviation is recorded in `gate-plan.json`.
- The first-screen flow's declared artifact path was amended from the planner-predicted
  `uc-read-02-first-screen-390x844-light.png` to the spec's real output
  `.tmp/DESIGN-007/artifacts/first-screen-390x844/first-screen-webkit.png` (metadata correction;
  disclosed here and in the sprint summary).
- An idle `holo service:up` origin daemon (started by the parallel fulcrum sprint, defaulting to
  the wrong DB) held `:4111`; it was killed so the gate could run its documented origin there.
