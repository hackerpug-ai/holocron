---
flow_id: FLOW-RETR03-sync-stops-at-cutover
service: migration
feature: UC-RETR-03
priority: P0
type: happy_path
tier: visible
scope: task
---

# The phone app stops syncing on purpose at cutover

At cutover, the phone app's sync path is retired on purpose; a final sync attempt returns the stated retirement answer rather than looping or erroring cryptically.
