---
flow_id: FLOW-MIGR01-rehearsal-on-a-copy
service: migration
feature: UC-MIGR-01
priority: P1
type: security
tier: holdout
scope: task
---

# The rehearsal fills a separate copy and writes nothing to production

Before a full rehearsal, record per-table row counts and a checksum over the documents, file objects, and passages tables in the production device database. Save one marker document with a unique title only into the rehearsal copy. Run the rehearsal. The copy sits behind a different connection target from production, and it is not empty: its counts equal the production counts recorded at the start, plus the marker. Afterward, production has no row with the marker title. Every production row that existed before the rehearsal, and that the live door did not edit during the window, is byte-identical to before. Any new production row is a save the live door acknowledged during the window. A rehearsal copy with zero rows fails.
