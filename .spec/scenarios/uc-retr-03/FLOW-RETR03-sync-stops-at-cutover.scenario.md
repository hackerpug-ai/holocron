---
flow_id: FLOW-RETR03-sync-stops-at-cutover
service: migration
feature: UC-RETR-03
priority: P0
type: happy_path
tier: visible
scope: task
---

# The phone sync service stops at cutover

At cutover the mobile sync service shuts down. No app update is installed and no in-app retirement message is required. The checklist records the shutdown. A later sync attempt does not keep a live sync path running.
