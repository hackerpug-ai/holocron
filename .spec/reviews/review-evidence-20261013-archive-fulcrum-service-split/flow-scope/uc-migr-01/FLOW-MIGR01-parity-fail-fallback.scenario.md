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

Force the 1024-d parity rehearsal to fail. The scripted fallback rebuilds the complete corpus into a new index and promotes it only after parity passes. Passage vectors and query vectors share one provider revision and one dimension. A direct write of a foreign dimension is refused.
