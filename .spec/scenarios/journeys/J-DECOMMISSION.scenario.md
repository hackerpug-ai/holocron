---
flow_id: J-DECOMMISSION
service: cli
feature: J-DECOMMISSION
priority: P0
type: happy_path
tier: visible
scope: journey
covers_ucs: [UC-HIVE-01, UC-RETR-01, UC-RETR-03]
---

# Deprecation and retirement are real

`holo hive start` and `holo hive stop` need no archive change. The nine dead workloads stop running and the janitor storm stops. Mobile is deprecated: the sync service shuts down with no app update and no in-app retirement message, and the mobile key is refused by name. Nothing depends on the retired sync path.
