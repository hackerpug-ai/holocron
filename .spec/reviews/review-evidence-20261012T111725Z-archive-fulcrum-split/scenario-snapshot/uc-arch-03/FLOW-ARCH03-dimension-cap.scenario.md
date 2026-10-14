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

The index is created at the pinned dimension (1024 primary, 1536 fallback). Vectors written are exactly that dimension; a payload carrying any other dimension is refused with a named error, never silently truncated or zero-padded.
