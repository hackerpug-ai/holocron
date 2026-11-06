# Disposition log — Sprint 06

Raw reports: `domain-sprint-06.md` (R-1…R-12) and `test-quality-sprint-06.md` (test-reality lens).
Every raw claim is accounted for below. The parent re-checked each material claim against the
artifact and the codebase. No raw finding was refuted.

| Raw ID | Disposition | Final ID | Evidence check |
|---|---|---|---|
| R-1 | retained | F-101 | TASK-HUPD-001.md:54 GIVEN sets HOLO_HIVE_HOME; :67 WHEN omits it. Confirmed. |
| R-2 | retained | F-102 | grep inference1 in sprint-03 TASK-*.md returns 6 files (001,002,004,005,009,010); drill hardcodes kamino. |
| R-3 | retained | F-103 | TASK-MON-005.md has 1 "### AC-" heading; MUSTs name four legs. Confirmed. |
| R-4 | retained | F-104 | SPRINT.md:21 Goal vs :53 step 21 disclaimer. Confirmed. |
| R-5 | retained | F-105 | Coverage table rows name only steps 14–42; 1–13 and 43 absent. |
| R-6 | retained | F-106 | Coverage row claims HUPD-001/AC-1 covers 28–32; AC runs a private home. |
| R-7 | retained | F-107 | Step 9 heartbeat assertion vs unconstrained start. |
| R-8 | retained | F-108 | L17/L26 open questions vs L96 wave schedule. |
| R-9 | retained | F-109 | poll-circulating-token.sh:1–35 hardcodes sleep 1, status only. Reproduced. |
| R-10 | retained | F-110 | HOLO_KEY_MCP/CANARY_DOCUMENT_ID only at step 33. |
| R-11 | retained | F-111 | Holdouts "production is read only" vs production-write steps. |
| R-12 | retained | F-112 | .github/workflows/archive-door.yml contains wrangler deploy/versions; trigger unread. |
| test-quality duplicates | duplicate-of | F-103/F-104/F-105/F-107/F-109/F-110 | Same root causes. |
| Over-engineering lens | out-of-scope | — | No shrink finding; conditions do not hold. |

Unresolved at LOW/MEDIUM: R-12's workflow trigger; production URL claims; Sprint 03 host resolution.
None is CRITICAL/HIGH, so the review can publish as complete with changes required.
