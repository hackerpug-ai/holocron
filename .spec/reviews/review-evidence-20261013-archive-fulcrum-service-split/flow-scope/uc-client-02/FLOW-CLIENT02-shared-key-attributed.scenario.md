---
flow_id: FLOW-CLIENT02-shared-key-attributed
service: web
feature: UC-CLIENT-02
priority: P1
type: edge_case
tier: holdout
scope: task
---

# Legacy shared-key writes get the named-client label

While the old shared agents' key is still valid during migration, a write through it is attributed to the named client 'agents (shared key)' — not blank, not the operator.
