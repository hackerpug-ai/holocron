---
flow_id: FLOW-MIGR04-rollback-with-real-writes
service: migration
feature: UC-MIGR-04
priority: P1
type: boundary
tier: holdout
scope: task
---

# Rollback after the new archive took real writes

Exercise rollback after the new archive served real saves for an hour. Those post-flip writes are handled by the stated rule (re-applied or explicitly listed as not carried back); nothing disappears silently.
