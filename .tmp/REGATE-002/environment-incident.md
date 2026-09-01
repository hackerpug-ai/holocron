# REGATE-002 — environment-incident log (shared holocron_nonprod peer churn)

The shared nonprod fixture DB was under CONTINUOUS concurrent mutation by peer sprint agents
throughout this session (same class as the fixture_wiped_by_peer incident recorded by WEB-006).
Timeline (UTC):

- ~10:16  peer re-seed cycle #1 (before this agent's first verifier run): documents 13–17
  appeared; share-token→document mapping transiently flipped (verifier run #1 at 10:26
  extracted origin title "E2E Document 11 (competitive-analysis)" for share-e2e-figures).
- 10:27   post-settle state: document_assets = 6 (dispatch expectation 3; the extra 3 rows
  belong to doc 12 — non-canonical, later reverted by the peer's own cycle).
- 10:32–10:33  **captures of record** (files case-1-minted-tokens.txt, case-never-minted.txt,
  case-traversal.txt, case-grammar-matrix.txt): stability-probed window (3 consecutive origin
  probes → Document 12; mapping canonical; count then 6 but no case pins the count). Results:
  traversal PASS, grammar-matrix PASS, minted-tokens FAIL (marker/fixture mismatch),
  never-minted FAIL (structural, see judgment.md).
- 10:36–10:37  harvest re-run #1: fresh peer flip mid-run — case-1 again saw the flipped
  title; case-4's figures fetch hit a one-off worker→origin connection failure (origin log
  shows NO request in that window; logging gap 10:37:16.812→10:38:17.011, origin pid 41369
  continuously alive — the window's 0 is an honest measurement of a dropped fetch).
- 10:39   stability probes: figures → Document 12 ×3, document_assets back to 3 (peer cycle
  settled to the canonical PLAT-002 state).
- 10:40   harvest re-run #2: peer mid-cycle AGAIN — cases 1–3 died at origin-health
  calibration (/article/share-e2e-figures → 404, row transiently absent); case-4 (running
  after the row returned) PASSED.

Disposition (per supervisor ruling, option (a)): the 10:32–10:33 captures are the evidence of
record — they are the only window with pre-verified fixture stability. The harvest
verification-summary.json (re-run #2) is retained as supplementary machine-stamped provenance
of the re-run attempts; its case exits reflect peer-churn windows, not implementation behavior.
The two FAIL verdicts of record are structural/contract findings (judgment.md), reproduced
independently of the churn: never-minted's origin consult is proven by origin-request-log.jsonl
line ts=2026-09-01T10:32:10.858Z (grammar-valid token, faithful incumbent behavior); the
minted-tokens marker mismatch was reproduced twice on the canonical corpus (10:26 pre-churn
canon was identical: seed-e2e.ts one-liner content, unchanged since before PLAT-001).
