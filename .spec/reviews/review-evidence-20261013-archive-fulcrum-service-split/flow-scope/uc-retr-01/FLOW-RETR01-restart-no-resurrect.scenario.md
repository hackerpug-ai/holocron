---
flow_id: FLOW-RETR01-restart-no-resurrect
service: fulcrum
feature: UC-RETR-01
priority: P1
type: error_handling
tier: holdout
scope: task
---

# A restart does not resurrect a retired workload

Restart both products. No retired workload re-registers itself; the post-restart job list matches the retired-state list exactly.
