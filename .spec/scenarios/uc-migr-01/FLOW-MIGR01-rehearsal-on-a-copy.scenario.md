---
flow_id: FLOW-MIGR01-rehearsal-on-a-copy
service: migration
feature: UC-MIGR-01
priority: P1
type: security
tier: holdout
scope: task
---

# The rehearsal never touches production rows

The full rehearsal runs against a copied data set; the production device Postgres row counts for documents, files, and passages are identical before and after the rehearsal.
