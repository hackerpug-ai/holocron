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

Immediately after a successful scheduled probe, break only the agent door while the pages stay up. Do not fire the cron by hand. After two consecutive failures the watch alerts, naming the agent door, within the five-minute receipt bound. The alert is distinguishable from a pages alert.
