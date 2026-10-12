---
flow_id: FLOW-HIVE01-crash-mid-run
service: fulcrum
feature: UC-HIVE-01
priority: P1
type: error_handling
tier: holdout
scope: task
---

# Kill -9 mid-research recovers

Kill -9 the Fulcrum process halfway through a research run, then restart it. The run resumes or restarts cleanly; no corrupt state blocks the next run or the next delivery.
