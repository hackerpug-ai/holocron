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

Power off the machine mid-run. The cockpit never claims 'running' after the last check-in ages past the stated timeout; it reads disconnected with the last-heard-from time.
