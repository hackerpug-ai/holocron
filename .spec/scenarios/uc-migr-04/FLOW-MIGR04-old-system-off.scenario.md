---
flow_id: FLOW-MIGR04-old-system-off
service: migration
feature: UC-MIGR-04
priority: P0
type: happy_path
tier: visible
scope: task
---

# The old system is switched off on purpose

After the finish line, the old device system's services and scheduled jobs are stopped on purpose and the shutdown is recorded. A sweep shows nothing from it still running, while the device's database files remain on disk at the path and size the finish record states.
