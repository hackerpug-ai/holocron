---
flow_id: FLOW-RSCH02-failure-reason
service: mcp-door
feature: UC-RSCH-02
priority: P1
type: error_handling
tier: visible
scope: task
---

# A failed run reports the hive's stated reason

Induce a failure (sources unreachable). Through the same door, the failed run reports the hive's stated reason in plain words, not a bare error code.
