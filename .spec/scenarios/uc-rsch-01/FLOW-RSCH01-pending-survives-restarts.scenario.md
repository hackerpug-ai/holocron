---
flow_id: FLOW-RSCH01-pending-survives-restarts
service: archive-worker
feature: UC-RSCH-01
priority: P1
type: boundary
tier: visible
scope: task
---

# A pending request survives hive restarts and archive updates

Queue a request, restart Fulcrum, and deploy a new archive version. The request is still listed as waiting and is still collectable afterwards.
