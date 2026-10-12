---
flow_id: FLOW-MIGR01-vectors-remote-before-switch
service: migration
feature: UC-MIGR-01
priority: P0
type: happy_path
tier: visible
scope: task
---

# Every vector re-created remotely before the switch

All 11,522 passage vectors are re-created by the remote embedding service before the switch window opens; the vector count equals the passage count and telemetry shows zero local-fleet embedding calls.
