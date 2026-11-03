---
flow_id: FLOW-HIVE02-count-mismatch-trap
service: archive-worker
feature: UC-HIVE-02
priority: P0
type: error_handling
tier: holdout
scope: task
---

# A document that points at a missing figure never lands

Prepare a finished research document whose body references five figure files by name, and send a delivery under Fulcrum's key that carries only four of them. The door refuses it with INVALID_FIGURE, naming the one missing filename. The Library count is unchanged, no document with that title is readable or searchable, and none of the four sent figures is reachable through any public or cockpit path. After the run's figures are corrected, the delivery lands as one document with all five figures.
