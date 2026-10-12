# Coverage Matrix — UC × Journey × Tier

**Holocron Archive / Fulcrum Split** · PRD v1.0.1 · 2026-10-12

20 use cases · 13 cross-UC journeys · 76 visible + 82 holdout scenarios · **0 gaps**

| Use case | Visible | Holdout | Journeys | Status |
|---|---|---|---|---|
| UC-ARCH-01 | 4 | 4 | J-READ-LINK | OK |
| UC-ARCH-02 | 4 | 5 | J-COCKPIT-LIBRARY | OK |
| UC-ARCH-03 | 4 | 8 | J-AGENT-ARCHIVE | OK |
| UC-ARCH-04 | 3 | 4 | J-PHONE-READ | OK |
| UC-ARCH-05 | 4 | 4 | J-OPERATE | OK |
| UC-CLIENT-01 | 4 | 5 | J-CLIENT-ACCESS | OK |
| UC-CLIENT-02 | 4 | 4 | J-COCKPIT-LIBRARY | OK |
| UC-HIVE-01 | 3 | 3 | J-DECOMMISSION | OK |
| UC-HIVE-02 | 4 | 6 | J-RESEARCH-DELIVER | OK |
| UC-HIVE-03 | 4 | 3 | J-RESEARCH-DELIVER | OK |
| UC-HIVE-04 | 4 | 3 | J-HIVE-STATUS | OK |
| UC-MIGR-01 | 5 | 4 | J-MIGRATION-WATCH | OK |
| UC-MIGR-02 | 4 | 4 | J-READ-CUTOVER | OK |
| UC-MIGR-03 | 4 | 4 | J-READ-CUTOVER | OK |
| UC-MIGR-04 | 4 | 3 | J-MIGRATION-WATCH | OK |
| UC-RETR-01 | 3 | 3 | J-DECOMMISSION | OK |
| UC-RETR-02 | 3 | 3 | J-AGENT-ARCHIVE | OK |
| UC-RETR-03 | 3 | 3 | J-DECOMMISSION | OK |
| UC-RSCH-01 | 4 | 4 | J-COCKPIT-CHAT, J-RESEARCH-START | OK |
| UC-RSCH-02 | 4 | 5 | J-RESEARCH-START | OK |

Gaps: 0. Flow-coverage gate: `use_cases=20 flows=158` — ok (run against this PRD's UC scenario set only; journeys are not in that count).

Holdout additions in v1.0.1, one file per distinct failure path: `FLOW-ARCH02-archive-credential-failure`, `FLOW-ARCH03-embedding-survives-worker`, `FLOW-ARCH03-foreign-space-refused`, `FLOW-ARCH03-wrong-index-identity`, `FLOW-ARCH03-direct-route-denied`, `FLOW-CLIENT01-unauthorized-management`, `FLOW-HIVE02-stale-generation-rejected`, `FLOW-HIVE02-changed-payload-refused`, `FLOW-RSCH02-cancel-at-capacity`, `FLOW-RSCH02-cancel-pending-archive-down`. Visible counts are unchanged. 76 + 82 = 158.

Per-UC scenarios live in `.spec/scenarios/uc-{prefix}-{nn}/`; journeys in `.spec/scenarios/journeys/J-*.scenario.md`.
