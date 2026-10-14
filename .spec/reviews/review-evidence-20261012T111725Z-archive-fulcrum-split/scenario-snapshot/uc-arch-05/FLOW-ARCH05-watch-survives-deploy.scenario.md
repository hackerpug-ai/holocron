---
flow_id: FLOW-ARCH05-watch-survives-deploy
service: archive-worker
feature: UC-ARCH-05
priority: P1
type: boundary
tier: holdout
scope: task
---

# The watch outlives a broken deploy

During the broken archive deploy, the watch itself keeps probing and its alert history shows continuous coverage — it runs as its own unit no archive deploy can take down.
