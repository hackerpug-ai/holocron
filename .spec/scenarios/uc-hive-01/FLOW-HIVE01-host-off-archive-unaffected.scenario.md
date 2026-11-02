---
flow_id: FLOW-HIVE01-host-off-archive-unaffected
service: fulcrum
feature: UC-HIVE-01
priority: P1
type: edge_case
tier: holdout
scope: task
---

# Fulcrum's host going dark does not touch the archive

Power off `inference1` while a run is in progress. Share links, search, and saves keep working on the archive. The cockpit shows the hive as last heard from at the time of its final check-in. After `inference1` restarts, the router and the hive come back without a person starting them, and the interrupted run resumes or fails with a named reason. No finished delivery is lost.
