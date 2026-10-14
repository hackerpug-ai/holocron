---
flow_id: FLOW-RETR02-retired-idempotent
service: mcp-door
feature: UC-RETR-02
priority: P2
type: edge_case
tier: holdout
scope: task
---

# Calling a retired tool three times changes nothing

Call a retired tool three times in a row. The same stated answer returns each time; row counts and files are unchanged — no partial execution snuck in.
