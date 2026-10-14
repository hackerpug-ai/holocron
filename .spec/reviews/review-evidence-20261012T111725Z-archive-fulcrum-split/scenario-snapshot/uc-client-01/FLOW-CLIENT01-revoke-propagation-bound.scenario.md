---
flow_id: FLOW-CLIENT01-revoke-propagation-bound
service: mcp-door
feature: UC-CLIENT-01
priority: P0
type: boundary
tier: visible
scope: task
---

# Revoked key refused within the stated bound with an actionable reason

Revoke a key, then replay it at the door within the stated bound (60 seconds). The refusal names the key and says the key was revoked, so a human knows what to do.
