---
flow_id: FLOW-MIGR02-figures-by-content
service: migration
feature: UC-MIGR-02
priority: P0
type: boundary
tier: holdout
scope: task
---

# Figures verified by content, not status code

The sweep compares each figure asset's checksum or content-length against the source. A placeholder image or a 200-responding missing figure fails the check — HTTP 200 alone never passes.
