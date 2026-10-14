---
flow_id: FLOW-RSCH02-no-fabricated-progress
service: mcp-door
feature: UC-RSCH-02
priority: P0
type: security
tier: holdout
scope: task
---

# Offline hive never gets live-sounding progress

With the hive offline, check progress on a queued run. The answer returns last-known state with a last-heard-from time; it never fabricates fresh progress percentages.
