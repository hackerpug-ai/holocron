---
flow_id: FLOW-HIVE01-offline-run
service: fulcrum
feature: UC-HIVE-01
priority: P0
type: happy_path
tier: visible
scope: task
---

# Research run completes with the archive unreachable

Use a private Postgres that has exactly the survivor schema and does not have the retired migration ETL path. Point the hive at a disposable archive endpoint that is down. Run a concrete topic on the real fleet. The finished artifact and its outbox entry commit locally. Restart the process. Both are still there, and delivery is still waiting. A skipped fleet does not pass.
