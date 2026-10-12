---
flow_id: FLOW-HIVE04-state-never-lies
service: web
feature: UC-HIVE-04
priority: P0
type: security
tier: holdout
scope: task
---

# A powered-off hive is never shown as running

Power off the machine mid-run. After 120 seconds without a receipt the cockpit reads disconnected, with the last receipt time. It does not claim the hive is running. Counts stay on the last report.
