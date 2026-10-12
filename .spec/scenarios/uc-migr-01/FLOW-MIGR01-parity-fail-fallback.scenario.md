---
flow_id: FLOW-MIGR01-parity-fail-fallback
service: migration
feature: UC-MIGR-01
priority: P1
type: error_handling
tier: holdout
scope: task
---

# Parity failure exercises the scripted fallback

Force the 1024-d parity rehearsal to fail. The scripted switch to the 1536-d fallback provider and the index rebuild run end to end, and parity then passes — proving the fallback is real, not a paragraph.
