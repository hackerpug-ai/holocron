# Coverage Matrix — UC × Journey × Tier

**Holocron Archive / Fulcrum Split** · PRD v2.1.0 · 2026-11-03

20 use cases · 13 cross-UC journeys · 79 visible + 93 holdout scenarios · **0 gaps**

| Use case | Visible | Holdout | Journeys | Status |
|---|---|---|---|---|
| UC-ARCH-01 | 4 | 5 | J-READ-LINK | OK |
| UC-ARCH-02 | 4 | 6 | J-COCKPIT-LIBRARY | OK |
| UC-ARCH-03 | 4 | 8 | J-AGENT-ARCHIVE | OK |
| UC-ARCH-04 | 3 | 5 | J-PHONE-READ | OK |
| UC-ARCH-05 | 4 | 5 | J-OPERATE | OK |
| UC-CLIENT-01 | 4 | 5 | J-CLIENT-ACCESS | OK |
| UC-CLIENT-02 | 4 | 4 | J-COCKPIT-LIBRARY | OK |
| UC-HIVE-01 | 6 | 7 | J-DECOMMISSION | OK |
| UC-HIVE-02 | 4 | 6 | J-RESEARCH-DELIVER | OK |
| UC-HIVE-03 | 4 | 4 | J-RESEARCH-DELIVER | OK |
| UC-HIVE-04 | 4 | 4 | J-HIVE-STATUS | OK |
| UC-MIGR-01 | 5 | 4 | J-MIGRATION-WATCH | OK |
| UC-MIGR-02 | 4 | 4 | J-READ-CUTOVER | OK |
| UC-MIGR-03 | 4 | 4 | J-READ-CUTOVER | OK |
| UC-MIGR-04 | 4 | 3 | J-MIGRATION-WATCH | OK |
| UC-RETR-01 | 3 | 3 | J-DECOMMISSION | OK |
| UC-RETR-02 | 3 | 3 | J-AGENT-ARCHIVE | OK |
| UC-RETR-03 | 3 | 3 | J-DECOMMISSION | OK |
| UC-RSCH-01 | 4 | 5 | J-COCKPIT-CHAT, J-RESEARCH-START, J-RESEARCH-DELIVER | OK |
| UC-RSCH-02 | 4 | 5 | J-RESEARCH-START, J-RESEARCH-DELIVER | OK |

Gaps: 0. Flow-coverage gate: `use_cases=20 flows=172` — ok (run against this PRD's UC scenario set only; journeys are not in that count).

Holdout additions in v1.0.1, one file per distinct failure path: `FLOW-ARCH02-archive-credential-failure`, `FLOW-ARCH03-embedding-survives-worker`, `FLOW-ARCH03-foreign-space-refused`, `FLOW-ARCH03-wrong-index-identity`, `FLOW-ARCH03-direct-route-denied`, `FLOW-CLIENT01-unauthorized-management`, `FLOW-HIVE02-stale-generation-rejected`, `FLOW-HIVE02-changed-payload-refused`, `FLOW-RSCH02-cancel-at-capacity`, `FLOW-RSCH02-cancel-pending-archive-down`. Visible counts are unchanged. 76 + 82 = 158.

Additions in v2.0.0, for the host and fleet criteria. Visible: `FLOW-HIVE01-models-from-pool-only`, `FLOW-HIVE01-move-host`, `FLOW-HIVE01-add-fleet-machine`. Holdout: `FLOW-HIVE01-wrong-listener-refused`, `FLOW-HIVE01-role-missing-from-pool`, `FLOW-HIVE01-host-off-archive-unaffected`. 79 + 85 = 164.

Holdout review in v2.1.0 (2026-11-03), so each holdout traces to an approved promise and would catch a fake: 45 scenario bodies rewritten, 8 holdouts added, 6 journeys rewritten. Added: `FLOW-ARCH01-outage-not-withdrawal`, `FLOW-ARCH02-tampered-session-no-hop`, `FLOW-ARCH04-phone-outage-retry`, `FLOW-ARCH05-door-breaking-version-not-served`, `FLOW-HIVE01-stop-holds-through-reboot`, `FLOW-HIVE03-revoked-key-run-kept`, `FLOW-HIVE04-silent-host-no-counts`, `FLOW-RSCH01-request-scope-enforced`. Visible counts are unchanged. 79 + 93 = 172. Sources and every dropped clause are staged in `.tmp/kb-prd-plan/archive-fulcrum-split/update-2026-11-03/`.

J-RESEARCH-DELIVER covers UC-RSCH-01 and UC-RSCH-02 as well since v2.1.1: its rewritten body starts from a collected request and ends with a cancel answered "already delivered", so the first sprint where every leg exists (Sprint 17) owns it.

Per-UC scenarios live in `.spec/scenarios/uc-{prefix}-{nn}/`; journeys in `.spec/scenarios/journeys/J-*.scenario.md`.
