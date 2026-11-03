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

holo hive start and holo hive stop need no archive change. After holo hive stop, a reboot of the host brings the router back but not the hive, until holo hive start. Without a stop, a reboot brings both back with no person starting them. The nine dead workloads stop running and the janitor storm stops. Mobile is deprecated: the sync service shuts down with no app update and no in-app retirement message, the mobile key is refused by name with its deprecation date, and nothing depends on the retired sync path.
