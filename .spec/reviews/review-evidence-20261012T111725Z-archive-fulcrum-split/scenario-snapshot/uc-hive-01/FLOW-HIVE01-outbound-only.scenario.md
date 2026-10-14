---
flow_id: FLOW-HIVE01-outbound-only
service: fulcrum
feature: UC-HIVE-01
priority: P0
type: security
tier: visible
scope: task
---

# The archive never reaches into the machines

During a full run with connection logging on, every exchange is initiated by Fulcrum. Zero inbound connections from archive addresses arrive at the machines.
