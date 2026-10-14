---
flow_id: FLOW-HIVE03-crash-before-delivery
service: fulcrum
feature: UC-HIVE-03
priority: P1
type: error_handling
tier: holdout
scope: task
---

# Power loss between finish and delivery loses nothing

Simulate a crash after the run finishes but before any delivery attempt. On restart, the waiting run is still queued and delivers exactly once when the archive returns.
