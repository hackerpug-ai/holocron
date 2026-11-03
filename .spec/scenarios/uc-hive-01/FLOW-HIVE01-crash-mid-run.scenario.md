---
flow_id: FLOW-HIVE01-crash-mid-run
service: fulcrum
feature: UC-HIVE-01
priority: P1
type: error_handling
tier: holdout
scope: task
---

# After kill -9 mid-run, one terminal state, at most one outbox entry, and the next run delivers

Start a run on a concrete topic, and kill -9 the hive process once the run has recorded at least one completed step. The host restarts the hive by itself. The same request ends in exactly one terminal state, either finished with an artifact or failed with a named reason, and no second row for that request appears. At most one outbox entry exists for it, and if there is one, its content matches the finished artifact. Then leave a second concrete topic: it finishes and delivers, and the Library gains exactly one document for it.
