---
flow_id: FLOW-RETR01-restart-no-resurrect
service: fulcrum
feature: UC-RETR-01
priority: P1
type: error_handling
tier: holdout
scope: task
---

# After a restart only the surviving jobs return, and they still run

Record the registered job list in both products before a restart; it holds surviving jobs only. Restart both products. The job list afterward equals the recorded list item for item, none of the nine retired workloads appears, and every surviving job shows a next run. At least one surviving scheduled job runs after the restart and records that run.
