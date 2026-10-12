---
flow_id: FLOW-MIGR03-no-dual-write-window
service: archive-worker
feature: UC-MIGR-03
priority: P0
type: security
tier: holdout
scope: task
---

# No instant exists where both sides accept a share change

Fire share and withdraw writes at both doors continuously across the flip boundary. Every write is either served by exactly one side or refused with the moving message; no write lands on both, and no instant accepts on both.
