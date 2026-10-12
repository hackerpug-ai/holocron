---
flow_id: FLOW-HIVE02-whole-or-not-at-all
service: archive-worker
feature: UC-HIVE-02
priority: P0
type: boundary
tier: visible
scope: task
---

# Interrupted delivery leaves nothing visible

Kill the delivery connection mid-transfer. No document row is visible to a reader or in the cockpit; a retry then lands the document whole, figures and sources included.
