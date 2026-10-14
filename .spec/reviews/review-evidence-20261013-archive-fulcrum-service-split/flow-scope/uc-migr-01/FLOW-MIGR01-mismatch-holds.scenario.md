---
flow_id: FLOW-MIGR01-mismatch-holds
service: migration
feature: UC-MIGR-01
priority: P0
type: boundary
tier: visible
scope: task
---

# Any differing count holds the move as not-done

Deliberately drop one file from the destination. The verification holds the move as not-done and names the differing type and count; restoring the file yields done.
