---
flow_id: FLOW-HIVE02-changed-payload-refused
service: archive-worker
feature: UC-HIVE-02
priority: P0
type: error_handling
tier: holdout
scope: task
---

# A changed payload does not overwrite committed figures

After a delivery has committed, retry the same delivery id with a different figure payload. The door returns DELIVERY_ID_CONFLICT. The committed figure bytes and the document stay as they were.
