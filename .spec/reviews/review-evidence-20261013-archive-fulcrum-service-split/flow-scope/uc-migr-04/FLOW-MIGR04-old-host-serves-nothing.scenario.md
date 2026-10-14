---
flow_id: FLOW-MIGR04-old-host-serves-nothing
service: web
feature: UC-MIGR-04
priority: P1
type: security
tier: holdout
scope: task
---

# After shutdown, only the new archive answers

With the old system off, the old origin hostname serves no documents and the public hostname answers only from the new archive; a stale DNS or tunnel path cannot leak old content.
