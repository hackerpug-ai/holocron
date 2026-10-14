---
flow_id: FLOW-MIGR02-unknown-token-plain
service: migration
feature: UC-MIGR-02
priority: P2
type: edge_case
tier: holdout
scope: task
---

# A token that never existed gets the plain not-found page

A fabricated token that never existed returns the calm not-found page on the new archive — not a stack error, not a listing, not the withdrawn page.
