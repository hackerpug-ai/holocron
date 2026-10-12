---
flow_id: FLOW-MIGR04-abandon-cleanly
service: migration
feature: UC-MIGR-04
priority: P0
type: error_handling
tier: visible
scope: task
---

# Abandoning mid-move loses nothing

A rehearsed abandonment partway through the move: the old system remains the truth, every document is still there, and the partial new copy is discarded or clearly marked.
