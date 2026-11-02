---
flow_id: FLOW-HIVE01-role-missing-from-pool
service: fulcrum
feature: UC-HIVE-01
priority: P1
type: error_handling
tier: holdout
scope: task
---

# A role with no machine fails loudly, and no other role fills in

Remove `convergent` from every machine in the router's pool and start a research run. The run fails before any model call for that step, and the failure names `convergent`. Telemetry shows no call to `implementer`, `reviewer`, or any other role standing in for it.
