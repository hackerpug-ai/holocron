---
flow_id: FLOW-RETR01-no-orphan-schedules
service: cli
feature: UC-RETR-01
priority: P1
type: edge_case
tier: holdout
scope: task
---

# No orphan schedule entries anywhere

A sweep of every scheduler, cron, and queue registry in both products finds zero entries referencing a retired job name; any leftover entry fails the sweep.
