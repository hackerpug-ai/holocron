# Pair attempt 2 (with E2E_BLOB_ROOT) — run-1 GREEN, run-2 load-envelope red

Supervisor sanctioned E2E_BLOB_ROOT remedy (packet REQ-2 verify line:
`E2E_BLOB_ROOT=$PWD/.tmp/holocron-blobs`, same as REGATE-R3/R4 +
FIX-E2E-MUTEX greens). Archived outcome-keyed; never overwritten.

## run-1 (06:32:43Z -> 06:34:40Z): EXIT 0 — 56 passed / 0 failed / 0 skipped, suite green
Fully green canonical run at HEAD 413d2888 with the committed budget fix.

## run-2 (06:34:41Z -> 06:36:35Z): EXIT 1 — 46 passed / 7 failed / 3 did-not-run
Failure family = machine-load envelope, NOT the committed change:
- DESIGN-002 AC-3 (webkit): the unavailable-state expect.poll hit its 20s
  budget without reaching {broken:1, loaded:4} under load.
- WEB-005 golden corpus (chromium+webkit): "Test timeout of 30000ms
  exceeded" + one `Command failed: psql ...` (DB read timed out).
- WEB-006 AC-4 (chromium) / AC-1 (webkit), public-reader-page (webkit),
  WEB-010 AC-2 (webkit "decoded token-scoped images").
- Seed gates degraded to 19.0s (run-1) / 9.0s (run-2) vs 2-5s on a quiet
  machine (R4: 3.0s/4.0s).

Load-source evidence captured at the time (uptime + ps):
1-min load average 24.71 (15-min 16.87) with external CPU hogs unrelated
to this task: bztransmit (Backblaze sync) 100% CPU for 45+ min,
omlx-server 97%, /usr/libexec/dasd 89%, a 51% `rm -rf` over
.agent-scratch/rogueone-runs, fseventsd 25%, cmux 24%, plus a leftover
wrangler dev from the WEB-005 worktree on port 24592. The suite itself
contributes ~9 workers; R4's 48s worst phase ran at a comparable 15-min
baseline — the 24.71 spike is the run-2 differentiator.
