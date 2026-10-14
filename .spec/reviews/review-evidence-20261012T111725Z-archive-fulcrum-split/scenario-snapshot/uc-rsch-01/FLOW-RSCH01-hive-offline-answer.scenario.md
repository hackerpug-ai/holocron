---
flow_id: FLOW-RSCH01-hive-offline-answer
service: mcp-door
feature: UC-RSCH-01
priority: P0
type: happy_path
tier: visible
scope: task
---

# Request while the hive is offline gets an immediate plain answer

With home machines off, request research. The immediate answer says the hive is offline and when it was last heard from. The call never hangs and never pretends to start a run.
