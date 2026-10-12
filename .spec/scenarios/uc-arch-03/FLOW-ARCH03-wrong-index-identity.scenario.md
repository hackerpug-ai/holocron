---
flow_id: FLOW-ARCH03-wrong-index-identity
service: archive-worker
feature: UC-ARCH-03
priority: P0
type: boundary
tier: holdout
scope: task
---

# A wrong passage id fails even when the count matches

Build an index whose vector count equals the passage count, but whose passage ids are not the expected ids. Completeness and retrieval fail. A matching count is not a pass.
