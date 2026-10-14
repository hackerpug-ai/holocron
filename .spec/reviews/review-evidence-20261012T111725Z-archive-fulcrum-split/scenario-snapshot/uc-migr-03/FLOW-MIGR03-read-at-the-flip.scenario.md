---
flow_id: FLOW-MIGR03-read-at-the-flip
service: web
feature: UC-MIGR-03
priority: P1
type: boundary
tier: holdout
scope: task
---

# A read issued at the flip second serves correct content

A read issued in the same second as the truth flip is served by one side or the other with identical content — never an error, never a half-state document.
