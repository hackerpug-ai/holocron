---
flow_id: FLOW-HIVE01-models-from-pool-only
service: fulcrum
feature: UC-HIVE-01
priority: P0
type: happy_path
tier: visible
scope: task
---

# A research run uses only the machines in the host router's pool

Run the hive, its Postgres, and its router on `inference1`. Run one concrete topic with the laptop serving, so a wrong route could reach it. Run a second topic with the laptop's model server and router stopped. Both runs finish. The `x-litellm-model-api-base` recorded on every model call names `inference1` or `inference2`, with `127.0.0.1` on the host's own router read as the host. A skipped fleet does not pass.
