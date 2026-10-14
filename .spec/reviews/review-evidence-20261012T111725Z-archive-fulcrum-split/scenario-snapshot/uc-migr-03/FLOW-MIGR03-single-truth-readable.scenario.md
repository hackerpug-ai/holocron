---
flow_id: FLOW-MIGR03-single-truth-readable
service: migration
feature: UC-MIGR-03
priority: P0
type: happy_path
tier: visible
scope: task
---

# Which side is the single truth is readable at every moment

The cutover run prints its phases live: before the pause the old system is the single truth for sharing; after the flip the new archive is. The operator can read the current truth at any moment.
