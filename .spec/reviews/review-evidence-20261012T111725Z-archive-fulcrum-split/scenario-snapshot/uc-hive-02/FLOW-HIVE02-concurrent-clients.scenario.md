---
flow_id: FLOW-HIVE02-concurrent-clients
service: mcp-door
feature: UC-HIVE-02
priority: P2
type: security
tier: holdout
scope: task
---

# Fulcrum delivery does not disturb a concurrent agent save

While Fulcrum delivers, a terminal agent saves a different document through the same door. Both land; neither is blocked, mixed, or corrupted.
