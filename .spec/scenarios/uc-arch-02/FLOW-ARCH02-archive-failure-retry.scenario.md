---
flow_id: FLOW-ARCH02-archive-failure-retry
service: web
feature: UC-ARCH-02
priority: P1
type: error_handling
tier: visible
scope: task
---

# One plain failure state with a working Retry

Force an archive error mid-session. One plain archive-failure state appears with a Retry button; pressing it reloads the view successfully once the archive recovers.
