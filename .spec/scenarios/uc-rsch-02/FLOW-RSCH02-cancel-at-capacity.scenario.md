---
flow_id: FLOW-RSCH02-cancel-at-capacity
service: fulcrum
feature: UC-RSCH-02
priority: P0
type: boundary
tier: holdout
scope: task
---

# Cancel reaches a hive that is already full

Fill the hive to capacity with a running request. Cancel that request through the original door. The next check-in still happens, returns the pending cancel, and the hive stops the work. The request stays cancel_requested until the hive acknowledges stopping.
