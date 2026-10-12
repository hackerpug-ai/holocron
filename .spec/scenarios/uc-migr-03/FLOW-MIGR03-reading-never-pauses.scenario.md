---
flow_id: FLOW-MIGR03-reading-never-pauses
service: migration
feature: UC-MIGR-03
priority: P0
type: happy_path
tier: visible
scope: task
---

# Reading and share links stay up through the whole switch

During the entire cutover, a reader loop opens a circulating share link every few seconds and the operator reads documents. Zero reads fail; content never changes mid-switch.
