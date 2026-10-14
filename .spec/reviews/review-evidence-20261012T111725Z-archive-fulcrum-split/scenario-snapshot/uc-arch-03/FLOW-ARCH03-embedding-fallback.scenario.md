---
flow_id: FLOW-ARCH03-embedding-fallback
service: archive-worker
feature: UC-ARCH-03
priority: P1
type: edge_case
tier: holdout
scope: task
---

# Primary embedding provider down, save still findable

With the primary embedding provider returning errors, a save still succeeds and the document is findable by meaning via the OpenAI 1536-d fallback. The recorded vector dimension matches the pinned index dimension.
