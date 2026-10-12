---
flow_id: FLOW-ARCH03-embedding-fallback
service: archive-worker
feature: UC-ARCH-03
priority: P1
type: edge_case
tier: holdout
scope: task
---

# Primary embedding provider down, then a promoted index

With the primary embedding provider returning errors, the save stays pending under the recovery contract. The scripted fallback rebuilds the complete corpus into a new index and promotes that index only after parity passes. Search then uses one provider revision. No save writes fallback vectors into the index created for the primary provider.
