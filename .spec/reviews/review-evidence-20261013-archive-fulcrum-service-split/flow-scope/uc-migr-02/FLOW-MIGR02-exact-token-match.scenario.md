---
flow_id: FLOW-MIGR02-exact-token-match
service: migration
feature: UC-MIGR-02
priority: P2
type: boundary
tier: holdout
scope: task
---

# Token matching is exact

A token with changed letter case or one mutated character returns not-found. No fuzzy matching leaks a neighbor document.
