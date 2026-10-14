---
flow_id: FLOW-HIVE03-flapping-network
service: fulcrum
feature: UC-HIVE-03
priority: P1
type: edge_case
tier: holdout
scope: task
---

# Flapping archive still converges to one delivery

Flap archive reachability every 30 seconds during delivery attempts. The delivery eventually lands exactly once; at no observation moment does a partial document exist.
