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

The cockpit shows last-heard-from states including never-connected; the CLI shows live truth on the machines; reading and sharing never depend on the hive.
