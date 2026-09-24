# Gate Results: sprint-11-the-operator-s-reading-column-is-the-stranger-s-page

## VERIFIED — recomputed pass == claimed pass; 61/61 recomputed; 0 discrepancies

proof: `.spec/prds/web-client/tasks/sprint-11-the-operator-s-reading-column-is-the-stranger-s-page/gate-verification.json`

**Run:** 20260922T225920Z
**Started:** 2026-09-22T23:01:12Z
**Head:** 18089ea1eb2a73b7cbb3db2ababe6b4c90449ca2
**Judge:** not blind. `blind` is false.
**Exec panes:** cmux `14C6983F-408C-4A13-AF00-0BCF9EE3BA86` (hold) and `C7A2F8F2-3358-4B30-A83B-B036D131D6BB` (commands)

Both UC-LIB-03 flows were replayed with `run_flow.py --all` while the hold was up. Each log records `@@GATE-EXIT=0@@` at 2026-09-22T23:09:20Z and 2026-09-22T23:09:22Z.

After step 25 the lane's `build:worker` replaced chunk hashes. The hold was stopped and started again with the same command, then `/tmp/s11.jar` was signed in again (HTTP 200). That restart is an environment repair, not a change to any step. Step 56 later stopped this second hold: `e2e-web: exit 130 — received SIGINT while holding`, then `server stopped`.

## Summary

61 passed, 0 failed, 61 executed. Verdict: pass. Verified: true. Recomputed verdict: pass.

Step 58 printed `401 application/json` and then `403 text/html`. The anonymous line has no charset. The amended step expects exactly those two lines.

## First contact — pass

Machine: `id -un` justinrich, `hostname` Justins-MBP-2.lan, HOME=/Users/justinrich.
Everyday Chrome Work profile, mode normal, window 1560 points wide. Already signed in as justin@hackerpug.com. Nothing was shared, unshared, or signed out, and no heading `#` was clicked.

Shared document `https://docs.holocrnlib.com/library/3aacdb9d-c28c-403f-8af3-d660365f30a3` (Physical AI + 3D-Printer Hackathon - Deep Research) and public `https://docs.holocrnlib.com/d/mcp-0e3ad516-7be7-4969-8d1f-a9206ad63123` show the same title, the same `3 min · 519 words`, and the same wrap on the paragraph that begins "The single most useful fact". Body ink width was 1285px on the operator page and 1279px on the public page. Hovering Executive Summary revealed a `#`, and the status bar showed `403f-8af3-d660365f30a3#executi...`.

The unshared picture document Research: How does RTK (Rust Token Killer) work? at `https://docs.holocrnlib.com/library/074c18e7-e721-4584-8acf-99208ba647ec` showed a framed photograph with the caption Image 2: Denis Shiryaev. The picture loaded. There was no broken-image icon.
