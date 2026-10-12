---
flow_id: FLOW-HIVE02-stale-generation-rejected
service: archive-worker
feature: UC-HIVE-02
priority: P0
type: boundary
tier: holdout
scope: task
---

# A stale claim generation cannot commit

Two generations of one request submit distinct delivery ids. The archive authenticates the claimant and accepts at most one. A report or delivery that names the retired generation is rejected. The request has one terminal outcome, and the Library shows one document.
