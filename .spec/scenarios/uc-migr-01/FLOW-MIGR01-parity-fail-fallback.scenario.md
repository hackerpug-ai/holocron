---
flow_id: FLOW-MIGR01-parity-fail-fallback
service: migration
feature: UC-MIGR-01
priority: P1
type: error_handling
tier: holdout
scope: task
---

# A half-built fallback index is never served

Force the parity rehearsal for the primary provider to fail, then run the scripted fallback. While the fallback rebuilds, the live index keeps its identity and vector count, and searches are served from it, never from the half-built index. Interrupt the rebuild halfway: the live index's identity and count are still unchanged, and the partial index is not served. Let a rebuild finish: the new index is promoted only after its parity passes, its vector count equals the passage count, and passage vectors and query vectors use one provider revision and one dimension.
