---
flow_id: FLOW-HIVE04-cli-live-state
service: cli
feature: UC-HIVE-04
priority: P1
type: happy_path
tier: visible
scope: task
---

# Command line shows the live state on the machines

While the cockpit still shows the last report, run `holo hive status --json` and `holo hive deliveries --json` on the operator machine. They print the current local activity and waiting count, including work the archive has not received.
