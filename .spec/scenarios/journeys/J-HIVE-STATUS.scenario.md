---
flow_id: J-HIVE-STATUS
service: web
feature: J-HIVE-STATUS
priority: P0
type: happy_path
tier: visible
scope: journey
covers_ucs: [UC-HIVE-04]
---

# Check whether the hive is running, idle, or disconnected

The cockpit shows the last report, including never-connected, and the receipt time. `holo hive status --json` and `holo hive deliveries --json` show current local counts. Reading and sharing never depend on the hive.
