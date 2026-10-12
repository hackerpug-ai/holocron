---
flow_id: FLOW-RSCH01-no-silent-drop
service: mcp-door
feature: UC-RSCH-01
priority: P2
type: boundary
tier: holdout
scope: task
---

# A request never collected for 48 hours is still waiting

Queue a request and keep the hive absent for 48 hours. The request is still listed as waiting with its age; it was never silently dropped and never auto-run in the cloud.
