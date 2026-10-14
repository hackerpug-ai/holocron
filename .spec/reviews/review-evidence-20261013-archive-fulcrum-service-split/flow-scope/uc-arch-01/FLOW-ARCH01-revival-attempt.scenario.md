---
flow_id: FLOW-ARCH01-revival-attempt
service: web
feature: UC-ARCH-01
priority: P0
type: security
tier: holdout
scope: task
---

# Withdrawn link cannot be revived

A link withdrawn before the migration is probed on the new archive immediately after cutover and again 24 hours later, including with cache-busting query strings and trailing slashes. Every variation shows the withdrawn page; none ever returns the document body.
