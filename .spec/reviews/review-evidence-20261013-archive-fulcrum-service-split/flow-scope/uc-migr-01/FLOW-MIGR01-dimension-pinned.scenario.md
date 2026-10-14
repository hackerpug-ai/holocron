---
flow_id: FLOW-MIGR01-dimension-pinned
service: migration
feature: UC-MIGR-01
priority: P0
type: boundary
tier: holdout
scope: task
---

# Index dimension pinned before the index exists

The provider pin is recorded before the vector index is created. Every vector in the live index matches that dimension and embedding space. A fallback does not mix dimensions into the pinned index. It builds a new index and promotes it whole.
