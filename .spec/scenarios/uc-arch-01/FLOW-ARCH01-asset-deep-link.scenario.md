---
flow_id: FLOW-ARCH01-asset-deep-link
service: web
feature: UC-ARCH-01
priority: P1
type: edge_case
tier: holdout
scope: task
---

# Hot-linked figure asset loads with no origin tunnel

A figure asset URL copied out of a shared document and opened directly still serves with home machines off. The document HTML contains no reference to origin-docs.holocrnlib.com or any tunnel hostname anywhere.
