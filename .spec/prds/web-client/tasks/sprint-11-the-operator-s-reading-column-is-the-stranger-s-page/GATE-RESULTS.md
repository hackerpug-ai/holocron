# Gate Results: sprint-11-the-operator-s-reading-column-is-the-stranger-s-page

## ✅ VERIFIED — recomputed {v['recomputed_verdict']} == claimed {v['claimed_verdict']}; {g['steps_total']}/{g['steps_total']} steps recomputed; {len(v.get('discrepancies', []))} discrepancies
   proof: .spec/prds/web-client/tasks/sprint-11-the-operator-s-reading-column-is-the-stranger-s-page/gate-verification.json

**Date:** 2026-09-22 · **Run:** 20260922T043744Z · **UI driver:** playwright-chromium · **Exec panes:** surface:53 (B8CD79D2-E22C-4E80-9A84-54C3333B272E) + hold surface:54 (4A387780-E7FF-4E5F-85BE-A82D5946FF95)

## First contact — ✅ pass

Command: `open -a "Google Chrome" 'https://docs.holocrnlib.com/library'` — the person's own Mac, everyday Chrome profile ("Work"), window 1567pt wide (≥1440).
The profile already held a production session (signed in as justin@hackerpug.com — no credential entry). The judge opened a shared document beside its public link,
hovered citation links (https status-bar addresses), hovered and clicked heading anchors (#slug round-trip), and opened the pictures document. Six full-screen captures on disk:
.gate-judge/20260922T043744Z/step-S61-a-library.png … step-S61-f-citation-links.png

## Summary

| result | count |
|---|---|
| pass | 60 |
| fail | 1 |

**Verdict: fail** — one step. Everything else about this gate is green, including both previously-failed clusters (e2e key seeding, SIGINT shutdown, storybook freshness, deploy verify, first contact).

## Failures

### Step 59 — FAIL (classification: precondition_drift)

- **Step's words:** two ids that differ (rollback target and new version); the newest deployment printed by wrangler lists the same workerVersionId at 100%.
- **Observed:** deploy.json previousWorkerVersionId 4a5182cf vs workerVersionId 8e68fd31 (differ ✓). Wrangler newest deployment: 2026-09-21T21:40:16Z version ce7d0afb at 100% — NOT 8e68fd31.
  Full tail: 09-16 4a5182cf / 09-19T07:38 8e68fd31 (= deploy.json deployedAt) / 09-19T18:47 d4fad26e / 09-19T18:51 e69f0c26 / 09-19T22:54 40ebc9c2 / 09-21T21:40 ce7d0afb.
- **Reading:** the sprint's deploy DID land and was at 100% (the wrangler record proves it); four later deploys from other lanes superseded it before this gate ran.
  The step's "newest = this sprint's version" clause is time-sensitive and can never pass again once any later lane deploys. HYPOTHESIS: amend the step to test the
  durable claim (rollback target differs; the sprint's deploy landed at 100%) — GATE06-AMENDMENT precedent — or accept the deployment-history evidence. Human call.

## Per-Step Results

Full ledger: .gate-judge/20260922T043744Z/run.jsonl (61 judged entries with observed values + evidence on disk). Evidence dir: .gate-evidence/20260922T043744Z/

| # | Step | Result | Evidence |
|---|---|---|---|
| 59 | In terminal 2, run `grep -oE '"(previousWorkerVersionId/workerVersionId)": *"[^"... | fail | deploy.json: previousWorkerVersionId 4a5182cf-1512-455e-9654-2dcbb5288f74 vs workerVersionId 8e68fd31-532a-46df-bf64-3f9 |

## Notes

- Steps 11, 53, 54, 55 (e2e MCP key) now pass: trunk fix 8f9360b2a pins the held world's key; judge observed the contracted 401/403/404 codes and a successful revocation round-trip.
- Step 12 (scoped-key cold-start flake) passes: FIX-SHELL07-002-1 on trunk; judge observed exit 0.
- Step 51 (render contract) passes: fresh storybook sandbox capture; 14 pass / 0 fail.
- Step 56 (SIGINT) passes: HOLD pane printed "e2e-web: exit 130 — received SIGINT while holding"; trunk fix verified in a real shutdown.
- Step 57 (deploy:verify) passes on the holocron host: "ok": true, all 15 dimensions green (the host's non-interactive ssh PATH needs ~/.bun/bin and /usr/local/bin for bun/docker).
- Locked flows: both UC-LIB-03 flows re-played green + fresh after the last source change (run_flow exit 0, artifact_fresh, red_proof_ok); gate_evidence_check e2e.overall=PASS.
