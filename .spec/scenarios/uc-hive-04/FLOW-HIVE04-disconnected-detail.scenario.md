---
flow_id: FLOW-HIVE04-disconnected-detail
service: web
feature: UC-HIVE-04
priority: P1
type: happy_path
tier: visible
scope: task
---

# Disconnected duration and waiting count

Check in with waiting count 0. Make the disposable archive unreachable and finish 2 local runs. The cockpit keeps the last report: waiting 0, plus the receipt time. `holo hive deliveries --json` shows waiting 2. After the next accepted check-in the cockpit shows 2.
