---
flow_id: FLOW-MIGR01-unknown-shrinks-honestly
service: migration
feature: UC-MIGR-01
priority: P1
type: edge_case
tier: holdout
scope: task
---

# A resolved unknown is re-classified, never silently moved

When the blob-root location (unknown in the first inventory) is resolved during rehearsal, the next inventory moves it from unknown to moves with a count — nothing was copied out of the unknown bucket without being named.
