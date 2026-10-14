---
flow_id: FLOW-RSCH01-two-requests-order
service: fulcrum
feature: UC-RSCH-01
priority: P2
type: boundary
tier: holdout
scope: task
---

# Two queued requests both run, in order

Queue two requests while offline. On check-in Fulcrum collects both, runs them in request order, and delivers two distinct finished documents — neither is lost.
