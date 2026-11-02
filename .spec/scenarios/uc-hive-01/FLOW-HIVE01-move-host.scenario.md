---
flow_id: FLOW-HIVE01-move-host
service: cli
feature: UC-HIVE-01
priority: P1
type: happy_path
tier: visible
scope: task
---

# Move Fulcrum to another fleet machine

With one delivery waiting on `inference1`, stop the hive, copy its database and secrets to `inference2`, change the hive-host setting to `inference2`, and start the hive with `holo hive start`. The outage comes from a loopback proxy on each host, so the door address setting never changes. `holo hive deliveries --json` still shows the same delivery id waiting. A new run finishes on `inference2`. `inference1` runs no hive. The repository has no code change.
