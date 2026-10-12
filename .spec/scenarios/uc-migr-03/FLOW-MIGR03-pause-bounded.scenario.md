---
flow_id: FLOW-MIGR03-pause-bounded
service: migration
feature: UC-MIGR-03
priority: P1
type: boundary
tier: holdout
scope: task
---

# The saving pause has a ceiling

The pause lasts no longer than the stated bound (10 minutes), measured refusal-first to refusal-last; refusal messages stop the moment the flip completes.
