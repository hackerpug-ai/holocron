---
flow_id: FLOW-ARCH03-embedding-survives-worker
service: archive-worker
feature: UC-ARCH-03
priority: P0
type: error_handling
tier: holdout
scope: task
---

# Embedding intent survives a Worker replacement

Commit a save while the real embedding provider is failing. Replace the Worker before recovery. Restore the provider. The durable intent is still pending, then the retried job indexes the current document revision. A stale job from the old revision does not replace those vectors. Semantic search finds the document within the readiness bound.
