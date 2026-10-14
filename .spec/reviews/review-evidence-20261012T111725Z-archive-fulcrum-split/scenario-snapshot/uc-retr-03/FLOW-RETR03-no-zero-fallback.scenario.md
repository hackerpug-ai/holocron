---
flow_id: FLOW-RETR03-no-zero-fallback
service: archive-worker
feature: UC-RETR-03
priority: P1
type: boundary
tier: holdout
scope: task
---

# No route quietly falls back to the Zero publication

With the Zero publication absent entirely, every archive route still serves correctly; no code path attempts the retired publication and no error mentions it.
