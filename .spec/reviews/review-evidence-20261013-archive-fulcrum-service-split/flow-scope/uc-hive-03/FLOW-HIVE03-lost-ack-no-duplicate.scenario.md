---
flow_id: FLOW-HIVE03-lost-ack-no-duplicate
service: archive-worker
feature: UC-HIVE-03
priority: P0
type: boundary
tier: visible
scope: task
---

# Retry after a lost confirmation lands exactly one

Land a delivery but drop the confirmation response. Fulcrum retries the same delivery id and digest. The archive returns the original confirmation, holds exactly one document, and does not open a second terminal state.
