---
flow_id: FLOW-RSCH01-queue-then-collect
service: fulcrum
feature: UC-RSCH-01
priority: P0
type: happy_path
tier: visible
scope: task
---

# Fulcrum collects a queued request and runs it at home

Leave a request with the hive offline; then start Fulcrum. On check-in it collects the queued request and runs the research on the owner's machines.
