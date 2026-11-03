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

The cockpit shows the last hive report, including never connected, with the archive's receipt time, and names no machine. holo hive status --json and holo hive deliveries --json show the current local activity and waiting count, including work the archive has not received, and name the host and the serving machines. When the host is unreachable, both name it, exit non-zero, and print no counts. With HOLO_HIVE_HOST unset, both answer host_not_set. Reading and sharing never depend on the hive.
