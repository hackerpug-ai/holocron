---
flow_id: FLOW-HIVE03-wait-and-self-retry
service: fulcrum
feature: UC-HIVE-03
priority: P0
type: happy_path
tier: visible
scope: task
---

# Finished run waits and retries on its own

Finish a run with the archive unreachable. The run stays on the machines; when the archive returns, the delivery retries without operator action and lands.
