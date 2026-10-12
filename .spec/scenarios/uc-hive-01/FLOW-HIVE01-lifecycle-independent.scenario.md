---
flow_id: FLOW-HIVE01-lifecycle-independent
service: cli
feature: UC-HIVE-01
priority: P1
type: happy_path
tier: visible
scope: task
---

# Start, stop, update without touching the archive

Stop Fulcrum, update it to a new version, start it. No archive deploy, config, or key changes were needed; a share link stayed open throughout.
