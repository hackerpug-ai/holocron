---
flow_id: FLOW-ARCH03-unscoped-write-refused
service: mcp-door
feature: UC-ARCH-03
priority: P0
type: security
tier: holdout
scope: task
---

# Read-only key cannot write

A key scoped to read attempts a save. The refusal names the missing scope in plain words; the document count is unchanged and the audit shows the attempt attributed to that key.
