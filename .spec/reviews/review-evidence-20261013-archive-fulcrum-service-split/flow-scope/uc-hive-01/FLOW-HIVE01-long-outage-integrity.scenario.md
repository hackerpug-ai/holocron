---
flow_id: FLOW-HIVE01-long-outage-integrity
service: fulcrum
feature: UC-HIVE-01
priority: P1
type: boundary
tier: holdout
scope: task
---

# A run that finishes into a dead network waits intact

The archive is unreachable for the whole run plus an hour. The finished run sits complete on the machines — nothing sent, nothing half-sent, nothing lost — and its content hash matches the pre-outage finished artifact.
