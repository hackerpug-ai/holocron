---
flow_id: FLOW-CLIENT01-fulcrum-key-exclusions
service: mcp-door
feature: UC-CLIENT-01
priority: P0
type: security
tier: holdout
scope: task
---

# Fulcrum key cannot share, withdraw, or delete

Using Fulcrum's key: push, search, and read succeed; share, withdraw, and delete attempts are each refused naming the missing scope. The target document is byte-for-byte untouched afterwards.
