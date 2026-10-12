---
flow_id: FLOW-CLIENT02-pre-split-honest
service: web
feature: UC-CLIENT-02
priority: P1
type: edge_case
tier: visible
scope: task
---

# Pre-split documents say writer not recorded

Open a document created before the split, then edit it. Its writer still reads exactly 'writer not recorded (before the split)'. The edit does not invent a name.
