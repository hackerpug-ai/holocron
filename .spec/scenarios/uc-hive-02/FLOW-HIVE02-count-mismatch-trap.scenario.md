---
flow_id: FLOW-HIVE02-count-mismatch-trap
service: archive-worker
feature: UC-HIVE-02
priority: P0
type: security
tier: holdout
scope: task
---

# Declared-count mismatch rejected

A payload declaring 5 figures but carrying 4 is rejected at the door with the count mismatch named. The reader-facing archive never contains a figures-missing document.
