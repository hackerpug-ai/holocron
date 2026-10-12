---
flow_id: FLOW-ARCH03-dimension-cap
service: archive-worker
feature: UC-ARCH-03
priority: P1
type: boundary
tier: holdout
scope: task
---

# Vector dimension cap respected

The live index is one pinned dimension. A payload carrying any other dimension is refused with EMBEDDING_DIMENSION_MISMATCH, never silently truncated or zero-padded. Dimension is not enough: a same-length foreign space is a separate refusal.
