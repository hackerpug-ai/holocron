---
flow_id: FLOW-HIVE01-no-cloud-inference
service: fulcrum
feature: UC-HIVE-01
priority: P0
type: security
tier: holdout
scope: task
---

# Research inference never leaves the machines

Telemetry for a full offline run shows every model call hitting the local fleet (inference1/inference2 on port 8003) and zero inference calls to any cloud provider.
