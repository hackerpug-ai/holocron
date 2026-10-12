---
flow_id: FLOW-MIGR03-retry-after-flip
service: mcp-door
feature: UC-MIGR-03
priority: P1
type: happy_path
tier: holdout
scope: task
---

# A refused save succeeds after the flip, exactly once

Retry the mid-switch-refused save after the flip completes. It lands exactly once; the Library gains one document, not zero, not two.
