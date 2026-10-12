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

The provider pin (1024-d primary, 1536-d fallback) is recorded before the vector index is created, and every written vector matches that dimension. No mixed-dimension index ever serves search.
