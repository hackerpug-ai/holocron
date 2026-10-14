---
flow_id: FLOW-CLIENT01-revoke-one-alone
service: cli
feature: UC-CLIENT-01
priority: P0
type: happy_path
tier: visible
scope: task
---

# Revoking one client leaves others working

Revoke client A. A's key is refused at the door immediately after; client B's key continues to work in the same minute.
