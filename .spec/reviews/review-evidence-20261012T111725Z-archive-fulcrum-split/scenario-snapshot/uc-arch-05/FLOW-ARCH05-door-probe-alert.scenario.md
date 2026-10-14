---
flow_id: FLOW-ARCH05-door-probe-alert
service: mcp-door
feature: UC-ARCH-05
priority: P1
type: happy_path
tier: holdout
scope: task
---

# Agent door failure alerts separately

Break only the agent door while the pages stay up. The watch alerts naming the agent door within minutes; the alert is distinguishable from a pages alert.
