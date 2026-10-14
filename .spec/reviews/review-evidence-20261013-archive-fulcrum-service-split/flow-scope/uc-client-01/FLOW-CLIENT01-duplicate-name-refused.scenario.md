---
flow_id: FLOW-CLIENT01-duplicate-name-refused
service: cli
feature: UC-CLIENT-01
priority: P2
type: error_handling
tier: holdout
scope: task
---

# Duplicate client name refused plainly

Attempt to issue a key with an existing client's exact name. The command refuses with a plain reason; the list still shows exactly one client by that name.
