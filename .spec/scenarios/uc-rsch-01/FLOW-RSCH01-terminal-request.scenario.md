---
flow_id: FLOW-RSCH01-terminal-request
service: mcp-door
feature: UC-RSCH-01
priority: P0
type: happy_path
tier: visible
scope: task
---

# Research requested through the known tool at the archive door

A terminal agent calls deep_research at the archive's door with a concrete topic. The answer comes back immediately, saying accepted and naming the hive's state (e.g. accepted, hive idle).
