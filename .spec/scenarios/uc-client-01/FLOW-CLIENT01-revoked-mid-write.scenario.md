---
flow_id: FLOW-CLIENT01-revoked-mid-write
service: mcp-door
feature: UC-CLIENT-01
priority: P1
type: security
tier: holdout
scope: task
---

# Revoked replay leaves no partial write

Revoke a key while a delivery from it is in flight, then replay the key. The door refuses; the document count is exactly what it was — no partial row, no orphan figure objects.
